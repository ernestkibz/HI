# Design — Functional Inventory

Applications: GIMP (`GNOME/gimp`), Krita (`KDE/krita`), Inkscape
(`inkscape/inkscape`), Scribus (`scribusproject/scribus`), Penpot
(`penpot/penpot`), and **Sculta** (`wrong-nebula/sculta`, added separately).

HI's Design workspace is one creative environment: asset library, raster
editor, vector editor, palette tools, page layout, interface design and a
scripted 3D studio. GIMP, Krita and Inkscape are sidecars in HI today; Sculta
is integrated as a local engine; the rest is rebuilt in HI.

---

## 1. GIMP

**Role**: raster image editor for photo retouching, compositing and
graphics production.
**Rebuild priority**: P0 core photo edits (crop, resize, rotate, flip,
adjustments, export); P1 layers, masks, selection tools; P2 full filters
and scripting.

### Capabilities

- **Image operations**: crop, resize, scale, canvas size, rotate (90°/180°/
  270°/arbitrary), flip, shear, perspective, transform tools (move, align,
  rotate, scale, shear, perspective, unified transform), image mode (RGB,
  grayscale, indexed), bit depth (8/16/32-bit integer and float), colour
  profiles, resolution, print size.
- **Colour adjustments**: brightness/contrast, levels, curves, exposure,
  shadows/highlights, hue-saturation, colour balance, colourise, threshold,
  posterise, desaturate, invert, auto (colours, levels, white balance),
  gradient map, colour temperature, saturation, negative.
- **Filters**: blur (Gaussian, motion, pixellate, lens, selective), sharpen
  (unsharp mask), noise (add, spread, RGB, HSV, solid), distortion (waves,
  whirl, pinch, polar coordinates, ripple, lens distortion), light and
  shadow (drop shadow, vignette, bloom, gradients), enhance (destripe,
  healing, red-eye), artistic (oilify, cartoon, cubism, mosaic, clothify),
  decorative (old photo, sepia, film grain), map (bump, displace, tile,
  fractal), render (clouds, flames, patterns), combine, edge detect, blur
  and selective Gaussian, emboss.
- **Selections**: rectangle, ellipse, free select/lasso, fuzzy select
  (magic wand), by colour, intelligent scissors, foreground select, paths
  to selection, quick mask, grow/shrink/feather/border/sharpen, invert,
  save to channel, transform selection.
- **Layers and compositing**: layers, groups, masks, layer modes (blend
  modes: normal, multiply, screen, overlay, dodge, burn, soft light, hard
  light, difference, etc.), opacity, locks, clipping, alignment and
  distribution, merge down/flatten, layer effects (drop shadow, bevel,
  inner glow via filters), linked layers, layer attributes.
- **Drawing and retouching**: paintbrush, pencil, paint bucket, airbrush,
  ink, eraser, clone, healing, perspective clone, smudge, blur/sharpen
  brush, dodge/burn, paths, gradients (linear, radial, etc.), patterns,
  brushes (dynamics, pipe), text (rich text, text on path, outline), colour
  picker.
- **Paths and text**: path editor, stroke/fill paths, path to selection,
  text layers with formatting.
- **Channels and colour**: channel dialog, alpha channels, colour selectors,
  palette editor, gradient editor, swatches.
- **Animation and batch**: layer animation playback, image sequences,
  batch processing, command line (`gimp-console`, Script-Fu, Python-Fu),
  PDB procedural database, plugins, GEGL and BABL operations.
- **Channels/format exchange**: open as layers, overlay, create new from
  clipboard, paste as new image.

### Formats and configuration

- XCF (native, layers), PSD (import and export with layers), PSB, PNG, JPEG,
  WebP, TIFF, BMP, GIF, ICO, PPM/PGM/PBM, TGA, XPM, PCX, FITS, HDR, EXR,
  OpenRaster (`.ora`), Krita `.kra` (import), DDS, SVG (via render),
  PDF (via import plugin), EPS/PS (import), raw camera images.
