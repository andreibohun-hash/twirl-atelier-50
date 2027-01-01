// garment-trim.js — отделка по краям и декор. Каждый кадр едет за путём на деформированной ткани: кружево свисает с подола
// и чуть запаздывает, оборка идёт волной из своей ткани, жемчуг — инстансами, гирлянды качаются дугами, аппликация лежит на складках,
// декор качается маятником на точке крепления.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { TRIMS, DECOR, byId } from './data.js';
import { inFrame } from './garment-surface.js';
import { TAU, clamp, lerp, smooth, mulberry32, log } from './util.js';

/** Как ложится каждый вид: hang — свисает с края (иначе лежит на ткани), rows — рядов поперёк, step — шаг вдоль, м, lift — толщина над тканью, м; under — свисая, пришито с изнанки: насколько под тканью и насколько заходит за край, м. */
export const LAY = {
  lace_scallop: { hang: true, rows: 4, step: .016, lift: .0022, under: [.0012, .0015], lag: 1, fall: .30 },
  lace_flora:   { hang: true, rows: 5, step: .018, lift: .0022, under: [.0012, .0015], lag: 1, fall: .30 },
  feather_soft: { hang: true, rows: 4, step: .020, lift: .006, lag: .8, fall: .15, shells: [[0, .2, 1], [-.010, .75, .9], [.012, 1.25, .8]] },   // слои пуха: [откуда, отворот наружу, длина]
  ruffle_self:  { hang: true, rows: 5, step: .0065, lift: .0035, lag: .8, fall: .25, wave: .046, amp: .20 },   // wave — длина волны, м; amp — высота к ширине
  ribbon_satin: { rows: 5, step: .014, lift: .0028, inset: .010, dome: .0014 },
  braid_gold:   { rows: 4, step: .012, lift: .0034, inset: .008, dome: .0016 },
  pearls:       { bead: .0050, step: .0125, lift: .0040, inset: .007, max: 420 },
  garland_pearl: {                                   // нить дугами: бусина, шаг, провис к пролёту, жемчужина в стыке и капля под ней, м
    bead: .0041, step: .0093, sag: .44, joint: .0074, drop: [.0034, .0056], max: 1100, arcs: 48, drag: 1.6,
    at: { hem: [1.2, -.030, true], tier: [1.1, -.004], over: [1.1, -.026, true], neck: [.62, .004], waist: [1, .002], cuff: [.55, -.006], center: [.6, 0] },   // пролёт к repeat; где точки подвеса, м от линии; true — вся дуга выше края и за него не заходит
  },
  applique_rose: { rows: 14, row: .026, step: .020, eye: .35, lift: .0024, most: { hem: 1, tier: 1, over: .60, neck: .46, waist: .56, cuff: .60, center: .40 } },   // рисунок по самой ткани; row — шаг строк, м; eye — на какой доле высоты рисунок ложится один к одному; most — наибольшая высота к ширине полосы
};
const TIP = { on: .009, share: .75 };              // кружево и пух по распашной: на сколько заходят на полотнище за шов оборки, м, и какую долю её ширины занимают — у талии сходят на нет вместе с ней
const MAXC = 420, LAG = { k: 30, max: .75 };       // столбцов в полосе не больше; скорость догоняния 1/с и предел отхода (доля ширины)
const v = () => new THREE.Vector3(), P0 = v(), N0 = v(), T0 = v(), A0 = v(), D0 = v(), W0 = v(), Q0 = v(), L0 = {}, G9 = 9.81;

// ───────────────────────────── места и линейка ─────────────────────────────
/** Места на платье, найденные заранее: пока форма та же, кадр только читает готовую поверхность. */
export class Spots {
  constructor(n) { this.S = new Array(n).fill(null); this.a = new Int32Array(n); this.w = new Float32Array(n * 4); }
  put(i, L) { const { s, t, surf: S } = L, o = i * 4, w = this.w; this.S[i] = S; this.a[i] = L.r * S.mu + L.c; w[o] = (1 - s) * (1 - t); w[o + 1] = s * (1 - t); w[o + 2] = (1 - s) * t; w[o + 3] = s * t; for (let k = 0; k < 4; k++) if (w[o + k] > .9995) { this.a[i] += (k & 1) + (k >> 1) * S.mu; w[o] = 2; } }   // 2 — место ровно в вершине
  read(i, pos, nor, tan) {
    const S = this.S[i], o = i * 4, w = this.w, w0 = w[o], a = this.a[i], P = S.position, N = S.normal, T = S.tangent; if (w0 === 2) { pos.set(P[a * 3], P[a * 3 + 1], P[a * 3 + 2]); if (nor) nor.set(N[a * 3], N[a * 3 + 1], N[a * 3 + 2]); if (tan) tan.set(T[a * 4], T[a * 4 + 1], T[a * 4 + 2]); return; }
    const w1 = w[o + 1], w2 = w[o + 2], w3 = w[o + 3], a3 = a * 3, b3 = a3 + 3, c3 = (a + S.mu) * 3, d3 = c3 + 3; pos.set(P[a3] * w0 + P[b3] * w1 + P[c3] * w2 + P[d3] * w3, P[a3 + 1] * w0 + P[b3 + 1] * w1 + P[c3 + 1] * w2 + P[d3 + 1] * w3, P[a3 + 2] * w0 + P[b3 + 2] * w1 + P[c3 + 2] * w2 + P[d3 + 2] * w3);
    if (nor) nor.set(N[a3] * w0 + N[b3] * w1 + N[c3] * w2 + N[d3] * w3, N[a3 + 1] * w0 + N[b3 + 1] * w1 + N[c3 + 1] * w2 + N[d3 + 1] * w3, N[a3 + 2] * w0 + N[b3 + 2] * w1 + N[c3 + 2] * w2 + N[d3 + 2] * w3).normalize();
    if (tan) { const a4 = a * 4, b4 = a4 + 4, c4 = (a + S.mu) * 4, d4 = c4 + 4; tan.set(T[a4] * w0 + T[b4] * w1 + T[c4] * w2 + T[d4] * w3, T[a4 + 1] * w0 + T[b4 + 1] * w1 + T[c4 + 1] * w2 + T[d4 + 1] * w3, T[a4 + 2] * w0 + T[b4 + 2] * w1 + T[c4 + 2] * w2 + T[d4 + 2] * w3).normalize(); }
  }
}
const K = 160, RP = new Float32Array((K + 1) * 3), RS = new Float32Array((K + 1) * 3), HALF = 6;
/** Линейка вдоль пути от t0 до t1: в cum — метры до каждой из K+1 меток. flat — без складок (так видит глаз), иначе по самой ткани; d — в стольких метрах от линии. */
function rule(line, t0, t1, full, cum, flat, d = 0) {
  for (let i = 0; i <= K; i++) { if (d) { line.find(lerp(t0, t1, i / K), d, L0); L0.surf.sample(L0, P0); } else line.at(lerp(t0, t1, i / K), P0); RP[i * 3] = P0.x; RP[i * 3 + 1] = P0.y; RP[i * 3 + 2] = P0.z; } let A = RP;
  if (flat) { A = RS; for (let i = 0; i <= K; i++) { const m = full ? HALF : Math.min(HALF, i, K - i); let x = 0, y = 0, z = 0; for (let k = -m; k <= m; k++) { const o = (full ? (i + k + K) % K : i + k) * 3; x += RP[o]; y += RP[o + 1]; z += RP[o + 2]; } const n = 2 * m + 1; RS[i * 3] = x / n; RS[i * 3 + 1] = y / n; RS[i * 3 + 2] = z / n; } }
  let s = 0; cum[0] = 0; for (let i = 1; i <= K; i++) { const a = i * 3; s += Math.hypot(A[a] - A[a - 3], A[a + 1] - A[a - 2], A[a + 2] - A[a - 1]); cum[i] = s; } return s;
}
/** Доля пути, до которой ровно d метров по линейке. */
const mark = (cum, d) => { let a = 0, b = K; while (b - a > 1) { const m = (a + b) >> 1; if (cum[m] <= d) a = m; else b = m; } const h = cum[b] - cum[a]; return (a + (h > 1e-9 ? clamp((d - cum[a]) / h) : 0)) / K; };

