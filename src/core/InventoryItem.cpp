#include "core/InventoryItem.h"

namespace opensylab {
namespace core {

std::string InventoryItem::getStatusString() const {
  switch (status_) {
  case Status::ACTIVE:
    return "ACTIVE";
  case Status::INACTIVE:
    return "INACTIVE";
  case Status::DELETED:
    return "DELETED";
  default:
    return "UNKNOWN";
  }
}

InventoryItem::Status InventoryItem::stringToStatus(const std::string &statusStr) {
  if (statusStr == "ACTIVE")
    return Status::ACTIVE;
  if (statusStr == "INACTIVE")
    return Status::INACTIVE;
  if (statusStr == "DELETED")
    return Status::DELETED;
  return Status::UNKNOWN;
}

} // namespace core
} // namespace opensylab
