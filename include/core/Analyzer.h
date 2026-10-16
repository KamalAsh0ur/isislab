#ifndef OPENSYLAB_ANALYZER_H
#define OPENSYLAB_ANALYZER_H

#include <string>

namespace opensylab {
namespace core {

class Analyzer {
public:
  Analyzer() = default;

  int getId() const { return id_; }
  void setId(int id) { id_ = id; }

  const std::string& getCode() const { return code_; }
  void setCode(const std::string& code) { code_ = code; }

  const std::string& getName() const { return name_; }
  void setName(const std::string& name) { name_ = name; }

  const std::string& getManufacturer() const { return manufacturer_; }
  void setManufacturer(const std::string& manufacturer) { manufacturer_ = manufacturer; }

  bool isActive() const { return active_; }
  void setActive(bool active) { active_ = active; }

private:
  int id_ = 0;
  std::string code_;
  std::string name_;
  std::string manufacturer_;
  bool active_ = true;
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_ANALYZER_H
