# HI Reference Repository Disposition

**Status:** Reconciled to the independent-engineering strategy. Replaces the previous integration roadmap.
**Owner:** HI lead engineering agent.
**Approval:** Product owner.
**Scope:** What HI does with each of the 35 reference repositories.
**Normative rule:** Reference repositories are functional and workflow references only. No code, binary, library, module, engine, embedded UI, or sidecar is used to deliver an HI capability (REQ 3, `docs/STRATEGY.md`). HI provides no "Open in [App]" handoff actions for third-party professional applications. All HI professional editing happens inside HI-owned surfaces. Third-party service UIs open only in the system browser and are labelled external; a service's conversion engine is not used to deliver HI capabilities.

## Disposition types

| Disposition | Meaning |
| --- | --- |
| **Reference only** | Studied for required workflows, formats, conventions, and edge cases. No runtime use and no application handoff. |
| **Optional developer toolchain** | A general-purpose user-installed tool used only for the user's own projects, such as a compiler, `.NET SDK`, `git`, language server, debug adapter, or test framework. It is never bundled and never delivers an HI capability. |
| **Optional external service** | An optional external server the user may configure. Connectors use documented APIs for external collaboration or file/data exchange only. Any third-party UI opens in the system browser and is labelled external; no service editor is embedded and no service conversion/processing engine delivers an HI capability. |

No repository is used as a library, engine, embedded editor, sidecar delivery route, or external application handoff.

## Repository disposition (35 unique repositories)

| Workspace | Repository | Disposition | Notes |
| --- | --- | --- | --- |
| Office | LibreOffice | Reference only | No UNO, no headless conversion, no bundled code, no "Open in LibreOffice" action |
| Office | ONLYOFFICE DocumentServer | Reference only; optional external service | System-browser link for optional collaboration only; no embedded editor, no conversion API use |
| Office | Grist | Reference only; optional external service | External CSV/file exchange only; no embedded editor; HI relational engine is OF-27..29 |
| Office / Shared Infrastructure | Nextcloud | Reference only; optional external service | Optional WebDAV/CalDAV/CardDAV connector only; service UI external |
| Office | draw.io | Reference only | `.drawio` import as migration only; HI diagram engine is OF-25/26 |
| Code | VS Code / Monaco | Reference only | HI-owned editor component; Monaco is prohibited |
| Code | Eclipse Theia | Reference only | Architecture study only; no runtime use |
| Code | IntelliJ IDEA Community | Reference only | No "Open in IntelliJ" action; HI Code surfaces are native |
| Code | .NET SDK | Reference only; optional developer toolchain | User-installed `dotnet` for the user's own projects; HI works without it |
| Code | Gitea | Reference only; optional external service | Optional REST connector only; service UI external |
| Design | GIMP | Reference only | No "Open in GIMP" action |
| Design | Krita | Reference only | No "Open in Krita" action |
| Design | Inkscape | Reference only | No "Open in Inkscape" action; pinned checkout incomplete |
| Design | Scribus | Reference only | No "Open in Scribus" action |
| Design | Penpot | Reference only; optional external service | System-browser link and SVG/PNG exchange only; no embedded editor, no Penpot rendering/conversion engine |
| Design | Sculta | Reference only | No external Sculta action; HI solid modeller is DS-15 |
| Architecture Drawing | LibreCAD | Reference only | No "Open in LibreCAD" action |
| Architecture Drawing | FreeCAD | Reference only | No "Open in FreeCAD" action |
| Architecture Drawing | IfcOpenShell / Bonsai | Reference only | HI-owned IFC STEP parser/writer; IfcOpenShell is prohibited |
| Architecture Drawing | Dynamo | Reference only | HI node graph engine is AR-12 |
| Architecture Drawing | rhino3dm | Reference only | HI-owned 3DM codec; rhino3dm is prohibited |
| Research | Zotero | Reference only | No "Open in Zotero" action |
| Research | JabRef | Reference only | No "Open in JabRef" action |
| Research | PDF.js | Reference only | HI-owned PDF engine; PDF.js/pdfjs-dist is prohibited |
| Research | Hypothesis | Reference only | Anchoring concepts only; HI annotation engine is RS-11; no source copying |
| Research | Quarto | Reference only | HI document renderer is RS-8; no Quarto CLI dependency |
| Clinical | OpenEMR | Reference only | No service or code dependency |
| Clinical | OpenMRS | Reference only | No service or code dependency |
| Clinical | Synthea | Reference only | HI synthetic generator is CL-1; no Synthea jar |
| Clinical | OpenELIS Global | Reference only | No service or code dependency |
| Clinical | Orthanc | Reference only; optional external service | Optional external metadata link only; HI DICOM viewer is CL-14 |
| Shared Infrastructure | Keycloak | Reference only; optional external service | Optional OIDC federation only; local accounts work offline; service UI external |
| Shared Infrastructure | Syncthing | Reference only; optional external service | Optional sync status/provider connector only; clinical excluded; service UI external |
| Shared Infrastructure | Node-RED | Reference only; optional external service | Optional external connector whose editor opens in the system browser only; HI automation engine is SI-8 |
| Shared Infrastructure | Restic | Reference only | HI backup engine is SI-3/SI-9; no Restic binary or CLI |

Nextcloud appears once in the unique repository count and serves two workspaces.

## What replaces each former integration route

| Former route | Replacement HI capability |
| --- | --- |
| draw.io embedded webapp | OF-25/OF-26 HI diagram engine |
| Monaco editor | CD-1..CD-6 HI editor component |
| PDF.js rendering | OF-22, RS-4, GTR-01 HI PDF engine |
| IfcOpenShell parsing | AR-5..AR-8, AR-14 HI STEP parser/writer |
| rhino3dm 3DM codec | AR-9 HI 3DM reader/writer |
| Synthea jar | CL-1 HI clinical population simulation engine |
| Quarto CLI rendering | RS-8 HI document renderer |
| Sculta CLI generation | DS-15 HI solid modeller |
| Sidecar editing (GIMP/Krita/Inkscape/Scribus/LibreCAD/FreeCAD) | DS-1..DS-16, AR-1..AR-16 HI-owned surfaces; no application handoff |
| Service-hosted editors (ONLYOFFICE/Penpot/Grist) | OF-1..OF-29, DS-13 HI-owned surfaces; optional services are external system-browser links only, with no embedded editors or service conversion engines |
| Restic CLI | SI-3/SI-9 HI backup engine |
| Node-RED flow execution | SI-8 HI automation rule engine and visual flow editor |
| Quarto/Pandoc | RS-8 HI renderer with general-purpose math/Markdown libraries |

## Rules for optional external services and developer toolchains

- HI provides no external application handoff actions ("Open in LibreOffice", "Open in GIMP", "Open in Krita", "Open in Inkscape", "Open in Scribus", "Open in IntelliJ", "Open in LibreCAD", "Open in FreeCAD", "Open in Zotero", "Open in JabRef", or similar) in its interface or roadmap. Withdrawn inventory IDs OF-35, CD-15, DS-17, DS-18, AR-13, and RS-12 define no product interface.
- A general-purpose developer toolchain is detected by preflight and used only when the user runs their own project task. It never delivers an HI capability.
- No acceptance test for an HI capability may require an optional toolchain or service to be installed.
- No service receives clinical data by default. Clinical connectors are denied until the PHI gate and a reviewed data-flow policy allow them.
- Optional services never appear as HI editing surfaces. A third-party service UI opens in the system browser and is labelled external.
- No optional service conversion, rendering, formatting, or content engine is used to deliver an HI capability.
- No optional tool is bundled, copied, or invoked to generate HI output.
