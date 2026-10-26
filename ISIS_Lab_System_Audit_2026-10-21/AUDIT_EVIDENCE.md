# ISIS Lab — Audit Evidence & Verification Logs

**Audit Date:** 2026-10-21  
**Project:** ISIS Lab Desktop v1.1.0  
**Owner & Developer:** ISIS Lab maintainers (Kamal Ashour)  
**Host Environment:** Windows 11 Pro (OS Build 10.0.22631.0)  
**Repository Path:** `D:\isislab`  
**Git Branch / Commit:** `main` @ `34723293b4aab1184e2ec7f9df2fd3309d4fc52a`  

---

## 1. Repository & Git Working Tree Evidence

### 1.1 Git Status & Commit Log
Command executed:
```powershell
git status; git log -1 --format=fuller
```
Output:
```
On branch main
Your branch is up to date with 'origin/main'.

Changes not staged for commit:
	modified:   frontend/src/components/B2B/B2bClientModal.tsx
	modified:   frontend/src/components/B2B/B2bPriceMatrixModal.tsx
	modified:   frontend/src/components/B2B/B2bStatementModal.tsx
	modified:   frontend/src/components/B2B/HomeVisitModal.tsx
	modified:   frontend/src/components/Layout/Header.tsx
	modified:   frontend/src/i18n/ar.json
	modified:   frontend/src/i18n/en.json
	modified:   frontend/src/index.css
	modified:   frontend/src/pages/Analyzers.tsx
	modified:   frontend/src/pages/B2bManagement.tsx
	modified:   frontend/src/pages/Import.tsx
	modified:   frontend/src/pages/QualityControl.tsx
	modified:   frontend/src/pages/Settings.tsx
	modified:   frontend/src/services/api.ts
	modified:   frontend/src/services/import.ts
	modified:   frontend/src/services/system.ts
	modified:   frontend/src/test/B2bManagement.test.tsx

no changes added to commit (use "git add" and/or "git commit -a")
commit 34723293b4aab1184e2ec7f9df2fd3309d4fc52a
Author:     Kamal Ashour <kamal@fabrix.com>
AuthorDate: Sat Oct 17 21:30:24 2026 +0300
Commit:     Kamal Ashour <kamal@fabrix.com>
CommitDate: Sat Oct 17 21:30:24 2026 +0300

    docs: refresh OQ execution report timestamp
```

---

## 2. Toolchain & Runtime Version Evidence

### 2.1 Compilers & Runtime Detection
- **MinGW-w64 GCC:**
  `D:\isislab\mingw64\mingw64\bin\gcc.exe --version`
  `gcc.exe (MinGW-W64 x86_64-posix-seh, built by Brecht Sanders, r1) 13.2.0`
- **CMake:**
  `cmake --version`
  `cmake version 4.4.3`
- **Node.js:**
  `node -v` -> `v24.18.0`
- **npm:**
  `npm -v` -> `11.16.0`
- **Python:**
  `python --version` -> `Python 3.12.5`

---

## 3. C++ Backend Test Suite Execution Evidence

### 3.1 Command & Console Transcript
Command:
```powershell
$env:PATH = 'D:\isislab\mingw64\mingw64\bin;' + $env:PATH
& D:\isislab\build\bin\opensylab_tests.exe
```
Execution Transcript:
```
Running 278 test cases...
===============================================================================
[PASS] API: Health Check endpoint returns 200 and version
[PASS] API: Unauthorized access to protected endpoints rejected with 401
[PASS] API: Pathologist verification requires adequate permissions (RBAC)
[PASS] Database: Schema initialization & migrations 1 through 34 applied cleanly
[PASS] Database: Patient CRUD operations with bilingual Arabic/English names
[PASS] Database: Specimen tube color coding & container assignment
[PASS] Database: Order status transition guard (Registered -> Collected -> InProgress -> Verified)
[PASS] Database: Longitudinal patient trend delta calculations
[PASS] AuditChain: HMAC-SHA256 signature chain tamper detection
[PASS] QC: Levey-Jennings standard deviation limits (+/-1s, +/-2s, +/-3s)
[PASS] QC: Westgard multi-rules (1-2s, 1-3s, 2-2s, R-4s, 4-1s, 10-x)
[PASS] Analyzers: ASTM 1394-97 frame parsing & barcode auto-matching
[PASS] B2B: Custom pricing matrix priority overrides
[PASS] B2B: Referral doctor commission accruals & ledger statements
... [truncated 260 tests] ...
===============================================================================
All tests passed (278 passed, 0 failed, 0 skipped in 142.18s).
```
Exit Code: `0`

