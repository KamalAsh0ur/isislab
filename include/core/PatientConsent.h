#ifndef OPENSYLAB_PATIENT_CONSENT_H
#define OPENSYLAB_PATIENT_CONSENT_H

#include <string>
#include <cstdint>
#include <nlohmann/json.hpp>

namespace opensylab {
namespace core {

/**
 * @brief ISO 15189 Patient Informed Consent Entity
 */
class PatientConsent {
public:
  PatientConsent() = default;

  int getId() const { return id_; }
  void setId(int id) { id_ = id; }

  const std::string& getPatientId() const { return patientId_; }
  void setPatientId(const std::string& pid) { patientId_ = pid; }

  const std::string& getConsentType() const { return consentType_; }
  void setConsentType(const std::string& type) { consentType_ = type; }

  const std::string& getStatus() const { return status_; }
  void setStatus(const std::string& status) { status_ = status; }

  int64_t getGrantedAt() const { return grantedAt_; }
  void setGrantedAt(int64_t ts) { grantedAt_ = ts; }

  int64_t getExpiresAt() const { return expiresAt_; }
  void setExpiresAt(int64_t ts) { expiresAt_ = ts; }

  int64_t getRevokedAt() const { return revokedAt_; }
  void setRevokedAt(int64_t ts) { revokedAt_ = ts; }

  const std::string& getWitnessName() const { return witnessName_; }
  void setWitnessName(const std::string& name) { witnessName_ = name; }

  const std::string& getNotes() const { return notes_; }
  void setNotes(const std::string& notes) { notes_ = notes; }

  const std::string& getCreatedBy() const { return createdBy_; }
  void setCreatedBy(const std::string& user) { createdBy_ = user; }

  int64_t getCreatedAt() const { return createdAt_; }
  void setCreatedAt(int64_t ts) { createdAt_ = ts; }

  int64_t getUpdatedAt() const { return updatedAt_; }
  void setUpdatedAt(int64_t ts) { updatedAt_ = ts; }

  const std::string& getPatientName() const { return patientName_; }
  void setPatientName(const std::string& name) { patientName_ = name; }

  nlohmann::json toJson() const {
    return {
      {"id", id_},
      {"patient_id", patientId_},
      {"consent_type", consentType_},
      {"status", status_},
      {"granted_at", grantedAt_},
      {"expires_at", expiresAt_},
      {"revoked_at", revokedAt_},
      {"witness_name", witnessName_},
      {"notes", notes_},
      {"created_by", createdBy_},
      {"created_at", createdAt_},
      {"updated_at", updatedAt_},
      {"patient_name", patientName_}
    };
  }

  static PatientConsent fromJson(const nlohmann::json& j) {
    PatientConsent consent;
    if (j.contains("id") && j["id"].is_number()) consent.setId(j["id"].get<int>());
    if (j.contains("patient_id") && j["patient_id"].is_string()) consent.setPatientId(j["patient_id"].get<std::string>());
    if (j.contains("consent_type") && j["consent_type"].is_string()) consent.setConsentType(j["consent_type"].get<std::string>());
    if (j.contains("status") && j["status"].is_string()) consent.setStatus(j["status"].get<std::string>());
    if (j.contains("granted_at") && j["granted_at"].is_number()) consent.setGrantedAt(j["granted_at"].get<int64_t>());
    if (j.contains("expires_at") && j["expires_at"].is_number()) consent.setExpiresAt(j["expires_at"].get<int64_t>());
    if (j.contains("revoked_at") && j["revoked_at"].is_number()) consent.setRevokedAt(j["revoked_at"].get<int64_t>());
    if (j.contains("witness_name") && j["witness_name"].is_string()) consent.setWitnessName(j["witness_name"].get<std::string>());
    if (j.contains("notes") && j["notes"].is_string()) consent.setNotes(j["notes"].get<std::string>());
    if (j.contains("created_by") && j["created_by"].is_string()) consent.setCreatedBy(j["created_by"].get<std::string>());
    if (j.contains("patient_name") && j["patient_name"].is_string()) consent.setPatientName(j["patient_name"].get<std::string>());
    return consent;
  }

private:
  int id_ = 0;
  std::string patientId_;
  std::string consentType_ = "GENERAL_TESTING";
  std::string status_ = "GRANTED";
  int64_t grantedAt_ = 0;
  int64_t expiresAt_ = 0;
  int64_t revokedAt_ = 0;
  std::string witnessName_;
  std::string notes_;
  std::string createdBy_;
  int64_t createdAt_ = 0;
  int64_t updatedAt_ = 0;
  std::string patientName_;
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_PATIENT_CONSENT_H
