$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent $PSScriptRoot
$DistDir = Join-Path $Root 'dist'
$StageDir = Join-Path $DistDir 'stage'
$ZipPath = Join-Path $DistDir 'snipsnip-1.0.0.zip'

Remove-Item $StageDir -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item $ZipPath -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Path $StageDir -Force | Out-Null

$RuntimeItems = @(
  'manifest.json',
  'background.js',
  'src',
  'icons',
  'LICENSE',
  'PRIVACY.md',
  'THIRD_PARTY_NOTICES.md',
  'README.md'
)

foreach ($item in $RuntimeItems) {
  $srcPath = Join-Path $Root $item
  if (-not (Test-Path $srcPath)) {
    throw "Missing required runtime item: $item"
  }
  Copy-Item -Path $srcPath -Destination $StageDir -Recurse -Force
}

$UnpackedBytes = (Get-ChildItem $StageDir -Recurse -File | Measure-Object -Property Length -Sum).Sum
Compress-Archive -Path (Join-Path $StageDir '*') -DestinationPath $ZipPath -CompressionLevel Optimal
$ZipBytes = (Get-Item $ZipPath).Length

Remove-Item $StageDir -Recurse -Force

$UnpackedKB = [math]::Round($UnpackedBytes / 1024, 2)
$ZipKB = [math]::Round($ZipBytes / 1024, 2)

Write-Output "Unpacked runtime size: $UnpackedBytes bytes ($UnpackedKB KB)"
Write-Output "Release ZIP size:      $ZipBytes bytes ($ZipKB KB) -> $ZipPath"

if ($UnpackedBytes -ge 256000) {
  throw "Unpacked extension size ($UnpackedBytes bytes) exceeds 250 KB limit"
}
if ($ZipBytes -ge 256000) {
  throw "Release ZIP size ($ZipBytes bytes) exceeds 250 KB limit"
}
