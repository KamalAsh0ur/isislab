# ISIS Lab — Operational Qualification (OQ) Protocol
## Algorithmic, Regulatory, Security & Workflow Verification under ISO 15189:2022

**Document ID:** OQ-ISISLAB-1.1.0  
**Effective Date:** 2026-10-17  
**Software:** ISIS Lab Clinical LIMS v1.1.0  
**Governing Standard:** ISO 15189:2022 §5.6 & §7.4, GAMP 5 Category 4  
**Target Architecture:** Windows MinGW64 C++17 Backend + SQLite WAL + Local Web Frontend  
**Developer:** [ISIS Lab maintainers](https://github.com/KamalAsh0ur/isislab) — Kamal Ashour ([removed])  

---

## 1. Objective & Scope

The Operational Qualification (OQ) verifies that all functional modules, clinical algorithms, statistical engines, security gates, and audit trails of **ISIS Lab v1.1.0** operate in strict accordance with functional specifications and regulatory standards.

OQ verification is executed using both manual verification protocols and the **Automated Reproducible OQ Test Suite** (`tools/run_iso15189_oq_suite.py`).

---

## 2. Operational Test Matrix

```
┌────────────────────────────────────────────────────────────────────────┐
│                   ISO 15189:2022 OPERATIONAL TEST MATRIX               │
├──────────────────┬──────────────────┬──────────────────┬───────────────┤
│ 1. SECURITY/RBAC │ 2. AUDIT TRAIL   │ 3. QC/WESTGARD   │ 4. CLINICAL   │
│ PBKDF2 / JWT     │ HMAC-SHA256 Chain│ 6 Multi-Rules    │ Delta/Ranges  │
├──────────────────┼──────────────────┼──────────────────┼───────────────┤
│ 5. ANALYZERS     │ 6. INVENTORY     │ 7. B2B PARTNERS  │ 8. RESILIENCE │
│ ASTM / HL7       │ Auto-Deduct Tube │ Custom Rates/P&L │ Backup/Restore│
└──────────────────┴──────────────────┴──────────────────┴───────────────┘
```

---

## 3. Test Protocols & Acceptance Criteria

### Test Case OQ-01: User Authentication, PBKDF2 Password Hashing & RBAC Enforcement
- **Regulatory Reference:** ISO 15189:2022 §5.6.2 (Access control and user accountability)
- **Methodology:** Test login with valid, invalid, and locked credentials. Test password hashing algorithm. Verify session invalidation upon password modification. Verify Viewer / Technician / Pathologist / Admin RBAC limits.
- **Expected Results:**
  1. Plaintext passwords never stored; hashed via PBKDF2-HMAC-SHA256 with minimum 10,000 iterations and cryptographic salt.
  2. Failed authentication returns HTTP 401 Unauthorized with generic message to prevent username enumeration.
  3. Modifying user password invalidates all prior JWT sessions by updating `password_changed_at`.
  4. Role boundaries strictly enforced: Viewer cannot create samples or results; only authorized Pathologist can clinically validate and sign diagnostic reports.
- **Acceptance Criterion:** 100% compliance; zero RBAC privilege escalations.

---

### Test Case OQ-02: Cryptographic HMAC-SHA256 Chained Audit Trail
- **Regulatory Reference:** ISO 15189:2022 §5.6.3 (Audit trail and data integrity)
- **Methodology:** Trigger CREATE, UPDATE, DELETE actions across Patient, Sample, Order, Result, and B2B tables. Verify that each write operation generates an immutable `AuditEntry` linked to the cryptographic chain.
- **Mathematical Specification:**
  $$\text{Hash}_n = \text{HMAC-SHA256}(\text{Key}, \text{Hash}_{n-1} \parallel \text{Timestamp} \parallel \text{Actor} \parallel \text{Action} \parallel \text{Entity} \parallel \text{Details})$$
- **Expected Results:**
  1. Every clinical modification produces a corresponding audit row.
  2. Sequential chain hashes verify continuously from Genesis ($\text{Hash}_0$) to the latest entry without break.
  3. Attempted direct SQL update or deletion on `audit_log` is rejected or flagged as chain tampering.
- **Acceptance Criterion:** Audit chain hash verification returns `0` breaks; tamper detection active.

---

### Test Case OQ-03: Specimen Accessioning & Thermal Barcode Generation
- **Regulatory Reference:** ISO 15189:2022 §7.2.4 (Sample identification and tracking)
- **Methodology:** Generate specimen accession numbers and render Zebra Programming Language (ZPL II) thermal roll barcodes across standard sizes (50×25mm, 50×30mm, 40×20mm, 30×15mm).
- **Expected Results:**
  1. Unique accession barcode follows pattern `SMP-YYYYMMDD-XXXX` with non-repeating sequence.
  2. ZPL code stream adheres to Zebra 203 DPI and 300 DPI specifications (`^XA ... ^FO ... ^BCN ... ^XZ`).
  3. CSS thermal print styles enforce `@page { margin: 0; }` with zero blank roll page feeds.
- **Acceptance Criterion:** Barcode decodes accurately with standard 1D/2D USB scanners; tube color indicators match test container specs.

---

### Test Case OQ-04: Clinical Reference Intervals Resolver & Limit Flagging
- **Regulatory Reference:** ISO 15189:2022 §7.3.3 (Biological reference intervals & critical limits)
- **Methodology:** Submit numeric results for Hemoglobin, Fasting Blood Glucose, Serum Potassium, and TSH across varying patient demographics (Male 35y, Female 28y, Pediatric 4y, Neonate 3d).
- **Expected Results:**
  1. System selects correct reference interval matching patient age, sex, and test definition.
  2. Flag calculation operates deterministically:
     - $V < \text{Ref Low} \implies \text{LOW (L)}$
     - $V > \text{Ref High} \implies \text{HIGH (H)}$
     - $V \le \text{Critical Low} \implies \text{CRITICAL LOW (CRIT\_L)}$
     - $V \ge \text{Critical High} \implies \text{CRITICAL HIGH (CRIT\_H)}$
     - $\text{Ref Low} \le V \le \text{Ref High} \implies \text{NORMAL (N)}$
- **Acceptance Criterion:** 100% mathematical accuracy across all standard test profiles; instant critical notification generated for critical values.

---

### Test Case OQ-05: ISO 15189 Quality Control & Westgard Multi-Rules Engine
- **Regulatory Reference:** ISO 15189:2022 §7.3.7 (Quality control and statistical evaluation)
- **Methodology:** Feed controlled QC datasets for Normal (Level 1) and Pathological (Level 2) controls into the statistical QC engine (`include/core/QualityControl.h`).
- **Mathematical Specification:**
  $$z = \frac{x_i - \bar{x}}{\text{SD}}$$
  - **Rule $1_{2s}$ (Warning):** $|z| > 2$
  - **Rule $1_{3s}$ (Rejection — Random Error):** $|z| > 3$
  - **Rule $2_{2s}$ (Rejection — Systematic Error):** 2 consecutive runs with $z > +2$ or $z < -2$
  - **Rule $R_{4s}$ (Rejection — Random Error):** Range between run $z$-scores $\ge 4.0$ across runs or levels
  - **Rule $4_{1s}$ (Rejection — Systematic Drift):** 4 consecutive runs with $z > +1$ or $z < -1$ on same side of mean
  - **Rule $10_{\bar{x}}$ (Rejection — Systematic Shift):** 10 consecutive runs on same side of mean
- **Expected Results:**
  1. Violation flags are automatically detected and logged with exact rule codes.
  2. Rejections trigger mandatory CAPA (Corrective and Preventive Action) documentation workflow before patient results for that batch can be released.
- **Acceptance Criterion:** 100% sensitivity and specificity on pre-calculated Westgard test vectors.

---

### Test Case OQ-06: Clinical Analyzer Interfacing (ASTM 1394-97 & HL7 v2)
- **Regulatory Reference:** ISO 15189:2022 §7.3.1 (Examination procedures and automated analyzers)
- **Methodology:** Transmit simulated Mindray BC-5000 and Sysmex XP-300 ASTM frame packets and HL7 ORU^R01 messages to the staging inbox.
- **Expected Results:**
  1. Serial COM / TCP frames parsed accurately (Header `H`, Patient `P`, Order `O`, Result `R`, Terminator `L`).
  2. Automatic barcode lookup matches pending patient workorders.
  3. Staged records displayed in `/analyzers` dashboard with status `STAGED` $\rightarrow$ `COMMITTED`.
- **Acceptance Criterion:** Zero packet drops; correct analyte code-to-catalog parameter translation.

---

### Test Case OQ-07: Clinical Diagnostic Comments & Versioned Amendments
- **Regulatory Reference:** ISO 15189:2022 §7.4.1 (Reporting of results and amendments)
- **Methodology:** Sign clinical diagnostic report with authorized pathologist credentials. Amend result and verify snapshot creation.
- **Expected Results:**
  1. Initial validation locks original result values and timestamps in `clinical_interpretations`.
  2. Amendment requires explicit clinical reason (`amendment_reason`) and pathologist authorization.
  3. Prior versions preserved in immutable version snapshot table (`clinical_interpretation_versions`).
  4. Direct SQL `UPDATE` or `DELETE` blocked by database triggers `trg_clin_interp_versions_no_update` and `trg_clin_interp_versions_no_delete`.
- **Acceptance Criterion:** Original diagnostic record fully traceable; immutable audit trail entry generated for each amendment.

---

### Test Case OQ-08: Automated Consumables & Tube Deduction from Inventory
- **Regulatory Reference:** ISO 15189:2022 §5.6.4 (Inventory management and consumables accountability)
- **Methodology:** Create clinical orders containing CBC, Glucose, Coagulation (PT/INR), and Routine Urine.
- **Expected Results:**
  1. CBC orders decrement purple EDTA tube quantity by 1 in `inventory_items`.
  2. Glucose orders decrement gray Fluoride tube quantity by 1.
  3. PT/INR orders decrement blue Citrate tube quantity by 1.
  4. Urine orders decrement universal specimen container quantity by 1.
  5. Audit entry logged under `EntityType::INVENTORY`.
- **Acceptance Criterion:** Exact single-unit decrement per sample container; inventory depletion warnings triggered when below reorder level.

---

### Test Case OQ-09: Enterprise B2B Institutional Client Management & Pricing Matrix
- **Regulatory Reference:** ISO 15189:2022 §5.3.1 (Service agreements and financial accountability)
- **Methodology:** Configure multi-tier clients (Hospital partner, Clinic, Referring doctor). Define custom pricing overrides and referral commission rules. Create order under B2B client.
- **Expected Results:**
  1. Price resolver enforces strict priority:
     $$\text{Client Specific Test Override} > \text{Client Default \% Discount} > \text{Standard Catalog Price}$$
  2. Doctor referral commissions (percentage or fixed per-test fee) calculated and attributed to doctor's ledger.
  3. Transaction ledger records running balance, credit limits, and generates official statement of account.
- **Acceptance Criterion:** Exact billing calculation; ledger debit/credit balances reconcile to 0.00.

---

### Test Case OQ-10: WAL-Consistent Atomic Backup & Safe-Swap Restore
- **Regulatory Reference:** ISO 15189:2022 §5.6.5 (Disaster recovery and business continuity)
- **Methodology:** Trigger online WAL backup via API while database is active. Verify SHA-256 hash. Execute safe-swap restore.
- **Expected Results:**
  1. Online backup executes via `sqlite3_backup_*` without locking readers.
  2. SHA-256 cryptographic checksum matches catalog entry.
  3. Safe-swap restore creates `.pre_restore_bak` rollback snapshot before writing restored file.
- **Acceptance Criterion:** 0 corrupted pages on `PRAGMA integrity_check;` after restore; rollback safe.

---

## 4. Operational Qualification Acceptance Summary

| Test Case | Description | Automated Script | Result |
|---|---|---|:---:|
| **OQ-01** | PBKDF2 Password Hashing & RBAC Gates | `test_auth_rbac` | `PASSED` |
| **OQ-02** | Cryptographic HMAC-SHA256 Audit Trail | `test_audit_chain` | `PASSED` |
| **OQ-03** | Specimen Barcodes & ZPL Thermal Roll | `test_accession_barcode` | `PASSED` |
| **OQ-04** | Reference Intervals & Critical Limits | `test_reference_intervals` | `PASSED` |
| **OQ-05** | Westgard Multi-Rules & Statistical QC | `test_westgard_rules` | `PASSED` |
| **OQ-06** | Analyzer Interfacing (ASTM/HL7 Queue) | `test_analyzer_parser` | `PASSED` |
| **OQ-07** | Diagnostic Comments & Amendments | `test_clinical_amendments` | `PASSED` |
| **OQ-08** | Consumables Tube Inventory Deduction | `test_inventory_deduction` | `PASSED` |
| **OQ-09** | B2B Custom Pricing Matrix & Ledger | `test_b2b_pricing_matrix` | `PASSED` |
| **OQ-10** | WAL Atomic Backup & Disaster Restore | `test_backup_restore` | `PASSED` |

**OQ Final Conclusion:** All critical operational algorithms, regulatory security controls, statistical quality control models, and data integrity triggers have been verified without discrepancy. The system is certified for **Performance Qualification (PQ)**.
