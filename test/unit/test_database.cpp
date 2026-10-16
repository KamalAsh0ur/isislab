/**
 * @file test_database.cpp
 * @brief Unit-Tests für die Database-Klasse
 */

#include "db/Database.h"
#include "core/ReferralLab.h"
#include "core/SampleReferral.h"
#include "test_macros.h"
#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <ctime>
#include <fstream>
#include <sstream>
#include <sqlite3.h>
#include <openssl/hmac.h>
#include <openssl/evp.h>

using namespace opensylab::db;
using namespace opensylab::core;

namespace {
// Generiert eindeutigen Dateinamen für parallele Tests
std::string uniqueDbPath() {
  std::ostringstream ss;
  ss << "test_db_" << std::rand() << "_" << std::time(nullptr) << ".db";
  return ss.str();
}
} // namespace

// Base32 decode helper — mirrors Database.cpp anonymous-namespace function
static std::string testBase32Decode(const std::string &input) {
  static const std::string kAlphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  std::string output;
  int buf = 0;
  int bitsLeft = 0;
  for (unsigned char c : input) {
    if (c == '=') break;
    c = static_cast<unsigned char>(std::toupper(static_cast<int>(c)));
    const size_t val = kAlphabet.find(static_cast<char>(c));
    if (val == std::string::npos) continue;
    buf = (buf << 5) | static_cast<int>(val);
    bitsLeft += 5;
    if (bitsLeft >= 8) {
      output += static_cast<char>((buf >> (bitsLeft - 8)) & 0xFF);
      bitsLeft -= 8;
    }
  }
  return output;
}

// computeMfaCode mirrors Database.cpp production logic: Base32-decode first.
int computeMfaCode(const std::string &secret, std::time_t now) {
  if (secret.empty()) return -1;
  const std::string decoded = testBase32Decode(secret);
  if (decoded.empty()) return -1;
  uint64_t timeStep = static_cast<uint64_t>(now) / 30;
  unsigned char timeBytes[8];
  uint64_t ts = timeStep;
  for (int i = 7; i >= 0; i--) { timeBytes[i] = ts & 0xFF; ts >>= 8; }
  unsigned char hmac[20];
  unsigned int hmacLen = 20;
  HMAC(EVP_sha1(), decoded.c_str(), static_cast<int>(decoded.length()),
       timeBytes, sizeof(timeBytes), hmac, &hmacLen);
  int offset = hmac[19] & 0x0F;
  uint32_t trunc = ((hmac[offset] & 0x7F) << 24) | ((hmac[offset+1] & 0xFF) << 16)
                 | ((hmac[offset+2] & 0xFF) << 8) | (hmac[offset+3] & 0xFF);
  return static_cast<int>(trunc % 1000000U);
}

const AuditEntry *findAuditEntry(
    const std::vector<std::unique_ptr<AuditEntry>> &entries,
    AuditEntry::ActionType action, AuditEntry::EntityType entity,
    const std::string &entityId = "", const std::string &user = "") {
  for (const auto &entry : entries) {
    if (!entry) {
      continue;
    }
    if (entry->getAction() != action) {
      continue;
    }
    if (entry->getEntity() != entity) {
      continue;
    }
    if (!entityId.empty() && entry->getEntityId() != entityId) {
      continue;
    }
    if (!user.empty() && entry->getUser() != user) {
      continue;
    }
    return entry.get();
  }
  return nullptr;
}

