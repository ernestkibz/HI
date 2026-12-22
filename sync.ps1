param(
    [switch]$Update
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location -LiteralPath $repoRoot

& git -c core.longpaths=true rev-parse --show-toplevel *> $null
if ($LASTEXITCODE -ne 0) {
    throw 'Run sync.ps1 from a Git checkout of HI.'
}

$manifestPath = Join-Path $repoRoot 'ecosystem.json'
$manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
$seenPaths = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
$registeredPaths = @()
$gitmodulesPath = Join-Path $repoRoot '.gitmodules'
if (Test-Path -LiteralPath $gitmodulesPath) {
    $registeredPaths = @(
        & git -c core.longpaths=true config --file $gitmodulesPath --get-regexp '^submodule\..*\.path$' 2>$null |
            ForEach-Object { ($_ -split '\s+', 2)[1] }
    )
}

foreach ($workspace in $manifest.workspaces) {
    foreach ($project in $workspace.projects) {
        if (-not $seenPaths.Add($project.path)) {
            continue
        }

        if ($project.path -in $registeredPaths) {
            continue
        }

        $projectPath = Join-Path $repoRoot $project.path
        $gitMarker = Join-Path $projectPath '.git'
        if (Test-Path -LiteralPath $gitMarker) {
            continue
        }

        if (Test-Path -LiteralPath $projectPath) {
            throw "The project path exists but is not a Git submodule: $($project.path)"
        }

        $repositoryUrl = "https://github.com/$($project.repo).git"
        Write-Host "Adding $($project.name) from $repositoryUrl"
        & git -c core.longpaths=true submodule add --depth 1 $repositoryUrl $project.path
        if ($LASTEXITCODE -ne 0) {
            throw "Could not add $($project.name) at $($project.path)."
        }
    }
}

if ($Update) {
    & git -c core.longpaths=true submodule update --init --depth 1 --remote --merge
} else {
    & git -c core.longpaths=true submodule update --init --depth 1
}

if ($LASTEXITCODE -ne 0) {
    throw 'Submodule synchronization failed.'
}
