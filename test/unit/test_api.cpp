/**
 * @file test_api.cpp
 * @brief Unit-Tests für die REST-API Read/Write Access
 */

#include "api/ApiServer.h"
#include "auth/JwtAuth.h"
#include "core/Order.h"
#include "core/Sample.h"
#include "core/TestResult.h"
#include "core/ClinicalInterpretation.h"
#include "core/ClinicalInterpretationVersion.h"
#include "core/InterpretationTemplate.h"
#include "db/Database.h"
#include "test_macros.h"
#include <cstdio>
#include <cstdlib>
#include <ctime>
#include <memory>
#include <sstream>

using namespace opensylab;
using namespace opensylab::api;
using namespace opensylab::core;
using namespace opensylab::db;

namespace {
std::string uniqueDbPath() {
  std::ostringstream ss;
  ss << "test_api_db_" << std::rand() << "_" << std::time(nullptr) << ".db";
  return ss.str();
}

size_t auditCount(Database &db, AuditEntry::EntityType entity,
                  const std::string &entityId) {
  return db.getAuditLogByEntity(entity, entityId).size();
}
} // namespace

bool test_api_SerializeSampleJson() {
  Sample sample("S_API_1", "P_API_1");
  sample.setPatientName("Patient A");
  sample.setDescription("Desc");
  sample.setStatus(Sample::Status::REGISTERED);
  sample.setRegistrationDate(1700000000);

  const std::string json = ApiRouter::sampleToJson(sample);
  ASSERT_NE(json.find("\"sample_id\":\"S_API_1\""), std::string::npos);
  ASSERT_NE(json.find("\"patient_id\":\"P_API_1\""), std::string::npos);
  ASSERT_NE(json.find("\"status\":\"REGISTERED\""), std::string::npos);
  return true;
}

bool test_api_SerializeOrderJson() {
  Order order("O_API_1", "S_API_1", "PCR");
  order.setStatus(Order::Status::REQUESTED);
  order.setPriority(Order::Priority::NORMAL);
  order.setRequestedDate(1700000100);

  const std::string json = ApiRouter::orderToJson(order);
  ASSERT_NE(json.find("\"order_id\":\"O_API_1\""), std::string::npos);
  ASSERT_NE(json.find("\"sample_id\":\"S_API_1\""), std::string::npos);
  ASSERT_NE(json.find("\"status\":\"REQUESTED\""), std::string::npos);
  return true;
}

bool test_api_SerializeResultJson() {
  TestResult result("R_API_1", 42, "GLU");
  result.setTestDefinitionId(1);
  result.setValue("1.2");
  result.setUnit("mg/L");
  result.setReferenceLow(1.0);
  result.setReferenceHigh(2.0);
  result.setStatus(TestResult::Status::FINAL);
  result.setFlag(result.evaluateFlag());
  result.setMeasuredDate(1700000200);

  const std::string json = ApiRouter::resultToJson(result);
  ASSERT_NE(json.find("\"result_id\":\"R_API_1\""), std::string::npos);
  ASSERT_NE(json.find("\"order_id\":42"), std::string::npos);
  ASSERT_NE(json.find("\"status\":\"FINAL\""), std::string::npos);
  return true;
}

