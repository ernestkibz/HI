/**
 * Minimal PPTX writer (M1, original HI-authored code, no third-party library).
 *
 * Produces a PresentationML package from a Hi Slides deck: one slide per deck
 * slide, a title text box and a body text box on a blank layout. Text only:
 * no images, media, charts, SmartArt, animations or transitions.
 */

import type { Slide, SlideShape, SlidesDocumentState } from './slidesDocument';
import { isHexColor, slideLayoutOf, SLIDE_LAYOUT_FRAMES } from './slidesRender';
import { buildZip, xmlEscape } from './xlsxWriter';

const xml = (text: string): Uint8Array => new TextEncoder().encode(text);

const NS =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
  'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';

const SLIDE_CX = 12192000; // 16:9, 13.333in
const SLIDE_CY = 6858000;

function groupShapeXml(): string {
  return (
    '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>' +
    '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/>' +
    '<a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'
  );
}

/** One text box: paragraphs are the lines of the text; empty text is one empty paragraph. */
function textBoxXml(
  shapeId: number,
  name: string,
  lines: string[],
  frame: { x: number; y: number; cx: number; cy: number },
  size: number,
  bold: boolean,
  anchor: 't' | 'ctr' = 't',
  align: 'l' | 'ctr' = 'l',
  fillXml = '<a:noFill/>',
): string {
  const paragraphs = (lines.length ? lines : [''])
    .map((line) => {
      const run = line
        ? `<a:r><a:rPr lang="en-US" sz="${size}"${bold ? ' b="1"' : ''}/><a:t>${xmlEscape(line)}</a:t></a:r>`
        : '';
      return `<a:p>${align === 'l' ? '' : `<a:pPr algn="${align}"/>`}${run}<a:endParaRPr lang="en-US" sz="${size}"/></a:p>`;
    })
    .join('');

  return (
    '<p:sp>' +
    `<p:nvSpPr><p:cNvPr id="${shapeId}" name="${name}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>` +
    '<p:spPr>' +
    `<a:xfrm><a:off x="${frame.x}" y="${frame.y}"/><a:ext cx="${frame.cx}" cy="${frame.cy}"/></a:xfrm>` +
    '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>' +
    `${fillXml}<a:ln><a:noFill/></a:ln>` +
    '</p:spPr>' +
    `<p:txBody><a:bodyPr wrap="square" lIns="91440" tIns="45720" rIns="91440" bIns="45720" anchor="${anchor}">` +
    '<a:normAutofit/></a:bodyPr><a:lstStyle/>' +
    `${paragraphs}</p:txBody></p:sp>`
  );
}

/** Convert a percent-of-slide frame into EMU on the 16:9 slide. */
function frameEmu(frame: { x: number; y: number; w: number; h: number }): {
  x: number;
  y: number;
  cx: number;
  cy: number;
} {
  return {
    x: Math.round((frame.x / 100) * SLIDE_CX),
    y: Math.round((frame.y / 100) * SLIDE_CY),
    cx: Math.round((frame.w / 100) * SLIDE_CX),
    cy: Math.round((frame.h / 100) * SLIDE_CY),
  };
}

function shapeXml(shape: SlideShape, shapeId: number): string {
  const color = isHexColor(shape.fill) ? shape.fill.slice(1).toUpperCase() : '1D4ED8';
  const isText = shape.kind === 'text';
  const prst = shape.kind === 'ellipse' ? 'ellipse' : 'rect';
  const frame = frameEmu(shape);
  const fill = isText
    ? '<a:noFill/>'
    : `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill>`;
  if (!shape.text.trim()) {
    return (
      '<p:sp>' +
      `<p:nvSpPr><p:cNvPr id="${shapeId}" name="HI Shape ${xmlEscape(shape.id)}"/><p:cNvSpPr${isText ? ' txBox="1"' : ''}/><p:nvPr/></p:nvSpPr>` +
      `<p:spPr><a:xfrm><a:off x="${frame.x}" y="${frame.y}"/><a:ext cx="${frame.cx}" cy="${frame.cy}"/></a:xfrm>` +
      `<a:prstGeom prst="${prst}"><a:avLst/></a:prstGeom>${fill}<a:ln><a:noFill/></a:ln></p:spPr>` +
      '</p:sp>'
    );
  }
  const paragraphs = shape.text
    .split('\n')
    .map((line) => {
      const run = line
        ? `<a:r><a:rPr lang="en-US" sz="1800"><a:solidFill><a:srgbClr val="${isText ? color : 'FFFFFF'}"/></a:solidFill></a:rPr><a:t>${xmlEscape(line)}</a:t></a:r>`
        : '';
      return `<a:p><a:pPr algn="${isText ? 'l' : 'ctr'}"/>${run}<a:endParaRPr lang="en-US" sz="1800"/></a:p>`;
    })
    .join('');
  return (
    '<p:sp>' +
    `<p:nvSpPr><p:cNvPr id="${shapeId}" name="HI Shape ${xmlEscape(shape.id)}"/><p:cNvSpPr${isText ? ' txBox="1"' : ''}/><p:nvPr/></p:nvSpPr>` +
    `<p:spPr><a:xfrm><a:off x="${frame.x}" y="${frame.y}"/><a:ext cx="${frame.cx}" cy="${frame.cy}"/></a:xfrm>` +
    `<a:prstGeom prst="${prst}"><a:avLst/></a:prstGeom>${fill}<a:ln><a:noFill/></a:ln></p:spPr>` +
    `<p:txBody><a:bodyPr wrap="square" lIns="45720" tIns="45720" rIns="45720" bIns="45720" anchor="ctr"><a:normAutofit/></a:bodyPr><a:lstStyle/>${paragraphs}</p:txBody>` +
    '</p:sp>'
  );
}

