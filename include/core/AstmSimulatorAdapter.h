#pragma once

#include "core/AnalyzerAdapter.h"
#include <iostream>

namespace opensylab {
namespace core {

class AstmSimulatorAdapter : public AnalyzerAdapter {
public:
  AstmSimulatorAdapter() = default;
  ~AstmSimulatorAdapter() override = default;

  bool connect(const std::string &address, int port) override {
    std::cout << "[AstmSimulator] Connected to simulated analyzer at " << address << ":" << port << std::endl;
    connected_ = true;
    return true;
  }

  void disconnect() override {
    std::cout << "[AstmSimulator] Disconnected" << std::endl;
    connected_ = false;
  }

  bool isConnected() const override {
    return connected_;
  }

  bool transmitOrder(const Order &order) override {
    if (!connected_) return false;
    std::cout << "[AstmSimulator] Transmitting order " << order.getOrderId() << " (ASTM LIS2-A2)" << std::endl;
    return true;
  }

  void onResultReceived(ResultCallback callback) override {
    callback_ = callback;
  }

  // Simulator specific method to trigger a mock result from the UI/API
  void simulateIncomingResult(const std::string &sampleId, const std::string &testCode, const std::string &value, const std::string &flags = "") {
    if (callback_ && connected_) {
      std::cout << "[AstmSimulator] Receiving mock result for sample " << sampleId << std::endl;
      callback_("SIMULATOR-01", sampleId, testCode, value, flags);
    }
  }

  std::string getAdapterName() const override {
    return "AstmSimulatorAdapter_v1";
  }

private:
  bool connected_{false};
  ResultCallback callback_;
};

} // namespace core
} // namespace opensylab
