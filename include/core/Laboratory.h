#ifndef OPENSYLAB_LABORATORY_H
#define OPENSYLAB_LABORATORY_H

#include <string>

namespace opensylab {
namespace core {

class Laboratory {
public:
  Laboratory() = default;

  int getId() const { return id_; }
  void setId(int id) { id_ = id; }

  const std::string& getCode() const { return code_; }
  void setCode(const std::string& code) { code_ = code; }

  const std::string& getName() const { return name_; }
  void setName(const std::string& name) { name_ = name; }

  bool isMaster() const { return isMaster_; }
  void setIsMaster(bool isMaster) { isMaster_ = isMaster; }

private:
  int id_ = 0;
  std::string code_;
  std::string name_;
  bool isMaster_ = false;
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_LABORATORY_H
