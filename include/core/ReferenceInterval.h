#ifndef OPENSYLAB_REFERENCEINTERVAL_H
#define OPENSYLAB_REFERENCEINTERVAL_H

#include <string>
#include <optional>

namespace opensylab {
namespace core {

class ReferenceInterval {
public:
  ReferenceInterval() = default;

  int getId() const { return id_; }
  void setId(int id) { id_ = id; }

  std::optional<int> getLaboratoryId() const { return laboratoryId_; }
  void setLaboratoryId(std::optional<int> id) { laboratoryId_ = id; }

  int getTestId() const { return testId_; }
  void setTestId(int id) { testId_ = id; }

  std::optional<int> getSpecimenTypeId() const { return specimenTypeId_; }
  void setSpecimenTypeId(std::optional<int> id) { specimenTypeId_ = id; }

  std::optional<int> getMethodId() const { return methodId_; }
  void setMethodId(std::optional<int> id) { methodId_ = id; }

  std::optional<int> getAnalyzerId() const { return analyzerId_; }
  void setAnalyzerId(std::optional<int> id) { analyzerId_ = id; }

  const std::string& getReferenceType() const { return referenceType_; }
  void setReferenceType(const std::string& type) { referenceType_ = type; }

  const std::string& getSex() const { return sex_; }
  void setSex(const std::string& sex) { sex_ = sex; }

  std::optional<int> getMinAgeDays() const { return minAgeDays_; }
  void setMinAgeDays(std::optional<int> days) { minAgeDays_ = days; }

  std::optional<int> getMaxAgeDays() const { return maxAgeDays_; }
  void setMaxAgeDays(std::optional<int> days) { maxAgeDays_ = days; }

  const std::string& getPregnancyStatus() const { return pregnancyStatus_; }
  void setPregnancyStatus(const std::string& status) { pregnancyStatus_ = status; }

  std::optional<double> getRefMin() const { return refMin_; }
  void setRefMin(std::optional<double> min) { refMin_ = min; }

  std::optional<double> getRefMax() const { return refMax_; }
  void setRefMax(std::optional<double> max) { refMax_ = max; }

  const std::optional<std::string>& getRefText() const { return refText_; }
  void setRefText(const std::optional<std::string>& text) { refText_ = text; }

  std::optional<int> getUnitId() const { return unitId_; }
  void setUnitId(std::optional<int> id) { unitId_ = id; }

  const std::string& getStatus() const { return status_; }
  void setStatus(const std::string& status) { status_ = status; }

  std::optional<int> getSourceId() const { return sourceId_; }
  void setSourceId(std::optional<int> id) { sourceId_ = id; }

  int getVersion() const { return version_; }
  void setVersion(int v) { version_ = v; }

  const std::optional<std::string>& getVerifiedBy() const { return verifiedBy_; }
  void setVerifiedBy(const std::optional<std::string>& by) { verifiedBy_ = by; }

  const std::optional<std::string>& getEffectiveDate() const { return effectiveDate_; }
  void setEffectiveDate(const std::optional<std::string>& date) { effectiveDate_ = date; }

  const std::optional<std::string>& getNotes() const { return notes_; }
  void setNotes(const std::optional<std::string>& notes) { notes_ = notes; }

private:
  int id_ = 0;
  std::optional<int> laboratoryId_;
  int testId_ = 0;
  std::optional<int> specimenTypeId_;
  std::optional<int> methodId_;
  std::optional<int> analyzerId_;
  std::string referenceType_;
  std::string sex_ = "ANY";
  std::optional<int> minAgeDays_;
  std::optional<int> maxAgeDays_;
  std::string pregnancyStatus_ = "NOT_APPLICABLE";
  std::optional<double> refMin_;
  std::optional<double> refMax_;
  std::optional<std::string> refText_;
  std::optional<int> unitId_;
  std::string status_ = "DRAFT";
  std::optional<int> sourceId_;
  int version_ = 1;
  std::optional<std::string> verifiedBy_;
  std::optional<std::string> effectiveDate_;
  std::optional<std::string> notes_;
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_REFERENCEINTERVAL_H
