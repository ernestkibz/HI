import test from 'node:test';
import assert from 'node:assert/strict';
import {
  angleWithinSweep,
  distance,
  normalizeAngle,
  pointToSegmentDistance,
  polygonArea,
  segmentIntersection,
} from './cadGeometry';

test('segmentIntersection finds a crossing and ignores misses and parallels', () => {
  const crossing = segmentIntersection({ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 10, y: 0 });
  assert.deepEqual(crossing, { x: 5, y: 5 });
  assert.equal(
    segmentIntersection({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 5 }, { x: 10, y: 5 }),
    null,
  );
  assert.equal(
    segmentIntersection({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }, { x: 1, y: 2 }),
    null,
  );
});

test('pointToSegmentDistance clamps to the segment ends', () => {
  assert.equal(pointToSegmentDistance({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 }), 3);
  assert.equal(pointToSegmentDistance({ x: -5, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 }), 5);
  assert.equal(distance({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
});

test('polygonArea uses the shoelace formula', () => {
  const square = [
    { x: 0, y: 0 },
    { x: 4, y: 0 },
    { x: 4, y: 4 },
    { x: 0, y: 4 },
  ];
  assert.equal(Math.abs(polygonArea(square)), 16);
  assert.equal(polygonArea([{ x: 0, y: 0 }, { x: 1, y: 1 }]), 0);
});

test('angle sweep helpers wrap around 360 degrees', () => {
  assert.equal(normalizeAngle(-90), 270);
  assert.equal(normalizeAngle(450), 90);
  assert.equal(angleWithinSweep(350, 300, 30), true);
  assert.equal(angleWithinSweep(180, 300, 30), false);
});
