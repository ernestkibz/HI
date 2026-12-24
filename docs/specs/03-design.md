# 03 — HI Design Specification

**Product:** HI Design  
**Functional References (study only — do not copy, embed, or wrap):** GIMP (`GNOME/gimp`), Krita (`KDE/krita`), Inkscape (`inkscape/inkscape`), Scribus (`scribusproject/scribus`), Penpot (`penpot/penpot`), Sculta (`wrong-nebula/sculta`).

---

## 1. Purpose & Product Standard

HI Design is a genuine, GPU-accelerated creative production suite — **not** an image browser or launcher for external editors. It provides original engines for raster photo editing, digital painting, vector illustration, typography and page layout/prepress, UI/UX design & prototyping, and procedural/mesh 3D modelling & rendering.

---

## 2. Core Studios & Feature Requirements

### 2.1 Raster & Photo Editing Studio (Original Tile-Based Engine)
- **Color & Bit-Depth Pipeline:** Linear & sRGB working spaces, 8-bit/16-bit integer and 32-bit float channels, RGB/Grayscale/CMYK-softproof/Indexed modes, ICC color profile management, gamut warning, and non-destructive histogram/vectorscope/waveform scopes.
- **Tiled Canvas Architecture (Rust + GPU/WebGPU):** 256×256 or 512×512 sparse tiled mipmap storage with disk spillover for multi-hundred-megapixel canvases, smooth zoom/pan/rotate canvas, hardware-accelerated compositing, and dirty-region-only redraw.
- **Layers & Masks:** Raster, vector, fill, gradient, adjustment (live non-destructive), text, and nested group layers; layer masks, clipping masks, alpha lock, 25+ blend modes (Normal, Multiply, Screen, Overlay, Soft/Hard Light, Color Dodge/Burn, Difference, Hue/Sat/Color/Lum, etc.), opacity, fill, and layer effects (drop shadow, glow, stroke, bevel).
- **Selections:** Rectangle, ellipse, freehand lasso, polygonal lasso, magic wand, color-range select, feather/grow/shrink/border/invert/smooth, quick-mask edit mode, path-to-selection, saved selection channels.
- **Adjustments & Filters:** Levels, Curves (RGB + per-channel), Exposure, Highlights/Shadows, Hue/Saturation/Lightness, Color Balance, White Balance, Vibrance, Threshold, Posterize, Gradient Map, Channel Mixer, Black & White; Gaussian/Box/Motion/Radial/Lens Blur, Unsharp Mask/High-Pass Sharpen, Noise/Grain/Denoise, Distort/Liquify/Perspective/Warp, Vignette, Drop Shadow, Edge Detect, Emboss, Mosaic.
- **Transform & Retouch:** Crop (aspect/thirds/straighten), canvas/image resize (nearest/bilinear/bicubic/Lanczos), rotate/flip/shear/perspective/mesh warp, clone stamp, healing/spot-heal brush, dodge/burn/sponge, smudge/blur tool, red-eye removal, content-aware patch (classical PatchMatch algorithm — no AI).
- **Native Format & I/O:** `.hira` (tiled compressed archive with full layer/mask/adjustment graph), plus import/export for PNG, JPEG, WebP, TIFF, BMP, GIF, ICO, AVIF, OpenEXR/HDR, PSD (best-effort layered import/export), OpenRaster (`.ora`), RAW (via standard ordinary decoder library like LibRaw/rawloader if added).

### 2.2 Digital Painting Studio (Shares Raster Engine)
- **Original Brush Engine:** Dab-based & bristle-like procedural brushes with dynamic mappings (pressure, tilt X/Y, azimuth, velocity, distance, random) for size, opacity, flow, scatter, spacing, rotation, hardness, color jitter, and wet/smudge mixing.
- **Input & Tablet Support:** High-frequency pointer events (`PointerEvent` / native tablet Wintab/libinput/NSEvent pressure & tilt), weighted/lazy-string/velocity stroke smoothing stabilizers, snap-to-ruler/perspective-grid/ellipse guides.
- **Symmetry & Pattern Modes:** Mirror (X/Y/radial/mandala), wrap-around seamless tiling canvas for game/texture artists.
- **Color & Reference Tools:** Interactive color wheel (HSL/HSV/OKLCH), gamut masks, swatches/harmony generator, foreground/background swap, reference image board dock, flip-canvas shortcut (`H`), timelapse recording (optional frame capture).
- **Frame-by-Frame 2D Animation:** Timeline dock, raster animation layers, keyframes, duplicate/hold frames, onion skinning (prev/next tint), playback preview, export GIF/APNG/WebP/image sequence/MP4 (via standard system/library encoder).

