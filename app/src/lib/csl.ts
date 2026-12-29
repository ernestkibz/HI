/**
 * HI-owned CSL 1.0.2 subset processor.
 *
 * Parses CSL XML styles (macros, citation/bibliography layouts, names, dates,
 * groups, choose/if, labels, numbers), converts HI references to CSL items and
 * renders in-text citations and bibliographies. Exotic CSL features are
 * intentionally outside this subset; unsupported elements render nothing.
 */
import type { Reference } from './bibtex.ts';
import { firstChild, localName, parseXml, textOf, type XmlContent, type XmlElement } from './xml-lite.ts';

export interface CslName {
  family?: string;
  given?: string;
  literal?: string;
}

export interface CslDate {
  year?: number;
  month?: number;
  day?: number;
}

export interface CslItem {
  id: string;
  type: string;
  title: string;
  author: CslName[];
  editor: CslName[];
  containerTitle: string;
  publisher: string;
  volume: string;
  issue: string;
  page: string;
  doi: string;
  url: string;
  issued?: CslDate;
  /** Direct citation targets (BibTeX crossref) used for citation-aware features. */
  crossref?: string;
}

export interface CslSortKey {
  variable: string;
  descending: boolean;
}

export interface CslStyle {
  id: string;
  title: string;
  category: 'author-date' | 'numeric' | 'note';
  citationLayout: XmlElement;
  citationAttrs: Record<string, string>;
  bibliographyLayout?: XmlElement;
  bibliographyAttrs: Record<string, string>;
  sort: CslSortKey[];
  macros: Record<string, XmlElement>;
}

/* ------------------------------------------------------------------ */
/* Reference → CSL item                                                */
/* ------------------------------------------------------------------ */

const AUTHOR_SPLIT = /\s+and\s+/i;

function parseName(raw: string): CslName {
  const value = raw.trim();
  if (!value) return { literal: '' };
  if (value.includes(',')) {
    const [family, ...given] = value.split(',');
    return { family: family.trim(), given: given.join(',').trim() };
  }
  const parts = value.split(/\s+/);
  if (parts.length === 1) return { family: parts[0] };
  return { given: parts.slice(0, -1).join(' '), family: parts[parts.length - 1] };
}

function parseNameList(raw: string): CslName[] {
  return raw
    .split(AUTHOR_SPLIT)
    .map((part) => parseName(part))
    .filter((name) => (name.family || name.literal || name.given || '').trim() !== '');
}

export function referenceToCslItem(ref: Reference): CslItem {
  const year = Number.parseInt(ref.year, 10);
  return {
    id: ref.key,
    type: ref.journal ? 'article-journal' : 'document',
    title: ref.title,
    author: parseNameList(ref.authors),
    editor: [],
    containerTitle: ref.journal,
    publisher: '',
    volume: ref.volume,
    issue: '',
    page: ref.pages,
    doi: ref.doi,
    url: ref.url,
    issued: Number.isFinite(year) ? { year } : undefined,
    ...(ref.crossref ? { crossref: ref.crossref } : {}),
  };
}

/* ------------------------------------------------------------------ */
/* Style parsing                                                       */
/* ------------------------------------------------------------------ */

function containsVariable(node: XmlContent, variable: string): boolean {
  if (node.type === 'text') return false;
  if (node.attrs.variable === variable) return true;
  return node.children.some((child) => containsVariable(child, variable));
}

function layoutOf(parent: XmlElement | undefined): XmlElement | undefined {
  if (!parent) return undefined;
  return parent.children.find(
    (child): child is XmlElement => child.type === 'element' && localName(child.name) === 'layout',
  );
}

function sortKeysOf(parent: XmlElement | undefined): CslSortKey[] {
  if (!parent) return [];
  const sort = parent.children.find(
    (child): child is XmlElement => child.type === 'element' && localName(child.name) === 'sort',
  );
  if (!sort) return [];
  return sort.children
    .filter((child): child is XmlElement => child.type === 'element' && localName(child.name) === 'key')
    .map((key) => ({ variable: key.attrs.variable ?? 'title', descending: key.attrs.sort === 'descending' }));
}

