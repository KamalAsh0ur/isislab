#ifndef OPENSYLAB_DATABASE_H
#define OPENSYLAB_DATABASE_H

#include "db/IDatabase.h"
#include <mutex>

// Forward declaration für SQLite
struct sqlite3;

namespace opensylab {
namespace db {

/**
 * @brief SQLite-backed implementation of IDatabase for OpenSylab LIMS.
 *
 * This class is the canonical production database backend. It implements
 * all IDatabase methods using SQLite via prepared statements.
 *
 * Consumers should depend on IDatabase, not on this concrete class.
 */
class Database : public IDatabase {
public:
  /**
   * @brief Konstruktor
   * @param dbPath Pfad zur SQLite-Datenbankdatei
   */
  explicit Database(const std::string &dbPath);

  /**
   * @brief Destruktor - schließt die Datenbankverbindung
   */
  ~Database() override;

  // Nicht kopierbar oder bewegbar (hat SQLite-Handle)
  Database(const Database &) = delete;
  Database &operator=(const Database &) = delete;
  Database(Database &&) = delete;
  Database &operator=(Database &&) = delete;

  // Datenbankoperationen
  [[nodiscard]] bool open() override;
  bool close() override; // Kein nodiscard - wird im Destruktor ohne Check aufgerufen
  [[nodiscard]] bool isOpen() const override { return isOpen_; }

  /**
   * @brief Initialisiert das Datenbankschema
   * @return true bei Erfolg
   */
  [[nodiscard]] bool initializeSchema() override;
  void ensureAdminAccount() override;

  // Migration
  struct Migration {
    int version;
    std::string description;
    std::string sql;
  };
  [[nodiscard]] int getCurrentSchemaVersion();
  static const std::vector<Migration> &getMigrations();

  // Systemstatus
  [[nodiscard]] HealthStatus getHealthStatus() override;
  [[nodiscard]] std::string getDbPath() const override { return dbPath_; }

  // Patient-Operationen (CRUD)
  [[nodiscard]] bool createPatient(const core::Patient &patient,
                                   const std::string &actor = "") override;
  [[nodiscard]] std::unique_ptr<core::Patient> getPatient(int id) override;
  [[nodiscard]] std::vector<std::unique_ptr<core::Patient>>
  searchPatients(const std::string &query) override;
  [[nodiscard]] bool updatePatient(const core::Patient &patient,
                                   const std::string &actor = "") override;

  // Visit-Operationen (CRUD)
  [[nodiscard]] bool createVisit(const core::Visit &visit,
                                 const std::string &actor = "") override;
  [[nodiscard]] std::unique_ptr<core::Visit> getVisit(int id) override;
  [[nodiscard]] std::vector<std::unique_ptr<core::Visit>>
  getVisitsByPatient(int patientId) override;
  [[nodiscard]] std::vector<std::unique_ptr<core::Visit>>
  getVisitsByDateRange(std::time_t fromDate, std::time_t toDate) override;

  // TestCatalog-Operationen (CRUD)
  [[nodiscard]] bool createTestDefinition(const core::TestDefinition &testDef,
                                          const std::string &actor = "") override;
  [[nodiscard]] std::unique_ptr<core::TestDefinition> getTestDefinition(int id) override;
  [[nodiscard]] std::vector<std::unique_ptr<core::TestDefinition>>
  getAllTestDefinitions() override;
  [[nodiscard]] bool updateTestDefinition(const core::TestDefinition &testDef,
                                          const std::string &actor = "") override;

  [[nodiscard]] bool createTestProfile(const core::TestProfile &profile,
                                       const std::string &actor = "") override;
  [[nodiscard]] std::unique_ptr<core::TestProfile> getTestProfile(int id) override;
  [[nodiscard]] std::vector<std::unique_ptr<core::TestProfile>>
  getAllTestProfiles() override;
  [[nodiscard]] bool updateTestProfile(const core::TestProfile &profile,
                                       const std::string &actor = "") override;

  // Billing Operations (CRUD)
  [[nodiscard]] bool createInvoice(const core::Invoice &invoice,
                                   const std::string &actor = "") override;
  [[nodiscard]] std::unique_ptr<core::Invoice> getInvoice(int id) override;
  [[nodiscard]] std::unique_ptr<core::Invoice>
  getInvoiceByNumber(const std::string &invoiceNumber) override;
  [[nodiscard]] std::vector<std::unique_ptr<core::Invoice>>
  getInvoicesByVisit(int visitId) override;
  [[nodiscard]] std::vector<std::unique_ptr<core::Invoice>>
  getInvoices(const std::string &status = "", const std::string &query = "",
              int limit = 100, int offset = 0) override;
  [[nodiscard]] bool updateInvoice(const core::Invoice &invoice,
                                   const std::string &actor = "") override;

