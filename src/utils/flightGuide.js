export const FLIGHT_GUIDANCE = {
  touch: {
    title: "화면을 위로 밀면 지구 쪽으로 나아갑니다",
    detail: "좌우로 밀면 주변을 둘러봅니다",
  },
  mouse: {
    title: "아래로 스크롤하면 지구 쪽으로 나아갑니다",
    detail: "위로 스크롤하면 돌아오고, 끌면 주변을 둘러봅니다",
  },
};

export const READING_GUIDANCE = {
  touch: {
    title: "별이나 제목을 눌러 글을 읽어보세요",
    detail: "위아래로 밀어 이동하고, 좌우로 밀어 둘러봅니다",
  },
  mouse: {
    title: "별이나 제목을 눌러 글을 읽어보세요",
    detail: "스크롤로 이동하고, 끌어서 둘러봅니다",
  },
};

export const GUIDE_FIRST_IDLE_MS = 4000;
export const GUIDE_RETURN_IDLE_MS = 14000;

// One cancellable timeout, only while the scene is eligible. A quiet visitor
// sees help; any deliberate input dismisses it and starts a new idle window.
// Hidden tabs, reading, cruising and discovery never bank an overdue prompt.
export function createIdleGuide({ onChange, schedule, cancel }) {
  let enabled = false;
  let automatic = true;
  let interacted = false;
  let visible = false;
  let explicit = false;
  let disposed = false;
  let timer;
  let generation = 0;
  const publish = (next) => {
    if (visible === next) return;
    visible = next;
    onChange(next);
  };
  const clear = () => {
    generation++;
    if (timer !== undefined) cancel(timer);
    timer = undefined;
  };
  const arm = () => {
    clear();
    if (!enabled || !automatic || disposed) return;
    const revision = generation;
    timer = schedule(
      () => {
        if (disposed || !enabled || generation !== revision) return;
        timer = undefined;
        publish(true);
      },
      interacted ? GUIDE_RETURN_IDLE_MS : GUIDE_FIRST_IDLE_MS,
    );
  };
  return {
    enable(next, allowAutomatic = true) {
      if (disposed || (enabled === next && automatic === allowAutomatic)) return;
      enabled = next;
      automatic = allowAutomatic;
      if (!enabled) explicit = false;
      publish(enabled && explicit);
      if (enabled && explicit) clear();
      else arm();
    },
    request(next) {
      if (disposed) return;
      interacted = true;
      explicit = next;
      if (next) {
        clear();
        publish(enabled);
      } else {
        publish(false);
        arm();
      }
    },
    dispose() {
      disposed = true;
      clear();
    },
  };
}

// This is control guidance only: never show it over reading, a failed scene,
// a hidden tab, or the Earth-only discovery mode. It never changes travel.
export const shouldShowFlightGuide = ({
  requested,
  ready,
  assembled,
  sceneError,
  panel,
  pageHidden,
  focusingEarth,
}) =>
  Boolean(
    requested &&
    ready &&
    assembled &&
    !sceneError &&
    !panel &&
    !pageHidden &&
    !focusingEarth,
  );
