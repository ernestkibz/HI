# 04 — HI Architecture Drawing Specification

**Product:** HI Architecture Drawing  
**Functional References (study only — do not copy, embed, or wrap):** LibreCAD (`LibreCAD/LibreCAD`), FreeCAD (`FreeCAD/FreeCAD`), IfcOpenShell / Bonsai (`IfcOpenShell/IfcOpenShell`), Dynamo (`DynamoDS/Dynamo`), rhino3dm (`mcneel/rhino3dm`).

---

## 1. Purpose & Product Standard

HI Architecture Drawing is a complete 2D CAD, 3D parametric CAD, BIM/IFC authoring, computational design, and architectural documentation environment — **not** a passive file inspector or sidecar launcher. It gives architects, civil/structural/MEP engineers, and draftsmen precision drawing tools, real parametric constraints, native BIM model authoring, automated schedules/BOQ, clash detection, and printable technical sheet sets.

---

## 2. Core Modules & Feature Requirements

### 2.1 Precision 2D CAD Drafting Engine (Original Kernel)
- **Double-Precision Geometry (`f64` Rust):** Accurate coordinates supporting real-world site/survey scales without jitter (origin-offset rendering).
- **Drawing Entities:** Points, lines, rays, construction lines, polylines (width/bulge arcs), arcs, circles, ellipses, splines (B-spline/NURBS), rectangles, polygons, hatches (solid/pattern/gradient with island detection), text & multiline text (MTEXT), blocks/symbols with attributes & nested inserts, wipes/masks, raster underlays.
- **Object Snaps & Input:** Endpoint, midpoint, center, quadrant, intersection, apparent intersection, perpendicular, tangent, nearest, node, grid, extension; ortho & polar tracking; exact command bar supporting absolute (`x,y`), relative (`@dx,dy`), polar (`@dist<angle`), aliases (`L`, `C`, `PL`, `TR`, `EX`, `O`, `F`, `MI`, `RO`, `CO`, `M`, `SC`, `D`).
- **Modification Tools:** Move, copy, rotate, scale, mirror, stretch, offset, trim, extend, break/split, join, fillet, chamfer, bevel, rectangular/polar/path array, explode, match properties, align.
- **Annotation & Dimensioning:** Linear, aligned, angular, arc-length, radial, diametric, ordinate, continuous/baseline, leader/multileader, GD&T tolerances, associative dimensions that update when geometry changes, annotation scales (1:10, 1:20, 1:50, 1:100, 1:200, 1:500, imperial/metric).
- **Layers & Linework:** Full layer manager (name, color, linetype, lineweight, transparency, visible, freeze, lock, print/plot, layer states/filters), plot style tables (CTB/STB-style mapping), Paper Space / Layouts with scaled viewports, title blocks, north arrows, scale bars, sheet index.

### 2.2 Parametric 2D Sketcher & 3D Solid/Surface CAD
- **Geometric Constraint Solver (Original Rust Solver):** Coincident, horizontal, vertical, parallel, perpendicular, tangent, concentric, equal, symmetric, midpoint, fix; dimensional constraints (distance, horizontal/vertical distance, angle, radius, diameter) linked to named parameters & formulas; live degrees-of-freedom (DOF) indicator, over/under-constrained highlighting, drag-to-solve preview.
- **Parametric Feature Tree:** Ordered history tree with dependency graph & selective recompute: Extrude/Pad, Cut/Pocket, Revolve, Loft, Sweep, Fillet, Chamfer, Shell/Thickness, Draft, Rib, Hole/Thread, Linear/Polar/Mirror Pattern, Boolean Union/Subtract/Intersect, Datum Planes/Axes/Points.
- **Assemblies & Mates:** Multi-part assemblies with hierarchical transforms, rigid/revolute/slider/planar/cylindrical joints, bill of materials (BOM) extraction, exploded views, interference check.
- **Parametric Spreadsheet Bridge:** Link CAD dimensions directly to **HI Office Sheets** cells/named parameters for variant generation.
- **NURBS & Freeform Surfaces:** Bezier/B-spline/NURBS curves and surfaces (loft, sweep2, network, trim, join, offset, curvature comb/zebra analysis) built cleanly in HI's geometry kernel (reading open specs such as openNURBS/IGES/STEP where applicable).
- **Mesh Utilities:** Import/export/repair/decimate/convert meshes (shared with HI Design 3D engine).

