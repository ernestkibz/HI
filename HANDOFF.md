# HI Handoff — Unified Professional Workspace Integration

## Checkpoint (2026-12-29) — Workspace UI upgrade, increment 1 (Design + Architecture)

- **Audit:** `docs/WORKSPACE_UI_AUDIT.md` records the six-workspace baseline review
  and the upgrade log. Before screenshots are in `docs/screenshots/ui-upgrade/`.
- **New workbench primitives:** `app/src/components/Workbench.tsx`
  (`usePersistedSize` under `hi.workbench.v1.<key>`, accessible `PaneResizer`
  with pointer drag, arrow keys, Home/End and reset) and
  `app/src/styles/workbench.css` (library / stage / inspector grammar, stage
  toolbar and status bar, checkerboard viewport, framed empty states).
- **Design:** assets view is now a three-pane studio — filterable asset library
  (resizable, listbox keyboard navigation), central preview stage with zoom
  controls and status bar, resizable inspector with palette and colour library.
  File sidebar is resizable; all widths persist. Removed stale "Design engines —
  planned" sidecar and mojibake labels.
- **Architecture Drawing:** Model review has an IFC / Mesh segmented viewport
  switch with one framed viewport; IFC and mesh viewers get framed empty states;
  project panel is resizable and persistent. Module strip no longer shows a
  horizontal scrollbar.
- **Verification:** browser preview 1440×900 with before/after screenshots;
  keyboard resizer test moved the library 264 → 296 px and persisted
  `hi.workbench.v1.design.library = 296`; `tsc --noEmit` clean; 372 frontend
  tests passed; production build passed. Native Tauri window not verified
  (WebView2 fails here), so no native claim is made.
- **Next:** apply the same workbench grammar to Office, Code, Research and
  Clinical, then run a native desktop pass where WebView2 starts.

### Increment 2 (same day): Office, Code, Research, Clinical sidebars

- The file/project/cohort sidebar in all four workspaces is now resizable and
  persisted (`hi.workbench.v1.{office,code,research,clinical}.sidebar`), reusing
  `PaneResizer` exactly as Design and Architecture do.
- Code's empty editor state gained an **Open folder** action wired to the same
  folder picker as the explorer toolbar.
- Browser-preview after screenshots for the four are stored alongside the
  before screenshots. `tsc --noEmit` clean; production build and frontend tests
  re-run after the change.
- These four still need deeper surface work (start surfaces, inspectors, status
  bars) — the centred empty states remain the visible weakness.

### Increment 3 (same day): Office and Research start surfaces

- Office · Documents now opens on a start surface: the real built-in template
  gallery (selectable, applied to DOCX/ODT creation), create actions, and this
  workspace's documents with click-to-open.
- Research · Writing uses the same start surface (New note + note list).
- Shared styles in `app/src/styles/workbench.css`; screenshots
  `office-start.png`, `research-writing-start.png`.
- `tsc --noEmit` clean; 372 frontend tests pass; build succeeds.

### Increment 4 (same day): Code status bar and layout reset command

- Code's editor status bar now shows file name, language, cursor position, line
  count and Saved/Unsaved with the project path on the right.
- Command palette → Panels → **Reset workspace panel layout** clears
  `hi.workbench.v1.*` and reloads, restoring every default panel width.
- Screenshot `docs/screenshots/ui-upgrade/code-editor-status.png`; `tsc --noEmit`
  clean; frontend tests pass; palette entry verified in the browser preview.

### Increment 5 (same day): Clinical cohort surface and Office Sheets

- Clinical's empty cohort state is now a start surface: synthetic-only notice,
  three load steps, the seven CSV files the loader reads, and a working
  **Reload cohort** action; the sidebar generator note is condensed.
- `SpreadsheetEditor`'s empty state (the one Office actually renders) is a start
  surface with new/import actions and a workspace sheet list. The unused
  `SheetsTool` in Office.tsx was left as is.
- Screenshots `clinical-cohort-start.png`, `office-sheets-start.png`; tests and
  `tsc` clean.

### Increment 6 (same day): Relational data and PDF start surfaces

- Office · Relational data and Office · PDF reader now open on the shared start
  surface (new/import actions plus a real workspace file list).
- Screenshots `office-relational-start.png`, `office-pdf-start.png`.
- Remaining: Diagrams and Research PDF start surfaces.

### Increment 7 (same day): Diagrams and Research PDF

- Office · Diagrams empty state moved to the shared start surface (New/Import +
  workspace diagram list); the raw file input is hidden inside start surfaces.
- Research · PDF reader empty state is a start surface that adapts to whether
  PDFs exist and lists up to 12 to open.
- Annotations pane header wraps its Import/Export XFDF actions instead of
  clipping them.
- Screenshots `office-diagrams-start.png`, `research-pdf-start.png`; tests and
  `tsc` clean.

### Increment 8 (same day): Research reference library resizable list

- The reference library's list/detail split gained the shared `PaneResizer`
  (drag, arrow keys, Shift ×3, Home/End, Enter/double-click reset) with width
  persisted at `hi.workbench.v1.research.references` (default 330, 240–620).
- Keyboard + persistence verified in browser preview; screenshot
  `research-library-resizable.png`.

### Increment 9 (same day): reference list keyboard listbox

- The Research reference list is now an ARIA listbox; ArrowUp/ArrowDown/Home/End
  select a reference and the detail pane follows. Screenshot
  `research-library-keyboard.png`.

### Increment 10 (same day): Design studio at narrower widths

- Below 1150 px the design studio caps the library (200) and inspector (244) so
  the stage stays usable; 1440 defaults unchanged. Screenshot `design-1024.png`.

### Increment 11 (same day): module tab strip overflow

- The shared module bar now shows left/right chevron buttons when tabs overflow
  (measured with ResizeObserver) and scrolls the active tab into view.
  Screenshot `module-tab-overflow.png`.

### Increment 12 (same day): Code open-file tab keyboard navigation

- Code's open-file tabs are an ARIA tablist with Arrow/Home/End switching and a
  labelled close control. Verified with two open files; screenshot
  `code-tabs-keyboard.png`.

### Increment 13 (same day): Clinical patient list keyboard listbox

- The synthetic patient list is now an ARIA listbox driven by ArrowUp/Down and
  Home/End, with the chart following the selection. Screenshot
  `clinical-patient-listbox.png`.

### Increment 14 (same day): Clinical chart section tabs

- Chart section tabs are an ARIA tablist with roving tabIndex, Arrow/Home/End
  switching and a labelled tabpanel. Screenshot `clinical-chart-tabs.png`.
- Refreshed the "Remaining gaps" section of `docs/WORKSPACE_UI_AUDIT.md` to the
  current open list.

### Increment 15 (same day): Code tab chip restructure

- Code tabs are now a chip wrapper with sibling tab and close buttons, removing
  the nested interactive control. Screenshot `code-tab-chip.png`.

### Increment 16 (same day): module surface audit and workspace shortcuts

- Audited deeper module surfaces (Research Citations/Publishing, Clinical
  Orders & labs, Architecture Model review): all are honest placeholders or
  working viewers; no fake controls found. Screenshots committed.
- Added global Alt+0..6 workspace shortcuts plus tooltip hints; verified in
  browser preview. Screenshot `workspace-shortcut.png`.

### Increment 17 (same day): shortcut reference in Help

- The Help panel now documents workspace, tab-strip, list and panel-divider
  keys. Screenshot `help-shortcuts.png`.

### Increment 18 (same day): native Tauri window verification

- Root cause of the WebView2 `0x800700AA` startup failure: the default WebView2
  user-data folder is locked in this environment. Running the debug exe with
  `WEBVIEW2_USER_DATA_FOLDER` set to a fresh folder starts the native window.
- Verified natively: window title, rendered UI (`native-window.png`) and a
  mouse-driven module switch Office → Spreadsheets (`native-spreadsheets.png`).
- Not verified natively: keyboard input, drag-resize, persistence across
  restarts, release build. Native verification remains light vs. browser preview.

## Checkpoint (2026-12-29) — Branch `freepi/s10-design-vector`, HEAD `3f2dd77` + this commit

- **DS-14 Rust colour quantisation:** `app/src-tauri/src/palette.rs` decodes
  PNG/JPEG/GIF/WebP/BMP/TIFF with the approved `image` crate and runs HI-owned
  deterministic median-cut: pixels with alpha below 16 are counted as transparent
  and skipped, the rest are histogrammed into 5-bit colour cells, the cube is split
  at population-weighted medians until the requested swatch count is reached
  (clamped to 5–10, default 8), and images larger than 256 px are box-filtered
  first. `extract_image_palette` is registered in the Tauri `invoke_handler`;
  `backend.extractImagePalette` wraps it and the Design asset inspector calls it,
  showing sampled and transparent pixel counts. Outside Tauri the old TypeScript
  sampler remains the fallback. Seven Rust tests cover quantisation, transparency,
  clamping, empty input and real PNG and JPEG decoding.
- **DS-14 named palette management:** Save As writes `.hi/palettes/<name>` through
  WorkspaceStore (name field, JSON/CSS/SCSS/ASE, overwrite confirmation), the
  Colour library reloads saved JSON/ASE palettes, renames them with a conflict
  prompt and deletes them after confirmation. Swatch tooltips now show hex, RGB,
  HSL and HSV.
- **DS-14 ASE LAB:** `labToHex` converts ASE `LAB ` entries (D50, Bradford
  adaptation to D65, sRGB matrix); RGB, CMYK and grey decoding is unchanged. A
  frontend test builds a LAB ASE payload and checks the converted colour.
- **Verification:** 372 frontend tests passed, `tsc --noEmit` clean, production
  build passed, `verify_specs.py` all structural checks passed, `cargo test --lib`
  79 passed (needs a writable TEMP; use `.tmp-agent/temp`).
- **Native Windows window:** `npm run tauri dev` (with and without WebView2
  remote-debugging arguments, after moving the HI WebView2 profile aside) and the
  debug executable both failed at WebView2 creation with `HRESULT 0x800700AA
  ("The requested resource is in use")`; the palette command was therefore not
  exercised through a live Tauri window in this session. This is an environment
  WebView2 failure, not a compile or command failure.
- **Manifest:** 1 implemented / 105 partial / 37 planned / 4 unavailable /
  6 withdrawn.
- **Next exact step:** run a live Tauri window on a machine where WebView2 starts
  and confirm the Design palette extraction path, then finish the remaining DS-14
  entry points (right-click Extract Palette; palette access in Office and
  Architecture Drawing) or move to S12/S13.

## Checkpoint (previous) — Branch `freepi/s10-design-vector`, HEAD `8c71737` + this commit

- **3DM archive decoder (AR-9, partial):** `app/src/lib/zlib-inflate.ts` is a
  HI-owned dependency-free zlib/DEFLATE decoder (stored, fixed and dynamic
  Huffman, Adler-32 + CRC-32). `app/src/lib/model-3dm.ts` now reads the real
  OpenNURBS container: 32-byte signature + 8-byte archive version, the comment
  block that starts the chunk stream, top-level tables, settings units, the
  layer table (name/colour/visible/locked/id/parent) and the ON_Mesh class
  data with zlib-compressed vertex buffers. Validated against the real Rhino 8
  fixture: one `Default` layer, one 420-vertex / 276-triangle mesh. Truncated
  archives return explicit limitations instead of fabricating objects.
- **3DM model-tree / object-inspector UI:** `ModelViewer3D.tsx` now accepts
  `.3dm`: archive metadata (version, producer, units, layer count), layer tree
  with visibility toggles and hidden/locked markers, layer-based scene
  filtering, and a per-object inspector (name, type, layer, vertices,
  triangles, bounds).
- **3DM object attributes:** ON_3dmObjectAttributes (version 2.x) is parsed for
  object id, layer index, name, colour source/colour, visibility, mode,
  material and linetype index, and group list. Unknown item tags stop the parse
  and keep what was read; "object attribute records" no longer blocks the AR-9
  status line.
- **3DM curves, points and surfaces:** ON_Point, ON_LineCurve,
  ON_PolylineCurve, ON_ArcCurve and ON_NurbsCurve decode to polylines drawn in
  the viewer; ON_PlaneSurface and ON_NurbsSurface tessellate to meshes;
  ON_Extrusion uses its embedded render-mesh cache when present. Checked
  against the real reference samples (`file3dm_stuff.3dm`: polyline, arc and
  eight points; `mesh.3dm`: mesh).
- **Design palette library (DS-14):** ASE binary export and import
  (`paletteToAse`/`parseAse`, RGB/CMYK/grey entries), JSON palette import, ASE
  option in the Design asset inspector's palette format select, and a Colour
  library list that reopens saved palette JSON/ASE files into the swatch strip.
  The extracted palette is passed to the Vector editor, where a swatch click
  applies it as the fill or stroke of the selected objects. Two swatches plus an
  angle now build a linear gradient fill (`VectorStyle.gradient`), emitted as an
  SVG `<linearGradient>` and parsed back on import; the vector test suite now
  covers the round trip.
- **Verification:** 371 tests passed, `tsc --noEmit` clean, production build
  passed (local temp dir after a transient esbuild temp permission error),
  `verify_specs.py` all structural checks passed.
- **Manifest:** 1 implemented / 105 partial / 37 planned / 4 unavailable /
  6 withdrawn.
- **Next exact step:** decode 3DM B-rep and SubD classes or continue the S9/S10
  remaining slices, then S12/S13.

## S11 checkpoint (2026-12-29, latest) — Branch `freepi/s10-design-vector`

- AR-4 paper space (partial, expanded): plot window selection (model rectangle
  applied in `plotLayoutPdf` and in SVG), HI-owned layout persistence
  (`serializeLayouts`/`parseLayouts` to `<drawing>.layouts.json`), per-viewport
  visible-layer editor inputs, and paper-space SVG export where each viewport is
  a nested SVG clipped at its frame at the plot scale (`app/src/lib/cad-layout-svg.ts`).
- Verification: 349 tests passed, typecheck passed, production build passed.
- Manifest: 1 implemented / 104 partial / 37 planned / 5 unavailable / 6 withdrawn.

## S11 checkpoint (2026-12-29) — Branch `freepi/s10-design-vector`

- IFC inspector (AR-5, partial): `app/src/lib/ifc.ts` (ISO 10303-21 STEP
  parser), `app/src/lib/ifc-model.ts` (spatial tree, property/quantity sets,
  materials, classifications, units, search), `app/src/components/IfcViewer.tsx`
  in the Architecture Model review tab.
- Tests: `app/tests/ifc.test.ts` + `app/tests/fixtures/sample.ifc`.
- Verification: 346 tests passed, typecheck passed.
- Manifest: 1 implemented / 104 partial / 37 planned / 5 unavailable / 6 withdrawn.
- Next: 3DM codec (AR-9), AR-2 remainder, S12/S13.

## S11 checkpoint (2026-12-29) — Branch `freepi/s10-design-vector`

- 3D model viewer (AR-11, partial): `app/src/lib/model-io.ts` (OBJ/MTL, STL
  ASCII+binary, PLY, GLB/glTF), `app/src/lib/model-view.ts` (orthographic
  projector, depth-sorted shading, section plane, SVG output),
  `app/src/components/ModelViewer3D.tsx` in the Architecture Models tab.
- Verification: 340 tests passed, typecheck passed, production build passed.
- Manifest: 1 implemented / 103 partial / 37 planned / 6 unavailable / 6 withdrawn.
- Next: 3DM codec (AR-5/AR-9), remaining AR-2, S12/S13.

## S11 checkpoint (2026-12-29) — Branch `freepi/s10-design-vector`

- Dimension styles (AR-2): `app/src/lib/cad-dimension.ts` with precision,
  unit formats (decimal/architectural/engineering/scientific/fractional),
  tolerance and alternate units; DIMSTYLE table + group 3 round-trip; CadEditor
  dimension style controls.
- Verification: 335 tests passed, typecheck passed, production build passed.
- Manifest: 1 implemented / 102 partial / 38 planned / 6 unavailable / 6 withdrawn.
- Next: AR-11 3D viewer, 3DM codec, remaining AR-2 (associative dimensions,
  other dimension kinds), S12/S13.

## S11 checkpoint (2026-12-29) — Branch `freepi/s10-design-vector`

- Hatch patterns (AR-2 remainder, partial): `app/src/lib/cad-hatch.ts`
  (SOLID, ANSI31, ANSI37, GRID, DOTS with scale and angle, even-odd clipping),
  pattern-aware SVG preview and PDF plot, DXF HATCH pattern fields round-trip,
  CadEditor hatch pattern/scale/angle controls.
- Verification: 329 tests passed, typecheck passed, production build passed.
- Manifest: 1 implemented / 102 partial / 38 planned / 6 unavailable / 6 withdrawn.
- Next: dimension styles (AR-2), AR-11 3D viewer, 3DM codec, S12/S13.

## S11 checkpoint (2026-12-29) — Branch `freepi/s10-design-vector`

- Paper space (AR-4, partial): `app/src/lib/cad-layout.ts` layouts/paper sizes/
  viewports/plot scale; `plotLayoutPdf` writes a clipped layout PDF;
  `CadEditor` has layout tabs, paper selectors, viewport controls and SVG export.
- Verification: 325 tests passed, production build passed.
- Manifest: 1 implemented / 102 partial / 38 planned / 6 unavailable / 6 withdrawn.
- Next: AR-2 remainder (dimension styles, pattern hatches), AR-11 3D viewer,
  3DM codec, then S12/S13.

## S11 checkpoint (2026-12-29) — Branch `freepi/s10-design-vector`

- Modify tools (`app/src/lib/cad-modify.ts`): rotate, uniform scale, mirror,
  offset (line/circle/mitred polyline), rectangular arrays, line trim and a
  tangent line/line fillet construction. `CadEditor` exposes rotate/scale/
  mirror/offset/array/trim controls. AR-3 moved from planned to partial.
- Reconciled the stale Architecture placeholder text now that the DXF viewer
  and 2D CAD editor are available.
- Verification: 319 tests passed, typecheck passed, production build passed.
- Manifest: 1 implemented / 101 partial / 39 planned / 6 unavailable / 6 withdrawn.
- Next: AR-4 layouts/plot, AR-2 remainder (dimension styles, pattern hatches),
  AR-11 3D viewer / 3DM codec.

## S11 checkpoint (2026-12-29) — Branch `freepi/s10-design-vector`

- Layers and blocks (`app/src/lib/drawing.ts`): add, ACI colour, on/off
  visibility, rename, delete (entities move to layer 0); hidden layers are
  filtered from preview and written as frozen flags that round-trip. Block
  definition from a selected entity and INSERT with scale/rotation, BLOCK/INSERT
  DXF round-trip. AR-2 moved from planned to partial.
- `CadEditor`: layer panel (add, colour, visibility, rename, delete) and block
  panel (create from selected, choose block, insertion point, insert).
- Verification: 314 tests passed, typecheck passed, production build passed.
- Manifest: 1 implemented / 100 partial / 40 planned / 6 unavailable / 6 withdrawn.
- Next: AR-2 remainder (linetypes, dimension styles, pattern hatches, block
  attributes), AR-3 modify tools, AR-4 layouts/plot, 3DM codec.

## S9 checkpoint (2026-12-29) — Branch `freepi/s10-design-vector`

- Brush dynamics (`app/src/lib/brush.ts`): tip types (round soft, round hard,
  flat, fan), flow, angle, roundness, scatter amount/count, opacity/hue/
  brightness jitter, stabilizer, seeded PRNG, `brushDabsAt`/`strokeDabs`.
- `PaintEditor` renders the dynamic dabs and exposes the new controls plus
  preset rename/new/delete. DS-7 moved from planned to partial.
- Verification: 311 tests passed, typecheck passed, production build passed.
- Manifest: 1 implemented / 99 partial / 41 planned / 6 unavailable / 6 withdrawn.
- Next: brush texture patterns and `.abr` import, then S10/S11 remaining slices
  (DS-7 remainder, AR-1 remainder, 3DM codec).

## S11 checkpoint (2026-12-29) — Branch `freepi/s10-design-vector`

S11 is **in progress**.

- 2D CAD geometry kernel (`app/src/lib/cad-geometry.ts`): coordinate entry
  (absolute/relative Cartesian and polar), ortho and polar tracking, grid and
  object snaps (endpoint, midpoint, centre, intersection), 2-point/3-point
  circle, 3-point arc, polygon, parallel offset, perpendicular, angle bisector
  and line intersection.
- `CadEditor` command bar with snap/ortho/polar/grid toggles and the new
  constructors. AR-1 is now partial (was planned).
- Verification: 306 tests passed, typecheck passed, production build passed.
- Manifest: 1 implemented / 98 partial / 42 planned / 6 unavailable / 6 withdrawn.
- Next S11 slices: on-canvas cursor drawing, constrained line tools, arc
  polylines, splines, construction lines, hatch boundaries, fillet/trim/extend,
  then the HI-owned 3DM codec and layouts/plotting.

## S14 checkpoint (2026-12-29) — Branch `freepi/s10-design-vector`

S14 is **in progress**.

- CSL (`app/src/lib/csl.ts`): CSL 1.0.2 subset engine, ten built-in styles and
  custom `.csl` import; Research → Writing style picker, `[@key]` citation
  markers rendered in preview, bibliography insertion. RS-7 remains partial.
- Literature review (`app/src/lib/research-review.ts`, `app/src/lib/citation-graph.ts`):
  evidence table with typed columns/rows/CSV export, reading queue with priority,
  status, notes, filter, sort and bulk mark read, and a citation graph (BibTeX
  crossref direct edges, shared-collection co-citation edges, zoom/pan, node select);
  persisted to `review.json`; Research → Literature review is a working surface.
  RS-9 moved from planned to partial.
- Earlier this session: import formats (EndNote ENW/XML, MEDLINE/NBIB, MARCXML),
  DOI/arXiv identifier resolution, duplicate detection and merging, library
  collections/tags/saved searches, XFDF annotation exchange.
- Verification: 300 tests passed, typecheck passed, production build passed.
- Manifest: 1 implemented / 97 partial / 43 planned / 6 unavailable / 6 withdrawn.
- Next S14 slice: citation graph for RS-9, then Research writing (RS-6) and the CSL
  processor (RS-7, S15 dependency).
- Live network lookup (Crossref/arXiv) was not exercised in this session.

## S14 checkpoint (2026-12-29, later) — Branch `freepi/s10-design-vector`

S14 is **in progress**.

- XFDF annotation exchange: `app/src/lib/xfdf.ts` reads/writes ISO 19444-1
  annotation sets (page notes, anchor quotes, deduplicated names) and the
  Research PDF annotation panel gained **Import XFDF** / **Export XFDF**.
- `app/tests/xfdf.test.ts` — 3 tests (round-trip, dedup, malformed rejection).
- Verification: 261 tests passed, typecheck passed.
- Manifest: 1 implemented / 95 partial / 45 planned / 6 unavailable / 6 withdrawn.
- See `docs/S14_RESEARCH_LIBRARY.md` slice 3. Next S14 slice: collections and tags.

## S14 checkpoint (2026-12-29) — Branch `freepi/s10-design-vector`

S14 is **in progress** while S11 remains PARTIAL. The Research reference library
imports and exports BibTeX, RIS and CSL JSON, and PDF page notes can now carry
quote/offset anchors with re-anchoring and orphan detection. See
`docs/S14_RESEARCH_LIBRARY.md`.

## S11 checkpoint (2026-12-29) — Branch `freepi/s10-design-vector`

S11 is **in progress**. Slice 1 is an ASCII DXF viewer. Slice 2 adds an editable
drawing model and Architecture → 2D CAD with DXF import and R2007 save; no
external CAD engine is used.

- `app/src/lib/dxf.ts` — HI-owned group-code parser, header/units, layer table,
  entity counts, extents and escaped SVG renderer.
- `app/src/components/DxfViewer.tsx` — Architecture → DXF viewer with file
  selection, layer visibility, count chips, SVG canvas and basic entity
  inspection.
- `app/tests/dxf.test.ts` — 3 tests covering a R2007-style fixture, layer
  visibility/SVG escaping and malformed input.
- **Slice 2:** `app/src/lib/drawing.ts`, `app/src/components/CadEditor.tsx` and
  `app/tests/drawing.test.ts` add editable lines/polylines/circles/text,
  layer-aware add/move/delete, DXF import and ASCII R2007 save; 3 tests cover
  edits, export/reopen and curve conversion.
- **Slice 3:** `app/src/lib/drawing-pdf.ts` plots model space to a scaled A4
  landscape vector PDF from the CAD toolbar; the plot test reopens it with
  pdf-lib and checks one valid page.
