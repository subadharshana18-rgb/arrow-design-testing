# Confirms the uploaded AAB file contains AD_ID (run after bundleRelease).
param(
    [string]$BundlePath = (Join-Path $PSScriptRoot '..\android\app\build\outputs\bundle\release\app-release.aab')
)

$ErrorActionPreference = 'Stop'
$bundle = $BundlePath | Resolve-Path -ErrorAction Stop
$bundletool = (Join-Path $PSScriptRoot '..') | Join-Path -ChildPath '.tools\bundletool-all.jar' | Resolve-Path -ErrorAction SilentlyContinue
if (-not $bundletool) {
    $bundletool = (Join-Path $PSScriptRoot '..\.tools\bundletool-all.jar')
}

if (-not (Test-Path $bundletool)) {
    New-Item -ItemType Directory -Force -Path (Split-Path $bundletool) | Out-Null
    Write-Host "Downloading bundletool..."
    Invoke-WebRequest -Uri 'https://github.com/google/bundletool/releases/download/1.17.2/bundletool-all-1.17.2.jar' -OutFile $bundletool -UseBasicParsing
}

$manifestText = [string](java -jar $bundletool dump manifest --bundle="$bundle" 2>&1)
if ($LASTEXITCODE -ne 0) {
    Write-Error $manifestText
}

$versionCode = if ($manifestText -match 'android:versionCode="(\d+)"') { $Matches[1] } else { '?' }
$versionName = if ($manifestText -match 'android:versionName="([^"]+)"') { $Matches[1] } else { '?' }

Write-Host "File:        $bundle"
Write-Host "versionCode: $versionCode"
Write-Host "versionName: $versionName"

$hasAdId = $manifestText -match 'com\.google\.android\.gms\.permission\.AD_ID'
if ($hasAdId) {
    Write-Host 'OK — AD_ID is inside this AAB. Upload THIS file only.' -ForegroundColor Green
    Write-Host ''
    Write-Host 'Play Console: in your release draft, REMOVE every other App bundle so only this versionCode remains.'
    exit 0
}

Write-Host 'MISSING AD_ID in this AAB — fix manifest and rebuild before upload.' -ForegroundColor Red
exit 1
