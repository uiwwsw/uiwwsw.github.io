import { RIGHTS_PATH, RIGHTS_SHORT } from "./utils/contentRights.js";
import React, {
  Suspense,
  lazy,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { clamp, filterCatalog, formatDate, TOPICS } from "./utils/observatory";
import {
  AudioToggle,
  Icon,
  Panel,
  SceneBoundary,
} from "./components/Interface";
import "./index.css";
import { createFlightInput, centerFlightInput } from "./utils/flightInput.js";
import { useFlightInput } from "./hooks/useFlightInput.js";
import { useJourney } from "./hooks/useJourney.js";
import { journeyAt } from "./utils/journeyTimeline.js";
import { planStations, readingGrid } from "./utils/depthBands.js";
import { stationLabel } from "./utils/stationLabel.js";
import { lunarDeparture } from "./utils/lunarDeparture.js";
import { useIdleFlightGuide } from "./hooks/useIdleFlightGuide.js";
import SecretSignal from "./components/SecretSignal";
import { HOME_SECTOR, groupSectors } from "./utils/skyRegistry.js";
import { useArticleContent } from "./hooks/useArticleContent.js";
import ArticleBody from "./components/ArticleBody.jsx";
import { useOpeningPresentation } from "./hooks/useOpeningPresentation.js";
import OpeningSky from "./components/OpeningSky.jsx";
import FlightGuide from "./components/FlightGuide.jsx";
import { shouldShowFlightGuide } from "./utils/flightGuide.js";
import { arrangeVisitStars } from "./utils/visitSky.js";
import { articlePath, updatePageSeo } from "./utils/seo.js";

const ARTICLE_SKELETON = [
  {
    id: "skeleton-0",
    topic: "engineering",
    color: "currentColor",
    publishedAt: "2026-01-01",
    title: "글 제목이 들어갈 자리입니다",
    summary: "글 요약이 두 줄 정도 들어갈 자리입니다. 실제 글이 오면 이 자리를 채웁니다.",
  },
  {
    id: "skeleton-1",
    topic: "essay",
    color: "currentColor",
    publishedAt: "2026-01-01",
    title: "조금 더 긴 글 제목이 이 줄에 들어갑니다",
    summary: "글 요약이 두 줄 정도 들어갈 자리입니다. 실제 글이 오면 이 자리를 채웁니다.",
  },
  {
    id: "skeleton-2",
    topic: "project",
    color: "currentColor",
    publishedAt: "2026-01-01",
    title: "글 제목이 들어갈 자리입니다",
    summary: "글 요약이 두 줄 정도 들어갈 자리입니다. 실제 글이 오면 이 자리를 채웁니다.",
  },
  {
    id: "skeleton-3",
    topic: "retrospective",
    color: "currentColor",
    publishedAt: "2026-01-01",
    title: "조금 더 긴 글 제목이 이 줄에 들어갑니다",
    summary: "글 요약이 두 줄 정도 들어갈 자리입니다. 실제 글이 오면 이 자리를 채웁니다.",
  },
];

function ArticleRow({ article, onFollow }) {
  return (
    <a
      className="article-row"
      href={articlePath(article)}
      onClick={(event) => onFollow(event, article)}
    >
      <span className="article-row-content">
        <small style={{ color: article.color }}>
          {TOPICS[article.topic].label}{" "}
          <span>{formatDate(article.publishedAt)}</span>
        </small>
        <strong>{article.title}</strong>
        <p>{article.summary}</p>
      </span>
    </a>
  );
}

const UniverseScene = lazy(() => import("./components/UniverseScene"));
const initialParams = new URLSearchParams(
  typeof window === "undefined" ? "" : window.location.search,
);
const plainNavigation = (event) =>
  !event.defaultPrevented &&
  event.button === 0 &&
  !event.metaKey &&
  !event.ctrlKey &&
  !event.shiftKey &&
  !event.altKey;
function useMedia(query) {
  const subscribe = useCallback(
    (update) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", update);
      return () => media.removeEventListener("change", update);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}
const noop = () => {};

// A station date stays on screen at least this long (ms) once it is shown.
const STATION_LINGER = 1400;

export default function App({ initialHome, visitSeed = 0 } = {}) {
  const [articles, setArticles] = useState([]);
  const [sectors, setSectors] = useState([HOME_SECTOR]);
  const [sectorId, setSectorId] = useState("home");
  const [year, setYear] = useState("all");
  const [page, setPage] = useState(0);
  const [nearby, setNearby] = useState([]);
  const [diagnosticsStats, setDiagnosticsStats] = useState("");
  const [ambientStats, setAmbientStats] = useState("");
  const [pageHidden, setPageHidden] = useState(false);
  const [dataState, setDataState] = useState("loading");
  const [clientReady, setClientReady] = useState(false);
  const [locationReady, setLocationReady] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [sceneSettled, setSceneSettled] = useState(false);
  const [enhanced, setEnhanced] = useState(false);
  const [viewport, setViewport] = useState({ width: 1440, height: 900 });
  const [navigation, setNavigation] = useState(null);
  const focusFlightAfterOpening = useRef(false);
  const flightRangeRef = useRef(null);
  const pendingSeek = useRef(null);
  const [guidePointer, setGuidePointer] = useState(null);
  const [sceneError, setSceneError] = useState(
    import.meta.env.DEV && initialParams.get("webgl") === "off",
  );
  const [motionPaused, setMotionPaused] = useState(false);
  const [panel, setPanel] = useState(null);
  const [selected, setSelected] = useState(null);
  const [query, setQuery] = useState("");
  const [topic, setTopic] = useState("all");
  const [codeOnly, setCodeOnly] = useState(false);
  const compact = useMedia("(max-width: 760px)");
  const coarsePointer = useMedia("(pointer: coarse)");
  const touchControls = guidePointer ? guidePointer === "touch" : coarsePointer;
  const reducedMotion =
    useMedia("(prefers-reduced-motion: reduce)") ||
    (import.meta.env.DEV && initialParams.get("motion") === "reduce");
  const paused = motionPaused || reducedMotion || !!panel || pageHidden;
  const sectorGroups = useMemo(
    () => groupSectors(articles, sectors),
    [articles, sectors],
  );
  const sector = sectorGroups.find((item) => item.id === sectorId) ||
    sectorGroups[0] || { ...HOME_SECTOR, articles: [] };
  const home = sectorId === "home";
  // The opening is a large vertical camera move: reduced motion starts after it.
  const hasOpening = !sceneError && !reducedMotion && home;
  const starCount = sector.articles.length || initialHome?.articleCount || 1;
  const capacity = readingGrid(viewport.width, viewport.height, compact).capacity;
  const plan = useMemo(() => planStations(starCount, capacity), [starCount, capacity]);
  const firstStop = plan.bands[0].center;
  const lastStop = plan.bands[plan.bands.length - 1].center;
  const { journeyRef, layout, stage, step, seek, nudge, cancel: cancelSeek } = useJourney({
    plan,
    opening: hasOpening,
    // Daylight crosses the Earth right after liftoff; reduced motion and the
    // other sectors start with it already lit.
    rise: hasOpening,
    signal: home && !sceneError,
    reducedMotion: reducedMotion || motionPaused,
  });
  const currentDistance = useCallback(() => {
    const journey = journeyRef.current;
    return journeyAt(journey.layout, journey.target).distance;
  }, [journeyRef]);
  const cancelStarNavigation = useCallback(() => {
    cancelSeek();
    setNavigation(null);
  }, [cancelSeek]);
  const focusingEarth = !sceneError && stage.focusing;
  const signalFound = home && stage.found;
  const assembled = !stage.opening;
  const { requested: guideRequested, setRequested: setGuideRequested } =
    useIdleFlightGuide(
      sceneReady &&
        assembled &&
        !sceneError &&
        dataState === "ready" &&
        !panel &&
        !pageHidden &&
        !stage.approaching,
      !stage.exploring,
    );
  const guideVisible = shouldShowFlightGuide({
    requested: guideRequested,
    ready: sceneReady,
    assembled,
    sceneError: sceneError || dataState === "error",
    panel,
    pageHidden,
    focusingEarth: stage.approaching,
  });
  useEffect(() => {
    const update = () => setPageHidden(document.hidden);
    update();
    setClientReady(true);
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  useEffect(() => {
    let frame = null;
    const measure = () => {
      frame = null;
      // Mobile toolbars change the height while scrolling; keep the pacing.
      setViewport((current) =>
        current.width === window.innerWidth &&
        Math.abs(current.height - window.innerHeight) < 140
          ? current
          : { width: window.innerWidth, height: window.innerHeight });
    };
    const schedule = () => {
      if (frame === null) frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("resize", schedule);
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, []);
  const sceneRef = useRef();
  const openingFrame = useOpeningPresentation(sceneRef);
  const inputRef = useRef(createFlightInput());
  const searchRef = useRef();
  const hydrated = useRef(false);
  const deferredQuery = useDeferredValue(query);
  const reading = useArticleContent(selected);
  const archiveListRef = useRef();
  // Scroll-linked DOM is written here once per frame, never through React.
  useEffect(() => {
    const journey = journeyRef.current;
    const last = { flight: -1, focus: -1 };
    journey.present = (state) => {
      const root = sceneRef.current;
      if (!root) return;
      openingFrame(lunarDeparture(state.distance > 0 ? 1 : state.entry));
      const flight = Math.round(clamp(state.distance) * 1000) / 1000;
      if (flight !== last.flight) {
        last.flight = flight;
        root.style.setProperty("--flight", String(flight));
        const range = flightRangeRef.current;
        if (range) range.value = String(flight * 100);
        range?.setAttribute("aria-valuetext", `${Math.round(flight * 100)}% 이동`);
      }
      const focus = Math.round(state.focus * 200) / 200;
      if (focus !== last.focus) {
        last.focus = focus;
        root.style.setProperty("--earth-focus", String(focus));
      }
    };
    return () => {
      journey.present = null;
    };
  }, [journeyRef, openingFrame]);
  useEffect(() => {
    // Reading panels own the wheel; the journey waits behind them.
    document.documentElement.classList.toggle("is-reading", !!panel);
    return () => document.documentElement.classList.remove("is-reading");
  }, [panel]);
  const years = useMemo(
    () =>
      [
        ...new Set(
          articles
            .map((article) => article.publishedAt?.slice(0, 4))
            .filter(Boolean),
        ),
      ]
        .sort()
        .reverse(),
    [articles],
  );

  useEffect(() => {
    let active = true;
    import("./data/velog-index.json")
      .then(async (module) => {
        let index = module.default;
        if (
          import.meta.env.DEV &&
          [300, 1000, 3000].includes(Number(initialParams.get("stress")))
        )
          index = (await import("./utils/stressCatalog.js")).makeStressCatalog(
            index,
            Number(initialParams.get("stress")),
          );
        if (active) {
          setArticles(
            arrangeVisitStars(index.articles, index.sectors, visitSeed),
          );
          setSectors(index.sectors);
          if (
            !index.sectors.some(
              (item) => item.id === initialParams.get("sector"),
            )
          )
            setSectorId("home");
          setDataState("ready");
        }
      })
      .catch(() => {
        if (active) setDataState("error");
      });
    return () => {
      active = false;
    };
  }, []);

  const selectArticle = useCallback((article, preserveJourney = false) => {
    setGuideRequested(false);
    setNavigation(null);
    setSectorId(article.sectorId || "home");
    setNearby([]);
    setSelected(article);
    setPanel("article");
    if (!preserveJourney)
      pendingSeek.current = { distance: clamp(currentDistance(), firstStop, 1) };
  }, [currentDistance, firstStop]);
  const navigateToStar = useCallback((article) => {
    if (!Number.isFinite(article.readAt)) return;
    centerFlightInput(inputRef.current);
    setGuideRequested(false);
    setNavigation({ id: article.id, title: article.title, moving: true });
    seek({ distance: article.readAt }, {
      onDone: (arrived) =>
        setNavigation(arrived ? { id: article.id, title: article.title, moving: false } : null),
    });
  }, [seek]);
  const selectSkyArticle = useCallback((article) => selectArticle(article, true), [selectArticle]);
  const followArticle = (event, article) => {
    if (!plainNavigation(event)) return;
    const loadedArticle = articles.find((item) => item.id === article.id);
    // Before catalog loading completes, keep the prerendered real href usable.
    if (!loadedArticle?.bodyUrl) return;
    event.preventDefault();
    selectArticle(loadedArticle);
  };
  const closePanel = useCallback(() => {
    setPanel(null);
    setSelected(null);
  }, []);
  const returnHome = useCallback(() => {
    setNavigation(null);
    setSectorId("home");
    setYear("all");
    centerFlightInput(inputRef.current);
    seek(0, { mode: "cut" });
    setSelected(null);
    setPanel(null);
    setQuery("");
    setTopic("all");
    setCodeOnly(false);
  }, [seek]);
  const beginJourney = useCallback(() => {
    setNavigation(null);
    setGuideRequested(false);
    setSectorId("home");
    centerFlightInput(inputRef.current);
    setSelected(null);
    setPanel(null);
    const current = currentDistance();
    seek({ distance: current >= 0.98 ? firstStop : Math.max(current, firstStop) });
  }, [currentDistance, seek, firstStop]);
  useEffect(() => {
    if (!assembled || !focusFlightAfterOpening.current) return;
    focusFlightAfterOpening.current = false;
    if (document.activeElement === document.body) {
      flightRangeRef.current?.focus({ preventScroll: true });
    }
  }, [assembled]);
  const visitSector = useCallback((id) => {
    setNavigation(null);
    setGuideRequested(false);
    centerFlightInput(inputRef.current);
    setSectorId(id);
    pendingSeek.current = { first: true };
    setSelected(null);
    setTopic("all");
    setQuery("");
    setCodeOnly(false);
    setYear("all");
    setPanel(null);
  }, []);
  // Jumps wait for the commit, so a new sector's track length is in place.
  useEffect(() => {
    const target = pendingSeek.current;
    if (!target) return;
    pendingSeek.current = null;
    seek(
      { distance: target.first ? firstStop : target.distance },
      { mode: target.mode || "instant" },
    );
  });
  const showNearby = useCallback((items) => {
    setGuideRequested(false);
    setNearby(items);
    setPanel("nearby");
  }, []);
  useEffect(() => {
    if (dataState !== "ready" || hydrated.current) return;
    hydrated.current = true;
    if (initialParams.has("q")) setQuery(initialParams.get("q"));
    if (initialParams.has("topic"))
      setTopic(
        TOPICS[initialParams.get("topic")] ? initialParams.get("topic") : "all",
      );
    if (initialParams.has("year")) setYear(initialParams.get("year") || "all");
    if (initialParams.has("code"))
      setCodeOnly(initialParams.get("code") === "1");
    if (sectors.some((item) => item.id === initialParams.get("sector")))
      setSectorId(initialParams.get("sector"));
    if (["q", "topic", "year", "code"].some((key) => initialParams.has(key)))
      setPanel("archive");
    const id = initialParams.get("article");
    const article = articles.find(
      (item) => item.id === id || item.legacyId === id,
    );
    if (article) selectArticle(article);
    setLocationReady(true);
  }, [articles, sectors, dataState, selectArticle]);
  useEffect(() => {
    if (!locationReady) return;
    const params = new URLSearchParams();
    if (import.meta.env.DEV)
      for (const key of ["stress", "webgl", "motion", "ambient", "profile"])
        if (initialParams.has(key)) params.set(key, initialParams.get(key));
    if (query) params.set("q", query);
    if (topic !== "all") params.set("topic", topic);
    if (codeOnly) params.set("code", "1");
    if (year !== "all") params.set("year", year);
    if (sectorId !== "home") params.set("sector", sectorId);
    if (selected) params.set("article", selected.id);
    window.history.replaceState(
      window.history.state,
      "",
      `${window.location.pathname}${params.size ? `?${params}` : ""}`,
    );
    updatePageSeo(selected);
  }, [
    query,
    topic,
    codeOnly,
    selected,
    dataState,
    year,
    sectorId,
    locationReady,
  ]);
  useEffect(() => {
    if (panel === "archive") searchRef.current?.focus();
  }, [panel]);
  const manualInput = useCallback(() => {
    inputRef.current.releaseSkyInteraction?.();
    inputRef.current.interacted = true;
    setGuideRequested(false);
  }, []);
  const leaveSignal = useCallback(() => {
    seek({ distance: lastStop });
    sceneRef.current?.querySelector('input[type="range"]')?.focus({ preventScroll: true });
  }, [seek, lastStop]);
  useEffect(() => {
    function keydown(event) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const editing = /INPUT|TEXTAREA|SELECT/.test(event.target.tagName) || event.target.isContentEditable;
      if (event.key === "Escape" && !panel && stage.approaching) {
        event.preventDefault();
        leaveSignal();
        return;
      }
      if (!editing && event.key === "/" && !panel) {
        event.preventDefault();
        setPanel("archive");
        return;
      }
      if (panel || editing || event.target.closest("[data-flight-control]")) return;
      // Up, down, Page, Home, End and Space scroll the page as they always do.
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        manualInput();
        inputRef.current.lookX = clamp(
          inputRef.current.lookX + (event.key === "ArrowLeft" ? -6 : 6),
          -52,
          52,
        );
      }
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [panel, leaveSignal, stage.approaching, manualInput]);
  useFlightInput({
    surfaceRef: sceneRef,
    inputRef,
    enabled: !panel && !pageHidden,
    onTravel: nudge,
    onManualInput: manualInput,
    onLook: noop,
  });

  const filtered = useMemo(
    () => filterCatalog(articles, deferredQuery, topic, codeOnly, year),
    [articles, deferredQuery, topic, codeOnly, year],
  );
  useEffect(() => setPage(0), [deferredQuery, topic, codeOnly, year]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / 24));
  const activePage = Math.min(page, pageCount - 1);
  const pageArticles = filtered.slice(activePage * 24, (activePage + 1) * 24);
  const changePage = (next) => {
    setPage(next);
    requestAnimationFrame(() => {
      archiveListRef.current?.scrollIntoView({ block: "start" });
      archiveListRef.current?.focus({ preventScroll: true });
    });
  };
  const highlighted = useMemo(
    () =>
      query || topic !== "all" || codeOnly || year !== "all"
        ? new Set(filtered.map((a) => a.id))
        : null,
    [filtered, query, topic, codeOnly, year],
  );
  const ready = useCallback(() => setSceneReady(true), []);
  useEffect(() => {
    if (enhanced || !sceneSettled) return;
    // Optional maps start downloading once the first picture is on screen,
    // while the visitor is still reading the opening line.
    const timer = setTimeout(() => setEnhanced(true), 600);
    return () => clearTimeout(timer);
  }, [enhanced, sceneSettled]);
  const fail = useCallback(() => {
    setSceneError(true);
    setSceneReady(false);
    setSceneSettled(false);
  }, []);
  useEffect(() => {
    // A reduced-motion handoff has no transitionend event.
    if (sceneReady && reducedMotion) setSceneSettled(true);
  }, [sceneReady, reducedMotion]);
  const cinematic = hasOpening && !panel && !selected;
  const openingActive = cinematic && stage.opening;
  const exploring = !home || stage.exploring || !!selected;
  const latestEssay =
    articles.find((article) => article.topic === "essay") ||
    articles[0] ||
    initialHome?.latestEssay;
  const articleCount =
    dataState === "ready" ? articles.length : initialHome?.articleCount || 0;
  const phase = !home
    ? sector.label
    : ["달의 고요 속에서", "별과 별 사이를 지나", "조금 더 가까워진 이야기"][stage.zone];
  // The caption keeps its words while it fades out between stations.
  const station = useMemo(
    () => stationLabel(sector.articles, plan.stations[stage.station]),
    [sector.articles, plan, stage.station],
  );
  const lastStation = useRef(null);
  if (station) lastStation.current = station;
  const stationShown = lastStation.current;
  // Flown past quickly, a date still stays up long enough to be read. The
  // camera is not held for it.
  const [stationLingers, setStationLingers] = useState(false);
  const stationSince = useRef(0);
  useEffect(() => {
    if (station) {
      stationSince.current = performance.now();
      setStationLingers(true);
      return undefined;
    }
    const left = STATION_LINGER - (performance.now() - stationSince.current);
    if (left <= 0) {
      setStationLingers(false);
      return undefined;
    }
    const timer = setTimeout(() => setStationLingers(false), left);
    return () => clearTimeout(timer);
  }, [station]);
  const stationVisible = station ||
    (stationLingers && !stage.opening && !stage.rising && !stage.arrived);
  const dismissNavigation = () => {
    if (navigation && !navigation.moving) setNavigation(null);
  };

  return (
    <>
    <main
      onPointerDownCapture={(event) => {
        if (event.pointerType === "touch" || event.pointerType === "mouse")
          setGuidePointer(event.pointerType);
        if (!event.target.closest(".flight-help")) setGuideRequested(false);
      }}
      onKeyDownCapture={(event) => {
        if (!event.target.closest(".flight-help")) setGuideRequested(false);
      }}
      onWheelCapture={(event) => {
        if (guideRequested && !event.ctrlKey) setGuideRequested(false);
        dismissNavigation();
      }}
      onTouchMoveCapture={dismissNavigation}
      className={`observatory ${cinematic ? "is-cinematic" : ""} ${exploring ? "is-exploring" : ""} ${sceneReady ? "scene-ready" : ""} ${assembled ? "has-assembled" : ""} ${focusingEarth ? "is-earth-focused" : ""} ${sceneError ? "has-no-scene" : ""}`}
      data-reduced-motion={reducedMotion}
      data-sky-visit={clientReady ? visitSeed : undefined}
      ref={sceneRef}
    >
      <a
        className="skip-link"
        href="#archive"
        onClick={(event) => {
          event.preventDefault();
          setPanel("archive");
        }}
      >
        글 목록으로 바로가기
      </a>
      {!sceneSettled && <OpeningSky />}
      <div
        className="universe-canvas"
        onTransitionEnd={(event) => {
          if (
            event.target === event.currentTarget &&
            event.propertyName === "opacity" &&
            sceneReady
          )
            setSceneSettled(true);
        }}
        aria-label="달에서 지구까지 날아가는 3D 우주. 아래로 스크롤하면 지구로 다가가고 위로 스크롤하면 달로 돌아옵니다. 좌우로 끌어 둘러보고, 별을 선택해 글을 읽습니다."
      >
        {clientReady && !sceneError && (
          <SceneBoundary onError={fail}>
            <Suspense fallback={null}>
              <UniverseScene
                journeyRef={journeyRef}
                stepJourney={step}
                focusing={focusingEarth}
                visitSeed={visitSeed}
                articles={sector.articles}
                sector={sector}
                onNearby={showNearby}
                diagnostics={
                  import.meta.env.DEV &&
                  (initialParams.has("stress") || initialParams.has("ambient"))
                }
                onDiagnostics={setDiagnosticsStats}
                onAmbientDiagnostics={setAmbientStats}
                visible={!pageHidden}
                selected={selected}
                highlighted={highlighted}
                onSelect={selectSkyArticle}
                onSeek={navigateToStar}
                navigation={navigation}
                paused={paused}
                reducedMotion={reducedMotion || motionPaused}
                compact={compact}
                onReady={ready}
                revealed={sceneReady}
                skipAssembly={!!panel}
                enhance={enhanced}
                onError={fail}
                inputRef={inputRef}
              />
            </Suspense>
          </SceneBoundary>
        )}
      </div>
      {import.meta.env.DEV &&
        (initialParams.has("stress") || initialParams.has("ambient")) && (
          <output className="scene-diagnostics">
            {diagnosticsStats}
            <br />
            {ambientStats}
          </output>
        )}
      {navigation && !panel && <aside className="star-navigation-status" role="status">
        <span>{navigation.moving ? "이 별로 가는 중" : "도착했어요. 제목을 누르면 글이 열립니다."}</span>
        <strong>{navigation.title}</strong>
        {navigation.moving && <button onClick={cancelStarNavigation}>멈추기</button>}
      </aside>}
      <div className="scene-shade" aria-hidden="true" />
      <p className="screen-reader-only" role="status">
        {signalFound
          ? "숨겨진 신호를 발견했어요. GitHub와 Velog 작업실 링크가 열렸습니다."
          : ""}
      </p>

      {cinematic && (
        <>
          <div className="opening-veil" aria-hidden="true" />
          <p className="chapter chapter-liftoff" aria-hidden="true">
            달을 떠나 지구로.
            <br />
            글 {articleCount}편이 별로 떠 있습니다.
          </p>
          {openingActive && (
            <>
              <p className="opening-scroll-cue" aria-hidden={stage.begun || undefined}>
                {touchControls ? "화면을 위로 밀어 내려가 보세요" : "아래로 스크롤해 보세요"}
              </p>
              <button
                className="opening-skip"
                onClick={() => {
                  focusFlightAfterOpening.current = true;
                  beginJourney();
                }}
              >
                별로 바로 가기
              </button>
            </>
          )}
        </>
      )}
      <header className="site-header">
        <button
          className="wordmark"
          data-flight-opening={openingActive ? "" : undefined}
          onClick={returnHome}
          aria-label="uiwwsw, 달로 돌아가기"
        >
          uiwwsw<span className="wordmark-period">.</span>
        </button>
        <nav aria-label="메인 메뉴" inert={openingActive ? "" : undefined} aria-hidden={openingActive || undefined}>
          <a
            href="/writing/"
            className={panel === "archive" ? "active" : ""}
            onClick={(event) => {
              if (!plainNavigation(event)) return;
              event.preventDefault();
              setPanel("archive");
            }}
          >
            글 목록{" "}
            <span className="nav-count">
              {dataState === "loading" && !initialHome ? "—" : articleCount}
            </span>
          </a>
          <button onClick={() => setPanel("about")}>소개</button>
          <a
            className="github-link"
            href="https://github.com/uiwwsw"
            target="_blank"
            rel="noreferrer"
          >
            GitHub
          </a>
        </nav>
      </header>

      <section
        className="intro chapter"
        aria-hidden={cinematic ? !stage.landed : exploring}
        inert={(cinematic ? !stage.landed : exploring) ? "" : undefined}
      >
        <h1>
          기록은 별이 되고,
          <br />
          생각은 우주가 된다.
        </h1>
        <p className="intro-description">
          글 쓰는 프론트엔드 개발자 윤창원입니다.
          <br />
          코드를 쓰고, 생각을 씁니다.
        </p>
        <p className="intro-caption">
          {dataState === "loading" && !initialHome
            ? "이야기를 불러오는 중"
            : `${articleCount}개의 기록이 달과 지구 사이에 떠 있습니다.`}
        </p>
        {latestEssay && (
          <a
            className="featured-signal"
            href={articlePath(latestEssay)}
            onClick={(event) => followArticle(event, latestEssay)}
          >
            <small>가장 최근에 쓴 글</small>
            <strong>{latestEssay.title}</strong>
          </a>
        )}
      </section>

      {!sceneError && stationShown && (
        <p
          className="chapter chapter-station"
          data-shown={stationVisible && !panel && !selected ? "" : undefined}
          aria-hidden="true"
        >
          {stationShown.when}
          <small>{stationShown.count}</small>
        </p>
      )}

      {home && !sceneError && (
        <p className="chapter chapter-arrival" aria-hidden={!stage.arrived || stage.approaching}>
          모든 이야기가
          <br />
          시작된 곳.
        </p>
      )}

      {signalFound && !panel && (
        <SecretSignal strength={1} quiet={paused} onLeave={leaveSignal} />
      )}

      {(sceneError || dataState === "error") && !signalFound && (
        <div className="fallback-notice" role="status">
          <p>
            {dataState === "error"
              ? "글을 불러오지 못했어요. 벨로그에서 읽을 수 있습니다."
              : "이 기기에서는 3D 장면을 열 수 없어요. 글 목록에서 모든 글을 읽을 수 있습니다."}
          </p>
          {dataState === "error" ? (
            <a href="https://velog.io/@uiwwsw/posts">벨로그로 가기</a>
          ) : (
            <button onClick={() => setPanel("archive")}>글 목록 열기</button>
          )}
        </div>
      )}

      <footer className="flight-deck">
        <div className="flight-controls">
          <span className="flight-end">{home ? "달" : "성운"}</span>
          <div className="flight-slider" data-flight-control>
            <span className="flight-slider-track" aria-hidden="true" />
            <input
              ref={flightRangeRef}
              aria-label={home ? "달에서 지구까지 이동" : "성운에서 별까지 이동"}
              type="range"
              min="0"
              max="100"
              step="0.1"
              defaultValue="0"
              onChange={(event) => {
                manualInput();
                seek({ distance: Number(event.target.value) / 100 }, { mode: "instant" });
              }}
            />
          </div>
          <span className="flight-end">{home ? "지구" : "별"}</span>
        </div>
        <div className="deck-actions">
          {sectorGroups.length > 1 && (
            <select
              className="sector-select"
              aria-label="탐험 구역"
              value={sector.id}
              onChange={(event) => visitSector(event.target.value)}
            >
              {sectorGroups.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label} ({item.articles.length})
                </option>
              ))}
            </select>
          )}
          <button
            className="icon-button flight-help"
            data-flight-control
            aria-label="우주 조작 안내"
            title={guideVisible ? "조작 안내 닫기" : "조작 안내 보기"}
            aria-controls="flight-guide"
            aria-describedby={guideVisible ? "flight-guide-copy" : undefined}
            aria-expanded={guideVisible}
            disabled={!sceneReady || !assembled || sceneError || dataState === "error"}
            onClick={() => setGuideRequested(!guideVisible)}
          >
            <Icon name="help" size={17} />
          </button>
          <AudioToggle />
          <button
            className="icon-button"
            onClick={() => centerFlightInput(inputRef.current)}
            aria-label="시점 중앙으로"
            title="시점 중앙으로"
          >
            <Icon name="compass" size={17} />
          </button>
          <button
            className="icon-button"
            onClick={() => setMotionPaused((value) => !value)}
            aria-pressed={motionPaused || reducedMotion}
            aria-label={motionPaused ? "움직임 재생" : "움직임 줄이기"}
            disabled={reducedMotion}
            title={
              reducedMotion
                ? "시스템의 동작 줄이기 설정 적용 중"
                : "움직임 켜기 / 끄기"
            }
          >
            <Icon
              name={motionPaused || reducedMotion ? "play" : "pause"}
              size={17}
            />
          </button>
          {exploring && (
            <button
              className="icon-button"
              onClick={returnHome}
              aria-label="달로 돌아가기"
              title="달로 돌아가기"
            >
              <Icon name="moon" size={17} />
            </button>
          )}
        </div>
      </footer>
      <FlightGuide
        visible={guideVisible}
        touch={touchControls}
        quiet={paused}
        exploring={exploring}
      />

      {panel === "archive" && (
        <Panel
          name="archive"
          title="글 목록"
          onClose={closePanel}
          className="archive-panel"
        >
          <p className="panel-description">
            별 하나가 글 한 편입니다. 제목이나 내용으로 찾아보세요.
          </p>
          <div className="archive-search">
            <Icon name="search" />
            <input
              ref={searchRef}
              placeholder="제목, 내용, 태그로 찾기"
              aria-label="글 검색"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {query && (
              <button
                className="icon-button"
                onClick={() => setQuery("")}
                aria-label="검색어 지우기"
              >
                <Icon name="close" size={16} />
              </button>
            )}
            <kbd>/</kbd>
          </div>
          <div className="archive-topics">
            <button
              aria-pressed={topic === "all"}
              onClick={() => setTopic("all")}
            >
              모든 글 <span>{articles.length}</span>
            </button>
            {Object.entries(TOPICS).map(([id, item]) => (
              <button
                key={id}
                onClick={() => setTopic(id)}
                aria-pressed={topic === id}
              >
                <i style={{ background: item.color }} />
                {item.label}
              </button>
            ))}
          </div>
          <div className="archive-meta">
            <span>{filtered.length}편</span>
            <label>
              <input
                type="checkbox"
                checked={codeOnly}
                onChange={(event) => setCodeOnly(event.target.checked)}
              />
              코드가 있는 글
            </label>
          </div>
          <label className="archive-year">
            기록한 해
            <select
              aria-label="기록한 해"
              value={year}
              onChange={(event) => setYear(event.target.value)}
            >
              <option value="all">모든 연도</option>
              {years.map((value) => (
                <option key={value} value={value}>
                  {value}년
                </option>
              ))}
            </select>
          </label>
          <div
            className="article-list"
            ref={archiveListRef}
            tabIndex={-1}
            aria-label={`검색 결과 ${activePage + 1}페이지`}
          >
            {pageArticles.map((article) => (
              <ArticleRow key={article.id} article={article} onFollow={followArticle} />
            ))}
            {dataState === "loading" && pageArticles.length === 0 && (
              <>
                <p className="skeleton-status" role="status">
                  이야기를 불러오는 중입니다.
                </p>
                <div data-skeleton="" inert="">
                  {ARTICLE_SKELETON.map((article) => (
                    <ArticleRow key={article.id} article={article} onFollow={noop} />
                  ))}
                </div>
              </>
            )}
            {dataState === "error" && (
              <p className="empty-state">
                글을 불러오지 못했어요.{" "}
                <a href="https://velog.io/@uiwwsw/posts">벨로그에서 읽기</a>
              </p>
            )}
            {dataState === "ready" && filtered.length === 0 && (
              <div className="empty-state">
                <p>찾는 글이 없습니다. 검색어나 조건을 바꿔 보세요.</p>
                <button
                  onClick={() => {
                    setQuery("");
                    setTopic("all");
                    setCodeOnly(false);
                    setYear("all");
                  }}
                >
                  조건 지우고 전체 보기
                </button>
              </div>
            )}
          </div>
          {pageCount > 1 && (
            <nav className="archive-pagination" aria-label="글 목록 페이지">
              <button
                disabled={activePage === 0}
                onClick={() => changePage(activePage - 1)}
              >
                이전
              </button>
              <span role="status">
                {activePage + 1} / {pageCount}
              </span>
              <button
                disabled={activePage + 1 >= pageCount}
                onClick={() => changePage(activePage + 1)}
              >
                다음
              </button>
            </nav>
          )}
        </Panel>
      )}

      {panel === "article" && selected && (
        <Panel
          key={selected.id}
          name="article"
          title={selected.title}
          onClose={closePanel}
          className="reading-panel"
        >
          <div className="reading-meta">
            <span style={{ color: selected.color }}>
              {TOPICS[selected.topic].label}
            </span>
            <span>{formatDate(selected.publishedAt)}</span>
            <span>{selected.readingTime}분 읽기</span>
          </div>
          <div className="reading-actions">
            <a href={articlePath(selected)}>
              글 전용 페이지
            </a>
            <a href={selected.link} target="_blank" rel="noreferrer">
              벨로그에서 읽기
            </a>
            <button
              onClick={() => {
                setSelected(null);
                setPanel("archive");
              }}
            >
              <Icon name="list" size={15} />
              모든 글
            </button>
          </div>
          <p className="reading-source-note">
            사진을 누르면 원본 크기로 볼 수 있어요. 원문의 전체 서식은
            벨로그에서 확인해 주세요.
          </p>
          <div className="reading-body">
            {reading.status === "loading" && (
              <p role="status">글을 불러오는 중입니다.</p>
            )}
            {reading.status === "error" && (
              <div className="reading-error" role="alert">
                <p>
                  이야기를 불러오지 못했어요. 다시 시도하거나 위의 벨로그
                  링크에서 읽어 주세요.
                </p>
                <button onClick={reading.retry}>다시 불러오기</button>
              </div>
            )}
            <ArticleBody
              sentences={reading.sentences}
              title={selected.title}
              articleLink={selected.link}
            />
          </div>
          <div className="reading-end">
            <p>끝까지 읽어 주셔서 고맙습니다.</p>
            <p className="panel-description">{RIGHTS_SHORT} <a href={RIGHTS_PATH}>콘텐츠 이용 안내</a></p>
            <button onClick={closePanel}>
              우주로 돌아가기
            </button>
          </div>
        </Panel>
      )}

      {panel === "nearby" && (
        <Panel name="nearby" title="가까이 있는 글" onClose={closePanel}>
          <p className="panel-description">
            누른 자리 근처에 별이 여러 개 있습니다. 읽을 글을 골라 주세요.
          </p>
          <div className="article-list">
            {nearby.map((article) => (
              <a
                className="article-row"
                key={article.id}
                href={articlePath(article)}
                onClick={(event) => followArticle(event, article)}
              >
                <span className="article-row-content">
                  <small>{TOPICS[article.topic].label}</small>
                  <strong>{article.title}</strong>
                  <p>{article.summary}</p>
                </span>
              </a>
            ))}
          </div>
        </Panel>
      )}

      {panel === "about" && (
        <Panel
          name="about"
          title={
            <>
              안녕하세요,
              <br />글 쓰는 프론트엔드 개발자 윤창원입니다.
            </>
          }
          onClose={closePanel}
          className="about-panel"
        >
          <p className="about-lead">
            만드는 일과, 생각을 남기는 일을 좋아합니다.
          </p>
          <p>
            윤창원(Yoon Changwon), 온라인에서는 uiwwsw
            <br />
            React와 TypeScript로 사용자 인터페이스를 만들며, 개발 경험과
            프로젝트 회고, 일상 에세이를 씁니다.
          </p>
          <p>
            코드를 쓰며 배운 것들, 무언가를 만들어 가는 과정, 그리고 일상에서
            마주친 마음들을 기록합니다. 그렇게 쌓인 글들이 이 작은 우주의 별이
            되었습니다.
          </p>
          <p>
            빠르게 지나가지 않아도 괜찮아요.
            <br />
            어떤 별에는 조금 더 오래 머물러 주세요.
          </p>
          <details className="credits star-story">
            <summary>별의 색과 빛에는 이야기가 있어요</summary>
            <p>금빛은 사유와 일상, 푸른빛은 개발과 기술, 청록빛은 만드는 이야기, 보랏빛은 회고와 성장입니다.</p>
            <p>최근 기록은 조금 더 밝게, 예전 기록 중 두 편은 방문할 때마다 ‘다시 발견’할 별로 골랐어요. 모두 이미 공개된 글입니다. 천천히 반짝이는 별에 잠시 머물러 보세요.</p>
          </details>
          <div className="about-links">
            <a
              href="https://velog.io/@uiwwsw/posts"
              target="_blank"
              rel="noreferrer"
            >
              Velog            </a>
            <a
              href="https://github.com/uiwwsw"
              target="_blank"
              rel="noreferrer"
            >
              GitHub            </a>
          </div>
          <details className="credits">
            <summary>이 우주에 도움을 준 것들</summary>
            <p>
              Three.js · React Three Fiber
              <br />
              지구:{" "}
              <a
                href="https://threejs.org/examples/webgpu_tsl_earth.html"
                target="_blank"
                rel="noreferrer"
              >
                Three.js Earth
              </a>{" "}
              예제의 셰이딩을 참고했습니다.
              <br />
              지구 텍스처:{" "}
              <a
                href="https://www.solarsystemscope.com/textures/"
                target="_blank"
                rel="noreferrer"
              >
                Solar System Scope
              </a>{" "}
              (CC BY 4.0).
              <br />달 텍스처: Three.js 예제 에셋. 장면의 거리와 별의 위치는
              글을 탐험하기 위한 예술적 구성입니다.
            </p>
          </details>
        </Panel>
      )}
    </main>
    <div className="journey-track" aria-hidden="true" />
    </>
  );
}
