import test from "node:test";
import assert from "node:assert/strict";
import {
  signalStrength,
  signalFlightPose,
  SIGNAL_DISTANCE,
  EARTH_FOCUS_ALTITUDE,
  earthFocusBlend,
  earthFocusFov,
} from "../src/utils/secretSignal.js";
import {
  earthPosition,
  EARTH_RADIUS,
  flightPose,
} from "../src/utils/observatory.js";
import {
  journeyAt,
  journeyLayout,
  screensAt,
} from "../src/utils/journeyTimeline.js";

test("the signal stays hidden through the flight and the arrival hold, then follows the scroll", () => {
  for (const distance of [0, 0.5, 0.99, 1])
    assert.equal(signalStrength(distance), 0);
  assert.equal(signalStrength(SIGNAL_DISTANCE), 1);
  const layout = journeyLayout({ bands: 20 });
  const arrival = layout.opening + layout.flight;
  assert.equal(signalStrength(journeyAt(layout, arrival).distance), 0);
  assert.equal(
    signalStrength(journeyAt(layout, arrival + layout.arrival).distance),
    0,
    "arriving at Earth is a place to rest before anything else appears",
  );
  let previous = 0;
  for (let step = 1; step <= 20; step++) {
    const screens = arrival + layout.arrival + (layout.signal * step) / 20;
    const strength = signalStrength(journeyAt(layout, screens).distance);
    assert.ok(strength > previous || strength === 1);
    previous = strength;
  }
  assert.equal(previous, 1);
  assert.equal(journeyAt(layout, layout.total).distance, SIGNAL_DISTANCE);
});

test("the signal is reversible and absent where it was not asked for", () => {
  const layout = journeyLayout({ bands: 20 });
  const found = screensAt(layout, { distance: SIGNAL_DISTANCE });
  assert.equal(found, layout.total);
  const back = journeyAt(layout, found - layout.signal / 2).distance;
  assert.ok(signalStrength(back) > 0 && signalStrength(back) < 1);
  assert.ok(signalStrength(journeyAt(layout, found - layout.signal).distance) < 1e-9);
  const plain = journeyLayout({ bands: 20, signal: false });
  assert.equal(plain.signal + plain.arrival, 0);
  assert.equal(journeyAt(plain, plain.total).distance, 1);
});

test("the extra approach preserves the main route and stays safely outside Earth", () => {
  for (const compact of [false, true]) {
    for (let step = 0; step <= 10; step++) {
      const progress = step / 10;
      assert.deepEqual(
        signalFlightPose(progress, 0, compact),
        flightPose(progress, compact),
      );
      const { position, target } = signalFlightPose(1, progress, compact);
      const earth = earthPosition(compact);
      assert.ok([...position, ...target].every(Number.isFinite));
      assert.ok(
        Math.hypot(...position.map((value, i) => value - earth[i])) >
          EARTH_RADIUS + EARTH_FOCUS_ALTITUDE - 1e-10,
      );
      if (progress === 1) {
        const separation = Math.hypot(
          ...position.map((value, i) => value - earth[i]),
        );
        assert.ok(
          Math.abs(separation - (EARTH_RADIUS + EARTH_FOCUS_ALTITUDE)) < 1e-10,
        );
        assert.ok(
          Math.abs(
            Math.hypot(...target.map((value, i) => value - earth[i])) -
              EARTH_RADIUS,
          ) < 1e-10,
        );
      }
    }
  }
});

test("Earth-only presentation engages only beyond normal flight and reverses continuously", () => {
  assert.equal(earthFocusBlend(0), 0);
  assert.equal(earthFocusBlend(0.24), 1);
  assert.equal(earthFocusBlend(1), 1);
  for (const compact of [false, true]) {
    assert.equal(earthFocusFov(0, compact), compact ? 58 : 46);
    assert.equal(earthFocusFov(1, compact), compact ? 38 : 32);
    const initial = flightPose(1, compact);
    const tiny = signalFlightPose(1, 0.00001, compact);
    assert.ok(
      Math.hypot(...tiny.position.map((v, i) => v - initial.position[i])) <
        0.002,
    );
    let separation = Infinity;
    for (let step = 0; step <= 100; step++) {
      const pose = signalFlightPose(1, step / 100, compact);
      const distance = Math.hypot(
        ...pose.position.map((v, i) => v - earthPosition(compact)[i]),
      );
      assert.ok(distance <= separation + 1e-10);
      separation = distance;
    }
  }
});

