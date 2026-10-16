# ISIS Lab — Security Architecture Specification

**Product:** ISIS Lab Desktop  
**Developer and commercial product owner:** ISIS Lab maintainers  
**Technical goal:** Strong resistance to piracy and tampering; robust protection of local data; secure releases; maintainability over a ten-year planning horizon.

## 1. Security objective and limits

The system SHALL use defence-in-depth. It SHALL NOT claim to be “100% uncrackable”, “impossible to reverse engineer”, “unhackable”, or immune to all data loss. Desktop code executes on a customer-controlled machine and can be inspected or modified by a determined attacker. Obfuscation and anti-tamper measures are deterrents, not guarantees.

The system SHALL prioritize patient safety, data integrity, legitimate customer access, and recovery over aggressive anti-piracy reactions. A failed license check, clock anomaly, server outage, or suspected tamper event SHALL NEVER delete clinical data, corrupt a database, or block customers from exporting/recovering their own records.

## 2. Threat model

Defend against:
- casual copying of the installation and reuse of a license;
- modifications to executable, DLL, resources, configuration, or update packages;
- forged or altered license files;
- malicious or accidental downgrade to a vulnerable release;
- compromised dependencies or build artifacts;
- unauthorized local access by users without Windows administrative rights;
- data loss caused by application upgrades, power loss, reinstalling Windows, uninstalling ISIS Lab, or storage failures;
- network interception of activation, update, and support traffic where those services exist.

Recognize as residual risks:
- an attacker with full control of the machine can patch local checks or extract client-side logic;
- a local administrator may access local patient records and process memory;
- disk/controller failure, theft, ransomware, and user deletion require independent backups and operational controls;
- no architecture can guarantee uninterrupted compatibility with unknown future Windows releases.

## 3. Licensing and activation

1. Prefer signed license entitlements using an asymmetric signature scheme. The private signing key MUST remain outside the distributed desktop binaries and customer devices. The application contains only the public verification key.
2. A license payload SHOULD include product identifier (`ISIS-LAB`), license ID, edition/entitlements, issue date, validity/maintenance terms where applicable, supported version policy, and any permitted device count. Validate signature and claims before accepting it.
3. Do not embed activation secrets, private keys, signing credentials, API tokens, or support credentials in source, executables, frontend bundles, installer scripts, or logs.
4. Device binding MUST be proportionate and documented. Do not rely solely on a MAC address, disk serial, or another easily changing identifier. Provide a documented reactivation/reset path for hardware replacement, OS reinstall, or customer migration.
5. Perpetual license behavior MUST be explicit. Expiry of a maintenance entitlement may stop access to new updates/support only if the contract says so; it MUST NOT unexpectedly disable the already licensed version or make patient data inaccessible.
6. If offline activation is supported, use a signed offline license file and a documented recovery/reissue workflow. Online server availability MUST NOT be a single point of failure for existing licensed offline use.
7. License failure MUST enter a safe state: explain the issue, retain local data access needed for continuity and export, log the event, and provide recovery instructions. Never damage data as an anti-piracy measure.
8. License validation must be centralized in a small, well-tested module and covered by positive and negative tests. Avoid scattering fragile checks throughout the UI.

## 4. Anti-tamper and reverse-engineering resistance

1. Build production releases without debug symbols, development source maps, test credentials, internal endpoints, or secret-bearing diagnostics. Retain symbol files securely for authorized debugging.
2. Enable compiler/linker hardening supported by the actual toolchain and validate the effect in CI. Use conservative, documented obfuscation for eligible client code only where it does not break updates, accessibility, compatibility, or debugging.
3. Verify important packaged resources and update manifests using signatures or trusted hashes. A mismatch should be detected and logged, then trigger a safe recovery/error path—not destructive behavior.
4. Do not depend on obfuscation, hidden strings, a custom file extension, a renamed executable, or client-side license checks as the sole security boundary.
5. Do not use anti-debugging that destabilizes clinical workflows, falsely accuses legitimate users, or prevents administrators from diagnosing faults.
6. Put any feature that genuinely requires trusted enforcement on a controlled service where feasible. For offline-only features, explicitly document the residual risk that a determined local attacker can patch client-side enforcement.

