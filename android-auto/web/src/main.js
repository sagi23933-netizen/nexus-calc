import '@fontsource-variable/heebo';
import './style.css';
import * as THREE from 'three';
import { Post } from './post.js';
import { Quality } from './quality.js';
import { noiseTexture } from './noise.js';
import { Road } from './road.js';
import { buildHero, HERO } from './hero.js';
import { Traffic, density } from './traffic.js';
import { Glows, Rain, Sky } from './sky.js';
import { Scenery } from './scenery.js';
import { Feeds } from './feeds.js';
import { Hud } from './hud.js';
import { Demo } from './demo.js';
import { Menu } from './menu.js';
import { loadAssets } from './assets.js';
import { israelTime, moonPosition, sunPosition } from './sun.js';
import { clamp, damp, lerp, smooth } from './util.js';

const host = window.CarHost, query = new URLSearchParams(location.search);
const world = { speed: 0, show: 0, accel: 0, accelRaw: null, yaw: 0, headDeg: 0, pos: null, source: null, gx: 0, road: null, ahead: null, key: '', perm: null, demo: query.has('demo'), traffic: { live: false, current: 80, free: 90, demand: 0.4 }, weather: { code: 1, temp: null, cloud: 0.2, rain: 0, vis: 20000, wind: 2 }, trip: { dist: 0, time: 0, max: 0 } };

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


/* Three views of the world: layer 0 is what the camera sees, 1 what wet asphalt mirrors, 2 what the paint mirrors, 3 trees for the better mirrors. */
const also = (layer, ...list) => list.flat().forEach((x) => x.layers.enable(layer));
{
  const S = scenery.sets, solid = [...scenery.blocks, ...Object.keys(S).filter((k) => /^(apt|off)/.test(k))].map((k) => S[k].parts[0]), ground = [road.mesh, ...scenery.terrain.map((t) => t.mesh)];
  also(1, sky.dome, road.jersey, S.wall.parts, solid, scenery.poles, scenery.lamps, glows.pts, hero.ghost, hero.fixtures, traffic.all.flatMap((t) => t.parts.filter((q) => q.body || q.lamp).map((q) => q.mesh)));
  also(2, sky.dome, road.jersey, S.wall.parts, solid, scenery.poles, glows.pts, ground);
  also(3, Object.keys(S).filter((k) => /palm|tree|pine|cypress/.test(k)).flatMap((k) => S[k].parts));
  scene.traverse((x) => { if (x.isLight) { x.layers.enable(1); x.layers.enable(2); } });
}