bool test_api_ReadSamplesAuthRequired() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());

  Sample sample("S_API_AUTH", "P1");
  ASSERT_TRUE(db->createSample(sample));

  ApiRouter router(db);
  ApiRequest req;
  req.method = "GET";
  req.path = "/api/v1/samples";

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 401);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_ReadSamplesReturnsJson() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey("testkey-000000000000000000000000000", true));

  Sample sample("S_API_LIST", "P2");
  ASSERT_TRUE(db->createSample(sample));

  const size_t before = auditCount(*db, AuditEntry::EntityType::SAMPLE, "*");

  ApiRouter router(db);
  ApiRequest req;
  req.method = "GET";
  req.path = "/api/v1/samples";
  req.headers["x-api-key"] = "testkey-000000000000000000000000000";

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 200);
  ASSERT_NE(res.body.find("\"sample_id\":\"S_API_LIST\""),
            std::string::npos);
  ASSERT_EQ(auditCount(*db, AuditEntry::EntityType::SAMPLE, "*"), before + 1);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_ReadSamplesInvalidStatus() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey("testkey-000000000000000000000000000", true));

  ApiRouter router(db);
  ApiRequest req;
  req.method = "GET";
  req.path = "/api/v1/samples?status=NOPE";
  req.headers["x-api-key"] = "testkey-000000000000000000000000000";

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 400);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_ReadSamplesInvalidPagination() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey("testkey-000000000000000000000000000", true));

  ApiRouter router(db);
  ApiRequest req;
  req.method = "GET";
  req.path = "/api/v1/samples?offset=10";
  req.headers["x-api-key"] = "testkey-000000000000000000000000000";

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 400);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_ReadSampleByIdAudits() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey("testkey-000000000000000000000000000", true));

  Sample sample("S_API_GET", "P3");
  ASSERT_TRUE(db->createSample(sample));

  const size_t before =
      auditCount(*db, AuditEntry::EntityType::SAMPLE, "S_API_GET");

  ApiRouter router(db);
  ApiRequest req;
  req.method = "GET";
  req.path = "/api/v1/samples/S_API_GET";
  req.headers["x-api-key"] = "testkey-000000000000000000000000000";

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 200);
  ASSERT_NE(res.body.find("\"sample_id\":\"S_API_GET\""),
            std::string::npos);
  ASSERT_EQ(auditCount(*db, AuditEntry::EntityType::SAMPLE, "S_API_GET"),
            before + 1);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_ReadOrdersReturnsJson() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey("testkey-000000000000000000000000000", true));

  Sample sample("S_API_ORDER", "P9");
  ASSERT_TRUE(db->createSample(sample));
  Order order("O_API_LIST", "S_API_ORDER", "PCR");
  ASSERT_TRUE(db->createOrder(order));

  const size_t before = auditCount(*db, AuditEntry::EntityType::ORDER, "*");

  ApiRouter router(db);
  ApiRequest req;
  req.method = "GET";
  req.path = "/api/v1/orders";
  req.headers["x-api-key"] = "testkey-000000000000000000000000000";

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 200);
  ASSERT_NE(res.body.find("\"order_id\":\"O_API_LIST\""),
            std::string::npos);
  ASSERT_EQ(auditCount(*db, AuditEntry::EntityType::ORDER, "*"), before + 1);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_ReadOrdersInvalidFilters() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey("testkey-000000000000000000000000000", true));

  ApiRouter router(db);
  ApiRequest badStatus;
  badStatus.method = "GET";
  badStatus.path = "/api/v1/orders?status=BAD";
  badStatus.headers["x-api-key"] = "testkey-000000000000000000000000000";
  ApiResponse resStatus = router.handleRequest(badStatus);
  ASSERT_EQ(resStatus.status, 400);

  ApiRequest badPriority;
  badPriority.method = "GET";
  badPriority.path = "/api/v1/orders?priority=BAD";
  badPriority.headers["x-api-key"] = "testkey-000000000000000000000000000";
  ApiResponse resPriority = router.handleRequest(badPriority);
  ASSERT_EQ(resPriority.status, 400);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_ReadOrderByIdAudits() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey("testkey-000000000000000000000000000", true));

  Sample sample("S_API_ORDER_GET", "P10");
  ASSERT_TRUE(db->createSample(sample));
  Order order("O_API_GET", "S_API_ORDER_GET", "PCR");
  ASSERT_TRUE(db->createOrder(order));

  const size_t before =
      auditCount(*db, AuditEntry::EntityType::ORDER, "O_API_GET");

  ApiRouter router(db);
  ApiRequest req;
  req.method = "GET";
  req.path = "/api/v1/orders/O_API_GET";
  req.headers["x-api-key"] = "testkey-000000000000000000000000000";

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 200);
  ASSERT_NE(res.body.find("\"order_id\":\"O_API_GET\""),
            std::string::npos);
  ASSERT_EQ(auditCount(*db, AuditEntry::EntityType::ORDER, "O_API_GET"),
            before + 1);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_ReadResultsReturnsJson() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey("testkey-000000000000000000000000000", true));

  Sample sample("S_API_RES", "P11");
  ASSERT_TRUE(db->createSample(sample));
  Order order("O_API_RES", "S_API_RES", "PCR");
  ASSERT_TRUE(db->createOrder(order));
  auto createdOrder = db->getOrderByOrderId("O_API_RES");
  ASSERT_TRUE(createdOrder != nullptr);

  TestResult result("R_API_LIST", createdOrder->getId(), "GLU");
  result.setTestDefinitionId(1);
  result.setValue("1.2");
  result.setUnit("mg/L");
  ASSERT_TRUE(db->createTestResult(result));

  const size_t before = auditCount(*db, AuditEntry::EntityType::RESULT, "*");

  ApiRouter router(db);
  ApiRequest req;
  req.method = "GET";
  std::ostringstream path;
  path << "/api/v1/results?order_id=" << createdOrder->getId();
  req.path = path.str();
  req.headers["x-api-key"] = "testkey-000000000000000000000000000";

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 200);
  ASSERT_NE(res.body.find("\"result_id\":\"R_API_LIST\""),
            std::string::npos);
  ASSERT_EQ(auditCount(*db, AuditEntry::EntityType::RESULT, "*"), before + 1);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_ReadResultsInvalidPagination() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey("testkey-000000000000000000000000000", true));

  ApiRouter router(db);
  ApiRequest req;
  req.method = "GET";
  req.path = "/api/v1/results?limit=-1";
  req.headers["x-api-key"] = "testkey-000000000000000000000000000";
  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 400);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_ReadResultByIdAudits() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey("testkey-000000000000000000000000000", true));

  Sample sample("S_API_RES_GET", "P12");
  ASSERT_TRUE(db->createSample(sample));
  Order order("O_API_RES_GET", "S_API_RES_GET", "PCR");
  ASSERT_TRUE(db->createOrder(order));
  auto createdOrder = db->getOrderByOrderId("O_API_RES_GET");
  ASSERT_TRUE(createdOrder != nullptr);

  TestResult result("R_API_GET", createdOrder->getId(), "GLU");
  result.setTestDefinitionId(1);
  result.setValue("1.2");
  result.setUnit("mg/L");
  ASSERT_TRUE(db->createTestResult(result));

  const size_t before =
      auditCount(*db, AuditEntry::EntityType::RESULT, "R_API_GET");

  ApiRouter router(db);
  ApiRequest req;
  req.method = "GET";
  req.path = "/api/v1/results/R_API_GET";
  req.headers["x-api-key"] = "testkey-000000000000000000000000000";

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 200);
  ASSERT_NE(res.body.find("\"result_id\":\"R_API_GET\""),
            std::string::npos);
  ASSERT_EQ(auditCount(*db, AuditEntry::EntityType::RESULT, "R_API_GET"),
            before + 1);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_ResultsInvalidStatusFilterRejected() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey("testkey-000000000000000000000000000", true));

  ApiRouter router(db);
  ApiRequest req;
  req.method = "GET";
  req.path = "/api/v1/results?status=BADVALUE";
  req.headers["x-api-key"] = "testkey-000000000000000000000000000";

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 400);
  ASSERT_NE(res.body.find("validation_error"), std::string::npos);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_ResultsInvalidFlagFilterRejected() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey("testkey-000000000000000000000000000", true));

  ApiRouter router(db);
  ApiRequest req;
  req.method = "GET";
  req.path = "/api/v1/results?flag=SUPERSONIC";
  req.headers["x-api-key"] = "testkey-000000000000000000000000000";

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 400);
  ASSERT_NE(res.body.find("validation_error"), std::string::npos);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_ViewerRoleBlockedOnWrite() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey("viewerkey-0000000000000000000000000", true, "VIEWER"));

  ApiRouter router(db);
  ApiRequest req;
  req.method = "POST";
  req.path = "/api/v1/samples";
  req.headers["x-api-key"] = "viewerkey-0000000000000000000000000";
  req.body = R"({"sample_id":"S_VIEWER","patient_id":"P_VIEWER"})";

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 403);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_CustomRoleBlockedOnWrite() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey("customkey-0000000000000000000000000", true, "CUSTOM"));

  ApiRouter router(db);
  ApiRequest req;
  req.method = "PUT";
  req.path = "/api/v1/samples/S_SOME";
  req.headers["x-api-key"] = "customkey-0000000000000000000000000";
  req.body = R"({"status":"IN_PROGRESS"})";

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 403);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_OperatorRoleBlockedOnAdminUserList() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey("operatorkey-000000000000000000000000", true, "OPERATOR"));

  ApiRouter router(db);
  ApiRequest req;
  req.method = "GET";
  req.path = "/api/v1/users";
  req.headers["x-api-key"] = "operatorkey-000000000000000000000000";

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 403);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_OperatorRoleBlockedOnAuditLog() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey("operatorkey-000000000000000000000000", true, "OPERATOR"));

  ApiRouter router(db);
  ApiRequest req;
  req.method = "GET";
  req.path = "/api/v1/audit";
  req.headers["x-api-key"] = "operatorkey-000000000000000000000000";

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 403);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_WriteAuthRequired() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());

  ApiRouter router(db);
  ApiRequest req;
  req.method = "POST";
  req.path = "/api/v1/samples";
  req.body = "{}";

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 401);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_InactiveApiKeyRejected() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey("testkey-000000000000000000000000000", false));

  ApiRouter router(db);
  ApiRequest req;
  req.method = "GET";
  req.path = "/api/v1/samples";
  req.headers["x-api-key"] = "testkey-000000000000000000000000000";

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 401);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_WriteInvalidJsonPayload() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey("testkey-000000000000000000000000000", true));

  ApiRouter router(db);
  ApiRequest req;
  req.method = "POST";
  req.path = "/api/v1/samples";
  req.headers["x-api-key"] = "testkey-000000000000000000000000000";
  req.headers["content-type"] = "application/json";
  req.body = "{bad json}";

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 400);
  ASSERT_NE(res.body.find("\"code\":\"validation_error\""),
            std::string::npos);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_WriteSampleMissingFields() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey("testkey-000000000000000000000000000", true));

  ApiRouter router(db);
  ApiRequest req;
  req.method = "POST";
  req.path = "/api/v1/samples";
  req.headers["x-api-key"] = "testkey-000000000000000000000000000";
  req.headers["content-type"] = "application/json";
  req.body = "{}";

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 400);
  ASSERT_NE(res.body.find("\"code\":\"validation_error\""),
            std::string::npos);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_WriteOrderMissingFields() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey("testkey-000000000000000000000000000", true));

  ApiRouter router(db);
  ApiRequest req;
  req.method = "POST";
  req.path = "/api/v1/orders";
  req.headers["x-api-key"] = "testkey-000000000000000000000000000";
  req.headers["content-type"] = "application/json";
  req.body = "{\"order_id\":\"O-1\"}";

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 400);
  ASSERT_NE(res.body.find("\"code\":\"validation_error\""),
            std::string::npos);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_WriteResultMissingFields() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey("testkey-000000000000000000000000000", true));

  ApiRouter router(db);
  ApiRequest req;
  req.method = "POST";
  req.path = "/api/v1/results";
  req.headers["x-api-key"] = "testkey-000000000000000000000000000";
  req.headers["content-type"] = "application/json";
  req.body = "{\"result_id\":\"R-1\",\"order_id\":1}";

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 400);
  ASSERT_NE(res.body.find("\"code\":\"validation_error\""),
            std::string::npos);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_WriteSampleCreateAndUpdate() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey("testkey-000000000000000000000000000", true));

  ApiRouter router(db);
  ApiRequest createReq;
  createReq.method = "POST";
  createReq.path = "/api/v1/samples";
  createReq.headers["x-api-key"] = "testkey-000000000000000000000000000";
  createReq.headers["content-type"] = "application/json";
  createReq.body =
      "{\"sample_id\":\"S_API_WRITE\",\"patient_id\":\"P1\",\"patient_name\":\""
      "Alice\"}";

  ApiResponse createRes = router.handleRequest(createReq);
  ASSERT_EQ(createRes.status, 201);
  ASSERT_NE(createRes.body.find("\"sample_id\":\"S_API_WRITE\""),
            std::string::npos);

  ApiRequest updateReq;
  updateReq.method = "PUT";
  updateReq.path = "/api/v1/samples/S_API_WRITE";
  updateReq.headers["x-api-key"] = "testkey-000000000000000000000000000";
  updateReq.headers["content-type"] = "application/json";
  updateReq.body = "{\"patient_id\":\"P2\",\"patient_name\":\"Bob\"}";

  ApiResponse updateRes = router.handleRequest(updateReq);
  ASSERT_EQ(updateRes.status, 200);

  auto updated = db->getSampleByBarcode("S_API_WRITE");
  ASSERT_TRUE(updated != nullptr);
  ASSERT_EQ(updated->getPatientId(), "P2");
  ASSERT_EQ(updated->getPatientName(), "Bob");

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_WriteOrderCreateAndUpdate() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey("testkey-000000000000000000000000000", true));

  Sample sample("S_API_ORDER", "P9");
  ASSERT_TRUE(db->createSample(sample));

  ApiRouter router(db);
  ApiRequest createReq;
  createReq.method = "POST";
  createReq.path = "/api/v1/orders";
  createReq.headers["x-api-key"] = "testkey-000000000000000000000000000";
  createReq.headers["content-type"] = "application/json";
  createReq.body =
      "{\"order_id\":\"O_API_WRITE\",\"sample_id\":\"S_API_ORDER\",\"test_type\":\""
      "PCR\"}";

  ApiResponse createRes = router.handleRequest(createReq);
  ASSERT_EQ(createRes.status, 201);
  ASSERT_NE(createRes.body.find("\"order_id\":\"O_API_WRITE\""),
            std::string::npos);

  ApiRequest updateReq;
  updateReq.method = "PUT";
  updateReq.path = "/api/v1/orders/O_API_WRITE";
  updateReq.headers["x-api-key"] = "testkey-000000000000000000000000000";
  updateReq.headers["content-type"] = "application/json";
  updateReq.body =
      "{\"sample_id\":\"S_API_ORDER\",\"test_type\":\"ELISA\"}";

  ApiResponse updateRes = router.handleRequest(updateReq);
  ASSERT_EQ(updateRes.status, 200);

  auto updated = db->getOrderByOrderId("O_API_WRITE");
  ASSERT_TRUE(updated != nullptr);
  ASSERT_EQ(updated->getTestType(), "ELISA");

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_WriteResultCreateAndUpdate() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey("testkey-000000000000000000000000000", true));

  Sample sample("S_API_RES", "P3");
  ASSERT_TRUE(db->createSample(sample));
  Order order("O_API_RES", "S_API_RES", "PCR");
  ASSERT_TRUE(db->createOrder(order));
  auto createdOrder = db->getOrderByOrderId("O_API_RES");
  ASSERT_TRUE(createdOrder != nullptr);
  createdOrder->setStatus(Order::Status::IN_PROGRESS);
  ASSERT_TRUE(db->updateOrder(*createdOrder, "tester"));

  ApiRouter router(db);
  ApiRequest createReq;
  createReq.method = "POST";
  createReq.path = "/api/v1/results";
  createReq.headers["x-api-key"] = "testkey-000000000000000000000000000";
  createReq.headers["content-type"] = "application/json";
  std::ostringstream payload;
  payload << "{\"result_id\":\"R_API_WRITE\",\"order_id\":"
          << createdOrder->getId()
          << ",\"test_parameter\":\"GLU\",\"value\":\"1.2\",\"unit\":\"mg/L\"}";
  createReq.body = payload.str();

  ApiResponse createRes = router.handleRequest(createReq);
  ASSERT_EQ(createRes.status, 201);
  ASSERT_NE(createRes.body.find("\"result_id\":\"R_API_WRITE\""),
            std::string::npos);

  ApiRequest updateReq;
  updateReq.method = "PUT";
  updateReq.path = "/api/v1/results/R_API_WRITE";
  updateReq.headers["x-api-key"] = "testkey-000000000000000000000000000";
  updateReq.headers["content-type"] = "application/json";
  updateReq.body =
      "{\"test_parameter\":\"GLU\",\"value\":\"2.4\",\"unit\":\"mg/L\"}";

  ApiResponse updateRes = router.handleRequest(updateReq);
  ASSERT_EQ(updateRes.status, 200);

  auto updated = db->getTestResultByResultId("R_API_WRITE");
  ASSERT_TRUE(updated != nullptr);
  ASSERT_EQ(updated->getValue(), "2.4");

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

