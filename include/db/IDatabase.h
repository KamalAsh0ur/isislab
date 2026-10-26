#pragma once

#include "core/AuditEntry.h"
#include "core/SpecimenType.h"
#include "core/Analyzer.h"
#include "core/Method.h"
#include "core/Laboratory.h"
#include "core/Unit.h"
#include "core/UnitConversion.h"
#include "core/ReferenceSource.h"
#include "core/ReferenceInterval.h"
#include "core/ReferenceIntervalCondition.h"
#include "core/ReferenceIntervalVerification.h"
#include "core/CriticalLimit.h"
#include "core/DecisionLimit.h"
#include "core/TherapeuticRange.h"
#include "core/ResultOption.h"
#include "core/CriticalNotification.h"
#include "core/Order.h"
#include "core/Patient.h"
#include "core/Sample.h"
#include "core/TestDefinition.h"
#include "core/TestProfile.h"
#include "core/TestResult.h"
#include "core/User.h"
#include "core/Visit.h"
#include "core/Report.h"
#include "core/Invoice.h"
#include "core/Payment.h"
#include "core/InventoryItem.h"
#include "core/ReferralLab.h"
#include "core/SampleReferral.h"
#include "core/PatientConsent.h"
#include "core/ClinicalInterpretation.h"
#include "core/ClinicalInterpretationVersion.h"
#include "core/InterpretationTemplate.h"
#include "core/Expense.h"
#include "core/QualityControl.h"
#include "core/AnalyzerDevice.h"
#include "core/B2bClient.h"
#include <ctime>
#include <memory>
#include <optional>
#include <string>
#include <unordered_map>
#include <vector>

namespace opensylab {
namespace db {

/**
 * @brief Abstract database interface for OpenSylab LIMS
 *
 * Pure virtual interface that decouples all consumers from the concrete
 * database backend (SQLite, PostgreSQL, …). Any backend must implement
 * this interface; callers depend only on IDatabase.
 *
 * v0.9.0: SQLiteDatabase (via Database) is the production backend.
 *         PostgreSQLDatabase is a stub scheduled for full implementation
 *         in v1.1.
 */
class IDatabase {
public:
  // -----------------------------------------------------------------------
  // Nested types (shared between all implementations)
  // -----------------------------------------------------------------------

  struct SampleFilter {
    std::string query;
    std::string status;
    std::optional<std::time_t> fromDate;
    std::optional<std::time_t> toDate;
    bool excludeArchived = false;
    std::optional<int> limit;
    std::optional<int> offset;
  };

  struct OrderFilter {
    std::string status;
    std::string sampleId;
    std::string priority;
    std::optional<int> patientId;
    std::optional<int> limit;
    std::optional<int> offset;
  };

  struct AuditLogFilter {
    std::optional<std::string> user;
    std::optional<core::AuditEntry::ActionType> action;
    std::optional<core::AuditEntry::EntityType> entity;
    std::optional<std::string> entityId;
    std::optional<std::time_t> fromTime;
    std::optional<std::time_t> toTime;
    int limit = 1000;
  };

  struct DiagnosticsFilter {
    std::optional<core::AuditEntry::EntityType> component;
    std::optional<std::time_t> fromTime;
    std::optional<std::time_t> toTime;
    int limit = 200;
  };

  enum class AuthMethod { LOCAL, LDAP };

  struct AuthResult {
    std::unique_ptr<core::User> user;
    AuthMethod method = AuthMethod::LOCAL;
    bool requiresMfa = false;
    std::string mfaSecret;
    std::string message;
  };

  struct StatusCount {
    std::string status;
    int count = 0;
  };

  struct EntityStats {
    int total = 0;
    std::vector<StatusCount> byStatus;
  };

  struct StatsFilter {
    std::optional<std::time_t> fromDate;
    std::optional<std::time_t> toDate;
    std::optional<std::string> status;
  };

  struct HealthStatus {
    bool dbOpen = false;
    bool schemaOk = false;
    std::vector<std::string> missingTables;
  };

  struct SessionInfo {
    int id = 0;
    int userId = 0;
    std::string username;
    std::string method;
    std::time_t loginTs = 0;
    std::optional<std::time_t> logoutTs;
    std::string details;
  };

  struct BatchInsertError {
    size_t index = 0;
    std::string message;
  };

  struct BatchInsertResult {
    size_t inserted = 0;
    std::vector<BatchInsertError> failures;
  };

  // -----------------------------------------------------------------------
  // Lifecycle
  // -----------------------------------------------------------------------

  virtual ~IDatabase() = default;

  [[nodiscard]] virtual bool open() = 0;
  virtual bool close() = 0;
  [[nodiscard]] virtual bool isOpen() const = 0;

  // -----------------------------------------------------------------------
  // Schema
  // -----------------------------------------------------------------------

  [[nodiscard]] virtual bool initializeSchema() = 0;
  virtual void ensureAdminAccount() {}

  // -----------------------------------------------------------------------
  // System health
  // -----------------------------------------------------------------------

  [[nodiscard]] virtual HealthStatus getHealthStatus() = 0;
  [[nodiscard]] virtual std::string getDbPath() const { return ""; }

  // -----------------------------------------------------------------------
  // Patients
  // -----------------------------------------------------------------------

