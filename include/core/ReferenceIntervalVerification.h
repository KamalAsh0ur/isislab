#ifndef OPENSYLAB_REFERENCEINTERVALVERIFICATION_H
#define OPENSYLAB_REFERENCEINTERVALVERIFICATION_H

#include <string>
#include <ctime>
#include <optional>

namespace opensylab {
namespace core {

class ReferenceIntervalVerification {
public:
  ReferenceIntervalVerification() = default;

  int getId() const { return id_; }
  void setId(int id) { id_ = id; }

  int getReferenceIntervalId() const { return referenceIntervalId_; }
  void setReferenceIntervalId(int id) { referenceIntervalId_ = id; }

  const std::string& getAction() const { return action_; }
  void setAction(const std::string& action) { action_ = action; }

  const std::string& getPerformedBy() const { return performedBy_; }
  void setPerformedBy(const std::string& by) { performedBy_ = by; }

  std::time_t getPerformedAt() const { return performedAt_; }
  void setPerformedAt(std::time_t at) { performedAt_ = at; }

  const std::optional<std::string>& getDecision() const { return decision_; }
  void setDecision(const std::optional<std::string>& decision) { decision_ = decision; }

  const std::optional<std::string>& getNotes() const { return notes_; }
  void setNotes(const std::optional<std::string>& notes) { notes_ = notes; }

  const std::optional<std::string>& getEvidence() const { return evidence_; }
  void setEvidence(const std::optional<std::string>& evidence) { evidence_ = evidence; }

  const std::optional<std::string>& getPreviousStatus() const { return previousStatus_; }
  void setPreviousStatus(const std::optional<std::string>& status) { previousStatus_ = status; }

  const std::optional<std::string>& getNewStatus() const { return newStatus_; }
  void setNewStatus(const std::optional<std::string>& status) { newStatus_ = status; }

private:
  int id_ = 0;
  int referenceIntervalId_ = 0;
  std::string action_;
  std::string performedBy_;
  std::time_t performedAt_ = 0;
  std::optional<std::string> decision_;
  std::optional<std::string> notes_;
  std::optional<std::string> evidence_;
  std::optional<std::string> previousStatus_;
  std::optional<std::string> newStatus_;
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_REFERENCEINTERVALVERIFICATION_H
