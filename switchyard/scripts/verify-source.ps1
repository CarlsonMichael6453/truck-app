[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$Archive,
    [switch]$OfflineInstall,
    [string]$OutputDirectory
)
$ErrorActionPreference='Stop'
$project=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$zip=(Resolve-Path -LiteralPath $Archive).Path
if(-not $OutputDirectory){
    $base=if($env:SY_OUTPUT){$env:SY_OUTPUT}else{Join-Path $project 'qa-output'}
    $OutputDirectory=Join-Path $base ('source-'+(Get-Date -Format 'yyyyMMdd-HHmmss'))
}
$OutputDirectory=[IO.Path]::GetFullPath($OutputDirectory)
if(Test-Path -LiteralPath $OutputDirectory){throw 'Choose a fresh verification directory.'}
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::ExtractToDirectory($zip,$OutputDirectory)
$source=Join-Path $OutputDirectory 'Switchyard-Source'
if(-not (Test-Path -LiteralPath "$source\package-lock.json")){throw 'Missing lockfile'}
if((Test-Path -LiteralPath "$source\node_modules") -or (Test-Path -LiteralPath "$source\dist")){throw 'Source must be a fresh checkout'}
Push-Location -LiteralPath $source
try {
    $install=@('ci','--ignore-scripts','--no-fund','--no-audit')
    if($OfflineInstall){$install+='--offline'}
    & npm.cmd @install
    if($LASTEXITCODE){throw 'Clean dependency install failed.'}
    & node.exe scripts/build.mjs
    if($LASTEXITCODE){throw 'Clean web build failed.'}
    $original=Join-Path $project 'dist'
    $new=Join-Path $source 'dist'
    $entries=@(Get-ChildItem -LiteralPath $new -Recurse -File)
    $expected=1+(Get-ChildItem -LiteralPath "$original\web" -Recurse -File).Count
    if($entries.Count -ne $expected){throw 'Build inventory differs'}
    foreach($entry in $entries){
        $relative=$entry.FullName.Substring($new.Length+1)
        $reference=Join-Path $original $relative
        if((Get-FileHash -LiteralPath $reference).Hash -ne (Get-FileHash -LiteralPath $entry.FullName).Hash){throw "Clean build differs for $relative"}
    }
    $digest=(Get-FileHash -LiteralPath "$new\Switchyard-offline.html").Hash
    Write-Output "Byte match for $($entries.Count) files. Offline SHA-256 $digest"
    & node.exe --test --test-concurrency=1 --test-reporter=spec 'test/*.test.mjs'
    if($LASTEXITCODE){throw 'Tests from the extracted sources failed.'}
    Write-Output 'PASS isolated editable-source rebuild and core checks'
} finally {Pop-Location}
