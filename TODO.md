# ISIS Lab — Roadmap & TODO

**Current version:** v1.1.0 (2026-10-17)
**Owner & Developer:** [ISIS Lab maintainers](https://github.com/KamalAsh0ur/isislab) — Kamal Ashour ([removed])
**Branch:** main
**Test Suite:** 278 C++ unit/integration tests passing · 127 Vitest tests passing (100% clean)

---

## 🎯 Release Roadmap & Status

Verified against the actual codebase. All core clinical LIMS requirements under ISO 15189:2022 are implemented and covered with 100% passing tests.

### 🔴 P0 — Core Medical Features (Complete)

- [x] **ISO 15189 Quality Control & Westgard Multi-Rules Engine** — Comprehensive statistical quality control engine (`include/core/QualityControl.h`, `Database.cpp` Migration 32). Automated Levey-Jennings charts ($\pm 1\sigma, \pm 2\sigma, \pm 3\sigma$), real-time Westgard multi-rules evaluation ($1_{2s}$ warning, $1_{3s}$ random error rejection, $2_{2s}$ systematic rejection, $R_{4s}$ range rejection, $4_{1s}$ trend rejection, $10_{\bar{x}}$ shift rejection), immutable ISO 15189 CAPA corrective action logging, and high-performance interactive frontend dashboard (`/qc`).
- [x] **Clinical Analyzer Interfacing & ASTM 1394-97 / HL7 Staging Queue** — High-reliability instrument interface engine (`include/core/AnalyzerDevice.h`, `Database.cpp` Migration 33). Native ASTM 1394-97 and HL7 v2 frame parser, dual TCP/IP and Serial RS-232 COM support, staged results queue, auto-matching to pending orders by sample barcode, and interactive frontend dashboard (`/analyzers`) with built-in Mindray BC-5000, Sysmex XP-300, and Dirui CS-T240 packet simulator.
- [x] **Authenticode Code Signing & Windows Trust Pack** — Authenticode code signing engine (`tools/sign_installer.ps1`) signing application binaries with SHA-256 Authenticode signature under `CN=Kamal Ashour from ISIS Lab maintainers`, with local trusted publisher installer script (`packaging/Trust-Publisher.cmd`).
- [x] **B2B Partner & Institutional Client Management (Hospitals, Clinics, Doctor Referrals, Home Visiting, Lab Partners)** — Full enterprise institutional relationship and financial accounting engine:
  - Multi-tier B2B Registry (Hospitals, Clinics, Referring Doctors, Home Visiting Phlebotomy, Lab-to-Lab Partners, Insurance).
  - Custom Pricing Matrix per test and per client with priority resolution (`b2b_price_rules` overrides > default client discount > standard catalog rate).
  - Referral Doctor Commission tracking (percentage or fixed per-test fee).
  - Double-Entry B2B Ledger & Running Balances (`b2b_transactions`), credit limits, and payment terms.
  - Periodic Claims & Statement of Account Generator (official printable PDF / Excel invoices with lab stamp).
  - Home Visiting Booking & Mobile Phlebotomy Dispatch calendar.
  - Clinical Order Intake Integration (`OrderCreateModal.tsx`) with instant rate resolution.
  - Zero Cloud Offline Windows architecture with ISO 15189 immutable audit trail.
- [x] **ISIS Lab Commercial Brand & Licensing Pack** — Complete commercial architecture adhering to ISIS Lab maintainers proprietary ownership, statutory protection under Egyptian Law No. 82 of 2002, and complete ISIS Lab IP governance. Packaged with English Commercial EULA (`docs/COMMERCIAL_EULA_EN.md`), Arabic Egyptian-market EULA (`docs/COMMERCIAL_EULA_AR.md`), technical branding specification (`docs/BRANDING_SPECIFICATION.md`), release acceptance test checklist (`docs/RELEASE_ACCEPTANCE_TESTS.md`), and automated compliance verification scanner (`tools/rebrand_scanner.py`). Windows native executable metadata (`packaging/isislab.rc`) compiled into `isislab.exe` with dual executable bundle, Inno Setup installer packaging (`ISIS-Lab-Setup-v1.1.0`), dual environment/registry/storage backward-compatible migration chains, and in-app legal declarations strip in System Settings.
- [x] **Independent Lab Data Layer Architecture & Offline Desktop Storage Engine** — Complete decoupling of application binaries (`%ProgramFiles%\ISIS lab`) from clinical data (`D:\ISISlabData`). Multi-tier data directory manager (`CLI` > `ENV` > `opensylab.conf` > Windows Registry `HKLM\SOFTWARE\ISISlab\DataDir`), automatic directory scaffolding (`database/`, `files/`, `config/secrets/`, `audit/`, `temp/`), laboratory manifest (`isislab_data.manifest`), live disk space gauges (`GetDiskFreeSpaceExA`), online WAL-consistent SQLite backup API (`BackupManager`), SHA-256 integrity verification, safe-swap database restore with automatic rollback, uninstallation data protection in Inno Setup (`packaging/opensylab.iss`), and frontend System Settings management dashboard.
- [x] **High-Performance Architecture & Sub-50ms Response Times** — Migrations 28 & 29 (covering indexes on `test_results(flag, status, order_id)`, `orders(patient_id, status)`, `samples(status)`, and `patients(created_at)`), Windows socket shutdown & TCP_NODELAY optimization, SQLite PRAGMA memory tuning (NORMAL sync, 64MB cache, 256MB mmap), capping unbounded queries, and eliminating N×M cartesian join bottleneck in `getPatientHistory` (reduced runtime from ~389s to 38ms, an 8,900x speedup).
- [x] **Specimen Tube Barcode Generator & Medical Thermal Label Engine** — Cryptographic backend generator (`GET /api/v1/samples/generate-barcode`), thermal presets (50×25mm, 50×30mm, 40×20mm, 30×15mm, A4), Zebra ZPL II stream generator (203/300 DPI), zero-margin `@page` print styles, color dots, batch printing.
- [x] **Laboratory Results Printing & Official Diagnostic PDF Reports (ISO 15189:2022)** — Scope switching (full order vs single test certificate), authorized physician sign-off, direct thermal/laser web printing, vector PDF generation via `jsPDF`/`html2canvas`, immutable audit logging.
- [x] **Advanced Clinical Interpretations & Diagnostic Comments** — Migration 25 schema, immutable version snapshots, append-only database triggers, bilingual support (Arabic/English), signing authority enforcement, mandatory amendment governance with clinical reason, pre-seeded macro templates.
- [x] **Patient Consent Management & ISO 15189 PDF Declarations** — Migration 24 schema, multi-purpose consent tracking, witness logging, bilingual printable consent forms.
- [x] **Lab-to-Lab Referral Management** — Migration 23 schema, external lab registry, dispatch condition tracking, send-out workflows.
- [x] **Patient Longitudinal History & Trend Analytics** — Timeline delta calculations, locked historical reference intervals, Recharts trend visualization, WhatsApp & Email dispatch.
- [x] **Split `ApiServer.cpp` God-file — Phase A COMPLETE** — Extracted inline route branches into per-route handler methods on `ApiRouter`. Added HTTP-level regression tests.
- [x] **Release Engineering v1.1.0** — Synced version in `CMakeLists.txt` and `frontend/package.json`. Baseline gate: fresh `cmake --build` + 258 unit tests clean.
- [x] **ISO 15189 IQ/OQ/PQ validation package (STR-1)** — Complete GAMP 5 Category 4 validation suite:
      - Validation Master Plan (`docs/ISO15189_VALIDATION_MASTER_PLAN.md`) with FMEA risk assessment and RTM matrix.
      - Installation Qualification (`docs/ISO15189_IQ_INSTALLATION_QUALIFICATION.md`) for hardware, OS, and independent data layer.
      - Operational Qualification (`docs/ISO15189_OQ_OPERATIONAL_QUALIFICATION.md`) with automated test suite (`tools/run_iso15189_oq_suite.py`) generating audit-certified execution reports (`docs/ISO15189_OQ_EXECUTION_REPORT.md`).
      - Performance Qualification (`docs/ISO15189_PQ_PERFORMANCE_QUALIFICATION.md`) simulating full-day clinical laboratory workflows.

### 🟡 P1 — Governance & Ops (expected of a serious public medical 1.0)

- [x] **`SECURITY.md`** — vulnerability reporting policy (PR #47)
- [x] **`CONTRIBUTING.md`** — contribution guide (PR #47)
- [x] **`CODE_OF_CONDUCT.md`** — Contributor Covenant 2.1 (PR #47)
- [x] **`.github/ISSUE_TEMPLATE/` + `PULL_REQUEST_TEMPLATE.md`** — issue/PR templates (PR #47);
      also fixed invalid `dependabot.yml` ecosystem → npm + github-actions
- [x] **JWT secret rotation** (was P3) — documented in
      [`docs/SECRET_ROTATION.md`](docs/SECRET_ROTATION.md): rotation procedure,
      all-tokens-invalidated effect, restart requirement (no hot-reload), and the
      critical caveat that `OPENSYLAB_AUDIT_HMAC_KEY` must **not** be rotated on a
      populated DB (breaks the audit hash chain). A hot-reload mechanism remains a
      v1.x nice-to-have.
- [ ] **Branch protection / merge process** — PRs #46, #47, #48 each required an
      admin override to merge (ruleset requires a review that no second maintainer
      provides). Establish a clean, satisfiable review gate for 1.0.

### 🟢 P2 — Tech debt (1.0-compatible, tackle before 1.1)

- [ ] **No E2E / integration tests** (Playwright/Cypress) — advisable for medical
      software, not a hard 1.0 blocker
- [ ] **Custom test-macro framework** instead of Catch2/GoogleTest — cosmetic
- [ ] **PostgreSQL backend** — deliberately deferred to v1.1 (stub blocks startup).
      **Not a 1.0 blocker.**

### Scope recommendation

- **Lean, honest 1.0 (~4–6 weeks):** release engineering + governance files +
  JWT-rotation docs + `ApiServer.cpp` split. Defer IQ/OQ/PQ and E2E to 1.0.x/1.1.
- **Full "lab-ready 1.0" (~10–14 weeks):** additionally IQ/OQ/PQ package (STR-1)
  and E2E tests — then deployable in an accredited laboratory.

### Corrected stale entries (already done — no effort needed)

- `token_expiry`/`_expiry` mismatch → **not a bug**: `auth.ts` and `api.ts` both
  use key `opensylab_token_expiry` (`_expiry` is only a local variable name)
- "JSON parser limitations" → resolved via nlohmann/json in v0.9.0
- TOTP Base32 enrollment flow → implemented in v0.9.0 (checkbox below was stale)

---

## ✅ v0.7.0 — Completed (2026-05-11)

Full change list: [CHANGELOG.md](CHANGELOG.md#070---2026-05-11)

Highlights: JWT Auth · PBKDF2 · RBAC · MFA/TOTP · LDAP · Soft-Delete ·
Auto-Flag · Batch CSV Import · HL7 · FHIR · Audit Trail · 181 unit tests ·
60+ bug fixes from intensive bug hunt · Single Source of Truth for version

---

## ✅ v0.8.x — Completed (2026-05-14)

Full change list: [CHANGELOG.md](CHANGELOG.md)

Highlights: Rate Limiting · Forced password change · Enforce HTTPS · Health endpoint · HL7/FHIR API endpoints · Audit log export · Status transition validation in backend · CI/CD pipeline · 43 bug-hunt iterations · Security hardening · 181 unit tests green

### P0 — Security (blocker for production)

- [x] **No default JWT secret in VCS** — `docker-compose.yml` contains
      `change-this-secret-key-in-production` as a plaintext secret.
      Fix: read secret from file/vault, fail on startup if dev secret is used in prod.
- [x] **Forced password change** on first login with `admin/admin`
      (no first-run guard present — prod deployments run with default credentials)
- [x] **Enforce HTTPS** — `--force-https` flag for prod, HTTP→HTTPS redirect
      (`--tls` flag exists in main.cpp, but no enforcement)
- [x] **Rate Limiting** on `/api/v1/auth/login` — currently zero protection against
      credential stuffing (single-threaded, no login counter)
- [x] **Remove or harden API key fallback** — X-API-Key auth bypassed RBAC
      completely (treated as OPERATOR, no role check possible)
- [x] **Implement socket timeouts** — Missing `SO_RCVTIMEO` / `SO_SNDTIMEO`
      in `ApiServer` makes the system vulnerable to Slowloris DoS attacks.

### P1 — Missing core features

- [x] **Health endpoint** `GET /api/v1/health` — missing entirely;
      Docker health check disabled, reverse proxy probes fail
- [x] **HL7/FHIR API endpoints** — `Hl7Exchange` + `FhirExchange` are
      fully implemented (Hl7.cpp, Fhir.cpp) but not wired in ApiServer.cpp.
      Zero HTTP routes for `/api/v1/hl7/*` and `/api/v1/fhir/*`.
- [x] **Audit log export UI** — `Database::exportAuditLogToCsv()` exists in
      the backend, but no HTTP endpoint and no export button on the audit page
- [x] **Status transition validation in backend** — only enforced in the frontend via
      `SAMPLE_TRANSITIONS`/`ORDER_TRANSITIONS`; the backend accepts any status string
      on PUT (ISO 15189 compliance gap)
- [x] **Configuration file** `opensylab.conf` — done in v0.9.0
- [x] **Frontend unit tests** — done in v0.9.0 (Vitest + RTL, 46 tests)
- [x] **OpenAPI / Swagger** — done in v0.9.0 (docs/openapi.yaml, self-serve endpoint)
- [x] **Database migrations** — done in v0.9.0 (versioned, idempotent)

### P2 — UI/UX improvements

- [x] **Create button on Results page** without `canWrite` guard —
      VIEWER sees the button (fails on submit, but confusing)
- [x] **Breadcrumb bug** — `/audit-log` is displayed as "Dashboard"
      (`routeNames` has `/audit` instead of `/audit-log` in Header.tsx)
- [x] **Search: inconsistent prefix logic** — `O` (without dash) → Orders,
      `R-` (with dash) → Results; `RES-001` silently lands in Samples
- [x] **Import page: samples only** — UI only calls `createSample()`;
      result import (CsvResultImport.cpp), HL7, FHIR are not reachable
- [x] **Dashboard statistics fallback** — with > 100 entries, tiles
      and charts are incomplete (client-side aggregation with limit:100)
- [x] **Order ID in results** — `resultToJson()` sends the numeric PK,
      not the human-readable string like `O-2024-001`; table shows numbers instead of IDs
- [x] **`updated_at` on samples** — `sampleToJson()` has no `updated_at` field;
      frontend always shows `registration_date` as "last modified"
- [x] **Live counters in sidebar badges** — `badge: '24'` in Sidebar is
      hardcoded and never rendered (dead code)
- [x] **Password strength indicator** on the profile page
- [x] **TESTING.md stale** — shows "62 tests" instead of current 181

### P3 — Infrastructure / Operations

- [x] **CI/CD pipeline** — no `.github/workflows/`; no automated
      build/test/push on PR or merge
- [x] **Backend health check in docker-compose.yml** — currently commented out;
      frontend container may start before the backend
- [x] **CORS duplication** — `getenv("OPENSYLAB_CORS_ORIGIN")` is read separately in
      `handleClientTls()` and `handleClientPlain()` (2 locations)
- [x] **Multi-threaded server / concurrency** — done in v0.9.0 (thread-per-connection, max 32 concurrent, 503 on overflow)
- [x] **Secret key rotation** — documented in `docs/SECRET_ROTATION.md`
      (rotation requires a restart; hot-reload deferred to v1.x)

---

## v0.8 overall summary by Effort

| Category | Items | Effort (estimated) |
|----------|-------|--------------------|
| P0 Security | 6 | ~2.5 weeks |
| P1 Core features | 8 | ~4 weeks |
| P2 UI/UX | 10 | ~2 weeks |
| P3 Infrastructure | 5 | ~1.5 weeks |
| **Total** | **29** | **~10 weeks** |

**Recommended MVP scope for v0.8.0** (focused on production readiness):
P0 complete + health endpoint + HL7/FHIR endpoints + breadcrumb fix + TESTING.md

---

## Known technical debt (not a release blocker)

- ~~`token_expiry` key written in `auth.ts` but read as `_expiry` in `api.ts`~~
  — **resolved / not a bug**: both use key `opensylab_token_expiry`; `_expiry` is
  only a local variable name in `api.ts`
- Test runner uses its own macro framework instead of Catch2/GoogleTest → no
  standard CI output without custom scripts
- No E2E/integration tests (Playwright/Cypress)
- ~~**JSON parser limitations** — hand-written parser in `ApiServer.cpp`~~
  — **resolved** in v0.9.0 (replaced by nlohmann/json v3.11.3)

---

## Strategic Analysis Findings (2026-05-16)

### Critical bugs (newly identified)

- [x] **Status enum mismatch frontend/backend** — `constants.ts` defines
      `RESULT_TRANSITIONS` with `REVIEWED`/`AMENDED`; `ApiServer.cpp` uses
      `ENTERED`/`REPEATED`. Frontend shows transitions that the backend rejects.
      Silent ISO 15189 compliance bug. Files: `frontend/src/utils/constants.ts`,
      `src/api/ApiServer.cpp` (`kResultTrans`).
- [x] **SQLite WAL mode not enabled** — Without `PRAGMA journal_mode=WAL` every
      write blocks all concurrent reads. During a batch CSV import the server is
      blocked for all other users for the duration of the import.
      Fix: `PRAGMA journal_mode=WAL;` in `Database::initializeSchema()`.
- [x] **HTTP header truncation at >8192 bytes** — `handleClientPlain` /
      `handleClientTls` read exactly 8192 bytes in the first `recv`/`SSL_read`.
      Very long Authorization headers (e.g. large JWTs, many cookies) are silently
      truncated — auth then fails without an explainable error.
      Fix: header accumulation loop until `\r\n\r\n` found (max 64 KB).
- [x] **No security headers in HTTP responses** — No `Strict-Transport-Security`,
      no `X-Content-Type-Options`, no `X-Frame-Options` in API responses.
      Especially relevant for the plain HTTP path and browser clients.
- [x] **No JWT token blacklisting after logout** — Tokens remain valid until expiry
      (60 min). With compromised credentials the attacker is authorized for that
      window. Fix: in-memory blacklist in ApiRouter + `POST /api/v1/auth/logout`.
- [x] **TOTP Base32 enrollment flow** — done in v0.9.0 (see v0.9.0 section below:
      `generateMfaSecret()`, `base32Encode()`, `getMfaEnrollmentUri()` returning an
      `otpauth://` URI, and the `/auth/mfa/*` endpoints). This entry was stale.

### Architecture debt (medium to long term)

- [ ] **Split `ApiServer.cpp` (God-file, ~3400 lines)** — All ~30 route handlers,
      JSON parser, URL decoder, rate limiter, CORS logic in a single file.
      Refactoring: one handler class per resource (SampleHandler, OrderHandler,
      ResultHandler, UserHandler, AuditHandler, StatsHandler, HL7Handler, FhirHandler).
      Effort: ~3–4 weeks.
- [x] **Replace JSON parser: nlohmann/json via FetchContent** — done in v0.9.0
- [x] **Layer violation: API imports DB directly** — done in v0.9.0 (`IDatabase` interface; `ApiServer.h` now imports `IDatabase.h` only)
- [x] **PostgreSQL backend option** — done in v0.9.0 (stub; full implementation planned v1.1)

### ✅ v0.9.0 — Architecture modernization (Completed 2026-05-25)

- [x] **Thread pool / thread-per-connection** — thread-per-connection with `std::atomic<int>` slot reservation (max 32 concurrent), `memory_order_seq_cst`, 503 on overflow
- [x] **Socket timeouts** `SO_RCVTIMEO` / `SO_SNDTIMEO` (→ done in v0.8.x)
- [x] **Integrate nlohmann/json** — FetchContent v3.11.3; removed hand-rolled JSON parser; all API endpoints use `json::parse` / `json{}.dump()`
- [x] **SQLite WAL mode** (→ done in v0.8.x)
- [x] **Status enum mismatch** frontend/backend (→ done in v0.8.x)
- [x] **Hash-chain audit trail** — HMAC-SHA256 with canonical JSON serialization; `OPENSYLAB_AUDIT_HMAC_KEY` mandatory (min 32 chars, hard-fail on startup); `BEGIN IMMEDIATE` atomicity; `GET /api/v1/audit/verify` endpoint; tamper detection in unit tests
- [x] **OpenAPI / Swagger** — `docs/openapi.yaml` (OpenAPI 3.0, 23 paths, all schemas); served at `GET /api/v1/openapi.yaml` (unauthenticated, public)
- [x] **Database migrations** — `schema_migrations` table; 3 versioned migrations; idempotent via `PRAGMA table_info` pre-check; runs automatically in `initializeSchema()`
- [x] **PostgreSQL backend option** — `IDatabase` pure-virtual interface; `PostgreSQLDatabase` stub; layer violation in `ApiServer.h` fixed; PostgreSQL startup-blocked until v1.1 (no HMAC support in stub)
- [x] **Structured JSON logs** — spdlog v1.14.1 via FetchContent; console color sink + rotating file sink; `LOG_*` macros throughout; no more `std::cout` in library code
- [x] **TOTP Base32 enrollment flow** — `generateMfaSecret()` with `RAND_bytes`; `base32Encode()`; `getMfaEnrollmentUri()` returning `otpauth://` URI; `POST /auth/mfa/enroll`, `POST /auth/mfa/verify-enrollment`, `DELETE /auth/mfa` endpoints
- [x] **Configuration file** `opensylab.conf` — INI parser; search order: `--config` flag → `OPENSYLAB_CONFIG` env → `./opensylab.conf` → `/etc/opensylab/opensylab.conf`; all settings configurable
- [x] **Frontend unit tests** — Vitest + React Testing Library; 93 tests across 11 test suites (BarcodePrinter, ResultPrint, AuthContext, API client, Consent, Interpretations, WhatsApp, Billing, ClinicalRuleEngine, Login, Utils)

---

## Strategic roadmap extensions

### STR-1: IQ/OQ/PQ validation package (ISO 15189) — [x] COMPLETE (v1.1.0)

Installation Qualification (IQ), Operational Qualification (OQ), and Performance Qualification (PQ)
per DIN EN ISO 15189:2022 and GAMP 5 Category 4. Automated execution script (`tools/run_iso15189_oq_suite.py`)
makes the OQ process 100% reproducible with certified execution reporting.

### STR-2: ASTM/LIS02-A2 device connectivity — [x] COMPLETE (v1.1.0)

Native C++ implementation of ASTM E1394-97 and HL7 v2 protocols (`include/core/AnalyzerDevice.h`,
`Database.cpp` Migration 33, `/analyzers` dashboard). Interactive simulator for Mindray BC-5000,
Sysmex XP-300, and Dirui CS-T240 instruments. Real-time staging inbox with barcode matching to orders.

- Target audience: Laboratories with automated analyzers — the customers with real budget
- Moat: Instrument-vendor-specific edge cases can only be learned through physical device
  access; whoever has documented them is months ahead
- Effort: ~4–6 weeks per instrument class (with test access or simulator)

### STR-3: Signed Docker image + SBOM ("OpenSylab Verified")

Cosign/Sigstore-signed Docker images, Software Bill of Materials (SPDX/CycloneDX),
public CVE scan dashboard via Trivy in CI/CD. Verification workflow checks image
integrity at startup.

- Target audience: Hospital laboratories in KRITIS-regulated infrastructures, IT security
  officers with requirements for software provenance attestation
- Effort: ~2–3 weeks for setup, then automated in CI/CD

### STR-4: OpenSylab Academy — certification for laboratory informaticists

Paid online training program (Teachable/Podia):
- Module 1: OpenSylab Administration (~200–300 €)
- Module 2: ISO 15189 Compliance with OpenSylab (~300–500 €)
- Module 3: Device integration & API (~200–300 €)
With a recognized certificate "Certified OpenSylab Administrator".

- Target audience: Laboratory informaticists, IT admins in labs, LIMS consultants
- Strategic side effect: Every graduate = potential consulting customer;
  Academy serves simultaneously as a sales funnel
- Effort: ~4–6 weeks for the first course version

---

## Monetization roadmap (recommendation)

**Phase 1 (v0.9–v1.0): Support & Consulting — actionable immediately**
- Deployment & hardening: 1,500–5,000 € per engagement
- ISO 15189 validation documentation for laboratories: 3,000–10,000 €
- Training sessions: 500–1,500 € per session
- Prerequisite: none — revenue-generating immediately

**Phase 2 (v1.0–v1.2): Compliance-as-a-Service + Open Core**
- Productized IQ/OQ/PQ package: 5,000–15,000 € initial validation + 1,500–3,000 €/year
- Open Core: proprietary enterprise features (device connectors STR-2,
  hash-chain audit with eIDAS timestamp, multi-site management)
- MIT core remains public; proprietary features structurally isolated
- Prerequisite: STR-1 (validation package) must be complete

**Phase 3 (v1.3+): Managed SaaS — only after DSGVO clarification**
- Pricing model: Starter 99 €/mo · Professional 299 €/mo · Enterprise 999 €/mo
- Prerequisite: AVV with every customer, BSI C5-certified data center, ISO 27001,
  MDR clarification (medical device?), multi-tenant architecture (roadmap v1.1)
- Timeline: 12–18 months lead time at minimum before first revenue

**Phase 4 (long term): OEM deals, marketplace**
- OEM with mid-sized IVD manufacturers (Sysmex, Mindray) via reference implementations
- Plugin marketplace only makes sense from ~1,000 GitHub stars + active community
- Plugin architecture to be technically prepared now (extension points for device connectors)

---

*Last updated: 2026-07-05 — ApiServer Phase A complete (#48/#62/#63) + compliance test coverage; docs synced*