- **Slice 4:** simplified aligned `DIMENSION` and solid `HATCH` boundaries now
  parse, render, plot, edit and save through the CAD surface. This is not a
  dimension-style or pattern-hatch engine.
- **Slice 5:** the parser retains BLOCKS and `INSERT` references expand with
  base point, X/Y scale, rotation, translation and nesting up to 8 levels for
  rendering, extents and editable import. Imported block definitions and INSERT
  references are now preserved in the editable model and DXF save; block
  editing, attributes and arrays remain unimplemented.
- AR-10 is PARTIAL: LEADER/VIEWPORT are counted but not drawn, block-based
  dimensions and pattern hatches are not implemented, and paper-space layouts
  and the 3DM codec remain.
- Verification: 249 tests passed, typecheck passed, production build passed;
  manifest/spec checks passed (1 implemented / 93 partial / 46 planned /
  7 unavailable / 6 withdrawn).
- See `docs/S11_ARCHITECTURE_DXF.md` for limits and the next slice.

---

## S10 checkpoint (2026-12-29) — Sprint branch `freepi/s10-design-vector`

S10 is **in progress**. Slice 1 implements the HI-owned vector editor.

- `app/src/lib/vector.ts` — editable Bezier path model, SVG export/import,
  node editing helpers and rectangle boolean operations.
- `app/src/components/VectorEditor.tsx` — Design → Vector select/node/rectangle/
  ellipse/pen tools, object and node editing, style controls, text, booleans,
  SVG save/load.
- `app/tests/vector.test.ts` — 6 tests for paths, node edits, booleans and
  SVG round-trip.
- **Slice 2:** `app/src/lib/layout.ts`, `layout-pdf.ts`,
  `app/src/components/LayoutEditor.tsx` add a multi-page layout, linked text
  flow, preflight, save/load and PDF/X-3 export with embedded DejaVu Sans and
  sRGB OutputIntent/TrimBox; DS-12 is PARTIAL.
- **Slice 3:** `app/src/lib/interface-design.ts` and
  `app/src/components/InterfaceDesignEditor.tsx` provide device artboards,
  components, state variants, instances, overrides and copyable CSS; DS-13 is
  PARTIAL.
- **Slice 4:** `app/src/lib/solid.ts` and
  `app/src/components/SolidModelEditor.tsx` provide a parametric corner-cut
  plate, manifold/volume/surface inspection, GLB export, GLB→STL conversion,
  PNG preview and dimensioned blueprint SVG; DS-15 is PARTIAL.
- **Slice 5:** `app/src/lib/penpot.ts`, `app/src/components/PenpotPanel.tsx`,
  a binary HTTP bridge mode and validated native `open_external_url` command
  add the session-only external Penpot connector: teams/projects/files, file
  creation, SVG/PNG media upload and explicit system-browser project opening.
  Penpot is listed in Settings → Services; no editor is embedded. DS-16 is
  PARTIAL because live Penpot authentication/upload responses and download back
  into HI remain unverified.
- DS-9, DS-10, DS-11, DS-12, DS-13, DS-15 and DS-16 are PARTIAL.
- Verification: 239 tests passed, typecheck passed, cargo check passed,
  production build passed, spec checks passed; manifest is 1 implemented /
  92 partial / 47 planned / 7 unavailable / 6 withdrawn.

See `docs/S10_DESIGN_VECTOR.md` for implemented scope and limitations.

---

## S9 checkpoint (2026-12-29) — Sprint branch `freepi/s9-design`

S9 is **in progress**. Slice 1 adds the HI-owned raster editor (DS-1/DS-2/DS-3 partial).

- `app/src/lib/raster.ts` — pixel adjustments, rotate/flip, box blur, fill layers,
  Normal/Multiply/Screen/Overlay compositing and radial/linear masks.
- `app/src/components/RasterEditor.tsx` — Design → Raster canvas preview and controls,
  with new-PNG workspace export and grayscale mask export.
- `app/src/workspaces/Design.tsx` — Raster module plus “Edit in raster” from Assets.
- `app/tests/raster.test.ts` — six pixel-level tests.
- **Slice 2:** `app/src/lib/brush.ts`, `app/src/components/PaintEditor.tsx` and
  `app/tests/brush.test.ts` add HI dab painting, eraser, undo/redo, PNG save and
  `.hi/brushes.json` preset reload; DS-5 is PARTIAL.
- **Slice 3:** `app/src/lib/palette.ts` and `app/tests/palette.test.ts` add JSON,
  CSS-variable and SCSS palette export from the asset inspector; DS-14 is PARTIAL.
- **Slice 4:** `app/src/lib/gif.ts` and `app/src/components/AnimationEditor.tsx` add a
  frame timeline, brush painting, 1–24fps playback and HI-owned GIF89a/LZW export;
  DS-8 is PARTIAL. A two-frame fixture decoded in Pillow with the expected frames and
  delay.
- **Slice 5:** rectangle/ellipse selections with feathering, select-all/clear, selection-
  constrained adjustments and mask PNG export; DS-4 is PARTIAL.
- **Slice 6:** Office presentations link Design images by version without duplication,
  with stale/missing source indicators and Refresh link; DS-19 is PARTIAL.
- **Slice 7:** live filter gallery with Gaussian/unsharp/motion/median/noise/edge/
  posterize/solarize stages and export parity; DS-6 is PARTIAL.
- DS-1/DS-2/DS-3/DS-4/DS-5/DS-6/DS-8/DS-14/DS-19 are PARTIAL in the manifest; remaining
  S9 work includes the broader filter families and asset-library metadata.
- Verification: 216 frontend tests passed, typecheck passed, production build passed,
  spec checks passed; manifest is 1 implemented / 85 partial / 53 planned / 8
  unavailable / 6 withdrawn.

See `docs/S9_DESIGN.md` for setup, limitations and remaining scope.

---

## S8 checkpoint (2026-12-29) — Sprint branch `freepi/s8-code-intelligence`

All S8 acceptance paths now have real implementations. Full setup and limitations are in
`docs/S8_CODE_INTELLIGENCE.md`.

### Delivered slices

- **HTTP client (CD-12; PARTIAL)** — `a041cec`: saved named requests, headers/body,
  Rust HTTP send, response view. Remaining: environments/variables, multipart/forms,
  collections/history, OPTIONS, `.hi-http` import.
- **Task runner and Problems (CD-9; PARTIAL)** — `0650e65`: `.hi/tasks.json` and manifest
  detection, engine run/cancel, rustc/tsc/MSBuild/Python problem matchers, clickable
  file/line navigation. Remaining: compound tasks and presentation settings.
- **Test Explorer (CD-10; PARTIAL)** — `a489f73`: recursive discovery, test task runs,
  Node TAP/Cargo/pytest/Jest/xUnit/TRX parsers, pass/fail/skip rows and navigation.
  Remaining: per-test run/debug, coverage, rerun-failed.
- **.NET (CD-11; PARTIAL)** — `3b8cd25`: SDK detection, .sln/.slnx/.csproj/.fsproj
  discovery, template-based project creation, build/test/run, cancellation, MSBuild
  problem navigation. Remaining: package browser, restore progress, publish/pack,
  user-secrets and workload reporting.
- **LSP (CD-3; PARTIAL)** — `4156ef4`: Rust managed-process bridge with Content-Length
  framing and bounded buffers; Language module with `.hi/lsp.json`, initialize, document
  sync, completion, hover, definition, references, workspace rename edits and push
  diagnostics. Remaining: inline UX, code actions, formatting, inlay hints, semantic
  tokens, pull diagnostics and automatic server discovery.
- **DAP (CD-8; PARTIAL)** — `dc261ba`: Rust managed-process bridge; Debug module with
  `.hi/dap.json`, launch/initialize, conditional line breakpoints, threads/stack,
  scoped variables, watch evaluation, stepping, output and memory hex view. Remaining:
  launch files, attach, exception/function/hit/logpoint breakpoints, inline values,
  set-variable and console REPL.

### Verification

- `npx tsc --noEmit`: passed.
- `npm test`: **188 passed, 0 failed**.
- `npm run build`: passed using workspace-local TEMP.
- `python scripts/verify_specs.py`: passed.
- `cargo test --lib lsp_reader_parses_content_length_frames`: passed (shared LSP/DAP frame
  reader).
- Manifest: 153 IDs; 1 implemented, 78 partial, 60 planned, 8 unavailable, 6 withdrawn.

### Honest boundary

Process-backed tools require the HI desktop app and a user-installed LSP server, debug
adapter, .NET SDK or test tool. No adapter was installed for a full end-to-end desktop
session in this run; protocol parsing and pure helpers are tested. Capabilities stay
PARTIAL until their remaining scope is implemented and exercised.

---

## S8 (2026-12-29) — Sprint branch `freepi/s8-code-intelligence`

S7 acceptance was recorded on `freepi/s7-code-workspace` (`f80cb4e`); S8 work starts
on `freepi/s8-code-intelligence` (branched from that commit).

### S8 slice 1 — REST/HTTP client (CD-12; PARTIAL)

- `app/src/lib/http-client.ts`: saved-request model, `validateHttpUrl`
  (http/https only), `normaliseHeaders` (trim, drop blanks, de-duplicate),
  `parseSavedRequests`/`serialiseSavedRequests` (malformed entries dropped, cap 200),
  `prettyResponseBody`, `statusTone`.
- `app/src/components/HttpPanel.tsx`: method selector, URL field, editable headers,
  body for non-GET/HEAD, Send through `backend.httpRequest`, response view with
  status tone, duration, headers, pretty JSON and truncation notice; named saved
  requests stored at `http/requests.json` in the Code workspace with load and delete.
- Code → HTTP module now renders the panel instead of a placeholder.
- Tests: `app/tests/http-client.test.ts` (validation, header normalising, round-trip,
  malformed entries, pretty printing, status tones).

### Verification

- `npx tsc --noEmit`: passed.
- `npm test`: **166 passed, 0 failed**.

---

## Session 2026-12-29 — S7 eighth slice: real terminal sessions (CD-6 slice; PARTIAL)

### Outcome

- Rust: terminal session registry (`TERMINAL_SESSIONS`, max 8) with
  `terminal_open` (cmd.exe, powershell.exe, pwsh.exe; CREATE_NO_WINDOW), `terminal_write`
  (8192-char limit), `terminal_read` (drained output + running flag) and
  `terminal_close` (kills and reaps the shell). Reader threads fill a 200 KB ring
  buffer per session.
- Frontend: Terminal panel rewritten around tabs — shell profile selector,
  **New session**, per-tab close, polling every 320 ms, `End session` to kill the
  shell, and an ended-session state.
- Rust tests: `terminal_session_runs_commands_and_closes` (real `echo` round-trip
  and closed-session rejection) and `terminal_accepts_oversized_input_rejected`.

### Verification

- `npx tsc --noEmit`: passed.
- `cargo test terminal`: 2 passed.
- `npm test`: 160 passed, 0 failed.

---

## Session 2026-12-31 — S7 seventh slice: notebook highlighting and multi-language fixtures (CD-13 slice)

### Outcome

- `NotebookViewer` now renders code cells through the HI tokeniser using
  `languageForNotebook` (python/typescript/javascript/rust/csharp/shell/sql map to
  highlight ids, unknown kernels stay plain).
- `hasUnmergedChanges` moved to `app/src/lib/git-diff.ts` and is covered by tests;
  the Source control panel uses it for the abort-merge/abort-rebase controls.
- New `app/tests/code-fixtures.test.ts`: multi-language tokenising fixtures
  (python, rust, sql, shell, javascript, csharp, json, unknown) and unmerged-status
  detection.

### Verification

- `npx tsc --noEmit`: passed.
- `npm test`: **160 passed, 0 failed**.

---

## Session 2026-12-30 — S7 sixth slice: HI-owned code editor and diff editor (CD-1, CD-4; both PARTIAL)

**Branch:** `freepi/s7-code-workspace`.

### Outcome

- `app/src/lib/code-highlight.ts` — tokeniser (keywords, literals, types, numbers,
  strings, line comments, C-style block comments across lines) for the JS/TS,
  Python, Rust, C#, Go, Java, C/C++, SQL and shell families; HTML-escaped output,
  documents over 6000 lines fall back to plain text.
- `app/src/lib/code-search.ts` — `findAllMatches`, `replaceAllMatches`,
  `replaceMatchAt` with match-case and whole-word options.
- `app/src/lib/code-snippets.ts` — snippet library per language with `$0` caret
  marker and `expandSnippet` at a word boundary.
- `app/src/lib/line-diff.ts` — LCS line diff with numbering and add/remove summary
  (falls back to replace-all above 4M cells).
- `app/src/components/CodeEditor.tsx` rewritten: the textarea now sits over a
  highlighted `<pre>` with scroll sync, Ctrl+F opens an in-file find/replace bar
  (case toggle, prev/next, replace one/all), Tab expands snippets or inserts two
  spaces, Ctrl+S saves, Escape closes the find bar. `DiffEditor` renders the real
  line diff with old/new line numbers and added/removed rows.
- CD-1 and CD-4 moved from `unavailable` to `partial`; manifest regenerated
  (153 IDs, still 1 implemented / 72 partial).

### Verification

- `npx tsc --noEmit`: passed.
- `npm test`: **158 passed, 0 failed** (new `code-editor-libs.test.ts`).
- `python scripts/verify_specs.py`: ALL STRUCTURAL CHECKS PASSED.

---

## Session 2026-12-29 — S7 fifth slice: terminal cancel/kill (CD-6 slice; PARTIAL)

**Branch:** `freepi/s7-code-workspace`.

### Outcome

- The Terminal panel now creates a validated operation id for each command and sends
  it with `engineAdapter.runCommand`, so the Rust runner tracks the child process.
- A **Stop** button appears while a command is running and calls
  `engineAdapter.cancel(operationId)`; the runner terminates the child and returns a
  cancelled error, which the terminal prints.
- New `app/src/lib/terminal.ts` with `newTerminalOperationId` (matches the Rust
  `validate_operation_id` pattern) and `terminalErrorMessage`.

### Verification

- `npx tsc --noEmit`: passed.
- `npm test`: **152 passed, 0 failed** (new `terminal.test.ts`).

---

## Session 2026-12-28 — S7 fourth slice: merge, rebase and abort (CD-7 slice; PARTIAL)

**Branch:** `freepi/s7-code-workspace`.

### Outcome

- Rust: `git_merge`, `git_rebase` (branch names validated via `check-ref-format
  --branch`), `git_merge_abort`, `git_rebase_abort`. All git invocations now run with
  `GIT_EDITOR=true` so no editor can block the desktop command.
- Frontend: an **Integrate** row in Source Control with a branch picker,
  **Merge into current** and **Rebase onto** buttons, plus **Abort merge** /
  **Abort rebase** shown when conflicted entries (UU/AA/DD/DU/UD/AU/UA) exist.
  Conflicts surface as the git error message and the panel refreshes.
- `backend.gitMerge/gitRebase/gitMergeAbort/gitRebaseAbort` wrappers.

### Verification

- `npx tsc --noEmit`: passed.
- `npm test`: **150 passed, 0 failed**.
- `cargo fmt` / `cargo test`: **69 passed, 0 failed**.

---

## Session 2026-12-28 — S7 third slice: Git stash (CD-7 slice; PARTIAL)

**Branch:** `freepi/s7-code-workspace`.

### Outcome

- Rust: `git_stash_push` (optional message), `git_stash_list` (references + subject),
  and `git_stash_apply` / `git_stash_pop` / `git_stash_drop`. Stash references are
  validated against `stash@{N}` before being passed to git, so unreviewed strings
  never reach the command line. Registered in the invoke handler.
- Frontend: `backend.gitStashPush/List/Apply/Pop/Drop`; the Source Control panel has
  a stash message field with **Stash changes**, and a stash list with per-entry
  Apply / Pop / Drop. Status and diff refresh after each action.
- `GitStashEntry` type added in `app/src/lib/types.ts`.

### Verification

- `npx tsc --noEmit`: passed.
- `npm test`: **150 passed, 0 failed**.
- `cargo fmt` / `cargo test`: **69 passed, 0 failed** (new Rust test for stash
  reference validation).

---

## Session 2026-12-28 — S7 second slice: per-hunk revert (CD-7 slice; PARTIAL)

**Branch:** `freepi/s7-code-workspace`.

### Outcome

- Rust: new `git_apply_patch` command (`GitPatchRequest { path, patch, reverse }`)
  validates the request, writes the patch to a temp file, runs
  `git apply [--reverse] --whitespace=nowarn`, and deletes the temp file.
  Registered in the Tauri invoke handler; frontend wrapper `backend.gitApplyPatch`.
- Frontend: unified-diff parsing moved to `app/src/lib/git-diff.ts`
  (`parseUnifiedDiff`, `hunkPatch`) so it is unit-testable. The Source Control diff
  view lists each hunk with a **Revert hunk** button for the working-tree diff; the
  action reverse-applies only that hunk, then refreshes diff and status.
- Rust: fixed a stale contract test that hard-coded zero implemented capabilities;
  it now asserts the exact verified allowlist `["OF-21"]`.

### Verification

- `npx tsc --noEmit`: passed.
- `npm test`: **150 passed, 0 failed** (new `git-diff.test.ts`: hunk parsing, patch
  construction, and a real `git init` repo where reverting one hunk leaves the other
  change in place).
- `cargo fmt` / `cargo test`: **68 passed, 0 failed**.

---

## Session 2026-12-28 — S7 first slice: read-only notebook viewer (CD-13; PARTIAL)

**Branch:** `freepi/s7-code-workspace` (created from `freepi/s6-completion` at `434e574`).
**S6 close-out:** acceptance items all evidenced (see roadmap S6 checkpoint); in-scope
capabilities remain PARTIAL for listed sub-features.

### Outcome

- New `app/src/lib/notebook.ts`: DOM-free `.ipynb` (nbformat 4) parser with cell
  kinds, execution counts, output kinds (stream, text, image, HTML, error), hard caps
  on cell/output counts and text size, a sanitiser that strips scripts, event
  handlers and `javascript:` URLs, and a Markdown projection.
- New `NotebookViewer` component: read-only rendered Markdown cells, code listings
  with execution counts, static outputs (text, image, sanitised HTML, error) and an
  **Export as Markdown** download; malformed notebooks show a clear error card.
- Code workspace renders `.ipynb` tabs through the viewer instead of the text editor.

### Verification

- `npx tsc --noEmit`: passed.
- `npm test`: **147 passed, 0 failed** (new `notebook.test.ts`: parsing, malformed
  rejection, HTML sanitising, Markdown export).
- `CD-13` recorded as PARTIAL in the curated status table (syntax highlighting and the
  command-palette export entry remain).

### Next S7 work

- Editor: multi-cursor, split view, snippets, hunk revert.
- Source control: stash, merge, rebase, conflict scenarios.
- Terminal: real PTY sessions with cancel/kill; notebook highlighting.

---

## Session 2026-12-28 — S6 continuation: PPTX export → reopen round-trip (OF-19 slice; PARTIAL)

**Branch:** `freepi/s6-completion`.

### Outcome

- Rewrote `importPptx` as a DOM-free XML parser, so the HI round-trip also runs in the
  Node test runner (previously it depended on `DOMParser`).
- Reopening a PPTX in HI now restores slide text, speaker notes and drawing shapes:
  preset kind (including line/arrow/bentConnector3), position and size from the
  slide dimensions, solid or gradient fill, outline colour and width, and drop
  shadow. Text boxes and placeholders are skipped so their text is not duplicated as
  shapes.
- Covered by a new round-trip test: HI export → HI import preserves the title,
  notes, rectangle gradient and shadow, elbow connector and ellipse geometry.

### Verification

- `npx tsc --noEmit`: passed.
- `npm test`: **143 passed, 0 failed**.

### Roadmap acceptance status

S6 acceptance items are now all present end-to-end except the native Windows
evidence: PPTX export and reopen in HI (this slice), presenter view, PDF search,
page labels, outline, annotations (including ink), form fill and flatten,
`.hidiagram` round-trip and SVG/PNG/PDF export, iCalendar import/export.

---

## Session 2026-12-28 — S6 continuation: PDF zoom controls (OF-22 slice; PARTIAL)

**Branch:** `freepi/s6-completion`.

### Outcome

- Added a zoom control to the PDF viewer toolbar (zoom out / zoom in buttons and a
  50%, 75%, 100%, 125%, 150%, 200%, 300%, 400% selector, plus the current level).
  Zoom scales the visual page SVG and the text view; the level is clamped to
  50%–400% and held for the session.
- Added the missing `minus` icon used by the toolbar.

### Verification

- `npx tsc --noEmit`: passed.
- `npm test`: **142 passed, 0 failed**.

---

## Session 2026-12-28 — S6 continuation: PDF freehand ink annotation (OF-23 slice; PARTIAL)

**Branch:** `freepi/s6-completion`.

### Outcome

- `PdfAnnotation` gains `kind: 'ink'` with a normalised `points` path and stroke
  `width`; `normaliseInkPoints` clamps to the page, drops duplicate samples and caps
  the path at 2000 points.
- `PdfViewer` adds an **Ink** tool: press-drag draws a dashed live stroke over the
  rendered page, release saves it. Ink strokes render from the sidecar on reopen
  and are page-scoped like highlights and notes.
- `exportAnnotatedPdf` flattens ink into the PDF as vector polylines (round caps)
  with an optional caption; Office records the new annotation kind and labels it in
  the annotations list.

### Verification

- `npx tsc --noEmit`: passed.
- `npm test`: **142 passed, 0 failed** (new test covers point clamping and ink
  flattening, asserting the `HI ink` caption and drawn shapes).
- Inventory OF-23 updated; status remains PARTIAL (remaining items listed there).

### Remaining S6 work

- OF-19 residual shapes/effects, OF-22 PDF outline/thumbnail/text-selection gaps,
  OF-23 ink colour/width picker and other annotation types, OF-24 form widget
  rendering, OF-25/26 diagram gaps, OF-30/31 calendar/task gaps, OF-32..34
  connector surfaces, native Tauri acceptance evidence.

---

## Session 2026-12-28 — S6 continuation: UI-02 shell merged, OF-19 connectors/gradient/shadow (PARTIAL)

**Branch:** `freepi/s6-completion`, created from `freepi/s6-presentations` (`aaa259b`).
**Merge:** UI-02 (`freepi/ui-02-workspace-interface-alignment`, `0a81dda`) merged in; the
Office module bar now wraps the delivered S6 surfaces (documents, spreadsheets,
presentations, PDF, diagrams, data, calendar, tasks — all eight have an interface), and
the Office services note opens the Shared services overlay instead of a removed workspace.

### Outcome

- Added an **elbow connector** shape kind (`elbowConnector`) mapped to PPTX
  `bentConnector3`, rendered as an orthogonal polyline in the editor.
- Added a two-stop **gradient fill** and an **outer drop shadow** to the slide shape
  model. Both render in the editor and persist in `.hislides`; the PPTX writer adds
  the shadow through pptxgenjs and injects the gradient into the named shape's slide
  XML after the write (pptxgenjs emits solid fills only).
- Shape inspector gains gradient end colour and shadow controls; fill/gradient
  controls are disabled for open shapes (line, arrow, elbow connector).
- Updated the OF-19 inventory record (still PARTIAL: curved connector, callouts,
  pattern/picture fill, dashes/arrow ends, glow/reflection, grouping, SmartArt and
  other listed items remain).

### Verification

- `npx tsc --noEmit`: passed.
- `npm test`: **141 passed, 0 failed** (new test asserts `bentConnector3`, `gradFill`,
  both gradient stops and the shadow in exported slide XML, plus normalisation).
- `python scripts/generate_capability_manifest.py`: unchanged counts (1 implemented,
  71 partial, 65 planned, 10 unavailable, 6 withdrawn).
- `python scripts/verify_specs.py`: ALL STRUCTURAL CHECKS PASSED.

### Remaining S6 work

- OF-18 masters/logo/theme-set validation, OF-20 motion preview acceptance evidence,
  OF-22 PDF outline/thumbnail/text-selection gaps, OF-23 ink annotation and re-open
  acceptance, OF-24 form widget visual rendering, OF-25 BPMN pools/lanes/auto-layout,
  OF-26 Mermaid/CSV/PlantUML import, OF-30 CalDAV and 5-day week, OF-31 combined
  filters/assignee, OF-32..OF-34 connector surfaces.
- Native Windows/Tauri acceptance evidence and the Thunderbird `.ics` import check.

---