export interface SlideXmlOptions {
  layout?: Slide['layout'];
  background?: string;
  shapes?: SlideShape[];
}

export function slideToXml(title: string, body: string, options: SlideXmlOptions = {}): string {
  const slide: Pick<Slide, 'layout' | 'background'> = {
    layout: options.layout,
    background: options.background,
  };
  const layout = slideLayoutOf(slide);
  const frames = SLIDE_LAYOUT_FRAMES[layout];
  const center = frames.titleAlign === 'middle';
  const titleBox = frames.title
    ? textBoxXml(2, 'Title', title.split('\n'), frameEmu(frames.title), 3600, true, center ? 'ctr' : 't', center ? 'ctr' : 'l')
    : '';
  const bodyBox = frames.body
    ? textBoxXml(3, 'Content', body.split('\n'), frameEmu(frames.body), 2000, false)
    : '';
  const shapes = (options.shapes ?? [])
    .map((shape, index) => shapeXml(shape, 10 + index))
    .join('');
  const background = isHexColor(options.background)
    ? `<p:bg><p:bgPr><a:solidFill><a:srgbClr val="${options.background.slice(1).toUpperCase()}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>`
    : '';

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    `<p:sld ${NS}><p:cSld>${background}<p:spTree>${groupShapeXml()}${titleBox}${bodyBox}${shapes}</p:spTree></p:cSld>` +
    '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>'
  );
}

const SLIDE_MASTER =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  `<p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:schemeClr val="bg1"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>` +
  `<p:spTree>${groupShapeXml()}</p:spTree></p:cSld>` +
  '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>' +
  '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>' +
  '<p:txStyles>' +
  '<p:titleStyle><a:lvl1pPr><a:defRPr sz="3600" b="1"/></a:lvl1pPr></p:titleStyle>' +
  '<p:bodyStyle><a:lvl1pPr><a:defRPr sz="2000"/></a:lvl1pPr></p:bodyStyle>' +
  '<p:otherStyle><a:lvl1pPr/></p:otherStyle>' +
  '</p:txStyles></p:sldMaster>';

const SLIDE_LAYOUT =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  `<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank">` +
  `<p:spTree>${groupShapeXml()}</p:spTree></p:cSld>` +
  '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>';

const THEME =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="HI">' +
  '<a:themeElements>' +
  '<a:clrScheme name="HI">' +
  '<a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1>' +
  '<a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1>' +
  '<a:dk2><a:srgbClr val="1F3864"/></a:dk2>' +
  '<a:lt2><a:srgbClr val="E7E6E6"/></a:lt2>' +
  '<a:accent1><a:srgbClr val="1D4ED8"/></a:accent1>' +
  '<a:accent2><a:srgbClr val="38BDF8"/></a:accent2>' +
  '<a:accent3><a:srgbClr val="22C55E"/></a:accent3>' +
  '<a:accent4><a:srgbClr val="F59E0B"/></a:accent4>' +
  '<a:accent5><a:srgbClr val="A855F7"/></a:accent5>' +
  '<a:accent6><a:srgbClr val="EF4444"/></a:accent6>' +
  '<a:hlink><a:srgbClr val="0563C1"/></a:hlink>' +
  '<a:folHlink><a:srgbClr val="954F72"/></a:folHlink>' +
  '</a:clrScheme>' +
  '<a:fontScheme name="HI">' +
  '<a:majorFont><a:latin typeface="Calibri Light"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>' +
  '<a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont>' +
  '</a:fontScheme>' +
  '<a:fmtScheme name="HI">' +
  '<a:fillStyleLst>' +
  '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>' +
  '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>' +
  '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>' +
  '</a:fillStyleLst>' +
  '<a:lnStyleLst>' +
  '<a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>' +
  '<a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>' +
  '<a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>' +
  '</a:lnStyleLst>' +
  '<a:effectStyleLst>' +
  '<a:effectStyle><a:effectLst/></a:effectStyle>' +
  '<a:effectStyle><a:effectLst/></a:effectStyle>' +
  '<a:effectStyle><a:effectLst/></a:effectStyle>' +
  '</a:effectStyleLst>' +
  '<a:bgFillStyleLst>' +
  '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>' +
  '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>' +
  '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>' +
  '</a:bgFillStyleLst>' +
  '</a:fmtScheme>' +
  '</a:themeElements>' +
  '<a:objectDefaults/><a:extraClrSchemeLst/>' +
  '</a:theme>';

