#ifndef OPENSYLAB_PATIENT_H
#define OPENSYLAB_PATIENT_H

#include <ctime>
#include <string>

namespace opensylab {
namespace core {

/**
 * @brief Represents a patient in the LIMS
 */
class Patient {
public:
  enum class Sex { MALE, FEMALE, UNKNOWN };

  Patient();
  Patient(const std::string &patientId, const std::string &nameAr,
          const std::string &nameEn);

  ~Patient() = default;

  int getId() const { return id_; }
  const std::string &getPatientId() const { return patientId_; }
  const std::string &getNameAr() const { return nameAr_; }
  const std::string &getNameEn() const { return nameEn_; }
  Sex getSex() const { return sex_; }
  const std::string &getDateOfBirth() const { return dateOfBirth_; }
  const std::string &getPhone() const { return phone_; }
  const std::string &getAddress() const { return address_; }
  const std::string &getReferringPhysician() const { return referringPhysician_; }
  const std::string &getNotes() const { return notes_; }
  std::time_t getCreatedAt() const { return createdAt_; }
  std::time_t getUpdatedAt() const { return updatedAt_; }

  void setId(int id) { id_ = id; }
  void setPatientId(const std::string &patientId) { patientId_ = patientId; }
  void setNameAr(const std::string &nameAr) { nameAr_ = nameAr; }
  void setNameEn(const std::string &nameEn) { nameEn_ = nameEn; }
  void setSex(Sex sex) { sex_ = sex; }
  void setDateOfBirth(const std::string &dob) { dateOfBirth_ = dob; }
  void setPhone(const std::string &phone) { phone_ = phone; }
  void setAddress(const std::string &address) { address_ = address; }
  void setReferringPhysician(const std::string &physician) { referringPhysician_ = physician; }
  void setNotes(const std::string &notes) { notes_ = notes; }
  void setCreatedAt(std::time_t createdAt) { createdAt_ = createdAt; }
  void setUpdatedAt(std::time_t updatedAt) { updatedAt_ = updatedAt; }

  static std::string sexToString(Sex sex);
  static Sex stringToSex(const std::string &sexStr);

private:
  int id_;
  std::string patientId_;
  std::string nameAr_;
  std::string nameEn_;
  Sex sex_;
  std::string dateOfBirth_; // Format: YYYY-MM-DD
  std::string phone_;
  std::string address_;
  std::string referringPhysician_;
  std::string notes_;
  std::time_t createdAt_;
  std::time_t updatedAt_;
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_PATIENT_H