// --- Compliance-critical branches (ISO 15189): immutability guards, status
// --- transitions, ADMIN-only validation, and delete guards. These paths were
// --- relocated into per-route handler methods during the handleRequest
// --- decomposition and previously had no HTTP-level regression coverage.

namespace {
constexpr const char *kOpKey = "testkey-000000000000000000000000000";

// Persist an entity's status directly at the DB layer, bypassing the API's
// transition rules, to set up a precondition state for a test.
bool forceSampleStatus(Database &db, const std::string &sampleId,
                       Sample::Status status) {
  auto s = db.getSampleByBarcode(sampleId);
  if (!s) return false;
  s->setStatus(status);
  return db.updateSample(*s, "setup");
}
bool forceOrderStatus(Database &db, const std::string &orderId,
                      Order::Status status) {
  auto o = db.getOrderByOrderId(orderId);
  if (!o) return false;
  o->setStatus(status);
  return db.updateOrder(*o, "setup");
}
bool forceResultStatus(Database &db, const std::string &resultId,
                       TestResult::Status status) {
  auto r = db.getTestResultByResultId(resultId);
  if (!r) return false;
  r->setStatus(status);
  return db.updateTestResult(*r, "setup");
}
} // namespace

// PUT on a VALIDATED sample must be rejected as immutable (409).
bool test_api_UpdateSampleImmutableWhenValidated() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey(kOpKey, true));

  Sample sample("S_IMMUT", "P1");
  ASSERT_TRUE(db->createSample(sample));
  ASSERT_TRUE(forceSampleStatus(*db, "S_IMMUT", Sample::Status::VALIDATED));

  ApiRouter router(db);
  ApiRequest req;
  req.method = "PUT";
  req.path = "/api/v1/samples/S_IMMUT";
  req.headers["x-api-key"] = kOpKey;
  req.headers["content-type"] = "application/json";
  req.body = "{\"patient_id\":\"P2\"}";

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 409);
  ASSERT_NE(res.body.find("immutable"), std::string::npos);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

// An illegal sample status transition (REGISTERED -> ANALYZED) must yield 409.
bool test_api_UpdateSampleInvalidStatusTransition() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey(kOpKey, true));

  Sample sample("S_TRANS", "P1"); // defaults to REGISTERED
  ASSERT_TRUE(db->createSample(sample));

  ApiRouter router(db);
  ApiRequest req;
  req.method = "PUT";
  req.path = "/api/v1/samples/S_TRANS";
  req.headers["x-api-key"] = kOpKey;
  req.headers["content-type"] = "application/json";
  req.body = "{\"patient_id\":\"P1\",\"status\":\"ANALYZED\"}";

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 409);
  ASSERT_NE(res.body.find("Invalid status transition"), std::string::npos);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

// Non-ADMIN (OPERATOR key) may not set an order to VALIDATED (403).
bool test_api_UpdateOrderValidateRequiresAdmin() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey(kOpKey, true));

  Sample sample("S_OVAL", "P1");
  ASSERT_TRUE(db->createSample(sample));
  Order order("O_OVAL", "S_OVAL", "PCR");
  ASSERT_TRUE(db->createOrder(order));
  // COMPLETED -> VALIDATED is a legal transition, so only the ADMIN gate blocks.
  ASSERT_TRUE(forceOrderStatus(*db, "O_OVAL", Order::Status::COMPLETED));

  ApiRouter router(db);
  ApiRequest req;
  req.method = "PUT";
  req.path = "/api/v1/orders/O_OVAL";
  req.headers["x-api-key"] = kOpKey;
  req.headers["content-type"] = "application/json";
  req.body =
      "{\"sample_id\":\"S_OVAL\",\"test_type\":\"PCR\",\"status\":\"VALIDATED\"}";

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 403);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

// Non-ADMIN (OPERATOR key) may not validate (release) a sample (403).
bool test_api_UpdateSampleValidateRequiresAdmin() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey(kOpKey, true));

  Sample sample("S_SVAL", "P1");
  ASSERT_TRUE(db->createSample(sample));
  // ANALYZED -> VALIDATED is a legal transition, so only the ADMIN gate blocks.
  ASSERT_TRUE(forceSampleStatus(*db, "S_SVAL", Sample::Status::ANALYZED));

  ApiRouter router(db);
  ApiRequest req;
  req.method = "PUT";
  req.path = "/api/v1/samples/S_SVAL";
  req.headers["x-api-key"] = kOpKey;
  req.headers["content-type"] = "application/json";
  req.body = "{\"patient_id\":\"P1\",\"status\":\"VALIDATED\"}";

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 403);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

// Non-ADMIN (OPERATOR key) may not validate (release) a result (403).
bool test_api_UpdateResultValidateRequiresAdmin() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey(kOpKey, true));

  Sample sample("S_RVAL", "P1");
  ASSERT_TRUE(db->createSample(sample));
  Order order("O_RVAL", "S_RVAL", "PCR");
  ASSERT_TRUE(db->createOrder(order));
  auto createdOrder = db->getOrderByOrderId("O_RVAL");
  ASSERT_TRUE(createdOrder != nullptr);
  TestResult result("R_RVAL", createdOrder->getId(), "GLU");
  result.setTestDefinitionId(1);
  result.setValue("1.0");
  result.setUnit("mg/L");
  result.setStatus(TestResult::Status::ENTERED); // ENTERED -> VALIDATED legal
  ASSERT_TRUE(db->createTestResult(result));

  ApiRouter router(db);
  ApiRequest req;
  req.method = "PUT";
  req.path = "/api/v1/results/R_RVAL";
  req.headers["x-api-key"] = kOpKey;
  req.headers["content-type"] = "application/json";
  req.body = "{\"test_parameter\":\"GLU\",\"value\":\"1.0\",\"unit\":\"mg/L\","
             "\"status\":\"VALIDATED\"}";

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 403);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

// Deleting a sample that still has a non-cancelled order must yield 409.
bool test_api_DeleteSampleBlockedByActiveOrders() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey(kOpKey, true));

  Sample sample("S_DELBLK", "P1"); // REGISTERED (deletable status)
  ASSERT_TRUE(db->createSample(sample));
  Order order("O_DELBLK", "S_DELBLK", "PCR"); // REQUESTED = active
  ASSERT_TRUE(db->createOrder(order));

  ApiRouter router(db);
  ApiRequest req;
  req.method = "DELETE";
  req.path = "/api/v1/samples/S_DELBLK";
  req.headers["x-api-key"] = kOpKey;

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 409);
  ASSERT_NE(res.body.find("active orders"), std::string::npos);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

// Deleting an already-REJECTED result is idempotent (204).
bool test_api_DeleteResultRejectedIsIdempotent() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey(kOpKey, true));

  Sample sample("S_RREJ", "P1");
  ASSERT_TRUE(db->createSample(sample));
  Order order("O_RREJ", "S_RREJ", "PCR");
  ASSERT_TRUE(db->createOrder(order));
  auto createdOrder = db->getOrderByOrderId("O_RREJ");
  ASSERT_TRUE(createdOrder != nullptr);
  TestResult result("R_RREJ", createdOrder->getId(), "GLU");
  result.setTestDefinitionId(1);
  result.setValue("1.0");
  result.setUnit("mg/L");
  ASSERT_TRUE(db->createTestResult(result));
  ASSERT_TRUE(forceResultStatus(*db, "R_RREJ", TestResult::Status::CANCELLED));

  ApiRouter router(db);
  ApiRequest req;
  req.method = "DELETE";
  req.path = "/api/v1/results/R_RREJ";
  req.headers["x-api-key"] = kOpKey;

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 204);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

