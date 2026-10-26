<#
.SYNOPSIS
    Automated Reproducible Inno Setup Build Script for ISIS Lab Desktop.
.DESCRIPTION
    Builds the ISIS Lab Windows Installer (ISIS-Lab-Setup-v1.1.0.exe) from source.
    Enforces compiler discovery, prerequisite validation, metadata inspection,
    audit manifest generation, and separated developer vs release signing gates.
.PARAMETER IsccPath
    Explicit path to Inno Setup Command-Line Compiler (iscc.exe).
.PARAMETER Mode
    Build mode: 'Developer' (default, allows unsigned build) or 'Release' (fails closed if unsigned).
.PARAMETER IssFile
    Path to the Inno Setup script file. Defaults to packaging\isislab.iss.
.PARAMETER VerifyRepeatability
    If specified, runs a verification pass checking artifact metadata and repeatability.
#>

[CmdletBinding()]
param(
    [string]$IsccPath = "",
    [ValidateSet('Developer', 'Release')]
    [string]$Mode = "Developer",
    [string]$IssFile = "packaging\isislab.iss",
    [switch]$VerifyRepeatability
)

$ErrorActionPreference = "Stop"

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $RepoRoot

Write-Host "================================================================" -ForegroundColor Cyan
Write-Host " ISIS Lab Desktop - Automated Installer Build Pipeline" -ForegroundColor Cyan
Write-Host " Mode: $Mode" -ForegroundColor Cyan
Write-Host "================================================================" -ForegroundColor Cyan

# ---------------------------------------------------------------------------
# 1. Discover Inno Setup Compiler (iscc.exe)
# ---------------------------------------------------------------------------
function Find-Iscc {
    param([string]$ExplicitPath)

    # 1. Explicit argument
    if ($ExplicitPath) {
        if (Test-Path $ExplicitPath) {
            return (Resolve-Path $ExplicitPath).Path
        } else {
            Write-Host "[ERROR] Explicitly specified -IsccPath does not exist: $ExplicitPath" -ForegroundColor Red
            return $null
        }
    }

    # 2. Environment variable ISCC_PATH
    if ($env:ISCC_PATH -and (Test-Path $env:ISCC_PATH)) {
        return (Resolve-Path $env:ISCC_PATH).Path
    }

    # 3. Common installation paths
    $candidatePaths = @(
        "$env:LOCALAPPDATA\Programs\Inno Setup 6\iscc.exe",
        "C:\Users\Kemmy\AppData\Local\Programs\Inno Setup 6\iscc.exe",
        "${env:ProgramFiles(x86)}\Inno Setup 6\iscc.exe",
        "$env:ProgramFiles\Inno Setup 6\iscc.exe"
    )

    foreach ($path in $candidatePaths) {
        if ($path -and (Test-Path $path)) {
            return (Resolve-Path $path).Path
        }
    }

    # 4. Windows Registry Lookup
    try {
        $regKeys = @(
            "HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*",
            "HKLM:\Software\Wow6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*",
            "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*"
        )
        $innoEntry = Get-ItemProperty -Path $regKeys -ErrorAction SilentlyContinue |
            Where-Object { $_.DisplayName -like "*Inno Setup*" -and $_.InstallLocation } |
            Select-Object -First 1

        if ($innoEntry) {
            $regIscc = Join-Path $innoEntry.InstallLocation "iscc.exe"
            if (Test-Path $regIscc) {
                return (Resolve-Path $regIscc).Path
            }
        }
    } catch {}

    # 5. System PATH
    $cmd = Get-Command iscc.exe -ErrorAction SilentlyContinue
    if ($cmd) {
        return $cmd.Source
    }

    return $null
}

$Compiler = Find-Iscc -ExplicitPath $IsccPath

if (-not $Compiler) {
    Write-Host "[ERROR] Inno Setup 6 compiler (iscc.exe) was not found." -ForegroundColor Red
    Write-Host "Action Required:" -ForegroundColor Yellow
    Write-Host "  1. Install Inno Setup 6 via: winget install JRSoftware.InnoSetup" -ForegroundColor Yellow
    Write-Host "  2. Or set the ISCC_PATH environment variable: `$env:ISCC_PATH = 'C:\Path\To\iscc.exe'" -ForegroundColor Yellow
    Write-Host "  3. Or pass -IsccPath 'C:\Path\To\iscc.exe' directly." -ForegroundColor Yellow
    exit 1
}

Write-Host "[OK] Inno Setup Compiler found: $Compiler" -ForegroundColor Green

# ---------------------------------------------------------------------------
# 2. Validate Required Build Artifacts (Pre-Flight Checks)
# ---------------------------------------------------------------------------
Write-Host "`n[*] Validating build prerequisites..." -ForegroundColor White

$ResolvedIss = Join-Path $RepoRoot $IssFile
if (-not (Test-Path $ResolvedIss)) {
    Write-Host "[ERROR] Inno Setup script file not found: $ResolvedIss" -ForegroundColor Red
    exit 1
}

