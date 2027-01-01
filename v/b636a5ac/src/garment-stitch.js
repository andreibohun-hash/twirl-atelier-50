// garment-stitch.js — след руки на готовом платье: строчка по талии, рельефам, вырезу и подолу, волна неровного края и нитки грубого реза.
// Всё это одна сетка и один вызов, только в главном кадре. Стежок — трёхгранный брусок из двух сечений на готовых вершинах ткани, своей физики нет.
import * as THREE from 'three';
import { FABRICS, byId } from './data.js';
import { TAU, clamp, lerp, smooth, mulberry32 } from './util.js';

export const STITCH = {
  len: .0068, step: .0100,                         // длина стежка и шаг, м: крупнее настоящих, чтобы отделочная строчка читалась в полный рост
  wide: .0021, high: .0011, lift: .0003,           // ширина, высота и отход от ткани, м
  at: .0125,                                       // расстояние до шва или края, м
  tone: [.07, .80, .42, 1.12],                     // нить в тон: светлее ткани на столько; у ткани светлее третьего числа — темнее, в стольких долях; на прозрачной — своя доля
  max: 1500,                                       // стежков в сетке; длинному подолу шаг растягивается
};
export const HAND = {
  see: [.12, .36],                                 // след мельче первого числа не виден, со второго виден целиком (доля от ±9)
  hem: .019, reach: .045,                          // край подола: увод при следе ±9 и высота, на которой он гаснет, м
  notch: { size: .0090, step: .045, cols: 6 },     // ступеньки от ножниц на грубом крае: высота и шаг, м; не чаще, чем через столько столбцов сетки
  line: { waist: .0160, neck: .0045, seam: .0060, hem: .0050 },   // увод строчки при следе ±9, м
  cord: .0090,                                     // кант талии гуляет вместе со строчкой, м
  pucker: { from: .40, amp: .0130, waves: 17, reach: .065, gather: .8, deep: 1.1 },   // ткань собирается у кривого шва: с какого следа, высота волны (м), волн вокруг, докуда вверх (м), мелкие заломы, тень в ложбинке
  tail: { n: 3, from: .60, apart: 4, len: [.050, .100], r: .0010, rows: 9 },     // нитки на грубом резе: сколько, с какого следа, не ближе стольких долей следа, длина и радиус, м; сечений
};

/** След руки: 32 целых −9..9 → плавная функция u → −1..1 по кругу. null — ровно. */
export function handLine(a) {
  if (!a || !a.length) return null; const n = a.length, q = Float32Array.from(a, (x) => { const k = clamp((+x || 0) / 9, -1, 1); return k * smooth(HAND.see[0], HAND.see[1], Math.abs(k)); }); if (!q.some((x) => x)) return null;
  const f = (u) => { const x = (u - Math.floor(u)) * n - .5, i = Math.floor(x), t = x - i, a0 = q[(i - 1 + n) % n], a1 = q[(i + n) % n], a2 = q[(i + 1) % n], a3 = q[(i + 2) % n]; return a1 + .5 * t * (a2 - a0 + t * (2 * a0 - 5 * a1 + 4 * a2 - a3 + t * (3 * (a1 - a2) + a3 - a0))); }; f.raw = q; return f;
}
/** Насколько собрана ткань у шва в точке u: 0 — гладко. */
export const puckerAt = (hand, u) => (hand ? smooth(HAND.pucker.from, .95, Math.abs(hand(u))) : 0);
/** Сборка в d метрах над швом: out[0] — высота, м, out[1] — открытость 0..1. Гребешки круглые, ложбинки между ними узкие и тёмные; внутрь ткань не уходит. */
export function pucker(hand, u, d, out) { const k = puckerAt(hand, u), P = HAND.pucker; if (!(k > 0)) { out[0] = 0; out[1] = 1; return out; } const low = (.5 + .5 * Math.cos(TAU * u * P.waves + 1.6 * Math.sin(TAU * u * 5 + 1))) ** 1.8, f = k * Math.exp(-((d / P.reach) ** 2)) * smooth(-.004, .014, d); out[0] = P.amp * f * (1 - low); out[1] = 1 - P.deep * f * low; return out; }
/** Край подола: плавная волна следа и ступеньки на грубых местах. girth — обхват края, cols — столбцов в сетке. */
export function hemLine(hand, girth, cols, seed) { if (!hand) return null; const N = HAND.notch, n = Math.max(8, Math.round(Math.min(girth / N.step, cols / N.cols))), r = mulberry32(seed * 57 + 3), a = Array.from({ length: n }, () => [r(), .4 + .6 * r()]); return (u) => { const h = hand(u), x = (u - Math.floor(u)) * n, i = Math.min(n - 1, x | 0), t = x - i, [p, s] = a[i]; const e = .62 + .2 * p; return h * HAND.hem + smooth(.30, .85, Math.abs(h)) * N.size * s * (t < e ? 2 * smooth(0, e, t) - 1 : 1 - 2 * smooth(e, 1, t)); }; }

