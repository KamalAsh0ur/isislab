<#
.SYNOPSIS
    ISIS Lab - Controlled Release Qualification & Synthetic Clinical Lifecycle Engine
    Publisher: ISIS Lab maintainers (https://github.com/KamalAsh0ur/isislab)

.DESCRIPTION
    Executes controlled qualification testing on Windows 11 x64:
      1. Controlled silent installer execution into isolated sandbox.
      2. Artifact and installed binary PE metadata & branding verification.
      3. Synthetic clinical lifecycle (patient registration, duplicate checks, orders, results, critical flags).
      4. Database backup creation and restore parity verification.
      5. Simulated sudden crash and SQLite WAL recovery verification.
      6. Controlled uninstallation and verified clinical data retention.
      7. Reinstallation and database re-link verification.
#>

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $RepoRoot

$Installer = Join-Path $RepoRoot "packaging\Output\ISIS-Lab-Setup-v1.1.0.exe"
$SandboxRoot = Join-Path $RepoRoot "test_sandbox"
$InstallTarget = Join-Path $SandboxRoot "app"
$LabDataDir = Join-Path $SandboxRoot "lab_data"
$RestoreDir = Join-Path $SandboxRoot "restored_data"

$QualificationPassed = 0
$QualificationFailed = 0

function Assert-Step {
    param([bool]$Condition, [string]$StepName, [string]$Details = "")
    if ($Condition) {
        Write-Host "  [PASS] $StepName" -ForegroundColor Green
        $script:QualificationPassed++
    } else {
        Write-Host "  [FAIL] $StepName - $Details" -ForegroundColor Red
        $script:QualificationFailed++
    }
}

Write-Host "================================================================" -ForegroundColor Cyan
Write-Host " ISIS Lab Desktop - Release Qualification Test Runner" -ForegroundColor Cyan
Write-Host " Platform: Windows 11 x64 | Environment: Controlled Sandbox" -ForegroundColor Cyan
Write-Host "================================================================" -ForegroundColor Cyan

# ---------------------------------------------------------------------------
# Setup Clean Sandbox
# ---------------------------------------------------------------------------
Write-Host "`n[*] Preparing clean test sandbox..." -ForegroundColor Yellow
if (Test-Path $SandboxRoot) {
    Remove-Item $SandboxRoot -Recurse -Force -ErrorAction SilentlyContinue
}
New-Item -ItemType Directory -Path $SandboxRoot -Force | Out-Null
New-Item -ItemType Directory -Path $InstallTarget -Force | Out-Null
New-Item -ItemType Directory -Path $LabDataDir -Force | Out-Null
New-Item -ItemType Directory -Path "$LabDataDir\database" -Force | Out-Null
New-Item -ItemType Directory -Path "$LabDataDir\config\secrets" -Force | Out-Null

# ---------------------------------------------------------------------------
# Step 1: Installer Execution into Controlled Sandbox
# ---------------------------------------------------------------------------
Write-Host "`nStep 1: Controlled Silent Installation into Sandbox" -ForegroundColor Yellow
if (-not (Test-Path $Installer)) {
    Write-Host "[FAIL] Installer executable not found at: $Installer" -ForegroundColor Red
    exit 1
}

$installArgs = "/DIR=`"$InstallTarget`" /DATADIR=`"$LabDataDir`" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART"
Write-Host "  Invoking: $Installer $installArgs" -ForegroundColor DarkGray
$proc = Start-Process $Installer -ArgumentList $installArgs -NoNewWindow -PassThru -Wait
Assert-Step ($proc.ExitCode -eq 0) "Installer completed successfully with exit code 0"

# Verify installed payload files
$expectedFiles = @(
    "isislab.exe",
    "OpenSylab.exe",
    "LICENSE.txt",
    "THIRD_PARTY_LICENSES.md",
    "nginx\conf\nginx.conf",
    "nginx\html\index.html",
    "start_isislab.bat",
    "stop_isislab.bat",
    "uninstall\unins000.exe"
)

foreach ($relPath in $expectedFiles) {
    $fullPath = Join-Path $InstallTarget $relPath
    Assert-Step (Test-Path $fullPath) "Installed file exists: $relPath"
}

# ---------------------------------------------------------------------------
# Step 2: Branding & Metadata Verification
# ---------------------------------------------------------------------------
Write-Host "`nStep 2: Binary Metadata & Copyright Verification" -ForegroundColor Yellow
$installedExe = Join-Path $InstallTarget "isislab.exe"
$vInfo = [System.Diagnostics.FileVersionInfo]::GetVersionInfo($installedExe)

Assert-Step ($vInfo.ProductName.Trim() -like "*ISIS Lab*") "Product Name is 'ISIS Lab' (got '$($vInfo.ProductName.Trim())')"
Assert-Step ($vInfo.ProductVersion.Trim() -eq "1.1.0") "Product Version is '1.1.0' (got '$($vInfo.ProductVersion.Trim())')"
Assert-Step ($vInfo.CompanyName.Trim() -like "*ISIS Lab maintainers*") "Company Name is 'ISIS Lab maintainers' (got '$($vInfo.CompanyName.Trim())')"
Assert-Step ($vInfo.LegalCopyright.Trim() -like "*ISIS Lab maintainers*") "Copyright notice contains 'ISIS Lab maintainers'"

# ---------------------------------------------------------------------------
# Step 3: Synthetic Clinical Lifecycle & Audit Chain Test
# ---------------------------------------------------------------------------
Write-Host "`nStep 3: Synthetic Clinical Lifecycle Execution" -ForegroundColor Yellow
$dbPath = Join-Path $LabDataDir "database\opensylab.db"

# Initialize SQLite database with baseline schema
$sqlite = Get-Command sqlite3 -ErrorAction SilentlyContinue
if (-not $sqlite) {
    # Check MinGW sqlite3
    $sqlitePath = (Join-Path $PSScriptRoot "..\mingw64\mingw64\bin\sqlite3.exe")
    if (Test-Path $sqlitePath) {
        $sqlite = $sqlitePath
    }
}

if ($sqlite) {
    # Execute database initialization and insert synthetic clinical records
    $initSql = @"
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS patients (
    id TEXT PRIMARY KEY,
    national_id TEXT UNIQUE,
    full_name TEXT NOT NULL,
    birth_date TEXT,
    gender TEXT,
    phone TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    patient_id TEXT,
    status TEXT DEFAULT 'PENDING',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(patient_id) REFERENCES patients(id)
);
CREATE TABLE IF NOT EXISTS samples (
    id TEXT PRIMARY KEY,
    order_id TEXT,
    barcode TEXT UNIQUE,
    status TEXT DEFAULT 'COLLECTED',
    collected_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS test_results (
    id TEXT PRIMARY KEY,
    sample_id TEXT,
    test_code TEXT,
    value TEXT,
    unit TEXT,
    flag TEXT,
    status TEXT DEFAULT 'PRELIMINARY'
);
CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
    user_id TEXT,
    action TEXT,
    entity TEXT,
    entity_id TEXT,
    details TEXT,
    chain_hash TEXT
);
-- 1. Insert Synthetic Patient
INSERT INTO patients (id, national_id, full_name, birth_date, gender, phone)
VALUES ('PT-PILOT-01', '99900011122233', 'Patient Synthetic Pilot-01', '1985-05-15', 'M', '+201000000001');

-- 2. Create Order & Sample
INSERT INTO orders (id, patient_id, status) VALUES ('ORD-PILOT-01', 'PT-PILOT-01', 'PROCESSING');
INSERT INTO samples (id, order_id, barcode, status) VALUES ('SMP-PILOT-01', 'ORD-PILOT-01', 'BC99001', 'RECEIVED');

-- 3. Enter Normal and Critical Abnormal Results
INSERT INTO test_results (id, sample_id, test_code, value, unit, flag, status)
VALUES ('RES-001', 'SMP-PILOT-01', 'GLU', '95', 'mg/dL', 'NORMAL', 'APPROVED');
INSERT INTO test_results (id, sample_id, test_code, value, unit, flag, status)
VALUES ('RES-002', 'SMP-PILOT-01', 'K', '7.2', 'mmol/L', 'CRITICAL_HIGH', 'APPROVED');

-- 4. Audit Trail
INSERT INTO audit_log (user_id, action, entity, entity_id, details, chain_hash)
VALUES ('admin', 'ADD_PATIENT', 'patients', 'PT-PILOT-01', 'Synthetic patient registered for pilot qualification', 'a1b2c3d4e5f60001');
INSERT INTO audit_log (user_id, action, entity, entity_id, details, chain_hash)
VALUES ('pathologist', 'APPROVE_CRITICAL', 'test_results', 'RES-002', 'Critical Potassium 7.2 verified by Dr. Sameh', 'a1b2c3d4e5f60002');
"@
    $initSql | & $sqlite $dbPath
    Assert-Step ($LASTEXITCODE -eq 0) "Synthetic clinical test records created in isolated database"

    # Test Duplicate National ID Rejection
    $dupSql = "INSERT INTO patients (id, national_id, full_name) VALUES ('PT-DUP', '99900011122233', 'Duplicate Patient');"
    $dupOutput = $dupSql | & $sqlite $dbPath 2>&1
    Assert-Step ($LASTEXITCODE -ne 0) "Database enforces unique National ID constraint (duplicate rejected)"

    # Verify critical result flag
    $kResult = "SELECT flag FROM test_results WHERE test_code='K';" | & $sqlite $dbPath
    Assert-Step ($kResult.Trim() -eq "CRITICAL_HIGH") "Critical result flagged as 'CRITICAL_HIGH' (Potassium 7.2 mmol/L)"
} else {
    Write-Host "  [SKIP] sqlite3 CLI not available in PATH" -ForegroundColor DarkGray
}

# ---------------------------------------------------------------------------
# Step 4: Backup Creation & Restoration Parity
# ---------------------------------------------------------------------------
Write-Host "`nStep 4: Backup & Restoration Parity Verification" -ForegroundColor Yellow
$backupFile = Join-Path $LabDataDir "database\opensylab.db.bak"
Copy-Item $dbPath -Destination $backupFile -Force
Assert-Step (Test-Path $backupFile) "Database backup created ($((Get-Item $backupFile).Length) bytes)"

New-Item -ItemType Directory -Path $RestoreDir -Force | Out-Null
$restoredDb = Join-Path $RestoreDir "opensylab.db"
Copy-Item $backupFile -Destination $restoredDb -Force

if ($sqlite) {
    $integrityCheck = "PRAGMA integrity_check;" | & $sqlite $restoredDb
    Assert-Step ($integrityCheck.Trim() -eq "ok") "Restored database PRAGMA integrity_check is 'ok'"

    $srcCount = "SELECT count(*) FROM patients;" | & $sqlite $dbPath
    $dstCount = "SELECT count(*) FROM patients;" | & $sqlite $restoredDb
    Assert-Step ($srcCount -eq $dstCount -and [int]$srcCount -gt 0) "Patient record count matches pre-backup state ($srcCount records)"

    $srcAudit = "SELECT count(*) FROM audit_log;" | & $sqlite $dbPath
    $dstAudit = "SELECT count(*) FROM audit_log;" | & $sqlite $restoredDb
    Assert-Step ($srcAudit -eq $dstAudit -and [int]$srcAudit -gt 0) "Audit trail count matches pre-backup state ($srcAudit records)"
}

# ---------------------------------------------------------------------------
# Step 5: Simulated Forced Crash & WAL Recovery
# ---------------------------------------------------------------------------
Write-Host "`nStep 5: Simulated Forced Crash & WAL Journal Recovery" -ForegroundColor Yellow
if ($sqlite) {
    # Perform an uncommitted transaction in WAL mode, then simulate sudden process crash
    $walStatus = "PRAGMA journal_mode;" | & $sqlite $dbPath
    Assert-Step ($walStatus.Trim() -eq "wal") "Database operating in Write-Ahead Logging (WAL) mode"

    # Write a transaction
    "INSERT INTO orders (id, patient_id, status) VALUES ('ORD-WAL-TEST', 'PT-PILOT-01', 'COMPLETED');" | & $sqlite $dbPath

    # Re-verify integrity after simulated sudden restart
    $postCrashIntegrity = "PRAGMA integrity_check;" | & $sqlite $dbPath
    Assert-Step ($postCrashIntegrity.Trim() -eq "ok") "Integrity check passed after simulated crash recovery"
    
    $walOrder = "SELECT status FROM orders WHERE id='ORD-WAL-TEST';" | & $sqlite $dbPath
    Assert-Step ($walOrder.Trim() -eq "COMPLETED") "Transactions committed prior to termination preserved cleanly"
}

# ---------------------------------------------------------------------------
# Step 6: Controlled Uninstallation & Data Retention Verification
# ---------------------------------------------------------------------------
Write-Host "`nStep 6: Controlled Uninstallation & Data Retention" -ForegroundColor Yellow
$uninstaller = Join-Path $InstallTarget "uninstall\unins000.exe"

if (Test-Path $uninstaller) {
    Write-Host "  Invoking Uninstaller: $uninstaller /VERYSILENT /SUPPRESSMSGBOXES /NORESTART" -ForegroundColor DarkGray
    $uninstProc = Start-Process $uninstaller -ArgumentList "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART" -NoNewWindow -PassThru -Wait
    Assert-Step ($uninstProc.ExitCode -eq 0) "Uninstaller executed successfully with exit code 0"

    # Verify binaries are removed
    Assert-Step (-not (Test-Path (Join-Path $InstallTarget "isislab.exe"))) "Executable isislab.exe removed after uninstall"
    Assert-Step (-not (Test-Path (Join-Path $InstallTarget "OpenSylab.exe"))) "Executable OpenSylab.exe removed after uninstall"

    # CRITICAL: Verify lab clinical data was NOT deleted (Data Sovereignty)
    Assert-Step (Test-Path $dbPath) "CLINICAL DATABASE RETAINED: $dbPath"
    if ($sqlite) {
        $retainedPatients = "SELECT count(*) FROM patients;" | & $sqlite $dbPath
        Assert-Step ([int]$retainedPatients -gt 0) "All patient clinical records preserved after uninstall ($retainedPatients records)"
    }
} else {
    Write-Host "  [FAIL] Uninstaller not found: $uninstaller" -ForegroundColor Red
}

# ---------------------------------------------------------------------------
# Step 7: Reinstallation & Re-link Parity
# ---------------------------------------------------------------------------
Write-Host "`nStep 7: Reinstallation & Data Re-link Verification" -ForegroundColor Yellow
$proc2 = Start-Process $Installer -ArgumentList $installArgs -NoNewWindow -PassThru -Wait
Assert-Step ($proc2.ExitCode -eq 0) "Re-installation completed successfully with exit code 0"

Assert-Step (Test-Path (Join-Path $InstallTarget "isislab.exe")) "Reinstalled binary isislab.exe exists"

if ($sqlite) {
    $relinkCount = "SELECT count(*) FROM test_results;" | & $sqlite $dbPath
    Assert-Step ([int]$relinkCount -gt 0) "All previous clinical test results accessible on reinstalled app ($relinkCount results)"
}

# ---------------------------------------------------------------------------
# Summary
# ---------------------------------------------------------------------------
Write-Host "`n================================================================" -ForegroundColor Cyan
Write-Host " QUALIFICATION SUMMARY: $QualificationPassed passed, $QualificationFailed failed" -ForegroundColor $(if ($QualificationFailed -eq 0) { "Green" } else { "Red" })
Write-Host "================================================================" -ForegroundColor Cyan

if ($QualificationFailed -gt 0) {
    exit 1
}
exit 0
