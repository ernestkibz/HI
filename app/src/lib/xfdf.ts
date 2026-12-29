/** HI-owned XFDF exchange for page notes and quote-anchored notes. */
import { escapeXmlAttr, escapeXmlText, parseXml, type XmlElement } from './xml-lite.ts';
import type { AnnotationAnchor } from './annotation-anchor.ts';

export interface XfdfAnnotation {
  id: string;
  file: string;
  page: number;
  note: string;
  created: number;
  anchor?: AnnotationAnchor;
}

const localName = (element: XmlElement) => element.name.split(':').pop() ?? element.name;
const children = (element: XmlElement, name: string) => element.children.filter(
  (child): child is XmlElement => child.type === 'element' && localName(child) === name,
);
const textOf = (element: XmlElement): string => element.children
  .map((child) => (child.type === 'text' ? child.text : child.children.map((item) => (item.type === 'text' ? item.text : '')).join('')))
  .join('');

export function toXfdf(annotations: XfdfAnnotation[]): string {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<xfdf xmlns="http://ns.adobe.com/xfdf/" xml:space="preserve">',
    '<annots>',
  ];
  for (const annotation of annotations) {
    const page = Math.max(0, Math.floor(annotation.page) - 1);
    lines.push(
      `  <text page="${page}" rect="10,10,30,30" name="${escapeXmlAttr(annotation.id)}" subject="HI note" date="D:${new Date(annotation.created).toISOString().replace(/\D/g, '').slice(0, 14)}">`,
      `    <contents>${escapeXmlText(annotation.note)}</contents>`,
    );
    if (annotation.anchor) {
      lines.push(
        `    <contents-richtext><body xmlns="http://www.w3.org/1999/xhtml"><p>${escapeXmlText(annotation.anchor.quote)}</p></body></contents-richtext>`,
      );
    }
    lines.push('  </text>');
  }
  lines.push('</annots>', '</xfdf>', '');
  return lines.join('\n');
}

export function parseXfdf(text: string, file: string): XfdfAnnotation[] {
  const root = parseXml(text);
  if (localName(root) !== 'xfdf') throw new Error('Not an XFDF document');
  const annots = children(root, 'annots')[0];
  if (!annots) return [];
  const result: XfdfAnnotation[] = [];
  const seen = new Set<string>();
  for (const element of annots.children) {
    if (element.type !== 'element') continue;
    const kind = localName(element);
    if (!['text', 'highlight', 'underline', 'strikeout', 'squiggly', 'square', 'circle', 'ink'].includes(kind)) continue;
    const note = textOf(children(element, 'contents')[0] ?? element).trim();
    const subject = element.attrs.subject?.trim() ?? '';
    if (!note && !subject) continue;
    const pageValue = Number.parseInt(element.attrs.page ?? '0', 10);
    const page = Number.isFinite(pageValue) ? Math.max(1, pageValue + 1) : 1;
    let id = element.attrs.name?.trim() || `xfdf-${result.length + 1}`;
    if (seen.has(id)) {
      let suffix = 2;
      while (seen.has(`${id}-${suffix}`)) suffix += 1;
      id = `${id}-${suffix}`;
    }
    seen.add(id);
    result.push({
      id,
      file,
      page,
      note: note || subject,
      created: Date.now(),
    });
  }
  return result;
}
