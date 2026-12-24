# Architecture Drawing — Functional Inventory

Applications: LibreCAD (`LibreCAD/LibreCAD`), FreeCAD (`FreeCAD/FreeCAD`),
IfcOpenShell / Bonsai (`IfcOpenShell/IfcOpenShell`), Dynamo
(`DynamoDS/Dynamo`), rhino3dm (`mcneel/rhino3dm`).

HI's Architecture Drawing workspace coordinates BIM (IFC), 2D CAD (DXF),
3DM exchange and computational design. IfcOpenShell and rhino3dm are
Python engines used directly for inspection and creation; LibreCAD and
FreeCAD are sidecars; Dynamo is a P2 sidecar.

---

## 1. LibreCAD

**Role**: 2D CAD drafting for technical drawings (DXF-native).
**Rebuild priority**: P0 DXF/DWG viewing and layer/entity inspection; P1
2D drawing tools; P2 full snapping, printing and DWG.

### Capabilities

- **Drawing tools**: line (2 points, angle, horizontal, vertical, parallel,
  perpendicular, tangent, bisector), circle (center/radius, 2/3 points,
  concentric, tangential, by axis), arc (3 points, center/angles, start/
  end/radius, concentric, ellipse arc), curve (spline, polyline, ellipse,
  parabola), text (single-line, multi-line, aligned, insert, along entity,
  numbering), points, hatch, insert block, image, dimensions (linear,
  aligned, radial, diametric, angular, ordinate, leader, tolerance),
  construction lines, mtext.
- **Modify tools**: move/copy, rotate, scale, mirror, offset, trim, extend,
  split, fillet, chamfer, bevel, array (rectangular, polar), explode,
  stretch, properties edit, entity handles, block edit.
- **Selection and snaps**: click, box, crossing, previous, contour, select
  by entity type, select by layer, select all, invert; snaps: free, grid,
  endpoint, middle, distance, center, intersection, nearest, tangent,
  perpendicular, polar, reference, snapping modes per session.
- **Layers and blocks**: layers (visibility, lock, print, colour, line
  width, line type, construction), blocks, attributes, pen and colour
  palettes, line types, line width scales, text styles, dimension styles,
  unit selection, paper space and layout, viewports, printing to PDF/printer,
  plot styles.
- **Files**: native `.dxf` (DXF 2007/R14/R12 variants), `.dxf` import/export,
  DWG import (via libdxfrw, partial), font/layer/entity support, image
  references, hatch patterns, clipboard copy/paste as DXF fragments.
- **Interface**: command line (auto-completion, history, command aliases),
  dock widgets (layer, block, library, properties, command, snap options),
  custom menus/toolbars, grid, ortho mode, polar mode, relative/absolute
  coordinates (`@dx,dy`, `#x,y`, `@dx<angle`), macro files, translation.

### Shortcuts (common defaults)

- `Ctrl+Z`/`Ctrl+Y` undo/redo, `Ctrl+S` save, `Ctrl+O` open, `Ctrl+N` new,
  `Ctrl+P` print, `Ctrl+C`/`V` copy/paste, `Escape` cancel/select, `Del`
  delete, `Ctrl+A` select all, `S` snap free? (varies with config),
  function-key and tool aliases are configured in the command alias list.

### Edge cases and limits

- LibreCAD is 2D only and does not edit 3D solids; it can print and plot
  at scale.
- In HI, LibreCAD receives the selected `.dxf`; the rebuilt HI reviewer
  reads layers, entities, counts and produces a takeoff; drawing is P1.

### HI rebuild target

P0: DXF inspection and layer visibility, unit detection, entity counts,
zoom/pan viewer, BOQ/takeoff, create simple DXF (lines, circles, layers),
sidecar handoff. P1: 2D drafting tools, snapping, trim/extend, blocks and
dimensions, SVG/PDF/PNG export. P2: printing and full DWG.

---

## 2. FreeCAD

**Role**: parametric 3D CAD and engineering with a Python API, workbenches
and FEM/mesh/sketch tools.
**Rebuild priority**: P0 import/inspect model metadata; P1 parametric part
and sketch basics via the rebuilt engine or sidecar; P2 full history tree,
FEM and assembly.

### Capabilities

- **Parametric modelling**: Part workbench (primitives box, cylinder, sphere,
  cone, torus, tube, prism, wedge; booleans fuse/cut/common; extrude,
  revolve, loft, sweep, mirror, chamfer, fillet, offset, thickness, section),
  PartDesign (bodies, sketches, pads, pockets, revolutions, lofts, sweeps,
  add/subtractive features, dress-up, patterns, multi-transform, holes,
  involute gears), Sketcher (geometric and dimensional constraints,
  construction geometry, solver, external geometry, symmetry, DOF display),
  Draft (wires, faces, arrays, offsets, 2D drafting, DXF export), Spreadsheet
  (parameter-driven models with aliases), expressions engine, Part
  containers.
