#include "core/Payment.h"
#include <algorithm>
#include <cctype>

namespace opensylab {
namespace core {

Payment::Payment()
    : id_(0), invoiceId_(0), amount_(0.0), method_(Method::CASH),
      createdAt_(std::time(nullptr)) {}

Payment::Payment(int invoiceId, double amount, Method method)
    : id_(0), invoiceId_(invoiceId), amount_(amount), method_(method),
      createdAt_(std::time(nullptr)) {}

std::string Payment::methodToString(Method method) {
  switch (method) {
  case Method::CASH: return "CASH";
  case Method::CREDIT_CARD: return "CREDIT_CARD";
  case Method::BANK_TRANSFER: return "BANK_TRANSFER";
  case Method::INSURANCE: return "INSURANCE";
  case Method::OTHER: return "OTHER";
  default: return "CASH";
  }
}

Payment::Method Payment::stringToMethod(const std::string &methodStr) {
  std::string s = methodStr;
  std::transform(s.begin(), s.end(), s.begin(), ::toupper);
  if (s == "CREDIT_CARD") return Method::CREDIT_CARD;
  if (s == "BANK_TRANSFER") return Method::BANK_TRANSFER;
  if (s == "INSURANCE") return Method::INSURANCE;
  if (s == "OTHER") return Method::OTHER;
  return Method::CASH;
}

std::string Payment::getMethodString() const {
  return methodToString(method_);
}

} // namespace core
} // namespace opensylab