- Config: `gimprc`, `sessionrc`, user plug-ins, `GIMP2_DIRECTORY`;
  preferences for colour management, tile cache, undo, tool presets.

### Shortcuts (common defaults)

- `R` rectangle select, `E` ellipse select, `F` free select, `U` fuzzy
  select, `O` by-colour select, `B` paintbrush, `P` pencil, `G` bucket,
  `X` airbrush, `C` clone, `H` healing, `Shift+E` eraser, `S` smudge,
  `Shift+U` blur/sharp, `T` text, `N` pencil, `M` move, `Shift+R` rotate,
  `Shift+T` transform, `Shift+S` scale, `I` colour picker, `Z` zoom,
  `Ctrl+Z`/`Ctrl+Y` undo/redo, `Ctrl+Shift+J` fit image in window,
  `Ctrl+Shift+D` duplicate image, `Ctrl+Shift+E` export, `Ctrl+O` open,
  `Ctrl+N` new, `Ctrl+S` save, `Tab` hide docks, `F11` full screen.
- Layer shortcuts: `Ctrl+Shift+N` new layer, `Ctrl+Alt+Shift+N` new layer
  group, `Ctrl+Shift+D` duplicate, `Ctrl+Shift+O` layer to selection,
  `Ctrl+M` merge down, `Ctrl+Alt+M` merge visible, `Ctrl+Shift+F` flatten.

### Edge cases and limits

- Very large images are tile-cached; GIMP keeps its own XCF project format.
- In HI, GIMP is detected and receives the selected raster asset as a
  sidecar; the rebuilt HI raster editor covers the P0 edits and saves
  PNG/JPEG. Layers, masks and GEGL filters remain GIMP work until rebuilt.

### HI rebuild target

HI original photo editor: open, crop, resize, rotate, flip, brightness/
contrast/saturation/hue, grayscale/sepia/blur, undo/redo, export PNG/JPEG,
colour extraction, and sidecar handoff. P1: selection tools and masks.
P2: layers and filter catalogue.

---

## 2. Krita

**Role**: digital painting and illustration application with animation
support (formerly KImageShop).
**Rebuild priority**: P1 brush/canvas basics; P2 animation, full brush
engines and colour management.

### Capabilities

- **Painting**: freehand brush, line, rectangle, ellipse, polygon, polyline,
  curve, dynamic brushes (pressure, tilt, speed, thinning, sensor-driven),
  blending modes for brush, stabiliser (basic, weight, uniformity, gravity,
  palette), mirror tools (horizontal/vertical), wrap-around mode, brush
  presets, brush editor (engine, tip, texture, dynamics), eraser, smudge,
  blur, deform, colour sampler, similar-colour selection ("magic wand"),
  contiguous selection (lasso), polygonal selection, elliptical/rectangular
  selection, outline selection.
- **Fill and colours**: fill foreground/background, pattern, gradient
  (linear, radial, conical, spiral, bilinear, reverse), shift+pick, colour
  history, palettes, colour wheel (multiple selectors: small, big, wheel,
  dark, minimal, hsl, digital), specific colours (gamut masks), foreground
  and background swatches.
- **Layers**: paint layers, vector layers, file layers, filter layers,
  fill layers, group layers, masks (transparency, filter, transform,
  selection), blending modes, layer styles (bevel, stroke, drop shadow,
  inner shadow, gradient, pattern), opacity, lock, alpha lock, quick group,
  layer copy/paste, move/duplicate, flatten, trim to selection, onion skins
  for animation, layer docker.
- **Vector and text**: vector layers (SVG-based), path tool, shape
  selection, text tool with SVG source editor, calligraphy tool, pattern
  editing, guides, grids, snap to grid/image/guides.
