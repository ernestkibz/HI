import test from 'node:test';
import assert from 'node:assert/strict';
import { initialRenderState } from './renderDocument';
import {
  cameraBasis,
  clampCamera,
  orbitCamera,
  projectPoint,
  projectSphere,
  sanitizeMaterial,
  sceneSnapshot,
  shadeMaterial,
  sunVector,
  LIGHTING_MOODS,
} from './renderProEngine';

test('clampCamera normalizes yaw, pitch, distance and fov', () => {
  const camera = clampCamera({ yaw: -30, pitch: 200, distance: 1, fov: 200, target: { x: 0, y: 0, z: 0 } });
  assert.equal(camera.yaw, 330);
  assert.equal(camera.pitch, 82);
  assert.equal(camera.distance, 2.2);
  assert.equal(camera.fov, 80);
});

test('orbitCamera accumulates yaw and pitch and keeps distance positive', () => {
  const base = clampCamera({ yaw: 10, pitch: 20, distance: 5, fov: 42, target: { x: 0, y: 0.5, z: 0 } });
  const moved = orbitCamera(base, 15, -5, 0.5);
  assert.equal(moved.yaw, 25);
  assert.equal(moved.pitch, 15);
  assert.equal(moved.distance, 2.5);
});

test('cameraBasis produces an orthonormal oriented frame', () => {
  const basis = cameraBasis({ yaw: 30, pitch: 15, distance: 5, fov: 42, target: { x: 0, y: 0.5, z: 0 } });
  assert.ok(Math.abs(Math.hypot(basis.forward.x, basis.forward.y, basis.forward.z) - 1) < 1e-9);
  assert.ok(Math.abs(basis.forward.x * basis.right.x + basis.forward.y * basis.right.y + basis.forward.z * basis.right.z) < 1e-9);
  assert.ok(Math.abs(basis.right.x * basis.up.x + basis.right.y * basis.up.y + basis.right.z * basis.up.z) < 1e-9);
});

test('projectPoint maps the look-at target to the center of the viewport', () => {
  const camera = { yaw: 20, pitch: 10, distance: 6, fov: 42, target: { x: 1, y: 0.5, z: 0 } };
  const projected = projectPoint(camera.target, camera, 960, 600);
  assert.ok(Math.abs(projected.x - 480) < 1e-6);
  assert.ok(Math.abs(projected.y - 300) < 1e-6);
  assert.ok(projected.visible);
  assert.ok(projected.depth > 0);
});

test('projectSphere grows on screen as the camera approaches', () => {
  const sphere = initialRenderState.spheres[0];
  const near = projectSphere(sphere, { yaw: 0, pitch: 0, distance: 3, fov: 42, target: { x: sphere.x, y: sphere.y, z: sphere.z } }, 960, 600);
  const far = projectSphere(sphere, { yaw: 0, pitch: 0, distance: 12, fov: 42, target: { x: sphere.x, y: sphere.y, z: sphere.z } }, 960, 600);
  assert.ok(near.radius > far.radius);
  assert.ok(near.radius > 0 && far.radius > 0);
});

test('sunVector matches the elevation and azimuth ranges', () => {
  const noon = sunVector(0, 90);
  assert.ok(Math.abs(noon.y - 1) < 1e-9);
  const east = sunVector(90, 0);
  assert.ok(Math.abs(east.x - 1) < 1e-9);
  const south = sunVector(180, 0);
  assert.ok(Math.abs(south.z + 1) < 1e-9);
});

test('sanitizeMaterial keeps valid channels and clamps the controls', () => {
  assert.deepEqual(sanitizeMaterial('#ff8800', 2, -1), { color: '#ff8800', roughness: 1, metalness: 0 });
  assert.deepEqual(sanitizeMaterial('not-a-color', Number.NaN, Number.NaN), { color: '#8b95a5', roughness: 0.45, metalness: 0.05 });
});

test('shadeMaterial changes when lighting or material changes', () => {
  const material = sanitizeMaterial('#38bdf8', 0.2, 0.8);
  const sun = sunVector(315, 48);
  const day = shadeMaterial('#38bdf8', sun, sun, { azimuth: 315, elevation: 48, mood: 'Day' }, material);
  const blue = shadeMaterial('#38bdf8', sun, sun, { azimuth: 315, elevation: 48, mood: 'Blue Hour' }, material);
  assert.notEqual(day, blue);
  assert.match(day, /^rgb\(/);
});

test('lighting moods contain physical-looking presets', () => {
  assert.equal(LIGHTING_MOODS.Day.ambient > 0, true);
  assert.equal(LIGHTING_MOODS['Blue Hour'].tint[2] > LIGHTING_MOODS['Blue Hour'].tint[0], true);
  assert.equal(LIGHTING_MOODS['Golden Hour'].elevation < 30, true);
});

test('sceneSnapshot is deterministic and carries materials', () => {
  const camera = clampCamera({ yaw: 12, pitch: 15, distance: 7, fov: 42, target: { x: 0, y: 0.5, z: 0 } });
  const lighting = { azimuth: 315, elevation: 40, mood: 'Day' as const };
  const first = sceneSnapshot(initialRenderState, camera, lighting);
  const second = sceneSnapshot(initialRenderState, camera, lighting);
  assert.equal(first, second);
  const parsed = JSON.parse(first);
  assert.equal(parsed.spheres.length, initialRenderState.spheres.length);
  assert.ok(parsed.spheres[0].material.color);
});
