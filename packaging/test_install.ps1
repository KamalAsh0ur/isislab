$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$Installer = (Join-Path $PSScriptRoot "Output\ISIS-Lab-Setup-v1.1.0.exe")
$LogPath = (Join-Path $RepoRoot "test_sandbox\install.log")
$AppDir = (Join-Path $RepoRoot "test_sandbox\app")

if (-not (Test-Path (Join-Path $RepoRoot "test_sandbox"))) {
    New-Item -ItemType Directory -Path (Join-Path $RepoRoot "test_sandbox") -Force | Out-Null
}

$args = @(
    "/DIR=$AppDir",
    "/DATADIR=$(Join-Path $RepoRoot 'test_sandbox\lab_data')",
    "/LOG",
    "/VERYSILENT",
    "/SUPPRESSMSGBOXES",
    "/NORESTART"
)

Write-Host "Starting installer..."
$proc = Start-Process -FilePath $Installer -ArgumentList $args -PassThru -Wait
Write-Host "Process ExitCode:" $proc.ExitCode

if (Test-Path $LogPath) {
    Write-Host "--- LOG OUTPUT ---"
    Get-Content $LogPath
} else {
    Write-Host "Log file was NOT created."
}
