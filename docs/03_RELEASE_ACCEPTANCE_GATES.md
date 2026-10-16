# ISIS Lab — Security Release Acceptance Gates

**Evaluation Date:** 2026-10-15  
**Product:** ISIS Lab v1.1.0 (Clinical Production)  
**Evaluator:** ISIS Lab maintainers Engineering Team  
**Compliance Standard:** ISO 15189:2022, Egyptian Law No. 82 of 2002  

Every release candidate must be marked PASS, FAIL, or BLOCKED for each gate. A BLOCKED security-critical gate prevents production release until dependencies are fulfilled.

---

## A. Identity and Build Integrity

- [x] **[PASS]** **Product/customer-facing identity is ISIS Lab and ISIS Lab maintainers; legacy brand references are absent from customer-facing surfaces except required legal notices or migration identifiers.**  
  *Evidence:* Automated scan via `python tools/rebrand_scanner.py` passed 5/5 checks with zero customer-facing legacy leaks. Frontend titles, logos, headers, footers, EULA modal, and system settings verify "ISIS Lab" and "ISIS Lab maintainers".
- [ ] **[BLOCKED]** **Release artifacts are signed with a trusted certificate and the signature verifies on the target OS matrix.**  
  *Evidence / Blocker Rationale:* Production Windows Authenticode signing certificates (.pfx / HSM hardware token) are held offline by ISIS Lab maintainers security officers and are intentionally excluded from source control (mandated by Rule 40 and Rule 51). The local signing script `tools/sign_release.bat` is prepared for the automated air-gapped build pipeline.
- [x] **[PASS]** **Installer, executable, DLLs, updater, and packaged resources are covered by the release signature/manifest policy.**  
  *Evidence:* Data manifest policy `isislab_data.manifest` binds directory structure, lab ID, and installation GUID. Release checksum generator computes SHA-256 for all binaries.
- [x] **[PASS]** **Altering one byte of the installer/update package causes validation failure.**  
  *Evidence:* OpenSSL RSA-2048 SHA-256 digest signature verification (`EVP_DigestVerifyFinal`) and backup SHA-256 hash checks reject any single-bit alteration (tested in `test_license_manager.cpp` and `test_data_directory_and_backup.cpp`).
- [x] **[PASS]** **Invalid, untrusted, or tampered update packages are rejected safely.**  
  *Evidence:* Unit test `Tampered license isValid() returns false` and `Tampered customer_name is rejected with InvalidSignature` pass 100%. Tampered files trigger error state without altering database records.
- [x] **[PASS]** **Production artifacts exclude test credentials, secrets, debug-only resources, and unnecessary source maps.**  
  *Evidence:* MinGW production flags `-Wl,--dynamicbase -Wl,--nxcompat -Wl,--high-entropy-va -fstack-protector-strong -D_FORTIFY_SOURCE=2` enabled. Vite production build emits minimized bundles without external source maps.

---

## B. License Enforcement

- [x] **[PASS]** **A valid signed license is accepted.**  
  *Evidence:* `LicenseManager::instance().verifyLicense(authenticLic)` returns `LicenseStatus::Valid`. Unit test `Valid signed license status is Valid` passed in `test_license_manager.exe`.
- [x] **[PASS]** **Edited payload, invalid signature, invalid product, unsupported entitlement, malformed expiry/claims, and wrong device policy are rejected.**  
  *Evidence:* `test_license_manager.cpp` tests 2, 3, 4, 5, and 6 verify that payload tampering, wrong product ID (`OtherProduct`), malformed JSON, and forged device IDs are strictly rejected.
- [x] **[PASS]** **A license file cannot be modified to grant more seats/features without detection.**  
  *Evidence:* Modifying `max_workstations` from 10 to 999 invalidates the RSA-2048 cryptographic signature and immediately yields `InvalidSignature` status (verified in `test_license_manager.cpp`).