// ───────────────────────────── отделка ─────────────────────────────
/** Общее для всех видов. Путь (garment.js): line.find(t, d, out) — место в d метрах от линии: + вниз или наружу, − вверх или внутрь; line.at — точка самой линии. */
class Trim {
  constructor(spec, M, fabricOf) { this.spec = spec; this.M = M; this.fabricOf = fabricOf; this.def = byId(TRIMS, spec.kind) || TRIMS[0]; this.lay = LAY[this.def.id]; this.dirty = this.fresh = true; this.key = ''; this.cum = new Float32Array(K + 1); this.build(); this.mesh.frustumCulled = false; this.mesh.name = 'trim:' + spec.kind; this.mesh.receiveShadow = true; this.paint(); }
  paint() { const own = this.def.id === 'ruffle_self' ? this.fabricOf(this.spec.path) : null, key = (this.spec.color || '') + '|' + (own || ''); if (key === this.key && this.mesh.material) return; this.key = key; const id = this.lay.arcs ? 'pearls' : this.def.id, m = this.M ? this.M.trim(id, { color: this.spec.color || undefined, fabric: own || undefined }) : new THREE.MeshStandardMaterial({ color: this.spec.color || this.def.color || '#fff', side: 2 }); this.mesh.material = m; if (m.userData.depth) this.mesh.customDepthMaterial = m.userData.depth; }
  step(line, dt, far) { const show = !!line && line.live; this.mesh.visible = show; if (!show) { this.fresh = true; return; } if (this.dirty || this.ver !== line.ver) { this.span(line); this.layout(line); this.dirty = false; this.ver = line.ver; } this.move(line, dt, far); this.fresh = false; }
  span(line) { const { spec } = this; this.t0 = spec.t0 || 0; this.t1 = Math.max(this.t0 + 1e-4, spec.t1 == null ? 1 : spec.t1); this.full = line.closed && this.t1 - this.t0 > .999; }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); if (this.mesh.isInstancedMesh) this.mesh.dispose(); }
  /** Сетка полосы: n+1 столбцов, rows строк; номера идут столбцами, поэтому длину меняет только drawRange. */
  strip(n, rows, sheets = 1) {
    const m = (n + 1) * rows * sheets, g = new THREE.BufferGeometry(); for (const [k, s] of [['position', 3], ['normal', 3], ['tangent', 4], ['uv', 2], ['uv1', 2], ['aux', 4]]) { const a = new THREE.BufferAttribute(new Float32Array(m * s), s); if (s > 2) a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); this[k] = a.array; }
    const ix = []; for (let c = 0; c < n; c++) for (let q = 0; q < sheets; q++) for (let r = 0; r < rows - 1; r++) { const a = (q * rows + r) * (n + 1) + c, b = a + n + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); } g.setIndex(ix); this.per = (rows - 1) * 6 * sheets; for (let i = 0; i < m; i++) { this.uv1[i * 2] = this.uv1[i * 2 + 1] = .5; this.aux[i * 4 + 1] = 1; this.aux[i * 4 + 2] = 1; this.tangent[i * 4 + 3] = 1; }
    g.boundingSphere = new THREE.Sphere(v(), 9); this.mesh = new THREE.Mesh(g);
  }
  sent() { const at = this.mesh.geometry.attributes; at.position.needsUpdate = at.normal.needsUpdate = at.tangent.needsUpdate = true; }
}

