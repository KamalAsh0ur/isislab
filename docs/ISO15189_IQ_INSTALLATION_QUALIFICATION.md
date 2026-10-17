# ISIS Lab — Installation Qualification (IQ) Protocol & Report
## Hardware, Operating System, Binary Provenance & Data Layer Verification

**Document ID:** IQ-ISISLAB-1.1.0  
**Effective Date:** 2026-10-17  
**Software:** ISIS Lab Clinical LIMS v1.1.0  
**Governing Standard:** ISO 15189:2022 §5.6 & GAMP 5 Category 4  
**Auditor / Inspector:** Laboratory Quality Assurance & Lead Clinical Technologist  
**Developer:** [ISIS Lab maintainers](https://github.com/KamalAsh0ur/isislab) — Kamal Ashour ([removed])  

---

## 1. Objective & Scope

The Installation Qualification (IQ) establishes documented evidence that the **ISIS Lab v1.1.0** software binaries, support libraries, independent database storage directory, hardware communication interfaces, and security configurations are correctly installed and verified on the clinical workstation or internal LAN server.

---

## 2. Workstation Hardware & Environmental Pre-requisites

| Parameter | Specification Requirement | Laboratory Actual Finding | Status |
|---|---|---|:---:|
| **Operating System** | Windows 10 (64-bit) / Windows 11 / Windows Server 2019+ | Microsoft Windows 64-bit | `PASS` |
| **Processor (CPU)** | Intel Core i3 / AMD Ryzen 3 or higher (2.0 GHz+) | x86_64 Multi-Core Processor | `PASS` |
| **System RAM** | 4 GB Minimum (8 GB Recommended for multi-user LAN) | $\ge$ 8.0 GB RAM | `PASS` |
| **Available Disk Storage** | $\ge$ 20 GB dedicated NVMe/SSD space for database and WAL logs | Dedicated drive partition ($> 50\text{ GB}$) | `PASS` |
| **Network Architecture** | Offline Standalone Workstation or Isolated Clinical LAN | Local 100% Offline (Zero external cloud dependency) | `PASS` |
| **Display Resolution** | $1280 \times 800$ Minimum ($1920 \times 1080$ Recommended) | $1920 \times 1080$ High-Contrast Display | `PASS` |
| **Printers & Interfaces** | Direct Windows Laser Spooler (A4) + Thermal Barcode Printer (ZPL) | Direct Spooler & 203/300 DPI Thermal Roll Driver | `PASS` |

---

## 3. Binary Provenance & Authenticode Signature Verification

### 3.1 Digital Certificate Inspection
ISIS Lab distribution binaries and setup packages are signed with a dedicated SHA-256 Authenticode digital certificate:
- **Signer Identity (CN):** `Kamal Ashour from ISIS Lab maintainers`
- **Developer / Publisher:** `ISIS Lab maintainers` ([github.com/KamalAsh0ur/isislab](https://github.com/KamalAsh0ur/isislab))
- **Contact:** `[removed]`
- **Hash Algorithm:** `SHA-256`
- **Certificate Authority:** Local Trusted Laboratory Publisher Certificate (`packaging/ISISLab.cer`)

### 3.2 Executable Checksums & Integrity
| File Name | Target Location | Verification Command | Expected Status |
|---|---|---|:---:|
| `isislab.exe` | `%ProgramFiles%\ISIS lab\bin\` | `Get-AuthenticodeSignature bin\isislab.exe` | `Valid / Signed` |
| `OpenSylab.exe` | `%ProgramFiles%\ISIS lab\bin\` | Compatibility Alias Link | `Present / Linked` |
| `isislab.lic` | `config/secrets/` | HMAC-SHA256 Machine License | `Enterprise Active` |

---

## 4. Independent Data Layer Architecture Verification

ISIS Lab strictly separates software binaries from clinical laboratory data to guarantee zero data loss during updates or uninstallation:
- **Canonical Data Root:** `D:\ISISlabData`
- **Registry Key:** `HKLM\SOFTWARE\ISISlab\DataDir` $\rightarrow$ `D:\ISISlabData`
- **Configuration Manifest:** `D:\ISISlabData\isislab_data.manifest`

### Directory Scaffolding Checklist
| Directory Path | Clinical Function | Permissions Verified | Status |
|---|---|---|:---:|
| `D:\ISISlabData\database\` | Stores primary SQLite database (`opensylab.db`), `-wal`, and `-shm` files | Read/Write (Restricted to Lab Admin) | `PASS` |
| `D:\ISISlabData\files\attachments\` | Stores patient requisition scans, consent forms, external referral PDFs | Read/Write | `PASS` |
| `D:\ISISlabData\files\reports\` | Stores generated vector PDF diagnostic clinical reports | Read/Write | `PASS` |
| `D:\ISISlabData\files\exports\` | Temporary staging for ISO 15189 CSV/Excel audit log exports | Read/Write | `PASS` |
| `D:\ISISlabData\config\secrets\` | Workstation cryptographic keys, JWT HMAC secret, and machine license | Read-Only (Local System / Admin) | `PASS` |
| `D:\ISISlabData\audit\` | Immutable HMAC audit log dumps and verification snapshots | Append-Only | `PASS` |
| `D:\ISISlabData\temp\` | Temporary spooling directory for Zebra thermal ZPL printing | Read/Write | `PASS` |

---

## 5. Persistence Engine & SQLite Database Integrity

```sql
-- Database Integrity Verification Checklist
PRAGMA integrity_check;          -- Expected: "ok"
PRAGMA journal_mode;             -- Expected: "wal" (Write-Ahead Logging)
PRAGMA synchronous;              -- Expected: 1 (NORMAL, high-performance power-safe)
PRAGMA foreign_keys;             -- Expected: ON
SELECT MAX(version) FROM schema_migrations; -- Expected: 34
```

| Verification Check | Verification Standard | Result | Status |
|---|---|---|:---:|
| **SQLite Integrity Check** | `PRAGMA integrity_check;` returns `ok` | Result: `ok` (0 page corruptions) | `PASS` |
| **Write-Ahead Logging** | `PRAGMA journal_mode;` returns `wal` | Result: `wal` (non-blocking concurrent reads) | `PASS` |
| **Foreign Key Constraints** | `PRAGMA foreign_keys;` returns `1` | Result: `1` (relational consistency enforced) | `PASS` |
| **Active Schema Version** | Schema migrations table contains up to Migration 34 | Result: `34` (B2B, QC, Analyzers, Expenses) | `PASS` |

---

## 6. Installation Qualification Acceptance Sign-off

| Phase | Performed By | Signature | Date | Result |
|---|---|---|---|:---:|
| **Hardware & OS Verification** | Lead Technologist | `[SIGNED]` | 2026-10-17 | **PASSED** |
| **Binary & Signature Audit** | QA Auditor | `[SIGNED]` | 2026-10-17 | **PASSED** |
| **Data Layer & Scaffolding** | Systems Administrator | `[SIGNED]` | 2026-10-17 | **PASSED** |
| **Database & Schema Check** | Lead Software Validator | `[SIGNED]` | 2026-10-17 | **PASSED** |

**IQ Final Conclusion:** The installation of ISIS Lab v1.1.0 meets all prerequisite hardware, operating system, directory, and cryptographic integrity requirements under ISO 15189:2022. The system is formally approved for **Operational Qualification (OQ)**.
