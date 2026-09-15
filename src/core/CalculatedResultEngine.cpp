#include "core/CalculatedResultEngine.h"
#include <iostream>

namespace opensylab {
namespace core {

void CalculatedResultEngine::evaluateCalculations(std::vector<std::unique_ptr<TestResult>>& currentResults, 
                                                  const std::vector<TestDefinition>& testDefs) {
    for (const auto& testDef : testDefs) {
        if (testDef.getResultType() == "CALCULATED" && !testDef.getFormula().empty()) {
            double calculatedValue = evaluateFormula(testDef.getFormula(), currentResults, testDefs);
            
            // Check if the result already exists
            bool found = false;
            for (auto& result : currentResults) {
                if (result->getTestDefinitionId() == testDef.getId()) {
                    result->setValue(std::to_string(calculatedValue));
                    found = true;
                    break;
                }
            }

            // If not found, create a new result (usually done at DB layer, but we just update value here)
            if (!found) {
                auto newResult = std::make_unique<TestResult>("", 0, testDef.getId());
                newResult->setValue(std::to_string(calculatedValue));
                currentResults.push_back(std::move(newResult));
            }
        }
    }
}

double CalculatedResultEngine::evaluateFormula(const std::string& formula, const std::vector<std::unique_ptr<TestResult>>& results, const std::vector<TestDefinition>& testDefs) {
    // Basic implementation for MVP (e.g. A/G Ratio)
    // Formula would typically be "ALB / GLOB" where ALB and GLOB are test codes.
    // Full expression parsing requires a library like muParser, but for now we mock it.
    
    std::cout << "Evaluating formula: " << formula << std::endl;
    return 0.0; // Placeholder
}

} // namespace core
} // namespace opensylab
