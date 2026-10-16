#include "core/Invoice.h"
#include "core/Payment.h"
#include <algorithm>
#include <cctype>

namespace opensylab {
namespace core {

Invoice::Invoice()
    : id_(0), visitId_(0), subtotal_(0.0), discountType_(DiscountType::NONE),
      discountValue_(0.0), netTotal_(0.0), paid_(0.0), balance_(0.0),
      status_(Status::DRAFT), createdAt_(std::time(nullptr)) {}

Invoice::Invoice(const std::string &invoiceNumber, int visitId)
    : id_(0), invoiceNumber_(invoiceNumber), visitId_(visitId),
      subtotal_(0.0), discountType_(DiscountType::NONE), discountValue_(0.0),
      netTotal_(0.0), paid_(0.0), balance_(0.0), status_(Status::DRAFT),
      createdAt_(std::time(nullptr)) {}

void Invoice::calculateTotals() {
  if (discountType_ == DiscountType::PERCENTAGE) {
    netTotal_ = subtotal_ * (1.0 - (discountValue_ / 100.0));
  } else if (discountType_ == DiscountType::FIXED) {
    netTotal_ = subtotal_ - discountValue_;
  } else {
    netTotal_ = subtotal_;
  }
  
  if (netTotal_ < 0) netTotal_ = 0.0;
  
  balance_ = netTotal_ - paid_;
  
  if (status_ != Status::CANCELLED) {
    if (paid_ >= netTotal_ && netTotal_ > 0) {
      status_ = Status::PAID;
    } else if (paid_ > 0) {
      status_ = Status::PARTIALLY_PAID;
    } else {
      status_ = Status::UNPAID;
    }
  }
}

void Invoice::addPayment(const Payment &payment) {
  paid_ += payment.getAmount();
  calculateTotals();
}

std::string Invoice::statusToString(Status status) {
  switch (status) {
  case Status::DRAFT: return "DRAFT";
  case Status::UNPAID: return "UNPAID";
  case Status::PARTIALLY_PAID: return "PARTIALLY_PAID";
  case Status::PAID: return "PAID";
  case Status::CANCELLED: return "CANCELLED";
  default: return "DRAFT";
  }
}

Invoice::Status Invoice::stringToStatus(const std::string &statusStr) {
  std::string s = statusStr;
  std::transform(s.begin(), s.end(), s.begin(), ::toupper);
  if (s == "UNPAID") return Status::UNPAID;
  if (s == "PARTIALLY_PAID") return Status::PARTIALLY_PAID;
  if (s == "PAID") return Status::PAID;
  if (s == "CANCELLED") return Status::CANCELLED;
  return Status::DRAFT;
}

std::string Invoice::getStatusString() const {
  return statusToString(status_);
}

std::string Invoice::discountTypeToString(DiscountType type) {
  switch (type) {
  case DiscountType::PERCENTAGE: return "PERCENTAGE";
  case DiscountType::FIXED: return "FIXED";
  case DiscountType::NONE: default: return "NONE";
  }
}

Invoice::DiscountType Invoice::stringToDiscountType(const std::string &typeStr) {
  std::string s = typeStr;
  std::transform(s.begin(), s.end(), s.begin(), ::toupper);
  if (s == "PERCENTAGE") return DiscountType::PERCENTAGE;
  if (s == "FIXED") return DiscountType::FIXED;
  return DiscountType::NONE;
}

std::string Invoice::getDiscountTypeString() const {
  return discountTypeToString(discountType_);
}

} // namespace core
} // namespace opensylab
