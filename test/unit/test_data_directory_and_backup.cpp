/**
 * @file test_data_directory_and_backup.cpp
 * @brief Unit tests for DataDirectoryManager and BackupManager.
 */

#include "test_macros.h"
#include "utils/BackupManager.h"
#include "utils/DataDirectoryManager.h"
#include <chrono>
#include <filesystem>
#include <fstream>
#include <sqlite3.h>

namespace fs = std::filesystem;
using opensylab::utils::BackupManager;
using opensylab::utils::BackupMetadata;
using opensylab::utils::DataDirectoryManager;
using opensylab::utils::DataDirInfo;

namespace {

std::string createTempTestFolder(const std::string& prefix) {
    const auto now = std::chrono::steady_clock::now().time_since_epoch().count();
    const std::string path = "test_dir_" + prefix + "_" + std::to_string(now);
    std::error_code ec;
    fs::create_directories(path, ec);
    return path;
}

void cleanUpFolder(const std::string& path) {
    std::error_code ec;
    fs::remove_all(path, ec);
}

// Helper to create a valid SQLite DB with some tables and rows
bool createSampleDatabase(const std::string& dbPath) {
    sqlite3* db = nullptr;
    int rc = sqlite3_open(dbPath.c_str(), &db);
    if (rc != SQLITE_OK) {
        if (db) sqlite3_close(db);
        return false;
    }
    char* err = nullptr;
    const char* sql =
        "PRAGMA journal_mode=WAL;"
        "CREATE TABLE patients (id INTEGER PRIMARY KEY, name TEXT, mrn TEXT);"
        "INSERT INTO patients (name, mrn) VALUES ('Ahmed Ali', 'MRN-001');"
        "INSERT INTO patients (name, mrn) VALUES ('Sara Omar', 'MRN-002');";
    rc = sqlite3_exec(db, sql, nullptr, nullptr, &err);
    if (err) sqlite3_free(err);
    sqlite3_close(db);
    return rc == SQLITE_OK;
}

// ─────────────────────────────────────────────────────────
// DataDirectoryManager Tests
// ─────────────────────────────────────────────────────────

bool test_DataDirectoryManager_BuildPaths() {
    const std::string root = "D:\\LabData";
    DataDirInfo info = DataDirectoryManager::buildPaths(root, "E:\\Backups");
    ASSERT_TRUE(info.databasePath.find("opensylab.db") != std::string::npos);
    ASSERT_TRUE(info.filesPath.find("files") != std::string::npos);
    ASSERT_TRUE(info.configPath.find("config") != std::string::npos);
    ASSERT_TRUE(info.auditPath.find("audit") != std::string::npos);
    ASSERT_TRUE(info.tempPath.find("temp") != std::string::npos);
    ASSERT_TRUE(info.secretsPath.find("secrets") != std::string::npos);
    ASSERT_EQ(info.backupPath, "E:\\Backups");
    return true;
}

bool test_DataDirectoryManager_InitializeAndManifest() {
    const std::string testDir = createTempTestFolder("datadir_init");
    std::string err;

    ASSERT_TRUE(DataDirectoryManager::initializeDataDirectory(testDir, "ISIS Lab Test", err));
    ASSERT_TRUE(DataDirectoryManager::hasManifest(testDir));

    auto manifest = DataDirectoryManager::readManifest(testDir);
    ASSERT_TRUE(manifest.has_value());
    ASSERT_EQ(manifest->labName, "ISIS Lab Test");
    ASSERT_FALSE(manifest->labId.empty());

    // Subdirectories must exist
    ASSERT_TRUE(fs::exists(testDir + "/database"));
    ASSERT_TRUE(fs::exists(testDir + "/files/attachments"));
    ASSERT_TRUE(fs::exists(testDir + "/files/reports"));
    ASSERT_TRUE(fs::exists(testDir + "/config/secrets"));
    ASSERT_TRUE(fs::exists(testDir + "/config/secrets/audit_hmac.key"));
    ASSERT_TRUE(fs::exists(testDir + "/config/secrets/jwt_secret.key"));
    ASSERT_TRUE(fs::exists(testDir + "/audit"));
    ASSERT_TRUE(fs::exists(testDir + "/temp"));

    // Initializing again should fail because manifest already exists
    std::string err2;
    ASSERT_FALSE(DataDirectoryManager::initializeDataDirectory(testDir, "Another Lab", err2));

    cleanUpFolder(testDir);
    return true;
}

bool test_DataDirectoryManager_IntegrityCheck() {
    const std::string testDir = createTempTestFolder("integrity");
    const std::string dbPath = testDir + "/sample.db";

    std::string err;
    // Non-existent DB check returns true
    ASSERT_TRUE(DataDirectoryManager::checkDatabaseIntegrity(testDir + "/not_existing.db", err));

    // Valid DB check returns true
    ASSERT_TRUE(createSampleDatabase(dbPath));
    ASSERT_TRUE(DataDirectoryManager::checkDatabaseIntegrity(dbPath, err));

    // Corrupted DB check returns false
    const std::string corruptPath = testDir + "/corrupt.db";
    std::ofstream ofs(corruptPath, std::ios::binary);
    ofs << "This is definitely not a valid SQLite database header!";
    ofs.close();

    ASSERT_FALSE(DataDirectoryManager::checkDatabaseIntegrity(corruptPath, err));

    cleanUpFolder(testDir);
    return true;
}

// ─────────────────────────────────────────────────────────
// BackupManager Tests
// ─────────────────────────────────────────────────────────

bool test_BackupManager_Sha256() {
    const std::string testDir = createTempTestFolder("sha256");
    const std::string testFile = testDir + "/hello.txt";
    std::ofstream ofs(testFile);
    ofs << "Hello ISISlab";
    ofs.close();

    const std::string sha = BackupManager::calculateSha256(testFile);
    ASSERT_FALSE(sha.empty());
    ASSERT_EQ(sha.size(), 64); // 64 hex characters

    cleanUpFolder(testDir);
    return true;
}

bool test_BackupManager_CreateAndVerifyBackup() {
    const std::string testDir = createTempTestFolder("backup_create");
    const std::string dbPath = testDir + "/source.db";
    const std::string backupDir = testDir + "/backups";

    ASSERT_TRUE(createSampleDatabase(dbPath));

    BackupMetadata meta;
    std::string err;
    ASSERT_TRUE(BackupManager::createBackup(
        dbPath, backupDir, "manual", "Test Lab", 29, meta, err));

    ASSERT_FALSE(meta.id.empty());
    ASSERT_TRUE(meta.verified);
    ASSERT_FALSE(meta.checksumSha256.empty());
    ASSERT_TRUE(fs::exists(meta.fullPath));

    // Verify backup using verifyBackup
    ASSERT_TRUE(BackupManager::verifyBackup(meta.fullPath, meta.checksumSha256, err));

    // List backups should contain this backup
    auto list = BackupManager::listBackups(backupDir);
    ASSERT_EQ(list.size(), 1);
    ASSERT_EQ(list[0].id, meta.id);
    ASSERT_EQ(list[0].checksumSha256, meta.checksumSha256);

    cleanUpFolder(testDir);
    return true;
}

bool test_BackupManager_RestoreBackup() {
    const std::string testDir = createTempTestFolder("backup_restore");
    const std::string dbPath = testDir + "/active.db";
    const std::string backupDir = testDir + "/backups";

    // 1. Create DB with initial data
    ASSERT_TRUE(createSampleDatabase(dbPath));

    // 2. Backup initial DB
    BackupMetadata meta;
    std::string err;
    ASSERT_TRUE(BackupManager::createBackup(
        dbPath, backupDir, "pre_upgrade", "Test Lab", 29, meta, err));

    // 3. Modify active DB (add another row)
    {
        sqlite3* db = nullptr;
        sqlite3_open(dbPath.c_str(), &db);
        sqlite3_exec(db, "INSERT INTO patients (name, mrn) VALUES ('Fatima Hassan', 'MRN-003');",
                     nullptr, nullptr, nullptr);
        sqlite3_close(db);
    }

    // Verify modified DB has 3 patients
    {
        sqlite3* db = nullptr;
        sqlite3_open(dbPath.c_str(), &db);
        sqlite3_stmt* stmt = nullptr;
        sqlite3_prepare_v2(db, "SELECT COUNT(*) FROM patients;", -1, &stmt, nullptr);
        ASSERT_EQ(sqlite3_step(stmt), SQLITE_ROW);
        ASSERT_EQ(sqlite3_column_int(stmt, 0), 3);
        sqlite3_finalize(stmt);
        sqlite3_close(db);
    }

    // 4. Restore from backup
    ASSERT_TRUE(BackupManager::restoreBackup(meta.fullPath, dbPath, err));

    // 5. Verify restored DB has original 2 patients
    {
        sqlite3* db = nullptr;
        sqlite3_open(dbPath.c_str(), &db);
        sqlite3_stmt* stmt = nullptr;
        sqlite3_prepare_v2(db, "SELECT COUNT(*) FROM patients;", -1, &stmt, nullptr);
        ASSERT_EQ(sqlite3_step(stmt), SQLITE_ROW);
        ASSERT_EQ(sqlite3_column_int(stmt, 0), 2);
        sqlite3_finalize(stmt);
        sqlite3_close(db);
    }

    cleanUpFolder(testDir);
    return true;
}

bool test_BackupManager_DeleteBackup() {
    const std::string testDir = createTempTestFolder("backup_delete");
    const std::string dbPath = testDir + "/source.db";
    const std::string backupDir = testDir + "/backups";

    ASSERT_TRUE(createSampleDatabase(dbPath));

    BackupMetadata meta;
    std::string err;
    ASSERT_TRUE(BackupManager::createBackup(
        dbPath, backupDir, "manual", "Test Lab", 29, meta, err));

    ASSERT_EQ(BackupManager::listBackups(backupDir).size(), 1);

    ASSERT_TRUE(BackupManager::deleteBackup(backupDir, meta.id, err));
    ASSERT_FALSE(fs::exists(meta.fullPath));
    ASSERT_EQ(BackupManager::listBackups(backupDir).size(), 0);

    cleanUpFolder(testDir);
    return true;
}

} // namespace

void registerDataDirectoryAndBackupTests() {
    registerTest("DataDir::BuildPaths", test_DataDirectoryManager_BuildPaths);
    registerTest("DataDir::InitializeAndManifest", test_DataDirectoryManager_InitializeAndManifest);
    registerTest("DataDir::IntegrityCheck", test_DataDirectoryManager_IntegrityCheck);
    registerTest("Backup::Sha256Calculation", test_BackupManager_Sha256);
    registerTest("Backup::CreateAndVerify", test_BackupManager_CreateAndVerifyBackup);
    registerTest("Backup::RestoreWithRollback", test_BackupManager_RestoreBackup);
    registerTest("Backup::DeleteAndCatalogPrune", test_BackupManager_DeleteBackup);
}
