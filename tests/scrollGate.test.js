import test from "node:test";
import assert from "node:assert/strict";
import {
  GATE_IDLE,
  GATE_CREEP,
  GATE_PASS,
  createGate,
  gateBounds,
  muteGate,
  stepGate,
  touchGate,
} from "../src/utils/scrollGate.js";

const gates = [2, 5, 6, 9];

test("a gesture is held between the gates around where it began", () => {
  assert.deepEqual(gateBounds(gates, 3), { low: 2, high: 5 });
  assert.deepEqual(gateBounds(gates, 0), { low: -Infinity, high: 2 });
  assert.deepEqual(gateBounds(gates, 9.5), { low: 9, high: Infinity });
});

test("starting on a gate reaches the neighbours, not the gate itself", () => {
  assert.deepEqual(gateBounds(gates, 5), { low: 2, high: 6 });
  assert.deepEqual(gateBounds(gates, 4.95), { low: 2, high: 6 });
});

test("a hard throw stops at the next gate until the scrolling ends", () => {
  const gate = createGate();
  assert.equal(stepGate(gate, gates, 2.4, 0), 2.4);
  touchGate(gate, 10);
  assert.equal(stepGate(gate, gates, 3, 16), 3);
  touchGate(gate, 30);
  assert.equal(stepGate(gate, gates, 8.5, 32), 5);
  touchGate(gate, 100);
  const pressed = stepGate(gate, gates, 12, 110);
  assert.ok(pressed > 5 && pressed < 5.05, "gives way a little while pressed on");
  // Quiet for long enough: the next gesture starts from the gate.
  assert.equal(stepGate(gate, gates, 5, 110 + GATE_IDLE + 1), 5);
  touchGate(gate, 400);
  assert.equal(stepGate(gate, gates, 8.5, 410), 6);
});

test("it holds going back as well", () => {
  const gate = createGate();
  stepGate(gate, gates, 5.5, 0);
  touchGate(gate, 10);
  assert.equal(stepGate(gate, gates, 1, 20), 5);
});

test("deliberate jumps are not held", () => {
  const gate = createGate();
  stepGate(gate, gates, 1, 0);
  muteGate(gate, 10);
  touchGate(gate, 20);
  assert.equal(stepGate(gate, gates, 8.5, 30), 8.5);
  // The scroll events the jump itself caused do not start a gesture.
  assert.equal(stepGate(gate, gates, 8.5, 300), 8.5);
  touchGate(gate, 500);
  assert.equal(stepGate(gate, gates, 20, 510), 9);
});

test("scrolling that keeps pressing on a gate for a second is let through to the next", () => {
  const gate = createGate();
  stepGate(gate, gates, 2.4, 0);
  let now = 0;
  let value = 0;
  const press = (raw, until) => {
    for (; now < until; now += 16) {
      touchGate(gate, now);
      value = stepGate(gate, gates, raw, now);
    }
  };
  press(5.4, 600);
  assert.ok(value > 5 && value < 5 + GATE_CREEP, "creeping, not let go yet");
  press(5.4, 600 + GATE_PASS + 100);
  assert.equal(value, 5.4, "let through, towards the next gate");
  press(7, now + 500);
  assert.ok(value >= 6 && value < 6 + GATE_CREEP, "and held again at that one");
  // A pause on the gate starts the count again.
  const calm = createGate();
  stepGate(calm, gates, 2.4, 0);
  for (let at = 10; at < 700; at += 16) { touchGate(calm, at); stepGate(calm, gates, 5.4, at); }
  for (let at = 700; at < 1400; at += 16) { touchGate(calm, at); stepGate(calm, gates, 4.2, at); }
  touchGate(calm, 1400);
  assert.equal(stepGate(calm, gates, 5.4, 1401), 5);
});

test("a page put back a pixel short of the gate still counts as pressing on it", () => {
  const gate = createGate();
  stepGate(gate, gates, 2.4, 0);
  let value = 0;
  // Every other frame has no new scrolling, only the rounded write-back.
  for (let now = 0, frame = 0; now < GATE_PASS + 300; now += 8, frame += 1) {
    touchGate(gate, now);
    value = stepGate(gate, gates, frame % 2 ? 4.9996 : 5.2, now);
  }
  assert.equal(value, 5.2);
});

test("a pressed gate gives way steadily and never jumps back", () => {
  const gate = createGate();
  stepGate(gate, gates, 2.4, 0);
  let last = 0;
  for (let now = 0; now < GATE_PASS; now += 16) {
    touchGate(gate, now);
    const value = stepGate(gate, gates, 5.9, now);
    assert.ok(value >= last && value <= 5 + GATE_CREEP);
    last = value;
  }
  assert.ok(last > 5 + GATE_CREEP * 0.9);
  // Going up, the gate below gives way the other way.
  const up = createGate();
  stepGate(up, gates, 5.5, 0);
  touchGate(up, 10); stepGate(up, gates, 1, 10);
  touchGate(up, 510);
  const value = stepGate(up, gates, 1, 510);
  assert.ok(value < 5 && value > 5 - GATE_CREEP);
});