export function parseCslStyle(xml: string, fallbackId = 'custom'): CslStyle {
  const root = parseXml(xml);
  if (localName(root.name) !== 'style') throw new Error('CSL style root element must be <style>');
  const macros: Record<string, XmlElement> = {};
  for (const child of root.children) {
    if (child.type === 'element' && localName(child.name) === 'macro' && child.attrs.name) {
      macros[child.attrs.name] = child;
    }
  }
  const citationEl = firstChild(root, 'citation') ?? firstChild(root, 'in-text');
  const bibliographyEl = firstChild(root, 'bibliography');
  const citationLayout = layoutOf(citationEl);
  if (!citationLayout) throw new Error('CSL style is missing a citation layout');
  const info = firstChild(root, 'info');
  const titleEl = info ? firstChild(info, 'title') : undefined;
  const title = titleEl ? textOf(titleEl) : '';
  const numeric = containsVariable(citationLayout, 'citation-number');
  const category: CslStyle['category'] = numeric ? 'numeric' : 'author-date';
  return {
    id: root.attrs['hi-id'] ?? fallbackId,
    title: title || fallbackId,
    category,
    citationLayout,
    citationAttrs: citationEl?.attrs ?? {},
    bibliographyLayout: layoutOf(bibliographyEl),
    bibliographyAttrs: bibliographyEl?.attrs ?? {},
    sort: sortKeysOf(bibliographyEl),
    macros,
  };
}

/* ------------------------------------------------------------------ */
/* Rendering                                                           */
/* ------------------------------------------------------------------ */