## Session 2026-12-28 — S6 HI presentation shapes (OF-19 slice; PARTIAL)

**Branch:** `freepi/s6-presentations`, continuing on top of `471cd1c`.
**Commit:** `f7701a1` -- Add presentation shape editing.

### Outcome

- `.hislides` decks now persist shapes with percentage geometry for twelve
  basic kinds: rectangle, rounded rectangle, ellipse, triangle, diamond,
  parallelogram, trapezoid, pentagon, hexagon, five-point star, line and arrow.
  Shape data is bounded and sanitised on load; existing decks remain compatible.
- The presentation editor adds shapes, selects them on the canvas or from a
  shape list, drags them, edits X/Y/width/height numerically, sets solid or no
  fill and outline colour/width, deletes them and moves shapes backward or
  forward through the layer order. Drawing overlays remain non-interactive in
  presenter view.
- Shapes render in the editor and presenter and export to PPTX with geometry,
  fill and outline; the arrow kind gets a triangle arrow end.
- Updated the OF-19 description. Manifest counts remain 1 implemented,
  71 partial, 65 planned, 10 unavailable, 6 withdrawn.

### Verification (native Windows Tauri dev app)

- `npx tsc --noEmit`: passed.
- `node --test tests/*.test.ts`: **134 passed, 0 failed** (new tests cover
  shape defaults, normalisation and PPTX shape serialisation).
- `npm run build`: passed.
- `python scripts/generate_capability_manifest.py` and
  `python scripts/verify_specs.py`: **ALL STRUCTURAL CHECKS PASSED**.
- In a new 2-slide deck, inserted a rectangle and dragged it; its percentage
  position changed from 34/30 to 39.95/36.35. Added an ellipse and used Back;
  the shape list changed from Rectangle/Ellipse to Ellipse/Rectangle.
- Applied an ellipse fill of `#2f6f8f`, outline `#22313a` and outline width
  2.5; changed the rectangle to `#e6b85e` with a `#4a3a17` outline at
  x=62, y=20, width 26, height 24.
- Clicking the canvas cleared the selection, clicking a shape selected it, and
  adding then deleting a triangle returned the slide to 2 shapes.
- Presenter mode rendered both shapes without selection handles. Save persisted
  both shapes to `Presentation.hislides`. Temporary test decks were removed
  after verification.
- Screenshots: [presentation-shapes-editor.png](docs/screenshots/s6/presentation-shapes-editor.png)
  and [presentation-shapes-present.png](docs/screenshots/s6/presentation-shapes-present.png).

### Remaining for OF-19

- Connectors (straight, elbow, curved), callouts, remaining star sizes and
  shape kinds.
- Gradient, pattern and picture fills; dashed outlines and advanced arrow
  ends; shadow, reflection, glow and soft-edge effects.
- Grouping, align/distribute, on-canvas resize handles, image crop/resize
  handles, SmartArt-style diagrams and shape import from PPTX.
- The capability acceptance test still requires an elbow connector, a gradient
  fill and a drop shadow in an exported PPTX, so OF-19 stays PARTIAL.

## Session 2026-12-28 — S6 HI rich-text speaker notes complete OF-21 (IMPLEMENTED)

**Branch:** `freepi/s6-presentations`, continuing on top of `a73c488`.
**Commit:** `4b3e71b` -- Add rich-text speaker notes.

### Outcome

- Speaker notes now support `**bold**`, `*italic*`, `__underline__` and `- `
  bullet lists through a small, safe markup subset in the existing notes
  field. Existing plain-text notes remain compatible.
- The notes editor has B/I/U and bullet toolbar buttons, Ctrl/Cmd+B/I/U
  shortcuts, and a live formatted preview. Markers stay visible in the
  textarea so they remain editable.
- Presenter view and Notes pages render formatted notes using React text nodes;
  unclosed markers remain literal and note content is never injected as HTML.
  PPTX export strips the note markers to plain text.
- Updated the OF-21 description and marked the capability implemented. Manifest
  counts are now 1 implemented, 71 partial, 65 planned, 10 unavailable, 6
  withdrawn.

### Verification (native Windows Tauri dev app)

- `npx tsc --noEmit`: passed.
- `node --test tests/*.test.ts`: **132 passed, 0 failed** (new tests cover note
  parsing, formatting and plain-text export).
- `npm run build`: passed.
- `python scripts/generate_capability_manifest.py` and
  `python scripts/verify_specs.py`: **ALL STRUCTURAL CHECKS PASSED**.
- In a fresh 2-slide deck, selecting `back` and choosing Bold produced
  `Welcome **back**` and a bold run in the live preview.
- Multiline notes with bold, italic, underline and two bullet lines rendered 1
  bold run, 1 italic run, 1 underline run and 2 bullet items in the editor
  preview, presenter view and Notes pages.
- Screenshots: [presentation-notes-rich-editor.png](docs/screenshots/s6/presentation-notes-rich-editor.png)
  and [presentation-rich-notes-presenter.png](docs/screenshots/s6/presentation-rich-notes-presenter.png).
- The temporary test deck was removed after verification.

## Session 2026-12-28 — S6 HI presenter timer, navigator, blank screen and notes pages (presenter slice; OF-21 later completed above)

**Branch:** `freepi/s6-presentations`, continuing on top of `b4f6ab8`.
**Commit:** `d251f84` -- Extend the HI presenter view.

### Outcome

- Added a live elapsed timer while retaining the existing total slide count and
  Motion counter in presenter view.
- Added a clickable slide navigator with current-slide highlighting. Jumping to
  a slide resets its animation step and unblanks the screen.
- Added a blank-screen mode toggle via the Blank/Resume button and the B key;
  slide navigation unblanks. The notes side rail stays visible while blanked.
- Added a Notes pages view with every slide number, title and note, plus a
  Print notes action. A print-only stylesheet hides the app and prints just the
  notes pages. The speaker-note editor remains plain text.
- While Notes pages is open, presenter keyboard navigation and auto-advance are
  paused; Escape closes the sheet without exiting presenter.
- Updated the OF-21 description. Manifest counts remain 0 implemented, 72 partial,
  65 planned, 10 unavailable, 6 withdrawn.

### Verification (native Windows Tauri dev app)

- `npx tsc --noEmit`: passed.
- `node --test tests/*.test.ts`: **129 passed, 0 failed**.
- `npm run build`: passed.
- `python scripts/generate_capability_manifest.py` and
  `python scripts/verify_specs.py`: **ALL STRUCTURAL CHECKS PASSED**.
- With the 3-slide `s6-presenter-verification.hislides`:
  - Presenter opened at `1 / 3` with `Elapsed 00:00`; it advanced to
    `Elapsed 00:02` after 1.5 seconds.
  - The navigator listed all three slides; selecting slide 2 changed the slide
    count to `2 / 3`, updated the current highlight and displayed slide 2 notes.
  - The Blank button and B key toggled the black blank-screen overlay and the
    Resume/Blank label; both resumed correctly.
  - Notes pages displayed all three note bodies. Stubbing `window.print`
    confirmed that Print notes invokes it.
  - Chromium print-to-PDF produced 3 pages whose extracted text contained only
    notes-page headers and notes bodies, not the slide canvas.
  - With Notes pages open, ArrowRight left the presenter at `1 / 2`; Escape closed
    only the sheet, leaving the presenter open at `1 / 2`.
- Screenshots: [presentation-presenter-timer-navigator.png](docs/screenshots/s6/presentation-presenter-timer-navigator.png)
  and [presentation-notes-pages.png](docs/screenshots/s6/presentation-notes-pages.png).
  The verification deck and temporary print PDF were removed afterwards.

### Remaining for OF-21

- Rich-text formatting in speaker notes. The split-screen presenter view already
  satisfies the specified fallback when a separate presenter display is absent.

## Session 2026-12-28 — S6 HI presentation transitions and animations (IMPLEMENTED; OF-20 now PARTIAL)

**Branch:** `freepi/s6-presentations`, continuing on top of `9eda0d5`.
**Commit:** `cb9c831` -- Add native HI slide transitions and animations.

### Outcome

- Added HI-owned, per-slide motion to `.hislides` without adding a third-party
  presentation runtime. Transitions cover fade, push and wipe in all four directions,
  split, cover, uncover, zoom, dissolve and random, with duration and on-click or
  after-delay triggers.
- Animations target title, content, image and caption elements. Effects cover
  entrance (appear, fade, eight-direction fly, zoom, bounce, float), exit and emphasis
  (pulse, colour change, spin, grow/shrink), with duration, delay and on-click,
  with-previous or after-previous grouping.
- The Motion inspector lets editors change transition settings, add, remove, reorder
  and preview animations. Presenter view advances animation steps before slide changes,
  responds to arrow/space/back keyboard navigation, shows a Motion step counter and
  supports automatic slide advance. Inputs and imported values are clamped and
  malformed effects are dropped.
- Added unit tests for normalization, grouping, playback state and duplicate isolation.
  Updated OF-20 to partial with the remaining gaps recorded below.
- Manifest counts: 0 implemented, 72 partial, 65 planned, 10 unavailable, 6 withdrawn.

### Verification (native Windows Tauri dev app)

- `npx tsc --noEmit`: passed.
- `node --test tests/*.test.ts`: **129 passed, 0 failed**.
- `npm run build`: passed.
- `python scripts/generate_capability_manifest.py` and
  `python scripts/verify_specs.py`: **ALL STRUCTURAL CHECKS PASSED**.
- With the 3-slide `s6-motion-verification.hislides` deck:
  - The Motion inspector loaded transition `fade`, 500 ms, On click and the two
    configured animation rows.
  - Preview applied the Fade in and Fly in classes to the title and content.
  - Presenter opened at `Motion 0 / 1` with both targets hidden. Next played the
    combined step (`Motion 1 / 1`), Next advanced to slide 2, and the push-left
    transition ran (`hiSlideTransitionPushLeft`). Arrow-left returned to `Motion 0 / 1`
    and Arrow-right advanced through the animated second slide to slide 3.
  - Switching slide 2's advance to After delay (800 ms) caused automatic advance to
    slide 3 after its animation completed.
- Screenshots: [presentation-motion-editor.png](docs/screenshots/s6/presentation-motion-editor.png)
  and [presentation-motion-presenter.png](docs/screenshots/s6/presentation-motion-presenter.png).
  The verification deck was removed from the Office workspace afterwards.

### Remaining for OF-20

- Shape or arbitrary-element animation, click-anywhere slideshow playback, an
  in-editor draggable timeline, and PPTX import/export of transitions and animations.

## Session 2026-12-28 — S6 HI PDF search filters and match navigation (IMPLEMENTED; OF-22 remains PARTIAL)

**Branch:** `freepi/s6-presentations`, continuing on top of `c7bd9f2`.
**Commit:** `54a25e5` -- Add HI PDF search filters and occurrence navigation.

### Outcome

- `findPdfMatches` and `searchPdfDocument` accept `{caseSensitive, wholeWord}`;
  search hits now include match offsets. Whole-word matching checks Unicode
  letters, digits and underscore at both ends.
- `PdfViewer` has **Aa** and **Whole word** toggles, an `N of M` occurrence counter
  with previous/next controls, page-hit chips that select the first occurrence on
  that page, and active-match highlighting plus scroll-into-view in Text view.
  Navigation wraps across pages and switches to Text view when needed.
- Added a unit test for case-sensitive and whole-word matching and match offsets.
  The OF-22 description now records search filtering and occurrence navigation;
  manifest counts remain 0 implemented, 71 partial, 66 planned, 10 unavailable,
  6 withdrawn.

### Verification (native Windows Tauri dev app)

- `npx tsc --noEmit`: passed.
- `node --test tests/*.test.ts`: **124 passed, 0 failed**.
- `npm run build`: passed.
- `python scripts/generate_capability_manifest.py` and
  `python scripts/verify_specs.py`: **ALL STRUCTURAL CHECKS PASSED**.
- With the 2-page `s6-pdf-search-verification.pdf`:
  - `revenue` with default options: `1 of 5`; page 1 showed 3 matches and page 2
    showed 2.
  - **Aa** enabled: `revenue` gave `1 of 3`.
  - **Whole word** enabled: `Rev` gave `1 of 1`, versus `1 of 7` with the option
    off.
  - **Aa** enabled with `Revenue`: `1 of 2` across pages; **Next match** moved to
    Page 2 with `2 of 2`, and **Previous match** returned to Page 1 with `1 of 2`.
  - Text view marked all matches and gave the active match a distinct outline.
- Screenshot: `docs/screenshots/s6/pdf-search-options.png`. The verification PDF
  was removed from the Office workspace afterwards.

### Remaining for OF-22

- Image and image-XObject rendering, embedded-font metrics/encoding fidelity,
  page rotation and clipping, zoom/fit, text selection and copy, and thumbnails.

## Session 2026-12-28 — S6 HI PDF page labels slice (IMPLEMENTED; OF-22 remains PARTIAL)

**Branch:** `freepi/s6-presentations`, continuing on top of `6017cb3`.
**Commit:** `03b65c3` -- Add HI PDF page labels.

### Outcome

- `app/src/lib/pdf-engine.ts` resolves the PDF catalog `/PageLabels` number tree
  (`/Nums` and `/Kids`), supporting decimal, uppercase/lowercase Roman and
  alphabetic styles, prefixes and explicit start values. Every `PdfPageText`
  now carries a `label`, defaulting to its 1-based page number.
- `PdfViewer` shows page labels in the page selector and page meta, and uses them
  in search result headers. Visual/Text navigation and page-space coordinates are
  unchanged.
- Added a unit test for Roman, alphabetic and prefixed labels; the page-geometry
  test now asserts the default numeric labels. The OF-22 manifest description
  records page labels; manifest counts remain 0 implemented, 71 partial,
  66 planned, 10 unavailable, 6 withdrawn.

### Verification (native Windows Tauri dev app)

- `npx tsc --noEmit`: passed.
- `node --test tests/*.test.ts`: **123 passed, 0 failed**.
- `npm run build`: passed.
- `python scripts/generate_capability_manifest.py` and
  `python scripts/verify_specs.py`: **ALL STRUCTURAL CHECKS PASSED**.
- Native desktop verification with the 3-page
  `s6-pdf-labels-verification.pdf`, whose `/PageLabels` numbers the sheets
  `Cover`, `i`, `ii`: the page selector showed those three labels; switching to
  sheet 2 showed meta `Page i`; searching `Front` showed `Page i · 1 match`.
- Screenshot: `docs/screenshots/s6/pdf-page-labels.png`. The verification PDF
  was removed from the Office workspace afterwards.

### Remaining for OF-22

- Image and image-XObject rendering, embedded-font metrics/encoding fidelity,
  page rotation and clipping, zoom/fit, text selection and copy, thumbnails,
  previous/next match and case-sensitive/whole-word search.

## Session 2026-12-28 — S6 HI PDF annotation surfaces slice (IMPLEMENTED; OF-23 now PARTIAL)

**Branch:** `freepi/s6-presentations`, continuing on top of `018dcee`.
**Commit:** `b5c1834` -- Add HI PDF highlight and note workflow.

### Outcome

- `PdfViewer` now accepts `annotations` and an `onAddHighlight` callback. A
  toolbar **Highlight** button turns the visual page into a drag surface; pointer
  drags create a normalised region (`x`, `y`, `w`, `h` in 0..1 page space), and a
  banner asks for an optional note before the highlight is saved. Existing
  highlight regions are drawn over the SVG page and a live draft rectangle shows
  while dragging.
- Office PDF tool gained an **Annotations** sidebar with a per-page note form, a
  highlight/page-note list with jump-to-page and delete, and a page counter.
  Annotations are loaded from and saved to `annotations.json` in the Office
  workspace.
- `Export annotated PDF` writes a new `-annotated.pdf` copy (never overwrites the
  source) using the existing `exportAnnotatedPdf` flatten helper, drawing highlight
  rectangles and note boxes into the page content.
- OF-23 was promoted from `unavailable` to `partial`; manifest counts are now
  0 implemented, 71 partial, 66 planned, 10 unavailable, 6 withdrawn.

### Verification (native Windows Tauri dev app)

- `npx tsc --noEmit`: passed.
- `node --test tests/*.test.ts`: **122 passed, 0 failed**.
- `npm run build`: passed.
- `python scripts/verify_specs.py`: **ALL STRUCTURAL CHECKS PASSED**.
- Native desktop verification with `s6-pdf-annotation-verification.pdf`: a drag
  created a highlight at page coordinates `{x:0.09,y:0.25,w:0.69,h:0.05}`; the
  annotation list showed the highlight and a second page note; `annotations.json`
  on disk matched the view; export produced
  `s6-pdf-annotation-verification-annotated.pdf`, which opened in the same reader
  with the baked highlight, note box and flattened “HI highlight …” / “HI note …”
  text visible.
- Screenshots: `docs/screenshots/s6/pdf-annotations.png` (annotating the source) and
  `docs/screenshots/s6/pdf-annotations-exported.png` (flattened result).

### Remaining for OF-23

- Underline, strikeout, ink and stamp annotations; text-selection anchoring rather
  than freehand rectangles; editing existing note text; configurable colours and
  tags; PDF-native annotation objects instead of flattened page content; and
  import/export of annotation sidecars.

## Session 2026-12-28 — S6 HI PDF basic visual rendering slice (IMPLEMENTED; OF-22 remains PARTIAL)

**Branch:** `freepi/s6-presentations`, continuing on top of `92b12f9`.
**Commit:** `906a906` -- Add basic HI PDF visual page rendering.

### Outcome

- Extended `app/src/lib/pdf-engine.ts` with a visual content-stream interpreter:
  graphics-state save/restore, CTM transforms, fill/stroke colours (RGB, grey,
  CMYK), line width, path construction (move, line, cubic/`v`/`y` Béziers,
  rectangles, close), all paint operators, and positioned text with font size and
  fill colour. `PdfPageText.graphics` now carries shapes and text items.
- `PdfViewer` renders a virtual page as SVG: white page, paths in a flipped
  coordinate group, text at page positions; added a Visual/Text toggle and default
  Visual view. Badge updated to “HI PDF · text layer + basic render”.
- Added a visual-extraction test (rectangle, line, text position/size) and CSS for
  the new SVG page view.
- OF-22 remains `partial`, now with the basic visual renderer's coverage and its
  missing areas recorded. Manifest: 0 implemented, 70 partial, 66 planned,
  11 unavailable, 6 withdrawn.

### Verification (native Windows Tauri dev app)

- `npx tsc --noEmit`: passed.
- `node --test tests/*.test.ts`: **120 passed, 0 failed**.
- `npm run build`: passed.
- `python scripts/generate_capability_manifest.py` and
  `python scripts/verify_specs.py`: **ALL STRUCTURAL CHECKS PASSED**.
- Native desktop verification with `s6-pdf-visual-verification.pdf`: Visual view
  drew 3 paths and 2 positioned text items; blue rectangle, orange circle, black
  line, white title and black body text render at the right positions.
- Text fill colour was corrected after the first check (text now follows the PDF
  fill colour, so the white title is no longer black).
- Screenshot: `docs/screenshots/s6/pdf-visual-render.png`.

### Remaining for PDF visual rendering

- Image XObjects, embedded font metrics/widths and encodings, clipping paths,
  opacity/ExtGState, patterns/shadings, rotation, zoom/fit, annotations and form
  widget appearances on the page, selection/copy and thumbnails.
- Search highlighting is available in Text view only; Visual view shows the page
  itself.

## Session 2026-12-28 — S6 HI PDF form filling slice (IMPLEMENTED; OF-24 PARTIAL)

**Branch:** `freepi/s6-presentations`, continuing on top of `942b747`.
**Commit:** `1c7cb4b` -- Add HI PDF AcroForm reading, filling and save.

### Outcome

- Added `app/src/lib/pdf-forms.ts`: detects AcroForm text, checkbox, radio,
  dropdown and option-list fields; reads names, required/read-only flags, options
  and values; fills values with pdf-lib and returns a new PDF byte array.
- Extended `app/src/components/PdfViewer.tsx` with a `Form fields (N)` toolbar
  toggle, a form panel with per-field controls, save status/error messages, and an
  `onSavePdf` callback. Files opened without a workspace save target remain
  read-only.
- Wired Office's PDF tool to save the filled PDF back to the opened workspace path
  via `workspaceStore.writeBinary` and reload the reader; added PDF form styles in
  `app/src/styles/app.css`.
- Added `app/tests/pdf-forms.test.ts` (4 tests) covering detection, values,
  fill/save round trips and partial updates.
- Moved OF-24 from `unavailable` to `partial`. Manifest: 0 implemented, 70 partial,
  66 planned, 11 unavailable, 6 withdrawn.

### Verification (native Windows Tauri dev app)

- `npx tsc --noEmit` (from `app`): passed.
- `node --test tests/*.test.ts` (from `app`): **119 passed, 0 failed**.
- `npm run build` (from `app`): passed (Vite 6.4.6).
- `python scripts/generate_capability_manifest.py` and
  `python scripts/verify_specs.py`: **ALL STRUCTURAL CHECKS PASSED**.
- Native desktop verification with a generated AcroForm PDF
  (`s6-pdf-form-verification.pdf`): Office → PDF → Form fields (3); edited
  `approval.name` from “Ada Lovelace” to “Grace Hopper”, checked
  `approval.approved`, selected `approval.rating` = “High”, clicked
  “Save filled PDF”, saw the success notification, and confirmed the values both
  in the reloaded form panel and by reading the saved file from disk.
- Screenshot: `docs/screenshots/s6/pdf-form-fill.png`.

### Remaining for PDF forms

- Multi-select dropdown/option lists, signature and push-button fields, form
  flattening, XFDF/JSON export, required-field validation and XFA forms.
- Form field widget rendering on the page is not yet shown visually; the field
  panel is the editing surface. Visual page rendering remains the next PDF slice.

## Session 2026-12-28 — S6 HI PDF reader slice (IMPLEMENTED; OF-22 remains PARTIAL)

**Branch:** `freepi/s6-presentations`, continuing on top of `62a8495`.
**Commit:** `7ee6a9c` -- Implement HI PDF document reader.

### Outcome

- Added the HI-owned PDF document model (`app/src/lib/pdf-engine.ts`): pdf-lib
  low-level object parsing with HI's own content-stream tokeniser, text layer with
  ToUnicode CMap decoding, metadata, page geometry/rotation, outline tree, and
  in-document search with hit counts and snippets.
- Replaced the unavailable PDF viewer state with a working HI reader
  (`app/src/components/PdfViewer.tsx`) used by Office PDFs and Research: page
  navigation, page selector, search box with hit chips and highlighted matches,
  outline sidebar, page metadata, and text-layer pages.
- Added PDF reader styles in `app/src/styles/app.css`.
- Added `app/tests/pdf-engine.test.ts` covering metadata/page geometry, text
  extraction, search and content-stream tokenisation.
- Moved OF-22 from `unavailable` to `partial`; corrected OF-23/OF-24 descriptions.
  Manifest: 0 implemented, 69 partial, 66 planned, 12 unavailable, 6 withdrawn.

### Verification (native Windows Tauri dev app)

- `npx tsc --noEmit` (from `app`): passed.
- `node --test tests/*.test.ts` (from `app`): **115 passed, 0 failed**.
- `npm run build` (from `app`): passed (Vite 6.4.6).
- `python scripts/generate_capability_manifest.py` and
  `python scripts/verify_specs.py`: **ALL STRUCTURAL CHECKS PASSED**.
- Native desktop verification with a generated two-page PDF
  (`s6-pdf-reader-verification.pdf`): Office → PDF lists the file; opening it
  shows the page 1 text layer, metadata (420 × 595 pt, 79 characters extracted),
  search for “revenue” returns `Page 1 · 1 match` with the match highlighted and
  the hit jumps to page 1, next-page navigation shows page 2 text and metadata,
  and the reader survives reload and file switching.
- Screenshot: `docs/screenshots/s6/pdf-reader-text-layer.png`.

### Remaining for S6 PDF

- Visual page rendering (vector paths, images, embedded fonts), zoom/fit/rotation,
  text selection/copy, page labels, thumbnails, previous/next match and
  case-sensitive/whole-word search.
- Annotation surfaces (highlight/underline/note/ink/stamps, annotation list),
  AcroForm detection/fill/save, XFDF and flatten export; the pdf-lib helper exists
  but is not wired to a UI.
- Search is text-layer only; pages without an extractable text layer are visibly
  flagged.

## Session 2026-12-28 — S6 HI diagram editor slice (IMPLEMENTED; OF-25/OF-26 remain PARTIAL)

