# HI Development Strategy

Status: authoritative. This replaces the earlier "independent rebuild from
scratch" plan. Read it before any HI work.

## Objective

Deliver seven unified professional HI workspaces by **combining** the existing
open-source projects, **refactoring** their reusable parts into HI services,
**improving** their workflows and **unifying** them behind original HI
interfaces.

Order of work: **COMBINE → REFACTOR → IMPROVE → UNIFY**.

HI is the product. Upstream projects are the engineering base. Do not rewrite
what already exists and can be lawfully reused.

## Rules

1. Inspect the pinned repository before deciding how to integrate it.
2. Reuse source code, modules, engines and libraries where the license permits.
3. Keep copyleft code at a process, library or service boundary. Do not copy or
   link it into HI's proprietary core.
4. Replace upstream user interfaces with the HI Folio interface. Keep upstream
   branding out of the normal HI interface.
5. Keep legally required copyright, license and attribution notices. Name the
   upstream project and its license in the About / notices view and in
   `THIRD_PARTY_NOTICES.md`.
6. Build HI-owned orchestration: shared file store, navigation, history,
   search, jobs, import/export, service registry and cross-workspace flows.
7. Improve the reused capability where HI can do better: less setup, clearer
   status, better defaults, local-first storage, one consistent workflow.
8. Replace a component independently only when it is unsuitable, incompatible
   or legally restrictive. Record the reason in this file or in the completion
   matrix.
9. Do not change an upstream project's programming language without a clear
   technical reason.
10. No AI features for now. Do not add AI buttons or hidden AI calls.
11. Hide upstream branding; never hide upstream license obligations.
12. Test against `docs/inventory/` and update `docs/COMPLETION_MATRIX.md` only
    after the workflow is observed.

## Ownership

| Component | Owner | License treatment |
| --- | --- | --- |
| HI branding and visual design | HI | HI |
| Seven workspace interfaces | HI | HI |
| Workspace navigation and shared UI | HI | HI |
| Integration architecture and backend | HI | HI |
| HI original business logic and workflows | HI | HI |
| Reused third-party source code | Upstream project | Upstream license and notices |
| Independently developed replacements | HI | HI |

## License policy

| License family | Projects here | What HI may do | What HI must do |
| --- | --- | --- | --- |
| Permissive (MIT, Apache-2.0, BSD-2-Clause, ISC) | VS Code, .NET SDK, Gitea, JabRef, rhino3dm, Quarto, Hypothesis, Restic, draw.io, Grist, Keycloak, Node-RED, Synthea, Dynamo, IntelliJ IDEA Community, PDF.js | Import and adapt source files into HI; link or bundle as libraries; run as local engines. | Keep the copyright and license text. Add the project to `THIRD_PARTY_NOTICES.md`. Keep upstream NOTICE files where the license requires them. |
| Weak copyleft (MPL-2.0, EPL-2.0, LGPL-2.1/3.0) | Penpot, OpenMRS, OpenELIS, Syncthing, LibreOffice (MPL/LGPL files), FreeCAD (LGPL), IfcOpenShell (LGPL core) | Use as a separate service, sidecar process or dynamically used library. MPL file-level reuse is allowed. | Keep MPL/EPL files under their license and publish their source when distributed. State changes to those files. For LGPL, keep the library replaceable and do not statically link into proprietary code without checking the terms. GPL-only parts are not reused. |
| Strong copyleft (GPL-2.0/3.0, AGPL-3.0) | LibreOffice (GPL parts), ONLYOFFICE, Nextcloud, GIMP, Krita, Inkscape, Scribus, Sculta, LibreCAD, OpenEMR, Orthanc, Zotero | Use only as a separate process (CLI, sidecar) or a separately hosted service that HI talks to over a documented interface. | Do not copy, translate, link or bundle this code into HI. Keep the upstream app's own license and source offer when it is distributed. State the boundary in the notices. |

Practical boundary for this repository:

- `projects/<group>/<repo>` is a Git submodule. It stays under its own license.
- `app/src/vendor/<repo>/` is the only place for copied upstream source. Each
  folder must have the upstream license file and a short `SOURCE.md` with the
  upstream repo, pinned commit, original paths and a list of HI changes.
- `app/src/lib` and `app/src/workspaces` contain HI-owned code. Reused
  libraries from npm or Cargo stay declared in `package.json` /
  `Cargo.toml`.
- GPL/AGPL apps are only started as child processes or contacted as services.

## Reuse ledger (all 36 workspace entries)

Legend for **Mode**: **Reuse** = import or adapt source with permission;
**Library** = use as a declared dependency or local package; **Engine** =
execute the upstream binary/jar as a child process; **Sidecar** = hand a file
to the installed app; **Service** = connect to a separately hosted service;
**Replace** = HI builds its own version because reuse is unsuitable or not
allowed.

