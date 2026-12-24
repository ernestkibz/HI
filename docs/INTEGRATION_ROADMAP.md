# HI Reference Repository Disposition

**Status:** Reconciled to the independent-engineering strategy. Replaces the previous integration roadmap.  
**Owner:** HI lead engineering agent.  
**Approval:** Product owner.  
**Scope:** What HI does with each of the 35 reference repositories.  
**Normative rule:** Reference repositories are functional and workflow references only. No code, binary, library, module, engine, embedded UI, or sidecar is used to deliver an HI capability (REQ 3, `docs/STRATEGY.md`).

## Disposition types

| Disposition | Meaning |
| --- | --- |
| **Reference only** | Studied for required workflows, formats, conventions, and edge cases. No runtime use. |
| **Optional user tool** | A user may have the application installed. HI may offer a clearly labelled "Open in ..." external action (REQ 3.3). It is never required, never bundled, and never delivers an HI capability. |
| **Optional service** | An optional external server the user may configure. Connectors use documented APIs. The service UI opens in the system browser and is labelled external. No local capability depends on it. |

No repository is used as a library, engine, embedded editor, or sidecar delivery route.

## Repository disposition (35 unique repositories)

| Workspace | Repository | Disposition | Notes |
| --- | --- | --- | --- |
| Office | LibreOffice | Reference only; optional user tool | No UNO, no headless conversion, no bundled code |
| Office | ONLYOFFICE DocumentServer | Reference only; optional service | External browser link for collaboration only; no embedded editor |
| Office | Grist | Reference only; optional service | External data exchange only; HI relational engine is OF-27..29 |
| Office / Shared Infrastructure | Nextcloud | Reference only; optional service | Optional WebDAV/CalDAV/CardDAV connector only |
| Office | draw.io | Reference only | `.drawio` import as migration only; HI diagram engine is OF-25/26 |
| Code | VS Code / Monaco | Reference only | HI-owned editor component; Monaco is prohibited |
| Code | Eclipse Theia | Reference only | Architecture study only; no runtime use |
| Code | IntelliJ IDEA Community | Reference only; optional user tool | External launch convenience only |
| Code | .NET SDK | Reference only; optional user toolchain | User-installed `dotnet` for the user's own projects; HI works without it |
| Code | Gitea | Reference only; optional service | Optional REST connector only |
| Design | GIMP | Reference only; optional user tool | External launch convenience only |
| Design | Krita | Reference only; optional user tool | External launch convenience only |
| Design | Inkscape | Reference only; optional user tool | External launch convenience only; pinned checkout incomplete |
| Design | Scribus | Reference only; optional user tool | External launch convenience only |
| Design | Penpot | Reference only; optional service | External browser or file exchange only; no embedded editor |
| Design | Sculta | Reference only; optional user tool | External launch convenience only; HI solid modeller is DS-15 |
| Architecture Drawing | LibreCAD | Reference only; optional user tool | External launch convenience only |
| Architecture Drawing | FreeCAD | Reference only; optional user tool | External launch convenience only |
| Architecture Drawing | IfcOpenShell / Bonsai | Reference only | HI-owned IFC STEP parser/writer; IfcOpenShell is prohibited |
| Architecture Drawing | Dynamo | Reference only | HI node graph engine is AR-12 |
| Architecture Drawing | rhino3dm | Reference only | HI-owned 3DM codec; rhino3dm is prohibited |
| Research | Zotero | Reference only; optional user tool | External launch convenience only |
| Research | JabRef | Reference only; optional user tool | External launch convenience only |
| Research | PDF.js | Reference only | HI-owned PDF engine; PDF.js/pdfjs-dist is prohibited |
| Research | Hypothesis | Reference only | Anchoring concepts only; HI annotation engine is RS-11 |
| Research | Quarto | Reference only | HI document renderer is RS-8; no Quarto CLI dependency |
| Clinical | OpenEMR | Reference only | No service or code dependency |
| Clinical | OpenMRS | Reference only | No service or code dependency |
| Clinical | Synthea | Reference only | HI synthetic generator is CL-1; no Synthea jar |
| Clinical | OpenELIS Global | Reference only | No service or code dependency |
| Clinical | Orthanc | Reference only; optional service | Optional external metadata link only; HI DICOM viewer is CL-14 |
| Shared Infrastructure | Keycloak | Reference only; optional service | Optional OIDC federation only; local accounts work offline |
| Shared Infrastructure | Syncthing | Reference only; optional service | Optional sync status/provider connector only; clinical excluded |
| Shared Infrastructure | Node-RED | Reference only; optional service | Optional external connector; HI automation engine is SI-8 |
| Shared Infrastructure | Restic | Reference only | HI backup engine is SI-3/SI-9; no Restic binary |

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
| Sidecar editing (GIMP/Krita/Inkscape/Scribus/LibreCAD/FreeCAD) | DS-1..DS-16, AR-1..AR-16 HI-owned surfaces |
| Service-hosted editors (ONLYOFFICE/Penpot/Grist) | OF-1..OF-29, DS-13 HI-owned surfaces; services optional only |
| Restic CLI | SI-3/SI-9 HI backup engine |
| Node-RED flow execution | SI-8 HI automation rule engine and visual flow editor |
| Quarto/Pandoc | RS-8 HI renderer with general-purpose math/Markdown libraries |

## Rules for optional tools and services

- An optional user tool is detected by preflight and shown only in file context menus or settings.
- No acceptance test for an HI capability may require an optional tool or service to be installed.
- No service receives clinical data by default. Clinical connectors are denied until the PHI gate and a reviewed data-flow policy allow them.
- Optional services never appear as HI editing surfaces. A third-party UI opens in the system browser and is labelled external.
- No optional tool is bundled, copied, or invoked to generate HI output.
