// Reine Höhenfunktion der Spielwelt – keine Three.js-Abhängigkeit,
// damit Geländehöhe exakt für Mesh, Kollision und Platzierung identisch ist.
import { fbm, smoothstep } from './noise.js';

export const WORLD_SIZE = 1024;
export const WORLD_HALF = WORLD_SIZE / 2;
export const WATER_LEVEL = 0;

export const MOUNTAIN = { x: -280, z: -280, radius: 230 };
export const LAKE = { x: 260, z: 220, radius: 150 };
export const SPAWN = { x: 30, z: 90 };

function dist2(x, z, cx, cz) {
  const dx = x - cx;
  const dz = z - cz;
  return Math.sqrt(dx * dx + dz * dz);
}

export function heightAt(x, z) {
  const base = 4 + fbm(x * 0.004, z * 0.004, 4) * 7 + fbm(x * 0.02, z * 0.02, 2) * 1.5;

  const dm = dist2(x, z, MOUNTAIN.x, MOUNTAIN.z);
  const mountainMask = smoothstep(MOUNTAIN.radius, 30, dm);
  const mountain =
    mountainMask * (55 + fbm(x * 0.01, z * 0.01, 3) * 30) +
    mountainMask * mountainMask * 25;

  const dl = dist2(x, z, LAKE.x, LAKE.z);
  const lakeMask = smoothstep(LAKE.radius, 50, dl);
  const lakeBed = lakeMask * 16;

  return base + mountain - lakeBed;
}

export function slopeAt(x, z) {
  const e = 1.5;
  const dx = heightAt(x + e, z) - heightAt(x - e, z);
  const dz = heightAt(x, z + e) - heightAt(x, z - e);
  return Math.sqrt(dx * dx + dz * dz) / (2 * e);
}

export function isWater(x, z) {
  return heightAt(x, z) < WATER_LEVEL;
}