bool test_database_OpenAndClose() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.isOpen());
  ASSERT_TRUE(db.close());
  ASSERT_FALSE(db.isOpen());
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_InitializeSchema() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }
  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_CreateSample() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  Sample sample("TEST001", "P001");
  sample.setPatientName("Test Patient");
  ASSERT_TRUE(db.createSample(sample));

  auto retrieved = db.getSampleByBarcode("TEST001");
  ASSERT_NOT_NULL(retrieved);
  ASSERT_EQ(retrieved->getSampleId(), std::string("TEST001"));
  ASSERT_EQ(retrieved->getPatientId(), std::string("P001"));
  ASSERT_EQ(retrieved->getPatientName(), std::string("Test Patient"));

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_GetSampleByBarcode() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  Sample sample("TEST002", "P002");
  ASSERT_TRUE(db.createSample(sample));

  auto retrieved = db.getSampleByBarcode("TEST002");
  ASSERT_NOT_NULL(retrieved);
  ASSERT_EQ(retrieved->getSampleId(), "TEST002");
  ASSERT_EQ(retrieved->getPatientId(), "P002");

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_HealthStatus() {
  std::string dbPath = uniqueDbPath();

  {
    Database db(dbPath);
    auto status = db.getHealthStatus();
    ASSERT_FALSE(status.dbOpen);
    ASSERT_FALSE(status.schemaOk);
  }

  Database db(dbPath);
  ASSERT_TRUE(db.open());

  auto statusNoSchema = db.getHealthStatus();
  ASSERT_TRUE(statusNoSchema.dbOpen);
  ASSERT_FALSE(statusNoSchema.schemaOk);
  ASSERT_FALSE(statusNoSchema.missingTables.empty());

  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  auto statusWithSchema = db.getHealthStatus();
  ASSERT_TRUE(statusWithSchema.dbOpen);
  ASSERT_TRUE(statusWithSchema.schemaOk);
  ASSERT_TRUE(statusWithSchema.missingTables.empty());

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_GetAllSamples() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  // Mehrere Proben anlegen
  Sample s1("S001", "P001");
  Sample s2("S002", "P002");
  Sample s3("S003", "P003");

  ASSERT_TRUE(db.createSample(s1));
  ASSERT_TRUE(db.createSample(s2));
  ASSERT_TRUE(db.createSample(s3));

  auto samples = db.getAllSamples();
  ASSERT_FALSE(db.hasError()); // Kein Fehler
  ASSERT_EQ(samples.size(), static_cast<size_t>(3));

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_GetAllSamples_EmptyDatabase() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  auto samples = db.getAllSamples();
  ASSERT_FALSE(db.hasError()); // Kein Fehler, nur leer
  ASSERT_EQ(samples.size(), static_cast<size_t>(0));

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_GetSamplesByFilter() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  Sample s1("S001", "P001");
  s1.setPatientName("Alice");
  s1.setRegistrationDate(1000);
  ASSERT_TRUE(db.createSample(s1));

  Sample s2("S002", "P002");
  s2.setPatientName("Bob");
  s2.setStatus(Sample::Status::VALIDATED);
  s2.setRegistrationDate(2000);
  ASSERT_TRUE(db.createSample(s2));

  Sample s3("XYZ", "P003");
  s3.setPatientName("Alice B");
  s3.setRegistrationDate(3000);
  ASSERT_TRUE(db.createSample(s3));

  Database::SampleFilter queryFilter;
  queryFilter.query = "Alice";
  auto byQuery = db.getSamplesByFilter(queryFilter);
  ASSERT_FALSE(db.hasError());
  ASSERT_EQ(byQuery.size(), static_cast<size_t>(2));

  Database::SampleFilter statusFilter;
  statusFilter.status = Sample::statusToString(Sample::Status::VALIDATED);
  auto byStatus = db.getSamplesByFilter(statusFilter);
  ASSERT_FALSE(db.hasError());
  ASSERT_EQ(byStatus.size(), static_cast<size_t>(1));
  ASSERT_EQ(byStatus[0]->getSampleId(), "S002");

  Database::SampleFilter dateFilter;
  dateFilter.fromDate = 1500;
  dateFilter.toDate = 2500;
  auto byDate = db.getSamplesByFilter(dateFilter);
  ASSERT_FALSE(db.hasError());
  ASSERT_EQ(byDate.size(), static_cast<size_t>(1));
  ASSERT_EQ(byDate[0]->getSampleId(), "S002");

  Sample s4("%_ID", "P004");
  ASSERT_TRUE(db.createSample(s4));

  Database::SampleFilter literalFilter;
  literalFilter.query = "%_";
  auto byLiteral = db.getSamplesByFilter(literalFilter);
  ASSERT_FALSE(db.hasError());
  ASSERT_EQ(byLiteral.size(), static_cast<size_t>(1));
  ASSERT_EQ(byLiteral[0]->getSampleId(), "%_ID");

  Sample s5("ARCH001", "P005");
  s5.setStatus(Sample::Status::ARCHIVED);
  ASSERT_TRUE(db.createSample(s5));

  Database::SampleFilter excludeArchived;
  excludeArchived.excludeArchived = true;
  auto withoutArchived = db.getSamplesByFilter(excludeArchived);
  ASSERT_FALSE(db.hasError());
  ASSERT_EQ(withoutArchived.size(), static_cast<size_t>(4));

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_UpdateSample() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  Sample sample("TEST003", "P003");
  ASSERT_TRUE(db.createSample(sample));

  auto retrieved = db.getSampleByBarcode("TEST003");
  retrieved->setStatus(Sample::Status::VALIDATED);
  ASSERT_TRUE(db.updateSample(*retrieved));

  auto updated = db.getSampleByBarcode("TEST003");
  ASSERT_EQ(updated->getStatus(), Sample::Status::VALIDATED);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_LogSampleStatusUpdate() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  Sample sample("AUDIT001", "P010");
  ASSERT_TRUE(db.createSample(sample));

  auto retrieved = db.getSampleByBarcode("AUDIT001");
  ASSERT_NOT_NULL(retrieved);
  retrieved->setStatus(Sample::Status::VALIDATED);
  ASSERT_TRUE(db.updateSample(*retrieved, "tester"));

  auto entries = db.getAuditLogByEntity(AuditEntry::EntityType::SAMPLE,
                                        "AUDIT001");
  ASSERT_FALSE(db.hasError());
  ASSERT_FALSE(entries.empty());
  const AuditEntry *entry =
      findAuditEntry(entries, AuditEntry::ActionType::UPDATE,
                     AuditEntry::EntityType::SAMPLE, "AUDIT001", "tester");
  ASSERT_NOT_NULL(entry);
  ASSERT_NE(entry->getDetails().find("Status"), std::string::npos);
  ASSERT_NE(entry->getDetails().find("REGISTERED"), std::string::npos);
  ASSERT_NE(entry->getDetails().find("VALIDATED"), std::string::npos);

  Database::SampleFilter statusFilter;
  statusFilter.status = Sample::statusToString(Sample::Status::VALIDATED);
  auto filtered = db.getSamplesByFilter(statusFilter);
  ASSERT_FALSE(db.hasError());
  ASSERT_FALSE(filtered.empty());

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_UpdateSample_NoChangesStillSuccess() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  Sample sample("UNCHANGED", "P004");
  ASSERT_TRUE(db.createSample(sample));

  auto retrieved = db.getSampleByBarcode("UNCHANGED");
  ASSERT_NOT_NULL(retrieved);
  ASSERT_TRUE(db.updateSample(
      *retrieved)); // Keine Änderungen, sollte trotzdem Erfolg sein
  ASSERT_FALSE(db.hasError());

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_UpdateSample_NotFound() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  Sample sample("MISSING", "P999");
  sample.setId(9999); // Nicht vorhandene ID
  ASSERT_FALSE(db.updateSample(sample));
  ASSERT_TRUE(db.hasError());

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_DeleteSample() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  // Probe anlegen
  Sample sample("TEST004", "P004");
  ASSERT_TRUE(db.createSample(sample));

  // Probe abrufen um ID zu bekommen
  auto retrieved = db.getSampleByBarcode("TEST004");
  ASSERT_NOT_NULL(retrieved);
  int sampleId = retrieved->getId();

  // Probe löschen
  ASSERT_TRUE(db.deleteSample(sampleId, "tester"));

  // Soft-delete: sample still exists with ARCHIVED status
  auto deleted = db.getSampleByBarcode("TEST004");
  ASSERT_NOT_NULL(deleted);
  ASSERT_EQ(deleted->getStatus(), Sample::Status::ARCHIVED);

  auto entries =
      db.getAuditLogByEntity(AuditEntry::EntityType::SAMPLE, "TEST004");
  ASSERT_FALSE(db.hasError());
  ASSERT_FALSE(entries.empty());
  const AuditEntry *entry =
      findAuditEntry(entries, AuditEntry::ActionType::DELETE,
                     AuditEntry::EntityType::SAMPLE, "TEST004", "tester");
  ASSERT_NOT_NULL(entry);
  ASSERT_NE(entry->getDetails().find("Proben-ID"), std::string::npos);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_DeleteOrder_LogsAudit() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  Sample sample("DEL_ORDER_SAMPLE", "P410");
  ASSERT_TRUE(db.createSample(sample));

  Order order("DEL_ORDER_1", "DEL_ORDER_SAMPLE", "PCR");
  ASSERT_TRUE(db.createOrder(order));

  auto stored = db.getOrderByOrderId("DEL_ORDER_1");
  ASSERT_NOT_NULL(stored);
  ASSERT_TRUE(db.deleteOrder(stored->getId(), "tester"));

  auto entries =
      db.getAuditLogByEntity(AuditEntry::EntityType::ORDER, "DEL_ORDER_1");
  ASSERT_FALSE(entries.empty());
  const AuditEntry *entry =
      findAuditEntry(entries, AuditEntry::ActionType::DELETE,
                     AuditEntry::EntityType::ORDER, "DEL_ORDER_1", "tester");
  ASSERT_NOT_NULL(entry);
  ASSERT_NE(entry->getDetails().find("Auftrags-ID"), std::string::npos);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_DeleteSample_NotFound() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  // Versuche nicht existierende Probe zu löschen
  ASSERT_FALSE(db.deleteSample(999999));
  ASSERT_TRUE(db.hasError());

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_DeleteTestResult_LogsAudit() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  Sample sample("DEL_RES_SAMPLE", "P411");
  ASSERT_TRUE(db.createSample(sample));

  Order order("DEL_RES_ORDER", "DEL_RES_SAMPLE", "PCR");
  ASSERT_TRUE(db.createOrder(order));

  auto storedOrder = db.getOrderByOrderId("DEL_RES_ORDER");
  ASSERT_NOT_NULL(storedOrder);

  TestResult result("DEL_RES_1", storedOrder->getId(), "PCR");
  result.setTestDefinitionId(1);
  result.setValue("1.2");
  result.setUnit("mg/L");
  result.setStatus(TestResult::Status::ENTERED);
  result.setFlag(result.evaluateFlag());
  ASSERT_TRUE(db.createTestResult(result));

  auto storedResult = db.getTestResultByResultId("DEL_RES_1");
  ASSERT_NOT_NULL(storedResult);

  ASSERT_TRUE(db.deleteTestResult(storedResult->getId(), "tester"));

  auto entries =
      db.getAuditLogByEntity(AuditEntry::EntityType::RESULT, "DEL_RES_1");
  ASSERT_FALSE(entries.empty());
  const AuditEntry *entry =
      findAuditEntry(entries, AuditEntry::ActionType::DELETE,
                     AuditEntry::EntityType::RESULT, "DEL_RES_1", "tester");
  ASSERT_NOT_NULL(entry);
  ASSERT_NE(entry->getDetails().find("Ergebnis-ID"), std::string::npos);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_AuditLogsSampleCrud() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  Sample sample("AUDIT_CRUD", "P900");
  sample.setPatientName("Audit Patient");
  ASSERT_TRUE(db.createSample(sample, "tester"));

  auto createdEntries =
      db.getAuditLogByEntity(AuditEntry::EntityType::SAMPLE, "AUDIT_CRUD");
  ASSERT_FALSE(createdEntries.empty());
  const AuditEntry *createdEntry =
      findAuditEntry(createdEntries, AuditEntry::ActionType::CREATE,
                     AuditEntry::EntityType::SAMPLE, "AUDIT_CRUD", "tester");
  ASSERT_NOT_NULL(createdEntry);

  auto retrieved = db.getSampleByBarcode("AUDIT_CRUD");
  ASSERT_NOT_NULL(retrieved);
  retrieved->setStatus(Sample::Status::VALIDATED);
  ASSERT_TRUE(db.updateSample(*retrieved, "tester"));

  auto updatedEntries =
      db.getAuditLogByEntity(AuditEntry::EntityType::SAMPLE, "AUDIT_CRUD");
  ASSERT_FALSE(updatedEntries.empty());
  const AuditEntry *updatedEntry =
      findAuditEntry(updatedEntries, AuditEntry::ActionType::UPDATE,
                     AuditEntry::EntityType::SAMPLE, "AUDIT_CRUD", "tester");
  ASSERT_NOT_NULL(updatedEntry);
  ASSERT_NE(updatedEntry->getDetails().find("Status"), std::string::npos);
  ASSERT_NE(updatedEntry->getDetails().find("->"), std::string::npos);

  ASSERT_TRUE(db.deleteSample(retrieved->getId(), "tester"));

  auto deletedEntries =
      db.getAuditLogByEntity(AuditEntry::EntityType::SAMPLE, "AUDIT_CRUD");
  ASSERT_FALSE(deletedEntries.empty());
  // Find the DELETE entry that contains "Proben-ID" (the soft-delete audit entry)
  const AuditEntry *deletedEntry = nullptr;
  for (const auto &e : deletedEntries) {
    if (e && e->getAction() == AuditEntry::ActionType::DELETE
          && e->getEntity() == AuditEntry::EntityType::SAMPLE
          && e->getDetails().find("Proben-ID") != std::string::npos) {
      deletedEntry = e.get();
      break;
    }
  }
  ASSERT_NOT_NULL(deletedEntry);
  ASSERT_NE(deletedEntry->getDetails().find("Proben-ID"), std::string::npos);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_ArchiveSample() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  Sample sample("ARCHIVE001", "P021");
  ASSERT_TRUE(db.createSample(sample));

  auto retrieved = db.getSampleByBarcode("ARCHIVE001");
  ASSERT_NOT_NULL(retrieved);
  retrieved->setStatus(Sample::Status::ARCHIVED);
  ASSERT_TRUE(db.updateSample(*retrieved, "tester"));

  auto updated = db.getSampleByBarcode("ARCHIVE001");
  ASSERT_NOT_NULL(updated);
  ASSERT_EQ(updated->getStatus(), Sample::Status::ARCHIVED);

  Database::SampleFilter excludeArchived;
  excludeArchived.excludeArchived = true;
  auto withoutArchived = db.getSamplesByFilter(excludeArchived);
  ASSERT_FALSE(db.hasError());
  for (const auto &entry : withoutArchived) {
    ASSERT_NE(entry->getSampleId(), "ARCHIVE001");
  }

  auto entries =
      db.getAuditLogByEntity(AuditEntry::EntityType::SAMPLE, "ARCHIVE001");
  ASSERT_FALSE(entries.empty());
  const AuditEntry *auditEntry =
      findAuditEntry(entries, AuditEntry::ActionType::UPDATE,
                     AuditEntry::EntityType::SAMPLE, "ARCHIVE001", "tester");
  ASSERT_NOT_NULL(auditEntry);
  ASSERT_NE(auditEntry->getDetails().find("Status"), std::string::npos);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_CreateOrder_RequestedDateStored() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  Sample sample("ORD_SAMPLE", "P100");
  ASSERT_TRUE(db.createSample(sample));

  Order order("ORD001", "ORD_SAMPLE", "Blutbild");
  std::tm tm = {};
  tm.tm_year = 2026 - 1900;
  tm.tm_mon = 0;
  tm.tm_mday = 15;
  std::time_t requestedDate = std::mktime(&tm);
  order.setRequestedDate(requestedDate);

  ASSERT_TRUE(db.createOrder(order, "tester"));

  auto stored = db.getOrderByOrderId("ORD001");
  ASSERT_NOT_NULL(stored);
  ASSERT_EQ(stored->getRequestedDate(), requestedDate);

  auto entries =
      db.getAuditLogByEntity(AuditEntry::EntityType::ORDER, "ORD001");
  ASSERT_FALSE(entries.empty());
  const AuditEntry *entry =
      findAuditEntry(entries, AuditEntry::ActionType::CREATE,
                     AuditEntry::EntityType::ORDER, "ORD001", "tester");
  ASSERT_NOT_NULL(entry);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_CreateOrder_MissingFieldsRejected() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  Order missingOrderId("", "S001", "Blutbild");
  ASSERT_FALSE(db.createOrder(missingOrderId));
  ASSERT_FALSE(db.getLastError().empty());

  Order missingSampleId("ORD002", "", "Blutbild");
  ASSERT_FALSE(db.createOrder(missingSampleId));
  ASSERT_FALSE(db.getLastError().empty());

  Order missingTestType("ORD003", "S001", "");
  ASSERT_FALSE(db.createOrder(missingTestType));
  ASSERT_FALSE(db.getLastError().empty());

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_NoAuditOnFailedOrderCreate() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  Order missingOrderId("", "S001", "Blutbild");
  ASSERT_FALSE(db.createOrder(missingOrderId, "tester"));

  auto entries = db.getAuditLog();
  ASSERT_TRUE(entries.empty());

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_CreateTestResult_Valid() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("Glucose", "Glucose", "Glucose"); db.createTestDefinition(testDef); }

  Sample sample("RES_SAMPLE", "P300");
  ASSERT_TRUE(db.createSample(sample));

  Order order("ORD_RES_1", "RES_SAMPLE", "Glucose");
  ASSERT_TRUE(db.createOrder(order));

  auto storedOrder = db.getOrderByOrderId("ORD_RES_1");
  ASSERT_NOT_NULL(storedOrder);
  int orderDbId = storedOrder->getId();

  TestResult result("RES001", orderDbId, "Glucose");
  result.setTestDefinitionId(1);
  result.setValue("98");
  result.setUnit("mg/dL");
  result.setReferenceRange("70-100");
  result.setReferenceLow(70);
  result.setReferenceHigh(100);
  result.setStatus(TestResult::Status::ENTERED);
  result.setFlag(TestResult::Flag::NORMAL);
  result.setMeasuredDate(123456789);

  ASSERT_TRUE(db.createTestResult(result, "tester"));

  auto stored = db.getTestResultByResultId("RES001");
  ASSERT_NOT_NULL(stored);
  ASSERT_EQ(stored->getOrderId(), orderDbId);
  ASSERT_EQ(stored->getTestParameter(), "Glucose");
  ASSERT_EQ(stored->getValue(), "98");
  ASSERT_EQ(stored->getUnit(), "mg/dL");
  ASSERT_EQ(stored->getReferenceRange(), "70-100");
  ASSERT_EQ(stored->getReferenceLow(), 70);
  ASSERT_EQ(stored->getReferenceHigh(), 100);

  auto entries =
      db.getAuditLogByEntity(AuditEntry::EntityType::RESULT, "RES001");
  ASSERT_FALSE(db.hasError());
  ASSERT_FALSE(entries.empty());
  const AuditEntry *entry =
      findAuditEntry(entries, AuditEntry::ActionType::CREATE,
                     AuditEntry::EntityType::RESULT, "RES001", "tester");
  ASSERT_NOT_NULL(entry);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_CreateTestResult_MissingFieldsRejected() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  Sample sample("RES_SAMPLE_2", "P301");
  ASSERT_TRUE(db.createSample(sample));

  Order order("ORD_RES_2", "RES_SAMPLE_2", "PCR");
  ASSERT_TRUE(db.createOrder(order));

  auto storedOrder = db.getOrderByOrderId("ORD_RES_2");
  ASSERT_NOT_NULL(storedOrder);
  int orderDbId = storedOrder->getId();

  TestResult missingResultId("", orderDbId, "PCR");
  missingResultId.setTestDefinitionId(1);
  missingResultId.setValue("1.2");
  missingResultId.setUnit("mg/L");
  ASSERT_FALSE(db.createTestResult(missingResultId));
  ASSERT_FALSE(db.getLastError().empty());

  TestResult missingParameter("RES_MISS_PARAM", orderDbId, "");
  missingParameter.setTestDefinitionId(1);
  missingParameter.setValue("1.2");
  missingParameter.setUnit("mg/L");
  ASSERT_FALSE(db.createTestResult(missingParameter));
  ASSERT_FALSE(db.getLastError().empty());

  TestResult missingValue("RES_MISS_VALUE", orderDbId, "PCR");
  missingValue.setTestDefinitionId(1);
  missingValue.setValue("");
  missingValue.setUnit("mg/L");
  ASSERT_FALSE(db.createTestResult(missingValue));
  ASSERT_FALSE(db.getLastError().empty());

  TestResult missingUnit("RES_MISS_UNIT", orderDbId, "PCR");
  missingUnit.setTestDefinitionId(1);
  missingUnit.setValue("1.2");
  missingUnit.setUnit("");
  ASSERT_FALSE(db.createTestResult(missingUnit));
  ASSERT_FALSE(db.getLastError().empty());

  TestResult missingOrder("RES_BAD_ORDER", orderDbId + 999, "PCR");
  missingOrder.setTestDefinitionId(1);
  missingOrder.setValue("1.2");
  missingOrder.setUnit("mg/L");
  ASSERT_FALSE(db.createTestResult(missingOrder));
  ASSERT_FALSE(db.getLastError().empty());

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_UpdateTestResult_RecalculatesFlag() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("Glucose", "Glucose", "Glucose"); db.createTestDefinition(testDef); }

  Sample sample("RES_FLAG_SAMPLE", "P333");
  ASSERT_TRUE(db.createSample(sample));

  Order order("ORD_FLAG", "RES_FLAG_SAMPLE", "Glucose");
  ASSERT_TRUE(db.createOrder(order));

  auto storedOrder = db.getOrderByOrderId("ORD_FLAG");
  ASSERT_NOT_NULL(storedOrder);
  int orderDbId = storedOrder->getId();

  TestResult result("RES_FLAG_1", orderDbId, "Glucose");
  result.setTestDefinitionId(1);
  result.setValue("90");
  result.setUnit("mg/dL");
  result.setReferenceLow(70);
  result.setReferenceHigh(100);
  result.setStatus(TestResult::Status::ENTERED);
  result.setFlag(TestResult::Flag::NORMAL);
  ASSERT_TRUE(db.createTestResult(result, "tester"));

  auto stored = db.getTestResultByResultId("RES_FLAG_1");
  ASSERT_NOT_NULL(stored);
  stored->setValue("200");
  stored->setFlag(TestResult::Flag::NORMAL);
  ASSERT_TRUE(db.updateTestResultWithAudit(*stored, "tester"));

  auto updated = db.getTestResultByResultId("RES_FLAG_1");
  ASSERT_NOT_NULL(updated);
  ASSERT_EQ(updated->getFlag(), TestResult::Flag::CRITICAL);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_ValidateResultLogsAudit() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  Sample sample("RES_AUDIT", "P302");
  ASSERT_TRUE(db.createSample(sample));

  Order order("ORD_RES_AUDIT", "RES_AUDIT", "PCR");
  ASSERT_TRUE(db.createOrder(order));

  auto storedOrder = db.getOrderByOrderId("ORD_RES_AUDIT");
  ASSERT_NOT_NULL(storedOrder);
  int orderDbId = storedOrder->getId();

  TestResult result("RES_AUDIT_1", orderDbId, "PCR");
  result.setTestDefinitionId(1);
  result.setValue("1.0");
  result.setUnit("mg/L");
  result.setStatus(TestResult::Status::ENTERED);
  result.setFlag(result.evaluateFlag());
  ASSERT_TRUE(db.createTestResult(result));

  auto storedResult = db.getTestResultByResultId("RES_AUDIT_1");
  ASSERT_NOT_NULL(storedResult);
  ASSERT_TRUE(db.validateTestResult("RES_AUDIT_1", "tester"));

  auto validated = db.getTestResultByResultId("RES_AUDIT_1");
  ASSERT_NOT_NULL(validated);
  ASSERT_TRUE(validated->getStatus() == TestResult::Status::TECHNICALLY_VALIDATED ||
              validated->getStatus() == TestResult::Status::FINAL);

  auto entries =
      db.getAuditLogByEntity(AuditEntry::EntityType::RESULT, "RES_AUDIT_1");
  ASSERT_FALSE(db.hasError());
  ASSERT_FALSE(entries.empty());
  const AuditEntry *entry =
      findAuditEntry(entries, AuditEntry::ActionType::VALIDATE,
                     AuditEntry::EntityType::RESULT, "RES_AUDIT_1", "tester");
  ASSERT_NOT_NULL(entry);
  ASSERT_TRUE(entry->getDetails() == "Status: ENTERED -> TECHNICALLY_VALIDATED" ||
              entry->getDetails() == "Status: ENTERED -> VALIDATED");

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_LogResultRetryImportAudit() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  Sample sample("RES_RETRY", "P307");
  ASSERT_TRUE(db.createSample(sample));

  Order order("ORD_RES_RETRY", "RES_RETRY", "PCR");
  ASSERT_TRUE(db.createOrder(order));

  auto storedOrder = db.getOrderByOrderId("ORD_RES_RETRY");
  ASSERT_NOT_NULL(storedOrder);
  int orderDbId = storedOrder->getId();

  TestResult r1("RES_RETRY_1", orderDbId, "PCR");
  r1.setTestDefinitionId(1);
  r1.setValue("1.0");
  r1.setUnit("mg/L");
  r1.setStatus(TestResult::Status::ENTERED);
  r1.setFlag(r1.evaluateFlag());
  ASSERT_TRUE(db.createTestResult(r1));

  TestResult r2("RES_RETRY_2", orderDbId, "PCR");
  r2.setTestDefinitionId(1);
  r2.setValue("1.1");
  r2.setUnit("mg/L");
  r2.setStatus(TestResult::Status::ENTERED);
  r2.setFlag(r2.evaluateFlag());
  ASSERT_TRUE(db.createTestResult(r2));

  std::vector<std::string> resultIds = {"RES_RETRY_1", "RES_RETRY_2"};
  ASSERT_TRUE(
      db.logResultRetryImport(resultIds, "tester", "retry_results.csv"));

  auto entries =
      db.getAuditLogByEntity(AuditEntry::EntityType::RESULT, "RES_RETRY_1");
  ASSERT_FALSE(entries.empty());
  const AuditEntry *entry =
      findAuditEntry(entries, AuditEntry::ActionType::UPDATE,
                     AuditEntry::EntityType::RESULT, "RES_RETRY_1", "tester");
  ASSERT_NOT_NULL(entry);
  ASSERT_EQ(entry->getDetails(),
            "Retry-Import: retry_results.csv; Anzahl: 2");

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_LogUserAction() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  User user("admin1", User::hashPassword("secret"),
            User::Role::ADMIN);
  ASSERT_TRUE(db.createUser(user));

  db.logUserAction(AuditEntry::ActionType::UPDATE, "admin1", "system",
                   "Benutzer aktualisiert");

  auto entries =
      db.getAuditLogByEntity(AuditEntry::EntityType::USER, "admin1");
  ASSERT_FALSE(entries.empty());
  const AuditEntry *entry =
      findAuditEntry(entries, AuditEntry::ActionType::UPDATE,
                     AuditEntry::EntityType::USER, "admin1", "system");
  ASSERT_NOT_NULL(entry);
  ASSERT_EQ(entry->getDetails(), "Benutzer aktualisiert");

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_CreateRoleAndPermissions() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  const std::string roleName = "QA";
  const std::vector<std::string> perms = {"results.validate", "samples.read"};
  ASSERT_TRUE(db.createRole(roleName, perms));

  auto storedPerms = db.getRolePermissions(roleName);
  ASSERT_FALSE(db.hasError());
  std::sort(storedPerms.begin(), storedPerms.end());

  auto expected = perms;
  std::sort(expected.begin(), expected.end());

  ASSERT_EQ(storedPerms.size(), expected.size());
  ASSERT_EQ(storedPerms[0], expected[0]);
  ASSERT_EQ(storedPerms[1], expected[1]);

  auto entries = db.getAuditLogByEntity(AuditEntry::EntityType::ROLE, roleName);
  ASSERT_FALSE(entries.empty());
  const AuditEntry *entry =
      findAuditEntry(entries, AuditEntry::ActionType::CREATE,
                     AuditEntry::EntityType::ROLE, roleName, "system");
  ASSERT_NOT_NULL(entry);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_UpdateRolePermissions() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  const std::string roleName = "Supervisor";
  ASSERT_TRUE(db.createRole(roleName, {"samples.read"}));

  const std::vector<std::string> updated = {"orders.update", "results.read"};
  ASSERT_TRUE(db.updateRole(roleName, updated));

  auto storedPerms = db.getRolePermissions(roleName);
  std::sort(storedPerms.begin(), storedPerms.end());
  auto expected = updated;
  std::sort(expected.begin(), expected.end());

  ASSERT_EQ(storedPerms.size(), expected.size());
  ASSERT_EQ(storedPerms[0], expected[0]);
  ASSERT_EQ(storedPerms[1], expected[1]);

  auto entries = db.getAuditLogByEntity(AuditEntry::EntityType::ROLE, roleName);
  ASSERT_FALSE(entries.empty());
  const AuditEntry *entry =
      findAuditEntry(entries, AuditEntry::ActionType::UPDATE,
                     AuditEntry::EntityType::ROLE, roleName, "system");
  ASSERT_NOT_NULL(entry);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_AssignUserRoleCustom() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  const std::string roleName = "QA";
  ASSERT_TRUE(db.createRole(roleName, {"results.validate"}));

  User user("qa_user", User::hashPassword("secret"), User::Role::OPERATOR);
  ASSERT_TRUE(db.createUser(user));

  auto stored = db.getUserByUsername("qa_user");
  ASSERT_NOT_NULL(stored);

  ASSERT_TRUE(db.assignUserRole(stored->getId(), roleName));

  auto updated = db.getUser(stored->getId());
  ASSERT_NOT_NULL(updated);
  ASSERT_EQ(updated->getRoleString(), roleName);
  ASSERT_EQ(updated->getRole(), User::Role::CUSTOM);

  auto entries =
      db.getAuditLogByEntity(AuditEntry::EntityType::USER, "qa_user");
  ASSERT_FALSE(entries.empty());
  const AuditEntry *entry =
      findAuditEntry(entries, AuditEntry::ActionType::UPDATE,
                     AuditEntry::EntityType::USER, "qa_user", "system");
  ASSERT_NOT_NULL(entry);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_LogRoleAction() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  const std::string roleName = "QA";
  ASSERT_TRUE(db.createRole(roleName, {"results.validate"}));

  db.logRoleAction(AuditEntry::ActionType::UPDATE, roleName, "admin",
                   "Rolle aktualisiert");

  auto entries = db.getAuditLogByEntity(AuditEntry::EntityType::ROLE, roleName);
  ASSERT_FALSE(entries.empty());
  const AuditEntry *entry =
      findAuditEntry(entries, AuditEntry::ActionType::UPDATE,
                     AuditEntry::EntityType::ROLE, roleName, "admin");
  ASSERT_NOT_NULL(entry);
  ASSERT_EQ(entry->getDetails(), "Rolle aktualisiert");

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_LogSupportAccess() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  ASSERT_TRUE(
      db.logSupportAccess(AuditEntry::EntityType::SAMPLE, "SUP_S1", "support",
                          "support_view"));

  auto entries =
      db.getAuditLogByEntity(AuditEntry::EntityType::SAMPLE, "SUP_S1");
  const AuditEntry *entry =
      findAuditEntry(entries, AuditEntry::ActionType::ACCESS,
                     AuditEntry::EntityType::SAMPLE, "SUP_S1", "support");
  ASSERT_NOT_NULL(entry);
  ASSERT_NE(entry->getDetails().find("support"), std::string::npos);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_LogSupportAccessOrderResult() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  ASSERT_TRUE(
      db.logSupportAccess(AuditEntry::EntityType::ORDER, "SUP_O1", "support",
                          "support_list"));
  ASSERT_TRUE(
      db.logSupportAccess(AuditEntry::EntityType::RESULT, "SUP_R1", "support",
                          "support_list"));

  auto orderEntries =
      db.getAuditLogByEntity(AuditEntry::EntityType::ORDER, "SUP_O1");
  const AuditEntry *orderEntry =
      findAuditEntry(orderEntries, AuditEntry::ActionType::ACCESS,
                     AuditEntry::EntityType::ORDER, "SUP_O1", "support");
  ASSERT_NOT_NULL(orderEntry);

  auto resultEntries =
      db.getAuditLogByEntity(AuditEntry::EntityType::RESULT, "SUP_R1");
  const AuditEntry *resultEntry =
      findAuditEntry(resultEntries, AuditEntry::ActionType::ACCESS,
                     AuditEntry::EntityType::RESULT, "SUP_R1", "support");
  ASSERT_NOT_NULL(resultEntry);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_AuditFailureBlocksCreateSample() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  sqlite3 *raw = nullptr;
  ASSERT_EQ(sqlite3_open(dbPath.c_str(), &raw), SQLITE_OK);
  ASSERT_EQ(sqlite3_exec(raw, "DROP TABLE audit_log;", nullptr, nullptr, nullptr),
            SQLITE_OK);
  sqlite3_close(raw);

  Sample sample("S_AUDIT_FAIL", "P_FAIL");
  ASSERT_FALSE(db.createSample(sample, "tester"));
  ASSERT_EQ(db.getSampleByBarcode("S_AUDIT_FAIL"), nullptr);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_CreateSamplesBatch_DuplicateIds() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  Sample s1("S_DUP", "P1");
  Sample s2("S_DUP", "P2");
  std::vector<Sample> samples = {s1, s2};

  // Permissive semantics: in-batch duplicate is skipped, first occurrence wins.
  auto batch = db.createSamplesBatch(samples, "tester");
  ASSERT_EQ(batch.inserted, static_cast<size_t>(1));
  ASSERT_EQ(batch.failures.size(), static_cast<size_t>(1));

  // First sample committed — S_DUP must exist with patient P1.
  auto stored = db.getSampleByBarcode("S_DUP");
  ASSERT_NOT_NULL(stored);
  ASSERT_EQ(stored->getPatientId(), std::string("P1"));

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_CreateResultsBatch_DuplicateIds() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  Sample sample("S_BAT", "P1");
  ASSERT_TRUE(db.createSample(sample));
  Order order("O_BAT", "S_BAT", "PCR");
  ASSERT_TRUE(db.createOrder(order));
  auto storedOrder = db.getOrderByOrderId("O_BAT");
  ASSERT_NOT_NULL(storedOrder);

  TestResult r1("R_DUP", storedOrder->getId(), "GLU");
  r1.setTestDefinitionId(1);
  r1.setValue("1.0");
  r1.setUnit("mg/L");
  TestResult r2("R_DUP", storedOrder->getId(), "GLU");
  r2.setTestDefinitionId(1);
  r2.setValue("2.0");
  r2.setUnit("mg/L");
  std::vector<TestResult> results = {r1, r2};

  // Atomic semantics: second item fails → entire batch rolled back.
  auto batch = db.createTestResultsBatch(results, "tester");
  ASSERT_EQ(batch.inserted, static_cast<size_t>(0));
  ASSERT_EQ(batch.failures.size(), static_cast<size_t>(1));

  // Nothing committed — R_DUP must not exist.
  auto stored = db.getTestResultByResultId("R_DUP");
  ASSERT_NULL(stored);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_AuditLogFiltering() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  AuditEntry e1(AuditEntry::ActionType::CREATE,
                AuditEntry::EntityType::SAMPLE, "S1", "userA", "one");
  e1.setTimestamp(1000);
  ASSERT_TRUE(db.logAudit(e1));

  AuditEntry e2(AuditEntry::ActionType::UPDATE, AuditEntry::EntityType::ORDER,
                "O1", "userB", "two");
  e2.setTimestamp(2000);
  ASSERT_TRUE(db.logAudit(e2));

  AuditEntry e3(AuditEntry::ActionType::DELETE, AuditEntry::EntityType::RESULT,
                "R1", "userA", "three");
  e3.setTimestamp(3000);
  ASSERT_TRUE(db.logAudit(e3));

  AuditEntry e4(AuditEntry::ActionType::EXPORT, AuditEntry::EntityType::SYSTEM,
                "audit_log", "admin", "export");
  e4.setTimestamp(4000);
  ASSERT_TRUE(db.logAudit(e4));

  Database::AuditLogFilter byUser;
  byUser.user = "userA";
  auto userEntries = db.getAuditLogFiltered(byUser);
  ASSERT_EQ(userEntries.size(), static_cast<size_t>(2));

  Database::AuditLogFilter byAction;
  byAction.action = AuditEntry::ActionType::UPDATE;
  auto actionEntries = db.getAuditLogFiltered(byAction);
  ASSERT_EQ(actionEntries.size(), static_cast<size_t>(1));
  ASSERT_EQ(actionEntries[0]->getEntityId(), "O1");

  Database::AuditLogFilter byExportAction;
  byExportAction.action = AuditEntry::ActionType::EXPORT;
  auto exportEntries = db.getAuditLogFiltered(byExportAction);
  ASSERT_EQ(exportEntries.size(), static_cast<size_t>(1));
  ASSERT_EQ(exportEntries[0]->getEntityId(), "audit_log");

  Database::AuditLogFilter byEntity;
  byEntity.entity = AuditEntry::EntityType::SAMPLE;
  auto entityEntries = db.getAuditLogFiltered(byEntity);
  ASSERT_EQ(entityEntries.size(), static_cast<size_t>(1));
  ASSERT_EQ(entityEntries[0]->getEntityId(), "S1");

  Database::AuditLogFilter byTime;
  byTime.fromTime = 1500;
  byTime.toTime = 3500;
  auto timeEntries = db.getAuditLogFiltered(byTime);
  ASSERT_EQ(timeEntries.size(), static_cast<size_t>(2));

  Database::AuditLogFilter combo;
  combo.user = "userA";
  combo.entity = AuditEntry::EntityType::RESULT;
  auto comboEntries = db.getAuditLogFiltered(combo);
  ASSERT_EQ(comboEntries.size(), static_cast<size_t>(1));
  ASSERT_EQ(comboEntries[0]->getEntityId(), "R1");

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_AuditLogFilterReset() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  AuditEntry e1(AuditEntry::ActionType::CREATE,
                AuditEntry::EntityType::SAMPLE, "S1", "userA", "one");
  e1.setTimestamp(1000);
  ASSERT_TRUE(db.logAudit(e1));

  AuditEntry e2(AuditEntry::ActionType::UPDATE, AuditEntry::EntityType::ORDER,
                "O1", "userB", "two");
  e2.setTimestamp(2000);
  ASSERT_TRUE(db.logAudit(e2));

  Database::AuditLogFilter emptyFilter;
  emptyFilter.limit = 50;
  auto filtered = db.getAuditLogFiltered(emptyFilter);
  auto unfiltered = db.getAuditLog(50);
  ASSERT_EQ(filtered.size(), unfiltered.size());

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_AuditLogExport_CsvOutput() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  AuditEntry e1(AuditEntry::ActionType::CREATE,
                AuditEntry::EntityType::SAMPLE, "EXP_S1", "alice", "one");
  e1.setTimestamp(1000);
  ASSERT_TRUE(db.logAudit(e1));

  AuditEntry e2(AuditEntry::ActionType::DELETE,
                AuditEntry::EntityType::ORDER, "EXP_O1", "bob", "two");
  e2.setTimestamp(2000);
  ASSERT_TRUE(db.logAudit(e2));

  Database::AuditLogFilter filter;
  filter.limit = 100;
  int exported = 0;
  std::string exportPath = "test_export_audit_log.csv";
  ASSERT_TRUE(
      db.exportAuditLogToCsv(exportPath, filter, "admin", exported));
  ASSERT_EQ(exported, 2);

  std::ifstream input(exportPath);
  ASSERT_TRUE(input.is_open());

  std::string header;
  std::getline(input, header);
  ASSERT_EQ(header,
            "id,action,entity,entity_id,user,timestamp,details");

  int rows = 0;
  std::string row;
  while (std::getline(input, row)) {
    if (!row.empty()) {
      rows++;
    }
  }
  ASSERT_EQ(rows, 2);

  input.close();
  std::remove(exportPath.c_str());

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_AuditLogExport_FilteredAndLogged() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  AuditEntry e1(AuditEntry::ActionType::UPDATE,
                AuditEntry::EntityType::RESULT, "EXP_R1", "alice", "one");
  e1.setTimestamp(1000);
  ASSERT_TRUE(db.logAudit(e1));

  AuditEntry e2(AuditEntry::ActionType::UPDATE,
                AuditEntry::EntityType::RESULT, "EXP_R2", "bob", "two");
  e2.setTimestamp(2000);
  ASSERT_TRUE(db.logAudit(e2));

  Database::AuditLogFilter filter;
  filter.user = "alice";
  filter.limit = 100;
  int exported = 0;
  std::string exportPath = "test_export_audit_filtered.csv";
  ASSERT_TRUE(
      db.exportAuditLogToCsv(exportPath, filter, "admin", exported));
  ASSERT_EQ(exported, 1);

  std::ifstream input(exportPath);
  ASSERT_TRUE(input.is_open());
  std::string header;
  std::getline(input, header);
  std::string row;
  std::getline(input, row);
  ASSERT_FALSE(row.empty());
  ASSERT_NE(row.find("alice"), std::string::npos);
  ASSERT_EQ(row.find("bob"), std::string::npos);
  input.close();

  auto entries =
      db.getAuditLogByEntity(AuditEntry::EntityType::SYSTEM, "audit_log");
  ASSERT_FALSE(entries.empty());
  const AuditEntry *entry =
      findAuditEntry(entries, AuditEntry::ActionType::EXPORT,
                     AuditEntry::EntityType::SYSTEM, "audit_log", "admin");
  ASSERT_NOT_NULL(entry);
  ASSERT_NE(entry->getDetails().find("Export: " + exportPath),
            std::string::npos);
  ASSERT_NE(entry->getDetails().find("Anzahl: 1"),
            std::string::npos);

  std::remove(exportPath.c_str());

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_RetentionMinEnforced() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  ASSERT_EQ(db.getRetentionDays(), 180);

  ASSERT_TRUE(db.setRetentionDays(30));
  ASSERT_EQ(db.getRetentionDays(), 180);

  ASSERT_TRUE(db.setRetentionDays(365));
  ASSERT_EQ(db.getRetentionDays(), 365);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_DiagnosticsLogs_FilterAndExport() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  std::time_t now = std::time(nullptr);

  AuditEntry e1(AuditEntry::ActionType::CREATE,
                AuditEntry::EntityType::SAMPLE, "DIA_S1", "userA", "one");
  e1.setTimestamp(now - 1000);
  ASSERT_TRUE(db.logAudit(e1));

  AuditEntry e2(AuditEntry::ActionType::UPDATE,
                AuditEntry::EntityType::RESULT, "DIA_R1", "userB", "two");
  e2.setTimestamp(now - 100);
  ASSERT_TRUE(db.logAudit(e2));

  AuditEntry e3(AuditEntry::ActionType::DELETE,
                AuditEntry::EntityType::USER, "DIA_U1", "userC", "three");
  e3.setTimestamp(now);
  ASSERT_TRUE(db.logAudit(e3));

  Database::DiagnosticsFilter filter;
  filter.component = AuditEntry::EntityType::RESULT;
  filter.fromTime = now - 200;
  filter.toTime = now;
  filter.limit = 50;

  auto entries = db.getDiagnosticsLogs(filter);
  ASSERT_EQ(entries.size(), 1U);
  ASSERT_EQ(entries.front()->getEntity(), AuditEntry::EntityType::RESULT);

  Database::DiagnosticsFilter orderingFilter;
  orderingFilter.fromTime = now - 2000;
  orderingFilter.toTime = now;
  orderingFilter.limit = 10;
  auto orderedEntries = db.getDiagnosticsLogs(orderingFilter);
  ASSERT_EQ(orderedEntries.size(), 3U);
  ASSERT_TRUE(orderedEntries[0]->getTimestamp() >= orderedEntries[1]->getTimestamp());
  ASSERT_TRUE(orderedEntries[1]->getTimestamp() >= orderedEntries[2]->getTimestamp());

  std::string exportPath = "test_diag_export.csv";
  int exported = 0;
  ASSERT_TRUE(db.exportDiagnosticsLogsToCsv(exportPath, orderingFilter, "admin",
                                            exported));
  ASSERT_EQ(exported, 3);

  std::ifstream input(exportPath);
  ASSERT_TRUE(input.is_open());

  std::string header;
  std::getline(input, header);
  ASSERT_EQ(header, "id,action,entity,entity_id,user,timestamp,details");

  std::string row;
  std::getline(input, row);
  ASSERT_NE(row.find("DIA_U1"), std::string::npos);
  std::string row2;
  std::getline(input, row2);
  ASSERT_NE(row2.find("DIA_R1"), std::string::npos);

  input.close();
  std::remove(exportPath.c_str());
  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_AuditRetentionPurgesAndLogs() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  ASSERT_TRUE(db.setRetentionDays(180));

  const std::time_t now = std::time(nullptr);
  const std::time_t oldTs =
      now - static_cast<std::time_t>(200 * 24 * 60 * 60);
  const std::time_t recentTs =
      now - static_cast<std::time_t>(10 * 24 * 60 * 60);

  AuditEntry old1(AuditEntry::ActionType::CREATE,
                  AuditEntry::EntityType::SAMPLE, "RET_OLD_1", "tester",
                  "old");
  old1.setTimestamp(oldTs);
  ASSERT_TRUE(db.logAudit(old1));

  AuditEntry old2(AuditEntry::ActionType::UPDATE,
                  AuditEntry::EntityType::ORDER, "RET_OLD_2", "tester",
                  "old");
  old2.setTimestamp(oldTs);
  ASSERT_TRUE(db.logAudit(old2));

  AuditEntry recent(AuditEntry::ActionType::DELETE,
                    AuditEntry::EntityType::RESULT, "RET_NEW_1", "tester",
                    "recent");
  recent.setTimestamp(recentTs);
  ASSERT_TRUE(db.logAudit(recent));

  int purged = 0;
  ASSERT_TRUE(db.applyAuditRetention("admin", purged));
  ASSERT_EQ(purged, 2);

  auto entries = db.getAuditLog(50);
  const AuditEntry *retentionEntry =
      findAuditEntry(entries, AuditEntry::ActionType::DELETE,
                     AuditEntry::EntityType::SYSTEM, "audit_log", "admin");
  ASSERT_NOT_NULL(retentionEntry);

  const AuditEntry *recentEntry =
      findAuditEntry(entries, AuditEntry::ActionType::DELETE,
                     AuditEntry::EntityType::RESULT, "RET_NEW_1", "tester");
  ASSERT_NOT_NULL(recentEntry);

  const AuditEntry *oldEntry =
      findAuditEntry(entries, AuditEntry::ActionType::CREATE,
                     AuditEntry::EntityType::SAMPLE, "RET_OLD_1", "tester");
  ASSERT_TRUE(oldEntry == nullptr);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_AuditExportAfterRetention() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }
  ASSERT_TRUE(db.setRetentionDays(180));

  const std::time_t now = std::time(nullptr);
  const std::time_t oldTs =
      now - static_cast<std::time_t>(200 * 24 * 60 * 60);
  const std::time_t recentTs =
      now - static_cast<std::time_t>(5 * 24 * 60 * 60);

  AuditEntry old1(AuditEntry::ActionType::CREATE,
                  AuditEntry::EntityType::SAMPLE, "RET_EXP_OLD_1", "tester",
                  "old");
  old1.setTimestamp(oldTs);
  ASSERT_TRUE(db.logAudit(old1));

  AuditEntry recent(AuditEntry::ActionType::UPDATE,
                    AuditEntry::EntityType::ORDER, "RET_EXP_NEW_1", "tester",
                    "recent");
  recent.setTimestamp(recentTs);
  ASSERT_TRUE(db.logAudit(recent));

  int purged = 0;
  ASSERT_TRUE(db.applyAuditRetention("admin", purged));
  ASSERT_EQ(purged, 1);

  Database::AuditLogFilter filter;
  filter.limit = 100;
  int exported = 0;
  const std::string exportPath = "test_audit_after_retention.csv";
  ASSERT_TRUE(db.exportAuditLogToCsv(exportPath, filter, "admin", exported));
  ASSERT_TRUE(exported >= 2);

  std::ifstream input(exportPath);
  ASSERT_TRUE(input.is_open());
  std::string content((std::istreambuf_iterator<char>(input)),
                      std::istreambuf_iterator<char>());
  input.close();

  ASSERT_EQ(content.find("RET_EXP_OLD_1"), std::string::npos);
  ASSERT_NE(content.find("RET_EXP_NEW_1"), std::string::npos);
  ASSERT_NE(content.find("audit_log"), std::string::npos);

  std::remove(exportPath.c_str());
  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_AuthenticateUserRejectsInactive() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  User user("inactive1", User::hashPassword("secret"),
            User::Role::OPERATOR);
  user.setActive(false);
  ASSERT_TRUE(db.createUser(user));

  auto auth = db.authenticateUser("inactive1", "secret");
  ASSERT_TRUE(auth == nullptr);
  ASSERT_FALSE(db.getLastError().empty());

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_AuthConfigLdapEnabled() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  ASSERT_TRUE(db.setLdapEnabled(true));
  ASSERT_TRUE(db.isLdapEnabled());

  ASSERT_TRUE(db.setLdapEnabled(false));
  ASSERT_FALSE(db.isLdapEnabled());

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_LdapAuthenticationPath() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  ASSERT_TRUE(db.setLdapEnabled(true));

  const std::string username = "ldap_user";
  const std::string password = "secret";
  ASSERT_TRUE(db.upsertLdapUser(username, User::hashPassword(password), true,
                                false, ""));

  auto user = db.authenticateUser(username, password);
  ASSERT_NOT_NULL(user);
  ASSERT_EQ(user->getUsername(), username);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_LdapAuthenticationRejectsInactiveLocal() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  ASSERT_TRUE(db.setLdapEnabled(true));

  const std::string username = "ldap_inactive_local";
  const std::string password = "secret";
  ASSERT_TRUE(db.upsertLdapUser(username, User::hashPassword(password), true,
                                false, ""));

  User user(username, User::hashPassword(password), User::Role::OPERATOR);
  user.setActive(false);
  ASSERT_TRUE(db.createUser(user));

  auto auth = db.authenticateUser(username, password);
  ASSERT_TRUE(auth == nullptr);
  ASSERT_FALSE(db.getLastError().empty());

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_LdapAuthenticationRejectsWrongPassword() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  ASSERT_TRUE(db.setLdapEnabled(true));

  const std::string username = "ldap_bad_pw";
  const std::string password = "secret";
  ASSERT_TRUE(db.upsertLdapUser(username, User::hashPassword(password), true,
                                false, ""));

  auto auth = db.authenticateUser(username, "wrong");
  ASSERT_TRUE(auth == nullptr);
  ASSERT_FALSE(db.getLastError().empty());

  auto entries =
      db.getAuditLogByEntity(AuditEntry::EntityType::USER, username);
  const AuditEntry *entry =
      findAuditEntry(entries, AuditEntry::ActionType::LOGIN_FAILED,
                     AuditEntry::EntityType::USER, username, username);
  ASSERT_NOT_NULL(entry);
  ASSERT_NE(entry->getDetails().find("LDAP"), std::string::npos);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_MfaRequiredFlowLocalUser() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  const std::string username = "mfa_local";
  const std::string password = "secret";
  // Use a valid RFC 4648 Base32 secret (32 chars = 20 decoded bytes)
  const std::string secret = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PX";

  User user(username, User::hashPassword(password), User::Role::OPERATOR);
  ASSERT_TRUE(db.createUser(user));

  ASSERT_TRUE(db.setUserMfaRequirement(username, true, secret));

  auto missing = db.authenticateUser(username, password);
  ASSERT_TRUE(missing == nullptr);
  ASSERT_NE(db.getLastError().find("MFA"), std::string::npos);

  const int code = computeMfaCode(secret, std::time(nullptr));
  auto ok = db.authenticateUser(username, password, std::to_string(code));
  ASSERT_NOT_NULL(ok);
  ASSERT_EQ(ok->getUsername(), username);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_DeleteUserDeactivates() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  // Need a second admin so the first can be deactivated (last-admin guard)
  User admin2("admin_keeper", User::hashPassword("secret2"), User::Role::ADMIN);
  ASSERT_TRUE(db.createUser(admin2));

  User user("deactivate_user", User::hashPassword("secret"),
            User::Role::ADMIN);
  ASSERT_TRUE(db.createUser(user));

  auto stored = db.getUserByUsername("deactivate_user");
  ASSERT_NOT_NULL(stored);
  ASSERT_TRUE(stored->isActive());

  ASSERT_TRUE(db.deleteUser(stored->getId(), "admin"));

  auto updated = db.getUser(stored->getId());
  ASSERT_NOT_NULL(updated);
  ASSERT_FALSE(updated->isActive());

  auto entries =
      db.getAuditLogByEntity(AuditEntry::EntityType::USER, "deactivate_user");
  const AuditEntry *entry =
      findAuditEntry(entries, AuditEntry::ActionType::DELETE,
                     AuditEntry::EntityType::USER, "deactivate_user", "admin");
  ASSERT_NOT_NULL(entry);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_AuthAuditLogging() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  const std::string username = "audit_auth";
  const std::string password = "secret";

  User user(username, User::hashPassword(password), User::Role::ADMIN);
  ASSERT_TRUE(db.createUser(user));

  auto fail = db.authenticateUser(username, "wrong");
  ASSERT_TRUE(fail == nullptr);

  auto success = db.authenticateUser(username, password);
  ASSERT_NOT_NULL(success);

  auto entries =
      db.getAuditLogByEntity(AuditEntry::EntityType::USER, username);
  ASSERT_FALSE(entries.empty());

  bool foundLogin = false;
  for (const auto &entry : entries) {
    if (entry && entry->getAction() == AuditEntry::ActionType::LOGIN) {
      foundLogin = true;
      ASSERT_NE(entry->getDetails().find("Methode"), std::string::npos);
      break;
    }
  }
  ASSERT_TRUE(foundLogin);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_SessionStartAndEnd() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  const std::string username = "session_user";
  const std::string password = "secret";

  User user(username, User::hashPassword(password), User::Role::OPERATOR);
  ASSERT_TRUE(db.createUser(user));

  auto auth = db.authenticateUser(username, password);
  ASSERT_NOT_NULL(auth);

  const int userId = auth->getId();
  ASSERT_TRUE(db.hasActiveSession(userId));
  ASSERT_EQ(db.getActiveSessionCount(userId), 1);
  ASSERT_EQ(db.getSessionCount(userId), 1);
  auto sessionId = db.getActiveSessionId(userId);
  ASSERT_TRUE(sessionId.has_value());

  auto sessionInfo = db.getSessionById(sessionId.value());
  ASSERT_TRUE(sessionInfo.has_value());
  ASSERT_EQ(sessionInfo->userId, userId);
  ASSERT_EQ(sessionInfo->method, "Lokal");
  ASSERT_TRUE(sessionInfo->logoutTs == std::nullopt);

  ASSERT_TRUE(db.endSession(userId, username, "logout"));
  ASSERT_EQ(db.getActiveSessionCount(userId), 0);
  ASSERT_EQ(db.getSessionCount(userId), 1);

  auto latest = db.getLatestSessionForUser(userId);
  ASSERT_TRUE(latest.has_value());
  ASSERT_TRUE(latest->logoutTs.has_value());

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_MfaRequiredLogsAuditOnMissingCode() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  const std::string username = "mfa_missing";
  const std::string password = "secret";
  // Valid Base32 secret so the code path reaches the "MFA required" check
  const std::string secret = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PX";

  User user(username, User::hashPassword(password), User::Role::OPERATOR);
  ASSERT_TRUE(db.createUser(user));
  ASSERT_TRUE(db.setUserMfaRequirement(username, true, secret));

  auto missing = db.authenticateUser(username, password);
  ASSERT_TRUE(missing == nullptr);
  ASSERT_NE(db.getLastError().find("MFA"), std::string::npos);

  auto entries =
      db.getAuditLogByEntity(AuditEntry::EntityType::USER, username);
  const AuditEntry *entry =
      findAuditEntry(entries, AuditEntry::ActionType::LOGIN_FAILED,
                     AuditEntry::EntityType::USER, username, username);
  ASSERT_NOT_NULL(entry);
  ASSERT_NE(entry->getDetails().find("MFA erforderlich"), std::string::npos);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_NoSessionOnFailedAuth() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  const std::string username = "session_fail";
  const std::string password = "secret";

  User user(username, User::hashPassword(password), User::Role::OPERATOR);
  ASSERT_TRUE(db.createUser(user));

  auto fail = db.authenticateUser(username, "wrong");
  ASSERT_TRUE(fail == nullptr);

  auto stored = db.getUserByUsername(username);
  ASSERT_NOT_NULL(stored);
  const int userId = stored->getId();
  ASSERT_EQ(db.getSessionCount(userId), 0);
  ASSERT_EQ(db.getActiveSessionCount(userId), 0);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_ReloginClosesPreviousSession() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  const std::string username = "session_relogin";
  const std::string password = "secret";

  User user(username, User::hashPassword(password), User::Role::OPERATOR);
  ASSERT_TRUE(db.createUser(user));

  auto first = db.authenticateUser(username, password);
  ASSERT_NOT_NULL(first);
  const int userId = first->getId();

  auto second = db.authenticateUser(username, password);
  ASSERT_NOT_NULL(second);

  ASSERT_EQ(db.getSessionCount(userId), 2);
  ASSERT_EQ(db.getActiveSessionCount(userId), 1);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_SessionLogoutAudit() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  const std::string username = "session_audit";
  const std::string password = "secret";

  User user(username, User::hashPassword(password), User::Role::ADMIN);
  ASSERT_TRUE(db.createUser(user));

  auto auth = db.authenticateUser(username, password);
  ASSERT_NOT_NULL(auth);
  const int userId = auth->getId();

  ASSERT_TRUE(db.endSession(userId, username, "logout"));

  auto entries =
      db.getAuditLogByEntity(AuditEntry::EntityType::USER, username);
  ASSERT_FALSE(entries.empty());

  bool foundLogout = false;
  for (const auto &entry : entries) {
    if (entry->getAction() == AuditEntry::ActionType::LOGOUT) {
      foundLogout = true;
      break;
    }
  }
  ASSERT_TRUE(foundLogout);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_ExportValidatedResults_CsvOutput() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  Sample sample("RES_EXP", "P305");
  ASSERT_TRUE(db.createSample(sample));

  Order order("ORD_RES_EXP", "RES_EXP", "PCR");
  ASSERT_TRUE(db.createOrder(order));

  auto storedOrder = db.getOrderByOrderId("ORD_RES_EXP");
  ASSERT_NOT_NULL(storedOrder);
  int orderDbId = storedOrder->getId();

  TestResult validated("RES_EXP_1", orderDbId, "PCR");
  validated.setTestDefinitionId(1);
  validated.setValue("1.1");
  validated.setUnit("mg/L");
  validated.setReferenceLow(1.0);
  validated.setReferenceHigh(2.0);
  validated.setMeasuredDate(1700000000);
  validated.setMeasuredBy("tester");
  validated.setComment("ok");
  validated.setStatus(TestResult::Status::FINAL);
  validated.setFlag(validated.evaluateFlag());
  ASSERT_TRUE(db.createTestResult(validated));

  TestResult pending("RES_EXP_2", orderDbId, "PCR");
  pending.setTestDefinitionId(1);
  pending.setValue("3.3");
  pending.setUnit("mg/L");
  pending.setReferenceLow(1.0);
  pending.setReferenceHigh(2.0);
  pending.setMeasuredDate(1700000001);
  pending.setMeasuredBy("tester");
  pending.setComment("skip");
  pending.setStatus(TestResult::Status::ENTERED);
  pending.setFlag(pending.evaluateFlag());
  ASSERT_TRUE(db.createTestResult(pending));

  std::string exportPath = "test_export_results.csv";
  ASSERT_TRUE(db.exportValidatedResultsToCsv(exportPath, "tester",
                                             std::nullopt));

  std::ifstream input(exportPath);
  ASSERT_TRUE(input.is_open());

  std::string header;
  std::getline(input, header);
  ASSERT_EQ(header,
            "result_id,order_id,test_parameter,value,unit,reference_low,"
            "reference_high,status,flag,measured_date,measured_by,comment");

  std::string row;
  std::getline(input, row);
  ASSERT_FALSE(row.empty());
  ASSERT_NE(row.find("RES_EXP_1"), std::string::npos);
  ASSERT_EQ(row.find("RES_EXP_2"), std::string::npos);

  std::string extra;
  ASSERT_FALSE(std::getline(input, extra));

  input.close();
  std::remove(exportPath.c_str());

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_ExportValidatedResults_LogsAudit() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  Sample sample("RES_EXP_AUD", "P306");
  ASSERT_TRUE(db.createSample(sample));

  Order order("ORD_RES_EXP_AUD", "RES_EXP_AUD", "PCR");
  ASSERT_TRUE(db.createOrder(order));

  auto storedOrder = db.getOrderByOrderId("ORD_RES_EXP_AUD");
  ASSERT_NOT_NULL(storedOrder);
  int orderDbId = storedOrder->getId();

  TestResult r1("RES_EXP_AUD_1", orderDbId, "PCR");
  r1.setTestDefinitionId(1);
  r1.setValue("1.1");
  r1.setUnit("mg/L");
  r1.setReferenceLow(1.0);
  r1.setReferenceHigh(2.0);
  r1.setMeasuredDate(1700000000);
  r1.setMeasuredBy("tester");
  r1.setComment("ok");
  r1.setStatus(TestResult::Status::FINAL);
  r1.setFlag(r1.evaluateFlag());
  ASSERT_TRUE(db.createTestResult(r1));

  TestResult r2("RES_EXP_AUD_2", orderDbId, "PCR");
  r2.setTestDefinitionId(1);
  r2.setValue("1.2");
  r2.setUnit("mg/L");
  r2.setReferenceLow(1.0);
  r2.setReferenceHigh(2.0);
  r2.setMeasuredDate(1700000001);
  r2.setMeasuredBy("tester");
  r2.setComment("ok");
  r2.setStatus(TestResult::Status::FINAL);
  r2.setFlag(r2.evaluateFlag());
  ASSERT_TRUE(db.createTestResult(r2));

  std::string exportPath = "test_export_audit.csv";
  ASSERT_TRUE(db.exportValidatedResultsToCsv(exportPath, "tester",
                                             std::nullopt));

  auto entries1 =
      db.getAuditLogByEntity(AuditEntry::EntityType::RESULT, "RES_EXP_AUD_1");
  ASSERT_FALSE(entries1.empty());
  const AuditEntry *entry1 =
      findAuditEntry(entries1, AuditEntry::ActionType::EXPORT,
                     AuditEntry::EntityType::RESULT, "RES_EXP_AUD_1");
  ASSERT_NOT_NULL(entry1);
  ASSERT_EQ(entry1->getDetails(),
            "Export: test_export_audit.csv; Anzahl: 2");

  auto entries2 =
      db.getAuditLogByEntity(AuditEntry::EntityType::RESULT, "RES_EXP_AUD_2");
  ASSERT_FALSE(entries2.empty());
  const AuditEntry *entry2 =
      findAuditEntry(entries2, AuditEntry::ActionType::EXPORT,
                     AuditEntry::EntityType::RESULT, "RES_EXP_AUD_2");
  ASSERT_NOT_NULL(entry2);
  ASSERT_EQ(entry2->getDetails(),
            "Export: test_export_audit.csv; Anzahl: 2");

  std::remove(exportPath.c_str());

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_UpdateResultWithAudit_StoresUpdatedFields() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  Sample sample("RES_EDIT", "P303");
  ASSERT_TRUE(db.createSample(sample));

  Order order("ORD_RES_EDIT", "RES_EDIT", "PCR");
  ASSERT_TRUE(db.createOrder(order));

  auto storedOrder = db.getOrderByOrderId("ORD_RES_EDIT");
  ASSERT_NOT_NULL(storedOrder);
  int orderDbId = storedOrder->getId();

  TestResult result("RES_EDIT_1", orderDbId, "PCR");
  result.setTestDefinitionId(1);
  result.setValue("1.0");
  result.setUnit("mg/L");
  result.setComment("initial");
  result.setFlag(result.evaluateFlag());
  ASSERT_TRUE(db.createTestResult(result));

  auto storedResult = db.getTestResultByResultId("RES_EDIT_1");
  ASSERT_NOT_NULL(storedResult);

  storedResult->setValue("2.0");
  storedResult->setUnit("g/L");
  storedResult->setComment("updated");
  storedResult->setFlag(storedResult->evaluateFlag());

  ASSERT_TRUE(db.updateTestResultWithAudit(*storedResult, "tester"));

  auto updated = db.getTestResultByResultId("RES_EDIT_1");
  ASSERT_NOT_NULL(updated);
  ASSERT_EQ(updated->getValue(), "2.0");
  ASSERT_EQ(updated->getUnit(), "g/L");
  ASSERT_EQ(updated->getComment(), "updated");

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_UpdateResultWithAudit_LogsChanges() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  Sample sample("RES_EDIT_AUDIT", "P304");
  ASSERT_TRUE(db.createSample(sample));

  Order order("ORD_RES_EDIT_AUDIT", "RES_EDIT_AUDIT", "PCR");
  ASSERT_TRUE(db.createOrder(order));

  auto storedOrder = db.getOrderByOrderId("ORD_RES_EDIT_AUDIT");
  ASSERT_NOT_NULL(storedOrder);
  int orderDbId = storedOrder->getId();

  TestResult result("RES_EDIT_AUDIT_1", orderDbId, "PCR");
  result.setTestDefinitionId(1);
  result.setValue("1.0");
  result.setUnit("mg/L");
  result.setComment("initial");
  result.setFlag(result.evaluateFlag());
  ASSERT_TRUE(db.createTestResult(result));

  auto storedResult = db.getTestResultByResultId("RES_EDIT_AUDIT_1");
  ASSERT_NOT_NULL(storedResult);

  storedResult->setValue("2.0");
  storedResult->setUnit("g/L");
  storedResult->setComment("updated");
  storedResult->setFlag(storedResult->evaluateFlag());

  ASSERT_TRUE(db.updateTestResultWithAudit(*storedResult, "tester"));

  auto entries =
      db.getAuditLogByEntity(AuditEntry::EntityType::RESULT, "RES_EDIT_AUDIT_1");
  ASSERT_FALSE(db.hasError());
  ASSERT_FALSE(entries.empty());
  const AuditEntry *entry =
      findAuditEntry(entries, AuditEntry::ActionType::UPDATE,
                     AuditEntry::EntityType::RESULT, "RES_EDIT_AUDIT_1",
                     "tester");
  ASSERT_NOT_NULL(entry);
  ASSERT_NE(entry->getDetails().find("Wert: 1.0 -> 2.0"), std::string::npos);
  ASSERT_NE(entry->getDetails().find("Einheit: mg/L -> g/L"),
            std::string::npos);
  ASSERT_NE(entry->getDetails().find("Kommentar: initial -> updated"),
            std::string::npos);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_GetOrdersByFilter() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  Sample sampleA("SAMP_A", "P200");
  Sample sampleB("SAMP_B", "P201");
  ASSERT_TRUE(db.createSample(sampleA));
  ASSERT_TRUE(db.createSample(sampleB));

  Order o1("ORD_A1", "SAMP_A", "Blutbild");
  o1.setPriority(Order::Priority::NORMAL);
  ASSERT_TRUE(db.createOrder(o1));

  Order o2("ORD_A2", "SAMP_A", "Glucose");
  o2.setPriority(Order::Priority::URGENT);
  o2.setStatus(Order::Status::IN_PROGRESS);
  ASSERT_TRUE(db.createOrder(o2));

  Order o3("ORD_B1", "SAMP_B", "PCR");
  o3.setPriority(Order::Priority::EMERGENCY);
  ASSERT_TRUE(db.createOrder(o3));

  Database::OrderFilter statusFilter;
  statusFilter.status = Order::statusToString(Order::Status::IN_PROGRESS);
  auto byStatus = db.getOrdersByFilter(statusFilter);
  ASSERT_FALSE(db.hasError());
  ASSERT_EQ(byStatus.size(), static_cast<size_t>(1));
  ASSERT_EQ(byStatus[0]->getOrderId(), "ORD_A2");

  Database::OrderFilter sampleFilter;
  sampleFilter.sampleId = "SAMP_A";
  auto bySample = db.getOrdersByFilter(sampleFilter);
  ASSERT_FALSE(db.hasError());
  ASSERT_EQ(bySample.size(), static_cast<size_t>(2));

  Database::OrderFilter priorityFilter;
  priorityFilter.priority = Order::priorityToString(Order::Priority::EMERGENCY);
  auto byPriority = db.getOrdersByFilter(priorityFilter);
  ASSERT_FALSE(db.hasError());
  ASSERT_EQ(byPriority.size(), static_cast<size_t>(1));
  ASSERT_EQ(byPriority[0]->getOrderId(), "ORD_B1");

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_LogOrderStatusUpdate() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  Sample sample("ORD_SAMPLE", "P020");
  ASSERT_TRUE(db.createSample(sample));

  Order order("ORD_UPD_1", "ORD_SAMPLE", "Blutbild");
  ASSERT_TRUE(db.createOrder(order));

  auto stored = db.getOrderByOrderId("ORD_UPD_1");
  ASSERT_NOT_NULL(stored);
  stored->setStatus(Order::Status::IN_PROGRESS);
  ASSERT_TRUE(db.updateOrder(*stored, "tester"));

  auto entries =
      db.getAuditLogByEntity(AuditEntry::EntityType::ORDER, "ORD_UPD_1");
  ASSERT_FALSE(db.hasError());
  ASSERT_FALSE(entries.empty());
  const AuditEntry *entry =
      findAuditEntry(entries, AuditEntry::ActionType::UPDATE,
                     AuditEntry::EntityType::ORDER, "ORD_UPD_1", "tester");
  ASSERT_NOT_NULL(entry);
  ASSERT_NE(entry->getDetails().find("Status"), std::string::npos);
  ASSERT_NE(entry->getDetails().find("->"), std::string::npos);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_CancelOrderLogsAudit() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  Sample sample("CANCEL_SAMPLE", "P030");
  ASSERT_TRUE(db.createSample(sample));

  Order order("ORD_CANCEL", "CANCEL_SAMPLE", "PCR");
  ASSERT_TRUE(db.createOrder(order));

  auto stored = db.getOrderByOrderId("ORD_CANCEL");
  ASSERT_NOT_NULL(stored);
  stored->setCompletedDate(std::time(nullptr));
  stored->setStatus(Order::Status::CANCELLED);
  ASSERT_TRUE(db.updateOrder(*stored, "tester"));

  auto updated = db.getOrderByOrderId("ORD_CANCEL");
  ASSERT_NOT_NULL(updated);
  ASSERT_EQ(updated->getStatus(), Order::Status::CANCELLED);

  auto entries =
      db.getAuditLogByEntity(AuditEntry::EntityType::ORDER, "ORD_CANCEL");
  ASSERT_FALSE(db.hasError());
  ASSERT_FALSE(entries.empty());
  const AuditEntry *entry =
      findAuditEntry(entries, AuditEntry::ActionType::UPDATE,
                     AuditEntry::EntityType::ORDER, "ORD_CANCEL", "tester");
  ASSERT_NOT_NULL(entry);
  ASSERT_NE(entry->getDetails().find("Status"), std::string::npos);
  ASSERT_NE(entry->getDetails().find("->"), std::string::npos);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_ExportSamples_CsvOutput() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  Sample sample("S_EXP", "P_EXP");
  sample.setPatientName("Patient X");
  sample.setDescription("Desc");
  sample.setStatus(Sample::Status::REGISTERED);
  ASSERT_TRUE(db.createSample(sample));

  std::string exportPath = "test_export_samples.csv";
  ASSERT_TRUE(db.exportSamplesToCsv(exportPath));

  std::ifstream input(exportPath);
  ASSERT_TRUE(input.is_open());

  std::string header;
  std::getline(input, header);
  ASSERT_EQ(header,
            "sample_id,patient_id,patient_name,description,status");

  std::string row;
  std::getline(input, row);
  ASSERT_NE(row.find("S_EXP"), std::string::npos);
  ASSERT_NE(row.find("P_EXP"), std::string::npos);

  std::string extra;
  ASSERT_FALSE(std::getline(input, extra));

  input.close();
  std::remove(exportPath.c_str());

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_UpdateUser_HappyPath() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  User user("update_user", User::hashPassword("secret"), User::Role::OPERATOR);
  ASSERT_TRUE(db.createUser(user));

  auto stored = db.getUserByUsername("update_user");
  ASSERT_NOT_NULL(stored);
  stored->setFullName("Jane Doe");
  stored->setEmail("jane@example.com");
  ASSERT_TRUE(db.updateUser(*stored, "admin"));

  auto updated = db.getUserByUsername("update_user");
  ASSERT_NOT_NULL(updated);
  ASSERT_EQ(updated->getFullName(), std::string("Jane Doe"));
  ASSERT_EQ(updated->getEmail(), std::string("jane@example.com"));

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_UpdateUser_LastAdminProtected() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  auto admin = db.getUserByUsername("admin");
  ASSERT_NOT_NULL(admin);
  admin->setRole(User::Role::OPERATOR);
  ASSERT_FALSE(db.updateUser(*admin, "admin"));
  ASSERT_FALSE(db.getLastError().empty());

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_UpdateUser_TwoAdmins_DemotionAllowed() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  User admin2("admin2", User::hashPassword("secret"), User::Role::ADMIN);
  ASSERT_TRUE(db.createUser(admin2));

  auto stored = db.getUserByUsername("admin2");
  ASSERT_NOT_NULL(stored);
  stored->setRole(User::Role::OPERATOR);
  ASSERT_TRUE(db.updateUser(*stored, "admin"));

  auto updated = db.getUserByUsername("admin2");
  ASSERT_NOT_NULL(updated);
  ASSERT_EQ(updated->getRole(), User::Role::OPERATOR);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_UpdateUser_DeactivateLastAdmin_Protected() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  // Only one admin — deactivating them should fail
  auto admin = db.getUserByUsername("admin");
  ASSERT_NOT_NULL(admin);
  admin->setActive(false);
  ASSERT_FALSE(db.updateUser(*admin, "admin"));
  ASSERT_FALSE(db.getLastError().empty());

  // Verify admin is still active
  auto still = db.getUserByUsername("admin");
  ASSERT_NOT_NULL(still);
  ASSERT_TRUE(still->isActive());

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_DeleteUser_LastAdminProtected() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  // Only one admin — deleting them should fail
  auto admin = db.getUserByUsername("admin");
  ASSERT_NOT_NULL(admin);
  ASSERT_FALSE(db.deleteUser(admin->getId(), "admin"));
  ASSERT_FALSE(db.getLastError().empty());

  // Verify admin is still active
  auto still = db.getUserByUsername("admin");
  ASSERT_NOT_NULL(still);
  ASSERT_TRUE(still->isActive());

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