- **Filters and effects**: filter plugins (blur, colour, edge, artistic,
  map, noise, shadow, level, curve, HSV, colour balance, dodge, levels),
  filter masks (editable live effects), colour adjustments, perspective
  transform, lattice transform, warp, liquify, mesh transform, cagemode,
  deformation, crop, scale, resize canvas, rotate, shear, mirror, image
  split.
- **Animation**: timeline docker, keyframes, frame playback, onion skin,
  animation import/export (image sequence, `.gif`, `.webp`, `.apng`,
  `.mp4` via render), storyboard, creation from scratch or imported
  frames, animation curves, scripter.
- **Reference and resources**: reference image docker, comics manager,
  resource manager (brushes, gradients, patterns, palettes, workspaces,
  bundles, tags), PyKrita scripting, Krita Scripting, G'MIC-Qt, Photoshop
  file import (PSD layers, styles), OpenRaster import/export.
- **Productivity**: multi-document tabs, canvas-only mode, dockers (tool
  options, brushes, layers, colours, overview, palettes, patterns,
  gradients, tasks, animation, storyboard, presets), workspaces, session
  management, autosave, backups, crash recovery, wrap-around, scratch pad.
- **Formats**: `.kra`, `.krz`, `.ora`, `.psd` (read), `.png`, `.jpg`,
  `.webp`, `.tif`, `.bmp`, `.gif`, `.svg` (vector layer import/export),
  `.exr`, `.raw`, `.mp4`/`.ogv` animation render, `.kra` crash backup.

### Shortcuts (common defaults)

- `B` freehand brush, `E` eraser, `R` line, `Insert` or `Shift+Ins` new
  paint layer, `F2` rename layer, `Ctrl+J` duplicate layer, `Ctrl+E` merge
  with layer below, `Ctrl+G` group, `Ctrl+T` transform tool, `F5` reload
  image, `+`/`-` zoom in/out, `1`/`2`/`3` reset/fit/zoom-to-100%? (depends
  on keymap; `2` fit page, `3` zoom 100%), `D` reset colours, `X` swap
  colours, `Ctrl+Z`/`Ctrl+Shift+Z` undo/redo, `Tab` canvas-only mode.

### Edge cases and limits

- Krita requires OpenGL/ANGLE for canvas acceleration; brush engines are
  CPU/GPU heavy. On Windows, the bundled build ships Qt; detection via
  `krita.exe` in standard paths.
- In HI, Krita is a sidecar for painting; the rebuilt HI raster editor
  covers deterministic adjustments and export.

### HI rebuild target

P1 brush engine with basic round/soft brushes, pressure optional, smudge/
eraser, layers (at least raster layers) and a mask-free canvas. P2 animation
timeline and brush presets. Krita sidecar handoff handles illustration-heavy
work now.

---

## 3. Inkscape

**Role**: vector graphics editor for SVG illustration, typography, logos
and technical illustration.
**Rebuild priority**: P0 basic SVG editing (source, shapes, transforms,
export); P1 node/path tools, layers, text; P2 extensions, tracing and
colour management.

### Capabilities

- **Documents and view**: new/open/save, SVG and SVGZ, Inkscape SVG
  extensions, pages (multi-page SVG in Inkscape 1.2+), document properties,
  view modes (normal, outline, display, print colours), zoom (page, drawing,
  selection, width, 1:1), rulers, guides, grids, snapping (many modes),
  layer dialog, object tree, undo/redo, command palette.
- **Drawing tools**: rectangle, 3D box, ellipse/arc, stars/polygons, spirals,
  3D boxes, pencil (freehand), pen (Bezier), calligraphy, eraser, paint
  bucket, text (normal/flowed), spray, connector, diagram connectors,
  gradients, meshes.
- **Object editing**: select (click, rubberband, touch), node tool (edit
  nodes, join/break, add/delete, node types, simplify), transform (move,
  scale, rotate, skew, flip, 3D transform), align and distribute, arrange
  (raise/lower, object order), group/ungroup, clips, masks, pattern along
  path, object to path, stroke to path, trace bitmap, path operations
  (union, difference, intersection, exclusion, division, cut path, combine,
  break apart, stroke to path, inset/outset, offset), linked clones, symbol
  library, filters (blur, colour, morph, shadow, texture, image effects,
  bevel, roughness), extension effects, live path effects, appearance
  (fill, stroke, markers, paint order, stroke style), fill and stroke
  dialog, object properties, XML editor, undo history, selection sets,
  select same.