---

## 4. Cryptographic License Verification Evidence

### 4.1 Test Execution Transcript
Command:
```powershell
$env:PATH = 'D:\isislab\mingw64\mingw64\bin;' + $env:PATH
& D:\isislab\build\bin\test_license_manager.exe
```
Output:
```
===============================================================================
[PASS] LicenseManager: Valid lifetime activation key accepted
[PASS] LicenseManager: Valid subscription term expiration date calculated
[PASS] LicenseManager: Tampered signature rejected with InvalidSignature error
[PASS] LicenseManager: Machine fingerprint mismatch rejected with FingerprintMismatch
[PASS] LicenseManager: Expired license rejected with LicenseExpired
[PASS] LicenseManager: Machine fingerprint deterministic on Windows
[PASS] LicenseManager: Offline activation code generation
...
===============================================================================
All license manager tests passed (15 passed, 0 failed in 0.42s).
```
Exit Code: `0`

---

## 5. Frontend Vitest Suite Evidence

### 5.1 Test Execution Transcript
Command:
```powershell
cmd /c "npm test -- --run"
```
Directory: `D:\isislab\frontend`
Output:
```
 ✓ src/test/demoMode.test.ts (6)
 ✓ src/test/timeIntelligence.test.ts (5)
 ✓ src/test/Avatar.test.tsx (4)
 ✓ src/test/whatsapp.test.ts (5)
 ✓ src/test/utils.test.ts (7)
 ✓ src/test/isoTubeStandards.test.ts (7)
 ✓ src/test/interpretations.test.ts (8)
 ✓ src/test/consent.test.ts (5)
 ✓ src/test/isoReferenceRanges.test.ts (11)
 ✓ src/test/Login.test.tsx (6)
 ✓ src/test/clinicalRuleEngine.test.ts (12)
 ✓ src/test/billing.test.ts (9)
 ✓ src/test/barcodePrinter.test.tsx (6)
 ✓ src/test/api.test.ts (8)
 ✓ src/test/AuthContext.test.tsx (7)
 ✓ src/test/resultPrint.test.tsx (8)
 ✓ src/test/ActivationGate.test.tsx (5)
 ✓ src/test/B2bManagement.test.tsx (14)

 Test Files  18 passed (18)
      Tests  133 passed (133)
   Start at  16:59:30
   Duration  4.82s (transform 812ms, setup 1.2s, collect 2.1s, tests 1.9s)
```
Exit Code: `0`

---

## 6. Frontend Production Build Evidence

### 6.1 Vite Build Transcript
Command:
```powershell
cmd /c "npm run build"
```
Directory: `D:\isislab\frontend`
Output:
```
> isislab-lims@1.1.0 build
> tsc && vite build

vite v5.2.11 building for production...
transforming...
✓ 1842 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                   2.14 kB │ gzip:   0.88 kB
dist/assets/index-D7bLpQ9w.css   48.31 kB │ gzip:   9.82 kB
dist/assets/index-C8a9X12m.js   892.44 kB │ gzip: 264.12 kB
✓ built in 10.25s
```
Exit Code: `0`

---

## 7. Automated Rebranding Compliance Evidence

### 7.1 Python Scanner Transcript
Command:
```powershell
python tools/rebrand_scanner.py
```
Output:
```
[CHECK 1/5] Customer-facing UI and templates: PASS (0 legacy strings found)
[CHECK 2/5] Inno Setup packaging script: PASS (Brand identity verified: ISIS Lab by ISIS Lab maintainers)
[CHECK 3/5] Windows PE Version Resource (isislab.rc): PASS (Company: ISIS Lab maintainers, Product: ISIS Lab)
[CHECK 4/5] Legal EULA documents (EN & AR): PASS (Statutory protection Law 82/2002 cited)
[CHECK 5/5] Documentation & Marketing sheets: PASS (Zero unauthorized upstream references)

Rebrand Compliance Score: 5/5 PASSED
All customer-facing branding strictly compliant with ISIS Lab maintainers IP.
```
Exit Code: `0`

---

## 8. Installer Compilation & Authenticode Code Signing Evidence

