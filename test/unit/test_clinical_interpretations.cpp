/**
 * @file test_clinical_interpretations.cpp
 * @brief Comprehensive Unit Tests for Clinical Interpretations & Diagnostic Comments
 *        (ISO 15189:2022 clauses 7.4.1.1, 7.4.1.2, 7.4.1.7, 7.4.1.8, 5.3.3)
 */

#include "core/ClinicalInterpretation.h"
#include "core/ClinicalInterpretationVersion.h"
#include "core/InterpretationTemplate.h"
#include "core/Order.h"
#include "core/Patient.h"
#include "core/Sample.h"
#include "core/User.h"
#include "db/Database.h"
#include "test_macros.h"

#include <cstdio>
#include <cstdlib>
#include <ctime>
#include <sstream>
#include <sqlite3.h>

using namespace opensylab::core;
using namespace opensylab::db;

namespace {

std::string uniqueDbPath() {
  std::ostringstream ss;
  ss << "test_clin_interp_" << std::rand() << "_" << std::time(nullptr) << ".db";
  return ss.str();
}

int setupOrder(Database &db, const std::string &orderIdStr = "ORD-TEST-001") {
  Patient patient("PAT-TEST-001", "أحمد محمود", "Ahmed Mahmoud");
  patient.setSex(Patient::Sex::MALE);
  db.createPatient(patient);

  Sample sample("SMP-TEST-001", "PAT-TEST-001");
  sample.setDescription("EDTA Whole Blood");
  sample.setStatus(Sample::Status::RECEIVED);
  db.createSample(sample);

  Order order(orderIdStr, "SMP-TEST-001", "CBC");
  order.setStatus(Order::Status::REQUESTED);
  db.createOrder(order);

  auto saved = db.getOrderByOrderId(orderIdStr);
  return saved ? saved->getId() : 0;
}

} // namespace

// 1. Schema & Migration 25 Baseline Test
bool test_clin_interp_Migration25Schema() {
  const std::string dbPath = uniqueDbPath();
  {
    Database db(dbPath);
    ASSERT_TRUE(db.open());
    ASSERT_TRUE(db.initializeSchema());

    ASSERT_TRUE(db.getCurrentSchemaVersion() >= 25);

    // Verify pre-seeded clinical templates exist and are APPROVED
    auto templates = db.getInterpretationTemplates();
    ASSERT_TRUE(templates.size() >= 3);

    auto cbcTpl = db.getInterpretationTemplateByCode("CBC_MICRO_ANEMIA");
    ASSERT_NOT_NULL(cbcTpl);
    ASSERT_EQ(cbcTpl->getStatus(), InterpretationTemplate::Status::APPROVED);
    ASSERT_TRUE(cbcTpl->isActive());
    ASSERT_FALSE(cbcTpl->getClinicalReference().empty());
    ASSERT_FALSE(cbcTpl->getReviewedByClinician().empty());
    ASSERT_FALSE(cbcTpl->getTemplateEn().empty());
    ASSERT_FALSE(cbcTpl->getTemplateAr().empty());

    db.close();
  }
  std::remove(dbPath.c_str());
  return true;
}

