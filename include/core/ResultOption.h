#ifndef OPENSYLAB_RESULTOPTION_H
#define OPENSYLAB_RESULTOPTION_H

#include <string>

namespace opensylab {
namespace core {

class ResultOption {
public:
  ResultOption() = default;

  int getId() const { return id_; }
  void setId(int id) { id_ = id; }

  int getTestId() const { return testId_; }
  void setTestId(int id) { testId_ = id; }

  const std::string& getOptionText() const { return optionText_; }
  void setOptionText(const std::string& text) { optionText_ = text; }

  bool isAbnormal() const { return isAbnormal_; }
  void setIsAbnormal(bool abnormal) { isAbnormal_ = abnormal; }

private:
  int id_ = 0;
  int testId_ = 0;
  std::string optionText_;
  bool isAbnormal_ = false;
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_RESULTOPTION_H
