import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeSteelBeam, STEEL_SECTIONS } from './structuralMath';

test('calculates simply-supported beam reactions and peak moment correctly', () => {
  const result = analyzeSteelBeam({
    spanM: 6,
    udlKnPerM: 20,
    pointLoadKn: 40,
    steelGradeMpa: 355,
    section: STEEL_SECTIONS[2], // IPE 360
    supportType: 'simply-supported',
  });
  // Ra = 20*6/2 + 40/2 = 80 kN
  assert.equal(result.reactionLeftKn, 80);
  assert.equal(result.reactionRightKn, 80);
  // Mmax = 20*36/8 + 40*6/4 = 90 + 60 = 150 kNm
  assert.equal(result.maxMomentKnm, 150);
  assert.equal(result.overallPass, true);
});

test('calculates cantilever beam tip load and fixed moment correctly', () => {
  const result = analyzeSteelBeam({
    spanM: 3,
    udlKnPerM: 10,
    pointLoadKn: 15,
    steelGradeMpa: 275,
    section: STEEL_SECTIONS[1], // IPE 300
    supportType: 'cantilever',
  });
  // Ra = 10*3 + 15 = 45 kN, Mmax = 10*9/2 + 15*3 = 90 kNm
  assert.equal(result.reactionLeftKn, 45);
  assert.equal(result.reactionRightKn, 0);
  assert.equal(result.maxMomentKnm, 90);
});

test('flags overload when section capacity is exceeded', () => {
  const result = analyzeSteelBeam({
    spanM: 10,
    udlKnPerM: 80,
    pointLoadKn: 100,
    steelGradeMpa: 275,
    section: STEEL_SECTIONS[0], // IPE 240
    supportType: 'simply-supported',
  });
  assert.equal(result.overallPass, false);
  assert.ok(result.bendingUtilization > 1);
});
