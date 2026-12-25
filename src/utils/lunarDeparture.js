import { clamp, flightPose } from './observatory.js';

// One reversible timeline. These intervals are scroll positions, not timers.
export function openingEase(start, end, value) {
  const t = clamp((value - start) / (end - start));
  return t * t * t * (t * (t * 6 - 15) + 10);
}
export function lunarDeparture(progress) {
  const p = clamp(progress);
  const landing = openingEase(.025, .43, p);
  const takeoff = openingEase(.55, 1, p);
  return {
    progress: p,
    logo: openingEase(0, .25, p),
    veil: .16 * (1 - openingEase(0, .29, p)),
    landing,
    takeoff,
    // The sun clears the horizon while the camera settles on the surface.
    dawn: openingEase(.17, .52, p),
    earth: 1 - openingEase(.54, .88, p),
    chrome: openingEase(.88, 1, p),
    cue: 1 - openingEase(.06, .18, p),
    landedCaption: openingEase(.32, .43, p) * (1 - openingEase(.51, .62, p)),
    takeoffCaption: openingEase(.59, .69, p) * (1 - openingEase(.87, 1, p)),
  };
}
export const LIFTOFF_GLANCE = 34;
export function departurePose(progress, compact = false) {
  const { landing, takeoff } = lunarDeparture(progress);
  const end = flightPose(0, compact);
  // Descend to eye height, settle, then climb into the exact flight origin.
  // On the way up the gaze drops to the ground falling away, and only then
  // lifts to the Earth: that is what makes the climb read as leaving.
  const glance = 16 * takeoff * takeoff * (1 - takeoff) * (1 - takeoff);
  return {
    position: [end.position[0], 2 + (1 - landing) * 24 + takeoff * (end.position[1] - 2), end.position[2]],
    target: [end.target[0], 31 - landing * 24 + takeoff * (end.target[1] - 7) - glance * LIFTOFF_GLANCE, end.target[2]],
  };
}
