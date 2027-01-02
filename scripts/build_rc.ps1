param(
  [string]$Python = (Join-Path $env:LOCALAPPDATA 'Jarvis\runtime\0.1.0-rc2\Scripts\python.exe'),
  [string]$OutputDir = (Join-Path $env:LOCALAPPDATA 'Jarvis\rc\jarvis-rc-0.1.0-rc2')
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

# Create a new folder and never delete or merge an earlier build.
$OutputDir = [IO.Path]::GetFullPath($OutputDir)
if (Test-Path -LiteralPath $OutputDir) { throw "Choose an unused output folder." }
if ($OutputDir.StartsWith($repoRoot + '\',[StringComparison]::OrdinalIgnoreCase)) {throw 'Build outside the checkout.'}
New-Item -ItemType Directory -Path $OutputDir | Out-Null
foreach ($dir in 'desktop','backend','scripts') {
  New-Item -ItemType Directory -Path (Join-Path $OutputDir $dir) | Out-Null
}
foreach ($file in 'package.json','requirements.lock','README.md','THIRD-PARTY-NOTICES.md') {
  Copy-Item -LiteralPath (Join-Path $repoRoot $file) -Destination $OutputDir
}
foreach ($dir in 'desktop','backend') {
  $suffix = if ($dir -eq 'backend') {'*.py'} else {'*.cjs'}
  Get-ChildItem -LiteralPath (Join-Path $repoRoot $dir) -File -Filter $suffix |
    Copy-Item -Destination (Join-Path $OutputDir $dir)
}
Copy-Item -LiteralPath (Join-Path $repoRoot 'desktop\boot.html') -Destination (Join-Path $OutputDir 'desktop')
foreach ($item in 'verify_rc.ps1','prepare_speech.py','prepare_voice.py','read_crop.ps1','demo-check.cjs') {
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot $item) -Destination (Join-Path $OutputDir 'scripts')
}
New-Item -ItemType Directory -Path (Join-Path $OutputDir 'docs\assets') | Out-Null
Copy-Item -LiteralPath (Join-Path $repoRoot 'docs\assets\hero.svg') -Destination (Join-Path $OutputDir 'docs\assets')
foreach ($doc in 'PHASE-20.md','ANTIGRAVITY-FINAL-HANDOFF.md','VOICE-UPGRADE.md') {
  Copy-Item -LiteralPath (Join-Path $repoRoot ('docs\' + $doc)) -Destination (Join-Path $OutputDir 'docs')
}
foreach ($item in 'Start JARVIS.cmd','Setup runtime.cmd','Show demo.cmd') {
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot $item) -Destination $OutputDir
}
Copy-Item -LiteralPath (Join-Path $repoRoot 'dist') -Destination (Join-Path $OutputDir 'dist') -Recurse
Copy-Item -LiteralPath (Join-Path $repoRoot 'node_modules\electron\dist') -Destination (Join-Path $OutputDir 'runtime') -Recurse
& $Python (Join-Path $PSScriptRoot 'create_demo_workspace.py') (Join-Path $OutputDir 'demo')
if ($LASTEXITCODE) {throw 'Install scripts/demo-requirements.lock in the build runtime.'}
$files = Get-ChildItem -LiteralPath $OutputDir -Recurse -File
if ($files | Where-Object { $_.Name -match '(?i)^\.env|groq-key|\.sqlite|\.pyc$|\.log$|\.mp4$|\.pem$|\.onnx$' }) {throw 'Unexpected private or generated file.'}
$commit = (git -C $repoRoot rev-parse HEAD)
$manifest = @{
  product = 'JARVIS Desktop AI'
  version = '0.1.0-rc2'
  commit = $commit
  electron = ([string](Get-Content -LiteralPath (Join-Path $OutputDir "runtime\version") -First 1)).Trim()
  architecture = $env:PROCESSOR_ARCHITECTURE
  builtAt = (Get-Date).ToUniversalTime().ToString('o')
  signed = $false
  signingNote = 'Local unsigned release candidate - do not publish before owner review and code signing.'
  freeDiskGbAtBuild = $freeGb
  fileCount = $files.Count + 1
  layout = @{
    immutableAppDir = '.'
    perUserDataDir = '%APPDATA%\jarvis-bench'
    pythonDir = '%LOCALAPPDATA%\Jarvis\runtime\0.1.0-rc2'
    modelsDir = '%LOCALAPPDATA%\Jarvis\phase01 and phase03'
    cacheDir = '%LOCALAPPDATA%\Jarvis\cache'
  }
}
$manifest | ConvertTo-Json -Depth 5 | Set-Content -Path (Join-Path $OutputDir 'rc-manifest.json') -Encoding UTF8
$files = Get-ChildItem -LiteralPath $OutputDir -Recurse -File | Sort-Object FullName
$sums = foreach ($file in $files) {
  $hash = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLower()
  $relative = $file.FullName.Substring($OutputDir.Length).TrimStart('\').Replace('\','/')
  "$hash  $relative"
}
Set-Content -LiteralPath (Join-Path $OutputDir 'SHA256SUMS.txt') -Value $sums -Encoding UTF8
Write-Output "RC_BUILT=$OutputDir FILES=$($files.Count) FREE_GB=$freeGb SIGNED=false"
