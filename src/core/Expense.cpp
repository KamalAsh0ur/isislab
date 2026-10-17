#include "core/Expense.h"

namespace opensylab {
namespace core {

Expense::Expense()
    : id_(0), expenseNumber_(""), category_("OTHER"), amount_(0.0),
      paymentMethod_("CASH"), payee_(""), description_(""), receiptRef_(""),
      recordedBy_(""), recordedAt_(std::time(nullptr)), status_("PAID") {}

Expense::Expense(const std::string &expenseNumber, const std::string &category,
                 double amount, const std::string &payee,
                 const std::string &recordedBy)
    : id_(0), expenseNumber_(expenseNumber), category_(category),
      amount_(amount), paymentMethod_("CASH"), payee_(payee), description_(""),
      receiptRef_(""), recordedBy_(recordedBy),
      recordedAt_(std::time(nullptr)), status_("PAID") {}

} // namespace core
} // namespace opensylab