  [[nodiscard]] bool createPayment(const core::Payment &payment,
                                   const std::string &actor = "") override;
  [[nodiscard]] std::vector<std::unique_ptr<core::Payment>>
  getPaymentsByInvoice(int invoiceId) override;

  // Expenses and Financial Accounting
  [[nodiscard]] bool createExpense(const core::Expense &expense,
                                   const std::string &actor = "") override;
  [[nodiscard]] std::unique_ptr<core::Expense> getExpense(int id) override;
  [[nodiscard]] std::vector<std::unique_ptr<core::Expense>>
  listExpenses(const std::string &category = "", std::time_t from = 0,
               std::time_t to = 0, int limit = 100, int offset = 0) override;
  [[nodiscard]] int getExpensesCount(const std::string &category = "",
                                     std::time_t from = 0,
                                     std::time_t to = 0) override;
  [[nodiscard]] bool deleteExpense(int id,
                                   const std::string &actor = "") override;
  [[nodiscard]] FinancialSummary
  getFinancialSummary(std::time_t from = 0, std::time_t to = 0) override;

  // -----------------------------------------------------------------------
  // Inventory
  // -----------------------------------------------------------------------

  [[nodiscard]] bool createInventoryItem(const core::InventoryItem &item,
                                         const std::string &actor = "") override;
  [[nodiscard]] std::unique_ptr<core::InventoryItem> getInventoryItem(int id) override;
  [[nodiscard]] std::vector<std::unique_ptr<core::InventoryItem>>
  listInventoryItems() override;
  [[nodiscard]] bool updateInventoryItem(const core::InventoryItem &item,
                                         const std::string &actor = "") override;
  [[nodiscard]] bool deleteInventoryItem(int id,
                                         const std::string &actor = "") override;
  [[nodiscard]] int getLowStockCount() override;

  // Sample-Operationen (CRUD)
  [[nodiscard]] bool createSample(const core::Sample &sample,
                                  const std::string &actor = "") override;
  [[nodiscard]] std::unique_ptr<core::Sample> getSample(int id) override;
  [[nodiscard]] std::unique_ptr<core::Sample>
  getSampleByBarcode(const std::string &barcode) override;
  [[nodiscard]] std::vector<std::unique_ptr<core::Sample>>
  getAllSamples() override;
  [[nodiscard]] std::vector<std::unique_ptr<core::Sample>>
  getSamplesByFilter(const SampleFilter &filter) override;
  [[nodiscard]] int getSamplesCount(const SampleFilter &filter) override;
  [[nodiscard]] bool updateSample(const core::Sample &sample,
                                  const std::string &actor = "") override;
  [[nodiscard]] bool deleteSample(int id,
                                  const std::string &actor = "") override;
  [[nodiscard]] bool exportSamplesToCsv(const std::string &filePath) override;

  // Order-Operationen (CRUD)
  [[nodiscard]] bool createOrder(const core::Order &order,
                                 const std::string &actor = "") override;
  [[nodiscard]] std::unique_ptr<core::Order> getOrder(int id) override;
  [[nodiscard]] std::unique_ptr<core::Order>
  getOrderByOrderId(const std::string &orderId) override;
  [[nodiscard]] std::vector<std::unique_ptr<core::Order>>
  getOrdersBySampleId(const std::string &sampleId) override;
  [[nodiscard]] std::vector<std::unique_ptr<core::Order>>
  getAllOrders() override;
  [[nodiscard]] std::vector<std::unique_ptr<core::Order>>
  getOrdersByFilter(const OrderFilter &filter) override;
  [[nodiscard]] int getOrdersCount(const OrderFilter &filter) override;
  [[nodiscard]] bool updateOrder(const core::Order &order,
                                 const std::string &actor = "") override;
  [[nodiscard]] bool deleteOrder(int id,
                                 const std::string &actor = "") override;