| Workspace | Project | License | Mode now | Next concrete step |
| --- | --- | --- | --- | --- |
| Office | LibreOffice | MPL-2.0 / LGPL-3.0+ files; GPL-3.0 parts | Detected sidecar (not installed here) | Add explicit file handoff and optional headless conversion when available; do not copy code or claim it is wired. |
| Office | ONLYOFFICE DocumentServer | AGPL-3.0 plus additional attribution and trademark terms in upstream `LICENSE` | Service (address and HTTP check only) | Keep external; design an open/save callback adapter only when a reachable service is available and its obligations are met. |
| Office | Grist | Apache-2.0 | Service | Connect to a user-run Grist server for relational sheets and forms; reuse eligible TS helpers only through `vendor/`. |
| Office | Nextcloud | AGPL-3.0 | Service | Use WebDAV, CalDAV and OIDC APIs from the shared service registry; no code copy. |
| Office | draw.io | Apache-2.0 | Reuse (already) | Served from the pinned submodule with the embed protocol. Keep as-is and add export actions. |
| Code | VS Code | MIT | Library (already: Monaco) | Reuse more MIT editor features from Monaco (diff editor now wired). Keep the VS Code copyright notice. |
| Code | Eclipse Theia | EPL-2.0 OR GPL-2.0 | Replace / Sidecar option | Do not copy. Offer a launch entry if the user has a Theia-based IDE. |
| Code | IntelliJ IDEA Community | Apache-2.0 | Sidecar | Launch a user-installed IDE for Java/Kotlin projects; do not embed. |
| Code | .NET SDK | MIT | Engine (already) | Add solution/project templates and build/test tasks through `dotnet` CLI. |
| Code | Gitea | MIT | Service (already) | Add repository, issue and pull-request views through the Gitea API for a configured server. |
| Design | GIMP | GPL-3.0+ | Sidecar (already) | Keep file handoff; add round-trip refresh and export presets. |
| Design | Krita | GPL-3.0+ | Sidecar (already) | Same as GIMP. |
| Design | Inkscape | GPL-3.0+ | Sidecar (already) | Same; re-pin when the source tree is available. |
| Design | Scribus | GPL-2.0+ | Sidecar (detected) | Add Scribus handoff for page-layout files. |
| Design | Penpot | MPL-2.0 | Service | Add a Penpot service entry for a user-run instance; no code copy. |
| Design | Sculta | GPL-3.0+ | Engine (already) | Keep as separate CLI process; add convert, inspect, lint and blueprint actions. |
| Architecture | LibreCAD | GPL-2.0 | Sidecar (already) | Keep DXF handoff. |
| Architecture | FreeCAD | LGPL-2.1+ | Sidecar (already) | Keep model handoff; do not link or copy its code. |
| Architecture | IfcOpenShell / Bonsai | LGPL-3.0 core; GPL-3.0 parts | Library (already: Python package) | Extend IFC inspection and authoring through the LGPL Python package; do not copy GPL parts. |
| Architecture | Dynamo | Apache-2.0 | Replace / Sidecar later | Not installed here; expose a launch entry if present. Reuse is allowed if a module becomes useful. |
| Architecture | rhino3dm | MIT | Library (already) | Add 3DM write/export and geometry edits through the Python package. |
| Research | Zotero | AGPL-3.0 | Sidecar / Service | Hand off libraries and use the local Zotero connector/API; no code copy. |
| Research | JabRef | MIT | Reuse / Sidecar | Use .bib handoff now; reuse eligible MIT logic in `vendor/` when it clearly saves work. |
| Research | PDF.js | Apache-2.0 | Library (already: pdfjs-dist) | Reuse its text layer and selection APIs for highlights and quote anchors. |
| Research | Hypothesis | BSD-2-Clause (+ MIT subcomponent) | Reuse | Import its text-quote anchoring logic into `app/src/vendor/hypothesis/` with both notices, and use it for PDF/document highlights. |
| Research | Quarto | MIT | Engine (already) | Keep CLI render. Add project/format presets. |
| Clinical | OpenEMR | GPL-3.0 | Service | Connect to a user-run training server through documented APIs; no code copy. |
| Clinical | OpenMRS | MPL-2.0 | Service | Same; module-level MPL reuse only with source and notice obligations. |
| Clinical | Synthea | Apache-2.0 | Engine (already: built jar) | Keep local generation; add exporter choices. |
| Clinical | OpenELIS Global | MPL-2.0 | Service | Service entry for a user-run lab system. |
| Clinical | Orthanc | GPL-3.0 | Service | DICOM server check; open studies through Orthanc's REST API when configured. |
| Infrastructure | Nextcloud | AGPL-3.0 | Service | Shared registry entry; API-only connectors. |
| Infrastructure | Keycloak | Apache-2.0 | Service | Use OIDC endpoints; optional SSO client in HI when configured. |
| Infrastructure | Syncthing | MPL-2.0 | Service / Engine | Use its REST API and device status from the registry. |
| Infrastructure | Node-RED | Apache-2.0 | Service / Sidecar | Run flows on a user instance; manage through its admin API. |
| Infrastructure | Restic | BSD-2-Clause | Engine (detected / backup API) | Use its CLI for repository backup and restore in the Backups tool. |

## How to add reused code

1. Check the license at the pinned commit. Write the decision in the ledger
   above if it is not already there.
2. Prefer a declared package or child process. Copy source only when a package
   or process boundary does not work.
3. Put copied files under `app/src/vendor/<repo>/` with the upstream license,
   `SOURCE.md`, and original copyright headers.
4. Add the project to `THIRD_PARTY_NOTICES.md`.
5. Integrate through HI-owned adapters in `app/src/lib` or the Rust backend so
   the UI never imports vendor code directly.
6. Keep upstream branding out of the UI. Use the project name only in notices,
   help or engine status where the user needs it.
7. Build, run the real workflow, and update `docs/COMPLETION_MATRIX.md`.
