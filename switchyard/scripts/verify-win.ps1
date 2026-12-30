[CmdletBinding()]
param(
    [string]$OutputDirectory,
    [switch]$FromArchive
)
$ErrorActionPreference='Stop'
$project=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$dist=Join-Path $project 'dist'
$pack=Join-Path $dist 'Switchyard-Windows'
if(-not $OutputDirectory){
    $base=if($env:SY_OUTPUT){$env:SY_OUTPUT}else{Join-Path $project 'qa-output'}
    $OutputDirectory=Join-Path $base ('package-'+(Get-Date -Format 'yyyyMMdd-HHmmss'))
}
$OutputDirectory=[IO.Path]::GetFullPath($OutputDirectory)
if(Test-Path -LiteralPath $OutputDirectory){throw 'Select a new verification directory. No profiles are reused.'}
[IO.Directory]::CreateDirectory($OutputDirectory)|Out-Null
$exe=Join-Path $pack 'Switchyard.exe'
if($FromArchive){
    $archive=Join-Path $dist 'Switchyard-Windows-x64.zip'
    $folder=Join-Path $OutputDirectory 'Extracted game'
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory($archive,$folder)
    $extracted=Join-Path $folder 'Switchyard-Windows'
    $entries=Get-ChildItem -LiteralPath $pack -Recurse -File
    if($entries.Count -lt 20 -or (Get-ChildItem -LiteralPath $folder -Recurse -File).Count -ne $entries.Count){throw 'Archive inventory differs'}
    foreach($entry in $entries){
        $file=Join-Path $extracted $entry.FullName.Substring($pack.Length+1)
        if((Get-FileHash -LiteralPath $file).Hash -ne (Get-FileHash -LiteralPath $entry.FullName).Hash){throw "Extraction differs at $file"}
    }
    $exe=Join-Path $extracted 'Switchyard.exe'
    Write-Output "Archive verified, $($entries.Count) extracted files"
}
if(-not (Test-Path -LiteralPath $exe)){throw 'Build the Windows package first.'}
foreach($file in Get-ChildItem -LiteralPath (Join-Path $project 'dist\web') -Recurse -File){
    $relative=$file.FullName.Substring($dist.Length+1)
    $packed=Join-Path (Split-Path $exe -Parent) ('game\dist\'+$relative)
    if((Get-FileHash -LiteralPath $file.FullName).Hash -ne (Get-FileHash -LiteralPath $packed).Hash){throw "Stale web game at $relative"}
}
$log=Join-Path $OutputDirectory 'native-verification\verify.log'
Write-Output "Running $exe"
Write-Output "Report directory $OutputDirectory"
$old=$env:SY_OUTPUT
try {
    $env:SY_OUTPUT=$OutputDirectory
    foreach($mode in @('--verify-pair','--verify-reload')){
        $proc=Start-Process -FilePath $exe -ArgumentList $mode -PassThru -WindowStyle Hidden
        if(-not $proc.WaitForExit(104000)){throw "Verification watchdog did not exit. Inspect Switchyard PID $($proc.Id)."}
        if(-not (Test-Path -LiteralPath $log)){throw "No verification output, exit $($proc.ExitCode)"}
        $lines=Get-Content -LiteralPath $log
        if($proc.ExitCode -ne 0){$lines|Select-Object -Last 22; throw "Windows verification exited $($proc.ExitCode)"}
        if($lines[-1] -ne 'Authority stopped. Exit 0'){throw 'No clean server shutdown receipt'}
        if($lines -match '^FAIL '){throw 'The player recorded a failure'}
        Write-Output "$mode exited cleanly"
        # Give the WebView profile a moment to release its lock before a cold restart.
        Start-Sleep -Milliseconds 800
    }
} finally {$env:SY_OUTPUT=$old}
if(($lines -match '^Authority stopped. Exit 0$').Count -ne 2){throw 'Missing shutdown acknowledgement'}
if(($lines -match '^PASS packaged player').Count -ne 2){throw 'Missing packaged checks'}
if(-not ($lines -contains 'PASS host sees guest truck and fresh paint')){throw 'The two-profile test did not complete'}
foreach($receipt in ($lines -match '^Authority confirmed on loopback. Child PID ')){
    $childId=[int]($receipt.Split(' ')[-1])
    if(Get-Process -Id $childId -ErrorAction SilentlyContinue){throw "Still running, verify PID $childId"}
}
$lines
Write-Output "PASS two independent profiles, restore on cold restart and no remaining game child processes"
