[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$WebViewSdk,
    [string]$NodeExe=(Get-Command node.exe).Source,
    [switch]$Archive
)
$ErrorActionPreference='Stop'
$project=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$dist=Join-Path $project 'dist'
$destination=Join-Path $dist 'Switchyard-Windows'
$compiler=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$lib=Join-Path $WebViewSdk 'lib\net462'
$nodeFolder=Split-Path $NodeExe -Parent
if(-not (Test-Path -LiteralPath $compiler)){throw 'Install the .NET Framework x64 compiler.'}
if(-not (Test-Path -LiteralPath (Join-Path $nodeFolder 'LICENSE'))){throw 'Use a portable Windows x64 Node distribution including its license.'}
if((& $NodeExe -p 'process.platform + "/" + process.arch') -ne 'win32/x64'){throw 'Use an x64 Windows Node distribution.'}
if((Test-Path -LiteralPath $destination) -and -not (Test-Path -LiteralPath (Join-Path $destination 'game\dist\web\NOTICE.txt'))){throw 'Build destination is not a Switchyard output.'}
foreach($folder in @('','licenses','game','runtime','game\dist','game\node_modules')){
    [IO.Directory]::CreateDirectory((Join-Path $destination $folder))|Out-Null
}
Push-Location -LiteralPath $project
try {
    & $NodeExe 'scripts\build.mjs'
    if($LASTEXITCODE -ne 0){throw 'Web build failed.'}
    foreach($dll in @('Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll')){
        Copy-Item -LiteralPath (Join-Path $lib $dll) -Destination $destination -Force
    }
    Copy-Item -LiteralPath (Join-Path $WebViewSdk 'runtimes\win-x64\native\WebView2Loader.dll') -Destination $destination -Force
    Copy-Item -LiteralPath $NodeExe -Destination "$destination\runtime\node.exe" -Force
    Copy-Item -LiteralPath (Join-Path $nodeFolder 'LICENSE') -Destination "$destination\licenses\Node.txt" -Force
    foreach($name in @('LICENSE.txt','NOTICE.txt')) {
        Copy-Item -LiteralPath (Join-Path $WebViewSdk $name) -Destination "$destination\licenses\WebView2-$name" -Force
    }
    Copy-Item -LiteralPath 'node_modules\ws\LICENSE' -Destination "$destination\licenses\ws.txt" -Force
    Copy-Item -LiteralPath 'dist\web\NOTICE.txt' -Destination "$destination\licenses\Game.txt" -Force
    Copy-Item -LiteralPath 'windows\START HERE.txt' -Destination $destination -Force
    foreach($folder in @('shared','server','dist\web','node_modules\ws')){
        $to=Join-Path $destination "game\$folder"
        [IO.Directory]::CreateDirectory($to)|Out-Null
        Get-ChildItem -LiteralPath $folder | Copy-Item -Destination $to -Recurse -Force
    }
    & $compiler /nologo /optimize+ /target:winexe /platform:x64 /utf8output /codepage:65001 "/out:$destination\Switchyard.exe" '/win32manifest:windows\app.manifest' '/win32icon:dist\web\favicon.ico' '/reference:System.Windows.Forms.dll' '/reference:System.Drawing.dll' "/reference:$lib\Microsoft.Web.WebView2.Core.dll" "/reference:$lib\Microsoft.Web.WebView2.WinForms.dll" 'windows\Player.cs'
    if($LASTEXITCODE -ne 0){throw 'Windows compilation failed.'}
    Write-Output "Built $destination\Switchyard.exe"
    if($Archive){
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        $path=Join-Path $dist 'Switchyard-Windows-x64.zip'
        if(Test-Path -LiteralPath $path){throw 'Archive exists. Move the older Switchyard build aside before archiving.'}
        [IO.Compression.ZipFile]::CreateFromDirectory($destination,$path,[IO.Compression.CompressionLevel]::Optimal,$true)
        Get-FileHash -LiteralPath $path -Algorithm SHA256
    }
} finally {Pop-Location}
