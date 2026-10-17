#ifndef OPENSYLAB_B2B_CLIENT_H
#define OPENSYLAB_B2B_CLIENT_H

#include <string>
#include <cstdint>
#include <vector>
#include <nlohmann/json.hpp>

namespace opensylab {
namespace core {

class B2bClient {
public:
  B2bClient() = default;

  int getId() const { return id_; }
  void setId(int id) { id_ = id; }

  const std::string& getClientCode() const { return clientCode_; }
  void setClientCode(const std::string& code) { clientCode_ = code; }

  const std::string& getNameAr() const { return nameAr_; }
  void setNameAr(const std::string& name) { nameAr_ = name; }

  const std::string& getNameEn() const { return nameEn_; }
  void setNameEn(const std::string& name) { nameEn_ = name; }

  const std::string& getClientType() const { return clientType_; }
  void setClientType(const std::string& type) { clientType_ = type; }

  const std::string& getContactPerson() const { return contactPerson_; }
  void setContactPerson(const std::string& person) { contactPerson_ = person; }

  const std::string& getPhone() const { return phone_; }
  void setPhone(const std::string& phone) { phone_ = phone; }

  const std::string& getWhatsapp() const { return whatsapp_; }
  void setWhatsapp(const std::string& wa) { whatsapp_ = wa; }

  const std::string& getEmail() const { return email_; }
  void setEmail(const std::string& email) { email_ = email; }

  const std::string& getAddress() const { return address_; }
  void setAddress(const std::string& addr) { address_ = addr; }

  const std::string& getTaxRegistration() const { return taxRegistration_; }
  void setTaxRegistration(const std::string& tax) { taxRegistration_ = tax; }

  const std::string& getPricingModel() const { return pricingModel_; }
  void setPricingModel(const std::string& model) { pricingModel_ = model; }

  double getDefaultDiscountPct() const { return defaultDiscountPct_; }
  void setDefaultDiscountPct(double pct) { defaultDiscountPct_ = pct; }

  double getDefaultCommissionPct() const { return defaultCommissionPct_; }
  void setDefaultCommissionPct(double pct) { defaultCommissionPct_ = pct; }

  double getCreditLimit() const { return creditLimit_; }
  void setCreditLimit(double limit) { creditLimit_ = limit; }

  const std::string& getPaymentTerms() const { return paymentTerms_; }
  void setPaymentTerms(const std::string& terms) { paymentTerms_ = terms; }

  double getCurrentBalance() const { return currentBalance_; }
  void setCurrentBalance(double bal) { currentBalance_ = bal; }

  bool isActive() const { return isActive_; }
  void setIsActive(bool active) { isActive_ = active; }

  const std::string& getNotes() const { return notes_; }
  void setNotes(const std::string& notes) { notes_ = notes; }

  int64_t getCreatedAt() const { return createdAt_; }
  void setCreatedAt(int64_t ts) { createdAt_ = ts; }

  int64_t getUpdatedAt() const { return updatedAt_; }
  void setUpdatedAt(int64_t ts) { updatedAt_ = ts; }

  nlohmann::json toJson() const {
    return {
      {"id", id_},
      {"client_code", clientCode_},
      {"name_ar", nameAr_},
      {"name_en", nameEn_},
      {"client_type", clientType_},
      {"contact_person", contactPerson_},
      {"phone", phone_},
      {"whatsapp", whatsapp_},
      {"email", email_},
      {"address", address_},
      {"tax_registration", taxRegistration_},
      {"pricing_model", pricingModel_},
      {"default_discount_pct", defaultDiscountPct_},
      {"default_commission_pct", defaultCommissionPct_},
      {"credit_limit", creditLimit_},
      {"payment_terms", paymentTerms_},
      {"current_balance", currentBalance_},
      {"is_active", isActive_},
      {"notes", notes_},
      {"created_at", createdAt_},
      {"updated_at", updatedAt_}
    };
  }