export interface CitationOptions {
  suppressAuthor?: boolean;
  locator?: string;
  /** For numeric styles: key -> citation number (1-based). */
  numbers?: Map<string, number>;
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

interface RenderContext {
  style: CslStyle;
  item: CslItem;
  number: number;
  options: CitationOptions;
}

function applyCase(value: string, mode: string | undefined): string {
  if (mode === 'uppercase') return value.toUpperCase();
  if (mode === 'lowercase') return value.toLowerCase();
  if (mode === 'capitalize-first') return value.charAt(0).toUpperCase() + value.slice(1);
  return value;
}

function formatName(name: CslName, form: string, sortOrder: string | undefined): string {
  if (name.literal) return name.literal;
  const family = name.family ?? '';
  const given = name.given ?? '';
  if (form === 'short') return family || given;
  if (sortOrder) return given ? family + ', ' + given : family;
  return [given, family].filter(Boolean).join(' ');
}

function labelText(variable: string, value: string): string {
  const plural = /[-,;]/.test(value);
  switch (variable) {
    case 'page':
      return plural ? 'pp.' : 'p.';
    case 'volume':
      return 'vol.';
    case 'issue':
      return 'no.';
    case 'chapter':
      return 'chap.';
    case 'edition':
      return 'ed.';
    case 'locator':
      return plural ? 'pp.' : 'p.';
    default:
      return '';
  }
}

function variableValue(ctx: RenderContext, variable: string): string {
  const { item } = ctx;
  switch (variable) {
    case 'citation-number':
      return String(ctx.number);
    case 'title':
      return item.title;
    case 'container-title':
      return item.containerTitle;
    case 'publisher':
      return item.publisher;
    case 'volume':
      return item.volume;
    case 'issue':
      return item.issue;
    case 'page':
      return item.page;
    case 'DOI':
      return item.doi;
    case 'URL':
      return item.url;
    case 'type':
      return item.type;
    case 'author':
      return item.author.map((name) => formatName(name, 'long', undefined)).join(', ');
    case 'editor':
      return item.editor.map((name) => formatName(name, 'long', undefined)).join(', ');
    case 'issued':
      return item.issued?.year ? String(item.issued.year) : '';
    case 'locator':
      return ctx.options.locator ?? '';
    default:
      return '';
  }
}

function hasVariable(ctx: RenderContext, variable: string): boolean {
  return variableValue(ctx, variable).trim() !== '';
}

function conditionMatches(attrs: Record<string, string>, ctx: RenderContext): boolean {
  const match = attrs.match ?? 'all';
  const checks: boolean[] = [];
  if (attrs.type) {
    const types = attrs.type.split(/\s+/).filter(Boolean);
    checks.push(types.includes(ctx.item.type));
  }
  if (attrs.variable) {
    const variables = attrs.variable.split(/\s+/).filter(Boolean);
    const present = variables.map((variable) => hasVariable(ctx, variable));
    checks.push(match === 'any' ? present.some(Boolean) : present.every(Boolean));
  }
  if (!checks.length) return true;
  return match === 'any' ? checks.some(Boolean) : match === 'none' ? !checks.some(Boolean) : checks.every(Boolean);
}

function renderNames(node: XmlElement, ctx: RenderContext): string {
  const variable = node.attrs.variable ?? 'author';
  const names = (variable === 'editor' ? ctx.item.editor : ctx.item.author) ?? [];
  if (!names.length) return '';
  if (variable === 'author' && ctx.options.suppressAuthor) return '';
  const nameEl = firstChild(node, 'name');
  const etAl = firstChild(node, 'et-al');
  const form = nameEl?.attrs.form ?? 'long';
  const delimiter = nameEl?.attrs.delimiter ?? ', ';
  const and = nameEl?.attrs.and;
  const sortOrder = nameEl?.attrs['name-as-sort-order'];
  const etAlMin = Number(nameEl?.attrs['et-al-min'] ?? ctx.style.citationAttrs['et-al-min'] ?? 0);
  const etAlUseFirst = Number(nameEl?.attrs['et-al-use-first'] ?? ctx.style.citationAttrs['et-al-use-first'] ?? 1);
  let list = names.slice();
  let etal = false;
  if (etAl && etAlMin > 0 && list.length >= etAlMin) {
    list = list.slice(0, Math.max(1, etAlUseFirst));
    etal = true;
  }
  const parts = list.map((name) => formatName(name, form, sortOrder));
  let joined: string;
  if (parts.length === 1) {
    joined = parts[0];
  } else if (and) {
    const rest = parts.slice(0, -1).join(delimiter);
    joined = rest + (and === 'symbol' ? ' & ' : ' and ') + parts[parts.length - 1];
  } else {
    joined = parts.join(delimiter);
  }
  if (etal) joined += ' et al.';
  const labelEl = firstChild(node, 'label');
  const label = labelEl ? `${labelEl.attrs.prefix ?? ''}${labelEl.attrs.form === 'short' ? 'ed.' : 'editor'}${labelEl.attrs.suffix ?? ''} ` : '';
  if (!joined) return '';
  return `${node.attrs.prefix ?? ''}${label}${joined}${node.attrs.suffix ?? ''}`;
}

function renderDate(node: XmlElement, ctx: RenderContext): string {
  const variable = node.attrs.variable ?? 'issued';
  if (variable !== 'issued') return '';
  const date = ctx.item.issued;
  if (!date || !date.year) return '';
  const parts = node.children.filter(
    (child): child is XmlElement => child.type === 'element' && localName(child.name) === 'date-part',
  );
  const delimiter = node.attrs.delimiter ?? '';
  let rendered: string[];
  if (!parts.length) {
    rendered = [String(date.year)];
  } else {
    rendered = [];
    for (const part of parts) {
      const name = part.attrs.name ?? 'year';
      let value = '';
      if (name === 'year') value = String(date.year);
      else if (name === 'month' && date.month) value = MONTHS[date.month - 1] ?? '';
      else if (name === 'day' && date.day) value = String(date.day);
      if (!value) continue;
      rendered.push(`${part.attrs.prefix ?? ''}${value}${part.attrs.suffix ?? ''}`);
    }
  }
  if (!rendered.length) return '';
  return `${node.attrs.prefix ?? ''}${rendered.join(delimiter)}${node.attrs.suffix ?? ''}`;
}

function renderLabel(node: XmlElement, ctx: RenderContext): string {
  const variable = node.attrs.variable ?? 'page';
  const value = variableValue(ctx, variable);
  if (!value) return '';
  const text = labelText(variable, value);
  if (!text) return '';
  return `${node.attrs.prefix ?? ''}${text}${node.attrs.suffix ?? ''}`;
}

function renderChoose(node: XmlElement, ctx: RenderContext): string {
  for (const child of node.children) {
    if (child.type !== 'element') continue;
    const name = localName(child.name);
    if (name === 'if' || name === 'else-if') {
      if (conditionMatches(child.attrs, ctx)) return renderChildren(child.children, ctx);
    } else if (name === 'else') {
      return renderChildren(child.children, ctx);
    }
  }
  return '';
}

function renderElement(node: XmlElement, ctx: RenderContext): string {
  const name = localName(node.name);
  switch (name) {
    case 'text': {
      let value = '';
      const macro = node.attrs.macro;
      if (macro && ctx.style.macros[macro]) value = renderChildren(ctx.style.macros[macro].children, ctx);
      else if (node.attrs.variable) value = variableValue(ctx, node.attrs.variable);
      else value = renderChildren(node.children, ctx);
      if (!value) return '';
      value = applyCase(value, node.attrs['text-case']);
      return `${node.attrs.prefix ?? ''}${value}${node.attrs.suffix ?? ''}`;
    }
    case 'group': {
      const delimiter = node.attrs.delimiter ?? '';
      const parts = node.children
        .map((child) => renderNode(child, ctx))
        .filter((part) => part !== '');
      if (!parts.length) return '';
      return `${node.attrs.prefix ?? ''}${parts.join(delimiter)}${node.attrs.suffix ?? ''}`;
    }
    case 'names':
      return renderNames(node, ctx);
    case 'date':
      return renderDate(node, ctx);
    case 'label':
      return renderLabel(node, ctx);
    case 'number':
    case 'text': {
      const variable = node.attrs.variable ?? '';
      const value = variableValue(ctx, variable);
      if (!value) return '';
      return `${node.attrs.prefix ?? ''}${value}${node.attrs.suffix ?? ''}`;
    }
    case 'choose':
      return renderChoose(node, ctx);
    default:
      return '';
  }
}

function renderNode(node: XmlContent, ctx: RenderContext): string {
  if (node.type === 'text') return '';
  return renderElement(node, ctx);
}

function renderChildren(children: XmlContent[], ctx: RenderContext): string {
  return children.map((child) => renderNode(child, ctx)).join('');
}

/* ------------------------------------------------------------------ */
/* Public rendering API                                                */
/* ------------------------------------------------------------------ */

export function renderCitation(
  style: CslStyle,
  items: CslItem[],
  keys: string[],
  options: CitationOptions = {},
): string {
  const lookup = new Map(items.map((item) => [item.id, item]));
  const layout = style.citationLayout;
  const delimiter = layout.attrs.delimiter ?? '; ';
  const rendered: string[] = [];
  keys.forEach((key, index) => {
    const item = lookup.get(key);
    if (!item) return;
    const number = options.numbers?.get(key) ?? index + 1;
    let text = renderChildren(layout.children, { style, item, number, options });
    if (text && options.locator && style.category === 'author-date') {
      text = `${text}, ${labelText('locator', options.locator)} ${options.locator}`;
    }
    if (text) rendered.push(text);
  });
  if (!rendered.length) return '';
  return `${layout.attrs.prefix ?? ''}${rendered.join(delimiter)}${layout.attrs.suffix ?? ''}`;
}

function sortValue(item: CslItem, variable: string): string {
  if (variable === 'author') return item.author[0]?.family ?? item.author[0]?.literal ?? '';
  if (variable === 'issued') return item.issued?.year ? String(item.issued.year) : '';
  const raw = variableValue({ style: undefined as unknown as CslStyle, item, number: 0, options: {} }, variable);
  return raw;
}

function sortedItems(style: CslStyle, items: CslItem[]): CslItem[] {
  if (!style.sort.length) return items;
  return items.slice().sort((a, b) => {
    for (const key of style.sort) {
      const left = sortValue(a, key.variable).toLowerCase();
      const right = sortValue(b, key.variable).toLowerCase();
      if (left === right) continue;
      const result = left < right ? -1 : 1;
      return key.descending ? -result : result;
    }
    return 0;
  });
}

export function renderBibliography(style: CslStyle, items: CslItem[]): { id: string; text: string }[] {
  const layout = style.bibliographyLayout;
  if (!layout) return [];
  return sortedItems(style, items)
    .map((item, index) => {
      const text = renderChildren(layout.children, { style, item, number: index + 1, options: {} });
      if (!text.trim()) return { id: item.id, text: '' };
      return {
        id: item.id,
        text: `${layout.attrs.prefix ?? ''}${text}${layout.attrs.suffix ?? ''}`,
      };
    })
    .filter((entry) => entry.text !== '');
}

export interface DocumentCitations {
  text: string;
  cited: string[];
  numbers: Map<string, number>;
}

/** Replaces `[@key]` / `[@key; @other]` markers with rendered citations and
 * returns the cited keys in first-appearance order (with numeric style numbers). */
export function applyCitations(style: CslStyle, items: CslItem[], markdown: string): DocumentCitations {
  const lookup = new Map(items.map((item) => [item.id, item]));
  const numbers = new Map<string, number>();
  const cited: string[] = [];
  const text = markdown.replace(/\[@([^\]]+)\]/g, (match, inner: string) => {
    const keys = inner
      .split(';')
      .map((part) => part.trim().replace(/^@/, ''))
      .filter(Boolean);
    const found = keys.filter((key) => lookup.has(key));
    if (!found.length) return match;
    for (const key of found) {
      if (!cited.includes(key)) cited.push(key);
      if (!numbers.has(key)) numbers.set(key, numbers.size + 1);
    }
    const rendered = renderCitation(style, items, found, style.category === 'numeric' ? { numbers } : {});
    return rendered || match;
  });
  return { text, cited, numbers };
}

