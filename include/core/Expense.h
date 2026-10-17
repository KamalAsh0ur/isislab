#ifndef ISISLAB_EXPENSE_H
#define ISISLAB_EXPENSE_H

#include <ctime>
#include <string>

namespace opensylab {
namespace core {

/**
 * @brief Clinical Laboratory Expense Entity (Accounting Standards)
 *
 * Tracks operating expenses across standard clinical chart of accounts:
 * REAGENTS, CONSUMABLES, SALARIES, UTILITIES, MAINTENANCE, RENT, OTHER.
 */
class Expense {
public:
  Expense();
  Expense(const std::string &expenseNumber, const std::string &category,
          double amount, const std::string &payee,
          const std::string &recordedBy);
  ~Expense() = default;

  // Getters
  int getId() const { return id_; }
  const std::string &getExpenseNumber() const { return expenseNumber_; }
  const std::string &getCategory() const { return category_; }
  double getAmount() const { return amount_; }
  const std::string &getPaymentMethod() const { return paymentMethod_; }
  const std::string &getPayee() const { return payee_; }
  const std::string &getDescription() const { return description_; }
  const std::string &getReceiptRef() const { return receiptRef_; }
  const std::string &getRecordedBy() const { return recordedBy_; }
  std::time_t getRecordedAt() const { return recordedAt_; }
  const std::string &getStatus() const { return status_; }

  // Setters
  void setId(int id) { id_ = id; }
  void setExpenseNumber(const std::string &num) { expenseNumber_ = num; }
  void setCategory(const std::string &cat) { category_ = cat; }
  void setAmount(double amt) { amount_ = amt; }
  void setPaymentMethod(const std::string &m) { paymentMethod_ = m; }
  void setPayee(const std::string &p) { payee_ = p; }
  void setDescription(const std::string &d) { description_ = d; }
  void setReceiptRef(const std::string &r) { receiptRef_ = r; }
  void setRecordedBy(const std::string &by) { recordedBy_ = by; }
  void setRecordedAt(std::time_t t) { recordedAt_ = t; }
  void setStatus(const std::string &s) { status_ = s; }

private:
  int id_{0};
  std::string expenseNumber_;
  std::string category_{"OTHER"};
  double amount_{0.0};
  std::string paymentMethod_{"CASH"};
  std::string payee_;
  std::string description_;
  std::string receiptRef_;
  std::string recordedBy_;
  std::time_t recordedAt_{0};
  std::string status_{"PAID"};
};

} // namespace core
} // namespace opensylab

#endif // ISISLAB_EXPENSE_H
