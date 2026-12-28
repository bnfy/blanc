# Puts the browser's installer inside Blanc's updater setup, so one program
# installs both without a network and the browser goes on updating itself.
#
#   offline-setup.ps1 -Setup UpdaterSetup.exe -Installer mini_installer.exe `
#     -AppId '{GUID}' -Version 2.3.4.5 -Output Blanc-Offline-Setup.exe
#
# The setup looks for bin\Offline\{GUID} among its own files (FindOfflineDir in
# chrome/updater/win/installer/installer.cc) and installs what OfflineManifest.gup
# there names. It is the layout chrome/updater/win/signing/sign.py makes.
#
# Run the result with `--install=<tag> --silent` (installTag in updater-check.mjs),
# or tag it once it is signed. It opens nothing when it is done. With
# `&installdataindex=move` in the tag, the manifest's data of that name keeps the
# browser's setup from adding a desktop icon or a taskbar pin.
param(
  [Parameter(Mandatory)] [string]$Setup,
  [Parameter(Mandatory)] [string]$Installer,
  [Parameter(Mandatory)] [ValidatePattern('^\{[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}\}$')] [string]$AppId,
  [Parameter(Mandatory)] [ValidatePattern('^\d+(\.\d+){3}$')] [string]$Version,
  [Parameter(Mandatory)] [string]$Output,
  [string]$Work = (Join-Path ([IO.Path]::GetTempPath()) "blanc-offline-$PID")
)
$ErrorActionPreference = 'Stop'
$repack = Join-Path $PSScriptRoot 'repack-updater-setup.ps1'
& $repack -Phase unpack -Setup $Setup -Work $Work

$offline = Join-Path $Work "bin\Offline\{$([guid]::NewGuid())}"
New-Item -ItemType Directory "$offline\$AppId" | Out-Null
$name = 'mini_installer.exe'
Copy-Item $Installer "$offline\$AppId\$name"
$manifest = Get-Content (Join-Path $PSScriptRoot 'OfflineManifest.gup') -Raw
foreach ($value in @{
    '${APP_ID}' = $AppId
    '${INSTALLER_VERSION}' = $Version
    '${INSTALLER_FILENAME}' = $name
    '${INSTALLER_SIZE}' = [string](Get-Item $Installer).Length
    '${INSTALLER_HASH_SHA256}' = (Get-FileHash $Installer -Algorithm SHA256).Hash.ToLower()
  }.GetEnumerator()) { $manifest = $manifest.Replace($value.Key, $value.Value) }
if ($manifest.Contains('${')) { throw 'OfflineManifest.gup has a value this script does not know.' }
[IO.File]::WriteAllText("$offline\OfflineManifest.gup", $manifest)

& $repack -Phase pack -Setup $Setup -Work $Work -Output $Output
Remove-Item $Work -Recurse -Force