// Deleting a VALIDATED result must be rejected as immutable (409).
bool test_api_DeleteResultValidatedBlocked() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey(kOpKey, true));

  Sample sample("S_RVALDEL", "P1");
  ASSERT_TRUE(db->createSample(sample));
  Order order("O_RVALDEL", "S_RVALDEL", "PCR");
  ASSERT_TRUE(db->createOrder(order));
  auto createdOrder = db->getOrderByOrderId("O_RVALDEL");
  ASSERT_TRUE(createdOrder != nullptr);
  TestResult result("R_RVALDEL", createdOrder->getId(), "GLU");
  result.setTestDefinitionId(1);
  result.setValue("1.0");
  result.setUnit("mg/L");
  ASSERT_TRUE(db->createTestResult(result));
  ASSERT_TRUE(forceResultStatus(*db, "R_RVALDEL", TestResult::Status::FINAL));

  ApiRouter router(db);
  ApiRequest req;
  req.method = "DELETE";
  req.path = "/api/v1/results/R_RVALDEL";
  req.headers["x-api-key"] = kOpKey;

  ApiResponse res = router.handleRequest(req);
  ASSERT_EQ(res.status, 409);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_DurableTokenBlacklistSurvivesRestart() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());

  auto admin = db->getUserByUsername("admin");
  ASSERT_NOT_NULL(admin);
  admin->setMustChangePassword(false);
  ASSERT_TRUE(db->updateUser(*admin));

  auth::JwtAuth::JwtConfig jwtConfig;
  jwtConfig.secret = "0123456789abcdef0123456789abcdef";
  jwtConfig.expirationMinutes = 60;
  jwtConfig.issuer = "opensylab";
  auth::JwtAuth jwtAuth(jwtConfig);

  const std::string token = jwtAuth.generateToken(admin->getId(), admin->getUsername(), "ADMIN");
  ASSERT_FALSE(token.empty());

  // 1. Initial request with token should succeed
  {
    ApiRouter router(db);
    ApiRequest req;
    req.method = "GET";
    req.path = "/api/v1/samples";
    req.headers["authorization"] = "Bearer " + token;

    ApiResponse res = router.handleRequest(req);
    ASSERT_EQ(res.status, 200);
  }

  // 2. Persist token to durable blacklisted_tokens table
  ASSERT_TRUE(db->persistBlacklistedToken(token, std::time(nullptr) + 3600));

  // 3. New router instance (simulating process restart) must reject the token
  {
    ApiRouter newRouter(db);
    ApiRequest req;
    req.method = "GET";
    req.path = "/api/v1/samples";
    req.headers["authorization"] = "Bearer " + token;

    ApiResponse res = newRouter.handleRequest(req);
    ASSERT_EQ(res.status, 401);
  }

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_MustChangePasswordBlocksApi() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());

  User user("force_pwd_user", User::hashPassword("oldpassword123"), User::Role::OPERATOR);
  user.setMustChangePassword(true);
  ASSERT_TRUE(db->createUser(user));

  auto stored = db->getUserByUsername("force_pwd_user");
  ASSERT_NOT_NULL(stored);
  ASSERT_TRUE(stored->mustChangePassword());

  auth::JwtAuth::JwtConfig jwtConfig;
  jwtConfig.secret = "0123456789abcdef0123456789abcdef";
  jwtConfig.expirationMinutes = 60;
  jwtConfig.issuer = "opensylab";
  auth::JwtAuth jwtAuth(jwtConfig);

  const std::string token = jwtAuth.generateToken(stored->getId(), stored->getUsername(), "OPERATOR");

  ApiRouter router(db);

  // 1. Calling non-password-change endpoint GET /api/v1/samples should return 403
  {
    ApiRequest req;
    req.method = "GET";
    req.path = "/api/v1/samples";
    req.headers["authorization"] = "Bearer " + token;

    ApiResponse res = router.handleRequest(req);
    ASSERT_EQ(res.status, 403);
    ASSERT_NE(res.body.find("password_change_required"), std::string::npos);
  }

  // 2. Changing password via PUT /api/v1/users/me/password should NOT be blocked by 403 password_change_required
  {
    ApiRequest req;
    req.method = "PUT";
    req.path = "/api/v1/users/me/password";
    req.headers["authorization"] = "Bearer " + token;
    req.headers["content-type"] = "application/json";
    req.body = "{\"current_password\":\"oldpassword123\",\"new_password\":\"NewStrongPassword456!\"}";

    ApiResponse res = router.handleRequest(req);
    ASSERT_NE(res.status, 403);
  }

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_ClinicalInterpretation_DraftWorkflow() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());

  // Create technician user (no signing authority)
  core::User tech("tech_api", "TechPass123!", core::User::Role::OPERATOR);
  tech.setFullName("Lab Tech Nour");
  ASSERT_TRUE(db->createUser(tech, "admin"));
  auto storedTech = db->getUserByUsername("tech_api");
  ASSERT_NOT_NULL(storedTech);

  // Create sample and order
  core::Sample sample("S_INTERP_1", "P_100");
  ASSERT_TRUE(db->createSample(sample));
  core::Order order("O_INTERP_1", "S_INTERP_1", "CBC");
  ASSERT_TRUE(db->createOrder(order));
  auto createdOrder = db->getOrderByOrderId("O_INTERP_1");
  ASSERT_NOT_NULL(createdOrder);

  auth::JwtAuth::JwtConfig jwtConfig;
  jwtConfig.secret = "0123456789abcdef0123456789abcdef";
  jwtConfig.expirationMinutes = 60;
  jwtConfig.issuer = "opensylab";
  auth::JwtAuth jwtAuth(jwtConfig);

  std::string techToken = jwtAuth.generateToken(storedTech->getId(), storedTech->getUsername(), "OPERATOR");
  ApiRouter router(db);

  // 1. Get before creation returns 200 with data null
  {
    ApiRequest req;
    req.method = "GET";
    req.path = "/api/v1/orders/" + std::to_string(createdOrder->getId()) + "/interpretation";
    req.headers["authorization"] = "Bearer " + techToken;
    ApiResponse res = router.handleRequest(req);
    ASSERT_EQ(res.status, 200);
    ASSERT_NE(res.body.find("\"data\":null"), std::string::npos);
  }

  // 2. Technician saves a draft
  {
    ApiRequest req;
    req.method = "POST";
    req.path = "/api/v1/orders/" + std::to_string(createdOrder->getId()) + "/interpretation/draft";
    req.headers["authorization"] = "Bearer " + techToken;
    req.headers["content-type"] = "application/json";
    req.body = "{\"summary_text_en\":\"Mild microcytic anemia\",\"summary_text_ar\":\"فقر دم خفيف\",\"recommendations_en\":\"Check serum ferritin\",\"recommendations_ar\":\"فحص مخزون الحديد\"}";
    ApiResponse res = router.handleRequest(req);
    ASSERT_EQ(res.status, 200);
    ASSERT_NE(res.body.find("\"status\":\"DRAFT\""), std::string::npos);
    ASSERT_NE(res.body.find("\"version_number\":1"), std::string::npos);
  }

  // 3. Technician fetches the interpretation and sees version 1
  {
    ApiRequest req;
    req.method = "GET";
    req.path = "/api/v1/orders/" + std::to_string(createdOrder->getId()) + "/interpretation";
    req.headers["authorization"] = "Bearer " + techToken;
    ApiResponse res = router.handleRequest(req);
    ASSERT_EQ(res.status, 200);
    ASSERT_NE(res.body.find("\"version_number\":1"), std::string::npos);
    ASSERT_NE(res.body.find("فقر دم خفيف"), std::string::npos);
  }

  // 4. Save second draft version
  {
    ApiRequest req;
    req.method = "POST";
    req.path = "/api/v1/orders/" + std::to_string(createdOrder->getId()) + "/interpretation/draft";
    req.headers["authorization"] = "Bearer " + techToken;
    req.headers["content-type"] = "application/json";
    req.body = "{\"summary_text_en\":\"Updated anemia note\",\"summary_text_ar\":\"ملاحظة محدثة\"}";
    ApiResponse res = router.handleRequest(req);
    ASSERT_EQ(res.status, 200);
    ASSERT_NE(res.body.find("\"current_version\":2"), std::string::npos);
  }

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_ClinicalInterpretation_SigningAuthorityEnforced() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());

  // Technician (no signing rights)
  core::User tech("tech_unauth", "Pass1234!", core::User::Role::OPERATOR);
  tech.setCanSignClinicalReports(false);
  ASSERT_TRUE(db->createUser(tech, "admin"));
  auto storedTech = db->getUserByUsername("tech_unauth");
  ASSERT_NOT_NULL(storedTech);

  // Doctor (clinical authority + title)
  core::User doc("dr_tarek", "DocPass123!", core::User::Role::OPERATOR);
  doc.setFullName("Dr. Tarek Hegazi");
  doc.setCanSignClinicalReports(true);
  doc.setClinicalTitle("Consultant Clinical Pathologist");
  ASSERT_TRUE(db->createUser(doc, "admin"));
  auto storedDoc = db->getUserByUsername("dr_tarek");
  ASSERT_NOT_NULL(storedDoc);

  // Order
  core::Sample sample("S_SIGN_1", "P_200");
  ASSERT_TRUE(db->createSample(sample));
  core::Order order("O_SIGN_1", "S_SIGN_1", "LFT");
  ASSERT_TRUE(db->createOrder(order));
  auto createdOrder = db->getOrderByOrderId("O_SIGN_1");
  ASSERT_NOT_NULL(createdOrder);

  auth::JwtAuth::JwtConfig jwtConfig;
  jwtConfig.secret = "0123456789abcdef0123456789abcdef";
  jwtConfig.expirationMinutes = 60;
  jwtConfig.issuer = "opensylab";
  auth::JwtAuth jwtAuth(jwtConfig);

  std::string techToken = jwtAuth.generateToken(storedTech->getId(), storedTech->getUsername(), "OPERATOR");
  std::string docToken = jwtAuth.generateToken(storedDoc->getId(), storedDoc->getUsername(), "OPERATOR");
  ApiRouter router(db);

  // Save a draft first
  {
    ApiRequest req;
    req.method = "POST";
    req.path = "/api/v1/orders/" + std::to_string(createdOrder->getId()) + "/interpretation/draft";
    req.headers["authorization"] = "Bearer " + techToken;
    req.headers["content-type"] = "application/json";
    req.body = "{\"summary_text_en\":\"Elevated ALT/AST\",\"summary_text_ar\":\"ارتفاع إنزيمات الكبد\"}";
    ApiResponse res = router.handleRequest(req);
    ASSERT_EQ(res.status, 200);
  }

  // 1. Technician tries to Sign & Finalize -> Must be 403 Forbidden
  {
    ApiRequest req;
    req.method = "POST";
    req.path = "/api/v1/orders/" + std::to_string(createdOrder->getId()) + "/interpretation/sign";
    req.headers["authorization"] = "Bearer " + techToken;
    req.headers["content-type"] = "application/json";
    req.body = "{}";
    ApiResponse res = router.handleRequest(req);
    ASSERT_EQ(res.status, 403);
    ASSERT_NE(res.body.find("clinical report signing authority"), std::string::npos);
  }

  // 2. Doctor signs & finalizes -> 200 OK
  {
    ApiRequest req;
    req.method = "POST";
    req.path = "/api/v1/orders/" + std::to_string(createdOrder->getId()) + "/interpretation/sign";
    req.headers["authorization"] = "Bearer " + docToken;
    req.headers["content-type"] = "application/json";
    req.body = "{\"summary_text_en\":\"Marked transaminitis suggesting acute hepatocellular injury\",\"summary_text_ar\":\"ارتفاع ملحوظ يشير إلى التهاب كبدي حاد\"}";
    ApiResponse res = router.handleRequest(req);
    ASSERT_EQ(res.status, 200);
    ASSERT_NE(res.body.find("\"status\":\"FINAL_SIGNED\""), std::string::npos);
    ASSERT_NE(res.body.find("Consultant Clinical Pathologist"), std::string::npos);
  }

  // 3. Attempting to modify draft after finalization -> 409 Conflict
  {
    ApiRequest req;
    req.method = "POST";
    req.path = "/api/v1/orders/" + std::to_string(createdOrder->getId()) + "/interpretation/draft";
    req.headers["authorization"] = "Bearer " + techToken;
    req.headers["content-type"] = "application/json";
    req.body = "{\"summary_text_en\":\"Try to edit finalized draft\"}";
    ApiResponse res = router.handleRequest(req);
    ASSERT_EQ(res.status, 409);
    ASSERT_NE(res.body.find("interpretation_finalized"), std::string::npos);
  }

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_ClinicalInterpretation_AmendmentWorkflow() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());

  // Doctor
  core::User doc("dr_karim", "DocPass123!", core::User::Role::OPERATOR);
  doc.setFullName("Dr. Karim Mostafa");
  doc.setCanSignClinicalReports(true);
  doc.setClinicalTitle("Head of Hematology & Diagnostics");
  ASSERT_TRUE(db->createUser(doc, "admin"));
  auto storedDoc = db->getUserByUsername("dr_karim");
  ASSERT_NOT_NULL(storedDoc);

  core::Sample sample("S_AMEND_1", "P_300");
  ASSERT_TRUE(db->createSample(sample));
  core::Order order("O_AMEND_1", "S_AMEND_1", "COAG");
  ASSERT_TRUE(db->createOrder(order));
  auto createdOrder = db->getOrderByOrderId("O_AMEND_1");
  ASSERT_NOT_NULL(createdOrder);

  auth::JwtAuth::JwtConfig jwtConfig;
  jwtConfig.secret = "0123456789abcdef0123456789abcdef";
  jwtConfig.expirationMinutes = 60;
  jwtConfig.issuer = "opensylab";
  auth::JwtAuth jwtAuth(jwtConfig);

  std::string docToken = jwtAuth.generateToken(storedDoc->getId(), storedDoc->getUsername(), "OPERATOR");
  ApiRouter router(db);

  // Sign & finalize initial report
  {
    ApiRequest req;
    req.method = "POST";
    req.path = "/api/v1/orders/" + std::to_string(createdOrder->getId()) + "/interpretation/sign";
    req.headers["authorization"] = "Bearer " + docToken;
    req.headers["content-type"] = "application/json";
    req.body = "{\"summary_text_en\":\"Initial normal coagulation screen\",\"summary_text_ar\":\"نتائج تجلط طبيعية مبدئية\"}";
    ApiResponse res = router.handleRequest(req);
    ASSERT_EQ(res.status, 200);
  }

  // 1. Amendment without amendment_reason -> 400 Bad Request (ISO 15189:2022 clause 7.4.1.8)
  {
    ApiRequest req;
    req.method = "POST";
    req.path = "/api/v1/orders/" + std::to_string(createdOrder->getId()) + "/interpretation/amendments";
    req.headers["authorization"] = "Bearer " + docToken;
    req.headers["content-type"] = "application/json";
    req.body = "{\"summary_text_en\":\"Attempt amend without reason\"}";
    ApiResponse res = router.handleRequest(req);
    ASSERT_EQ(res.status, 400);
    ASSERT_NE(res.body.find("Missing amendment reason"), std::string::npos);
  }

  // 2. Amendment with non-empty reason -> 200 OK
  {
    ApiRequest req;
    req.method = "POST";
    req.path = "/api/v1/orders/" + std::to_string(createdOrder->getId()) + "/interpretation/amendments";
    req.headers["authorization"] = "Bearer " + docToken;
    req.headers["content-type"] = "application/json";
    req.body = "{\"summary_text_en\":\"Prolonged PT/INR detected on re-run with heparin neutralizer\",\"summary_text_ar\":\"استطالة في زمن البروثرومبين بعد إعادة الفحص\",\"amendment_reason\":\"Patient history of therapeutic anticoagulation reported post-initial release.\"}";
    ApiResponse res = router.handleRequest(req);
    ASSERT_EQ(res.status, 200);
    ASSERT_NE(res.body.find("\"status\":\"AMENDED\""), std::string::npos);
    ASSERT_NE(res.body.find("\"version_number\":2"), std::string::npos);
    ASSERT_NE(res.body.find("Patient history of therapeutic anticoagulation"), std::string::npos);
  }

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_ClinicalTemplates_CrudAndGovernance() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());

  auto admin = db->getUserByUsername("admin");
  ASSERT_NOT_NULL(admin);
  admin->setMustChangePassword(false);
  ASSERT_TRUE(db->updateUser(*admin, "admin"));

  auth::JwtAuth::JwtConfig jwtConfig;
  jwtConfig.secret = "0123456789abcdef0123456789abcdef";
  jwtConfig.expirationMinutes = 60;
  jwtConfig.issuer = "opensylab";
  auth::JwtAuth jwtAuth(jwtConfig);

  std::string adminToken = jwtAuth.generateToken(admin->getId(), admin->getUsername(), "ADMIN");
  ApiRouter router(db);

  // 1. List pre-seeded templates
  {
    ApiRequest req;
    req.method = "GET";
    req.path = "/api/v1/clinical/templates";
    req.headers["authorization"] = "Bearer " + adminToken;
    ApiResponse res = router.handleRequest(req);
    ASSERT_EQ(res.status, 200);
    ASSERT_NE(res.body.find("CBC_MICRO_ANEMIA"), std::string::npos);
  }

  // 2. Reject approved template without clinical reference (ISO 15189:2022)
  {
    ApiRequest req;
    req.method = "POST";
    req.path = "/api/v1/clinical/templates";
    req.headers["authorization"] = "Bearer " + adminToken;
    req.headers["content-type"] = "application/json";
    req.body = "{\"code\":\"TMPL-TEST-UNREF\",\"discipline\":\"BIOCHEMISTRY\",\"title_en\":\"Test Template\",\"status\":\"APPROVED\",\"reviewed_by_clinician\":\"Dr. Test\"}";
    ApiResponse res = router.handleRequest(req);
    ASSERT_EQ(res.status, 400);
    ASSERT_NE(res.body.find("Clinical governance validation failed"), std::string::npos);
  }

  // 3. Create approved template with valid reference
  {
    ApiRequest req;
    req.method = "POST";
    req.path = "/api/v1/clinical/templates";
    req.headers["authorization"] = "Bearer " + adminToken;
    req.headers["content-type"] = "application/json";
    req.body = "{\"code\":\"TMPL-TEST-OK\",\"discipline\":\"ENDOCRINOLOGY\",\"title_en\":\"Thyroid Screening\",\"title_ar\":\"فحص الغدة الدرقية\",\"template_en\":\"Normal TSH/FT4\",\"template_ar\":\"فحوصات الغدة طبيعية\",\"clinical_reference\":\"ATA Guidelines 2022\",\"reviewed_by_clinician\":\"Prof. Dr. Sameh\",\"status\":\"APPROVED\"}";
    ApiResponse res = router.handleRequest(req);
    ASSERT_EQ(res.status, 201);
    ASSERT_NE(res.body.find("TMPL-TEST-OK"), std::string::npos);
  }

  // 4. Get created template
  {
    ApiRequest req;
    req.method = "GET";
    req.path = "/api/v1/clinical/templates/TMPL-TEST-OK";
    req.headers["authorization"] = "Bearer " + adminToken;
    ApiResponse res = router.handleRequest(req);
    ASSERT_EQ(res.status, 200);
    ASSERT_NE(res.body.find("ATA Guidelines 2022"), std::string::npos);
  }

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_Cors_ValidOrigins();
bool test_api_Cors_InvalidSchemes();
bool test_api_Cors_RejectsPathsQueriesFragments();
bool test_api_Cors_RejectsCredentials();
bool test_api_Cors_RejectsMalformedAndControlChars();
bool test_api_Cors_PrecedenceAndFallback();
bool test_api_Jwt_DefaultIssuerIsIsislab();
bool test_api_Jwt_AcceptsMigrationIssuers();
bool test_api_Jwt_RejectsUntrustedIssuer();
bool test_api_Jwt_ConfigurableIssuer();
bool test_api_Catalog_Pricing_AdminUpdateAndValidation();
bool test_api_Catalog_OrderPriceSnapshot_Immutability();
bool test_api_Patient_ThreeComponentNameAndPhoneValidation();

