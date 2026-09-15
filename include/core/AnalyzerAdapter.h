#pragma once

#include <string>
#include <functional>
#include <vector>
#include "core/Order.h"

namespace opensylab {
namespace core {

/**
 * Interface representing a hardware Analyzer connection.
 * Can be implemented for ASTM, HL7 over TCP/IP or Serial ports.
 */
class AnalyzerAdapter {
public:
  virtual ~AnalyzerAdapter() = default;

  // Connection management
  virtual bool connect(const std::string &address, int port) = 0;
  virtual void disconnect() = 0;
  virtual bool isConnected() const = 0;

  // Bi-directional communication
  virtual bool transmitOrder(const Order &order) = 0;

  // Callback signature for when a result is received from the machine
  // string analyzerId, string sampleId, string testCode, string resultValue, string flags
  using ResultCallback = std::function<void(const std::string&, const std::string&, const std::string&, const std::string&, const std::string&)>;
  
  virtual void onResultReceived(ResultCallback callback) = 0;
  
  // Adapter info
  virtual std::string getAdapterName() const = 0;
};

} // namespace core
} // namespace opensylab
