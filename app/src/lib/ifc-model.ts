/**
 * HI-owned IFC model layer: project/spatial hierarchy, element records,
 * property and quantity sets, materials, classifications, units and search.
 * Built on the ISO 10303-21 parser in ifc.ts (no reference IFC library).
 */
import {
  asList, asNumber, asString, entityOfType, parseStep, refId, resolveEntity,
  type StepDocument, type StepEntity, type StepValue,
} from './ifc.ts';

export interface IfcProperty { name: string; value: string }
export interface IfcPropertySet { name: string; kind: 'pset' | 'qto'; properties: IfcProperty[] }

export interface IfcElement {
  stepId: number;
  class: string;
  globalId: string;
  name: string;
  description: string;
  objectType: string;
  predefinedType: string;
  tag: string;
  storeyId: number | null;
  storeyName: string;
  propertySets: IfcPropertySet[];
  materials: string[];
  classifications: string[];
}

export interface IfcSpatialNode {
  stepId: number;
  class: string;
  name: string;
  globalId: string;
  elevation: number | null;
  children: IfcSpatialNode[];
  elementIds: number[];
}
export interface IfcUnitLabels {
  length: string;
  area: string;
  volume: string;
  angle: string;
}

export interface IfcModel {
  schema: string;
  header: {
    fileName: string;
    timeStamp: string;
    author: string;
    organization: string;
    preprocessor: string;
    originatingSystem: string;
    authorization: string;
    description: string;
  };
  projectName: string;
  projectLongName: string;
  units: IfcUnitLabels;
  tree: IfcSpatialNode[];
  storeys: IfcSpatialNode[];
  elements: IfcElement[];
  counts: Record<string, number>;
  entityCount: number;
}

const SI_PREFIX: Record<string, string> = {
  EXA: 'exa', PETA: 'peta', TERA: 'tera', GIGA: 'giga', MEGA: 'mega', KILO: 'kilo',
  HECTO: 'hecto', DECA: 'deca', DECI: 'deci', CENTI: 'centi', MILLI: 'milli',
  MICRO: 'micro', NANO: 'nano', PICO: 'pico', FEMTO: 'femto', ATTO: 'atto',
};

const UNIT_NAMES: Record<string, string> = {
  METRE: 'metre', SQUARE_METRE: 'square metre', CUBIC_METRE: 'cubic metre', RADIAN: 'radian',
  GRAM: 'gram', SECOND: 'second', AMPERE: 'ampere', KELVIN: 'kelvin', MOLE: 'mole', CANDELA: 'candela',
};

const UNIT_WORDS: Record<string, string> = {
  METRE: 'metre', SQUARE_METRE: 'square metre', CUBIC_METRE: 'cubic metre', RADIAN: 'radian',
  GRAM: 'gram', SECOND: 'second',
};

function unitLabel(entity: StepEntity): string {
  if (entity.type === 'IFCSIUNIT') {
    const prefixKey = asString(entity.args[2]).toUpperCase();
    const name = asString(entity.args[3]).toUpperCase();
    const word = UNIT_NAMES[name] ?? name.toLowerCase().replace(/_/g, ' ');
    return `${SI_PREFIX[prefixKey] ?? (prefixKey ? `${prefixKey.toLowerCase()} ` : '')}${word}`.trim();
  }
  if (entity.type === 'IFCCONVERSIONBASEDUNIT') {
    const name = asString(entity.args[2]).toUpperCase();
    return UNIT_WORDS[name] ?? name.toLowerCase().replace(/_/g, ' ');
  }
  return entity.type.toLowerCase().replace(/^ifc/, '');
}

function readUnits(doc: StepDocument, project: StepEntity | null): IfcUnitLabels {
  const units: IfcUnitLabels = { length: 'metre', area: 'square metre', volume: 'cubic metre', angle: 'radian' };
  const assignment = project ? resolveEntity(doc, project.args[8]) : null;
  if (!assignment) return units;
  for (const unitRef of asList(assignment.args[0])) {
    const unit = resolveEntity(doc, unitRef);
    if (!unit) continue;
    const unitType = asString(unit.args[1]).toUpperCase();
    if (unitType === 'LENGTHUNIT') units.length = unitLabel(unit);
    else if (unitType === 'AREAUNIT') units.area = unitLabel(unit);
    else if (unitType === 'VOLUMEUNIT') units.volume = unitLabel(unit);
    else if (unitType === 'PLANEANGLEUNIT') units.angle = unitLabel(unit);
  }
  return units;
}

