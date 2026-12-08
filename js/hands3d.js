/* SocialType — 3D-руки поверх экранной клавиатуры (Three.js + GLB со скелетом).
   Исходная позиция: ФЫВА / ОЛДЖ, большие пальцы над пробелом. Нужный палец за ~150 мс
   тянется к клавише (обратная кинематика), кисть слегка смещается следом, палец и клавиша
   подсвечиваются одним цветом; для заглавных другой мизинец жмёт Shift.
   Модель: «Hand Reference» by Killy (sketchfab.com/lanternlit), CC BY-NC 4.0. */
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/three/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from '../vendor/three/utils/SkeletonUtils.js';
import { mergeGeometries, mergeVertices } from '../vendor/three/utils/BufferGeometryUtils.js';

const MODEL_URL = new URL('../models/hand.glb', import.meta.url).href;
const OPACITY = 0.55;            // ≈45% прозрачности
const TILT = -16 * Math.PI / 180; // запястье чуть приподнято: лёгкий наклон к зрителю
const KNUCKLE_GAP = 0.143;       // расстояние между костяшками в единицах модели
const MOVE_MS = 150;             // палец доходит до клавиши за 120–180 мс
const FOLLOW = 0.3;
const PRESS = -0.14;             // большой палец ритмично «тапает» по пробелу
const TAP = 0.2;                 // остальные пальцы ритмично «тапают» по своей клавише
const FCODE = { thumb: 0, index: 1, middle: 2, ring: 3, pinky: 4 };
const ease = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/* Цепочки костей модели (правая рука): MCP → PIP → DIP, длина последней фаланги до кончика */
const CHAIN = {
  index: ['Bone006', 'Bone010', 'Bone014', 0.12],
  middle: ['Bone007', 'Bone011', 'Bone015', 0.13],
  ring: ['Bone008', 'Bone012', 'Bone016', 0.12],
  pinky: ['Bone009', 'Bone013', 'Bone017', 0.10],
  thumb: ['Bone019', 'Bone020', 'Bone021', 0.13],
};
/* Пальцы приложения 0..7 (как в fingerOf): левый мизинец … правый мизинец */
const LEFT = { 0: 'pinky', 1: 'ring', 2: 'middle', 3: 'index' };
const RIGHT = { 4: 'index', 5: 'middle', 6: 'ring', 7: 'pinky' };

/* Модель: пальцы вдоль −X, тыльная сторона +Y, большой палец +Z.
   На экране: пальцы вверх (+Y мира), тыльная сторона к камере (+Z). */
const BASE = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0));
const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);

let gltfPromise = null;
const loadModel = () => gltfPromise || (gltfPromise = new GLTFLoader().loadAsync(MODEL_URL));

/* Сетка модели грубая (~2600 треугольников): сшиваем части в одну и сглаживаем
   подразделением Loop (2 уровня), перенося веса костей — кончики пальцев становятся круглыми. */
