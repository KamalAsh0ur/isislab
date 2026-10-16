#ifndef OPENSYLAB_DECISIONLIMIT_H
#define OPENSYLAB_DECISIONLIMIT_H

#include <string>
#include <optional>

namespace opensylab {
namespace core {

class DecisionLimit {
public:
  DecisionLimit() = default;

  int getId() const { return id_; }
  void setId(int id) { id_ = id; }

  std::optional<int> getLaboratoryId() const { return laboratoryId_; }
  void setLaboratoryId(std::optional<int> id) { laboratoryId_ = id; }

  int getTestId() const { return testId_; }
  void setTestId(int id) { testId_ = id; }

  double getDecisionThreshold() const { return decisionThreshold_; }
  void setDecisionThreshold(double threshold) { decisionThreshold_ = threshold; }

  const std::string& getClinicalInterpretation() const { return clinicalInterpretation_; }
  void setClinicalInterpretation(const std::string& interpretation) { clinicalInterpretation_ = interpretation; }

private:
  int id_ = 0;
  std::optional<int> laboratoryId_;
  int testId_ = 0;
  double decisionThreshold_ = 0.0;
  std::string clinicalInterpretation_;
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_DECISIONLIMIT_H
