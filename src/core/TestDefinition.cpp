#include "core/TestDefinition.h"

namespace opensylab {
namespace core {

std::string ReferenceRange::sexToString(Sex s) {
  switch (s) {
  case Sex::MALE: return "M";
  case Sex::FEMALE: return "F";
  case Sex::BOTH: return "B";
  default: return "B";
  }
}

ReferenceRange::Sex ReferenceRange::stringToSex(const std::string &s) {
  if (s == "M") return Sex::MALE;
  if (s == "F") return Sex::FEMALE;
  return Sex::BOTH;
}

TestDefinition::TestDefinition()
    : id_(0), turnaroundTimeMins_(0), isActive_(true), price_(0.0), resultType_("NUMERIC"),
      decimalPrecision_(2) {}

TestDefinition::TestDefinition(const std::string &code, const std::string &nameAr,
                               const std::string &nameEn)
    : id_(0), testCode_(code), nameAr_(nameAr), nameEn_(nameEn),
      turnaroundTimeMins_(0), isActive_(true), price_(0.0), resultType_("NUMERIC"),
      decimalPrecision_(2) {}

TestDefinition::TestDefinition(const std::string &code, const std::string &nameAr,
                               const std::string &nameEn, const std::string &shortName,
                               const std::string &category, const std::string &department)
    : id_(0), testCode_(code), nameAr_(nameAr), nameEn_(nameEn),
      department_(department), turnaroundTimeMins_(0), isActive_(true), price_(0.0),
      resultType_("NUMERIC"), decimalPrecision_(2) {}

} // namespace core
} // namespace opensylab