- **Assembly and structure**: App::Part, links, groups, assembly 4 add-on,
  mates/joints, bill of materials (via Spreadsheet/assembly), Std Import/
  Export, tree view with feature history, recompute graph, dependency view.
- **Mesh and FEM**: mesh import (STL/OBJ/PLY), mesh repair/decimation,
  mesh to shape, FEM workbench (analysis containers, solver settings,
  material, boundary conditions, mesh element types, result pipelines,
  post-processing clip and colour modes, CalculiX solver).
- **Other workbenches**: TechDraw (2D projections, dimensions, sections,
  templates, SVG/PDF export), Path/CAM (toolpaths, job simulation, G-code
  post-processors), BIM (IfcOpenShell-based IFC import/export, architectural
  objects: walls, slabs, columns, windows, doors, roofs, spaces; native IFC
  in recent versions), Measure, Inspection, Points, Reverse Engineering,
  Robot, OpenSCAD, Image, Web, Start, Material.
- **Scripting and UI**: Python console, macro recording, macro manager,
  custom workbenches, expression bindings, property editor, preferences
  packs, command line and headless (`FreeCADCmd`), Python import of
  `FreeCAD`/`Part`/`Sketcher` modules, file format support.
- **Formats**: `.FCStd` (ZIP with `Document.xml`, shape BRep, thumbnails),
  `.FCStd1` backup, STEP/IGES, BREP, STL/OBJ/PLY/DAE/VRML, DXF/DWG (via
  converter), IFC, SVG, PDF, G-code, `.fcmat` materials, `.csv` spreadsheets.

### Shortcuts (common defaults)

- `S` then letters for many tools (e.g. `S C` new sketch? workbench
  dependent), `Ctrl+Z`/`Ctrl+Y` undo/redo, `Ctrl+S` save, `Ctrl+O` open,
  `Ctrl+N` new document, `Ctrl+Shift+S` save as, `0` fit whole, `1`–`6`
  standard views (front, top, right, rear, bottom, left), `V` view menu
  shortcuts, `M` move? (draft), `F` fit? — keymap depends on workbench and
  custom settings. HI does not copy these; it provides its own shortcuts.

### Edge cases and limits

- FreeCAD is a large Qt + C++ + Python application; no embedded mode. HI
  detects installed FreeCAD (`FreeCADCmd`/`freecad`) and hands over files.
- Topological naming problem: edits to earlier features can rename faces
  and break later references in older versions; recompute errors surface in
  the report view.
- HI can create basic parametric shapes with its own engine (see HI
  rebuild target) but does not claim FreeCAD parity for advanced workbenches.

### HI rebuild target

P0: model inspection (already), takeoff, sidecar handoff, creation of basic
solids in DXF/IFC/3DM. P1: HI parametric part builder (parameter table,
sketch primitives, extrude, boolean, fillet/chamfer) backed by an original
constraint/geometry layer, with STEP/STL export if a Rust/CAD backend is
available. P2: TechDraw-like sheets and FEM are out of scope for the first
pass.

---

## 3. IfcOpenShell / Bonsai

**Role**: open BIM toolkit: IFC toolkit and geometry engine (C++ core and
Python `ifcopenshell` package) plus Bonsai (Blender-based IFC authoring UI).
**Rebuild priority**: P0 IFC inspection/creation; P1 IFC editing (properties,
quantities, simple element edits and IFC export); P2 full authoring and
geometry engine, clash and 4D.

### Capabilities

- **Reading models**: `ifcopenshell.open`, schema detection (IFC2X3,
  IFC4, IFC4X3, IFC4X3_ADD2), projects, sites, buildings, storeys, spaces,
  zones, products, property sets (`pset`), quantities (`qto`), relationships
  (containment, aggregation, material, classification, type), units
  (`si_unit`, `conversion_based_unit`), materials and layers, element
  counts, spatial hierarchy, file header metadata, inverse relationships.
- **Authoring and editing**: create entities (`file.create_entity`),
  edit attributes and properties, add to spatial containers, assign
  materials and types, create walls/slabs/columns/beams/doors/windows/
  spaces/roofs/stairs/railings/coverings, profiles and placements,
  openings and fills, extrusions and swept solids, representations, styles,
  property set templates, quantity sets, classification references, IFC
  export/save (`.ifc` STEP text and `.ifczip`), IDS validation (Information
  Delivery Specification), BCF issues, IFC to ifcjson / ifcXML / ifcOWL
  conversions, "patch" tools for migrations/renaming, drawing generation
  (2D SVG/PDF/DXF plans, sections, elevations, dimensions, annotations,
  hatching, schedules).
