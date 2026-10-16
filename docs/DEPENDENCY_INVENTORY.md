# ISIS Lab — Supply Chain & Dependency Inventory

**Owner & Developer:** ISIS Lab maintainers ([github.com/KamalAsh0ur/isislab](https://github.com/KamalAsh0ur/isislab))  
**Product:** ISIS Lab — ISO 15189 Clinical Laboratory Information Management System (LIMS)  
**Standard Compliance:** ISO 15189:2022, Egyptian Law No. 82 of 2002  
**Target Architecture:** Offline Standalone Windows Desktop (C++17 Core + SQLite3 + Embedded Frontend)  
**10-Year Longevity Horizon:** 2026 – 2036  

---

## 1. Executive Summary & Supply-Chain Model

ISIS Lab is engineered with a **zero-trust, zero-cloud offline desktop architecture**. The entire software stack runs on the local Windows workstation without external CDN calls, remote telemetry, or mandatory cloud webhooks.

This architecture fundamentally reduces supply chain risk:
1. **Zero Runtime Network Dependencies:** No remote JavaScript, stylesheets, or external API endpoints are invoked during clinical operation.
2. **Deterministic Static Toolchain:** Backend binaries are compiled statically with MinGW-w64 (GCC 14 / C++17) linking static OpenSSL, static SQLite, and static core libraries.
3. **Upstream Open-Source Preservation:** All upstream licenses (MIT, Apache 2.0, Public Domain) are strictly preserved, mapped, and attributed. Commercial proprietary claims are restricted to ISIS Lab maintainers original architectures and modifications.

---

## 2. Backend & Core C++ Dependencies

| Component | Version | License | Upstream Source | Primary Role | 10-Year Longevity Assessment |
|---|---|---|---|---|---|
| **SQLite** | 3.45.x | Public Domain (Blessing) | [sqlite.org](https://sqlite.org) | Primary persistence engine (`isislab.db`). Handles patient records, orders, samples, audit trail. | **Exceptional (Supported through 2050)**. SQLite consortium explicitly pledges support until at least 2050. Backward file compatibility is guaranteed. |
| **OpenSSL** | 3.2.x | Apache 2.0 | [openssl.org](https://openssl.org) | Asymmetric RSA-2048 verification, SHA-256 HMAC audit sealing, SHA-256 backup checksums. | **High (Industry Standard LTS)**. Maintained by OpenSSL Foundation. FIPS 140-3 certifiable. |
| **spdlog** | 1.13.x | MIT | [gabime/spdlog](https://github.com/gabime/spdlog) | Fast C++ logging with automatic secret redaction and rotation. | **High**. Header-only/static, self-contained, no external runtime dependencies. |
| **nlohmann/json** | 3.11.x | MIT | [nlohmann/json](https://github.com/nlohmann/json) | JSON canonicalization, license verification, REST API payloads. | **High**. Header-only, standardized, no dynamic allocations across module boundaries. |
| **jwt-cpp** | 0.7.x | MIT | [Thalhammer/jwt-cpp](https://github.com/Thalhammer/jwt-cpp) | Offline JWT token generation, role verification, HMAC-SHA256 signature checks. | **High**. Self-contained C++ header library integrating directly with OpenSSL. |
| **miniz-cpp** | 0.0.3+ | MIT | [tfussell/miniz-cpp](https://github.com/tfussell/miniz-cpp) | ZIP compression/decompression for diagnostic packages and database archives. | **High**. Single-file C/C++ compression engine; zero platform dependency. |
| **cpp-httplib** | 0.15.x | MIT | [yhirose/cpp-httplib](https://github.com/yhirose/cpp-httplib) | Lightweight embedded HTTP/1.1 server binding exclusively to `127.0.0.1`. | **High**. Single-header C++11/17 cross-platform HTTP server. |

---

## 3. Frontend Web Technologies & Bundled Libraries

The frontend is packaged as static HTML, CSS, and JS files bundled directly with the application installer and served exclusively via the local backend loopback listener.

| Component | Version | License | Upstream Source | Primary Role | Longevity & Maintenance Policy |
|---|---|---|---|---|---|
| **React** | 19.2.x | MIT | Meta Platforms | UI component declarative rendering. | Bundled into offline static JS. No network calls. |
| **React DOM** | 19.2.x | MIT | Meta Platforms | Virtual DOM manipulation. | Offline static bundle. |
| **React Router DOM** | 7.15.x | MIT | Remix Software / Shopify | Client-side routing. | Offline static bundle. |
| **Axios** | 1.18.x | MIT | Matt Zabriskie | HTTP client communicating exclusively with `http://127.0.0.1:<PORT>/api/v1`. | Standardized, robust HTTP library. |
| **Lucide React** | 1.47.x | ISC | Lucide Project | Offline SVG clinical iconography. | Self-contained offline vector assets. |
| **Recharts** | 3.10.x | MIT | Recharts Team | Longitudinal clinical trends, QC Levey-Jennings charts. | Self-contained SVG rendering. |
| **React-to-Print** | 3.3.x | MIT | Matthew Sigalkin | Direct Windows printer spooler dispatch for A4 clinical reports. | Direct native browser print API wrapper. |
| **jsPDF / html2canvas** | 4.2.x / 1.4.x | MIT | Parashuram / Niklas von Hertzen | Client-side diagnostic PDF export rendering. | Self-contained canvas rasterizer. |
| **TailwindCSS** | 4.3.x | MIT | Tailwind Labs | Design system tokens and styling. | Fully compiled to static CSS at build time. |

---

## 4. Operating System & Toolchain Dependencies

| Layer | Component | Specification | Security & Longevity Notes |
|---|---|---|---|
| **Target OS (Primary)** | Windows 11 (22H2+) | Microsoft Windows 64-bit | Primary platform. Fully supported by Microsoft through 2030+. |
| **Target OS (Qualified)** | Windows 10 LTSC / ESU | Microsoft Windows 10 Enterprise LTSC (IoT 2021) | Qualified for enterprise/healthcare environments under active extended vendor support until 2032. |
| **Target OS (Unsupported)** | Windows 7 / 8.1 | Microsoft Windows (Legacy) | **Unsupported for security claims**. Microsoft vendor security updates ceased in 2020/2023. Can run in isolated air-gapped diagnostic labs on a best-effort basis without security warranty. |
| **Compiler & Linker** | MinGW-w64 GCC 14.2 (x86_64-w64-mingw32) | C++17 Standard | Hardened linker flags: `-Wl,--dynamicbase` (ASLR), `-Wl,--nxcompat` (DEP/NX), `-Wl,--high-entropy-va`, `-fstack-protector-strong`. |
| **C Runtime** | Universal CRT (ucrtbase.dll) | Microsoft Win32 UCRT | Standard Windows component present in Windows 10, Windows 11, and modern Windows Server. |

---

## 5. Security & Vulnerability Policy (10-Year Horizon)

1. **Vulnerability Disclosure:**  
   Vulnerabilities are reported to `security@github.com/KamalAsh0ur/isislab`. ISIS Lab maintainers commits to triaging reports within 48 hours and providing hotfix patches within 14 calendar days for critical issues affecting active supported releases.
2. **Third-Party Patch SLA:**  
   If an underlying library (e.g., SQLite, OpenSSL) publishes a critical security patch, ISIS Lab maintainers will recompile and release a point-release update (`v1.1.x`) within 21 calendar days.
3. **No Dynamic Code Evaluation:**  
   No `eval()`, `Function()`, dynamic script injection, or remote script loading is utilized anywhere in the codebase.
4. **Air-Gap Compatibility:**  
   All security features (RSA-2048 licensing, HMAC-SHA256 audit logs, SHA-256 backup verification) operate with zero access to external certificate revocation lists (CRLs) or online validation services, ensuring uninterrupted clinical functionality in isolated military, rural, or hospital intranet deployments.