/** Кружево, пух, оборка, лента, тесьма: полоса вдоль пути. */
class Strip extends Trim {
  build() { const { lay } = this, W = MAXC + 1; this.shells = lay.shells || [[0, 0, 1]]; const m = W * lay.rows * this.shells.length; this.strip(MAXC, lay.rows, this.shells.length); this.mesh.castShadow = !!lay.hang; this.sAt = new Float32Array(W); this.at = new Spots(m); this.b = new Float32Array(W * 3); this.bn = new Float32Array(W * 3); this.bt = new Float32Array(W * 3); this.free = new Float32Array(W * 3); this.away = new Float32Array(W * 3); const r = mulberry32(this.spec.seed || 5); this.jit = Float32Array.from({ length: 64 }, () => r() - .5); }
  /** Разложить столбцы по длине пути поровну: зовётся при смене формы и концов полосы, а не каждый кадр. */
  layout(line) {
    const { lay, def, t0, t1, full, cum, sAt, at, uv, aux, shells } = this, w = def.width, { rows } = lay, W = MAXC + 1, edge = line.kind, s = rule(line, t0, t1, full, cum, false), cols = this.used = clamp(Math.round(s / lay.step), 2, MAXC);
    this.falls = lay.hang && (edge === 'hem' || edge === 'tier' || edge === 'cuff'); this.rise = lay.hang && edge === 'waist' ? .12 : 0; this.over = edge === 'over' ? .0022 : 0; const from = (ww) => (edge === 'neck' ? (lay.hang ? 0 : lay.inset * .3) : edge === 'waist' ? (lay.hang ? 0 : -ww) : edge === 'center' ? -ww / 2 : edge === 'over' && lay.hang ? -TIP.on : -(ww + lay.inset)), slim = this.slim = edge === 'over' && lay.hang, tip = this.tip || (this.tip = new Float32Array(W));
    for (let c = 0; c <= cols; c++) { const t = lerp(t0, t1, mark(cum, s * c / cols)); sAt[c] = s * c / cols; const k = tip[c] = slim ? clamp((line.wide(t) * TIP.share + TIP.on) / w, .02, 1) : 1; shells.forEach(([d0, , len], q) => { for (let r = 0; r < rows; r++) { if (this.falls && r) break; line.find(t, this.falls ? d0 - (lay.under ? lay.under[1] : .003) : d0 + (from(w * len) + w * len * r / (rows - 1)) * k, L0); at.put((q * rows + r) * W + c, L0); } }); }
    const rep = def.art ? (full ? s / Math.max(1, Math.round(s / def.repeat)) : def.repeat) : 1, wave = this.waveLen = lay.wave ? s / Math.max(3, Math.round(s / lay.wave)) : 0;
    shells.forEach((_, q) => { for (let r = 0; r < rows; r++) for (let c = 0; c <= cols; c++) { const i = (q * rows + r) * W + c, f = r / (rows - 1); if (!def.art) { uv[i * 2] = wave ? sAt[c] * 1.8 : f * w; uv[i * 2 + 1] = wave ? f * w : sAt[c]; aux[i * 4] = wave ? (1 - f) * .9 : 0; aux[i * 4 + 1] = wave ? (1 - f) * w + .001 : Math.min(f, 1 - f) * w + .0135; } else { uv[i * 2] = sAt[c] / rep + q * .37; uv[i * 2 + 1] = (1 - f) * tip[c]; } } });
    const g = this.mesh.geometry; g.setDrawRange(0, cols * this.per); g.attributes.uv.needsUpdate = g.attributes.aux.needsUpdate = true;
  }
  /** Прочитать строку мест: точки, нормали и нити — в рабочие массивы. */
  row(S, o) { const { used, b, bn, bt } = this; for (let c = 0, i = 0; c <= used; c++, i += 3) { S.read(o + c, P0, N0, T0); b[i] = P0.x; b[i + 1] = P0.y; b[i + 2] = P0.z; bn[i] = N0.x; bn[i + 1] = N0.y; bn[i + 2] = N0.z; bt[i] = T0.x; bt[i + 1] = T0.y; bt[i + 2] = T0.z; } }
  /** Направление вдоль полосы в столбце c последней прочитанной строки. */
  along(c) { const { b, used, full } = this, l = (c ? c - 1 : full ? used - 1 : 0) * 3, e = (c < used ? c + 1 : full ? 1 : used) * 3; return A0.set(b[e] - b[l], b[e + 1] - b[l + 1], b[e + 2] - b[l + 2]).normalize(); }
  phase(c, ww) { const s = this.sAt[c] / this.waveLen, k = Math.floor(s) & 63; this.ph = s * TAU + this.jit[k] * .9; this.am = this.lay.amp * ww * (1 + this.jit[(k + 9) & 63] * .7); }
  move(line, dt) { const w = this.def.width; for (let q = 0; q < this.shells.length; q++) { const ww = w * this.shells[q][2]; if (this.falls) this.fall(q, ww, dt); else this.lie(q, ww); this.shade(q); } this.sent(); }
  /** Свисает с края; первый слой запаздывает за тканью, остальные идут за ним. */
  fall(q, ww, dt) {
    const { lay, used, b, bn, bt, free, away, position: P, at } = this, W = MAXC + 1, { rows } = lay, turn = this.shells[q][1], kd = 1 - Math.exp(-LAG.k * dt), wave = this.waveLen, lift = lay.under ? -lay.under[0] : lay.lift; this.row(at, q * rows * W); this.ph = this.am = 0;
    for (let c = 0; c <= used; c++) {
      const i3 = c * 3; P0.set(b[i3], b[i3 + 1], b[i3 + 2]); N0.set(bn[i3], bn[i3 + 1], bn[i3 + 2]); this.along(c); if (wave) this.phase(c, ww); const { ph, am } = this; D0.set(bt[i3], bt[i3 + 1] - lay.fall, bt[i3 + 2]); if (turn) D0.addScaledVector(N0, turn); D0.normalize();
      if (q === 0) { const tx = P0.x + D0.x * ww, ty = P0.y + D0.y * ww, tz = P0.z + D0.z * ww; if (this.fresh) { free[i3] = tx; free[i3 + 1] = ty; free[i3 + 2] = tz; } let ex = free[i3] - tx, ey = free[i3 + 1] - ty, ez = free[i3 + 2] - tz; const el = Math.sqrt(ex * ex + ey * ey + ez * ez), mx = ww * LAG.max, k = (1 - kd) * (el > mx ? mx / el : 1); ex *= k; ey *= k; ez *= k; free[i3] = tx + ex; free[i3 + 1] = ty + ey; free[i3 + 2] = tz + ez; const g = lay.lag / ww; away[i3] = ex * g; away[i3 + 1] = ey * g; away[i3 + 2] = ez * g; }
      D0.x += away[i3]; D0.y += away[i3 + 1]; D0.z += away[i3 + 2]; D0.normalize(); W0.crossVectors(D0, A0).normalize(); if (W0.dot(N0) < 0 && !turn) W0.negate();
      for (let r = 0; r < rows; r++) { const f = r / (rows - 1), i = ((q * rows + r) * W + c) * 3, a = am * smooth(-.15, 1, f), o = lift * (1 - f * .6) + a * (1 + Math.cos(ph)) * .8, e = a * .7 * Math.sin(ph * 2); let y = P0.y + D0.y * ww * f + W0.y * o + A0.y * e, x = P0.x + D0.x * ww * f + W0.x * o + A0.x * e, z = P0.z + D0.z * ww * f + W0.z * o + A0.z * e; if (y < .003) { const k = .003 - y; x += N0.x * k; z += N0.z * k; y = .003; } P[i] = x; P[i + 1] = y; P[i + 2] = z; }
    }
  }
  /** Лежит на ткани; у талии кружево отходит от неё юбочкой, а пояс целиком сидит на гладком низу лифа, краем по шву: сборка начинается уже под ним и не протыкает его. */
  lie(q, ww) {
    const { lay, used, b, bn, position: P, normal: N, at, rise } = this, W = MAXC + 1, { rows } = lay, turn = this.shells[q][1], wave = this.waveLen;
    for (let r = 0; r < rows; r++) { const f = r / (rows - 1), o0 = (q * rows + r) * W; this.row(at, o0); for (let c = 0; c <= used; c++) { const j = c * 3, i = (o0 + c) * 3; let o = lay.lift + this.over + (lay.dome || 0) * (1 - (2 * f - 1) ** 2) + turn * ww * f * .5 + ww * rise * f, e = 0; if (wave) { this.phase(c, ww); const a = this.am * smooth(-.1, 1, f); o += a * (1 + Math.cos(this.ph)); e = a * .6 * Math.sin(this.ph * 2); this.along(c); } P[i] = b[j] + bn[j] * o + A0.x * e; P[i + 1] = b[j + 1] + bn[j + 1] * o + A0.y * e; P[i + 2] = b[j + 2] + bn[j + 2] * o + A0.z * e; if (this.slim) { N[i] = bn[j]; N[i + 1] = bn[j + 1]; N[i + 2] = bn[j + 2]; } } }
  }
  /** Нормали по самой полосе, а у кружева по распашной — от ткани, на которой оно лежит: у талии полоса сходит в нитку, и своей нормали у неё нет. Касательная — вдоль нити: у ленты нить идёт вдоль пути, у оборки — поперёк. */
  shade(q) {
    const { lay, used, full, position: P, normal: N, tangent: T } = this, W = MAXC + 1, { rows } = lay, along = !lay.wave, o0 = q * rows * W; for (let r = 0; r < rows; r++) for (let c = 0; c <= used; c++) {
      const i = o0 + r * W + c, l = full && c === 0 ? o0 + r * W + used - 1 : c ? i - 1 : i, e = full && c === used ? o0 + r * W + 1 : c < used ? i + 1 : i, a = r ? i - W : i, b = r < rows - 1 ? i + W : i, ux = P[e * 3] - P[l * 3], uy = P[e * 3 + 1] - P[l * 3 + 1], uz = P[e * 3 + 2] - P[l * 3 + 2], dx = P[b * 3] - P[a * 3], dy = P[b * 3 + 1] - P[a * 3 + 1], dz = P[b * 3 + 2] - P[a * 3 + 2];
      if (!this.slim) { const nx = dy * uz - dz * uy, ny = dz * ux - dx * uz, nz = dx * uy - dy * ux, k = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + 1e-20); N[i * 3] = nx * k; N[i * 3 + 1] = ny * k; N[i * 3 + 2] = nz * k; } const gx = along ? ux : dx, gy = along ? uy : dy, gz = along ? uz : dz, h = 1 / Math.sqrt(gx * gx + gy * gy + gz * gz + 1e-20); T[i * 4] = gx * h; T[i * 4 + 1] = gy * h; T[i * 4 + 2] = gz * h; }
  }
}

