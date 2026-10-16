#ifndef OPENSYLAB_UNIT_H
#define OPENSYLAB_UNIT_H

#include <string>

namespace opensylab {
namespace core {

class Unit {
public:
  Unit() = default;

  int getId() const { return id_; }
  void setId(int id) { id_ = id; }

  const std::string& getCode() const { return code_; }
  void setCode(const std::string& code) { code_ = code; }

  const std::string& getName() const { return name_; }
  void setName(const std::string& name) { name_ = name; }

private:
  int id_ = 0;
  std::string code_;
  std::string name_;
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_UNIT_H
