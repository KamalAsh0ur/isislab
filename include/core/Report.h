#ifndef OPENSYLAB_REPORT_H
#define OPENSYLAB_REPORT_H

#include <string>
#include <ctime>

namespace opensylab {
namespace core {

class Report {
public:
  enum class ReportType {
    VISIT,
    INVOICE,
    DAILY_STATS,
    UNKNOWN
  };

  enum class Status {
    DRAFT,
    FINAL,
    UNKNOWN
  };

  Report() 
    : id_(0), type_(ReportType::UNKNOWN), entityId_(""), 
      templateId_(""), status_(Status::DRAFT), 
      generatedBy_(""), generatedDate_(0), fileUrl_("") {}

  Report(ReportType type, const std::string& entityId, const std::string& templateId,
         Status status, const std::string& generatedBy, std::time_t generatedDate,
         const std::string& fileUrl)
      : id_(0), type_(type), entityId_(entityId), templateId_(templateId),
        status_(status), generatedBy_(generatedBy), generatedDate_(generatedDate),
        fileUrl_(fileUrl) {}

  int getId() const { return id_; }
  ReportType getType() const { return type_; }
  const std::string& getEntityId() const { return entityId_; }
  const std::string& getTemplateId() const { return templateId_; }
  Status getStatus() const { return status_; }
  const std::string& getGeneratedBy() const { return generatedBy_; }
  std::time_t getGeneratedDate() const { return generatedDate_; }
  const std::string& getFileUrl() const { return fileUrl_; }

  void setId(int id) { id_ = id; }
  void setType(ReportType type) { type_ = type; }
  void setEntityId(const std::string& entityId) { entityId_ = entityId; }
  void setTemplateId(const std::string& templateId) { templateId_ = templateId; }
  void setStatus(Status status) { status_ = status; }
  void setGeneratedBy(const std::string& generatedBy) { generatedBy_ = generatedBy; }
  void setGeneratedDate(std::time_t generatedDate) { generatedDate_ = generatedDate; }
  void setFileUrl(const std::string& fileUrl) { fileUrl_ = fileUrl; }

  std::string getTypeString() const;
  static ReportType stringToType(const std::string& typeStr);

  std::string getStatusString() const;
  static Status stringToStatus(const std::string& statusStr);

private:
  int id_;
  ReportType type_;
  std::string entityId_; // ID of the related entity (e.g. visit_id, invoice_number)
  std::string templateId_; // e.g. "visit_report_v1"
  Status status_;
  std::string generatedBy_;
  std::time_t generatedDate_;
  std::string fileUrl_; // Optional URL or path if the PDF was saved to disk/S3
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_REPORT_H
