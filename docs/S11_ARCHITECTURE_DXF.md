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

## Slice 2 — editable 2D CAD and DXF R2007 save

`app/src/lib/drawing.ts` adds an editable drawing model and import/export:
DXF LINE, LWPOLYLINE, POLYLINE, CIRCLE, ARC (as a polyline),
ELLIPSE (as a polyline), TEXT and MTEXT convert into editable HI entities.
The writer emits ASCII DXF AC1021 (R2007), INSUNITS 4 (mm), layer records and
LINE/LWPOLYLINE/CIRCLE/TEXT entities. `app/src/components/CadEditor.tsx` adds
Architecture → 2D CAD with New, add line/polyline/circle/text, layer selection,
entity selection, move/delete and Save DXF. The viewer and preview both use the
HI parser/renderer; no external CAD engine is called.

Verified: 245 tests passed; typecheck and production build passed. Manifest:
1 implemented / 93 partial / 46 planned / 7 unavailable / 6 withdrawn.

## Slice 3 — DXF plot to PDF

`app/src/lib/drawing-pdf.ts` plots the editable drawing as vector geometry on
an A4-landscape page: line, closed polyline, circle and rotated text, with
automatic aspect-preserving scale, centring, layer colour and a footer with
entity count and drawing bounds. The CAD toolbar's **Plot PDF** writes the
result beside the current `.dxf` file. This is a model-space plot only; it is
not a paper-space layout or a plot-style editor.

Verified: 246 tests passed (the new test reopens the plot with pdf-lib and
confirms one valid page), typecheck and production build passed.

## Slice 4 — dimensions and solid hatch boundaries

The DXF entity model now reads a simplified aligned `DIMENSION` (extension-line
origins plus the dimension-line offset; text override optional) and a `HATCH`
boundary polygon. Both render in the SVG viewer, plot as vector PDF geometry,
and convert to editable HI entities. Architecture → 2D CAD can add them and
writes them back as `DIMENSION`/`HATCH` records. This is deliberately not a
full dimension style engine or a pattern-hatch implementation.

Verified: 247 tests passed, including a dimension/hatch export-import
round-trip; typecheck and production build passed.

## Slice 5 — block definitions and INSERT expansion

The parser now retains the BLOCKS section. `INSERT` records keep their target
name, insertion point, X/Y scale and rotation. Rendering, extents and editable
import expand nested block definitions through a bounded transform pipeline
(base-point removal, scale, rotation, translation; unknown/cyclic references
remain markers, depth cap 8). Geometry is still editable after import, but the
current CAD writer flattens imports rather than writing block definitions.

Verified: 248 tests passed, including block scale/rotation/translation and
extent checks; typecheck and production build passed.

## Slice 6 — block-preserving editable model and DXF save

Imported BLOCKS now become `DrawingBlock` records and top-level `INSERT`
references become editable `insert` entities. The CAD surface moves/deletes an
insert as a whole. `writeDxf` emits a BLOCKS section (base point plus child
entities) and INSERT records with X/Y scale and rotation; PDF plotting flattens
a copy for page layout. Block editing, attributes, and arrays remain out of
scope.

Verified: 249 tests passed, including block import → move → DXF save →
re-parse round-trip; typecheck and production build passed.

## Remaining S11 work

HI drawing kernel, layers/blocks/dimensions/hatches/modify tools, layouts and
plot, DXF write/plot, and 3DM read/write editing remain. The next S11 slice
should add DXF entity creation and R2007 save, or the HI-owned 3DM codec.

## Slice 7 - 2D CAD geometry kernel and command bar (AR-1)

**Status:** AR-1 moved from planned to PARTIAL.

`app/src/lib/cad-geometry.ts` is the HI 2D geometry kernel used by the CAD
surface:

- coordinate entry: absolute `x,y`, relative `@dx,dy`, absolute polar
  `dist<angle`, relative polar `@dist<angle`;
- ortho and 15-degree polar tracking constraints;
- grid snapping and object snaps for endpoint, midpoint, centre and segment
  intersections within a 1.5 mm tolerance;
