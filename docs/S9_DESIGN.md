# S9 — Design raster, painting, animation and assets

Branch: `freepi/s9-design` (from the completed S8 branch). Status: **in progress**.
Slice 1 delivers an HI-owned raster operations, non-destructive colour and layer
compositing surface. Painting, animation, vectors, page layout and shared-asset
features remain for subsequent S9/S10 slices.

## Slice 1 — Raster editor (DS-1, DS-2, DS-3; PARTIAL)

Open **Design → Assets**, select a supported image and choose **Edit in raster**, or
open **Design → Raster** after selecting an asset in the asset grid.

### Real operations

- Pixel adjustments: brightness, contrast, saturation, grayscale, sepia, invert and a
  separable box blur.
- Geometry: clockwise 90° rotation, horizontal flip and vertical flip.
- Non-destructive preview: the pipeline is recomputed from the source pixels while the
  user changes controls; reset restores all defaults.
- Compositing: one HI fill layer with colour, opacity and Normal, Multiply, Screen or
  Overlay blending. A radial or linear mask gates that layer.
- Export: the flattened pipeline saves as `<name>-edited.png` in the Design workspace,
  never overwriting the source. A mask exports as `<name>-<mask>-mask.png`.
- Safety: editing is capped to a 1200 px longest preview edge; the UI states this and
  the source file is unchanged. The image is decoded with the browser canvas and all
  pixel operations run in `app/src/lib/raster.ts`.

### Tested pixel math

`app/tests/raster.test.ts` verifies colour parsing, brightness/grayscale/invert,
clockwise rotation and flip, Normal/Multiply compositing and opacity, radial mask
gating, blur bounds and the full non-destructive pipeline. The UI is integrated into
the Design workspace and builds in the production bundle.

### Remaining in these capabilities

- DS-1: crop, resize/resampling, arbitrary rotation, shear, canvas resize, image modes,
  colour profiles and 16-bit/TIFF export.
- DS-2: adjustment layers, levels, curves, hue rotation, colour balance, exposure,
  histogram/auto adjustments and per-channel controls.
- DS-3: multiple paint layers, layer management/reordering/groups, the full blend-mode
  set, editable masks/selections, clipping, layer styles and merge operations. Only a
  single fill layer with a generated mask is present.

## Slice 2 — Paint and brush presets (DS-5; PARTIAL)

Open **Design → Paint** after selecting an image, or use **Paint** from the asset
inspector. A blank 1000×700 canvas is available when no asset is selected.

- HI dab renderer: soft/hard radial stamps with size, hardness, opacity, spacing and
  colour, plus an eraser that clears existing pixels.
- Undo/redo keeps up to eight canvas snapshots; a new stroke truncates redo history.
- Built-in presets and the currently edited preset persist in `.hi/brushes.json`.
- Exports a new `<name>-paint.png` or `painting.png` into the Design workspace.
- The pointer is mapped into canvas coordinates so strokes remain aligned when the
  preview is CSS-scaled. The source asset is not overwritten.

`app/tests/brush.test.ts` verifies configuration round-trip/clamping, malformed-file
fallback, duplicate ID handling and dab spacing. Clone/heal/retouch tools, gradients,
bucket fill, text, dynamics and the rest of DS-5 remain.

## Slice 3 — Palette extraction and colour library (DS-14; PARTIAL)

Palette extraction now runs in the HI-owned Rust engine. `app/src-tauri/src/palette.rs`
decodes the image, box-filters it to at most 256 px when larger, counts pixels whose
alpha is below 16 as transparent and skips them, histograms the rest into 5-bit colour
cells, and splits the colour cube at population-weighted medians until the requested
swatch count is reached (clamped to 5–10, default 8). The result is deterministic:
the same image always yields the same order. `extract_image_palette` is the Tauri
command the Design asset inspector calls through `backend.extractImagePalette`; the
inspector shows sampled and skipped pixel counts beside the palette. When HI runs in a
plain browser the existing TypeScript sampler is still the fallback.

`app/src-tauri/src/palette.rs` carries seven Rust unit tests (gradient quantisation,
transparency reporting, fewer colours than requested, 5–10 clamping, empty input,
real PNG decode, real JPEG decode yielding 5+ swatches). `app/tests/palette.test.ts`
covers the frontend swatch conversions, JSON/CSS/SCSS serialisers, file-name
confinement, the ASE round trip, malformed ASE rejection, JSON import and LAB
conversion.

The desktop window could not be created in this verification session: `npm run tauri
dev` and the debug executable both stopped at WebView2 startup with
`HRESULT 0x800700AA ("The requested resource is in use")`, including after moving the
HI WebView2 profile aside, so the palette command was not exercised through a live
Tauri window here. It is compiled into the app (`extract_image_palette` in the
`invoke_handler` list) and the decode/quantise core is covered by the Rust tests. A
native Windows window run remains to be done.

Palettes are named and managed through WorkspaceStore in `.hi/palettes`:
Save As writes JSON (hex/RGB/HSL/HSV swatch records), CSS custom properties, SCSS
variables or an Adobe Swatch Exchange binary; a name that already exists asks before
overwriting. The Colour library reloads saved JSON/ASE palettes, renames them (with a
conflict prompt when the target name exists) and deletes them after confirmation.

The ASE reader decodes RGB, CMYK, grey and LAB colour entries; LAB is interpreted with
the D50 white point and Bradford-adapted to D65 before the sRGB matrix. The ASE writer
emits RGB entries.

