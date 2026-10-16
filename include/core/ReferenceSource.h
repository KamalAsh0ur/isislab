#ifndef OPENSYLAB_REFERENCESOURCE_H
#define OPENSYLAB_REFERENCESOURCE_H

#include <string>
#include <optional>

namespace opensylab {
namespace core {

class ReferenceSource {
public:
  ReferenceSource() = default;

  int getId() const { return id_; }
  void setId(int id) { id_ = id; }

  const std::string& getSourceName() const { return sourceName_; }
  void setSourceName(const std::string& name) { sourceName_ = name; }

  const std::optional<std::string>& getOrganization() const { return organization_; }
  void setOrganization(const std::optional<std::string>& org) { organization_ = org; }

  const std::optional<std::string>& getDocumentTitle() const { return documentTitle_; }
  void setDocumentTitle(const std::optional<std::string>& title) { documentTitle_ = title; }

  const std::optional<std::string>& getDocumentVersion() const { return documentVersion_; }
  void setDocumentVersion(const std::optional<std::string>& version) { documentVersion_ = version; }

  const std::optional<std::string>& getPublicationDate() const { return publicationDate_; }
  void setPublicationDate(const std::optional<std::string>& date) { publicationDate_ = date; }

  const std::optional<std::string>& getAccessedDate() const { return accessedDate_; }
  void setAccessedDate(const std::optional<std::string>& date) { accessedDate_ = date; }

  const std::optional<std::string>& getUrl() const { return url_; }
  void setUrl(const std::optional<std::string>& url) { url_ = url; }

  const std::optional<std::string>& getSourceType() const { return sourceType_; }
  void setSourceType(const std::optional<std::string>& type) { sourceType_ = type; }

private:
  int id_ = 0;
  std::string sourceName_;
  std::optional<std::string> organization_;
  std::optional<std::string> documentTitle_;
  std::optional<std::string> documentVersion_;
  std::optional<std::string> publicationDate_;
  std::optional<std::string> accessedDate_;
  std::optional<std::string> url_;
  std::optional<std::string> sourceType_;
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_REFERENCESOURCE_H
