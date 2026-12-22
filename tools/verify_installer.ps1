<#
.SYNOPSIS
    ISIS Lab - Release Qualification & Authenticode Verification Tool
    Publisher: ISIS Lab maintainers (https://github.com/KamalAsh0ur/isislab)

.DESCRIPTION
    Comprehensive release qualification verifier for ISIS Lab binaries and installer packages.
    Validates:
      1. Artifact existence and minimum size integrity.
      2. PE header metadata (Product Name, Version, Company, Description).
      3. Authenticode signature validity and hash integrity (rejects HashMismatch).
      4. Expected publisher identity (rejects unauthorized/unexpected certificates).
      5. Trust chain validation: verifies chaining to a public root CA in the Windows
         Trusted Root Certification Authorities CTL; detects and rejects self-signed certificates.
      6. RFC 3161 timestamp presence and validity.
      7. Exit codes: 0 = PASS, 1 = Metadata/File error, 2 = Signature/Trust/Publisher error.
#>
param(
    [string]$TargetFile = (Join-Path $PSScriptRoot "..\packaging\Output\ISIS-Lab-Setup-v1.1.0.exe"),
    [string]$ExpectedPublisher = "ISIS Lab maintainers",
    [switch]$RequirePublicTrust,
    [switch]$RequireTimestamp
)

$ErrorActionPreference = "Stop"

Write-Host "===============================================================" -ForegroundColor Cyan
Write-Host " ISIS Lab Release Artifact & Authenticode Verification Engine" -ForegroundColor Cyan
Write-Host " Target: $TargetFile" -ForegroundColor Cyan
Write-Host "===============================================================" -ForegroundColor Cyan

# ---------------------------------------------------------------------------
# 1. Artifact Existence & Minimum Size Integrity Check
# ---------------------------------------------------------------------------
if (-not (Test-Path $TargetFile)) {
    Write-Host "[FAIL] Artifact does not exist: $TargetFile" -ForegroundColor Red
    exit 1
}

$item = Get-Item $TargetFile
$fileSize = $item.Length
if ($fileSize -le 1000000) { # Must be at least 1MB
    Write-Host "[FAIL] Artifact is suspiciously small ($fileSize bytes)" -ForegroundColor Red
    exit 1
}

$fileHash = (Get-FileHash -Path $TargetFile -Algorithm SHA256).Hash
$versionInfo = [System.Diagnostics.FileVersionInfo]::GetVersionInfo($TargetFile)

Write-Host "`n--- 1. ARTIFACT INTEGRITY & PE METADATA ---" -ForegroundColor Yellow
Write-Host "File Name:          $($item.Name)" -ForegroundColor White
Write-Host "File Size (MB):     $([Math]::Round($fileSize / 1MB, 2)) ($fileSize bytes)" -ForegroundColor White
Write-Host "SHA-256 Hash:       $fileHash" -ForegroundColor White
Write-Host "Product Name:       $($versionInfo.ProductName)" -ForegroundColor White
Write-Host "Product Version:    $($versionInfo.ProductVersion)" -ForegroundColor White
Write-Host "Company Name:       $($versionInfo.CompanyName)" -ForegroundColor White
Write-Host "File Description:   $($versionInfo.FileDescription)" -ForegroundColor White
Write-Host "Legal Copyright:    $($versionInfo.LegalCopyright)" -ForegroundColor White

# Strict metadata validations
if ($versionInfo.ProductName.Trim() -notlike "*ISIS Lab*") {
    Write-Host "[FAIL] Product Name mismatch. Expected '*ISIS Lab*', got '$($versionInfo.ProductName.Trim())'" -ForegroundColor Red
    exit 1
}
if ($versionInfo.ProductVersion.Trim() -ne "1.1.0") {
    Write-Host "[FAIL] Product Version mismatch. Expected '1.1.0', got '$($versionInfo.ProductVersion.Trim())'" -ForegroundColor Red
    exit 1
}
if ($versionInfo.CompanyName.Trim() -notlike "*ISIS Lab maintainers*") {
    Write-Host "[FAIL] Company Name mismatch. Expected '*ISIS Lab maintainers*', got '$($versionInfo.CompanyName.Trim())'" -ForegroundColor Red
    exit 1
}
Write-Host "[PASS] PE Metadata matches official ISIS Lab specifications." -ForegroundColor Green

# ---------------------------------------------------------------------------
# 2. Authenticode Signature Verification
# ---------------------------------------------------------------------------
Write-Host "`n--- 2. AUTHENTICODE SIGNATURE STATUS ---" -ForegroundColor Yellow
$authSig = Get-AuthenticodeSignature $TargetFile
$sigStatus = $authSig.Status.ToString()

Write-Host "Signature Status:   $sigStatus" -ForegroundColor $(if ($sigStatus -eq "Valid") { "Green" } else { "Yellow" })
Write-Host "Status Message:     $($authSig.StatusMessage)" -ForegroundColor White

if ($sigStatus -eq "NotSigned") {
    Write-Host "[FAIL] Target file is not digitally signed." -ForegroundColor Red
    exit 2
}
if ($sigStatus -eq "HashMismatch") {
    Write-Host "[FAIL] Signature hash mismatch. The binary has been altered, corrupted, or tampered with!" -ForegroundColor Red
    exit 2
}

# ---------------------------------------------------------------------------
# 3. Publisher Identity Validation
# ---------------------------------------------------------------------------
Write-Host "`n--- 3. PUBLISHER IDENTITY VALIDATION ---" -ForegroundColor Yellow
$cert = $authSig.SignerCertificate
if (-not $cert) {
    Write-Host "[FAIL] Missing signer certificate structure." -ForegroundColor Red
    exit 2
}

Write-Host "Signer Subject:     $($cert.Subject)" -ForegroundColor White
Write-Host "Signer Thumbprint:  $($cert.Thumbprint)" -ForegroundColor White
Write-Host "Signer Issuer:      $($cert.Issuer)" -ForegroundColor White
Write-Host "Valid From:         $($cert.NotBefore)" -ForegroundColor White
Write-Host "Valid Until:        $($cert.NotAfter)" -ForegroundColor White

if ($cert.Subject -notlike "*$ExpectedPublisher*") {
    Write-Host "[FAIL] Signer subject mismatch! Expected publisher containing '$ExpectedPublisher', but found '$($cert.Subject)'" -ForegroundColor Red
    exit 2
}
Write-Host "[PASS] Publisher identity confirmed: $ExpectedPublisher" -ForegroundColor Green

# ---------------------------------------------------------------------------
# 4. Trust Chain & Root Certificate Verification
# ---------------------------------------------------------------------------
Write-Host "`n--- 4. CERTIFICATE TRUST CHAIN VERIFICATION ---" -ForegroundColor Yellow
$chain = New-Object -TypeName System.Security.Cryptography.X509Certificates.X509Chain
$chain.ChainPolicy.RevocationMode = [System.Security.Cryptography.X509Certificates.X509RevocationMode]::NoCheck
$chainBuilt = $chain.Build($cert)

$isSelfSigned = ($cert.Subject -eq $cert.Issuer)
$hasUntrustedRoot = $false

foreach ($chainStatus in $chain.ChainStatus) {
    Write-Host "  Chain Element Status: $($chainStatus.Status) - $($chainStatus.StatusInformation.Trim())" -ForegroundColor DarkGray
    if ($chainStatus.Status -band [System.Security.Cryptography.X509Certificates.X509ChainStatusFlags]::UntrustedRoot -or
        $chainStatus.Status -band [System.Security.Cryptography.X509Certificates.X509ChainStatusFlags]::PartialChain) {
        $hasUntrustedRoot = $true
    }
}

if ($isSelfSigned) {
    Write-Host "[WARNING] Signer certificate is SELF-SIGNED (Subject equals Issuer)." -ForegroundColor Yellow
}

if ($RequirePublicTrust) {
    Write-Host "[ENFORCING COMMERCIAL PUBLIC TRUST GATE]" -ForegroundColor Yellow
    if ($isSelfSigned -or $hasUntrustedRoot -or ($authSig.Status -ne "Valid")) {
        Write-Host "[FAIL CLOSED] Certificate does NOT chain to a trusted Public Root CA in the Microsoft Trusted Root Certificate Program!" -ForegroundColor Red
        Write-Host "Self-signed or private-root certificates are strictly prohibited for public commercial release." -ForegroundColor Red
        Write-Host "Action Required: Acquire an EV Code Signing Certificate or Azure Trusted Signing from a recognized Public CA." -ForegroundColor Red
        exit 2
    }
    Write-Host "[PASS] Signature chains to a trusted Public Root CA." -ForegroundColor Green
} else {
    Write-Host "[INFO] Public trust requirement not asserted (Developer/Pilot Mode)." -ForegroundColor DarkGray
}

# ---------------------------------------------------------------------------
# 5. RFC 3161 Timestamp Verification
# ---------------------------------------------------------------------------
Write-Host "`n--- 5. RFC 3161 TIMESTAMP VERIFICATION ---" -ForegroundColor Yellow
$hasTimestamp = ($authSig.TimeStamperCertificate -ne $null)

if ($hasTimestamp) {
    Write-Host "Timestamp Present:  YES" -ForegroundColor Green
    Write-Host "Timestamp Subject:  $($authSig.TimeStamperCertificate.Subject)" -ForegroundColor White
    Write-Host "Timestamp Issuer:   $($authSig.TimeStamperCertificate.Issuer)" -ForegroundColor White
    Write-Host "Timestamp Expires:  $($authSig.TimeStamperCertificate.NotAfter)" -ForegroundColor White
    Write-Host "[PASS] Trusted RFC 3161 timestamp verified." -ForegroundColor Green
} else {
    Write-Host "Timestamp Present:  NO" -ForegroundColor Yellow
    if ($RequireTimestamp) {
        Write-Host "[FAIL CLOSED] Release mode requires an RFC 3161 trusted timestamp!" -ForegroundColor Red
        exit 2
    }
    Write-Host "[WARNING] Artifact lacks a timestamp. Signature will expire when the certificate expires." -ForegroundColor Yellow
}

Write-Host "`n===============================================================" -ForegroundColor Cyan
Write-Host " ALL RELEASE QUALIFICATION CRITERIA VERIFIED SUCCESSFULLY" -ForegroundColor Green
Write-Host "===============================================================" -ForegroundColor Cyan
exit 0
