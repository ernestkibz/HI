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

## Verification

- `app/tests/model-view.test.ts`: OBJ groups and material colour, STL ASCII and
  binary, PLY faces, GLB (from the HI solid modeller) and glTF data-URI
  buffers, projected bounds containment, depth sorting, wireframe, hidden
  object and section plane.
- Full suite and `tsc --noEmit` pass.

## Remaining

Rhino 3DM and IFC import, perspective projection, glTF node transforms and PBR
materials, textures, raster screenshot export, light controls.
