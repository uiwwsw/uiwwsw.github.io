import React, { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useTexture } from "@react-three/drei";
import * as THREE from "three";
import {
  earthOrientation,
  earthSway,
  EARTH_FOCUS,
  geographicSurfacePoint,
} from "../utils/earthOrientation";
import { advanceAmbientTime } from "../utils/ambientMotion.js";
import { SCENE_TEXTURES, dayTexture } from "../utils/sceneStartup.js";
import {
  seoulSurfacePoint,
  seoulFocusBlend,
  seoulGlowStrength,
  seoulGlowShader,
} from "../utils/earthSignalGlow.js";
import {
  assemblyEarthPosition,
} from "../utils/worldAssembly.js";
import {
  createLunarCraters,
  createLunarPlains,
  lunarCurve,
  lunarFalloff,
  lunarGround,
  lunarHeight,
  lunarSegments,
} from "../utils/lunarTerrain.js";
import {
  CLOUD_OPACITY,
  CLOUD_SHELL_SCALE,
  CLOUD_SHADOW_STRENGTH,
  cloudSampling,
  configureEarthTextures,
  earthCloudOffset,
} from "../utils/earthLayers.js";
import { createLunarDetail } from "../utils/lunarDetail.js";
import { earthPosition, EARTH_RADIUS } from "../utils/observatory";

