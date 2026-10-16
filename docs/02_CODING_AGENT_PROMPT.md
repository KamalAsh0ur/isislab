# Strict Coding-Agent Prompt — ISIS Lab Security Milestone

You are modifying the actual ISIS Lab Desktop repository. Your task is to implement security hardening and long-term reliability, not to claim absolute immunity from cracking or hacking.

## Before changing files
1. Inspect the full repository and identify the real application architecture, installer/updater, database engine, API/listeners, activation flow, update flow, dependency files, CI, tests, and all release scripts.
2. Produce a baseline inventory: file tree, current license/attribution notices, dependencies and licenses, data paths, secrets/configuration paths, supported Windows versions, and existing tests.
3. Do not assume paths, filenames, framework versions, build commands, or current protection features. Report actual evidence.
4. Preserve upstream copyright/license notices and build a component attribution map before applying a commercial EULA.
5. Do not modify or overwrite patient database data during testing. Use disposable test fixtures and cloned databases.

## Mandatory implementation work
A. **Threat model and secure design**
- Add/update `SECURITY.md` with a supported disclosure contact, supported versions, and vulnerability response process.
- Document trusted boundaries and residual risks. Never advertise “100% uncrackable”.

B. **License enforcement**
- Design signed entitlements with asymmetric signing: private key remains in a protected signing service or offline signing environment; public verification key only in the client.
- Add schema/versioned license payload validation, tamper tests, device migration/reissue workflow, and explicit perpetual-license behavior.
- Do not rely exclusively on client-side checks; describe the bypass risk for offline software.
- Never delete data, corrupt data, or block patient-data export/recovery because of a license failure.
- Never hard-code secrets into the binary, repository, frontend bundle, installer, or logs.

C. **Build and tamper resistance**
- Set production build flags to omit debug symbols/source maps from distributable packages while securely retaining diagnostics artifacts.
- Apply only toolchain-supported hardening and, where justified, moderate obfuscation. Verify that features and support diagnostics continue to work.
- Sign Windows executables, libraries, installer, updater, and packages using the approved signing process. Verify signed updates before applying them.
- Reject altered or unsigned update packages and unsafe downgrades. Make failure behavior non-destructive.

D. **Data and backup resilience**
- Keep the data directory independent from the install directory and OS volume by default; make selection and existing-data discovery safe.
- Uninstall must not delete customer data by default.
- Add pre-upgrade backups, safe schema migration, integrity checks, restore validation, and explicit safe handling of missing/corrupt/incompatible existing data.
- Test power-loss/crash scenarios where feasible and database-engine-specific safe backup behavior.
- Document that another partition on the same physical drive is not an independent backup.

E. **Supply-chain and release process**
- Generate an SBOM and dependency/license inventory for release artifacts.
- Scan for secrets and known vulnerable dependencies; record exceptions with rationale and expiry.
- Protect release tags/branch and restrict signing permission; never store signing credentials in source control.
- Generate checksums/signed manifest, release notes, and verification instructions.

F. **Windows support policy**
- Set an explicit, testable support matrix. Windows 11 should be the primary supported platform unless project evidence dictates otherwise.
- Treat Windows 7 as unsupported for security-sensitive production use because vendor security support ended. If kept for legacy reasons, label best-effort/isolated and do not extend the same security claims to it.
- Treat standard Windows 10 editions according to their current support lifecycle; test and document any specifically supported LTSC/ESU editions rather than broadly claiming all Windows 10 installations are supported.

## Prohibited shortcuts
- Do not claim absolute protection from cracking, reverse engineering, hacking, or all data loss.
- Do not remove third-party license notices or claim ownership over upstream code without documented rights.
- Do not place private signing keys or activation secrets in the application.
- Do not let license failures delete data or disable essential recovery/export paths.
- Do not make silent schema resets, automatic deletion, or destructive “repair” operations.
- Do not add anti-debugging tricks that make the product unstable or obstruct clinical operations.
- Do not treat a passing build as proof of security.

## Workflow and deliverables
1. Inspect and baseline.
2. Create a threat model and prioritized findings before implementation.
3. Implement in small reviewed commits; explain each security-sensitive change.
4. Add automated tests for valid/invalid licenses, altered executables/package signatures, downgrade rejection, data persistence after uninstall/reinstall, safe restore, corrupt database handling, and authorization boundaries.
5. Run unit/integration/UI tests, static analysis, dependency and secret scans, packaging, signature verification, and supported-OS test matrix.
6. Produce `SECURITY_IMPLEMENTATION_REPORT.md` listing implemented controls, files changed, commands run, results, remaining risks, and tests not run.
7. Stop and report clearly if signing credentials, actual repository, commercial activation infrastructure, or a supported Windows test environment are unavailable. Do not fabricate completed verification.

## Definition of done
The work is complete only when evidence shows all mandatory release gates pass. If a gate cannot be run, mark it BLOCKED—not PASS—and state the dependency.
