# ISIS Lab Desktop — Pilot Qualification Evidence Log & Test Sheets
**Document Reference:** `DOC-PQ-EV-2026-V1`  
**Version:** 1.1.0  
**Effective Date:** 2026-10-21  
**Product:** ISIS Lab Desktop LIMS  
**Owner & Developer:** ISIS Lab maintainers ([github.com/KamalAsh0ur/isislab](https://github.com/KamalAsh0ur/isislab))  
**Associated Checklist:** [`PILOT_QUALIFICATION_CHECKLIST.md`](PILOT_QUALIFICATION_CHECKLIST.md)

---

## 1. Test Session Metadata

| Field | Description / Value |
|---|---|
| **Facility / Pilot Site Name:** | |
| **Site Address / Clinical Department:** | |
| **Lead Test Operator (Name & Title):** | |
| **Lead Clinical Pathologist / Reviewer:** | |
| **ISIS Lab Installer Version & SHA-256:** | |
| **Workstation OS Build & Architecture:** | Windows 11 Pro / Enterprise x64 (Build: ____________) |
| **Workstation Machine ID / Hostname:** | |
| **Testing Date(s):** | |

---

## 2. Clinical Workflows Evidence Sheet (Synthetic Records)

> [!CAUTION]
> In accordance with ISO 15189 regulations and patient confidentiality standards, only synthetic test data may be used. Never enter actual patient health information.

### Execution Log

| Test ID | Execution Timestamp | Synthetic Patient ID / Order ID | Procedure Performed | Expected Behavior | Observed Behavior | Verdict (PASS / FAIL) | Artifact / Screenshot Ref | Defect ID (if FAIL) | Operator Initials |
|---|---|---|---|---|---|---|---|---|---|
| **CLN-01** | | | Patient Registration | Unique ID generated; audit logged | | | `EVID-CLN-01.png` | | |
| **CLN-02** | | | Duplicate National ID Check | Duplicate flagged / prevented | | | `EVID-CLN-02.png` | | |
| **CLN-03** | | | Multi-Test Order Creation | Order created; barcodes generated | | | `EVID-CLN-03.png` | | |
| **CLN-04** | | | Sample Status Transitions | Timestamps logged across stages | | | `EVID-CLN-04.png` | | |
| **CLN-05** | | | Result Entry & Critical Alert | Red critical flag triggered | | | `EVID-CLN-05.png` | | |
| **CLN-06** | | | Pathologist Verification | Non-pathologist edit blocked | | | `EVID-CLN-06.png` | | |
| **CLN-07** | | | Medical Amendment | Old value preserved in audit | | | `EVID-CLN-07.png` | | |
| **CLN-08** | | | Cumulative History Graph | Trend lines match past visits | | | `EVID-CLN-08.png` | | |
| **CLN-09** | | | Bilingual Report Rendering | Arabic/English glyphs correct | | | `EVID-CLN-09.pdf` | | |
| **CLN-10** | | | Multi-page PDF Structure | Headers/footers on page 2+ | | | `EVID-CLN-10.pdf` | | |
| **CLN-11** | | | Barcode/QR Code Offline Scan | Resolves offline without localhost | | | `EVID-CLN-11.png` | | |
| **CLN-12** | | | RBAC Privilege Boundaries | Tech blocked from admin roles | | | `EVID-CLN-12.png` | | |

---

## 3. Data Durability & Disaster Recovery Evidence Sheet

### 3.1 Backup & Restoration Record

- **Test ID:** `REC-01` / `REC-02`
- **Source Database Path:** `%LocalAppData%\ISIS lab\opensylab.db`
- **Source DB Size & SHA-256:** `Size: _______ bytes` &nbsp;|&nbsp; `SHA-256: ____________________________________`
- **Backup File Path:** `________________________________________________`
- **Backup Integrity Check Command:** `sqlite3 backup.db "PRAGMA integrity_check;"`
- **Integrity Check Result:** `[ ] "ok"` &nbsp;|&nbsp; `[ ] Error:` ____________________
- **Target Restored DB Path:** `temp/restore_verification.db`
- **Record Parity Comparison:**

| Table Name | Source Record Count | Restored Record Count | Parity Match (YES/NO) |
|---|---|---|---|
| `patients` | | | |
| `orders` | | | |
| `samples` | | | |
| `test_results` | | | |
| `audit_log` | | | |
| `reports` | | | |

- **Restoration Verdict:** `[ ] PASS` &nbsp;|&nbsp; `[ ] FAIL`
- **Operator Signature:** ____________________________ &nbsp;&nbsp;&nbsp;&nbsp; **Date:** ____________

### 3.2 Forced Crash & WAL Recovery Record (`REC-03`)

- **Simulation Method:** `taskkill /F /IM OpenSylab.exe` executed during active transaction batch
- **WAL Journal File Check:** `opensylab.db-wal` detected prior to restart (`YES/NO`): _______
- **Startup Recovery Log:** Application restarted successfully (`YES/NO`): _______
- **Integrity Check Post-Crash:** `PRAGMA integrity_check;` returned: ____________________
- **Data Loss Assessment:** Zero orphaned records (`YES/NO`): _______
- **Crash Recovery Verdict:** `[ ] PASS` &nbsp;|&nbsp; `[ ] FAIL`

---

## 4. Physical Barcode & Thermal Printer Evidence Sheet

> [!NOTE]
> Physical testing requires actual hardware on-site. If hardware is unavailable, record `BLOCKED` in Outcome.

| Device Category | Manufacturer & Model | Interface / Port | Media Type & Size | Test Procedure | Pass Criteria | Outcome (PASS / FAIL / BLOCKED) | Evidence Ref | Operator Initials |
|---|---|---|---|---|---|---|---|---|
| **Thermal Printer 1** | Zebra ZD220 / ZD230 | USB / Direct Spooler | 50×25 mm label roll | Print 20 consecutive sample labels | Zero drift (< 1 mm), dark contrast | | `EVID-LBL-25mm.jpg` | |
| **Thermal Printer 2** | Xprinter XP-365B | USB / Direct Spooler | 50×30 mm label roll | Print 20 consecutive patient labels | 2-line Arabic/English + barcode aligned | | `EVID-LBL-30mm.jpg` | |
| **Handheld Scanner** | Honeywell / Datalogic | USB HID Keyboard | N/A | Scan 20 printed test labels into UI | 100% first-pass decode rate | | `EVID-SCAN-TEST.mp4` | |
| **Report Printer** | Laser A4 (HP/Canon) | Windows Driver | Pre-printed letterhead A4 | Print 5 multi-page bilingual reports | No text overlap with clinic header/footer | | `EVID-REP-A4.pdf` | |

---

## 5. Analyzer Connectivity & Interfacing Evidence Sheet

> [!NOTE]
> If physical analyzers are not present in the test environment, record `BLOCKED` in Outcome. Do not mark passed based on mock tests.

| Device ID | Manufacturer & Analyzer Model | Interface Specification | Protocol & Framing | Test Fixture Used | Communication Outcome | Evidence / Log File Ref | Operator Initials |
|---|---|---|---|---|---|---|---|
| **AN-01** | Loopback Plug | RS-232 COM port (Pin 2 to 3) | 9600 baud, 8-N-1, No Flow | ASTM E1381 / E1394 Frame | Loopback match 100% | `EVID-COM-LOOP.log` | |
| **AN-02** | Sysmex KX-21N / Mindray BC-3000 | RS-232 Serial (DB9 / USB-Serial) | 9600 baud, 8-N-1 | Synthetic Hematology Sample Run | WBC, RBC, HGB, PLT mapped to Inbox | `EVID-CBC-RUN.log` | |
| **AN-03** | Mindray BS-200 / Cobas | RS-232 / TCP/IP LAN | HL7 v2.5 / ASTM | Synthetic Chemistry Profile | Sample ID matched, flags parsed | `EVID-CHEM-RUN.log` | |
| **AN-04** | Disconnect Simulation | RS-232 physical cable unplug | Middle of transmission frame | Interrupted serial stream | Timeout detected; no crash; re-linked | `EVID-FAULT-DISC.log` | |

### Analyzer Settings Record (Mandatory for Physical Connections)
- **Port:** `COM___` (or IP: `____________`: `Port: _____`)
- **Baud Rate:** `[ ] 9600` &nbsp; `[ ] 19200` &nbsp; `[ ] 38400` &nbsp; `[ ] 115200`
- **Data Bits:** `[ ] 8` &nbsp; `[ ] 7`
- **Parity:** `[ ] None` &nbsp; `[ ] Even` &nbsp; `[ ] Odd`
- **Stop Bits:** `[ ] 1` &nbsp; `[ ] 2`
- **Flow Control:** `[ ] None` &nbsp; `[ ] Hardware (RTS/CTS)` &nbsp; `[ ] XON/XOFF`
- **Message Direction:** `[ ] Unidirectional (Analyzer -> LIMS)` &nbsp; `[ ] Bidirectional (Query/Host)`

---

## 6. Qualification Sign-Off & Defect Resolution

### Defect Log
| Defect ID | Associated Test ID | Severity (Critical / Major / Minor) | Description | Root Cause & Resolution | Retest Status |
|---|---|---|---|---|---|
| | | | | | |
| | | | | | |

### Final Qualification Statement
The undersigned confirm that the evidence recorded above accurately reflects the execution of qualification procedures on the specified version of ISIS Lab Desktop.

- **Lead Testing Operator:** ____________________________________ &nbsp;&nbsp;&nbsp;&nbsp; **Date:** ____________
- **Clinical Pathologist / Laboratory Director:** ____________________________________ &nbsp;&nbsp;&nbsp;&nbsp; **Date:** ____________
- **Release Qualification Authority (ISIS Lab maintainers):** ____________________________________ &nbsp;&nbsp;&nbsp;&nbsp; **Date:** ____________
