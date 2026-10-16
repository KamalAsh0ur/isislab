#ifndef OPENSYLAB_REFERENCEINTERVALCONDITION_H
#define OPENSYLAB_REFERENCEINTERVALCONDITION_H

#include <string>

namespace opensylab {
namespace core {

class ReferenceIntervalCondition {
public:
  ReferenceIntervalCondition() = default;

  int getId() const { return id_; }
  void setId(int id) { id_ = id; }

  int getReferenceIntervalId() const { return referenceIntervalId_; }
  void setReferenceIntervalId(int id) { referenceIntervalId_ = id; }

  const std::string& getConditionKey() const { return conditionKey_; }
  void setConditionKey(const std::string& key) { conditionKey_ = key; }

  const std::string& getConditionValue() const { return conditionValue_; }
  void setConditionValue(const std::string& value) { conditionValue_ = value; }

private:
  int id_ = 0;
  int referenceIntervalId_ = 0;
  std::string conditionKey_;
  std::string conditionValue_;
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_REFERENCEINTERVALCONDITION_H
