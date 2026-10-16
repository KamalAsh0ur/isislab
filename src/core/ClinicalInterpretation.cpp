#include "core/ClinicalInterpretation.h"

namespace opensylab {
namespace core {

ClinicalInterpretation::ClinicalInterpretation()
    : createdAt_(std::time(nullptr)), updatedAt_(std::time(nullptr)) {}

ClinicalInterpretation::ClinicalInterpretation(const std::string &interpretationId,
                                               int orderId,
                                               const std::string &createdBy)
    : interpretationId_(interpretationId), orderId_(orderId),
      currentVersion_(1), status_(Status::DRAFT), createdBy_(createdBy),
      createdAt_(std::time(nullptr)), updatedAt_(std::time(nullptr)) {}

std::string ClinicalInterpretation::getStatusString() const {
  return statusToString(status_);
}

std::string ClinicalInterpretation::statusToString(Status status) {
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

ClinicalInterpretation::Status ClinicalInterpretation::stringToStatus(const std::string &str) {
  if (str == "FINAL_SIGNED") return Status::FINAL_SIGNED;
  if (str == "AMENDED") return Status::AMENDED;
  return Status::DRAFT;
}

} // namespace core
} // namespace opensylab
