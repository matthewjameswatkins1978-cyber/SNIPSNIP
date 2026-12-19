param(
  [ValidateSet('clear', 'read')]
  [string]$Action = 'read'
)

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

if ($Action -eq 'clear') {
  [System.Windows.Forms.Clipboard]::Clear()
  Write-Output '{"cleared":true}'
  exit 0
}

$hasImage = [System.Windows.Forms.Clipboard]::ContainsImage()
if (-not $hasImage) {
  Write-Output '{"hasImage":false}'
  exit 0
}

$img = [System.Windows.Forms.Clipboard]::GetImage()
if ($null -eq $img) {
  Write-Output '{"hasImage":false}'
  exit 0
}

$bmp = New-Object System.Drawing.Bitmap($img)
try {
  $w = $bmp.Width
  $h = $bmp.Height
  $tl = $bmp.GetPixel([Math]::Min(5, $w - 1), [Math]::Min(5, $h - 1))
  $ctr = $bmp.GetPixel([int]($w / 2), [int]($h / 2))
  $br = $bmp.GetPixel([Math]::Max(0, $w - 6), [Math]::Max(0, $h - 6))

  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $bytes = $ms.ToArray()
  $ms.Dispose()
  $sha = [System.BitConverter]::ToString([System.Security.Cryptography.SHA256]::Create().ComputeHash($bytes)).Replace('-', '').ToLower()

  $out = @{
    hasImage = $true
    width = $w
    height = $h
    sha256 = $sha
    pixels = @{
      topLeft = @($tl.R, $tl.G, $tl.B, $tl.A)
      center = @($ctr.R, $ctr.G, $ctr.B, $ctr.A)
      bottomRight = @($br.R, $br.G, $br.B, $br.A)
    }
  } | ConvertTo-Json -Compress
  Write-Output $out
} finally {
  $bmp.Dispose()
  $img.Dispose()
}
