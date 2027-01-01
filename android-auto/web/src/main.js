import '@fontsource-variable/heebo';
import './style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { noiseTexture } from './noise.js';
import { Road } from './road.js';
import { buildHero, HERO } from './hero.js';
import { Traffic, density } from './traffic.js';
import { Glows, Rain, Sky } from './sky.js';
import { Scenery } from './scenery.js';
import { Feeds, typicalDemand } from './feeds.js';
import { Hud } from './hud.js';
import { Demo } from './demo.js';
import { loadAssets } from './assets.js';
import { israelTime, moonPosition, sunPosition } from './sun.js';
import { clamp, damp, lerp, smooth } from './util.js';

const host = window.CarHost, query = new URLSearchParams(location.search);
const world = { speed: 0, show: 0, accel: 0, accelRaw: null, yaw: 0, headDeg: 0, pos: null, source: null, gx: 0, road: null, ahead: null, key: '', demo: !host || query.has('demo'), traffic: { live: false, current: 80, free: 90, demand: 0.4 }, weather: { code: 1, temp: null, cloud: 0.2, rain: 0, vis: 20000, wind: 2 }, trip: { dist: 0, time: 0, max: 0 } };

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.info.autoReset = false;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.3, 1500), noise = noiseTexture();
const bar = document.getElementById('load'), assets = await loadAssets(Math.min(8, renderer.capabilities.getMaxAnisotropy()), (p) => bar?.style.setProperty('--p', p));
const sky = new Sky(renderer, scene, noise, assets.sky), glows = new Glows(scene), road = new Road(noise, assets.tex), rain = new Rain(scene); scene.add(road.group);
const scenery = new Scenery(road, noise, glows, renderer.capabilities.getMaxAnisotropy(), assets); scene.add(scenery.group);
const traffic = new Traffic(road, glows, assets.models); scene.add(traffic.group);
const hero = buildHero(); scene.add(hero.root);
const beam = new THREE.SpotLight(0xf2f5ff, 0, 95, 0.5, 0.75, 1.6); beam.position.set(0, 0.75, -2.2); beam.target.position.set(0, -0.3, -22); scene.add(beam, beam.target);


/* What the paint mirrors: the real surroundings, one cube face per frame. */
const cubeRT = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cube = new THREE.CubeCamera(0.5, 420, cubeRT); cube.position.set(0, 1.0, 0); scene.add(cube); hero.u.uCube.value = cubeRT.texture; let face = 0, faces = 0;
function renderCube(n) {
  if (cube.coordinateSystem !== renderer.coordinateSystem) { cube.coordinateSystem = renderer.coordinateSystem; cube.updateCoordinateSystem(); } cube.updateMatrixWorld();
  const was = hero.root.visible, rv = rain.m.visible, tm = renderer.toneMapping, ro = road.uniforms.uReflOn.value; hero.root.visible = rain.m.visible = false; renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.autoUpdate = false; road.uniforms.uReflOn.value = 0;
  for (let i = 0; i < n; i++) { face = (face + 1) % 6; cubeRT.texture.generateMipmaps = face === 5; renderer.setRenderTarget(cubeRT, face); renderer.render(scene, cube.children[face]); faces++; }
  renderer.setRenderTarget(null); renderer.toneMapping = tm; renderer.shadowMap.autoUpdate = true; road.uniforms.uReflOn.value = ro; hero.root.visible = was; rain.m.visible = rv; hero.u.uLive.value = faces > 5 ? 1 : 0;
}