/* What the paint mirrors: the real surroundings, one cube face at a time. */
const cubeRT = new THREE.WebGLCubeRenderTarget(192, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cube = new THREE.CubeCamera(0.5, 420, cubeRT); cube.position.set(0, 1.0, 0); scene.add(cube); hero.u.uCube.value = cubeRT.texture; cube.children.forEach((c) => c.layers.set(2)); let face = 0, faces = 0;
function renderCube(n) {
  if (cube.coordinateSystem !== renderer.coordinateSystem) { cube.coordinateSystem = renderer.coordinateSystem; cube.updateCoordinateSystem(); } cube.updateMatrixWorld();
  const ro = road.uniforms.uReflOn.value; renderer.shadowMap.autoUpdate = false; road.uniforms.uReflOn.value = 0;
  for (let i = 0; i < n; i++) { face = (face + 1) % 6; cubeRT.texture.generateMipmaps = face === 5; renderer.setRenderTarget(cubeRT, face); renderer.render(scene, cube.children[face]); faces++; }
  renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = true; road.uniforms.uReflOn.value = ro; hero.u.uLive.value = faces > 5 ? 1 : 0;
}

/* Planar reflection for wet asphalt. */
const mirror = new THREE.PerspectiveCamera(), refl = new THREE.WebGLRenderTarget(512, 288, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); road.uniforms.uRefl.value = refl.texture; mirror.layers.set(1);
const look = new THREE.Vector3(), bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
function renderMirror() {
  mirror.position.set(camera.position.x, -camera.position.y, camera.position.z); mirror.up.set(0, -1, 0); mirror.lookAt(look.x, -look.y, look.z); mirror.projectionMatrix.copy(camera.projectionMatrix); mirror.projectionMatrixInverse.copy(camera.projectionMatrixInverse); mirror.updateMatrixWorld();
  road.uniforms.uReflMat.value.copy(bias).multiply(mirror.projectionMatrix).multiply(mirror.matrixWorldInverse);
  renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(refl); renderer.render(scene, mirror); renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = true;
}

/* By day the sun casts shadows and no lamp burns; by night the lamps light the scene and nothing casts. Shading only ever pays for one of the two. */
let lit = -1, pending = false; const lamps = [beam, ...scenery.lights];
const setLit = (n) => { sky.sun.castShadow = !n; for (const l of lamps) l.visible = !!n; };
function switchLights(now) {
  const want = sky.dark > (lit === 1 ? 0.34 : 0.42) ? 1 : 0; if (want === lit || pending) return; if (lit < 0 || now) { lit = want; setLit(lit); return; }
  pending = true; setLit(want); renderer.setRenderTarget(post.rt); const ready = renderer.compileAsync(scene, camera); renderer.setRenderTarget(null); setLit(lit); ready.finally(() => { pending = false; lit = want; setLit(lit); }); // no stutter at dusk
}

const post = new Post(renderer), lens = post.u;

const feeds = new Feeds(world, road), hud = new Hud(), demo = new Demo(), insets = { l: 0, t: 0, r: 0, b: 0 };
const MODES = ['chase', 'low', 'front', 'top']; let mode = 0, still = 0, brake = 0, yaw = 0, pitch = 0, roll = 0, steer = 0, clock = null, tick = 0;
const quality = new Quality(host ? 2 : 0, query.has('q') ? +query.get('q') : null, () => resize());
function resize() {
  const w = innerWidth, h = innerHeight, q = quality.now, pr = Math.min(devicePixelRatio, q.h / Math.min(w, h)), W = Math.round(w * pr), Hh = Math.round(h * pr); renderer.setPixelRatio(1); renderer.setSize(W, Hh, false); post.setSize(W, Hh, q.samples); lens.uSharp.value = q.sharp; refl.setSize(Math.max(8, Math.round(W * q.mirror)), Math.max(8, Math.round(Hh * q.mirror))); camera.aspect = w / h;
  traffic.reach = q.cars; scenery.reach = q.plants; scenery.far = q.far; hero.detail(q.hero); q.trees ? mirror.layers.enable(3) : mirror.layers.disable(3);
  const sh = sky.sun.shadow; if (sh.mapSize.x !== q.shadow) { sh.mapSize.set(q.shadow, q.shadow); sh.map?.dispose(); sh.map = null; } sh.normalBias = 90 / q.shadow; road.uniforms.uFine.value = q.fine ? 1 : 0;
  glows.h = Hh; document.documentElement.style.setProperty('--u', `${Math.min(h - insets.t - insets.b, (w - insets.l - insets.r) * 0.62) / 100}px`);
}
addEventListener('resize', resize);

/* Called by the Android host, and by the preview controls. */
window.engine = {
  push(d) {
    const { insets: i, ...r } = d; if (world.demo && r.demo !== false) for (const k of ['speed', 'yaw', 'headDeg', 'source']) delete r[k]; // a test drive has its own motion
    if (r.key !== undefined && r.key !== world.key) feeds.retry('flow');
    if (i) { Object.assign(insets, i); for (const k of 'ltrb') document.documentElement.style.setProperty(`--${k}`, `${insets[k]}px`); resize(); } if (r.plate !== undefined) hero.setPlate(r.plate); if (r.demo !== undefined && r.demo !== world.demo) {
      Object.assign(world, { road: null, ahead: null, speed: 0, yaw: 0, accelRaw: null, source: null, weather: feeds.sky ?? { ...world.weather, live: false, temp: null } }); demo.curv = false; road.clearGeometry(); repop = true; }
    Object.assign(world, r);
  },
  replant() { demo.curv = false; repop = true; },
  camera() { mode = (mode + 1) % MODES.length; }, resetTrip() { world.trip = { dist: 0, time: 0, max: 0 }; }, setMode(m) { mode = Math.max(0, MODES.indexOf(m)); },
  demo: demo.o, world, road, traffic, sky, now: null, ready: false, quality,
};
let repop = true; const cam = new THREE.Vector3(0, 2.3, 8), tgt = new THREE.Vector3(0, 1, -6), CP = new THREE.Vector3(), CT = new THREE.Vector3();

function timeNow() {
  if (window.engine.now) return window.engine.now; const n = Date.now(); if (!world.demo || demo.o.hour == null) return n; return n + (demo.o.hour - israelTime(n).hour) * 3600e3;
}
function step(dt, t) {
  const ms = timeNow(), il = israelTime(ms); if (world.demo) { demo.step(dt, world, road); feeds.weather(Date.now()); if (demo.o.code == null && feeds.sky) world.weather = feeds.sky; } else feeds.tick(Date.now());
  const was = world.show; world.show = damp(world.show, world.speed, 5, dt); if (world.show < 0.12 && world.speed < 0.12) world.show = 0; const v = world.show;
  world.accel = damp(world.accel, world.accelRaw ?? (dt > 0 ? (v - was) / dt : 0), 5, dt); yaw = damp(yaw, v > 1 ? clamp(world.yaw, -0.8, 0.8) : 0, 4, dt); road.liveCurv = v > 2 ? clamp(yaw / v, -1 / 40, 1 / 40) : 0;
  world.gx = damp(world.gx, (yaw * v) / 9.81, 5, dt); if (v > 0.5) { world.trip.dist += v * dt; world.trip.time += dt; world.trip.max = Math.max(world.trip.max, v); }
  if (repop) road.pulled = !world.demo && v < 0.5; else if (v > 1.5) road.pulled = false; // parked: on the shoulder, while the real traffic passes
  const R = world.road; road.configure({ lanes: R?.lanes ?? 2, divided: R?.divided ?? true, urban: R?.urban ?? false, shoulder: road.pulled ? 2.8 : undefined }); const tr = world.traffic, flowNow = tr.closed ? 1 : tr.current / 3.6;
  const lane = road.lanes < 2 ? 0 : v > flowNow + 3 ? 0 : Math.min(1, road.lanes - 1); if (lane !== road.egoLane && (lane >= road.lanes || (laneT += dt) > 5)) { road.egoLane = lane; laneT = 0; } else if (lane === road.egoLane) laneT = 0;
  road.update(v * dt, dt);
  // The car itself is the best probe there is: neighbours never drift far from our real speed.
  const flow = road.pulled ? flowNow : v < 1.2 ? Math.min(flowNow, 0.4) : clamp(flowNow, Math.max(0.5, v - 8), v + 8); traffic.setDemand({ flow: (effFlow = damp(effFlow, flow, 0.8, dt)), density: density(tr.closed ? 1 : tr.current, tr.free, tr.demand ?? 0.45) }); if (repop) { repop = false; road.urban = road.targetUrban; road.median = road.targetMedian; road.shoulder = road.targetShoulder; sky.urban = road.urban; sky.ready = false; snap = true; road.egoLat = road.pulled ? road.rightEdge + 1.35 : road.laneCenter(road.egoLane); road.update(0, 1e3); effFlow = flow; traffic.setDemand({ flow, density: density(tr.current, tr.free, tr.demand ?? 0.45) }); traffic.populate(); }
  traffic.update(dt, v);

  const lat = world.pos?.lat ?? 32.07, lon = world.pos?.lon ?? 34.79, we = world.weather, head = (world.headDeg * Math.PI) / 180; wet = damp(wet, clamp(we.rain > 0.05 ? 0.55 + we.rain * 0.16 : 0), snap ? 1e3 : we.rain > 0.05 ? 0.12 : 0.012, dt); sky.urban = damp(sky.urban, road.urban, 1, dt);
  snap = false; sky.update(dt, t, { sun: sunPosition(ms, lat, lon), moon: moonPosition(ms, lat, lon), heading: head, cover: we.cloud, vis: we.vis, wind: we.wind, thunder: we.thunder }); const dark = sky.dark, ru = road.uniforms; switchLights(!!window.engine.manual); ru.uWet.value = wet; ru.uTime.value = t; ru.uRain.value = clamp(we.rain / 3);
  glows.begin(); scenery.setSign({ name: R?.name, ref: R?.ref, cls: R?.cls, limit: R?.limit }); scenery.update(dt, t, { dark, night: sky.night, month: il.month, wet, wind: we.wind, sun: sky.u.uSun.value, sunColor: sky.u.uSunCol.value }); traffic.draw(smooth(0.25, 0.6, dark), t);

  // Player's car: lights, suspension and steering follow the real car.
  const on = smooth(0.25, 0.55, dark), M = hero.mats; brake = damp(brake, world.accel < -0.7 || (v < 0.3 && world.source) ? 1 : 0, 10, dt); const L = hero.u; L.uCap.value = lerp(4, 0.9, dark); M.plate.emissiveIntensity = 0.16 * on;
  L.uTail.value.setRGB(2 + on * 2 + brake * 2.5, 0.55 + on * 0.2 + brake * 0.3, 0.1 + on * 0.08 + brake * 0.1); L.uBrake.value.setRGB(0.12 + on * 0.4 + brake * 3.4, 0.01 + brake * 0.1, 0.008 + brake * 0.05); L.uDrl.value.setRGB(3 - on * 0.6, 3.1 - on * 0.6, 3.25 - on * 0.5); L.uHead.value.setRGB(0.6 + 3.1 * on, 0.62 + 3.1 * on, 0.66 + 3.4 * on);
  const turn = v > 1 && v < 11 && Math.abs(yaw) > 0.16 ? Math.sign(yaw) : 0, bl = turn && t % 0.7 < 0.38; L.uInd.value.set(bl && turn < 0 ? 1 : 0, bl && turn > 0 ? 1 : 0);
  beam.intensity = 48 * on;  const pl = on * lerp(0.35, 1, sky.night); glows.pool(0, -13, 0, 8, 22, 0.16 * pl, 0.165 * pl, 0.18 * pl); glows.pool(0, 3.7, 0, 3.4, 4.2, (0.09 + 0.16 * brake) * pl, 0.003 * pl, 0.002 * pl); for (const q of [-1, 1]) if (brake > 0.05) glows.add(q * 0.33, 0.99, 2.45, 0.03 * brake + 0.03 * on, 0.002, 0.001, 0.8);
  pitch = damp(pitch, clamp(-world.accel * 0.0065, -0.03, 0.035), 5, dt); roll = damp(roll, clamp(world.gx * 0.07, -0.04, 0.04), 4, dt); const buzz = clamp(v / 30); hero.body.rotation.set(-pitch, 0, roll); hero.body.position.y = Math.sin(t * 13) * 0.0016 * buzz + Math.sin(t * 7.3) * 0.0024 * buzz;
  const drift = road.egoLat - lastLat; lastLat = road.egoLat; const ly = dt > 0 && dt < 0.5 && v > 1 ? clamp(drift / dt / v, -0.06, 0.06) : 0; hero.root.rotation.y = damp(hero.root.rotation.y, -ly, 5, dt); steer = damp(steer, v > 0.5 ? clamp(Math.atan((2.9 * yaw) / Math.max(v, 1.5)) + ly, -0.55, 0.55) : steer, 6, dt); spin += (v * dt) / HERO.wr; for (const w of hero.wheels) { w.spin.rotation.z = -spin * w.side; if (w.front) w.piv.rotation.y = -steer; }
  rain.update(dt, we.rain, v, we.wind, scene.fog.color, sky.night);

  // Camera. After a while at a standstill it slowly circles the car.
  still = v < 0.3 ? still + dt : 0; const g = smooth(0, 33, v), m = MODES[mode]; let cut = false; if (road.pulled && m === 'chase') { // two slow shots from the shoulder, clear of the lanes
    const n = Math.floor(still / 16), a = (still % 16) / 16; cut = n !== shot; shot = n; if (n % 2) { CP.set(-1.5 + a * 0.9, 0.95 + a * 0.35, -5.9 - a * 0.9); CT.set(0.1, 0.78, 0); } else { CP.set(-1.1 + a * 1.1, 1.9 - a * 0.45, 7.2 - a * 1.1); CT.set(-0.5 + a * 0.3, 0.95, -5); } }
  else if (still > 20 && m === 'chase') { const a = 0.5 + (still - 20) * 0.1; CP.set(Math.sin(a) * 6.6, 1.5 + Math.sin(still * 0.07) * 0.5, Math.cos(a) * 6.6); CT.set(0, 0.72, 0); }
  else if (m === 'chase') { CP.set(-world.gx * 1.1 + 0.0, 2.12 + g * 0.2, 7.35 + g * 0.9 - world.accel * 0.12); CT.set(yaw * 6, 1.12, -9); } else if (m === 'low') { CP.set(2.05, 0.95, 5.7); CT.set(-0.6, 0.9, -4); } else if (m === 'front') { CP.set(-2.0, 1.0, -6.4); CT.set(0.25, 0.72, 0.2); } else { CP.set(0, 42, 20); CT.set(0, 0, -19); }
  if (cut) { cam.copy(CP); tgt.copy(CT); }
  cam.x = damp(cam.x, CP.x, 2.6, dt); cam.y = damp(cam.y, CP.y, 2.6, dt); cam.z = damp(cam.z, CP.z, 2.6, dt); tgt.x = damp(tgt.x, CT.x, 3, dt); tgt.y = damp(tgt.y, CT.y, 3, dt); tgt.z = damp(tgt.z, CT.z, 3, dt); camera.position.copy(cam); const sh = buzz * 0.006; camera.position.x += Math.sin(t * 9.1) * sh; camera.position.y += Math.sin(t * 11.7) * sh; look.copy(tgt); camera.fov = damp(camera.fov, m === 'chase' ? 44 + g * 13 : 44, 2, dt); camera.updateProjectionMatrix(); camera.lookAt(look); camera.updateMatrixWorld();
  lens.uT.value = t % 1000; lens.uSpeed.value = m === 'chase' ? smooth(12, 42, v) : 0; lens.uRain.value = clamp(we.rain / 4, 0, 1) * (m === 'chase' ? 1 : 0.6); lens.uGlow.value = lerp(0.05, 0.16, dark); post.threshold = lerp(1.6, 0.9, dark); renderer.toneMappingExposure = sky.exposure; glows.end(glows.h, scene.fog.density); hud.update(dt, world, il, traffic.visible);
}
let shot = -1, snap = true, laneT = 0, effFlow = 20, wet = 0, lastLat = 0, spin = 0;
function draw() {
  const q = quality.now, on = wet > 0.04 && q.mirror > 0; renderer.info.reset(); road.uniforms.uReflOn.value = on ? 1 : 0; tick++;
  if (q.cube) { if (faces < 6) renderCube(6); else if (tick % q.cube === 0) renderCube(1); } else hero.u.uLive.value = 0;
  if (on) renderMirror(); post.render(scene, camera);
}
function frame(ms) {
  requestAnimationFrame(frame); if (window.engine.paused || document.hidden) { clock = null; return; } if (quality.skip(ms)) return;
  const t = ms / 1000, raw = clock == null ? 0 : t - clock, dt = clock == null ? 0.016 : Math.min(raw, 0.2); clock = t; step(dt, t); draw(); window.engine.ready = true; quality.measure(raw);
}
window.engine.step = (dt, t) => { step(dt, t); }; window.engine.draw = draw; window.engine.info = renderer.info; window.engine.renderer = renderer; window.engine.scene = scene; window.engine.cam = { camera, cam, tgt, look, hero };
document.fonts.load('700 40px "Heebo Variable"', 'אZ0').catch(() => {}).finally(() => { scenery.key = null; window.engine.manual = query.has('manual'); resize(); host?.ready(); bar?.remove(); if (!query.has('manual')) requestAnimationFrame(frame); else window.engine.ready = true; });

if (query.has('clean') || query.has('surface')) document.getElementById('menuBtn').hidden = true; // the navigation surface has its own buttons
const menu = new Menu(window.engine, { feeds, onTest: (v) => window.engine.push({ demo: v }), onCamera: (v) => window.engine.setMode(v), onQuality: (v) => quality.hold(v === 'auto' ? null : +v) });
if (world.demo) { menu.pick('test', 'on'); } setInterval(() => menu.update(), 500);
