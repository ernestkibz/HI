/** Rich document import/export helpers: HTML <-> DOCX and ODT. */
import {
  AlignmentType,
  Document as DocxDocument,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  PageNumber,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import JSZip from 'jszip';

function parseHtml(html: string): Document {
  return new DOMParser().parseFromString(html || '<p></p>', 'text/html');
}

export function htmlToPlainText(html: string): string {
  return parseHtml(html).body.textContent?.replace(/\s+\n/g, '\n').trim() || '';
}

/** Escape text for XML content. */
function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* --------------------------------- DOCX -------------------------------- */

interface InlineRun {
  text: string;
  bold?: boolean;
  italics?: boolean;
  underline?: boolean;
  code?: boolean;
}

function inlineRuns(node: Node, style: Omit<InlineRun, 'text'> = {}): InlineRun[] {
  const out: InlineRun[] = [];
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent || '';
    if (text) out.push({ ...style, text });
    return out;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return out;
  const tag = (node as Element).tagName.toLowerCase();
  if (tag === 'br') {
    out.push({ ...style, text: '\n' });
    return out;
  }
  const next: Omit<InlineRun, 'text'> = { ...style };
  if (tag === 'strong' || tag === 'b') next.bold = true;
  if (tag === 'em' || tag === 'i') next.italics = true;
  if (tag === 'u') next.underline = true;
  if (tag === 'code') next.code = true;
  if (tag === 'a') {
    const href = (node as Element).getAttribute('href') || '';
    const inner = Array.from(node.childNodes).flatMap((child) => inlineRuns(child, next));
    out.push(...inner);
    if (href) out.push({ ...style, text: ` (${href})` });
    return out;
  }
  for (const child of Array.from(node.childNodes)) out.push(...inlineRuns(child, next));
  return out;
}

function runsToDocx(runs: InlineRun[], base: Omit<InlineRun, 'text'> = {}): TextRun[] {
  return runs.map(
    (run) =>
      new TextRun({
        text: run.text,
        bold: run.bold ?? base.bold,
        italics: run.italics ?? base.italics,
        underline: run.underline ?? base.underline ? {} : undefined,
        font: run.code ? 'Consolas' : undefined,
      }),
  );
}

function dataUrlBytes(dataUrl: string): Uint8Array | null {
  const match = /^data:image\/(png|jpeg|jpg);base64,(.+)$/i.exec(dataUrl);
  if (!match) return null;
  try {
    const binary = atob(match[2]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

async function docxBlocks(parent: Element): Promise<(Paragraph | Table)[]> {
  const blocks: (Paragraph | Table)[] = [];
  for (const node of Array.from(parent.children)) {
    const tag = node.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) {
      const level = Number(tag[1]);
      const heading =
        level === 1
          ? HeadingLevel.HEADING_1
          : level === 2
            ? HeadingLevel.HEADING_2
            : HeadingLevel.HEADING_3;
      const runs = inlineRuns(node);
      blocks.push(new Paragraph({ children: runsToDocx(runs, { bold: true }), heading }));
    } else if (tag === 'p' || tag === 'div') {
      const runs = inlineRuns(node);
      if (node.querySelector('img')) {
        for (const img of Array.from(node.querySelectorAll('img'))) {
          const src = img.getAttribute('src') || '';
          const bytes = dataUrlBytes(src);
          if (bytes) {
            blocks.push(
              new Paragraph({
                children: [
                  new ImageRun({
                    data: bytes,
                    transformation: { width: 420, height: 280 },
                    type: src.startsWith('data:image/png') ? 'png' : 'jpg',
                  }),
                ],
              }),
            );
          }
        }
      }
      if (runs.length) {
        const text = runs.map((r) => r.text).join('').trim();
        if (text) {
          const align = (node as HTMLElement).style?.textAlign;
          blocks.push(
            new Paragraph({
              children: runsToDocx(runs),
              alignment:
                align === 'center'
                  ? AlignmentType.CENTER
                  : align === 'right'
                    ? AlignmentType.RIGHT
                    : align === 'justify'
                      ? AlignmentType.JUSTIFIED
                      : undefined,
            }),
          );
        }
      }
    } else if (tag === 'ul' || tag === 'ol') {
      const items = Array.from(node.querySelectorAll(':scope > li'));
      items.forEach((li, index) => {
        const prefix = tag === 'ol' ? `${index + 1}. ` : '';
        const runs = inlineRuns(li);
        blocks.push(
          new Paragraph({
            children: runsToDocx([{ text: prefix }, ...runs]),
            bullet: tag === 'ul' ? { level: 0 } : undefined,
            indent: tag === 'ol' ? { left: 360 } : undefined,
          }),
        );
      });
    } else if (tag === 'blockquote') {
      const runs = inlineRuns(node);
      blocks.push(
        new Paragraph({
          children: runsToDocx(runs, { italics: true }),
          indent: { left: 400 },
        }),
      );
    } else if (tag === 'table') {
      const rows: TableRow[] = [];
      for (const tr of Array.from(node.querySelectorAll('tr'))) {
        const cells: TableCell[] = [];
        for (const td of Array.from(tr.querySelectorAll('th,td'))) {
          cells.push(
            new TableCell({
              children: [
                new Paragraph({
                  children: runsToDocx(inlineRuns(td, { bold: td.tagName.toLowerCase() === 'th' })),
                }),
              ],
            }),
          );
        }
        if (cells.length) rows.push(new TableRow({ children: cells }));
      }
      if (rows.length) {
        blocks.push(new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE } }));
      }
    } else if (tag === 'hr') {
      blocks.push(new Paragraph({ text: '' }));
    } else {
      blocks.push(...(await docxBlocks(node)));
    }
  }
  return blocks;
}