  [[nodiscard]] virtual bool createPatient(const core::Patient &patient,
                                           const std::string &actor = "") = 0;
  [[nodiscard]] virtual std::unique_ptr<core::Patient> getPatient(int id) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::Patient>>
  searchPatients(const std::string &query) = 0;
  [[nodiscard]] virtual bool updatePatient(const core::Patient &patient,
                                           const std::string &actor = "") = 0;

  // -----------------------------------------------------------------------
  // Visits
  // -----------------------------------------------------------------------

  [[nodiscard]] virtual bool createVisit(const core::Visit &visit,
                                         const std::string &actor = "") = 0;
  [[nodiscard]] virtual std::unique_ptr<core::Visit> getVisit(int id) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::Visit>>
  getVisitsByPatient(int patientId) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::Visit>>
  getVisitsByDateRange(std::time_t fromDate, std::time_t toDate) = 0;

  // -----------------------------------------------------------------------
  // Test Catalog
  // -----------------------------------------------------------------------

  [[nodiscard]] virtual bool createTestDefinition(const core::TestDefinition &testDef,
                                                  const std::string &actor = "") = 0;
  [[nodiscard]] virtual std::unique_ptr<core::TestDefinition> getTestDefinition(int id) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::TestDefinition>>
  getAllTestDefinitions() = 0;
  [[nodiscard]] virtual bool updateTestDefinition(const core::TestDefinition &testDef,
                                                  const std::string &actor = "") = 0;

  [[nodiscard]] virtual bool createTestProfile(const core::TestProfile &profile,
                                               const std::string &actor = "") = 0;
  [[nodiscard]] virtual std::unique_ptr<core::TestProfile> getTestProfile(int id) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::TestProfile>>
  getAllTestProfiles() = 0;
  [[nodiscard]] virtual bool updateTestProfile(const core::TestProfile &profile,
                                               const std::string &actor = "") = 0;

  // -----------------------------------------------------------------------
  // Financial Accounting (Billing, Invoices, Expenses, Financial Statements)
  // -----------------------------------------------------------------------

  struct FinancialSummary {
    double totalRevenue{0.0};
    double totalCollected{0.0};
    double accountsReceivable{0.0};
    double totalExpenses{0.0};
    double netProfit{0.0};
    std::unordered_map<std::string, double> expensesByCategory;
    std::unordered_map<std::string, double> revenueByStatus;
  };

  [[nodiscard]] virtual bool createInvoice(const core::Invoice &invoice,
                                           const std::string &actor = "") = 0;
  [[nodiscard]] virtual std::unique_ptr<core::Invoice> getInvoice(int id) = 0;
  [[nodiscard]] virtual std::unique_ptr<core::Invoice>
  getInvoiceByNumber(const std::string &invoiceNumber) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::Invoice>>
  getInvoicesByVisit(int visitId) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::Invoice>>
  getInvoices(const std::string &status = "", const std::string &query = "",
              int limit = 100, int offset = 0) = 0;
  [[nodiscard]] virtual bool updateInvoice(const core::Invoice &invoice,
                                           const std::string &actor = "") = 0;
  [[nodiscard]] virtual bool createPayment(const core::Payment &payment,
                                           const std::string &actor = "") = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::Payment>>
  getPaymentsByInvoice(int invoiceId) = 0;

  [[nodiscard]] virtual bool createExpense(const core::Expense &expense,
                                           const std::string &actor = "") = 0;
  [[nodiscard]] virtual std::unique_ptr<core::Expense> getExpense(int id) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::Expense>>
  listExpenses(const std::string &category = "", std::time_t from = 0,
               std::time_t to = 0, int limit = 100, int offset = 0) = 0;
  [[nodiscard]] virtual int getExpensesCount(const std::string &category = "",
                                             std::time_t from = 0,
                                             std::time_t to = 0) = 0;
  [[nodiscard]] virtual bool deleteExpense(int id,
                                           const std::string &actor = "") = 0;
  [[nodiscard]] virtual FinancialSummary
  getFinancialSummary(std::time_t from = 0, std::time_t to = 0) = 0;

  // -----------------------------------------------------------------------
  // Inventory
  // -----------------------------------------------------------------------

  [[nodiscard]] virtual bool createInventoryItem(const core::InventoryItem &item,
                                                 const std::string &actor = "") = 0;
  [[nodiscard]] virtual std::unique_ptr<core::InventoryItem> getInventoryItem(int id) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::InventoryItem>>
  listInventoryItems() = 0;
  [[nodiscard]] virtual bool updateInventoryItem(const core::InventoryItem &item,
                                                 const std::string &actor = "") = 0;
  [[nodiscard]] virtual bool deleteInventoryItem(int id,
                                                 const std::string &actor = "") = 0;
  [[nodiscard]] virtual int getLowStockCount() = 0;

  // -----------------------------------------------------------------------
  // Samples
  // -----------------------------------------------------------------------

