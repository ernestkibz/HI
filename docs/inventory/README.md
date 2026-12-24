# HI Functional Reference Inventory

**Status:** Research notes on reference-repository behaviour. Not a capability
contract.  
**Owner:** HI lead engineering agent.  
**Scope:** Describes what each of the 35 reference projects can do, to inform
HI's own requirements.  
**Authoritative capability list:** `.kiro/specs/hi-unified-ecosystem/FEATURE_INVENTORY.md`.

This folder records the feature baseline observed from the reference
repositories. It is study material only. HI does not reuse upstream code,
binaries, libraries, engines, or user interfaces (see
[`../STRATEGY.md`](../STRATEGY.md) and `requirements.md` Requirement 3).

## Method

1. Each repository was studied from its own documentation (README, manual,
   format and shortcut references) in the pinned submodule, plus the public
   Sculta repository. Nothing in this inventory is copied source; it describes
   visible behaviour and accepted files.
2. Every application is split into the same six lenses: capabilities, editing
   operations and workflows, file formats, shortcuts and configuration, edge
   cases and limits, and the HI rebuild target.
3. Capabilities are ranked for rebuild order: P0 daily core, P1 advanced
   professional, P2 specialist, P3 niche.
4. A capability is not complete until it passes its acceptance test in the
   authoritative `FEATURE_INVENTORY.md` and is verified in the packaged
   desktop build. An entry here is a requirement input, not a completion claim.
5. The HI rebuild target for P2/P3 capabilities is an original HI workflow. A
   sidecar or service is never the implementation of a professional capability.

## Scope and counts

| Environment | Reference projects | Notes file |
| --- | --- | --- |
| Office | LibreOffice, ONLYOFFICE DocumentServer, Grist, Nextcloud (shared), draw.io | [office.md](office.md) |
| Code | VS Code, Eclipse Theia, IntelliJ IDEA Community, .NET SDK, Gitea | [code.md](code.md) |
| Design | GIMP, Krita, Inkscape, Scribus, Penpot, Sculta | [design.md](design.md) |
| Architecture Drawing | LibreCAD, FreeCAD, IfcOpenShell/Bonsai, Dynamo, rhino3dm | [architecture-drawing.md](architecture-drawing.md) |
| Research | Zotero, JabRef, PDF.js, Hypothesis, Quarto | [research.md](research.md) |
| Clinical (synthetic training only) | OpenEMR, OpenMRS, Synthea, OpenELIS Global, Orthanc | [clinical.md](clinical.md) |
| Shared Infrastructure | Nextcloud (shared), Keycloak, Syncthing, Node-RED, Restic | [shared-infrastructure.md](shared-infrastructure.md) |

Totals: 36 workspace entries, 35 unique repositories (Nextcloud counted once).

## HI development rules

- **No reuse:** no reference-repository source, binary, library, or engine is
  copied, linked, bundled, embedded, or required.
- **HI interface:** all screens are Folio/HI-owned. Upstream names appear only
  in reference notes and legal notices; HI provides no launch action or menu
  entry for any reference application.
- **Capability parity first:** deliver the user-visible operation with HI-owned
  implementation and workflow improvements.
- **Format registry:** every format in this inventory has a reader, writer, or
  explicit unsupported state in HI.
- **Test against the inventory:** each capability is verified through its
  inventory acceptance test before it is marked complete.
- **No sidecar delivery:** optional external applications are reference study
  only; HI provides no launch action or handoff for them, and no sidecar or
  service ever implements a professional capability.
- **No AI:** no AI capability in any environment or reference-derived workflow.

## Next work

The authoritative capability list, acceptance tests, and limitations are in
`.kiro/specs/hi-unified-ecosystem/FEATURE_INVENTORY.md`. Delivery order is in
[`../SPRINT_ROADMAP.md`](../SPRINT_ROADMAP.md).
