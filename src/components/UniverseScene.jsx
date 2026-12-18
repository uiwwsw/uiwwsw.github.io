import { departurePose } from "../utils/lunarDeparture.js";
import React, {
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import ArticleSky from "./ArticleSky";
import AmbientSpace from "./AmbientSpace.jsx";
import { advanceAmbientTime } from "../utils/ambientMotion.js";
import * as THREE from "three";
import { Earth, LunarSurface } from "./CelestialBodies";
import { signalFlightPose, earthFocusFov } from "../utils/secretSignal.js";
import { clamp, flightPose, earthPosition } from "../utils/observatory";
import { elasticLook, relaxFlightLook } from "../utils/flightInput.js";
import { corridorStars } from "../utils/flightCorridor.js";
import { createBackgroundStarData, skyGrade } from "../utils/skyBackdrop.js";
import { createSceneStartup } from "../utils/sceneStartup.js";
import {
  createWorldAssembly,
  scrubWorldAssembly,
  worldAssemblyLayout,
} from "../utils/worldAssembly.js";

const starVertex = `
  attribute float aSize;
  attribute float aPhase;
  varying float vPhase;
  varying vec3 vColor;
  varying float vBright;
  uniform float uPixelRatio;
  void main() {
    vPhase = aPhase;
    vColor = color;
    vBright = smoothstep(3.8, 7., aSize);
    vec4 p = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uPixelRatio;
    gl_Position = projectionMatrix * p;
  }
`;
const starFragment = `
  uniform float uTime;
  uniform float uOpacity;
  varying float vPhase;
  varying vec3 vColor;
  varying float vBright;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float strength = pow(max(0.0, 1.0 - d), 2.5);
    vec2 p = abs(gl_PointCoord - .5) * 2.;
    float rays = (exp(-p.x * 28.) * pow(max(0., 1.-p.y), 3.) + exp(-p.y * 28.) * pow(max(0., 1.-p.x), 3.)) * vBright * .16;
    float shimmer = .72 + .28 * sin(vPhase + uTime * (.48 + .16 * sin(vPhase * 2.)));
    gl_FragColor = vec4(vColor, (strength + rays) * shimmer * uOpacity);
  }
`;
// Sphere UVs back to directions, so the sky is painted once into a texture.
const skyBake = `
  varying vec2 vUv;
  float hash(vec3 p) { p = fract(p * .3183099 + vec3(.1, .2, .3)); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 p = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
    return mix(mix(mix(hash(p), hash(p+vec3(1,0,0)), f.x), mix(hash(p+vec3(0,1,0)), hash(p+vec3(1,1,0)), f.x), f.y), mix(mix(hash(p+vec3(0,0,1)), hash(p+vec3(1,0,1)), f.x), mix(hash(p+vec3(0,1,1)), hash(p+vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { float f = 0.; float a = .5; for (int i=0; i<6; i++) { f += noise(p)*a; p = p*2.03+12.3; a *= .5; } return f; }
  void main() {
    float phi = vUv.x * 6.2831853, theta = (1. - vUv.y) * 3.14159265;
    vec3 d = vec3(-cos(phi) * sin(theta), cos(theta), sin(phi) * sin(theta));
    float cloud = fbm(d * 5. + fbm(d * 2.3) * 1.6);
    float band = exp(-pow((d.y - d.x * .45 - .1 + cloud * .12) * 4.2, 2.));
    float lanes = smoothstep(.34, .78, fbm(d * 13. + cloud * 3.5));
    float glow = band * (.35 + lanes * .9);
    vec3 tint = mix(vec3(.05, .09, .17), vec3(.17, .115, .1), smoothstep(.35, .7, cloud));
    // Glowing hydrogen where stars are forming: a few deep-red knots along
    // the band, as in long exposures of the real one.
    float knots = smoothstep(.62, .8, fbm(d * 7.5 + 31.)) * band;
    vec3 color = tint * glow * 1.15 + vec3(.2, .035, .06) * knots * (.4 + lanes);
    gl_FragColor = vec4(color, 1.);
  }
`;
const DeepSky = React.memo(function DeepSky({ journeyRef, compact }) {
  const { gl } = useThree();
  // The nebula barely moved, yet cost dozens of noise lookups for every pixel
  // of every frame. Bake it once; each frame is then a single texture read.
  const map = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(compact ? 1024 : 2048, compact ? 512 : 1024, {
      depthBuffer: false,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping,
    });
    const material = new THREE.ShaderMaterial({
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
      fragmentShader: skyBake,
      depthTest: false,
      depthWrite: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    quad.frustumCulled = false;
    const previous = gl.getRenderTarget();
    gl.setRenderTarget(target);
    gl.render(quad, new THREE.Camera());
    gl.setRenderTarget(previous);
    quad.geometry.dispose();
    material.dispose();
    return target;
  }, [gl, compact]);
  useEffect(() => () => map.dispose(), [map]);
  const uniforms = useMemo(
    () => ({
      uSky: { value: map.texture },
      uFocus: { value: 0 },
      uGrade: { value: new THREE.Vector3(1, 1, 1) },
    }),
    [map],
  );
  useFrame(() => {
    uniforms.uFocus.value = journeyRef.current.focus;
    uniforms.uGrade.value.fromArray(skyGrade(journeyRef.current.distance));
  });
  return (
    // Render the opaque sky after the planet and terrain so depth testing can
    // reject their pixels first.
    <mesh renderOrder={10}>
      <sphereGeometry args={[480, 48, 32]} />
      <shaderMaterial
        uniforms={uniforms}
        side={THREE.BackSide}
        depthWrite={false}
        vertexShader={`varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`}
        fragmentShader={`
          varying vec2 vUv;
          uniform sampler2D uSky;
          uniform float uFocus;
          uniform vec3 uGrade;
          void main() { gl_FragColor = vec4(texture2D(uSky, vUv).rgb * uGrade * (1. - uFocus * .94), 1.); }
        `}
      />
    </mesh>
  );
});
const BackgroundStars = React.memo(function BackgroundStars({
  paused,
  compact,
  journeyRef,
  visitSeed,
}) {
  const { gl } = useThree();
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uOpacity: { value: 1 },
      uPixelRatio: { value: Math.min(gl.getPixelRatio(), 2) },
    }),
    [gl],
  );
  const data = useMemo(
    () => createBackgroundStarData(compact, visitSeed),
    [compact, visitSeed],
  );
  useFrame((_, delta) => {
    uniforms.uOpacity.value = 1 - journeyRef.current.focus;
    uniforms.uTime.value = advanceAmbientTime(
      uniforms.uTime.value,
      delta,
      paused,
    );
  });
  return (
    <points frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          array={data.positions}
          count={data.positions.length / 3}
          itemSize={3}
        />
        <bufferAttribute
          attach="attributes-color"
          array={data.colors}
          count={data.colors.length / 3}
          itemSize={3}
        />
        <bufferAttribute
          attach="attributes-aSize"
          array={data.sizes}
          count={data.sizes.length}
          itemSize={1}
        />
        <bufferAttribute
          attach="attributes-aPhase"
          array={data.phases}
          count={data.phases.length}
          itemSize={1}
        />
      </bufferGeometry>
      <shaderMaterial
        vertexShader={starVertex}
        fragmentShader={starFragment}
        uniforms={uniforms}
        transparent
        vertexColors
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
});
// Sample the page scroll once, before anything reads the journey this frame.
function JourneyDriver({ journeyRef, step }) {
  useLayoutEffect(() => {
    const journey = journeyRef.current;
    journey.sceneDriven = true;
    return () => {
      journey.sceneDriven = false;
    };
  }, [journeyRef]);
  useFrame((_, delta) => {
    step(Math.min(delta, 0.05));
  }, -3);
  return null;
}
function WorldAssembly({
  assemblyRef,
  journeyRef,
  ready,
  visible,
  skip,
  onOpeningFrame,
  compact,
}) {
  const layout = useMemo(() => worldAssemblyLayout(compact), [compact]);
  useLayoutEffect(() => {
    assemblyRef.current.layout = layout;
  }, [assemblyRef, layout]);
  useFrame(() => {
    if (!ready || !visible) return;
    const journey = journeyRef.current;
    // The journey is already smoothed; the opening follows it exactly.
    const value = skip || journey.distance > 0 ? 1 : journey.entry;
    const assembly = assemblyRef.current;
    if (assembly.phase === "waiting" || value !== assembly.departure.progress) {
      scrubWorldAssembly(assembly, value);
      onOpeningFrame?.(assembly.departure);
    }
  }, -2);
  return null;
}

