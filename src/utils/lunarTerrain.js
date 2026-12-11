import { seededRandom } from "./observatory.js";

export function createLunarCraters() {
  const random = seededRandom(1997);
  return Array.from({ length: 48 }, () => ({
    x: (random() - 0.5) * 200,
    z: random() * 170 - 72,
    radius: 3 + random() * 12,
  }));
}

// The plain beyond the landing site, out to the horizon: fewer, far larger
// and shallower bowls, as old impact basins are.
export function createLunarPlains() {
  const random = seededRandom(1972);
  const plains = [];
  while (plains.length < 64) {
    const x = (random() - 0.5) * 1040;
    const z = 30 + (random() - 0.5) * 1020;
    const radius = 16 + Math.pow(random(), 2.2) * 58;
    // A bowl's rim reaches half a radius past its edge; none may touch the site.
    const reach = radius * 1.5;
    if (Math.abs(x) < 102 + reach && z > -74 - reach && z < 100 + reach) continue;
    plains.push({ x, z, radius, relief: Math.min(1, 12 / radius) });
  }
  return plains;
}

// The same vertex budget reaches the horizon: the mesh keeps its spacing
// around the landing site and stretches further out, where it is far away.
export const LUNAR_REACH = [520, 510];
export function lunarGround(u, v) {
  return [130 * u + (LUNAR_REACH[0] - 130) * u ** 7, 30 + 110 * v + (LUNAR_REACH[1] - 110) * v ** 7];
}
// A small world: from the top of the climb the horizon sits visibly below eye
// level and bends. Measured from the point under the camera.
export const LUNAR_RADIUS = 1700;
export const lunarCurve = (x, z) => -(x * x + (z - 32) * (z - 32)) / (2 * LUNAR_RADIUS);

export function lunarHeight(x, z, craters, plains) {
  let h =
    Math.sin(x * 0.08 + z * 0.03) * 1.5 + Math.cos(z * 0.13 - x * 0.04) * 1.1;
  h +=
    Math.sin(x * 0.27 + z * 0.22) * 0.34 + Math.sin(x * 0.9 - z * 0.6) * 0.12;
  // An asymmetric left ridge gives the arriving floor a near/mid/far silhouette.
  // It is part of the same ground mesh, never another Moon layer.
  h += 5.2 * Math.exp(-Math.pow((x + 54) / 32, 2) - Math.pow((z + 44) / 22, 2));
  for (const crater of craters) {
    const d = Math.hypot(x - crater.x, z - crater.z) / crater.radius;
    if (d < 1.5)
      h +=
        (-Math.exp(-d * d * 3.8) * 0.42 +
          Math.exp(-Math.pow((d - 0.92) * 5.5, 2)) * 0.2) *
        crater.radius;
  }
  if (plains)
    for (const crater of plains) {
      const d = Math.hypot(x - crater.x, z - crater.z) / crater.radius;
      if (d < 1.5)
        h +=
          (-Math.exp(-d * d * 3.8) * 0.42 +
            Math.exp(-Math.pow((d - 0.92) * 5.5, 2)) * 0.2) *
          crater.radius * crater.relief;
    }
  return h - 10;
}

export const lunarSegments = (compact) => (compact ? [128, 104] : [220, 180]);

// How far the ground has dropped below the traveller, by flight distance.
// It is out of the frame well before the first stars are reached.
export const LUNAR_FALLOFF = 0.03;
export function lunarFalloff(distance) {
  const t = Math.min(1, Math.max(0, distance / LUNAR_FALLOFF));
  return { drop: 110 * t * t, visible: t < 1 };
}
