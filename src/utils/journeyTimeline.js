import { clamp } from "./observatory.js";
import { SIGNAL_DISTANCE, signalStrength, earthFocusBlend } from "./secretSignal.js";
import { createScrollSmoothing, stepScrollSmoothing } from "./scrollSmoothing.js";
import { planStations, STATION_GAP } from "./depthBands.js";

// The page scrolls natively and is never held or moved for the visitor; the
// scene is a pure function of that position, followed with a little easing.
// Each change in the picture (sunrise on the Moon, daylight crossing the
// Earth, a group of stars) owns a stretch of the track instead of a stop.
// Lengths are in screens, so every viewport gets the same pacing.
export const DAWN_SCREENS = 2.3;
export const LIFTOFF_SCREENS = 1;
export const OPENING_SCREENS = DAWN_SCREENS + LIFTOFF_SCREENS;
export const RISE_SCREENS = 1.5;
export const HOP_SCREENS = 0.85;
// The open stretch before a station is long enough that flying through it
// is about as fast as flying through the station itself.
const HOP_LIMIT = 1.7;
const FIRST_HOP_LIMIT = 3.2;
export const APPROACH_SCREENS = 0.9;
export const ARRIVAL_SCREENS = 1.1;
export const SIGNAL_SCREENS = 1.5;
// How tightly the picture follows the page: about a tenth of a second behind,
// enough to round off wheel notches without trailing the scrollbar.
export const JOURNEY_RESPONSE = 18;
// Viewport heights of scrolling per screen of journey: the same wheel or
// swipe covers less of the trip, so stars pass less often.
export const SCROLL_PACE = 1.5;
// The landing is finished and the liftoff has not begun at this entry value.
export const LANDED_ENTRY = 0.55;
const RISE_DRIFT = 0.03;
export const STATION_MIN_SECONDS = 1.4;

const smooth = (t) => t * t * (3 - 2 * t);
const smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10);
export const bandScreens = (bands) =>
  clamp((Number.isFinite(bands) ? bands : 1) * 0.5, 4, 16) / Math.max(1, bands || 1);

export function journeyLayout({
  plan = planStations(1, 1),
  opening = true,
  rise = opening,
  signal = true,
} = {}) {
  const layout = {
    plan,
    dawn: opening ? DAWN_SCREENS : 0,
    liftoff: opening ? LIFTOFF_SCREENS : 0,
    opening: opening ? OPENING_SCREENS : 0,
    rise: rise ? RISE_SCREENS : 0,
    arrival: signal ? ARRIVAL_SCREENS : 0,
    signal: signal ? SIGNAL_SCREENS : 0,
    band: bandScreens(plan.bands.length),
    hop: HOP_SCREENS,
    stations: [],
  };
  layout.hop = clamp(STATION_GAP * layout.band, HOP_SCREENS, HOP_LIMIT);
  let at = layout.opening + layout.rise;
  layout.riseEnd = at;
  // The stars are one flowing curve through the stations: slower among the
  // titles, quicker across the open stretches, and never standing still.
  const knots = [[at, layout.rise ? RISE_DRIFT : 0]];
  for (const station of plan.stations) {
    const hop = at;
    // The way out from the Earth is as unhurried as the stations themselves.
    const pace = plan.unit > 0 ? layout.band / plan.unit : 0;
    at += station.index ? layout.hop
      : clamp((station.start - knots[0][1]) * pace * 1.4, layout.hop, FIRST_HOP_LIMIT);
    const arrive = at;
    at += layout.band * (station.last - station.first + 1);
    layout.stations.push({ index: station.index, hop, arrive, leave: at });
    knots.push([arrive, station.start], [at, station.end]);
  }
  at += APPROACH_SCREENS;
  knots.push([at, 1]);
  layout.path = flowingCurve(knots);
  layout.flightEnd = at;
  layout.flight = at - layout.opening;
  layout.total = at + layout.arrival + layout.signal;
  return layout;
}