export async function exportDocx(html: string, title: string): Promise<Uint8Array> {
  const doc = parseHtml(html);
  const blocks = await docxBlocks(doc.body);
  if (!blocks.length) blocks.push(new Paragraph({ text: '' }));
  const header = new Header({
    children: [new Paragraph({ text: title, alignment: AlignmentType.RIGHT })],
  });
  const footer = new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun('Page '), new TextRun({ children: [PageNumber.CURRENT] })],
      }),
    ],
  });
  const document = new DocxDocument({
    creator: 'HI Office',
    title,
    sections: [
      {
        properties: { page: { margin: { top: 900, bottom: 900, left: 900, right: 900 } } },
        headers: { default: header },
        footers: { default: footer },
        children: blocks,
      },
    ],
  });
  const blob = await Packer.toBlob(document);
  return new Uint8Array(await blob.arrayBuffer());
}

export async function importDocx(bytes: Uint8Array): Promise<{ html: string; messages: string[] }> {
  const mammoth = await import('mammoth');
  const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const result = await mammoth.convertToHtml({ arrayBuffer });
  return {
    html: result.value || '<p></p>',
    messages: (result.messages || []).map((m: { message?: string }) => String(m.message || m)),
  };
}

/* ---------------------------------- ODT --------------------------------- */

const ODT_STYLES = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.2">
 <office:styles>
  <style:default-style style:family="paragraph"><style:paragraph-properties fo:line-height="130%" fo:margin-bottom="0.16cm"/><style:text-properties fo:font-size="11pt" style:font-name="Liberation Serif"/></style:default-style>
  <style:style style:name="Heading_20_1" style:family="paragraph"><style:paragraph-properties fo:margin-top="0.42cm" fo:margin-bottom="0.21cm"/><style:text-properties fo:font-size="20pt" fo:font-weight="bold"/></style:style>
  <style:style style:name="Heading_20_2" style:family="paragraph"><style:paragraph-properties fo:margin-top="0.35cm" fo:margin-bottom="0.18cm"/><style:text-properties fo:font-size="15pt" fo:font-weight="bold"/></style:style>
  <style:style style:name="Heading_20_3" style:family="paragraph"><style:paragraph-properties fo:margin-top="0.28cm" fo:margin-bottom="0.14cm"/><style:text-properties fo:font-size="12pt" fo:font-weight="bold"/></style:style>
 </office:styles>
 <office:automatic-styles>
  <style:style style:name="T_bold" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style>
  <style:style style:name="T_italic" style:family="text"><style:text-properties fo:font-style="italic"/></style:style>
  <style:style style:name="T_under" style:family="text"><style:text-properties style:text-underline-style="solid"/></style:style>
  <style:style style:name="T_code" style:family="text"><style:text-properties style:font-name="Liberation Mono" fo:font-size="10pt"/></style:style>
 </office:automatic-styles>
