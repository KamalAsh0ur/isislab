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
  case ReportType::LAB_REPORT:
    return "LAB_REPORT";
  case ReportType::HISTORY_REPORT:
    return "HISTORY_REPORT";
  default:
    return "UNKNOWN";
  }
}

Report::ReportType Report::stringToType(const std::string& typeStr) {
  if (typeStr == "VISIT") return ReportType::VISIT;
  if (typeStr == "INVOICE") return ReportType::INVOICE;
  if (typeStr == "DAILY_STATS") return ReportType::DAILY_STATS;
  if (typeStr == "LAB_REPORT") return ReportType::LAB_REPORT;
  if (typeStr == "HISTORY_REPORT") return ReportType::HISTORY_REPORT;
  return ReportType::UNKNOWN;
}

std::string Report::getStatusString() const {
  switch (status_) {
  case Status::DRAFT:
    return "DRAFT";
  case Status::PRELIMINARY:
    return "PRELIMINARY";
  case Status::FINAL:
    return "FINAL";
  case Status::AMENDED:
    return "AMENDED";
  case Status::CANCELLED:
    return "CANCELLED";
  default:
    return "UNKNOWN";
  }
}

Report::Status Report::stringToStatus(const std::string& statusStr) {
  if (statusStr == "DRAFT") return Status::DRAFT;
  if (statusStr == "PRELIMINARY") return Status::PRELIMINARY;
  if (statusStr == "FINAL") return Status::FINAL;
  if (statusStr == "AMENDED") return Status::AMENDED;
  if (statusStr == "CANCELLED") return Status::CANCELLED;
  return Status::UNKNOWN;
}

} // namespace core
} // namespace opensylab