  // TestResult-Operationen (CRUD)
  [[nodiscard]] bool createTestResult(const core::TestResult &result,
                                      const std::string &actor = "") override;
  [[nodiscard]] std::unique_ptr<core::TestResult> getTestResult(int id) override;
  [[nodiscard]] std::unique_ptr<core::TestResult>
  getTestResultByResultId(const std::string &resultId) override;
  [[nodiscard]] std::vector<std::unique_ptr<core::TestResult>>
  getTestResultsByOrderId(int orderId,
                          std::optional<int> limit = std::nullopt,
                          std::optional<int> offset = std::nullopt) override;
  [[nodiscard]] int
  getTestResultsCount(std::optional<int> orderIdFilter = std::nullopt) override;
  [[nodiscard]] std::vector<std::unique_ptr<core::TestResult>>
  getAllTestResults(std::optional<int> limit = std::nullopt,
                   std::optional<int> offset = std::nullopt) override;

  [[nodiscard]] BatchInsertResult
  createSamplesBatch(const std::vector<core::Sample> &samples,
                     const std::string &actor = "") override;

  [[nodiscard]] BatchInsertResult
  createTestResultsBatch(const std::vector<core::TestResult> &results,
                         const std::string &actor = "") override;
  [[nodiscard]] bool updateTestResult(const core::TestResult &result,
                                      const std::string &actor = "") override;
  [[nodiscard]] bool
  updateTestResultWithAudit(const core::TestResult &result,
                            const std::string &user) override;
  [[nodiscard]] bool exportValidatedResultsToCsv(
      const std::string &filePath, const std::string &user,
      std::optional<int> orderId = std::nullopt) override;
  [[nodiscard]] bool validateTestResult(const std::string &resultId,
                                        const std::string &user) override;
  [[nodiscard]] bool deleteTestResult(int id,
                                      const std::string &actor = "") override;

  // Report-Operationen
  [[nodiscard]] bool createReport(const core::Report &report,
                                  const std::string &actor = "") override;
  [[nodiscard]] std::unique_ptr<core::Report> getReport(int id) override;
  [[nodiscard]] std::vector<std::unique_ptr<core::Report>>
  getReportsByEntity(core::Report::ReportType type, const std::string &entityId) override;
  [[nodiscard]] std::vector<std::unique_ptr<core::Report>>
  listReports(std::optional<int> limit = std::nullopt,
              std::optional<int> offset = std::nullopt) override;
  [[nodiscard]] int getReportsCount() override;

  // Statistik-Operationen
  [[nodiscard]] EntityStats
  getSampleStats(const StatsFilter &filter = StatsFilter{}) override;
  [[nodiscard]] EntityStats
  getOrderStats(const StatsFilter &filter = StatsFilter{}) override;
  [[nodiscard]] EntityStats
  getResultStats(const StatsFilter &filter = StatsFilter{}) override;
  [[nodiscard]] std::vector<StatusCount> getOrderPriorityStats() override;
  [[nodiscard]] int getCriticalResultCount() override;
  [[nodiscard]] bool exportStatsReportToCsv(
      const std::string &filePath, const StatsFilter &sampleFilter,
      const StatsFilter &orderFilter, const StatsFilter &resultFilter,
      const std::string &actor) override;

  // Audit-Operationen
  [[nodiscard]] bool logAudit(const core::AuditEntry &entry) override;
  [[nodiscard]] std::string getLastAuditHash() override;
  [[nodiscard]] bool verifyAuditChain(std::string &firstBrokenAt) override;
  void setAuditHmacKey(const std::string &key) override { auditHmacKey_ = key; }
  [[nodiscard]] std::vector<std::unique_ptr<core::AuditEntry>>
  getAuditLog(int limit = 100) override;
  [[nodiscard]] std::vector<std::unique_ptr<core::AuditEntry>>
  getAuditLogByEntity(core::AuditEntry::EntityType entity,
                      const std::string &entityId) override;
  [[nodiscard]] std::vector<std::unique_ptr<core::AuditEntry>>
  getAuditLogFiltered(const AuditLogFilter &filter) override;
  [[nodiscard]] bool exportAuditLogToCsv(const std::string &filePath,
                                         const AuditLogFilter &filter,
                                         const std::string &actor,
                                         int &exportedCount) override;
  [[nodiscard]] std::vector<std::unique_ptr<core::AuditEntry>>
  getDiagnosticsLogs(const DiagnosticsFilter &filter) override;
  [[nodiscard]] bool
  exportDiagnosticsLogsToCsv(const std::string &filePath,
                              const DiagnosticsFilter &filter,
                              const std::string &actor,
                              int &exportedCount) override;

