$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$distPath = Join-Path $PSScriptRoot 'dist'
$manifestPath = Join-Path $distPath 'manifest.json'

if (-not (Test-Path -LiteralPath $manifestPath)) {
    throw 'Build the extension before packaging it. Run npm run build.'
}

$manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
if ([string]::IsNullOrWhiteSpace($manifest.version)) {
    throw 'The built manifest does not contain a version.'
}

$zipName = 'tenddoo-' + $manifest.version + '.zip'
$zipPath = Join-Path $PSScriptRoot $zipName
$temporaryZipPath = Join-Path $PSScriptRoot ('.tenddoo-' + [guid]::NewGuid().ToString('N') + '.zip')

$files = Get-ChildItem -LiteralPath $distPath -File -Recurse -Force
$archive = [System.IO.Compression.ZipFile]::Open($temporaryZipPath, [System.IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($file in $files) {
        $entryName = $file.FullName.Substring($distPath.Length + 1).Replace('\', '/')
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
            $archive, $file.FullName, $entryName, [System.IO.Compression.CompressionLevel]::Optimal
        ) | Out-Null
    }
}
finally {
    $archive.Dispose()
}

Move-Item -LiteralPath $temporaryZipPath -Destination $zipPath -Force
Write-Output "Packaged $($files.Count) files into $zipPath"
