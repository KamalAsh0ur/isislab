# =====================================================================
# ISIS Lab - Code Signing & Authenticode Certification Tool
# Developer & Publisher: Kamal Ashour from ISIS Lab maintainers ([removed])
# =====================================================================
param(
    [string]$TargetFile = "D:\isislab\packaging\Output\ISIS-Lab-Setup-v1.1.0.exe"
)

$ErrorActionPreference = "Stop"
Write-Host "===============================================================" -ForegroundColor Cyan
Write-Host " ISIS Lab Authenticode Code Signing Engine" -ForegroundColor Cyan
Write-Host " Publisher: Kamal Ashour from ISIS Lab maintainers" -ForegroundColor Cyan
Write-Host "===============================================================" -ForegroundColor Cyan

$PublisherName = "Kamal Ashour from ISIS Lab maintainers"
$CertSubject = "CN=$PublisherName, O=ISIS Lab maintainers, C=EG"

# 1. Look for existing valid certificate
$allCerts = Get-ChildItem -Path Cert:\CurrentUser\My
$cert = $null
foreach ($c in $allCerts) {
    if ($c.Subject -like "*$PublisherName*") {
        $cert = $c
        break
    }
}

if (-not $cert) {
    Write-Host "[+] Creating Code Signing Certificate for: $PublisherName..." -ForegroundColor Yellow
    $cert = New-SelfSignedCertificate `
        -Type CodeSigningCert `
        -Subject $CertSubject `
        -CertStoreLocation "Cert:\CurrentUser\My" `
        -KeyAlgorithm RSA `
        -KeyLength 2048 `
        -NotAfter (Get-Date).AddYears(10)
    Write-Host "[OK] Created certificate with Thumbprint: $($cert.Thumbprint)" -ForegroundColor Green
} else {
    Write-Host "[OK] Found existing certificate with Thumbprint: $($cert.Thumbprint)" -ForegroundColor Green
}

# 2. Register into CurrentUser TrustedPublisher store (non-interactive)
try {
    $pubStore = New-Object System.Security.Cryptography.X509Certificates.X509Store("TrustedPublisher", "CurrentUser")
    $pubStore.Open("ReadWrite")
    $found = $false
    foreach ($pc in $pubStore.Certificates) {
        if ($pc.Thumbprint -eq $cert.Thumbprint) {
            $found = $true
            break
        }
    }
    if (-not $found) {
        $pubStore.Add($cert)
        Write-Host "[OK] Added to CurrentUser\TrustedPublisher" -ForegroundColor Green
    }
    $pubStore.Close()
} catch {
    Write-Host "[-] Note: TrustedPublisher store: $_" -ForegroundColor DarkGray
}

# 3. Export public certificate (.cer)
$packagingDir = "D:\isislab\packaging"
if (Test-Path $packagingDir) {
    $cerPath = Join-Path $packagingDir "ISISLab.cer"
    Export-Certificate -Cert $cert -FilePath $cerPath -Force | Out-Null
    Write-Host "[OK] Exported public certificate to: $cerPath" -ForegroundColor Green
}

# 4. Sign target file(s) offline directly with SHA256 (instant, zero network latency)
$filesToSign = @($TargetFile)
if (-not (Test-Path $TargetFile)) {
    $filesToSign = @("D:\isislab\build\bin\isislab.exe", "D:\isislab\build\bin\OpenSylab.exe")
}

foreach ($f in $filesToSign) {
    if (Test-Path $f) {
        Write-Host "[+] Signing: $f ..." -ForegroundColor Yellow
        $sigResult = Set-AuthenticodeSignature -FilePath $f -Certificate $cert -HashAlgorithm SHA256

        Write-Host "===============================================================" -ForegroundColor Cyan
        Write-Host " File:           $f" -ForegroundColor White
        Write-Host " Status:         $($sigResult.Status)" -ForegroundColor Green
        Write-Host " Status Message: $($sigResult.StatusMessage)" -ForegroundColor White
        Write-Host " Signer Subject: $($sigResult.SignerCertificate.Subject)" -ForegroundColor Cyan
        Write-Host "===============================================================" -ForegroundColor Cyan
    } else {
        Write-Host "[-] File not found to sign: $f" -ForegroundColor Red
    }
}
