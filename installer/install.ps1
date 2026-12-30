<#
.SYNOPSIS
Installs HI for the current Windows user from the folder that contains this
installer directory.

.DESCRIPTION
Copies the application folder to a per-user location, creates Start Menu and
Desktop shortcuts, and registers an uninstall entry under HKCU. No administrator
rights, network access or third-party installer engine are needed. Run with
-NoShortcuts or -NoRegistry for a quiet test install.

.EXAMPLE
powershell -NoProfile -ExecutionPolicy Bypass -File installer\install.ps1
#>
[CmdletBinding()]
param(
  [string]$InstallDir = (Join-Path $env:LOCALAPPDATA 'Programs\HI'),
  [switch]$NoShortcuts,
  [switch]$NoRegistry
)

$ErrorActionPreference = 'Stop'

$sourceDir = Split-Path -Parent $PSScriptRoot
$sourceExe = Join-Path $sourceDir 'HI.exe'
if (-not (Test-Path -LiteralPath $sourceExe)) {
  throw "HI.exe was not found next to the installer folder ($sourceDir). Run this script from the unpacked HI folder."
}
$resolvedSource = (Resolve-Path -LiteralPath $sourceDir).Path
$fullTarget = [System.IO.Path]::GetFullPath($InstallDir)
if ($fullTarget -eq $resolvedSource) {
  throw "The install folder is the folder being installed from. Choose another -InstallDir."
}
if ($fullTarget -eq [System.IO.Path]::GetPathRoot($fullTarget)) {
  throw "Refusing to install HI into a drive root ($fullTarget)."
}

# Close a running copy from the target so its files can be replaced.
$running = Get-Process -Name 'HI' -ErrorAction SilentlyContinue
foreach ($process in $running) {
  try {
    if ($process.Path -and $process.Path.StartsWith($fullTarget, [StringComparison]::OrdinalIgnoreCase)) {
      $process.CloseMainWindow() | Out-Null
    }
  } catch {
    # A process whose path cannot be read is left alone.
  }
}
Start-Sleep -Milliseconds 500

Write-Host "Installing HI to $fullTarget"
if (-not (Test-Path -LiteralPath $fullTarget)) {
  New-Item -ItemType Directory -Path $fullTarget | Out-Null
}
foreach ($entry in Get-ChildItem -LiteralPath $sourceDir -Force) {
  Copy-Item -LiteralPath $entry.FullName -Destination (Join-Path $fullTarget $entry.Name) -Recurse -Force
}

$installedExe = Join-Path $fullTarget 'HI.exe'
$icon = Join-Path $fullTarget 'resources\app\build\icon.ico'
if (-not (Test-Path -LiteralPath $installedExe)) {
  throw "Installation failed: $installedExe is missing."
}

if (-not $NoShortcuts) {
  $wsh = New-Object -ComObject WScript.Shell
  $shortcuts = @(
    (Join-Path ([Environment]::GetFolderPath('Programs')) 'HI.lnk'),
    (Join-Path ([Environment]::GetFolderPath('Desktop')) 'HI.lnk')
  )
  foreach ($shortcutPath in $shortcuts) {
    $shortcut = $wsh.CreateShortcut($shortcutPath)
    $shortcut.TargetPath = $installedExe
    $shortcut.WorkingDirectory = $fullTarget
    $shortcut.Description = 'HI — local-only specialist desktop applications'
    if (Test-Path -LiteralPath $icon) { $shortcut.IconLocation = "$icon,0" }
    $shortcut.Save()
  }
  Write-Host 'Start Menu and Desktop shortcuts created.'
}

if (-not $NoRegistry) {
  $key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\HI'
  $uninstallScript = Join-Path $fullTarget 'installer\uninstall.ps1'
  $version = '0.0.0'
  $packagePath = Join-Path $fullTarget 'resources\app\package.json'
  if (Test-Path -LiteralPath $packagePath) {
    try { $version = (Get-Content -Raw -LiteralPath $packagePath | ConvertFrom-Json).version } catch { }
  }
  New-Item -Path $key -Force | Out-Null
  Set-ItemProperty -Path $key -Name 'DisplayName' -Value 'HI'
  Set-ItemProperty -Path $key -Name 'DisplayVersion' -Value $version
  Set-ItemProperty -Path $key -Name 'Publisher' -Value 'HI'
  Set-ItemProperty -Path $key -Name 'InstallLocation' -Value $fullTarget
  Set-ItemProperty -Path $key -Name 'UninstallString' -Value "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$uninstallScript`""
  Set-ItemProperty -Path $key -Name 'NoModify' -Value 1 -Type DWord
  Set-ItemProperty -Path $key -Name 'NoRepair' -Value 1 -Type DWord
  Write-Host 'Uninstall entry registered under HKCU.'
}

Write-Host "HI is installed. Launch: $installedExe"