/** Formats a STEP argument value for display in the property panel. */
export function formatStepValue(value: StepValue | undefined): string {
  if (value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') {
    if (Number.isInteger(value)) return String(value);
    return String(Math.round(value * 10000) / 10000);
  }
  if (Array.isArray(value)) return value.map(formatStepValue).filter(Boolean).join(', ');
  switch (value.kind) {
    case 'enum': return value.value;
    case 'typed': return formatStepValue(value.value);
    case 'ref': return `#${value.id}`;
    default: return '';
  }
}

function readProperty(entity: StepEntity | null): IfcProperty | null {
  if (!entity) return null;
  const name = asString(entity.args[0]);
  if (!name) return null;
  if (entity.type === 'IFCPROPERTYSINGLEVALUE') return { name, value: formatStepValue(entity.args[2]) };
  if (entity.type === 'IFCPROPERTYENUMERATEDVALUE') return { name, value: formatStepValue(entity.args[2]) };
  if (entity.type === 'IFCPROPERTYLISTVALUE') return { name, value: formatStepValue(entity.args[2]) };
  if (entity.type === 'IFCPROPERTYBOUNDEDVALUE') {
    return { name, value: `${formatStepValue(entity.args[3])} .. ${formatStepValue(entity.args[2])}` };
  }
  if (entity.type === 'IFCPROPERTYTABLEVALUE') return { name, value: formatStepValue(entity.args[2]) };
  return { name, value: entity.type.toLowerCase().replace(/^ifc/, '') };
}

const QUANTITY_VALUE_INDEX: Record<string, number> = {
  IFCQUANTITYLENGTH: 3, IFCQUANTITYAREA: 3, IFCQUANTITYVOLUME: 3, IFCQUANTITYCOUNT: 3, IFCQUANTITYWEIGHT: 3,
  IFCQUANTITYNUMBER: 3, IFCQUANTITYTIME: 3,
};

function readQuantity(entity: StepEntity | null): IfcProperty | null {
  if (!entity) return null;
  const name = asString(entity.args[0]);
  const index = QUANTITY_VALUE_INDEX[entity.type];
  if (!name || index === undefined) return null;
  const raw = asNumber(entity.args[index]);
  return { name, value: raw === null ? formatStepValue(entity.args[index]) : String(Math.round(raw * 10000) / 10000) };
}

function materialName(entity: StepEntity | null): string {
  if (!entity) return '';
  if (entity.type === 'IFCMATERIAL') return asString(entity.args[0]) || 'Material';
  return entity.type.toLowerCase().replace(/^ifc/, '');
}

function readRelatingMaterial(doc: StepDocument, material: StepEntity | null): string[] {
  if (!material) return [];
  if (material.type === 'IFCMATERIAL') return [materialName(material)];
  if (material.type === 'IFCMATERIALLIST') {
    return asList(material.args[0]).map((item) => materialName(resolveEntity(doc, item))).filter(Boolean);
  }
  if (material.type === 'IFCMATERIALLAYERSET' || material.type === 'IFCMATERIALLAYERSETUSAGE') {
    const layerSet = material.type === 'IFCMATERIALLAYERSETUSAGE'
      ? resolveEntity(doc, material.args[0])
      : material;
    if (!layerSet) return [];
    return asList(layerSet.args[0]).map((layerRef) => {
      const layer = resolveEntity(doc, layerRef);
      if (!layer) return '';
      const name = materialName(resolveEntity(doc, layer.args[0]));
      const thickness = asNumber(layer.args[1]);
      return name && thickness !== null ? `${name} (${Math.round(thickness * 1000) / 1000} mm)` : name;
    }).filter(Boolean);
  }
  return [materialName(material)];
}

function readClassification(doc: StepDocument, reference: StepEntity | null): string {
  if (!reference) return '';
  if (reference.type === 'IFCCLASSIFICATIONREFERENCE') {
    const source = resolveEntity(doc, reference.args[3]);
    const code = asString(reference.args[1]);
    const name = asString(reference.args[2]);
    const sourceName = source ? asString(source.args[3]) : '';
    return [sourceName, code, name].filter(Boolean).join(' - ');
  }
  if (reference.type === 'IFCCLASSIFICATION') return asString(reference.args[3]);
  return '';
}

