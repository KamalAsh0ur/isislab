#include "api/ApiServer.h"
#include "utils/Fhir.h"
#include "utils/Hl7.h"
#include "utils/Logger.h"
#include <algorithm>
#include <arpa/inet.h>
#include <cctype>
#include <cerrno>
#include <cstring>
#include <ctime>
#include <fstream>
#include <mutex>
#include <netinet/in.h>
#include <nlohmann/json.hpp>
#include <sstream>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/time.h>
#include <thread>
#include <unistd.h>
#include <unordered_set>
using json = nlohmann::json;

namespace opensylab {
namespace api {
namespace {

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

  // Load JWT secret from environment variable (REQUIRED).
  const char *envSecret = std::getenv("OPENSYLAB_JWT_SECRET");
  if (envSecret == nullptr || std::strlen(envSecret) < 32) {
    throw std::runtime_error(
        "OPENSYLAB_JWT_SECRET is not set or too short (min 32 chars). "
        "Set the environment variable before starting. "
        "Generate with: openssl rand -hex 32");
  }
  jwtConfig.secret = envSecret;

  jwtConfig.expirationMinutes = 60;
  jwtConfig.issuer = "opensylab";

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
      {"status", order.getStatusString()},
      {"priority", order.getPriorityString()},
      {"requested_date", static_cast<long long>(order.getRequestedDate())},
      {"completed_date", static_cast<long long>(order.getCompletedDate())},
      {"requested_by", order.getRequestedBy()},
      {"notes", order.getNotes()}}
      .dump();
}

std::string ApiRouter::resultToJson(const core::TestResult &result,
                                    const std::string &orderIdStr) {
  return json{
      {"id", result.getId()},
      {"result_id", result.getResultId()},
      {"order_id",
       orderIdStr.empty() ? std::to_string(result.getOrderId()) : orderIdStr},
      {"test_definition_id", result.getTestDefinitionId()},
      {"test_parameter", result.getTestParameter()},
      {"value", result.getValue()},
      {"unit", result.getUnit()},
      {"reference_range", result.getReferenceRange()},
      {"reference_low", result.getReferenceLow()},
      {"reference_high", result.getReferenceHigh()},
      {"status", result.getStatusString()},
      {"flag", result.getFlagString()},
      {"measured_date", static_cast<long long>(result.getMeasuredDate())},
      {"measured_by", result.getMeasuredBy()},
      {"comment", result.getComment()},
      {"reviewed_date", static_cast<long long>(result.getReviewedDate())},
      {"reviewed_by", result.getReviewedBy()},
      {"validated_date", static_cast<long long>(result.getValidatedDate())},
      {"validated_by", result.getValidatedBy()},
      {"released_date", static_cast<long long>(result.getReleasedDate())},
      {"released_by", result.getReleasedBy()}}
      .dump();
}

std::string userToJson(const core::User &user) {
  return json{{"id", user.getId()},
              {"username", user.getUsername()},
              {"role", user.getRoleString()},
              {"active", user.isActive()},
              {"must_change_password", user.mustChangePassword()},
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
        {"must_change_password", user->mustChangePassword()}}},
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

  // Validate JWT token
  return jwtAuth_->validateToken(token);
}

ApiResponse ApiRouter::handleHealth() const {
  return ApiResponse{
      200, json{{"status", "ok"}, {"service", "opensylab-lims"}}.dump(),
      "application/json"};
}