- **Text**: text tool, font selection, line spacing, kerning, letter
  spacing, super/subscript, text on path, flowed text, spell check, text
  alignment, text anchor, convert text to path.
- **Colour and resources**: colour palettes, swatches, gradients, pattern
  editor, markers, filters editor, resource manager, colour management
  (ICC profiles), CMYK support (partial), colour blindness simulation.
- **Import/export**: PDF (import with text/shapes, export), EPS/PS, PNG,
  JPEG, BMP, TIFF, WebP, ICO, SVG, SVGZ, OpenDocument Draw (`.odg`), DXF
  (import/export with LPE), HPGL, EMF/WMF, LaTeX, POV-Ray, HTML image maps,
  CSS/HTML export, batch export (multiple formats), extensions (inkex
  Python API), command line (`inkscape --export-*`, `--actions`, `--shell`),
  `--vacuum-defs`.

### Shortcuts (common defaults)

- `F1`/`S` select, `F2`/`N` node, `F3` zoom, `F4`/`R` rectangle, `F5`/`E`
  ellipse, `*` star, `F6`/`B` Bezier pen, `F9`/`D` pencil, `F8`/`T` text,
  `G` gradient, `U` paint bucket, `F7`/`Y` dropper, `X` eraser,
  `Ctrl+Z`/`Ctrl+Y` undo/redo, `Ctrl+D` duplicate, `Ctrl+G` group,
  `Ctrl+Shift+G` ungroup, `Ctrl+Shift+C` object to path, `Ctrl+Alt+C`
  stroke to path, `Ctrl+Shift+L` layers and objects, `Ctrl+Shift+F` fill
  and stroke, `Ctrl+Shift+E` export panel, `Ctrl+Shift+N` new layer,
  `Ctrl+Shift+U` unlink clone, `Alt+Shift+D` document properties, `5`
  page zoom, `6` width zoom, `3` drawing zoom, `1` 1:1 zoom, `Ctrl+A`
  select all, `Esc` deselect, `Shift+arrow` move selection by 10× step.

### Edge cases and limits

- Inkscape's pinned submodule (`1232eac68aff`) contains only `README.md`;
  detection works from installed Inkscape, not from the submodule tree.
- Complex filters and very large paths slow rendering; live path effects
  are Inkscape-specific and not preserved by other editors.
- HI's rebuilt vector tool edits SVG source and live preview; a shape/node
  editor is P1.

### HI rebuild target

P0: create/open/save SVG, source editor with live preview, insert basic
shapes/text, transform, colour, export PNG/SVG, zoom/pan. P1: canvas node
and shape editing, layers panel, text-on-path, path operations, align and
distribute. P2: live path effects and extension compatibility.

---

## 4. Scribus

**Role**: desktop publishing and page layout for print (books, brochures,
newsletters, posters, PDF with prepress).
**Rebuild priority**: P2 (page layout), use sidecar now.

### Capabilities

- **Document setup**: custom page sizes, facing pages, master pages, guides,
  margins, columns, baseline grid, document bleeds, slug, crop marks,
  marks and bleeds, sections, colour management (CMS, ICC profiles, CMYK,
  spot colours, Pantone), PDF/X export variants.
- **Frames**: text frames, image frames, render frames, late frames, tables,
  shapes, polygons, lines, bezier curves, default shapes, small palettes.
- **Text composition**: styles (paragraph, character, line, table, cell,
  default), typography controls (leading, tracking, kerning, hyphenation,
  ligatures, glyph scaling), story editor, inline frames, text on path,
  linked text frames with flow, drop caps, tab stops, columns and gaps,
  footnotes/endnotes (recent versions), bullets, baseline grid alignment,
  dictionaries and hyphenation, small caps, superscript/subscript, PDF
  bookmarks, table of contents.
