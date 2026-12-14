# Isislab — Release Acceptance Test Protocol

**Document Code:** RAT-ISISLAB-1.1.0  
**Target:** ISIS Lab Clinical Desktop Application  

---

## 1. Scope & Verification Matrix

This protocol describes release-readiness checks for Isislab.

```
┌────────────────────────────────────────────────────────────────────────┐
│                       RELEASE READINESS GATES                          │
├──────────────────┬──────────────────┬──────────────────┬───────────────┤
│ 1. BRANDING      │ 2. LICENSING     │ 3. INSTALLER     │ 4. DATA       │
│ Identity review  │ License audit   │ Installer checks │ Data checks   │
└──────────────────┴──────────────────┴──────────────────┴───────────────┘
```

---

## 2. Test Suite 1: Customer-Facing Branding Inspection

| Test ID | Verification Step | Expected Result | Status |
|---|---|---|:---:|
| **BR-01** | Open browser to local frontend dashboard (`http://localhost/` or dev server). Inspect page title in browser tab. | Tab displays `Dashboard \| ISIS Lab`. Zero occurrences of legacy name. | [ ] |
| **BR-02** | Inspect HTML page source `<title>` tag. | Contains `ISIS Lab - Clinical Laboratory Information System`. | [ ] |
| **BR-05** | Trigger Result Print Modal for complete order and single test certificate. | Branded report shows "معامل إيزيس للتحاليل الطبية المتقدمة / ISIS Lab Advanced Clinical Laboratory" (or blank clearance zones when pre-printed letterhead mode is enabled). | [ ] |
| **BR-07** | Run `python tools/rebrand_scanner.py`. | Returns exit code `0` with 0 customer-facing violations found. | [ ] |

---

## 3. Test Suite 2: Licensing & Rights Notice Verification

| Test ID | Verification Step | Expected Result | Status |
|---|---|---|:---:|
| **LC-02** | Verify `THIRD_PARTY_LICENSES.md`. | Contains upstream OpenSylab MIT license attribution and third-party notices (SQLite, OpenSSL, jwt-cpp, nlohmann_json, spdlog). | [ ] |
| **LC-03** | Verify project license. | `LICENSE` contains the MIT License; retired EULA drafts are identified as superseded. | [ ] |

---

## 4. Test Suite 3: Windows Installer & Uninstaller (`packaging/opensylab.iss`)

| Test ID | Verification Step | Expected Result | Status |
|---|---|---|:---:|
| **IN-02** | Verify license information in the installer wizard. | Installer presents the project license information accurately. | [ ] |
| **IN-03** | Verify Custom Data Directory selection page in installer. | User can choose "New Installation" (creates scaffolded directory) or "Re-link Existing Data" (attaches existing `D:\ISISlabData`). | [ ] |
| **IN-04** | Inspect Registry writes in installer. | Writes `HKLM\SOFTWARE\ISISlab\DataDir` pointing to chosen path. | [ ] |
| **IN-05** | Run Uninstaller on test machine. | Uninstalls program binaries from `%ProgramFiles%\ISIS lab` while leaving user data directory intact without deleting `opensylab.db` or attachments. | [ ] |

---

## 5. Test Suite 4: Data Preservation & Migration Verification

| Test ID | Verification Step | Expected Result | Status |
|---|---|---|:---:|
| **DP-01** | Place an existing `opensylab.db` inside `%DATA_DIR%\database\` without `isislab.db`. Launch `isislab.exe`. | Backend automatically detects and loads `opensylab.db`. All existing patients, samples, and results are immediately accessible. | [ ] |
| **DP-02** | Set legacy environment variables `OPENSYLAB_DATA_DIR` and `OPENSYLAB_AUDIT_HMAC_KEY`. Launch backend. | Backend recognizes legacy environment variables via fallback logic and starts successfully. | [ ] |
| **DP-03** | Trigger online backup via `POST /api/v1/system/backup`. | WAL-consistent backup is created, verified with SHA-256 and `PRAGMA integrity_check`, and cataloged. | [ ] |
| **DP-04** | Perform safe-swap restore via `POST /api/v1/system/restore`. | Pre-restore safety copy (`.pre_restore_bak`) created, database restored, post-restore integrity verified with zero data loss. | [ ] |

---

## 6. Test Suite 5: Quality, Build & Regression Gates

| Test ID | Verification Step | Expected Result | Status |
|---|---|---|:---:|
| **QA-01** | Execute the configured C++ test suite. | All currently registered tests pass with 0 failures. | [ ] |
| **QA-02** | Execute Frontend test suite (`npm test -- --run`). | 103 / 103 Vitest test cases PASS with 0 failures. | [ ] |
| **QA-03** | Execute TypeScript compilation (`npx tsc --noEmit`). | Exits with 0 type errors. | [ ] |
| **QA-04** | Verify offline operation. | Application functions 100% locally with network interface disconnected. Zero external HTTP/CDN requests. | [ ] |
