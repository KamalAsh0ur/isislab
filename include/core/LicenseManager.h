#ifndef OPENSYLAB_CORE_LICENSE_MANAGER_H
#define OPENSYLAB_CORE_LICENSE_MANAGER_H

#include <string>
#include <vector>
#include <mutex>
#include <cstdint>
#include <nlohmann/json.hpp>

namespace opensylab::core {

enum class LicenseStatus {
    Valid,
    MaintenanceExpired,
    InvalidSignature,
    InvalidProduct,
    MalformedPayload,
    DeviceMismatch,
    NoLicense
};

struct LicenseInfo {
    std::string product;
    std::string licenseId;
    std::string edition;
    std::string customerId;
    std::string customerName;
    int64_t issuedAt{0};
    int64_t maintenanceEnd{0};
    int maxWorkstations{1};
    std::string deviceId;
    std::vector<std::string> features;
    std::string rawJson;
    LicenseStatus status{LicenseStatus::NoLicense};
    std::string statusMessage;
    bool perpetual{true};
    std::string plan{"lifetime"};

    bool isValid() const {
        // Open-source edition (MIT): no activation key is required.
        // A fresh install with no license file runs fully unlocked;
        // signed license files remain supported for support contracts.
        return status == LicenseStatus::Valid || status == LicenseStatus::MaintenanceExpired
            || status == LicenseStatus::NoLicense;
    }

    bool hasFeature(const std::string& feature) const {
        if (status == LicenseStatus::NoLicense) return true;
        if (!isValid()) return false;
        for (const auto& f : features) {
            if (f == feature || f == "*") return true;
        }
        return false;
    }

    nlohmann::json toJson() const;
};

class LicenseManager {
public:
    static LicenseManager& instance();

    // Unwrap armored license (ISIS-ACT-..., block, wrapped JSON, or raw JSON)
    static std::string unwrapLicenseString(const std::string& input);

    // Initialize with data directory (checks <dataDir>/config/isislab.lic)
    void initialize(const std::string& dataDirectory);

    // Verify and parse a license JSON string without changing active state
    LicenseInfo verifyLicenseJson(const std::string& licenseJson) const;

    // Load and activate license from file
    LicenseInfo loadLicenseFile(const std::string& filepath);

    // Activate a new license string, save to active license file, and update state
    bool activateLicense(const std::string& licenseJson, std::string& outError);

    // Get currently active license
    LicenseInfo getCurrentLicense() const;

    // Get hardware fingerprint for device binding
    static std::string getMachineFingerprint();

    // Canonicalize payload for deterministic signature verification
    static std::string canonicalizePayload(const std::string& rawJson);

    // Cryptographic signature verification using embedded ISIS Lab public key
    static bool verifySignature(const std::string& canonicalPayload, const std::string& base64Signature);

    // Embedded ISIS Lab maintainers RSA public key
    static std::string getPublicKeyPem();

    // Set custom public key for unit testing verification edge cases
    void setCustomPublicKeyPem(const std::string& pubKeyPem);
    void resetPublicKeyPem();

private:
    LicenseManager() = default;
    ~LicenseManager() = default;
    LicenseManager(const LicenseManager&) = delete;
    LicenseManager& operator=(const LicenseManager&) = delete;

    mutable std::mutex m_mutex;
    std::string m_licenseFilePath;
    LicenseInfo m_currentLicense;
    std::string m_customPublicKeyPem;
    bool m_initialized{false};
};

} // namespace opensylab::core

#endif // OPENSYLAB_CORE_LICENSE_MANAGER_H