/**
 * Аппликация: рисунок лежит на ткани и растёт от края внутрь. Столбцы сетки — вершины самой ткани, поэтому складки её нигде не протыкают.
 * Вдоль края рисунок идёт по развёртке ткани в покое: на гребне складки роза той же ширины, что на столе, а остальное уходит во впадину.
 */
class Print extends Trim {
  build() { const { rows } = this.lay, n = MAXC * (rows - 1) * 6; this.strip(MAXC, rows); this.mesh.geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(n), 1)); this.at = new Spots((MAXC + 1) * rows); this.run = new Float32Array(MAXC + 1); this.wove = 0; this.mesh.onBeforeRender = (r, s, cam) => this.mesh.geometry.setDrawRange(0, cam.isPerspectiveCamera && inFrame(cam, this.mesh, this.position, (MAXC + 1) * this.lines, 3, 0, 7) ? this.wove : 0); }   // снизу, в контактной тени, её не видно
  /** Номера вершин: cols столбцов и n строк. Меняются, только когда меняется размер рисунка на ткани. */
  weave(cols, n) { if (cols === this.used && n === this.lines) return; this.used = cols; this.lines = n; const W = MAXC + 1, ix = this.mesh.geometry.index, A = ix.array; let q = 0; for (let r = 0; r < n - 1; r++) for (let c = 0; c < cols; c++) { const a = r * W + c, b = a + W; A[q++] = a; A[q++] = b; A[q++] = a + 1; A[q++] = a + 1; A[q++] = b; A[q++] = b + 1; } this.wove = q; ix.needsUpdate = true; }
  layout(line) {
    const { lay, def, t0, t1, full, cum, at, uv, run: U } = this, W = MAXC + 1, edge = line.kind, most = line.room() * .96, down = edge === 'neck' ? 1 : -1, S = line.grid ? line.surf : null, T = this.ts || (this.ts = new Float32Array(W)), R = this.rs || (this.rs = new Float32Array(lay.rows)), v0 = S ? line.v0() : 0; let n = 0, m = 0, all = 0, e = 0, short = 1, tall = 1, w = Math.min(def.width * (lay.most[edge] || .6), most), rep = def.repeat * w / def.width;
    if (S) {
      e = down > 0 ? 0 : S.mv - 1; while (e + down >= 0 && e + down < S.mv && Math.abs(S.vRow[e + down] - v0) < 1e-5) e += down; short = Math.min(line.len(0), line.len(.25), line.len(.5)); tall = Math.max(1e-4, Math.abs(S.vRow[clamp(e + down * 8, 0, S.mv - 1)] - v0) * short / 8);
      // развёртка: метры ткани от начала круга до каждого столбца на той высоте, где в рисунке самые крупные цветы; на швах клиньев столбец двойной, у половинок своя развёртка
      const G = this.gone && this.gone.length === S.mu ? this.gone : (this.gone = new Float32Array(S.mu)), o = clamp(e + down * Math.round(lay.eye * w / tall), 0, S.mv - 1) * S.mu; G[0] = 0; for (let c = 1; c < S.mu; c++) G[c] = G[c - 1] + (S.cols[c].side === 1 ? 0 : Math.abs(S.uv[(o + c) * 2] - S.uv[(o + c - 1) * 2])); all = G[S.mu - 1];
      const arc = (t) => { const k = Math.floor(t), f = t - k; let a = 0, b = S.mu - 1; while (b - a > 1) { const q = (a + b) >> 1; if (S.uCol[q] <= f) a = q; else b = q; } const h = S.uCol[b] - S.uCol[a]; return k * all + G[a] + (h > 1e-9 ? (G[b] - G[a]) * clamp((f - S.uCol[a]) / h) : 0); }, add = (t, x) => { if (n < MAXC && (!n || t - T[n - 1] > 1e-5)) { T[n] = t; U[n++] = x; } };
      add(t0, arc(t0)); for (let k = Math.floor(t0); k <= Math.floor(t1); k++) for (let c = 0; c < S.mu; c++) { const t = S.uCol[c] + k; if (t > t0 && t < t1 - 1e-5) add(t, k * all + G[c]); } T[n] = t1; U[n++] = full ? U[0] + all : arc(t1);
    } else { all = rule(line, t0, t1, full, cum, false, -w * lay.eye); const k = clamp(Math.round(all / lay.step), 2, MAXC); for (; n <= k; n++) { T[n] = lerp(t0, t1, mark(cum, all * n / k)); U[n] = all * n / k; } }
    // по кругу рисунок укладывается целое число раз: чуть меняется его размер, а не ширина — цветы не сплющены
    if (full) { const was = rep; rep = all / Math.max(1, Math.ceil(all / rep - .2)); w = Math.min(most, w * rep / was); }
    // строки: у сетки — по строкам самой ткани от края внутрь, шаг около row; последняя ложится ровно на верх рисунка
    if (S) { const by = Math.max(1, Math.round(lay.row / tall), Math.ceil(w / tall / (lay.rows - 2))); do { R[m] = Math.abs(S.vRow[clamp(e + down * by * m, 0, S.mv - 1)] - v0); } while (R[m++] * short < w && m < lay.rows); } else { for (; m * lay.row < w && m < lay.rows - 1; m++) R[m] = m * lay.row; R[m++] = w; }
    this.weave(n - 1, m);
    for (let c = 0; c < n; c++) { const len = S ? line.len(T[c]) : 1; for (let r = 0; r < m; r++) { const d = Math.min(w, R[r] * len), i = r * W + c; line.find(T[c], down * d, L0); at.put(i, L0); uv[i * 2] = U[c] / rep; uv[i * 2 + 1] = Math.min(.996, d / w); } } this.mesh.geometry.attributes.uv.needsUpdate = true; this.high = lay.lift + (S ? 0 : .0022);
  }
  move() { const { at, used, lines, high, position: P, normal: N, tangent: T } = this, W = MAXC + 1; for (let r = 0; r < lines; r++) for (let c = 0; c <= used; c++) { const i = r * W + c, j = i * 3; at.read(i, P0, N0, T0); P[j] = P0.x + N0.x * high; P[j + 1] = P0.y + N0.y * high; P[j + 2] = P0.z + N0.z * high; N[j] = N0.x; N[j + 1] = N0.y; N[j + 2] = N0.z; T[i * 4] = T0.x; T[i * 4 + 1] = T0.y; T[i * 4 + 2] = T0.z; } this.sent(); }
}

