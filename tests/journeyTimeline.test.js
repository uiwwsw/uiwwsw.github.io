import test from "node:test";
import assert from "node:assert/strict";
import {
  OPENING_SCREENS,
  createJourney,
  bandScreens,
  journeyLight,
  journeyCaption,
  journeyAt,
  journeyLayout,
  journeyStage,
  readStage,
  screensAt,
  stepJourney,
} from "../src/utils/journeyTimeline.js";
import { planStations } from "../src/utils/depthBands.js";
import { SIGNAL_DISTANCE } from "../src/utils/secretSignal.js";
import { createLunarDetail } from "../src/utils/lunarDetail.js";

const plan = planStations(65, 4);

test("the track length follows the amount of writing but stays walkable", () => {
  assert.equal(bandScreens(1), 4);
  assert.equal(bandScreens(20) * 20, 10);
  assert.equal(bandScreens(500) * 500, 16);
  assert.equal(bandScreens(NaN), 4);
  const full = journeyLayout({ plan });
  assert.equal(full.total, full.opening + full.flight + full.arrival + full.signal);
  assert.ok(full.total > 12 && full.total < 30);
  assert.equal(journeyLayout({ plan, opening: false }).opening, 0);
  assert.equal(journeyLayout({ plan, opening: false }).rise, 0);
  assert.ok(journeyLayout({ plan: planStations(1000, 1) }).total < 40);
});

test("the camera passes every station on the way and never stands still among the stars", () => {
  for (const capacity of [1, 4]) {
    const layout = journeyLayout({ plan: planStations(65, capacity) });
    const speed = (s) => (journeyAt(layout, s + 0.01).distance - journeyAt(layout, s - 0.01).distance) / 0.02;
    for (const station of layout.stations) {
      const planned = layout.plan.stations[station.index];
      assert.ok(Math.abs(journeyAt(layout, station.arrive).distance - planned.start) < 1e-9);
      assert.ok(Math.abs(journeyAt(layout, station.leave).distance - planned.end) < 1e-9);
      assert.ok(speed(station.arrive + layout.band * 0.2) > 0, "moving among the titles");
      assert.ok(speed((station.hop + station.arrive) / 2) > 0, "moving across the open stretch");
    }
  }
});

test("light changes while the camera holds still, and can be undone", () => {
  const layout = journeyLayout({ plan });
  assert.deepEqual(journeyLight(layout, 0), { rise: 0, night: 0 });
  assert.equal(journeyLight(layout, layout.opening).rise, 0);
  assert.equal(journeyLight(layout, layout.opening + layout.rise).rise, 1);
  assert.ok(journeyAt(layout, layout.opening + layout.rise).distance < 0.05, "the Earth lights up before the trip");
  assert.equal(journeyLight(layout, layout.flightEnd).night, 0);
  assert.equal(journeyLight(layout, layout.total).night, 1);
  let rise = 0;
  let night = 0;
  for (let step = 0; step <= 400; step++) {
    const light = journeyLight(layout, (layout.total * step) / 400);
    assert.ok(light.rise >= rise && light.night >= night);
    ({ rise, night } = light);
  }
  const still = journeyLayout({ plan, opening: false });
  assert.equal(journeyLight(still, 0).rise, 1, "reduced motion starts in daylight");
  assert.equal(journeyLight(journeyLayout({ plan, signal: false }), 99).night, 0);
});

test("each station is named once, on the way in", () => {
  const layout = journeyLayout({ plan });
  const seen = [];
  for (let step = 0; step <= 4000; step++) {
    const caption = journeyCaption(layout, (layout.total * step) / 4000);
    if (caption !== seen.at(-1)) seen.push(caption);
  }
  assert.deepEqual(seen, [-1, 0, -1, 1, -1, 2, -1, 3, -1, 4, -1]);
});

test("a quick station pass holds its date once and skips intermediate dates in both directions", () => {
  const layout = journeyLayout({ plan });
  const middle = index => (layout.stations[index].hop + layout.stations[index].arrive) / 2;
  for (const fps of [30, 60, 120]) {
    for (const [start, end] of [[0, 4], [4, 0]]) {
      const journey = createJourney(layout);
      const step = target => stepJourney(journey, target, 1 / fps);
      step(middle(start));
      assert.equal(journey.caption, start);
      for (let frame = 0; frame < 1.3 * fps; frame++)
        assert.equal(step(middle(end)).caption, start);
      for (let frame = 0; frame < 0.2 * fps; frame++) step(middle(end));
      assert.equal(journey.caption, end);
      for (let frame = 0; frame < 2 * fps; frame++) step(middle(end));
      assert.equal(journey.caption, end);
      for (let frame = 0; frame < 0.5 * fps; frame++) step(layout.stations[end].arrive);
      assert.equal(journey.caption, -1);
    }
  }
});

test("a long fling between reading positions never starts a passing date", () => {
  const layout = journeyLayout({ plan });
  for (const [start, end] of [[0, 4], [4, 0]]) {
    const journey = createJourney(layout);
    stepJourney(journey, layout.stations[start].arrive, 0);
    for (let frame = 0; frame < 90; frame++) {
      stepJourney(journey, layout.stations[end].arrive, 1 / 60);
      assert.equal(journey.caption, -1);
    }
    assert.equal(journey.skipping, false);
  }
});

