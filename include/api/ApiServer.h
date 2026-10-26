#ifndef OPENSYLAB_APISERVER_H
#define OPENSYLAB_APISERVER_H

#include "core/Order.h"
#include "core/Sample.h"
#include "core/TestResult.h"
#include "db/IDatabase.h"
#include "api/TlsContext.h"
#include "auth/JwtAuth.h"
#include <atomic>
#include <chrono>
#include <memory>
#include <mutex>
#include <string>
#include <unordered_map>
#include <optional>
#include <openssl/ssl.h>

namespace opensylab {
namespace api {

struct ApiRequest {
  std::string method;
  std::string path;
  std::unordered_map<std::string, std::string> headers;
  std::string body;

  // JWT Authentication context (populated after successful auth)
  std::optional<int> userId;
  std::optional<std::string> username;
  std::optional<std::string> userRole;
};

struct ApiResponse {
  int status = 200;
  std::string body;
  std::string contentType = "application/json";
  std::unordered_map<std::string, std::string> extraHeaders{};
};

class ApiRouter {
public:
  explicit ApiRouter(std::shared_ptr<db::IDatabase> database);

  ApiResponse handleRequest(const ApiRequest &request);

  static std::string sampleToJson(const core::Sample &sample);
  static std::string orderToJson(const core::Order &order);
  static std::string resultToJson(const core::TestResult &result, const std::string &orderIdStr = "");
  static std::string expenseToJson(const core::Expense &expense);

private:
  // Authentication handlers
  ApiResponse handleLogin(const ApiRequest &request);

  // Route handlers extracted from handleRequest (Phase A decomposition).
  // Behaviour-preserving: each returns exactly what the former inline branch did.
  ApiResponse handleHealth() const;
  ApiResponse handleOpenApiSpec() const;

  // Shared per-request context threaded to authenticated route handlers.
  // Holds references to locals computed once in handleRequest (auth, role,
  // parsed query, audit actor) plus the resolved HTTP method flags. Instances
  // live only for the duration of a single handleRequest() call.
  struct RouteContext {
    const ApiRequest &request;
    const std::string &method;
    const std::string &path;
    const std::unordered_map<std::string, std::string> &query;
    const std::optional<auth::JwtAuth::TokenPayload> &jwtPayload;
    const std::string &effectiveRole;
    const std::string &actor;
    bool isGet;
    bool isPost;
    bool isPut;
    bool isDelete;
  };

