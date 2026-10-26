# ISIS Lab — Release Code Signing & Public Trust Requirements

**Document Version:** 1.0.0 (Release Engineering Milestone)  
**Date:** 2026-10-21  
**Product:** ISIS Lab Desktop v1.1.0  
**Owner & Publisher:** ISIS Lab maintainers (Kamal Ashour)  
**Commercial Gate Status:** **BLOCKED (Awaiting Public CA Certificate Procurement)**  
**Related Backlog Task:** `TASK-P0-01`  

---

## 1. Objective and Policy Principle

This specification establishes the mandatory cryptographic code-signing standards and release verification gates required before **ISIS Lab Desktop** can be released for general commercial distribution.

### Core Non-Negotiable Principle:
> **Zero Customer Trust Store Manipulation.**  
> ISIS Lab installers, executables, and update packages must **never** bundle or execute scripts (such as `Trust-Publisher.cmd` or PowerShell registry injectors) that attempt to install a self-signed or private enterprise root certificate into customer Windows `Trusted Root Certification Authorities` or `Trusted Publishers` machine stores.
> 
> Attempting to inject private root certificates onto client workstations is a severe security vulnerability, violates medical software compliance standards, and will trigger antivirus heuristic blocks.

---

## 2. Approved Public Trust Architectures

For general commercial release, all distributed binaries must chain directly to a root certificate that is natively trusted by the Microsoft Trusted Root Program. ISIS Lab maintainers must adopt one of the following two approved signing mechanisms:

### Option A: Public CA Extended Validation (EV) Code Signing Certificate
- **Authorized Providers:** DigiCert, Sectigo, GlobalSign, or Entrust.
- **Key Storage Requirement:** In accordance with CA/Browser Forum baseline requirements, private signing keys must reside on a FIPS 140-2 Level 2 / Common Criteria EAL 4+ compliant cryptographic hardware token (e.g., YubiKey FIPS, SafeNet eToken) or a Cloud HSM (e.g., AWS CloudHSM, Azure Key Vault).
- **Subject Identity:** Must verify organizational identity as `ISIS Lab maintainers` or `Kamal Ashour (ISIS Lab maintainers)`.

### Option B: Microsoft Azure Trusted Signing (Recommended for CI/CD)
- **Service:** Microsoft Azure Trusted Signing (formerly Microsoft Artifact Signing).
- **Mechanism:** Cloud-native, identity-validated signing service managed directly within Microsoft Azure. Provides automated short-lived certificate generation chaining directly to Microsoft Identity Verification roots.
- **Integration:** Supported natively via `Azure/trusted-signing-action` in CI/CD workflows and local CLI `signtool.exe /dlib`.

---

## 3. Mandatory Signing Specifications

All production release artifacts must satisfy these cryptographic rules:

1. **Digest Algorithm:** SHA-256 (`-HashAlgorithm SHA256`). SHA-1 signing is strictly prohibited.
2. **RFC 3161 Compliant Timestamping:**
   - Every signature must include an Authenticode timestamp from a recognized RFC 3161 Timestamp Authority (TSA):
     - `http://timestamp.digicert.com`
     - `http://timestamp.sectigo.com`
     - `http://tsa.starfieldtech.com`
   - **Critical Role:** Timestamping ensures that the digital signature remains legally and technically valid even after the code-signing certificate expires.
3. **Multi-Binary Signing Scope:**
   Signing cannot be restricted solely to the installer. Every native PE executable bundled within the distribution must be independently signed:
   - `build/bin/isislab.exe` (Primary desktop API runtime)
   - `build/bin/OpenSylab.exe` (Compatibility binary alias)
   - `packaging/Output/ISIS-Lab-Setup-v1.1.0.exe` (Final Inno Setup installer)
   - Any proprietary DLLs packaged in the release.

---

## 4. Microsoft Defender SmartScreen Reputation Lifecycle

A common misconception in release engineering is that purchasing an EV Code Signing certificate will immediately eliminate all Windows SmartScreen warnings on new machines.

The commercial deployment team must understand the actual Windows SmartScreen reputation lifecycle:

```
[New Binary Signed with Public CA]
            │
            ▼
[Downloaded on Pristine Windows Machine]
            │
            ├─► Windows Defender SmartScreen evaluates download telemetry
            │
            ▼
[Reputation Accumulation Phase]
  - Software is brand new; download count is low.
  - SmartScreen may display: "Windows protected your PC (Unknown Publisher / Unrecognized App)".
  - Users click "More info" -> "Run anyway".
            │
            ▼
[Reputation Established]
  - Telemetry confirms clean installs across multiple Windows systems.
  - SmartScreen warning transitions to silent pass-through.
```

**Operational Recommendation:**
- Submitting the final signed installer to the [Microsoft Security Intelligence Submission Portal](https://www.microsoft.com/en-us/wdsi/filesubmission) 3 to 5 business days prior to public launch accelerates initial reputation verification.

---

## 5. Fail-Closed Release Verification Gate (`tools/build_installer.ps1`)

The release pipeline enforces a strict **fail-closed** gate implemented in `tools/build_installer.ps1`:

```powershell
# Invocation for Commercial Release:
powershell -ExecutionPolicy Bypass -File tools/build_installer.ps1 -Mode Release
```

### Gate Behavior:
1. Compiles the installer from source using Inno Setup 6.7.3.
2. Validates artifact presence, file size threshold, and version metadata.
3. Inspects the Authenticode signature using `Get-AuthenticodeSignature`:
   - If `Signature Status` is not `Valid`, or if the signature chains to an untrusted private root, the script **terminates immediately with exit code 2**.
   - The unsigned or untrusted binary is marked as rejected, and no release promotion occurs.
4. **Developer Mode:** Running with `-Mode Developer` permits local unsigned builds for testing and development, clearly labeling the generated artifact as non-commercial in `latest_build_manifest.json`.

---

## 6. External Prerequisite Checklist to Unblock Commercial Release

Until the following external organizational prerequisites are completed by ISIS Lab maintainers, the commercial distribution gate remains **HOLD / BLOCKED**:

- [ ] Complete business entity identity verification with an accredited CA (Sectigo/DigiCert) or Microsoft Azure.
- [ ] Procure EV Code Signing Certificate or provision Azure Trusted Signing profile.
- [ ] Configure secure signing credentials in CI environment variables / Azure Key Vault (never commit certificates or private keys to Git).
- [ ] Update `tools/sign_installer.ps1` to call the public signing service with RFC 3161 timestamping.
- [ ] Run `tools/build_installer.ps1 -Mode Release` and verify that `Status: Valid` is returned on a pristine Windows 11 machine without any custom root certificates installed.
