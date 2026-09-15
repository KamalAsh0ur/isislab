#ifndef OPENSYLAB_ORDER_ITEM_H
#define OPENSYLAB_ORDER_ITEM_H

#include <string>

namespace opensylab {
namespace core {

class OrderItem {
public:
  int id;
  int orderId;
  int testProfileId;
  int testDefinitionId;
  std::string status;

  OrderItem() : id(0), orderId(0), testProfileId(0), testDefinitionId(0), status("PENDING") {}
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_ORDER_ITEM_H
