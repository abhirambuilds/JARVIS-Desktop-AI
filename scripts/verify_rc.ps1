param([string]$Folder = (Split-Path -Parent $PSScriptRoot))
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath $Folder).Path
$expected = Get-Content -LiteralPath (Join-Path $root 'SHA256SUMS.txt')
$manifest = Get-Content -Raw -LiteralPath (Join-Path $root 'rc-manifest.json') | ConvertFrom-Json
if ($expected.Count -ne $manifest.fileCount) {throw 'Incomplete checksum list.'}
foreach ($entry in $expected) {
  if ($entry -notmatch '^([a-f0-9]{64})  (.+)$') {throw 'Invalid checksum entry.'}
  $hash = $Matches[1]
  $file = [IO.Path]::GetFullPath((Join-Path $root $Matches[2]))
  if (!$file.StartsWith($root + '\',[StringComparison]::OrdinalIgnoreCase)) {throw 'Invalid file location.'}
  if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $hash) {throw "Changed file $file"}
}
Write-Output "Verified $($expected.Count) files for $($manifest.version)"