### 2.3 Vector Illustration Studio (Original Bezier & Boolean Engine)
- **Scene Graph & Editing:** Multi-artboard/multi-page SVG-aligned document model (`.hivec` / clean SVG 2.0), outline/wireframe/normal/pixel-preview modes, rulers, grids, isometric/axonometric grids, rich magnetic snapping (nodes, midpoints, intersections, centers, guides, pixel grid).
- **Drawing Tools:** Pen tool (cubic Bezier with corner/smooth/symmetric nodes), pencil with curve fitting, primitive shapes (rect w/ independent radii, rounded/ellipse/star/polygon/spiral), arc, freehand calligraphy, variable-width strokes, gradients (linear/radial/conic/freeform mesh), patterns, brushes along path, arrowheads/markers.
- **Path Operations:** Full planar Boolean engine (union, subtract, intersect, exclude, divide, slice/cut), offset/inset/outset, simplify, flatten, outline stroke-to-path, object-to-path, compound paths, clipping masks, opacity masks, non-destructive live path effects (mirror, array, corner round, rough, envelope).
- **Vector Symbols & Styles:** Reusable symbols/clones with live update, graphic styles, global color swatches, bitmap-to-vector trace (classical contour/potrace-style algorithm).
- **Typography:** Artistic text, area text (threaded flowing boxes), text-on-path, OpenType features (ligatures, alternates, tabular figs), tracking/kerning/leading, spellcheck, convert text to outlines.
- **Export:** SVG (optimized/plain), SVGZ, PNG/JPEG/WebP/TIFF at multiple DPI/scales (1x/2x/3x), PDF (vector preserved), EPS/DXF basic export.

### 2.4 Page Layout & Prepress Studio (Desktop Publishing)
- **Publication Structure:** Facing pages/spreads, master pages with inheritance, page numbering/sections, baseline grid, column/margin guides, bleed/slug/crop/registration marks.
- **Linked Story Frames:** Text, image (linked or embedded with missing-link alerts), table, and vector frames; threaded text flow across pages with overflow warnings; wrap-around contours; inline anchored objects.
- **Editorial Typography:** Paragraph/character/table/cell styles, GREP/regex style rules, hyphenation & justification composer, drop caps, footnotes, TOC/bookmarks.
- **Print & Prepress:** CMYK/ICC soft-proofing, spot color definitions, overprint preview, ink-coverage warning, **preflight verifier** (low-DPI images, missing fonts, RGB in CMYK doc, overset text, missing bleed), collect-for-output packaging, PDF/X export prep.
- **Native Format:** `.hipub` (structured layout package).

### 2.5 Interface Design & Prototyping Studio (UI/UX)
- **Artboards & Auto-Layout:** Responsive frames with flex/grid auto-layout (direction, gap, padding, align, hug/fill/fixed), constraints (pin left/right/top/bottom/scale), scrolling frames, device presets (desktop/tablet/mobile).
- **Components & Design Tokens:** Master components, variants, property overrides, nested instances, shared ecosystem design libraries, **Design Tokens** (color, spacing, radius, shadow, typography, theme modes e.g. Obsidian/Daylight/HI Folio) exportable to CSS custom properties, JSON (W3C DTCG format), Tailwind/SCSS.
- **Interactive Prototyping:** Wire frame triggers (click/hover/press/delay/key), overlays/modals/drawers, transitions (instant/dissolve/slide/spring/smart-interpolate), starting flow markers, interactive preview player.
- **Developer Inspect Mode:** Select any element to view box model, spacing overlays, CSS/SVG/HTML snippets, asset export slices (`@1x`, `@2x`, `@3x`, SVG, WebP), and live handoff link straight into **HI Code**.

### 2.6 Procedural & Mesh 3D Studio (Original Engine — Replacing Sculta CLI)
- **Original HI Geometry Core (Rust):** Clean-room half-edge / indexed B-rep-lite + manifold mesh kernel (independent of Sculta's GPL codebase).
- **Parametric / Scripted Modelling:** HI's own clean declarative modelling language (`.hi3d`) supporting variables, functions, units (`mm`, `cm`, `m`, `in`), primitives (box, cylinder, sphere, cone, torus, 2D profiles, extrude, revolve, loft, sweep, helical threads, text3d), arrays/patterns, modifiers (bevel, chamfer, shell, fillet, subdivide, decimate), and manifold CSG booleans (union/subtract/intersect) with topology diagnostics (watertight, non-manifold edge count, boundary loop count, volume, surface area, bounding box).
- **Interactive 3D Viewport:** Real-time PBR/shaded/wireframe/X-ray/cross-section viewport (WebGPU / wgpu / WebGL2), orbit/pan/zoom/ortho-persp views, gizmos (translate/rotate/scale), snapping, material inspector (albedo, metallic, roughness, normal, emissive), studio/HDRI lighting presets.
- **Inspection & Drawing:** Automated orthographic 4-view + isometric snapshot renders, cross-section slicing, clearance/collision measurement between named parts, and dimensioned SVG blueprint projection.
- **Interoperability:** `.hi3d` native format + import/export for `.glb`/`.gltf`, `.obj`, `.stl` (binary & ASCII), `.3mf`, `.ply`, `.usd`/`.usda` (basic), `.svg`/`.dxf` 2D profile import/section export.

---

## 3. Cross-Workspace Integration

- Export **Design Tokens** directly into **HI Code** CSS/JSON files and sync live into HI's own theme system.
- Export vector logos, title blocks, and raster assets directly into **HI Office** Documents/Slides and **HI Architecture Drawing** sheet layouts.
- Share 3D mesh/GLB viewport engine and PBR renderer with **HI Architecture Drawing**.
- Use **HI Shared Infrastructure** asset library, color palettes, font index, version history, and backups.

---

## 4. Non-Negotiable Quality Criteria

- Remove all `launch_app` sidecar calls to GIMP/Krita/Inkscape/Scribus and remove all subprocess calls to the GPL **Sculta** CLI.
- Every studio listed above must operate on a real original editing engine, not thumbnail preview cards.
- Zero AI image generation or AI-assisted editing in this phase.
