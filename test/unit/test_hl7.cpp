/**
 * @file test_hl7.cpp
 * @brief Unit-Tests für HL7 Parser und Mapping
 */

#include "db/Database.h"
#include "test_macros.h"
#include "utils/Hl7.h"
#include <cstdio>
#include <cstdlib>
#include <ctime>
#include <atomic>
#include <chrono>
#include <sstream>
#include <string>

using namespace opensylab::utils;

namespace {
std::string uniqueDbPath() {
  static std::atomic<int> counter{0};
  auto ts = std::chrono::high_resolution_clock::now().time_since_epoch().count();
  std::ostringstream ss;
  ss << "test_hl7_" << ts << "_" << counter++ << ".db";
  return ss.str();
}
} // namespace

bool test_hl7_ParseValidOruR01() {
  const std::string message =
      "MSH|^~\\&|LAB|HOSP|LIS|HOSP|202401011200||ORU^R01|MSG1|P|2.5.1\r"
      "PID|1||P123||Doe^John\r"
      "OBR|1|ORD123|SAMPLE123|GLU^Glucose\r"
      "OBX|1|NM|GLU||5.6|mg/dL|4-6\r";

  Hl7Parser parser;
  ASSERT_TRUE(parser.parse(message));
  ASSERT_TRUE(parser.validateOruR01());

  Hl7Parser::MappedData mapped;
  ASSERT_TRUE(parser.mapOruR01(mapped));

  ASSERT_EQ(mapped.sample.sampleId, "SAMPLE123");
  ASSERT_EQ(mapped.sample.patientId, "P123");
  ASSERT_EQ(mapped.order.orderId, "ORD123");
  ASSERT_EQ(mapped.results.size(), static_cast<size_t>(1));
  ASSERT_EQ(mapped.results[0].resultId, "ORD123-1");
  ASSERT_EQ(mapped.results[0].parameter, "GLU");
  ASSERT_EQ(mapped.results[0].value, "5.6");
  ASSERT_EQ(mapped.results[0].unit, "mg/dL");

  return true;
}

bool test_hl7_MissingSegmentReported() {
  const std::string message =
      "MSH|^~\\&|LAB|HOSP|LIS|HOSP|202401011200||ORU^R01|MSG2|P|2.5.1\r"
      "PID|1||P123||Doe^John\r"
      "OBR|1|ORD123|SAMPLE123|GLU^Glucose\r";

  Hl7Parser parser;
  ASSERT_TRUE(parser.parse(message));
  ASSERT_FALSE(parser.validateOruR01());
  ASSERT_FALSE(parser.getErrors().empty());

  bool foundObx = false;
  for (const auto &err : parser.getErrors()) {
    if (err.segment == "OBX") {
      foundObx = true;
      break;
    }
  }
  ASSERT_TRUE(foundObx);

  return true;
}

bool test_hl7_InvalidMessageType() {
  const std::string message =
      "MSH|^~\\&|LAB|HOSP|LIS|HOSP|202401011200||ADT^A01|MSG3|P|2.5.1\r"
      "PID|1||P123||Doe^John\r"
      "OBR|1|ORD123|SAMPLE123|GLU^Glucose\r"
      "OBX|1|NM|GLU||5.6|mg/dL|4-6\r";

  Hl7Parser parser;
  ASSERT_TRUE(parser.parse(message));
  ASSERT_FALSE(parser.validateOruR01());
  ASSERT_FALSE(parser.getErrors().empty());

  bool foundMsh = false;
  for (const auto &err : parser.getErrors()) {
    if (err.segment == "MSH") {
      foundMsh = true;
      break;
    }
  }
  ASSERT_TRUE(foundMsh);

  return true;
}

