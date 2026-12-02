import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bindFlightSurface } from "../src/utils/flightSurface.js";
import { createFlightInput } from "../src/utils/flightInput.js";

function emitter() {
  const listeners = new Map();
  return {
    listeners,
    closest: () => null,
    addEventListener(name, fn) {
      listeners.set(name, fn);
    },
    removeEventListener(name, fn) {
      if (listeners.get(name) === fn) listeners.delete(name);
    },
    emit(name, data = {}) {
      const event = {
        target: this,
        detail: 1,
        cancelable: true,
        defaultPrevented: false,
        preventDefault() {
          this.defaultPrevented = true;
        },
        stopPropagation() {
          this.stopped = true;
        },
        ...data,
      };
      listeners.get(name)?.(event);
      return event;
    },
  };
}
function setup() {
  const surface = emitter();
  const host = emitter();
  const frames = new Map();
  const captured = new Set();
  let nextFrame = 0;
  surface.getBoundingClientRect = () => ({ width: 390, height: 844 });
  surface.setPointerCapture = (id) => captured.add(id);
  surface.hasPointerCapture = (id) => captured.has(id);
  surface.releasePointerCapture = (id) => {
    captured.delete(id);
    surface.emit("lostpointercapture", { pointerId: id });
  };
  host.requestAnimationFrame = (fn) => {
    frames.set(++nextFrame, fn);
    return nextFrame;
  };
  host.cancelAnimationFrame = (id) => frames.delete(id);
  const tick = () => {
    for (const [id, fn] of [...frames]) {
      frames.delete(id);
      fn();
    }
  };
  const input = createFlightInput();
  const impulses = [];
  let manual = 0;
  let looks = 0;
  const cleanup = bindFlightSurface({
    surface,
    host,
    input,
    onTravel(delta) {
      impulses.push(delta);
    },
    onManualInput() {
      manual++;
    },
    onLook() {
      looks++;
    },
  });
  const pointer = (name, x, y, id = 1, target = surface) =>
    surface.emit(name, {
      clientX: x,
      clientY: y,
      pointerId: id,
      pointerType: "touch",
      button: 0,
      isPrimary: id === 1,
      target,
    });
  return {
    surface,
    host,
    input,
    impulses,
    captured,
    frames,
    pointer,
    tick,
    cleanup,
    manual: () => manual,
    looks: () => looks,
  };
}

test("a sideways drag looks around, never travels and suppresses only its own click", () => {
  const s = setup();
  const label = { closest: () => null }; // star-label intentionally isn't a control
  s.pointer("pointerdown", 200, 200, 1, label);
  assert.equal(s.captured.size, 0, "a tap isn't forcibly captured");
  s.pointer("pointermove", 450, 220, 1, label);
  assert.ok(s.input.lookY > 0);
  s.tick();
  assert.ok(s.looks() > 0);
  s.pointer("pointerup", 450, 220);
  assert.equal(
    s.surface.emit("click", { target: label }).defaultPrevented,
    true,
  );
  assert.equal(
    s.surface.emit("click", { target: label, detail: 0 }).defaultPrevented,
    false,
  );
  s.pointer("pointerdown", 100, 100, 2, label);
  s.pointer("pointerup", 100, 100, 2, label);
  assert.equal(
    s.surface.emit("click", { target: label }).defaultPrevented,
    false,
  );
  assert.equal(s.impulses.length, 0);
  s.cleanup();
});

test("two-pointer capture and one RAF batch prevent zoom from pure two-finger panning", () => {
  const s = setup();
  s.pointer("pointerdown", 100, 200);
  s.pointer("pointerdown", 200, 200, 2);
  assert.deepEqual([...s.captured], [1, 2]);
  s.surface.emit("lostpointercapture", {
    target: { closest: () => null },
    pointerId: 1,
  });
  s.pointer("pointermove", 120, 230);
  s.pointer("pointermove", 220, 230, 2);
  assert.equal(s.frames.size, 1);
  s.tick();
  assert.deepEqual(s.impulses, []);
  s.pointer("pointermove", 110, 230);
  s.pointer("pointermove", 240, 230, 2);
  s.tick();
  assert.equal(s.impulses.length, 1);
  assert.ok(s.impulses[0] > 0);
  assert.equal(s.input.lookX, 0);
  assert.equal(s.input.lookY, 0);
  s.pointer("pointerup", 110, 230);
  assert.deepEqual(
    [...s.captured],
    [2],
    "ending one pointer must not cancel the remaining finger",
  );
  s.pointer("pointermove", 240, 231, 2);
  assert.equal(s.input.lookY, 0);
  s.pointer("pointermove", 240, 251, 2);
  s.tick();
  assert.equal(s.input.lookY, 0);
  assert.equal(s.impulses.length, 1, "a remaining vertical finger belongs to native scrolling");
  s.pointer("pointerup", 240, 251, 2);
  assert.equal(s.captured.size, 0);
  s.cleanup();
});