  [[nodiscard]] virtual bool createSample(const core::Sample &sample,
                                          const std::string &actor = "") = 0;
  [[nodiscard]] virtual std::unique_ptr<core::Sample> getSample(int id) = 0;
  [[nodiscard]] virtual std::unique_ptr<core::Sample>
  getSampleByBarcode(const std::string &barcode) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::Sample>>
  getAllSamples() = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::Sample>>
  getSamplesByFilter(const SampleFilter &filter) = 0;
  [[nodiscard]] virtual int getSamplesCount(const SampleFilter &filter) = 0;
  [[nodiscard]] virtual bool updateSample(const core::Sample &sample,
                                          const std::string &actor = "") = 0;
  [[nodiscard]] virtual bool deleteSample(int id,
                                          const std::string &actor = "") = 0;
  [[nodiscard]] virtual bool
  exportSamplesToCsv(const std::string &filePath) = 0;

  [[nodiscard]] virtual BatchInsertResult
  createSamplesBatch(const std::vector<core::Sample> &samples,
                     const std::string &actor = "") = 0;

  // -----------------------------------------------------------------------
  // Orders
  // -----------------------------------------------------------------------

  [[nodiscard]] virtual bool createOrder(const core::Order &order,
                                         const std::string &actor = "") = 0;
  [[nodiscard]] virtual std::unique_ptr<core::Order> getOrder(int id) = 0;
  [[nodiscard]] virtual std::unique_ptr<core::Order>
  getOrderByOrderId(const std::string &orderId) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::Order>>
  getOrdersBySampleId(const std::string &sampleId) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::Order>>
  getAllOrders() = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::Order>>
  getOrdersByFilter(const OrderFilter &filter) = 0;
  [[nodiscard]] virtual int getOrdersCount(const OrderFilter &filter) = 0;
  [[nodiscard]] virtual bool updateOrder(const core::Order &order,
                                         const std::string &actor = "") = 0;
  [[nodiscard]] virtual bool deleteOrder(int id,
                                         const std::string &actor = "") = 0;

  // -----------------------------------------------------------------------
  // TestResults
  // -----------------------------------------------------------------------

  [[nodiscard]] virtual bool
  createTestResult(const core::TestResult &result,
                   const std::string &actor = "") = 0;
  [[nodiscard]] virtual std::unique_ptr<core::TestResult>
  getTestResult(int id) = 0;
  [[nodiscard]] virtual std::unique_ptr<core::TestResult>
  getTestResultByResultId(const std::string &resultId) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::TestResult>>
  getTestResultsByOrderId(int orderId,
                          std::optional<int> limit = std::nullopt,
                          std::optional<int> offset = std::nullopt) = 0;
  [[nodiscard]] virtual int
  getTestResultsCount(std::optional<int> orderIdFilter = std::nullopt) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::TestResult>>
  getAllTestResults(std::optional<int> limit = std::nullopt,
                   std::optional<int> offset = std::nullopt) = 0;

  [[nodiscard]] virtual BatchInsertResult
  createTestResultsBatch(const std::vector<core::TestResult> &results,
                         const std::string &actor = "") = 0;
  [[nodiscard]] virtual bool
  updateTestResult(const core::TestResult &result,
                   const std::string &actor = "") = 0;
  [[nodiscard]] virtual bool
  updateTestResultWithAudit(const core::TestResult &result,
                            const std::string &user) = 0;
  [[nodiscard]] virtual bool
  exportValidatedResultsToCsv(const std::string &filePath,
                               const std::string &user,
                               std::optional<int> orderId = std::nullopt) = 0;
  [[nodiscard]] virtual bool validateTestResult(const std::string &resultId,
                                                const std::string &user) = 0;
  [[nodiscard]] virtual bool deleteTestResult(int id,
                                              const std::string &actor = "") = 0;

  // -----------------------------------------------------------------------
  // Reports
  // -----------------------------------------------------------------------

  [[nodiscard]] virtual bool
  createReport(const core::Report &report,
               const std::string &actor = "") = 0;
  [[nodiscard]] virtual std::unique_ptr<core::Report>
  getReport(int id) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::Report>>
  getReportsByEntity(core::Report::ReportType type, const std::string &entityId) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::Report>>
  listReports(std::optional<int> limit = std::nullopt,
              std::optional<int> offset = std::nullopt) = 0;
  [[nodiscard]] virtual int
  getReportsCount() = 0;

  // -----------------------------------------------------------------------
  // Statistics
  // -----------------------------------------------------------------------

  [[nodiscard]] virtual EntityStats
  getSampleStats(const StatsFilter &filter = StatsFilter{}) = 0;
  [[nodiscard]] virtual EntityStats
  getOrderStats(const StatsFilter &filter = StatsFilter{}) = 0;
  [[nodiscard]] virtual EntityStats
  getResultStats(const StatsFilter &filter = StatsFilter{}) = 0;
  [[nodiscard]] virtual std::vector<StatusCount> getOrderPriorityStats() = 0;
  [[nodiscard]] virtual int getCriticalResultCount() = 0;
  [[nodiscard]] virtual bool
  exportStatsReportToCsv(const std::string &filePath,
                          const StatsFilter &sampleFilter,
                          const StatsFilter &orderFilter,
                          const StatsFilter &resultFilter,
                          const std::string &actor) = 0;

  // -----------------------------------------------------------------------
  // Audit log
  // -----------------------------------------------------------------------

