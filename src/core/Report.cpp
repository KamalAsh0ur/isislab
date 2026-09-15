#include "core/Report.h"

namespace opensylab {
namespace core {

std::string Report::getTypeString() const {
  switch (type_) {
  case ReportType::VISIT:
    return "VISIT";
  case ReportType::INVOICE:
    return "INVOICE";
  case ReportType::DAILY_STATS:
    return "DAILY_STATS";
  default:
    return "UNKNOWN";
  }
}

Report::ReportType Report::stringToType(const std::string& typeStr) {
  if (typeStr == "VISIT") return ReportType::VISIT;
  if (typeStr == "INVOICE") return ReportType::INVOICE;
  if (typeStr == "DAILY_STATS") return ReportType::DAILY_STATS;
  return ReportType::UNKNOWN;
}

std::string Report::getStatusString() const {
  switch (status_) {
  case Status::DRAFT:
    return "DRAFT";
  case Status::FINAL:
    return "FINAL";
  default:
    return "UNKNOWN";
  }
}

Report::Status Report::stringToStatus(const std::string& statusStr) {
  if (statusStr == "DRAFT") return Status::DRAFT;
  if (statusStr == "FINAL") return Status::FINAL;
  return Status::UNKNOWN;
}

} // namespace core
} // namespace opensylab