// Monotone cubic through the knots: the speed never jumps and never reverses.
function flowingCurve(points) {
  const knots = points.filter((point, index) => !index || point[0] > points[index - 1][0] + 1e-9);
  const slopes = [];
  for (let index = 1; index < knots.length; index++)
    slopes.push((knots[index][1] - knots[index - 1][1]) / (knots[index][0] - knots[index - 1][0]));
  const tangents = knots.map((_, index) => {
    const before = slopes[index - 1];
    const after = slopes[index];
    // Leaving the lit Earth and reaching the planet both ease from rest.
    if (before === undefined || after === undefined) return 0;
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  });
  return { knots, tangents };
}
function flowingAt({ knots, tangents }, s) {
  let index = 1;
  while (index < knots.length - 1 && s > knots[index][0]) index++;
  const [x0, y0] = knots[index - 1];
  const [x1, y1] = knots[index];
  const width = x1 - x0;
  const t = clamp((s - x0) / width);
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * width * tangents[index - 1] +
    (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * width * tangents[index];
}

const flightDistance = (layout, s) => {
  if (s <= layout.opening) return 0;
  if (s >= layout.flightEnd) return 1;
  if (s < layout.riseEnd)
    return RISE_DRIFT * smooth(clamp((s - layout.opening) / layout.rise));
  return flowingAt(layout.path, s);
};

export function journeyAt(layout, screens) {
  const s = clamp(screens, 0, layout.total);
  let entry = 1;
  if (layout.opening && s < layout.opening)
    entry = s < layout.dawn
      ? (s / layout.dawn) * LANDED_ENTRY
      : LANDED_ENTRY + ((s - layout.dawn) / layout.liftoff) * (1 - LANDED_ENTRY);
  const start = layout.flightEnd + layout.arrival;
  let strength = layout.signal ? clamp((s - start) / layout.signal) : 0;
  // The last pixel of a page is not always reachable on phones.
  if (strength > 0.995) strength = 1;
  // Rounding in the track lengths must not start the close-up early.
  if (strength < 1e-9) strength = 0;
  return {
    entry,
    distance: flightDistance(layout, s) + strength * (SIGNAL_DISTANCE - 1),
  };
}

// What changes along the track besides the camera. All are 0..1 and reversible.
export function journeyLight(layout, screens) {
  const s = clamp(screens, 0, layout.total);
  const rise = layout.rise
    ? smooth(clamp((s - layout.opening - layout.rise * 0.08) / (layout.rise * 0.84)))
    : 1;
  const night = layout.signal
    ? smooth(clamp(
        (s - layout.flightEnd - layout.arrival * 0.12) /
          (layout.arrival * 0.88 + layout.signal * 0.1),
      ))
    : 0;
  return { rise, night };
}

// The station whose name is on screen: across the open stretch before it,
// and gone as its first titles appear, so the two never share the screen.
export function journeyCaption(layout, screens) {
  for (const station of layout.stations) {
    const from = station.hop + layout.hop * 0.12;
    if (screens < from || screens > station.arrive) continue;
    const start = layout.plan.stations[station.index].start;
    return flightDistance(layout, screens) < start - layout.plan.unit * 0.8
      ? station.index
      : -1;
  }
  return -1;
}

export function screensAt(layout, { entry = 1, distance = 0 } = {}) {
  if (layout.opening && entry < 1 && distance <= 0) {
    const e = clamp(entry);
    return e < LANDED_ENTRY
      ? (e / LANDED_ENTRY) * layout.dawn
      : layout.dawn + ((e - LANDED_ENTRY) / (1 - LANDED_ENTRY)) * layout.liftoff;
  }
  if (distance > 1 && layout.signal)
    return layout.flightEnd + layout.arrival + signalStrength(distance) * layout.signal;
  const wanted = clamp(distance);
  if (wanted <= 0) return layout.opening;
  // Distance never decreases along the track; find where it is first reached.
  let low = layout.opening;
  let high = layout.flightEnd;
  for (let step = 0; step < 40; step++) {
    const middle = (low + high) / 2;
    if (flightDistance(layout, middle) < wanted - 1e-9) low = middle;
    else high = middle;
  }
  return high;
}

export const createJourney = (layout = journeyLayout()) => ({
  layout,
  target: 0,
  screens: 0,
  entry: layout.opening ? 0 : 1,
  distance: 0,
  signal: 0,
  focus: 0,
  rise: layout.rise ? 0 : 1,
  night: 0,
  caption: -1,
  captionRemaining: 0,
  skipping: false,
  speed: 0,
  velocity: 0,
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
  const travelled = journey.distance;
  journey.screens = stepScrollSmoothing(
    journey.smoothing, journey.target, delta, jump, JOURNEY_RESPONSE,
  );
  journey.speed = delta > 0 && !jump ? (journey.screens - before) / delta : 0;
  const { entry, distance } = journeyAt(journey.layout, journey.screens);
  journey.entry = entry;
  journey.distance = distance;
  // How fast the camera itself is moving, for the rush between stations.
  journey.velocity = delta > 0 && !jump ? (distance - travelled) / delta : 0;
  journey.signal = journey.layout.signal ? signalStrength(distance) : 0;
  journey.focus = earthFocusBlend(journey.signal);
  const light = journeyLight(journey.layout, journey.screens);
  journey.rise = light.rise;
  journey.night = light.night;
  // When the scroll target is multiple bands ahead, wait for the camera to
  // catch up before starting another title or date. Never slow the journey.
  const lag = Math.abs(journey.target - journey.screens);
  journey.skipping = lag > journey.layout.band * (journey.skipping ? 0.2 : 2);
  const outside = journey.screens <= journey.layout.riseEnd || journey.screens >= journey.layout.flightEnd;
  journey.captionRemaining = jump || outside ? 0 : Math.max(0, journey.captionRemaining - delta);
  if (!journey.captionRemaining) {
    const station = journeyCaption(journey.layout, journey.screens);
    if (station !== journey.caption) {
      journey.caption = journey.skipping ? -1 : station;
      if (journey.caption >= 0) journey.captionRemaining = STATION_MIN_SECONDS;
    }
  }
  return journey;
}

// Only these facts reach React; everything else is sampled per frame.
export function journeyStage(journey) {
  const { layout } = journey;
  const progress = clamp(journey.distance);
  const first = layout.stations[0];
  return [
    journey.entry < 1 ? "o" : "f",
    journey.entry > 0.1 ? 1 : 0,
    first && journey.screens > first.hop + layout.hop * 0.1 ? 1 : 0,
    progress < 0.15 ? 0 : progress < 0.68 ? 1 : 2,
    journey.focus > 0.05 ? 1 : 0,
    journey.signal > 0 ? 1 : 0,
    journey.signal >= 1 ? 1 : 0,
    journey.entry > 0.36 && journey.entry < 0.61 ? 1 : 0,
    journey.screens > layout.flightEnd - APPROACH_SCREENS * 0.25 ? 1 : 0,
    layout.rise && journey.entry >= 1 && journey.screens < layout.opening + layout.rise ? 1 : 0,
    journey.caption,
  ].join(",");
}
export function readStage(key) {
  const part = key.split(",");
  return {
    opening: part[0] === "o",
    begun: part[1] === "1",
    exploring: part[2] === "1",
    zone: Number(part[3]),
    focusing: part[4] === "1",
    approaching: part[5] === "1",
    found: part[6] === "1",
    landed: part[7] === "1",
    arrived: part[8] === "1",
    rising: part[9] === "1",
    station: Number(part[10]),
  };
}