/** Бусина из октаэдра, ребро которого поделено на n: круглее шара из широт и втрое легче. */
function bead(n) {
  const P = [], ix = [], seen = new Map(), at = (x, y, z) => { const key = x + ',' + y + ',' + z, l = Math.hypot(x, y, z); let i = seen.get(key); if (i === undefined) { seen.set(key, i = P.length / 3); P.push(x / l, y / l, z / l); } return i; };
  for (const sx of [1, -1]) for (const sy of [1, -1]) for (const sz of [1, -1]) { const q = (i, j) => at(sx * i, sy * j, sz * (n - i - j)), out = (a, b, c) => (sx * sy * sz > 0 ? ix.push(a, b, c) : ix.push(a, c, b)); for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) { out(q(i, j), q(i + 1, j), q(i, j + 1)); if (i + j < n - 1) out(q(i + 1, j), q(i + 1, j + 1), q(i, j + 1)); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); g.setIndex(ix); return g;
}
const BALL = [bead(3), bead(2), new THREE.SphereGeometry(1, 5, 3)];   // бусина в упор, на крупном плане и на фигуре целиком: там она в шесть точек экрана
/** Жемчуг нитью по ткани. */
class Beads extends Trim {
  build() { const n = this.lay.max, m = this.mesh = new THREE.InstancedMesh(BALL[0], null, n), a = m.instanceMatrix.array; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); a.fill(0); for (let i = 0; i < n; i++) a[i * 16 + 15] = 1; m.castShadow = false; this.at = new Spots(n); this.live = 0; m.onBeforeRender = (r, s, cam) => { m.count = cam.isPerspectiveCamera && cam.name !== 'mirror' && inFrame(cam, m, a, this.live, 16, 12, 3) ? this.live : 0; }; }   // в размытом отражении и в контактной тени бусин не видно
  dispose() { this.mesh.removeFromParent(); this.mesh.dispose(); }
  layout(line) { const { lay, t0, t1, full, cum, at } = this, edge = line.kind, d = edge === 'neck' ? lay.inset * .5 : edge === 'waist' || edge === 'center' ? 0 : -lay.inset, s = rule(line, t0, t1, full, cum, false), cols = clamp(Math.round(s / lay.step), 2, lay.max - 1); this.live = full ? cols : cols + 1; for (let c = 0; c < this.live; c++) { line.find(lerp(t0, t1, mark(cum, s * c / cols)), d, L0); at.put(c, L0); } }
  ball(i, x, y, z, r) { const a = this.mesh.instanceMatrix.array, o = i * 16; a[o] = a[o + 5] = a[o + 10] = r; a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; }
  move(line, dt, far) { const { lay, at, live } = this, h = lay.lift; for (let c = 0; c < live; c++) { at.read(c, P0, N0); this.ball(c, P0.x + N0.x * h, P0.y + N0.y * h, P0.z + N0.z * h, lay.bead); } this.sent(far); }
  sent(far) { this.mesh.geometry = BALL[far]; this.mesh.instanceMatrix.needsUpdate = true; }
}