// 2. Draft Lifecycle & Version History Progression
bool test_clin_interp_DraftProgression() {
  const std::string dbPath = uniqueDbPath();
  {
    Database db(dbPath);
    ASSERT_TRUE(db.open());
    ASSERT_TRUE(db.initializeSchema());

    const int orderDbId = setupOrder(db, "ORD-CLIN-001");
    ASSERT_TRUE(orderDbId > 0);

    // Initial draft creation
    ClinicalInterpretation interp("INTERP-ORD-001", orderDbId, "labtech_nour");
    ClinicalInterpretationVersion draft1(
        "INTERP-ORD-001", 1, ClinicalInterpretationVersion::Status::DRAFT,
        "labtech_nour", "Nour El-Din (Lab Tech)");
    draft1.setCategory(ClinicalInterpretationVersion::Category::DIAGNOSTIC_SUMMARY);
    draft1.setSummaryTextEn("Initial observation: microcytic hypochromic red cells.");
    draft1.setSummaryTextAr("ملاحظة أولية: خلايا حمراء ناقصة الصباغ وصغيرة الحجم.");
    draft1.setSourceTemplateCode("CBC_MICRO_ANEMIA");
    draft1.setSourceTemplateVersion(1);

    int interpDbId = 0;
    ASSERT_TRUE(db.createClinicalInterpretation(interp, draft1, interpDbId));
    ASSERT_TRUE(interpDbId > 0);

    // Fetch parent
    auto fetched = db.getClinicalInterpretation(orderDbId);
    ASSERT_NOT_NULL(fetched);
    ASSERT_EQ(fetched->getCurrentVersion(), 1);
    ASSERT_EQ(fetched->getStatus(), ClinicalInterpretation::Status::DRAFT);
    ASSERT_TRUE(fetched->hasLatestVersion());
    ASSERT_EQ(fetched->getLatestVersion().getVersionNumber(), 1);
    ASSERT_EQ(fetched->getLatestVersion().getSummaryTextEn(),
              "Initial observation: microcytic hypochromic red cells.");

    // Update draft (saves next version snapshot without mutating version 1)
    ClinicalInterpretationVersion draft2(
        "INTERP-ORD-001", 2, ClinicalInterpretationVersion::Status::DRAFT,
        "labtech_nour", "Nour El-Din (Lab Tech)");
    draft2.setCategory(ClinicalInterpretationVersion::Category::DIAGNOSTIC_SUMMARY);
    draft2.setSummaryTextEn("Updated: Marked microcytic hypochromic anemia with moderate anisopoikilocytosis.");
    draft2.setSummaryTextAr("تحديث: أنيميا ملحوظة صغيرة الكريات ناقصة الصباغ مع تفاوت معتدل بحجم وشكل الكريات.");
    draft2.setRecommendationsEn("Recommend serum ferritin.");
    draft2.setRecommendationsAr("ينصح بقياس مخزون الحديد في المصل.");

    ASSERT_TRUE(db.saveClinicalInterpretationDraft("INTERP-ORD-001", draft2, "labtech_nour"));

    // Verify parent advanced to version 2
    auto fetched2 = db.getClinicalInterpretationById("INTERP-ORD-001");
    ASSERT_NOT_NULL(fetched2);
    ASSERT_EQ(fetched2->getCurrentVersion(), 2);
    ASSERT_EQ(fetched2->getStatus(), ClinicalInterpretation::Status::DRAFT);
    ASSERT_EQ(fetched2->getLatestVersion().getSummaryTextEn(),
              "Updated: Marked microcytic hypochromic anemia with moderate anisopoikilocytosis.");

    // Verify version history contains 2 distinct snapshots
    auto versions = db.getClinicalInterpretationVersions("INTERP-ORD-001");
    ASSERT_EQ(versions.size(), 2);
    ASSERT_EQ(versions[0].getVersionNumber(), 1);
    ASSERT_EQ(versions[0].getSummaryTextEn(), "Initial observation: microcytic hypochromic red cells.");
    ASSERT_EQ(versions[1].getVersionNumber(), 2);
    ASSERT_EQ(versions[1].getSummaryTextEn(), "Updated: Marked microcytic hypochromic anemia with moderate anisopoikilocytosis.");

    db.close();
  }
  std::remove(dbPath.c_str());
  return true;
}