Swatches reach the Vector editor: a click applies a fill or stroke to the selection,
and two swatches plus an angle build a linear gradient that does not depend on
selection order and round-trips through SVG `<linearGradient>`.

Remaining for DS-14: the right-click "Extract Palette" entry point, palette access
from Office and Architecture Drawing, and replacing the browser fallback sampler with
the Rust engine in any future non-Tauri build.

## Slice 4 — Animation and GIF export (DS-8; PARTIAL)

**Design → Animation** loads a selected image or a blank 480×360 canvas. Each frame is
independently painted with a soft brush; frames can be added, duplicated, deleted and
selected. Play/pause/stop loops through the frame list at 1–24fps.

`app/src/lib/gif.ts` is HI's own GIF89a writer: a 216-colour global palette, LZW
compression, Netscape loop extension, per-frame delays and transparency/disposal
control. `app/tests/gif.test.ts` checks the header, palette, frame markers and error
paths. A two-frame fixture was additionally opened with Pillow and decoded as 8×8,
2 frames, 100ms delay, with the expected red then green colours. The module exports
`<asset>-animation.gif` or `animation.gif` into the Design workspace.

Onion skin, frame reordering, per-frame durations, layer visibility, audio,
WebP/APNG/PNG-sequence and MP4 export remain.

## Slice 5 — Selection tools (DS-4; PARTIAL)

The Raster editor now supports drag-created rectangular and elliptical selections.
Select all, clear, 0–40px feathering and a dashed selection outline are available.
The non-destructive adjustment/layer pipeline is constrained to the selected region,
so changes outside the selection stay untouched. A grayscale selection mask can be
exported as `<asset>-selection-mask.png`.

Magic wand, lassos, quick selection, inverse/reselect, grow/shrink, selection
transforms and save/load-to-channels remain.

## Slice 6 — Linked Design assets in Office (DS-19; PARTIAL)

Office presentations now have a **Linked asset from Design** picker. Selecting a
Design image stores a versioned `{ workspace, id, path, version }` reference and does
not embed a second copy. The image is read from the Design workspace at render time in
the editor, presenter and next-slide views. The link status shows whether the source
is current; if its size/modification changes or the file disappears, the presentation
shows an update indicator and **Refresh link** accepts the new version.

Safe link fields survive deck normalisation; absolute and parent-traversal paths are
rejected. Named asset collections, full metadata and version browsing, other Office
consumers, Research/Architecture/Clinical insertion and linked-image round-trip export
remain.

## Slice 7 — Filter gallery (DS-6; PARTIAL)

`app/src/lib/filters.ts` adds HI-owned pixel filters: Gaussian blur, unsharp mask
(amount/radius/threshold), motion blur (angle/distance), median, deterministic
monochrome or colour noise, Sobel edge detection, posterize and solarize. The Raster
editor exposes them as a non-destructive live stage with the same output on PNG
export; an active selection restricts the filter.

The filter diameter/distance is capped at 30px for responsiveness, median radius at
3px, and Gaussian uses a separable kernel. The remaining photographic filter families,
Rust-side processing and GPU acceleration remain.

## Remaining S9 scope

DS-4 selections/channels, DS-5 painting and brushes, DS-6 filters, DS-7 vector tools,
DS-8 animation, DS-9 shared assets and link updates have not been implemented yet.
No reference-project editor, upstream engine, external application handoff or hosted
service is used. The prohibited Sculta integration remains removed.

## Verification (2026-12-29)

- `npx tsc --noEmit` — passed.
- `npm test` — **216 passed, 0 failed**.
- `npm run build` — passed (workspace-local TEMP).
- `python scripts/generate_capability_manifest.py` — 153 IDs: 1 implemented,
  85 partial, 53 planned, 8 unavailable, 6 withdrawn.
- `python scripts/verify_specs.py` — all structural checks passed.
- `app/tests/raster.test.ts`, `app/tests/brush.test.ts`, `app/tests/palette.test.ts` and
  `app/tests/gif.test.ts` — 16 targeted tests passed.
- A generated GIF fixture decoded successfully with Pillow (2 frames, 8×8, 100ms).

No native desktop screenshot session was available in this run; the browser preview
and production bundle compile, and the raster math is unit-tested. DS-1, DS-2 and
DS-3 remain PARTIAL until their remaining operations and a desktop interaction pass
are complete.

## Slice - Brush dynamics (DS-7)

**Status:** DS-7 moved from planned to PARTIAL.

`app/src/lib/brush.ts` gained a dab-dynamics model on top of the existing
preset serialisation:

- tip types `round-soft`, `round-hard`, `flat`, `fan`;
- flow, angle, roundness, scatter amount and scatter dab count;
- opacity, hue and brightness jitter with a HSL colour pipeline;
- weighted-average stabilizer (`stabilizePoint`) and seeded PRNG
  (`mulberry32`) so dab sequences are reproducible;
- `brushDabsAt` and `strokeDabs` produce the scattered/jittered dabs for a
  pointer step.

`PaintEditor` renders the new dab list (rotated/scaled ellipses, fan bristles),
applies the stabilizer to pointer points and exposes tip, flow, angle,
roundness, scatter, scatter dab count, opacity jitter, hue jitter, brightness
jitter, stabilizer and preset name controls, plus New preset and Delete preset.

Verified: `app/tests/brush.test.ts` 9 tests passed (defaults, clamping, scatter
bounds, deterministic stroke, colour jitter, stabilizer). Remaining DS-7 work:
custom bitmap tips and `.abr` import, texture patterns, pressure/velocity
transfer, wet edges, airbrush and noise.
