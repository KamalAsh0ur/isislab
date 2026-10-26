# ISIS Lab Desktop — Pilot Qualification Checklist
**Document Reference:** `DOC-PQ-2026-V1`  
**Version:** 1.1.0  
**Effective Date:** 2026-10-21  
**Product:** ISIS Lab Desktop LIMS  
**Owner & Developer:** ISIS Lab maintainers ([github.com/KamalAsh0ur/isislab](https://github.com/KamalAsh0ur/isislab))  
**Regulatory Framework:** ISO 15189:2022 §5.3, §5.6, §7.2, §8.4 (Medical Laboratories — Information Systems Qualification)

---

## 1. Scope, Purpose, and Safety Rules

### 1.1 Purpose
This pilot qualification protocol defines the mandatory gate criteria for validating an ISIS Lab deployment on clinical workstations and pilot laboratories before authorization for routine clinical use.

### 1.2 Evaluation Categories
To ensure strict regulatory rigor and reproducibility, verification procedures are segmented into three explicit test domains:
- `[AUTO]` — Automated tests executed via unit test runners (`opensylab_tests.exe`, `npm test`) or build verification scripts.
- `[WORKSTATION]` — Manual workstation execution on clean Windows 11 x64 test nodes using synthetic patient records.
- `[PHYSICAL]` — On-site physical hardware validation requiring physical thermal printers, handheld scanners, and analyzer communication lines.

### 1.3 Safety and Data Integrity Rules
1. **Synthetic Data Exclusively:** Never enter real patient names, national IDs, or confidential patient health information during qualification testing.
2. **No Production Database Corruption:** All backup/restore tests must be executed in isolated directories (`temp/restore_test_*.db`) without touching active operational databases.
3. **Hardware Deficit Rule:** If physical hardware (e.g. specific Zebra printer or RS-232 analyzer) is not physically connected or available on-site, the test result MUST be marked **`BLOCKED`**. It is strictly forbidden to mark physical hardware tests as `PASSED` based on software mocks or unit simulations.
4. **Zero Private-Root Injection:** Testing must be conducted without running `Trust-Publisher.cmd` or injecting any self-signed CA into the Windows Trusted Root Certification Authorities store. Commercial release requires a publicly trusted Authenticode certificate (see [`RELEASE_SIGNING_REQUIREMENTS.md`](RELEASE_SIGNING_REQUIREMENTS.md)).

---

## 2. Test Execution Matrix

### Section A: Installation, Security, and Code Signing
*Target: Verify clean installer deployment, uninstallation, rollback, and binary integrity without unauthorized privilege elevation or root certificate tampering.*

| Test ID | Category | Requirement / Procedure | Expected Result | Status (PASS/FAIL/BLOCKED) | Evidence Ref |
|---|---|---|---|---|---|
| **INS-01** | `[WORKSTATION]` | Clean Windows 11 x64 install. Run `ISIS-Lab-Setup-v1.1.0.exe` as standard user or administrative prompt without internet. | Installer completes without network requests; installs binaries into `%ProgramFiles%\ISIS lab` and database into `%LocalAppData%\ISIS lab\opensylab.db`. | | |
| **INS-02** | `[WORKSTATION]` | Verify system trust store: check `certmgr.msc` -> `Trusted Root Certification Authorities` before and after installation. | No ISIS Lab or self-signed private root certificates injected into local machine or user root stores. Zero private-root pollution. | | |
| **INS-03** | `[WORKSTATION]` | Inspect Authenticode signature on `ISIS-Lab-Setup-v1.1.0.exe`, `isislab.exe`, and `OpenSylab.exe` using `Get-AuthenticodeSignature`. | Digital signature present with valid timestamp. In commercial release mode, chains to public CA without untrusted root warning. In pilot/dev mode, status documented. | | |
| **INS-04** | `[WORKSTATION]` | Upgrade installation: install v1.1.0 over existing v1.0.x deployment containing existing test orders. | Installer updates binaries cleanly; database automatically applies schema migrations (up to migration 34); all existing patient records and test results intact. | | |
| **INS-05** | `[WORKSTATION]` | Uninstall application via Windows "Installed Apps" / `unins000.exe`. | Binary files and desktop shortcuts removed. Clinical database `%LocalAppData%\ISIS lab\opensylab.db` and audit trail are retained to prevent catastrophic data loss. | | |
| **INS-06** | `[WORKSTATION]` | Reinstall after uninstallation. | New binaries connect to retained database; all previous clinical history remains accessible without corruption. | | |
| **INS-07** | `[WORKSTATION]` | Simulated interrupted installation: terminate installer process via Task Manager midway during file copy. | Installer cancels; roll back leaves no orphaned partial service or corrupted registry entries; re-running installer succeeds. | | |

---

### Section B: Patient and Clinical Workflows
*Target: Validate core LIMS patient life-cycle, sample tracking, multi-tier result validation, and audit logging using synthetic clinical data.*

| Test ID | Category | Requirement / Procedure | Expected Result | Status (PASS/FAIL/BLOCKED) | Evidence Ref |
|---|---|---|---|---|---|
| **CLN-01** | `[WORKSTATION]` | Register synthetic patient (e.g., "Patient Pilot Synthetic-01", National ID `99900011122233`, DOB `1985-05-15`, Male). | Patient created; assigned unique `PT-XXXX` identifier; audit entry logged with user ID, timestamp, and action `ADD_PATIENT`. | | |
| **CLN-02** | `[WORKSTATION]` | Attempt to register duplicate synthetic patient with identical National ID. | System flags duplicate national ID; prevents duplicate registration or alerts operator to view existing patient history. | | |
| **CLN-03** | `[WORKSTATION]` | Create Order with multiple tests (e.g., CBC, Fasting Blood Glucose, Lipid Profile) and generate sample barcodes. | Order created; assigned unique `ORD-XXXX`; sample barcode IDs generated with format matching label configuration. | | |
| **CLN-04** | `[WORKSTATION]` | Sample lifecycle transition: `COLLECTED` -> `RECEIVED` -> `PROCESSING`. | Sample status updates in database and UI; timestamps recorded for each stage; audit trail reflects operator. | | |
| **CLN-05** | `[WORKSTATION]` | Enter normal and abnormal numeric results (e.g., Glucose `105 mg/dL` [normal], Potassium `6.8 mmol/L` [critical high]). | Delta flags trigger: normal results display standard; critical abnormal potassium triggers visual red critical alert. | | |
| **CLN-06** | `[WORKSTATION]` | Multi-tier result verification: Technician enters result -> Clinical Pathologist verifies -> Approver signs off. | Role-Based Access Control enforced: Technician cannot approve; Pathologist verification locks result against unauthorized editing. | | |
| **CLN-07** | `[WORKSTATION]` | Result amendment: Authorized pathologist amends an approved result with documented medical reason. | Previous value preserved in immutable history; new result marked as amended; audit trail records reason and old/new values. | | |
| **CLN-08** | `[WORKSTATION]` | Patient clinical history association: View cumulative test graph for synthetic patient across 3 separate visits. | Historical trends display correctly; prior test dates, reference ranges, and result values accurately juxtaposed. | | |
| **CLN-09** | `[WORKSTATION]` | Generate Arabic clinical report, English clinical report, and bilingual report. | All clinical names, reference ranges, and doctor signatures render accurately without glyph corruption or RTL alignment bugs. | | |
| **CLN-10** | `[WORKSTATION]` | Multi-page report PDF generation: Order containing 25+ parameters spanning 3 pages. | Page headers ("Page X of Y"), patient demographic banners on continuation pages, and footer doctor sign-offs render without overlap. | | |
| **CLN-11** | `[WORKSTATION]` | Scan generated report QR code using 2D barcode scanner / mobile camera. | QR code resolves directly to offline validation hash/checksum without leaking unroutable `localhost` or `127.0.0.1` URLs. | | |
| **CLN-12** | `[WORKSTATION]` | RBAC authorization checks: Attempt administrative operation (e.g., user role modification) using `TECH` account. | Operation rejected with HTTP 403 Forbidden; audit trail logs unauthorized access attempt. | | |

---

### Section C: Data Durability, Backup, and Disaster Recovery
*Target: Validate zero data loss, database resilience under unexpected power-loss or crash, and automated backup/restore integrity.*

| Test ID | Category | Requirement / Procedure | Expected Result | Status (PASS/FAIL/BLOCKED) | Evidence Ref |
|---|---|---|---|---|---|
| **REC-01** | `[AUTO]` / `[WORKSTATION]` | Execute database backup via settings menu or CLI backup command. Verify backup integrity. | Backup file `.db.bak` created; SQLite integrity check (`PRAGMA integrity_check;`) returns `ok`; SHA-256 hash verified. | | |
| **REC-02** | `[WORKSTATION]` | Restore backup file into an isolated test workstation or secondary directory. | Database opens cleanly; record count comparison matches pre-backup state 100% across patients, orders, results, and audit logs. | | |
| **REC-03** | `[WORKSTATION]` | Simulated crash/forced termination: Terminate `OpenSylab.exe` via `taskkill /F` during active batch order insertion. | SQLite WAL (Write-Ahead Logging) mode recovers cleanly on next startup; zero database corruption; completed transactions preserved. | | |
| **REC-04** | `[WORKSTATION]` | Changed drive-letter or database path relocation test: Move `opensylab.db` to a specified custom directory configured in environment. | Application loads configured database path; verifies read/write access; logs database opening event. | | |
| **REC-05** | `[WORKSTATION]` | Disk-full simulation: Set database partition quota or run write test against read-only disk permission. | Application traps disk write error gracefully; displays actionable error dialog to operator; does not crash or corrupt database. | | |
| **REC-06** | `[AUTO]` | Schema migration rollback/forward verification across test database. | All 34 migrations apply cleanly without foreign key violations; verify schema parity via `PRAGMA foreign_key_check;`. | | |
| **REC-07** | `[WORKSTATION]` | Audit trail immutability verification: Attempt direct SQL update/delete on `audit_trail` table. | HMAC cryptographic checksum validation flags tampering immediately; integrity alert triggered. | | |

---

### Section D: Physical Hardware & Peripheral Integration
*Target: Validate physical barcode printers, handheld USB scanners, and RS-232 analyzer serial interfaces with physical test hardware.*

| Test ID | Category | Hardware Specification | Procedure & Validation Criteria | Status (PASS/FAIL/BLOCKED) | Evidence Ref |
|---|---|---|---|---|---|
| **HRD-01** | `[PHYSICAL]` | Zebra ZD220 / ZD230 (or Xprinter XP-365B) thermal barcode printer; 50×25 mm label roll. | Print 20 consecutive sample barcode labels with Code 128 / QR format. Validate calibration, margins (< 1 mm drift), and crisp thermal contrast. | | |
| **HRD-02** | `[PHYSICAL]` | Zebra / Xprinter thermal barcode printer; 50×30 mm label roll. | Print 20 consecutive patient ID labels with 2-line Arabic/English text + barcode. Validate label boundary alignment and zero text truncation. | | |
| **HRD-03** | `[PHYSICAL]` | Handheld USB HID Barcode Scanner (e.g., Honeywell / Datalogic / Netum). | Scan printed thermal labels from HRD-01 and HRD-02 into Order Entry screen. Barcode string decodes instantly (100% first-pass read rate across 20 samples). | | |
| **HRD-04** | `[PHYSICAL]` | A4 Laser Report Printer (HP LaserJet Pro / Canon imageCLASS) with pre-printed clinic letterhead. | Print 5 bilingual multi-page clinical reports. Validate top/bottom letterhead margins, doctor signature line alignment, and Arabic font rendering. | | |
| **HRD-05** | `[PHYSICAL]` | Serial RS-232 Loopback Plug (TX pinned to RX, Pin 2 to Pin 3 on DB9). | Transmit ASTM/HL7 test frame over COM port (9600-8-N-1); verify transmitted frame matches looped received frame byte-for-byte. | | |
| **HRD-06** | `[PHYSICAL]` | Physical Laboratory Hematology Analyzer (e.g., Sysmex KX-21N / Mindray BC-3000 / BC-5000) connected via RS-232/LAN. | Transmit real sample run. Analyzer results received into Staging Inbox; parameter codes mapped accurately (WBC, RBC, HGB, PLT); flags preserved. | | |
| **HRD-07** | `[PHYSICAL]` | Physical Laboratory Chemistry Analyzer (e.g., Roche Cobas / Mindray BS-200 / Dirui) connected via HL7/ASTM. | Receive chemistry profile. Verify sample ID matching; verify out-of-range flag handling; verify duplicate message rejection. | | |
| **HRD-08** | `[PHYSICAL]` | Analyzer communication fault tolerance: Disconnect RS-232 cable midway through result transmission. | System detects timeout/framing error; does not store partial corrupted record; re-establishes connection when reconnected without application freeze. | | |

> [!IMPORTANT]
> If any physical equipment in Section D is not present on site during the pilot assessment, mark the status as **`BLOCKED`** and document the missing hardware model in the Evidence Reference column. Never mark unperformed hardware tests as passed.

---

## 3. Pilot Sign-Off and Qualification Approval

### 3.1 Domain Sign-Offs

#### 1. Laboratory & Clinical Workflow Qualification
- **Scope:** Patient registration, sample tracking, result entry, medical validation, reporting, and audit trail.
- **Assessor Name:** ________________________________________  
- **Role / Title:** ________________________________________  
- **Verdict:** `[ ] QUALIFIED` &nbsp;&nbsp;&nbsp;&nbsp; `[ ] NOT QUALIFIED` &nbsp;&nbsp;&nbsp;&nbsp; `[ ] CONDITIONALLY QUALIFIED`  
- **Comments / Defect IDs:** ________________________________________________________________  
- **Signature & Date:** ________________________________________

#### 2. Data Durability and Disaster Recovery Qualification
- **Scope:** Automated backup, WAL crash recovery, integrity checks, and restore verification.
- **Assessor Name:** ________________________________________  
- **Role / Title:** ________________________________________  
- **Verdict:** `[ ] QUALIFIED` &nbsp;&nbsp;&nbsp;&nbsp; `[ ] NOT QUALIFIED` &nbsp;&nbsp;&nbsp;&nbsp; `[ ] CONDITIONALLY QUALIFIED`  
- **Comments / Defect IDs:** ________________________________________________________________  
- **Signature & Date:** ________________________________________

#### 3. Printer & Barcode Peripherals Qualification
- **Scope:** Thermal label printers (50×25mm, 50×30mm), USB barcode scanners, and A4 clinical report printers.
- **Assessor Name:** ________________________________________  
- **Role / Title:** ________________________________________  
- **Verdict:** `[ ] QUALIFIED` &nbsp;&nbsp;&nbsp;&nbsp; `[ ] NOT QUALIFIED` &nbsp;&nbsp;&nbsp;&nbsp; `[ ] BLOCKED (HARDWARE UNAVAILABLE)`  
- **Comments / Defect IDs:** ________________________________________________________________  
- **Signature & Date:** ________________________________________

#### 4. Analyzer Interface & Protocol Qualification
- **Scope:** ASTM / HL7 serial communication, staging inbox, parameter mapping, and cable fault handling.
- **Assessor Name:** ________________________________________  
- **Role / Title:** ________________________________________  
- **Verdict:** `[ ] QUALIFIED` &nbsp;&nbsp;&nbsp;&nbsp; `[ ] NOT QUALIFIED` &nbsp;&nbsp;&nbsp;&nbsp; `[ ] BLOCKED (HARDWARE UNAVAILABLE)`  
- **Comments / Defect IDs:** ________________________________________________________________  
- **Signature & Date:** ________________________________________

---

### 3.2 Final Release Qualification Authority (ISIS Lab maintainers)

| Decision Gate | Status | Authorized Approver | Signature & Date |
|---|---|---|---|
| **Pilot Workstation Deployment** | `[ ] APPROVED` / `[ ] REJECTED` | | |
| **Commercial Distribution Release** | `[ ] BLOCKED — P0 CODE SIGNING PENDING` | Lead Release Engineer | |
