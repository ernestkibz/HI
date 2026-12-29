import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { asList, asNumber, asString, entityOfType, parseStep, parseStepArgs, refId, type StepValue } from '../src/lib/ifc.ts';
import { formatStepValue, parseIfcModel, searchIfcElements } from '../src/lib/ifc-model.ts';

const sample = readFileSync(new URL('./fixtures/sample.ifc', import.meta.url), 'utf8');

test('STEP parser reads header metadata and entity records', () => {
  const doc = parseStep(sample);
  assert.deepEqual(doc.header.schema, ['IFC4']);
  assert.equal(doc.header.fileName, 'sample.ifc');
  assert.equal(doc.header.author, 'Test Author');
  assert.equal(doc.header.organization, 'HI Test Org');
  assert.equal(doc.header.originatingSystem, 'HI 1.0');
  assert.equal(doc.header.description[0], 'ViewDefinition [CoordinationView]');
  assert.equal(entityOfType(doc, 'IFCWALL').length, 4);
  assert.equal(doc.entities.get(40)?.type, 'IFCWALL');
  assert.equal(doc.entities.get(50)?.args.length, 6);
  // multi-argument enum/typed values inside nested lists survive
  const pset = doc.entities.get(66);
  assert.equal(asString(pset?.args[2]), 'Pset_WallCommon');
  assert.equal(asList(pset?.args[4]).length, 6);
});

test('STEP argument decoder handles strings, escapes, enums, typed values and refs', () => {
  const args = parseStepArgs("'A''B',#12,.STANDARD.,IFCLABEL('x'),(1.,2.,3.),$");
  assert.equal(args.length, 6);
  assert.equal(asString(args[0]), "A'B");
  assert.equal(refId(args[1]), 12);
  assert.equal(formatStepValue(args[2]), 'STANDARD');
  assert.equal(formatStepValue(args[3]), 'x');
  assert.deepEqual(asList(args[4]).map((item) => asNumber(item)), [1, 2, 3]);
  assert.deepEqual(args[5], { kind: 'null' });
  const nested: StepValue = parseStepArgs("((IFCLABEL('a'),IFCLABEL('b')))")[0];
  assert.deepEqual(asList(nested).map(formatStepValue), ["a, b"]);
});

test('IFC model builds spatial hierarchy, storeys and element counts', () => {
  const model = parseIfcModel(sample);
  assert.equal(model.schema, 'IFC4');
  assert.equal(model.projectName, 'Demo Project');
  assert.equal(model.projectLongName, 'Demo Long Name');
  assert.equal(model.tree.length, 1);
  const project = model.tree[0];
  assert.equal(project.class, 'IFCPROJECT');
  const site = project.children[0];
  const building = site.children[0];
  const storey = building.children[0];
  assert.equal(site.class, 'IFCSITE');
  assert.equal(building.class, 'IFCBUILDING');
  assert.equal(storey.class, 'IFCBUILDINGSTOREY');
  assert.equal(storey.name, 'Ground Floor');
  assert.equal(storey.elevation, 0);
  assert.equal(storey.children[0].class, 'IFCSPACE');
  assert.equal(model.storeys.length, 1);
  assert.deepEqual(model.counts, { IFCWALL: 4, IFCDOOR: 1, IFCWINDOW: 1 });
  assert.equal(model.elements.length, 6);
  assert.equal(model.units.length, 'millimetre');
  assert.equal(model.units.area, 'square metre');
  assert.equal(model.units.volume, 'cubic metre');
});

test('IFC element records expose identity, property sets and quantities', () => {
  const model = parseIfcModel(sample);
  const wall = model.elements.find((element) => element.globalId === 'w1');
  assert.ok(wall);
  assert.equal(wall.class, 'IFCWALL');
  assert.equal(wall.name, 'Wall A');
  assert.equal(wall.description, 'North wall');
  assert.equal(wall.objectType, 'WallType-A');
  assert.equal(wall.tag, 'TAG-A');
  assert.equal(wall.predefinedType, 'STANDARD');
  assert.equal(wall.storeyName, 'Ground Floor');
  assert.equal(wall.storeyId, 4);

  const pset = wall.propertySets.find((set) => set.name === 'Pset_WallCommon');
  assert.ok(pset);
  assert.equal(pset.kind, 'pset');
  const values = Object.fromEntries(pset.properties.map((property) => [property.name, property.value]));
  assert.equal(values.IsExternal, 'T');
  assert.equal(values.FireRating, '2HR');
  assert.equal(values.ThermalTransmittance, '0.24');
  assert.equal(values.Reference, 'W-100');
  assert.equal(values.Opaque, 'F');
  assert.equal(values.Status, 'Existing');

  const qto = wall.propertySets.find((set) => set.kind === 'qto');
  assert.ok(qto);
  assert.equal(qto.name, 'Qto_WallBaseQuantities');
  const quantities = Object.fromEntries(qto.properties.map((property) => [property.name, property.value]));
  assert.equal(quantities.Length, '5000');
  assert.equal(quantities.NetSideArea, '15');
  assert.equal(quantities.NetVolume, '1.5');
  assert.equal(quantities.Parts, '2');

  const others = model.elements.filter((element) => element.globalId === 'w2');
  assert.equal(others[0].propertySets.length, 1, 'only the wall with the quantity relation gets the qto set');
});

test('IFC materials and classifications are resolved through associations', () => {
  const model = parseIfcModel(sample);
  const wallA = model.elements.find((element) => element.globalId === 'w1');
  const wallC = model.elements.find((element) => element.globalId === 'w3');
  assert.deepEqual(wallA?.materials, ['Concrete']);
  assert.deepEqual(wallC?.materials, ['Insulation (100 mm)', 'Concrete (200 mm)']);
  assert.deepEqual(wallA?.classifications, ['Uniclass 2015 - EF_25_10 - Walls']);
  assert.deepEqual(model.elements.find((element) => element.globalId === 'w4')?.materials, []);
});

test('IFC search filters by class, text and property value', () => {
  const model = parseIfcModel(sample);
  assert.equal(searchIfcElements(model.elements, { text: 'wall' }).length, 4);
  assert.equal(searchIfcElements(model.elements, { className: 'IFCDOOR' }).length, 1);
  assert.equal(searchIfcElements(model.elements, { className: 'IFCWINDOW' })[0].name, 'Window W1');
  assert.equal(searchIfcElements(model.elements, { property: 'FireRating' }).length, 4);
  assert.equal(searchIfcElements(model.elements, { text: 'd1' }).length, 1);
  assert.equal(searchIfcElements(model.elements, { text: 'nothing-matches' }).length, 0);
});