let smoothGeo = null;
function smoothGeometry(gltf) {
  if (smoothGeo) return smoothGeo;
  const parts = [];
  gltf.scene.traverse(o => { if (o.isSkinnedMesh) { const g = o.geometry.clone(); g.deleteAttribute('normal'); parts.push(g); } });
  let g = mergeVertices(mergeGeometries(parts), 1e-4);
  for (let i = 0; i < 2; i++) g = loopSubdivide(g);
  g.computeVertexNormals();
  return (smoothGeo = g);
}
function loopSubdivide(geo) {
  const P = geo.attributes.position.array, SI = geo.attributes.skinIndex.array, SW = geo.attributes.skinWeight.array, I = geo.index.array;
  const nv = P.length / 3, edges = new Map(), nbr = Array.from({ length: nv }, () => new Set());
  const key = (a, b) => (a < b ? a * nv + b : b * nv + a);
  for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = I[t + k], b = I[t + (k + 1) % 3], c = I[t + (k + 2) % 3], e = key(a, b);
    let E = edges.get(e); if (!E) edges.set(e, E = { a, b, opp: [], id: 0 });
    E.opp.push(c); nbr[a].add(b); nbr[b].add(a);
  }
  const total = nv + edges.size, pos = new Float32Array(total * 3), si = new Uint16Array(total * 4), sw = new Float32Array(total * 4);
  const boundary = new Map(); // вершина → соседи по краю
  edges.forEach(E => { if (E.opp.length === 1) { [[E.a, E.b], [E.b, E.a]].forEach(([u, v]) => { if (!boundary.has(u)) boundary.set(u, []); boundary.get(u).push(v); }); } });
  // скин-веса: смешиваем веса нескольких вершин, оставляем 4 крупнейших
  const blend = (out, list) => {
    const acc = new Map();
    list.forEach(([v, w]) => { for (let j = 0; j < 4; j++) { const wt = SW[v * 4 + j] * w; if (wt > 0) acc.set(SI[v * 4 + j], (acc.get(SI[v * 4 + j]) || 0) + wt); } });
    const top = [...acc].sort((x, y) => y[1] - x[1]).slice(0, 4), sum = top.reduce((s, x) => s + x[1], 0) || 1;
    top.forEach(([b, w], j) => { si[out * 4 + j] = b; sw[out * 4 + j] = w / sum; });
  };
  for (let v = 0; v < nv; v++) {
    const bn = boundary.get(v);
    let list;
    if (bn && bn.length >= 2) list = [[v, .75], [bn[0], .125], [bn[1], .125]];
    else { const n = nbr[v].size, beta = n === 3 ? 3 / 16 : 3 / (8 * n); list = [[v, 1 - n * beta], ...[...nbr[v]].map(u => [u, beta])]; }
    for (let c = 0; c < 3; c++) pos[v * 3 + c] = list.reduce((s, [u, w]) => s + P[u * 3 + c] * w, 0);
    for (let j = 0; j < 4; j++) { si[v * 4 + j] = SI[v * 4 + j]; sw[v * 4 + j] = SW[v * 4 + j]; }
  }
  let id = nv;
  edges.forEach(E => {
    E.id = id++;
    const list = E.opp.length === 2 ? [[E.a, .375], [E.b, .375], [E.opp[0], .125], [E.opp[1], .125]] : [[E.a, .5], [E.b, .5]];
    for (let c = 0; c < 3; c++) pos[E.id * 3 + c] = list.reduce((s, [u, w]) => s + P[u * 3 + c] * w, 0);
    blend(E.id, [[E.a, .5], [E.b, .5]]);
  });
  const idx = new Uint32Array(I.length * 4);
  for (let t = 0, o = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t], I[t + 1], I[t + 2]], ab = edges.get(key(a, b)).id, bc = edges.get(key(b, c)).id, ca = edges.get(key(c, a)).id;
    idx.set([a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca], o); o += 12;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

function webglOk() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; }
}

