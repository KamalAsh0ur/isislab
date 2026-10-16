/**
 * @file DataDirectoryManager.h
 * @brief Manages the independent lab data directory for ISISlab Desktop.
 *
 * ISISlab separates program binaries (C:\Program Files\ISIS lab) from lab data
 * (e.g., D:\ISISlabData). This class handles discovery, validation, creation,
 * and integrity checking of the lab data directory.
 *
 * Data directory resolution order:
 *   1. CLI flag:     --data-dir <path>
 *   2. Environment:  ISISLAB_DATA_DIR
 *   3. Config file:  data_dir = <path>
 *   4. Registry:     HKLM\SOFTWARE\ISISlab\DataDir
 *   5. Fallback:     Error — no data directory configured
 */

#pragma once
#include <cstdint>
#include <optional>
#include <string>
#include <vector>

namespace opensylab::utils {

/**
 * @brief Resolved paths within the lab data directory.
 */
struct DataDirInfo {
    std::string rootPath;       ///< e.g., D:\ISISlabData
    std::string databasePath;   ///< e.g., D:\ISISlabData\database\opensylab.db
    std::string filesPath;      ///< e.g., D:\ISISlabData\files
    std::string configPath;     ///< e.g., D:\ISISlabData\config
    std::string auditPath;      ///< e.g., D:\ISISlabData\audit
    std::string tempPath;       ///< e.g., D:\ISISlabData\temp
    std::string secretsPath;    ///< e.g., D:\ISISlabData\config\secrets
    std::string backupPath;     ///< User-configured backup destination
};

/**
 * @brief Information parsed from isislab_data.manifest.
 */
struct ManifestInfo {
    std::string labId;
    std::string labName;
    int schemaVersion{0};
    std::string createdAt;
    std::string lastAccessed;
    std::string appVersionCreated;
    std::string appVersionLast;
    std::string databaseFile;
    std::string checksumSha256;
};

/**
 * @brief Manages the independent lab data directory lifecycle.
 *
 * Responsibilities:
 *   - Resolve which data directory to use (CLI > env > config > Registry)
 *   - Validate that a path is suitable for lab data storage
 *   - Create the directory structure and manifest for new installations
 *   - Read and verify manifest for reinstallation/re-linking
 *   - Check database integrity before use
 *   - Build canonical sub-paths from the root data directory
 */
class DataDirectoryManager {
public:
    /// Manifest filename written at the root of every data directory.
    static constexpr const char* kManifestFilename = "isislab_data.manifest";

    /// Minimum free disk space required (in megabytes).
    static constexpr uint64_t kMinFreeDiskSpaceMB = 500;

    // -----------------------------------------------------------------
    // Discovery
    // -----------------------------------------------------------------

    /**
     * @brief Resolve the lab data directory using the standard priority chain.
     *
     * @param cliDataDir    Value from --data-dir flag (highest priority).
     * @param envDataDir    Value from ISISLAB_DATA_DIR env var.
     * @param configDataDir Value from opensylab.conf data_dir key.
     * @return Resolved path, or std::nullopt if none found.
     */
    static std::optional<std::string> resolveDataDir(
        const std::string& cliDataDir,
        const std::string& envDataDir,
        const std::string& configDataDir);

    /**
     * @brief Read DataDir from Windows Registry (HKLM\SOFTWARE\ISISlab\DataDir).
     * @return The registry value, or std::nullopt if not found / not on Windows.
     */
    static std::optional<std::string> readDataDirFromRegistry();

    /**
     * @brief Write DataDir to Windows Registry.
     * @return true on success.
     */
    static bool writeDataDirToRegistry(const std::string& dataDir);

    // -----------------------------------------------------------------
    // Validation
    // -----------------------------------------------------------------

    /**
     * @brief Validate that a path is suitable as a lab data directory.
     *
     * Checks:
     *   - Path is not inside Program Files or a TEMP directory
     *   - Path is writable
     *   - Sufficient free disk space (>= kMinFreeDiskSpaceMB)
     *   - If directory exists and contains a manifest, it must be valid
     *
     * @param path     Candidate directory path.
     * @param errorMsg Populated with a human-readable error on failure.
     * @return true if the path is valid for use.
     */
    static bool validateDataDirectory(const std::string& path,
                                       std::string& errorMsg);

    /**
     * @brief Check whether a path resides inside Program Files or TEMP.
     */
    static bool isRestrictedPath(const std::string& path);

    /**
     * @brief Get free disk space in megabytes for the drive containing `path`.
     */
    static uint64_t getFreeDiskSpaceMB(const std::string& path);

    /**
     * @brief Test write access by creating and removing a temporary file.
     */
    static bool isWritable(const std::string& path);

    // -----------------------------------------------------------------
    // Manifest
    // -----------------------------------------------------------------

    /**
     * @brief Check if a manifest file exists in the given directory.
     */
    static bool hasManifest(const std::string& dataDir);

    /**
     * @brief Read and parse the manifest from the data directory.
     * @return Parsed ManifestInfo, or std::nullopt on read/parse failure.
     */
    static std::optional<ManifestInfo> readManifest(const std::string& dataDir);

    /**
     * @brief Write a new manifest to the data directory.
     */
    static bool writeManifest(const std::string& dataDir,
                               const ManifestInfo& info);

    /**
     * @brief Update the manifest's lastAccessed and appVersionLast fields.
     */
    static bool updateManifest(const std::string& dataDir,
                                const std::string& appVersion);

    // -----------------------------------------------------------------
    // Initialization
    // -----------------------------------------------------------------

    /**
     * @brief Create the full data directory structure for a new installation.
     *
     * Creates:
     *   dataDir/database/
     *   dataDir/files/attachments/
     *   dataDir/files/reports/
     *   dataDir/files/exports/
     *   dataDir/config/
     *   dataDir/config/secrets/
     *   dataDir/audit/
     *   dataDir/temp/
     *   dataDir/isislab_data.manifest
     *
     * @param path     Root data directory path.
     * @param labName  Human-readable lab name for the manifest.
     * @param errorMsg Populated with error details on failure.
     * @return true on success.
     */
    static bool initializeDataDirectory(const std::string& path,
                                         const std::string& labName,
                                         std::string& errorMsg);

    // -----------------------------------------------------------------
    // Path construction
    // -----------------------------------------------------------------

    /**
     * @brief Build all canonical sub-paths from the root data directory.
     */
    static DataDirInfo buildPaths(const std::string& rootPath);

    /**
     * @brief Build paths with a custom backup directory.
     */
    static DataDirInfo buildPaths(const std::string& rootPath,
                                   const std::string& backupDir);

    // -----------------------------------------------------------------
    // Integrity
    // -----------------------------------------------------------------

    /**
     * @brief Run SQLite PRAGMA integrity_check on the database file.
     *
     * @param dbPath   Full path to the .db file.
     * @param errorMsg Populated with details on failure.
     * @return true if the database passes integrity checks.
     */
    static bool checkDatabaseIntegrity(const std::string& dbPath,
                                        std::string& errorMsg);

private:
    /**
     * @brief Generate a UUID v4 string for lab identification.
     */
    static std::string generateUuid();

    /**
     * @brief Get current time as ISO 8601 string.
     */
    static std::string currentIso8601();

    /**
     * @brief Recursively create directories (like mkdir -p).
     */
    static bool createDirectories(const std::string& path);

    /**
     * @brief Normalize path separators to backslash on Windows.
     */
    static std::string normalizePath(const std::string& path);
};

} // namespace opensylab::utils
