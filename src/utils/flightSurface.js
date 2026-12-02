import { createFlightGesture } from "./flightInput.js";

const isControl = (target) =>
  !!target.closest(
    'a, input, select, textarea, button:not(.star-label):not([data-flight-opening]), dialog, summary, label, [data-flight-control], [contenteditable="true"]',
  );

// DOM adapter kept independent of React so capture, RAF and cancellation paths
// can be exercised together with the actual gesture recognizer. Travel comes
// from native scrolling; this surface only looks around (and pinches).
export function bindFlightSurface({
  surface,
  input,
  onTravel,
  onManualInput,
  onLook,
  host = window,
}) {
  const gesture = createFlightGesture(input, () =>
    surface.getBoundingClientRect(),
  );
  const captured = new Set();
  let frame = null;
  let pointerTravel = 0;
  let pointerLook = false;
  const capture = (id) => {
    if (captured.has(id)) return;
    try {
      surface.setPointerCapture(id);
      captured.add(id);
    } catch {
      // The pointer may already have been cancelled by the OS.
    }
  };
  const release = (id) => {
    captured.delete(id);
    if (surface.hasPointerCapture(id)) surface.releasePointerCapture(id);
  };
  const stopFrame = () => {
    if (frame !== null) host.cancelAnimationFrame(frame);
    frame = null;
  };
  const flush = () => {
    stopFrame();
    const travel = pointerTravel;
    const look = pointerLook;
    pointerTravel = 0;
    pointerLook = false;
    const result = gesture.flush();
    onManualInput();
    if (travel || result?.travel) onTravel(travel || result.travel);
    else if (look) onLook();
  };
  function cancel() {
    stopFrame();
    pointerTravel = 0;
    pointerLook = false;
    gesture.cancel();
    onLook();
    for (const id of [...captured]) release(id);
  }
  function down(event) {
    if (isControl(event.target)) {
      cancel();
      return;
    }
    if (frame !== null) flush();
    if (!gesture.start(event)) return;
    // Own a mouse drag before native text selection or HTML dragging can take
    // it. Touches stay with the browser so the page keeps scrolling natively.
    if (event.pointerType !== "touch") event.preventDefault();
    event.target.closest(".star-label")?.focus?.({ preventScroll: true });
    const ids = gesture.pointerIds();
    if (ids.length > 1) {
      onManualInput();
      for (const id of ids) capture(id);
    }
  }
  function move(event) {
    const result = gesture.move(event);
    if (!result) return;
    capture(event.pointerId);
    if (result.kind === "travel") pointerTravel += result.travel;
    else if (result.kind === "look") pointerLook = true;
    if (frame === null) frame = host.requestAnimationFrame(flush);
  }
  function up(event) {
    if (!gesture.pointerIds().includes(event.pointerId)) return;
    // A quick swipe can end before the browser delivers a final pointermove.
    move(event);
    if (frame !== null) flush();
    gesture.end(event);
    release(event.pointerId);
  }
  function lostCapture(event) {
    // Ignore implicit capture loss on the canvas/label when transferred to us.
    if (event.target === surface && captured.has(event.pointerId)) cancel();
  }
  function click(event) {
    if (input.dragged && event.detail !== 0 && !isControl(event.target)) {
      event.preventDefault();
      event.stopPropagation();
    }
  }
  function preventNativeDrag(event) {
    if (!isControl(event.target)) event.preventDefault();
  }
  const events = {
    pointerdown: down,
    pointermove: move,
    pointerup: up,
    pointercancel: cancel,
    lostpointercapture: lostCapture,
    click,
    dragstart: preventNativeDrag,
    selectstart: preventNativeDrag,
  };
  for (const [name, handler] of Object.entries(events))
    surface.addEventListener(name, handler, true);
  host.addEventListener("blur", cancel);
  return () => {
    for (const [name, handler] of Object.entries(events))
      surface.removeEventListener(name, handler, true);
    host.removeEventListener("blur", cancel);
    cancel();
  };
}