  [[nodiscard]] virtual bool logAudit(const core::AuditEntry &entry) = 0;
  [[nodiscard]] virtual std::string getLastAuditHash() = 0;
  [[nodiscard]] virtual bool verifyAuditChain(std::string &firstBrokenAt) = 0;
  virtual void setAuditHmacKey(const std::string &key) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::AuditEntry>>
  getAuditLog(int limit = 1000) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::AuditEntry>>
  getAuditLogByEntity(core::AuditEntry::EntityType entity,
                      const std::string &entityId) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::AuditEntry>>
  getAuditLogFiltered(const AuditLogFilter &filter) = 0;
  [[nodiscard]] virtual bool
  exportAuditLogToCsv(const std::string &filePath, const AuditLogFilter &filter,
                      const std::string &actor, int &exportedCount) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::AuditEntry>>
  getDiagnosticsLogs(const DiagnosticsFilter &filter) = 0;
  [[nodiscard]] virtual bool
  exportDiagnosticsLogsToCsv(const std::string &filePath,
                              const DiagnosticsFilter &filter,
                              const std::string &actor,
                              int &exportedCount) = 0;

  // -----------------------------------------------------------------------
  // Audit helper actions
  // -----------------------------------------------------------------------

  virtual void logSampleAction(core::AuditEntry::ActionType action,
                                const std::string &sampleId,
                                const std::string &user,
                                const std::string &details = "") = 0;
  virtual void logOrderAction(core::AuditEntry::ActionType action,
                               const std::string &orderId,
                               const std::string &user,
                               const std::string &details = "") = 0;
  virtual void logResultAction(core::AuditEntry::ActionType action,
                                const std::string &resultId,
                                const std::string &user,
                                const std::string &details = "") = 0;
  virtual void logUserAction(core::AuditEntry::ActionType action,
                              const std::string &username,
                              const std::string &user,
                              const std::string &details = "") = 0;
  virtual void logRoleAction(core::AuditEntry::ActionType action,
                              const std::string &roleName,
                              const std::string &user,
                              const std::string &details = "") = 0;
  [[nodiscard]] virtual bool
  logSupportAccess(core::AuditEntry::EntityType entity,
                   const std::string &entityId, const std::string &user,
                   const std::string &details = "") = 0;
  [[nodiscard]] virtual bool
  logResultRetryImport(const std::vector<std::string> &resultIds,
                       const std::string &user,
                       const std::string &filePath) = 0;

  // -----------------------------------------------------------------------
  // API keys
  // -----------------------------------------------------------------------

  [[nodiscard]] virtual bool upsertApiKey(const std::string &key,
                                          bool active = true,
                                          const std::string &role = "OPERATOR",
                                          const std::string &actor = "") = 0;
  [[nodiscard]] virtual std::optional<std::string>
  isApiKeyValid(const std::string &key) = 0;
  virtual bool persistBlacklistedToken(const std::string &token,
                                       std::time_t expiresAt) = 0;
  [[nodiscard]] virtual bool isTokenBlacklisted(const std::string &token) = 0;
  [[nodiscard]] virtual std::vector<std::pair<std::string, std::time_t>>
  loadActiveBlacklistedTokens() = 0;
  virtual void pruneExpiredBlacklistedTokens() = 0;

  // -----------------------------------------------------------------------
  // Retention
  // -----------------------------------------------------------------------

  [[nodiscard]] virtual int getRetentionDays() = 0;
  [[nodiscard]] virtual bool setRetentionDays(int days) = 0;
  [[nodiscard]] virtual bool applyAuditRetention(const std::string &actor,
                                                  int &purgedCount) = 0;

  // -----------------------------------------------------------------------
  // Users
  // -----------------------------------------------------------------------

  [[nodiscard]] virtual bool createUser(const core::User &user,
                                        const std::string &actor = "") = 0;
  [[nodiscard]] virtual std::unique_ptr<core::User> getUser(int id) = 0;
  [[nodiscard]] virtual std::unique_ptr<core::User>
  getUserByUsername(const std::string &username) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::User>>
  getAllUsers() = 0;
  [[nodiscard]] virtual bool updateUser(const core::User &user,
                                        const std::string &actor = "") = 0;
  [[nodiscard]] virtual bool updateUserAvatar(int userId,
                                              const std::string &avatar,
                                              const std::string &actor = "") = 0;
  [[nodiscard]] virtual bool deleteUser(int id,
                                        const std::string &actor = "") = 0;

  // -----------------------------------------------------------------------
  // Roles & permissions
  // -----------------------------------------------------------------------

  [[nodiscard]] virtual bool
  createRole(const std::string &name,
             const std::vector<std::string> &permissions,
             const std::string &actor = "") = 0;
  [[nodiscard]] virtual bool
  updateRole(const std::string &name,
             const std::vector<std::string> &permissions,
             const std::string &actor = "") = 0;
  [[nodiscard]] virtual std::vector<std::string>
  getRolePermissions(const std::string &name) = 0;
  [[nodiscard]] virtual std::vector<std::string> getAllRoles() = 0;
  [[nodiscard]] virtual bool assignUserRole(int userId,
                                            const std::string &roleName,
                                            const std::string &actor = "") = 0;

  // -----------------------------------------------------------------------
  // Auth config, LDAP, MFA
  // -----------------------------------------------------------------------

