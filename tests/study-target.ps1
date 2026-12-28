# Render synthetic study screens with independently known target positions.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$scenes = (Get-Content -LiteralPath "$PSScriptRoot/fixtures/study-scenes.json" -Raw -Encoding UTF8 | ConvertFrom-Json).scenes
$pixels = [Collections.Generic.List[string]]::new()
$images = for ($i=0; $i -lt $scenes.Count; $i++) {
    $scene = $scenes[$i]
    $size = 19 + $i%5
    $font = [Drawing.Font]::new(@('Arial','Calibri','Segoe UI','Consolas')[$i%4], $size, [Drawing.GraphicsUnit]::Pixel)
    $bitmap = [Drawing.Bitmap]::new(1920,480)
    $canvas = [Drawing.Graphics]::FromImage($bitmap)
    $canvas.Clear([Drawing.Color]::White)
    $canvas.TextRenderingHint = [Drawing.Text.TextRenderingHint]::AntiAliasGridFit
    $rows = [Collections.Generic.List[string]]::new()
    foreach ($distractor in $scene.nearby_distractors) { $rows.Add($distractor) }
    $rows.Add('Review the worked example before proceeding.')
    $rows.Insert($i%3, $scene.target_text)
    for ($row=0; $row -lt $rows.Count; $row++) {
        if ($scene.category -eq 'diagram' -and $rows[$row].StartsWith('[')) {
            $canvas.DrawRectangle([Drawing.Pens]::Black, 60, 40 + 100*$row, 120, 44)
        } else {
            $canvas.DrawString($rows[$row],$font,[Drawing.Brushes]::Black,50,40+100*$row)
        }
    }
    $rect = [Drawing.Rectangle]::new(0,0,$bitmap.Width,$bitmap.Height)
    $bits = $bitmap.LockBits($rect,[Drawing.Imaging.ImageLockMode]::ReadOnly,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $data = [byte[]]::new($bits.Stride*$bits.Height)
    [Runtime.InteropServices.Marshal]::Copy($bits.Scan0,$data,0,$data.Length)
    $bitmap.UnlockBits($bits)
    $compressed = [IO.MemoryStream]::new()
    $zip = [IO.Compression.GZipStream]::new($compressed,[IO.Compression.CompressionMode]::Compress)
    $zip.Write($data,0,$data.Length)
    $zip.Dispose()
    $pixels.Add([Convert]::ToBase64String($compressed.ToArray()))
    $compressed.Dispose()
    $stream = [IO.MemoryStream]::new()
    $bitmap.Save($stream,[Drawing.Imaging.ImageFormat]::Png)
    [Convert]::ToBase64String($stream.ToArray())
    $stream.Dispose()
    $canvas.Dispose()
    $bitmap.Dispose()
    $font.Dispose()
}
$outputLines = $images | powershell.exe -NoProfile -NonInteractive -Command (Get-Content -Raw "$PSScriptRoot/../scripts/read_crop.ps1")

for ($i=0; $i -lt $scenes.Count; $i++){
    @{pixels=$pixels[$i]; reading=($outputLines[$i] | ConvertFrom-Json)} | ConvertTo-Json -Depth 6 -Compress
}