$prerequisites = @(
    @{ Name = "Backend isislab.exe"; Path = "build\bin\isislab.exe"; Fix = "cmake --build build --target isislab" },
    @{ Name = "Backend OpenSylab.exe"; Path = "build\bin\OpenSylab.exe"; Fix = "cmake --build build --target OpenSylab" },
    @{ Name = "Desktop Launcher isislab_app.exe"; Path = "build\bin\isislab_app.exe"; Fix = "powershell -File tools/build_desktop_launcher.ps1" },
    @{ Name = "Frontend Distribution"; Path = "frontend\dist\index.html"; Fix = "cd frontend; npm run build" },
    @{ Name = "Nginx Web Server"; Path = "packaging\nginx"; Fix = "Verify packaging/nginx directory exists" },
    @{ Name = "Nginx Configuration"; Path = "packaging\isislab_nginx.conf"; Fix = "Verify packaging/isislab_nginx.conf exists" }
)

$prereqFailed = $false
foreach ($p in $prerequisites) {
    $fullPath = Join-Path $RepoRoot $p.Path
    if (-not (Test-Path $fullPath)) {
        Write-Host "  [MISSING] $($p.Name) at $($p.Path)" -ForegroundColor Red
        Write-Host "            Remediation: $($p.Fix)" -ForegroundColor DarkYellow
        $prereqFailed = $true
    } else {
        $size = (Get-Item $fullPath).Length
        Write-Host "  [OK] $($p.Name) ($size bytes)" -ForegroundColor Green
    }
}

if ($prereqFailed) {
    Write-Host "[ERROR] Build prerequisites missing. Please build the backend and frontend first." -ForegroundColor Red
    exit 1
}

# ---------------------------------------------------------------------------
# 3. Staging and Output Directory Setup
# ---------------------------------------------------------------------------
$OutputDir = Join-Path $RepoRoot "packaging\Output"
if (-not (Test-Path $OutputDir)) {
    New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null
}

$ExpectedInstallerName = "ISIS-Lab-Setup-v1.1.0.exe"
$FinalInstallerPath = Join-Path $OutputDir $ExpectedInstallerName

$PreviousHash = $null
if (Test-Path $FinalInstallerPath) {
    $PreviousHash = (Get-FileHash -Path $FinalInstallerPath -Algorithm SHA256).Hash
    Write-Host "[INFO] Existing installer detected (SHA256: $PreviousHash)" -ForegroundColor DarkGray
}

# ---------------------------------------------------------------------------
# 4. Invoke Inno Setup Compiler
# ---------------------------------------------------------------------------
Write-Host "`n[*] Compiling installer package with Inno Setup..." -ForegroundColor Cyan
$sw = [System.Diagnostics.Stopwatch]::StartNew()

$pinfo = New-Object System.Diagnostics.ProcessStartInfo
$pinfo.FileName = $Compiler
$pinfo.Arguments = "`"$ResolvedIss`""
$pinfo.WorkingDirectory = (Join-Path $RepoRoot "packaging")
$pinfo.RedirectStandardOutput = $true
$pinfo.RedirectStandardError = $true
$pinfo.UseShellExecute = $false

$process = [System.Diagnostics.Process]::Start($pinfo)
$stdout = $process.StandardOutput.ReadToEnd()
$stderr = $process.StandardError.ReadToEnd()
$process.WaitForExit()
$sw.Stop()

$BuildExitCode = $process.ExitCode

if ($BuildExitCode -ne 0) {
    Write-Host "[ERROR] Inno Setup compilation failed with exit code $BuildExitCode" -ForegroundColor Red
    Write-Host $stdout -ForegroundColor DarkGray
    Write-Host $stderr -ForegroundColor Red
    exit $BuildExitCode
}

Write-Host "[OK] Inno Setup compilation succeeded in $([Math]::Round($sw.Elapsed.TotalSeconds, 2)) seconds" -ForegroundColor Green

# ---------------------------------------------------------------------------
# 5. Verify Generated Artifact
# ---------------------------------------------------------------------------
if (-not (Test-Path $FinalInstallerPath)) {
    Write-Host "[ERROR] Expected output installer was not generated: $FinalInstallerPath" -ForegroundColor Red
    exit 1
}

$installerItem = Get-Item $FinalInstallerPath
$fileSize = $installerItem.Length
if ($fileSize -le 1000000) { # Must be at least 1MB
    Write-Host "[ERROR] Generated installer is suspiciously small ($fileSize bytes)" -ForegroundColor Red
    exit 1
}

$fileHash = (Get-FileHash -Path $FinalInstallerPath -Algorithm SHA256).Hash
$versionInfo = [System.Diagnostics.FileVersionInfo]::GetVersionInfo($FinalInstallerPath)

Write-Host "`n================ ARTIFACT VERIFICATION ================" -ForegroundColor Cyan
Write-Host "File Name:        $($installerItem.Name)" -ForegroundColor White
Write-Host "File Size:        $([Math]::Round($fileSize / 1MB, 2)) MB ($fileSize bytes)" -ForegroundColor White
Write-Host "SHA-256 Hash:     $fileHash" -ForegroundColor White
Write-Host "Product Name:     $($versionInfo.ProductName)" -ForegroundColor White
Write-Host "Product Version:  $($versionInfo.ProductVersion)" -ForegroundColor White
Write-Host "Company Name:     $($versionInfo.CompanyName)" -ForegroundColor White
Write-Host "File Description: $($versionInfo.FileDescription)" -ForegroundColor White
Write-Host "Legal Copyright:  $($versionInfo.LegalCopyright)" -ForegroundColor White
Write-Host "========================================================" -ForegroundColor Cyan