test("sky gestures prevent native selection and dragging without disabling label taps", () => {
  for (const pointerType of ["mouse", "touch", "pen"]) {
    const s = setup();
    let focused = false;
    const label = { focus: () => { focused = true; } };
    const title = { closest: (selector) => selector === ".star-label" ? label : null };
    const event = { target: title, pointerType, pointerId: 1, button: 0,
      isPrimary: true, clientX: 100, clientY: 100 };
    assert.equal(
      s.surface.emit("pointerdown", event).defaultPrevented,
      pointerType !== "touch",
      "a touch stays with the browser so the page can scroll",
    );
    assert.equal(focused, true);
    assert.equal(s.surface.emit("selectstart", { target: title }).defaultPrevented, true);
    assert.equal(s.surface.emit("dragstart", { target: title }).defaultPrevented, true);
    s.surface.emit("pointerup", event);
    assert.equal(s.surface.emit("click", { target: title }).defaultPrevented, false);
    s.surface.emit("pointerdown", event);
    s.surface.emit("pointerup", { ...event, clientX: 160 });
    assert.notEqual(s.input.lookX, 0, pointerType);
    assert.equal(s.surface.emit("click", { target: title }).defaultPrevented, true);
    s.cleanup();
  }
});

test("release flushes the last pinch sample once, never as a late zoom or article click", () => {
  const s = setup();
  s.pointer("pointerdown", 100, 200);
  s.pointer("pointerdown", 200, 200, 2);
  s.pointer("pointermove", 230, 200, 2);
  s.pointer("pointerup", 230, 200, 2);
  assert.equal(s.impulses.length, 1);
  assert.equal(s.frames.size, 0);
  s.tick();
  assert.equal(s.impulses.length, 1);
  s.pointer("pointerup", 100, 200);
  assert.equal(s.surface.emit("click").defaultPrevented, true);
  s.cleanup();
});

test("OS cancellation, focus loss, unexpected capture loss and unmount discard pending pinch", () => {
  for (const reason of [
    "pointercancel",
    "blur",
    "lostpointercapture",
    "unmount",
  ]) {
    const s = setup();
    s.pointer("pointerdown", 100, 200);
    s.pointer("pointerdown", 200, 200, 2);
    s.pointer("pointermove", 230, 200, 2);
    const looks = s.looks();
    if (reason === "unmount") s.cleanup();
    else if (reason === "blur") s.host.emit("blur");
    else s.surface.emit(reason, { pointerId: 2 });
    assert.equal(s.frames.size, 0, reason);
    assert.equal(s.captured.size, 0, reason);
    assert.ok(s.looks() > looks, reason);
    s.tick();
    s.pointer("pointermove", 330, 200, 2);
    assert.deepEqual(s.impulses, [], reason);
    s.cleanup();
    assert.equal(s.surface.listeners.size, 0);
    assert.equal(s.host.listeners.size, 0);
  }
});

test("controls keep their own behavior and the wheel is never intercepted", () => {
  const s = setup();
  const control = { closest: () => ({}) };
  assert.equal(s.pointer("pointerdown", 100, 100, 1, control).defaultPrevented, false);
  assert.equal(s.surface.emit("selectstart", { target: control }).defaultPrevented, false);
  assert.equal(s.surface.emit("dragstart", { target: control }).defaultPrevented, false);
  s.pointer("pointermove", 100, 300, 1, control);
  assert.equal(s.input.lookY, 0);
  const wheel = { deltaX: 0, deltaY: 100, deltaMode: 0 };
  assert.equal(s.surface.listeners.has("wheel"), false);
  assert.equal(s.surface.emit("wheel", wheel).defaultPrevented, false);
  s.tick();
  assert.equal(s.manual(), 0);
  assert.deepEqual(s.impulses, []);
  s.input.dragged = true;
  assert.equal(
    s.surface.emit("click", { target: control }).defaultPrevented,
    false,
  );
  s.cleanup();
});

test("the sky lets the page scroll vertically; reading and controls retain native zoom", () => {
  const css = readFileSync(
    new URL("../src/index.css", import.meta.url),
    "utf8",
  );
  const rule = (selector) =>
    css.match(new RegExp(`(?:^|\\n)${selector}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
  assert.match(rule("\\.universe-canvas"), /touch-action: pan-y/);
  assert.match(rule("\\.star-label"), /touch-action: pan-y/);
  assert.match(rule("\\.panel"), /touch-action: pan-y pinch-zoom/);
  assert.doesNotMatch(css, /overscroll-behavior(-y)?: none/);
  const scene = readFileSync(
    new URL("../src/components/UniverseScene.jsx", import.meta.url),
    "utf8",
  );
  assert.match(scene, /touchAction: "pan-y"/);
  const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /onTravel: nudge/);
  assert.doesNotMatch(app, /deltaY|addEventListener\("wheel"/);
  const html = readFileSync(
    new URL("../src/index.html", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(html, /user-scalable=no|maximum-scale=1|overflow: hidden/);
});

test("one-finger vertical strokes never drive the flight or the view", () => {
  const s = setup();
  for (let stroke = 0; stroke < 2; stroke++) {
    s.pointer("pointerdown", 180, 500);
    s.pointer("pointermove", 180, 400);
    s.pointer("pointermove", 180, 300);
    s.pointer("pointerup", 180, 300);
  }
  s.tick();
  assert.deepEqual(s.impulses, []);
  assert.equal(s.input.lookY, 0);
  assert.equal(s.captured.size, 0);
  s.cleanup();
});
