/**
 * @file DataDirectoryManager.cpp
 * @brief Implementation of the independent lab data directory manager.
 *
 * This module enforces the ISISlab Desktop architecture where program binaries
 * are strictly separated from lab data. The data directory can survive program
 * uninstallation, OS reinstallation, and drive letter changes.
 */

#include "utils/DataDirectoryManager.h"
#include "utils/Logger.h"
#include "version.h"

#include <nlohmann/json.hpp>

#include <algorithm>
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <random>
#include <sstream>

#ifdef _WIN32
#include <windows.h>
#include <shlobj.h>
#endif

// Forward-declare sqlite3 types to avoid pulling in the full header
// when only used for integrity checks.
struct sqlite3;
struct sqlite3_stmt;
extern "C" {
    int sqlite3_open(const char*, sqlite3**);
    int sqlite3_close(sqlite3*);
    int sqlite3_exec(sqlite3*, const char*, int(*)(void*,int,char**,char**), void*, char**);
    void sqlite3_free(void*);
    int sqlite3_prepare_v2(sqlite3*, const char*, int, sqlite3_stmt**, const char**);
    int sqlite3_step(sqlite3_stmt*);
    int sqlite3_finalize(sqlite3_stmt*);
    const unsigned char* sqlite3_column_text(sqlite3_stmt*, int);
}

#define SQLITE_OK    0
#define SQLITE_ROW   100