- constructors: 2-point diameter circle, 3-point circle, 3-point arc (as
  polyline), regular inscribed/circumscribed polygon, parallel line offset,
  perpendicular through a point, angle bisector and line/line intersection.

`CadEditor` now has a command bar accepting the coordinate entry forms, a snap
toolbar (object snap, ortho, polar, grid snap with configurable grid size) and
new constructors: circle (centre+radius, 2-point, 3-point), 3-point arc,
polygon and parallel line.

### Verification

- `app/tests/cad-geometry.test.ts`: coordinate entry, ortho/polar projection,
  intersection/offset/perpendicular/bisector, circle/arc/polygon construction and
  object-snap kinds.
- Full suite: 306 tests passed; typecheck and production build passed.
- Remaining: on-canvas cursor drawing, constrained line tools (angle,
  horizontal, vertical, tangent, perpendicular), arc-segment polylines,
  splines, construction lines, ellipse tools, hatch boundary detection and
  custom patterns, fillet/trim/extend, full R12-2018 DXF coverage, dynamic
  input.

## Slice 8 - Layers and blocks panel (AR-2)

**Status:** AR-2 moved from planned to PARTIAL.

`app/src/lib/drawing.ts` gained layer and block operations:

- `addLayer`, `setLayerColor`, `setLayerVisible`, `renameLayer` (renames
  entity references, refuses layer 0 and collisions) and `deleteLayer`
  (moves its entities to layer 0);
- layer visibility is written as the frozen flag (group 70 bit 1) and read
  back by the DXF parser;
- `defineBlock` moves selected entities into a block definition and
  `insertBlock` adds an INSERT reference with scale and rotation.

`CadEditor` now has a layer panel (add, colour index, visibility checkbox,
rename, delete) that hides invisible layers in the preview, and a block panel
(create from the selected entity, choose a block, insertion point, insert).

### Verification

- `app/tests/drawing.test.ts`: layer add/colour/hide/rename/delete, frozen
  flag round-trip, block definition/insert and BLOCK/INSERT DXF round-trip.
- `tsc --noEmit` and the full test suite pass.
- Remaining: linetypes/lineweights/lock, dimension styles and other dimension
  types, pattern hatches and boundary detection, block attributes, redefine
  and the block library panel.

## Slice 9 - Modify tools (AR-3)

**Status:** AR-3 moved from planned to PARTIAL.

`app/src/lib/cad-modify.ts` provides HI-owned entity transformations:

- `rotateEntity`, `scaleEntity`, `mirrorEntity` and `offsetEntity`
  (line, circle and mitred polyline);
- `arrayEntity` for rectangular arrays;
- `trimLine` (pick the side to remove) and `filletLines` (tangent arc
  construction between two lines).

`CadEditor` exposes rotate, scale, mirror, offset, rectangular array and trim
controls for the selected entity; coordinates accept the CAD entry forms.

### Verification

- `app/tests/cad-modify.test.ts`: transforms, offsets, arrays, trim and fillet.
- `tsc --noEmit` and the full test suite pass.
- Remaining: copy toggles, stretch, extend, break/join, chamfer, in-canvas
  fillet, polar arrays, explode, reference scaling, arc/polyline trim and the
  per-drawing undo stack.

## Slice 10 - Paper space layouts, viewports and plotting (AR-4)

**Status:** AR-4 moved from planned to PARTIAL.

- `app/src/lib/cad-layout.ts`: paper sizes and orientation, layout create/rename/
  delete, viewports with paper position, size, model centre, plot scale
  denominator, scale lock and per-viewport layer override, fit to drawing.
- `plotLayoutPdf` in `app/src/lib/drawing-pdf.ts` writes one PDF page at the
  paper size, clipping each viewport to its frame and mapping the model at the
  viewport scale; greyscale option and hidden layers are supported.
- `CadEditor` shows layout tabs, paper/orientation selectors, viewport
  add/fit/remove controls, Plot layout PDF and Export SVG from the model view.

### Verification