  // API Keys
  [[nodiscard]] bool upsertApiKey(const std::string &key, bool active = true,
                                  const std::string &role = "OPERATOR",
                                  const std::string &actor = "") override;
  [[nodiscard]] std::optional<std::string>
  isApiKeyValid(const std::string &key) override;
  bool persistBlacklistedToken(const std::string &token,
                               std::time_t expiresAt) override;
  [[nodiscard]] bool isTokenBlacklisted(const std::string &token) override;
  [[nodiscard]] std::vector<std::pair<std::string, std::time_t>>
  loadActiveBlacklistedTokens() override;
  void pruneExpiredBlacklistedTokens() override;

  // Retention
  [[nodiscard]] int getRetentionDays() override;
  [[nodiscard]] bool setRetentionDays(int days) override;
  [[nodiscard]] bool applyAuditRetention(const std::string &actor,
                                         int &purgedCount) override;

  // Audit-Hilfsmethoden
  void logSampleAction(core::AuditEntry::ActionType action,
                       const std::string &sampleId, const std::string &user,
                       const std::string &details = "") override;
  void logOrderAction(core::AuditEntry::ActionType action,
                      const std::string &orderId, const std::string &user,
                      const std::string &details = "") override;
  void logResultAction(core::AuditEntry::ActionType action,
                       const std::string &resultId, const std::string &user,
                       const std::string &details = "") override;
  void logUserAction(core::AuditEntry::ActionType action,
                     const std::string &username, const std::string &user,
                     const std::string &details = "") override;
  void logRoleAction(core::AuditEntry::ActionType action,
                     const std::string &roleName, const std::string &user,
                     const std::string &details = "") override;
  [[nodiscard]] bool logSupportAccess(core::AuditEntry::EntityType entity,
                                      const std::string &entityId,
                                      const std::string &user,
                                      const std::string &details = "") override;
  [[nodiscard]] bool
  logResultRetryImport(const std::vector<std::string> &resultIds,
                       const std::string &user,
                       const std::string &filePath) override;

  // User-Operationen (CRUD)
  [[nodiscard]] bool createUser(const core::User &user,
                                const std::string &actor = "") override;
  [[nodiscard]] std::unique_ptr<core::User> getUser(int id) override;
  [[nodiscard]] std::unique_ptr<core::User>
  getUserByUsername(const std::string &username) override;
  [[nodiscard]] std::vector<std::unique_ptr<core::User>> getAllUsers() override;
  [[nodiscard]] bool updateUser(const core::User &user,
                                const std::string &actor = "") override;
  [[nodiscard]] bool updateUserAvatar(int userId,
                                      const std::string &avatar,
                                      const std::string &actor = "") override;
  [[nodiscard]] bool deleteUser(int id, const std::string &actor = "") override;

  // Rollen & Berechtigungen
  [[nodiscard]] bool createRole(const std::string &name,
                                const std::vector<std::string> &permissions,
                                const std::string &actor = "") override;
  [[nodiscard]] bool updateRole(const std::string &name,
                                const std::vector<std::string> &permissions,
                                const std::string &actor = "") override;
  [[nodiscard]] std::vector<std::string>
  getRolePermissions(const std::string &name) override;
  [[nodiscard]] std::vector<std::string> getAllRoles() override;
  [[nodiscard]] bool assignUserRole(int userId, const std::string &roleName,
                                    const std::string &actor = "") override;

  // Auth-Konfiguration, LDAP und MFA
  [[nodiscard]] bool setAuthConfig(const std::string &key,
                                   const std::string &value) override;
  [[nodiscard]] std::optional<std::string>
  getAuthConfig(const std::string &key) override;
  [[nodiscard]] bool setLdapEnabled(bool enabled) override;
  [[nodiscard]] bool isLdapEnabled() override;
  [[nodiscard]] bool upsertLdapUser(const std::string &username,
                                    const std::string &passwordHash,
                                    bool active, bool mfaRequired,
                                    const std::string &mfaSecret) override;
  [[nodiscard]] bool
  setUserMfaRequirement(const std::string &username, bool required,
                         const std::string &mfaSecret) override;
  [[nodiscard]] bool setRoleMfaRequirement(const std::string &roleName,
                                           bool required) override;
  [[nodiscard]] bool isMfaRequiredForUser(const std::string &username,
                                          const std::string &roleName) override;
  [[nodiscard]] bool verifyUserMfa(const std::string &username,
                                   const std::string &code) override;