/* ------------------------------------------------------------------ */
/* Built-in styles                                                     */
/* ------------------------------------------------------------------ */

function styleXml(
  id: string,
  title: string,
  citationLayout: string,
  bibliography: string,
  citationAttrs = 'et-al-min="3" et-al-use-first="1"',
): string {
  return (
    `<style xmlns="http://purl.org/net/xbiblio/csl" version="1.0" class="in-text" hi-id="${id}">` +
    `<info><title>${title}</title><id>${id}</id></info>` +
    `<citation ${citationAttrs}>${citationLayout}</citation>` +
    `<bibliography>${bibliography}</bibliography></style>`
  );
}

function numericStyle(id: string, title: string, prefix: string, suffix: string, delimiter: string): string {
  return styleXml(
    id,
    title,
    `<layout prefix="${prefix}" suffix="${suffix}" delimiter="${delimiter}"><text variable="citation-number"/></layout>`,
    `<layout suffix="."><group delimiter=". ">` +
      `<text variable="citation-number" prefix="${prefix}" suffix="${suffix}"/>` +
      `<names variable="author"><name form="long" delimiter=", " name-as-sort-order="all"/></names>` +
      `<text variable="title"/><text variable="container-title"/>` +
      `<date variable="issued"><date-part name="year"/></date></group></layout>`,
    '',
  );
}