bool test_hl7_ImportCreatesEntities() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<opensylab::db::Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());

  const std::string message =
      "MSH|^~\\&|LAB|HOSP|LIS|HOSP|202401011200||ORU^R01|MSG1|P|2.5.1\r"
      "PID|1||P999||Doe^Jane\r"
      "OBR|1|ORD999|SAMP999|HB^Hemoglobin\r"
      "OBX|1|NM|HB||12.1|g/dL|11-15\r";

  Hl7Exchange exchange(db);
  Hl7Exchange::ImportSummary summary;
  ASSERT_TRUE(exchange.importOruR01Message(message, "tester", summary));
  ASSERT_EQ(summary.samplesCreated, 1);
  ASSERT_EQ(summary.ordersCreated, 1);
  ASSERT_EQ(summary.resultsCreated, 1);

  auto sample = db->getSampleByBarcode("SAMP999");
  ASSERT_TRUE(sample != nullptr);
  auto order = db->getOrderByOrderId("ORD999");
  ASSERT_TRUE(order != nullptr);
  auto result = db->getTestResultByResultId("ORD999-1");
  ASSERT_TRUE(result != nullptr);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_hl7_ImportLogsErrors() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<opensylab::db::Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());

  const std::string message =
      "MSH|^~\\&|LAB|HOSP|LIS|HOSP|202401011200||ORU^R01|MSG2|P|2.5.1\r"
      "PID|1||||\r"
      "OBR|1|ORD_ERR|SAMP_ERR|GLU^Glucose\r"
      "OBX|1|NM|GLU||||\r";

  Hl7Exchange exchange(db);
  Hl7Exchange::ImportSummary summary;
  ASSERT_FALSE(exchange.importOruR01Message(message, "tester", summary));
  ASSERT_FALSE(summary.errors.empty());

  bool hasLineContext = false;
  for (const auto &err : summary.errors) {
    if (err.line > 0 && !err.segment.empty()) {
      hasLineContext = true;
      break;
    }
  }
  ASSERT_TRUE(hasLineContext);

  auto entries =
      db->getAuditLogByEntity(opensylab::core::AuditEntry::EntityType::SYSTEM,
                              "hl7");
  ASSERT_FALSE(entries.empty());
  ASSERT_NE(entries[0]->getDetails().find("message_id=MSG2"),
            std::string::npos);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_hl7_ExportMessageContainsSegments() {
  opensylab::core::Sample sample("S1", "P1");
  sample.setPatientName("Doe^Jane");
  opensylab::core::Order order("O1", "S1", "GLU");

  opensylab::core::TestResult result("R1", 1, "GLU");
  result.setValue("5.5");
  result.setUnit("mg/dL");
  result.setReferenceRange("4-6");

  std::vector<opensylab::core::TestResult> results = {result};

  Hl7Exchange exchange(nullptr);
  const std::string message =
      exchange.exportOruR01Message(sample, order, results);

  ASSERT_NE(message.find("MSH|"), std::string::npos);
  ASSERT_NE(message.find("PID|"), std::string::npos);
  ASSERT_NE(message.find("OBR|"), std::string::npos);
  ASSERT_NE(message.find("OBX|1|ST|GLU"), std::string::npos);
  // Verify HL7 special characters are escaped (^ in patient name)
  ASSERT_NE(message.find("Doe\\S\\Jane"), std::string::npos);
  ASSERT_EQ(message.find("Doe^Jane"), std::string::npos);

  return true;
}

bool test_hl7_ExportEscapesSpecialChars() {
  opensylab::core::Sample sample("S_ESC", "P_ESC");
  sample.setPatientName("O'Brien|Pipe&Amp");
  opensylab::core::Order order("O_ESC", "S_ESC", "PARAM|WITH|PIPE");

  opensylab::core::TestResult result("R_ESC", 1, "Param^Value");
  result.setValue("1.0|extra");
  result.setUnit("mg/dL");
  std::vector<opensylab::core::TestResult> results = {result};

  Hl7Exchange exchange(nullptr);
  const std::string message = exchange.exportOruR01Message(sample, order, results);

  // No unescaped HL7 delimiters in data fields (check that | ^ ~ & \ are escaped)
  // Patient name field: "O'Brien|Pipe&Amp" -> "O'Brien\F\Pipe\T\Amp"
  ASSERT_NE(message.find("O'Brien\\F\\Pipe\\T\\Amp"), std::string::npos);
  // Test parameter: "Param^Value" -> "Param\S\Value"
  ASSERT_NE(message.find("Param\\S\\Value"), std::string::npos);

  return true;
}

bool test_hl7_ImportPartialObservationValidationAbortsAllWrites() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<opensylab::db::Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());

  // Valid PID/OBR, two OBX: first valid, second missing value (field 5 empty)
  const std::string message =
      "MSH|^~\\&|LAB|HOSP|LIS|HOSP|202401011200||ORU^R01|MSG_PAR|P|2.5.1\r"
      "PID|1||SAMP_PAR||Partial^Patient\r"
      "OBR|1|ORD_PAR|SAMP_PAR|HB^Hemoglobin\r"
      "OBX|1|NM|HB||12.1|g/dL|11-15\r"
      "OBX|2|NM|GLU||||\r";  // missing value triggers validation error

  Hl7Exchange exchange(db);
  Hl7Exchange::ImportSummary summary;
  ASSERT_FALSE(exchange.importOruR01Message(message, "tester", summary));
  ASSERT_FALSE(summary.errors.empty());
  ASSERT_EQ(summary.resultsCreated, 0);

  // No sample, no order must have been written (pre-validation must abort all writes)
  ASSERT_NULL(db->getSampleByBarcode("SAMP_PAR"));
  ASSERT_NULL(db->getOrderByOrderId("ORD_PAR"));

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_hl7_ConfigurableNewInstallDefaults() {
  opensylab::core::Sample sample("S_DEF", "P_DEF");
  opensylab::core::Order order("O_DEF", "S_DEF", "CBC");
  opensylab::core::TestResult result("R_DEF", 1, "WBC");
  result.setValue("7.2");
  std::vector<opensylab::core::TestResult> results = {result};

  Hl7Exchange exchange(nullptr); // uses default config
  const std::string message = exchange.exportOruR01Message(sample, order, results);

  // MSH field 3: Sending App (ISISLAB), field 4: Sending Fac (LAB), field 5: Recv App (ISISLAB), field 6: Recv Fac (LAB)
  ASSERT_NE(message.find("MSH|^~\\&|ISISLAB|LAB|ISISLAB|LAB|"), std::string::npos);
  // Control ID starts with ISIS
  ASSERT_NE(message.find("||ORU^R01|ISIS"), std::string::npos);
  return true;
}

