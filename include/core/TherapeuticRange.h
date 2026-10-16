#ifndef OPENSYLAB_THERAPEUTICRANGE_H
#define OPENSYLAB_THERAPEUTICRANGE_H

#include <optional>

namespace opensylab {
namespace core {

class TherapeuticRange {
public:
  TherapeuticRange() = default;

  int getId() const { return id_; }
  void setId(int id) { id_ = id; }

  std::optional<int> getLaboratoryId() const { return laboratoryId_; }
  void setLaboratoryId(std::optional<int> id) { laboratoryId_ = id; }

  int getTestId() const { return testId_; }
  void setTestId(int id) { testId_ = id; }

  double getTargetMin() const { return targetMin_; }
  void setTargetMin(double min) { targetMin_ = min; }

  double getTargetMax() const { return targetMax_; }
  void setTargetMax(double max) { targetMax_ = max; }

private:
  int id_ = 0;
  std::optional<int> laboratoryId_;
  int testId_ = 0;
  double targetMin_ = 0.0;
  double targetMax_ = 0.0;
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_THERAPEUTICRANGE_H
