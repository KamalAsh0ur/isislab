#ifndef OPENSYLAB_TEST_DEFINITION_H
#define OPENSYLAB_TEST_DEFINITION_H

#include <string>
#include <vector>

namespace opensylab {
namespace core {

class ReferenceRange {
public:
  enum class Sex { MALE, FEMALE, BOTH };

  int id;
  int testId;
  Sex sex;
  int minAgeDays;
  int maxAgeDays;
  double lowNormal;
  double highNormal;
  double lowCritical;
  double highCritical;

  ReferenceRange()
      : id(0), testId(0), sex(Sex::BOTH), minAgeDays(0), maxAgeDays(36500),
        lowNormal(0.0), highNormal(0.0), lowCritical(0.0), highCritical(0.0) {}

  static std::string sexToString(Sex s);
  static Sex stringToSex(const std::string &s);
};

class TestDefinition {
public:
  TestDefinition();
  TestDefinition(const std::string &code, const std::string &nameAr,
                 const std::string &nameEn);
  TestDefinition(const std::string &code, const std::string &nameAr,
                 const std::string &nameEn, const std::string &shortName,
                 const std::string &category, const std::string &department);
  ~TestDefinition() = default;

  int getId() const { return id_; }
  const std::string &getTestCode() const { return testCode_; }
  const std::string &getCode() const { return testCode_; }
  const std::string &getNameAr() const { return nameAr_; }
  const std::string &getNameEn() const { return nameEn_; }
  const std::string &getUnit() const { return unit_; }
  const std::string &getDepartment() const { return department_; }
  int getTurnaroundTimeMins() const { return turnaroundTimeMins_; }
  bool isActive() const { return isActive_; }
  double getPrice() const { return price_; }

  const std::string &getResultType() const { return resultType_; }
  const std::string &getSpecimenType() const { return specimenType_; }
  const std::string &getContainer() const { return container_; }
  const std::string &getMethod() const { return method_; }
  int getDecimalPrecision() const { return decimalPrecision_; }
  const std::string &getFormula() const { return formula_; }
  const std::string &getReportTemplate() const { return reportTemplate_; }

  const std::vector<ReferenceRange> &getReferenceRanges() const { return referenceRanges_; }
  void addReferenceRange(const ReferenceRange &r) { referenceRanges_.push_back(r); }
  void clearReferenceRanges() { referenceRanges_.clear(); }

  void setId(int id) { id_ = id; }
  void setTestCode(const std::string &code) { testCode_ = code; }
  void setNameAr(const std::string &name) { nameAr_ = name; }
  void setNameEn(const std::string &name) { nameEn_ = name; }
  void setUnit(const std::string &unit) { unit_ = unit; }
  void setDepartment(const std::string &dept) { department_ = dept; }
  void setTurnaroundTimeMins(int mins) { turnaroundTimeMins_ = mins; }
  void setActive(bool active) { isActive_ = active; }
  void setPrice(double price) { price_ = price; }

  void setResultType(const std::string &type) { resultType_ = type; }
  void setSpecimenType(const std::string &type) { specimenType_ = type; }
  void setContainer(const std::string &container) { container_ = container; }
  void setMethod(const std::string &method) { method_ = method; }
  void setDecimalPrecision(int precision) { decimalPrecision_ = precision; }
  void setFormula(const std::string &formula) { formula_ = formula; }
  void setReportTemplate(const std::string &tmpl) { reportTemplate_ = tmpl; }

private:
  int id_;
  std::string testCode_;
  std::string nameAr_;
  std::string nameEn_;
  std::string unit_;
  std::string department_;
  int turnaroundTimeMins_;
  bool isActive_;
  double price_{0.0};

  std::string resultType_;
  std::string specimenType_;
  std::string container_;
  std::string method_;
  int decimalPrecision_;
  std::string formula_;
  std::string reportTemplate_;

  std::vector<ReferenceRange> referenceRanges_;
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_TEST_DEFINITION_H
