#ifndef OPENSYLAB_TEST_PROFILE_H
#define OPENSYLAB_TEST_PROFILE_H

#include <string>
#include <vector>
#include "core/TestDefinition.h"

namespace opensylab {
namespace core {

class TestProfile {
public:
  TestProfile();
  TestProfile(const std::string &code, const std::string &nameAr,
              const std::string &nameEn);
  ~TestProfile() = default;

  int getId() const { return id_; }
  const std::string &getProfileCode() const { return profileCode_; }
  const std::string &getNameAr() const { return nameAr_; }
  const std::string &getNameEn() const { return nameEn_; }
  bool isActive() const { return isActive_; }

  const std::vector<TestDefinition> &getTests() const { return tests_; }
  void addTest(const TestDefinition &test) { tests_.push_back(test); }
  void clearTests() { tests_.clear(); }

  void setId(int id) { id_ = id; }
  void setProfileCode(const std::string &code) { profileCode_ = code; }
  void setNameAr(const std::string &name) { nameAr_ = name; }
  void setNameEn(const std::string &name) { nameEn_ = name; }
  void setActive(bool active) { isActive_ = active; }

private:
  int id_;
  std::string profileCode_;
  std::string nameAr_;
  std::string nameEn_;
  bool isActive_;

  std::vector<TestDefinition> tests_;
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_TEST_PROFILE_H
