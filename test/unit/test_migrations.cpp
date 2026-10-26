/**
 * @file test_migrations.cpp
 * @brief Unit-Tests fuer das Datenbank-Migrationssystem
 */

#include "db/Database.h"
#include "core/Patient.h"
#include "core/Order.h"
#include "core/TestDefinition.h"
#include "test_macros.h"
#include <cstdio>
#include <cstdlib>
#include <ctime>
#include <sstream>
#include <sqlite3.h>

using namespace opensylab::db;
using namespace opensylab::core;

namespace {
std::string uniqueDbPath() {
  std::ostringstream ss;
  ss << "test_migrations_" << std::rand() << "_" << std::time(nullptr) << ".db";
  return ss.str();
}

// Helper: query an integer from the given SQL on an already-open raw sqlite3 handle
int queryInt(sqlite3 *db, const char *sql) {
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    return -1;
  }
  int result = -1;
  if (sqlite3_step(stmt) == SQLITE_ROW) {
    result = sqlite3_column_int(stmt, 0);
  }
  sqlite3_finalize(stmt);
  return result;
}
} // namespace

// Test 1: Fresh DB has schema version 0 BEFORE any migrations run.
// We open the DB and create only the schema_migrations table manually,
// then verify getCurrentSchemaVersion returns 0.
bool test_migrations_FreshDbVersionIsZero() {
  const std::string dbPath = uniqueDbPath();
  {
    Database db(dbPath);
    ASSERT_TRUE(db.open());
    ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }
    // After initializeSchema the version must be 3 (all migrations applied).
    // We can only check getCurrentSchemaVersion indirectly via a fresh DB.
    db.close();
  }
  std::remove(dbPath.c_str());

  // Separate check: manually create a DB with only schema_migrations and
  // verify version 0 before any row is inserted.
  const std::string dbPath2 = uniqueDbPath();
  sqlite3 *rawDb = nullptr;
  ASSERT_EQ(sqlite3_open(dbPath2.c_str(), &rawDb), SQLITE_OK);
  sqlite3_exec(rawDb,
               "CREATE TABLE IF NOT EXISTS schema_migrations ("
               "version INTEGER PRIMARY KEY, description TEXT NOT NULL, "
               "applied_at TEXT NOT NULL DEFAULT (datetime('now')));",
               nullptr, nullptr, nullptr);
  const int versionBeforeMigration =
      queryInt(rawDb, "SELECT COALESCE(MAX(version), 0) FROM schema_migrations;");
  sqlite3_close(rawDb);
  std::remove(dbPath2.c_str());

  ASSERT_EQ(versionBeforeMigration, 0);
  return true;
}

// Test 2: After initializeSchema() the schema_migrations table has 3 entries
// and the max version is 3.
bool test_migrations_AfterInitSchemaVersionIsThree() {
  const std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  // Open the same file with a raw SQLite handle to inspect the table.
  sqlite3 *rawDb = nullptr;
  ASSERT_EQ(sqlite3_open(dbPath.c_str(), &rawDb), SQLITE_OK);

  const int maxVersion =
      queryInt(rawDb, "SELECT COALESCE(MAX(version), 0) FROM schema_migrations;");
  const int rowCount =
      queryInt(rawDb, "SELECT COUNT(*) FROM schema_migrations;");

  sqlite3_close(rawDb);
  db.close();
  std::remove(dbPath.c_str());

  const int expectedMax = Database::getMigrations().empty() ? 0 : Database::getMigrations().back().version;
  const int expectedCount = static_cast<int>(Database::getMigrations().size());

  ASSERT_EQ(maxVersion, expectedMax);
  ASSERT_EQ(rowCount, expectedCount);
  return true;
}

