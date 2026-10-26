#include "api/ApiServer.h"

#include "utils/Fhir.h"
#include "utils/Hl7.h"
#include "utils/Logger.h"
#include "utils/BackupManager.h"
#include "utils/DataDirectoryManager.h"
#include "utils/Config.h"
#include "core/ClinicalInterpretation.h"
#include "core/ClinicalInterpretationVersion.h"
#include "core/InterpretationTemplate.h"
#include "core/LicenseManager.h"
#include <algorithm>
#include <filesystem>
#ifdef _WIN32
#include <winsock2.h>
#include <ws2tcpip.h>
#else
#include <sys/socket.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <arpa/inet.h>
#include <unistd.h>
#endif

#ifndef SHUT_RDWR
#define SHUT_RDWR 2
#endif

#ifndef MSG_NOSIGNAL
#define MSG_NOSIGNAL 0
#endif

// Fix Windows macro conflicts with our enum values
#ifdef DELETE
#undef DELETE
#endif

#include <cctype>
#include <cerrno>
#include <cstring>
#include <ctime>
#include <fstream>
#include <mutex>
#include <random>
#include <iomanip>
#ifndef _WIN32
#ifndef _WIN32
#include <netinet/in.h>
#endif
#endif
#include <nlohmann/json.hpp>
#include <sstream>
#ifndef _WIN32
#ifndef _WIN32
#include <sys/socket.h>
#endif
#endif
#include <sys/stat.h>
#include <sys/time.h>
#include <thread>
#ifndef _WIN32
#ifndef _WIN32
#include <unistd.h>
#else
#include <io.h>
#endif
#else
#include <io.h>
#endif
#include <unordered_set>
using json = nlohmann::json;

namespace opensylab {
namespace api {


namespace {

#ifdef _WIN32
#ifndef SD_BOTH
#define SD_BOTH 2
#endif
#endif

void closeClientSocket(int fd) {
  if (fd < 0) return;
#ifdef _WIN32
  shutdown(fd, SD_BOTH);
  closesocket(fd);
#else
  shutdown(fd, SHUT_RDWR);
  close(fd);
#endif
}

void closeServerSocket(int &fd) {
  if (fd >= 0) {
#ifdef _WIN32
    closesocket(fd);
#else
    shutdown(fd, SHUT_RDWR);
    close(fd);
#endif
    fd = -1;
  }
}

std::string toLower(std::string value) {
  std::transform(
      value.begin(), value.end(), value.begin(),
      [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
  return value;
}

std::string trim(const std::string &value) {
  const auto start = value.find_first_not_of(" \t\r\n");
  if (start == std::string::npos) {
    return "";
  }
  const auto end = value.find_last_not_of(" \t\r\n");
  return value.substr(start, end - start + 1);
}

std::string urlDecode(const std::string &value) {
  std::string result;
  result.reserve(value.size());
  for (size_t i = 0; i < value.size(); ++i) {
    if (value[i] == '%' && i + 2 < value.size()) {
      const std::string hex = value.substr(i + 1, 2);
      char *end = nullptr;
      const long decoded = std::strtol(hex.c_str(), &end, 16);
      if (end && *end == '\0') {
        if (decoded != 0) {
          result.push_back(static_cast<char>(decoded));
        }
        // Skip %00 (null byte) â€” do not emit it or fall through to literal
        // emission
        i += 2;
        continue;
      }
    } else if (value[i] == '+') {
      result.push_back(' ');
      continue;
    }
    result.push_back(value[i]);
  }
  return result;
}

std::unordered_map<std::string, std::string>
parseQuery(const std::string &query) {
  std::unordered_map<std::string, std::string> params;
  size_t start = 0;
  while (start < query.size()) {
    size_t end = query.find('&', start);
    if (end == std::string::npos) {
      end = query.size();
    }
    const std::string pair = query.substr(start, end - start);
    const size_t eq = pair.find('=');
    if (eq != std::string::npos) {
      const std::string key = urlDecode(pair.substr(0, eq));
      const std::string value = urlDecode(pair.substr(eq + 1));
      if (!key.empty()) {
        params[toLower(key)] = value;
      }
    } else if (!pair.empty()) {
      params[toLower(pair)] = "";
    }
    start = end + 1;
  }
  return params;
}

std::string sanitizeHeaderValue(const std::string &s) {
  std::string out;
  out.reserve(s.size());
  for (unsigned char c : s) {
    if (c != '\r' && c != '\n') {
      out += static_cast<char>(c);
    }
  }
  return out;
}

std::string statusMessage(int status) {
  switch (status) {
  case 200:
    return "OK";
  case 201:
    return "Created";
  case 204:
    return "No Content";
  case 400:
    return "Bad Request";
  case 401:
    return "Unauthorized";
  case 403:
    return "Forbidden";
  case 404:
    return "Not Found";
  case 405:
    return "Method Not Allowed";
  case 409:
    return "Conflict";
  case 422:
    return "Unprocessable Entity";
  case 429:
    return "Too Many Requests";
  case 500:
    return "Internal Server Error";
  default:
    return "Unknown";
  }
}

ApiResponse makeError(int status, const std::string &code,
                      const std::string &message, const std::string &hint) {
  ApiResponse response;
  response.status = status;
  response.body =
      json{{"error", {{"code", code}, {"message", message}, {"hint", hint}}}}
          .dump();
  return response;
}

ApiResponse makeDbErrorResponse(const std::string &message) {
  LOG_ERROR("[DB] {}", message);
  const std::string lower = toLower(message);
  if (lower.find("nicht gefunden") != std::string::npos) {
    return makeError(404, "not_found", "Record not found",
                     "The requested record does not exist.");
  }
  if (lower.find("unique constraint failed") != std::string::npos ||
      lower.find("duplicate") != std::string::npos) {
    return makeError(409, "conflict", "Duplicate record",
                     "A record with this identifier already exists.");
  }
  if (lower.find("darf nicht leer") != std::string::npos ||
      lower.find("ung\u00fcltig") != std::string::npos) {
    return makeError(400, "validation_error", "Invalid input",
                     "One or more fields contain invalid values.");
  }
  if (lower.find("letzten aktiven administrator") != std::string::npos) {
    return makeError(400, "validation_error",
                     "Operation would remove the last active administrator",
                     "At least one active administrator must remain.");
  }
  return makeError(500, "internal_error", "An internal error occurred",
                   "Please contact the system administrator.");
}

bool parseIntValue(const std::string &value, int &out) {
  try {
    size_t idx = 0;
    int parsed = std::stoi(value, &idx);
    if (idx != value.size()) {
      return false;
    }
    out = parsed;
    return true;
  } catch (...) {
    return false;
  }
}

static std::string jsonEscape(const std::string& input) {
    std::string output;
    output.reserve(input.length());
    for (char c : input) {
        if (c == '"') {
            output += "\\\"";
        } else if (c == '\\') {
            output += "\\\\";
        } else if (c == '\b') {
            output += "\\b";
        } else if (c == '\f') {
            output += "\\f";
        } else if (c == '\n') {
            output += "\\n";
        } else if (c == '\r') {
            output += "\\r";
        } else if (c == '\t') {
            output += "\\t";
        } else {
            output += c;
        }
    }
    return output;
}

bool parseDoubleValue(const std::string &value, double &out) {
  try {
    size_t idx = 0;
    double parsed = std::stod(value, &idx);
    if (idx != value.size()) {
      return false;
    }
    out = parsed;
    return true;
  } catch (...) {
    return false;
  }
}

bool parseTimeValue(const std::string &value, std::time_t &out) {
  try {
    size_t idx = 0;
    long long parsed = std::stoll(value, &idx);
    if (idx != value.size()) {
      return false;
    }
    out = static_cast<std::time_t>(parsed);
    return true;
  } catch (...) {
    return false;
  }
}

// ===== VALIDATION HELPERS =====

// Validate string length (min and max inclusive)
bool validateStringLength(const std::string &value, size_t minLen,
                          size_t maxLen, std::string &error) {
  const std::string trimmed = trim(value);

  if (trimmed.empty() && minLen > 0) {
    error = "Value cannot be empty or whitespace-only";
    return false;
  }

  if (trimmed.size() < minLen) {
    error = "Value must be at least " + std::to_string(minLen) + " characters";
    return false;
  }

  if (trimmed.size() > maxLen) {
    error = "Value must not exceed " + std::to_string(maxLen) + " characters";
    return false;
  }

  return true;
}

// Validate password strength (min 8 chars, must contain letters and numbers)
bool validatePassword(const std::string &password, std::string &error) {
  if (password.size() < 8) {
    error = "Password must be at least 8 characters";
    return false;
  }

  if (password.size() > 128) {
    error = "Password must not exceed 128 characters";
    return false;
  }

  bool hasLetter = false;
  bool hasDigit = false;

  for (char ch : password) {
    if (std::isalpha(static_cast<unsigned char>(ch))) {
      hasLetter = true;
    }
    if (std::isdigit(static_cast<unsigned char>(ch))) {
      hasDigit = true;
    }
    if (hasLetter && hasDigit) {
      break;
    }
  }

  if (!hasLetter || !hasDigit) {
    error = "Password must contain both letters and numbers";
    return false;
  }

  return true;
}

// Validate email format (basic check)
bool validateEmail(const std::string &email, std::string &error) {
  const std::string trimmed = trim(email);

  if (trimmed.size() < 5 || trimmed.size() > 255) {
    error = "Email must be between 5 and 255 characters";
    return false;
  }

  const size_t atPos = trimmed.find('@');
  if (atPos == std::string::npos || atPos == 0 || atPos == trimmed.size() - 1) {
    error = "Email must contain '@' with text before and after";
    return false;
  }

  const size_t dotPos = trimmed.find('.', atPos);
  if (dotPos == std::string::npos || dotPos == trimmed.size() - 1) {
    error = "Email must contain '.' after '@'";
    return false;
  }

  return true;
}

// Validate username format (alphanumeric + underscore only, 3-64 chars)
bool validateUsername(const std::string &username, std::string &error) {
  const std::string trimmed = trim(username);

  if (trimmed.size() < 3 || trimmed.size() > 64) {
    error = "Username must be between 3 and 64 characters";
    return false;
  }

  for (char ch : trimmed) {
    if (!std::isalnum(static_cast<unsigned char>(ch)) && ch != '_') {
      error = "Username must contain only letters, numbers, and underscores";
      return false;
    }
  }

  return true;
}

// Validate and cap limit/offset parameters (DoS protection)
constexpr int MAX_PAGINATION_LIMIT = 1000;
constexpr int MAX_PAGINATION_OFFSET = 10000000;
// 24-hour tolerance for registration_date validation (accommodates clock skew)
constexpr std::time_t kMaxFutureDateTolerance = 86400;

bool validateAndCapLimit(int &limit, std::string &error) {
  if (limit <= 0) {
    error = "Limit must be positive";
    return false;
  }

  if (limit > MAX_PAGINATION_LIMIT) {
    limit = MAX_PAGINATION_LIMIT; // Auto-cap to max
  }

  return true;
}

std::string
extractApiKey(const std::unordered_map<std::string, std::string> &headers) {
  auto it = headers.find("x-api-key");
  if (it != headers.end()) {
    return trim(it->second);
  }
  it = headers.find("authorization");
  if (it != headers.end()) {
    const std::string value = trim(it->second);
    const std::string prefix = "bearer ";
    if (value.size() > prefix.size() &&
        toLower(value.substr(0, prefix.size())) == prefix) {
      return trim(value.substr(prefix.size()));
    }
  }
  return "";
}

std::string sanitizeActor(const std::string &apiKey) {
  if (apiKey.empty()) {
    return "api-key:unknown";
  }
  const size_t keep = std::min<size_t>(6, apiKey.size());
  return "api-key:" + apiKey.substr(0, keep);
}

std::string trimLeadingNewlines(const std::string &value) {
  size_t start = 0;
  while (start < value.size() &&
         (value[start] == '\r' || value[start] == '\n')) {
    ++start;
  }
  return value.substr(start);
}

// Parse a JSON body string into an unordered_map<string,string>.
// Numbers and booleans are converted to their string representations.
// Null values and non-object inputs set ok=false.
bool parseJsonBodyToMap(const std::string &body,
                        std::unordered_map<std::string, std::string> &out,
                        std::string &parseError) {
  json j;
  try {
    j = json::parse(body);
  } catch (const json::exception &e) {
    parseError = e.what();
    return false;
  }
  if (!j.is_object()) {
    parseError = "Expected a JSON object";
    return false;
  }
  for (auto it = j.begin(); it != j.end(); ++it) {
    if (it.value().is_null())
      continue;
    std::string val;
    if (it.value().is_string()) {
      val = it.value().get<std::string>();
    } else {
      val = it.value().dump();
    }
    out[it.key()] = val;
  }
  return true;
}

} // namespace

ApiRouter::ApiRouter(std::shared_ptr<db::IDatabase> database)
    : database_(std::move(database)) {
  // Initialize JWT authentication from environment variable
  auth::JwtAuth::JwtConfig jwtConfig;

  // Load JWT secret from environment variable (check ISISLAB_JWT_SECRET, fallback to OPENSYLAB_JWT_SECRET).
  const char *envSecret = std::getenv("ISISLAB_JWT_SECRET");
  if (envSecret == nullptr || std::strlen(envSecret) < 32) {
    envSecret = std::getenv("OPENSYLAB_JWT_SECRET");
  }
  if (envSecret == nullptr || std::strlen(envSecret) < 32) {
    throw std::runtime_error(
        "ISISLAB_JWT_SECRET (or OPENSYLAB_JWT_SECRET) is not set or too short (min 32 chars). "
        "Set the environment variable before starting. "
        "Generate with: openssl rand -hex 32");
  }
  jwtConfig.secret = envSecret;

  const char *envExp = std::getenv("ISISLAB_JWT_EXPIRATION_MINUTES");
  if (envExp == nullptr || std::strlen(envExp) == 0) {
    envExp = std::getenv("OPENSYLAB_JWT_EXPIRATION_MINUTES");
  }
  int expMin = 480; // Default to 8-hour clinical shift
  if (envExp != nullptr && std::strlen(envExp) > 0) {
    try {
      int parsed = std::stoi(envExp);
      if (parsed > 0) {
        expMin = parsed;
      }
    } catch (...) {}
  }
  jwtConfig.expirationMinutes = expMin;

  const char *envIssuer = std::getenv("ISISLAB_JWT_ISSUER");
  if (envIssuer == nullptr || std::strlen(envIssuer) == 0) {
    envIssuer = std::getenv("OPENSYLAB_JWT_ISSUER");
  }
  if (envIssuer != nullptr && std::strlen(envIssuer) > 0) {
    jwtConfig.issuer = envIssuer;
  } else {
    jwtConfig.issuer = "isislab";
  }
  jwtConfig.acceptedIssuers = {jwtConfig.issuer, "isislab", "opensylab"};

  jwtAuth_ = std::make_unique<auth::JwtAuth>(jwtConfig);

  // Restore persisted token blacklist so logged-out tokens stay invalid
  // across server restarts.
  if (database_) {
    const auto persisted = database_->loadActiveBlacklistedTokens();
    std::lock_guard<std::mutex> bLock(blacklistMutex_);
    const auto now = std::chrono::steady_clock::now();
    const std::time_t wallNow = std::time(nullptr);
    for (const auto &[tok, exp] : persisted) {
      if (exp > wallNow) {
        tokenBlacklist_.emplace(tok, now + std::chrono::seconds(exp - wallNow));
      }
    }
  }
}

std::string ApiRouter::sampleToJson(const core::Sample &sample) {
  return json{{"id", sample.getId()},
              {"sample_id", sample.getSampleId()},
              {"patient_id", sample.getPatientId()},
              {"patient_name", sample.getPatientName()},
              {"description", sample.getDescription()},
              {"status", sample.getStatusString()},
              {"registration_date",
               static_cast<long long>(sample.getRegistrationDate())},
              {"updated_at", static_cast<long long>(sample.getUpdatedAt())}}
      .dump();
}

std::string ApiRouter::orderToJson(const core::Order &order) {
  return json{
      {"id", order.getId()},
      {"order_id", order.getOrderId()},
      {"sample_id", order.getSampleId()},
      {"test_type", order.getTestType()},
      {"test_definition_id", order.getTestDefinitionId()},
      {"visit_id", order.getVisitId()},
      {"patient_id", order.getPatientId()},
      {"price", order.getPrice()},
      {"discount_type", order.getDiscountType()},
      {"discount_value", order.getDiscountValue()},
      {"net_price", order.getNetPrice()},
      {"status", order.getStatusString()},
      {"priority", order.getPriorityString()},
      {"requested_date", static_cast<long long>(order.getRequestedDate())},
      {"completed_date", static_cast<long long>(order.getCompletedDate())},
      {"requested_by", order.getRequestedBy()},
      {"notes", order.getNotes()},
      {"b2b_client_id", order.getB2bClientId()},
      {"b2b_commission_amount", order.getB2bCommissionAmount()}}
      .dump();
}

std::string ApiRouter::expenseToJson(const core::Expense &expense) {
  return json{
      {"id", expense.getId()},
      {"expense_number", expense.getExpenseNumber()},
      {"category", expense.getCategory()},
      {"amount", expense.getAmount()},
      {"payment_method", expense.getPaymentMethod()},
      {"payee", expense.getPayee()},
      {"description", expense.getDescription()},
      {"receipt_ref", expense.getReceiptRef()},
      {"recorded_by", expense.getRecordedBy()},
      {"recorded_at", static_cast<long long>(expense.getRecordedAt())},
      {"status", expense.getStatus()}}
      .dump();
}


std::string userToJson(const core::User &user) {
  return json{{"id", user.getId()},
              {"username", user.getUsername()},
              {"role", user.getRoleString()},
              {"active", user.isActive()},
              {"must_change_password", user.mustChangePassword()},
              {"can_sign_clinical_reports", user.canSignClinicalReports()},
              {"clinical_title", user.getClinicalTitle()},
              {"avatar", user.getAvatar()},
              {"created_at", static_cast<long long>(user.getCreatedDate())},
              {"last_login", static_cast<long long>(user.getLastLogin())},
              {"full_name", user.getFullName()},
              {"email", user.getEmail()}}
      .dump();
}

std::string auditEntryToJson(const core::AuditEntry &entry) {
  return json{{"id", entry.getId()},
              {"action", entry.getActionString()},
              {"entity", entry.getEntityString()},
              {"entity_id", entry.getEntityId()},
              {"user", entry.getUser()},
              {"timestamp", static_cast<long long>(entry.getTimestamp())},
              {"details", entry.getDetails()}}
      .dump();
}

std::string statsToJson(const db::IDatabase::EntityStats &stats,
                        const std::string &entityType) {
  json byStatus = json::array();
  for (const auto &s : stats.byStatus) {
    byStatus.push_back({{"status", s.status}, {"count", s.count}});
  }
  return json{{"entity_type", entityType},
              {"total", stats.total},
              {"by_status", byStatus}}
      .dump();
}

ApiResponse ApiRouter::handleLogin(const ApiRequest &request) {
  // Parse JSON body
  const std::string body = trimLeadingNewlines(request.body);
  if (body.empty()) {
    return makeError(400, "validation_error", "Missing request body",
                     "Provide JSON with username and password.");
  }

  json payload;
  try {
    payload = json::parse(body);
  } catch (const json::exception &) {
    return makeError(400, "validation_error", "Invalid JSON payload",
                     "Request body is not valid JSON.");
  }

  if (!payload.is_object()) {
    return makeError(400, "validation_error", "Invalid JSON payload",
                     "Expected a JSON object.");
  }

  // Extract credentials
  const std::string username = payload.value("username", std::string{});
  const std::string password = payload.value("password", std::string{});

  if (username.empty()) {
    return makeError(400, "validation_error", "Missing username",
                     "Provide username in request body.");
  }
  // Empty string password is treated as a wrong credential, not a missing
  // field. Return 401 so all credential failures are indistinguishable to the
  // caller.
  if (password.empty()) {
    return makeError(401, "authentication_failed", "Invalid credentials",
                     "Username or password is incorrect.");
  }

  // Extract optional MFA code
  std::optional<std::string> mfaCode;
  const std::string mfaCodeStr = payload.value("mfa_code", std::string{});
  if (!mfaCodeStr.empty()) {
    mfaCode = mfaCodeStr;
  }

  // Authenticate user via database
  auto user = database_->authenticateUser(username, password, mfaCode);
  if (!user) {
    const std::string &dbError = database_->getLastError();
    // Return 403 with actionable message when MFA is required
    if (dbError.find("MFA") != std::string::npos) {
      return makeError(403, "mfa_required", "MFA code required",
                       "Provide mfa_code in request body.");
    }
    // Authentication failed - return 401
    return makeError(401, "authentication_failed", "Invalid credentials",
                     "Username or password is incorrect.");
  }

  // Generate JWT token
  std::string token;
  try {
    token = jwtAuth_->generateToken(user->getId(), user->getUsername(),
                                    user->getRoleString());
  } catch (const std::exception &e) {
    LOG_ERROR("[Auth] Token generation failed: {}", e.what());
    return makeError(500, "internal_error", "Token generation failed",
                     "Please contact the system administrator.");
  }

  // Calculate token expiration
  const int expiresIn = jwtAuth_->getConfig().expirationMinutes * 60; // seconds

  // Build response JSON
  const json response = {
      {"token", token},
      {"user",
       {{"id", user->getId()},
        {"username", user->getUsername()},
        {"role", user->getRoleString()},
        {"must_change_password", user->mustChangePassword()},
        {"full_name", user->getFullName()},
        {"avatar", user->getAvatar()},
        {"can_sign_clinical_reports", user->canSignClinicalReports()},
        {"clinical_title", user->getClinicalTitle()}}},
      {"expiresIn", expiresIn}};

  return ApiResponse{200, response.dump(), "application/json"};
}

std::optional<auth::JwtAuth::TokenPayload> ApiRouter::extractAndValidateJwt(
    const std::unordered_map<std::string, std::string> &headers) {
  // Look for Authorization header
  auto authIt = headers.find("authorization");
  if (authIt == headers.end()) {
    return std::nullopt;
  }

  // Extract Bearer token
  const std::string authValue = trim(authIt->second);
  const std::string bearerPrefix = "bearer ";

  if (authValue.size() <= bearerPrefix.size() ||
      toLower(authValue.substr(0, bearerPrefix.size())) != bearerPrefix) {
    // Not a Bearer token
    return std::nullopt;
  }

  const std::string token = trim(authValue.substr(bearerPrefix.size()));
  if (token.empty()) {
    return std::nullopt;
  }
  {
    std::lock_guard<std::mutex> lock(blacklistMutex_);
    const auto it = tokenBlacklist_.find(token);
    if (it != tokenBlacklist_.end()) {
      if (it->second > std::chrono::steady_clock::now()) {
        return std::nullopt; // token is blacklisted and not yet expired
      }
      tokenBlacklist_.erase(it); // entry has expired â€” clean it up
    }
  }

  if (database_ && database_->isTokenBlacklisted(token)) {
    return std::nullopt; // durable token blacklist check
  }

  // Validate JWT token
  return jwtAuth_->validateToken(token);
}

ApiResponse ApiRouter::handleHealth() const {
  return ApiResponse{
      200,
      json{{"status", "ok"},
           {"service", "isislab-lims"},
           {"name", "ISIS Lab Diagnostic LIMS Engine"},
           {"vendor", "ISIS Lab maintainers"},
           {"website", "https://github.com/KamalAsh0ur/isislab"},
           {"version", "1.1.0"}}
          .dump(),
      "application/json"};
}

ApiResponse ApiRouter::handleOpenApiSpec() const {
  static constexpr const char *kSpecPaths[] = {
      "docs/openapi.yaml",
      "/usr/share/isislab/openapi.yaml",
      "/usr/share/opensylab/openapi.yaml",
  };
  for (const char *specPath : kSpecPaths) {
    std::ifstream specFile(specPath);
    if (specFile.is_open()) {
      std::ostringstream buf;
      buf << specFile.rdbuf();
      return ApiResponse{200, buf.str(), "application/yaml"};
    }
  }
  return ApiResponse{404,
                     R"({"error":"OpenAPI specification file not found"})",
                     "application/json"};
}

ApiResponse ApiRouter::handleGetAudit(const RouteContext &ctx) const {
  if (ctx.effectiveRole != "ADMIN") {
    return makeError(403, "forbidden", "Admin access required",
                     "Only administrators can view audit logs.");
  }

  db::IDatabase::AuditLogFilter filter;

  auto limitIt = ctx.query.find("limit");
  if (limitIt != ctx.query.end()) {
    int limitValue = 0;
    if (!parseIntValue(limitIt->second, limitValue) || limitValue <= 0) {
      return makeError(400, "validation_error", "Invalid limit",
                       "Provide a positive integer for limit.");
    }
    std::string validationError;
    if (!validateAndCapLimit(limitValue, validationError)) {
      return makeError(400, "validation_error", "Invalid limit",
                       validationError);
    }
    filter.limit = limitValue;
  } else {
    filter.limit = MAX_PAGINATION_LIMIT;
  }

  auto userFilterIt = ctx.query.find("user");
  if (userFilterIt != ctx.query.end() && !userFilterIt->second.empty()) {
    if (userFilterIt->second.size() > 255) {
      return makeError(400, "validation_error", "user filter too long",
                       "user filter must not exceed 255 characters.");
    }
    filter.user = userFilterIt->second;
  }

  auto actionIt = ctx.query.find("action");
  if (actionIt != ctx.query.end() && !actionIt->second.empty()) {
    try {
      filter.action = core::AuditEntry::stringToAction(actionIt->second);
    } catch (...) {
      // Ignore invalid action
    }
  }

  auto entityIt = ctx.query.find("entity");
  if (entityIt != ctx.query.end() && !entityIt->second.empty()) {
    try {
      filter.entity = core::AuditEntry::stringToEntity(entityIt->second);
    } catch (...) {
      // Ignore invalid entity
    }
  }

  auto fromIt = ctx.query.find("from");
  if (fromIt != ctx.query.end()) {
    std::time_t ts{};
    if (parseTimeValue(fromIt->second, ts)) {
      filter.fromTime = ts;
    }
  }

  auto toIt = ctx.query.find("to");
  if (toIt != ctx.query.end()) {
    std::time_t ts{};
    if (parseTimeValue(toIt->second, ts)) {
      filter.toTime = ts;
    }
  }

  auto entries = database_->getAuditLogFiltered(filter);
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }

  json auditArr = json::array();
  for (const auto &e : entries) {
    auditArr.push_back(json::parse(auditEntryToJson(*e)));
  }
  return ApiResponse{200, json{{"data", auditArr}}.dump(),
                     "application/json"};
}

ApiResponse ApiRouter::handleGetStats(const RouteContext &ctx) const {
  if (ctx.effectiveRole == "CUSTOM") {
    return makeError(403, "forbidden", "Insufficient permissions",
                     "CUSTOM role cannot access aggregate statistics.");
  }
  db::IDatabase::StatsFilter filter;

  auto fromIt = ctx.query.find("from");
  if (fromIt != ctx.query.end()) {
    std::time_t ts{};
    if (parseTimeValue(fromIt->second, ts)) {
      filter.fromDate = ts;
    }
  }

  auto toIt = ctx.query.find("to");
  if (toIt != ctx.query.end()) {
    std::time_t ts{};
    if (parseTimeValue(toIt->second, ts)) {
      filter.toDate = ts;
    }
  }

  auto sampleStats = database_->getSampleStats(filter);
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }
  auto orderStats = database_->getOrderStats(filter);
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }
  auto resultStats = database_->getResultStats(filter);
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }

  auto orderPriorityStats = database_->getOrderPriorityStats();
  const int criticalCount = database_->getCriticalResultCount();
  const int lowStockCount = database_->getLowStockCount();

  json orderPriorityArr = json::array();
  for (const auto &p : orderPriorityStats) {
    orderPriorityArr.push_back({{"status", p.status}, {"count", p.count}});
  }
  const json statsOut = {
      {"samples", json::parse(statsToJson(sampleStats, "samples"))},
      {"orders", json::parse(statsToJson(orderStats, "orders"))},
      {"results", json::parse(statsToJson(resultStats, "results"))},
      {"order_priority", orderPriorityArr},
      {"critical_count", criticalCount},
      {"low_stock_count", lowStockCount}};

  return ApiResponse{200, statsOut.dump(), "application/json"};
}

ApiResponse ApiRouter::handleAuditVerify(const RouteContext &ctx) const {
  if (ctx.effectiveRole != "ADMIN") {
    return makeError(403, "forbidden", "Admin access required",
                     "Only administrators can verify the audit chain.");
  }
  std::string brokenAt;
  const bool valid = database_->verifyAuditChain(brokenAt);
  if (valid) {
    return ApiResponse{
        200,
        json{{"valid", true}, {"message", "Audit chain integrity verified"}}
            .dump(),
        "application/json"};
  }
  return ApiResponse{200,
                     json{{"valid", false},
                          {"broken_at", brokenAt},
                          {"message", "Chain integrity violation"}}
                         .dump(),
                     "application/json"};
}

ApiResponse ApiRouter::handleAuditExport(const RouteContext &ctx) const {
  if (ctx.effectiveRole != "ADMIN") {
    return makeError(403, "forbidden", "Admin access required",
                     "Only administrators can export the audit log.");
  }

  db::IDatabase::AuditLogFilter filter;
  auto fromIt = ctx.query.find("from");
  if (fromIt != ctx.query.end()) {
    std::time_t ts{};
    if (parseTimeValue(fromIt->second, ts))
      filter.fromTime = ts;
  }
  auto toIt = ctx.query.find("to");
  if (toIt != ctx.query.end()) {
    std::time_t ts{};
    if (parseTimeValue(toIt->second, ts))
      filter.toTime = ts;
  }
  auto limitIt = ctx.query.find("limit");
  if (limitIt != ctx.query.end()) {
    int lim = 0;
    if (!parseIntValue(limitIt->second, lim) || lim <= 0) {
      return makeError(400, "validation_error", "Invalid limit",
                       "Provide a positive integer limit.");
    }
    std::string capError;
    if (!validateAndCapLimit(lim, capError)) {
      return makeError(400, "validation_error", "Invalid limit", capError);
    }
    filter.limit = lim;
  } else {
    filter.limit = MAX_PAGINATION_LIMIT;
  }

  // Use mkstemp for unpredictable name â€” prevents TOCTOU/symlink attacks.
  // The file is created with 0600 permissions by mkstemp itself.
  char tmpTemplate[] = "/tmp/opensylab_audit_XXXXXX";
  const int tmpFd = ::mkstemp(tmpTemplate);
  if (tmpFd == -1) {
    return makeError(500, "internal_error", "Export failed",
                     "Could not create temporary file.");
  }
  ::close(tmpFd);
  const std::string tmpPath = tmpTemplate;

  // RAII guard: always delete the temp file when this scope exits.
  struct TmpGuard {
    const std::string &path;
    ~TmpGuard() { std::remove(path.c_str()); }
  } guard{tmpPath};

  int exportedCount = 0;
  if (!database_->exportAuditLogToCsv(tmpPath, filter, ctx.actor,
                                      exportedCount)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  std::ifstream f(tmpPath, std::ios::binary);
  if (!f.is_open()) {
    return makeError(500, "internal_error", "Export failed",
                     "Could not read export file.");
  }
  std::ostringstream buf;
  buf << f.rdbuf();

  ApiResponse csvResp{200, buf.str(), "text/csv; charset=utf-8"};
  csvResp.extraHeaders["Content-Disposition"] =
      "attachment; filename=\"audit_export.csv\"";
  return csvResp;
}

ApiResponse ApiRouter::handleHl7Import(const RouteContext &ctx) const {
  if (ctx.effectiveRole == "VIEWER" || ctx.effectiveRole == "CUSTOM") {
    return makeError(403, "forbidden", "Insufficient permissions",
                     "OPERATOR or ADMIN role required.");
  }
  const std::string hl7Body = trimLeadingNewlines(ctx.request.body);
  if (hl7Body.empty()) {
    return makeError(400, "validation_error", "Missing request body",
                     "Provide HL7 v2.5.1 message in request body.");
  }
  utils::Hl7Exchange exchange(database_);
  utils::Hl7Exchange::ImportSummary summary;
  if (!exchange.importOruR01Message(hl7Body, ctx.actor, summary)) {
    LOG_ERROR("[HL7] Import failed: {}", summary.lastError);
    return makeError(
        422, "import_error", "HL7 import failed",
        "Message could not be processed. Check server logs for details.");
  }
  return ApiResponse{200,
                     json{{"imported",
                           {{"samples", summary.samplesCreated},
                            {"orders", summary.ordersCreated},
                            {"results", summary.resultsCreated}}}}
                         .dump(),
                     "application/json"};
}

ApiResponse ApiRouter::handleHl7Export(const RouteContext &ctx) const {
  if (ctx.effectiveRole == "VIEWER" || ctx.effectiveRole == "CUSTOM") {
    return makeError(403, "forbidden", "Insufficient permissions",
                     "OPERATOR or ADMIN role required.");
  }
  const std::string pathSegment = ctx.path.substr(ctx.path.rfind('/') + 1);
  if (pathSegment.empty()) {
    return makeError(400, "validation_error", "Missing sample id",
                     "Provide sample id in URL path.");
  }
  int sampleId = 0;
  if (!parseIntValue(pathSegment, sampleId) || sampleId <= 0) {
    return makeError(400, "validation_error", "Invalid sample id",
                     "Provide numeric sample id.");
  }
  auto sample = database_->getSample(sampleId);
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }
  if (!sample) {
    return makeError(404, "not_found", "Sample not found",
                     "Verify the sample id.");
  }
  auto orders = database_->getOrdersBySampleId(sample->getSampleId());
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }
  if (orders.empty()) {
    return makeError(404, "not_found", "No orders found",
                     "Sample has no associated orders.");
  }
  const core::Order &order = *orders[0];
  auto resultPtrs = database_->getTestResultsByOrderId(
      order.getId(), std::nullopt, std::nullopt);
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }

  std::vector<core::TestResult> resultCopies;
  resultCopies.reserve(resultPtrs.size());
  for (const auto &r : resultPtrs) {
    resultCopies.push_back(*r);
  }

  utils::Hl7Exchange exchange(database_);
  std::string hl7Body =
      exchange.exportOruR01Message(*sample, order, resultCopies);
  // ISO 15189: a patient-record disclosure must be audited, like every other read.
  core::AuditEntry hl7Entry(
      core::AuditEntry::ActionType::ACCESS, core::AuditEntry::EntityType::SAMPLE,
      sample->getSampleId(), ctx.actor,
      "API HL7 export /hl7/export/" + std::to_string(sampleId));
  if (!database_->logAudit(hl7Entry)) {
    LOG_ERROR("[Audit] logAudit failed: {}", database_->getLastError());
    return makeError(500, "internal_error", "Audit log failed",
                     "Please contact the system administrator.");
  }
  return ApiResponse{200, hl7Body, "application/hl7-v2"};
}

ApiResponse ApiRouter::handleFhirImport(const RouteContext &ctx) const {
  if (ctx.effectiveRole == "VIEWER" || ctx.effectiveRole == "CUSTOM") {
    return makeError(403, "forbidden", "Insufficient permissions",
                     "OPERATOR or ADMIN role required.");
  }
  const std::string fhirBody = trimLeadingNewlines(ctx.request.body);
  if (fhirBody.empty()) {
    return makeError(400, "validation_error", "Missing request body",
                     "Provide FHIR R4 Bundle JSON in request body.");
  }
  utils::FhirExchange exchange(database_);
  utils::FhirExchange::ImportSummary summary;
  if (!exchange.importBundle(fhirBody, ctx.actor, summary)) {
    LOG_ERROR("[FHIR] Import failed: {}", summary.lastError);
    return makeError(
        422, "import_error", "FHIR import failed",
        "Bundle could not be processed. Check server logs for details.");
  }
  return ApiResponse{200,
                     json{{"imported",
                           {{"samples", summary.samplesCreated},
                            {"orders", summary.ordersCreated},
                            {"results", summary.resultsCreated}}}}
                         .dump(),
                     "application/json"};
}

ApiResponse ApiRouter::handleFhirExport(const RouteContext &ctx) const {
  if (ctx.effectiveRole == "VIEWER" || ctx.effectiveRole == "CUSTOM") {
    return makeError(403, "forbidden", "Insufficient permissions",
                     "OPERATOR or ADMIN role required.");
  }
  const std::string pathSegment = ctx.path.substr(ctx.path.rfind('/') + 1);
  if (pathSegment.empty()) {
    return makeError(400, "validation_error", "Missing sample id",
                     "Provide sample id in URL path.");
  }
  int sampleId = 0;
  if (!parseIntValue(pathSegment, sampleId) || sampleId <= 0) {
    return makeError(400, "validation_error", "Invalid sample id",
                     "Provide numeric sample id.");
  }
  auto sample = database_->getSample(sampleId);
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }
  if (!sample) {
    return makeError(404, "not_found", "Sample not found",
                     "Verify the sample id.");
  }
  auto orders = database_->getOrdersBySampleId(sample->getSampleId());
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }
  if (orders.empty()) {
    return makeError(404, "not_found", "No orders found",
                     "Sample has no associated orders.");
  }
  const core::Order &order = *orders[0];
  auto resultPtrs = database_->getTestResultsByOrderId(
      order.getId(), std::nullopt, std::nullopt);
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }

  std::vector<core::TestResult> resultCopies;
  resultCopies.reserve(resultPtrs.size());
  for (const auto &r : resultPtrs) {
    resultCopies.push_back(*r);
  }

  utils::FhirExchange exchange(database_);
  std::string fhirBody = exchange.exportBundle(*sample, order, resultCopies);
  // ISO 15189: a patient-record disclosure must be audited, like every other read.
  core::AuditEntry fhirEntry(
      core::AuditEntry::ActionType::ACCESS, core::AuditEntry::EntityType::SAMPLE,
      sample->getSampleId(), ctx.actor,
      "API FHIR export /fhir/export/" + std::to_string(sampleId));
  if (!database_->logAudit(fhirEntry)) {
    LOG_ERROR("[Audit] logAudit failed: {}", database_->getLastError());
    return makeError(500, "internal_error", "Audit log failed",
                     "Please contact the system administrator.");
  }
  return ApiResponse{200, fhirBody, "application/fhir+json"};
}

ApiResponse ApiRouter::handleMfaEnroll(const RouteContext &ctx) {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "JWT required",
                     "Use JWT authentication to enroll MFA.");
  }
  const std::string secret = database_->generateMfaSecret();
  if (secret.empty()) {
    LOG_ERROR("[MFA] Secret generation failed: {}",
              database_->getLastError());
    return makeError(500, "internal_error", "Secret generation failed",
                     "Please contact the system administrator.");
  }
  // Store server-side so verify-enrollment can retrieve it without trusting
  // the client. Reject a new request if a non-expired session already exists
  // â€” avoids confusing the user whose authenticator app was already
  // configured with the first secret.
  {
    std::lock_guard<std::mutex> lock(enrollmentMutex_);
    const auto now = std::chrono::steady_clock::now();
    auto existing = pendingEnrollments_.find(ctx.jwtPayload->userId);
    if (existing != pendingEnrollments_.end() &&
        existing->second.expiry > now) {
      return makeError(409, "conflict", "Enrollment already in progress",
                       "An active enrollment session exists. Complete it or "
                       "wait for it to expire before starting a new one.");
    }
    pendingEnrollments_[ctx.jwtPayload->userId] = {
        secret, now + std::chrono::minutes(10)};
  }
  const std::string uri =
      database_->getMfaEnrollmentUri(ctx.jwtPayload->username, secret);
  const json resp = {
      {"secret_base32", secret},
      {"otpauth_uri", uri},
      {"instructions",
       "Scan this QR code with your authenticator app, "
       "then confirm by calling POST /api/v1/auth/mfa/verify-enrollment."}};
  return ApiResponse{200, resp.dump(), "application/json"};
}

ApiResponse ApiRouter::handleMfaVerifyEnrollment(const RouteContext &ctx) {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "JWT required",
                     "Use JWT authentication to verify MFA enrollment.");
  }
  const std::string enrollBody = trimLeadingNewlines(ctx.request.body);
  if (enrollBody.empty()) {
    return makeError(400, "validation_error", "Missing request body",
                     "Provide JSON with secret_base32 and code.");
  }
  json enrollPayload;
  try {
    enrollPayload = json::parse(enrollBody);
  } catch (const json::exception &) {
    return makeError(400, "validation_error", "Invalid JSON payload",
                     "Request body is not valid JSON.");
  }
  if (!enrollPayload.is_object()) {
    return makeError(400, "validation_error", "Invalid JSON payload",
                     "Expected a JSON object.");
  }
  const std::string enrollCode = enrollPayload.value("code", std::string{});
  if (enrollCode.empty()) {
    return makeError(400, "validation_error", "Missing code",
                     "Provide the current 6-digit TOTP code.");
  }
  // Retrieve secret from server-side map â€” reject any client-supplied secret
  std::string enrollSecret;
  {
    std::lock_guard<std::mutex> lock(enrollmentMutex_);
    auto it = pendingEnrollments_.find(ctx.jwtPayload->userId);
    if (it == pendingEnrollments_.end() ||
        it->second.expiry <= std::chrono::steady_clock::now()) {
      pendingEnrollments_.erase(ctx.jwtPayload->userId);
      return makeError(
          400, "enrollment_expired", "Enrollment session expired",
          "Start enrollment again with POST /api/v1/auth/mfa/enroll.");
    }
    enrollSecret = it->second.secret;
    pendingEnrollments_.erase(it);
  }
  int64_t enrollStep = -1;
  if (!database_->verifyMfaCodeForEnrollment(enrollSecret, enrollCode,
                                             enrollStep)) {
    return makeError(400, "invalid_code", "Invalid TOTP code",
                     "The supplied code does not match the secret. "
                     "Ensure your device clock is correct and retry.");
  }
  if (!database_->setUserMfaSecret(ctx.jwtPayload->userId, enrollSecret,
                                   enrollStep)) {
    return makeDbErrorResponse(database_->getLastError());
  }
  return ApiResponse{200, R"({"message":"MFA successfully enabled"})",
                     "application/json"};
}

ApiResponse ApiRouter::handleMfaDisable(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "JWT required",
                     "Use JWT authentication to disable MFA.");
  }
  const std::string mfaDisableBody = trimLeadingNewlines(ctx.request.body);
  if (mfaDisableBody.empty()) {
    return makeError(
        400, "validation_error", "Missing request body",
        "Provide JSON with current_password to confirm MFA disable.");
  }
  std::unordered_map<std::string, std::string> mfaDisablePayload;
  std::string mfaDisableParseErr;
  if (!parseJsonBodyToMap(mfaDisableBody, mfaDisablePayload,
                          mfaDisableParseErr)) {
    return makeError(400, "validation_error", "Invalid JSON payload",
                     mfaDisableParseErr);
  }
  const auto mfaDisablePwdIt = mfaDisablePayload.find("current_password");
  if (mfaDisablePwdIt == mfaDisablePayload.end() ||
      mfaDisablePwdIt->second.empty()) {
    return makeError(400, "validation_error", "Missing current_password",
                     "Provide current_password to confirm MFA disable.");
  }
  auto mfaDisableUser = database_->getUser(ctx.jwtPayload->userId);
  if (!mfaDisableUser) {
    return makeError(404, "not_found", "User not found",
                     "User account not found.");
  }
  if (!mfaDisableUser->verifyPassword(mfaDisablePwdIt->second)) {
    return makeError(401, "unauthorized", "Invalid password",
                     "Current password is incorrect.");
  }
  if (!database_->disableUserMfa(ctx.jwtPayload->userId,
                                 ctx.jwtPayload->username)) {
    return makeDbErrorResponse(database_->getLastError());
  }
  return ApiResponse{200, R"({"message":"MFA disabled"})",
                     "application/json"};
}

ApiResponse ApiRouter::handleListUsers(const RouteContext &ctx) const {
  // Check if user is admin
  if (ctx.effectiveRole != "ADMIN") {
    return makeError(403, "forbidden", "Admin access required",
                     "Only administrators can list users.");
  }

  auto users = database_->getAllUsers();
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }

  json usersArr = json::array();
  for (const auto &u : users) {
    usersArr.push_back(json::parse(userToJson(*u)));
  }
  (void)database_->logAudit(core::AuditEntry(
      core::AuditEntry::ActionType::ACCESS,
      core::AuditEntry::EntityType::USER, "all",
      ctx.jwtPayload.has_value() ? ctx.jwtPayload->username : "unknown",
      "Admin listed all users"));
  return ApiResponse{200, json{{"data", usersArr}}.dump(),
                     "application/json"};
}

ApiResponse ApiRouter::handleGetOwnProfile(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "JWT required",
                     "Use JWT authentication to access profile.");
  }

  auto user = database_->getUser(ctx.jwtPayload->userId);
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }
  if (!user) {
    return makeError(404, "not_found", "User not found",
                     "User profile not found.");
  }

  (void)database_->logAudit(core::AuditEntry(
      core::AuditEntry::ActionType::ACCESS, core::AuditEntry::EntityType::USER,
      std::to_string(ctx.jwtPayload->userId), ctx.jwtPayload->username,
      "User accessed own profile"));
  return ApiResponse{200, "{\"data\":" + userToJson(*user) + "}",
                     "application/json"};
}

ApiResponse ApiRouter::handleCreateUser(const RouteContext &ctx) const {
  if (ctx.effectiveRole != "ADMIN") {
    return makeError(403, "forbidden", "Admin access required",
                     "Only administrators can create users.");
  }

  const std::string body = trimLeadingNewlines(ctx.request.body);
  if (body.empty()) {
    return makeError(400, "validation_error", "Missing request body",
                     "Provide JSON payload in request body.");
  }

  std::unordered_map<std::string, std::string> payload;
  std::string parseError;
  if (!parseJsonBodyToMap(body, payload, parseError)) {
    return makeError(400, "validation_error", "Invalid JSON payload",
                     parseError);
  }

  auto usernameIt = payload.find("username");
  auto passwordIt = payload.find("password");
  auto roleIt = payload.find("role");

  if (usernameIt == payload.end() || usernameIt->second.empty()) {
    return makeError(400, "validation_error", "Missing username",
                     "Provide username in request body.");
  }
  if (passwordIt == payload.end() || passwordIt->second.empty()) {
    return makeError(400, "validation_error", "Missing password",
                     "Provide password in request body.");
  }

  // Validate username format
  std::string validationError;
  if (!validateUsername(usernameIt->second, validationError)) {
    return makeError(400, "validation_error", "Invalid username",
                     validationError);
  }

  // Validate password strength
  if (!validatePassword(passwordIt->second, validationError)) {
    return makeError(400, "validation_error", "Invalid password",
                     validationError);
  }

  core::User::Role role = core::User::Role::OPERATOR; // Default
  if (roleIt != payload.end() && !roleIt->second.empty()) {
    static const std::unordered_set<std::string> kValidRoles{
        "ADMIN", "OPERATOR", "VIEWER", "CUSTOM"};
    if (kValidRoles.find(roleIt->second) == kValidRoles.end()) {
      return makeError(400, "validation_error", "Invalid role",
                       "Role must be one of: ADMIN, OPERATOR, VIEWER, CUSTOM");
    }
    role = core::User::stringToRole(roleIt->second);
  }

  core::User newUser(usernameIt->second, "", role);
  newUser.setPassword(passwordIt->second);
  newUser.setMustChangePassword(true);

  auto fullNameIt = payload.find("full_name");
  if (fullNameIt != payload.end()) {
    if (!fullNameIt->second.empty() &&
        !validateStringLength(fullNameIt->second, 1, 255, validationError)) {
      return makeError(400, "validation_error", "Invalid full_name",
                       validationError);
    }
    newUser.setFullName(fullNameIt->second);
  }
  auto emailIt = payload.find("email");
  if (emailIt != payload.end()) {
    if (!emailIt->second.empty() &&
        !validateEmail(emailIt->second, validationError)) {
      return makeError(400, "validation_error", "Invalid email",
                       validationError);
    }
    newUser.setEmail(emailIt->second);
  }
  auto activeIt = payload.find("active");
  if (activeIt != payload.end()) {
    newUser.setActive(activeIt->second == "true" || activeIt->second == "1");
  }
  auto signIt = payload.find("can_sign_clinical_reports");
  if (signIt != payload.end()) {
    newUser.setCanSignClinicalReports(signIt->second == "true" || signIt->second == "1");
  }
  auto titleIt = payload.find("clinical_title");
  if (titleIt != payload.end()) {
    newUser.setClinicalTitle(titleIt->second);
  }

  if (!database_->createUser(newUser, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  auto created = database_->getUserByUsername(newUser.getUsername());
  database_->clearError(); // Read-back failure is non-fatal; fall back to
                           // in-memory object
  const core::User &responseUser = created ? *created : newUser;
  return ApiResponse{201, "{\"data\":" + userToJson(responseUser) + "}",
                     "application/json"};
}

ApiResponse ApiRouter::handleUpdateUser(const RouteContext &ctx) const {
  const std::string userIdStr =
      urlDecode(ctx.path.substr(std::string("/api/v1/users/").size()));
  if (userIdStr.rfind("me/", 0) == 0) {
    return makeError(404, "not_found", "Unknown endpoint",
                     "The requested endpoint does not exist.");
  }

  // RBAC check before ID parsing â€” non-admins always get 403
  if (ctx.effectiveRole != "ADMIN") {
    return makeError(403, "forbidden", "Admin access required",
                     "Only administrators can update users.");
  }

  int userId = 0;
  if (!parseIntValue(userIdStr, userId) || userId <= 0) {
    return makeError(400, "validation_error", "Invalid user_id",
                     "Provide numeric user_id.");
  }

  auto existing = database_->getUser(userId);
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }
  if (!existing) {
    return makeError(404, "not_found", "User not found",
                     "Verify the user_id.");
  }

  const std::string body = trimLeadingNewlines(ctx.request.body);
  if (body.empty()) {
    return makeError(400, "validation_error", "Missing request body",
                     "Provide JSON payload in request body.");
  }

  std::unordered_map<std::string, std::string> payload;
  std::string parseError;
  if (!parseJsonBodyToMap(body, payload, parseError)) {
    return makeError(400, "validation_error", "Invalid JSON payload",
                     parseError);
  }

  core::User updated = *existing;

  auto usernameIt = payload.find("username");
  if (usernameIt != payload.end()) {
    // Validate username format
    std::string validationError;
    if (!validateUsername(usernameIt->second, validationError)) {
      return makeError(400, "validation_error", "Invalid username",
                       validationError);
    }
    updated.setUsername(usernameIt->second);
  }
  auto roleIt = payload.find("role");
  if (roleIt != payload.end() && !roleIt->second.empty()) {
    static const std::unordered_set<std::string> kValidRoles{
        "ADMIN", "OPERATOR", "VIEWER", "CUSTOM"};
    if (kValidRoles.find(roleIt->second) == kValidRoles.end()) {
      return makeError(400, "validation_error", "Invalid role",
                       "Role must be one of: ADMIN, OPERATOR, VIEWER, CUSTOM");
    }
    updated.setRole(core::User::stringToRole(roleIt->second));
  }
  auto fullNameIt = payload.find("full_name");
  if (fullNameIt != payload.end()) {
    // Validate full_name length if provided and not empty
    if (!fullNameIt->second.empty()) {
      std::string validationError;
      if (!validateStringLength(fullNameIt->second, 1, 255, validationError)) {
        return makeError(400, "validation_error", "Invalid full_name",
                         validationError);
      }
    }
    updated.setFullName(fullNameIt->second);
  }
  auto emailIt = payload.find("email");
  if (emailIt != payload.end()) {
    // Validate email format if provided and not empty
    if (!emailIt->second.empty()) {
      std::string validationError;
      if (!validateEmail(emailIt->second, validationError)) {
        return makeError(400, "validation_error", "Invalid email",
                         validationError);
      }
    }
    updated.setEmail(emailIt->second);
  }
  auto activeIt = payload.find("active");
  if (activeIt != payload.end()) {
    updated.setActive(activeIt->second == "true" || activeIt->second == "1");
  }
  auto signIt = payload.find("can_sign_clinical_reports");
  if (signIt != payload.end()) {
    updated.setCanSignClinicalReports(signIt->second == "true" || signIt->second == "1");
  }
  auto titleIt = payload.find("clinical_title");
  if (titleIt != payload.end()) {
    updated.setClinicalTitle(titleIt->second);
  }
  auto avatarIt = payload.find("avatar");
  if (avatarIt != payload.end()) {
    if (avatarIt->second.size() > 3 * 1024 * 1024) {
      return makeError(400, "validation_error", "Avatar image too large",
                       "Avatar data must be under 2MB.");
    }
    updated.setAvatar(avatarIt->second);
  }
  auto passwordIt = payload.find("password");
  const bool passwordChanged =
      passwordIt != payload.end() && !passwordIt->second.empty();
  if (passwordChanged) {
    // Validate password strength
    std::string validationError;
    if (!validatePassword(passwordIt->second, validationError)) {
      return makeError(400, "validation_error", "Invalid password",
                       validationError);
    }
    updated.setPassword(passwordIt->second);
    updated.setMustChangePassword(false);
  }

  if (!database_->updateUser(updated, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  // Re-fetch from DB so the response reflects the committed state
  // (e.g. auto-cleared must_change_password) rather than the in-memory
  // copy.
  auto refreshed = database_->getUser(updated.getId());
  const core::User &rspUser = refreshed ? *refreshed : updated;
  return ApiResponse{200, "{\"data\":" + userToJson(rspUser) + "}",
                     "application/json"};
}

ApiResponse ApiRouter::handleChangeOwnPassword(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "JWT required",
                     "Use JWT authentication to change password.");
  }

  const std::string body = trimLeadingNewlines(ctx.request.body);
  if (body.empty()) {
    return makeError(400, "validation_error", "Missing request body",
                     "Provide JSON payload in request body.");
  }

  std::unordered_map<std::string, std::string> payload;
  std::string parseError;
  if (!parseJsonBodyToMap(body, payload, parseError)) {
    return makeError(400, "validation_error", "Invalid JSON payload",
                     parseError);
  }

  auto currentPwdIt = payload.find("current_password");
  auto newPwdIt = payload.find("new_password");

  if (currentPwdIt == payload.end() || currentPwdIt->second.empty()) {
    return makeError(400, "validation_error", "Missing current_password",
                     "Provide current_password in request body.");
  }
  if (newPwdIt == payload.end() || newPwdIt->second.empty()) {
    return makeError(400, "validation_error", "Missing new_password",
                     "Provide new_password in request body.");
  }

  if (newPwdIt->second == currentPwdIt->second) {
    return makeError(400, "validation_error", "Password unchanged",
                     "New password must differ from the current password.");
  }

  // Validate new password strength
  std::string validationError;
  if (!validatePassword(newPwdIt->second, validationError)) {
    return makeError(400, "validation_error", "Invalid new_password",
                     validationError);
  }

  auto user = database_->getUser(ctx.jwtPayload->userId);
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }
  if (!user) {
    return makeError(404, "not_found", "User not found",
                     "User profile not found.");
  }

  // Verify current password
  if (!user->verifyPassword(currentPwdIt->second)) {
    return makeError(401, "unauthorized", "Invalid current password",
                     "Current password is incorrect.");
  }

  // Update password and clear forced-change flag
  user->setPassword(newPwdIt->second);
  user->setMustChangePassword(false);
  if (!database_->updateUser(*user, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  return ApiResponse{200, "{\"success\":true}", "application/json"};
}

ApiResponse ApiRouter::handleUpdateOwnAvatar(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "JWT required",
                     "Use JWT authentication to update avatar.");
  }

  const std::string body = trimLeadingNewlines(ctx.request.body);
  json bodyJson;
  try {
    bodyJson = json::parse(body);
  } catch (const std::exception &e) {
    return makeError(400, "bad_request", "Invalid JSON", e.what());
  }

  if (!bodyJson.is_object() || !bodyJson.contains("avatar") || !bodyJson["avatar"].is_string()) {
    return makeError(400, "validation_error", "Missing or invalid avatar field",
                     "Request body must be a JSON object containing a string 'avatar'.");
  }

  const std::string avatarStr = bodyJson["avatar"].get<std::string>();
  if (avatarStr.size() > 3 * 1024 * 1024) {
    return makeError(400, "validation_error", "Avatar too large",
                     "Avatar data exceeds the maximum allowed size (2MB).");
  }

  if (!database_->updateUserAvatar(ctx.jwtPayload->userId, avatarStr, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  auto user = database_->getUser(ctx.jwtPayload->userId);
  if (!user) {
    return makeError(404, "not_found", "User not found", "User not found.");
  }

  return ApiResponse{200, "{\"data\":" + userToJson(*user) + "}", "application/json"};
}

ApiResponse ApiRouter::handleDeleteUser(const RouteContext &ctx) const {
  const std::string userIdStr =
      urlDecode(ctx.path.substr(std::string("/api/v1/users/").size()));
  if (userIdStr.empty()) {
    return makeError(400, "validation_error", "Missing user_id",
                     "Provide user_id in URL path.");
  }

  // RBAC check before ID parsing â€” non-admins always get 403
  if (ctx.effectiveRole != "ADMIN") {
    return makeError(403, "forbidden", "Admin access required",
                     "Only administrators can delete users.");
  }

  int userId = 0;
  if (!parseIntValue(userIdStr, userId) || userId <= 0) {
    return makeError(400, "validation_error", "Invalid user_id",
                     "Provide numeric user_id.");
  }

  // Account deletion must be session-bound (JWT) so the self-delete guard
  // is always enforceable. API-key auth cannot identify the caller's userId.
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "JWT required",
                     "User deletion requires JWT session authentication.");
  }
  if (ctx.jwtPayload->userId == userId) {
    return makeError(400, "validation_error", "Cannot delete own account",
                     "Administrators cannot delete their own account.");
  }

  auto existing = database_->getUser(userId);
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }
  if (!existing) {
    return makeError(404, "not_found", "User not found",
                     "Verify the user_id.");
  }

  if (!database_->deleteUser(userId, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  return ApiResponse{204, "", "application/json"};
}

ApiResponse ApiRouter::handleListSamples(const RouteContext &ctx) const {
  db::IDatabase::SampleFilter filter;
  auto qIt = ctx.query.find("q");
  if (qIt != ctx.query.end()) {
    if (qIt->second.size() > 255) {
      return makeError(400, "validation_error", "Query too long",
                       "Search query must not exceed 255 characters.");
    }
    filter.query = qIt->second;
  }
  auto statusIt = ctx.query.find("status");
  if (statusIt != ctx.query.end()) {
    if (!core::Sample::isValidStatusString(statusIt->second)) {
      return makeError(
          400, "validation_error", "Invalid status",
          "Use Erfasst, In Analyse, Analysiert, Validiert, Archiviert.");
    }
    filter.status = core::Sample::statusToString(
        core::Sample::stringToStatus(statusIt->second));
  }
  auto limitIt = ctx.query.find("limit");
  if (limitIt != ctx.query.end()) {
    int limitValue = 0;
    if (!parseIntValue(limitIt->second, limitValue)) {
      return makeError(400, "validation_error", "Invalid limit",
                       "Provide integer limit.");
    }
    // Validate and cap limit to prevent DoS
    std::string validationError;
    if (!validateAndCapLimit(limitValue, validationError)) {
      return makeError(400, "validation_error", "Invalid limit",
                       validationError);
    }
    filter.limit = limitValue;
  }
  auto offsetIt = ctx.query.find("offset");
  if (offsetIt != ctx.query.end()) {
    int offsetValue = 0;
    if (!parseIntValue(offsetIt->second, offsetValue) || offsetValue < 0) {
      return makeError(400, "validation_error", "Invalid offset",
                       "Provide non-negative integer offset.");
    }
    if (offsetValue > MAX_PAGINATION_OFFSET) {
      return makeError(400, "validation_error", "Offset too large",
                       "offset must not exceed " +
                           std::to_string(MAX_PAGINATION_OFFSET) + ".");
    }
    if (!filter.limit.has_value()) {
      return makeError(400, "validation_error", "Offset requires limit",
                       "Provide limit when using offset.");
    }
    filter.offset = offsetValue;
  }
  auto fromIt = ctx.query.find("from");
  auto toIt = ctx.query.find("to");
  bool hasFrom = false;
  bool hasTo = false;

  if (fromIt != ctx.query.end()) {
    std::time_t ts{};
    if (!parseTimeValue(fromIt->second, ts)) {
      return makeError(400, "validation_error", "Invalid 'from' value",
                       "Provide Unix timestamp for from.");
    }
    filter.fromDate = ts;
    hasFrom = true;
  }
  if (toIt != ctx.query.end()) {
    std::time_t ts{};
    if (!parseTimeValue(toIt->second, ts)) {
      return makeError(400, "validation_error", "Invalid 'to' value",
                       "Provide Unix timestamp for to.");
    }
    filter.toDate = ts;
    hasTo = true;
  }
  // Validate that from <= to when both are provided
  if (hasFrom && hasTo && filter.fromDate > filter.toDate) {
    return makeError(400, "validation_error", "Invalid date range",
                     "'from' date must be less than or equal to 'to' date.");
  }

  auto samples = database_->getSamplesByFilter(filter);
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }

  int total = database_->getSamplesCount(filter);
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }
  if (total < 0) {
    total = static_cast<int>(samples.size());
  }

  json samplesArr = json::array();
  for (const auto &s : samples) {
    samplesArr.push_back(json::parse(sampleToJson(*s)));
  }
  const std::string out = json{{"data", samplesArr}, {"total", total}}.dump();

  std::ostringstream details;
  details
      << "API READ /samples"
      << "; count=" << samples.size()
      << "; q=" << (filter.query.empty() ? "any" : filter.query)
      << "; status=" << (filter.status.empty() ? "any" : filter.status)
      << "; from="
      << (filter.fromDate.has_value() ? std::to_string(*filter.fromDate)
                                      : "any")
      << "; to="
      << (filter.toDate.has_value() ? std::to_string(*filter.toDate) : "any")
      << "; limit="
      << (filter.limit.has_value() ? std::to_string(*filter.limit) : "any")
      << "; offset="
      << (filter.offset.has_value() ? std::to_string(*filter.offset) : "any");
  core::AuditEntry entry(core::AuditEntry::ActionType::ACCESS,
                         core::AuditEntry::EntityType::SAMPLE, "*", ctx.actor,
                         details.str());
  if (!database_->logAudit(entry)) {
    LOG_ERROR("[Audit] logAudit failed: {}", database_->getLastError());
    return makeError(500, "internal_error", "Audit log failed",
                     "Please contact the system administrator.");
  }

  return ApiResponse{200, out, "application/json"};
}

ApiResponse ApiRouter::handleGetSample(const RouteContext &ctx) const {
  const std::string sampleId =
      urlDecode(ctx.path.substr(std::string("/api/v1/samples/").size()));
  if (sampleId.empty()) {
    return makeError(400, "validation_error", "Missing sample_id",
                     "Provide sample_id in URL path.");
  }
  auto sample = database_->getSampleByBarcode(sampleId);
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }
  if (!sample) {
    return makeError(404, "not_found", "Sample not found",
                     "Verify the sample_id.");
  }

  core::AuditEntry entry(core::AuditEntry::ActionType::ACCESS,
                         core::AuditEntry::EntityType::SAMPLE, sampleId,
                         ctx.actor, "API READ /samples/" + sampleId);
  if (!database_->logAudit(entry)) {
    LOG_ERROR("[Audit] logAudit failed: {}", database_->getLastError());
    return makeError(500, "internal_error", "Audit log failed",
                     "Please contact the system administrator.");
  }

  return ApiResponse{200, "{\"data\":" + sampleToJson(*sample) + "}",
                     "application/json"};
}

ApiResponse ApiRouter::handleGenerateSampleBarcode(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }

  std::time_t now = std::time(nullptr);
  std::tm tm{};
#ifdef _WIN32
  gmtime_s(&tm, &now);
#else
  gmtime_r(&now, &tm);
#endif
  char dateBuf[16];
  std::strftime(dateBuf, sizeof(dateBuf), "%Y%m%d", &tm);

  std::random_device rd;
  std::mt19937 gen(rd());
  std::uniform_int_distribution<int> dist(1000, 9999);

  std::string barcode;
  for (int attempt = 0; attempt < 50; ++attempt) {
    int rnd = dist(gen);
    barcode = "SMP-" + std::string(dateBuf) + "-" + std::to_string(rnd);
    auto existing = database_->getSampleByBarcode(barcode);
    if (!existing) {
      break;
    }
  }

  return ApiResponse{200, json{{"data", {{"barcode", barcode}}}}.dump(), "application/json"};
}


ApiResponse ApiRouter::handleListOrders(const RouteContext &ctx) const {
  db::IDatabase::OrderFilter filter;
  auto statusIt = ctx.query.find("status");
  if (statusIt != ctx.query.end()) {
    if (!core::Order::isValidStatusString(statusIt->second)) {
      return makeError(
          400, "validation_error", "Invalid status",
          "Use REQUESTED, IN_PROGRESS, COMPLETED, VALIDATED, CANCELLED.");
    }
    filter.status = core::Order::statusToString(
        core::Order::stringToStatus(statusIt->second));
  }
  auto sampleIt = ctx.query.find("sample_id");
  if (sampleIt != ctx.query.end()) {
    if (sampleIt->second.size() > 64) {
      return makeError(400, "validation_error", "sample_id too long",
                       "sample_id filter must not exceed 64 characters.");
    }
    filter.sampleId = sampleIt->second;
  }
  auto priorityIt = ctx.query.find("priority");
  if (priorityIt != ctx.query.end()) {
    if (!core::Order::isValidPriorityString(priorityIt->second)) {
      return makeError(400, "validation_error", "Invalid priority",
                       "Use NORMAL, URGENT, EMERGENCY.");
    }
    filter.priority = core::Order::priorityToString(
        core::Order::stringToPriority(priorityIt->second));
  }
  auto patientIt = ctx.query.find("patient_id");
  if (patientIt != ctx.query.end()) {
    int pid = 0;
    if (parseIntValue(patientIt->second, pid) && pid > 0) {
      filter.patientId = pid;
    }
  }
  auto limitIt = ctx.query.find("limit");
  if (limitIt != ctx.query.end()) {
    int limitValue = 0;
    if (!parseIntValue(limitIt->second, limitValue)) {
      return makeError(400, "validation_error", "Invalid limit",
                       "Provide integer limit.");
    }
    // Validate and cap limit to prevent DoS
    std::string validationError;
    if (!validateAndCapLimit(limitValue, validationError)) {
      return makeError(400, "validation_error", "Invalid limit",
                       validationError);
    }
    filter.limit = limitValue;
  }
  auto offsetIt = ctx.query.find("offset");
  if (offsetIt != ctx.query.end()) {
    int offsetValue = 0;
    if (!parseIntValue(offsetIt->second, offsetValue) || offsetValue < 0) {
      return makeError(400, "validation_error", "Invalid offset",
                       "Provide non-negative integer offset.");
    }
    if (offsetValue > MAX_PAGINATION_OFFSET) {
      return makeError(400, "validation_error", "Offset too large",
                       "offset must not exceed " +
                           std::to_string(MAX_PAGINATION_OFFSET) + ".");
    }
    if (!filter.limit.has_value()) {
      return makeError(400, "validation_error", "Offset requires limit",
                       "Provide limit when using offset.");
    }
    filter.offset = offsetValue;
  }

  auto orders = database_->getOrdersByFilter(filter);
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }

  int ordersTotal = database_->getOrdersCount(filter);
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }
  if (ordersTotal < 0)
    ordersTotal = static_cast<int>(orders.size());
  json ordersArr = json::array();
  for (const auto &o : orders) {
    ordersArr.push_back(json::parse(orderToJson(*o)));
  }
  const std::string out =
      json{{"data", ordersArr}, {"total", ordersTotal}}.dump();

  std::ostringstream details;
  details
      << "API READ /orders"
      << "; count=" << orders.size()
      << "; status=" << (filter.status.empty() ? "any" : filter.status)
      << "; sample_id=" << (filter.sampleId.empty() ? "any" : filter.sampleId)
      << "; priority=" << (filter.priority.empty() ? "any" : filter.priority)
      << "; limit="
      << (filter.limit.has_value() ? std::to_string(*filter.limit) : "any")
      << "; offset="
      << (filter.offset.has_value() ? std::to_string(*filter.offset) : "any");
  core::AuditEntry entry(core::AuditEntry::ActionType::ACCESS,
                         core::AuditEntry::EntityType::ORDER, "*", ctx.actor,
                         details.str());
  if (!database_->logAudit(entry)) {
    LOG_ERROR("[Audit] logAudit failed: {}", database_->getLastError());
    return makeError(500, "internal_error", "Audit log failed",
                     "Please contact the system administrator.");
  }

  return ApiResponse{200, out, "application/json"};
}

ApiResponse ApiRouter::handleGetOrder(const RouteContext &ctx) const {
  const std::string orderId =
      urlDecode(ctx.path.substr(std::string("/api/v1/orders/").size()));
  if (orderId.empty()) {
    return makeError(400, "validation_error", "Missing order_id",
                     "Provide order_id in URL path.");
  }
  std::unique_ptr<core::Order> order;
  int numericId = 0;
  if (parseIntValue(orderId, numericId) && numericId > 0) {
    order = database_->getOrder(numericId);
  }
  if (!order) {
    database_->clearError();
    order = database_->getOrderByOrderId(orderId);
  }
  if (database_->hasError() && !order) {
    return makeDbErrorResponse(database_->getLastError());
  }
  if (!order) {
    return makeError(404, "not_found", "Order not found",
                     "Verify the order_id.");
  }

  core::AuditEntry entry(core::AuditEntry::ActionType::ACCESS,
                         core::AuditEntry::EntityType::ORDER, orderId, ctx.actor,
                         "API READ /orders/" + orderId);
  if (!database_->logAudit(entry)) {
    LOG_ERROR("[Audit] logAudit failed: {}", database_->getLastError());
    return makeError(500, "internal_error", "Audit log failed",
                     "Please contact the system administrator.");
  }

  return ApiResponse{200, "{\"data\":" + orderToJson(*order) + "}",
                     "application/json"};
}

ApiResponse ApiRouter::handleGetOrderReceipt(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }

  // Path is /api/v1/orders/<orderId>/receipt
  const std::string prefix = "/api/v1/orders/";
  const std::string suffix = "/receipt";
  auto startPos = ctx.path.find(prefix);
  auto endPos = ctx.path.find(suffix);
  if (startPos == std::string::npos || endPos == std::string::npos || endPos <= startPos + prefix.size()) {
    return makeError(400, "validation_error", "Invalid URL path", "Expected /api/v1/orders/{order_id}/receipt");
  }

  const std::string orderId = urlDecode(ctx.path.substr(startPos + prefix.size(), endPos - (startPos + prefix.size())));
  if (orderId.empty()) {
    return makeError(400, "validation_error", "Missing order_id", "Provide order_id in URL path.");
  }

  std::unique_ptr<core::Order> order;
  int numericId = 0;
  if (parseIntValue(orderId, numericId) && numericId > 0) {
    order = database_->getOrder(numericId);
  }
  if (!order) {
    database_->clearError();
    order = database_->getOrderByOrderId(orderId);
  }
  if (!order) {
    return makeError(404, "not_found", "Order not found", "Verify the order_id.");
  }

  // Patient details
  std::unique_ptr<core::Patient> patient;
  if (order->getPatientId() > 0) {
    patient = database_->getPatient(order->getPatientId());
  } else if (!order->getSampleId().empty()) {
    auto sample = database_->getSampleByBarcode(order->getSampleId());
    if (sample && !sample->getPatientId().empty()) {
      auto matches = database_->searchPatients(sample->getPatientId());
      if (!matches.empty()) {
        patient = std::move(matches.front());
      }
    }
  }

  // Itemized test(s)
  nlohmann::json testsArr = nlohmann::json::array();
  if (order->getTestDefinitionId() > 0) {
    auto td = database_->getTestDefinition(order->getTestDefinitionId());
    nlohmann::json t;
    t["test_code"] = td ? td->getTestCode() : "";
    t["name_en"] = td ? td->getNameEn() : order->getTestType();
    t["name_ar"] = td ? td->getNameAr() : "";
    t["department"] = td ? td->getDepartment() : "";
    t["price"] = order->getPrice();
    t["quantity"] = 1;
    t["line_total"] = order->getPrice();
    testsArr.push_back(t);
  } else {
    nlohmann::json t;
    t["test_code"] = "";
    t["name_en"] = order->getTestType();
    t["name_ar"] = "";
    t["department"] = "";
    t["price"] = order->getPrice();
    t["quantity"] = 1;
    t["line_total"] = order->getPrice();
    testsArr.push_back(t);
  }

  // Linked invoice & payment records
  const std::string invNumber = "INV-" + order->getOrderId();
  auto invoice = database_->getInvoiceByNumber(invNumber);
  if (!invoice) {
    core::Invoice inv;
    inv.setInvoiceNumber(invNumber);
    inv.setVisitId(order->getVisitId() > 0 ? order->getVisitId() : 1);
    inv.setSubtotal(order->getPrice());
    inv.setDiscountType(core::Invoice::stringToDiscountType(order->getDiscountType()));
    inv.setDiscountValue(order->getDiscountValue());
    inv.setPaid(0.0);
    inv.setStatus(order->getNetPrice() > 0.0 ? core::Invoice::Status::UNPAID : core::Invoice::Status::PAID);
    inv.setCreatedAt(order->getRequestedDate() > 0 ? order->getRequestedDate() : std::time(nullptr));
    database_->createInvoice(inv, ctx.actor);
    invoice = database_->getInvoiceByNumber(invNumber);
  }

  nlohmann::json paymentsArr = nlohmann::json::array();
  if (invoice) {
    auto payments = database_->getPaymentsByInvoice(invoice->getId());
    for (const auto &p : payments) {
      nlohmann::json pj;
      pj["id"] = p->getId();
      pj["amount"] = p->getAmount();
      pj["method"] = p->getMethodString();
      pj["reference"] = p->getReference();
      pj["created_by"] = p->getCreatedBy();
      pj["created_at"] = static_cast<long long>(p->getCreatedAt());
      pj["notes"] = p->getNotes();
      paymentsArr.push_back(pj);
    }
  }

  double subtotal = invoice ? invoice->getSubtotal() : order->getPrice();
  std::string discType = invoice ? invoice->getDiscountTypeString() : order->getDiscountType();
  double discVal = invoice ? invoice->getDiscountValue() : order->getDiscountValue();
  double netTotal = invoice ? invoice->getNetTotal() : order->getNetPrice();
  double paid = invoice ? invoice->getPaid() : 0.0;
  double balance = invoice ? invoice->getBalance() : netTotal;
  std::string paymentStatus = invoice ? invoice->getStatusString() : (netTotal > 0.0 ? "UNPAID" : "PAID");

  nlohmann::json resp;
  resp["receipt_number"] = "REC-" + order->getOrderId();
  resp["invoice_number"] = invNumber;
  resp["receipt_date"] = static_cast<long long>(std::time(nullptr));

  nlohmann::json orderJson;
  orderJson["id"] = order->getId();
  orderJson["order_id"] = order->getOrderId();
  orderJson["sample_id"] = order->getSampleId();
  orderJson["test_type"] = order->getTestType();
  orderJson["status"] = order->getStatusString();
  orderJson["priority"] = order->getPriorityString();
  orderJson["requested_date"] = static_cast<long long>(order->getRequestedDate());
  orderJson["requested_by"] = order->getRequestedBy();
  orderJson["notes"] = order->getNotes();
  resp["order"] = orderJson;

  nlohmann::json patJson;
  patJson["patient_id"] = patient ? patient->getPatientId() : "";
  patJson["name_ar"] = patient ? patient->getNameAr() : "";
  patJson["name_en"] = patient ? patient->getNameEn() : "";
  patJson["phone"] = patient ? patient->getPhone() : "";
  patJson["date_of_birth"] = patient ? patient->getDateOfBirth() : "";
  patJson["sex"] = patient ? core::Patient::sexToString(patient->getSex()) : "";
  patJson["address"] = patient ? patient->getAddress() : "";
  resp["patient"] = patJson;

  resp["tests"] = testsArr;

  nlohmann::json finJson;
  finJson["subtotal"] = subtotal;
  finJson["discount_type"] = discType;
  finJson["discount_value"] = discVal;
  finJson["discount_amount"] = std::max(0.0, subtotal - netTotal);
  finJson["net_total"] = netTotal;
  finJson["paid"] = paid;
  finJson["balance"] = balance;
  finJson["payment_status"] = paymentStatus;
  resp["financials"] = finJson;

  resp["payments"] = paymentsArr;

  core::AuditEntry audit(core::AuditEntry::ActionType::ACCESS,
                         core::AuditEntry::EntityType::ORDER, order->getOrderId(),
                         ctx.actor, "Patient order receipt generated for order #" + order->getOrderId());
  database_->logAudit(audit);

  return ApiResponse{200, resp.dump(), "application/json"};
}

ApiResponse ApiRouter::handleRecordOrderPayment(
    const RouteContext &ctx,
    std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  if (ctx.effectiveRole != "ADMIN" && ctx.effectiveRole != "OPERATOR") {
    return makeError(403, "forbidden", "Forbidden", "Only operators and administrators can record payments.");
  }

  const std::string prefix = "/api/v1/orders/";
  const std::string suffix = "/payments";
  auto startPos = ctx.path.find(prefix);
  auto endPos = ctx.path.find(suffix);
  if (startPos == std::string::npos || endPos == std::string::npos || endPos <= startPos + prefix.size()) {
    return makeError(400, "validation_error", "Invalid URL path", "Expected /api/v1/orders/{order_id}/payments");
  }

  const std::string orderId = urlDecode(ctx.path.substr(startPos + prefix.size(), endPos - (startPos + prefix.size())));
  if (orderId.empty()) {
    return makeError(400, "validation_error", "Missing order_id", "Provide order_id in URL path.");
  }

  auto order = database_->getOrderByOrderId(orderId);
  if (!order) {
    int numericId = 0;
    if (parseIntValue(orderId, numericId) && numericId > 0) {
      order = database_->getOrder(numericId);
    }
  }
  if (!order) {
    return makeError(404, "not_found", "Order not found", "Verify order_id.");
  }

  double amount = 0.0;
  if (payload.count("amount")) {
    try {
      amount = std::stod(payload.at("amount"));
    } catch (...) {
      return makeError(400, "validation_error", "Invalid amount", "Amount must be a valid number.");
    }
  }
  if (amount <= 0.0) {
    return makeError(400, "validation_error", "Invalid amount", "Amount must be greater than zero.");
  }

  std::string method = payload.count("method") ? payload.at("method") : "CASH";
  std::string reference = payload.count("reference") ? payload.at("reference") : "";
  std::string notes = payload.count("notes") ? payload.at("notes") : "";

  const std::string invNumber = "INV-" + order->getOrderId();
  auto invoice = database_->getInvoiceByNumber(invNumber);
  if (!invoice) {
    core::Invoice inv;
    inv.setInvoiceNumber(invNumber);
    inv.setVisitId(order->getVisitId() > 0 ? order->getVisitId() : 1);
    inv.setSubtotal(order->getPrice());
    inv.setDiscountType(core::Invoice::stringToDiscountType(order->getDiscountType()));
    inv.setDiscountValue(order->getDiscountValue());
    inv.setPaid(0.0);
    inv.setStatus(order->getNetPrice() > 0.0 ? core::Invoice::Status::UNPAID : core::Invoice::Status::PAID);
    inv.setCreatedAt(order->getRequestedDate() > 0 ? order->getRequestedDate() : std::time(nullptr));
    database_->createInvoice(inv, ctx.actor);
    invoice = database_->getInvoiceByNumber(invNumber);
  }

  if (!invoice) {
    return makeError(500, "internal_error", "Failed to retrieve invoice for order", "");
  }

  core::Payment payment;
  payment.setInvoiceId(invoice->getId());
  payment.setAmount(amount);
  payment.setMethod(core::Payment::stringToMethod(method));
  payment.setReference(reference);
  payment.setNotes(notes);
  payment.setCreatedBy(ctx.actor);
  payment.setCreatedAt(std::time(nullptr));

  if (!database_->createPayment(payment, ctx.actor)) {
    return makeError(500, "internal_error", "Failed to record payment", database_->getLastError());
  }

  invoice = database_->getInvoice(invoice->getId());

  nlohmann::json resp;
  resp["status"] = "success";
  resp["message"] = "Payment recorded successfully";
  resp["order_id"] = order->getOrderId();
  resp["amount"] = amount;
  resp["paid"] = invoice ? invoice->getPaid() : amount;
  resp["balance"] = invoice ? invoice->getBalance() : 0.0;
  resp["payment_status"] = invoice ? invoice->getStatusString() : "PAID";

  return ApiResponse{200, resp.dump(), "application/json"};
}

ApiResponse ApiRouter::handleListResults(const RouteContext &ctx) const {
  std::vector<std::unique_ptr<core::TestResult>> results;
  std::optional<int> limit;
  std::optional<int> offset;
  auto limitIt = ctx.query.find("limit");
  if (limitIt != ctx.query.end()) {
    int limitValue = 0;
    if (!parseIntValue(limitIt->second, limitValue)) {
      return makeError(400, "validation_error", "Invalid limit",
                       "Provide integer limit.");
    }
    // Validate and cap limit to prevent DoS
    std::string validationError;
    if (!validateAndCapLimit(limitValue, validationError)) {
      return makeError(400, "validation_error", "Invalid limit",
                       validationError);
    }
    limit = limitValue;
  }
  auto offsetIt = ctx.query.find("offset");
  if (offsetIt != ctx.query.end()) {
    int offsetValue = 0;
    if (!parseIntValue(offsetIt->second, offsetValue) || offsetValue < 0) {
      return makeError(400, "validation_error", "Invalid offset",
                       "Provide non-negative integer offset.");
    }
    if (offsetValue > MAX_PAGINATION_OFFSET) {
      return makeError(400, "validation_error", "Offset too large",
                       "offset must not exceed " +
                           std::to_string(MAX_PAGINATION_OFFSET) + ".");
    }
    if (!limit.has_value()) {
      return makeError(400, "validation_error", "Offset requires limit",
                       "Provide limit when using offset.");
    }
    offset = offsetValue;
  }
  // Parse optional status and flag filters
  std::string statusFilter;
  std::string flagFilter;
  static const std::unordered_set<std::string> kValidResultStatuses{
      "PENDING", "ENTERED", "VALIDATED", "REJECTED", "REPEATED"};
  static const std::unordered_set<std::string> kValidResultFlags{
      "NORMAL", "LOW", "HIGH", "CRITICAL", "UNDEFINED"};
  auto statusResultIt = ctx.query.find("status");
  if (statusResultIt != ctx.query.end() && !statusResultIt->second.empty()) {
    if (kValidResultStatuses.find(statusResultIt->second) ==
        kValidResultStatuses.end()) {
      return makeError(400, "validation_error", "Invalid status",
                       "status must be one of: PENDING, ENTERED, VALIDATED, "
                       "REJECTED, REPEATED");
    }
    statusFilter = statusResultIt->second;
  }

  auto flagResultIt = ctx.query.find("flag");
  if (flagResultIt != ctx.query.end() && !flagResultIt->second.empty()) {
    if (kValidResultFlags.find(flagResultIt->second) ==
        kValidResultFlags.end()) {
      return makeError(
          400, "validation_error", "Invalid flag",
          "flag must be one of: NORMAL, LOW, HIGH, CRITICAL, UNDEFINED");
    }
    flagFilter = flagResultIt->second;
  }

  std::optional<int> resultsOrderIdFilter;
  auto orderIt = ctx.query.find("order_id");
  // When in-memory filters are active, fetch a capped window then filter.
  // Cap prevents unbounded table scans into RAM on large result sets.
  constexpr int kMemFilterFetchCap = 10000;
  bool hasMemFilter = !statusFilter.empty() || !flagFilter.empty();
  std::optional<int> effectiveLimit = limit;
  if (!effectiveLimit.has_value() && orderIt == ctx.query.end()) {
    effectiveLimit = 100;
  }
  std::optional<int> dbLimit =
      hasMemFilter ? std::make_optional(kMemFilterFetchCap) : effectiveLimit;
  std::optional<int> dbOffset = hasMemFilter ? std::make_optional(0) : offset;
  if (orderIt != ctx.query.end()) {
    int orderId = 0;
    if (!parseIntValue(orderIt->second, orderId) || orderId <= 0) {
      auto ord = database_->getOrderByOrderId(orderIt->second);
      if (ord) {
        orderId = ord->getId();
      } else {
        return makeError(400, "validation_error", "Invalid order_id",
                         "Provide numeric order_id or valid order code.");
      }
    }
    results = database_->getTestResultsByOrderId(orderId, dbLimit, dbOffset);
    resultsOrderIdFilter = orderId;
  } else {
    results = database_->getAllTestResults(dbLimit, dbOffset);
  }

  // Apply status filter in-memory if provided
  if (!statusFilter.empty()) {
    std::vector<std::unique_ptr<core::TestResult>> filtered;
    for (auto &r : results) {
      if (r->getStatusString() == statusFilter) {
        filtered.push_back(std::move(r));
      }
    }
    results = std::move(filtered);
  }
  // Apply flag filter in-memory if provided
  if (!flagFilter.empty()) {
    std::vector<std::unique_ptr<core::TestResult>> filtered;
    for (auto &r : results) {
      if (r->getFlagString() == flagFilter) {
        filtered.push_back(std::move(r));
      }
    }
    results = std::move(filtered);
  }

  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }

  // Total is now accurate: either filtered count (hasMem) or DB count (no
  // filter)
  int resultsTotal =
      hasMemFilter ? static_cast<int>(results.size())
                   : database_->getTestResultsCount(resultsOrderIdFilter);
  if (!hasMemFilter && database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }
  // When in-memory filters ran (no DB limit/offset), apply pagination now
  if (hasMemFilter && (limit.has_value() || offset.has_value())) {
    int startIdx = offset.value_or(0);
    int endIdx =
        limit.has_value()
            ? std::min(startIdx + *limit, static_cast<int>(results.size()))
            : static_cast<int>(results.size());
    if (startIdx < static_cast<int>(results.size())) {
      std::vector<std::unique_ptr<core::TestResult>> paged;
      for (int pi = startIdx; pi < endIdx; ++pi) {
        paged.push_back(std::move(results[static_cast<size_t>(pi)]));
      }
      results = std::move(paged);
    } else {
      results.clear();
    }
  }
  std::unordered_map<int, std::string> orderIdCache;
  for (const auto &r : results) {
    const int oid = r->getOrderId();
    if (orderIdCache.find(oid) == orderIdCache.end()) {
      auto ord = database_->getOrder(oid);
      if (ord) {
        orderIdCache[oid] = ord->getOrderId();
      }
    }
  }
  if (resultsTotal < 0)
    resultsTotal = static_cast<int>(results.size());
  json resultsArr = json::array();
  for (const auto &r : results) {
    const auto cit = orderIdCache.find(r->getOrderId());
    const std::string &oidStr =
        (cit != orderIdCache.end()) ? cit->second : "";
    resultsArr.push_back(json::parse(resultToJson(*r, oidStr)));
  }
  const std::string out =
      json{{"data", resultsArr}, {"total", resultsTotal}}.dump();

  std::ostringstream details;
  details << "API READ /results"
          << "; count=" << results.size() << "; order_id="
          << (orderIt != ctx.query.end() ? orderIt->second : "any") << "; limit="
          << (limit.has_value() ? std::to_string(*limit) : "any")
          << "; offset="
          << (offset.has_value() ? std::to_string(*offset) : "any");
  core::AuditEntry entry(core::AuditEntry::ActionType::ACCESS,
                         core::AuditEntry::EntityType::RESULT, "*", ctx.actor,
                         details.str());
  if (!database_->logAudit(entry)) {
    LOG_ERROR("[Audit] logAudit failed: {}", database_->getLastError());
    return makeError(500, "internal_error", "Audit log failed",
                     "Please contact the system administrator.");
  }

  return ApiResponse{200, out, "application/json"};
}


ApiResponse ApiRouter::handleCreateSample(
    const RouteContext &ctx,
    std::unordered_map<std::string, std::string> &payload) const {
  if (payload.find("sample_id") == payload.end() ||
      payload["sample_id"].empty()) {
    return makeError(400, "validation_error", "Missing sample_id",
                     "Provide sample_id in request body.");
  }
  if (payload.find("patient_id") == payload.end() ||
      payload["patient_id"].empty()) {
    return makeError(400, "validation_error", "Missing patient_id",
                     "Provide patient_id in request body.");
  }

  // Validate sample_id and patient_id length
  std::string validationError;
  if (!validateStringLength(payload["sample_id"], 1, 64, validationError)) {
    return makeError(400, "validation_error", "Invalid sample_id",
                     validationError);
  }
  if (!validateStringLength(payload["patient_id"], 1, 64, validationError)) {
    return makeError(400, "validation_error", "Invalid patient_id",
                     validationError);
  }

  core::Sample sample(payload["sample_id"], payload["patient_id"]);
  auto nameIt = payload.find("patient_name");
  if (nameIt != payload.end()) {
    // Validate patient_name length if provided
    if (!nameIt->second.empty() &&
        !validateStringLength(nameIt->second, 1, 255, validationError)) {
      return makeError(400, "validation_error", "Invalid patient_name",
                       validationError);
    }
    sample.setPatientName(nameIt->second);
  }
  auto descIt = payload.find("description");
  if (descIt != payload.end()) {
    // Validate description length if provided
    if (!descIt->second.empty() &&
        !validateStringLength(descIt->second, 1, 5000, validationError)) {
      return makeError(400, "validation_error", "Invalid description",
                       validationError);
    }
    sample.setDescription(descIt->second);
  }
  auto statusIt = payload.find("status");
  if (statusIt != payload.end() && !statusIt->second.empty()) {
    try {
      sample.setStatus(core::Sample::stringToStatus(statusIt->second));
    } catch (const std::exception &e) {
      return makeError(400, "validation_error", "Invalid status", e.what());
    }
  }
  auto regIt = payload.find("registration_date");
  if (regIt != payload.end() && !regIt->second.empty()) {
    std::time_t ts{};
    if (!parseTimeValue(regIt->second, ts)) {
      return makeError(400, "validation_error", "Invalid registration_date",
                       "Provide Unix timestamp for registration_date.");
    }
    if (ts <= 0 || ts > std::time(nullptr) + kMaxFutureDateTolerance) {
      return makeError(400, "validation_error", "Invalid registration_date",
                       "registration_date must not be in the future.");
    }
    sample.setRegistrationDate(ts);
  }

  if (!database_->createSample(sample, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  auto created = database_->getSampleByBarcode(sample.getSampleId());
  database_->clearError(); // Read-back failure is non-fatal; fall back to
                           // in-memory object
  const core::Sample &responseSample = created ? *created : sample;
  return ApiResponse{201, "{\"data\":" + sampleToJson(responseSample) + "}",
                     "application/json"};
}

ApiResponse ApiRouter::handleCreateOrder(
    const RouteContext &ctx,
    std::unordered_map<std::string, std::string> &payload) const {
  if (payload.find("order_id") == payload.end() ||
      payload["order_id"].empty()) {
    return makeError(400, "validation_error", "Missing order_id",
                     "Provide order_id in request body.");
  }
  if (payload.find("sample_id") == payload.end() ||
      payload["sample_id"].empty()) {
    return makeError(400, "validation_error", "Missing sample_id",
                     "Provide sample_id in request body.");
  }
  if (payload.find("test_type") == payload.end() ||
      payload["test_type"].empty()) {
    return makeError(400, "validation_error", "Missing test_type",
                     "Provide test_type in request body.");
  }

  // Validate required field lengths
  std::string validationError;
  if (!validateStringLength(payload["order_id"], 1, 64, validationError)) {
    return makeError(400, "validation_error", "Invalid order_id",
                     validationError);
  }
  if (!validateStringLength(payload["sample_id"], 1, 64, validationError)) {
    return makeError(400, "validation_error", "Invalid sample_id",
                     validationError);
  }
  // Validate sample_id references an existing sample
  auto sampleRef = database_->getSampleByBarcode(payload["sample_id"]);
  if (!sampleRef) {
    return makeError(422, "unprocessable_entity", "Sample not found",
                     "The provided sample_id does not exist.");
  }
  if (!validateStringLength(payload["test_type"], 1, 255, validationError)) {
    return makeError(400, "validation_error", "Invalid test_type",
                     validationError);
  }

  core::Order order(payload["order_id"], payload["sample_id"],
                    payload["test_type"]);
  auto statusIt = payload.find("status");
  if (statusIt != payload.end() && !statusIt->second.empty()) {
    try {
      order.setStatus(core::Order::stringToStatus(statusIt->second));
    } catch (const std::exception &e) {
      return makeError(400, "validation_error", "Invalid status", e.what());
    }
  }
  auto priorityIt = payload.find("priority");
  if (priorityIt != payload.end() && !priorityIt->second.empty()) {
    try {
      order.setPriority(core::Order::stringToPriority(priorityIt->second));
    } catch (const std::exception &e) {
      return makeError(400, "validation_error", "Invalid priority", e.what());
    }
  }
  auto requestedIt = payload.find("requested_date");
  if (requestedIt != payload.end() && !requestedIt->second.empty()) {
    std::time_t ts{};
    if (!parseTimeValue(requestedIt->second, ts)) {
      return makeError(400, "validation_error", "Invalid requested_date",
                       "Provide Unix timestamp for requested_date.");
    }
    order.setRequestedDate(ts);
  }
  auto completedIt = payload.find("completed_date");
  if (completedIt != payload.end() && !completedIt->second.empty()) {
    std::time_t ts{};
    if (!parseTimeValue(completedIt->second, ts)) {
      return makeError(400, "validation_error", "Invalid completed_date",
                       "Provide Unix timestamp for completed_date.");
    }
    order.setCompletedDate(ts);
  }
  auto requesterIt = payload.find("requested_by");
  if (requesterIt != payload.end()) {
    // Validate requested_by length if provided
    if (!requesterIt->second.empty() &&
        !validateStringLength(requesterIt->second, 1, 255, validationError)) {
      return makeError(400, "validation_error", "Invalid requested_by",
                       validationError);
    }
    order.setRequestedBy(requesterIt->second);
  }
  auto notesIt = payload.find("notes");
  if (notesIt != payload.end()) {
    // Validate notes length if provided
    if (!notesIt->second.empty() &&
        !validateStringLength(notesIt->second, 1, 5000, validationError)) {
      return makeError(400, "validation_error", "Invalid notes",
                       validationError);
    }
    order.setNotes(notesIt->second);
  }

  if (payload.count("test_definition_id") && !payload["test_definition_id"].empty()) {
    try { order.setTestDefinitionId(std::stoi(payload["test_definition_id"])); } catch (...) {}
  }
  if (payload.count("visit_id") && !payload["visit_id"].empty()) {
    try { order.setVisitId(std::stoi(payload["visit_id"])); } catch (...) {}
  }
  if (payload.count("patient_id") && !payload["patient_id"].empty()) {
    try { order.setPatientId(std::stoi(payload["patient_id"])); } catch (...) {}
  }
  if (payload.count("price") && !payload["price"].empty()) {
    try { order.setPrice(std::stod(payload["price"])); } catch (...) {}
  }
  if (payload.count("discount_type") && !payload["discount_type"].empty()) {
    order.setDiscountType(payload["discount_type"]);
  }
  if (payload.count("discount_value") && !payload["discount_value"].empty()) {
    try { order.setDiscountValue(std::stod(payload["discount_value"])); } catch (...) {}
  }
  if (payload.count("net_price") && !payload["net_price"].empty()) {
    try { order.setNetPrice(std::stod(payload["net_price"])); } catch (...) {}
  } else {
    order.calculateNetPrice();
  }
  if (payload.count("b2b_client_id") && !payload["b2b_client_id"].empty()) {
    try { order.setB2bClientId(std::stoi(payload["b2b_client_id"])); } catch (...) {}
  }
  if (payload.count("b2b_commission_amount") && !payload["b2b_commission_amount"].empty()) {
    try { order.setB2bCommissionAmount(std::stod(payload["b2b_commission_amount"])); } catch (...) {}
  }

  if (!database_->createOrder(order, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  auto created = database_->getOrderByOrderId(order.getOrderId());
  database_->clearError(); // Read-back failure is non-fatal; fall back to
                           // in-memory object
  const core::Order &responseOrder = created ? *created : order;
  return ApiResponse{201, "{\"data\":" + orderToJson(responseOrder) + "}",
                     "application/json"};
}


ApiResponse ApiRouter::handleUpdateSample(
    const RouteContext &ctx,
    const std::unordered_map<std::string, std::string> &payload) const {
  const std::string sampleId =
      urlDecode(ctx.path.substr(std::string("/api/v1/samples/").size()));
  if (sampleId.empty()) {
    return makeError(400, "validation_error", "Missing sample_id",
                     "Provide sample_id in URL path.");
  }
  if (sampleId.size() > 64) {
    return makeError(400, "validation_error", "Invalid sample_id",
                     "sample_id must not exceed 64 characters.");
  }
  auto existing = database_->getSampleByBarcode(sampleId);
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }
  if (!existing) {
    return makeError(404, "not_found", "Sample not found",
                     "Verify the sample_id.");
  }

  // Immutability guard: VALIDATED and ARCHIVED samples cannot be edited
  {
    const auto s = existing->getStatus();
    if (s == core::Sample::Status::VALIDATED ||
        s == core::Sample::Status::ARCHIVED) {
      return makeError(
          409, "conflict", "Sample is immutable",
          "VALIDATED and ARCHIVED samples cannot be edited (ISO 15189).");
    }
  }

  auto idIt = payload.find("sample_id");
  if (idIt != payload.end() && idIt->second != sampleId) {
    return makeError(409, "conflict", "sample_id mismatch",
                     "sample_id in body must match URL.");
  }
  auto patientIt = payload.find("patient_id");
  if (patientIt == payload.end() || patientIt->second.empty()) {
    return makeError(400, "validation_error", "Missing patient_id",
                     "Provide patient_id in request body.");
  }

  // Validate patient_id length
  std::string validationError;
  if (!validateStringLength(patientIt->second, 1, 64, validationError)) {
    return makeError(400, "validation_error", "Invalid patient_id",
                     validationError);
  }

  core::Sample updated = *existing;
  updated.setSampleId(sampleId);
  updated.setPatientId(patientIt->second);
  auto nameIt = payload.find("patient_name");
  if (nameIt != payload.end()) {
    // Validate patient_name length if provided
    if (!nameIt->second.empty() &&
        !validateStringLength(nameIt->second, 1, 255, validationError)) {
      return makeError(400, "validation_error", "Invalid patient_name",
                       validationError);
    }
    updated.setPatientName(nameIt->second);
  }
  auto descIt = payload.find("description");
  if (descIt != payload.end()) {
    // Validate description length if provided
    if (!descIt->second.empty() &&
        !validateStringLength(descIt->second, 1, 5000, validationError)) {
      return makeError(400, "validation_error", "Invalid description",
                       validationError);
    }
    updated.setDescription(descIt->second);
  }
  auto statusIt = payload.find("status");
  if (statusIt != payload.end() && !statusIt->second.empty()) {
    try {
      const auto newStatus = core::Sample::stringToStatus(statusIt->second);
      static const std::unordered_map<std::string, std::vector<std::string>>
          kSampleTrans = {
              {"REGISTERED", {"IN_ANALYSIS", "ARCHIVED"}},
              {"IN_ANALYSIS", {"ANALYZED", "ARCHIVED"}},
              {"ANALYZED", {"VALIDATED", "ARCHIVED"}},
              {"VALIDATED", {"ARCHIVED"}},
              {"ARCHIVED", {}},
          };
      const std::string cs = existing->getStatusString();
      const std::string ns = core::Sample::statusToString(newStatus);
      const auto ti = kSampleTrans.find(cs);
      if (ti == kSampleTrans.end()) {
        return makeError(409, "conflict", "Unknown current status",
                         "Status '" + cs +
                             "' is not recognized; transition rejected.");
      }
      const auto &allowed = ti->second;
      if (std::find(allowed.begin(), allowed.end(), ns) == allowed.end() &&
          cs != ns) {
        return makeError(409, "conflict", "Invalid status transition",
                         "Transition from " + cs + " to " + ns +
                             " is not allowed.");
      }
      // ISO 15189: only ADMIN may release (VALIDATE) a sample â€” mirrors the
      // order/result guards.
      if (ns == "VALIDATED" && ctx.effectiveRole != "ADMIN") {
        return makeError(
            403, "forbidden", "Admin access required",
            "Only administrators can validate (release) samples.");
      }
      updated.setStatus(newStatus);
    } catch (const std::exception &e) {
      return makeError(400, "validation_error", "Invalid status", e.what());
    }
  }
  auto regIt = payload.find("registration_date");
  if (regIt != payload.end() && !regIt->second.empty()) {
    std::time_t ts{};
    if (!parseTimeValue(regIt->second, ts)) {
      return makeError(400, "validation_error", "Invalid registration_date",
                       "Provide Unix timestamp for registration_date.");
    }
    if (ts <= 0 || ts > std::time(nullptr) + kMaxFutureDateTolerance) {
      return makeError(400, "validation_error", "Invalid registration_date",
                       "registration_date must not be in the future.");
    }
    updated.setRegistrationDate(ts);
  }

  if (!database_->updateSample(updated, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }
  auto refreshedSample = database_->getSampleByBarcode(updated.getSampleId());
  const core::Sample &rspSample =
      refreshedSample ? *refreshedSample : updated;
  return ApiResponse{200, "{\"data\":" + sampleToJson(rspSample) + "}",
                     "application/json"};
}

ApiResponse ApiRouter::handleUpdateOrder(
    const RouteContext &ctx,
    const std::unordered_map<std::string, std::string> &payload) const {
  const std::string orderId =
      urlDecode(ctx.path.substr(std::string("/api/v1/orders/").size()));
  if (orderId.empty()) {
    return makeError(400, "validation_error", "Missing order_id",
                     "Provide order_id in URL path.");
  }
  if (orderId.size() > 64) {
    return makeError(400, "validation_error", "Invalid order_id",
                     "order_id must not exceed 64 characters.");
  }
  std::unique_ptr<core::Order> existing;
  int numericId = 0;
  if (parseIntValue(orderId, numericId) && numericId > 0) {
    existing = database_->getOrder(numericId);
  }
  if (!existing) {
    database_->clearError();
    existing = database_->getOrderByOrderId(orderId);
  }
  if (database_->hasError() && !existing) {
    return makeDbErrorResponse(database_->getLastError());
  }
  if (!existing) {
    return makeError(404, "not_found", "Order not found",
                     "Verify the order_id.");
  }

  // Immutability guard: VALIDATED and CANCELLED orders cannot be edited
  {
    const auto s = existing->getStatus();
    if (s == core::Order::Status::VALIDATED ||
        s == core::Order::Status::CANCELLED) {
      return makeError(409, "conflict", "Order is immutable",
                       "VALIDATED and CANCELLED orders cannot be edited.");
    }
  }

  auto idIt = payload.find("order_id");
  if (idIt != payload.end() && idIt->second != orderId) {
    return makeError(409, "conflict", "order_id mismatch",
                     "order_id in body must match URL.");
  }
  auto sampleIt = payload.find("sample_id");
  if (sampleIt == payload.end() || sampleIt->second.empty()) {
    return makeError(400, "validation_error", "Missing sample_id",
                     "Provide sample_id in request body.");
  }
  auto testIt = payload.find("test_type");
  if (testIt == payload.end() || testIt->second.empty()) {
    return makeError(400, "validation_error", "Missing test_type",
                     "Provide test_type in request body.");
  }

  // Validate required field lengths
  std::string validationError;
  if (!validateStringLength(sampleIt->second, 1, 64, validationError)) {
    return makeError(400, "validation_error", "Invalid sample_id",
                     validationError);
  }
  if (!validateStringLength(testIt->second, 1, 255, validationError)) {
    return makeError(400, "validation_error", "Invalid test_type",
                     validationError);
  }
  if (!database_->getSampleByBarcode(sampleIt->second)) {
    return makeError(422, "validation_error", "Unknown sample_id",
                     "The provided sample_id does not exist.");
  }

  core::Order updated = *existing;
  updated.setOrderId(orderId);
  updated.setSampleId(sampleIt->second);
  updated.setTestType(testIt->second);
  auto statusIt = payload.find("status");
  if (statusIt != payload.end() && !statusIt->second.empty()) {
    // Order Status-Transition-Validierung (ISO 15189)
    {
      static const std::unordered_map<std::string, std::vector<std::string>>
          kTrans = {
              {"REQUESTED", {"IN_PROGRESS", "CANCELLED"}},
              {"IN_PROGRESS", {"COMPLETED", "CANCELLED"}},
              {"COMPLETED", {"VALIDATED"}},
              {"VALIDATED", {}},
              {"CANCELLED", {}},
          };
      const std::string &ns = statusIt->second;
      const std::string &cs = existing->getStatusString();
      auto ti = kTrans.find(cs);
      if (ti == kTrans.end()) {
        return makeError(409, "conflict", "Unknown current status",
                         "Status '" + cs +
                             "' is not recognized; transition rejected.");
      }
      const auto &allowed = ti->second;
      if (std::find(allowed.begin(), allowed.end(), ns) == allowed.end() &&
          ns != cs) {
        return makeError(409, "conflict", "Invalid status transition",
                         "Transition " + cs + " -> " + ns +
                             " is not allowed.");
      }
      if (ns == "VALIDATED" && ctx.effectiveRole != "ADMIN") {
        return makeError(403, "forbidden", "Admin access required",
                         "Only administrators can set order status to VALIDATED.");
      }
    }
    try {
      updated.setStatus(core::Order::stringToStatus(statusIt->second));
    } catch (const std::exception &e) {
      return makeError(400, "validation_error", "Invalid status", e.what());
    }
  }
  auto priorityIt = payload.find("priority");
  if (priorityIt != payload.end() && !priorityIt->second.empty()) {
    try {
      updated.setPriority(core::Order::stringToPriority(priorityIt->second));
    } catch (const std::exception &e) {
      return makeError(400, "validation_error", "Invalid priority", e.what());
    }
  }
  auto requestedIt = payload.find("requested_date");
  if (requestedIt != payload.end() && !requestedIt->second.empty()) {
    std::time_t ts{};
    if (!parseTimeValue(requestedIt->second, ts)) {
      return makeError(400, "validation_error", "Invalid requested_date",
                       "Provide Unix timestamp for requested_date.");
    }
    updated.setRequestedDate(ts);
  }
  auto completedIt = payload.find("completed_date");
  if (completedIt != payload.end() && !completedIt->second.empty()) {
    std::time_t ts{};
    if (!parseTimeValue(completedIt->second, ts)) {
      return makeError(400, "validation_error", "Invalid completed_date",
                       "Provide Unix timestamp for completed_date.");
    }
    updated.setCompletedDate(ts);
  }
  auto requesterIt = payload.find("requested_by");
  if (requesterIt != payload.end()) {
    // Validate requested_by length if provided
    if (!requesterIt->second.empty() &&
        !validateStringLength(requesterIt->second, 1, 255, validationError)) {
      return makeError(400, "validation_error", "Invalid requested_by",
                       validationError);
    }
    updated.setRequestedBy(requesterIt->second);
  }
  auto notesIt = payload.find("notes");
  if (notesIt != payload.end()) {
    // Validate notes length if provided
    if (!notesIt->second.empty() &&
        !validateStringLength(notesIt->second, 1, 5000, validationError)) {
      return makeError(400, "validation_error", "Invalid notes",
                       validationError);
    }
    updated.setNotes(notesIt->second);
  }

  if (payload.count("test_definition_id") && !payload.at("test_definition_id").empty()) {
    try { updated.setTestDefinitionId(std::stoi(payload.at("test_definition_id"))); } catch (...) {}
  }
  if (payload.count("visit_id") && !payload.at("visit_id").empty()) {
    try { updated.setVisitId(std::stoi(payload.at("visit_id"))); } catch (...) {}
  }
  if (payload.count("patient_id") && !payload.at("patient_id").empty()) {
    try { updated.setPatientId(std::stoi(payload.at("patient_id"))); } catch (...) {}
  }
  if (payload.count("price") && !payload.at("price").empty()) {
    try { updated.setPrice(std::stod(payload.at("price"))); } catch (...) {}
  }
  if (payload.count("discount_type") && !payload.at("discount_type").empty()) {
    updated.setDiscountType(payload.at("discount_type"));
  }
  if (payload.count("discount_value") && !payload.at("discount_value").empty()) {
    try { updated.setDiscountValue(std::stod(payload.at("discount_value"))); } catch (...) {}
  }
  if (payload.count("net_price") && !payload.at("net_price").empty()) {
    try { updated.setNetPrice(std::stod(payload.at("net_price"))); } catch (...) {}
  } else {
    updated.calculateNetPrice();
  }

  if (!database_->updateOrder(updated, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }
  auto refreshedOrder = database_->getOrderByOrderId(updated.getOrderId());
  const core::Order &rspOrder = refreshedOrder ? *refreshedOrder : updated;
  return ApiResponse{200, "{\"data\":" + orderToJson(rspOrder) + "}",
                     "application/json"};
}


ApiResponse ApiRouter::handleDeleteSample(const RouteContext &ctx) const {
  const std::string sampleId =
      urlDecode(ctx.path.substr(std::string("/api/v1/samples/").size()));
  if (sampleId.empty()) {
    return makeError(400, "validation_error", "Missing sample_id",
                     "Provide sample_id in URL path.");
  }
  if (sampleId.size() > 64) {
    return makeError(400, "validation_error", "Invalid sample_id",
                     "sample_id must not exceed 64 characters.");
  }
  auto existing = database_->getSampleByBarcode(sampleId);
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }
  if (!existing) {
    return makeError(404, "not_found", "Sample not found",
                     "Verify the sample_id.");
  }

  {
    const auto s = existing->getStatus();
    if (s == core::Sample::Status::ARCHIVED) {
      return makeError(409, "conflict", "Sample already archived",
                       "Sample is in terminal state.");
    }
    if (s == core::Sample::Status::IN_ANALYSIS) {
      return makeError(
          409, "conflict", "Sample cannot be deleted",
          "Sample is currently IN_ANALYSIS; complete or archive it first.");
    }
    if (s == core::Sample::Status::ANALYZED) {
      return makeError(
          409, "conflict", "Sample cannot be deleted",
          "Sample has been ANALYZED; validate or archive it first.");
    }
    if (s == core::Sample::Status::VALIDATED) {
      return makeError(409, "conflict", "Sample cannot be deleted",
                       "VALIDATED samples are immutable (ISO 15189).");
    }
  }

  // Pre-check: active orders block sample deletion (returns clean 409 vs
  // DB-level error)
  {
    auto orders = database_->getOrdersBySampleId(existing->getSampleId());
    for (const auto &ord : orders) {
      if (ord->getStatus() != core::Order::Status::CANCELLED) {
        return makeError(
            409, "conflict", "Sample has active orders",
            "Order " + ord->getOrderId() +
                " must be cancelled before deleting the sample.");
      }
    }
  }
  if (!database_->deleteSample(existing->getId(), ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  return ApiResponse{204, "", "application/json"};
}

ApiResponse ApiRouter::handleDeleteOrder(const RouteContext &ctx) const {
  const std::string orderId =
      urlDecode(ctx.path.substr(std::string("/api/v1/orders/").size()));
  if (orderId.empty()) {
    return makeError(400, "validation_error", "Missing order_id",
                     "Provide order_id in URL path.");
  }
  if (orderId.size() > 64) {
    return makeError(400, "validation_error", "Invalid order_id",
                     "order_id must not exceed 64 characters.");
  }
  std::unique_ptr<core::Order> existing;
  int numericId = 0;
  if (parseIntValue(orderId, numericId) && numericId > 0) {
    existing = database_->getOrder(numericId);
  }
  if (!existing) {
    database_->clearError();
    existing = database_->getOrderByOrderId(orderId);
  }
  if (database_->hasError() && !existing) {
    return makeDbErrorResponse(database_->getLastError());
  }
  if (!existing) {
    return makeError(404, "not_found", "Order not found",
                     "Verify the order_id.");
  }

  {
    const auto s = existing->getStatus();
    if (s == core::Order::Status::CANCELLED) {
      return makeError(409, "conflict", "Order already cancelled",
                       "Order is in terminal state.");
    }
    if (s == core::Order::Status::VALIDATED ||
        s == core::Order::Status::COMPLETED) {
      return makeError(
          409, "conflict", "Order cannot be cancelled",
          "Only REQUESTED or IN_PROGRESS orders can be cancelled.");
    }
  }

  // Pre-check: active results block cancellation (returns clean 409 vs
  // DB-level error)
  {
    auto results = database_->getTestResultsByOrderId(existing->getId());
    for (const auto &res : results) {
      const auto rs = res->getStatus();
      if (rs != core::TestResult::Status::TECHNICALLY_VALIDATED &&
          rs != core::TestResult::Status::CANCELLED) {
        return makeError(409, "conflict", "Order has active results",
                         "Result " + res->getResultId() +
                             " must be completed or rejected before "
                             "cancelling the order.");
      }
    }
  }
  if (!database_->deleteOrder(existing->getId(), ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  return ApiResponse{204, "", "application/json"};
}


ApiResponse ApiRouter::handleRequest(const ApiRequest &request) {
  if (!database_) {
    return makeError(500, "internal_error", "Database unavailable",
                     "Database instance is not configured.");
  }

  const std::string method = toLower(request.method);

  // Handle CORS preflight requests (OPTIONS) without authentication
  if (method == "options") {
    return ApiResponse{200, "", "text/plain"};
  }

  // Extract path early for routing
  std::string path = request.path;
  const size_t qpos = path.find('?');
  if (qpos != std::string::npos) {
    path = path.substr(0, qpos);
  }

  // Route: GET / or /api or /api/v1 (root API greeting)
  if (method == "get" && (path == "/" || path == "/api" || path == "/api/v1")) {
    return ApiResponse{
        200,
        json{{"status", "ok"},
             {"service", "isislab-lims"},
             {"name", "ISIS Lab Diagnostic LIMS Engine"},
             {"vendor", "ISIS Lab maintainers"},
             {"website", "https://github.com/KamalAsh0ur/isislab"},
             {"version", "1.1.0"},
             {"copyright", "Copyright (C) 2026 ISIS Lab maintainers. All rights reserved in ISIS Lab-owned original materials and modifications, subject to applicable third-party licenses."}}
            .dump(),
        "application/json"};
  }

  // Route: GET /api/v1/health (unauthenticated)
  if (method == "get" && path == "/api/v1/health") {
    return handleHealth();
  }

  // Route: GET /api/v1/openapi.yaml (unauthenticated â€” public spec)
  if (method == "get" && path == "/api/v1/openapi.yaml") {
    return handleOpenApiSpec();
  }

  // Route: POST /api/v1/auth/logout
  if (method == "post" && path == "/api/v1/auth/logout") {
    auto authIt = request.headers.find("authorization");
    if (authIt != request.headers.end()) {
      const std::string prefix = "bearer ";
      std::string authVal = toLower(authIt->second);
      if (authVal.size() > prefix.size() &&
          authVal.substr(0, prefix.size()) == prefix) {
        const std::string token = trim(authIt->second.substr(prefix.size()));
        static constexpr std::size_t kMaxJwtLen = 4096;
        if (!token.empty() && token.size() <= kMaxJwtLen) {
          // Validate before blacklisting: only cryptographically valid tokens
          // enter the blacklist, bounding map size to legitimately-issued
          // tokens.
          const auto logoutPayload = jwtAuth_->validateToken(token);
          if (logoutPayload.has_value()) {
            // Persist to DB FIRST â€” if the server crashes after this but
            // before the in-memory insert, loadActiveBlacklistedTokens()
            // restores the entry on restart, eliminating the replay window.
            // Use the token's actual exp claim so the blacklist entry expires
            // exactly when the token does, avoiding both gaps and unnecessary
            // storage beyond the token's cryptographic lifetime.
            const std::time_t dbExpiry = logoutPayload->exp;
            (void)database_->persistBlacklistedToken(token, dbExpiry);
            (void)database_->endSession(logoutPayload->userId,
                                        logoutPayload->username, "logout");
            bool shouldPruneDb = false;
            {
              std::lock_guard<std::mutex> lock(blacklistMutex_);
              const auto now = std::chrono::steady_clock::now();
              const auto expiry =
                  now +
                  std::chrono::minutes(jwtAuth_->getConfig().expirationMinutes);
              tokenBlacklist_.emplace(token, expiry);
              // Prune only when the map grows large to avoid O(N) scan on
              // every logout under concurrent load.
              static constexpr std::size_t kPruneThreshold = 256;
              if (tokenBlacklist_.size() > kPruneThreshold) {
                for (auto it = tokenBlacklist_.begin();
                     it != tokenBlacklist_.end();) {
                  it = (it->second <= now) ? tokenBlacklist_.erase(it) : ++it;
                }
                shouldPruneDb = true;
              }
            }
            // DB I/O runs outside the mutex to avoid blocking concurrent
            // logouts.
            if (shouldPruneDb && database_) {
              database_->pruneExpiredBlacklistedTokens();
              database_->expireStaleSessionsOlderThan(
                  jwtAuth_->getConfig().expirationMinutes * 60);
            }
          }
        }
      }
    }
    return ApiResponse{200, R"({"message":"Logged out successfully"})",
                       "application/json"};
  }

  // Route: POST /api/v1/auth/login (no authentication required)
  if (method == "post" && path == "/api/v1/auth/login") {
    return handleLogin(request);
  }

  // Authentication: Try JWT first, fall back to API-Key
  std::optional<auth::JwtAuth::TokenPayload> jwtPayload =
      extractAndValidateJwt(request.headers);
  std::optional<std::string> apiKeyRole;

  bool authenticated = false;
  std::string actor;

  // For JWT sessions the effective role is taken from the *live* DB user, not
  // the (possibly stale) token claim, so a role change takes effect immediately.
  std::string jwtLiveRole;
  if (jwtPayload.has_value()) {
    // JWT authentication successful
    authenticated = true;
    actor = "user:" + jwtPayload->username +
            " (id:" + std::to_string(jwtPayload->userId) + ")";
    // Reject tokens belonging to deactivated or deleted users; capture the
    // current role at the same time.
    auto liveUser = database_->getUser(jwtPayload->userId);
    if (!liveUser || !liveUser->isActive()) {
      return makeError(401, "unauthorized", "Account deactivated",
                       "This account has been deactivated or deleted.");
    }
    jwtLiveRole = liveUser->getRoleString();
    // Invalidate tokens issued before a password change
    if (jwtPayload->iat > 0) {
      const std::time_t pwChangedAt =
          database_->getPasswordChangedAt(jwtPayload->userId);
      if (pwChangedAt > 0 &&
          static_cast<std::time_t>(jwtPayload->iat) < pwChangedAt) {
        return makeError(401, "unauthorized", "Session invalidated",
                         "Password was changed. Please log in again.");
      }
    }
  } else {
    // Try API-Key authentication
    const std::string apiKey = extractApiKey(request.headers);
    apiKeyRole = database_->isApiKeyValid(apiKey);
    if (apiKeyRole.has_value()) {
      authenticated = true;
      actor = sanitizeActor(apiKey);
    }
  }

  // Determine effective role: JWT role or API-key role (default OPERATOR).
  // Normalize through stringToRole() so German legacy names ("Betrachter",
  // "Administrator") resolve to canonical English strings ("VIEWER", "ADMIN").
  // Without this, RBAC comparisons like effectiveRole == "VIEWER" silently
  // fail.
  const auto rawEffectiveRole =
      jwtPayload.has_value()
          ? jwtLiveRole
          : (apiKeyRole.has_value() ? apiKeyRole.value()
                                    : std::string("OPERATOR"));
  const std::string effectiveRole = [&]() -> std::string {
    switch (core::User::stringToRole(rawEffectiveRole)) {
    case core::User::Role::ADMIN:
      return "ADMIN";
    case core::User::Role::OPERATOR:
      return "OPERATOR";
    case core::User::Role::VIEWER:
      return "VIEWER";
    case core::User::Role::CUSTOM:
      return "CUSTOM";
    default:
      return "CUSTOM";
    }
  }();

  // License Management Endpoints (Public/Gatekeeper access before login)
  if (method == "get" && path == "/api/v1/system/license") {
    const RouteContext licCtx{request,       method,  path,   {},
                              jwtPayload,     effectiveRole,   actor,
                              true,           false,   false,  false};
    return handleGetLicense(licCtx);
  }
  if (method == "post" && path == "/api/v1/system/license/activate") {
    const RouteContext licCtx{request,       method,  path,   {},
                              jwtPayload,     effectiveRole,   actor,
                              false,          true,    false,  false};
    return handleActivateLicense(licCtx, request.body);
  }

  if (!authenticated) {
    return makeError(401, "unauthorized", "Invalid API credentials",
                     "Provide X-API-Key or Authorization: Bearer <token>.");
  }

  const bool isGet = method == "get";
  const bool isPost = method == "post";
  const bool isPut = method == "put";
  const bool isDelete = method == "delete";
  if (!isGet && !isPost && !isPut && !isDelete) {
    return makeError(405, "validation_error", "Method not allowed",
                     "Use GET for reads, POST for creates, PUT for updates, "
                     "DELETE for deletes.");
  }

  // Extract query string (path was already extracted earlier)
  std::string queryString;
  const size_t qposQuery = request.path.find('?');
  if (qposQuery != std::string::npos) {
    queryString = request.path.substr(qposQuery + 1);
  }

  const std::unordered_map<std::string, std::string> query =
      parseQuery(queryString);

  // Shared context threaded to extracted route handlers (Phase A decomposition).
  const RouteContext ctx{request,       method,  path,   query,
                         jwtPayload,     effectiveRole,   actor,
                         isGet,          isPost,  isPut,  isDelete};

  // RBAC: VIEWER role cannot write lab data (applies to POST, PUT, DELETE)
  // Exceptions: own password change, own avatar update, MFA enrollment, MFA disable
  if (!isGet && (effectiveRole == "VIEWER" || effectiveRole == "CUSTOM") &&
      !(isPut && (path == "/api/v1/users/me/password" || path == "/api/v1/users/me/avatar")) &&
      !(isPost && path == "/api/v1/auth/mfa/enroll") &&
      !(isPost && path == "/api/v1/auth/mfa/verify-enrollment") &&
      !(isDelete && path == "/api/v1/auth/mfa")) {
    return makeError(
        403, "forbidden", "Insufficient permissions",
        "VIEWER and CUSTOM roles cannot create, update, or delete records.");
  }

  // must_change_password enforcement: block non-password-change API paths until password
  // is changed
  if (jwtPayload.has_value() &&
      !(isPut && path == "/api/v1/users/me/password") &&
      !(isPost && path == "/api/v1/auth/mfa/enroll") &&
      !(isPost && path == "/api/v1/auth/mfa/verify-enrollment") &&
      !(isDelete && path == "/api/v1/auth/mfa") &&
      !(isPost && path == "/api/v1/auth/logout") &&
      !(isGet && (path == "/api/v1/auth/me" || path == "/api/v1/users/me"))) {
    auto currentUser = database_->getUser(jwtPayload->userId);
    // Fail closed: if the account can't be loaded (deleted mid-session / DB
    // error), do not let the mutating request through.
    if (!currentUser) {
      return makeError(401, "unauthorized", "Account unavailable",
                       "Your account could not be verified. Re-authenticate.");
    }
    if (currentUser->mustChangePassword()) {
      return makeError(
          403, "password_change_required", "Password change required",
          "You must change your password before performing this action.");
    }
  }

  // -----------------------------------------------------------------------
  // MFA Enrollment routes (authenticated, any role)
  // -----------------------------------------------------------------------

  // POST /api/v1/auth/mfa/enroll â€” generate and return a fresh TOTP secret
  if (isPost && path == "/api/v1/auth/mfa/enroll") {
    return handleMfaEnroll(ctx);
  }

  // POST /api/v1/auth/mfa/verify-enrollment â€” verify code and persist secret
  if (isPost && path == "/api/v1/auth/mfa/verify-enrollment") {
    return handleMfaVerifyEnrollment(ctx);
  }

  // DELETE /api/v1/auth/mfa â€” disable MFA for the currently authenticated user
  if (isDelete && path == "/api/v1/auth/mfa") {
    return handleMfaDisable(ctx);
  }

  std::unordered_map<std::string, std::string> payload;
  const bool isResultActionPost = isPost && path.rfind("/api/v1/results/", 0) == 0 &&
      (path.find("/review") != std::string::npos ||
       path.find("/validate") != std::string::npos ||
       path.find("/release") != std::string::npos ||
       path.find("/cancel") != std::string::npos ||
       path.find("/submit") != std::string::npos ||
       path.find("/clinically-review") != std::string::npos ||
       path.find("/technically-validate") != std::string::npos ||
       path.find("/finalize") != std::string::npos);

  if ((isPost || isPut) && path.rfind("/api/v1/users", 0) != 0 &&
      path != "/api/v1/hl7/import" && path != "/api/v1/fhir/import") {
    if (!isResultActionPost) {
      // Enforce Content-Type: application/json for all JSON-body endpoints
      {
        const auto ctIt = request.headers.find("content-type");
        if (ctIt == request.headers.end() ||
            ctIt->second.find("application/json") == std::string::npos) {
          return makeError(415, "unsupported_media_type",
                           "Content-Type must be application/json",
                           "Set the Content-Type header to application/json.");
        }
      }

      const std::string body = trimLeadingNewlines(request.body);
      if (body.empty()) {
        return makeError(400, "validation_error", "Missing request body",
                         "Provide JSON payload in request body.");
      }

      json jsonPayload;
      try {
        jsonPayload = json::parse(body);
      } catch (const json::exception &) {
        return makeError(400, "validation_error", "Invalid JSON payload",
                         "Request body is not valid JSON.");
      }
      if (!jsonPayload.is_object()) {
        return makeError(400, "validation_error", "Invalid JSON payload",
                         "Expected a JSON object.");
      }
      // Build a string map from the JSON object so the downstream field-access
      // code continues to work without modification. Numbers and booleans are
      // converted to their string representations; null / absent keys are
      // omitted.
      for (auto it = jsonPayload.begin(); it != jsonPayload.end(); ++it) {
        if (it.value().is_null())
          continue;
        std::string val;
        if (it.value().is_string()) {
          val = it.value().get<std::string>();
        } else {
          val = it.value().dump();
        }
        payload[it.key()] = val;
      }
    } else {
      const std::string body = trimLeadingNewlines(request.body);
      if (!body.empty()) {
        try {
          json jsonPayload = json::parse(body);
          if (jsonPayload.is_object()) {
            for (auto it = jsonPayload.begin(); it != jsonPayload.end(); ++it) {
              if (it.value().is_null()) continue;
              payload[it.key()] = it.value().is_string() ? it.value().get<std::string>() : it.value().dump();
            }
          }
        } catch (...) {}
      }
    }

    
    if (path.rfind("/api/v1/patients/", 0) == 0 && path.find("/consents") != std::string::npos && isPost) {
      return handleCreatePatientConsent(ctx, payload);
    }
    if (path.rfind("/api/v1/consents/", 0) == 0 && isPut) {
      return handleUpdatePatientConsent(ctx, payload);
    }
    if (path == "/api/v1/audit" && isPost) {
      return handleLogPrintAudit(ctx, payload);
    }
    
    if (path == "/api/v1/reports" && isPost) {
      return handleCreateReport(ctx, payload);
    }
    
    if (path == "/api/v1/inventory" && isPost) {
      return handleCreateInventory(ctx, payload);
    }
    if (path.rfind("/api/v1/inventory/", 0) == 0 && isPut) {
      return handleUpdateInventory(ctx, payload);
    }
if (path == "/api/v1/system/restore" && isPost) {
      return handleSystemRestore(ctx);
    }
if (path == "/api/v1/samples" && isPost) {
      return handleCreateSample(ctx, payload);
    }


    if (path == "/api/v1/results/culture" && isPost) {
      // Mock culture result injection
      return ApiResponse{201, "{\"status\":\"success\",\"message\":\"Culture result submitted successfully.\"}", "application/json"};
    }

    if (path == "/api/v1/orders" && isPost) {
      return handleCreateOrder(ctx, payload);
    }

    if (path == "/api/v1/results" && isPost) {
      return handleCreateResult(ctx, payload);
    }

    if (path == "/api/v1/patients" && isPost) {
      return handleCreatePatient(ctx, payload);
    }

    if (path == "/api/v1/visits" && isPost) {
      return handleCreateVisit(ctx, payload);
    }

    if (isPut && path.rfind("/api/v1/samples/", 0) == 0) {
      return handleUpdateSample(ctx, payload);
    }

    if (isPut && path.rfind("/api/v1/orders/", 0) == 0) {
      return handleUpdateOrder(ctx, payload);
    }

    if (isPut && path.rfind("/api/v1/results/", 0) == 0) {
      return handleUpdateResult(ctx, payload);
    }

    if (isPut && path.rfind("/api/v1/patients/", 0) == 0) {
      return handleUpdatePatient(ctx, payload);
    }

    if (isPut && path.rfind("/api/v1/visits/", 0) == 0) {
      return handleUpdateVisit(ctx, payload);
    }
    
    if (isPost && path == "/api/v1/catalog/tests") {
      return handleCreateTestDefinition(ctx, payload);
    }
    
    if (isPut && path.rfind("/api/v1/catalog/tests/", 0) == 0) {
      return handleUpdateTestDefinition(ctx, payload);
    }
    
    if (isPost && path == "/api/v1/catalog/profiles") {
      return handleCreateTestProfile(ctx, payload);
    }
    
    if (isPut && path.rfind("/api/v1/catalog/profiles/", 0) == 0) {
      return handleUpdateTestProfile(ctx, payload);
    }
    
    if (isPost && path == "/api/v1/invoices") {
      return handleCreateInvoice(ctx, payload);
    }
    if (isPost && path.rfind("/api/v1/invoices/", 0) == 0 && path.find("/payments") != std::string::npos) {
      return handleCreatePayment(ctx, payload);
    }
    if (isPut && path.rfind("/api/v1/invoices/", 0) == 0) {
      return handleUpdateInvoice(ctx, payload);
    }

    // Referral Labs (POST & PUT)
    if (isPost && path == "/api/v1/referral-labs") {
      return handleCreateReferralLab(ctx, payload);
    }
    if (isPut && path.rfind("/api/v1/referral-labs/", 0) == 0) {
      return handleUpdateReferralLab(ctx, payload);
    }

    // Sample Referrals (POST & PUT)
    if (isPost && path == "/api/v1/sample-referrals") {
      return handleCreateSampleReferral(ctx, payload);
    }
    if (isPost && path.rfind("/api/v1/sample-referrals/", 0) == 0 && path.find("/status") != std::string::npos) {
      return handleUpdateSampleReferralStatus(ctx, payload);
    }
    if (isPut && path.rfind("/api/v1/sample-referrals/", 0) == 0) {
      return handleUpdateSampleReferral(ctx, payload);
    }

    // Clinical Interpretations for Orders (POST draft / sign / amendments)
    if (isPost && path.rfind("/api/v1/orders/", 0) == 0 && path.find("/interpretation/draft") != std::string::npos) {
      return handleSaveInterpretationDraft(ctx, payload);
    }
    if (isPost && path.rfind("/api/v1/orders/", 0) == 0 && path.find("/interpretation/sign") != std::string::npos) {
      return handleSignInterpretation(ctx, payload);
    }
    if (isPost && path.rfind("/api/v1/orders/", 0) == 0 && path.find("/interpretation/amendments") != std::string::npos) {
      return handleAmendInterpretation(ctx, payload);
    }
    if (isPost && path.rfind("/api/v1/orders/", 0) == 0 && path.find("/payments") != std::string::npos) {
      return handleRecordOrderPayment(ctx, payload);
    }

    // Clinical Templates (POST & PUT)
    if (isPost && path == "/api/v1/clinical/templates") {
      return handleCreateInterpretationTemplate(ctx, payload);
    }
    if (isPut && path.rfind("/api/v1/clinical/templates/", 0) == 0) {
      return handleUpdateInterpretationTemplate(ctx, payload);
    }
  }

  // DELETE endpoints
  if (isDelete) {
    if (path.rfind("/api/v1/consents/", 0) == 0) {
      return handleDeletePatientConsent(ctx);
    }

    if (path.rfind("/api/v1/clinical/templates/", 0) == 0) {
      return handleDeleteInterpretationTemplate(ctx);
    }

    if (path.rfind("/api/v1/referral-labs/", 0) == 0) {
      return handleDeleteReferralLab(ctx);
    }

    if (path.rfind("/api/v1/sample-referrals/", 0) == 0) {
      return handleDeleteSampleReferral(ctx);
    }

    if (path.rfind("/api/v1/samples/", 0) == 0) {
      return handleDeleteSample(ctx);
    }

    if (path.rfind("/api/v1/orders/", 0) == 0) {
      return handleDeleteOrder(ctx);
    }

    if (path.rfind("/api/v1/results/", 0) == 0) {
      return handleDeleteResult(ctx);
    }

    if (path.rfind("/api/v1/system/backups/", 0) == 0) {
      return handleDeleteBackup(ctx);
    }

    // Don't return 404 here for /api/v1/users/ — that handler comes after this
    // block
    if (path.rfind("/api/v1/users/", 0) != 0) {
      return makeError(404, "not_found", "Endpoint not found",
                       "Check the requested path.");
    }
  }

  // Allow user management and HL7/FHIR import endpoints to proceed —
  // they are handled later in the routing logic
  if (!isGet &&
      !(path.rfind("/api/v1/users", 0) == 0 && (isPost || isPut || isDelete)) &&
      !(path.rfind("/api/v1/patients", 0) == 0 && (isPost || isPut)) &&
      !(path.rfind("/api/v1/visits", 0) == 0 && (isPost || isPut)) &&
      !(path.rfind("/api/v1/catalog", 0) == 0 && (isPost || isPut)) &&
      !(path.rfind("/api/v1/invoices", 0) == 0 && (isPost || isPut)) &&
      !(path.rfind("/api/v1/referral-labs", 0) == 0 && (isPost || isPut || isDelete)) &&
      !(path.rfind("/api/v1/sample-referrals", 0) == 0 && (isPost || isPut || isDelete)) &&
      !(path.rfind("/api/v1/consents", 0) == 0 && (isPost || isPut || isDelete)) &&
      !(path.rfind("/api/v1/clinical", 0) == 0 && (isPost || isPut || isDelete)) &&
      !(path.rfind("/api/v1/results", 0) == 0 && (isPost || isPut || isDelete)) &&
      !(path.rfind("/api/v1/critical-notifications", 0) == 0 && (isPost || isPut)) &&
      !(path.rfind("/api/v1/orders", 0) == 0 && (isPost || isPut || isDelete)) &&
      !(path.rfind("/api/v1/samples", 0) == 0 && (isPost || isPut || isDelete)) &&
      !(path.rfind("/api/v1/inventory", 0) == 0 && (isPost || isPut || isDelete)) &&
      !(path.rfind("/api/v1/reports", 0) == 0 && (isPost || isPut || isDelete)) &&
      !(path.rfind("/api/v1/system", 0) == 0 && (isPost || isGet)) &&
      !(path.rfind("/api/v1/backup", 0) == 0 && isPost) &&
      path != "/api/v1/hl7/import" && path != "/api/v1/fhir/import") {
    return makeError(405, "validation_error", "Method not allowed",
                     "Use POST/PUT/DELETE for write endpoints.");
  }

  // Referral Labs & Sample Referrals GET
  if (path == "/api/v1/referral-labs" && isGet) {
    return handleListReferralLabs(ctx);
  }
  if (path.rfind("/api/v1/referral-labs/", 0) == 0 && isGet) {
    return handleGetReferralLab(ctx);
  }

  if (path == "/api/v1/sample-referrals" && isGet) {
    return handleListSampleReferrals(ctx);
  }
  if (path.rfind("/api/v1/sample-referrals/", 0) == 0 && isGet) {
    return handleGetSampleReferral(ctx);
  }

  // Patient Consents GET
  if (path.rfind("/api/v1/patients/", 0) == 0 && path.find("/consents") != std::string::npos && isGet) {
    return handleListPatientConsents(ctx);
  }
  if (path.rfind("/api/v1/consents/", 0) == 0 && isGet) {
    return handleGetPatientConsent(ctx);
  }

  // Clinical Interpretations GET
  if (path.rfind("/api/v1/orders/", 0) == 0 && path.find("/interpretation") != std::string::npos && isGet) {
    return handleGetOrderInterpretation(ctx);
  }

  // Clinical Templates GET
  if (path == "/api/v1/clinical/templates" && isGet) {
    return handleListInterpretationTemplates(ctx);
  }
  if (path.rfind("/api/v1/clinical/templates/", 0) == 0 && isGet) {
    return handleGetInterpretationTemplate(ctx);
  }

  if (path.rfind("/api/v1/reports/", 0) == 0 && path.find("/versions") != std::string::npos && isGet) {
    return handleGetReportVersions(ctx);
  }
  if (path == "/api/v1/reports") {
    return handleListReports(ctx);
  }
  if (path.rfind("/api/v1/reports/", 0) == 0) {
    return handleGetReport(ctx);
  }
  if (path.rfind("/api/v1/entities/", 0) == 0 && path.length() >= 8 && path.substr(path.length() - 8) == "/reports") {
    return handleListReportsByEntity(ctx);
  }
  
  if (path == "/api/v1/inventory" && isGet) {
    return handleListInventory(ctx);
  }
  if (path.rfind("/api/v1/inventory/", 0) == 0 && isDelete) {
    return handleDeleteInventory(ctx);
  }
  // System Data Directory & Independent Architecture
  if (path == "/api/v1/system/data-dir" && isGet) {
    return handleGetDataDirInfo(ctx);
  }
  if (path == "/api/v1/system/integrity" && isGet) {
    return handleCheckIntegrity(ctx);
  }
  if ((path == "/api/v1/system/backups" || path == "/api/v1/backup/list") && isGet) {
    return handleListBackups(ctx);
  }
  if ((path == "/api/v1/system/backup/verify" || path == "/api/v1/backup/verify") && isPost) {
    return handleVerifyBackup(ctx);
  }
  if (path.rfind("/api/v1/system/backups/", 0) == 0 && isDelete) {
    return handleDeleteBackup(ctx);
  }
  if (path == "/api/v1/system/backup" || path == "/api/v1/backup") {
    return handleSystemBackup(ctx);
  }
  if ((path == "/api/v1/system/restore" || path == "/api/v1/backup/restore") && isPost) {
    return handleSystemRestore(ctx);
  }
  if (path == "/api/v1/backup/legacy/inspect" && isPost) {
    return handleLegacyBackupInspect(ctx);
  }
  if (path == "/api/v1/backup/legacy/restore" && isPost) {
    return handleLegacyBackupRestore(ctx);
  }
  if (path == "/api/v1/samples/generate-barcode" && isGet) {
    return handleGenerateSampleBarcode(ctx);
  }
  if (path == "/api/v1/samples" && isGet) {
    return handleListSamples(ctx);
  }

  if (path.rfind("/api/v1/samples/", 0) == 0 && isGet) {
    return handleGetSample(ctx);
  }

  if (path == "/api/v1/orders" && isGet) {
    return handleListOrders(ctx);
  }

  if (path.rfind("/api/v1/orders/", 0) == 0 && path.find("/receipt") != std::string::npos && isGet) {
    return handleGetOrderReceipt(ctx);
  }

  if (path.rfind("/api/v1/orders/", 0) == 0 && isGet) {
    return handleGetOrder(ctx);
  }

  if (path == "/api/v1/patients" && isGet) {
    return handleListPatients(ctx);
  }

  if (path == "/api/v1/patients/match" && isGet) {
    return handleMatchPatients(ctx);
  }

  if (path.rfind("/api/v1/patients/", 0) == 0 && path.find("/history") != std::string::npos && isGet) {
    return handleGetPatientHistory(ctx);
  }

  if (path.rfind("/api/v1/patients/", 0) == 0 && isGet) {
    return handleGetPatient(ctx);
  }

  if (path == "/api/v1/visits" && isGet) {
    return handleListVisits(ctx);
  }

  if (path.rfind("/api/v1/visits/", 0) == 0) {
    return handleGetVisit(ctx);
  }

  if (path == "/api/v1/catalog/tests") {
    return handleListTestDefinitions(ctx);
  }

  if (path.rfind("/api/v1/catalog/tests/", 0) == 0) {
    return handleGetTestDefinition(ctx);
  }

  if (path == "/api/v1/catalog/profiles") {
    return handleListTestProfiles(ctx);
  }

  if (path.rfind("/api/v1/catalog/profiles/", 0) == 0) {
    return handleGetTestProfile(ctx);
  }

  if (path.rfind("/api/v1/visits/", 0) == 0 && path.find("/invoices") != std::string::npos) {
    return handleListInvoicesByVisit(ctx);
  }

  if (path == "/api/v1/invoices" && isGet) {
    return handleListInvoices(ctx);
  }

  if (path.rfind("/api/v1/invoices/", 0) == 0) {
    return handleGetInvoice(ctx);
  }

  // Finance & Accounting
  if (path == "/api/v1/finance/summary" && isGet) {
    return handleGetFinancialSummary(ctx);
  }

  if (path == "/api/v1/finance/expenses" && isGet) {
    return handleListExpenses(ctx);
  }

  if (path == "/api/v1/finance/expenses" && isPost) {
    return handleCreateExpense(ctx, payload);
  }

  if (path.rfind("/api/v1/finance/expenses/", 0) == 0 && isDelete) {
    return handleDeleteExpense(ctx);
  }

  // Quality Control (ISO 15189 Westgard & Levey-Jennings)
  if (path == "/api/v1/qc/lots" && isGet) {
    return handleGetQcLots(ctx);
  }
  if (path == "/api/v1/qc/lots" && isPost) {
    return handleCreateQcLot(ctx, payload);
  }
  if (path == "/api/v1/qc/runs" && isGet) {
    return handleGetQcRuns(ctx);
  }
  if (path == "/api/v1/qc/runs" && isPost) {
    return handleRecordQcRun(ctx, payload);
  }
  if (path.rfind("/api/v1/qc/runs/", 0) == 0 && path.find("/capa") != std::string::npos && isPost) {
    return handleRecordQcCapa(ctx, payload);
  }

  // Analyzer Interfacing & Staging Queue
  if (path == "/api/v1/analyzers" && isGet) {
    return handleGetAnalyzers(ctx);
  }
  if (path == "/api/v1/analyzers" && isPost) {
    return handleCreateAnalyzer(ctx, payload);
  }
  if (path == "/api/v1/analyzers/inbox" && isGet) {
    return handleGetAnalyzerInbox(ctx);
  }
  if (path == "/api/v1/analyzers/simulate-packet" && isPost) {
    return handleSimulateAnalyzerPacket(ctx, payload);
  }
  if (path.rfind("/api/v1/analyzers/inbox/", 0) == 0 && path.find("/match") != std::string::npos && isPost) {
    return handleMatchAnalyzerResult(ctx, payload);
  }
  if (path.rfind("/api/v1/analyzers/inbox/", 0) == 0 && path.find("/dismiss") != std::string::npos && isPost) {
    return handleDismissAnalyzerResult(ctx);
  }

  // B2B Partner & Institutional Client Management (ISO 15189)
  if (path == "/api/v1/b2b/clients" && isGet) {
    return handleGetB2bClients(ctx);
  }
  if (path == "/api/v1/b2b/clients" && isPost) {
    return handleCreateB2bClient(ctx, payload);
  }
  if (path.rfind("/api/v1/b2b/clients/", 0) == 0 && path.find("/price-rules") != std::string::npos) {
    if (isGet) return handleGetB2bPriceRules(ctx);
    if (isPut || isPost) return handleUpdateB2bPriceRules(ctx, request.body);
  }
  if (path.rfind("/api/v1/b2b/clients/", 0) == 0 && path.find("/transactions") != std::string::npos && isGet) {
    return handleGetB2bTransactions(ctx);
  }
  if (path.rfind("/api/v1/b2b/clients/", 0) == 0 && path.find("/payments") != std::string::npos && isPost) {
    return handleCreateB2bPayment(ctx, payload);
  }
  if (path.rfind("/api/v1/b2b/clients/", 0) == 0) {
    if (isGet) return handleGetB2bClient(ctx);
    if (isPut) return handleUpdateB2bClient(ctx, payload);
    if (isDelete) return handleDeleteB2bClient(ctx);
  }
  if (path == "/api/v1/b2b/calculate-pricing" && isPost) {
    return handleCalculateB2bPricing(ctx, payload);
  }
  if (path == "/api/v1/b2b/home-visits" && isGet) {
    return handleGetHomeVisits(ctx);
  }
  if (path == "/api/v1/b2b/home-visits" && isPost) {
    return handleCreateHomeVisit(ctx, payload);
  }
  if (path.rfind("/api/v1/b2b/home-visits/", 0) == 0 && (isPut || isPost)) {
    return handleUpdateHomeVisit(ctx, payload);
  }

  // GET /api/v1/results
  if (path == "/api/v1/results" && isGet) {
    return handleListResults(ctx);
  }

  // POST /api/v1/results
  if (path == "/api/v1/results" && isPost) {
    return handleCreateResult(ctx, payload);
  }

  // Result Lifecycle APIs
  if (isPost && path.rfind("/api/v1/results/", 0) == 0) {
    if (path.find("/submit") != std::string::npos) {
      return handleSubmitResult(ctx);
    }
    if (path.find("/technically-validate") != std::string::npos || path.find("/validate") != std::string::npos) {
      return handleTechnicallyValidateResult(ctx);
    }
    if (path.find("/clinically-review") != std::string::npos || path.find("/review") != std::string::npos) {
      return handleClinicallyReviewResult(ctx);
    }
    if (path.find("/finalize") != std::string::npos || path.find("/release") != std::string::npos) {
      return handleFinalizeResult(ctx);
    }
    if (path.find("/amend") != std::string::npos || path.find("/correct") != std::string::npos) {
      return handleAmendResult(ctx, payload);
    }
    if (path.find("/cancel") != std::string::npos) {
      return handleCancelResult(ctx);
    }
  }

  // Critical Workflow APIs
  if (isPost && path == "/api/v1/critical-notifications") {
    return handleCreateCriticalNotification(ctx, payload);
  }
  if (isPost && path.rfind("/api/v1/critical-notifications/", 0) == 0 && path.find("/acknowledge") != std::string::npos) {
    return handleAcknowledgeCriticalNotification(ctx, payload);
  }

  // GET /api/v1/results/:id
  if (isGet && path.rfind("/api/v1/results/", 0) == 0) {
    return handleGetResult(ctx);
  }

  // PUT /api/v1/results/:id
  if (isPut && path.rfind("/api/v1/results/", 0) == 0) {
    return handleUpdateResult(ctx, payload);
  }

  // DELETE /api/v1/results/:id
  if (isDelete && path.rfind("/api/v1/results/", 0) == 0) {
    return handleDeleteResult(ctx);
  }

  // GET /api/v1/users - List all users (admin only)
  if (path == "/api/v1/users" && isGet) {
    return handleListUsers(ctx);
  }

  // GET /api/v1/users/me - Get current user profile
  if (path == "/api/v1/users/me" && isGet) {
    return handleGetOwnProfile(ctx);
  }

  // POST /api/v1/users - Create new user (admin only)
  if (path == "/api/v1/users" && isPost) {
    return handleCreateUser(ctx);
  }

  // PUT /api/v1/users/:id - Update user (admin only)
  if (isPut && path.rfind("/api/v1/users/", 0) == 0) {
    const std::string userIdStr =
        path.substr(std::string("/api/v1/users/").size());
    if (!userIdStr.empty() && userIdStr != "me" && userIdStr != "me/password" && userIdStr != "me/avatar") {
      return handleUpdateUser(ctx);
    }
  }

  // PUT /api/v1/users/me/password - Change own password
  if (path == "/api/v1/users/me/password" && isPut) {
    return handleChangeOwnPassword(ctx);
  }

  // PUT /api/v1/users/me/avatar - Update own avatar
  if (path == "/api/v1/users/me/avatar" && isPut) {
    return handleUpdateOwnAvatar(ctx);
  }

  // DELETE /api/v1/users/:id - Delete user (admin only)
  if (isDelete && path.rfind("/api/v1/users/", 0) == 0) {
    return handleDeleteUser(ctx);
  }

  // GET /api/v1/audit - Get audit log (admin only)
  if (path == "/api/v1/audit" && isGet) {
    return handleGetAudit(ctx);
  }

  // GET /api/v1/stats - Get dashboard statistics
  if (path == "/api/v1/stats" && isGet) {
    return handleGetStats(ctx);
  }

  // GET /api/v1/audit/verify â€” Verify audit chain integrity (ADMIN only)
  if (isGet && path == "/api/v1/audit/verify") {
    return handleAuditVerify(ctx);
  }

  // GET /api/v1/audit/export â€” Audit-Log als CSV herunterladen (ADMIN only)
  if (isGet && path == "/api/v1/audit/export") {
    return handleAuditExport(ctx);
  }

  // POST /api/v1/hl7/import - HL7 v2.5.1 Import
  if (method == "post" && path == "/api/v1/hl7/import") {
    return handleHl7Import(ctx);
  }

  // GET /api/v1/hl7/export/{id} - HL7 v2.5.1 Export
  if (method == "get" && path.rfind("/api/v1/hl7/export/", 0) == 0) {
    return handleHl7Export(ctx);
  }

  // POST /api/v1/fhir/import - FHIR R4 Import
  if (method == "post" && path == "/api/v1/fhir/import") {
    return handleFhirImport(ctx);
  }

  // GET /api/v1/fhir/export/{id} - FHIR R4 Export
  if (method == "get" && path.rfind("/api/v1/fhir/export/", 0) == 0) {
    return handleFhirExport(ctx);
  }

  return makeError(404, "not_found", "Endpoint not found",
                   "Check the requested path.");
}

bool ApiServer::validateOrigin(const std::string &rawOrigin,
                               std::string &sanitizedOrigin,
                               std::string &errReason) {
  // 1. Trim leading and trailing whitespace
  std::string s = rawOrigin;
  const size_t first = s.find_first_not_of(" \t\r\n");
  if (first == std::string::npos) {
    errReason = "Origin is empty or whitespace only";
    return false;
  }
  const size_t last = s.find_last_not_of(" \t\r\n");
  s = s.substr(first, last - first + 1);

  // 2. Reject control characters (prevent HTTP response splitting)
  for (unsigned char c : s) {
    if (c < 0x20 || c > 0x7E) {
      errReason = "Origin contains control characters or non-ASCII bytes";
      return false;
    }
  }

  // 3. Special cases: "*" and "null"
  if (s == "*") {
    sanitizedOrigin = "*";
    return true;
  }
  if (s == "null") {
    sanitizedOrigin = "null";
    return true;
  }

  // 4. Validate standard Web Origin per RFC 6454: scheme "://" host [ ":" port ]
  const size_t schemeDelim = s.find("://");
  if (schemeDelim == std::string::npos || schemeDelim == 0) {
    errReason = "Missing or malformed scheme delimiter (://)";
    return false;
  }

  std::string scheme = s.substr(0, schemeDelim);
  std::transform(scheme.begin(), scheme.end(), scheme.begin(),
                 [](unsigned char c) { return static_cast<char>(std::tolower(c)); });

  if (scheme != "http" && scheme != "https" && scheme != "app" && scheme != "vscode-webview") {
    errReason = "Unsupported URI scheme: " + scheme + " (expected http, https, or app)";
    return false;
  }

  std::string hostPort = s.substr(schemeDelim + 3);
  if (hostPort.empty()) {
    errReason = "Empty host component";
    return false;
  }

  // RFC 6454: Origin MUST NOT contain userinfo, path, query, or fragment
  if (hostPort.find('@') != std::string::npos) {
    errReason = "Origin must not contain user credentials (@)";
    return false;
  }
  if (hostPort.find('/') != std::string::npos) {
    errReason = "Origin must not contain path components (/)";
    return false;
  }
  if (hostPort.find('?') != std::string::npos) {
    errReason = "Origin must not contain query parameters (?)";
    return false;
  }
  if (hostPort.find('#') != std::string::npos) {
    errReason = "Origin must not contain fragments (#)";
    return false;
  }

  // Extract host and optional port
  std::string host;
  int port = -1;

  if (hostPort[0] == '[') {
    const size_t closeBracket = hostPort.find(']');
    if (closeBracket == std::string::npos) {
      errReason = "Malformed IPv6 address (missing closing bracket)";
      return false;
    }
    host = hostPort.substr(0, closeBracket + 1);
    if (closeBracket + 1 < hostPort.size()) {
      if (hostPort[closeBracket + 1] != ':') {
        errReason = "Unexpected character after IPv6 bracket";
        return false;
      }
      std::string portStr = hostPort.substr(closeBracket + 2);
      try {
        port = std::stoi(portStr);
      } catch (...) {
        errReason = "Invalid port in IPv6 origin";
        return false;
      }
    }
  } else {
    const size_t colonPos = hostPort.find(':');
    if (colonPos != std::string::npos) {
      host = hostPort.substr(0, colonPos);
      std::string portStr = hostPort.substr(colonPos + 1);
      if (portStr.empty()) {
        errReason = "Empty port after colon";
        return false;
      }
      for (char c : portStr) {
        if (!std::isdigit(static_cast<unsigned char>(c))) {
          errReason = "Port contains non-numeric characters";
          return false;
        }
      }
      try {
        port = std::stoi(portStr);
      } catch (...) {
        errReason = "Port number overflow";
        return false;
      }
    } else {
      host = hostPort;
    }
  }

  if (host.empty()) {
    errReason = "Host cannot be empty";
    return false;
  }

  if (port != -1 && (port < 1 || port > 65535)) {
    errReason = "Port number out of valid range 1-65535";
    return false;
  }

  for (char c : host) {
    if (!std::isalnum(static_cast<unsigned char>(c)) && c != '.' && c != '-' && c != '[' && c != ']' && c != ':') {
      errReason = "Host contains invalid characters";
      return false;
    }
  }

  std::string lowerHost = host;
  std::transform(lowerHost.begin(), lowerHost.end(), lowerHost.begin(),
                 [](unsigned char c) { return static_cast<char>(std::tolower(c)); });

  std::ostringstream canonical;
  canonical << scheme << "://" << lowerHost;
  if (port != -1) {
    canonical << ":" << port;
  }

  sanitizedOrigin = canonical.str();
  return true;
}

ApiServer::ApiServer(std::shared_ptr<db::IDatabase> database, int port)
    : database_(std::move(database)), router_(database_), port_(port),
      serverFd_(-1), running_(false), tlsContext_(nullptr), tlsEnabled_(false) {
  // 1. Environment detection: Production vs Development
  const char *isislabEnv = std::getenv("ISISLAB_ENV");
  if (!isislabEnv || !*isislabEnv) isislabEnv = std::getenv("OPENSYLAB_ENV");
  if (!isislabEnv || !*isislabEnv) isislabEnv = std::getenv("NODE_ENV");
  bool isProduction = false;
  if (isislabEnv && *isislabEnv) {
    std::string envStr = isislabEnv;
    std::transform(envStr.begin(), envStr.end(), envStr.begin(),
                   [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
    if (envStr == "production" || envStr == "prod" || envStr == "release") {
      isProduction = true;
    }
  }

  // 2. Preferred key: ISISLAB_CORS_ORIGIN, backward-compatible fallback: OPENSYLAB_CORS_ORIGIN
  const char *isislabCors = std::getenv("ISISLAB_CORS_ORIGIN");
  const char *opensylabCors = std::getenv("OPENSYLAB_CORS_ORIGIN");
  const char *chosenCors = nullptr;

  if (isislabCors && *isislabCors) {
    if (opensylabCors && *opensylabCors) {
      LOG_INFO("[CORS] Both ISISLAB_CORS_ORIGIN and OPENSYLAB_CORS_ORIGIN are set; "
               "ISISLAB_CORS_ORIGIN takes precedence.");
    }
    chosenCors = isislabCors;
  } else if (opensylabCors && *opensylabCors) {
    LOG_INFO("[CORS] Using legacy OPENSYLAB_CORS_ORIGIN fallback.");
    chosenCors = opensylabCors;
  }

  // 3. Fallback origin based on environment:
  // In production desktop deployments (Nginx on port 80), default to http://localhost (port 80).
  // Development origins (:5173) must NEVER become silently trusted production origins!
  const std::string defaultOrigin = isProduction ? "http://localhost" : "http://localhost:5173";

  if (chosenCors && *chosenCors) {
    std::string sanitizedOrigin;
    std::string errReason;
    if (validateOrigin(chosenCors, sanitizedOrigin, errReason)) {
      if (isProduction && sanitizedOrigin.find(":5173") != std::string::npos) {
        LOG_WARN("[CORS SECURITY WARNING] Development origin (port 5173) explicitly configured in production environment: '{}'",
                 sanitizedOrigin);
      }
      corsOrigin_ = sanitizedOrigin;
    } else {
      LOG_WARN("[CORS] Invalid CORS origin rejected: '{}' ({}) - Falling back to safe {} default '{}'",
               chosenCors, errReason, isProduction ? "production" : "development", defaultOrigin);
      corsOrigin_ = defaultOrigin;
    }
  } else {
    if (isProduction) {
      LOG_INFO("[CORS] Production environment active: default CORS origin set to 'http://localhost' (desktop Nginx). "
               "Development origin :5173 is NOT trusted.");
    } else {
      LOG_INFO("[CORS] Development environment active: default CORS origin set to 'http://localhost:5173'.");
    }
    corsOrigin_ = defaultOrigin;
  }

  // JWT-Secret-Validierung
  const char *jwtSecret = std::getenv("ISISLAB_JWT_SECRET");
  if (!jwtSecret || !*jwtSecret) {
    jwtSecret = std::getenv("OPENSYLAB_JWT_SECRET");
  }
  if (!jwtSecret || std::string(jwtSecret).find("dev") != std::string::npos ||
      std::string(jwtSecret).find("change") != std::string::npos ||
      std::string(jwtSecret).length() < 32) {
    LOG_WARN("[SECURITY WARNING] Unsicheres oder fehlendes JWT-Secret. "
             "Setze ISISLAB_JWT_SECRET (min. 32 Zeichen) fuer Produktion!");
  }
}

ApiServer::~ApiServer() {
  running_ = false;
  closeServerSocket(serverFd_);
}

bool ApiServer::isRateLimited(const std::string &ip) {
  std::lock_guard<std::mutex> lock(loginMutex_);
  auto now = std::chrono::steady_clock::now();

  // Prune expired entries to bound map growth (max 10000 IPs)
  if (loginAttempts_.size() > 10000) {
    for (auto it = loginAttempts_.begin(); it != loginAttempts_.end();) {
      if (now - it->second.second > std::chrono::seconds(60)) {
        it = loginAttempts_.erase(it);
      } else {
        ++it;
      }
    }
    // Fail-safe: if all entries are fresh (flood scenario), treat unknown IPs
    // as rate-limited rather than allowing unbounded map growth.
    if (loginAttempts_.size() >= 10000 &&
        loginAttempts_.find(ip) == loginAttempts_.end()) {
      return true;
    }
  }

  auto &entry = loginAttempts_[ip];
  // Fenster: 60 Sekunden, max. 10 Versuche
  if (now - entry.second > std::chrono::seconds(60)) {
    entry = {1, now};
    return false;
  }
  return ++entry.first > 10;
}

bool ApiServer::bindAndListen() {
  serverFd_ = socket(AF_INET, SOCK_STREAM, 0);
  if (serverFd_ < 0) {
    return false;
  }

  int opt = 1;
  setsockopt(serverFd_, SOL_SOCKET, SO_REUSEADDR, (const char*)&opt, sizeof(opt));

  sockaddr_in addr{};
  addr.sin_family = AF_INET;
  addr.sin_addr.s_addr = INADDR_ANY;
  addr.sin_port = htons(static_cast<uint16_t>(port_));

  if (bind(serverFd_, reinterpret_cast<sockaddr *>(&addr), sizeof(addr)) < 0) {
    closeServerSocket(serverFd_);
    return false;
  }

  if (listen(serverFd_, 128) < 0) {
    closeServerSocket(serverFd_);
    return false;
  }

  return true;
}

bool ApiServer::run() {
  if (running_) {
    return false;
  }
  if (!bindAndListen()) {
    closeServerSocket(serverFd_);
    return false;
  }

  running_ = true;
  serveLoop();
  return true;
}

void ApiServer::stop() {
  running_ = false;
  closeServerSocket(serverFd_);
}

bool ApiServer::enableTls(const std::string &certPath,
                          const std::string &keyPath) {
  if (running_) {
    return false; // Cannot enable TLS while server is running
  }

  tlsContext_ = std::make_unique<TlsContext>();
  if (!tlsContext_->initialize(certPath, keyPath)) {
    tlsContext_.reset();
    return false;
  }

  tlsEnabled_ = true;
  return true;
}

void ApiServer::disableTls() {
  if (running_) {
    return; // Cannot disable TLS while server is running
  }

  tlsEnabled_ = false;
  tlsContext_.reset();
}

bool ApiServer::isTlsEnabled() const {
  return tlsEnabled_ && tlsContext_ != nullptr && tlsContext_->isInitialized();
}

std::string ApiServer::getTlsError() const {
  if (tlsContext_ != nullptr) {
    return tlsContext_->getLastError();
  }
  return "TLS context not initialized";
}

void ApiServer::serveLoop() {
  while (running_) {
    sockaddr_in clientAddr{};
    socklen_t clientLen = sizeof(clientAddr);
    const int clientFd = accept(
        serverFd_, reinterpret_cast<sockaddr *>(&clientAddr), &clientLen);
    if (clientFd < 0) {
      const int err = errno;
      if (err == EAGAIN || err == EWOULDBLOCK || err == EINTR) {
        continue;
      }
      if (!running_) {
        break;
      }
      continue;
    }

    // Atomically reserve a connection slot. fetch_add returns the value BEFORE
    // the increment, so prev >= kMaxThreads means we are over the limit and
    // must undo the reservation immediately — no TOCTOU window.
    const int prev = activeConnections_.fetch_add(1, std::memory_order_seq_cst);
    if (prev >= kMaxThreads) {
      activeConnections_.fetch_sub(1, std::memory_order_seq_cst);
      const std::string busy = "HTTP/1.1 503 Service Unavailable\r\n"
                               "Content-Type: application/json\r\n"
                               "Content-Length: 0\r\n"
                               "Connection: close\r\n\r\n";
      send(clientFd, busy.c_str(), busy.size(), MSG_NOSIGNAL);
      closeClientSocket(clientFd);
      continue;
    }

    // Disable Nagle's algorithm for sub-millisecond local latency
    int nodelay = 1;
    setsockopt(clientFd, IPPROTO_TCP, TCP_NODELAY, (const char*)&nodelay, sizeof(nodelay));

#ifdef _WIN32
    DWORD timeout = 5000;
    if (setsockopt(clientFd, SOL_SOCKET, SO_RCVTIMEO, (const char*)&timeout, sizeof(timeout)) < 0 ||
        setsockopt(clientFd, SOL_SOCKET, SO_SNDTIMEO, (const char*)&timeout, sizeof(timeout)) < 0) {
#else
    struct timeval tv{5, 0};
    if (setsockopt(clientFd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv)) < 0 ||
        setsockopt(clientFd, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv)) < 0) {
#endif
      activeConnections_.fetch_sub(1, std::memory_order_seq_cst);
      closeClientSocket(clientFd);
      continue;
    }

    std::thread([this, clientFd]() {
      try {
        handleClient(clientFd);
      } catch (...) {
        // Never propagate exceptions out of a detached thread
      }
      closeClientSocket(clientFd);
      activeConnections_.fetch_sub(1, std::memory_order_seq_cst);
    }).detach();
  }
}

void ApiServer::handleClient(int clientFd) {
  if (isTlsEnabled()) {
    handleClientTls(clientFd);
  } else {
    handleClientPlain(clientFd);
  }
}

void ApiServer::handleClientTls(int clientFd) {
  // Create SSL connection
  SSL *ssl = tlsContext_->createSslConnection(clientFd);
  if (ssl == nullptr) {
    // SSL handshake failed - connection will be closed
    return;
  }

  char buffer[8192];
  const int readBytes = SSL_read(ssl, buffer, sizeof(buffer) - 1);
  if (readBytes <= 0) {
    TlsContext::freeSslConnection(ssl);
    return;
  }
  buffer[readBytes] = '\0';

  std::string rawRequest(buffer, static_cast<size_t>(readBytes));
  constexpr size_t kMaxHeaderSize = 65536;
  while (rawRequest.find("\r\n\r\n") == std::string::npos &&
         rawRequest.size() < kMaxHeaderSize) {
    const int hMore = SSL_read(ssl, buffer, sizeof(buffer) - 1);
    if (hMore <= 0)
      break;
    rawRequest.append(buffer, static_cast<size_t>(hMore));
  }
  if (rawRequest.find("\r\n\r\n") == std::string::npos) {
    TlsContext::freeSslConnection(ssl);
    return;
  }

  std::istringstream requestStream{rawRequest};
  std::string requestLine;
  if (!std::getline(requestStream, requestLine)) {
    TlsContext::freeSslConnection(ssl);
    return;
  }
  requestLine = trim(requestLine);

  std::istringstream lineStream(requestLine);
  ApiRequest request;
  lineStream >> request.method;
  // Normalize method to uppercase for consistent comparisons
  for (char &ch : request.method) {
    ch = static_cast<char>(std::toupper(static_cast<unsigned char>(ch)));
  }
  lineStream >> request.path;

  bool dupContentLength = false;
  std::string headerLine;
  while (std::getline(requestStream, headerLine)) {
    if (headerLine == "\r" || headerLine.empty()) {
      break;
    }
    const size_t sep = headerLine.find(':');
    if (sep == std::string::npos) {
      continue;
    }
    const std::string key = toLower(trim(headerLine.substr(0, sep)));
    const std::string value = trim(headerLine.substr(sep + 1));
    // RFC 7230 Â§3.3.2: conflicting duplicate Content-Length is a protocol
    // error.
    if (key == "content-length") {
      const auto existing = request.headers.find("content-length");
      if (existing != request.headers.end() && existing->second != value) {
        dupContentLength = true;
      }
    }
    request.headers[key] = value;
  }
  if (dupContentLength) {
    const std::string resp = "HTTP/1.1 400 Bad Request\r\n"
                             "Content-Type: application/json\r\n"
                             "Content-Length: 0\r\n"
                             "Connection: close\r\n\r\n";
    SSL_write(ssl, resp.c_str(), static_cast<int>(resp.size()));
    TlsContext::freeSslConnection(ssl);
    return;
  }

  std::ostringstream bodyStream;
  bodyStream << requestStream.rdbuf();
  std::string body =
      bodyStream.str(); // Keep raw for Content-Length accumulation
  constexpr size_t kMaxBodySize = 10 * 1024 * 1024;
  auto lengthIt = request.headers.find("content-length");
  if (lengthIt != request.headers.end()) {
    long long parsedLen = 0;
    bool lenParsed = false;
    try { parsedLen = std::stoll(lengthIt->second); lenParsed = true; } catch (...) {}
    if (lenParsed && parsedLen > 0 &&
        static_cast<size_t>(parsedLen) <= kMaxBodySize) {
      size_t length = static_cast<size_t>(parsedLen);
      try {
        while (body.size() < length) {
          const int more = SSL_read(ssl, buffer, sizeof(buffer) - 1);
          if (more <= 0) {
            break;
          }
          buffer[more] = '\0';
          body.append(buffer, static_cast<size_t>(more));
        }
      } catch (const std::bad_alloc &) {
        const std::string oomResp = "HTTP/1.1 413 Content Too Large\r\n"
                                    "Content-Type: application/json\r\n"
                                    "Content-Length: 0\r\n"
                                    "Connection: close\r\n\r\n";
        SSL_write(ssl, oomResp.c_str(), static_cast<int>(oomResp.size()));
        TlsContext::freeSslConnection(ssl);
        return;
      }
      if (body.size() > length) {
        body.resize(length);
      }
    } else if (lenParsed && parsedLen > static_cast<long long>(kMaxBodySize)) {
      const std::string tooLargeResp = "HTTP/1.1 413 Content Too Large\r\n"
                                       "Content-Type: application/json\r\n"
                                       "Content-Length: 0\r\n"
                                       "Connection: close\r\n\r\n";
      SSL_write(ssl, tooLargeResp.c_str(),
                static_cast<int>(tooLargeResp.size()));
      TlsContext::freeSslConnection(ssl);
      return;
    }
  } else {
    // No Content-Length: cap body at kMaxBodySize to prevent unbounded growth
    if (body.size() > kMaxBodySize) {
      body.resize(kMaxBodySize);
    }
  }
  request.body = trimLeadingNewlines(body);

  // Rate-Limiting fuer Login â€” keyed by real TCP peer address (not spoofable)
  const std::string _rlPath = [&] {
    auto p = request.path;
    auto q = p.find('?');
    return q != std::string::npos ? p.substr(0, q) : p;
  }();
  if (request.method == "POST" && _rlPath == "/api/v1/auth/login") {
    sockaddr_in peerAddrTls{};
    socklen_t peerLenTls = sizeof(peerAddrTls);
    std::string clientIp;
    if (getpeername(clientFd, reinterpret_cast<sockaddr *>(&peerAddrTls),
                    &peerLenTls) == 0) {
      char ipBuf[INET_ADDRSTRLEN];
      clientIp = inet_ntop(AF_INET, &peerAddrTls.sin_addr, ipBuf, sizeof(ipBuf))
                     ? ipBuf
                     : "";
    } else {
      // Cannot identify peer â€” fail-safe: reject login to prevent FD-keyed
      // collisions.
      const std::string rlBody =
          R"({"error":{"code":"rate_limit","message":"Zu viele Login-Versuche","hint":"Bitte 60 Sekunden warten."}})";
      std::ostringstream rlOut;
      rlOut << "HTTP/1.1 429 Too Many Requests\r\n"
            << "Content-Type: application/json\r\n"
            << "X-Content-Type-Options: nosniff\r\n"
            << "X-Frame-Options: DENY\r\n"
            << "X-XSS-Protection: 1; mode=block\r\n"
            << "Strict-Transport-Security: max-age=31536000\r\n"
            << "Content-Length: " << rlBody.size() << "\r\n\r\n"
            << rlBody;
      const std::string rlStr = rlOut.str();
      SSL_write(ssl, rlStr.c_str(), static_cast<int>(rlStr.size()));
      TlsContext::freeSslConnection(ssl);
      return;
    }
    if (isRateLimited(clientIp)) {
      const std::string rlBody =
          R"({"error":{"code":"rate_limit","message":"Zu viele Login-Versuche","hint":"Bitte 60 Sekunden warten."}})";
      std::ostringstream rlOut;
      rlOut << "HTTP/1.1 429 Too Many Requests\r\n"
            << "Content-Type: application/json\r\n"
            << "Access-Control-Allow-Origin: " << corsOrigin_ << "\r\n"
            << "X-Content-Type-Options: nosniff\r\n"
            << "X-Frame-Options: DENY\r\n"
            << "X-XSS-Protection: 1; mode=block\r\n"
            << "Strict-Transport-Security: max-age=31536000\r\n"
            << "Content-Length: " << rlBody.size() << "\r\n\r\n"
            << rlBody;
      const std::string rlStr = rlOut.str();
      SSL_write(ssl, rlStr.c_str(), static_cast<int>(rlStr.size()));
      TlsContext::freeSslConnection(ssl);
      return;
    }
  }

  ApiResponse response = router_.handleRequest(request);

  std::ostringstream out;
  out << "HTTP/1.1 " << response.status << " " << statusMessage(response.status)
      << "\r\n";
  out << "Content-Type: " << sanitizeHeaderValue(response.contentType)
      << "\r\n";
  out << "Content-Length: " << response.body.size() << "\r\n";
  out << "Access-Control-Allow-Origin: " << corsOrigin_ << "\r\n";
  out << "Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS\r\n";
  out << "Access-Control-Allow-Headers: Content-Type, X-API-Key, "
         "Authorization\r\n";
  out << "Access-Control-Max-Age: 3600\r\n";
  out << "X-Content-Type-Options: nosniff\r\n";
  out << "X-Frame-Options: DENY\r\n";
  out << "X-XSS-Protection: 1; mode=block\r\n";
  out << "Strict-Transport-Security: max-age=31536000\r\n";
  for (const auto &[k, v] : response.extraHeaders) {
    out << sanitizeHeaderValue(k) << ": " << sanitizeHeaderValue(v) << "\r\n";
  }
  out << "Connection: close\r\n\r\n";
  out << response.body;

  const std::string responseStr = out.str();
  SSL_write(ssl, responseStr.c_str(), static_cast<int>(responseStr.size()));

  TlsContext::freeSslConnection(ssl);
}

void ApiServer::handleClientPlain(int clientFd) {
  char buffer[8192];
  const ssize_t readBytes = recv(clientFd, buffer, sizeof(buffer) - 1, 0);
  if (readBytes <= 0) {
    return;
  }
  buffer[readBytes] = '\0';

  std::string rawRequest(buffer, static_cast<size_t>(readBytes));
  constexpr size_t kMaxHeaderSize = 65536;
  while (rawRequest.find("\r\n\r\n") == std::string::npos &&
         rawRequest.size() < kMaxHeaderSize) {
    const ssize_t hMore = recv(clientFd, buffer, sizeof(buffer) - 1, 0);
    if (hMore <= 0)
      break;
    rawRequest.append(buffer, static_cast<size_t>(hMore));
  }
  if (rawRequest.find("\r\n\r\n") == std::string::npos)
    return;

  std::istringstream requestStream{rawRequest};
  std::string requestLine;
  if (!std::getline(requestStream, requestLine)) {
    return;
  }
  requestLine = trim(requestLine);

  std::istringstream lineStream(requestLine);
  ApiRequest request;
  lineStream >> request.method;
  // Normalize method to uppercase for consistent comparisons
  for (char &ch : request.method) {
    ch = static_cast<char>(std::toupper(static_cast<unsigned char>(ch)));
  }
  lineStream >> request.path;

  bool dupContentLength = false;
  std::string headerLine;
  while (std::getline(requestStream, headerLine)) {
    if (headerLine == "\r" || headerLine.empty()) {
      break;
    }
    const size_t sep = headerLine.find(':');
    if (sep == std::string::npos) {
      continue;
    }
    const std::string key = toLower(trim(headerLine.substr(0, sep)));
    const std::string value = trim(headerLine.substr(sep + 1));
    if (key == "content-length") {
      const auto existing = request.headers.find("content-length");
      if (existing != request.headers.end() && existing->second != value) {
        dupContentLength = true;
      }
    }
    request.headers[key] = value;
  }
  if (dupContentLength) {
    const std::string resp = "HTTP/1.1 400 Bad Request\r\n"
                             "Content-Type: application/json\r\n"
                             "Content-Length: 0\r\n"
                             "Connection: close\r\n\r\n";
    send(clientFd, resp.c_str(), resp.size(), MSG_NOSIGNAL);
    return;
  }

  std::ostringstream bodyStream;
  bodyStream << requestStream.rdbuf();
  std::string body =
      bodyStream.str(); // Keep raw for Content-Length accumulation
  constexpr size_t kMaxBodySizePlain = 10 * 1024 * 1024;
  auto lengthIt = request.headers.find("content-length");
  if (lengthIt != request.headers.end()) {
    long long parsedLen = 0;
    bool lenParsed = false;
    try { parsedLen = std::stoll(lengthIt->second); lenParsed = true; } catch (...) {}
    if (lenParsed && parsedLen > 0 &&
        static_cast<size_t>(parsedLen) <= kMaxBodySizePlain) {
      size_t length = static_cast<size_t>(parsedLen);
      try {
        while (body.size() < length) {
          const ssize_t more = recv(clientFd, buffer, sizeof(buffer) - 1, 0);
          if (more <= 0) {
            break;
          }
          buffer[more] = '\0';
          body.append(buffer, static_cast<size_t>(more));
        }
      } catch (const std::bad_alloc &) {
        const std::string oomResp = "HTTP/1.1 413 Content Too Large\r\n"
                                    "Content-Type: application/json\r\n"
                                    "Content-Length: 0\r\n"
                                    "Connection: close\r\n\r\n";
        send(clientFd, oomResp.c_str(), oomResp.size(), MSG_NOSIGNAL);
        return;
      }
      if (body.size() > length) {
        body.resize(length);
      }
    } else if (lenParsed &&
               parsedLen > static_cast<long long>(kMaxBodySizePlain)) {
      const std::string tooLargeResp = "HTTP/1.1 413 Content Too Large\r\n"
                                       "Content-Type: application/json\r\n"
                                       "Content-Length: 0\r\n"
                                       "Connection: close\r\n\r\n";
      send(clientFd, tooLargeResp.c_str(), tooLargeResp.size(), MSG_NOSIGNAL);
      return;
    }
  } else {
    // No Content-Length: cap body at kMaxBodySizePlain to prevent unbounded growth
    if (body.size() > kMaxBodySizePlain) {
      body.resize(kMaxBodySizePlain);
    }
  }
  request.body = trimLeadingNewlines(body);

  // Rate-Limiting fuer Login â€” keyed by real TCP peer address (not spoofable)
  const std::string _rlPath = [&] {
    auto p = request.path;
    auto q = p.find('?');
    return q != std::string::npos ? p.substr(0, q) : p;
  }();
  if (request.method == "POST" && _rlPath == "/api/v1/auth/login") {
    sockaddr_in peerAddrPlain{};
    socklen_t peerLenPlain = sizeof(peerAddrPlain);
    std::string clientIp;
    if (getpeername(clientFd, reinterpret_cast<sockaddr *>(&peerAddrPlain),
                    &peerLenPlain) == 0) {
      char ipBuf[INET_ADDRSTRLEN];
      clientIp =
          inet_ntop(AF_INET, &peerAddrPlain.sin_addr, ipBuf, sizeof(ipBuf))
              ? ipBuf
              : "";
    } else {
      const std::string rlBody =
          R"({"error":{"code":"rate_limit","message":"Zu viele Login-Versuche","hint":"Bitte 60 Sekunden warten."}})";
      std::ostringstream rlOut;
      rlOut << "HTTP/1.1 429 Too Many Requests\r\n"
            << "Content-Type: application/json\r\n"
            << "X-Content-Type-Options: nosniff\r\n"
            << "X-Frame-Options: DENY\r\n"
            << "X-XSS-Protection: 1; mode=block\r\n"
            << "Content-Length: " << rlBody.size() << "\r\n\r\n"
            << rlBody;
      const std::string rlStr = rlOut.str();
      send(clientFd, rlStr.c_str(), rlStr.size(), MSG_NOSIGNAL);
      return;
    }
    if (isRateLimited(clientIp)) {
      const std::string rlBody =
          R"({"error":{"code":"rate_limit","message":"Zu viele Login-Versuche","hint":"Bitte 60 Sekunden warten."}})";
      std::ostringstream rlOut;
      rlOut << "HTTP/1.1 429 Too Many Requests\r\n"
            << "Content-Type: application/json\r\n"
            << "Access-Control-Allow-Origin: " << corsOrigin_ << "\r\n"
            << "X-Content-Type-Options: nosniff\r\n"
            << "X-Frame-Options: DENY\r\n"
            << "X-XSS-Protection: 1; mode=block\r\n"
            << "Content-Length: " << rlBody.size() << "\r\n\r\n"
            << rlBody;
      const std::string rlStr = rlOut.str();
      send(clientFd, rlStr.c_str(), rlStr.size(), MSG_NOSIGNAL);
      return;
    }
  }

  ApiResponse response = router_.handleRequest(request);

  std::ostringstream out;
  out << "HTTP/1.1 " << response.status << " " << statusMessage(response.status)
      << "\r\n";
  out << "Content-Type: " << sanitizeHeaderValue(response.contentType)
      << "\r\n";
  out << "Content-Length: " << response.body.size() << "\r\n";
  out << "Access-Control-Allow-Origin: " << corsOrigin_ << "\r\n";
  out << "Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS\r\n";
  out << "Access-Control-Allow-Headers: Content-Type, X-API-Key, "
         "Authorization\r\n";
  out << "Access-Control-Max-Age: 3600\r\n";
  out << "X-Content-Type-Options: nosniff\r\n";
  out << "X-Frame-Options: DENY\r\n";
  out << "X-XSS-Protection: 1; mode=block\r\n";
  for (const auto &[k, v] : response.extraHeaders) {
    out << sanitizeHeaderValue(k) << ": " << sanitizeHeaderValue(v) << "\r\n";
  }
  out << "Connection: close\r\n\r\n";
  out << response.body;

  const std::string responseStr = out.str();
  send(clientFd, responseStr.c_str(), responseStr.size(), MSG_NOSIGNAL);
}

// -------------------------------------------------------------------------
// Patient endpoints
// -------------------------------------------------------------------------

ApiResponse ApiRouter::handleListPatients(const RouteContext &ctx) const {
  std::string query;
  auto qIt = ctx.query.find("q");
  if (qIt != ctx.query.end()) {
    query = qIt->second;
  }
  
  auto patients = database_->searchPatients(query);
  std::string jsonStr = "{\"data\":[";
  for (size_t i = 0; i < patients.size(); ++i) {
    if (i > 0) jsonStr += ",";
    jsonStr += "{\"id\":" + std::to_string(patients[i]->getId()) +
               ",\"patient_id\":\"" + jsonEscape(patients[i]->getPatientId()) +
               "\",\"name_ar\":\"" + jsonEscape(patients[i]->getNameAr()) +
               "\",\"name_en\":\"" + jsonEscape(patients[i]->getNameEn()) +
               "\",\"sex\":\"" + jsonEscape(core::Patient::sexToString(patients[i]->getSex())) +
               "\",\"date_of_birth\":\"" + jsonEscape(patients[i]->getDateOfBirth()) +
               "\",\"phone\":\"" + jsonEscape(patients[i]->getPhone()) +
               "\",\"address\":\"" + jsonEscape(patients[i]->getAddress()) +
               "\",\"referring_physician\":\"" + jsonEscape(patients[i]->getReferringPhysician()) +
               "\",\"notes\":\"" + jsonEscape(patients[i]->getNotes()) +
               "\",\"created_at\":" + std::to_string(patients[i]->getCreatedAt()) +
               ",\"updated_at\":" + std::to_string(patients[i]->getUpdatedAt()) + "}";
  }
  jsonStr += "]}";

  return ApiResponse{200, jsonStr, "application/json"};
}

ApiResponse ApiRouter::handleGetPatient(const RouteContext &ctx) const {
  const std::string idStr =
      urlDecode(ctx.path.substr(std::string("/api/v1/patients/").size()));

  if (idStr.empty()) {
    return makeError(400, "validation_error", "Missing patient id",
                     "Provide patient id in URL.");
  }

  int id = 0;
  try {
    id = std::stoi(idStr);
  } catch (...) {
    return makeError(400, "validation_error", "Invalid patient id format", "");
  }

  auto patient = database_->getPatient(id);
  if (!patient) {
    return makeError(404, "not_found", "Patient not found", "");
  }

  std::string jsonStr = "{\"data\":";
  jsonStr += "{\"id\":" + std::to_string(patient->getId()) +
             ",\"patient_id\":\"" + jsonEscape(patient->getPatientId()) +
             "\",\"name_ar\":\"" + jsonEscape(patient->getNameAr()) +
             "\",\"name_en\":\"" + jsonEscape(patient->getNameEn()) +
             "\",\"sex\":\"" + jsonEscape(core::Patient::sexToString(patient->getSex())) +
             "\",\"date_of_birth\":\"" + jsonEscape(patient->getDateOfBirth()) +
             "\",\"phone\":\"" + jsonEscape(patient->getPhone()) +
             "\",\"address\":\"" + jsonEscape(patient->getAddress()) +
             "\",\"referring_physician\":\"" + jsonEscape(patient->getReferringPhysician()) +
             "\",\"notes\":\"" + jsonEscape(patient->getNotes()) +
             "\",\"created_at\":" + std::to_string(patient->getCreatedAt()) +
             ",\"updated_at\":" + std::to_string(patient->getUpdatedAt()) + "}";
  jsonStr += "}";

  return ApiResponse{200, jsonStr, "application/json"};
}

ApiResponse ApiRouter::handleCreatePatient(
    const RouteContext &ctx,
    std::unordered_map<std::string, std::string> &payload) const {
    
  if (payload.find("patient_id") == payload.end() || payload["patient_id"].empty()) {
    return makeError(400, "validation_error", "Missing patient_id", "");
  }

  const std::string nameAr = payload.count("name_ar") ? payload["name_ar"] : "";
  const std::string nameEn = payload.count("name_en") ? payload["name_en"] : "";
  const std::string phone = payload.count("phone") ? payload["phone"] : "";

  // Require telephone number for patient registration
  if (phone.empty()) {
    return makeError(400, "validation_error", "Missing patient telephone number", "Telephone number is required for patient registration.");
  }

  // Validate phone format: normalize and ensure valid length (minimum 7 digits, maximum 15 digits)
  std::string digitsOnly;
  for (char ch : phone) {
    if (std::isdigit(static_cast<unsigned char>(ch))) {
      digitsOnly += ch;
    }
  }
  if (digitsOnly.length() < 7 || digitsOnly.length() > 15) {
    return makeError(400, "validation_error", "Invalid telephone number format", "Phone number must contain between 7 and 15 digits.");
  }

  // Check 3-component name minimum (Arabic or English)
  auto countComponents = [](const std::string &str) -> int {
    int count = 0;
    bool inWord = false;
    for (unsigned char c : str) {
      if (c <= 32) {
        inWord = false;
      } else {
        if (!inWord) {
          count++;
          inWord = true;
        }
      }
    }
    return count;
  };

  const int countAr = countComponents(nameAr);
  const int countEn = countComponents(nameEn);
  if (countAr < 3 && countEn < 3) {
    return makeError(400, "validation_error",
                     "Patient full name must consist of at least three name components",
                     "Please provide a complete 3-part name (First, Middle/Father, and Family/Grandfather name).");
  }

  // Check for duplicate patient (same telephone and matching name)
  const bool confirmDuplicate = (payload.count("confirm_duplicate") &&
                                 (payload.at("confirm_duplicate") == "true" || payload.at("confirm_duplicate") == "1"));
  if (!confirmDuplicate) {
    auto candidates = database_->searchPatients(digitsOnly);
    for (const auto &cand : candidates) {
      if (!cand) continue;
      std::string candDigits;
      for (char ch : cand->getPhone()) {
        if (std::isdigit(static_cast<unsigned char>(ch))) candDigits += ch;
      }
      if (candDigits == digitsOnly) {
        bool exactName = (!nameAr.empty() && cand->getNameAr() == nameAr) ||
                         (!nameEn.empty() && cand->getNameEn() == nameEn);
        if (exactName) {
          std::string dupJson = "{\"code\":\"duplicate_patient\",\"message\":\"A patient with the same name and telephone number already exists.\",\"existing_patient\":{"
                                "\"id\":" + std::to_string(cand->getId()) + ","
                                "\"patient_id\":\"" + jsonEscape(cand->getPatientId()) + "\","
                                "\"name_ar\":\"" + jsonEscape(cand->getNameAr()) + "\","
                                "\"name_en\":\"" + jsonEscape(cand->getNameEn()) + "\","
                                "\"phone\":\"" + jsonEscape(cand->getPhone()) + "\"}}";
          return ApiResponse{409, "{\"error\":" + dupJson + "}", "application/json"};
        }
      }
    }
  }

  core::Patient patient;
  patient.setPatientId(payload["patient_id"]);
  if (!nameAr.empty()) patient.setNameAr(nameAr);
  if (!nameEn.empty()) patient.setNameEn(nameEn);
  if (payload.count("sex")) patient.setSex(core::Patient::stringToSex(payload["sex"]));
  if (payload.count("date_of_birth")) patient.setDateOfBirth(payload["date_of_birth"]);
  patient.setPhone(phone);
  if (payload.count("address")) patient.setAddress(payload["address"]);
  if (payload.count("referring_physician")) patient.setReferringPhysician(payload["referring_physician"]);
  if (payload.count("notes")) patient.setNotes(payload["notes"]);

  if (!database_->createPatient(patient, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  int createdId = 0;
  auto matches = database_->searchPatients(patient.getPatientId());
  for (const auto &m : matches) {
    if (m && m->getPatientId() == patient.getPatientId()) {
      createdId = m->getId();
      break;
    }
  }

  std::string respJson = "{\"status\":\"success\",\"data\":{"
                         "\"id\":" + std::to_string(createdId) + ","
                         "\"patient_id\":\"" + jsonEscape(patient.getPatientId()) + "\","
                         "\"name_ar\":\"" + jsonEscape(patient.getNameAr()) + "\","
                         "\"name_en\":\"" + jsonEscape(patient.getNameEn()) + "\","
                         "\"phone\":\"" + jsonEscape(patient.getPhone()) + "\""
                         "}}";
  return ApiResponse{201, respJson, "application/json"};
}

ApiResponse ApiRouter::handleMatchPatients(const RouteContext &ctx) const {
  std::string nameQuery;
  std::string phoneQuery;
  auto nIt = ctx.query.find("name");
  if (nIt != ctx.query.end()) nameQuery = nIt->second;
  auto pIt = ctx.query.find("phone");
  if (pIt != ctx.query.end()) phoneQuery = pIt->second;

  std::vector<std::unique_ptr<core::Patient>> candidates;
  std::unordered_set<int> seenIds;

  if (!phoneQuery.empty()) {
    auto pMatches = database_->searchPatients(phoneQuery);
    for (auto &p : pMatches) {
      if (p && seenIds.insert(p->getId()).second) {
        candidates.push_back(std::move(p));
      }
    }
  }
  if (!nameQuery.empty()) {
    auto nMatches = database_->searchPatients(nameQuery);
    for (auto &p : nMatches) {
      if (p && seenIds.insert(p->getId()).second) {
        candidates.push_back(std::move(p));
      }
    }
  }

  auto normalizePhone = [](const std::string &p) {
    std::string d;
    for (char c : p) if (std::isdigit(static_cast<unsigned char>(c))) d += c;
    return d;
  };
  std::string normQueryPhone = normalizePhone(phoneQuery);

  std::string jsonStr = "{\"data\":[";
  size_t addedCount = 0;
  for (const auto &pat : candidates) {
    if (!pat) continue;
    std::string candPhone = normalizePhone(pat->getPhone());
    std::string matchType = "FUZZY_MATCH";
    int confidenceScore = 50;

    bool phoneMatch = (!normQueryPhone.empty() && candPhone == normQueryPhone);
    bool nameMatch = (!nameQuery.empty() && 
                      (pat->getNameAr().find(nameQuery) != std::string::npos ||
                       pat->getNameEn().find(nameQuery) != std::string::npos ||
                       nameQuery.find(pat->getNameEn()) != std::string::npos));

    if (phoneMatch && nameMatch) {
      matchType = "EXACT_MATCH";
      confidenceScore = 100;
    } else if (phoneMatch) {
      matchType = "PHONE_MATCH"; // Possible family member sharing phone
      confidenceScore = 80;
    } else if (nameMatch) {
      matchType = "NAME_MATCH";
      confidenceScore = 75;
    }

    if (addedCount > 0) jsonStr += ",";
    jsonStr += "{\"id\":" + std::to_string(pat->getId()) +
               ",\"patient_id\":\"" + jsonEscape(pat->getPatientId()) +
               "\",\"name_ar\":\"" + jsonEscape(pat->getNameAr()) +
               "\",\"name_en\":\"" + jsonEscape(pat->getNameEn()) +
               "\",\"phone\":\"" + jsonEscape(pat->getPhone()) +
               "\",\"sex\":\"" + jsonEscape(core::Patient::sexToString(pat->getSex())) +
               "\",\"date_of_birth\":\"" + jsonEscape(pat->getDateOfBirth()) +
               "\",\"match_type\":\"" + matchType +
               "\",\"confidence\":" + std::to_string(confidenceScore) + "}";
    addedCount++;
  }
  jsonStr += "]}";

  return ApiResponse{200, jsonStr, "application/json"};
}

ApiResponse ApiRouter::handleUpdatePatient(
    const RouteContext &ctx,
    const std::unordered_map<std::string, std::string> &payload) const {
    
  const std::string idStr =
      urlDecode(ctx.path.substr(std::string("/api/v1/patients/").size()));

  int id = 0;
  try {
    id = std::stoi(idStr);
  } catch (...) {
    return makeError(400, "validation_error", "Invalid patient id format", "");
  }

  auto patient = database_->getPatient(id);
  if (!patient) {
    return makeError(404, "not_found", "Patient not found", "");
  }
  
  if (payload.count("name_ar")) patient->setNameAr(payload.at("name_ar"));
  if (payload.count("name_en")) patient->setNameEn(payload.at("name_en"));
  if (payload.count("sex")) patient->setSex(core::Patient::stringToSex(payload.at("sex")));
  if (payload.count("date_of_birth")) patient->setDateOfBirth(payload.at("date_of_birth"));
  if (payload.count("phone")) patient->setPhone(payload.at("phone"));
  if (payload.count("address")) patient->setAddress(payload.at("address"));
  if (payload.count("referring_physician")) patient->setReferringPhysician(payload.at("referring_physician"));
  if (payload.count("notes")) patient->setNotes(payload.at("notes"));

  if (!database_->updatePatient(*patient, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  return ApiResponse{200, "{\"status\":\"success\"}", "application/json"};
}

// -------------------------------------------------------------------------
// Visit endpoints
// -------------------------------------------------------------------------

ApiResponse ApiRouter::handleListVisits(const RouteContext &ctx) const {
  std::string patientIdStr;
  auto it = ctx.query.find("patient_id");
  if (it != ctx.query.end()) {
      patientIdStr = it->second;
  }
  
  std::vector<std::unique_ptr<core::Visit>> visits;
  if (!patientIdStr.empty()) {
      try {
          int pid = std::stoi(patientIdStr);
          visits = database_->getVisitsByPatient(pid);
      } catch(...) {
          return makeError(400, "validation_error", "Invalid patient_id query param", "");
      }
  } else {
      int limitVal = 100;
      auto limitIt = ctx.query.find("limit");
      if (limitIt != ctx.query.end()) {
          try {
              int parsed = std::stoi(limitIt->second);
              if (parsed > 0 && parsed <= 500) limitVal = parsed;
          } catch(...) {}
      }
      visits = database_->getVisitsByDateRange(0, std::time(nullptr) + 86400 * 365);
      if (static_cast<int>(visits.size()) > limitVal) {
          visits.resize(static_cast<size_t>(limitVal));
      }
  }
  
  std::string jsonStr = "{\"data\":[";
  for (size_t i = 0; i < visits.size(); ++i) {
    if (i > 0) jsonStr += ",";
    jsonStr += "{\"id\":" + std::to_string(visits[i]->getId()) +
               ",\"visit_id\":\"" + jsonEscape(visits[i]->getVisitId()) +
               "\",\"patient_id\":" + std::to_string(visits[i]->getPatientId()) +
               ",\"visit_date\":" + std::to_string(visits[i]->getVisitDate()) +
               ",\"physician\":\"" + jsonEscape(visits[i]->getPhysician()) +
               "\",\"notes\":\"" + jsonEscape(visits[i]->getNotes()) +
               "\",\"created_at\":" + std::to_string(visits[i]->getCreatedAt()) +
               ",\"updated_at\":" + std::to_string(visits[i]->getUpdatedAt()) + "}";
  }
  jsonStr += "]}";

  return ApiResponse{200, jsonStr, "application/json"};
}

ApiResponse ApiRouter::handleGetVisit(const RouteContext &ctx) const {
  const std::string idStr =
      urlDecode(ctx.path.substr(std::string("/api/v1/visits/").size()));

  int id = 0;
  try {
    id = std::stoi(idStr);
  } catch (...) {
    return makeError(400, "validation_error", "Invalid visit id format", "");
  }

  auto visit = database_->getVisit(id);
  if (!visit) {
    return makeError(404, "not_found", "Visit not found", "");
  }

  std::string jsonStr = "{\"data\":";
  jsonStr += "{\"id\":" + std::to_string(visit->getId()) +
             ",\"visit_id\":\"" + jsonEscape(visit->getVisitId()) +
             "\",\"patient_id\":" + std::to_string(visit->getPatientId()) +
             ",\"visit_date\":" + std::to_string(visit->getVisitDate()) +
             ",\"physician\":\"" + jsonEscape(visit->getPhysician()) +
             "\",\"notes\":\"" + jsonEscape(visit->getNotes()) +
             "\",\"created_at\":" + std::to_string(visit->getCreatedAt()) +
             ",\"updated_at\":" + std::to_string(visit->getUpdatedAt()) + "}";
  jsonStr += "}";

  return ApiResponse{200, jsonStr, "application/json"};
}

ApiResponse ApiRouter::handleCreateVisit(
    const RouteContext &ctx,
    std::unordered_map<std::string, std::string> &payload) const {
    
  if (payload.find("visit_id") == payload.end() || payload["visit_id"].empty()) {
    return makeError(400, "validation_error", "Missing visit_id", "");
  }
  if (payload.find("patient_id") == payload.end() || payload["patient_id"].empty()) {
    return makeError(400, "validation_error", "Missing patient_id", "");
  }

  core::Visit visit;
  visit.setVisitId(payload["visit_id"]);
  
  try {
      visit.setPatientId(std::stoi(payload["patient_id"]));
  } catch(...) {
      return makeError(400, "validation_error", "Invalid patient_id", "");
  }
  
  if (payload.count("visit_date") && !payload["visit_date"].empty()) {
      try {
          visit.setVisitDate(std::stoll(payload["visit_date"]));
      } catch(...) {
          return makeError(400, "validation_error", "Invalid visit_date", "");
      }
  }
  
  if (payload.count("physician")) visit.setPhysician(payload["physician"]);
  if (payload.count("notes")) visit.setNotes(payload["notes"]);

  if (!database_->createVisit(visit, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }
  
  return ApiResponse{201, "{\"status\":\"success\"}", "application/json"};
}

ApiResponse ApiRouter::handleUpdateVisit(
    const RouteContext &ctx,
    const std::unordered_map<std::string, std::string> &payload) const {
  
  // Updating visits isn't supported yet, but we will return success placeholder
  return ApiResponse{200, "{\"status\":\"success\"}", "application/json"};
}

// -------------------------------------------------------------------------
// Test Catalog Handlers
// -------------------------------------------------------------------------

ApiResponse ApiRouter::handleListTestDefinitions(const RouteContext &ctx) const {
  auto defs = database_->getAllTestDefinitions();
  
  std::string jsonStr = "{\"data\":[";
  for (size_t i = 0; i < defs.size(); ++i) {
    if (i > 0) jsonStr += ",";
    jsonStr += "{\"id\":" + std::to_string(defs[i]->getId()) +
               ",\"test_code\":\"" + jsonEscape(defs[i]->getTestCode()) +
               "\",\"name_ar\":\"" + jsonEscape(defs[i]->getNameAr()) +
               "\",\"name_en\":\"" + jsonEscape(defs[i]->getNameEn()) +
               "\",\"unit\":\"" + jsonEscape(defs[i]->getUnit()) +
               "\",\"department\":\"" + jsonEscape(defs[i]->getDepartment()) +
               "\",\"turnaround_time_mins\":" + std::to_string(defs[i]->getTurnaroundTimeMins()) +
               ",\"price\":" + std::to_string(defs[i]->getPrice()) +
               ",\"specimen_type\":\"" + jsonEscape(defs[i]->getSpecimenType()) +
               "\",\"container\":\"" + jsonEscape(defs[i]->getContainer()) +
               "\",\"result_type\":\"" + jsonEscape(defs[i]->getResultType()) +
               "\",\"is_active\":" + (defs[i]->isActive() ? "true" : "false") + "}";
  }
  jsonStr += "]}";

  return ApiResponse{200, jsonStr, "application/json"};
}

ApiResponse ApiRouter::handleGetTestDefinition(const RouteContext &ctx) const {
  const std::string idStr = urlDecode(ctx.path.substr(std::string("/api/v1/catalog/tests/").size()));
  int id = 0;
  try {
    id = std::stoi(idStr);
  } catch (...) {
    return makeError(400, "validation_error", "Invalid test id format", "");
  }

  auto def = database_->getTestDefinition(id);
  if (!def) {
    return makeError(404, "not_found", "Test Definition not found", "");
  }

  std::string jsonStr = "{\"data\":";
  jsonStr += "{\"id\":" + std::to_string(def->getId()) +
             ",\"test_code\":\"" + jsonEscape(def->getTestCode()) +
             "\",\"name_ar\":\"" + jsonEscape(def->getNameAr()) +
             "\",\"name_en\":\"" + jsonEscape(def->getNameEn()) +
             "\",\"unit\":\"" + jsonEscape(def->getUnit()) +
             "\",\"department\":\"" + jsonEscape(def->getDepartment()) +
             "\",\"turnaround_time_mins\":" + std::to_string(def->getTurnaroundTimeMins()) +
             ",\"price\":" + std::to_string(def->getPrice()) +
             ",\"specimen_type\":\"" + jsonEscape(def->getSpecimenType()) +
             "\",\"container\":\"" + jsonEscape(def->getContainer()) +
             "\",\"method\":\"" + jsonEscape(def->getMethod()) +
             "\",\"result_type\":\"" + jsonEscape(def->getResultType()) +
             "\",\"is_active\":" + (def->isActive() ? "true" : "false") +
             ",\"reference_ranges\":[";
  
  const auto& rrs = def->getReferenceRanges();
  for (size_t i = 0; i < rrs.size(); ++i) {
      if (i > 0) jsonStr += ",";
      jsonStr += "{\"id\":" + std::to_string(rrs[i].id) +
                 ",\"sex\":\"" + core::ReferenceRange::sexToString(rrs[i].sex) +
                 "\",\"min_age_days\":" + std::to_string(rrs[i].minAgeDays) +
                 ",\"max_age_days\":" + std::to_string(rrs[i].maxAgeDays) +
                 ",\"low_normal\":" + std::to_string(rrs[i].lowNormal) +
                 ",\"high_normal\":" + std::to_string(rrs[i].highNormal) +
                 ",\"low_critical\":" + std::to_string(rrs[i].lowCritical) +
                 ",\"high_critical\":" + std::to_string(rrs[i].highCritical) + "}";
  }
  jsonStr += "]}";

  return ApiResponse{200, jsonStr, "application/json"};
}

ApiResponse ApiRouter::handleCreateTestDefinition(
    const RouteContext &ctx,
    std::unordered_map<std::string, std::string> &payload) const {
    
  if (ctx.effectiveRole != "ADMIN" && ctx.effectiveRole != "LAB_DIRECTOR") {
    return makeError(403, "forbidden", "Only administrators can create catalog tests", "");
  }

  if (payload.find("test_code") == payload.end() || payload["test_code"].empty()) {
    return makeError(400, "validation_error", "Missing test_code", "");
  }

  core::TestDefinition def;
  def.setTestCode(payload["test_code"]);
  if (payload.count("name_ar")) def.setNameAr(payload["name_ar"]);
  if (payload.count("name_en")) def.setNameEn(payload["name_en"]);
  if (payload.count("unit")) def.setUnit(payload["unit"]);
  if (payload.count("department")) def.setDepartment(payload["department"]);
  
  if (payload.count("turnaround_time_mins") && !payload["turnaround_time_mins"].empty()) {
      try {
          def.setTurnaroundTimeMins(std::stoi(payload["turnaround_time_mins"]));
      } catch(...) {}
  }

  if (payload.count("price") && !payload["price"].empty()) {
    try {
      double p = std::stod(payload["price"]);
      if (p < 0.0) {
        return makeError(400, "validation_error", "Price cannot be negative", "Enter a non-negative price in EGP.");
      }
      def.setPrice(p);
    } catch (...) {
      return makeError(400, "validation_error", "Invalid numeric price format", "");
    }
  }

  if (payload.count("specimen_type")) def.setSpecimenType(payload["specimen_type"]);
  if (payload.count("container")) def.setContainer(payload["container"]);
  if (payload.count("result_type")) def.setResultType(payload["result_type"]);
  if (payload.count("method")) def.setMethod(payload["method"]);

  if (!database_->createTestDefinition(def, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }
  
  return ApiResponse{201, "{\"status\":\"success\"}", "application/json"};
}

ApiResponse ApiRouter::handleUpdateTestDefinition(
    const RouteContext &ctx,
    const std::unordered_map<std::string, std::string> &payload) const {
  if (ctx.effectiveRole != "ADMIN" && ctx.effectiveRole != "LAB_DIRECTOR") {
    return makeError(403, "forbidden", "Only administrators can edit catalog test definitions and pricing", "");
  }

  const std::string idStr = urlDecode(ctx.path.substr(std::string("/api/v1/catalog/tests/").size()));
  int id = 0;
  try {
    id = std::stoi(idStr);
  } catch (...) {
    return makeError(400, "validation_error", "Invalid test id format", "");
  }

  auto def = database_->getTestDefinition(id);
  if (!def) {
    return makeError(404, "not_found", "Test Definition not found", "");
  }

  if (payload.count("test_code") && !payload.at("test_code").empty()) def->setTestCode(payload.at("test_code"));
  if (payload.count("name_ar")) def->setNameAr(payload.at("name_ar"));
  if (payload.count("name_en")) def->setNameEn(payload.at("name_en"));
  if (payload.count("unit")) def->setUnit(payload.at("unit"));
  if (payload.count("department")) def->setDepartment(payload.at("department"));
  if (payload.count("turnaround_time_mins") && !payload.at("turnaround_time_mins").empty()) {
    try { def->setTurnaroundTimeMins(std::stoi(payload.at("turnaround_time_mins"))); } catch (...) {}
  }
  if (payload.count("price") && !payload.at("price").empty()) {
    try {
      double p = std::stod(payload.at("price"));
      if (p < 0.0) {
        return makeError(400, "validation_error", "Price cannot be negative", "Enter a non-negative price in EGP.");
      }
      def->setPrice(p);
    } catch (...) {
      return makeError(400, "validation_error", "Invalid numeric price format", "");
    }
  }
  if (payload.count("is_active")) {
    def->setActive(payload.at("is_active") == "true" || payload.at("is_active") == "1");
  }
  if (payload.count("specimen_type")) def->setSpecimenType(payload.at("specimen_type"));
  if (payload.count("container")) def->setContainer(payload.at("container"));
  if (payload.count("result_type")) def->setResultType(payload.at("result_type"));
  if (payload.count("method")) def->setMethod(payload.at("method"));

  if (!database_->updateTestDefinition(*def, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  return ApiResponse{200, "{\"status\":\"success\",\"data\":{\"id\":" + std::to_string(def->getId()) + ",\"price\":" + std::to_string(def->getPrice()) + "}}", "application/json"};
}

ApiResponse ApiRouter::handleListTestProfiles(const RouteContext &ctx) const {
  auto profiles = database_->getAllTestProfiles();
  
  std::string jsonStr = "{\"data\":[";
  for (size_t i = 0; i < profiles.size(); ++i) {
    if (i > 0) jsonStr += ",";
    jsonStr += "{\"id\":" + std::to_string(profiles[i]->getId()) +
               ",\"profile_code\":\"" + jsonEscape(profiles[i]->getProfileCode()) +
               "\",\"name_ar\":\"" + jsonEscape(profiles[i]->getNameAr()) +
               "\",\"name_en\":\"" + jsonEscape(profiles[i]->getNameEn()) +
               "\",\"is_active\":" + (profiles[i]->isActive() ? "true" : "false") + "}";
  }
  jsonStr += "]}";

  return ApiResponse{200, jsonStr, "application/json"};
}

ApiResponse ApiRouter::handleGetTestProfile(const RouteContext &ctx) const {
  const std::string idStr = urlDecode(ctx.path.substr(std::string("/api/v1/catalog/profiles/").size()));
  int id = 0;
  try {
    id = std::stoi(idStr);
  } catch (...) {
    return makeError(400, "validation_error", "Invalid profile id format", "");
  }

  auto profile = database_->getTestProfile(id);
  if (!profile) {
    return makeError(404, "not_found", "Test Profile not found", "");
  }

  std::string jsonStr = "{\"data\":";
  jsonStr += "{\"id\":" + std::to_string(profile->getId()) +
             ",\"profile_code\":\"" + jsonEscape(profile->getProfileCode()) +
             "\",\"name_ar\":\"" + jsonEscape(profile->getNameAr()) +
             "\",\"name_en\":\"" + jsonEscape(profile->getNameEn()) +
             "\",\"is_active\":" + (profile->isActive() ? "true" : "false") +
             ",\"tests\":[";
  
  const auto& tests = profile->getTests();
  for (size_t i = 0; i < tests.size(); ++i) {
      if (i > 0) jsonStr += ",";
      jsonStr += "{\"id\":" + std::to_string(tests[i].getId()) +
                 ",\"test_code\":\"" + jsonEscape(tests[i].getTestCode()) +
                 "\",\"name_ar\":\"" + jsonEscape(tests[i].getNameAr()) +
                 "\",\"name_en\":\"" + jsonEscape(tests[i].getNameEn()) + "\"}";
  }
  jsonStr += "]}";

  return ApiResponse{200, jsonStr, "application/json"};
}

ApiResponse ApiRouter::handleCreateTestProfile(
    const RouteContext &ctx,
    std::unordered_map<std::string, std::string> &payload) const {
    
  if (payload.find("profile_code") == payload.end() || payload["profile_code"].empty()) {
    return makeError(400, "validation_error", "Missing profile_code", "");
  }

  core::TestProfile profile;
  profile.setProfileCode(payload["profile_code"]);
  if (payload.count("name_ar")) profile.setNameAr(payload["name_ar"]);
  if (payload.count("name_en")) profile.setNameEn(payload["name_en"]);

  if (!database_->createTestProfile(profile, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }
  
  return ApiResponse{201, "{\"status\":\"success\"}", "application/json"};
}

ApiResponse ApiRouter::handleUpdateTestProfile(
    const RouteContext &ctx,
    const std::unordered_map<std::string, std::string> &payload) const {
  return ApiResponse{200, "{\"status\":\"success\"}", "application/json"};
}

ApiResponse ApiRouter::handleCreateInvoice(
    const RouteContext &ctx,
    std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  try {
    core::Invoice inv;
    std::string invoiceNum = payload.count("invoice_number") ? payload["invoice_number"] : "";
    if (invoiceNum.empty()) {
      const auto now = std::time(nullptr);
      const auto *tm = std::localtime(&now);
      char buf[32];
      std::snprintf(buf, sizeof(buf), "INV-%04d%02d%02d-%04d",
                    tm ? tm->tm_year + 1900 : 2026, tm ? tm->tm_mon + 1 : 1, tm ? tm->tm_mday : 1,
                    static_cast<int>(std::rand() % 9000 + 1000));
      invoiceNum = buf;
    }
    inv.setInvoiceNumber(invoiceNum);
    inv.setVisitId(payload.count("visit_id") && !payload["visit_id"].empty() ? std::stoi(payload["visit_id"]) : 0);
    if (payload.count("patient_id")) inv.setPatientId(payload["patient_id"]);
    if (payload.count("patient_name")) inv.setPatientName(payload["patient_name"]);
    if (payload.count("notes")) inv.setNotes(payload["notes"]);
    inv.setSubtotal(std::stod(payload.count("subtotal") ? payload["subtotal"] : "0.0"));
    inv.setDiscountType(core::Invoice::stringToDiscountType(payload.count("discount_type") ? payload["discount_type"] : "NONE"));
    inv.setDiscountValue(std::stod(payload.count("discount_value") ? payload["discount_value"] : "0.0"));
    inv.setPaid(std::stod(payload.count("paid") ? payload["paid"] : "0.0"));
    inv.setStatus(core::Invoice::stringToStatus(payload.count("status") ? payload["status"] : "DRAFT"));
    inv.calculateTotals();

    if (database_->createInvoice(inv, ctx.actor)) {
      nlohmann::json res;
      res["message"] = "Invoice created";
      res["invoice_number"] = inv.getInvoiceNumber();
      res["status"] = inv.getStatusString();
      res["net_total"] = inv.getNetTotal();
      res["balance"] = inv.getBalance();
      return ApiResponse{201, res.dump(), "application/json"};
    }
  } catch (const std::exception &e) {
    return makeError(400, "invalid_data", "Invalid data format", e.what());
  }
  return makeError(500, "server_error", "Failed to create invoice", "");
}

ApiResponse ApiRouter::handleGetInvoice(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  try {
    const std::string idStr = ctx.path.substr(std::string("/api/v1/invoices/").size());
    auto inv = database_->getInvoice(std::stoi(idStr));
    if (!inv) return makeError(404, "not_found", "Invoice not found", "");

    nlohmann::json j;
    j["id"] = inv->getId();
    j["invoice_number"] = inv->getInvoiceNumber();
    j["visit_id"] = inv->getVisitId();
    j["patient_id"] = inv->getPatientId();
    j["patient_name"] = inv->getPatientName();
    j["notes"] = inv->getNotes();
    j["subtotal"] = inv->getSubtotal();
    j["discount_type"] = inv->getDiscountTypeString();
    j["discount_value"] = inv->getDiscountValue();
    j["net_total"] = inv->getNetTotal();
    j["paid"] = inv->getPaid();
    j["balance"] = inv->getBalance();
    j["status"] = inv->getStatusString();
    j["created_at"] = inv->getCreatedAt();
    
    nlohmann::json payments = nlohmann::json::array();
    for (const auto& p : database_->getPaymentsByInvoice(inv->getId())) {
        nlohmann::json pj;
        pj["id"] = p->getId();
        pj["invoice_id"] = p->getInvoiceId();
        pj["amount"] = p->getAmount();
        pj["method"] = p->getMethodString();
        pj["reference"] = p->getReference();
        pj["created_by"] = p->getCreatedBy();
        pj["created_at"] = p->getCreatedAt();
        payments.push_back(pj);
    }
    j["payments"] = payments;

    return ApiResponse{200, j.dump(), "application/json"};
  } catch (const std::exception &e) {
    return makeError(400, "invalid_id", "Invalid invoice ID", "");
  }
}

ApiResponse ApiRouter::handleListInvoices(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  std::string status = ctx.query.count("status") ? ctx.query.at("status") : "";
  std::string query = ctx.query.count("query") ? ctx.query.at("query") : (ctx.query.count("search") ? ctx.query.at("search") : "");
  int limit = 100;
  int offset = 0;
  if (ctx.query.count("limit")) {
    try { limit = std::stoi(ctx.query.at("limit")); } catch (...) {}
  }
  if (ctx.query.count("offset")) {
    try { offset = std::stoi(ctx.query.at("offset")); } catch (...) {}
  }

  auto invoices = database_->getInvoices(status, query, limit, offset);
  nlohmann::json arr = nlohmann::json::array();
  for (const auto &inv : invoices) {
    nlohmann::json j;
    j["id"] = inv->getId();
    j["invoice_number"] = inv->getInvoiceNumber();
    j["visit_id"] = inv->getVisitId();
    j["patient_id"] = inv->getPatientId();
    j["patient_name"] = inv->getPatientName();
    j["notes"] = inv->getNotes();
    j["subtotal"] = inv->getSubtotal();
    j["discount_type"] = inv->getDiscountTypeString();
    j["discount_value"] = inv->getDiscountValue();
    j["net_total"] = inv->getNetTotal();
    j["paid"] = inv->getPaid();
    j["balance"] = inv->getBalance();
    j["status"] = inv->getStatusString();
    j["created_at"] = inv->getCreatedAt();
    arr.push_back(j);
  }
  return ApiResponse{200, nlohmann::json{{"data", arr}, {"total", invoices.size()}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleListInvoicesByVisit(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  try {
    // /api/v1/visits/(\d+)/invoices
    auto start = std::string("/api/v1/visits/").size();
    auto end = ctx.path.find("/invoices");
    if (end == std::string::npos) return makeError(400, "invalid_path", "Invalid path", "");
    
    const std::string idStr = ctx.path.substr(start, end - start);
    auto invoices = database_->getInvoicesByVisit(std::stoi(idStr));

    nlohmann::json arr = nlohmann::json::array();
    for (const auto &inv : invoices) {
      nlohmann::json j;
      j["id"] = inv->getId();
      j["invoice_number"] = inv->getInvoiceNumber();
      j["visit_id"] = inv->getVisitId();
      j["patient_id"] = inv->getPatientId();
      j["patient_name"] = inv->getPatientName();
      j["notes"] = inv->getNotes();
      j["subtotal"] = inv->getSubtotal();
      j["discount_type"] = inv->getDiscountTypeString();
      j["discount_value"] = inv->getDiscountValue();
      j["net_total"] = inv->getNetTotal();
      j["paid"] = inv->getPaid();
      j["balance"] = inv->getBalance();
      j["status"] = inv->getStatusString();
      j["created_at"] = inv->getCreatedAt();
      arr.push_back(j);
    }
    return ApiResponse{200, arr.dump(), "application/json"};
  } catch (const std::exception &) {
    return makeError(400, "invalid_id", "Invalid visit ID", "");
  }
}

ApiResponse ApiRouter::handleUpdateInvoice(
    const RouteContext &ctx,
    const std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  try {
    const std::string idStr = ctx.path.substr(std::string("/api/v1/invoices/").size());
    auto inv = database_->getInvoice(std::stoi(idStr));
    if (!inv) return makeError(404, "not_found", "Invoice not found", "");

    if (payload.count("status")) inv->setStatus(core::Invoice::stringToStatus(payload.at("status")));
    if (payload.count("discount_type")) inv->setDiscountType(core::Invoice::stringToDiscountType(payload.at("discount_type")));
    if (payload.count("discount_value")) inv->setDiscountValue(std::stod(payload.at("discount_value")));
    if (payload.count("notes")) inv->setNotes(payload.at("notes"));
    
    inv->calculateTotals();

    if (database_->updateInvoice(*inv, ctx.actor)) {
      return ApiResponse{200, R"({"message": "Invoice updated"})", "application/json"};
    }
  } catch (const std::exception &) {
    return makeError(400, "invalid_data", "Invalid update format", "");
  }
  return makeError(500, "server_error", "Failed to update invoice", "");
}

ApiResponse ApiRouter::handleCreatePayment(
    const RouteContext &ctx,
    std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  try {
    // /api/v1/invoices/(\d+)/payments
    auto start = std::string("/api/v1/invoices/").size();
    auto end = ctx.path.find("/payments");
    if (end == std::string::npos) return makeError(400, "invalid_path", "Invalid path", "");
    
    const std::string idStr = ctx.path.substr(start, end - start);
    int invoiceId = std::stoi(idStr);

    core::Payment payment;
    payment.setInvoiceId(invoiceId);
    payment.setAmount(std::stod(payload.count("amount") ? payload["amount"] : "0.0"));
    payment.setMethod(core::Payment::stringToMethod(payload.count("method") ? payload["method"] : "CASH"));
    payment.setReference(payload.count("reference") ? payload["reference"] : "");
    if (payload.count("notes")) payment.setNotes(payload["notes"]);
    if (payload.count("created_by")) payment.setCreatedBy(payload["created_by"]);

    if (database_->createPayment(payment, ctx.actor)) {
      auto updatedInv = database_->getInvoice(invoiceId);
      nlohmann::json res;
      res["message"] = "Payment created";
      if (updatedInv) {
        res["paid"] = updatedInv->getPaid();
        res["balance"] = updatedInv->getBalance();
        res["status"] = updatedInv->getStatusString();
      }
      return ApiResponse{201, res.dump(), "application/json"};
    }
  } catch (const std::exception &) {
    return makeError(400, "invalid_data", "Invalid payment data", "");
  }
  return makeError(500, "server_error", "Failed to create payment", "");
}

// ---------------------------------------------------------------------------
// Financial Accounting & Expenses
// ---------------------------------------------------------------------------

ApiResponse ApiRouter::handleCreateExpense(
    const RouteContext &ctx,
    std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  if (ctx.effectiveRole != "ADMIN" && ctx.effectiveRole != "OPERATOR") {
    return makeError(403, "forbidden", "Access denied",
                     "Admin or Operator role required to record expenses.");
  }

  if (payload.find("amount") == payload.end() || payload["amount"].empty()) {
    return makeError(400, "validation_error", "Missing amount",
                     "Provide amount in request body.");
  }
  if (payload.find("category") == payload.end() || payload["category"].empty()) {
    return makeError(400, "validation_error", "Missing category",
                     "Provide category in request body.");
  }
  if (payload.find("payee") == payload.end() || payload["payee"].empty()) {
    return makeError(400, "validation_error", "Missing payee",
                     "Provide payee in request body.");
  }

  double amount = 0.0;
  try {
    amount = std::stod(payload["amount"]);
    if (amount <= 0.0) {
      return makeError(400, "validation_error", "Invalid amount",
                       "Amount must be greater than zero.");
    }
  } catch (...) {
    return makeError(400, "validation_error", "Invalid amount",
                     "Amount must be a valid number.");
  }

  std::string expenseNumber = payload["expense_number"];
  if (expenseNumber.empty()) {
    const auto now = std::time(nullptr);
    const auto tm = *std::localtime(&now);
    char buf[32];
    std::strftime(buf, sizeof(buf), "EXP-%Y%m%d-", &tm);
    const int r = 1000 + (std::rand() % 9000);
    expenseNumber = std::string(buf) + std::to_string(r);
  }

  core::Expense expense;
  expense.setExpenseNumber(expenseNumber);
  expense.setCategory(payload["category"]);
  expense.setAmount(amount);
  expense.setPaymentMethod(payload.count("payment_method") && !payload["payment_method"].empty() ? payload["payment_method"] : "CASH");
  expense.setPayee(payload["payee"]);
  expense.setDescription(payload.count("description") ? payload["description"] : "");
  expense.setReceiptRef(payload.count("receipt_ref") ? payload["receipt_ref"] : "");
  expense.setRecordedBy(ctx.actor.empty() ? "System" : ctx.actor);
  expense.setStatus(payload.count("status") && !payload["status"].empty() ? payload["status"] : "PAID");

  if (payload.count("recorded_at") && !payload["recorded_at"].empty()) {
    try {
      expense.setRecordedAt(static_cast<std::time_t>(std::stoll(payload["recorded_at"])));
    } catch (...) {}
  } else {
    expense.setRecordedAt(std::time(nullptr));
  }

  if (!database_->createExpense(expense, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  return ApiResponse{201, "{\"data\":" + expenseToJson(expense) + "}",
                     "application/json"};
}

ApiResponse ApiRouter::handleListExpenses(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }

  std::string category = "";
  auto itCat = ctx.query.find("category");
  if (itCat != ctx.query.end() && itCat->second != "ALL") {
    category = itCat->second;
  }

  std::time_t from = 0;
  auto itFrom = ctx.query.find("from");
  if (itFrom != ctx.query.end() && !itFrom->second.empty()) {
    try { from = static_cast<std::time_t>(std::stoll(itFrom->second)); } catch (...) {}
  }

  std::time_t to = 0;
  auto itTo = ctx.query.find("to");
  if (itTo != ctx.query.end() && !itTo->second.empty()) {
    try { to = static_cast<std::time_t>(std::stoll(itTo->second)); } catch (...) {}
  }

  int limit = 100;
  auto itLim = ctx.query.find("limit");
  if (itLim != ctx.query.end() && !itLim->second.empty()) {
    try { limit = std::stoi(itLim->second); } catch (...) {}
  }

  int offset = 0;
  auto itOff = ctx.query.find("offset");
  if (itOff != ctx.query.end() && !itOff->second.empty()) {
    try { offset = std::stoi(itOff->second); } catch (...) {}
  }

  auto expenses = database_->listExpenses(category, from, to, limit, offset);
  const int total = database_->getExpensesCount(category, from, to);

  json dataArr = json::array();
  for (const auto &exp : expenses) {
    if (exp) {
      dataArr.push_back(json::parse(expenseToJson(*exp)));
    }
  }

  json responseJson{
      {"data", dataArr},
      {"total", total},
      {"limit", limit},
      {"offset", offset}};

  return ApiResponse{200, responseJson.dump(), "application/json"};
}

ApiResponse ApiRouter::handleDeleteExpense(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  if (ctx.effectiveRole != "ADMIN") {
    return makeError(403, "forbidden", "Admin access required",
                     "Only administrators can cancel expenses.");
  }

  const std::string prefix = "/api/v1/finance/expenses/";
  if (ctx.path.rfind(prefix, 0) != 0) {
    return makeError(400, "validation_error", "Invalid expense URL",
                     "Expected /api/v1/finance/expenses/:id");
  }
  const std::string idStr = ctx.path.substr(prefix.size());
  int expenseId = 0;
  try {
    expenseId = std::stoi(idStr);
  } catch (...) {
    return makeError(400, "validation_error", "Invalid expense id",
                     "Expense id must be an integer.");
  }

  if (!database_->deleteExpense(expenseId, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  return ApiResponse{200, "{\"status\":\"cancelled\",\"id\":" + std::to_string(expenseId) + "}",
                     "application/json"};
}

ApiResponse ApiRouter::handleGetFinancialSummary(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }

  std::time_t from = 0;
  auto itFrom = ctx.query.find("from");
  if (itFrom != ctx.query.end() && !itFrom->second.empty()) {
    try { from = static_cast<std::time_t>(std::stoll(itFrom->second)); } catch (...) {}
  }

  std::time_t to = 0;
  auto itTo = ctx.query.find("to");
  if (itTo != ctx.query.end() && !itTo->second.empty()) {
    try { to = static_cast<std::time_t>(std::stoll(itTo->second)); } catch (...) {}
  }

  const auto summary = database_->getFinancialSummary(from, to);

  json expCatJson = json::object();
  for (const auto &pair : summary.expensesByCategory) {
    expCatJson[pair.first] = pair.second;
  }

  json revStatJson = json::object();
  for (const auto &pair : summary.revenueByStatus) {
    revStatJson[pair.first] = pair.second;
  }

  json summaryJson{
      {"total_revenue", summary.totalRevenue},
      {"total_collected", summary.totalCollected},
      {"accounts_receivable", summary.accountsReceivable},
      {"total_expenses", summary.totalExpenses},
      {"net_profit", summary.netProfit},
      {"expenses_by_category", expCatJson},
      {"revenue_by_status", revStatJson}};

  return ApiResponse{200, "{\"data\":" + summaryJson.dump() + "}",
                     "application/json"};
}

// ---------------------------------------------------------------------------
// Result Lifecycle Transitions (ISO 15189)
//   ENTERED → REVIEWED → VALIDATED → RELEASED
// ---------------------------------------------------------------------------

ApiResponse ApiRouter::handleGetResult(const RouteContext &ctx) const {
  const std::string resultId =
      urlDecode(ctx.path.substr(std::string("/api/v1/results/").size()));
  if (resultId.empty()) {
    return makeError(400, "validation_error", "Missing result_id",
                     "Provide result_id in URL path.");
  }
  auto result = database_->getTestResultByResultId(resultId);
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }
  if (!result) {
    return makeError(404, "not_found", "Result not found",
                     "Verify the result_id.");
  }

  core::AuditEntry entry(core::AuditEntry::ActionType::ACCESS,
                         core::AuditEntry::EntityType::RESULT, resultId,
                         ctx.actor, "API READ /results/" + resultId);
  if (!database_->logAudit(entry)) {
    LOG_ERROR("[Audit] logAudit failed: {}", database_->getLastError());
    return makeError(500, "internal_error", "Audit log failed",
                     "Please contact the system administrator.");
  }

  std::string oidStr;
  auto parentOrder = database_->getOrder(result->getOrderId());
  if (parentOrder) {
    oidStr = parentOrder->getOrderId();
  }
  return ApiResponse{200,
                     "{\"data\":" + resultToJson(*result, oidStr) + "}",
                     "application/json"};
}

ApiResponse ApiRouter::handleCreateResult(
    const RouteContext &ctx,
    std::unordered_map<std::string, std::string> &payload) const {
  if (payload.find("result_id") == payload.end() ||
      payload["result_id"].empty()) {
    return makeError(400, "validation_error", "Missing result_id",
                     "Provide result_id in request body.");
  }
  if (payload.find("order_id") == payload.end() ||
      payload["order_id"].empty()) {
    return makeError(400, "validation_error", "Missing order_id",
                     "Provide order_id in request body.");
  }
  if (payload.find("value") == payload.end() || payload["value"].empty()) {
    return makeError(400, "validation_error", "Missing value",
                     "Provide value in request body.");
  }

  int orderId = 0;
  if (!parseIntValue(payload["order_id"], orderId) || orderId <= 0) {
    auto ord = database_->getOrderByOrderId(payload["order_id"]);
    if (ord) {
      orderId = ord->getId();
    } else {
      return makeError(400, "validation_error", "Invalid order_id",
                       "Provide numeric order_id or valid order code.");
    }
  }
  auto orderRef = database_->getOrder(orderId);
  if (!orderRef) {
    return makeError(422, "unprocessable_entity", "Order not found",
                     "Provide the numeric order id (orders.id, not the "
                     "order_id string).");
  }
  {
    auto orderStatus = orderRef->getStatus();
    if (orderStatus == core::Order::Status::REQUESTED) {
      orderRef->setStatus(core::Order::Status::IN_PROGRESS);
      database_->updateOrder(*orderRef, ctx.actor);
    } else if (orderStatus != core::Order::Status::IN_PROGRESS &&
               orderStatus != core::Order::Status::COMPLETED) {
      return makeError(
          409, "conflict", "Order not active",
          "Results can only be added to REQUESTED, IN_PROGRESS or COMPLETED orders.");
    }
  }

  if (payload.find("test_parameter") == payload.end() ||
      payload["test_parameter"].empty()) {
    payload["test_parameter"] = !orderRef->getTestType().empty() ? orderRef->getTestType() : "General";
  }
  if (payload.find("unit") == payload.end() || payload["unit"].empty()) {
    payload["unit"] = "-";
  }

  std::string validationError;
  if (!validateStringLength(payload["result_id"], 1, 64, validationError)) {
    return makeError(400, "validation_error", "Invalid result_id",
                     validationError);
  }
  if (!validateStringLength(payload["test_parameter"], 1, 255,
                            validationError)) {
    return makeError(400, "validation_error", "Invalid test_parameter",
                     validationError);
  }
  if (!validateStringLength(payload["value"], 1, 255, validationError)) {
    return makeError(400, "validation_error", "Invalid value",
                     validationError);
  }
  if (!validateStringLength(payload["unit"], 1, 255, validationError)) {
    return makeError(400, "validation_error", "Invalid unit",
                     validationError);
  }

  core::TestResult result(payload["result_id"], orderId,
                          payload["test_parameter"]);
  auto testDefIt = payload.find("test_definition_id");
  if (testDefIt != payload.end() && !testDefIt->second.empty()) {
    int testDefId = 0;
    if (parseIntValue(testDefIt->second, testDefId) && testDefId > 0) {
      result.setTestDefinitionId(testDefId);
    }
  }
  result.setValue(payload["value"]);
  result.setUnit(payload["unit"]);
  auto refRangeIt = payload.find("reference_range");
  if (refRangeIt != payload.end()) {
    if (!refRangeIt->second.empty() &&
        !validateStringLength(refRangeIt->second, 1, 255, validationError)) {
      return makeError(400, "validation_error", "Invalid reference_range",
                       validationError);
    }
    result.setReferenceRange(refRangeIt->second);
  }
  auto refLowIt = payload.find("reference_low");
  auto refHighIt = payload.find("reference_high");
  double refLow = 0.0;
  double refHigh = 0.0;
  bool hasRefLow = false;
  bool hasRefHigh = false;

  if (refLowIt != payload.end() && !refLowIt->second.empty()) {
    if (!parseDoubleValue(refLowIt->second, refLow)) {
      return makeError(400, "validation_error", "Invalid reference_low",
                       "Provide numeric reference_low.");
    }
    hasRefLow = true;
    result.setReferenceLow(refLow);
  }
  if (refHighIt != payload.end() && !refHighIt->second.empty()) {
    if (!parseDoubleValue(refHighIt->second, refHigh)) {
      return makeError(400, "validation_error", "Invalid reference_high",
                       "Provide numeric reference_high.");
    }
    hasRefHigh = true;
    result.setReferenceHigh(refHigh);
  }
  if (hasRefLow && hasRefHigh && refHigh <= refLow) {
    return makeError(400, "validation_error", "Invalid reference range",
                     "reference_high must be greater than reference_low.");
  }
  auto statusIt = payload.find("status");
  if (statusIt != payload.end() && !statusIt->second.empty()) {
    try {
      result.setStatus(core::TestResult::stringToStatus(statusIt->second));
    } catch (const std::exception &e) {
      return makeError(400, "validation_error", "Invalid status", e.what());
    }
  } else {
    result.setStatus(core::TestResult::Status::ENTERED);
  }
  auto measuredIt = payload.find("measured_date");
  if (measuredIt != payload.end() && !measuredIt->second.empty()) {
    std::time_t ts{};
    if (!parseTimeValue(measuredIt->second, ts)) {
      return makeError(400, "validation_error", "Invalid measured_date",
                       "Provide Unix timestamp for measured_date.");
    }
    result.setMeasuredDate(ts);
  } else {
    result.setMeasuredDate(std::time(nullptr));
  }
  auto measuredByIt = payload.find("measured_by");
  if (measuredByIt != payload.end()) {
    if (!measuredByIt->second.empty() &&
        !validateStringLength(measuredByIt->second, 1, 255, validationError)) {
      return makeError(400, "validation_error", "Invalid measured_by",
                       validationError);
    }
    result.setMeasuredBy(measuredByIt->second);
  }
  auto commentIt = payload.find("comment");
  if (commentIt != payload.end()) {
    if (!commentIt->second.empty() &&
        !validateStringLength(commentIt->second, 1, 5000, validationError)) {
      return makeError(400, "validation_error", "Invalid comment",
                       validationError);
    }
    result.setComment(commentIt->second);
  }
  auto flagIt = payload.find("flag");
  if (flagIt != payload.end() && !flagIt->second.empty()) {
    try {
      result.setFlag(core::TestResult::stringToFlag(flagIt->second));
    } catch (const std::exception &e) {
      return makeError(400, "validation_error", "Invalid flag", e.what());
    }
  } else {
    result.setFlag(result.evaluateFlag());
  }

  if (!database_->createTestResult(result, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  auto created = database_->getTestResultByResultId(result.getResultId());
  database_->clearError();
  const core::TestResult &responseResult = created ? *created : result;
  std::string oidStr;
  auto parentOrder = database_->getOrder(responseResult.getOrderId());
  if (parentOrder) {
    oidStr = parentOrder->getOrderId();
  }
  return ApiResponse{
      201, "{\"data\":" + resultToJson(responseResult, oidStr) + "}",
      "application/json"};
}

ApiResponse ApiRouter::handleUpdateResult(
    const RouteContext &ctx,
    const std::unordered_map<std::string, std::string> &payload) const {
  const std::string resultId =
      urlDecode(ctx.path.substr(std::string("/api/v1/results/").size()));
  if (resultId.empty()) {
    return makeError(400, "validation_error", "Missing result_id",
                     "Provide result_id in URL path.");
  }
  if (resultId.size() > 64) {
    return makeError(400, "validation_error", "Invalid result_id",
                     "result_id must not exceed 64 characters.");
  }
  auto existing = database_->getTestResultByResultId(resultId);
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }
  if (!existing) {
    return makeError(404, "not_found", "Result not found",
                     "Verify the result_id.");
  }

  {
    const auto s = existing->getStatus();
    if (s == core::TestResult::Status::TECHNICALLY_VALIDATED ||
        s == core::TestResult::Status::FINAL ||
        s == core::TestResult::Status::CANCELLED) {
      return makeError(
          409, "conflict", "Result is immutable",
          "VALIDATED/FINAL results cannot be edited (ISO 15189).");
    }
  }

  auto idIt = payload.find("result_id");
  if (idIt != payload.end() && idIt->second != resultId) {
    return makeError(409, "conflict", "result_id mismatch",
                     "result_id in body must match URL.");
  }

  std::string testParam = existing->getTestParameter();
  auto paramIt = payload.find("test_parameter");
  if (paramIt != payload.end() && !paramIt->second.empty()) {
    testParam = paramIt->second;
  } else {
    auto pIt = payload.find("parameter");
    if (pIt != payload.end() && !pIt->second.empty()) {
      testParam = pIt->second;
    }
  }

  std::string val = existing->getValue();
  auto valueIt = payload.find("value");
  if (valueIt != payload.end() && !valueIt->second.empty()) {
    val = valueIt->second;
  }

  std::string unitStr = existing->getUnit();
  auto unitIt = payload.find("unit");
  if (unitIt != payload.end() && !unitIt->second.empty()) {
    unitStr = unitIt->second;
  }

  std::string validationError;
  if (!testParam.empty() && !validateStringLength(testParam, 1, 255, validationError)) {
    return makeError(400, "validation_error", "Invalid test_parameter",
                     validationError);
  }
  if (!val.empty() && !validateStringLength(val, 1, 255, validationError)) {
    return makeError(400, "validation_error", "Invalid value",
                     validationError);
  }
  if (!unitStr.empty() && !validateStringLength(unitStr, 1, 255, validationError)) {
    return makeError(400, "validation_error", "Invalid unit",
                     validationError);
  }

  core::TestResult updated = *existing;
  updated.setResultId(resultId);
  updated.setTestParameter(testParam);
  updated.setValue(val);
  updated.setUnit(unitStr);

  auto orderIt = payload.find("order_id");
  if (orderIt != payload.end() && !orderIt->second.empty()) {
    int orderId = 0;
    if (!parseIntValue(orderIt->second, orderId) || orderId <= 0) {
      auto ord = database_->getOrderByOrderId(orderIt->second);
      if (ord) {
        orderId = ord->getId();
      } else {
        return makeError(400, "validation_error", "Invalid order_id",
                         "Provide numeric order_id or valid order code.");
      }
    }
    if (!database_->getOrder(orderId)) {
      return makeError(422, "validation_error", "Unknown order_id",
                       "The provided order_id does not exist.");
    }
    updated.setOrderId(orderId);
  }
  auto refRangeIt = payload.find("reference_range");
  if (refRangeIt != payload.end()) {
    if (!refRangeIt->second.empty() &&
        !validateStringLength(refRangeIt->second, 1, 255, validationError)) {
      return makeError(400, "validation_error", "Invalid reference_range",
                       validationError);
    }
    updated.setReferenceRange(refRangeIt->second);
  }
  auto refLowIt = payload.find("reference_low");
  auto refHighIt = payload.find("reference_high");
  bool updatedRefLow = false;
  bool updatedRefHigh = false;

  if (refLowIt != payload.end() && !refLowIt->second.empty()) {
    double refLow = 0.0;
    if (!parseDoubleValue(refLowIt->second, refLow)) {
      return makeError(400, "validation_error", "Invalid reference_low",
                       "Provide numeric reference_low.");
    }
    updated.setReferenceLow(refLow);
    updatedRefLow = true;
  }
  if (refHighIt != payload.end() && !refHighIt->second.empty()) {
    double refHigh = 0.0;
    if (!parseDoubleValue(refHighIt->second, refHigh)) {
      return makeError(400, "validation_error", "Invalid reference_high",
                       "Provide numeric reference_high.");
    }
    updated.setReferenceHigh(refHigh);
    updatedRefHigh = true;
  }
  if (updatedRefLow || updatedRefHigh) {
    double finalRefLow = updated.getReferenceLow();
    double finalRefHigh = updated.getReferenceHigh();
    if (finalRefLow != 0.0 && finalRefHigh != 0.0 &&
        finalRefHigh <= finalRefLow) {
      return makeError(
          400, "validation_error", "Invalid reference range",
          "reference_high must be greater than reference_low.");
    }
  }

  auto statusIt = payload.find("status");
  if (statusIt != payload.end() && !statusIt->second.empty()) {
    try {
      const auto newStatus =
          core::TestResult::stringToStatus(statusIt->second);
      const std::string ns = core::TestResult::statusToString(newStatus);
      if ((statusIt->second == "VALIDATED" || statusIt->second == "TECHNICALLY_VALIDATED" || ns == "VALIDATED" || ns == "TECHNICALLY_VALIDATED") && ctx.effectiveRole != "ADMIN") {
        return makeError(
            403, "forbidden", "Insufficient permissions",
            "Only ADMIN role may validate (release) test results.");
      }
      updated.setStatus(newStatus);
    } catch (const std::exception &e) {
      return makeError(400, "validation_error", "Invalid status", e.what());
    }
  }

  auto measuredIt = payload.find("measured_date");
  if (measuredIt != payload.end() && !measuredIt->second.empty()) {
    std::time_t ts{};
    if (!parseTimeValue(measuredIt->second, ts)) {
      return makeError(400, "validation_error", "Invalid measured_date",
                       "Provide Unix timestamp for measured_date.");
    }
    updated.setMeasuredDate(ts);
  }
  auto measuredByIt = payload.find("measured_by");
  if (measuredByIt != payload.end()) {
    if (!measuredByIt->second.empty() &&
        !validateStringLength(measuredByIt->second, 1, 255, validationError)) {
      return makeError(400, "validation_error", "Invalid measured_by",
                       validationError);
    }
    updated.setMeasuredBy(measuredByIt->second);
  }
  auto commentIt = payload.find("comment");
  if (commentIt != payload.end()) {
    if (!commentIt->second.empty() &&
        !validateStringLength(commentIt->second, 1, 5000, validationError)) {
      return makeError(400, "validation_error", "Invalid comment",
                       validationError);
    }
    updated.setComment(commentIt->second);
  }
  auto flagIt = payload.find("flag");
  if (flagIt != payload.end() && !flagIt->second.empty()) {
    try {
      updated.setFlag(core::TestResult::stringToFlag(flagIt->second));
    } catch (const std::exception &e) {
      return makeError(400, "validation_error", "Invalid flag", e.what());
    }
  } else {
    updated.setFlag(updated.evaluateFlag());
  }

  if (!database_->updateTestResult(updated, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }
  auto refreshedResult =
      database_->getTestResultByResultId(updated.getResultId());
  const core::TestResult &rspResult =
      refreshedResult ? *refreshedResult : updated;
  std::string oidStr;
  auto parentOrder = database_->getOrder(rspResult.getOrderId());
  if (parentOrder) {
    oidStr = parentOrder->getOrderId();
  }
  return ApiResponse{200,
                     "{\"data\":" + resultToJson(rspResult, oidStr) + "}",
                     "application/json"};
}

ApiResponse ApiRouter::handleDeleteResult(const RouteContext &ctx) const {
  const std::string resultId =
      urlDecode(ctx.path.substr(std::string("/api/v1/results/").size()));
  if (resultId.empty()) {
    return makeError(400, "validation_error", "Missing result_id",
                     "Provide result_id in URL path.");
  }
  if (resultId.size() > 64) {
    return makeError(400, "validation_error", "Invalid result_id",
                     "result_id must not exceed 64 characters.");
  }
  auto existing = database_->getTestResultByResultId(resultId);
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }
  if (!existing) {
    return makeError(404, "not_found", "Result not found",
                     "Verify the result_id.");
  }

  {
    const auto s = existing->getStatus();
    if (s == core::TestResult::Status::CANCELLED) {
      return ApiResponse{204, "", "application/json"};
    }
    if (s == core::TestResult::Status::TECHNICALLY_VALIDATED ||
        s == core::TestResult::Status::FINAL) {
      return makeError(409, "conflict", "Result cannot be deleted",
                       "VALIDATED/FINAL results are immutable (ISO 15189).");
    }
  }

  if (!database_->deleteTestResult(existing->getId(), ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  return ApiResponse{204, "", "application/json"};
}


ApiResponse ApiRouter::handleGetPatientHistory(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }
  
  std::string patientId;
  size_t startPos = 17; // "/api/v1/patients/"
  size_t endPos = ctx.path.find("/history");
  if (endPos != std::string::npos && endPos > startPos) {
    patientId = ctx.path.substr(startPos, endPos - startPos);
  }
  
  while (!patientId.empty() && patientId.back() == '/') {
    patientId.pop_back();
  }

  if (patientId.empty()) {
    return makeError(400, "bad_request", "Missing ID", "Patient ID is required.");
  }

  std::string dateFrom = "";
  std::string dateTo = "";
  int departmentId = 0;
  int testDefinitionId = 0;
  
  if (ctx.query.count("date_from")) dateFrom = ctx.query.at("date_from");
  if (ctx.query.count("date_to")) dateTo = ctx.query.at("date_to");
  try {
    if (ctx.query.count("department_id")) departmentId = std::stoi(ctx.query.at("department_id"));
    if (ctx.query.count("test_definition_id")) testDefinitionId = std::stoi(ctx.query.at("test_definition_id"));
  } catch (...) {
    // Keep 0 default on invalid integer
  }

  auto history = database_->getPatientHistory(patientId, dateFrom, dateTo, departmentId, testDefinitionId);
  
  json data = json::array();
  for (const auto &r : history) {
    data.push_back(json::parse(resultToJson(r)));
  }

  json response = {{"data", data}};
  return ApiResponse{200, response.dump(), "application/json"};
}

ApiResponse ApiRouter::handleGetReportVersions(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }
  
  std::string entityId;
  size_t startPos = 16; // "/api/v1/reports/"
  size_t endPos = ctx.path.find("/versions");
  if (endPos != std::string::npos && endPos > startPos) {
    entityId = ctx.path.substr(startPos, endPos - startPos);
  }
  
  if (entityId.empty()) {
    return makeError(400, "bad_request", "Missing ID", "Entity ID is required.");
  }

  auto versions = database_->getReportVersions(entityId);
  
  json data = json::array();
  for (const auto &r : versions) {
    json item = {
      {"id", r.getId()},
      {"type", r.getTypeString()},
      {"entity_id", r.getEntityId()},
      {"template_id", r.getTemplateId()},
      {"status", r.getStatusString()},
      {"generated_by", r.getGeneratedBy()},
      {"generated_date", r.getGeneratedDate()},
      {"file_url", r.getFileUrl()},
      {"version", r.getVersion()},
      {"report_data", r.getReportData()}
    };
    data.push_back(item);
  }

  json response = {{"data", data}};
  return ApiResponse{200, response.dump(), "application/json"};
}

ApiResponse ApiRouter::handleLogPrintAudit(const RouteContext &ctx, std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }
  
  auto actionIt = payload.find("action");
  auto entityTypeIt = payload.find("entity_type");
  auto entityIdIt = payload.find("entity_id");
  auto detailsIt = payload.find("details");
  
  if (actionIt == payload.end() || entityTypeIt == payload.end() || entityIdIt == payload.end()) {
    return makeError(400, "bad_request", "Missing fields", "action, entity_type, and entity_id are required.");
  }
  
  std::string details = detailsIt != payload.end() ? detailsIt->second : "";
  
  core::AuditEntry entry;
  entry.setUser(ctx.actor);
  try {
    entry.setAction(core::AuditEntry::stringToAction(actionIt->second));
  } catch (const std::exception&) {
    entry.setAction(core::AuditEntry::ActionType::EXPORT);
  }
  try {
    entry.setEntity(core::AuditEntry::stringToEntity(entityTypeIt->second));
  } catch (const std::exception&) {
    entry.setEntity(core::AuditEntry::EntityType::REPORT);
  }
  entry.setEntityId(entityIdIt->second);
  entry.setDetails(details);
  database_->logAudit(entry);
  
  json response = {{"data", {{"status", "logged"}}}};
  return ApiResponse{200, response.dump(), "application/json"};
}

} // namespace api
} // namespace opensylab



namespace opensylab {
namespace api {

// Helper to transition result status
ApiResponse handleResultTransition(const std::string &actor, const std::string &path, core::TestResult::Status newStatus, const std::string& actionStr, std::shared_ptr<db::IDatabase> database) {
  if (actor.empty()) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }
  
  // path is /api/v1/results/:id/action
  size_t start = 16; // length of "/api/v1/results/"
  size_t end = path.find('/', start);
  std::string idStr = (end != std::string::npos) ? path.substr(start, end - start) : path.substr(start);
  if (idStr.empty()) {
    return makeError(400, "invalid_id", "Invalid ID", "ID missing or invalid.");
  }

  std::unique_ptr<core::TestResult> result = nullptr;
  result = database->getTestResultByResultId(idStr);
  if (!result) {
    try {
      int numericId = std::stoi(idStr);
      if (numericId > 0) {
        result = database->getTestResult(numericId);
      }
    } catch (...) {}
  }
  if (!result) {
    return makeError(404, "not_found", "Result not found", "The specified result ID does not exist.");
  }
  
  result->setStatus(newStatus);
  const auto now = std::chrono::system_clock::now();
  const auto epoch = std::chrono::duration_cast<std::chrono::seconds>(now.time_since_epoch()).count();
  if (newStatus == core::TestResult::Status::CLINICALLY_REVIEWED) {
    result->setReviewedBy(actor);
    result->setReviewedDate(epoch);
  } else if (newStatus == core::TestResult::Status::TECHNICALLY_VALIDATED) {
    result->setValidatedBy(actor);
    result->setValidatedDate(epoch);
  } else if (newStatus == core::TestResult::Status::FINAL) {
    result->setReleasedBy(actor);
    result->setReleasedDate(epoch);
  }
  
  if (!database->updateTestResult(*result, actor)) {
    return makeDbErrorResponse(database->getLastError());
  }

  // Also log the action explicitly
  core::AuditEntry entry(core::AuditEntry::ActionType::UPDATE,
                         core::AuditEntry::EntityType::RESULT,
                         result->getResultId(), actor,
                         "Result status transitioned to " + actionStr);
  database->logAudit(entry);

  std::string oidStr;
  auto parentOrder = database->getOrder(result->getOrderId());
  if (parentOrder) {
    oidStr = parentOrder->getOrderId();
  }

  json respJson = {
    {"status", "success"},
    {"message", "Result status transitioned to " + actionStr},
    {"data", json::parse(ApiRouter::resultToJson(*result, oidStr))}
  };

  return ApiResponse{200, respJson.dump(), "application/json"};
}

ApiResponse ApiRouter::handleSubmitResult(const RouteContext &ctx) const {
  return handleResultTransition(ctx.actor, ctx.path, core::TestResult::Status::ENTERED, "submit", database_);
}

ApiResponse ApiRouter::handleTechnicallyValidateResult(const RouteContext &ctx) const {
  return handleResultTransition(ctx.actor, ctx.path, core::TestResult::Status::TECHNICALLY_VALIDATED, "technically-validate", database_);
}

ApiResponse ApiRouter::handleClinicallyReviewResult(const RouteContext &ctx) const {
  return handleResultTransition(ctx.actor, ctx.path, core::TestResult::Status::CLINICALLY_REVIEWED, "clinically-review", database_);
}

ApiResponse ApiRouter::handleFinalizeResult(const RouteContext &ctx) const {
  return handleResultTransition(ctx.actor, ctx.path, core::TestResult::Status::FINAL, "finalize", database_);
}

ApiResponse ApiRouter::handleAmendResult(const RouteContext &ctx, const std::unordered_map<std::string, std::string> &payload) const {
  return handleResultTransition(ctx.actor, ctx.path, core::TestResult::Status::AMENDED, "amend", database_);
}

ApiResponse ApiRouter::handleCancelResult(const RouteContext &ctx) const {
  return handleResultTransition(ctx.actor, ctx.path, core::TestResult::Status::CANCELLED, "cancel", database_);
}

ApiResponse ApiRouter::handleCreateCriticalNotification(const RouteContext &ctx, const std::unordered_map<std::string, std::string> &payload) const {
  if (ctx.actor.empty()) return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  return ApiResponse{201, "{\"status\":\"created\"}", "application/json"};
}

ApiResponse ApiRouter::handleAcknowledgeCriticalNotification(const RouteContext &ctx, const std::unordered_map<std::string, std::string> &payload) const {
  if (ctx.actor.empty()) return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  return ApiResponse{200, "{\"status\":\"acknowledged\"}", "application/json"};
}

// ---------------------------------------------------------------------------
// resultToJson – static helper (declared in header, called by handleListResults
// and handleGetPatientHistory)
// ---------------------------------------------------------------------------
std::string ApiRouter::resultToJson(const core::TestResult &result,
                                    const std::string &orderIdStr) {
  json j = {{"id", result.getId()},
            {"result_id", result.getResultId()},
            {"order_id", result.getOrderId()},
            {"test_definition_id", result.getTestDefinitionId()},
            {"value", result.getValue()},
            {"unit", result.getUnit()},
            {"reference_range", result.getReferenceRange()},
            {"reference_low", result.getReferenceLow()},
            {"reference_high", result.getReferenceHigh()},
            {"status", result.getStatusString()},
            {"flag", result.getFlagString()},
            {"measured_date", static_cast<long long>(result.getMeasuredDate())},
            {"measured_by", result.getMeasuredBy()},
            {"reviewed_date", static_cast<long long>(result.getReviewedDate())},
            {"reviewed_by", result.getReviewedBy()},
            {"validated_date", static_cast<long long>(result.getValidatedDate())},
            {"validated_by", result.getValidatedBy()},
            {"released_date", static_cast<long long>(result.getReleasedDate())},
            {"released_by", result.getReleasedBy()},
            {"comment", result.getComment()},
            {"test_parameter", result.getTestParameter()},
            {"reference_interval_id", result.getReferenceIntervalId()},
            {"reference_interval_version", result.getReferenceIntervalVersion()},
            {"resolved_reference_label", result.getResolvedReferenceLabel()},
            {"resolved_at", static_cast<long long>(result.getResolvedAt())},
            {"resolved_reference_min", result.getResolvedReferenceMin()},
            {"resolved_reference_max", result.getResolvedReferenceMax()},
            {"resolved_reference_text", result.getResolvedReferenceText()},
            {"resolved_reference_unit", result.getResolvedReferenceUnit()},
            {"resolved_reference_type", result.getResolvedReferenceType()}};
  if (!orderIdStr.empty()) {
    j["order_id_str"] = orderIdStr;
  }
  return j.dump();
}

// ---------------------------------------------------------------------------
// Reports CRUD
// ---------------------------------------------------------------------------

static json reportToJsonObj(const core::Report &r) {
  return json{{"id", r.getId()},
              {"type", r.getTypeString()},
              {"entity_id", r.getEntityId()},
              {"template_id", r.getTemplateId()},
              {"status", r.getStatusString()},
              {"generated_by", r.getGeneratedBy()},
              {"generated_date", static_cast<long long>(r.getGeneratedDate())},
              {"file_url", r.getFileUrl()},
              {"version", r.getVersion()},
              {"report_data", r.getReportData()}};
}

ApiResponse ApiRouter::handleListReports(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }

  std::optional<int> limit, offset;
  auto limIt = ctx.query.find("limit");
  if (limIt != ctx.query.end()) { try { limit = std::stoi(limIt->second); } catch (...) {} }
  auto offIt = ctx.query.find("offset");
  if (offIt != ctx.query.end()) { try { offset = std::stoi(offIt->second); } catch (...) {} }

  auto reports = database_->listReports(limit, offset);
  int total = database_->getReportsCount();

  json arr = json::array();
  for (const auto &r : reports) {
    arr.push_back(reportToJsonObj(*r));
  }

  return ApiResponse{200, json{{"data", arr}, {"total", total}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleGetReport(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }

  int id = -1;
  try {
    // path: /api/v1/reports/:id
    id = std::stoi(ctx.path.substr(16)); // len("/api/v1/reports/") == 16
  } catch (...) {}
  if (id <= 0) {
    return makeError(400, "invalid_id", "Invalid ID", "Report ID missing or invalid.");
  }

  auto report = database_->getReport(id);
  if (!report) {
    return makeError(404, "not_found", "Report not found", "The specified report ID does not exist.");
  }

  return ApiResponse{200, json{{"data", reportToJsonObj(*report)}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleListReportsByEntity(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }

  // path: /api/v1/entities/:entityId/reports  or  with ?type=...
  // Extract entityId from between "/api/v1/entities/" and "/reports"
  std::string entityId;
  size_t startPos = 17; // len("/api/v1/entities/") == 17
  size_t endPos = ctx.path.find("/reports");
  if (endPos != std::string::npos && endPos > startPos) {
    entityId = ctx.path.substr(startPos, endPos - startPos);
  }
  if (entityId.empty()) {
    return makeError(400, "bad_request", "Missing entity ID", "Entity ID is required.");
  }

  auto typeIt = ctx.query.find("type");
  core::Report::ReportType type = core::Report::ReportType::UNKNOWN;
  if (typeIt != ctx.query.end()) {
    type = core::Report::stringToType(typeIt->second);
  }

  auto reports = database_->getReportsByEntity(type, entityId);

  json arr = json::array();
  for (const auto &r : reports) {
    arr.push_back(reportToJsonObj(*r));
  }

  return ApiResponse{200, json{{"data", arr}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleCreateReport(
    const RouteContext &ctx,
    std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }

  core::Report report;
  auto typeIt = payload.find("type");
  if (typeIt != payload.end()) {
    report.setType(core::Report::stringToType(typeIt->second));
  }
  report.setEntityId(payload["entity_id"]);
  report.setTemplateId(payload["template_id"]);
  auto statusIt = payload.find("status");
  if (statusIt != payload.end()) {
    report.setStatus(core::Report::stringToStatus(statusIt->second));
  }
  report.setGeneratedBy(ctx.actor);
  report.setGeneratedDate(std::time(nullptr));
  auto fileUrlIt = payload.find("file_url");
  if (fileUrlIt != payload.end()) {
    report.setFileUrl(fileUrlIt->second);
  }
  auto reportDataIt = payload.find("report_data");
  if (reportDataIt != payload.end()) {
    report.setReportData(reportDataIt->second);
  }

  if (!database_->createReport(report, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  core::AuditEntry entry(core::AuditEntry::ActionType::CREATE,
                         core::AuditEntry::EntityType::REPORT,
                         report.getEntityId(), ctx.actor,
                         "Created report");
  database_->logAudit(entry);

  return ApiResponse{201, json{{"data", {{"status", "created"}}}}.dump(), "application/json"};
}

// ---------------------------------------------------------------------------
// Inventory CRUD
// ---------------------------------------------------------------------------

static json inventoryToJsonObj(const core::InventoryItem &item) {
  return json{{"id", item.getId()},
              {"name", item.getName()},
              {"batch_number", item.getBatchNumber()},
              {"quantity", item.getQuantity()},
              {"reorder_level", item.getReorderLevel()},
              {"unit", item.getUnit()},
              {"expiration_date", static_cast<long long>(item.getExpirationDate())},
              {"location", item.getLocation()},
              {"status", item.getStatusString()}};
}

ApiResponse ApiRouter::handleListInventory(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }

  auto items = database_->listInventoryItems();
  json arr = json::array();
  for (const auto &item : items) {
    arr.push_back(inventoryToJsonObj(*item));
  }

  return ApiResponse{200, json{{"data", arr}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleCreateInventory(
    const RouteContext &ctx,
    std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }

  core::InventoryItem item;
  item.setName(payload["name"]);
  item.setBatchNumber(payload["batch_number"]);
  auto qtyIt = payload.find("quantity");
  if (qtyIt != payload.end()) {
    try { item.setQuantity(std::stoi(qtyIt->second)); } catch (...) {}
  }
  auto reorderIt = payload.find("reorder_level");
  if (reorderIt != payload.end()) {
    try { item.setReorderLevel(std::stoi(reorderIt->second)); } catch (...) {}
  }
  item.setUnit(payload["unit"]);
  auto expIt = payload.find("expiration_date");
  if (expIt != payload.end()) {
    try { item.setExpirationDate(static_cast<std::time_t>(std::stoll(expIt->second))); } catch (...) {}
  }
  item.setLocation(payload["location"]);

  if (!database_->createInventoryItem(item, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  core::AuditEntry entry(core::AuditEntry::ActionType::CREATE,
                         core::AuditEntry::EntityType::INVENTORY,
                         item.getName(), ctx.actor,
                         "Created inventory item");
  database_->logAudit(entry);

  return ApiResponse{201, json{{"data", {{"status", "created"}}}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleUpdateInventory(
    const RouteContext &ctx,
    std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }

  int id = -1;
  try {
    // path: /api/v1/inventory/:id
    id = std::stoi(ctx.path.substr(19)); // len("/api/v1/inventory/") == 19
  } catch (...) {}
  if (id <= 0) {
    return makeError(400, "invalid_id", "Invalid ID", "Inventory ID missing or invalid.");
  }

  auto existing = database_->getInventoryItem(id);
  if (!existing) {
    return makeError(404, "not_found", "Item not found", "The specified inventory item does not exist.");
  }

  auto nameIt = payload.find("name");
  if (nameIt != payload.end()) existing->setName(nameIt->second);
  auto batchIt = payload.find("batch_number");
  if (batchIt != payload.end()) existing->setBatchNumber(batchIt->second);
  auto qtyIt = payload.find("quantity");
  if (qtyIt != payload.end()) { try { existing->setQuantity(std::stoi(qtyIt->second)); } catch (...) {} }
  auto reorderIt = payload.find("reorder_level");
  if (reorderIt != payload.end()) { try { existing->setReorderLevel(std::stoi(reorderIt->second)); } catch (...) {} }
  auto unitIt = payload.find("unit");
  if (unitIt != payload.end()) existing->setUnit(unitIt->second);
  auto expIt = payload.find("expiration_date");
  if (expIt != payload.end()) { try { existing->setExpirationDate(static_cast<std::time_t>(std::stoll(expIt->second))); } catch (...) {} }
  auto locIt = payload.find("location");
  if (locIt != payload.end()) existing->setLocation(locIt->second);
  auto statusIt = payload.find("status");
  if (statusIt != payload.end()) existing->setStatus(core::InventoryItem::stringToStatus(statusIt->second));

  if (!database_->updateInventoryItem(*existing, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  core::AuditEntry entry(core::AuditEntry::ActionType::UPDATE,
                         core::AuditEntry::EntityType::INVENTORY,
                         std::to_string(id), ctx.actor,
                         "Updated inventory item");
  database_->logAudit(entry);

  return ApiResponse{200, json{{"data", inventoryToJsonObj(*existing)}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleDeleteInventory(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }

  int id = -1;
  try {
    id = std::stoi(ctx.path.substr(19)); // len("/api/v1/inventory/") == 19
  } catch (...) {}
  if (id <= 0) {
    return makeError(400, "invalid_id", "Invalid ID", "Inventory ID missing or invalid.");
  }

  if (!database_->deleteInventoryItem(id, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  core::AuditEntry entry(core::AuditEntry::ActionType::DELETE,
                         core::AuditEntry::EntityType::INVENTORY,
                         std::to_string(id), ctx.actor,
                         "Deleted inventory item");
  database_->logAudit(entry);

  return ApiResponse{200, "{\"status\":\"deleted\"}", "application/json"};
}

// ---------------------------------------------------------------------------
// System Backup & Restore
// ---------------------------------------------------------------------------

ApiResponse ApiRouter::handleGetDataDirInfo(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }

  // Resolve current active database path
  std::string activeDbPath = database_->getDbPath();
  if (activeDbPath.empty()) {
    activeDbPath = "opensylab.db";
  }

  // Detect data directory from config / registry / env
  const char* envDataDir = std::getenv("ISISLAB_DATA_DIR");
  auto resolvedOpt = utils::DataDirectoryManager::resolveDataDir(
      "", envDataDir ? envDataDir : "", "");

  std::string dataDirRoot;
  if (resolvedOpt.has_value()) {
    dataDirRoot = *resolvedOpt;
  } else {
    try {
      std::filesystem::path p(activeDbPath);
      if (p.has_parent_path() && p.parent_path().filename() == "database") {
        dataDirRoot = p.parent_path().parent_path().string();
      }
    } catch (...) {}
  }

  auto paths = utils::DataDirectoryManager::buildPaths(dataDirRoot.empty() ? "." : dataDirRoot);
  auto manifest = utils::DataDirectoryManager::readManifest(paths.rootPath);
  uint64_t freeMB = utils::DataDirectoryManager::getFreeDiskSpaceMB(paths.rootPath.empty() ? "." : paths.rootPath);

  json j;
  j["data"]["root_path"] = paths.rootPath;
  j["data"]["database_path"] = activeDbPath;
  j["data"]["files_path"] = paths.filesPath;
  j["data"]["config_path"] = paths.configPath;
  j["data"]["audit_path"] = paths.auditPath;
  j["data"]["backup_path"] = paths.backupPath.empty() ? (paths.rootPath + "/backups") : paths.backupPath;
  j["data"]["free_disk_space_mb"] = freeMB;
  j["data"]["has_manifest"] = manifest.has_value();
  j["data"]["lab_name"] = manifest ? manifest->labName : "ISIS Lab";
  j["data"]["lab_id"] = manifest ? manifest->labId : "";
  j["data"]["schema_version"] = manifest ? manifest->schemaVersion : 29;
  j["data"]["app_version"] = manifest ? manifest->appVersionLast : "1.1.0";

  return ApiResponse{200, j.dump(), "application/json"};
}

ApiResponse ApiRouter::handleCheckIntegrity(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }
  if (ctx.effectiveRole != "ADMIN") {
    return makeError(403, "forbidden", "Insufficient permissions", "Admin role required.");
  }

  std::string activeDbPath = database_->getDbPath();
  if (activeDbPath.empty()) {
    activeDbPath = "opensylab.db";
  }

  std::string err;
  bool ok = utils::DataDirectoryManager::checkDatabaseIntegrity(activeDbPath, err);

  json j;
  j["data"]["healthy"] = ok;
  j["data"]["database_path"] = activeDbPath;
  j["data"]["message"] = ok ? "PRAGMA integrity_check: ok. Database has zero corruption." : err;

  return ApiResponse{200, j.dump(), "application/json"};
}

ApiResponse ApiRouter::handleSystemBackup(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }
  if (ctx.effectiveRole != "ADMIN") {
    return makeError(403, "forbidden", "Insufficient permissions", "Admin role required.");
  }

  std::string activeDbPath = database_->getDbPath();
  if (activeDbPath.empty()) {
    activeDbPath = "opensylab.db";
  }

  // Determine target backup dir from body or defaults
  std::string targetDir;
  std::string reason = "manual";
  try {
    if (!ctx.request.body.empty()) {
      auto body = json::parse(ctx.request.body);
      if (body.contains("target_dir") && body["target_dir"].is_string()) {
        targetDir = body["target_dir"].get<std::string>();
      }
      if (body.contains("reason") && body["reason"].is_string()) {
        reason = body["reason"].get<std::string>();
      }
    }
  } catch (...) {}

  if (targetDir.empty()) {
    const char* envDataDir = std::getenv("ISISLAB_DATA_DIR");
    auto resolvedOpt = utils::DataDirectoryManager::resolveDataDir("", envDataDir ? envDataDir : "", "");
    std::string root = resolvedOpt.has_value() ? *resolvedOpt : ".";
    targetDir = root + "/backups";
  }

  std::string labName = "ISIS Lab";
  auto manifest = utils::DataDirectoryManager::readManifest(targetDir + "/..");
  if (manifest && !manifest->labName.empty()) {
    labName = manifest->labName;
  }

  utils::BackupMetadata meta;
  std::string err;
  bool ok = utils::BackupManager::createBackup(
      activeDbPath, targetDir, reason, labName, 29, meta, err);

  if (!ok) {
    return makeError(500, "backup_failed", "Failed to create backup", err);
  }

  core::AuditEntry entry(core::AuditEntry::ActionType::ACCESS,
                         core::AuditEntry::EntityType::SYSTEM,
                         "backup", ctx.actor,
                         "Offline backup created: " + meta.filename + " (SHA256: " + meta.checksumSha256 + ")");
  database_->logAudit(entry);

  json j;
  j["data"]["status"] = "backup_created";
  j["data"]["path"] = meta.fullPath;
  j["data"]["backup"]["id"] = meta.id;
  j["data"]["backup"]["filename"] = meta.filename;
  j["data"]["backup"]["full_path"] = meta.fullPath;
  j["data"]["backup"]["timestamp"] = meta.timestamp;
  j["data"]["backup"]["size_bytes"] = meta.sizeBytes;
  j["data"]["backup"]["checksum_sha256"] = meta.checksumSha256;
  j["data"]["backup"]["verified"] = meta.verified;
  j["data"]["backup"]["reason"] = meta.reason;

  return ApiResponse{200, j.dump(), "application/json"};
}

ApiResponse ApiRouter::handleListBackups(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }
  if (ctx.effectiveRole != "ADMIN") {
    return makeError(403, "forbidden", "Insufficient permissions", "Admin role required.");
  }

  std::string backupDir;
  auto it = ctx.query.find("path");
  if (it != ctx.query.end() && !it->second.empty()) {
    backupDir = it->second;
  } else {
    const char* envDataDir = std::getenv("ISISLAB_DATA_DIR");
    auto resolvedOpt = utils::DataDirectoryManager::resolveDataDir("", envDataDir ? envDataDir : "", "");
    std::string root = resolvedOpt.has_value() ? *resolvedOpt : ".";
    backupDir = root + "/backups";
  }

  auto list = utils::BackupManager::listBackups(backupDir);
  json arr = json::array();
  for (const auto &b : list) {
    json item;
    item["id"] = b.id;
    item["filename"] = b.filename;
    item["full_path"] = b.fullPath;
    item["timestamp"] = b.timestamp;
    item["size_bytes"] = b.sizeBytes;
    item["checksum_sha256"] = b.checksumSha256;
    item["verified"] = b.verified;
    item["reason"] = b.reason;
    item["lab_name"] = b.labName;
    item["schema_version"] = b.schemaVersion;
    item["app_version"] = b.appVersion;
    arr.push_back(item);
  }

  return ApiResponse{200, json{{"data", {{"backups", arr}, {"backup_dir", backupDir}}}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleVerifyBackup(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }
  if (ctx.effectiveRole != "ADMIN") {
    return makeError(403, "forbidden", "Insufficient permissions", "Admin role required.");
  }

  std::string filePath;
  std::string expectedSha;
  try {
    auto body = json::parse(ctx.request.body);
    if (body.contains("file_path")) filePath = body["file_path"].get<std::string>();
    if (body.contains("checksum_sha256")) expectedSha = body["checksum_sha256"].get<std::string>();
  } catch (...) {}

  if (filePath.empty()) {
    return makeError(400, "bad_request", "Missing file_path", "Backup file path is required.");
  }

  std::string err;
  bool ok = utils::BackupManager::verifyBackup(filePath, expectedSha, err);

  json j;
  j["data"]["verified"] = ok;
  j["data"]["message"] = ok ? "Backup integrity and checksum successfully verified." : err;
  return ApiResponse{200, j.dump(), "application/json"};
}

ApiResponse ApiRouter::handleDeleteBackup(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }
  if (ctx.effectiveRole != "ADMIN") {
    return makeError(403, "forbidden", "Insufficient permissions", "Admin role required.");
  }

  const std::string prefix = "/api/v1/system/backups/";
  std::string backupId;
  if (ctx.path.rfind(prefix, 0) == 0) {
    backupId = ctx.path.substr(prefix.size());
  }

  if (backupId.empty()) {
    return makeError(400, "bad_request", "Missing backup ID", "Backup ID is required in URL.");
  }

  const char* envDataDir = std::getenv("ISISLAB_DATA_DIR");
  auto resolvedOpt = utils::DataDirectoryManager::resolveDataDir("", envDataDir ? envDataDir : "", "");
  std::string root = resolvedOpt.has_value() ? *resolvedOpt : ".";
  std::string backupDir = root + "/backups";

  std::string err;
  bool ok = utils::BackupManager::deleteBackup(backupDir, backupId, err);
  if (!ok) {
    return makeError(404, "not_found", "Backup delete failed", err);
  }

  core::AuditEntry entry(core::AuditEntry::ActionType::DELETE,
                         core::AuditEntry::EntityType::SYSTEM,
                         "backup", ctx.actor,
                         "Backup deleted: " + backupId);
  database_->logAudit(entry);

  return ApiResponse{200, json{{"data", {{"status", "deleted"}, {"id", backupId}}}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleSystemRestore(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }
  if (ctx.effectiveRole != "ADMIN") {
    return makeError(403, "forbidden", "Insufficient permissions", "Admin role required.");
  }

  std::string restorePath;
  try {
    auto body = json::parse(ctx.request.body);
    if (body.contains("path") && body["path"].is_string()) {
      restorePath = body["path"].get<std::string>();
    }
  } catch (...) {}

  if (restorePath.empty()) {
    return makeError(400, "bad_request", "Missing path", "Backup file path is required.");
  }

  std::string activeDbPath = database_->getDbPath();
  if (activeDbPath.empty()) {
    activeDbPath = "opensylab.db";
  }

  std::string err;
  bool ok = utils::BackupManager::restoreBackup(restorePath, activeDbPath, err);
  if (!ok) {
    return makeError(500, "restore_failed", "Database restore failed", err);
  }

  core::AuditEntry entry(core::AuditEntry::ActionType::UPDATE,
                         core::AuditEntry::EntityType::SYSTEM,
                         "restore", ctx.actor,
                         "System restored safely from backup: " + restorePath);
  database_->logAudit(entry);

  return ApiResponse{200, json{{"data", {{"status", "restored"}, {"message", "Database successfully restored and verified."}}}}.dump(), "application/json"};
}

static std::string resolveLegacyAdapterScript() {
  const std::vector<std::string> candidates = {
    "tools/legacy_backup_adapter.py",
    "../tools/legacy_backup_adapter.py",
    "../../tools/legacy_backup_adapter.py",
    "D:/isislab/tools/legacy_backup_adapter.py",
    "D:\\isislab\\tools\\legacy_backup_adapter.py"
  };
  for (const auto &c : candidates) {
    if (std::filesystem::exists(c)) {
      return std::filesystem::absolute(c).string();
    }
  }
  return "tools/legacy_backup_adapter.py";
}

ApiResponse ApiRouter::handleLegacyBackupInspect(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }
  if (ctx.effectiveRole != "ADMIN") {
    return makeError(403, "forbidden", "Insufficient permissions", "ADMIN role required for inspecting legacy backups.");
  }

  std::vector<std::string> filePaths;
  try {
    auto body = json::parse(ctx.request.body);
    if (body.contains("file_paths") && body["file_paths"].is_array()) {
      for (const auto &p : body["file_paths"]) {
        if (p.is_string()) {
          std::string s = trim(p.get<std::string>());
          if (!s.empty()) filePaths.push_back(s);
        }
      }
    } else if (body.contains("file_path") && body["file_path"].is_string()) {
      std::string s = body["file_path"].get<std::string>();
      std::stringstream ss(s);
      std::string item;
      while (std::getline(ss, item, ';')) {
        std::stringstream ss2(item);
        std::string item2;
        while (std::getline(ss2, item2, '\n')) {
          item2 = trim(item2);
          if (!item2.empty()) filePaths.push_back(item2);
        }
      }
    } else if (body.contains("path") && body["path"].is_string()) {
      std::string s = trim(body["path"].get<std::string>());
      if (!s.empty()) filePaths.push_back(s);
    }
  } catch (...) {
    return makeError(400, "validation_error", "Invalid JSON", "Request body must be valid JSON.");
  }

  if (filePaths.empty()) {
    return makeError(400, "validation_error", "Missing file_path", "At least one legacy backup file path is required.");
  }

  for (const auto &filePath : filePaths) {
    std::string lowerPath = filePath;
    std::transform(lowerPath.begin(), lowerPath.end(), lowerPath.begin(), [](unsigned char c) { return std::tolower(c); });
    if (lowerPath.length() < 4 || lowerPath.substr(lowerPath.length() - 4) != ".mdb") {
      return makeError(400, "validation_error", "Invalid file extension", "Only legacy .mdb backup files are supported (" + filePath + ").");
    }

    for (char ch : filePath) {
      if (ch == '"' || ch == '&' || ch == '|' || ch == '`' || ch == '$' || ch == '\r') {
        return makeError(400, "validation_error", "Invalid path characters", "Path contains illegal characters.");
      }
    }
  }

  const std::string scriptPath = resolveLegacyAdapterScript();
  std::string cmd = "python \"" + scriptPath + "\" inspect";
  for (const auto &p : filePaths) {
    cmd += " \"" + p + "\"";
  }
  cmd += " --json 2>&1";

#if defined(_WIN32)
  FILE *pipe = _popen(cmd.c_str(), "r");
#else
  FILE *pipe = popen(cmd.c_str(), "r");
#endif
  if (!pipe) {
    return makeError(500, "execution_error", "Failed to launch inspection process", "Unable to run adapter subprocess.");
  }

  char buf[4096];
  std::string output;
  while (fgets(buf, sizeof(buf), pipe) != nullptr) {
    output += buf;
  }
#if defined(_WIN32)
  int rc = _pclose(pipe);
#else
  int rc = pclose(pipe);
#endif

  if (rc != 0) {
    LOG_ERROR("[LegacyBackup] inspect failed (rc={}): {}", rc, output);
    return makeError(422, "inspection_failed", "Failed to inspect legacy backup", output.empty() ? "Inspection process returned non-zero code." : output);
  }

  try {
    auto parsed = json::parse(output);
    return ApiResponse{200, json{{"data", parsed}}.dump(), "application/json"};
  } catch (...) {
    return makeError(500, "parse_error", "Failed to parse inspection output", output);
  }
}

ApiResponse ApiRouter::handleLegacyBackupRestore(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }
  if (ctx.effectiveRole != "ADMIN") {
    return makeError(403, "forbidden", "Insufficient permissions", "ADMIN role required for restoring legacy backups.");
  }

  std::vector<std::string> filePaths;
  int limit = 0;
  std::string dateFrom;
  std::string dateTo;
  bool dryRun = false;
  bool smartDedup = true;

  try {
    auto body = json::parse(ctx.request.body);
    if (body.contains("file_paths") && body["file_paths"].is_array()) {
      for (const auto &p : body["file_paths"]) {
        if (p.is_string()) {
          std::string s = trim(p.get<std::string>());
          if (!s.empty()) filePaths.push_back(s);
        }
      }
    } else if (body.contains("file_path") && body["file_path"].is_string()) {
      std::string s = body["file_path"].get<std::string>();
      std::stringstream ss(s);
      std::string item;
      while (std::getline(ss, item, ';')) {
        std::stringstream ss2(item);
        std::string item2;
        while (std::getline(ss2, item2, '\n')) {
          item2 = trim(item2);
          if (!item2.empty()) filePaths.push_back(item2);
        }
      }
    } else if (body.contains("path") && body["path"].is_string()) {
      std::string s = trim(body["path"].get<std::string>());
      if (!s.empty()) filePaths.push_back(s);
    }

    if (body.contains("limit") && body["limit"].is_number()) {
      limit = body["limit"].get<int>();
    }
    if (body.contains("date_from") && body["date_from"].is_string()) {
      dateFrom = body["date_from"].get<std::string>();
    }
    if (body.contains("date_to") && body["date_to"].is_string()) {
      dateTo = body["date_to"].get<std::string>();
    }
    if (body.contains("dry_run") && body["dry_run"].is_boolean()) {
      dryRun = body["dry_run"].get<bool>();
    }
    if (body.contains("smart_dedup") && body["smart_dedup"].is_boolean()) {
      smartDedup = body["smart_dedup"].get<bool>();
    }
  } catch (...) {
    return makeError(400, "validation_error", "Invalid JSON", "Request body must be valid JSON.");
  }

  if (filePaths.empty()) {
    return makeError(400, "validation_error", "Missing file_path", "At least one legacy backup file path is required.");
  }

  for (const auto &filePath : filePaths) {
    std::string lowerPath = filePath;
    std::transform(lowerPath.begin(), lowerPath.end(), lowerPath.begin(), [](unsigned char c) { return std::tolower(c); });
    if (lowerPath.length() < 4 || lowerPath.substr(lowerPath.length() - 4) != ".mdb") {
      return makeError(400, "validation_error", "Invalid file extension", "Only legacy .mdb backup files are supported (" + filePath + ").");
    }

    for (char ch : filePath) {
      if (ch == '"' || ch == '&' || ch == '|' || ch == '`' || ch == '$' || ch == '\r') {
        return makeError(400, "validation_error", "Invalid path characters", "Path contains illegal characters.");
      }
    }
  }

  for (char ch : dateFrom) {
    if (!std::isalnum(static_cast<unsigned char>(ch)) && ch != '-') {
      return makeError(400, "validation_error", "Invalid date_from format", "Dates must be YYYY-MM-DD.");
    }
  }
  for (char ch : dateTo) {
    if (!std::isalnum(static_cast<unsigned char>(ch)) && ch != '-') {
      return makeError(400, "validation_error", "Invalid date_to format", "Dates must be YYYY-MM-DD.");
    }
  }

  const std::string scriptPath = resolveLegacyAdapterScript();
  std::string cmd = "python \"" + scriptPath + "\" migrate";
  for (const auto &p : filePaths) {
    cmd += " \"" + p + "\"";
  }
  const std::string dbTarget = (database_ && !database_->getDbPath().empty()) ? database_->getDbPath() : "opensylab.db";
  cmd += " --db \"" + dbTarget + "\" --json";
  if (limit > 0) {
    cmd += " --limit " + std::to_string(limit);
  }
  if (!dateFrom.empty()) {
    cmd += " --from " + dateFrom;
  }
  if (!dateTo.empty()) {
    cmd += " --to " + dateTo;
  }
  if (dryRun) {
    cmd += " --dry-run";
  }
  if (!smartDedup) {
    cmd += " --no-dedup";
  }
  cmd += " 2>&1";

#if defined(_WIN32)
  FILE *pipe = _popen(cmd.c_str(), "r");
#else
  FILE *pipe = popen(cmd.c_str(), "r");
#endif
  if (!pipe) {
    return makeError(500, "execution_error", "Failed to launch migration process", "Unable to run adapter subprocess.");
  }

  char buf[4096];
  std::string output;
  while (fgets(buf, sizeof(buf), pipe) != nullptr) {
    output += buf;
  }
#if defined(_WIN32)
  int rc = _pclose(pipe);
#else
  int rc = pclose(pipe);
#endif

  if (rc != 0) {
    LOG_ERROR("[LegacyBackup] migrate failed (rc={}): {}", rc, output);
    return makeError(422, "migration_failed", "Failed to migrate legacy backup", output.empty() ? "Migration process returned non-zero code." : output);
  }

  try {
    auto parsed = json::parse(output);

    if (!dryRun) {
      std::string sourcesSummary;
      for (size_t i = 0; i < filePaths.size(); ++i) {
        if (i > 0) sourcesSummary += ", ";
        sourcesSummary += filePaths[i];
      }
      core::AuditEntry entry(core::AuditEntry::ActionType::UPDATE,
                             core::AuditEntry::EntityType::SYSTEM,
                             "legacy_backup_restore", ctx.actor,
                             "Legacy MDB database migrated with smart deduplication (" + std::to_string(filePaths.size()) + " files): " + sourcesSummary +
                             " (Patients created: " + std::to_string(parsed.value("patients_created", 0)) +
                             ", Patients merged: " + std::to_string(parsed.value("patients_merged", 0)) +
                             ", Results created: " + std::to_string(parsed.value("results_created", 0)) +
                             ", Results deduplicated: " + std::to_string(parsed.value("results_deduplicated", 0)) + ")");
      database_->logAudit(entry);
    }

    return ApiResponse{200, json{{"data", parsed}}.dump(), "application/json"};
  } catch (...) {
    return makeError(500, "parse_error", "Failed to parse migration output", output);
  }
}

// ---------------------------------------------------------------------------
// Lab-to-Lab: Referral Laboratories Handlers
// ---------------------------------------------------------------------------

ApiResponse ApiRouter::handleListReferralLabs(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  auto labs = database_->getReferralLabs(false);
  json arr = json::array();
  for (const auto &lab : labs) {
    arr.push_back(lab.toJson());
  }
  return ApiResponse{200, json{{"data", arr}, {"total", labs.size()}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleGetReferralLab(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  int id = -1;
  try {
    id = std::stoi(ctx.path.substr(std::string("/api/v1/referral-labs/").length()));
  } catch (...) {}
  if (id <= 0) {
    return makeError(400, "invalid_id", "Invalid Referral Lab ID", "Check the ID parameter in the URL.");
  }
  auto lab = database_->getReferralLab(id);
  if (!lab) {
    return makeError(404, "not_found", "Referral laboratory not found", "Referral lab does not exist.");
  }
  return ApiResponse{200, json{{"data", lab->toJson()}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleCreateReferralLab(
    const RouteContext &ctx,
    std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  if (ctx.effectiveRole != "ADMIN" && ctx.effectiveRole != "OPERATOR") {
    return makeError(403, "forbidden", "Insufficient permissions", "Admin or Operator role required.");
  }
  std::string name = payload["name"];
  std::string code = payload["code"];
  if (name.empty() || code.empty()) {
    return makeError(400, "validation_error", "Missing code or name for referral lab.", "Provide code and name.");
  }
  core::ReferralLab lab;
  lab.setCode(code);
  lab.setName(name);
  lab.setContactPerson(payload["contact_person"]);
  lab.setPhone(payload["phone"]);
  lab.setEmail(payload["email"]);
  lab.setAddress(payload["address"]);
  lab.setAccreditationNumber(payload["accreditation_number"]);
  lab.setIsActive(payload.find("is_active") == payload.end() || (payload["is_active"] != "0" && payload["is_active"] != "false"));

  int newId = 0;
  if (!database_->addReferralLab(lab, newId)) {
    return makeDbErrorResponse(database_->getLastError());
  }
  lab.setId(newId);

  core::AuditEntry entry(core::AuditEntry::ActionType::CREATE,
                         core::AuditEntry::EntityType::SYSTEM,
                         code, ctx.actor,
                         "Created referral laboratory: " + name);
  database_->logAudit(entry);

  return ApiResponse{201, json{{"data", lab.toJson()}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleUpdateReferralLab(
    const RouteContext &ctx,
    const std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  if (ctx.effectiveRole != "ADMIN" && ctx.effectiveRole != "OPERATOR") {
    return makeError(403, "forbidden", "Insufficient permissions", "Admin or Operator role required.");
  }
  int id = -1;
  try {
    id = std::stoi(ctx.path.substr(std::string("/api/v1/referral-labs/").length()));
  } catch (...) {}
  if (id <= 0) return makeError(400, "invalid_id", "Invalid Referral Lab ID", "Check the ID parameter in the URL.");

  auto existing = database_->getReferralLab(id);
  if (!existing) return makeError(404, "not_found", "Referral laboratory not found", "Referral lab does not exist.");

  if (payload.count("name")) existing->setName(payload.at("name"));
  if (payload.count("code")) existing->setCode(payload.at("code"));
  if (payload.count("contact_person")) existing->setContactPerson(payload.at("contact_person"));
  if (payload.count("phone")) existing->setPhone(payload.at("phone"));
  if (payload.count("email")) existing->setEmail(payload.at("email"));
  if (payload.count("address")) existing->setAddress(payload.at("address"));
  if (payload.count("accreditation_number")) existing->setAccreditationNumber(payload.at("accreditation_number"));
  if (payload.count("is_active")) existing->setIsActive(payload.at("is_active") == "1" || payload.at("is_active") == "true");

  if (!database_->updateReferralLab(*existing)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  core::AuditEntry entry(core::AuditEntry::ActionType::UPDATE,
                         core::AuditEntry::EntityType::SYSTEM,
                         existing->getCode(), ctx.actor,
                         "Updated referral laboratory: " + existing->getName());
  database_->logAudit(entry);

  return ApiResponse{200, json{{"data", existing->toJson()}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleDeleteReferralLab(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  if (ctx.effectiveRole != "ADMIN") {
    return makeError(403, "forbidden", "Only administrators can delete referral labs", "Admin role required.");
  }
  int id = -1;
  try {
    id = std::stoi(ctx.path.substr(std::string("/api/v1/referral-labs/").length()));
  } catch (...) {}
  if (id <= 0) return makeError(400, "invalid_id", "Invalid Referral Lab ID", "Check the ID parameter in the URL.");

  if (!database_->deleteReferralLab(id)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  core::AuditEntry entry(core::AuditEntry::ActionType::DELETE,
                         core::AuditEntry::EntityType::SYSTEM,
                         std::to_string(id), ctx.actor,
                         "Deleted referral laboratory ID: " + std::to_string(id));
  database_->logAudit(entry);

  return ApiResponse{200, json{{"status", "deleted"}}.dump(), "application/json"};
}

// ---------------------------------------------------------------------------
// Lab-to-Lab: Sample Referrals (Send-outs) Handlers
// ---------------------------------------------------------------------------

ApiResponse ApiRouter::handleListSampleReferrals(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  std::string status = ctx.query.count("status") ? ctx.query.at("status") : "";
  std::string sampleId = ctx.query.count("sample_id") ? ctx.query.at("sample_id") : "";

  auto referrals = database_->getSampleReferrals(status, sampleId);
  json arr = json::array();
  for (const auto &ref : referrals) {
    arr.push_back(ref.toJson());
  }
  return ApiResponse{200, json{{"data", arr}, {"total", referrals.size()}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleGetSampleReferral(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  int id = -1;
  try {
    id = std::stoi(ctx.path.substr(std::string("/api/v1/sample-referrals/").length()));
  } catch (...) {}
  if (id <= 0) return makeError(400, "invalid_id", "Invalid Sample Referral ID", "Check the ID parameter in the URL.");

  auto ref = database_->getSampleReferral(id);
  if (!ref) {
    return makeError(404, "not_found", "Sample referral not found", "Referral does not exist.");
  }
  return ApiResponse{200, json{{"data", ref->toJson()}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleCreateSampleReferral(
    const RouteContext &ctx,
    std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  if (ctx.effectiveRole != "ADMIN" && ctx.effectiveRole != "OPERATOR") {
    return makeError(403, "forbidden", "Insufficient permissions to dispatch sample", "Operator or Admin role required.");
  }
  std::string sampleId = payload["sample_id"];
  int referralLabId = 0;
  try {
    referralLabId = std::stoi(payload["referral_lab_id"]);
  } catch (...) {}
  if (sampleId.empty() || referralLabId <= 0) {
    return makeError(400, "validation_error", "sample_id and referral_lab_id are required.", "Provide sample_id and referral_lab_id.");
  }

  core::SampleReferral ref;
  ref.setSampleId(sampleId);
  ref.setReferralLabId(referralLabId);
  ref.setTestNames(payload["test_names"]);
  ref.setStatus(payload.count("status") ? payload["status"] : "PENDING_DISPATCH");
  ref.setTransportCondition(payload.count("transport_condition") ? payload["transport_condition"] : "Ambient");
  ref.setCourierName(payload["courier_name"]);
  ref.setTrackingNumber(payload["tracking_number"]);
  if (payload.count("expected_results_at")) {
    try { ref.setExpectedResultsAt(std::stoll(payload["expected_results_at"])); } catch (...) {}
  }
  ref.setClinicalNotes(payload["clinical_notes"]);
  ref.setCreatedBy(ctx.actor);

  int newId = 0;
  if (!database_->addSampleReferral(ref, newId)) {
    return makeDbErrorResponse(database_->getLastError());
  }
  auto created = database_->getSampleReferral(newId);

  core::AuditEntry entry(core::AuditEntry::ActionType::CREATE,
                         core::AuditEntry::EntityType::SAMPLE,
                         sampleId, ctx.actor,
                         "Dispatched sample to external lab ID: " + std::to_string(referralLabId));
  database_->logAudit(entry);

  return ApiResponse{201, json{{"data", created ? created->toJson() : json::object()}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleUpdateSampleReferral(
    const RouteContext &ctx,
    const std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  int id = -1;
  try {
    id = std::stoi(ctx.path.substr(std::string("/api/v1/sample-referrals/").length()));
  } catch (...) {}
  if (id <= 0) return makeError(400, "invalid_id", "Invalid Sample Referral ID", "Check the ID parameter in the URL.");

  auto existing = database_->getSampleReferral(id);
  if (!existing) return makeError(404, "not_found", "Sample referral not found", "Referral does not exist.");

  if (payload.count("status")) existing->setStatus(payload.at("status"));
  if (payload.count("test_names")) existing->setTestNames(payload.at("test_names"));
  if (payload.count("transport_condition")) existing->setTransportCondition(payload.at("transport_condition"));
  if (payload.count("courier_name")) existing->setCourierName(payload.at("courier_name"));
  if (payload.count("tracking_number")) existing->setTrackingNumber(payload.at("tracking_number"));
  if (payload.count("external_reference_id")) existing->setExternalReferenceId(payload.at("external_reference_id"));
  if (payload.count("results_data")) existing->setResultsData(payload.at("results_data"));
  if (payload.count("clinical_notes")) existing->setClinicalNotes(payload.at("clinical_notes"));

  if (!database_->updateSampleReferral(*existing)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  core::AuditEntry entry(core::AuditEntry::ActionType::UPDATE,
                         core::AuditEntry::EntityType::SAMPLE,
                         existing->getSampleId(), ctx.actor,
                         "Updated external referral record ID " + std::to_string(id) + " status=" + existing->getStatus());
  database_->logAudit(entry);

  return ApiResponse{200, json{{"data", existing->toJson()}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleUpdateSampleReferralStatus(
    const RouteContext &ctx,
    const std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  const std::string prefix = "/api/v1/sample-referrals/";
  auto statusPos = ctx.path.find("/status");
  if (statusPos == std::string::npos) return makeError(400, "invalid_path", "Invalid status update path", "Check URL path.");

  std::string idStr = ctx.path.substr(prefix.length(), statusPos - prefix.length());
  int id = -1;
  try { id = std::stoi(idStr); } catch (...) {}
  if (id <= 0) return makeError(400, "invalid_id", "Invalid Sample Referral ID", "Check the ID parameter in the URL.");

  auto statusIt = payload.find("status");
  if (statusIt == payload.end() || statusIt->second.empty()) {
    return makeError(400, "validation_error", "Status field is required.", "Provide a valid status.");
  }
  std::string newStatus = statusIt->second;
  std::string resultsData = payload.count("results_data") ? payload.at("results_data") : "";
  std::string externalRefId = payload.count("external_reference_id") ? payload.at("external_reference_id") : "";

  if (!database_->updateSampleReferralStatus(id, newStatus, resultsData, externalRefId)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  auto updated = database_->getSampleReferral(id);

  core::AuditEntry entry(core::AuditEntry::ActionType::UPDATE,
                         core::AuditEntry::EntityType::SAMPLE,
                         updated ? updated->getSampleId() : std::to_string(id), ctx.actor,
                         "Referral status updated to " + newStatus);
  database_->logAudit(entry);

  return ApiResponse{200, json{{"data", updated ? updated->toJson() : json::object()}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleDeleteSampleReferral(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  if (ctx.effectiveRole != "ADMIN") {
    return makeError(403, "forbidden", "Only administrators can delete sample referrals", "Admin role required.");
  }
  int id = -1;
  try {
    id = std::stoi(ctx.path.substr(std::string("/api/v1/sample-referrals/").length()));
  } catch (...) {}
  if (id <= 0) return makeError(400, "invalid_id", "Invalid Sample Referral ID", "Check the ID parameter in the URL.");

  if (!database_->deleteSampleReferral(id)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  core::AuditEntry entry(core::AuditEntry::ActionType::DELETE,
                         core::AuditEntry::EntityType::SAMPLE,
                         std::to_string(id), ctx.actor,
                         "Deleted sample referral ID: " + std::to_string(id));
  database_->logAudit(entry);

  return ApiResponse{200, json{{"status", "deleted"}}.dump(), "application/json"};
}

// ---------------------------------------------------------------------------
// Patient Consent Management (ISO 15189)
// ---------------------------------------------------------------------------

ApiResponse ApiRouter::handleListPatientConsents(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  const std::string prefix = "/api/v1/patients/";
  size_t endPos = ctx.path.find("/consents");
  if (endPos == std::string::npos || endPos <= prefix.length()) {
    return makeError(400, "invalid_path", "Invalid path", "Expected /api/v1/patients/{patient_id}/consents");
  }
  std::string patientId = ctx.path.substr(prefix.length(), endPos - prefix.length());
  auto consents = database_->getPatientConsents(patientId);
  json arr = json::array();
  for (const auto &c : consents) {
    arr.push_back(c.toJson());
  }
  return ApiResponse{200, json{{"data", arr}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleGetPatientConsent(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  std::string idStr = ctx.path.substr(std::string("/api/v1/consents/").length());
  int id = -1;
  try { id = std::stoi(idStr); } catch (...) {}
  if (id <= 0) return makeError(400, "invalid_id", "Invalid Consent ID", "Check the ID parameter in the URL.");

  auto consent = database_->getPatientConsent(id);
  if (!consent) return makeError(404, "not_found", "Consent not found", "Patient consent record does not exist.");

  return ApiResponse{200, json{{"data", consent->toJson()}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleCreatePatientConsent(
    const RouteContext &ctx,
    std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  if (ctx.effectiveRole != "ADMIN" && ctx.effectiveRole != "OPERATOR") {
    return makeError(403, "forbidden", "Forbidden", "Only ADMIN or OPERATOR can register patient consent.");
  }

  const std::string prefix = "/api/v1/patients/";
  size_t endPos = ctx.path.find("/consents");
  if (endPos == std::string::npos || endPos <= prefix.length()) {
    return makeError(400, "invalid_path", "Invalid path", "Expected /api/v1/patients/{patient_id}/consents");
  }
  std::string patientId = ctx.path.substr(prefix.length(), endPos - prefix.length());
  if (patientId.empty()) {
    return makeError(400, "validation_error", "Patient ID is required.", "Specify patient_id.");
  }

  std::string consentType = payload.count("consent_type") ? payload["consent_type"] : "GENERAL_TESTING";
  std::string status = payload.count("status") ? payload["status"] : "GRANTED";
  std::string witnessName = payload.count("witness_name") ? payload["witness_name"] : "";
  std::string notes = payload.count("notes") ? payload["notes"] : "";

  int64_t expiresAt = 0;
  if (payload.count("expires_at") && !payload["expires_at"].empty()) {
    try { expiresAt = std::stoll(payload["expires_at"]); } catch (...) {}
  }

  core::PatientConsent consent;
  consent.setPatientId(patientId);
  consent.setConsentType(consentType);
  consent.setStatus(status);
  consent.setExpiresAt(expiresAt);
  consent.setWitnessName(witnessName);
  consent.setNotes(notes);
  consent.setCreatedBy(ctx.actor);

  int newId = 0;
  if (!database_->createPatientConsent(consent, newId)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  auto created = database_->getPatientConsent(newId);

  core::AuditEntry entry(core::AuditEntry::ActionType::CREATE,
                         core::AuditEntry::EntityType::PATIENT,
                         patientId, ctx.actor,
                         "Granted " + consentType + " consent (ID: " + std::to_string(newId) + ")");
  database_->logAudit(entry);

  return ApiResponse{201, json{{"data", created ? created->toJson() : json::object()}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleUpdatePatientConsent(
    const RouteContext &ctx,
    const std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  if (ctx.effectiveRole != "ADMIN" && ctx.effectiveRole != "OPERATOR") {
    return makeError(403, "forbidden", "Forbidden", "Only ADMIN or OPERATOR can update patient consent.");
  }

  std::string idStr = ctx.path.substr(std::string("/api/v1/consents/").length());
  int id = -1;
  try { id = std::stoi(idStr); } catch (...) {}
  if (id <= 0) return makeError(400, "invalid_id", "Invalid Consent ID", "Check the ID parameter in the URL.");

  auto existing = database_->getPatientConsent(id);
  if (!existing) return makeError(404, "not_found", "Consent not found", "Patient consent record does not exist.");

  if (payload.count("status")) existing->setStatus(payload.at("status"));
  if (payload.count("consent_type")) existing->setConsentType(payload.at("consent_type"));
  if (payload.count("witness_name")) existing->setWitnessName(payload.at("witness_name"));
  if (payload.count("notes")) existing->setNotes(payload.at("notes"));
  if (payload.count("expires_at")) {
    try { existing->setExpiresAt(std::stoll(payload.at("expires_at"))); } catch (...) {}
  }
  if (payload.count("status") && payload.at("status") == "REVOKED" && existing->getRevokedAt() == 0) {
    existing->setRevokedAt(std::time(nullptr));
  }

  if (!database_->updatePatientConsent(*existing)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  core::AuditEntry entry(core::AuditEntry::ActionType::UPDATE,
                         core::AuditEntry::EntityType::PATIENT,
                         existing->getPatientId(), ctx.actor,
                         "Updated consent ID " + std::to_string(id) + " (status: " + existing->getStatus() + ")");
  database_->logAudit(entry);

  return ApiResponse{200, json{{"data", existing->toJson()}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleDeletePatientConsent(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  if (ctx.effectiveRole != "ADMIN") {
    return makeError(403, "forbidden", "Forbidden", "Only ADMIN can delete patient consent records.");
  }

  std::string idStr = ctx.path.substr(std::string("/api/v1/consents/").length());
  int id = -1;
  try { id = std::stoi(idStr); } catch (...) {}
  if (id <= 0) return makeError(400, "invalid_id", "Invalid Consent ID", "Check the ID parameter in the URL.");

  auto existing = database_->getPatientConsent(id);
  if (!existing) return makeError(404, "not_found", "Consent not found", "Patient consent record does not exist.");

  std::string patientId = existing->getPatientId();
  if (!database_->deletePatientConsent(id)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  core::AuditEntry entry(core::AuditEntry::ActionType::DELETE,
                         core::AuditEntry::EntityType::PATIENT,
                         patientId, ctx.actor,
                         "Deleted consent record ID " + std::to_string(id));
  database_->logAudit(entry);

  return ApiResponse{200, json{{"status", "success"}, {"message", "Consent record deleted"}}.dump(), "application/json"};
}

// ============================================================================
// Clinical Interpretations & Governance (ISO 15189:2022)
// ============================================================================

static json clinicalInterpretationVersionToJson(const core::ClinicalInterpretationVersion &v) {
  return json{
      {"id", v.getId()},
      {"interpretation_id", v.getInterpretationId()},
      {"version_number", v.getVersionNumber()},
      {"status", v.getStatusString()},
      {"category", v.getCategoryString()},
      {"summary_text_en", v.getSummaryTextEn()},
      {"summary_text_ar", v.getSummaryTextAr()},
      {"recommendations_en", v.getRecommendationsEn()},
      {"recommendations_ar", v.getRecommendationsAr()},
      {"author_username", v.getAuthorUsername()},
      {"author_name", v.getAuthorName()},
      {"signed_by_username", v.getSignedByUsername()},
      {"signed_by_name", v.getSignedByName()},
      {"signed_by_title", v.getSignedByTitle()},
      {"signed_at", static_cast<long long>(v.getSignedAt())},
      {"amendment_reason", v.getAmendmentReason()},
      {"source_template_code", v.getSourceTemplateCode()},
      {"source_template_version", v.getSourceTemplateVersion()},
      {"created_at", static_cast<long long>(v.getCreatedAt())}
  };
}

static json clinicalInterpretationToJson(const core::ClinicalInterpretation &interp) {
  json j = {
      {"id", interp.getId()},
      {"interpretation_id", interp.getInterpretationId()},
      {"order_id", interp.getOrderId()},
      {"current_version", interp.getCurrentVersion()},
      {"status", interp.getStatusString()},
      {"created_by", interp.getCreatedBy()},
      {"created_at", static_cast<long long>(interp.getCreatedAt())},
      {"updated_at", static_cast<long long>(interp.getUpdatedAt())}
  };
  if (interp.hasLatestVersion()) {
    j["latest_version"] = clinicalInterpretationVersionToJson(interp.getLatestVersion());
  } else {
    j["latest_version"] = nullptr;
  }
  return j;
}

static json interpretationTemplateToJson(const core::InterpretationTemplate &tmpl) {
  return json{
      {"id", tmpl.getId()},
      {"code", tmpl.getCode()},
      {"discipline", tmpl.getDiscipline()},
      {"title_en", tmpl.getTitleEn()},
      {"title_ar", tmpl.getTitleAr()},
      {"template_en", tmpl.getTemplateEn()},
      {"template_ar", tmpl.getTemplateAr()},
      {"recommendations_en", tmpl.getRecommendationsEn()},
      {"recommendations_ar", tmpl.getRecommendationsAr()},
      {"clinical_reference", tmpl.getClinicalReference()},
      {"reviewed_by_clinician", tmpl.getReviewedByClinician()},
      {"version", tmpl.getVersion()},
      {"advisory_disclaimer_en", tmpl.getAdvisoryDisclaimerEn()},
      {"advisory_disclaimer_ar", tmpl.getAdvisoryDisclaimerAr()},
      {"applicable_tests", tmpl.getApplicableTests()},
      {"status", tmpl.getStatusString()},
      {"is_active", tmpl.isActive()},
      {"created_at", static_cast<long long>(tmpl.getCreatedAt())},
      {"updated_at", static_cast<long long>(tmpl.getUpdatedAt())}
  };
}

ApiResponse ApiRouter::handleGetOrderInterpretation(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }

  const std::string prefix = "/api/v1/orders/";
  size_t start = prefix.length();
  size_t slashPos = ctx.path.find('/', start);
  std::string orderIdStr = (slashPos != std::string::npos) ? ctx.path.substr(start, slashPos - start) : ctx.path.substr(start);

  int orderId = -1;
  try { orderId = std::stoi(orderIdStr); } catch (...) {}
  std::unique_ptr<core::Order> order;
  if (orderId > 0) {
    order = database_->getOrder(orderId);
  }
  if (!order) {
    database_->clearError();
    order = database_->getOrderByOrderId(orderIdStr);
    if (order) {
      orderId = order->getId();
    }
  }
  if (!order) {
    return makeError(404, "not_found", "Order not found", "Order with ID " + orderIdStr + " does not exist.");
  }

  auto interp = database_->getClinicalInterpretation(orderId);
  if (!interp) {
    json out = {
        {"status", "success"},
        {"data", nullptr},
        {"versions", json::array()}
    };
    return ApiResponse{200, out.dump(), "application/json"};
  }

  auto versions = database_->getClinicalInterpretationVersions(interp->getInterpretationId());
  json versionsArr = json::array();
  for (const auto &v : versions) {
    versionsArr.push_back(clinicalInterpretationVersionToJson(v));
  }

  json out = {
      {"status", "success"},
      {"data", clinicalInterpretationToJson(*interp)},
      {"versions", versionsArr}
  };
  return ApiResponse{200, out.dump(), "application/json"};
}

ApiResponse ApiRouter::handleSaveInterpretationDraft(
    const RouteContext &ctx,
    const std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  if (ctx.effectiveRole != "ADMIN" && ctx.effectiveRole != "OPERATOR") {
    return makeError(403, "forbidden", "Insufficient permissions", "Drafting clinical interpretations requires OPERATOR or ADMIN role.");
  }

  const std::string prefix = "/api/v1/orders/";
  size_t start = prefix.length();
  size_t slashPos = ctx.path.find('/', start);
  std::string orderIdStr = (slashPos != std::string::npos) ? ctx.path.substr(start, slashPos - start) : ctx.path.substr(start);

  int orderId = -1;
  try { orderId = std::stoi(orderIdStr); } catch (...) {}
  std::unique_ptr<core::Order> order;
  if (orderId > 0) {
    order = database_->getOrder(orderId);
  }
  if (!order) {
    database_->clearError();
    order = database_->getOrderByOrderId(orderIdStr);
    if (order) {
      orderId = order->getId();
    }
  }
  if (!order) {
    return makeError(404, "not_found", "Order not found", "Order with ID " + orderIdStr + " does not exist.");
  }

  auto currentUser = database_->getUser(ctx.jwtPayload->userId);
  std::string username = currentUser ? currentUser->getUsername() : ctx.jwtPayload->username;
  std::string fullName = currentUser && !currentUser->getFullName().empty() ? currentUser->getFullName() : username;

  core::ClinicalInterpretationVersion version;
  version.setStatus(core::ClinicalInterpretationVersion::Status::DRAFT);
  version.setAuthorUsername(username);
  version.setAuthorName(fullName);

  if (payload.count("summary_text_en")) version.setSummaryTextEn(payload.at("summary_text_en"));
  if (payload.count("summary_text_ar")) version.setSummaryTextAr(payload.at("summary_text_ar"));
  if (payload.count("recommendations_en")) version.setRecommendationsEn(payload.at("recommendations_en"));
  if (payload.count("recommendations_ar")) version.setRecommendationsAr(payload.at("recommendations_ar"));
  if (payload.count("source_template_code")) version.setSourceTemplateCode(payload.at("source_template_code"));
  if (payload.count("category")) {
    try {
      version.setCategory(core::ClinicalInterpretationVersion::stringToCategory(payload.at("category")));
    } catch (...) {}
  }

  auto existing = database_->getClinicalInterpretation(orderId);
  if (existing) {
    if (existing->getStatus() == core::ClinicalInterpretation::Status::FINAL_SIGNED) {
      return makeError(409, "interpretation_finalized", "Clinical interpretation is already finalized",
                       "Finalized reports cannot be modified as drafts. Use the formal amendment workflow (/interpretation/amendments) under ISO 15189:2022.");
    }
    version.setInterpretationId(existing->getInterpretationId());
    if (!database_->saveClinicalInterpretationDraft(existing->getInterpretationId(), version)) {
      return makeDbErrorResponse(database_->getLastError());
    }
  } else {
    std::string interpId = "INT-" + std::to_string(orderId) + "-" + std::to_string(std::time(nullptr));
    core::ClinicalInterpretation interp(interpId, orderId, username);
    version.setInterpretationId(interpId);
    int outInterpId = 0;
    if (!database_->createClinicalInterpretation(interp, version, outInterpId)) {
      return makeDbErrorResponse(database_->getLastError());
    }
  }

  auto updated = database_->getClinicalInterpretation(orderId);
  auto versions = updated ? database_->getClinicalInterpretationVersions(updated->getInterpretationId()) : std::vector<core::ClinicalInterpretationVersion>{};
  json versionsArr = json::array();
  for (const auto &v : versions) {
    versionsArr.push_back(clinicalInterpretationVersionToJson(v));
  }

  json out = {
      {"status", "success"},
      {"message", "Draft saved successfully"},
      {"data", updated ? clinicalInterpretationToJson(*updated) : json::object()},
      {"versions", versionsArr}
  };
  return ApiResponse{200, out.dump(), "application/json"};
}

ApiResponse ApiRouter::handleSignInterpretation(
    const RouteContext &ctx,
    const std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }

  // Clinical Authority Gatekeeper (ISO 15189:2022 clause 5.3.3 & 7.4.1.7)
  auto user = database_->getUser(ctx.jwtPayload->userId);
  if (!user) {
    return makeError(401, "unauthorized", "User not found", "Authenticated user account could not be found.");
  }
  if (!user->canSignClinicalReports() || user->getClinicalTitle().empty()) {
    return makeError(403, "forbidden", "Insufficient clinical authority",
                     "User '" + user->getUsername() + "' does not possess clinical report signing authority or lacks a registered clinical title under ISO 15189:2022.");
  }

  const std::string prefix = "/api/v1/orders/";
  size_t start = prefix.length();
  size_t slashPos = ctx.path.find('/', start);
  std::string orderIdStr = (slashPos != std::string::npos) ? ctx.path.substr(start, slashPos - start) : ctx.path.substr(start);

  int orderId = -1;
  try { orderId = std::stoi(orderIdStr); } catch (...) {}
  std::unique_ptr<core::Order> order;
  if (orderId > 0) {
    order = database_->getOrder(orderId);
  }
  if (!order) {
    database_->clearError();
    order = database_->getOrderByOrderId(orderIdStr);
    if (order) {
      orderId = order->getId();
    }
  }
  if (!order) {
    return makeError(404, "not_found", "Order not found", "Order with ID " + orderIdStr + " does not exist.");
  }

  auto existing = database_->getClinicalInterpretation(orderId);
  std::string interpId;
  core::ClinicalInterpretationVersion version;
  std::string fullName = !user->getFullName().empty() ? user->getFullName() : user->getUsername();
  version.setAuthorUsername(user->getUsername());
  version.setAuthorName(fullName);

  if (existing) {
    if (existing->getStatus() == core::ClinicalInterpretation::Status::FINAL_SIGNED) {
      return makeError(409, "already_signed", "Interpretation already finalized",
                       "This clinical interpretation has already been signed and finalized. Use /interpretation/amendments to issue an amended report.");
    }
    interpId = existing->getInterpretationId();
    if (existing->hasLatestVersion()) {
      version = existing->getLatestVersion();
    }
  } else {
    interpId = "INT-" + std::to_string(orderId) + "-" + std::to_string(std::time(nullptr));
    core::ClinicalInterpretation interp(interpId, orderId, user->getUsername());
    core::ClinicalInterpretationVersion v0(interpId, 1, core::ClinicalInterpretationVersion::Status::DRAFT, user->getUsername(), fullName);
    int outInterpId = 0;
    if (!database_->createClinicalInterpretation(interp, v0, outInterpId)) {
      return makeDbErrorResponse(database_->getLastError());
    }
  }

  version.setInterpretationId(interpId);
  if (payload.count("summary_text_en")) version.setSummaryTextEn(payload.at("summary_text_en"));
  if (payload.count("summary_text_ar")) version.setSummaryTextAr(payload.at("summary_text_ar"));
  if (payload.count("recommendations_en")) version.setRecommendationsEn(payload.at("recommendations_en"));
  if (payload.count("recommendations_ar")) version.setRecommendationsAr(payload.at("recommendations_ar"));
  if (payload.count("source_template_code")) version.setSourceTemplateCode(payload.at("source_template_code"));
  if (payload.count("category")) {
    try {
      version.setCategory(core::ClinicalInterpretationVersion::stringToCategory(payload.at("category")));
    } catch (...) {}
  }

  if (!database_->saveClinicalInterpretationDraft(interpId, version, user->getUsername())) {
    return makeDbErrorResponse(database_->getLastError());
  }

  if (!database_->signClinicalInterpretation(interpId, user->getUsername(), fullName, user->getClinicalTitle(), user->getUsername())) {
    return makeDbErrorResponse(database_->getLastError());
  }

  auto updated = database_->getClinicalInterpretation(orderId);
  auto versions = updated ? database_->getClinicalInterpretationVersions(updated->getInterpretationId()) : std::vector<core::ClinicalInterpretationVersion>{};
  json versionsArr = json::array();
  for (const auto &v : versions) {
    versionsArr.push_back(clinicalInterpretationVersionToJson(v));
  }

  json out = {
      {"status", "success"},
      {"message", "Clinical interpretation signed and finalized successfully (ISO 15189:2022)."},
      {"data", updated ? clinicalInterpretationToJson(*updated) : json::object()},
      {"versions", versionsArr}
  };
  return ApiResponse{200, out.dump(), "application/json"};
}

ApiResponse ApiRouter::handleAmendInterpretation(
    const RouteContext &ctx,
    const std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }

  auto user = database_->getUser(ctx.jwtPayload->userId);
  if (!user) {
    return makeError(401, "unauthorized", "User not found", "Authenticated user account could not be found.");
  }
  if (!user->canSignClinicalReports() || user->getClinicalTitle().empty()) {
    return makeError(403, "forbidden", "Insufficient clinical authority",
                     "Amending clinical interpretations requires clinical signing authority and an approved clinical title (ISO 15189:2022).");
  }

  auto reasonIt = payload.find("amendment_reason");
  if (reasonIt == payload.end() || trim(reasonIt->second).empty()) {
    return makeError(400, "validation_error", "Missing amendment reason",
                     "ISO 15189:2022 clause 7.4.1.8 strictly requires an explicit amendment reason when amending a clinical report.");
  }
  std::string amendmentReason = trim(reasonIt->second);

  const std::string prefix = "/api/v1/orders/";
  size_t start = prefix.length();
  size_t slashPos = ctx.path.find('/', start);
  std::string orderIdStr = (slashPos != std::string::npos) ? ctx.path.substr(start, slashPos - start) : ctx.path.substr(start);

  int orderId = -1;
  try { orderId = std::stoi(orderIdStr); } catch (...) {}
  std::unique_ptr<core::Order> order;
  if (orderId > 0) {
    order = database_->getOrder(orderId);
  }
  if (!order) {
    database_->clearError();
    order = database_->getOrderByOrderId(orderIdStr);
    if (order) {
      orderId = order->getId();
    }
  }
  if (!order) {
    return makeError(404, "not_found", "Order not found", "Order with ID " + orderIdStr + " does not exist.");
  }

  auto existing = database_->getClinicalInterpretation(orderId);
  if (!existing) {
    return makeError(404, "not_found", "Clinical interpretation not found", "Cannot amend a non-existent interpretation.");
  }
  if (existing->getStatus() == core::ClinicalInterpretation::Status::DRAFT) {
    return makeError(409, "invalid_state", "Interpretation is still in draft state",
                     "Draft interpretations should be finalized via /sign, not amended.");
  }

  std::string fullName = !user->getFullName().empty() ? user->getFullName() : user->getUsername();
  core::ClinicalInterpretationVersion version;
  if (existing->hasLatestVersion()) {
    version = existing->getLatestVersion();
  }
  version.setAuthorUsername(user->getUsername());
  version.setAuthorName(fullName);
  version.setAmendmentReason(amendmentReason);

  if (payload.count("summary_text_en")) version.setSummaryTextEn(payload.at("summary_text_en"));
  if (payload.count("summary_text_ar")) version.setSummaryTextAr(payload.at("summary_text_ar"));
  if (payload.count("recommendations_en")) version.setRecommendationsEn(payload.at("recommendations_en"));
  if (payload.count("recommendations_ar")) version.setRecommendationsAr(payload.at("recommendations_ar"));
  if (payload.count("source_template_code")) version.setSourceTemplateCode(payload.at("source_template_code"));

  if (!database_->amendClinicalInterpretation(existing->getInterpretationId(), version, amendmentReason, user->getUsername(), fullName, user->getClinicalTitle(), user->getUsername())) {
    return makeDbErrorResponse(database_->getLastError());
  }

  auto updated = database_->getClinicalInterpretation(orderId);
  auto versions = updated ? database_->getClinicalInterpretationVersions(updated->getInterpretationId()) : std::vector<core::ClinicalInterpretationVersion>{};
  json versionsArr = json::array();
  for (const auto &v : versions) {
    versionsArr.push_back(clinicalInterpretationVersionToJson(v));
  }

  json out = {
      {"status", "success"},
      {"message", "Clinical interpretation amendment issued successfully (ISO 15189:2022)."},
      {"data", updated ? clinicalInterpretationToJson(*updated) : json::object()},
      {"versions", versionsArr}
  };
  return ApiResponse{200, out.dump(), "application/json"};
}

ApiResponse ApiRouter::handleListInterpretationTemplates(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }

  std::string discipline;
  auto discIt = ctx.query.find("discipline");
  if (discIt != ctx.query.end()) {
    discipline = discIt->second;
  } else {
    auto catIt = ctx.query.find("category");
    if (catIt != ctx.query.end()) discipline = catIt->second;
  }

  bool activeOnly = true;
  auto allIt = ctx.query.find("all");
  if (allIt != ctx.query.end() && (allIt->second == "true" || allIt->second == "1")) {
    activeOnly = false;
  }

  auto templates = database_->getInterpretationTemplates(discipline, activeOnly);
  json arr = json::array();
  for (const auto &t : templates) {
    arr.push_back(interpretationTemplateToJson(t));
  }

  return ApiResponse{200, json{{"status", "success"}, {"data", arr}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleGetInterpretationTemplate(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }

  std::string idStr = ctx.path.substr(std::string("/api/v1/clinical/templates/").length());
  int id = -1;
  try { id = std::stoi(idStr); } catch (...) {}

  std::unique_ptr<core::InterpretationTemplate> tmpl;
  if (id > 0) {
    tmpl = database_->getInterpretationTemplate(id);
  } else {
    tmpl = database_->getInterpretationTemplateByCode(idStr);
  }

  if (!tmpl) {
    return makeError(404, "not_found", "Template not found", "Clinical interpretation template does not exist.");
  }

  return ApiResponse{200, json{{"status", "success"}, {"data", interpretationTemplateToJson(*tmpl)}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleCreateInterpretationTemplate(
    const RouteContext &ctx,
    const std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  if (ctx.effectiveRole != "ADMIN") {
    auto user = database_->getUser(ctx.jwtPayload->userId);
    if (!user || !user->canSignClinicalReports()) {
      return makeError(403, "forbidden", "Insufficient permissions", "Creating clinical templates requires ADMIN or clinical authority.");
    }
  }

  if (!payload.count("code") || trim(payload.at("code")).empty()) {
    return makeError(400, "validation_error", "Missing template code", "Code is required.");
  }

  std::string code = trim(payload.at("code"));
  std::string discipline = payload.count("discipline") ? payload.at("discipline") : "GENERAL";
  std::string titleEn = payload.count("title_en") ? payload.at("title_en") : "";
  std::string titleAr = payload.count("title_ar") ? payload.at("title_ar") : "";

  core::InterpretationTemplate tmpl(code, discipline, titleEn, titleAr);
  if (payload.count("template_en")) tmpl.setTemplateEn(payload.at("template_en"));
  if (payload.count("template_ar")) tmpl.setTemplateAr(payload.at("template_ar"));
  if (payload.count("recommendations_en")) tmpl.setRecommendationsEn(payload.at("recommendations_en"));
  if (payload.count("recommendations_ar")) tmpl.setRecommendationsAr(payload.at("recommendations_ar"));
  if (payload.count("clinical_reference")) tmpl.setClinicalReference(payload.at("clinical_reference"));
  if (payload.count("reviewed_by_clinician")) tmpl.setReviewedByClinician(payload.at("reviewed_by_clinician"));
  if (payload.count("advisory_disclaimer_en")) tmpl.setAdvisoryDisclaimerEn(payload.at("advisory_disclaimer_en"));
  if (payload.count("advisory_disclaimer_ar")) tmpl.setAdvisoryDisclaimerAr(payload.at("advisory_disclaimer_ar"));
  if (payload.count("applicable_tests")) tmpl.setApplicableTests(payload.at("applicable_tests"));
  if (payload.count("status")) {
    try { tmpl.setStatus(core::InterpretationTemplate::stringToStatus(payload.at("status"))); } catch (...) {}
  }

  if (tmpl.getStatus() == core::InterpretationTemplate::Status::APPROVED) {
    if (tmpl.getClinicalReference().empty() || tmpl.getReviewedByClinician().empty()) {
      return makeError(400, "validation_error", "Clinical governance validation failed",
                       "Approved templates require a non-empty clinical reference and clinical reviewer name (ISO 15189:2022 clause 7.4.1.2).");
    }
  }

  int outTplId = 0;
  if (!database_->addInterpretationTemplate(tmpl, outTplId)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  auto created = database_->getInterpretationTemplateByCode(code);
  return ApiResponse{201, json{{"status", "success"}, {"data", created ? interpretationTemplateToJson(*created) : json::object()}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleUpdateInterpretationTemplate(
    const RouteContext &ctx,
    const std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  if (ctx.effectiveRole != "ADMIN") {
    auto user = database_->getUser(ctx.jwtPayload->userId);
    if (!user || !user->canSignClinicalReports()) {
      return makeError(403, "forbidden", "Insufficient permissions", "Updating clinical templates requires ADMIN or clinical authority.");
    }
  }

  std::string idStr = ctx.path.substr(std::string("/api/v1/clinical/templates/").length());
  int id = -1;
  try { id = std::stoi(idStr); } catch (...) {}

  std::unique_ptr<core::InterpretationTemplate> existing;
  if (id > 0) {
    existing = database_->getInterpretationTemplate(id);
  } else {
    existing = database_->getInterpretationTemplateByCode(idStr);
  }

  if (!existing) {
    return makeError(404, "not_found", "Template not found", "Clinical interpretation template does not exist.");
  }

  if (payload.count("discipline")) existing->setDiscipline(payload.at("discipline"));
  if (payload.count("title_en")) existing->setTitleEn(payload.at("title_en"));
  if (payload.count("title_ar")) existing->setTitleAr(payload.at("title_ar"));
  if (payload.count("template_en")) existing->setTemplateEn(payload.at("template_en"));
  if (payload.count("template_ar")) existing->setTemplateAr(payload.at("template_ar"));
  if (payload.count("recommendations_en")) existing->setRecommendationsEn(payload.at("recommendations_en"));
  if (payload.count("recommendations_ar")) existing->setRecommendationsAr(payload.at("recommendations_ar"));
  if (payload.count("clinical_reference")) existing->setClinicalReference(payload.at("clinical_reference"));
  if (payload.count("reviewed_by_clinician")) existing->setReviewedByClinician(payload.at("reviewed_by_clinician"));
  if (payload.count("advisory_disclaimer_en")) existing->setAdvisoryDisclaimerEn(payload.at("advisory_disclaimer_en"));
  if (payload.count("advisory_disclaimer_ar")) existing->setAdvisoryDisclaimerAr(payload.at("advisory_disclaimer_ar"));
  if (payload.count("applicable_tests")) existing->setApplicableTests(payload.at("applicable_tests"));
  if (payload.count("is_active")) {
    existing->setIsActive(payload.at("is_active") == "true" || payload.at("is_active") == "1");
  }
  if (payload.count("status")) {
    try { existing->setStatus(core::InterpretationTemplate::stringToStatus(payload.at("status"))); } catch (...) {}
  }

  if (existing->getStatus() == core::InterpretationTemplate::Status::APPROVED) {
    if (existing->getClinicalReference().empty() || existing->getReviewedByClinician().empty()) {
      return makeError(400, "validation_error", "Clinical governance validation failed",
                       "Approved templates require a non-empty clinical reference and clinical reviewer name (ISO 15189:2022 clause 7.4.1.2).");
    }
  }

  if (!database_->updateInterpretationTemplate(*existing)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  auto updated = database_->getInterpretationTemplate(existing->getId());
  return ApiResponse{200, json{{"status", "success"}, {"data", updated ? interpretationTemplateToJson(*updated) : json::object()}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleDeleteInterpretationTemplate(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  if (ctx.effectiveRole != "ADMIN") {
    return makeError(403, "forbidden", "Forbidden", "Only ADMIN can deactivate clinical templates.");
  }

  std::string idStr = ctx.path.substr(std::string("/api/v1/clinical/templates/").length());
  int id = -1;
  try { id = std::stoi(idStr); } catch (...) {}

  std::unique_ptr<core::InterpretationTemplate> existing;
  if (id > 0) {
    existing = database_->getInterpretationTemplate(id);
  } else {
    existing = database_->getInterpretationTemplateByCode(idStr);
  }

  if (!existing) {
    return makeError(404, "not_found", "Template not found", "Clinical interpretation template does not exist.");
  }

  existing->setIsActive(false);
  if (!database_->updateInterpretationTemplate(*existing)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  return ApiResponse{200, json{{"status", "success"}, {"message", "Template deactivated successfully"}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleGetLicense(const RouteContext &ctx) const {
  (void)ctx;
  auto info = core::LicenseManager::instance().getCurrentLicense();
  json resp = info.toJson();
  resp["hwid"] = core::LicenseManager::getMachineFingerprint();
  return ApiResponse{200, resp.dump(), "application/json"};
}

ApiResponse ApiRouter::handleActivateLicense(const RouteContext &ctx, const std::string &body) const {
  auto currentInfo = core::LicenseManager::instance().getCurrentLicense();
  // If the system already has an active, valid license, only an authenticated ADMIN can replace/update it.
  // If unactivated or expired/mismatched, allow initial activation from the first-run Activation Gate.
  if (currentInfo.isValid()) {
    if (!ctx.jwtPayload.has_value()) {
      return makeError(401, "unauthorized", "Authentication required", "Please log in as Administrator to update an active license.");
    }
    if (ctx.effectiveRole != "ADMIN") {
      return makeError(403, "forbidden", "Admin access required", "Only administrators can update active software licenses.");
    }
  }

  std::string licenseKey = body;
  try {
    json parsed = json::parse(body);
    if (parsed.contains("license") && parsed["license"].is_string()) {
      licenseKey = parsed["license"].get<std::string>();
    } else if (parsed.contains("key") && parsed["key"].is_string()) {
      licenseKey = parsed["key"].get<std::string>();
    } else if (parsed.contains("activation_key") && parsed["activation_key"].is_string()) {
      licenseKey = parsed["activation_key"].get<std::string>();
    }
  } catch (...) {}

  std::string error;
  if (!core::LicenseManager::instance().activateLicense(licenseKey, error)) {
    return makeError(400, "invalid_license", "License activation failed", error);
  }

  auto info = core::LicenseManager::instance().getCurrentLicense();
  json resp = {
    {"status", "success"},
    {"message", "License activated successfully"},
    {"license", info.toJson()}
  };
  return ApiResponse{200, resp.dump(), "application/json"};
}

// -----------------------------------------------------------------------
// Quality Control (ISO 15189 Westgard & Levey-Jennings)
// -----------------------------------------------------------------------

ApiResponse ApiRouter::handleGetQcLots(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  std::string testCode = "";
  auto it = ctx.query.find("test_code");
  if (it != ctx.query.end()) testCode = it->second;

  bool onlyActive = false;
  auto itAct = ctx.query.find("only_active");
  if (itAct != ctx.query.end() && (itAct->second == "1" || itAct->second == "true")) {
    onlyActive = true;
  }

  auto lots = database_->getQcLots(testCode, onlyActive);
  json arr = json::array();
  for (const auto &lot : lots) {
    arr.push_back({
      {"id", lot.id},
      {"test_code", lot.testCode},
      {"control_name", lot.controlName},
      {"lot_number", lot.lotNumber},
      {"level", lot.level},
      {"target_mean", lot.targetMean},
      {"target_sd", lot.targetSd},
      {"unit", lot.unit},
      {"expiration_date", lot.expirationDate},
      {"is_active", lot.isActive},
      {"created_at", lot.createdAt},
      {"cv_percent", lot.getCv()}
    });
  }
  return ApiResponse{200, json{{"data", arr}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleCreateQcLot(const RouteContext &ctx,
                                         std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  if (ctx.effectiveRole != "ADMIN" && ctx.effectiveRole != "TECHNICIAN") {
    return makeError(403, "forbidden", "Forbidden", "Only Admin or Technician can configure QC lots.");
  }

  core::QcLot lot;
  lot.testCode = payload["test_code"];
  lot.controlName = payload["control_name"];
  lot.lotNumber = payload["lot_number"];
  try { lot.level = std::stoi(payload["level"]); } catch (...) { lot.level = 1; }
  try { lot.targetMean = std::stod(payload["target_mean"]); } catch (...) { lot.targetMean = 0.0; }
  try { lot.targetSd = std::stod(payload["target_sd"]); } catch (...) { lot.targetSd = 1.0; }
  lot.unit = payload["unit"];
  lot.expirationDate = payload["expiration_date"];
  lot.isActive = true;
  lot.createdAt = static_cast<int64_t>(std::time(nullptr));

  if (lot.testCode.empty() || lot.controlName.empty() || lot.targetSd <= 0.0) {
    return makeError(400, "bad_request", "Invalid QC lot", "test_code, control_name, and valid target_sd are required.");
  }

  int outId = 0;
  if (!database_->createQcLot(lot, outId)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  return ApiResponse{201, json{{"status", "success"}, {"id", outId}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleGetQcRuns(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  int lotId = 0;
  auto it = ctx.query.find("lot_id");
  if (it != ctx.query.end()) {
    try { lotId = std::stoi(it->second); } catch (...) {}
  }
  int limit = 50;
  auto itLim = ctx.query.find("limit");
  if (itLim != ctx.query.end()) {
    try { limit = std::stoi(itLim->second); } catch (...) {}
  }

  auto runs = database_->getQcRuns(lotId, limit);
  json arr = json::array();
  for (const auto &r : runs) {
    arr.push_back({
      {"id", r.id},
      {"lot_id", r.lotId},
      {"value", r.value},
      {"z_score", r.zScore},
      {"status", r.status},
      {"violated_rules", r.violatedRules},
      {"operator", r.operatorUser},
      {"corrective_action", r.correctiveAction},
      {"run_time", r.runTime}
    });
  }
  return ApiResponse{200, json{{"data", arr}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleRecordQcRun(const RouteContext &ctx,
                                         std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  core::QcRun run;
  try { run.lotId = std::stoi(payload["lot_id"]); } catch (...) {}
  try { run.value = std::stod(payload["value"]); } catch (...) {}
  run.operatorUser = payload.count("operator") ? payload["operator"] : ctx.actor;
  run.correctiveAction = payload["corrective_action"];
  run.runTime = static_cast<int64_t>(std::time(nullptr));

  if (run.lotId <= 0) {
    return makeError(400, "bad_request", "Invalid QC Run", "lot_id and measured value are required.");
  }

  int outId = 0;
  if (!database_->recordQcRun(run, outId, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  auto runs = database_->getQcRuns(run.lotId, 100);
  json runData = json::object();
  for (const auto &r : runs) {
    if (r.id == outId) {
      runData = {
        {"id", r.id},
        {"lot_id", r.lotId},
        {"value", r.value},
        {"z_score", r.zScore},
        {"status", r.status},
        {"violated_rules", r.violatedRules},
        {"operator", r.operatorUser},
        {"corrective_action", r.correctiveAction},
        {"run_time", r.runTime}
      };
      break;
    }
  }

  return ApiResponse{201, json{{"status", "success"}, {"id", outId}, {"run", runData}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleRecordQcCapa(const RouteContext &ctx,
                                          std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  const std::string prefix = "/api/v1/qc/runs/";
  const std::string suffix = "/capa";
  size_t pfxLen = prefix.length();
  size_t sfxPos = ctx.path.find(suffix);
  if (sfxPos == std::string::npos || sfxPos <= pfxLen) {
    return makeError(400, "bad_request", "Invalid URL", "Expected /api/v1/qc/runs/:id/capa");
  }
  int runId = 0;
  try { runId = std::stoi(ctx.path.substr(pfxLen, sfxPos - pfxLen)); } catch (...) {}

  std::string action = payload.count("action") ? payload["action"] : payload["corrective_action"];
  if (action.empty()) {
    return makeError(400, "bad_request", "Action required", "CAPA corrective action description is required under ISO 15189.");
  }

  if (!database_->recordQcCorrectiveAction(runId, action, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }
  return ApiResponse{200, json{{"status", "success"}, {"message", "Corrective action recorded"}}.dump(), "application/json"};
}

// -----------------------------------------------------------------------
// Analyzer Interfacing & Staging Queue
// -----------------------------------------------------------------------

ApiResponse ApiRouter::handleGetAnalyzers(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  auto devs = database_->getAnalyzerDevices();
  json arr = json::array();
  for (const auto &d : devs) {
    arr.push_back({
      {"id", d.id},
      {"name", d.name},
      {"model", d.model},
      {"protocol", d.protocol},
      {"connection_type", d.connectionType},
      {"host_ip", d.hostIp},
      {"port", d.port},
      {"com_port", d.comPort},
      {"baud_rate", d.baudRate},
      {"is_enabled", d.isEnabled},
      {"status", d.status},
      {"last_heartbeat", d.lastHeartbeat}
    });
  }
  return ApiResponse{200, json{{"data", arr}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleCreateAnalyzer(const RouteContext &ctx,
                                            std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  if (ctx.effectiveRole != "ADMIN") {
    return makeError(403, "forbidden", "Forbidden", "Only Admin can add analyzer interfaces.");
  }
  core::AnalyzerDevice dev;
  dev.name = payload["name"];
  dev.model = payload["model"];
  dev.protocol = payload.count("protocol") ? payload["protocol"] : "ASTM";
  dev.connectionType = payload.count("connection_type") ? payload["connection_type"] : "TCP";
  dev.hostIp = payload.count("host_ip") ? payload["host_ip"] : "127.0.0.1";
  try { dev.port = std::stoi(payload["port"]); } catch (...) { dev.port = 5100; }
  dev.comPort = payload.count("com_port") ? payload["com_port"] : "COM1";
  try { dev.baudRate = std::stoi(payload["baud_rate"]); } catch (...) { dev.baudRate = 9600; }
  dev.isEnabled = true;
  dev.status = "LISTENING";

  int outId = 0;
  if (!database_->createAnalyzerDevice(dev, outId)) {
    return makeDbErrorResponse(database_->getLastError());
  }
  return ApiResponse{201, json{{"status", "success"}, {"id", outId}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleGetAnalyzerInbox(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  std::string barcode;
  auto it = ctx.query.find("barcode");
  if (it != ctx.query.end()) barcode = it->second;

  auto results = database_->getPendingAnalyzerResults(barcode);
  json arr = json::array();
  for (const auto &r : results) {
    arr.push_back({
      {"id", r.id},
      {"analyzer_name", r.analyzerName},
      {"sample_barcode", r.sampleBarcode},
      {"test_code", r.testCode},
      {"result_value", r.resultValue},
      {"unit", r.unit},
      {"flag", r.flag},
      {"raw_packet", r.rawPacket},
      {"received_at", r.receivedAt},
      {"status", r.status},
      {"order_id", r.orderId}
    });
  }
  return ApiResponse{200, json{{"data", arr}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleSimulateAnalyzerPacket(const RouteContext &ctx,
                                                    std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  std::string analyzer = payload.count("analyzer_name") ? payload["analyzer_name"] : "Mindray BC-5000";
  std::string rawPacket = payload["packet"];
  if (rawPacket.empty()) {
    std::string barcode = payload.count("barcode") ? payload["barcode"] : "SMP-2026-001";
    rawPacket = "H|\\^&|||ISISLAB|||||||P|1\r\n"
                "P|1||||Patient^Sample|||M\r\n"
                "O|1|" + barcode + "||^^^CBC\r\n"
                "R|1|^^^WBC|7.4|10^3/uL||N||F\r\n"
                "R|2|^^^RBC|4.85|10^6/uL||N||F\r\n"
                "R|3|^^^HGB|14.2|g/dL||N||F\r\n"
                "R|4|^^^PLT|245|10^3/uL||N||F\r\n"
                "L|1|N\r\n";
  }

  const int64_t now = static_cast<int64_t>(std::time(nullptr));
  auto staged = core::AstmParser::parseAstmPayload(rawPacket, analyzer, now);

  int count = 0;
  for (const auto &rec : staged) {
    int outId = 0;
    if (database_->stageAnalyzerResult(rec, outId)) {
      count++;
    }
  }

  return ApiResponse{200, json{{"status", "success"}, {"staged_count", count}, {"message", "Simulated analyzer packet received and staged"}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleMatchAnalyzerResult(const RouteContext &ctx,
                                                 std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  const std::string prefix = "/api/v1/analyzers/inbox/";
  const std::string suffix = "/match";
  size_t pfxLen = prefix.length();
  size_t sfxPos = ctx.path.find(suffix);
  if (sfxPos == std::string::npos || sfxPos <= pfxLen) {
    return makeError(400, "bad_request", "Invalid URL", "Expected /api/v1/analyzers/inbox/:id/match");
  }
  int inboxId = 0;
  try { inboxId = std::stoi(ctx.path.substr(pfxLen, sfxPos - pfxLen)); } catch (...) {}

  int orderId = 0;
  try { orderId = std::stoi(payload["order_id"]); } catch (...) {}

  if (inboxId <= 0 || orderId <= 0) {
    return makeError(400, "bad_request", "IDs required", "inbox id and order_id are required.");
  }

  if (!database_->matchAnalyzerResult(inboxId, orderId, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  return ApiResponse{200, json{{"status", "success"}, {"message", "Staged result matched to order"}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleDismissAnalyzerResult(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  const std::string prefix = "/api/v1/analyzers/inbox/";
  const std::string suffix = "/dismiss";
  size_t pfxLen = prefix.length();
  size_t sfxPos = ctx.path.find(suffix);
  if (sfxPos == std::string::npos || sfxPos <= pfxLen) {
    return makeError(400, "bad_request", "Invalid URL", "Expected /api/v1/analyzers/inbox/:id/dismiss");
  }
  int inboxId = 0;
  try { inboxId = std::stoi(ctx.path.substr(pfxLen, sfxPos - pfxLen)); } catch (...) {}

  if (!database_->dismissAnalyzerResult(inboxId, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  return ApiResponse{200, json{{"status", "success"}, {"message", "Staged result dismissed"}}.dump(), "application/json"};
}

// ============================================================================
// B2B Partner & Institutional Client Management Endpoints (ISO 15189)
// ============================================================================
// B2B Partner & Institutional Client Handlers
// ============================================================================

ApiResponse ApiRouter::handleGetB2bClients(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  std::string type = "";
  auto itType = ctx.query.find("type");
  if (itType != ctx.query.end()) type = itType->second;

  bool onlyActive = false;
  auto itActive = ctx.query.find("only_active");
  if (itActive != ctx.query.end() && (itActive->second == "1" || itActive->second == "true")) {
    onlyActive = true;
  }

  auto clients = database_->getB2bClients(type, onlyActive);
  json arr = json::array();
  for (const auto &c : clients) {
    arr.push_back(c.toJson());
  }
  return ApiResponse{200, json{{"data", arr}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleCreateB2bClient(
    const RouteContext &ctx,
    std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  if (!payload.count("name_en") || payload["name_en"].empty()) {
    return makeError(400, "validation_error", "Missing name_en", "Provide English name.");
  }
  if (!payload.count("client_code") || payload["client_code"].empty()) {
    return makeError(400, "validation_error", "Missing client_code", "Provide client code.");
  }

  core::B2bClient client;
  client.setClientCode(payload["client_code"]);
  client.setNameEn(payload["name_en"]);
  client.setNameAr(payload.count("name_ar") ? payload["name_ar"] : payload["name_en"]);
  client.setClientType(payload.count("client_type") ? payload["client_type"] : "CLINIC");
  if (payload.count("contact_person")) client.setContactPerson(payload["contact_person"]);
  if (payload.count("phone")) client.setPhone(payload["phone"]);
  if (payload.count("whatsapp")) client.setWhatsapp(payload["whatsapp"]);
  if (payload.count("email")) client.setEmail(payload["email"]);
  if (payload.count("address")) client.setAddress(payload["address"]);
  if (payload.count("tax_registration")) client.setTaxRegistration(payload["tax_registration"]);
  if (payload.count("pricing_model")) client.setPricingModel(payload["pricing_model"]);
  if (payload.count("default_discount_pct")) {
    try { client.setDefaultDiscountPct(std::stod(payload["default_discount_pct"])); } catch (...) {}
  }
  if (payload.count("default_commission_pct")) {
    try { client.setDefaultCommissionPct(std::stod(payload["default_commission_pct"])); } catch (...) {}
  }
  if (payload.count("credit_limit")) {
    try { client.setCreditLimit(std::stod(payload["credit_limit"])); } catch (...) {}
  }
  if (payload.count("payment_terms")) client.setPaymentTerms(payload["payment_terms"]);
  if (payload.count("notes")) client.setNotes(payload["notes"]);

  int outId = 0;
  if (!database_->addB2bClient(client, outId, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  client.setId(outId);
  return ApiResponse{201, json{{"data", client.toJson()}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleGetB2bClient(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  const std::string prefix = "/api/v1/b2b/clients/";
  if (ctx.path.length() <= prefix.length()) {
    return makeError(400, "bad_request", "Missing client ID in URL", "ID required in path.");
  }
  int clientId = 0;
  try { clientId = std::stoi(ctx.path.substr(prefix.length())); } catch (...) {
    return makeError(400, "bad_request", "Invalid client ID format", "Numeric ID required.");
  }

  auto client = database_->getB2bClient(clientId);
  if (!client) {
    return makeError(404, "not_found", "B2B client not found", "Client ID does not exist.");
  }
  return ApiResponse{200, json{{"data", client->toJson()}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleUpdateB2bClient(
    const RouteContext &ctx,
    std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  const std::string prefix = "/api/v1/b2b/clients/";
  if (ctx.path.length() <= prefix.length()) {
    return makeError(400, "bad_request", "Missing client ID in URL", "ID required in path.");
  }
  int clientId = 0;
  try { clientId = std::stoi(ctx.path.substr(prefix.length())); } catch (...) {
    return makeError(400, "bad_request", "Invalid client ID format", "Numeric ID required.");
  }

  auto existing = database_->getB2bClient(clientId);
  if (!existing) {
    return makeError(404, "not_found", "B2B client not found", "Client ID does not exist.");
  }

  if (payload.count("client_code") && !payload["client_code"].empty()) existing->setClientCode(payload["client_code"]);
  if (payload.count("name_en") && !payload["name_en"].empty()) existing->setNameEn(payload["name_en"]);
  if (payload.count("name_ar") && !payload["name_ar"].empty()) existing->setNameAr(payload["name_ar"]);
  if (payload.count("client_type") && !payload["client_type"].empty()) existing->setClientType(payload["client_type"]);
  if (payload.count("contact_person")) existing->setContactPerson(payload["contact_person"]);
  if (payload.count("phone")) existing->setPhone(payload["phone"]);
  if (payload.count("whatsapp")) existing->setWhatsapp(payload["whatsapp"]);
  if (payload.count("email")) existing->setEmail(payload["email"]);
  if (payload.count("address")) existing->setAddress(payload["address"]);
  if (payload.count("tax_registration")) existing->setTaxRegistration(payload["tax_registration"]);
  if (payload.count("pricing_model")) existing->setPricingModel(payload["pricing_model"]);
  if (payload.count("default_discount_pct")) {
    try { existing->setDefaultDiscountPct(std::stod(payload["default_discount_pct"])); } catch (...) {}
  }
  if (payload.count("default_commission_pct")) {
    try { existing->setDefaultCommissionPct(std::stod(payload["default_commission_pct"])); } catch (...) {}
  }
  if (payload.count("credit_limit")) {
    try { existing->setCreditLimit(std::stod(payload["credit_limit"])); } catch (...) {}
  }
  if (payload.count("payment_terms")) existing->setPaymentTerms(payload["payment_terms"]);
  if (payload.count("notes")) existing->setNotes(payload["notes"]);
  if (payload.count("is_active")) {
    existing->setIsActive(payload["is_active"] == "1" || payload["is_active"] == "true");
  }

  if (!database_->updateB2bClient(*existing, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  return ApiResponse{200, json{{"status", "success"}, {"data", existing->toJson()}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleDeleteB2bClient(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  const std::string prefix = "/api/v1/b2b/clients/";
  if (ctx.path.length() <= prefix.length()) {
    return makeError(400, "bad_request", "Missing client ID in URL", "ID required in path.");
  }
  int clientId = 0;
  try { clientId = std::stoi(ctx.path.substr(prefix.length())); } catch (...) {
    return makeError(400, "bad_request", "Invalid client ID format", "Numeric ID required.");
  }

  if (!database_->deleteB2bClient(clientId, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  return ApiResponse{200, json{{"status", "success"}, {"message", "Client deactivated"}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleGetB2bPriceRules(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  const std::string prefix = "/api/v1/b2b/clients/";
  const std::string suffix = "/price-rules";
  size_t sfxPos = ctx.path.find(suffix);
  if (sfxPos == std::string::npos || sfxPos <= prefix.length()) {
    return makeError(400, "bad_request", "Invalid URL format", "Could not parse client ID from path.");
  }
  int clientId = 0;
  try { clientId = std::stoi(ctx.path.substr(prefix.length(), sfxPos - prefix.length())); } catch (...) {
    return makeError(400, "bad_request", "Invalid client ID format", "Numeric ID required.");
  }

  auto rules = database_->getB2bPriceRules(clientId);
  json arr = json::array();
  for (const auto &r : rules) {
    arr.push_back(r.toJson());
  }
  return ApiResponse{200, json{{"data", arr}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleUpdateB2bPriceRules(const RouteContext &ctx, const std::string &body) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  const std::string prefix = "/api/v1/b2b/clients/";
  const std::string suffix = "/price-rules";
  size_t sfxPos = ctx.path.find(suffix);
  if (sfxPos == std::string::npos || sfxPos <= prefix.length()) {
    return makeError(400, "bad_request", "Invalid URL format", "Could not parse client ID from path.");
  }
  int clientId = 0;
  try { clientId = std::stoi(ctx.path.substr(prefix.length(), sfxPos - prefix.length())); } catch (...) {
    return makeError(400, "bad_request", "Invalid client ID format", "Numeric ID required.");
  }

  try {
    json parsed = json::parse(body);
    if (parsed.is_array()) {
      for (const auto &item : parsed) {
        core::B2bPriceRule rule = core::B2bPriceRule::fromJson(item);
        rule.setB2bClientId(clientId);
        database_->setB2bPriceRule(rule, ctx.actor);
      }
    } else if (parsed.is_object()) {
      core::B2bPriceRule rule = core::B2bPriceRule::fromJson(parsed);
      rule.setB2bClientId(clientId);
      database_->setB2bPriceRule(rule, ctx.actor);
    }
  } catch (const std::exception &e) {
    return makeError(400, "invalid_json", "Failed to parse price rules body", e.what());
  }

  return ApiResponse{200, json{{"status", "success"}, {"message", "Price rules updated"}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleCalculateB2bPricing(
    const RouteContext &ctx,
    std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  int clientId = 0;
  if (payload.count("b2b_client_id")) {
    try { clientId = std::stoi(payload["b2b_client_id"]); } catch (...) {}
  }

  std::vector<int> testDefIds;
  if (payload.count("test_ids") && !payload["test_ids"].empty()) {
    std::stringstream ss(payload["test_ids"]);
    std::string item;
    while (std::getline(ss, item, ',')) {
      try { if (!item.empty()) testDefIds.push_back(std::stoi(item)); } catch (...) {}
    }
  }

  std::vector<int> profileIds;
  if (payload.count("profile_ids") && !payload["profile_ids"].empty()) {
    std::stringstream ss(payload["profile_ids"]);
    std::string item;
    while (std::getline(ss, item, ',')) {
      try { if (!item.empty()) profileIds.push_back(std::stoi(item)); } catch (...) {}
    }
  }

  auto res = database_->calculateB2bPricing(clientId, testDefIds, profileIds);

  return ApiResponse{
      200,
      json{{"total_standard_price", res.totalStandardPrice},
           {"total_contract_price", res.totalContractPrice},
           {"total_discount_amount", res.totalDiscountAmount},
           {"total_commission_amount", res.totalCommissionAmount},
           {"pricing_model", res.pricingModel}}
          .dump(),
      "application/json"};
}

ApiResponse ApiRouter::handleGetB2bTransactions(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  const std::string prefix = "/api/v1/b2b/clients/";
  const std::string suffix = "/transactions";
  size_t sfxPos = ctx.path.find(suffix);
  if (sfxPos == std::string::npos || sfxPos <= prefix.length()) {
    return makeError(400, "bad_request", "Invalid URL format", "Could not parse client ID from path.");
  }
  int clientId = 0;
  try { clientId = std::stoi(ctx.path.substr(prefix.length(), sfxPos - prefix.length())); } catch (...) {
    return makeError(400, "bad_request", "Invalid client ID format", "Numeric ID required.");
  }

  int64_t fromTs = 0;
  if (ctx.query.count("from")) {
    try { fromTs = std::stoll(ctx.query.at("from")); } catch (...) {}
  }
  int64_t toTs = 0;
  if (ctx.query.count("to")) {
    try { toTs = std::stoll(ctx.query.at("to")); } catch (...) {}
  }
  int limit = 100;
  if (ctx.query.count("limit")) {
    try { limit = std::stoi(ctx.query.at("limit")); } catch (...) {}
  }

  auto txs = database_->getB2bTransactions(clientId, fromTs, toTs, limit);
  json arr = json::array();
  for (const auto &t : txs) {
    arr.push_back(t.toJson());
  }

  auto client = database_->getB2bClient(clientId);
  double currentBalance = client ? client->getCurrentBalance() : 0.0;

  return ApiResponse{200, json{{"data", arr}, {"current_balance", currentBalance}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleCreateB2bPayment(
    const RouteContext &ctx,
    std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  const std::string prefix = "/api/v1/b2b/clients/";
  const std::string suffix = "/payments";
  size_t sfxPos = ctx.path.find(suffix);
  if (sfxPos == std::string::npos || sfxPos <= prefix.length()) {
    return makeError(400, "bad_request", "Invalid URL format", "Could not parse client ID from path.");
  }
  int clientId = 0;
  try { clientId = std::stoi(ctx.path.substr(prefix.length(), sfxPos - prefix.length())); } catch (...) {
    return makeError(400, "bad_request", "Invalid client ID format", "Numeric ID required.");
  }

  double amount = 0.0;
  if (payload.count("amount")) {
    try { amount = std::stod(payload["amount"]); } catch (...) {}
  }
  if (amount <= 0.0) {
    return makeError(400, "validation_error", "Invalid amount", "Provide positive payment amount.");
  }

  std::string txType = payload.count("type") ? payload["type"] : "PAYMENT_RECEIVED";
  core::B2bTransaction tx;
  tx.setB2bClientId(clientId);
  tx.setTransactionType(txType);
  if (txType == "PAYMENT_RECEIVED") {
    tx.setCredit(amount);
  } else if (txType == "COMMISSION_PAYOUT") {
    tx.setDebit(amount);
  } else {
    tx.setCredit(amount);
  }
  if (payload.count("payment_method")) tx.setPaymentMethod(payload["payment_method"]);
  if (payload.count("reference_no")) tx.setReferenceNo(payload["reference_no"]);
  if (payload.count("notes")) tx.setNotes(payload["notes"]);

  int outId = 0;
  if (!database_->addB2bTransaction(tx, outId, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  auto client = database_->getB2bClient(clientId);
  return ApiResponse{
      201,
      json{{"status", "success"},
           {"transaction_id", tx.getTransactionId()},
           {"current_balance", client ? client->getCurrentBalance() : 0.0}}
          .dump(),
      "application/json"};
}

ApiResponse ApiRouter::handleGetHomeVisits(const RouteContext &ctx) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  std::string date = "";
  if (ctx.query.count("date")) date = ctx.query.at("date");
  std::string status = "";
  if (ctx.query.count("status")) status = ctx.query.at("status");

  auto visits = database_->getHomeVisitBookings(date, status);
  json arr = json::array();
  for (const auto &v : visits) {
    arr.push_back(v.toJson());
  }
  return ApiResponse{200, json{{"data", arr}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleCreateHomeVisit(
    const RouteContext &ctx,
    std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  if (!payload.count("patient_name") || payload["patient_name"].empty()) {
    return makeError(400, "validation_error", "Missing patient_name", "Patient name is required.");
  }
  if (!payload.count("patient_phone") || payload["patient_phone"].empty()) {
    return makeError(400, "validation_error", "Missing patient_phone", "Patient phone is required.");
  }
  if (!payload.count("patient_address") || payload["patient_address"].empty()) {
    return makeError(400, "validation_error", "Missing patient_address", "Patient address is required.");
  }
  if (!payload.count("scheduled_date") || payload["scheduled_date"].empty()) {
    return makeError(400, "validation_error", "Missing scheduled_date", "Scheduled date is required.");
  }

  core::HomeVisitBooking booking;
  booking.setPatientName(payload["patient_name"]);
  booking.setPatientPhone(payload["patient_phone"]);
  booking.setPatientAddress(payload["patient_address"]);
  booking.setScheduledDate(payload["scheduled_date"]);
  if (payload.count("landmark")) booking.setLandmark(payload["landmark"]);
  if (payload.count("scheduled_time_slot")) booking.setScheduledTimeSlot(payload["scheduled_time_slot"]);
  if (payload.count("requested_tests")) booking.setRequestedTests(payload["requested_tests"]);
  if (payload.count("assigned_phlebotomist")) booking.setAssignedPhlebotomist(payload["assigned_phlebotomist"]);
  if (payload.count("visit_fee")) {
    try { booking.setVisitFee(std::stod(payload["visit_fee"])); } catch (...) {}
  }
  if (payload.count("notes")) booking.setNotes(payload["notes"]);

  int outId = 0;
  if (!database_->addHomeVisitBooking(booking, outId, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  booking.setId(outId);
  return ApiResponse{201, json{{"data", booking.toJson()}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleUpdateHomeVisit(
    const RouteContext &ctx,
    std::unordered_map<std::string, std::string> &payload) const {
  if (!ctx.jwtPayload.has_value()) {
    return makeError(401, "unauthorized", "Unauthorized", "Please authenticate.");
  }
  const std::string prefix = "/api/v1/b2b/home-visits/";
  if (ctx.path.length() <= prefix.length()) {
    return makeError(400, "bad_request", "Missing visit ID in URL", "Visit ID required in path.");
  }
  int visitId = 0;
  try { visitId = std::stoi(ctx.path.substr(prefix.length())); } catch (...) {
    return makeError(400, "bad_request", "Invalid visit ID format", "Numeric ID required.");
  }

  auto existing = database_->getHomeVisitBooking(visitId);
  if (!existing) {
    return makeError(404, "not_found", "Home visit not found", "Visit ID does not exist.");
  }

  if (payload.count("patient_name") && !payload["patient_name"].empty()) existing->setPatientName(payload["patient_name"]);
  if (payload.count("patient_phone") && !payload["patient_phone"].empty()) existing->setPatientPhone(payload["patient_phone"]);
  if (payload.count("patient_address") && !payload["patient_address"].empty()) existing->setPatientAddress(payload["patient_address"]);
  if (payload.count("landmark")) existing->setLandmark(payload["landmark"]);
  if (payload.count("scheduled_date") && !payload["scheduled_date"].empty()) existing->setScheduledDate(payload["scheduled_date"]);
  if (payload.count("scheduled_time_slot")) existing->setScheduledTimeSlot(payload["scheduled_time_slot"]);
  if (payload.count("requested_tests")) existing->setRequestedTests(payload["requested_tests"]);
  if (payload.count("assigned_phlebotomist")) existing->setAssignedPhlebotomist(payload["assigned_phlebotomist"]);
  if (payload.count("visit_fee")) {
    try { existing->setVisitFee(std::stod(payload["visit_fee"])); } catch (...) {}
  }
  if (payload.count("status") && !payload["status"].empty()) existing->setStatus(payload["status"]);
  if (payload.count("order_id")) existing->setOrderId(payload["order_id"]);
  if (payload.count("notes")) existing->setNotes(payload["notes"]);

  if (!database_->updateHomeVisitBooking(*existing, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  return ApiResponse{200, json{{"status", "success"}, {"data", existing->toJson()}}.dump(), "application/json"};
}

} // namespace api
} // namespace opensylab