function CameraRig({
  journeyRef,
  selected,
  paused,
  reducedMotion,
  compact,
  inputRef,
  sector,
  earthFocusRef,
  assemblyRef,
  labelInteraction,
  revealed = false,
}) {
  const { camera } = useThree();
  const look = useRef(new THREE.Vector3(...flightPose(0, compact).target));
  const drift = useRef(0);
  const blend = useRef(0);
  const returnView = useRef(null);
  const entryFlight = useRef(null);
  useLayoutEffect(() => {
    if (selected && labelInteraction.current.returnRequested && !returnView.current) {
      returnView.current = {
        position: camera.position.clone(), quaternion: camera.quaternion.clone(),
        look: look.current.clone(), fov: camera.fov, sector: sector.id, progress: journeyRef.current.target,
      };
    } else if (!selected && returnView.current) {
      const saved = returnView.current;
      if (saved.sector === sector.id && saved.progress === journeyRef.current.target) {
        camera.position.copy(saved.position);
        camera.quaternion.copy(saved.quaternion);
        look.current.copy(saved.look);
        camera.fov = saved.fov;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        labelInteraction.current.restored = true;
      } else {
        labelInteraction.current.locked = false;
      }
      returnView.current = null;
      labelInteraction.current.returnRequested = false;
    }
  }, [selected, camera, sector.id, labelInteraction]);
  useEffect(() => {
    camera.fov = compact ? 58 : 46;
    camera.updateProjectionMatrix();
  }, [camera, compact]);
  const targetPosition = useMemo(() => new THREE.Vector3(), []);
  const targetLook = useMemo(() => new THREE.Vector3(), []);
  const origin = useMemo(() => new THREE.Vector3(...sector.origin), [sector]);
  useLayoutEffect(() => {
    // Warp between distant regions; never fly through Earth to reach a sector.
    const pose = flightPose(selected && !revealed ? 0 : journeyRef.current.distance, compact);
    camera.position.set(
      ...pose.position.map((value, i) => value + sector.origin[i]),
    );
    look.current.set(
      ...pose.target.map((value, i) => value + sector.origin[i]),
    );
    camera.lookAt(look.current);
  }, [sector.id]);
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    // Labels hold their screen slots while the camera keeps drifting/flying.
    relaxFlightLook(inputRef.current, dt);
    // The scroll timeline owns the landing camera; idle sway begins in flight.
    drift.current = advanceAmbientTime(
      drift.current,
      dt,
      paused || assemblyRef.current.phase !== "done",
    );
    const journey = journeyRef.current;
    const progress = Math.min(1, journey.distance);
    const signal = journey.signal;
    const focus = journey.focus;
    const opening = assemblyRef.current.departure.progress < 1 && !selected && sector.id === "home";
    let pose;
    if (opening) {
      pose = departurePose(assemblyRef.current.departure.progress, compact);
    } else if (signal <= 0) {
      pose = flightPose(progress, compact);
    } else {
      pose = signalFlightPose(
        progress,
        signal,
        compact,
        earthFocusRef.current.lengthSq() > 0.5 ? earthFocusRef.current.toArray() : undefined,
      );
    }
    // The view opens a little while crossing the empty stretch between
    // stations and closes again on arrival.
    const rush = reducedMotion || opening || signal > 0
      ? 0
      : clamp((Math.abs(journey.velocity) - 0.1) * 16, 0, 6);
    const fov = selected ? (compact ? 58 : 46) : earthFocusFov(signal, compact) + rush;
    const nextFov = reducedMotion
      ? fov
      : THREE.MathUtils.damp(camera.fov, fov, 4.5, dt);
    if (Math.abs(camera.fov - nextFov) > 0.00001) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }
    if (selected) {
      // Start a deep link flight only once the canvas can actually be seen.
      if (!revealed) {
        const holdPose = flightPose(0, compact);
        targetPosition.fromArray(holdPose.position).add(origin);
        targetLook.fromArray(holdPose.target).add(origin);
        entryFlight.current = { position: targetPosition.clone(), look: targetLook.clone(), elapsed: 0 };
      } else {
        targetPosition.set(
          selected.position[0] + (compact ? 0 : 4),
          selected.position[1] + 1,
          selected.position[2] + 13,
        );
        targetLook.set(
          selected.position[0] + (compact ? 0 : 4),
          selected.position[1],
          selected.position[2],
        );
      }
    } else {
      targetPosition.fromArray(pose.position).add(origin);
      const viewScale = opening ? 0 : 1 - focus;
      targetLook.set(
        pose.target[0] + elasticLook(inputRef.current.lookX, 9) * viewScale,
        pose.target[1] +
          (elasticLook(inputRef.current.lookY, 6) +
            (paused ? 0 : inputRef.current.travelPitch)) *
            viewScale,
        pose.target[2],
      ).add(origin);
    }
    if (!reducedMotion && !selected && !opening) {
      targetPosition.x += Math.sin(drift.current * 0.14) * 0.28 * (1 - focus);
      targetPosition.y += Math.sin(drift.current * 0.21) * 0.16 * (1 - focus);
    }
    // Scroll is smoothed once, upstream. The camera only eases when the mode
    // itself changes (a star opens or closes), never against the scroll.
    const settling = selected ? 1 : Math.max(0, blend.current - dt * 1.4);
    blend.current = settling;
    if (!selected || reducedMotion) entryFlight.current = null;
    const flight = entryFlight.current;
    if (flight && revealed) {
      flight.elapsed += dt;
      const t = THREE.MathUtils.smootherstep(flight.elapsed, 0, 2.4);
      targetPosition.lerpVectors(flight.position, targetPosition, t);
      targetLook.lerpVectors(flight.look, targetLook, t);
      if (t === 1) entryFlight.current = null;
    }
    const snap = reducedMotion || (!selected && journey.jumped) || !!flight;
    const follow = snap ? 1 : 1 - Math.exp(-dt * (settling > 0 ? 4.5 : 30));
    camera.position.lerp(targetPosition, follow);
    look.current.lerp(targetLook, snap ? 1 : 1 - Math.exp(-dt * (settling > 0 ? 4.5 : 16)));
    camera.lookAt(look.current);
    camera.updateMatrixWorld();
    // Earth/lunar transforms run at -1; labels and picking run at 0.
  }, -0.5);
  return null;
}
function SceneReady({ assetsReady }) {
  useLayoutEffect(() => {
    assetsReady.current = true;
    return () => {
      assetsReady.current = false;
    };
  }, [assetsReady]);
  return null;
}
function SceneRender({ assetsReady, onReady, onError, limitDraws, journeyRef, inputRef }) {
  const idle = useRef(0);
  const { gl, scene, camera } = useThree();
  const startup = useRef();
  const elapsed = useRef(0);
  useEffect(() => {
    const controller = createSceneStartup({
      warm: () => gl.compileAsync(scene, camera),
      render: () => gl.render(scene, camera),
      onReady,
      onError,
    });
    startup.current = controller;
    return () => controller.dispose();
  }, [gl, scene, camera, onReady, onError]);
  // Positive priority owns the render, after camera/uniform updates. Do not
  // force pending GPU programs to draw while compileAsync is still warming.
  useFrame((_, delta) => {
    // Twinkle and drift are slow: once the traveller has been still for a
    // moment, half the frames are enough and the GPU can rest.
    const journey = journeyRef.current;
    const moving = Math.abs(journey.target - journey.screens) > 0.0005 || inputRef.current.looking;
    idle.current = moving ? 0 : idle.current + delta;
    if (limitDraws || idle.current > 1.5) {
      const interval = 1 / 30;
      elapsed.current += delta;
      if (elapsed.current < interval) return;
      elapsed.current %= interval;
    } else {
      elapsed.current = 0;
    }
    startup.current?.frame(assetsReady.current);
  }, 1);
  return null;
}
function ArticleRoute({ articles, sector, compact, visitSeed, ...props }) {
  const { size } = useThree();
  const route = useMemo(
    () => corridorStars(articles, sector, compact, visitSeed, size),
    [articles, sector, compact, visitSeed, size.width, size.height],
  );
  const selected = props.selected
    ? route.find((item) => item.id === props.selected.id)
    : null;
  return (
    <>
      <ArticleSky {...props} articles={route} sector={sector} compact={compact} selected={selected} />
      <CameraRig
        journeyRef={props.journeyRef}
        selected={selected}
        paused={props.paused}
        reducedMotion={props.reducedMotion}
        compact={compact}
        inputRef={props.inputRef}
        sector={sector}
        earthFocusRef={props.earthFocusRef}
        assemblyRef={props.assemblyRef}
        labelInteraction={props.labelInteraction}
        revealed={props.revealed}
      />
    </>
  );
}
export default function UniverseScene({
  journeyRef,
  stepJourney,
  focusing = false,
  visitSeed = 0,
  articles,
  selected,
  highlighted,
  onSelect,
  onSeek,
  navigation,
  paused,
  reducedMotion,
  compact,
  onReady,
  revealed = false,
  onOpeningFrame,
  skipAssembly = false,
  enhance = false,
  onError,
  inputRef,
  sector,
  onNearby,
  diagnostics,
  onDiagnostics,
  onAmbientDiagnostics,
  visible = true,
}) {
  const earthFocusRef = useRef(new THREE.Vector3());
  const assetsReady = useRef(false);
  const assemblyRef = useRef(createWorldAssembly(compact));
  const labelInteraction = useRef({ locked: false, returnRequested: false });
  const planetPositionRef = useRef(
    new THREE.Vector3(...earthPosition(compact)),
  );
  return (
    <Canvas
      frameloop={visible ? "always" : "never"}
      style={{ touchAction: "pan-y" }}
      resize={{ scroll: false }}
      camera={{
        position: flightPose(0, compact).position,
        fov: compact ? 58 : 46,
        near: 0.1,
        far: 650,
      }}
      // The sky is baked and the ground is one cheap pass, so phones can
      // finally render at a sharp density. Dense screens need no MSAA.
      dpr={[1, 2]}
      gl={{
        antialias: typeof window !== "undefined" && window.devicePixelRatio < 2,
        alpha: false,
        powerPreference: "high-performance",
      }}
      onCreated={({ gl, camera }) => {
        gl.setClearColor("#000000");
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.1;
        camera.lookAt(...flightPose(0, compact).target);
        gl.domElement.addEventListener(
          "webglcontextlost",
          (event) => {
            event.preventDefault();
            onError();
          },
          { once: true },
        );
      }}
    >
      <JourneyDriver journeyRef={journeyRef} step={stepJourney} />
      <WorldAssembly
        compact={compact}
        assemblyRef={assemblyRef}
        journeyRef={journeyRef}
        ready={revealed}
        onOpeningFrame={onOpeningFrame}
        visible={visible}
        skip={skipAssembly || !!selected || sector.id !== "home"}
      />
      <group position={sector.origin}>
        <DeepSky compact={compact} journeyRef={journeyRef} />
        <BackgroundStars
          visitSeed={visitSeed}
          paused={paused || !revealed}
          compact={compact}
          journeyRef={journeyRef}
        />
      </group>
      <AmbientSpace
        visitSeed={visitSeed}
        paused={paused || !revealed}
        compact={compact}
        journeyRef={journeyRef}
        assemblyRef={assemblyRef}
        diagnostics={diagnostics}
        onDiagnostics={onAmbientDiagnostics}
      />
      <Suspense fallback={null}>
        <Earth
          journeyRef={journeyRef}
          assemblyRef={assemblyRef}
          planetPositionRef={planetPositionRef}
          paused={paused}
          compact={compact}
          focusRef={earthFocusRef}
          enhance={enhance}
        />
        {sector.id === "home" && (
          <LunarSurface
            assemblyRef={assemblyRef}
            journeyRef={journeyRef}
            compact={compact}
          />
        )}
        <SceneReady assetsReady={assetsReady} />
      </Suspense>
      <ArticleRoute
        visitSeed={visitSeed}
        onSeek={onSeek}
        navigation={navigation}
        labelInteraction={labelInteraction}
        assemblyRef={assemblyRef}
        planetPositionRef={planetPositionRef}
        paused={paused}
        focusing={focusing}
        journeyRef={journeyRef}
        articles={articles}
        selected={selected}
        highlighted={highlighted}
        onSelect={onSelect}
        inputRef={inputRef}
        compact={compact}
        sector={sector}
        onNearby={onNearby}
        diagnostics={diagnostics}
        onDiagnostics={onDiagnostics}
        earthFocusRef={earthFocusRef}
        revealed={revealed}
        reducedMotion={reducedMotion}
      />
      <SceneRender
        assetsReady={assetsReady}
        limitDraws={revealed && (paused || !!selected)}
        journeyRef={journeyRef}
        inputRef={inputRef}
        onReady={onReady}
        onError={onError}
      />
    </Canvas>
  );
}
