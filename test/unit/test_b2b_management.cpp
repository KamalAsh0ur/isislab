#include "test_macros.h"
#include "core/B2bClient.h"
#include "db/Database.h"
#include <iostream>
#include <vector>
#include <filesystem>
#include <cmath>

using namespace opensylab;

static std::string g_tempDb = "test_b2b_temp.db";

static void cleanupDb() {
  if (std::filesystem::exists(g_tempDb)) {
    std::filesystem::remove(g_tempDb);
  }
}

static bool test_B2bClientCrud() {
  cleanupDb();
  db::Database db(g_tempDb);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());

  core::B2bClient client;
  client.setClientCode("CLINIC-999");
  client.setNameAr("عيادة الشفاء التخصصية");
  client.setNameEn("Al-Shifa Specialized Clinic");
  client.setClientType("CLINIC");
  client.setContactPerson("Dr. Tarek");
  client.setPhone("01099998888");
  client.setDefaultDiscountPct(15.0);
  client.setDefaultCommissionPct(5.0);
  client.setCreditLimit(5000.0);
  client.setPaymentTerms("NET_30");

  int outId = 0;
  ASSERT_TRUE(db.addB2bClient(client, outId, "tester"));
  ASSERT_TRUE(outId > 0);

  auto retrieved = db.getB2bClient(outId);
  ASSERT_TRUE(retrieved != nullptr);
  ASSERT_EQ(retrieved->getClientCode(), "CLINIC-999");
  ASSERT_EQ(retrieved->getNameAr(), "عيادة الشفاء التخصصية");
  ASSERT_TRUE(std::abs(retrieved->getDefaultDiscountPct() - 15.0) < 0.001);

  auto byCode = db.getB2bClientByCode("CLINIC-999");
  ASSERT_TRUE(byCode != nullptr);
  ASSERT_EQ(byCode->getId(), outId);

  // Update
  retrieved->setPhone("01011112222");
  retrieved->setDefaultDiscountPct(20.0);
  ASSERT_TRUE(db.updateB2bClient(*retrieved, "tester"));

  auto updated = db.getB2bClient(outId);
  ASSERT_TRUE(updated != nullptr);
  ASSERT_EQ(updated->getPhone(), "01011112222");
  ASSERT_TRUE(std::abs(updated->getDefaultDiscountPct() - 20.0) < 0.001);

  // List with filters
  auto clinics = db.getB2bClients("CLINIC", true);
  bool found = false;
  for (const auto &c : clinics) {
    if (c.getId() == outId) found = true;
  }
  ASSERT_TRUE(found);

  // Soft delete
  ASSERT_TRUE(db.deleteB2bClient(outId, "tester"));
  auto deleted = db.getB2bClient(outId);
  ASSERT_TRUE(deleted != nullptr);
  ASSERT_FALSE(deleted->isActive());

  db.close();
  cleanupDb();
  return true;
}

static bool test_B2bPricingRulesAndCalculation() {
  cleanupDb();
  db::Database db(g_tempDb);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());

  // 1. Create client with 10% default discount and 5% commission
  core::B2bClient client;
  client.setClientCode("HOSP-TEST");
  client.setNameAr("مستشفى الاختبار");
  client.setNameEn("Test Hospital");
  client.setClientType("HOSPITAL");
  client.setDefaultDiscountPct(10.0);
  client.setDefaultCommissionPct(5.0);

  int clientId = 0;
  ASSERT_TRUE(db.addB2bClient(client, clientId, "tester"));

  // 2. Set custom price rule for test #1 (e.g. CBC)
  core::B2bPriceRule rule;
  rule.setB2bClientId(clientId);
  rule.setItemType("TEST");
  rule.setItemId(1);
  rule.setCustomPrice(80.0); // Override price: 80 instead of standard catalog rate
  rule.setCommissionAmount(10.0); // Fixed 10 commission
  ASSERT_TRUE(db.setB2bPriceRule(rule, "tester"));

  auto rules = db.getB2bPriceRules(clientId);
  ASSERT_TRUE(!rules.empty());
  ASSERT_EQ(rules[0].getB2bClientId(), clientId);
  ASSERT_TRUE(std::abs(rules[0].getCustomPrice() - 80.0) < 0.001);

  // 3. Test calculation engine:
  // Test #1 has custom rule: 80.0 price, 10.0 commission.
  // Test #2 has no custom rule: falls back to 10% discount on catalog standard price.
  auto calc = db.calculateB2bPricing(clientId, {1, 2}, {});
  ASSERT_TRUE(calc.totalContractPrice > 0.0);
  ASSERT_TRUE(calc.totalCommissionAmount >= 10.0);

  // 4. Delete rule
  ASSERT_TRUE(db.deleteB2bPriceRule(rules[0].getId(), "tester"));
  auto rulesAfter = db.getB2bPriceRules(clientId);
  ASSERT_TRUE(rulesAfter.empty());

  db.close();
  cleanupDb();
  return true;
}

