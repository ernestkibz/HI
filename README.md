# HI Ecosystem Workspace

HI brings the open-source projects from `ecosystem.json` into one multi-root workspace, grouped by capability. Each upstream project is tracked as a Git submodule, so the HI repository records the exact upstream commit while the project keeps its own history and license.

The catalog contains 35 workspace entries across seven groups and 34 unique repositories. Nextcloud appears in both Office and Shared Infrastructure and is checked out once at `projects/shared-infrastructure/nextcloud`.

## Workspaces

| Workspace | Projects |
| --- | --- |
| Office | LibreOffice, ONLYOFFICE, Grist, Nextcloud, draw.io |
| Code | VS Code, Eclipse Theia, IntelliJ IDEA Community, .NET SDK, Gitea |
| Design | GIMP, Krita, Inkscape, Scribus, Penpot |
| Architecture Drawing | LibreCAD, FreeCAD, IfcOpenShell, Dynamo, rhino3dm |
| Research | Zotero, JabRef, PDF.js, Hypothesis, Quarto |
| Clinical | OpenEMR, OpenMRS, Synthea, OpenELIS Global, Orthanc |
| Shared Infrastructure | Nextcloud, Keycloak, Syncthing, Node-RED, Restic |

Open `HI.code-workspace` in VS Code to work across the seven groups. Repository URLs and short descriptions are in [`ecosystem.json`](ecosystem.json); the original shortlist is preserved in [`workspace.txt`](workspace.txt). Orthanc is tracked through its developer-maintained GitHub mirror because the official source repository uses Mercurial.

## Get the projects

Requirements: Git and PowerShell 7 or Windows PowerShell.

From the HI repository, run:

```powershell
./sync.ps1
```

The first run adds and shallow-clones each unique upstream repository. To initialize submodules after cloning HI on another machine, run:

```powershell
git submodule update --init --recursive --depth 1
```

To move the pinned submodules to the latest commits on their upstream default branches, run:

```powershell
./sync.ps1 -Update
```

Review the resulting submodule changes and commit them in HI to record the new upstream revisions.

## Upstream projects and licensing

HI stores submodule references, not copies of upstream source files. Each project remains under its upstream repository and license. Check the current license and dependency terms for a project before redistributing or deploying it; this workspace does not combine the projects into one application.