class Hand {
  constructor(gltf, side, skinBase, depth) {
    this.side = side;
    // своя копия материала: подсветка активного пальца (цвет клавиши) прямо в шейдере
    this.uni = { uFinger: { value: -1 }, uHiColor: { value: new THREE.Color() }, uGlow: { value: 0 } };
    const skin = skinBase.clone();
    skin.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, this.uni);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aFinger;\nattribute float aFW;\nuniform float uFinger;\nvarying float vHi;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHi = abs(aFinger - uFinger) < 0.5 ? aFW : 0.0;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uHiColor;\nuniform float uGlow;\nvarying float vHi;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, uHiColor, vHi * 0.8);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uHiColor * vHi * (0.35 + uGlow);');
    };
    skin.customProgramCacheKey = () => 'hand-hi';
    this.root = cloneSkinned(gltf.scene);
    // убираем исходные сетки (статичные копии и грубую кожу), ставим одну сглаженную со скелетом
    const drop = []; let src = null;
    this.root.traverse(o => { if (o.isMesh) { drop.push(o); if (o.isSkinnedMesh && !src) src = o; } });
    const mesh = new THREE.SkinnedMesh(smoothGeometry(gltf), skin);
    src.parent.add(mesh); mesh.bind(src.skeleton, src.bindMatrix);
    mesh.frustumCulled = false; mesh.castShadow = true;
    drop.forEach(o => o.parent.remove(o));
    this.mesh = mesh;
    // вершины двух последних фаланг каждого пальца — по ним ищем видимый кончик
    const SI = mesh.geometry.attributes.skinIndex, SW = mesh.geometry.attributes.skinWeight;
    const bi = n => mesh.skeleton.bones.findIndex(b => b.name.replace('_Armature', '') === n);
    // номер пальца и «насколько вершина принадлежит пальцу» — для подсветки
    if (!mesh.geometry.attributes.aFinger) {
      const boneFinger = {};
      for (const [name, [mcp, pip, dip]] of Object.entries(CHAIN)) [mcp, pip, dip].forEach(b => { boneFinger[bi(b)] = FCODE[name]; });
      const fi = new Float32Array(SI.count), fw = new Float32Array(SI.count);
      for (let v = 0; v < SI.count; v++) {
        const acc = [0, 0, 0, 0, 0];
        for (let k = 0; k < 4; k++) { const f = boneFinger[SI.getComponent(v, k)]; if (f !== undefined) acc[f] += SW.getComponent(v, k); }
        let best = 0; for (let f = 1; f < 5; f++) if (acc[f] > acc[best]) best = f;
        fi[v] = acc[best] > 0 ? best : -9; fw[v] = Math.min(1, acc[best] * 1.15);
      }
      mesh.geometry.setAttribute('aFinger', new THREE.BufferAttribute(fi, 1));
      mesh.geometry.setAttribute('aFW', new THREE.BufferAttribute(fw, 1));
    }
    this.tipVerts = {};
    for (const [name, [, pip, dip]] of Object.entries(CHAIN)) {
      const ids = new Set([bi(pip), bi(dip)]), list = [];
      for (let v = 0; v < SI.count; v++) {
        let j = 0; for (let k = 1; k < 4; k++) if (SW.getComponent(v, k) > SW.getComponent(v, j)) j = k;
        if (ids.has(SI.getComponent(v, j))) list.push(v);
      }
      this.tipVerts[name] = list;
    }
    // поза «печать» из анимации модели
    const mixer = new THREE.AnimationMixer(this.root);
    mixer.clipAction(gltf.animations[0]).play(); mixer.update(0.02); mixer.stopAllAction();
    this.bones = {};
    this.root.traverse(o => { if (o.isBone) this.bones[o.name.replace('_Armature', '')] = o; });
    this.pose = {}; Object.entries(this.bones).forEach(([k, b]) => { this.pose[k] = b.quaternion.clone(); });
    // проход по глубине + полупрозрачный цвет: внутренние части не просвечивают
    const d = new THREE.SkinnedMesh(mesh.geometry, depth); mesh.parent.add(d); d.bind(mesh.skeleton, mesh.bindMatrix);
    d.renderOrder = 1; d.frustumCulled = false; mesh.renderOrder = 2;
    // кончики пальцев: виртуальные точки на конце последней фаланги
    this.tips = {};
    for (const [name, [, , dip, len]] of Object.entries(CHAIN)) {
      const t = new THREE.Object3D(); t.position.set(0, len, 0); this.bones[dip].add(t); this.tips[name] = t;
    }
    this.group = new THREE.Group(); this.group.matrixAutoUpdate = false; this.group.add(this.root);
  }
  resetPose() { Object.entries(this.bones).forEach(([k, b]) => b.quaternion.copy(this.pose[k])); }
  /* Состояние руки: положение кисти + параметры каждого пальца */
  apply(st) {
    this.place(this.scale, this.rot, st.pos);
    for (const n in st.p) this.setFinger(n, st.p[n]);
  }
  highlight(name, color) { this.uni.uFinger.value = name ? FCODE[name] : -1; if (color) this.uni.uHiColor.value.set(color); }
  tip(name) { return this.tips[name].getWorldPosition(new THREE.Vector3()); }
  /* Видимый (на экране — самый верхний) край пальца */
  front(name) {
    const v = new THREE.Vector3(), m = this.mesh; let best = null;
    m.skeleton.bones.forEach(b => b.updateMatrixWorld(false));
    for (const i of this.tipVerts[name]) { m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld); if (!best || v.y > best.y) best = v.clone(); }
    return best;
  }
  place(scale, rotZ, pos) {
    const m = new THREE.Matrix4().makeTranslation(pos.x, pos.y, pos.z)
      .multiply(new THREE.Matrix4().makeRotationZ(rotZ))
      .multiply(new THREE.Matrix4().makeScale(this.side === 'L' ? -1 : 1, 1, 1))
      .multiply(new THREE.Matrix4().makeRotationX(TILT))
      .multiply(new THREE.Matrix4().makeScale(scale, scale, scale))
      .multiply(BASE);
    this.group.matrix.copy(m); this.group.updateMatrixWorld(true);
  }
  /* Палец: 3 параметра (отведение, сгиб MCP, сгиб PIP; DIP ≈ 0.7·PIP) → кончик точно в цели */
  setFinger(name, p) {
    const [mcp, pip, dip] = CHAIN[name], b = this.bones;
    const q = (bone, axis, a) => b[bone].quaternion.copy(this.pose[bone]).multiply(new THREE.Quaternion().setFromAxisAngle(axis, a));
    b[mcp].quaternion.copy(this.pose[mcp]).multiply(new THREE.Quaternion().setFromAxisAngle(Z, p[0])).multiply(new THREE.Quaternion().setFromAxisAngle(X, -p[1]));
    q(pip, X, -p[2]); q(dip, X, -p[2] * 0.7);
    b[mcp].updateMatrixWorld(true);
  }
  reach(name, target, start) {
    const p = start ? start.slice() : [0, 0, 0], lim = name === 'thumb' ? [[-1, 1], [-1.2, 1.2], [-.8, 1]] : [[-.35, .35], [-.9, 1.2], [-.5, 1.3]];
    const err = () => { const t = this.tip(name); return [t.x - target.x, t.y - target.y, (t.z - target.z) * 0.15]; };
    const cost = e => e[0] * e[0] + e[1] * e[1] + e[2] * e[2] + 4 * (p[0] * p[0] + .2 * p[1] * p[1] + .2 * p[2] * p[2]);
    // демпфированный Гаусс–Ньютон с численным якобианом
    let lambda = 1;
    for (let it = 0; it < 60; it++) {
      this.setFinger(name, p); const e = err(), c = cost(e);
      if (Math.hypot(e[0], e[1]) < 0.3) break;
      const J = [];
      for (let k = 0; k < 3; k++) { const h = 1e-3; p[k] += h; this.setFinger(name, p); const e2 = err(); p[k] -= h; J.push(e2.map((v, i) => (v - e[i]) / h)); }
      // (JᵀJ + λI) δ = −Jᵀe
      const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], g = [0, 0, 0];
      for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) A[i][j] = J[i].reduce((s, v, r) => s + v * J[j][r], 0); A[i][i] += lambda * (1 + A[i][i]); g[i] = -J[i].reduce((s, v, r) => s + v * e[r], 0); }
      const d = solve3(A, g); if (!d) break;
      const old = p.slice();
      for (let k = 0; k < 3; k++) p[k] = Math.min(lim[k][1], Math.max(lim[k][0], p[k] + d[k]));
      this.setFinger(name, p);
      if (cost(err()) < c) lambda = Math.max(1e-3, lambda / 3); else { p.splice(0, 3, ...old); lambda *= 4; }
    }
    this.setFinger(name, p);
    return p;
  }
}
function solve3(A, b) {
  const det = m => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const D = det(A); if (Math.abs(D) < 1e-12) return null;
  return [0, 1, 2].map(k => det(A.map((row, i) => row.map((v, j) => (j === k ? b[i] : v)))) / D);
}

