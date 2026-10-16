# ISIS Lab — Ten-Year Maintenance and Compatibility Policy

## 1. What “ten years” means

A ten-year planning horizon is not a promise that a single binary will work unchanged on every future computer/Windows release. ISIS Lab should have an architecture, data format, release process, and maintenance budget that can be renewed and tested over at least ten years.

Define public support commitments by product version and supported Windows edition/version. Publish a support matrix and end-of-support dates, and revise it as vendors change their lifecycles.

## 2. Operating-system policy

- **Primary target:** currently supported Windows 11 releases selected and tested by ISIS Lab maintainers.
- **Windows 10:** standard Home/Pro support ended October 14, 2025. Only support specific editions/builds if they are still serviced under a documented Microsoft lifecycle (for example, an eligible LTSC/ESU scenario) and they pass ISIS Lab tests.
- **Windows 7:** mainstream/extended support has ended; do not promise modern security for production clinical use on this platform. If legacy compatibility is retained, classify it as best-effort, isolated, and outside the normal security guarantee.
- **Future Windows:** qualify every target through automated and physical-device testing before labeling it supported.

## 3. Release and maintenance rhythm

Recommended operating model:
- Maintain a supported stable branch and a controlled release branch.
- Security issues: triage promptly, assign severity, document mitigation, and issue a signed patch according to severity and exploitability.
- Routine releases: tested bug fixes, dependency updates, and compatibility checks on a published cadence.
- Major upgrades: versioned migrations, pre-upgrade backup, restoration drill, rollback plan, and release notes.
- Annual review: update dependencies, cryptography choices, certificate strategy, supported OS matrix, privacy controls, backup procedures, and incident plan.

Specific response deadlines and support duration must be staffed and funded before they are advertised to customers.

## 4. Backward compatibility

- Keep a documented stable data schema and version identifiers.
- Migrations must be repeatable or safely guarded, transaction-aware where supported, and tested on copies of real-shaped datasets.
- Never silently downgrade a database schema; restore from a known compatible backup or execute a reviewed reverse migration.
- Keep import/export formats documented so customers can retrieve records even if a future ISIS Lab version is no longer available.
- Maintain regression datasets with synthetic or properly de-identified records; never use identifiable patient records in public CI.

## 5. Dependency longevity

For each direct and transitive dependency, record its license, supported versions, maintainer, known risks, and replacement strategy. Avoid unmaintained dependencies for critical security functions. Where a dependency becomes abandoned or incompatible, isolate and replace it behind a stable interface rather than allowing uncontrolled product drift.

## 6. Key and certificate lifecycle

Plan for signing-certificate renewal, private-key protection, key rotation, revocation, timestamp verification, and a recovery plan if a signing key is compromised. Do not make application activation depend on a single certificate that cannot be rotated safely. Existing signed licenses should have documented migration/revalidation behavior.

## 7. Recovery and exit strategy

Customers must have a documented way to back up, restore, export, and migrate their data. A license issue, maintenance lapse, server shutdown, or company operational issue must not silently destroy patient records. Preserve the lawful access rights stated in the customer agreement and provide a safe data-export path.
