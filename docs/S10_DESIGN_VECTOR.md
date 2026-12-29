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

## Verified

- `npm test` — 222 passed, 0 failed (including 6 vector engine tests).
- `npx tsc --noEmit` — passed.
- `npm run build` — passed.
- `python scripts/generate_capability_manifest.py` — 153 IDs: 1 implemented,
  88 partial, 50 planned, 8 unavailable, 6 withdrawn.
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

The following S10 work remains: page layout and PDF/X export (DS-12), interface
design components/variants/tokens/prototype/inspect (DS-13), an optional
external-browser-only Penpot connector (DS-16), and a real solid modeller with
subdivision, lighting and mesh export (DS-15).