  // MFA Enrollment — Base32-compatible secrets for authenticator apps
  [[nodiscard]] std::string generateMfaSecret() override;
  [[nodiscard]] std::string getMfaEnrollmentUri(const std::string &username,
                                                const std::string &base32Secret) override;
  [[nodiscard]] bool setUserMfaSecret(int userId, const std::string &base32Secret,
                                      int64_t initialUsedStep = -1) override;
  [[nodiscard]] bool disableUserMfa(int userId,
                                    const std::string &actor = "") override;
  [[nodiscard]] bool verifyMfaCodeForEnrollment(const std::string &base32Secret,
                                                const std::string &code,
                                                int64_t &matchedStep) override;
  [[nodiscard]] bool verifyAndConsumeMfaCode(const std::string &username,
                                             const std::string &secret,
                                             const std::string &code) override;

  // Sitzungsverfolgung
  [[nodiscard]] bool startSession(int userId, const std::string &username,
                                  AuthMethod method,
                                  const std::string &details = "") override;
  [[nodiscard]] bool endSession(int userId, const std::string &username,
                                const std::string &reason = "") override;
  [[nodiscard]] std::optional<int> getActiveSessionId(int userId) override;
  [[nodiscard]] int getActiveSessionCount(int userId) override;
  [[nodiscard]] int getSessionCount(int userId) override;
  [[nodiscard]] bool hasActiveSession(int userId) override;
  [[nodiscard]] std::optional<SessionInfo> getSessionById(int sessionId) override;
  [[nodiscard]] std::optional<SessionInfo>
  getLatestSessionForUser(int userId) override;
  int expireStaleSessionsOlderThan(int maxLifetimeSeconds) override;

  // Authentifizierung
  [[nodiscard]] AuthResult
  authenticatePrimary(const std::string &username,
                      const std::string &password) override;
  [[nodiscard]] std::unique_ptr<core::User>
  authenticateUser(const std::string &username, const std::string &password,
                   const std::optional<std::string> &mfaCode = std::nullopt) override;

  [[nodiscard]] std::time_t getPasswordChangedAt(int userId) override;

  // -----------------------------------------------------------------------
  // Backup & Restore
  // -----------------------------------------------------------------------

  [[nodiscard]] bool createBackup(const std::string &destPath) override;
  [[nodiscard]] bool restoreBackup(const std::string &srcPath) override;

  // Fehlerbehandlung
  std::string getLastError() const override {
    std::lock_guard<std::mutex> lg(errorMutex_);
    return lastError_;
  }
  bool hasError() const override {
    std::lock_guard<std::mutex> lg(errorMutex_);
    return !lastError_.empty();
  }
  void clearError() override {
    std::lock_guard<std::mutex> lg(errorMutex_);
    lastError_.clear();
  }

private:
  std::string dbPath_;
  sqlite3 *db_ = nullptr;
  bool isOpen_ = false;
  // Serializes ALL public Database access. The single sqlite3 connection is
  // shared across the server's per-connection threads; without this two
  // concurrent transactions would collide (nested BEGIN) and could corrupt the
  // audit hash chain. Recursive because some methods call others (e.g. a write
  // path calls logAudit).
  mutable std::recursive_mutex dbMutex_;
  mutable std::mutex errorMutex_;
  std::string lastError_;
  std::string auditHmacKey_;

  [[nodiscard]] bool applyMigration(const Migration &migration);
  [[nodiscard]] bool runMigrations();