### 2.3 BIM & IFC Authoring Engine (Original STEP/IFC Parser & Model Store)
- **Clean-Room EXPRESS / STEP Physical File (SPF) Engine (Rust):** Read, validate, and write **IFC2X3**, **IFC4**, and **IFC4X3** schemas natively (spatial hierarchy: Project → Site → Building → BuildingStorey → Space → Zone; property sets `Pset_*`; quantity sets `Qto_*`; classifications; materials; type/occurrence relationships; SI & conversion units) — replacing the Python `ifcopenshell` bridge.
- **Building Element Authoring:** Native smart tools for Walls (multi-layer assemblies, auto-cleanup L/T joins), Curtain Walls, Slabs/Floors, Columns, Beams/Framing, Roofs (gable/hip/flat/extruded), Stairs & Railings, Doors & Windows (hosted openings, swing markers, schedules), Furniture/Equipment, Rooms/Spaces (area/volume calc, finish tags), Grids & Levels.
- **Model Quality & Standards Validation:**
  - Rule-based **IDS-style Information Delivery Specification** checker (verify required attributes, property sets, classifications, naming).
  - **Clash Detection Engine:** BVH-accelerated hard clash, soft clearance, and duplicate-element checks grouped by discipline (Architectural vs. Structural vs. MEP) with severity, status, snapshot camera, and issue assignment.
  - **BCF-compatible Issue Management:** Create, track, comment, assign, filter, and import/export `.bcf`/`.bcfzip` coordination issues linked to 3D camera viewpoints and element GUIDs.
- **Quantity Takeoff & 5D Costing:** Automatic extraction of lengths, areas, volumes, counts, net/gross deductions (openings), formwork areas, material breakdowns, and live BOQ export to **HI Office Sheets / Tables** with unit-rate templates.
- **4D Sequencing & Construction Prep:** Link BIM elements to task schedules (Gantt/phases from HI Office) and animate construction progress timeline.
- **Structural / MEP / Site Foundations:** Grid/level-aware structural framing & foundation tags, duct/pipe/conduit routing & slope metadata, site topography/contour TIN surface, solar/sun-path & shadow study (latitude/longitude-aware, e.g., Uganda equatorial sun angles), basic daylight/energy area summary.

### 2.4 Technical Drawings & Documentation Sheets
- **Live 2D Views from 3D/BIM:** Floor plans, reflected ceiling plans, sections (live cut planes), elevations, callout details, axonometric/isometric views, and orthographic projections — auto-updated when the 3D/BIM model changes.
- **Drawing Sheets & Publishing:** Sheet layout composer with title blocks, revision clouds & revision tables, view references/keynotes, room/door/window schedules, batch multi-sheet PDF export (vector lineweights preserved), DXF/SVG/PNG export.

### 2.5 Visual Computational Design (Original Node Graph Engine)
- **HI FlowGraph Canvas:** Visual node-based parametric scripting (points, curves, grids, math, lists, lacing — shortest/longest/cross-product — conditionals, BIM element queries/generators, color/data visualization).
- **Execution & Debugging:** Live 3D viewport preview of node outputs, watch nodes, node freeze/bypass, performance timing per node, manual & automatic graph evaluation, pure-expression/sandboxed scripting node (safe), reusable custom node packages (`.hiflow`).
- Shares core node-graph UI primitives with **HI Shared Infrastructure** workflow automation.

### 2.6 Point Clouds, Site & GIS Basics
- Import `.las`/`.laz`/`.e57`/`.xyz` point clouds with octree LOD streaming, section-box clipping, measurement snapping, and trace-over drafting.
- Coordinate Reference System (CRS) georeferencing metadata (WGS84/UTM, incl. Uganda Arc 1960 / UTM 36N) and basic terrain contour generation from survey CSV/points.

---

## 3. Native & Exchange Formats

- **Native:** `.hicad` (2D/3D parametric), `.hibim` (SQLite/binary BIM model + delta history + sheet layouts), `.hiflow` (computational node graph).
- **Open Exchange (original clean-room readers/writers):** `.dxf` (R12–R2018+ ASCII/binary), `.ifc`/`.ifczip` (IFC2X3/IFC4/IFC4X3), `.ids`, `.bcf`/`.bcfzip`, `.step`/`.stp` (AP214/AP242 roadmap), `.iges`, `.3dm` (openNURBS spec), `.glb`/`.gltf`, `.obj`, `.stl`, `.svg`, `.pdf`, `.csv`/`.xlsx` schedules, `.las`/`.e57` point clouds. (DWG clearly noted as proprietary external format unless a legally licensed decoder library is added.)

---

## 4. Cross-Workspace Integration

- Live **BOQ & Door/Window/Room Schedules** → **HI Office Sheets / Tables** (auto-recalc totals, cost reports, tender PDFs).
- **HI Design** vector graphics, material textures, and PBR shaders shared with the 3D BIM viewport and presentation renders.
- **HI Code** hosts custom scripts, constraint solver benchmarks, and plugin development for HI FlowGraph nodes.
- **HI Shared Infrastructure** manages large-file versioning, BIM snapshots, clash issue notifications, and backups.

---

## 5. Non-Negotiable Quality Criteria

- Remove Python `engines/inspect_model.py` / `engines/model_tools.py` (`ifcopenshell`/`rhino3dm` bridges) and fix/replace the buggy `create_dxf` closing wall logic in our new original Rust CAD/BIM engine.
- Remove LibreCAD/FreeCAD sidecar launching.
- Real interactive 2D drafting + 3D viewport + parametric constraints + native BIM authoring — never read-only summary cards.
- Zero AI features.
