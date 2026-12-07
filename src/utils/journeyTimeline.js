import { clamp } from "./observatory.js";
import { SIGNAL_DISTANCE, signalStrength, earthFocusBlend } from "./secretSignal.js";
import { createScrollSmoothing, stepScrollSmoothing } from "./scrollSmoothing.js";
import { planStations, STATION_GAP } from "./depthBands.js";

// The page scrolls natively; the scene is a pure function of that position.
// It is staged rather than linear: the camera rests while something in the
// picture changes (sunrise on the Moon, daylight crossing the Earth, a group
// of stars lighting up), then moves on quickly to the next rest.
// Lengths are in screens, so every viewport gets the same pacing.
export const DAWN_SCREENS = 2.3;
export const LIFTOFF_SCREENS = 1;
export const OPENING_SCREENS = DAWN_SCREENS + LIFTOFF_SCREENS;
export const RISE_SCREENS = 1.5;
export const HOP_SCREENS = 0.85;
// The open stretch before a station is long enough that flying through it
// is about as fast as flying through the station itself.
const HOP_LIMIT = 1.7;
export const APPROACH_SCREENS = 0.9;
export const ARRIVAL_SCREENS = 1.1;
export const SIGNAL_SCREENS = 1.5;
export const JOURNEY_RESPONSE = 14;
// Viewport heights of scrolling per screen of journey: the same wheel or
// swipe covers less of the trip, so stars pass less often.
export const SCROLL_PACE = 1.5;
// The picture never runs faster than this (screens per second) while the
// visitor scrolls, so a hard throw still plays each change out.
export const MAX_SPEED = 5.5;
// The sunrise, the lit Earth and the arrival play out no faster than this.
export const SCENE_SPEED = 2.6;
// Moving fast the camera follows loosely and coasts to a stop; moving
// slowly it follows tightly so careful scrolling stays exact.
const LOOSE_RESPONSE = 4.5;
// Screens per second, per second: how quickly the camera may pick up speed.
const PICKUP = 14;
// Screens per second at which the per-band rests start and finish melting
// into one even drift through a station.
const DRIFT_FROM = 1.1;
const DRIFT_FULL = 3;
// The landing is finished and the liftoff has not begun at this entry value.
export const LANDED_ENTRY = 0.55;
const RISE_DRIFT = 0.03;
// Share of a band's scroll spent resting on it before gliding to the next.
const BAND_REST = 0.45;
const MIN_REST_BAND = 0.4;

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
    segments: [],
    stations: [],
    // Where a single scroll gesture is held: the end of the big changes and
    // the start of each station, where the time written on screen changes.
    gates: [],
  };
  if (layout.dawn) layout.gates.push(layout.dawn);
  layout.hop = clamp(STATION_GAP * layout.band, HOP_SCREENS, HOP_LIMIT);
  let at = layout.opening;
  let distance = 0;
  const add = (length, to, ease) => {
    if (length <= 0) return;
    layout.segments.push({ from: at, to: at + length, d0: distance, d1: to, ease });
    at += length;
    distance = to;
  };
  if (layout.rise) {
    add(layout.rise, RISE_DRIFT, smooth);
    layout.gates.push(at);
  }
  // Flown through quickly, the stars are one flowing curve through the
  // stations instead of a run and a rest at each.
  const knots = [[at, distance]];
  for (const station of plan.stations) {
    const hop = at;
    // Each new stretch of time gets the same pause as the first one: the
    // gesture is held where its name is about to come up.
    if (!(layout.gates.at(-1) > hop - 0.3)) layout.gates.push(hop);
    add(layout.hop, station.start, smoother);
    const arrive = at;
    // Narrow screens show one title at a time, so a station holds many short
    // bands. Stopping at each would stutter; drift through them evenly instead.
    const rest = layout.band < MIN_REST_BAND ? 0 : BAND_REST;
    for (let index = station.first; index <= station.last; index++) {
      add(layout.band * rest, plan.bands[index].center, null);
      const next = plan.bands[Math.min(index + 1, station.last)].center;
      add(layout.band * (1 - rest), next, rest ? smooth : null);
    }
    layout.stations.push({ index: station.index, hop, arrive, leave: at });
    knots.push([arrive, station.start], [at, station.end]);
  }
  add(APPROACH_SCREENS, 1, smoother);
  knots.push([at, 1]);
  layout.even = flowingCurve(knots);
  layout.flightEnd = at;
  layout.gates.push(at);
  if (layout.arrival) layout.gates.push(at + layout.arrival);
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
    if (before === undefined) return after ?? 0;
    if (after === undefined) return before;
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

