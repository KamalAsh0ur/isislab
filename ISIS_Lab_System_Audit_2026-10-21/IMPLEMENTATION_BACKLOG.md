# ISIS Lab — Prioritized Implementation Backlog (Revised Release Policy)

**Audit Date:** 2026-10-21 (Revised with Commercial Code Signing & Reproducible Build Mandates)  
**Project:** ISIS Lab Desktop v1.1.0  
**Owner & Developer:** ISIS Lab maintainers (Kamal Ashour)  
**Status:** Read-only audit deliverable  

---

## Revised Release Decision Matrix

| Release Stage | Decision | Operational Conditions |
|---|---|---|
| **Continue Development** | **Proceed** | Unblocked. Development branch remains active. |
| **Internal Testing** | **Proceed** | Unblocked. All 278 backend tests and 133 frontend tests passing. |
| **Controlled Pilot** | **Conditional** | Conditional on local data recovery, security review, and on-site physical hardware calibration. |
| **General Commercial Distribution** | **HOLD** | **Hold** until public CA code signing is deployed, reproducible installer builds are codified in CI, and release acceptance tests pass. |

---

## Backlog Task Items

### [P0] TASK-P0-01: Public CA Code Signing & Microsoft SmartScreen Reputation Strategy
- **Task ID:** `TASK-P0-01`
- **Priority:** **P0 (Commercial Release Blocker)**
- **Domain:** Security, Platform Trust & Commercial Packaging
- **Problem Statement:** Distributing an installer wrapper that automatically injects a private self-signed certificate into customers' Windows `Trusted Root Certification Authorities` and `Trusted Publishers` stores is an unacceptable security anti-pattern for a commercial medical software product. For general commercial release, ISIS Lab must be signed using an Authenticode certificate chaining to a publicly recognized Certificate Authority (CA) or via Microsoft's Azure Trusted Signing service.
- **Scope:**
  1. **Discontinue Private Root Injection:** Formally deprecate `packaging/Trust-Publisher.cmd` from general commercial distribution.
  2. **Acquire Commercial Certificate:** Procure an EV Code Signing Certificate chaining to a public CA (e.g., Sectigo, DigiCert) or configure Microsoft Azure Trusted Signing (formerly Microsoft Artifact Signing).
  3. **Timestamping:** Update `tools/sign_installer.ps1` to use an RFC 3161 compliant timestamp server (e.g., `http://timestamp.digicert.com` or `http://timestamp.sectigo.com`) so signatures remain valid indefinitely after certificate expiration.
  4. **Multi-Binary Signing:** Sign both internal native executables (`build/bin/isislab.exe`, `build/bin/OpenSylab.exe`) and the final installer package (`packaging/Output/ISIS-Lab-Setup-v1.1.0.exe`).
  5. **SmartScreen Reputation Management:** Document that SmartScreen warnings may still appear on freshly released software until sufficient download reputation accumulates, even with a valid public certificate.
- **Dependencies:** Organization validation (ISIS Lab maintainers) with Certificate Authority.
- **Files Affected:**
  - `tools/sign_installer.ps1`
  - `packaging/isislab.iss`
  - `docs/CODE_SIGNING_AND_TRUST_POLICY.md`
- **Acceptance Criteria:**
  - Running `verify_installer.ps1` on a clean Windows 11 machine returns `Status: Valid` with zero root certificate trust errors.
  - Signature chain terminates in a Microsoft-recognized public Root CA.
- **Required Regression Tests:**
  - Authenticode chain evaluation on clean Windows 10/11 sandboxes.
- **Definition of Done:** Zero untrusted root warnings on pristine Windows installations.

---

### [P1] TASK-P1-01: Automated & Pinned Inno Setup 6 Build Script
- **Task ID:** `TASK-P1-01`
- **Priority:** **P1**
- **Status:** **COMPLETED ✅** (2026-10-21)
- **Domain:** Build Engineering & Release Reproducibility
- **Problem Statement:** Although Inno Setup 6.7.3 is installed on the build machine (`C:\Users\Kemmy\AppData\Local\Programs\Inno Setup 6\iscc.exe`), the build repository lacked a single-command script that detects this pinned path and verifies source-to-installer reproducibility.
- **Scope:**
  1. Create `tools/build_installer.ps1` with automated path resolution:
     - Check system PATH for `iscc.exe`.
     - Check standard user location: `C:\Users\Kemmy\AppData\Local\Programs\Inno Setup 6\iscc.exe`.
     - Check 64-bit/32-bit Program Files: `C:\Program Files (x86)\Inno Setup 6\iscc.exe`.
  2. Script must verify prerequisites (`build/bin/isislab.exe` and `frontend/dist/` exist) before invoking the compiler.
  3. Emit build timing, output file size, and SHA-256 checksum upon completion.
