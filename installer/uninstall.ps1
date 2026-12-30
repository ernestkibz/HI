<#
.SYNOPSIS
Removes a per-user HI installation made by install.ps1.

.DESCRIPTION
Stops HI if it is running from the install folder, removes the shortcuts and
the HKCU uninstall entry, then deletes the install folder after this script has
exited. Pass -KeepUserData only to keep the install folder; HI project data
lives with each project, not inside the install folder.
#>
[CmdletBinding()]
param(
  [string]$InstallDir,
  [switch]$KeepUserData
)

$ErrorActionPreference = 'Stop'

$here = $PSScriptRoot
if (-not $InstallDir) {
  $InstallDir = Split-Path -Parent (Split-Path -Parent $here)
}
$fullTarget = [System.IO.Path]::GetFullPath($InstallDir)
if ($fullTarget -eq [System.IO.Path]::GetPathRoot($fullTarget)) {
  throw "Refusing to remove a drive root ($fullTarget)."
}
if (-not (Test-Path -LiteralPath (Join-Path $fullTarget 'HI.exe'))) {
  throw "Refusing to remove $fullTarget because HI.exe is not there."
}

$running = Get-Process -Name 'HI' -ErrorAction SilentlyContinue
foreach ($process in $running) {
  try {
    if ($process.Path -and $process.Path.StartsWith($fullTarget, [StringComparison]::OrdinalIgnoreCase)) {
      Stop-Process -Id $process.Id -Force
    }
  } catch {
    # A process whose path cannot be read is left alone.
  }
}
Start-Sleep -Milliseconds 500

$wsh = New-Object -ComObject WScript.Shell
foreach ($shortcutPath in @(
  (Join-Path ([Environment]::GetFolderPath('Programs')) 'HI.lnk'),
  (Join-Path ([Environment]::GetFolderPath('Desktop')) 'HI.lnk')
)) {
  if (Test-Path -LiteralPath $shortcutPath) {
    try {
      $target = $wsh.CreateShortcut($shortcutPath).TargetPath
      if ($target -and $target.StartsWith($fullTarget, [StringComparison]::OrdinalIgnoreCase)) {
        Remove-Item -LiteralPath $shortcutPath -Force
      }
    } catch {
      Remove-Item -LiteralPath $shortcutPath -Force -ErrorAction SilentlyContinue
    }
  }
}
Remove-Item -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\HI' -Recurse -Force -ErrorAction SilentlyContinue

if ($KeepUserData) {
  Write-Host "Shortcuts and uninstall entry removed. Files remain in $fullTarget."
  return
}

# The folder contains this script, so delete it from a detached command after
# PowerShell exits.
$cmd = "ping 127.0.0.1 -n 3 >nul & rmdir /s /q `"$fullTarget`""
Start-Process -FilePath 'cmd.exe' -ArgumentList "/c $cmd" -WindowStyle Hidden
Write-Host "HI was removed from $fullTarget."
