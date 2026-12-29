param(
  [string]$OutDir = (Join-Path $PSScriptRoot '..\output\Pachinko'),
  [switch]$GetSdk
)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
function Test-NativeResult([string]$label) {
   if($LASTEXITCODE -ne 0){throw "$label failed ($LASTEXITCODE)"}
}
New-Item -ItemType Directory -Force -Path 'build',$OutDir | Out-Null
$OutDir=(Resolve-Path -LiteralPath $OutDir).Path
if ($GetSdk) {
  $ProgressPreference='SilentlyContinue'
  $pkgs=@{ 'microsoft.web.webview2'='1.0.4402.50';'microsoft.windows.sdk.cpp'='10.0.26100.3916';'microsoft.windows.sdk.cpp.x64'='10.0.26100.3916' }
  foreach($id in $pkgs.Keys){
    $dest=if($id -eq 'microsoft.web.webview2'){'build\sdk'}else{"build\$id"}
    if(!(Test-Path -LiteralPath $dest)){
      $v=$pkgs[$id]
      Invoke-WebRequest -Uri "https://api.nuget.org/v3-flatcontainer/$id/$v/$id.$v.nupkg" -OutFile "build\$id.zip"
      Expand-Archive -Path "build\$id.zip" -DestinationPath $dest
    }
  }
}
$vcRoots=@("$([System.Environment]::GetFolderPath('ProgramFilesX86'))\Microsoft Visual Studio","$([System.Environment]::GetFolderPath('ProgramFiles'))\Microsoft Visual Studio")
$vc=(Get-ChildItem -Path ($vcRoots | ForEach-Object { "$_\*\*\VC\Tools\MSVC\*\bin\Hostx64\x64\cl.exe" }) -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1)
if (!$vc){throw 'Install Visual Studio Build Tools with the x64 C++ toolset'}
$msvc=$vc.Directory.Parent.Parent.Parent.FullName
$bin=$vc.Directory.FullName
$hdr=Join-Path $PSScriptRoot 'build\microsoft.windows.sdk.cpp\c\Include\10.0.26100.0'
$sdkBin=Join-Path $PSScriptRoot 'build\microsoft.windows.sdk.cpp\c\bin\10.0.26100.0\x64'
$lib=Join-Path $PSScriptRoot 'build\microsoft.windows.sdk.cpp.x64\c'
$wv=Join-Path $PSScriptRoot 'build\sdk\build\native'
if(!(Test-Path "$wv\include\WebView2.h") -or !(Test-Path "$hdr\um\Windows.h")){throw 'Use .\Build.ps1 -GetSdk to download build-only Microsoft SDKs'}
$env:INCLUDE="$msvc\include;$hdr\shared;$hdr\um;$hdr\winrt;$hdr\ucrt;$wv\include;$PSScriptRoot\build"
$env:LIB="$msvc\lib\x64;$lib\um\x64;$lib\ucrt\x64;$wv\x64"
$env:Path="$sdkBin;$bin;$env:Path"
node .\tools\resources.mjs
Test-NativeResult 'Embedding web assets'
& "$sdkBin\rc.exe" /nologo /fo build\game.res build\assets.rc
Test-NativeResult 'Compiling Windows resources'
$target=Join-Path $OutDir 'TamayaPachinko.exe'
& $vc.FullName /nologo /c /utf-8 /std:c++20 /permissive- /O2 /MT /EHsc /W3 /GS /guard:cf /D_WIN32_WINNT=0x0A00 /Fo:build\game.obj native\main.cpp
Test-NativeResult 'Compiling launcher'
& "$bin\link.exe" /nologo /MACHINE:X64 /SUBSYSTEM:WINDOWS /DYNAMICBASE /NXCOMPAT /HIGHENTROPYVA /OPT:REF /OPT:ICF /guard:cf /MANIFEST:EMBED /MANIFESTINPUT:native\app.manifest /MANIFESTUAC:NO "/OUT:$target" build\game.obj build\game.res WebView2LoaderStatic.lib User32.lib Gdi32.lib Shell32.lib Dwmapi.lib Advapi32.lib Crypt32.lib Shlwapi.lib Ole32.lib Oleaut32.lib Version.lib Uuid.lib
Test-NativeResult 'Linking game'
Get-Item -LiteralPath $target | Select-Object FullName,Length
& "$bin\dumpbin.exe" /NOLOGO /DEPENDENTS $target
Test-NativeResult 'Inspecting native dependencies'