ApiResponse ApiRouter::handleOpenApiSpec() const {
  static constexpr const char *kSpecPaths[] = {
      "docs/openapi.yaml",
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

ApiResponse ApiRouter::handleGenerateBarcode(const RouteContext &ctx) const {
  auto now = std::time(nullptr);
  std::tm* tm_info = std::localtime(&now);
  char buf[32];
  std::strftime(buf, sizeof(buf), "SMPL-%y%m%d%H%M%S", tm_info);
  
  // Append 4 random hex digits to avoid collisions in same second
  int random_part = std::rand() % 0x10000;
  char full_buf[64];
  std::snprintf(full_buf, sizeof(full_buf), "%s-%04X", buf, random_part);
  
  std::string barcode(full_buf);
  
  return ApiResponse{200, "{\"data\":{\"barcode\":\"" + barcode + "\"}}", "application/json"};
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
  auto order = database_->getOrderByOrderId(orderId);
  if (database_->hasError()) {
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
  std::optional<int> dbLimit =
      hasMemFilter ? std::make_optional(kMemFilterFetchCap) : limit;
  std::optional<int> dbOffset = hasMemFilter ? std::make_optional(0) : offset;
  if (orderIt != ctx.query.end()) {
    int orderId = 0;
    if (!parseIntValue(orderIt->second, orderId) || orderId <= 0) {
      return makeError(400, "validation_error", "Invalid order_id",
                       "Provide numeric order_id.");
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

  {
    std::string oidStr;
    auto parentOrder = database_->getOrder(result->getOrderId());
    if (parentOrder) {
      oidStr = parentOrder->getOrderId();
    }
    return ApiResponse{200,
                       "{\"data\":" + resultToJson(*result, oidStr) + "}",
                       "application/json"};
  }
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
  if (payload.find("test_parameter") == payload.end() ||
      payload["test_parameter"].empty()) {
    return makeError(400, "validation_error", "Missing test_parameter",
                     "Provide test_parameter in request body.");
  }
  if (payload.find("value") == payload.end() || payload["value"].empty()) {
    return makeError(400, "validation_error", "Missing value",
                     "Provide value in request body.");
  }
  if (payload.find("unit") == payload.end() || payload["unit"].empty()) {
    return makeError(400, "validation_error", "Missing unit",
                     "Provide unit in request body.");
  }

  int orderId = 0;
  if (!parseIntValue(payload["order_id"], orderId) || orderId <= 0) {
    return makeError(400, "validation_error", "Invalid order_id",
                     "Provide numeric order_id.");
  }
  // Validate order exists and has active status (orderId is the numeric PK)
  auto orderRef = database_->getOrder(orderId);
  if (!orderRef) {
    return makeError(422, "unprocessable_entity", "Order not found",
                     "Provide the numeric order id (orders.id, not the "
                     "order_id string).");
  }
  {
    auto orderStatus = orderRef->getStatus();
    if (orderStatus != core::Order::Status::IN_PROGRESS &&
        orderStatus != core::Order::Status::COMPLETED) {
      return makeError(
          409, "conflict", "Order not active",
          "Results can only be added to IN_PROGRESS or COMPLETED orders.");
    }
  }

  // Validate required field lengths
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
  result.setValue(payload["value"]);
  result.setUnit(payload["unit"]);
  auto refRangeIt = payload.find("reference_range");
  if (refRangeIt != payload.end()) {
    // Validate reference_range length if provided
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
  // Validate that reference_high > reference_low when both are provided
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
    // Validate measured_by length if provided
    if (!measuredByIt->second.empty() &&
        !validateStringLength(measuredByIt->second, 1, 255, validationError)) {
      return makeError(400, "validation_error", "Invalid measured_by",
                       validationError);
    }
    result.setMeasuredBy(measuredByIt->second);
  }
  auto commentIt = payload.find("comment");
  if (commentIt != payload.end()) {
    // Validate comment length if provided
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
  database_->clearError(); // Read-back failure is non-fatal; fall back to
                           // in-memory object
  const core::TestResult &responseResult = created ? *created : result;
  {
    std::string oidStr;
    auto parentOrder = database_->getOrder(responseResult.getOrderId());
    if (parentOrder) {
      oidStr = parentOrder->getOrderId();
    }
    return ApiResponse{
        201, "{\"data\":" + resultToJson(responseResult, oidStr) + "}",
        "application/json"};
  }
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
  auto existing = database_->getOrderByOrderId(orderId);
  if (database_->hasError()) {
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

  if (!database_->updateOrder(updated, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }
  auto refreshedOrder = database_->getOrderByOrderId(updated.getOrderId());
  const core::Order &rspOrder = refreshedOrder ? *refreshedOrder : updated;
  return ApiResponse{200, "{\"data\":" + orderToJson(rspOrder) + "}",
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

  // Immutability guard: VALIDATED and REJECTED results cannot be edited
  {
    const auto s = existing->getStatus();
    if (s == core::TestResult::Status::VALIDATED ||
        s == core::TestResult::Status::REJECTED) {
      return makeError(
          409, "conflict", "Result is immutable",
          "VALIDATED and REJECTED results cannot be edited (ISO 15189).");
    }
  }

  auto idIt = payload.find("result_id");
  if (idIt != payload.end() && idIt->second != resultId) {
    return makeError(409, "conflict", "result_id mismatch",
                     "result_id in body must match URL.");
  }
  auto paramIt = payload.find("test_parameter");
  if (paramIt == payload.end() || paramIt->second.empty()) {
    return makeError(400, "validation_error", "Missing test_parameter",
                     "Provide test_parameter in request body.");
  }
  auto valueIt = payload.find("value");
  if (valueIt == payload.end() || valueIt->second.empty()) {
    return makeError(400, "validation_error", "Missing value",
                     "Provide value in request body.");
  }
  auto unitIt = payload.find("unit");
  if (unitIt == payload.end() || unitIt->second.empty()) {
    return makeError(400, "validation_error", "Missing unit",
                     "Provide unit in request body.");
  }

  // Validate required field lengths
  std::string validationError;
  if (!validateStringLength(paramIt->second, 1, 255, validationError)) {
    return makeError(400, "validation_error", "Invalid test_parameter",
                     validationError);
  }
  if (!validateStringLength(valueIt->second, 1, 255, validationError)) {
    return makeError(400, "validation_error", "Invalid value",
                     validationError);
  }
  if (!validateStringLength(unitIt->second, 1, 255, validationError)) {
    return makeError(400, "validation_error", "Invalid unit",
                     validationError);
  }

  core::TestResult updated = *existing;
  updated.setResultId(resultId);
  updated.setTestParameter(paramIt->second);
  updated.setValue(valueIt->second);
  updated.setUnit(unitIt->second);
  auto orderIt = payload.find("order_id");
  if (orderIt != payload.end() && !orderIt->second.empty()) {
    int orderId = 0;
    if (!parseIntValue(orderIt->second, orderId) || orderId <= 0) {
      return makeError(400, "validation_error", "Invalid order_id",
                       "Provide numeric order_id.");
    }
    if (!database_->getOrder(orderId)) {
      return makeError(422, "validation_error", "Unknown order_id",
                       "The provided order_id does not exist.");
    }
    updated.setOrderId(orderId);
  }
  auto refRangeIt = payload.find("reference_range");
  if (refRangeIt != payload.end()) {
    // Validate reference_range length if provided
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
  // Validate that reference_high > reference_low (check final state if
  // either was updated)
  if (updatedRefLow || updatedRefHigh) {
    double finalRefLow = updated.getReferenceLow();
    double finalRefHigh = updated.getReferenceHigh();
    // Only validate if both have non-zero values
    if (finalRefLow != 0.0 && finalRefHigh != 0.0 &&
        finalRefHigh <= finalRefLow) {
      return makeError(400, "validation_error", "Invalid reference range",
                       "reference_high must be greater than reference_low.");
    }
  }
  auto statusIt = payload.find("status");
  if (statusIt != payload.end() && !statusIt->second.empty()) {
    try {
      const auto newStatus =
          core::TestResult::stringToStatus(statusIt->second);
      // Enforce terminal-state rule: REJECTED results cannot be
      // re-validated
      static const std::unordered_map<std::string, std::vector<std::string>>
          kResultTrans = {
              {"PENDING", {"ENTERED", "REJECTED"}},
              {"ENTERED", {"VALIDATED", "REJECTED", "REPEATED"}},
              {"VALIDATED", {}},
              {"REPEATED", {"ENTERED", "VALIDATED", "REJECTED"}},
              {"REJECTED", {}}, // terminal â€” no transitions allowed
          };
      const std::string cs = existing->getStatusString();
      const std::string ns = core::TestResult::statusToString(newStatus);
      const auto ti = kResultTrans.find(cs);
      if (ti == kResultTrans.end()) {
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
      // ISO 15189 Â§5.8: only ADMIN may release (VALIDATE) results â€”
      // prevents a technician from self-validating their own measurements.
      if (ns == "VALIDATED" && ctx.effectiveRole != "ADMIN") {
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
    // Validate measured_by length if provided
    if (!measuredByIt->second.empty() &&
        !validateStringLength(measuredByIt->second, 1, 255, validationError)) {
      return makeError(400, "validation_error", "Invalid measured_by",
                       validationError);
    }
    updated.setMeasuredBy(measuredByIt->second);
  }
  auto commentIt = payload.find("comment");
  if (commentIt != payload.end()) {
    // Validate comment length if provided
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
  {
    std::string oidStr;
    auto parentOrder = database_->getOrder(rspResult.getOrderId());
    if (parentOrder) {
      oidStr = parentOrder->getOrderId();
    }
    return ApiResponse{200,
                       "{\"data\":" + resultToJson(rspResult, oidStr) + "}",
                       "application/json"};
  }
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
  auto existing = database_->getOrderByOrderId(orderId);
  if (database_->hasError()) {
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
      if (rs != core::TestResult::Status::VALIDATED &&
          rs != core::TestResult::Status::REJECTED) {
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
    if (s == core::TestResult::Status::REJECTED) {
      // REJECTED = already soft-deleted; return 204 to make DELETE
      // idempotent
      return ApiResponse{204, "", "application/json"};
    }
    if (s == core::TestResult::Status::VALIDATED) {
      return makeError(409, "conflict", "Result cannot be deleted",
                       "VALIDATED results are immutable (ISO 15189).");
    }
  }

  if (!database_->deleteTestResult(existing->getId(), ctx.actor)) {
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

  if (!authenticated) {
    return makeError(401, "unauthorized", "Invalid API credentials",
                     "Provide X-API-Key or Authorization: Bearer <token>.");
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
  // Exceptions: own password change, MFA enrollment, MFA disable
  if (!isGet && (effectiveRole == "VIEWER" || effectiveRole == "CUSTOM") &&
      !(isPut && path == "/api/v1/users/me/password") &&
      !(isPost && path == "/api/v1/auth/mfa/enroll") &&
      !(isPost && path == "/api/v1/auth/mfa/verify-enrollment") &&
      !(isDelete && path == "/api/v1/auth/mfa")) {
    return makeError(
        403, "forbidden", "Insufficient permissions",
        "VIEWER and CUSTOM roles cannot create, update, or delete records.");
  }

  // must_change_password enforcement: block all mutation paths until password
  // is changed
  if (jwtPayload.has_value() && !isGet &&
      !(isPut && path == "/api/v1/users/me/password") &&
      !(isPost && path == "/api/v1/auth/mfa/enroll") &&
      !(isPost && path == "/api/v1/auth/mfa/verify-enrollment") &&
      !(isDelete && path == "/api/v1/auth/mfa")) {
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

  if ((isPost || isPut) && path.rfind("/api/v1/users", 0) != 0 &&
      path != "/api/v1/hl7/import" && path != "/api/v1/fhir/import") {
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
    std::unordered_map<std::string, std::string> payload;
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

    
    if (path == "/api/v1/reports" && isPost) {
      return handleCreateReport(ctx, payload);
    }
    
    if (path == "/api/v1/inventory" && isPost) {
      return handleCreateInventory(ctx, payload);
    }
    if (path.starts_with("/api/v1/inventory/") && isPut) {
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
  }

  // DELETE endpoints
  if (isDelete) {
    if (path.rfind("/api/v1/samples/", 0) == 0) {
      return handleDeleteSample(ctx);
    }

    if (path.rfind("/api/v1/orders/", 0) == 0) {
      return handleDeleteOrder(ctx);
    }

    if (path.rfind("/api/v1/results/", 0) == 0) {
      return handleDeleteResult(ctx);
    }

    // Don't return 404 here for /api/v1/users/ â€” that handler comes after this
    // block
    if (path.rfind("/api/v1/users/", 0) != 0) {
      return makeError(404, "not_found", "Endpoint not found",
                       "Check the requested path.");
    }
  }

  // Allow user management and HL7/FHIR import endpoints to proceed â€”
  // they are handled later in the routing logic
  if (!isGet &&
      !(path.rfind("/api/v1/users", 0) == 0 && (isPost || isPut || isDelete)) &&
      !(path.rfind("/api/v1/patients", 0) == 0 && (isPost || isPut)) &&
      !(path.rfind("/api/v1/visits", 0) == 0 && (isPost || isPut)) &&
      !(path.rfind("/api/v1/catalog", 0) == 0 && (isPost || isPut)) &&
      !(path.rfind("/api/v1/invoices", 0) == 0 && (isPost || isPut)) &&
      path != "/api/v1/hl7/import" && path != "/api/v1/fhir/import") {
    return makeError(405, "validation_error", "Method not allowed",
                     "Use POST/PUT/DELETE for write endpoints.");
  }

  
  if (path == "/api/v1/reports") {
    return handleListReports(ctx);
  }
  if (path.starts_with("/api/v1/reports/")) {
    return handleGetReport(ctx);
  }
  if (path.starts_with("/api/v1/entities/") && path.ends_with("/reports")) {
    return handleListReportsByEntity(ctx);
  }
  
  if (path == "/api/v1/inventory" && isGet) {
    return handleListInventory(ctx);
  }
  if (path.starts_with("/api/v1/inventory/") && isDelete) {
    return handleDeleteInventory(ctx);
  }
if (path == "/api/v1/system/backup") {
    return handleSystemBackup(ctx);
  }
if (path == "/api/v1/samples") {
    return handleListSamples(ctx);
  }

  if (path == "/api/v1/samples/generate-barcode") {
    return handleGenerateBarcode(ctx);
  }

  if (path.rfind("/api/v1/samples/", 0) == 0) {
    return handleGetSample(ctx);
  }

  if (path == "/api/v1/orders") {
    return handleListOrders(ctx);
  }

  if (path.rfind("/api/v1/orders/", 0) == 0) {
    return handleGetOrder(ctx);
  }

  if (path == "/api/v1/results") {
    return handleListResults(ctx);
  }

  if (path.rfind("/api/v1/results/", 0) == 0) {
    return handleGetResult(ctx);
  }

  if (path == "/api/v1/patients") {
    return handleListPatients(ctx);
  }

  if (path.rfind("/api/v1/patients/", 0) == 0) {
    return handleGetPatient(ctx);
  }

  if (path == "/api/v1/visits") {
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

  if (path.rfind("/api/v1/invoices/", 0) == 0) {
    return handleGetInvoice(ctx);
  }

  // GET /api/v1/results
  if (path == "/api/v1/results" && isGet) {
    return handleListResults(ctx);
  }

  // POST /api/v1/results
  if (path == "/api/v1/results" && isPost) {
    return handleCreateResult(ctx, payload);
  }

  // POST /api/v1/results/:id/review
  if (isPost && path.rfind("/api/v1/results/", 0) == 0 &&
      path.find("/review") != std::string::npos) {
    return handleReviewResult(ctx);
  }

  // POST /api/v1/results/:id/validate
  if (isPost && path.rfind("/api/v1/results/", 0) == 0 &&
      path.find("/validate") != std::string::npos) {
    return handleValidateResult(ctx);
  }

  // POST /api/v1/results/:id/release
  if (isPost && path.rfind("/api/v1/results/", 0) == 0 &&
      path.find("/release") != std::string::npos) {
    return handleReleaseResult(ctx);
  }

  // POST /api/v1/results/:id/correct
  if (isPost && path.rfind("/api/v1/results/", 0) == 0 &&
      path.find("/correct") != std::string::npos) {
    return handleCorrectResult(ctx, payload);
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
    if (!userIdStr.empty() && userIdStr != "me" && userIdStr != "me/password") {
      return handleUpdateUser(ctx);
    }
  }

  // PUT /api/v1/users/me/password - Change own password
  if (path == "/api/v1/users/me/password" && isPut) {
    return handleChangeOwnPassword(ctx);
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

ApiServer::ApiServer(std::shared_ptr<db::IDatabase> database, int port)
    : database_(std::move(database)), router_(database_), port_(port),
      serverFd_(-1), running_(false), tlsContext_(nullptr), tlsEnabled_(false) {
  // CORS-Origin einmalig lesen (verhindert doppeltes getenv in TLS + Plain)
  const char *cors = std::getenv("OPENSYLAB_CORS_ORIGIN");
  corsOrigin_ = (cors && *cors) ? std::string(cors) : "http://localhost:5173";
  const std::string trim_cors =
      corsOrigin_.substr(corsOrigin_.find_first_not_of(" \t"));
  corsOrigin_ = trim_cors.substr(0, trim_cors.find_last_not_of(" \t") + 1);
  // Strip CR/LF to prevent HTTP response splitting via the CORS origin header.
  corsOrigin_.erase(
      std::remove_if(corsOrigin_.begin(), corsOrigin_.end(),
                     [](unsigned char c) { return c < 0x20 || c > 0x7E; }),
      corsOrigin_.end());

  // JWT-Secret-Validierung
  const char *jwtSecret = std::getenv("OPENSYLAB_JWT_SECRET");
  if (!jwtSecret || std::string(jwtSecret).find("dev") != std::string::npos ||
      std::string(jwtSecret).find("change") != std::string::npos ||
      std::string(jwtSecret).length() < 32) {
    LOG_WARN("[SECURITY WARNING] Unsicheres oder fehlendes JWT-Secret. "
             "Setze OPENSYLAB_JWT_SECRET (min. 32 Zeichen) fuer Produktion!");
  }
}

ApiServer::~ApiServer() {
  running_ = false;
  if (serverFd_ >= 0) {
    shutdown(serverFd_, SHUT_RDWR);
    close(serverFd_);
    serverFd_ = -1;
  }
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
  setsockopt(serverFd_, SOL_SOCKET, SO_REUSEADDR, &opt, sizeof(opt));

  sockaddr_in addr{};
  addr.sin_family = AF_INET;
  addr.sin_addr.s_addr = INADDR_ANY;
  addr.sin_port = htons(static_cast<uint16_t>(port_));

  if (bind(serverFd_, reinterpret_cast<sockaddr *>(&addr), sizeof(addr)) < 0) {
    close(serverFd_);
    serverFd_ = -1;
    return false;
  }

  if (listen(serverFd_, 10) < 0) {
    close(serverFd_);
    serverFd_ = -1;
    return false;
  }

  return true;
}

bool ApiServer::run() {
  if (running_) {
    return false;
  }
  if (!bindAndListen()) {
    if (serverFd_ >= 0) {
      close(serverFd_);
      serverFd_ = -1;
    }
    return false;
  }

  running_ = true;
  serveLoop();
  return true;
}

void ApiServer::stop() {
  running_ = false;
  if (serverFd_ >= 0) {
    // shutdown() unblocks the accept() call in serveLoop() without data loss
    shutdown(serverFd_, SHUT_RDWR);
    close(serverFd_);
    serverFd_ = -1;
  }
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
    // must undo the reservation immediately â€” no TOCTOU window.
    const int prev = activeConnections_.fetch_add(1, std::memory_order_seq_cst);
    if (prev >= kMaxThreads) {
      activeConnections_.fetch_sub(1, std::memory_order_seq_cst);
      const std::string busy = "HTTP/1.1 503 Service Unavailable\r\n"
                               "Content-Type: application/json\r\n"
                               "Content-Length: 0\r\n"
                               "Connection: close\r\n\r\n";
      send(clientFd, busy.c_str(), busy.size(), MSG_NOSIGNAL);
      close(clientFd);
      continue;
    }

    struct timeval tv{30, 0};
    if (setsockopt(clientFd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv)) < 0 ||
        setsockopt(clientFd, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv)) < 0) {
      activeConnections_.fetch_sub(1, std::memory_order_seq_cst);
      close(clientFd);
      continue;
    }

    std::thread([this, clientFd]() {
      try {
        handleClient(clientFd);
      } catch (...) {
        // Never propagate exceptions out of a detached thread
      }
      close(clientFd);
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
  auto qIt = ctx.queryParams.find("q");
  if (qIt != ctx.queryParams.end()) {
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

  core::Patient patient;
  patient.setPatientId(payload["patient_id"]);
  if (payload.count("name_ar")) patient.setNameAr(payload["name_ar"]);
  if (payload.count("name_en")) patient.setNameEn(payload["name_en"]);
  if (payload.count("sex")) patient.setSex(core::Patient::stringToSex(payload["sex"]));
  if (payload.count("date_of_birth")) patient.setDateOfBirth(payload["date_of_birth"]);
  if (payload.count("phone")) patient.setPhone(payload["phone"]);
  if (payload.count("address")) patient.setAddress(payload["address"]);
  if (payload.count("referring_physician")) patient.setReferringPhysician(payload["referring_physician"]);
  if (payload.count("notes")) patient.setNotes(payload["notes"]);

  if (!database_->createPatient(patient, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }
  
  return ApiResponse{201, "{\"status\":\"success\"}", "application/json"};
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
  auto it = ctx.queryParams.find("patient_id");
  if (it != ctx.queryParams.end()) {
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
      // In a real app we'd probably have a recent visits query or date range default
      visits = database_->getVisitsByDateRange(0, std::time(nullptr) + 86400 * 365);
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
               ",\"is_active\":" + (defs[i]->isActive() ? "true" : "false") + "}";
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
             ",\"is_active\":" + (def->isActive() ? "true" : "false") +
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

  if (!database_->createTestDefinition(def, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }
  
  return ApiResponse{201, "{\"status\":\"success\"}", "application/json"};
}

ApiResponse ApiRouter::handleUpdateTestDefinition(
    const RouteContext &ctx,
    const std::unordered_map<std::string, std::string> &payload) const {
  // To be implemented fully in WS3 integration
  return ApiResponse{200, "{\"status\":\"success\"}", "application/json"};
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
  try {
    core::Invoice inv;
    inv.setInvoiceNumber(payload["invoice_number"]);
    inv.setVisitId(std::stoi(payload["visit_id"]));
    inv.setSubtotal(std::stod(payload.count("subtotal") ? payload["subtotal"] : "0.0"));
    inv.setDiscountType(core::Invoice::stringToDiscountType(payload.count("discount_type") ? payload["discount_type"] : "NONE"));
    inv.setDiscountValue(std::stod(payload.count("discount_value") ? payload["discount_value"] : "0.0"));
    inv.setNetTotal(std::stod(payload.count("net_total") ? payload["net_total"] : "0.0"));
    inv.setPaid(std::stod(payload.count("paid") ? payload["paid"] : "0.0"));
    inv.setBalance(std::stod(payload.count("balance") ? payload["balance"] : "0.0"));
    inv.setStatus(core::Invoice::stringToStatus(payload.count("status") ? payload["status"] : "DRAFT"));

    if (database_->createInvoice(inv, ctx.actor)) {
      return {201, R"({"message": "Invoice created"})"};
    }
  } catch (const std::exception &e) {
    return makeError(400, "invalid_data", "Invalid data format");
  }
  return makeError(500, "server_error", "Failed to create invoice");
}

ApiResponse ApiRouter::handleGetInvoice(const RouteContext &ctx) const {
  try {
    const std::string idStr = ctx.path.substr(std::string("/api/v1/invoices/").size());
    auto inv = database_->getInvoice(std::stoi(idStr));
    if (!inv) return makeError(404, "not_found", "Invoice not found");

    nlohmann::json j;
    j["id"] = inv->getId();
    j["invoice_number"] = inv->getInvoiceNumber();
    j["visit_id"] = inv->getVisitId();
    j["subtotal"] = inv->getSubtotal();
    j["discount_type"] = inv->getDiscountTypeString();
    j["discount_value"] = inv->getDiscountValue();
    j["net_total"] = inv->getNetTotal();
    j["paid"] = inv->getPaid();
    j["balance"] = inv->getBalance();
    j["status"] = inv->getStatusString();
    j["created_at"] = inv->getCreatedAt();
    
    nlohmann::json payments = nlohmann::json::array();
    for (const auto& p : inv->getPayments()) {
        nlohmann::json pj;
        pj["id"] = p.getId();
        pj["amount"] = p.getAmount();
        pj["method"] = p.getMethodString();
        pj["reference"] = p.getReference();
        pj["created_at"] = p.getCreatedAt();
        payments.push_back(pj);
    }
    j["payments"] = payments;

    return {200, j.dump()};
  } catch (const std::exception &e) {
    return makeError(400, "invalid_id", "Invalid invoice ID");
  }
}

ApiResponse ApiRouter::handleListInvoicesByVisit(const RouteContext &ctx) const {
  try {
    // /api/v1/visits/(\d+)/invoices
    auto start = std::string("/api/v1/visits/").size();
    auto end = ctx.path.find("/invoices");
    if (end == std::string::npos) return makeError(400, "invalid_path", "Invalid path");
    
    const std::string idStr = ctx.path.substr(start, end - start);
    auto invoices = database_->getInvoicesByVisit(std::stoi(idStr));

    nlohmann::json arr = nlohmann::json::array();
    for (const auto &inv : invoices) {
      nlohmann::json j;
      j["id"] = inv->getId();
      j["invoice_number"] = inv->getInvoiceNumber();
      j["visit_id"] = inv->getVisitId();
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
    return {200, arr.dump()};
  } catch (const std::exception &) {
    return makeError(400, "invalid_id", "Invalid visit ID");
  }
}

ApiResponse ApiRouter::handleUpdateInvoice(
    const RouteContext &ctx,
    const std::unordered_map<std::string, std::string> &payload) const {
  try {
    const std::string idStr = ctx.path.substr(std::string("/api/v1/invoices/").size());
    auto inv = database_->getInvoice(std::stoi(idStr));
    if (!inv) return makeError(404, "not_found", "Invoice not found");

    if (payload.count("status")) inv->setStatus(core::Invoice::stringToStatus(payload.at("status")));
    if (payload.count("discount_type")) inv->setDiscountType(core::Invoice::stringToDiscountType(payload.at("discount_type")));
    if (payload.count("discount_value")) inv->setDiscountValue(std::stod(payload.at("discount_value")));
    
    inv->calculateTotals();

    if (database_->updateInvoice(*inv, ctx.actor)) {
      return {200, R"({"message": "Invoice updated"})"};
    }
  } catch (const std::exception &) {
    return makeError(400, "invalid_data", "Invalid update format");
  }
  return makeError(500, "server_error", "Failed to update invoice");
}

ApiResponse ApiRouter::handleCreatePayment(
    const RouteContext &ctx,
    std::unordered_map<std::string, std::string> &payload) const {
  try {
    // /api/v1/invoices/(\d+)/payments
    auto start = std::string("/api/v1/invoices/").size();
    auto end = ctx.path.find("/payments");
    if (end == std::string::npos) return makeError(400, "invalid_path", "Invalid path");
    
    const std::string idStr = ctx.path.substr(start, end - start);
    int invoiceId = std::stoi(idStr);

    core::Payment payment;
    payment.setInvoiceId(invoiceId);
    payment.setAmount(std::stod(payload.count("amount") ? payload["amount"] : "0.0"));
    payment.setMethod(core::Payment::stringToMethod(payload.count("method") ? payload["method"] : "CASH"));
    payment.setReference(payload.count("reference") ? payload["reference"] : "");

    if (database_->createPayment(payment, ctx.actor)) {
      return {201, R"({"message": "Payment created"})"};
    }
  } catch (const std::exception &) {
    return makeError(400, "invalid_data", "Invalid payment data");
  }
  return makeError(500, "server_error", "Failed to create payment");
}

std::string ApiRouter::resultToJson(const core::TestResult &result, const std::string &orderIdStr) {
  json j;
  j["id"] = result.getId();
  j["result_id"] = result.getResultId();
  j["order_id"] = orderIdStr.empty() ? std::to_string(result.getOrderId()) : orderIdStr;
  j["test_definition_id"] = result.getTestDefinitionId();
  j["test_parameter"] = result.getTestParameter();
  j["value"] = result.getValue();
  j["unit"] = result.getUnit();
  j["reference_range"] = result.getReferenceRange();
  j["reference_low"] = result.getReferenceLow();
  j["reference_high"] = result.getReferenceHigh();
  j["status"] = result.getStatusString();
  j["flag"] = result.getFlagString();
  j["measured_date"] = result.getMeasuredDate();
  j["measured_by"] = result.getMeasuredBy();
  j["comment"] = result.getComment();
  j["reviewed_date"] = static_cast<long long>(result.getReviewedDate());
  j["reviewed_by"] = result.getReviewedBy();
  j["validated_date"] = static_cast<long long>(result.getValidatedDate());
  j["validated_by"] = result.getValidatedBy();
  j["released_date"] = static_cast<long long>(result.getReleasedDate());
  j["released_by"] = result.getReleasedBy();
  return j.dump();
}

ApiResponse ApiRouter::handleGetResult(const RouteContext &ctx) const {
  const std::string resultId = urlDecode(ctx.path.substr(std::string("/api/v1/results/").size()));
  if (resultId.empty()) {
    return makeError(400, "validation_error", "Missing result_id", "Provide result_id in URL path.");
  }
  auto result = database_->getTestResultByResultId(resultId);
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }
  if (!result) {
    return makeError(404, "not_found", "Result not found", "Verify the result_id.");
  }
  
  std::string orderIdStr = "";
  auto ord = database_->getOrder(result->getOrderId());
  if (ord) {
      orderIdStr = ord->getOrderId();
  }

  core::AuditEntry entry(core::AuditEntry::ActionType::ACCESS,
                         core::AuditEntry::EntityType::RESULT, resultId, ctx.actor,
                         "API READ /results/" + resultId);
  if (!database_->logAudit(entry)) {
    LOG_ERROR("[Audit] logAudit failed: {}", database_->getLastError());
    return makeError(500, "internal_error", "Audit log failed",
                     "Please contact the system administrator.");
  }

  return ApiResponse{200, "{\"data\":" + resultToJson(*result, orderIdStr) + "}", "application/json"};
}

ApiResponse ApiRouter::handleCreateResult(const RouteContext &ctx, std::unordered_map<std::string, std::string> &payload) const {
  auto orderIdIt = payload.find("order_id");
  auto testDefIt = payload.find("test_definition_id");
  
  if (orderIdIt == payload.end() || orderIdIt->second.empty()) {
      return makeError(400, "validation_error", "Missing order_id", "order_id is required.");
  }
  if (testDefIt == payload.end() || testDefIt->second.empty()) {
      return makeError(400, "validation_error", "Missing test_definition_id", "test_definition_id is required.");
  }
  
  int orderId = 0, testDefId = 0;
  if (!parseIntValue(orderIdIt->second, orderId)) {
      return makeError(400, "validation_error", "Invalid order_id", "Must be numeric.");
  }
  if (!parseIntValue(testDefIt->second, testDefId)) {
      return makeError(400, "validation_error", "Invalid test_definition_id", "Must be numeric.");
  }

  core::TestResult result;
  // Generate random result ID (RES-YYYYMMDDHHMMSS-XXXX)
  char buf[32];
  std::time_t now = std::time(nullptr);
  std::strftime(buf, sizeof(buf), "RES-%Y%m%d%H%M%S-", std::localtime(&now));
  
  unsigned char randBytes[2];
  RAND_bytes(randBytes, sizeof(randBytes));
  char hexBuf[5];
  snprintf(hexBuf, sizeof(hexBuf), "%02X%02X", randBytes[0], randBytes[1]);
  result.setResultId(std::string(buf) + hexBuf);
  
  result.setOrderId(orderId);
  result.setTestDefinitionId(testDefId);
  result.setStatus(core::TestResult::Status::PENDING);
  
  if (auto it = payload.find("value"); it != payload.end()) result.setValue(it->second);
  if (auto it = payload.find("unit"); it != payload.end()) result.setUnit(it->second);
  if (auto it = payload.find("reference_range"); it != payload.end()) result.setReferenceRange(it->second);
  
  if (auto it = payload.find("reference_low"); it != payload.end() && !it->second.empty()) {
      double d = 0;
      if (parseDoubleValue(it->second, d)) result.setReferenceLow(d);
  }
  if (auto it = payload.find("reference_high"); it != payload.end() && !it->second.empty()) {
      double d = 0;
      if (parseDoubleValue(it->second, d)) result.setReferenceHigh(d);
  }
  if (auto it = payload.find("status"); it != payload.end() && !it->second.empty()) {
      result.setStatus(core::TestResult::stringToStatus(it->second));
  }
  if (auto it = payload.find("measured_date"); it != payload.end() && !it->second.empty()) {
      std::time_t t = 0;
      if (parseTimeValue(it->second, t)) result.setMeasuredDate(t);
  } else {
      result.setMeasuredDate(now);
  }
  
  result.setMeasuredBy(ctx.actor);
  if (auto it = payload.find("comment"); it != payload.end()) result.setComment(it->second);
  
  // Calculate flag based on value and reference bounds
  result.setFlag(result.evaluateFlag());

  if (!database_->createTestResult(result, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }
  
  auto saved = database_->getTestResultByResultId(result.getResultId());
  if (!saved) {
      return makeError(500, "internal_error", "Failed to retrieve saved result", "");
  }
  
  std::string orderIdStr = "";
  auto ord = database_->getOrder(saved->getOrderId());
  if (ord) orderIdStr = ord->getOrderId();

  return ApiResponse{201, "{\"data\":" + resultToJson(*saved, orderIdStr) + "}", "application/json"};
}

ApiResponse ApiRouter::handleUpdateResult(const RouteContext &ctx, const std::unordered_map<std::string, std::string> &payload) const {
  const std::string resultId = urlDecode(ctx.path.substr(std::string("/api/v1/results/").size()));
  if (resultId.empty()) {
    return makeError(400, "validation_error", "Missing result_id", "Provide result_id in URL path.");
  }
  auto result = database_->getTestResultByResultId(resultId);
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }
  if (!result) {
    return makeError(404, "not_found", "Result not found", "Verify the result_id.");
  }
  
  // Update fields
  if (auto it = payload.find("value"); it != payload.end()) result->setValue(it->second);
  if (auto it = payload.find("unit"); it != payload.end()) result->setUnit(it->second);
  if (auto it = payload.find("reference_range"); it != payload.end()) result->setReferenceRange(it->second);
  if (auto it = payload.find("reference_low"); it != payload.end() && !it->second.empty()) {
      double d = 0;
      if (parseDoubleValue(it->second, d)) result->setReferenceLow(d);
  }
  if (auto it = payload.find("reference_high"); it != payload.end() && !it->second.empty()) {
      double d = 0;
      if (parseDoubleValue(it->second, d)) result->setReferenceHigh(d);
  }
  if (auto it = payload.find("status"); it != payload.end() && !it->second.empty()) {
      result->setStatus(core::TestResult::stringToStatus(it->second));
  }
  if (auto it = payload.find("comment"); it != payload.end()) result->setComment(it->second);
  
  // Always recalculate flag based on current value
  result->setFlag(result->evaluateFlag());

  if (!database_->updateTestResult(*result, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }
  
  auto updated = database_->getTestResultByResultId(resultId);
  std::string orderIdStr = "";
  auto ord = database_->getOrder(updated->getOrderId());
  if (ord) orderIdStr = ord->getOrderId();

  return ApiResponse{200, "{\"data\":" + resultToJson(*updated, orderIdStr) + "}", "application/json"};
}

ApiResponse ApiRouter::handleDeleteResult(const RouteContext &ctx) const {
  const std::string resultId = urlDecode(ctx.path.substr(std::string("/api/v1/results/").size()));
  if (resultId.empty()) {
    return makeError(400, "validation_error", "Missing result_id", "Provide result_id in URL path.");
  }
  auto result = database_->getTestResultByResultId(resultId);
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }
  if (!result) {
    return makeError(404, "not_found", "Result not found", "Verify the result_id.");
  }

  if (!database_->deleteTestResult(result->getId(), ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  return ApiResponse{200, "{\"success\":true}", "application/json"};
}

// ---------------------------------------------------------------------------
// Result Lifecycle Transitions (ISO 15189)
//   ENTERED → REVIEWED → VALIDATED → RELEASED
// ---------------------------------------------------------------------------

static std::string extractResultIdFromLifecyclePath(const std::string &path) {
  // Path: /api/v1/results/{id}/{action}
  const std::string prefix = "/api/v1/results/";
  auto rest = path.substr(prefix.size());
  auto slashPos = rest.find('/');
  if (slashPos == std::string::npos) return "";
  return rest.substr(0, slashPos);
}

ApiResponse ApiRouter::handleReviewResult(const RouteContext &ctx) const {
  const std::string resultId = extractResultIdFromLifecyclePath(ctx.path);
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

  // State machine: only ENTERED results can be reviewed
  if (result->getStatus() != core::TestResult::Status::ENTERED) {
    return makeError(409, "conflict", "Invalid state transition",
                     "Only ENTERED results can be reviewed. Current status: " +
                         result->getStatusString());
  }

  result->setStatus(core::TestResult::Status::REVIEWED);
  result->setReviewedBy(ctx.actor);
  result->setReviewedDate(std::time(nullptr));

  if (!database_->updateTestResult(*result, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  // Audit log
  core::AuditEntry entry(core::AuditEntry::ActionType::UPDATE,
                         core::AuditEntry::EntityType::RESULT,
                         resultId, ctx.actor,
                         "Result REVIEWED by " + ctx.actor);
  database_->logAudit(entry);

  auto updated = database_->getTestResultByResultId(resultId);
  const std::string orderIdStr = std::to_string(updated ? updated->getOrderId() : result->getOrderId());
  return ApiResponse{200, "{\"data\":" + resultToJson(updated ? *updated : *result, orderIdStr) + "}",
                     "application/json"};
}

ApiResponse ApiRouter::handleValidateResult(const RouteContext &ctx) const {
  const std::string resultId = extractResultIdFromLifecyclePath(ctx.path);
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

  // State machine: only REVIEWED results can be validated
  if (result->getStatus() != core::TestResult::Status::REVIEWED) {
    return makeError(409, "conflict", "Invalid state transition",
                     "Only REVIEWED results can be validated. Current status: " +
                         result->getStatusString());
  }

  result->setStatus(core::TestResult::Status::VALIDATED);
  result->setValidatedBy(ctx.actor);
  result->setValidatedDate(std::time(nullptr));

  if (!database_->updateTestResult(*result, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  // Audit log
  core::AuditEntry entry(core::AuditEntry::ActionType::UPDATE,
                         core::AuditEntry::EntityType::RESULT,
                         resultId, ctx.actor,
                         "Result VALIDATED by " + ctx.actor);
  database_->logAudit(entry);

  auto updated = database_->getTestResultByResultId(resultId);
  const std::string orderIdStr = std::to_string(updated ? updated->getOrderId() : result->getOrderId());
  return ApiResponse{200, "{\"data\":" + resultToJson(updated ? *updated : *result, orderIdStr) + "}",
                     "application/json"};
}

ApiResponse ApiRouter::handleReleaseResult(const RouteContext &ctx) const {
  const std::string resultId = extractResultIdFromLifecyclePath(ctx.path);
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

  // State machine: only VALIDATED results can be released
  if (result->getStatus() != core::TestResult::Status::VALIDATED) {
    return makeError(409, "conflict", "Invalid state transition",
                     "Only VALIDATED results can be released. Current status: " +
                         result->getStatusString());
  }

  result->setStatus(core::TestResult::Status::RELEASED);
  result->setReleasedBy(ctx.actor);
  result->setReleasedDate(std::time(nullptr));

  if (!database_->updateTestResult(*result, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  // Audit log
  core::AuditEntry entry(core::AuditEntry::ActionType::UPDATE,
                         core::AuditEntry::EntityType::RESULT,
                         resultId, ctx.actor,
                         "Result RELEASED by " + ctx.actor);
  database_->logAudit(entry);

  auto updated = database_->getTestResultByResultId(resultId);
  const std::string orderIdStr = std::to_string(updated ? updated->getOrderId() : result->getOrderId());
  return ApiResponse{200, "{\"data\":" + resultToJson(updated ? *updated : *result, orderIdStr) + "}",
                     "application/json"};
}

ApiResponse ApiRouter::handleCorrectResult(
    const RouteContext &ctx,
    const std::unordered_map<std::string, std::string> &payload) const {
  const std::string resultId = extractResultIdFromLifecyclePath(ctx.path);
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

  // Only RELEASED results can be corrected (post-release amendment, ISO 15189 5.9.3)
  if (result->getStatus() != core::TestResult::Status::RELEASED) {
    return makeError(409, "conflict", "Invalid state for correction",
                     "Only RELEASED results can be corrected. Current status: " +
                         result->getStatusString());
  }

  // A reason is required for corrections
  auto reasonIt = payload.find("reason");
  if (reasonIt == payload.end() || reasonIt->second.empty()) {
    return makeError(400, "validation_error", "Missing reason",
                     "A reason for correction is required (ISO 15189 5.9.3).");
  }

  // Apply corrections from payload
  if (auto it = payload.find("value"); it != payload.end()) {
    result->setValue(it->second);
  }
  if (auto it = payload.find("unit"); it != payload.end()) {
    result->setUnit(it->second);
  }
  if (auto it = payload.find("comment"); it != payload.end()) {
    result->setComment(it->second);
  }

  // Reset to ENTERED so it must be re-reviewed/validated/released
  result->setStatus(core::TestResult::Status::ENTERED);
  result->setReviewedBy("");
  result->setReviewedDate(0);
  result->setValidatedBy("");
  result->setValidatedDate(0);
  result->setReleasedBy("");
  result->setReleasedDate(0);
  result->setFlag(result->evaluateFlag());

  if (!database_->updateTestResult(*result, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  // Audit log with correction reason
  core::AuditEntry entry(core::AuditEntry::ActionType::UPDATE,
                         core::AuditEntry::EntityType::RESULT,
                         resultId, ctx.actor,
                         "CORRECTION applied (post-release): " + reasonIt->second);
  database_->logAudit(entry);

  auto updated = database_->getTestResultByResultId(resultId);
  const std::string orderIdStr = std::to_string(updated ? updated->getOrderId() : result->getOrderId());
  return ApiResponse{200, "{\"data\":" + resultToJson(updated ? *updated : *result, orderIdStr) + "}",
                     "application/json"};
}

ApiResponse ApiServer::handleListReports(const RouteContext &ctx) const {
  if (!requireAuth(ctx, {"ADMIN", "OPERATOR", "PATHOLOGIST"})) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }
  
  std::optional<int> limit = 100;
  std::optional<int> offset = 0;
  
  if (ctx.queryParams.count("limit")) {
    try { limit = std::stoi(ctx.queryParams.at("limit")); } catch(...) {}
  }
  if (ctx.queryParams.count("offset")) {
    try { offset = std::stoi(ctx.queryParams.at("offset")); } catch(...) {}
  }

  auto reports = database_->listReports(limit, offset);
  int total = database_->getReportsCount();
  
  json jArr = json::array();
  for (const auto &r : reports) {
    jArr.push_back({
      {"id", r->getId()},
      {"type", r->getTypeString()},
      {"entity_id", r->getEntityId()},
      {"template_id", r->getTemplateId()},
      {"status", r->getStatusString()},
      {"generated_by", r->getGeneratedBy()},
      {"generated_date", r->getGeneratedDate()},
      {"file_url", r->getFileUrl()}
    });
  }
  
  json response = {
    {"data", jArr},
    {"total", total}
  };
  
  return ApiResponse{200, response.dump(), "application/json"};
}

ApiResponse ApiServer::handleGetReport(const RouteContext &ctx) const {
  if (!requireAuth(ctx, {"ADMIN", "OPERATOR", "PATHOLOGIST"})) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }
  
  auto idIt = ctx.pathParams.find("id");
  if (idIt == ctx.pathParams.end()) {
    return makeError(400, "bad_request", "Missing report ID", "Report ID required");
  }
  
  int id = 0;
  try {
    id = std::stoi(idIt->second);
  } catch (...) {
    return makeError(400, "bad_request", "Invalid report ID", "Report ID must be integer");
  }
  
  auto r = database_->getReport(id);
  if (!r) {
    return makeError(404, "not_found", "Report not found", "");
  }
  
  json response = {
    {"data", {
      {"id", r->getId()},
      {"type", r->getTypeString()},
      {"entity_id", r->getEntityId()},
      {"template_id", r->getTemplateId()},
      {"status", r->getStatusString()},
      {"generated_by", r->getGeneratedBy()},
      {"generated_date", r->getGeneratedDate()},
      {"file_url", r->getFileUrl()}
    }}
  };
  
  return ApiResponse{200, response.dump(), "application/json"};
}

ApiResponse ApiServer::handleCreateReport(const RouteContext &ctx, std::unordered_map<std::string, std::string> &payload) const {
  if (!requireAuth(ctx, {"ADMIN", "OPERATOR", "PATHOLOGIST"})) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }
  
  auto typeIt = payload.find("type");
  auto entityIdIt = payload.find("entity_id");
  auto templateIdIt = payload.find("template_id");
  
  if (typeIt == payload.end() || entityIdIt == payload.end() || templateIdIt == payload.end()) {
    return makeError(400, "bad_request", "Missing fields", "type, entity_id, and template_id are required.");
  }
  
  core::Report report;
  report.setType(core::Report::stringToType(typeIt->second));
  report.setEntityId(entityIdIt->second);
  report.setTemplateId(templateIdIt->second);
  report.setStatus(core::Report::Status::FINAL); // Reports generated from frontend are usually final printouts
  report.setGeneratedBy(ctx.actor);
  report.setGeneratedDate(std::time(nullptr));
  
  if (auto it = payload.find("file_url"); it != payload.end()) {
    report.setFileUrl(it->second);
  }
  
  if (!database_->createReport(report, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }
  
  json response = {
    {"data", {
      {"status", "created"}
    }}
  };
  
  return ApiResponse{201, response.dump(), "application/json"};
}

ApiResponse ApiServer::handleListReportsByEntity(const RouteContext &ctx) const {
  if (!requireAuth(ctx, {"ADMIN", "OPERATOR", "PATHOLOGIST", "SUPPORT"})) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }
  
  auto typeIt = ctx.queryParams.find("type");
  auto entityIdIt = ctx.queryParams.find("entity_id");
  
  if (typeIt == ctx.queryParams.end() || entityIdIt == ctx.queryParams.end()) {
    return makeError(400, "bad_request", "Missing params", "type and entity_id query params are required.");
  }
  
  auto reports = database_->getReportsByEntity(
    core::Report::stringToType(typeIt->second), 
    entityIdIt->second
  );
  
  json jArr = json::array();
  for (const auto &r : reports) {
    jArr.push_back({
      {"id", r->getId()},
      {"type", r->getTypeString()},
      {"entity_id", r->getEntityId()},
      {"template_id", r->getTemplateId()},
      {"status", r->getStatusString()},
      {"generated_by", r->getGeneratedBy()},
      {"generated_date", r->getGeneratedDate()},
      {"file_url", r->getFileUrl()}
    });
  }
  
  json response = {
    {"data", jArr}
  };
  
  return ApiResponse{200, response.dump(), "application/json"};
}


// System (Backup & Restore)
ApiResponse ApiRouter::handleSystemBackup(const RouteContext &ctx) const {
  if (!requireAuth(ctx, {"ADMIN"})) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }

  // Create a temporary backup file
  std::string backupPath = "backup_temp.sqlite";
  
  if (!database_->createBackup(backupPath)) {
    return makeError(500, "internal_error", "Backup failed", database_->getLastError());
  }

  // Read the backup file into memory
  std::ifstream file(backupPath, std::ios::binary | std::ios::ate);
  if (!file) {
    return makeError(500, "internal_error", "Backup read failed", "Failed to read the generated backup file.");
  }

  std::streamsize size = file.tellg();
  file.seekg(0, std::ios::beg);

  std::string buffer(size, '\0');
  if (!file.read(&buffer[0], size)) {
    return makeError(500, "internal_error", "Backup read failed", "Failed to read the generated backup file.");
  }
  
  // Clean up the temp file
  std::remove(backupPath.c_str());

  // Log the audit
  core::AuditEntry entry(core::AuditEntry::ActionType::EXPORT,
                         core::AuditEntry::EntityType::SYSTEM,
                         "SYSTEM", ctx.actor,
                         "Full database backup downloaded");
  database_->logAudit(entry);

  ApiResponse response;
  response.status = 200;
  response.body = std::move(buffer);
  response.contentType = "application/octet-stream";
  response.extraHeaders["Content-Disposition"] = "attachment; filename=\"opensylab_backup.sqlite\"";
  return response;
}

ApiResponse ApiRouter::handleSystemRestore(const RouteContext &ctx) const {
  if (!requireAuth(ctx, {"ADMIN"})) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }

  if (ctx.request.body.empty()) {
    return makeError(400, "bad_request", "Empty file", "No backup file uploaded.");
  }

  // Save the uploaded body to a temporary file
  std::string tempPath = "restore_temp.sqlite";
  std::ofstream file(tempPath, std::ios::binary);
  if (!file) {
    return makeError(500, "internal_error", "Restore failed", "Failed to save the uploaded backup file.");
  }
  file.write(ctx.request.body.data(), ctx.request.body.size());
  file.close();

  // Perform the restore
  if (!database_->restoreBackup(tempPath)) {
    std::remove(tempPath.c_str());
    return makeError(500, "internal_error", "Restore failed", database_->getLastError());
  }

  // Clean up
  std::remove(tempPath.c_str());

  // Log the audit
  core::AuditEntry entry(core::AuditEntry::ActionType::UPDATE,
                         core::AuditEntry::EntityType::SYSTEM,
                         "SYSTEM", ctx.actor,
                         "Full database restored from backup");
  database_->logAudit(entry);

  return ApiResponse{200, "{\"data\":{\"status\":\"restored\"}}", "application/json"};
}


// ---------------------------------------------------------------------------
// Inventory API
// ---------------------------------------------------------------------------

namespace {
std::string inventoryItemToJson(const core::InventoryItem &item) {
  json j = {
      {"id", item.getId()},
      {"name", item.getName()},
      {"batch_number", item.getBatchNumber()},
      {"quantity", item.getQuantity()},
      {"reorder_level", item.getReorderLevel()},
      {"unit", item.getUnit()},
      {"expiration_date", item.getExpirationDate()},
      {"location", item.getLocation()},
      {"status", item.getStatusString()}
  };
  return j.dump();
}
} // namespace

ApiResponse ApiRouter::handleListInventory(const RouteContext &ctx) const {
  if (!requireAuth(ctx, {"ADMIN", "STAFF", "OPERATOR"})) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }

  auto items = database_->listInventoryItems();
  if (database_->hasError()) {
    return makeDbErrorResponse(database_->getLastError());
  }

  json arr = json::array();
  for (const auto &item : items) {
    arr.push_back(json::parse(inventoryItemToJson(*item)));
  }

  return ApiResponse{200, json{{"data", arr}}.dump(), "application/json"};
}

ApiResponse ApiRouter::handleCreateInventory(const RouteContext &ctx, std::unordered_map<std::string, std::string> &payload) const {
  if (!requireAuth(ctx, {"ADMIN", "STAFF"})) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }

  core::InventoryItem item;
  item.setName(payload["name"]);
  item.setBatchNumber(payload["batch_number"]);
  if (payload.count("quantity")) item.setQuantity(std::stoi(payload["quantity"]));
  if (payload.count("reorder_level")) item.setReorderLevel(std::stoi(payload["reorder_level"]));
  if (payload.count("unit")) item.setUnit(payload["unit"]);
  if (payload.count("expiration_date")) item.setExpirationDate(std::stoll(payload["expiration_date"]));
  if (payload.count("location")) item.setLocation(payload["location"]);
  item.setStatus(core::InventoryItem::Status::ACTIVE);

  if (!database_->createInventoryItem(item, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  return ApiResponse{201, "{\"status\":\"created\"}", "application/json"};
}

ApiResponse ApiRouter::handleUpdateInventory(const RouteContext &ctx, std::unordered_map<std::string, std::string> &payload) const {
  if (!requireAuth(ctx, {"ADMIN", "STAFF"})) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }

  int id = extractIdFromPath(ctx.path, "/api/v1/inventory/");
  if (id <= 0) {
    return makeError(400, "invalid_id", "Invalid ID", "ID missing or invalid.");
  }

  auto existingItem = database_->getInventoryItem(id);
  if (!existingItem) {
    return makeError(404, "not_found", "Item not found", "Inventory item does not exist.");
  }

  if (payload.count("name")) existingItem->setName(payload["name"]);
  if (payload.count("batch_number")) existingItem->setBatchNumber(payload["batch_number"]);
  if (payload.count("quantity")) existingItem->setQuantity(std::stoi(payload["quantity"]));
  if (payload.count("reorder_level")) existingItem->setReorderLevel(std::stoi(payload["reorder_level"]));
  if (payload.count("unit")) existingItem->setUnit(payload["unit"]);
  if (payload.count("expiration_date")) existingItem->setExpirationDate(std::stoll(payload["expiration_date"]));
  if (payload.count("location")) existingItem->setLocation(payload["location"]);
  if (payload.count("status")) existingItem->setStatus(core::InventoryItem::stringToStatus(payload["status"]));

  if (!database_->updateInventoryItem(*existingItem, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  return ApiResponse{200, "{\"status\":\"updated\"}", "application/json"};
}

ApiResponse ApiRouter::handleDeleteInventory(const RouteContext &ctx) const {
  if (!requireAuth(ctx, {"ADMIN", "STAFF"})) {
    return makeError(401, "unauthorized", "Nicht autorisiert", "Bitte anmelden.");
  }

  int id = extractIdFromPath(ctx.path, "/api/v1/inventory/");
  if (id <= 0) {
    return makeError(400, "invalid_id", "Invalid ID", "ID missing or invalid.");
  }

  if (!database_->deleteInventoryItem(id, ctx.actor)) {
    return makeDbErrorResponse(database_->getLastError());
  }

  return ApiResponse{200, "{\"status\":\"deleted\"}", "application/json"};
}


} // namespace api
} // namespace opensylab

