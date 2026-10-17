#include "test_macros.h"
#include "core/QualityControl.h"
#include "core/AnalyzerDevice.h"
#include "db/Database.h"
#include <iostream>
#include <vector>
#include <filesystem>
#include <cmath>

using namespace opensylab;

static bool test_WestgardInControl() {
  std::vector<double> priors = {0.2, -0.5, 0.1};
  auto res = core::WestgardEngine::evaluate(101.0, 100.0, 5.0, priors);
  ASSERT_TRUE(res.status == "PASS");
  ASSERT_TRUE(res.violatedRules.empty());
  ASSERT_TRUE(std::abs(res.zScore - 0.2) < 0.001);
  return true;
}

static bool test_Westgard12sWarning() {
  std::vector<double> priors = {0.1, -0.2};
  auto res = core::WestgardEngine::evaluate(111.0, 100.0, 5.0, priors); // Z = +2.2
  ASSERT_TRUE(res.status == "WARNING");
  ASSERT_EQ(res.violatedRules.size(), 1u);
  ASSERT_TRUE(res.violatedRules[0] == "1_2s");
  return true;
}

static bool test_Westgard13sRejection() {
  std::vector<double> priors = {0.1, 0.3};
  auto res = core::WestgardEngine::evaluate(116.5, 100.0, 5.0, priors); // Z = +3.3
  ASSERT_TRUE(res.status == "REJECTED");
  bool found13s = false;
  for (const auto &v : res.violatedRules) {
    if (v == "1_3s") found13s = true;
  }
  ASSERT_TRUE(found13s);
  return true;
}

static bool test_Westgard22sRejection() {
  std::vector<double> priors = {0.1, 2.3};
  auto res = core::WestgardEngine::evaluate(111.5, 100.0, 5.0, priors); // Z = +2.3, prev Z = +2.3
  ASSERT_TRUE(res.status == "REJECTED");
  bool found22s = false;
  for (const auto &v : res.violatedRules) {
    if (v == "2_2s") found22s = true;
  }
  ASSERT_TRUE(found22s);
  return true;
}

static bool test_WestgardR4sRejection() {
  std::vector<double> priors = {0.1, -2.1};
  auto res = core::WestgardEngine::evaluate(111.0, 100.0, 5.0, priors); // Z = +2.2, prev Z = -2.1 => diff = 4.3 >= 4.0
  ASSERT_TRUE(res.status == "REJECTED");
  bool foundR4s = false;
  for (const auto &v : res.violatedRules) {
    if (v == "R_4s") foundR4s = true;
  }
  ASSERT_TRUE(foundR4s);
  return true;
}

static bool test_Westgard41sRejection() {
  std::vector<double> priors = {1.2, 1.4, 1.1}; // 3 prior > 1.0
  auto res = core::WestgardEngine::evaluate(106.5, 100.0, 5.0, priors); // Z = +1.3 > 1.0
  ASSERT_TRUE(res.status == "REJECTED");
  bool found41s = false;
  for (const auto &v : res.violatedRules) {
    if (v == "4_1s") found41s = true;
  }
  ASSERT_TRUE(found41s);
  return true;
}

static bool test_Westgard10xRejection() {
  std::vector<double> priors = {0.2, 0.4, 0.1, 0.5, 0.3, 0.8, 0.2, 0.6, 0.4}; // 9 prior positive
  auto res = core::WestgardEngine::evaluate(101.5, 100.0, 5.0, priors); // Z = +0.3 > 0.0 (10th consecutive positive)
  ASSERT_TRUE(res.status == "REJECTED");
  bool found10x = false;
  for (const auto &v : res.violatedRules) {
    if (v == "10_x") found10x = true;
  }
  ASSERT_TRUE(found10x);
  return true;
}