class Hands3D {
  constructor(kb, gltf) {
    this.kb = kb;
    this.canvas = document.createElement('canvas'); this.canvas.className = 'hands3d'; this.canvas.setAttribute('aria-hidden', 'true');
    kb.root.appendChild(this.canvas);
    const r = this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true, premultipliedAlpha: true });
    r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(0, 1, 0, -1, 1, 5000); this.camera.position.set(0, 0, 2000);
    this.scene.add(new THREE.HemisphereLight(0xfff4ea, 0x5a3a2c, 1.0));
    const key = this.key = new THREE.DirectionalLight(0xfff6ee, 3.0);
    key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 6; key.shadow.bias = -0.002;
    this.scene.add(key, key.target);
    const fill = new THREE.DirectionalLight(0xffd9c2, 0.5); fill.position.set(1, -0.5, 1); this.scene.add(fill);
    // мягкая тень рук на клавиатуре
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.28 }));
    this.floor.receiveShadow = true; this.floor.material.depthWrite = false; this.floor.renderOrder = 0; this.scene.add(this.floor);

    this.skin = new THREE.MeshPhysicalMaterial({ color: 0xd99a78, roughness: 0.52, sheen: 0.6, sheenColor: new THREE.Color(0xffc4a3), sheenRoughness: 0.5, transparent: true, opacity: OPACITY, depthWrite: false, depthFunc: THREE.LessEqualDepth, side: THREE.FrontSide });
    this.depth = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.FrontSide });
    this.hands = { L: new Hand(gltf, 'L', this.skin, this.depth), R: new Hand(gltf, 'R', this.skin, this.depth) };
    this.scene.add(this.hands.L.group, this.hands.R.group);
    kb.root.classList.add('hands-3d');
    this.update();
  }
  keyCenter(id) {
    const k = this.kb.keys[id]; if (!k) return null;
    const a = k.getBoundingClientRect(), b = this.kb.root.getBoundingClientRect();
    return new THREE.Vector3(a.left - b.left + a.width / 2, -(a.top - b.top + a.height / 2), 0);
  }
  update() {
    const root = this.kb.root, W = root.clientWidth, H = root.clientHeight;
    if (!W || !H || !this.kb.handsOn) return;
    this.renderer.setSize(W, H, false);
    const cam = this.camera; cam.left = 0; cam.right = W; cam.top = 0; cam.bottom = -H; cam.updateProjectionMatrix();
    this.floor.scale.set(W * 2, H * 2, 1); this.floor.position.set(W / 2, -H / 2, 0);
    this.key.position.set(W * 0.15, H * 0.6, 700); this.key.target.position.set(W / 2, -H / 2, 0);
    const sc = this.key.shadow.camera, s = Math.max(W, H); Object.assign(sc, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 3000 }); sc.updateProjectionMatrix();

    const home = HOME_KEYS.map(id => this.keyCenter(id));
    const pitch = Math.abs(home[2].x - home[1].x); // шаг клавиш
    const scale = pitch / KNUCKLE_GAP * 1.02;
    const pad = 0.05 * scale; // подушечка пальца над поверхностью
    const sp = this.keyCenter('Space'), bk = this.keyCenter('b'), nk = this.keyCenter('n');
    const spH = this.kb.keys.Space.getBoundingClientRect().height;
    const thumbT = { L: new THREE.Vector3(bk.x - pitch * 0.2, sp.y - spH * 0.05, pad), R: new THREE.Vector3(nk.x + pitch * 0.2, sp.y - spH * 0.05, pad) };

    for (const [side, map] of [['L', LEFT], ['R', RIGHT]]) {
      const hand = this.hands[side];
      hand.resetPose();
      const names = Object.values(map), targets = Object.keys(map).map(f => home[f].clone().setZ(pad));
      names.push('thumb'); targets.push(thumbT[side]);
      const wts = names.map(n => (n === 'thumb' ? 0.4 : 1));
      // 1) кисть целиком: поворот и сдвиг так, чтобы кончики легли на клавиши (Прокруст)
      hand.place(scale, 0, new THREE.Vector3());
      const P = names.map(n => hand.tip(n));
      let sw = 0; const cp = new THREE.Vector3(), cq = new THREE.Vector3();
      P.forEach((p, i) => { cp.addScaledVector(p, wts[i]); cq.addScaledVector(targets[i], wts[i]); sw += wts[i]; });
      cp.divideScalar(sw); cq.divideScalar(sw);
      let sn = 0, cs = 0;
      P.forEach((p, i) => { const ax = p.x - cp.x, ay = p.y - cp.y, bx = targets[i].x - cq.x, by = targets[i].y - cq.y; sn += wts[i] * (ax * by - ay * bx); cs += wts[i] * (ax * bx + ay * by); });
      const rot = Math.max(-0.5, Math.min(0.5, Math.atan2(sn, cs)));
      const c = Math.cos(rot), s = Math.sin(rot), rp = new THREE.Vector3(cp.x * c - cp.y * s, cp.x * s + cp.y * c, cp.z);
      const minZ = Math.min(...P.map(p => p.z));
      const pos = new THREE.Vector3(cq.x - rp.x, cq.y - rp.y, pad - minZ);
      // 2) каждый палец точно на свою клавишу; если короткий палец не дотягивается —
      //    кисть подвигается к нему, а длинные пальцы сгибаются сильнее
      //    Целимся видимым краем пальца чуть выше центра клавиши, как на настоящей клавиатуре.
      const aim = targets.map(t => t.clone()), lift = pitch * 0.2;
      hand.homeP = {};
      for (let pass = 0; pass < 8; pass++) {
        hand.resetPose(); hand.place(scale, rot, pos);
        names.forEach((n, i) => { hand.homeP[n] = hand.reach(n, aim[i]); });
        const miss = names.map((n, i) => (n === 'thumb' ? null : (({ x, y }) => new THREE.Vector2(aim[i].x - x, aim[i].y - y))(hand.tip(n)))).filter(v => v && v.length() > 1.5);
        if (miss.length) {
          const shift = miss.reduce((a, v) => a.add(v), new THREE.Vector2()).divideScalar(miss.length);
          pos.x += shift.x; pos.y += shift.y; continue;
        }
        let done = true;
        names.forEach((n, i) => {
          const fr = hand.front(n), dx = targets[i].x - fr.x, dy = targets[i].y + lift - fr.y;
          if (Math.hypot(dx, dy) > 1) { aim[i].x += dx; aim[i].y += dy; done = false; }
        });
        if (done) break;
      }
      if (window.__h3dDebug) window.__h3dDebug[side] = names.map((n, i) => { const t = hand.front(n); return [n, +(t.x - targets[i].x).toFixed(1), +(t.y - targets[i].y).toFixed(1), +(t.z - targets[i].z).toFixed(1)]; });
      // запоминаем исходную позицию: куда смотрит каждый палец и сдвиг «видимый кончик ↔ кость»
      Object.assign(hand, { scale, rot, pad, homePos: pos.clone(), homeKey: {}, aimOff: {} });
      names.forEach((n, i) => { hand.homeKey[n] = targets[i].clone(); hand.aimOff[n] = aim[i].clone().sub(targets[i]); });
      hand.home = { pos: pos.clone(), p: Object.fromEntries(names.map(n => [n, hand.homeP[n].slice()])) };
      hand.cur = null;
    }
    this.lastKey = null;
    this.setActive(this.kb.active ? [...this.kb.active] : [], true);
  }
  /* Палец/кисть для клавиши id: обратная кинематика от исходной позиции */
  solve(hand, name, id) {
    const st = { pos: hand.home.pos.clone(), p: JSON.parse(JSON.stringify(hand.home.p)) };
    const K = this.keyCenter(id); if (!K) return st;
    // широкие Shift: мизинец жмёт ближний к буквам край, а не середину
    if (id === 'ShiftL' || id === 'ShiftR') {
      const r = this.kb.keys[id].getBoundingClientRect(), o = this.kb.root.getBoundingClientRect(), pitch = Math.abs(this.keyCenter('d').x - this.keyCenter('s').x);
      K.x = id === 'ShiftL' ? r.right - o.left - pitch * 0.55 : r.left - o.left + pitch * 0.55;
    }
    K.z = hand.pad;
    const aim = K.clone().add(hand.aimOff[name]);
    if (name !== 'thumb') { const d = K.clone().sub(hand.homeKey[name]); st.pos.x += d.x * FOLLOW; st.pos.y += d.y * FOLLOW; }
    let p = st.p[name];
    for (let pass = 0; pass < 4; pass++) {
      hand.resetPose(); hand.apply({ pos: st.pos, p: {} });
      p = hand.reach(name, aim, p);
      const t = hand.tip(name), rx = aim.x - t.x, ry = aim.y - t.y;
      if (Math.hypot(rx, ry) < 1.5) break;
      st.pos.x += rx * 0.9; st.pos.y += ry * 0.9; // далёкая клавиша: кисть подтягивается сильнее
    }
    st.p[name] = p;
    return st;
  }
  /* Активные клавиши (из Keyboard.active): нужный палец тянется, остальные — дома */
  setActive(ids, instant) {
    const key = ids.join('|');
    if (!instant && key === this.lastKey) return;
    this.lastKey = key;
    const want = { L: null, R: null };
    // пробел: кисти остаются на месте, оба больших пальца подсвечиваются и «жмут» пробел
    this.space = ids.includes('Space');
    ids.forEach(id => {
      if (id === 'Space') return;
      const f = fingerOf(id);
      const side = f <= 3 ? 'L' : 'R', name = f === 8 ? 'thumb' : (f <= 3 ? LEFT : RIGHT)[f];
      if (name) want[side] = { name, id, f };
    });
    const css = getComputedStyle(this.kb.root);
    for (const side of ['L', 'R']) {
      const hand = this.hands[side]; if (!hand.home) continue;
      const w = want[side];
      const to = w ? this.solve(hand, w.name, w.id) : { pos: hand.home.pos.clone(), p: JSON.parse(JSON.stringify(hand.home.p)) };
      hand.tapping = w ? w.name : this.space ? 'thumb' : null;
      if (w) hand.highlight(w.name, css.getPropertyValue('--f' + w.f).trim());
      else if (this.space) hand.highlight('thumb', css.getPropertyValue('--space-hi').trim() || '#ffffff');
      else hand.highlight(null);
      hand.from = instant || !hand.cur ? to : hand.cur; hand.to = to;
    }
    this.t0 = performance.now();
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.dur = instant || still ? 0 : MOVE_MS;
    cancelAnimationFrame(this.raf);
    const frame = () => {
      const now = performance.now(), k = this.dur ? Math.min(1, (now - this.t0) / this.dur) : 1, e = ease(k);
      // большие пальцы ритмично нажимают пробел (≈ 1.5 раза в секунду)
      // нужный палец ритмично «тапает» по клавише (≈ 1.5 раза в секунду), пока её не нажмут
      const wave = still ? 1 : 0.5 - 0.5 * Math.cos((now - this.t0) / 650 * Math.PI * 2);
      let tapping = false;
      for (const hand of Object.values(this.hands)) {
        if (!hand.to) continue;
        const a = hand.from, b = hand.to, st = { pos: a.pos.clone().lerp(b.pos, e), p: {} };
        for (const n in b.p) st.p[n] = b.p[n].map((v, i) => a.p[n][i] + (v - a.p[n][i]) * e);
        hand.cur = st;
        const n = hand.tapping, amt = n === 'thumb' ? PRESS : TAP;
        if (n) tapping = true;
        const show = n && st.p[n] ? { pos: st.pos, p: { ...st.p, [n]: [st.p[n][0], st.p[n][1] + amt * wave, st.p[n][2] + amt * 0.7 * wave] } } : st;
        hand.uni.uGlow.value = n ? wave * 0.6 : 0;
        hand.resetPose(); hand.apply(show);
      }
      this.render();
      if (k < 1 || (tapping && !still)) this.raf = requestAnimationFrame(frame);
    };
    frame();
  }
  render() { this.renderer.render(this.scene, this.camera); }
  setVisible(on) { this.canvas.hidden = !on; if (on) this.update(); }
  dispose() {
    cancelAnimationFrame(this.raf);
    this.renderer.dispose(); this.renderer.forceContextLoss?.();
    this.canvas.remove(); this.kb.root.classList.remove('hands-3d');
  }
}

/* Подключение к классу Keyboard из keyboard.js */
async function attach(kb) {
  if (kb.h3d || kb.loading3d || !kb.handsOn) return;
  kb.loading3d = true;
  try {
    const gltf = await loadModel();
    if (!kb.root.isConnected || kb.dead || kb.h3d) return;
    kb.h3d = new Hands3D(kb, gltf);
    kb.h3d.setVisible(kb.handsOn);
  } catch (e) { console.warn('3D-руки недоступны, остаются 2D', e, e && e.stack); }
  finally { kb.loading3d = false; }
}
if (webglOk()) {
  Keyboard.on3d = attach;
  Keyboard.all.forEach(attach);
} else Keyboard.on3d = null; // без WebGL остаются плоские руки