bool test_hl7_ConfigurableLegacyCompatibility() {
  opensylab::core::Sample sample("S_LEG", "P_LEG");
  opensylab::core::Order order("O_LEG", "S_LEG", "GLU");
  opensylab::core::TestResult result("R_LEG", 1, "GLU");
  result.setValue("95");
  std::vector<opensylab::core::TestResult> results = {result};

  Hl7Config legacyCfg;
  legacyCfg.sendingApp = "OPENSYLAB";
  legacyCfg.sendingFacility = "LAB";
  legacyCfg.receivingApp = "OPENSYLAB";
  legacyCfg.receivingFacility = "LAB";
  legacyCfg.controlIdPrefix = "OSY";

  Hl7Exchange exchange(nullptr, legacyCfg);
  const std::string message = exchange.exportOruR01Message(sample, order, results);

  // Verifies legacy external HIS/analyzer compatibility
  ASSERT_NE(message.find("MSH|^~\\&|OPENSYLAB|LAB|OPENSYLAB|LAB|"), std::string::npos);
  ASSERT_NE(message.find("||ORU^R01|OSY"), std::string::npos);
  return true;
}

bool test_hl7_ConfigurableCustomValues() {
  opensylab::core::Sample sample("S_CUST", "P_CUST");
  opensylab::core::Order order("O_CUST", "S_CUST", "ALT");
  opensylab::core::TestResult result("R_CUST", 1, "ALT");
  result.setValue("28");
  std::vector<opensylab::core::TestResult> results = {result};

  Hl7Config customCfg;
  customCfg.sendingApp = "CENTRAL_HOSPITAL";
  customCfg.sendingFacility = "CLINICAL_PATHOLOGY";
  customCfg.receivingApp = "REGIONAL_LIS";
  customCfg.receivingFacility = "MAIN_CAMPUS";
  customCfg.controlIdPrefix = "CTRL_";

  Hl7Exchange exchange(nullptr, customCfg);
  const std::string message = exchange.exportOruR01Message(sample, order, results);

  ASSERT_NE(message.find("MSH|^~\\&|CENTRAL_HOSPITAL|CLINICAL_PATHOLOGY|REGIONAL_LIS|MAIN_CAMPUS|"), std::string::npos);
  ASSERT_NE(message.find("||ORU^R01|CTRL_"), std::string::npos);
  return true;
}

bool test_hl7_ControlIdUniqueness() {
  opensylab::core::Sample sample("S_UNIQ", "P_UNIQ");
  opensylab::core::Order order("O_UNIQ", "S_UNIQ", "AST");
  opensylab::core::TestResult result("R_UNIQ", 1, "AST");
  result.setValue("32");
  std::vector<opensylab::core::TestResult> results = {result};

  Hl7Exchange exchange(nullptr);
  const std::string msg1 = exchange.exportOruR01Message(sample, order, results);
  const std::string msg2 = exchange.exportOruR01Message(sample, order, results);

  // Extract MSH segment and control ID field (field 10)
  auto getControlId = [](const std::string &msg) -> std::string {
    size_t mshPos = msg.find("MSH|");
    if (mshPos == std::string::npos) return "";
    size_t endPos = msg.find('\r', mshPos);
    std::string msh = msg.substr(mshPos, endPos - mshPos);
    // Split by '|'
    std::stringstream ss(msh);
    std::string segment;
    std::vector<std::string> fields;
    while (std::getline(ss, segment, '|')) {
      fields.push_back(segment);
    }
    // MSH field 1 is '|', so field 10 is index 9 or 10 depending on split
    return fields.size() > 9 ? fields[9] : "";
  };

  const std::string id1 = getControlId(msg1);
  const std::string id2 = getControlId(msg2);

  ASSERT_FALSE(id1.empty());
  ASSERT_FALSE(id2.empty());
  ASSERT_NE(id1, id2);
  return true;
}

