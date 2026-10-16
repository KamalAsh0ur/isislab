#ifndef OPENSYLAB_PAYMENT_H
#define OPENSYLAB_PAYMENT_H

#include <ctime>
#include <string>

namespace opensylab {
namespace core {

class Payment {
public:
  enum class Method {
    CASH,
    CREDIT_CARD,
    BANK_TRANSFER,
    INSURANCE,
    OTHER
  };

  Payment();
  Payment(int invoiceId, double amount, Method method);
  ~Payment() = default;

  int getId() const { return id_; }
  int getInvoiceId() const { return invoiceId_; }
  double getAmount() const { return amount_; }
  Method getMethod() const { return method_; }
  const std::string &getReference() const { return reference_; }
  const std::string &getCreatedBy() const { return createdBy_; }
  const std::string &getNotes() const { return notes_; }
  std::time_t getCreatedAt() const { return createdAt_; }

  void setId(int id) { id_ = id; }
  void setInvoiceId(int id) { invoiceId_ = id; }
  void setAmount(double v) { amount_ = v; }
  void setMethod(Method m) { method_ = m; }
  void setReference(const std::string &ref) { reference_ = ref; }
  void setCreatedBy(const std::string &user) { createdBy_ = user; }
  void setNotes(const std::string &notes) { notes_ = notes; }
  void setCreatedAt(std::time_t t) { createdAt_ = t; }

  std::string getMethodString() const;
  static std::string methodToString(Method method);
  static Method stringToMethod(const std::string &methodStr);

private:
  int id_;
  int invoiceId_;
  double amount_;
  Method method_;
  std::string reference_;
  std::string createdBy_;
  std::string notes_;
  std::time_t createdAt_;
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_PAYMENT_H