  // Hilfsfunktionen
  void setError(const std::string &error);
  [[nodiscard]] bool updateTestResultCore(const core::TestResult &result);

public:
  bool createSpecimenType(const core::SpecimenType &item) override;
  std::unique_ptr<core::SpecimenType> getSpecimenType(int id) override;
  std::vector<std::unique_ptr<core::SpecimenType>> getAllSpecimenTypes() override;
  bool updateSpecimenType(const core::SpecimenType &item) override;
  bool deleteSpecimenType(int id) override;
  bool createAnalyzer(const core::Analyzer &item) override;
  std::unique_ptr<core::Analyzer> getAnalyzer(int id) override;
  std::vector<std::unique_ptr<core::Analyzer>> getAllAnalyzers() override;
  bool updateAnalyzer(const core::Analyzer &item) override;
  bool deleteAnalyzer(int id) override;
  bool createMethod(const core::Method &item) override;
  std::unique_ptr<core::Method> getMethod(int id) override;
  std::vector<std::unique_ptr<core::Method>> getAllMethods() override;
  bool updateMethod(const core::Method &item) override;
  bool deleteMethod(int id) override;
  bool createLaboratory(const core::Laboratory &item) override;
  std::unique_ptr<core::Laboratory> getLaboratory(int id) override;
  std::vector<std::unique_ptr<core::Laboratory>> getAllLaboratorys() override;
  bool updateLaboratory(const core::Laboratory &item) override;
  bool deleteLaboratory(int id) override;
  bool createUnit(const core::Unit &item) override;
  std::unique_ptr<core::Unit> getUnit(int id) override;
  std::vector<std::unique_ptr<core::Unit>> getAllUnits() override;
  bool updateUnit(const core::Unit &item) override;
  bool deleteUnit(int id) override;
  bool createUnitConversion(const core::UnitConversion &item) override;
  std::unique_ptr<core::UnitConversion> getUnitConversion(int id) override;
  std::vector<std::unique_ptr<core::UnitConversion>> getAllUnitConversions() override;
  bool updateUnitConversion(const core::UnitConversion &item) override;
  bool deleteUnitConversion(int id) override;
  bool createReferenceSource(const core::ReferenceSource &item) override;
  std::unique_ptr<core::ReferenceSource> getReferenceSource(int id) override;
  std::vector<std::unique_ptr<core::ReferenceSource>> getAllReferenceSources() override;
  bool updateReferenceSource(const core::ReferenceSource &item) override;
  bool deleteReferenceSource(int id) override;
  bool createReferenceInterval(const core::ReferenceInterval &item) override;
  std::unique_ptr<core::ReferenceInterval> getReferenceInterval(int id) override;
  std::vector<std::unique_ptr<core::ReferenceInterval>> getAllReferenceIntervals() override;
  bool updateReferenceInterval(const core::ReferenceInterval &item) override;
  bool deleteReferenceInterval(int id) override;
  bool createReferenceIntervalCondition(const core::ReferenceIntervalCondition &item) override;
  std::unique_ptr<core::ReferenceIntervalCondition> getReferenceIntervalCondition(int id) override;
  std::vector<std::unique_ptr<core::ReferenceIntervalCondition>> getConditionsForInterval(int intervalId) override;
  bool updateReferenceIntervalCondition(const core::ReferenceIntervalCondition &item) override;
  bool deleteReferenceIntervalCondition(int id) override;
  bool createReferenceIntervalVerification(const core::ReferenceIntervalVerification &item) override;
  std::unique_ptr<core::ReferenceIntervalVerification> getReferenceIntervalVerification(int id) override;
  std::vector<std::unique_ptr<core::ReferenceIntervalVerification>> getVerificationsForInterval(int intervalId) override;
  bool updateReferenceIntervalVerification(const core::ReferenceIntervalVerification &item) override;
  bool deleteReferenceIntervalVerification(int id) override;
  bool createCriticalLimit(const core::CriticalLimit &item) override;
  std::unique_ptr<core::CriticalLimit> getCriticalLimit(int id) override;
  std::vector<std::unique_ptr<core::CriticalLimit>> getAllCriticalLimits() override;
  bool updateCriticalLimit(const core::CriticalLimit &item) override;
  bool deleteCriticalLimit(int id) override;
  bool createDecisionLimit(const core::DecisionLimit &item) override;
  std::unique_ptr<core::DecisionLimit> getDecisionLimit(int id) override;
  std::vector<std::unique_ptr<core::DecisionLimit>> getAllDecisionLimits() override;
  bool updateDecisionLimit(const core::DecisionLimit &item) override;
  bool deleteDecisionLimit(int id) override;
  bool createTherapeuticRange(const core::TherapeuticRange &item) override;
  std::unique_ptr<core::TherapeuticRange> getTherapeuticRange(int id) override;
  std::vector<std::unique_ptr<core::TherapeuticRange>> getAllTherapeuticRanges() override;
  bool updateTherapeuticRange(const core::TherapeuticRange &item) override;
  bool deleteTherapeuticRange(int id) override;
  bool createResultOption(const core::ResultOption &item) override;
  std::unique_ptr<core::ResultOption> getResultOption(int id) override;
  std::vector<std::unique_ptr<core::ResultOption>> getOptionsForTest(int testId) override;
  bool updateResultOption(const core::ResultOption &item) override;
  bool deleteResultOption(int id) override;
  bool createCriticalNotification(const core::CriticalNotification &item) override;
  std::unique_ptr<core::CriticalNotification> getCriticalNotification(int id) override;
  std::vector<std::unique_ptr<core::CriticalNotification>> getNotificationsForResult(int resultId) override;
  bool updateCriticalNotification(const core::CriticalNotification &item) override;
  bool deleteCriticalNotification(int id) override;
  // Patient History
  [[nodiscard]] std::vector<core::TestResult> getPatientHistory(
      const std::string& patientId, 
      const std::string& dateFrom = "", 
      const std::string& dateTo = "", 
      int departmentId = 0, 
      int testDefinitionId = 0) override;

