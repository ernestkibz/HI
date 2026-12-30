/**
 * DrawingML chart parts for Hi Sheets .xlsx export. Original HI code: no
 * spreadsheet/charting library is used. Cached values let viewers display the
 * chart before recalculating; formulas point back to the worksheet cells.
 */

import type { SheetChart, ChartData, ChartRangeLayout } from './sheetCharts';
import { chartData, chartRangeLayout } from './sheetCharts';
import type { SheetDocumentState, SheetTab } from './sheetsDocument';
import { normalizeSheetState, sheetResolver } from './sheetsDocument';
import { colIndexToLetter } from '../utils/spreadsheetEngine';

const PALETTE = ['2563EB', 'DC2626', '059669', 'D97706', '7C3AED', '0891B2', 'BE185D', '4D7C0F'];

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Absolute range reference for a chart data formula, e.g. $A$2:$B$4. */
function absoluteRange(range: string): string {
  return range
    .split(':')
    .map((ref) => `$${ref.replace(/\$?([A-Za-z]+)\$?(\d+)/, (_, col: string, row: string) => `${col.toUpperCase()}$${row}`)}`)
    .join(':');
}

function quoteSheetName(name: string): string {
  return `'${name.replace(/'/g, "''")}'`;
}

function sourceRef(sheetName: string, range: string): string {
  return `${quoteSheetName(sheetName)}!${absoluteRange(range)}`;
}

function cellRef(column: number, row: number): string {
  return `${colIndexToLetter(column)}${row + 1}`;
}

function stringCache(values: string[]): string {
  const points = values
    .map((value, index) => `<c:pt idx="${index}"><c:v>${escapeXml(value)}</c:v></c:pt>`)
    .join('');
  return `<c:strCache><c:ptCount val="${values.length}"/>${points}</c:strCache>`;
}

function numberCache(values: (number | null)[]): string {
  const points = values
    .map((value, index) =>
      value === null ? '' : `<c:pt idx="${index}"><c:v>${Number.isFinite(value) ? value : 0}</c:v></c:pt>`,
    )
    .join('');
  return (
    '<c:numCache><c:formatCode>General</c:formatCode>' +
    `<c:ptCount val="${values.length}"/>${points}</c:numCache>`
  );
}

function seriesNameXml(
  sheetName: string,
  layout: ChartRangeLayout,
  data: ChartData,
  seriesIndex: number,
): string {
  const name = data.series[seriesIndex]?.name ?? 'Series';
  if (!layout.hasHeaderRow) return `<c:tx><c:v>${escapeXml(name)}</c:v></c:tx>`;
  const column = layout.seriesColumns[seriesIndex];
  const ref = sourceRef(sheetName, cellRef(column, layout.bounds.r0));
  return `<c:tx><c:strRef><c:f>${escapeXml(ref)}</c:f>${stringCache([name])}</c:strRef></c:tx>`;
}

function categoriesXml(sheetName: string, layout: ChartRangeLayout, data: ChartData): string {
  const ref = sourceRef(
    sheetName,
    `${cellRef(layout.categoryColumn, layout.firstDataRow)}:${cellRef(layout.categoryColumn, layout.bounds.r1)}`,
  );
  return `<c:cat><c:strRef><c:f>${escapeXml(ref)}</c:f>${stringCache(data.categories)}</c:strRef></c:cat>`;
}

function valuesXml(
  sheetName: string,
  layout: ChartRangeLayout,
  data: ChartData,
  seriesIndex: number,
): string {
  const column = layout.seriesColumns[seriesIndex];
  const ref = sourceRef(
    sheetName,
    `${cellRef(column, layout.firstDataRow)}:${cellRef(column, layout.bounds.r1)}`,
  );
  const values = data.series[seriesIndex]?.values ?? [];
  return `<c:val><c:numRef><c:f>${escapeXml(ref)}</c:f>${numberCache(values)}</c:numRef></c:val>`;
}

function seriesXml(
  sheetName: string,
  chart: SheetChart,
  layout: ChartRangeLayout,
  data: ChartData,
  seriesIndex: number,
): string {
  const color = PALETTE[seriesIndex % PALETTE.length];
  const fill = chart.kind === 'line'
    ? `<c:spPr><a:ln w="28575"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></a:ln></c:spPr>`
    : `<c:spPr><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></c:spPr>`;
  return (
    '<c:ser>' +
    `<c:idx val="${seriesIndex}"/><c:order val="${seriesIndex}"/>` +
    seriesNameXml(sheetName, layout, data, seriesIndex) +
    fill +
    categoriesXml(sheetName, layout, data) +
    valuesXml(sheetName, layout, data, seriesIndex) +
    '</c:ser>'
  );
}

function chartTitleXml(title: string): string {
  if (!title.trim()) return '<c:autoTitleDeleted val="1"/>';
  return (
    '<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/>' +
    `<a:t>${escapeXml(title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>` +
    '<c:autoTitleDeleted val="0"/>'
  );
}