namespace opensylab::utils {

namespace fs = std::filesystem;
using json = nlohmann::json;

// =========================================================================
// Private helpers
// =========================================================================

std::string DataDirectoryManager::normalizePath(const std::string& path) {
    std::string result = path;
#ifdef _WIN32
    // Normalize forward slashes to backslashes on Windows
    std::replace(result.begin(), result.end(), '/', '\\');
    // Remove trailing backslash (unless it's a drive root like "D:\")
    while (result.size() > 3 && result.back() == '\\') {
        result.pop_back();
    }
#else
    // Remove trailing slash (unless root "/")
    while (result.size() > 1 && result.back() == '/') {
        result.pop_back();
    }
#endif
    return result;
}

std::string DataDirectoryManager::generateUuid() {
    std::random_device rd;
    std::mt19937_64 gen(rd());
    std::uniform_int_distribution<uint64_t> dist;

    const uint64_t a = dist(gen);
    const uint64_t b = dist(gen);

    // Format as UUID v4 (random)
    char buf[37];
    std::snprintf(buf, sizeof(buf),
        "%08x-%04x-4%03x-%04x-%012llx",
        static_cast<uint32_t>(a >> 32),
        static_cast<uint16_t>((a >> 16) & 0xFFFF),
        static_cast<uint16_t>(a & 0x0FFF),
        static_cast<uint16_t>(0x8000 | ((b >> 48) & 0x3FFF)),
        static_cast<unsigned long long>(b & 0x0000FFFFFFFFFFFF));
    return std::string(buf);
}

std::string DataDirectoryManager::currentIso8601() {
    const auto now = std::chrono::system_clock::now();
    const auto time_t_now = std::chrono::system_clock::to_time_t(now);
    std::tm tm_buf{};
#ifdef _WIN32
    localtime_s(&tm_buf, &time_t_now);
#else
    localtime_r(&time_t_now, &tm_buf);
#endif
    std::ostringstream oss;
    oss << std::put_time(&tm_buf, "%Y-%m-%dT%H:%M:%S");
    return oss.str();
}

bool DataDirectoryManager::createDirectories(const std::string& path) {
    std::error_code ec;
    fs::create_directories(fs::path(path), ec);
    return !ec;
}

// =========================================================================
// Discovery
// =========================================================================

std::optional<std::string> DataDirectoryManager::resolveDataDir(
    const std::string& cliDataDir,
    const std::string& envDataDir,
    const std::string& configDataDir)
{
    // Priority 1: CLI flag --data-dir
    if (!cliDataDir.empty()) {
        LOG_INFO("Data directory from CLI flag: {}", cliDataDir);
        return normalizePath(cliDataDir);
    }

    // Priority 2: Environment variable ISISLAB_DATA_DIR (with OPENSYLAB_DATA_DIR fallback)
    if (!envDataDir.empty()) {
        LOG_INFO("Data directory from ISISLAB_DATA_DIR env: {}", envDataDir);
        return normalizePath(envDataDir);
    }
    const char* legacyEnv = std::getenv("OPENSYLAB_DATA_DIR");
    if (legacyEnv && *legacyEnv) {
        LOG_INFO("Data directory from legacy OPENSYLAB_DATA_DIR env: {}", legacyEnv);
        return normalizePath(legacyEnv);
    }

    // Priority 3: Config file data_dir key
    if (!configDataDir.empty()) {
        LOG_INFO("Data directory from config file: {}", configDataDir);
        return normalizePath(configDataDir);
    }

    // Priority 4: Windows Registry
    auto registryDir = readDataDirFromRegistry();
    if (registryDir) {
        LOG_INFO("Data directory from Registry: {}", *registryDir);
        return normalizePath(*registryDir);
    }

    // No data directory found
    return std::nullopt;
}

std::optional<std::string> DataDirectoryManager::readDataDirFromRegistry() {
#ifdef _WIN32
    static constexpr const char* kSubkeys[] = {
        "SOFTWARE\\ISISlab",
        "SOFTWARE\\OpenSylab"
    };
    static const HKEY kRoots[] = {
        HKEY_LOCAL_MACHINE,
        HKEY_CURRENT_USER
    };

    for (HKEY root : kRoots) {
        for (const char* subkey : kSubkeys) {
            HKEY hKey = nullptr;
            LONG result = RegOpenKeyExA(
                root,
                subkey,
                0,
                KEY_READ | KEY_WOW64_64KEY,
                &hKey);

            if (result != ERROR_SUCCESS) {
                // Try 32-bit view as fallback
                result = RegOpenKeyExA(
                    root,
                    subkey,
                    0,
                    KEY_READ | KEY_WOW64_32KEY,
                    &hKey);
            }

            if (result == ERROR_SUCCESS && hKey != nullptr) {
                char buffer[MAX_PATH];
                DWORD bufferSize = sizeof(buffer);
                DWORD type = 0;

                result = RegQueryValueExA(
                    hKey, "DataDir", nullptr, &type,
                    reinterpret_cast<LPBYTE>(buffer), &bufferSize);

                RegCloseKey(hKey);

                if (result == ERROR_SUCCESS && type == REG_SZ && bufferSize > 1) {
                    return std::string(buffer, bufferSize - 1); // Remove null terminator
                }
            }
        }
    }

    return std::nullopt;
#else
    // Non-Windows: Registry not available
    return std::nullopt;
#endif
}

bool DataDirectoryManager::writeDataDirToRegistry(const std::string& dataDir) {
#ifdef _WIN32
    static const HKEY kRoots[] = {
        HKEY_LOCAL_MACHINE,
        HKEY_CURRENT_USER
    };

    for (HKEY root : kRoots) {
        HKEY hKey = nullptr;
        DWORD disposition = 0;

        LONG result = RegCreateKeyExA(
            root,
            "SOFTWARE\\ISISlab",
            0, nullptr,
            REG_OPTION_NON_VOLATILE,
            KEY_WRITE | KEY_WOW64_64KEY,
            nullptr,
            &hKey,
            &disposition);

        if (result == ERROR_SUCCESS && hKey != nullptr) {
            result = RegSetValueExA(
                hKey, "DataDir", 0, REG_SZ,
                reinterpret_cast<const BYTE*>(dataDir.c_str()),
                static_cast<DWORD>(dataDir.size() + 1));

            RegCloseKey(hKey);

            if (result == ERROR_SUCCESS) {
                LOG_INFO("Wrote DataDir to Registry: {}", dataDir);
                return true;
            }
        }
    }

    LOG_WARN("Failed to write DataDir to Registry in both HKLM and HKCU");
    return false;
#else
    (void)dataDir;
    return false;
#endif
}

// =========================================================================
// Validation
// =========================================================================

bool DataDirectoryManager::isRestrictedPath(const std::string& path) {
    const std::string normalized = normalizePath(path);
    std::string upper = normalized;
    std::transform(upper.begin(), upper.end(), upper.begin(),
        [](unsigned char c) { return static_cast<char>(std::toupper(c)); });

#ifdef _WIN32
    // Reject paths inside Program Files
    if (upper.find("\\PROGRAM FILES\\") != std::string::npos ||
        upper.find("\\PROGRAM FILES (X86)\\") != std::string::npos) {
        return true;
    }

    // Reject Windows temp directories
    char tempPath[MAX_PATH];
    if (GetTempPathA(MAX_PATH, tempPath)) {
        std::string tempUpper(tempPath);
        std::transform(tempUpper.begin(), tempUpper.end(), tempUpper.begin(),
            [](unsigned char c) { return static_cast<char>(std::toupper(c)); });
        if (upper.find(tempUpper) == 0) {
            return true;
        }
    }

    // Reject Windows directory itself
    if (upper.find("\\WINDOWS\\") != std::string::npos) {
        return true;
    }
#endif

    return false;
}

uint64_t DataDirectoryManager::getFreeDiskSpaceMB(const std::string& path) {
    std::error_code ec;
    const auto spaceInfo = fs::space(fs::path(path), ec);
    if (ec) {
        // If the exact path doesn't exist, try the drive root
        const std::string drive = path.substr(0, 3); // e.g., "D:\"
        const auto driveSpace = fs::space(fs::path(drive), ec);
        if (ec) {
            return 0;
        }
        return static_cast<uint64_t>(driveSpace.available / (1024 * 1024));
    }
    return static_cast<uint64_t>(spaceInfo.available / (1024 * 1024));
}

bool DataDirectoryManager::isWritable(const std::string& path) {
    // Ensure the directory exists first
    if (!fs::exists(fs::path(path))) {
        // Try creating it
        std::error_code ec;
        fs::create_directories(fs::path(path), ec);
        if (ec) {
            return false;
        }
    }

    // Try creating a temporary file to verify write access
    const std::string testFile = normalizePath(path) + 
#ifdef _WIN32
        "\\";
#else
        "/";
#endif
    const std::string fullTestPath = testFile + ".isislab_write_test";
    
    std::ofstream ofs(fullTestPath);
    if (!ofs.is_open()) {
        return false;
    }
    ofs << "write_test";
    ofs.close();

    // Clean up
    std::error_code ec;
    fs::remove(fs::path(fullTestPath), ec);
    return true;
}

bool DataDirectoryManager::validateDataDirectory(
    const std::string& path, std::string& errorMsg)
{
    const std::string normalized = normalizePath(path);

    // Check 1: Not a restricted path
    if (isRestrictedPath(normalized)) {
        errorMsg = "Cannot use Program Files, Windows, or TEMP directory for lab data. "
                   "Please choose a path on a separate drive (e.g., D:\\ISISlabData).";
        return false;
    }

    // Check 2: Path is not empty
    if (normalized.empty()) {
        errorMsg = "Data directory path is empty.";
        return false;
    }

    // Check 3: Sufficient disk space
    const uint64_t freeMB = getFreeDiskSpaceMB(normalized);
    if (freeMB < kMinFreeDiskSpaceMB) {
        errorMsg = "Insufficient disk space. At least " +
                   std::to_string(kMinFreeDiskSpaceMB) +
                   " MB required, but only " +
                   std::to_string(freeMB) + " MB available.";
        return false;
    }

    // Check 4: Writable
    if (!isWritable(normalized)) {
        errorMsg = "Cannot write to directory: " + normalized +
                   ". Check permissions.";
        return false;
    }

    return true;
}

// =========================================================================
// Manifest
// =========================================================================

bool DataDirectoryManager::hasManifest(const std::string& dataDir) {
    const std::string manifestPath = normalizePath(dataDir) +
#ifdef _WIN32
        "\\";
#else
        "/";
#endif
    return fs::exists(fs::path(manifestPath + kManifestFilename));
}

std::optional<ManifestInfo> DataDirectoryManager::readManifest(
    const std::string& dataDir)
{
    const std::string sep =
#ifdef _WIN32
        "\\";
#else
        "/";
#endif
    const std::string manifestPath = normalizePath(dataDir) + sep + kManifestFilename;

    std::ifstream ifs(manifestPath);
    if (!ifs.is_open()) {
        LOG_WARN("Cannot open manifest: {}", manifestPath);
        return std::nullopt;
    }

    try {
        const json j = json::parse(ifs);

        // Validate type field
        if (!j.contains("type") || j["type"] != "isislab_data_directory") {
            LOG_WARN("Invalid manifest type in: {}", manifestPath);
            return std::nullopt;
        }

        ManifestInfo info;
        info.labId             = j.value("lab_id", "");
        info.labName           = j.value("lab_name", "");
        info.schemaVersion     = j.value("schema_version", 0);
        info.createdAt         = j.value("created_at", "");
        info.lastAccessed      = j.value("last_accessed", "");
        info.appVersionCreated = j.value("app_version_created", "");
        info.appVersionLast    = j.value("app_version_last", "");
        info.databaseFile      = j.value("database_file", "database/opensylab.db");
        info.checksumSha256    = j.value("checksum_sha256", "");

        return info;
    } catch (const json::exception& e) {
        LOG_WARN("Failed to parse manifest {}: {}", manifestPath, e.what());
        return std::nullopt;
    }
}

bool DataDirectoryManager::writeManifest(
    const std::string& dataDir, const ManifestInfo& info)
{
    const std::string sep =
#ifdef _WIN32
        "\\";
#else
        "/";
#endif
    const std::string manifestPath = normalizePath(dataDir) + sep + kManifestFilename;

    json j;
    j["type"]                = "isislab_data_directory";
    j["version"]             = "1.0";
    j["lab_id"]              = info.labId;
    j["lab_name"]            = info.labName;
    j["schema_version"]      = info.schemaVersion;
    j["created_at"]          = info.createdAt;
    j["last_accessed"]       = info.lastAccessed;
    j["app_version_created"] = info.appVersionCreated;
    j["app_version_last"]    = info.appVersionLast;
    j["database_file"]       = info.databaseFile;
    j["checksum_sha256"]     = info.checksumSha256;

    std::ofstream ofs(manifestPath);
    if (!ofs.is_open()) {
        LOG_WARN("Cannot write manifest to: {}", manifestPath);
        return false;
    }

    ofs << j.dump(2);
    ofs.close();

    LOG_INFO("Manifest written to: {}", manifestPath);
    return true;
}

bool DataDirectoryManager::updateManifest(
    const std::string& dataDir, const std::string& appVersion)
{
    auto info = readManifest(dataDir);
    if (!info) {
        LOG_WARN("Cannot update manifest — failed to read existing manifest in: {}", dataDir);
        return false;
    }

    info->lastAccessed   = currentIso8601();
    info->appVersionLast = appVersion;

    return writeManifest(dataDir, *info);
}

// =========================================================================
// Initialization
// =========================================================================

bool DataDirectoryManager::initializeDataDirectory(
    const std::string& path, const std::string& labName, std::string& errorMsg)
{
    const std::string root = normalizePath(path);
    const std::string sep =
#ifdef _WIN32
        "\\";
#else
        "/";
#endif

    // Check if manifest already exists — do NOT overwrite
    if (hasManifest(root)) {
        errorMsg = "Data directory already contains an ISISlab installation. "
                   "Use 're-link existing data' instead of creating new data.";
        return false;
    }

    // Create directory structure
    const std::vector<std::string> subdirs = {
        root + sep + "database",
        root + sep + "files" + sep + "attachments",
        root + sep + "files" + sep + "reports",
        root + sep + "files" + sep + "exports",
        root + sep + "config",
        root + sep + "config" + sep + "secrets",
        root + sep + "audit",
        root + sep + "temp",
    };

    for (const auto& dir : subdirs) {
        if (!createDirectories(dir)) {
            errorMsg = "Failed to create directory: " + dir;
            return false;
        }
    }

    // Generate secrets if they don't exist
    const std::string hmacKeyPath = root + sep + "config" + sep + "secrets" + sep + "audit_hmac.key";
    const std::string jwtKeyPath  = root + sep + "config" + sep + "secrets" + sep + "jwt_secret.key";

    auto generateAndWriteKey = [](const std::string& keyPath) -> bool {
        if (fs::exists(fs::path(keyPath))) {
            return true; // Already exists
        }
        // Generate a 64-character hex key (32 bytes of entropy)
        std::random_device rd;
        std::mt19937_64 gen(rd());
        std::uniform_int_distribution<uint64_t> dist;
        std::ostringstream oss;
        for (int i = 0; i < 4; ++i) {
            oss << std::hex << std::setfill('0') << std::setw(16) << dist(gen);
        }
        std::ofstream ofs(keyPath);
        if (!ofs.is_open()) return false;
        ofs << oss.str();
        ofs.close();
        return true;
    };

    if (!generateAndWriteKey(hmacKeyPath)) {
        errorMsg = "Failed to generate audit HMAC key at: " + hmacKeyPath;
        return false;
    }
    if (!generateAndWriteKey(jwtKeyPath)) {
        errorMsg = "Failed to generate JWT secret key at: " + jwtKeyPath;
        return false;
    }

    // Write manifest
    ManifestInfo manifest;
    manifest.labId             = generateUuid();
    manifest.labName           = labName;
    manifest.schemaVersion     = 0; // Will be set after DB init
    manifest.createdAt         = currentIso8601();
    manifest.lastAccessed      = manifest.createdAt;
    manifest.appVersionCreated = OPENSYLAB_VERSION;
    manifest.appVersionLast    = OPENSYLAB_VERSION;
    manifest.databaseFile      = "database/opensylab.db";

    if (!writeManifest(root, manifest)) {
        errorMsg = "Failed to write data manifest.";
        return false;
    }

    LOG_INFO("Initialized new lab data directory: {}", root);
    LOG_INFO("  Lab ID:   {}", manifest.labId);
    LOG_INFO("  Lab Name: {}", manifest.labName);

    return true;
}

// =========================================================================
// Path construction
// =========================================================================

DataDirInfo DataDirectoryManager::buildPaths(const std::string& rootPath) {
    return buildPaths(rootPath, "");
}

DataDirInfo DataDirectoryManager::buildPaths(
    const std::string& rootPath, const std::string& backupDir)
{
    const std::string root = normalizePath(rootPath);
    const std::string sep =
#ifdef _WIN32
        "\\";
#else
        "/";
#endif

    DataDirInfo info;
    info.rootPath     = root;
    const std::string isisDb = root + sep + "database" + sep + "isislab.db";
    const std::string legacyDb = root + sep + "database" + sep + "opensylab.db";
    info.databasePath = fs::exists(fs::path(isisDb)) ? isisDb : legacyDb;
    info.filesPath    = root + sep + "files";
    info.configPath   = root + sep + "config";
    info.auditPath    = root + sep + "audit";
    info.tempPath     = root + sep + "temp";
    info.secretsPath  = root + sep + "config" + sep + "secrets";
    info.backupPath   = backupDir.empty() ? "" : normalizePath(backupDir);

    return info;
}

// =========================================================================
// Integrity
// =========================================================================

bool DataDirectoryManager::checkDatabaseIntegrity(
    const std::string& dbPath, std::string& errorMsg)
{
    if (!fs::exists(fs::path(dbPath))) {
        // Database doesn't exist yet — that's OK for a new installation
        return true;
    }

    sqlite3* db = nullptr;
    int rc = sqlite3_open(dbPath.c_str(), &db);
    if (rc != SQLITE_OK) {
        errorMsg = "Cannot open database for integrity check: " + dbPath;
        if (db) sqlite3_close(db);
        return false;
    }

    // Run PRAGMA integrity_check (returns "ok" if healthy)
    bool isHealthy = false;
    std::string details;

    sqlite3_stmt* stmt = nullptr;
    rc = sqlite3_prepare_v2(db, "PRAGMA integrity_check;", -1, &stmt, nullptr);
    if (rc == SQLITE_OK) {
        while (sqlite3_step(stmt) == SQLITE_ROW) {
            const auto* text = reinterpret_cast<const char*>(
                sqlite3_column_text(stmt, 0));
            if (text) {
                const std::string result(text);
                if (result == "ok") {
                    isHealthy = true;
                } else {
                    if (!details.empty()) details += "; ";
                    details += result;
                }
            }
        }
        sqlite3_finalize(stmt);
    } else {
        errorMsg = "Failed to prepare integrity check query.";
        sqlite3_close(db);
        return false;
    }

    sqlite3_close(db);

    if (!isHealthy) {
        errorMsg = "Database integrity check failed: " + details;
        LOG_WARN("Database integrity check FAILED for {}: {}", dbPath, details);
        return false;
    }

    LOG_INFO("Database integrity check passed for: {}", dbPath);
    return true;
}

} // namespace opensylab::utils
