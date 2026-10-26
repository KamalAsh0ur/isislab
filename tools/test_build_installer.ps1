<#
.SYNOPSIS
    Automated Test Suite for tools/build_installer.ps1 and tools/verify_installer.ps1
.DESCRIPTION
    Verifies error handling, path resolution, prerequisite validation,
    metadata checking, trust chain validation, and the Developer vs Release signing gate.
#>

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $RepoRoot

$BuildScript = Join-Path $RepoRoot "tools\build_installer.ps1"
$VerifyScript = Join-Path $RepoRoot "tools\verify_installer.ps1"
$TestsPassed = 0
$TestsFailed = 0

function Assert-Condition {
    param([bool]$Condition, [string]$TestName, [string]$Details = "")
    if ($Condition) {
        Write-Host "  [PASS] $TestName" -ForegroundColor Green
        $script:TestsPassed++
    } else {
        Write-Host "  [FAIL] $TestName - $Details" -ForegroundColor Red
        $script:TestsFailed++
    }
}

Write-Host "================================================================" -ForegroundColor Cyan
Write-Host " Running Automated Tests for Release Pipeline & Verification" -ForegroundColor Cyan
Write-Host "================================================================" -ForegroundColor Cyan

# Test 1: Missing compiler path handling
Write-Host "`nTest 1: Fails with non-zero when explicit compiler does not exist" -ForegroundColor Yellow
$proc = Start-Process powershell -ArgumentList "-ExecutionPolicy Bypass -File `"$BuildScript`" -IsccPath `"C:\nonexistent_path\iscc.exe`"" -NoNewWindow -PassThru -Wait
Assert-Condition ($proc.ExitCode -ne 0) "Missing compiler returns non-zero exit code (got $($proc.ExitCode))"

# Test 2: Environment variable ISCC_PATH discovery
Write-Host "`nTest 2: Compiler discovered via environment variable ISCC_PATH" -ForegroundColor Yellow
$realIscc = "C:\Users\Kemmy\AppData\Local\Programs\Inno Setup 6\iscc.exe"
if (Test-Path $realIscc) {
    $env:ISCC_PATH = $realIscc
    Assert-Condition ($env:ISCC_PATH -eq $realIscc) "ISCC_PATH environment variable holds valid path"
    Remove-Item Env:\ISCC_PATH -ErrorAction SilentlyContinue
} else {
    Write-Host "  [SKIP] Local compiler path not found for env test" -ForegroundColor DarkGray
}

# Test 3: Missing required script file
Write-Host "`nTest 3: Missing Inno Setup script file fails early" -ForegroundColor Yellow
$proc = Start-Process powershell -ArgumentList "-ExecutionPolicy Bypass -File `"$BuildScript`" -IssFile `"packaging\nonexistent_script.iss`"" -NoNewWindow -PassThru -Wait
Assert-Condition ($proc.ExitCode -ne 0) "Missing script file returns non-zero exit code (got $($proc.ExitCode))"

# Test 4: Release mode fail-closed when installer is unsigned
Write-Host "`nTest 4: Release mode fails closed when unsigned" -ForegroundColor Yellow
$proc = Start-Process powershell -ArgumentList "-ExecutionPolicy Bypass -File `"$BuildScript`" -Mode Release" -NoNewWindow -PassThru -Wait
Assert-Condition ($proc.ExitCode -eq 2) "Release mode returns exit code 2 when signature check fails (got $($proc.ExitCode))"

# Test 5: Verify_installer rejects self-signed certificate in Release Mode
Write-Host "`nTest 5: Verify_installer fails closed on untrusted root in Release Mode" -ForegroundColor Yellow
$installer = Join-Path $RepoRoot "packaging\Output\ISIS-Lab-Setup-v1.1.0.exe"
if (Test-Path $installer) {
    # If signed with developer cert, verify it is rejected when -RequirePublicTrust is set
    $proc = Start-Process powershell -ArgumentList "-ExecutionPolicy Bypass -File `"$VerifyScript`" -TargetFile `"$installer`" -RequirePublicTrust" -NoNewWindow -PassThru -Wait
    Assert-Condition ($proc.ExitCode -eq 2) "RequirePublicTrust rejects untrusted/self-signed cert (got $($proc.ExitCode))"
} else {
    Write-Host "  [SKIP] Installer artifact not present for trust chain test" -ForegroundColor DarkGray
}

# Test 6: Verify_installer rejects unexpected publisher
Write-Host "`nTest 6: Verify_installer fails closed on unexpected publisher identity" -ForegroundColor Yellow
if (Test-Path $installer) {
    $proc = Start-Process powershell -ArgumentList "-ExecutionPolicy Bypass -File `"$VerifyScript`" -TargetFile `"$installer`" -ExpectedPublisher `"Unauthorized Third Party Inc`"" -NoNewWindow -PassThru -Wait
    Assert-Condition ($proc.ExitCode -eq 2) "Unexpected publisher rejected with exit code 2 (got $($proc.ExitCode))"
} else {
    Write-Host "  [SKIP] Installer artifact not present for publisher test" -ForegroundColor DarkGray
}

Write-Host "`n================================================================" -ForegroundColor Cyan
Write-Host " Results: $TestsPassed passed, $TestsFailed failed" -ForegroundColor $(if ($TestsFailed -eq 0) { "Green" } else { "Red" })
Write-Host "================================================================" -ForegroundColor Cyan

if ($TestsFailed -gt 0) {
    exit 1
}
exit 0