- **Images and colour**: image import (TIFF, JPEG, PNG, SVG, EPS/PS via
  Ghostscript, PDF, PSD, BMP, GIF, XPM), image effects (brightness,
  contrast, blur, sharpen, colourise, greyscale, invert, saturation),
  embedded and linked images, image masks, clipping paths, colour
  management, gradients, patterns, transparency and blend modes.
- **Layout and drawing**: exact positioning and sizing, rotate, distribute
  and align, duplicate/multiple duplicate, transform, group, levels and
  layers (visible, printable, locked, flow, outline), smart guides, snap to
  guides/grid/objects, properties palette, content properties, action
  history, scrapbook, page numbering and sections, pages (insert/delete/
  move), preview mode.
- **Output**: PDF export (general, PDF/X-3, PDF/X-4, PDF 1.3/1.4/1.5/1.6,
  embedded fonts, compression, encryption, layers, bookmarks, thumbnails),
  EPS export, SVG export, image export (PNG, TIFF, JPEG), print, batch
  printing, preflight verifier, collect for output, colour separations,
  PostScript.
- **Extensibility**: Python Scripter, plugins, scripts console.
- **Formats**: `.sla` (gzip XML), `.sla.gz`, `.sla` templates, `.sce`
  Scripter scripts, IDML import (since 1.5), PDF/EPS/SVG/image export.

### Shortcuts (common defaults)

- `F2` properties, `F3` styles, `F4` layers? (Scripter-dependent; default
  `F6` layers, `F9` outline, `F10` content properties, `Ctrl+0` fit page,
  `Ctrl+Shift+G` ungroup, `Ctrl+G` group, `Ctrl+D` duplicate, `Alt+arrow`
  nudge, `Ctrl+Shift+D` multiple duplicate, `Ctrl+P` print, `Ctrl+S` save,
  `Ctrl+Shift+S` save as, `Ctrl+Shift+E` export as image, `Ctrl+Shift+P`
  preview mode, `Tab`/`Shift+Tab` next/previous object).

### Edge cases and limits

- Prepress needs Ghostscript for EPS/PS and a colour-managed output flow;
  fonts must be embedded for PDF/X.
- In HI, Scribus is only detected; page layout is a P2 rebuild. Use the
  sidecar for print production.

### HI rebuild target

P2: HI page layout with master pages, text and image frames, paragraph
styles, flowing text, guides, page numbers and PDF export with marks and
bleed. Sidecar handoff for prepress now.

---

## 5. Penpot

**Role**: open-source design and prototyping platform (UI, UX, design
systems, code handoff), web/self-hosted (Clojure/ClojureScript).
**Rebuild priority**: P1 wireframing and design tokens; P2 prototyping,
real-time collaboration and plugin runtime.

### Capabilities

- **Design canvas**: boards/artboards, rectangles, ellipses, paths, boolean
  operations (union, difference, intersection, exclusion, flatten), free
  drawing, pencil, text, images, SVG import/export, constraints and
  resizing, align and distribute, guides, grids, snapping, pixel grid,
  rulers, zoom, pages, layers panel, assets panel, selection and groups,
  masks, clipping, blend modes, opacity, shadows, blur (layer and
  background), borders, gradients, fills (solid, linear, radial, image,
  pattern), corner radius (independent corners), stroke alignment and caps.
- **Components and design systems**: components, variants, overrides,
  nested components, instances, swap component, detach, main components
  view, libraries (local and shared), library assets (components, colours,
  typography), design tokens (sets, themes, token types: colour, dimension,
  spacing, opacity, font, etc.), CSS custom properties and style dictionary
  export, "shared libraries" across files/teams.