  // Report Versioning
  [[nodiscard]] bool saveReportVersion(const core::Report& report) override;
  [[nodiscard]] std::vector<core::Report> getReportVersions(const std::string& entityId) override;

  // Lab-to-Lab (Referral Laboratories & Sample Send-outs)
  [[nodiscard]] bool addReferralLab(const core::ReferralLab &lab, int &outId) override;
  [[nodiscard]] bool updateReferralLab(const core::ReferralLab &lab) override;
  [[nodiscard]] std::unique_ptr<core::ReferralLab> getReferralLab(int id) override;
  [[nodiscard]] std::vector<core::ReferralLab> getReferralLabs(bool onlyActive = false) override;
  [[nodiscard]] bool deleteReferralLab(int id) override;

  [[nodiscard]] bool addSampleReferral(const core::SampleReferral &referral, int &outId) override;
  [[nodiscard]] bool updateSampleReferral(const core::SampleReferral &referral) override;
  [[nodiscard]] bool updateSampleReferralStatus(int id, const std::string &status, const std::string &resultsData = "", const std::string &externalRefId = "") override;
  [[nodiscard]] std::unique_ptr<core::SampleReferral> getSampleReferral(int id) override;
  [[nodiscard]] std::vector<core::SampleReferral> getSampleReferrals(const std::string &status = "", const std::string &sampleId = "") override;
  [[nodiscard]] bool deleteSampleReferral(int id) override;

  // Patient Consent Management (ISO 15189)
  [[nodiscard]] bool createPatientConsent(const core::PatientConsent &consent, int &outId) override;
  [[nodiscard]] bool updatePatientConsent(const core::PatientConsent &consent) override;
  [[nodiscard]] bool updatePatientConsentStatus(int id, const std::string &status, const std::string &notes = "") override;
  [[nodiscard]] std::unique_ptr<core::PatientConsent> getPatientConsent(int id) override;
  [[nodiscard]] std::vector<core::PatientConsent> getPatientConsents(const std::string &patientId) override;
  [[nodiscard]] bool deletePatientConsent(int id) override;

  // Clinical Interpretations & Diagnostic Comments (ISO 15189:2022)
  [[nodiscard]] bool createClinicalInterpretation(
      const core::ClinicalInterpretation &interp,
      const core::ClinicalInterpretationVersion &initialDraft,
      int &outId) override;

  [[nodiscard]] std::unique_ptr<core::ClinicalInterpretation> getClinicalInterpretation(int orderId) override;
  [[nodiscard]] std::unique_ptr<core::ClinicalInterpretation> getClinicalInterpretationById(const std::string &interpretationId) override;
  [[nodiscard]] std::vector<core::ClinicalInterpretationVersion> getClinicalInterpretationVersions(const std::string &interpretationId) override;

  [[nodiscard]] bool saveClinicalInterpretationDraft(
      const std::string &interpretationId,
      const core::ClinicalInterpretationVersion &draft,
      const std::string &actor = "") override;

  [[nodiscard]] bool signClinicalInterpretation(
      const std::string &interpretationId,
      const std::string &signerUsername,
      const std::string &signerName,
      const std::string &signerTitle,
      const std::string &actor = "") override;

  [[nodiscard]] bool amendClinicalInterpretation(
      const std::string &interpretationId,
      const core::ClinicalInterpretationVersion &amendedVersion,
      const std::string &amendmentReason,
      const std::string &signerUsername,
      const std::string &signerName,
      const std::string &signerTitle,
      const std::string &actor = "") override;

  [[nodiscard]] bool addInterpretationTemplate(const core::InterpretationTemplate &tpl, int &outId) override;
  [[nodiscard]] bool updateInterpretationTemplate(const core::InterpretationTemplate &tpl) override;
  [[nodiscard]] std::unique_ptr<core::InterpretationTemplate> getInterpretationTemplate(int id) override;
  [[nodiscard]] std::unique_ptr<core::InterpretationTemplate> getInterpretationTemplateByCode(const std::string &code) override;
  [[nodiscard]] std::vector<core::InterpretationTemplate> getInterpretationTemplates(const std::string &discipline = "", bool onlyActive = false) override;

