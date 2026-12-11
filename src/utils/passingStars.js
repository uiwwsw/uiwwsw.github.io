import { seededRandom } from "./observatory.js";

// Small lights between the Moon and the Earth that the traveller overtakes.
// They sit in a box that follows the camera and slide back through it as the
// journey advances, so how fast they pass is how fast the page is scrolled.
export const PASSING_DEPTH = 150;
export const PASSING_AHEAD = 0.86;
// World units the field slides for the whole trip, a few times the real
// distance flown: near lights cross the frame while far ones barely move.
export const PASSING_TRAVEL = 520;
export const passingBudget = (compact) => (compact ? 200 : 400);
// Real star colours, hot to cool. Most are white; a few are plainly tinted.
const CLASSES = [
  [0.62, 0.74, 1.0],
  [0.8, 0.87, 1.0],
  [1.0, 0.98, 0.94],
  [1.0, 0.9, 0.7],
  [1.0, 0.74, 0.5],
  [1.0, 0.6, 0.42],
];

export function createPassingStars(compact, visitSeed = 0) {
  const random = seededRandom(0x9a55 ^ visitSeed);
  const count = passingBudget(compact);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    // Nothing on the line of flight itself: the way ahead stays open.
    const angle = random() * Math.PI * 2;
    const radius = 5 + Math.pow(random(), 0.7) * (compact ? 44 : 66);
    positions.set(
      [Math.cos(angle) * radius, Math.sin(angle) * radius * 0.62, random() * PASSING_DEPTH],
      i * 3,
    );
    const kind = random();
    colors.set(CLASSES[kind < 0.08 ? 0 : kind < 0.3 ? 1 : kind < 0.66 ? 2 : kind < 0.84 ? 3 : kind < 0.95 ? 4 : 5], i * 3);
    sizes[i] = 0.7 + Math.pow(random(), 3) * 1.5;
    phases[i] = random() * Math.PI * 2;
  }
  return { positions, colors, sizes, phases };
}

// Where a light sits along the line of flight, relative to the camera
// (negative is ahead), after the field has slid by `travel`.
export function passingDepth(z, travel) {
  const wrapped = (((z + travel) % PASSING_DEPTH) + PASSING_DEPTH) % PASSING_DEPTH;
  return wrapped - PASSING_DEPTH * PASSING_AHEAD;
}