- **Layout**: flex layout (rows/columns, alignment, gaps, padding, wrap),
  grid layout (columns, rows, gaps), absolute positioning, constraints for
  responsive behaviour, auto-layout in components.
- **Prototyping**: interactions (click, hover, press, drag), navigation
  actions (navigate to, open overlay, close overlay, back, previous
  screen, open URL, scroll to), overlays with position and animation,
  transitions (instant, dissolve, slide, push), prototype preview device
  sizes, flow starting points, prototype connections, presentation view.
- **Collaboration**: real-time multi-user editing, multiplayer cursors,
  comments (threaded, resolved), notifications, share links, public view,
  comment-only access, teams and projects, file history (versions),
  duplicate file, export/import `.penpot` files.
- **Handoff and export**: inspect mode (measurements, CSS/SVG/HTML snippets
  for elements, assets and tokens), export PNG/SVG/PDF/JPEG/WebP at
  multiple scales, code export for tokens and CSS, design system library
  export, "ready for dev" mark, changelog.
- **Extensibility**: plugins (JavaScript sandbox: create/edit shapes,
  colours, text, fonts, etc.), external plugins, API and webhooks, CLI
  tooling, self-host (Docker Compose) or SaaS.

### Formats and configuration

- `.penpot` file (own JSON/transit-based format), SVG import/export, PNG/
  JPEG/PDF export, CSS/HTML/JSON token exports, images; self-host config in
  `docker-compose.yml` and environment variables; feature flags
  (`enable-registration`, `disable-demo-users`, etc.).

### Edge cases and limits

- Real-time multi-user editing needs the Penpot service (PostgreSQL,
  Redis, Clojure backend, Node exporter); it is too heavy to embed. HI keeps
  Penpot as a planned service entry and sidecar reference.
- Fonts in self-hosted installs are limited to those installed; variable
  fonts support is partial.

### HI rebuild target

P1: HI board/artboard canvas with shapes, text, fills, strokes, shadows,
groups, layers, align, snapping, export PNG/SVG, local components and
colour/typography tokens. P2: prototyping interactions/preview, layout
constraints, libraries, plugin runtime and Penpot service connector.

---

## 6. Sculta (added repository — `wrong-nebula/sculta`, pin `9e02c2abf1d3`)

**Upstream role**: pure-Rust headless 3D polyhedral modelling engine with
automation and agent interfaces. HI's integration uses the modelling CLI; it
does not bring agent or MCP functionality into the product. It replaces
headless Blender mesh modelling, booleans and studio previews with a compact
declarative pipe language (`Sculta-Pipe`), a strict
manifold CSG kernel, a zero-GPU renderer, a 20-format converter, CAD export
and an MCP server. Binary footprint is about 1.7 MB native (about 0.8 MB
WASM), which makes it a practical embedded engine for HI.
**License**: GPL-3.0-or-later. HI runs the CLI as a separate process; no
Sculta code is copied into HI.
**HI integration priority**: P0 scripted 3D modelling, rendering and GLB
export (integrated now as Design → 3D studio); P1 converter, inspection and
blueprint drawing; MCP/agent tools are excluded from HI. FEM/print/CAD
sub-crates remain unselected pending a product need and license review.

### Capabilities

- **Sculta-Pipe language**: declarative statements, pipe chains
  (`box | bevel | shell | cut`), variables and named parts, semantic
  selectors (`vertical`, `top_rim`, `bottom_rim`, `outer_rim`, `top`,
  `sides`) that avoid fragile vertex indices, units declaration
  (`units("mm")`, default metres), comments and multi-line scripts.
- **Primitives**: box, cylinder, sphere, cone, torus, and more (see
  `sculta spec`): 2D sketch primitives `rect2d`, `circle2d`, `ellipse2d`,
  `slot2d`, `regpoly2d`; `extrude2d`; `text3d` (text as 3D geometry);
  `pipe`, `loft` (`segs` 8–128), helical `thread`, `sweep`; patterns
  `pattern_linear`, `pattern_radial`.