/** Гирлянда: нить провисает дугами между точками подвеса. Середина дуги — маятник на нити своей длины, бусины не заходят в ткань. */
class Swags extends Beads {
  build() { super.build(); const { arcs } = this.lay; this.hook = new Spots(arcs + 1); this.low = new Spots(arcs); this.A = new Float32Array((arcs + 1) * 3); this.X = new Float32Array(arcs * 3); this.V = new Float32Array(arcs * 3); this.mid = new Float32Array(arcs * 3); this.len = new Float32Array(arcs); this.q = new Float32Array(64); this.c = new Float32Array(64 * 5); this.w = new Float32Array(64 * 6); this.b = new Float32Array(64 * 3); this.e = new Float32Array(66 * 3); }
  layout(line) {
    const { lay, def, t0, t1, full, cum, at, hook, low } = this, [size, up0, whole] = lay.at[line.kind] || lay.at.hem, T = this.ts || (this.ts = new Float32Array(lay.arcs + 1)); let n = 1, span = 0, sag = 0, up = up0; for (let k = 0; k < (whole ? 2 : 1); k++) { const s = rule(line, t0, t1, full, cum, true, k ? up : 0); n = this.n = clamp(Math.round(s / (def.repeat * size)), 1, lay.arcs); span = s / n; sag = this.sag = span * lay.sag; if (whole) up = up0 - sag; }   // шаг дуг — по самой линии подвеса: внутри угла она короче кромки
    // точки подвеса — на гребнях складок рядом с ровной разметкой
    let mx = 0, mz = 0; for (let i = 0; i < K; i++) { mx += RP[i * 3] / K; mz += RP[i * 3 + 2] / K; } const ring = full && (line.kind === 'hem' || line.kind === 'tier'); for (let k = 0; k <= n; k++) { let t = lerp(t0, t1, mark(cum, span * k)); if (ring && k && k < n) { let b = -1, bt = t; for (let j = -4; j <= 4; j++) { const x = t + j * .055 * (t1 - t0) / n; line.find(x, up, L0); L0.surf.sample(L0, P0); const r = Math.hypot(P0.x - mx, P0.z - mz) - Math.abs(j) * .0012; if (r > b) { b = r; bt = x; } } t = bt; } T[k] = t; line.find(t, up, L0); hook.put(k, L0); }
    // бусины по дуге поровну: таблица долей q для параболы этого провиса
    const L = Math.hypot(span, sag * 2.3), room = Math.floor((lay.max - 3 * (n + 1)) / n), N = this.N = clamp(Math.round(L / lay.step), 4, Math.min(62, room)), F = (q) => { let a = 0; for (let i = 0; i < 24; i++) { const x = (i + .5) / 24 * q; a += Math.hypot(span, 4 * sag * (1 - 2 * x)) * q / 24; } return a; }, all = F(1); for (let j = 0; j < N; j++) { let a = 0, b = 1; for (let i = 0; i < 16; i++) { const m = (a + b) / 2; if (F(m) < all * j / N) a = m; else b = m; } this.q[j] = (a + b) / 2; }
    for (let k = 0; k < n; k++) { for (let j = 1; j < N; j++) { const q = this.q[j]; line.find(lerp(T[k], T[k + 1], q), up + sag * 4 * q * (1 - q), L0); at.put(k * N + j, L0); } line.find((T[k] + T[k + 1]) / 2, up + sag, L0); low.put(k, L0); hook.read(k, P0); hook.read(k + 1, Q0); this.len[k] = Math.hypot(P0.distanceTo(Q0), sag * 2.5); }
    this.joints = n + (full ? 0 : 1); this.live = n * N + this.joints * 2; this.whole = !!whole;
  }
  move(line, dt, far) {
    const { lay, n, N, at, hook, low, A, X, V, mid: M, len, q } = this, h = Math.min(dt, .04), damp = Math.exp(-lay.drag * h), iv = h > 1e-4 ? 1 / h : 0, up = lay.joint * .7;
    for (let k = 0; k <= n; k++) { hook.read(k, P0, N0); const i = k * 3; A[i] = P0.x + N0.x * up; A[i + 1] = P0.y + N0.y * up; A[i + 2] = P0.z + N0.z * up; }
    for (let k = 0; k < n; k++) {
      const i = k * 3, ax = A[i], ay = A[i + 1], az = A[i + 2], bx = A[i + 3], by = A[i + 4], bz = A[i + 5], mx = (ax + bx) / 2, my = (ay + by) / 2, mz = (az + bz) / 2, cx = bx - ax, cy = by - ay, cz = bz - az, c2 = cx * cx + cy * cy + cz * cz, steep = cy * cy / (c2 + 1e-6); low.read(k, P0); D0.set(P0.x - mx, P0.y - my, P0.z - mz); const reach = D0.length(), hang = .4 * Math.sqrt(Math.max(len[k] * len[k] - c2, 1e-5)) * (1 - .25 * steep), sag = this.whole ? Math.min(hang, Math.max(reach, .01)) : hang; D0.normalize().multiplyScalar(steep * 1.6); D0.y -= 1 - steep * .6; D0.normalize();   // по отвесному краю нить лежит на ткани дугой от кромки, по ровному — висит
      if (this.fresh) { X[i] = mx + D0.x * sag; X[i + 1] = my + D0.y * sag; X[i + 2] = mz + D0.z * sag; V[i] = V[i + 1] = V[i + 2] = 0; M[i] = mx; M[i + 1] = my; M[i + 2] = mz; }
      const ux = clamp((mx - M[i]) * iv, -8, 8), uy = clamp((my - M[i + 1]) * iv, -8, 8), uz = clamp((mz - M[i + 2]) * iv, -8, 8); M[i] = mx; M[i + 1] = my; M[i + 2] = mz; const ox = X[i], oy = X[i + 1], oz = X[i + 2]; const gh = G9 * h; let x = ox + (ux + (V[i] - ux) * damp + D0.x * gh) * h, y = oy + (uy + (V[i + 1] - uy) * damp + D0.y * gh) * h, z = oz + (uz + (V[i + 2] - uz) * damp + D0.z * gh) * h, dx = x - mx, dy = y - my, dz = z - mz; const g = sag / Math.sqrt(dx * dx + dy * dy + dz * dz + 1e-9); x = mx + dx * g; y = my + dy * g; z = mz + dz * g;
      // ткань под дугой: места бусин и общая нормаль без наклона отдельных складок — иначе бусина уходит вбок, под соседний гребень
      const { c, w: W } = this; let nx = 0, ny = 0, nz = 0; for (let j = 1; j < N; j++) { at.read(k * N + j, P0, N0); const o = j * 6; W[o] = P0.x; W[o + 1] = P0.y; W[o + 2] = P0.z; W[o + 3] = N0.x; W[o + 4] = N0.y; W[o + 5] = N0.z; c[j * 5] = P0.x - ax; c[j * 5 + 1] = P0.y - ay; c[j * 5 + 2] = P0.z - az; nx += N0.x; ny += N0.y; nz += N0.z; }
      const cl = 1 / Math.sqrt(c2 + 1e-9), vx = cx * cl, vy = cy * cl, vz = cz * cl; { const t = nx * vx + ny * vy + nz * vz; nx -= vx * t; ny -= vy * t; nz -= vz * t; const l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + 1e-9); nx *= l; ny *= l; nz *= l; }
      low.read(k, P0); const e = (x - P0.x) * nx + (y - P0.y) * ny + (z - P0.z) * nz - lay.bead; if (e < 0) { x -= nx * e; y -= ny * e; z -= nz * e; } V[i] = clamp((x - ox) * iv, -8, 8); V[i + 1] = clamp((y - oy) * iv, -8, 8); V[i + 2] = clamp((z - oz) * iv, -8, 8); X[i] = x; X[i + 1] = y; X[i + 2] = z; if (!(x === x && V[i] === V[i])) { X[i] = mx; X[i + 1] = my - sag; X[i + 2] = mz; V[i] = V[i + 1] = V[i + 2] = 0; } dx = X[i] - mx; dy = X[i + 1] - my; dz = X[i + 2] - mz;
      // нить ложится на самый высокий гребень в этом месте и натянута между гребнями, во впадины не ныряет
      for (let j = 1; j < N; j++) { const o = j * 5, X0 = c[o], Y0 = c[o + 1], Z0 = c[o + 2]; c[o] = X0 * vx + Y0 * vy + Z0 * vz; c[o + 1] = X0 * nx + Y0 * ny + Z0 * nz; } const near = lay.step * 1.15, wn = dx * nx + dy * ny + dz * nz, wv = dx * vx + dy * vy + dz * vz, L = Math.sqrt(c2);
      for (let j = 1; j < N; j++) { const f = q[j], w = 4 * f * (1 - f), s = f * L + w * wv; let m = -1; for (let t = Math.max(1, j - 9), t1 = Math.min(N - 1, j + 9); t <= t1; t++) { const g = c[t * 5] - s; if (g < near && g > -near && c[t * 5 + 1] > m) m = c[t * 5 + 1]; } c[j * 5 + 3] = c[j * 5 + 4] = w * wn; if (m > -1) c[j * 5 + 4] = Math.max(w * wn, m + lay.bead); } c[4] = c[N * 5 + 4] = 0;
      for (let p = 0; p < 4; p++) for (let j = 1; j < N; j++) { const m = (c[j * 5 - 1] + c[j * 5 + 9]) * .5; if (m > c[j * 5 + 4]) c[j * 5 + 4] = m; }
      // напоследок каждая бусина — снаружи ближайшего к ней места ткани; толчки сглажены вдоль нити, чтобы она не рвалась
      const B = this.b, E = this.e; E.fill(0); for (let j = 1; j < N; j++) { const f = q[j], w = 4 * f * (1 - f), o = c[j * 5 + 4] - c[j * 5 + 3], i = j * 3, px = B[i] = ax + cx * f + dx * w + nx * o, py = B[i + 1] = ay + cy * f + dy * w + ny * o, pz = B[i + 2] = az + cz * f + dz * w + nz * o; let b = 9, s = 0; for (let t = Math.max(1, j - 3); t <= Math.min(N - 1, j + 3); t++) { const a = t * 6, d = (px - W[a]) ** 2 + (py - W[a + 1]) ** 2 + (pz - W[a + 2]) ** 2; if (d < b) { b = d; s = a; } } const e = lay.bead * .8 - (px - W[s]) * W[s + 3] - (py - W[s + 1]) * W[s + 4] - (pz - W[s + 2]) * W[s + 5]; if (e > 0) { const k = Math.min(e, .022); E[i] = W[s + 3] * k; E[i + 1] = W[s + 4] * k; E[i + 2] = W[s + 5] * k; } }
      for (let p = 0; p < 3; p++) { let x0 = 0, y0 = 0, z0 = 0; for (let i = 3; i < N * 3; i += 3) { const x1 = E[i], y1 = E[i + 1], z1 = E[i + 2]; E[i] = (x0 + 2 * x1 + E[i + 3]) * .25; E[i + 1] = (y0 + 2 * y1 + E[i + 4]) * .25; E[i + 2] = (z0 + 2 * z1 + E[i + 5]) * .25; x0 = x1; y0 = y1; z0 = z1; } }
      for (let j = 1; j < N; j++) { const f = q[j], r = lay.bead * (.80 + 1.44 * f * (1 - f)), i = j * 3, py = B[i + 1] + E[i + 1]; this.ball(k * N + j, B[i] + E[i], py < r ? r : py, B[i + 2] + E[i + 2], r); } this.ball(k * N, ax, ay, az, lay.joint);
    }
    // стык: крупная жемчужина и капля под ней — висит туда же, куда соседняя дуга
    const [r1, r2] = lay.drop, J = this.joints; for (let k = 0; k < J; k++) { const a = Math.min(k, n - 1) * 3, b = (k ? k - 1 : this.full ? n - 1 : 0) * 3, i = k * 3, o = n * N + k * 2; let dx = X[a] - M[a] + X[b] - M[b], dy = X[a + 1] - M[a + 1] + X[b + 1] - M[b + 1], dz = X[a + 2] - M[a + 2] + X[b + 2] - M[b + 2]; const l = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz + 1e-9); dx *= l; dy *= l; dz *= l; hook.read(k, P0, N0); const s = dx * N0.x + dy * N0.y + dz * N0.z; if (s < 0) { dx -= N0.x * s; dy -= N0.y * s; dz -= N0.z * s; } const end = k === n, d1 = end ? 0 : lay.joint + r1 * .9, d2 = lay.joint + r1 * 1.7 + r2; this.ball(o, A[i] + dx * d1, A[i + 1] + dy * d1, A[i + 2] + dz * d1, end ? lay.joint : r1); this.ball(o + 1, A[i] + dx * d2, A[i + 1] + dy * d2, A[i + 2] + dz * d2, r2); }
    this.sent(far);
  }
}
/** Отделка нужного вида. */
export const makeTrim = (spec, M, fabricOf) => { const id = (byId(TRIMS, spec.kind) || TRIMS[0]).id, L = LAY[id] || LAY.lace_scallop, T = L.arcs ? Swags : L.most ? Print : L.bead ? Beads : Strip; return new T(spec, M, fabricOf); };

