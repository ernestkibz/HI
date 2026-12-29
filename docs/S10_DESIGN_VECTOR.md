# S10 — Design Vector (Slice 1)

Branch: `freepi/s10-design-vector`

## Implemented

- HI-owned vector model in `app/src/lib/vector.ts`: editable cubic Bezier nodes
  with in/out handles, rectangles, ellipses, text and compound paths.
- Design → Vector editor in `app/src/components/VectorEditor.tsx`.
- Pen tool: click for straight anchors, drag for symmetric Bezier handles,
  rubber-band preview, click the first anchor to close, finish-as-open action.
- Node editing: select and drag nodes, insert a midpoint (exact de Casteljau
  split), delete, cusp/symmetric conversion, close/open and reverse direction.
- Rectangle and ellipse drawing by drag; editable text objects; style controls.
- Boolean union, difference, intersection and exclusion for exactly two
  axis-aligned rectangles; the pair becomes one compound path object.
- SVG export to the Design workspace and SVG import of HI-supported elements.
- Selections, selected-object bounds, pointer hit-testing and an object list.

## Slice 2 — Page layout and PDF export (DS-12; PARTIAL)

`app/src/lib/layout.ts` adds a multi-page A3/A4/Letter layout model, page and
frame constructors, linked text flow with measured line wrapping, overflow
preflight and an SVG page preview. `app/src/components/LayoutEditor.tsx` exposes
the Design → Layout surface with page thumbnails, add/delete/reorder, a master
brand and page number, linked-frame controls, editable story, preflight results,
layout JSON save/load and PDF export.

`app/src/lib/layout-pdf.ts` uses pdf-lib for PDF serialisation, embeds a subset of
the bundled DejaVu Sans font, and in PDF/X-3 mode writes the sRGB OutputIntent
with ICC profile, PDF/X metadata, TrimBox/BleedBox and crop marks. PDF/X
conformance is not certified here; verify with an external preflight tool.

## Slice 3 — Interface design components (DS-13; PARTIAL)

`app/src/lib/interface-design.ts` models device presets, components, state
variants, instances, overrides and copyable CSS. `InterfaceDesignEditor.tsx`
provides the Design → Interface canvas. The default Button component has
default, hover and disabled variants; two or more instances can be placed
with independent states. Custom variant states, component creation and fill/text
overrides are available. Prototype playback, token sets, constraints, nested
frames and auto-layout remain unimplemented.

## Slice 4 — HI solid modeller (DS-15; PARTIAL)

`app/src/lib/solid.ts` builds an indexed mesh for a 100×50×20 mm box with four
corner cylinders of r=5 mm removed, checks edge manifoldness and shells, and
computes signed volume, surface area and bounds. It writes GLB 2.0, converts
GLB bytes to binary STL, and generates a top/front/side blueprint SVG.
`SolidModelEditor.tsx` exposes live parameters, an isometric canvas preview and
saves PNG/GLB/STL/SVG into the Design workspace. The modeller is a constrained
plate builder, not yet the full declarative CSG studio described by DS-15.

## Slice 5 — Penpot external connector (DS-16; PARTIAL)

`app/src/lib/penpot.ts` adds a purpose-built client for the documented Penpot
HTTP methods: teams, project listing, project files, file creation and
multipart SVG/PNG media upload. `PenpotPanel.tsx` exposes the connector under
Design → Penpot. The install URL is validated as HTTP(S) and the access token is
kept in component state for the current session only. The UI lists teams,
projects and files, creates a file, uploads a Design-workspace SVG/PNG, and
opens the chosen project in the system browser with an explicit external-service
label. HI does not embed or load a Penpot editor and does not call Penpot for
HI rendering or conversion.

The native bridge now supports an optional base64 binary request body for media
uploads, plus a validated `open_external_url` command. Tests cover URL
normalisation, authorisation headers, request shapes, file creation, upload
multipart fields and external labelling. No live Penpot instance was
available, so authentication, permissions, server-version compatibility and
actual upload responses remain unverified.

## Verified

- `npm test` — 239 passed, 0 failed (including 6 vector, 4 layout/PDF, 4 interface, 4 solid and 5 Penpot tests).
- `npx tsc --noEmit` — passed.
- `cargo check` — passed (three pre-existing `vault.rs` dead-code warnings).
- `npm run build` — passed.
- `python scripts/generate_capability_manifest.py` — 153 IDs: 1 implemented,
  92 partial, 47 planned, 7 unavailable, 6 withdrawn.
- `python scripts/verify_specs.py` — all structural checks passed.

## Capability status

- **DS-9 PARTIAL** — editable Bezier paths, pen/node tools and SVG path
  serialisation. General path booleans, simplify/smooth, break/join,
  stroke-to-path and Architecture overlay use remain.
- **DS-10 PARTIAL** — rectangle/ellipse and editable point text. Polygon, star,
  spiral, connector, 3D box, arcs, text-on-path, area text and advanced
  typography remain.
- **DS-11 PARTIAL** — rectangle boolean operations with exact area tests.
  General curved-path booleans, gradients, filters, groups, clipping, masks and
  ordering remain.

## Not yet implemented

The following S10 work remains: full desktop-publishing coverage for DS-12
(image/shape frames, full master editing, paragraph/character styles, colour
and spot management, additional exports), interface design
components/variants/tokens/prototype/inspect (DS-13), further Penpot
compatibility checks and download/import support (DS-16), and a real solid
modeller with subdivision, lighting and mesh export (DS-15).