**Branch:** `freepi/s6-presentations`, continuing on top of `41ed162`.
**Commit:** `5196b31` -- Implement native HI diagram editor for Office.

### Outcome

- Added the HI-owned diagram engine (`app/src/lib/office-diagrams.ts`): `.hidiagram`
  JSON round-trip, shape library/factory, page model, connector routing
  (straight/orthogonal/curved), arrowheads, SVG export, Draw.io XML import and
  Mermaid flowchart import, plus PDF export.
- Added the Office Diagrams editor (`app/src/components/DiagramPanel.tsx`): create/open,
  shape palette, select/pan/connect tools, drag-move with grid snap, inspector
  (label, shape, geometry, font, fill, stroke, text colour, connector routing/arrows),
  undo/redo, zoom/fit, grid toggle, multi-page add/delete/select, SVG/PNG/JPEG/PDF
  export, import/export, autosave every 30 s, and version history through the
  existing WorkspaceStore.
- Routed `.hidiagram` files to the Diagrams tool in Office and wired the diagram
  stylesheet into the workspace.
- Fixed new-shape placement so nodes are placed in non-overlapping grid slots instead
  of overlapping at the same origin.
- Updated `OF-25` and `OF-26` in the capability generator to PARTIAL with the actual
  delivered scope. The manifest is now 153 capabilities: 0 implemented, 68 partial,
  66 planned, 13 unavailable, 6 withdrawn.

### Verification (native Windows Tauri dev app)

- `npx tsc --noEmit` (from `app`): passed.
- `node --test tests/*.test.ts` (from `app`): **111 passed, 0 failed**.
- `npm run build` (from `app`): passed (Vite 6.4.6, 613 modules).
- `python scripts/generate_capability_manifest.py` and
  `python scripts/verify_specs.py`: **ALL STRUCTURAL CHECKS PASSED**.
- Native desktop verification in the Tauri 2 dev window (WebView2, Windows):
  launched the app, opened Office → Diagrams, created `Diagram-3.hidiagram`, added
  Process, Decision and Task shapes, renamed them `Start`, `Approve?` and `Ship`,
  connected `Start → Approve?` with an orthogonal arrow, dragged `Ship` in Select
  mode, saved, reloaded the app, reopened the file from the workspace file list and
  confirmed the file routes to Diagrams with all three nodes, the connector, labels
  and moved position intact. Also opened the existing `diagram.drawio`, which routed
  to Diagrams and imported as an empty `Imported` diagram (the file has no shapes).
- Inspected the saved workspace JSON on disk: nodes, positions, edge and page are
  correct.
- Screenshots: `docs/screenshots/s6/diagram-desktop-editor.png`,
  `diagram-desktop-connect.png`, `diagram-desktop-reopened.png`.

### Remaining for S6

- PDF text search, rendering, outline, annotations, form fill and flatten.
- Diagram gaps: swimlanes/pools, groups, layers, ruler guides, alignment/distribute,
  z-order, duplicate, find/replace, tags/filter, auto-layout, waypoint drag rerouting,
  full Mermaid diagram types, CSV and PlantUML import.
- 5-day week mode, CalDAV/Nextcloud sync, shared-calendar identity, recurring-task
  occurrence generation, assignee selection and combined filters.
- Presentation masters, shapes, animations, transitions, presenter timer/blank
  screen/notes-only print, and non-16:9 page sizes.
- Native Windows/Tauri release acceptance and a Thunderbird import check for calendar
  and task `.ics` exports.

Next execution point: continue S6 with the remaining PDF engine and the diagram gaps,
then finish the remaining calendar/task and presentation gaps before Wave 1 closure.

## Session 2026-12-28 — S6 calendar and tasks slice (IMPLEMENTED; OF-30/OF-31 remain PARTIAL)

**Branch:** `freepi/s6-presentations`, continuing the S6 presentation slice on top of
`94783d9`.
**Commit:** `86b86c7` -- Implement Office calendar and task management.
No changes were made to `main`, and no force-push was used.

### Outcome

- Added a native HI calendar in the Office workspace. It stores `.hicalendar` files,
  supports month/week/day/agenda views, multiple colour-coded calendars, visible/
  hidden calendars, event create/edit/delete, daily/weekly/monthly/yearly recurrence
  with interval, weekday, count and until controls, editing or deleting one occurrence
  or the whole series, and `.ics` import/export.
- Added a native HI task manager. It stores `.hitasks` files and supports list and
  kanban board views, search, status/priority/tag filters, sorting, title, due date
  and time, priority, status, description, assignee, tags, subtasks, recurrence rule
  fields, drag-and-drop status changes, and `.ics` VTODO import/export.
- Fixed iCalendar interoperability for edited occurrences: overrides are exported with
  the series `UID` and a `RECURRENCE-ID`, then re-imported as per-occurrence overrides
  rather than as unrelated extra events. Local UIDs retain their HI-defined IDs across
  export/import round trips.
- Updated `OF-30` and `OF-31` to PARTIAL with factual evidence. The capability manifest
  is now 153 capabilities: 0 implemented, 66 partial, 66 planned, 15 unavailable,
  6 withdrawn.

### Verification (Windows browser development target)

- `node --test tests/office-planning.test.ts`: **8 passed**.
- `npm test` (from `app`): **103 passed, 0 failed**.
- `npx tsc --noEmit`: passed.
- `npm run build` (from `app`): passed (Vite 6.4.6, 610 modules).
- Browser verification through Vite at `http://127.0.0.1:5173/`: created a weekly
  Monday meeting with three occurrences, edited only the second occurrence to
  "Hiring sync", saved and reloaded; created tasks with priority/tags/subtasks,
  switched list and board views, dragged "Prepare release notes" from In progress to
  Done, saved, exported `Tasks.ics`, and reloaded without losing data.
- Screenshots: `docs/screenshots/s6/office-calendar-month.png`,
  `office-calendar-agenda.png`, `office-tasks-list.png`, `office-tasks-board.png`, and
  `office-tasks-board-drag.png`.
- Independent subagent review was attempted, but helper-agent credits were exhausted
  before it produced findings. The slice was self-reviewed and verified with tests,
  type-check, build and browser checks; no independent review is claimed.

### Remaining for S6

- PDF text search, rendering, outline, annotations, form fill and flatten.
- HI diagram engine (`.hidiagram`, shapes/connectors, SVG/PNG/PDF export).
- 5-day week mode, CalDAV/Nextcloud sync, and shared-calendar identity for OF-30.
- Recurring-task occurrence generation, local-account assignee selection and an
  assignee/tag-filter combination for OF-31.
- Presentation masters, shapes, animations, transitions, presenter timer/blank
  screen/notes-only print, and non-16:9 page sizes.
- Native Windows/Tauri acceptance and a Thunderbird import check for the exported
  calendar/task `.ics` files remain outstanding. The browser pass and round-trip unit
  tests are not native release acceptance.

Next execution point: continue S6 with the remaining PDF and diagram engines, then
finish the remaining calendar/task and presentation gaps before returning to Wave 1
closure and the later programme waves.

## Session 2026-12-28 — S6 presentations slice (IMPLEMENTED; OF-18 remains PARTIAL)

**Branch:** `freepi/s6-presentations`, based on the integration baseline
`296a228b843e46a1629358479a41ee5860785a0d`.
**Commit:** `94783d9` -- Implement native HI presentations for Office.
No changes were made to `main`, and no force-push was used.

### Outcome

- Added a native HI-owned presentation editor in the Office workspace. It supports
  new/open, PPTX import, `.hislides` native persistence, slide add/duplicate/delete/
  reorder, editable layouts/title/body/colors/image/caption/notes, deck themes,
  history restore, PPTX export, and presenter view with notes, next-slide preview,
  and keyboard navigation.
- Added presentation commands to the command palette and a matching sidebar icon.
- Hardened imported `.hislides` data so malformed title/body/notes fields cannot
  crash the interface, background/accent values must be hex colors, and embedded
  images must be PNG/JPEG/GIF/WebP data URLs (no remote tracking URLs).
- Updated `OF-18` to describe the real presentation slice while keeping masters,
  shapes, animations, transitions and 4:3/custom-size support explicitly missing.
  `OF-19` and `OF-21` are PARTIAL because placeholder editing and presenter notes
  now work but their remaining shape and presenter features do not.
- Capability manifest remains 153 capabilities: 0 implemented, 64 partial, 68
  planned, 15 unavailable, 6 withdrawn.

### Verification (Windows browser development target)

- `node --test tests/office-slides.test.ts`: **8 passed**.
- `npm test` (from `app`): **95 passed, 0 failed**.
- `npm run build` (from `app`): passed (`tsc --noEmit` and Vite 6.4.6).
- Browser verification at 1440x1000 through Vite: created a presentation, added and
  edited a slide, switched to Dusk Copper, saved, opened presenter view, and
  exported `Presentation.pptx`. Reopening that PPTX in HI restored all three slides
  and the speaker notes.
- Screenshots: `docs/screenshots/s6/presentation-editor-1440x1000.png`,
  `presentation-editor-dusk-1440x1000.png`, and
  `presentation-presenter-1440x1000.png`.

### Remaining for S6

- PDF text search, rendering, outline, annotations, form fill and flatten.
- HI diagram engine (`.hidiagram`, shapes/connectors, SVG/PNG/PDF export).
- Calendar and tasks, including iCalendar import/export and recurrence.
- Presentation masters, shapes, animations, transitions, presenter timer/blank
  screen/notes-only print, and non-16:9 page sizes.
- Native Windows/Tauri acceptance for the new editor has not been run; the browser
  pass is UI evidence, not native release acceptance.

Next execution point: continue the S6 Office slice with PDF/diagrams/calendar/tasks,
then return to Wave 1 closure items and the remaining programme waves.

## Session 2026-12-28 — S5 security + UI-01 integration baseline (IMPLEMENTED; S4/S5 remain PARTIAL)

**Branch:** `freepi/integrated-s5-ui01-baseline`, created from
`freepi/ui-01-reference-aligned-workspace-experience` at
`f19cba6fb890b39154b1aada1c1f7c42465aece4`.

**Merged source:** `freepi/s5-final-security-hardening` at
`73ded44742e870dcfb45b0722e056880a3dc3e76`.

`main` was not modified, no source branch was rewritten, and no force-push was used.
Profile-creation recovery was already included through UI-01 ancestry
(`fa1b7f38fd67b309b65af3be58b6eee642830b50`). This is an integration branch only;
no new sprint or UI-02 work was started. S4 and S5 remain **PARTIAL** until native
Windows acceptance and the required interactive release verification are completed.

### Integration outcome

- **Merge, not replacement:** UI-01 and `freepi/s5-final-security-hardening` were
  combined with a merge so both source histories remain intact. The only content
  conflicts were in `HANDOFF.md`, `app/src-tauri/src/lib.rs`, and
  `app/src-tauri/src/vault.rs`.
- **Conflict resolution:** `lib.rs` keeps the UI/profile-recovery code and adds the
  S5 restore-safety checks. `vault.rs` takes the S5 safety-root, restore-rollback
  phase and restore-from-safety logic while preserving the profile-creation intent
  implementation and all recovery tests. No functional work from either side was
  discarded.
- **Combined security behavior:** recovery requires authentication and verifies both
  the creation-intent MAC and the existing audit chain; public append cannot bootstrap
  a missing chain; workspace/profile restores remain transactional and reject
  symlinked or junctioned safety roots; profile rollback has a durable `rolling-back`
  phase.
- **New integration regression:**
  `profile_creation_recovery_rejects_an_existing_tampered_audit_chain` covers the
  combined profile-recovery and audit-verification boundary.
- **Preserved deliverables:** UI-01 topbar/navigation, Obsidian and existing themes,
  self-hosted typography, WorkspaceAtlas and accessible inspector, Home overview with
  recent work, and all seven destinations; S5 audit/bootstrap hardening, transactional
  restore/journal recovery, path and link protections, and profile-creation crash
  recovery.

### Verification (Windows)

- `cargo test --all-targets` (from `app/src-tauri`): **68 passed, 0 failed**.
- `npm test` (from `app`): **87 passed, 0 failed**.
- `npm run build` (from `app`): passed (`tsc --noEmit`, Vite 6.4.6, 602 modules).
- `cargo fmt --all -- --check`: **clean**.
- `python scripts/verify_specs.py`: **ALL STRUCTURAL CHECKS PASSED**.
- `cargo clippy`: unavailable on the installed stable toolchain
  (`cargo-clippy.exe` is not installed).
- Full Tauri release build: **passed** (`npm run tauri build`), producing the MSI
  and NSIS installers. Automated build output alone does not constitute native
  Windows acceptance.

The detailed integration record, security review, retained source tips and
limitations are in
[`docs/INTEGRATION_S5_UI01.md`](docs/INTEGRATION_S5_UI01.md).

### Limitations

- Native Windows acceptance, multi-DPI/font checks, interactive restore/recovery
  checks and installer workflow verification remain outstanding.
- Creation-intent durability is fsynced at file level; a portable directory-entry
  fsync after rename is not available, so sudden-power-loss semantics are not proven.
- Windows link tests use a junction fallback when unprivileged symlink creation is
  unavailable.

Recommended next step: finish native acceptance for S4, S5 and UI-01 on this branch
before starting S6. No sprint beyond this integration was started.

---

## Session 2026-12-28 — UI-01 reference-aligned workspace foundation (IMPLEMENTED; native acceptance pending)

**Branch:** `freepi/ui-01-reference-aligned-workspace-experience`, created after the
completed S5 profile-creation recovery branch (`fa1b7f3`; S5 documentation commit
`5de4765`).

**Implementation commit:**
`e1280ec8188ed2aab65929984eec358e0d0cc913`.

`main` was not modified and no force-push was used. S4 and S5 remain **PARTIAL**;
native Windows acceptance and the full Tauri release build remain outstanding. UI-01
is a separate UI track item and does not alter S5 audit or profile-creation authority.

### Delivered

- Replaced the global left rail with a reference-aligned topbar carrying the HI
  brand, Home plus all seven workspace destinations, search/command trigger,
  engine readiness, theme cycle, Help and Settings. Existing workspace canvases,
  overlays, shortcuts, notifications and status bar behavior were preserved.
- Added the `obsidian` theme as the default for new sessions, kept the existing
  four themes, and bundled the three OFL-licensed reference font families locally
  with their license texts and notices.
- Added reusable `WorkspaceAtlas` primitives with CSS discipline artwork,
  accessible flip faces, pointer and keyboard operation, and a shared inspector
  dialog. Focus stays on the visible face after a flip; the inspector traps Tab
  and restores focus when it closes.
- Rebuilt Home as a reference-aligned overview using real workspace, recent-work
  and engine data. Recent-work rows open through the shared context. Shared file
  explorers now record normal file opens in that persisted recent-work model.
- Kept each workspace's own layout and tools. Code now treats Obsidian as a dark
  theme. The reference deck and checklist were intentionally deferred because HI
  has no corresponding persisted pin/task model in this slice.

The reference inspection, source-hash record, component mapping and detailed
verification record are in
[`docs/UI-01_REFERENCE_ALIGNED_WORKSPACE.md`](docs/UI-01_REFERENCE_ALIGNED_WORKSPACE.md).

### Verification (Windows)

- `npm test`: **87 passed, 0 failed**.
- `npm run build`: **passed** (`tsc --noEmit` and Vite 6.4.6, 602 modules).
- `cargo test --all-targets`: **63 passed, 0 failed**.
- `cargo fmt --all -- --check`: **clean**.
- Chromium browser-preview checks: all eight destinations, real recent-work flow,
  theme persistence, pointer and keyboard card flip, inspector navigation, Tab
  containment, Escape focus restoration, and no horizontal overflow at 1366×768,
  1440×900, 1920×1080, 1024×768 and 860×700. Screenshots are under
  `docs/screenshots/ui-01/`.
- `cargo clippy` remains unavailable on the installed stable Rust toolchain; no
  Rust logic changed in UI-01.

### Limitations and next steps

- This is **not** a native Windows acceptance run. Launch the Tauri build and
  repeat the interaction, font-rendering and multi-DPI checks in a native window.
- Deep workspace recomposition remains future work. The shared shell, tokens and
  atlas primitives are ready for workspace-specific panels, but Office ribbons,
  Code panels, Design modes, Architecture trees, Research panes, Clinical context
  and Infrastructure detail were not rebuilt in this slice.
- The reference's deck and persisted checklist surfaces remain deferred until HI
  has real pinned-work and task records.
- Do not merge to `main` until the outstanding native acceptance and visual review
  are completed.

---

## Session 2026-12-28 — S5 profile-creation recovery (IMPLEMENTED; S4/S5 remain PARTIAL)

**Branch:** `freepi/s5-profile-creation-recovery`, created from verified
`freepi/s5-security-followup` at
`fda46a6280d680ec91bb266aedb7686e1328f918`.

**Implementation commit:**
`fa1b7f38fd67b309b65af3be58b6eee642830b50`.

`main` was not modified and no force-push was used. S6 was not started. S4 and S5
remain **PARTIAL**; native Windows acceptance and the full Tauri release build are
still outstanding. This is the Stage 1 security recovery record; UI-01 is deliberately
separate from this commit.

### Fix

Profile creation previously wrote metadata, then the keystore (with the genesis
audit anchor), then the initial `profile.created` audit entry. A crash between those
steps could leave a profile with no audit file. Public audit append correctly refuses
to bootstrap an existing profile, so that interrupted profile was stranded.

The creation path now:

- Writes a durable, MAC-authenticated
  `.profile-creation.v1.json` intent **before** metadata or keystore state. The intent
  binds the profile id, exact metadata, and the complete keystore (including the
  genesis audit anchor) under an HMAC derived from the profile audit key. The file is
  fsynced and committed with a new-file-safe rename.
- Recovers only after the caller has authenticated the profile with its password or
  recovery key. The intent MAC is verified with the DEK-derived audit key; missing
  metadata or keystore may then be reinstalled from the authenticated intent.
- Completes a missing chain only when it is genuinely the first creation state: the
  keystore must authenticate the genesis anchor. The initial `profile.created` entry
  is appended through the internal `AuditWriteAuthority::ProfileCreation` path, never
  through public section-level append authority.
- Finalizes an intent only after the initial entry is durable. A crash between the
  initial commit and intent removal is reconciled by verifying the existing chain and
  confirming its first entry is `profile.created`; repeated recovery does not append
  duplicates.
- Runs reconciliation during password unlock, recovery-key unlock, and recovery-key
  password reset, returning the profile to a normal verified state.
- Rejects malformed, truncated, wrong-version, wrong-profile, MAC-tampered, metadata-
  inconsistent, and keystore-inconsistent intents.
- Preserves the established-profile security failure: if a previously advanced profile
  has its audit chain deleted, even an otherwise valid lingering creation intent is
  rejected because the keystore no longer authenticates the genesis state. Public
  `append_audit` remains `ExistingProfile`-only and never gains bootstrap authority.

Encryption, keystore integrity checks, keyed audit verification, legacy structural
verification and migration behavior are otherwise unchanged.

### Regression tests and verification (Windows)

- Rust (`cargo test --all-targets`): **63 passed, 0 failed**, including:
  `profile_creation_finalizes_the_creation_intent_after_the_first_audit_entry`,
  `profile_creation_recovers_from_each_pre_audit_interruption`,
  `profile_creation_recovery_finalizes_after_the_initial_audit_commit`,
  `profile_creation_recovery_does_not_bootstrap_a_deleted_established_chain`,
  `profile_creation_recovery_rejects_tampered_and_malformed_intents`, and
  `public_append_with_forged_creation_event_cannot_bootstrap_a_missing_chain`.
- TypeScript tests (`npm test`): **87 passed, 0 failed**.
- Frontend production build (`npm run build`): **succeeded** (601 modules).
- `python scripts/verify_specs.py`: **ALL STRUCTURAL CHECKS PASSED** (153 capability/GTR IDs).
- `cargo fmt --all -- --check`: **clean**.
- `cargo clippy --version`: **not available** — `cargo-clippy.exe` is missing from
  the installed stable toolchain.

### Remaining limitations

- **S4: PARTIAL** and **S5: PARTIAL** remain accurate. Native Windows acceptance and
  the full Tauri release build are still required before either can be accepted.
- Creation interruption tests use deterministic injected panics at each stage; they do
  not simulate physical power loss or disk-cache loss. The intent file itself is
  fsynced, while parent-directory fsync remains Unix-only, as recorded elsewhere.
- **D-12** remains: a legacy static-anchored, non-empty chain cannot detect tail
  truncation until its first keyed append.
- UI-01 reference-aligned workspace work is not part of this S5 security commit and
  must use its own branch after this security stage.

---

## Session 2026-12-27 — S5 security review follow-up (IMPLEMENTED; S4/S5 remain PARTIAL)

**Branch:** `freepi/s5-security-followup`, based on `kiro/s5-security-hardening`
at `4bbe7efeee7a7e3e673ed0b6dbad5e8964bd524c`.

**Implementation commit (code and regression tests):**
`724585691e35072804aa0388957fc1c15432a860`.

`main` was not modified and no force-push was used. S6 was not started. S4 and S5
remain **PARTIAL**; native Windows acceptance and the full Tauri release build are
still outstanding.

### Follow-up fixes

1. **Audit verification now requires a legitimate missing-chain state.** In
   `verify_audit_file_keyed`, a keyed context (profile/key supplied) no longer
   verifies a missing chain merely because the anchor is absent. A missing file is
   accepted only when the profile, audit key, and keystore anchor authenticate the
   explicit genesis state (`audit_anchor_hex(..., 0, "genesis")`). Missing anchors,
   non-genesis anchors, and incomplete keyed contexts fail verification. The public
   append path still cannot bootstrap a missing chain. Legacy structural verification
   without profile/key context and legitimate legacy-chain migration are preserved.
2. **Workspace operations now share one process-wide lock.** Every workspace Tauri
   command (list, read text/binary, write text/binary, create folder, delete, rename,
   history, restore snapshot, import, export, transfer, and file-path lookup) takes
   `WORKSPACE_IO_LOCK` before touching workspace state. Workspace backup and restore
   continue to take the same lock. Startup workspace recovery uses the locked path,
   and workspace access re-runs recovery before using the root. No command acquires
   the lock twice.
3. **Workspace restore is journal-backed and recoverable.** A durable
   `.workspace-restore-journal.json` records the relative root, staging, original, and
   safety paths and is fsynced before any destructive rename. Recovery runs before
   workspace access (including at app startup), rolls back an interrupted pre-commit
   swap, completes an interrupted post-commit swap, and cleans up only after the new
   root is valid. Journal reads reject symlinks, non-files, oversized files, malformed
   JSON, unsupported versions, path traversal, wrong prefixes, and unsafe paths.
   Journal write failures and cleanup/rollback failures are surfaced rather than
   swallowed; the journal remains for inspection/recovery. Workspace root and startup
   profile-restore recovery failures now fail startup instead of being logged and
   ignored.

### Regression tests and verification (Windows)

- Rust (`cargo test --all-targets`): **57 passed, 0 failed**.
  - Missing chain + missing anchor, deleted chain, genesis-only acceptance, and
    legacy migration coverage: `audit_missing_chain_requires_or_authenticates_genesis_state`
    plus the existing legacy/bootstrap audit tests.
  - Workspace concurrency: `workspace_io_lock_serializes_until_the_restore_scope_releases`.
  - Restore recovery after journal-before-swap, root rename, staging rename, old-root
    cleanup, and fresh-root journal crash:
    `workspace_restore_recovers_after_journal_before_swap`,
    `workspace_restore_recovers_after_root_rename_before_commit`,
    `workspace_restore_recovers_after_staging_rename_before_cleanup`,
    `workspace_restore_recovers_after_old_root_cleanup_before_journal_removal`,
    and `workspace_restore_fresh_root_completes_after_journal_crash`.
  - Journal path-safety tests: `workspace_restore_journal_rejects_path_traversal` and
    `workspace_restore_journal_rejects_symlinked_staging`.
- TypeScript tests (`npm test`): **87 passed, 0 failed**.
- Frontend production build (`npm run build`): **succeeded** (601 modules).
- `python scripts/verify_specs.py`: **ALL STRUCTURAL CHECKS PASSED** (153 capability/GTR IDs).
- `cargo fmt --all -- --check`: **clean**.
- `cargo clippy --lib --tests`: **not available** —
  `cargo-clippy.exe` is missing from the installed toolchain.

### Remaining limitations

- **S4: PARTIAL** and **S5: PARTIAL** remain accurate. Native Windows acceptance and
  the full Tauri release build are still not completed.