</office:document-styles>`;

const ODT_MANIFEST = `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">
 <manifest:file-entry manifest:full-path="/" manifest:version="1.2" manifest:media-type="application/vnd.oasis.opendocument.text"/>
 <manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
 <manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>
 <manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>
</manifest:manifest>`;

function odtInline(node: Node, inherited: { bold?: boolean; italic?: boolean; under?: boolean; code?: boolean } = {}): string {
  if (node.nodeType === Node.TEXT_NODE) return xmlEscape(node.textContent || '');
  if (node.nodeType !== Node.ELEMENT_NODE) return '';
  const tag = (node as Element).tagName.toLowerCase();
  if (tag === 'br') return '<text:line-break/>';
  let style = inherited;
  const classes: string[] = [];
  if (tag === 'strong' || tag === 'b') style = { ...style, bold: true };
  if (tag === 'em' || tag === 'i') style = { ...style, italic: true };
  if (tag === 'u') style = { ...style, under: true };
  if (tag === 'code') style = { ...style, code: true };
  const inner = Array.from(node.childNodes).map((child) => odtInline(child, style)).join('');
  if (style.bold !== inherited.bold && style.bold) classes.push('T_bold');
  if (style.italic !== inherited.italic && style.italic) classes.push('T_italic');
  if (style.under !== inherited.under && style.under) classes.push('T_under');
  if (style.code !== inherited.code && style.code) classes.push('T_code');
  if (!classes.length) return inner;
  return `<text:span text:style-name="${classes[0]}">${inner}</text:span>`;
}

function odtBlock(node: Element): string {
  const tag = node.tagName.toLowerCase();
  if (/^h[1-6]$/.test(tag)) {
    const level = Math.min(3, Number(tag[1]));
    return `<text:h text:style-name="Heading_20_${level}" text:outline-level="${level}">${Array.from(node.childNodes).map((c) => odtInline(c)).join('')}</text:h>`;
  }
  if (tag === 'p' || tag === 'div') {
    const inline = Array.from(node.childNodes).map((c) => odtInline(c)).join('');
    return inline.trim() || node.querySelector('img') ? `<text:p>${inline}</text:p>` : '';
  }
  if (tag === 'ul' || tag === 'ol') {
    const items = Array.from(node.querySelectorAll(':scope > li')).map(
      (li) => `<text:list-item><text:p>${Array.from(li.childNodes).map((c) => odtInline(c)).join('')}</text:p></text:list-item>`,
    );
    return `<text:list>${items.join('')}</text:list>`;
  }
  if (tag === 'blockquote') {
    return `<text:p text:style-name="Quotations">${Array.from(node.childNodes).map((c) => odtInline(c, { italic: true })).join('')}</text:p>`;
  }
  if (tag === 'table') {
    const rows = Array.from(node.querySelectorAll('tr')).map((tr) => {
      const cells = Array.from(tr.querySelectorAll('th,td')).map((cell) => {
        const style = cell.tagName.toLowerCase() === 'th' ? 'Table_20_Heading' : 'Table_20_Contents';
        return `<table:table-cell office:value-type="string"><text:p text:style-name="${style}">${Array.from(cell.childNodes).map((c) => odtInline(c)).join('')}</text:p></table:table-cell>`;
      });
      return `<table:table-row>${cells.join('')}</table:table-row>`;
    });
    return `<table:table table:name="Table${Date.now() % 100000}">${rows.join('')}</table:table>`;
  }
  return '';
}

export async function exportOdt(html: string, title: string): Promise<Uint8Array> {
  const doc = parseHtml(html);
  const blocks = Array.from(doc.body.children).map((node) => odtBlock(node as Element)).join('\n');
  const content = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.2">
 <office:body><office:text>${blocks || '<text:p></text:p>'}</office:text></office:body>
</office:document-content>`;
  const meta = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" office:version="1.2">
 <office:meta><meta:generator>HI Office</meta:generator><dc:title xmlns:dc="http://purl.org/dc/elements/1.1/">${xmlEscape(title)}</dc:title></office:meta>
