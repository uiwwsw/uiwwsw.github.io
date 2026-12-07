// One scroll gesture travels no further than the next gate, however hard it
// is thrown. The page position is free again once the scrolling has stopped.
export const GATE_IDLE = 160;
// A gesture that starts this close to a gate counts as already being there.
export const GATE_SLACK = 0.12;
// Scrolling that keeps pressing on a gate for this long is let through.
export const GATE_PASS = 1000;
// The browser keeps whole pixels, so a page put back on a gate can read as
// just short of it. Anything this close still counts as pressing on it.
export const GATE_NEAR = 0.01;
// While it is pressed on, the gate gives way by this much over that second,
// so the picture keeps moving instead of standing still.
export const GATE_CREEP = 0.3;

export const createGate = () => ({
  touched: -Infinity,
  muted: -Infinity,
  active: false,
  anchor: 0,
  low: -Infinity,
  high: Infinity,
  pressed: null,
});

export function gateBounds(gates, anchor, slack = GATE_SLACK) {
  let low = -Infinity;
  let high = Infinity;
  for (const gate of gates) {
    if (gate < anchor - slack) low = gate;
    else if (gate > anchor + slack) {
      high = gate;
      break;
    }
  }
  return { low, high };
}

// Buttons, the slider and Home/End move the page on purpose; let them pass.
export function muteGate(gate, now, duration = 220) {
  gate.muted = now + duration;
  gate.active = false;
}

export function touchGate(gate, now) {
  if (now >= gate.muted) gate.touched = now;
}

export function stepGate(gate, gates, raw, now) {
  if (now < gate.muted || now - gate.touched > GATE_IDLE) {
    gate.active = false;
    gate.anchor = raw;
    gate.pressed = null;
    return raw;
  }
  if (!gate.active) {
    gate.active = true;
    Object.assign(gate, gateBounds(gates, gate.anchor));
  }
  const edge = raw >= gate.high - GATE_NEAR ? gate.high
    : raw <= gate.low + GATE_NEAR ? gate.low : null;
  if (edge === null) gate.pressed = null;
  else if (gate.pressed === null) gate.pressed = now;
  else if (now - gate.pressed >= GATE_PASS) {
    // Still scrolling after a second on the gate: carry on from it.
    gate.pressed = null;
    gate.anchor = edge;
    Object.assign(gate, gateBounds(gates, edge));
  }
  const give = gate.pressed === null
    ? 0 : Math.min(1, (now - gate.pressed) / GATE_PASS) * GATE_CREEP;
  return Math.min(gate.high + give, Math.max(gate.low - give, raw));
}