  ApiResponse handleGetAudit(const RouteContext &ctx) const;
  ApiResponse handleGetStats(const RouteContext &ctx) const;
  ApiResponse handleAuditVerify(const RouteContext &ctx) const;
  ApiResponse handleAuditExport(const RouteContext &ctx) const;
  ApiResponse handleHl7Import(const RouteContext &ctx) const;
  ApiResponse handleHl7Export(const RouteContext &ctx) const;
  ApiResponse handleFhirImport(const RouteContext &ctx) const;
  ApiResponse handleFhirExport(const RouteContext &ctx) const;
  // MFA enrollment mutates pendingEnrollments_, so these are non-const.
  ApiResponse handleMfaEnroll(const RouteContext &ctx);
  ApiResponse handleMfaVerifyEnrollment(const RouteContext &ctx);
  ApiResponse handleMfaDisable(const RouteContext &ctx) const;
  ApiResponse handleListUsers(const RouteContext &ctx) const;
  ApiResponse handleGetOwnProfile(const RouteContext &ctx) const;
  ApiResponse handleCreateUser(const RouteContext &ctx) const;
  // handleUpdateUser is only dispatched for a concrete numeric/{me/...} id; the
  // "me"/"me/password"/empty fall-through stays in handleRequest's guard.
  ApiResponse handleUpdateUser(const RouteContext &ctx) const;
  ApiResponse handleChangeOwnPassword(const RouteContext &ctx) const;
  ApiResponse handleUpdateOwnAvatar(const RouteContext &ctx) const;
  ApiResponse handleDeleteUser(const RouteContext &ctx) const;
  ApiResponse handleListSamples(const RouteContext &ctx) const;
  ApiResponse handleGetSample(const RouteContext &ctx) const;
  ApiResponse handleGenerateSampleBarcode(const RouteContext &ctx) const;
  ApiResponse handleListOrders(const RouteContext &ctx) const;
  ApiResponse handleGetOrder(const RouteContext &ctx) const;
  ApiResponse handleListResults(const RouteContext &ctx) const;
  ApiResponse handleGetResult(const RouteContext &ctx) const;
  // Write handlers additionally receive the parsed JSON body as a string map,
  // built once by handleRequest's shared write-block preamble. Taken by
  // non-const ref because the original inline code uses operator[] on it; the
  // map is a throwaway local in the caller, so mutation is unobservable.
  ApiResponse handleCreateSample(
      const RouteContext &ctx,
      std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleCreateOrder(
      const RouteContext &ctx,
      std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleCreateResult(
      const RouteContext &ctx,
      std::unordered_map<std::string, std::string> &payload) const;
  // Update handlers read the parsed body only via find() (no operator[]),
  // so payload is taken by const ref.
  ApiResponse handleUpdateSample(
      const RouteContext &ctx,
      const std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleUpdateOrder(
      const RouteContext &ctx,
      const std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleUpdateResult(
      const RouteContext &ctx,
      const std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleDeleteSample(const RouteContext &ctx) const;
  ApiResponse handleDeleteOrder(const RouteContext &ctx) const;
  ApiResponse handleDeleteResult(const RouteContext &ctx) const;
  // Patients
  ApiResponse handleListPatients(const RouteContext &ctx) const;
  ApiResponse handleGetPatient(const RouteContext &ctx) const;
  ApiResponse handleCreatePatient(
      const RouteContext &ctx,
      std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleUpdatePatient(
      const RouteContext &ctx,
      const std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleMatchPatients(const RouteContext &ctx) const;

  // Visits
  ApiResponse handleListVisits(const RouteContext &ctx) const;
  ApiResponse handleGetVisit(const RouteContext &ctx) const;
  ApiResponse handleCreateVisit(
      const RouteContext &ctx,
      std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleUpdateVisit(
      const RouteContext &ctx,
      const std::unordered_map<std::string, std::string> &payload) const;

  // Test Catalog
  ApiResponse handleListTestDefinitions(const RouteContext &ctx) const;
  ApiResponse handleGetTestDefinition(const RouteContext &ctx) const;
  ApiResponse handleCreateTestDefinition(
      const RouteContext &ctx,
      std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleUpdateTestDefinition(
      const RouteContext &ctx,
      const std::unordered_map<std::string, std::string> &payload) const;

  ApiResponse handleListTestProfiles(const RouteContext &ctx) const;
  ApiResponse handleGetTestProfile(const RouteContext &ctx) const;
  ApiResponse handleCreateTestProfile(
      const RouteContext &ctx,
      std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleUpdateTestProfile(
      const RouteContext &ctx,
      const std::unordered_map<std::string, std::string> &payload) const;

  // Billing & Finance
  ApiResponse handleCreateInvoice(
      const RouteContext &ctx,
      std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleGetInvoice(const RouteContext &ctx) const;
  ApiResponse handleListInvoices(const RouteContext &ctx) const;
  ApiResponse handleListInvoicesByVisit(const RouteContext &ctx) const;
  ApiResponse handleGetOrderReceipt(const RouteContext &ctx) const;
  ApiResponse handleRecordOrderPayment(
      const RouteContext &ctx,
      std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleListPaymentsByInvoice(const RouteContext &ctx) const;
  ApiResponse handleCreateExpense(
      const RouteContext &ctx,
      std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleListExpenses(const RouteContext &ctx) const;
  ApiResponse handleDeleteExpense(const RouteContext &ctx) const;
  ApiResponse handleGetFinancialSummary(const RouteContext &ctx) const;

  // Reports
  ApiResponse handleListReports(const RouteContext &ctx) const;
  ApiResponse handleGetReport(const RouteContext &ctx) const;
  ApiResponse handleGetPatientHistory(const RouteContext &ctx) const;
  ApiResponse handleGetReportVersions(const RouteContext &ctx) const;
  ApiResponse handleLogPrintAudit(const RouteContext &ctx, std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleCreateReport(
      const RouteContext &ctx,
      std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleListReportsByEntity(const RouteContext &ctx) const;

  ApiResponse handleUpdateInvoice(
      const RouteContext &ctx,
      const std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleCreatePayment(
      const RouteContext &ctx,
      std::unordered_map<std::string, std::string> &payload) const;

  // Result lifecycle transitions (ISO 15189)
  ApiResponse handleSubmitResult(const RouteContext &ctx) const;
  ApiResponse handleTechnicallyValidateResult(const RouteContext &ctx) const;
  ApiResponse handleClinicallyReviewResult(const RouteContext &ctx) const;
  ApiResponse handleFinalizeResult(const RouteContext &ctx) const;
  ApiResponse handleAmendResult(
      const RouteContext &ctx,
      const std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleCancelResult(const RouteContext &ctx) const;
  ApiResponse handleCreateCriticalNotification(
      const RouteContext &ctx,
      const std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleAcknowledgeCriticalNotification(
      const RouteContext &ctx,
      const std::unordered_map<std::string, std::string> &payload) const;

  // System (Backup & Restore & Independent Data Architecture)
  ApiResponse handleGetDataDirInfo(const RouteContext &ctx) const;
  ApiResponse handleCheckIntegrity(const RouteContext &ctx) const;
  ApiResponse handleSystemBackup(const RouteContext &ctx) const;
  ApiResponse handleListBackups(const RouteContext &ctx) const;
  ApiResponse handleVerifyBackup(const RouteContext &ctx) const;
  ApiResponse handleDeleteBackup(const RouteContext &ctx) const;
  ApiResponse handleSystemRestore(const RouteContext &ctx) const;
  ApiResponse handleLegacyBackupInspect(const RouteContext &ctx) const;
  ApiResponse handleLegacyBackupRestore(const RouteContext &ctx) const;

  // Inventory
  ApiResponse handleListInventory(const RouteContext &ctx) const;
  ApiResponse handleCreateInventory(
      const RouteContext &ctx,
      std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleUpdateInventory(
      const RouteContext &ctx,
      std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleDeleteInventory(const RouteContext &ctx) const;

  // Lab-to-Lab (Referral Laboratories & Sample Send-outs)
  ApiResponse handleListReferralLabs(const RouteContext &ctx) const;
  ApiResponse handleGetReferralLab(const RouteContext &ctx) const;
  ApiResponse handleCreateReferralLab(
      const RouteContext &ctx,
      std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleUpdateReferralLab(
      const RouteContext &ctx,
      const std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleDeleteReferralLab(const RouteContext &ctx) const;

  ApiResponse handleListSampleReferrals(const RouteContext &ctx) const;
  ApiResponse handleGetSampleReferral(const RouteContext &ctx) const;
  ApiResponse handleCreateSampleReferral(
      const RouteContext &ctx,
      std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleUpdateSampleReferral(
      const RouteContext &ctx,
      const std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleUpdateSampleReferralStatus(
      const RouteContext &ctx,
      const std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleDeleteSampleReferral(const RouteContext &ctx) const;

  // Patient Consent Management (ISO 15189)
  ApiResponse handleListPatientConsents(const RouteContext &ctx) const;
  ApiResponse handleGetPatientConsent(const RouteContext &ctx) const;
  ApiResponse handleCreatePatientConsent(
      const RouteContext &ctx,
      std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleUpdatePatientConsent(
      const RouteContext &ctx,
      const std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleDeletePatientConsent(const RouteContext &ctx) const;

  // Clinical Interpretations & Governance (ISO 15189:2022)
  ApiResponse handleGetOrderInterpretation(const RouteContext &ctx) const;
  ApiResponse handleSaveInterpretationDraft(
      const RouteContext &ctx,
      const std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleSignInterpretation(
      const RouteContext &ctx,
      const std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleAmendInterpretation(
      const RouteContext &ctx,
      const std::unordered_map<std::string, std::string> &payload) const;

  // Clinical Templates (Macros Library)
  ApiResponse handleListInterpretationTemplates(const RouteContext &ctx) const;
  ApiResponse handleGetInterpretationTemplate(const RouteContext &ctx) const;
  ApiResponse handleCreateInterpretationTemplate(
      const RouteContext &ctx,
      const std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleUpdateInterpretationTemplate(
      const RouteContext &ctx,
      const std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleDeleteInterpretationTemplate(const RouteContext &ctx) const;

  // License Management Endpoints
  ApiResponse handleGetLicense(const RouteContext &ctx) const;
  ApiResponse handleActivateLicense(const RouteContext &ctx, const std::string &body) const;

  // Quality Control (ISO 15189 Westgard & Levey-Jennings)
  ApiResponse handleGetQcLots(const RouteContext &ctx) const;
  ApiResponse handleCreateQcLot(const RouteContext &ctx,
                                std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleGetQcRuns(const RouteContext &ctx) const;
  ApiResponse handleRecordQcRun(const RouteContext &ctx,
                                std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleRecordQcCapa(const RouteContext &ctx,
                                 std::unordered_map<std::string, std::string> &payload) const;

  // Analyzer Interfacing & Queue
  ApiResponse handleGetAnalyzers(const RouteContext &ctx) const;
  ApiResponse handleCreateAnalyzer(const RouteContext &ctx,
                                   std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleGetAnalyzerInbox(const RouteContext &ctx) const;
  ApiResponse handleSimulateAnalyzerPacket(const RouteContext &ctx,
                                           std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleMatchAnalyzerResult(const RouteContext &ctx,
                                        std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleDismissAnalyzerResult(const RouteContext &ctx) const;

  // B2B Partner & Institutional Client Management (ISO 15189)
  ApiResponse handleGetB2bClients(const RouteContext &ctx) const;
  ApiResponse handleCreateB2bClient(const RouteContext &ctx,
                                    std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleGetB2bClient(const RouteContext &ctx) const;
  ApiResponse handleUpdateB2bClient(const RouteContext &ctx,
                                    std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleDeleteB2bClient(const RouteContext &ctx) const;
  ApiResponse handleGetB2bPriceRules(const RouteContext &ctx) const;
  ApiResponse handleUpdateB2bPriceRules(const RouteContext &ctx,
                                        const std::string &body) const;
  ApiResponse handleCalculateB2bPricing(const RouteContext &ctx,
                                        std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleGetB2bTransactions(const RouteContext &ctx) const;
  ApiResponse handleCreateB2bPayment(const RouteContext &ctx,
                                     std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleGetHomeVisits(const RouteContext &ctx) const;
  ApiResponse handleCreateHomeVisit(const RouteContext &ctx,
                                    std::unordered_map<std::string, std::string> &payload) const;
  ApiResponse handleUpdateHomeVisit(const RouteContext &ctx,
                                    std::unordered_map<std::string, std::string> &payload) const;

  // JWT validation helper
  std::optional<auth::JwtAuth::TokenPayload>
  extractAndValidateJwt(const std::unordered_map<std::string, std::string> &headers);

  std::shared_ptr<db::IDatabase> database_;
  std::unique_ptr<auth::JwtAuth> jwtAuth_;
  // Token blacklist: maps token → expiry time_point.
  // Expired entries are pruned on every logout to prevent unbounded growth.
  mutable std::unordered_map<std::string, std::chrono::steady_clock::time_point> tokenBlacklist_;
  mutable std::mutex blacklistMutex_;

  // Server-side TOTP enrollment sessions: userId → (secret, expiry).
  // The client never supplies the secret at verify time — only the 6-digit code.
  struct PendingEnrollment {
    std::string secret;
    std::chrono::steady_clock::time_point expiry;
  };
  mutable std::unordered_map<int, PendingEnrollment> pendingEnrollments_;
  mutable std::mutex enrollmentMutex_;
};

class ApiServer {
public:
  ApiServer(std::shared_ptr<db::IDatabase> database, int port = 8080);

  bool run();
  void stop();
  ~ApiServer();

  /**
   * @brief Enable TLS/HTTPS support
   *
   * @param certPath Path to PEM-encoded certificate file
   * @param keyPath Path to PEM-encoded private key file
   * @return true if TLS enabled successfully, false otherwise
   */
  bool enableTls(const std::string& certPath, const std::string& keyPath);

  /**
   * @brief Disable TLS (use plain HTTP)
   */
  void disableTls();

  /**
   * @brief Check if TLS is enabled
   *
   * @return true if TLS enabled, false otherwise
   */
  bool isTlsEnabled() const;

  /**
   * @brief Get last TLS error message
   *
   * @return Error message string
   */
  std::string getTlsError() const;

  /**
   * @brief Validate an HTTP Origin string according to RFC 6454.
   *
   * Enforces valid scheme (http/https/app/vscode-webview), host, and optional port.
   * Rejects malformed values, path/query/fragment components, credentials, and control characters.
   *
   * @param rawOrigin The input origin string
   * @param sanitizedOrigin Output normalized canonical origin if valid
   * @param errReason Output diagnostic reason if validation fails
   * @return true if valid, false otherwise
   */
  static bool validateOrigin(const std::string &rawOrigin,
                             std::string &sanitizedOrigin,
                             std::string &errReason);

  /**
   * @brief Get configured and validated CORS origin
   */
  [[nodiscard]] const std::string &getCorsOrigin() const { return corsOrigin_; }

private:
  bool bindAndListen();
  void serveLoop();
  void handleClient(int clientFd);
  void handleClientTls(int clientFd);
  void handleClientPlain(int clientFd);

  // Thread-pool configuration
  static constexpr int kMaxThreads = 128;

  std::shared_ptr<db::IDatabase> database_;
  ApiRouter router_;
  int port_;
  int serverFd_;
  std::atomic<bool> running_;
  std::atomic<int> activeConnections_{0};
  std::unique_ptr<TlsContext> tlsContext_;
  bool tlsEnabled_;
  std::string corsOrigin_;

  // Rate limiting: IP → (attempts, window_start)
  std::unordered_map<std::string, std::pair<int, std::chrono::steady_clock::time_point>> loginAttempts_;
  std::mutex loginMutex_;
  bool isRateLimited(const std::string &ip);
};

} // namespace api
} // namespace opensylab

#endif // OPENSYLAB_APISERVER_H