## 5. Signed installers and updates

1. Sign the installer, executable, DLLs, updater, and release artifacts with a trusted code-signing certificate suitable for the distribution model. Apply a trusted timestamp where supported.
2. Keep signing keys in a managed secure signing environment; restrict who can request/approve releases. Do not commit private keys or passwords to source control or CI logs.
3. The updater MUST verify update signature and product/channel/version before installation, and reject invalid or altered packages.
4. Protect against downgrade to a known vulnerable version. Support a deliberate rollback only when the rollback package is signed and the database migration path is safe.
5. Publish release hashes and a signed release manifest. Use HTTPS, but do not treat HTTPS alone as proof that a downloaded package is authentic.
6. Test install, upgrade, repair, uninstall, offline use, and rollback. Uninstall MUST preserve the data directory by default and require a separate, explicit, well-explained user action to delete data.

## 6. Secrets, identity, and Windows privileges

- Run the application as a standard user wherever possible; use elevation only for installation or operations that require it.
- Apply restrictive Windows ACLs to the data directory and backup directory; avoid world-writable locations.
- Store machine-local secrets using an appropriate OS-backed protected-storage mechanism where compatible. Define a recovery strategy before encrypting data keys; never store an encryption key next to the encrypted database without protection.
- Do not log patient identifiers, results, activation secrets, tokens, or database keys unless strictly required; redact them by default.
- If a local API/server exists, bind only to required interfaces, authenticate every privileged operation, validate input, protect against CSRF where applicable, and avoid broad unauthenticated listening on the LAN.
- Use least privilege and role-based authorization for clinical operations. Administrative application status must not imply clinical sign-off authority.

## 7. Patient data and recovery

1. Keep application binaries separate from patient data. Use a configurable data directory outside the program installation directory and preferably outside the OS volume, while clearly explaining that a second partition on the same physical drive is not an independent backup.
2. Use transactions, crash-safe database settings, schema migrations with pre-migration backup, integrity checks, and safe recovery paths appropriate to the database engine.
3. Backups MUST be versioned, integrity-checked, and stored on a physically independent or otherwise failure-independent target. At least one copy should be offline or protected from ransomware where operationally feasible.
4. Regularly test full restoration to a clean installation. A “backup succeeded” message without a restore test is insufficient.
5. Backups must include all required data: database, attachments, report artifacts where necessary, relevant configuration, and encryption/recovery material according to policy.
6. On database corruption, preserve the damaged original for diagnosis, do not overwrite it automatically, and guide the user through restoration to a separate path.
7. Never silently create an empty new database when an existing data directory is missing, corrupt, or incompatible. Stop and ask the user to locate/restore existing data.

## 8. Secure software supply chain

- Maintain a Software Bill of Materials (SBOM) for each release and an inventory of direct/transitive dependency licenses.
- Preserve notices for third-party components. The product EULA may govern ISIS Lab-owned portions but must not purport to extinguish rights granted by third-party licenses.
- Pin dependencies where practical; review changes, scan for known vulnerabilities, scan for accidental secrets, and remove unused dependencies.
- Protect the release branch with review, strong authentication, least privilege, and a controlled tagged release process.
- Build release artifacts from a recorded source commit and retain build logs, test results, SBOM, hashes, and signing metadata.
- Follow a secure development lifecycle aligned with NIST SSDF; periodically review updates to the framework and relevant ecosystem guidance.

## 9. Security events and customer recovery

The app SHALL provide clear messages for license errors, failed signature verification, unsafe upgrades, detected corruption, backup failures, and restore failures. Error messages must not expose secrets. A documented incident procedure must cover triage, customer notification where appropriate, patched releases, compromised signing-key response, license reissue, and forensic preservation.

## 10. Required implementation evidence

This spec is not implemented until the real repository has:
- code changes merged and reviewed;
- tests passing in CI;
- signed test and production builds verified on target Windows versions;
- positive and negative license tests;
- tamper detection/update signature tests;
- backup/restore and reinstall tests;
- dependency/license inventory;
- documented unsupported-platform limitations;
- a security review of the released artifact, not only the source tree.
