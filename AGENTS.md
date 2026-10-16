# AGENTS.md — ISIS Lab LIMS

---

## 🏛️ ISIS Lab Core Philosophy & Branding
**ISIS Lab** is a high-reliability, ISO 15189–compliant Laboratory Information Management System (LIMS).
Owner Company & Developer: **ISIS Lab maintainers** ([github.com/KamalAsh0ur/isislab](https://github.com/KamalAsh0ur/isislab)) — *"Simplifying Labs. Empowering Care."*.
Every feature, database change, and user interface must embody precision, clinical accountability, audit integrity, and data security.

---

## 💻 OFFLINE WINDOWS DESKTOP ARCHITECTURE (MANDATORY)
- **Standalone Offline Workstation / Local LAN**: ISIS Lab is an **offline Windows desktop application** (installed via Inno Setup into `%ProgramFiles%\ISIS lab` with local C++17 MinGW backend + bundled local web frontend + local SQLite storage `opensylab.db`).
- **Zero Cloud / CDN Dependencies**: All assets, icons, fonts, stylesheets, scripts, and database engines must function 100% offline without an active internet connection. Never introduce remote CDN links, cloud webhooks, or cloud services.
- **Local Clinical Hardware Integration**: Optimized for local laboratory hardware: direct Windows printer spooler / A4 laser printers (with pre-printed letterhead paper support), direct thermal barcode label printers, USB HID handheld barcode scanners, and RS232/Serial/LAN instrument interfaces.
- **No Localhost Leaks**: Never embed unroutable `http://localhost:...` or `http://127.0.0.1:...` links into patient communications (WhatsApp, SMS, Email, QR codes). All clinical communications must be completely self-contained.
- **Local Data Sovereignty**: All audit logs, patient histories, and clinical reports reside strictly on the local machine/LAN under complete laboratory control.

---

## ⚠️ MANDATORY MULTI-AGENT WORKFLOW & RESPONSIBILITIES

### 1. Architecture & Planning
- **Design Before Code:** Fully map schema changes, layer interactions, and security implications prior to modifying code.
- **Maintain State:** Document requirements and track issues rigorously in `TODO.md` and feature plans.
- **Preserve System Boundaries:** Strictly observe the 5-layer architecture. Never bypass abstraction layers.

### 2. Execution & Implementation
- Keep implementations robust, clean, and idiomatic.
- Only expose minimal and necessary interfaces/data structures.
- Ensure strict adherence to C++17 standards on the backend and modern React/TypeScript on the frontend.

### 3. Quality & Clinical Audit (Gatekeeper)
- **Zero Lint/Build Errors:** Backend must compile warning-free with MinGW64/GCC/Clang; Frontend must pass all strict TypeScript checks and Vitest tests.
- **Anti-Regression:** Run full test suites (`opensylab_tests.exe` and `npm test`) on all changes.
- **Medical & Regulatory Scrutiny:** Extra vigilance on audit trail completeness (ISO 15189), patient confidentiality, and RBAC correctness.
- **Ruthless Edge Case Handling:** Validate boundary values, authorization bypasses, and concurrency handling.

---

## 📋 CHECKLIST: BEFORE EVERY TASK

- [ ] Check `TODO.md` and `new features.md` — does the feature/bug already exist or have an active design?
- [ ] If yes: extend or utilize existing canonical implementations; do NOT duplicate.
- [ ] Does the change touch Patient Data, Test Results, Audit Trail, or RBAC? → Special care required under ISO 15189 regulations.

---

## 📋 CHECKLIST: PER MODIFIED FILE

**Backend Code Quality (C++17)**
- [ ] No `// TODO`, `// FIXME`, `// HACK`, or temporary stubs (`return {};` without logic).
- [ ] No commented-out code intended for "later".
- [ ] No raw owning pointers → use `std::unique_ptr` / `std::shared_ptr`.
- [ ] No magic numbers → use named `constexpr`.
- [ ] No C-style casts → use `static_cast`, `dynamic_cast`, or `reinterpret_cast`.
- [ ] No raw `std::cout` / `printf` in library code → use dedicated logger or standard error streams.
- [ ] Read-only parameters passed by `const&`; non-mutating member functions marked `const`.
- [ ] Single-argument constructors marked `explicit`.
- [ ] RAII for all resources (database handles, files, sockets, TLS contexts).

**Error Handling & Security**
- [ ] Public API handlers return standard HTTP error codes with structured JSON error messages; never throw exceptions across module boundaries.
- [ ] SQL queries use Prepared Statements exclusively (`sqlite3_prepare_v2` / parameterized queries) — NEVER string concatenation with user input.
- [ ] JWT authentication fails safe: absent or invalid token = HTTP 401 Unauthorized.
- [ ] Enforce `must_change_password` check on authenticated sessions, restricting access until updated.
- [ ] Token blacklist checks are backed by durable database storage across restarts.
- [ ] Every write/delete operation on clinical data (Patients, Samples, Orders, Results) generates an immutable `AuditEntry`.
- [ ] Strict RBAC check enforced before any API endpoint accessing or modifying data.
- [ ] Sensitive secrets and credentials never logged or sent in plain text.

**Frontend Quality (React / TypeScript)**
- [ ] TypeScript strict mode enabled: no `any` types; all props and states strictly typed.
- [ ] ISIS Lab design aesthetics: sleek modern styling, dark mode support, accessible contrast, micro-interactions, responsive layouts.
- [ ] Centralized API clients: authentication tokens automatically injected via interceptors/headers.
- [ ] User-friendly feedback: toast notifications for actions, loading skeletons, accessible confirmation dialogs for destructive actions.

---

## 🛠️ BUILD & TEST COMMANDS

### Windows MinGW64 Environment
MinGW64 toolchain path: `D:\isislab\mingw64\mingw64\bin`

```powershell
# Set path and build backend tests
$env:PATH = 'D:\isislab\mingw64\mingw64\bin;' + $env:PATH; cmake --build D:\isislab\build --target opensylab_tests

# Run backend test suite
$env:PATH = 'D:\isislab\mingw64\mingw64\bin;' + $env:PATH; & D:\isislab\build\bin\opensylab_tests.exe

# Build server executable
$env:PATH = 'D:\isislab\mingw64\mingw64\bin;' + $env:PATH; cmake --build D:\isislab\build --target OpenSylab

# Run server executable
.\start_backend.bat
# or in PowerShell:
$env:PATH = 'D:\isislab\mingw64\mingw64\bin;' + $env:PATH; $env:OPENSYLAB_AUDIT_HMAC_KEY = '12345678901234567890123456789012'; & D:\isislab\build\bin\OpenSylab.exe --api
```

### Frontend Environment
```powershell
cd D:\isislab\frontend

# Run Vitest test suite
npm test -- --run

# Run dev server
npm run dev
```

---

## 🏗️ 5-LAYER ARCHITECTURE

```
Layer 4: src/api/        — HTTP Endpoints, TLS, Request Routing (ApiServer, TlsContext)
Layer 3: src/auth/       — JWT Auth, RBAC Enforcement (JwtAuth)
Layer 2: src/utils/      — CSV/Excel Import & Export, HL7, FHIR, Report Generators, CLI
Layer 1: src/db/         — Persistence Layer (SQLite Database, Migrations, Repositories)
Layer 0: src/core/       — Domain Entities (Sample, Order, TestResult, AuditEntry, User, Patient)
```

**Architectural Rules:**
- Layer $N$ may only depend on Layer $N-1$ or lower. Never depend upwards.
- No circular dependencies across layers.
- `src/api/` should route via business logic / database interfaces cleanly without circumventing core validation.

---

## 📌 CANONICAL IMPLEMENTATIONS

| Domain | Canonical Reference |
|---|---|
| Sample Persistence & Lifecycle | `src/db/Database.cpp` (`addSample`, `getSamples`, `updateSampleStatus`) |
| Order & Patient Management | `src/db/Database.cpp` (`addOrder`, `getOrders`, `getPatientHistory`) |
| Audit Trail (ISO 15189) | `src/db/Database.cpp` (`addAuditEntry`, `getAuditTrail`) |
| Authentication & JWT | `src/auth/JwtAuth.cpp`, `src/api/ApiServer.cpp` |
| Token Revocation | `src/db/Database.cpp` (`persistBlacklistedToken`, `isTokenBlacklisted`) |
| Report & Export Engine | `src/utils/` (PDF report generators, CSV/Excel exporters) |
| Device & Protocol Interface | `src/utils/Hl7.cpp`, `src/utils/Fhir.cpp` |

---

## 📁 IMPORTANT PATHS & STRUCTURE

| Description | Path |
|---|---|
| Backend Entry Point | `src/main.cpp` |
| REST API Server | `src/api/ApiServer.{cpp,h}` |
| Database Engine | `src/db/Database.{cpp,h}` |
| Core Entities | `include/core/*.h` |
| Frontend Source | `frontend/src/` |
| Frontend Components | `frontend/src/components/` |
| Backend Tests | `test/unit/` |
| Test Registration | `test/CMakeLists.txt` |
| Product Roadmap & Features | `new features.md`, `TODO.md` |
| ISIS Lab Branding Assets | `logo.png`, `brand identity sheetboard.png` |
| ISIS Lab maintainers Brand Assets | `logo.png`, `frontend/public/assets/logo.png` |
| Developer & Owner Portal | [ISIS Lab maintainers](https://github.com/KamalAsh0ur/isislab) |