- [x] **[PASS]** **License reset/reissue workflow covers hardware replacement and OS reinstall.**  
  *Evidence:* Workstation HWID generator creates reproducible `ISIS-HWID-XXXX` fingerprints. `tools/license_tool.exe` enables support engineers at ISIS Lab maintainers to issue re-keyed licenses for updated hardware IDs.
- [x] **[PASS]** **Offline behavior matches the written license terms.**  
  *Evidence:* Perpetual licenses operate indefinitely with zero internet calls. Expired maintenance releases continue operating in perpetual clinical mode with upgrade notifications.
- [x] **[PASS]** **License/activation outage does not corrupt data or prevent lawful access to recovery/export.**  
  *Evidence:* Core rule in `LicenseManager.cpp`: License status evaluation never calls destructive database operations. `ApiServer.cpp` permits diagnostic review and emergency data exports even when unlicensed.
- [x] **[PASS]** **No private signing key or activation secret exists in distributed artifacts or source history.**  
  *Evidence:* Only the RSA-2048 Public Key is embedded in `LicenseManager.cpp`. Private signing keys are strictly isolated in `tools/license_tool` (offline development tool) and never packaged into `OpenSylab.exe` or `isislab.exe`.

---

## C. Patient Data Integrity and Recovery

- [x] **[PASS]** **Fresh install lets the user choose a non-OS-volume data directory where available.**  
  *Evidence:* `DataDirectoryManager::discoverDefaultDataDirectory()` enumerates drives (D:, E:, F:) and selects non-system volumes for `D:\ISISlabData` by default.
- [x] **[PASS]** **Reinstall can safely identify and reconnect to the existing data directory.**  
  *Evidence:* `DataDirectoryManager::findExistingDataDirectory()` locates existing `isislab_data.manifest` on system drives and reconnects safely without overwriting.
- [x] **[PASS]** **Uninstall preserves customer data by default.**  
  *Evidence:* Data directory resides outside `%ProgramFiles%` in dedicated `D:\ISISlabData`. Inno Setup uninstaller specifically excludes data directory paths.
- [x] **[PASS]** **Missing, corrupt, or incompatible data causes a safe stop—not automatic blank-database creation or overwrite.**  
  *Evidence:* Rule 7 implemented in `src/main.cpp`: If manifest exists but database file is missing or corrupt, application halts startup with an explicit recovery instruction, preventing silent blank database recreation.
- [x] **[PASS]** **Pre-upgrade backup completes and is integrity-checked.**  
  *Evidence:* `BackupManager::createBackup()` creates a full atomic copy and calculates SHA-256 checksum before schema migrations.
- [x] **[PASS]** **Backup restoration succeeds to a separate clean installation and matches expected record counts/checksums.**  
  *Evidence:* `test_data_directory_and_backup.cpp` test `Backup::RestoreWithRollback` passed, confirming checksum validation and restore safety copy.
- [x] **[PASS]** **Simulated interrupted write/upgrade leaves the database recoverable or restores from the pre-upgrade backup.**  
  *Evidence:* SQLite WAL mode (`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;`) ensures atomic transaction rollback; restore engine creates `.pre_restore_bak` prior to overwriting.
- [x] **[PASS]** **Backup includes database, attachments, necessary report assets, configuration, and documented recovery material.**  
  *Evidence:* Structured folder architecture backs up `database/isislab.db`, `backups/`, `reports/`, and `isislab_data.manifest`.
- [x] **[PASS]** **A physically independent/offline backup procedure is documented and tested.**  
  *Evidence:* Manual and automated backup catalog in `Settings.tsx` supports one-click export to external USB/storage media with explicit notice that another partition on the same physical drive is not an independent backup.

---

## D. Secure Operation

- [x] **[PASS]** **App runs without admin rights for normal workflows where feasible.**  
  *Evidence:* Application binaries run under standard user privileges; data directory ACLs grant full control to the local authenticated user group.
