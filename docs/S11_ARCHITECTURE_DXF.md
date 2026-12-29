# S11 — Architecture DXF Viewer (Slice 1)

Branch: `freepi/s10-design-vector` continues into S11 from the S10 checkpoint.

## Implemented

`app/src/lib/dxf.ts` is an HI-owned ASCII DXF group-code parser. It reads the
header version and `INSUNITS`, the layer table (name, ACI colour, linetype,
visibility), and entity records. It reports per-type counts, unsupported types
and calculated extents.

The SVG renderer handles LINE, CIRCLE, ARC, ELLIPSE, LWPOLYLINE, POLYLINE,
SPLINE (as a control-point chain), TEXT, MTEXT, POINT, SOLID, FACE3D and INSERT
markers. Layer visibility is honoured. Text is XML-escaped and user text is not
injected as markup.

`app/src/components/DxfViewer.tsx` adds Architecture → DXF viewer with a file
chooser, version/unit/extent summary, layer visibility checkboxes, entity
counts, an SVG canvas and a selectable entity list with basic properties.

## AR-10 — PARTIAL

The viewer counts HATCH, LEADER, DIMENSION and VIEWPORT entities but does not
render them. Blocks and arrays are not expanded, SPLINE curves are shown as
point chains, and HATCH fills are not rendered. Binary DXB, DXF writing and DXF
plot-to-PDF are not implemented. This slice therefore satisfies parsing,
layer/visibility, count, extents, unit detection, SVG display and basic
inspection, but not the full AR-10 capability.

## Verified

- `npm test` — 242 passed, 0 failed (including 3 DXF tests).
- `npx tsc --noEmit` — passed.
- `cargo check` — passed earlier in the same sprint (three pre-existing
  `vault.rs` dead-code warnings).
- `npm run build` — passed.
- `python scripts/generate_capability_manifest.py` — 153 IDs: 1 implemented,
  93 partial, 46 planned, 7 unavailable, 6 withdrawn.
- `python scripts/verify_specs.py` — all structural checks passed.

## Remaining S11 work

HI drawing kernel, layers/blocks/dimensions/hatches/modify tools, layouts and
plot, DXF write/plot, and 3DM read/write editing remain. The next S11 slice
should add DXF entity creation and R2007 save, or the HI-owned 3DM codec.