- Restore crash coverage uses deterministic injected panics before/after each
  destructive stage; it does not simulate OS power loss or disk-cache loss. The
  journal file is fsynced, while parent-directory fsync is Unix-only (not portable to
  Windows).
- **D-12** remains: a legacy static-anchored, non-empty chain still cannot detect tail
  truncation until its first keyed append.
- Workspace restore still cannot guarantee behavior under an external process that
  ignores the in-process lock; the lock protects HI's own commands and backup/restore
  paths.

---

## Session 2026-12-27 — S5 security hardening resumed (IMPLEMENTED; S4/S5 remain PARTIAL)

**Working branch:** `kiro/s5-security-hardening`, created from the verified checkpoint
`e3f2dbe5cb938ad91cd3ddeb3a6d9437905e48c6` (`origin/ninja/full-roadmap-execution`).
The original dirty workspace (`C:\Users\earne\Downloads\HI`) was not changed. `main`
was not modified, no force-push was used, and S6 was not started.

### S5 defects corrected

1. **Audit bootstrap bypass (root cause: event name was treated as authority).**
   `append_audit_inner` now takes an internal `AuditWriteAuthority`. Only the genuine
   profile-creation path may bootstrap a missing audit file; the public
   `Vault::append_audit` / `vault_append_audit` path always uses `ExistingProfile`.
   A caller-controlled `profile.created` event can no longer recreate a deleted chain.
2. **Legacy audit-chain deletion (root cause: legacy anchor was accepted for a missing
   file).** Missing-file verification rejects all non-genesis anchors, including the
   legacy static anchor. A legacy static anchor is accepted only when a non-empty chain
   still exists, preserving legitimate migration; the next keyed append still advances
   it to the tail-anchor format. An empty chain with a legacy anchor is rejected.
3. **Non-transactional workspace restore (root cause: files were written to the live
   root while archive entries were still being decoded).** Workspace restore now extracts
   and fully validates the archive into a sibling staging directory, snapshots the
   existing root, swaps via rename, and rolls back the swap on commit failure. A late
   malformed/oversized/traversal entry cannot partially overwrite live files.

### Restore-journal hardening

- Reads reject a symlinked or non-regular journal and cap journal size at 64 KiB.
- Journal writes use an exclusively created temp file, fsync, and rename; cleanup is
  performed on failure.
- Staging and safety directories use fresh uniquely created names
  (`.restore-<profile>-...`, `<profile>-...`) to avoid pre-existing path/symlink reuse.
- Recovery rejects symlinked targets and orphan `.restore-*` symlinks before cleanup;
  rollback and staging cleanup reject symlinked profile/staging directories.
- Workspace staging/safety allocation also uses symlink-safe unique directories.

### Regression tests added

- `audit_public_append_cannot_bootstrap_a_missing_chain`
- `audit_legacy_static_anchor_does_not_authorize_missing_or_empty_chain`
- `workspace_restore_late_failure_leaves_live_workspace_untouched`
- `workspace_restore_rejects_traversal_before_live_mutation`
- `workspace_restore_commits_only_after_full_staging`

### Verification executed (this session, Windows)

- `cargo fmt --all`: clean; no formatting drift.
- Rust library test suite (`cargo test --lib --no-fail-fast`, with the existing
  dependency cache): **48 passed, 0 failed**.
- TypeScript tests (`npm test`): **87 passed, 0 failed**.
- Frontend production build (`npm run build`): **succeeded** (601 modules).
- `python scripts/verify_specs.py`: **ALL STRUCTURAL CHECKS PASSED** (153 capability/GTR IDs covered).
- `cargo clippy --lib --tests`: **not available** in the installed toolchain
  (`cargo-clippy.exe` missing); install with `rustup component add clippy`.
- Full Tauri `cargo build --release` / native Windows acceptance: **not run in this
  pass**. These remain S4/S5 acceptance gates.

### Remaining S5/S4 limitations

- **S4: PARTIAL** and **S5: PARTIAL** remain accurate.
- Native Windows desktop acceptance and full Tauri release build are still outstanding.
- **D-12** remains: a legacy-anchored, non-empty chain still cannot detect tail
  truncation until its first keyed append.
- Native Windows journal-symlink tests were not added because creating symlinks is not
  reliably permitted in the test environment; the production checks are in place.

The pause entry below records the earlier pause state. This session supersedes it for
the S5 security-hardening work only; S4/S5 are still not accepted.

---

## DEVELOPMENT PAUSED — 2026-12-27

**Status: HI is PAUSED, not complete.** Development is paused until a sustainable AI coding-agent arrangement (without restrictive session limits or unaffordable usage costs) is established. No further implementation was performed after the pause was requested.

- **Branch:** `ninja/full-roadmap-execution`
- **Final commit SHA (before this pause-doc commit):** `36ae8dd41efaa5f2bed56f13562a2e3fdd765baa`
- **Base checkpoint:** `918f7c687eb07b0daf233df5b03701d407ad20d9` (`kiro/s5-integration-review`)
- **Remote:** `origin/ninja/full-roadmap-execution` matches the final local commit (see "Resuming development" below for the exact verification command).
- `main` was **not** modified. Nothing was merged into `main`. No force-push was used. All pre-existing branches were preserved.

### Work completed (on this branch)

1. **S5 audit tail-anchor hardening** — `app/src-tauri/src/vault.rs`
   - Missing chain file detected when the keystore holds a non-genesis/non-legacy anchor (complete-deletion detection).
   - Per-entry MAC comparison uses `constant_time_eq`.
   - Legacy static anchor (`hi.audit.anchor.v1|`) accepted only for migration; per-entry MACs still fully verified.
   - `None` anchor with keyed entries present is rejected (no silent re-anchoring); `None` anchor with zero keyed entries preserves legacy unkeyed history.
   - Keystore read/parse failure is a hard error, never a skipped check.
   - Crash-safe write-ahead `pending_audit_anchor` on `Keystore` with roll-forward / roll-back recovery.
2. **S5 restore-journal hardening** — `app/src-tauri/src/vault.rs`
   - `path_is_under` rejects `..` components; new symlink-safe `path_is_safe_direct_child`.
   - Profile-specific staging (`.restore-{profile_id}-…`) and safety (`{profile_id}-…`) name validation.
   - Unique safety snapshot directory names.
   - Rewrote `journal_staging_not_deleted_as_orphan` to prove recovery from journal-owned staging.
3. **History snapshot collision fix** — `app/src-tauri/src/contracts.rs` (`next_snapshot_id`, `max(now_ms, max_existing+1)`).
4. **Decision register** — `docs/LIMITATIONS_AND_UNRESOLVED_DECISIONS.md`: kept DICOM as **D-6**; reassigned audit migration to **D-12** with documented legacy static-anchor limitation.
5. **Part 5C security surface audit + fixes**
   - SVG chart/sparkline XSS fix: new `app/src/lib/spreadsheet/svg-safety.ts` (`escSvg`, `safeSvgColor`, `safeSvgNumber`), applied in `charts.ts`, `data-ops.ts`, `relational.ts`; new `app/tests/svg-safety.test.ts` (6 tests).
   - Workspace `restore_backup` in `app/src-tauri/src/lib.rs` now enforces `RestoreLimits` (archive/entry/total/manifest caps), matching the profile restore path.
   - Verified markdown, rich-HTML import (mammoth/xmlEscape), print-preview, and zip extraction (`enclosed_name`) are safe.

### Work still unfinished

- **S4: PARTIAL** — document engine (OF-1..OF-10) implemented with broad DOCX/ODT round-trip tests, but native Windows document workflow acceptance is not demonstrated.
- **S5: PARTIAL** — security fixes implemented and tested, but the full Tauri `cargo build --release` and native Windows verification are outstanding.
- **S6–S20: not started.**
- Outstanding decisions: D-2 (Argon2id parameter migration path), D-12 legacy static-anchor limitation (tail truncation undetectable until first keyed append), audit chain stored hash-only in backups.

### Actual verification results (this session, in the Linux sandbox)

- Rust tests (lightweight harness compiling `vault.rs` + `contracts.rs` without the Tauri/webkit dependency): **43 passed, 0 failed**.
- TypeScript tests (`node --test tests/*.test.ts`): **87 passed, 0 failed**.
- `npm run build` (`tsc --noEmit` + vite production build): **succeeded**.
- `cargo fmt --check`: **clean**.
- `cargo clippy` (harness lib): **warnings only, no errors**.
- `python3 scripts/verify_specs.py`: **ALL STRUCTURAL CHECKS PASSED**.
- Full Tauri `cargo build --release`: **not run** (sandbox has 3.8 GB RAM / disk limits). Must be run in a full build environment before S5 can be accepted.

### Outstanding defects / blockers

- Native Windows acceptance (S4/S5) cannot be executed in this Linux sandbox.
- Full Tauri release build cannot be executed in this sandbox (disk/RAM).
- D-12: legacy-anchored profiles are protected only by per-entry MACs + static anchor until their first keyed append.
- D-2: Argon2id baseline is below the OWASP 64 MiB target; raising cost needs a keystore migration path.

### Resuming development — precise instructions

1. Clone/fetch from GitHub and check out the branch:
   ```
   git clone https://github.com/ernestkibz/HI.git
   cd HI
   git fetch origin
   git checkout ninja/full-roadmap-execution
   git log -1 --format='%H %s'
   ```
   Confirm the HEAD equals the final commit SHA recorded above (or the commit of this pause-doc entry, whichever is latest on the branch).
2. Read in order: `docs/DOCUMENT_SCOPE_AND_OWNERSHIP.md`, `.kiro/specs/hi-unified-ecosystem/requirements.md`, `.kiro/specs/hi-unified-ecosystem/FEATURE_INVENTORY.md`, `docs/SPRINT_ROADMAP.md`, `docs/MASTER_PRODUCT_PLAN.md`, `docs/PLATFORM_ARCHITECTURE_PLAN.md`, `docs/LIMITATIONS_AND_UNRESOLVED_DECISIONS.md`, `docs/COMPLETION_MATRIX.md`, then the session entries below in this file.
3. Install dependencies: `cd app && npm ci`; Rust toolchain via rustup; Tauri system deps for the target OS.
4. Reproduce the baseline before changing anything:
   ```
   cd app && node --test tests/*.test.ts
   npm run build
   cd src-tauri && cargo fmt --check
   python3 ../../scripts/verify_specs.py
   ```
   On a full Windows build machine also run `cargo test`, `cargo clippy`, `cargo build --release`.
5. Highest-priority incomplete dependency: finish S4/S5 acceptance (native Windows document workflows + full release build), then continue S6 onward in dependency order. Do not start S6 while S4/S5 acceptance is unmet unless explicitly directed.
6. Keep S4 and S5 PARTIAL until their acceptance is actually demonstrated. Never mark unfinished capabilities complete. Never merge to `main`; never force-push.

---

## Session — S5 security re-review: audit tail-anchor, restore journal, D-12 (IMPLEMENTED)

**Working branch:** `ninja/full-roadmap-execution`, based on checkpoint `918f7c687eb07b0daf233df5b03701d407ad20d9` (the S5 three-issue correction plan commit on `kiro/s5-integration-review`). `main` was not modified and nothing was merged to `main`.

### Context

The prior planning entry below recorded a plan at `856dd45`; the plan itself was committed as `918f7c6`. This session independently implemented and hardened the S5 audit-anchor and restore-journal fixes against the governing acceptance criteria, correcting defects in the plan's approach (notably: the plan's Fix 1 would have silently skipped the tail check for legacy anchors and treated a missing anchor as "no check" — that is the "silently repair invalid audit state" defect the directive forbids).

### Implemented changes

**Audit tail-anchor (`app/src-tauri/src/vault.rs`)**
- Added `AUDIT_ANCHOR_DOMAIN_V1_LEGACY` (`hi.audit.anchor.v1|`) and `audit_anchor_hex_legacy()` to recognise the old static anchor format.
- `verify_audit_file_keyed`: missing chain file is now detected when the keystore holds a non-genesis/non-legacy anchor (complete-deletion detection); per-entry MAC comparison switched to `constant_time_eq`; final anchor check accepts the current tail anchor, the genesis anchor (only when there are zero keyed entries), or the legacy static anchor (migration only — per-entry MACs still fully verified). A `None` anchor with keyed entries present is rejected as possible anchor removal; a `None` anchor with zero keyed entries preserves legacy unkeyed history.
- `append_audit_inner`: resolves the stored anchor through `recover_pending_audit_anchor()` (keystore read/parse failure is a hard error, never a skipped check) and verifies the chain against it before appending, so tail truncation is blocked both during unlock and before direct appends.
- Crash-safe two-file update via a `pending_audit_anchor` field on `Keystore` (write-ahead intent): `write_pending_audit_anchor()` before the entry is persisted, `commit_audit_anchor()` after `sync_data()`. Recovery rolls forward when the chain tail matches the pending anchor (MAC-verified) and rolls back otherwise — it never silently repairs a tampered chain.
- `Vault::verify_audit`: a keystore read failure now returns an invalid verification result instead of falling back to `None`.

**Restore journal (`app/src-tauri/src/vault.rs`)**
- `path_is_under` now rejects `..` components.
- Added `path_is_safe_direct_child()`: no `..`, exact parent match, not a symlink, and canonical containment.
- `recover_interrupted_restores` validates the journal staging path as a profile-specific direct child (`.restore-{profile_id}-…`) and the safety path as a profile-specific direct child of `backups/restore-safety/` (`{profile_id}-…`).
- Safety snapshot directory names now include a monotonic counter for uniqueness.
- Rewrote `journal_staging_not_deleted_as_orphan` so it actually proves branch 2: staging holds a unique `replacement-marker.txt`, target is removed before recovery, and the marker is asserted present in the committed target.

**History snapshot fix (`app/src-tauri/src/contracts.rs`)**
- `snapshot_if_needed` used `now_ms()` for the snapshot id, so rapid writes in the same millisecond overwrote snapshots. Added `next_snapshot_id()` returning `max(now_ms, max_existing + 1)` (id stays numeric-only, validated by `restore_snapshot`). Fixed two previously flaky contract tests.

**Decision register (`docs/LIMITATIONS_AND_UNRESOLVED_DECISIONS.md`)**
- Preserved the original DICOM decision as **D-6**; reassigned the audit tail-anchor migration decision to **D-12** and documented the legacy static-anchor limitation (a legacy-anchored profile is protected only by per-entry MACs + static anchor until its first keyed append).

### New tests (10) + 1 rewritten

`audit_tail_truncation_blocked_during_unlock`, `audit_tail_truncation_blocked_before_append`, `audit_corrupted_anchor_cannot_be_silently_repaired`, `audit_missing_anchor_with_keyed_entries_rejected`, `audit_complete_file_deletion_detected`, `audit_keystore_unreadable_fails_append`, `audit_legacy_static_anchor_migrates_on_first_keyed_append`, `audit_interrupted_append_rolls_forward`, `audit_interrupted_append_rolls_back_when_entry_missing`, `restore_safety_path_traversal_rejected`, plus the rewritten `journal_staging_not_deleted_as_orphan`.

### Verification results (actual, this session)

- Rust tests (lightweight harness compiling `vault.rs` + `contracts.rs` without the Tauri/webkit dependency, due to sandbox disk/RAM limits): **43 passed, 0 failed**.
- TypeScript tests (`node --test tests/*.test.ts`): **87 passed, 0 failed** (81 existing + 6 new SVG-safety tests).
- `npm run build` (`tsc --noEmit` + vite production build): **succeeded** (600 modules).
- `cargo fmt --check`: **clean**.
- `cargo clippy` (harness lib): **completes, warnings only, no errors**.
- `python3 scripts/verify_specs.py`: **ALL STRUCTURAL CHECKS PASSED**.
- Full `cargo build --release` for the Tauri crate was **not** run in this sandbox (disk/RAM constraints); it must be run in a full build environment before S5 is accepted.

### Part 5C security-surface audit (this session)

Audited the other user-controlled rendering/IO surfaces for injection and traversal:

- **SVG chart/sparkline rendering (fixed).** `renderChartSvg`, `renderSparklineSvg` and `renderBarChartSvg` interpolated workbook-controlled values (series `color`, sparkline `color`/`highColor`/`lowColor`/`negativeColor`, `width`/`height`, chart `type`, relational chart `title`/labels) directly into SVG markup that is rendered via `dangerouslySetInnerHTML`. A crafted imported workbook could break out of a `fill="..."` attribute. Added `app/src/lib/spreadsheet/svg-safety.ts` (`escSvg`, `safeSvgColor`, `safeSvgNumber`) and applied it across `charts.ts`, `data-ops.ts`, `relational.ts`. Added `app/tests/svg-safety.test.ts` (6 tests) covering payloads such as `red" onload="alert(1)` and `#fff"/><script>…`.
- **Markdown rendering (verified safe).** `renderMarkdown` escapes HTML before inline transforms and only emits `https?://` links.
- **Rich-HTML import (verified safe).** DOCX via mammoth (sanitised output); ODT builder uses `xmlEscape` on all text; print-preview uses `escHtml` on cell/header/footer text.
- **Archive extraction.** Both profile and workspace restore use `ZipArchive` `enclosed_name()` (zip-slip safe) plus `sanitize_workspace`/`safe_rel`. The workspace `restore_backup` in `lib.rs` previously lacked resource caps; added `RestoreLimits` enforcement (archive size, entry count, per-entry size, manifest size, aggregate decompressed total) to match the profile restore path.
- **File paths / persistence.** `safe_rel`, `sanitize_workspace`, `path_is_under`/`path_is_safe_direct_child` validated and tested.

### Status

- **S4: PARTIAL** (native Windows document workflow acceptance still to be demonstrated).
- **S5: PARTIAL** (security fixes implemented and tested; full Tauri release build + native Windows verification still outstanding).

---

## Session 2026-12-27 — Planning: S5 final three-issue correction pass (PLAN ONLY — not implemented)

**Working branch:** `kiro/s5-integration-review` HEAD `856dd45` (unchanged — no code was modified this session).

### What this session did

Independent review of commit `856dd45` identified three remaining issues. This session explored the codebase, diagnosed each issue precisely, and produced a complete implementation plan. No code changes were made.

**Plan file:** `.kiro/plan_s5_final_fixes.md`

### Three issues identified by independent review