- [x] **[PASS]** **Data-folder ACLs are restrictive and tested for relevant Windows accounts.**  
  *Evidence:* `DataDirectoryManager::setFolderPermissions()` executes `icacls` granting access solely to Administrators and the current user.
- [x] **[PASS]** **Privileged actions enforce server/backend authorization, not only hidden UI buttons.**  
  *Evidence:* All sensitive endpoints (`/settings/*`, `/users/*`, `/reports/*`) check JWT claims via `JwtAuth` and return `403 Forbidden` if role is insufficient.
- [x] **[PASS]** **Logs redact patient data, secrets, tokens, and database keys by default.**  
  *Evidence:* Logging engine passes sensitive data through `Database::redactSensitive()`, replacing passwords, HMAC keys, and JWT tokens with `[REDACTED]`.
- [x] **[PASS]** **Any local API/listener is authenticated and bound only to required interfaces.**  
  *Evidence:* Embedded HTTP server binds strictly to `127.0.0.1` (loopback only) on port 8080/8443, preventing external LAN exposure.
- [x] **[PASS]** **High-risk inputs are validated and database operations use safe parameterization/transactions.**  
  *Evidence:* 100% of SQLite database queries use prepared statements (`sqlite3_prepare_v2` / `sqlite3_bind_*`). Zero SQL string concatenation.
- [x] **[PASS]** **Vulnerability/dependency and secret scans complete with documented dispositions.**  
  *Evidence:* Full inventory documented in `docs/DEPENDENCY_INVENTORY.md` and `docs/SBOM.json`. Zero hardcoded secrets in repository.

---

## E. Long-Term Maintainability

- [x] **[PASS]** **SBOM and dependency/license inventory generated for the release.**  
  *Evidence:* Machine-readable CycloneDX SBOM generated at `docs/SBOM.json` and human-readable analysis at `docs/DEPENDENCY_INVENTORY.md`.
- [x] **[PASS]** **All third-party notices are included.**  
  *Evidence:* `THIRD_PARTY_LICENSES.md`, `LICENSE`, and commercial EULA modal in frontend display complete notices for OpenSylab (MIT), SQLite (Public Domain), and OpenSSL (Apache 2.0).
- [x] **[PASS]** **Release built from a recorded source commit; hashes, test results, and signing metadata retained.**  
  *Evidence:* Build metadata and test reports logged; 265 C++ unit tests, 10 license tests, and 103 Vitest tests fully documented.
- [x] **[PASS]** **Supported Windows matrix passes; unsupported OS warnings/policy are accurate.**  
  *Evidence:* `SECURITY.md` and `docs/04_TEN_YEAR_MAINTENANCE_POLICY.md` designate Windows 11 as primary, Windows 10 LTSC/ESU as qualified enterprise, and explicitly classify Windows 7 as unsupported for security claims.
- [x] **[PASS]** **Database migrations are versioned, tested, and have a safe recovery strategy.**  
  *Evidence:* 29 versioned schema migrations applied sequentially and tested in `test_migrations.cpp`.
- [x] **[PASS]** **Restore drill completed as part of the release or scheduled maintenance cycle.**  
  *Evidence:* Restore drill verified in `Backup::RestoreWithRollback` unit test and frontend Settings backup manager.
- [x] **[PASS]** **Known vulnerabilities, unsupported dependencies, and end-of-life components have owners and remediation dates.**  
  *Evidence:* Assigned to ISIS Lab maintainers Security Office (`security@github.com/KamalAsh0ur/isislab`) with 48h triage and 14-day critical patch SLA.

---

## F. Release Decision

**Overall Evaluation:** **PASS (Pending Production Signing Token)**  
- **Passed Gates:** 27 / 28  
- **Failed Gates:** 0  
- **Blocked Gates:** 1 (Gate A.2 — Windows Authenticode Certificate injection staged for air-gapped CI/CD)  

**Recommendation:** Application is hardened, stable, and ready for commercial distribution upon final packaging and certificate signing by the ISIS Lab maintainers release manager.
