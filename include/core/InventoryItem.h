#pragma once

#include <string>
#include <ctime>

namespace opensylab {
namespace core {

class InventoryItem {
public:
  enum class Status { ACTIVE, INACTIVE, DELETED, UNKNOWN };

  InventoryItem() = default;

  // Getters
  int getId() const { return id_; }
  const std::string &getName() const { return name_; }
  const std::string &getBatchNumber() const { return batchNumber_; }
  int getQuantity() const { return quantity_; }
  int getReorderLevel() const { return reorderLevel_; }
  const std::string &getUnit() const { return unit_; }
  std::time_t getExpirationDate() const { return expirationDate_; }
  const std::string &getLocation() const { return location_; }
  Status getStatus() const { return status_; }

  // Setters
  void setId(int id) { id_ = id; }
  void setName(const std::string &name) { name_ = name; }
  void setBatchNumber(const std::string &batchNumber) { batchNumber_ = batchNumber; }
  void setQuantity(int quantity) { quantity_ = quantity; }
  void setReorderLevel(int reorderLevel) { reorderLevel_ = reorderLevel; }
  void setUnit(const std::string &unit) { unit_ = unit; }
  void setExpirationDate(std::time_t expirationDate) { expirationDate_ = expirationDate; }
  void setLocation(const std::string &location) { location_ = location; }
  void setStatus(Status status) { status_ = status; }

  // Helpers
  std::string getStatusString() const;
  static Status stringToStatus(const std::string &statusStr);

private:
  int id_{0};
  std::string name_;
  std::string batchNumber_;
  int quantity_{0};
  int reorderLevel_{0};
  std::string unit_;
  std::time_t expirationDate_{0};
  std::string location_;
  Status status_{Status::ACTIVE};
};

} // namespace core
} // namespace opensylab