void registerApiTests() {
  registerTest("Api::SerializeSampleJson", test_api_SerializeSampleJson);
  registerTest("Api::SerializeOrderJson", test_api_SerializeOrderJson);
  registerTest("Api::SerializeResultJson", test_api_SerializeResultJson);
  registerTest("Api::ReadSamplesAuthRequired", test_api_ReadSamplesAuthRequired);
  registerTest("Api::ReadSamplesReturnsJson", test_api_ReadSamplesReturnsJson);
  registerTest("Api::ReadSamplesInvalidStatus", test_api_ReadSamplesInvalidStatus);
  registerTest("Api::ReadSamplesInvalidPagination",
               test_api_ReadSamplesInvalidPagination);
  registerTest("Api::ReadSampleByIdAudits", test_api_ReadSampleByIdAudits);
  registerTest("Api::ReadOrdersReturnsJson", test_api_ReadOrdersReturnsJson);
  registerTest("Api::ReadOrdersInvalidFilters", test_api_ReadOrdersInvalidFilters);
  registerTest("Api::ReadOrderByIdAudits", test_api_ReadOrderByIdAudits);
  registerTest("Api::ReadResultsReturnsJson", test_api_ReadResultsReturnsJson);
  registerTest("Api::ReadResultsInvalidPagination",
               test_api_ReadResultsInvalidPagination);
  registerTest("Api::ResultsInvalidStatusFilterRejected",
               test_api_ResultsInvalidStatusFilterRejected);
  registerTest("Api::ResultsInvalidFlagFilterRejected",
               test_api_ResultsInvalidFlagFilterRejected);
  registerTest("Api::ReadResultByIdAudits", test_api_ReadResultByIdAudits);
  registerTest("Api::ViewerRoleBlockedOnWrite", test_api_ViewerRoleBlockedOnWrite);
  registerTest("Api::CustomRoleBlockedOnWrite", test_api_CustomRoleBlockedOnWrite);
  registerTest("Api::OperatorRoleBlockedOnAdminUserList", test_api_OperatorRoleBlockedOnAdminUserList);
  registerTest("Api::OperatorRoleBlockedOnAuditLog", test_api_OperatorRoleBlockedOnAuditLog);
  registerTest("Api::WriteAuthRequired", test_api_WriteAuthRequired);
  registerTest("Api::InactiveApiKeyRejected", test_api_InactiveApiKeyRejected);
  registerTest("Api::WriteInvalidJsonPayload", test_api_WriteInvalidJsonPayload);
  registerTest("Api::WriteSampleMissingFields",
               test_api_WriteSampleMissingFields);
  registerTest("Api::WriteOrderMissingFields",
               test_api_WriteOrderMissingFields);
  registerTest("Api::WriteResultMissingFields",
               test_api_WriteResultMissingFields);
  registerTest("Api::WriteSampleCreateAndUpdate",
               test_api_WriteSampleCreateAndUpdate);
  registerTest("Api::WriteOrderCreateAndUpdate",
               test_api_WriteOrderCreateAndUpdate);
  registerTest("Api::WriteResultCreateAndUpdate",
               test_api_WriteResultCreateAndUpdate);
  registerTest("Api::UpdateSampleImmutableWhenValidated",
               test_api_UpdateSampleImmutableWhenValidated);
  registerTest("Api::UpdateSampleInvalidStatusTransition",
               test_api_UpdateSampleInvalidStatusTransition);
  registerTest("Api::UpdateSampleValidateRequiresAdmin",
               test_api_UpdateSampleValidateRequiresAdmin);
  registerTest("Api::UpdateOrderValidateRequiresAdmin",
               test_api_UpdateOrderValidateRequiresAdmin);
  registerTest("Api::UpdateResultValidateRequiresAdmin",
               test_api_UpdateResultValidateRequiresAdmin);
  registerTest("Api::DeleteSampleBlockedByActiveOrders",
               test_api_DeleteSampleBlockedByActiveOrders);
  registerTest("Api::DeleteResultRejectedIsIdempotent",
               test_api_DeleteResultRejectedIsIdempotent);
  registerTest("Api::DeleteResultValidatedBlocked",
               test_api_DeleteResultValidatedBlocked);
  registerTest("Api::DurableTokenBlacklistSurvivesRestart",
               test_api_DurableTokenBlacklistSurvivesRestart);
  registerTest("Api::MustChangePasswordBlocksApi",
               test_api_MustChangePasswordBlocksApi);
  registerTest("Api::ClinicalInterpretation_DraftWorkflow",
               test_api_ClinicalInterpretation_DraftWorkflow);
  registerTest("Api::ClinicalInterpretation_SigningAuthorityEnforced",
               test_api_ClinicalInterpretation_SigningAuthorityEnforced);
  registerTest("Api::ClinicalInterpretation_AmendmentWorkflow",
               test_api_ClinicalInterpretation_AmendmentWorkflow);
  registerTest("Api::ClinicalTemplates_CrudAndGovernance",
               test_api_ClinicalTemplates_CrudAndGovernance);
  registerTest("Api::Cors_ValidOrigins", test_api_Cors_ValidOrigins);
  registerTest("Api::Cors_InvalidSchemes", test_api_Cors_InvalidSchemes);
  registerTest("Api::Cors_RejectsPathsQueriesFragments", test_api_Cors_RejectsPathsQueriesFragments);
  registerTest("Api::Cors_RejectsCredentials", test_api_Cors_RejectsCredentials);
  registerTest("Api::Cors_RejectsMalformedAndControlChars", test_api_Cors_RejectsMalformedAndControlChars);
  registerTest("Api::Cors_PrecedenceAndFallback", test_api_Cors_PrecedenceAndFallback);
  registerTest("Api::Jwt_DefaultIssuerIsIsislab", test_api_Jwt_DefaultIssuerIsIsislab);
  registerTest("Api::Jwt_AcceptsMigrationIssuers", test_api_Jwt_AcceptsMigrationIssuers);
  registerTest("Api::Jwt_RejectsUntrustedIssuer", test_api_Jwt_RejectsUntrustedIssuer);
  registerTest("Api::Jwt_ConfigurableIssuer", test_api_Jwt_ConfigurableIssuer);
  registerTest("Api::Catalog_Pricing_AdminUpdateAndValidation", test_api_Catalog_Pricing_AdminUpdateAndValidation);
  registerTest("Api::Catalog_OrderPriceSnapshot_Immutability", test_api_Catalog_OrderPriceSnapshot_Immutability);
  registerTest("Api::Patient_ThreeComponentNameAndPhoneValidation", test_api_Patient_ThreeComponentNameAndPhoneValidation);
}