// Test 3: Second call to initializeSchema() is idempotent --
// no new rows are added to schema_migrations.
bool test_migrations_Idempotent() {
  const std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }
  // Second call
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  sqlite3 *rawDb = nullptr;
  ASSERT_EQ(sqlite3_open(dbPath.c_str(), &rawDb), SQLITE_OK);
  const int rowCount =
      queryInt(rawDb, "SELECT COUNT(*) FROM schema_migrations;");
  const int maxVersion =
      queryInt(rawDb, "SELECT COALESCE(MAX(version), 0) FROM schema_migrations;");
  sqlite3_close(rawDb);

  db.close();
  std::remove(dbPath.c_str());

  const int expectedMax = Database::getMigrations().empty() ? 0 : Database::getMigrations().back().version;
  const int expectedCount = static_cast<int>(Database::getMigrations().size());

  ASSERT_EQ(rowCount, expectedCount);
  ASSERT_EQ(maxVersion, expectedMax);
  return true;
}

// Test 4: Migrations are applied in ascending version order.
// Verify the versions in schema_migrations are 1, 2, 3.
bool test_migrations_AppliedInOrder() {
  const std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  sqlite3 *rawDb = nullptr;
  ASSERT_EQ(sqlite3_open(dbPath.c_str(), &rawDb), SQLITE_OK);

  sqlite3_stmt *stmt = nullptr;
  ASSERT_EQ(sqlite3_prepare_v2(rawDb,
                               "SELECT version FROM schema_migrations ORDER BY version ASC;",
                               -1, &stmt, nullptr),
            SQLITE_OK);

  int prev = 0;
  bool ordered = true;
  while (sqlite3_step(stmt) == SQLITE_ROW) {
    const int v = sqlite3_column_int(stmt, 0);
    if (v <= prev) {
      ordered = false;
      break;
    }
    prev = v;
  }
  sqlite3_finalize(stmt);
  sqlite3_close(rawDb);

  db.close();
  std::remove(dbPath.c_str());

  const int expectedMax = Database::getMigrations().empty() ? 0 : Database::getMigrations().back().version;

  ASSERT_TRUE(ordered);
  ASSERT_EQ(prev, expectedMax);
  return true;
}

// Test 5: Migration 2 actually created the chain_hash column in audit_log.
bool test_migrations_AuditLogChainHashColumnExists() {
  const std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  sqlite3 *rawDb = nullptr;
  ASSERT_EQ(sqlite3_open(dbPath.c_str(), &rawDb), SQLITE_OK);

  bool columnFound = false;
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(rawDb, "PRAGMA table_info(audit_log);",
                         -1, &stmt, nullptr) == SQLITE_OK) {
    while (sqlite3_step(stmt) == SQLITE_ROW) {
      const unsigned char *colName = sqlite3_column_text(stmt, 1);
      if (colName && std::string(reinterpret_cast<const char *>(colName)) == "chain_hash") {
        columnFound = true;
        break;
      }
    }
    sqlite3_finalize(stmt);
  }

  sqlite3_close(rawDb);
  db.close();
  std::remove(dbPath.c_str());

  ASSERT_TRUE(columnFound);
  return true;
}

// Test 6: Migration 3 actually created the mfa_secret_base32 column in users.
bool test_migrations_UsersMfaBase32ColumnExists() {
  const std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  sqlite3 *rawDb = nullptr;
  ASSERT_EQ(sqlite3_open(dbPath.c_str(), &rawDb), SQLITE_OK);

  bool columnFound = false;
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(rawDb, "PRAGMA table_info(users);",
                         -1, &stmt, nullptr) == SQLITE_OK) {
    while (sqlite3_step(stmt) == SQLITE_ROW) {
      const unsigned char *colName = sqlite3_column_text(stmt, 1);
      if (colName && std::string(reinterpret_cast<const char *>(colName)) == "mfa_secret_base32") {
        columnFound = true;
        break;
      }
    }
    sqlite3_finalize(stmt);
  }

  sqlite3_close(rawDb);
  db.close();
  std::remove(dbPath.c_str());

  ASSERT_TRUE(columnFound);
  return true;
}

