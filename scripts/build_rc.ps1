param(
  [string]$OutputDir = (Join-Path $env:LOCALAPPDATA 'Jarvis\rc\jarvis-rc-0.1.0')
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot

# 20.03: Disk check (>= 2 GB free)
$drive = (Split-Path -Qualifier $OutputDir).TrimEnd(':')
$freeGb = [math]::Round((Get-PSDrive -Name $drive).Free / 1GB, 2)
if ($freeGb -lt 2) { throw "Insufficient free disk space on ${drive}: (${freeGb} GB free; need >= 2 GB)." }

# Ensure fresh production build exists
if (-not (Test-Path (Join-Path $repoRoot 'dist\index.html'))) {
  throw 'dist/index.html missing. Run npm.cmd run build first.'
}

# Stage immutable RC bundle outside Git (never copy secrets, DBs, media, or dev venv)
if (Test-Path $OutputDir) { Remove-Item -Recurse -Force $OutputDir }
New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null

$items = @('dist', 'desktop', 'backend', 'package.json', 'THIRD-PARTY-NOTICES.md', 'README.md')
foreach ($item in $items) {
  $src = Join-Path $repoRoot $item
  if (Test-Path $src) {
    Copy-Item -Recurse -Force $src (Join-Path $OutputDir $item)
  }
}
$localMedia = Join-Path $repoRoot 'public\local-media'
if (Test-Path $localMedia) {
  New-Item -ItemType Directory -Force -Path (Join-Path $OutputDir 'local-media') | Out-Null
  Copy-Item -Recurse -Force (Join-Path $localMedia '*') (Join-Path $OutputDir 'local-media')
}
$ocrScript = Join-Path $repoRoot 'scripts\read_crop.ps1'
if (Test-Path $ocrScript) {
  New-Item -ItemType Directory -Force -Path (Join-Path $OutputDir 'scripts') | Out-Null
  Copy-Item -Force $ocrScript (Join-Path $OutputDir 'scripts\read_crop.ps1')
}

# Strip __pycache__, secrets, or temp artifacts defensively
Get-ChildItem -Path $OutputDir -Recurse -Force | Where-Object {
  $_.Name -eq '__pycache__' -or $_.Name -match '^\.env|groq-key|\.sqlite|\.dat$|\.pyc$'
} | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue

# Generate SHA256SUMS.txt + honest unsigned RC manifest
$files = Get-ChildItem -Path $OutputDir -Recurse -File | Sort-Object FullName
$sums = foreach ($f in $files) {
  $hash = (Get-FileHash -Path $f.FullName -Algorithm SHA256).Hash.ToLower()
  $rel = $f.FullName.Substring($OutputDir.Length).TrimStart('\', '/').Replace('\', '/')
  "$hash  $rel"
}
$sumsPath = Join-Path $OutputDir 'SHA256SUMS.txt'
Set-Content -Path $sumsPath -Value $sums -Encoding UTF8

$commit = (git -C $repoRoot rev-parse HEAD)
$manifest = @{
  product = 'JARVIS Desktop AI'
  version = '0.1.0-rc1'
  commit = $commit
  builtAt = (Get-Date).ToUniversalTime().ToString('o')
  signed = $false
  signingNote = 'Local unsigned release candidate — do not publish before owner review & code signing.'
  freeDiskGbAtBuild = $freeGb
  fileCount = $files.Count
  layout = @{
    immutableAppDir = $OutputDir
    perUserDataDir = '%APPDATA%\JARVIS'
    modelsDir = '%LOCALAPPDATA%\Jarvis\phase01'
    cacheDir = '%LOCALAPPDATA%\Jarvis\cache'
  }
}
$manifest | ConvertTo-Json -Depth 5 | Set-Content -Path (Join-Path $OutputDir 'rc-manifest.json') -Encoding UTF8
Write-Output "RC_BUILT=$OutputDir FILES=$($files.Count) FREE_GB=$freeGb SIGNED=false"