function collectSets(doc: StepDocument, definition: StepEntity | null): IfcPropertySet | null {
  if (!definition) return null;
  const name = asString(definition.args[2]) || 'Set';
  if (definition.type === 'IFCPROPERTYSET') {
    const properties = asList(definition.args[4])
      .map((item) => readProperty(resolveEntity(doc, item)))
      .filter((property): property is IfcProperty => property !== null);
    return { name, kind: 'pset', properties };
  }
  if (definition.type === 'IFCELEMENTQUANTITY') {
    const properties = asList(definition.args[5])
      .map((item) => readQuantity(resolveEntity(doc, item)))
      .filter((quantity): quantity is IfcProperty => quantity !== null);
    return { name, kind: 'qto', properties };
  }
  if (definition.type === 'IFCPROPERTYSETDEFINITION' || definition.type === 'IFCPROPERTYSETTEMPLATE') {
    return { name, kind: 'pset', properties: [] };
  }
  return null;
}

const SPATIAL_TYPES = new Set([
  'IFCPROJECT', 'IFCSITE', 'IFCBUILDING', 'IFCBUILDINGSTOREY', 'IFCSPACE', 'IFCFACILITY', 'IFCFACILITYPART',
]);

interface ElementDraft extends IfcElement {}

/** Builds the full IFC inspection model from STEP text. */
export function parseIfcModel(text: string): IfcModel {
  const doc = parseStep(text);
  const project = entityOfType(doc, 'IFCPROJECT')[0] ?? null;

  // Spatial nodes keyed by STEP id.
  const nodes = new Map<number, IfcSpatialNode>();
  for (const entity of doc.entities.values()) {
    if (!SPATIAL_TYPES.has(entity.type)) continue;
    nodes.set(entity.id, {
      stepId: entity.id,
      class: entity.type,
      name: asString(entity.args[2]) || entity.type.replace(/^IFC/, ''),
      globalId: asString(entity.args[0]),
      elevation: entity.type === 'IFCBUILDINGSTOREY' ? asNumber(entity.args[9]) : null,
      children: [],
      elementIds: [],
    });
  }

  const spatialChildren = new Map<number, number[]>();
  for (const relation of entityOfType(doc, 'IFCRELAGGREGATES')) {
    const parentId = refId(relation.args[4]);
    if (parentId === null) continue;
    const children = asList(relation.args[5]).map(refId).filter((id): id is number => id !== null);
    spatialChildren.set(parentId, [...(spatialChildren.get(parentId) ?? []), ...children]);
  }

  const elements: IfcElement[] = [];
  const elementByStepId = new Map<number, IfcElement>();
  const seen = new Set<number>();

  const buildElement = (entity: StepEntity, storey: IfcSpatialNode | null): IfcElement => {
    const element: IfcElement = {
      stepId: entity.id,
      class: entity.type,
      globalId: asString(entity.args[0]),
      name: asString(entity.args[2]),
      description: asString(entity.args[3]),
      objectType: asString(entity.args[4]),
      predefinedType: asString(entity.args[8]),
      tag: asString(entity.args[7]),
      storeyId: storey?.stepId ?? null,
      storeyName: storey?.name ?? '',
      propertySets: [],
      materials: [],
      classifications: [],
    };
    return element;
  };

  const registerElement = (id: number, storey: IfcSpatialNode | null) => {
    const entity = doc.entities.get(id);
    if (!entity || SPATIAL_TYPES.has(entity.type)) return;
    const existing = elementByStepId.get(id);
    if (existing) {
      if (storey && existing.storeyId === null) {
        existing.storeyId = storey.stepId;
        existing.storeyName = storey.name;
      }
      return;
    }
    if (seen.has(id)) return;
    seen.add(id);
    const element = buildElement(entity, storey);
    elementByStepId.set(id, element);
    elements.push(element);
  };

  for (const relation of entityOfType(doc, 'IFCRELCONTAINEDINSPATIALSTRUCTURE')) {
    const structure = resolveEntity(doc, relation.args[5]);
    const storey = structure ? nodes.get(structure.id) ?? null : null;
    for (const elementRef of asList(relation.args[4])) {
      const id = refId(elementRef);
      if (id !== null) {
        registerElement(id, storey);
        if (storey) storey.elementIds.push(id);
      }
    }
  }

  // Property sets and quantities.
  for (const relation of entityOfType(doc, 'IFCRELDEFINESBYPROPERTIES')) {
    const definition = resolveEntity(doc, relation.args[5]);
    const set = collectSets(doc, definition);
    if (!set) continue;
    for (const targetRef of asList(relation.args[4])) {
      const id = refId(targetRef);
      if (id === null) continue;
      const element = elementByStepId.get(id);
      if (element) element.propertySets.push(set);
    }
  }

  // Materials.
  for (const relation of entityOfType(doc, 'IFCRELASSOCIATESMATERIAL')) {
    const material = resolveEntity(doc, relation.args[5]);
    const names = readRelatingMaterial(doc, material);
    if (!names.length) continue;
    for (const targetRef of asList(relation.args[4])) {
      const id = refId(targetRef);
      if (id === null) continue;
      const element = elementByStepId.get(id);
      if (element) element.materials.push(...names);
    }
  }

  // Classifications.
  for (const relation of entityOfType(doc, 'IFCRELASSOCIATESCLASSIFICATION')) {
    const label = readClassification(doc, resolveEntity(doc, relation.args[5]));
    if (!label) continue;
    for (const targetRef of asList(relation.args[4])) {
      const id = refId(targetRef);
      if (id === null) continue;
      const element = elementByStepId.get(id);
      if (element) element.classifications.push(label);
    }
  }

  // Tree assembly from the project downwards.
  const attach = (parentId: number, visited: Set<number>): IfcSpatialNode | null => {
    const node = nodes.get(parentId);
    if (!node || visited.has(parentId)) return null;
    visited.add(parentId);
    for (const childId of spatialChildren.get(parentId) ?? []) {
      const child = attach(childId, visited);
      if (child) node.children.push(child);
    }
    return node;
  };

  const roots: IfcSpatialNode[] = [];
  const visited = new Set<number>();
  if (project) {
    const root = attach(project.id, visited);
    if (root) roots.push(root);
  }
  for (const node of nodes.values()) {
    if (visited.has(node.stepId)) continue;
    const isChild = [...spatialChildren.values()].some((list) => list.includes(node.stepId));
    if (isChild) continue;
    const attached = attach(node.stepId, visited);
    if (attached) roots.push(attached);
  }

  const storeys: IfcSpatialNode[] = [];
  const collectStoreys = (node: IfcSpatialNode) => {
    if (node.class === 'IFCBUILDINGSTOREY') storeys.push(node);
    for (const child of node.children) collectStoreys(child);
  };
  for (const root of roots) collectStoreys(root);

  const counts: Record<string, number> = {};
  for (const element of elements) counts[element.class] = (counts[element.class] ?? 0) + 1;

  const description = doc.header.description.join(' ');

  return {
    schema: doc.header.schema[0] ?? '',
    header: {
      fileName: doc.header.fileName,
      timeStamp: doc.header.timeStamp,
      author: doc.header.author,
      organization: doc.header.organization,
      preprocessor: doc.header.preprocessor,
      originatingSystem: doc.header.originatingSystem,
      authorization: doc.header.authorization,
      description,
    },
    projectName: project ? asString(project.args[2]) : '',
    projectLongName: project ? asString(project.args[5]) : '',
    units: readUnits(doc, project),
    tree: roots,
    storeys,
    elements,
    counts,
    entityCount: doc.entities.size,
  };
}

export interface IfcQuery {
  text?: string;
  className?: string;
  property?: string;
}

/** Searches elements by class, name, global ID, or property name/value text. */
export function searchIfcElements(elements: IfcElement[], query: IfcQuery): IfcElement[] {
  const needle = (query.text ?? '').trim().toLowerCase();
  const propertyNeedle = (query.property ?? '').trim().toLowerCase();
  return elements.filter((element) => {
    if (query.className && element.class !== query.className) return false;
    if (needle) {
      const haystack = `${element.class} ${element.name} ${element.globalId} ${element.storeyName}`.toLowerCase();
      if (!haystack.includes(needle)) return false;
    }
    if (propertyNeedle) {
      const found = element.propertySets.some((set) =>
        set.properties.some((property) => `${property.name} ${property.value}`.toLowerCase().includes(propertyNeedle)));
      if (!found) return false;
    }
    return true;
  });
}

