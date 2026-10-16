#include "core/InterpretationTemplate.h"

namespace opensylab {
namespace core {

InterpretationTemplate::InterpretationTemplate()
    : createdAt_(std::time(nullptr)), updatedAt_(std::time(nullptr)) {}

InterpretationTemplate::InterpretationTemplate(const std::string &code,
                                               const std::string &discipline,
                                               const std::string &titleEn,
                                               const std::string &titleAr)
    : code_(code), discipline_(discipline), titleEn_(titleEn), titleAr_(titleAr),
      version_(1), status_(Status::DRAFT), isActive_(true),
      createdAt_(std::time(nullptr)), updatedAt_(std::time(nullptr)) {}

std::string InterpretationTemplate::getStatusString() const {
  return statusToString(status_);
}

std::string InterpretationTemplate::statusToString(Status status) {
  switch (status) {
  case Status::DRAFT:
    return "DRAFT";
  case Status::UNDER_REVIEW:
    return "UNDER_REVIEW";
  case Status::APPROVED:
    return "APPROVED";
  case Status::DEPRECATED:
    return "DEPRECATED";
  default:
    return "DRAFT";
  }
}

InterpretationTemplate::Status InterpretationTemplate::stringToStatus(const std::string &str) {
  if (str == "UNDER_REVIEW") return Status::UNDER_REVIEW;
  if (str == "APPROVED") return Status::APPROVED;
  if (str == "DEPRECATED") return Status::DEPRECATED;
  return Status::DRAFT;
}

} // namespace core
} // namespace opensylab
