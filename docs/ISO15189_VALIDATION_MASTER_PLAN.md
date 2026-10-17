# ISIS Lab — Validation Master Plan (VMP)
## Computerized System Validation (CSV) under ISO 15189:2022 & GAMP 5

**Document ID:** VMP-ISISLAB-1.1.0  
**Effective Date:** 2026-10-17  
**System:** ISIS Lab Clinical Laboratory Information Management System (LIMS) v1.1.0  
**Governing Standard:** ISO 15189:2022 §5.6 (Information Management) & §7.4 (Information Systems)  
**Methodology:** GAMP 5 (Good Automated Manufacturing Practice) Category 4 (Configurable Software)  
**Developer & Owner:** [ISIS Lab maintainers](https://github.com/KamalAsh0ur/isislab) — Kamal Ashour ([removed])  

---

## 1. Executive Summary & Purpose

The purpose of this Validation Master Plan (VMP) is to define the principles, regulatory criteria, qualification lifecycle, and acceptance gates required to validate **ISIS Lab v1.1.0** for clinical operations in accredited medical laboratories (ISO 15189:2022, CAP, CLIA, and DAkkS).

Under **ISO 15189:2022 Clause 5.6**:
> *"The laboratory shall ensure that all computer software, including that built into instruments, is validated before being introduced into use. Changes to the system, including software configurations and modifications to commercial off-the-shelf software, shall be authorized, documented, and validated prior to implementation."*

This VMP governs the 4-phase qualification lifecycle:
1. **Design & Risk Management (DQ / FMEA):** Failure Modes & Effects Analysis of clinical and audit risks.
2. **Installation Qualification (IQ):** Formal verification of workstation hardware, operating system, file permissions, binary Authenticode signatures, and database schema instantiation.
3. **Operational Qualification (OQ):** Automated and reproducible verification that all critical system algorithms (Westgard multi-rules, reference intervals, RBAC security gates, HMAC audit chain, and B2B pricing) function precisely as specified.
4. **Performance Qualification (PQ):** End-to-end "Day-in-the-Life" stress and clinical workflow verification under simulated high-throughput routine laboratory conditions.

```
┌────────────────────────────────────────────────────────────────────────┐
│               ISO 15189:2022 / GAMP 5 VALIDATION LIFECYCLE             │
├────────────────────────────────────────────────────────────────────────┤
│  1. User Requirements Specification (URS) & Traceability Matrix (RTM)   │
│                                ↓                                       │
│  2. Failure Mode & Effects Analysis (FMEA) / Clinical Risk Assessment  │
│                                ↓                                       │
│  3. Installation Qualification (IQ) — Hardware, Storage, Authenticode   │
│                                ↓                                       │
│  4. Operational Qualification (OQ) — Automated Test Suite & Logic Gates │
│                                ↓                                       │
│  5. Performance Qualification (PQ) — High-Throughput Clinical Workload │
│                                ↓                                       │
│  6. Final Validation Summary Report & Laboratory Director Sign-off     │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. System Description & Classification

### 2.1 Software Classification
- **GAMP 5 Category:** Category 4 — Configurable Software (Core C++17 runtime with configurable test definitions, reference intervals, Westgard rules, and B2B pricing rules).
- **Target Deployment:** Local Windows Desktop Workstations and internal Local Area Network (LAN) servers operating 100% offline with zero cloud dependency.
- **Persistence:** Local SQLite storage (`opensylab.db`) with WAL mode, cryptographic HMAC-SHA256 chained audit trail, and decoupled data directory architecture (`D:\ISISlabData`).

### 2.2 System Boundaries & Architecture Layers
```
Layer 4: User Interface & Presentation (React 19 / TypeScript / Vite local web client)
Layer 3: REST API Server & Security (C++17 ApiRouter, JWT Auth, PBKDF2, RBAC, Rate Limiter)
Layer 2: Clinical Engines (Westgard Rules, Analyzer ASTM/HL7 Parsers, PDF Exporters, ZPL Generator)
Layer 1: Persistence Layer (SQLite Database, WAL mode, Schema Migrations 1-34, Atomic Backup Engine)
Layer 0: Core Entities (Patient, Sample, Order, TestResult, AuditEntry, QualityControl, Analyzer, B2bClient)
```

---

## 3. Roles & Responsibilities

| Role | Responsibility | Authority |
|---|---|---|
| **Laboratory Director (Medical Pathologist)** | Approves VMP, authorizes clinical reference intervals, signs final Validation Report. | Final Release Authority |
| **Quality Assurance Manager** | Audits IQ/OQ/PQ protocols, verifies CAPA traceability, confirms ISO 15189 compliance. | Quality Gatekeeper |
| **Lead Software Engineer (ISIS Lab maintainers)** | Executes automated OQ scripts, verifies Authenticode signatures, documents technical anomalies. | Technical Validator |
| **Supervising Medical Technologist** | Conducts PQ day-in-the-life testing, validates analyzer packet ingestion and print accuracy. | Operational Validator |

---

## 4. Failure Mode & Effects Analysis (FMEA) & Clinical Risk Assessment

Risk Priority Number ($\text{RPN} = \text{Severity} \times \text{Occurrence} \times \text{Detection}$), scored from 1 to 5:

| ID | Failure Mode | Clinical / Regulatory Impact | S | O | D | RPN | Mitigation Strategy | Validated In |
|---|---|---|---|---|---|---|---|:---:|
| **FMEA-01** | Test result altered without audit trail | Loss of clinical accountability, regulatory non-compliance (ISO 15189 §5.6.3) | 5 | 1 | 1 | **5** | Cryptographic HMAC-SHA256 chained audit log; append-only SQLite triggers. | OQ-02 |
| **FMEA-02** | Erroneous reference range assigned to pediatric/geriatric patient | Clinical misdiagnosis or delayed therapeutic intervention | 5 | 1 | 2 | **10** | Deterministic age/sex multi-tier reference interval resolver (`ReferenceEngine.cpp`). | OQ-04 |
| **FMEA-03** | Systematic drift missed on clinical chemistry analyzer | Release of clinically inaccurate patient batches | 5 | 2 | 1 | **10** | Automated Westgard multi-rules engine ($1_{3s}, 2_{2s}, 4_{1s}, 10_{\bar{x}}$) with mandatory CAPA block. | OQ-05 |
| **FMEA-04** | Unauthorized user amends validated medical report | Breach of patient data integrity and confidentiality | 4 | 1 | 2 | **8** | Strict RBAC permission enforcement (`can_sign_clinical_reports`) and mandatory reason. | OQ-07 |
| **FMEA-05** | Analyzer sample barcode mismatch during auto-import | Results assigned to wrong patient accession | 5 | 1 | 2 | **10** | Strict accession matching (`SMP-YYYYMMDD-XXXX`) with checksum validation and staging queue. | OQ-06 |
| **FMEA-06** | Hardware crash or power outage corrupts SQLite database | Loss of patient diagnostic records and unbilled orders | 5 | 1 | 2 | **10** | SQLite WAL mode, PRAGMA synchronous NORMAL, and atomic safe-swap backup restore engine. | OQ-10 |

---

## 5. Requirements Traceability Matrix (RTM)

| URS ID | Regulatory Clause | System Requirement | Functional Module | Verification Document |
|---|---|---|---|:---:|
| **URS-01** | ISO 15189:2022 §5.6.2 | Role-based authentication & session governance | `JwtAuth`, `User`, `ApiServer` | `OQ-01` |
| **URS-02** | ISO 15189:2022 §5.6.3 | Tamper-evident audit trail for all clinical writes | `AuditEntry`, `Database::logAudit` | `OQ-02` |
| **URS-03** | ISO 15189:2022 §7.2.4 | Specimen accessioning & calibrated thermal barcode labels | `Sample`, Barcode Printer Engine | `OQ-03` |
| **URS-04** | ISO 15189:2022 §7.3.3 | Reference intervals & dynamic critical limits flagging | `ReferenceEngine`, `TestDefinition` | `OQ-04` |
| **URS-05** | ISO 15189:2022 §7.3.7 | Statistical QC, Levey-Jennings & Westgard rules | `QualityControl`, `/qc` Dashboard | `OQ-05` |
| **URS-06** | ISO 15189:2022 §7.3.1 | Automated analyzer connectivity (ASTM/HL7) | `AnalyzerDevice`, `/analyzers` | `OQ-06` |
| **URS-07** | ISO 15189:2022 §7.4.1 | Clinical diagnostic comments, signing & amendments | `ClinicalInterpretation`, Reports | `OQ-07` |
| **URS-08** | ISO 15189:2022 §5.6.4 | Consumable inventory deduction & batch governance | `InventoryItem`, Migration 31 | `OQ-08` |
| **URS-09** | ISO 15189:2022 §5.6.5 | Independent data layer, WAL backups & disaster recovery | `BackupManager`, System Settings | `OQ-09`, `IQ-04` |
| **URS-10** | ISO 15189:2022 §5.3.1 | B2B institutional client rate matrices & ledger | `B2bClient`, `/b2b` Hub | `OQ-10` |

---

## 6. Qualification Phases & Acceptance Gates

### Phase 1: Installation Qualification (IQ)
- **Goal:** Verify that the system software binaries, operating environment, directories, and hardware interfaces are installed according to specifications without corruption.
- **Gate:** 100% of IQ checklist items passed, zero critical dependencies missing, digital Authenticode signature valid.

### Phase 2: Operational Qualification (OQ)
- **Goal:** Verify that all algorithmic functions, boundary limits, security controls, and data integrity triggers operate in conformance with ISO 15189 specifications.
- **Gate:** Automated OQ execution script (`tools/run_iso15189_oq_suite.py`) exits with code `0`, 100% of tests green, zero mathematical deviations.

### Phase 3: Performance Qualification (PQ)
- **Goal:** Verify that the software reliably supports continuous clinical workflows in a representative operational environment under simulated routine workload.
- **Gate:** Complete simulation of 100 patient orders, analyzer staging, abnormal flagging, pathologist sign-off, thermal label printing, and ledger posting with 0 failures.

---

## 7. Change Control & Revalidation Policy

Any subsequent software modification, patch, or schema update requires:
1. Impact Analysis assessing potential risks to patient results, reference ranges, and audit trail integrity.
2. Regression Testing: execution of the full automated unit test suite (278 C++ tests + 127 Vitest tests).
3. Re-execution of the automated OQ qualification suite (`python tools/run_iso15189_oq_suite.py`).
4. Formal approval from the Laboratory Quality Manager before deployment to production.