// ============================================================================
// MFA Enrollment tests
// ============================================================================

bool test_database_GenerateMfaSecret_ReturnsBase32() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  const std::string secret = db.generateMfaSecret();

  // A 20-byte source encodes to 32 Base32 characters (no padding)
  ASSERT_FALSE(secret.empty());
  ASSERT_EQ(secret.size(), static_cast<size_t>(32));

  // Every character must be in the RFC 4648 Base32 alphabet
  static const std::string kAlphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  for (char c : secret) {
    ASSERT_NE(kAlphabet.find(c), std::string::npos);
  }

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_GetMfaEnrollmentUri_ContainsOtpauth() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  const std::string secret = "JBSWY3DPEHPK3PXP"; // well-known test vector
  const std::string uri = db.getMfaEnrollmentUri("alice", secret);

  ASSERT_NE(uri.find("otpauth://totp/"), std::string::npos);
  ASSERT_NE(uri.find("ISISLab:alice"),   std::string::npos);
  ASSERT_NE(uri.find(secret),            std::string::npos);
  ASSERT_NE(uri.find("issuer=ISISLab"),  std::string::npos);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_SetUserMfaSecret_PersistsAndDisables() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  // Create a test user
  const std::string username = "mfa_enroll_user";
  User user(username, User::hashPassword("pass1"), User::Role::OPERATOR);
  ASSERT_TRUE(db.createUser(user));

  auto stored = db.getUserByUsername(username);
  ASSERT_NOT_NULL(stored);
  const int uid = stored->getId();

  // Use a valid Base32 secret (160-bit / 20-byte source → 32 chars)
  const std::string b32secret = db.generateMfaSecret();
  ASSERT_FALSE(b32secret.empty());

  // setUserMfaSecret should succeed
  ASSERT_TRUE(db.setUserMfaSecret(uid, b32secret));

  // MFA should now be required for this user
  ASSERT_TRUE(db.isMfaRequiredForUser(username, "OPERATOR"));

  // disableUserMfa should clear it
  ASSERT_TRUE(db.disableUserMfa(uid));
  ASSERT_FALSE(db.isMfaRequiredForUser(username, "OPERATOR"));

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_VerifyMfaCodeForEnrollment_WorksWithBase32() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  const std::string b32secret = db.generateMfaSecret();
  ASSERT_FALSE(b32secret.empty());

  // Generate the correct TOTP code using the local computeMfaCode helper
  const int code = computeMfaCode(b32secret, std::time(nullptr));
  ASSERT_NE(code, -1);
  const std::string codeStr = std::to_string(code);

  // verifyMfaCodeForEnrollment must accept the valid code and return the step
  int64_t matchedStep = -1;
  ASSERT_TRUE(db.verifyMfaCodeForEnrollment(b32secret, codeStr, matchedStep));
  ASSERT_TRUE(matchedStep >= static_cast<int64_t>(0));

  // Wrong code must be rejected
  const std::string wrongCode = (code == 0) ? "999999" : "000000";
  int64_t badStep = -1;
  ASSERT_FALSE(db.verifyMfaCodeForEnrollment(b32secret, wrongCode, badStep));

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_AssignUserRole_LastAdminProtected() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  // Only one admin — reassigning to Operator should fail
  auto admin = db.getUserByUsername("admin");
  ASSERT_NOT_NULL(admin);
  ASSERT_FALSE(db.assignUserRole(admin->getId(), "Operator", "admin"));
  ASSERT_FALSE(db.getLastError().empty());

  // Verify role unchanged
  auto still = db.getUserByUsername("admin");
  ASSERT_NOT_NULL(still);
  ASSERT_EQ(still->getRole(), User::Role::ADMIN);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_CreateOrder_NonExistentSampleRejected() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  Order order("ORD_NOEX", "NONEXISTENT_SAMPLE", "Blutbild");
  ASSERT_FALSE(db.createOrder(order, "tester"));
  ASSERT_FALSE(db.getLastError().empty());

  auto stored = db.getOrderByOrderId("ORD_NOEX");
  ASSERT_NULL(stored);

  auto entries = db.getAuditLog();
  ASSERT_TRUE(entries.empty());

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_CreateUser_MustChangePasswordPersisted() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  User user("mcp_user", User::hashPassword("testpass"), User::Role::OPERATOR);
  user.setMustChangePassword(true);
  ASSERT_TRUE(db.createUser(user));

  auto stored = db.getUserByUsername("mcp_user");
  ASSERT_NOT_NULL(stored);
  ASSERT_TRUE(stored->mustChangePassword());

  User user2("nomcp_user", User::hashPassword("testpass2"), User::Role::VIEWER);
  user2.setMustChangePassword(false);
  ASSERT_TRUE(db.createUser(user2));

  auto stored2 = db.getUserByUsername("nomcp_user");
  ASSERT_NOT_NULL(stored2);
  ASSERT_FALSE(stored2->mustChangePassword());

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_ExpireStaleSessionsOlderThan_ExpiresAndAudits() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());
  { opensylab::core::TestDefinition testDef("PCR", "PCR", "PCR", "PCR", "Micro", "Micro"); db.createTestDefinition(testDef); }

  const std::string username = "expire_user";
  User user(username, User::hashPassword("secret"), User::Role::OPERATOR);
  ASSERT_TRUE(db.createUser(user));

  auto auth = db.authenticateUser(username, "secret");
  ASSERT_NOT_NULL(auth);
  const int userId = auth->getId();
  ASSERT_EQ(db.getActiveSessionCount(userId), 1);

  // Back-date login_ts so the session looks 2h old (threshold: 1h)
  {
    sqlite3 *rawDb = nullptr;
    ASSERT_EQ(sqlite3_open(dbPath.c_str(), &rawDb), SQLITE_OK);
    const char *updateSql =
        "UPDATE sessions SET login_ts = login_ts - 7200 WHERE logout_ts IS NULL;";
    sqlite3_stmt *rawStmt = nullptr;
    ASSERT_EQ(sqlite3_prepare_v2(rawDb, updateSql, -1, &rawStmt, nullptr),
              SQLITE_OK);
    sqlite3_step(rawStmt);
    sqlite3_finalize(rawStmt);
    sqlite3_close(rawDb);
  }

  const int expired = db.expireStaleSessionsOlderThan(3600);
  ASSERT_EQ(expired, 1);
  ASSERT_EQ(db.getActiveSessionCount(userId), 0);

  auto entries = db.getAuditLogByEntity(AuditEntry::EntityType::USER,
                                        std::to_string(userId));
  bool found = false;
  for (const auto &e : entries) {
    if (e && e->getAction() == AuditEntry::ActionType::UPDATE &&
        e->getUser() == "system" &&
        e->getDetails().find("expired") != std::string::npos) {
      found = true;
      break;
    }
  }
  ASSERT_TRUE(found);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_ReferralLabsCrud() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());

  // Migration 23 should have seeded referral labs
  auto labs = db.getReferralLabs(false);
  ASSERT_TRUE(labs.size() >= 3);

  // Add custom lab
  ReferralLab lab;
  lab.setCode("LAB-ACCRED-01");
  lab.setName("Acme Specialized Genetics");
  lab.setContactPerson("Dr. Aris Thorne");
  lab.setPhone("+1-555-0199");
  lab.setEmail("thorne@acmegenetics.org");
  lab.setAddress("42 Gene Park, Cambridge, MA");
  lab.setAccreditationNumber("CAP-987123 / ISO 15189:2022");
  lab.setIsActive(true);

  int labId = 0;
  ASSERT_TRUE(db.addReferralLab(lab, labId));
  ASSERT_TRUE(labId > 0);

  auto retrieved = db.getReferralLab(labId);
  ASSERT_NOT_NULL(retrieved);
  ASSERT_EQ(retrieved->getCode(), std::string("LAB-ACCRED-01"));
  ASSERT_EQ(retrieved->getName(), std::string("Acme Specialized Genetics"));
  ASSERT_EQ(retrieved->getAccreditationNumber(), std::string("CAP-987123 / ISO 15189:2022"));

  // Update lab
  retrieved->setPhone("+1-555-9999");
  retrieved->setName("Acme Specialized Genetics LLC");
  ASSERT_TRUE(db.updateReferralLab(*retrieved));

  auto updated = db.getReferralLab(labId);
  ASSERT_NOT_NULL(updated);
  ASSERT_EQ(updated->getPhone(), std::string("+1-555-9999"));
  ASSERT_EQ(updated->getName(), std::string("Acme Specialized Genetics LLC"));

  // Delete lab
  ASSERT_TRUE(db.deleteReferralLab(labId));
  auto afterDel = db.getReferralLab(labId);
  ASSERT_NULL(afterDel);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_SampleReferralsLifecycle() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());

  // Create a sample
  Sample sample("SAMP-REF-001", "PAT-REF-99");
  sample.setPatientName("Eleanor Vance");
  ASSERT_TRUE(db.createSample(sample));

  // Get first referral lab
  auto labs = db.getReferralLabs(true);
  ASSERT_FALSE(labs.empty());
  int labId = labs[0].getId();

  // Create sample referral
  SampleReferral referral;
  referral.setSampleId("SAMP-REF-001");
  referral.setReferralLabId(labId);
  referral.setTestNames("Whole Exome Sequencing");
  referral.setTransportCondition("Dry Ice");
  referral.setCourierName("Medical Express Courier");
  referral.setTrackingNumber("TRK-882910");
  referral.setClinicalNotes("Suspected hereditary neuropathy");
  referral.setCreatedBy("admin");

  int refId = 0;
  ASSERT_TRUE(db.addSampleReferral(referral, refId));
  ASSERT_TRUE(refId > 0);

  // Retrieve and verify joins
  auto retrieved = db.getSampleReferral(refId);
  ASSERT_NOT_NULL(retrieved);
  ASSERT_EQ(retrieved->getSampleId(), std::string("SAMP-REF-001"));
  ASSERT_EQ(retrieved->getStatus(), std::string("PENDING_DISPATCH"));
  ASSERT_EQ(retrieved->getTransportCondition(), std::string("Dry Ice"));
  ASSERT_EQ(retrieved->getTrackingNumber(), std::string("TRK-882910"));
  ASSERT_EQ(retrieved->getPatientName(), std::string("Eleanor Vance"));

  // Status transition: DISPATCHED
  ASSERT_TRUE(db.updateSampleReferralStatus(refId, "DISPATCHED"));
  auto dispatched = db.getSampleReferral(refId);
  ASSERT_NOT_NULL(dispatched);
  ASSERT_EQ(dispatched->getStatus(), std::string("DISPATCHED"));
  ASSERT_TRUE(dispatched->getDispatchedAt() > 0);

  // Status transition: RESULTS_RECEIVED with external findings
  std::string jsonFindings = "{\"variant\":\"c.1029G>A (p.Trp343*)\",\"classification\":\"Pathogenic\"}";
  ASSERT_TRUE(db.updateSampleReferralStatus(refId, "RESULTS_RECEIVED", jsonFindings, "EXT-WES-4401"));
  auto resultsReceived = db.getSampleReferral(refId);
  ASSERT_NOT_NULL(resultsReceived);
  ASSERT_EQ(resultsReceived->getStatus(), std::string("RESULTS_RECEIVED"));
  ASSERT_EQ(resultsReceived->getExternalReferenceId(), std::string("EXT-WES-4401"));
  ASSERT_EQ(resultsReceived->getResultsData(), jsonFindings);
  ASSERT_TRUE(resultsReceived->getResultsReceivedAt() > 0);

  // Status transition: VERIFIED
  ASSERT_TRUE(db.updateSampleReferralStatus(refId, "VERIFIED"));
  auto verified = db.getSampleReferral(refId);
  ASSERT_NOT_NULL(verified);
  ASSERT_EQ(verified->getStatus(), std::string("VERIFIED"));

  // Filter query
  auto listVerified = db.getSampleReferrals("VERIFIED", "SAMP-REF-001");
  ASSERT_EQ(static_cast<int>(listVerified.size()), 1);
  ASSERT_EQ(listVerified[0].getId(), refId);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_PatientConsentLifecycle() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());

  // Create patient
  Patient patient;
  patient.setPatientId("PAT-CONSENT-01");
  patient.setNameEn("Alexander Wright");
  patient.setNameAr("الكسندر رايت");
  patient.setSex(Patient::Sex::MALE);
  patient.setDateOfBirth("1988-04-12");
  ASSERT_TRUE(db.createPatient(patient, "admin"));

  // 1. Grant General Testing Consent
  PatientConsent c1;
  c1.setPatientId("PAT-CONSENT-01");
  c1.setConsentType("GENERAL_TESTING");
  c1.setStatus("GRANTED");
  c1.setWitnessName("Nurse Claire");
  c1.setNotes("Routine outpatient blood panel consent");
  c1.setCreatedBy("admin");

  int id1 = 0;
  ASSERT_TRUE(db.createPatientConsent(c1, id1));
  ASSERT_TRUE(id1 > 0);

  // 2. Grant Genetic Testing Consent with expiry
  PatientConsent c2;
  c2.setPatientId("PAT-CONSENT-01");
  c2.setConsentType("GENETIC_TESTING");
  c2.setStatus("GRANTED");
  c2.setExpiresAt(1800000000);
  c2.setWitnessName("Dr. Marcus");
  c2.setNotes("Informed consent for hereditary cancer panel");
  c2.setCreatedBy("admin");

  int id2 = 0;
  ASSERT_TRUE(db.createPatientConsent(c2, id2));
  ASSERT_TRUE(id2 > 0);

  // 3. Retrieve individual consent and verify patient join
  auto retrieved1 = db.getPatientConsent(id1);
  ASSERT_NOT_NULL(retrieved1);
  ASSERT_EQ(retrieved1->getPatientId(), std::string("PAT-CONSENT-01"));
  ASSERT_EQ(retrieved1->getConsentType(), std::string("GENERAL_TESTING"));
  ASSERT_EQ(retrieved1->getStatus(), std::string("GRANTED"));
  ASSERT_EQ(retrieved1->getWitnessName(), std::string("Nurse Claire"));
  ASSERT_EQ(retrieved1->getPatientName(), std::string("Alexander Wright"));

  // 4. Retrieve list of consents for patient
  auto patientConsents = db.getPatientConsents("PAT-CONSENT-01");
  ASSERT_EQ(patientConsents.size(), 2u);

  // 5. Update status: Revoke genetic testing consent
  ASSERT_TRUE(db.updatePatientConsentStatus(id2, "REVOKED", "Patient withdrew consent prior to NGS run"));
  auto revoked = db.getPatientConsent(id2);
  ASSERT_NOT_NULL(revoked);
  ASSERT_EQ(revoked->getStatus(), std::string("REVOKED"));
  ASSERT_TRUE(revoked->getRevokedAt() > 0);
  ASSERT_EQ(revoked->getNotes(), std::string("Patient withdrew consent prior to NGS run"));

  // 6. Delete consent
  ASSERT_TRUE(db.deletePatientConsent(id1));
  ASSERT_NULL(db.getPatientConsent(id1));
  ASSERT_EQ(db.getPatientConsents("PAT-CONSENT-01").size(), 1u);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_InvoicesLifecycle() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());

  // Create Patient & Visit
  Patient patient;
  patient.setPatientId("PAT-INV-001");
  patient.setNameEn("Eleanor Vance");
  patient.setNameAr("إلينور فانس");
  patient.setSex(Patient::Sex::FEMALE);
  patient.setDateOfBirth("1992-07-21");
  ASSERT_TRUE(db.createPatient(patient, "admin"));

  auto patients = db.searchPatients("PAT-INV-001");
  ASSERT_FALSE(patients.empty());
  int patId = patients[0]->getId();

  Visit visit;
  visit.setVisitId("VIS-INV-001");
  visit.setPatientId(patId);
  visit.setVisitDate(std::time(nullptr));
  visit.setPhysician("Dr. Sarah Jenkins");
  ASSERT_TRUE(db.createVisit(visit, "admin"));

  auto visits = db.getVisitsByPatient(patId);
  ASSERT_FALSE(visits.empty());
  int visId = visits[0]->getId();

  // 1. Create Invoice with subtotal and discount (Percentage 10%)
  Invoice inv;
  inv.setInvoiceNumber("INV-2026-0001");
  inv.setVisitId(visId);
  inv.setSubtotal(200.0);
  inv.setDiscountType(Invoice::DiscountType::PERCENTAGE);
  inv.setDiscountValue(10.0); // 10% discount -> net 180.0
  inv.calculateTotals();
  ASSERT_TRUE(db.createInvoice(inv, "admin"));

  // 2. Get Invoice by ID
  auto invs = db.getInvoicesByVisit(visId);
  ASSERT_EQ(invs.size(), 1u);
  int invId = invs[0]->getId();
  ASSERT_TRUE(invId > 0);

  auto retrieved = db.getInvoice(invId);
  ASSERT_NOT_NULL(retrieved);
  ASSERT_EQ(retrieved->getInvoiceNumber(), std::string("INV-2026-0001"));
  ASSERT_EQ(retrieved->getSubtotal(), 200.0);
  ASSERT_EQ(retrieved->getNetTotal(), 180.0);
  ASSERT_EQ(retrieved->getPaid(), 0.0);
  ASSERT_EQ(retrieved->getBalance(), 180.0);
  ASSERT_EQ(retrieved->getStatus(), Invoice::Status::UNPAID);
  ASSERT_EQ(retrieved->getPatientId(), std::string("PAT-INV-001"));
  ASSERT_EQ(retrieved->getPatientName(), std::string("Eleanor Vance"));

  // 3. Create Partial Payment (100.0 via CASH)
  Payment p1(invId, 100.0, Payment::Method::CASH);
  p1.setReference("REC-CASH-001");
  p1.setCreatedBy("admin");
  ASSERT_TRUE(db.createPayment(p1, "admin"));

  auto afterPayment1 = db.getInvoice(invId);
  ASSERT_NOT_NULL(afterPayment1);
  ASSERT_EQ(afterPayment1->getPaid(), 100.0);
  ASSERT_EQ(afterPayment1->getBalance(), 80.0);
  ASSERT_EQ(afterPayment1->getStatus(), Invoice::Status::PARTIALLY_PAID);

  // 4. Create Remaining Payment (80.0 via CREDIT_CARD)
  Payment p2(invId, 80.0, Payment::Method::CREDIT_CARD);
  p2.setReference("AUTH-VISA-9941");
  p2.setCreatedBy("admin");
  ASSERT_TRUE(db.createPayment(p2, "admin"));

  auto afterPayment2 = db.getInvoice(invId);
  ASSERT_NOT_NULL(afterPayment2);
  ASSERT_EQ(afterPayment2->getPaid(), 180.0);
  ASSERT_EQ(afterPayment2->getBalance(), 0.0);
  ASSERT_EQ(afterPayment2->getStatus(), Invoice::Status::PAID);

  // Verify payments count and details
  auto payments = db.getPaymentsByInvoice(invId);
  ASSERT_EQ(payments.size(), 2u);
  ASSERT_EQ(payments[0]->getAmount(), 100.0);
  ASSERT_EQ(payments[0]->getMethod(), Payment::Method::CASH);
  ASSERT_EQ(payments[1]->getAmount(), 80.0);
  ASSERT_EQ(payments[1]->getMethod(), Payment::Method::CREDIT_CARD);

  // 5. Test getInvoices listing and filtering
  auto paidList = db.getInvoices("PAID", "");
  ASSERT_EQ(paidList.size(), 1u);
  ASSERT_EQ(paidList[0]->getInvoiceNumber(), std::string("INV-2026-0001"));

  auto unpaidList = db.getInvoices("UNPAID", "");
  ASSERT_EQ(unpaidList.size(), 0u);

  auto searchList = db.getInvoices("", "Eleanor");
  ASSERT_EQ(searchList.size(), 1u);

  // 6. Verify audit entries were logged
  auto auditTrail = db.getAuditLog(50);
  bool foundInvoiceAudit = false;
  bool foundPaymentAudit = false;
  for (const auto &entry : auditTrail) {
    if (entry->getEntity() == AuditEntry::EntityType::INVOICE) foundInvoiceAudit = true;
    if (entry->getEntity() == AuditEntry::EntityType::PAYMENT) foundPaymentAudit = true;
  }
  ASSERT_TRUE(foundInvoiceAudit);
  ASSERT_TRUE(foundPaymentAudit);

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_PatientHistoryLongitudinal() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());

  // Create Patient
  Patient patient;
  patient.setPatientId("PAT-HIST-001");
  patient.setNameEn("Tariq Al-Mansoor");
  patient.setNameAr("طارق المنصور");
  patient.setSex(Patient::Sex::MALE);
  patient.setDateOfBirth("1985-04-12");
  patient.setPhone("+201012345678");
  ASSERT_TRUE(db.createPatient(patient, "admin"));

  auto patients = db.searchPatients("PAT-HIST-001");
  ASSERT_FALSE(patients.empty());
  int patPk = patients[0]->getId();
  ASSERT_TRUE(patPk > 0);

  // Create Sample
  Sample sample("S-HIST-001", "PAT-HIST-001");
  sample.setStatus(Sample::Status::RECEIVED);
  ASSERT_TRUE(db.createSample(sample));

  // Create Test Definition
  TestDefinition td("HB_TEST", "Hemoglobin", "g/dL", "13.0-17.0", "Hematology", "Manual");
  ASSERT_TRUE(db.createTestDefinition(td, "admin"));
  auto allDefs = db.getAllTestDefinitions();
  int tdId = 0;
  for (const auto& d : allDefs) {
    if (d->getTestCode() == "HB_TEST") tdId = d->getId();
  }
  ASSERT_TRUE(tdId > 0);

  // Create Order 1
  Order order1("ORD-HIST-001", "S-HIST-001", "Hemoglobin");
  order1.setPatientId(patPk);
  ASSERT_TRUE(db.createOrder(order1));
  auto o1 = db.getOrderByOrderId("ORD-HIST-001");
  ASSERT_NOT_NULL(o1);

  // Add Result 1 (Final/Released)
  TestResult r1("RES-HIST-001", o1->getId(), tdId);
  r1.setTestParameter("Hemoglobin");
  r1.setValue("12.5");
  r1.setUnit("g/dL");
  r1.setReferenceRange("13.0 - 17.0");
  r1.setReferenceLow(13.0);
  r1.setReferenceHigh(17.0);
  r1.setStatus(TestResult::Status::FINAL);
  r1.setFlag(TestResult::Flag::LOW);
  r1.setMeasuredDate(1760000000);
  r1.setReleasedDate(1760001000);
  r1.setResolvedReferenceText("13.0 - 17.0 g/dL");
  r1.setResolvedReferenceLabel("Adult Male");
  ASSERT_TRUE(db.createTestResult(r1));

  // Add Result 2 (Amended)
  TestResult r2("RES-HIST-002", o1->getId(), tdId);
  r2.setTestParameter("Hemoglobin");
  r2.setValue("13.8");
  r2.setUnit("g/dL");
  r2.setReferenceRange("13.0 - 17.0");
  r2.setStatus(TestResult::Status::AMENDED);
  r2.setFlag(TestResult::Flag::NORMAL);
  r2.setMeasuredDate(1760050000);
  r2.setReleasedDate(1760051000);
  r2.setResolvedReferenceText("13.0 - 17.0 g/dL");
  ASSERT_TRUE(db.createTestResult(r2));

  // Query patient history by patient string ID
  auto history = db.getPatientHistory("PAT-HIST-001");
  ASSERT_EQ(history.size(), 2u);
  ASSERT_EQ(history[0].getResultId(), std::string("RES-HIST-001"));
  ASSERT_EQ(history[0].getValue(), std::string("12.5"));
  ASSERT_EQ(history[0].getFlag(), TestResult::Flag::LOW);
  ASSERT_EQ(history[0].getResolvedReferenceText(), std::string("13.0 - 17.0 g/dL"));
  ASSERT_EQ(history[0].getResolvedReferenceLabel(), std::string("Adult Male"));

  ASSERT_EQ(history[1].getResultId(), std::string("RES-HIST-002"));
  ASSERT_EQ(history[1].getValue(), std::string("13.8"));
  ASSERT_EQ(history[1].getFlag(), TestResult::Flag::NORMAL);

  // Query by numeric patient PK
  auto historyByPk = db.getPatientHistory(std::to_string(patPk));
  ASSERT_EQ(historyByPk.size(), 2u);

  // Filter by testDefinitionId
  auto historyByTest = db.getPatientHistory("PAT-HIST-001", "", "", 0, tdId);
  ASSERT_EQ(historyByTest.size(), 2u);

  // Audit print log
  AuditEntry printAudit(AuditEntry::ActionType::EXPORT, AuditEntry::EntityType::REPORT, "PAT-HIST-001", "operator", "Exported longitudinal history report");
  ASSERT_TRUE(db.logAudit(printAudit));

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_database_UserAvatarLifecycle() {
  std::string dbPath = uniqueDbPath();
  Database db(dbPath);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());

  const std::string username = "avatar_user";
  const std::string initialAvatar = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAUA";
  User user(username, User::hashPassword("Secret123!"), User::Role::OPERATOR);
  user.setAvatar(initialAvatar);
  user.setFullName("Avatar Tester");
  ASSERT_TRUE(db.createUser(user, "admin"));

  auto fetched = db.getUserByUsername(username);
  ASSERT_NOT_NULL(fetched);
  ASSERT_EQ(fetched->getAvatar(), initialAvatar);
  ASSERT_EQ(fetched->getFullName(), std::string("Avatar Tester"));

  const int userId = fetched->getId();
  auto fetchedById = db.getUser(userId);
  ASSERT_NOT_NULL(fetchedById);
  ASSERT_EQ(fetchedById->getAvatar(), initialAvatar);

  const std::string updatedAvatar = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD";
  ASSERT_TRUE(db.updateUserAvatar(userId, updatedAvatar, username));

  auto afterUpdate = db.getUser(userId);
  ASSERT_NOT_NULL(afterUpdate);
  ASSERT_EQ(afterUpdate->getAvatar(), updatedAvatar);

  auto allUsers = db.getAllUsers();
  bool foundInAll = false;
  for (const auto &u : allUsers) {
    if (u->getUsername() == username) {
      foundInAll = true;
      ASSERT_EQ(u->getAvatar(), updatedAvatar);
      break;
    }
  }
  ASSERT_TRUE(foundInAll);

  ASSERT_TRUE(db.updateUserAvatar(userId, "", username));
  auto afterClear = db.getUser(userId);
  ASSERT_NOT_NULL(afterClear);
  ASSERT_TRUE(afterClear->getAvatar().empty());

  db.close();
  std::remove(dbPath.c_str());
  return true;
}

