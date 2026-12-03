export const SCENE_TEXTURES = {
  day: "/textures/earth-day.jpg",
  night: "/textures/earth-night.jpg",
  clouds: "/textures/earth-surface.jpg",
};
// Phones draw the planet on far fewer pixels; a quarter-size map is enough.
export const COMPACT_DAY_TEXTURE = "/textures/earth-day-2k.webp";
export const COMPACT_SCENE = "(max-width: 760px)";
export const dayTexture = (compact) =>
  compact ? COMPACT_DAY_TEXTURE : SCENE_TEXTURES.day;

// Keep shader compilation off the first visible frame. The renderer is not
// asked to draw pending programs; two successful complete frames precede reveal.
export function createSceneStartup({ warm, render, onReady, onError }) {
  let phase = "waiting";
  let frames = 0;
  const fail = () => {
    if (phase === "disposed" || phase === "failed") return;
    phase = "failed";
    onError();
  };
  return {
    frame(assetsReady) {
      if (!assetsReady || phase === "disposed" || phase === "failed") return;
      if (phase === "waiting") {
        phase = "warming";
        try {
          Promise.resolve(warm()).then(() => {
            if (phase === "warming") phase = "drawing";
          }, fail);
        } catch {
          fail();
        }
        return;
      }
      if (phase === "warming") return;
      try {
        render();
        if (phase === "drawing" && ++frames === 2) {
          phase = "live";
          onReady();
        }
      } catch {
        fail();
      }
    },
    dispose() {
      phase = "disposed";
    },
  };
}
