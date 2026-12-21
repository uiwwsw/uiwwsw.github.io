import { updateDepthConnector } from "../utils/depthConnector.js";
import { createSkyProfile } from "../utils/skyProfile.js";
import { resolveBand, titleAppearsAt } from "../utils/depthBands.js";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { advanceAmbientTime } from "../utils/ambientMotion.js";
import {
  clamp,
  TOPICS,
} from "../utils/observatory.js";
import {
  nearbyStars,
  packStarLabels,
  pickBudget,
  transitionStarLabels,
  sameStarLabels,
  createStarLabelMemory,
  approachingStarLabel,
  LABEL_FADE_SECONDS,
} from "../utils/starSelection.js";
import {
  STAR_NEAR,
  STAR_FAR,
  STAR_EDGE,
  createStarProjectionBuffer,
  createStarUpdateClock,
  stepStarUpdateClock,
  readSkyObstacles,
} from "../utils/starVisibility.js";

const ignoreRaycast = () => {};
const vertex = `
  attribute vec3 aColor; attribute float aVisible; attribute float aIndex;
  attribute vec4 aStyle; attribute float aAccent; attribute vec2 aReadAt;
  uniform float uProgress; uniform float uUnit;
  uniform float uSize; uniform float uDetail; uniform float uFocus;
  uniform float uTime;
  uniform float uOpacity;
  varying vec3 vColor; varying float vAlpha;
  varying float vShape; varying float vFlare;
  void main() {
    vec4 p = modelViewMatrix * vec4(position, 1.0);
    float focus = abs(aIndex-uFocus) < .5 ? 1.6 : 1.0;
    gl_PointSize = clamp(uSize * aStyle.x * focus / max(1.0, -p.z), 2.0, 60.0);
    gl_Position = projectionMatrix * p;
    vColor = aColor;
    vShape = aStyle.w;
    float wave = .5 + .5 * sin(uTime * 6.283185 / aStyle.z + aStyle.y);
    vFlare = pow(wave, 24.) * (.35 + aAccent * .5);
    float shimmer = .78 + .12 * sin(uTime * .7 + aStyle.y) + vFlare * .35;
    gl_PointSize *= 1. + vFlare * .18;
    // Stars of a station wait dim, then light up one after another as the
    // traveller pulls in. The order is fixed, so scrolling back undoes it.
    float at = aReadAt.x - uUnit * (.78 - .15 * aReadAt.y);
    float lit = smoothstep(at - uUnit * .1, at, uProgress);
    float flash = lit * (1. - smoothstep(at, at + uUnit * .3, uProgress));
    gl_PointSize *= mix(.66, 1., lit) * (1. + flash * .7);
    float nearFade = smoothstep(${STAR_NEAR[0].toFixed(1)}, ${STAR_NEAR[1].toFixed(1)}, -p.z);
    float farFade = 1.0 - smoothstep(${STAR_FAR[0].toFixed(1)}, ${STAR_FAR[1].toFixed(1)}, -p.z);
    vec2 screen = abs(gl_Position.xy / max(.001, gl_Position.w));
    float edgeFade = 1.0 - smoothstep(${STAR_EDGE[0]}, ${STAR_EDGE[1]}, max(screen.x, screen.y));
    vAlpha = mix(.2, .95, uDetail) * mix(.24, 1., lit) * (1. + flash * .5) * mix(.08, 1.0, aVisible) * shimmer * nearFade * farFade * edgeFade * uOpacity;
  }
`;
const fragment = `
  varying vec3 vColor; varying float vAlpha;
  varying float vShape; varying float vFlare;
  void main() {
    vec2 p = (gl_PointCoord - .5) * 2.;
    float d = length(p);
    float core = 1. - smoothstep(.06, .21, d);
    float halo = exp(-d * d * 9.) * .55;
    vec2 axis = abs(p);
    if (vShape > 2.5) axis = abs(vec2(p.x+p.y, p.y-p.x)) * .7071;
    float rays = (exp(-axis.x * 38.) * exp(-axis.y * 4.) + exp(-axis.y * 38.) * exp(-axis.x * 4.)) * (.18 + vFlare * .4);
    float orbit = exp(-pow((d - .48) * 28., 2.)) * .2;
    float shape = vShape < .5 ? halo * .3 : vShape < 1.5 ? rays : vShape < 2.5 ? orbit : rays * .65;
    float light = clamp(core + halo + shape + vFlare * halo, 0., 1.);
    // A small dark skirt keeps colored points legible over the bright Earth.
    float skirt = exp(-pow((d - .25) * 12., 2.)) * .35;
    vec3 color = mix(vColor, vec3(1.), core * .8);
    color *= light / max(.001, light + skirt);
    gl_FragColor = vec4(color, min(1., light + skirt) * vAlpha * (1. - smoothstep(.85, 1., d)));
    #include <colorspace_fragment>
  }
`;

function glowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d");
  const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, "rgba(220,240,255,.65)");
  glow.addColorStop(0.45, "rgba(150,190,240,.18)");
  glow.addColorStop(1, "rgba(100,150,230,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

function DepthConnector({ item, registry, quick }) {
  const line = useRef(), dot = useRef(), previous = useRef({});
  React.useLayoutEffect(() => {
    registry.current.set(item.id, { item, keepInView:true, line:line.current, dot:dot.current, previous:previous.current });
    return () => registry.current.delete(item.id);
  }, [item, registry]);
  return <svg className={`star-connector ${quick ? "is-pointer-revealed" : ""}`} aria-hidden="true" width="1" height="1">
    <line ref={line} pathLength="1" /><circle ref={dot} r="3" />
  </svg>;
}

const StarLabels=React.memo(function StarLabels({
  labels,hovered,navigationId,focusing,selected,compact,registry,events,pointerRevealed,
}) {
  return (
    <>
      {labels.map((item) => (
        <Html
          key={item.id}
          position={item.position}
          zIndexRange={[8, 1]}
          calculatePosition={item.labelPlacement ? () => [item.labelPlacement.x, item.labelPlacement.y] : undefined}
          style={{
            pointerEvents:
              !selected && !focusing && item.leavingAt === null ? "auto" : "none",
            opacity: selected || focusing || item.leavingAt !== null ? 0 : 1,
            transition: `opacity ${LABEL_FADE_SECONDS}s ease`,
          }}
        >
          {item.labelPlacement ? <DepthConnector item={item} registry={registry} quick={pointerRevealed} /> : (
          <svg
            className={`star-connector ${pointerRevealed ? "is-pointer-revealed" : ""}`}
            aria-hidden="true"
            width="1"
            height="1"
          >
            <line
              pathLength="1"
              x1="0"
              y1="0"
              x2={
                item.offsetX > 0
                  ? item.offsetX
                  : item.offsetX + (compact ? 156 : 198)
              }
              y2="0"
            />
            <circle cx="0" cy="0" r="3" />
          </svg>
          )}
          <button
            className={`star-label ${(hovered === item.id || navigationId === item.id) ? "is-active" : ""} ${pointerRevealed ? "is-pointer-revealed" : ""} ${item.leavingAt !== null ? "is-leaving" : ""}`}
            data-article-star={item.id}
            data-side={item.labelPlacement?.offsetX < 0 ? "right" : "left"}
            data-reading-band={item.bandIndex}
            tabIndex={!selected && !focusing && item.leavingAt === null ? 0 : -1}
            aria-hidden={!!selected || focusing || item.leavingAt !== null}
            style={{
              "--star-color": item.color,
              left: item.labelPlacement ? 0 : item.offsetX,
              top: item.labelPlacement ? 0 : item.offsetY,
            }}
            onFocus={event => events.current.focusLabel(item,event)}
            onBlur={() => events.current.blurLabel()}
            onClick={() => events.current.openLabel(item)}
          >
            <span>{TOPICS[item.topic].label}{item.starStyle?.invitation && <em className="star-invitation" title={item.starStyle.invitation}>{item.starStyle.invitation === "다시 발견한 기록" ? "다시 발견" : item.starStyle.invitation}</em>}</span>
            <strong>{item.title}</strong>
          </button>
        </Html>
      ))}
    </>
  );
});

export default function ArticleSky({
  assemblyRef,
  labelInteraction,
  articles,
  paused,
  focusing = false,
  journeyRef,
  selected,
  highlighted,
  onSelect,
  onSeek,
  navigation,
  onNearby,
  inputRef,
  compact,
  sector,
  diagnostics = false,
  onDiagnostics,
}) {
  const { gl, size } = useThree();
  const profile = useMemo(() => import.meta.env.DEV && diagnostics &&
    new URLSearchParams(window.location.search).has("profile") ? createSkyProfile() : null, [diagnostics]);
  const [labels, setLabels] = useState([]);
  React.useLayoutEffect(() => profile?.labelCommit(), [labels, profile]);
  const labelState = useRef([]);
  const [hovered, setHovered] = useState(null);
  const candidates = useRef([]);
  const events = useRef({});
  const pointer = useRef(null);
  const pointerLabel = useRef(null);
  const pointerOverLabel = useRef(null);
  const pointerLayout = useRef(0);
  const layoutMemory = useRef(createStarLabelMemory());
  const keyboardLabel = useRef(null);
  const readingBand = useRef(null);
  const returningToRoute = useRef(false);
  React.useLayoutEffect(() => {
    // Only a label click has a saved view. Catalog links start a new view.
    if (!selected || labelInteraction.current.returnRequested) return;
    returningToRoute.current = true;
    labelState.current = [];
    setLabels([]);
    pointerLabel.current = keyboardLabel.current = pointer.current = null;
    labelInteraction.current.restored = labelInteraction.current.locked = false;
    setHovered(null);
  }, [selected, labelInteraction]);
  const connectorRefs = useRef(new Map());
  const connectorPoint = useMemo(() => new THREE.Vector3(), []);
  const updateClock = useRef(createStarUpdateClock());
  const frames = useRef(0);
  const lastStats = useRef(0);
  const projection = useMemo(
    () =>
      createStarProjectionBuffer(
        articles.filter(
          (article) => !highlighted || highlighted.has(article.id),
        ),
        pickBudget(compact),
      ),
    [articles, highlighted, compact],
  );
  const bandIds = useMemo(() => {
    const groups=new Map();
    for(const item of articles){
      if(!groups.has(item.bandIndex))groups.set(item.bandIndex,[]);
      groups.get(item.bandIndex).push(item.id);
    }
    return groups;
  }, [articles]);
  const glow = useMemo(glowTexture, []);
  useEffect(() => () => glow.dispose(), [glow]);
  const cloudRefs = useRef([]);
  const buffers = useMemo(() => {
    const positions = new Float32Array(articles.length * 3);
    const colors = new Float32Array(articles.length * 3);
    const visibility = new Float32Array(articles.length);
    const indices = new Float32Array(articles.length);
    const styles = new Float32Array(articles.length * 4);
    const accents = new Float32Array(articles.length);
    const readAt = new Float32Array(articles.length * 2);
    const color = new THREE.Color();
    articles.forEach((article, i) => {
      positions.set(article.position, i * 3);
      color.set(article.color).toArray(colors, i * 3);
      visibility[i] = !highlighted || highlighted.has(article.id) ? 1 : 0;
      indices[i] = i;
      const style = article.starStyle;
      styles.set(style ? [style.size, style.phase, style.period, style.shape] : [1, i, 24, 0], i * 4);
      accents[i] = style?.accent || 0;
      readAt.set([article.readAt ?? 0, article.slotIndex || 0], i * 2);
    });
    return { positions, colors, visibility, indices, styles, accents, readAt };
  }, [articles, highlighted]);
  const uniforms = useMemo(
    () => ({
      uSize: { value: 600 },
      uDetail: { value: 0 },
      uFocus: { value: -1 },
      uTime: { value: 0 },
      uOpacity: { value: 1 },
      uProgress: { value: 1 },
      uUnit: { value: 0.03 },
    }),
    [],
  );
  useEffect(() => {
    uniforms.uSize.value = size.height * gl.getPixelRatio() * 0.8;
    uniforms.uFocus.value = articles.findIndex(
      (article) => article.id === (selected?.id || hovered || navigation?.id),
    );
  }, [uniforms, size.height, gl, articles, selected?.id, hovered, navigation?.id]);
  const clouds = useMemo(
    () =>
      Object.entries(TOPICS).flatMap(([topic, info]) => {
        const members = articles.filter(
          (article) =>
            article.topic === topic &&
            (!highlighted || highlighted.has(article.id)),
        );
        if (!members.length) return [];
        const position = [0, 1, 2].map(
          (axis) =>
            members.reduce((sum, article) => sum + article.position[axis], 0) /
            members.length,
        );
        // Leave the upper half free for the mobile navigation and Earth.
        if (compact) position[1] -= 7;
        return [
          {
            id: `cloud-${topic}`,
            topic,
            ...info,
            count: members.length,
            position,
          },
        ];
      }),
    [articles, highlighted, compact],
  );

  useFrame(({ camera }, delta) => {
    const journey = journeyRef.current;
    const progress = clamp(journey.distance);
    const focus = journey.focus;
    const profileStart=profile?.begin(progress > .12 && !selected) ?? null;
    try {
    const detail = clamp((progress - 0.035) / 0.09);
    uniforms.uDetail.value = detail;
    for (const material of cloudRefs.current)
      if (material) material.opacity = (1 - detail) * 0.22 * (1 - focus);
    for (const record of connectorRefs.current.values()) {
      const writes=updateDepthConnector(record,camera,size,compact,connectorPoint);
      profile?.write(writes);
    }
    uniforms.uOpacity.value = (1 - focus) * assemblyRef.current.departure.takeoff;
    uniforms.uTime.value = advanceAmbientTime(
      uniforms.uTime.value,
      delta,
      paused,
    );
    const tick = stepStarUpdateClock(updateClock.current, delta);
    frames.current++;
    if (diagnostics && tick.now - lastStats.current > 1) {
      const fps = Math.round(frames.current / (tick.now - lastStats.current));
      onDiagnostics(
        `${fps} FPS · ${gl.info.render.calls} draws · ${articles.length} stars · ${candidates.current.length} pick targets${profile ? " · " + profile.summary() : ""}`,
      );
      frames.current = 0;
      lastStats.current = tick.now;
    }
    if ((labelInteraction.current.locked || labelInteraction.current.restored) && labelInteraction.current.progress !== journey.target) {
      labelInteraction.current.restored = false;
      labelInteraction.current.locked = false;
      pointerLabel.current = null;
      keyboardLabel.current = null;
      // A pointer that is only resting there must not claim the title again on
      // the next layout pass, or scrolling could never take it away. It counts
      // again once it moves.
      pointer.current = null;
      pointerOverLabel.current = null;
      setHovered(null);
    }
    // Use the actual camera depth, not its scroll target, during a flight.
    const viewProgress = clamp((32 + sector.origin[2] - camera.position.z) / 160);
    const plan = articles[0]?.plan;
    readingBand.current = plan ? resolveBand(viewProgress, plan, readingBand.current) : -1;
    uniforms.uProgress.value = viewProgress;
    uniforms.uUnit.value = plan?.unit || 0.03;
    if (navigation?.moving) labelInteraction.current.locked = false;
    // Do not start a title's dwell timer on a band crossed while pulling
    // back from the reader. Resume once the camera reaches the route.
    if (!selected && returningToRoute.current && Math.abs(viewProgress - progress) < .004) {
      returningToRoute.current = false;
      readingBand.current = plan ? resolveBand(viewProgress, plan) : -1;
    }
    const readable = progress > 0.1 && !selected && !focusing && !returningToRoute.current;
    // Reading stars are an overlay, including where the Earth lies behind them.
    // Keep hit testing consistent with the depth-independent point material.
    const { projected, picks } = readable
      ? projection.update(camera, size.width, size.height)
      : projection.clear();
    candidates.current = picks;
    // Desktop hit targets must include the same distant stars the pointer can reveal.
    if (pointer.current) candidates.current = projected;
    if (pointer.current && tick.now >= pointerLayout.current) {
      tick.layout = true;
      pointerLayout.current = tick.now + .075;
    }
    // Picking stays current on every interactive frame, without rebuilding
    // metadata/arrays. Only label layout runs at 5 Hz.
    if (!tick.layout) return;
    // Keep the actual DOM/layout alive behind the reader. Closing it restores
    // this same set instead of packing against the article-focused camera.
    if (selected || labelInteraction.current.restored) return;
    if (pointer.current && !keyboardLabel.current && !pointerOverLabel.current && !focusing) {
      const intent = approachingStarLabel(labelState.current, pointer.current, pointerLabel.current, compact);
      if (intent !== pointerLabel.current) {
        pointerLabel.current = intent;
        labelInteraction.current.locked = !!intent;
        labelInteraction.current.progress = journey.target;
        if (intent) setHovered(intent);
      }
    }
    const activeId = keyboardLabel.current || pointerLabel.current;
    const activeLabel = labelState.current.find(item => item.id === activeId);
    const visible = readable
      ? packStarLabels(
          projected.filter(item => item.bandIndex === readingBand.current && item.id !== activeLabel?.id &&
              viewProgress >= titleAppearsAt(item.plan, item.bandIndex, item.slotIndex))
            .sort((a,b) => a.slotIndex-b.slotIndex)
            .map(item => item.labelPlacement ? {
              ...item, offsetX:item.labelPlacement.x-item.x,
              offsetY:item.labelPlacement.y-item.y,
            } : layoutMemory.current.apply(item))
            .concat(activeLabel ? [{
              ...activeLabel,
              // Preserve the actual click target even as its star crosses a
              // depth band. The connector can continue following the star.
              labelPlacement: activeLabel.labelPlacement || { x: activeLabel.rect.x, y: activeLabel.rect.y },
              offsetX: activeLabel.rect.x - activeLabel.x,
              offsetY: activeLabel.rect.y - activeLabel.y,
              leavingAt: null,
            }] : []),
          size.width,
          size.height,
          compact,
          undefined,
          bandIds.get(readingBand.current) || [],
          readSkyObstacles(
            gl.domElement.closest(".observatory"),
            gl.domElement.getBoundingClientRect(),
          ),
          [activeId],
        )
      : [];
    layoutMemory.current.remember(visible);
    const next = transitionStarLabels(
      labelState.current,
      visible,
      tick.now,
      paused,
      { compact, skipping: journey.skipping },
    );
    labelState.current = next;
    setLabels((previous) => (sameStarLabels(previous, next) ? previous : next));
    } finally { profile?.end(profileStart); }
  });

  useEffect(() => {
    candidates.current = [];
    pointer.current = null;
    pointerLabel.current = null;
    pointerOverLabel.current = null;
    labelState.current = [];
    layoutMemory.current.clear();
    readingBand.current = null;
    keyboardLabel.current = null;
    labelInteraction.current.locked = false;
    labelInteraction.current.returnRequested = false;
    labelInteraction.current.restored = false;
    updateClock.current.nextLayout = 0;
    setLabels([]);
    setHovered(null);
  }, [sector.id, highlighted, articles, size.width, size.height, labelInteraction]);
  useEffect(() => {
    const canvas = gl.domElement;
    const input = inputRef.current;
    profile?.bind();
    const hits = (event) => {
      const rect = canvas.getBoundingClientRect();
      return nearbyStars(
        candidates.current,
        event.clientX - rect.left,
        event.clientY - rect.top,
        compact,
      );
    };
    const click = (event) => {
      if (inputRef.current.dragged || events.current.focusing) return;
      const nearby = hits(event);
      if (nearby.length) {
        const item = nearby[0];
        if (item.bandIndex !== readingBand.current) {
          labelInteraction.current.locked = false;
          labelInteraction.current.restored = false;
          pointerLabel.current = null;
          keyboardLabel.current = null;
          events.current.onSeek(item);
        } else events.current.openLabel(item);
      }
    };
    const surface = canvas.closest(".observatory") || canvas;
    const release = () => {
      if (events.current.selected || labelInteraction.current.returnRequested) return;
      labelInteraction.current.restored = false;
      pointerLabel.current = null;
      pointerOverLabel.current = null;
      keyboardLabel.current = null;
      labelInteraction.current.locked = false;
      setHovered(null);
    };
    const activate = (id) => {
      keyboardLabel.current = null;
      if (id !== pointerLabel.current) labelInteraction.current.restored = false;
      pointerLabel.current = id;
      labelInteraction.current.locked = !!id;
      labelInteraction.current.progress = journeyRef.current.target;
      setHovered(id);
    };
    const move = (event) => {
      if (events.current.selected || events.current.focusing) return;
      if (event.buttons || event.pointerType === "touch") return;
      const rect = canvas.getBoundingClientRect();
      pointer.current = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      pointerOverLabel.current = event.target.closest(".star-label")?.dataset.articleStar || null;
      const id = pointerOverLabel.current ||
        approachingStarLabel(labelState.current, pointer.current, pointerLabel.current, compact);
      activate(id);
      if (!id) setHovered(hits(event)[0]?.id || null);
    };
    const down = (event) => {
      if (events.current.selected || events.current.focusing) return;
      const id = event.target.closest(".star-label")?.dataset.articleStar;
      pointerOverLabel.current = id || null;
      if (id) activate(id);
      else release();
    };
    const leave = () => {
      if (events.current.selected || labelInteraction.current.returnRequested) return;
      pointer.current = null;
      release();
    };
    // Accepted flight gestures release the label without changing the layout cadence.
    input.releaseSkyInteraction = release;
    canvas.addEventListener("click", click);
    surface.addEventListener("pointermove", move, true);
    surface.addEventListener("pointerdown", down, true);
    surface.addEventListener("pointerleave", leave);
    surface.addEventListener("pointercancel", release);
    return () => {
      if (input.releaseSkyInteraction === release) delete input.releaseSkyInteraction;
      canvas.removeEventListener("click", click);
      surface.removeEventListener("pointermove", move, true);
      surface.removeEventListener("pointerdown", down, true);
      surface.removeEventListener("pointerleave", leave);
      surface.removeEventListener("pointercancel", release);
    };
  }, [gl, compact, inputRef, labelInteraction, profile]);
  const openLabel = (item) => {
    // Pointer drags are filtered by the surface; keyboard activation stays valid.
    if (focusing) return;
    pointerLabel.current = item.id;
    labelInteraction.current.locked = true;
    labelInteraction.current.progress = journeyRef.current.target;
    labelInteraction.current.returnRequested = true;
    labelInteraction.current.restored = false;
    setHovered(item.id);
    onSelect(item);
  };
  events.current = {
    selected, focusing, onSeek, openLabel,
    focusLabel(item,event) {
      if (!event.currentTarget.matches(":focus-visible")) return;
      labelInteraction.current.restored=false;
      keyboardLabel.current=item.id;
      labelInteraction.current.locked=true;
      labelInteraction.current.progress=journeyRef.current.target;
      setHovered(item.id);
    },
    blurLabel() {
      if(labelInteraction.current.returnRequested)return;
      labelInteraction.current.restored=false;
      keyboardLabel.current=null;
      pointerLabel.current=null;
      labelInteraction.current.locked=false;
      setHovered(null);
    },
  };
  return (
    <group>
      <points raycast={ignoreRaycast} frustumCulled={false} renderOrder={20}>
        <bufferGeometry key={`${sector.id}:${articles.length}`}>
          <bufferAttribute attach="attributes-aStyle" args={[buffers.styles, 4]} />
          <bufferAttribute attach="attributes-aAccent" args={[buffers.accents, 1]} />
          <bufferAttribute attach="attributes-aReadAt" args={[buffers.readAt, 2]} />
          <bufferAttribute
            attach="attributes-position"
            args={[buffers.positions, 3]}
          />
          <bufferAttribute
            attach="attributes-aColor"
            args={[buffers.colors, 3]}
          />
          <bufferAttribute
            attach="attributes-aVisible"
            args={[buffers.visibility, 1]}
          />
          <bufferAttribute
            attach="attributes-aIndex"
            args={[buffers.indices, 1]}
          />
        </bufferGeometry>
        <shaderMaterial
          vertexShader={vertex}
          fragmentShader={fragment}
          uniforms={uniforms}
          transparent
          depthWrite={false}
          depthTest={false}
          blending={THREE.NormalBlending}
        />
      </points>
      {clouds.map((cloud, index) => (
        <sprite
          key={cloud.id}
          position={cloud.position}
          scale={[20, 13, 1]}
          raycast={ignoreRaycast}
        >
          <spriteMaterial
            ref={(material) => { cloudRefs.current[index] = material; }}
            map={glow}
            color={cloud.color}
            transparent
            opacity={0}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </sprite>
      ))}
      <StarLabels labels={labels} hovered={hovered} navigationId={navigation?.id}
        focusing={focusing} selected={!!selected} compact={compact}
        registry={connectorRefs} events={events} pointerRevealed={!!pointer.current} />
    </group>
  );
}
