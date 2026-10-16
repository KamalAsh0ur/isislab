# ISIS Lab — Strict Technical Rebranding Specification

**Document Version:** 1.0.0  
**Effective Date:** 2026-10-15  
**Owner & Publisher:** ISIS Lab maintainers ([github.com/KamalAsh0ur/isislab](https://github.com/KamalAsh0ur/isislab))  
**Copyright:** Copyright © 2026 ISIS Lab maintainers. All rights reserved in ISIS Lab-owned original materials and modifications, subject to applicable third-party licenses.

---

## 1. Executive Summary & Purpose

This specification governs the commercial rebranding of the software application from legacy upstream identifiers ("OpenSylab") to **ISIS Lab**, developed and published by **ISIS Lab maintainers**.

Under Egyptian Law No. 82 of 2002 on the Protection of Intellectual Property Rights (Book Three: Copyright and Neighboring Rights) and international copyright treaties (Berne Convention, TRIPS), computer software and clinical databases are recognized as protected works. This document establishes strict rules for:
1. Customer-facing brand replacement across all visual and communicative interfaces.
2. Preservation of critical technical compatibility hooks and data integrity.
3. Seamless zero-loss data migration for existing laboratory installations.
4. Hard release gates and automated verification tests.

---

## 2. Rule 1: Customer-Facing Rebranding Matrix

The product must be identified as **ISIS Lab** (or **ISISlab Desktop**) everywhere customers, lab directors, technicians, patients, and external systems interact with it.

| Surface | Legacy String / Identifier | Required Commercial Replacement | Scope & Policy |
|---|---|---|---|
| **Product Name** | OpenSylab / opensylab | **ISIS Lab** (or **ISISlab Desktop**) | All customer-facing titles, dialogs, screens, and menus. |
| **System Owner / Vendor** | (Generic / Upstream Community) | **ISIS Lab maintainers** ([github.com/KamalAsh0ur/isislab](https://github.com/KamalAsh0ur/isislab)) | Mandatory company accreditation on login, sidebar, settings, reports, and installer. |
| **Windows Installer** | OpenSylab-Setup / opensylab.iss | **ISIS-Lab-Setup-v1.1.0.exe** (`packaging/opensylab.iss`) | Installer title, publisher info, wizard headers, EULA presentation. |
| **Windows Executable** | OpenSylab.exe | **isislab.exe** (with `OpenSylab.exe` symlink/binary alias for backwards compatibility) | Executable metadata, file description, copyright, product name. |
| **Start Menu & Shortcuts** | OpenSylab / Start OpenSylab | **ISIS Lab** / **Stop ISIS Lab** | Windows Start Menu and Desktop shortcuts. |
| **Browser Document Title** | `[Page] \| OpenSylab` | `[Page] \| ISIS Lab` | Managed via `useDocumentTitle.ts`. |
| **HTML Root Title** | OpenSylab | **ISIS Lab — Clinical Laboratory Information Management System** | `frontend/index.html`. |
| **Diagnostic PDF Reports** | OpenSylab Laboratory Report | **ISIS Lab Advanced Clinical Laboratory** (or blank for pre-printed letterhead) | ISO 15189:2022 compliant reports. |
| **Thermal Barcode Labels** | OpenSylab Barcode | **ISIS Lab Barcode Engine** | Hardware thermal rolls (ZPL II / browser print). |
| **WhatsApp Messages** | OpenSylab LIMS Notification | **معامل إيزيس للتحاليل الطبية (ISIS Lab)** | Automated E.164 patient notifications. |
| **REST API Greeting** | `{"name":"OpenSylab"}` | `{"name":"ISIS Lab Diagnostic LIMS Engine","vendor":"ISIS Lab maintainers"}` | Root API endpoint (`GET /`). |
| **System Settings** | OpenSylab System Info | **ISIS Lab System Settings & Data Architecture** | Settings page corporate branding and disk gauges. |

---

## 3. Rule 2: Technical Identifiers to Preserve

To ensure 100% backward compatibility, prevent database corruption, and respect upstream open-source licenses, the following identifiers **MUST BE PRESERVED**:

### A. Database Schema & Migration Integrity
1. **Existing SQLite Schema Tables & Columns:** Never rename existing table columns (e.g. `audit_log`, `test_results`, `orders`, `samples`, `patients`) that would invalidate migration history.
2. **Migration Registry:** The `migrations` table containing versions 1 through 29 must remain intact. Never re-number or delete existing migration records.
3. **Audit Trail Cryptographic Chains:** The HMAC-SHA256 signature chain across `audit_log` records must never be recalculated or modified, as doing so violates ISO 15189:2022 regulatory traceability.

### B. Upstream Licensing & Attribution (Rule 3)
1. **MIT License Notice:** The upstream OpenSylab copyright notice (`Copyright (c) 2024-2026 OpenSylab Contributors`) must be retained in `THIRD_PARTY_LICENSES.md` and the binary distribution package.
2. **Third-Party Libraries:** SQLite (Public Domain), OpenSSL (Apache-2.0), jwt-cpp (MIT), nlohmann_json (MIT), spdlog (MIT) notices must remain intact.

### C. Fallback Discovery Hooks (Rule 4)
1. **Configuration File:** Read `isislab.conf` first; if absent, read `opensylab.conf`.
2. **Registry Keys:** Read `HKLM\SOFTWARE\ISISlab\DataDir` first; if absent, read `HKLM\SOFTWARE\OpenSylab\DataDir`.
3. **Environment Variables:**
   - Read `ISISLAB_DATA_DIR` -> fallback to `OPENSYLAB_DATA_DIR`.
   - Read `ISISLAB_AUDIT_HMAC_KEY` -> fallback to `OPENSYLAB_AUDIT_HMAC_KEY`.
   - Read `ISISLAB_JWT_SECRET` -> fallback to `OPENSYLAB_JWT_SECRET`.
4. **Browser LocalStorage:**
   - Read `isislab_jwt_token` -> fallback to `opensylab_jwt_token`.
   - Read `isislab_user_info` -> fallback to `opensylab_user_info`.

---

## 4. Rule 4: Data Preservation Guarantee

Rebranding must **NEVER** silently overwrite, relocate, or delete customer data:
1. **Database Discovery:** If `isislab.db` does not exist in `%DATA_DIR%\database\`, but `opensylab.db` is present, the engine must open and continue using `opensylab.db` without interruption.
2. **Uninstaller Safety:** Inno Setup uninstaller must **NEVER** include the data directory (`D:\ISISlabData`) in `[UninstallDelete]`.
3. **Reinstallation Safety:** Running the installer over an existing installation must detect existing data directories via Registry and offer a "Re-link Existing Data" option.

---

## 5. Rule 5: Release Blocking Criteria (Gatekeeper Checklist)

A release build is **BLOCKED** from deployment if any of the following occur:
- [ ] Any user-facing screen, modal, button, report, or window displays "OpenSylab".
- [ ] Windows file properties of `isislab.exe` do not display ISIS Lab maintainers copyright and ISIS Lab product metadata.
- [ ] Windows installer fails to present the Commercial EULA during setup.
- [ ] Upstream MIT attribution is missing from the distribution package.
- [ ] An upgrade or reinstall over existing laboratory data modifies or truncates active patient records.
- [ ] `tools/rebrand_scanner.py` returns any exit code other than 0.