  static B2bClient fromJson(const nlohmann::json& j) {
    B2bClient c;
    if (j.contains("id") && j["id"].is_number()) c.setId(j["id"].get<int>());
    if (j.contains("client_code") && j["client_code"].is_string()) c.setClientCode(j["client_code"].get<std::string>());
    if (j.contains("name_ar") && j["name_ar"].is_string()) c.setNameAr(j["name_ar"].get<std::string>());
    if (j.contains("name_en") && j["name_en"].is_string()) c.setNameEn(j["name_en"].get<std::string>());
    if (j.contains("client_type") && j["client_type"].is_string()) c.setClientType(j["client_type"].get<std::string>());
    if (j.contains("contact_person") && j["contact_person"].is_string()) c.setContactPerson(j["contact_person"].get<std::string>());
    if (j.contains("phone") && j["phone"].is_string()) c.setPhone(j["phone"].get<std::string>());
    if (j.contains("whatsapp") && j["whatsapp"].is_string()) c.setWhatsapp(j["whatsapp"].get<std::string>());
    if (j.contains("email") && j["email"].is_string()) c.setEmail(j["email"].get<std::string>());
    if (j.contains("address") && j["address"].is_string()) c.setAddress(j["address"].get<std::string>());
    if (j.contains("tax_registration") && j["tax_registration"].is_string()) c.setTaxRegistration(j["tax_registration"].get<std::string>());
    if (j.contains("pricing_model") && j["pricing_model"].is_string()) c.setPricingModel(j["pricing_model"].get<std::string>());
    if (j.contains("default_discount_pct") && j["default_discount_pct"].is_number()) c.setDefaultDiscountPct(j["default_discount_pct"].get<double>());
    if (j.contains("default_commission_pct") && j["default_commission_pct"].is_number()) c.setDefaultCommissionPct(j["default_commission_pct"].get<double>());
    if (j.contains("credit_limit") && j["credit_limit"].is_number()) c.setCreditLimit(j["credit_limit"].get<double>());
    if (j.contains("payment_terms") && j["payment_terms"].is_string()) c.setPaymentTerms(j["payment_terms"].get<std::string>());
    if (j.contains("current_balance") && j["current_balance"].is_number()) c.setCurrentBalance(j["current_balance"].get<double>());
    if (j.contains("is_active") && j["is_active"].is_boolean()) c.setIsActive(j["is_active"].get<bool>());
    if (j.contains("notes") && j["notes"].is_string()) c.setNotes(j["notes"].get<std::string>());
    return c;
  }

private:
  int id_ = 0;
  std::string clientCode_;
  std::string nameAr_;
  std::string nameEn_;
  std::string clientType_ = "CLINIC";
  std::string contactPerson_;
  std::string phone_;
  std::string whatsapp_;
  std::string email_;
  std::string address_;
  std::string taxRegistration_;
  std::string pricingModel_ = "CUSTOM_PRICE";
  double defaultDiscountPct_ = 0.0;
  double defaultCommissionPct_ = 0.0;
  double creditLimit_ = 0.0;
  std::string paymentTerms_ = "MONTHLY";
  double currentBalance_ = 0.0;
  bool isActive_ = true;
  std::string notes_;
  int64_t createdAt_ = 0;
  int64_t updatedAt_ = 0;
};

class B2bPriceRule {
public:
  B2bPriceRule() = default;

  int getId() const { return id_; }
  void setId(int id) { id_ = id; }

  int getB2bClientId() const { return b2bClientId_; }
  void setB2bClientId(int id) { b2bClientId_ = id; }

  const std::string& getItemType() const { return itemType_; }
  void setItemType(const std::string& type) { itemType_ = type; }

  int getItemId() const { return itemId_; }
  void setItemId(int id) { itemId_ = id; }

  double getCustomPrice() const { return customPrice_; }
  void setCustomPrice(double price) { customPrice_ = price; }

  double getCommissionAmount() const { return commissionAmount_; }
  void setCommissionAmount(double comm) { commissionAmount_ = comm; }

  double getCommissionPct() const { return commissionPct_; }
  void setCommissionPct(double pct) { commissionPct_ = pct; }

