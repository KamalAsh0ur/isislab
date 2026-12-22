$ErrorActionPreference = "Stop"

# MinGW location: $env:MINGW_BIN, else a mingw64 folder beside the repo, else PATH.
$MinGW = if ($env:MINGW_BIN) { $env:MINGW_BIN } elseif (Test-Path (Join-Path $PSScriptRoot "..\mingw64\mingw64\bin")) { (Join-Path $PSScriptRoot "..\mingw64\mingw64\bin") } else { (Split-Path (Get-Command g++.exe -ErrorAction Stop).Source) }
$env:PATH = "$MinGW;$env:PATH"

$Windres = Join-Path $MinGW "windres.exe"
$Gpp = Join-Path $MinGW "g++.exe"

Write-Host "Compiling Windows Resource with icon..." -ForegroundColor Cyan
& $Windres -i "src/desktop/launcher.rc" -o "src/desktop/launcher.res" -I "." -O coff

Write-Host "Compiling Native Desktop Launcher (isislab_app.exe)..." -ForegroundColor Cyan
& $Gpp -O2 -mwindows -std=c++17 "src/desktop/launcher.cpp" "src/desktop/launcher.res" `
    -o "build/bin/isislab_app.exe" `
    -lshlwapi -lshell32

if (Test-Path "build/bin/isislab_app.exe") {
    $size = (Get-Item "build/bin/isislab_app.exe").Length
    Write-Host "[OK] Successfully built build/bin/isislab_app.exe ($size bytes)" -ForegroundColor Green
} else {
    Write-Host "[ERROR] Compilation failed." -ForegroundColor Red
    exit 1
}
