#ifndef OPENSYLAB_TESTRESULT_H
#define OPENSYLAB_TESTRESULT_H

#include <ctime>
#include <string>

namespace opensylab {
namespace core {

/**
 * @brief Klasse repräsentiert ein Testergebnis im LIMS
 *
 * Ein TestResult speichert das Ergebnis einer Laboruntersuchung.
 * Es ist mit einem Order verknüpft und enthält Messwert, Einheit,
 * Referenzbereich und Validierungsstatus.
 */
class TestResult {
public:
  /**
   * @brief Status eines Testergebnisses
   */
  enum class Status {
    PENDING,
    ENTERED,
    TECHNICALLY_VALIDATED,
    CLINICALLY_REVIEWED,
    FINAL,
    AMENDED,
    CANCELLED
  };

  /**
   * @brief Flag für Plausibilitätsprüfung
   */
  enum class Flag {
    NORMAL,   // Im Normalbereich
    LOW,      // Unter Referenzbereich
    HIGH,     // Über Referenzbereich
    CRITICAL, // Kritisch (Panic Value)
    UNDEFINED // Kein Referenzbereich definiert
  };

  // Konstruktoren
  TestResult();
  TestResult(const std::string &resultId, int orderId,
             int testDefinitionId);
  // Legacy constructor (used by tests): 3rd arg is testParameter string
  TestResult(const std::string &resultId, int orderId,
             const std::string &testParameter);

  // Destruktor
  ~TestResult() = default;

  // Getter
  int getId() const { return id_; }
  const std::string &getResultId() const { return resultId_; }
  int getOrderId() const { return orderId_; }
  int getTestDefinitionId() const { return testDefinitionId_; }
  const std::string &getValue() const { return value_; }
  const std::string &getUnit() const { return unit_; }
  const std::string &getReferenceRange() const { return referenceRange_; }
  double getReferenceLow() const { return referenceLow_; }
  double getReferenceHigh() const { return referenceHigh_; }
  Status getStatus() const { return status_; }
  Flag getFlag() const { return flag_; }
  std::time_t getMeasuredDate() const { return measuredDate_; }
  const std::string &getMeasuredBy() const { return measuredBy_; }
  std::time_t getReviewedDate() const { return reviewedDate_; }
  const std::string &getReviewedBy() const { return reviewedBy_; }
  std::time_t getValidatedDate() const { return validatedDate_; }
  const std::string &getValidatedBy() const { return validatedBy_; }
  std::time_t getReleasedDate() const { return releasedDate_; }
  const std::string &getReleasedBy() const { return releasedBy_; }
  const std::string &getComment() const { return comment_; }
  const std::string &getTestParameter() const { return testParameter_; } // deprecated

  // Setter
  void setId(int id) { id_ = id; }
  void setResultId(const std::string &resultId) { resultId_ = resultId; }
  void setOrderId(int orderId) { orderId_ = orderId; }
  void setTestDefinitionId(int id) { testDefinitionId_ = id; }
  void setValue(const std::string &value) { value_ = value; }
  void setUnit(const std::string &unit) { unit_ = unit; }
  void setReferenceRange(const std::string &range) { referenceRange_ = range; }
  void setReferenceLow(double low) { referenceLow_ = low; }
  void setReferenceHigh(double high) { referenceHigh_ = high; }
  void setStatus(Status status) { status_ = status; }
  void setFlag(Flag flag) { flag_ = flag; }
  void setMeasuredDate(std::time_t date) { measuredDate_ = date; }
  void setMeasuredBy(const std::string &user) { measuredBy_ = user; }
  void setReviewedDate(std::time_t date) { reviewedDate_ = date; }
  void setReviewedBy(const std::string &user) { reviewedBy_ = user; }
  void setValidatedDate(std::time_t date) { validatedDate_ = date; }
  void setValidatedBy(const std::string &user) { validatedBy_ = user; }
  void setReleasedDate(std::time_t date) { releasedDate_ = date; }
  void setReleasedBy(const std::string &user) { releasedBy_ = user; }
  void setComment(const std::string &comment) { comment_ = comment; }
  void setTestParameter(const std::string &param) { testParameter_ = param; } // deprecated