- **Geometry and analysis**: `ifcopenshell.geom` iterator (vertices, faces,
  normals, materials, UVs), shape creation, bounding boxes, bounding box
  trees, space containment, clash detection (intersection, collision,
  clearance, penetration), shape repair, conversion to OBJ/glTF/DXF/SVG,
  point clouds integration (IfcOpenShell pointcloud), 5D quantities and cost
  schedules, 4D sequencing (IfcOpenShell work schedule and tasks), COBie
  export.
- **Bonsai**: Blender UI for IFC browsing/editing (properties panel,
  spatial tree, geometry, types, materials, classification manager,
  model/asset libraries, drawings, schedules, BCF, clash, IDS, QA, CSV
  viewing/editing, drawing and annotation tools, MEP and structural tools,
  drawing sheets, BIM tools and drawing).
- **IfcPatch, IfcCSV, IfcTester (IDS), IfcClash, BcfPlugin, Ifc5D, Ifc2CA**:
  companion utilities and Python modules (`ifcopenshell.api`, `ifcopenshell.
  util`, `ifcopenshell.geom`).

### Formats

- IFC (`.ifc` SPF/STEP, `.ifczip`), ifcXML, ifcJSON, IFC-json schema,
  `.ids`, `.bcf`/`.bcfzip`, `.obj`, `.glb`/`.gltf`, `.dae`, `.dwg`/`.dxf`
  (2D drawing via converters), `.svg`, `.pdf`, `.png`, `.csv`, `.xlsx`
  schedules, `.json` (Blender, paths), point cloud formats (LAS, LAZ, PCD,
  E57 via IfcOpenShell pointcloud), `.ifc` schema files (EXPRESS).
- Configuration: Python environment, `ifcopenshell` wheel per Python
  version, add-on install into Blender.

### Edge cases and limits

- IFC files vary widely in quality; missing property sets, invalid
  geometry, unit errors and schema mismatches are common. IfcOpenShell is
  tolerant but geometry conversion can fail per element (use per-element
  exception handling).
- In HI, the Python engine uses ifcopenshell (0.9.0.post1 on this machine)
  for inspection/creation; heavy editing stays in Bonsai until HI's own IFC
  editor matures.

### HI rebuild target

P0 (built): inspect (schema, units, storeys, spaces, element counts,
products, entity counts, layers/names), create basic IFC building
(storey/site/building, walls/doors/windows/spaces with placements and
quantities), takeoff/BOQ from model, file transfer and export.
P1: spatial tree view, property and quantity editor (write back `.ifc` with
snapshot), search/filter by IFC class and property, simple geometry
editor (move/resize/delete elements with undo), IDS-lite checks and IFC
export of edited models, 2D plan view from geometry. P2: clash detection,
4D/5D, BCF, full geometry engine and drawing sheets.

---

## 4. Dynamo

**Role**: visual programming and computational design environment for
Revit, Civil 3D, Alias, FormIt and standalone (open-source version), using
node graphs that run on .NET.
**Rebuild priority**: P2 (visual programming); P1 concept of a node-graph
pipeline for HI automation if generic automation is built.

### Capabilities

- **Visual programming**: node graph canvas with nodes, wires, data
  preview, list structures and lacing (shortest, longest, cross product) and
  levels, number/string/boolean/color inputs, code blocks, Python script
  nodes, custom nodes, package manager (`.dyn` packages, `.pkg.json`),
  workspace references (`.dyn` built on a Revit/Civil model), geometry
  nodes (points, vectors, planes, curves, surfaces, solids, meshes, direct
  shape), library browser, graph auto-complete, search, node grouping,
  alignment, annotations.
- **Runtime**: graph evaluation engine, preview in 3D canvas (geometry
  tessellation, background grid), watch nodes, error/warning bubbles,
  debug, run in manual/automatic mode, freeze nodes, Lacing and levels,
  dictionary, imperative blocks, design script (`.ds`) language, top-level
  code.
- **Automation and extension**: Dynamo Player, headless execution via
  DynamoCLI, `.dyn` JSON files, ZeroTouch and NodeModel nodes, package
  publishing, custom packages, Revit/Civil integration, generative design
  (host app).
- **Formats**: `.dyn`, `.ds`, `.pkg.json`, `.dll`, packages directory,
  `.sat`/`.json` exchange with host apps, `.3dm`/`.dxf` via host nodes?
  (depends on geometry library).

### Shortcuts and configuration

- `Ctrl+Z`/`Ctrl+Y` undo/redo, `Shift+Click` add to selection, `Ctrl+A`
  select all, zoom to fit, node search by double-click or `Space`, run
  graph buttons; settings for execution mode, geometry scaling, decimal
  precision, library paths.

