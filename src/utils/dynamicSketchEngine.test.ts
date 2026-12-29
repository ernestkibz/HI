import test from 'node:test';
import assert from 'node:assert/strict';
import {
  predictWriterContinuation,
  predictClinicalSoapContinuation,
  predictCodeGhostLine,
  computeVectorDynamicSketch,
  computeCadDynamicSketch,
  computeStructDynamicGhost,
  computeSheetsGhostForecast,
  predictSlideGhostBullet,
} from './dynamicSketchEngine';

test('predictWriterContinuation adapts to document keywords', () => {
  const audit = predictWriterContinuation('Non-conformance escalation audit log', 'SOP');
  const sla = predictWriterContinuation('Rolling uptime SLA telemetry target', 'Spec');
  assert.notEqual(audit.ghostText, sla.ghostText);
  assert.ok(audit.alternates.length >= 2);
});

test('predictClinicalSoapContinuation adapts to presenting complaint', () => {
  const cardiac = predictClinicalSoapContinuation('Exertional chest pressure', 'Chest tightness');
  const ortho = predictClinicalSoapContinuation('Week 6 ACL follow-up', 'Post-op knee');
  assert.ok(cardiac.ghostText.toLowerCase().includes('troponin'));
  assert.ok(ortho.ghostText.toLowerCase().includes('quadriceps'));
});

test('predictCodeGhostLine responds to file content', () => {
  const buf = predictCodeGhostLine('telemetry.ts', 'this.buffer.push(sample);');
  const auth = predictCodeGhostLine('auth.ts', 'verify jwt token');
  assert.ok(buf.ghostText.includes('MAX_BATCH_SIZE'));
  assert.ok(auth.ghostText.includes('timingSafeEqual'));
});

test('computeVectorDynamicSketch recomputes center & golden radius when nodes move', () => {
  const s1 = computeVectorDynamicSketch([
    { id: 'n1', x: 100, y: 100, cx1: 80, cy1: 120, cx2: 120, cy2: 80 },
    { id: 'n2', x: 200, y: 200, cx1: 180, cy1: 220, cx2: 220, cy2: 180 },
  ]);
  const s2 = computeVectorDynamicSketch([
    { id: 'n1', x: 100, y: 100, cx1: 80, cy1: 120, cx2: 120, cy2: 80 },
    { id: 'n2', x: 400, y: 300, cx1: 360, cy1: 320, cx2: 440, cy2: 280 },
  ]);
  assert.ok(s2.phiRadius > s1.phiRadius);
  assert.ok(s2.centerX > s1.centerX);
});

test('computeCadDynamicSketch generates closing ghost vector from last line', () => {
  const sk = computeCadDynamicSketch([
    { id: '1', type: 'line', layer: 'A-WALL', x1: 100, y1: 100, x2: 300, y2: 100 },
    { id: '2', type: 'line', layer: 'A-WALL', x1: 300, y1: 100, x2: 300, y2: 260 },
  ]);
  assert.ok(sk.closingLine);
  assert.equal(sk.closingLine?.x2, 100);
  assert.equal(sk.closingLine?.y2, 100);
});

test('computeStructDynamicGhost adapts recommendation to load magnitude', () => {
  const light = computeStructDynamicGhost(4.5, 10, 10, 'ipe360', 355);
  const heavy = computeStructDynamicGhost(10.0, 60, 80, 'ipe200', 355);
  assert.ok(light.massSavingsPct >= 0);
  assert.ok(heavy.samples.length > 0);
  assert.notEqual(light.recommendedSectionId, heavy.recommendedSectionId);
});

test('computeSheetsGhostForecast and predictSlideGhostBullet produce valid outputs', () => {
  const fc = computeSheetsGhostForecast([100, 120, 140]);
  assert.deepEqual(fc, [160, 180, 200]);
  const sl = predictSlideGhostBullet('Q4 Board Revenue', ['Margin expansion']);
  assert.ok(sl.ghostText.length > 20);
});