  int getReferenceIntervalId() const { return referenceIntervalId_; }
  void setReferenceIntervalId(int id) { referenceIntervalId_ = id; }
  
  int getReferenceIntervalVersion() const { return referenceIntervalVersion_; }
  void setReferenceIntervalVersion(int version) { referenceIntervalVersion_ = version; }
  
  const std::string& getResolvedReferenceLabel() const { return resolvedReferenceLabel_; }
  void setResolvedReferenceLabel(const std::string& label) { resolvedReferenceLabel_ = label; }
  
  std::time_t getResolvedAt() const { return resolvedAt_; }
  void setResolvedAt(std::time_t date) { resolvedAt_ = date; }
  
  double getResolvedReferenceMin() const { return resolvedReferenceMin_; }
  void setResolvedReferenceMin(double val) { resolvedReferenceMin_ = val; }
  
  double getResolvedReferenceMax() const { return resolvedReferenceMax_; }
  void setResolvedReferenceMax(double val) { resolvedReferenceMax_ = val; }
  
  std::string getResolvedReferenceText() const { return resolvedReferenceText_; }
  void setResolvedReferenceText(const std::string& text) { resolvedReferenceText_ = text; }
  
  std::string getResolvedReferenceUnit() const { return resolvedReferenceUnit_; }
  void setResolvedReferenceUnit(const std::string& unit) { resolvedReferenceUnit_ = unit; }
  
  std::string getResolvedReferenceType() const { return resolvedReferenceType_; }
  void setResolvedReferenceType(const std::string& type) { resolvedReferenceType_ = type; }

  // Hilfsfunktionen für Status
  std::string getStatusString() const;
  static std::string statusToString(Status status);
  static Status stringToStatus(const std::string &statusStr);

  // Hilfsfunktionen für Flag
  std::string getFlagString() const;
  static std::string flagToString(Flag flag);
  static Flag stringToFlag(const std::string &flagStr);

  // Plausibilitätsprüfung
  Flag evaluateFlag() const;
  bool isNumeric() const;
  double getNumericValue() const;

private:
  int id_;                     // Datenbank-ID
  std::string resultId_;       // Eindeutige Ergebnis-ID
  int orderId_;                // Referenz zum Auftrag (Order.id)
  int testDefinitionId_;       // Referenz zum Test (TestDefinition.id)
  std::string value_;          // Messwert (als String für Flexibilität)
  std::string unit_;           // Einheit (z.B. "mg/dL", "mmol/L")
  std::string referenceRange_; // Anzeigetext (z.B. "70-100 mg/dL")
  double referenceLow_;        // Unterer Referenzwert
  double referenceHigh_;       // Oberer Referenzwert
  Status status_;              // Validierungsstatus
  Flag flag_;                  // Plausibilitäts-Flag
  std::time_t measuredDate_;   // Messdatum
  std::string measuredBy_;     // Messender Benutzer
  std::time_t reviewedDate_;   // Reviewdatum
  std::string reviewedBy_;     // Reviewender Benutzer
  std::time_t validatedDate_;  // Validierungsdatum
  std::string validatedBy_;    // Validierender Benutzer
  std::time_t releasedDate_;   // Freigabedatum
  std::string releasedBy_;     // Freigebender Benutzer
  std::string comment_;        // Kommentar
  std::string testParameter_;   // Deprecated: old test name string
  
  int referenceIntervalId_ = -1;
  int referenceIntervalVersion_ = -1;
  std::string resolvedReferenceLabel_;
  std::time_t resolvedAt_ = 0;
  double resolvedReferenceMin_ = 0.0;
  double resolvedReferenceMax_ = 0.0;
  std::string resolvedReferenceText_;
  std::string resolvedReferenceUnit_;
  std::string resolvedReferenceType_;
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_TESTRESULT_H
