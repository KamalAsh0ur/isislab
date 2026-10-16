# ISIS Lab Documentation

Comprehensive technical documentation, architecture specifications, deployment guides, and compliance references for **ISIS Lab** (ISO 15189:2022 LIMS), developed and owned by [ISIS Lab maintainers](https://github.com/KamalAsh0ur/isislab).

---

## 📚 Technical Guides Index

| Guide | Description |
|---|---|
| [PRINTING_SPECIFICATION.md](PRINTING_SPECIFICATION.md) | Clinical Results & Longitudinal Patient History PDF Reporting & Print Specification |
| [INSTALL.md](INSTALL.md) | Native installation & compilation guide (Windows MinGW64, Linux GCC/Clang, macOS) |
| [DOCKER.md](DOCKER.md) | Docker containerization, compose multi-service stack, volumes, and deployment |
| [SECRET_ROTATION.md](SECRET_ROTATION.md) | Security runbook: `OPENSYLAB_JWT_SECRET` and `OPENSYLAB_AUDIT_HMAC_KEY` management |
| [TESTING.md](TESTING.md) | Comprehensive test suite guide: C++17 unit tests, Vitest components, and E2E testing |
| [openapi.yaml](openapi.yaml) | Machine-readable OpenAPI 3.0 REST API contract (Swagger UI / Redoc compatible) |
| [VERSIONING.md](VERSIONING.md) | Version single source of truth, migrations, and release engineering process |

---

## ⚡ Quick Operational Reference

- **Health Check**: `GET /api/v1/health` → `{"status":"ok","service":"opensylab-lims"}`
- **Barcode Generator**: `GET /api/v1/samples/generate-barcode` → `{"data":{"barcode":"SMP-YYYYMMDD-XXXX"}}`
- **Default Ports**:
  - Native Backend: `8080` (HTTP / REST)
  - Native Frontend: `5173` (Vite)
  - Production Nginx / Docker: `9090` (Frontend), `9080` (Backend API)
- **Mandatory Production Environment Variables**:
  - `OPENSYLAB_JWT_SECRET` (≥ 32 chars)
  - `OPENSYLAB_AUDIT_HMAC_KEY` (≥ 32 chars)
- **Default Admin Account**: `admin` / `admin` (Initial setup only; forced password change on first login)
