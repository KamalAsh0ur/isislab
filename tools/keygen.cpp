#include <iostream>
#include <fstream>
#include <sstream>
#include <string>
#include <vector>
#include <chrono>
#include <iomanip>
#include <algorithm>
#include <openssl/evp.h>
#include <openssl/rsa.h>
#include <openssl/pem.h>
#include <openssl/bio.h>
#include <openssl/buffer.h>
#include <openssl/err.h>
#include <openssl/sha.h>
#include <nlohmann/json.hpp>

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#endif

using json = nlohmann::json;

namespace {

// Base64 encode
std::string base64Encode(const unsigned char* buffer, size_t length) {
    BIO* bio = BIO_new(BIO_s_mem());
    BIO* b64 = BIO_new(BIO_f_base64());
    BIO_set_flags(b64, BIO_FLAGS_BASE64_NO_NL);
    bio = BIO_push(b64, bio);
    BIO_write(bio, buffer, static_cast<int>(length));
    BIO_flush(bio);
    BUF_MEM* bufferPtr = nullptr;
    BIO_get_mem_ptr(bio, &bufferPtr);
    std::string result(bufferPtr->data, bufferPtr->length);
    BIO_free_all(bio);
    return result;
}

std::string base64Encode(const std::string& input) {
    return base64Encode(reinterpret_cast<const unsigned char*>(input.data()), input.size());
}

// Canonicalize JSON (lexicographically ordered keys, omitting signature)
std::string canonicalize(const json& j) {
    json canonical = json::object();
    for (auto it = j.begin(); it != j.end(); ++it) {
        if (it.key() != "signature") {
            canonical[it.key()] = it.value();
        }
    }
    return canonical.dump();
}

// Sign canonical payload with RSA-2048 private key (SHA-256)
std::string signPayload(const std::string& canonicalPayload, const std::string& privKeyFile) {
    BIO* bio = BIO_new_file(privKeyFile.c_str(), "r");
    if (!bio) {
        std::cerr << "[-] Error: Unable to open private key file: " << privKeyFile << "\n";
        return "";
    }
    EVP_PKEY* pkey = PEM_read_bio_PrivateKey(bio, nullptr, nullptr, nullptr);
    BIO_free(bio);
    if (!pkey) {
        std::cerr << "[-] Error: Failed to parse PEM private key from " << privKeyFile << "\n";
        return "";
    }

    EVP_MD_CTX* mdctx = EVP_MD_CTX_new();
    if (!mdctx) {
        EVP_PKEY_free(pkey);
        return "";
    }

    if (EVP_DigestSignInit(mdctx, nullptr, EVP_sha256(), nullptr, pkey) <= 0 ||
        EVP_DigestSignUpdate(mdctx, canonicalPayload.data(), canonicalPayload.size()) <= 0) {
        EVP_MD_CTX_free(mdctx);
        EVP_PKEY_free(pkey);
        return "";
    }

    size_t reqLen = 0;
    EVP_DigestSignFinal(mdctx, nullptr, &reqLen);
    std::vector<unsigned char> sig(reqLen);
    if (EVP_DigestSignFinal(mdctx, sig.data(), &reqLen) <= 0) {
        EVP_MD_CTX_free(mdctx);
        EVP_PKEY_free(pkey);
        return "";
    }

    EVP_MD_CTX_free(mdctx);
    EVP_PKEY_free(pkey);

    return base64Encode(sig.data(), reqLen);
}

// Machine fingerprint detection
std::string getMachineFingerprint() {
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

std::string resolvePrivateKeyPath(const std::string& userSpecifiedPath, const char* argv0) {
    if (!userSpecifiedPath.empty()) {
        std::ifstream f(userSpecifiedPath);
        if (f.good()) return userSpecifiedPath;
    }

    std::vector<std::string> candidates = {
        "config/isislab_private_key.pem",
        "../config/isislab_private_key.pem",
        "../../config/isislab_private_key.pem",
        "D:/isislab/config/isislab_private_key.pem",
        "D:\\isislab\\config\\isislab_private_key.pem"
    };

    if (argv0) {
        std::string exePath(argv0);
        size_t lastSlash = exePath.find_last_of("/\\");
        if (lastSlash != std::string::npos) {
            std::string exeDir = exePath.substr(0, lastSlash);
            candidates.push_back(exeDir + "/isislab_private_key.pem");
            candidates.push_back(exeDir + "/config/isislab_private_key.pem");
            candidates.push_back(exeDir + "/../config/isislab_private_key.pem");
        }
    }

    for (const auto& path : candidates) {
        std::ifstream test(path);
        if (test.good()) {
            return path;
        }
    }

    return userSpecifiedPath.empty() ? "config/isislab_private_key.pem" : userSpecifiedPath;
}

// Trim whitespace
std::string trim(const std::string& str) {
    size_t first = str.find_first_not_of(" \t\r\n");
    if (first == std::string::npos) return "";
    size_t last = str.find_last_not_of(" \t\r\n");
    return str.substr(first, (last - first + 1));
}

} // namespace

int main(int argc, char* argv[]) {
    std::string hwid;
    std::string customerName = "Alexandria Clinical Laboratories";
    std::string plan = "lifetime"; // lifetime | trial | subscription
    int days = 0;
    std::string edition = "ENTERPRISE";
    std::string privKeyPath;
    std::string outFile;
    int maxWorkstations = 10;
    bool keyOnly = false;
    bool jsonOnly = false;
    bool interactive = (argc <= 1);

    for (int i = 1; i < argc; ++i) {
        std::string arg = argv[i];
        if (arg == "--interactive" || arg == "-i") {
            interactive = true;
        } else if ((arg == "--hwid" || arg == "-w") && i + 1 < argc) {
            hwid = argv[++i];
        } else if (arg == "--this-pc") {
            hwid = getMachineFingerprint();
        } else if (arg == "--current-hwid") {
            std::cout << getMachineFingerprint() << "\n";
            return 0;
        } else if ((arg == "--customer" || arg == "-c") && i + 1 < argc) {
            customerName = argv[++i];
        } else if ((arg == "--plan" || arg == "-p") && i + 1 < argc) {
            plan = argv[++i];
        } else if ((arg == "--days" || arg == "-d") && i + 1 < argc) {
            days = std::stoi(argv[++i]);
        } else if ((arg == "--edition" || arg == "-e") && i + 1 < argc) {
            edition = argv[++i];
        } else if ((arg == "--workstations" || arg == "-m") && i + 1 < argc) {
            maxWorkstations = std::stoi(argv[++i]);
        } else if ((arg == "--priv" || arg == "-k") && i + 1 < argc) {
            privKeyPath = argv[++i];
        } else if ((arg == "--out" || arg == "-o") && i + 1 < argc) {
            outFile = argv[++i];
        } else if (arg == "--key-only" || arg == "-q") {
            keyOnly = true;
        } else if (arg == "--json" || arg == "-j") {
            jsonOnly = true;
        } else if (arg == "--help" || arg == "-h") {
            std::cout << "ISIS Lab Keygen (@keygen) — ISIS Lab maintainers\n"
                      << "Usage:\n"
                      << "  keygen [options]\n\n"
                      << "Options:\n"
                      << "  -i, --interactive          Run interactive key generation wizard\n"
                      << "  -w, --hwid <ID>            Workstation Hardware ID (e.g. ISIS-HWID-XXXXXX or ANY)\n"
                      << "      --this-pc              Use current machine's HWID\n"
                      << "      --current-hwid         Print current machine's HWID and exit\n"
                      << "  -c, --customer <NAME>      Client / Laboratory name\n"
                      << "  -p, --plan <TYPE>          Plan type: lifetime (default), trial, subscription\n"
                      << "  -d, --days <N>             Duration in days (for trial/subscription)\n"
                      << "  -e, --edition <NAME>       Edition: ENTERPRISE (default), PROFESSIONAL\n"
                      << "  -m, --workstations <N>     Max workstations (default: 10)\n"
                      << "  -k, --priv <FILE>          Path to private key (auto-resolved if omitted)\n"
                      << "  -o, --out <FILE>           Output path to save isislab.lic\n"
                      << "  -q, --key-only             Print only the armored ISIS-ACT- key\n"
                      << "  -j, --json                 Print only the signed JSON payload\n"
                      << "  -h, --help                 Show this help message\n";
            return 0;
        }
    }

    privKeyPath = resolvePrivateKeyPath(privKeyPath, argv[0]);

    if (interactive) {
        std::string currentHwid = getMachineFingerprint();
        std::cout << "=========================================================\n";
        std::cout << "          ISIS Lab Activation Key Generator (@keygen)     \n";
        std::cout << "        ISIS Lab maintainers — Developer: ISIS Lab maintainers       \n";
        std::cout << "           Support / WhatsApp: +200000000000             \n";
        std::cout << "=========================================================\n";
        std::cout << "Current Workstation HWID: " << currentHwid << "\n\n";

        std::cout << "Enter Hardware Machine Code (HWID) [Enter for current: " << currentHwid << ", or 'ANY']: ";
        std::string inputHwid;
        std::getline(std::cin, inputHwid);
        inputHwid = trim(inputHwid);
        if (!inputHwid.empty()) {
            hwid = inputHwid;
        } else {
            hwid = currentHwid;
        }

        std::cout << "Enter Laboratory / Customer Name [default: Alexandria Clinical Lab]: ";
        std::string inputCust;
        std::getline(std::cin, inputCust);
        inputCust = trim(inputCust);
        if (!inputCust.empty()) {
            customerName = inputCust;
        }

        std::cout << "\nSelect License Plan:\n";
        std::cout << "  [1] Lifetime Activation (Perpetual Enterprise - Recommended)\n";
        std::cout << "  [2] Free Trial (30 Days)\n";
        std::cout << "  [3] Subscription (1 Year - 365 Days)\n";
        std::cout << "  [4] Custom Duration (Specify Days)\n";
        std::cout << "Choice [1-4, default: 1]: ";
        std::string planChoice;
        std::getline(std::cin, planChoice);
        planChoice = trim(planChoice);

        if (planChoice == "2") {
            plan = "trial";
            days = 30;
        } else if (planChoice == "3") {
            plan = "subscription";
            days = 365;
        } else if (planChoice == "4") {
            plan = "subscription";
            std::cout << "Enter duration in days: ";
            std::string daysStr;
            std::getline(std::cin, daysStr);
            days = std::max(1, std::stoi(trim(daysStr)));
        } else {
            plan = "lifetime";
            days = 0;
        }

        std::cout << "\nSelect Edition:\n";
        std::cout << "  [1] Enterprise (Full clinical features)\n";
        std::cout << "  [2] Professional\n";
        std::cout << "Choice [1-2, default: 1]: ";
        std::string edChoice;
        std::getline(std::cin, edChoice);
        edChoice = trim(edChoice);
        if (edChoice == "2") {
            edition = "PROFESSIONAL";
        } else {
            edition = "ENTERPRISE";
        }
    }

    if (hwid.empty()) {
        hwid = "ANY";
    }

    auto now = std::chrono::duration_cast<std::chrono::seconds>(
        std::chrono::system_clock::now().time_since_epoch()).count();

    bool perpetual = (plan == "lifetime");
    int64_t maintenanceEnd = 0;

    if (perpetual) {
        // 2099-01-01 horizon for lifetime
        maintenanceEnd = 4070908800ULL;
    } else {
        if (days <= 0) days = (plan == "trial") ? 30 : 365;
        maintenanceEnd = now + (static_cast<int64_t>(days) * 86400LL);
    }

    // Build unique license ID
    std::stringstream licIdSs;
    licIdSs << "LIC-" << (plan == "lifetime" ? "PERP" : (plan == "trial" ? "TRL" : "SUB"))
            << "-" << now % 10000000;
    std::string licenseId = licIdSs.str();

    json lic = {
        {"product", "ISIS-LAB"},
        {"license_id", licenseId},
        {"edition", edition},
        {"customer_id", "CUST-" + std::to_string(now % 100000)},
        {"customer_name", customerName},
        {"issued_at", now},
        {"maintenance_end", maintenanceEnd},
        {"max_workstations", maxWorkstations},
        {"device_id", hwid},
        {"perpetual", perpetual},
        {"plan", plan},
        {"features", {
            "CLINICAL_LIMS",
            "ADVANCED_INTERPRETATIONS",
            "BARCODE_PRINTING",
            "OFFLINE_BACKUP",
            "LONGITUDINAL_ANALYTICS",
            "LAB_TO_LAB_REFERRALS",
            "PATIENT_CONSENT",
            "INVENTORY_TRACKING",
            "ACCOUNTING_FINANCE"
        }}
    };

    std::string canonical = canonicalize(lic);
    std::string signature = signPayload(canonical, privKeyPath);
    if (signature.empty()) {
        std::cerr << "[-] Error: Failed to generate cryptographic signature using private key: " << privKeyPath << "\n";
        return 1;
    }

    lic["signature"] = signature;
    std::string fullJson = lic.dump();
    std::string armoredKey = "ISIS-ACT-" + base64Encode(fullJson);

    if (!outFile.empty()) {
        std::ofstream out(outFile);
        if (out.is_open()) {
            out << lic.dump(2);
            out.close();
            if (!keyOnly && !jsonOnly) {
                std::cout << "[+] Saved license file to: " << outFile << "\n";
            }
        } else {
            std::cerr << "[-] Error: Could not write to " << outFile << "\n";
        }
    }

    if (keyOnly) {
        std::cout << armoredKey << "\n";
        return 0;
    }

    if (jsonOnly) {
        std::cout << lic.dump(2) << "\n";
        return 0;
    }

    std::cout << "\n=========================================================\n";
    std::cout << "           ACTIVATION DETAILS GENERATED                   \n";
    std::cout << "=========================================================\n";
    std::cout << "Customer Name:   " << customerName << "\n";
    std::cout << "Hardware ID:     " << hwid << "\n";
    std::cout << "Plan Type:       " << plan << (perpetual ? " (Lifetime Perpetual)" : " (" + std::to_string(days) + " Days)") << "\n";
    std::cout << "License ID:      " << licenseId << "\n";
    std::cout << "Edition:         " << edition << "\n";
    std::cout << "Workstations:    " << maxWorkstations << "\n";
    std::cout << "Signing Key:     " << privKeyPath << "\n";
    std::cout << "---------------------------------------------------------\n";
    std::cout << ">>> COPY-PASTE ACTIVATION KEY (Send to Customer):\n";
    std::cout << armoredKey << "\n";
    std::cout << "---------------------------------------------------------\n";
    std::cout << ">>> ARMORED KEY BLOCK:\n";
    std::cout << "-----BEGIN ISIS LAB ACTIVATION KEY-----\n";
    std::cout << base64Encode(fullJson) << "\n";
    std::cout << "-----END ISIS LAB ACTIVATION KEY-----\n";
    std::cout << "=========================================================\n";
    std::cout << "[+] Activation key generation complete!\n";

    return 0;
}
