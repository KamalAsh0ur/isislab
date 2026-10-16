#ifndef OPENSYLAB_SPECIMENTYPE_H
#define OPENSYLAB_SPECIMENTYPE_H

#include <string>

namespace opensylab {
namespace core {

class SpecimenType {
public:
  SpecimenType() = default;

  int getId() const { return id_; }
  void setId(int id) { id_ = id; }

  const std::string& getCode() const { return code_; }
  void setCode(const std::string& code) { code_ = code; }

  const std::string& getNameEn() const { return nameEn_; }
  void setNameEn(const std::string& name) { nameEn_ = name; }

  const std::string& getNameAr() const { return nameAr_; }
  void setNameAr(const std::string& name) { nameAr_ = name; }

  const std::string& getDescription() const { return description_; }
  void setDescription(const std::string& desc) { description_ = desc; }

  bool isActive() const { return active_; }
  void setActive(bool active) { active_ = active; }

private:
  int id_ = 0;
  std::string code_;
  std::string nameEn_;
  std::string nameAr_;
  std::string description_;
  bool active_ = true;
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_SPECIMENTYPE_H