// 3. Database Triggers Enforce Version Immutability (Abort on direct UPDATE/DELETE)
bool test_clin_interp_ImmutabilityTriggers() {
  const std::string dbPath = uniqueDbPath();
  {
    Database db(dbPath);
    ASSERT_TRUE(db.open());
    ASSERT_TRUE(db.initializeSchema());

    const int orderDbId = setupOrder(db, "ORD-TRIG-001");
    ClinicalInterpretation interp("INTERP-TRIG-001", orderDbId, "labtech1");
    ClinicalInterpretationVersion draft(
        "INTERP-TRIG-001", 1, ClinicalInterpretationVersion::Status::DRAFT,
        "labtech1", "Lab Tech");
    draft.setSummaryTextEn("Original text");
    int outId = 0;
    ASSERT_TRUE(db.createClinicalInterpretation(interp, draft, outId));
    db.close();
  }

  // Open raw SQLite connection and attempt direct UPDATE
  sqlite3 *rawDb = nullptr;
  ASSERT_EQ(sqlite3_open(dbPath.c_str(), &rawDb), SQLITE_OK);

  char *errMsg = nullptr;
  int rcUpdate = sqlite3_exec(
      rawDb,
      "UPDATE clinical_interpretation_versions SET summary_text_en = 'TAMPERED' WHERE interpretation_id = 'INTERP-TRIG-001';",
      nullptr, nullptr, &errMsg);
  ASSERT_NE(rcUpdate, SQLITE_OK); // Must fail due to trg_clin_interp_versions_no_update
  sqlite3_free(errMsg);
  errMsg = nullptr;

  // Attempt direct DELETE
  int rcDelete = sqlite3_exec(
      rawDb,
      "DELETE FROM clinical_interpretation_versions WHERE interpretation_id = 'INTERP-TRIG-001';",
      nullptr, nullptr, &errMsg);
  ASSERT_NE(rcDelete, SQLITE_OK); // Must fail due to trg_clin_interp_versions_no_delete
  sqlite3_free(errMsg);

  sqlite3_close(rawDb);
  std::remove(dbPath.c_str());
  return true;
}

// 4. Clinical Signing Authority (ISO 15189 clause 5.3.3)
bool test_clin_interp_ClinicalSigningAuthority() {
  const std::string dbPath = uniqueDbPath();
  {
    Database db(dbPath);
    ASSERT_TRUE(db.open());
    ASSERT_TRUE(db.initializeSchema());

    const int orderDbId = setupOrder(db, "ORD-SIGN-001");

    // Create unauthorized technician user (can_sign_clinical_reports = 0)
    User tech("tech_nour", User::hashPassword("pass123"), User::Role::OPERATOR);
    tech.setFullName("Nour Tech");
    tech.setCanSignClinicalReports(false);
    tech.setClinicalTitle("");
    ASSERT_TRUE(db.createUser(tech, "admin"));

    // Create authorized clinical doctor (can_sign_clinical_reports = 1)
    User doctor("dr_tariq", User::hashPassword("pass123"), User::Role::OPERATOR);
    doctor.setFullName("Prof. Dr. Tariq Mansour");
    doctor.setCanSignClinicalReports(true);
    doctor.setClinicalTitle("Consultant Hematopathologist");
    ASSERT_TRUE(db.createUser(doctor, "admin"));

    // Create draft
    ClinicalInterpretation interp("INTERP-SIGN-001", orderDbId, "tech_nour");
    ClinicalInterpretationVersion draft(
        "INTERP-SIGN-001", 1, ClinicalInterpretationVersion::Status::DRAFT,
        "tech_nour", "Nour Tech");
    draft.setSummaryTextEn("Severe microcytic anemia with Hb 7.2 g/dL.");
    draft.setSummaryTextAr("أنيميا شديدة صغيرة الكريات مع هيموجلوبين 7.2 جم/ديسيلتر.");
    int outId = 0;
    ASSERT_TRUE(db.createClinicalInterpretation(interp, draft, outId));

    // 1. Unauthorized sign attempt by technician must fail
    bool signByTech = db.signClinicalInterpretation(
        "INTERP-SIGN-001", "tech_nour", "Nour Tech", "Technician");
    ASSERT_FALSE(signByTech);

    // 2. Sign attempt with missing clinical title must fail
    bool signWithoutTitle = db.signClinicalInterpretation(
        "INTERP-SIGN-001", "dr_tariq", "Dr. Tariq", "   ");
    ASSERT_FALSE(signWithoutTitle);

    // 3. Authorized sign by clinical consultant succeeds
    bool signByDoc = db.signClinicalInterpretation(
        "INTERP-SIGN-001", "dr_tariq", "Prof. Dr. Tariq Mansour",
        "Consultant Hematopathologist");
    ASSERT_TRUE(signByDoc);

    // Verify parent is FINAL_SIGNED and version is 2
    auto finalInterp = db.getClinicalInterpretationById("INTERP-SIGN-001");
    ASSERT_NOT_NULL(finalInterp);
    ASSERT_EQ(finalInterp->getStatus(), ClinicalInterpretation::Status::FINAL_SIGNED);
    ASSERT_EQ(finalInterp->getCurrentVersion(), 2);
    ASSERT_TRUE(finalInterp->hasLatestVersion());
    ASSERT_EQ(finalInterp->getLatestVersion().getStatus(), ClinicalInterpretationVersion::Status::FINAL_SIGNED);
    ASSERT_EQ(finalInterp->getLatestVersion().getSignedByUsername(), "dr_tariq");
    ASSERT_EQ(finalInterp->getLatestVersion().getSignedByTitle(), "Consultant Hematopathologist");
    ASSERT_TRUE(finalInterp->getLatestVersion().getSignedAt() > 0);

    // 4. Attempting to save draft on finalized interpretation must fail
    ClinicalInterpretationVersion illegalDraft(
        "INTERP-SIGN-001", 3, ClinicalInterpretationVersion::Status::DRAFT,
        "tech_nour", "Nour Tech");
    illegalDraft.setSummaryTextEn("Attempt to modify final report as draft");
    ASSERT_FALSE(db.saveClinicalInterpretationDraft("INTERP-SIGN-001", illegalDraft, "tech_nour"));

    db.close();
  }
  std::remove(dbPath.c_str());
  return true;
}

