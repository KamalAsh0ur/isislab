#ifndef OPENSYLAB_CLINICAL_INTERPRETATION_VERSION_H
#define OPENSYLAB_CLINICAL_INTERPRETATION_VERSION_H

#include <ctime>
#include <string>

namespace opensylab {
namespace core {

/**
 * @brief Represents an immutable version snapshot of a clinical interpretation
 *
 * Immutability enforced at DB level via SQL triggers.
 */
class ClinicalInterpretationVersion {
public:
  enum class Status {
    DRAFT,
    FINAL_SIGNED,
    AMENDED
  };

  enum class Category {
    DIAGNOSTIC_SUMMARY,
    CLINICAL_CORRELATION,
    RECOMMENDATION,
    CRITICAL_ALERT,
    METHODOLOGY_NOTE
  };

  ClinicalInterpretationVersion();
  ClinicalInterpretationVersion(const std::string &interpretationId, int versionNumber,
                                Status status, const std::string &authorUsername,
                                const std::string &authorName);

  ~ClinicalInterpretationVersion() = default;

  // Getters
  int getId() const { return id_; }
  const std::string &getInterpretationId() const { return interpretationId_; }
  int getVersionNumber() const { return versionNumber_; }
  Status getStatus() const { return status_; }
  Category getCategory() const { return category_; }
  const std::string &getSummaryTextEn() const { return summaryTextEn_; }
  const std::string &getSummaryTextAr() const { return summaryTextAr_; }
  const std::string &getRecommendationsEn() const { return recommendationsEn_; }
  const std::string &getRecommendationsAr() const { return recommendationsAr_; }
  const std::string &getAuthorUsername() const { return authorUsername_; }
  const std::string &getAuthorName() const { return authorName_; }
  const std::string &getSignedByUsername() const { return signedByUsername_; }
  const std::string &getSignedByName() const { return signedByName_; }
  const std::string &getSignedByTitle() const { return signedByTitle_; }
  std::time_t getSignedAt() const { return signedAt_; }
  const std::string &getAmendmentReason() const { return amendmentReason_; }
  const std::string &getSourceTemplateCode() const { return sourceTemplateCode_; }
  int getSourceTemplateVersion() const { return sourceTemplateVersion_; }
  std::time_t getCreatedAt() const { return createdAt_; }

  // Setters
  void setId(int id) { id_ = id; }
  void setInterpretationId(const std::string &id) { interpretationId_ = id; }
  void setVersionNumber(int v) { versionNumber_ = v; }
  void setStatus(Status s) { status_ = s; }
  void setCategory(Category c) { category_ = c; }
  void setSummaryTextEn(const std::string &text) { summaryTextEn_ = text; }
  void setSummaryTextAr(const std::string &text) { summaryTextAr_ = text; }
  void setRecommendationsEn(const std::string &recs) { recommendationsEn_ = recs; }
  void setRecommendationsAr(const std::string &recs) { recommendationsAr_ = recs; }
  void setAuthorUsername(const std::string &user) { authorUsername_ = user; }
  void setAuthorName(const std::string &name) { authorName_ = name; }
  void setSignedByUsername(const std::string &user) { signedByUsername_ = user; }
  void setSignedByName(const std::string &name) { signedByName_ = name; }
  void setSignedByTitle(const std::string &title) { signedByTitle_ = title; }
  void setSignedAt(std::time_t t) { signedAt_ = t; }
  void setAmendmentReason(const std::string &reason) { amendmentReason_ = reason; }
  void setSourceTemplateCode(const std::string &code) { sourceTemplateCode_ = code; }
  void setSourceTemplateVersion(int v) { sourceTemplateVersion_ = v; }
  void setCreatedAt(std::time_t t) { createdAt_ = t; }

  // Helpers
  std::string getStatusString() const;
  static std::string statusToString(Status status);
  static Status stringToStatus(const std::string &str);

  std::string getCategoryString() const;
  static std::string categoryToString(Category category);
  static Category stringToCategory(const std::string &str);

private:
  int id_{0};
  std::string interpretationId_;
  int versionNumber_{1};
  Status status_{Status::DRAFT};
  Category category_{Category::DIAGNOSTIC_SUMMARY};
  std::string summaryTextEn_;
  std::string summaryTextAr_;
  std::string recommendationsEn_;
  std::string recommendationsAr_;
  std::string authorUsername_;
  std::string authorName_;
  std::string signedByUsername_;
  std::string signedByName_;
  std::string signedByTitle_;
  std::time_t signedAt_{0};
  std::string amendmentReason_;
  std::string sourceTemplateCode_;
  int sourceTemplateVersion_{0};
  std::time_t createdAt_{0};
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_CLINICAL_INTERPRETATION_VERSION_H
