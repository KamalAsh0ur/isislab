# ISIS Lab — Security Policy & Vulnerability Management

**Product:** ISIS Lab Clinical LIMS Desktop  
**Commercial Product Owner & Developer:** [ISIS Lab maintainers](https://github.com/KamalAsh0ur/isislab)  
**Security Contact:** `security@github.com/KamalAsh0ur/isislab` / `support@github.com/KamalAsh0ur/isislab`  
**Governing Standard:** ISO 15189:2022 / NIST SSDF / Egyptian Law No. 82 of 2002  

---

## 1. Security Philosophy & Defense-in-Depth

ISIS Lab is an offline Windows desktop clinical Laboratory Information Management System (LIMS). We implement strict defense-in-depth across our local C++17 core, SQLite data layer, and React presentation tier.

> [!IMPORTANT]  
> **No Absolute Immunity Disclaimer:** Desktop software executes on a customer-controlled workstation and can be inspected, analyzed, or modified by an attacker with local administrative privileges. In alignment with professional security engineering, ISIS Lab **does NOT claim to be "100% uncrackable", "impossible to reverse engineer", "unhackable", or immune to all data loss**. Anti-tamper and licensing controls are deterrents, not mathematical guarantees.

### Clinical Continuity Mandate
Patient safety and clinical record integrity strictly supersede anti-piracy mechanisms:
- A failed license check, clock anomaly, license expiry, or suspected tamper event **SHALL NEVER** delete clinical records, corrupt a database, or prevent authorized healthcare personnel from lawfully recovering or exporting patient data.
- The system enters a safe diagnostic state with clear on-screen guidance and recovery instructions.

---

## 2. Operating System & Platform Support Matrix

ISIS Lab defines public support commitments aligned with vendor hardware and OS lifecycles (Ten-Year Maintenance Policy):

| Platform | Support Status | Classification & Limitations |
|---|---|---|
| **Windows 11 (64-bit)** | ✅ **Primary Target** | Fully supported, actively tested, and maintained. Minimum build: 22H2+. Tested in CI and release acceptance. |
| **Windows 10 LTSC / ESU (64-bit)** | ⚠️ **Qualified Enterprise Only** | Supported exclusively on actively serviced Microsoft Long-Term Servicing Channel (LTSC) or Extended Security Update (ESU) builds. Standard Home/Pro editions (lifecycle ended October 14, 2025) are not guaranteed security patches. |
| **Windows 7 / 8 / 8.1** | ❌ **Unsupported for Security Claims** | Vendor security support has permanently ended. While legacy binary shims may execute in isolated environments, ISIS Lab **does not extend modern security guarantees** to unpatched operating systems. |
| **Windows Server 2022 / 2025** | ✅ **Supported LAN Host** | Supported for shared local LAN workstation deployments with qualified NTFS ACLs. |

---

## 3. Threat Model & Security Boundaries

### In Scope & Defended Against
- Casual copying of installations or unauthorized multi-seat license reuse.
- Tampering with binary executables, DLLs, SQLite schema, or application resource bundles.
- Forged, manipulated, or backdated license entitlement files.
- Accidental or malicious downgrade to previously known vulnerable releases.
- In-transit interception of local LAN traffic and unauthenticated API calls.
- Silent clinical data loss caused by application upgrades, power loss, or OS reinstallation.

### Residual Risks & Local Boundaries
- **Local Machine Control:** An attacker with local Windows administrator (`NT AUTHORITY\SYSTEM` or debug privileges) can inspect process memory, patch in-memory branch instructions, or access unencrypted local disk files.
- **Physical Hardware Failure:** Software cannot prevent physical hard drive degradation, controller failure, or disaster. Laboratories must maintain physically independent or offline backups.
- **Network Isolation:** Offline standalone workstations must enforce physical USB port restrictions and local endpoint protection to prevent external malware infection.

---

## 4. Reporting a Vulnerability

We deeply appreciate responsible vulnerability disclosure from security researchers, clinical partners, and healthcare IT administrators.

**Please do not open public issue tracker tickets for security vulnerabilities.**

### Disclosure Process
1. Email full vulnerability details directly to **`security@github.com/KamalAsh0ur/isislab`**.
2. Include the following details where possible:
   - Component affected (e.g. C++ API server, SQLite migration, JWT auth, License verification, frontend web tier).
   - Version number and Git commit hash (`isislab.exe --version`).
   - Operating system and environment details.
   - Proof of Concept (PoC) or reproduction steps.
   - Clinical or security impact assessment (e.g., privilege escalation, audit bypass, data exposure).
3. If reporting encrypted material, request our security team's PGP public key via email.

---

## 5. Triage & Response Commitments

- **Initial Acknowledgement:** Within **48 business hours** of receipt.
- **Severity Assessment & Triage:** Within **5 business days** with preliminary risk classification.
- **Mitigation & Patch Release:** Coordinated patch release issued as an authentic, signed update package.
- **Credit & Transparency:** Reporters will be acknowledged in release notes and security advisories (unless anonymity is requested).

---

## 6. Secure Development & Cryptographic Standards

- **Licensing Cryptography:** Asymmetric digital signatures (RSA-PSS / ECDSA P-256 with SHA-256). The private signing key is held strictly offline by ISIS Lab maintainers; only the public verification key is embedded in client binaries.
- **Audit Integrity (ISO 15189):** Sequential HMAC-SHA256 hash chains on all clinical actions (`audit_log`).
- **Data Protection:** Local SQLite WAL mode with atomic transaction guarantees and offline verifiable SHA-256 backup catalogs.
- **Transport Security:** Local TLS 1.3 / 1.2 support with secure cipher suites.
