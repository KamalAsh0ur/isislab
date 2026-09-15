#include "core/Patient.h"
#include <unordered_map>

namespace opensylab {
namespace core {

Patient::Patient()
    : id_(0), patientId_(""), nameAr_(""), nameEn_(""), sex_(Sex::UNKNOWN),
      dateOfBirth_(""), phone_(""), address_(""), referringPhysician_(""),
      notes_(""), createdAt_(std::time(nullptr)),
      updatedAt_(std::time(nullptr)) {}

Patient::Patient(const std::string &patientId, const std::string &nameAr,
                 const std::string &nameEn)
    : id_(0), patientId_(patientId), nameAr_(nameAr), nameEn_(nameEn),
      sex_(Sex::UNKNOWN), dateOfBirth_(""), phone_(""), address_(""),
      referringPhysician_(""), notes_(""), createdAt_(std::time(nullptr)),
      updatedAt_(std::time(nullptr)) {}

std::string Patient::sexToString(Sex sex) {
  switch (sex) {
  case Sex::MALE:
    return "MALE";
  case Sex::FEMALE:
    return "FEMALE";
  default:
    return "UNKNOWN";
  }
}

Patient::Sex Patient::stringToSex(const std::string &sexStr) {
  static const std::unordered_map<std::string, Sex> sexMap = {
      {"MALE", Sex::MALE},
      {"FEMALE", Sex::FEMALE},
      {"UNKNOWN", Sex::UNKNOWN}};

  auto it = sexMap.find(sexStr);
  if (it != sexMap.end()) {
    return it->second;
  }
  return Sex::UNKNOWN;
}

} // namespace core
} // namespace opensylab