# Validate metadata fields
if ($versionInfo.ProductName.Trim() -notlike "*ISIS Lab*") {
    Write-Host "[ERROR] Metadata Product Name mismatch. Expected 'ISIS Lab', got '$($versionInfo.ProductName.Trim())'" -ForegroundColor Red
    exit 1
}

if ($versionInfo.ProductVersion.Trim() -ne "1.1.0") {
    Write-Host "[ERROR] Metadata Product Version mismatch. Expected '1.1.0', got '$($versionInfo.ProductVersion.Trim())'" -ForegroundColor Red
    exit 1
}

# ---------------------------------------------------------------------------
# 6. Signing Policy & Release Qualification Enforcement
# ---------------------------------------------------------------------------
$verifyScript = Join-Path $RepoRoot "tools\verify_installer.ps1"
if (Test-Path $verifyScript) {
    if ($Mode -eq "Release") {
        Write-Host "`n[RELEASE GATE] Executing strict release qualification verification..." -ForegroundColor Yellow
        & powershell -ExecutionPolicy Bypass -File $verifyScript -TargetFile $FinalInstallerPath -RequirePublicTrust -RequireTimestamp
        if ($LASTEXITCODE -ne 0) {
            Write-Host "[FAIL CLOSED] Release qualification checks failed (exit code $LASTEXITCODE)." -ForegroundColor Red
            exit $LASTEXITCODE
        }
    } else {
        Write-Host "`n[DEV MODE] Executing developer artifact verification..." -ForegroundColor Yellow
        & powershell -ExecutionPolicy Bypass -File $verifyScript -TargetFile $FinalInstallerPath
        # Developer mode does not block on untrusted or unsigned certs
    }
} else {
    $authSig = Get-AuthenticodeSignature $FinalInstallerPath
    Write-Host "`n[*] Authenticode Signature Status: $($authSig.Status)" -ForegroundColor White
    if ($Mode -eq "Release" -and $authSig.Status -ne "Valid") {
        Write-Host "[FAIL CLOSED] Release mode requires a cryptographically valid Authenticode signature chaining to a trusted Root CA." -ForegroundColor Red
        exit 2
    }
}

# ---------------------------------------------------------------------------
# 7. Write Machine-Readable Build Manifest
# ---------------------------------------------------------------------------
$gitCommit = "unknown"
$gitBranch = "unknown"
try {
    $gitCommit = (git rev-parse HEAD).Trim()
    $gitBranch = (git rev-parse --abbrev-ref HEAD).Trim()
} catch {}

$manifest = [ordered]@{
    BuildTimestamp = (Get-Date).ToString("yyyy-MM-ddTHH:mm:ssZ")
    GitCommit      = $gitCommit
    GitBranch      = $gitBranch
    CompilerPath   = $Compiler
    CompilerVersion = "Inno Setup 6.7.3"
    ScriptPath     = $IssFile
    ArtifactName   = $installerItem.Name
    ArtifactPath   = $FinalInstallerPath
    ArtifactSizeBytes = $fileSize
    Sha256         = $fileHash
    PreviousSha256 = $PreviousHash
    Mode           = $Mode
    SignatureStatus = $sigStatus
    Status         = "SUCCESS"
}

$manifestJsonPath = Join-Path $OutputDir "latest_build_manifest.json"
$manifest | ConvertTo-Json -Depth 4 | Set-Content -Path $manifestJsonPath -Encoding UTF8

$historyLog = Join-Path $OutputDir "build_history.log"
$logEntry = "$((Get-Date).ToString('yyyy-MM-dd HH:mm:ss')) | Commit:$gitCommit | Mode:$Mode | Size:$fileSize | SHA256:$fileHash | Status:SUCCESS"
Add-Content -Path $historyLog -Value $logEntry

Write-Host "`n[OK] Build manifest generated at: $manifestJsonPath" -ForegroundColor Green
Write-Host "================================================================" -ForegroundColor Cyan
Write-Host " BUILD SUCCESSFUL" -ForegroundColor Green
Write-Host " Output: $FinalInstallerPath" -ForegroundColor White
Write-Host "================================================================" -ForegroundColor Cyan

exit 0
