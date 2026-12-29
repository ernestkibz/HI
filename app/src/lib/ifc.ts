/**
 * HI-owned ISO 10303-21 (STEP) parser for IFC files: header metadata, entity
 * records, argument decoding (strings, references, enums, typed wrappers,
 * nested lists) and type indexes.
 */

export interface StepReference { kind: 'ref'; id: number }
export interface StepEnum { kind: 'enum'; value: string }
export interface StepTyped { kind: 'typed'; type: string; value: StepValue }
export interface StepNull { kind: 'null' }
export type StepValue = string | number | StepReference | StepEnum | StepTyped | StepNull | StepValue[];

export interface StepEntity {
  id: number;
  type: string;
  args: StepValue[];
}

export interface StepHeader {
  description: string[];
  fileName: string;
  timeStamp: string;
  author: string;
  organization: string;
  preprocessor: string;
  originatingSystem: string;
  authorization: string;
  schema: string[];
}

export interface StepDocument {
  header: StepHeader;
  entities: Map<number, StepEntity>;
  byType: Map<string, StepEntity[]>;
}

export const STEP_NULL: StepNull = { kind: 'null' };

export function isRef(value: StepValue | undefined): value is StepReference {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && (value as StepReference).kind === 'ref';
}

export function isEnum(value: StepValue | undefined): value is StepEnum {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && (value as StepEnum).kind === 'enum';
}

export function isTyped(value: StepValue | undefined): value is StepTyped {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && (value as StepTyped).kind === 'typed';
}

export function asList(value: StepValue | undefined): StepValue[] {
  return Array.isArray(value) ? value : [];
}

export function asString(value: StepValue | undefined): string {
  if (typeof value === 'string') return value;
  if (isTyped(value)) return asString(value.value);
  if (isEnum(value)) return value.value;
  return '';
}

export function asNumber(value: StepValue | undefined): number | null {
  if (typeof value === 'number') return value;
  if (isTyped(value)) return asNumber(value.value);
  return null;
}

export function refId(value: StepValue | undefined): number | null {
  return isRef(value) ? value.id : null;
}

/** Decodes the argument list text between the outer parentheses of an entity. */
export function parseStepArgs(text: string): StepValue[] {
  let index = 0;
  const skipSpace = () => {
    while (index < text.length && /\s/.test(text[index])) index += 1;
  };
  const parseString = (): string => {
    let output = '';
    index += 1;
    while (index < text.length) {
      const char = text[index];
      if (char === "'") {
        if (text[index + 1] === "'") {
          output += "'";
          index += 2;
          continue;
        }
        index += 1;
        break;
      }
      output += char;
      index += 1;
    }
    return output;
  };
  const parseValue = (): StepValue => {
    skipSpace();
    const char = text[index];
    if (char === '(') {
      index += 1;
      const list: StepValue[] = [];
      skipSpace();
      if (text[index] === ')') {
        index += 1;
        return list;
      }
      while (index < text.length) {
        list.push(parseValue());
        skipSpace();
        if (text[index] === ',') {
          index += 1;
          continue;
        }
        if (text[index] === ')') index += 1;
        break;
      }
      return list;
    }
    if (char === "'") return parseString();
    if (char === '$') {
      index += 1;
      return STEP_NULL;
    }
    if (char === '*') {
      index += 1;
      return STEP_NULL;
    }
    if (char === '#') {
      let digits = '';
      index += 1;
      while (index < text.length && /[0-9]/.test(text[index])) {
        digits += text[index];
        index += 1;
      }
      return { kind: 'ref', id: Number(digits) };
    }
    if (char === '.') {
      let name = '';
      index += 1;
      while (index < text.length && text[index] !== '.') {
        name += text[index];
        index += 1;
      }
      index += 1;
      return { kind: 'enum', value: name.trim().toUpperCase() };
    }
    let token = '';
    while (index < text.length && !/[(),\s]/.test(text[index])) {
      token += text[index];
      index += 1;
    }
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(token)) {
      skipSpace();
      if (text[index] === '(') {
        index += 1;
        const inner: StepValue[] = [];
        skipSpace();
        if (text[index] === ')') {
          index += 1;
        } else {
          while (index < text.length) {
            inner.push(parseValue());
            skipSpace();
            if (text[index] === ',') {
              index += 1;
              continue;
            }
            if (text[index] === ')') index += 1;
            break;
          }
        }
        return { kind: 'typed', type: token.toUpperCase(), value: inner.length === 1 ? inner[0] : inner };
      }
      return token;
    }
    const numeric = Number(token);
    return token !== '' && Number.isFinite(numeric) ? numeric : token;
  };
  const values: StepValue[] = [];
  skipSpace();
  while (index < text.length) {
    values.push(parseValue());
    skipSpace();
    if (text[index] === ',') {
      index += 1;
      continue;
    }
    break;
  }
  return values;
}