  bool isActive() const { return isActive_; }
  void setIsActive(bool active) { isActive_ = active; }

  int64_t getUpdatedAt() const { return updatedAt_; }
  void setUpdatedAt(int64_t ts) { updatedAt_ = ts; }

  nlohmann::json toJson() const {
    return {
      {"id", id_},
      {"b2b_client_id", b2bClientId_},
      {"item_type", itemType_},
      {"item_id", itemId_},
      {"custom_price", customPrice_},
      {"commission_amount", commissionAmount_},
      {"commission_pct", commissionPct_},
      {"is_active", isActive_},
      {"updated_at", updatedAt_}
    };
  }

  static B2bPriceRule fromJson(const nlohmann::json& j) {
    B2bPriceRule r;
    if (j.contains("id") && j["id"].is_number()) r.setId(j["id"].get<int>());
    if (j.contains("b2b_client_id") && j["b2b_client_id"].is_number()) r.setB2bClientId(j["b2b_client_id"].get<int>());
    if (j.contains("item_type") && j["item_type"].is_string()) r.setItemType(j["item_type"].get<std::string>());
    if (j.contains("item_id") && j["item_id"].is_number()) r.setItemId(j["item_id"].get<int>());
    if (j.contains("custom_price") && j["custom_price"].is_number()) r.setCustomPrice(j["custom_price"].get<double>());
    if (j.contains("commission_amount") && j["commission_amount"].is_number()) r.setCommissionAmount(j["commission_amount"].get<double>());
    if (j.contains("commission_pct") && j["commission_pct"].is_number()) r.setCommissionPct(j["commission_pct"].get<double>());
    if (j.contains("is_active") && j["is_active"].is_boolean()) r.setIsActive(j["is_active"].get<bool>());
    return r;
  }

private:
  int id_ = 0;
  int b2bClientId_ = 0;
  std::string itemType_ = "TEST";
  int itemId_ = 0;
  double customPrice_ = 0.0;
  double commissionAmount_ = 0.0;
  double commissionPct_ = 0.0;
  bool isActive_ = true;
  int64_t updatedAt_ = 0;
};

class B2bTransaction {
public:
  B2bTransaction() = default;

  int getId() const { return id_; }
  void setId(int id) { id_ = id; }

  const std::string& getTransactionId() const { return transactionId_; }
  void setTransactionId(const std::string& txId) { transactionId_ = txId; }

  int getB2bClientId() const { return b2bClientId_; }
  void setB2bClientId(int id) { b2bClientId_ = id; }

  const std::string& getOrderId() const { return orderId_; }
  void setOrderId(const std::string& oId) { orderId_ = oId; }

  const std::string& getTransactionType() const { return transactionType_; }
  void setTransactionType(const std::string& type) { transactionType_ = type; }

  double getDebit() const { return debit_; }
  void setDebit(double deb) { debit_ = deb; }

  double getCredit() const { return credit_; }
  void setCredit(double cred) { credit_ = cred; }

  double getRunningBalance() const { return runningBalance_; }
  void setRunningBalance(double bal) { runningBalance_ = bal; }

  const std::string& getPaymentMethod() const { return paymentMethod_; }
  void setPaymentMethod(const std::string& method) { paymentMethod_ = method; }

  const std::string& getReferenceNo() const { return referenceNo_; }
  void setReferenceNo(const std::string& ref) { referenceNo_ = ref; }

  const std::string& getNotes() const { return notes_; }
  void setNotes(const std::string& notes) { notes_ = notes; }

  const std::string& getRecordedBy() const { return recordedBy_; }
  void setRecordedBy(const std::string& user) { recordedBy_ = user; }

  int64_t getCreatedAt() const { return createdAt_; }
  void setCreatedAt(int64_t ts) { createdAt_ = ts; }

