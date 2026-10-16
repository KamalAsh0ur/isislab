#ifndef OPENSYLAB_SAMPLE_REFERRAL_H
#define OPENSYLAB_SAMPLE_REFERRAL_H

#include <string>
#include <cstdint>
#include <nlohmann/json.hpp>

namespace opensylab {
namespace core {

class SampleReferral {
public:
  SampleReferral() = default;

  int getId() const { return id_; }
  void setId(int id) { id_ = id; }

  const std::string& getSampleId() const { return sampleId_; }
  void setSampleId(const std::string& sid) { sampleId_ = sid; }

  int getReferralLabId() const { return referralLabId_; }
  void setReferralLabId(int id) { referralLabId_ = id; }

  const std::string& getReferralLabName() const { return referralLabName_; }
  void setReferralLabName(const std::string& name) { referralLabName_ = name; }

  const std::string& getReferralLabAccreditation() const { return referralLabAccreditation_; }
  void setReferralLabAccreditation(const std::string& acc) { referralLabAccreditation_ = acc; }

  const std::string& getTestNames() const { return testNames_; }
  void setTestNames(const std::string& tests) { testNames_ = tests; }

  const std::string& getStatus() const { return status_; }
  void setStatus(const std::string& status) { status_ = status; }

  const std::string& getTransportCondition() const { return transportCondition_; }
  void setTransportCondition(const std::string& tc) { transportCondition_ = tc; }

  const std::string& getCourierName() const { return courierName_; }
  void setCourierName(const std::string& courier) { courierName_ = courier; }

  const std::string& getTrackingNumber() const { return trackingNumber_; }
  void setTrackingNumber(const std::string& tracking) { trackingNumber_ = tracking; }

  int64_t getDispatchedAt() const { return dispatchedAt_; }
  void setDispatchedAt(int64_t ts) { dispatchedAt_ = ts; }

  int64_t getExpectedResultsAt() const { return expectedResultsAt_; }
  void setExpectedResultsAt(int64_t ts) { expectedResultsAt_ = ts; }

  int64_t getResultsReceivedAt() const { return resultsReceivedAt_; }
  void setResultsReceivedAt(int64_t ts) { resultsReceivedAt_ = ts; }

  const std::string& getExternalReferenceId() const { return externalReferenceId_; }
  void setExternalReferenceId(const std::string& ref) { externalReferenceId_ = ref; }

  const std::string& getResultsData() const { return resultsData_; }
  void setResultsData(const std::string& res) { resultsData_ = res; }

  const std::string& getClinicalNotes() const { return clinicalNotes_; }
  void setClinicalNotes(const std::string& notes) { clinicalNotes_ = notes; }

  const std::string& getCreatedBy() const { return createdBy_; }
  void setCreatedBy(const std::string& user) { createdBy_ = user; }

  int64_t getCreatedAt() const { return createdAt_; }
  void setCreatedAt(int64_t ts) { createdAt_ = ts; }

  int64_t getUpdatedAt() const { return updatedAt_; }
  void setUpdatedAt(int64_t ts) { updatedAt_ = ts; }

  const std::string& getPatientName() const { return patientName_; }
  void setPatientName(const std::string& name) { patientName_ = name; }

  const std::string& getPatientId() const { return patientId_; }
  void setPatientId(const std::string& pid) { patientId_ = pid; }

  nlohmann::json toJson() const {
    return {
      {"id", id_},
      {"sample_id", sampleId_},
      {"referral_lab_id", referralLabId_},
      {"referral_lab_name", referralLabName_},
      {"referral_lab_accreditation", referralLabAccreditation_},
      {"test_names", testNames_},
      {"status", status_},
      {"transport_condition", transportCondition_},
      {"courier_name", courierName_},
      {"tracking_number", trackingNumber_},
      {"dispatched_at", dispatchedAt_},
      {"expected_results_at", expectedResultsAt_},
      {"results_received_at", resultsReceivedAt_},
      {"external_reference_id", externalReferenceId_},
      {"results_data", resultsData_},
      {"clinical_notes", clinicalNotes_},
      {"created_by", createdBy_},
      {"created_at", createdAt_},
      {"updated_at", updatedAt_},
      {"patient_name", patientName_},
      {"patient_id", patientId_}
    };
  }

  static SampleReferral fromJson(const nlohmann::json& j) {
    SampleReferral ref;
    if (j.contains("id") && j["id"].is_number()) ref.setId(j["id"].get<int>());
    if (j.contains("sample_id") && j["sample_id"].is_string()) ref.setSampleId(j["sample_id"].get<std::string>());
    if (j.contains("referral_lab_id") && j["referral_lab_id"].is_number()) ref.setReferralLabId(j["referral_lab_id"].get<int>());
    if (j.contains("test_names") && j["test_names"].is_string()) ref.setTestNames(j["test_names"].get<std::string>());
    if (j.contains("status") && j["status"].is_string()) ref.setStatus(j["status"].get<std::string>());
    if (j.contains("transport_condition") && j["transport_condition"].is_string()) ref.setTransportCondition(j["transport_condition"].get<std::string>());
    if (j.contains("courier_name") && j["courier_name"].is_string()) ref.setCourierName(j["courier_name"].get<std::string>());
    if (j.contains("tracking_number") && j["tracking_number"].is_string()) ref.setTrackingNumber(j["tracking_number"].get<std::string>());
    if (j.contains("dispatched_at") && j["dispatched_at"].is_number()) ref.setDispatchedAt(j["dispatched_at"].get<int64_t>());
    if (j.contains("expected_results_at") && j["expected_results_at"].is_number()) ref.setExpectedResultsAt(j["expected_results_at"].get<int64_t>());
    if (j.contains("results_received_at") && j["results_received_at"].is_number()) ref.setResultsReceivedAt(j["results_received_at"].get<int64_t>());
    if (j.contains("external_reference_id") && j["external_reference_id"].is_string()) ref.setExternalReferenceId(j["external_reference_id"].get<std::string>());
    if (j.contains("results_data") && j["results_data"].is_string()) ref.setResultsData(j["results_data"].get<std::string>());
    if (j.contains("clinical_notes") && j["clinical_notes"].is_string()) ref.setClinicalNotes(j["clinical_notes"].get<std::string>());
    return ref;
  }

private:
  int id_ = 0;
  std::string sampleId_;
  int referralLabId_ = 0;
  std::string referralLabName_;
  std::string referralLabAccreditation_;
  std::string testNames_;
  std::string status_ = "PENDING_DISPATCH";
  std::string transportCondition_ = "Ambient";
  std::string courierName_;
  std::string trackingNumber_;
  int64_t dispatchedAt_ = 0;
  int64_t expectedResultsAt_ = 0;
  int64_t resultsReceivedAt_ = 0;
  std::string externalReferenceId_;
  std::string resultsData_;
  std::string clinicalNotes_;
  std::string createdBy_;
  int64_t createdAt_ = 0;
  int64_t updatedAt_ = 0;

  std::string patientName_;
  std::string patientId_;
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_SAMPLE_REFERRAL_H
