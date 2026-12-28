# A single PNG crop arrives via stdin. No files, clipboard, network or screen access.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder,Windows.Foundation,ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream,Windows.Foundation,ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.DataWriter,Windows.Foundation,ContentType=WindowsRuntime]
$method = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Length -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation' + [char]96 + '1'
} | Select-Object -First 1
function Wait-WindowsOperation($operation, [Type]$type) {
    $task = $method.MakeGenericMethod($type).Invoke($null,@($operation))
    $task.GetAwaiter().GetResult()
}
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if (!$engine) { throw 'Install a Windows OCR language' }
while ($line = [Console]::ReadLine()) {
    $stream = [Windows.Storage.Streams.InMemoryRandomAccessStream]::new()
    $writer = [Windows.Storage.Streams.DataWriter]::new($stream)
    $writer.WriteBytes([Convert]::FromBase64String($line))
    $null = Wait-WindowsOperation $writer.StoreAsync() ([uint32])
    $null = $writer.DetachStream()
    $writer.Dispose()
    $stream.Seek(0)
    $decoder = Wait-WindowsOperation ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Wait-WindowsOperation $decoder.GetSoftwareBitmapAsync() ([Windows.Graphics.Imaging.SoftwareBitmap])
    $result = Wait-WindowsOperation $engine.RecognizeAsync($bitmap) ([Windows.Media.Ocr.OcrResult])
    $lines = @(foreach ($row in $result.Lines) {
        $left = [double]::PositiveInfinity
        $top = [double]::PositiveInfinity
        $right = $bottom = 0
        foreach ($word in $row.Words) {
            $bounds = $word.BoundingRect
            $left = [Math]::Min($left, $bounds.X)
            $top = [Math]::Min($top, $bounds.Y)
            $right = [Math]::Max([double]$right, $bounds.X + $bounds.Width)
            $bottom = [Math]::Max([double]$bottom, $bounds.Y + $bounds.Height)
        }
        if ($right -gt $left -and $bottom -gt $top) {
            @{text=$row.Text; x=$left; y=$top; w=($right-$left); h=($bottom-$top)}
        }
    })
    $payload = @{text=($lines.text -join [Environment]::NewLine); lines=$lines}
    [Console]::WriteLine((ConvertTo-Json -InputObject $payload -Depth 4 -Compress))
    $bitmap.Dispose()
    $stream.Dispose()
}
