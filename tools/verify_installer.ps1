$installer = "D:\isislab\packaging\Output\ISIS-Lab-Setup-v1.1.0.exe"
$versionInfo = [System.Diagnostics.FileVersionInfo]::GetVersionInfo($installer)
$authSig = Get-AuthenticodeSignature $installer

Write-Host "================ METADATA & VERSION INFO ================" -ForegroundColor Cyan
Write-Host "File Name:          " $installer
Write-Host "File Size (MB):     " ([Math]::Round((Get-Item $installer).Length / 1MB, 2))
Write-Host "File Description:   " $versionInfo.FileDescription
Write-Host "Company Name:       " $versionInfo.CompanyName
Write-Host "Product Name:       " $versionInfo.ProductName
Write-Host "Product Version:    " $versionInfo.ProductVersion
Write-Host "Legal Copyright:    " $versionInfo.LegalCopyright

Write-Host "`n================ AUTHENTICODE SIGNATURE ================" -ForegroundColor Cyan
Write-Host "Signature Status:   " $authSig.Status
Write-Host "Signer Subject:     " $authSig.SignerCertificate.Subject
Write-Host "Signer Thumbprint:  " $authSig.SignerCertificate.Thumbprint
Write-Host "Signer Issuer:      " $authSig.SignerCertificate.Issuer
Write-Host "Valid From:         " $authSig.SignerCertificate.NotBefore
Write-Host "Valid Until:        " $authSig.SignerCertificate.NotAfter
Write-Host "=========================================================" -ForegroundColor Cyan