const planetVertex = `
  varying vec2 vUv;
  varying vec3 vLocalNormal;
  varying vec3 vNormal;
  varying vec3 vPosition;
  void main() {
    vUv = uv;
    vLocalNormal = normal;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vPosition = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const earthFragment = `
  uniform vec3 sunDirection;
  uniform sampler2D dayMap;
  uniform sampler2D nightMap;
  uniform float nightStrength;
  uniform float cloudShadowStrength;
  ${seoulGlowShader}
  ${cloudSampling}
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vPosition;
  void main() {
    vec3 n = normalize(vNormal);
    float light = dot(n, sunDirection);
    float day = smoothstep(-0.16, 0.26, light);
    vec3 ground = pow(texture2D(dayMap, vUv).rgb, vec3(2.2));
    vec3 night = pow(texture2D(nightMap, vUv).rgb, vec3(2.2));
    // Terrain never drifts or receives a second pale color map. Only a faint,
    // closely aligned shadow comes from the physically separate cloud shell.
    float shadow = cloudDensity(vUv, vec2(.0007, .0004));
    ground *= 1.0 - shadow * cloudShadowStrength;
    ground = mix(ground, vec3(dot(ground, vec3(0.2126, 0.7152, 0.0722))), 0.12);
    vec3 color = ground * (max(light, 0.0) * 1.7 + 0.035) * day;
    color += night * (1.0 - day) * vec3(1.7, 1.25, 0.8) * nightStrength;
    float fresnel = pow(1.0 - max(dot(n, normalize(cameraPosition - vPosition)), 0.0), 3.2);
    vec3 atmosphere = mix(vec3(0.55, 0.18, 0.075), vec3(0.16, 0.5, 1.0), smoothstep(-0.2, 0.6, light));
    color += atmosphere * fresnel * smoothstep(-0.35, 0.6, light) * 0.8;
    color += seoulLight();
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
const cloudFragment = `
  uniform vec3 sunDirection;
  ${cloudSampling}
  uniform float cloudOpacity;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vPosition;
  void main() {
    vec3 n = normalize(vNormal);
    float light = dot(n, sunDirection);
    float daylight = smoothstep(-0.18, 0.32, light);
    float facing = max(dot(n, normalize(cameraPosition - vPosition)), 0.0);
    float alpha = cloudDensity(vUv, vec2(0.0)) * cloudOpacity * daylight * smoothstep(0.0, 0.22, facing);
    if (alpha < 0.002) discard;
    vec3 color = vec3(.76, .84, .93) * (max(light, 0.0) * 1.2 + .12);
    gl_FragColor = vec4(color, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
const atmosphereFragment = `
  uniform vec3 sunDirection;
  uniform float time;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vPosition;
  void main() {
    vec3 n = normalize(vNormal);
    float facing = abs(dot(n, normalize(cameraPosition - vPosition)));
    float rim = pow(1.0 - facing, 4.0);
    float sunlight = smoothstep(-0.45, 0.7, dot(n, sunDirection));
    float breath = .94 + .06 * sin(time * .19 + n.y * 3.);
    float polarBand = exp(-pow((abs(vUv.y - .5) - .34) * 25., 2.));
    float curtain = pow(.5 + .5 * sin(vUv.x * 65. + time * .23 + sin(vUv.x * 21. - time * .12) * 2.), 3.);
    float aurora = polarBand * curtain * (1. - sunlight) * .16;
    gl_FragColor = vec4(mix(vec3(.18,.48,1.), vec3(.26,.92,.77), aurora * 3.), rim * (sunlight * .6 * breath + aurora));
    #include <colorspace_fragment>
  }
`;
// Three places for the sun, as seen from the route: nearly behind the planet
// (a thin crescent at earthrise), the working daylight, and behind it again on
// the far side for the night arrival.
const EARTH_SUN = {
  crescent: new THREE.Vector3(-0.62, 0.3, -0.72).normalize(),
  day: new THREE.Vector3(-0.95, 0.45, 0.45).normalize(),
  night: new THREE.Vector3(0.5, 0.25, -0.83).normalize(),
};
const ignoreOptionalTextureError = () => {};
// Night lights and clouds are optional. They are decoded off the main thread
// and handed to the GPU only while the traveller is standing still, so they
// can never cost a frame of scrolling.
async function loadDetailTexture(url, signal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`texture ${response.status}`);
  const bitmap = await createImageBitmap(await response.blob(), {
    imageOrientation: "flipY",
    premultiplyAlpha: "none",
    colorSpaceConversion: "none",
  });
  const texture = new THREE.Texture(bitmap);
  configureEarthTextures([texture]);
  texture.flipY = false;
  return texture;
}
function EarthDetails({ uniforms, detailsReady, journeyRef }) {
  const gl = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);
  const pending = useRef([]);
  const still = useRef(0);
  useEffect(() => {
    if (typeof createImageBitmap !== "function") return undefined;
    const controller = new AbortController();
    const loaded = [];
    Promise.all(
      [SCENE_TEXTURES.night, SCENE_TEXTURES.clouds].map((url) =>
        loadDetailTexture(url, controller.signal),
      ),
    ).then(([night, surface]) => {
      loaded.push(night, surface);
      if (controller.signal.aborted) return;
      pending.current = [["nightMap", night], ["surfaceMap", surface]];
      invalidate();
    }).catch(ignoreOptionalTextureError);
    return () => {
      controller.abort();
      pending.current = [];
      detailsReady.current = false;
      for (const texture of loaded) {
        texture.dispose();
        texture.image?.close?.();
      }
    };
  }, [uniforms, detailsReady, invalidate]);
  useFrame((_, delta) => {
    if (!pending.current.length) return;
    const journey = journeyRef.current;
    const moving = Math.abs(journey.speed) > 0.02 ||
      Math.abs(journey.target - journey.screens) > 0.01;
    still.current = moving ? 0 : still.current + delta;
    // Arriving without them would show a bare planet, so stop waiting there.
    if (still.current < 0.2 && journey.distance < 0.72) return;
    still.current = 0;
    const [name, texture] = pending.current.shift();
    gl.initTexture(texture);
    uniforms[name].value = texture;
    if (!pending.current.length) detailsReady.current = true;
  });
  return null;
}

export const Earth = React.memo(function Earth({
  paused,
  compact,
  journeyRef,
  focusRef,
  enhance,
  assemblyRef,
  planetPositionRef,
}) {
  const arrival = useRef();
  const lastCulling = useRef(null);
  const globe = useRef();
  const orientation = useMemo(() => earthOrientation(compact), [compact]);
  const korea = useMemo(
    () => geographicSurfacePoint(EARTH_FOCUS.latitude, EARTH_FOCUS.longitude),
    [],
  );
  const north = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const seoul = useMemo(seoulSurfacePoint, []);
  // Chosen once: rotating a phone must not download the planet again.
  const dayUrl = useRef(dayTexture(compact)).current;
  const [day] = useTexture([dayUrl], configureEarthTextures);
  const uniforms = useMemo(
    () => ({
      dayMap: { value: day },
      // Valid same-type placeholders keep one stable shader program. Optional
      // maps are masked out, never painted as a second geographic surface.
      nightMap: { value: day },
      surfaceMap: { value: day },
      nightStrength: { value: 0 },
      cloudOffset: { value: 0 },
      cloudOpacity: { value: 0 },
      cloudShadowStrength: { value: 0 },
      time: { value: 0 },
      signalGlow: { value: 0 },
      seoulDirection: { value: seoul },
      sunDirection: { value: EARTH_SUN.day.clone() },
    }),
    [day, seoul],
  );
  const detailsReady = useRef(false);
  const detailMix = useRef(0);
  useFrame((_, delta) => {
    const signal = journeyRef.current.signal;
    const assembly = assemblyRef.current;
    arrival.current.position.set(
      ...assemblyEarthPosition(assembly.layout, assembly.earth),
    );
    planetPositionRef.current.copy(arrival.current.position);
    const cull = assembly.phase === "done";
    if (lastCulling.current !== cull) {
      // Warm all three layers during the hidden startup draws, not on entry.
      arrival.current.traverse((object) => {
        if (object.isMesh) object.frustumCulled = cull;
      });
      lastCulling.current = cull;
    }
    const target = detailsReady.current ? 1 : 0;
    detailMix.current = paused
      ? target
      : THREE.MathUtils.damp(
          detailMix.current,
          target,
          2.8,
          Math.min(delta, 0.05),
        );
    uniforms.nightStrength.value = detailMix.current;
    const journey = journeyRef.current;
    // Without the night map a dark side would be empty, so the planet only
    // turns to night once its city lights are ready.
    const night = journey.night * detailMix.current;
    uniforms.sunDirection.value
      .copy(EARTH_SUN.crescent)
      .lerp(EARTH_SUN.day, journey.rise)
      .lerp(EARTH_SUN.night, night)
      .normalize();
    uniforms.signalGlow.value = seoulGlowStrength(signal);
    uniforms.cloudOpacity.value = CLOUD_OPACITY * detailMix.current;
    uniforms.cloudShadowStrength.value =
      CLOUD_SHADOW_STRENGTH * detailMix.current;
    if (!paused) {
      uniforms.time.value = advanceAmbientTime(
        uniforms.time.value,
        delta,
        paused,
      );
      globe.current.rotation.y = earthSway(uniforms.time.value);
      uniforms.cloudOffset.value = earthCloudOffset(uniforms.time.value);
    }
    // Share the exact texture orientation with the focus camera; no React
    // state updates, second globe, UV offset or independent rotation clock.
    focusRef.current
      .copy(korea)
      .lerp(seoul, seoulFocusBlend(signal))
      .normalize()
      .applyAxisAngle(north, globe.current.rotation.y)
      .applyQuaternion(orientation);
  }, -1);
  return (
    <group
      ref={arrival}
      name="earth-arrival"
      position={earthPosition(compact)}
      quaternion={orientation}
    >
      {enhance && (
        <EarthDetails
          uniforms={uniforms}
          detailsReady={detailsReady}
          journeyRef={journeyRef}
        />
      )}
      <group ref={globe}>
        <mesh
          name="earth-surface"
          onPointerOver={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
        >
          <sphereGeometry args={[EARTH_RADIUS, 96, 64]} />
          <shaderMaterial
            vertexShader={planetVertex}
            fragmentShader={earthFragment}
            uniforms={uniforms}
          />
        </mesh>
        <mesh name="earth-clouds" scale={CLOUD_SHELL_SCALE} raycast={() => {}}>
          <sphereGeometry args={[EARTH_RADIUS, 96, 64]} />
          <shaderMaterial
            vertexShader={planetVertex}
            fragmentShader={cloudFragment}
            uniforms={uniforms}
            transparent
            side={THREE.FrontSide}
            depthWrite={false}
            polygonOffset
            polygonOffsetFactor={-1}
            polygonOffsetUnits={-1}
            blending={THREE.NormalBlending}
          />
        </mesh>
        <mesh name="earth-atmosphere" scale={1.025} raycast={() => {}}>
          <sphereGeometry args={[EARTH_RADIUS, 64, 48]} />
          <shaderMaterial
            vertexShader={planetVertex}
            fragmentShader={atmosphereFragment}
            uniforms={uniforms}
            transparent
            side={THREE.BackSide}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      </group>
    </group>
  );
});
const lunarVertex = `
  varying vec3 vWorld;
  varying vec3 vNormal;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;
// Airless ground: one hard sun, no haze, and black where the light cannot
// reach. Two scales of the same detail map hide its repetition.
const lunarFragment = `
  uniform sampler2D detail;
  uniform float dawn;
  varying vec3 vWorld;
  varying vec3 vNormal;
  void main() {
    // Before sunrise the sun sits just under the horizon; it climbs to its
    // working height as the traveller scrolls.
    vec3 sun = normalize(vec3(-0.95, mix(-0.07, 0.45, dawn), 0.45));
    float daylight = smoothstep(0.0, 0.3, dawn);
    vec3 fine = texture2D(detail, vWorld.xz * 0.085).rgb;
    vec3 broad = texture2D(detail, vWorld.zx * 0.019 + 0.37).rgb;
    // Dark basalt seas and pale highlands, seen only from far above.
    float sea = texture2D(detail, vWorld.xz * 0.0031 + 0.61).b;
    float afar = smoothstep(70.0, 260.0, distance(vWorld.xz, vec2(0.0, 32.0)));
    float range = distance(cameraPosition, vWorld);
    float crisp = 1.0 - smoothstep(30.0, 150.0, range);
    vec3 n = normalize(
      vNormal +
      vec3(fine.r - 0.5, 0.0, fine.g - 0.5) * (0.3 + crisp * 0.5) +
      vec3(broad.g - 0.5, 0.0, broad.r - 0.5) * 0.5
    );
    float light = max(dot(n, sun), 0.0);
    float relief = max(dot(normalize(vNormal), sun), 0.0);
    float albedo = mix(0.84, 1.08, broad.b) * mix(0.93, 1.06, fine.b) *
      mix(1.0, mix(0.6, 1.1, smoothstep(0.4, 0.62, sea)), afar);
    vec3 dust = vec3(0.46, 0.45, 0.43) * albedo;
    vec3 warmth = mix(vec3(1.0, 0.78, 0.6), vec3(1.0), smoothstep(0.25, 0.9, dawn));
    vec3 color = dust * warmth * (pow(light, 0.9) * 1.4 * smoothstep(0.0, 0.12, relief + 0.04)) * daylight;
    // Earthshine: the ground is never fully black, only very dark.
    color += dust * vec3(0.012, 0.017, 0.028);
    // Subtle directional blue earthshine for night terrain relief
    float earthshine = max(dot(n, normalize(vec3(0.84, 0.26, -0.46))), 0.0);
    color += dust * vec3(0.085, 0.12, 0.19) * earthshine * (1.0 - daylight);
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
export const LunarSurface = React.memo(function LunarSurface({ compact, assemblyRef, journeyRef }) {
  const { gl } = useThree();
  const ground = useRef();
  const lastCulling = useRef(null);
  useFrame(() => {
    uniforms.dawn.value = assemblyRef.current.departure.dawn;
    // Once the traveller is on the way, the Moon keeps dropping away below.
    const away = lunarFalloff(journeyRef.current.distance);
    ground.current.position.y = -away.drop;
    ground.current.visible = away.visible;
    const cull = assemblyRef.current.phase === "done";
    if (lastCulling.current === cull) return;
    ground.current.frustumCulled = cull;
    lastCulling.current = cull;
  }, -1);
  const geometry = useMemo(() => {
    const craters = createLunarCraters();
    const plains = createLunarPlains();
    const geometry = new THREE.PlaneGeometry(
      260,
      220,
      ...lunarSegments(compact),
    );
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, 0, 30);
    const positions = geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      const [x, z] = lunarGround(positions.getX(i) / 130, (positions.getZ(i) - 30) / 110);
      positions.setXYZ(i, x, lunarHeight(x, z, craters, plains) + lunarCurve(x, z), z);
    }
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  }, [compact]);
  const detail = useMemo(() => {
    const { size, data } = createLunarDetail(512);
    const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    texture.needsUpdate = true;
    return texture;
  }, [compact, gl]);
  const uniforms = useMemo(
    () => ({ detail: { value: detail }, dawn: { value: 1 } }),
    [detail],
  );
  React.useLayoutEffect(() => {
    gl.initTexture(detail);
  }, [gl, detail]);
  React.useEffect(() => () => geometry.dispose(), [geometry]);
  React.useEffect(() => () => detail.dispose(), [detail]);
  return (
    <group name="lunar-arrival">
      <mesh ref={ground} name="lunar-ground" geometry={geometry}>
        <shaderMaterial
          vertexShader={lunarVertex}
          fragmentShader={lunarFragment}
          uniforms={uniforms}
        />
      </mesh>
    </group>
  );
});