</office:document-meta>`;
  const zip = new JSZip();
  zip.file('mimetype', 'application/vnd.oasis.opendocument.text', { compression: 'STORE' });
  zip.file('content.xml', content);
  zip.file('styles.xml', ODT_STYLES);
  zip.file('meta.xml', meta);
  zip.file('META-INF/manifest.xml', ODT_MANIFEST);
  return zip.generateAsync({ type: 'uint8array', mimeType: 'application/vnd.oasis.opendocument.text' });
}

export async function importOdt(bytes: Uint8Array): Promise<{ html: string }> {
  const zip = await JSZip.loadAsync(bytes);
  const file = zip.file('content.xml');
  if (!file) throw new Error('The ODT file has no content.xml.');
  const xml = await file.async('string');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Could not parse ODT content.xml.');
  const out: string[] = [];
  const textRoot = doc.getElementsByTagNameNS('urn:oasis:names:tc:opendocument:xmlns:office:1.0', 'text')[0];
  if (!textRoot) return { html: '<p></p>' };
  const walk = (parent: Element) => {
    for (const node of Array.from(parent.children)) {
      const local = node.localName;
      const ns = node.namespaceURI || '';
      if (ns.includes('opendocument:xmlns:text') && local === 'h') {
        const level = Math.min(6, Math.max(1, Number(node.getAttributeNS('urn:oasis:names:tc:opendocument:xmlns:text:1.0', 'outline-level') || '1')));
        out.push(`<h${level}>${xmlEscape(node.textContent || '')}</h${level}>`);
      } else if (ns.includes('opendocument:xmlns:text') && local === 'p') {
        out.push(`<p>${xmlEscape(node.textContent || '')}</p>`);
      } else if (ns.includes('opendocument:xmlns:text') && local === 'list') {
        const items = Array.from(node.children)
          .filter((c) => c.localName === 'list-item')
          .map((item) => `<li>${xmlEscape(item.textContent || '')}</li>`)
          .join('');
        out.push(`<ul>${items}</ul>`);
      } else if (ns.includes('opendocument:xmlns:table') && local === 'table') {
        const rows = Array.from(node.getElementsByTagNameNS('urn:oasis:names:tc:opendocument:xmlns:table:1.0', 'table-row'))
          .map((row) => {
            const cells = Array.from(row.getElementsByTagNameNS('urn:oasis:names:tc:opendocument:xmlns:table:1.0', 'table-cell'))
              .map((cell) => `<td>${xmlEscape(cell.textContent || '')}</td>`)
              .join('');
            return `<tr>${cells}</tr>`;
          })
          .join('');
        if (rows) out.push(`<table>${rows}</table>`);
      } else {
        walk(node);
      }
    }
  };
  walk(textRoot);
  return { html: out.join('\n') || '<p></p>' };
}

/** Convert plain Markdown into simple HTML suitable for the rich editor. */
export function markdownToRichHtml(markdown: string): string {
  const html: string[] = [];
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  let inList = false;
  let inCode = false;
  let codeLines: string[] = [];
  const flushList = () => {
    if (inList) {
      html.push('</ul>');
      inList = false;
    }
  };
  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      flushList();
      if (inCode) {
        html.push(`<pre><code>${xmlEscape(codeLines.join('\n'))}</code></pre>`);
        codeLines = [];
        inCode = false;
      } else {
        inCode = true;
      }
      continue;
    }
    if (inCode) {
      codeLines.push(line);
      continue;
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      flushList();
      const level = heading[1].length;
      html.push(`<h${level}>${xmlEscape(heading[2])}</h${level}>`);
    } else if (/^\s*[-*]\s+/.test(line)) {
      if (!inList) {
        html.push('<ul>');
        inList = true;
      }
      html.push(`<li>${inlineMarkdown(line.replace(/^\s*[-*]\s+/, ''))}</li>`);
    } else if (line.trim() === '') {
      flushList();
    } else {
      flushList();
      html.push(`<p>${inlineMarkdown(line)}</p>`);
    }
  }
  flushList();
  if (inCode) html.push(`<pre><code>${xmlEscape(codeLines.join('\n'))}</code></pre>`);
  return html.join('\n') || '<p></p>';
}

function inlineMarkdown(text: string): string {
  let out = xmlEscape(text);
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2">$1</a>');
  return out;
}
