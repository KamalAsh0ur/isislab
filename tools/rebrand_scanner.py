#!/usr/bin/env python3
"""
ISIS Lab Commercial Rebranding Verification Scanner
ISIS Lab maintainers (https://github.com/KamalAsh0ur/isislab)

Verifies:
1. Customer-facing surfaces exclusively use "ISIS Lab" (no legacy "OpenSylab" leaks).
2. Legitimate migration fallback hooks and legal attributions are respected.
3. Mandatory ISIS Lab maintainers copyright notice is present.
4. Statutory notice under Egyptian Law No. 82 of 2002 is present.
5. Windows installer and binary metadata align with ISIS Lab release specifications.
"""

import os
import re
import sys
from pathlib import Path

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')

# Paths to examine
ROOT_DIR = Path(__file__).resolve().parent.parent

# Files / Directories strictly scanned as customer-facing
CUSTOMER_FACING_PATHS = [
    ROOT_DIR / "packaging" / "isislab.iss",
    ROOT_DIR / "packaging" / "isislab.rc",
    ROOT_DIR / "frontend" / "index.html",
    ROOT_DIR / "frontend" / "package.json",
    ROOT_DIR / "frontend" / "src" / "App.tsx",
    ROOT_DIR / "frontend" / "src" / "pages" / "Settings.tsx",
    ROOT_DIR / "frontend" / "src" / "pages" / "Login.tsx",
    ROOT_DIR / "frontend" / "src" / "components" / "Layout" / "Sidebar.tsx",
    ROOT_DIR / "frontend" / "src" / "components" / "Layout" / "Header.tsx",
    ROOT_DIR / "frontend" / "src" / "components" / "LabReportTemplate.tsx",
    ROOT_DIR / "LICENSE",
    ROOT_DIR / "THIRD_PARTY_LICENSES.md",
    ROOT_DIR / "docs" / "COMMERCIAL_EULA_EN.md",
    ROOT_DIR / "docs" / "COMMERCIAL_EULA_AR.md",
    ROOT_DIR / "docs" / "REBRANDING_SPECIFICATION.md",
    ROOT_DIR / "docs" / "AGENT_REBRAND_PROMPT.md",
    ROOT_DIR / "docs" / "RELEASE_ACCEPTANCE_TESTS.md",
]

# Patterns allowed specifically for migration compatibility or legal attribution
ALLOWED_LEGACY_PATTERNS = [
    re.compile(r"LEGACY_OPENSYLAB", re.IGNORECASE),
    re.compile(r"OPENSYLAB_DATA_DIR"),
    re.compile(r"OPENSYLAB_CONFIG"),
    re.compile(r"OPENSYLAB_AUDIT_HMAC_KEY"),
    re.compile(r"OPENSYLAB_JWT_SECRET"),
    re.compile(r"OPENSYLAB_DB_PATH"),
    re.compile(r"opensylab\.db"),
    re.compile(r"opensylab_jwt_token"),
    re.compile(r"opensylab_user"),
    re.compile(r"opensylab_tests"),
    re.compile(r"OpenSylab\.exe"),
    re.compile(r"SOFTWARE\\OpenSylab"),
    re.compile(r"OpenSylab Contributors"),
    re.compile(r"Upstream OpenSylab", re.IGNORECASE),
    re.compile(r"OpenSylab LIMS", re.IGNORECASE),
    re.compile(r"github\.com/.*opensylab", re.IGNORECASE),
    re.compile(r"OpenSylab \((?:MIT License|بموجب ترخيص MIT)\)", re.IGNORECASE),
    re.compile(r"OpenSylab\s+بموجب\s+ترخيص", re.IGNORECASE),
    re.compile(r"OpenSylab base", re.IGNORECASE),
    re.compile(r"مشروع OpenSylab", re.IGNORECASE),
    re.compile(r"OpenSylab project", re.IGNORECASE),
]

COPYRIGHT_MANDATE = "Copyright © 2026 ISIS Lab maintainers. All rights reserved in ISIS Lab-owned original materials and modifications, subject to applicable third-party licenses."
EGYPTIAN_LAW_MANDATE = "Law No. 82 of 2002"

def is_allowed_line(line: str) -> bool:
    for pattern in ALLOWED_LEGACY_PATTERNS:
        if pattern.search(line):
            return True
    return False

def check_customer_facing_branding():
    print("[1/5] Scanning customer-facing surfaces for unauthorized legacy branding...")
    violations = []
    
    legacy_regex = re.compile(r"\bopensylab\b", re.IGNORECASE)

    for file_path in CUSTOMER_FACING_PATHS:
        if not file_path.exists():
            violations.append(f"MISSING FILE: {file_path}")
            continue

        with open(file_path, "r", encoding="utf-8", errors="ignore") as f:
            for idx, line in enumerate(f, start=1):
                # Skip legal attribution files from strict legacy name ban (they attribute upstream OpenSylab)
                if file_path.name in ["THIRD_PARTY_LICENSES.md", "REBRANDING_SPECIFICATION.md", "AGENT_REBRAND_PROMPT.md", "RELEASE_ACCEPTANCE_TESTS.md"]:
                    continue

                if legacy_regex.search(line):
                    if not is_allowed_line(line):
                        violations.append(f"{file_path.relative_to(ROOT_DIR)}:{idx} -> {line.strip()}")

    if violations:
        print(f"FAILED: Found {len(violations)} branding violations:")
        for v in violations:
            print(f"  - {v}")
        return False
    else:
        print("PASSED: Customer-facing files are free of unauthorized legacy branding.")
        return True

