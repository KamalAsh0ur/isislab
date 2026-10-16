#pragma once

#include <vector>
#include <string>
#include <optional>

namespace opensylab {
namespace core {

struct QcResult {
    double value;
    long long run_date;
};

struct WestgardViolation {
    std::string rule_name; // e.g., "1-3s", "2-2s"
    std::string description;
    bool is_rejection;
};

class QcEngine {
public:
    // Evaluates Westgard rules for a new result against historical data.
    // results: chronological list of previous results + the new result at the end
    // targetMean: The expected mean for this control level
    // targetSd: The expected standard deviation for this control level
    static std::optional<WestgardViolation> evaluateWestgardRules(
        const std::vector<QcResult>& results,
        double targetMean,
        double targetSd
    );
};

} // namespace core
} // namespace opensylab
