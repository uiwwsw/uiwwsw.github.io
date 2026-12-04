import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  createJourney,
  journeyAt,
  journeyLayout,
  journeyStage,
  MAX_SPEED,
  SCROLL_PACE,
  readStage,
  screensAt,
  stepJourney,
} from "../utils/journeyTimeline.js";
import { createGate, muteGate, stepGate, touchGate } from "../utils/scrollGate.js";

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;
const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const maxScroll = () =>
  Math.max(0, document.documentElement.scrollHeight - window.innerHeight);

// Native document scroll is the only timeline. This hook maps it to the
// journey, publishes a few discrete facts to React, and moves the page for
// buttons, the slider and star navigation.
export function useJourney({ plan, opening, rise, signal, reducedMotion }) {
  const layout = useMemo(
    () => journeyLayout({ plan, opening, rise, signal }),
    [plan, opening, rise, signal],
  );
  const ref = useRef(null);
  if (!ref.current) ref.current = createJourney(layout);
  const [stageKey, setStageKey] = useState(() => journeyStage(ref.current));
  const stageRef = useRef(stageKey);
  const motion = useRef({ frame: null, timer: null });
  const gate = useRef(null);
  if (!gate.current) gate.current = createGate();
  const quiet = useRef(reducedMotion);
  quiet.current = reducedMotion;

  const readTarget = useCallback(() => {
    const max = maxScroll();
    return max > 0 ? (window.scrollY / max) * ref.current.layout.total : 0;
  }, []);
  const step = useCallback((delta) => {
    const journey = ref.current;
    const raw = readTarget();
    const now = performance.now();
    const seeking = now < gate.current.muted || motion.current.frame !== null;
    const target = quiet.current
      ? raw : stepGate(gate.current, journey.layout.gates, raw, now);
    // Momentum that ran past the gate is taken back, so the next gesture
    // starts from what is on screen.
    if (target !== raw)
      window.scrollTo(0, (target / journey.layout.total) * maxScroll());
    stepJourney(journey, target, delta, quiet.current, seeking ? Infinity : MAX_SPEED);
    journey.present?.(journey);
    const key = journeyStage(journey);
    if (key !== stageRef.current) {
      stageRef.current = key;
      setStageKey(key);
    }
    return journey;
  }, [readTarget]);
  const cancel = useCallback(() => {
    const current = motion.current;
    if (current.frame !== null) cancelAnimationFrame(current.frame);
    if (current.timer !== null) clearTimeout(current.timer);
    current.frame = current.timer = null;
    delete document.documentElement.dataset.cut;
    const done = current.done;
    current.done = null;
    done?.(false);
  }, []);
  const place = useCallback((screens, immediate = true) => {
    const journey = ref.current;
    muteGate(gate.current, performance.now());
    window.scrollTo(0, (screens / journey.layout.total) * maxScroll());
    if (immediate) journey.immediate = true;
  }, []);
  // mode: "smooth" follows the path, "cut" dips to black for long jumps,
  // "instant" simply appears there.
  const seek = useCallback((position, { mode = "smooth", onDone } = {}) => {
    cancel();
    const journey = ref.current;
    const to = typeof position === "number"
      ? position : screensAt(journey.layout, position);
    const from = readTarget();
    const span = Math.abs(to - from);
    if (quiet.current || mode === "instant" || span < 0.01) {
      place(to);
      onDone?.(true);
      return;
    }
    motion.current.done = onDone;
    const finish = () => {
      motion.current.done = null;
      onDone?.(true);
    };
    if (mode === "cut" || span > 4) {
      document.documentElement.dataset.cut = "";
      motion.current.timer = setTimeout(() => {
        place(to);
        motion.current.timer = setTimeout(() => {
          motion.current.timer = null;
          delete document.documentElement.dataset.cut;
          finish();
        }, 60);
      }, 200);
      return;
    }
    const duration = 620 + span * 260;
    let began;
    const tick = (now) => {
      began ??= now;
      const t = Math.min(1, (now - began) / duration);
      place(from + (to - from) * ease(t), false);
      if (t < 1) motion.current.frame = requestAnimationFrame(tick);
      else {
        motion.current.frame = null;
        finish();
      }
    };
    motion.current.frame = requestAnimationFrame(tick);
  }, [cancel, place, readTarget]);
  const nudge = useCallback((distance) => {
    const journey = ref.current;
    muteGate(gate.current, performance.now());
    window.scrollBy(0, (distance * 11 / journey.layout.total) * maxScroll());
  }, []);

  // A different track length keeps the traveller where they were.
  useIsomorphicLayoutEffect(() => {
    const journey = ref.current;
    if (journey.layout === layout) return;
    const position = journeyAt(journey.layout, journey.target);
    journey.layout = layout;
    document.documentElement.style.setProperty("--journey-screens", layout.total * SCROLL_PACE);
    place(screensAt(layout, position));
  }, [layout, place]);
  useIsomorphicLayoutEffect(() => {
    document.documentElement.style.setProperty("--journey-screens", ref.current.layout.total * SCROLL_PACE);
  }, []);
  useEffect(() => {
    let frame;
    let last = performance.now();
    const tick = (now) => {
      // The WebGL loop samples the journey itself so camera and DOM agree.
      if (!ref.current.sceneDriven) step(Math.min(0.05, (now - last) / 1000));
      last = now;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    const scrolled = () => touchGate(gate.current, performance.now());
    window.addEventListener("scroll", scrolled, { passive: true });
    const interrupt = (event) => {
      if (event.type === "keydown" && !/^(Arrow|Page|Home|End| )/.test(event.key)) return;
      // Home and End ask for the far end of the page in one go.
      if (event.type === "keydown" && /^(Home|End)$/.test(event.key))
        muteGate(gate.current, performance.now(), 900);
      if (motion.current.frame !== null) cancel();
    };
    const options = { passive: true, capture: true };
    for (const name of ["wheel", "touchstart", "keydown"])
      window.addEventListener(name, interrupt, options);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", scrolled);
      for (const name of ["wheel", "touchstart", "keydown"])
        window.removeEventListener(name, interrupt, options);
      cancel();
    };
  }, [step, cancel]);

  const stage = useMemo(() => readStage(stageKey), [stageKey]);
  return { journeyRef: ref, layout, stage, step, seek, nudge, cancel };
}