  [[nodiscard]] virtual bool setAuthConfig(const std::string &key,
                                           const std::string &value) = 0;
  [[nodiscard]] virtual std::optional<std::string>
  getAuthConfig(const std::string &key) = 0;
  [[nodiscard]] virtual bool setLdapEnabled(bool enabled) = 0;
  [[nodiscard]] virtual bool isLdapEnabled() = 0;
  [[nodiscard]] virtual bool upsertLdapUser(const std::string &username,
                                            const std::string &passwordHash,
                                            bool active, bool mfaRequired,
                                            const std::string &mfaSecret) = 0;
  [[nodiscard]] virtual bool
  setUserMfaRequirement(const std::string &username, bool required,
                         const std::string &mfaSecret) = 0;
  [[nodiscard]] virtual bool
  setRoleMfaRequirement(const std::string &roleName, bool required) = 0;
  [[nodiscard]] virtual bool
  isMfaRequiredForUser(const std::string &username,
                        const std::string &roleName) = 0;
  [[nodiscard]] virtual bool verifyUserMfa(const std::string &username,
                                           const std::string &code) = 0;

  // MFA enrollment
  [[nodiscard]] virtual std::string generateMfaSecret() = 0;
  [[nodiscard]] virtual std::string
  getMfaEnrollmentUri(const std::string &username,
                      const std::string &base32Secret) = 0;
  [[nodiscard]] virtual bool setUserMfaSecret(
      int userId, const std::string &base32Secret,
      int64_t initialUsedStep = -1) = 0;
  [[nodiscard]] virtual bool disableUserMfa(int userId,
                                           const std::string &actor = "") = 0;
  // Verify a TOTP code against a raw Base32 secret (for enrollment).
  // Sets matchedStep to the consumed time-step on success so the caller can
  // pass it to setUserMfaSecret, preventing replay of the enrollment code.
  [[nodiscard]] virtual bool
  verifyMfaCodeForEnrollment(const std::string &base32Secret,
                              const std::string &code,
                              int64_t &matchedStep) = 0;
  // Verify TOTP code with replay prevention (for login — updates last-used step)
  [[nodiscard]] virtual bool
  verifyAndConsumeMfaCode(const std::string &username,
                           const std::string &secret,
                           const std::string &code) = 0;

  // -----------------------------------------------------------------------
  // Session tracking
  // -----------------------------------------------------------------------

  [[nodiscard]] virtual bool startSession(int userId,
                                          const std::string &username,
                                          AuthMethod method,
                                          const std::string &details = "") = 0;
  [[nodiscard]] virtual bool endSession(int userId, const std::string &username,
                                        const std::string &reason = "") = 0;
  [[nodiscard]] virtual std::optional<int> getActiveSessionId(int userId) = 0;
  [[nodiscard]] virtual int getActiveSessionCount(int userId) = 0;
  [[nodiscard]] virtual int getSessionCount(int userId) = 0;
  [[nodiscard]] virtual bool hasActiveSession(int userId) = 0;
  [[nodiscard]] virtual std::optional<SessionInfo>
  getSessionById(int sessionId) = 0;
  [[nodiscard]] virtual std::optional<SessionInfo>
  getLatestSessionForUser(int userId) = 0;
  virtual int expireStaleSessionsOlderThan(int maxLifetimeSeconds) = 0;

  // -----------------------------------------------------------------------
  // Authentication
  // -----------------------------------------------------------------------

  [[nodiscard]] virtual AuthResult
  authenticatePrimary(const std::string &username,
                      const std::string &password) = 0;
  [[nodiscard]] virtual std::unique_ptr<core::User>
  authenticateUser(const std::string &username, const std::string &password,
                   const std::optional<std::string> &mfaCode = std::nullopt) = 0;

  // -----------------------------------------------------------------------
  // Error handling
  // -----------------------------------------------------------------------

  [[nodiscard]] virtual std::time_t getPasswordChangedAt(int userId) = 0;

  [[nodiscard]] virtual std::string getLastError() const = 0;
  [[nodiscard]] virtual bool hasError() const = 0;
  virtual void clearError() = 0;

  // -----------------------------------------------------------------------
  // Backup & Restore
  // -----------------------------------------------------------------------

  [[nodiscard]] virtual bool createBackup(const std::string &destPath) = 0;
  [[nodiscard]] virtual bool restoreBackup(const std::string &srcPath) = 0;
  // -----------------------------------------------------------------------
  // Master Reference Library
  // -----------------------------------------------------------------------
  [[nodiscard]] virtual bool createSpecimenType(const core::SpecimenType &item) = 0;
  [[nodiscard]] virtual std::unique_ptr<core::SpecimenType> getSpecimenType(int id) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::SpecimenType>> getAllSpecimenTypes() = 0;
  [[nodiscard]] virtual bool updateSpecimenType(const core::SpecimenType &item) = 0;
  [[nodiscard]] virtual bool deleteSpecimenType(int id) = 0;

  [[nodiscard]] virtual bool createAnalyzer(const core::Analyzer &item) = 0;
  [[nodiscard]] virtual std::unique_ptr<core::Analyzer> getAnalyzer(int id) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::Analyzer>> getAllAnalyzers() = 0;
  [[nodiscard]] virtual bool updateAnalyzer(const core::Analyzer &item) = 0;
  [[nodiscard]] virtual bool deleteAnalyzer(int id) = 0;

