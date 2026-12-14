# Security Policy

ISIS Lab handles clinical laboratory data. We take security reports seriously.

## Reporting a vulnerability
Please do not open a public issue for security vulnerabilities. Use GitHub's private vulnerability reporting on this repository (Security tab → Report a vulnerability), or contact the maintainers through the repository.

## Scope
Authentication and RBAC bypass, audit-trail tampering, patient-data exposure, injection flaws, and insecure defaults are in scope.

## Operator responsibilities
Deployments must set strong secrets via environment variables, rotate any example credentials, restrict network access to the lab LAN, and back up the local database. ISIS Lab is not a certified medical device; operators remain responsible for validation and patient-data protection.
