/**
 * @file BackupManager.cpp
 * @brief Implementation of enterprise offline backup and restore engine for ISISlab.
 */

#include "utils/BackupManager.h"
#include "utils/Logger.h"
#include <chrono>
#include <ctime>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <nlohmann/json.hpp>
#include <openssl/evp.h>
#include <random>
#include <sstream>
#include <sqlite3.h>

namespace fs = std::filesystem;
using json = nlohmann::json;

#ifndef OPENSYLAB_VERSION
#define OPENSYLAB_VERSION "1.1.0"
#endif

namespace opensylab::utils {

namespace {

constexpr const char* kCatalogFilename = "backup_catalog.json";

std::string currentTimestampIso8601() {
    const auto now = std::chrono::system_clock::now();
    const auto itt = std::chrono::system_clock::to_time_t(now);
    std::tm tmUtc{};
#if defined(_WIN32)
    gmtime_s(&tmUtc, &itt);
#else
    gmtime_r(&itt, &tmUtc);
#endif
    std::ostringstream oss;
    oss << std::put_time(&tmUtc, "%Y-%m-%dT%H:%M:%SZ");
    return oss.str();
}

std::string currentTimestampCompact() {
    const auto now = std::chrono::system_clock::now();
    const auto itt = std::chrono::system_clock::to_time_t(now);
    std::tm tmUtc{};
#if defined(_WIN32)
    gmtime_s(&tmUtc, &itt);
#else
    gmtime_r(&itt, &tmUtc);
#endif
    std::ostringstream oss;
    oss << std::put_time(&tmUtc, "%Y%m%d_%H%M%S");
    return oss.str();
}

std::string generateShortId() {
    std::random_device rd;
    std::mt19937 gen(rd());
    std::uniform_int_distribution<uint32_t> dist;
    std::ostringstream oss;
    oss << std::hex << std::setfill('0') << std::setw(8) << dist(gen);
    return oss.str();
}

std::string getSeparator() {
#ifdef _WIN32
    return "\\";
#else
    return "/";
#endif
}

std::string normalizePath(const std::string& p) {
    if (p.empty()) return "";
    try {
        return fs::path(p).lexically_normal().string();
    } catch (...) {
        return p;
    }
}

bool runPragmaIntegrityCheck(const std::string& dbPath, std::string& errorMsg) {
    sqlite3* db = nullptr;
    int rc = sqlite3_open_v2(
        dbPath.c_str(),
        &db,
        SQLITE_OPEN_READONLY | SQLITE_OPEN_URI,
        nullptr);

    if (rc != SQLITE_OK) {
        errorMsg = "Cannot open database for integrity verification: " + dbPath;
        if (db) sqlite3_close(db);
        return false;
    }

    sqlite3_stmt* stmt = nullptr;
    rc = sqlite3_prepare_v2(db, "PRAGMA integrity_check;", -1, &stmt, nullptr);
    if (rc != SQLITE_OK) {
        errorMsg = "Failed to prepare PRAGMA integrity_check query.";
        sqlite3_close(db);
        return false;
    }

    bool isOk = false;
    std::string details;
    while (sqlite3_step(stmt) == SQLITE_ROW) {
        const auto* txt = reinterpret_cast<const char*>(sqlite3_column_text(stmt, 0));
        if (txt) {
            std::string line(txt);
            if (line == "ok") {
                isOk = true;
            } else {
                if (!details.empty()) details += "; ";
                details += line;
            }
        }
    }
    sqlite3_finalize(stmt);
    sqlite3_close(db);

    if (!isOk) {
        errorMsg = details.empty() ? "Database corrupted." : details;
        return false;
    }
    return true;
}

} // namespace

// =========================================================================
// calculateSha256
// =========================================================================

std::string BackupManager::calculateSha256(const std::string& filePath) {
    std::ifstream file(filePath, std::ios::binary);
    if (!file.is_open()) {
        return "";
    }

    EVP_MD_CTX* mdctx = EVP_MD_CTX_new();
    if (!mdctx) return "";

    if (EVP_DigestInit_ex(mdctx, EVP_sha256(), nullptr) != 1) {
        EVP_MD_CTX_free(mdctx);
        return "";
    }

    std::vector<char> buffer(64 * 1024); // 64 KB
    while (file.read(buffer.data(), static_cast<std::streamsize>(buffer.size())) || file.gcount() > 0) {
        if (EVP_DigestUpdate(mdctx, buffer.data(), static_cast<size_t>(file.gcount())) != 1) {
            EVP_MD_CTX_free(mdctx);
            return "";
        }
    }

    unsigned char hash[EVP_MAX_MD_SIZE];
    unsigned int hashLen = 0;
    if (EVP_DigestFinal_ex(mdctx, hash, &hashLen) != 1) {
        EVP_MD_CTX_free(mdctx);
        return "";
    }
    EVP_MD_CTX_free(mdctx);

    std::ostringstream oss;
    for (unsigned int i = 0; i < hashLen; ++i) {
        oss << std::hex << std::setfill('0') << std::setw(2) << static_cast<int>(hash[i]);
    }
    return oss.str();
}

// =========================================================================
// createBackup
// =========================================================================

bool BackupManager::createBackup(
    const std::string& sourceDbPath,
    const std::string& targetBackupDir,
    const std::string& reason,
    const std::string& labName,
    int schemaVersion,
    BackupMetadata& outMetadata,
    std::string& errorMsg)
{
    const std::string normalizedSrc = normalizePath(sourceDbPath);
    const std::string normalizedDestDir = normalizePath(targetBackupDir);

    if (!fs::exists(fs::path(normalizedSrc))) {
        errorMsg = "Source database does not exist: " + normalizedSrc;
        LOG_ERROR("[BackupManager] {}", errorMsg);
        return false;
    }

    std::error_code ec;
    fs::create_directories(fs::path(normalizedDestDir), ec);
    if (ec) {
        errorMsg = "Cannot create backup destination directory: " + normalizedDestDir + " (" + ec.message() + ")";
        LOG_ERROR("[BackupManager] {}", errorMsg);
        return false;
    }

    const std::string timestampCompact = currentTimestampCompact();
    const std::string shortId = generateShortId();
    const std::string backupFilename = "isislab_backup_" + timestampCompact + "_" + shortId + ".db";
    const std::string destFilePath = normalizedDestDir + getSeparator() + backupFilename;

    LOG_INFO("[BackupManager] Initiating WAL-consistent backup: {} -> {}", normalizedSrc, destFilePath);

    sqlite3* pSrc = nullptr;
    int rc = sqlite3_open_v2(
        normalizedSrc.c_str(),
        &pSrc,
        SQLITE_OPEN_READONLY | SQLITE_OPEN_URI,
        nullptr);

    if (rc != SQLITE_OK) {
        errorMsg = "Failed to open source database for backup: " + normalizedSrc;
        if (pSrc) sqlite3_close(pSrc);
        LOG_ERROR("[BackupManager] {}", errorMsg);
        return false;
    }

    sqlite3* pDest = nullptr;
    rc = sqlite3_open_v2(
        destFilePath.c_str(),
        &pDest,
        SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_URI,
        nullptr);

    if (rc != SQLITE_OK) {
        errorMsg = "Failed to create target backup file: " + destFilePath;
        sqlite3_close(pSrc);
        if (pDest) sqlite3_close(pDest);
        LOG_ERROR("[BackupManager] {}", errorMsg);
        return false;
    }

    sqlite3_backup* pBackup = sqlite3_backup_init(pDest, "main", pSrc, "main");
    if (!pBackup) {
        errorMsg = "Failed to initialize sqlite3_backup: " + std::string(sqlite3_errmsg(pDest));
        sqlite3_close(pDest);
        sqlite3_close(pSrc);
        fs::remove(fs::path(destFilePath), ec);
        LOG_ERROR("[BackupManager] {}", errorMsg);
        return false;
    }

    rc = sqlite3_backup_step(pBackup, -1);
    sqlite3_backup_finish(pBackup);

    sqlite3_close(pDest);
    sqlite3_close(pSrc);

    if (rc != SQLITE_DONE) {
        errorMsg = "SQLite backup step failed (rc=" + std::to_string(rc) + ")";
        fs::remove(fs::path(destFilePath), ec);
        LOG_ERROR("[BackupManager] {}", errorMsg);
        return false;
    }

    // Verify integrity of the generated backup
    std::string integrityErr;
    if (!runPragmaIntegrityCheck(destFilePath, integrityErr)) {
        errorMsg = "Backup created but failed PRAGMA integrity_check: " + integrityErr;
        fs::remove(fs::path(destFilePath), ec);
        LOG_ERROR("[BackupManager] {}", errorMsg);
        return false;
    }

    const uint64_t fileSize = fs::file_size(fs::path(destFilePath), ec);
    const std::string sha256 = calculateSha256(destFilePath);

    outMetadata.id            = "bak_" + timestampCompact + "_" + shortId;
    outMetadata.filename      = backupFilename;
    outMetadata.fullPath      = destFilePath;
    outMetadata.timestamp     = currentTimestampIso8601();
    outMetadata.sizeBytes     = fileSize;
    outMetadata.checksumSha256= sha256;
    outMetadata.verified      = true;
    outMetadata.reason        = reason.empty() ? "manual" : reason;
    outMetadata.labName       = labName;
    outMetadata.schemaVersion = schemaVersion;
    outMetadata.appVersion    = OPENSYLAB_VERSION;

    // Update catalog
    const std::string catalogPath = normalizedDestDir + getSeparator() + kCatalogFilename;
    json catalog = json::array();
    if (fs::exists(fs::path(catalogPath))) {
        std::ifstream ifs(catalogPath);
        if (ifs.is_open()) {
            try {
                ifs >> catalog;
                if (!catalog.is_array()) {
                    catalog = json::array();
                }
            } catch (...) {
                catalog = json::array();
            }
        }
    }

    json entry;
    entry["id"]               = outMetadata.id;
    entry["filename"]         = outMetadata.filename;
    entry["full_path"]        = outMetadata.fullPath;
    entry["timestamp"]        = outMetadata.timestamp;
    entry["size_bytes"]       = outMetadata.sizeBytes;
    entry["checksum_sha256"]  = outMetadata.checksumSha256;
    entry["verified"]         = outMetadata.verified;
    entry["reason"]           = outMetadata.reason;
    entry["lab_name"]         = outMetadata.labName;
    entry["schema_version"]   = outMetadata.schemaVersion;
    entry["app_version"]      = outMetadata.appVersion;

    catalog.push_back(entry);

    std::ofstream ofs(catalogPath);
    if (ofs.is_open()) {
        ofs << catalog.dump(2);
        ofs.close();
    }

    LOG_INFO("[BackupManager] Backup completed successfully: {} (size: {} bytes, sha256: {})",
             outMetadata.id, outMetadata.sizeBytes, outMetadata.checksumSha256);
    return true;
}

// =========================================================================
// listBackups
// =========================================================================

std::vector<BackupMetadata> BackupManager::listBackups(const std::string& backupDir) {
    std::vector<BackupMetadata> results;
    const std::string normalizedDir = normalizePath(backupDir);
    const std::string catalogPath = normalizedDir + getSeparator() + kCatalogFilename;

    if (!fs::exists(fs::path(catalogPath))) {
        // Fallback: scan directory directly for *.db files
        std::error_code ec;
        for (const auto& entry : fs::directory_iterator(fs::path(normalizedDir), ec)) {
            if (entry.is_regular_file() && entry.path().extension() == ".db") {
                BackupMetadata m;
                m.filename  = entry.path().filename().string();
                m.fullPath  = entry.path().string();
                m.id        = entry.path().stem().string();
                m.sizeBytes = entry.file_size(ec);
                m.verified  = false;
                m.reason    = "detected_file";
                results.push_back(m);
            }
        }
        return results;
    }

    std::ifstream ifs(catalogPath);
    if (!ifs.is_open()) return results;

    try {
        json j;
        ifs >> j;
        if (!j.is_array()) return results;

        for (const auto& item : j) {
            BackupMetadata m;
            m.id               = item.value("id", "");
            m.filename         = item.value("filename", "");
            m.fullPath         = item.value("full_path", "");
            m.timestamp        = item.value("timestamp", "");
            m.sizeBytes        = item.value("size_bytes", uint64_t{0});
            m.checksumSha256   = item.value("checksum_sha256", "");
            m.verified         = item.value("verified", false);
            m.reason           = item.value("reason", "manual");
            m.labName          = item.value("lab_name", "");
            m.schemaVersion    = item.value("schema_version", 0);
            m.appVersion       = item.value("app_version", "");

            if (m.fullPath.empty()) {
                m.fullPath = normalizedDir + getSeparator() + m.filename;
            }

            // Verify file still exists on disk
            if (fs::exists(fs::path(m.fullPath))) {
                results.push_back(m);
            }
        }
    } catch (const json::exception& e) {
        LOG_WARN("[BackupManager] Failed to parse backup catalog: {}", e.what());
    }

    return results;
}

// =========================================================================
// verifyBackup
// =========================================================================

bool BackupManager::verifyBackup(
    const std::string& backupFilePath,
    const std::string& expectedSha256,
    std::string& errorMsg)
{
    const std::string normPath = normalizePath(backupFilePath);
    if (!fs::exists(fs::path(normPath))) {
        errorMsg = "Backup file not found: " + normPath;
        return false;
    }

    if (!expectedSha256.empty()) {
        const std::string calculated = calculateSha256(normPath);
        if (calculated != expectedSha256) {
            errorMsg = "SHA-256 mismatch: expected " + expectedSha256 + " but computed " + calculated;
            LOG_ERROR("[BackupManager] {}", errorMsg);
            return false;
        }
    }

    if (!runPragmaIntegrityCheck(normPath, errorMsg)) {
        LOG_ERROR("[BackupManager] Verification failed for {}: {}", normPath, errorMsg);
        return false;
    }

    LOG_INFO("[BackupManager] Backup verified successfully: {}", normPath);
    return true;
}

// =========================================================================
// restoreBackup
// =========================================================================

bool BackupManager::restoreBackup(
    const std::string& backupFilePath,
    const std::string& targetDbPath,
    std::string& errorMsg)
{
    const std::string normBackup = normalizePath(backupFilePath);
    const std::string normTarget = normalizePath(targetDbPath);

    // 1. Verify backup integrity first
    if (!verifyBackup(normBackup, "", errorMsg)) {
        errorMsg = "Cannot restore corrupted or unreadable backup: " + errorMsg;
        return false;
    }

    std::error_code ec;

    // 2. Create safety copy of current target database if it exists
    const std::string safetyBackupPath = normTarget + ".pre_restore_bak";
    if (fs::exists(fs::path(normTarget))) {
        fs::copy_file(
            fs::path(normTarget),
            fs::path(safetyBackupPath),
            fs::copy_options::overwrite_existing,
            ec);
        if (ec) {
            errorMsg = "Failed to create pre-restore safety copy: " + ec.message();
            LOG_ERROR("[BackupManager] {}", errorMsg);
            return false;
        }
        LOG_INFO("[BackupManager] Safety copy created at: {}", safetyBackupPath);
    }

    // 3. Remove existing WAL and SHM files to prevent state conflict
    const std::string walPath = normTarget + "-wal";
    const std::string shmPath = normTarget + "-shm";
    fs::remove(fs::path(walPath), ec);
    fs::remove(fs::path(shmPath), ec);

    // 4. Remove existing target file (we have safetyBackupPath) and copy restored backup
    fs::remove(fs::path(normTarget), ec);
    fs::copy_file(
        fs::path(normBackup),
        fs::path(normTarget),
        fs::copy_options::overwrite_existing,
        ec);

    if (ec) {
        errorMsg = "Failed to copy backup to target database: " + ec.message();
        LOG_ERROR("[BackupManager] {}", errorMsg);

        // Rollback from safety backup
        if (fs::exists(fs::path(safetyBackupPath))) {
            std::error_code rollbackEc;
            fs::copy_file(
                fs::path(safetyBackupPath),
                fs::path(normTarget),
                fs::copy_options::overwrite_existing,
                rollbackEc);
            LOG_WARN("[BackupManager] Rolled back to original database after restore failure.");
        }
        return false;
    }

    // 5. Verify restored target database
    std::string targetIntegrityErr;
    if (!runPragmaIntegrityCheck(normTarget, targetIntegrityErr)) {
        errorMsg = "Restored target database failed integrity check: " + targetIntegrityErr;
        LOG_ERROR("[BackupManager] {}", errorMsg);

        // Rollback
        if (fs::exists(fs::path(safetyBackupPath))) {
            std::error_code rollbackEc;
            fs::copy_file(
                fs::path(safetyBackupPath),
                fs::path(normTarget),
                fs::copy_options::overwrite_existing,
                rollbackEc);
            LOG_WARN("[BackupManager] Rolled back to original database after failed integrity check.");
        }
        return false;
    }

    // 6. Clean up safety backup on success
    fs::remove(fs::path(safetyBackupPath), ec);

    LOG_INFO("[BackupManager] Database successfully restored from {}", normBackup);
    return true;
}

// =========================================================================
// deleteBackup
// =========================================================================

bool BackupManager::deleteBackup(
    const std::string& backupDir,
    const std::string& backupId,
    std::string& errorMsg)
{
    const std::string normDir = normalizePath(backupDir);
    const std::string catalogPath = normDir + getSeparator() + kCatalogFilename;

    if (!fs::exists(fs::path(catalogPath))) {
        errorMsg = "Backup catalog not found.";
        return false;
    }

    std::ifstream ifs(catalogPath);
    if (!ifs.is_open()) {
        errorMsg = "Cannot open backup catalog.";
        return false;
    }

    json catalog;
    try {
        ifs >> catalog;
    } catch (...) {
        errorMsg = "Failed to parse backup catalog.";
        return false;
    }
    ifs.close();

    if (!catalog.is_array()) {
        errorMsg = "Invalid catalog structure.";
        return false;
    }

    json updatedCatalog = json::array();
    bool found = false;
    std::string fileToDelete;

    for (const auto& item : catalog) {
        if (item.value("id", "") == backupId) {
            found = true;
            fileToDelete = item.value("full_path", "");
            if (fileToDelete.empty()) {
                fileToDelete = normDir + getSeparator() + item.value("filename", "");
            }
        } else {
            updatedCatalog.push_back(item);
        }
    }

    if (!found) {
        errorMsg = "Backup not found with ID: " + backupId;
        return false;
    }

    std::error_code ec;
    if (!fileToDelete.empty() && fs::exists(fs::path(fileToDelete))) {
        fs::remove(fs::path(fileToDelete), ec);
        if (ec) {
            LOG_WARN("[BackupManager] Could not delete physical backup file: {}", fileToDelete);
        }
    }

    std::ofstream ofs(catalogPath);
    if (ofs.is_open()) {
        ofs << updatedCatalog.dump(2);
        ofs.close();
    }

    LOG_INFO("[BackupManager] Backup {} deleted successfully.", backupId);
    return true;
}

} // namespace opensylab::utils
