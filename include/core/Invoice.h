#ifndef OPENSYLAB_INVOICE_H
#define OPENSYLAB_INVOICE_H

#include <ctime>
#include <string>

namespace opensylab {
namespace core {

class Invoice {
public:
  enum class Status {
    DRAFT,
    UNPAID,
    PARTIALLY_PAID,
    PAID,
    CANCELLED
  };

  enum class DiscountType {
    NONE,
    PERCENTAGE,
    FIXED
  };

  Invoice();
  Invoice(const std::string &invoiceNumber, int visitId);
  ~Invoice() = default;

  int getId() const { return id_; }
  const std::string &getInvoiceNumber() const { return invoiceNumber_; }
  int getVisitId() const { return visitId_; }
  double getSubtotal() const { return subtotal_; }
  DiscountType getDiscountType() const { return discountType_; }
  double getDiscountValue() const { return discountValue_; }
  double getNetTotal() const { return netTotal_; }
  double getPaid() const { return paid_; }
  double getBalance() const { return balance_; }
  Status getStatus() const { return status_; }
  std::time_t getCreatedAt() const { return createdAt_; }

  const std::string &getPatientId() const { return patientId_; }
  const std::string &getPatientName() const { return patientName_; }
  const std::string &getNotes() const { return notes_; }

  void setId(int id) { id_ = id; }
  void setInvoiceNumber(const std::string &no) { invoiceNumber_ = no; }
  void setVisitId(int id) { visitId_ = id; }
  void setPatientId(const std::string &id) { patientId_ = id; }
  void setPatientName(const std::string &name) { patientName_ = name; }
  void setNotes(const std::string &notes) { notes_ = notes; }
  void setSubtotal(double v) { subtotal_ = v; calculateTotals(); }
  void setDiscountType(DiscountType t) { discountType_ = t; calculateTotals(); }
  void setDiscountValue(double v) { discountValue_ = v; calculateTotals(); }
  void setPaid(double v) { paid_ = v; calculateTotals(); }
  void setStatus(Status s) { status_ = s; }
  void setCreatedAt(std::time_t t) { createdAt_ = t; }

  std::string getStatusString() const;
  static std::string statusToString(Status status);
  static Status stringToStatus(const std::string &statusStr);

  std::string getDiscountTypeString() const;
  static std::string discountTypeToString(DiscountType type);
  static DiscountType stringToDiscountType(const std::string &typeStr);

  void calculateTotals();
  void addPayment(const class Payment &payment);

private:

  int id_;
  std::string invoiceNumber_;
  int visitId_;
  std::string patientId_;
  std::string patientName_;
  std::string notes_;
  double subtotal_;
  DiscountType discountType_;
  double discountValue_;
  double netTotal_;
  double paid_;
  double balance_;
  Status status_;
  std::time_t createdAt_;
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_INVOICE_H
