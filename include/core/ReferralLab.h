#ifndef OPENSYLAB_REFERRAL_LAB_H
#define OPENSYLAB_REFERRAL_LAB_H

#include <string>
#include <cstdint>
#include <nlohmann/json.hpp>

namespace opensylab {
namespace core {

class ReferralLab {
public:
  ReferralLab() = default;

  int getId() const { return id_; }
  void setId(int id) { id_ = id; }

  const std::string& getCode() const { return code_; }
  void setCode(const std::string& code) { code_ = code; }

  const std::string& getName() const { return name_; }
  void setName(const std::string& name) { name_ = name; }

  const std::string& getContactPerson() const { return contactPerson_; }
  void setContactPerson(const std::string& person) { contactPerson_ = person; }

  const std::string& getPhone() const { return phone_; }
  void setPhone(const std::string& phone) { phone_ = phone; }

  const std::string& getEmail() const { return email_; }
  void setEmail(const std::string& email) { email_ = email; }

  const std::string& getAddress() const { return address_; }
  void setAddress(const std::string& address) { address_ = address; }

  const std::string& getAccreditationNumber() const { return accreditationNumber_; }
  void setAccreditationNumber(const std::string& acc) { accreditationNumber_ = acc; }

  bool isActive() const { return isActive_; }
  void setIsActive(bool active) { isActive_ = active; }

  int64_t getCreatedAt() const { return createdAt_; }
  void setCreatedAt(int64_t ts) { createdAt_ = ts; }

  int64_t getUpdatedAt() const { return updatedAt_; }
  void setUpdatedAt(int64_t ts) { updatedAt_ = ts; }

  nlohmann::json toJson() const {
    return {
      {"id", id_},
      {"code", code_},
      {"name", name_},
      {"contact_person", contactPerson_},
      {"phone", phone_},
      {"email", email_},
      {"address", address_},
      {"accreditation_number", accreditationNumber_},
      {"is_active", isActive_},
      {"created_at", createdAt_},
      {"updated_at", updatedAt_}
    };
  }

  static ReferralLab fromJson(const nlohmann::json& j) {
    ReferralLab lab;
    if (j.contains("id") && j["id"].is_number()) lab.setId(j["id"].get<int>());
    if (j.contains("code") && j["code"].is_string()) lab.setCode(j["code"].get<std::string>());
    if (j.contains("name") && j["name"].is_string()) lab.setName(j["name"].get<std::string>());
    if (j.contains("contact_person") && j["contact_person"].is_string()) lab.setContactPerson(j["contact_person"].get<std::string>());
    if (j.contains("phone") && j["phone"].is_string()) lab.setPhone(j["phone"].get<std::string>());
    if (j.contains("email") && j["email"].is_string()) lab.setEmail(j["email"].get<std::string>());
    if (j.contains("address") && j["address"].is_string()) lab.setAddress(j["address"].get<std::string>());
    if (j.contains("accreditation_number") && j["accreditation_number"].is_string()) lab.setAccreditationNumber(j["accreditation_number"].get<std::string>());
    if (j.contains("is_active") && j["is_active"].is_boolean()) lab.setIsActive(j["is_active"].get<bool>());
    return lab;
  }

private:
  int id_ = 0;
  std::string code_;
  std::string name_;
  std::string contactPerson_;
  std::string phone_;
  std::string email_;
  std::string address_;
  std::string accreditationNumber_;
  bool isActive_ = true;
  int64_t createdAt_ = 0;
  int64_t updatedAt_ = 0;
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_REFERRAL_LAB_H
