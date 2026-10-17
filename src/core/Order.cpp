#include "core/Order.h"
#include <stdexcept>
#include <unordered_map>

namespace opensylab {
namespace core {

// Konstruktoren
Order::Order()
    : id_(0), orderId_(""), sampleId_(""), testType_(""),
      testDefinitionId_(0), visitId_(0), patientId_(0), price_(0.0),
      discountType_("NONE"), discountValue_(0.0), netPrice_(0.0),
      status_(Status::REQUESTED), priority_(Priority::NORMAL),
      requestedDate_(std::time(nullptr)), completedDate_(0), requestedBy_(""),
      notes_("") {}

Order::Order(const std::string &orderId)
    : id_(0), orderId_(orderId), sampleId_(""), testType_(""),
      testDefinitionId_(0), visitId_(0), patientId_(0), price_(0.0),
      discountType_("NONE"), discountValue_(0.0), netPrice_(0.0),
      status_(Status::REQUESTED), priority_(Priority::NORMAL),
      requestedDate_(std::time(nullptr)), completedDate_(0), requestedBy_(""),
      notes_("") {}

Order::Order(const std::string &orderId, const std::string &sampleId,
             const std::string &testType)
    : id_(0), orderId_(orderId), sampleId_(sampleId), testType_(testType),
      testDefinitionId_(0), visitId_(0), patientId_(0), price_(0.0),
      discountType_("NONE"), discountValue_(0.0), netPrice_(0.0),
      status_(Status::REQUESTED), priority_(Priority::NORMAL),
      requestedDate_(std::time(nullptr)), completedDate_(0), requestedBy_(""),
      notes_("") {}

void Order::calculateNetPrice() {
  if (discountType_ == "PERCENTAGE") {
    const double factor = (discountValue_ >= 0.0 && discountValue_ <= 100.0)
                              ? (1.0 - (discountValue_ / 100.0))
                              : 0.0;
    netPrice_ = std::max(0.0, price_ * factor);
  } else if (discountType_ == "FIXED") {
    netPrice_ = std::max(0.0, price_ - discountValue_);
  } else {
    netPrice_ = price_;
  }
}

// Status-Hilfsfunktionen
std::string Order::getStatusString() const { return statusToString(status_); }

std::string Order::statusToString(Status status) {
  switch (status) {
  case Status::REQUESTED:
    return "REQUESTED";
  case Status::IN_PROGRESS:
    return "IN_PROGRESS";
  case Status::COMPLETED:
    return "COMPLETED";
  case Status::VALIDATED:
    return "VALIDATED";
  case Status::CANCELLED:
    return "CANCELLED";
  default:
    return "UNKNOWN";
  }
}

Order::Status Order::stringToStatus(const std::string &statusStr) {
  static const std::unordered_map<std::string, Status> statusMap = {
      {"Angefordert", Status::REQUESTED},
      {"REQUESTED", Status::REQUESTED},
      {"In Bearbeitung", Status::IN_PROGRESS},
      {"IN_PROGRESS", Status::IN_PROGRESS},
      {"Abgeschlossen", Status::COMPLETED},
      {"COMPLETED", Status::COMPLETED},
      {"Validiert", Status::VALIDATED},
      {"VALIDATED", Status::VALIDATED},
      {"Storniert", Status::CANCELLED},
      {"CANCELLED", Status::CANCELLED},
  };

  auto it = statusMap.find(statusStr);
  if (it != statusMap.end()) {
    return it->second;
  }

  return Status::REQUESTED;
}

bool Order::isValidStatusString(const std::string &statusStr) {
  static const std::unordered_map<std::string, Status> m = {
      {"Angefordert", Status::REQUESTED}, {"REQUESTED", Status::REQUESTED},
      {"In Bearbeitung", Status::IN_PROGRESS}, {"IN_PROGRESS", Status::IN_PROGRESS},
      {"Abgeschlossen", Status::COMPLETED}, {"COMPLETED", Status::COMPLETED},
      {"Validiert", Status::VALIDATED}, {"VALIDATED", Status::VALIDATED},
      {"Storniert", Status::CANCELLED}, {"CANCELLED", Status::CANCELLED},
  };
  return m.count(statusStr) > 0;
}

// Priorität-Hilfsfunktionen
std::string Order::getPriorityString() const {
  return priorityToString(priority_);
}

std::string Order::priorityToString(Priority priority) {
  switch (priority) {
  case Priority::NORMAL:
    return "NORMAL";
  case Priority::URGENT:
    return "URGENT";
  case Priority::EMERGENCY:
    return "EMERGENCY";
  default:
    return "UNKNOWN";
  }
}

Order::Priority Order::stringToPriority(const std::string &priorityStr) {
  static const std::unordered_map<std::string, Priority> priorityMap = {
      {"Normal", Priority::NORMAL},     {"NORMAL", Priority::NORMAL},
      {"Dringend", Priority::URGENT},   {"URGENT", Priority::URGENT},
      {"Notfall", Priority::EMERGENCY}, {"EMERGENCY", Priority::EMERGENCY},
  };

  auto it = priorityMap.find(priorityStr);
  if (it != priorityMap.end()) {
    return it->second;
  }

  return Priority::NORMAL;
}

bool Order::isValidPriorityString(const std::string &priorityStr) {
  static const std::unordered_map<std::string, Priority> m = {
      {"Normal", Priority::NORMAL}, {"NORMAL", Priority::NORMAL},
      {"Dringend", Priority::URGENT}, {"URGENT", Priority::URGENT},
      {"Notfall", Priority::EMERGENCY}, {"EMERGENCY", Priority::EMERGENCY},
  };
  return m.count(priorityStr) > 0;
}

} // namespace core
} // namespace opensylab
