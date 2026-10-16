#include "core/ReferenceEngine.h"
#include <algorithm>
#include <set>
#include <iostream>

namespace opensylab {
namespace core {

ReferenceEngine::ReferenceEngine(db::IDatabase& db) : db_(db) {}

std::vector<ReferenceInterval> ReferenceEngine::getMatchingIntervals(const ReferenceContext& ctx, const std::string& refType) {
    // In a real implementation, we would query the database using db_.
    // For now, we simulate finding candidates based on testId, sex, pregnancy status, and age conditions.
    // The query MUST enforce that the status is ACTIVE and APPROVED for clinical resolution.
    // But since IDatabase lacks full ReferenceInterval query yet, this requires DB extensions.
    
    // Stub implementation returning empty.
    // The actual database query should return all ACTIVE & APPROVED ReferenceIntervals matching:
    // test_id, and compatible sex, pregnancy, and age.
    return {};
}

int ReferenceEngine::calculateSpecificityScore(const ReferenceInterval& interval, const ReferenceContext& ctx) {
    int score = 0;
    
    // 1. Exact Laboratory
    if (interval.getLaboratoryId().has_value()) {
        if (ctx.laboratoryId.has_value() && interval.getLaboratoryId().value() == ctx.laboratoryId.value()) {
            score += 1000;
        } else {
            return -1; // Wrong laboratory, discard
        }
    } else {
        // Master/Global interval
        score += 100;
    }

    // 2. Exact Specimen
    if (interval.getSpecimenTypeId().has_value()) {
        if (ctx.specimenTypeId.has_value() && interval.getSpecimenTypeId().value() == ctx.specimenTypeId.value()) {
            score += 100;
        } else {
            return -1; // Wrong specimen, discard
        }
    }

    // 3. Exact Method
    if (interval.getMethodId().has_value()) {
        if (ctx.methodId.has_value() && interval.getMethodId().value() == ctx.methodId.value()) {
            score += 50;
        } else {
            return -1; 
        }
    }

    // 4. Exact Analyzer
    if (interval.getAnalyzerId().has_value()) {
        if (ctx.analyzerId.has_value() && interval.getAnalyzerId().value() == ctx.analyzerId.value()) {
            score += 25;
        } else {
            return -1;
        }
    }

    // 5. Population Specificity (Age/Sex/Pregnancy)
    if (interval.getSex() != "ANY") {
        if (interval.getSex() == ctx.sex) {
            score += 10;
        } else {
            return -1;
        }
    }

    if (interval.getPregnancyStatus() != "NOT_APPLICABLE" && interval.getPregnancyStatus() != "UNKNOWN") {
        if (interval.getPregnancyStatus() == ctx.pregnancyStatus) {
            score += 10;
        } else {
            return -1;
        }
    }

    // Age bounds
    if (interval.getMinAgeDays().has_value() || interval.getMaxAgeDays().has_value()) {
        if (ctx.ageDays.has_value()) {
            int age = ctx.ageDays.value();
            int minAge = interval.getMinAgeDays().value_or(-1);
            int maxAge = interval.getMaxAgeDays().value_or(999999);
            if (age >= minAge && age <= maxAge) {
                score += 5;
            } else {
                return -1;
            }
        } else {
            // Patient has no age but interval requires age
            return -1;
        }
    }

    return score;
}

std::optional<ReferenceInterval> ReferenceEngine::resolveFromCandidates(const std::vector<ReferenceInterval>& candidates, const ReferenceContext& ctx) {
    if (candidates.empty()) {
        return std::nullopt;
    }

    int highestScore = -2;
    std::vector<ReferenceInterval> bestMatches;

    for (const auto& interval : candidates) {
        int score = calculateSpecificityScore(interval, ctx);
        if (score > highestScore) {
            highestScore = score;
            bestMatches.clear();
            bestMatches.push_back(interval);
        } else if (score == highestScore && score >= 0) {
            bestMatches.push_back(interval);
        }
    }

    if (bestMatches.empty() || highestScore < 0) {
        return std::nullopt;
    }

    if (bestMatches.size() > 1) {
        throw ReferenceConfigurationConflictException("Multiple equally specific ACTIVE intervals found for context.");
    }

    return bestMatches.front();
}

std::optional<ReferenceInterval> ReferenceEngine::resolveReferenceInterval(const ReferenceContext& ctx) {
    auto candidates = getMatchingIntervals(ctx, "NUMERIC_INTERVAL");
    if (candidates.empty()) {
        // Also check TEXTUAL and QUALITATIVE_EXPECTED
        candidates = getMatchingIntervals(ctx, "TEXTUAL");
        if (candidates.empty()) {
            candidates = getMatchingIntervals(ctx, "QUALITATIVE_EXPECTED");
        }
    }

    return resolveFromCandidates(candidates, ctx);
}

std::optional<ReferenceInterval> ReferenceEngine::resolveCriticalLimit(const ReferenceContext& ctx) {
    // Same logic but reference type is CRITICAL_LIMIT
    return std::nullopt;
}

std::optional<ReferenceInterval> ReferenceEngine::resolveDecisionLimit(const ReferenceContext& ctx) {
    return std::nullopt;
}

std::optional<ReferenceInterval> ReferenceEngine::resolveTherapeuticRange(const ReferenceContext& ctx) {
    return std::nullopt;
}

TestResult::Flag ReferenceEngine::evaluateNumericResult(const std::string& value, int unitId, const ReferenceInterval& interval) {
    if (interval.getReferenceType() != "NUMERIC_INTERVAL") {
        return TestResult::Flag::UNDEFINED;
    }

    if (!interval.getUnitId().has_value()) {
        return TestResult::Flag::UNDEFINED;
    }

    if (interval.getUnitId().value() != unitId) {
        // Here we would lookup unit_conversions in the DB.
        // For strictness without conversions implemented, return UNDEFINED.
        return TestResult::Flag::UNDEFINED;
    }

    if (!interval.getRefMin().has_value() || !interval.getRefMax().has_value()) {
        return TestResult::Flag::UNDEFINED;
    }

    try {
        double numVal = std::stod(value);
        if (numVal < interval.getRefMin().value()) {
            return TestResult::Flag::LOW;
        } else if (numVal > interval.getRefMax().value()) {
            return TestResult::Flag::HIGH;
        } else {
            return TestResult::Flag::NORMAL;
        }
    } catch (const std::exception&) {
        return TestResult::Flag::UNDEFINED;
    }
}

} // namespace core
} // namespace opensylab