bool test_api_Cors_ValidOrigins() {
  std::string sanitized;
  std::string err;

  // Standard localhost development origin
  ASSERT_TRUE(ApiServer::validateOrigin("http://localhost:5173", sanitized, err));
  ASSERT_EQ(sanitized, "http://localhost:5173");

  // Loopback IP with custom port
  ASSERT_TRUE(ApiServer::validateOrigin("http://127.0.0.1:8080", sanitized, err));
  ASSERT_EQ(sanitized, "http://127.0.0.1:8080");

  // Production HTTPS origin with port
  ASSERT_TRUE(ApiServer::validateOrigin("https://lims.hospital.local:8443", sanitized, err));
  ASSERT_EQ(sanitized, "https://lims.hospital.local:8443");

  // Uppercase scheme / host normalization
  ASSERT_TRUE(ApiServer::validateOrigin("HTTP://MY-LAB.INTERNAL:3000", sanitized, err));
  ASSERT_EQ(sanitized, "http://my-lab.internal:3000");

  // IPv6 loopback
  ASSERT_TRUE(ApiServer::validateOrigin("http://[::1]:5173", sanitized, err));
  ASSERT_EQ(sanitized, "http://[::1]:5173");

  // Special wildcards and null
  ASSERT_TRUE(ApiServer::validateOrigin("*", sanitized, err));
  ASSERT_EQ(sanitized, "*");
  ASSERT_TRUE(ApiServer::validateOrigin("null", sanitized, err));
  ASSERT_EQ(sanitized, "null");

  return true;
}