const tone = (id, c) => { const [up, down, from, thin] = STITCH.tone, f = byId(FABRICS, id) || FABRICS[0]; c.set(f.color); return f.family === 'chiffon' ? c.multiplyScalar(thin) : .2126 * c.r + .7152 * c.g + .0722 * c.b > from ? c.multiplyScalar(down) : c.lerp(WHITE, up); }, WHITE = new THREE.Color('#fff'), LL = {}, Q = { u: 0, v: 0 };

export class Stitches {
  constructor() {
    const T = HAND.tail, tv = T.n * T.rows * 3, ti = T.n * (T.rows - 1) * 18, nv = tv + STITCH.max * 6, ix = new Uint16Array(ti + STITCH.max * 12), g = this.geo = new THREE.BufferGeometry(); this.tv = tv; let o = 0;
    for (let k = 0; k < T.n; k++) for (let r = 0; r < T.rows - 1; r++) for (let j = 0; j < 3; j++) { const a = (k * T.rows + r) * 3 + j, b = (k * T.rows + r) * 3 + (j + 1) % 3; ix.set([a, a + 3, b, b, a + 3, b + 3], o); o += 6; }
    for (let i = 0; i < STITCH.max; i++) { const a = tv + i * 6; ix.set([a, a + 1, a + 3, a + 1, a + 4, a + 3, a + 1, a + 2, a + 4, a + 2, a + 5, a + 4], o); o += 12; }
    for (const [k, s] of [['position', 3], ['normal', 3], ['color', 3]]) { const a = new THREE.BufferAttribute(new Float32Array(nv * s), s); if (k !== 'color') a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); this[k] = a.array; }
    g.setIndex(new THREE.BufferAttribute(ix, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 9); this.A = new Int32Array(STITCH.max * 2); this.S = new Float32Array(STITCH.max * 2); this.T = new Float32Array(STITCH.max * 2); this.lines = []; this.n = 0; this.tails = []; this.shown = 0; this.q = new Float32Array(12);
    const m = this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55 })); m.name = 'garment:stitch'; m.frustumCulled = false; m.receiveShadow = true; m.visible = false; m.onBeforeRender = (r, s, cam) => g.setDrawRange(0, cam.isPerspectiveCamera && cam.name !== 'mirror' ? this.shown : 0);
  }
  begin() { this.n = 0; this.lines.length = 0; this.tails.length = 0; }
  /** Строчка длиной total метров; place(x, Q) пишет (u, v) поверхности в x метрах от начала. */
  run(surf, total, closed, place, color) {
    let n = Math.max(1, closed ? Math.round(total / STITCH.step) : Math.floor((total - STITCH.len) / STITCH.step) + 1); const from = this.n; n = Math.min(n, STITCH.max - from); if (n < 1 || total < STITCH.len * 2) return; const step = closed ? total / n : STITCH.step, long = STITCH.len * Math.max(1, step / STITCH.step), { A, S, T, color: C } = this;
    for (let i = 0; i < n; i++) for (let e = 0; e < 2; e++) { place(i * step + e * long, Q); surf.locate(Q.u, Q.v, LL); const k = (from + i) * 2 + e, o = this.tv * 3 + k * 9; A[k] = LL.r * surf.mu + LL.c; S[k] = LL.s; T[k] = LL.t; for (let j = 0; j < 9; j += 3) { C[o + j] = color.r; C[o + j + 1] = color.g; C[o + j + 2] = color.b; } }
    this.lines.push({ surf, from, to: from + n }); this.n += n;
  }
  /** Нитки у самых грубых мест края: hand — след реза, surf — поверхность с подолом. */
  fray(surf, hand, seed, color) {
    if (!hand) return; const T = HAND.tail, r = mulberry32(seed * 101 + 7), a = Array.from(hand.raw, (x, i) => [Math.abs(x), i]).sort((x, y) => y[0] - x[0] || x[1] - y[1]), n = a.length, got = [];
    for (const [x, i] of a) { if (x < T.from || got.length >= T.n) break; if (got.some((j) => { const d = Math.abs(i - j); return Math.min(d, n - d) < T.apart; })) continue; got.push(i); surf.locate((i + .5) / n, 1, LL); const k = this.tails.length; this.tails.push({ surf, at: (surf.mv - 1) * surf.mu + LL.c, len: lerp(T.len[0], T.len[1], r()), bend: (r() - .5) * 1.6, ph: r() * TAU, out: .25 + .35 * r() }); for (let j = 0; j < T.rows * 3; j++) { const o = (k * T.rows * 3 + j) * 3; this.color[o] = color.r; this.color[o + 1] = color.g; this.color[o + 2] = color.b; } }
  }
  ready() { this.geo.attributes.color.needsUpdate = true; this.geo.attributes.color.clearUpdateRanges(); this.geo.attributes.color.addUpdateRange(0, (this.tv + this.n * 6) * 3); }
  /** k — докуда добежала строчка, 0..1; tails — видны ли нитки реза. */
  step(on, k, tails = true) {
    const T = HAND.tail, nt = tails ? this.tails.length : 0, n = on ? Math.round(this.n * clamp(k)) : 0; this.mesh.visible = n > 0 || nt > 0; if (!this.mesh.visible) return; const { position: P, normal: N, A, S, T: W, tv, q } = this, hw = STITCH.wide / 2, lo = STITCH.lift, hi = STITCH.lift + STITCH.high;
    for (const L of this.lines) {
      const Sp = L.surf.position, Sn = L.surf.normal, mu3 = L.surf.mu * 3, to = Math.min(L.to, n);
      for (let i = L.from; i < to; i++) {
        for (let e = 0; e < 2; e++) { const k2 = i * 2 + e, a = A[k2] * 3, b = a + mu3, s = S[k2], t = W[k2], w0 = (1 - s) * (1 - t), w1 = s * (1 - t), w2 = (1 - s) * t, w3 = s * t, o = e * 6; for (let d = 0; d < 3; d++) { q[o + d] = Sp[a + d] * w0 + Sp[a + 3 + d] * w1 + Sp[b + d] * w2 + Sp[b + 3 + d] * w3; q[o + 3 + d] = Sn[a + d] * w0 + Sn[a + 3 + d] * w1 + Sn[b + d] * w2 + Sn[b + 3 + d] * w3; } }
        let x = q[6] - q[0], y = q[7] - q[1], z = q[8] - q[2]; const l = 1 / Math.sqrt(x * x + y * y + z * z + 1e-14); x *= l; y *= l; z *= l; let o = (tv + i * 6) * 3;
        for (let e = 0; e < 12; e += 6) { const px = q[e], py = q[e + 1], pz = q[e + 2], nx = q[e + 3], ny = q[e + 4], nz = q[e + 5], sx = y * nz - z * ny, sy = z * nx - x * nz, sz = x * ny - y * nx; for (let j = -1; j < 2; j++, o += 3) { const h = j ? lo : hi, w = j * hw; P[o] = px + nx * h + sx * w; P[o + 1] = py + ny * h + sy * w; P[o + 2] = pz + nz * h + sz * w; const m = j ? .55 : 1, c = j * .83; N[o] = nx * m + sx * c; N[o + 1] = ny * m + sy * c; N[o + 2] = nz * m + sz * c; } }
      }
    }
    for (let i = 0; i < T.n; i++) { const F = i < nt ? this.tails[i] : null; let o = i * T.rows * 9; if (!F) { P.fill(0, o, o + T.rows * 9); continue; }
      const Sp = F.surf.position, Sn = F.surf.normal, St = F.surf.tangent, a = F.at * 3, b = F.at * 4, tx = St[b], ty = St[b + 1], tz = St[b + 2], nx = Sn[a], ny = Sn[a + 1], nz = Sn[a + 2], ax = ty * nz - tz * ny, ay = tz * nx - tx * nz, az = tx * ny - ty * nx;
      for (let r = 0; r < T.rows; r++) { const f = r / (T.rows - 1), s = f * F.len, fall = .55 * f, c = F.len * (F.bend * f * f + .10 * Math.sin(f * 6 + F.ph) * f), h = F.len * F.out * f * (1 - f * .8) + .0008, x = Sp[a] + tx * s * (1 - fall) + ax * c + nx * h, y = Math.max(.002, Sp[a + 1] + ty * s * (1 - fall) - s * fall + ay * c + ny * h), z = Sp[a + 2] + tz * s * (1 - fall) + az * c + nz * h, w = T.r * (1 - .3 * f); for (let j = 0; j < 3; j++, o += 3) { const g = j * TAU / 3, cs = Math.cos(g), sn = Math.sin(g), dx = ax * cs + nx * sn, dy = ay * cs + ny * sn, dz = az * cs + nz * sn; P[o] = x + dx * w; P[o + 1] = y + dy * w; P[o + 2] = z + dz * w; N[o] = dx; N[o + 1] = dy; N[o + 2] = dz; } } }
    this.shown = T.n * (T.rows - 1) * 18 + n * 12; for (const key of ['position', 'normal']) { const at = this.geo.attributes[key]; at.clearUpdateRanges(); at.addUpdateRange(0, (tv + n * 6) * 3); at.needsUpdate = true; }
  }
  dispose() { this.geo.dispose(); this.mesh.material.dispose(); this.mesh.removeFromParent(); }
}
export { tone as threadTone };