function segmentAt(segments, s) {
  let low = 0;
  let high = segments.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (s > segments[middle].to) low = middle + 1;
    else high = middle;
  }
  return segments[low];
}
const flightDistance = (layout, s, drift = 0) => {
  if (s <= layout.opening || !layout.segments.length) return 0;
  if (s >= layout.flightEnd) return 1;
  const segment = segmentAt(layout.segments, s);
  const t = clamp((s - segment.from) / (segment.to - segment.from));
  const staged = segment.d0 + (segment.d1 - segment.d0) * (segment.ease ? segment.ease(t) : t);
  if (drift <= 0) return staged;
  const { knots } = layout.even;
  if (knots.length < 2 || s <= knots[0][0]) return staged;
  return staged + (flowingAt(layout.even, s) - staged) * drift;
};

export function journeyAt(layout, screens, drift = 0) {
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
    distance: flightDistance(layout, s, drift) + strength * (SIGNAL_DISTANCE - 1),
  };
}

// What changes while the camera rests. All are 0..1 and reversible.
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
  speed: 0,
  velocity: 0,
  drift: 0,
  immediate: true,
  jumped: true,
  sceneDriven: false,
  smoothing: createScrollSmoothing(),
  present: null,
});

export function stepJourney(journey, target, delta, immediate = false, maxSpeed = Infinity) {
  const jump = immediate || journey.immediate;
  journey.immediate = false;
  journey.jumped = jump;
  journey.target = clamp(target, 0, journey.layout.total);
  const before = journey.screens;
  const travelled = journey.distance;
  const pace = Math.abs(journey.speed);
  const response = JOURNEY_RESPONSE +
    (LOOSE_RESPONSE - JOURNEY_RESPONSE) * smooth(clamp((pace - 0.8) / 3));
  journey.screens = stepScrollSmoothing(
    journey.smoothing, journey.target, delta, jump, response,
  );
  const { layout } = journey;
  const amongStars = before >= layout.opening + layout.rise && before < layout.flightEnd;
  const limit = Math.min(
    maxSpeed, amongStars ? Infinity : SCENE_SPEED,
    Number.isFinite(maxSpeed) ? pace + PICKUP * delta : Infinity,
  );
  const most = limit * delta;
  if (!jump && Math.abs(journey.screens - before) > most) {
    const way = Math.sign(journey.screens - before);
    journey.screens = journey.smoothing.value = before + way * most;
    journey.smoothing.velocity = way * limit;
  }
  journey.speed = delta > 0 && !jump ? (journey.screens - before) / delta : 0;
  const wanted = smooth(clamp((Math.abs(journey.speed) - DRIFT_FROM) / (DRIFT_FULL - DRIFT_FROM)));
  journey.drift = jump ? 0
    : journey.drift + (wanted - journey.drift) * (1 - Math.exp(-Math.max(0, delta) * 5));
  if (journey.drift < 0.001) journey.drift = 0;
  const { entry, distance } = journeyAt(journey.layout, journey.screens, journey.drift);
  journey.entry = entry;
  journey.distance = distance;
  // How fast the camera itself is moving, for the rush between stations.
  journey.velocity = delta > 0 && !jump ? (distance - travelled) / delta : 0;
  journey.signal = journey.layout.signal ? signalStrength(distance) : 0;
  journey.focus = earthFocusBlend(journey.signal);
  const light = journeyLight(journey.layout, journey.screens);
  journey.rise = light.rise;
  journey.night = light.night;
  journey.caption = journeyCaption(journey.layout, journey.screens);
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
