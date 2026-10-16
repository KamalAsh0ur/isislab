#include "core/QcEngine.h"
#include <cmath>
#include <algorithm>

namespace opensylab {
namespace core {

std::optional<WestgardViolation> QcEngine::evaluateWestgardRules(
    const std::vector<QcResult>& results,
    double targetMean,
    double targetSd
) {
    if (results.empty() || targetSd <= 0) {
        return std::nullopt;
    }

    const double latestValue = results.back().value;
    const double latestZ = (latestValue - targetMean) / targetSd;
    const double absLatestZ = std::abs(latestZ);

    // Rule: 1-3s (Reject if 1 point exceeds 3 SD)
    if (absLatestZ > 3.0) {
        return WestgardViolation{"1-3s", "One point exceeds 3 SD", true};
    }

    if (results.size() < 2) {
        return std::nullopt;
    }

    // Evaluate rules requiring at least 2 points
    const double prevValue = results[results.size() - 2].value;
    const double prevZ = (prevValue - targetMean) / targetSd;

    // Rule: 2-2s (Reject if 2 consecutive points exceed 2 SD on the SAME side)
    if (std::abs(latestZ) > 2.0 && std::abs(prevZ) > 2.0) {
        if ((latestZ > 0 && prevZ > 0) || (latestZ < 0 && prevZ < 0)) {
            return WestgardViolation{"2-2s", "Two consecutive points exceed 2 SD on the same side", true};
        }
    }

    // Rule: R-4s (Reject if difference between 2 consecutive points exceeds 4 SD)
    if (std::abs(latestZ - prevZ) >= 4.0) {
        return WestgardViolation{"R-4s", "Difference between consecutive points exceeds 4 SD", true};
    }

    if (results.size() < 4) {
        return std::nullopt; // Below rules need 4 points
    }

    // Rule: 4-1s (Reject if 4 consecutive points exceed 1 SD on the SAME side)
    bool allPos1s = true;
    bool allNeg1s = true;
    for (size_t i = results.size() - 4; i < results.size(); ++i) {
        double z = (results[i].value - targetMean) / targetSd;
        if (z <= 1.0) allPos1s = false;
        if (z >= -1.0) allNeg1s = false;
    }
    if (allPos1s || allNeg1s) {
        return WestgardViolation{"4-1s", "Four consecutive points exceed 1 SD on the same side", true};
    }

    if (results.size() < 10) {
        // Warning rule: 1-2s (Warning if 1 point exceeds 2 SD)
        // We only trigger this if no other rules apply
        if (absLatestZ > 2.0) {
            return WestgardViolation{"1-2s", "Warning: One point exceeds 2 SD", false};
        }
        return std::nullopt; 
    }

    // Rule: 10x (Reject if 10 consecutive points are on the SAME side of the mean)
    bool allPos = true;
    bool allNeg = true;
    for (size_t i = results.size() - 10; i < results.size(); ++i) {
        double z = (results[i].value - targetMean) / targetSd;
        if (z <= 0) allPos = false;
        if (z >= 0) allNeg = false;
    }
    if (allPos || allNeg) {
        return WestgardViolation{"10x", "Ten consecutive points on the same side of the mean", true};
    }

    // Warning rule: 1-2s (Warning if 1 point exceeds 2 SD)
    if (absLatestZ > 2.0) {
        return WestgardViolation{"1-2s", "Warning: One point exceeds 2 SD", false};
    }

    return std::nullopt;
}

} // namespace core
} // namespace opensylab
