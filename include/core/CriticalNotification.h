#ifndef OPENSYLAB_CRITICALNOTIFICATION_H
#define OPENSYLAB_CRITICALNOTIFICATION_H

#include <string>
#include <ctime>
#include <optional>

namespace opensylab {
namespace core {

class CriticalNotification {
public:
  CriticalNotification() = default;

  int getId() const { return id_; }
  void setId(int id) { id_ = id; }

  int getResultId() const { return resultId_; }
  void setResultId(int id) { resultId_ = id; }

  const std::string& getNotifiedPerson() const { return notifiedPerson_; }
  void setNotifiedPerson(const std::string& person) { notifiedPerson_ = person; }

  const std::string& getNotificationMethod() const { return notificationMethod_; }
  void setNotificationMethod(const std::string& method) { notificationMethod_ = method; }

  const std::string& getNotifiedBy() const { return notifiedBy_; }
  void setNotifiedBy(const std::string& by) { notifiedBy_ = by; }

  std::time_t getNotifiedAt() const { return notifiedAt_; }
  void setNotifiedAt(std::time_t at) { notifiedAt_ = at; }

  const std::optional<std::string>& getNotes() const { return notes_; }
  void setNotes(const std::optional<std::string>& notes) { notes_ = notes; }

private:
  int id_ = 0;
  int resultId_ = 0; // Reference to TestResult.id (Wait, TestResult has both `id` (int) and `result_id` (TEXT). Usually relations in this DB refer to INTEGER PRIMARY KEY, I'll use int)
  std::string notifiedPerson_;
  std::string notificationMethod_;
  std::string notifiedBy_;
  std::time_t notifiedAt_ = 0;
  std::optional<std::string> notes_;
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_CRITICALNOTIFICATION_H