function presentationXml(slideCount: number): string {
  const slideIds = Array.from(
    { length: slideCount },
    (_, index) => `<p:sldId id="${256 + index}" r:id="rId${index + 2}"/>`,
  ).join('');
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    `<p:presentation ${NS} saveSubsetFonts="1">` +
    '<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>' +
    `<p:sldIdLst>${slideIds}</p:sldIdLst>` +
    `<p:sldSz cx="${SLIDE_CX}" cy="${SLIDE_CY}"/>` +
    '<p:notesSz cx="6858000" cy="9144000"/>' +
    '</p:presentation>'
  );
}

function presentationRelsXml(slideCount: number): string {
  const slides = Array.from(
    { length: slideCount },
    (_, index) =>
      `<Relationship Id="rId${index + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${index + 1}.xml"/>`,
  ).join('');
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>' +
    slides +
    `<Relationship Id="rId${slideCount + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>` +
    '</Relationships>'
  );
}

function relsXml(relationships: Array<{ id: string; type: string; target: string }>): string {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    relationships
      .map(
        (rel) =>
          `<Relationship Id="${rel.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${rel.type}" Target="${rel.target}"/>`,
      )
      .join('') +
    '</Relationships>'
  );
}

export function pptxContentTypes(slideCount: number): string {
  const slides = Array.from(
    { length: slideCount },
    (_, index) =>
      `<Override PartName="/ppt/slides/slide${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`,
  ).join('');
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>' +
    '<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>' +
    '<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>' +
    '<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>' +
    slides +
    '</Types>'
  );
}

/** Export a Hi Slides deck as .pptx bytes. */
export function slidesToPptx(state: SlidesDocumentState): Uint8Array {
  const slides = state.slides;
  const entries: Array<{ name: string; data: Uint8Array }> = [
    { name: '[Content_Types].xml', data: xml(pptxContentTypes(slides.length)) },
    { name: '_rels/.rels', data: xml(presentationRootRels()) },
    { name: 'ppt/presentation.xml', data: xml(presentationXml(slides.length)) },
    { name: 'ppt/_rels/presentation.xml.rels', data: xml(presentationRelsXml(slides.length)) },
    { name: 'ppt/slideMasters/slideMaster1.xml', data: xml(SLIDE_MASTER) },
    {
      name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels',
      data: xml(
        relsXml([
          { id: 'rId1', type: 'slideLayout', target: '../slideLayouts/slideLayout1.xml' },
          { id: 'rId2', type: 'theme', target: '../theme/theme1.xml' },
        ]),
      ),
    },
    { name: 'ppt/slideLayouts/slideLayout1.xml', data: xml(SLIDE_LAYOUT) },
    {
      name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
      data: xml(relsXml([{ id: 'rId1', type: 'slideMaster', target: '../slideMasters/slideMaster1.xml' }])),
    },
    { name: 'ppt/theme/theme1.xml', data: xml(THEME) },
  ];

  slides.forEach((slide, index) => {
    entries.push({
      name: `ppt/slides/slide${index + 1}.xml`,
      data: xml(
        slideToXml(slide.title, slide.body, {
          layout: slide.layout,
          background: slide.background,
          shapes: slide.shapes,
        }),
      ),
    });
    entries.push({
      name: `ppt/slides/_rels/slide${index + 1}.xml.rels`,
      data: xml(
        relsXml([{ id: 'rId1', type: 'slideLayout', target: '../slideLayouts/slideLayout1.xml' }]),
      ),
    });
  });

  return buildZip(entries);
}

function presentationRootRels(): string {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>' +
    '</Relationships>'
  );
}
