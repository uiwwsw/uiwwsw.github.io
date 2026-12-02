import test from "node:test";
import assert from "node:assert/strict";
import {
  OPENING_SCREENS,
  createJourney,
  flightScreens,
  journeyAt,
  journeyLayout,
  journeyStage,
  readStage,
  screensAt,
  stepJourney,
} from "../src/utils/journeyTimeline.js";
import { SIGNAL_DISTANCE } from "../src/utils/secretSignal.js";
import { createLunarDetail } from "../src/utils/lunarDetail.js";

test("the track length follows the amount of writing but stays walkable", () => {
  assert.equal(flightScreens(1), 7);
  assert.equal(flightScreens(20), 11);
  assert.equal(flightScreens(500), 20);
  assert.equal(flightScreens(NaN), 7);
  const full = journeyLayout({ bands: 20 });
  assert.equal(full.total, full.opening + full.flight + full.arrival + full.signal);
  assert.equal(journeyLayout({ bands: 20, opening: false }).opening, 0);
});

test("scroll position maps to one place in the journey and back again", () => {
  const layout = journeyLayout({ bands: 20 });
  assert.deepEqual(journeyAt(layout, 0), { entry: 0, distance: 0 });
  assert.deepEqual(journeyAt(layout, -5), { entry: 0, distance: 0 });
  assert.deepEqual(journeyAt(layout, OPENING_SCREENS), { entry: 1, distance: 0 });
  assert.equal(journeyAt(layout, 1e6).distance, SIGNAL_DISTANCE);
  let previous = -1;
  for (let step = 0; step <= 200; step++) {
    const screens = (layout.total * step) / 200;
    const place = journeyAt(layout, screens);
    const order = place.entry + place.distance;
    assert.ok(order >= previous, "scrolling down never moves the traveller back");
    previous = order;
  }
  for (const place of [
    { entry: 0.4, distance: 0 },
    { entry: 1, distance: 0.37 },
    { entry: 1, distance: 1 },
    { entry: 1, distance: SIGNAL_DISTANCE },
  ]) {
    const back = journeyAt(layout, screensAt(layout, place));
    assert.ok(Math.abs(back.entry - place.entry) < 1e-9);
    assert.ok(Math.abs(back.distance - place.distance) < 1e-9);
  }
});

test("without an opening the page starts in flight", () => {
  const layout = journeyLayout({ bands: 20, opening: false });
  assert.deepEqual(journeyAt(layout, 0), { entry: 1, distance: 0 });
  assert.equal(createJourney(layout).entry, 1);
  assert.equal(screensAt(layout, { distance: 0.5 }), layout.flight / 2);
});

test("the scene eases toward the scroll position at any frame rate and never overshoots", () => {
  const layout = journeyLayout({ bands: 20 });
  const settle = (fps) => {
    const journey = createJourney(layout);
    stepJourney(journey, 0, 0);
    let peak = 0;
    for (let frame = 0; frame < fps; frame++) {
      stepJourney(journey, 6, 1 / fps);
      peak = Math.max(peak, journey.screens);
      assert.ok(journey.speed >= 0);
    }
    assert.ok(peak <= 6 + 1e-9, `${fps}fps overshoot`);
    return journey.screens;
  };
  const results = [30, 60, 120].map(settle);
  for (const value of results) assert.ok(Math.abs(value - 6) < 0.01);
  assert.ok(Math.max(...results) - Math.min(...results) < 0.005);
});

test("a jump lands at once and reports itself so the camera can cut", () => {
  const journey = createJourney(journeyLayout({ bands: 20 }));
  stepJourney(journey, 9, 1 / 60);
  assert.equal(journey.screens, 9, "the first frame is where the page already is");
  assert.equal(journey.jumped, true);
  stepJourney(journey, 9.5, 1 / 60);
  assert.equal(journey.jumped, false);
  assert.ok(journey.screens > 9 && journey.screens < 9.5);
  journey.immediate = true;
  stepJourney(journey, 2, 1 / 60);
  assert.equal(journey.screens, 2);
  assert.equal(journey.speed, 0);
  stepJourney(journey, 4, 1 / 60, true);
  assert.equal(journey.screens, 4, "reduced motion follows the page exactly");
});

test("React only hears about a handful of discrete facts", () => {
  const layout = journeyLayout({ bands: 20 });
  const at = (screens) => {
    const journey = createJourney(layout);
    stepJourney(journey, screens, 0, true);
    return readStage(journeyStage(journey));
  };
  assert.deepEqual(
    [at(0).opening, at(0).begun, at(0).exploring],
    [true, false, false],
  );
  assert.equal(at(layout.opening * 0.45).landed, true);
  const cruising = at(layout.opening + layout.flight / 2);
  assert.deepEqual(
    [cruising.opening, cruising.exploring, cruising.zone, cruising.approaching],
    [false, true, 1, false],
  );
  assert.equal(at(layout.opening + layout.flight).arrived, true);
  const end = at(layout.total);
  assert.deepEqual([end.approaching, end.focusing, end.found], [true, true, true]);
  const keys = new Set();
  const journey = createJourney(layout);
  for (let step = 0; step <= 4000; step++) {
    stepJourney(journey, (layout.total * step) / 4000, 0, true);
    keys.add(journeyStage(journey));
  }
  assert.ok(keys.size < 16, `a full trip re-renders ${keys.size} times at most`);
});

test("the lunar ground detail is deterministic, tileable and a valid normal map", () => {
  const a = createLunarDetail(64);
  const b = createLunarDetail(64);
  assert.equal(a.size, 64);
  assert.equal(a.data.length, 64 * 64 * 4);
  assert.deepEqual(a.data, b.data);
  assert.notDeepEqual(createLunarDetail(64, 7).data, a.data);
  let seam = 0;
  let inner = 0;
  const tone = (x, y) => a.data[(y * 64 + x) * 4 + 2];
  for (let y = 0; y < 64; y++) {
    seam += Math.abs(tone(0, y) - tone(63, y));
    inner += Math.abs(tone(31, y) - tone(32, y));
  }
  assert.ok(seam < inner * 3 + 64, "the texture repeats without a visible edge");
  let flat = 0;
  for (let i = 0; i < a.data.length; i += 4)
    if (Math.abs(a.data[i] - 128) < 3 && Math.abs(a.data[i + 1] - 128) < 3) flat++;
  assert.ok(flat < (64 * 64) * 0.9, "the surface actually has relief");
});
