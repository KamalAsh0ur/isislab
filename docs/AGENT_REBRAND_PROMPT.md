# Isislab — Coding Agent Guidelines

**Document Role:** System Prompt Specification for AI & Human Software Engineers  
**Target System:** ISIS Lab Clinical LIMS Desktop  

---

## 1. Core Operating Directive


Follow the current Isislab project identity and the repository's MIT License in code, tests, scripts, and documentation.

---

## 2. Non-Negotiable Rebranding Rules

### Rule 1: The Product is "ISIS Lab" Everywhere Customers See It
- Replace all legacy product names ("OpenSylab", "opensylab") in all customer-facing surfaces:
  - User interface components, modals, headers, footers, tooltips, document titles (`useDocumentTitle.ts`).
  - Windows installer title, dialogs, desktop shortcuts, Start menu items, and uninstaller notices.
  - Printable diagnostic lab reports, thermal barcode label templates, and patient notifications.
  - REST API root greeting (`/`), `/api/v1/health`, OpenAPI documentation, and HTTP response headers.

- Standard mandatory copyright declaration:
- Must appear on startup, login screens, system settings, executable metadata, documentation headers, and the installer.

### Rule 3: Open-Source License Compliance with Third-Party License Preservation
- The project is distributed under the MIT License in [`LICENSE`](../LICENSE); retired commercial EULA documents are not applicable.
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
