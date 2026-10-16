# ISIS Lab — Master Coding Agent Instruction & Policy (Commercial Rebrand)

**Document Role:** System Prompt Specification for AI & Human Software Engineers  
**Target System:** ISIS Lab Clinical LIMS Desktop  
**Owner:** ISIS Lab maintainers ([github.com/KamalAsh0ur/isislab](https://github.com/KamalAsh0ur/isislab))  
**Copyright:** Copyright © 2026 ISIS Lab maintainers. All rights reserved in ISIS Lab-owned original materials and modifications, subject to applicable third-party licenses.

---

## 1. Core Operating Directive

You are pair-programming on **ISIS Lab**, an enterprise-grade, ISO 15189:2022 compliant Clinical Laboratory Information Management System (LIMS) owned and published by **ISIS Lab maintainers**.

You must enforce the **Commercial Rebrand & Licensing Pack** across every code modification, test case, script, and documentation update.

---

## 2. Non-Negotiable Rebranding Rules

### Rule 1: The Product is "ISIS Lab" Everywhere Customers See It
- Replace all legacy product names ("OpenSylab", "opensylab") in all customer-facing surfaces:
  - User interface components, modals, headers, footers, tooltips, document titles (`useDocumentTitle.ts`).
  - Windows installer title, dialogs, desktop shortcuts, Start menu items, and uninstaller notices.
  - Windows executable metadata (`CompanyName`: "ISIS Lab maintainers", `ProductName`: "ISIS Lab", `FileDescription`: "ISIS Lab Clinical LIMS Engine", `LegalCopyright`: "Copyright © 2026 ISIS Lab maintainers...").
  - Printable diagnostic lab reports, thermal barcode label templates, and patient notifications.
  - REST API root greeting (`/`), `/api/v1/health`, OpenAPI documentation, and HTTP response headers.

### Rule 2: ISIS Lab maintainers Legal Ownership Notice
- ISIS Lab maintainers owns all original materials, architectures, and enhancements it creates.
- Standard mandatory copyright declaration:
  `Copyright © 2026 ISIS Lab maintainers. All rights reserved in ISIS Lab-owned original materials and modifications, subject to applicable third-party licenses.`
- Must appear on startup, login screens, system settings, executable metadata, documentation headers, and the installer.

### Rule 3: Proprietary Commercial Core with Third-Party License Preservation
- The product is distributed under a commercial proprietary EULA ([`docs/COMMERCIAL_EULA_EN.md`](file:///D:/isislab/docs/COMMERCIAL_EULA_EN.md) / [`docs/COMMERCIAL_EULA_AR.md`](file:///D:/isislab/docs/COMMERCIAL_EULA_AR.md)).
- **Mandatory Attribution:** The upstream OpenSylab MIT license notice and all third-party licenses (SQLite, OpenSSL, jwt-cpp, nlohmann/json, spdlog) must remain strictly preserved in [`THIRD_PARTY_LICENSES.md`](file:///D:/isislab/THIRD_PARTY_LICENSES.md) and distributed with the binary release.

### Rule 4: Absolute Zero Data Loss Guarantee
- Rebranding directories, database paths, or registry keys must **never** delete, overwrite, truncate, or reset customer data.
- Seamless fallback chain:
  - Configuration: `isislab.conf` -> `opensylab.conf`
  - Registry: `HKLM\SOFTWARE\ISISlab\DataDir` -> `HKLM\SOFTWARE\OpenSylab\DataDir`
  - Environment: `ISISLAB_DATA_DIR` -> `OPENSYLAB_DATA_DIR`
  - Database: If `isislab.db` is missing, but `opensylab.db` is found in `%DATA_DIR%\database\`, seamlessly attach and use `opensylab.db`.
  - LocalStorage: Check `isislab_jwt_token` -> fallback to `opensylab_jwt_token`.
- Uninstaller must **NEVER** delete user data directories (`D:\ISISlabData`).

### Rule 5: Release Verification Required
- No build is certified without running:
  1. Automated legacy name scanner (`python tools/rebrand_scanner.py`).
  2. Full C++ backend test suite (`opensylab_tests.exe`) -> 100% pass.
  3. Frontend test suite (`npm test -- --run`) -> 100% pass.
  4. TypeScript compilation check (`npx tsc --noEmit`) -> 0 errors.

---

## 3. Prohibited Shortcuts & Anti-Patterns

1. **NO Global Blind Search-and-Replace:** Never blindly replace "opensylab" with "isislab" in database migration files, internal C++ class namespaces (`opensylab::db`), SQLite trigger names, or git histories. Doing so will corrupt active databases and break ISO 15189 HMAC audit signature chains!
2. **NO Hardcoded Cloud Endpoints:** Never introduce remote CDN links, cloud webhooks, or telemetry trackers. ISIS Lab is a pure offline Windows desktop application.
3. **NO Fake Stubs or Unimplemented Handlers:** All rebranding hooks must be backed by real code that compiles and passes automated unit tests.
4. **NO Silent Data Deletion:** Never drop existing tables, columns, or files during an update or rebrand.
