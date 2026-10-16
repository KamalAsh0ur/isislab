# ISIS Lab — Release Acceptance Test Protocol (Commercial Rebrand)

**Document Code:** RAT-ISISLAB-1.1.0  
**Target:** ISIS Lab Clinical Desktop Application  
**Publisher:** ISIS Lab maintainers ([github.com/KamalAsh0ur/isislab](https://github.com/KamalAsh0ur/isislab))  
**Copyright:** Copyright © 2026 ISIS Lab maintainers. All rights reserved in ISIS Lab-owned original materials and modifications, subject to applicable third-party licenses.

---

## 1. Scope & Verification Matrix

This acceptance test protocol defines the mandatory gatekeeper verification required prior to any commercial customer deployment of ISIS Lab.

```
┌────────────────────────────────────────────────────────────────────────┐
│                   COMMERCIAL RELEASE GATEKEEPER                        │
├──────────────────┬──────────────────┬──────────────────┬───────────────┤
│ 1. BRANDING      │ 2. LICENSING     │ 3. INSTALLER     │ 4. DATA       │
│ Zero legacy leaks│ EULA & MIT audit │ Inno Setup clean │ Zero data loss│
└──────────────────┴──────────────────┴──────────────────┴───────────────┘
```

---

## 2. Test Suite 1: Customer-Facing Branding Inspection

| Test ID | Verification Step | Expected Result | Status |
|---|---|---|:---:|
| **BR-01** | Open browser to local frontend dashboard (`http://localhost/` or dev server). Inspect page title in browser tab. | Tab displays `Dashboard \| ISIS Lab`. Zero occurrences of legacy name. | [ ] |
| **BR-02** | Inspect HTML page source `<title>` tag. | Contains `ISIS Lab - Clinical Laboratory Information System`. | [ ] |
| **BR-03** | Inspect Sidebar and Login view footers. | Displays official ISIS Lab maintainers logo, copyright notice, and link to `github.com/KamalAsh0ur/isislab`. | [ ] |
| **BR-04** | Inspect System Settings page (`/settings`). | Displays "ISIS Lab maintainers — ISIS Lab System & Licensing" with ISO 15189 compliance card and active EULA link. | [ ] |
| **BR-05** | Trigger Result Print Modal for complete order and single test certificate. | Branded report shows "معامل إيزيس للتحاليل الطبية المتقدمة / ISIS Lab Advanced Clinical Laboratory" (or blank clearance zones when pre-printed letterhead mode is enabled). | [ ] |
| **BR-06** | Query backend root endpoint `GET /` and `GET /api/v1/health`. | Returns JSON with `name: "ISIS Lab Diagnostic LIMS Engine"`, `vendor: "ISIS Lab maintainers"`. | [ ] |
| **BR-07** | Run `python tools/rebrand_scanner.py`. | Returns exit code `0` with 0 customer-facing violations found. | [ ] |

---

## 3. Test Suite 2: Licensing & Rights Notice Verification

| Test ID | Verification Step | Expected Result | Status |
|---|---|---|:---:|
| **LC-01** | Verify root `LICENSE` file. | Contains full Commercial EULA with ISIS Lab maintainers copyright and Egyptian Law No. 82 of 2002 notice. | [ ] |
| **LC-02** | Verify `THIRD_PARTY_LICENSES.md`. | Contains upstream OpenSylab MIT license attribution and third-party notices (SQLite, OpenSSL, jwt-cpp, nlohmann_json, spdlog). | [ ] |
| **LC-03** | Verify Arabic legal EULA draft (`docs/COMMERCIAL_EULA_AR.md`). | Complete Arabic legal draft ready for Egyptian IP attorney review. | [ ] |
| **LC-04** | Right-click `build/bin/isislab.exe` -> Properties -> Details. | File description: "ISIS Lab Clinical LIMS Engine", Company: "ISIS Lab maintainers", Copyright: "Copyright © 2026 ISIS Lab maintainers...". | [ ] |

---

## 4. Test Suite 3: Windows Installer & Uninstaller (`packaging/opensylab.iss`)

| Test ID | Verification Step | Expected Result | Status |
|---|---|---|:---:|
| **IN-01** | Inspect `packaging/opensylab.iss`. | `MyAppName` set to "ISIS Lab", `MyAppPublisher` set to "ISIS Lab maintainers", `MyAppExeName` set to "isislab.exe", installer output named `ISIS-Lab-Setup-v1.1.0`. | [ ] |
| **IN-02** | Verify License presentation in installer wizard. | Installer displays the Commercial EULA and requires user acceptance before proceeding. | [ ] |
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
| **QA-01** | Execute C++ test suite (`opensylab_tests.exe`). | 265 / 265 test cases PASS with 0 failures. | [ ] |
| **QA-02** | Execute Frontend test suite (`npm test -- --run`). | 103 / 103 Vitest test cases PASS with 0 failures. | [ ] |
| **QA-03** | Execute TypeScript compilation (`npx tsc --noEmit`). | Exits with 0 type errors. | [ ] |
| **QA-04** | Verify offline operation. | Application functions 100% locally with network interface disconnected. Zero external HTTP/CDN requests. | [ ] |