  // -----------------------------------------------------------------------
  // Quality Control & Levey-Jennings / Westgard Engine (ISO 15189)
  // -----------------------------------------------------------------------
  [[nodiscard]] bool createQcLot(const core::QcLot &lot, int &outId) override;
  [[nodiscard]] std::unique_ptr<core::QcLot> getQcLot(int id) override;
  [[nodiscard]] std::vector<core::QcLot> getQcLots(const std::string &testCode = "", bool onlyActive = false) override;
  [[nodiscard]] bool recordQcRun(const core::QcRun &run, int &outId, const std::string &actor = "") override;
  [[nodiscard]] std::vector<core::QcRun> getQcRuns(int lotId, int limit = 50) override;
  [[nodiscard]] bool recordQcCorrectiveAction(int runId, const std::string &action, const std::string &actor = "") override;
  [[nodiscard]] bool deleteQcLot(int id, const std::string &actor = "") override;

  // -----------------------------------------------------------------------
  // Laboratory Analyzer Interfacing & ASTM 1394 Queue
  // -----------------------------------------------------------------------
  [[nodiscard]] bool createAnalyzerDevice(const core::AnalyzerDevice &device, int &outId) override;
  [[nodiscard]] std::vector<core::AnalyzerDevice> getAnalyzerDevices(bool onlyActive = false) override;
  [[nodiscard]] bool updateAnalyzerStatus(int id, const std::string &status) override;
  [[nodiscard]] bool stageAnalyzerResult(const core::AnalyzerResultRecord &rec, int &outId) override;
  [[nodiscard]] std::vector<core::AnalyzerResultRecord> getPendingAnalyzerResults(const std::string &barcode = "") override;
  [[nodiscard]] bool matchAnalyzerResult(int inboxId, int orderId, const std::string &actor = "") override;
  [[nodiscard]] bool dismissAnalyzerResult(int inboxId, const std::string &actor = "") override;

  // -----------------------------------------------------------------------
  // B2B Partner & Institutional Client Management (ISO 15189)
  // -----------------------------------------------------------------------
  [[nodiscard]] bool addB2bClient(const core::B2bClient &client, int &outId, const std::string &actor = "") override;
  [[nodiscard]] std::unique_ptr<core::B2bClient> getB2bClient(int id) override;
  [[nodiscard]] std::unique_ptr<core::B2bClient> getB2bClientByCode(const std::string &clientCode) override;
  [[nodiscard]] bool updateB2bClient(const core::B2bClient &client, const std::string &actor = "") override;
  [[nodiscard]] bool deleteB2bClient(int id, const std::string &actor = "") override;
  [[nodiscard]] std::vector<core::B2bClient> getB2bClients(const std::string &type = "", bool onlyActive = false) override;

  [[nodiscard]] bool setB2bPriceRule(const core::B2bPriceRule &rule, const std::string &actor = "") override;
  [[nodiscard]] std::vector<core::B2bPriceRule> getB2bPriceRules(int b2bClientId) override;
  [[nodiscard]] bool deleteB2bPriceRule(int id, const std::string &actor = "") override;
  [[nodiscard]] B2bPricingResult calculateB2bPricing(int b2bClientId, const std::vector<int> &testDefIds, const std::vector<int> &profileIds) override;

  [[nodiscard]] bool addB2bTransaction(const core::B2bTransaction &tx, int &outId, const std::string &actor = "") override;
  [[nodiscard]] std::vector<core::B2bTransaction> getB2bTransactions(int b2bClientId, int64_t fromTs = 0, int64_t toTs = 0, int limit = 100) override;

  [[nodiscard]] bool addHomeVisitBooking(const core::HomeVisitBooking &booking, int &outId, const std::string &actor = "") override;
  [[nodiscard]] std::unique_ptr<core::HomeVisitBooking> getHomeVisitBooking(int id) override;
  [[nodiscard]] bool updateHomeVisitBooking(const core::HomeVisitBooking &booking, const std::string &actor = "") override;
  [[nodiscard]] std::vector<core::HomeVisitBooking> getHomeVisitBookings(const std::string &scheduledDate = "", const std::string &status = "") override;
};

} // namespace db
} // namespace opensylab

#endif // OPENSYLAB_DATABASE_H
