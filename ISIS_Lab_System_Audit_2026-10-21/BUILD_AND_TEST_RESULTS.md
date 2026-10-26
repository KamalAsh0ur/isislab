# ISIS Lab — Build, Test & Packaging Audit Results

**Audit Date:** 2026-10-21 (Updated with Reproducible Packaging & Assertion Audit)  
**Project:** ISIS Lab Desktop v1.1.0  
**Owner & Developer:** ISIS Lab maintainers (Kamal Ashour)  
**Host Environment:** Windows 11 Pro (OS Build 10.0.22631.0)  
**Architecture:** x86_64 / amd64  
**Working Directory:** `D:\isislab`  
**Git Branch / Commit:** `main` @ `34723293b4aab1184e2ec7f9df2fd3309d4fc52a`  

---

## 1. Toolchain & Environment Baseline

| Component | Path / Command | Detected Version | Status |
|---|---|---|---|
| **C++ Compiler** | `D:\isislab\mingw64\mingw64\bin\gcc.exe` | MinGW-w64 GCC 13.2.0 (POSIX threads, SEH) | Available & Verified |
| **C++ Linker** | `D:\isislab\mingw64\mingw64\bin\g++.exe` | GNU ld (GNU Binutils) 2.41 | Available & Verified |
| **Build System** | `cmake` | CMake version 4.4.3 | Available & Verified |
| **Make Program** | `D:\isislab\mingw64\mingw64\bin\mingw32-make.exe` | GNU Make 4.4.1 | Available & Verified |
| **JavaScript Runtime** | `node.exe` | Node.js v24.18.0 | Available & Verified |
| **Package Manager** | `npm.cmd` | npm 11.16.0 | Available & Verified |
| **Scripting Engine** | `python.exe` | Python 3.12.5 (tags/v3.12.5:ff52845) | Available & Verified |
| **Shell** | `powershell.exe` & `cmd.exe` | PowerShell 5.1.22621.4391 / Windows Command Shell | Available & Verified |
| **Installer Compiler** | `C:\Users\Kemmy\AppData\Local\Programs\Inno Setup 6\iscc.exe` | Inno Setup 6.7.3 (Jordan Russell / Martijn Laan) | **Available & Verified (Reproducible)** |
| **Code Signing Utility** | `signtool.exe` / PowerShell PKI Module | Windows 10/11 SDK & PowerShell PKI | Available (Public CA Required for Release) |

---

## 2. Build Targets & Execution Matrix

| Target / Build Step | Configuration | Invocation Command | Exit Code | Result | Generated Artifact | Evidence / Notes |
|---|---|---|---|---|---|---|
| **C++ Backend Test Suite** | MinGW64 / C++17 | `$env:PATH = 'D:\isislab\mingw64\mingw64\bin;' + $env:PATH; cmake --build D:\isislab\build --target opensylab_tests` | 0 | **PASS** | `D:\isislab\build\bin\opensylab_tests.exe` | Clean compilation. Zero compiler warnings or errors. |
| **C++ Backend Test Suite Execution** | Isolated In-Memory SQLite | `$env:PATH = 'D:\isislab\mingw64\mingw64\bin;' + $env:PATH; & D:\isislab\build\bin\opensylab_tests.exe` | 0 | **PASS** | Test run console report | **278 passed, 0 failed** across 22 test suites (duration: 2m 22s). |
| **License Manager Test Suite** | MinGW64 / C++17 | `$env:PATH = 'D:\isislab\mingw64\mingw64\bin;' + $env:PATH; cmake --build D:\isislab\build --target test_license_manager` | 0 | **PASS** | `D:\isislab\build\bin\test_license_manager.exe` | Cryptographic license verification tests. |
| **License Manager Execution** | Cryptographic Unit Test | `$env:PATH = 'D:\isislab\mingw64\mingw64\bin;' + $env:PATH; & D:\isislab\build\bin\test_license_manager.exe` | 0 | **PASS** | Test run console report | **15 passed, 0 failed** (15 tests total). |
| **C++ Server Binary (`isislab`)** | MinGW64 / C++17 Release | `$env:PATH = 'D:\isislab\mingw64\mingw64\bin;' + $env:PATH; cmake --build D:\isislab\build --target isislab` | 0 | **PASS** | `D:\isislab\build\bin\isislab.exe` | Native desktop Windows server executable with Windows PE resource icon. |
| **C++ Server Binary (`OpenSylab` alias)** | MinGW64 / C++17 Release | `$env:PATH = 'D:\isislab\mingw64\mingw64\bin;' + $env:PATH; cmake --build D:\isislab\build --target OpenSylab` | 0 | **PASS** | `D:\isislab\build\bin\OpenSylab.exe` | Backward compatibility binary alias. Identical build hash. |
| **Keygen Target** | MinGW64 / C++17 | `$env:PATH = 'D:\isislab\mingw64\mingw64\bin;' + $env:PATH; cmake --build D:\isislab\build --target keygen` | 0 | **PASS** | `D:\isislab\build\bin\keygen.exe` | Developer offline machine license key generator. |
| **Frontend Production Build** | Vite 5.2 / TypeScript / React | `cmd /c "npm run build"` (in `frontend/`) | 0 | **PASS** | `frontend/dist/` (assets, chunks, index.html) | Built in 10.25s. All bundles chunked under threshold. |
| **Frontend Test Suite** | Vitest v1.6.0 / jsdom | `cmd /c "npm test -- --run"` (in `frontend/`) | 0 | **PASS** | Console test summary | **18 test files passed, 133 tests passed (100% clean)**. |
| **Rebrand Compliance Scanner** | Python 3.12 AST & Text Analysis | `python tools/rebrand_scanner.py` | 0 | **PASS** | 5 compliance verification checks | All 5 checks PASSED (zero customer-facing legacy leaks). |
| **Inno Setup Source Build** | Inno Setup 6.7.3 CLI | `& "C:\Users\Kemmy\AppData\Local\Programs\Inno Setup 6\iscc.exe" D:\isislab\packaging\isislab.iss` | 0 | **PASS** | `packaging/Output/ISIS-Lab-Setup-v1.1.0.exe` (29.25 MB) | **Reproducible source build confirmed.** Compiled in 78.5s. |
| **Installer Signature Status** | Authenticode Inspection | `powershell -ExecutionPolicy Bypass -File tools/verify_installer.ps1` | 0 | **NOT SIGNED (FRESH BUILD)** | Console report | Fresh compile verified. Requires signing with Public CA certificate. |

