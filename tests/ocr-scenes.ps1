# Generated study cards only. No capture of the user's display.
$ErrorActionPreference="Stop"
Add-Type -AssemblyName System.Drawing
$cases = 0..19 | ForEach-Object {
  $i = $_
  $bitmap = [Drawing.Bitmap]::new(800,170)
  $g = [Drawing.Graphics]::FromImage($bitmap)
  $g.Clear([Drawing.Color]::White)
  $g.TextRenderingHint=[Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  $font = [Drawing.Font]::new(@("Arial","Calibri","Consolas","Segoe UI")[$i%4],18+($i%5)*3)
  $g.DrawString("Find current through $(32+$i) ohms",$font,[Drawing.Brushes]::Black,20,40)
  $stream=[IO.MemoryStream]::new()
  $bitmap.Save($stream,[Drawing.Imaging.ImageFormat]::Png)
  [Convert]::ToBase64String($stream.ToArray())
  $font.Dispose()
  $bitmap.Dispose()
  $g.Dispose()
  $stream.Dispose()
}
$results = $cases | powershell.exe -NoProfile -NonInteractive -Command (Get-Content -Raw "$PSScriptRoot/../scripts/read_crop.ps1")
$ok=0
for ($i=0; $i -lt 20; $i++) {
  $line=($results[$i] | ConvertFrom-Json).text
  if ($line -eq "Find current through $(32+$i) ohms"){$ok++}else{Write-Output "Mismatch $i $line"}
}
Write-Output "Local OCR exact matches $ok/20"
if ($ok -lt 18){exit 1}