bool test_api_Cors_InvalidSchemes() {
  std::string sanitized;
  std::string err;

  ASSERT_FALSE(ApiServer::validateOrigin("ftp://localhost:5173", sanitized, err));
  ASSERT_FALSE(ApiServer::validateOrigin("javascript:alert(1)", sanitized, err));
  ASSERT_FALSE(ApiServer::validateOrigin("data:text/html,test", sanitized, err));
  ASSERT_FALSE(ApiServer::validateOrigin("file:///C:/path", sanitized, err));
  return true;
}

bool test_api_Cors_RejectsPathsQueriesFragments() {
  std::string sanitized;
  std::string err;

  // RFC 6454: Origins must not contain paths, queries, or fragments
  ASSERT_FALSE(ApiServer::validateOrigin("http://localhost:5173/api", sanitized, err));
  ASSERT_FALSE(ApiServer::validateOrigin("http://localhost:5173/", sanitized, err));
  ASSERT_FALSE(ApiServer::validateOrigin("http://localhost:5173?token=secret", sanitized, err));
  ASSERT_FALSE(ApiServer::validateOrigin("http://localhost:5173#anchor", sanitized, err));
  return true;
}

bool test_api_Cors_RejectsCredentials() {
  std::string sanitized;
  std::string err;

  // RFC 6454: Origins must not contain user credentials
  ASSERT_FALSE(ApiServer::validateOrigin("http://admin:secret@localhost:5173", sanitized, err));
  ASSERT_FALSE(ApiServer::validateOrigin("http://user@hospital.local", sanitized, err));
  return true;
}

bool test_api_Cors_RejectsMalformedAndControlChars() {
  std::string sanitized;
  std::string err;

  // Empty or whitespace
  ASSERT_FALSE(ApiServer::validateOrigin("", sanitized, err));
  ASSERT_FALSE(ApiServer::validateOrigin("   ", sanitized, err));

  // Missing scheme delimiter
  ASSERT_FALSE(ApiServer::validateOrigin("localhost:5173", sanitized, err));
  ASSERT_FALSE(ApiServer::validateOrigin("http:localhost", sanitized, err));

  // Port invalid or out of range
  ASSERT_FALSE(ApiServer::validateOrigin("http://localhost:abc", sanitized, err));
  ASSERT_FALSE(ApiServer::validateOrigin("http://localhost:0", sanitized, err));
  ASSERT_FALSE(ApiServer::validateOrigin("http://localhost:70000", sanitized, err));

  // HTTP response splitting attempt (CR/LF)
  ASSERT_FALSE(ApiServer::validateOrigin("http://localhost:5173\r\nX-Injected: Bad", sanitized, err));
  return true;
}

bool test_api_Cors_PrecedenceAndFallback() {
#ifdef _WIN32
  // Helper to set and unset environment variables
  auto setEnv = [](const char *name, const char *val) {
    _putenv_s(name, val);
  };
  auto unsetEnv = [](const char *name) {
    _putenv_s(name, "");
  };

  // Case 1: Both set -> ISISLAB_CORS_ORIGIN takes precedence
  setEnv("ISISLAB_CORS_ORIGIN", "https://isislab-preferred.local:443");
  setEnv("OPENSYLAB_CORS_ORIGIN", "http://opensylab-fallback.local:8080");
  {
    ApiServer server(nullptr, 8080);
    ASSERT_EQ(server.getCorsOrigin(), "https://isislab-preferred.local:443");
  }

  // Case 2: Only legacy key set -> falls back to OPENSYLAB_CORS_ORIGIN
  unsetEnv("ISISLAB_CORS_ORIGIN");
  setEnv("OPENSYLAB_CORS_ORIGIN", "http://opensylab-fallback.local:8080");
  {
    ApiServer server(nullptr, 8080);
    ASSERT_EQ(server.getCorsOrigin(), "http://opensylab-fallback.local:8080");
  }

  // Case 3: Neither set in development -> defaults to http://localhost:5173
  unsetEnv("ISISLAB_CORS_ORIGIN");
  unsetEnv("OPENSYLAB_CORS_ORIGIN");
  unsetEnv("ISISLAB_ENV");
  unsetEnv("OPENSYLAB_ENV");
  {
    ApiServer server(nullptr, 8080);
    ASSERT_EQ(server.getCorsOrigin(), "http://localhost:5173");
  }

  // Case 4: Neither set in production -> defaults to http://localhost (port 80)
  setEnv("ISISLAB_ENV", "production");
  {
    ApiServer server(nullptr, 8080);
    ASSERT_EQ(server.getCorsOrigin(), "http://localhost");
  }

  // Case 5: Invalid origin in production -> falls back to http://localhost
  setEnv("ISISLAB_CORS_ORIGIN", "http://evil.com/path_not_allowed");
  {
    ApiServer server(nullptr, 8080);
    ASSERT_EQ(server.getCorsOrigin(), "http://localhost");
  }

  // Case 6: Explicit origin in production overrides production default
  setEnv("ISISLAB_CORS_ORIGIN", "https://lims.hospital.local:8443");
  {
    ApiServer server(nullptr, 8080);
    ASSERT_EQ(server.getCorsOrigin(), "https://lims.hospital.local:8443");
  }

  unsetEnv("ISISLAB_ENV");
  unsetEnv("ISISLAB_CORS_ORIGIN");
  unsetEnv("OPENSYLAB_CORS_ORIGIN");
#endif
  return true;
}

bool test_api_Jwt_DefaultIssuerIsIsislab() {
  auth::JwtAuth::JwtConfig cfg;
  cfg.secret = "0123456789abcdef0123456789abcdef";
  ASSERT_EQ(cfg.issuer, "isislab");

  auth::JwtAuth auth(cfg);
  const std::string token = auth.generateToken(1, "admin", "ADMIN");
  const auto payload = auth.validateToken(token);
  ASSERT_TRUE(payload.has_value());
  ASSERT_EQ(payload->issuer, "isislab");
  ASSERT_EQ(payload->username, "admin");
  ASSERT_EQ(payload->role, "ADMIN");
  return true;
}

bool test_api_Jwt_AcceptsMigrationIssuers() {
  // 1. Legacy token generated with opensylab issuer
  auth::JwtAuth::JwtConfig legacyCfg;
  legacyCfg.secret = "0123456789abcdef0123456789abcdef";
  legacyCfg.issuer = "opensylab";
  auth::JwtAuth legacyAuth(legacyCfg);
  const std::string legacyToken = legacyAuth.generateToken(42, "legacy_doc", "OPERATOR");

  // 2. Modern server with default isislab issuer
  auth::JwtAuth::JwtConfig modernCfg;
  modernCfg.secret = "0123456789abcdef0123456789abcdef";
  auth::JwtAuth modernAuth(modernCfg);

  // Modern server must accept legacy token during migration window
  const auto verifiedLegacy = modernAuth.validateToken(legacyToken);
  ASSERT_TRUE(verifiedLegacy.has_value());
  ASSERT_EQ(verifiedLegacy->issuer, "opensylab");
  ASSERT_EQ(verifiedLegacy->userId, 42);
  ASSERT_EQ(verifiedLegacy->username, "legacy_doc");

  // 3. Modern server must also accept modern isislab token
  const std::string modernToken = modernAuth.generateToken(43, "modern_doc", "OPERATOR");
  const auto verifiedModern = modernAuth.validateToken(modernToken);
  ASSERT_TRUE(verifiedModern.has_value());
  ASSERT_EQ(verifiedModern->issuer, "isislab");
  ASSERT_EQ(verifiedModern->userId, 43);
  ASSERT_EQ(verifiedModern->username, "modern_doc");

  return true;
}

bool test_api_Jwt_RejectsUntrustedIssuer() {
  // Token generated with unauthorized rogue issuer
  auth::JwtAuth::JwtConfig rogueCfg;
  rogueCfg.secret = "0123456789abcdef0123456789abcdef";
  rogueCfg.issuer = "untrusted_third_party";
  auth::JwtAuth rogueAuth(rogueCfg);
  const std::string rogueToken = rogueAuth.generateToken(99, "rogue_user", "ADMIN");

  // Modern server with default accepted issuers
  auth::JwtAuth::JwtConfig modernCfg;
  modernCfg.secret = "0123456789abcdef0123456789abcdef";
  auth::JwtAuth modernAuth(modernCfg);

  // Must reject untrusted issuer even with valid HMAC signature
  const auto result = modernAuth.validateToken(rogueToken);
  ASSERT_FALSE(result.has_value());

  return true;
}