  [[nodiscard]] virtual bool createMethod(const core::Method &item) = 0;
  [[nodiscard]] virtual std::unique_ptr<core::Method> getMethod(int id) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::Method>> getAllMethods() = 0;
  [[nodiscard]] virtual bool updateMethod(const core::Method &item) = 0;
  [[nodiscard]] virtual bool deleteMethod(int id) = 0;

  [[nodiscard]] virtual bool createLaboratory(const core::Laboratory &item) = 0;
  [[nodiscard]] virtual std::unique_ptr<core::Laboratory> getLaboratory(int id) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::Laboratory>> getAllLaboratorys() = 0;
  [[nodiscard]] virtual bool updateLaboratory(const core::Laboratory &item) = 0;
  [[nodiscard]] virtual bool deleteLaboratory(int id) = 0;

  [[nodiscard]] virtual bool createUnit(const core::Unit &item) = 0;
  [[nodiscard]] virtual std::unique_ptr<core::Unit> getUnit(int id) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::Unit>> getAllUnits() = 0;
  [[nodiscard]] virtual bool updateUnit(const core::Unit &item) = 0;
  [[nodiscard]] virtual bool deleteUnit(int id) = 0;

  [[nodiscard]] virtual bool createUnitConversion(const core::UnitConversion &item) = 0;
  [[nodiscard]] virtual std::unique_ptr<core::UnitConversion> getUnitConversion(int id) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::UnitConversion>> getAllUnitConversions() = 0;
  [[nodiscard]] virtual bool updateUnitConversion(const core::UnitConversion &item) = 0;
  [[nodiscard]] virtual bool deleteUnitConversion(int id) = 0;

  [[nodiscard]] virtual bool createReferenceSource(const core::ReferenceSource &item) = 0;
  [[nodiscard]] virtual std::unique_ptr<core::ReferenceSource> getReferenceSource(int id) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::ReferenceSource>> getAllReferenceSources() = 0;
  [[nodiscard]] virtual bool updateReferenceSource(const core::ReferenceSource &item) = 0;
  [[nodiscard]] virtual bool deleteReferenceSource(int id) = 0;

  [[nodiscard]] virtual bool createReferenceInterval(const core::ReferenceInterval &item) = 0;
  [[nodiscard]] virtual std::unique_ptr<core::ReferenceInterval> getReferenceInterval(int id) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::ReferenceInterval>> getAllReferenceIntervals() = 0;
  [[nodiscard]] virtual bool updateReferenceInterval(const core::ReferenceInterval &item) = 0;
  [[nodiscard]] virtual bool deleteReferenceInterval(int id) = 0;

  [[nodiscard]] virtual bool createReferenceIntervalCondition(const core::ReferenceIntervalCondition &item) = 0;
  [[nodiscard]] virtual std::unique_ptr<core::ReferenceIntervalCondition> getReferenceIntervalCondition(int id) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::ReferenceIntervalCondition>> getConditionsForInterval(int intervalId) = 0;
  [[nodiscard]] virtual bool updateReferenceIntervalCondition(const core::ReferenceIntervalCondition &item) = 0;
  [[nodiscard]] virtual bool deleteReferenceIntervalCondition(int id) = 0;

  [[nodiscard]] virtual bool createReferenceIntervalVerification(const core::ReferenceIntervalVerification &item) = 0;
  [[nodiscard]] virtual std::unique_ptr<core::ReferenceIntervalVerification> getReferenceIntervalVerification(int id) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::ReferenceIntervalVerification>> getVerificationsForInterval(int intervalId) = 0;
  [[nodiscard]] virtual bool updateReferenceIntervalVerification(const core::ReferenceIntervalVerification &item) = 0;
  [[nodiscard]] virtual bool deleteReferenceIntervalVerification(int id) = 0;

  [[nodiscard]] virtual bool createCriticalLimit(const core::CriticalLimit &item) = 0;
  [[nodiscard]] virtual std::unique_ptr<core::CriticalLimit> getCriticalLimit(int id) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::CriticalLimit>> getAllCriticalLimits() = 0;
  [[nodiscard]] virtual bool updateCriticalLimit(const core::CriticalLimit &item) = 0;
  [[nodiscard]] virtual bool deleteCriticalLimit(int id) = 0;

  [[nodiscard]] virtual bool createDecisionLimit(const core::DecisionLimit &item) = 0;
  [[nodiscard]] virtual std::unique_ptr<core::DecisionLimit> getDecisionLimit(int id) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::DecisionLimit>> getAllDecisionLimits() = 0;
  [[nodiscard]] virtual bool updateDecisionLimit(const core::DecisionLimit &item) = 0;
  [[nodiscard]] virtual bool deleteDecisionLimit(int id) = 0;

  [[nodiscard]] virtual bool createTherapeuticRange(const core::TherapeuticRange &item) = 0;
  [[nodiscard]] virtual std::unique_ptr<core::TherapeuticRange> getTherapeuticRange(int id) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::TherapeuticRange>> getAllTherapeuticRanges() = 0;
  [[nodiscard]] virtual bool updateTherapeuticRange(const core::TherapeuticRange &item) = 0;
  [[nodiscard]] virtual bool deleteTherapeuticRange(int id) = 0;

