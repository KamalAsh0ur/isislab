#ifndef OPENSYLAB_CRITICALLIMIT_H
#define OPENSYLAB_CRITICALLIMIT_H

#include <string>
#include <optional>

namespace opensylab {
namespace core {

class CriticalLimit {
public:
  CriticalLimit() = default;

  int getId() const { return id_; }
  void setId(int id) { id_ = id; }

  std::optional<int> getLaboratoryId() const { return laboratoryId_; }
  void setLaboratoryId(std::optional<int> id) { laboratoryId_ = id; }

  int getTestId() const { return testId_; }
  void setTestId(int id) { testId_ = id; }

  std::optional<int> getSpecimenTypeId() const { return specimenTypeId_; }
  void setSpecimenTypeId(std::optional<int> id) { specimenTypeId_ = id; }

  const std::string& getSex() const { return sex_; }
  void setSex(const std::string& sex) { sex_ = sex; }

  std::optional<int> getMinAgeDays() const { return minAgeDays_; }
  void setMinAgeDays(std::optional<int> days) { minAgeDays_ = days; }

  std::optional<int> getMaxAgeDays() const { return maxAgeDays_; }
  void setMaxAgeDays(std::optional<int> days) { maxAgeDays_ = days; }

  std::optional<double> getCriticalLow() const { return criticalLow_; }
  void setCriticalLow(std::optional<double> low) { criticalLow_ = low; }

  std::optional<double> getCriticalHigh() const { return criticalHigh_; }
  void setCriticalHigh(std::optional<double> high) { criticalHigh_ = high; }

  std::optional<int> getUnitId() const { return unitId_; }
  void setUnitId(std::optional<int> id) { unitId_ = id; }

private:
  int id_ = 0;
  std::optional<int> laboratoryId_;
  int testId_ = 0;
  std::optional<int> specimenTypeId_;
  std::string sex_ = "ANY";
  std::optional<int> minAgeDays_;
  std::optional<int> maxAgeDays_;
  std::optional<double> criticalLow_;
  std::optional<double> criticalHigh_;
  std::optional<int> unitId_;
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_CRITICALLIMIT_H