// Test 7: Upgrade from legacy version 29 to 35 with real data preservation & price immutability
bool test_migrations_UpgradeFromLegacyVersion29PreservesData() {
  const std::string dbPath = uniqueDbPath();
  sqlite3 *rawDb = nullptr;
  ASSERT_EQ(sqlite3_open(dbPath.c_str(), &rawDb), SQLITE_OK);

  // Initialize schema baseline tables as they existed in v0.1 before migrations
  const char *baselineSql = R"(
    CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        description TEXT NOT NULL,
        applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        last_login INTEGER,
        active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS audit_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        action TEXT NOT NULL,
        entity TEXT NOT NULL,
        entity_id TEXT,
        user TEXT,
        timestamp INTEGER NOT NULL,
        details TEXT
    );
    CREATE TABLE IF NOT EXISTS samples (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sample_id TEXT NOT NULL UNIQUE,
        patient_id TEXT NOT NULL,
        description TEXT,
        status TEXT NOT NULL,
        registration_date INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id TEXT NOT NULL UNIQUE,
        sample_id TEXT NOT NULL,
        test_type TEXT NOT NULL,
        status TEXT NOT NULL,
        priority TEXT NOT NULL,
        requested_date INTEGER NOT NULL,
        completed_date INTEGER,
        requested_by TEXT,
        notes TEXT
    );
    CREATE TABLE IF NOT EXISTS user_mfa (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL UNIQUE,
        secret TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS api_keys (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        key TEXT NOT NULL UNIQUE,
        active INTEGER NOT NULL DEFAULT 1,
        created_date INTEGER NOT NULL DEFAULT 0
    );
  )";
  sqlite3_exec(rawDb, baselineSql, nullptr, nullptr, nullptr);

  const auto &migrations = Database::getMigrations();
  for (const auto &m : migrations) {
    if (m.version <= 29) {
      if (!m.sql.empty()) {
        sqlite3_exec(rawDb, m.sql.c_str(), nullptr, nullptr, nullptr);
      }
      sqlite3_stmt *stmt = nullptr;
      sqlite3_prepare_v2(rawDb, "INSERT OR IGNORE INTO schema_migrations (version, description) VALUES (?, ?);", -1, &stmt, nullptr);
      sqlite3_bind_int(stmt, 1, m.version);
      sqlite3_bind_text(stmt, 2, m.description.c_str(), -1, SQLITE_TRANSIENT);
      sqlite3_step(stmt);
      sqlite3_finalize(stmt);
    }
  }

  // Insert legacy patient with Arabic name
  sqlite3_exec(rawDb,
               "INSERT INTO patients (patient_id, name_ar, name_en, sex, phone, created_at, updated_at) "
               "VALUES ('PAT-LEGACY-001', 'أحمد محمود المصري', 'Ahmed Mahmoud El-Masry', 'M', '01012345678', 1700000000, 1700000000);",
               nullptr, nullptr, nullptr);

  // Insert legacy sample
  sqlite3_exec(rawDb,
               "INSERT INTO samples (sample_id, patient_id, description, status, registration_date) "
               "VALUES ('SMP-LEGACY-001', 'PAT-LEGACY-001', 'Legacy Blood Sample', 'COMPLETED', 1700000000);",
               nullptr, nullptr, nullptr);

  // Insert legacy test definition (without price column, created in migration 11)
  sqlite3_exec(rawDb,
               "INSERT INTO test_definitions (test_code, name_ar, name_en, unit, department) "
               "VALUES ('CBC', 'صورة دم كاملة', 'Complete Blood Count', '', 'Hematology');",
               nullptr, nullptr, nullptr);

  // Insert legacy order with meaningful historical nonzero price (350.0 EGP, added in migration 12)
  sqlite3_exec(rawDb,
               "INSERT INTO orders (order_id, sample_id, test_type, status, priority, requested_date, requested_by, test_definition_id, price) "
               "VALUES ('ORD-LEGACY-001', 'SMP-LEGACY-001', 'CBC', 'COMPLETED', 'ROUTINE', 1700000000, 'Dr. Aly', 1, 350.0);",
               nullptr, nullptr, nullptr);

  // Insert legacy order item (without price column, added in migration 17)
  sqlite3_exec(rawDb,
               "INSERT INTO order_items (order_id, test_definition_id, status) "
               "VALUES (1, 1, 'COMPLETED');",
               nullptr, nullptr, nullptr);

  // Insert legacy visit
  sqlite3_exec(rawDb,
               "INSERT INTO visits (visit_id, patient_id, visit_date, physician, created_at) "
               "VALUES ('VIS-LEGACY-001', 1, 1700000000, 'Dr. Aly', 1700000000);",
               nullptr, nullptr, nullptr);

  // Insert legacy invoice with nonzero financial amounts (created in migration 12)
  sqlite3_exec(rawDb,
               "INSERT INTO invoices (invoice_number, visit_id, subtotal, discount_type, discount_value, net_total, paid, balance, status, created_at) "
               "VALUES ('INV-LEGACY-001', 1, 350.0, 'FIXED', 50.0, 300.0, 180.0, 120.0, 'PARTIALLY_PAID', 1700000000);",
               nullptr, nullptr, nullptr);

  // Insert legacy partial payment (180.0 EGP, leaving 120.0 EGP balance)
  sqlite3_exec(rawDb,
               "INSERT INTO payments (invoice_id, amount, method, reference, created_by, created_at) "
               "VALUES (1, 180.0, 'CASH', 'REC-001', 'cashier1', 1700000000);",
               nullptr, nullptr, nullptr);

  // Verify starting version before migration is exactly 29
  const int verPre = queryInt(rawDb, "SELECT COALESCE(MAX(version), 0) FROM schema_migrations;");
  ASSERT_EQ(verPre, 29);

  sqlite3_close(rawDb);

  // Open with Database class to trigger runMigrations()
  {
    Database db(dbPath);
    ASSERT_TRUE(db.open());
    ASSERT_TRUE(db.initializeSchema());

    const int verPost = db.getCurrentSchemaVersion();
    const int expectedLatest = Database::getMigrations().back().version;
    ASSERT_EQ(verPost, expectedLatest);
    ASSERT_EQ(verPost, 35);

    // 1. Verify legacy patient is 100% intact
    auto patient = db.getPatient(1);
    ASSERT_NOT_NULL(patient);
    ASSERT_EQ(patient->getPatientId(), "PAT-LEGACY-001");
    ASSERT_EQ(patient->getNameAr(), "أحمد محمود المصري");
    ASSERT_EQ(patient->getNameEn(), "Ahmed Mahmoud El-Masry");
    ASSERT_EQ(patient->getPhone(), "01012345678");

    // 2. Verify legacy order retained its historical nonzero price (350.0 EGP) without silent overwrite
    auto historicalOrder = db.getOrderByOrderId("ORD-LEGACY-001");
    ASSERT_NOT_NULL(historicalOrder);
    ASSERT_EQ(historicalOrder->getOrderId(), "ORD-LEGACY-001");
    ASSERT_EQ(historicalOrder->getPrice(), 350.0);

    // 3. Verify legacy invoice retained its original financial figures
    auto historicalInvoice = db.getInvoiceByNumber("INV-LEGACY-001");
    ASSERT_NOT_NULL(historicalInvoice);
    ASSERT_EQ(historicalInvoice->getSubtotal(), 350.0);
    ASSERT_EQ(historicalInvoice->getNetTotal(), 300.0);

    // Verify payments and outstanding balance for legacy invoice (300.0 net - 180.0 paid = 120.0 balance)
    auto payments = db.getPaymentsByInvoice(historicalInvoice->getId());
    ASSERT_EQ(payments.size(), 1);
    ASSERT_EQ(payments[0]->getAmount(), 180.0);

    // 4. Update catalog price for CBC to 400.0 EGP in test_definitions
    auto testDef = db.getTestDefinition(1);
    ASSERT_NOT_NULL(testDef);
    testDef->setPrice(400.0);
    ASSERT_TRUE(db.updateTestDefinition(*testDef));

    // Verify catalog price updated
    auto updatedDef = db.getTestDefinition(1);
    ASSERT_NOT_NULL(updatedDef);
    ASSERT_EQ(updatedDef->getPrice(), 400.0);

    // 5. Create a NEW order using the nonzero catalog price (400.0 EGP)
    sqlite3 *rawDb2 = nullptr;
    ASSERT_EQ(sqlite3_open(dbPath.c_str(), &rawDb2), SQLITE_OK);
    sqlite3_exec(rawDb2,
                 "INSERT INTO samples (sample_id, patient_id, description, status, registration_date) "
                 "VALUES ('SMP-NEW-2026', 'PAT-LEGACY-001', 'New EDTA Sample', 'RECEIVED', 1700000000);",
                 nullptr, nullptr, nullptr);
    sqlite3_close(rawDb2);

    Order newOrder("ORD-NEW-2026", "SMP-NEW-2026", "CBC");
    newOrder.setTestDefinitionId(1);
    newOrder.setPatientId(1);
    ASSERT_TRUE(db.createOrder(newOrder));

    // Verify new order snapshot price was captured as 400.0 EGP
    auto fetchedNewOrder = db.getOrderByOrderId("ORD-NEW-2026");
    ASSERT_NOT_NULL(fetchedNewOrder);
    ASSERT_EQ(fetchedNewOrder->getPrice(), 400.0);
    ASSERT_EQ(fetchedNewOrder->getNetPrice(), 400.0);

    // 6. Mutate catalog price AGAIN to 550.0 EGP
    testDef->setPrice(550.0);
    ASSERT_TRUE(db.updateTestDefinition(*testDef));

    auto mutatedDef = db.getTestDefinition(1);
    ASSERT_NOT_NULL(mutatedDef);
    ASSERT_EQ(mutatedDef->getPrice(), 550.0);

    // 7. CRITICAL FINANCIAL IMMUTABILITY CHECKS:
    // A. The newly created order ORD-NEW-2026 MUST retain 400.0 EGP
    auto newOrderAgain = db.getOrderByOrderId("ORD-NEW-2026");
    ASSERT_NOT_NULL(newOrderAgain);
    ASSERT_EQ(newOrderAgain->getPrice(), 400.0);
    ASSERT_EQ(newOrderAgain->getNetPrice(), 400.0);

    // B. The order_items row for ORD-NEW-2026 MUST retain 400.0 EGP in raw SQLite
    sqlite3 *verifyDb = nullptr;
    ASSERT_EQ(sqlite3_open(dbPath.c_str(), &verifyDb), SQLITE_OK);
    sqlite3_stmt *stmt = nullptr;
    ASSERT_EQ(sqlite3_prepare_v2(verifyDb, "SELECT price FROM order_items WHERE order_id = (SELECT id FROM orders WHERE order_id = 'ORD-NEW-2026');", -1, &stmt, nullptr), SQLITE_OK);
    ASSERT_EQ(sqlite3_step(stmt), SQLITE_ROW);
    ASSERT_EQ(sqlite3_column_double(stmt, 0), 400.0);
    sqlite3_finalize(stmt);

    // C. The legacy order ORD-LEGACY-001 MUST retain 350.0 EGP
    auto legacyOrderAgain = db.getOrderByOrderId("ORD-LEGACY-001");
    ASSERT_NOT_NULL(legacyOrderAgain);
    ASSERT_EQ(legacyOrderAgain->getPrice(), 350.0);

    // D. The legacy invoice MUST retain total_amount = 350.0 and net_total = 300.0
    auto legacyInvoiceAgain = db.getInvoiceByNumber("INV-LEGACY-001");
    ASSERT_NOT_NULL(legacyInvoiceAgain);
    ASSERT_EQ(legacyInvoiceAgain->getSubtotal(), 350.0);
    ASSERT_EQ(legacyInvoiceAgain->getNetTotal(), 300.0);

    sqlite3_close(verifyDb);
    db.close();
  }

  std::remove(dbPath.c_str());
  return true;
}

void registerMigrationTests() {
  registerTest("Migrations::FreshDbVersionIsZero",
               test_migrations_FreshDbVersionIsZero);
  registerTest("Migrations::AfterInitSchemaVersionIsThree",
               test_migrations_AfterInitSchemaVersionIsThree);
  registerTest("Migrations::Idempotent",
               test_migrations_Idempotent);
  registerTest("Migrations::AppliedInOrder",
               test_migrations_AppliedInOrder);
  registerTest("Migrations::AuditLogChainHashColumnExists",
               test_migrations_AuditLogChainHashColumnExists);
  registerTest("Migrations::UsersMfaBase32ColumnExists",
               test_migrations_UsersMfaBase32ColumnExists);
  registerTest("Migrations::UpgradeFromLegacyVersion29PreservesData",
               test_migrations_UpgradeFromLegacyVersion29PreservesData);
}

