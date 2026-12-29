#!/usr/bin/env python3
"""Generate the HI capability status manifest from FEATURE_INVENTORY.md.

The inventory is the authoritative source for every stable capability ID and
title. This script parses it, applies a curated, conservative status table with
evidence notes, and writes the manifest consumed by the Rust version interface
and the renderer capability registry.

Statuses:
  implemented  - full capability verified end-to-end on Windows desktop
  partial      - real implementation exists, but capability is incomplete
  planned      - no implementation yet
  unavailable  - a surface may exist, but the capability cannot work in this build
  withdrawn    - tombstone identifier with no product interface

Usage:
  python scripts/generate_capability_manifest.py          # write manifest
  python scripts/generate_capability_manifest.py --check  # fail if stale
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INVENTORY = ROOT / ".kiro" / "specs" / "hi-unified-ecosystem" / "FEATURE_INVENTORY.md"
OUTPUT = ROOT / "app" / "src" / "lib" / "capability-manifest.generated.json"
PACKAGE_JSON = ROOT / "app" / "package.json"
CARGO_TOML = ROOT / "app" / "src-tauri" / "Cargo.toml"

ENV_BY_PREFIX = {
    "OF": "office",
    "CD": "code",
    "DS": "design",
    "AR": "architecture-drawing",
    "RS": "research",
    "CL": "clinical",
    "SI": "shared-infrastructure",
    "IC": "platform",
    "GTR": "cross-environment",
}

EXPECTED_COUNTS = {
    "capability_sections": 128,
    "gtr_rows": 25,
    "withdrawn": 6,
}

STATUSES = ("implemented", "partial", "planned", "unavailable", "withdrawn")

SECTION_RE = re.compile(r"^### (OF|CD|DS|AR|RS|CL|SI|IC)-(\d+): (.+?)\s*$", re.MULTILINE)
HEADING_RE = re.compile(r"^### ", re.MULTILINE)
GTR_ROW_RE = re.compile(r"^\|\s*(GTR-\d{2})\s*\|\s*([^|]+?)\s*\|", re.MULTILINE)

# Curated status table. Anything not listed is "planned" unless the inventory
# marks it withdrawn. Never mark a capability implemented without a verified
# Windows desktop workflow; keep evidence notes short and factual.
OVERRIDES: dict[str, tuple[str, str]] = {
    # Office
    "OF-1": ("partial", "HI document model, DOCX/ODT codecs and Documents editor support paragraph/character styles, headings, nested lists, direct marks and clear formatting; ODT style fidelity and native Windows desktop verification are incomplete."),
    "OF-2": ("partial", "HI layout model, DOCX/ODT codecs and Layout panel support page size, orientation, margins, columns, headers/footers, first-page/odd-even and page borders; Preview renders genuine separate page boxes with per-page headers/footers and page numbering from a layout-aware paginator (explicit page breaks, pageBreakBefore and inline page-break runs counted); per-section/mirrored/paper-source settings, row-level table pagination across pages and native desktop verification are missing."),
    "OF-3": ("partial", "HI table model covers merge/split, borders/shading, header repeat, formulas, sort and table-text conversion with DOCX/ODT roundtrip tests; editor exposes insert, rows/columns, merge/split, sort, formulas and shading; drag resize, context menu and formula wizard are missing."),
    "OF-4": ("partial", "HI object model and editor support images with wrap, crop, border, alt/caption, shapes and grouping; DOCX/ODT roundtrip tested; brightness/contrast/saturation, free positioning, group UI and ODT crop/shape fidelity are partial."),
    "OF-5": ("partial", "HI comments, reply/resolve/delete, tracked insert/delete/format, accept/reject, compare-with-saved and DOCX roundtrip are implemented; ODT tracked changes round-trip through ODF 1.2 text:tracked-changes regions and change markers preserving insert/delete runs, authors and dates (regression-tested); change navigation/display options, formatting-change/move revision kinds in ODT and third-party Word verification are missing."),
    "OF-6": ("partial", "HI mail merge parses CSV, inserts {{fields}} and generates per-row documents; editor inserts fields and writes merged DOCX/ODT files; preview, concatenated/PDF output, email merge and envelope/label layouts are missing."),
    "OF-7": ("partial", "HI model builds TOC from heading styles, list-of-figures/tables, indexes and cross-references with DOCX/ODT roundtrip tests; editor insertion and automatic update exist; dot-leader display and multiple-section TOC options are partial."),
    "OF-8": ("partial", "HI model and editor support footnotes/endnotes, bookmarks, hyperlinks, fields and index marks with DOCX/ODT roundtrip tests; ODT cross-references serialise as ODF text:bookmark-ref/text:sequence-ref rather than literal text; reference-format variants beyond text/value and native desktop verification are incomplete."),
    "OF-9": ("partial", "HI built-in templates (blank, letter, report, resume, invoice, meeting minutes, project brief), style manager and template serialisation exist; new DOCX/ODT creation from templates verified in browser preview; custom template library UI is missing."),
    "OF-10": ("partial", "HI built-in dictionary, spelling suggestions, basic grammar rules, autocorrect, thesaurus, word count and editor Tools panel are implemented; context-menu spelling, advanced grammar and native Windows desktop verification are missing."),
    "OF-11": ("partial", "HI-owned workbook model and SpreadsheetEditor support multi-sheet add/rename/delete/reorder/colour/hide, cell/row/column editing, freeze rows/cols, merged cells, name box navigation, defined names and formula bar; XLSX/ODS/CSV import/export round-trip tests pass. Split-pane view, row/column resize UI, Go To special and native Windows desktop verification are missing."),
    "OF-12": ("partial", "HI-owned formula engine exposes 240 functions with dependency-aware recalculation, dynamic arrays/spill, structured references, named ranges, circular-reference reporting and an iterative-calculation cap; formula, I/O and 3000-row performance tests pass, and the editor provides autocomplete and a searchable function browser. Complex statistical/financial edge cases and native desktop verification remain."),
    "OF-13": ("partial", "HI formatting model and editor cover built-in number formats, font/fill/colour/alignment/wrap/borders, merge, conditional formatting (highlight, duplicate/unique, top/bottom, averages, data bars, colour scales, icon sets, formula), rule priority/reorder/stop-if-true and XLSX/ODS round-trip; diagonal borders, shrink-to-fit, text direction, preset cell styles, format painter and full rule editing UI are missing."),
    "OF-14": ("partial", "HI data-ops engine and editor support multi-level sort with header detection, autoFilter criteria with hidden rows, advanced criteria parsing, named tables with structured references, data validation (whole, decimal, list, date, time, textLength, custom) with error styles and circle-invalid-data; sparklines are implemented; dropdown filter UI, top-10 autoFilter options and full validation input-message editing are partial."),
    "OF-15": ("partial", "HI chart engine renders SVG for column, bar, line, area, pie, doughnut, scatter, radar and combo charts with labels, legends, stacking, trendlines and combo axes; charts round-trip in XLSX/ODS with tests, and the editor adds charts and exports SVG/PNG. 3D charts and native desktop verification are missing."),
    "OF-16": ("partial", "HI pivot engine covers multiple row/column/value fields, filters, grouping, aggregates, showAs modes, refresh and write-to-sheet, with tests and an editor panel for building, refreshing, deleting and previewing pivots; XLSX/ODS pivot metadata round-trips. Calculated fields, slicers and native desktop verification are missing."),
    "OF-17": ("partial", "HI print engine resolves print areas, paper size, orientation, scale, fit-to-width, headers/footers, page breaks, gridlines, headings and sparklines; preview HTML and PDF export work and print settings round-trip in XLSX/ODS. Native print dialog/paper-size fidelity and desktop verification are unverified."),
    "OF-27": ("partial", "HI relational database model covers typed tables, required/default values, choice lists, references, formula columns, duplicate/delete rows, undo/redo, CSV export with resolved references and atomic validated CSV import; the Data tool supports table/column creation, inline row editing, add/duplicate/delete rows and CSV import/export. Single-user JSON persistence only; native desktop verification pending."),
    "OF-28": ("partial", "HI relational expression evaluator supports $column references, arithmetic/comparison/text/conditional expressions, FIND/LIST lookups, aggregates, and saved grid/card/gallery/link views with filters and visible columns; editor manages views and previews each type. Expression language is intentionally simpler than Python; advanced gallery thumbnails and link-management UI are partial."),
    "OF-29": ("partial", "HI relational forms support field selection, required/help metadata, conditional visibility, public descriptors and submissions; reports resolve text/metric/summary/chart widgets and export PDF; access rules enforce read-write/read-only/no-access across rows, CSV, views, forms and reports with permission-denial tests; editor provides forms, report builder/preview/PDF and access-rule controls. Public local-server form URLs and identity-provider integration are not implemented."),
    "OF-30": ("partial", "HI calendar persists .hicalendar files with month/week/day/agenda views, multiple colour calendars, event create/edit/delete, daily/weekly/monthly/yearly recurrence with interval/count/until, single-occurrence and series editing/deletion, and .ics import/export including RECURRENCE-ID overrides. CalDAV/Nextcloud sync, a 5-day week mode, shared-calendar identity and native Windows desktop verification are missing."),
    "OF-31": ("partial", "HI tasks persist .hitasks files with list and status-board views, search and status/priority/tag filtering, sorting, title/due date/priority/status/description/assignee/tags/subtasks, drag-between-columns status changes, recurrence rule fields, and .ics VTODO import/export. Recurring task occurrence generation, assignee selection from local accounts and native Windows desktop verification are missing."),
    "OF-18": ("partial", "HI-owned presentation editor supports add/delete/duplicate/reorder slides, four slide layouts, deck themes, per-slide backgrounds and accents, workspace images with captions, native .hislides persistence, PPTX import/export and speaker-note fields. Missing: multiple slide masters, logos on a master, 4:3/custom sizes, section grouping and full third-party PPTX fidelity."),
    "OF-19": ("partial", "Title, body and workspace-image placeholders are editable and stay inside the slide; images have captions. Shapes support twelve basic kinds (rectangle, rounded rectangle, ellipse, triangle, diamond, parallelogram, trapezoid, pentagon, hexagon, five-point star, line and arrow), solid or no fill, outline colour/weight, selection, drag positioning, numeric geometry, delete and front/back ordering. Shapes render in the editor and presenter and export to PPTX. Missing: connectors and callouts, other star and shape kinds, gradient/pattern/picture fills, dashed outlines and advanced arrow ends, shadow/reflection/glow/soft-edge effects, grouping, align/distribute, image crop/resize handles, SmartArt-style diagrams and shape import from PPTX."),
    "OF-20": ("partial", "Per-slide transitions (fade, push/wipe in four directions, split, cover, uncover, zoom, dissolve, random) and animations for title/content/image/caption persist in .hislides. Transitions carry duration and on-click/after-delay triggers; animations carry entrance, exit and emphasis effects, eight fly origin directions, duration, delay and on-click/with-previous/after-previous grouping. The Motion inspector adds/removes/reorders and previews animations, and the presenter steps motion with mouse/keyboard plus automatic slide advance. Missing: shape/arbitrary-element animation, click-anywhere show playback, an in-editor draggable timeline and PPTX motion import/export."),
    "OF-21": ("implemented", "Per-slide speaker notes support rich text with bold, italic, underline and bullet lists. Notes use a small safe markup subset with an editor preview, B/I/U and bullet toolbar actions, a bullet-list toggle, and Ctrl/Cmd+B/I/U shortcuts; unclosed markers stay literal and content is never injected as HTML. The notes persist in .hislides, render formatted in presenter view and notes-only print pages, and export to PPTX as plain text. Presenter mode includes current slide, next-slide preview, notes, elapsed timer, total slide count, clickable slide navigator, advance/back controls, keyboard shortcuts, and a blank-screen toggle. It uses a split-screen fallback when no second display is available."),
    "OF-22": ("partial", "HI-owned PDF document model reads page count, page sizes/rotation, metadata and the outline tree, extracts a content-stream text layer with ToUnicode decoding, searches with hit counts, snippets and highlighting, and navigates pages. Search supports case-sensitive and whole-word filters, occurrence-level previous/next navigation and active-match highlighting. It resolves the catalog /PageLabels number-tree styles (decimal, Roman and alphabetic with prefixes) and shows labels in the page selector, page meta and search hits. A basic visual renderer draws filled/stroked vector paths (rectangles, lines, curves, colours, transforms) and positioned text in an SVG page view with a Visual/Text toggle; verified in the native desktop app and covered by unit tests. Missing: images and image XObjects, embedded-font metrics/encoding fidelity, rotation and clipping, zoom/fit, text selection and copy and thumbnails."),
    "OF-23": ("partial", "Office PDF reader supports page-pinned notes, yellow drag-to-highlight region annotations stored in the workspace annotations.json, an annotation list that jumps back to its page and deletes entries, and flattened export of notes and highlights into a new PDF copy; verified in the native desktop app and covered by unit tests. Missing: underline/strikeout/ink/stamp annotations, text-selection anchoring, editing existing note text, colours/tags, PDF-native annotation objects (currently flattened with pdf-lib), and annotation sidecar import/export."),
    "OF-24": ("partial", "HI PDF forms detect AcroForm text, checkbox, radio, dropdown and option-list fields, show them in the reader, fill values and save a new PDF byte stream; verified in the native desktop app and covered by round-trip tests. Missing: multi-select choice lists, signature and push-button fields, form flattening, XFDF/JSON export, required-field validation and XFA forms."),
    "OF-25": ("partial", "HI-owned diagram engine and editor support .hidiagram pages, a built-in shape library, shape/connector selection, drag-move, connect mode, orthogonal/curved/straight connectors with arrowheads, inspector editing, undo/redo, zoom/pan, grid/snap, autosave and multi-page navigation; verified in the native desktop app. Missing: swimlanes/pools, groups, layers, ruler guides, alignment/distribute, ordering, duplicate, find/replace, tags and auto-layout."),
    "OF-26": ("partial", "Diagrams import Draw.io XML and Mermaid flowcharts, and export .hidiagram JSON, clean SVG, PNG, JPEG and PDF; round-trip unit tests and native desktop checks pass. Missing: full Mermaid sequence/class/ER/Gantt, CSV import, PlantUML parsing and waypoint drag rerouting."),
    "OF-32": ("partial", "Optional ONLYOFFICE service entry and HTTP probe exist; API exchange and external-browser link are missing."),
    "OF-33": ("partial", "Optional Grist service entry and HTTP probe exist; API exchange and external-browser link are missing."),
    "OF-34": ("partial", "Optional Nextcloud service entry and HTTP probe exist; CalDAV/CardDAV exchange is missing."),
    # Code
    "CD-1": ("partial", "HI-owned textarea editor with token highlight overlay (keywords, literals, types, strings, numbers, comments), in-file find/replace with case option, Tab snippet expansion and Ctrl+S; grammars, folding, multi-cursor, minimap, project-wide replace and settings remain."),
    "CD-2": ("unavailable", "No language services; navigation and symbol tools are unavailable."),
    "CD-3": ("partial", "HI-owned Rust LSP process bridge with Content-Length JSON-RPC framing, bounded message queues, configured local server launch and clean close; Language module performs initialize, document sync, completion, hover, definition, references, workspace rename edits and push diagnostics. Inline UI, code actions, formatting, inlay hints, semantic tokens, pull diagnostics and automatic server discovery remain."),
    "CD-4": ("partial", "HI-owned line diff editor with line numbers and added/removed rows plus per-hunk working-tree revert; three-way merge editor, word-level diff and arbitrary-file diff remain."),
    "CD-5": ("partial", "Code workspace has a real folder tree and tabs for an opened folder; full project/solution model is missing."),
    "CD-6": ("partial", "Integrated terminal opens real shell sessions (cmd, Windows PowerShell, PowerShell 7) with tabs, live output polling and session kill, plus one-shot commands with operation-id cancel; no PTY, shell integration, search or environment overrides."),
    "CD-7": ("partial", "Real git branch, status, commit, branch switch/create, diff, per-hunk working-tree revert, stash push/list/apply/pop/drop, merge and non-interactive rebase with abort; conflict editor, tags, remotes and blame/history missing."),
    "CD-8": ("partial", "HI-owned Rust DAP process bridge with Content-Length JSON-RPC framing and bounded queues; debugger module launches a configured local adapter, sets conditional line breakpoints and stops before launch, lists threads and stack frames, loads variables from scopes, evaluates watch expressions, steps/continues, streams debug output and reads adapter-reported memory as a hex dump. Launch-file variants, attach, hit counts/logpoints/function and exception breakpoints, inline values, expandable objects, setting variables and a debug console REPL remain."),
    "CD-9": ("partial", "Code workspace task runner reads .hi/tasks.json, detects Cargo/npm/.NET/Python tasks from project manifests, runs through the Rust engine command with operation-id cancellation, captures stdout/stderr and parses rustc/tsc/msbuild-like/python/generic diagnostics into a clickable Problems list that opens the file at the reported line; compound tasks and presentation settings remain."),
    "CD-10": ("partial", "Code workspace Test Explorer discovers test source files, runs test-group tasks through the Rust engine (cancel supported) and parses Node TAP, Cargo, pytest, Jest JSON, xUnit XML and TRX output into pass/fail/skipped items with navigation to test files; per-test execution, coverage overlays, debugging tests and rerun-failed remain."),
    "CD-11": ("partial", "Code workspace .NET module detects the SDK, discovers .sln/.slnx/.csproj/.fsproj files, creates console/classlib/xUnit/NUnit/MSTest projects from installed SDK templates, and runs build/test/run through HI's engine with cancellation, captured output and clickable MSBuild problems; package browser, restore progress, publish/pack, user-secrets and workload/version reporting remain."),
    "CD-12": ("partial", "Code workspace REST client: method, URL validation, headers, body, send via the Rust bridge, status/duration/headers/pretty-JSON response view and named saved requests in the Code workspace; environments, collections, other body types and history remain."),
    "CD-13": ("partial", "HI notebook viewer parses .ipynb and renders read-only Markdown, highlighted code cells (language mapped from the kernelspec) and static outputs (text, image, HTML, error) with a Markdown export; a command-palette export entry is missing."),
    "CD-14": ("partial", "Optional Gitea service entry and HTTP probe exist; repository connector UI is missing."),
    # Design
    "DS-1": ("partial", "HI-owned raster editor loads a workspace image, applies pure-box blur, 90-degree rotation and horizontal/vertical flips, and saves a new PNG without overwriting the source. Preview caps large images at 1200px; crop, arbitrary-angle rotation, resize and arbitrary selection operations remain."),
    "DS-2": ("partial", "Non-destructive colour pipeline previews brightness, contrast, saturation, grayscale, sepia, invert and blur against the source pixels and exports the flattened result to a new PNG. Histograms, curves, colour balance, channels and editable adjustment layers remain."),
    "DS-3": ("partial", "HI-owned compositor supports a fill layer with opacity, normal/multiply/screen/overlay blend modes and radial or linear masks. Masks export as grayscale PNG and the flattened image exports as PNG. Multiple layers, named layer stack, editable layer pixels, selection masks and PSD import/export remain."),
    "DS-4": ("partial", "Raster editor supports rectangle and ellipse selections dragged on the canvas, select-all, clear, pixel feathering, constrained pipeline preview/export and grayscale selection-mask PNG export. Channels, invert/reselect, lasso/magic-wand/quick selection, grow/shrink, selection transform and context-aware tools remain."),
    "DS-5": ("partial", "HI-owned raster Paint module renders soft/hard radial stamp dabs with size, hardness, opacity, spacing, colour and eraser modes over a blank or selected workspace image, with an eight-state undo/redo history and PNG export. Built-in and saved brush presets load from .hi/brushes.json. Clone/heal/retouch, gradients, fill and text remain."),
    "DS-7": ("partial", "HI dab-based brush engine (app/src/lib/brush.ts): tip types (round soft, round hard, flat, fan), size, opacity, flow, hardness, spacing, angle, roundness, scatter amount and scatter dab count, opacity/hue/brightness jitter, a weighted-average stabilizer, seeded PRNG and stroke interpolation. Paint panel exposes tip/flow/angle/roundness/scatter/jitter/stabilizer controls, preset rename, new and delete, and saves presets to .hi/brushes.json. Remaining: custom bitmap tips and .abr import, texture patterns (scale/depth/blend), transfer curves from pen pressure or velocity, wet edges, airbrush, noise, foreground/background colour dynamics, smoothing algorithms and tip bitmap rendering."),
    "DS-6": ("partial", "HI Filter gallery applies Gaussian blur, unsharp mask, motion blur, median, deterministic add-noise (mono/colour), Sobel edge detection, posterize and solarize as non-destructive stages with live Raster preview and the same output on PNG export. Selections restrict the filter. Radius is capped for responsiveness; the remaining blur/sharpen/noise/distort/stylize/artistic/render/texture families, a Rust filter path and GPU acceleration remain."),
    "DS-9": ("partial", "HI Vector editor provides an editable node/handle model, pen drawing with click or drag handles, close/finish path, node selection and dragging, midpoint insertion, node deletion, cusp/symmetric conversion, close/open, reverse direction, and SVG path serialisation/import. General Boolean path operations on curves, stroke-to-path, simplify/smooth, break/join and Architecture overlay reuse remain."),
    "DS-10": ("partial", "Vector text objects support editable content, position, size, family, weight and letter spacing and round-trip through SVG. Shape tools cover rectangles and ellipses, but polygon/star/spiral/connector/3D box, per-corner radii, arcs, text on path, area text, text-to-path and advanced typography remain."),
    "DS-11": ("partial", "Boolean union, difference, intersection and exclusion are implemented for axis-aligned rectangle pairs via an exact grid decomposition into one compound path. General curved-path booleans, division/cut, gradients/patterns, stroke caps/joins/dashes/markers, SVG filters, blending, align/distribute, groups, clipping/masks and layer ordering remain."),
    "DS-8": ("partial", "HI Animation module paints editable frames from a blank or selected image, adds/duplicates/deletes frames, selects and plays them at 1-24fps, and exports an animated GIF89a through HI's own 216-colour palette and LZW encoder. Onion skin, reordering, per-frame duration, layer visibility, audio, WebP/APNG/PNG-sequence and MP4 export remain."),
    "DS-12": ("partial", "HI Layout editor has multi-page A3/A4/Letter documents, add/delete/reorder pages with SVG thumbnails, a brand/page-number master on every page, linked text frames with measured word flow, overflow preflight, save/load of HI layout JSON and PDF export. PDF export embeds a DejaVu Sans subset and in PDF/X-3 mode writes sRGB OutputIntent + ICC profile, PDF/X metadata, TrimBox and crop marks. Image/shape frames, full master-item editing, paragraph/character styles, colour/spot management, full preflight, EPS/image export and independently certified PDF/X conformance remain."),
    "DS-13": ("partial", "HI Interface editor has phone/tablet/desktop/custom artboards, creates components, edits their state variants, places two or more instances, resolves per-instance variant states, supports per-instance text/fill overrides, adds custom state variants and produces copyable CSS for the selected variant. Nested frames, component swapping/detaching, multi-property variants, token sets, constraints, auto/grid layout, prototype interactions/transitions and preview playback remain."),
    "DS-15": ("partial", "HI solid modeller builds a parametric extruded box with four subtracted corner cylinders, renders an isometric canvas preview, reports manifold edges/shells, volume, surface area, bounds and counts, saves PNG/GLB, converts the saved GLB bytes to binary STL, and generates a dimensioned top/front/side blueprint SVG. The HI-owned sweep is limited to this primitive; the modelling script parser, arbitrary CSG, additional solids, subdivision, materials, lighting controls, 3MF/OBJ/PLY and the remaining inspection checks are not implemented."),
    "DS-16": ("partial", "HI Design has a session-only Penpot URL/token connector which lists teams, projects and files, creates a file in a project, uploads a Design-workspace SVG or PNG through the media API, and opens a project in the system browser with an explicit external-service label. HI never embeds a Penpot editor or uses Penpot for rendering/conversion. The connector was unit-tested with mock transport only; live authentication, permissions, server-version compatibility and real upload responses were not exercised, and file download/import back into HI is not implemented."),
    "DS-14": ("partial", "The Design asset inspector extracts 5-10 dominant colours with the HI-owned Rust median-cut quantiser (app/src-tauri/src/palette.rs, command extract_image_palette): pixels below alpha 16 are counted and skipped, pixels are histogrammed into 5-bit colour cells, the cube is split at population-weighted medians until the requested swatch count (clamped to 5-10) is reached, large images are box-filtered to 256 px first, and the result reports sampled and transparent pixel counts. Swatches show hex and click-to-copy with RGB/HSL/HSV detail. Named palettes save to .hi/palettes through WorkspaceStore as JSON, CSS custom properties, SCSS variables or an HI-written ASE binary, with an overwrite prompt on duplicate names; the Colour library reloads JSON and ASE palettes, renames them (with a conflict prompt) and deletes them after confirmation. Palette swatches apply to vector fills and strokes, and two swatches plus an angle build a linear gradient that round-trips through SVG. The ASE reader decodes RGB, CMYK, grey and LAB entries (LAB D50 converted to sRGB). Remaining: the right-click Extract Palette entry point, palette access from Office and Architecture Drawing, and the browser fallback sampler used outside Tauri."),
    "DS-19": ("partial", "Office presentations can link an image from the Design workspace by path and version without embedding a second copy; the source is loaded at render time, changed/missing files are detected by size and modification time, and Refresh link accepts the new version. Full asset metadata, named collections, version browsing, multi-environment insertion, non-presentation consumers and linked-image round-trip export remain."),
    # Architecture Drawing
    "AR-2": ("partial", "HI 2D CAD layer table supports add, colour (ACI index), on/off visibility, rename and delete (its entities move to layer 0); hidden layers are skipped in preview and written as frozen LAYER flags that round-trip through the DXF codec. Blocks: define a block from a selected entity, insert INSERT references with base point, scale and rotation, BLOCK/INSERT DXF round-trip and expanded PDF plotting. Aligned dimensions (two extension points, offset, text override) create, render and round-trip; dimensions use named styles (STANDARD plus custom) with precision 0-8, unit formats (decimal, architectural, engineering, scientific, fractional), symmetric tolerance and alternate units, with a DIMSTYLE table and dimension style name round-trip. Hatching: hatch patterns (SOLID, ANSI31, ANSI37, GRID, DOTS) with scale and angle, clipped to the boundary polygon, rendered in the SVG preview and PDF plot and round-tripped through the DXF HATCH entity. Dimension kinds now cover aligned, linear, radius, diameter, angular and ordinate with DXF group 70 encoding, measurement geometry, SVG rendering and round-trip tests. Remaining: associative dimensions, chain/baseline and leader dimensions, hatch boundary detection and associative hatch, block editing/attributes/arrays, layer linetypes and lineweights, lock and layer states."),
    "AR-3": ("partial", "HI 2D CAD modify kernel (app/src/lib/cad-modify.ts): rotate, uniform scale, mirror across an axis, offset (line, circle and mitred polyline), rectangular arrays, line trim against a cutting line and a tangent line/line fillet construction. CadEditor exposes rotate, scale, mirror, offset, array and trim controls for the selected entity with snap-aware coordinate fields. Remaining: move/copy via grips, stretch, extend, break at point, join, chamfer, fillet/blend applied in the editor canvas, scale non-uniform and by reference, trim for arcs/polylines, group/ungroup and selection window/crossing."),
    "AR-4": ("partial", "HI paper space (app/src/lib/cad-layout.ts): layouts with A4/A3/A2/Letter paper and orientation, create/rename/delete, viewports with paper position and size, model centre, plot-scale denominator (1:50 style), scale lock, layer visibility overrides, fit-to-drawing; plotLayoutPdf writes a clipped PDF at paper size from the layout viewports (colour or greyscale, hidden layers excluded). CadEditor exposes layout tabs, paper/orientation selectors, viewport list and add/fit/remove controls, viewport visible-layer lists, a plot window set from the drawing extents, layout persistence to an HI-owned `.layouts.json` file beside the drawing, Plot layout PDF, Export layout SVG and Export SVG. The paper-space SVG renders each viewport as a nested SVG clipped to its frame at the plot scale with the plot window applied (renderLayoutSvg in app/src/lib/cad-layout-svg.ts); parseLayouts validates and sanitizes restored layouts. Remaining: layout persistence inside the DXF/project file itself, scale-dependent annotation scaling, lineweight display and a PDF page setup dialog."),
    "AR-5": ("partial", "HI-owned IFC STEP engine (app/src/lib/ifc.ts, app/src/lib/ifc-model.ts) with no reference IFC library: ISO 10303-21 header metadata and entity records, argument decoder for strings with '' escapes, references, enums, typed wrappers, nested lists and $/*; model graph builds the IfcProject to IfcSite/Building/BuildingStorey/Space tree from IfcRelAggregates, elements from IfcRelContainedInSpatialStructure, property sets and quantity sets (IfcRelDefinesByProperties with Pset_* and Qto_*), materials including material lists and layer sets, classification references, SI unit assignment labels and element counts by IFC class. IfcViewer in the Architecture Model review tab offers the spatial tree, class-count chips, text/class/property search, storey filter and an element panel (class, GlobalId, name, description, object type, predefined type, tag, storey, materials, classification, property and quantity sets). Remaining: IFC geometry rendering and selection highlight, relationship traversal view (openings, void fills), schema coverage for IFC4.3 additions and file export.", ),
    "AR-11": ("partial", "HI 3D mesh viewer (app/src/lib/model-io.ts, app/src/lib/model-view.ts, app/src/components/ModelViewer3D.tsx): imports OBJ (+MTL colours/groups), STL (ASCII and binary), PLY (ASCII) and GLB/glTF 2.0 mesh primitives into triangle meshes; orthographic orbit with drag, Shift-drag pan, wheel zoom, fit, yaw/pitch sliders, shaded, wireframe and overlay modes, background and bounding-box options, per-object visibility, axis section plane, and Save view SVG into the workspace. Architecture workspace Models tab hosts the viewer; scene stats show objects, vertices, triangles and bounds. Remaining: Rhino 3DM import, IFC import, perspective projection, texture/material colours from glTF, node transforms, clipping solids and measurements."),
    "AR-1": ("partial", "HI 2D drafting has an editable drawing model (layers; line/polyline/circle/text/dimension/hatch/insert entities; blocks), a DXF AC1021 read/write codec and a CAD surface. The geometry kernel adds coordinate entry (absolute/relative Cartesian and polar), ortho and 15-degree polar tracking, grid and object snaps (endpoint, midpoint, centre, intersection), 2-point and 3-point circle, 3-point arc, regular polygon, parallel offset, perpendicular and angle bisector, line intersection, and a command bar with snap toggles. On-canvas cursor drawing, constrained line tools (angle/horizontal/vertical/tangent/perpendicular), arc-segment polylines, splines, construction lines, ellipse tools, hatch boundary detection and custom patterns, fillet/trim/extend and full R12-2018 DXF coverage remain."),
    "AR-9": ("partial", "HI-owned 3DM container reader validates the real 32-byte OpenNURBS file header and version (verified against a v8 sample), reads product metadata, and provides model-graph object factories, affine transforms and versioned JSON snapshots with round-trip tests (app/tests/model-3dm.test.ts, 11 tests). Remaining: compressed archive body decoding (layers, objects, attributes, NURBS/B-rep/mesh geometry), a genuine openNURBS-compatible binary writer, the 3DM model-tree/object-inspector UI, and native Windows desktop verification."),
    "AR-10": ("partial", "HI Architecture has an ASCII DXF parser and SVG viewer for the common line/polyline/circle/arc/ellipse/text subset, with INSUNITS, layers, visibility, counts, extents and basic entity inspection. A separate 2D CAD surface creates a new drawing, adds lines/polylines/circles/text, moves or deletes selected entities, imports DXF into the editable subset, saves ASCII DXF AC1021 (R2007) with unit code 4 and plots the current drawing to a scaled A4-landscape vector PDF. The viewer/renderer draws simplified aligned DIMENSION entities from their extension origins and offset and fills HATCH boundary polygons; the CAD surface creates those types and saves them back to DXF. INSERT references retain block definitions and expand with base point, X/Y scale, rotation and translation for rendering, extents and editable import, recursively up to eight levels; the CAD writer preserves imported block definitions and INSERT references while edits move the insert as a whole; block editing, attributes and arrays are not implemented, and PDF plot flattens a copy of the drawing. LEADER and VIEWPORT are counted but not rendered; block-based and associative dimensions, pattern hatches, binary DXB, block editing and scaled paper-space layouts are not implemented."),
    # Research
    "RS-1": ("partial", "reference library imports BibTeX, RIS, CSL JSON, EndNote ENW/XML, MEDLINE/NBIB and MARCXML with manual metadata editing, detects duplicates by DOI or near-identical title/author/year, merges them and can add a reference by DOI (Crossref) or arXiv identifier through the shared HTTP connector. ISBN/PubMed resolution, Zotero RDF, BibLaTeX extended fields, retraction checks and metadata repair are missing."),
    "RS-2": ("partial", "HI library organisation stores collections, per-reference tags and saved searches in workspace library-meta.json. The library sidebar filters by collection and tag, the search box matches title, author, year, journal, key, DOI and abstract, and saved searches restore a query/tag/collection filter. Nested collections, colour tags, full-text attachment search, related items, starred and reading status, child notes and multi-criteria AND/OR saved searches are missing."),
    "RS-3": ("partial", "BibTeX, RIS and CSL JSON export work in the browser-verified library; RDF, MEDLINE and formatted bibliography exports are missing."),
    "RS-4": ("unavailable", "PDF.js dependency removed in S0; PDF reader is unavailable. HI PDF engine is planned for S14/S6."),
    "RS-5": ("partial", "Research PDF reader stores page notes and quote-anchored notes with offset/context selectors. PDF selection creates the anchor, reopen resolves it within three pages and flags orphans. The annotation panel imports and exports XFDF (ISO 19444-1) text notes with page numbers and deduplicated names. Highlight/underline/ink annotation types, replies, tags, per-annotation edit and Markdown export are missing from the Research surface."),
    "RS-6": ("partial", "Markdown writing surface with citation insertion and HTML export; full editor features are missing."),
    "RS-7": ("partial", "CSL 1.0.2 subset processor: CSL XML parsing (layouts, macros, names, dates, groups, choose/if, labels, citation-number), reference-to-CSL mapping, in-text citation rendering with suppress-author and locators, bibliography sorting and rendering, and `[@key]` document markers rendered into citations plus bibliography. Ten built-in styles (APA 7th, Vancouver/ICMJE, IEEE, Chicago author-date, MLA 9th, Harvard, AMA, ACS, Nature, Lancet) and custom .csl import in Research Writing. Full CSL 1.0.2 coverage (exotic macros, full disambiguation, locale terms, embedded style repository) is incomplete."),
    "RS-8": ("unavailable", "Quarto CLI render removed in S0; HI document renderer is planned for S15."),
    "RS-9": ("partial", "Research Literature review has evidence tables (text/yes-no/rating/notes/reference columns, references or manual rows, CSV export), a reading queue (priority/status/notes, status filter, priority/date sort, bulk mark read) and a citation graph (direct edges from BibTeX crossref, co-citation edges inside collections, deterministic layout, zoom/pan, node selection). Evidence-to-annotation links, evidence row search/sort and graph clustering are missing."),
    "RS-10": ("partial", "stats.ts helper implements summary statistics; no Data tool interface."),
    "RS-11": ("partial", "HI anchoring engine records quote, prefix/suffix context, page and character offsets; re-anchor searches the original page plus three pages either side, falls back to case/whitespace normalisation and marks orphans. XFDF exchange carries page number, note text and the anchor quote, and imports deduplicate annotation names. Edit-distance fuzzy matching is missing."),
    # Clinical (synthetic training only)
    "CL-1": ("unavailable", "Synthea jar invocation removed in S0; existing synthetic CSV files still load. HI synthetic generator is planned for S16."),
    "CL-3": ("partial", "Clinical chart loads encounters from existing synthetic CSV files; local encounter authoring missing."),
    "CL-4": ("partial", "Clinical chart displays synthetic diagnoses, medications, allergies and procedures from CSV; local editing missing."),
    "CL-5": ("partial", "Observations load from synthetic CSV; vital-sign entry and trend authoring missing."),
    "CL-7": ("partial", "Notes save to synthetic patient records; templates, signing and amendment are missing."),
    "CL-9": ("partial", "Clinical audit trail appends JSONL entries; hash chain and tamper verification are not implemented yet."),
    "CL-12": ("partial", "Synthetic-only notice gate and persistent labels exist; reset workflow and verified PHI enforcement are incomplete."),
    # Shared Infrastructure
    "SI-1": ("partial", "Rust profile vault implements Argon2id password auth, DEK wrapping, recovery key, AES-256-GCM file store, audit hash chain, and encrypted profile backup/restore with safety snapshot; audit tamper/genesis/deleted-file detection, backup format marker with entry-count and decompression limits, staged restore with rollback and session invalidation are regression-tested; profile UI, roles enforcement and SQLite repositories are not built yet."),
    "SI-2": ("partial", "Command palette searches text in the current or all workspaces; FTS5 index and classification filters are missing."),
    "SI-3": ("partial", "Rust zip backup/restore commands and Infrastructure UI exist; end-to-end zip restore not verified."),
    "SI-4": ("partial", "Editable local service registry with real HTTP probes; lifecycle, logs and health history missing."),
    "SI-5": ("partial", "Optional Nextcloud service entry and HTTP probe exist; provider integration is missing."),
    "SI-6": ("partial", "Optional Keycloak service entry and HTTP probe exist; OIDC federation is missing."),
    "SI-7": ("partial", "Optional Syncthing service entry and HTTP probe exist; sync manager integration is missing."),
    "SI-8": ("partial", "Optional Node-RED service entry and HTTP probe exist; automation connector is missing."),
    # Cross-cutting
    "IC-1": ("partial", "Toast stack exists in the renderer; Rust notification bus, persistent inbox and categories are missing."),
    "IC-3": ("partial", "File explorer transfer between workspaces exists; shell-wide drag-and-drop routing is missing."),
    # Global Tool Registry
    "GTR-02": ("partial", "Per-file version history and restore exist through WorkspaceStore; cross-environment browser is incomplete."),
    "GTR-05": ("partial", "Palette text search works across workspaces; FTS5 and classification-aware exclusions are missing."),
    "GTR-06": ("partial", "Cross-workspace file transfer exists in the file explorer; Clinical exclusion and drag routing are incomplete."),
    "GTR-07": ("partial", "Snapshot history and restore work per file through WorkspaceStore; desktop verification pending."),
    "GTR-14": ("partial", "Plain text and Markdown editor surfaces exist; full HI editor is planned."),
    "GTR-16": ("partial", "Topbar Engine readiness panel shows real engine state plus version and capability registry."),
    "GTR-17": ("partial", "Service probes exist in Shared Infrastructure; no global topbar service health panel yet."),
    "GTR-19": ("partial", "Statistics helper exists; no interface for CSV analysis."),
    "GTR-25": ("partial", "F1 opens the shortcut reference overlay; desktop visual verification pending."),
}


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8", errors="replace")


def normalize_id(prefix: str, number: str) -> str:
    if prefix == "GTR":
        return f"GTR-{int(number):02d}"
    return f"{prefix}-{int(number)}"


def parse_inventory(text: str) -> list[dict[str, str]]:
    entries: list[dict[str, str]] = []
    matches = list(SECTION_RE.finditer(text))
    for index, match in enumerate(matches):
        prefix, number, title = match.group(1), match.group(2), match.group(3).strip()
        start = match.end()
        next_heading = HEADING_RE.search(text, start)
        end = next_heading.start() if next_heading else len(text)
        chunk = text[start:end]
        cid = normalize_id(prefix, number)
        withdrawn = title.lower().startswith("withdrawn") or "[WITHDRAWN]" in chunk
        if withdrawn:
            status = "withdrawn"
            evidence = "Withdrawn identifier; defines no product interface and no roadmap work."
        elif cid in OVERRIDES:
            status, evidence = OVERRIDES[cid]
        else:
            status = "planned"
            evidence = "No implementation yet; scheduled by the sprint roadmap."
        entries.append(
            {
                "id": cid,
                "title": title,
                "environment": ENV_BY_PREFIX[prefix],
                "status": status,
                "evidence": evidence,
                "kind": "capability",
            }
        )
    for match in GTR_ROW_RE.finditer(text):
        cid = normalize_id("GTR", match.group(1).split("-")[1])
        title = re.sub(r"\s+", " ", match.group(2)).strip()
        if cid in OVERRIDES:
            status, evidence = OVERRIDES[cid]
        else:
            status = "planned"
            evidence = "No implementation yet; scheduled by the sprint roadmap."
        entries.append(
            {
                "id": cid,
                "title": title,
                "environment": ENV_BY_PREFIX["GTR"],
                "status": status,
                "evidence": evidence,
                "kind": "gtr",
            }
        )
    return entries


def validate(entries: list[dict[str, str]], inventory_text: str) -> list[str]:
    errors: list[str] = []
    seen: set[str] = set()
    for entry in entries:
        cid = entry["id"]
        if cid in seen:
            errors.append(f"duplicate capability id {cid}")
        seen.add(cid)
        if entry["status"] not in STATUSES:
            errors.append(f"{cid} has invalid status {entry['status']}")
        if not entry["evidence"].strip():
            errors.append(f"{cid} is missing evidence text")
    for cid in OVERRIDES:
        if cid not in seen:
            errors.append(f"status override references unknown id {cid}")
        entry = next((item for item in entries if item["id"] == cid), None)
        if entry and entry["status"] == "withdrawn":
            errors.append(f"status override must not change withdrawn id {cid}")
    sections = sum(1 for item in entries if item["kind"] == "capability")
    gtrs = sum(1 for item in entries if item["kind"] == "gtr")
    withdrawn = sum(1 for item in entries if item["status"] == "withdrawn")
    if sections != EXPECTED_COUNTS["capability_sections"]:
        errors.append(f"capability sections: found {sections}, expected {EXPECTED_COUNTS['capability_sections']}")
    if gtrs != EXPECTED_COUNTS["gtr_rows"]:
        errors.append(f"GTR rows: found {gtrs}, expected {EXPECTED_COUNTS['gtr_rows']}")
    if withdrawn != EXPECTED_COUNTS["withdrawn"]:
        errors.append(f"withdrawn tombstones: found {withdrawn}, expected {EXPECTED_COUNTS['withdrawn']}")
    # Every GTR row and section heading in the inventory must be represented.
    for match in SECTION_RE.finditer(inventory_text):
        cid = normalize_id(match.group(1), match.group(2))
        if cid not in seen:
            errors.append(f"inventory id {cid} missing from manifest")
    for match in GTR_ROW_RE.finditer(inventory_text):
        cid = normalize_id("GTR", match.group(1).split("-")[1])
        if cid not in seen:
            errors.append(f"inventory id {cid} missing from manifest")
    return errors


def read_versions() -> tuple[str, str]:
    package = json.loads(read(PACKAGE_JSON))
    product_version = str(package.get("version", "")).strip()
    cargo = read(CARGO_TOML)
    match = re.search(r'(?m)^version\s*=\s*"([^"]+)"', cargo)
    cargo_version = match.group(1) if match else ""
    return product_version, cargo_version


def build_manifest() -> tuple[str, list[str]]:
    inventory_text = read(INVENTORY)
    entries = parse_inventory(inventory_text)
    errors = validate(entries, inventory_text)
    product_version, cargo_version = read_versions()
    if not product_version:
        errors.append("app/package.json has no version")
    if product_version != cargo_version:
        errors.append(f"version mismatch: package.json {product_version} vs Cargo.toml {cargo_version}")
    counts = {status: 0 for status in STATUSES}
    counts["total"] = len(entries)
    for entry in entries:
        counts[entry["status"]] += 1
    manifest = {
        "schemaVersion": 1,
        "productVersion": product_version,
        "contractsVersion": "1.0.0",
        "source": ".kiro/specs/hi-unified-ecosystem/FEATURE_INVENTORY.md",
        "generatedBy": "scripts/generate_capability_manifest.py",
        "statuses": list(STATUSES),
        "counts": counts,
        "capabilities": entries,
    }
    return json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", errors


def main(argv: list[str]) -> int:
    check = "--check" in argv
    text, errors = build_manifest()
    if errors:
        print("CAPABILITY MANIFEST FAILED:")
        for error in errors:
            print(f" - {error}")
        return 1
    if check:
        if not OUTPUT.is_file():
            print(f"MISSING manifest: {OUTPUT.relative_to(ROOT)}")
            return 1
        current = read(OUTPUT)
        if current != text:
            print("STALE manifest: run scripts/generate_capability_manifest.py")
            return 1
        payload = json.loads(text)
        print(
            "Capability manifest is current: "
            f"{payload['counts']['total']} IDs "
            f"({payload['counts']['implemented']} implemented, "
            f"{payload['counts']['partial']} partial, "
            f"{payload['counts']['planned']} planned, "
            f"{payload['counts']['unavailable']} unavailable, "
            f"{payload['counts']['withdrawn']} withdrawn)"
        )
        return 0
    OUTPUT.write_text(text, encoding="utf-8", newline="\n")
    payload = json.loads(text)
    print(
        f"Wrote {OUTPUT.relative_to(ROOT)}: "
        f"{payload['counts']['total']} IDs "
        f"({payload['counts']['implemented']} implemented, "
        f"{payload['counts']['partial']} partial, "
        f"{payload['counts']['planned']} planned, "
        f"{payload['counts']['unavailable']} unavailable, "
        f"{payload['counts']['withdrawn']} withdrawn)"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