const BUILT_IN_SOURCES: string[] = [
  styleXml(
    'hi-apa-7',
    'APA 7th',
    `<layout prefix="(" suffix=")" delimiter="; "><group delimiter=", ">` +
      `<names variable="author"><name form="short" and="symbol"/><et-al/></names>` +
      `<date variable="issued"><date-part name="year"/></date></group></layout>`,
    `<sort><key variable="author"/><key variable="issued"/></sort>` +
      `<layout suffix="."><group delimiter=". "><group delimiter=" ">` +
      `<names variable="author"><name form="long" name-as-sort-order="all"/></names>` +
      `<date variable="issued"><date-part name="year" prefix="(" suffix=")"/></date></group>` +
      `<text variable="title"/><group delimiter=", ">` +
      `<text variable="container-title"/><text variable="volume"/><text variable="page"/></group></group></layout>`,
  ),
  numericStyle('hi-vancouver', 'Vancouver / ICMJE', '[', ']', ', '),
  numericStyle('hi-ieee', 'IEEE', '[', ']', '], ['),
  styleXml(
    'hi-chicago-author-date',
    'Chicago author-date',
    `<layout prefix="(" suffix=")" delimiter="; "><group delimiter=" ">` +
      `<names variable="author"><name form="short" and="symbol"/><et-al/></names>` +
      `<date variable="issued"><date-part name="year"/></date></group></layout>`,
    `<sort><key variable="author"/><key variable="issued"/></sort>` +
      `<layout suffix="."><group delimiter=". "><names variable="author"><name form="long" name-as-sort-order="all"/></names>` +
      `<date variable="issued"><date-part name="year"/></date><text variable="title"/>` +
      `<text variable="container-title"/><text variable="volume"/><text variable="page"/></group></layout>`,
  ),
  styleXml(
    'hi-mla-9',
    'MLA 9th',
    `<layout prefix="(" suffix=")" delimiter="; "><group delimiter=" ">` +
      `<names variable="author"><name form="short"/></names>` +
      `<text variable="page"/></group></layout>`,
    `<sort><key variable="author"/></sort>` +
      `<layout suffix="."><group delimiter=". "><names variable="author"><name form="long" name-as-sort-order="all"/></names>` +
      `<text variable="title"/><text variable="container-title"/>` +
      `<date variable="issued"><date-part name="year"/></date></group></layout>`,
  ),
  styleXml(
    'hi-harvard',
    'Harvard',
    `<layout prefix="(" suffix=")" delimiter="; "><group delimiter=", ">` +
      `<names variable="author"><name form="short" and="symbol"/><et-al/></names>` +
      `<date variable="issued"><date-part name="year"/></date></group></layout>`,
    `<sort><key variable="author"/><key variable="issued"/></sort>` +
      `<layout suffix="."><group delimiter=". "><names variable="author"><name form="long" name-as-sort-order="all"/></names>` +
      `<date variable="issued"><date-part name="year" prefix="(" suffix=")"/></date><text variable="title"/>` +
      `<text variable="container-title"/><text variable="volume"/><text variable="page"/></group></layout>`,
  ),
  numericStyle('hi-ama', 'AMA', '[', ']', ', '),
  numericStyle('hi-acs', 'ACS', '[', ']', ', '),
  numericStyle('hi-nature', 'Nature', '[', ']', ', '),
  numericStyle('hi-lancet', 'Lancet', '[', ']', ', '),
];

export const BUILT_IN_STYLES: CslStyle[] = BUILT_IN_SOURCES.map((source) => parseCslStyle(source));

export function listCslStyles(): { id: string; title: string; category: CslStyle['category'] }[] {
  return BUILT_IN_STYLES.map((style) => ({ id: style.id, title: style.title, category: style.category }));
}

export function getCslStyle(id: string): CslStyle | undefined {
  return BUILT_IN_STYLES.find((style) => style.id === id);
}

/** Loads a custom `.csl` file into the picker. Throws on an invalid style. */
export function importCslStyle(xml: string, fallbackId = 'custom'): CslStyle {
  const style = parseCslStyle(xml, fallbackId);
  if (!BUILT_IN_STYLES.some((item) => item.id === style.id)) BUILT_IN_STYLES.push(style);
  else BUILT_IN_STYLES.splice(BUILT_IN_STYLES.findIndex((item) => item.id === style.id), 1, style);
  return style;
}
