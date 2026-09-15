#include "core/TestProfile.h"

namespace opensylab {
namespace core {

TestProfile::TestProfile() : id_(0), isActive_(true) {}

TestProfile::TestProfile(const std::string &code, const std::string &nameAr,
                         const std::string &nameEn)
    : id_(0), profileCode_(code), nameAr_(nameAr), nameEn_(nameEn),
      isActive_(true) {}

} // namespace core
} // namespace opensylab
