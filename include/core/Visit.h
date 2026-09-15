#ifndef OPENSYLAB_VISIT_H
#define OPENSYLAB_VISIT_H

#include <ctime>
#include <string>

namespace opensylab {
namespace core {

/**
 * @brief Represents a patient's visit to the lab
 */
class Visit {
public:
  Visit();
  Visit(const std::string &visitId, int patientId);

  ~Visit() = default;

  int getId() const { return id_; }
  const std::string &getVisitId() const { return visitId_; }
  int getPatientId() const { return patientId_; }
  std::time_t getVisitDate() const { return visitDate_; }
  const std::string &getPhysician() const { return physician_; }
  const std::string &getNotes() const { return notes_; }
  std::time_t getCreatedAt() const { return createdAt_; }
  std::time_t getUpdatedAt() const { return updatedAt_; }

  void setId(int id) { id_ = id; }
  void setVisitId(const std::string &visitId) { visitId_ = visitId; }
  void setPatientId(int patientId) { patientId_ = patientId; }
  void setVisitDate(std::time_t visitDate) { visitDate_ = visitDate; }
  void setPhysician(const std::string &physician) { physician_ = physician; }
  void setNotes(const std::string &notes) { notes_ = notes; }
  void setCreatedAt(std::time_t createdAt) { createdAt_ = createdAt; }
  void setUpdatedAt(std::time_t updatedAt) { updatedAt_ = updatedAt; }

private:
  int id_;
  std::string visitId_;
  int patientId_;
  std::time_t visitDate_;
  std::string physician_;
  std::string notes_;
  std::time_t createdAt_;
  std::time_t updatedAt_;
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_VISIT_H