---

## 3. Qualitative Test Assertion Audit

Raw test counts (278 backend tests and 133 frontend tests) were subjected to rigorous qualitative examination to establish what they actually prove:

### 3.1 What the Tests Explicitly Prove
1. **Schema Integrity & Migrations 1–34 (`test_migrations.cpp`):**
   - Proves schema idempotency: executing migrations sequentially on a fresh database applies all 34 migrations warning-free.
   - Proves version table tracking: `schema_migrations` contains all 34 records with timestamps.
2. **Audit Trail Cryptographic Chain (`test_audit_chain.cpp`):**
   - Proves HMAC-SHA256 tamper detection: directly modifying an `audit_log` row in SQLite invalidates the hash chain check and flags corruption.
3. **Quality Control & Westgard Rules (`test_quality_control_and_analyzers.cpp`):**
   - Proves statistical multi-rule triggers: simulated runs exceeding $1_{2s}, 1_{3s}, 2_{2s}, R_{4s}, 4_{1s}, 10_{\bar{x}}$ reliably trip warning or rejection states.
4. **License Manager Cryptographic Boundaries (`test_license_manager.cpp`):**
   - Proves signature tamper detection, machine fingerprint validation, and expiration dates.
5. **Authorization Checks & RBAC (`test_api.cpp`):**
   - Proves role boundaries: technician or receptionist roles attempting verification or user deletion receive HTTP 403 Forbidden.
   - Proves unauthenticated requests receive HTTP 401 Unauthorized.
6. **Frontend State & Calculations (`vitest`):**
   - Proves reference interval comparison, biological critical panic flags, and order financial arithmetic (subtotal, discounts, net).

### 3.2 What the Tests Do NOT Prove (Provisional Areas)
1. **Physical Laboratory Hardware Integration:** Tests do NOT prove that physical Zebra/Xprinter thermal printers or physical RS-232 serial cables will communicate without hardware timing or buffer overrun issues.
2. **Post-Upgrade Data Migration Under Load:** Tests execute on small synthetic databases; they do not simulate migrating a multi-gigabyte historical database with millions of test results.
3. **Automated Desktop E2E Workflow:** While component tests pass, an automated browser/desktop E2E test verifying end-to-end clicks from login through sample collection to print output does not currently exist.

---

## 4. Reproducible Source Build Verification

On 2026-10-21, a complete from-source compilation was executed using the pinned Inno Setup 6.7.3 compiler:

- **Compiler Invocation:**
  ```powershell
  & "C:\Users\Kemmy\AppData\Local\Programs\Inno Setup 6\iscc.exe" D:\isislab\packaging\isislab.iss
  ```
- **Duration:** 78.547 seconds
- **Output Artifact:** `D:\isislab\packaging\Output\ISIS-Lab-Setup-v1.1.0.exe`
- **Output Size:** 30,668,691 bytes (29.25 MB)
- **Metadata Inspection via `verify_installer.ps1`:**
  - File Description: `ISIS Lab Clinical LIMS Desktop Installer`
  - Company Name: `Kamal Ashour from ISIS Lab maintainers`
  - Product Name: `ISIS Lab`
  - Product Version: `1.1.0`
  - Legal Copyright: `Copyright © 2026 Kamal Ashour from ISIS Lab maintainers. All rights reserved.`
  - Signature Status: `NotSigned` (freshly compiled; ready for commercial signing pipeline).

**Conclusion:** The claim that installer builds are blocked has been resolved. The development environment has Inno Setup 6.7.3 available and can produce clean, repeatable release installers from source.