  nlohmann::json toJson() const {
    return {
      {"id", id_},
      {"transaction_id", transactionId_},
      {"b2b_client_id", b2bClientId_},
      {"order_id", orderId_},
      {"transaction_type", transactionType_},
      {"debit", debit_},
      {"credit", credit_},
      {"running_balance", runningBalance_},
      {"payment_method", paymentMethod_},
      {"reference_no", referenceNo_},
      {"notes", notes_},
      {"recorded_by", recordedBy_},
      {"created_at", createdAt_}
    };
  }

  static B2bTransaction fromJson(const nlohmann::json& j) {
    B2bTransaction t;
    if (j.contains("id") && j["id"].is_number()) t.setId(j["id"].get<int>());
    if (j.contains("transaction_id") && j["transaction_id"].is_string()) t.setTransactionId(j["transaction_id"].get<std::string>());
    if (j.contains("b2b_client_id") && j["b2b_client_id"].is_number()) t.setB2bClientId(j["b2b_client_id"].get<int>());
    if (j.contains("order_id") && j["order_id"].is_string()) t.setOrderId(j["order_id"].get<std::string>());
    if (j.contains("transaction_type") && j["transaction_type"].is_string()) t.setTransactionType(j["transaction_type"].get<std::string>());
    if (j.contains("debit") && j["debit"].is_number()) t.setDebit(j["debit"].get<double>());
    if (j.contains("credit") && j["credit"].is_number()) t.setCredit(j["credit"].get<double>());
    if (j.contains("running_balance") && j["running_balance"].is_number()) t.setRunningBalance(j["running_balance"].get<double>());
    if (j.contains("payment_method") && j["payment_method"].is_string()) t.setPaymentMethod(j["payment_method"].get<std::string>());
    if (j.contains("reference_no") && j["reference_no"].is_string()) t.setReferenceNo(j["reference_no"].get<std::string>());
    if (j.contains("notes") && j["notes"].is_string()) t.setNotes(j["notes"].get<std::string>());
    if (j.contains("recorded_by") && j["recorded_by"].is_string()) t.setRecordedBy(j["recorded_by"].get<std::string>());
    return t;
  }

private:
  int id_ = 0;
  std::string transactionId_;
  int b2bClientId_ = 0;
  std::string orderId_;
  std::string transactionType_ = "ORDER_CHARGE";
  double debit_ = 0.0;
  double credit_ = 0.0;
  double runningBalance_ = 0.0;
  std::string paymentMethod_;
  std::string referenceNo_;
  std::string notes_;
  std::string recordedBy_ = "system";
  int64_t createdAt_ = 0;
};

class HomeVisitBooking {
public:
  HomeVisitBooking() = default;

  int getId() const { return id_; }
  void setId(int id) { id_ = id; }

  const std::string& getVisitCode() const { return visitCode_; }
  void setVisitCode(const std::string& code) { visitCode_ = code; }

  const std::string& getPatientName() const { return patientName_; }
  void setPatientName(const std::string& name) { patientName_ = name; }

  const std::string& getPatientPhone() const { return patientPhone_; }
  void setPatientPhone(const std::string& phone) { patientPhone_ = phone; }

  const std::string& getPatientAddress() const { return patientAddress_; }
  void setPatientAddress(const std::string& addr) { patientAddress_ = addr; }

  const std::string& getLandmark() const { return landmark_; }
  void setLandmark(const std::string& lm) { landmark_ = lm; }

  const std::string& getScheduledDate() const { return scheduledDate_; }
  void setScheduledDate(const std::string& d) { scheduledDate_ = d; }

  const std::string& getScheduledTimeSlot() const { return scheduledTimeSlot_; }
  void setScheduledTimeSlot(const std::string& slot) { scheduledTimeSlot_ = slot; }

  const std::string& getRequestedTests() const { return requestedTests_; }
  void setRequestedTests(const std::string& tests) { requestedTests_ = tests; }

  const std::string& getAssignedPhlebotomist() const { return assignedPhlebotomist_; }
  void setAssignedPhlebotomist(const std::string& phleb) { assignedPhlebotomist_ = phleb; }

