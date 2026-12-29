# S11 - IFC inspector (AR-5)

## Slice 1 - STEP parser and model graph

HI-owned, no reference IFC library:

- `app/src/lib/ifc.ts` parses ISO 10303-21 text: header records
  (FILE_DESCRIPTION, FILE_NAME, FILE_SCHEMA), `#id=TYPE(args)` entity records
  with multi-line support, string escaping (`''`), references, enums, typed
  wrappers, nested lists and `$`/`*` placeholders.
- `app/src/lib/ifc-model.ts` builds the inspection model: spatial tree from
  IfcRelAggregates, elements from IfcRelContainedInSpatialStructure, property
  sets and quantity sets from IfcRelDefinesByProperties, materials (single,
  list, layer set and layer set usage), classification references, SI unit
  labels for length/area/volume/angle, and element counts by IFC class.
- `searchIfcElements` filters by class, free text (class, name, GlobalId,
  storey) and property name/value text.
- `app/src/components/IfcViewer.tsx` (Architecture -> Model review) shows the
  spatial tree with storey filter, class-count chips, search boxes, the element
  list and an element panel with identity fields, materials, classification,
  property sets and quantities.

## Verification

- `app/tests/ifc.test.ts` (6 tests) uses `app/tests/fixtures/sample.ifc`, an
  IFC4 sample with project/site/building/storey/space, 4 walls, a door, a
  window, Pset_WallCommon, Qto_WallBaseQuantities, material list and layer set,
  classification reference and SI units.
- Full suite and `tsc --noEmit` pass.

## Remaining

IFC geometry rendering and tree-to-3D highlight, relationship traversal views
(openings, voids, fills), IFC4.3 schema specifics, authoring/export.
