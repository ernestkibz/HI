import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createDiagramDocument,
  createDiagramPdf,
  createEdge,
  createNode,
  edgeGeometry,
  exportDiagramSvg,
  importDrawioXml,
  importMermaidFlowchart,
  normaliseDiagram,
  parseDiagramJson,
  serializeDiagram,
  shapePath,
  type DiagramNodeKind,
} from '../src/lib/office-diagrams.ts';

test('new diagrams start with an editable page', () => {
  const document = createDiagramDocument('Architecture');
  assert.equal(document.version, 1);
  assert.equal(document.title, 'Architecture');
  assert.equal(document.pages.length, 1);
  assert.equal(document.pages[0].nodes.length, 0);
  assert.equal(document.pages[0].edges.length, 0);
});

test('diagram JSON round-trips node positions, labels and connectors', () => {
  const document = createDiagramDocument('Round trip');
  const process = createNode('rectangle', 80, 60, 'Process');
  const decision = createNode('diamond', 360, 60, 'Approved?');
  document.pages[0].nodes.push(process, decision);
  document.pages[0].edges.push(createEdge(process.id, decision.id, 'review'));
  const restored = parseDiagramJson(serializeDiagram(document));
  assert.equal(restored.pages[0].nodes.length, 2);
  assert.equal(restored.pages[0].nodes[0].x, 80);
  assert.equal(restored.pages[0].nodes[1].label, 'Approved?');
  assert.equal(restored.pages[0].edges[0].from, process.id);
  assert.equal(restored.pages[0].edges[0].label, 'review');
});

test('normalisation rejects missing endpoints and malformed documents', () => {
  const document = normaliseDiagram({
    title: 'Normalised',
    pages: [
      {
        name: 'Only page',
        nodes: [{ id: 'a', kind: 'diamond', x: 10, y: 20, width: 100, height: 80, label: 'A' }],
        edges: [
          { from: 'a', to: 'missing' },
          { from: 'a', to: 'a', label: 'self' },
        ],
      },
    ],
    activePage: 99,
  });
  assert.equal(document.activePage, 0);
  assert.equal(document.pages[0].edges.length, 1);
  assert.equal(document.pages[0].edges[0].label, 'self');
  assert.equal(document.pages[0].nodes[0].fill, '#e8f1ff');
  assert.throws(() => normaliseDiagram({}), /needs at least one page/);
});

test('orthogonal connectors expose routed points and SVG renders shapes, labels and arrowheads', () => {
  const document = createDiagramDocument('Rendered <diagram>');
  const start = createNode('terminator', 60, 120, 'Start & go');
  const end = createNode('terminator', 380, 240, 'End');
  document.pages[0].nodes.push(start, end);
  const edge = createEdge(start.id, end.id);
  document.pages[0].edges.push(edge);
  const geometry = edgeGeometry(edge, document.pages[0].nodes);
  assert.ok(geometry);
  assert.ok(geometry.points.length >= 3);
  const svg = exportDiagramSvg(document);
  assert.ok(svg.startsWith('<?xml version="1.0"'));
  assert.ok(svg.includes('Start &amp; go'));
  assert.ok(svg.includes('hi-arrow-filled'));
  assert.ok(svg.includes('data-edge-id'));
  assert.ok(svg.includes('Rendered &lt;diagram&gt;'));
});

test('curved connectors use cubic paths and every shape kind has drawable geometry', () => {
  const kinds: DiagramNodeKind[] = [
    'rectangle',
    'rounded',
    'ellipse',
    'diamond',
    'triangle',
    'parallelogram',
    'cylinder',
    'cloud',
    'document',
    'manual-input',
    'terminator',
    'gateway',
    'task',
    'class',
    'actor',
    'server',
    'router',
    'workstation',
    'note',
    'text',
  ];
  for (const kind of kinds) {
    assert.equal(typeof shapePath(kind, 120, 80), 'string');
    if (kind !== 'text') assert.ok(shapePath(kind, 120, 80).length > 0);
  }
  const document = createDiagramDocument('Curved');
  const a = createNode('rectangle', 40, 40, 'A');
  const b = createNode('ellipse', 400, 40, 'B');
  document.pages[0].nodes.push(a, b);
  const edge = createEdge(a.id, b.id);
  edge.routing = 'curved';
  document.pages[0].edges.push(edge);
  const geometry = edgeGeometry(edge, document.pages[0].nodes);
  assert.ok(geometry?.d.includes(' C '));
});

test('draw.io import maps standard flowchart shapes and connectors', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<mxfile><diagram name="Flow"><mxGraphModel><root>
  <mxCell id="0"/>
  <mxCell id="1" parent="0"/>
  <mxCell id="start" value="Start" style="ellipse;whiteSpace=wrap;html=1;" vertex="1" parent="1">
    <mxGeometry x="40" y="60" width="140" height="60" as="geometry"/>
  </mxCell>
  <mxCell id="check" value="&lt;b&gt;Approved?&lt;/b&gt;" style="rhombus;whiteSpace=wrap;" vertex="1" parent="1">
    <mxGeometry x="320" y="40" width="120" height="100" as="geometry"/>
  </mxCell>
  <mxCell id="end" value="Done" style="rounded=1;" vertex="1" parent="1">
    <mxGeometry x="600" y="60" width="140" height="60" as="geometry"/>
  </mxCell>
  <mxCell id="e1" value="yes" style="edgeStyle=orthogonalEdgeStyle;endArrow=block;" edge="1" parent="1" source="start" target="check"/>
  <mxCell id="e2" value="" style="endArrow=open;" edge="1" parent="1" source="check" target="end"/>
</root></mxGraphModel></diagram></mxfile>`;
  const document = importDrawioXml(xml);
  assert.equal(document.pages[0].nodes.length, 3);
  assert.equal(document.pages[0].nodes[0].kind, 'ellipse');
  assert.equal(document.pages[0].nodes[1].kind, 'diamond');
  assert.equal(document.pages[0].nodes[1].label, 'Approved?');
  assert.equal(document.pages[0].nodes[2].kind, 'rounded');
  assert.equal(document.pages[0].nodes[0].x, 40);
  assert.equal(document.pages[0].nodes[0].width, 140);
  assert.equal(document.pages[0].edges.length, 2);
  assert.equal(document.pages[0].edges[0].label, 'yes');
  assert.equal(document.pages[0].edges[1].endArrow, 'open');
});

test('Mermaid flowchart import builds nodes, edges and arrow labels', () => {
  const source = `flowchart TD
  A[Start] --> B{Approved?}
  B -->|Yes| C[Publish]
  B -->|No| D[Revise]
  C --> E((Done))`;
  const document = importMermaidFlowchart(source);
  const page = document.pages[0];
  assert.equal(page.nodes.length, 5);
  assert.equal(page.edges.length, 4);
  const approved = page.nodes.find((node) => node.label === 'Approved?');
  assert.equal(approved?.kind, 'diamond');
  assert.ok(page.nodes.some((node) => node.kind === 'ellipse' && node.label === 'Done'));
  assert.ok(page.edges.some((edge) => edge.label === 'Yes'));
  assert.ok(page.edges.some((edge) => edge.label === 'No'));
  assert.notEqual(page.nodes.find((node) => node.label === 'Start')?.x, page.nodes.find((node) => node.label === 'Publish')?.x);
});

test('PDF export embeds a rendered PNG as a single-page PDF', async () => {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  );
  const pdf = await createDiagramPdf(png, 640, 480, 'Test diagram');
  assert.equal(Buffer.from(pdf.slice(0, 5)).toString('ascii'), '%PDF-');
  assert.ok(pdf.length > 400);
});
