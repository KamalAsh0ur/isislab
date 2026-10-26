#include "db/Database.h"
#include "utils/Logger.h"
#include <nlohmann/json.hpp>
#include <algorithm>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <memory>
#include <sqlite3.h>
#ifdef _WIN32
#define localtime_r(timep, result) localtime_s(result, timep)
#endif

#include <sstream>
#include <vector>
#include <openssl/core_names.h>
#include <openssl/evp.h>
#include <openssl/rand.h>
#include <cstring>

namespace {

// 24-hour tolerance for registration_date validation (accommodates clock skew)
constexpr std::time_t kMaxFutureDateTolerance = 86400;

// Stellt sicher, dass vorbereitete Statements immer finalisiert werden.
using StatementPtr = std::unique_ptr<sqlite3_stmt, decltype(&sqlite3_finalize)>;

StatementPtr makeStatement(sqlite3_stmt *stmt) {
  return StatementPtr(stmt, sqlite3_finalize);
}

std::string columnText(sqlite3_stmt *stmt, int index) {
  const unsigned char *text = sqlite3_column_text(stmt, index);
  return text ? reinterpret_cast<const char *>(text) : "";
}

std::string maskPathForAudit(const std::string &path) {
  try {
    std::filesystem::path p(path);
    const std::string name = p.filename().string();
    return name.empty() ? std::string("<redacted>") : name;
  } catch (const std::exception &) {
    return "<redacted>";
  }
}

// RFC 4648 Base32 decode â€” standard authenticator apps encode TOTP secrets in Base32
static std::string base32Decode(const std::string& input) {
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

// RFC 4648 Base32 encode â€” used to generate otpauth:// enrollment URIs
static std::string base32Encode(const std::vector<uint8_t>& data) {
  static const char* kAlphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  std::string result;
  result.reserve((data.size() * 8 + 4) / 5);

  int buffer = 0;
  int bitsLeft = 0;
  for (uint8_t byte : data) {
    buffer = (buffer << 8) | byte;
    bitsLeft += 8;
    while (bitsLeft >= 5) {
      bitsLeft -= 5;
      result += kAlphabet[(buffer >> bitsLeft) & 0x1F];
    }
  }
  if (bitsLeft > 0) {
    result += kAlphabet[(buffer << (5 - bitsLeft)) & 0x1F];
  }
  return result;
}

// Generate SQLite LIKE pattern with Arabic normalization
std::string buildArabicLikePattern(const std::string &input) {
  std::string result;
  result.reserve(input.size());
  for (size_t i = 0; i < input.size(); ) {
    unsigned char c = static_cast<unsigned char>(input[i]);
    if ((c == 0xD8 || c == 0xD9) && (i + 1 < input.size())) {
      unsigned char c2 = static_cast<unsigned char>(input[i + 1]);
      // Alef variants: ا (D8 A7), أ (D8 A3), إ (D8 A5), آ (D8 A2)
      if (c == 0xD8 && (c2 == 0xA7 || c2 == 0xA3 || c2 == 0xA5 || c2 == 0xA2)) {
        result += "_";
        i += 2;
        continue;
      }
      // Teh marbuta ة (D8 A9) and Heh ه (D9 87)
      if ((c == 0xD8 && c2 == 0xA9) || (c == 0xD9 && c2 == 0x87)) {
        result += "_";
        i += 2;
        continue;
      }
      // Yaa ي (D9 8A) and Alef maksura ى (D9 89)
      if (c == 0xD9 && (c2 == 0x8A || c2 == 0x89)) {
        result += "_";
        i += 2;
        continue;
      }
    }
    result += input[i++];
  }
  return result;
}

// RFC 6238 TOTP (Time-Based One-Time Password) using HMAC-SHA1
// This is the INDUSTRY STANDARD for 2FA/MFA tokens (used by Google Authenticator, etc.)
int computeMfaCode(const std::string &secret, std::time_t now) {
  if (secret.empty()) {
    return -1;
  }

  // Secrets are stored Base32-encoded (RFC 4648) for compatibility with
  // standard authenticator apps (Google Authenticator, Authy, etc.).
  // Always decode from Base32 before HMAC computation.
  const std::string decodedSecret = base32Decode(secret);
  if (decodedSecret.empty()) {
    return -1;
  }

  // Step 1: Calculate time counter (T)
  // T = (current_time - T0) / X, where T0 = 0 (Unix epoch) and X = 30 seconds
  uint64_t timeStep = static_cast<uint64_t>(now) / 30;

  // Step 2: Convert time counter to 8-byte big-endian array
  unsigned char timeBytes[8];
  uint64_t timeStepCopy = timeStep; // Mutable copy for bit shifting
  for (int i = 7; i >= 0; i--) {
    timeBytes[i] = static_cast<unsigned char>(timeStepCopy & 0xFF);
    timeStepCopy >>= 8;
  }

  // Step 3: Compute HMAC-SHA1(decodedSecret, timeBytes)
  unsigned char hmac[20] = {};
  size_t hmacLen = 0;
  {
    EVP_MAC *mac = EVP_MAC_fetch(nullptr, "HMAC", nullptr);
    if (!mac) {
      return -1;
    }
    EVP_MAC_CTX *ctx = EVP_MAC_CTX_new(mac);
    EVP_MAC_free(mac);
    if (!ctx) {
      return -1;
    }
    OSSL_PARAM params[] = {
        OSSL_PARAM_construct_utf8_string(OSSL_MAC_PARAM_DIGEST,
                                         const_cast<char *>("SHA1"), 0),
        OSSL_PARAM_END};
    const bool ok =
        EVP_MAC_init(ctx,
                     reinterpret_cast<const unsigned char *>(decodedSecret.c_str()),
                     decodedSecret.length(), params) == 1 &&
        EVP_MAC_update(ctx, timeBytes, sizeof(timeBytes)) == 1 &&
        EVP_MAC_final(ctx, hmac, &hmacLen, sizeof(hmac)) == 1;
    EVP_MAC_CTX_free(ctx);
    if (!ok || hmacLen < 20) {
      return -1;
    }
  }

  // Step 4: Dynamic Truncation (RFC 6238 Section 5.3)
  // Offset = last nibble of HMAC
  int offset = hmac[19] & 0x0F;

  // Step 5: Extract 4 bytes starting at offset
  uint32_t truncatedHash =
    ((hmac[offset] & 0x7F) << 24) |  // Mask most significant bit
    ((hmac[offset + 1] & 0xFF) << 16) |
    ((hmac[offset + 2] & 0xFF) << 8) |
    (hmac[offset + 3] & 0xFF);

  // Step 6: Generate 6-digit code
  int code = static_cast<int>(truncatedHash % 1000000);

  return code;
}

// RFC 6238 TOTP verification with Â±1 time window tolerance (90 seconds total)
// This accounts for clock drift and network latency

std::string escapeCsvField(const std::string &value) {
  // Spreadsheet formula injection: prefix leading =, +, -, @ with a tab so
  // Excel/LibreOffice treat the cell as text rather than executing it as a formula.
  static constexpr const char kFormulaStarters[] = "=+-@";
  const bool formulaLead = !value.empty() &&
      std::strchr(kFormulaStarters, value[0]) != nullptr;

  if (!formulaLead && value.find_first_of(",\"\n\r") == std::string::npos) {
    return value;
  }

  // Build content: prepend tab before formula-starting characters.
  const std::string content = formulaLead ? ("\t" + value) : value;

  if (content.find_first_of(",\"\n\r") == std::string::npos) {
    return content;
  }

  std::string escaped;
  escaped.reserve(content.size() + 2);
  for (char ch : content) {
    if (ch == '"') {
      escaped.push_back('"');
    }
    escaped.push_back(ch);
  }
  return "\"" + escaped + "\"";
}

std::string normalizeActor(const std::string &user) {
  return user.empty() ? "system" : user;
}

struct StatsBindValue {
  enum class Type { Text, Int64 };
  Type type = Type::Text;
  std::string text;
  sqlite3_int64 number = 0;
};

struct StatsFilterSql {
  std::string whereClause;
  std::vector<StatsBindValue> bindings;
};

StatsFilterSql buildStatsFilter(const opensylab::db::Database::StatsFilter &filter,
                                const std::string &dateColumn) {
  StatsFilterSql result;
  std::vector<std::string> conditions;

  if (filter.status.has_value()) {
    conditions.emplace_back("status = ?");
    StatsBindValue binding;
    binding.type = StatsBindValue::Type::Text;
    binding.text = filter.status.value();
    result.bindings.push_back(std::move(binding));
  }
  if (filter.fromDate.has_value()) {
    conditions.emplace_back(dateColumn + " >= ?");
    StatsBindValue binding;
    binding.type = StatsBindValue::Type::Int64;
    binding.number =
        static_cast<sqlite3_int64>(filter.fromDate.value());
    result.bindings.push_back(std::move(binding));
  }
  if (filter.toDate.has_value()) {
    conditions.emplace_back(dateColumn + " <= ?");
    StatsBindValue binding;
    binding.type = StatsBindValue::Type::Int64;
    binding.number =
        static_cast<sqlite3_int64>(filter.toDate.value());
    result.bindings.push_back(std::move(binding));
  }

  if (!conditions.empty()) {
    std::ostringstream where;
    where << " WHERE ";
    for (size_t i = 0; i < conditions.size(); ++i) {
      if (i > 0) {
        where << " AND ";
      }
      where << conditions[i];
    }
    result.whereClause = where.str();
  }

  return result;
}

bool bindStatsFilter(sqlite3_stmt *stmt,
                     const std::vector<StatsBindValue> &bindings) {
  int index = 1;
  for (const auto &binding : bindings) {
    int rc = SQLITE_OK;
    if (binding.type == StatsBindValue::Type::Text) {
      rc = sqlite3_bind_text(stmt, index++, binding.text.c_str(), -1,
                             SQLITE_TRANSIENT);
    } else {
      rc = sqlite3_bind_int64(stmt, index++, binding.number);
    }
    if (rc != SQLITE_OK) {
      return false;
    }
  }
  return true;
}

void appendAuditChange(std::ostringstream &details, bool &hasChanges,
                       const std::string &label, const std::string &oldValue,
                       const std::string &newValue) {
  if (oldValue == newValue) {
    return;
  }
  if (hasChanges) {
    details << "; ";
  }
  details << label << ": " << oldValue << " -> " << newValue;
  hasChanges = true;
}

std::string joinList(const std::vector<std::string> &items) {
  if (items.empty()) {
    return "";
  }
  std::ostringstream joined;
  for (size_t i = 0; i < items.size(); ++i) {
    if (i > 0) {
      joined << ", ";
    }
    joined << items[i];
  }
  return joined.str();
}

std::string formatActive(bool active) {
  return active ? "aktiv" : "inaktiv";
}

std::unique_ptr<opensylab::core::Sample> sampleFromRow(sqlite3_stmt *stmt) {
  auto sample = std::make_unique<opensylab::core::Sample>();
  sample->setId(sqlite3_column_int(stmt, 0));
  sample->setSampleId(columnText(stmt, 1));
  sample->setPatientId(columnText(stmt, 2));
  sample->setPatientName(columnText(stmt, 3));
  sample->setDescription(columnText(stmt, 4));
  sample->setStatus(
      opensylab::core::Sample::stringToStatus(columnText(stmt, 5)));
  sample->setRegistrationDate(
      static_cast<std::time_t>(sqlite3_column_int64(stmt, 6)));
  sample->setUpdatedAt(
      static_cast<std::time_t>(sqlite3_column_int64(stmt, 7)));
  return sample;
}

std::unique_ptr<opensylab::core::Order> orderFromRow(sqlite3_stmt *stmt) {
  auto order = std::make_unique<opensylab::core::Order>();
  order->setId(sqlite3_column_int(stmt, 0));
  order->setOrderId(columnText(stmt, 1));
  order->setSampleId(columnText(stmt, 2));
  order->setTestType(columnText(stmt, 3));
  order->setStatus(opensylab::core::Order::stringToStatus(columnText(stmt, 4)));
  order->setPriority(
      opensylab::core::Order::stringToPriority(columnText(stmt, 5)));
  order->setRequestedDate(
      static_cast<std::time_t>(sqlite3_column_int64(stmt, 6)));
  order->setCompletedDate(
      static_cast<std::time_t>(sqlite3_column_int64(stmt, 7)));
  order->setRequestedBy(columnText(stmt, 8));
  order->setNotes(columnText(stmt, 9));
  order->setTestDefinitionId(sqlite3_column_int(stmt, 10));
  order->setVisitId(sqlite3_column_int(stmt, 11));
  order->setPatientId(sqlite3_column_int(stmt, 12));
  order->setPrice(sqlite3_column_double(stmt, 13));
  if (sqlite3_column_count(stmt) > 14) {
    const std::string discType = columnText(stmt, 14);
    order->setDiscountType(discType.empty() ? "NONE" : discType);
    order->setDiscountValue(sqlite3_column_double(stmt, 15));
    const double netP = sqlite3_column_double(stmt, 16);
    order->setNetPrice((netP > 0.0 || order->getDiscountValue() > 0.0) ? netP : order->getPrice());
  } else {
    order->calculateNetPrice();
  }
  if (sqlite3_column_count(stmt) > 17) {
    order->setB2bClientId(sqlite3_column_int(stmt, 17));
    order->setB2bCommissionAmount(sqlite3_column_double(stmt, 18));
  }
  return order;
}

std::unique_ptr<opensylab::core::TestResult>
testResultFromRow(sqlite3_stmt *stmt) {
  auto result = std::make_unique<opensylab::core::TestResult>();
  result->setId(sqlite3_column_int(stmt, 0));
  result->setResultId(columnText(stmt, 1));
  result->setOrderId(sqlite3_column_int(stmt, 2));
  result->setTestDefinitionId(sqlite3_column_int(stmt, 3));
  result->setValue(columnText(stmt, 4));
  result->setUnit(columnText(stmt, 5));
  result->setReferenceRange(columnText(stmt, 6));
  result->setReferenceLow(sqlite3_column_double(stmt, 7));
  result->setReferenceHigh(sqlite3_column_double(stmt, 8));
  result->setStatus(
      opensylab::core::TestResult::stringToStatus(columnText(stmt, 9)));
  result->setFlag(
      opensylab::core::TestResult::stringToFlag(columnText(stmt, 10)));
  result->setMeasuredDate(
      static_cast<std::time_t>(sqlite3_column_int64(stmt, 11)));
  result->setMeasuredBy(columnText(stmt, 12));
  result->setComment(columnText(stmt, 13));
  result->setReviewedDate(static_cast<std::time_t>(sqlite3_column_int64(stmt, 14)));
  result->setReviewedBy(columnText(stmt, 15));
  result->setValidatedDate(static_cast<std::time_t>(sqlite3_column_int64(stmt, 16)));
  result->setValidatedBy(columnText(stmt, 17));
  result->setReleasedDate(static_cast<std::time_t>(sqlite3_column_int64(stmt, 18)));
  result->setReleasedBy(columnText(stmt, 19));
  
  // New Reference Engine Snapshot columns
  if (sqlite3_column_type(stmt, 20) != SQLITE_NULL) {
      result->setReferenceIntervalId(sqlite3_column_int(stmt, 20));
  }
  if (sqlite3_column_type(stmt, 21) != SQLITE_NULL) {
      result->setReferenceIntervalVersion(sqlite3_column_int(stmt, 21));
  }
  result->setResolvedReferenceLabel(columnText(stmt, 22));
  result->setResolvedAt(static_cast<std::time_t>(sqlite3_column_int64(stmt, 23)));
  if (sqlite3_column_type(stmt, 24) != SQLITE_NULL) {
      result->setResolvedReferenceMin(sqlite3_column_double(stmt, 24));
  }
  if (sqlite3_column_type(stmt, 25) != SQLITE_NULL) {
      result->setResolvedReferenceMax(sqlite3_column_double(stmt, 25));
  }
  result->setResolvedReferenceText(columnText(stmt, 26));
  result->setResolvedReferenceUnit(columnText(stmt, 27));
  result->setResolvedReferenceType(columnText(stmt, 28));

  sqlite3 *db = sqlite3_db_handle(stmt);
  if (db && result->getTestDefinitionId() > 0) {
    sqlite3_stmt *tdStmt = nullptr;
    const char *tdSql = "SELECT test_code FROM test_definitions WHERE id = ? LIMIT 1;";
    if (sqlite3_prepare_v2(db, tdSql, -1, &tdStmt, nullptr) == SQLITE_OK) {
      sqlite3_bind_int(tdStmt, 1, result->getTestDefinitionId());
      if (sqlite3_step(tdStmt) == SQLITE_ROW) {
        result->setTestParameter(columnText(tdStmt, 0));
      }
      sqlite3_finalize(tdStmt);
    }
  }
  if (result->getTestParameter().empty() && db && result->getOrderId() > 0) {
    sqlite3_stmt *oStmt = nullptr;
    const char *oSql = "SELECT test_type FROM orders WHERE id = ? LIMIT 1;";
    if (sqlite3_prepare_v2(db, oSql, -1, &oStmt, nullptr) == SQLITE_OK) {
      sqlite3_bind_int(oStmt, 1, result->getOrderId());
      if (sqlite3_step(oStmt) == SQLITE_ROW) {
        result->setTestParameter(columnText(oStmt, 0));
      }
      sqlite3_finalize(oStmt);
    }
  }

  return result;
}

std::unique_ptr<opensylab::core::AuditEntry>
auditEntryFromRow(sqlite3_stmt *stmt) {
  auto entry = std::make_unique<opensylab::core::AuditEntry>();
  entry->setId(sqlite3_column_int(stmt, 0));
  entry->setAction(
      opensylab::core::AuditEntry::stringToAction(columnText(stmt, 1)));
  entry->setEntity(
      opensylab::core::AuditEntry::stringToEntity(columnText(stmt, 2)));
  entry->setEntityId(columnText(stmt, 3));
  entry->setUser(columnText(stmt, 4));
  entry->setTimestamp(static_cast<std::time_t>(sqlite3_column_int64(stmt, 5)));
  entry->setDetails(columnText(stmt, 6));
  return entry;
}

std::unique_ptr<opensylab::core::User> userFromRow(sqlite3_stmt *stmt) {
  auto user = std::make_unique<opensylab::core::User>();
  user->setId(sqlite3_column_int(stmt, 0));
  user->setUsername(columnText(stmt, 1));
  user->setPasswordHash(columnText(stmt, 2));
  user->setRoleName(columnText(stmt, 3));
  user->setActive(sqlite3_column_int(stmt, 4) != 0);
  user->setMustChangePassword(sqlite3_column_int(stmt, 5) != 0);
  user->setLastLogin(static_cast<std::time_t>(sqlite3_column_int64(stmt, 6)));
  user->setCreatedDate(static_cast<std::time_t>(sqlite3_column_int64(stmt, 7)));
  user->setFullName(columnText(stmt, 8));
  user->setEmail(columnText(stmt, 9));
  if (sqlite3_column_count(stmt) > 10) {
    user->setCanSignClinicalReports(sqlite3_column_int(stmt, 10) != 0);
  }
  if (sqlite3_column_count(stmt) > 11) {
    user->setClinicalTitle(columnText(stmt, 11));
  }
  if (sqlite3_column_count(stmt) > 12) {
    user->setAvatar(columnText(stmt, 12));
  }
  return user;
}

// Computes HMAC-SHA256 of a canonical JSON representation of the audit entry.
// JSON prevents separator-collision attacks; HMAC key prevents hash re-computation
// by an attacker who has gained write access to the database.
// Returns a 64-character lowercase hex string.
static std::string computeAuditHash(
    const std::string &hmacKey,
    const std::string &prevHash,
    const std::string &action,
    const std::string &entity,
    const std::string &entityId,
    const std::string &user,
    const std::string &timestamp,
    const std::string &details)
{
  using json = nlohmann::json;
  const std::string input = json{
      {"prev_hash",  prevHash},
      {"action",     action},
      {"entity",     entity},
      {"entity_id",  entityId},
      {"user",       user},
      {"timestamp",  timestamp},
      {"details",    details}
  }.dump();

  EVP_MAC *mac = EVP_MAC_fetch(nullptr, "HMAC", nullptr);
  if (!mac) {
    return "";
  }
  EVP_MAC_CTX *ctx = EVP_MAC_CTX_new(mac);
  EVP_MAC_free(mac);
  if (!ctx) {
    return "";
  }

  OSSL_PARAM params[] = {
      OSSL_PARAM_construct_utf8_string(OSSL_MAC_PARAM_DIGEST,
                                       const_cast<char *>("SHA256"), 0),
      OSSL_PARAM_END};

  unsigned char hash[EVP_MAX_MD_SIZE] = {};
  size_t hashLen = 0;
  const bool ok =
      EVP_MAC_init(ctx,
                   reinterpret_cast<const unsigned char *>(hmacKey.data()),
                   hmacKey.size(), params) == 1 &&
      EVP_MAC_update(ctx,
                     reinterpret_cast<const unsigned char *>(input.data()),
                     input.size()) == 1 &&
      EVP_MAC_final(ctx, hash, &hashLen, sizeof(hash)) == 1;
  EVP_MAC_CTX_free(ctx);

  if (!ok) {
    return "";
  }

  std::string hex;
  hex.reserve(hashLen * 2);
  static const char *kHexChars = "0123456789abcdef";
  for (size_t i = 0; i < hashLen; ++i) {
    hex += kHexChars[(hash[i] >> 4) & 0xF];
    hex += kHexChars[hash[i] & 0xF];
  }
  return hex;
}

// Compute lowercase hex-encoded SHA-256 of a string using OpenSSL.
std::string sha256Hex(const std::string &input) {
  unsigned char hash[EVP_MAX_MD_SIZE] = {};
  unsigned int hashLen = 0;
  if (EVP_Digest(input.data(), input.size(), hash, &hashLen, EVP_sha256(),
                 nullptr) != 1) {
    return "";
  }
  static constexpr const char kHexDigits[] = "0123456789abcdef";
  std::string hex;
  hex.reserve(hashLen * 2);
  for (unsigned int i = 0; i < hashLen; ++i) {
    hex += kHexDigits[hash[i] >> 4];
    hex += kHexDigits[hash[i] & 0xF];
  }
  return hex;
}

} // namespace

namespace opensylab {
namespace db {

Database::Database(const std::string &dbPath)
    : dbPath_(dbPath), db_(nullptr), isOpen_(false), lastError_("") {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
}

Database::~Database() { close(); }

bool Database::open() {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (isOpen_) {
    return true;
  }

  int rc = sqlite3_open(dbPath_.c_str(), &db_);
  if (rc != SQLITE_OK) {
    setError("Kann Datenbank nicht Ã¶ffnen: " +
             std::string(sqlite3_errmsg(db_)));
    sqlite3_close(db_);
    db_ = nullptr;
    return false;
  }

  // Wait up to 5s on a locked DB instead of failing immediately with SQLITE_BUSY
  // (WAL still serializes writers; dbMutex_ serializes this process's threads,
  // busy_timeout covers other processes / WAL checkpoints).
  sqlite3_busy_timeout(db_, 5000);

  // WAL-Modus aktivieren fÃ¼r bessere Concurrency
  char *walErrMsg = nullptr;
  rc = sqlite3_exec(db_, "PRAGMA journal_mode=WAL;", nullptr, nullptr,
                    &walErrMsg);
  if (rc != SQLITE_OK) {
    if (walErrMsg) {
      LOG_WARN("Warnung: WAL-Modus konnte nicht aktiviert werden: {}", walErrMsg);
      sqlite3_free(walErrMsg);
    } else {
      LOG_WARN("Warnung: WAL-Modus konnte nicht aktiviert werden");
    }
  }

  // Foreign Key Constraints aktivieren (SQLite hat sie standardmÃ¤ÃŸig aus)
  char *fkErrMsg = nullptr;
  rc = sqlite3_exec(db_, "PRAGMA foreign_keys = ON;", nullptr, nullptr,
                    &fkErrMsg);
  if (rc != SQLITE_OK) {
    if (fkErrMsg) {
      LOG_WARN("Warnung: Foreign Keys konnten nicht aktiviert werden: {}", fkErrMsg);
      sqlite3_free(fkErrMsg);
    } else {
      LOG_WARN("Warnung: Foreign Keys konnten nicht aktiviert werden");
    }
  }

  // SQLite Performance-Pragmas für schnellen Durchsatz & Caching
  sqlite3_exec(db_, "PRAGMA synchronous = NORMAL;", nullptr, nullptr, nullptr);
  sqlite3_exec(db_, "PRAGMA cache_size = -64000;", nullptr, nullptr, nullptr); // 64 MB Cache
  sqlite3_exec(db_, "PRAGMA temp_store = MEMORY;", nullptr, nullptr, nullptr);
  sqlite3_exec(db_, "PRAGMA mmap_size = 268435456;", nullptr, nullptr, nullptr); // 256 MB Memory-Mapped I/O

  isOpen_ = true;

  LOG_INFO("Datenbank erfolgreich geöffnet: {}", dbPath_);
  ensureAdminAccount();
  return true;
}


// ---------------------------------------------------------------------------
// Migration helpers
// ---------------------------------------------------------------------------

// Returns true if `column` exists in `table` (uses PRAGMA table_info).
// `table` must be a known internal table name â€” validated against a whitelist
// to prevent injection via future user-supplied migration SQL.
static bool columnExists(sqlite3 *db, const std::string &table,
                          const std::string &column) {
  static constexpr const char* kAllowedTables[] = {
      "samples", "orders", "test_results", "audit_log", "users", "user_mfa",
      "roles", "role_permissions", "user_roles", "auth_config", "api_keys",
      "user_sessions", "schema_migrations", "patients", "visits",
      "test_definitions", "reference_ranges", "test_profiles", "profile_tests",
  };
  bool allowed = false;
  for (const char* t : kAllowedTables) {
    if (table == t) { allowed = true; break; }
  }
  if (!allowed) { return false; }
  const std::string sql = "PRAGMA table_info(" + table + ");";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db, sql.c_str(), -1, &stmt, nullptr) != SQLITE_OK) {
    return false;
  }
  bool found = false;
  while (sqlite3_step(stmt) == SQLITE_ROW) {
    const auto *name =
        reinterpret_cast<const char *>(sqlite3_column_text(stmt, 1));
    if (name && std::string(name) == column) {
      found = true;
      break;
    }
  }
  sqlite3_finalize(stmt);
  return found;
}

// Parses "ALTER TABLE <table> ADD COLUMN <col> ..." and extracts table/col.
static bool parseAlterTableAddColumn(const std::string &sql,
                                      std::string &tableName,
                                      std::string &colName) {
  std::string up = sql;
  std::transform(up.begin(), up.end(), up.begin(), ::toupper);

  const auto alterPos = up.find("ALTER TABLE ");
  const auto addPos   = up.find("ADD COLUMN ");
  if (alterPos == std::string::npos || addPos == std::string::npos) return false;

  const size_t tblStart = alterPos + 12;
  const size_t tblEnd   = up.find(' ', tblStart);
  if (tblEnd == std::string::npos) return false;
  tableName = sql.substr(tblStart, tblEnd - tblStart);

  const size_t colStart = addPos + 11;
  const size_t colEnd   = up.find(' ', colStart);
  colName = colEnd != std::string::npos ? sql.substr(colStart, colEnd - colStart)
                                        : sql.substr(colStart);
  return !tableName.empty() && !colName.empty();
}

// ---------------------------------------------------------------------------
// Migration system
// ---------------------------------------------------------------------------

const std::vector<Database::Migration> &Database::getMigrations() {
  static std::vector<Migration> migrations = {
      {1, "Initial schema baseline",
       "-- Migration 1: Schema already created by initializeSchema\n"
       "-- This entry marks the initial schema version.\n"},
      {2, "Add chain_hash column to audit_log",
       "ALTER TABLE audit_log ADD COLUMN chain_hash TEXT NOT NULL DEFAULT '';"},
      {3, "Add mfa_secret_base32 column to users",
       "ALTER TABLE users ADD COLUMN mfa_secret_base32 TEXT NOT NULL DEFAULT '';"},
      {4, "Add case-insensitive unique index on users.username",
       "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_nocase ON users (username COLLATE NOCASE);"},
      {5, "Add TOTP replay-prevention column to user_mfa",
       "ALTER TABLE user_mfa ADD COLUMN last_used_totp_step INTEGER NOT NULL DEFAULT -1;"},
      {6, "Add password_changed_at column to users for session invalidation",
       "ALTER TABLE users ADD COLUMN password_changed_at INTEGER NOT NULL DEFAULT 0;"},
      {7, "Add key_hash column to api_keys for constant-time key verification",
       "ALTER TABLE api_keys ADD COLUMN key_hash TEXT NOT NULL DEFAULT '';"},
      {8, "Rebuild api_keys: promote key_hash to primary key, drop plaintext key",
       "CREATE TABLE api_keys_new ("
       "    key_hash TEXT NOT NULL PRIMARY KEY,"
       "    key_prefix TEXT NOT NULL DEFAULT '',"
       "    active INTEGER NOT NULL DEFAULT 1,"
       "    created_date INTEGER NOT NULL DEFAULT 0,"
       "    role TEXT NOT NULL DEFAULT 'OPERATOR'"
       ");"
       "INSERT INTO api_keys_new (key_hash, key_prefix, active, created_date, role)"
       "    SELECT key_hash, SUBSTR(key, 1, 8), active,"
       "           COALESCE(created_date, 0), COALESCE(role, 'OPERATOR')"
       "    FROM api_keys WHERE key_hash != '';"
       "DROP TABLE api_keys;"
       "ALTER TABLE api_keys_new RENAME TO api_keys;"},
      {9, "Add blacklisted_tokens table for durable JWT revocation",
       "CREATE TABLE IF NOT EXISTS blacklisted_tokens "
       "(token TEXT NOT NULL PRIMARY KEY, expires_at INTEGER NOT NULL);"},
      {10, "Add patients and visits tables, and visit_id to samples",
       "CREATE TABLE IF NOT EXISTS patients ("
       "    id INTEGER PRIMARY KEY AUTOINCREMENT,"
       "    patient_id TEXT NOT NULL UNIQUE,"
       "    name_ar TEXT,"
       "    name_en TEXT,"
       "    sex TEXT NOT NULL,"
       "    date_of_birth TEXT,"
       "    phone TEXT,"
       "    address TEXT,"
       "    referring_physician TEXT,"
       "    notes TEXT,"
       "    created_at INTEGER NOT NULL,"
       "    updated_at INTEGER NOT NULL DEFAULT 0"
       ");"
       "CREATE INDEX IF NOT EXISTS idx_patient_id ON patients(patient_id);"
       "CREATE INDEX IF NOT EXISTS idx_patient_name_ar ON patients(name_ar);"
       "CREATE INDEX IF NOT EXISTS idx_patient_name_en ON patients(name_en);"
       "CREATE INDEX IF NOT EXISTS idx_patient_phone ON patients(phone);"
       "CREATE TABLE IF NOT EXISTS visits ("
       "    id INTEGER PRIMARY KEY AUTOINCREMENT,"
       "    visit_id TEXT NOT NULL UNIQUE,"
       "    patient_id INTEGER NOT NULL,"
       "    visit_date INTEGER NOT NULL,"
       "    physician TEXT,"
       "    notes TEXT,"
       "    created_at INTEGER NOT NULL,"
       "    updated_at INTEGER NOT NULL DEFAULT 0,"
       "    FOREIGN KEY(patient_id) REFERENCES patients(id)"
       ");"
       "CREATE INDEX IF NOT EXISTS idx_visit_id ON visits(visit_id);"
       "CREATE INDEX IF NOT EXISTS idx_visit_patient_id ON visits(patient_id);"
       "CREATE INDEX IF NOT EXISTS idx_visit_date ON visits(visit_date);"
       "ALTER TABLE samples ADD COLUMN visit_id INTEGER REFERENCES visits(id);"},
      {11, "Add Test Catalog (Test Definitions, Profiles, Reference Ranges)",
       "CREATE TABLE IF NOT EXISTS test_definitions ("
       "    id INTEGER PRIMARY KEY AUTOINCREMENT,"
       "    test_code TEXT NOT NULL UNIQUE,"
       "    name_ar TEXT,"
       "    name_en TEXT,"
       "    unit TEXT,"
       "    department TEXT,"
       "    turnaround_time_mins INTEGER DEFAULT 0,"
       "    is_active INTEGER NOT NULL DEFAULT 1"
       ");"
       "CREATE TABLE IF NOT EXISTS reference_ranges ("
       "    id INTEGER PRIMARY KEY AUTOINCREMENT,"
       "    test_id INTEGER NOT NULL,"
       "    sex TEXT NOT NULL,"
       "    min_age_days INTEGER NOT NULL DEFAULT 0,"
       "    max_age_days INTEGER NOT NULL DEFAULT 36500,"
       "    low_normal REAL DEFAULT 0,"
       "    high_normal REAL DEFAULT 0,"
       "    low_critical REAL DEFAULT 0,"
       "    high_critical REAL DEFAULT 0,"
       "    FOREIGN KEY(test_id) REFERENCES test_definitions(id)"
       ");"
       "CREATE INDEX IF NOT EXISTS idx_refrange_testid ON reference_ranges(test_id);"
       "CREATE TABLE IF NOT EXISTS test_profiles ("
       "    id INTEGER PRIMARY KEY AUTOINCREMENT,"
       "    profile_code TEXT NOT NULL UNIQUE,"
       "    name_ar TEXT,"
       "    name_en TEXT,"
       "    is_active INTEGER NOT NULL DEFAULT 1"
       ");"
       "CREATE TABLE IF NOT EXISTS profile_tests ("
       "    profile_id INTEGER NOT NULL,"
       "    test_id INTEGER NOT NULL,"
       "    PRIMARY KEY(profile_id, test_id),"
       "    FOREIGN KEY(profile_id) REFERENCES test_profiles(id),"
       "    FOREIGN KEY(test_id) REFERENCES test_definitions(id)"
       ");"},
      {12, "Add Billing (invoices, payments, order pricing)",
       "CREATE TABLE IF NOT EXISTS invoices ("
       "    id INTEGER PRIMARY KEY AUTOINCREMENT,"
       "    invoice_number TEXT NOT NULL UNIQUE,"
       "    visit_id INTEGER NOT NULL,"
       "    subtotal REAL NOT NULL DEFAULT 0.0,"
       "    discount_type TEXT NOT NULL DEFAULT 'NONE',"
       "    discount_value REAL NOT NULL DEFAULT 0.0,"
       "    net_total REAL NOT NULL DEFAULT 0.0,"
       "    paid REAL NOT NULL DEFAULT 0.0,"
       "    balance REAL NOT NULL DEFAULT 0.0,"
       "    status TEXT NOT NULL DEFAULT 'DRAFT',"
       "    created_at INTEGER NOT NULL,"
       "    FOREIGN KEY(visit_id) REFERENCES visits(id)"
       ");"
       "CREATE INDEX IF NOT EXISTS idx_invoice_visit ON invoices(visit_id);"
       "CREATE TABLE IF NOT EXISTS payments ("
       "    id INTEGER PRIMARY KEY AUTOINCREMENT,"
       "    invoice_id INTEGER NOT NULL,"
       "    amount REAL NOT NULL,"
       "    method TEXT NOT NULL,"
       "    reference TEXT,"
       "    created_by TEXT,"
       "    created_at INTEGER NOT NULL,"
       "    FOREIGN KEY(invoice_id) REFERENCES invoices(id)"
       ");"
       "CREATE INDEX IF NOT EXISTS idx_payment_invoice ON payments(invoice_id);"
       "ALTER TABLE orders ADD COLUMN test_definition_id INTEGER DEFAULT 0;"
       "ALTER TABLE orders ADD COLUMN visit_id INTEGER DEFAULT 0;"
       "ALTER TABLE orders ADD COLUMN patient_id INTEGER DEFAULT 0;"
       "ALTER TABLE orders ADD COLUMN price REAL DEFAULT 0.0;"
       },
      {13, "Add Test Results table",
       "CREATE TABLE IF NOT EXISTS test_results ("
       "    id INTEGER PRIMARY KEY AUTOINCREMENT,"
       "    result_id TEXT NOT NULL UNIQUE,"
       "    order_id INTEGER NOT NULL,"
       "    test_definition_id INTEGER NOT NULL,"
       "    value TEXT,"
       "    unit TEXT,"
       "    reference_range TEXT,"
       "    reference_low REAL DEFAULT 0.0,"
       "    reference_high REAL DEFAULT 0.0,"
       "    status TEXT NOT NULL DEFAULT 'PENDING',"
       "    flag TEXT NOT NULL DEFAULT 'UNDEFINED',"
       "    measured_date INTEGER NOT NULL DEFAULT 0,"
       "    measured_by TEXT,"
       "    comment TEXT,"
       "    FOREIGN KEY(order_id) REFERENCES orders(id),"
       "    FOREIGN KEY(test_definition_id) REFERENCES test_definitions(id)"
       ");"
       "CREATE INDEX IF NOT EXISTS idx_testresult_order ON test_results(order_id);"
       },
      {14, "Add review, validation and release tracking to test_results",
       "ALTER TABLE test_results ADD COLUMN reviewed_by TEXT;"
       "ALTER TABLE test_results ADD COLUMN reviewed_date INTEGER DEFAULT 0;"
       "ALTER TABLE test_results ADD COLUMN validated_by TEXT;"
       "ALTER TABLE test_results ADD COLUMN validated_date INTEGER DEFAULT 0;"
       "ALTER TABLE test_results ADD COLUMN released_by TEXT;"
       "ALTER TABLE test_results ADD COLUMN released_date INTEGER DEFAULT 0;"
       },
      {15, "Add reports table for report metadata",
       "CREATE TABLE IF NOT EXISTS reports ("
       "    id INTEGER PRIMARY KEY AUTOINCREMENT,"
       "    type TEXT NOT NULL,"
       "    entity_id TEXT NOT NULL,"
       "    template_id TEXT NOT NULL,"
       "    status TEXT NOT NULL DEFAULT 'FINAL',"
       "    generated_by TEXT,"
       "    generated_date INTEGER NOT NULL,"
       "    file_url TEXT"
       ");"
       "CREATE INDEX IF NOT EXISTS idx_reports_entity ON reports(entity_id);"
       },
      {16, "Add inventory system",
       "CREATE TABLE IF NOT EXISTS inventory_items ("
       "    id INTEGER PRIMARY KEY AUTOINCREMENT,"
       "    name TEXT NOT NULL,"
       "    batch_number TEXT NOT NULL,"
       "    quantity INTEGER NOT NULL DEFAULT 0,"
       "    reorder_level INTEGER NOT NULL DEFAULT 0,"
       "    unit TEXT NOT NULL,"
       "    expiration_date INTEGER,"
       "    location TEXT,"
       "    status TEXT NOT NULL DEFAULT 'ACTIVE'"
       ");"
       },
      {17, "Add complex reporting and microbiology",
       "-- Update test_definitions for complex reporting\n"
       "ALTER TABLE test_definitions ADD COLUMN result_type TEXT NOT NULL DEFAULT 'NUMERIC';\n"
       "ALTER TABLE test_definitions ADD COLUMN specimen_type TEXT;\n"
       "ALTER TABLE test_definitions ADD COLUMN container TEXT;\n"
       "ALTER TABLE test_definitions ADD COLUMN method TEXT;\n"
       "ALTER TABLE test_definitions ADD COLUMN decimal_precision INTEGER DEFAULT 2;\n"
       "ALTER TABLE test_definitions ADD COLUMN formula TEXT;\n"
       "ALTER TABLE test_definitions ADD COLUMN report_template TEXT;\n"
       "-- Order items and specimens\n"
       "CREATE TABLE IF NOT EXISTS order_items ("
       "    id INTEGER PRIMARY KEY AUTOINCREMENT,"
       "    order_id INTEGER NOT NULL,"
       "    test_profile_id INTEGER,"
       "    test_definition_id INTEGER,"
       "    status TEXT NOT NULL DEFAULT 'PENDING',"
       "    FOREIGN KEY(order_id) REFERENCES orders(id)"
       ");\n"
       "CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);\n"
       "ALTER TABLE samples ADD COLUMN order_id INTEGER;\n"
       "ALTER TABLE samples ADD COLUMN specimen_type TEXT;\n"
       "ALTER TABLE samples ADD COLUMN container TEXT;\n"
       "-- Microbiology support\n"
       "CREATE TABLE IF NOT EXISTS cultures ("
       "    id INTEGER PRIMARY KEY AUTOINCREMENT,"
       "    order_item_id INTEGER NOT NULL,"
       "    specimen_id INTEGER NOT NULL,"
       "    status TEXT NOT NULL DEFAULT 'PENDING',"
       "    comment TEXT,"
       "    FOREIGN KEY(order_item_id) REFERENCES order_items(id),"
       "    FOREIGN KEY(specimen_id) REFERENCES samples(id)"
       ");\n"
       "CREATE TABLE IF NOT EXISTS culture_organisms ("
       "    id INTEGER PRIMARY KEY AUTOINCREMENT,"
       "    culture_id INTEGER NOT NULL,"
       "    organism_name TEXT NOT NULL,"
       "    colony_count TEXT,"
       "    FOREIGN KEY(culture_id) REFERENCES cultures(id)"
       ");\n"
       "CREATE TABLE IF NOT EXISTS antibiograms ("
       "    id INTEGER PRIMARY KEY AUTOINCREMENT,"
       "    organism_id INTEGER NOT NULL,"
       "    antibiotic_name TEXT NOT NULL,"
       "    mic TEXT,"
       "    susceptibility TEXT NOT NULL,"
       "    FOREIGN KEY(organism_id) REFERENCES culture_organisms(id)"
       ");\n"
       "-- Result versioning\n"
       "ALTER TABLE test_results ADD COLUMN result_version INTEGER DEFAULT 1;"
       }
        ,{21, "Add version and report_data to reports",
       "ALTER TABLE reports ADD COLUMN version INTEGER NOT NULL DEFAULT 1;\n"
       "ALTER TABLE reports ADD COLUMN report_data TEXT;"}
       ,{22, "Phase 1: Master Reference Library & Reporting Architecture",
        "CREATE TABLE IF NOT EXISTS specimen_types ("
        "    id INTEGER PRIMARY KEY AUTOINCREMENT,"
        "    code TEXT NOT NULL UNIQUE,"
        "    name_en TEXT,"
        "    name_ar TEXT,"
        "    description TEXT,"
        "    active INTEGER NOT NULL DEFAULT 1"
        ");\n"
        "CREATE TABLE IF NOT EXISTS methods ("
        "    id INTEGER PRIMARY KEY AUTOINCREMENT,"
        "    code TEXT NOT NULL UNIQUE,"
        "    name_en TEXT,"
        "    name_ar TEXT,"
        "    description TEXT,"
        "    active INTEGER NOT NULL DEFAULT 1"
        ");\n"
        "CREATE TABLE IF NOT EXISTS analyzers ("
        "    id INTEGER PRIMARY KEY AUTOINCREMENT,"
        "    code TEXT NOT NULL UNIQUE,"
        "    name_en TEXT,"
        "    name_ar TEXT,"
        "    description TEXT,"
        "    active INTEGER NOT NULL DEFAULT 1"
        ");\n"
        "CREATE TABLE IF NOT EXISTS units ("
        "    id INTEGER PRIMARY KEY AUTOINCREMENT,"
        "    code TEXT NOT NULL UNIQUE,"
        "    name_en TEXT,"
        "    name_ar TEXT"
        ");\n"
        "CREATE TABLE IF NOT EXISTS unit_conversions ("
        "    id INTEGER PRIMARY KEY AUTOINCREMENT,"
        "    from_unit_id INTEGER NOT NULL,"
        "    to_unit_id INTEGER NOT NULL,"
        "    multiplication_factor REAL NOT NULL,"
        "    addition_factor REAL NOT NULL DEFAULT 0.0,"
        "    FOREIGN KEY(from_unit_id) REFERENCES units(id),"
        "    FOREIGN KEY(to_unit_id) REFERENCES units(id)"
        ");\n"
        "CREATE TABLE IF NOT EXISTS reference_sources ("
        "    id INTEGER PRIMARY KEY AUTOINCREMENT,"
        "    source_name TEXT NOT NULL,"
        "    organization TEXT,"
        "    document_title TEXT,"
        "    document_version TEXT,"
        "    publication_date TEXT,"
        "    accessed_date TEXT,"
        "    url TEXT,"
        "    source_type TEXT"
        ");\n"
        "CREATE TABLE IF NOT EXISTS reference_intervals ("
        "    id INTEGER PRIMARY KEY AUTOINCREMENT,"
        "    test_id INTEGER NOT NULL,"
        "    laboratory_id INTEGER,"
        "    specimen_type_id INTEGER,"
        "    method_id INTEGER,"
        "    analyzer_id INTEGER,"
        "    population TEXT,"
        "    sex TEXT NOT NULL DEFAULT 'ANY',"
        "    pregnancy_status TEXT NOT NULL DEFAULT 'NOT_APPLICABLE',"
        "    reference_type TEXT NOT NULL DEFAULT 'NUMERIC_INTERVAL',"
        "    low_value REAL,"
        "    high_value REAL,"
        "    unit_id INTEGER,"
        "    reference_text TEXT,"
        "    status TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION',"
        "    version INTEGER NOT NULL DEFAULT 1,"
        "    source_id INTEGER,"
        "    effective_date INTEGER,"
        "    FOREIGN KEY(test_id) REFERENCES test_definitions(id),"
        "    FOREIGN KEY(specimen_type_id) REFERENCES specimen_types(id),"
        "    FOREIGN KEY(method_id) REFERENCES methods(id),"
        "    FOREIGN KEY(analyzer_id) REFERENCES analyzers(id),"
        "    FOREIGN KEY(unit_id) REFERENCES units(id),"
        "    FOREIGN KEY(source_id) REFERENCES reference_sources(id)"
        ");\n"
        "CREATE TABLE IF NOT EXISTS reference_interval_conditions ("
        "    id INTEGER PRIMARY KEY AUTOINCREMENT,"
        "    reference_interval_id INTEGER NOT NULL,"
        "    min_age_days INTEGER,"
        "    max_age_days INTEGER,"
        "    FOREIGN KEY(reference_interval_id) REFERENCES reference_intervals(id)"
        ");\n"
        "CREATE TABLE IF NOT EXISTS reference_interval_verifications ("
        "    id INTEGER PRIMARY KEY AUTOINCREMENT,"
        "    reference_interval_id INTEGER NOT NULL,"
        "    action TEXT NOT NULL,"
        "    performed_by TEXT NOT NULL,"
        "    performed_at INTEGER NOT NULL,"
        "    decision TEXT NOT NULL,"
        "    notes TEXT,"
        "    evidence TEXT,"
        "    previous_status TEXT,"
        "    new_status TEXT,"
        "    FOREIGN KEY(reference_interval_id) REFERENCES reference_intervals(id)"
        ");\n"
        "CREATE TABLE IF NOT EXISTS result_options ("
        "    id INTEGER PRIMARY KEY AUTOINCREMENT,"
        "    test_id INTEGER NOT NULL,"
        "    option_value TEXT NOT NULL,"
        "    FOREIGN KEY(test_id) REFERENCES test_definitions(id)"
        ");\n"
        "ALTER TABLE test_results ADD COLUMN reference_interval_id INTEGER;\n"
        "ALTER TABLE test_results ADD COLUMN reference_interval_version INTEGER;\n"
        "ALTER TABLE test_results ADD COLUMN resolved_reference_min REAL;\n"
        "ALTER TABLE test_results ADD COLUMN resolved_reference_max REAL;\n"
        "ALTER TABLE test_results ADD COLUMN resolved_reference_text TEXT;\n"
        "ALTER TABLE test_results ADD COLUMN resolved_reference_unit TEXT;\n"
        "ALTER TABLE test_results ADD COLUMN resolved_reference_label TEXT;\n"
        "ALTER TABLE test_results ADD COLUMN resolved_at INTEGER;\n"
        "ALTER TABLE test_definitions ADD COLUMN formula_version INTEGER DEFAULT 1;"},
      {23,
       "Add Referral Laboratories and Sample Referrals (Lab-to-Lab Send-outs)",
       "CREATE TABLE IF NOT EXISTS referral_laboratories ("
       "    id INTEGER PRIMARY KEY AUTOINCREMENT,"
       "    code TEXT NOT NULL UNIQUE,"
       "    name TEXT NOT NULL,"
       "    contact_person TEXT,"
       "    phone TEXT,"
       "    email TEXT,"
       "    address TEXT,"
       "    accreditation_number TEXT,"
       "    is_active INTEGER DEFAULT 1,"
       "    created_at INTEGER NOT NULL,"
       "    updated_at INTEGER NOT NULL"
       ");\n"
       "CREATE TABLE IF NOT EXISTS sample_referrals ("
       "    id INTEGER PRIMARY KEY AUTOINCREMENT,"
       "    sample_id TEXT NOT NULL,"
       "    referral_lab_id INTEGER NOT NULL,"
       "    test_names TEXT NOT NULL,"
       "    status TEXT NOT NULL DEFAULT 'PENDING_DISPATCH',"
       "    transport_condition TEXT DEFAULT 'Ambient',"
       "    courier_name TEXT,"
       "    tracking_number TEXT,"
       "    dispatched_at INTEGER,"
       "    expected_results_at INTEGER,"
       "    results_received_at INTEGER,"
       "    external_reference_id TEXT,"
       "    results_data TEXT,"
       "    clinical_notes TEXT,"
       "    created_by TEXT,"
       "    created_at INTEGER NOT NULL,"
       "    updated_at INTEGER NOT NULL,"
       "    FOREIGN KEY(referral_lab_id) REFERENCES referral_laboratories(id)"
       ");\n"
       "CREATE INDEX IF NOT EXISTS idx_sample_referrals_sample_id ON sample_referrals(sample_id);\n"
       "CREATE INDEX IF NOT EXISTS idx_sample_referrals_status ON sample_referrals(status);\n"
       "CREATE INDEX IF NOT EXISTS idx_sample_referrals_lab_id ON sample_referrals(referral_lab_id);\n"
       "INSERT OR IGNORE INTO referral_laboratories (code, name, contact_person, phone, email, address, accreditation_number, is_active, created_at, updated_at) "
       "VALUES ('LAB-QUEST', 'Quest Diagnostics Specialized Reference Center', 'Dr. Sarah Jenkins', '+1-800-222-0446', 'support@questreferrals.example.com', '100 Medical Plaza, Secaucus, NJ', 'ISO 15189:2022 / CAP #142857', 1, 1700000000, 1700000000);\n"
       "INSERT OR IGNORE INTO referral_laboratories (code, name, contact_person, phone, email, address, accreditation_number, is_active, created_at, updated_at) "
       "VALUES ('LAB-MAYO', 'Mayo Clinic Reference Laboratories', 'Dr. Robert Miller', '+1-800-533-1710', 'mcl@mayo.example.com', '200 First St SW, Rochester, MN', 'ISO 15189 / CLIA #24D0404292', 1, 1700000000, 1700000000);\n"
       "INSERT OR IGNORE INTO referral_laboratories (code, name, contact_person, phone, email, address, accreditation_number, is_active, created_at, updated_at) "
       "VALUES ('LAB-CENTRAL', 'Central University Pathology & Molecular Lab', 'Prof. Tariq Mansour', '+20-2-3345-8900', 'referral@centralpath.example.org', '12 Medical City Way, Cairo', 'National Accreditation #MED-REF-889', 1, 1700000000, 1700000000);"},
      {24, "Add Patient Consent Management (ISO 15189)",
       "CREATE TABLE IF NOT EXISTS patient_consents ("
       "    id INTEGER PRIMARY KEY AUTOINCREMENT,"
       "    patient_id TEXT NOT NULL,"
       "    consent_type TEXT NOT NULL,"
       "    status TEXT NOT NULL DEFAULT 'GRANTED',"
       "    granted_at INTEGER NOT NULL,"
       "    expires_at INTEGER,"
       "    revoked_at INTEGER,"
       "    witness_name TEXT,"
       "    notes TEXT,"
       "    created_by TEXT NOT NULL,"
       "    created_at INTEGER NOT NULL,"
       "    updated_at INTEGER NOT NULL,"
       "    FOREIGN KEY(patient_id) REFERENCES patients(patient_id)"
       ");\n"
       "CREATE INDEX IF NOT EXISTS idx_patient_consents_patient ON patient_consents(patient_id);\n"
       "CREATE INDEX IF NOT EXISTS idx_patient_consents_status ON patient_consents(status);\n"
       "CREATE INDEX IF NOT EXISTS idx_patient_consents_type ON patient_consents(consent_type);"},
      {25, "Add Clinical Interpretations, Version Snapshots, and Macro Templates (ISO 15189:2022)",
       "CREATE TABLE IF NOT EXISTS clinical_interpretations (\n"
       "    id                INTEGER PRIMARY KEY AUTOINCREMENT,\n"
       "    interpretation_id TEXT NOT NULL UNIQUE,\n"
       "    order_id          INTEGER NOT NULL,\n"
       "    current_version   INTEGER NOT NULL DEFAULT 1 CHECK (current_version >= 1),\n"
       "    status            TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'FINAL_SIGNED', 'AMENDED')),\n"
       "    created_by        TEXT NOT NULL,\n"
       "    created_at        INTEGER NOT NULL,\n"
       "    updated_at        INTEGER NOT NULL,\n"
       "    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE RESTRICT\n"
       ");\n"
       "CREATE INDEX IF NOT EXISTS idx_clin_interp_order ON clinical_interpretations(order_id);\n"
       "CREATE INDEX IF NOT EXISTS idx_clin_interp_status ON clinical_interpretations(status);\n"
       "CREATE TABLE IF NOT EXISTS clinical_interpretation_versions (\n"
       "    id                    INTEGER PRIMARY KEY AUTOINCREMENT,\n"
       "    interpretation_id     TEXT NOT NULL,\n"
       "    version_number        INTEGER NOT NULL CHECK (version_number >= 1),\n"
       "    status                TEXT NOT NULL CHECK (status IN ('DRAFT', 'FINAL_SIGNED', 'AMENDED')),\n"
       "    category              TEXT NOT NULL DEFAULT 'DIAGNOSTIC_SUMMARY' CHECK (category IN ('DIAGNOSTIC_SUMMARY', 'CLINICAL_CORRELATION', 'RECOMMENDATION', 'CRITICAL_ALERT', 'METHODOLOGY_NOTE')),\n"
       "    summary_text_en       TEXT,\n"
       "    summary_text_ar       TEXT,\n"
       "    recommendations_en    TEXT,\n"
       "    recommendations_ar   TEXT,\n"
       "    author_username      TEXT NOT NULL,\n"
       "    author_name          TEXT NOT NULL,\n"
       "    signed_by_username   TEXT,\n"
       "    signed_by_name       TEXT,\n"
       "    signed_by_title      TEXT,\n"
       "    signed_at            INTEGER,\n"
       "    amendment_reason     TEXT,\n"
       "    source_template_code TEXT,\n"
       "    source_template_version INTEGER,\n"
       "    created_at           INTEGER NOT NULL,\n"
       "    UNIQUE (interpretation_id, version_number),\n"
       "    FOREIGN KEY (interpretation_id) REFERENCES clinical_interpretations(interpretation_id) ON DELETE RESTRICT,\n"
       "    CHECK (\n"
       "        (status = 'DRAFT' AND signed_at IS NULL)\n"
       "        OR\n"
       "        (status IN ('FINAL_SIGNED', 'AMENDED') AND signed_by_username IS NOT NULL AND signed_by_name IS NOT NULL AND signed_by_title IS NOT NULL AND signed_at IS NOT NULL)\n"
       "    ),\n"
       "    CHECK (status != 'AMENDED' OR length(trim(coalesce(amendment_reason, ''))) > 0)\n"
       ");\n"
       "CREATE INDEX IF NOT EXISTS idx_clin_interp_versions_parent ON clinical_interpretation_versions(interpretation_id, version_number DESC);\n"
       "CREATE TRIGGER IF NOT EXISTS trg_clin_interp_versions_no_update\n"
       "BEFORE UPDATE ON clinical_interpretation_versions\n"
       "BEGIN\n"
       "    SELECT RAISE(ABORT, 'Clinical interpretation versions are immutable');\n"
       "END;\n"
       "CREATE TRIGGER IF NOT EXISTS trg_clin_interp_versions_no_delete\n"
       "BEFORE DELETE ON clinical_interpretation_versions\n"
       "BEGIN\n"
       "    SELECT RAISE(ABORT, 'Clinical interpretation versions cannot be deleted');\n"
       "END;\n"
       "CREATE TABLE IF NOT EXISTS interpretation_templates (\n"
       "    id                      INTEGER PRIMARY KEY AUTOINCREMENT,\n"
       "    code                    TEXT NOT NULL UNIQUE,\n"
       "    discipline              TEXT NOT NULL,\n"
       "    title_en                TEXT NOT NULL,\n"
       "    title_ar                TEXT NOT NULL,\n"
       "    template_en             TEXT NOT NULL,\n"
       "    template_ar             TEXT NOT NULL,\n"
       "    recommendations_en      TEXT,\n"
       "    recommendations_ar     TEXT,\n"
       "    clinical_reference      TEXT,\n"
       "    reviewed_by_clinician   TEXT,\n"
       "    version                 INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),\n"
       "    advisory_disclaimer_en  TEXT NOT NULL DEFAULT 'Clinical correlation with patient history and examinations is required.',\n"
       "    advisory_disclaimer_ar  TEXT NOT NULL DEFAULT 'تفسير هذه النتائج استرشادي ويجب ربطه بالحالة الإكلينيكية والفحص الطبي الشامل.',\n"
       "    applicable_tests        TEXT,\n"
       "    status                  TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'UNDER_REVIEW', 'APPROVED', 'DEPRECATED')),\n"
       "    is_active               INTEGER NOT NULL DEFAULT 0 CHECK (is_active IN (0, 1)),\n"
       "    created_at              INTEGER NOT NULL,\n"
       "    updated_at              INTEGER NOT NULL,\n"
       "    CHECK (status != 'APPROVED' OR length(trim(coalesce(clinical_reference, ''))) > 0),\n"
       "    CHECK (status != 'APPROVED' OR length(trim(coalesce(reviewed_by_clinician, ''))) > 0)\n"
       ");\n"
       "CREATE INDEX IF NOT EXISTS idx_tpl_discipline ON interpretation_templates(discipline);\n"
       "CREATE INDEX IF NOT EXISTS idx_tpl_status ON interpretation_templates(status, is_active);\n"
       "INSERT OR IGNORE INTO interpretation_templates (code, discipline, title_en, title_ar, template_en, template_ar, recommendations_en, recommendations_ar, clinical_reference, reviewed_by_clinician, version, advisory_disclaimer_en, advisory_disclaimer_ar, applicable_tests, status, is_active, created_at, updated_at) "
       "VALUES ('CBC_MICRO_ANEMIA', 'Hematology', 'Microcytic Hypochromic Anemia Pattern', 'نمط فقر الدم صغير الكريات ناقص الصباغ', 'Complete blood count reveals microcytic hypochromic indices (low MCV, low MCH) consistent with defective hemoglobin synthesis.', 'تظهر مؤشرات صورة الدم الكاملة نمط صغر حجم الكريات ونقص الصباغ بما يتوافق مع نقص تصنيع الهيموجلوبين.', 'Serum ferritin, iron profile, and hemoglobin electrophoresis are advised to differentiate iron deficiency from thalassemia trait.', 'ينصح بعمل مخزون الحديد (Ferritin) والحديد النوعي وفصل كهربي للهيموجلوبين للتمييز بين أنيميا نقص الحديد وأنيميا البحر المتوسط (Thalassemia Minor).', 'WHO Guidelines on Hemoglobin Concentrations 2011 / Clinical Hematology Standards', 'Dr. Consultant Hematologist', 1, 'Clinical correlation with patient history and examinations is required.', 'تفسير هذه النتائج استرشادي ويجب ربطه بالحالة الإكلينيكية والفحص الطبي الشامل.', 'CBC', 'APPROVED', 1, 1700000000, 1700000000);\n"
       "INSERT OR IGNORE INTO interpretation_templates (code, discipline, title_en, title_ar, template_en, template_ar, recommendations_en, recommendations_ar, clinical_reference, reviewed_by_clinician, version, advisory_disclaimer_en, advisory_disclaimer_ar, applicable_tests, status, is_active, created_at, updated_at) "
       "VALUES ('LIPID_CAD_RISK', 'Biochemistry', 'Atherogenic Dyslipidemia Pattern', 'اضطراب دهون الدم عالي الخطورة الوعائية', 'Lipid panel demonstrates elevated LDL-cholesterol and/or non-HDL cholesterol, indicating an increased 10-year atherosclerotic cardiovascular disease (ASCVD) risk.', 'يظهر تحليل الدهون ارتفاع الكوليسترول منخفض الكثافة أو الكوليسترول الكلي غير عالي الكثافة، مما يشير إلى زيادة احتمالية مخاطر تصلب الشرايين والقلب.', 'Cardiovascular risk stratification, lifestyle modification, and clinical review with the treating physician are recommended.', 'يوصى بتقييم عوامل الخطورة القلبية الشاملة وتعديل النمط الغذائي والحياتي ومراجعة الطبيب المعالج لبدء العلاج الدوائي المناسب.', 'ESC/EAS Guidelines for the Management of Dyslipidaemias 2019', 'Dr. Consultant Chemical Pathology', 1, 'Clinical correlation with patient history and examinations is required.', 'تفسير هذه النتائج استرشادي ويجب ربطه بالحالة الإكلينيكية والفحص الطبي الشامل.', 'LIPID', 'APPROVED', 1, 1700000000, 1700000000);\n"
       "INSERT OR IGNORE INTO interpretation_templates (code, discipline, title_en, title_ar, template_en, template_ar, recommendations_en, recommendations_ar, clinical_reference, reviewed_by_clinician, version, advisory_disclaimer_en, advisory_disclaimer_ar, applicable_tests, status, is_active, created_at, updated_at) "
       "VALUES ('DIAB_HBA1C_UNCONTROLLED', 'Biochemistry', 'Suboptimal Glycemic Control Pattern', 'نمط تحكم غير منضبط بسكر الدم (HbA1c)', 'Glycated hemoglobin (HbA1c) exceeds the recommended clinical target (>= 7.0%), reflecting persistent hyperglycemia over the preceding 2-3 months.', 'يتجاوز الهيموجلوبين السكري النسبة المستهدفة طبياً (>= 7.0%) مما يعكس عدم انضباط مزمن في مستويات سكر الدم خلال الشهرين إلى الثلاثة أشهر الماضية.', 'Recommend medical review for anti-diabetic regimen adjustment, nutritional assessment, and screening for microvascular complications.', 'يوصى بمراجعة الطبيب المعالج لضبط الجرعات العلاجية، والتقييم الغذائي، مع فحص دوري لمضاعفات السكري الدقيقة (فحص قاع العين ووظائف الكلى والزلال الدقيق).', 'ADA Standards of Care in Diabetes 2024', 'Dr. Consultant Chemical Pathology', 1, 'Clinical correlation with patient history and examinations is required.', 'تفسير هذه النتائج استرشادي ويجب ربطه بالحالة الإكلينيكية والفحص الطبي الشامل.', 'HBA1C', 'APPROVED', 1, 1700000000, 1700000000);"},
      {26, "Add resolved_reference_type to test_results",
       "ALTER TABLE test_results ADD COLUMN resolved_reference_type TEXT;"},
      {27, "Add avatar column to users",
       "ALTER TABLE users ADD COLUMN avatar TEXT DEFAULT '';"},
      {28, "Add performance indexes for status and flag queries",
       "CREATE INDEX IF NOT EXISTS idx_test_results_flag ON test_results(flag);\n"
       "CREATE INDEX IF NOT EXISTS idx_samples_status ON samples(status);\n"
       "CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);"},
      {29, "Add performance indexes for patient history, order patient lookup, and created_at",
       "CREATE INDEX IF NOT EXISTS idx_orders_patient_id ON orders(patient_id);\n"
       "CREATE INDEX IF NOT EXISTS idx_results_order_status ON test_results(order_id, status);\n"
       "CREATE INDEX IF NOT EXISTS idx_patients_created_at ON patients(created_at DESC);"},
      {30, "Add discount and net_price to orders, and price to test_definitions",
       "ALTER TABLE orders ADD COLUMN discount_type TEXT DEFAULT 'NONE';\n"
       "ALTER TABLE orders ADD COLUMN discount_value REAL DEFAULT 0.0;\n"
       "ALTER TABLE orders ADD COLUMN net_price REAL DEFAULT 0.0;\n"
       "ALTER TABLE test_definitions ADD COLUMN price REAL DEFAULT 0.0;"},
      {31, "Add laboratory accounting expenses system and seed initial consumables",
       "CREATE TABLE IF NOT EXISTS expenses (\n"
       "    id INTEGER PRIMARY KEY AUTOINCREMENT,\n"
       "    expense_number TEXT NOT NULL UNIQUE,\n"
       "    category TEXT NOT NULL,\n"
       "    amount REAL NOT NULL,\n"
       "    payment_method TEXT NOT NULL DEFAULT 'CASH',\n"
       "    payee TEXT NOT NULL,\n"
       "    description TEXT,\n"
       "    receipt_ref TEXT,\n"
       "    recorded_by TEXT NOT NULL,\n"
       "    recorded_at INTEGER NOT NULL,\n"
       "    status TEXT NOT NULL DEFAULT 'PAID'\n"
       ");\n"
       "CREATE INDEX IF NOT EXISTS idx_expenses_category ON expenses(category);\n"
       "CREATE INDEX IF NOT EXISTS idx_expenses_recorded_at ON expenses(recorded_at DESC);\n"
       "INSERT OR IGNORE INTO inventory_items (id, name, batch_number, quantity, reorder_level, unit, expiration_date, location, status) "
       "VALUES (1, 'Purple EDTA Blood Collection Tube (CBC/Hematology)', 'LOT-EDTA-2026A', 500, 50, 'Tube', 1800000000, 'Cabinet A-1', 'ACTIVE');\n"
       "INSERT OR IGNORE INTO inventory_items (id, name, batch_number, quantity, reorder_level, unit, expiration_date, location, status) "
       "VALUES (2, 'Yellow Gel/SST Serum Separator Tube (Chemistry/Immuno)', 'LOT-SST-2026B', 500, 50, 'Tube', 1800000000, 'Cabinet A-2', 'ACTIVE');\n"
       "INSERT OR IGNORE INTO inventory_items (id, name, batch_number, quantity, reorder_level, unit, expiration_date, location, status) "
       "VALUES (3, 'Light Blue Sodium Citrate Tube (Coagulation/PT/APTT)', 'LOT-CIT-2026C', 300, 30, 'Tube', 1800000000, 'Cabinet A-3', 'ACTIVE');\n"
       "INSERT OR IGNORE INTO inventory_items (id, name, batch_number, quantity, reorder_level, unit, expiration_date, location, status) "
       "VALUES (4, 'Grey Fluoride/Oxalate Tube (Glucose/Lactate)', 'LOT-GLU-2026D', 300, 30, 'Tube', 1800000000, 'Cabinet A-4', 'ACTIVE');\n"
       "INSERT OR IGNORE INTO inventory_items (id, name, batch_number, quantity, reorder_level, unit, expiration_date, location, status) "
       "VALUES (5, 'Sterile Specimen Container (Urine/Stool/Microscopy)', 'LOT-CUP-2026E', 400, 40, 'Container', 1800000000, 'Cabinet B-1', 'ACTIVE');"},
      {32, "Add Quality Control (QC) system with Levey-Jennings and Westgard multi-rules",
       "CREATE TABLE IF NOT EXISTS qc_lots (\n"
       "    id INTEGER PRIMARY KEY AUTOINCREMENT,\n"
       "    test_code TEXT NOT NULL,\n"
       "    control_name TEXT NOT NULL,\n"
       "    lot_number TEXT NOT NULL,\n"
       "    level INTEGER NOT NULL DEFAULT 1,\n"
       "    target_mean REAL NOT NULL,\n"
       "    target_sd REAL NOT NULL,\n"
       "    unit TEXT NOT NULL DEFAULT '',\n"
       "    expiration_date TEXT,\n"
       "    is_active INTEGER NOT NULL DEFAULT 1,\n"
       "    created_at INTEGER NOT NULL\n"
       ");\n"
       "CREATE INDEX IF NOT EXISTS idx_qc_lots_test ON qc_lots(test_code, is_active);\n"
       "CREATE TABLE IF NOT EXISTS qc_runs (\n"
       "    id INTEGER PRIMARY KEY AUTOINCREMENT,\n"
       "    lot_id INTEGER NOT NULL REFERENCES qc_lots(id) ON DELETE CASCADE,\n"
       "    value REAL NOT NULL,\n"
       "    z_score REAL NOT NULL,\n"
       "    status TEXT NOT NULL DEFAULT 'PASS',\n"
       "    violated_rules TEXT DEFAULT '',\n"
       "    operator TEXT NOT NULL,\n"
       "    corrective_action TEXT DEFAULT '',\n"
       "    run_time INTEGER NOT NULL\n"
       ");\n"
       "CREATE INDEX IF NOT EXISTS idx_qc_runs_lot ON qc_runs(lot_id, run_time);\n"
       "INSERT OR IGNORE INTO qc_lots (id, test_code, control_name, lot_number, level, target_mean, target_sd, unit, expiration_date, is_active, created_at) "
       "VALUES (1, 'GLU', 'Bio-Rad Liquichek Normal Glucose', 'LOT-GLU-L1-2026', 1, 95.0, 3.5, 'mg/dL', '2027-12-31', 1, 1700000000);\n"
       "INSERT OR IGNORE INTO qc_lots (id, test_code, control_name, lot_number, level, target_mean, target_sd, unit, expiration_date, is_active, created_at) "
       "VALUES (2, 'GLU', 'Bio-Rad Liquichek High Glucose', 'LOT-GLU-L2-2026', 2, 240.0, 8.0, 'mg/dL', '2027-12-31', 1, 1700000000);\n"
       "INSERT OR IGNORE INTO qc_lots (id, test_code, control_name, lot_number, level, target_mean, target_sd, unit, expiration_date, is_active, created_at) "
       "VALUES (3, 'ALT', 'Human Humatrol Normal ALT/SGPT', 'LOT-ALT-N-2026', 1, 32.0, 2.2, 'U/L', '2027-12-31', 1, 1700000000);\n"
       "INSERT OR IGNORE INTO qc_lots (id, test_code, control_name, lot_number, level, target_mean, target_sd, unit, expiration_date, is_active, created_at) "
       "VALUES (4, 'ALT', 'Human Humatrol Abnormal ALT/SGPT', 'LOT-ALT-P-2026', 2, 110.0, 6.5, 'U/L', '2027-12-31', 1, 1700000000);\n"
       "INSERT OR IGNORE INTO qc_lots (id, test_code, control_name, lot_number, level, target_mean, target_sd, unit, expiration_date, is_active, created_at) "
       "VALUES (5, 'HB', 'Mindray CBC Control Normal Hemoglobin', 'LOT-CBC-N-2026', 1, 13.5, 0.4, 'g/dL', '2027-12-31', 1, 1700000000);\n"
       "INSERT OR IGNORE INTO qc_runs (id, lot_id, value, z_score, status, violated_rules, operator, corrective_action, run_time) VALUES "
       "(1, 1, 94.8, -0.06, 'PASS', '', 'admin', '', 1700001000),\n"
       "(2, 1, 96.2, 0.34, 'PASS', '', 'admin', '', 1700087400),\n"
       "(3, 1, 93.9, -0.31, 'PASS', '', 'admin', '', 1700173800),\n"
       "(4, 1, 95.5, 0.14, 'PASS', '', 'admin', '', 1700260200),\n"
       "(5, 1, 102.5, 2.14, 'WARNING', '1_2s', 'admin', 'Inspected photometer cuvette', 1700346600),\n"
       "(6, 1, 95.1, 0.03, 'PASS', '', 'admin', '', 1700433000),\n"
       "(7, 1, 94.2, -0.23, 'PASS', '', 'admin', '', 1700519400);"},
      {33, "Add Analyzer Interfacing & ASTM/HL7 Staging Inbox",
       "CREATE TABLE IF NOT EXISTS analyzer_devices (\n"
       "    id INTEGER PRIMARY KEY AUTOINCREMENT,\n"
       "    name TEXT NOT NULL UNIQUE,\n"
       "    model TEXT NOT NULL,\n"
       "    protocol TEXT NOT NULL DEFAULT 'ASTM',\n"
       "    connection_type TEXT NOT NULL DEFAULT 'TCP',\n"
       "    host_ip TEXT DEFAULT '127.0.0.1',\n"
       "    port INTEGER DEFAULT 5100,\n"
       "    com_port TEXT DEFAULT 'COM1',\n"
       "    baud_rate INTEGER DEFAULT 9600,\n"
       "    is_enabled INTEGER NOT NULL DEFAULT 1,\n"
       "    status TEXT NOT NULL DEFAULT 'LISTENING',\n"
       "    last_heartbeat INTEGER DEFAULT 0\n"
       ");\n"
       "CREATE TABLE IF NOT EXISTS analyzer_inbox (\n"
       "    id INTEGER PRIMARY KEY AUTOINCREMENT,\n"
       "    analyzer_name TEXT NOT NULL,\n"
       "    sample_barcode TEXT NOT NULL,\n"
       "    test_code TEXT NOT NULL,\n"
       "    result_value TEXT NOT NULL,\n"
       "    unit TEXT DEFAULT '',\n"
       "    flag TEXT DEFAULT 'N',\n"
       "    raw_packet TEXT DEFAULT '',\n"
       "    received_at INTEGER NOT NULL,\n"
       "    status TEXT NOT NULL DEFAULT 'PENDING',\n"
       "    order_id INTEGER DEFAULT 0\n"
       ");\n"
       "CREATE INDEX IF NOT EXISTS idx_analyzer_inbox_barcode ON analyzer_inbox(sample_barcode, status);\n"
       "INSERT OR IGNORE INTO analyzer_devices (id, name, model, protocol, connection_type, host_ip, port, is_enabled, status) "
       "VALUES (1, 'Mindray BC-5000', 'BC-5000 5-Part Hematology', 'ASTM', 'TCP', '192.168.1.150', 5100, 1, 'LISTENING');\n"
       "INSERT OR IGNORE INTO analyzer_devices (id, name, model, protocol, connection_type, host_ip, port, is_enabled, status) "
       "VALUES (2, 'Sysmex XP-300', 'XP-300 Automated Hematology', 'ASTM', 'TCP', '192.168.1.151', 5101, 1, 'LISTENING');\n"
       "INSERT OR IGNORE INTO analyzer_devices (id, name, model, protocol, connection_type, host_ip, port, is_enabled, status) "
       "VALUES (3, 'Dirui CS-T240', 'CS-T240 Auto-Chemistry Analyzer', 'ASTM', 'TCP', '192.168.1.152', 5102, 1, 'LISTENING');"},
      {34, "Add B2B Partner Management, Custom Pricing Rules, Ledger Transactions, and Home Visits",
       "CREATE TABLE IF NOT EXISTS b2b_clients (\n"
       "    id INTEGER PRIMARY KEY AUTOINCREMENT,\n"
       "    client_code TEXT UNIQUE NOT NULL,\n"
       "    name_ar TEXT NOT NULL,\n"
       "    name_en TEXT NOT NULL,\n"
       "    client_type TEXT NOT NULL,\n"
       "    contact_person TEXT DEFAULT '',\n"
       "    phone TEXT DEFAULT '',\n"
       "    whatsapp TEXT DEFAULT '',\n"
       "    email TEXT DEFAULT '',\n"
       "    address TEXT DEFAULT '',\n"
       "    tax_registration TEXT DEFAULT '',\n"
       "    pricing_model TEXT DEFAULT 'CUSTOM_PRICE',\n"
       "    default_discount_pct REAL DEFAULT 0.0,\n"
       "    default_commission_pct REAL DEFAULT 0.0,\n"
       "    credit_limit REAL DEFAULT 0.0,\n"
       "    payment_terms TEXT DEFAULT 'MONTHLY',\n"
       "    current_balance REAL DEFAULT 0.0,\n"
       "    is_active INTEGER DEFAULT 1,\n"
       "    notes TEXT DEFAULT '',\n"
       "    created_at INTEGER NOT NULL,\n"
       "    updated_at INTEGER NOT NULL\n"
       ");\n"
       "CREATE INDEX IF NOT EXISTS idx_b2b_clients_type ON b2b_clients(client_type, is_active);\n"
       "CREATE TABLE IF NOT EXISTS b2b_price_rules (\n"
       "    id INTEGER PRIMARY KEY AUTOINCREMENT,\n"
       "    b2b_client_id INTEGER NOT NULL REFERENCES b2b_clients(id) ON DELETE CASCADE,\n"
       "    item_type TEXT NOT NULL,\n"
       "    item_id INTEGER NOT NULL,\n"
       "    custom_price REAL NOT NULL,\n"
       "    commission_amount REAL DEFAULT 0.0,\n"
       "    commission_pct REAL DEFAULT 0.0,\n"
       "    is_active INTEGER DEFAULT 1,\n"
       "    updated_at INTEGER NOT NULL,\n"
       "    UNIQUE(b2b_client_id, item_type, item_id)\n"
       ");\n"
       "CREATE INDEX IF NOT EXISTS idx_b2b_price_rules_client ON b2b_price_rules(b2b_client_id);\n"
       "CREATE TABLE IF NOT EXISTS b2b_transactions (\n"
       "    id INTEGER PRIMARY KEY AUTOINCREMENT,\n"
       "    transaction_id TEXT UNIQUE NOT NULL,\n"
       "    b2b_client_id INTEGER NOT NULL REFERENCES b2b_clients(id),\n"
       "    order_id TEXT DEFAULT '',\n"
       "    transaction_type TEXT NOT NULL,\n"
       "    debit REAL DEFAULT 0.0,\n"
       "    credit REAL DEFAULT 0.0,\n"
       "    running_balance REAL NOT NULL,\n"
       "    payment_method TEXT DEFAULT '',\n"
       "    reference_no TEXT DEFAULT '',\n"
       "    notes TEXT DEFAULT '',\n"
       "    recorded_by TEXT NOT NULL,\n"
       "    created_at INTEGER NOT NULL\n"
       ");\n"
       "CREATE INDEX IF NOT EXISTS idx_b2b_tx_client ON b2b_transactions(b2b_client_id, created_at);\n"
       "CREATE TABLE IF NOT EXISTS home_visit_bookings (\n"
       "    id INTEGER PRIMARY KEY AUTOINCREMENT,\n"
       "    visit_code TEXT UNIQUE NOT NULL,\n"
       "    patient_name TEXT NOT NULL,\n"
       "    patient_phone TEXT NOT NULL,\n"
       "    patient_address TEXT NOT NULL,\n"
       "    landmark TEXT DEFAULT '',\n"
       "    scheduled_date TEXT NOT NULL,\n"
       "    scheduled_time_slot TEXT NOT NULL,\n"
       "    requested_tests TEXT NOT NULL,\n"
       "    assigned_phlebotomist TEXT DEFAULT '',\n"
       "    visit_fee REAL DEFAULT 0.0,\n"
       "    status TEXT DEFAULT 'PENDING',\n"
       "    order_id TEXT DEFAULT '',\n"
       "    notes TEXT DEFAULT '',\n"
       "    created_at INTEGER NOT NULL,\n"
       "    updated_at INTEGER NOT NULL\n"
       ");\n"
       "CREATE INDEX IF NOT EXISTS idx_home_visits_date ON home_visit_bookings(scheduled_date, status);\n"
       "INSERT OR IGNORE INTO b2b_clients (id, client_code, name_ar, name_en, client_type, contact_person, phone, default_discount_pct, default_commission_pct, payment_terms, created_at, updated_at) "
       "VALUES (1, 'HOSP-001', 'مستشفى الأمل التخصصي', 'Al-Amal Specialized Hospital', 'HOSPITAL', 'Dr. Mahmoud Fawzy', '01012345678', 20.0, 0.0, 'MONTHLY', 1700000000, 1700000000);\n"
       "INSERT OR IGNORE INTO b2b_clients (id, client_code, name_ar, name_en, client_type, contact_person, phone, default_discount_pct, default_commission_pct, payment_terms, created_at, updated_at) "
       "VALUES (2, 'CLN-002', 'مجمع عيادات النور التخصصية', 'El-Nour Medical Center', 'CLINIC', 'Dr. Salma Ezzat', '01123456789', 15.0, 0.0, 'NET_30', 1700000000, 1700000000);\n"
       "INSERT OR IGNORE INTO b2b_clients (id, client_code, name_ar, name_en, client_type, contact_person, phone, default_discount_pct, default_commission_pct, payment_terms, created_at, updated_at) "
       "VALUES (3, 'DOC-003', 'د. أحمد منصور (استشاري باطنة وسكر)', 'Dr. Ahmed Mansour (Internal Med)', 'DOCTOR', 'Dr. Ahmed Mansour', '01234567890', 0.0, 15.0, 'MONTHLY', 1700000000, 1700000000);\n"
       "INSERT OR IGNORE INTO b2b_clients (id, client_code, name_ar, name_en, client_type, contact_person, phone, default_discount_pct, default_commission_pct, payment_terms, created_at, updated_at) "
       "VALUES (4, 'LAB-004', 'معمل الشروق الشريك (Outsource)', 'Al-Shorouk Lab Partner', 'LAB_PARTNER', 'Chem. Tarek Adel', '01512345678', 0.0, 0.0, 'WEEKLY', 1700000000, 1700000000);"},
      {35, "Add price snapshot to order_items for immutable order test pricing",
       "ALTER TABLE order_items ADD COLUMN price REAL DEFAULT 0.0;"}
  };
  return migrations;
}

int Database::getCurrentSchemaVersion() {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  if (!isOpen_ || db_ == nullptr) {
    return 0;
  }
  sqlite3_stmt *stmt = nullptr;
  const char *sql = "SELECT COALESCE(MAX(version), 0) FROM schema_migrations;";
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    return 0;
  }
  auto handle = makeStatement(stmt);
  int version = 0;
  if (sqlite3_step(handle.get()) == SQLITE_ROW) {
    version = sqlite3_column_int(handle.get(), 0);
  }
  return version;
}

bool Database::applyMigration(const Migration &migration) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  char *errMsg = nullptr;
  if (sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr, &errMsg) !=
      SQLITE_OK) {
    sqlite3_free(errMsg);
    return false;
  }

  // Skip entries where every non-empty line is a comment (baseline marker).
  // The simple `find("--") == 0` check was insufficient: it also skipped
  // migrations that start with a comment but contain real SQL on later lines.
  auto allLinesAreComments = [](const std::string &sql) {
    std::istringstream ss(sql);
    std::string line;
    while (std::getline(ss, line)) {
      // Trim leading whitespace
      const auto first = line.find_first_not_of(" \t\r\n");
      if (first == std::string::npos) continue;  // blank line â€” skip
      if (line.compare(first, 2, "--") != 0) return false;  // real SQL found
    }
    return true;
  };
  const bool isCommentOnly = migration.sql.empty() || allLinesAreComments(migration.sql);

  if (!isCommentOnly) {
    // For ALTER TABLE ADD COLUMN: check via PRAGMA first to ensure idempotency.
    // This avoids relying on SQLite error codes and makes re-runs safe.
    std::string tblName, colName;
    const bool isAddColumn =
        parseAlterTableAddColumn(migration.sql, tblName, colName);
    const bool skipSql =
        isAddColumn && columnExists(db_, tblName, colName);

    if (skipSql) {
      LOG_INFO("[Migration] Column {}.{} already exists â€” skipping ALTER TABLE",
               tblName, colName);
    } else {
      if (sqlite3_exec(db_, migration.sql.c_str(), nullptr, nullptr, &errMsg) !=
          SQLITE_OK) {
        const std::string error = errMsg ? errMsg : "Unknown error";
        sqlite3_free(errMsg);
        sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        LOG_ERROR("[Migration] SQL error in migration {}: {}", migration.version,
                  error);
        return false;
      }
    }
  }

  // Record the migration
  sqlite3_stmt *stmt = nullptr;
  const char *insertSql =
      "INSERT INTO schema_migrations (version, description) VALUES (?, ?);";
  if (sqlite3_prepare_v2(db_, insertSql, -1, &stmt, nullptr) != SQLITE_OK) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }
  auto handle = makeStatement(stmt);
  sqlite3_bind_int(handle.get(), 1, migration.version);
  sqlite3_bind_text(handle.get(), 2, migration.description.c_str(), -1,
                    SQLITE_TRANSIENT);
  const bool ok = (sqlite3_step(handle.get()) == SQLITE_DONE);

  if (!ok) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  const int commitRc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, nullptr);
  if (commitRc != SQLITE_OK) {
    setError("Migration COMMIT fehlgeschlagen: " + std::string(sqlite3_errmsg(db_)));
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }
  return true;
}

bool Database::runMigrations() {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  const int currentVersion = getCurrentSchemaVersion();
  const auto &migrations = getMigrations();

  for (const auto &migration : migrations) {
    if (migration.version <= currentVersion) {
      continue;
    }
    LOG_INFO("[Migration] Applying migration {}: {}", migration.version, migration.description);
    if (!applyMigration(migration)) {
      LOG_ERROR("[Migration] ERROR: Migration {} failed", migration.version);
      return false;
    }
    // Post-migration C++ hooks
    if (migration.version == 7) {
      // Back-populate key_hash for rows that were created before this migration
      if (sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr, nullptr) != SQLITE_OK) {
        LOG_ERROR("[Migration] ERROR: Could not start transaction for migration 7 hook");
        return false;
      }
      const char *selectSql =
          "SELECT key FROM api_keys WHERE key_hash = '' OR key_hash IS NULL;";
      sqlite3_stmt *rawSel = nullptr;
      if (sqlite3_prepare_v2(db_, selectSql, -1, &rawSel, nullptr) != SQLITE_OK) {
        sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        LOG_ERROR("[Migration] ERROR: Could not prepare select for migration 7 hook");
        return false;
      }
      auto selHandle = makeStatement(rawSel);
      std::vector<std::string> keysToHash;
      while (sqlite3_step(selHandle.get()) == SQLITE_ROW) {
        keysToHash.emplace_back(columnText(selHandle.get(), 0));
      }
      selHandle.reset();
      for (const auto &k : keysToHash) {
        const std::string hash = sha256Hex(k);
        const char *updSql = "UPDATE api_keys SET key_hash = ? WHERE key = ?;";
        sqlite3_stmt *rawUpd = nullptr;
        if (sqlite3_prepare_v2(db_, updSql, -1, &rawUpd, nullptr) != SQLITE_OK) {
          sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
          LOG_ERROR("[Migration] ERROR: Could not prepare update for migration 7 hook");
          return false;
        }
        auto updHandle = makeStatement(rawUpd);
        sqlite3_bind_text(updHandle.get(), 1, hash.c_str(), -1, SQLITE_TRANSIENT);
        sqlite3_bind_text(updHandle.get(), 2, k.c_str(), -1, SQLITE_TRANSIENT);
        if (sqlite3_step(updHandle.get()) != SQLITE_DONE) {
          sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
          LOG_ERROR("[Migration] ERROR: Failed to update key_hash in migration 7 hook");
          return false;
        }
      }
      if (sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, nullptr) != SQLITE_OK) {
        sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        LOG_ERROR("[Migration] ERROR: Could not commit migration 7 hook");
        return false;
      }
    }
    if (migration.version == 25) {
      if (!columnExists(db_, "users", "can_sign_clinical_reports")) {
        char *alterErr = nullptr;
        if (sqlite3_exec(db_, "ALTER TABLE users ADD COLUMN can_sign_clinical_reports INTEGER NOT NULL DEFAULT 0;", nullptr, nullptr, &alterErr) != SQLITE_OK) {
          LOG_ERROR("[Migration] ERROR adding can_sign_clinical_reports to users: {}", alterErr ? alterErr : "unknown");
          sqlite3_free(alterErr);
          return false;
        }
      }
      if (!columnExists(db_, "users", "clinical_title")) {
        char *alterErr = nullptr;
        if (sqlite3_exec(db_, "ALTER TABLE users ADD COLUMN clinical_title TEXT DEFAULT '';", nullptr, nullptr, &alterErr) != SQLITE_OK) {
          LOG_ERROR("[Migration] ERROR adding clinical_title to users: {}", alterErr ? alterErr : "unknown");
          sqlite3_free(alterErr);
          return false;
        }
      }
    }
    if (migration.version == 34) {
      if (!columnExists(db_, "orders", "b2b_client_id")) {
        char *alterErr = nullptr;
        if (sqlite3_exec(db_, "ALTER TABLE orders ADD COLUMN b2b_client_id INTEGER DEFAULT 0;", nullptr, nullptr, &alterErr) != SQLITE_OK) {
          LOG_ERROR("[Migration] ERROR adding b2b_client_id to orders: {}", alterErr ? alterErr : "unknown");
          sqlite3_free(alterErr);
        }
      }
      if (!columnExists(db_, "orders", "b2b_commission_amount")) {
        char *alterErr = nullptr;
        if (sqlite3_exec(db_, "ALTER TABLE orders ADD COLUMN b2b_commission_amount REAL DEFAULT 0.0;", nullptr, nullptr, &alterErr) != SQLITE_OK) {
          LOG_ERROR("[Migration] ERROR adding b2b_commission_amount to orders: {}", alterErr ? alterErr : "unknown");
          sqlite3_free(alterErr);
        }
      }
    }
  }
  return true;
}

// ---------------------------------------------------------------------------

bool Database::close() {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_ || db_ == nullptr) {
    return true;
  }

  int rc = sqlite3_close(db_);
  if (rc != SQLITE_OK) {
    setError("Fehler beim SchlieÃŸen der Datenbank: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }

  db_ = nullptr;
  isOpen_ = false;
  return true;
}

bool Database::initializeSchema() {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  const char *createTableSQL = R"(
        CREATE TABLE IF NOT EXISTS schema_migrations (
            version     INTEGER PRIMARY KEY,
            description TEXT    NOT NULL,
            applied_at  TEXT    NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS patients (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            patient_id TEXT NOT NULL UNIQUE,
            name_ar TEXT,
            name_en TEXT,
            sex TEXT NOT NULL,
            date_of_birth TEXT,
            phone TEXT,
            address TEXT,
            referring_physician TEXT,
            notes TEXT,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL DEFAULT 0
        );

        CREATE INDEX IF NOT EXISTS idx_patient_id ON patients(patient_id);
        CREATE INDEX IF NOT EXISTS idx_patient_name_ar ON patients(name_ar);
        CREATE INDEX IF NOT EXISTS idx_patient_name_en ON patients(name_en);
        CREATE INDEX IF NOT EXISTS idx_patient_phone ON patients(phone);
        CREATE INDEX IF NOT EXISTS idx_patient_created_at ON patients(created_at DESC);

        CREATE TABLE IF NOT EXISTS visits (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            visit_id TEXT NOT NULL UNIQUE,
            patient_id INTEGER NOT NULL,
            visit_date INTEGER NOT NULL,
            physician TEXT,
            notes TEXT,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL DEFAULT 0,
            FOREIGN KEY(patient_id) REFERENCES patients(id)
        );

        CREATE INDEX IF NOT EXISTS idx_visit_id ON visits(visit_id);
        CREATE INDEX IF NOT EXISTS idx_visit_patient_id ON visits(patient_id);
        CREATE INDEX IF NOT EXISTS idx_visit_date ON visits(visit_date);

        CREATE TABLE IF NOT EXISTS samples (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            sample_id TEXT NOT NULL UNIQUE,
            patient_id TEXT NOT NULL,
            visit_id INTEGER,
            patient_name TEXT,
            description TEXT,
            status TEXT NOT NULL,
            registration_date INTEGER NOT NULL,
            updated_at INTEGER NOT NULL DEFAULT 0,
            FOREIGN KEY(visit_id) REFERENCES visits(id)
        );

        CREATE INDEX IF NOT EXISTS idx_sample_id ON samples(sample_id);
        CREATE INDEX IF NOT EXISTS idx_patient_id ON samples(patient_id);
        CREATE INDEX IF NOT EXISTS idx_sample_registration_date ON samples(registration_date);
        CREATE INDEX IF NOT EXISTS idx_sample_status_regdate ON samples(status, registration_date);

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
            notes TEXT,
            FOREIGN KEY(sample_id) REFERENCES samples(sample_id)
        );

        CREATE INDEX IF NOT EXISTS idx_order_id ON orders(order_id);
        CREATE INDEX IF NOT EXISTS idx_order_sample_id ON orders(sample_id);
        CREATE INDEX IF NOT EXISTS idx_order_status ON orders(status);
        CREATE INDEX IF NOT EXISTS idx_order_requested_date ON orders(requested_date);
        CREATE INDEX IF NOT EXISTS idx_order_status_requested_date ON orders(status, requested_date);
        CREATE INDEX IF NOT EXISTS idx_order_priority_requested_date ON orders(priority, requested_date);

        CREATE TABLE IF NOT EXISTS test_results (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            result_id TEXT NOT NULL UNIQUE,
            order_id INTEGER NOT NULL,
            test_definition_id INTEGER NOT NULL,
            value TEXT,
            unit TEXT,
            reference_range TEXT,
            reference_low REAL DEFAULT 0.0,
            reference_high REAL DEFAULT 0.0,
            status TEXT NOT NULL DEFAULT 'PENDING',
            flag TEXT NOT NULL DEFAULT 'UNDEFINED',
            measured_date INTEGER NOT NULL DEFAULT 0,
            measured_by TEXT,
            comment TEXT,
            FOREIGN KEY(order_id) REFERENCES orders(id),
            FOREIGN KEY(test_definition_id) REFERENCES test_definitions(id)
        );

        CREATE INDEX IF NOT EXISTS idx_result_id ON test_results(result_id);
        CREATE INDEX IF NOT EXISTS idx_result_order_id ON test_results(order_id);
        CREATE INDEX IF NOT EXISTS idx_result_order_status ON test_results(order_id, status);
        CREATE INDEX IF NOT EXISTS idx_result_status ON test_results(status);
        CREATE INDEX IF NOT EXISTS idx_test_results_flag ON test_results(flag);
        CREATE INDEX IF NOT EXISTS idx_result_measured_date ON test_results(measured_date);
        CREATE INDEX IF NOT EXISTS idx_result_status_measured_date ON test_results(status, measured_date);

        CREATE TABLE IF NOT EXISTS audit_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            action TEXT NOT NULL,
            entity TEXT NOT NULL,
            entity_id TEXT,
            user TEXT,
            timestamp INTEGER NOT NULL,
            details TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_log(timestamp);
        CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_log(entity, entity_id);
        CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_log(user);

        CREATE TABLE IF NOT EXISTS retention_settings (
            key TEXT PRIMARY KEY,
            value INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL,
            active INTEGER NOT NULL DEFAULT 1,
            must_change_password INTEGER NOT NULL DEFAULT 0,
            last_login INTEGER,
            created_date INTEGER NOT NULL,
            full_name TEXT,
            email TEXT,
            can_sign_clinical_reports INTEGER NOT NULL DEFAULT 0,
            clinical_title TEXT DEFAULT '',
            avatar TEXT DEFAULT ''
        );

        CREATE INDEX IF NOT EXISTS idx_user_username ON users(username);
        CREATE INDEX IF NOT EXISTS idx_user_role ON users(role);
        CREATE INDEX IF NOT EXISTS idx_user_active ON users(active);

        CREATE TABLE IF NOT EXISTS roles (
            name TEXT PRIMARY KEY,
            description TEXT
        );

        CREATE TABLE IF NOT EXISTS role_permissions (
            role_name TEXT NOT NULL,
            permission TEXT NOT NULL,
            PRIMARY KEY (role_name, permission),
            FOREIGN KEY(role_name) REFERENCES roles(name) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS auth_config (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS api_keys (
            key TEXT PRIMARY KEY,
            active INTEGER NOT NULL DEFAULT 1,
            created_date INTEGER NOT NULL,
            role TEXT NOT NULL DEFAULT 'OPERATOR'
        );

        CREATE TABLE IF NOT EXISTS ldap_directory (
            username TEXT PRIMARY KEY,
            password_hash TEXT NOT NULL,
            active INTEGER NOT NULL DEFAULT 1,
            mfa_required INTEGER NOT NULL DEFAULT 0,
            mfa_secret TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS user_mfa (
            username TEXT PRIMARY KEY,
            mfa_required INTEGER NOT NULL DEFAULT 0,
            mfa_secret TEXT NOT NULL DEFAULT '',
            FOREIGN KEY(username) REFERENCES users(username) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS role_mfa (
            role_name TEXT PRIMARY KEY,
            mfa_required INTEGER NOT NULL DEFAULT 0,
            FOREIGN KEY(role_name) REFERENCES roles(name) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            username TEXT NOT NULL,
            method TEXT NOT NULL,
            login_ts INTEGER NOT NULL,
            logout_ts INTEGER,
            details TEXT NOT NULL DEFAULT '',
            FOREIGN KEY(user_id) REFERENCES users(id)
        );

        CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
        CREATE INDEX IF NOT EXISTS idx_sessions_login_ts ON sessions(login_ts);
        CREATE INDEX IF NOT EXISTS idx_sessions_active_user
            ON sessions(user_id) WHERE logout_ts IS NULL;
    )";

  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, createTableSQL, nullptr, nullptr, &errMsg);

  if (rc != SQLITE_OK) {
    std::string error =
        "SQL-Fehler beim Erstellen des Schemas: " + std::string(errMsg);
    sqlite3_free(errMsg);
    setError(error);
    return false;
  }

  // Migration: add must_change_password column to existing databases
  {
    const char *alterSQL = "ALTER TABLE users ADD COLUMN must_change_password "
                           "INTEGER NOT NULL DEFAULT 0;";
    char *alterErr = nullptr;
    (void)sqlite3_exec(db_, alterSQL, nullptr, nullptr, &alterErr);
    sqlite3_free(alterErr);
  }

  // Migration: add updated_at column to samples (v0.8)
  {
    const char *alterSQL = "ALTER TABLE samples ADD COLUMN "
                           "updated_at INTEGER NOT NULL DEFAULT 0;";
    char *alterErr = nullptr;
    (void)sqlite3_exec(db_, alterSQL, nullptr, nullptr, &alterErr);
    sqlite3_free(alterErr);
  }
  // Back-fill: use registration_date for rows created before v0.8
  {
    const char *backfillSQL =
        "UPDATE samples SET updated_at = registration_date WHERE updated_at = 0;";
    char *bfErr = nullptr;
    (void)sqlite3_exec(db_, backfillSQL, nullptr, nullptr, &bfErr);
    sqlite3_free(bfErr);
  }

  // Migration: add role column to api_keys (v0.8)
  {
    const char *alterSQL = "ALTER TABLE api_keys ADD COLUMN "
                           "role TEXT NOT NULL DEFAULT 'OPERATOR';";
    char *alterErr = nullptr;
    (void)sqlite3_exec(db_, alterSQL, nullptr, nullptr, &alterErr);
    sqlite3_free(alterErr);
  }

  const char *seedRolesSQL = R"(
        INSERT OR IGNORE INTO roles (name, description)
        VALUES ('Administrator', 'Vollzugriff'),
               ('Operator', 'Standardzugriff'),
               ('Betrachter', 'Lesezugriff');
    )";
  rc = sqlite3_exec(db_, seedRolesSQL, nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    std::string error =
        "SQL-Fehler beim Initialisieren der Rollen: " + std::string(errMsg);
    sqlite3_free(errMsg);
    setError(error);
    return false;
  }

  const char *seedAuthConfigSQL = R"(
        INSERT OR IGNORE INTO auth_config (key, value)
        VALUES ('ldap_enabled', '0');
    )";
  rc = sqlite3_exec(db_, seedAuthConfigSQL, nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    std::string error =
        "SQL-Fehler beim Initialisieren der Auth-Konfiguration: " +
        std::string(errMsg);
    sqlite3_free(errMsg);
    setError(error);
    return false;
  }

  const char *seedRetentionSQL = R"(
        INSERT OR IGNORE INTO retention_settings (key, value)
        VALUES ('audit_log_days', 180);
    )";
  rc = sqlite3_exec(db_, seedRetentionSQL, nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    std::string error =
        "SQL-Fehler beim Initialisieren der Retention-Konfiguration: " +
        std::string(errMsg);
    sqlite3_free(errMsg);
    setError(error);
    return false;
  }

  // Seed default admin on fresh DB â€” wrapped in try/catch for RNG failures.
  try {
    const char *countSQL = "SELECT COUNT(*) FROM users;";
    sqlite3_stmt *cRaw = nullptr;
    if (sqlite3_prepare_v2(db_, countSQL, -1, &cRaw, nullptr) != SQLITE_OK) {
      LOG_WARN("[WARNING] Default admin check failed: {} â€” run create_admin tool manually.", sqlite3_errmsg(db_));
    } else {
      auto cStmt = makeStatement(cRaw);
      if (sqlite3_step(cStmt.get()) == SQLITE_ROW &&
          sqlite3_column_int(cStmt.get(), 0) == 0) {
        const std::string hash = core::User::hashPassword("admin");
        const std::string role = core::User::roleToString(core::User::Role::ADMIN);
        const std::time_t now = std::time(nullptr);
        const char *insertSQL = R"(
            INSERT OR IGNORE INTO users
                (username, password_hash, role, active, created_date, last_login, full_name, email, must_change_password)
            VALUES (?, ?, ?, 1, ?, 0, '', '', 0);
        )";
        sqlite3_stmt *iRaw = nullptr;
        if (sqlite3_prepare_v2(db_, insertSQL, -1, &iRaw, nullptr) != SQLITE_OK) {
          LOG_WARN("[WARNING] Default admin INSERT failed: {} — run create_admin tool manually.", sqlite3_errmsg(db_));
        } else {
          auto iStmt = makeStatement(iRaw);
          sqlite3_bind_text(iStmt.get(), 1, "admin", -1, SQLITE_TRANSIENT);
          sqlite3_bind_text(iStmt.get(), 2, hash.c_str(), -1, SQLITE_TRANSIENT);
          sqlite3_bind_text(iStmt.get(), 3, role.c_str(), -1, SQLITE_TRANSIENT);
          sqlite3_bind_int64(iStmt.get(), 4, static_cast<sqlite3_int64>(now));
          if (sqlite3_step(iStmt.get()) == SQLITE_DONE) {
            LOG_WARN("[WARNING] Default admin created (admin/admin).");
          } else {
            LOG_WARN("[WARNING] Default admin INSERT step failed — run create_admin tool manually.");
          }
        }
      }
    }
  } catch (const std::exception &e) {
    LOG_WARN("[WARNING] Default admin seeding failed: {} — run create_admin tool manually.", e.what());
  }

  LOG_INFO("Datenbankschema erfolgreich initialisiert");
  const bool ok = runMigrations();
  ensureAdminAccount();
  return ok;
}

void Database::ensureAdminAccount() {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  if (!isOpen_ || db_ == nullptr) {
    return;
  }

  // Check if users table exists first
  const char *tableCheckSql = "SELECT name FROM sqlite_master WHERE type='table' AND name='users' LIMIT 1;";
  sqlite3_stmt *tblStmt = nullptr;
  if (sqlite3_prepare_v2(db_, tableCheckSql, -1, &tblStmt, nullptr) != SQLITE_OK) {
    return;
  }
  auto tblHandle = makeStatement(tblStmt);
  if (sqlite3_step(tblHandle.get()) != SQLITE_ROW) {
    return; // Schema not initialized yet
  }

  const std::time_t now = std::time(nullptr);

  // 1. Check if 'admin' exists
  const char *checkSql = "SELECT id, password_hash, active FROM users WHERE username = 'admin' COLLATE NOCASE LIMIT 1;";
  sqlite3_stmt *stmtRaw = nullptr;
  if (sqlite3_prepare_v2(db_, checkSql, -1, &stmtRaw, nullptr) != SQLITE_OK) {
    return;
  }
  auto stmt = makeStatement(stmtRaw);
  int rc = sqlite3_step(stmt.get());

  if (rc == SQLITE_ROW) {
    const int adminId = sqlite3_column_int(stmt.get(), 0);
    const std::string storedHash = columnText(stmt.get(), 1);
    const int isActive = sqlite3_column_int(stmt.get(), 2);

    bool isHashValid = false;
    // PBKDF2 format: pbkdf2_sha256$<iterations>$<salt_b64>$<hash_b64>
    if (storedHash.size() > 20 && storedHash.rfind("pbkdf2_sha256$", 0) == 0) {
      int dollarCount = 0;
      for (char c : storedHash) {
        if (c == '$') dollarCount++;
      }
      if (dollarCount == 3) {
        isHashValid = true;
      }
    }

    if (!isHashValid || isActive == 0) {
      LOG_WARN("[Auth] Malformed or deactivated admin account detected (hash_valid: {}, active: {}). Self-healing admin account...", isHashValid, isActive);
      const std::string newHash = core::User::hashPassword("admin");
      const char *repairSql = "UPDATE users SET password_hash = ?, active = 1, must_change_password = 0, role = 'Administrator' WHERE id = ?;";
      sqlite3_stmt *repRaw = nullptr;
      if (sqlite3_prepare_v2(db_, repairSql, -1, &repRaw, nullptr) == SQLITE_OK) {
        auto repStmt = makeStatement(repRaw);
        sqlite3_bind_text(repStmt.get(), 1, newHash.c_str(), -1, SQLITE_TRANSIENT);
        sqlite3_bind_int(repStmt.get(), 2, adminId);
        if (sqlite3_step(repStmt.get()) == SQLITE_DONE) {
          LOG_INFO("[Auth] Successfully restored default admin credentials (admin/admin).");
        }
      }
    }
  } else {
    // Admin user does not exist: create default admin
    LOG_INFO("[Auth] Creating default admin account (admin/admin)...");
    const std::string hash = core::User::hashPassword("admin");
    const std::string role = core::User::roleToString(core::User::Role::ADMIN);
    const char *insertSQL = R"(
        INSERT INTO users
            (username, password_hash, role, active, created_date, last_login, full_name, email, must_change_password, can_sign_clinical_reports, clinical_title)
        VALUES ('admin', ?, ?, 1, ?, 0, 'Dr. Admin ISIS', 'admin@isislab.local', 0, 1, 'Consultant Clinical Pathologist');
    )";
    sqlite3_stmt *iRaw = nullptr;
    if (sqlite3_prepare_v2(db_, insertSQL, -1, &iRaw, nullptr) == SQLITE_OK) {
      auto iStmt = makeStatement(iRaw);
      sqlite3_bind_text(iStmt.get(), 1, hash.c_str(), -1, SQLITE_TRANSIENT);
      sqlite3_bind_text(iStmt.get(), 2, role.c_str(), -1, SQLITE_TRANSIENT);
      sqlite3_bind_int64(iStmt.get(), 3, static_cast<sqlite3_int64>(now));
      if (sqlite3_step(iStmt.get()) == SQLITE_DONE) {
        LOG_INFO("[Auth] Default admin account successfully created.");
      }
    }
  }
}

Database::HealthStatus Database::getHealthStatus() {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  HealthStatus status;

  if (!isOpen_ || db_ == nullptr) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    status.dbOpen = false;
    status.schemaOk = false;
    return status;
  }

  status.dbOpen = true;

  auto tableExists = [&](const std::string &table) -> bool {
    const char *sql =
        "SELECT name FROM sqlite_master WHERE type='table' AND name=? LIMIT 1;";
    sqlite3_stmt *stmt = nullptr;
    int rc = sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr);
    if (rc != SQLITE_OK) {
      setError("SQL-Fehler bei Systemstatus: " +
               std::string(sqlite3_errmsg(db_)));
      return false;
    }
    auto handle = makeStatement(stmt);
    sqlite3_bind_text(stmt, 1, table.c_str(), -1, SQLITE_TRANSIENT);
    rc = sqlite3_step(stmt);
    return rc == SQLITE_ROW;
  };

  const std::vector<std::string> requiredTables = {
      "samples", "orders", "test_results", "audit_log", "users",
      "retention_settings", "patients", "visits"};

  for (const auto &table : requiredTables) {
    if (!tableExists(table)) {
      status.missingTables.push_back(table);
    }
  }

  status.schemaOk = status.missingTables.empty();
  return status;
}

// -----------------------------------------------------------------------
// Patients
// -----------------------------------------------------------------------

bool Database::createPatient(const core::Patient &patient,
                             const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr,
                        &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  const char *insertSQL = R"(
        INSERT INTO patients (patient_id, name_ar, name_en, sex, date_of_birth, phone, address, referring_physician, notes, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
    )";

  sqlite3_stmt *rawStmt = nullptr;
  rc = sqlite3_prepare_v2(db_, insertSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Fehler beim Vorbereiten des INSERT (Patient): " +
             std::string(_rbErr));
    return false;
  }
  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_text(stmt.get(), 1, patient.getPatientId().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 2, patient.getNameAr().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 3, patient.getNameEn().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 4, core::Patient::sexToString(patient.getSex()).c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 5, patient.getDateOfBirth().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 6, patient.getPhone().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 7, patient.getAddress().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 8, patient.getReferringPhysician().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 9, patient.getNotes().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt.get(), 10, patient.getCreatedAt());
  sqlite3_bind_int64(stmt.get(), 11, patient.getUpdatedAt());

  rc = sqlite3_step(stmt.get());
  if (rc != SQLITE_DONE) {
    const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Fehler beim AusfÃ¼hren des INSERT (Patient): " +
             std::string(_rbErr));
    return false;
  }

  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit der Transaktion (Patient): " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  if (!actor.empty()) {
    logAudit(core::AuditEntry{core::AuditEntry::ActionType::CREATE,
                              core::AuditEntry::EntityType::PATIENT,
                              patient.getPatientId(), actor, "Patient created"});
  }

  return true;
}

std::unique_ptr<core::Patient> Database::getPatient(int id) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return nullptr;
  }

  const char *sql = R"(
        SELECT id, patient_id, name_ar, name_en, sex, date_of_birth, phone, address, referring_physician, notes, created_at, updated_at
        FROM patients
        WHERE id = ?;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, sql, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("SQL Fehler: " + std::string(sqlite3_errmsg(db_)));
    return nullptr;
  }
  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_int(stmt.get(), 1, id);

  rc = sqlite3_step(stmt.get());
  if (rc == SQLITE_ROW) {
    auto patient = std::make_unique<core::Patient>();
    patient->setId(sqlite3_column_int(stmt.get(), 0));
    patient->setPatientId(
        reinterpret_cast<const char *>(sqlite3_column_text(stmt.get(), 1)));
    if (sqlite3_column_text(stmt.get(), 2))
      patient->setNameAr(
          reinterpret_cast<const char *>(sqlite3_column_text(stmt.get(), 2)));
    if (sqlite3_column_text(stmt.get(), 3))
      patient->setNameEn(
          reinterpret_cast<const char *>(sqlite3_column_text(stmt.get(), 3)));
    
    std::string sexStr;
    if (sqlite3_column_text(stmt.get(), 4))
        sexStr = reinterpret_cast<const char *>(sqlite3_column_text(stmt.get(), 4));
    patient->setSex(core::Patient::stringToSex(sexStr));
    
    if (sqlite3_column_text(stmt.get(), 5))
      patient->setDateOfBirth(
          reinterpret_cast<const char *>(sqlite3_column_text(stmt.get(), 5)));
    if (sqlite3_column_text(stmt.get(), 6))
      patient->setPhone(
          reinterpret_cast<const char *>(sqlite3_column_text(stmt.get(), 6)));
    if (sqlite3_column_text(stmt.get(), 7))
      patient->setAddress(
          reinterpret_cast<const char *>(sqlite3_column_text(stmt.get(), 7)));
    if (sqlite3_column_text(stmt.get(), 8))
      patient->setReferringPhysician(
          reinterpret_cast<const char *>(sqlite3_column_text(stmt.get(), 8)));
    if (sqlite3_column_text(stmt.get(), 9))
      patient->setNotes(
          reinterpret_cast<const char *>(sqlite3_column_text(stmt.get(), 9)));
    
    patient->setCreatedAt(sqlite3_column_int64(stmt.get(), 10));
    patient->setUpdatedAt(sqlite3_column_int64(stmt.get(), 11));

    return patient;
  }

  return nullptr;
}

std::vector<std::unique_ptr<core::Patient>> Database::searchPatients(const std::string &query) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  std::vector<std::unique_ptr<core::Patient>> results;

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return results;
  }

  const char *sqlEmpty = R"(
        SELECT id, patient_id, name_ar, name_en, sex, date_of_birth, phone, address, referring_physician, notes, created_at, updated_at
        FROM patients
        ORDER BY created_at DESC
        LIMIT 100;
    )";

  const char *sqlQuery = R"(
        SELECT id, patient_id, name_ar, name_en, sex, date_of_birth, phone, address, referring_physician, notes, created_at, updated_at
        FROM patients
        WHERE patient_id LIKE ? OR CAST(id AS TEXT) LIKE ? OR name_ar LIKE ? OR name_ar LIKE ? OR name_en LIKE ? OR phone LIKE ?
        ORDER BY created_at DESC
        LIMIT 100;
    )";

  const char *sql = query.empty() ? sqlEmpty : sqlQuery;
  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, sql, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("SQL Fehler: " + std::string(sqlite3_errmsg(db_)));
    return results;
  }
  auto stmt = makeStatement(rawStmt);

  if (!query.empty()) {
    std::string wildQuery = "%" + query + "%";
    std::string arabicWildQuery = "%" + buildArabicLikePattern(query) + "%";
    sqlite3_bind_text(stmt.get(), 1, wildQuery.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(), 2, wildQuery.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(), 3, wildQuery.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(), 4, arabicWildQuery.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(), 5, wildQuery.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(), 6, wildQuery.c_str(), -1, SQLITE_TRANSIENT);
  }

  while ((rc = sqlite3_step(stmt.get())) == SQLITE_ROW) {
    auto patient = std::make_unique<core::Patient>();
    patient->setId(sqlite3_column_int(stmt.get(), 0));
    patient->setPatientId(
        reinterpret_cast<const char *>(sqlite3_column_text(stmt.get(), 1)));
    if (sqlite3_column_text(stmt.get(), 2))
      patient->setNameAr(
          reinterpret_cast<const char *>(sqlite3_column_text(stmt.get(), 2)));
    if (sqlite3_column_text(stmt.get(), 3))
      patient->setNameEn(
          reinterpret_cast<const char *>(sqlite3_column_text(stmt.get(), 3)));
    
    std::string sexStr;
    if (sqlite3_column_text(stmt.get(), 4))
        sexStr = reinterpret_cast<const char *>(sqlite3_column_text(stmt.get(), 4));
    patient->setSex(core::Patient::stringToSex(sexStr));
    
    if (sqlite3_column_text(stmt.get(), 5))
      patient->setDateOfBirth(
          reinterpret_cast<const char *>(sqlite3_column_text(stmt.get(), 5)));
    if (sqlite3_column_text(stmt.get(), 6))
      patient->setPhone(
          reinterpret_cast<const char *>(sqlite3_column_text(stmt.get(), 6)));
    if (sqlite3_column_text(stmt.get(), 7))
      patient->setAddress(
          reinterpret_cast<const char *>(sqlite3_column_text(stmt.get(), 7)));
    if (sqlite3_column_text(stmt.get(), 8))
      patient->setReferringPhysician(
          reinterpret_cast<const char *>(sqlite3_column_text(stmt.get(), 8)));
    if (sqlite3_column_text(stmt.get(), 9))
      patient->setNotes(
          reinterpret_cast<const char *>(sqlite3_column_text(stmt.get(), 9)));
    
    patient->setCreatedAt(sqlite3_column_int64(stmt.get(), 10));
    patient->setUpdatedAt(sqlite3_column_int64(stmt.get(), 11));
    results.push_back(std::move(patient));
  }

  return results;
}

bool Database::updatePatient(const core::Patient &patient,
                             const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr,
                        &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  const char *updateSQL = R"(
        UPDATE patients
        SET name_ar = ?, name_en = ?, sex = ?, date_of_birth = ?, phone = ?, address = ?, referring_physician = ?, notes = ?, updated_at = ?
        WHERE id = ?;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  rc = sqlite3_prepare_v2(db_, updateSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Fehler beim Vorbereiten des UPDATE (Patient): " +
             std::string(_rbErr));
    return false;
  }
  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_text(stmt.get(), 1, patient.getNameAr().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 2, patient.getNameEn().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 3, core::Patient::sexToString(patient.getSex()).c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 4, patient.getDateOfBirth().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 5, patient.getPhone().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 6, patient.getAddress().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 7, patient.getReferringPhysician().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 8, patient.getNotes().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt.get(), 9, std::time(nullptr));
  sqlite3_bind_int(stmt.get(), 10, patient.getId());

  rc = sqlite3_step(stmt.get());
  if (rc != SQLITE_DONE) {
    const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Fehler beim AusfÃ¼hren des UPDATE (Patient): " +
             std::string(_rbErr));
    return false;
  }

  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit der Transaktion (Patient): " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  if (!actor.empty()) {
    logAudit(core::AuditEntry{core::AuditEntry::ActionType::UPDATE,
                              core::AuditEntry::EntityType::PATIENT,
                              patient.getPatientId(), actor, "Patient updated"});
  }

  return true;
}

// -----------------------------------------------------------------------
// Visits
// -----------------------------------------------------------------------

bool Database::createVisit(const core::Visit &visit, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr,
                        &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  const char *insertSQL = R"(
        INSERT INTO visits (visit_id, patient_id, visit_date, physician, notes, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?);
    )";

  sqlite3_stmt *rawStmt = nullptr;
  rc = sqlite3_prepare_v2(db_, insertSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Fehler beim Vorbereiten des INSERT (Visit): " +
             std::string(_rbErr));
    return false;
  }
  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_text(stmt.get(), 1, visit.getVisitId().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt.get(), 2, visit.getPatientId());
  sqlite3_bind_int64(stmt.get(), 3, visit.getVisitDate());
  sqlite3_bind_text(stmt.get(), 4, visit.getPhysician().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 5, visit.getNotes().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt.get(), 6, visit.getCreatedAt());
  sqlite3_bind_int64(stmt.get(), 7, visit.getUpdatedAt());

  rc = sqlite3_step(stmt.get());
  if (rc != SQLITE_DONE) {
    const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Fehler beim AusfÃ¼hren des INSERT (Visit): " +
             std::string(_rbErr));
    return false;
  }

  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit der Transaktion (Visit): " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  if (!actor.empty()) {
    logAudit(core::AuditEntry{core::AuditEntry::ActionType::CREATE,
                              core::AuditEntry::EntityType::SYSTEM,
                              visit.getVisitId(), actor, "Visit created"});
  }

  return true;
}

std::unique_ptr<core::Visit> Database::getVisit(int id) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return nullptr;
  }

  const char *sql = R"(
        SELECT id, visit_id, patient_id, visit_date, physician, notes, created_at, updated_at
        FROM visits
        WHERE id = ?;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, sql, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("SQL Fehler: " + std::string(sqlite3_errmsg(db_)));
    return nullptr;
  }
  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_int(stmt.get(), 1, id);

  rc = sqlite3_step(stmt.get());
  if (rc == SQLITE_ROW) {
    auto visit = std::make_unique<core::Visit>();
    visit->setId(sqlite3_column_int(stmt.get(), 0));
    visit->setVisitId(
        reinterpret_cast<const char *>(sqlite3_column_text(stmt.get(), 1)));
    visit->setPatientId(sqlite3_column_int(stmt.get(), 2));
    visit->setVisitDate(sqlite3_column_int64(stmt.get(), 3));
    
    if (sqlite3_column_text(stmt.get(), 4))
      visit->setPhysician(
          reinterpret_cast<const char *>(sqlite3_column_text(stmt.get(), 4)));
    if (sqlite3_column_text(stmt.get(), 5))
      visit->setNotes(
          reinterpret_cast<const char *>(sqlite3_column_text(stmt.get(), 5)));
    
    visit->setCreatedAt(sqlite3_column_int64(stmt.get(), 6));
    visit->setUpdatedAt(sqlite3_column_int64(stmt.get(), 7));

    return visit;
  }

  return nullptr;
}

std::vector<std::unique_ptr<core::Visit>> Database::getVisitsByPatient(int patientId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  std::vector<std::unique_ptr<core::Visit>> results;

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return results;
  }

  const char *sql = R"(
        SELECT id, visit_id, patient_id, visit_date, physician, notes, created_at, updated_at
        FROM visits
        WHERE patient_id = ?
        ORDER BY visit_date DESC;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, sql, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("SQL Fehler: " + std::string(sqlite3_errmsg(db_)));
    return results;
  }
  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_int(stmt.get(), 1, patientId);

  while ((rc = sqlite3_step(stmt.get())) == SQLITE_ROW) {
    auto visit = std::make_unique<core::Visit>();
    visit->setId(sqlite3_column_int(stmt.get(), 0));
    visit->setVisitId(
        reinterpret_cast<const char *>(sqlite3_column_text(stmt.get(), 1)));
    visit->setPatientId(sqlite3_column_int(stmt.get(), 2));
    visit->setVisitDate(sqlite3_column_int64(stmt.get(), 3));
    
    if (sqlite3_column_text(stmt.get(), 4))
      visit->setPhysician(
          reinterpret_cast<const char *>(sqlite3_column_text(stmt.get(), 4)));
    if (sqlite3_column_text(stmt.get(), 5))
      visit->setNotes(
          reinterpret_cast<const char *>(sqlite3_column_text(stmt.get(), 5)));
    
    visit->setCreatedAt(sqlite3_column_int64(stmt.get(), 6));
    visit->setUpdatedAt(sqlite3_column_int64(stmt.get(), 7));
    
    results.push_back(std::move(visit));
  }

  return results;
}

std::vector<std::unique_ptr<core::Visit>> Database::getVisitsByDateRange(std::time_t fromDate, std::time_t toDate) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  std::vector<std::unique_ptr<core::Visit>> results;

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return results;
  }

  const char *sql = R"(
        SELECT id, visit_id, patient_id, visit_date, physician, notes, created_at, updated_at
        FROM visits
        WHERE visit_date >= ? AND visit_date <= ?
        ORDER BY visit_date DESC;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, sql, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("SQL Fehler: " + std::string(sqlite3_errmsg(db_)));
    return results;
  }
  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_int64(stmt.get(), 1, fromDate);
  sqlite3_bind_int64(stmt.get(), 2, toDate);

  while ((rc = sqlite3_step(stmt.get())) == SQLITE_ROW) {
    auto visit = std::make_unique<core::Visit>();
    visit->setId(sqlite3_column_int(stmt.get(), 0));
    visit->setVisitId(
        reinterpret_cast<const char *>(sqlite3_column_text(stmt.get(), 1)));
    visit->setPatientId(sqlite3_column_int(stmt.get(), 2));
    visit->setVisitDate(sqlite3_column_int64(stmt.get(), 3));
    
    if (sqlite3_column_text(stmt.get(), 4))
      visit->setPhysician(
          reinterpret_cast<const char *>(sqlite3_column_text(stmt.get(), 4)));
    if (sqlite3_column_text(stmt.get(), 5))
      visit->setNotes(
          reinterpret_cast<const char *>(sqlite3_column_text(stmt.get(), 5)));
    
    visit->setCreatedAt(sqlite3_column_int64(stmt.get(), 6));
    visit->setUpdatedAt(sqlite3_column_int64(stmt.get(), 7));
    
    results.push_back(std::move(visit));
  }

  return results;
}

bool Database::createSample(const core::Sample &sample,
                            const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr,
                        &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  const char *insertSQL = R"(
        INSERT INTO samples (sample_id, patient_id, patient_name, description, status, registration_date, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?);
    )";

  sqlite3_stmt *rawStmt = nullptr;
  rc = sqlite3_prepare_v2(db_, insertSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Vorbereiten des INSERT: " +
             std::string(_rbErr));}
    return false;
  }
  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_text(stmt.get(), 1, sample.getSampleId().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 2, sample.getPatientId().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 3, sample.getPatientName().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 4, sample.getDescription().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 5, sample.getStatusString().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt.get(), 6,
                     static_cast<sqlite3_int64>(sample.getRegistrationDate()));
  const std::time_t nowTs = std::time(nullptr);
  sqlite3_bind_int64(stmt.get(), 7, static_cast<sqlite3_int64>(nowTs));

  rc = sqlite3_step(stmt.get());

  if (rc != SQLITE_DONE) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim EinfÃ¼gen der Probe: " +
             std::string(_rbErr));}
    return false;
  }

  std::ostringstream details;
  details << "Patient-ID: " << sample.getPatientId() << "; Patient: "
          << sample.getPatientName()
          << "; Status: " << sample.getStatusString();
  if (!sample.getDescription().empty()) {
    details << "; Beschreibung: " << sample.getDescription();
  }
  core::AuditEntry entry(core::AuditEntry::ActionType::CREATE,
                         core::AuditEntry::EntityType::SAMPLE,
                         sample.getSampleId(), normalizeActor(actor),
                         details.str());
  if (!logAudit(entry)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  return true;
}

Database::BatchInsertResult
Database::createSamplesBatch(const std::vector<core::Sample> &samples,
                             const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  BatchInsertResult result;
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return result;
  }
  if (samples.empty()) {
    return result;
  }

  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr,
                        &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return result;
  }

  const char *insertSQL = R"(
        INSERT OR IGNORE INTO samples (sample_id, patient_id, patient_name, description, status, registration_date, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?);
    )";

  sqlite3_stmt *rawStmt = nullptr;
  rc = sqlite3_prepare_v2(db_, insertSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Vorbereiten des INSERT: " +
             std::string(_rbErr));}
    return result;
  }
  auto stmt = makeStatement(rawStmt);

  const std::string actorName = normalizeActor(actor);

  for (size_t i = 0; i < samples.size(); ++i) {
    const auto &sample = samples[i];
    sqlite3_bind_text(stmt.get(), 1, sample.getSampleId().c_str(), -1,
                      SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(), 2, sample.getPatientId().c_str(), -1,
                      SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(), 3, sample.getPatientName().c_str(), -1,
                      SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(), 4, sample.getDescription().c_str(), -1,
                      SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(), 5, sample.getStatusString().c_str(), -1,
                      SQLITE_TRANSIENT);
    sqlite3_bind_int64(
        stmt.get(), 6,
        static_cast<sqlite3_int64>(sample.getRegistrationDate()));
    sqlite3_bind_int64(stmt.get(), 7,
        static_cast<sqlite3_int64>(std::time(nullptr)));

    rc = sqlite3_step(stmt.get());
    if (rc != SQLITE_DONE) {
      const std::string stepErr = sqlite3_errmsg(db_);
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      result.inserted = 0;
      result.failures.clear();
      BatchInsertError error;
      error.index = i;
      error.message = stepErr;
      result.failures.push_back(error);
      return result;
    }

    if (sqlite3_changes(db_) == 0) {
      // Duplicate barcode â€” skip, but persist a CREATE audit entry so the
      // rejected attempt is traceable (ISO 15189 requirement).
      BatchInsertError dup;
      dup.index = i;
      dup.message = "Duplicate barcode: " + sample.getSampleId();
      result.failures.push_back(dup);

      core::AuditEntry dupEntry(core::AuditEntry::ActionType::CREATE,
                                core::AuditEntry::EntityType::SAMPLE,
                                sample.getSampleId(), actorName,
                                "Import rejected: duplicate barcode");
      if (!logAudit(dupEntry)) {
        sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        result.inserted = 0;
        result.failures.clear();
        BatchInsertError auditErr;
        auditErr.index = i;
        auditErr.message = "Audit log failed: " + getLastError();
        result.failures.push_back(auditErr);
        return result;
      }

      sqlite3_reset(stmt.get());
      sqlite3_clear_bindings(stmt.get());
      continue;
    }

    std::ostringstream details;
    details << "Patient-ID: " << sample.getPatientId() << "; Patient: "
            << sample.getPatientName()
            << "; Status: " << sample.getStatusString();
    if (!sample.getDescription().empty()) {
      details << "; Beschreibung: " << sample.getDescription();
    }
    core::AuditEntry entry(core::AuditEntry::ActionType::CREATE,
                           core::AuditEntry::EntityType::SAMPLE,
                           sample.getSampleId(), actorName, details.str());
    if (!logAudit(entry)) {
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      result.inserted = 0;
      result.failures.clear();
      BatchInsertError error;
      error.index = i;
      error.message = "Audit log failed: " + getLastError();
      result.failures.push_back(error);
      return result;
    }

    sqlite3_reset(stmt.get());
    sqlite3_clear_bindings(stmt.get());
    result.inserted++;
  }

  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    const std::string commitErr = errMsg ? errMsg : sqlite3_errmsg(db_);
    setError("Fehler beim Commit der Transaktion: " + commitErr);
    sqlite3_free(errMsg);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    result.inserted = 0;
    result.failures.clear();
    BatchInsertError err;
    err.index = samples.size();
    err.message = "COMMIT failed: " + commitErr;
    result.failures.push_back(err);
    return result;
  }

  return result;
}

std::unique_ptr<core::Sample> Database::getSample(int id) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  // Skip clearError when called inside an active transaction so the
  // transaction owner's error state is not clobbered.
  if (sqlite3_get_autocommit(db_)) { clearError(); }

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return nullptr;
  }

  const char *selectSQL = R"(
        SELECT id, sample_id, patient_id, patient_name, description, status, registration_date, updated_at
        FROM samples WHERE id = ?;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, selectSQL, -1, &rawStmt, nullptr);

  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return nullptr;
  }

  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_int(stmt.get(), 1, id);
  rc = sqlite3_step(stmt.get());

  if (rc == SQLITE_DONE) {
    // Kein Ergebnis - Probe existiert nicht
    setError("Probe mit ID " + std::to_string(id) + " nicht gefunden");
    return nullptr;
  } else if (rc != SQLITE_ROW) {
    // TatsÃ¤chlicher SQL-Fehler
    setError("SQL-Fehler beim Abrufen der Probe: " +
             std::string(sqlite3_errmsg(db_)));
    return nullptr;
  }

  try {
    return sampleFromRow(stmt.get());
  } catch (const std::exception &e) {
    setError("Fehler beim Verarbeiten der Probe: " + std::string(e.what()));
    return nullptr;
  }
}

std::unique_ptr<core::Sample>
Database::getSampleByBarcode(const std::string &barcode) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return nullptr;
  }

  const char *selectSQL = R"(
        SELECT id, sample_id, patient_id, patient_name, description, status, registration_date, updated_at
        FROM samples WHERE sample_id = ?;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, selectSQL, -1, &rawStmt, nullptr);

  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return nullptr;
  }

  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_text(stmt.get(), 1, barcode.c_str(), -1, SQLITE_TRANSIENT);
  rc = sqlite3_step(stmt.get());

  if (rc == SQLITE_DONE) {
    // Kein Ergebnis - Probe existiert nicht
    setError("Probe mit Barcode '" + barcode + "' nicht gefunden");
    return nullptr;
  } else if (rc != SQLITE_ROW) {
    // TatsÃ¤chlicher SQL-Fehler
    setError("SQL-Fehler beim Abrufen der Probe: " +
             std::string(sqlite3_errmsg(db_)));
    return nullptr;
  }

  try {
    return sampleFromRow(stmt.get());
  } catch (const std::exception &e) {
    setError("Fehler beim Verarbeiten der Probe: " + std::string(e.what()));
    return nullptr;
  }
}

std::vector<std::unique_ptr<core::Sample>> Database::getAllSamples() {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  std::vector<std::unique_ptr<core::Sample>> samples;

  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return samples;
  }

  const char *selectSQL = R"(
        SELECT id, sample_id, patient_id, patient_name, description, status, registration_date, updated_at
        FROM samples ORDER BY registration_date DESC;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, selectSQL, -1, &rawStmt, nullptr);

  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return samples;
  }

  auto stmt = makeStatement(rawStmt);

  while ((rc = sqlite3_step(stmt.get())) == SQLITE_ROW) {
    try {
      samples.push_back(sampleFromRow(stmt.get()));
    } catch (const std::exception &e) {
      setError("Fehler beim Verarbeiten der Probe: " + std::string(e.what()));
      return samples;
    }
  }

  // PrÃ¼fen ob Fehler beim Iterieren aufgetreten ist
  if (rc != SQLITE_DONE) {
    setError("Fehler beim Abrufen der Proben: " +
             std::string(sqlite3_errmsg(db_)));
  }

  // Kein Fehler - erfolgreich (auch wenn samples leer ist)
  return samples;
}

std::vector<std::unique_ptr<core::Sample>>
Database::getSamplesByFilter(const SampleFilter &filter) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  std::vector<std::unique_ptr<core::Sample>> samples;

  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return samples;
  }

  std::vector<std::string> conditions;
  std::string queryPattern;
  if (!filter.query.empty()) {
    std::string escaped;
    escaped.reserve(filter.query.size());
    for (char c : filter.query) {
      if (c == '%' || c == '_' || c == '\\') {
        escaped.push_back('\\');
      }
      escaped.push_back(c);
    }
    queryPattern = "%" + escaped + "%";
    conditions.emplace_back(
        "(sample_id LIKE ? ESCAPE '\\' OR patient_id LIKE ? ESCAPE '\\' "
        "OR patient_name LIKE ? ESCAPE '\\')");
  }
  if (!filter.status.empty()) {
    conditions.emplace_back("status = ?");
  }
  if (filter.excludeArchived) {
    conditions.emplace_back("status != ?");
  }
  if (filter.fromDate.has_value()) {
    conditions.emplace_back("registration_date >= ?");
  }
  if (filter.toDate.has_value()) {
    conditions.emplace_back("registration_date <= ?");
  }

  std::ostringstream sql;
  sql << "SELECT id, sample_id, patient_id, patient_name, description, status, "
         "registration_date, updated_at FROM samples";

  if (!conditions.empty()) {
    sql << " WHERE ";
    for (size_t i = 0; i < conditions.size(); ++i) {
      if (i > 0) {
        sql << " AND ";
      }
      sql << conditions[i];
    }
  }

  sql << " ORDER BY registration_date DESC";

  int limitValue = -1;
  int offsetValue = 0;
  if (filter.limit.has_value() && filter.limit.value() > 0) {
    limitValue = filter.limit.value();
    if (filter.offset.has_value() && filter.offset.value() > 0) {
      offsetValue = filter.offset.value();
    }
    sql << " LIMIT ? OFFSET ?";
  }
  sql << ";";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, sql.str().c_str(), -1, &rawStmt, nullptr);

  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return samples;
  }

  auto stmt = makeStatement(rawStmt);

  int bindIndex = 1;
  if (!filter.query.empty()) {
    sqlite3_bind_text(stmt.get(), bindIndex++, queryPattern.c_str(), -1,
                      SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(), bindIndex++, queryPattern.c_str(), -1,
                      SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(), bindIndex++, queryPattern.c_str(), -1,
                      SQLITE_TRANSIENT);
  }
  if (!filter.status.empty()) {
    sqlite3_bind_text(stmt.get(), bindIndex++, filter.status.c_str(), -1,
                      SQLITE_TRANSIENT);
  }
  if (filter.excludeArchived) {
    std::string archived =
        core::Sample::statusToString(core::Sample::Status::ARCHIVED);
    sqlite3_bind_text(stmt.get(), bindIndex++, archived.c_str(), -1,
                      SQLITE_TRANSIENT);
  }
  if (filter.fromDate.has_value()) {
    sqlite3_bind_int64(stmt.get(), bindIndex++,
                       static_cast<sqlite3_int64>(filter.fromDate.value()));
  }
  if (filter.toDate.has_value()) {
    sqlite3_bind_int64(stmt.get(), bindIndex++,
                       static_cast<sqlite3_int64>(filter.toDate.value()));
  }

  if (limitValue > 0) {
    sqlite3_bind_int(stmt.get(), bindIndex++, limitValue);
    sqlite3_bind_int(stmt.get(), bindIndex++, offsetValue);
  }

  while ((rc = sqlite3_step(stmt.get())) == SQLITE_ROW) {
    try {
      samples.push_back(sampleFromRow(stmt.get()));
    } catch (const std::exception &e) {
      setError("Fehler beim Verarbeiten der Probe: " + std::string(e.what()));
      return samples;
    }
  }

  if (rc != SQLITE_DONE) {
    setError("Fehler beim Abrufen der Proben: " +
             std::string(sqlite3_errmsg(db_)));
  }

  return samples;
}

int Database::getSamplesCount(const SampleFilter &filter) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return -1;
  }

  std::vector<std::string> conditions;
  std::string queryPattern;
  if (!filter.query.empty()) {
    std::string escaped;
    escaped.reserve(filter.query.size());
    for (char c : filter.query) {
      if (c == '%' || c == '_' || c == '\\') {
        escaped.push_back('\\');
      }
      escaped.push_back(c);
    }
    queryPattern = "%" + escaped + "%";
    conditions.emplace_back(
        "(sample_id LIKE ? ESCAPE '\\' OR patient_id LIKE ? ESCAPE '\\' "
        "OR patient_name LIKE ? ESCAPE '\\')");
  }
  if (!filter.status.empty()) {
    conditions.emplace_back("status = ?");
  }
  if (filter.excludeArchived) {
    conditions.emplace_back("status != ?");
  }
  if (filter.fromDate.has_value()) {
    conditions.emplace_back("registration_date >= ?");
  }
  if (filter.toDate.has_value()) {
    conditions.emplace_back("registration_date <= ?");
  }

  std::ostringstream sql;
  sql << "SELECT COUNT(*) FROM samples";

  if (!conditions.empty()) {
    sql << " WHERE ";
    for (size_t i = 0; i < conditions.size(); ++i) {
      if (i > 0) {
        sql << " AND ";
      }
      sql << conditions[i];
    }
  }

  sql << ";";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, sql.str().c_str(), -1, &rawStmt, nullptr);

  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des COUNT: " +
             std::string(sqlite3_errmsg(db_)));
    return -1;
  }

  auto stmt = makeStatement(rawStmt);

  int bindIndex = 1;
  if (!filter.query.empty()) {
    sqlite3_bind_text(stmt.get(), bindIndex++, queryPattern.c_str(), -1,
                      SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(), bindIndex++, queryPattern.c_str(), -1,
                      SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(), bindIndex++, queryPattern.c_str(), -1,
                      SQLITE_TRANSIENT);
  }
  if (!filter.status.empty()) {
    sqlite3_bind_text(stmt.get(), bindIndex++, filter.status.c_str(), -1,
                      SQLITE_TRANSIENT);
  }
  if (filter.excludeArchived) {
    std::string archived =
        core::Sample::statusToString(core::Sample::Status::ARCHIVED);
    sqlite3_bind_text(stmt.get(), bindIndex++, archived.c_str(), -1,
                      SQLITE_TRANSIENT);
  }
  if (filter.fromDate.has_value()) {
    sqlite3_bind_int64(stmt.get(), bindIndex++,
                       static_cast<sqlite3_int64>(filter.fromDate.value()));
  }
  if (filter.toDate.has_value()) {
    sqlite3_bind_int64(stmt.get(), bindIndex++,
                       static_cast<sqlite3_int64>(filter.toDate.value()));
  }

  rc = sqlite3_step(stmt.get());

  if (rc != SQLITE_ROW) {
    setError("Fehler beim ZÃ¤hlen der Proben: " +
             std::string(sqlite3_errmsg(db_)));
    return -1;
  }

  int count = static_cast<int>(sqlite3_column_int64(stmt.get(), 0));
  return count;
}

bool Database::updateSample(const core::Sample &sample,
                            const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  const std::time_t regDate = sample.getRegistrationDate();
  if (regDate <= 0 || regDate > std::time(nullptr) + kMaxFutureDateTolerance) {
    setError("registration_date darf nicht in der Zukunft liegen");
    return false;
  }

  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr,
                        &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  // Read existing state inside the transaction so the audit diff reflects
  // the true pre-update state (ISO 15189 audit trail correctness).
  auto existing = getSample(sample.getId());
  if (!existing) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  const char *updateSQL = R"(
        UPDATE samples SET
            sample_id = ?,
            patient_id = ?,
            patient_name = ?,
            description = ?,
            status = ?,
            registration_date = ?,
            updated_at = strftime('%s','now')
        WHERE id = ?;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  rc = sqlite3_prepare_v2(db_, updateSQL, -1, &rawStmt, nullptr);

  if (rc != SQLITE_OK) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Vorbereiten des UPDATE: " +
             std::string(_rbErr));}
    return false;
  }

  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_text(stmt.get(), 1, sample.getSampleId().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 2, sample.getPatientId().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 3, sample.getPatientName().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 4, sample.getDescription().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 5, sample.getStatusString().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt.get(), 6,
                     static_cast<sqlite3_int64>(sample.getRegistrationDate()));
  sqlite3_bind_int(stmt.get(), 7, sample.getId());

  rc = sqlite3_step(stmt.get());

  if (rc != SQLITE_DONE) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Aktualisieren der Probe: " +
             std::string(_rbErr));}
    return false;
  }

  std::ostringstream details;
  bool hasChanges = false;
  appendAuditChange(details, hasChanges, "Proben-ID",
                    existing->getSampleId(), sample.getSampleId());
  appendAuditChange(details, hasChanges, "Patient-ID",
                    existing->getPatientId(), sample.getPatientId());
  appendAuditChange(details, hasChanges, "Patient",
                    existing->getPatientName(), sample.getPatientName());
  appendAuditChange(details, hasChanges, "Beschreibung",
                    existing->getDescription(), sample.getDescription());
  appendAuditChange(details, hasChanges, "Status",
                    existing->getStatusString(), sample.getStatusString());
  appendAuditChange(details, hasChanges, "Registriert",
                    std::to_string(existing->getRegistrationDate()),
                    std::to_string(sample.getRegistrationDate()));

  const std::string detailText =
      hasChanges ? details.str() : "Keine Ã„nderungen";
  core::AuditEntry entry(core::AuditEntry::ActionType::UPDATE,
                         core::AuditEntry::EntityType::SAMPLE,
                         sample.getSampleId(), normalizeActor(actor),
                         detailText);
  if (!logAudit(entry)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  return true;
}

bool Database::deleteSample(int id, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr,
                        &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  // Read inside transaction so the order-existence check and the archive
  // UPDATE are atomic â€” prevents a concurrent createOrder from slipping in.
  auto existing = getSample(id);
  if (!existing) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  // Check for active orders before archiving â€” prevents orphaned orders
  {
    auto orders = getOrdersBySampleId(existing->getSampleId());
    for (const auto &ord : orders) {
      const auto s = ord->getStatus();
      if (s != core::Order::Status::CANCELLED) {
        sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Probe hat aktive Auftraege (ID: " + ord->getOrderId() +
                 "); Auftraege zuerst stornieren.");
        return false;
      }
    }
  }

  const char *deleteSQL = "UPDATE samples SET status = ? WHERE id = ?;";

  sqlite3_stmt *rawStmt = nullptr;
  rc = sqlite3_prepare_v2(db_, deleteSQL, -1, &rawStmt, nullptr);

  if (rc != SQLITE_OK) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Vorbereiten des UPDATE: " +
             std::string(_rbErr));}
    return false;
  }

  auto stmt = makeStatement(rawStmt);

  std::string statusStr = core::Sample::statusToString(core::Sample::Status::ARCHIVED);
  sqlite3_bind_text(stmt.get(), 1, statusStr.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt.get(), 2, id);
  rc = sqlite3_step(stmt.get());

  if (rc != SQLITE_DONE) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim LÃ¶schen der Probe: " +
             std::string(_rbErr));}
    return false;
  }

  // PrÃ¼fen ob tatsÃ¤chlich eine Zeile gelÃ¶scht wurde
  int changes = sqlite3_changes(db_);
  if (changes == 0) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Probe mit ID " + std::to_string(id) + " nicht gefunden");
    return false;
  }

  std::ostringstream details;
  details << "Proben-ID: " << existing->getSampleId()
          << "; Patient-ID: " << existing->getPatientId()
          << "; Status: " << existing->getStatusString();
  core::AuditEntry entry(core::AuditEntry::ActionType::DELETE,
                         core::AuditEntry::EntityType::SAMPLE,
                         existing->getSampleId(), normalizeActor(actor),
                         details.str());
  if (!logAudit(entry)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  return true;
}

bool Database::exportSamplesToCsv(const std::string &filePath) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  std::ofstream output(filePath);
  if (!output.is_open()) {
    setError("Exportdatei konnte nicht geschrieben werden");
    output.close();
    std::remove(filePath.c_str());
    return false;
  }

  output << "sample_id,patient_id,patient_name,description,status\n";

  const char *selectSQL =
      "SELECT sample_id, patient_id, patient_name, description, status "
      "FROM samples ORDER BY registration_date DESC;";
  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, selectSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    output.close();
    std::remove(filePath.c_str());
    return false;
  }
  auto stmt = makeStatement(rawStmt);

  int exported = 0;
  while ((rc = sqlite3_step(stmt.get())) == SQLITE_ROW) {
    output << escapeCsvField(columnText(stmt.get(), 0)) << ","
           << escapeCsvField(columnText(stmt.get(), 1)) << ","
           << escapeCsvField(columnText(stmt.get(), 2)) << ","
           << escapeCsvField(columnText(stmt.get(), 3)) << ","
           << escapeCsvField(columnText(stmt.get(), 4)) << "\n";
    exported++;
  }

  if (rc != SQLITE_DONE) {
    setError("Fehler beim Abrufen der Proben: " +
             std::string(sqlite3_errmsg(db_)));
    output.close();
    std::remove(filePath.c_str());
    return false;
  }

  if (exported == 0) {
    output.close();
    std::remove(filePath.c_str());
    setError("Keine Proben zum Export");
    return false;
  }

  if (!output) {
    setError("Fehler beim Schreiben der Exportdatei");
    output.close();
    std::remove(filePath.c_str());
    return false;
  }

  return true;
}

// ============================================================================
// Order-Operationen
// ============================================================================

bool Database::createOrder(const core::Order &order, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  if (order.getOrderId().empty()) {
    setError("Auftrags-ID darf nicht leer sein");
    return false;
  }
  if (order.getSampleId().empty()) {
    setError("Proben-ID darf nicht leer sein");
    return false;
  }
  if (order.getTestDefinitionId() == 0 && order.getTestType().empty()) {
    setError("Testtyp oder Test-ID darf nicht leer sein");
    return false;
  }

  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr,
                        &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  // Explicit FK check â€” guards against PRAGMA foreign_keys being off.
  const char *checkSQL = "SELECT COUNT(*) FROM samples WHERE sample_id = ? LIMIT 1;";
  sqlite3_stmt *rawCheck = nullptr;
  rc = sqlite3_prepare_v2(db_, checkSQL, -1, &rawCheck, nullptr);
  if (rc != SQLITE_OK) {
    const std::string rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Fehler beim PrÃ¼fen der Proben-ID: " + rbErr);
    return false;
  }
  auto checkStmt = makeStatement(rawCheck);
  sqlite3_bind_text(checkStmt.get(), 1, order.getSampleId().c_str(), -1, SQLITE_TRANSIENT);
  rc = sqlite3_step(checkStmt.get());
  const bool sampleExists = (rc == SQLITE_ROW && sqlite3_column_int(checkStmt.get(), 0) > 0);
  checkStmt.reset();
  if (!sampleExists) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Probe '" + order.getSampleId() + "' nicht gefunden");
    return false;
  }

  core::Order orderCopy = order;
  if (orderCopy.getPrice() <= 0.0 && orderCopy.getTestDefinitionId() > 0) {
    sqlite3_stmt *tdStmt = nullptr;
    if (sqlite3_prepare_v2(db_, "SELECT COALESCE(price, 0.0) FROM test_definitions WHERE id = ? LIMIT 1;", -1, &tdStmt, nullptr) == SQLITE_OK) {
      sqlite3_bind_int(tdStmt, 1, orderCopy.getTestDefinitionId());
      if (sqlite3_step(tdStmt) == SQLITE_ROW) {
        orderCopy.setPrice(sqlite3_column_double(tdStmt, 0));
      }
      sqlite3_finalize(tdStmt);
    }
  }
  orderCopy.calculateNetPrice();

  const char *insertSQL = R"(
        INSERT INTO orders (order_id, sample_id, test_type, status, priority,
                           requested_date, completed_date, requested_by, notes,
                           test_definition_id, visit_id, patient_id, price,
                           discount_type, discount_value, net_price,
                           b2b_client_id, b2b_commission_amount)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
    )";

  sqlite3_stmt *rawStmt = nullptr;
  rc = sqlite3_prepare_v2(db_, insertSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Vorbereiten des INSERT: " +
             std::string(_rbErr));}
    return false;
  }
  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_text(stmt.get(), 1, orderCopy.getOrderId().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 2, orderCopy.getSampleId().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 3, orderCopy.getTestType().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 4, orderCopy.getStatusString().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 5, orderCopy.getPriorityString().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt.get(), 6, static_cast<sqlite3_int64>(orderCopy.getRequestedDate()));
  sqlite3_bind_int64(stmt.get(), 7, static_cast<sqlite3_int64>(orderCopy.getCompletedDate()));
  sqlite3_bind_text(stmt.get(), 8, orderCopy.getRequestedBy().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 9, orderCopy.getNotes().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt.get(), 10, orderCopy.getTestDefinitionId());
  sqlite3_bind_int(stmt.get(), 11, orderCopy.getVisitId());
  sqlite3_bind_int(stmt.get(), 12, orderCopy.getPatientId());
  sqlite3_bind_double(stmt.get(), 13, orderCopy.getPrice());
  sqlite3_bind_text(stmt.get(), 14, orderCopy.getDiscountType().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_double(stmt.get(), 15, orderCopy.getDiscountValue());
  sqlite3_bind_double(stmt.get(), 16, orderCopy.getNetPrice());
  sqlite3_bind_int(stmt.get(), 17, orderCopy.getB2bClientId());
  sqlite3_bind_double(stmt.get(), 18, orderCopy.getB2bCommissionAmount());

  rc = sqlite3_step(stmt.get());

  if (rc != SQLITE_DONE) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Einfügen des Auftrags: " +
             std::string(_rbErr));}
    return false;
  }

  sqlite3_int64 orderRowId = sqlite3_last_insert_rowid(db_);

  // Persist order item with snapshot price
  if (orderCopy.getTestDefinitionId() > 0) {
    sqlite3_stmt *oiStmt = nullptr;
    const char *oiSql = "INSERT INTO order_items (order_id, test_definition_id, status, price) VALUES (?, ?, 'PENDING', ?);";
    if (sqlite3_prepare_v2(db_, oiSql, -1, &oiStmt, nullptr) == SQLITE_OK) {
      sqlite3_bind_int64(oiStmt, 1, orderRowId);
      sqlite3_bind_int(oiStmt, 2, orderCopy.getTestDefinitionId());
      sqlite3_bind_double(oiStmt, 3, orderCopy.getPrice());
      sqlite3_step(oiStmt);
      sqlite3_finalize(oiStmt);
    }
  }

  // Auto-record B2B institutional transaction in ledger if B2B client selected
  if (orderCopy.getB2bClientId() > 0) {
    sqlite3_stmt *clientStmt = nullptr;
    const char *selClientSql = "SELECT client_type, current_balance FROM b2b_clients WHERE id = ? LIMIT 1;";
    if (sqlite3_prepare_v2(db_, selClientSql, -1, &clientStmt, nullptr) == SQLITE_OK) {
      sqlite3_bind_int(clientStmt, 1, orderCopy.getB2bClientId());
      if (sqlite3_step(clientStmt) == SQLITE_ROW) {
        const auto *cTypeRaw = sqlite3_column_text(clientStmt, 0);
        std::string cType = cTypeRaw ? reinterpret_cast<const char*>(cTypeRaw) : "";
        double curBal = sqlite3_column_double(clientStmt, 1);
        double debit = 0.0;
        double credit = 0.0;
        std::string txType = "ORDER_CHARGE";
        std::string txNotes = "Order charge #" + orderCopy.getOrderId();
        if (cType == "DOCTOR") {
          txType = "COMMISSION_ACCRUED";
          credit = orderCopy.getB2bCommissionAmount();
          curBal += credit; // Lab owes commission to doctor
          txNotes = "Referral commission for order #" + orderCopy.getOrderId();
        } else {
          debit = orderCopy.getNetPrice();
          curBal += debit; // Institutional client owes order fee to lab
        }
        sqlite3_finalize(clientStmt);

        // Update client running balance
        sqlite3_stmt *updClientStmt = nullptr;
        if (sqlite3_prepare_v2(db_, "UPDATE b2b_clients SET current_balance = ?, updated_at = ? WHERE id = ?;", -1, &updClientStmt, nullptr) == SQLITE_OK) {
          sqlite3_bind_double(updClientStmt, 1, curBal);
          sqlite3_bind_int64(updClientStmt, 2, static_cast<int64_t>(std::time(nullptr)));
          sqlite3_bind_int(updClientStmt, 3, orderCopy.getB2bClientId());
          sqlite3_step(updClientStmt);
          sqlite3_finalize(updClientStmt);
        }

        // Insert ledger transaction entry
        sqlite3_stmt *txStmt = nullptr;
        const std::string txId = "TX-" + std::to_string(std::time(nullptr)) + "-" + orderCopy.getOrderId();
        const char *insTxSql = 
            "INSERT INTO b2b_transactions (transaction_id, b2b_client_id, order_id, transaction_type, "
            "debit, credit, running_balance, payment_method, notes, recorded_by, created_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, 'ACCOUNT', ?, ?, ?);";
        if (sqlite3_prepare_v2(db_, insTxSql, -1, &txStmt, nullptr) == SQLITE_OK) {
          sqlite3_bind_text(txStmt, 1, txId.c_str(), -1, SQLITE_TRANSIENT);
          sqlite3_bind_int(txStmt, 2, orderCopy.getB2bClientId());
          sqlite3_bind_text(txStmt, 3, orderCopy.getOrderId().c_str(), -1, SQLITE_TRANSIENT);
          sqlite3_bind_text(txStmt, 4, txType.c_str(), -1, SQLITE_TRANSIENT);
          sqlite3_bind_double(txStmt, 5, debit);
          sqlite3_bind_double(txStmt, 6, credit);
          sqlite3_bind_double(txStmt, 7, curBal);
          sqlite3_bind_text(txStmt, 8, txNotes.c_str(), -1, SQLITE_TRANSIENT);
          sqlite3_bind_text(txStmt, 9, actor.empty() ? "system" : actor.c_str(), -1, SQLITE_TRANSIENT);
          sqlite3_bind_int64(txStmt, 10, static_cast<int64_t>(std::time(nullptr)));
          sqlite3_step(txStmt);
          sqlite3_finalize(txStmt);
        }
      } else {
        sqlite3_finalize(clientStmt);
      }
    }
  }

  // Automatically record financial transaction in invoices table
  int visitId = orderCopy.getVisitId();
  if (visitId <= 0) {
    sqlite3_stmt *vStmt = nullptr;
    if (sqlite3_prepare_v2(db_, "SELECT visit_id FROM samples WHERE sample_id = ? LIMIT 1;", -1, &vStmt, nullptr) == SQLITE_OK) {
      sqlite3_bind_text(vStmt, 1, orderCopy.getSampleId().c_str(), -1, SQLITE_TRANSIENT);
      if (sqlite3_step(vStmt) == SQLITE_ROW) {
        visitId = sqlite3_column_int(vStmt, 0);
      }
      sqlite3_finalize(vStmt);
    }
  }
  if (visitId <= 0) {
    int patientId = orderCopy.getPatientId();
    if (patientId <= 0) {
      sqlite3_stmt *pStmt = nullptr;
      if (sqlite3_prepare_v2(db_, "SELECT patient_id FROM samples WHERE sample_id = ? LIMIT 1;", -1, &pStmt, nullptr) == SQLITE_OK) {
        sqlite3_bind_text(pStmt, 1, orderCopy.getSampleId().c_str(), -1, SQLITE_TRANSIENT);
        if (sqlite3_step(pStmt) == SQLITE_ROW) {
          patientId = sqlite3_column_int(pStmt, 0);
        }
        sqlite3_finalize(pStmt);
      }
    }
    if (patientId > 0) {
      sqlite3_stmt *vpStmt = nullptr;
      if (sqlite3_prepare_v2(db_, "SELECT id FROM visits WHERE patient_id = ? ORDER BY id DESC LIMIT 1;", -1, &vpStmt, nullptr) == SQLITE_OK) {
        sqlite3_bind_int(vpStmt, 1, patientId);
        if (sqlite3_step(vpStmt) == SQLITE_ROW) {
          visitId = sqlite3_column_int(vpStmt, 0);
        }
        sqlite3_finalize(vpStmt);
      }
    }
    if (visitId <= 0) {
      sqlite3_stmt *cStmt = nullptr;
      const char *cSql = "INSERT INTO visits (visit_id, patient_id, visit_date, physician, notes, created_at, updated_at) "
                         "VALUES (?, ?, ?, ?, 'Outpatient Visit', ?, ?);";
      if (sqlite3_prepare_v2(db_, cSql, -1, &cStmt, nullptr) == SQLITE_OK) {
        std::string vCode = "VIS-" + orderCopy.getOrderId();
        sqlite3_bind_text(cStmt, 1, vCode.c_str(), -1, SQLITE_TRANSIENT);
        sqlite3_bind_int(cStmt, 2, patientId > 0 ? patientId : 1);
        int64_t nowTs = std::time(nullptr);
        sqlite3_bind_int64(cStmt, 3, nowTs);
        sqlite3_bind_text(cStmt, 4, orderCopy.getRequestedBy().c_str(), -1, SQLITE_TRANSIENT);
        sqlite3_bind_int64(cStmt, 5, nowTs);
        sqlite3_bind_int64(cStmt, 6, nowTs);
        if (sqlite3_step(cStmt) == SQLITE_DONE) {
          visitId = static_cast<int>(sqlite3_last_insert_rowid(db_));
        }
        sqlite3_finalize(cStmt);
      }
    }
  }
  if (visitId > 0) {
    const std::string invNumber = "INV-" + orderCopy.getOrderId();
    sqlite3_stmt *invStmt = nullptr;
    const char *invSql =
        "INSERT OR IGNORE INTO invoices (invoice_number, visit_id, subtotal, discount_type, "
        "discount_value, net_total, paid, balance, status, created_at) "
        "VALUES (?, ?, ?, ?, ?, ?, 0.0, ?, ?, ?);";
    if (sqlite3_prepare_v2(db_, invSql, -1, &invStmt, nullptr) == SQLITE_OK) {
      sqlite3_bind_text(invStmt, 1, invNumber.c_str(), -1, SQLITE_TRANSIENT);
      sqlite3_bind_int(invStmt, 2, visitId);
      sqlite3_bind_double(invStmt, 3, orderCopy.getPrice());
      sqlite3_bind_text(invStmt, 4, orderCopy.getDiscountType().c_str(), -1, SQLITE_TRANSIENT);
      sqlite3_bind_double(invStmt, 5, orderCopy.getDiscountValue());
      sqlite3_bind_double(invStmt, 6, orderCopy.getNetPrice());
      sqlite3_bind_double(invStmt, 7, orderCopy.getNetPrice());
      std::string invStatus = orderCopy.getNetPrice() > 0.0 ? "UNPAID" : "PAID";
      sqlite3_bind_text(invStmt, 8, invStatus.c_str(), -1, SQLITE_TRANSIENT);
      sqlite3_bind_int64(invStmt, 9, static_cast<int64_t>(std::time(nullptr)));
      sqlite3_step(invStmt);
      sqlite3_finalize(invStmt);
    }
  }

  // Auto-deduct consumable tube/container from inventory
  std::string testName = orderCopy.getTestType();
  std::string container = "";
  if (orderCopy.getTestDefinitionId() > 0) {
    sqlite3_stmt *tdStmt = nullptr;
    if (sqlite3_prepare_v2(db_, "SELECT test_code, name_en, container FROM test_definitions WHERE id = ? LIMIT 1;", -1, &tdStmt, nullptr) == SQLITE_OK) {
      sqlite3_bind_int(tdStmt, 1, orderCopy.getTestDefinitionId());
      if (sqlite3_step(tdStmt) == SQLITE_ROW) {
        const auto *cCode = sqlite3_column_text(tdStmt, 0);
        const auto *cCont = sqlite3_column_text(tdStmt, 2);
        if (cCode) testName = reinterpret_cast<const char*>(cCode);
        if (cCont) container = reinterpret_cast<const char*>(cCont);
      }
      sqlite3_finalize(tdStmt);
    }
  }

  std::string invPattern = "%SST%";
  if (container.find("EDTA") != std::string::npos || testName.find("CBC") != std::string::npos || testName.find("Hemoglobin") != std::string::npos) {
    invPattern = "%EDTA%";
  } else if (container.find("Citrate") != std::string::npos || testName.find("PT") != std::string::npos || testName.find("INR") != std::string::npos || testName.find("APTT") != std::string::npos) {
    invPattern = "%Citrate%";
  } else if (container.find("Fluoride") != std::string::npos || testName.find("Glucose") != std::string::npos) {
    invPattern = "%Fluoride%";
  } else if (testName.find("Urine") != std::string::npos || testName.find("Stool") != std::string::npos) {
    invPattern = "%Container%";
  }

  sqlite3_stmt *deductStmt = nullptr;
  const char *deductSql = "UPDATE inventory_items SET quantity = MAX(0, quantity - 1) WHERE id = (SELECT id FROM inventory_items WHERE name LIKE ? AND status != 'DELETED' AND quantity > 0 ORDER BY id ASC LIMIT 1);";
  if (sqlite3_prepare_v2(db_, deductSql, -1, &deductStmt, nullptr) == SQLITE_OK) {
    sqlite3_bind_text(deductStmt, 1, invPattern.c_str(), -1, SQLITE_TRANSIENT);
    if (sqlite3_step(deductStmt) == SQLITE_DONE && sqlite3_changes(db_) > 0) {
      core::AuditEntry invEntry(core::AuditEntry::ActionType::UPDATE,
                                core::AuditEntry::EntityType::INVENTORY,
                                invPattern, normalizeActor(actor),
                                "Auto-deducted 1 consumable unit for order " + orderCopy.getOrderId() + " (" + testName + ")");
      logAudit(invEntry);
    }
    sqlite3_finalize(deductStmt);
  }

  std::ostringstream details;
  details << "Proben-ID: " << orderCopy.getSampleId()
          << "; Testtyp: " << orderCopy.getTestType()
          << "; Status: " << orderCopy.getStatusString()
          << "; Priorität: " << orderCopy.getPriorityString()
          << "; Preis: " << orderCopy.getPrice()
          << "; Netto: " << orderCopy.getNetPrice();
  core::AuditEntry entry(core::AuditEntry::ActionType::CREATE,
                         core::AuditEntry::EntityType::ORDER,
                         orderCopy.getOrderId(), normalizeActor(actor),
                         details.str());
  if (!logAudit(entry)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  return true;
}

std::unique_ptr<core::Order> Database::getOrder(int id) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  if (sqlite3_get_autocommit(db_)) { clearError(); }

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return nullptr;
  }

  const char *selectSQL = R"(
        SELECT id, order_id, sample_id, test_type, status, priority,
               requested_date, completed_date, requested_by, notes,
               test_definition_id, visit_id, patient_id, price,
               COALESCE(discount_type, 'NONE'), COALESCE(discount_value, 0.0), COALESCE(net_price, price),
               COALESCE(b2b_client_id, 0), COALESCE(b2b_commission_amount, 0.0)
        FROM orders WHERE id = ?;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, selectSQL, -1, &rawStmt, nullptr);

  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return nullptr;
  }

  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_int(stmt.get(), 1, id);
  rc = sqlite3_step(stmt.get());

  if (rc == SQLITE_DONE) {
    setError("Auftrag mit ID " + std::to_string(id) + " nicht gefunden");
    return nullptr;
  } else if (rc != SQLITE_ROW) {
    setError("SQL-Fehler beim Abrufen des Auftrags: " +
             std::string(sqlite3_errmsg(db_)));
    return nullptr;
  }

  try {
    return orderFromRow(stmt.get());
  } catch (const std::exception &e) {
    setError("Fehler beim Verarbeiten des Auftrags: " + std::string(e.what()));
    return nullptr;
  }
}

std::unique_ptr<core::Order>
Database::getOrderByOrderId(const std::string &orderId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return nullptr;
  }

  const char *selectSQL = R"(
        SELECT id, order_id, sample_id, test_type, status, priority,
               requested_date, completed_date, requested_by, notes,
               test_definition_id, visit_id, patient_id, price,
               COALESCE(discount_type, 'NONE'), COALESCE(discount_value, 0.0), COALESCE(net_price, price),
               COALESCE(b2b_client_id, 0), COALESCE(b2b_commission_amount, 0.0)
        FROM orders WHERE order_id = ?;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, selectSQL, -1, &rawStmt, nullptr);

  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return nullptr;
  }

  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_text(stmt.get(), 1, orderId.c_str(), -1, SQLITE_TRANSIENT);
  rc = sqlite3_step(stmt.get());

  if (rc == SQLITE_DONE) {
    setError("Auftrag mit ID '" + orderId + "' nicht gefunden");
    return nullptr;
  } else if (rc != SQLITE_ROW) {
    setError("SQL-Fehler beim Abrufen des Auftrags: " +
             std::string(sqlite3_errmsg(db_)));
    return nullptr;
  }

  try {
    return orderFromRow(stmt.get());
  } catch (const std::exception &e) {
    setError("Fehler beim Verarbeiten des Auftrags: " + std::string(e.what()));
    return nullptr;
  }
}

std::vector<std::unique_ptr<core::Order>>
Database::getOrdersBySampleId(const std::string &sampleId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  std::vector<std::unique_ptr<core::Order>> orders;

  if (sqlite3_get_autocommit(db_)) { clearError(); }

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return orders;
  }

  const char *selectSQL = R"(
        SELECT id, order_id, sample_id, test_type, status, priority,
               requested_date, completed_date, requested_by, notes,
               test_definition_id, visit_id, patient_id, price,
               COALESCE(discount_type, 'NONE'), COALESCE(discount_value, 0.0), COALESCE(net_price, price),
               COALESCE(b2b_client_id, 0), COALESCE(b2b_commission_amount, 0.0)
        FROM orders WHERE sample_id = ? ORDER BY requested_date DESC;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, selectSQL, -1, &rawStmt, nullptr);

  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return orders;
  }

  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_text(stmt.get(), 1, sampleId.c_str(), -1, SQLITE_TRANSIENT);

  while ((rc = sqlite3_step(stmt.get())) == SQLITE_ROW) {
    try {
      orders.push_back(orderFromRow(stmt.get()));
    } catch (const std::exception &e) {
      setError("Fehler beim Verarbeiten des Auftrags: " +
               std::string(e.what()));
      return orders;
    }
  }

  if (rc != SQLITE_DONE) {
    setError("Fehler beim Abrufen der AuftrÃ¤ge: " +
             std::string(sqlite3_errmsg(db_)));
  }

  return orders;
}

std::vector<std::unique_ptr<core::Order>> Database::getAllOrders() {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  std::vector<std::unique_ptr<core::Order>> orders;

  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return orders;
  }

  const char *selectSQL = R"(
        SELECT id, order_id, sample_id, test_type, status, priority,
               requested_date, completed_date, requested_by, notes,
               test_definition_id, visit_id, patient_id, price,
               COALESCE(discount_type, 'NONE'), COALESCE(discount_value, 0.0), COALESCE(net_price, price),
               COALESCE(b2b_client_id, 0), COALESCE(b2b_commission_amount, 0.0)
        FROM orders ORDER BY requested_date DESC;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, selectSQL, -1, &rawStmt, nullptr);

  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return orders;
  }

  auto stmt = makeStatement(rawStmt);

  while ((rc = sqlite3_step(stmt.get())) == SQLITE_ROW) {
    try {
      orders.push_back(orderFromRow(stmt.get()));
    } catch (const std::exception &e) {
      setError("Fehler beim Verarbeiten des Auftrags: " +
               std::string(e.what()));
      return orders;
    }
  }

  if (rc != SQLITE_DONE) {
    setError("Fehler beim Abrufen der AuftrÃ¤ge: " +
             std::string(sqlite3_errmsg(db_)));
  }

  return orders;
}

std::vector<std::unique_ptr<core::Order>>
Database::getOrdersByFilter(const OrderFilter &filter) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  std::vector<std::unique_ptr<core::Order>> orders;

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return orders;
  }

  std::ostringstream query;
  query << R"(
        SELECT id, order_id, sample_id, test_type, status, priority,
               requested_date, completed_date, requested_by, notes,
               test_definition_id, visit_id, patient_id, price,
               COALESCE(discount_type, 'NONE'), COALESCE(discount_value, 0.0), COALESCE(net_price, price),
               COALESCE(b2b_client_id, 0), COALESCE(b2b_commission_amount, 0.0)
        FROM orders
        WHERE 1=1
    )";

  if (!filter.status.empty()) {
    query << " AND status = ?";
  }
  if (!filter.sampleId.empty()) {
    query << " AND sample_id = ?";
  }
  if (!filter.priority.empty()) {
    query << " AND priority = ?";
  }
  if (filter.patientId.has_value() && filter.patientId.value() > 0) {
    query << " AND patient_id = ?";
  }
  query << " ORDER BY requested_date DESC";

  int limitValue = -1;
  int offsetValue = 0;
  if (filter.limit.has_value() && filter.limit.value() > 0) {
    limitValue = filter.limit.value();
    if (filter.offset.has_value() && filter.offset.value() > 0) {
      offsetValue = filter.offset.value();
    }
    query << " LIMIT ? OFFSET ?";
  }

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, query.str().c_str(), -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return orders;
  }
  auto stmt = makeStatement(rawStmt);

  int index = 1;
  if (!filter.status.empty()) {
    sqlite3_bind_text(stmt.get(), index++, filter.status.c_str(), -1,
                      SQLITE_TRANSIENT);
  }
  if (!filter.sampleId.empty()) {
    sqlite3_bind_text(stmt.get(), index++, filter.sampleId.c_str(), -1,
                      SQLITE_TRANSIENT);
  }
  if (!filter.priority.empty()) {
    sqlite3_bind_text(stmt.get(), index++, filter.priority.c_str(), -1,
                      SQLITE_TRANSIENT);
  }
  if (filter.patientId.has_value() && filter.patientId.value() > 0) {
    sqlite3_bind_int(stmt.get(), index++, filter.patientId.value());
  }

  if (limitValue > 0) {
    sqlite3_bind_int(stmt.get(), index++, limitValue);
    sqlite3_bind_int(stmt.get(), index++, offsetValue);
  }

  while ((rc = sqlite3_step(stmt.get())) == SQLITE_ROW) {
    try {
      orders.push_back(orderFromRow(stmt.get()));
    } catch (const std::exception &e) {
      setError("Fehler beim Verarbeiten der AuftrÃ¤ge: " +
               std::string(e.what()));
      return {};
    }
  }

  if (rc != SQLITE_DONE) {
    setError("SQL-Fehler beim Abrufen der AuftrÃ¤ge: " +
             std::string(sqlite3_errmsg(db_)));
    return {};
  }

  return orders;
}

int Database::getOrdersCount(const OrderFilter &filter) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return -1;
  }

  std::ostringstream sql;
  sql << "SELECT COUNT(*) FROM orders WHERE 1=1";
  if (!filter.status.empty())   sql << " AND status = ?";
  if (!filter.sampleId.empty()) sql << " AND sample_id = ?";
  if (!filter.priority.empty()) sql << " AND priority = ?";
  if (filter.patientId.has_value() && filter.patientId.value() > 0) sql << " AND patient_id = ?";
  sql << ";";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, sql.str().c_str(), -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Zaehlen der Auftraege: " + std::string(sqlite3_errmsg(db_)));
    return -1;
  }
  auto stmt = makeStatement(rawStmt);

  int idx = 1;
  if (!filter.status.empty())
    sqlite3_bind_text(stmt.get(), idx++, filter.status.c_str(), -1, SQLITE_TRANSIENT);
  if (!filter.sampleId.empty())
    sqlite3_bind_text(stmt.get(), idx++, filter.sampleId.c_str(), -1, SQLITE_TRANSIENT);
  if (!filter.priority.empty())
    sqlite3_bind_text(stmt.get(), idx++, filter.priority.c_str(), -1, SQLITE_TRANSIENT);
  if (filter.patientId.has_value() && filter.patientId.value() > 0)
    sqlite3_bind_int(stmt.get(), idx++, filter.patientId.value());

  rc = sqlite3_step(stmt.get());
  if (rc != SQLITE_ROW) {
    setError("Fehler beim Zaehlen der Auftraege: " + std::string(sqlite3_errmsg(db_)));
    return -1;
  }
  return static_cast<int>(sqlite3_column_int64(stmt.get(), 0));
}

bool Database::updateOrder(const core::Order &order, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr,
                        &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  // Read existing state inside the transaction so the audit diff reflects
  // the true pre-update state (ISO 15189 audit trail correctness).
  auto existing = getOrder(order.getId());
  if (!existing) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  core::Order orderCopy = order;
  orderCopy.calculateNetPrice();

  const char *updateSQL = R"(
        UPDATE orders SET
            order_id = ?,
            sample_id = ?,
            test_type = ?,
            status = ?,
            priority = ?,
            requested_date = ?,
            completed_date = ?,
            requested_by = ?,
            notes = ?,
            test_definition_id = ?,
            visit_id = ?,
            patient_id = ?,
            price = ?,
            discount_type = ?,
            discount_value = ?,
            net_price = ?
        WHERE id = ?;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  rc = sqlite3_prepare_v2(db_, updateSQL, -1, &rawStmt, nullptr);

  if (rc != SQLITE_OK) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Vorbereiten des UPDATE: " +
             std::string(_rbErr));}
    return false;
  }

  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_text(stmt.get(), 1, orderCopy.getOrderId().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 2, orderCopy.getSampleId().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 3, orderCopy.getTestType().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 4, orderCopy.getStatusString().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 5, orderCopy.getPriorityString().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt.get(), 6, static_cast<sqlite3_int64>(orderCopy.getRequestedDate()));
  sqlite3_bind_int64(stmt.get(), 7, static_cast<sqlite3_int64>(orderCopy.getCompletedDate()));
  sqlite3_bind_text(stmt.get(), 8, orderCopy.getRequestedBy().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 9, orderCopy.getNotes().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt.get(), 10, orderCopy.getTestDefinitionId());
  sqlite3_bind_int(stmt.get(), 11, orderCopy.getVisitId());
  sqlite3_bind_int(stmt.get(), 12, orderCopy.getPatientId());
  sqlite3_bind_double(stmt.get(), 13, orderCopy.getPrice());
  sqlite3_bind_text(stmt.get(), 14, orderCopy.getDiscountType().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_double(stmt.get(), 15, orderCopy.getDiscountValue());
  sqlite3_bind_double(stmt.get(), 16, orderCopy.getNetPrice());
  sqlite3_bind_int(stmt.get(), 17, orderCopy.getId());

  rc = sqlite3_step(stmt.get());

  if (rc != SQLITE_DONE) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Aktualisieren des Auftrags: " +
             std::string(_rbErr));}
    return false;
  }

  std::ostringstream details;
  bool hasChanges = false;
  appendAuditChange(details, hasChanges, "Auftrags-ID",
                    existing->getOrderId(), order.getOrderId());
  appendAuditChange(details, hasChanges, "Proben-ID",
                    existing->getSampleId(), order.getSampleId());
  appendAuditChange(details, hasChanges, "Testtyp",
                    existing->getTestType(), order.getTestType());
  appendAuditChange(details, hasChanges, "Status",
                    existing->getStatusString(), order.getStatusString());
  appendAuditChange(details, hasChanges, "PrioritÃ¤t",
                    existing->getPriorityString(), order.getPriorityString());
  appendAuditChange(details, hasChanges, "Angefragt",
                    std::to_string(existing->getRequestedDate()),
                    std::to_string(order.getRequestedDate()));
  appendAuditChange(details, hasChanges, "Abgeschlossen",
                    std::to_string(existing->getCompletedDate()),
                    std::to_string(order.getCompletedDate()));
  appendAuditChange(details, hasChanges, "Angefragt von",
                    existing->getRequestedBy(), order.getRequestedBy());
  appendAuditChange(details, hasChanges, "Notizen",
                    existing->getNotes(), order.getNotes());

  const std::string detailText =
      hasChanges ? details.str() : "Keine Ã„nderungen";
  core::AuditEntry entry(core::AuditEntry::ActionType::UPDATE,
                         core::AuditEntry::EntityType::ORDER,
                         order.getOrderId(), normalizeActor(actor),
                         detailText);
  if (!logAudit(entry)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  return true;
}

bool Database::deleteOrder(int id, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr,
                        &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  // Read inside transaction so the results-check and the cancellation UPDATE
  // are atomic â€” prevents concurrent createTestResult from slipping between.
  auto existing = getOrder(id);
  if (!existing) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  // Check for active results using a single fast EXISTS query to avoid
  // loading potentially thousands of result rows inside a write transaction.
  {
    const char *checkSQL =
        "SELECT 1 FROM test_results WHERE order_id = ? "
        "AND status NOT IN ('VALIDATED','REJECTED') LIMIT 1;";
    sqlite3_stmt *rawCheck = nullptr;
    if (sqlite3_prepare_v2(db_, checkSQL, -1, &rawCheck, nullptr) != SQLITE_OK) {
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      setError("Fehler beim PrÃ¼fen aktiver Ergebnisse");
      return false;
    }
    auto checkStmt = makeStatement(rawCheck);
    sqlite3_bind_int(checkStmt.get(), 1, existing->getId());
    if (sqlite3_step(checkStmt.get()) == SQLITE_ROW) {
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      setError("Auftrag hat aktive Ergebnisse; Ergebnisse zuerst abschliessen oder ablehnen.");
      return false;
    }
  }

  const char *deleteSQL = "UPDATE orders SET status = ? WHERE id = ?;";

  sqlite3_stmt *rawStmt = nullptr;
  rc = sqlite3_prepare_v2(db_, deleteSQL, -1, &rawStmt, nullptr);

  if (rc != SQLITE_OK) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Vorbereiten des UPDATE: " +
             std::string(_rbErr));}
    return false;
  }

  auto stmt = makeStatement(rawStmt);

  std::string statusStr = core::Order::statusToString(core::Order::Status::CANCELLED);
  sqlite3_bind_text(stmt.get(), 1, statusStr.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt.get(), 2, id);
  rc = sqlite3_step(stmt.get());

  if (rc != SQLITE_DONE) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim LÃ¶schen des Auftrags: " +
             std::string(_rbErr));}
    return false;
  }

  int changes = sqlite3_changes(db_);
  if (changes == 0) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Auftrag mit ID " + std::to_string(id) + " nicht gefunden");
    return false;
  }

  std::ostringstream details;
  details << "Auftrags-ID: " << existing->getOrderId()
          << "; Proben-ID: " << existing->getSampleId()
          << "; Status: " << existing->getStatusString();
  core::AuditEntry entry(core::AuditEntry::ActionType::DELETE,
                         core::AuditEntry::EntityType::ORDER,
                         existing->getOrderId(), normalizeActor(actor),
                         details.str());
  if (!logAudit(entry)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  return true;
}

// ============================================================================
// TestResult-Operationen
// ============================================================================

bool Database::createTestResult(const core::TestResult &result,
                                const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  if (result.getResultId().empty()) {
    setError("Ergebnis-ID darf nicht leer sein");
    return false;
  }
  if (result.getOrderId() <= 0) {
    setError("Auftrags-ID ist ungültig");
    return false;
  }
  if (result.getTestParameter().empty()) {
    setError("Testparameter darf nicht leer sein");
    return false;
  }
  if (result.getValue().empty()) {
    setError("Messwert darf nicht leer sein");
    return false;
  }
  if (result.getUnit().empty()) {
    setError("Einheit darf nicht leer sein");
    return false;
  }

  const std::string computedFlag =
      core::TestResult::flagToString(result.getFlag());

  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr,
                        &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  // Read order inside transaction to avoid TOCTOU race with concurrent
  // deleteOrder — ensures the referenced order still exists at insert time.
  auto order = getOrder(result.getOrderId());
  if (!order) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  int testDefId = result.getTestDefinitionId();
  if (testDefId <= 0 && order && order->getTestDefinitionId() > 0) {
    testDefId = order->getTestDefinitionId();
  }
  if (testDefId <= 0 && !result.getTestParameter().empty()) {
    sqlite3_stmt *tdStmt = nullptr;
    const char *tdSql = "SELECT id FROM test_definitions WHERE test_code = ? LIMIT 1;";
    if (sqlite3_prepare_v2(db_, tdSql, -1, &tdStmt, nullptr) == SQLITE_OK) {
      sqlite3_bind_text(tdStmt, 1, result.getTestParameter().c_str(), -1, SQLITE_TRANSIENT);
      if (sqlite3_step(tdStmt) == SQLITE_ROW) {
        testDefId = sqlite3_column_int(tdStmt, 0);
      }
      sqlite3_finalize(tdStmt);
    }
    if (testDefId <= 0) {
      sqlite3_stmt *insTdStmt = nullptr;
      const char *insTdSql = "INSERT INTO test_definitions (test_code, name_en, is_active) VALUES (?, ?, 1);";
      if (sqlite3_prepare_v2(db_, insTdSql, -1, &insTdStmt, nullptr) == SQLITE_OK) {
        sqlite3_bind_text(insTdStmt, 1, result.getTestParameter().c_str(), -1, SQLITE_TRANSIENT);
        sqlite3_bind_text(insTdStmt, 2, result.getTestParameter().c_str(), -1, SQLITE_TRANSIENT);
        if (sqlite3_step(insTdStmt) == SQLITE_DONE) {
          testDefId = static_cast<int>(sqlite3_last_insert_rowid(db_));
        }
        sqlite3_finalize(insTdStmt);
      }
    }
  }
  if (testDefId <= 0) {
    testDefId = 1;
  }

  bool testDefExists = false;
  if (testDefId > 0) {
    sqlite3_stmt *chkStmt = nullptr;
    if (sqlite3_prepare_v2(db_, "SELECT 1 FROM test_definitions WHERE id = ? LIMIT 1;", -1, &chkStmt, nullptr) == SQLITE_OK) {
      sqlite3_bind_int(chkStmt, 1, testDefId);
      if (sqlite3_step(chkStmt) == SQLITE_ROW) {
        testDefExists = true;
      }
      sqlite3_finalize(chkStmt);
    }
  }
  if (!testDefExists && testDefId > 0) {
    sqlite3_stmt *insStmt = nullptr;
    const char *insSql = "INSERT OR IGNORE INTO test_definitions (id, test_code, name_en, is_active) VALUES (?, ?, ?, 1);";
    if (sqlite3_prepare_v2(db_, insSql, -1, &insStmt, nullptr) == SQLITE_OK) {
      sqlite3_bind_int(insStmt, 1, testDefId);
      std::string code = !result.getTestParameter().empty() ? result.getTestParameter() : ("TEST_" + std::to_string(testDefId));
      sqlite3_bind_text(insStmt, 2, code.c_str(), -1, SQLITE_TRANSIENT);
      sqlite3_bind_text(insStmt, 3, code.c_str(), -1, SQLITE_TRANSIENT);
      sqlite3_step(insStmt);
      sqlite3_finalize(insStmt);
    }
  }

  const char *insertSQL = R"(
        INSERT INTO test_results (result_id, order_id, test_definition_id, value, unit,
                                  reference_range, reference_low, reference_high,
                                  status, flag, measured_date, measured_by, comment, reviewed_date, reviewed_by, validated_date, validated_by, released_date, released_by,
                                  resolved_reference_text, resolved_reference_label, resolved_reference_unit, resolved_reference_min, resolved_reference_max)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
    )";

  sqlite3_stmt *rawStmt = nullptr;
  rc = sqlite3_prepare_v2(db_, insertSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Vorbereiten des INSERT: " +
             std::string(_rbErr));}
    return false;
  }
  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_text(stmt.get(), 1, result.getResultId().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt.get(), 2, result.getOrderId());
  sqlite3_bind_int(stmt.get(), 3, testDefId);
  sqlite3_bind_text(stmt.get(), 4, result.getValue().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 5, result.getUnit().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 6, result.getReferenceRange().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_double(stmt.get(), 7, result.getReferenceLow());
  sqlite3_bind_double(stmt.get(), 8, result.getReferenceHigh());
  sqlite3_bind_text(stmt.get(), 9, result.getStatusString().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 10, computedFlag.c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt.get(), 11,
                     static_cast<sqlite3_int64>(result.getMeasuredDate()));
  sqlite3_bind_text(stmt.get(), 12, result.getMeasuredBy().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 13, result.getComment().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt.get(), 14, result.getReviewedDate());
  sqlite3_bind_text(stmt.get(), 15, result.getReviewedBy().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt.get(), 16, result.getValidatedDate());
  sqlite3_bind_text(stmt.get(), 17, result.getValidatedBy().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt.get(), 18, result.getReleasedDate());
  sqlite3_bind_text(stmt.get(), 19, result.getReleasedBy().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 20, result.getResolvedReferenceText().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 21, result.getResolvedReferenceLabel().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 22, result.getResolvedReferenceUnit().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_double(stmt.get(), 23, result.getResolvedReferenceMin());
  sqlite3_bind_double(stmt.get(), 24, result.getResolvedReferenceMax());

  rc = sqlite3_step(stmt.get());

  if (rc != SQLITE_DONE) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim EinfÃ¼gen des Ergebnisses: " +
             std::string(_rbErr));}
    return false;
  }

  std::ostringstream details;
  details << "Auftrags-ID: " << result.getOrderId()
          << "; Parameter: " << result.getTestParameter()
          << "; Status: " << result.getStatusString();
  if (!result.getValue().empty()) {
    details << "; Wert: " << result.getValue();
  }
  if (!result.getUnit().empty()) {
    details << " " << result.getUnit();
  }
  core::AuditEntry entry(core::AuditEntry::ActionType::CREATE,
                         core::AuditEntry::EntityType::RESULT,
                         result.getResultId(), normalizeActor(actor),
                         details.str());
  if (!logAudit(entry)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  return true;
}

Database::BatchInsertResult
Database::createTestResultsBatch(const std::vector<core::TestResult> &results,
                                 const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  BatchInsertResult result;
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return result;
  }
  if (results.empty()) {
    return result;
  }

  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr,
                        &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return result;
  }

  const char *insertSQL = R"(
        INSERT INTO test_results (result_id, order_id, test_definition_id, value, unit,
                                  reference_range, reference_low, reference_high,
                                  status, flag, measured_date, measured_by, comment, reviewed_date, reviewed_by, validated_date, validated_by, released_date, released_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
    )";

  sqlite3_stmt *rawStmt = nullptr;
  rc = sqlite3_prepare_v2(db_, insertSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Vorbereiten des INSERT: " +
             std::string(_rbErr));}
    return result;
  }
  auto stmt = makeStatement(rawStmt);

  const std::string actorName = normalizeActor(actor);

  for (size_t i = 0; i < results.size(); ++i) {
    const auto &item = results[i];

    auto rollbackAndReturn = [&](const std::string &message) -> BatchInsertResult {
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      result.inserted = 0;
      result.failures.clear();
      BatchInsertError err;
      err.index = i;
      err.message = message;
      result.failures.push_back(err);
      return result;
    };

    if (item.getResultId().empty()) {
      return rollbackAndReturn("Ergebnis-ID darf nicht leer sein");
    }
    if (item.getOrderId() <= 0) {
      return rollbackAndReturn("Auftrags-ID ist ungÃ¼ltig");
    }
    if (item.getTestParameter().empty() && item.getTestDefinitionId() <= 0) {
      return rollbackAndReturn("Testparameter darf nicht leer sein");
    }
    if (item.getValue().empty()) {
      return rollbackAndReturn("Messwert darf nicht leer sein");
    }
    if (item.getUnit().empty()) {
      return rollbackAndReturn("Einheit darf nicht leer sein");
    }

    auto order = getOrder(item.getOrderId());
    if (!order) {
      return rollbackAndReturn(getLastError());
    }
    if (order->getStatus() == core::Order::Status::CANCELLED) {
      return rollbackAndReturn("Order " +
                               std::to_string(item.getOrderId()) +
                               " is cancelled â€” results cannot be added");
    }

    int testDefId = item.getTestDefinitionId();
    if (testDefId <= 0 && order->getTestDefinitionId() > 0) {
      testDefId = order->getTestDefinitionId();
    }
    if (testDefId <= 0 && !item.getTestParameter().empty()) {
      sqlite3_stmt *tdStmt = nullptr;
      const char *tdSql = "SELECT id FROM test_definitions WHERE test_code = ? LIMIT 1;";
      if (sqlite3_prepare_v2(db_, tdSql, -1, &tdStmt, nullptr) == SQLITE_OK) {
        sqlite3_bind_text(tdStmt, 1, item.getTestParameter().c_str(), -1, SQLITE_TRANSIENT);
        if (sqlite3_step(tdStmt) == SQLITE_ROW) {
          testDefId = sqlite3_column_int(tdStmt, 0);
        }
        sqlite3_finalize(tdStmt);
      }
      if (testDefId <= 0) {
        sqlite3_stmt *insTdStmt = nullptr;
        const char *insTdSql = "INSERT INTO test_definitions (test_code, name_en, is_active) VALUES (?, ?, 1);";
        if (sqlite3_prepare_v2(db_, insTdSql, -1, &insTdStmt, nullptr) == SQLITE_OK) {
          sqlite3_bind_text(insTdStmt, 1, item.getTestParameter().c_str(), -1, SQLITE_TRANSIENT);
          sqlite3_bind_text(insTdStmt, 2, item.getTestParameter().c_str(), -1, SQLITE_TRANSIENT);
          if (sqlite3_step(insTdStmt) == SQLITE_DONE) {
            testDefId = static_cast<int>(sqlite3_last_insert_rowid(db_));
          }
          sqlite3_finalize(insTdStmt);
        }
      }
    }
    if (testDefId <= 0) {
      testDefId = 1;
    }

    const std::string computedFlag =
        core::TestResult::flagToString(item.getFlag());

    sqlite3_bind_text(stmt.get(), 1, item.getResultId().c_str(), -1,
                      SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt.get(), 2, item.getOrderId());
    sqlite3_bind_int(stmt.get(), 3, testDefId);
    sqlite3_bind_text(stmt.get(), 4, item.getValue().c_str(), -1,
                      SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(), 5, item.getUnit().c_str(), -1,
                      SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(), 6, item.getReferenceRange().c_str(), -1,
                      SQLITE_TRANSIENT);
    sqlite3_bind_double(stmt.get(), 7, item.getReferenceLow());
    sqlite3_bind_double(stmt.get(), 8, item.getReferenceHigh());
    sqlite3_bind_text(stmt.get(), 9, item.getStatusString().c_str(), -1,
                      SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(), 10, computedFlag.c_str(), -1,
                      SQLITE_TRANSIENT);
    sqlite3_bind_int64(
        stmt.get(), 11,
        static_cast<sqlite3_int64>(item.getMeasuredDate()));
    sqlite3_bind_text(stmt.get(), 12, item.getMeasuredBy().c_str(), -1,
                      SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt.get(), 13, item.getComment().c_str(), -1,
                      SQLITE_TRANSIENT);
    sqlite3_bind_int64(stmt.get(), 14, item.getReviewedDate());
    sqlite3_bind_text(stmt.get(), 15, item.getReviewedBy().c_str(), -1,
                      SQLITE_TRANSIENT);
    sqlite3_bind_int64(stmt.get(), 16, item.getValidatedDate());
    sqlite3_bind_text(stmt.get(), 17, item.getValidatedBy().c_str(), -1,
                      SQLITE_TRANSIENT);
    sqlite3_bind_int64(stmt.get(), 18, item.getReleasedDate());
    sqlite3_bind_text(stmt.get(), 19, item.getReleasedBy().c_str(), -1,
                      SQLITE_TRANSIENT);

    rc = sqlite3_step(stmt.get());
    if (rc != SQLITE_DONE) {
      return rollbackAndReturn(sqlite3_errmsg(db_));
    }

    std::ostringstream details;
    details << "Auftrags-ID: " << item.getOrderId()
            << "; Parameter: " << item.getTestParameter()
            << "; Status: " << item.getStatusString();
    if (!item.getValue().empty()) {
      details << "; Wert: " << item.getValue();
    }
    if (!item.getUnit().empty()) {
      details << " " << item.getUnit();
    }
    core::AuditEntry entry(core::AuditEntry::ActionType::CREATE,
                           core::AuditEntry::EntityType::RESULT,
                           item.getResultId(), actorName, details.str());
    if (!logAudit(entry)) {
      return rollbackAndReturn("Audit log failed: " + getLastError());
    }

    sqlite3_reset(stmt.get());
    sqlite3_clear_bindings(stmt.get());
    result.inserted++;
  }

  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    const std::string commitErr = errMsg ? errMsg : sqlite3_errmsg(db_);
    setError("Fehler beim Commit der Transaktion: " + commitErr);
    sqlite3_free(errMsg);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    result.inserted = 0;
    result.failures.clear();
    BatchInsertError err;
    err.index = results.size();
    err.message = "COMMIT failed: " + commitErr;
    result.failures.push_back(err);
    return result;
  }

  return result;
}

std::unique_ptr<core::TestResult> Database::getTestResult(int id) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  if (sqlite3_get_autocommit(db_)) { clearError(); }

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return nullptr;
  }

  const char *selectSQL = R"(
        SELECT id, result_id, order_id, test_definition_id, value, unit,
               reference_range, reference_low, reference_high,
               status, flag, measured_date, measured_by, comment, reviewed_date, reviewed_by, validated_date, validated_by, released_date, released_by,
               reference_interval_id, reference_interval_version, resolved_reference_label, resolved_at, resolved_reference_min, resolved_reference_max, resolved_reference_text, resolved_reference_unit, resolved_reference_type
        FROM test_results WHERE id = ?;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, selectSQL, -1, &rawStmt, nullptr);

  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return nullptr;
  }

  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_int(stmt.get(), 1, id);
  rc = sqlite3_step(stmt.get());

  if (rc == SQLITE_DONE) {
    setError("Ergebnis mit ID " + std::to_string(id) + " nicht gefunden");
    return nullptr;
  } else if (rc != SQLITE_ROW) {
    setError("SQL-Fehler beim Abrufen des Ergebnisses: " +
             std::string(sqlite3_errmsg(db_)));
    return nullptr;
  }

  try {
    return testResultFromRow(stmt.get());
  } catch (const std::exception &e) {
    setError("Fehler beim Verarbeiten des Ergebnisses: " +
             std::string(e.what()));
    return nullptr;
  }
}

std::unique_ptr<core::TestResult>
Database::getTestResultByResultId(const std::string &resultId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return nullptr;
  }

  const char *selectSQL = R"(
        SELECT id, result_id, order_id, test_definition_id, value, unit,
               reference_range, reference_low, reference_high,
               status, flag, measured_date, measured_by, comment, reviewed_date, reviewed_by, validated_date, validated_by, released_date, released_by,
               reference_interval_id, reference_interval_version, resolved_reference_label, resolved_at, resolved_reference_min, resolved_reference_max, resolved_reference_text, resolved_reference_unit, resolved_reference_type
        FROM test_results WHERE result_id = ?;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, selectSQL, -1, &rawStmt, nullptr);

  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return nullptr;
  }

  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_text(stmt.get(), 1, resultId.c_str(), -1, SQLITE_TRANSIENT);
  rc = sqlite3_step(stmt.get());

  if (rc == SQLITE_DONE) {
    setError("Ergebnis mit ID '" + resultId + "' nicht gefunden");
    return nullptr;
  } else if (rc != SQLITE_ROW) {
    setError("SQL-Fehler beim Abrufen des Ergebnisses: " +
             std::string(sqlite3_errmsg(db_)));
    return nullptr;
  }

  try {
    return testResultFromRow(stmt.get());
  } catch (const std::exception &e) {
    setError("Fehler beim Verarbeiten des Ergebnisses: " +
             std::string(e.what()));
    return nullptr;
  }
}

std::vector<std::unique_ptr<core::TestResult>>
Database::getTestResultsByOrderId(int orderId, std::optional<int> limit,
                                  std::optional<int> offset) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  std::vector<std::unique_ptr<core::TestResult>> results;

  if (sqlite3_get_autocommit(db_)) { clearError(); }

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return results;
  }

  std::ostringstream sql;
  sql << "SELECT id, result_id, order_id, test_definition_id, value, unit, "
         "reference_range, reference_low, reference_high, "
         "status, flag, measured_date, measured_by, comment, reviewed_date, reviewed_by, validated_date, validated_by, released_date, released_by "
         "FROM test_results WHERE order_id = ? ORDER BY id";

  int limitValue = -1;
  int offsetValue = 0;
  if (limit.has_value() && limit.value() > 0) {
    limitValue = limit.value();
    if (offset.has_value() && offset.value() > 0) {
      offsetValue = offset.value();
    }
    sql << " LIMIT ? OFFSET ?";
  }
  sql << ";";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, sql.str().c_str(), -1, &rawStmt, nullptr);

  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return results;
  }

  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_int(stmt.get(), 1, orderId);
  int bindIndex = 2;
  if (limitValue > 0) {
    sqlite3_bind_int(stmt.get(), bindIndex++, limitValue);
    sqlite3_bind_int(stmt.get(), bindIndex++, offsetValue);
  }

  while ((rc = sqlite3_step(stmt.get())) == SQLITE_ROW) {
    try {
      results.push_back(testResultFromRow(stmt.get()));
    } catch (const std::exception &e) {
      setError("Fehler beim Verarbeiten des Ergebnisses: " +
               std::string(e.what()));
      return results;
    }
  }

  if (rc != SQLITE_DONE) {
    setError("Fehler beim Abrufen der Ergebnisse: " +
             std::string(sqlite3_errmsg(db_)));
  }

  return results;
}

int Database::getTestResultsCount(std::optional<int> orderIdFilter) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return -1;
  }

  std::string sql = "SELECT COUNT(*) FROM test_results";
  if (orderIdFilter.has_value()) {
    sql += " WHERE order_id = ?";
  }
  sql += ";";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, sql.c_str(), -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Zaehlen der Ergebnisse: " + std::string(sqlite3_errmsg(db_)));
    return -1;
  }
  auto stmt = makeStatement(rawStmt);

  if (orderIdFilter.has_value()) {
    sqlite3_bind_int(stmt.get(), 1, orderIdFilter.value());
  }

  rc = sqlite3_step(stmt.get());
  if (rc != SQLITE_ROW) {
    setError("Fehler beim Zaehlen der Ergebnisse: " + std::string(sqlite3_errmsg(db_)));
    return -1;
  }
  return static_cast<int>(sqlite3_column_int64(stmt.get(), 0));
}

std::vector<std::unique_ptr<core::TestResult>>
Database::getAllTestResults(std::optional<int> limit,
                            std::optional<int> offset) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  std::vector<std::unique_ptr<core::TestResult>> results;

  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return results;
  }

  std::ostringstream sql;
  sql << "SELECT id, result_id, order_id, test_definition_id, value, unit, "
         "reference_range, reference_low, reference_high, "
         "status, flag, measured_date, measured_by, comment, reviewed_date, reviewed_by, validated_date, validated_by, released_date, released_by "
         "FROM test_results ORDER BY id DESC";

  int limitValue = -1;
  int offsetValue = 0;
  if (limit.has_value() && limit.value() > 0) {
    limitValue = limit.value();
    if (offset.has_value() && offset.value() > 0) {
      offsetValue = offset.value();
    }
    sql << " LIMIT ? OFFSET ?";
  }
  sql << ";";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, sql.str().c_str(), -1, &rawStmt, nullptr);

  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return results;
  }

  auto stmt = makeStatement(rawStmt);

  if (limitValue > 0) {
    sqlite3_bind_int(stmt.get(), 1, limitValue);
    sqlite3_bind_int(stmt.get(), 2, offsetValue);
  }

  while ((rc = sqlite3_step(stmt.get())) == SQLITE_ROW) {
    try {
      results.push_back(testResultFromRow(stmt.get()));
    } catch (const std::exception &e) {
      setError("Fehler beim Verarbeiten des Ergebnisses: " +
               std::string(e.what()));
      return results;
    }
  }

  if (rc != SQLITE_DONE) {
    setError("Fehler beim Abrufen der Ergebnisse: " +
             std::string(sqlite3_errmsg(db_)));
  }

  return results;
}

bool Database::updateTestResult(const core::TestResult &result,
                                const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  // Read existing state inside the transaction so the audit diff reflects
  // the true pre-update state (ISO 15189 audit trail correctness).
  auto existing = getTestResult(result.getId());
  if (!existing) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  if (existing->getStatus() == core::TestResult::Status::CANCELLED) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("REJECTED-Ergebnisse koennen nicht mehr geaendert werden (Terminalzustand).");
    return false;
  }

  if (!updateTestResultCore(result)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  const std::string computedFlag =
      core::TestResult::flagToString(result.evaluateFlag());

  std::ostringstream details;
  bool hasChanges = false;
  appendAuditChange(details, hasChanges, "Parameter",
                    existing->getTestParameter(), result.getTestParameter());
  appendAuditChange(details, hasChanges, "Wert", existing->getValue(),
                    result.getValue());
  appendAuditChange(details, hasChanges, "Einheit", existing->getUnit(),
                    result.getUnit());
  appendAuditChange(details, hasChanges, "Referenzbereich",
                    existing->getReferenceRange(),
                    result.getReferenceRange());
  appendAuditChange(details, hasChanges, "Referenz (low)",
                    std::to_string(existing->getReferenceLow()),
                    std::to_string(result.getReferenceLow()));
  appendAuditChange(details, hasChanges, "Referenz (high)",
                    std::to_string(existing->getReferenceHigh()),
                    std::to_string(result.getReferenceHigh()));
  appendAuditChange(details, hasChanges, "Status",
                    existing->getStatusString(), result.getStatusString());
  appendAuditChange(details, hasChanges, "Flag", existing->getFlagString(),
                    computedFlag);
  appendAuditChange(details, hasChanges, "Gemessen am",
                    std::to_string(existing->getMeasuredDate()),
                    std::to_string(result.getMeasuredDate()));
  appendAuditChange(details, hasChanges, "Gemessen von",
                    existing->getMeasuredBy(), result.getMeasuredBy());
  appendAuditChange(details, hasChanges, "Kommentar",
                    existing->getComment(), result.getComment());

  const std::string detailText =
      hasChanges ? details.str() : "Keine Ã„nderungen";

  core::AuditEntry auditEntry(core::AuditEntry::ActionType::UPDATE,
                              core::AuditEntry::EntityType::RESULT,
                              result.getResultId(), normalizeActor(actor),
                              detailText);
  if (!logAudit(auditEntry)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  return true;
}

bool Database::updateTestResultCore(const core::TestResult &result) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  const std::string computedFlag =
      core::TestResult::flagToString(result.evaluateFlag());
  const char *updateSQL = R"(
        UPDATE test_results SET
            result_id = ?,
            order_id = ?,
            test_definition_id = ?,
            value = ?,
            unit = ?,
            reference_range = ?,
            reference_low = ?,
            reference_high = ?,
            status = ?,
            flag = ?,
            measured_date = ?,
            measured_by = ?,
            comment = ?,
            reviewed_date = ?,
            reviewed_by = ?,
            validated_date = ?,
            validated_by = ?,
            released_date = ?,
            released_by = ?
        WHERE id = ?;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, updateSQL, -1, &rawStmt, nullptr);

  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des UPDATE: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }

  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_text(stmt.get(), 1, result.getResultId().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt.get(), 2, result.getOrderId());
  sqlite3_bind_int(stmt.get(), 3, result.getTestDefinitionId());
  sqlite3_bind_text(stmt.get(), 4, result.getValue().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 5, result.getUnit().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 6, result.getReferenceRange().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_double(stmt.get(), 7, result.getReferenceLow());
  sqlite3_bind_double(stmt.get(), 8, result.getReferenceHigh());
  sqlite3_bind_text(stmt.get(), 9, result.getStatusString().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 10, computedFlag.c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt.get(), 11,
                     static_cast<sqlite3_int64>(result.getMeasuredDate()));
  sqlite3_bind_text(stmt.get(), 12, result.getMeasuredBy().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 13, result.getComment().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt.get(), 14, result.getReviewedDate());
  sqlite3_bind_text(stmt.get(), 15, result.getReviewedBy().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt.get(), 16, result.getValidatedDate());
  sqlite3_bind_text(stmt.get(), 17, result.getValidatedBy().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt.get(), 18, result.getReleasedDate());
  sqlite3_bind_text(stmt.get(), 19, result.getReleasedBy().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt.get(), 20, result.getId());

  rc = sqlite3_step(stmt.get());

  if (rc != SQLITE_DONE) {
    setError("Fehler beim Aktualisieren des Ergebnisses: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }

  if (sqlite3_changes(db_) == 0) {
    static const char *existsSQL =
        "SELECT 1 FROM test_results WHERE id = ? LIMIT 1;";
    sqlite3_stmt *existsStmtRaw = nullptr;
    int existsRc =
        sqlite3_prepare_v2(db_, existsSQL, -1, &existsStmtRaw, nullptr);
    if (existsRc != SQLITE_OK) {
      setError("Fehler beim PrÃ¼fen des Ergebnisses: " +
               std::string(sqlite3_errmsg(db_)));
      return false;
    }
    auto existsStmt = makeStatement(existsStmtRaw);
    sqlite3_bind_int(existsStmt.get(), 1, result.getId());
    existsRc = sqlite3_step(existsStmt.get());

    if (existsRc == SQLITE_ROW) {
      return true;
    }

    if (existsRc == SQLITE_DONE) {
      setError("Ergebnis mit ID " + std::to_string(result.getId()) +
               " nicht gefunden");
    } else {
      setError("Fehler beim PrÃ¼fen des Ergebnisses: " +
               std::string(sqlite3_errmsg(db_)));
    }
    return false;
  }

  return true;
}

bool Database::updateTestResultWithAudit(const core::TestResult &result,
                                         const std::string &user) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr,
                        &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  auto existing = getTestResult(result.getId());
  if (!existing) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    if (!hasError()) {
      setError("Ergebnis mit ID " + std::to_string(result.getId()) +
               " nicht gefunden");
    }
    return false;
  }

  if (existing->getStatus() == core::TestResult::Status::CANCELLED) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("REJECTED-Ergebnisse koennen nicht mehr geaendert werden (Terminalzustand).");
    return false;
  }

  if (!updateTestResultCore(result)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  const std::string computedFlag =
      core::TestResult::flagToString(result.evaluateFlag());

  std::ostringstream details;
  bool hasChanges = false;
  appendAuditChange(details, hasChanges, "Parameter",
                    existing->getTestParameter(), result.getTestParameter());
  appendAuditChange(details, hasChanges, "Wert", existing->getValue(),
                    result.getValue());
  appendAuditChange(details, hasChanges, "Einheit", existing->getUnit(),
                    result.getUnit());
  appendAuditChange(details, hasChanges, "Referenzbereich",
                    existing->getReferenceRange(),
                    result.getReferenceRange());
  appendAuditChange(details, hasChanges, "Referenz (low)",
                    std::to_string(existing->getReferenceLow()),
                    std::to_string(result.getReferenceLow()));
  appendAuditChange(details, hasChanges, "Referenz (high)",
                    std::to_string(existing->getReferenceHigh()),
                    std::to_string(result.getReferenceHigh()));
  appendAuditChange(details, hasChanges, "Status",
                    existing->getStatusString(), result.getStatusString());
  appendAuditChange(details, hasChanges, "Flag", existing->getFlagString(),
                    computedFlag);
  appendAuditChange(details, hasChanges, "Gemessen am",
                    std::to_string(existing->getMeasuredDate()),
                    std::to_string(result.getMeasuredDate()));
  appendAuditChange(details, hasChanges, "Gemessen von",
                    existing->getMeasuredBy(), result.getMeasuredBy());
  appendAuditChange(details, hasChanges, "Kommentar",
                    existing->getComment(), result.getComment());

  const std::string detailText =
      hasChanges ? details.str() : "Keine Ã„nderungen";
  core::AuditEntry entry(core::AuditEntry::ActionType::UPDATE,
                         core::AuditEntry::EntityType::RESULT,
                         result.getResultId(), normalizeActor(user),
                         detailText);
  if (!logAudit(entry)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  return true;
}

bool Database::exportValidatedResultsToCsv(const std::string &filePath,
                                           const std::string &user,
                                           std::optional<int> orderId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  // Begin transaction first so that the file write and audit entry are atomic:
  // either both succeed or neither is visible.
  char *txErrMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr,
                        &txErrMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(txErrMsg ? txErrMsg : sqlite3_errmsg(db_)));
    sqlite3_free(txErrMsg);
    return false;
  }

  std::ofstream output(filePath);
  if (!output.is_open()) {
    setError("Exportdatei konnte nicht geschrieben werden");
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  output << "result_id,order_id,test_parameter,value,unit,reference_low,"
            "reference_high,status,flag,measured_date,measured_by,comment\n";

  std::ostringstream selectSql;
  selectSql
      << "SELECT tr.result_id, tr.order_id, COALESCE(td.test_code, o.test_type, '') AS test_parameter, tr.value, tr.unit, "
         "tr.reference_low, tr.reference_high, tr.status, tr.flag, tr.measured_date, "
         "tr.measured_by, tr.comment FROM test_results tr "
         "LEFT JOIN test_definitions td ON tr.test_definition_id = td.id "
         "LEFT JOIN orders o ON tr.order_id = o.id "
         "WHERE (tr.status = 'TECHNICALLY_VALIDATED' OR tr.status = 'VALIDATED' OR tr.status = 'FINAL')";
  if (orderId.has_value()) {
    selectSql << " AND tr.order_id = ?";
  }
  selectSql << " ORDER BY tr.id;";

  sqlite3_stmt *rawStmt = nullptr;
  rc = sqlite3_prepare_v2(db_, selectSql.str().c_str(), -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    output.close();
    std::remove(filePath.c_str());
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }
  auto stmt = makeStatement(rawStmt);

  int bindIndex = 1;
  if (orderId.has_value()) {
    sqlite3_bind_int(stmt.get(), bindIndex++, *orderId);
  }

  int exported = 0;
  std::vector<std::string> exportedResultIds;
  while ((rc = sqlite3_step(stmt.get())) == SQLITE_ROW) {
    exportedResultIds.push_back(columnText(stmt.get(), 0));
    output << escapeCsvField(columnText(stmt.get(), 0)) << ","
           << escapeCsvField(columnText(stmt.get(), 1)) << ","
           << escapeCsvField(columnText(stmt.get(), 2)) << ","
           << escapeCsvField(columnText(stmt.get(), 3)) << ","
           << escapeCsvField(columnText(stmt.get(), 4)) << ","
           << escapeCsvField(columnText(stmt.get(), 5)) << ","
           << escapeCsvField(columnText(stmt.get(), 6)) << ","
           << escapeCsvField(columnText(stmt.get(), 7)) << ","
           << escapeCsvField(columnText(stmt.get(), 8)) << ","
           << escapeCsvField(columnText(stmt.get(), 9)) << ","
           << escapeCsvField(columnText(stmt.get(), 10)) << ","
           << escapeCsvField(columnText(stmt.get(), 11)) << "\n";
    exported++;
  }

  if (rc != SQLITE_DONE) {
    setError("Fehler beim Abrufen der Ergebnisse: " +
             std::string(sqlite3_errmsg(db_)));
    output.close();
    std::remove(filePath.c_str());
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  if (exported == 0) {
    output.close();
    std::remove(filePath.c_str());
    setError("Keine validierten Ergebnisse zum Export");
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  if (!output) {
    setError("Fehler beim Schreiben der Exportdatei");
    output.close();
    std::remove(filePath.c_str());
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  const std::string actor = normalizeActor(user);
  const std::string details = "Export: " + maskPathForAudit(filePath) +
                              "; Anzahl: " + std::to_string(exported);

  for (const auto &resultId : exportedResultIds) {
    core::AuditEntry entry(core::AuditEntry::ActionType::EXPORT,
                           core::AuditEntry::EntityType::RESULT, resultId,
                           actor, details);
    if (!logAudit(entry)) {
      output.close();
      std::remove(filePath.c_str());
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      return false;
    }
  }

  char *commitErrMsg = nullptr;
  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &commitErrMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit der Transaktion: " +
             std::string(commitErrMsg ? commitErrMsg : sqlite3_errmsg(db_)));
    sqlite3_free(commitErrMsg);
    output.close();
    std::remove(filePath.c_str());
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  return true;
}

bool Database::validateTestResult(const std::string &resultId,
                                  const std::string &user) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr,
                        &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  auto result = getTestResultByResultId(resultId);
  if (!result) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  // Terminal-state guard: REJECTED results cannot be promoted to VALIDATED
  if (result->getStatus() == core::TestResult::Status::CANCELLED) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("REJECTED-Ergebnisse koennen nicht validiert werden (Terminalzustand).");
    return false;
  }
  if (result->getStatus() == core::TestResult::Status::TECHNICALLY_VALIDATED) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Ergebnis ist bereits validiert.");
    return false;
  }

  std::string oldStatus = result->getStatusString();
  result->setStatus(core::TestResult::Status::TECHNICALLY_VALIDATED);

  if (!updateTestResultCore(*result)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  core::AuditEntry entry(
      core::AuditEntry::ActionType::VALIDATE,
      core::AuditEntry::EntityType::RESULT, resultId, normalizeActor(user),
      "Status: " + oldStatus + " -> " + result->getStatusString());
  if (!logAudit(entry)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  return true;
}

bool Database::deleteTestResult(int id, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr,
                        &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  // Read inside transaction so the audit diff reflects true pre-delete state
  // and is atomic with the soft-delete UPDATE (ISO 15189 audit correctness).
  auto existing = getTestResult(id);
  if (!existing) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  const char *deleteSQL = "UPDATE test_results SET status = ? WHERE id = ?;";

  sqlite3_stmt *rawStmt = nullptr;
  rc = sqlite3_prepare_v2(db_, deleteSQL, -1, &rawStmt, nullptr);

  if (rc != SQLITE_OK) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Vorbereiten des UPDATE: " +
             std::string(_rbErr));}
    return false;
  }

  auto stmt = makeStatement(rawStmt);

  std::string statusStr = core::TestResult::statusToString(core::TestResult::Status::CANCELLED);
  sqlite3_bind_text(stmt.get(), 1, statusStr.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt.get(), 2, id);
  rc = sqlite3_step(stmt.get());

  if (rc != SQLITE_DONE) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim LÃ¶schen des Ergebnisses: " +
             std::string(_rbErr));}
    return false;
  }

  int changes = sqlite3_changes(db_);
  if (changes == 0) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Ergebnis mit ID " + std::to_string(id) + " nicht gefunden");
    return false;
  }

  std::ostringstream details;
  details << "Ergebnis-ID: " << existing->getResultId()
          << "; Parameter: " << existing->getTestParameter()
          << "; Status: " << existing->getStatusString();
  core::AuditEntry entry(core::AuditEntry::ActionType::DELETE,
                         core::AuditEntry::EntityType::RESULT,
                         existing->getResultId(), normalizeActor(actor),
                         details.str());
  if (!logAudit(entry)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  return true;
}

// ============================================================================
// Statistik-Operationen
// ============================================================================

Database::EntityStats Database::getSampleStats(const StatsFilter &filter) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  EntityStats stats;
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return stats;
  }

  const auto filterSql = buildStatsFilter(filter, "registration_date");
  const std::string totalSQL =
      "SELECT COUNT(*) FROM samples" + filterSql.whereClause + ";";
  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, totalSQL.c_str(), -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des COUNT: " +
             std::string(sqlite3_errmsg(db_)));
    return stats;
  }
  auto stmt = makeStatement(rawStmt);
  if (!bindStatsFilter(stmt.get(), filterSql.bindings)) {
    setError("Fehler beim Binden der Statistik-Filter");
    return stats;
  }
  rc = sqlite3_step(stmt.get());
  if (rc == SQLITE_ROW) {
    stats.total = sqlite3_column_int(stmt.get(), 0);
  } else {
    setError("Fehler beim Abrufen der Statistik: " +
             std::string(sqlite3_errmsg(db_)));
    return stats;
  }

  const std::vector<std::string> sampleStatuses = {
      core::Sample::statusToString(core::Sample::Status::REGISTERED),
      core::Sample::statusToString(core::Sample::Status::IN_ANALYSIS),
      core::Sample::statusToString(core::Sample::Status::ANALYZED),
      core::Sample::statusToString(core::Sample::Status::VALIDATED),
      core::Sample::statusToString(core::Sample::Status::ARCHIVED)};
  stats.byStatus.reserve(sampleStatuses.size());
  for (const auto &status : sampleStatuses) {
    stats.byStatus.push_back(StatusCount{status, 0});
  }

  const std::string statusSQL =
      "SELECT status, COUNT(*) FROM samples" + filterSql.whereClause +
      " GROUP BY status;";
  rawStmt = nullptr;
  rc = sqlite3_prepare_v2(db_, statusSQL.c_str(), -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten der Status-Statistik: " +
             std::string(sqlite3_errmsg(db_)));
    return stats;
  }
  stmt = makeStatement(rawStmt);
  if (!bindStatsFilter(stmt.get(), filterSql.bindings)) {
    setError("Fehler beim Binden der Statistik-Filter");
    return stats;
  }
  while ((rc = sqlite3_step(stmt.get())) == SQLITE_ROW) {
    const std::string status = columnText(stmt.get(), 0);
    const int count = sqlite3_column_int(stmt.get(), 1);
    bool updated = false;
    for (auto &entry : stats.byStatus) {
      if (entry.status == status) {
        entry.count = count;
        updated = true;
        break;
      }
    }
    if (!updated) {
      stats.byStatus.push_back(StatusCount{status, count});
    }
  }
  if (rc != SQLITE_DONE) {
    setError("Fehler beim Abrufen der Status-Statistiken: " +
             std::string(sqlite3_errmsg(db_)));
  }

  return stats;
}

Database::EntityStats Database::getOrderStats(const StatsFilter &filter) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  EntityStats stats;
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return stats;
  }

  const auto filterSql = buildStatsFilter(filter, "requested_date");
  const std::string totalSQL =
      "SELECT COUNT(*) FROM orders" + filterSql.whereClause + ";";
  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, totalSQL.c_str(), -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des COUNT: " +
             std::string(sqlite3_errmsg(db_)));
    return stats;
  }
  auto stmt = makeStatement(rawStmt);
  if (!bindStatsFilter(stmt.get(), filterSql.bindings)) {
    setError("Fehler beim Binden der Statistik-Filter");
    return stats;
  }
  rc = sqlite3_step(stmt.get());
  if (rc == SQLITE_ROW) {
    stats.total = sqlite3_column_int(stmt.get(), 0);
  } else {
    setError("Fehler beim Abrufen der Statistik: " +
             std::string(sqlite3_errmsg(db_)));
    return stats;
  }

  const std::vector<std::string> orderStatuses = {
      core::Order::statusToString(core::Order::Status::REQUESTED),
      core::Order::statusToString(core::Order::Status::IN_PROGRESS),
      core::Order::statusToString(core::Order::Status::COMPLETED),
      core::Order::statusToString(core::Order::Status::VALIDATED),
      core::Order::statusToString(core::Order::Status::CANCELLED)};
  stats.byStatus.reserve(orderStatuses.size());
  for (const auto &status : orderStatuses) {
    stats.byStatus.push_back(StatusCount{status, 0});
  }

  const std::string statusSQL =
      "SELECT status, COUNT(*) FROM orders" + filterSql.whereClause +
      " GROUP BY status;";
  rawStmt = nullptr;
  rc = sqlite3_prepare_v2(db_, statusSQL.c_str(), -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten der Status-Statistik: " +
             std::string(sqlite3_errmsg(db_)));
    return stats;
  }
  stmt = makeStatement(rawStmt);
  if (!bindStatsFilter(stmt.get(), filterSql.bindings)) {
    setError("Fehler beim Binden der Statistik-Filter");
    return stats;
  }
  while ((rc = sqlite3_step(stmt.get())) == SQLITE_ROW) {
    const std::string status = columnText(stmt.get(), 0);
    const int count = sqlite3_column_int(stmt.get(), 1);
    bool updated = false;
    for (auto &entry : stats.byStatus) {
      if (entry.status == status) {
        entry.count = count;
        updated = true;
        break;
      }
    }
    if (!updated) {
      stats.byStatus.push_back(StatusCount{status, count});
    }
  }
  if (rc != SQLITE_DONE) {
    setError("Fehler beim Abrufen der Status-Statistiken: " +
             std::string(sqlite3_errmsg(db_)));
  }

  return stats;
}

Database::EntityStats Database::getResultStats(const StatsFilter &filter) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  EntityStats stats;
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return stats;
  }

  const auto filterSql = buildStatsFilter(filter, "measured_date");
  const std::string totalSQL =
      "SELECT COUNT(*) FROM test_results" + filterSql.whereClause + ";";
  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, totalSQL.c_str(), -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des COUNT: " +
             std::string(sqlite3_errmsg(db_)));
    return stats;
  }
  auto stmt = makeStatement(rawStmt);
  if (!bindStatsFilter(stmt.get(), filterSql.bindings)) {
    setError("Fehler beim Binden der Statistik-Filter");
    return stats;
  }
  rc = sqlite3_step(stmt.get());
  if (rc == SQLITE_ROW) {
    stats.total = sqlite3_column_int(stmt.get(), 0);
  } else {
    setError("Fehler beim Abrufen der Statistik: " +
             std::string(sqlite3_errmsg(db_)));
    return stats;
  }

  const std::vector<std::string> resultStatuses = {
      core::TestResult::statusToString(core::TestResult::Status::PENDING),
      core::TestResult::statusToString(core::TestResult::Status::ENTERED),
      core::TestResult::statusToString(core::TestResult::Status::TECHNICALLY_VALIDATED),
      core::TestResult::statusToString(core::TestResult::Status::CLINICALLY_REVIEWED),
      core::TestResult::statusToString(core::TestResult::Status::FINAL),
      core::TestResult::statusToString(core::TestResult::Status::AMENDED),
      core::TestResult::statusToString(core::TestResult::Status::CANCELLED)};
  stats.byStatus.reserve(resultStatuses.size());
  for (const auto &status : resultStatuses) {
    stats.byStatus.push_back(StatusCount{status, 0});
  }

  const std::string statusSQL =
      "SELECT status, COUNT(*) FROM test_results" + filterSql.whereClause +
      " GROUP BY status;";
  rawStmt = nullptr;
  rc = sqlite3_prepare_v2(db_, statusSQL.c_str(), -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten der Status-Statistik: " +
             std::string(sqlite3_errmsg(db_)));
    return stats;
  }
  stmt = makeStatement(rawStmt);
  if (!bindStatsFilter(stmt.get(), filterSql.bindings)) {
    setError("Fehler beim Binden der Statistik-Filter");
    return stats;
  }
  while ((rc = sqlite3_step(stmt.get())) == SQLITE_ROW) {
    const std::string status = columnText(stmt.get(), 0);
    const int count = sqlite3_column_int(stmt.get(), 1);
    bool updated = false;
    for (auto &entry : stats.byStatus) {
      if (entry.status == status) {
        entry.count = count;
        updated = true;
        break;
      }
    }
    if (!updated) {
      stats.byStatus.push_back(StatusCount{status, count});
    }
  }
  if (rc != SQLITE_DONE) {
    setError("Fehler beim Abrufen der Status-Statistiken: " +
             std::string(sqlite3_errmsg(db_)));
  }

  return stats;
}

std::vector<Database::StatusCount> Database::getOrderPriorityStats() {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  std::vector<StatusCount> result;
  if (!isOpen_) return result;
  const char *sql =
      "SELECT priority, COUNT(*) as cnt FROM orders "
      "WHERE status != 'CANCELLED' GROUP BY priority ORDER BY cnt DESC";
  sqlite3_stmt *rawStmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &rawStmt, nullptr) != SQLITE_OK) {
    return result;
  }
  auto stmt = makeStatement(rawStmt);
  while (sqlite3_step(stmt.get()) == SQLITE_ROW) {
    StatusCount sc;
    sc.status = columnText(stmt.get(), 0);
    sc.count = sqlite3_column_int(stmt.get(), 1);
    result.push_back(sc);
  }
  return result;
}

int Database::getCriticalResultCount() {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  if (!isOpen_) return 0;
  const char *sql =
      "SELECT COUNT(*) FROM test_results "
      "WHERE flag = 'CRITICAL' AND status != 'REJECTED'";
  sqlite3_stmt *rawStmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &rawStmt, nullptr) != SQLITE_OK) {
    return 0;
  }
  auto stmt = makeStatement(rawStmt);
  if (sqlite3_step(stmt.get()) == SQLITE_ROW) {
    return sqlite3_column_int(stmt.get(), 0);
  }
  return 0;
}

bool Database::exportStatsReportToCsv(
    const std::string &filePath, const StatsFilter &sampleFilter,
    const StatsFilter &orderFilter, const StatsFilter &resultFilter,
    const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  const auto sampleStats = getSampleStats(sampleFilter);
  if (hasError()) {
    return false;
  }
  const auto orderStats = getOrderStats(orderFilter);
  if (hasError()) {
    return false;
  }
  const auto resultStats = getResultStats(resultFilter);
  if (hasError()) {
    return false;
  }

  std::ofstream output(filePath);
  if (!output.is_open()) {
    setError("Exportdatei konnte nicht geschrieben werden");
    output.close();
    std::remove(filePath.c_str());
    return false;
  }

  auto formatDate = [](const std::optional<std::time_t> &value) {
    if (!value.has_value()) {
      return std::string("none");
    }
    std::tm tm{}; localtime_r(&value.value(), &tm);
    std::ostringstream ss;
    ss << std::put_time(&tm, "%Y-%m-%d");
    return ss.str();
  };

  output << "# sample_filter status="
         << (sampleFilter.status.has_value() ? sampleFilter.status.value()
                                             : "any")
         << " from=" << formatDate(sampleFilter.fromDate)
         << " to=" << formatDate(sampleFilter.toDate) << "\n";
  output << "# order_filter status="
         << (orderFilter.status.has_value() ? orderFilter.status.value() : "any")
         << " from=" << formatDate(orderFilter.fromDate)
         << " to=" << formatDate(orderFilter.toDate) << "\n";
  output << "# result_filter status="
         << (resultFilter.status.has_value() ? resultFilter.status.value()
                                             : "any")
         << " from=" << formatDate(resultFilter.fromDate)
         << " to=" << formatDate(resultFilter.toDate) << "\n";

  output << "entity,status,count\n";

  auto countFor = [](const std::vector<StatusCount> &entries,
                     const std::string &status) {
    for (const auto &entry : entries) {
      if (entry.status == status) {
        return entry.count;
      }
    }
    return 0;
  };

  auto writeEntity = [&](const std::string &entity, int total,
                         const std::vector<std::string> &statuses,
                         const std::vector<StatusCount> &entries) {
    output << entity << ",TOTAL," << total << "\n";
    for (const auto &status : statuses) {
      output << entity << "," << escapeCsvField(status) << ","
             << countFor(entries, status) << "\n";
    }
  };

  const std::vector<std::string> sampleStatuses = {
      core::Sample::statusToString(core::Sample::Status::REGISTERED),
      core::Sample::statusToString(core::Sample::Status::IN_ANALYSIS),
      core::Sample::statusToString(core::Sample::Status::ANALYZED),
      core::Sample::statusToString(core::Sample::Status::VALIDATED),
      core::Sample::statusToString(core::Sample::Status::ARCHIVED)};
  const std::vector<std::string> orderStatuses = {
      core::Order::statusToString(core::Order::Status::REQUESTED),
      core::Order::statusToString(core::Order::Status::IN_PROGRESS),
      core::Order::statusToString(core::Order::Status::COMPLETED),
      core::Order::statusToString(core::Order::Status::VALIDATED),
      core::Order::statusToString(core::Order::Status::CANCELLED)};
  const std::vector<std::string> resultStatuses = {
      core::TestResult::statusToString(core::TestResult::Status::PENDING),
      core::TestResult::statusToString(core::TestResult::Status::ENTERED),
      core::TestResult::statusToString(core::TestResult::Status::TECHNICALLY_VALIDATED),
      core::TestResult::statusToString(core::TestResult::Status::CANCELLED),
      core::TestResult::statusToString(core::TestResult::Status::PENDING)};

  writeEntity("samples", sampleStats.total, sampleStatuses,
              sampleStats.byStatus);
  writeEntity("orders", orderStats.total, orderStatuses, orderStats.byStatus);
  writeEntity("results", resultStats.total, resultStatuses,
              resultStats.byStatus);

  if (!output) {
    setError("Fehler beim Schreiben der Exportdatei");
    output.close();
    std::remove(filePath.c_str());
    return false;
  }

  std::ostringstream details;
  details << "Export stats report: " << maskPathForAudit(filePath)
          << "; sample_status="
          << (sampleFilter.status.has_value() ? sampleFilter.status.value()
                                              : "any")
          << "; sample_from=" << formatDate(sampleFilter.fromDate)
          << "; sample_to=" << formatDate(sampleFilter.toDate)
          << "; order_status="
          << (orderFilter.status.has_value() ? orderFilter.status.value()
                                             : "any")
          << "; order_from=" << formatDate(orderFilter.fromDate)
          << "; order_to=" << formatDate(orderFilter.toDate)
          << "; result_status="
          << (resultFilter.status.has_value() ? resultFilter.status.value()
                                              : "any")
          << "; result_from=" << formatDate(resultFilter.fromDate)
          << "; result_to=" << formatDate(resultFilter.toDate);

  core::AuditEntry auditEntry(core::AuditEntry::ActionType::EXPORT,
                              core::AuditEntry::EntityType::SYSTEM,
                              "stats_report", normalizeActor(actor),
                              details.str());
  if (!logAudit(auditEntry)) {
    std::remove(filePath.c_str());
    return false;
  }

  return true;
}

// ============================================================================
// Audit-Operationen
// ============================================================================

bool Database::logAudit(const core::AuditEntry &entry) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  // Hash-chain atomicity strategy:
  // - If we are already inside a caller-managed transaction (BEGIN IMMEDIATE),
  //   we rely on that transaction's exclusive lock â€” no nested BEGIN needed.
  // - If we are in autocommit mode (standalone call), we start our own
  //   BEGIN IMMEDIATE to prevent concurrent writes racing between the
  //   hash SELECT and the INSERT.
  const bool ownTransaction = (sqlite3_get_autocommit(db_) != 0);

  if (ownTransaction) {
    char *txErrMsg = nullptr;
    const int txRc = sqlite3_exec(db_, "BEGIN IMMEDIATE;", nullptr, nullptr, &txErrMsg);
    if (txRc != SQLITE_OK) {
      const std::string txErr = txErrMsg ? txErrMsg : sqlite3_errmsg(db_);
      sqlite3_free(txErrMsg);
      setError("Fehler beim Starten der Hash-Chain-Transaktion: " + txErr);
      return false;
    }
  }

  // Fetch the last chain_hash (within the active transaction).
  // Skip pre-migration rows that have empty chain_hash so they don't
  // break the chain by supplying the genesis hash when a real chain exists.
  std::string prevHash(64, '0');
  {
    sqlite3_stmt *hashRaw = nullptr;
    const char *hashSql =
        "SELECT chain_hash FROM audit_log WHERE chain_hash IS NOT NULL AND chain_hash != '' ORDER BY id DESC LIMIT 1;";
    if (sqlite3_prepare_v2(db_, hashSql, -1, &hashRaw, nullptr) == SQLITE_OK) {
      auto hashStmt = makeStatement(hashRaw);
      if (sqlite3_step(hashStmt.get()) == SQLITE_ROW) {
        const auto *text = reinterpret_cast<const char *>(
            sqlite3_column_text(hashStmt.get(), 0));
        if (text && *text) {
          prevHash = text;
        }
      }
    }
  }

  const std::string actionStr    = entry.getActionString();
  const std::string entityStr    = entry.getEntityString();
  const std::string entityId     = entry.getEntityId();
  const std::string user         = entry.getUser();
  const std::string timestampStr = std::to_string(
      static_cast<long long>(entry.getTimestamp()));
  const std::string details      = entry.getDetails();

  const std::string newHash = computeAuditHash(
      auditHmacKey_, prevHash, actionStr, entityStr, entityId, user, timestampStr, details);

  // Fail-closed: an empty/short hash means HMAC computation failed. Never insert
  // a chain-breaking row (it would look like tampering to verifyAuditChain and
  // report success to the caller). Abort the audit write instead.
  if (newHash.size() != 64) {
    if (ownTransaction) {
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    }
    setError("Audit-Hash-Berechnung fehlgeschlagen (chain_hash leer)");
    return false;
  }

  const char *insertSQL = R"(
        INSERT INTO audit_log (action, entity, entity_id, user, timestamp, details, chain_hash)
        VALUES (?, ?, ?, ?, ?, ?, ?);
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, insertSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    const std::string prepErr = sqlite3_errmsg(db_);
    if (ownTransaction) {
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    }
    setError("Fehler beim Vorbereiten des INSERT: " + prepErr);
    return false;
  }
  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_text(stmt.get(), 1, actionStr.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 2, entityStr.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 3, entityId.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 4, user.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt.get(), 5,
                     static_cast<sqlite3_int64>(entry.getTimestamp()));
  sqlite3_bind_text(stmt.get(), 6, details.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 7, newHash.c_str(), -1, SQLITE_TRANSIENT);

  rc = sqlite3_step(stmt.get());

  if (rc != SQLITE_DONE) {
    const std::string stepErr = sqlite3_errmsg(db_);
    if (ownTransaction) {
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    }
    setError("Fehler beim EinfÃ¼gen des Audit-Eintrags: " + stepErr);
    return false;
  }

  if (ownTransaction) {
    char *commitErr = nullptr;
    if (sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &commitErr) != SQLITE_OK) {
      const std::string cErr = commitErr ? commitErr : sqlite3_errmsg(db_);
      sqlite3_free(commitErr);
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      setError("Fehler beim Commit des Audit-Eintrags: " + cErr);
      return false;
    }
  }

  return true;
}

std::string Database::getLastAuditHash() {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  if (!isOpen_ || db_ == nullptr) {
    return std::string(64, '0');
  }
  sqlite3_stmt *rawStmt = nullptr;
  // Skip pre-migration rows with empty chain_hash â€” they must not be treated
  // as the chain tail, since verifyAuditChain also skips them.
  const char *sql =
      "SELECT chain_hash FROM audit_log WHERE chain_hash IS NOT NULL AND chain_hash != '' ORDER BY id DESC LIMIT 1;";
  if (sqlite3_prepare_v2(db_, sql, -1, &rawStmt, nullptr) != SQLITE_OK) {
    return std::string(64, '0');
  }
  auto handle = makeStatement(rawStmt);
  std::string hash(64, '0');
  if (sqlite3_step(handle.get()) == SQLITE_ROW) {
    const auto *text =
        reinterpret_cast<const char *>(sqlite3_column_text(handle.get(), 0));
    if (text && *text) {
      hash = text;
    }
  }
  return hash;
}

bool Database::verifyAuditChain(std::string &firstBrokenAt) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  firstBrokenAt.clear();

  if (!isOpen_ || db_ == nullptr) {
    firstBrokenAt = "database not open";
    return false;
  }

  // BEGIN DEFERRED gives a consistent read snapshot across all chunks so that
  // concurrent writes cannot shift rows between LIMIT/OFFSET fetches and cause
  // rows to be silently skipped or double-read.
  if (sqlite3_exec(db_, "BEGIN DEFERRED;", nullptr, nullptr, nullptr) != SQLITE_OK) {
    firstBrokenAt = "could not begin read transaction";
    return false;
  }

  constexpr int kChunkSize = 10000;
  const char *sql =
      "SELECT id, action, entity, entity_id, user, timestamp, details, chain_hash "
      "FROM audit_log ORDER BY id ASC LIMIT ? OFFSET ?;";

  // Use the retention anchor as the initial prevHash if a purge has occurred,
  // so the chain is still verifiable after audit entries are deleted.
  std::string prevHash(64, '0');
  {
    const char *anchorSQL =
        "SELECT value FROM retention_settings WHERE key = 'audit_chain_anchor' LIMIT 1;";
    sqlite3_stmt *rawAnchor = nullptr;
    if (sqlite3_prepare_v2(db_, anchorSQL, -1, &rawAnchor, nullptr) != SQLITE_OK) {
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      firstBrokenAt = "could not read audit chain anchor: " +
                      std::string(sqlite3_errmsg(db_));
      return false;
    }
    auto anchorStmt = makeStatement(rawAnchor);
    const int anchorRc = sqlite3_step(anchorStmt.get());
    if (anchorRc == SQLITE_ROW) {
      const std::string anchor = columnText(anchorStmt.get(), 0);
      if (!anchor.empty()) {
        prevHash = anchor;
      }
    } else if (anchorRc != SQLITE_DONE) {
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      firstBrokenAt = "error reading audit chain anchor: " +
                      std::string(sqlite3_errmsg(db_));
      return false;
    }
  }

  bool chainStarted = false;
  int offset = 0;

  while (true) {
    sqlite3_stmt *rawStmt = nullptr;
    if (sqlite3_prepare_v2(db_, sql, -1, &rawStmt, nullptr) != SQLITE_OK) {
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      firstBrokenAt = "query preparation failed";
      return false;
    }
    auto stmt = makeStatement(rawStmt);
    sqlite3_bind_int(stmt.get(), 1, kChunkSize);
    sqlite3_bind_int(stmt.get(), 2, offset);

    int rowsInChunk = 0;
    int rc = 0;
    while ((rc = sqlite3_step(stmt.get())) == SQLITE_ROW) {
      ++rowsInChunk;
      const int         id     = sqlite3_column_int(stmt.get(), 0);
      const std::string action = columnText(stmt.get(), 1);
      const std::string entity = columnText(stmt.get(), 2);
      const std::string entId  = columnText(stmt.get(), 3);
      const std::string user   = columnText(stmt.get(), 4);
      const std::string tsStr  = std::to_string(
          static_cast<long long>(sqlite3_column_int64(stmt.get(), 5)));
      const std::string details    = columnText(stmt.get(), 6);
      const std::string storedHash = columnText(stmt.get(), 7);

      // Pre-migration entries have empty chain_hash â€” skip only if the
      // hash chain has not started yet (i.e., all prior entries were also empty).
      // An empty hash AFTER a verified entry is treated as a chain break,
      // since it could be an injected row bypassing tamper detection.
      if (storedHash.empty()) {
        if (chainStarted) {
          sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
          firstBrokenAt = "entry id=" + std::to_string(id) +
                          " (missing chain_hash after chain start)";
          return false;
        }
        continue;
      }
      chainStarted = true;

      const std::string expectedHash = computeAuditHash(
          auditHmacKey_, prevHash, action, entity, entId, user, tsStr, details);

      if (expectedHash != storedHash) {
        sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        firstBrokenAt = "entry id=" + std::to_string(id);
        return false;
      }
      prevHash = storedHash;
    }

    if (rowsInChunk < kChunkSize) {
      break;
    }
    offset += kChunkSize;
  }

  sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, nullptr);
  return true;
}

std::vector<std::unique_ptr<core::AuditEntry>>
Database::getAuditLog(int limit) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  std::vector<std::unique_ptr<core::AuditEntry>> entries;

  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return entries;
  }

  const char *selectSQL = R"(
        SELECT id, action, entity, entity_id, user, timestamp, details
        FROM audit_log ORDER BY timestamp DESC LIMIT ?;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, selectSQL, -1, &rawStmt, nullptr);

  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return entries;
  }

  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_int(stmt.get(), 1, limit);

  while ((rc = sqlite3_step(stmt.get())) == SQLITE_ROW) {
    try {
      entries.push_back(auditEntryFromRow(stmt.get()));
    } catch (const std::exception &e) {
      setError("Fehler beim Verarbeiten des Audit-Eintrags: " +
               std::string(e.what()));
      return entries;
    }
  }

  if (rc != SQLITE_DONE) {
    setError("Fehler beim Abrufen der Audit-EintrÃ¤ge: " +
             std::string(sqlite3_errmsg(db_)));
  }

  return entries;
}

std::vector<std::unique_ptr<core::AuditEntry>>
Database::getAuditLogByEntity(core::AuditEntry::EntityType entity,
                              const std::string &entityId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  std::vector<std::unique_ptr<core::AuditEntry>> entries;

  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return entries;
  }

  const char *selectSQL = R"(
        SELECT id, action, entity, entity_id, user, timestamp, details
        FROM audit_log WHERE entity = ? AND entity_id = ?
        ORDER BY timestamp DESC;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, selectSQL, -1, &rawStmt, nullptr);

  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return entries;
  }

  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_text(stmt.get(), 1,
                    core::AuditEntry::entityToString(entity).c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 2, entityId.c_str(), -1, SQLITE_TRANSIENT);

  while ((rc = sqlite3_step(stmt.get())) == SQLITE_ROW) {
    try {
      entries.push_back(auditEntryFromRow(stmt.get()));
    } catch (const std::exception &e) {
      setError("Fehler beim Verarbeiten des Audit-Eintrags: " +
               std::string(e.what()));
      return entries;
    }
  }

  if (rc != SQLITE_DONE) {
    setError("Fehler beim Abrufen der Audit-EintrÃ¤ge: " +
             std::string(sqlite3_errmsg(db_)));
  }

  return entries;
}

std::vector<std::unique_ptr<core::AuditEntry>>
Database::getAuditLogFiltered(const AuditLogFilter &filter) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  std::vector<std::unique_ptr<core::AuditEntry>> entries;

  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return entries;
  }

  const bool hasFilter =
      (filter.user && !filter.user->empty()) || filter.action.has_value() ||
      filter.entity.has_value() ||
      (filter.entityId && !filter.entityId->empty()) ||
      filter.fromTime.has_value() || filter.toTime.has_value();

  int limit = filter.limit;
  if (limit <= 0) {
    limit = 1000;
  }

  if (!hasFilter) {
    return getAuditLog(limit);
  }

  std::ostringstream sql;
  sql << "SELECT id, action, entity, entity_id, user, timestamp, details "
         "FROM audit_log WHERE 1=1";

  if (filter.user && !filter.user->empty()) {
    sql << " AND user = ?";
  }
  if (filter.action.has_value()) {
    sql << " AND action = ?";
  }
  if (filter.entity.has_value()) {
    sql << " AND entity = ?";
  }
  if (filter.entityId && !filter.entityId->empty()) {
    sql << " AND entity_id = ?";
  }
  if (filter.fromTime.has_value()) {
    sql << " AND timestamp >= ?";
  }
  if (filter.toTime.has_value()) {
    sql << " AND timestamp <= ?";
  }

  sql << " ORDER BY timestamp DESC LIMIT ?;";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, sql.str().c_str(), -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return entries;
  }

  auto stmt = makeStatement(rawStmt);
  int index = 1;

  if (filter.user && !filter.user->empty()) {
    sqlite3_bind_text(stmt.get(), index++, filter.user->c_str(), -1,
                      SQLITE_TRANSIENT);
  }
  if (filter.action.has_value()) {
    const std::string action =
        core::AuditEntry::actionToString(filter.action.value());
    sqlite3_bind_text(stmt.get(), index++, action.c_str(), -1,
                      SQLITE_TRANSIENT);
  }
  if (filter.entity.has_value()) {
    const std::string entity =
        core::AuditEntry::entityToString(filter.entity.value());
    sqlite3_bind_text(stmt.get(), index++, entity.c_str(), -1,
                      SQLITE_TRANSIENT);
  }
  if (filter.entityId && !filter.entityId->empty()) {
    sqlite3_bind_text(stmt.get(), index++, filter.entityId->c_str(), -1,
                      SQLITE_TRANSIENT);
  }
  if (filter.fromTime.has_value()) {
    sqlite3_bind_int64(stmt.get(), index++,
                       static_cast<sqlite3_int64>(filter.fromTime.value()));
  }
  if (filter.toTime.has_value()) {
    sqlite3_bind_int64(stmt.get(), index++,
                       static_cast<sqlite3_int64>(filter.toTime.value()));
  }

  sqlite3_bind_int(stmt.get(), index++, limit);

  while ((rc = sqlite3_step(stmt.get())) == SQLITE_ROW) {
    try {
      entries.push_back(auditEntryFromRow(stmt.get()));
    } catch (const std::exception &e) {
      setError("Fehler beim Verarbeiten des Audit-Eintrags: " +
               std::string(e.what()));
      return entries;
    }
  }

  if (rc != SQLITE_DONE) {
    setError("Fehler beim Abrufen der Audit-EintrÃ¤ge: " +
             std::string(sqlite3_errmsg(db_)));
  }

  return entries;
}

bool Database::exportAuditLogToCsv(const std::string &filePath,
                                   const AuditLogFilter &filter,
                                   const std::string &actor,
                                   int &exportedCount) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  exportedCount = 0;

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  // Begin transaction first so that the file write and audit entry are atomic.
  char *txErrMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr,
                        &txErrMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(txErrMsg ? txErrMsg : sqlite3_errmsg(db_)));
    sqlite3_free(txErrMsg);
    return false;
  }

  std::ofstream output(filePath);
  if (!output.is_open()) {
    setError("Exportdatei konnte nicht geschrieben werden");
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  output << "id,action,entity,entity_id,user,timestamp,details\n";

  int limit = filter.limit;
  if (limit <= 0) {
    limit = 1000;
  }

  std::ostringstream sql;
  sql << "SELECT id, action, entity, entity_id, user, timestamp, details "
         "FROM audit_log WHERE 1=1";

  if (filter.user && !filter.user->empty()) {
    sql << " AND user = ?";
  }
  if (filter.action.has_value()) {
    sql << " AND action = ?";
  }
  if (filter.entity.has_value()) {
    sql << " AND entity = ?";
  }
  if (filter.entityId && !filter.entityId->empty()) {
    sql << " AND entity_id = ?";
  }
  if (filter.fromTime.has_value()) {
    sql << " AND timestamp >= ?";
  }
  if (filter.toTime.has_value()) {
    sql << " AND timestamp <= ?";
  }

  sql << " ORDER BY timestamp DESC LIMIT ?;";

  sqlite3_stmt *rawStmt = nullptr;
  rc = sqlite3_prepare_v2(db_, sql.str().c_str(), -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    output.close();
    std::remove(filePath.c_str());
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }
  auto stmt = makeStatement(rawStmt);

  int index = 1;
  if (filter.user && !filter.user->empty()) {
    sqlite3_bind_text(stmt.get(), index++, filter.user->c_str(), -1,
                      SQLITE_TRANSIENT);
  }
  if (filter.action.has_value()) {
    const std::string action =
        core::AuditEntry::actionToString(filter.action.value());
    sqlite3_bind_text(stmt.get(), index++, action.c_str(), -1,
                      SQLITE_TRANSIENT);
  }
  if (filter.entity.has_value()) {
    const std::string entity =
        core::AuditEntry::entityToString(filter.entity.value());
    sqlite3_bind_text(stmt.get(), index++, entity.c_str(), -1,
                      SQLITE_TRANSIENT);
  }
  if (filter.entityId && !filter.entityId->empty()) {
    sqlite3_bind_text(stmt.get(), index++, filter.entityId->c_str(), -1,
                      SQLITE_TRANSIENT);
  }
  if (filter.fromTime.has_value()) {
    sqlite3_bind_int64(stmt.get(), index++,
                       static_cast<sqlite3_int64>(filter.fromTime.value()));
  }
  if (filter.toTime.has_value()) {
    sqlite3_bind_int64(stmt.get(), index++,
                       static_cast<sqlite3_int64>(filter.toTime.value()));
  }
  sqlite3_bind_int(stmt.get(), index++, limit);

  while ((rc = sqlite3_step(stmt.get())) == SQLITE_ROW) {
    output << sqlite3_column_int(stmt.get(), 0) << ","
           << escapeCsvField(columnText(stmt.get(), 1)) << ","
           << escapeCsvField(columnText(stmt.get(), 2)) << ","
           << escapeCsvField(columnText(stmt.get(), 3)) << ","
           << escapeCsvField(columnText(stmt.get(), 4)) << ","
           << static_cast<long long>(sqlite3_column_int64(stmt.get(), 5)) << ","
           << escapeCsvField(columnText(stmt.get(), 6)) << "\n";
    exportedCount++;
  }

  if (rc != SQLITE_DONE) {
    setError("Fehler beim Abrufen der Audit-EintrÃ¤ge: " +
             std::string(sqlite3_errmsg(db_)));
    output.close();
    std::remove(filePath.c_str());
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  if (!output) {
    setError("Fehler beim Schreiben der Exportdatei");
    output.close();
    std::remove(filePath.c_str());
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  output.close();

  const std::string details = "Export: " + maskPathForAudit(filePath) +
                              "; Anzahl: " + std::to_string(exportedCount);
  core::AuditEntry auditEntry(core::AuditEntry::ActionType::EXPORT,
                              core::AuditEntry::EntityType::SYSTEM,
                              "audit_log", normalizeActor(actor), details);
  if (!logAudit(auditEntry)) {
    std::remove(filePath.c_str());
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  char *commitErrMsg = nullptr;
  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &commitErrMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit der Transaktion: " +
             std::string(commitErrMsg ? commitErrMsg : sqlite3_errmsg(db_)));
    sqlite3_free(commitErrMsg);
    output.close();
    std::remove(filePath.c_str());
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  return true;
}

std::vector<std::unique_ptr<core::AuditEntry>>
Database::getDiagnosticsLogs(const DiagnosticsFilter &filter) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  AuditLogFilter auditFilter;
  auditFilter.entity = filter.component;
  auditFilter.fromTime = filter.fromTime;
  auditFilter.toTime = filter.toTime;
  auditFilter.limit = filter.limit;
  return getAuditLogFiltered(auditFilter);
}

bool Database::exportDiagnosticsLogsToCsv(const std::string &filePath,
                                          const DiagnosticsFilter &filter,
                                          const std::string &actor,
                                          int &exportedCount) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  AuditLogFilter auditFilter;
  auditFilter.entity = filter.component;
  auditFilter.fromTime = filter.fromTime;
  auditFilter.toTime = filter.toTime;
  auditFilter.limit = filter.limit;
  return exportAuditLogToCsv(filePath, auditFilter, actor, exportedCount);
}

int Database::getRetentionDays() {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return 180;
  }

  const char *selectSQL =
      "SELECT value FROM retention_settings WHERE key = ? LIMIT 1;";
  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, selectSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return 180;
  }

  auto stmt = makeStatement(rawStmt);
  sqlite3_bind_text(stmt.get(), 1, "audit_log_days", -1, SQLITE_TRANSIENT);

  rc = sqlite3_step(stmt.get());
  if (rc == SQLITE_ROW) {
    int value = sqlite3_column_int(stmt.get(), 0);
    return std::max(value, 180);
  }
  if (rc != SQLITE_DONE) {
    setError("Fehler beim Laden der Retention-Konfiguration: " +
             std::string(sqlite3_errmsg(db_)));
  }

  return 180;
}

bool Database::setRetentionDays(int days) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  int enforcedDays = std::max(days, 180);

  const char *upsertSQL = R"(
        INSERT INTO retention_settings (key, value) VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, upsertSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten der Retention-Konfiguration: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }

  auto stmt = makeStatement(rawStmt);
  sqlite3_bind_text(stmt.get(), 1, "audit_log_days", -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt.get(), 2, enforcedDays);

  rc = sqlite3_step(stmt.get());
  if (rc != SQLITE_DONE) {
    setError("Fehler beim Speichern der Retention-Konfiguration: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }

  return true;
}

bool Database::applyAuditRetention(const std::string &actor,
                                   int &purgedCount) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  purgedCount = 0;

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  int retentionDays = getRetentionDays();
  if (!getLastError().empty()) {
    return false;
  }

  const std::time_t now = std::time(nullptr);
  const std::time_t cutoff =
      now - static_cast<std::time_t>(retentionDays) * 24 * 60 * 60;

  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr,
                        &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  // Before deleting, capture the chain_hash of the last row to be purged.
  // This becomes the new anchor so verifyAuditChain can resume from here.
  std::string newAnchor;
  {
    const char *anchorSQL =
        "SELECT chain_hash FROM audit_log WHERE timestamp < ? "
        "AND chain_hash IS NOT NULL AND chain_hash != '' "
        "ORDER BY id DESC LIMIT 1;";
    sqlite3_stmt *rawAnchor = nullptr;
    if (sqlite3_prepare_v2(db_, anchorSQL, -1, &rawAnchor, nullptr) == SQLITE_OK) {
      auto anchorStmt = makeStatement(rawAnchor);
      sqlite3_bind_int64(anchorStmt.get(), 1, static_cast<sqlite3_int64>(cutoff));
      if (sqlite3_step(anchorStmt.get()) == SQLITE_ROW) {
        newAnchor = columnText(anchorStmt.get(), 0);
      }
    }
  }

  const char *deleteSQL =
      "DELETE FROM audit_log WHERE timestamp < ?;";
  sqlite3_stmt *rawStmt = nullptr;
  rc = sqlite3_prepare_v2(db_, deleteSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Vorbereiten des DELETE: " +
             std::string(_rbErr));}
    return false;
  }

  auto stmt = makeStatement(rawStmt);
  sqlite3_bind_int64(stmt.get(), 1, static_cast<sqlite3_int64>(cutoff));

  rc = sqlite3_step(stmt.get());
  if (rc != SQLITE_DONE) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Anwenden der Retention-Regeln: " +
             std::string(_rbErr));}
    return false;
  }

  purgedCount = sqlite3_changes(db_);

  // Persist the anchor hash if rows were deleted.
  // This is a hard error: if the anchor cannot be saved, the chain would be
  // unverifiable after the purge, so we roll back the entire retention operation.
  if (purgedCount > 0 && !newAnchor.empty()) {
    const char *upsertAnchorSQL =
        "INSERT INTO retention_settings (key, value) VALUES ('audit_chain_anchor', ?) "
        "ON CONFLICT(key) DO UPDATE SET value = excluded.value;";
    sqlite3_stmt *rawAnchorUp = nullptr;
    if (sqlite3_prepare_v2(db_, upsertAnchorSQL, -1, &rawAnchorUp, nullptr) != SQLITE_OK) {
      setError("Fehler beim Vorbereiten des Audit-Anker-Upserts: " +
               std::string(sqlite3_errmsg(db_)));
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      return false;
    }
    auto anchorUpStmt = makeStatement(rawAnchorUp);
    sqlite3_bind_text(anchorUpStmt.get(), 1, newAnchor.c_str(), -1, SQLITE_TRANSIENT);
    if (sqlite3_step(anchorUpStmt.get()) != SQLITE_DONE) {
      setError("Fehler beim Speichern des Audit-Ankers: " +
               std::string(sqlite3_errmsg(db_)));
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      return false;
    }
  }
  if (purgedCount > 0) {
    std::ostringstream details;
    details << "Retention purge: " << purgedCount
            << " audit entries older than " << cutoff << " (days="
            << retentionDays << ")";

    core::AuditEntry entry(core::AuditEntry::ActionType::DELETE,
                           core::AuditEntry::EntityType::SYSTEM, "audit_log",
                           normalizeActor(actor), details.str());
    entry.setTimestamp(now);
    if (!logAudit(entry)) {
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      return false;
    }
  }

  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  return true;
}

// Audit-Hilfsmethoden
void Database::logSampleAction(core::AuditEntry::ActionType action,
                               const std::string &sampleId,
                               const std::string &user,
                               const std::string &details) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  const std::string actor = normalizeActor(user);
  core::AuditEntry entry(action, core::AuditEntry::EntityType::SAMPLE, sampleId,
                         actor, details);
  (void)logAudit(entry);
}

void Database::logOrderAction(core::AuditEntry::ActionType action,
                              const std::string &orderId,
                              const std::string &user,
                              const std::string &details) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  const std::string actor = normalizeActor(user);
  core::AuditEntry entry(action, core::AuditEntry::EntityType::ORDER, orderId,
                         actor, details);
  (void)logAudit(entry);
}

void Database::logResultAction(core::AuditEntry::ActionType action,
                               const std::string &resultId,
                               const std::string &user,
                               const std::string &details) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  const std::string actor = normalizeActor(user);
  core::AuditEntry entry(action, core::AuditEntry::EntityType::RESULT, resultId,
                         actor, details);
  (void)logAudit(entry);
}

void Database::logUserAction(core::AuditEntry::ActionType action,
                             const std::string &username,
                             const std::string &user,
                             const std::string &details) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  const std::string actor = normalizeActor(user);
  core::AuditEntry entry(action, core::AuditEntry::EntityType::USER, username,
                         actor, details);
  (void)logAudit(entry);
}

void Database::logRoleAction(core::AuditEntry::ActionType action,
                             const std::string &roleName,
                             const std::string &user,
                             const std::string &details) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  const std::string actor = normalizeActor(user);
  core::AuditEntry entry(action, core::AuditEntry::EntityType::ROLE, roleName,
                         actor, details);
  (void)logAudit(entry);
}

bool Database::logSupportAccess(core::AuditEntry::EntityType entity,
                                const std::string &entityId,
                                const std::string &user,
                                const std::string &details) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  const std::string actor = normalizeActor(user);
  const std::string info = details.empty() ? "support_access" : details;
  core::AuditEntry entry(core::AuditEntry::ActionType::ACCESS, entity, entityId,
                         actor, info);
  return logAudit(entry);
}

bool Database::logResultRetryImport(const std::vector<std::string> &resultIds,
                                    const std::string &user,
                                    const std::string &filePath) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }
  if (resultIds.empty()) {
    return true;
  }

  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr,
                        &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  const std::string actor = user.empty() ? "system" : user;
  const std::string details = "Retry-Import: " + maskPathForAudit(filePath) +
                              "; Anzahl: " + std::to_string(resultIds.size());

  for (const auto &resultId : resultIds) {
    core::AuditEntry entry(core::AuditEntry::ActionType::UPDATE,
                           core::AuditEntry::EntityType::RESULT, resultId,
                           actor, details);
    if (!logAudit(entry)) {
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      return false;
    }
  }

  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  return true;
}

// ============================================================================
// User-Operationen
// ============================================================================

bool Database::createUser(const core::User &user, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr,
                        &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  const char *insertSQL = R"(
        INSERT INTO users (username, password_hash, role, active, last_login,
                          created_date, full_name, email, must_change_password,
                          can_sign_clinical_reports, clinical_title, avatar)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
    )";

  sqlite3_stmt *rawStmt = nullptr;
  rc = sqlite3_prepare_v2(db_, insertSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Vorbereiten des INSERT: " +
             std::string(_rbErr));}
    return false;
  }
  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_text(stmt.get(), 1, user.getUsername().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 2, user.getPasswordHash().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 3, user.getRoleString().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt.get(), 4, user.isActive() ? 1 : 0);
  sqlite3_bind_int64(stmt.get(), 5,
                     static_cast<sqlite3_int64>(user.getLastLogin()));
  sqlite3_bind_int64(stmt.get(), 6,
                     static_cast<sqlite3_int64>(user.getCreatedDate()));
  sqlite3_bind_text(stmt.get(), 7, user.getFullName().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 8, user.getEmail().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt.get(), 9, user.mustChangePassword() ? 1 : 0);
  sqlite3_bind_int(stmt.get(), 10, user.canSignClinicalReports() ? 1 : 0);
  sqlite3_bind_text(stmt.get(), 11, user.getClinicalTitle().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 12, user.getAvatar().c_str(), -1,
                    SQLITE_TRANSIENT);

  rc = sqlite3_step(stmt.get());

  if (rc != SQLITE_DONE) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim EinfÃ¼gen des Benutzers: " +
             std::string(_rbErr));}
    return false;
  }

  std::ostringstream details;
  details << "Rolle: " << user.getRoleString()
          << "; Status: " << formatActive(user.isActive());
  if (!user.getFullName().empty()) {
    details << "; Name: " << user.getFullName();
  }
  if (!user.getEmail().empty()) {
    details << "; Email: " << user.getEmail();
  }
  core::AuditEntry entry(core::AuditEntry::ActionType::CREATE,
                         core::AuditEntry::EntityType::USER,
                         user.getUsername(), normalizeActor(actor),
                         details.str());
  if (!logAudit(entry)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  return true;
}

std::unique_ptr<core::User> Database::getUser(int id) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return nullptr;
  }

  const char *selectSQL = R"(
        SELECT id, username, password_hash, role, active,
               must_change_password, last_login, created_date, full_name, email,
               can_sign_clinical_reports, clinical_title, avatar
        FROM users WHERE id = ?;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, selectSQL, -1, &rawStmt, nullptr);

  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return nullptr;
  }

  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_int(stmt.get(), 1, id);
  rc = sqlite3_step(stmt.get());

  if (rc == SQLITE_DONE) {
    setError("Benutzer mit ID " + std::to_string(id) + " nicht gefunden");
    return nullptr;
  } else if (rc != SQLITE_ROW) {
    setError("SQL-Fehler beim Abrufen des Benutzers: " +
             std::string(sqlite3_errmsg(db_)));
    return nullptr;
  }

  try {
    return userFromRow(stmt.get());
  } catch (const std::exception &e) {
    setError("Fehler beim Verarbeiten des Benutzers: " + std::string(e.what()));
    return nullptr;
  }
}

std::unique_ptr<core::User>
Database::getUserByUsername(const std::string &username) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return nullptr;
  }

  const char *selectSQL = R"(
        SELECT id, username, password_hash, role, active,
               must_change_password, last_login, created_date, full_name, email,
               can_sign_clinical_reports, clinical_title, avatar
        FROM users WHERE username = ? COLLATE NOCASE;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, selectSQL, -1, &rawStmt, nullptr);

  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return nullptr;
  }

  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_text(stmt.get(), 1, username.c_str(), -1, SQLITE_TRANSIENT);
  rc = sqlite3_step(stmt.get());

  if (rc == SQLITE_DONE) {
    setError("Benutzer '" + username + "' nicht gefunden");
    return nullptr;
  } else if (rc != SQLITE_ROW) {
    setError("SQL-Fehler beim Abrufen des Benutzers: " +
             std::string(sqlite3_errmsg(db_)));
    return nullptr;
  }

  try {
    return userFromRow(stmt.get());
  } catch (const std::exception &e) {
    setError("Fehler beim Verarbeiten des Benutzers: " + std::string(e.what()));
    return nullptr;
  }
}

std::vector<std::unique_ptr<core::User>> Database::getAllUsers() {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  std::vector<std::unique_ptr<core::User>> users;

  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return users;
  }

  const char *selectSQL = R"(
        SELECT id, username, password_hash, role, active,
               must_change_password, last_login, created_date, full_name, email,
               can_sign_clinical_reports, clinical_title, avatar
        FROM users ORDER BY username;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, selectSQL, -1, &rawStmt, nullptr);

  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return users;
  }

  auto stmt = makeStatement(rawStmt);

  while ((rc = sqlite3_step(stmt.get())) == SQLITE_ROW) {
    try {
      users.push_back(userFromRow(stmt.get()));
    } catch (const std::exception &e) {
      setError("Fehler beim Verarbeiten des Benutzers: " +
               std::string(e.what()));
      return users;
    }
  }

  if (rc != SQLITE_DONE) {
    setError("Fehler beim Abrufen der Benutzer: " +
             std::string(sqlite3_errmsg(db_)));
  }

  return users;
}

bool Database::updateUser(const core::User &user, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  // Open transaction BEFORE reading existing state â€” prevents TOCTOU where
  // concurrent writers could change role/active between the read and the write.
  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr,
                        &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  auto existing = getUser(user.getId());
  if (!existing) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  // Protect against removing the last active admin (inside transaction for atomicity)
  const bool wasAdmin = (existing->getRole() == core::User::Role::ADMIN);
  const bool stillAdmin = (user.getRole() == core::User::Role::ADMIN);
  const bool beingDeactivated = existing->isActive() && !user.isActive(); // state delta
  if (wasAdmin && (!stillAdmin || beingDeactivated)) {
    const char *countSQL =
        "SELECT COUNT(*) FROM users WHERE role = ? AND active = 1 AND id != ?;";
    sqlite3_stmt *rawCount = nullptr;
    const std::string adminRoleStr = core::User::roleToString(core::User::Role::ADMIN);
    if (sqlite3_prepare_v2(db_, countSQL, -1, &rawCount, nullptr) != SQLITE_OK) {
      {const std::string _rbErr = sqlite3_errmsg(db_);
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
            setError("Fehler beim PrÃ¼fen der Admin-Anzahl: " + std::string(_rbErr));}
      return false;
    }
    {
      auto countStmt = makeStatement(rawCount);
      sqlite3_bind_text(countStmt.get(), 1, adminRoleStr.c_str(), -1, SQLITE_TRANSIENT);
      sqlite3_bind_int(countStmt.get(), 2, user.getId());
      if (sqlite3_step(countStmt.get()) != SQLITE_ROW) {
        sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Lesen der Admin-Anzahl");
        return false;
      }
      if (sqlite3_column_int(countStmt.get(), 0) == 0) {
        sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Letzten aktiven Administrator kann nicht entfernt oder deaktiviert werden");
        return false;
      }
    }
  }

  // Auto-clear must_change_password when password is being changed
  const bool passwordChanged =
      (user.getPasswordHash() != existing->getPasswordHash());

  const char *updateSQL = R"(
        UPDATE users SET
            username = ?,
            password_hash = ?,
            role = ?,
            active = ?,
            last_login = ?,
            created_date = ?,
            full_name = ?,
            email = ?,
            must_change_password = ?,
            can_sign_clinical_reports = ?,
            clinical_title = ?,
            avatar = ?
        WHERE id = ?;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  rc = sqlite3_prepare_v2(db_, updateSQL, -1, &rawStmt, nullptr);

  if (rc != SQLITE_OK) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Vorbereiten des UPDATE: " +
             std::string(_rbErr));}
    return false;
  }

  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_text(stmt.get(), 1, user.getUsername().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 2, user.getPasswordHash().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 3, user.getRoleString().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt.get(), 4, user.isActive() ? 1 : 0);
  sqlite3_bind_int64(stmt.get(), 5,
                     static_cast<sqlite3_int64>(user.getLastLogin()));
  sqlite3_bind_int64(stmt.get(), 6,
                     static_cast<sqlite3_int64>(user.getCreatedDate()));
  sqlite3_bind_text(stmt.get(), 7, user.getFullName().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 8, user.getEmail().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt.get(), 9, passwordChanged ? 0 : (user.mustChangePassword() ? 1 : 0));
  sqlite3_bind_int(stmt.get(), 10, user.canSignClinicalReports() ? 1 : 0);
  sqlite3_bind_text(stmt.get(), 11, user.getClinicalTitle().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 12, user.getAvatar().c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt.get(), 13, user.getId());

  rc = sqlite3_step(stmt.get());

  if (rc != SQLITE_DONE) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Aktualisieren des Benutzers: " +
             std::string(_rbErr));}
    return false;
  }

  if (passwordChanged) {
    const char *pwtsSql = "UPDATE users SET password_changed_at = ? WHERE id = ?;";
    sqlite3_stmt *rawPwts = nullptr;
    rc = sqlite3_prepare_v2(db_, pwtsSql, -1, &rawPwts, nullptr);
    if (rc != SQLITE_OK) {
      {const std::string _rbErr = sqlite3_errmsg(db_);
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      setError("Fehler beim Vorbereiten von password_changed_at: " + std::string(_rbErr));}
      return false;
    }
    auto pwtsHandle = makeStatement(rawPwts);
    sqlite3_bind_int64(pwtsHandle.get(), 1, static_cast<sqlite3_int64>(std::time(nullptr)));
    sqlite3_bind_int(pwtsHandle.get(), 2, user.getId());
    rc = sqlite3_step(pwtsHandle.get());
    if (rc != SQLITE_DONE) {
      {const std::string _rbErr = sqlite3_errmsg(db_);
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      setError("Fehler beim Aktualisieren von password_changed_at: " + std::string(_rbErr));}
      return false;
    }
  }

  std::ostringstream details;
  bool hasChanges = false;
  appendAuditChange(details, hasChanges, "Benutzername",
                    existing->getUsername(), user.getUsername());
  appendAuditChange(details, hasChanges, "Rolle",
                    existing->getRoleString(), user.getRoleString());
  appendAuditChange(details, hasChanges, "Status",
                    formatActive(existing->isActive()),
                    formatActive(user.isActive()));
  appendAuditChange(details, hasChanges, "Letzter Login",
                    std::to_string(existing->getLastLogin()),
                    std::to_string(user.getLastLogin()));
  appendAuditChange(details, hasChanges, "Name",
                    existing->getFullName(), user.getFullName());
  appendAuditChange(details, hasChanges, "Email",
                    existing->getEmail(), user.getEmail());
  if (existing->getAvatar() != user.getAvatar()) {
    if (hasChanges) { details << "; "; }
    details << "Avatar: " << (user.getAvatar().empty() ? "entfernt" : "aktualisiert");
    hasChanges = true;
  }
  if (passwordChanged) {
    if (hasChanges) { details << "; "; }
    const std::string actorNorm = normalizeActor(actor);
    if (actorNorm == user.getUsername()) {
      details << "Passwort: vom Benutzer selbst geaendert";
    } else {
      details << "Passwort: durch " << actorNorm << " geaendert";
    }
    hasChanges = true;
  }

  const std::string detailText =
      hasChanges ? details.str() : "Keine Ã„nderungen";

  // Use the original username as entity_id so audit queries for the old name
  // still find this rename event, even after the username has changed.
  core::AuditEntry entry(core::AuditEntry::ActionType::UPDATE,
                         core::AuditEntry::EntityType::USER,
                         existing->getUsername(), normalizeActor(actor),
                         detailText);
  if (!logAudit(entry)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  return true;
}

bool Database::updateUserAvatar(int userId, const std::string &avatar,
                                const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geöffnet");
    return false;
  }

  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr,
                        &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  auto existing = getUser(userId);
  if (!existing) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  const char *updateSQL = "UPDATE users SET avatar = ? WHERE id = ?;";
  sqlite3_stmt *rawStmt = nullptr;
  rc = sqlite3_prepare_v2(db_, updateSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Fehler beim Vorbereiten des UPDATE: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto stmt = makeStatement(rawStmt);
  sqlite3_bind_text(stmt.get(), 1, avatar.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt.get(), 2, userId);

  rc = sqlite3_step(stmt.get());
  if (rc != SQLITE_DONE) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Fehler beim Aktualisieren des Avatars: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }

  std::ostringstream details;
  details << (avatar.empty() ? "Avatar gelöscht" : "Avatar aktualisiert");
  core::AuditEntry entry(core::AuditEntry::ActionType::UPDATE,
                         core::AuditEntry::EntityType::USER,
                         existing->getUsername(), normalizeActor(actor),
                         details.str());
  if (!logAudit(entry)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  return true;
}

bool Database::deleteUser(int id, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  // Open transaction BEFORE reading existing state â€” prevents TOCTOU where
  // a concurrent writer could change role/active between read and write.
  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr,
                        &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  auto existing = getUser(id);
  if (!existing) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  if (!existing->isActive()) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Benutzer mit ID " + std::to_string(id) +
             " ist bereits deaktiviert");
    return false;
  }

  // Prevent deactivating the last active admin (inside transaction for atomicity)
  if (existing->getRole() == core::User::Role::ADMIN) {
    const char *countSQL =
        "SELECT COUNT(*) FROM users WHERE role = ? AND active = 1 AND id != ?;";
    sqlite3_stmt *rawCount = nullptr;
    const std::string adminRoleStr = core::User::roleToString(core::User::Role::ADMIN);
    if (sqlite3_prepare_v2(db_, countSQL, -1, &rawCount, nullptr) != SQLITE_OK) {
      {const std::string _rbErr = sqlite3_errmsg(db_);
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
            setError("Fehler beim PrÃ¼fen der Admin-Anzahl: " + std::string(_rbErr));}
      return false;
    }
    {
      auto countStmt = makeStatement(rawCount);
      sqlite3_bind_text(countStmt.get(), 1, adminRoleStr.c_str(), -1, SQLITE_TRANSIENT);
      sqlite3_bind_int(countStmt.get(), 2, id);
      if (sqlite3_step(countStmt.get()) != SQLITE_ROW) {
        sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Lesen der Admin-Anzahl");
        return false;
      }
      int remaining = sqlite3_column_int(countStmt.get(), 0);
      if (remaining == 0) {
        sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Letzten aktiven Administrator kann nicht deaktiviert werden");
        return false;
      }
    }
  }

  const char *deleteSQL = "UPDATE users SET active = 0 WHERE id = ?;";

  sqlite3_stmt *rawStmt = nullptr;
  rc = sqlite3_prepare_v2(db_, deleteSQL, -1, &rawStmt, nullptr);

  if (rc != SQLITE_OK) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Vorbereiten des DELETE: " +
             std::string(_rbErr));}
    return false;
  }

  auto stmt = makeStatement(rawStmt);

  sqlite3_bind_int(stmt.get(), 1, id);
  rc = sqlite3_step(stmt.get());

  if (rc != SQLITE_DONE) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Deaktivieren des Benutzers: " +
             std::string(_rbErr));}
    return false;
  }

  int changes = sqlite3_changes(db_);
  if (changes == 0) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Benutzer mit ID " + std::to_string(id) + " nicht gefunden");
    return false;
  }

  std::ostringstream details;
  details << "Benutzername: " << existing->getUsername()
          << "; Rolle: " << existing->getRoleString()
          << "; Status: " << formatActive(existing->isActive()) << " -> "
          << formatActive(false);
  core::AuditEntry entry(core::AuditEntry::ActionType::DELETE,
                         core::AuditEntry::EntityType::USER,
                         existing->getUsername(), normalizeActor(actor),
                         details.str());
  if (!logAudit(entry)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  return true;
}

// ============================================================================
// Rollen & Berechtigungen
// ============================================================================

bool Database::createRole(const std::string &name,
                          const std::vector<std::string> &permissions,
                          const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  if (name.empty()) {
    setError("Rollenname darf nicht leer sein");
    return false;
  }

  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr,
                        &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  const char *insertRoleSQL = R"(
        INSERT INTO roles (name, description) VALUES (?, ?);
    )";
  sqlite3_stmt *roleStmtRaw = nullptr;
  rc = sqlite3_prepare_v2(db_, insertRoleSQL, -1, &roleStmtRaw, nullptr);
  if (rc != SQLITE_OK) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Vorbereiten des Rollen-INSERT: " +
             std::string(_rbErr));}
    return false;
  }
  auto roleStmt = makeStatement(roleStmtRaw);

  sqlite3_bind_text(roleStmt.get(), 1, name.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(roleStmt.get(), 2, "", -1, SQLITE_TRANSIENT);

  rc = sqlite3_step(roleStmt.get());
  if (rc != SQLITE_DONE) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim EinfÃ¼gen der Rolle: " +
             std::string(_rbErr));}
    return false;
  }

  const char *insertPermSQL = R"(
        INSERT OR IGNORE INTO role_permissions (role_name, permission)
        VALUES (?, ?);
    )";
  sqlite3_stmt *permStmtRaw = nullptr;
  rc = sqlite3_prepare_v2(db_, insertPermSQL, -1, &permStmtRaw, nullptr);
  if (rc != SQLITE_OK) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Vorbereiten des Berechtigungs-INSERT: " +
             std::string(_rbErr));}
    return false;
  }
  auto permStmt = makeStatement(permStmtRaw);

  for (const auto &perm : permissions) {
    if (perm.empty()) {
      continue;
    }
    sqlite3_reset(permStmt.get());
    sqlite3_clear_bindings(permStmt.get());
    sqlite3_bind_text(permStmt.get(), 1, name.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(permStmt.get(), 2, perm.c_str(), -1, SQLITE_TRANSIENT);

    rc = sqlite3_step(permStmt.get());
    if (rc != SQLITE_DONE) {
      {const std::string _rbErr = sqlite3_errmsg(db_);
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
            setError("Fehler beim EinfÃ¼gen der Berechtigung: " +
               std::string(_rbErr));}
      return false;
    }
  }

  std::ostringstream details;
  details << "Berechtigungen: [" << joinList(permissions) << "]";
  core::AuditEntry entry(core::AuditEntry::ActionType::CREATE,
                         core::AuditEntry::EntityType::ROLE, name,
                         normalizeActor(actor), details.str());
  if (!logAudit(entry)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  return true;
}

bool Database::updateRole(const std::string &name,
                          const std::vector<std::string> &permissions,
                          const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  if (name.empty()) {
    setError("Rollenname darf nicht leer sein");
    return false;
  }

  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr,
                    &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  const char *existsSQL = "SELECT 1 FROM roles WHERE name = ? LIMIT 1;";
  sqlite3_stmt *existsStmtRaw = nullptr;
  rc = sqlite3_prepare_v2(db_, existsSQL, -1, &existsStmtRaw, nullptr);
  if (rc != SQLITE_OK) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Fehler beim PrÃ¼fen der Rolle: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto existsStmt = makeStatement(existsStmtRaw);
  sqlite3_bind_text(existsStmt.get(), 1, name.c_str(), -1, SQLITE_TRANSIENT);
  rc = sqlite3_step(existsStmt.get());
  if (rc == SQLITE_DONE) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Rolle '" + name + "' nicht gefunden");
    return false;
  }
  if (rc != SQLITE_ROW) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Fehler beim PrÃ¼fen der Rolle: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }

  auto existingPerms = getRolePermissions(name);
  if (hasError()) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  const char *deletePermSQL =
      "DELETE FROM role_permissions WHERE role_name = ?;";
  sqlite3_stmt *deleteStmtRaw = nullptr;
  rc = sqlite3_prepare_v2(db_, deletePermSQL, -1, &deleteStmtRaw, nullptr);
  if (rc != SQLITE_OK) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Vorbereiten des DELETE: " +
             std::string(_rbErr));}
    return false;
  }
  auto deleteStmt = makeStatement(deleteStmtRaw);
  sqlite3_bind_text(deleteStmt.get(), 1, name.c_str(), -1, SQLITE_TRANSIENT);
  rc = sqlite3_step(deleteStmt.get());
  if (rc != SQLITE_DONE) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim LÃ¶schen der Berechtigungen: " +
             std::string(_rbErr));}
    return false;
  }

  const char *insertPermSQL = R"(
        INSERT OR IGNORE INTO role_permissions (role_name, permission)
        VALUES (?, ?);
    )";
  sqlite3_stmt *permStmtRaw = nullptr;
  rc = sqlite3_prepare_v2(db_, insertPermSQL, -1, &permStmtRaw, nullptr);
  if (rc != SQLITE_OK) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Vorbereiten des Berechtigungs-INSERT: " +
             std::string(_rbErr));}
    return false;
  }
  auto permStmt = makeStatement(permStmtRaw);

  for (const auto &perm : permissions) {
    if (perm.empty()) {
      continue;
    }
    sqlite3_reset(permStmt.get());
    sqlite3_clear_bindings(permStmt.get());
    sqlite3_bind_text(permStmt.get(), 1, name.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(permStmt.get(), 2, perm.c_str(), -1, SQLITE_TRANSIENT);

    rc = sqlite3_step(permStmt.get());
    if (rc != SQLITE_DONE) {
      {const std::string _rbErr = sqlite3_errmsg(db_);
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
            setError("Fehler beim EinfÃ¼gen der Berechtigung: " +
               std::string(_rbErr));}
      return false;
    }
  }

  std::ostringstream details;
  details << "Berechtigungen: [" << joinList(existingPerms) << "] -> ["
          << joinList(permissions) << "]";
  core::AuditEntry entry(core::AuditEntry::ActionType::UPDATE,
                         core::AuditEntry::EntityType::ROLE, name,
                         normalizeActor(actor), details.str());
  if (!logAudit(entry)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  return true;
}

std::vector<std::string> Database::getRolePermissions(const std::string &name) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  std::vector<std::string> permissions;

  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return permissions;
  }

  const char *selectSQL = R"(
        SELECT permission
        FROM role_permissions
        WHERE role_name = ?
        ORDER BY permission;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, selectSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return permissions;
  }

  auto stmt = makeStatement(rawStmt);
  sqlite3_bind_text(stmt.get(), 1, name.c_str(), -1, SQLITE_TRANSIENT);

  while ((rc = sqlite3_step(stmt.get())) == SQLITE_ROW) {
    const char *perm = reinterpret_cast<const char *>(sqlite3_column_text(
        stmt.get(), 0));
    permissions.emplace_back(perm ? perm : "");
  }

  if (rc != SQLITE_DONE) {
    setError("Fehler beim Abrufen der Berechtigungen: " +
             std::string(sqlite3_errmsg(db_)));
  }

  return permissions;
}

std::vector<std::string> Database::getAllRoles() {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  std::vector<std::string> roles;

  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return roles;
  }

  const char *selectSQL = R"(
        SELECT name FROM roles ORDER BY name;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, selectSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return roles;
  }

  auto stmt = makeStatement(rawStmt);
  while ((rc = sqlite3_step(stmt.get())) == SQLITE_ROW) {
    const char *name =
        reinterpret_cast<const char *>(sqlite3_column_text(stmt.get(), 0));
    roles.emplace_back(name ? name : "");
  }

  if (rc != SQLITE_DONE) {
    setError("Fehler beim Abrufen der Rollen: " +
             std::string(sqlite3_errmsg(db_)));
  }

  return roles;
}

bool Database::assignUserRole(int userId, const std::string &roleName,
                              const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  if (roleName.empty()) {
    setError("Rollenname darf nicht leer sein");
    return false;
  }

  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr,
                    &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  const char *existsSQL = "SELECT 1 FROM roles WHERE name = ? LIMIT 1;";
  sqlite3_stmt *existsStmtRaw = nullptr;
  rc = sqlite3_prepare_v2(db_, existsSQL, -1, &existsStmtRaw, nullptr);
  if (rc != SQLITE_OK) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Fehler beim PrÃ¼fen der Rolle: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto existsStmt = makeStatement(existsStmtRaw);
  sqlite3_bind_text(existsStmt.get(), 1, roleName.c_str(), -1,
                    SQLITE_TRANSIENT);
  rc = sqlite3_step(existsStmt.get());
  if (rc == SQLITE_DONE) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Rolle '" + roleName + "' nicht gefunden");
    return false;
  }
  if (rc != SQLITE_ROW) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Fehler beim PrÃ¼fen der Rolle: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }

  auto existing = getUser(userId);
  if (!existing) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  // Protect against demoting the last active admin via this function
  const bool wasAdmin = (existing->getRole() == core::User::Role::ADMIN);
  const bool stillAdmin = (core::User::stringToRole(roleName) == core::User::Role::ADMIN);
  if (wasAdmin && !stillAdmin) {
    const char *countSQL =
        "SELECT COUNT(*) FROM users WHERE role = ? AND active = 1 AND id != ?;";
    sqlite3_stmt *rawCount = nullptr;
    const std::string adminRoleStr = core::User::roleToString(core::User::Role::ADMIN);
    if (sqlite3_prepare_v2(db_, countSQL, -1, &rawCount, nullptr) != SQLITE_OK) {
      {const std::string _rbErr = sqlite3_errmsg(db_);
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
            setError("Fehler beim PrÃ¼fen der Admin-Anzahl: " + std::string(_rbErr));}
      return false;
    }
    {
      auto countStmt = makeStatement(rawCount);
      sqlite3_bind_text(countStmt.get(), 1, adminRoleStr.c_str(), -1, SQLITE_TRANSIENT);
      sqlite3_bind_int(countStmt.get(), 2, userId);
      if (sqlite3_step(countStmt.get()) != SQLITE_ROW) {
        sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Lesen der Admin-Anzahl");
        return false;
      }
      if (sqlite3_column_int(countStmt.get(), 0) == 0) {
        sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Letzten aktiven Administrator kann nicht entfernt werden");
        return false;
      }
    }
  }

  const char *updateSQL = "UPDATE users SET role = ? WHERE id = ?;";
  sqlite3_stmt *updateStmtRaw = nullptr;
  rc = sqlite3_prepare_v2(db_, updateSQL, -1, &updateStmtRaw, nullptr);
  if (rc != SQLITE_OK) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Vorbereiten des UPDATE: " +
             std::string(_rbErr));}
    return false;
  }
  auto updateStmt = makeStatement(updateStmtRaw);

  sqlite3_bind_text(updateStmt.get(), 1, roleName.c_str(), -1,
                    SQLITE_TRANSIENT);
  sqlite3_bind_int(updateStmt.get(), 2, userId);

  rc = sqlite3_step(updateStmt.get());
  if (rc != SQLITE_DONE) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Zuweisen der Rolle: " +
             std::string(_rbErr));}
    return false;
  }

  if (sqlite3_changes(db_) == 0) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Benutzer mit ID " + std::to_string(userId) + " nicht gefunden");
    return false;
  }

  core::AuditEntry entry(
      core::AuditEntry::ActionType::UPDATE,
      core::AuditEntry::EntityType::USER, existing->getUsername(),
      normalizeActor(actor),
      "Rolle: " + existing->getRoleString() + " -> " + roleName);
  if (!logAudit(entry)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  return true;
}

// ============================================================================
// Auth-Konfiguration, LDAP und MFA
// ============================================================================

bool Database::setAuthConfig(const std::string &key, const std::string &value) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  const char *upsertSQL = R"(
        INSERT INTO auth_config (key, value) VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, upsertSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten der Auth-Konfiguration: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }

  auto stmt = makeStatement(rawStmt);
  sqlite3_bind_text(stmt.get(), 1, key.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 2, value.c_str(), -1, SQLITE_TRANSIENT);

  rc = sqlite3_step(stmt.get());
  if (rc != SQLITE_DONE) {
    setError("Fehler beim Speichern der Auth-Konfiguration: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }

  return true;
}

std::optional<std::string> Database::getAuthConfig(const std::string &key) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return std::nullopt;
  }

  const char *selectSQL =
      "SELECT value FROM auth_config WHERE key = ? LIMIT 1;";
  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, selectSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return std::nullopt;
  }

  auto stmt = makeStatement(rawStmt);
  sqlite3_bind_text(stmt.get(), 1, key.c_str(), -1, SQLITE_TRANSIENT);

  rc = sqlite3_step(stmt.get());
  if (rc == SQLITE_DONE) {
    return std::nullopt;
  }
  if (rc != SQLITE_ROW) {
    setError("Fehler beim Laden der Auth-Konfiguration: " +
             std::string(sqlite3_errmsg(db_)));
    return std::nullopt;
  }

  return columnText(stmt.get(), 0);
}

bool Database::setLdapEnabled(bool enabled) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  return setAuthConfig("ldap_enabled", enabled ? "1" : "0");
}

bool Database::isLdapEnabled() {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  auto value = getAuthConfig("ldap_enabled");
  if (!value.has_value()) {
    clearError();
    return false;
  }
  return value.value() == "1";
}

bool Database::upsertApiKey(const std::string &key, bool active,
                             const std::string &role,
                             const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  if (key.empty()) {
    setError("API-SchlÃ¼ssel darf nicht leer sein");
    return false;
  }

  if (key.size() < 32) {
    setError("API-SchlÃ¼ssel muss mindestens 32 Zeichen lang sein");
    return false;
  }

  const std::string effectiveRole = role.empty() ? "OPERATOR" : role;
  const std::string keyHash = sha256Hex(key);
  const std::string keyPrefix = key.size() >= 8 ? key.substr(0, 8) : key;

  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  // Detect INSERT vs UPDATE for audit action type
  const char *existsSQL = "SELECT 1 FROM api_keys WHERE key_hash = ? LIMIT 1;";
  sqlite3_stmt *rawExists = nullptr;
  rc = sqlite3_prepare_v2(db_, existsSQL, -1, &rawExists, nullptr);
  if (rc != SQLITE_OK) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Fehler beim PrÃ¼fen des API-SchlÃ¼ssels: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto existsStmt = makeStatement(rawExists);
  sqlite3_bind_text(existsStmt.get(), 1, keyHash.c_str(), -1, SQLITE_TRANSIENT);
  const bool isUpdate = (sqlite3_step(existsStmt.get()) == SQLITE_ROW);
  existsStmt.reset();

  const char *upsertSQL = R"(
        INSERT INTO api_keys (key_hash, key_prefix, active, created_date, role)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(key_hash) DO UPDATE SET
            active = excluded.active,
            role   = excluded.role;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  rc = sqlite3_prepare_v2(db_, upsertSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Fehler beim Vorbereiten des API-Key-UPSERT: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }

  auto stmt = makeStatement(rawStmt);
  sqlite3_bind_text(stmt.get(), 1, keyHash.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 2, keyPrefix.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt.get(), 3, active ? 1 : 0);
  sqlite3_bind_int64(stmt.get(), 4, static_cast<sqlite3_int64>(std::time(nullptr)));
  sqlite3_bind_text(stmt.get(), 5, effectiveRole.c_str(), -1, SQLITE_TRANSIENT);

  rc = sqlite3_step(stmt.get());
  if (rc != SQLITE_DONE) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Fehler beim Speichern des API-SchlÃ¼ssels: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }

  const std::string auditDetails = "Prefix: " + keyPrefix + "; Role: " + effectiveRole +
                                   "; Active: " + (active ? "true" : "false");
  const auto auditAction = isUpdate ? core::AuditEntry::ActionType::UPDATE
                                    : core::AuditEntry::ActionType::CREATE;
  core::AuditEntry entry(auditAction, core::AuditEntry::EntityType::SYSTEM,
                         keyPrefix, normalizeActor(actor), auditDetails);
  if (!logAudit(entry)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit (upsertApiKey): " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  return true;
}

std::optional<std::string> Database::isApiKeyValid(const std::string &key) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return std::nullopt;
  }

  if (key.empty()) {
    return std::nullopt;
  }

  // Look up by SHA-256 hash to avoid plaintext key in the SQL comparison.
  // New keys always have key_hash populated; the migration back-fills old rows.
  const std::string keyHash = sha256Hex(key);
  const char *selectSQL =
      "SELECT active, role FROM api_keys WHERE key_hash = ? LIMIT 1;";
  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, selectSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return std::nullopt;
  }

  auto stmt = makeStatement(rawStmt);
  sqlite3_bind_text(stmt.get(), 1, keyHash.c_str(), -1, SQLITE_TRANSIENT);

  rc = sqlite3_step(stmt.get());
  if (rc == SQLITE_ROW) {
    const int active = sqlite3_column_int(stmt.get(), 0);
    if (active == 1) {
      std::string role = columnText(stmt.get(), 1);
      if (role.empty()) role = "OPERATOR";
      return role;
    }
    clearError();
    return std::nullopt;
  }
  if (rc != SQLITE_DONE) {
    setError("Fehler beim Laden des API-SchlÃ¼ssels: " +
             std::string(sqlite3_errmsg(db_)));
  } else {
    clearError();
  }
  return std::nullopt;
}

bool Database::upsertLdapUser(const std::string &username,
                              const std::string &passwordHash, bool active,
                              bool mfaRequired,
                              const std::string &mfaSecret) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  if (username.empty() || passwordHash.empty()) {
    setError("LDAP-Benutzername und Passwort-Hash sind erforderlich");
    return false;
  }

  const char *upsertSQL = R"(
        INSERT INTO ldap_directory (username, password_hash, active, mfa_required, mfa_secret)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(username) DO UPDATE SET
            password_hash = excluded.password_hash,
            active = excluded.active,
            mfa_required = excluded.mfa_required,
            mfa_secret = excluded.mfa_secret;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, upsertSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des LDAP-UPSERT: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }

  auto stmt = makeStatement(rawStmt);
  sqlite3_bind_text(stmt.get(), 1, username.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 2, passwordHash.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt.get(), 3, active ? 1 : 0);
  sqlite3_bind_int(stmt.get(), 4, mfaRequired ? 1 : 0);
  sqlite3_bind_text(stmt.get(), 5, mfaSecret.c_str(), -1, SQLITE_TRANSIENT);

  rc = sqlite3_step(stmt.get());
  if (rc != SQLITE_DONE) {
    setError("Fehler beim Speichern des LDAP-Benutzers: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }

  return true;
}

bool Database::setUserMfaRequirement(const std::string &username,
                                     bool required,
                                     const std::string &mfaSecret) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  if (username.empty()) {
    setError("Benutzername darf nicht leer sein");
    return false;
  }

  const char *upsertSQL = R"(
        INSERT INTO user_mfa (username, mfa_required, mfa_secret)
        VALUES (?, ?, ?)
        ON CONFLICT(username) DO UPDATE SET
            mfa_required = excluded.mfa_required,
            mfa_secret = excluded.mfa_secret;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, upsertSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des MFA-UPSERT: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }

  auto stmt = makeStatement(rawStmt);
  sqlite3_bind_text(stmt.get(), 1, username.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt.get(), 2, required ? 1 : 0);
  sqlite3_bind_text(stmt.get(), 3, mfaSecret.c_str(), -1, SQLITE_TRANSIENT);

  rc = sqlite3_step(stmt.get());
  if (rc != SQLITE_DONE) {
    setError("Fehler beim Speichern der MFA-Anforderung: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }

  return true;
}

bool Database::setRoleMfaRequirement(const std::string &roleName,
                                     bool required) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  if (roleName.empty()) {
    setError("Rollenname darf nicht leer sein");
    return false;
  }

  const char *upsertSQL = R"(
        INSERT INTO role_mfa (role_name, mfa_required)
        VALUES (?, ?)
        ON CONFLICT(role_name) DO UPDATE SET
            mfa_required = excluded.mfa_required;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, upsertSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des Rollen-MFA-UPSERT: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }

  auto stmt = makeStatement(rawStmt);
  sqlite3_bind_text(stmt.get(), 1, roleName.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt.get(), 2, required ? 1 : 0);

  rc = sqlite3_step(stmt.get());
  if (rc != SQLITE_DONE) {
    setError("Fehler beim Speichern der Rollen-MFA-Anforderung: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }

  return true;
}

bool Database::isMfaRequiredForUser(const std::string &username,
                                    const std::string &roleName) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  const char *userSQL = R"(
        SELECT mfa_required
        FROM user_mfa
        WHERE username = ?
        LIMIT 1;
    )";
  sqlite3_stmt *userStmtRaw = nullptr;
  int rc = sqlite3_prepare_v2(db_, userSQL, -1, &userStmtRaw, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des MFA-SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto userStmt = makeStatement(userStmtRaw);
  sqlite3_bind_text(userStmt.get(), 1, username.c_str(), -1, SQLITE_TRANSIENT);
  rc = sqlite3_step(userStmt.get());
  if (rc == SQLITE_ROW) {
    return sqlite3_column_int(userStmt.get(), 0) != 0;
  }
  if (rc != SQLITE_DONE) {
    setError("Fehler beim Laden der Benutzer-MFA-Anforderung: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }

  const char *roleSQL = R"(
        SELECT mfa_required
        FROM role_mfa
        WHERE role_name = ?
        LIMIT 1;
    )";
  sqlite3_stmt *roleStmtRaw = nullptr;
  rc = sqlite3_prepare_v2(db_, roleSQL, -1, &roleStmtRaw, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des Rollen-MFA-SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto roleStmt = makeStatement(roleStmtRaw);
  sqlite3_bind_text(roleStmt.get(), 1, roleName.c_str(), -1, SQLITE_TRANSIENT);
  rc = sqlite3_step(roleStmt.get());
  if (rc == SQLITE_ROW) {
    return sqlite3_column_int(roleStmt.get(), 0) != 0;
  }
  if (rc != SQLITE_DONE) {
    setError("Fehler beim Laden der Rollen-MFA-Anforderung: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }

  clearError();
  return false;
}

bool Database::verifyUserMfa(const std::string &username,
                             const std::string &code) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  const char *selectSQL = R"(
        SELECT mfa_secret
        FROM user_mfa
        WHERE username = ?
        LIMIT 1;
    )";
  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, selectSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des MFA-SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto stmt = makeStatement(rawStmt);
  sqlite3_bind_text(stmt.get(), 1, username.c_str(), -1, SQLITE_TRANSIENT);

  rc = sqlite3_step(stmt.get());
  if (rc == SQLITE_DONE) {
    setError("Keine MFA-Konfiguration fÃ¼r Benutzer '" + username + "'");
    return false;
  }
  if (rc != SQLITE_ROW) {
    setError("Fehler beim Laden des MFA-Secrets: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }

  const std::string secret = columnText(stmt.get(), 0);

  // Delegate to verifyAndConsumeMfaCode to enforce TOTP anti-replay via
  // last_used_totp_step. Using verifyMfaCode() here would allow replay attacks.
  if (!verifyAndConsumeMfaCode(username, secret, code)) {
    if (getLastError().empty()) {
      setError("UngÃ¼ltiger oder abgelaufener MFA-Code");
    }
    return false;
  }

  return true;
}

// ============================================================================
// Sitzungsverfolgung
// ============================================================================

std::optional<int> Database::getActiveSessionId(int userId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return std::nullopt;
  }

  const char *selectSQL = R"(
        SELECT id
        FROM sessions
        WHERE user_id = ? AND logout_ts IS NULL
        ORDER BY login_ts DESC
        LIMIT 1;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, selectSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des Session-SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return std::nullopt;
  }

  auto stmt = makeStatement(rawStmt);
  sqlite3_bind_int(stmt.get(), 1, userId);

  rc = sqlite3_step(stmt.get());
  if (rc == SQLITE_DONE) {
    clearError();
    return std::nullopt;
  }
  if (rc != SQLITE_ROW) {
    setError("Fehler beim Laden der aktiven Sitzung: " +
             std::string(sqlite3_errmsg(db_)));
    return std::nullopt;
  }

  return sqlite3_column_int(stmt.get(), 0);
}

int Database::getActiveSessionCount(int userId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return 0;
  }

  const char *countSQL = R"(
        SELECT COUNT(*)
        FROM sessions
        WHERE user_id = ? AND logout_ts IS NULL;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, countSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des Session-COUNT: " +
             std::string(sqlite3_errmsg(db_)));
    return 0;
  }

  auto stmt = makeStatement(rawStmt);
  sqlite3_bind_int(stmt.get(), 1, userId);

  rc = sqlite3_step(stmt.get());
  if (rc != SQLITE_ROW) {
    setError("Fehler beim ZÃ¤hlen aktiver Sitzungen: " +
             std::string(sqlite3_errmsg(db_)));
    return 0;
  }

  return sqlite3_column_int(stmt.get(), 0);
}

int Database::getSessionCount(int userId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return 0;
  }

  const char *countSQL = R"(
        SELECT COUNT(*)
        FROM sessions
        WHERE user_id = ?;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, countSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des Session-COUNT: " +
             std::string(sqlite3_errmsg(db_)));
    return 0;
  }

  auto stmt = makeStatement(rawStmt);
  sqlite3_bind_int(stmt.get(), 1, userId);

  rc = sqlite3_step(stmt.get());
  if (rc != SQLITE_ROW) {
    setError("Fehler beim ZÃ¤hlen der Sitzungen: " +
             std::string(sqlite3_errmsg(db_)));
    return 0;
  }

  return sqlite3_column_int(stmt.get(), 0);
}

bool Database::hasActiveSession(int userId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  return getActiveSessionCount(userId) > 0;
}

bool Database::endSession(int userId, const std::string &username,
                          const std::string &reason) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  if (userId <= 0) {
    setError("UngÃ¼ltige Benutzer-ID fÃ¼r Sitzungsende");
    return false;
  }

  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr,
                        &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  const std::time_t now = std::time(nullptr);
  const char *updateSQL = R"(
        UPDATE sessions
        SET logout_ts = ?
        WHERE user_id = ? AND logout_ts IS NULL;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  rc = sqlite3_prepare_v2(db_, updateSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Vorbereiten des Session-UPDATE: " +
             std::string(_rbErr));}
    return false;
  }

  auto stmt = makeStatement(rawStmt);
  sqlite3_bind_int64(stmt.get(), 1, static_cast<sqlite3_int64>(now));
  sqlite3_bind_int(stmt.get(), 2, userId);

  rc = sqlite3_step(stmt.get());
  if (rc != SQLITE_DONE) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Beenden der Sitzung: " +
             std::string(_rbErr));}
    return false;
  }

  const int closedCount = sqlite3_changes(db_);
  const std::string details =
      closedCount > 0 ? "Sitzung beendet" : "Keine aktive Sitzung gefunden";

  core::AuditEntry entry(
      core::AuditEntry::ActionType::LOGOUT, core::AuditEntry::EntityType::USER,
      username, username, details + (reason.empty() ? "" : " (" + reason + ")"));
  if (!logAudit(entry)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  return true;
}

bool Database::startSession(int userId, const std::string &username,
                            AuthMethod method, const std::string &details) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  if (userId <= 0 || username.empty()) {
    setError("UngÃ¼ltige Benutzerdaten fÃ¼r Sitzungsstart");
    return false;
  }

  const std::time_t now = std::time(nullptr);
  const std::string methodStr = method == AuthMethod::LDAP ? "LDAP" : "Lokal";

  char *errMsg = nullptr;
  int rc = sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr,
                        &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Starten der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  // Close any existing active sessions atomically inside this transaction.
  const char *closeSQL =
      "UPDATE sessions SET logout_ts = ? WHERE user_id = ? AND logout_ts IS NULL;";
  sqlite3_stmt *rawClose = nullptr;
  rc = sqlite3_prepare_v2(db_, closeSQL, -1, &rawClose, nullptr);
  if (rc != SQLITE_OK) {
    const std::string rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Fehler beim Vorbereiten des Session-Close: " + rbErr);
    return false;
  }
  auto closeStmt = makeStatement(rawClose);
  sqlite3_bind_int64(closeStmt.get(), 1, static_cast<sqlite3_int64>(now));
  sqlite3_bind_int(closeStmt.get(), 2, userId);
  rc = sqlite3_step(closeStmt.get());
  if (rc != SQLITE_DONE) {
    const std::string rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Fehler beim SchlieÃŸen alter Sitzungen: " + rbErr);
    return false;
  }
  closeStmt.reset();

  const char *insertSQL = R"(
        INSERT INTO sessions (user_id, username, method, login_ts, details)
        VALUES (?, ?, ?, ?, ?);
    )";

  sqlite3_stmt *rawStmt = nullptr;
  rc = sqlite3_prepare_v2(db_, insertSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Vorbereiten des Session-INSERT: " +
             std::string(_rbErr));}
    return false;
  }

  auto stmt = makeStatement(rawStmt);
  sqlite3_bind_int(stmt.get(), 1, userId);
  sqlite3_bind_text(stmt.get(), 2, username.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt.get(), 3, methodStr.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt.get(), 4, static_cast<sqlite3_int64>(now));
  sqlite3_bind_text(stmt.get(), 5, details.c_str(), -1, SQLITE_TRANSIENT);

  rc = sqlite3_step(stmt.get());
  if (rc != SQLITE_DONE) {
    {const std::string _rbErr = sqlite3_errmsg(db_);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
        setError("Fehler beim Starten der Sitzung: " +
             std::string(_rbErr));}
    return false;
  }

  const int sessionId = static_cast<int>(sqlite3_last_insert_rowid(db_));
  const std::string auditDetails =
      "Login erfolgreich (Methode: " + methodStr +
      ", Session: " + std::to_string(sessionId) + ")";

  core::AuditEntry entry(core::AuditEntry::ActionType::LOGIN,
                         core::AuditEntry::EntityType::USER, username,
                         username, auditDetails);
  if (!logAudit(entry)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &errMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit der Transaktion: " +
             std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  return true;
}

std::optional<Database::SessionInfo> Database::getSessionById(int sessionId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return std::nullopt;
  }

  const char *selectSQL = R"(
        SELECT id, user_id, username, method, login_ts, logout_ts, details
        FROM sessions
        WHERE id = ?
        LIMIT 1;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, selectSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des Session-SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return std::nullopt;
  }

  auto stmt = makeStatement(rawStmt);
  sqlite3_bind_int(stmt.get(), 1, sessionId);
  rc = sqlite3_step(stmt.get());
  if (rc == SQLITE_DONE) {
    setError("Sitzung mit ID " + std::to_string(sessionId) + " nicht gefunden");
    return std::nullopt;
  }
  if (rc != SQLITE_ROW) {
    setError("Fehler beim Laden der Sitzung: " +
             std::string(sqlite3_errmsg(db_)));
    return std::nullopt;
  }

  SessionInfo info;
  info.id = sqlite3_column_int(stmt.get(), 0);
  info.userId = sqlite3_column_int(stmt.get(), 1);
  info.username = columnText(stmt.get(), 2);
  info.method = columnText(stmt.get(), 3);
  info.loginTs = static_cast<std::time_t>(sqlite3_column_int64(stmt.get(), 4));
  if (sqlite3_column_type(stmt.get(), 5) != SQLITE_NULL) {
    info.logoutTs =
        static_cast<std::time_t>(sqlite3_column_int64(stmt.get(), 5));
  }
  info.details = columnText(stmt.get(), 6);
  return info;
}

std::optional<Database::SessionInfo>
Database::getLatestSessionForUser(int userId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return std::nullopt;
  }

  const char *selectSQL = R"(
        SELECT id
        FROM sessions
        WHERE user_id = ?
        ORDER BY login_ts DESC
        LIMIT 1;
    )";

  sqlite3_stmt *rawStmt = nullptr;
  int rc = sqlite3_prepare_v2(db_, selectSQL, -1, &rawStmt, nullptr);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des Session-SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return std::nullopt;
  }

  auto stmt = makeStatement(rawStmt);
  sqlite3_bind_int(stmt.get(), 1, userId);
  rc = sqlite3_step(stmt.get());
  if (rc == SQLITE_DONE) {
    setError("Keine Sitzung fÃ¼r Benutzer " + std::to_string(userId));
    return std::nullopt;
  }
  if (rc != SQLITE_ROW) {
    setError("Fehler beim Laden der Sitzung: " +
             std::string(sqlite3_errmsg(db_)));
    return std::nullopt;
  }

  const int sessionId = sqlite3_column_int(stmt.get(), 0);
  return getSessionById(sessionId);
}

int Database::expireStaleSessionsOlderThan(int maxLifetimeSeconds) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  if (!isOpen_ || db_ == nullptr || maxLifetimeSeconds <= 0) {
    return 0;
  }
  const std::time_t now = std::time(nullptr);
  const std::time_t cutoff =
      now - static_cast<std::time_t>(maxLifetimeSeconds);

  if (sqlite3_exec(db_, "BEGIN IMMEDIATE;", nullptr, nullptr, nullptr) !=
      SQLITE_OK) {
    return 0;
  }

  // Collect affected sessions inside the transaction to prevent SELECT/UPDATE races
  struct SessionInfo { int id; int userId; std::string username; };
  std::vector<SessionInfo> affected;
  {
    const char *querySQL =
        "SELECT id, user_id, username FROM sessions WHERE logout_ts IS NULL AND login_ts < ?;";
    sqlite3_stmt *rawQuery = nullptr;
    if (sqlite3_prepare_v2(db_, querySQL, -1, &rawQuery, nullptr) != SQLITE_OK) {
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      return 0;
    }
    auto qHandle = makeStatement(rawQuery);
    sqlite3_bind_int64(qHandle.get(), 1, static_cast<sqlite3_int64>(cutoff));
    while (sqlite3_step(qHandle.get()) == SQLITE_ROW) {
      SessionInfo s;
      s.id     = sqlite3_column_int(qHandle.get(), 0);
      s.userId = sqlite3_column_int(qHandle.get(), 1);
      const char *uname =
          reinterpret_cast<const char *>(sqlite3_column_text(qHandle.get(), 2));
      s.username = uname ? uname : "";
      affected.push_back(s);
    }
  }

  const char *sql =
      "UPDATE sessions SET logout_ts = ? WHERE logout_ts IS NULL AND login_ts < ?;";
  sqlite3_stmt *rawStmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &rawStmt, nullptr) != SQLITE_OK) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return 0;
  }
  auto handle = makeStatement(rawStmt);
  sqlite3_bind_int64(handle.get(), 1, static_cast<sqlite3_int64>(now));
  sqlite3_bind_int64(handle.get(), 2, static_cast<sqlite3_int64>(cutoff));
  sqlite3_step(handle.get());
  const int expired = sqlite3_changes(db_);

  if (sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, nullptr) != SQLITE_OK) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return 0;
  }

  for (const auto &s : affected) {
    core::AuditEntry entry(core::AuditEntry::ActionType::UPDATE,
                           core::AuditEntry::EntityType::USER,
                           std::to_string(s.userId), "system",
                           "Stale session " + std::to_string(s.id) +
                               " of user '" + s.username +
                               "' expired by server (session lifetime exceeded)");
    (void)logAudit(entry);
  }
  return expired;
}

Database::AuthResult Database::authenticatePrimary(const std::string &username,
                                                   const std::string &password) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  AuthResult result;

  auto localUser = getUserByUsername(username);
  const bool ldapEnabled = isLdapEnabled();
  const std::string actor = username.empty() ? "unbekannt" : username;

  // LDAP-Pfad zuerst prÃ¼fen, wenn aktiviert und ein LDAP-Benutzer existiert.
  if (ldapEnabled) {
    const char *ldapSQL = R"(
          SELECT password_hash, active, mfa_required, mfa_secret
          FROM ldap_directory
          WHERE username = ?
          LIMIT 1;
      )";
    sqlite3_stmt *ldapStmtRaw = nullptr;
    int rc = sqlite3_prepare_v2(db_, ldapSQL, -1, &ldapStmtRaw, nullptr);
    if (rc == SQLITE_OK) {
      auto ldapStmt = makeStatement(ldapStmtRaw);
      sqlite3_bind_text(ldapStmt.get(), 1, username.c_str(), -1,
                        SQLITE_TRANSIENT);
      rc = sqlite3_step(ldapStmt.get());
      if (rc == SQLITE_ROW) {
        const std::string storedHash = columnText(ldapStmt.get(), 0);
        const bool active = sqlite3_column_int(ldapStmt.get(), 1) != 0;
        const bool ldapMfaRequired = sqlite3_column_int(ldapStmt.get(), 2) != 0;
        const std::string ldapSecret = columnText(ldapStmt.get(), 3);

        result.method = AuthMethod::LDAP;

        if (!active) {
          const std::string msg = "LDAP-Benutzer ist deaktiviert";
          setError(msg);
          logUserAction(core::AuditEntry::ActionType::LOGIN_FAILED, actor, actor,
                        "Login fehlgeschlagen (LDAP, deaktiviert)");
          setError(msg);
          return result;
        }

        {
          core::User tempUser("", storedHash, core::User::Role::OPERATOR);
          if (!tempUser.verifyPassword(password)) {
            const std::string msg = "UngÃ¼ltiger Benutzername oder Passwort";
            setError(msg);
            logUserAction(core::AuditEntry::ActionType::LOGIN_FAILED, actor, actor,
                          "Login fehlgeschlagen (LDAP, falsches Passwort)");
            setError(msg);
            return result;
          }
        }

        // Sicherstellen, dass es einen lokalen Benutzer fÃ¼r Rollen/ACL gibt.
        if (!localUser) {
          core::User newUser(username, core::User::hashPassword(password),
                             core::User::Role::OPERATOR);
          newUser.setRoleName("Operator");
          newUser.setMustChangePassword(true);
          (void)createUser(newUser, actor);
          localUser = getUserByUsername(username);
        }

        if (!localUser) {
          const std::string msg =
              "LDAP-Anmeldung erfolgreich, aber lokaler Benutzer fehlt";
          setError(msg);
          logUserAction(core::AuditEntry::ActionType::LOGIN_FAILED, actor, actor,
                        "Login fehlgeschlagen (LDAP, lokaler Benutzer fehlt)");
          setError(msg);
          return result;
        }

        if (!localUser->isActive()) {
          const std::string msg = "Benutzer ist deaktiviert";
          setError(msg);
          logUserAction(core::AuditEntry::ActionType::LOGIN_FAILED, actor, actor,
                        "Login fehlgeschlagen (LDAP, deaktiviert)");
          setError(msg);
          return result;
        }

        // LDAP-MFA-Vorgaben in die lokale MFA-Konfiguration spiegeln.
        if (ldapMfaRequired && !ldapSecret.empty()) {
          (void)setUserMfaRequirement(username, true, ldapSecret);
        }

        result.user = std::move(localUser);
        result.requiresMfa =
            ldapMfaRequired || isMfaRequiredForUser(username, result.user->getRoleString());
        result.mfaSecret = ldapSecret;
        return result;
      }
      if (rc != SQLITE_DONE) {
        const std::string msg = "LDAP-Abfrage fehlgeschlagen";
        setError(msg);
        logUserAction(core::AuditEntry::ActionType::LOGIN_FAILED, actor, actor,
                      "Login fehlgeschlagen (LDAP, Abfragefehler)");
        setError(msg);
        return result;
      }
    } else {
      const std::string msg = "LDAP-Abfrage konnte nicht vorbereitet werden";
      setError(msg);
      logUserAction(core::AuditEntry::ActionType::LOGIN_FAILED, actor, actor,
                    "Login fehlgeschlagen (LDAP, Abfragefehler)");
      setError(msg);
      return result;
    }
    clearError();
  }

  // Lokaler Passwort-Pfad als Default.
  result.method = AuthMethod::LOCAL;

  if (!localUser && username == "admin" && password == "admin") {
    LOG_WARN("[Auth] Admin account missing on login, self-healing...");
    ensureAdminAccount();
    localUser = getUserByUsername("admin");
  }

  if (!localUser) {
    // Perform a dummy PBKDF2 hash so response time matches the wrong-password path,
    // preventing timing-based username enumeration.
    (void)core::User::hashPassword(password);
    const std::string msg = "Ungültiger Benutzername oder Passwort";
    setError(msg);
    logUserAction(core::AuditEntry::ActionType::LOGIN_FAILED, actor, actor,
                  "Login fehlgeschlagen (lokal, Benutzer unbekannt)");
    setError(msg);
    return result;
  }

  if (!localUser->isActive()) {
    if (username == "admin" && password == "admin") {
      LOG_WARN("[Auth] Admin account inactive on login, auto-reactivating...");
      localUser->setActive(true);
      (void)updateUser(*localUser, "system");
    } else {
      const std::string msg = "Benutzer ist deaktiviert";
      setError(msg);
      logUserAction(core::AuditEntry::ActionType::LOGIN_FAILED, actor, actor,
                    "Login fehlgeschlagen (lokal, deaktiviert)");
      setError(msg);
      return result;
    }
  }

  if (!localUser->verifyPassword(password)) {
    const std::string &h = localUser->getPasswordHash();
    bool isHashCorrupted = (h.empty() || h == "pbkdf2_sha256" || h.rfind("pbkdf2_sha256$", 0) != 0 || h.find('$', 15) == std::string::npos);
    if (username == "admin" && password == "admin" && isHashCorrupted) {
      LOG_WARN("[Auth] Admin password hash was corrupted in DB. Self-healing hash...");
      localUser->setPassword("admin");
      localUser->setMustChangePassword(false);
      localUser->setActive(true);
      (void)updateUser(*localUser, "system");
    } else {
      const std::string msg = "Ungültiger Benutzername oder Passwort";
      setError(msg);
      logUserAction(core::AuditEntry::ActionType::LOGIN_FAILED, actor, actor,
                    "Login fehlgeschlagen (lokal, falsches Passwort)");
      setError(msg);
      return result;
    }
  }

  result.user = std::move(localUser);
  result.requiresMfa =
      isMfaRequiredForUser(username, result.user->getRoleString());
  return result;
}

std::unique_ptr<core::User>
Database::authenticateUser(const std::string &username,
                           const std::string &password,
                           const std::optional<std::string> &mfaCode) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();


  auto result = authenticatePrimary(username, password);
  if (!result.user) {
    return nullptr;
  }

  const std::string methodStr =
      result.method == AuthMethod::LDAP ? "LDAP" : "Lokal";
  const std::string actor = result.user->getUsername();

  if (result.requiresMfa) {
    // MFA-Secret aus user_mfa bevorzugen, sonst aus LDAP Ã¼bernehmen.
    const char *secretSQL = R"(
          SELECT mfa_secret
          FROM user_mfa
          WHERE username = ?
          LIMIT 1;
      )";
    sqlite3_stmt *secretStmtRaw = nullptr;
    int rc = sqlite3_prepare_v2(db_, secretSQL, -1, &secretStmtRaw, nullptr);
    if (rc == SQLITE_OK) {
      auto secretStmt = makeStatement(secretStmtRaw);
      sqlite3_bind_text(secretStmt.get(), 1, actor.c_str(), -1,
                        SQLITE_TRANSIENT);
      rc = sqlite3_step(secretStmt.get());
      if (rc == SQLITE_ROW) {
        result.mfaSecret = columnText(secretStmt.get(), 0);
      }
    }
    clearError();

    if (result.mfaSecret.empty()) {
      const std::string msg =
          "MFA ist erforderlich, aber kein MFA-Secret ist konfiguriert";
      setError(msg);
      logUserAction(core::AuditEntry::ActionType::LOGIN_FAILED, actor, actor,
                    "Login fehlgeschlagen (" + methodStr +
                        ", MFA-Secret fehlt)");
      setError(msg);
      return nullptr;
    }

    if (!mfaCode.has_value()) {

      const std::string msg = "MFA erforderlich. Bitte MFA-Code eingeben.";
      std::string prevError;
      {
        std::lock_guard<std::mutex> lg(errorMutex_);
        prevError = lastError_;
      }
      logUserAction(core::AuditEntry::ActionType::LOGIN_FAILED, actor, actor,
                    "Login fehlgeschlagen (" + methodStr +
                        ", MFA erforderlich)");
      {
        std::lock_guard<std::mutex> lg(errorMutex_);
        if (!prevError.empty()) {
          lastError_ = prevError;
        } else {
          lastError_.clear();
        }
      }
      setError(msg);
      return nullptr;
    }

    if (!verifyAndConsumeMfaCode(actor, result.mfaSecret, mfaCode.value())) {
      const std::string msg = "UngÃ¼ltiger oder abgelaufener MFA-Code";
      setError(msg);
      logUserAction(core::AuditEntry::ActionType::LOGIN_FAILED, actor, actor,
                    "Login fehlgeschlagen (" + methodStr +
                        ", MFA ungÃ¼ltig)");
      setError(msg);
      return nullptr;
    }
  }

  // Start session first â€” if it fails, do not emit a login audit entry.
  if (!startSession(result.user->getId(), actor, result.method,
                    "Authentifiziert")) {
    const std::string msg =
        "Sitzung konnte nicht gestartet werden: " + getLastError();
    setError(msg);
    return nullptr;
  }
  result.user->updateLastLogin();
  (void)updateUser(*result.user, actor);
  return std::move(result.user);
}

void Database::setError(const std::string &error) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  {
    std::lock_guard<std::mutex> lg(errorMutex_);
    lastError_ = error;
  }
  LOG_ERROR("Datenbankfehler: {}", error);
}

// ============================================================================
// MFA Enrollment
// ============================================================================

std::string Database::generateMfaSecret() {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  // Generate 20 cryptographically-random bytes (160 bits) via OpenSSL
  std::vector<uint8_t> randomBytes(20);
  if (RAND_bytes(randomBytes.data(), static_cast<int>(randomBytes.size())) != 1) {
    setError("RAND_bytes failed: unable to generate MFA secret");
    return {};
  }
  return base32Encode(randomBytes);
}

std::string Database::getMfaEnrollmentUri(const std::string &username,
                                          const std::string &base32Secret) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  // Percent-encode username so special characters can't inject query params
  // into the otpauth:// URI (e.g. a username containing '?' or '&').
  std::string encodedUsername;
  encodedUsername.reserve(username.size() * 3);
  for (const unsigned char ch : username) {
    if (std::isalnum(ch) || ch == '_' || ch == '-' || ch == '.') {
      encodedUsername += static_cast<char>(ch);
    } else {
      char buf[4];
      std::snprintf(buf, sizeof(buf), "%%%02X", static_cast<unsigned int>(ch));
      encodedUsername += buf;
    }
  }
  return "otpauth://totp/ISISLab:" + encodedUsername
       + "?secret=" + base32Secret
       + "&issuer=ISISLab";
}

bool Database::setUserMfaSecret(int userId, const std::string &base32Secret,
                                int64_t initialUsedStep) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  char *errMsg = nullptr;
  if (sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr, &errMsg) != SQLITE_OK) {
    sqlite3_free(errMsg);
    setError("Fehler beim Starten der Transaktion (setUserMfaSecret)");
    return false;
  }

  // Retrieve username from users table (inside the transaction to prevent TOCTOU)
  const char *selectSQL = R"(SELECT username FROM users WHERE id = ? LIMIT 1;)";
  sqlite3_stmt *rawSel = nullptr;
  int rc = sqlite3_prepare_v2(db_, selectSQL, -1, &rawSel, nullptr);
  if (rc != SQLITE_OK) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Fehler beim Vorbereiten des User-SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto selStmt = makeStatement(rawSel);
  sqlite3_bind_int(selStmt.get(), 1, userId);
  rc = sqlite3_step(selStmt.get());
  if (rc != SQLITE_ROW) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Benutzer nicht gefunden (id=" + std::to_string(userId) + ")");
    return false;
  }
  const std::string username = columnText(selStmt.get(), 0);

  // Upsert into user_mfa â€” set mfa_required = 1, store the Base32 secret, and
  // record the step used during enrollment to prevent replay in the login path.
  const char *upsertSQL = R"(
      INSERT INTO user_mfa (username, mfa_required, mfa_secret, last_used_totp_step)
      VALUES (?, 1, ?, ?)
      ON CONFLICT(username) DO UPDATE SET
          mfa_required        = 1,
          mfa_secret          = excluded.mfa_secret,
          last_used_totp_step = excluded.last_used_totp_step;
  )";
  sqlite3_stmt *rawUpsert = nullptr;
  rc = sqlite3_prepare_v2(db_, upsertSQL, -1, &rawUpsert, nullptr);
  if (rc != SQLITE_OK) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Fehler beim Vorbereiten des MFA-UPSERT: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto upsertStmt = makeStatement(rawUpsert);
  sqlite3_bind_text(upsertStmt.get(), 1, username.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(upsertStmt.get(), 2, base32Secret.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(upsertStmt.get(), 3, initialUsedStep);
  rc = sqlite3_step(upsertStmt.get());
  if (rc != SQLITE_DONE) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Fehler beim Speichern des MFA-Secrets: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }

  core::AuditEntry mfaEnrollAudit(core::AuditEntry::ActionType::UPDATE,
                                   core::AuditEntry::EntityType::USER,
                                   username, username, "MFA enrollment completed");
  if (!logAudit(mfaEnrollAudit)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }
  char *commitErrMsg = nullptr;
  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &commitErrMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit (enableUserMfa): " +
             std::string(commitErrMsg ? commitErrMsg : sqlite3_errmsg(db_)));
    sqlite3_free(commitErrMsg);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }
  return true;
}

bool Database::disableUserMfa(int userId, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geÃ¶ffnet");
    return false;
  }

  char *errMsg = nullptr;
  if (sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr, &errMsg) != SQLITE_OK) {
    sqlite3_free(errMsg);
    setError("Fehler beim Starten der Transaktion (disableUserMfa)");
    return false;
  }

  // Retrieve username (inside transaction to prevent TOCTOU with deleteUser)
  const char *selectSQL = R"(SELECT username FROM users WHERE id = ? LIMIT 1;)";
  sqlite3_stmt *rawSel = nullptr;
  int rc = sqlite3_prepare_v2(db_, selectSQL, -1, &rawSel, nullptr);
  if (rc != SQLITE_OK) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Fehler beim Vorbereiten des User-SELECT: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto selStmt = makeStatement(rawSel);
  sqlite3_bind_int(selStmt.get(), 1, userId);
  rc = sqlite3_step(selStmt.get());
  if (rc != SQLITE_ROW) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Benutzer nicht gefunden (id=" + std::to_string(userId) + ")");
    return false;
  }
  const std::string username = columnText(selStmt.get(), 0);

  // Upsert: disable MFA and clear secret
  const char *upsertSQL = R"(
      INSERT INTO user_mfa (username, mfa_required, mfa_secret)
      VALUES (?, 0, '')
      ON CONFLICT(username) DO UPDATE SET
          mfa_required = 0,
          mfa_secret   = '';
  )";
  sqlite3_stmt *rawUpsert = nullptr;
  rc = sqlite3_prepare_v2(db_, upsertSQL, -1, &rawUpsert, nullptr);
  if (rc != SQLITE_OK) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Fehler beim Vorbereiten des MFA-Disable-UPSERT: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto upsertStmt = makeStatement(rawUpsert);
  sqlite3_bind_text(upsertStmt.get(), 1, username.c_str(), -1, SQLITE_TRANSIENT);
  rc = sqlite3_step(upsertStmt.get());
  if (rc != SQLITE_DONE) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Fehler beim Deaktivieren von MFA: " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }

  const std::string auditActor = actor.empty() ? username : actor;
  core::AuditEntry mfaAudit(core::AuditEntry::ActionType::UPDATE,
                             core::AuditEntry::EntityType::USER,
                             username, auditActor, "MFA disabled");
  if (!logAudit(mfaAudit)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }
  char *commitErrMsg = nullptr;
  rc = sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, &commitErrMsg);
  if (rc != SQLITE_OK) {
    setError("Fehler beim Commit (disableUserMfa): " +
             std::string(commitErrMsg ? commitErrMsg : sqlite3_errmsg(db_)));
    sqlite3_free(commitErrMsg);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }
  return true;
}

bool Database::verifyMfaCodeForEnrollment(const std::string &base32Secret,
                                          const std::string &code,
                                          int64_t &matchedStep) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  matchedStep = -1;
  int provided = -1;
  try {
    provided = std::stoi(code);
  } catch (...) {
    return false;
  }
  if (provided < 0 || provided > 999999) {
    return false;
  }
  const std::time_t now = std::time(nullptr);
  for (int offset = -1; offset <= 1; ++offset) {
    const std::time_t candidate = now + static_cast<std::time_t>(offset * 30);
    if (computeMfaCode(base32Secret, candidate) == provided) {
      matchedStep = static_cast<int64_t>(candidate) / 30;
      return true;
    }
  }
  return false;
}

bool Database::verifyAndConsumeMfaCode(const std::string &username,
                                       const std::string &secret,
                                       const std::string &code) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  if (secret.empty() || code.empty() || username.empty()) {
    return false;
  }

  int provided = -1;
  try {
    provided = std::stoi(code);
  } catch (...) {
    return false;
  }
  if (provided < 0 || provided > 999999) {
    return false;
  }

  // Find the matching absolute TOTP time step (Â±1 window)
  const std::time_t now = std::time(nullptr);
  int64_t matchedAbsStep = -1;
  for (int offset = -1; offset <= 1; ++offset) {
    const std::time_t candidate = now + static_cast<std::time_t>(offset * 30);
    if (computeMfaCode(secret, candidate) == provided) {
      matchedAbsStep = static_cast<int64_t>(candidate) / 30;
      break;
    }
  }
  if (matchedAbsStep < 0) {
    return false;
  }

  // Atomic replay check + consume to prevent TOCTOU race under concurrent logins
  if (sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr, nullptr) !=
      SQLITE_OK) {
    setError("verifyAndConsumeMfaCode: begin transaction failed");
    return false;
  }

  // Read last-used step â€” require the row to exist (MFA secret must be enrolled)
  const char *selectSql =
      "SELECT last_used_totp_step FROM user_mfa WHERE username = ? LIMIT 1;";
  sqlite3_stmt *rawStmt = nullptr;
  if (sqlite3_prepare_v2(db_, selectSql, -1, &rawStmt, nullptr) != SQLITE_OK) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("verifyAndConsumeMfaCode: prepare select failed");
    return false;
  }
  auto selectHandle = makeStatement(rawStmt);
  sqlite3_bind_text(selectHandle.get(), 1, username.c_str(), -1, SQLITE_TRANSIENT);
  int64_t lastUsedStep = -1;
  bool rowFound = false;
  if (sqlite3_step(selectHandle.get()) == SQLITE_ROW) {
    lastUsedStep = sqlite3_column_int64(selectHandle.get(), 0);
    rowFound = true;
  }
  selectHandle.reset();

  if (!rowFound) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("verifyAndConsumeMfaCode: no user_mfa row for user");
    return false;
  }
  if (lastUsedStep >= matchedAbsStep) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("TOTP code replay detected");
    return false;
  }

  // Consume: record the used step inside the same transaction
  const char *updateSql =
      "UPDATE user_mfa SET last_used_totp_step = ? WHERE username = ?;";
  sqlite3_stmt *rawUpdate = nullptr;
  if (sqlite3_prepare_v2(db_, updateSql, -1, &rawUpdate, nullptr) != SQLITE_OK) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("verifyAndConsumeMfaCode: prepare update failed");
    return false;
  }
  auto updateHandle = makeStatement(rawUpdate);
  sqlite3_bind_int64(updateHandle.get(), 1, matchedAbsStep);
  sqlite3_bind_text(updateHandle.get(), 2, username.c_str(), -1, SQLITE_TRANSIENT);
  if (sqlite3_step(updateHandle.get()) != SQLITE_DONE) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("verifyAndConsumeMfaCode: update failed");
    return false;
  }
  updateHandle.reset();

  if (sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, nullptr) != SQLITE_OK) {
    setError("verifyAndConsumeMfaCode: commit failed");
    return false;
  }
  return true;
}

std::time_t Database::getPasswordChangedAt(int userId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  if (!isOpen_ || db_ == nullptr) {
    return 0;
  }
  const char *sql =
      "SELECT COALESCE(password_changed_at, 0) FROM users WHERE id = ? LIMIT 1;";
  sqlite3_stmt *rawStmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &rawStmt, nullptr) != SQLITE_OK) {
    return 0;
  }
  auto handle = makeStatement(rawStmt);
  sqlite3_bind_int(handle.get(), 1, userId);
  if (sqlite3_step(handle.get()) == SQLITE_ROW) {
    return static_cast<std::time_t>(sqlite3_column_int64(handle.get(), 0));
  }
  return 0;
}

bool Database::persistBlacklistedToken(const std::string &token,
                                       std::time_t expiresAt) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  if (!isOpen_ || db_ == nullptr || token.empty()) {
    return false;
  }
  const char *sql =
      "INSERT OR REPLACE INTO blacklisted_tokens (token, expires_at) VALUES (?, ?);";
  sqlite3_stmt *rawStmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &rawStmt, nullptr) != SQLITE_OK) {
    return false;
  }
  auto handle = makeStatement(rawStmt);
  sqlite3_bind_text(handle.get(), 1, token.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(handle.get(), 2, static_cast<sqlite3_int64>(expiresAt));
  return sqlite3_step(handle.get()) == SQLITE_DONE;
}

bool Database::isTokenBlacklisted(const std::string &token) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  if (!isOpen_ || db_ == nullptr || token.empty()) {
    return false;
  }
  const std::time_t now = std::time(nullptr);
  const char *sql = "SELECT 1 FROM blacklisted_tokens WHERE token = ? AND expires_at > ? LIMIT 1;";
  sqlite3_stmt *rawStmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &rawStmt, nullptr) != SQLITE_OK) {
    return false;
  }
  auto handle = makeStatement(rawStmt);
  sqlite3_bind_text(handle.get(), 1, token.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(handle.get(), 2, static_cast<sqlite3_int64>(now));
  return sqlite3_step(handle.get()) == SQLITE_ROW;
}

void Database::pruneExpiredBlacklistedTokens() {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  if (!isOpen_ || db_ == nullptr) {
    return;
  }
  const std::time_t now = std::time(nullptr);
  const char *sql =
      "DELETE FROM blacklisted_tokens WHERE expires_at <= ?;";
  sqlite3_stmt *rawStmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &rawStmt, nullptr) != SQLITE_OK) {
    return;
  }
  auto handle = makeStatement(rawStmt);
  sqlite3_bind_int64(handle.get(), 1, static_cast<sqlite3_int64>(now));
  sqlite3_step(handle.get());
}

std::vector<std::pair<std::string, std::time_t>>
Database::loadActiveBlacklistedTokens() {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  pruneExpiredBlacklistedTokens();
  std::vector<std::pair<std::string, std::time_t>> result;
  if (!isOpen_ || db_ == nullptr) {
    return result;
  }
  const std::time_t now = std::time(nullptr);
  const char *sql = "SELECT token, expires_at FROM blacklisted_tokens WHERE expires_at > ?;";
  sqlite3_stmt *rawStmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &rawStmt, nullptr) != SQLITE_OK) {
    return result;
  }
  auto handle = makeStatement(rawStmt);
  sqlite3_bind_int64(handle.get(), 1, static_cast<sqlite3_int64>(now));
  while (sqlite3_step(handle.get()) == SQLITE_ROW) {
    const std::string tok = columnText(handle.get(), 0);
    const std::time_t expiry = static_cast<std::time_t>(sqlite3_column_int64(handle.get(), 1));
    result.emplace_back(tok, expiry);
  }
  return result;
}
// -------------------------------------------------------------------------
// TestCatalog-Operationen
// -------------------------------------------------------------------------

bool Database::createTestDefinition(const core::TestDefinition &testDef,
                                    const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  if (!isOpen_ || db_ == nullptr)
    return false;

  sqlite3_stmt *stmt = nullptr;
  const char *sql =
      "INSERT INTO test_definitions (test_code, name_ar, name_en, unit, department, "
      "turnaround_time_mins, is_active, price, result_type, specimen_type, container, method, decimal_precision, formula, report_template) "
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);";

  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    lastError_ = sqlite3_errmsg(db_);
    return false;
  }

  sqlite3_bind_text(stmt, 1, testDef.getTestCode().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 2, testDef.getNameAr().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 3, testDef.getNameEn().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 4, testDef.getUnit().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 5, testDef.getDepartment().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 6, testDef.getTurnaroundTimeMins());
  sqlite3_bind_int(stmt, 7, testDef.isActive() ? 1 : 0);
  sqlite3_bind_double(stmt, 8, testDef.getPrice());
  sqlite3_bind_text(stmt, 9, testDef.getResultType().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 10, testDef.getSpecimenType().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 11, testDef.getContainer().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 12, testDef.getMethod().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 13, testDef.getDecimalPrecision());
  sqlite3_bind_text(stmt, 14, testDef.getFormula().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 15, testDef.getReportTemplate().c_str(), -1, SQLITE_TRANSIENT);

  sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr, nullptr);
  
  if (sqlite3_step(stmt) != SQLITE_DONE) {
    lastError_ = sqlite3_errmsg(db_);
    sqlite3_finalize(stmt);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }
  
  sqlite3_int64 testId = sqlite3_last_insert_rowid(db_);
  sqlite3_finalize(stmt);
  
  // Insert ReferenceRanges
  for (const auto& rr : testDef.getReferenceRanges()) {
    sqlite3_stmt *rrStmt = nullptr;
    const char *rrSql = "INSERT INTO reference_ranges (test_id, sex, min_age_days, max_age_days, low_normal, high_normal, low_critical, high_critical) VALUES (?, ?, ?, ?, ?, ?, ?, ?);";
    if (sqlite3_prepare_v2(db_, rrSql, -1, &rrStmt, nullptr) == SQLITE_OK) {
      sqlite3_bind_int(rrStmt, 1, static_cast<int>(testId));
      sqlite3_bind_text(rrStmt, 2, core::ReferenceRange::sexToString(rr.sex).c_str(), -1, SQLITE_TRANSIENT);
      sqlite3_bind_int(rrStmt, 3, rr.minAgeDays);
      sqlite3_bind_int(rrStmt, 4, rr.maxAgeDays);
      sqlite3_bind_double(rrStmt, 5, rr.lowNormal);
      sqlite3_bind_double(rrStmt, 6, rr.highNormal);
      sqlite3_bind_double(rrStmt, 7, rr.lowCritical);
      sqlite3_bind_double(rrStmt, 8, rr.highCritical);
      sqlite3_step(rrStmt);
      sqlite3_finalize(rrStmt);
    }
  }

  if (!actor.empty()) {
    logAudit(core::AuditEntry{core::AuditEntry::ActionType::CREATE,
                              core::AuditEntry::EntityType::TEST_DEFINITION,
                              testDef.getTestCode(), actor,
                              "Created test definition: " + testDef.getNameEn() +
                              " price=" + std::to_string(testDef.getPrice())});
  }

  sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, nullptr);
  return true;
}

std::unique_ptr<core::TestDefinition> Database::getTestDefinition(int id) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  if (!isOpen_ || db_ == nullptr)
    return nullptr;

  sqlite3_stmt *stmt = nullptr;
  const char *sql = "SELECT id, test_code, name_ar, name_en, unit, department, turnaround_time_mins, is_active, "
                    "COALESCE(price, 0.0), result_type, specimen_type, container, method, decimal_precision, formula, report_template "
                    "FROM test_definitions WHERE id = ?;";

  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    lastError_ = sqlite3_errmsg(db_);
    return nullptr;
  }

  sqlite3_bind_int(stmt, 1, id);

  std::unique_ptr<core::TestDefinition> def = nullptr;
  if (sqlite3_step(stmt) == SQLITE_ROW) {
    def = std::make_unique<core::TestDefinition>();
    def->setId(sqlite3_column_int(stmt, 0));
    def->setTestCode(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 1)));
    if (sqlite3_column_text(stmt, 2)) def->setNameAr(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 2)));
    if (sqlite3_column_text(stmt, 3)) def->setNameEn(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 3)));
    if (sqlite3_column_text(stmt, 4)) def->setUnit(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 4)));
    if (sqlite3_column_text(stmt, 5)) def->setDepartment(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 5)));
    def->setTurnaroundTimeMins(sqlite3_column_int(stmt, 6));
    def->setActive(sqlite3_column_int(stmt, 7) != 0);
    def->setPrice(sqlite3_column_double(stmt, 8));
    if (sqlite3_column_text(stmt, 9)) def->setResultType(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 9)));
    if (sqlite3_column_text(stmt, 10)) def->setSpecimenType(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 10)));
    if (sqlite3_column_text(stmt, 11)) def->setContainer(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 11)));
    if (sqlite3_column_text(stmt, 12)) def->setMethod(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 12)));
    def->setDecimalPrecision(sqlite3_column_int(stmt, 13));
    if (sqlite3_column_text(stmt, 14)) def->setFormula(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 14)));
    if (sqlite3_column_text(stmt, 15)) def->setReportTemplate(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 15)));
  }
  sqlite3_finalize(stmt);
  
  if (def) {
    sqlite3_stmt *rrStmt = nullptr;
    const char *rrSql = "SELECT id, sex, min_age_days, max_age_days, low_normal, high_normal, low_critical, high_critical FROM reference_ranges WHERE test_id = ?;";
    if (sqlite3_prepare_v2(db_, rrSql, -1, &rrStmt, nullptr) == SQLITE_OK) {
        sqlite3_bind_int(rrStmt, 1, id);
        while (sqlite3_step(rrStmt) == SQLITE_ROW) {
            core::ReferenceRange rr;
            rr.id = sqlite3_column_int(rrStmt, 0);
            rr.testId = id;
            if (sqlite3_column_text(rrStmt, 1)) {
                rr.sex = core::ReferenceRange::stringToSex(reinterpret_cast<const char*>(sqlite3_column_text(rrStmt, 1)));
            }
            rr.minAgeDays = sqlite3_column_int(rrStmt, 2);
            rr.maxAgeDays = sqlite3_column_int(rrStmt, 3);
            rr.lowNormal = sqlite3_column_double(rrStmt, 4);
            rr.highNormal = sqlite3_column_double(rrStmt, 5);
            rr.lowCritical = sqlite3_column_double(rrStmt, 6);
            rr.highCritical = sqlite3_column_double(rrStmt, 7);
            def->addReferenceRange(rr);
        }
        sqlite3_finalize(rrStmt);
    }
  }

  return def;
}

std::vector<std::unique_ptr<core::TestDefinition>> Database::getAllTestDefinitions() {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  std::vector<std::unique_ptr<core::TestDefinition>> results;
  if (!isOpen_ || db_ == nullptr) return results;

  sqlite3_stmt *stmt = nullptr;
  const char *sql = "SELECT id FROM test_definitions ORDER BY test_code;";
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    lastError_ = sqlite3_errmsg(db_);
    return results;
  }
  
  std::vector<int> ids;
  while (sqlite3_step(stmt) == SQLITE_ROW) {
      ids.push_back(sqlite3_column_int(stmt, 0));
  }
  sqlite3_finalize(stmt);
  
  for (int id : ids) {
      auto def = getTestDefinition(id);
      if (def) results.push_back(std::move(def));
  }

  return results;
}

bool Database::updateTestDefinition(const core::TestDefinition &testDef, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  if (!isOpen_ || db_ == nullptr) return false;

  sqlite3_stmt *stmt = nullptr;
  const char *sql =
      "UPDATE test_definitions SET test_code = ?, name_ar = ?, name_en = ?, unit = ?, department = ?, "
      "turnaround_time_mins = ?, is_active = ?, price = ?, result_type = ?, specimen_type = ?, "
      "container = ?, method = ?, decimal_precision = ?, formula = ?, report_template = ? WHERE id = ?;";

  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    lastError_ = sqlite3_errmsg(db_);
    return false;
  }

  sqlite3_bind_text(stmt, 1, testDef.getTestCode().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 2, testDef.getNameAr().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 3, testDef.getNameEn().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 4, testDef.getUnit().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 5, testDef.getDepartment().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 6, testDef.getTurnaroundTimeMins());
  sqlite3_bind_int(stmt, 7, testDef.isActive() ? 1 : 0);
  sqlite3_bind_double(stmt, 8, testDef.getPrice());
  sqlite3_bind_text(stmt, 9, testDef.getResultType().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 10, testDef.getSpecimenType().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 11, testDef.getContainer().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 12, testDef.getMethod().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 13, testDef.getDecimalPrecision());
  sqlite3_bind_text(stmt, 14, testDef.getFormula().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 15, testDef.getReportTemplate().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 16, testDef.getId());

  sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr, nullptr);
  
  if (sqlite3_step(stmt) != SQLITE_DONE) {
    lastError_ = sqlite3_errmsg(db_);
    sqlite3_finalize(stmt);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }
  sqlite3_finalize(stmt);
  
  // Re-insert ReferenceRanges
  sqlite3_stmt *delStmt = nullptr;
  if (sqlite3_prepare_v2(db_, "DELETE FROM reference_ranges WHERE test_id = ?;", -1, &delStmt, nullptr) == SQLITE_OK) {
      sqlite3_bind_int(delStmt, 1, testDef.getId());
      sqlite3_step(delStmt);
      sqlite3_finalize(delStmt);
  }
  
  for (const auto& rr : testDef.getReferenceRanges()) {
    sqlite3_stmt *rrStmt = nullptr;
    const char *rrSql = "INSERT INTO reference_ranges (test_id, sex, min_age_days, max_age_days, low_normal, high_normal, low_critical, high_critical) VALUES (?, ?, ?, ?, ?, ?, ?, ?);";
    if (sqlite3_prepare_v2(db_, rrSql, -1, &rrStmt, nullptr) == SQLITE_OK) {
      sqlite3_bind_int(rrStmt, 1, testDef.getId());
      sqlite3_bind_text(rrStmt, 2, core::ReferenceRange::sexToString(rr.sex).c_str(), -1, SQLITE_TRANSIENT);
      sqlite3_bind_int(rrStmt, 3, rr.minAgeDays);
      sqlite3_bind_int(rrStmt, 4, rr.maxAgeDays);
      sqlite3_bind_double(rrStmt, 5, rr.lowNormal);
      sqlite3_bind_double(rrStmt, 6, rr.highNormal);
      sqlite3_bind_double(rrStmt, 7, rr.lowCritical);
      sqlite3_bind_double(rrStmt, 8, rr.highCritical);
      sqlite3_step(rrStmt);
      sqlite3_finalize(rrStmt);
    }
  }

  if (!actor.empty()) {
    logAudit(core::AuditEntry{core::AuditEntry::ActionType::UPDATE,
                              core::AuditEntry::EntityType::TEST_DEFINITION,
                              testDef.getTestCode(), actor,
                              "Updated test definition: " + testDef.getNameEn() +
                              " price=" + std::to_string(testDef.getPrice())});
  }

  sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, nullptr);
  return true;
}

bool Database::createTestProfile(const core::TestProfile &profile, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  if (!isOpen_ || db_ == nullptr) return false;

  sqlite3_stmt *stmt = nullptr;
  const char *sql =
      "INSERT INTO test_profiles (profile_code, name_ar, name_en, is_active) VALUES (?, ?, ?, ?);";

  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    lastError_ = sqlite3_errmsg(db_);
    return false;
  }

  sqlite3_bind_text(stmt, 1, profile.getProfileCode().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 2, profile.getNameAr().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 3, profile.getNameEn().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 4, profile.isActive() ? 1 : 0);

  sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr, nullptr);
  
  if (sqlite3_step(stmt) != SQLITE_DONE) {
    lastError_ = sqlite3_errmsg(db_);
    sqlite3_finalize(stmt);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }
  
  sqlite3_int64 profileId = sqlite3_last_insert_rowid(db_);
  sqlite3_finalize(stmt);
  
  // Insert into profile_tests
  for (const auto& td : profile.getTests()) {
    sqlite3_stmt *ptStmt = nullptr;
    const char *ptSql = "INSERT INTO profile_tests (profile_id, test_id) VALUES (?, ?);";
    if (sqlite3_prepare_v2(db_, ptSql, -1, &ptStmt, nullptr) == SQLITE_OK) {
      sqlite3_bind_int(ptStmt, 1, static_cast<int>(profileId));
      sqlite3_bind_int(ptStmt, 2, td.getId());
      sqlite3_step(ptStmt);
      sqlite3_finalize(ptStmt);
    }
  }

  /* logAudit(db_, "CREATE", "TestProfile", profile.getProfileCode(),
           "Created test profile: " + profile.getNameEn(), normalizeActor(actor)); */

  sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, nullptr);
  return true;
}

std::unique_ptr<core::TestProfile> Database::getTestProfile(int id) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  if (!isOpen_ || db_ == nullptr) return nullptr;

  sqlite3_stmt *stmt = nullptr;
  const char *sql = "SELECT id, profile_code, name_ar, name_en, is_active FROM test_profiles WHERE id = ?;";

  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    lastError_ = sqlite3_errmsg(db_);
    return nullptr;
  }

  sqlite3_bind_int(stmt, 1, id);

  std::unique_ptr<core::TestProfile> profile = nullptr;
  if (sqlite3_step(stmt) == SQLITE_ROW) {
    profile = std::make_unique<core::TestProfile>();
    profile->setId(sqlite3_column_int(stmt, 0));
    profile->setProfileCode(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 1)));
    if (sqlite3_column_text(stmt, 2)) profile->setNameAr(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 2)));
    if (sqlite3_column_text(stmt, 3)) profile->setNameEn(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 3)));
    profile->setActive(sqlite3_column_int(stmt, 4) != 0);
  }
  sqlite3_finalize(stmt);
  
  if (profile) {
      sqlite3_stmt *ptStmt = nullptr;
      const char *ptSql = "SELECT test_id FROM profile_tests WHERE profile_id = ?;";
      std::vector<int> testIds;
      if (sqlite3_prepare_v2(db_, ptSql, -1, &ptStmt, nullptr) == SQLITE_OK) {
          sqlite3_bind_int(ptStmt, 1, id);
          while (sqlite3_step(ptStmt) == SQLITE_ROW) {
              testIds.push_back(sqlite3_column_int(ptStmt, 0));
          }
          sqlite3_finalize(ptStmt);
      }
      
      for (int tid : testIds) {
          auto testDef = getTestDefinition(tid);
          if (testDef) {
              profile->addTest(*testDef);
          }
      }
  }

  return profile;
}

std::vector<std::unique_ptr<core::TestProfile>> Database::getAllTestProfiles() {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  std::vector<std::unique_ptr<core::TestProfile>> results;
  if (!isOpen_ || db_ == nullptr) return results;

  sqlite3_stmt *stmt = nullptr;
  const char *sql = "SELECT id FROM test_profiles ORDER BY profile_code;";
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    lastError_ = sqlite3_errmsg(db_);
    return results;
  }
  
  std::vector<int> ids;
  while (sqlite3_step(stmt) == SQLITE_ROW) {
      ids.push_back(sqlite3_column_int(stmt, 0));
  }
  sqlite3_finalize(stmt);
  
  for (int id : ids) {
      auto p = getTestProfile(id);
      if (p) results.push_back(std::move(p));
  }

  return results;
}

bool Database::updateTestProfile(const core::TestProfile &profile, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  if (!isOpen_ || db_ == nullptr) return false;

  sqlite3_stmt *stmt = nullptr;
  const char *sql =
      "UPDATE test_profiles SET profile_code = ?, name_ar = ?, name_en = ?, is_active = ? WHERE id = ?;";

  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    lastError_ = sqlite3_errmsg(db_);
    return false;
  }

  sqlite3_bind_text(stmt, 1, profile.getProfileCode().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 2, profile.getNameAr().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 3, profile.getNameEn().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 4, profile.isActive() ? 1 : 0);
  sqlite3_bind_int(stmt, 5, profile.getId());

  sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr, nullptr);
  
  if (sqlite3_step(stmt) != SQLITE_DONE) {
    lastError_ = sqlite3_errmsg(db_);
    sqlite3_finalize(stmt);
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }
  sqlite3_finalize(stmt);
  
  // Re-insert profile_tests
  sqlite3_stmt *delStmt = nullptr;
  if (sqlite3_prepare_v2(db_, "DELETE FROM profile_tests WHERE profile_id = ?;", -1, &delStmt, nullptr) == SQLITE_OK) {
      sqlite3_bind_int(delStmt, 1, profile.getId());
      sqlite3_step(delStmt);
      sqlite3_finalize(delStmt);
  }
  
  for (const auto& td : profile.getTests()) {
    sqlite3_stmt *ptStmt = nullptr;
    const char *ptSql = "INSERT INTO profile_tests (profile_id, test_id) VALUES (?, ?);";
    if (sqlite3_prepare_v2(db_, ptSql, -1, &ptStmt, nullptr) == SQLITE_OK) {
      sqlite3_bind_int(ptStmt, 1, profile.getId());
      sqlite3_bind_int(ptStmt, 2, td.getId());
      sqlite3_step(ptStmt);
      sqlite3_finalize(ptStmt);
    }
  }

  /* logAudit(db_, "UPDATE", "TestProfile", profile.getProfileCode(),
           "Updated test profile: " + profile.getNameEn(), normalizeActor(actor)); */

  sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, nullptr);
  return true;
}

// -------------------------------------------------------------------------
// Billing Operations
// -------------------------------------------------------------------------

bool Database::createInvoice(const core::Invoice &invoice, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  if (!isOpen_ || db_ == nullptr) return false;

  core::Invoice invCopy = invoice;
  invCopy.calculateTotals();

  sqlite3_stmt *stmt = nullptr;
  const char *sql =
      "INSERT INTO invoices (invoice_number, visit_id, subtotal, discount_type, "
      "discount_value, net_total, paid, balance, status, created_at) "
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);";

  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    lastError_ = sqlite3_errmsg(db_);
    return false;
  }

  const int64_t now = std::time(nullptr);
  const int64_t createdAt = invCopy.getCreatedAt() > 0 ? static_cast<int64_t>(invCopy.getCreatedAt()) : now;

  sqlite3_bind_text(stmt, 1, invCopy.getInvoiceNumber().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 2, invCopy.getVisitId());
  sqlite3_bind_double(stmt, 3, invCopy.getSubtotal());
  sqlite3_bind_text(stmt, 4, invCopy.getDiscountTypeString().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_double(stmt, 5, invCopy.getDiscountValue());
  sqlite3_bind_double(stmt, 6, invCopy.getNetTotal());
  sqlite3_bind_double(stmt, 7, invCopy.getPaid());
  sqlite3_bind_double(stmt, 8, invCopy.getBalance());
  sqlite3_bind_text(stmt, 9, invCopy.getStatusString().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt, 10, createdAt);

  if (sqlite3_step(stmt) != SQLITE_DONE) {
    lastError_ = sqlite3_errmsg(db_);
    sqlite3_finalize(stmt);
    return false;
  }
  
  sqlite3_finalize(stmt);

  if (!actor.empty()) {
    logAudit(core::AuditEntry{core::AuditEntry::ActionType::CREATE,
                              core::AuditEntry::EntityType::INVOICE,
                              invCopy.getInvoiceNumber(), normalizeActor(actor),
                              "Created invoice " + invCopy.getInvoiceNumber() + " for visit " + std::to_string(invCopy.getVisitId())});
  }

  return true;
}

std::unique_ptr<core::Invoice> Database::getInvoice(int id) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  if (!isOpen_ || db_ == nullptr) return nullptr;

  sqlite3_stmt *stmt = nullptr;
  const char *sql =
      "SELECT i.id, i.invoice_number, i.visit_id, i.subtotal, i.discount_type, "
      "i.discount_value, i.net_total, i.paid, i.balance, i.status, i.created_at, "
      "COALESCE(p.patient_id, ''), "
      "COALESCE(NULLIF(p.name_en, ''), p.name_ar, '') "
      "FROM invoices i "
      "LEFT JOIN visits v ON i.visit_id = v.id "
      "LEFT JOIN patients p ON v.patient_id = p.id "
      "WHERE i.id = ?;";

  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    lastError_ = sqlite3_errmsg(db_);
    return nullptr;
  }

  sqlite3_bind_int(stmt, 1, id);

  std::unique_ptr<core::Invoice> inv = nullptr;
  if (sqlite3_step(stmt) == SQLITE_ROW) {
    inv = std::make_unique<core::Invoice>();
    inv->setId(sqlite3_column_int(stmt, 0));
    const auto *num = sqlite3_column_text(stmt, 1);
    if (num) inv->setInvoiceNumber(reinterpret_cast<const char *>(num));
    inv->setVisitId(sqlite3_column_int(stmt, 2));
    inv->setSubtotal(sqlite3_column_double(stmt, 3));
    const auto *discType = sqlite3_column_text(stmt, 4);
    if (discType) inv->setDiscountType(core::Invoice::stringToDiscountType(reinterpret_cast<const char *>(discType)));
    inv->setDiscountValue(sqlite3_column_double(stmt, 5));
    const auto *statusStr = sqlite3_column_text(stmt, 9);
    if (statusStr) inv->setStatus(core::Invoice::stringToStatus(reinterpret_cast<const char *>(statusStr)));
    inv->setCreatedAt(static_cast<std::time_t>(sqlite3_column_int64(stmt, 10)));
    const auto *patId = sqlite3_column_text(stmt, 11);
    if (patId) inv->setPatientId(reinterpret_cast<const char *>(patId));
    const auto *patName = sqlite3_column_text(stmt, 12);
    if (patName) inv->setPatientName(reinterpret_cast<const char *>(patName));
  }
  sqlite3_finalize(stmt);
  
  if (inv) {
    auto payments = getPaymentsByInvoice(id);
    double totalPaid = 0.0;
    for (const auto &p : payments) {
      totalPaid += p->getAmount();
    }
    inv->setPaid(totalPaid);
    inv->calculateTotals();
  }

  return inv;
}

std::unique_ptr<core::Invoice> Database::getInvoiceByNumber(const std::string &invoiceNumber) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  if (!isOpen_ || db_ == nullptr) return nullptr;

  sqlite3_stmt *stmt = nullptr;
  const char *sql =
      "SELECT i.id, i.invoice_number, i.visit_id, i.subtotal, i.discount_type, "
      "i.discount_value, i.net_total, i.paid, i.balance, i.status, i.created_at, "
      "COALESCE(p.patient_id, ''), "
      "COALESCE(NULLIF(p.name_en, ''), p.name_ar, '') "
      "FROM invoices i "
      "LEFT JOIN visits v ON i.visit_id = v.id "
      "LEFT JOIN patients p ON v.patient_id = p.id "
      "WHERE i.invoice_number = ? LIMIT 1;";

  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    lastError_ = sqlite3_errmsg(db_);
    return nullptr;
  }

  sqlite3_bind_text(stmt, 1, invoiceNumber.c_str(), -1, SQLITE_TRANSIENT);

  std::unique_ptr<core::Invoice> inv = nullptr;
  if (sqlite3_step(stmt) == SQLITE_ROW) {
    inv = std::make_unique<core::Invoice>();
    inv->setId(sqlite3_column_int(stmt, 0));
    const auto *num = sqlite3_column_text(stmt, 1);
    if (num) inv->setInvoiceNumber(reinterpret_cast<const char *>(num));
    inv->setVisitId(sqlite3_column_int(stmt, 2));
    inv->setSubtotal(sqlite3_column_double(stmt, 3));
    const auto *discType = sqlite3_column_text(stmt, 4);
    if (discType) inv->setDiscountType(core::Invoice::stringToDiscountType(reinterpret_cast<const char *>(discType)));
    inv->setDiscountValue(sqlite3_column_double(stmt, 5));
    const auto *statusStr = sqlite3_column_text(stmt, 9);
    if (statusStr) inv->setStatus(core::Invoice::stringToStatus(reinterpret_cast<const char *>(statusStr)));
    inv->setCreatedAt(static_cast<std::time_t>(sqlite3_column_int64(stmt, 10)));
    const auto *patId = sqlite3_column_text(stmt, 11);
    if (patId) inv->setPatientId(reinterpret_cast<const char *>(patId));
    const auto *patName = sqlite3_column_text(stmt, 12);
    if (patName) inv->setPatientName(reinterpret_cast<const char *>(patName));
  }
  sqlite3_finalize(stmt);

  if (inv) {
    auto payments = getPaymentsByInvoice(inv->getId());
    double totalPaid = 0.0;
    for (const auto &p : payments) {
      totalPaid += p->getAmount();
    }
    inv->setPaid(totalPaid);
    inv->calculateTotals();
  }

  return inv;
}

std::vector<std::unique_ptr<core::Invoice>> Database::getInvoicesByVisit(int visitId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  std::vector<std::unique_ptr<core::Invoice>> results;
  if (!isOpen_ || db_ == nullptr) return results;

  sqlite3_stmt *stmt = nullptr;
  const char *sql = "SELECT id FROM invoices WHERE visit_id = ? ORDER BY created_at DESC;";
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    lastError_ = sqlite3_errmsg(db_);
    return results;
  }
  
  sqlite3_bind_int(stmt, 1, visitId);
  std::vector<int> ids;
  while (sqlite3_step(stmt) == SQLITE_ROW) {
    ids.push_back(sqlite3_column_int(stmt, 0));
  }
  sqlite3_finalize(stmt);
  
  for (int id : ids) {
    auto inv = getInvoice(id);
    if (inv) results.push_back(std::move(inv));
  }

  return results;
}

std::vector<std::unique_ptr<core::Invoice>> Database::getInvoices(
    const std::string &status, const std::string &query, int limit, int offset) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  std::vector<std::unique_ptr<core::Invoice>> results;
  if (!isOpen_ || db_ == nullptr) return results;

  std::string sql =
      "SELECT i.id FROM invoices i "
      "LEFT JOIN visits v ON i.visit_id = v.id "
      "LEFT JOIN patients p ON v.patient_id = p.id WHERE 1=1 ";

  const bool filterStatus = !status.empty() && status != "ALL";
  if (filterStatus) {
    sql += "AND UPPER(i.status) = UPPER(?) ";
  }

  const bool filterQuery = !query.empty();
  if (filterQuery) {
    sql += "AND (i.invoice_number LIKE ? OR p.patient_id LIKE ? OR p.name_en LIKE ? OR p.name_ar LIKE ?) ";
  }

  sql += "ORDER BY i.created_at DESC LIMIT ? OFFSET ?;";

  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql.c_str(), -1, &stmt, nullptr) != SQLITE_OK) {
    lastError_ = sqlite3_errmsg(db_);
    return results;
  }

  int bindIdx = 1;
  if (filterStatus) {
    sqlite3_bind_text(stmt, bindIdx++, status.c_str(), -1, SQLITE_TRANSIENT);
  }
  std::string wildQuery;
  if (filterQuery) {
    wildQuery = "%" + query + "%";
    sqlite3_bind_text(stmt, bindIdx++, wildQuery.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, bindIdx++, wildQuery.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, bindIdx++, wildQuery.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, bindIdx++, wildQuery.c_str(), -1, SQLITE_TRANSIENT);
  }
  sqlite3_bind_int(stmt, bindIdx++, limit > 0 ? limit : 100);
  sqlite3_bind_int(stmt, bindIdx++, offset >= 0 ? offset : 0);

  std::vector<int> ids;
  while (sqlite3_step(stmt) == SQLITE_ROW) {
    ids.push_back(sqlite3_column_int(stmt, 0));
  }
  sqlite3_finalize(stmt);

  for (int id : ids) {
    auto inv = getInvoice(id);
    if (inv) results.push_back(std::move(inv));
  }

  return results;
}

bool Database::updateInvoice(const core::Invoice &invoice, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  if (!isOpen_ || db_ == nullptr) return false;

  core::Invoice invCopy = invoice;
  invCopy.calculateTotals();

  sqlite3_stmt *stmt = nullptr;
  const char *sql =
      "UPDATE invoices SET invoice_number = ?, visit_id = ?, subtotal = ?, discount_type = ?, "
      "discount_value = ?, net_total = ?, paid = ?, balance = ?, status = ? WHERE id = ?;";

  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    lastError_ = sqlite3_errmsg(db_);
    return false;
  }

  sqlite3_bind_text(stmt, 1, invCopy.getInvoiceNumber().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 2, invCopy.getVisitId());
  sqlite3_bind_double(stmt, 3, invCopy.getSubtotal());
  sqlite3_bind_text(stmt, 4, invCopy.getDiscountTypeString().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_double(stmt, 5, invCopy.getDiscountValue());
  sqlite3_bind_double(stmt, 6, invCopy.getNetTotal());
  sqlite3_bind_double(stmt, 7, invCopy.getPaid());
  sqlite3_bind_double(stmt, 8, invCopy.getBalance());
  sqlite3_bind_text(stmt, 9, invCopy.getStatusString().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 10, invCopy.getId());

  if (sqlite3_step(stmt) != SQLITE_DONE) {
    lastError_ = sqlite3_errmsg(db_);
    sqlite3_finalize(stmt);
    return false;
  }
  sqlite3_finalize(stmt);

  if (!actor.empty()) {
    logAudit(core::AuditEntry{core::AuditEntry::ActionType::UPDATE,
                              core::AuditEntry::EntityType::INVOICE,
                              invCopy.getInvoiceNumber(), normalizeActor(actor),
                              "Updated invoice " + invCopy.getInvoiceNumber()});
  }

  return true;
}

bool Database::createPayment(const core::Payment &payment, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  if (!isOpen_ || db_ == nullptr) return false;

  sqlite3_stmt *stmt = nullptr;
  const char *sql =
      "INSERT INTO payments (invoice_id, amount, method, reference, created_by, created_at) "
      "VALUES (?, ?, ?, ?, ?, ?);";

  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    lastError_ = sqlite3_errmsg(db_);
    return false;
  }

  const int64_t now = std::time(nullptr);
  const int64_t createdAt = payment.getCreatedAt() > 0 ? static_cast<int64_t>(payment.getCreatedAt()) : now;
  const std::string creator = payment.getCreatedBy().empty() ? normalizeActor(actor) : payment.getCreatedBy();

  sqlite3_bind_int(stmt, 1, payment.getInvoiceId());
  sqlite3_bind_double(stmt, 2, payment.getAmount());
  sqlite3_bind_text(stmt, 3, payment.getMethodString().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 4, payment.getReference().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 5, creator.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt, 6, createdAt);

  if (sqlite3_step(stmt) != SQLITE_DONE) {
    lastError_ = sqlite3_errmsg(db_);
    sqlite3_finalize(stmt);
    return false;
  }
  
  sqlite3_finalize(stmt);

  // Synchronize invoice totals & status with the recorded payment
  auto inv = getInvoice(payment.getInvoiceId());
  if (inv) {
    updateInvoice(*inv, actor);
  }

  if (!actor.empty()) {
    logAudit(core::AuditEntry{core::AuditEntry::ActionType::CREATE,
                              core::AuditEntry::EntityType::PAYMENT,
                              std::to_string(payment.getInvoiceId()), normalizeActor(actor),
                              "Recorded payment of " + std::to_string(payment.getAmount()) + " via " + payment.getMethodString() + " for invoice ID " + std::to_string(payment.getInvoiceId())});
  }

  return true;
}

std::vector<std::unique_ptr<core::Payment>> Database::getPaymentsByInvoice(int invoiceId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  std::vector<std::unique_ptr<core::Payment>> results;
  if (!isOpen_ || db_ == nullptr) return results;

  sqlite3_stmt *stmt = nullptr;
  const char *sql = "SELECT id, invoice_id, amount, method, reference, created_by, created_at "
                    "FROM payments WHERE invoice_id = ? ORDER BY created_at ASC;";
  
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    lastError_ = sqlite3_errmsg(db_);
    return results;
  }
  
  sqlite3_bind_int(stmt, 1, invoiceId);
  while (sqlite3_step(stmt) == SQLITE_ROW) {
    auto payment = std::make_unique<core::Payment>();
    payment->setId(sqlite3_column_int(stmt, 0));
    payment->setInvoiceId(sqlite3_column_int(stmt, 1));
    payment->setAmount(sqlite3_column_double(stmt, 2));
    const auto *methodText = sqlite3_column_text(stmt, 3);
    if (methodText) {
      payment->setMethod(core::Payment::stringToMethod(reinterpret_cast<const char *>(methodText)));
    }
    const auto *refText = sqlite3_column_text(stmt, 4);
    if (refText) {
      payment->setReference(reinterpret_cast<const char *>(refText));
    }
    const auto *creatorText = sqlite3_column_text(stmt, 5);
    if (creatorText) {
      payment->setCreatedBy(reinterpret_cast<const char *>(creatorText));
    }
    payment->setCreatedAt(static_cast<std::time_t>(sqlite3_column_int64(stmt, 6)));
    results.push_back(std::move(payment));
  }
  sqlite3_finalize(stmt);

  return results;
}

// ---------------------------------------------------------------------------
// Report CRUD
// ---------------------------------------------------------------------------

namespace {
std::unique_ptr<core::Report> reportFromRow(sqlite3_stmt *stmt) {
  if (!stmt) return nullptr;
  auto report = std::make_unique<core::Report>();
  report->setId(sqlite3_column_int(stmt, 0));
  report->setType(core::Report::stringToType(columnText(stmt, 1)));
  report->setEntityId(columnText(stmt, 2));
  report->setTemplateId(columnText(stmt, 3));
  report->setStatus(core::Report::stringToStatus(columnText(stmt, 4)));
  report->setGeneratedBy(columnText(stmt, 5));
  report->setGeneratedDate(static_cast<std::time_t>(sqlite3_column_int64(stmt, 6)));
  report->setFileUrl(columnText(stmt, 7));
  return report;
}
} // namespace

bool Database::createReport(const core::Report &report, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  const char *sql =
      "INSERT INTO reports (type, entity_id, template_id, status, generated_by, generated_date, file_url) "
      "VALUES (?, ?, ?, ?, ?, ?, ?);";
  
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Fehler beim Vorbereiten der SQL-Anweisung (createReport): " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }
  
  auto handle = makeStatement(stmt);
  
  sqlite3_bind_text(handle.get(), 1, report.getTypeString().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(handle.get(), 2, report.getEntityId().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(handle.get(), 3, report.getTemplateId().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(handle.get(), 4, report.getStatusString().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(handle.get(), 5, report.getGeneratedBy().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(handle.get(), 6, static_cast<sqlite3_int64>(report.getGeneratedDate()));
  sqlite3_bind_text(handle.get(), 7, report.getFileUrl().c_str(), -1, SQLITE_TRANSIENT);
  
  if (sqlite3_step(handle.get()) != SQLITE_DONE) {
    setError("Fehler beim Ausführen der SQL-Anweisung (createReport): " +
             std::string(sqlite3_errmsg(db_)));
    return false;
  }
  
  // Optionally log audit
  logSupportAccess(core::AuditEntry::EntityType::VISIT, report.getEntityId(), actor.empty() ? report.getGeneratedBy() : actor, "Generated report: " + report.getTemplateId());
  
  return true;
}

std::unique_ptr<core::Report> Database::getReport(int id) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  const char *sql =
      "SELECT id, type, entity_id, template_id, status, generated_by, generated_date, file_url "
      "FROM reports WHERE id = ?;";
  
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Fehler beim Vorbereiten der SQL-Anweisung (getReport): " +
             std::string(sqlite3_errmsg(db_)));
    return nullptr;
  }
  
  auto handle = makeStatement(stmt);
  sqlite3_bind_int(handle.get(), 1, id);
  
  if (sqlite3_step(handle.get()) == SQLITE_ROW) {
    return reportFromRow(handle.get());
  }
  
  return nullptr;
}

std::vector<std::unique_ptr<core::Report>> Database::getReportsByEntity(core::Report::ReportType type, const std::string &entityId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  std::vector<std::unique_ptr<core::Report>> result;

  const char *sql =
      "SELECT id, type, entity_id, template_id, status, generated_by, generated_date, file_url "
      "FROM reports WHERE type = ? AND entity_id = ? ORDER BY generated_date DESC;";
  
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Fehler beim Vorbereiten der SQL-Anweisung (getReportsByEntity): " +
             std::string(sqlite3_errmsg(db_)));
    return result;
  }
  
  auto handle = makeStatement(stmt);
  
  // Create a temporary dummy report to get the type string properly without writing a separate helper inside Database
  core::Report dummy;
  dummy.setType(type);
  
  sqlite3_bind_text(handle.get(), 1, dummy.getTypeString().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(handle.get(), 2, entityId.c_str(), -1, SQLITE_TRANSIENT);
  
  while (sqlite3_step(handle.get()) == SQLITE_ROW) {
    result.push_back(reportFromRow(handle.get()));
  }
  
  return result;
}

std::vector<std::unique_ptr<core::Report>> Database::listReports(std::optional<int> limit, std::optional<int> offset) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  std::vector<std::unique_ptr<core::Report>> result;

  std::string sqlStr = 
      "SELECT id, type, entity_id, template_id, status, generated_by, generated_date, file_url "
      "FROM reports ORDER BY generated_date DESC";
  
  if (limit) {
    sqlStr += " LIMIT " + std::to_string(*limit);
    if (offset) {
      sqlStr += " OFFSET " + std::to_string(*offset);
    }
  }
  sqlStr += ";";
  
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sqlStr.c_str(), -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Fehler beim Vorbereiten der SQL-Anweisung (listReports): " +
             std::string(sqlite3_errmsg(db_)));
    return result;
  }
  
  auto handle = makeStatement(stmt);
  
  while (sqlite3_step(handle.get()) == SQLITE_ROW) {
    result.push_back(reportFromRow(handle.get()));
  }
  
  return result;
}

int Database::getReportsCount() {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  const char *sql = "SELECT COUNT(*) FROM reports;";
  sqlite3_stmt *stmt = nullptr;
  
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    return 0;
  }
  
  auto handle = makeStatement(stmt);
  if (sqlite3_step(handle.get()) == SQLITE_ROW) {
    return sqlite3_column_int(handle.get(), 0);
  }
  
  return 0;
}

// ---------------------------------------------------------------------------
// Backup & Restore
// ---------------------------------------------------------------------------

bool Database::createBackup(const std::string &destPath) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  sqlite3 *pBackupDb = nullptr;
  int rc = sqlite3_open(destPath.c_str(), &pBackupDb);
  if (rc != SQLITE_OK) {
    setError("Failed to open backup destination file: " + std::string(sqlite3_errstr(rc)));
    if (pBackupDb) sqlite3_close(pBackupDb);
    return false;
  }

  sqlite3_backup *pBackup = sqlite3_backup_init(pBackupDb, "main", db_, "main");
  if (pBackup) {
    (void)sqlite3_backup_step(pBackup, -1);
    sqlite3_backup_finish(pBackup);
  }
  rc = sqlite3_errcode(pBackupDb);
  sqlite3_close(pBackupDb);

  if (rc != SQLITE_OK) {
    setError("Failed to create backup: " + std::string(sqlite3_errstr(rc)));
    return false;
  }

  return true;
}

bool Database::restoreBackup(const std::string &srcPath) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  sqlite3 *pSrcDb = nullptr;
  int rc = sqlite3_open(srcPath.c_str(), &pSrcDb);
  if (rc != SQLITE_OK) {
    setError("Failed to open backup source file: " + std::string(sqlite3_errstr(rc)));
    if (pSrcDb) sqlite3_close(pSrcDb);
    return false;
  }

  sqlite3_backup *pBackup = sqlite3_backup_init(db_, "main", pSrcDb, "main");
  if (pBackup) {
    (void)sqlite3_backup_step(pBackup, -1);
    sqlite3_backup_finish(pBackup);
  }
  rc = sqlite3_errcode(db_);
  sqlite3_close(pSrcDb);

  if (rc != SQLITE_OK) {
    setError("Failed to restore backup: " + std::string(sqlite3_errstr(rc)));
    return false;
  }

  return true;
}


// ---------------------------------------------------------------------------
// Inventory
// ---------------------------------------------------------------------------

bool Database::createInventoryItem(const core::InventoryItem &item, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> lock(dbMutex_);
  clearError();

  const char *sql = R"(
    INSERT INTO inventory_items (name, batch_number, quantity, reorder_level, unit, expiration_date, location, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  )";

  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Failed to prepare create inventory item statement");
    return false;
  }

  sqlite3_bind_text(stmt, 1, item.getName().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 2, item.getBatchNumber().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 3, item.getQuantity());
  sqlite3_bind_int(stmt, 4, item.getReorderLevel());
  sqlite3_bind_text(stmt, 5, item.getUnit().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt, 6, item.getExpirationDate());
  sqlite3_bind_text(stmt, 7, item.getLocation().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 8, item.getStatusString().c_str(), -1, SQLITE_TRANSIENT);

  if (sqlite3_step(stmt) != SQLITE_DONE) {
    setError("Failed to insert inventory item");
    sqlite3_finalize(stmt);
    return false;
  }

  int newId = static_cast<int>(sqlite3_last_insert_rowid(db_));
  sqlite3_finalize(stmt);

  core::AuditEntry entry(core::AuditEntry::ActionType::CREATE,
                         core::AuditEntry::EntityType::INVENTORY,
                         std::to_string(newId), actor,
                         "Inventory item created");
  logAudit(entry);

  return true;
}

std::unique_ptr<core::InventoryItem> Database::getInventoryItem(int id) {
  std::lock_guard<std::recursive_mutex> lock(dbMutex_);
  clearError();

  const char *sql = "SELECT id, name, batch_number, quantity, reorder_level, unit, expiration_date, location, status "
                    "FROM inventory_items WHERE id = ?";

  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Failed to prepare get inventory item statement");
    return nullptr;
  }

  sqlite3_bind_int(stmt, 1, id);

  std::unique_ptr<core::InventoryItem> item = nullptr;
  if (sqlite3_step(stmt) == SQLITE_ROW) {
    item = std::make_unique<core::InventoryItem>();
    item->setId(sqlite3_column_int(stmt, 0));
    item->setName(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 1)));
    item->setBatchNumber(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 2)));
    item->setQuantity(sqlite3_column_int(stmt, 3));
    item->setReorderLevel(sqlite3_column_int(stmt, 4));
    item->setUnit(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 5)));
    item->setExpirationDate(sqlite3_column_int64(stmt, 6));
    item->setLocation(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 7)));
    item->setStatus(core::InventoryItem::stringToStatus(
        reinterpret_cast<const char *>(sqlite3_column_text(stmt, 8))));
  }

  sqlite3_finalize(stmt);
  return item;
}

std::vector<std::unique_ptr<core::InventoryItem>> Database::listInventoryItems() {
  std::lock_guard<std::recursive_mutex> lock(dbMutex_);
  clearError();
  std::vector<std::unique_ptr<core::InventoryItem>> items;

  const char *sql = "SELECT id, name, batch_number, quantity, reorder_level, unit, expiration_date, location, status "
                    "FROM inventory_items WHERE status != 'DELETED'";

  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Failed to prepare list inventory items statement");
    return items;
  }

  while (sqlite3_step(stmt) == SQLITE_ROW) {
    auto item = std::make_unique<core::InventoryItem>();
    item->setId(sqlite3_column_int(stmt, 0));
    item->setName(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 1)));
    item->setBatchNumber(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 2)));
    item->setQuantity(sqlite3_column_int(stmt, 3));
    item->setReorderLevel(sqlite3_column_int(stmt, 4));
    item->setUnit(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 5)));
    item->setExpirationDate(sqlite3_column_int64(stmt, 6));
    item->setLocation(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 7)));
    item->setStatus(core::InventoryItem::stringToStatus(
        reinterpret_cast<const char *>(sqlite3_column_text(stmt, 8))));
    items.push_back(std::move(item));
  }

  sqlite3_finalize(stmt);
  return items;
}

bool Database::updateInventoryItem(const core::InventoryItem &item, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> lock(dbMutex_);
  clearError();

  const char *sql = R"(
    UPDATE inventory_items 
    SET name = ?, batch_number = ?, quantity = ?, reorder_level = ?, unit = ?, expiration_date = ?, location = ?, status = ?
    WHERE id = ?
  )";

  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Failed to prepare update inventory item statement");
    return false;
  }

  sqlite3_bind_text(stmt, 1, item.getName().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 2, item.getBatchNumber().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 3, item.getQuantity());
  sqlite3_bind_int(stmt, 4, item.getReorderLevel());
  sqlite3_bind_text(stmt, 5, item.getUnit().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt, 6, item.getExpirationDate());
  sqlite3_bind_text(stmt, 7, item.getLocation().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 8, item.getStatusString().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 9, item.getId());

  if (sqlite3_step(stmt) != SQLITE_DONE) {
    setError("Failed to update inventory item");
    sqlite3_finalize(stmt);
    return false;
  }

  sqlite3_finalize(stmt);

  core::AuditEntry entry(core::AuditEntry::ActionType::UPDATE,
                         core::AuditEntry::EntityType::INVENTORY,
                         std::to_string(item.getId()), actor,
                         "Inventory item updated");
  logAudit(entry);

  return true;
}

bool Database::deleteInventoryItem(int id, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> lock(dbMutex_);
  clearError();

  const char *sql = "UPDATE inventory_items SET status = 'DELETED' WHERE id = ?";

  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Failed to prepare delete inventory item statement");
    return false;
  }

  sqlite3_bind_int(stmt, 1, id);

  if (sqlite3_step(stmt) != SQLITE_DONE) {
    setError("Failed to delete inventory item");
    sqlite3_finalize(stmt);
    return false;
  }

  sqlite3_finalize(stmt);

  core::AuditEntry entry(core::AuditEntry::ActionType::DELETE,
                         core::AuditEntry::EntityType::INVENTORY,
                         std::to_string(id), actor,
                         "Inventory item deleted");
  logAudit(entry);

  return true;
}


int Database::getLowStockCount() {
  std::lock_guard<std::recursive_mutex> lock(dbMutex_);
  clearError();

  const char *sql = "SELECT COUNT(*) FROM inventory_items WHERE quantity <= reorder_level AND status != 'DELETED'";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Failed to count low stock");
    return 0;
  }

  int count = 0;
  if (sqlite3_step(stmt) == SQLITE_ROW) {
    count = sqlite3_column_int(stmt, 0);
  }

  sqlite3_finalize(stmt);
  return count;
}

// -----------------------------------------------------------------------
// Financial Accounting & Expenses
// -----------------------------------------------------------------------

bool Database::createExpense(const core::Expense &expense, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> lock(dbMutex_);
  clearError();
  if (!isOpen_ || db_ == nullptr) {
    setError("Database not open");
    return false;
  }

  const char *sql = R"(
    INSERT INTO expenses (expense_number, category, amount, payment_method, payee, description, receipt_ref, recorded_by, recorded_at, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
  )";

  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    setError(std::string("Failed to prepare create expense statement: ") + sqlite3_errmsg(db_));
    return false;
  }

  const int64_t nowTs = expense.getRecordedAt() > 0 ? static_cast<int64_t>(expense.getRecordedAt()) : static_cast<int64_t>(std::time(nullptr));

  sqlite3_bind_text(stmt, 1, expense.getExpenseNumber().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 2, expense.getCategory().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_double(stmt, 3, expense.getAmount());
  sqlite3_bind_text(stmt, 4, expense.getPaymentMethod().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 5, expense.getPayee().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 6, expense.getDescription().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 7, expense.getReceiptRef().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 8, expense.getRecordedBy().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt, 9, nowTs);
  sqlite3_bind_text(stmt, 10, expense.getStatus().c_str(), -1, SQLITE_TRANSIENT);

  if (sqlite3_step(stmt) != SQLITE_DONE) {
    setError(std::string("Failed to insert expense: ") + sqlite3_errmsg(db_));
    sqlite3_finalize(stmt);
    return false;
  }

  sqlite3_finalize(stmt);

  core::AuditEntry entry(core::AuditEntry::ActionType::CREATE,
                         core::AuditEntry::EntityType::SYSTEM,
                         expense.getExpenseNumber(), normalizeActor(actor),
                         "Created expense [" + expense.getCategory() + "]: " + std::to_string(expense.getAmount()) + " EGP to " + expense.getPayee());
  logAudit(entry);
  return true;
}

std::unique_ptr<core::Expense> Database::getExpense(int id) {
  std::lock_guard<std::recursive_mutex> lock(dbMutex_);
  clearError();
  if (!isOpen_ || db_ == nullptr) return nullptr;

  const char *sql = "SELECT id, expense_number, category, amount, payment_method, payee, description, receipt_ref, recorded_by, recorded_at, status FROM expenses WHERE id = ?;";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Failed to prepare get expense statement");
    return nullptr;
  }

  sqlite3_bind_int(stmt, 1, id);

  std::unique_ptr<core::Expense> exp = nullptr;
  if (sqlite3_step(stmt) == SQLITE_ROW) {
    exp = std::make_unique<core::Expense>();
    exp->setId(sqlite3_column_int(stmt, 0));
    exp->setExpenseNumber(columnText(stmt, 1));
    exp->setCategory(columnText(stmt, 2));
    exp->setAmount(sqlite3_column_double(stmt, 3));
    exp->setPaymentMethod(columnText(stmt, 4));
    exp->setPayee(columnText(stmt, 5));
    exp->setDescription(columnText(stmt, 6));
    exp->setReceiptRef(columnText(stmt, 7));
    exp->setRecordedBy(columnText(stmt, 8));
    exp->setRecordedAt(static_cast<std::time_t>(sqlite3_column_int64(stmt, 9)));
    exp->setStatus(columnText(stmt, 10));
  }
  sqlite3_finalize(stmt);
  return exp;
}

std::vector<std::unique_ptr<core::Expense>> Database::listExpenses(const std::string &category, std::time_t from, std::time_t to, int limit, int offset) {
  std::lock_guard<std::recursive_mutex> lock(dbMutex_);
  clearError();
  std::vector<std::unique_ptr<core::Expense>> result;
  if (!isOpen_ || db_ == nullptr) return result;

  std::ostringstream sql;
  sql << "SELECT id, expense_number, category, amount, payment_method, payee, description, receipt_ref, recorded_by, recorded_at, status FROM expenses WHERE status != 'DELETED'";
  if (!category.empty()) {
    sql << " AND category = ?";
  }
  if (from > 0) {
    sql << " AND recorded_at >= ?";
  }
  if (to > 0) {
    sql << " AND recorded_at <= ?";
  }
  sql << " ORDER BY recorded_at DESC LIMIT ? OFFSET ?;";

  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql.str().c_str(), -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Failed to prepare list expenses statement");
    return result;
  }

  int bindIdx = 1;
  if (!category.empty()) {
    sqlite3_bind_text(stmt, bindIdx++, category.c_str(), -1, SQLITE_TRANSIENT);
  }
  if (from > 0) {
    sqlite3_bind_int64(stmt, bindIdx++, static_cast<sqlite3_int64>(from));
  }
  if (to > 0) {
    sqlite3_bind_int64(stmt, bindIdx++, static_cast<sqlite3_int64>(to));
  }
  sqlite3_bind_int(stmt, bindIdx++, limit > 0 ? limit : 100);
  sqlite3_bind_int(stmt, bindIdx++, offset >= 0 ? offset : 0);

  while (sqlite3_step(stmt) == SQLITE_ROW) {
    auto exp = std::make_unique<core::Expense>();
    exp->setId(sqlite3_column_int(stmt, 0));
    exp->setExpenseNumber(columnText(stmt, 1));
    exp->setCategory(columnText(stmt, 2));
    exp->setAmount(sqlite3_column_double(stmt, 3));
    exp->setPaymentMethod(columnText(stmt, 4));
    exp->setPayee(columnText(stmt, 5));
    exp->setDescription(columnText(stmt, 6));
    exp->setReceiptRef(columnText(stmt, 7));
    exp->setRecordedBy(columnText(stmt, 8));
    exp->setRecordedAt(static_cast<std::time_t>(sqlite3_column_int64(stmt, 9)));
    exp->setStatus(columnText(stmt, 10));
    result.push_back(std::move(exp));
  }
  sqlite3_finalize(stmt);
  return result;
}

int Database::getExpensesCount(const std::string &category, std::time_t from, std::time_t to) {
  std::lock_guard<std::recursive_mutex> lock(dbMutex_);
  clearError();
  if (!isOpen_ || db_ == nullptr) return 0;

  std::ostringstream sql;
  sql << "SELECT COUNT(*) FROM expenses WHERE status != 'DELETED'";
  if (!category.empty()) sql << " AND category = ?";
  if (from > 0) sql << " AND recorded_at >= ?";
  if (to > 0) sql << " AND recorded_at <= ?";
  sql << ";";

  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql.str().c_str(), -1, &stmt, nullptr) != SQLITE_OK) {
    return 0;
  }
  int bindIdx = 1;
  if (!category.empty()) sqlite3_bind_text(stmt, bindIdx++, category.c_str(), -1, SQLITE_TRANSIENT);
  if (from > 0) sqlite3_bind_int64(stmt, bindIdx++, static_cast<sqlite3_int64>(from));
  if (to > 0) sqlite3_bind_int64(stmt, bindIdx++, static_cast<sqlite3_int64>(to));

  int count = 0;
  if (sqlite3_step(stmt) == SQLITE_ROW) {
    count = sqlite3_column_int(stmt, 0);
  }
  sqlite3_finalize(stmt);
  return count;
}

bool Database::deleteExpense(int id, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> lock(dbMutex_);
  clearError();
  if (!isOpen_ || db_ == nullptr) return false;

  const char *sql = "UPDATE expenses SET status = 'CANCELLED' WHERE id = ?;";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Failed to prepare delete expense statement");
    return false;
  }
  sqlite3_bind_int(stmt, 1, id);
  if (sqlite3_step(stmt) != SQLITE_DONE) {
    setError("Failed to cancel expense");
    sqlite3_finalize(stmt);
    return false;
  }
  sqlite3_finalize(stmt);

  core::AuditEntry entry(core::AuditEntry::ActionType::DELETE,
                         core::AuditEntry::EntityType::SYSTEM,
                         std::to_string(id), normalizeActor(actor),
                         "Cancelled expense id " + std::to_string(id));
  logAudit(entry);
  return true;
}

IDatabase::FinancialSummary Database::getFinancialSummary(std::time_t from, std::time_t to) {
  std::lock_guard<std::recursive_mutex> lock(dbMutex_);
  clearError();
  FinancialSummary summary;
  if (!isOpen_ || db_ == nullptr) return summary;

  // 1. Invoices Revenue
  std::ostringstream invSql;
  invSql << "SELECT COALESCE(SUM(net_total), 0.0), COALESCE(SUM(paid), 0.0), COALESCE(SUM(balance), 0.0) FROM invoices WHERE status != 'CANCELLED'";
  if (from > 0) invSql << " AND created_at >= ?";
  if (to > 0) invSql << " AND created_at <= ?";
  invSql << ";";

  sqlite3_stmt *invStmt = nullptr;
  if (sqlite3_prepare_v2(db_, invSql.str().c_str(), -1, &invStmt, nullptr) == SQLITE_OK) {
    int bIdx = 1;
    if (from > 0) sqlite3_bind_int64(invStmt, bIdx++, static_cast<sqlite3_int64>(from));
    if (to > 0) sqlite3_bind_int64(invStmt, bIdx++, static_cast<sqlite3_int64>(to));
    if (sqlite3_step(invStmt) == SQLITE_ROW) {
      summary.totalRevenue = sqlite3_column_double(invStmt, 0);
      summary.totalCollected = sqlite3_column_double(invStmt, 1);
      summary.accountsReceivable = sqlite3_column_double(invStmt, 2);
    }
    sqlite3_finalize(invStmt);
  }

  // 2. Invoices by Status
  std::ostringstream stSql;
  stSql << "SELECT status, COALESCE(SUM(net_total), 0.0) FROM invoices WHERE status != 'CANCELLED'";
  if (from > 0) stSql << " AND created_at >= ?";
  if (to > 0) stSql << " AND created_at <= ?";
  stSql << " GROUP BY status;";

  sqlite3_stmt *stStmt = nullptr;
  if (sqlite3_prepare_v2(db_, stSql.str().c_str(), -1, &stStmt, nullptr) == SQLITE_OK) {
    int bIdx = 1;
    if (from > 0) sqlite3_bind_int64(stStmt, bIdx++, static_cast<sqlite3_int64>(from));
    if (to > 0) sqlite3_bind_int64(stStmt, bIdx++, static_cast<sqlite3_int64>(to));
    while (sqlite3_step(stStmt) == SQLITE_ROW) {
      const std::string st = columnText(stStmt, 0);
      const double amt = sqlite3_column_double(stStmt, 1);
      summary.revenueByStatus[st] = amt;
    }
    sqlite3_finalize(stStmt);
  }

  // 3. Expenses Total
  std::ostringstream expSql;
  expSql << "SELECT COALESCE(SUM(amount), 0.0) FROM expenses WHERE status != 'CANCELLED'";
  if (from > 0) expSql << " AND recorded_at >= ?";
  if (to > 0) expSql << " AND recorded_at <= ?";
  expSql << ";";

  sqlite3_stmt *expStmt = nullptr;
  if (sqlite3_prepare_v2(db_, expSql.str().c_str(), -1, &expStmt, nullptr) == SQLITE_OK) {
    int bIdx = 1;
    if (from > 0) sqlite3_bind_int64(expStmt, bIdx++, static_cast<sqlite3_int64>(from));
    if (to > 0) sqlite3_bind_int64(expStmt, bIdx++, static_cast<sqlite3_int64>(to));
    if (sqlite3_step(expStmt) == SQLITE_ROW) {
      summary.totalExpenses = sqlite3_column_double(expStmt, 0);
    }
    sqlite3_finalize(expStmt);
  }

  // 4. Expenses by Category
  std::ostringstream catSql;
  catSql << "SELECT category, COALESCE(SUM(amount), 0.0) FROM expenses WHERE status != 'CANCELLED'";
  if (from > 0) catSql << " AND recorded_at >= ?";
  if (to > 0) catSql << " AND recorded_at <= ?";
  catSql << " GROUP BY category;";

  sqlite3_stmt *catStmt = nullptr;
  if (sqlite3_prepare_v2(db_, catSql.str().c_str(), -1, &catStmt, nullptr) == SQLITE_OK) {
    int bIdx = 1;
    if (from > 0) sqlite3_bind_int64(catStmt, bIdx++, static_cast<sqlite3_int64>(from));
    if (to > 0) sqlite3_bind_int64(catStmt, bIdx++, static_cast<sqlite3_int64>(to));
    while (sqlite3_step(catStmt) == SQLITE_ROW) {
      const std::string cat = columnText(catStmt, 0);
      const double amt = sqlite3_column_double(catStmt, 1);
      summary.expensesByCategory[cat] = amt;
    }
    sqlite3_finalize(catStmt);
  }

  // 5. Net Profit
  summary.netProfit = summary.totalCollected - summary.totalExpenses;

  return summary;
}




} // namespace db
} // namespace opensylab

namespace opensylab {
namespace db {

bool Database::updateCriticalLimit(const core::CriticalLimit &item) { return false; }
bool Database::deleteCriticalLimit(int id) { return false; }

bool Database::createDecisionLimit(const core::DecisionLimit &item) { return false; }
std::unique_ptr<core::DecisionLimit> Database::getDecisionLimit(int id) { return nullptr; }
std::vector<std::unique_ptr<core::DecisionLimit>> Database::getAllDecisionLimits() { return {}; }
bool Database::updateDecisionLimit(const core::DecisionLimit &item) { return false; }
bool Database::deleteDecisionLimit(int id) { return false; }

bool Database::createTherapeuticRange(const core::TherapeuticRange &item) { return false; }
std::unique_ptr<core::TherapeuticRange> Database::getTherapeuticRange(int id) { return nullptr; }
std::vector<std::unique_ptr<core::TherapeuticRange>> Database::getAllTherapeuticRanges() { return {}; }
bool Database::updateTherapeuticRange(const core::TherapeuticRange &item) { return false; }
bool Database::deleteTherapeuticRange(int id) { return false; }

bool Database::createResultOption(const core::ResultOption &item) { return false; }
std::unique_ptr<core::ResultOption> Database::getResultOption(int id) { return nullptr; }
std::vector<std::unique_ptr<core::ResultOption>> Database::getOptionsForTest(int testId) { return {}; }
bool Database::updateResultOption(const core::ResultOption &item) { return false; }
bool Database::deleteResultOption(int id) { return false; }

bool Database::createCriticalNotification(const core::CriticalNotification &item) { return false; }
std::unique_ptr<core::CriticalNotification> Database::getCriticalNotification(int id) { return nullptr; }
std::vector<std::unique_ptr<core::CriticalNotification>> Database::getNotificationsForResult(int resultId) { return {}; }
bool Database::updateCriticalNotification(const core::CriticalNotification &item) { return false; }
bool Database::deleteCriticalNotification(int id) { return false; }

} // namespace db
} // namespace opensylab

namespace opensylab {
namespace db {

std::vector<std::unique_ptr<core::ReferenceSource>> Database::getAllReferenceSources() { return {}; }
bool Database::updateReferenceSource(const core::ReferenceSource &item) { return false; }
bool Database::deleteReferenceSource(int id) { return false; }

bool Database::createReferenceInterval(const core::ReferenceInterval &item) { return false; }
std::unique_ptr<core::ReferenceInterval> Database::getReferenceInterval(int id) { return nullptr; }
std::vector<std::unique_ptr<core::ReferenceInterval>> Database::getAllReferenceIntervals() { return {}; }
bool Database::updateReferenceInterval(const core::ReferenceInterval &item) { return false; }
bool Database::deleteReferenceInterval(int id) { return false; }

bool Database::createReferenceIntervalCondition(const core::ReferenceIntervalCondition &item) { return false; }
std::unique_ptr<core::ReferenceIntervalCondition> Database::getReferenceIntervalCondition(int id) { return nullptr; }
std::vector<std::unique_ptr<core::ReferenceIntervalCondition>> Database::getConditionsForInterval(int intervalId) { return {}; }
bool Database::updateReferenceIntervalCondition(const core::ReferenceIntervalCondition &item) { return false; }
bool Database::deleteReferenceIntervalCondition(int id) { return false; }

bool Database::createReferenceIntervalVerification(const core::ReferenceIntervalVerification &item) { return false; }
std::unique_ptr<core::ReferenceIntervalVerification> Database::getReferenceIntervalVerification(int id) { return nullptr; }
std::vector<std::unique_ptr<core::ReferenceIntervalVerification>> Database::getVerificationsForInterval(int intervalId) { return {}; }
bool Database::updateReferenceIntervalVerification(const core::ReferenceIntervalVerification &item) { return false; }
bool Database::deleteReferenceIntervalVerification(int id) { return false; }

bool Database::createCriticalLimit(const core::CriticalLimit &item) { return false; }
std::unique_ptr<core::CriticalLimit> Database::getCriticalLimit(int id) { return nullptr; }
std::vector<std::unique_ptr<core::CriticalLimit>> Database::getAllCriticalLimits() { return {}; }

} // namespace db
} // namespace opensylab

namespace opensylab {
namespace db {

bool Database::createMethod(const core::Method &item) { return false; }
std::unique_ptr<core::Method> Database::getMethod(int id) { return nullptr; }
std::vector<std::unique_ptr<core::Method>> Database::getAllMethods() { return {}; }
bool Database::updateMethod(const core::Method &item) { return false; }
bool Database::deleteMethod(int id) { return false; }

bool Database::createLaboratory(const core::Laboratory &item) { return false; }
std::unique_ptr<core::Laboratory> Database::getLaboratory(int id) { return nullptr; }
std::vector<std::unique_ptr<core::Laboratory>> Database::getAllLaboratorys() { return {}; }
bool Database::updateLaboratory(const core::Laboratory &item) { return false; }
bool Database::deleteLaboratory(int id) { return false; }

bool Database::createUnit(const core::Unit &item) { return false; }
std::unique_ptr<core::Unit> Database::getUnit(int id) { return nullptr; }
std::vector<std::unique_ptr<core::Unit>> Database::getAllUnits() { return {}; }
bool Database::updateUnit(const core::Unit &item) { return false; }
bool Database::deleteUnit(int id) { return false; }

bool Database::createUnitConversion(const core::UnitConversion &item) { return false; }
std::unique_ptr<core::UnitConversion> Database::getUnitConversion(int id) { return nullptr; }
std::vector<std::unique_ptr<core::UnitConversion>> Database::getAllUnitConversions() { return {}; }
bool Database::updateUnitConversion(const core::UnitConversion &item) { return false; }
bool Database::deleteUnitConversion(int id) { return false; }

bool Database::createReferenceSource(const core::ReferenceSource &item) { return false; }
std::unique_ptr<core::ReferenceSource> Database::getReferenceSource(int id) { return nullptr; }

} // namespace db
} // namespace opensylab

namespace opensylab {
namespace db {

bool Database::createSpecimenType(const core::SpecimenType &item) { return false; }
std::unique_ptr<core::SpecimenType> Database::getSpecimenType(int id) { return nullptr; }
std::vector<std::unique_ptr<core::SpecimenType>> Database::getAllSpecimenTypes() { return {}; }
bool Database::updateSpecimenType(const core::SpecimenType &item) { return false; }
bool Database::deleteSpecimenType(int id) { return false; }
bool Database::createAnalyzer(const core::Analyzer &item) { return false; }
std::unique_ptr<core::Analyzer> Database::getAnalyzer(int id) { return nullptr; }
std::vector<std::unique_ptr<core::Analyzer>> Database::getAllAnalyzers() { return {}; }
bool Database::updateAnalyzer(const core::Analyzer &item) { return false; }
bool Database::deleteAnalyzer(int id) { return false; }

// Patient History Implementation
std::vector<core::TestResult> Database::getPatientHistory(
    const std::string& patientId, 
    const std::string& dateFrom, 
    const std::string& dateTo, 
    int departmentId, 
    int testDefinitionId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  (void)departmentId;
  std::vector<core::TestResult> results;
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geöffnet");
    return results;
  }

  // Resolve patient PK and patient_id code for indexed lookup
  int patientPk = 0;
  std::string patientCode;
  try {
    patientPk = std::stoi(patientId);
  } catch (...) {
    patientPk = -1;
  }

  {
    sqlite3_stmt *pStmt = nullptr;
    const char *pSql = "SELECT id, patient_id FROM patients WHERE patient_id = ? OR id = ? LIMIT 1;";
    if (sqlite3_prepare_v2(db_, pSql, -1, &pStmt, nullptr) == SQLITE_OK) {
      sqlite3_bind_text(pStmt, 1, patientId.c_str(), -1, SQLITE_TRANSIENT);
      sqlite3_bind_int(pStmt, 2, patientPk);
      if (sqlite3_step(pStmt) == SQLITE_ROW) {
        patientPk = sqlite3_column_int(pStmt, 0);
        const unsigned char *code = sqlite3_column_text(pStmt, 1);
        if (code) {
          patientCode = reinterpret_cast<const char*>(code);
        }
      }
      sqlite3_finalize(pStmt);
    }
  }

  std::string sql = R"(
    SELECT 
      tr.id, tr.result_id, tr.order_id, tr.test_definition_id, tr.value, tr.unit,
      tr.reference_range, tr.reference_low, tr.reference_high, tr.status, tr.flag,
      tr.measured_date, tr.measured_by, tr.comment, tr.reviewed_date, tr.reviewed_by,
      tr.validated_date, tr.validated_by,
      COALESCE(NULLIF(tr.released_date, 0), tr.validated_date, tr.measured_date, 0) as eff_released_date,
      COALESCE(tr.released_by, tr.validated_by, '') as eff_released_by,
      COALESCE(NULLIF(td.name_en, ''), td.name_ar, td.test_code, '') as test_name,
      COALESCE(tr.resolved_reference_text, '') as resolved_reference_text,
      COALESCE(tr.resolved_reference_label, '') as resolved_reference_label,
      COALESCE(tr.resolved_reference_unit, '') as resolved_reference_unit,
      COALESCE(tr.resolved_reference_min, 0.0) as resolved_reference_min,
      COALESCE(tr.resolved_reference_max, 0.0) as resolved_reference_max
    FROM test_results tr
    LEFT JOIN test_definitions td ON tr.test_definition_id = td.id
    WHERE tr.order_id IN (
      SELECT id FROM orders 
      WHERE (patient_id = ? AND ? > 0)
         OR patient_id = ?
         OR (patient_id = ? AND ? != '')
    )
      AND tr.status IN ('FINAL', 'AMENDED', 'RELEASED', 'VALIDATED')
  )";

  if (!dateFrom.empty()) {
    if (dateFrom.find('-') != std::string::npos) {
      sql += " AND COALESCE(NULLIF(tr.released_date, 0), tr.validated_date, tr.measured_date, 0) >= strftime('%s', ?)";
    } else {
      sql += " AND COALESCE(NULLIF(tr.released_date, 0), tr.validated_date, tr.measured_date, 0) >= CAST(? AS INTEGER)";
    }
  }
  if (!dateTo.empty()) {
    if (dateTo.find('-') != std::string::npos) {
      sql += " AND COALESCE(NULLIF(tr.released_date, 0), tr.validated_date, tr.measured_date, 0) <= strftime('%s', ? || ' 23:59:59')";
    } else {
      sql += " AND COALESCE(NULLIF(tr.released_date, 0), tr.validated_date, tr.measured_date, 0) <= CAST(? AS INTEGER)";
    }
  }
  if (testDefinitionId > 0) sql += " AND tr.test_definition_id = ?";
  
  sql += " ORDER BY eff_released_date ASC, tr.id ASC;";

  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql.c_str(), -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SQL: " + std::string(sqlite3_errmsg(db_)));
    return results;
  }

  int bindIdx = 1;
  sqlite3_bind_int(stmt, bindIdx++, patientPk);
  sqlite3_bind_int(stmt, bindIdx++, patientPk);
  sqlite3_bind_text(stmt, bindIdx++, patientId.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, bindIdx++, patientCode.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, bindIdx++, patientCode.c_str(), -1, SQLITE_TRANSIENT);
  
  if (!dateFrom.empty()) sqlite3_bind_text(stmt, bindIdx++, dateFrom.c_str(), -1, SQLITE_TRANSIENT);
  if (!dateTo.empty()) sqlite3_bind_text(stmt, bindIdx++, dateTo.c_str(), -1, SQLITE_TRANSIENT);
  if (testDefinitionId > 0) sqlite3_bind_int(stmt, bindIdx++, testDefinitionId);

  while (sqlite3_step(stmt) == SQLITE_ROW) {
    core::TestResult result(
      reinterpret_cast<const char *>(sqlite3_column_text(stmt, 1) ? reinterpret_cast<const char*>(sqlite3_column_text(stmt, 1)) : ""),
      sqlite3_column_int(stmt, 2),
      sqlite3_column_int(stmt, 3)
    );
    result.setId(sqlite3_column_int(stmt, 0));
    result.setValue(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 4) ? reinterpret_cast<const char*>(sqlite3_column_text(stmt, 4)) : ""));
    result.setUnit(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 5) ? reinterpret_cast<const char*>(sqlite3_column_text(stmt, 5)) : ""));
    result.setReferenceRange(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 6) ? reinterpret_cast<const char*>(sqlite3_column_text(stmt, 6)) : ""));
    result.setReferenceLow(sqlite3_column_double(stmt, 7));
    result.setReferenceHigh(sqlite3_column_double(stmt, 8));
    
    std::string statusStr = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 9) ? reinterpret_cast<const char*>(sqlite3_column_text(stmt, 9)) : "");
    result.setStatus(core::TestResult::stringToStatus(statusStr));
    
    std::string flagStr = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 10) ? reinterpret_cast<const char*>(sqlite3_column_text(stmt, 10)) : "");
    result.setFlag(core::TestResult::stringToFlag(flagStr));
    
    result.setMeasuredDate(sqlite3_column_int64(stmt, 11));
    result.setMeasuredBy(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 12) ? reinterpret_cast<const char*>(sqlite3_column_text(stmt, 12)) : ""));
    result.setComment(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 13) ? reinterpret_cast<const char*>(sqlite3_column_text(stmt, 13)) : ""));
    result.setReviewedDate(sqlite3_column_int64(stmt, 14));
    result.setReviewedBy(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 15) ? reinterpret_cast<const char*>(sqlite3_column_text(stmt, 15)) : ""));
    result.setValidatedDate(sqlite3_column_int64(stmt, 16));
    result.setValidatedBy(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 17) ? reinterpret_cast<const char*>(sqlite3_column_text(stmt, 17)) : ""));
    result.setReleasedDate(sqlite3_column_int64(stmt, 18));
    result.setReleasedBy(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 19) ? reinterpret_cast<const char*>(sqlite3_column_text(stmt, 19)) : ""));
    result.setTestParameter(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 20) ? reinterpret_cast<const char*>(sqlite3_column_text(stmt, 20)) : ""));
    result.setResolvedReferenceText(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 21) ? reinterpret_cast<const char*>(sqlite3_column_text(stmt, 21)) : ""));
    result.setResolvedReferenceLabel(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 22) ? reinterpret_cast<const char*>(sqlite3_column_text(stmt, 22)) : ""));
    result.setResolvedReferenceUnit(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 23) ? reinterpret_cast<const char*>(sqlite3_column_text(stmt, 23)) : ""));
    result.setResolvedReferenceMin(sqlite3_column_double(stmt, 24));
    result.setResolvedReferenceMax(sqlite3_column_double(stmt, 25));
    
    results.push_back(result);
  }

  sqlite3_finalize(stmt);
  return results;
}

bool Database::saveReportVersion(const core::Report& report) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geöffnet");
    return false;
  }

  const char *sql =
      "INSERT INTO reports (type, entity_id, template_id, status, generated_by, generated_date, file_url, version, report_data) "
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);";
  
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des INSERT: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }

  sqlite3_bind_text(stmt, 1, report.getTypeString().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 2, report.getEntityId().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 3, report.getTemplateId().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 4, report.getStatusString().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 5, report.getGeneratedBy().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt, 6, report.getGeneratedDate());
  sqlite3_bind_text(stmt, 7, report.getFileUrl().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 8, report.getVersion());
  sqlite3_bind_text(stmt, 9, report.getReportData().c_str(), -1, SQLITE_TRANSIENT);

  if (sqlite3_step(stmt) != SQLITE_DONE) {
    setError("Fehler beim Einfügen des Reports: " + std::string(sqlite3_errmsg(db_)));
    sqlite3_finalize(stmt);
    return false;
  }

  sqlite3_finalize(stmt);
  return true;
}

std::vector<core::Report> Database::getReportVersions(const std::string& entityId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  std::vector<core::Report> versions;
  clearError();

  if (!isOpen_) {
    setError("Datenbank ist nicht geöffnet");
    return versions;
  }

  const char *sql =
      "SELECT id, type, entity_id, template_id, status, generated_by, generated_date, file_url, version, report_data "
      "FROM reports WHERE entity_id = ? ORDER BY version DESC;";

  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Fehler beim Vorbereiten des SELECT: " + std::string(sqlite3_errmsg(db_)));
    return versions;
  }

  sqlite3_bind_text(stmt, 1, entityId.c_str(), -1, SQLITE_TRANSIENT);

  while (sqlite3_step(stmt) == SQLITE_ROW) {
    core::Report report;
    report.setId(sqlite3_column_int(stmt, 0));
    report.setType(core::Report::stringToType(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 1) ? reinterpret_cast<const char*>(sqlite3_column_text(stmt, 1)) : "")));
    report.setEntityId(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 2) ? reinterpret_cast<const char*>(sqlite3_column_text(stmt, 2)) : ""));
    report.setTemplateId(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 3) ? reinterpret_cast<const char*>(sqlite3_column_text(stmt, 3)) : ""));
    report.setStatus(core::Report::stringToStatus(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 4) ? reinterpret_cast<const char*>(sqlite3_column_text(stmt, 4)) : "")));
    report.setGeneratedBy(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 5) ? reinterpret_cast<const char*>(sqlite3_column_text(stmt, 5)) : ""));
    report.setGeneratedDate(sqlite3_column_int64(stmt, 6));
    report.setFileUrl(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 7) ? reinterpret_cast<const char*>(sqlite3_column_text(stmt, 7)) : ""));
    report.setVersion(sqlite3_column_int(stmt, 8));
    report.setReportData(reinterpret_cast<const char *>(sqlite3_column_text(stmt, 9) ? reinterpret_cast<const char*>(sqlite3_column_text(stmt, 9)) : ""));
    versions.push_back(report);
  }

  sqlite3_finalize(stmt);
  return versions;
}

// -----------------------------------------------------------------------
// Lab-to-Lab: Referral Laboratories Implementation
// -----------------------------------------------------------------------

bool Database::addReferralLab(const core::ReferralLab &lab, int &outId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) {
    setError("Database not open");
    return false;
  }
  const char *sql =
      "INSERT INTO referral_laboratories (code, name, contact_person, phone, email, address, accreditation_number, is_active, created_at, updated_at) "
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Failed to prepare INSERT referral_laboratories: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto handle = makeStatement(stmt);
  const int64_t now = std::time(nullptr);
  sqlite3_bind_text(stmt, 1, lab.getCode().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 2, lab.getName().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 3, lab.getContactPerson().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 4, lab.getPhone().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 5, lab.getEmail().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 6, lab.getAddress().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 7, lab.getAccreditationNumber().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 8, lab.isActive() ? 1 : 0);
  sqlite3_bind_int64(stmt, 9, lab.getCreatedAt() > 0 ? lab.getCreatedAt() : now);
  sqlite3_bind_int64(stmt, 10, lab.getUpdatedAt() > 0 ? lab.getUpdatedAt() : now);

  if (sqlite3_step(stmt) != SQLITE_DONE) {
    setError("Failed to insert referral_laboratories: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  outId = static_cast<int>(sqlite3_last_insert_rowid(db_));
  return true;
}

bool Database::updateReferralLab(const core::ReferralLab &lab) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) {
    setError("Database not open");
    return false;
  }
  const char *sql =
      "UPDATE referral_laboratories SET code = ?, name = ?, contact_person = ?, phone = ?, email = ?, "
      "address = ?, accreditation_number = ?, is_active = ?, updated_at = ? WHERE id = ?;";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Failed to prepare UPDATE referral_laboratories: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto handle = makeStatement(stmt);
  const int64_t now = std::time(nullptr);
  sqlite3_bind_text(stmt, 1, lab.getCode().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 2, lab.getName().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 3, lab.getContactPerson().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 4, lab.getPhone().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 5, lab.getEmail().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 6, lab.getAddress().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 7, lab.getAccreditationNumber().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 8, lab.isActive() ? 1 : 0);
  sqlite3_bind_int64(stmt, 9, now);
  sqlite3_bind_int(stmt, 10, lab.getId());

  if (sqlite3_step(stmt) != SQLITE_DONE) {
    setError("Failed to update referral_laboratories: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  return true;
}

std::unique_ptr<core::ReferralLab> Database::getReferralLab(int id) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return nullptr;

  const char *sql =
      "SELECT id, code, name, contact_person, phone, email, address, accreditation_number, is_active, created_at, updated_at "
      "FROM referral_laboratories WHERE id = ?;";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) return nullptr;
  auto handle = makeStatement(stmt);
  sqlite3_bind_int(stmt, 1, id);

  if (sqlite3_step(stmt) == SQLITE_ROW) {
    auto lab = std::make_unique<core::ReferralLab>();
    lab->setId(sqlite3_column_int(stmt, 0));
    const char *code = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 1));
    const char *name = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 2));
    const char *cp = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 3));
    const char *ph = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 4));
    const char *em = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 5));
    const char *addr = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 6));
    const char *acc = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 7));
    if (code) lab->setCode(code);
    if (name) lab->setName(name);
    if (cp) lab->setContactPerson(cp);
    if (ph) lab->setPhone(ph);
    if (em) lab->setEmail(em);
    if (addr) lab->setAddress(addr);
    if (acc) lab->setAccreditationNumber(acc);
    lab->setIsActive(sqlite3_column_int(stmt, 8) != 0);
    lab->setCreatedAt(sqlite3_column_int64(stmt, 9));
    lab->setUpdatedAt(sqlite3_column_int64(stmt, 10));
    return lab;
  }
  return nullptr;
}

std::vector<core::ReferralLab> Database::getReferralLabs(bool onlyActive) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  std::vector<core::ReferralLab> results;
  if (!isOpen_) return results;

  std::string sql = "SELECT id, code, name, contact_person, phone, email, address, accreditation_number, is_active, created_at, updated_at FROM referral_laboratories ";
  if (onlyActive) {
    sql += "WHERE is_active = 1 ";
  }
  sql += "ORDER BY name ASC;";

  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql.c_str(), -1, &stmt, nullptr) != SQLITE_OK) return results;
  auto handle = makeStatement(stmt);

  while (sqlite3_step(stmt) == SQLITE_ROW) {
    core::ReferralLab lab;
    lab.setId(sqlite3_column_int(stmt, 0));
    const char *code = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 1));
    const char *name = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 2));
    const char *cp = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 3));
    const char *ph = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 4));
    const char *em = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 5));
    const char *addr = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 6));
    const char *acc = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 7));
    if (code) lab.setCode(code);
    if (name) lab.setName(name);
    if (cp) lab.setContactPerson(cp);
    if (ph) lab.setPhone(ph);
    if (em) lab.setEmail(em);
    if (addr) lab.setAddress(addr);
    if (acc) lab.setAccreditationNumber(acc);
    lab.setIsActive(sqlite3_column_int(stmt, 8) != 0);
    lab.setCreatedAt(sqlite3_column_int64(stmt, 9));
    lab.setUpdatedAt(sqlite3_column_int64(stmt, 10));
    results.push_back(lab);
  }
  return results;
}

bool Database::deleteReferralLab(int id) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return false;
  const char *sql = "DELETE FROM referral_laboratories WHERE id = ?;";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) return false;
  auto handle = makeStatement(stmt);
  sqlite3_bind_int(stmt, 1, id);
  return sqlite3_step(stmt) == SQLITE_DONE;
}

// -----------------------------------------------------------------------
// Lab-to-Lab: Sample Referrals (Send-outs) Implementation
// -----------------------------------------------------------------------

bool Database::addSampleReferral(const core::SampleReferral &referral, int &outId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) {
    setError("Database not open");
    return false;
  }
  const char *sql =
      "INSERT INTO sample_referrals (sample_id, referral_lab_id, test_names, status, transport_condition, "
      "courier_name, tracking_number, dispatched_at, expected_results_at, results_received_at, "
      "external_reference_id, results_data, clinical_notes, created_by, created_at, updated_at) "
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Failed to prepare INSERT sample_referrals: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto handle = makeStatement(stmt);
  const int64_t now = std::time(nullptr);
  sqlite3_bind_text(stmt, 1, referral.getSampleId().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 2, referral.getReferralLabId());
  sqlite3_bind_text(stmt, 3, referral.getTestNames().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 4, referral.getStatus().empty() ? "PENDING_DISPATCH" : referral.getStatus().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 5, referral.getTransportCondition().empty() ? "Ambient" : referral.getTransportCondition().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 6, referral.getCourierName().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 7, referral.getTrackingNumber().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt, 8, referral.getDispatchedAt());
  sqlite3_bind_int64(stmt, 9, referral.getExpectedResultsAt());
  sqlite3_bind_int64(stmt, 10, referral.getResultsReceivedAt());
  sqlite3_bind_text(stmt, 11, referral.getExternalReferenceId().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 12, referral.getResultsData().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 13, referral.getClinicalNotes().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 14, referral.getCreatedBy().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt, 15, referral.getCreatedAt() > 0 ? referral.getCreatedAt() : now);
  sqlite3_bind_int64(stmt, 16, referral.getUpdatedAt() > 0 ? referral.getUpdatedAt() : now);

  if (sqlite3_step(stmt) != SQLITE_DONE) {
    setError("Failed to insert sample_referrals: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  outId = static_cast<int>(sqlite3_last_insert_rowid(db_));
  return true;
}

bool Database::updateSampleReferral(const core::SampleReferral &referral) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) {
    setError("Database not open");
    return false;
  }
  const char *sql =
      "UPDATE sample_referrals SET sample_id = ?, referral_lab_id = ?, test_names = ?, status = ?, "
      "transport_condition = ?, courier_name = ?, tracking_number = ?, dispatched_at = ?, "
      "expected_results_at = ?, results_received_at = ?, external_reference_id = ?, "
      "results_data = ?, clinical_notes = ?, updated_at = ? WHERE id = ?;";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Failed to prepare UPDATE sample_referrals: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto handle = makeStatement(stmt);
  const int64_t now = std::time(nullptr);
  sqlite3_bind_text(stmt, 1, referral.getSampleId().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 2, referral.getReferralLabId());
  sqlite3_bind_text(stmt, 3, referral.getTestNames().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 4, referral.getStatus().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 5, referral.getTransportCondition().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 6, referral.getCourierName().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 7, referral.getTrackingNumber().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt, 8, referral.getDispatchedAt());
  sqlite3_bind_int64(stmt, 9, referral.getExpectedResultsAt());
  sqlite3_bind_int64(stmt, 10, referral.getResultsReceivedAt());
  sqlite3_bind_text(stmt, 11, referral.getExternalReferenceId().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 12, referral.getResultsData().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 13, referral.getClinicalNotes().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt, 14, now);
  sqlite3_bind_int(stmt, 15, referral.getId());

  if (sqlite3_step(stmt) != SQLITE_DONE) {
    setError("Failed to update sample_referrals: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  return true;
}

bool Database::updateSampleReferralStatus(int id, const std::string &status, const std::string &resultsData, const std::string &externalRefId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return false;

  const int64_t now = std::time(nullptr);
  std::string sql = "UPDATE sample_referrals SET status = ?, updated_at = ?";
  if (status == "DISPATCHED") {
    sql += ", dispatched_at = CASE WHEN dispatched_at IS NULL OR dispatched_at = 0 THEN " + std::to_string(now) + " ELSE dispatched_at END";
  }
  if (status == "RESULTS_RECEIVED" || status == "VERIFIED") {
    sql += ", results_received_at = CASE WHEN results_received_at IS NULL OR results_received_at = 0 THEN " + std::to_string(now) + " ELSE results_received_at END";
  }
  if (!resultsData.empty()) {
    sql += ", results_data = ?";
  }
  if (!externalRefId.empty()) {
    sql += ", external_reference_id = ?";
  }
  sql += " WHERE id = ?;";

  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql.c_str(), -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Failed to prepare status update for sample_referrals: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto handle = makeStatement(stmt);
  int bindIdx = 1;
  sqlite3_bind_text(stmt, bindIdx++, status.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt, bindIdx++, now);
  if (!resultsData.empty()) {
    sqlite3_bind_text(stmt, bindIdx++, resultsData.c_str(), -1, SQLITE_TRANSIENT);
  }
  if (!externalRefId.empty()) {
    sqlite3_bind_text(stmt, bindIdx++, externalRefId.c_str(), -1, SQLITE_TRANSIENT);
  }
  sqlite3_bind_int(stmt, bindIdx++, id);

  return sqlite3_step(stmt) == SQLITE_DONE;
}

std::unique_ptr<core::SampleReferral> Database::getSampleReferral(int id) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return nullptr;

  const char *sql =
      "SELECT sr.id, sr.sample_id, sr.referral_lab_id, sr.test_names, sr.status, "
      "sr.transport_condition, sr.courier_name, sr.tracking_number, sr.dispatched_at, "
      "sr.expected_results_at, sr.results_received_at, sr.external_reference_id, "
      "sr.results_data, sr.clinical_notes, sr.created_by, sr.created_at, sr.updated_at, "
      "rl.name AS referral_lab_name, rl.accreditation_number AS referral_lab_accreditation, "
      "s.patient_id, COALESCE(NULLIF(p.name_en, ''), s.patient_name, '') AS patient_name "
      "FROM sample_referrals sr "
      "LEFT JOIN referral_laboratories rl ON sr.referral_lab_id = rl.id "
      "LEFT JOIN samples s ON sr.sample_id = s.sample_id "
      "LEFT JOIN patients p ON s.patient_id = p.patient_id "
      "WHERE sr.id = ?;";

  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) return nullptr;
  auto handle = makeStatement(stmt);
  sqlite3_bind_int(stmt, 1, id);

  if (sqlite3_step(stmt) == SQLITE_ROW) {
    auto ref = std::make_unique<core::SampleReferral>();
    ref->setId(sqlite3_column_int(stmt, 0));
    const char *sid = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 1));
    if (sid) ref->setSampleId(sid);
    ref->setReferralLabId(sqlite3_column_int(stmt, 2));
    const char *tn = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 3));
    if (tn) ref->setTestNames(tn);
    const char *st = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 4));
    if (st) ref->setStatus(st);
    const char *tc = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 5));
    if (tc) ref->setTransportCondition(tc);
    const char *cn = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 6));
    if (cn) ref->setCourierName(cn);
    const char *trn = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 7));
    if (trn) ref->setTrackingNumber(trn);
    ref->setDispatchedAt(sqlite3_column_int64(stmt, 8));
    ref->setExpectedResultsAt(sqlite3_column_int64(stmt, 9));
    ref->setResultsReceivedAt(sqlite3_column_int64(stmt, 10));
    const char *erid = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 11));
    if (erid) ref->setExternalReferenceId(erid);
    const char *rd = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 12));
    if (rd) ref->setResultsData(rd);
    const char *nt = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 13));
    if (nt) ref->setClinicalNotes(nt);
    const char *cb = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 14));
    if (cb) ref->setCreatedBy(cb);
    ref->setCreatedAt(sqlite3_column_int64(stmt, 15));
    ref->setUpdatedAt(sqlite3_column_int64(stmt, 16));
    const char *rln = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 17));
    if (rln) ref->setReferralLabName(rln);
    const char *rla = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 18));
    if (rla) ref->setReferralLabAccreditation(rla);
    const char *pid = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 19));
    if (pid) ref->setPatientId(pid);
    const char *pname = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 20));
    if (pname) ref->setPatientName(pname);
    return ref;
  }
  return nullptr;
}

std::vector<core::SampleReferral> Database::getSampleReferrals(const std::string &status, const std::string &sampleId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  std::vector<core::SampleReferral> results;
  if (!isOpen_) return results;

  std::string sql =
      "SELECT sr.id, sr.sample_id, sr.referral_lab_id, sr.test_names, sr.status, "
      "sr.transport_condition, sr.courier_name, sr.tracking_number, sr.dispatched_at, "
      "sr.expected_results_at, sr.results_received_at, sr.external_reference_id, "
      "sr.results_data, sr.clinical_notes, sr.created_by, sr.created_at, sr.updated_at, "
      "rl.name AS referral_lab_name, rl.accreditation_number AS referral_lab_accreditation, "
      "s.patient_id, COALESCE(NULLIF(p.name_en, ''), s.patient_name, '') AS patient_name "
      "FROM sample_referrals sr "
      "LEFT JOIN referral_laboratories rl ON sr.referral_lab_id = rl.id "
      "LEFT JOIN samples s ON sr.sample_id = s.sample_id "
      "LEFT JOIN patients p ON s.patient_id = p.patient_id ";

  std::vector<std::string> clauses;
  if (!status.empty()) {
    clauses.push_back("sr.status = ?");
  }
  if (!sampleId.empty()) {
    clauses.push_back("sr.sample_id = ?");
  }
  if (!clauses.empty()) {
    sql += "WHERE ";
    for (size_t i = 0; i < clauses.size(); ++i) {
      if (i > 0) sql += " AND ";
      sql += clauses[i];
    }
  }
  sql += " ORDER BY sr.id DESC;";

  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql.c_str(), -1, &stmt, nullptr) != SQLITE_OK) return results;
  auto handle = makeStatement(stmt);

  int bindIdx = 1;
  if (!status.empty()) {
    sqlite3_bind_text(stmt, bindIdx++, status.c_str(), -1, SQLITE_TRANSIENT);
  }
  if (!sampleId.empty()) {
    sqlite3_bind_text(stmt, bindIdx++, sampleId.c_str(), -1, SQLITE_TRANSIENT);
  }

  while (sqlite3_step(stmt) == SQLITE_ROW) {
    core::SampleReferral ref;
    ref.setId(sqlite3_column_int(stmt, 0));
    const char *sid = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 1));
    if (sid) ref.setSampleId(sid);
    ref.setReferralLabId(sqlite3_column_int(stmt, 2));
    const char *tn = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 3));
    if (tn) ref.setTestNames(tn);
    const char *st = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 4));
    if (st) ref.setStatus(st);
    const char *tc = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 5));
    if (tc) ref.setTransportCondition(tc);
    const char *cn = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 6));
    if (cn) ref.setCourierName(cn);
    const char *trn = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 7));
    if (trn) ref.setTrackingNumber(trn);
    ref.setDispatchedAt(sqlite3_column_int64(stmt, 8));
    ref.setExpectedResultsAt(sqlite3_column_int64(stmt, 9));
    ref.setResultsReceivedAt(sqlite3_column_int64(stmt, 10));
    const char *erid = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 11));
    if (erid) ref.setExternalReferenceId(erid);
    const char *rd = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 12));
    if (rd) ref.setResultsData(rd);
    const char *nt = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 13));
    if (nt) ref.setClinicalNotes(nt);
    const char *cb = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 14));
    if (cb) ref.setCreatedBy(cb);
    ref.setCreatedAt(sqlite3_column_int64(stmt, 15));
    ref.setUpdatedAt(sqlite3_column_int64(stmt, 16));
    const char *rln = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 17));
    if (rln) ref.setReferralLabName(rln);
    const char *rla = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 18));
    if (rla) ref.setReferralLabAccreditation(rla);
    const char *pid = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 19));
    if (pid) ref.setPatientId(pid);
    const char *pname = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 20));
    if (pname) ref.setPatientName(pname);
    results.push_back(ref);
  }
  return results;
}

bool Database::deleteSampleReferral(int id) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return false;
  const char *sql = "DELETE FROM sample_referrals WHERE id = ?;";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) return false;
  auto handle = makeStatement(stmt);
  sqlite3_bind_int(stmt, 1, id);
  return sqlite3_step(stmt) == SQLITE_DONE;
}

// ---------------------------------------------------------------------------
// Patient Consent Management (ISO 15189)
// ---------------------------------------------------------------------------

bool Database::createPatientConsent(const core::PatientConsent &consent, int &outId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  outId = 0;
  if (!isOpen_) return false;

  const char *sql =
      "INSERT INTO patient_consents (patient_id, consent_type, status, granted_at, "
      "expires_at, revoked_at, witness_name, notes, created_by, created_at, updated_at) "
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);";

  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Failed to prepare createPatientConsent: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto handle = makeStatement(stmt);

  const int64_t now = std::time(nullptr);
  const int64_t grantedAt = consent.getGrantedAt() > 0 ? consent.getGrantedAt() : now;

  sqlite3_bind_text(stmt, 1, consent.getPatientId().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 2, consent.getConsentType().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 3, consent.getStatus().empty() ? "GRANTED" : consent.getStatus().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt, 4, grantedAt);
  if (consent.getExpiresAt() > 0) {
    sqlite3_bind_int64(stmt, 5, consent.getExpiresAt());
  } else {
    sqlite3_bind_null(stmt, 5);
  }
  if (consent.getRevokedAt() > 0) {
    sqlite3_bind_int64(stmt, 6, consent.getRevokedAt());
  } else {
    sqlite3_bind_null(stmt, 6);
  }
  sqlite3_bind_text(stmt, 7, consent.getWitnessName().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 8, consent.getNotes().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 9, consent.getCreatedBy().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt, 10, now);
  sqlite3_bind_int64(stmt, 11, now);

  if (sqlite3_step(stmt) != SQLITE_DONE) {
    setError("Failed to execute createPatientConsent: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }

  outId = static_cast<int>(sqlite3_last_insert_rowid(db_));
  return true;
}

bool Database::updatePatientConsent(const core::PatientConsent &consent) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return false;

  const char *sql =
      "UPDATE patient_consents SET consent_type = ?, status = ?, granted_at = ?, "
      "expires_at = ?, revoked_at = ?, witness_name = ?, notes = ?, updated_at = ? "
      "WHERE id = ?;";

  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) return false;
  auto handle = makeStatement(stmt);

  const int64_t now = std::time(nullptr);
  sqlite3_bind_text(stmt, 1, consent.getConsentType().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 2, consent.getStatus().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt, 3, consent.getGrantedAt());
  if (consent.getExpiresAt() > 0) sqlite3_bind_int64(stmt, 4, consent.getExpiresAt());
  else sqlite3_bind_null(stmt, 4);
  if (consent.getRevokedAt() > 0) sqlite3_bind_int64(stmt, 5, consent.getRevokedAt());
  else sqlite3_bind_null(stmt, 5);
  sqlite3_bind_text(stmt, 6, consent.getWitnessName().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 7, consent.getNotes().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt, 8, now);
  sqlite3_bind_int(stmt, 9, consent.getId());

  return sqlite3_step(stmt) == SQLITE_DONE;
}

bool Database::updatePatientConsentStatus(int id, const std::string &status, const std::string &notes) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return false;

  const int64_t now = std::time(nullptr);
  std::string sql;
  if (status == "REVOKED") {
    sql = "UPDATE patient_consents SET status = ?, revoked_at = ?, "
          "notes = CASE WHEN ? != '' THEN ? ELSE notes END, updated_at = ? WHERE id = ?;";
  } else {
    sql = "UPDATE patient_consents SET status = ?, "
          "notes = CASE WHEN ? != '' THEN ? ELSE notes END, updated_at = ? WHERE id = ?;";
  }

  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql.c_str(), -1, &stmt, nullptr) != SQLITE_OK) return false;
  auto handle = makeStatement(stmt);

  int bindIdx = 1;
  sqlite3_bind_text(stmt, bindIdx++, status.c_str(), -1, SQLITE_TRANSIENT);
  if (status == "REVOKED") {
    sqlite3_bind_int64(stmt, bindIdx++, now);
  }
  sqlite3_bind_text(stmt, bindIdx++, notes.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, bindIdx++, notes.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt, bindIdx++, now);
  sqlite3_bind_int(stmt, bindIdx++, id);

  return sqlite3_step(stmt) == SQLITE_DONE;
}

std::unique_ptr<core::PatientConsent> Database::getPatientConsent(int id) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return nullptr;

  const char *sql =
      "SELECT pc.id, pc.patient_id, pc.consent_type, pc.status, pc.granted_at, "
      "pc.expires_at, pc.revoked_at, pc.witness_name, pc.notes, pc.created_by, "
      "pc.created_at, pc.updated_at, COALESCE(NULLIF(p.name_en, ''), p.name_ar, '') AS patient_name "
      "FROM patient_consents pc "
      "LEFT JOIN patients p ON pc.patient_id = p.patient_id "
      "WHERE pc.id = ?;";

  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) return nullptr;
  auto handle = makeStatement(stmt);
  sqlite3_bind_int(stmt, 1, id);

  if (sqlite3_step(stmt) == SQLITE_ROW) {
    auto consent = std::make_unique<core::PatientConsent>();
    consent->setId(sqlite3_column_int(stmt, 0));
    const char *pid = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 1));
    if (pid) consent->setPatientId(pid);
    const char *ct = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 2));
    if (ct) consent->setConsentType(ct);
    const char *st = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 3));
    if (st) consent->setStatus(st);
    consent->setGrantedAt(sqlite3_column_int64(stmt, 4));
    consent->setExpiresAt(sqlite3_column_int64(stmt, 5));
    consent->setRevokedAt(sqlite3_column_int64(stmt, 6));
    const char *wn = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 7));
    if (wn) consent->setWitnessName(wn);
    const char *nt = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 8));
    if (nt) consent->setNotes(nt);
    const char *cb = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 9));
    if (cb) consent->setCreatedBy(cb);
    consent->setCreatedAt(sqlite3_column_int64(stmt, 10));
    consent->setUpdatedAt(sqlite3_column_int64(stmt, 11));
    const char *pname = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 12));
    if (pname) consent->setPatientName(pname);
    return consent;
  }
  return nullptr;
}

std::vector<core::PatientConsent> Database::getPatientConsents(const std::string &patientId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  std::vector<core::PatientConsent> results;
  if (!isOpen_) return results;

  const char *sql =
      "SELECT pc.id, pc.patient_id, pc.consent_type, pc.status, pc.granted_at, "
      "pc.expires_at, pc.revoked_at, pc.witness_name, pc.notes, pc.created_by, "
      "pc.created_at, pc.updated_at, COALESCE(NULLIF(p.name_en, ''), p.name_ar, '') AS patient_name "
      "FROM patient_consents pc "
      "LEFT JOIN patients p ON pc.patient_id = p.patient_id "
      "WHERE pc.patient_id = ? "
      "ORDER BY pc.id DESC;";

  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) return results;
  auto handle = makeStatement(stmt);
  sqlite3_bind_text(stmt, 1, patientId.c_str(), -1, SQLITE_TRANSIENT);

  while (sqlite3_step(stmt) == SQLITE_ROW) {
    core::PatientConsent consent;
    consent.setId(sqlite3_column_int(stmt, 0));
    const char *pid = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 1));
    if (pid) consent.setPatientId(pid);
    const char *ct = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 2));
    if (ct) consent.setConsentType(ct);
    const char *st = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 3));
    if (st) consent.setStatus(st);
    consent.setGrantedAt(sqlite3_column_int64(stmt, 4));
    consent.setExpiresAt(sqlite3_column_int64(stmt, 5));
    consent.setRevokedAt(sqlite3_column_int64(stmt, 6));
    const char *wn = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 7));
    if (wn) consent.setWitnessName(wn);
    const char *nt = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 8));
    if (nt) consent.setNotes(nt);
    const char *cb = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 9));
    if (cb) consent.setCreatedBy(cb);
    consent.setCreatedAt(sqlite3_column_int64(stmt, 10));
    consent.setUpdatedAt(sqlite3_column_int64(stmt, 11));
    const char *pname = reinterpret_cast<const char *>(sqlite3_column_text(stmt, 12));
    if (pname) consent.setPatientName(pname);
    results.push_back(consent);
  }
  return results;
}

bool Database::deletePatientConsent(int id) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return false;
  const char *sql = "DELETE FROM patient_consents WHERE id = ?;";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) return false;
  auto handle = makeStatement(stmt);
  sqlite3_bind_int(stmt, 1, id);
  return sqlite3_step(stmt) == SQLITE_DONE;
}

// ---------------------------------------------------------------------------
// Clinical Interpretations & Diagnostic Comments (ISO 15189:2022)
// ---------------------------------------------------------------------------

static core::InterpretationTemplate templateFromRow(sqlite3_stmt *stmt) {
  core::InterpretationTemplate tpl;
  tpl.setId(sqlite3_column_int(stmt, 0));
  tpl.setCode(columnText(stmt, 1));
  tpl.setDiscipline(columnText(stmt, 2));
  tpl.setTitleEn(columnText(stmt, 3));
  tpl.setTitleAr(columnText(stmt, 4));
  tpl.setTemplateEn(columnText(stmt, 5));
  tpl.setTemplateAr(columnText(stmt, 6));
  tpl.setRecommendationsEn(columnText(stmt, 7));
  tpl.setRecommendationsAr(columnText(stmt, 8));
  tpl.setClinicalReference(columnText(stmt, 9));
  tpl.setReviewedByClinician(columnText(stmt, 10));
  tpl.setVersion(sqlite3_column_int(stmt, 11));
  tpl.setAdvisoryDisclaimerEn(columnText(stmt, 12));
  tpl.setAdvisoryDisclaimerAr(columnText(stmt, 13));
  tpl.setApplicableTests(columnText(stmt, 14));
  tpl.setStatus(core::InterpretationTemplate::stringToStatus(columnText(stmt, 15)));
  tpl.setIsActive(sqlite3_column_int(stmt, 16) != 0);
  tpl.setCreatedAt(sqlite3_column_int64(stmt, 17));
  tpl.setUpdatedAt(sqlite3_column_int64(stmt, 18));
  return tpl;
}

bool Database::createClinicalInterpretation(
    const core::ClinicalInterpretation &interp,
    const core::ClinicalInterpretationVersion &initialDraft,
    int &outId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  outId = 0;

  if (!isOpen_) {
    setError("Database is not open");
    return false;
  }

  if (interp.getOrderId() <= 0) {
    setError("Invalid order ID for clinical interpretation");
    return false;
  }
  if (interp.getInterpretationId().empty()) {
    setError("Interpretation ID cannot be empty");
    return false;
  }
  if (initialDraft.getAuthorUsername().empty()) {
    setError("Author username is required for clinical interpretation draft");
    return false;
  }

  char *errMsg = nullptr;
  if (sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr, &errMsg) != SQLITE_OK) {
    setError("Failed to begin transaction: " + std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  // Verify order exists
  {
    const char *checkOrderSql = "SELECT id FROM orders WHERE id = ?;";
    sqlite3_stmt *rawOrder = nullptr;
    if (sqlite3_prepare_v2(db_, checkOrderSql, -1, &rawOrder, nullptr) != SQLITE_OK) {
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      setError("Failed to prepare order check: " + std::string(sqlite3_errmsg(db_)));
      return false;
    }
    auto orderStmt = makeStatement(rawOrder);
    sqlite3_bind_int(orderStmt.get(), 1, interp.getOrderId());
    if (sqlite3_step(orderStmt.get()) != SQLITE_ROW) {
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      setError("Referenced order ID " + std::to_string(interp.getOrderId()) + " does not exist");
      return false;
    }
  }

  // Check if clinical interpretation already exists for this order
  {
    const char *checkInterpSql = "SELECT id FROM clinical_interpretations WHERE order_id = ?;";
    sqlite3_stmt *rawInterp = nullptr;
    if (sqlite3_prepare_v2(db_, checkInterpSql, -1, &rawInterp, nullptr) != SQLITE_OK) {
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      setError("Failed to check existing interpretation: " + std::string(sqlite3_errmsg(db_)));
      return false;
    }
    auto interpStmt = makeStatement(rawInterp);
    sqlite3_bind_int(interpStmt.get(), 1, interp.getOrderId());
    if (sqlite3_step(interpStmt.get()) == SQLITE_ROW) {
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      setError("Clinical interpretation already exists for order " + std::to_string(interp.getOrderId()));
      return false;
    }
  }

  const std::time_t now = std::time(nullptr);
  const std::time_t createdAt = interp.getCreatedAt() > 0 ? interp.getCreatedAt() : now;

  // Insert parent clinical_interpretations
  const char *insertParentSql = R"(
      INSERT INTO clinical_interpretations
          (interpretation_id, order_id, current_version, status, created_by, created_at, updated_at)
      VALUES (?, ?, 1, 'DRAFT', ?, ?, ?);
  )";
  sqlite3_stmt *rawParent = nullptr;
  if (sqlite3_prepare_v2(db_, insertParentSql, -1, &rawParent, nullptr) != SQLITE_OK) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Failed to prepare parent interpretation insert: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto parentStmt = makeStatement(rawParent);
  sqlite3_bind_text(parentStmt.get(), 1, interp.getInterpretationId().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(parentStmt.get(), 2, interp.getOrderId());
  sqlite3_bind_text(parentStmt.get(), 3, interp.getCreatedBy().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(parentStmt.get(), 4, static_cast<sqlite3_int64>(createdAt));
  sqlite3_bind_int64(parentStmt.get(), 5, static_cast<sqlite3_int64>(createdAt));

  if (sqlite3_step(parentStmt.get()) != SQLITE_DONE) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Failed to insert clinical interpretation: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  outId = static_cast<int>(sqlite3_last_insert_rowid(db_));

  // Insert version 1 draft snapshot
  const char *insertVersionSql = R"(
      INSERT INTO clinical_interpretation_versions
          (interpretation_id, version_number, status, category,
           summary_text_en, summary_text_ar, recommendations_en, recommendations_ar,
           author_username, author_name, signed_by_username, signed_by_name,
           signed_by_title, signed_at, amendment_reason, source_template_code,
           source_template_version, created_at)
      VALUES (?, 1, 'DRAFT', ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, NULL, ?, ?, ?);
  )";
  sqlite3_stmt *rawVer = nullptr;
  if (sqlite3_prepare_v2(db_, insertVersionSql, -1, &rawVer, nullptr) != SQLITE_OK) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Failed to prepare version insert: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto verStmt = makeStatement(rawVer);
  sqlite3_bind_text(verStmt.get(), 1, interp.getInterpretationId().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 2, initialDraft.getCategoryString().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 3, initialDraft.getSummaryTextEn().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 4, initialDraft.getSummaryTextAr().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 5, initialDraft.getRecommendationsEn().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 6, initialDraft.getRecommendationsAr().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 7, initialDraft.getAuthorUsername().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 8, initialDraft.getAuthorName().c_str(), -1, SQLITE_TRANSIENT);
  if (!initialDraft.getSourceTemplateCode().empty()) {
    sqlite3_bind_text(verStmt.get(), 9, initialDraft.getSourceTemplateCode().c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(verStmt.get(), 10, initialDraft.getSourceTemplateVersion() > 0 ? initialDraft.getSourceTemplateVersion() : 1);
  } else {
    sqlite3_bind_null(verStmt.get(), 9);
    sqlite3_bind_null(verStmt.get(), 10);
  }
  sqlite3_bind_int64(verStmt.get(), 11, static_cast<sqlite3_int64>(createdAt));

  if (sqlite3_step(verStmt.get()) != SQLITE_DONE) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Failed to insert initial clinical interpretation version: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }

  // Audit entry within transaction
  core::AuditEntry audit(
      core::AuditEntry::ActionType::CREATE,
      core::AuditEntry::EntityType::CLINICAL_INTERPRETATION,
      interp.getInterpretationId(),
      initialDraft.getAuthorUsername(),
      "Created clinical interpretation draft v1 for order " + std::to_string(interp.getOrderId()));
  if (!logAudit(audit)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  if (sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, nullptr) != SQLITE_OK) {
    setError("Failed to commit transaction: " + std::string(sqlite3_errmsg(db_)));
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  return true;
}

std::unique_ptr<core::ClinicalInterpretation> Database::getClinicalInterpretation(int orderId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return nullptr;

  const char *sql = R"(
      SELECT id, interpretation_id, order_id, current_version, status, created_by, created_at, updated_at
      FROM clinical_interpretations
      WHERE order_id = ?;
  )";
  sqlite3_stmt *rawStmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &rawStmt, nullptr) != SQLITE_OK) return nullptr;
  auto stmt = makeStatement(rawStmt);
  sqlite3_bind_int(stmt.get(), 1, orderId);

  if (sqlite3_step(stmt.get()) == SQLITE_ROW) {
    auto interp = std::make_unique<core::ClinicalInterpretation>();
    interp->setId(sqlite3_column_int(stmt.get(), 0));
    interp->setInterpretationId(columnText(stmt.get(), 1));
    interp->setOrderId(sqlite3_column_int(stmt.get(), 2));
    interp->setCurrentVersion(sqlite3_column_int(stmt.get(), 3));
    interp->setStatus(core::ClinicalInterpretation::stringToStatus(columnText(stmt.get(), 4)));
    interp->setCreatedBy(columnText(stmt.get(), 5));
    interp->setCreatedAt(sqlite3_column_int64(stmt.get(), 6));
    interp->setUpdatedAt(sqlite3_column_int64(stmt.get(), 7));

    // Also fetch the current version snapshot
    const char *verSql = R"(
        SELECT id, interpretation_id, version_number, status, category,
               summary_text_en, summary_text_ar, recommendations_en, recommendations_ar,
               author_username, author_name, signed_by_username, signed_by_name,
               signed_by_title, signed_at, amendment_reason, source_template_code,
               source_template_version, created_at
        FROM clinical_interpretation_versions
        WHERE interpretation_id = ? AND version_number = ?;
    )";
    sqlite3_stmt *rawVer = nullptr;
    if (sqlite3_prepare_v2(db_, verSql, -1, &rawVer, nullptr) == SQLITE_OK) {
      auto verStmt = makeStatement(rawVer);
      sqlite3_bind_text(verStmt.get(), 1, interp->getInterpretationId().c_str(), -1, SQLITE_TRANSIENT);
      sqlite3_bind_int(verStmt.get(), 2, interp->getCurrentVersion());
      if (sqlite3_step(verStmt.get()) == SQLITE_ROW) {
        core::ClinicalInterpretationVersion ver;
        ver.setId(sqlite3_column_int(verStmt.get(), 0));
        ver.setInterpretationId(columnText(verStmt.get(), 1));
        ver.setVersionNumber(sqlite3_column_int(verStmt.get(), 2));
        ver.setStatus(core::ClinicalInterpretationVersion::stringToStatus(columnText(verStmt.get(), 3)));
        ver.setCategory(core::ClinicalInterpretationVersion::stringToCategory(columnText(verStmt.get(), 4)));
        ver.setSummaryTextEn(columnText(verStmt.get(), 5));
        ver.setSummaryTextAr(columnText(verStmt.get(), 6));
        ver.setRecommendationsEn(columnText(verStmt.get(), 7));
        ver.setRecommendationsAr(columnText(verStmt.get(), 8));
        ver.setAuthorUsername(columnText(verStmt.get(), 9));
        ver.setAuthorName(columnText(verStmt.get(), 10));
        ver.setSignedByUsername(columnText(verStmt.get(), 11));
        ver.setSignedByName(columnText(verStmt.get(), 12));
        ver.setSignedByTitle(columnText(verStmt.get(), 13));
        ver.setSignedAt(sqlite3_column_type(verStmt.get(), 14) != SQLITE_NULL ? sqlite3_column_int64(verStmt.get(), 14) : 0);
        ver.setAmendmentReason(columnText(verStmt.get(), 15));
        ver.setSourceTemplateCode(columnText(verStmt.get(), 16));
        ver.setSourceTemplateVersion(sqlite3_column_int(verStmt.get(), 17));
        ver.setCreatedAt(sqlite3_column_int64(verStmt.get(), 18));
        interp->setLatestVersion(ver);
      }
    }
    return interp;
  }
  return nullptr;
}

std::unique_ptr<core::ClinicalInterpretation> Database::getClinicalInterpretationById(const std::string &interpretationId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return nullptr;

  const char *sql = R"(
      SELECT id, interpretation_id, order_id, current_version, status, created_by, created_at, updated_at
      FROM clinical_interpretations
      WHERE interpretation_id = ?;
  )";
  sqlite3_stmt *rawStmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &rawStmt, nullptr) != SQLITE_OK) return nullptr;
  auto stmt = makeStatement(rawStmt);
  sqlite3_bind_text(stmt.get(), 1, interpretationId.c_str(), -1, SQLITE_TRANSIENT);

  if (sqlite3_step(stmt.get()) == SQLITE_ROW) {
    auto interp = std::make_unique<core::ClinicalInterpretation>();
    interp->setId(sqlite3_column_int(stmt.get(), 0));
    interp->setInterpretationId(columnText(stmt.get(), 1));
    interp->setOrderId(sqlite3_column_int(stmt.get(), 2));
    interp->setCurrentVersion(sqlite3_column_int(stmt.get(), 3));
    interp->setStatus(core::ClinicalInterpretation::stringToStatus(columnText(stmt.get(), 4)));
    interp->setCreatedBy(columnText(stmt.get(), 5));
    interp->setCreatedAt(sqlite3_column_int64(stmt.get(), 6));
    interp->setUpdatedAt(sqlite3_column_int64(stmt.get(), 7));

    // Also fetch the current version snapshot
    const char *verSql = R"(
        SELECT id, interpretation_id, version_number, status, category,
               summary_text_en, summary_text_ar, recommendations_en, recommendations_ar,
               author_username, author_name, signed_by_username, signed_by_name,
               signed_by_title, signed_at, amendment_reason, source_template_code,
               source_template_version, created_at
        FROM clinical_interpretation_versions
        WHERE interpretation_id = ? AND version_number = ?;
    )";
    sqlite3_stmt *rawVer = nullptr;
    if (sqlite3_prepare_v2(db_, verSql, -1, &rawVer, nullptr) == SQLITE_OK) {
      auto verStmt = makeStatement(rawVer);
      sqlite3_bind_text(verStmt.get(), 1, interp->getInterpretationId().c_str(), -1, SQLITE_TRANSIENT);
      sqlite3_bind_int(verStmt.get(), 2, interp->getCurrentVersion());
      if (sqlite3_step(verStmt.get()) == SQLITE_ROW) {
        core::ClinicalInterpretationVersion ver;
        ver.setId(sqlite3_column_int(verStmt.get(), 0));
        ver.setInterpretationId(columnText(verStmt.get(), 1));
        ver.setVersionNumber(sqlite3_column_int(verStmt.get(), 2));
        ver.setStatus(core::ClinicalInterpretationVersion::stringToStatus(columnText(verStmt.get(), 3)));
        ver.setCategory(core::ClinicalInterpretationVersion::stringToCategory(columnText(verStmt.get(), 4)));
        ver.setSummaryTextEn(columnText(verStmt.get(), 5));
        ver.setSummaryTextAr(columnText(verStmt.get(), 6));
        ver.setRecommendationsEn(columnText(verStmt.get(), 7));
        ver.setRecommendationsAr(columnText(verStmt.get(), 8));
        ver.setAuthorUsername(columnText(verStmt.get(), 9));
        ver.setAuthorName(columnText(verStmt.get(), 10));
        ver.setSignedByUsername(columnText(verStmt.get(), 11));
        ver.setSignedByName(columnText(verStmt.get(), 12));
        ver.setSignedByTitle(columnText(verStmt.get(), 13));
        ver.setSignedAt(sqlite3_column_type(verStmt.get(), 14) != SQLITE_NULL ? sqlite3_column_int64(verStmt.get(), 14) : 0);
        ver.setAmendmentReason(columnText(verStmt.get(), 15));
        ver.setSourceTemplateCode(columnText(verStmt.get(), 16));
        ver.setSourceTemplateVersion(sqlite3_column_int(verStmt.get(), 17));
        ver.setCreatedAt(sqlite3_column_int64(verStmt.get(), 18));
        interp->setLatestVersion(ver);
      }
    }
    return interp;
  }
  return nullptr;
}

std::vector<core::ClinicalInterpretationVersion> Database::getClinicalInterpretationVersions(const std::string &interpretationId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  std::vector<core::ClinicalInterpretationVersion> versions;
  if (!isOpen_) return versions;

  const char *verSql = R"(
      SELECT id, interpretation_id, version_number, status, category,
             summary_text_en, summary_text_ar, recommendations_en, recommendations_ar,
             author_username, author_name, signed_by_username, signed_by_name,
             signed_by_title, signed_at, amendment_reason, source_template_code,
             source_template_version, created_at
      FROM clinical_interpretation_versions
      WHERE interpretation_id = ?
      ORDER BY version_number ASC;
  )";
  sqlite3_stmt *rawVer = nullptr;
  if (sqlite3_prepare_v2(db_, verSql, -1, &rawVer, nullptr) != SQLITE_OK) return versions;
  auto verStmt = makeStatement(rawVer);
  sqlite3_bind_text(verStmt.get(), 1, interpretationId.c_str(), -1, SQLITE_TRANSIENT);

  while (sqlite3_step(verStmt.get()) == SQLITE_ROW) {
    core::ClinicalInterpretationVersion ver;
    ver.setId(sqlite3_column_int(verStmt.get(), 0));
    ver.setInterpretationId(columnText(verStmt.get(), 1));
    ver.setVersionNumber(sqlite3_column_int(verStmt.get(), 2));
    ver.setStatus(core::ClinicalInterpretationVersion::stringToStatus(columnText(verStmt.get(), 3)));
    ver.setCategory(core::ClinicalInterpretationVersion::stringToCategory(columnText(verStmt.get(), 4)));
    ver.setSummaryTextEn(columnText(verStmt.get(), 5));
    ver.setSummaryTextAr(columnText(verStmt.get(), 6));
    ver.setRecommendationsEn(columnText(verStmt.get(), 7));
    ver.setRecommendationsAr(columnText(verStmt.get(), 8));
    ver.setAuthorUsername(columnText(verStmt.get(), 9));
    ver.setAuthorName(columnText(verStmt.get(), 10));
    ver.setSignedByUsername(columnText(verStmt.get(), 11));
    ver.setSignedByName(columnText(verStmt.get(), 12));
    ver.setSignedByTitle(columnText(verStmt.get(), 13));
    ver.setSignedAt(sqlite3_column_type(verStmt.get(), 14) != SQLITE_NULL ? sqlite3_column_int64(verStmt.get(), 14) : 0);
    ver.setAmendmentReason(columnText(verStmt.get(), 15));
    ver.setSourceTemplateCode(columnText(verStmt.get(), 16));
    ver.setSourceTemplateVersion(sqlite3_column_int(verStmt.get(), 17));
    ver.setCreatedAt(sqlite3_column_int64(verStmt.get(), 18));
    versions.push_back(ver);
  }
  return versions;
}

bool Database::saveClinicalInterpretationDraft(
    const std::string &interpretationId,
    const core::ClinicalInterpretationVersion &draft,
    const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return false;

  if (interpretationId.empty()) {
    setError("Interpretation ID cannot be empty");
    return false;
  }
  if (draft.getAuthorUsername().empty()) {
    setError("Author username is required");
    return false;
  }

  char *errMsg = nullptr;
  if (sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr, &errMsg) != SQLITE_OK) {
    setError("Failed to begin transaction: " + std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  // Fetch parent
  int currentVersion = 0;
  std::string currentStatus;
  int orderId = 0;
  {
    const char *selSql = "SELECT current_version, status, order_id FROM clinical_interpretations WHERE interpretation_id = ?;";
    sqlite3_stmt *rawSel = nullptr;
    if (sqlite3_prepare_v2(db_, selSql, -1, &rawSel, nullptr) != SQLITE_OK) {
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      setError("Failed to prepare parent query: " + std::string(sqlite3_errmsg(db_)));
      return false;
    }
    auto selStmt = makeStatement(rawSel);
    sqlite3_bind_text(selStmt.get(), 1, interpretationId.c_str(), -1, SQLITE_TRANSIENT);
    if (sqlite3_step(selStmt.get()) != SQLITE_ROW) {
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      setError("Clinical interpretation '" + interpretationId + "' not found");
      return false;
    }
    currentVersion = sqlite3_column_int(selStmt.get(), 0);
    currentStatus = columnText(selStmt.get(), 1);
    orderId = sqlite3_column_int(selStmt.get(), 2);
  }

  if (currentStatus == "FINAL_SIGNED" || currentStatus == "AMENDED") {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Finalized clinical interpretations cannot be modified as drafts. Use the formal amendment workflow (ISO 15189:2022).");
    return false;
  }

  const int newVersion = currentVersion + 1;
  const std::time_t now = std::time(nullptr);

  // Append new snapshot to versions table (triggers prevent direct UPDATE on existing snapshots)
  const char *insertVerSql = R"(
      INSERT INTO clinical_interpretation_versions
          (interpretation_id, version_number, status, category,
           summary_text_en, summary_text_ar, recommendations_en, recommendations_ar,
           author_username, author_name, signed_by_username, signed_by_name,
           signed_by_title, signed_at, amendment_reason, source_template_code,
           source_template_version, created_at)
      VALUES (?, ?, 'DRAFT', ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, NULL, ?, ?, ?);
  )";
  sqlite3_stmt *rawVer = nullptr;
  if (sqlite3_prepare_v2(db_, insertVerSql, -1, &rawVer, nullptr) != SQLITE_OK) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Failed to prepare draft version insert: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto verStmt = makeStatement(rawVer);
  sqlite3_bind_text(verStmt.get(), 1, interpretationId.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(verStmt.get(), 2, newVersion);
  sqlite3_bind_text(verStmt.get(), 3, draft.getCategoryString().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 4, draft.getSummaryTextEn().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 5, draft.getSummaryTextAr().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 6, draft.getRecommendationsEn().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 7, draft.getRecommendationsAr().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 8, draft.getAuthorUsername().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 9, draft.getAuthorName().c_str(), -1, SQLITE_TRANSIENT);
  if (!draft.getSourceTemplateCode().empty()) {
    sqlite3_bind_text(verStmt.get(), 10, draft.getSourceTemplateCode().c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(verStmt.get(), 11, draft.getSourceTemplateVersion() > 0 ? draft.getSourceTemplateVersion() : 1);
  } else {
    sqlite3_bind_null(verStmt.get(), 10);
    sqlite3_bind_null(verStmt.get(), 11);
  }
  sqlite3_bind_int64(verStmt.get(), 12, static_cast<sqlite3_int64>(now));

  if (sqlite3_step(verStmt.get()) != SQLITE_DONE) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Failed to insert draft version snapshot: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }

  // Update parent current_version
  const char *updParentSql = R"(
      UPDATE clinical_interpretations
      SET current_version = ?, updated_at = ?
      WHERE interpretation_id = ?;
  )";
  sqlite3_stmt *rawUpd = nullptr;
  if (sqlite3_prepare_v2(db_, updParentSql, -1, &rawUpd, nullptr) != SQLITE_OK) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Failed to prepare parent update: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto updStmt = makeStatement(rawUpd);
  sqlite3_bind_int(updStmt.get(), 1, newVersion);
  sqlite3_bind_int64(updStmt.get(), 2, static_cast<sqlite3_int64>(now));
  sqlite3_bind_text(updStmt.get(), 3, interpretationId.c_str(), -1, SQLITE_TRANSIENT);

  if (sqlite3_step(updStmt.get()) != SQLITE_DONE) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Failed to update parent interpretation: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }

  core::AuditEntry audit(
      core::AuditEntry::ActionType::UPDATE,
      core::AuditEntry::EntityType::CLINICAL_INTERPRETATION,
      interpretationId,
      !actor.empty() ? actor : draft.getAuthorUsername(),
      "Saved clinical interpretation draft v" + std::to_string(newVersion) + " for order " + std::to_string(orderId));
  if (!logAudit(audit)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  if (sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, nullptr) != SQLITE_OK) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Failed to commit transaction: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  return true;
}

bool Database::signClinicalInterpretation(
    const std::string &interpretationId,
    const std::string &signerUsername,
    const std::string &signerName,
    const std::string &signerTitle,
    const std::string &actor) {
  (void)actor;
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return false;

  if (interpretationId.empty() || signerUsername.empty()) {
    setError("Interpretation ID and signer username are required");
    return false;
  }

  // Clinical authority check: Must be an active user with can_sign_clinical_reports = 1
  auto signerUser = getUserByUsername(signerUsername);
  if (!signerUser) {
    setError("Signer user '" + signerUsername + "' not found");
    return false;
  }
  if (!signerUser->isActive()) {
    setError("Signer user '" + signerUsername + "' is inactive");
    return false;
  }
  if (!signerUser->canSignClinicalReports()) {
    setError("User '" + signerUsername + "' does not possess clinical report signing authority (ISO 15189:2022 clause 5.3.3 / clinical accountability)");
    return false;
  }

  const std::string effectiveTitle = !signerTitle.empty() ? signerTitle : signerUser->getClinicalTitle();
  if (effectiveTitle.find_first_not_of(" \t\r\n") == std::string::npos) {
    setError("Clinical title is mandatory for signing laboratory reports (ISO 15189:2022 clause 7.4.1.7)");
    return false;
  }

  const std::string effectiveName = !signerName.empty() ? signerName : (!signerUser->getFullName().empty() ? signerUser->getFullName() : signerUsername);

  char *errMsg = nullptr;
  if (sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr, &errMsg) != SQLITE_OK) {
    setError("Failed to begin transaction: " + std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  int currentVersion = 0;
  std::string currentStatus;
  int orderId = 0;
  {
    const char *selSql = "SELECT current_version, status, order_id FROM clinical_interpretations WHERE interpretation_id = ?;";
    sqlite3_stmt *rawSel = nullptr;
    if (sqlite3_prepare_v2(db_, selSql, -1, &rawSel, nullptr) != SQLITE_OK) {
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      setError("Failed to prepare parent query: " + std::string(sqlite3_errmsg(db_)));
      return false;
    }
    auto selStmt = makeStatement(rawSel);
    sqlite3_bind_text(selStmt.get(), 1, interpretationId.c_str(), -1, SQLITE_TRANSIENT);
    if (sqlite3_step(selStmt.get()) != SQLITE_ROW) {
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      setError("Clinical interpretation '" + interpretationId + "' not found");
      return false;
    }
    currentVersion = sqlite3_column_int(selStmt.get(), 0);
    currentStatus = columnText(selStmt.get(), 1);
    orderId = sqlite3_column_int(selStmt.get(), 2);
  }

  if (currentStatus == "FINAL_SIGNED") {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Interpretation is already signed and finalized. Use the amendment workflow for post-finalization modifications.");
    return false;
  }
  if (currentStatus == "AMENDED") {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Interpretation is amended and sealed. Use a new amendment for further modifications.");
    return false;
  }

  // Fetch current draft snapshot to sign
  core::ClinicalInterpretationVersion currentDraft;
  {
    const char *verSql = R"(
        SELECT category, summary_text_en, summary_text_ar, recommendations_en, recommendations_ar,
               author_username, author_name, source_template_code, source_template_version
        FROM clinical_interpretation_versions
        WHERE interpretation_id = ? AND version_number = ?;
    )";
    sqlite3_stmt *rawVer = nullptr;
    if (sqlite3_prepare_v2(db_, verSql, -1, &rawVer, nullptr) != SQLITE_OK) {
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      setError("Failed to prepare draft query: " + std::string(sqlite3_errmsg(db_)));
      return false;
    }
    auto verStmt = makeStatement(rawVer);
    sqlite3_bind_text(verStmt.get(), 1, interpretationId.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(verStmt.get(), 2, currentVersion);
    if (sqlite3_step(verStmt.get()) != SQLITE_ROW) {
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      setError("Draft snapshot v" + std::to_string(currentVersion) + " not found");
      return false;
    }
    currentDraft.setCategory(core::ClinicalInterpretationVersion::stringToCategory(columnText(verStmt.get(), 0)));
    currentDraft.setSummaryTextEn(columnText(verStmt.get(), 1));
    currentDraft.setSummaryTextAr(columnText(verStmt.get(), 2));
    currentDraft.setRecommendationsEn(columnText(verStmt.get(), 3));
    currentDraft.setRecommendationsAr(columnText(verStmt.get(), 4));
    currentDraft.setAuthorUsername(columnText(verStmt.get(), 5));
    currentDraft.setAuthorName(columnText(verStmt.get(), 6));
    currentDraft.setSourceTemplateCode(columnText(verStmt.get(), 7));
    currentDraft.setSourceTemplateVersion(sqlite3_column_int(verStmt.get(), 8));
  }

  // Clinical check: At least one summary text (EN or AR) must not be empty
  if (currentDraft.getSummaryTextEn().empty() && currentDraft.getSummaryTextAr().empty()) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Cannot clinically sign an interpretation without summary text");
    return false;
  }

  const int newVersion = currentVersion + 1;
  const std::time_t now = std::time(nullptr);

  // Insert immutable FINAL_SIGNED snapshot
  const char *insertVerSql = R"(
      INSERT INTO clinical_interpretation_versions
          (interpretation_id, version_number, status, category,
           summary_text_en, summary_text_ar, recommendations_en, recommendations_ar,
           author_username, author_name, signed_by_username, signed_by_name,
           signed_by_title, signed_at, amendment_reason, source_template_code,
           source_template_version, created_at)
      VALUES (?, ?, 'FINAL_SIGNED', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?);
  )";
  sqlite3_stmt *rawVer = nullptr;
  if (sqlite3_prepare_v2(db_, insertVerSql, -1, &rawVer, nullptr) != SQLITE_OK) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Failed to prepare signed version insert: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto verStmt = makeStatement(rawVer);
  sqlite3_bind_text(verStmt.get(), 1, interpretationId.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(verStmt.get(), 2, newVersion);
  sqlite3_bind_text(verStmt.get(), 3, currentDraft.getCategoryString().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 4, currentDraft.getSummaryTextEn().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 5, currentDraft.getSummaryTextAr().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 6, currentDraft.getRecommendationsEn().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 7, currentDraft.getRecommendationsAr().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 8, currentDraft.getAuthorUsername().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 9, currentDraft.getAuthorName().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 10, signerUsername.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 11, effectiveName.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 12, effectiveTitle.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(verStmt.get(), 13, static_cast<sqlite3_int64>(now));
  if (!currentDraft.getSourceTemplateCode().empty()) {
    sqlite3_bind_text(verStmt.get(), 14, currentDraft.getSourceTemplateCode().c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(verStmt.get(), 15, currentDraft.getSourceTemplateVersion() > 0 ? currentDraft.getSourceTemplateVersion() : 1);
  } else {
    sqlite3_bind_null(verStmt.get(), 14);
    sqlite3_bind_null(verStmt.get(), 15);
  }
  sqlite3_bind_int64(verStmt.get(), 16, static_cast<sqlite3_int64>(now));

  if (sqlite3_step(verStmt.get()) != SQLITE_DONE) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Failed to insert signed snapshot: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }

  // Update parent status & current_version
  const char *updParentSql = R"(
      UPDATE clinical_interpretations
      SET current_version = ?, status = 'FINAL_SIGNED', updated_at = ?
      WHERE interpretation_id = ?;
  )";
  sqlite3_stmt *rawUpd = nullptr;
  if (sqlite3_prepare_v2(db_, updParentSql, -1, &rawUpd, nullptr) != SQLITE_OK) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Failed to prepare parent finalization update: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto updStmt = makeStatement(rawUpd);
  sqlite3_bind_int(updStmt.get(), 1, newVersion);
  sqlite3_bind_int64(updStmt.get(), 2, static_cast<sqlite3_int64>(now));
  sqlite3_bind_text(updStmt.get(), 3, interpretationId.c_str(), -1, SQLITE_TRANSIENT);

  if (sqlite3_step(updStmt.get()) != SQLITE_DONE) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Failed to finalize parent interpretation: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }

  core::AuditEntry audit(
      core::AuditEntry::ActionType::SIGN,
      core::AuditEntry::EntityType::CLINICAL_INTERPRETATION,
      interpretationId,
      signerUsername,
      "Clinically signed and finalized report v" + std::to_string(newVersion) + " by " + effectiveTitle + " " + effectiveName + " (Order " + std::to_string(orderId) + ")");
  if (!logAudit(audit)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  if (sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, nullptr) != SQLITE_OK) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Failed to commit signature transaction: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  return true;
}

bool Database::amendClinicalInterpretation(
    const std::string &interpretationId,
    const core::ClinicalInterpretationVersion &amendedVersion,
    const std::string &amendmentReason,
    const std::string &signerUsername,
    const std::string &signerName,
    const std::string &signerTitle,
    const std::string &actor) {
  (void)actor;
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return false;

  if (interpretationId.empty() || signerUsername.empty()) {
    setError("Interpretation ID and signer username are required");
    return false;
  }

  // ISO 15189:2022 clause 7.4.1.8 - Amendment reason is strictly mandatory
  if (amendmentReason.find_first_not_of(" \t\r\n") == std::string::npos) {
    setError("Amendment reason is strictly mandatory for clinical amendments (ISO 15189:2022 clause 7.4.1.8)");
    return false;
  }

  // Clinical authority check
  auto signerUser = getUserByUsername(signerUsername);
  if (!signerUser) {
    setError("Signer user '" + signerUsername + "' not found");
    return false;
  }
  if (!signerUser->isActive()) {
    setError("Signer user is inactive");
    return false;
  }
  if (!signerUser->canSignClinicalReports()) {
    setError("User '" + signerUsername + "' does not possess clinical report signing authority (ISO 15189:2022 clause 5.3.3)");
    return false;
  }

  const std::string effectiveTitle = !signerTitle.empty() ? signerTitle : signerUser->getClinicalTitle();
  if (effectiveTitle.find_first_not_of(" \t\r\n") == std::string::npos) {
    setError("Clinical title is mandatory for signing laboratory report amendments");
    return false;
  }

  const std::string effectiveName = !signerName.empty() ? signerName : (!signerUser->getFullName().empty() ? signerUser->getFullName() : signerUsername);

  char *errMsg = nullptr;
  if (sqlite3_exec(db_, "BEGIN IMMEDIATE TRANSACTION;", nullptr, nullptr, &errMsg) != SQLITE_OK) {
    setError("Failed to begin transaction: " + std::string(errMsg ? errMsg : sqlite3_errmsg(db_)));
    sqlite3_free(errMsg);
    return false;
  }

  int currentVersion = 0;
  std::string currentStatus;
  int orderId = 0;
  {
    const char *selSql = "SELECT current_version, status, order_id FROM clinical_interpretations WHERE interpretation_id = ?;";
    sqlite3_stmt *rawSel = nullptr;
    if (sqlite3_prepare_v2(db_, selSql, -1, &rawSel, nullptr) != SQLITE_OK) {
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      setError("Failed to prepare parent query: " + std::string(sqlite3_errmsg(db_)));
      return false;
    }
    auto selStmt = makeStatement(rawSel);
    sqlite3_bind_text(selStmt.get(), 1, interpretationId.c_str(), -1, SQLITE_TRANSIENT);
    if (sqlite3_step(selStmt.get()) != SQLITE_ROW) {
      sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
      setError("Clinical interpretation '" + interpretationId + "' not found");
      return false;
    }
    currentVersion = sqlite3_column_int(selStmt.get(), 0);
    currentStatus = columnText(selStmt.get(), 1);
    orderId = sqlite3_column_int(selStmt.get(), 2);
  }

  if (currentStatus == "DRAFT") {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Cannot amend an unfinalized draft. Finalize the initial report before issuing an amendment.");
    return false;
  }

  const int newVersion = currentVersion + 1;
  const std::time_t now = std::time(nullptr);

  // Insert immutable AMENDED snapshot
  const char *insertVerSql = R"(
      INSERT INTO clinical_interpretation_versions
          (interpretation_id, version_number, status, category,
           summary_text_en, summary_text_ar, recommendations_en, recommendations_ar,
           author_username, author_name, signed_by_username, signed_by_name,
           signed_by_title, signed_at, amendment_reason, source_template_code,
           source_template_version, created_at)
      VALUES (?, ?, 'AMENDED', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
  )";
  sqlite3_stmt *rawVer = nullptr;
  if (sqlite3_prepare_v2(db_, insertVerSql, -1, &rawVer, nullptr) != SQLITE_OK) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Failed to prepare amended version insert: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto verStmt = makeStatement(rawVer);
  sqlite3_bind_text(verStmt.get(), 1, interpretationId.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(verStmt.get(), 2, newVersion);
  sqlite3_bind_text(verStmt.get(), 3, amendedVersion.getCategoryString().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 4, amendedVersion.getSummaryTextEn().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 5, amendedVersion.getSummaryTextAr().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 6, amendedVersion.getRecommendationsEn().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 7, amendedVersion.getRecommendationsAr().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 8, signerUsername.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 9, effectiveName.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 10, signerUsername.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 11, effectiveName.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(verStmt.get(), 12, effectiveTitle.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(verStmt.get(), 13, static_cast<sqlite3_int64>(now));
  sqlite3_bind_text(verStmt.get(), 14, amendmentReason.c_str(), -1, SQLITE_TRANSIENT);
  if (!amendedVersion.getSourceTemplateCode().empty()) {
    sqlite3_bind_text(verStmt.get(), 15, amendedVersion.getSourceTemplateCode().c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(verStmt.get(), 16, amendedVersion.getSourceTemplateVersion() > 0 ? amendedVersion.getSourceTemplateVersion() : 1);
  } else {
    sqlite3_bind_null(verStmt.get(), 15);
    sqlite3_bind_null(verStmt.get(), 16);
  }
  sqlite3_bind_int64(verStmt.get(), 17, static_cast<sqlite3_int64>(now));

  if (sqlite3_step(verStmt.get()) != SQLITE_DONE) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Failed to insert amended version snapshot: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }

  // Update parent status & current_version
  const char *updParentSql = R"(
      UPDATE clinical_interpretations
      SET current_version = ?, status = 'AMENDED', updated_at = ?
      WHERE interpretation_id = ?;
  )";
  sqlite3_stmt *rawUpd = nullptr;
  if (sqlite3_prepare_v2(db_, updParentSql, -1, &rawUpd, nullptr) != SQLITE_OK) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Failed to prepare parent amendment update: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto updStmt = makeStatement(rawUpd);
  sqlite3_bind_int(updStmt.get(), 1, newVersion);
  sqlite3_bind_int64(updStmt.get(), 2, static_cast<sqlite3_int64>(now));
  sqlite3_bind_text(updStmt.get(), 3, interpretationId.c_str(), -1, SQLITE_TRANSIENT);

  if (sqlite3_step(updStmt.get()) != SQLITE_DONE) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Failed to update parent interpretation: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }

  core::AuditEntry audit(
      core::AuditEntry::ActionType::AMEND,
      core::AuditEntry::EntityType::CLINICAL_INTERPRETATION,
      interpretationId,
      signerUsername,
      "Clinical amendment v" + std::to_string(newVersion) + " by " + effectiveTitle + " " + effectiveName + ". Reason: " + amendmentReason + " (Order " + std::to_string(orderId) + ")");
  if (!logAudit(audit)) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    return false;
  }

  if (sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, nullptr) != SQLITE_OK) {
    sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    setError("Failed to commit amendment transaction: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  return true;
}

bool Database::addInterpretationTemplate(const core::InterpretationTemplate &tpl, int &outId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  outId = 0;
  if (!isOpen_) return false;

  if (tpl.getCode().empty()) {
    setError("Template code cannot be empty");
    return false;
  }
  if (tpl.getStatus() == core::InterpretationTemplate::Status::APPROVED) {
    if (tpl.getClinicalReference().find_first_not_of(" \t\r\n") == std::string::npos) {
      setError("Approved template requires non-empty clinical reference (ISO 15189:2022 clause 7.4.1.2)");
      return false;
    }
    if (tpl.getReviewedByClinician().find_first_not_of(" \t\r\n") == std::string::npos) {
      setError("Approved template requires non-empty reviewing clinician name");
      return false;
    }
  }

  const std::time_t now = std::time(nullptr);
  const std::time_t createdAt = tpl.getCreatedAt() > 0 ? tpl.getCreatedAt() : now;
  const std::time_t updatedAt = tpl.getUpdatedAt() > 0 ? tpl.getUpdatedAt() : now;

  const char *sql = R"(
      INSERT INTO interpretation_templates
          (code, discipline, title_en, title_ar, template_en, template_ar,
           recommendations_en, recommendations_ar, clinical_reference,
           reviewed_by_clinician, version, advisory_disclaimer_en,
           advisory_disclaimer_ar, applicable_tests, status, is_active,
           created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
  )";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Failed to prepare template insert: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto handle = makeStatement(stmt);
  sqlite3_bind_text(stmt, 1, tpl.getCode().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 2, tpl.getDiscipline().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 3, tpl.getTitleEn().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 4, tpl.getTitleAr().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 5, tpl.getTemplateEn().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 6, tpl.getTemplateAr().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 7, tpl.getRecommendationsEn().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 8, tpl.getRecommendationsAr().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 9, tpl.getClinicalReference().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 10, tpl.getReviewedByClinician().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 11, tpl.getVersion() > 0 ? tpl.getVersion() : 1);
  sqlite3_bind_text(stmt, 12, tpl.getAdvisoryDisclaimerEn().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 13, tpl.getAdvisoryDisclaimerAr().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 14, tpl.getApplicableTests().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 15, tpl.getStatusString().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 16, tpl.isActive() ? 1 : 0);
  sqlite3_bind_int64(stmt, 17, static_cast<sqlite3_int64>(createdAt));
  sqlite3_bind_int64(stmt, 18, static_cast<sqlite3_int64>(updatedAt));

  if (sqlite3_step(stmt) != SQLITE_DONE) {
    setError("Failed to insert template: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  outId = static_cast<int>(sqlite3_last_insert_rowid(db_));
  return true;
}

bool Database::updateInterpretationTemplate(const core::InterpretationTemplate &tpl) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return false;

  if (tpl.getId() <= 0 && tpl.getCode().empty()) {
    setError("Invalid template ID or code");
    return false;
  }
  if (tpl.getStatus() == core::InterpretationTemplate::Status::APPROVED) {
    if (tpl.getClinicalReference().find_first_not_of(" \t\r\n") == std::string::npos) {
      setError("Approved template requires non-empty clinical reference (ISO 15189:2022 clause 7.4.1.2)");
      return false;
    }
    if (tpl.getReviewedByClinician().find_first_not_of(" \t\r\n") == std::string::npos) {
      setError("Approved template requires non-empty reviewing clinician name");
      return false;
    }
  }

  const std::time_t now = std::time(nullptr);
  const char *sql = R"(
      UPDATE interpretation_templates SET
          discipline = ?,
          title_en = ?,
          title_ar = ?,
          template_en = ?,
          template_ar = ?,
          recommendations_en = ?,
          recommendations_ar = ?,
          clinical_reference = ?,
          reviewed_by_clinician = ?,
          version = ?,
          advisory_disclaimer_en = ?,
          advisory_disclaimer_ar = ?,
          applicable_tests = ?,
          status = ?,
          is_active = ?,
          updated_at = ?
      WHERE id = ? OR code = ?;
  )";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Failed to prepare template update: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto handle = makeStatement(stmt);
  sqlite3_bind_text(stmt, 1, tpl.getDiscipline().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 2, tpl.getTitleEn().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 3, tpl.getTitleAr().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 4, tpl.getTemplateEn().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 5, tpl.getTemplateAr().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 6, tpl.getRecommendationsEn().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 7, tpl.getRecommendationsAr().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 8, tpl.getClinicalReference().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 9, tpl.getReviewedByClinician().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 10, tpl.getVersion());
  sqlite3_bind_text(stmt, 11, tpl.getAdvisoryDisclaimerEn().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 12, tpl.getAdvisoryDisclaimerAr().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 13, tpl.getApplicableTests().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 14, tpl.getStatusString().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 15, tpl.isActive() ? 1 : 0);
  sqlite3_bind_int64(stmt, 16, static_cast<sqlite3_int64>(now));
  sqlite3_bind_int(stmt, 17, tpl.getId());
  sqlite3_bind_text(stmt, 18, tpl.getCode().c_str(), -1, SQLITE_TRANSIENT);

  if (sqlite3_step(stmt) != SQLITE_DONE) {
    setError("Failed to update template: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  return true;
}

std::unique_ptr<core::InterpretationTemplate> Database::getInterpretationTemplate(int id) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return nullptr;

  const char *sql = R"(
      SELECT id, code, discipline, title_en, title_ar, template_en, template_ar,
             recommendations_en, recommendations_ar, clinical_reference,
             reviewed_by_clinician, version, advisory_disclaimer_en,
             advisory_disclaimer_ar, applicable_tests, status, is_active,
             created_at, updated_at
      FROM interpretation_templates
      WHERE id = ?;
  )";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) return nullptr;
  auto handle = makeStatement(stmt);
  sqlite3_bind_int(stmt, 1, id);

  if (sqlite3_step(stmt) == SQLITE_ROW) {
    return std::make_unique<core::InterpretationTemplate>(templateFromRow(stmt));
  }
  return nullptr;
}

std::unique_ptr<core::InterpretationTemplate> Database::getInterpretationTemplateByCode(const std::string &code) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return nullptr;

  const char *sql = R"(
      SELECT id, code, discipline, title_en, title_ar, template_en, template_ar,
             recommendations_en, recommendations_ar, clinical_reference,
             reviewed_by_clinician, version, advisory_disclaimer_en,
             advisory_disclaimer_ar, applicable_tests, status, is_active,
             created_at, updated_at
      FROM interpretation_templates
      WHERE code = ?;
  )";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) return nullptr;
  auto handle = makeStatement(stmt);
  sqlite3_bind_text(stmt, 1, code.c_str(), -1, SQLITE_TRANSIENT);

  if (sqlite3_step(stmt) == SQLITE_ROW) {
    return std::make_unique<core::InterpretationTemplate>(templateFromRow(stmt));
  }
  return nullptr;
}

std::vector<core::InterpretationTemplate> Database::getInterpretationTemplates(
    const std::string &discipline,
    bool onlyActive) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  std::vector<core::InterpretationTemplate> results;
  if (!isOpen_) return results;

  std::string sql = R"(
      SELECT id, code, discipline, title_en, title_ar, template_en, template_ar,
             recommendations_en, recommendations_ar, clinical_reference,
             reviewed_by_clinician, version, advisory_disclaimer_en,
             advisory_disclaimer_ar, applicable_tests, status, is_active,
             created_at, updated_at
      FROM interpretation_templates
      WHERE 1=1
  )";
  if (!discipline.empty()) {
    sql += " AND discipline = ?";
  }
  if (onlyActive) {
    sql += " AND is_active = 1";
  }
  sql += " ORDER BY discipline, code;";

  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql.c_str(), -1, &stmt, nullptr) != SQLITE_OK) return results;
  auto handle = makeStatement(stmt);

  if (!discipline.empty()) {
    sqlite3_bind_text(stmt, 1, discipline.c_str(), -1, SQLITE_TRANSIENT);
  }

  while (sqlite3_step(stmt) == SQLITE_ROW) {
    results.push_back(templateFromRow(stmt));
  }
  return results;
}

// -----------------------------------------------------------------------
// Quality Control & Levey-Jennings / Westgard Engine (ISO 15189)
// -----------------------------------------------------------------------

bool Database::createQcLot(const core::QcLot &lot, int &outId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return false;

  const char *sql = R"(
      INSERT INTO qc_lots (test_code, control_name, lot_number, level, target_mean,
                           target_sd, unit, expiration_date, is_active, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
  )";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Failed to prepare QC lot insert: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto handle = makeStatement(stmt);
  const int64_t now = (lot.createdAt > 0) ? lot.createdAt : static_cast<int64_t>(std::time(nullptr));

  sqlite3_bind_text(stmt, 1, lot.testCode.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 2, lot.controlName.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 3, lot.lotNumber.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 4, lot.level);
  sqlite3_bind_double(stmt, 5, lot.targetMean);
  sqlite3_bind_double(stmt, 6, lot.targetSd);
  sqlite3_bind_text(stmt, 7, lot.unit.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 8, lot.expirationDate.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 9, lot.isActive ? 1 : 0);
  sqlite3_bind_int64(stmt, 10, now);

  if (sqlite3_step(stmt) != SQLITE_DONE) {
    setError("Failed to insert QC lot: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  outId = static_cast<int>(sqlite3_last_insert_rowid(db_));

  logAudit(core::AuditEntry(
      core::AuditEntry::ActionType::CREATE, core::AuditEntry::EntityType::ORDER,
      std::to_string(outId), "SYSTEM",
      "Created QC Control Lot " + lot.lotNumber + " for analyte " + lot.testCode));

  return true;
}

std::unique_ptr<core::QcLot> Database::getQcLot(int id) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return nullptr;

  const char *sql = R"(
      SELECT id, test_code, control_name, lot_number, level, target_mean,
             target_sd, unit, expiration_date, is_active, created_at
      FROM qc_lots WHERE id = ?;
  )";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) return nullptr;
  auto handle = makeStatement(stmt);
  sqlite3_bind_int(stmt, 1, id);

  if (sqlite3_step(stmt) == SQLITE_ROW) {
    auto lot = std::make_unique<core::QcLot>();
    lot->id = sqlite3_column_int(stmt, 0);
    lot->testCode = columnText(stmt, 1);
    lot->controlName = columnText(stmt, 2);
    lot->lotNumber = columnText(stmt, 3);
    lot->level = sqlite3_column_int(stmt, 4);
    lot->targetMean = sqlite3_column_double(stmt, 5);
    lot->targetSd = sqlite3_column_double(stmt, 6);
    lot->unit = columnText(stmt, 7);
    lot->expirationDate = columnText(stmt, 8);
    lot->isActive = (sqlite3_column_int(stmt, 9) != 0);
    lot->createdAt = sqlite3_column_int64(stmt, 10);
    return lot;
  }
  return nullptr;
}

std::vector<core::QcLot> Database::getQcLots(const std::string &testCode, bool onlyActive) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  std::vector<core::QcLot> results;
  if (!isOpen_) return results;

  std::string sql = R"(
      SELECT id, test_code, control_name, lot_number, level, target_mean,
             target_sd, unit, expiration_date, is_active, created_at
      FROM qc_lots WHERE 1=1
  )";
  if (!testCode.empty()) {
    sql += " AND test_code = ?";
  }
  if (onlyActive) {
    sql += " AND is_active = 1";
  }
  sql += " ORDER BY test_code, level, id;";

  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql.c_str(), -1, &stmt, nullptr) != SQLITE_OK) return results;
  auto handle = makeStatement(stmt);

  if (!testCode.empty()) {
    sqlite3_bind_text(stmt, 1, testCode.c_str(), -1, SQLITE_TRANSIENT);
  }

  while (sqlite3_step(stmt) == SQLITE_ROW) {
    core::QcLot lot;
    lot.id = sqlite3_column_int(stmt, 0);
    lot.testCode = columnText(stmt, 1);
    lot.controlName = columnText(stmt, 2);
    lot.lotNumber = columnText(stmt, 3);
    lot.level = sqlite3_column_int(stmt, 4);
    lot.targetMean = sqlite3_column_double(stmt, 5);
    lot.targetSd = sqlite3_column_double(stmt, 6);
    lot.unit = columnText(stmt, 7);
    lot.expirationDate = columnText(stmt, 8);
    lot.isActive = (sqlite3_column_int(stmt, 9) != 0);
    lot.createdAt = sqlite3_column_int64(stmt, 10);
    results.push_back(lot);
  }
  return results;
}

bool Database::recordQcRun(const core::QcRun &run, int &outId, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return false;

  auto lot = getQcLot(run.lotId);
  if (!lot) {
    setError("QC lot not found");
    return false;
  }

  // Fetch prior Z-scores for this lot in chronological order
  std::vector<double> priorZScores;
  const char *zSql = "SELECT z_score FROM qc_runs WHERE lot_id = ? ORDER BY run_time ASC, id ASC;";
  sqlite3_stmt *zStmt = nullptr;
  if (sqlite3_prepare_v2(db_, zSql, -1, &zStmt, nullptr) == SQLITE_OK) {
    auto zHandle = makeStatement(zStmt);
    sqlite3_bind_int(zStmt, 1, run.lotId);
    while (sqlite3_step(zStmt) == SQLITE_ROW) {
      priorZScores.push_back(sqlite3_column_double(zStmt, 0));
    }
  }

  // Automatic Westgard Multi-Rule Evaluation
  const auto eval = core::WestgardEngine::evaluate(run.value, lot->targetMean, lot->targetSd, priorZScores);

  std::string finalStatus = eval.status;
  std::string violatedStr;
  for (size_t i = 0; i < eval.violatedRules.size(); ++i) {
    if (i > 0) violatedStr += ",";
    violatedStr += eval.violatedRules[i];
  }

  const int64_t now = (run.runTime > 0) ? run.runTime : static_cast<int64_t>(std::time(nullptr));
  const std::string op = run.operatorUser.empty() ? (actor.empty() ? "admin" : actor) : run.operatorUser;

  const char *insertSql = R"(
      INSERT INTO qc_runs (lot_id, value, z_score, status, violated_rules, operator, corrective_action, run_time)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?);
  )";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, insertSql, -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Failed to prepare QC run insert: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto handle = makeStatement(stmt);
  sqlite3_bind_int(stmt, 1, run.lotId);
  sqlite3_bind_double(stmt, 2, run.value);
  sqlite3_bind_double(stmt, 3, eval.zScore);
  sqlite3_bind_text(stmt, 4, finalStatus.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 5, violatedStr.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 6, op.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 7, run.correctiveAction.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt, 8, now);

  if (sqlite3_step(stmt) != SQLITE_DONE) {
    setError("Failed to insert QC run: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  outId = static_cast<int>(sqlite3_last_insert_rowid(db_));

  // ISO 15189 Immutable Quality Audit Log
  logAudit(core::AuditEntry(
      core::AuditEntry::ActionType::CREATE, core::AuditEntry::EntityType::RESULT,
      std::to_string(outId), op,
      "QC run recorded for " + lot->testCode + " (" + lot->controlName + "): value=" +
          std::to_string(run.value) + " (Z=" + std::to_string(eval.zScore) + ") Status: " + finalStatus +
          (violatedStr.empty() ? "" : " Violations: " + violatedStr)));

  return true;
}

std::vector<core::QcRun> Database::getQcRuns(int lotId, int limit) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  std::vector<core::QcRun> results;
  if (!isOpen_) return results;

  const char *sql = R"(
      SELECT id, lot_id, value, z_score, status, violated_rules, operator, corrective_action, run_time
      FROM qc_runs WHERE lot_id = ?
      ORDER BY run_time ASC, id ASC
      LIMIT ?;
  )";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) return results;
  auto handle = makeStatement(stmt);
  sqlite3_bind_int(stmt, 1, lotId);
  sqlite3_bind_int(stmt, 2, limit > 0 ? limit : 50);

  while (sqlite3_step(stmt) == SQLITE_ROW) {
    core::QcRun r;
    r.id = sqlite3_column_int(stmt, 0);
    r.lotId = sqlite3_column_int(stmt, 1);
    r.value = sqlite3_column_double(stmt, 2);
    r.zScore = sqlite3_column_double(stmt, 3);
    r.status = columnText(stmt, 4);
    r.violatedRules = columnText(stmt, 5);
    r.operatorUser = columnText(stmt, 6);
    r.correctiveAction = columnText(stmt, 7);
    r.runTime = sqlite3_column_int64(stmt, 8);
    results.push_back(r);
  }
  return results;
}

bool Database::recordQcCorrectiveAction(int runId, const std::string &action, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return false;

  const char *sql = "UPDATE qc_runs SET corrective_action = ? WHERE id = ?;";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Failed to prepare CAPA update: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto handle = makeStatement(stmt);
  sqlite3_bind_text(stmt, 1, action.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 2, runId);

  if (sqlite3_step(stmt) != SQLITE_DONE) {
    setError("Failed to update CAPA: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }

  logAudit(core::AuditEntry(
      core::AuditEntry::ActionType::UPDATE, core::AuditEntry::EntityType::RESULT,
      std::to_string(runId), actor.empty() ? "admin" : actor,
      "CAPA Corrective Action recorded for QC run #" + std::to_string(runId) + ": " + action));

  return true;
}

bool Database::deleteQcLot(int id, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return false;

  const char *sql = "DELETE FROM qc_lots WHERE id = ?;";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) return false;
  auto handle = makeStatement(stmt);
  sqlite3_bind_int(stmt, 1, id);

  if (sqlite3_step(stmt) != SQLITE_DONE) return false;

  logAudit(core::AuditEntry(
      core::AuditEntry::ActionType::DELETE, core::AuditEntry::EntityType::ORDER,
      std::to_string(id), actor.empty() ? "admin" : actor,
      "Deleted QC Control Lot #" + std::to_string(id)));

  return true;
}

// -----------------------------------------------------------------------
// Laboratory Analyzer Interfacing & ASTM 1394 Queue
// -----------------------------------------------------------------------

bool Database::createAnalyzerDevice(const core::AnalyzerDevice &device, int &outId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return false;

  const char *sql = R"(
      INSERT INTO analyzer_devices (name, model, protocol, connection_type, host_ip, port, com_port, baud_rate, is_enabled, status, last_heartbeat)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
  )";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Failed to prepare analyzer device insert: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto handle = makeStatement(stmt);
  sqlite3_bind_text(stmt, 1, device.name.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 2, device.model.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 3, device.protocol.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 4, device.connectionType.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 5, device.hostIp.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 6, device.port);
  sqlite3_bind_text(stmt, 7, device.comPort.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 8, device.baudRate);
  sqlite3_bind_int(stmt, 9, device.isEnabled ? 1 : 0);
  sqlite3_bind_text(stmt, 10, device.status.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt, 11, static_cast<sqlite3_int64>(std::time(nullptr)));

  if (sqlite3_step(stmt) != SQLITE_DONE) {
    setError("Failed to insert analyzer device: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  outId = static_cast<int>(sqlite3_last_insert_rowid(db_));
  return true;
}

std::vector<core::AnalyzerDevice> Database::getAnalyzerDevices(bool onlyActive) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  std::vector<core::AnalyzerDevice> results;
  if (!isOpen_) return results;

  std::string sql = R"(
      SELECT id, name, model, protocol, connection_type, host_ip, port, com_port, baud_rate, is_enabled, status, last_heartbeat
      FROM analyzer_devices
  )";
  if (onlyActive) {
    sql += " WHERE is_enabled = 1";
  }
  sql += " ORDER BY id ASC;";

  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql.c_str(), -1, &stmt, nullptr) != SQLITE_OK) return results;
  auto handle = makeStatement(stmt);

  while (sqlite3_step(stmt) == SQLITE_ROW) {
    core::AnalyzerDevice dev;
    dev.id = sqlite3_column_int(stmt, 0);
    dev.name = columnText(stmt, 1);
    dev.model = columnText(stmt, 2);
    dev.protocol = columnText(stmt, 3);
    dev.connectionType = columnText(stmt, 4);
    dev.hostIp = columnText(stmt, 5);
    dev.port = sqlite3_column_int(stmt, 6);
    dev.comPort = columnText(stmt, 7);
    dev.baudRate = sqlite3_column_int(stmt, 8);
    dev.isEnabled = (sqlite3_column_int(stmt, 9) != 0);
    dev.status = columnText(stmt, 10);
    dev.lastHeartbeat = sqlite3_column_int64(stmt, 11);
    results.push_back(dev);
  }
  return results;
}

bool Database::updateAnalyzerStatus(int id, const std::string &status) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return false;

  const char *sql = "UPDATE analyzer_devices SET status = ?, last_heartbeat = ? WHERE id = ?;";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) return false;
  auto handle = makeStatement(stmt);
  sqlite3_bind_text(stmt, 1, status.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt, 2, static_cast<sqlite3_int64>(std::time(nullptr)));
  sqlite3_bind_int(stmt, 3, id);
  return sqlite3_step(stmt) == SQLITE_DONE;
}

bool Database::stageAnalyzerResult(const core::AnalyzerResultRecord &rec, int &outId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return false;

  const char *sql = R"(
      INSERT INTO analyzer_inbox (analyzer_name, sample_barcode, test_code, result_value, unit, flag, raw_packet, received_at, status, order_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
  )";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
    setError("Failed to prepare analyzer inbox insert: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  auto handle = makeStatement(stmt);
  const int64_t now = (rec.receivedAt > 0) ? rec.receivedAt : static_cast<int64_t>(std::time(nullptr));

  sqlite3_bind_text(stmt, 1, rec.analyzerName.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 2, rec.sampleBarcode.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 3, rec.testCode.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 4, rec.resultValue.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 5, rec.unit.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 6, rec.flag.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 7, rec.rawPacket.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt, 8, now);
  sqlite3_bind_text(stmt, 9, rec.status.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 10, rec.orderId);

  if (sqlite3_step(stmt) != SQLITE_DONE) {
    setError("Failed to stage analyzer result: " + std::string(sqlite3_errmsg(db_)));
    return false;
  }
  outId = static_cast<int>(sqlite3_last_insert_rowid(db_));
  return true;
}

std::vector<core::AnalyzerResultRecord> Database::getPendingAnalyzerResults(const std::string &barcode) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  std::vector<core::AnalyzerResultRecord> results;
  if (!isOpen_) return results;

  std::string sql = R"(
      SELECT id, analyzer_name, sample_barcode, test_code, result_value, unit, flag, raw_packet, received_at, status, order_id
      FROM analyzer_inbox
      WHERE status = 'PENDING'
  )";
  if (!barcode.empty()) {
    sql += " AND sample_barcode = ?";
  }
  sql += " ORDER BY received_at DESC LIMIT 100;";

  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql.c_str(), -1, &stmt, nullptr) != SQLITE_OK) return results;
  auto handle = makeStatement(stmt);

  if (!barcode.empty()) {
    sqlite3_bind_text(stmt, 1, barcode.c_str(), -1, SQLITE_TRANSIENT);
  }

  while (sqlite3_step(stmt) == SQLITE_ROW) {
    core::AnalyzerResultRecord rec;
    rec.id = sqlite3_column_int(stmt, 0);
    rec.analyzerName = columnText(stmt, 1);
    rec.sampleBarcode = columnText(stmt, 2);
    rec.testCode = columnText(stmt, 3);
    rec.resultValue = columnText(stmt, 4);
    rec.unit = columnText(stmt, 5);
    rec.flag = columnText(stmt, 6);
    rec.rawPacket = columnText(stmt, 7);
    rec.receivedAt = sqlite3_column_int64(stmt, 8);
    rec.status = columnText(stmt, 9);
    rec.orderId = sqlite3_column_int(stmt, 10);
    results.push_back(rec);
  }
  return results;
}

bool Database::matchAnalyzerResult(int inboxId, int orderId, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return false;

  const char *sql = "UPDATE analyzer_inbox SET status = 'MATCHED', order_id = ? WHERE id = ?;";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) return false;
  auto handle = makeStatement(stmt);
  sqlite3_bind_int(stmt, 1, orderId);
  sqlite3_bind_int(stmt, 2, inboxId);

  if (sqlite3_step(stmt) != SQLITE_DONE) return false;

  logAudit(core::AuditEntry(
      core::AuditEntry::ActionType::UPDATE, core::AuditEntry::EntityType::RESULT,
      std::to_string(inboxId), actor.empty() ? "admin" : actor,
      "Matched staged analyzer result #" + std::to_string(inboxId) + " to order #" + std::to_string(orderId)));

  return true;
}

bool Database::dismissAnalyzerResult(int inboxId, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return false;

  const char *sql = "UPDATE analyzer_inbox SET status = 'DISMISSED' WHERE id = ?;";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) return false;
  auto handle = makeStatement(stmt);
  sqlite3_bind_int(stmt, 1, inboxId);

  if (sqlite3_step(stmt) != SQLITE_DONE) return false;

  logAudit(core::AuditEntry(
      core::AuditEntry::ActionType::UPDATE, core::AuditEntry::EntityType::RESULT,
      std::to_string(inboxId), actor.empty() ? "admin" : actor,
      "Dismissed staged analyzer result #" + std::to_string(inboxId)));

  return true;
}

// ============================================================================
// B2B Partner & Institutional Client Management (ISO 15189)
// ============================================================================

static core::B2bClient b2bClientFromRow(sqlite3_stmt *stmt) {
  core::B2bClient c;
  c.setId(sqlite3_column_int(stmt, 0));
  c.setClientCode(columnText(stmt, 1));
  c.setNameAr(columnText(stmt, 2));
  c.setNameEn(columnText(stmt, 3));
  c.setClientType(columnText(stmt, 4));
  c.setContactPerson(columnText(stmt, 5));
  c.setPhone(columnText(stmt, 6));
  c.setWhatsapp(columnText(stmt, 7));
  c.setEmail(columnText(stmt, 8));
  c.setAddress(columnText(stmt, 9));
  c.setTaxRegistration(columnText(stmt, 10));
  c.setPricingModel(columnText(stmt, 11));
  c.setDefaultDiscountPct(sqlite3_column_double(stmt, 12));
  c.setDefaultCommissionPct(sqlite3_column_double(stmt, 13));
  c.setCreditLimit(sqlite3_column_double(stmt, 14));
  c.setPaymentTerms(columnText(stmt, 15));
  c.setCurrentBalance(sqlite3_column_double(stmt, 16));
  c.setIsActive(sqlite3_column_int(stmt, 17) != 0);
  c.setNotes(columnText(stmt, 18));
  c.setCreatedAt(sqlite3_column_int64(stmt, 19));
  c.setUpdatedAt(sqlite3_column_int64(stmt, 20));
  return c;
}

static core::B2bPriceRule b2bPriceRuleFromRow(sqlite3_stmt *stmt) {
  core::B2bPriceRule r;
  r.setId(sqlite3_column_int(stmt, 0));
  r.setB2bClientId(sqlite3_column_int(stmt, 1));
  r.setItemType(columnText(stmt, 2));
  r.setItemId(sqlite3_column_int(stmt, 3));
  r.setCustomPrice(sqlite3_column_double(stmt, 4));
  r.setCommissionAmount(sqlite3_column_double(stmt, 5));
  r.setCommissionPct(sqlite3_column_double(stmt, 6));
  r.setIsActive(sqlite3_column_int(stmt, 7) != 0);
  r.setUpdatedAt(sqlite3_column_int64(stmt, 8));
  return r;
}

static core::B2bTransaction b2bTxFromRow(sqlite3_stmt *stmt) {
  core::B2bTransaction t;
  t.setId(sqlite3_column_int(stmt, 0));
  t.setTransactionId(columnText(stmt, 1));
  t.setB2bClientId(sqlite3_column_int(stmt, 2));
  t.setOrderId(columnText(stmt, 3));
  t.setTransactionType(columnText(stmt, 4));
  t.setDebit(sqlite3_column_double(stmt, 5));
  t.setCredit(sqlite3_column_double(stmt, 6));
  t.setRunningBalance(sqlite3_column_double(stmt, 7));
  t.setPaymentMethod(columnText(stmt, 8));
  t.setReferenceNo(columnText(stmt, 9));
  t.setNotes(columnText(stmt, 10));
  t.setRecordedBy(columnText(stmt, 11));
  t.setCreatedAt(sqlite3_column_int64(stmt, 12));
  return t;
}

static core::HomeVisitBooking homeVisitFromRow(sqlite3_stmt *stmt) {
  core::HomeVisitBooking v;
  v.setId(sqlite3_column_int(stmt, 0));
  v.setVisitCode(columnText(stmt, 1));
  v.setPatientName(columnText(stmt, 2));
  v.setPatientPhone(columnText(stmt, 3));
  v.setPatientAddress(columnText(stmt, 4));
  v.setLandmark(columnText(stmt, 5));
  v.setScheduledDate(columnText(stmt, 6));
  v.setScheduledTimeSlot(columnText(stmt, 7));
  v.setRequestedTests(columnText(stmt, 8));
  v.setAssignedPhlebotomist(columnText(stmt, 9));
  v.setVisitFee(sqlite3_column_double(stmt, 10));
  v.setStatus(columnText(stmt, 11));
  v.setOrderId(columnText(stmt, 12));
  v.setNotes(columnText(stmt, 13));
  v.setCreatedAt(sqlite3_column_int64(stmt, 14));
  v.setUpdatedAt(sqlite3_column_int64(stmt, 15));
  return v;
}

bool Database::addB2bClient(const core::B2bClient &client, int &outId, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return false;

  const char *sql = 
      "INSERT INTO b2b_clients (client_code, name_ar, name_en, client_type, contact_person, "
      "phone, whatsapp, email, address, tax_registration, pricing_model, default_discount_pct, "
      "default_commission_pct, credit_limit, payment_terms, current_balance, is_active, notes, "
      "created_at, updated_at) "
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) return false;
  auto handle = makeStatement(stmt);

  int64_t now = static_cast<int64_t>(std::time(nullptr));
  sqlite3_bind_text(stmt, 1, client.getClientCode().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 2, client.getNameAr().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 3, client.getNameEn().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 4, client.getClientType().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 5, client.getContactPerson().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 6, client.getPhone().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 7, client.getWhatsapp().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 8, client.getEmail().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 9, client.getAddress().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 10, client.getTaxRegistration().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 11, client.getPricingModel().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_double(stmt, 12, client.getDefaultDiscountPct());
  sqlite3_bind_double(stmt, 13, client.getDefaultCommissionPct());
  sqlite3_bind_double(stmt, 14, client.getCreditLimit());
  sqlite3_bind_text(stmt, 15, client.getPaymentTerms().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_double(stmt, 16, client.getCurrentBalance());
  sqlite3_bind_int(stmt, 17, client.isActive() ? 1 : 0);
  sqlite3_bind_text(stmt, 18, client.getNotes().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt, 19, client.getCreatedAt() > 0 ? client.getCreatedAt() : now);
  sqlite3_bind_int64(stmt, 20, now);

  if (sqlite3_step(stmt) != SQLITE_DONE) return false;
  outId = static_cast<int>(sqlite3_last_insert_rowid(db_));

  logAudit(core::AuditEntry(
      core::AuditEntry::ActionType::CREATE, core::AuditEntry::EntityType::ORDER,
      std::to_string(outId), actor.empty() ? "admin" : actor,
      "Registered B2B Partner: " + client.getNameEn() + " (" + client.getClientCode() + ")"));
  return true;
}

std::unique_ptr<core::B2bClient> Database::getB2bClient(int id) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return nullptr;

  const char *sql = 
      "SELECT id, client_code, name_ar, name_en, client_type, contact_person, phone, whatsapp, "
      "email, address, tax_registration, pricing_model, default_discount_pct, default_commission_pct, "
      "credit_limit, payment_terms, current_balance, is_active, notes, created_at, updated_at "
      "FROM b2b_clients WHERE id = ? LIMIT 1;";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) return nullptr;
  auto handle = makeStatement(stmt);
  sqlite3_bind_int(stmt, 1, id);

  if (sqlite3_step(stmt) != SQLITE_ROW) return nullptr;
  return std::make_unique<core::B2bClient>(b2bClientFromRow(stmt));
}

std::unique_ptr<core::B2bClient> Database::getB2bClientByCode(const std::string &clientCode) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return nullptr;

  const char *sql = 
      "SELECT id, client_code, name_ar, name_en, client_type, contact_person, phone, whatsapp, "
      "email, address, tax_registration, pricing_model, default_discount_pct, default_commission_pct, "
      "credit_limit, payment_terms, current_balance, is_active, notes, created_at, updated_at "
      "FROM b2b_clients WHERE client_code = ? LIMIT 1;";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) return nullptr;
  auto handle = makeStatement(stmt);
  sqlite3_bind_text(stmt, 1, clientCode.c_str(), -1, SQLITE_TRANSIENT);

  if (sqlite3_step(stmt) != SQLITE_ROW) return nullptr;
  return std::make_unique<core::B2bClient>(b2bClientFromRow(stmt));
}

bool Database::updateB2bClient(const core::B2bClient &client, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return false;

  const char *sql = 
      "UPDATE b2b_clients SET client_code = ?, name_ar = ?, name_en = ?, client_type = ?, "
      "contact_person = ?, phone = ?, whatsapp = ?, email = ?, address = ?, tax_registration = ?, "
      "pricing_model = ?, default_discount_pct = ?, default_commission_pct = ?, credit_limit = ?, "
      "payment_terms = ?, current_balance = ?, is_active = ?, notes = ?, updated_at = ? "
      "WHERE id = ?;";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) return false;
  auto handle = makeStatement(stmt);

  int64_t now = static_cast<int64_t>(std::time(nullptr));
  sqlite3_bind_text(stmt, 1, client.getClientCode().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 2, client.getNameAr().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 3, client.getNameEn().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 4, client.getClientType().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 5, client.getContactPerson().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 6, client.getPhone().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 7, client.getWhatsapp().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 8, client.getEmail().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 9, client.getAddress().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 10, client.getTaxRegistration().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 11, client.getPricingModel().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_double(stmt, 12, client.getDefaultDiscountPct());
  sqlite3_bind_double(stmt, 13, client.getDefaultCommissionPct());
  sqlite3_bind_double(stmt, 14, client.getCreditLimit());
  sqlite3_bind_text(stmt, 15, client.getPaymentTerms().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_double(stmt, 16, client.getCurrentBalance());
  sqlite3_bind_int(stmt, 17, client.isActive() ? 1 : 0);
  sqlite3_bind_text(stmt, 18, client.getNotes().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt, 19, now);
  sqlite3_bind_int(stmt, 20, client.getId());

  if (sqlite3_step(stmt) != SQLITE_DONE) return false;

  logAudit(core::AuditEntry(
      core::AuditEntry::ActionType::UPDATE, core::AuditEntry::EntityType::ORDER,
      std::to_string(client.getId()), actor.empty() ? "admin" : actor,
      "Updated B2B Partner: " + client.getNameEn()));
  return true;
}

bool Database::deleteB2bClient(int id, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return false;

  const char *sql = "UPDATE b2b_clients SET is_active = 0, updated_at = ? WHERE id = ?;";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) return false;
  auto handle = makeStatement(stmt);
  sqlite3_bind_int64(stmt, 1, static_cast<int64_t>(std::time(nullptr)));
  sqlite3_bind_int(stmt, 2, id);

  if (sqlite3_step(stmt) != SQLITE_DONE) return false;

  logAudit(core::AuditEntry(
      core::AuditEntry::ActionType::DELETE, core::AuditEntry::EntityType::ORDER,
      std::to_string(id), actor.empty() ? "admin" : actor,
      "Deactivated B2B Partner ID #" + std::to_string(id)));
  return true;
}

std::vector<core::B2bClient> Database::getB2bClients(const std::string &type, bool onlyActive) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  std::vector<core::B2bClient> clients;
  clearError();
  if (!isOpen_) return clients;

  std::string sql = 
      "SELECT id, client_code, name_ar, name_en, client_type, contact_person, phone, whatsapp, "
      "email, address, tax_registration, pricing_model, default_discount_pct, default_commission_pct, "
      "credit_limit, payment_terms, current_balance, is_active, notes, created_at, updated_at "
      "FROM b2b_clients WHERE 1=1";
  if (!type.empty()) {
    sql += " AND client_type = ?";
  }
  if (onlyActive) {
    sql += " AND is_active = 1";
  }
  sql += " ORDER BY name_en ASC, id ASC;";

  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql.c_str(), -1, &stmt, nullptr) != SQLITE_OK) return clients;
  auto handle = makeStatement(stmt);

  int bindIdx = 1;
  if (!type.empty()) {
    sqlite3_bind_text(stmt, bindIdx++, type.c_str(), -1, SQLITE_TRANSIENT);
  }

  while (sqlite3_step(stmt) == SQLITE_ROW) {
    clients.push_back(b2bClientFromRow(stmt));
  }
  return clients;
}

bool Database::setB2bPriceRule(const core::B2bPriceRule &rule, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return false;

  const char *sql = 
      "INSERT INTO b2b_price_rules (b2b_client_id, item_type, item_id, custom_price, "
      "commission_amount, commission_pct, is_active, updated_at) "
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?) "
      "ON CONFLICT(b2b_client_id, item_type, item_id) DO UPDATE SET "
      "custom_price = excluded.custom_price, commission_amount = excluded.commission_amount, "
      "commission_pct = excluded.commission_pct, is_active = excluded.is_active, "
      "updated_at = excluded.updated_at;";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) return false;
  auto handle = makeStatement(stmt);

  sqlite3_bind_int(stmt, 1, rule.getB2bClientId());
  sqlite3_bind_text(stmt, 2, rule.getItemType().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 3, rule.getItemId());
  sqlite3_bind_double(stmt, 4, rule.getCustomPrice());
  sqlite3_bind_double(stmt, 5, rule.getCommissionAmount());
  sqlite3_bind_double(stmt, 6, rule.getCommissionPct());
  sqlite3_bind_int(stmt, 7, rule.isActive() ? 1 : 0);
  sqlite3_bind_int64(stmt, 8, static_cast<int64_t>(std::time(nullptr)));

  if (sqlite3_step(stmt) != SQLITE_DONE) return false;

  logAudit(core::AuditEntry(
      core::AuditEntry::ActionType::UPDATE, core::AuditEntry::EntityType::ORDER,
      std::to_string(rule.getB2bClientId()), actor.empty() ? "admin" : actor,
      "Updated B2B price rule for client #" + std::to_string(rule.getB2bClientId()) + " item " + std::to_string(rule.getItemId())));
  return true;
}

std::vector<core::B2bPriceRule> Database::getB2bPriceRules(int b2bClientId) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  std::vector<core::B2bPriceRule> rules;
  clearError();
  if (!isOpen_) return rules;

  const char *sql = 
      "SELECT id, b2b_client_id, item_type, item_id, custom_price, commission_amount, "
      "commission_pct, is_active, updated_at "
      "FROM b2b_price_rules WHERE b2b_client_id = ? ORDER BY id ASC;";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) return rules;
  auto handle = makeStatement(stmt);
  sqlite3_bind_int(stmt, 1, b2bClientId);

  while (sqlite3_step(stmt) == SQLITE_ROW) {
    rules.push_back(b2bPriceRuleFromRow(stmt));
  }
  return rules;
}

bool Database::deleteB2bPriceRule(int id, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return false;

  const char *sql = "DELETE FROM b2b_price_rules WHERE id = ?;";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) return false;
  auto handle = makeStatement(stmt);
  sqlite3_bind_int(stmt, 1, id);

  if (sqlite3_step(stmt) != SQLITE_DONE) return false;

  logAudit(core::AuditEntry(
      core::AuditEntry::ActionType::DELETE, core::AuditEntry::EntityType::ORDER,
      std::to_string(id), actor.empty() ? "admin" : actor,
      "Deleted B2B price rule #" + std::to_string(id)));
  return true;
}

Database::B2bPricingResult Database::calculateB2bPricing(
    int b2bClientId, const std::vector<int> &testDefIds, const std::vector<int> &profileIds) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  B2bPricingResult res;
  res.pricingModel = "STANDARD";
  if (!isOpen_) return res;

  auto client = getB2bClient(b2bClientId);
  if (client) {
    res.pricingModel = client->getPricingModel();
  }

  // Pre-fetch price rules for client
  std::unordered_map<int, core::B2bPriceRule> testRules;
  std::unordered_map<int, core::B2bPriceRule> profileRules;
  if (b2bClientId > 0) {
    auto rules = getB2bPriceRules(b2bClientId);
    for (const auto &r : rules) {
      if (!r.isActive()) continue;
      if (r.getItemType() == "TEST") testRules[r.getItemId()] = r;
      else if (r.getItemType() == "PROFILE") profileRules[r.getItemId()] = r;
    }
  }

  // Process Test Definitions
  for (int tid : testDefIds) {
    double stdPrice = 0.0;
    sqlite3_stmt *tdStmt = nullptr;
    if (sqlite3_prepare_v2(db_, "SELECT COALESCE(price, 0.0) FROM test_definitions WHERE id = ? LIMIT 1;", -1, &tdStmt, nullptr) == SQLITE_OK) {
      sqlite3_bind_int(tdStmt, 1, tid);
      if (sqlite3_step(tdStmt) == SQLITE_ROW) {
        stdPrice = sqlite3_column_double(tdStmt, 0);
      }
      sqlite3_finalize(tdStmt);
    }
    res.totalStandardPrice += stdPrice;

    double itemPrice = stdPrice;
    double itemCommission = 0.0;

    auto it = testRules.find(tid);
    if (it != testRules.end()) {
      itemPrice = it->second.getCustomPrice();
      itemCommission = it->second.getCommissionAmount() + (itemPrice * it->second.getCommissionPct() / 100.0);
    } else if (client && client->getDefaultDiscountPct() > 0.0) {
      itemPrice = stdPrice * (1.0 - (client->getDefaultDiscountPct() / 100.0));
      itemCommission = itemPrice * (client->getDefaultCommissionPct() / 100.0);
    } else if (client && client->getDefaultCommissionPct() > 0.0) {
      itemCommission = stdPrice * (client->getDefaultCommissionPct() / 100.0);
    }

    res.totalContractPrice += itemPrice;
    res.totalCommissionAmount += itemCommission;
  }

  // Process Test Profiles
  for (int pid : profileIds) {
    double stdPrice = 0.0;
    sqlite3_stmt *pStmt = nullptr;
    if (sqlite3_prepare_v2(db_, "SELECT COALESCE(price, 0.0) FROM test_profiles WHERE id = ? LIMIT 1;", -1, &pStmt, nullptr) == SQLITE_OK) {
      sqlite3_bind_int(pStmt, 1, pid);
      if (sqlite3_step(pStmt) == SQLITE_ROW) {
        stdPrice = sqlite3_column_double(pStmt, 0);
      }
      sqlite3_finalize(pStmt);
    }
    res.totalStandardPrice += stdPrice;

    double itemPrice = stdPrice;
    double itemCommission = 0.0;

    auto it = profileRules.find(pid);
    if (it != profileRules.end()) {
      itemPrice = it->second.getCustomPrice();
      itemCommission = it->second.getCommissionAmount() + (itemPrice * it->second.getCommissionPct() / 100.0);
    } else if (client && client->getDefaultDiscountPct() > 0.0) {
      itemPrice = stdPrice * (1.0 - (client->getDefaultDiscountPct() / 100.0));
      itemCommission = itemPrice * (client->getDefaultCommissionPct() / 100.0);
    } else if (client && client->getDefaultCommissionPct() > 0.0) {
      itemCommission = stdPrice * (client->getDefaultCommissionPct() / 100.0);
    }

    res.totalContractPrice += itemPrice;
    res.totalCommissionAmount += itemCommission;
  }

  res.totalDiscountAmount = std::max(0.0, res.totalStandardPrice - res.totalContractPrice);
  return res;
}

bool Database::addB2bTransaction(const core::B2bTransaction &tx, int &outId, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return false;

  auto client = getB2bClient(tx.getB2bClientId());
  if (!client) {
    setError("B2B client not found");
    return false;
  }

  double curBal = client->getCurrentBalance();
  if (tx.getTransactionType() == "PAYMENT_RECEIVED") {
    double paid = tx.getCredit() > 0 ? tx.getCredit() : tx.getDebit();
    curBal -= paid;
  } else if (tx.getTransactionType() == "COMMISSION_PAYOUT") {
    double payout = tx.getDebit() > 0 ? tx.getDebit() : tx.getCredit();
    curBal -= payout;
  } else if (tx.getTransactionType() == "COMMISSION_ACCRUED") {
    curBal += tx.getCredit();
  } else {
    curBal += tx.getDebit() - tx.getCredit();
  }

  // Update running balance on client
  client->setCurrentBalance(curBal);
  client->setUpdatedAt(std::time(nullptr));
  updateB2bClient(*client, actor);

  const char *sql = 
      "INSERT INTO b2b_transactions (transaction_id, b2b_client_id, order_id, transaction_type, "
      "debit, credit, running_balance, payment_method, reference_no, notes, recorded_by, created_at) "
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) return false;
  auto handle = makeStatement(stmt);

  std::string txId = tx.getTransactionId();
  if (txId.empty()) {
    txId = "TX-" + std::to_string(std::time(nullptr)) + "-" + std::to_string(rand() % 1000);
  }

  sqlite3_bind_text(stmt, 1, txId.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 2, tx.getB2bClientId());
  sqlite3_bind_text(stmt, 3, tx.getOrderId().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 4, tx.getTransactionType().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_double(stmt, 5, tx.getDebit());
  sqlite3_bind_double(stmt, 6, tx.getCredit());
  sqlite3_bind_double(stmt, 7, curBal);
  sqlite3_bind_text(stmt, 8, tx.getPaymentMethod().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 9, tx.getReferenceNo().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 10, tx.getNotes().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 11, actor.empty() ? "admin" : actor.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt, 12, tx.getCreatedAt() > 0 ? tx.getCreatedAt() : static_cast<int64_t>(std::time(nullptr)));

  if (sqlite3_step(stmt) != SQLITE_DONE) return false;
  outId = static_cast<int>(sqlite3_last_insert_rowid(db_));

  logAudit(core::AuditEntry(
      core::AuditEntry::ActionType::CREATE, core::AuditEntry::EntityType::ORDER,
      txId, actor.empty() ? "admin" : actor,
      "Recorded B2B transaction " + txId + " (" + tx.getTransactionType() + ") for client #" + std::to_string(tx.getB2bClientId())));
  return true;
}

std::vector<core::B2bTransaction> Database::getB2bTransactions(
    int b2bClientId, int64_t fromTs, int64_t toTs, int limit) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  std::vector<core::B2bTransaction> txs;
  clearError();
  if (!isOpen_) return txs;

  std::string sql = 
      "SELECT id, transaction_id, b2b_client_id, order_id, transaction_type, debit, credit, "
      "running_balance, payment_method, reference_no, notes, recorded_by, created_at "
      "FROM b2b_transactions WHERE b2b_client_id = ?";
  if (fromTs > 0) sql += " AND created_at >= ?";
  if (toTs > 0) sql += " AND created_at <= ?";
  sql += " ORDER BY created_at DESC, id DESC LIMIT ?;";

  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql.c_str(), -1, &stmt, nullptr) != SQLITE_OK) return txs;
  auto handle = makeStatement(stmt);

  int bindIdx = 1;
  sqlite3_bind_int(stmt, bindIdx++, b2bClientId);
  if (fromTs > 0) sqlite3_bind_int64(stmt, bindIdx++, fromTs);
  if (toTs > 0) sqlite3_bind_int64(stmt, bindIdx++, toTs);
  sqlite3_bind_int(stmt, bindIdx++, limit > 0 ? limit : 100);

  while (sqlite3_step(stmt) == SQLITE_ROW) {
    txs.push_back(b2bTxFromRow(stmt));
  }
  return txs;
}

bool Database::addHomeVisitBooking(const core::HomeVisitBooking &booking, int &outId, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return false;

  const char *sql = 
      "INSERT INTO home_visit_bookings (visit_code, patient_name, patient_phone, patient_address, "
      "landmark, scheduled_date, scheduled_time_slot, requested_tests, assigned_phlebotomist, "
      "visit_fee, status, order_id, notes, created_at, updated_at) "
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) return false;
  auto handle = makeStatement(stmt);

  int64_t now = static_cast<int64_t>(std::time(nullptr));
  std::string vCode = booking.getVisitCode();
  if (vCode.empty()) {
    vCode = "HV-" + std::to_string(now) + "-" + std::to_string(rand() % 1000);
  }

  sqlite3_bind_text(stmt, 1, vCode.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 2, booking.getPatientName().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 3, booking.getPatientPhone().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 4, booking.getPatientAddress().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 5, booking.getLandmark().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 6, booking.getScheduledDate().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 7, booking.getScheduledTimeSlot().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 8, booking.getRequestedTests().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 9, booking.getAssignedPhlebotomist().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_double(stmt, 10, booking.getVisitFee());
  sqlite3_bind_text(stmt, 11, booking.getStatus().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 12, booking.getOrderId().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 13, booking.getNotes().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt, 14, booking.getCreatedAt() > 0 ? booking.getCreatedAt() : now);
  sqlite3_bind_int64(stmt, 15, now);

  if (sqlite3_step(stmt) != SQLITE_DONE) return false;
  outId = static_cast<int>(sqlite3_last_insert_rowid(db_));

  logAudit(core::AuditEntry(
      core::AuditEntry::ActionType::CREATE, core::AuditEntry::EntityType::ORDER,
      vCode, actor.empty() ? "admin" : actor,
      "Booked Home Visit for patient " + booking.getPatientName() + " on " + booking.getScheduledDate()));
  return true;
}

std::unique_ptr<core::HomeVisitBooking> Database::getHomeVisitBooking(int id) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return nullptr;

  const char *sql = 
      "SELECT id, visit_code, patient_name, patient_phone, patient_address, landmark, "
      "scheduled_date, scheduled_time_slot, requested_tests, assigned_phlebotomist, visit_fee, "
      "status, order_id, notes, created_at, updated_at "
      "FROM home_visit_bookings WHERE id = ? LIMIT 1;";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) return nullptr;
  auto handle = makeStatement(stmt);
  sqlite3_bind_int(stmt, 1, id);

  if (sqlite3_step(stmt) != SQLITE_ROW) return nullptr;
  return std::make_unique<core::HomeVisitBooking>(homeVisitFromRow(stmt));
}

bool Database::updateHomeVisitBooking(const core::HomeVisitBooking &booking, const std::string &actor) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  clearError();
  if (!isOpen_) return false;

  const char *sql = 
      "UPDATE home_visit_bookings SET visit_code = ?, patient_name = ?, patient_phone = ?, "
      "patient_address = ?, landmark = ?, scheduled_date = ?, scheduled_time_slot = ?, "
      "requested_tests = ?, assigned_phlebotomist = ?, visit_fee = ?, status = ?, order_id = ?, "
      "notes = ?, updated_at = ? WHERE id = ?;";
  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) return false;
  auto handle = makeStatement(stmt);

  int64_t now = static_cast<int64_t>(std::time(nullptr));
  sqlite3_bind_text(stmt, 1, booking.getVisitCode().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 2, booking.getPatientName().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 3, booking.getPatientPhone().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 4, booking.getPatientAddress().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 5, booking.getLandmark().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 6, booking.getScheduledDate().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 7, booking.getScheduledTimeSlot().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 8, booking.getRequestedTests().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 9, booking.getAssignedPhlebotomist().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_double(stmt, 10, booking.getVisitFee());
  sqlite3_bind_text(stmt, 11, booking.getStatus().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 12, booking.getOrderId().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 13, booking.getNotes().c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt, 14, now);
  sqlite3_bind_int(stmt, 15, booking.getId());

  if (sqlite3_step(stmt) != SQLITE_DONE) return false;

  logAudit(core::AuditEntry(
      core::AuditEntry::ActionType::UPDATE, core::AuditEntry::EntityType::ORDER,
      booking.getVisitCode(), actor.empty() ? "admin" : actor,
      "Updated Home Visit " + booking.getVisitCode() + " status: " + booking.getStatus()));
  return true;
}

std::vector<core::HomeVisitBooking> Database::getHomeVisitBookings(
    const std::string &scheduledDate, const std::string &status) {
  std::lock_guard<std::recursive_mutex> _dbLock(dbMutex_);
  std::vector<core::HomeVisitBooking> bookings;
  clearError();
  if (!isOpen_) return bookings;

  std::string sql = 
      "SELECT id, visit_code, patient_name, patient_phone, patient_address, landmark, "
      "scheduled_date, scheduled_time_slot, requested_tests, assigned_phlebotomist, visit_fee, "
      "status, order_id, notes, created_at, updated_at "
      "FROM home_visit_bookings WHERE 1=1";
  if (!scheduledDate.empty()) sql += " AND scheduled_date = ?";
  if (!status.empty()) sql += " AND status = ?";
  sql += " ORDER BY scheduled_date ASC, id ASC;";

  sqlite3_stmt *stmt = nullptr;
  if (sqlite3_prepare_v2(db_, sql.c_str(), -1, &stmt, nullptr) != SQLITE_OK) return bookings;
  auto handle = makeStatement(stmt);

  int bindIdx = 1;
  if (!scheduledDate.empty()) sqlite3_bind_text(stmt, bindIdx++, scheduledDate.c_str(), -1, SQLITE_TRANSIENT);
  if (!status.empty()) sqlite3_bind_text(stmt, bindIdx++, status.c_str(), -1, SQLITE_TRANSIENT);

  while (sqlite3_step(stmt) == SQLITE_ROW) {
    bookings.push_back(homeVisitFromRow(stmt));
  }
  return bookings;
}

} // namespace db
} // namespace opensylab



