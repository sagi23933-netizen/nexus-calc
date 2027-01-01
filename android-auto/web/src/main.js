import '@fontsource-variable/heebo';
import '@fontsource/arimo/latin-700.css';
import '@fontsource/arimo/latin-ext-700.css';
import '@fontsource/noto-sans-arabic/arabic-700.css';
import './style.css';
import * as THREE from 'three';
import './crisp.js';
import { Post } from './post.js';
import { Quality } from './quality.js';
import { noiseTexture } from './noise.js';
import { Road } from './road.js';
import { buildHero, HERO } from './hero.js';
import { Traffic, density } from './traffic.js';
import { Glows, Rain, Sky } from './sky.js';
import { Scenery, through, veiled } from './scenery.js';
import { Feeds } from './feeds.js';
import { Hud } from './hud.js';
import { Menu } from './menu.js';
import { loadAssets } from './assets.js';
import { Streets } from './streets.js';
import { City } from './city.js';
import { Gov } from './gov.js';
import { Signs } from './signs.js';
import { work } from './work.js';
import { Hands, scroller, trip } from './car.js';
import { move, Nav } from './nav.js';
import { Drive, store } from './drive.js';
import { Finder } from './finder.js';
import { Track } from './track.js';
import { Place } from './place.js';
import { Line } from './line.js';
import { Guide } from './guide.js';
import { Glass } from './glass.js';
import { Rail } from './rail.js';
import { incidents } from './tomtom.js';
import { israelTime, moonPosition, sunPosition } from './sun.js';
import { angDiff } from './geo.js';
import { clamp, damp, lerp, smooth } from './util.js';

