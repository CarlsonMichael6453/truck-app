[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$Reports,
    [Parameter(Mandatory=$true)][ValidatePattern('^package-\d{8}-\d{6}$')][string]$Package,
    [ValidatePattern('^[A-Za-z0-9_-]{1,48}$')][string]$Batch='Switchyard',
    [string]$NodeExe=(Get-Command node.exe).Source
)
# Local output only. Package only a clean tree, checked captures, stock
# GLBs and named artifacts. No app profiles, git metadata or live service.
$ErrorActionPreference='Stop'
$project=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$output=Join-Path $project ('out\'+$Batch)
$review=Join-Path $output 'Switchyard-Showcase'
$passed=(Resolve-Path -LiteralPath $Reports).Path
$native=Join-Path $passed ($Package+'\Extracted game\Switchyard-Windows')
$dist=Join-Path $project 'dist'
$models=Join-Path $dist 'Switchyard-Models'
$old=$env:SY_OUTPUT
Add-Type -AssemblyName System.IO.Compression.FileSystem
function Confirm-ZipFiles([string]$Path,[string]$Base,[string]$Prefix) {
    $zip=[IO.Compression.ZipFile]::OpenRead($Path)
    $files=@(Get-ChildItem -LiteralPath $Base -File -Recurse -Force)
    try {
        $entries=@($zip.Entries|Where-Object {$_.Name})
        if($entries.Count -ne $files.Count){throw "Unexpected file count for $Prefix"}
        foreach($entry in $entries) {
            $key=$entry.FullName.Replace('\','/')
            if(-not $key.StartsWith($Prefix+'/') -or $key.Contains('..')){throw 'Unexpected archive name'}
            $raw=Join-Path $Base $key.Substring($Prefix.Length+1)
            $stream=$entry.Open()
            try {$archived=(Get-FileHash -InputStream $stream -Algorithm SHA256).Hash}
            finally {$stream.Dispose()}
            if((Get-FileHash -LiteralPath $raw -Algorithm SHA256).Hash -ne $archived){throw "Archive bytes differ for $key"}
        }
        Write-Output "Checked $($files.Count) files in $Prefix."
    } finally {$zip.Dispose()}
}
Push-Location -LiteralPath $project
try {
    if(Test-Path -LiteralPath $output){throw 'Use a new batch name. Existing packages are preserved.'}
    $changed=git status --porcelain -- .
    if($LASTEXITCODE -ne 0 -or $changed){throw 'Packaging requires a clean tracked project.'}
    $repo=git rev-parse --show-toplevel
    $prefix=git rev-parse --show-prefix
    $tree=if($prefix){'HEAD:'+$prefix.TrimEnd('/')}else{'HEAD'}
    $stock=@(Get-Content -LiteralPath (Join-Path $models 'fleet.json') -Raw|ConvertFrom-Json)
    if($stock.Count -ne 15 -or (Get-ChildItem -LiteralPath $models -Recurse -File -Force).Count -ne 16){throw 'Expected 15 models and one catalog'}
    foreach($m in $stock){
        if($m.model -notmatch '^[a-z0-9-]+$' -or $m.errors -or $m.warnings){throw 'Model check failed'}
        if((Get-Item -LiteralPath (Join-Path $models ($m.model+'.glb'))).Length -ne $m.bytes){throw 'Unexpected model length'}
    }
    $env:SY_OUTPUT=$passed
    & $NodeExe scripts/showcase.mjs "--package=$Package" "--batch=$Batch"
    if($LASTEXITCODE){throw 'Showcase check failed.'}
    $source=Join-Path $output 'Switchyard-Source.zip'
    git -C $repo archive --format=zip '--prefix=Switchyard-Source/' "--output=$source" $tree
    if($LASTEXITCODE){throw 'Git source archive failed.'}
    $z=[IO.Compression.ZipFile]::OpenRead($source)
    try {
        if(-not $z.GetEntry('Switchyard-Source/client/main.mjs') -or -not $z.GetEntry('Switchyard-Source/README.md')){throw 'Missing source tree'}
        foreach($e in $z.Entries){
            if($e.FullName -match '(^|/)(\.git|\.astra\.local|dist|out|qa-output|node_modules|test-profile|guest-profile|\.env)(/|$)' -or $e.FullName -match '\.(pfx|key|pem|log|exe|dll)$'){throw 'Unexpected private or generated material in source'}
        }
    } finally {$z.Dispose()}
    foreach($folder in @($models,$review)){
        $name=Split-Path $folder -Leaf
        $path=Join-Path $output ($name+'.zip')
        [IO.Compression.ZipFile]::CreateFromDirectory($folder,$path,[IO.Compression.CompressionLevel]::Optimal,$true)
        Confirm-ZipFiles $path $folder $name
    }
    foreach($name in @('Switchyard-offline.html','Switchyard-Windows-x64.zip')){
        $src=Join-Path $dist $name
        $to=Join-Path $output $name
        [IO.File]::Copy($src,$to,$false)
        if((Get-FileHash -LiteralPath $src).Hash -ne (Get-FileHash -LiteralPath $to).Hash){throw "Copy differs at $name"}
    }
    $windowsZip=Join-Path $output 'Switchyard-Windows-x64.zip'
    Confirm-ZipFiles $windowsZip $native 'Switchyard-Windows'
    # Keep a ready-to-run local copy beside the transferable ZIP. Never
    # unpack into a prior candidate or a profile directory.
    $ready=Join-Path $output 'Switchyard-Windows'
    if(Test-Path -LiteralPath $ready){throw 'Ready-to-run folder already exists.'}
    [IO.Compression.ZipFile]::ExtractToDirectory($windowsZip,$output)
    Confirm-ZipFiles $windowsZip $ready 'Switchyard-Windows'
    $qa=Get-Content -LiteralPath (Join-Path $project 'docs\QA.md') -Raw
    foreach($evidence in @($windowsZip,(Join-Path $ready 'Switchyard.exe'))){
        $sha=(Get-FileHash -LiteralPath $evidence -Algorithm SHA256).Hash.ToLowerInvariant()
        if(-not $qa.Contains($sha)){throw 'The documented Windows fingerprint differs from the handoff.'}
    }
    Write-Output "Launch $(Join-Path $ready 'Switchyard.exe')"
    [IO.File]::Copy((Join-Path $review 'clips\Switchyard-Highlights.mp4'),(Join-Path $output 'Switchyard-Highlights.mp4'),$false)
    [IO.File]::Copy((Join-Path $review 'Switchyard-Guide.html'),(Join-Path $output 'Switchyard-Guide.html'),$false)
    $rows=Get-ChildItem -LiteralPath $output -File |Sort-Object Name|ForEach-Object {
        (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()+'  '+$_.Name
    }
    if($rows.Count -ne 7){throw 'Unexpected handoff contents.'}
    [IO.File]::WriteAllText((Join-Path $output 'SHA256SUMS.txt'),($rows -join [Environment]::NewLine)+[Environment]::NewLine,[Text.UTF8Encoding]::new($false))
    $rows
    Write-Output "Handoff folder $output"
} finally {
    $env:SY_OUTPUT=$old
    Pop-Location
}
