import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const MODELS = ['tucson', 'sedan10', 'hatch', 'duster', 'suv', 'mazda3', 'bus', 'boxtruck', 'sprinter', 'palms', 'datepalm', 'cypress', 'pine', 'tree1', 'tree2', 'bush', 'bush2'];
const COLOR = ['asphalt', 'gravel', 'pavers', 'green', 'dry', 'soil', 'concrete', 'f1', 'f2', 'f1_e', 'f2_e'], DATA = ['asphalt_n', 'ground_n', 'pavers_n'];
const base = (p) => new URL(`a/${p}`, document.baseURI).href;

/** Undo quantisation and bake the node transform so the geometry can be merged and instanced. */
function bake(mesh, keep) {
  const src = mesh.geometry, g = new THREE.BufferGeometry();
  for (const k of keep) {
    const a = src.attributes[k], size = k === 'uv' ? 2 : 3, n = src.attributes.position.count, out = new Float32Array(n * size);
    if (a) for (let i = 0; i < n; i++) for (let c = 0; c < size; c++) out[i * size + c] = a.getComponent(i, c); else if (k === 'color') out.fill(1);
    g.setAttribute(k, new THREE.BufferAttribute(out, size));
  }
  const index = src.index ? Uint32Array.from(src.index.array) : Uint32Array.from({ length: src.attributes.position.count }, (_, i) => i);
  g.setIndex(new THREE.BufferAttribute(index, 1)); return g.applyMatrix4(mesh.matrixWorld);
}
/** Sparse crowns: enlarge every leaf card about its own centre. */
function thicken(geo, k) {
  const P = geo.attributes.position, I = geo.index.array, root = Int32Array.from({ length: P.count }, (_, i) => i), find = (i) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; };
  for (let i = 0; i < I.length; i += 3) { const a = find(I[i]); root[find(I[i + 1])] = a; root[find(I[i + 2])] = a; }
  const sum = new Map(); for (let i = 0; i < P.count; i++) { const r = find(i), s = sum.get(r) ?? [0, 0, 0, 0]; s[0] += P.getX(i); s[1] += P.getY(i); s[2] += P.getZ(i); s[3]++; sum.set(r, s); }
  for (let i = 0; i < P.count; i++) { const [x, y, z, n] = sum.get(find(i)); P.setXYZ(i, x / n + (P.getX(i) - x / n) * k, y / n + (P.getY(i) - y / n) * k, z / n + (P.getZ(i) - z / n) * k); }
}
const THICK = { tree1: 1.35, tree2: 1.38, pine: 1.25 };
/** A lighter version for the distance. Solid parts are simplified and share their vertices; crowns keep every n-th leaf card, enlarged. */
export function lighter(geo, ratio, leaf = false) {
  const g = new THREE.BufferGeometry(), I = geo.index?.array; if (!I || I.length < 600) return geo;
  if (leaf) {
    const keep = Math.max(2, Math.round(1 / ratio)), c = geo.clone(), C = c.index.array, root = Int32Array.from({ length: c.attributes.position.count }, (_, i) => i), find = (i) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; };
    for (let i = 0; i < C.length; i += 3) { const a = find(C[i]); root[find(C[i + 1])] = a; root[find(C[i + 2])] = a; }
    const id = new Map(), out = []; for (let i = 0; i < C.length; i += 3) { const r = find(C[i]); if (!id.has(r)) id.set(r, id.size); if (id.get(r) % keep === 0) out.push(C[i], C[i + 1], C[i + 2]); }
    if (id.size < 40) return geo; c.setIndex(out); thicken(c, Math.sqrt(keep) * 0.92); return c;
  }
  for (const [k, a] of Object.entries(geo.attributes)) g.setAttribute(k, a); const P = geo.attributes.position.array, n = Math.floor((I.length * ratio) / 3) * 3;
  let [idx] = MeshoptSimplifier.simplify(I instanceof Uint32Array ? I : Uint32Array.from(I), P, 3, n, 0.02); if (idx.length > n * 1.8) [idx] = MeshoptSimplifier.simplifySloppy(Uint32Array.from(I), P, 3, null, n, 0.05);
  if (idx.length < 90) return geo; g.setIndex(new THREE.BufferAttribute(idx, 1)); return g;
}
const PARTS = new Set(['paint', 'glass', 'chrome', 'col', 'head', 'tail', 'tex']);
/** One entry per role and texture: { role, geo, map, emissiveMap, color }. */
function flatten(root, name) {
  root.updateMatrixWorld(true); const by = new Map();
  root.traverse((o) => {
    // Identical materials were merged when the models were packed, so a part is known by its own name, not by its material's.
    if (!o.isMesh) return; const m = o.material, part = o.name.replace(/_\d+$/, ''), role = PARTS.has(part) ? part : m.name, key = `${role}|${m.map?.uuid ?? ''}`;
    if (!by.has(key)) by.set(key, { role, map: m.map, emissiveMap: m.emissiveMap, color: m.color, list: [] });
    by.get(key).list.push(bake(o, ['position', 'normal', ...(m.map ? ['uv'] : []), ...(role === 'col' || ((role === 'head' || role === 'tail') && !m.map && o.geometry.attributes.color) ? ['color'] : [])]));
  });
  return [...by.values()].map(({ list, ...r }) => ({ ...r, geo: list.length > 1 ? mergeGeometries(list) : list[0] }));
}

/** The picture is unpacked beside the main thread, so that handing it to the graphics chip takes no time. */
const picture = async (url) => { const b = await createImageBitmap(await (await fetch(url)).blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), t = new THREE.Texture(b); t.flipY = false; t.needsUpdate = true; return t; };
export async function loadAssets(aniso, progress = () => {}, early = () => {}) {
  await Promise.all([MeshoptDecoder.ready, MeshoptSimplifier.ready]); const gl = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const out = { models: {}, tex: {} }; let done = 0; const total = MODELS.length + COLOR.length + DATA.length + 2, tick = () => progress(++done / total);
  const tex = async (n, srgb, ext = 'jpg') => { const t = await picture(base(`t/${n}.${ext}`)); t.wrapS = t.wrapT = ext === 'jpg' ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; out.tex[n] = t; early(t); tick(); };
  const jobs = [...MODELS.map((n) => async () => { const parts = (out.models[n] = flatten((await gl.loadAsync(base(`m/${n}.glb`))).scene, n)); if (THICK[n]) parts.filter((p) => p.role === 'leaf').forEach((p) => thicken(p.geo, THICK[n])); tick(); }), ...COLOR.map((n) => () => tex(n, true)), ...DATA.map((n) => () => tex(n, false)), () => tex('tuft', true, 'webp'), async () => { out.sky = await (await fetch(base('s/sky.json'))).json(); tick(); }];
  await Promise.all([0, 1, 2, 3].map(async () => { while (jobs.length) await jobs.shift()(); })); return out;
}
export const skyUrl = (n) => base(`s/${n}.jpg`);