// 5. Clinical Amendment Workflow (ISO 15189 clause 7.4.1.8)
bool test_clin_interp_AmendmentWorkflow() {
  const std::string dbPath = uniqueDbPath();
  {
    Database db(dbPath);
    ASSERT_TRUE(db.open());
    ASSERT_TRUE(db.initializeSchema());

    const int orderDbId = setupOrder(db, "ORD-AMEND-001");

    User doctor("dr_mona", User::hashPassword("pass123"), User::Role::OPERATOR);
    doctor.setFullName("Dr. Mona Zaki");
    doctor.setCanSignClinicalReports(true);
    doctor.setClinicalTitle("Consultant Clinical Biochemist");
    ASSERT_TRUE(db.createUser(doctor, "admin"));

    // Create & finalize initial report
    ClinicalInterpretation interp("INTERP-AMEND-001", orderDbId, "dr_mona");
    ClinicalInterpretationVersion draft(
        "INTERP-AMEND-001", 1, ClinicalInterpretationVersion::Status::DRAFT,
        "dr_mona", "Dr. Mona Zaki");
    draft.setSummaryTextEn("Fasting plasma glucose elevated at 145 mg/dL.");
    draft.setSummaryTextAr("سكر صائم مرتفع 145 مجم/ديسيلتر.");
    int outId = 0;
    ASSERT_TRUE(db.createClinicalInterpretation(interp, draft, outId));
    ASSERT_TRUE(db.signClinicalInterpretation(
        "INTERP-AMEND-001", "dr_mona", "Dr. Mona Zaki", "Consultant Clinical Biochemist"));

    // Attempt amendment with empty reason -> MUST FAIL (mandatory under ISO 15189)
    ClinicalInterpretationVersion amendDraft;
    amendDraft.setSummaryTextEn("Corrected glucose evaluation after repeat testing.");
    amendDraft.setSummaryTextAr("تصحيح تقييم السكر بعد إعادة الاختبار.");
    bool amendNoReason = db.amendClinicalInterpretation(
        "INTERP-AMEND-001", amendDraft, "   ",
        "dr_mona", "Dr. Mona Zaki", "Consultant Clinical Biochemist");
    ASSERT_FALSE(amendNoReason);

    // Valid amendment with explicit medical reason
    const std::string validReason = "Repeat test performed with standard hexokinase method; revised clinical classification.";
    bool amendOk = db.amendClinicalInterpretation(
        "INTERP-AMEND-001", amendDraft, validReason,
        "dr_mona", "Dr. Mona Zaki", "Consultant Clinical Biochemist");
    ASSERT_TRUE(amendOk);

    // Verify parent status is AMENDED and version is 3
    auto amendedInterp = db.getClinicalInterpretationById("INTERP-AMEND-001");
    ASSERT_NOT_NULL(amendedInterp);
    ASSERT_EQ(amendedInterp->getStatus(), ClinicalInterpretation::Status::AMENDED);
    ASSERT_EQ(amendedInterp->getCurrentVersion(), 3);
    ASSERT_TRUE(amendedInterp->hasLatestVersion());
    ASSERT_EQ(amendedInterp->getLatestVersion().getStatus(), ClinicalInterpretationVersion::Status::AMENDED);
    ASSERT_EQ(amendedInterp->getLatestVersion().getAmendmentReason(), validReason);
    ASSERT_EQ(amendedInterp->getLatestVersion().getSignedByUsername(), "dr_mona");

    // Verify full audit log chain remains intact
    std::string brokenAt;
    ASSERT_TRUE(db.verifyAuditChain(brokenAt));

    db.close();
  }
  std::remove(dbPath.c_str());
  return true;
}