- `app/tests/cad-layout.test.ts`: layout lifecycle, paper sizes, viewport
  validation and model rectangle, scale parsing, fit behaviour, layer override
  and a PDF page-size/plot check.
- Full suite 325 tests pass, `tsc --noEmit` passes.
- Remaining: layout persistence (DXF/project), annotation scaling, viewport
  layer editor UI, plot window selection and paper-space SVG.

## Slice 11 - Hatch patterns (AR-2)

`app/src/lib/cad-hatch.ts` generates hatch pattern lines clipped to a boundary
polygon by the even-odd rule: SOLID (no lines), ANSI31 (45 degree family),
ANSI37 (cross family), GRID (horizontal/vertical) and DOTS. Every pattern takes
an angle (degrees) and a scale multiplier.

- `renderDxfSvg` draws patterned hatches as line paths inside the boundary.
- `drawEntity` in the PDF plotter draws the same pattern lines.
- The HATCH entity writes group 2 (pattern), 52 (angle), 41 (scale) and the
  solid/pattern flags, and the parser reads them back.
- `CadEditor` hatch controls expose pattern, scale and angle when adding a hatch.

### Verification

- `app/tests/cad-hatch.test.ts`: solid, ANSI31 containment and angle, angle and
  scale changes, ANSI37/GRID/DOTS, DXF round-trip and SVG render.
- Full suite passes; `tsc --noEmit` passes.
- Remaining: boundary detection/associative hatch, hatch preview in DXF import
  from other CAD tools, custom pattern definition files.

## Slice 12 - Dimension styles (AR-2)

`app/src/lib/cad-dimension.ts` holds the HI dimension style model:

- precision 0-8, unit formats decimal, architectural, engineering,
  scientific and fractional, symmetric tolerance, alternate units;
- `formatDimensionBase` / `formatDimensionLabel` produce the measurement text
  (millimetres by default, imperial conversions for the imperial formats).

`drawing.ts` stores `dimStyles` (STANDARD plus named styles) and the current
style; `addDimStyle`, `setDimStyle`, `setCurrentDimStyle` mutate them. Dimension
entities carry a `dimStyle` name, written as DXF group 3, and a DIMSTYLE table
is written with arrow, text, precision, unit-format and tolerance codes. The
measured label is written as the dimension text when no override is present.

`CadEditor` dimension controls expose the style selector, precision, unit
format, tolerance, alternate units and a new-style field.

### Verification

- `app/tests/cad-dimension.test.ts`: decimal/scientific precision, imperial
  formats, tolerance and alternate labels, normalisation clamps, DIMSTYLE table
  and DXF round-trip, explicit text override.
- Full suite passes; `tsc --noEmit` passes.
- Remaining: associative dimensions and other dimension kinds (radial, angular,
  ordinate, chain, baseline), arrowhead styles, leader text.

## Slice 13 - Paper-space persistence, plot window and SVG

- `cad-layout.ts`: `plotWindow` on a layout plus `plotWindowRect` (intersection
  of the plot window with the viewport model rectangle), `viewportPaperRect`
  (the paper-space box actually plotted) and HI-owned persistence
  `serializeLayouts` / `parseLayouts` (format `hi-layouts` v1, with validation
  and sanitizing of restored values).
- `plotLayoutPdf` clips each viewport to its paper-space plot rectangle, so the
  plot window trims the plotted model content.
- `cad-layout-svg.ts` renders paper space to SVG: each viewport is a nested SVG
  positioned at its paper rectangle with a viewBox in the padded DXF coordinate
  space, so viewport frames clip their content at the plot scale; viewport
  layer overrides hide layers, and a dashed rectangle marks the plot window.
- `CadEditor`: Save layouts / Load layouts (`.layouts.json` beside the DXF),
  Layout SVG export, per-viewport visible-layer input and plot-window controls
  (use drawing extents / clear).
- Tests: `app/tests/cad-layout.test.ts` now has 9 tests (plot window geometry,
  persistence round-trip and sanitizing, paper-space SVG output).