  [[nodiscard]] virtual bool createResultOption(const core::ResultOption &item) = 0;
  [[nodiscard]] virtual std::unique_ptr<core::ResultOption> getResultOption(int id) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::ResultOption>> getOptionsForTest(int testId) = 0;
  [[nodiscard]] virtual bool updateResultOption(const core::ResultOption &item) = 0;
  [[nodiscard]] virtual bool deleteResultOption(int id) = 0;

  [[nodiscard]] virtual bool createCriticalNotification(const core::CriticalNotification &item) = 0;
  [[nodiscard]] virtual std::unique_ptr<core::CriticalNotification> getCriticalNotification(int id) = 0;
  [[nodiscard]] virtual std::vector<std::unique_ptr<core::CriticalNotification>> getNotificationsForResult(int resultId) = 0;
  [[nodiscard]] virtual bool updateCriticalNotification(const core::CriticalNotification &item) = 0;
  [[nodiscard]] virtual bool deleteCriticalNotification(int id) = 0;

  // Patient History
  [[nodiscard]] virtual std::vector<core::TestResult> getPatientHistory(
      const std::string& patientId, 
      const std::string& dateFrom = "", 
      const std::string& dateTo = "", 
      int departmentId = 0, 
      int testDefinitionId = 0) = 0;

  // Report Versioning
  [[nodiscard]] virtual bool saveReportVersion(const core::Report& report) = 0;
  [[nodiscard]] virtual std::vector<core::Report> getReportVersions(const std::string& entityId) = 0;

  // -----------------------------------------------------------------------
  // Lab-to-Lab (Referral Laboratories & Sample Send-outs)
  // -----------------------------------------------------------------------
  [[nodiscard]] virtual bool addReferralLab(const core::ReferralLab &lab, int &outId) = 0;
  [[nodiscard]] virtual bool updateReferralLab(const core::ReferralLab &lab) = 0;
  [[nodiscard]] virtual std::unique_ptr<core::ReferralLab> getReferralLab(int id) = 0;
  [[nodiscard]] virtual std::vector<core::ReferralLab> getReferralLabs(bool onlyActive = false) = 0;
  [[nodiscard]] virtual bool deleteReferralLab(int id) = 0;

  [[nodiscard]] virtual bool addSampleReferral(const core::SampleReferral &referral, int &outId) = 0;
  [[nodiscard]] virtual bool updateSampleReferral(const core::SampleReferral &referral) = 0;
  [[nodiscard]] virtual bool updateSampleReferralStatus(int id, const std::string &status, const std::string &resultsData = "", const std::string &externalRefId = "") = 0;
  [[nodiscard]] virtual std::unique_ptr<core::SampleReferral> getSampleReferral(int id) = 0;
  [[nodiscard]] virtual std::vector<core::SampleReferral> getSampleReferrals(const std::string &status = "", const std::string &sampleId = "") = 0;
  [[nodiscard]] virtual bool deleteSampleReferral(int id) = 0;

  // Patient Consent Management (ISO 15189)
  [[nodiscard]] virtual bool createPatientConsent(const core::PatientConsent &consent, int &outId) = 0;
  [[nodiscard]] virtual bool updatePatientConsent(const core::PatientConsent &consent) = 0;
  [[nodiscard]] virtual bool updatePatientConsentStatus(int id, const std::string &status, const std::string &notes = "") = 0;
  [[nodiscard]] virtual std::unique_ptr<core::PatientConsent> getPatientConsent(int id) = 0;
  [[nodiscard]] virtual std::vector<core::PatientConsent> getPatientConsents(const std::string &patientId) = 0;
  [[nodiscard]] virtual bool deletePatientConsent(int id) = 0;

  // -----------------------------------------------------------------------
  // Clinical Interpretations & Diagnostic Comments (ISO 15189:2022)
  // -----------------------------------------------------------------------
  [[nodiscard]] virtual bool createClinicalInterpretation(
      const core::ClinicalInterpretation &interp,
      const core::ClinicalInterpretationVersion &initialDraft,
      int &outId) = 0;

  [[nodiscard]] virtual std::unique_ptr<core::ClinicalInterpretation> getClinicalInterpretation(int orderId) = 0;
  [[nodiscard]] virtual std::unique_ptr<core::ClinicalInterpretation> getClinicalInterpretationById(const std::string &interpretationId) = 0;
  [[nodiscard]] virtual std::vector<core::ClinicalInterpretationVersion> getClinicalInterpretationVersions(const std::string &interpretationId) = 0;

  [[nodiscard]] virtual bool saveClinicalInterpretationDraft(
      const std::string &interpretationId,
      const core::ClinicalInterpretationVersion &draft,
      const std::string &actor = "") = 0;

  [[nodiscard]] virtual bool signClinicalInterpretation(
      const std::string &interpretationId,
      const std::string &signerUsername,
      const std::string &signerName,
      const std::string &signerTitle,
      const std::string &actor = "") = 0;

  [[nodiscard]] virtual bool amendClinicalInterpretation(
      const std::string &interpretationId,
      const core::ClinicalInterpretationVersion &amendedVersion,
      const std::string &amendmentReason,
      const std::string &signerUsername,
      const std::string &signerName,
      const std::string &signerTitle,
      const std::string &actor = "") = 0;

