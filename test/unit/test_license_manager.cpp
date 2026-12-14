#include "core/LicenseManager.h"
#include <iostream>
#include <cassert>
#include <fstream>
#include <chrono>
#include <openssl/bio.h>
#include <openssl/evp.h>
#include <openssl/buffer.h>

using namespace opensylab::core;

namespace {

std::string base64Encode(const std::string& input) {
    BIO* bio = BIO_new(BIO_s_mem());
    BIO* b64 = BIO_new(BIO_f_base64());
    BIO_set_flags(b64, BIO_FLAGS_BASE64_NO_NL);
    bio = BIO_push(b64, bio);
    BIO_write(bio, input.data(), static_cast<int>(input.size()));
    BIO_flush(bio);
    BUF_MEM* bufferPtr = nullptr;
    BIO_get_mem_ptr(bio, &bufferPtr);
    std::string result(bufferPtr->data, bufferPtr->length);
    BIO_free_all(bio);
    return result;
}

// Helper to run a test and print outcome
void runTest(const std::string& name, bool condition) {
    if (condition) {
        std::cout << "  [PASS] " << name << "\n";
    } else {
        std::cerr << "  [FAIL] " << name << "\n";
        std::exit(1);
    }
}

} // namespace

int main() {
    std::cout << "=========================================================\n";
    std::cout << "RUNNING TEST SUITE: LicenseManager (Asymmetric Verification)\n";
    std::cout << "=========================================================\n";

    // 1. Test getMachineFingerprint format
    std::string hwid = LicenseManager::getMachineFingerprint();
    runTest("Machine HWID format is ISIS-HWID-XXXX", hwid.rfind("ISIS-HWID-", 0) == 0 && hwid.size() >= 16);

    // 2. Load demo license created by license_tool
    std::ifstream licFile("config/isislab.lic");
    if (!licFile.is_open()) {
        std::cerr << "Cannot open config/isislab.lic for test\n";
        return 1;
    }
    std::string licJson((std::istreambuf_iterator<char>(licFile)), std::istreambuf_iterator<char>());
    licFile.close();

    LicenseInfo validLic = LicenseManager::instance().verifyLicenseJson(licJson);
    runTest("Valid signed license status is Valid", validLic.status == LicenseStatus::Valid);
    runTest("Valid license isValid() returns true", validLic.isValid());
    runTest("Valid license customer is Alexandria", validLic.customerName.find("Alexandria") != std::string::npos);
    runTest("Valid license has CLINICAL_LIMS feature", validLic.hasFeature("CLINICAL_LIMS"));
    runTest("Valid license max workstations == 10", validLic.maxWorkstations == 10);

    // 3. Tamper test: Alter max_workstations in payload
    std::string tamperedJson = licJson;
    size_t pos = tamperedJson.find("\"max_workstations\": 10");
    if (pos != std::string::npos) {
        tamperedJson.replace(pos, 22, "\"max_workstations\": 99");
    }
    LicenseInfo tamperedLic = LicenseManager::instance().verifyLicenseJson(tamperedJson);
    runTest("Tampered max_workstations is rejected with InvalidSignature", tamperedLic.status == LicenseStatus::InvalidSignature);
    runTest("Tampered license isValid() returns false", !tamperedLic.isValid());

    // 4. Tamper test: Alter customer_name
    std::string tamperedName = licJson;
    size_t namePos = tamperedName.find("Alexandria Specialized Clinical Laboratories");
    if (namePos != std::string::npos) {
        tamperedName.replace(namePos, 44, "Pirated Unlicensed Hospital Laboratory");
    }
    LicenseInfo tamperedNameLic = LicenseManager::instance().verifyLicenseJson(tamperedName);
    runTest("Tampered customer_name is rejected with InvalidSignature", tamperedNameLic.status == LicenseStatus::InvalidSignature);

    // 5. Wrong product test
    nlohmann::json wrongProduct = nlohmann::json::parse(licJson);
    wrongProduct["product"] = "COMPETITOR-LIMS";
    std::string wrongProductJson = wrongProduct.dump();
    LicenseInfo wrongProductLic = LicenseManager::instance().verifyLicenseJson(wrongProductJson);
    runTest("Wrong product is rejected with InvalidProduct", wrongProductLic.status == LicenseStatus::InvalidProduct);

    // 6. Malformed JSON test
    LicenseInfo malformedLic = LicenseManager::instance().verifyLicenseJson("{ invalid json ...");
    runTest("Malformed JSON is rejected with MalformedPayload", malformedLic.status == LicenseStatus::MalformedPayload);

    // 7. Missing mandatory fields test
    LicenseInfo missingFieldsLic = LicenseManager::instance().verifyLicenseJson("{\"customer\":\"Alex\"}");
    runTest("Missing signature is rejected with MalformedPayload", missingFieldsLic.status == LicenseStatus::MalformedPayload);

    // 8. Device mismatch test: Create license with mismatching device_id
    nlohmann::json devLic = nlohmann::json::parse(licJson);
    devLic["device_id"] = "ISIS-HWID-999999999999-MISMATCH";
    // Canonicalize and sign with private key if available or test signature verification
    std::string devJson = devLic.dump();
    LicenseInfo devResult = LicenseManager::instance().verifyLicenseJson(devJson);
    // Since signature was not re-computed, it fails with InvalidSignature first
    runTest("Altered device_id without signature is rejected", devResult.status == LicenseStatus::InvalidSignature);

    // 9. Activation test: Activate valid license into memory/file
    std::string actErr;
    bool activated = LicenseManager::instance().activateLicense(licJson, actErr);
    runTest("activateLicense succeeds for authentic license", activated && actErr.empty());
    runTest("getCurrentLicense returns active valid license", LicenseManager::instance().getCurrentLicense().status == LicenseStatus::Valid);

    // 10. Activation test: Reject tampered license
    bool actTampered = LicenseManager::instance().activateLicense(tamperedJson, actErr);
    runTest("activateLicense rejects tampered license", !actTampered && !actErr.empty());

    // 11. Armored key prefix test (ISIS-ACT-...)
    std::string armoredKey = "ISIS-ACT-" + base64Encode(licJson);
    LicenseInfo armoredLic = LicenseManager::instance().verifyLicenseJson(armoredKey);
    runTest("Armored ISIS-ACT-... key is verified as Valid", armoredLic.status == LicenseStatus::Valid && armoredLic.isValid());

    // 12. Armored block test (-----BEGIN ISIS LAB ACTIVATION KEY-----)
    std::string armoredBlock = "-----BEGIN ISIS LAB ACTIVATION KEY-----\n" + base64Encode(licJson) + "\n-----END ISIS LAB ACTIVATION KEY-----";
    LicenseInfo blockLic = LicenseManager::instance().verifyLicenseJson(armoredBlock);
    runTest("Armored multiline key block is verified as Valid", blockLic.status == LicenseStatus::Valid && blockLic.isValid());

    // 13. Wrapped JSON object test ({ "activation_key": "..." })
    nlohmann::json wrapped = {{"activation_key", armoredKey}};
    LicenseInfo wrappedLic = LicenseManager::instance().verifyLicenseJson(wrapped.dump());
    runTest("Wrapped JSON payload is automatically unwrapped and verified", wrappedLic.status == LicenseStatus::Valid && wrappedLic.isValid());

    // 14. Developer contact details in toJson()
    nlohmann::json licJsonOut = validLic.toJson();
    runTest("toJson() contains developer info for ISIS Lab maintainers", licJsonOut.contains("developer") && licJsonOut["developer"]["name"] == "ISIS Lab maintainers");
    runTest("toJson() contains developer phone +200000000000", licJsonOut["developer"]["phone"] == "+200000000000");

    // 15. Activate via armored key directly
    bool actArmored = LicenseManager::instance().activateLicense(armoredKey, actErr);
    runTest("activateLicense succeeds with armored key", actArmored && actErr.empty());

    std::cout << "=========================================================\n";
    std::cout << "ALL LICENSE VERIFICATION TESTS PASSED SUCCESSFULLY (15/15)\n";
    std::cout << "=========================================================\n";
    return 0;
}
