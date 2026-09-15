#ifndef OPENSYLAB_CALCULATED_RESULT_ENGINE_H
#define OPENSYLAB_CALCULATED_RESULT_ENGINE_H

#include "core/TestResult.h"
#include "core/TestDefinition.h"
#include <vector>
#include <string>
#include <memory>

namespace opensylab {
namespace core {

class CalculatedResultEngine {
public:
  static void evaluateCalculations(std::vector<std::unique_ptr<TestResult>>& currentResults, 
                                   const std::vector<TestDefinition>& testDefs);

private:
  static double evaluateFormula(const std::string& formula, const std::vector<std::unique_ptr<TestResult>>& results, const std::vector<TestDefinition>& testDefs);
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_CALCULATED_RESULT_ENGINE_H