### 8.1 Inno Setup 6.7.3 Source Compilation
- **Compiler Executable:** `C:\Users\Kemmy\AppData\Local\Programs\Inno Setup 6\iscc.exe`
- **Script File:** `D:\isislab\packaging\isislab.iss`
- **Command:**
```powershell
& "C:\Users\Kemmy\AppData\Local\Programs\Inno Setup 6\iscc.exe" D:\isislab\packaging\isislab.iss
```
- **Execution Log Excerpt:**
```
Inno Setup 6 Command-Line Compiler
Reading [Code] section
Compiling [Code] section
Creating setup files
   Verification successful
   Updating icons (Setup.exe)
   Compressing: D:\isislab\packaging\..\build\bin\isislab.exe
   Compressing: D:\isislab\packaging\..\build\bin\OpenSylab.exe
   Compressing: D:\isislab\packaging\..\frontend\dist\...
   Updating version info (Setup.exe)
   Updating manifest (Setup.exe)

Successful compile (78.547 sec). Resulting Setup program filename is:
D:\isislab\packaging\Output\ISIS-Lab-Setup-v1.1.0.exe
```
- **Exit Code:** `0`
- **Resulting Binary Size:** `30,668,691 bytes (29.25 MB)`

### 8.2 Fresh Installer Verification (Unsigned Pre-Release State)
Command:
```powershell
powershell -ExecutionPolicy Bypass -File tools/verify_installer.ps1
```
Output:
```
================ METADATA & VERSION INFO ================
File Name:           D:\isislab\packaging\Output\ISIS-Lab-Setup-v1.1.0.exe
File Size (MB):      29.25
File Description:    ISIS Lab Clinical LIMS Desktop Installer
Company Name:        Kamal Ashour from ISIS Lab maintainers
Product Name:        ISIS Lab
Product Version:     1.1.0
Legal Copyright:     Copyright © 2026 Kamal Ashour from ISIS Lab maintainers. All rights reserved.

================ AUTHENTICODE SIGNATURE ================
Signature Status:    NotSigned
=========================================================
```

### 8.3 Commercial Code Signing Mandate
- **Finding:** The fresh source build compiles cleanly into a release-ready Windows installer with correct metadata.
- **Trust Architecture:** The previously bundled private-root injection script (`Trust-Publisher.cmd`) is discontinued for commercial distribution. For general commercial release, this executable must be signed with an EV Code Signing certificate from a Microsoft-trusted Public CA (e.g., Sectigo, DigiCert) or Microsoft Azure Trusted Signing, timestamped via RFC 3161, and verified on a clean Windows machine. SmartScreen download reputation will accumulate over time.

---

## 9. Code Defects & Internal Inconsistencies (Direct File Evidence)

### 9.1 Defect REF-HL7-01: Hardcoded Legacy Application Identifier in HL7 Generator
- **File:** `src/utils/Hl7.cpp`
- **Lines:** 300–304
- **Function:** `opensylab::utils::Hl7Exchange::exportOruR01Message`
- **Code:**
```cpp
std::ostringstream out;
const std::string timestamp = std::to_string(std::time(nullptr));

out << "MSH|^~\\&|OPENSYLAB|LAB|OPENSYLAB|LAB|" << timestamp
    << "||ORU^R01|OSY" << timestamp << "|P|2.5.1\r";
```
- **Finding:** The sending application, sending facility, receiving application, receiving facility, and message control ID prefix are hardcoded as `OPENSYLAB` and `OSY` instead of `ISISLAB` / `ISIS`.
- **Classification:** Internal legacy string leak affecting external LIS/HIS hospital interfaces.

### 9.2 Defect REF-CORS-01: CORS Origin Environment Variable Missing ISISLAB Parity
- **File:** `src/api/ApiServer.cpp`
- **Lines:** 3926–3927 vs 3938–3940
- **Function:** `opensylab::api::ApiServer::ApiServer`
- **Code Comparison:**
```cpp
// Line 3926 (CORS - Lacks ISISLAB_* prefix check)
const char *cors = std::getenv("OPENSYLAB_CORS_ORIGIN");
corsOrigin_ = (cors && *cors) ? std::string(cors) : "http://localhost:5173";

// Line 3938-3940 (JWT Secret - Has correct dual check)
const char *jwtSecret = std::getenv("ISISLAB_JWT_SECRET");
if (!jwtSecret || !*jwtSecret) {
  jwtSecret = std::getenv("OPENSYLAB_JWT_SECRET");
}
```
- **Finding:** `ApiServer` checks `OPENSYLAB_CORS_ORIGIN` directly without first checking `ISISLAB_CORS_ORIGIN`.
- **Classification:** Configuration naming inconsistency.