/** Chart XML for one chart on a sheet, with cached labels and values. */
export function buildChartXml(
  chart: SheetChart,
  state: SheetDocumentState,
  sheet: SheetTab,
  chartIndex: number,
): string | null {
  const resolver = sheetResolver(state);
  const layout = chartRangeLayout(sheet.grid, chart.range, resolver);
  if (!layout) return null;
  const full = chartData(sheet.grid, chart.range, resolver);
  const data: ChartData = full ?? {
    categories: [],
    series: layout.seriesColumns.map((_, index) => ({
      name: layout.hasHeaderRow ? `Series ${index + 1}` : 'Values',
      values: [],
    })),
  };
  const seriesCount = chart.kind === 'pie' ? Math.min(1, data.series.length) : data.series.length;
  const series = Array.from({ length: seriesCount }, (_, index) =>
    seriesXml(sheet.name, chart, layout, data, index),
  ).join('');
  const catId = 100000 + chartIndex * 10;
  const valId = catId + 1;

  let plot: string;
  if (chart.kind === 'pie') {
    plot = `<c:pieChart><c:varyColors val="1"/>${series}<c:firstSliceAng val="0"/></c:pieChart>`;
  } else if (chart.kind === 'line') {
    plot =
      '<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>' +
      series +
      `<c:marker val="1"/><c:axId val="${catId}"/><c:axId val="${valId}"/></c:lineChart>`;
  } else {
    plot =
      '<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/>' +
      `<c:varyColors val="0"/>${series}<c:gapWidth val="80"/>` +
      `<c:axId val="${catId}"/><c:axId val="${valId}"/></c:barChart>`;
  }

  let axes = '';
  if (chart.kind !== 'pie') {
    axes =
      `<c:catAx><c:axId val="${catId}"/><c:scaling><c:orientation val="minMax"/></c:scaling>` +
      '<c:delete val="0"/><c:axPos val="b"/><c:tickLblPos val="nextTo"/>' +
      `<c:crossAx val="${valId}"/><c:crosses val="autoZero"/><c:auto val="1"/>` +
      '<c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>' +
      `<c:valAx><c:axId val="${valId}"/><c:scaling><c:orientation val="minMax"/></c:scaling>` +
      '<c:delete val="0"/><c:axPos val="l"/><c:numFmt formatCode="General" sourceLinked="1"/>' +
      '<c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>' +
      `<c:crossAx val="${catId}"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`;
  }

  const legend =
    chart.kind === 'pie' || seriesCount > 1
      ? '<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>'
      : '';

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" ' +
    'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<c:chart>${chartTitleXml(chart.title)}` +
    `<c:plotArea><c:layout/>${plot}${axes}</c:plotArea>` +
    `${legend}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>` +
    '<c:extLst><c:ext uri="urn:hi:sheets:chart:v1">' +
    `<hi:sourceRange xmlns:hi="urn:hi:sheets:chart:v1" range="${escapeXml(chart.range.toUpperCase())}"/>` +
    '</c:ext></c:extLst></c:chartSpace>'
  );
}

export interface XlsxDrawingPart {
  /** 1-based drawing file number across the workbook. */
  drawingIndex: number;
  /** 1-based worksheet file number this drawing belongs to. */
  sheetIndex: number;
  drawingXml: string;
  drawingRelsXml: string;
  sheetRelsXml: string;
}

export interface XlsxChartParts {
  drawings: XlsxDrawingPart[];
  /** Chart XML strings in workbook chart file order (chart1.xml, ...). */
  charts: string[];
}

/** Build the chart, drawing and relationship parts for every sheet. */
export function buildChartParts(state: SheetDocumentState): XlsxChartParts {
  const workbook = normalizeSheetState(state);
  const charts: string[] = [];
  const drawings: XlsxDrawingPart[] = [];
  const relationshipHeader =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">';

  workbook.sheets.forEach((sheet, sheetArrayIndex) => {
    if (sheet.charts.length === 0) return;
    const built: string[] = [];
    for (const chart of sheet.charts) {
      const xml = buildChartXml(chart, workbook, sheet, charts.length + built.length);
      if (xml) built.push(xml);
    }
    if (built.length === 0) return;
    const firstChartNumber = charts.length + 1;
    charts.push(...built);
    const drawingIndex = drawings.length + 1;
    const sheetIndex = sheetArrayIndex + 1;

    const drawingRels = built
      .map(
        (_, index) =>
          `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${firstChartNumber + index}.xml"/>`,
      )
      .join('');

    const drawingXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" ' +
      'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
      built
        .map((_, index) => {
          const fromCol = 15;
          const fromRow = 2 + index * 18;
          const toCol = fromCol + 8;
          const toRow = fromRow + 16;
          return (
            '<xdr:twoCellAnchor editAs="oneCell">' +
            `<xdr:from><xdr:col>${fromCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${fromRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>` +
            `<xdr:to><xdr:col>${toCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${toRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>` +
            `<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${index + 2}" name="Chart ${index + 1}"/>` +
            '<xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>' +
            '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">' +
            '<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" ' +
            `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId${index + 1}"/>` +
            '</a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>'
          );
        })
        .join('') +
      '</xdr:wsDr>';

    const sheetRelsXml =
      relationshipHeader +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${drawingIndex}.xml"/>` +
      '</Relationships>';

    drawings.push({
      drawingIndex,
      sheetIndex,
      drawingXml,
      drawingRelsXml: relationshipHeader + drawingRels + '</Relationships>',
      sheetRelsXml,
    });
  });

  return { drawings, charts };
}

/** Content-type overrides for every drawing and chart part. */
export function chartContentTypeOverrides(drawingCount: number, chartCount: number): string {
  let xml = '';
  for (let index = 1; index <= drawingCount; index += 1) {
    xml += `<Override PartName="/xl/drawings/drawing${index}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`;
  }
  for (let index = 1; index <= chartCount; index += 1) {
    xml += `<Override PartName="/xl/charts/chart${index}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`;
  }
  return xml;
}