static bool test_B2bLedgerAndTransactions() {
  cleanupDb();
  db::Database db(g_tempDb);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());

  core::B2bClient client;
  client.setClientCode("DOC-DR-AHMED");
  client.setNameAr("د. أحمد خليل");
  client.setNameEn("Dr. Ahmed Khalil");
  client.setClientType("DOCTOR");
  client.setDefaultCommissionPct(10.0);

  int clientId = 0;
  ASSERT_TRUE(db.addB2bClient(client, clientId, "tester"));

  // Initial balance is 0.0
  auto c = db.getB2bClient(clientId);
  ASSERT_TRUE(std::abs(c->getCurrentBalance() - 0.0) < 0.001);

  // Accrue commission (+150.0)
  core::B2bTransaction t1;
  t1.setB2bClientId(clientId);
  t1.setTransactionType("COMMISSION_ACCRUED");
  t1.setCredit(150.0);
  t1.setNotes("Commission for Order #ORD-101");

  int t1Id = 0;
  ASSERT_TRUE(db.addB2bTransaction(t1, t1Id, "tester"));
  ASSERT_TRUE(t1Id > 0);

  c = db.getB2bClient(clientId);
  ASSERT_TRUE(std::abs(c->getCurrentBalance() - 150.0) < 0.001);

  // Pay commission out to doctor (-150.0)
  core::B2bTransaction t2;
  t2.setB2bClientId(clientId);
  t2.setTransactionType("COMMISSION_PAYOUT");
  t2.setDebit(150.0);
  t2.setPaymentMethod("CASH");
  t2.setNotes("Cash commission payout to doctor");

  int t2Id = 0;
  ASSERT_TRUE(db.addB2bTransaction(t2, t2Id, "tester"));

  c = db.getB2bClient(clientId);
  ASSERT_TRUE(std::abs(c->getCurrentBalance() - 0.0) < 0.001);

  // Check transaction history
  auto txs = db.getB2bTransactions(clientId, 0, 0, 10);
  ASSERT_EQ(txs.size(), 2u);

  db.close();
  cleanupDb();
  return true;
}

static bool test_HomeVisitBookings() {
  cleanupDb();
  db::Database db(g_tempDb);
  ASSERT_TRUE(db.open());
  ASSERT_TRUE(db.initializeSchema());

  core::HomeVisitBooking booking;
  booking.setVisitCode("HV-TEST-001");
  booking.setPatientName("Hassan Mahmoud");
  booking.setPatientPhone("01234567890");
  booking.setPatientAddress("14 Nile Corniche, Maadi, Cairo");
  booking.setLandmark("Near Grand Mall");
  booking.setScheduledDate("2026-10-25");
  booking.setScheduledTimeSlot("10:00 - 12:00");
  booking.setRequestedTests("CBC, Fasting Blood Sugar, Lipid Profile");
  booking.setAssignedPhlebotomist("Nurse Ali");
  booking.setVisitFee(100.0);
  booking.setStatus("PENDING");

  int outId = 0;
  ASSERT_TRUE(db.addHomeVisitBooking(booking, outId, "receptionist"));
  ASSERT_TRUE(outId > 0);

  auto retrieved = db.getHomeVisitBooking(outId);
  ASSERT_TRUE(retrieved != nullptr);
  ASSERT_EQ(retrieved->getVisitCode(), "HV-TEST-001");
  ASSERT_EQ(retrieved->getPatientName(), "Hassan Mahmoud");
  ASSERT_EQ(retrieved->getStatus(), "PENDING");
  ASSERT_TRUE(std::abs(retrieved->getVisitFee() - 100.0) < 0.001);

  // Update status to DISPATCHED
  retrieved->setStatus("DISPATCHED");
  ASSERT_TRUE(db.updateHomeVisitBooking(*retrieved, "supervisor"));

  auto updated = db.getHomeVisitBooking(outId);
  ASSERT_TRUE(updated != nullptr);
  ASSERT_EQ(updated->getStatus(), "DISPATCHED");

  // Filter by date
  auto list = db.getHomeVisitBookings("2026-10-25", "");
  ASSERT_EQ(list.size(), 1u);
  ASSERT_EQ(list[0].getVisitCode(), "HV-TEST-001");

  db.close();
  cleanupDb();
  return true;
}

void registerB2bManagementTests() {
  registerTest("B2bManagement::ClientCrud", test_B2bClientCrud);
  registerTest("B2bManagement::PricingRulesAndCalculation", test_B2bPricingRulesAndCalculation);
  registerTest("B2bManagement::LedgerAndTransactions", test_B2bLedgerAndTransactions);
  registerTest("B2bManagement::HomeVisitBookings", test_HomeVisitBookings);
}