static bool test_Astm1394Parser() {
  std::string raw =
      "H|\\^&|||ISISLAB|||||||P|1\r\n"
      "P|1||||Doe^Jane|||F\r\n"
      "O|1|SMP-BAR-9901||^^^CBC\r\n"
      "R|1|^^^WBC|6.8|10^3/uL||N||F\r\n"
      "R|2|^^^HGB|13.8|g/dL||N||F\r\n"
      "L|1|N\r\n";

  auto records = core::AstmParser::parseAstmPayload(raw, "Mindray BC-5000", 1700000000);
  ASSERT_EQ(records.size(), 2u);
  ASSERT_EQ(records[0].sampleBarcode, "SMP-BAR-9901");
  ASSERT_EQ(records[0].testCode, "WBC");
  ASSERT_EQ(records[0].resultValue, "6.8");
  ASSERT_EQ(records[0].unit, "10^3/uL");
  ASSERT_EQ(records[0].analyzerName, "Mindray BC-5000");

  ASSERT_EQ(records[1].sampleBarcode, "SMP-BAR-9901");
  ASSERT_EQ(records[1].testCode, "HGB");
  ASSERT_EQ(records[1].resultValue, "13.8");
  ASSERT_EQ(records[1].unit, "g/dL");
  return true;
}

static bool test_DatabaseQualityControlIntegration() {
  const std::string dbFile = "test_qc_analyzer_temp.db";
  if (std::filesystem::exists(dbFile)) {
    std::filesystem::remove(dbFile);
  }

  db::Database db(dbFile);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());

  // Check pre-seeded QC lots from Migration 32
  auto lots = db.getQcLots("GLU");
  ASSERT_FALSE(lots.empty());
  ASSERT_EQ(lots[0].testCode, "GLU");
  ASSERT_EQ(lots[0].targetMean, 95.0);

  // Check pre-seeded runs
  auto runs = db.getQcRuns(lots[0].id, 50);
  ASSERT_FALSE(runs.empty());

  // Record a new run on Lot 1
  core::QcRun newRun;
  newRun.lotId = lots[0].id;
  newRun.value = 95.2;
  newRun.operatorUser = "technician1";
  int newRunId = 0;
  ASSERT_TRUE(db.recordQcRun(newRun, newRunId, "technician1"));
  ASSERT_TRUE(newRunId > 0);

  // Record CAPA on a run
  ASSERT_TRUE(db.recordQcCorrectiveAction(newRunId, "Reagent level verified ok", "admin"));

  // Check Analyzer devices pre-seeded from Migration 33
  auto devices = db.getAnalyzerDevices();
  ASSERT_FALSE(devices.empty());
  ASSERT_EQ(devices[0].protocol, "ASTM");

  // Stage an analyzer result
  core::AnalyzerResultRecord rec;
  rec.analyzerName = "Mindray BC-5000";
  rec.sampleBarcode = "SMP-QC-001";
  rec.testCode = "WBC";
  rec.resultValue = "7.2";
  rec.unit = "10^3/uL";
  rec.flag = "N";
  rec.rawPacket = "RAW_ASTM_PACKET";
  rec.receivedAt = 1700000000;
  int stageId = 0;
  ASSERT_TRUE(db.stageAnalyzerResult(rec, stageId));
  ASSERT_TRUE(stageId > 0);

  auto pending = db.getPendingAnalyzerResults("SMP-QC-001");
  ASSERT_FALSE(pending.empty());
  ASSERT_EQ(pending[0].resultValue, "7.2");

  // Match staged result
  ASSERT_TRUE(db.matchAnalyzerResult(stageId, 1001, "technician1"));

  // Verify it is no longer pending
  auto pendingAfter = db.getPendingAnalyzerResults("SMP-QC-001");
  ASSERT_TRUE(pendingAfter.empty());

  db.close();
  if (std::filesystem::exists(dbFile)) {
    std::filesystem::remove(dbFile);
  }
  return true;
}

void registerQualityControlAndAnalyzerTests() {
  registerTest("QualityControl::WestgardInControl", test_WestgardInControl);
  registerTest("QualityControl::Westgard12sWarning", test_Westgard12sWarning);
  registerTest("QualityControl::Westgard13sRejection", test_Westgard13sRejection);
  registerTest("QualityControl::Westgard22sRejection", test_Westgard22sRejection);
  registerTest("QualityControl::WestgardR4sRejection", test_WestgardR4sRejection);
  registerTest("QualityControl::Westgard41sRejection", test_Westgard41sRejection);
  registerTest("QualityControl::Westgard10xRejection", test_Westgard10xRejection);
  registerTest("Analyzer::Astm1394Parser", test_Astm1394Parser);
  registerTest("Database::QualityControlAndAnalyzerIntegration", test_DatabaseQualityControlIntegration);
}
