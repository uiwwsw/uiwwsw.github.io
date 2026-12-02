import { clamp } from "./observatory.js";
import { SIGNAL_DISTANCE, signalStrength, earthFocusBlend } from "./secretSignal.js";
import { createScrollSmoothing, stepScrollSmoothing } from "./scrollSmoothing.js";

// The page scrolls natively; the scene is a pure function of that position.
// Lengths are in screens, so every viewport gets the same pacing.
export const OPENING_SCREENS = 3.4;
export const ARRIVAL_SCREENS = 0.7;
export const SIGNAL_SCREENS = 1.5;
export const SCREENS_PER_BAND = 0.55;
export const JOURNEY_RESPONSE = 14;
export const flightScreens = (bands) =>
  clamp((Number.isFinite(bands) ? bands : 1) * SCREENS_PER_BAND, 7, 20);

export function journeyLayout({ bands = 1, opening = true, signal = true } = {}) {
  const layout = {
    opening: opening ? OPENING_SCREENS : 0,
    flight: flightScreens(bands),
    arrival: signal ? ARRIVAL_SCREENS : 0,
    signal: signal ? SIGNAL_SCREENS : 0,
  };
  layout.total = layout.opening + layout.flight + layout.arrival + layout.signal;
  return layout;
}

export function journeyAt(layout, screens) {
  const s = clamp(screens, 0, layout.total);
  const entry = layout.opening ? clamp(s / layout.opening) : 1;
  const distance = clamp((s - layout.opening) / layout.flight);
  const start = layout.opening + layout.flight + layout.arrival;
  let strength = layout.signal ? clamp((s - start) / layout.signal) : 0;
  // The last pixel of a page is not always reachable on phones.
  if (strength > 0.995) strength = 1;
  return { entry, distance: distance + strength * (SIGNAL_DISTANCE - 1) };
}

export function screensAt(layout, { entry = 1, distance = 0 } = {}) {
  if (layout.opening && entry < 1 && distance <= 0)
    return clamp(entry) * layout.opening;
  if (distance <= 1 || !layout.signal)
    return layout.opening + clamp(distance) * layout.flight;
  return (
    layout.opening + layout.flight + layout.arrival +
    signalStrength(distance) * layout.signal
  );
}

export const createJourney = (layout = journeyLayout()) => ({
  layout,
  target: 0,
  screens: 0,
  entry: layout.opening ? 0 : 1,
  distance: 0,
  signal: 0,
  focus: 0,
  speed: 0,
  immediate: true,
  jumped: true,
  sceneDriven: false,
  smoothing: createScrollSmoothing(),
  present: null,
});

export function stepJourney(journey, target, delta, immediate = false) {
  const jump = immediate || journey.immediate;
  journey.immediate = false;
  journey.jumped = jump;
  journey.target = clamp(target, 0, journey.layout.total);
  const before = journey.screens;
  journey.screens = stepScrollSmoothing(
    journey.smoothing, journey.target, delta, jump, JOURNEY_RESPONSE,
  );
  journey.speed = delta > 0 && !jump ? (journey.screens - before) / delta : 0;
  const { entry, distance } = journeyAt(journey.layout, journey.screens);
  journey.entry = entry;
  journey.distance = distance;
  journey.signal = journey.layout.signal ? signalStrength(distance) : 0;
  journey.focus = earthFocusBlend(journey.signal);
  return journey;
}

// Only these facts reach React; everything else is sampled per frame.
export function journeyStage(journey) {
  const progress = clamp(journey.distance);
  return [
    journey.entry < 1 ? "o" : "f",
    journey.entry > 0.18 ? 1 : 0,
    progress > 0.12 ? 1 : 0,
    progress < 0.15 ? 0 : progress < 0.68 ? 1 : 2,
    journey.focus > 0.05 ? 1 : 0,
    journey.signal > 0 ? 1 : 0,
    journey.signal >= 1 ? 1 : 0,
    journey.entry > 0.34 && journey.entry < 0.6 ? 1 : 0,
    progress > 0.93 ? 1 : 0,
  ].join("");
}
export const readStage = (key) => ({
  opening: key[0] === "o",
  begun: key[1] === "1",
  exploring: key[2] === "1",
  zone: Number(key[3]),
  focusing: key[4] === "1",
  approaching: key[5] === "1",
  found: key[6] === "1",
  landed: key[7] === "1",
  arrived: key[8] === "1",
});
