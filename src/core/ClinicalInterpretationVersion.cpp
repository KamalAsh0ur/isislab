#include "core/ClinicalInterpretationVersion.h"

namespace opensylab {
namespace core {

ClinicalInterpretationVersion::ClinicalInterpretationVersion()
    : createdAt_(std::time(nullptr)) {}

ClinicalInterpretationVersion::ClinicalInterpretationVersion(
    const std::string &interpretationId, int versionNumber, Status status,
    const std::string &authorUsername, const std::string &authorName)
    : interpretationId_(interpretationId), versionNumber_(versionNumber),
      status_(status), category_(Category::DIAGNOSTIC_SUMMARY),
      authorUsername_(authorUsername), authorName_(authorName),
      createdAt_(std::time(nullptr)) {}

std::string ClinicalInterpretationVersion::getStatusString() const {
  return statusToString(status_);
}

std::string ClinicalInterpretationVersion::statusToString(Status status) {
  switch (status) {
  case Status::DRAFT:
    return "DRAFT";
  case Status::FINAL_SIGNED:
    return "FINAL_SIGNED";
  case Status::AMENDED:
    return "AMENDED";
  default:
    return "DRAFT";
  }
}

ClinicalInterpretationVersion::Status ClinicalInterpretationVersion::stringToStatus(const std::string &str) {
  if (str == "FINAL_SIGNED") return Status::FINAL_SIGNED;
  if (str == "AMENDED") return Status::AMENDED;
  return Status::DRAFT;
}

std::string ClinicalInterpretationVersion::getCategoryString() const {
  return categoryToString(category_);
}

std::string ClinicalInterpretationVersion::categoryToString(Category category) {
  switch (category) {
  case Category::DIAGNOSTIC_SUMMARY:
    return "DIAGNOSTIC_SUMMARY";
  case Category::CLINICAL_CORRELATION:
    return "CLINICAL_CORRELATION";
  case Category::RECOMMENDATION:
    return "RECOMMENDATION";
  case Category::CRITICAL_ALERT:
    return "CRITICAL_ALERT";
  case Category::METHODOLOGY_NOTE:
    return "METHODOLOGY_NOTE";
  default:
    return "DIAGNOSTIC_SUMMARY";
  }
}

ClinicalInterpretationVersion::Category ClinicalInterpretationVersion::stringToCategory(const std::string &str) {
  if (str == "CLINICAL_CORRELATION") return Category::CLINICAL_CORRELATION;
  if (str == "RECOMMENDATION") return Category::RECOMMENDATION;
  if (str == "CRITICAL_ALERT") return Category::CRITICAL_ALERT;
  if (str == "METHODOLOGY_NOTE") return Category::METHODOLOGY_NOTE;
  return Category::DIAGNOSTIC_SUMMARY;
}

} // namespace core
} // namespace opensylab
