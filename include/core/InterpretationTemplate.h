#ifndef OPENSYLAB_INTERPRETATION_TEMPLATE_H
#define OPENSYLAB_INTERPRETATION_TEMPLATE_H

#include <ctime>
#include <string>

namespace opensylab {
namespace core {

/**
 * @brief Core entity representing a governed clinical comment/macro template
 */
class InterpretationTemplate {
public:
  enum class Status {
    DRAFT,
    UNDER_REVIEW,
    APPROVED,
    DEPRECATED
  };

  InterpretationTemplate();
  InterpretationTemplate(const std::string &code, const std::string &discipline,
                         const std::string &titleEn, const std::string &titleAr);

  ~InterpretationTemplate() = default;

  // Getters
  int getId() const { return id_; }
  const std::string &getCode() const { return code_; }
  const std::string &getDiscipline() const { return discipline_; }
  const std::string &getTitleEn() const { return titleEn_; }
  const std::string &getTitleAr() const { return titleAr_; }
  const std::string &getTemplateEn() const { return templateEn_; }
  const std::string &getTemplateAr() const { return templateAr_; }
  const std::string &getRecommendationsEn() const { return recommendationsEn_; }
  const std::string &getRecommendationsAr() const { return recommendationsAr_; }
  const std::string &getClinicalReference() const { return clinicalReference_; }
  const std::string &getReviewedByClinician() const { return reviewedByClinician_; }
  int getVersion() const { return version_; }
  const std::string &getAdvisoryDisclaimerEn() const { return advisoryDisclaimerEn_; }
  const std::string &getAdvisoryDisclaimerAr() const { return advisoryDisclaimerAr_; }
  const std::string &getApplicableTests() const { return applicableTests_; }
  Status getStatus() const { return status_; }
  bool isActive() const { return isActive_; }
  std::time_t getCreatedAt() const { return createdAt_; }
  std::time_t getUpdatedAt() const { return updatedAt_; }

  // Setters
  void setId(int id) { id_ = id; }
  void setCode(const std::string &c) { code_ = c; }
  void setDiscipline(const std::string &d) { discipline_ = d; }
  void setTitleEn(const std::string &t) { titleEn_ = t; }
  void setTitleAr(const std::string &t) { titleAr_ = t; }
  void setTemplateEn(const std::string &t) { templateEn_ = t; }
  void setTemplateAr(const std::string &t) { templateAr_ = t; }
  void setRecommendationsEn(const std::string &r) { recommendationsEn_ = r; }
  void setRecommendationsAr(const std::string &r) { recommendationsAr_ = r; }
  void setClinicalReference(const std::string &ref) { clinicalReference_ = ref; }
  void setReviewedByClinician(const std::string &doc) { reviewedByClinician_ = doc; }
  void setVersion(int v) { version_ = v; }
  void setAdvisoryDisclaimerEn(const std::string &d) { advisoryDisclaimerEn_ = d; }
  void setAdvisoryDisclaimerAr(const std::string &d) { advisoryDisclaimerAr_ = d; }
  void setApplicableTests(const std::string &tests) { applicableTests_ = tests; }
  void setStatus(Status s) { status_ = s; }
  void setIsActive(bool a) { isActive_ = a; }
  void setCreatedAt(std::time_t t) { createdAt_ = t; }
  void setUpdatedAt(std::time_t t) { updatedAt_ = t; }

  // Helpers
  std::string getStatusString() const;
  static std::string statusToString(Status status);
  static Status stringToStatus(const std::string &str);

private:
  int id_{0};
  std::string code_;
  std::string discipline_;
  std::string titleEn_;
  std::string titleAr_;
  std::string templateEn_;
  std::string templateAr_;
  std::string recommendationsEn_;
  std::string recommendationsAr_;
  std::string clinicalReference_;
  std::string reviewedByClinician_;
  int version_{1};
  std::string advisoryDisclaimerEn_{"Clinical correlation with patient history and examinations is required."};
  std::string advisoryDisclaimerAr_{"تفسير هذه النتائج استرشادي ويجب ربطه بالحالة الإكلينيكية والفحص الطبي الشامل."};
  std::string applicableTests_;
  Status status_{Status::DRAFT};
  bool isActive_{true};
  std::time_t createdAt_{0};
  std::time_t updatedAt_{0};
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_INTERPRETATION_TEMPLATE_H
