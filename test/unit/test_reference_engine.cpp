#include "core/ReferenceEngine.h"
#include "core/ReferenceInterval.h"
#include "test_macros.h"
#include "db/Database.h"
#include <vector>
#include <iostream>

using namespace opensylab::core;
using namespace opensylab::db;

bool test_reference_engine_MostSpecific() {
    Database db(":memory:");
    ReferenceEngine engine(db);
    std::vector<ReferenceInterval> intervals;

    ReferenceInterval generic;
    generic.setId(1);
    generic.setTestId(100);
    intervals.push_back(generic);

    ReferenceInterval sexSpecific;
    sexSpecific.setId(2);
    sexSpecific.setTestId(100);
    sexSpecific.setSex("M");
    intervals.push_back(sexSpecific);

    ReferenceInterval highlySpecific;
    highlySpecific.setId(3);
    highlySpecific.setTestId(100);
    highlySpecific.setSex("M");
    highlySpecific.setAnalyzerId(10);
    intervals.push_back(highlySpecific);

    ReferenceContext ctx;
    ctx.sex = "M";
    ctx.ageDays = 30 * 365;
    ctx.pregnancyStatus = "NOT_APPLICABLE";

    auto resolved = engine.resolveFromCandidates(intervals, ctx);
    ASSERT_TRUE(resolved.has_value());
    ASSERT_EQ(resolved->getId(), 2);

    return true;
}

bool test_reference_engine_AnalyzerSpecific() {
    Database db(":memory:");
    ReferenceEngine engine(db);
    std::vector<ReferenceInterval> intervals;

    ReferenceInterval generic;
    generic.setId(1);
    generic.setTestId(100);
    intervals.push_back(generic);

    ReferenceInterval highlySpecific;
    highlySpecific.setId(3);
    highlySpecific.setTestId(100);
    highlySpecific.setSex("M");
    highlySpecific.setAnalyzerId(10);
    intervals.push_back(highlySpecific);

    ReferenceContext ctx;
    ctx.sex = "M";
    ctx.ageDays = 30 * 365;
    ctx.pregnancyStatus = "NOT_APPLICABLE";
    ctx.analyzerId = 10;

    auto resolved = engine.resolveFromCandidates(intervals, ctx);
    ASSERT_TRUE(resolved.has_value());
    ASSERT_EQ(resolved->getId(), 3);

    return true;
}

bool test_reference_engine_FallbackGeneric() {
    Database db(":memory:");
    ReferenceEngine engine(db);
    std::vector<ReferenceInterval> intervals;

    ReferenceInterval generic;
    generic.setId(1);
    generic.setTestId(100);
    intervals.push_back(generic);

    ReferenceInterval sexSpecific;
    sexSpecific.setId(2);
    sexSpecific.setTestId(100);
    sexSpecific.setSex("M");
    intervals.push_back(sexSpecific);

    ReferenceContext ctx;
    ctx.sex = "F";
    ctx.ageDays = 30 * 365;
    ctx.pregnancyStatus = "NOT_APPLICABLE";

    auto resolved = engine.resolveFromCandidates(intervals, ctx);
    ASSERT_TRUE(resolved.has_value());
    ASSERT_EQ(resolved->getId(), 1);

    return true;
}

bool test_reference_engine_AmbiguityThrows() {
    Database db(":memory:");
    ReferenceEngine engine(db);
    std::vector<ReferenceInterval> intervals;

    ReferenceInterval generic;
    generic.setId(1);
    generic.setTestId(100);
    intervals.push_back(generic);

    ReferenceInterval genericTie;
    genericTie.setId(4);
    genericTie.setTestId(100);
    intervals.push_back(genericTie);

    ReferenceContext ctx;
    ctx.sex = "F";
    ctx.ageDays = 30 * 365;
    ctx.pregnancyStatus = "NOT_APPLICABLE";

    try {
        engine.resolveFromCandidates(intervals, ctx);
        // Should not reach here
        ASSERT_TRUE(false); 
    } catch (const std::exception&) {
        return true;
    }
    return false;
}

void registerReferenceEngineTests() {
    registerTest("ReferenceEngine::MostSpecific", test_reference_engine_MostSpecific);
    registerTest("ReferenceEngine::AnalyzerSpecific", test_reference_engine_AnalyzerSpecific);
    registerTest("ReferenceEngine::FallbackGeneric", test_reference_engine_FallbackGeneric);
    registerTest("ReferenceEngine::AmbiguityThrows", test_reference_engine_AmbiguityThrows);
}
