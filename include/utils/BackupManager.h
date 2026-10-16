/**
 * @file BackupManager.h
 * @brief Enterprise-grade offline backup and restore engine for ISISlab Desktop.
 *
 * Provides:
 *   - WAL-consistent online SQLite backup (using sqlite3_backup API)
 *   - Integrity verification (PRAGMA integrity_check + SHA256)
 *   - Backup catalog management (backup_manifest.json / backups.json)
 *   - Safe atomic restore with rollback protection
 *   - Zero data loss or corruption during ongoing transactions
 */

#pragma once

#include <cstdint>
#include <optional>
#include <string>
#include <vector>

namespace opensylab::utils {

struct BackupMetadata {
    std::string id;               ///< Unique backup identifier (e.g., "backup_20261015_153000")
    std::string filename;         ///< Backup database filename
    std::string fullPath;         ///< Absolute path to backup file
    std::string timestamp;        ///< ISO 8601 creation timestamp
    uint64_t    sizeBytes{0};     ///< File size in bytes
    std::string checksumSha256;   ///< Cryptographic SHA-256 hash
    bool        verified{false};  ///< Result of PRAGMA integrity_check
    std::string reason;           ///< "manual", "pre_upgrade", "scheduled"
    std::string labName;          ///< Lab name from manifest
    int         schemaVersion{0}; ///< Schema version at time of backup
    std::string appVersion;       ///< OpenSylab app version
};

class BackupManager {
public:
    /**
     * @brief Creates a verified, WAL-consistent backup of the SQLite database.
     *
     * Uses the SQLite Online Backup API (`sqlite3_backup_init`, `sqlite3_backup_step`),
     * computes the SHA-256 hash of the generated file, and runs `PRAGMA integrity_check`
     * to guarantee zero corruption before cataloging the backup.
     *
     * @param sourceDbPath Path to the active database (e.g., D:\ISISlabData\database\opensylab.db)
     * @param targetBackupDir Path to destination backup folder (e.g., E:\ISISlabBackups)
     * @param reason Type/reason for backup ("manual", "pre_upgrade", "scheduled")
     * @param labName Name of laboratory
     * @param schemaVersion Current database schema version
     * @param outMetadata Populated metadata for the newly created backup
     * @param errorMsg Output error description if backup fails
     * @return true if backup succeeded and passed integrity check; false otherwise
     */
    static bool createBackup(
        const std::string& sourceDbPath,
        const std::string& targetBackupDir,
        const std::string& reason,
        const std::string& labName,
        int schemaVersion,
        BackupMetadata& outMetadata,
        std::string& errorMsg);

    /**
     * @brief Lists all backups recorded in the specified backup directory.
     *
     * Reads `backup_catalog.json` and verifies physical file existence.
     */
    static std::vector<BackupMetadata> listBackups(const std::string& backupDir);

    /**
     * @brief Verifies integrity of a backup file.
     *
     * Computes SHA-256 checksum (and compares against expected hash if provided)
     * and runs `PRAGMA integrity_check;`.
     */
    static bool verifyBackup(
        const std::string& backupFilePath,
        const std::string& expectedSha256,
        std::string& errorMsg);

    /**
     * @brief Safely restores a backup into target database path.
     *
     * Safety guarantee:
     *   1. Backup file integrity is verified before touching the target.
     *   2. Target database is backed up to `<target>.pre_restore_bak`.
     *   3. If restore fails at any stage, the original is automatically rolled back.
     *   4. Obsolete WAL and SHM journal files are cleaned up safely.
     */
    static bool restoreBackup(
        const std::string& backupFilePath,
        const std::string& targetDbPath,
        std::string& errorMsg);

    /**
     * @brief Deletes a backup file and removes it from the catalog.
     */
    static bool deleteBackup(
        const std::string& backupDir,
        const std::string& backupId,
        std::string& errorMsg);

    /**
     * @brief Computes SHA-256 checksum of a file.
     */
    static std::string calculateSha256(const std::string& filePath);
};

} // namespace opensylab::utils