- **Modelling operations**: bevel (ring-preserving), chamfer, shell/
  solidify, fillet, `cut`, `union`, `intersect`, `difference`, 2D booleans
  (`union2d`, `cut2d`, `intersect2d`, `fillet2d`, `chamfer2d`,
  `offset2d`), smooth SDF booleans (`smooth_add`, `smooth_cut`,
  `smooth_intersect`), `decimate` (QEM), Catmull-Clark subsurf (crease
  aware), `repair()` / `sculta convert --repair` (weld, T-junction split,
  non-manifold prune, winding fix, hole cap), `mat(name, color, metallic,
  roughness)`, `at` placement arrays.
- **Strict manifold CSG**: booleans are strict by default; a result that
  would move a tool vertex rolls back with `SCULTA_BOOLEAN_APPROXIMATE`,
  exit code 3 and no output. `--no-strict` / `strict: false` allows
  inspection of approximate results and reports the largest measured tool
  vertex movement. Guarantees watertight/closed/non-manifold checks (`WT=ok
  NM=0 B=0`) for supported ops.
- **Spatial and kinematic contracts**: relational placement `| on(base)`,
  `| align(axis, min|center|max, val)`, inline `assert` expressions
  (`== != < <= > >=`, optional message, exact delta diagnostics, rollback,
  exit code 3), `clearance(a, b)` BVH-accelerated, `swing_clear`,
  `slide_clear`, `grounded(part, z=0)`, `connected([part])`, 2D `section`,
  `section_loops`, `section_area`, `volume`, `size_x/y/z`, `features(part)`
  (planes, bores, bosses, symmetry, wall-thickness statistics), Euler genus.
- **Lint and critique**: `sculta lint` / `--critique` / MCP `inspect({lint:
  true})`; zero-ML craftsmanship checks, pairwise assembly contact graph
  (INTERSECTING, CONTACT, NEAR_GAP, DISJOINT), clean builds produce no
  extra output.
- **Rendering and blueprints**: built-in 4-view (`quad`) or single-view
  (`front|back|right|left|top|iso`) studio PNG renderer with SSAO-lite and
  silhouette shading; diagnostic render modes `shaded|section|wire|scale`;
  optional JPEG previews (`--features jpeg`); dimensioned vector
  engineering blueprints: `sculta draw --out blueprint.svg`.
- **Format converter and import/export (20 formats)**: import/convert
  `.glb`, `.gltf`, `.obj` (multi-part `o`/`g`), `.stl` (binary and ASCII),
  `.3mf`, `.ply` (ASCII and binary LE/BE with colours), `.off`/`.coff`/
  `.noff`/`.4off`, `.usda`, `.usdz`, `.dae`, `.amf`, `.x3d`, `.wrl`, `.fbx`
  (binary and ASCII; `.blend` via a local Blender bridge), `.vox`
  (MagicaVoxel, import and voxelised export `--voxel-res`), `.dxf`/`.svg`
  (2D→3D extrusion `--extrude`, 3D→2D `--section`, 3D `.dxf` `3DFACE`),
  `.sculta` scripts, `.step`/`.stp` AP214 export (STEP import via
  `sculta-cad convert`), `.png` previews. Automatic unit scaling
  (`--from-unit`/`--to-unit`), Y-up/Z-up axis conversion, `--ascii` STL/PLY,
  `--merge`, multi-part preservation.
- **Interfaces**: `sculta` CLI (`eval`, `inspect`, `convert`, `render`,
  `draw`, `lint`, `spec`, `spec --gbnf`, `spec --topic stdlib`); `sculta-cad`
  (STEP, CAD conversions); `sculta-mcp` stdio MCP server (4 tools: `eval`,
  `inspect`, `tx`, `export`; `--root` confinement; JSONL session journal);
  WASM (`sculta-wasm`, npm package `sculta-3d` with JS helpers
  `exportMesh`, `renderPng`, `drawSvg`); other workspace crates:
  `sculta-core`, `sculta-lang`, `sculta-server`, `sculta-print`,
  `sculta-sheet`, `sculta-fem`; GBNF grammar for constrained decoding.