/** Splits the raw file into data records (handles multi-line records). */
function splitRecords(text: string): string[] {
  const records: string[] = [];
  let current = '';
  let inString = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === "'") {
      current += char;
      if (inString && text[index + 1] === "'") {
        current += text[index + 1];
        index += 1;
      } else {
        inString = !inString;
      }
      continue;
    }
    if (char === ';' && !inString) {
      records.push(current.trim());
      current = '';
      continue;
    }
    current += char;
  }
  if (current.trim()) records.push(current.trim());
  return records;
}

/** Parses a complete STEP file into header metadata and an entity index. */
export function parseStep(text: string): StepDocument {
  const header: StepHeader = {
    description: [], fileName: '', timeStamp: '', author: '', organization: '',
    preprocessor: '', originatingSystem: '', authorization: '', schema: [],
  };
  const entities = new Map<number, StepEntity>();
  const byType = new Map<string, StepEntity[]>();
  for (const record of splitRecords(text)) {
    if (!record || record.startsWith('ISO-10303-21') || record.startsWith('END-ISO') || record.startsWith('DATA')) continue;
    if (record.startsWith('HEADER')) continue;
    if (record.startsWith('ENDSEC') || record.startsWith('END-ISO')) continue;
    const entityMatch = /^#(\d+)\s*=\s*([A-Za-z0-9_]+)\s*\((.*)\)$/s.exec(record);
    if (!entityMatch) {
      const headerMatch = /^([A-Z_]+)\s*\((.*)\)$/s.exec(record);
      if (headerMatch) {
        const args = parseStepArgs(headerMatch[2]);
        const name = headerMatch[1];
        if (name === 'FILE_DESCRIPTION') header.description = asList(args[0]).map(asString);
        else if (name === 'FILE_NAME') {
          header.fileName = asString(args[0]);
          header.timeStamp = asString(args[1]);
          header.author = asList(args[2]).map(asString).join(', ');
          header.organization = asList(args[3]).map(asString).join(', ');
          header.preprocessor = asString(args[4]);
          header.originatingSystem = asString(args[5]);
          header.authorization = asString(args[6]);
        } else if (name === 'FILE_SCHEMA') header.schema = asList(args[0]).map(asString);
      }
      continue;
    }
    const id = Number(entityMatch[1]);
    const type = entityMatch[2].toUpperCase();
    const entity: StepEntity = { id, type, args: parseStepArgs(entityMatch[3]) };
    entities.set(id, entity);
    const list = byType.get(type);
    if (list) list.push(entity);
    else byType.set(type, [entity]);
  }
  return { header, entities, byType };
}

export function entityOfType(doc: StepDocument, type: string): StepEntity[] {
  return doc.byType.get(type.toUpperCase()) ?? [];
}

export function resolveEntity(doc: StepDocument, value: StepValue | undefined): StepEntity | null {
  const id = refId(value);
  return id === null ? null : doc.entities.get(id) ?? null;
}

export function firstEntity(doc: StepDocument, type: string): StepEntity | null {
  return entityOfType(doc, type)[0] ?? null;
}