bool test_api_Jwt_ConfigurableIssuer() {
  // Custom hospital enterprise federation issuer
  auth::JwtAuth::JwtConfig customCfg;
  customCfg.secret = "0123456789abcdef0123456789abcdef";
  customCfg.issuer = "cairo_central_hospital";
  customCfg.acceptedIssuers = {"cairo_central_hospital"};

  auth::JwtAuth customAuth(customCfg);
  const std::string token = customAuth.generateToken(10, "hospital_director", "ADMIN");
  const auto payload = customAuth.validateToken(token);
  ASSERT_TRUE(payload.has_value());
  ASSERT_EQ(payload->issuer, "cairo_central_hospital");

  // Old opensylab token rejected when custom acceptedIssuers restricts it
  auth::JwtAuth::JwtConfig legacyCfg;
  legacyCfg.secret = "0123456789abcdef0123456789abcdef";
  legacyCfg.issuer = "opensylab";
  auth::JwtAuth legacyAuth(legacyCfg);
  const std::string legacyToken = legacyAuth.generateToken(11, "legacy_user", "OPERATOR");

  ASSERT_FALSE(customAuth.validateToken(legacyToken).has_value());
  return true;
}

bool test_api_Catalog_Pricing_AdminUpdateAndValidation() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey("adminkey-000000000000000000000000", true, "ADMIN"));
  ASSERT_TRUE(db->upsertApiKey("operatorkey-000000000000000000000000", true, "OPERATOR"));

  // 1. Create a test definition with price
  core::TestDefinition td("CBC", "صورة دم كاملة", "Complete Blood Count", "CBC", "Hematology", "Hematology");
  td.setPrice(150.0);
  td.setSpecimenType("Whole Blood");
  td.setContainer("EDTA");
  ASSERT_TRUE(db->createTestDefinition(td, "admin"));

  ApiRouter router(db);

  // 2. Query test definition and check price is returned
  ApiRequest getReq;
  getReq.method = "GET";
  getReq.path = "/api/v1/catalog/tests";
  getReq.headers["x-api-key"] = "operatorkey-000000000000000000000000";
  ApiResponse getRes = router.handleRequest(getReq);
  ASSERT_EQ(getRes.status, 200);
  ASSERT_TRUE(getRes.body.find("\"price\":150") != std::string::npos);

  // 3. Unauthorized operator attempt to update price -> 403 Forbidden
  ApiRequest opPutReq;
  opPutReq.method = "PUT";
  opPutReq.path = "/api/v1/catalog/tests/1";
  opPutReq.headers["x-api-key"] = "operatorkey-000000000000000000000000";
  opPutReq.headers["content-type"] = "application/json";
  opPutReq.body = "{\"price\":\"200.0\"}";
  ApiResponse opPutRes = router.handleRequest(opPutReq);
  ASSERT_EQ(opPutRes.status, 403);

  // 4. Admin attempt to set negative price -> 400 Validation Error
  ApiRequest negPutReq;
  negPutReq.method = "PUT";
  negPutReq.path = "/api/v1/catalog/tests/1";
  negPutReq.headers["x-api-key"] = "adminkey-000000000000000000000000";
  negPutReq.headers["content-type"] = "application/json";
  negPutReq.body = "{\"price\":\"-50.0\"}";
  ApiResponse negPutRes = router.handleRequest(negPutReq);
  ASSERT_EQ(negPutRes.status, 400);

  // 5. Admin updates price to 220.0 -> 200 Success
  ApiRequest adminPutReq;
  adminPutReq.method = "PUT";
  adminPutReq.path = "/api/v1/catalog/tests/1";
  adminPutReq.headers["x-api-key"] = "adminkey-000000000000000000000000";
  adminPutReq.headers["content-type"] = "application/json";
  adminPutReq.body = "{\"price\":\"220.0\"}";
  ApiResponse adminPutRes = router.handleRequest(adminPutReq);
  ASSERT_EQ(adminPutRes.status, 200);

  // 6. Verify updated price persists in database
  auto updatedDef = db->getTestDefinition(1);
  ASSERT_TRUE(updatedDef != nullptr);
  ASSERT_EQ(updatedDef->getPrice(), 220.0);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_Catalog_OrderPriceSnapshot_Immutability() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey("adminkey-000000000000000000000000", true, "ADMIN"));

  // 1. Create catalog test definition with initial price = 300.0
  core::TestDefinition td("LIPID", "تحليل دهون", "Lipid Profile", "LIPID", "Biochemistry", "Biochemistry");
  td.setPrice(300.0);
  ASSERT_TRUE(db->createTestDefinition(td, "admin"));

  // 2. Create sample and order with the test
  core::Sample sample("SMP-999", "P-999");
  ASSERT_TRUE(db->createSample(sample, "admin"));

  core::Order order("ORD-999", "SMP-999", "LIPID");
  order.setTestDefinitionId(1);
  order.setPrice(300.0);
  order.setRequestedBy("Dr. Fawzy");
  ASSERT_TRUE(db->createOrder(order, "admin"));

  // 3. Admin modifies catalog price later to 450.0
  ApiRouter router(db);
  ApiRequest putReq;
  putReq.method = "PUT";
  putReq.path = "/api/v1/catalog/tests/1";
  putReq.headers["x-api-key"] = "adminkey-000000000000000000000000";
  putReq.headers["content-type"] = "application/json";
  putReq.body = "{\"price\":\"450.0\"}";
  ApiResponse putRes = router.handleRequest(putReq);
  ASSERT_EQ(putRes.status, 200);

  // 4. Historical order must remain unchanged with snapshot price = 300.0
  auto histOrder = db->getOrderByOrderId("ORD-999");
  ASSERT_TRUE(histOrder != nullptr);
  ASSERT_EQ(histOrder->getPrice(), 300.0);
  ASSERT_EQ(histOrder->getNetPrice(), 300.0);

  // Catalog test definition has the new price 450.0
  auto catDef = db->getTestDefinition(1);
  ASSERT_TRUE(catDef != nullptr);
  ASSERT_EQ(catDef->getPrice(), 450.0);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

bool test_api_Patient_ThreeComponentNameAndPhoneValidation() {
  std::string dbPath = uniqueDbPath();
  auto db = std::make_shared<Database>(dbPath);
  ASSERT_TRUE(db->open());
  ASSERT_TRUE(db->initializeSchema());
  ASSERT_TRUE(db->upsertApiKey("adminkey-000000000000000000000000", true, "ADMIN"));

  ApiRouter router(db);

  // 1. Two-component name rejected (fails 3-component rule)
  ApiRequest twoPartReq;
  twoPartReq.method = "POST";
  twoPartReq.path = "/api/v1/patients";
  twoPartReq.headers["x-api-key"] = "adminkey-000000000000000000000000";
  twoPartReq.headers["content-type"] = "application/json";
  twoPartReq.body = "{\"patient_id\":\"P-101\",\"name_ar\":\"محمد علي\",\"phone\":\"01012345678\"}";
  ApiResponse twoPartRes = router.handleRequest(twoPartReq);
  ASSERT_EQ(twoPartRes.status, 400);
  ASSERT_TRUE(twoPartRes.body.find("three name components") != std::string::npos);

  // 2. Missing phone rejected
  ApiRequest noPhoneReq;
  noPhoneReq.method = "POST";
  noPhoneReq.path = "/api/v1/patients";
  noPhoneReq.headers["x-api-key"] = "adminkey-000000000000000000000000";
  noPhoneReq.headers["content-type"] = "application/json";
  noPhoneReq.body = "{\"patient_id\":\"P-102\",\"name_ar\":\"محمد علي حسن\",\"phone\":\"\"}";
  ApiResponse noPhoneRes = router.handleRequest(noPhoneReq);
  ASSERT_EQ(noPhoneRes.status, 400);
  ASSERT_TRUE(noPhoneRes.body.find("telephone number") != std::string::npos);

  // 3. Valid 3-component name + phone succeeds
  ApiRequest validReq;
  validReq.method = "POST";
  validReq.path = "/api/v1/patients";
  validReq.headers["x-api-key"] = "adminkey-000000000000000000000000";
  validReq.headers["content-type"] = "application/json";
  validReq.body = "{\"patient_id\":\"P-103\",\"name_ar\":\"أحمد محمود إبراهيم\",\"name_en\":\"Ahmed Mahmoud Ibrahim\",\"phone\":\"01098765432\"}";
  ApiResponse validRes = router.handleRequest(validReq);
  ASSERT_EQ(validRes.status, 201);
  ASSERT_TRUE(validRes.body.find("\"status\":\"success\"") != std::string::npos);
  ASSERT_TRUE(validRes.body.find("\"patient_id\":\"P-103\"") != std::string::npos);

  // 4. Match search by phone detects candidate
  ApiRequest matchReq;
  matchReq.method = "GET";
  matchReq.path = "/api/v1/patients/match?phone=01098765432";
  matchReq.headers["x-api-key"] = "adminkey-000000000000000000000000";
  ApiResponse matchRes = router.handleRequest(matchReq);
  ASSERT_EQ(matchRes.status, 200);
  ASSERT_TRUE(matchRes.body.find("\"patient_id\":\"P-103\"") != std::string::npos);
  ASSERT_TRUE(matchRes.body.find("\"match_type\":\"PHONE_MATCH\"") != std::string::npos ||
              matchRes.body.find("\"match_type\":\"EXACT_MATCH\"") != std::string::npos);

  db->close();
  std::remove(dbPath.c_str());
  return true;
}