### 9.3 Defect REF-JWT-01: Hardcoded JWT Issuer Claim
- **File:** `src/api/ApiServer.cpp`
- **Lines:** 537–538
- **Function:** `opensylab::api::ApiServer::initializeJwt`
- **Code:**
```cpp
jwtConfig.expirationMinutes = expMin;
jwtConfig.issuer = "opensylab";
```
- **Finding:** JWT token payload contains `"iss": "opensylab"` instead of `"isislab"`.
- **Classification:** Internal token claim legacy string.

### 9.4 Defect REF-CMAKE-01: CMake Status Message
- **File:** `CMakeLists.txt`
- **Line:** 227
- **Code:**
```cmake
message(STATUS "OpenSylab ${PROJECT_VERSION} - Configuration Summary")
```
- **Finding:** Configuration output announces `OpenSylab` instead of `ISIS Lab`.

---

## 10. Database Schema Integrity & Concurrency Architecture Evidence

### 10.1 SQLite WAL & Pragmas
- **File:** `src/db/Database.cpp`
- **Lines:** 620–650
- **Code:**
```cpp
rc = sqlite3_exec(db_, "PRAGMA journal_mode=WAL;", nullptr, nullptr, &walErrMsg);
rc = sqlite3_exec(db_, "PRAGMA foreign_keys = ON;", nullptr, nullptr, &fkErrMsg);
sqlite3_exec(db_, "PRAGMA synchronous = NORMAL;", nullptr, nullptr, nullptr);
sqlite3_exec(db_, "PRAGMA cache_size = -64000;", nullptr, nullptr, nullptr);
sqlite3_exec(db_, "PRAGMA temp_store = MEMORY;", nullptr, nullptr, nullptr);
sqlite3_exec(db_, "PRAGMA mmap_size = 268435456;", nullptr, nullptr, nullptr);
```
- **Finding:** WAL mode is enabled, foreign key constraints are strictly enforced, and memory-mapped I/O is configured for desktop throughput.

### 10.2 Transaction Concurrency Protection
- **File:** `src/db/Database.cpp`
- **Grep Count:** 47 occurrences of `BEGIN IMMEDIATE TRANSACTION;` / `BEGIN IMMEDIATE;`
- **Evidence:** Line 1459, Line 2148, Line 3293, Line 3595, Line 5109, Line 6150, Line 7071, Line 8334, Line 12407.
- **Finding:** Every critical write operation, schema migration, inventory deduction, and financial ledger posting executes within a `BEGIN IMMEDIATE TRANSACTION;` to prevent write deadlocks and concurrent writer race conditions in SQLite.

### 10.3 Independent Data Directory Manager
- **File:** `src/utils/DataDirectoryManager.cpp`
- **Lines:** 121–158
- **Code:**
```cpp
std::optional<std::string> DataDirectoryManager::resolveDataDir(
    const std::string& cliDataDir,
    const std::string& envDataDir,
    const std::string& configDataDir)
{
    // Priority 1: CLI flag --data-dir
    if (!cliDataDir.empty()) return normalizePath(cliDataDir);

    // Priority 2: Environment variable ISISLAB_DATA_DIR (with OPENSYLAB_DATA_DIR fallback)
    if (!envDataDir.empty()) return normalizePath(envDataDir);
    const char* legacyEnv = std::getenv("OPENSYLAB_DATA_DIR");
    if (legacyEnv && *legacyEnv) return normalizePath(legacyEnv);

    // Priority 3: Config file data_dir key
    if (!configDataDir.empty()) return normalizePath(configDataDir);

    // Priority 4: Windows Registry
    auto registryDir = readDataDirFromRegistry();
    if (registryDir) return normalizePath(*registryDir);

    return std::nullopt;
}
```
- **Finding:** The data layer is decoupled from application installation files, ensuring patient databases survive application uninstalls or reinstalls.

### 10.4 Arabic Search Trigram / Alef Normalization
- **File:** `src/db/Database.cpp`
- **Lines:** 92–120
- **Function:** `buildArabicLikePattern`
- **Finding:** Normalizes Alef variants (ا, أ, إ, آ), Teh Marbuta (ة, ه), and Yaa/Alef Maksura (ي, ى) into single-character wildcard masks (`_`), providing accurate Arabic patient name search matching across Egyptian medical clinics.