### Edge cases and limits

- Dynamo is Windows/.NET-heavy and usually needs a host (Revit/Civil/Alias).
  It is not practical to embed in HI. No packaged standalone build is
  available on this machine.
- HI keeps Dynamo as a P2 sidecar entry; HI's own node-graph automation (if
  built) will use HI's own node types and data model (e.g. batch-process
  workspace files, run scripts, generate reports), not Dynamo's nodes.

### HI rebuild target

P2: simple HI "flows" (trigger → steps → output) integrated with Office
report generation, Research analysis, model takeoff and file conversion.
Dynamo sidecar handoff only when a user-installed Dynamo CLI is available.

---

## 5. rhino3dm

**Role**: OpenNURBS-based library and Python/.NET/JS bindings to read and
write 3DM files (geometry interchange with Rhino).
**Rebuild priority**: P0 3DM inspection; P1 3DM creation and basic editing;
P2 full NURBS/Brep construction and constraints.

### Capabilities

- **File and object model**: `File3dm` documents, settings (model units,
  page units, tolerances, absolute tolerance, angle tolerance, relative
  tolerance), layers (name, colour, visible, locked, material index, parent
  layer id, render material, line type), views and viewports, named views,
  object attributes (name, layer, colour, linetype, material, groups,
  user strings, modes), materials, groups, instances, strings (document
  user text), embedded files, history records? (read-only parts).
- **Geometry types**: Point, PointCloud, Vector3d, Plane, Transform, BoundingBox,
  Line, LineCurve, Polyline, PolylineCurve, PolyCurve, NurbsCurve,
  Circle, Arc, ArcCurve, Ellipse, BezierCurve, Curve (abstract), Surface,
  NurbsSurface, Brep, Extrusion, SubD, Mesh (vertices, faces, normals, UVs),
  Light, Hatches, TextDot, AnnotationBase, InstanceReference, RevSurface,
  SumSurface, SurfaceGeometry, Interval, Sphere, Torus, Cone, Cylinder.
- **Operations**: read/write 3DM (v2–v8, encrypted? not supported),
  geometry transforms (`Transform`, `apply_transform`, rotate, translate,
  scale, mirror), bounding boxes, curve/point/surface closest-point and
  intersection basics, meshing settings (read), object table add/delete,
  layer add/delete/modify, modify attributes, write with version selection
  (v2–v8), archive version, `File3dm.Read`, `File3dm.Write`, `PointCloud`
  point list, `Mesh` topology helpers, `Brep` face/surface/edge access,
  `Extrusion` creation from curves, `NurbsCurve.Create` (interpolated,
  control points, periodic), `NurbsSurface.Create`, `File3dmObjectTable.
  AddCurve/AddSurface/AddBrep/AddMesh/AddTextDot/AddInstanceDefinition`.
- **Bindings**: Python (`rhino3dm` from `mcneel/rhino3dm`, wheels), .NET
  (`Rhino3dm` NuGet), JavaScript/WASM (`rhino3dm` npm), C++ library
  (`opennurbs`), openNURBS toolkit.
- **Formats**: `.3dm` (v2–v8, openNURBS).

### Edge cases and limits

- rhino3dm is for file read/write and geometry, not Rhino command features
  (booleans, fillets, preview rendering). Constraints, history and NURBS
  editing are Rhino-side.
- In HI, the Python engine uses rhino3dm (9.2.0 on this machine) to
  inspect and create 3DM files; geometry editing in HI is P1.

### HI rebuild target

P0 (built): inspect 3DM (units, layers, object types, named objects),
create 3DM with layers, curves and meshes, takeoff rows, export and
cross-workspace transfer. P1: viewer (SVG/canvas preview of curves/meshes),
layer editor, object list with filtering and deletion, move/rotate/scale,
add points/curves/meshes from parameters, save as new version with history.
P2: NURBS curve/surface editor and Brep meshing view.

---

## Architecture Drawing parity checklist for HI

| Area | Required for parity | Current state reference |
| --- | --- | --- |
| IFC/3DM/DXF inspection | P0 | see COMPLETION_MATRIX |
| Model creation (basic) and takeoff | P0 | helpers/commands exist; UI tracked in COMPLETION_MATRIX |
| 2D DXF viewer/editor with layers | P0/P1 | planned |
| 3D model viewer (orbit/zoom) | P1 | planned (Sculta GLB renderer reuse possible) |
| IFC property/quantity editing | P1 | planned |
| Parametric part/sketch builder | P1 | planned |
| Sidecars (LibreCAD, FreeCAD, Dynamo) | P0 detection; P2 | sidecar handoff built |
| Clash detection, 4D/5D, BCF/IDS | P2 | not yet |
| FEM, CAM, TechDraw | P2 | not planned for first pass |