void registerDatabaseTests() {
  registerTest("Database::OpenAndClose", test_database_OpenAndClose);
  registerTest("Database::InitializeSchema", test_database_InitializeSchema);
  registerTest("Database::CreateSample", test_database_CreateSample);
  registerTest("Database::GetSampleByBarcode",
               test_database_GetSampleByBarcode);
  registerTest("Database::HealthStatus", test_database_HealthStatus);
  registerTest("Database::GetAllSamples", test_database_GetAllSamples);
  registerTest("Database::GetAllSamples_EmptyDatabase",
               test_database_GetAllSamples_EmptyDatabase);
  registerTest("Database::GetSamplesByFilter", test_database_GetSamplesByFilter);
  registerTest("Database::UpdateSample", test_database_UpdateSample);
  registerTest("Database::LogSampleStatusUpdate",
               test_database_LogSampleStatusUpdate);
  registerTest("Database::AuditLogsSampleCrud",
               test_database_AuditLogsSampleCrud);
  registerTest("Database::LogOrderStatusUpdate",
               test_database_LogOrderStatusUpdate);
  registerTest("Database::CancelOrderLogsAudit",
               test_database_CancelOrderLogsAudit);
  registerTest("Database::CreateOrder_RequestedDateStored",
               test_database_CreateOrder_RequestedDateStored);
  registerTest("Database::CreateOrder_MissingFieldsRejected",
               test_database_CreateOrder_MissingFieldsRejected);
  registerTest("Database::NoAuditOnFailedOrderCreate",
               test_database_NoAuditOnFailedOrderCreate);
  registerTest("Database::CreateTestResult_Valid",
               test_database_CreateTestResult_Valid);
  registerTest("Database::CreateTestResult_MissingFieldsRejected",
               test_database_CreateTestResult_MissingFieldsRejected);
  registerTest("Database::UpdateTestResult_RecalculatesFlag",
               test_database_UpdateTestResult_RecalculatesFlag);
  registerTest("Database::ValidateResultLogsAudit",
               test_database_ValidateResultLogsAudit);
  registerTest("Database::LogResultRetryImportAudit",
               test_database_LogResultRetryImportAudit);
  registerTest("Database::LogUserAction", test_database_LogUserAction);
  registerTest("Database::CreateRoleAndPermissions",
               test_database_CreateRoleAndPermissions);
  registerTest("Database::UpdateRolePermissions",
               test_database_UpdateRolePermissions);
  registerTest("Database::AssignUserRoleCustom",
               test_database_AssignUserRoleCustom);
  registerTest("Database::LogRoleAction", test_database_LogRoleAction);
  registerTest("Database::LogSupportAccess", test_database_LogSupportAccess);
  registerTest("Database::LogSupportAccessOrderResult",
               test_database_LogSupportAccessOrderResult);
  registerTest("Database::AuditFailureBlocksCreateSample",
               test_database_AuditFailureBlocksCreateSample);
  registerTest("Database::CreateSamplesBatch_DuplicateIds",
               test_database_CreateSamplesBatch_DuplicateIds);
  registerTest("Database::CreateResultsBatch_DuplicateIds",
               test_database_CreateResultsBatch_DuplicateIds);
  registerTest("Database::AuditLogFiltering",
               test_database_AuditLogFiltering);
  registerTest("Database::AuditLogFilterReset",
               test_database_AuditLogFilterReset);
  registerTest("Database::AuditLogExport_CsvOutput",
               test_database_AuditLogExport_CsvOutput);
  registerTest("Database::AuditLogExport_FilteredAndLogged",
               test_database_AuditLogExport_FilteredAndLogged);
  registerTest("Database::DiagnosticsLogs_FilterAndExport",
               test_database_DiagnosticsLogs_FilterAndExport);
  registerTest("Database::RetentionMinEnforced",
               test_database_RetentionMinEnforced);
  registerTest("Database::AuditRetentionPurgesAndLogs",
               test_database_AuditRetentionPurgesAndLogs);
  registerTest("Database::AuditExportAfterRetention",
               test_database_AuditExportAfterRetention);
  registerTest("Database::AuthenticateUserRejectsInactive",
               test_database_AuthenticateUserRejectsInactive);
  registerTest("Database::AuthConfigLdapEnabled",
               test_database_AuthConfigLdapEnabled);
  registerTest("Database::LdapAuthenticationPath",
               test_database_LdapAuthenticationPath);
  registerTest("Database::LdapAuthenticationRejectsWrongPassword",
               test_database_LdapAuthenticationRejectsWrongPassword);
  registerTest("Database::LdapAuthenticationRejectsInactiveLocal",
               test_database_LdapAuthenticationRejectsInactiveLocal);
  registerTest("Database::MfaRequiredFlowLocalUser",
               test_database_MfaRequiredFlowLocalUser);
  registerTest("Database::AuthAuditLogging", test_database_AuthAuditLogging);
  registerTest("Database::MfaRequiredLogsAuditOnMissingCode",
               test_database_MfaRequiredLogsAuditOnMissingCode);
  registerTest("Database::SessionStartAndEnd", test_database_SessionStartAndEnd);
  registerTest("Database::NoSessionOnFailedAuth",
               test_database_NoSessionOnFailedAuth);
  registerTest("Database::ReloginClosesPreviousSession",
               test_database_ReloginClosesPreviousSession);
  registerTest("Database::SessionLogoutAudit",
               test_database_SessionLogoutAudit);
  registerTest("Database::ExportValidatedResults_CsvOutput",
               test_database_ExportValidatedResults_CsvOutput);
  registerTest("Database::ExportValidatedResults_LogsAudit",
               test_database_ExportValidatedResults_LogsAudit);
  registerTest("Database::ExportSamples_CsvOutput",
               test_database_ExportSamples_CsvOutput);
  registerTest("Database::UpdateResultWithAudit_StoresUpdatedFields",
               test_database_UpdateResultWithAudit_StoresUpdatedFields);
  registerTest("Database::UpdateResultWithAudit_LogsChanges",
               test_database_UpdateResultWithAudit_LogsChanges);
  registerTest("Database::GetOrdersByFilter",
               test_database_GetOrdersByFilter);
  registerTest("Database::UpdateSample_NoChangesStillSuccess",
               test_database_UpdateSample_NoChangesStillSuccess);
  registerTest("Database::UpdateSample_NotFound",
               test_database_UpdateSample_NotFound);
  registerTest("Database::ArchiveSample", test_database_ArchiveSample);
  registerTest("Database::DeleteSample", test_database_DeleteSample);
  registerTest("Database::DeleteOrder_LogsAudit",
               test_database_DeleteOrder_LogsAudit);
  registerTest("Database::DeleteSample_NotFound",
               test_database_DeleteSample_NotFound);
  registerTest("Database::DeleteTestResult_LogsAudit",
               test_database_DeleteTestResult_LogsAudit);
  registerTest("Database::DeleteUserDeactivates",
               test_database_DeleteUserDeactivates);
  registerTest("Database::UpdateUser_HappyPath",
               test_database_UpdateUser_HappyPath);
  registerTest("Database::UpdateUser_LastAdminProtected",
               test_database_UpdateUser_LastAdminProtected);
  registerTest("Database::UpdateUser_TwoAdmins_DemotionAllowed",
               test_database_UpdateUser_TwoAdmins_DemotionAllowed);
  registerTest("Database::UpdateUser_DeactivateLastAdmin_Protected",
               test_database_UpdateUser_DeactivateLastAdmin_Protected);
  registerTest("Database::DeleteUser_LastAdminProtected",
               test_database_DeleteUser_LastAdminProtected);
  registerTest("Database::AssignUserRole_LastAdminProtected",
               test_database_AssignUserRole_LastAdminProtected);
  registerTest("Database::GenerateMfaSecret_ReturnsBase32",
               test_database_GenerateMfaSecret_ReturnsBase32);
  registerTest("Database::GetMfaEnrollmentUri_ContainsOtpauth",
               test_database_GetMfaEnrollmentUri_ContainsOtpauth);
  registerTest("Database::SetUserMfaSecret_PersistsAndDisables",
               test_database_SetUserMfaSecret_PersistsAndDisables);
  registerTest("Database::VerifyMfaCodeForEnrollment_WorksWithBase32",
               test_database_VerifyMfaCodeForEnrollment_WorksWithBase32);
  registerTest("Database::CreateOrder_NonExistentSampleRejected",
               test_database_CreateOrder_NonExistentSampleRejected);
  registerTest("Database::CreateUser_MustChangePasswordPersisted",
               test_database_CreateUser_MustChangePasswordPersisted);
  registerTest("Database::ExpireStaleSessionsOlderThan_ExpiresAndAudits",
               test_database_ExpireStaleSessionsOlderThan_ExpiresAndAudits);
  registerTest("Database::ReferralLabsCrud",
               test_database_ReferralLabsCrud);
  registerTest("Database::SampleReferralsLifecycle",
               test_database_SampleReferralsLifecycle);
  registerTest("Database::PatientConsentLifecycle",
               test_database_PatientConsentLifecycle);
  registerTest("Database::InvoicesLifecycle",
               test_database_InvoicesLifecycle);
  registerTest("Database::PatientHistoryLongitudinal",
               test_database_PatientHistoryLongitudinal);
  registerTest("Database::UserAvatarLifecycle",
               test_database_UserAvatarLifecycle);
}
