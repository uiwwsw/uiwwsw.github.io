import test from "node:test";
import assert from "node:assert/strict";
import {
  GATE_IDLE,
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
  assert.equal(stepGate(gate, gates, 12, 110), 5);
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