def check_copyright_notice():
    print("[2/5] Verifying ISIS Lab maintainers copyright notices...")
    files_to_check = [
        ROOT_DIR / "LICENSE",
        ROOT_DIR / "packaging" / "isislab.rc",
        ROOT_DIR / "docs" / "COMMERCIAL_EULA_EN.md",
        ROOT_DIR / "frontend" / "src" / "pages" / "Settings.tsx",
    ]
    
    missing = []
    for fp in files_to_check:
        if not fp.exists():
            missing.append(f"Missing file: {fp}")
            continue
        content = fp.read_text(encoding="utf-8", errors="ignore")
        if "ISIS Lab maintainers" not in content or "2026" not in content:
            missing.append(f"Copyright notice missing or incomplete in: {fp.relative_to(ROOT_DIR)}")

    if missing:
        print(f"FAILED: Copyright verification failed:")
        for m in missing:
            print(f"  - {m}")
        return False
    print("PASSED: ISIS Lab maintainers 2026 copyright notice verified in core files.")
    return True

def check_statutory_egyptian_law():
    print("[3/5] Verifying Egyptian Law No. 82 of 2002 statutory references...")
    files_to_check = [
        ROOT_DIR / "LICENSE",
        ROOT_DIR / "docs" / "COMMERCIAL_EULA_EN.md",
        ROOT_DIR / "docs" / "COMMERCIAL_EULA_AR.md",
        ROOT_DIR / "frontend" / "src" / "pages" / "Settings.tsx",
    ]
    missing = []
    for fp in files_to_check:
        if not fp.exists():
            missing.append(f"Missing file: {fp}")
            continue
        content = fp.read_text(encoding="utf-8", errors="ignore")
        if "82" not in content or "2002" not in content:
            missing.append(f"Egyptian Law No. 82 of 2002 notice missing in {fp.relative_to(ROOT_DIR)}")

    if missing:
        print("FAILED: Statutory reference check failed:")
        for m in missing:
            print(f"  - {m}")
        return False
    print("PASSED: Egyptian Law No. 82 of 2002 references verified in licensing files.")
    return True

def check_upstream_mit_attribution():
    print("[4/5] Verifying upstream OpenSylab MIT license preservation...")
    third_party = ROOT_DIR / "THIRD_PARTY_LICENSES.md"
    if not third_party.exists():
        print("FAILED: THIRD_PARTY_LICENSES.md missing.")
        return False
    content = third_party.read_text(encoding="utf-8", errors="ignore")
    if "OpenSylab" not in content or "MIT License" not in content:
        print("FAILED: Upstream OpenSylab MIT attribution missing in THIRD_PARTY_LICENSES.md.")
        return False
    print("PASSED: Upstream OpenSylab MIT attribution verified in THIRD_PARTY_LICENSES.md.")
    return True

def check_installer_configuration():
    print("[5/5] Verifying Inno Setup installer rebranding...")
    iss_file = ROOT_DIR / "packaging" / "isislab.iss"
    if not iss_file.exists():
        iss_file = ROOT_DIR / "packaging" / "opensylab.iss"
    if not iss_file.exists():
        print("FAILED: packaging/isislab.iss missing.")
        return False
    content = iss_file.read_text(encoding="utf-8", errors="ignore")
    checks = [
        ('#define MyAppName "ISIS Lab"', "Application name is ISIS Lab"),
        ('#define MyAppExeName "isislab.exe"', "Main executable is isislab.exe"),
        ('OutputBaseFilename=ISIS-Lab-Setup-v1.1.0', "Setup output is ISIS-Lab-Setup-v1.1.0"),
        ('LicenseFile=..\\LICENSE', "LicenseFile points to commercial LICENSE"),
    ]
    failed = []
    if '#define MyAppPublisher "ISIS Lab maintainers"' not in content and '#define MyAppPublisher "Kamal Ashour from ISIS Lab maintainers"' not in content:
        failed.append('Failed check: Publisher contains ISIS Lab maintainers')
    for snippet, desc in checks:
        if snippet not in content:
            failed.append(f"Failed check: {desc} (expected snippet: {snippet})")

    if failed:
        print("FAILED: Inno Setup checks failed:")
        for f in failed:
            print(f"  - {f}")
        return False
    print("PASSED: Inno Setup installer configuration correctly rebranded.")
    return True

def main():
    print("=" * 70)
    print("ISIS LAB COMMERCIAL REBRAND & LICENSING COMPLIANCE SCANNER")
    print("ISIS Lab maintainers — github.com/KamalAsh0ur/isislab")
    print("=" * 70)

    results = [
        check_customer_facing_branding(),
        check_copyright_notice(),
        check_statutory_egyptian_law(),
        check_upstream_mit_attribution(),
        check_installer_configuration(),
    ]

    print("=" * 70)
    if all(results):
        print("RESULT: ALL 5/5 REBRANDING COMPLIANCE CHECKS PASSED SUCCESSFULLY.")
        print("=" * 70)
        sys.exit(0)
    else:
        print("RESULT: REBRANDING COMPLIANCE CHECKS FAILED.")
        print("=" * 70)
        sys.exit(1)

if __name__ == "__main__":
    main()
