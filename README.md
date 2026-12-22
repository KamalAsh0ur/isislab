<div align="center">

<img src="docs/assets/banner.png" alt="ISIS Lab — Simplifying Labs. Empowering Care." width="100%"/>

[![CI](https://github.com/KamalAsh0ur/isislab/actions/workflows/ci.yml/badge.svg)](https://github.com/KamalAsh0ur/isislab/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-0B3D91.svg)](LICENSE)
[![C++17](https://img.shields.io/badge/Backend-C%2B%2B17-2E86F7.svg)](#-5-layer-clean-architecture)
[![React 19](https://img.shields.io/badge/Frontend-React%2019-00C2A8.svg)](#-5-layer-clean-architecture)
[![Offline-first](https://img.shields.io/badge/Offline--first-Yes-0B3D91.svg)](#-system-overview)
[![Arabic / English](https://img.shields.io/badge/Languages-Arabic%20%2F%20English-2E86F7.svg)](#-core-features--modules)

**A free, open-source laboratory information system for medical labs — Arabic/English, offline-first, designed in line with ISO 15189:2022 requirements.**

[Live demo](https://isislab.vercel.app/login) · [Features](#-core-features--modules) · [Architecture](#-5-layer-clean-architecture) · [Quick start](#-quick-start-guide) · [Contributing](CONTRIBUTING.md)

<img src="docs/assets/dashboard.png" alt="ISIS Lab dashboard with sample and order time-series, status charts, CLSI tube-cap guidance and ISO quality indicators" width="100%"/>

<sub>Dashboard: live KPIs, 14-day sample/order time-series with moving average, status breakdowns, CLSI tube-cap guidance, and ISO quality indicators. Demo data shown.</sub>

</div>

> **Story:** Isislab was open-sourced after completing a 90-day pilot at Etqan Lab in Egypt (1 September–30 November 2026). It is free and open source, in particular for newly established Egyptian medical labs that need a laboratory system without licensing costs. There is no prebuilt Windows binary release: build your own copy from source using the instructions below.
>
> This project is not affiliated with ISISLab at the University of Salerno or any other similarly named project.

## 🧭 How a sample flows through ISIS Lab

```mermaid
flowchart LR
    A[Patient registration] --> B[Order created]
    B --> C[Sample accessioning<br/>barcode label]
    C --> D[Analysis<br/>device linking HL7 / ASTM]
    D --> E[Results entry<br/>reference ranges + flags]
    E --> F[QC check<br/>Levey-Jennings / Westgard]
    F --> G[Consultant sign-off]
    G --> H[Report dispatch<br/>print / WhatsApp / email]
    H --> I[(Audit trail<br/>HMAC-SHA256 chain)]
```

## 🏗️ System architecture at a glance

```mermaid
flowchart TB
    subgraph Lab["Inside the lab — fully offline"]
        UI[React 19 + TypeScript UI<br/>Arabic RTL / English]
        API[C++17 backend<br/>REST API · JWT · RBAC]
        DB[(SQLite<br/>local data sovereignty)]
        HW[Barcode printers · scanners<br/>analyzers HL7 / ASTM]
        UI --> API --> DB
        API <--> HW
    end
```


## 🔬 System Overview

**Isislab** is a laboratory information management system for medical analysis laboratories, designed in line with ISO 15189:2022 requirements. The application includes workflows for specimen accessioning, orders, results, patient histories, consent records, referrals, billing, and barcode printing. It is not a certified medical device, and using it does not by itself confer ISO 15189 accreditation.

The backend implements an HMAC-SHA256 audit chain for audit records. Operators remain responsible for key management, validation, and protection of patient data.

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
│  Storage: SQLite3                                      │
│  opensylab.db with WAL mode & HMAC Hash Chaining       │
└────────────────────────────────────────────────────────┘
```

**Architectural Rule**: Layer $N$ may only depend on Layer $N-1$ or lower. Never depend upwards or create circular dependencies.

---

## 🚀 Quick Start Guide

### Prerequisites
- **Windows**: MinGW64 GCC 13+ (or MSVC 2022), CMake ≥ 3.20, Node.js ≥ 20.
- **Linux/macOS**: GCC/Clang with C++17 support, CMake ≥ 3.20, OpenSSL 3.x, SQLite3, Node.js ≥ 20.

### 1. Docker Deployment (recommended first run)
```bash
cp .env.example .env
docker compose up -d
```
Access the frontend on **`http://localhost`** and the backend API on
**`http://localhost:8080`**.

### 2. Backend Build & Launch (Windows MinGW64)
```powershell
# From the repository root. Make sure MinGW64 GCC 13+ and CMake 3.20+ are on your PATH.
cmake -S . -B build -G "MinGW Makefiles"
cmake --build build --target isislab_tests
.\build\bin\isislab_tests.exe

# Run the backend server (generate your own secrets, never reuse examples)
$env:OPENSYLAB_AUDIT_HMAC_KEY = (openssl rand -hex 32)
$env:OPENSYLAB_JWT_SECRET = (openssl rand -hex 32)
.\build\bin\isislab.exe --api --api-port 8080 --db isislab.db
```

### 3. Frontend Launch
```bash
cd frontend
npm install
npm run dev
```
Open **`http://localhost:5173`** in your browser.

---

## 🧪 Testing & Quality Gates

The repository includes backend, frontend, and end-to-end tests. Run the current test commands from a configured build:

```sh
cmake -B build -DCMAKE_BUILD_TYPE=Debug
cmake --build build --parallel
export OPENSYLAB_JWT_SECRET="$(openssl rand -hex 32)"
export OPENSYLAB_AUDIT_HMAC_KEY="$(openssl rand -hex 32)"
ctest --test-dir build --output-on-failure

cd frontend
npm ci
npm test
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

<div align="center">

<img src="docs/assets/launch.png" alt="ISIS Lab open-source launch" width="720"/>

**If ISIS Lab helps your lab, a ⭐ helps other labs discover it.**

</div>


## ❓ Frequently Asked Questions

### What is ISIS Lab?
ISIS Lab is a free, open-source laboratory information system (LIS/LIMS) for medical analysis laboratories. It manages patients, test orders, sample accessioning with barcode labels, clinical results with reference ranges, quality control, inventory, billing, and lab-to-lab referrals, in Arabic (full RTL) and English.

### Is ISIS Lab really free?
Yes. ISIS Lab is released under the MIT license. Any laboratory can use, modify, and redistribute it without licensing fees or subscriptions. It was open-sourced after a 90-day pilot at Etqan Lab in Egypt (1 September–30 November 2026), in particular for newly established Egyptian medical labs.

### Does ISIS Lab work offline?
Yes. ISIS Lab is offline-first: it runs on the laboratory's local network or a single workstation with local SQLite storage, so daily lab work does not depend on internet access. Patient data stays under the laboratory's control.

### What is the difference between LIS and LIMS, and which is ISIS Lab?
LIS (Laboratory Information System) usually refers to clinical/medical laboratory software, while LIMS (Laboratory Information Management System) is the broader term also used in research and industry. ISIS Lab is a clinical LIS that covers the LIMS workflow end to end: accessioning, analysis, QC, reporting, and audit.

### Does ISIS Lab support Arabic?
Yes. The interface is fully bilingual Arabic/English with right-to-left layout, Arabic reports, and bilingual consent forms and receipts.

### Is ISIS Lab compliant with ISO 15189?
ISIS Lab is designed in line with ISO 15189:2022 requirements, including an HMAC-SHA256 audit chain, role-based access control, amendment governance, and quality indicators. It is not a certified medical device, and using it does not by itself confer ISO 15189 accreditation.

### How do I install ISIS Lab?
There is no prebuilt Windows binary yet. Build from source using the Quick Start instructions above (C++17 backend with CMake, React 19 frontend), or try the live demo with sample data first: https://isislab.vercel.app/login

### نظام إدارة معامل التحاليل مجاني؟
نعم، نظام ISIS Lab لإدارة معامل التحاليل الطبية مفتوح المصدر ومجاني بالكامل برخصة MIT، بواجهة عربية كاملة ويعمل دون اتصال بالإنترنت داخل شبكة المعمل، وصُمم بما يتوافق مع متطلبات ISO 15189:2022.

## 🆚 ISIS Lab vs. paper-based lab management

| | Paper / spreadsheets | Commercial LIS | ISIS Lab |
|---|---|---|---|
| Cost | Hidden error cost | License + subscription | Free, MIT |
| Arabic RTL interface | Manual | Often add-on | Built in |
| Offline operation | Yes | Varies | Yes, offline-first |
| Barcode sample tracking | No | Yes | Yes |
| QC (Westgard) | Manual charts | Yes | Yes |
| Audit trail | Paper log | Yes | HMAC-SHA256 chain |
| Source code access | — | No | Full, open source |

## License

Isislab is distributed under the MIT License. See [LICENSE](LICENSE).