/* Planar reflection for wet asphalt. */
const mirror = new THREE.PerspectiveCamera(), refl = new THREE.WebGLRenderTarget(512, 288, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); road.uniforms.uRefl.value = refl.texture;
const look = new THREE.Vector3(), bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
function renderMirror() {
  mirror.position.set(camera.position.x, -camera.position.y, camera.position.z); mirror.up.set(0, -1, 0); mirror.lookAt(look.x, -look.y, look.z); mirror.projectionMatrix.copy(camera.projectionMatrix); mirror.projectionMatrixInverse.copy(camera.projectionMatrixInverse); mirror.updateMatrixWorld();
  road.uniforms.uReflMat.value.copy(bias).multiply(mirror.projectionMatrix).multiply(mirror.matrixWorldInverse);
  const hide = [road.mesh, hero.contact, glows.pools, traffic.shade, rain.m, ...scenery.terrain.map((t) => t.mesh), ...['bush', 'bush2', 'bush~', 'bush2~', 'tuftG', 'tuftD', 'post'].flatMap((k) => scenery.sets[k].parts)], was = hide.map((o) => o.visible); hide.forEach((o) => (o.visible = false)); renderer.shadowMap.autoUpdate = false;
  renderer.setRenderTarget(refl); renderer.render(scene, mirror); renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = true; hide.forEach((o, i) => (o.visible = was[i]));
}

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
composer.addPass(new RenderPass(scene, camera)); const bloom = new UnrealBloomPass(new THREE.Vector2(640, 360), 0.3, 0.55, 1.0); composer.addPass(bloom);
const lens = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uT: { value: 0 }, uSpeed: { value: 0 }, uRain: { value: 0 }, uAsp: { value: 1.78 }, uC: { value: new THREE.Vector2(0.5, 0.55) } }, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uT,uSpeed,uRain,uAsp; uniform vec2 uC;
  float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
  vec2 drops(vec2 uv,float n){ vec2 p=uv*vec2(uAsp,1.)*n, id=floor(p); float r=h(id), life=fract(uT*.16+r*7.); vec2 o=vec2(h(id+1.7),h(id+4.1))*.5-.25; vec2 d=fract(p)-.5-o; d.y*=.82; float s=.16*fract(r*17.)*(1.-life)+.03; float m=smoothstep(s,s*.55,length(d))*step(1.-uRain*.42,r); return d*m; }
  void main(){ vec2 uv=vUv; if(uRain>.01){ uv-=(drops(vUv,9.)+drops(vUv+.37,17.)*.6)*.55; }
    vec2 d=uv-uC; float edge=smoothstep(.20,.75,length(d*vec2(1.,1.1))); vec3 c=vec3(0.); float w=uSpeed*edge*.05; for(int i=0;i<7;i++){ c+=texture2D(tDiffuse,uv-d*w*(float(i)/6.)).rgb; } c/=7.;
    vec2 v=vUv-.5; c*=1.-dot(v,v)*.62; float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,1.10); c*=mix(vec3(.965,.99,1.05),vec3(1.035,1.,.955),smoothstep(.03,.7,l)); c+=(h(vUv*711.+fract(uT))-.5)*.006*(1.+l); gl_FragColor=vec4(max(c,0.),1.); }` });
composer.addPass(lens); composer.addPass(new OutputPass());

const feeds = new Feeds(world, road), hud = new Hud(), demo = new Demo(), insets = { l: 0, t: 0, r: 0, b: 0 }; if (query.has('q')) world.fixed = +query.get('q');
const MODES = ['chase', 'low', 'front', 'top']; let mode = 0, still = 0, brake = 0, yaw = 0, pitch = 0, roll = 0, steer = 0, clock = null, level = 0, slow = 0, frames = 0, fpsT = 0;
const LEVELS = [1, 0.85, 0.72, 0.6, 0.5];
function resize() {
  const w = innerWidth, h = innerHeight, pr = Math.min(devicePixelRatio * (world.fixed ?? LEVELS[level]), 1080 / Math.min(w, h)); renderer.setPixelRatio(pr); renderer.setSize(w, h, false); composer.setPixelRatio(pr); composer.setSize(w, h); bloom.resolution.set(w / 2, h / 2); refl.setSize(Math.round(w * pr * 0.5), Math.round(h * pr * 0.5)); camera.aspect = w / h; lens.uniforms.uAsp.value = camera.aspect;
  glows.h = h * pr; document.documentElement.style.setProperty('--u', `${Math.min(h - insets.t - insets.b, (w - insets.l - insets.r) * 0.62) / 100}px`);
}
addEventListener('resize', resize);

/* Called by the Android host, and by the preview controls. */
window.engine = {
  push(d) { const { insets: i, ...r } = d; if (i) { Object.assign(insets, i); for (const k of 'ltrb') document.documentElement.style.setProperty(`--${k}`, `${insets[k]}px`); resize(); } if (r.plate !== undefined) hero.setPlate(r.plate); if (r.demo !== undefined && r.demo !== world.demo) { world.road = null; road.clearGeometry(); repop = true; } Object.assign(world, r); },
  camera() { mode = (mode + 1) % MODES.length; }, resetTrip() { world.trip = { dist: 0, time: 0, max: 0 }; }, setMode(m) { mode = Math.max(0, MODES.indexOf(m)); },
  demo: demo.o, world, road, traffic, sky, now: null, ready: false, get level() { return level; },
};
let repop = true; const cam = new THREE.Vector3(0, 2.3, 8), tgt = new THREE.Vector3(0, 1, -6), CP = new THREE.Vector3(), CT = new THREE.Vector3();

function timeNow() {
  if (window.engine.now) return window.engine.now; const n = Date.now(); if (!world.demo || demo.o.hour == null) return n; return n + (demo.o.hour - israelTime(n).hour) * 3600e3;
}
function step(dt, t) {
  const ms = timeNow(), il = israelTime(ms); if (world.demo) { demo.step(dt, world, road); if (demo.o.code == null) feeds.weather(Date.now()); } else feeds.tick(Date.now());
  const was = world.show; world.show = damp(world.show, world.speed, 5, dt); if (world.show < 0.12 && world.speed < 0.12) world.show = 0; const v = world.show;
  world.accel = damp(world.accel, world.accelRaw ?? (dt > 0 ? (v - was) / dt : 0), 5, dt); yaw = damp(yaw, v > 1 ? clamp(world.yaw, -0.8, 0.8) : 0, 4, dt); road.liveCurv = v > 2 ? clamp(yaw / v, -1 / 40, 1 / 40) : 0;
  world.gx = damp(world.gx, (yaw * v) / 9.81, 5, dt); if (v > 0.5) { world.trip.dist += v * dt; world.trip.time += dt; world.trip.max = Math.max(world.trip.max, v); }
  const R = world.road; road.configure({ lanes: R?.lanes ?? 2, divided: R?.divided ?? true, urban: R?.urban ?? false }); const tr = world.traffic, flowNow = tr.closed ? 1 : tr.current / 3.6;
  const lane = road.lanes < 2 ? 0 : v > flowNow + 3 ? 0 : Math.min(1, road.lanes - 1); if (lane !== road.egoLane && (lane >= road.lanes || (laneT += dt) > 5)) { road.egoLane = lane; laneT = 0; } else if (lane === road.egoLane) laneT = 0;
  road.update(v * dt, dt);
  // The car itself is the best probe there is: neighbours never drift far from our real speed.
  const flow = v < 1.2 ? Math.min(flowNow, 0.4) : clamp(flowNow, Math.max(0.5, v - 8), v + 8); traffic.setDemand({ flow: (effFlow = damp(effFlow, flow, 0.8, dt)), density: density(tr.closed ? 1 : tr.current, tr.free, tr.demand ?? 0.45) }); if (repop) { repop = false; road.urban = road.targetUrban; road.median = road.targetMedian; road.shoulder = road.targetShoulder; sky.urban = road.urban; sky.ready = false; snap = true; road.egoLat = road.laneCenter(road.egoLane); road.update(0, 1e3); effFlow = flow; traffic.setDemand({ flow, density: density(tr.current, tr.free, tr.demand ?? 0.45) }); traffic.populate(); }
  traffic.update(dt, v);

  const lat = world.pos?.lat ?? 32.07, lon = world.pos?.lon ?? 34.79, we = world.weather, head = (world.headDeg * Math.PI) / 180; wet = damp(wet, clamp(we.rain > 0.05 ? 0.55 + we.rain * 0.16 : 0), snap ? 1e3 : we.rain > 0.05 ? 0.12 : 0.012, dt); sky.urban = damp(sky.urban, road.urban, 1, dt);
  snap = false; sky.update(dt, t, { sun: sunPosition(ms, lat, lon), moon: moonPosition(ms, lat, lon), heading: head, cover: we.cloud, vis: we.vis, wind: we.wind, thunder: we.thunder }); const dark = sky.dark, ru = road.uniforms; ru.uWet.value = wet; ru.uTime.value = t; ru.uRain.value = clamp(we.rain / 3);
  glows.begin(); scenery.setSign({ name: R?.name, ref: R?.ref, cls: R?.cls, limit: R?.limit }); scenery.update(dt, t, { dark, month: il.month, wet, wind: we.wind, sun: sky.u.uSun.value, sunColor: sky.u.uSunCol.value }); traffic.draw(smooth(0.25, 0.6, dark), t);

  // Player's car: lights, suspension and steering follow the real car.
  const on = smooth(0.25, 0.55, dark), M = hero.mats; brake = damp(brake, world.accel < -0.7 || (v < 0.3 && world.source) ? 1 : 0, 10, dt); const L = hero.u; L.uCap.value = lerp(4, 0.9, dark); M.plate.emissiveIntensity = 0.16 * on;
  L.uTail.value.setRGB(2 + on * 2 + brake * 2.5, 0.55 + on * 0.2 + brake * 0.3, 0.1 + on * 0.08 + brake * 0.1); L.uBrake.value.setRGB(0.12 + on * 0.4 + brake * 3.4, 0.01 + brake * 0.1, 0.008 + brake * 0.05); L.uDrl.value.setRGB(3 - on * 0.6, 3.1 - on * 0.6, 3.25 - on * 0.5); L.uHead.value.setRGB(0.6 + 3.1 * on, 0.62 + 3.1 * on, 0.66 + 3.4 * on);
  const turn = v > 1 && v < 11 && Math.abs(yaw) > 0.16 ? Math.sign(yaw) : 0, bl = turn && t % 0.7 < 0.38; L.uInd.value.set(bl && turn < 0 ? 1 : 0, bl && turn > 0 ? 1 : 0);
  beam.intensity = 48 * on;  glows.pool(0, -13, 0, 8, 22, 0.16 * on, 0.165 * on, 0.18 * on); glows.pool(0, 3.7, 0, 3.4, 4.2, (0.09 + 0.16 * brake) * on, 0.003 * on, 0.002 * on); for (const q of [-1, 1]) if (brake > 0.05) glows.add(q * 0.33, 0.99, 2.45, 0.03 * brake + 0.03 * on, 0.002, 0.001, 0.8);
  pitch = damp(pitch, clamp(-world.accel * 0.0065, -0.03, 0.035), 5, dt); roll = damp(roll, clamp(world.gx * 0.07, -0.04, 0.04), 4, dt); const buzz = clamp(v / 30); hero.body.rotation.set(-pitch, 0, roll); hero.body.position.y = Math.sin(t * 13) * 0.0016 * buzz + Math.sin(t * 7.3) * 0.0024 * buzz;
  const drift = road.egoLat - lastLat; lastLat = road.egoLat; const ly = dt > 0 && dt < 0.5 && v > 1 ? clamp(drift / dt / v, -0.06, 0.06) : 0; hero.root.rotation.y = damp(hero.root.rotation.y, -ly, 5, dt); steer = damp(steer, v > 0.5 ? clamp(Math.atan((2.9 * yaw) / Math.max(v, 1.5)) + ly, -0.55, 0.55) : steer, 6, dt); spin += (v * dt) / HERO.wr; for (const w of hero.wheels) { w.spin.rotation.z = -spin * w.side; if (w.front) w.piv.rotation.y = -steer; }
  rain.update(dt, we.rain, v, we.wind, scene.fog.color, sky.night);

  // Camera. After a while at a standstill it slowly circles the car.
  still = v < 0.3 ? still + dt : 0; const g = smooth(0, 33, v), m = MODES[mode]; if (still > 20 && m === 'chase') { const a = 0.5 + (still - 20) * 0.1; CP.set(Math.sin(a) * 6.6, 1.5 + Math.sin(still * 0.07) * 0.5, Math.cos(a) * 6.6); CT.set(0, 0.72, 0); }
  else if (m === 'chase') { CP.set(-world.gx * 1.1 + 0.0, 2.12 + g * 0.2, 7.35 + g * 0.9 - world.accel * 0.12); CT.set(yaw * 6, 1.12, -9); } else if (m === 'low') { CP.set(2.05, 0.95, 5.7); CT.set(-0.6, 0.9, -4); } else if (m === 'front') { CP.set(-2.0, 1.0, -6.4); CT.set(0.25, 0.72, 0.2); } else { CP.set(0, 42, 20); CT.set(0, 0, -19); }
  cam.x = damp(cam.x, CP.x, 2.6, dt); cam.y = damp(cam.y, CP.y, 2.6, dt); cam.z = damp(cam.z, CP.z, 2.6, dt); tgt.x = damp(tgt.x, CT.x, 3, dt); tgt.y = damp(tgt.y, CT.y, 3, dt); tgt.z = damp(tgt.z, CT.z, 3, dt); camera.position.copy(cam); const sh = buzz * 0.006; camera.position.x += Math.sin(t * 9.1) * sh; camera.position.y += Math.sin(t * 11.7) * sh; look.copy(tgt); camera.fov = damp(camera.fov, m === 'chase' ? 44 + g * 13 : 44, 2, dt); camera.updateProjectionMatrix(); camera.lookAt(look); camera.updateMatrixWorld();
  lens.uniforms.uT.value = t % 1000; lens.uniforms.uSpeed.value = m === 'chase' ? smooth(12, 42, v) : 0; lens.uniforms.uRain.value = clamp(we.rain / 4, 0, 1) * (m === 'chase' ? 1 : 0.6); bloom.strength = lerp(0.14, 0.42, dark); bloom.threshold = lerp(1.6, 0.9, dark); renderer.toneMappingExposure = sky.exposure; glows.end(glows.h, scene.fog.density); hud.update(dt, world, il, traffic.visible);
}
let snap = true, laneT = 0, effFlow = 20, wet = 0, lastLat = 0, spin = 0;
function draw() { renderer.info.reset(); const on = wet > 0.04 && level < 4; road.uniforms.uReflOn.value = on ? 1 : 0; if (level < 3) renderCube(faces ? 1 : 6); else hero.u.uLive.value = 0; if (on) renderMirror(); composer.render(); }
function frame(ms) {
  requestAnimationFrame(frame); if (window.engine.paused) return; const t = ms / 1000, dt = clock == null ? 0.016 : Math.min(t - clock, 0.1), raw = clock == null ? 0 : t - clock; clock = t; step(dt, t); draw(); window.engine.ready = true;
  // Hold a steady frame rate: step the resolution down when the phone falls behind.
  frames++; fpsT += raw; if (fpsT > 3) { const fps = frames / fpsT; window.engine.fps = fps; slow = fps < 26 ? slow + 1 : 0; if (slow >= 2 && level < LEVELS.length - 1 && world.fixed == null) { level++; slow = 0; traffic.reach = 48 - level * 8; scenery.reach = 62 - level * 11; resize(); } frames = fpsT = 0; }
}
window.engine.step = (dt, t) => { step(dt, t); }; window.engine.draw = draw; window.engine.info = renderer.info; window.engine.cam = { camera, cam, tgt, look, hero };
document.fonts.load('700 40px "Heebo Variable"', 'אZ0').catch(() => {}).finally(() => { scenery.key = null; resize(); host?.ready(); bar?.remove(); if (!query.has('manual')) requestAnimationFrame(frame); else window.engine.ready = true; });

/* Preview controls: only in demo mode, never on the car screen. */
const ui = document.getElementById('demo'); ui.hidden = !world.demo || query.has('clean'); document.body.classList.toggle('has-demo', !ui.hidden);
// Parked in the real car: a simulated drive under the real clock, weather and usual traffic for the hour.
if (query.has('park')) { const f = ui.elements, n = israelTime(Date.now()); demo.o.code = null; f.code.options[0].hidden = false; f.code.value = 'real'; f.hour.value = n.hour; f.load.value = demo.o.load = typicalDemand(n) * 0.8; }
ui.addEventListener('input', (e) => { const k = e.target.name, v = e.target.value; demo.o[k] = k === 'scene' ? v : v === 'real' ? null : k === 'hour' ? (+v) : +v; if (k === 'scene') { demo.curv = false; repop = true; } });
document.getElementById('cam').addEventListener('click', () => window.engine.camera());