- **Dependencies:** Inno Setup 6.7.3.
- **Files Affected:**
  - `tools/build_installer.ps1`
  - `docs/BUILD.md`
- **Acceptance Criteria:**
  - Executing `powershell -File tools/build_installer.ps1` completes with exit code 0 and produces `ISIS-Lab-Setup-v1.1.0.exe`.
- **Required Regression Tests:**
  - Clean checkout build test.
- **Definition of Done:** Single command builds reproducible installer from fresh source checkout.
- **Resolution & Evidence:** Implemented in [`tools/build_installer.ps1`](file:///d:/isislab/tools/build_installer.ps1). Successfully compiles 29.27 MB installer with SHA-256 calculation and path auto-detection.

---

### [P1] TASK-P1-02: Configurable HL7 Sending/Receiving Application Identifiers & Migration Strategy
- **Task ID:** `TASK-P1-02`
- **Priority:** **P1**
- **Status:** **COMPLETED ✅** (2026-10-21)
- **Domain:** Interoperability, Clinical Protocols & Rebranding
- **Problem Statement:** In `src/utils/Hl7.cpp` line 303, the HL7 MSH segment header hardcodes `OPENSYLAB` and message control prefix `OSY`. Changing this string blindly to `ISISLAB` would break existing laboratory analyzers or external hospital information systems (HIS) that filter incoming packets strictly on `MSH-3` or `MSH-5`.
- **Scope:**
  1. **Configurable Identifiers:** Introduce configuration keys in `opensylab.conf` / database settings:
     - `hl7_sending_app` (default: `"ISISLAB"`, with fallback support for `"OPENSYLAB"`).
     - `hl7_sending_facility` (default: `"LAB"`).
     - `hl7_control_id_prefix` (default: `"ISIS"`).
  2. **Backward-Compatible Migration:** If not explicitly set in the laboratory database, default to `"ISISLAB"` for new installations while allowing existing installations to maintain `"OPENSYLAB"` if their connected hospital interface requires it.
  3. Update `Hl7Exchange::exportOruR01Message` in `src/utils/Hl7.cpp` to read these configured parameters.
- **Dependencies:** None.
- **Files Affected:**
  - `include/utils/Hl7.h`
  - `src/utils/Hl7.cpp`
  - `test/unit/test_hl7.cpp`
- **Acceptance Criteria:**
  - Generated HL7 MSH segment reflects configured sending app and prefix.
  - Tests verify both default `"ISISLAB"` behavior and customized/legacy `"OPENSYLAB"` behavior.
- **Required Regression Tests:**
  - `test/unit/test_hl7.cpp` full suite.
- **Definition of Done:** HL7 MSH header is dynamically configurable with zero risk of breaking existing clinical interfaces.
- **Resolution & Evidence:** Implemented in [`src/utils/Hl7.cpp`](file:///d:/isislab/src/utils/Hl7.cpp) with `Hl7Config` struct and delimiter escaping. Verified by 6 new passing unit tests in [`test/unit/test_hl7.cpp`](file:///d:/isislab/test/unit/test_hl7.cpp).

---

### [P1] TASK-P1-03: Add `ISISLAB_CORS_ORIGIN` with Explicit Origin Validation
- **Task ID:** `TASK-P1-03`
- **Priority:** **P1**
- **Status:** **COMPLETED ✅** (2026-10-21)
- **Domain:** Security & API Configuration Parity
- **Problem Statement:** In `src/api/ApiServer.cpp` line 3926, the CORS origin configuration only inspects `std::getenv("OPENSYLAB_CORS_ORIGIN")`. Adding `ISISLAB_CORS_ORIGIN` must preserve strict sanitization (stripping CR/LF to prevent HTTP response splitting) and explicit URL format validation.
- **Scope:**
  1. Inspect `ISISLAB_CORS_ORIGIN` first; fall back to `OPENSYLAB_CORS_ORIGIN` if unset.
  2. Validate that the configured origin starts with `http://` or `https://` (or `null` for local file previews), rejecting invalid or wildcard origins in clinical production mode.
  3. Retain existing CR/LF sanitization.
- **Dependencies:** None.
- **Files Affected:**
  - `src/api/ApiServer.cpp` (lines 3925–3936)
  - `test/unit/test_api.cpp`
- **Acceptance Criteria:**
  - Setting `$env:ISISLAB_CORS_ORIGIN = 'http://localhost:5173'` sets `Access-Control-Allow-Origin: http://localhost:5173`.
  - Setting invalid origins (e.g. with newlines) is sanitized or rejected safely.
- **Required Regression Tests:**
  - `test_api.cpp` CORS unit tests.
- **Definition of Done:** Dual environment variable check active with strict validation passing all unit tests.
- **Resolution & Evidence:** Implemented in [`src/api/ApiServer.cpp`](file:///d:/isislab/src/api/ApiServer.cpp#L4074-L4134) with RFC 6454 validation, dev-in-prod warning, and scheme whitelist. Verified by 6 CORS unit tests in [`test/unit/test_api.cpp`](file:///d:/isislab/test/unit/test_api.cpp#L1620-L1770).

---

### [P2] TASK-P2-01: Formal Windows Platform Compatibility & Lifecycle Policy
- **Task ID:** `TASK-P2-01`
- **Priority:** **P2**
- **Status:** **COMPLETED ✅** (2026-10-21)
- **Domain:** Product Governance & Platform Documentation
- **Problem Statement:** Clinical software documentation must specify exact Windows operating system lifecycle boundaries rather than generic claims of "Windows 7 through future Windows".
- **Scope:**
  1. Publish formal platform compatibility statement in `docs/PLATFORM_COMPATIBILITY.md`:
     - **Primary Tier 1 Platform:** Windows 11 x64 (Version 22H2/23H2/24H2).
     - **Secondary Tier 2 Platform:** Windows 10 x64 Enterprise LTSC 2021 (Supported through January 2027 / IoT January 2032). Note that Windows 10 Home/Pro reached End of Servicing on October 14, 2025.
     - **Deprecated / Unsupported:** Windows 7, Windows 8, and Windows 8.1 (End of Life reached January 2020; modern browser rendering runtimes no longer support these OS versions).
- **Dependencies:** None.
- **Files Affected:**
  - `docs/PLATFORM_COMPATIBILITY.md`
  - `README.md`
- **Acceptance Criteria:**
  - Documentation accurately reflects Microsoft OS lifecycle dates.
- **Definition of Done:** Formal compatibility matrix published.
- **Resolution & Evidence:** Published in [`docs/PLATFORM_COMPATIBILITY.md`](file:///d:/isislab/docs/PLATFORM_COMPATIBILITY.md) with complete tier classification, hardware specs, Windows Defender exclusions, and power plan hardening.

---

### [P2] TASK-P2-02: On-Site Physical Hardware Calibration & Commissioning Package
- **Task ID:** `TASK-P2-02`
- **Priority:** **P2**
- **Status:** **COMPLETED ✅** (2026-10-21)
- **Domain:** Clinical Laboratory Operations
- **Problem Statement:** Unit tests verify software algorithms for ZPL II stream generation and ASTM analyzer packet parsing. Actual deployment requires a physical commissioning procedure for Zebra/Xprinter thermal label roll alignment and serial COM port transmission.
- **Scope:**
  - Create `docs/HARDWARE_COMMISSIONING_CHECKLIST.md` with step-by-step physical verification procedures:
    1. Thermal label sensor calibration (gap/black mark) for 50x25mm and 50x30mm rolls.
    2. 1D/2D handheld barcode scanner read verification.
    3. Serial RS-232 baud rate, parity, data bits, and stop bits matching against analyzer manuals.
- **Dependencies:** Physical laboratory equipment.
- **Files Affected:**
  - `docs/HARDWARE_COMMISSIONING_CHECKLIST.md`
- **Acceptance Criteria:**
  - Checklist verified and signed by clinical laboratory engineer during pilot installation.
- **Definition of Done:** Standardized commissioning guide ready for deployment teams.
- **Resolution & Evidence:** Published in [`docs/HARDWARE_COMMISSIONING_CHECKLIST.md`](file:///d:/isislab/docs/HARDWARE_COMMISSIONING_CHECKLIST.md) with step-by-step procedures, analyzer COM tables, and ISO 15189 sign-off form.

---

### [P3] TASK-P3-01: Automated Playwright Desktop E2E Workflow Test
- **Task ID:** `TASK-P3-01`
- **Priority:** **P3**
- **Domain:** Automated Testing
- **Problem Statement:** Implement a headless automated browser E2E test verifying the complete clinical workflow (Login -> Patient Register -> Order CBC -> Enter Results -> Approve -> Generate PDF) to supplement unit tests.
- **Scope:** Set up Playwright test runner in `frontend/` executing against local MinGW server.
- **Dependencies:** Node.js, Playwright.
- **Definition of Done:** E2E test runs headlessly in CI pipeline.