| # | Severity | Area | Issue |
| --- | --- | --- | --- |
| 1 | Critical | Audit chain | `append_audit_inner` passes `None` for the anchor argument to `verify_audit_file_keyed`, so the stored tail-anchor is never checked before an append. A truncated chain is silently re-anchored on the next normal unlock (which appends `profile.unlocked`). |
| 2 | Medium | Restore safety path | `path_is_under` uses `Path::starts_with` (component-wise, no `..\` rejection). The safety-path check also only requires the path to be *under* `restore-safety/`, not a *direct child* of it. Requirement: safety snapshots must be direct children of `restore-safety/` with no `..` components. |
| 3 | Test | Journal recovery | `journal_staging_not_deleted_as_orphan` leaves `target.is_dir() == true` before calling `recover_pending()`. Branch 1 fires (target exists → delete staging, clear journal) instead of branch 2 (staging exists → rename to target). The test does not prove what it claims. |

### Planned fixes (not yet implemented — see plan file)

**Fix 1 — Audit anchor:** Read the stored `audit_mac_anchor` from the keystore at the start of every keyed append. If it matches the old domain (`hi.audit.anchor.v1|`), treat as legacy migration (verify MACs, skip tail check, new-domain anchor written after entry lands). Otherwise pass the anchor to `verify_audit_file_keyed` and reject on mismatch. Use `constant_time_eq` for the legacy-domain comparison. Add 4 new tests (truncation blocked during unlock, truncation blocked on direct append, corrupted anchor cannot be rewritten, legacy profile migrates safely).

**Fix 2 — Path traversal:** Add `path_is_direct_child()` (rejects `..` components, checks `child.parent() == Some(parent)`). Switch the safety-path check in `recover_interrupted_restores` from `path_is_under` to `path_is_direct_child`. Add `restore_safety_path_traversal_rejected` test (dotdot path, too-deep path, valid direct child). Net +1 test.

**Fix 3 — Test rewrite:** Remove `target` before calling `recover_pending()`. Write a distinct `replacement-marker.txt` inside staging only. Assert the marker is present in the committed result to prove branch 2 ran. Net 0 (1 rewritten).

**Fix 4 — Docs:** Rename second `D-6` row (DICOM decision) to `D-12` in `docs/LIMITATIONS_AND_UNRESOLVED_DECISIONS.md`.

### Expected outcome after implementation

- Rust tests: 38 passed (33 current + 4 new audit tests + 1 new traversal test)
- TypeScript tests: 81 passed (unchanged)
- `cargo fmt --check`, `cargo clippy`, `cargo build --release`, `python scripts/verify_specs.py` all clean

### Tests not yet executed (blocked on implementation)

All five planned new/rewritten tests. The plan describes exact function signatures, test names, and assertions needed.

### Next steps (precise)

1. Add `AUDIT_ANCHOR_DOMAIN_V1_LEGACY` constant after line 97 in `vault.rs`.
2. Add `audit_anchor_hex_legacy()` after `audit_anchor_hex()` (~line 650).
3. Replace the verification block in `append_audit_inner` (~lines 922–944) with the anchor-resolution block from the plan.
4. Replace `path_is_under` body (~lines 2252–2254) with the `..`-rejecting version; add `path_is_direct_child()` immediately after.
5. Change the call site in `recover_interrupted_restores` (~line 2358) from `path_is_under` to `path_is_direct_child`; update error message.
6. Rewrite `journal_staging_not_deleted_as_orphan` test (~lines 3698–3747) per plan.
7. Add 4 new audit tests + 1 new traversal test (all appended in `mod tests`).
8. Rename second `D-6` → `D-12` in `docs/LIMITATIONS_AND_UNRESOLVED_DECISIONS.md`.
9. Run full verification suite; update this HANDOFF with actual results.
10. Commit and push to `kiro/s5-integration-review`. Keep S5 PARTIAL. Do not start S6.

---

## Session 2026-12-27 — Kiro S1-S2 security hardening: restore recovery, path validation, rollback, audit tail-anchor

**Working branch:** `kiro/s5-integration-review` (continuing from prior commit `3bbe832`; `main`, `feature/unified-workspaces`, `kiro/review-s1-s4` and `deepseek/s5-spreadsheets` were not modified).

### Four S1-S2 security defects fixed

| # | Area | Defect | Fix |
| --- | --- | --- | --- |
| 1 | Restore recovery | `recover_interrupted_restores` swept orphan `.restore-*` staging directories **before** reading the journal. If a journal existed and its `staging` path was a `.restore-*` directory, that live staging was deleted before the journal could use it, leaving the profile unreachable. | Restructured to: (a) read and fully validate the journal first, (b) record the journal-owned staging path, (c) sweep orphans while **skipping** the journalled staging path, (d) execute journal recovery. |
| 2 | Hyphenated profile IDs in rollback | `rollback_restore` derived the profile ID by calling `safety.file_name().split('-').next()`, which returns only the first segment. For a profile named `team-alpha`, the safety snapshot dir is `team-alpha-{timestamp}` and `split('-').next()` yields `team`, not `team-alpha`, so rollback would attempt to restore to the wrong directory. | Removed the filename-parsing approach entirely. `rollback_restore` now takes `profile_id: &str` as an explicit parameter — always sourced from the validated journal, never parsed from filesystem names. All six call sites updated. |
| 3 | Journal path security | The journal path check only verified `path_is_under(profiles_root)`. An attacker who can write the journal file could set `target` to any subdirectory of profiles, `staging` to a path inside another profile, or `safety` to an arbitrary location. | Added strict per-field checks: `target` must equal `profiles_root/profile_id` exactly; `staging` must be a direct child of `profiles_root` with the `.restore-` prefix; `safety` (when present) must be under `{data_root}/backups/restore-safety`. Invalid journals are rejected without touching any profile data. |
| 4 | Audit tail authentication | `audit_anchor_hex` encoded only `profile_id` and the HMAC key. An attacker who can delete trailing keyed entries and re-compute the hash chain (SHA-256 is public) could truncate the audit log and the anchor would still match. | Changed the anchor to a **tail-anchor**: `HMAC-SHA256(audit_key, domain \|\| profile_id \|\| NUL \|\| last_keyed_seq \|\| NUL \|\| last_keyed_hash)`. The anchor is now updated after **every** keyed append (not only at migration time), so it always reflects the last keyed entry on disk. A new profile with no keyed entries yet uses `seq=0, hash="genesis"` as the tail. Verification rejects any chain whose tail diverges from the stored anchor. |

### Design notes for issue 4

The old anchor domain was `hi.audit.anchor.v1|`; the new domain is `hi.audit.tail-anchor.v1|`. This is a breaking change for keystores created by earlier sessions — existing profiles will show an anchor mismatch on first verify after this upgrade because their anchor still uses the old domain and old tail encoding. The correct migration path is: on first successful `append_audit` (which writes the new tail-anchor), the keystore is updated and subsequent verifications use the new anchor. Profiles that are never written to will show the mismatch until the next write.

The practical impact for this test environment is that all existing tests create fresh profiles with the new code, so there are no migration-compatibility failures in the test suite. The open item D-6 (anchor domain migration for existing deployments) is documented in `docs/LIMITATIONS_AND_UNRESOLVED_DECISIONS.md`.

### New regression tests (5 added, total 33 Rust tests)

| Test | What it verifies |
| --- | --- |
| `journal_staging_not_deleted_as_orphan` | Recovery with both a live journal-owned staging dir and an unrelated orphan: orphan is removed, journalled staging is consumed by the commit, profile survives. |
| `hyphenated_profile_id_survives_rollback` | Profile `team-alpha` (hyphenated ID) with distinct content; fail-point fires after removal; rollback uses validated `profile_id` from journal, not filename parsing; original content survives. |
| `journal_path_validation_rejects_invalid_journals` | Three cases — wrong target path, staging outside profiles root, safety outside restore-safety dir — each is rejected without touching profile data; profile remains unlockable after all three rejections. |
| `audit_tail_truncation_is_detected` | 3 keyed entries appended; last entry removed from chain file; `verify_audit` returns `valid: false` with an authentication/anchor failure message. |
| `hyphenated_profile_distinct_content_survives_rollback_and_audit` | Profile `team-beta` modified after backup; restore aborted after safety snapshot; rollback reinstates the post-backup modification (old ≠ new content assertion); `verify_audit` valid after rollback. |

### Verification executed this pass

| Check | Result |
| --- | --- |
| `cargo test` (app/src-tauri) | **33 passed, 0 failed** (28 inherited + 5 new) |
| `cargo fmt --check` | Passed |
| `node --test tests/*.test.ts` (app) | **81 passed, 0 failed** (unchanged) |
| `npm run build` (app) | tsc clean, Vite production build clean (600 modules) |
| `python scripts/generate_capability_manifest.py --check` | Current (153 IDs) |
| `python scripts/verify_specs.py` | ALL STRUCTURAL CHECKS PASSED |

### Remaining outstanding items

- **D-6 (new):** Tail-anchor domain changed from `hi.audit.anchor.v1|` to `hi.audit.tail-anchor.v1|`. Profiles created before this commit will have a stale anchor that mismatches on `verify_audit` until their next keyed append rewrites the anchor. A one-time migration helper (verify-and-rewrite on first unlock after upgrade) is not yet implemented.
- **D-2:** Argon2id parameter migration (raising memory cost for existing profiles) not implemented.
- Audit chain remains hash-only in backup contexts (by design — no DEK in backup flow).
- Native Windows desktop UI workflow not driven interactively.
- All S5 capabilities remain `partial`; S6 not started.

## Session 2026-12-27 — Kiro S5 integration review: cherry-pick hardening, security fixes and regression tests

**Working branch:** `kiro/s5-integration-review` (created from `kiro/review-s1-s4` @ `bd0507ff`; `main`, `feature/unified-workspaces`, `kiro/review-s1-s4` and `deepseek/s5-spreadsheets` were not modified).

**Cherry-pick source:** `c28aab14434e12d857d66f0230ab9fe4550d1ab1` from `deepseek/s5-spreadsheets`.

### Conflict resolution

One conflict in `HANDOFF.md`: the kiro correction-pass session (HEAD) and the DeepSeek S5 session both modified the top of the file. Resolution: preserve both sessions in chronological order (S5 session first, then kiro S1-S4 correction pass). No code conflicts.

### Defects found and fixed this pass

| Area | Defect | Fix |
| --- | --- | --- |
| Rust: duplicate test helper | `alice_blob_path` was defined twice in `vault.rs` test block — once in the original tests section and again in the new keyed-audit helpers block added by the kiro pass that the S5 cherry-pick brought in unchanged. | Removed the second duplicate definition. |
| Rust: `unicode_and_null_profile_ids_rejected` | Test listed `"cafe"` as an ID expected to be rejected. `validate_profile_id` correctly accepts plain ASCII `"cafe"` (letters, digits, dash, underscore only) so the test always failed. The test name says "unicode", meaning the intent was to test non-ASCII characters. | Replaced `"cafe"` with actual Unicode test ids (`"café"` with U+00E9 accent, `"user😀"` emoji, `"中文"` CJK) and added an explicit assertion that `"cafe"` is accepted. |
| Rust: `audit_legacy_history_migrates_without_rewriting_entries` | `append_audit_inner` wrote the HMAC anchor to the keystore (`ensure_audit_anchor`) before running `verify_audit_file_keyed`. The verifier rejected the state "anchor present, 0 keyed entries" — which is exactly the migration state just before the first keyed entry is appended. | Reordered: verify the existing chain first (without passing the anchor, so legacy-only chains pass), then write the anchor, then append the first keyed entry. The verifier's "anchor present, 0 keyed" check still fires on the public `verify_audit` path (called outside of an append), protecting against an anchor being injected without matching keyed entries. |
| TypeScript: print preview HTML injection | `renderPrintPreviewHtml` inserted cell display text with only partial escaping (`&` and `<` but not `>`), and inserted expanded header/footer strings with no escaping at all. If a sheet name, header template or cell contained `<script>…</script>`, it was injected verbatim into the returned HTML string which is rendered via `dangerouslySetInnerHTML`. | Added `escHtml` helper (escapes `&`, `<`, `>`, `"`, `'`); applied to cell display values, header strings and footer strings. |

### New regression tests

| Test | File | What it verifies |
| --- | --- | --- |
| `OF-17: print preview HTML-escapes cell content, headers and footers to prevent injection` | `spreadsheet-features.test.ts` | Workbook with `<script>alert(1)</script>` as sheet name (substituted via `&A` header) and in cell content — rendered HTML must not contain bare `<script>` and must contain `&lt;script&gt;`. |
| `OF-15: chart SVG escapes user data to prevent SVG injection` | `spreadsheet-features.test.ts` | Chart with `<script>alert(1)</script>` as title, series name and category — rendered SVG must not contain bare `<script>`. |
| `OF-11: XLSX package size limit rejects oversized files before decompression` | `spreadsheet-io.test.ts` | 101 MB zero-filled byte array rejected with `WorkbookFormatError` matching "100 MB". |
| `OF-11: ODS package size limit rejects oversized files before decompression` | `spreadsheet-io.test.ts` | Same for ODS. |

### S1-S4 security (preserved and verified)

All 28 Rust tests from `kiro/review-s1-s4` pass on this branch:
- Keyed HMAC audit chain (forgery, strip, anchor-swap, cross-profile)
- Legacy audit migration (now fixed to pass: anchor written after verification)
- Backup resource limits (5 caps, zip-bomb by declared size)
- Malformed and unsafe archives rejected
- Full restore cycle with keyed audit chain
- Failure-injection rollback (5 fail-point stages)
- Crash-recovery (4 scenarios: commit, safety snapshot, orphan, clean no-op)
- Path validation: null bytes and Windows reserved device names
- History snapshot pruning at 30 entries
- Unicode and non-ASCII profile IDs rejected (now also tests actual Unicode chars)
- Session invalidation before restore

### Verification executed this pass

| Check | Result |
| --- | --- |
| `cargo test` (app/src-tauri) | **28 passed, 0 failed** |
| `cargo fmt --check` | Passed |
| `node --test tests/*.test.ts` (app) | **81 passed, 0 failed** (77 inherited + 4 new) |
| `npm run build` (app) | tsc clean, Vite production build clean (600 modules) |
| `python scripts/generate_capability_manifest.py --check` | Current (153 IDs, 0 implemented, 62 partial) |
| `python scripts/verify_specs.py` | ALL STRUCTURAL CHECKS PASSED |

### S5 capabilities (all PARTIAL)

OF-11..OF-17 and OF-27..OF-29 remain `partial`. The implementation is functionally substantial (workbook model, 240-function formula engine, XLSX/ODS/CSV IO, CF, sorting/filtering/validation, charts, pivot tables, sparklines, print/PDF, relational tables/views/forms/reports with RBAC). Acceptance gates not yet met:

- Native Windows desktop (Tauri/WebView2) end-to-end workflow not driven interactively.
- Third-party Excel and LibreOffice interoperability not tested.
- `.xls` legacy binary format unsupported (clear error returned).
- Go To special, split-pane, row/column resize UI, format painter, diagonal borders, shrink-to-fit, 3D charts, calculated pivot fields/slicers, public form server not implemented.

### Outstanding S1-S4 concerns

- Argon2id parameter migration path (raising memory cost for existing profiles) not implemented.
- Audit chain remains hash-only for backup contexts (no DEK in backup flow, by design).
- Native Windows desktop UI workflow not driven interactively (persistence covered at contract/codec layer).

## Session 2026-12-27 — S5 Professional Spreadsheets sprint (OF-11..OF-17, OF-27..OF-29)

**Working branch:** `deepseek/s5-spreadsheets` (created from `1b98778e66c54cfa05ce30908ee8ccfdcc557ae7`; `main` and Kiro's branches were not modified).

### S5 implemented work (OF-11..OF-17 and OF-27..OF-29, all `partial` in the capability manifest)

| ID | Status | What was built |
| --- | --- | --- |
| OF-11 | partial | HI-owned workbook/sheet model (`app/src/lib/spreadsheet/model.ts`): multi-sheet add/rename/delete/reorder/colour/hide, cell/row/column edits, merged cells, freeze rows/cols, defined names, tables. `SpreadsheetEditor.tsx` adds workbook UI, name box, sheet tabs and XLSX/ODS/CSV import/export. Split panes, resize UI and Go To special are missing. |
| OF-12 | partial | `formula-functions.ts` + `formula.ts`: 240 HI-owned functions, dependency-aware recalculation, dynamic arrays/spill and `#SPILL!`, structured/table/sheet references, named ranges, circular-reference reporting and iterative calculation cap. Tests cover arithmetic/text/date/math/stats/lookup/dynamic arrays/cycles/dependencies/perf. |
| OF-13 | partial | `number-format.ts`, `conditional.ts`, formatting model: built-in number formats, font/fill/colour/align/wrap/borders, merge, CF highlight/duplicate/unique/top-bottom/averages/data bars/colour scales/icon sets/formula, priorities/reorder/stop-if-true, XLSX/ODS round-trip. |
| OF-14 | partial | `data-ops.ts`: multi-level sort, autoFilter criteria/hidden rows, advanced filter, named tables, data validation (all listed types, error styles), circle invalid data, sparklines compute/render; XLSX/ODS round-trip. Dropdown filter UI and top-10 filter UI are partial. |
| OF-15 | partial | `charts.ts`: SVG rendering for column/bar/line/area/pie/doughnut/scatter/radar/combo, labels, legends, stacking, trendlines, combo axes, SVG/PNG export; XLSX/ODS chart round-trip. |
| OF-16 | partial | `pivot.ts`: row/column/value fields, filters, grouping, aggregates, showAs, refresh, write-to-sheet, XLSX/ODS round-trip; editor pivot builder/preview/refresh. |
| OF-17 | partial | `print.ts`: print areas, page size, orientation, scale, fit width, headers/footers, page breaks, gridlines/headings, sparklines, preview HTML and PDF export; XLSX/ODS print settings round-trip. |
| OF-27 | partial | `relational.ts`: typed relational DB (text/integer/decimal/boolean/date/datetime/choice/choiceList/reference/attachment/formula), required/default validation, formula columns, duplicate/delete rows, undo/redo, CSV export with resolved references, atomic validated CSV import. `RelationalDataTool.tsx` provides table/column/row editing and CSV exchange. |
| OF-28 | partial | Relational expression evaluator ($column refs, arithmetic/comparison/text/conditional, FIND/LIST lookups, aggregates) and saved grid/card/gallery/link views with filters/visible columns; editor view builder and previews. |
| OF-29 | partial | Forms (field selection, required/help, conditional visibility, public descriptor, submissions), reports (text/metric/summary/chart widgets, PDF export) and role-based access rules (read-write/read-only/no-access enforced across rows, CSV, views, forms and reports, with PermissionDeniedError tests). Public local-server form URLs and identity integration are not implemented. |

### Files added or changed

- `app/src/lib/spreadsheet/{model,formula-types,number-format,formula-functions,formula,xlsx-io,ods-io,conditional,charts,pivot,data-ops,print,relational}.ts` — pure TypeScript, HI-owned, no new dependencies.
- `app/src/lib/office-sheets.ts` — facade delegates to the new model/IO; legacy CSV helpers preserved.
- `app/src/components/SpreadsheetEditor.tsx`, `RelationalDataTool.tsx`, `app/src/styles/spreadsheet.css`; `app/src/workspaces/Office.tsx` adds the Sheets editor and a Data tool (`.hidb` files).
- `app/tests/spreadsheet-formula.test.ts` (10), `spreadsheet-io.test.ts` (5), `spreadsheet-features.test.ts` (9), `relational.test.ts` (7).
- `scripts/generate_capability_manifest.py`: OF-11..17 and OF-27..29 evidence updated; manifest regenerated.

### Verification performed

- `cd app && node --test tests/*.test.ts`: **55 passed, 0 failed** (24 existing S4 tests + 31 S5 tests).
- `cd app && npm run build`: passed (`tsc --noEmit` clean; Vite production build succeeded).
- `python scripts/generate_capability_manifest.py --check` and `python scripts/verify_specs.py`: run after manifest update.
- UI screens were not verified in a browser or Windows desktop in this session; the new editor and Data tool compile and build only.

### S5 gaps and honest limits

- All S5 IDs remain `partial`: Windows desktop (Tauri/WebView2) workflow and third-party Excel/LibreOffice verification are not run.
- `.xls` (legacy binary) import is unsupported and rejected with a clear error. XLSX codec uses the pre-existing `xlsx` 0.18.5 dependency; decision D-5 (version/license confirmation) remains open.
- Go To special, split-pane view, row/column resize UI, format painter, diagonal borders, shrink-to-fit, 3D charts, calculated pivot fields/slicers and public form URLs are not implemented.
- No reference-project code, engines, interfaces or assets were used. No new packages were added.

### Next task

Start S6 (OF-18..OF-26, OF-30..OF-34) on a new dedicated branch from this S5 commit: HI presentation engine, PDF parser/renderer/annotation/AcroForm/XFDF/flatten, diagram engine, calendar, tasks and external service links.

## Session 2026-12-26 — Correction pass: session invalidation, crash-safe restore, keyed audit chain, backup resource limits

**Working branch:** `kiro/review-s1-s4` (continuing from prior session, HEAD was `e453dae`). `main` and `feature/unified-workspaces` were not modified.

### Defects addressed this pass

| Area | Defect | Fix |
| --- | --- | --- |
| Session invalidation before restore | `profile_restore_backup` identified the target profile ID only *after* `restore_backup` returned. Active sessions were therefore alive during the entire filesystem replacement, allowing a concurrent vault operation to run against a half-replaced profile. | `peek_backup_profile_id` reads the archive manifest without touching any profile data; the Tauri command now invalidates the session and holds the session-store `MutexGuard` for the full duration of the restore so no concurrent vault command can reach the profile while it is being replaced. |
| Restore crash safety | Restore deleted the old profile directory before the rename of staged content, so a crash between those two operations left the profile absent with no recovery path. | Full journal-backed transaction: a `RestoreJournal` is synced to disk before each destructive phase (staging validated, safety snapshot copied, old profile removed, staged content renamed into place). `recover_interrupted_restores` runs at startup (via `profile_list` and `profile_unlock`) and completes the commit or restores the previous profile from the safety snapshot. Rollback failures are propagated, never swallowed. Orphan staging directories left by pre-journal crashes are cleaned. |
| Backup resource limits | `read_to_end` was called before checking per-entry size, allowing a crafted archive to exhaust memory before rejection. No aggregate or manifest-size limit existed; declared vs. actual decompressed size was not checked. | `RestoreLimits` struct with five configurable caps (archive size, entry count, manifest size, per-entry decompressed size, aggregate decompressed size). `restore_backup_with_limits` checks the archive size on disk, then the entry count, then reads the manifest through a bounded reader, then checks declared sizes for all entries before extraction, then checks actual sizes during extraction. Tests inject tiny limits to exercise every rejection path. |
| Audit chain unkeyed | The SHA-256 hash chain was unkeyed: an attacker who could overwrite the file could recalculate a valid chain. | HMAC-SHA256 audit MAC key derived from the DEK with HKDF domain separation (`hi.audit.mac.v1|profile_id`). Every entry appended via an unlocked `Vault` now carries a `mac` field. A keystore anchor (`HMAC-SHA256(key, "hi.audit.anchor.v1|" + profile_id)`) is stored in the password-protected keystore; `verify_audit` checks both the HMAC tags and the anchor on keyed chains. Legacy profiles (pre-keyed) are migrated transparently on first unlock: existing entries are preserved byte-for-byte (never rewritten), the keystore gains the anchor, and subsequent appends are keyed. Backup and restore staging validation use `verify_audit_chain_structure` (hash-chain only, no DEK needed). |

### New tests added this pass

| Test | What it verifies |
| --- | --- |
| `audit_keyed_authentication_blocks_forgery_strip_and_anchor_swap` | Strip MAC → rejects. Forge content with recalculated hash + stale MAC → rejects. Foreign anchor → rejects. Cross-profile chain swap → rejects. |
| `audit_legacy_history_migrates_without_rewriting_entries` | Unkeyed chain is accepted, migrated on unlock, legacy lines preserved byte-for-byte, legacy prefix still hash-protected after migration. |
| `backup_resource_limits_reject_before_extraction` | Archive-size, entry-count, manifest-size, per-entry and aggregate caps all fire before memory is allocated. Zip-bomb-shaped entry rejected by declared size cap. |
| `backup_malformed_and_unsafe_archives_are_rejected` | Truncated zip, entries outside the `profile/` prefix. |
| `encrypted_profile_backup_restore_and_safety_snapshot_round_trip` | Full restore cycle with keyed audit chain; audit result confirms `keyed` detail; no journal leftover after clean commit. |
| `restore_failure_injection_rolls_back_without_losing_the_profile` | 5 fail-point stages (after-staging, before-safety, after-safety, before-replacement, after-removal); old profile survives every rollback; staging and journal cleaned; safety snapshots removed after rollback; post-commit `after-rename` injection does not undo the committed restore. |
| `restore_crash_recovery_completes_commit_and_restores_safety` | Scenario A: crash after removal, staging intact → recovery commits. Scenario B: crash after removal, staging lost → recovery reinstates from safety snapshot. Scenario C: orphan staging without journal → removed. Scenario D: no journal → clean no-op. |

### Pagination and S4 (unchanged from prior session, documented gap)

The pagination improvement and multi-page preview from the prior session are preserved. The layout engine limitation (no font-metric text measurement, no row-level table splitting) is documented in the limitations register under OF-2 and remains an open gap.

### Verification executed this pass

| Check | Result |
| --- | --- |
| `cargo test` (app/src-tauri) | 22 passed, 0 failed |
| `node --test tests/*.test.ts` (app) | 46 passed, 0 failed |
| `npm run build` (app) | tsc clean, Vite production build clean |
| `python scripts/verify_specs.py` | ALL STRUCTURAL CHECKS PASSED |

**Remaining blockers (unchanged):** native Windows desktop create/edit/save/reopen end-to-end unverified; third-party Word/LibreOffice DOCX/ODT fixture testing pending; Argon2 parameter migration path not implemented; audit chain remains unkeyed for backup contexts (by design — backup does not have the DEK).

## Session 2026-12-26 — Independent Kiro review: S1–S3 hardening and S4 completion pass

**Working branch:** `kiro/review-s1-s4` (created from `agent/freebuff-foundation-burst` @ `1b98778e66c54cfa05ce30908ee8ccfdcc557ae7`; that branch, `main` and `feature/unified-workspaces` were not modified). Working-tree findings on branch creation: submodule content modifications under `projects/code/dotnet-sdk`, `projects/code/intellij-community`, `projects/design/krita` and untracked root files (`.vscode/`, `corrective-pass.patch`, `merge-workspace-sources.ps1`, `__pycache__` dirs, `.kiro/specs/hi-unified-ecosystem/.config.kiro`) were inspected and deliberately **left untouched and unstaged**; every commit below stages only explicitly named project files.

### S1–S3 independent findings and fixes (Rust)

| Area | Finding | Action taken |
| --- | --- | --- |
| Path validation (`contracts.rs::safe_rel`) | Null bytes and Windows reserved device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1..9`, `LPT1..9`, any case, with or without extension) were accepted as path components. | Rejected both classes; regression test `safe_rel_rejects_null_bytes_and_reserved_names` added. |
| Command runner (`run_command`) | Cancel-token map never evicted stale entries for completed operations. | `retain` sweep of dead tokens before each insert; existing timeout/cancel test still passes. |
| History snapshots | `MAX_HISTORY_SNAPSHOTS = 30` pruning was untested. | Regression test `history_snapshot_limit_is_enforced` writes 35 versions and asserts exactly 30 snapshots remain. |
| Capability manifest test | Count-math and per-ID checks existed but no dedicated `version_info` test. | Added `version_info_product_name_and_platform` asserting product, contracts version, non-empty app version and platform in {windows, macos, linux}. |
| Vault audit chain (`vault.rs`) | `verify_audit_file` already anchors on `GENESIS_HASH`, but no regression test tampered entry 1's `prev_hash`. | Test `audit_genesis_hash_tamper_detected_at_entry_one` added (fails at seq 1). |
| Vault audit chain | Deleting `audit/chain.jsonl` from an existing profile let `append_audit` silently restart the chain at seq 1. | `append_audit_inner` now returns `PersistenceFailure` when `profile.json` exists and the audit file does not (the `profile.created` bootstrap entry remains allowed); test `deleted_audit_file_blocks_subsequent_appends` added. |
| Backup archives | Restore accepted any zip with a plausible manifest; no format marker, entry-count limit or per-entry decompression limit. | `create_backup` now writes the `HI-PROFILE-BACKUP-V1` archive comment (format identifier only — not an authenticity mechanism; authenticity rests on the AES-256-GCM blobs, keystore and manifest inside the archive); `restore_backup` enforces the comment, a 50 000-entry cap and a 256 MiB per-entry decompressed-size cap. Tests: `backup_magic_marker_checked_on_restore` and `backup_entry_count_limit_is_enforced`. |
| Backup restore crash safety | Restore already staged into a temp dir, validated metadata/keystore/audit before replacing the profile, snapshotted the previous profile and rolled back on rename failure. | Behaviour retained and now covered by explicit limits above; no rework needed. |
| Profile sessions (`lib.rs`) | `VaultSessions` never expires sessions (undocumented) and restore invalidated the session only after completion. | Documented the intentional desktop no-idle-timeout policy; restore session invalidation documented alongside the atomic staged-rename design. |
| Profile id validation | Unicode/emoji/null-byte ids were not covered by tests (the validator already rejects non-ASCII). | Test `unicode_and_null_profile_ids_rejected` added. |
| Argon2 parameters | Implemented baseline is 19 456 KiB / 2 iterations / 1 lane; `docs/LIMITATIONS_AND_UNRESOLVED_DECISIONS.md` D-2 wrongly recorded a 64 MiB / 3-iteration / 4-lane server profile as the working set. | D-2 corrected to the implemented baseline with the migration constraint for raising memory cost (parameters are read per keystore; raising cost only reaches new profiles or an explicit password-change migration). Parameter values intentionally unchanged this session to avoid invalidating existing keystores. |
| Closed as non-issues | `derive_argon2` writes directly into the caller's stack buffer (no heap copy of key material); `constant_time_eq` length check only guards same-length hex recovery keys; `sanitize_workspace` never listed valid workspaces in errors. | Documented here; no code change. |

Rust result: **23 tests pass, 0 fail** (was 15).

### S4 completion findings and fixes (TypeScript)

| Area | Finding | Action taken |
| --- | --- | --- |
| Pagination (OF-2/OF-7) | The paginator ignored `pageBreakBefore` paragraphs and inline page-break runs inside paragraphs. | `estimatePages` now counts both; regression test added (blank = 1 page, page-break block ≥ 2, inline break run ≥ 3). |
| Preview pagination (OF-2) | Preview rendered a single continuous page box with `{page}` hardcoded to 1. | Preview now renders **one page box per page** from the paginator's `pageByBlock` map, with per-page header/footer resolution (first-page variants honoured, `{page}`/`{pages}` substituted per page), multi-column body via CSS columns and a visible "Page N of M" label per page. Remaining honest gap: tables/images are placed on the page where they start and are not split across pages (recorded in the limitations register under OF-2). |
| XML parser hardening (`xml-lite.ts`) | No input-size cap, null-byte rejection, DOCTYPE/XXE block, nesting-depth cap or numeric-entity validation. | Added 50 MB size cap, null-byte rejection, DOCTYPE rejection (case-insensitive), 100-element depth cap, and surrogate/over-long numeric entity rejection. New test file `app/tests/xml-lite.test.ts` with 19 cases (guards, entity decoding, escaping, parser correctness, malformed input). |
| Package hardening (DOCX/ODT) | Importers parsed zips without package or decompressed-size limits. | Both `importDocxBytes` and `importOdtBytes` now enforce a 100 MB compressed-package cap, a 50 MB per-XML-entry cap and a 200 MB total decompressed cap before parsing; rejection tests added for both formats. |
| ODT tracked changes (OF-5) | ODT export flattened tracked changes to accepted text and import reported tracked changes as unsupported. | Export now emits an ODF 1.2 `<text:tracked-changes>` section (`<text:changed-region>` with `<text:insertion>`/`<text:deletion>` and `office:change-info` author/date) and wraps inserted **and deleted** runs in `<text:change-start>`/`<text:change-end>` markers so deleted text is retained; import parses regions into `ChangeInfo` metadata and attaches change info to runs between markers. Round-trip regression test asserts insert/delete runs, authors and dates survive export plus re-import. |
| ODT cross-references (OF-8) | Cross-references exported as literal text. | Export now emits `<text:sequence-ref>` for figure/table targets and `<text:bookmark-ref>` for other targets (ODF 1.2). Reference-format variants beyond text/value remain open. |
| DOCX importer coverage | All DOCX tests exercised HI's own exporter output only. | Added an external standards fixture test that builds a minimal OOXML package by hand (Content_Types, rels, document.xml with `w:ins`/`w:del`) and imports it through the **document-model importer** (`importDocxToModel`), asserting tracked insert/delete runs with authors survive. This is a standards-fixture check, not proof of Microsoft Word or LibreOffice compatibility; genuine third-party verification remains an open acceptance gap for OF-5. |
| Test runner ergonomics | `package.json` had no test script. | `npm test` and `npm run test:watch` added (Node built-in runner). |

TypeScript result: **46 tests pass, 0 fail** (was 24); `npm run build` clean (tsc + Vite, 404 modules).

### Documentation updates

- `.kiro/specs/hi-unified-ecosystem/FEATURE_INVENTORY.md`: OF-2/OF-5/OF-7/OF-8 Backend/Processing rows updated with the new serialisation/pagination reality and `[LIMITATION]` refinements; statuses unchanged (all OF-1..OF-10 remain `partial`).
- `scripts/generate_capability_manifest.py` + regenerated `app/src/lib/capability-manifest.generated.json`: evidence notes refreshed for OF-2, OF-5, OF-8 and SI-1; counts unchanged (0 implemented, 54 partial, 78 planned, 15 unavailable, 6 withdrawn) so the Rust manifest-consistency test still holds.
- `docs/LIMITATIONS_AND_UNRESOLVED_DECISIONS.md`: new register rows for OF-2 and OF-5; reference-count note updated (64 register refs vs 59 inventory tags); decision D-2 corrected to the implemented Argon2id baseline.

### Verification executed this session

| Check | Result |
| --- | --- |
| `cargo test` (app/src-tauri) | 23 passed, 0 failed |
| `cargo build` (debug desktop binary) | Finished successfully |
| `node --test tests/*.test.ts` (app) | 46 passed, 0 failed |
| `npm run build` (app) | tsc clean, Vite production build clean |
| `python scripts/verify_specs.py` | ALL STRUCTURAL CHECKS PASSED (153 IDs covered; register/inventory limitation refs reconciled) |
| Desktop smoke launch | `target/debug/hi-desktop.exe` launched and stayed alive for 8 s under observation, then was stopped. Interactive WebView2 editing (create → edit → save → close → reopen) was **not** driven end-to-end this session; persistence round-trip is covered at the contract layer (write/read/history/restore/rename tests) and codec layer, not yet by a scripted native UI workflow. |

### Remaining gaps and blockers (unchanged acceptance posture)

- OF-1..OF-10 remain `partial`; no capability is marked `implemented`. Native Windows desktop create/edit/save/reopen verification and third-party Word/LibreOffice interop are the outstanding acceptance gates.
- OF-2: per-section layout, mirrored margins, paper source, row-level table pagination across pages.
- OF-3: drag resize, context menu, formula wizard.
- OF-4: image adjustments, free positioning, group/ungroup UI, ODT shape fidelity.
- OF-5: change navigation/display options, formatting-change and move revision serialisation to ODT, third-party Word verification.
- OF-6: merged-result preview, concatenated/PDF batch output, email merge, envelope/label layouts.
- OF-9: custom template library UI/import-export.
- OF-10: context-menu spelling, advanced grammar.
- SI-1: audit chain is unkeyed SHA-256 (tamper-evident, not tamper-resistant against an attacker who can rewrite the whole chain); keyed/MAC-protected chain design remains open.

**Next task:** S5 — Professional Spreadsheets (OF-11..OF-17) has NOT been started; it must not begin until this review pass is independently approved.

## Session 2026-12-26 — S4 Office Documents sprint (OF-1..OF-10)

**Working branch:** `agent/freebuff-foundation-burst`; checkpoint `c666de354f7d2b8535a1ad29c2bbdefa63918858`; new commit `49be8424adb96f8bd97a85001d7acffdb778082a` (`feat: S4 document model, DOCX/ODT codecs and Documents editor`). `main` and `feature/unified-workspaces` were not modified.

### S4 implemented work (OF-1..OF-10, all `partial` in the capability manifest)

| ID | Status | What was built |
| --- | --- | --- |
| OF-1 | partial | `app/src/lib/document-model.ts`: HI document model with paragraph/character styles, inheritance, default styles, H1–H6 headings, ordered (decimal/alpha/roman) and unordered lists to 6 levels, direct marks, clear formatting, style create/delete/modify/apply. `app/src/components/DocumentEditor.tsx` ribbon, Styles panel and Write/Preview views. |
| OF-2 | partial | Layout model + DOCX/ODT serialisation and Layout panel: page size (A4/A3/Letter/Legal/Custom), orientation, margins/gutter, columns + gutter, default and first-page headers/footers with `{page}`/`{pages}`, odd/even settings, vertical alignment, page borders. Per-section layout, mirrored margins and paper source are not implemented. |
| OF-3 | partial | Table model with insert, row/column add/delete, horizontal/vertical merge, split, column widths, cell alignment/shading/borders, header repeat, in-cell formulas (`SUM`, `AVERAGE`, `COUNT`, `PRODUCT` over ranges), column sort and table↔text conversion. Editor exposes insert dialog, table bar, cell editing, merge/split, sort, header toggle, formula entry and shading. Drag resize, context menu and formula wizard are absent. |
| OF-4 | partial | Image model/editor with PNG/JPEG/GIF/WebP validation, width/height, aspect lock, wrap modes, crop, border, alt text, auto-numbered captions, inspector controls, DOCX/ODT roundtrip. Shapes (line/rectangle/ellipse/arrow/textbox) exist in the model with text editing in the editor; brightness/contrast/saturation, free positioning, group/ungroup UI and full ODT shape fidelity are partial/missing. |
| OF-5 | partial | Comment threads (add anchored to selection, reply, resolve/reopen, delete), tracked insert/delete/format changes, accept/reject single and all, compare-with-saved as tracked changes, DOCX comment/revision roundtrip. ODT exports tracked changes as accepted text and flattens replies into the root annotation. Change navigation/display options and third-party Word verification remain open. |
| OF-6 | partial | Mail merge parses CSV, inserts `{{Field}}` tokens, previews field names and generates per-row DOCX/ODT files in the workspace from the Tools panel. A merged-result preview step, concatenated/PDF batch output, SMTP email merge and envelope/label layouts are missing. |
| OF-7 | partial | TOC from heading styles with 1–9 levels, list-of-figures/tables, indexes and cross-references with page/number/text formats; `updateFields` recalculates fields/pages; DOCX/ODT roundtrip tests. Dot-leader display and multiple-TOC options are partial. |
| OF-8 | partial | Footnotes, endnotes, bookmarks, internal/external hyperlinks, fields (page, pages, date, author, filename, word count, sequence) and index marks; insert dialogs and Notes/Bookmarks lists; DOCX/ODT codecs. ODT cross-references export as text; advanced field editing is partial. |
| OF-9 | partial | Built-in templates (blank, letter, report, resume, invoice, meeting minutes, project brief), template serialisation and style management. Office start screen offers a template picker for new DOCX/ODT files. A custom template library UI/import-export is missing. |
| OF-10 | partial | HI-owned dictionary (`dictionary.ts`), spell check + suggestions (`spelling.ts`), basic grammar rules, autocorrect, thesaurus lookup, word statistics and Tools panel with ignore-word list. Context-menu spelling and advanced grammar are missing. |

### Files and interfaces added or changed

- `app/src/lib/document-model.ts`: pure HI document model (no DOM dependency), including `createBlankDocument`, `cloneDocument`, style operations, text editing with tracked changes, comment/revision operations, table operations/formulas, images/shapes, notes/bookmarks/links/fields/xrefs/index marks, `estimatePages`, `updateFields`, word count, built-in templates and mail merge.
- `app/src/lib/document-docx.ts`, `document-docx-read.ts`: DOCX export with the existing `docx` 9.19.0 + `jszip` dependencies; HI-owned OOXML reader for comments, revisions, styles, numbering, layout, notes, bookmarks, fields, TOC, tables and images; reports unsupported elements instead of silently dropping them.
- `app/src/lib/document-odt.ts`, `document-odt-read.ts`: HI-owned ODT writer/reader using `jszip` + `xml-lite` (no external office engine). Covers structure, styles, lists, tables, images, layout, comments, notes, bookmarks, links, fields and TOC; documented ODT limitations: tracked changes saved as accepted text, comment replies flattened into the root annotation, shapes exported as text.
- `app/src/lib/xml-lite.ts`: minimal XML parser/serializer used by both codecs.
- `app/src/lib/dictionary.ts`, `spelling.ts`: built-in English dictionary/thesaurus, Damerau-Levenshtein suggestions, basic grammar rules, autocorrect and word stats.
- `app/src/components/DocumentEditor.tsx` (+ `app/src/styles/document-editor.css`, `app/src/styles/office.css`): model-driven Documents editor with Write/Preview modes, ribbon, side panels (Review, Insert & references, Styles, Layout, Tools), dialogs, image/cell/shape editors, comments, revisions, templates and mail merge. `Office.tsx` routes DOCX/ODT files to it and uses model templates for new files.
- `app/tests/document-model.test.ts`, `document-docx.test.ts`, `document-odt.test.ts`: 24 tests total.
- `scripts/generate_capability_manifest.py` updated; `app/src/lib/capability-manifest.generated.json` regenerated: 153 IDs (0 implemented, 54 partial, 78 planned, 15 unavailable, 6 withdrawn).

### Verification performed

- `cd app && node --test tests/document-model.test.ts tests/document-docx.test.ts tests/document-odt.test.ts`: **24 passed, 0 failed** (9 model, 8 DOCX, 7 ODT tests). Covers OF-1..OF-10 roundtrips, malformed packages, unsupported-element reporting and templates.
- `cd app && npm run build`: passed (`tsc --noEmit` clean; Vite production build succeeded).
- `cd app/src-tauri && cargo test`: **15 passed, 0 failed** (no Rust changes; manifest JSON still valid).
- `python scripts/generate_capability_manifest.py --check`: current. `python scripts/verify_specs.py`: ALL STRUCTURAL CHECKS PASSED.
- Browser preview (Vite dev server + Chrome via agent-browser, browser fallback storage, not Windows desktop): created `Report.docx` from the Report template, edited the title and body paragraph, saved, reloaded the page and reopened `Report.docx` — edited text persisted and Save returned to disabled; checked Preview rendering (headings, body, table); opened the Tools panel; inserted a 3×3 table from the dialog and saw the table action bar. No console/runtime errors appeared in these steps.

### S4 gaps and honest limits

- OF-1..OF-10 remain `partial`; Windows desktop (Tauri/WebView2) workflow and third-party Word/LibreOffice verification have not been run yet.
- Missing/partial capability details are listed per ID in the table above. Highest-impact gaps: OF-2 per-section layout/mirrored/paper source; OF-3 drag resize/context menu/formula wizard; OF-4 adjustments/free positioning/group UI/ODT fidelity; OF-5 change navigation and ODT tracked changes; OF-6 preview/concatenation/PDF/email; OF-9 custom template library; OF-10 context-menu spelling/advanced grammar.
- ODT write/read is solid for the core model but not a full ODF 1.2 implementation (no true tracked-change regions, no reply thread semantics, no shapes).
- No new services or dependencies were added. No AI features were added. No reference-project code/engines/UI were used.
- Browser preview test wrote to browser localStorage fallback; no workspace files in the repository were created by that test. `app/.tmp-editor.png` screenshot was removed.

### S1–S3 dependencies for Kiro

- S4 uses the existing S1 contracts/layout and stores documents through `workspaceStore.writeBinary`/`readBinary`; no new persistence path was invented. Native desktop verification still depends on the S1/S2 foundation pass.
- Document author metadata defaults to `Author` for newly created templates; user identity integration belongs to the S2/S3 profile work.
- Email merge remains unconnected to shared mail services; it is a future SI/S2 integration, not implemented here.

### Next task

S4 is delivered to a working, tested partial state; **S5 — Professional Spreadsheets has not been started**. Next task: start S5 with OF-11 (workbook/navigation model) and OF-12 (expanded HI-owned formula engine) on top of the existing `app/src/lib/office-sheets.ts`/`csv.ts` and the preserved XLSX work, then integrate a workbook UI for Sheets; preserve all existing XLSX behavior. See `docs/SPRINT_ROADMAP.md` S5 sequence.

## Session 2026-12-26 — Agent foundation burst (S1 completion, S2 vault slice, S3 version UI)

**Working branch:** `agent/freebuff-foundation-burst` (created from `feature/unified-workspaces` at `0a87df1e986be6ba4b396b0e0ab5bb373295794e`; `feature/unified-workspaces` and `main` were not modified).

| Commit | Summary |
| --- | --- |
| `4ffca22` | Preserve earlier uncommitted S1 XLSX workbook work unchanged (4 files) |
| `12da78a` | S1 typed contracts, structured error model, command timeout/cancel, version reporting, generated capability manifest and registry UI |
| `a2a693f` | S2 profile vault vertical slice: Argon2id auth/DEK wrap, recovery key, AES-256-GCM chunked files, audit hash chain, Tauri commands and typed renderer adapter |
| `e220ce0` | S3 shell/settings display real version and capability information from Rust |
| `24ab0b0` | S2 encrypted profile backup/restore with pre-restore safety snapshot |

### S1 completed work

- `app/src-tauri/src/contracts.rs`: typed request/response structs for `WorkspaceStore`, `EngineAdapter`, `ServiceAdapter`; structured `HiError` with distinct codes (`invalid-path`, `missing-capability`, `permission-denied`, `timeout`, `cancelled`, `persistence-failure`, `malformed-input`, `not-found`, `conflict`, `unavailable`, `backend-failure`); path validation; core workspace file operations; controlled command runner with timeout and real cancellation; version/capability reporting.
- Tauri commands now accept typed request objects and return structured errors. Renderer `platform.ts` preserves structured native errors and maps legacy strings.
- `scripts/generate_capability_manifest.py` parses `FEATURE_INVENTORY.md` and generates `app/src/lib/capability-manifest.generated.json` (153 IDs: 128 capability sections including 6 withdrawn tombstones + 25 GTR rows). `--check` detects staleness. Rust embeds the same JSON.
- Capability status counts: 0 implemented, 46 partial, 86 planned, 15 unavailable, 6 withdrawn. No capability is marked implemented without a verified Windows desktop workflow.
- Engine panel shows app version, contracts version, platform, status counts, and filterable capability registry. Settings and status bar show real version data.
- `WorkspaceStore.transfer` bug fixed: transfer checked `desired.exists()` against the process cwd instead of the destination workspace, causing overwrite instead of unique naming.

### S2 vertical slice

`app/src-tauri/src/vault.rs` implements per-profile directories under `<data-root>/profiles/<id>`, Argon2id (19 MiB, 2 iterations, 1 lane) password verification and DEK wrapping with domain-separated salts, HKDF-SHA256 recovery key, password reset with recovery key, AES-256-GCM 64 KiB chunked encrypted files with profile/path/chunk-bound AAD, per-profile SHA-256 audit hash chain, and encrypted profile backup/restore with pre-restore safety snapshot and archive-entry validation. DEKs stay in the Rust process; Tauri session state holds unlocked vaults and zeroizes keys on lock/drop.

### Verification performed this session

- `cargo test --manifest-path app/src-tauri/Cargo.toml`: **15 passed, 0 failed** (9 contract tests + 6 vault tests).
- `cargo build --manifest-path app/src-tauri/Cargo.toml`: passed (debug binary).
- `cargo fmt --manifest-path app/src-tauri/Cargo.toml -- --check`: passed.
- `cd app && npm run build`: passed (tsc + Vite, 394 modules).
- `python scripts/generate_capability_manifest.py --check`: current, 153 IDs.
- `python scripts/verify_specs.py`: ALL STRUCTURAL CHECKS PASSED.
- Browser preview with agent-browser: Engine readiness panel showed capability registry counts, Unavailable filter (15 rows) and version string; Settings showed HI version and capability summary. Screenshot: `app/.shots/engine-registry.png` (gitignored local artifact).

### Not verified this session

- Native Windows desktop UI workflow through Tauri commands (file create/edit/save/reopen/export and profile vault UI) was not driven interactively; contract/vault tests exercise the same Rust core functions on real files.
- No profile vault UI exists yet; identities are backend-only.
- No SQLite repositories/migrations, durable write-ahead journal/reconciler, DPAPI key copy, deduplicated backup scheduler, roles enforcement or crash-injection tests yet.

### Dependencies introduced

`aes-gcm` 0.10.3, `argon2` 0.5.3, `hkdf` 0.12.4, `sha2` 0.10.9, `getrandom` 0.2.17, `zeroize` 1.9.2 (RustCrypto general-purpose crates, MIT OR Apache-2.0 declared). Recorded in `THIRD_PARTY_NOTICES.md` as prototype dependencies pending exact license/notice/transitive review before distribution. No reference-project dependency was added; Restic remains excluded; no AI functionality was added; Clinical remains synthetic-only.

### Recommended next engineering task

Verify the native Windows desktop workflow for the new typed commands (file round-trip + profile vault commands) and build the S2 durable persistence layer (SQLite repositories with migrations and a write-ahead intent journal/reconciler) before starting S4. Do not start S4 until S2 acceptance tests pass.

---

**Status (prior session):** S0 committed and pushed; S1 XLSX work in progress (unstaged). **Branch:** `feature/unified-workspaces`. **S0 commit:** `6b473410d61e2cb6ed4b51d8f9828d16ca09c2d6` — pushed to `origin/feature/unified-workspaces`.

---

## S0 Closure — What was verified (session 2026-12-24)

### Independent audit findings

All 21 specified files were read from disk. All prohibited items are absent; all required items are present. Summary:

| Check | Result |
| --- | --- |
| `monaco-editor` absent from package.json and imports | ✅ Absent |
| `pdfjs-dist` absent from package.json and imports | ✅ Absent |
| `tiny_http` absent from Cargo.toml | ✅ Absent |
| `start_drawio_server`, draw.io iframe, `DrawioEmbed` | ✅ Absent |
| `run_synthea` Tauri command | ✅ Absent |
| `run_sculta` Tauri command | ✅ Absent |
| `renderQuarto` / quarto render as Tauri command | ✅ Absent |
| `ifcopenshell`, `rhino3dm` imports in Python engines | ✅ Absent |
| `launch_app` / sidecar launch commands | ✅ Absent |
| `cancel_engine_operation` Tauri command | ✅ Absent |
| `restic` binary detection | ✅ Absent |
| `gitea`, `syncthing`, `node-red` via `engine_from_binary` | ✅ Absent |
| `.NET SDK` detection via `dotnet --version` | ✅ Present |
| All 7 Git Tauri commands | ✅ Present |
| `run_command` for terminal | ✅ Present |
| Gitea, Syncthing, Node-RED in `SERVICE_CAPABILITIES` (URL only) | ✅ Present |
| `mammoth`, `docx`, `jszip` in package.json | ✅ Present |
| `dxf_prototype.py` preserved | ✅ Present |
| `inspect_model.py` returns honest error for IFC/3DM, calls dxf_prototype for DXF | ✅ Present |
| Clinical workspace: synthetic-only gate, no PHI | ✅ Present |
| Honest unavailable states (PDF, editor, diagrams, models, Synthea, Sculta, Quarto) | ✅ Present |
| `workspace_file_path`, `list_abs_dir`, `read_abs_text`, `write_abs_text` | ✅ Present |
| All workspace CRUD commands | ✅ Present |
| History commands | ✅ Present |
| Import/export/transfer commands | ✅ Present |
| Backup commands | ✅ Present |
| `probe_url`, `http_request` | ✅ Present |
| `uniqueScriptName` function GONE from Design.tsx | ✅ Absent |
| `SCRIPT_EXTENSION` constant GONE from Design.tsx | ✅ Absent |
| `SidecarEngineId`, `SyntheaResult`, `ScultaResult`, `ModelInspection`, `ModelCreateResult`, `ModelTakeoff` GONE from types.ts | ✅ Absent |
| `createOperationId` export GONE from platform.ts | ✅ Absent |
| `cancel` method GONE from engineAdapter | ✅ Absent |
| draw.io dev server plugin GONE from vite.config.ts | ✅ Absent |

### Verification suite results

```
python scripts/verify_specs.py
  → ALL STRUCTURAL CHECKS PASSED (exit 0)
  → 153 capability/GTR IDs covered; 3 passes; 0 failures

npm ci  (c:\Users\earne\Downloads\HI\app)
  → 122 packages installed, exit 0
  → 3 high-severity audit warnings (pre-existing in xlsx package)

npm run build
  → tsc --noEmit: 0 errors
  → vite production build: ✓ 390 modules transformed
  → exit 0

cargo check --manifest-path app/src-tauri/Cargo.toml
  → Finished dev profile, exit 0

cargo test --manifest-path app/src-tauri/Cargo.toml
  → 2 tests pass (safe_rel, workspace_ids), exit 0

cargo fmt --manifest-path app/src-tauri/Cargo.toml -- --check
  → exit 0 (no formatting differences)

git diff --check
  → exit 0 (LF/CRLF warnings only — not whitespace errors)

Prohibited-integration scan (all patterns)
  → 0 hits
```

### Desktop launch result

Binary `app/src-tauri/target/debug/hi-desktop.exe` existed (debug build from prior session). Launched via `Start-Process`; after 8 seconds `Get-Process -Name hi-desktop` returned PID 20948. Process was running. Stopped with `Stop-Process -Force`. Visual UI states were NOT verified — this agent cannot see the screen. No interactive UI workflow was driven in this session.

### S0 commit and push record

S0 changes were committed and pushed in a subsequent session (2026-12-26).

| Item | Value |
| --- | --- |
| Commit SHA | `6b473410d61e2cb6ed4b51d8f9828d16ca09c2d6` |
| Commit message | `chore: complete S0 foundation cleanup` |
| Branch | `feature/unified-workspaces` |
| Remote | `origin` → `https://github.com/ernestkibz/HI` |
| Push result | `2523020..6b47341 feature/unified-workspaces -> feature/unified-workspaces` (fast-forward, no force) |
| `main` | Untouched — still at `e805c1bd6ce4ff8a4c3e8474c39b5db599082a7a` |
| Files in commit | 30 files: 29 tracked S0 changes + `app/engines/dxf_prototype.py` (new) |
| `git diff --cached --check` | Passed before commit |
| Patch method | `git apply --cached` with LF-normalised patch; S1 working-tree changes kept unstaged throughout |

**Current HEAD after S0 commit:** `6b473410d61e2cb6ed4b51d8f9828d16ca09c2d6`

---

## S1 — What was built

### XLSX multi-sheet import/export for Office Sheets

**Files changed:**
- `app/src/workspaces/Office.tsx` — SheetsTool replaced with multi-sheet workbook-aware implementation
- `app/src/styles/office.css` — added `.sheet-tabs`, `.sheet-tab`, `.sheet-formula-notice` styles
- `app/src-tauri/src/lib.rs` — added `workspace_file_path_resolver_rejects_traversal` Rust test

**What was connected:**
1. `readWorkbookFromBytes` from `office-sheets.ts` now drives SheetsTool. Opening a `.xlsx` or `.ods` file reads binary via `workspaceStore.readBinary`, decodes base64, and passes the bytes to SheetJS for multi-sheet parsing (up to 12 sheets loaded, up to 8 shown in the tab bar).
2. A tab bar appears when a workbook has more than one sheet; clicking a tab switches the active sheet.
3. Import button (file input) accepts `.csv`, `.tsv`, `.xlsx`, `.xls`, `.ods`. On selection the file is parsed as a workbook, written to the workspace under its original filename, and the path selector advances to the new file.
4. Export XLSX button calls `writeWorkbookBytes(workbook, 'xlsx')` and saves via the native file dialog (desktop) or `Blob` download (browser preview).
5. CSV files continue to save as CSV text; XLSX/ODS files save as binary via `workspaceStore.writeBinary`.
6. An honest notice banner appears for XLSX/ODS: "XLSX formula round-trip not guaranteed — HI uses its own formula engine."
7. The existing `evaluateCell` formula engine (SUM, AVERAGE, MIN, MAX, COUNT, ROUND, ABS, PRODUCT, and more) is used unchanged for display. Raw formula strings are stored in XLSX output via SheetJS `{ t: 'n', f: ... }` cells.
8. `toolForPath` updated to route `.xlsx`, `.xls`, `.ods` to the Sheets tool.

**What was NOT done:**
- No new npm packages added (`xlsx` was already in package.json at `^0.18.5`)
- No monaco-editor, pdfjs-dist, or any prohibited library added
- No commit, no git add, no staging

### Rust traversal-rejection test (S1 contract work)

New test `workspace_file_path_resolver_rejects_traversal` in `platform_contract_tests` verifies that `safe_rel` (the resolver used by `workspace_file_path`) rejects `../../etc/passwd`, `../sibling/file.txt`, backslash traversal `..\\outside.xlsx`, and `.history` root access, while accepting `workbook.xlsx` and `exports/Budget.xlsx`. All 3 tests pass.

### Verification after S1 changes

```
npm run build  → 0 TypeScript errors; 392 modules; exit 0
cargo test     → 3 passed, 0 failed; exit 0
cargo fmt      → exit 0
```

---

## Remaining limitations

- CSS `.drawio-frame` dead class — harmless, not removed
- DXF writer zero-length line defect (D-11, recorded in `dxf_prototype.py`)
- Monaco/PDF viewer replacements are unavailable states, not working editors
- Desktop UI was not interactively verified in this session
- Native OS file dialog round-trips not tested end-to-end in this session
- Binary was built in debug mode only
- xlsx npm package has 3 high-severity audit warnings (pre-existing; SheetJS 0.18.5 is the version already declared)
- XLSX formula round-trip is honest-limited: formulas are stored as formula strings, not evaluated values; receiving applications use their own engines

## What remains for S1 (roadmap definition)

The roadmap S1 card includes: "Rust request/response types for WorkspaceStore, EngineAdapter, ServiceAdapter, error codes, capability manifest, version reporting; typed renderer facade; capability status matrix generated from FEATURE_INVENTORY.md."

The typed contracts (`WorkspaceStore`, `EngineAdapter`, `ServiceAdapter`) already exist in `platform.ts` and `types.ts` from the prior session. The capability status matrix, error code enum, version-reporting manifest, and renderer facade types remain unbuilt. The highest-priority observable S1 deliverable (XLSX import/export) is now complete.

## Next action

1. Build the capability status matrix from `FEATURE_INVENTORY.md` as a TypeScript constant (or JSON generated by a script) and surface it in the Engine readiness panel.
2. Add error code enum to `types.ts` (map `IntegrationFailureCode` values to documented codes).
3. Implement version-reporting manifest endpoint in Rust (`app_version` Tauri command returning semver + capability list).
4. Begin S2: identity, encrypted persistence, audit hash chain, backup/restore with safety snapshot.

---

*Previous session records follow.*

## Incoming handoff to Google Gemini

The user's assessment is blunt: **“the current system UI and logic and product readiness is absolute garbage.”** Carry this assessment into the next review. Passing builds and a few successful workflows do not mean HI is cohesive, usable, or release-ready. Reassess the product from a user's perspective, challenge optimistic completion labels, and prioritize concrete UI, logic, integration, and reliability gaps. Treat the quoted sentence as the user's product assessment; verify each specific gap against the repository and observed behavior before describing it as a technical fact.

Sprint 01 adds typed boundaries around existing storage, engines, and services, plus guarded sidecar launch and cancellable process helpers. It is infrastructure work, not a product-quality turnaround. The browser preview round-trip below used browser-local storage. In the Windows Tauri UI, a Markdown file was created, edited and saved; reopening it and native import/export, cancellation and sidecar workflows were not verified end to end.

## Branch and commit

- Branch: `feature/unified-workspaces` (created from `main` at
  `e805c1bd6ce4ff8a4c3e8474c39b5db599082a7a`)
- Implementation commit: `fc806551dae83b2c9524bc75741d48fe82316255` — *Add HI
  desktop app with seven integrated workspaces* (51 files; app, docs, README,
  `.gitignore`)
- This handoff file is committed separately after that commit.
- Remote: `origin` → `https://github.com/ernestkibz/HI`. Feature branch is
  pushed to `origin/feature/unified-workspaces`; `main` is unchanged.
- Existing upstream pins are retained; this increment adds Sculta under
  `projects/design/sculta`. The current catalog records 35 unique upstream
  repositories across 36 workspace entries.

## Strategy update

The branch follows **COMBINE → REFACTOR → IMPROVE → UNIFY**: integrate suitable
existing capabilities, adapt them behind HI-owned interfaces, improve connected
workflows, and present them through the HI product. The license ledger and
project strategy live in `docs/STRATEGY.md`, `ecosystem.json` and
`docs/INTEGRATION_MATRIX.md`. `THIRD_PARTY_NOTICES.md` is an initial notice
register, not a completed transitive dependency audit for a redistributable
installer. Separate processes and services are not automatic legal safe
harbours; review exact code, packages, distribution and network-use models.
No AI functionality is in scope.

## Office workspace increment (2026-12-24)

- Branch: `feature/unified-workspaces`.
- Office and workspace integration commit: `a0cca77` — `Integrate HI workspaces and Folio office documents`.
- The catalog now records 35 unique upstream repositories across 36 workspace entries; Nextcloud is shared by Office and Shared Infrastructure, and Sculta is a separate Design submodule.
- Folio Documents now creates, imports, edits, saves, reopens and exports DOCX and ODT files through HI's workspace file backend. The document editor remains in HI's Folio interface; upstream office branding is not shown in normal Office navigation.
- DOCX import uses Mammoth (`mwilliamson/mammoth.js`, BSD-2-Clause), DOCX export uses `docx` (`dolanmiu/docx`, MIT), and ODT package import/export uses JSZip (`Stuk/jszip`, MIT option). These are library integrations, not copied ONLYOFFICE or LibreOffice source. Required package notices are included under `app/public/licenses/` and listed in `THIRD_PARTY_NOTICES.md`.
- The editor round-trips supported text, headings, lists, basic inline formatting and existing tables. Complex page layout, images, embedded objects, comments and tracked changes can change or be lost. New table creation is not available yet.

### Office workflow verification

| Check | Result |
| --- | --- |
| Browser preview: create DOCX, edit, save, reopen | Passed; entered content was present after reopening. |
| Browser preview: export DOCX, import it, reopen | Passed; imported content was present. |
| Browser preview: create ODT, edit, save, reopen, export, import | Passed; content survived the full workflow. |
| Markdown regression: create, edit, save and reopen | Passed; the saved text matched. |
| Folio navigation | Passed; Office exposes generic Connected services and keeps the document workflow in HI's UI. |
| `npm run build` | Passed; TypeScript check and Vite production build completed. |
| `cargo check --manifest-path app/src-tauri/Cargo.toml` | Passed. |
| `cargo test --manifest-path app/src-tauri/Cargo.toml` | Passed; the Rust crates currently contain zero tests. |
| Native Tauri DOCX/ODT file storage and OS import/export dialogs | Not driven end to end. Browser preview uses localStorage, so native storage/dialog behavior remains partial until exercised in the desktop app. |

Recommended next increment: connect the existing SheetJS workbook adapter to Folio Sheets, then verify editing, saving, reopening and CSV/XLSX/ODS import/export against the native workspace backend.

## Sprint 01 implementation (2026-12-24)

- Added typed HI-owned `WorkspaceStore`, `EngineAdapter` and `ServiceAdapter` contracts with structured integration failures.
- Added an engine registry for declared capabilities, readiness and version reporting. These declarations are metadata and need comparison against real runtime behavior; they do not prove product completeness.
- Routed shared file-explorer, history and workspace file operations through `WorkspaceStore`; routed engine discovery, selected engine workflows, sidecar launches and service probes through adapters.
- Restricted sidecar launch to known engine IDs and workspace mappings, resolved selected files inside the relevant workspace, and used controlled arguments/working folders. FreeCAD launches the GUI binary.
- Added cancellable, time-limited Synthea and Sculta processes with capped stdout/stderr. Synthea checks the runtime before creating a run and refuses to overwrite an existing named run.
- Browser preview workflow: created `Untitled-2.md`, edited and saved it, switched workspaces, reopened it and verified its text, exported it, then imported the downloaded copy. This used browser-local storage and is not proof of native filesystem behavior.
- Windows Tauri UI: created a Markdown document, edited it and invoked Save through the native workspace backend. Reopening the saved item, native import/export dialogs, UI cancellation and installed sidecar launch were not verified end to end.
- Verification passed: `npm run build`; `cargo check --manifest-path app/src-tauri/Cargo.toml`; `cargo test --manifest-path app/src-tauri/Cargo.toml --quiet` (5 tests); `cargo fmt --manifest-path app/src-tauri/Cargo.toml -- --check`; `git diff --check`.
- No dependencies or upstream source were added or changed; `THIRD_PARTY_NOTICES.md` is unchanged. No AI capability was introduced. Clinical remains synthetic-only; this increment does not authorize PHI.

### Recommended Gemini work

Start with a skeptical product-quality audit, consistent with the user's assessment at the top of this file. Do not treat S1 contracts or passing checks as a product-readiness milestone. First drive the native Windows UI through create/edit/save/reopen/import/export using the real Tauri file backend; then verify cancellation, timeouts, output-boundary failures and sidecar handoff. Review each workspace's navigation, empty states, error handling and end-to-end value, and revise completion labels from observed workflows. Keep the S2 security and local identity foundation ahead of any PHI-capable Clinical work.

## Starting state and what was built

The repository had no HI application code before this increment — only the
workspace catalog (`workspace.txt`, `ecosystem.json`), `HI.code-workspace`,
`sync.ps1`, README and 34 submodules. The new app lives in `app/`:

- **Tauri 2.13 + React 18.3 + TypeScript + Vite 6** desktop shell with a Rust
  backend (`app/src-tauri/src/lib.rs`).
- Seven workspaces with the original definitions preserved from
  `workspace.txt`: Office, Code, Design, Architecture Drawing, Research,
  Clinical, Shared Infrastructure, plus a Home overview.
- HI Folio design system with four themes (Morning, Afternoon, Evening, Night)
  and shared components: workspace rail, global command palette (`Ctrl+K`),
  contextual help (`F1`), settings, engine readiness panel, toasts, file
  explorer with import/export, full-text file search, version history with
  restore, PDF viewer, Monaco editor.

### Completed functionality

| Workspace | Delivered now |
| --- | --- |
| Office | Documents (Markdown/text plus DOCX/ODT Folio editing; DOCX/ODT browser workflow verified and native workflow still partial), Sheets (CSV grid and formulas), PDF (PDF.js page/jump/zoom), Diagrams (draw.io embedded editor with autosave), file creation/rename/delete/import/export. |
| Code | Folder picker (defaults to HI repo in desktop), project tree, Monaco tabs with syntax highlighting and TS/JSON/CSS/HTML language services, dirty tracking, `Ctrl+S` save, terminal (`run_command`), Source control panel (branch, changes, commits via real git). `.NET SDK` and Gitea engine detection. |
| Design | Asset library from the workspace (raster + SVG), image preview with dimensions/size, dominant-colour palette from raster images (click to copy hex), export asset, handoff to GIMP/Krita (raster) or Inkscape (SVG) when installed. |
| Architecture Drawing | Lists `.ifc`, `.3dm`, `.dxf` review files; runs `app/engines/inspect_model.py` with real IfcOpenShell/rhino3dm and a built-in DXF group-code reader; shows schema, units, storeys, spaces, layers, named objects and entity counts; handoff to FreeCAD/LibreCAD when detected. Includes a clear note that editing stays in the upstream app. |
| Research | BibTeX reference library import/export, manual add/edit, APA and Vancouver formatting, in-text citation copying; PDF library with PDF.js and page-pinned notes saved to `annotations.json` (click to jump to page); Writing Markdown with citation insertion, HTML export, and `quarto render` when the Quarto CLI is installed. |
| Clinical | Synthetic-data training gate, Synthea generation (count + optional seed) running the real jar in `projects/clinical/synthea/build/libs`, CSV cohort loader, patient search/list, chart tabs (overview, encounters, diagnoses, medications, allergies, observations, procedures), clinical notes saved to `clinical/notes.json`, audit trail in `clinical/audit.jsonl`. Training-only notice repeated in the workspace header. |
| Shared Infrastructure | Editable local service registry (`services.json`) for Nextcloud, Keycloak, Syncthing, Node-RED, Restic, Orthanc, Gitea, ONLYOFFICE, Grist; real HTTP probes with per-service Check and Check all; add/remove custom services; detected infrastructure tools. |

### Real integration choices (not faked)

- **Embedded/run locally**: draw.io webapp from the submodule (Rust loopback
  static server), PDF.js (`pdfjs-dist` 6.5.438), Monaco (`monaco-editor`
  0.58.0), IfcOpenShell + rhino3dm via Python, Synthea jar, git, OS file
  dialogs.
- **Sidecars**: LibreOffice, GIMP, Krita, Inkscape, FreeCAD, LibreCAD,
  Scribus, Zotero, JabRef, Syncthing, Node-RED and others are only shown as
  available when real detection succeeds; HI never fakes their UI. Clinical
  is the only workspace limited to synthetic training records, and it states
  this.
- **Services**: shown as Offline/Online only from a real HTTP probe; no
  simulated “connected” states.

## Verification performed

| Check | Result |
| --- | --- |
| `cd app && npx tsc --noEmit` | Passed |
| `cd app && npm run build` (type-check + Vite production build) | Passed |
| `cd app/src-tauri && cargo check` and `cargo build` | Passed (`target/debug/hi-desktop.exe` built) |
| Model engine CLI: sample `.ifc`, `.3dm`, `.dxf` via `engines/inspect_model.py` | Passed (IFC4 walls/doors/spaces/storeys; rhino3dm 9.2.0 layers/curves; DXF entities + layers) |
| Synthea CLI direct run (2 patients, seed 42) | Passed; CSVs created with expected headers |
| Desktop app — engine detection | Passed: 6/21 engines available on this machine (drawio, pdfjs, monaco, synthea, ifcopenshell, rhino3dm) |
| Desktop app — Office document save + history | Passed: file written to `%APPDATA%/com.hi.workspace/HI/workspaces/office`, `.history/Untitled.md/<timestamp>` created |
| Desktop app — draw.io Diagrams | Passed: embedded editor loaded from `http://127.0.0.1:<port>/index.html?...embed=1...` and rendered (screenshot reviewed) |
| Desktop app — Code terminal and Source control | Passed: `git log -1 --oneline` returned `e805c1b`; panel showed branch, one submodule state entry, commits |
| Desktop app — Architecture Drawing | Passed: `.ifc`, `.3dm`, `.dxf` inspected in the desktop workspace via IfcOpenShell 0.9.0.post1, rhino3dm 9.2.0 and DXF reader |
| Desktop app — Clinical Synthea generation + chart + notes + audit | Passed after fixing the Windows `\\?\` path bug: 2 patients generated from seed 42 into `synthea/run-.../csv`, encounters/diagnoses loaded, note saved, audit entries written (`generate_cohort`, `save_note`) |
| Desktop app — Shared Infrastructure probe | Passed: real check against `http://localhost:8080/` showed **Offline** with connection error (no service running here) |
| Browser preview — all seven workspaces UI (screenshots reviewed) | Passed: Home, Office docs/sheets/PDF/diagrams, Research refs/citations/writing, Code editor, Design asset preview, Clinical gate |
| UI fixes found during verification | BibTeX entry-body brace scanner fixed; Monaco workers + Node heap limit fixed; Windows verbatim path stripped for JVM engines; dead filter in Infrastructure save fixed |

### What was NOT verified (and why)

- **Native desktop visual layout beyond CDP screenshots**: OS-level screen
  capture returned black in this session, so the app window was checked with
  Chromium DevTools screenshots via the WebView2 remote debugging port. The
  reviewed desktop screenshots covered Home, draw.io diagrams and Clinical
  charts; other desktop screens were checked through DOM state, not visually.
- **Native OS import/export dialogs** (`dialog` plugin) were not driven
  interactively. The Rust import/export logic and UI wiring exist, but the
  modal Windows file picker was not clicked in this session.
- **Desktop Research PDF + annotations flow** was verified in browser preview
  on a real PDF, and the workspace binary read/write backend was exercised by
  the document path; the desktop PDF+annotation UI flow was not separately
  replayed end-to-end.
- **Desktop Design palette/export/sidecar launch** was verified in browser
  preview (palette/export) and engine detection; sidecar launch was not
  triggered because no GIMP/Krita/Inkscape/LibreOffice/FreeCAD executable was
  installed on this machine.
- **Desktop service Online state**: all probed services were offline on this
  machine; only the real Offline path was observed.
- **`npm run tauri build` (installer/bundle)** was not run. Only the debug
  desktop executable was built. Code signing, installer packaging and icons
  beyond the generated defaults are next.
- **Cross-platform**: only Windows 11 was tested. Linux/macOS builds, CI and
  packaging were not tested.
- **Sidecar GUI handoff on machines with installed apps** and Gitea/Quarto
  renderer/`.NET` workflows were not exercised beyond engine detection.

## Blockers and limitations

1. **Synthea jar is not committed** — it is built from the pinned submodule
   (`cd projects/clinical/synthea && ./gradlew shadowJar`, ~197 MB) and ignored
   by upstream git. A fresh clone must run that command before clinical
   generation works; the UI disables generation and states the reason when the
   jar is absent.
2. **Python engines are installed globally on this machine** (`ifcopenshell
   0.9.0.post1`, `rhino3dm 9.2.0`). A fresh machine must run
   `python -m pip install ifcopenshell rhino3dm`. The app reports them as
   unavailable until then.
3. **Large installer projects stay external** (LibreOffice, ONLYOFFICE, Grist,
   Nextcloud, OpenEMR, OpenMRS, OpenELIS, Orthanc, Penpot, Theia, IntelliJ,
   FreeCAD, Dynamo, Krita, GIMP, Scribus, Zotero, JabRef, Hypothesis,
   Keycloak, Syncthing, Node-RED, Restic). They are detected/sidecar/service
   entries, not embedded editors. This is deliberate and documented in
   `docs/INTEGRATION_MATRIX.md`.
4. **Inkscape submodule pin** (`1232eac68aff`) contains only `README.md` in
   its current pinned tree; it works only as sidecar detection/launch and must
   be re-pinned to a full source commit if Inkscape source is needed.
5. **Pre-existing untracked files left untouched**: `.vscode/` and
   `merge-workspace-sources.ps1` were untracked before this work and are not
   part of the commit. Decide whether to keep or remove them.
6. **Monaco bundle size**: the production JS bundle is ~4 MB (~1 MB gzip)
   because language workers load eagerly. Lazy workspace loading is a
   performance follow-up.
7. **Desktop coordinates/DPI**: UI automation clicks were done with DOM events
   because the WebView2 window's screen coordinates were offset at this DPI.
   This is a test-tooling issue, not an app bug.
8. **AI is excluded from HI.** The architecture and product plan prohibit
   assistants, models, generated content, agent workflows and AI-dependent
   automation. Upstream agent/MCP capabilities are not in HI's roadmap.

## Environment used for this verification

Windows 11, Git Bash; Node 22.18.0, npm 10.9.3; Rust/cargo 1.100.1; Java 17
(Adoptium); Python 3.10 with `ifcopenshell 0.9.0.post1` and `rhino3dm 9.2.0`;
WebView2 runtime; Chrome + agent-browser 0.27.0 for UI checks. No Docker, no
LibreOffice/GIMP/Krita/Inkscape/FreeCAD/Quarto/Zotero/Node-RED/Restic on this
machine, which is why the engine panel showed 6/21.

## Previous handoff recommendations (superseded by the product roadmap)

The following list was written before the product plan in
[`docs/MASTER_PRODUCT_PLAN.md`](docs/MASTER_PRODUCT_PLAN.md). Use the ordered
sprint roadmap there instead.

1. The feature branch is pushed; review `docs/INTEGRATION_MATRIX.md` and open a
   pull request to `main` when the branch is ready for review.
2. Complete the transitive npm, Cargo, Python and bundled-asset license audit,
   include all applicable notices in installer materials, and run
   `cd app && npm run tauri build` on supported platforms.
3. Manually test native import/export dialogs and sidecar handoff on a machine
   with installed apps; test Research PDF annotations in the desktop app.
4. Decide where engine prerequisites are documented in-app (an onboarding
   check could link to `pip install` and `gradlew shadowJar` steps).
5. Connect the existing SheetJS adapter to Folio Sheets and verify native
   CSV/XLSX/ODS editing and round trips. Then add service connectors in
   priority order: ONLYOFFICE/Grist/Nextcloud in Office, Gitea repository view
   in Code, Quarto render flow in Research.
6. Re-pin or replace the Inkscape submodule with a full-source commit; review
   LibreOffice/AGPL project distribution policy before any bundling.
7. Lazy-load workspaces and Monaco workers to cut startup time and bundle size.
8. Add CI (type-check, cargo check, frontend build) and a small smoke test
   checklist for the desktop flows listed under “not verified”.

## Product roadmap update

The target and ordered implementation sequence now live in
[`docs/MASTER_PRODUCT_PLAN.md`](docs/MASTER_PRODUCT_PLAN.md) and the seven
supporting documents linked there. Start with S0 baseline/source verification,
then S1 shared contracts and S2 identity, protected storage, audit and recovery.
Office-native workflow verification is in S3; later workspace increments
depend on those shared foundations.

The roadmap records the target of real PHI in the first professional Clinical
release, Uganda-only jurisdiction, and a full end state including records,
labs/imaging and non-AI clinical decision support. The current app is still
synthetic-only. Do not use it with identifiable patient information. Clinical
must remain blocked from PHI until the explicit legal, privacy, security,
clinical-safety, interoperability and regulatory release gate passes.

Planning documents:

- [`docs/MASTER_PRODUCT_PLAN.md`](docs/MASTER_PRODUCT_PLAN.md)
- [`docs/WORKSPACE_FEATURE_INVENTORY.md`](docs/WORKSPACE_FEATURE_INVENTORY.md)
- [`docs/INTEGRATION_ROADMAP.md`](docs/INTEGRATION_ROADMAP.md)
- [`docs/PLATFORM_ARCHITECTURE_PLAN.md`](docs/PLATFORM_ARCHITECTURE_PLAN.md)
- [`docs/UX_AND_INTERFACE_PLAN.md`](docs/UX_AND_INTERFACE_PLAN.md)
- [`docs/LICENSING_AND_REUSE_PLAN.md`](docs/LICENSING_AND_REUSE_PLAN.md)
- [`docs/SPRINT_ROADMAP.md`](docs/SPRINT_ROADMAP.md)
- [`docs/PRODUCT_GAP_ANALYSIS.md`](docs/PRODUCT_GAP_ANALYSIS.md)
