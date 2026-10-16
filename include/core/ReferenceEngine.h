#ifndef OPENSYLAB_REFERENCE_ENGINE_H
#define OPENSYLAB_REFERENCE_ENGINE_H

#include "core/ReferenceInterval.h"
#include "db/IDatabase.h"
#include "core/Patient.h"
#include "core/Sample.h"
#include "core/Order.h"
#include "core/TestResult.h"
#include <memory>
#include <vector>
#include <stdexcept>
#include <optional>

namespace opensylab {
namespace core {

class ReferenceConfigurationConflictException : public std::runtime_error {
public:
    ReferenceConfigurationConflictException(const std::string& message)
        : std::runtime_error(message) {}
};

struct ReferenceContext {
    int testId = 0;
    std::optional<int> laboratoryId;
    std::optional<int> specimenTypeId;
    std::optional<int> methodId;
    std::optional<int> analyzerId;
    std::optional<int> unitId;
    
    std::string sex = "ANY";
    std::optional<int> ageDays;
    std::string pregnancyStatus = "NOT_APPLICABLE";
};

class ReferenceEngine {
public:
    explicit ReferenceEngine(db::IDatabase& db);
    ~ReferenceEngine() = default;

    /**
     * Resolves the most specific ACTIVE and APPROVED reference interval.
     * Throws ReferenceConfigurationConflictException if multiple equally specific intervals match.
     * Returns nullopt if no matching interval is found.
     */
    std::optional<ReferenceInterval> resolveReferenceInterval(const ReferenceContext& ctx);
    
    // For unit testing the conflict resolution logic
    std::optional<ReferenceInterval> resolveFromCandidates(const std::vector<ReferenceInterval>& candidates, const ReferenceContext& ctx);

    std::optional<ReferenceInterval> resolveCriticalLimit(const ReferenceContext& ctx);
    std::optional<ReferenceInterval> resolveDecisionLimit(const ReferenceContext& ctx);
    std::optional<ReferenceInterval> resolveTherapeuticRange(const ReferenceContext& ctx);

    /**
     * Evaluates a numeric result against the resolved interval, checking unit compatibility.
     * Returns NOT_EVALUATED if units are incompatible or interval is missing.
     */
    TestResult::Flag evaluateNumericResult(const std::string& value, int unitId, const ReferenceInterval& interval);

private:
    db::IDatabase& db_;
    
    std::vector<ReferenceInterval> getMatchingIntervals(const ReferenceContext& ctx, const std::string& refType);
    int calculateSpecificityScore(const ReferenceInterval& interval, const ReferenceContext& ctx);
};

} // namespace core
} // namespace opensylab

#endif // OPENSYLAB_REFERENCE_ENGINE_H