// ───────────────────────────── декор ─────────────────────────────
const SWING = { f: 2.1, z: .16, k: .045, max: .55 };   // маятник: частота, затухание, рад на 1 м/с, предел
const AX = ['x', 'y', 'z'], RING = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1], [-.7, -.7], [.7, -.7], [-.7, .7], [.7, .7]], REST = .40;   // точки опоры вокруг предмета (в долях размера): он лежит на гребнях складок, а не тонет в ложбине
const TAIL = { id: 'bow_long', n: 9, len: .33, side: .045, from: .035, lag: .045, max: .10, over: .005 };   // хвосты длинного банта: точек вдоль, длина и полуширина опоры, откуда гнутся, запаздывание (с) и его предел, над тканью — м
const lib = new Map(), loader = new GLTFLoader();
/** Модель декора: assets/props/<id>.glb; нет файла — простая форма того же размера. Файл уже разобран материалами (M.model) — берём оттуда: разбирать дважды незачем. */
function model(kind, M) {
  if (!lib.has(kind)) { const D = byId(DECOR, kind) || DECOR[0], own = M && M.model && M.model(kind); lib.set(kind, (own ? Promise.resolve(own.ready).then(() => own.scene) : loader.loadAsync(new URL(`../../../a/76346ee8/props/${kind}.glb`, import.meta.url).href).then((g) => g.scene)).then((scene) => { const out = []; scene.updateMatrixWorld(true); scene.traverse((o) => { if (o.isMesh) { const q = o.geometry.clone().applyMatrix4(o.matrixWorld); if (!q.attributes.normal) q.computeVertexNormals(); out.push({ geo: q, mat: o.material }); } }); return out.length ? out : null; }).catch(() => null).then((r) => { if (r) return r; log('event', 'decor.missing', kind); const q = new THREE.SphereGeometry(D.size * .4, 20, 14); q.scale(1, .8, .5); q.translate(0, 0, D.size * .16); return [{ geo: q, mat: null }]; })); }
  return lib.get(kind);
}
const X0 = v(), Y0 = v(), Z0 = v(), U0 = v(), V0 = v();
const flat = (a) => { const o = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { o[i * 3] = a.getX(i); o[i * 3 + 1] = a.getY(i); o[i * 3 + 2] = a.getZ(i); } return o; };   // у GLB атрибуты перемежёны
export class Decor {
  constructor(spec, M) {
    this.spec = spec; this.M = M; this.def = byId(DECOR, spec.kind) || DECOR[0]; this.mesh = new THREE.Group(); this.mesh.name = 'decor:' + spec.kind; this.mesh.matrixAutoUpdate = false; this.soft = this.def.id === TAIL.id; this.fresh = true; this.dirty = true;
    this.pos = v(); this.was = v(); this.s = v(); this.sv = v(); this.ring = RING.map(() => ({})); this.pts = RING.map(v); if (this.soft) { const n = TAIL.n; this.tail = Array.from({ length: n * 3 }, () => ({})); this.tp = Array.from({ length: n }, v); this.tn = Array.from({ length: n }, v); this.tw = Array.from({ length: n }, v); this.ts = Array.from({ length: n }, v); this.tq = [v(), v(), v()]; } this.ready = this.build();   // ready — модель встала на платье
  }
  async build() {
    const kind = this.spec.kind, parts = await model(kind, this.M); if (this.dead || kind !== this.spec.kind) return; this.mesh.clear(); this.bend = [];
    for (const { geo, mat } of parts) { let g = geo; if (this.soft) { g = geo.clone(); const b = { geo: g }; for (const [k, to] of [['position', 'pos'], ['normal', 'nor']]) { b[to] = flat(geo.attributes[k]); g.setAttribute(k, new THREE.BufferAttribute(b[to].slice(), 3).setUsage(THREE.DynamicDrawUsage)); } this.bend.push(b); } const m = new THREE.Mesh(g, this.skin(mat)); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; if (m.material.userData.depth) m.customDepthMaterial = m.material.userData.depth; this.mesh.add(m); } this.src = parts;
  }
  /** Материал — всегда от «Картинки»: рисунок и рельеф она берёт из того же GLB, поэтому на платье предмет такой же, как в лотке. */
  skin(mat) { const color = this.def.tint && this.spec.color ? this.spec.color : undefined; if (this.M) return this.M.decor(this.spec.kind, { color }); const m = mat ? mat.clone() : new THREE.MeshStandardMaterial(); if (color) m.color.set(color); return m; }
  paint() { if (this.src) this.mesh.children.forEach((m, i) => { m.material = this.skin(this.src[i].mat); if (m.material.userData.depth) m.customDepthMaterial = m.material.userData.depth; }); }
  /** spot(part, u, v, dx, dy, out) — место на платье рядом с креплением (garment.js); ver — номер формы: сменился — места ищем заново. */
  step(spot, ver, live, dt) {
    this.mesh.visible = live; if (!live) { this.fresh = true; return; } const { spec: q, def, ring, pts } = this, k = q.scale || 1, a = q.rot || 0, c = Math.cos(a), s = Math.sin(a);
    if (this.dirty || this.ver !== ver) { const r = def.size * REST * k; RING.forEach(([x, y], i) => spot(q.part, q.u, q.v, x * r, y * r, ring[i])); if (this.soft) for (let i = 0; i < TAIL.n; i++) { const d = TAIL.len * k * i / (TAIL.n - 1); for (let j = 0; j < 3; j++) { const x = (j - 1) * TAIL.side * k; spot(q.part, q.u, q.v, s * d + c * x, c * d - s * x, this.tail[i * 3 + j]); } } this.dirty = false; this.ver = ver; }
    for (let i = 0; i < 9; i++) ring[i].surf.sample(ring[i], pts[i], i ? null : N0, i ? null : T0);
    // мелкое держится за саму ткань, крупное — за огибающую складок
    U0.subVectors(pts[2], pts[1]); V0.subVectors(pts[4], pts[3]); Z0.crossVectors(V0, U0).normalize(); if (Z0.dot(N0) < 0) Z0.negate(); N0.lerp(Z0, smooth(.015, .05, def.size * k)).normalize(); let lift = 0; for (let i = 1; i < 9; i++) lift = Math.max(lift, U0.subVectors(pts[i], pts[0]).dot(N0)); lift = Math.min(lift * .85, def.size * k * .7) + .002;
    const P = this.pos.copy(pts[0]).addScaledVector(N0, lift); if (this.fresh) { this.was.copy(P); this.s.set(0, 0, 0); this.sv.set(0, 0, 0); }
    // маятник: отклонение против скорости точки крепления
    const W = SWING, w = TAU * W.f, h = Math.min(dt, .04), iv = dt > 1e-4 ? 1 / dt : 0; for (const x of AX) { const vel = clamp((P[x] - this.was[x]) * iv, -6, 6), t = -vel * W.k; this.sv[x] += (w * w * (t - this.s[x]) - 2 * W.z * w * this.sv[x]) * h; this.s[x] = clamp(this.s[x] + this.sv[x] * h, -W.max, W.max); if (!(this.s[x] === this.s[x])) this.s[x] = this.sv[x] = 0; } this.was.copy(P);
    Z0.copy(N0); Y0.copy(V0).normalize().negate(); Y0.y += .15; Y0.addScaledVector(this.s, -1).addScaledVector(Z0, -Y0.dot(Z0)).normalize(); Z0.addScaledVector(this.s, .25).normalize(); X0.crossVectors(Y0, Z0).normalize(); Y0.crossVectors(Z0, X0); U0.copy(X0).multiplyScalar(c).addScaledVector(Y0, s); Y0.multiplyScalar(c).addScaledVector(X0, -s); X0.copy(U0);
    const e = this.mesh.matrix.elements; if (this.soft) { this.tails(dt, k); this.fresh = false; return; } this.fresh = false;
    e[0] = X0.x * k; e[1] = X0.y * k; e[2] = X0.z * k; e[4] = Y0.x * k; e[5] = Y0.y * k; e[6] = Y0.z * k; e[8] = Z0.x * k; e[9] = Z0.y * k; e[10] = Z0.z * k; e[12] = P.x; e[13] = P.y; e[14] = P.z; this.mesh.matrixWorldNeedsUpdate = true;
  }
  /** Длинный бант: узел и петли жёсткие, хвосты гнутся по юбке и запаздывают за ней. */
  tails(dt, k) {
    const { tail, tp, tn, tw, ts, tq, bend, pos: O } = this, n = TAIL.n, vk = dt > 1e-4 ? TAIL.lag / dt : 0, kv = 1 - Math.exp(-12 * dt); if (!bend || !bend.length) return;
    for (let i = 0; i < n; i++) { for (let j = 0; j < 3; j++) { const L = tail[i * 3 + j]; L.surf.sample(L, tq[j], j === 1 ? tn[i] : null); } const C = tp[i].copy(tq[0]).add(tq[1]).add(tq[2]).multiplyScalar(1 / 3), N = tn[i]; if (i) { U0.subVectors(tq[2], tq[0]); V0.subVectors(C, tp[i - 1]); W0.crossVectors(V0, U0); if (W0.lengthSq() > 1e-12) { W0.normalize(); if (W0.dot(N) < 0) W0.negate(); N.copy(W0); } } else N.copy(Z0); let up = 0; for (let j = 0; j < 3; j++) up = Math.max(up, U0.subVectors(tq[j], C).dot(N)); C.addScaledVector(N, up + TAIL.over); }
    for (let i = 1; i < n; i++) { const f = i / (n - 1), C = tp[i], S = ts[i]; if (this.fresh) { tw[i].copy(C); S.set(0, 0, 0); } U0.subVectors(tw[i], C).multiplyScalar(vk * f * f); const l = U0.length(), m = TAIL.max * f; if (l > m) U0.multiplyScalar(m / l); S.lerp(U0, kv); tw[i].copy(C); C.add(S); const inn = S.dot(tn[i]); if (inn < 0) C.addScaledVector(tn[i], -inn * .9); if (C.y < .01) C.y = .01; }
    const st = TAIL.len / (n - 1), a0 = TAIL.from;
    for (const b of bend) {
      const src = b.pos, sn = b.nor, dst = b.geo.attributes.position.array, dn = b.geo.attributes.normal.array;
      for (let i = 0; i < src.length; i += 3) {
        const x = src[i], y = src[i + 1], z = src[i + 2], ax = sn[i], ay = sn[i + 1], az = sn[i + 2]; let px = O.x + (X0.x * x + Y0.x * y + Z0.x * z) * k, py = O.y + (X0.y * x + Y0.y * y + Z0.y * z) * k, pz = O.z + (X0.z * x + Y0.z * y + Z0.z * z) * k, nx = X0.x * ax + Y0.x * ay + Z0.x * az, ny = X0.y * ax + Y0.y * ay + Z0.y * az, nz = X0.z * ax + Y0.z * ay + Z0.z * az;
        if (y < -a0 * .5) { const w = smooth(a0 * .5, a0 * 2.2, -y), f = Math.min(-y / st, n - 1.001), g = f | 0, t = f - g, A = tp[g], B = tp[g + 1], NA = tn[g], NB = tn[g + 1]; let tx = B.x - A.x, ty = B.y - A.y, tz = B.z - A.z; const l = 1 / Math.sqrt(tx * tx + ty * ty + tz * tz + 1e-12); tx *= l; ty *= l; tz *= l; const mx = NA.x + (NB.x - NA.x) * t, my = NA.y + (NB.y - NA.y) * t, mz = NA.z + (NB.z - NA.z) * t; let ux = my * tz - mz * ty, uy = mz * tx - mx * tz, uz = mx * ty - my * tx; const ul = 1 / Math.sqrt(ux * ux + uy * uy + uz * uz + 1e-12); ux *= ul; uy *= ul; uz *= ul; if (ux * X0.x + uy * X0.y + uz * X0.z < 0) { ux = -ux; uy = -uy; uz = -uz; }
          const qx = A.x + (B.x - A.x) * t + (ux * x + mx * z) * k, qy = A.y + (B.y - A.y) * t + (uy * x + my * z) * k, qz = A.z + (B.z - A.z) * t + (uz * x + mz * z) * k; px += (qx - px) * w; py += (qy - py) * w; pz += (qz - pz) * w; nx += (ux * ax - tx * ay + mx * az - nx) * w; ny += (uy * ax - ty * ay + my * az - ny) * w; nz += (uz * ax - tz * ay + mz * az - nz) * w; }
        dst[i] = px; dst[i + 1] = py; dst[i + 2] = pz; dn[i] = nx; dn[i + 1] = ny; dn[i + 2] = nz;
      }
      b.geo.attributes.position.needsUpdate = b.geo.attributes.normal.needsUpdate = true;
    }
  }
  dispose() { this.dead = true; this.mesh.removeFromParent(); for (const b of this.bend || []) b.geo.dispose(); }
}