  [[nodiscard]] virtual bool addInterpretationTemplate(const core::InterpretationTemplate &tpl, int &outId) = 0;
  [[nodiscard]] virtual bool updateInterpretationTemplate(const core::InterpretationTemplate &tpl) = 0;
  [[nodiscard]] virtual std::unique_ptr<core::InterpretationTemplate> getInterpretationTemplate(int id) = 0;
  [[nodiscard]] virtual std::unique_ptr<core::InterpretationTemplate> getInterpretationTemplateByCode(const std::string &code) = 0;
  [[nodiscard]] virtual std::vector<core::InterpretationTemplate> getInterpretationTemplates(const std::string &discipline = "", bool onlyActive = false) = 0;

  // -----------------------------------------------------------------------
  // Quality Control & Levey-Jennings / Westgard Engine (ISO 15189)
  // -----------------------------------------------------------------------
  [[nodiscard]] virtual bool createQcLot(const core::QcLot &lot, int &outId) = 0;
  [[nodiscard]] virtual std::unique_ptr<core::QcLot> getQcLot(int id) = 0;
  [[nodiscard]] virtual std::vector<core::QcLot> getQcLots(const std::string &testCode = "", bool onlyActive = false) = 0;
  [[nodiscard]] virtual bool recordQcRun(const core::QcRun &run, int &outId, const std::string &actor = "") = 0;
  [[nodiscard]] virtual std::vector<core::QcRun> getQcRuns(int lotId, int limit = 50) = 0;
  [[nodiscard]] virtual bool recordQcCorrectiveAction(int runId, const std::string &action, const std::string &actor = "") = 0;
  [[nodiscard]] virtual bool deleteQcLot(int id, const std::string &actor = "") = 0;

  // -----------------------------------------------------------------------
  // Laboratory Analyzer Interfacing & ASTM 1394 Queue
  // -----------------------------------------------------------------------
  [[nodiscard]] virtual bool createAnalyzerDevice(const core::AnalyzerDevice &device, int &outId) = 0;
  [[nodiscard]] virtual std::vector<core::AnalyzerDevice> getAnalyzerDevices(bool onlyActive = false) = 0;
  [[nodiscard]] virtual bool updateAnalyzerStatus(int id, const std::string &status) = 0;
  [[nodiscard]] virtual bool stageAnalyzerResult(const core::AnalyzerResultRecord &rec, int &outId) = 0;
  [[nodiscard]] virtual std::vector<core::AnalyzerResultRecord> getPendingAnalyzerResults(const std::string &barcode = "") = 0;
  [[nodiscard]] virtual bool matchAnalyzerResult(int inboxId, int orderId, const std::string &actor = "") = 0;
  [[nodiscard]] virtual bool dismissAnalyzerResult(int inboxId, const std::string &actor = "") = 0;

  // -----------------------------------------------------------------------
  // B2B Partner & Institutional Client Management (ISO 15189)
  // -----------------------------------------------------------------------
  struct B2bPricingResult {
    double totalStandardPrice{0.0};
    double totalContractPrice{0.0};
    double totalDiscountAmount{0.0};
    double totalCommissionAmount{0.0};
    std::string pricingModel;
  };

  [[nodiscard]] virtual bool addB2bClient(const core::B2bClient &client, int &outId, const std::string &actor = "") = 0;
  [[nodiscard]] virtual std::unique_ptr<core::B2bClient> getB2bClient(int id) = 0;
  [[nodiscard]] virtual std::unique_ptr<core::B2bClient> getB2bClientByCode(const std::string &clientCode) = 0;
  [[nodiscard]] virtual bool updateB2bClient(const core::B2bClient &client, const std::string &actor = "") = 0;
  [[nodiscard]] virtual bool deleteB2bClient(int id, const std::string &actor = "") = 0;
  [[nodiscard]] virtual std::vector<core::B2bClient> getB2bClients(const std::string &type = "", bool onlyActive = false) = 0;

  [[nodiscard]] virtual bool setB2bPriceRule(const core::B2bPriceRule &rule, const std::string &actor = "") = 0;
  [[nodiscard]] virtual std::vector<core::B2bPriceRule> getB2bPriceRules(int b2bClientId) = 0;
  [[nodiscard]] virtual bool deleteB2bPriceRule(int id, const std::string &actor = "") = 0;
  [[nodiscard]] virtual B2bPricingResult calculateB2bPricing(int b2bClientId, const std::vector<int> &testDefIds, const std::vector<int> &profileIds) = 0;

  [[nodiscard]] virtual bool addB2bTransaction(const core::B2bTransaction &tx, int &outId, const std::string &actor = "") = 0;
  [[nodiscard]] virtual std::vector<core::B2bTransaction> getB2bTransactions(int b2bClientId, int64_t fromTs = 0, int64_t toTs = 0, int limit = 100) = 0;

  [[nodiscard]] virtual bool addHomeVisitBooking(const core::HomeVisitBooking &booking, int &outId, const std::string &actor = "") = 0;
  [[nodiscard]] virtual std::unique_ptr<core::HomeVisitBooking> getHomeVisitBooking(int id) = 0;
  [[nodiscard]] virtual bool updateHomeVisitBooking(const core::HomeVisitBooking &booking, const std::string &actor = "") = 0;
  [[nodiscard]] virtual std::vector<core::HomeVisitBooking> getHomeVisitBookings(const std::string &scheduledDate = "", const std::string &status = "") = 0;
};

} // namespace db
} // namespace opensylab