const host = window.CarHost, query = new URLSearchParams(location.search);
const world = { speed: 0, show: 0, accel: 0, accelRaw: null, yaw: 0, headDeg: 0, pos: null, here: null, source: null, gx: 0, road: null, key: '', perm: null, traffic: { live: false, current: null, free: 90 }, weather: { code: 1, temp: null, cloud: 0.2, rain: 0, vis: 20000, wind: 2 } };

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, depth: false, powerPreference: 'high-performance' }); renderer.debug.checkShaderErrors = !import.meta.env.PROD; canvas.addEventListener('webglcontextlost', () => { if (host) location.reload(); });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.info.autoReset = false;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.3, 1500), noise = noiseTexture();
const bar = document.getElementById('load'), assets = await loadAssets(Math.min(8, renderer.capabilities.getMaxAnisotropy()), (p) => bar?.style.setProperty('--p', p), (t) => renderer.initTexture(t));
const sky = new Sky(renderer, scene, noise, assets.sky), glows = new Glows(scene), road = new Road(noise, assets.tex), rain = new Rain(scene); scene.add(road.group);
const scenery = new Scenery(road, noise, glows, renderer.capabilities.getMaxAnisotropy(), assets); scene.add(scenery.group);
const traffic = new Traffic(road, glows, assets.models); scene.add(traffic.group); for (const m of new Set(traffic.all.flatMap((t) => t.parts.map((q) => q.mat)))) veiled(through(m, scenery.u, 0.62));
const gov = new Gov(), streets = new Streets(), place = new Place(streets, assets.tex, scenery.u, scenery.terrain[0].mesh.material, renderer.capabilities.getMaxAnisotropy()); scene.add(place.group); place.gov = gov; gov.start(); place.names.start(); scenery.clear = place.free; const guide = new Guide(road); scene.add(guide.group); const signs = new Signs(road, place); scene.add(signs.group);
/* Until the map has answered the car stands on a plain dark floor: a road that is not there is never drawn. */
const stage = new THREE.Mesh(new THREE.CircleGeometry(34, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.55, metalness: 0.1, transparent: true, fog: false, alphaMap: (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d'), g = c.createRadialGradient(128, 128, 20, 128, 128, 127); g.addColorStop(0, '#fff'); g.addColorStop(0.45, '#888'); g.addColorStop(1, '#000'); c.fillStyle = g; c.fillRect(0, 0, 256, 256); return new THREE.CanvasTexture(cv); })() })); stage.position.y = -0.02; stage.receiveShadow = true; scene.add(stage);
const hero = buildHero(); scene.add(hero.root);
const beam = new THREE.SpotLight(0xf2f5ff, 0, 95, 0.5, 0.75, 1.6); beam.position.set(0, 0.75, -2.2); beam.target.position.set(0, -0.3, -22); scene.add(beam, beam.target);


/* Three views of the world: layer 0 is what the camera sees, 1 what wet asphalt mirrors, 2 what the paint mirrors, 3 trees for the better mirrors. */
const also = (layer, ...list) => list.flat().forEach((x) => x.layers.enable(layer));
{
  place.mask = scenery.tu; const S = scenery.sets, ground = [road.mesh, ...scenery.terrain.map((t) => t.mesh)];
  also(1, sky.dome, road.jersey, scenery.poles, scenery.lamps, glows.pts, hero.ghost, hero.fixtures, traffic.all.flatMap((t) => t.parts.filter((q) => q.body || q.lamp).map((q) => q.mesh)));
  also(2, sky.dome, road.jersey, scenery.poles, glows.pts, ground, place.ground);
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

const feeds = new Feeds(world), hud = new Hud(), track = new Track(), surface = query.has('surface');
let voice = true; const say = (t) => { if (voice && host?.speak) host.speak(t); };
const nav = new Nav(world, { say, note: (t) => drive.toast(t), store }), city = new City(streets, world, nav, document.getElementById('map')), glass = new Glass(), drive = new Drive({ world, nav, city, gov, streets, glass }), rail = new Rail(glass, document.getElementById('rail'), () => !drive.open && !drive.planning && !city.want), insets = drive.insets; city.attach(canvas); world.saved = store.get('pose');
const MODES = ['above', 'chase', 'low', 'front', 'top']; let mode = 0, still = 0, brake = 0, yaw = 0, pitch = 0, roll = 0, steer = 0, clock = null, tick = 0;
const finder = new Finder({ world, gov, drive, store, send: (o) => host?.found?.(JSON.stringify(o)), done: () => host?.chosen?.() }); if (surface && host?.search) drive.ask = () => { finder.find(''); host.search(); };
const quality = new Quality(host ? 2 : 0, query.has('q') ? +query.get('q') : null, () => resize());
function resize() {
  const w = innerWidth, h = innerHeight, q = quality.now; drive.layout(w, h); city.resize(w, h, Math.min(devicePixelRatio, 1.5)); city.q = q.h > 600 ? 1536 : 1152;
  const full = Math.min(devicePixelRatio, 1440 / Math.min(w, h)), pr = Math.min(full, q.h / Math.min(w, h)), W = Math.round(w * pr), Hh = Math.round(h * pr); // the screen itself always gets every pixel it has; only the world behind the signs may be drawn smaller
  renderer.setPixelRatio(1); renderer.setSize(Math.round(w * full), Math.round(h * full), false); post.setSize(W, Hh, q.samples, canvas.width, canvas.height); lens.uSharp.value = q.sharp; refl.setSize(Math.max(8, Math.round(W * q.mirror)), Math.max(8, Math.round(Hh * q.mirror))); camera.aspect = w / h;
  traffic.reach = q.cars; scenery.reach = q.plants; scenery.far = q.far; hero.detail(q.hero); q.trees ? mirror.layers.enable(3) : mirror.layers.disable(3);
  const sh = sky.sun.shadow; if (sh.mapSize.x !== q.shadow) { sh.mapSize.set(q.shadow, q.shadow); sh.map?.dispose(); sh.map = null; } sh.normalBias = 90 / q.shadow; road.uniforms.uFine.value = q.fine ? 1 : 0;
  glows.h = Hh;
}
addEventListener('resize', resize); addEventListener('storage', (e) => { if (e.key === 'zeekr-self-nav') nav.follow(); }); // a destination chosen on the phone reaches the car's screen

/* Called by the Android host, and by the preview controls. */
window.engine = {
  push(d) {
    const { insets: i, busy, ...r } = d, key = r.key !== undefined && r.key !== world.key; if (key) feeds.retry('flow');
    if (i) { Object.assign(insets, i); for (const k of 'ltrb') document.documentElement.style.setProperty(`--${k}`, `${insets[k]}px`); resize(); }
    if (busy) { const S = document.documentElement.style; S.setProperty('--bt', `${busy.t}px`); S.setProperty('--br', `${busy.r}px`); } // the host's own buttons come and go over the corner of the signs
    if (r.plate !== undefined) hero.setPlate(r.plate); if (r.heat !== undefined) quality.heat(r.heat); if (r.pos) world.stale = false; Object.assign(world, r); if (key) { drive.replan(); again = true; }
    if (surface && !window.engine.manual && window.engine.ready && performance.now() - beat > 1200) { const n = performance.now(), dt = Math.min((n - beat) / 1000, 1.5); if (n - blind > 450) { blind = n; step(Math.min(dt, 0.5), n / 1000); } } // another app fills the car's screen: no pictures, but the way is still followed and spoken
  },
  /** Gestures as the car reports them: distances like a scroll's, factors above 1 closer. */
  drag(dx, dy) { const e = scroller(document); if (e) e.scrollTop += dy; else city.drag(-dx, -dy); }, pinch(k, x = -1, y = -1) { if (scroller(document)) { if (x >= 0) drive.touch(x, y); } else if (k > 0) city.zoomBy(1 / k); },
  /** The car's own keyboard: what was typed, and which line was touched. */
  find: (t) => finder.find(t), take: (i) => finder.take(i),
  traffic, camera() { mode = (mode + 1) % MODES.length; }, nav, city, drive, place, gov, signs, glass, rail, work, streets, line: () => line, toast: (t) => drive.toast(t), back: () => drive.back() || menu.back(), setMode(m) { mode = Math.max(0, MODES.indexOf(m)); },
  world, road, traffic, sky, now: null, ready: false, quality,
};
let repop = true, beat = 0, blind = 0; const hands = new Hands(); const cam = new THREE.Vector3(0, 2.3, 8), tgt = new THREE.Vector3(0, 1, -6), CP = new THREE.Vector3(), CT = new THREE.Vector3(), V0 = new THREE.Vector3(0, 0.9, 0);

const timeNow = () => window.engine.now ?? Date.now();
/* Which road is the car on, and what does the map know about it? */
const LA = {}, AT = { x: 0, y: 0, h: 0 }; let line = null, along = 0, again = false, lookT = 0, offT = 0, incT = 0, resumed = false, built = -1, poseAt = null, poseT = 0, intro = query.has('manual') && !query.has('intro') ? 0 : 1, introT = 0;
function follow(dt) {
  if (!world.pos && world.saved) { world.pos = { ...world.saved }; world.stale = true; } // the last known place, until the satellites answer
  const here = (world.here = track.update(world, dt, line && line.frame === place.frame ? roadHere : null)), now = Date.now(); if (!here) { line = null; road.follow(null); return; }
  feeds.tick(now); const [x, y] = place.locate(here, feeds), g = place.graph; if (intro === 1) { intro = 2; city.open(); city.b = 1; city.near = city.D = 1500; } if (!resumed && world.key) { resumed = true; nav.resume(); } nav.tick(now, dt); AT.x = x; AT.y = y; AT.h = (here.heading * Math.PI) / 180;
  if (!world.stale && here.moved && now - poseT > 5000 && (!poseAt || Math.hypot(x - poseAt[0], y - poseAt[1]) > 4)) { poseT = now; poseAt = [x, y]; store.set('pose', { lat: here.lat, lon: here.lon, heading: here.heading }); }
  if (world.key && (again || now - incT > 120000)) { again = false; incT = now; incidents(here, 9, world.key).then((l) => (city.incidents = l), () => {}); }
  const route = nav.route && !nav.view?.off ? nav.route : null, was = line; lookT -= dt;
  if (route && line?.source !== route) { line = new Line(route.ll.map(([a, b]) => place.frame.at(a, b)), route); line.frame = place.frame; along = line.locate(x, y, nav.s, 300, 900).d; }
  if (line && line.frame !== place.frame) line = null;
  if (line) { const l = line.locate(x, y, along); along += world.show * dt; along = Math.abs(l.d - along) > 40 ? l.d : damp(along, l.d, 3, dt); offT = Math.abs(l.off) > 24 || (here.moved && world.show > 2 && Math.abs(angDiff((line.at(along, LA).h * 180) / Math.PI, here.heading)) > 75) ? offT + dt : 0; }
  // Without a route: straight on, along the road the car is on.
  if (!route && lookT <= 0 && (!line || typeof line.source === 'object' || offT > 1.5 || (built !== g.version && line.len - along < 900) || line.len - along < 350)) { lookT = 1; const m = g.match(x, y, here.moved ? here.heading : null, world.road?.id, 50); if (m && (m.d < 17 || place.solid(0, 0))) { line = new Line(g.path(m), 'road'); line.frame = place.frame; built = g.version; along = line.locate(x, y, null).d; offT = 0; } else line = null; world.offroad = !line && g.ways.length > 0; }
  if (world.show > 2) here.moved = true; if (line) line.survey(g, along, place); if (!!line !== !!was) repop = true; road.follow(line, along);
  if (!line) { world.road = null; return; } world.offroad = false; const c = line.cell(Math.floor(along / 25)); if (!c) { world.road ??= null; return; }
  if (c !== follow.c || now - (follow.t ?? 0) > 2000) { follow.c = c; follow.t = now; const n = !c.name || !c.ref ? place.name(x, y, here.heading) : null; world.road = { ...c, name: c.name || n?.name || '', ref: c.ref || n?.ref || '', limit: c.limit ?? nav.view?.limit ?? null }; }
  if (now - (follow.w ?? 0) > 400) { follow.w = now; const s = world.road?.name, n = s && !world.offroad ? place.fronts.number(x, y, (a, b) => place.kerb(a, b)?.name === s) : ''; world.where = world.offroad ? '' : [s || (world.road?.ref ? `כביש ${world.road.ref}` : ''), n].filter(Boolean).join(' '); }
}
const roadHere = () => { const l = line.locate(AT.x, AT.y, along), q = line.at(l.d + 5, LA); return Math.abs(l.off) < 24 ? { heading: (q.h * 180) / Math.PI, off: l.off } : null; };
function step(dt, t) {
  const ms = timeNow(), il = israelTime(ms);
  const was = world.show; world.show = damp(world.show, world.speed, 5, dt); if (world.show < 0.12 && world.speed < 0.12) world.show = 0; const v = world.show;
  world.accel = damp(world.accel, world.accelRaw ?? (dt > 0 ? (v - was) / dt : 0), 5, dt); yaw = damp(yaw, v > 1 ? clamp(world.yaw, -0.8, 0.8) : 0, 4, dt); road.liveCurv = v > 2 ? clamp(yaw / v, -1 / 40, 1 / 40) : 0;
  world.gx = damp(world.gx, (yaw * v) / 9.81, 5, dt);
  if (repop) road.pulled = v < 0.5; else if (v > 1.5) road.pulled = false; // parked: on the shoulder, while the real traffic passes
  follow(dt); const R = world.road; road.configure(line && R?.cc !== undefined ? { lanes: R.lanes, left: R.left, median: R.median, urban: R.urban, shoulder: road.pulled ? 2.8 : R.shoulder } : { lanes: R?.lanes ?? 2, divided: R?.divided ?? true, urban: R?.urban ?? false, shoulder: road.pulled ? 2.8 : undefined }); const tr = world.traffic, known = line && (tr.closed || tr.current != null), flowNow = tr.closed ? 1 : (tr.current ?? tr.free) / 3.6, load = known ? density(tr.closed ? 1 : tr.current, tr.free) : 0;
  const side = nav.view && !nav.view.off && nav.view.dist < 450 ? move(nav.view.next) : null, lane = road.lanes < 2 ? 0 : side && side.icon !== 'straight' && side.icon !== 'pin' ? (side.side === 'left' ? 0 : road.lanes - 1) : v > flowNow + 3 ? 0 : Math.min(1, road.lanes - 1); if (lane !== road.egoLane && (road.egoLane >= road.lanes || ((laneT += dt) > (side ? 1.5 : 5) && traffic.clear(lane)))) { road.egoLane = lane; laneT = 0; } else if (lane === road.egoLane) laneT = 0;
  road.update(v * dt, dt); road.group.visible = scenery.group.visible = !!line; place.update(line ? road.place : AT, line, along, quality.now.far, road.pulled); if (!line) place.group.position.y = 0.05; stage.visible = !line && !place.group.visible; work.run(window.engine.manual ? 40 : city.covers ? 9 : 2.5);
  // The car itself is the best probe there is: neighbours never drift far from our real speed.
  const flow = road.pulled ? flowNow : v < 1.2 ? Math.min(flowNow, 0.4) : clamp(flowNow, Math.max(0.5, v - 8), v + 8); traffic.setDemand({ flow: (effFlow = damp(effFlow, flow, 0.8, dt)), density: load }); if (repop) { repop = false; road.urban = road.targetUrban; road.median = road.targetMedian; road.shoulder = road.targetShoulder; sky.urban = road.urban; sky.ready = false; snap = true; road.egoLat = road.pulled ? road.rightEdge + 1.35 : road.laneCenter(road.egoLane); road.update(0, 1e3); effFlow = flow; traffic.setDemand({ flow, density: load }); traffic.populate(); }
  traffic.update(dt, v);

  const lat = world.pos?.lat ?? 32.07, lon = world.pos?.lon ?? 34.79, we = world.weather, head = line ? road.heading : (world.headDeg * Math.PI) / 180; wet = damp(wet, clamp(we.rain > 0.05 ? 0.55 + we.rain * 0.16 : 0), snap ? 1e3 : we.rain > 0.05 ? 0.12 : 0.012, dt); sky.urban = damp(sky.urban, road.urban, 1, dt);
  snap = false; const sunNow = sunPosition(ms, lat, lon); sky.update(dt, t, { sun: sunNow, moon: moonPosition(ms, lat, lon), heading: head, cover: we.cloud, vis: we.vis, wind: we.wind, thunder: we.thunder }); const dark = sky.dark, ru = road.uniforms; switchLights(!!window.engine.manual); ru.uWet.value = place.uWet.value = wet; ru.uTime.value = t; ru.uRain.value = clamp(we.rain / 3);
  scenery.u.uNear.value = Math.max(0, cam.distanceTo(V0) - 2.4); glows.begin(); scenery.update(dt, t, { dark, night: sky.night, month: il.month, wet, wind: we.wind, sun: sky.u.uSun.value, sunColor: sky.u.uSunCol.value }); traffic.draw(smooth(0.25, 0.6, dark), t, cam);

  // Player's car: lights, suspension and steering follow the real car.
  const on = smooth(0.25, 0.55, dark), M = hero.mats; brake = damp(brake, world.accel < -0.7 || (v < 0.3 && world.source) ? 1 : 0, 10, dt); const L = hero.u; L.uCap.value = lerp(4, 0.9, dark); M.plate.emissiveIntensity = 0.16 * on;
  L.uTail.value.setRGB(2 + on * 2 + brake * 2.5, 0.55 + on * 0.2 + brake * 0.3, 0.1 + on * 0.08 + brake * 0.1); L.uBrake.value.setRGB(0.12 + on * 0.4 + brake * 3.4, 0.01 + brake * 0.1, 0.008 + brake * 0.05); L.uDrl.value.setRGB(3 - on * 0.6, 3.1 - on * 0.6, 3.25 - on * 0.5); L.uHead.value.setRGB(0.6 + 3.1 * on, 0.62 + 3.1 * on, 0.66 + 3.4 * on);
  const turn = v > 1 && v < 11 && Math.abs(yaw) > 0.16 ? Math.sign(yaw) : 0, bl = turn && t % 0.7 < 0.38; L.uInd.value.set(bl && turn < 0 ? 1 : 0, bl && turn > 0 ? 1 : 0);
  beam.intensity = 48 * on;  const pl = on * lerp(0.35, 1, sky.night); glows.pool(0, -13, 0, 8, 22, 0.16 * pl, 0.165 * pl, 0.18 * pl); glows.pool(0, 3.7, 0, 3.4, 4.2, (0.09 + 0.16 * brake) * pl, 0.003 * pl, 0.002 * pl); for (const q of [-1, 1]) if (brake > 0.05) glows.add(q * 0.33, 0.99, 2.45, 0.03 * brake + 0.03 * on, 0.002, 0.001, 0.8);
  pitch = damp(pitch, clamp(-world.accel * 0.0065, -0.03, 0.035), 5, dt); roll = damp(roll, clamp(world.gx * 0.07, -0.04, 0.04), 4, dt); const buzz = clamp(v / 30); hero.body.rotation.set(-pitch, 0, roll); hero.body.position.y = Math.sin(t * 13) * 0.0016 * buzz + Math.sin(t * 7.3) * 0.0024 * buzz;
  const drift = road.egoLat - lastLat; lastLat = road.egoLat; const ly = dt > 0 && dt < 0.5 && v > 1 ? clamp(drift / dt / v, -0.06, 0.06) : 0; hero.root.rotation.y = damp(hero.root.rotation.y, -ly, 5, dt); steer = damp(steer, v > 0.5 ? clamp(Math.atan((2.9 * yaw) / Math.max(v, 1.5)) + ly, -0.55, 0.55) : steer, 6, dt); hero.roll(v, dt, steer);
  rain.update(dt, we.rain, v, we.wind, scene.fog.color, sky.night);

  // Camera. After a while at a standstill it slowly circles the car.
  still = v < 0.3 ? still + dt : 0; const g = smooth(0, 33, v), m = MODES[mode]; let cut = false; if (road.pulled && m === 'chase' && !nav.on) { // two slow shots from the shoulder, clear of the lanes
    const n = Math.floor(still / 16), a = (still % 16) / 16; cut = n !== shot; shot = n; if (n % 2) { CP.set(-1.5 + a * 0.9, 0.95 + a * 0.35, -5.9 - a * 0.9); CT.set(0.1, 0.78, 0); } else { CP.set(-1.1 + a * 1.1, 1.9 - a * 0.45, 7.2 - a * 1.1); CT.set(-0.5 + a * 0.3, 0.95, -5); } }
  else if (still > 20 && m === 'chase' && !nav.on) { const a = 0.5 + (still - 20) * 0.1; CP.set(Math.sin(a) * 6.6, 1.5 + Math.sin(still * 0.07) * 0.5, Math.cos(a) * 6.6); CT.set(0, 0.72, 0); }
  else if ((still > 14 || !world.here) && m === 'above' && !nav.on && !document.body.classList.contains('in-menu') && !document.body.classList.contains('in-go') && !city.want) { const a = (world.here ? still - 14 : still + 9) * 0.07; let q = world.here ? 10.5 : 7.4; while (q > 4.6 && place.solid(Math.sin(a) * q, Math.cos(a) * q)) q -= 1.2; CP.set(Math.sin(a) * q, world.here ? 3.1 + Math.sin(still * 0.05) * 1.5 : 1.7, Math.cos(a) * q); CT.set(0, 0.9, 0); } // parked: once around the car, in the real street
  else if (m === 'above') { const near = nav.view && !nav.view.off ? smooth(140, 40, nav.view.dist) : 0; CP.set((-3.7 + g * 0.5) * (1 - near * 0.8) - world.gx * 1.6, 2.75 + g * 1.3 + near * 5.2, 7.4 + g * 2.4 + near * 5.4); CT.set(1.7 * (1 - near * 0.7) + yaw * 7 * (1 - near * 0.5), 0.75, -7.5 - g * 7 - near * 1.5); if (camera.aspect < 1) { CP.x *= 0.62; CP.y += 1.6; CP.z += 2.6; CT.z += 5.5; CT.y -= 0.7; CT.x += 0.3; } } // over the left shoulder, low enough to see the wheels turn; higher before a junction
  else if (m === 'chase') { CP.set(-world.gx * 1.1 + 0.0, 2.12 + g * 0.2, 7.35 + g * 0.9 - world.accel * 0.12); CT.set(yaw * 6, 1.12, -9); } else if (m === 'low') { CP.set(2.05, 0.95, 5.7); CT.set(-0.6, 0.9, -4); } else if (m === 'front') { CP.set(-2.0, 1.0, -6.4); CT.set(0.25, 0.72, 0.2); } else { CP.set(0, 42, 20); CT.set(0, 0, -19); }
  if (city.turn || city.tip) { if (performance.now() - city.touched > 3500) { city.turn = damp(city.turn, 0, 2, dt); city.tip = damp(city.tip, 0, 2, dt); if (Math.abs(city.turn) + Math.abs(city.tip) < 0.01) city.turn = city.tip = 0; } const q = Math.hypot(CP.x, CP.z), a = Math.atan2(CP.x, CP.z) + city.turn, k = clamp(Math.abs(city.turn) * 2 + Math.abs(city.tip)); CP.set(Math.sin(a) * q, Math.max(0.7, CP.y + city.tip * 7), Math.cos(a) * q); CT.lerp(V0, k); }
  if (cut) { cam.copy(CP); tgt.copy(CT); }
  cam.x = damp(cam.x, CP.x, 2.6, dt); cam.y = damp(cam.y, CP.y, 2.6, dt); cam.z = damp(cam.z, CP.z, 2.6, dt); tgt.x = damp(tgt.x, CT.x, 3, dt); tgt.y = damp(tgt.y, CT.y, 3, dt); tgt.z = damp(tgt.z, CT.z, 3, dt); camera.position.copy(cam); const sh = buzz * 0.006; camera.position.x += Math.sin(t * 9.1) * sh; camera.position.y += Math.sin(t * 11.7) * sh; look.copy(tgt); camera.fov = damp(camera.fov, m === 'chase' ? 44 + g * 13 : m === 'above' ? 46 + g * 6 : 44, 2, dt); camera.near = 0.3; camera.far = 1500; camera.updateProjectionMatrix(); camera.lookAt(look); camera.updateMatrixWorld(); const up = performance.now() - city.touched; if (intro === 2 && ((introT += dt) > (v > 3 ? 3.5 : 8) || (introT > 1.6 && warm === 2))) { intro = 0; city.close(); city.near = null; } else if (!intro && city.want && !drive.planning && !document.body.classList.contains('in-go') && up > (v > 2 ? 12000 : 60000)) city.close(); city.update(dt, t, { o: world.here ? (line ? road.place : AT) : null, frame: place.frame, camera, look, exposure: sky.exposure });
  lens.uT.value = t % 1000; lens.uSpeed.value = m === 'chase' ? smooth(12, 42, v) : 0; lens.uRain.value = clamp(we.rain / 4, 0, 1) * (m === 'chase' ? 1 : 0.6); lens.uGlow.value = lerp(0.05, 0.16, dark); post.threshold = city.covers ? 0.55 / Math.max(sky.exposure, 0.05) : lerp(1.6, 0.9, dark); renderer.toneMappingExposure = sky.exposure; glows.end(glows.h, scene.fog.density); guide.update(dt, t, nav.view, { speed: v, exposure: sky.exposure, eye: camera.position }); signs.update(dt, t, { line, along, name: world.road?.name, nav, incidents: city.incidents, exposure: sky.exposure, dark }); world.alert = line ? place.alerts?.find((a) => a.d > along + 5 && a.d < along + clamp(v * 22, 200, 700)) ?? null : null; if (world.alert) world.alert.dist = world.alert.d - along; hud.update(world, il, sunNow.el > -0.014, line ? ((place.alerts ?? []).find((a) => a.kind === 'traffic_signals' && a.d > along + 1)?.d ?? Infinity) - along : null); warn();
  if ((uiT += dt) > 0.12) { uiT = 0; drive.update(); rail.update({ signs: line ? signs.all : null, along, camera, matrix: place.group.matrixWorld, W: innerWidth, H: innerHeight, g: drive.g }); }
  const gloom = Math.max(dark, smooth(0.2, 0.6, city.b)), night = gloom > (nightly ? 0.4 : 0.5); if (night !== nightly) { nightly = night; document.body.classList.toggle('night', night); } tone = damp(tone, night ? 1 : 0, 5, dt); glass.update(dt, { W: innerWidth, H: innerHeight, g: drive.g, dark: tone, sun: sunNow.az - head });
}
let uiT = 0, warned = null, nightly = false, tone = 0; function warn() { const a = world.alert; if (a?.kind === 'speed_camera' && a.d !== warned && world.show > 4) { warned = a.d; say('מצלמת מהירות לפניכם'); } }
let shot = -1, snap = true, laneT = 0, effFlow = 20, wet = 0, lastLat = 0;
/* While the city covers the street, get everything in the street ready, so that the dive down to the car is smooth. */
let warm = 0; function prepare() { warm = 1; renderer.setRenderTarget(post.rt); const r = renderer.compileAsync(scene, camera); renderer.setRenderTarget(null); r.catch(() => {}).finally(() => { warm = 2; }); }
function draw() {
  const q = quality.now, sky2 = city.covers, on = !sky2 && wet > 0.04 && q.mirror > 0; renderer.info.reset(); road.uniforms.uReflOn.value = on ? 1 : 0; tick++; if (!warm && sky2 && (line || world.offroad) && place.settled) prepare();
  if (sky2) { /* nothing of the street is in sight */ } else if (q.cube) { if (faces < 6) renderCube(6); else if (tick % q.cube === 0) renderCube(1); } else hero.u.uLive.value = 0;
  if (on) renderMirror(); post.render(sky2 ? null : scene, camera, city.shown ? city.scene : null, glass);
}
function frame(ms) {
  requestAnimationFrame(frame); if (window.engine.paused || document.hidden) { clock = null; return; } if (quality.skip(ms)) return; const calm = drive.open && !drive.planning && ms - touched > 900; if (calm && ms - drawn < 90) return; drawn = ms; // behind a panel the world moves slowly, so that the panel itself answers at once
  beat = performance.now(); const t = ms / 1000, raw = clock == null ? 0 : t - clock, dt = clock == null ? 0.016 : Math.min(raw, 0.2); clock = t; step(dt, t); draw(); window.engine.ready = true; if (!calm) quality.measure(raw);
}
let drawn = 0, touched = 0; for (const n of ['pointerdown', 'pointerup', 'click', 'scroll']) addEventListener(n, (e) => { touched = e.timeStamp; }, { capture: true, passive: true });
window.engine.step = (dt, t) => { step(dt, t); }; window.engine.draw = draw; window.engine.info = renderer.info; window.engine.renderer = renderer; window.engine.scene = scene; window.engine.cam = { camera, cam, tgt, look, hero };
Promise.all([['"Heebo Variable"', 'אZ0'], ['Arimo', 'Aa0'], ['"Noto Sans Arabic"', 'بي']].map(([f, t]) => document.fonts.load(`700 40px ${f}`, t))).catch(() => {}).finally(() => { window.engine.manual = query.has('manual'); resize(); host?.ready(); bar?.classList.add('out'); setTimeout(() => bar?.remove(), 1000); if (!query.has('manual')) requestAnimationFrame(frame); else window.engine.ready = true; });

if (query.has('clean')) document.getElementById('dock').hidden = true;
const menu = new Menu(window.engine, { feeds, onCamera: (v) => window.engine.setMode(v), onQuality: (v) => quality.hold(v === 'auto' ? null : +v), onVoice: (v) => { voice = v === 'on'; }, onRoute: (k, v) => { nav.opts[k] = v === 'on'; drive.replan(); } });
setInterval(() => menu.update(), 500);
if (surface) { document.body.classList.add('car'); let told = ''; setInterval(() => { document.body.classList.toggle('rolling', hands.update(world.speed, 0.5)); const j = nav.on ? trip(nav.view, nav.dest, world.road?.name) : null, s = j ? JSON.stringify(j) : ''; if (nav.on && !j) return; if (s !== told) { told = s; host?.trip?.(s); } }, 500); }