- **Transactions**: named snapshots (`tx`), rollback on failed strict ops
  and failed asserts.

### Workflows

- Write a `.sculta` script (for example a flange: `box | mat | cut(cyl) |
  cut(cyl, at=[...])`), run `sculta eval --strict --out model.glb --render
  model.png --draw model.svg script.sculta`, then view the PNG or convert
  the GLB to another format.
- Parameter sweeps and assemblies with `at` arrays, named parts and
  `assert` checks; section cuts and blueprints for documentation; inspect
  an existing 17-format mesh for invariants and CAD features.
- Upstream agent flow: `sculta-mcp --root <project>` in an MCP client;
  `eval` returns mesh summary and optionally writes outputs; `inspect`
  reports lint and geometric facts; `export` batches formats. HI excludes
  this interface under its no-AI product boundary.

### Shortcuts and configuration

- No GUI shortcuts (CLI/engine only). Configuration via CLI flags, the
  `SCULTA_BOOLEAN_APPROXIMATE` behaviour, `--strict`/`--no-strict`, `--unit`,
  `--root` for MCP, environment variables (`SCULTA_MCP_ROOT`), and the
  `grammar/sculta_pipe.gbnf` grammar. `sculta spec` prints a compact
  language reference; `sculta spec --topic stdlib` lists mechanical macros.

### Edge cases and limits

- GPL-3.0-or-later: HI calls the separately built binary and does not link
  or copy its code; redistribution of the binary carries GPL obligations.
- The native CLI needs Rust 1.82+ to build (`cargo build --release -p
  sculta-cli`, about 12 s incremental after dependencies) or the npm WASM
  package; JPEG output needs a C11 compiler and the `jpeg` feature; FBX
  export and `.blend` import need a local Blender bridge.
- Strict booleans can reject near-tangent or coplanar inputs; the user must
  adjust the script or use `--no-strict` knowingly. Very dense meshes slow
  booleans and rendering; voxel export can use significant memory.
- HI integration: Design → 3D studio lists `.sculta` scripts, creates a
  template, saves with history, runs `sculta eval --strict --render` and
  shows the PNG, GLB output names, exit code and log. Engine detection
  checks `HI_SCULTA_BIN`, `sculta` on PATH, then
  `projects/design/sculta/target/{release,debug}/sculta(.exe)`.

### HI rebuild target

P0 (delivered in this increment): script editor, template, build with
Sculta, PNG preview, GLB output, error log, engine status, workspace files.
P1: parameters and named examples; open `.glb`/`.obj`/`.stl` assets with
inspect summary; format conversion UI (import an asset, choose output
format, write into the workspace); blueprint SVG generation and preview;
run `lint` and show findings; history for generated assets.
P2: HI-native parametric 3D viewer (orbit/zoom of GLB), assembly contact
graph view and transactional snapshots (`tx`) in the UI. MCP/agent endpoints
are outside HI's product scope.

---

## Design parity checklist for HI

| Area | Required for parity | Current state reference |
| --- | --- | --- |
| Asset library, preview, palette, export, sidecar handoff | P0 | see COMPLETION_MATRIX |
| Raster editor: crop, resize, rotate, flip, adjustments, filters | P0/P1 | helpers exist; UI wiring tracked in COMPLETION_MATRIX |
| Vector editing: SVG source, shapes, nodes, layers, text | P0/P1 | source preview built; full canvas planned |
| Typography and page layout (Scribus) | P2 | sidecar only |
| Interface design and prototyping (Penpot) | P1/P2 | planned; service later |
| 3D modelling, rendering, CAD exchange (Sculta) | P0/P1 | 3D studio built in this increment |
| Layers, masks, brushes (GIMP/Krita) | P2 | sidecar |
| Animation, video, audio | P2 | not planned for first pass |
