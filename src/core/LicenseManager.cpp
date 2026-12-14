#include "core/LicenseManager.h"
#include <fstream>
#include <sstream>
#include <iomanip>
#include <chrono>
#include <vector>
#include <openssl/evp.h>
#include <openssl/pem.h>
#include <openssl/bio.h>
#include <openssl/err.h>
#include <openssl/sha.h>
#include <spdlog/spdlog.h>

#ifdef _WIN32
#include <windows.h>
#endif

namespace opensylab::core {

namespace {

// ISIS Lab maintainers Embedded RSA-2048 Public Verification Key
// The corresponding private key is held strictly offline by ISIS Lab maintainers.
const char* const ISISLAB_EMBEDDED_PUBKEY = 
"-----BEGIN PUBLIC KEY-----\n"
"MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAxaAB89+1T0yQ+zy8Vj6G\n"
"JcNqMrbY9jEaq8Ula6z21E//rxGrw3b6EQioDA5F8AvPuWSLJEzPq2ZNCuX09Znv\n"
"prl20Qghx5paLM3WyFUGRbszmkLi/Gk1blTUhLGQTIUsIu+aCgsidLf+nfvpIpex\n"
"9a2gN2mRv7P2slB+Xi3+Fg0pUuuHnl2nI8jF+UMv4kjvcl2na8GC0znZ83CYB/Bx\n"
"FxsRJmlpNvODT00LgCR57+swP3Gs5xsa9W1GN9ji1MkIyCS2ZSmCcpk6+XLAruRR\n"
"uVHsw72lnqwpOFL/s5uvJD8Xvk5iP0spVg8aOJouJJbYoPes1VsdViaEkwqGndAL\n"
"lwIDAQAB\n"
"-----END PUBLIC KEY-----\n";

std::vector<unsigned char> base64Decode(const std::string& input) {
    if (input.empty()) return {};
    BIO* bio = BIO_new_mem_buf(input.data(), static_cast<int>(input.size()));
    BIO* b64 = BIO_new(BIO_f_base64());
    BIO_set_flags(b64, BIO_FLAGS_BASE64_NO_NL);
    bio = BIO_push(b64, bio);

    std::vector<unsigned char> output(input.size() + 256);
    int totalRead = 0;
    while (true) {
        if (totalRead >= static_cast<int>(output.size())) {
            output.resize(output.size() * 2);
        }
        int bytesRead = BIO_read(bio, output.data() + totalRead, static_cast<int>(output.size() - totalRead));
        if (bytesRead <= 0) {
            break;
        }
        totalRead += bytesRead;
    }
    BIO_free_all(bio);

    if (totalRead <= 0) {
        return {};
    }
    output.resize(static_cast<size_t>(totalRead));
    return output;
}

} // namespace

nlohmann::json LicenseInfo::toJson() const {
    std::string statusStr = "NO_LICENSE";
    switch (status) {
        case LicenseStatus::Valid: statusStr = "VALID"; break;
        case LicenseStatus::MaintenanceExpired: statusStr = "MAINTENANCE_EXPIRED"; break;
        case LicenseStatus::InvalidSignature: statusStr = "INVALID_SIGNATURE"; break;
        case LicenseStatus::InvalidProduct: statusStr = "INVALID_PRODUCT"; break;
        case LicenseStatus::MalformedPayload: statusStr = "MALFORMED_PAYLOAD"; break;
        case LicenseStatus::DeviceMismatch: statusStr = "DEVICE_MISMATCH"; break;
        case LicenseStatus::NoLicense: statusStr = "NO_LICENSE"; break;
    }

    return nlohmann::json{
        {"product", product},
        {"license_id", licenseId},
        {"edition", edition},
        {"customer_id", customerId},
        {"customer_name", customerName},
        {"issued_at", issuedAt},
        {"maintenance_end", maintenanceEnd},
        {"max_workstations", maxWorkstations},
        {"device_id", deviceId},
        {"features", features},
        {"status", statusStr},
        {"status_message", statusMessage},
        {"is_valid", isValid()},
        {"perpetual", perpetual},
        {"plan", plan},
        {"developer", {
            {"name", "ISIS Lab maintainers"},
            {"company", "ISIS Lab maintainers"},
            {"phone", "+200000000000"},
            {"whatsapp", "+200000000000"},
            {"website", "https://github.com/KamalAsh0ur/isislab"}
        }}
    };
}

LicenseManager& LicenseManager::instance() {
    static LicenseManager s_instance;
    return s_instance;
}

std::string LicenseManager::getPublicKeyPem() {
    return ISISLAB_EMBEDDED_PUBKEY;
}

void LicenseManager::setCustomPublicKeyPem(const std::string& pubKeyPem) {
    std::lock_guard<std::mutex> lock(m_mutex);
    m_customPublicKeyPem = pubKeyPem;
}

void LicenseManager::resetPublicKeyPem() {
    std::lock_guard<std::mutex> lock(m_mutex);
    m_customPublicKeyPem.clear();
}

std::string LicenseManager::canonicalizePayload(const std::string& rawJson) {
    try {
        auto parsed = nlohmann::json::parse(rawJson);
        nlohmann::json canonical = nlohmann::json::object();
        for (auto it = parsed.begin(); it != parsed.end(); ++it) {
            if (it.key() != "signature") {
                canonical[it.key()] = it.value();
            }
        }
        return canonical.dump();
    } catch (...) {
        return "";
    }
}

bool LicenseManager::verifySignature(const std::string& canonicalPayload, const std::string& base64Signature) {
    std::string pubKeyPem = LicenseManager::instance().m_customPublicKeyPem.empty() 
        ? ISISLAB_EMBEDDED_PUBKEY 
        : LicenseManager::instance().m_customPublicKeyPem;

    BIO* bio = BIO_new_mem_buf(pubKeyPem.data(), static_cast<int>(pubKeyPem.size()));
    if (!bio) return false;

    EVP_PKEY* pkey = PEM_read_bio_PUBKEY(bio, nullptr, nullptr, nullptr);
    BIO_free(bio);
    if (!pkey) return false;

    std::vector<unsigned char> sigBytes = base64Decode(base64Signature);
    if (sigBytes.empty()) {
        EVP_PKEY_free(pkey);
        return false;
    }

    EVP_MD_CTX* mdctx = EVP_MD_CTX_new();
    if (!mdctx) {
        EVP_PKEY_free(pkey);
        return false;
    }

    bool verified = false;
    if (EVP_DigestVerifyInit(mdctx, nullptr, EVP_sha256(), nullptr, pkey) > 0 &&
        EVP_DigestVerifyUpdate(mdctx, canonicalPayload.data(), canonicalPayload.size()) > 0) {
        int res = EVP_DigestVerifyFinal(mdctx, sigBytes.data(), sigBytes.size());
        verified = (res == 1);
    }

    EVP_MD_CTX_free(mdctx);
    EVP_PKEY_free(pkey);
    return verified;
}

std::string LicenseManager::getMachineFingerprint() {
    std::string rawData = "ISISLAB_STANDALONE";
#ifdef _WIN32
    char compName[MAX_COMPUTERNAME_LENGTH + 1] = {0};
    DWORD compLen = sizeof(compName);
    if (GetComputerNameA(compName, &compLen)) {
        rawData += compName;
    }

    DWORD serialNumber = 0;
    if (GetVolumeInformationA("C:\\", nullptr, 0, &serialNumber, nullptr, nullptr, nullptr, 0)) {
        rawData += std::to_string(serialNumber);
    }
#endif

    unsigned char hash[SHA256_DIGEST_LENGTH];
    SHA256(reinterpret_cast<const unsigned char*>(rawData.data()), rawData.size(), hash);

    std::stringstream ss;
    ss << "ISIS-HWID-";
    for (int i = 0; i < 6; ++i) {
        ss << std::hex << std::uppercase << std::setw(2) << std::setfill('0') << static_cast<int>(hash[i]);
    }
    return ss.str();
}

std::string LicenseManager::unwrapLicenseString(const std::string& input) {
    std::string s = input;
    // Trim whitespace
    size_t first = s.find_first_not_of(" \t\r\n");
    if (first == std::string::npos) return "";
    size_t last = s.find_last_not_of(" \t\r\n");
    s = s.substr(first, (last - first + 1));

    // Case 1: Armored key with prefix ISIS-ACT- or ISIS-KEY-
    if (s.rfind("ISIS-ACT-", 0) == 0 || s.rfind("ISIS-KEY-", 0) == 0) {
        std::string b64 = s.substr(9);
        std::vector<unsigned char> decoded = base64Decode(b64);
        if (!decoded.empty()) {
            return std::string(reinterpret_cast<const char*>(decoded.data()), decoded.size());
        }
    }

    // Case 2: Armored block: -----BEGIN ISIS LAB ACTIVATION KEY----- ... -----END ...-----
    size_t beginPos = s.find("-----BEGIN");
    if (beginPos != std::string::npos) {
        size_t headerEnd = s.find("-----", beginPos + 10);
        if (headerEnd != std::string::npos) {
            headerEnd += 5;
            size_t endPos = s.find("-----END", headerEnd);
            if (endPos != std::string::npos) {
                std::string body = s.substr(headerEnd, endPos - headerEnd);
                std::string cleanBody;
                cleanBody.reserve(body.size());
                for (char c : body) {
                    if (!std::isspace(static_cast<unsigned char>(c))) {
                        cleanBody.push_back(c);
                    }
                }
                std::vector<unsigned char> decoded = base64Decode(cleanBody);
                if (!decoded.empty()) {
                    return std::string(reinterpret_cast<const char*>(decoded.data()), decoded.size());
                }
            }
        }
    }

    // Case 3: JSON object with wrapper field: { "license": "..." } or { "key": "..." } or { "activation_key": "..." }
    try {
        auto parsed = nlohmann::json::parse(s);
        if (parsed.is_object()) {
            if (parsed.contains("license") && parsed["license"].is_string()) {
                return unwrapLicenseString(parsed["license"].get<std::string>());
            }
            if (parsed.contains("key") && parsed["key"].is_string()) {
                return unwrapLicenseString(parsed["key"].get<std::string>());
            }
            if (parsed.contains("activation_key") && parsed["activation_key"].is_string()) {
                return unwrapLicenseString(parsed["activation_key"].get<std::string>());
            }
            if (parsed.contains("product") && parsed.contains("signature")) {
                return s;
            }
        }
    } catch (...) {}

    return s;
}

LicenseInfo LicenseManager::verifyLicenseJson(const std::string& licenseJson) const {
    LicenseInfo info;
    std::string unwrapped = unwrapLicenseString(licenseJson);
    info.rawJson = unwrapped;

    nlohmann::json j;
    try {
        j = nlohmann::json::parse(unwrapped);
    } catch (const std::exception& e) {
        info.status = LicenseStatus::MalformedPayload;
        info.statusMessage = std::string("Malformed license payload: ") + e.what();
        return info;
    }

    if (!j.contains("product") || !j.contains("signature") || !j.contains("license_id")) {
        info.status = LicenseStatus::MalformedPayload;
        info.statusMessage = "License is missing mandatory fields (product, license_id, signature).";
        return info;
    }

    info.product = j.value("product", "");
    info.licenseId = j.value("license_id", "");
    info.edition = j.value("edition", "COMMERCIAL");
    info.customerId = j.value("customer_id", "");
    info.customerName = j.value("customer_name", "");
    info.issuedAt = j.value("issued_at", 0LL);
    info.maintenanceEnd = j.value("maintenance_end", 0LL);
    info.maxWorkstations = j.value("max_workstations", 1);
    info.deviceId = j.value("device_id", "ANY");
    info.perpetual = j.value("perpetual", true);
    info.plan = j.value("plan", info.perpetual ? "lifetime" : "subscription");

    if (j.contains("features") && j["features"].is_array()) {
        for (const auto& feat : j["features"]) {
            if (feat.is_string()) {
                info.features.push_back(feat.get<std::string>());
            }
        }
    }

    // Verify product name
    if (info.product != "ISIS-LAB") {
        info.status = LicenseStatus::InvalidProduct;
        info.statusMessage = "License product is '" + info.product + "', expected 'ISIS-LAB'.";
        return info;
    }

    // Verify cryptographic signature
    std::string signature = j.value("signature", "");
    std::string canonical = canonicalizePayload(unwrapped);

    if (!verifySignature(canonical, signature)) {
        info.status = LicenseStatus::InvalidSignature;
        info.statusMessage = "Cryptographic signature verification failed. License has been tampered with or signature is invalid.";
        return info;
    }

    // Check device binding if specified and not "ANY"
    if (!info.deviceId.empty() && info.deviceId != "ANY") {
        std::string currentHwid = getMachineFingerprint();
        if (info.deviceId != currentHwid) {
            info.status = LicenseStatus::DeviceMismatch;
            info.statusMessage = "License is bound to device " + info.deviceId + ", but current workstation is " + currentHwid;
            return info;
        }
    }

    // Check maintenance window
    auto now = std::chrono::duration_cast<std::chrono::seconds>(
        std::chrono::system_clock::now().time_since_epoch()).count();

    if (info.maintenanceEnd > 0 && now > info.maintenanceEnd) {
        if (info.perpetual) {
            info.status = LicenseStatus::MaintenanceExpired;
            info.statusMessage = "Perpetual license active. Maintenance and update support expired on timestamp " + std::to_string(info.maintenanceEnd);
        } else {
            info.status = LicenseStatus::MaintenanceExpired;
            info.statusMessage = "Term license expired.";
        }
        return info;
    }

    info.status = LicenseStatus::Valid;
    info.statusMessage = "License verified successfully. Edition: " + info.edition;
    return info;
}

void LicenseManager::initialize(const std::string& dataDirectory) {
    std::lock_guard<std::mutex> lock(m_mutex);
    m_licenseFilePath = dataDirectory + "/config/isislab.lic";

    // Attempt to load license file
    std::ifstream file(m_licenseFilePath);
    if (!file.is_open()) {
        // Fallback to local config/isislab.lic
        m_licenseFilePath = "config/isislab.lic";
        file.open(m_licenseFilePath);
    }

    if (file.is_open()) {
        std::stringstream ss;
        ss << file.rdbuf();
        file.close();
        m_currentLicense = verifyLicenseJson(ss.str());
        spdlog::info("[LicenseManager] Loaded license from {}: status={}", m_licenseFilePath, m_currentLicense.statusMessage);
    } else {
        m_currentLicense.status = LicenseStatus::NoLicense;
        m_currentLicense.statusMessage = "No license file found. System operating in unactivated safe diagnostic mode.";
        spdlog::warn("[LicenseManager] No license file found at {}. Safe diagnostic mode active.", m_licenseFilePath);
    }
    m_initialized = true;
}

LicenseInfo LicenseManager::loadLicenseFile(const std::string& filepath) {
    std::lock_guard<std::mutex> lock(m_mutex);
    std::ifstream file(filepath);
    if (!file.is_open()) {
        LicenseInfo err;
        err.status = LicenseStatus::NoLicense;
        err.statusMessage = "Failed to open license file: " + filepath;
        return err;
    }

    std::stringstream ss;
    ss << file.rdbuf();
    file.close();

    m_currentLicense = verifyLicenseJson(ss.str());
    m_licenseFilePath = filepath;
    return m_currentLicense;
}

bool LicenseManager::activateLicense(const std::string& licenseJson, std::string& outError) {
    outError.clear();
    LicenseInfo verified = verifyLicenseJson(licenseJson);
    if (verified.status != LicenseStatus::Valid && verified.status != LicenseStatus::MaintenanceExpired) {
        outError = verified.statusMessage;
        return false;
    }

    std::lock_guard<std::mutex> lock(m_mutex);
    m_currentLicense = verified;

    // Persist to file
    std::string targetPath = m_licenseFilePath.empty() ? "config/isislab.lic" : m_licenseFilePath;
    std::ofstream out(targetPath);
    if (out.is_open()) {
        out << verified.rawJson;
        out.close();
        spdlog::info("[LicenseManager] Successfully activated and saved license to {}", targetPath);
    } else {
        spdlog::warn("[LicenseManager] Activated license in memory, but failed to write to {}", targetPath);
    }

    return true;
}

LicenseInfo LicenseManager::getCurrentLicense() const {
    std::lock_guard<std::mutex> lock(m_mutex);
    return m_currentLicense;
}

} // namespace opensylab::core