bool test_hl7_ConfigSpecialDelimiterEscaping() {
  opensylab::core::Sample sample("S_ESC_ID", "P_ESC_ID");
  opensylab::core::Order order("O_ESC_ID", "S_ESC_ID", "LIP");
  opensylab::core::TestResult result("R_ESC_ID", 1, "CHOL");
  result.setValue("180");
  std::vector<opensylab::core::TestResult> results = {result};

  Hl7Config escCfg;
  escCfg.sendingApp = "APP|WITH|PIPE";
  escCfg.sendingFacility = "FAC^WITH^HAT";
  escCfg.receivingApp = "RECV&AMP";
  escCfg.receivingFacility = "FAC~REP";
  escCfg.controlIdPrefix = "PRE|";

  Hl7Exchange exchange(nullptr, escCfg);
  const std::string message = exchange.exportOruR01Message(sample, order, results);

  // Delimiters must be escaped in MSH header
  ASSERT_NE(message.find("APP\\F\\WITH\\F\\PIPE"), std::string::npos);
  ASSERT_NE(message.find("FAC\\S\\WITH\\S\\HAT"), std::string::npos);
  ASSERT_NE(message.find("RECV\\T\\AMP"), std::string::npos);
  ASSERT_NE(message.find("FAC\\R\\REP"), std::string::npos);
  ASSERT_NE(message.find("PRE\\F\\"), std::string::npos);
  return true;
}

bool test_hl7_InboundBackwardCompatibilityWithVariousApps() {
  // Inbound parser handles OPENSYLAB, ISISLAB, or third-party analyzer seamlessly
  const std::string legacyMsg =
      "MSH|^~\\&|OPENSYLAB|LAB|OPENSYLAB|LAB|202401011200||ORU^R01|MSG_LEG|P|2.5.1\r"
      "PID|1||P_LEG||Patient^Legacy\r"
      "OBR|1|ORD_LEG|SAMP_LEG|GLU\r"
      "OBX|1|NM|GLU||5.5|mmol/L|3.9-6.1\r";

  const std::string isisMsg =
      "MSH|^~\\&|ISISLAB|LAB|ISISLAB|LAB|202401011200||ORU^R01|MSG_ISIS|P|2.5.1\r"
      "PID|1||P_ISIS||Patient^Isis\r"
      "OBR|1|ORD_ISIS|SAMP_ISIS|GLU\r"
      "OBX|1|NM|GLU||5.5|mmol/L|3.9-6.1\r";

  Hl7Parser p1;
  ASSERT_TRUE(p1.parse(legacyMsg));
  ASSERT_TRUE(p1.validateOruR01());

  Hl7Parser p2;
  ASSERT_TRUE(p2.parse(isisMsg));
  ASSERT_TRUE(p2.validateOruR01());
  return true;
}

void registerHl7Tests() {
  registerTest("HL7::ParseValidOruR01", test_hl7_ParseValidOruR01);
  registerTest("HL7::MissingSegmentReported", test_hl7_MissingSegmentReported);
  registerTest("HL7::InvalidMessageType", test_hl7_InvalidMessageType);
  registerTest("HL7::ImportCreatesEntities", test_hl7_ImportCreatesEntities);
  registerTest("HL7::ImportLogsErrors", test_hl7_ImportLogsErrors);
  registerTest("HL7::ExportMessageContainsSegments",
               test_hl7_ExportMessageContainsSegments);
  registerTest("HL7::ExportEscapesSpecialChars",
               test_hl7_ExportEscapesSpecialChars);
  registerTest("HL7::ImportPartialObservationValidationAbortsAllWrites",
               test_hl7_ImportPartialObservationValidationAbortsAllWrites);
  registerTest("HL7::ConfigurableNewInstallDefaults",
               test_hl7_ConfigurableNewInstallDefaults);
  registerTest("HL7::ConfigurableLegacyCompatibility",
               test_hl7_ConfigurableLegacyCompatibility);
  registerTest("HL7::ConfigurableCustomValues",
               test_hl7_ConfigurableCustomValues);
  registerTest("HL7::ControlIdUniqueness",
               test_hl7_ControlIdUniqueness);
  registerTest("HL7::ConfigSpecialDelimiterEscaping",
               test_hl7_ConfigSpecialDelimiterEscaping);
  registerTest("HL7::InboundBackwardCompatibilityWithVariousApps",
               test_hl7_InboundBackwardCompatibilityWithVariousApps);
}
