# S11 - Architecture Drawing 3D model viewer (AR-11)

## Slice 1 - Import, projection and viewer

HI-owned mesh pipeline, no third-party 3D library:

- `app/src/lib/model-io.ts` parses OBJ (with MTL colours and `o`/`g` groups),
  STL (ASCII and binary), PLY (ASCII) and GLB/glTF 2.0 mesh primitives into
  `ModelScene` objects with indexed triangle meshes. `parseModelFile` chooses
  the parser from the file extension.
- `app/src/lib/model-view.ts` provides `sceneBounds`, `projectPoint`
  (orthographic, yaw about Z then pitch about X), `buildFaces` (depth-sorted
  painter's algorithm with directional shading, hidden-object skipping and an
  axis section plane) and `renderSceneSvg` (shaded, wireframe and overlay
  modes, optional dashed bounding box, background colour).
- `app/src/components/ModelViewer3D.tsx` hosts the viewer in the Architecture
  workspace Models tab: workspace mesh picker, drag orbit, Shift-drag pan,
  wheel zoom, Fit, yaw/pitch/zoom sliders, render mode, background, bounding
  box, per-object visibility, section axis + offset slider, scene statistics
  and Save view SVG to the workspace `exports/` folder.

## Slice 2 - Rhino 3DM mesh import (AR-9)

- `app/src/lib/zlib-inflate.ts`: HI-owned, dependency-free zlib/DEFLATE decoder
  (stored, fixed and dynamic Huffman blocks, Adler-32 trailer check, CRC-32
  helper) used for the compressed buffers inside 3DM files.
- `app/src/lib/model-3dm.ts` now decodes the real OpenNURBS container: the
  32-byte signature and 8-byte archive version, the comment block that begins
  the chunk stream, top-level table chunks (8-byte chunk values for archives
  version 50 and later), settings units, the layer table (ON_Layer: name,
  colour, visibility, lock, id, parent) and the object table's ON_Mesh class
  data (vertex array, quad/triangle faces, compressed buffer format).
- Validated against the real Rhino 8 fixture (`app/tests/fixtures/sample-v8.3dm`):
  one `Default` layer and one 420-vertex / 276-triangle mesh, with first-vertex
  values checked. Truncated archives report explicit limitations rather than
  throwing or fabricating geometry.
- `app/src/components/ModelViewer3D.tsx` now accepts `.3dm` files: it shows the
  archive version, producer, units and layer count, a layer tree with
  visibility toggles (layer colour chip, hidden/locked markers), a flat object
  list with a per-object inspector (name, type, layer, vertices, triangles,
  bounds), and layer-based visibility filtering of the rendered scene.
- Object attributes: the ON_3dmObjectAttributes record (version 2.x) is parsed
  for object id, layer index, name, colour source/colour, visibility, mode,
  material and linetype index and group list; items with an unknown layout stop
  the parse and keep the values already read, which are reported as remaining
  limits. The inspector therefore shows the object's real layer and colour.

### 3DM limitations (tracked)

Non-mesh geometry classes (NURBS, B-rep, surface, SubD, hatch, annotation,
point cloud), object attribute records, the binary writer, and the 3DM
model-tree/object-inspector UI above the viewer.

## Verification

- `app/tests/model-view.test.ts`: OBJ groups and material colour, STL ASCII and
  binary, PLY faces, GLB (from the HI solid modeller) and glTF data-URI
  buffers, projected bounds containment, depth sorting, wireframe, hidden
  object and section plane.
- Full suite and `tsc --noEmit` pass.

## Remaining

Rhino 3DM and IFC import, perspective projection, glTF node transforms and PBR
materials, textures, raster screenshot export, light controls.