  double getVisitFee() const { return visitFee_; }
  void setVisitFee(double fee) { visitFee_ = fee; }

  const std::string& getStatus() const { return status_; }
  void setStatus(const std::string& st) { status_ = st; }

  const std::string& getOrderId() const { return orderId_; }
  void setOrderId(const std::string& oId) { orderId_ = oId; }

  const std::string& getNotes() const { return notes_; }
  void setNotes(const std::string& notes) { notes_ = notes; }

  int64_t getCreatedAt() const { return createdAt_; }
  void setCreatedAt(int64_t ts) { createdAt_ = ts; }

  int64_t getUpdatedAt() const { return updatedAt_; }
  void setUpdatedAt(int64_t ts) { updatedAt_ = ts; }

  nlohmann::json toJson() const {
    return {
      {"id", id_},
      {"visit_code", visitCode_},
      {"patient_name", patientName_},
      {"patient_phone", patientPhone_},
      {"patient_address", patientAddress_},
      {"landmark", landmark_},
      {"scheduled_date", scheduledDate_},
      {"scheduled_time_slot", scheduledTimeSlot_},
      {"requested_tests", requestedTests_},
      {"assigned_phlebotomist", assignedPhlebotomist_},
      {"visit_fee", visitFee_},
      {"status", status_},
      {"order_id", orderId_},
      {"notes", notes_},
      {"created_at", createdAt_},
      {"updated_at", updatedAt_}
    };
  }

  static HomeVisitBooking fromJson(const nlohmann::json& j) {
    HomeVisitBooking v;
    if (j.contains("id") && j["id"].is_number()) v.setId(j["id"].get<int>());
    if (j.contains("visit_code") && j["visit_code"].is_string()) v.setVisitCode(j["visit_code"].get<std::string>());
    if (j.contains("patient_name") && j["patient_name"].is_string()) v.setPatientName(j["patient_name"].get<std::string>());
    if (j.contains("patient_phone") && j["patient_phone"].is_string()) v.setPatientPhone(j["patient_phone"].get<std::string>());
    if (j.contains("patient_address") && j["patient_address"].is_string()) v.setPatientAddress(j["patient_address"].get<std::string>());
    if (j.contains("landmark") && j["landmark"].is_string()) v.setLandmark(j["landmark"].get<std::string>());
    if (j.contains("scheduled_date") && j["scheduled_date"].is_string()) v.setScheduledDate(j["scheduled_date"].get<std::string>());
    if (j.contains("scheduled_time_slot") && j["scheduled_time_slot"].is_string()) v.setScheduledTimeSlot(j["scheduled_time_slot"].get<std::string>());
    if (j.contains("requested_tests") && j["requested_tests"].is_string()) v.setRequestedTests(j["requested_tests"].get<std::string>());
    if (j.contains("assigned_phlebotomist") && j["assigned_phlebotomist"].is_string()) v.setAssignedPhlebotomist(j["assigned_phlebotomist"].get<std::string>());
    if (j.contains("visit_fee") && j["visit_fee"].is_number()) v.setVisitFee(j["visit_fee"].get<double>());
    if (j.contains("status") && j["status"].is_string()) v.setStatus(j["status"].get<std::string>());
    if (j.contains("order_id") && j["order_id"].is_string()) v.setOrderId(j["order_id"].get<std::string>());
    if (j.contains("notes") && j["notes"].is_string()) v.setNotes(j["notes"].get<std::string>());
    return v;
  }

private:
  int id_ = 0;
  std::string visitCode_;
  std::string patientName_;
  std::string patientPhone_;
  std::string patientAddress_;
  std::string landmark_;
  std::string scheduledDate_;
  std::string scheduledTimeSlot_ = "09:00 - 12:00";
  std::string requestedTests_;
  std::string assignedPhlebotomist_;
  double visitFee_ = 0.0;
  std::string status_ = "PENDING";
  std::string orderId_;
  std::string notes_;
  int64_t createdAt_ = 0;
  int64_t updatedAt_ = 0;
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_B2B_CLIENT_H
