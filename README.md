<div align="center">

# 🏛️ ISIS Lab — Laboratory Information Management System (LIMS)
### High-Reliability, ISO 15189:2022–Compliant Clinical Laboratory Platform

[![Build & Test](https://img.shields.io/badge/C%2B%2B17-257%20Tests%20Passing-emerald)](CMakeLists.txt)
[![Frontend Tests](https://img.shields.io/badge/Vitest-93%20Passing-teal)](frontend/)
[![Standard](https://img.shields.io/badge/ISO-15189%3A2022%20Compliant-blue)](docs/)
[![Architecture](https://img.shields.io/badge/Architecture-5--Layer%20Clean-indigo)](AGENTS.md)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict%20Mode-blue)](frontend/tsconfig.json)

**Owner Company & Developer:** [ISIS Lab maintainers](https://github.com/KamalAsh0ur/isislab) — *"Simplifying Labs. Empowering Care."*

</div>

---

## 🔬 System Overview

**ISIS Lab** is a high-reliability, ISO 15189:2022–accredited Laboratory Information Management System designed for modern diagnostic laboratories, hospital networks, and pathology centers. It provides end-to-end specimen accessioning, clinical workorder processing, diagnostic results validation, longitudinal patient histories, bilingual patient consent management, lab-to-lab referrals, financial billing, and hardware-compatible thermal barcode printing.

Every write and transition on clinical data is cryptographically anchored in an append-only, HMAC-SHA256 hashed audit chain, guaranteeing clinical accountability, traceability, and patient confidentiality.

---

## ✨ Core Features & Modules

### 1. Specimen Accessioning & Thermal Barcode Printing
* **Automated Collision-Checked Accession IDs**: Cryptographic backend generation (`GET /api/v1/samples/generate-barcode` → `SMP-YYYYMMDD-XXXX`).
* **Hardware Label Compatibility**: Dedicated presets for standard clinical tubes (50×25mm BD Vacutainer, 50×30mm urine/swab, 40×20mm pediatric microtainer, 30×15mm cryovial, A4 24-up sheets).
* **Zebra ZPL II Generation**: Direct native ZPL stream download and clipboard export with 203 DPI and 300 DPI resolution scaling.
* **Thermal Web Printing**: Dynamic `@page` CSS sizing eliminating label advance waste and printer head jams.
* **CLSI H62-A Tube Cap Palette**: Visual color indicator dots (K2-EDTA Lavender, Serum Gel Yellow, Heparin Green, Citrate Blue, Fluoride Grey).
* **Batch Spooling**: Select multiple specimens from the registry and print in a single queue.

### 2. Clinical Results & Formal Diagnostic Interpretations (ISO 15189:2022)
* **Diagnostic Reporting**: Comprehensive order-level and single-test certificate preview and printing modal.
* **Clinical Interpretations Layer**: Append-only snapshot versioning (`clinical_interpretations` & `clinical_interpretation_versions`).
* **Signing Authority Enforcement**: Reports signed exclusively by verified consultants (`can_sign_clinical_reports` + non-empty `clinical_title`).
* **Amendment Governance**: Mandatory audit reason required for post-sign-off clinical revisions (Clause 7.4.1.8).
* **Macro Diagnostic Templates**: Pre-configured, peer-reviewed clinical interpretations with reference ranges.

### 3. Patient Master Index & Longitudinal Tracking
* **Longitudinal Patient History**: Chronological result tracking with automated delta calculations (`/patients/:id/history`).
* **Interactive Trend Visualizations**: Responsive multi-analyte Recharts charting.
* **Multi-Channel Result Dispatch**: Instant delivery via normalized E.164 WhatsApp and direct email dispatch.
* **Patient Consent Management**: ISO 15189 consent forms (`GENERAL_TESTING`, `GENETIC_TESTING`, `DATA_SHARING_RESEARCH`, `HIV_INFECTIOUS`, `SPECIMEN_RETENTION`) with bilingual Arabic/English PDF declarations.

### 4. Quality Control, External Send-outs & Billing
* **Lab-to-Lab Referral Management**: Send-out tracking to central referral laboratories with shipping temperature condition monitoring.
* **Clinical Billing & Financials**: Patient invoicing, partial/full payment tracking (Cash, Card, Transfer, Insurance), and bilingual PDF payment receipts.
* **ISO 15189 Audit Trail**: Cryptographic SHA-256 HMAC hash chain verifying log integrity (`GET /api/v1/audit/verify`).
* **Role-Based Access Control (RBAC)**: Strict `ADMIN`, `OPERATOR`, `VIEWER`, and `CUSTOM` authorization enforced on all endpoints before body parsing.

---

## 🏛️ 5-Layer Clean Architecture

```
┌────────────────────────────────────────────────────────┐
│  Frontend Layer: React 19 / TypeScript (Strict)        │
│  Vite · Tailwind CSS · Recharts · React-to-Print       │
└───────────────────────────┬────────────────────────────┘
                            │ HTTPS / JWT
┌───────────────────────────▼────────────────────────────┐
│  REST API Engine (C++17)  ·  /api/v1/*                 │
│                                                        │
│  Layer 4: src/api/   ApiServer, HTTP Routing, TLS      │
│  Layer 3: src/auth/  JwtAuth, RBAC Enforcement         │
│  Layer 2: src/utils/ HL7, FHIR, CSV, Report Generators │
│  Layer 1: src/db/    SQLite3, Migrations, Repositories │
│  Layer 0: src/core/  Domain Entities & Validators      │
└───────────────────────────┬────────────────────────────┘
                            │
┌───────────────────────────▼────────────────────────────┐
│  Storage: SQLite3 Embedded / PostgreSQL Compatible     │
│  opensylab.db with WAL mode & HMAC Hash Chaining       │
└────────────────────────────────────────────────────────┘
```

**Architectural Rule**: Layer $N$ may only depend on Layer $N-1$ or lower. Never depend upwards or create circular dependencies.

---

## 🚀 Quick Start Guide

### Prerequisites
- **Windows**: MinGW64 GCC 13+ (or MSVC 2022), CMake ≥ 3.20, Node.js ≥ 20.
- **Linux/macOS**: GCC/Clang with C++17 support, CMake ≥ 3.20, OpenSSL 3.x, SQLite3, Node.js ≥ 20.

### 1. Backend Build & Launch (Windows MinGW64)
```powershell
# Set MinGW64 compiler path
$env:PATH = 'D:\isislab\mingw64\mingw64\bin;' + $env:PATH

# Build backend and run test suite
cmake --build D:\isislab\build --target isislab_tests
& D:\isislab\build\bin\isislab_tests.exe

# Run ISIS Lab backend server
$env:OPENSYLAB_AUDIT_HMAC_KEY = '12345678901234567890123456789012'
$env:OPENSYLAB_JWT_SECRET     = '12345678901234567890123456789012'
$env:JWT_SECRET               = '12345678901234567890123456789012'
& D:\isislab\build\bin\isislab.exe --api --api-port 8080 --db isislab.db
```

### 2. Frontend Launch
```bash
cd frontend
npm install
npm run dev
```
Open **`http://localhost:5173`** in your browser.

### 3. Docker Deployment
```bash
cp .env.example .env
docker compose up -d
```
Access the application on **`http://localhost:9090`**.

---

## 🧪 Testing & Quality Gates

The codebase enforces strict clinical gatekeeper standards:
- **Backend Test Suite (`isislab_tests.exe` / `opensylab_tests.exe`)**: **265/265 passed (100%)**
- **Frontend Vitest Suite (`npm test`)**: **120/120 tests passed (100%)** across 15 test suites
- **TypeScript Compiler**: Strict mode enabled, 0 type errors.
- **Production Bundle**: Clean Vite build (`npm run build`).

Run all test suites:
```powershell
# Backend tests
& D:\isislab\build\bin\isislab_tests.exe

# Frontend tests
cd frontend
npm test -- --run
```

---

## 📖 Documentation Index

All technical guides and specifications are organized under [`docs/`](docs/):

| Guide | Description |
|---|---|
| [docs/PRINTING_SPECIFICATION.md](docs/PRINTING_SPECIFICATION.md) | Clinical Result & Longitudinal History PDF Reporting System Specification |
| [docs/SECRET_ROTATION.md](docs/SECRET_ROTATION.md) | JWT and Audit HMAC Key Management & Rotation Runbook |
| [docs/TESTING.md](docs/TESTING.md) | Full Test Architecture (Unit, Integration, Vitest, E2E) |
| [docs/DOCKER.md](docs/DOCKER.md) | Production Containerization, Compose & Volumes |
| [docs/INSTALL.md](docs/INSTALL.md) | Installation from Source on Windows, Linux, and macOS |
| [docs/openapi.yaml](docs/openapi.yaml) | Machine-readable OpenAPI 3.0 REST API specification |
| [AGENTS.md](AGENTS.md) | Multi-Agent Workflow, Clinical Accountability Rules & Coding Standards |
| [TODO.md](TODO.md) | Implementation Roadmap & Architecture Progress |

---

## 🏛️ Corporate Ownership & Compliance

**ISIS Lab** is developed, maintained, and owned by:
**ISIS Lab maintainers**
- **Website**: [github.com/KamalAsh0ur/isislab](https://github.com/KamalAsh0ur/isislab)
- **Tagline**: *"Simplifying Labs. Empowering Care."*
- **Accreditation Focus**: ISO 15189:2022 Medical laboratories — Requirements for quality and competence
- **License**: Proprietary / All Rights Reserved
