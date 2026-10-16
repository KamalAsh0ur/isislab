#ifndef OPENSYLAB_CLINICAL_INTERPRETATION_H
#define OPENSYLAB_CLINICAL_INTERPRETATION_H

#include "core/ClinicalInterpretationVersion.h"
#include <ctime>
#include <string>

namespace opensylab {
namespace core {

/**
 * @brief Core entity representing the parent Clinical Interpretation record for an Order
 *
 * Implements ISO 15189:2022 clinical commenting lifecycle:
 * DRAFT -> FINAL_SIGNED -> AMENDED
 */
class ClinicalInterpretation {
public:
  enum class Status {
    DRAFT,
    FINAL_SIGNED,
    AMENDED
  };

  ClinicalInterpretation();
  ClinicalInterpretation(const std::string &interpretationId, int orderId,
                         const std::string &createdBy);

  ~ClinicalInterpretation() = default;

  // Getters
  int getId() const { return id_; }
  const std::string &getInterpretationId() const { return interpretationId_; }
  int getOrderId() const { return orderId_; }
  int getCurrentVersion() const { return currentVersion_; }
  Status getStatus() const { return status_; }
  const std::string &getCreatedBy() const { return createdBy_; }
  std::time_t getCreatedAt() const { return createdAt_; }
  std::time_t getUpdatedAt() const { return updatedAt_; }
  bool hasLatestVersion() const { return hasLatestVersion_; }
  const ClinicalInterpretationVersion &getLatestVersion() const { return latestVersion_; }

  // Setters
  void setId(int id) { id_ = id; }
  void setInterpretationId(const std::string &id) { interpretationId_ = id; }
  void setOrderId(int orderId) { orderId_ = orderId; }
  void setCurrentVersion(int version) { currentVersion_ = version; }
  void setStatus(Status status) { status_ = status; }
  void setCreatedBy(const std::string &user) { createdBy_ = user; }
  void setCreatedAt(std::time_t t) { createdAt_ = t; }
  void setUpdatedAt(std::time_t t) { updatedAt_ = t; }
  void setLatestVersion(const ClinicalInterpretationVersion &version) {
    latestVersion_ = version;
    hasLatestVersion_ = true;
  }

  // Helpers
  std::string getStatusString() const;
  static std::string statusToString(Status status);
  static Status stringToStatus(const std::string &str);

private:
  int id_{0};
  std::string interpretationId_;
  int orderId_{0};
  int currentVersion_{1};
  Status status_{Status::DRAFT};
  std::string createdBy_;
  std::time_t createdAt_{0};
  std::time_t updatedAt_{0};
  bool hasLatestVersion_{false};
  ClinicalInterpretationVersion latestVersion_;
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_CLINICAL_INTERPRETATION_H