// 6. Template Library Governance
bool test_clin_interp_TemplateGovernance() {
  const std::string dbPath = uniqueDbPath();
  {
    Database db(dbPath);
    ASSERT_TRUE(db.open());
    ASSERT_TRUE(db.initializeSchema());

    // 1. Attempt to add an APPROVED template without clinical reference -> MUST FAIL
    InterpretationTemplate badTpl("TPL-ERR-1", "Immunology", "Thyroiditis Pattern", "نمط التهاب الغدة الدرقية");
    badTpl.setTemplateEn("Elevated anti-TPO antibodies.");
    badTpl.setTemplateAr("ارتفاع الأجسام المضادة anti-TPO.");
    badTpl.setStatus(InterpretationTemplate::Status::APPROVED);
    badTpl.setClinicalReference(""); // Empty!
    badTpl.setReviewedByClinician("Dr. Consultant");
    int badId = 0;
    ASSERT_FALSE(db.addInterpretationTemplate(badTpl, badId));

    // 2. Add as DRAFT first without reference -> SUCCEEDS
    badTpl.setStatus(InterpretationTemplate::Status::DRAFT);
    int tplId = 0;
    ASSERT_TRUE(db.addInterpretationTemplate(badTpl, tplId));
    ASSERT_TRUE(tplId > 0);

    // 3. Update to APPROVED with clinical reference and reviewing doctor
    badTpl.setId(tplId);
    badTpl.setStatus(InterpretationTemplate::Status::APPROVED);
    badTpl.setClinicalReference("ATA Guidelines on Thyroid Disease 2023");
    badTpl.setReviewedByClinician("Prof. Dr. Tariq Mansour");
    badTpl.setIsActive(true);
    ASSERT_TRUE(db.updateInterpretationTemplate(badTpl));

    // Verify retrieval by code
    auto retrieved = db.getInterpretationTemplateByCode("TPL-ERR-1");
    ASSERT_NOT_NULL(retrieved);
    ASSERT_EQ(retrieved->getStatus(), InterpretationTemplate::Status::APPROVED);
    ASSERT_EQ(retrieved->getClinicalReference(), "ATA Guidelines on Thyroid Disease 2023");
    ASSERT_TRUE(retrieved->isActive());

    db.close();
  }
  std::remove(dbPath.c_str());
  return true;
}

void registerClinicalInterpretationTests() {
  registerTest("ClinicalInterpretations::Migration25Schema",
               test_clin_interp_Migration25Schema);
  registerTest("ClinicalInterpretations::DraftProgression",
               test_clin_interp_DraftProgression);
  registerTest("ClinicalInterpretations::ImmutabilityTriggers",
               test_clin_interp_ImmutabilityTriggers);
  registerTest("ClinicalInterpretations::ClinicalSigningAuthority",
               test_clin_interp_ClinicalSigningAuthority);
  registerTest("ClinicalInterpretations::AmendmentWorkflow",
               test_clin_interp_AmendmentWorkflow);
  registerTest("ClinicalInterpretations::TemplateGovernance",
               test_clin_interp_TemplateGovernance);
}
