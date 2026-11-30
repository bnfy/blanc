param(
  [Parameter(Mandatory = $true)][string]$Installer,
  [string]$ProductName = 'Blanc',
  [Parameter(Mandatory = $true)][string]$Version,
  [string]$ProgId = 'BlancURL',
  [string]$HtmlProgId = 'BlancHTML',
  # player: Blanc Player (spec 2026-11-29) is never a browser. $Installer is
  # Player's; $BlancInstaller is a real Blanc installed first, whose browser
  # registration and the user's http/https choice Player must leave untouched.
  [ValidateSet('blanc', 'player')][string]$Flavor = 'blanc',
  [string]$BlancInstaller
)

$ErrorActionPreference = 'Stop'

function Assert-Equal([object]$Actual, [object]$Expected, [string]$Label) {
  if ($Actual -ne $Expected) {
    throw "$Label mismatch: expected '$Expected', got '$Actual'"
  }
}

if ($Flavor -eq 'player') {
  if (-not $BlancInstaller) { throw 'Player mode needs -BlancInstaller, a real Blanc to install first' }
  $uninstallKeys = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall'
  $htmlTypes = @('.htm', '.html', '.xht', '.xhtm', '.xhtml')

  # Uninstall entries are named '<product> <version>'; 'Blanc 1.51.0' never
  # matches 'Blanc Player 1.52.0', since the product is followed by a digit.
  function Get-UninstallFor([string]$Name) {
    $pattern = '^' + [regex]::Escape($Name) + ' \d'
    Get-ChildItem $uninstallKeys -ErrorAction SilentlyContinue |
      ForEach-Object { Get-ItemProperty $_.PSPath } |
      Where-Object { $_.DisplayName -match $pattern } |
      Select-Object -First 1
  }

  # electron-builder keeps InstallLocation under its own Software\<guid> key,
  # not the uninstall entry; the uninstaller sits in the install folder, so
  # its path names the folder.
  function Get-InstallFolder($Entry) {
    if ($Entry.QuietUninstallString -match '^"([^"]+)"') { return Split-Path -Parent $Matches[1] }
    return $null
  }

  # Every value under a key, recursively, as sorted text lines.
  function Get-KeyText([string]$Path) {
    if (-not (Test-Path $Path)) { return @("$Path <absent>") }
    $lines = @()
    foreach ($key in @(Get-Item $Path) + @(Get-ChildItem $Path -Recurse -ErrorAction SilentlyContinue)) {
      foreach ($name in $key.GetValueNames()) { $lines += "$($key.Name)|$name=$($key.GetValue($name, $null, 'DoNotExpandEnvironmentNames'))" }
      if ($key.GetValueNames().Count -eq 0) { $lines += "$($key.Name)|" }
    }
    return $lines | Sort-Object
  }

  # Registry text and file hashes compare exactly, case included.
  function Assert-Same([string]$Actual, [string]$Expected, [string]$Label) {
    if ($Actual -cne $Expected) { throw "$Label changed:`n--- before`n$Expected`n--- after`n$Actual" }
  }

  # The browser registration that matters to Blanc and to the person: Blanc's
  # keys, its private tab-handoff scheme, the registered-application list,
  # every browser client, the Open with lists for local HTML, and the user's
  # http/https choice. On a hosted runner no UserChoice exists (Windows
  # protects it with a hash no script can write), so that part proves only
  # that Player creates none.
  function Get-BrowserState {
    $state = @()
    $state += Get-KeyText 'HKCU:\Software\Classes\blanc-import'
    $state += Get-KeyText 'HKCU:\Software\RegisteredApplications'
    $state += Get-KeyText 'HKCU:\Software\Clients\StartMenuInternet'
    $state += Get-KeyText 'HKCU:\Software\Classes\BlancURL'
    $state += Get-KeyText 'HKCU:\Software\Classes\BlancHTML'
    foreach ($type in $htmlTypes) { $state += Get-KeyText "HKCU:\Software\Classes\$type\OpenWithProgids" }
    foreach ($scheme in @('http', 'https')) {
      $state += Get-KeyText "HKCU:\Software\Microsoft\Windows\Shell\Associations\UrlAssociations\$scheme\UserChoice"
    }
    return ($state -join "`n")
  }

  function Assert-NoPlayerBrowserKeys([string]$When) {
    $registered = Get-Item 'HKCU:\Software\RegisteredApplications' -ErrorAction SilentlyContinue
    if ($registered -and ($registered.GetValueNames() | Where-Object { $_ -like '*Player*' })) {
      throw "Player is listed in RegisteredApplications ($When)"
    }
    if (Get-ChildItem 'HKCU:\Software\Clients\StartMenuInternet' -ErrorAction SilentlyContinue | Where-Object { $_.PSChildName -like '*Player*' }) {
      throw "Player has a StartMenuInternet client key ($When)"
    }
    if (Get-ChildItem 'HKCU:\Software\Classes' -ErrorAction SilentlyContinue | Where-Object { $_.PSChildName -like 'BlancPlayer*' -or $_.PSChildName -like 'Blanc Player*' }) {
      throw "Player registered a ProgId ($When)"
    }
  }

  $blanc = Start-Process -FilePath (Resolve-Path $BlancInstaller).Path -ArgumentList '/S' -Wait -PassThru
  Assert-Equal $blanc.ExitCode 0 'Blanc installer exit code'
  if (-not (Test-Path 'HKCU:\Software\Clients\StartMenuInternet\Blanc')) { throw 'the public Blanc did not register as a browser' }
  $blancUninstall = Get-UninstallFor 'Blanc'
  if (-not $blancUninstall) { throw 'the public Blanc has no uninstall entry' }
  $blancDir = Get-InstallFolder $blancUninstall
  if (-not $blancDir -or -not (Test-Path (Join-Path $blancDir 'Blanc.exe'))) { throw "the public Blanc's install folder is unknown: $blancDir" }
  # Blanc's own files, which Player must never overwrite or remove.
  function Get-BlancFiles {
    $lines = @()
    foreach ($file in @('Blanc.exe', 'resources\app.asar')) {
      $path = Join-Path $blancDir $file
      $lines += if (Test-Path $path) { "$file $((Get-FileHash -Algorithm SHA256 $path).Hash)" } else { "$file <missing>" }
    }
    return ($lines -join "`n")
  }
  $before = Get-BrowserState
  $blancFiles = Get-BlancFiles

  $player = Start-Process -FilePath (Resolve-Path $Installer).Path -ArgumentList '/S' -Wait -PassThru
  Assert-Equal $player.ExitCode 0 'Player installer exit code'
  $playerUninstall = Get-UninstallFor $ProductName
  if (-not $playerUninstall) { throw "uninstall entry is missing for $ProductName $Version" }
  $playerDir = Get-InstallFolder $playerUninstall
  if (-not $playerDir -or ([System.IO.Path]::GetFullPath($playerDir).TrimEnd('\') -ieq [System.IO.Path]::GetFullPath($blancDir).TrimEnd('\'))) {
    throw "Player installed into Blanc's folder: $playerDir"
  }
  Assert-NoPlayerBrowserKeys 'player installed'
  Assert-Same (Get-BrowserState) $before "Blanc's browser registration after player installed"
  Assert-Same (Get-BlancFiles) $blancFiles "Blanc's files after player installed"

  # Player runs once, as a person would start it: it must claim nothing then
  # either (tab handoff's blanc-import stays Blanc's).
  $playerExe = Join-Path $playerDir "$ProductName.exe"
  if (-not (Test-Path $playerExe)) { throw "Player's executable is missing: $playerExe" }
  $run = Start-Process -FilePath $playerExe -PassThru
  Start-Sleep -Seconds 20
  Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($playerDir, [System.StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force
  if (-not $run.HasExited) { $run.WaitForExit(10000) | Out-Null }
  Assert-NoPlayerBrowserKeys 'player launched'
  Assert-Same (Get-BrowserState) $before "Blanc's browser registration after player launched"
  Assert-Same (Get-BlancFiles) $blancFiles "Blanc's files after player launched"

  if ($playerUninstall.QuietUninstallString -notmatch '^"([^"]+)"\s*(.*)$') {
    throw "unexpected QuietUninstallString: $($playerUninstall.QuietUninstallString)"
  }
  $uninstall = Start-Process -FilePath $Matches[1] -ArgumentList $Matches[2] -Wait -PassThru
  Assert-Equal $uninstall.ExitCode 0 'Player uninstaller exit code'
  $deadline = (Get-Date).AddSeconds(30)
  while ((Get-UninstallFor $ProductName) -and (Get-Date) -lt $deadline) { Start-Sleep -Seconds 1 }
  if (Get-UninstallFor $ProductName) { throw "$ProductName's uninstall entry remains after player uninstalled" }
  Assert-NoPlayerBrowserKeys 'player uninstalled'
  Assert-Same (Get-BrowserState) $before "Blanc's browser registration after player uninstalled"
  Assert-Same (Get-BlancFiles) $blancFiles "Blanc's files after player uninstalled"
  if (-not (Get-UninstallFor 'Blanc')) { throw "Blanc's uninstall entry is gone after player uninstalled" }

  Write-Host "verify-windows-browser-registration: $ProductName installed and uninstalled beside Blanc without a browser registration"
  exit 0
}

$resolvedInstaller = (Resolve-Path $Installer).Path
$clientRelative = "Software\Clients\StartMenuInternet\$ProductName"
$clientKey = "HKCU:\$clientRelative"
$registeredApplications = 'HKCU:\Software\RegisteredApplications'
$progIdKey = "HKCU:\Software\Classes\$ProgId"
$htmlProgIdKey = "HKCU:\Software\Classes\$HtmlProgId"
# Matches HTML_EXTENSIONS in src/main/local-html-files.js (#1630).
$htmlExtensions = @('.htm', '.html', '.xht', '.xhtm', '.xhtml')

function Get-OpenWithEntries {
  $htmlExtensions | Where-Object {
    $key = Get-Item "HKCU:\Software\Classes\$_\OpenWithProgids" -ErrorAction SilentlyContinue
    $key -and ($key.GetValueNames() -contains $HtmlProgId)
  }
}
$uninstallRoot = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall'

function Get-UninstallEntry {
  Get-ChildItem $uninstallRoot |
    ForEach-Object { Get-ItemProperty $_.PSPath } |
    Where-Object { $_.DisplayName -eq "$ProductName $Version" } |
    Select-Object -First 1
}

# An earlier workflow step installs and silently uninstalls this same build.
# Its uninstaller removes these same registration keys, so if it is still
# finishing when this install runs, it can delete the fresh registration
# out from under the checks below. Start only once that install is gone.
$deadline = (Get-Date).AddSeconds(60)
while ((Get-UninstallEntry) -and (Get-Date) -lt $deadline) { Start-Sleep -Seconds 1 }
if (Get-UninstallEntry) { throw "a previous $ProductName $Version install is still present" }

$install = Start-Process -FilePath $resolvedInstaller -ArgumentList '/S' -Wait -PassThru
Assert-Equal $install.ExitCode 0 'installer exit code'

if (-not (Test-Path $clientKey)) { throw "browser client key is missing: $clientKey" }
if (-not (Test-Path $progIdKey)) { throw "URL ProgId key is missing: $progIdKey" }

$capabilities = Get-ItemPropertyValue -Path $registeredApplications -Name $ProductName
Assert-Equal $capabilities "$clientRelative\Capabilities" 'RegisteredApplications pointer'

$associations = Get-ItemProperty "$clientKey\Capabilities\URLAssociations"
Assert-Equal $associations.http $ProgId 'HTTP association'
Assert-Equal $associations.https $ProgId 'HTTPS association'
# Local HTML files: offered under Open with only. Declaring them under
# Capabilities would let Windows 11's Set default make Blanc their default.
if (Test-Path "$clientKey\Capabilities\FileAssociations") {
  throw 'installer registered local-file associations under Capabilities'
}
$openWith = @(Get-OpenWithEntries)
Assert-Equal $openWith.Count $htmlExtensions.Count 'OpenWithProgids entries'
$htmlCommand = (Get-Item "$htmlProgIdKey\shell\open\command").GetValue('')
if ($htmlCommand -notmatch [regex]::Escape("$ProductName.exe") -or $htmlCommand -notmatch '"%1"') {
  throw "HTML open command is invalid: $htmlCommand"
}

$urlProtocol = (Get-Item $progIdKey).GetValue('URL Protocol')
Assert-Equal $urlProtocol '' 'URL Protocol marker'
$openCommand = (Get-Item "$progIdKey\shell\open\command").GetValue('')
if ($openCommand -notmatch [regex]::Escape("$ProductName.exe") -or $openCommand -notmatch '%1') {
  throw "URL open command is invalid: $openCommand"
}

$uninstallEntry = Get-UninstallEntry
if (-not $uninstallEntry) { throw "uninstall entry is missing for $ProductName $Version" }
if ($uninstallEntry.QuietUninstallString -notmatch '^"([^"]+)"\s*(.*)$') {
  throw "unexpected QuietUninstallString: $($uninstallEntry.QuietUninstallString)"
}

$uninstaller = $Matches[1]
$uninstallArguments = $Matches[2]
$uninstall = Start-Process -FilePath $uninstaller -ArgumentList $uninstallArguments -Wait -PassThru
Assert-Equal $uninstall.ExitCode 0 'uninstaller exit code'

$deadline = (Get-Date).AddSeconds(30)
do {
  $registeredApplicationsKey = Get-Item $registeredApplications -ErrorAction SilentlyContinue
  $pointer = if ($registeredApplicationsKey) {
    $registeredApplicationsKey.GetValue($ProductName, $null)
  } else {
    $null
  }
  $registrationRemains = (Test-Path $clientKey) -or (Test-Path $progIdKey) -or (Test-Path $htmlProgIdKey) `
    -or ($null -ne $pointer) -or (@(Get-OpenWithEntries).Count -gt 0)
  if (-not $registrationRemains) { break }
  Start-Sleep -Seconds 1
} while ((Get-Date) -lt $deadline)

if ($registrationRemains) {
  throw 'uninstaller left one or more browser registration entries behind'
}

Write-Host 'verify-windows-browser-registration: install and uninstall registration passed'