test("scroll position maps to one place in the journey and back again", () => {
  const layout = journeyLayout({ plan });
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
    { entry: 1, distance: 0.02 },
    { entry: 1, distance: 0.37 },
    { entry: 1, distance: plan.bands[7].center },
    { entry: 1, distance: 1 },
    { entry: 1, distance: SIGNAL_DISTANCE },
  ]) {
    const back = journeyAt(layout, screensAt(layout, place));
    assert.ok(Math.abs(back.entry - place.entry) < 1e-9);
    assert.ok(Math.abs(back.distance - place.distance) < 1e-9);
  }
});

test("without an opening the page starts in flight", () => {
  const layout = journeyLayout({ plan, opening: false });
  assert.deepEqual(journeyAt(layout, 0), { entry: 1, distance: 0 });
  assert.equal(createJourney(layout).entry, 1);
  assert.equal(screensAt(layout, { distance: 0 }), 0);
  assert.ok(Math.abs(journeyAt(layout, screensAt(layout, { distance: 0.5 })).distance - 0.5) < 1e-9);
});

test("the scene eases toward the scroll position at any frame rate and never overshoots", () => {
  const layout = journeyLayout({ plan });
  const settle = (fps) => {
    const journey = createJourney(layout);
    stepJourney(journey, 0, 0);
    let peak = 0;
    for (let frame = 0; frame < fps * 5; frame++) {
      stepJourney(journey, 6, 1 / fps);
      peak = Math.max(peak, journey.screens);
      assert.ok(journey.speed >= 0);
    }
    assert.ok(peak <= 6 + 1e-9, `${fps}fps overshoot`);
    return journey.screens;
  };
  const results = [30, 60, 120].map(settle);
  for (const value of results) assert.ok(Math.abs(value - 6) < 0.01);
  assert.ok(Math.max(...results) - Math.min(...results) < 0.01);
});

test("a jump lands at once and reports itself so the camera can cut", () => {
  const journey = createJourney(journeyLayout({ plan }));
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
  const layout = journeyLayout({ plan });
  const at = (screens) => {
    const journey = createJourney(layout);
    stepJourney(journey, screens, 0, true);
    return readStage(journeyStage(journey));
  };
  assert.deepEqual(
    [at(0).opening, at(0).begun, at(0).exploring],
    [true, false, false],
  );
  assert.equal(at(layout.dawn * 0.8).landed, true);
  assert.equal(at(layout.opening + layout.rise / 2).rising, true);
  const cruising = at(layout.opening + layout.flight / 2);
  assert.deepEqual(
    [cruising.opening, cruising.exploring, cruising.zone, cruising.approaching, cruising.rising],
    [false, true, 1, false, false],
  );
  const third = layout.stations[2];
  assert.equal(at((third.hop + third.arrive) / 2).station, 2);
  assert.equal(at(third.arrive).station, -1, "the name is gone when the titles appear");
  assert.equal(at(layout.opening + layout.flight).arrived, true);
  const end = at(layout.total);
  assert.deepEqual([end.approaching, end.focusing, end.found], [true, true, true]);
  const keys = new Set();
  const journey = createJourney(layout);
  for (let step = 0; step <= 4000; step++) {
    stepJourney(journey, (layout.total * step) / 4000, 0, true);
    keys.add(journeyStage(journey));
  }
  assert.ok(keys.size < 30, `a full trip re-renders ${keys.size} times at most`);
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

test("scrolled at a steady pace the stars pass at a steady pace", () => {
  for (const capacity of [1, 4, 6]) {
    const layout = journeyLayout({ plan: planStations(65, capacity) });
    const from = layout.riseEnd;
    const steps = 3000;
    const moves = [];
    for (let step = 1; step <= steps; step++) {
      const a = from + ((layout.flightEnd - from) * (step - 1)) / steps;
      const b = from + ((layout.flightEnd - from) * step) / steps;
      moves.push(journeyAt(layout, b).distance - journeyAt(layout, a).distance);
    }
    const mean = moves.reduce((sum, move) => sum + move, 0) / steps;
    // Never backwards, never a sudden change of speed, never a rush.
    for (const move of moves) assert.ok(move >= 0);
    for (let step = 1; step < steps; step++)
      assert.ok(Math.abs(moves[step] - moves[step - 1]) < mean * 0.05);
    assert.ok(Math.max(...moves) < mean * 1.6, `capacity ${capacity} peak`);
    // Only the very start and end ease from rest.
    const middle = moves.slice(steps * 0.1, steps * 0.93);
    assert.ok(Math.min(...middle) > mean * 0.5, `capacity ${capacity} slowest`);
  }
});

test("the picture follows the page closely and settles without help", () => {
  const layout = journeyLayout({ plan: planStations(65, 4) });
  const journey = createJourney(layout);
  stepJourney(journey, layout.riseEnd, 0, true);
  // A steady scroll: the picture trails by a fixed, small amount.
  let target = layout.riseEnd;
  for (let frame = 0; frame < 240; frame++) {
    target += 2 / 60;
    stepJourney(journey, target, 1 / 60);
  }
  assert.ok(target - journey.screens < 0.45 && target - journey.screens > 0);
  assert.ok(Math.abs(journey.speed - 2) < 0.02);
  // The page stops: so does the picture, within half a second.
  for (let frame = 0; frame < 45; frame++) stepJourney(journey, target, 1 / 60);
  assert.ok(Math.abs(journey.screens - target) < 0.02);
});
