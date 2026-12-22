<#
.SYNOPSIS
    ISIS Lab - Code Signing & Authenticode Certification Tool
    Publisher: ISIS Lab maintainers (https://github.com/KamalAsh0ur/isislab)

.DESCRIPTION
    Signs ISIS Lab executables and installer packages using Authenticode and RFC 3161 timestamps.
    Modes:
      - Developer: Uses a local developer self-signed certificate with RFC 3161 timestamping for pilot/local testing.
      - Release: Enforces commercial release signing requirements. Rejects self-signed certificates and requires
                 a certificate chaining to a publicly trusted root CA (or Azure Trusted Signing).
#>
param(
    [string]$TargetFile = (Join-Path $PSScriptRoot "..\packaging\Output\ISIS-Lab-Setup-v1.1.0.exe"),
    [ValidateSet("Developer", "Release")][string]$Mode = "Developer",
    [string]$CertificateThumbprint = $env:SIGNING_CERT_THUMBPRINT,
    [string]$CertPath = $env:SIGNING_CERT_PATH,
    [string]$TimestampServer = "http://timestamp.digicert.com"
)

$ErrorActionPreference = "Stop"

Write-Host "===============================================================" -ForegroundColor Cyan
Write-Host " ISIS Lab Authenticode Code Signing Pipeline" -ForegroundColor Cyan
Write-Host " Mode: $Mode" -ForegroundColor Cyan
Write-Host " Target: $TargetFile" -ForegroundColor Cyan
Write-Host "===============================================================" -ForegroundColor Cyan

$ExpectedPublisher = "ISIS Lab maintainers"
$CertSubject = "CN=$ExpectedPublisher, O=ISIS Lab maintainers, C=EG"

$cert = $null

# ---------------------------------------------------------------------------
# 1. Resolve Signing Certificate
# ---------------------------------------------------------------------------
if ($CertificateThumbprint) {
    Write-Host "[*] Locating certificate by Thumbprint: $CertificateThumbprint..." -ForegroundColor Yellow
    $cert = Get-Item "Cert:\CurrentUser\My\$CertificateThumbprint" -ErrorAction SilentlyContinue
    if (-not $cert) {
        $cert = Get-Item "Cert:\LocalMachine\My\$CertificateThumbprint" -ErrorAction SilentlyContinue
    }
    if (-not $cert) {
        Write-Host "[ERROR] Certificate with thumbprint '$CertificateThumbprint' not found in CurrentUser or LocalMachine stores." -ForegroundColor Red
        exit 1
    }
} elseif ($CertPath) {
    if (-not (Test-Path $CertPath)) {
        Write-Host "[ERROR] Certificate file not found at: $CertPath" -ForegroundColor Red
        exit 1
    }
    Write-Host "[*] Loading certificate from file: $CertPath..." -ForegroundColor Yellow
    # If password is set in env
    $certPassword = $env:SIGNING_CERT_PASSWORD
    if ($certPassword) {
        $securePass = ConvertTo-SecureString $certPassword -AsPlainText -Force
        $cert = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2($CertPath, $securePass)
    } else {
        $cert = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2($CertPath)
    }
} else {
    # Check CurrentUser\My for ISIS Lab certificate
    $allCerts = Get-ChildItem -Path Cert:\CurrentUser\My -ErrorAction SilentlyContinue
    foreach ($c in $allCerts) {
        if ($c.Subject -like "*$ExpectedPublisher*") {
            $cert = $c
            break
        }
    }
}

# ---------------------------------------------------------------------------
# 2. Enforce Release Mode Rules
# ---------------------------------------------------------------------------
if ($Mode -eq "Release") {
    if (-not $cert) {
        Write-Host "[FAIL CLOSED] Release mode requires an approved Public CA Authenticode certificate." -ForegroundColor Red
        Write-Host "No commercial certificate was found or specified via -CertificateThumbprint or -CertPath." -ForegroundColor Red
        exit 2
    }

    # Verify that the certificate is NOT self-signed
    if ($cert.Subject -eq $cert.Issuer) {
        Write-Host "[FAIL CLOSED] Release mode rejected self-signed certificate: $($cert.Subject)" -ForegroundColor Red
        Write-Host "Commercial release strictly requires an EV Code Signing certificate or Azure Trusted Signing chaining to a public root CA." -ForegroundColor Red
        exit 2
    }

    # Verify certificate chains to a public root
    $chain = New-Object System.Security.Cryptography.X509Certificates.X509Chain
    $chain.ChainPolicy.RevocationMode = [System.Security.Cryptography.X509Certificates.X509RevocationMode]::Online
    $validChain = $chain.Build($cert)
    if (-not $validChain) {
        Write-Host "[FAIL CLOSED] Certificate chain validation failed for Release mode:" -ForegroundColor Red
        foreach ($st in $chain.ChainStatus) {
            Write-Host "  - $($st.Status): $($st.StatusInformation.Trim())" -ForegroundColor Red
        }
        exit 2
    }
    Write-Host "[OK] Public CA certificate validated for Release mode: $($cert.Subject)" -ForegroundColor Green
} else {
    # Developer Mode: ensure a certificate exists
    if (-not $cert) {
        Write-Host "[+] Creating Developer Code Signing Certificate for: $ExpectedPublisher..." -ForegroundColor Yellow
        $cert = New-SelfSignedCertificate `
            -Type CodeSigningCert `
            -Subject $CertSubject `
            -CertStoreLocation "Cert:\CurrentUser\My" `
            -KeyAlgorithm RSA `
            -KeyLength 2048 `
            -NotAfter (Get-Date).AddYears(10)
        Write-Host "[OK] Created developer certificate with Thumbprint: $($cert.Thumbprint)" -ForegroundColor Green
    } else {
        Write-Host "[OK] Using existing developer certificate: $($cert.Thumbprint)" -ForegroundColor Green
    }
    Write-Host "[DEV NOTICE] Signing with Developer certificate. Signatures will be rejected by Release mode verification." -ForegroundColor Yellow
}

# ---------------------------------------------------------------------------
# 3. Export Public Certificate for Documentation / Pilot
# ---------------------------------------------------------------------------
$packagingDir = (Join-Path $PSScriptRoot "..\packaging")
if (Test-Path $packagingDir) {
    $cerPath = Join-Path $packagingDir "ISISLab_Publisher.cer"
    Export-Certificate -Cert $cert -FilePath $cerPath -Force | Out-Null
    Write-Host "[OK] Exported public certificate reference: $cerPath" -ForegroundColor Green
}

# ---------------------------------------------------------------------------
# 4. Sign Target Files with SHA256 & RFC 3161 Timestamping
# ---------------------------------------------------------------------------
$filesToSign = @($TargetFile)
if (-not (Test-Path $TargetFile)) {
    $filesToSign = @((Join-Path $PSScriptRoot "..\build\bin\isislab.exe"), (Join-Path $PSScriptRoot "..\build\bin\OpenSylab.exe"))
}

$timestampServers = @($TimestampServer, "http://timestamp.sectigo.com", "http://timestamp.apple.com/ts01")

foreach ($f in $filesToSign) {
    if (-not (Test-Path $f)) {
        Write-Host "[-] Target file not found: $f" -ForegroundColor Red
        continue
    }

    Write-Host "[+] Signing: $f ..." -ForegroundColor Yellow
    $signed = $false

    # Try signing with RFC 3161 timestamp
    foreach ($tsUrl in $timestampServers) {
        try {
            Write-Host "    Attempting timestamp with $tsUrl..." -ForegroundColor DarkGray
            $sigResult = Set-AuthenticodeSignature -FilePath $f -Certificate $cert -HashAlgorithm SHA256 -TimestampServer $tsUrl -ErrorAction Stop
            if ($sigResult.Status -eq "Valid" -or ($Mode -eq "Developer" -and $sigResult.Status -eq "UnknownError")) {
                $signed = $true
                Write-Host "[OK] Successfully signed and timestamped ($tsUrl)" -ForegroundColor Green
                break
            }
        } catch {
            Write-Host "    Timestamp attempt failed with $($tsUrl): $_" -ForegroundColor DarkGray
        }
    }

    # Fallback without timestamp if network/timestamp server failed in Developer mode
    if (-not $signed) {
        if ($Mode -eq "Release") {
            Write-Host "[FAIL CLOSED] RFC 3161 timestamping is mandatory for Release mode." -ForegroundColor Red
            exit 2
        }
        Write-Host "[WARNING] Timestamping failed; falling back to untimestamped signature for Developer mode..." -ForegroundColor Yellow
        $sigResult = Set-AuthenticodeSignature -FilePath $f -Certificate $cert -HashAlgorithm SHA256
    }

    Write-Host "===============================================================" -ForegroundColor Cyan
    Write-Host " File:           $f" -ForegroundColor White
    Write-Host " Status:         $($sigResult.Status)" -ForegroundColor $(if ($sigResult.Status -eq "Valid") { "Green" } else { "Yellow" })
    Write-Host " Status Message: $($sigResult.StatusMessage)" -ForegroundColor White
    Write-Host " Signer Subject: $($sigResult.SignerCertificate.Subject)" -ForegroundColor Cyan
    Write-Host " Timestamped:    $(if ($sigResult.TimeStamperCertificate) { 'YES (' + $sigResult.TimeStamperCertificate.Subject + ')' } else { 'NO' })" -ForegroundColor White
    Write-Host "===============================================================" -ForegroundColor Cyan
}

exit 0
