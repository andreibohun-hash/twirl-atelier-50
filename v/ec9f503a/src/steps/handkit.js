// steps/handkit.js — общее для раскроя и шва (тред «Руки»): сетки ткани с точным краем, протяжка сечений, мел, мягкие тени, ножницы, булавки.
// Ткань собирается с полным набором атрибутов из PLAN.md (position normal tangent uv uv1 aux) — её красит настоящий M.fabric.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clamp, lerp, smooth, damp, ease, log, mulberry32, TAU } from '../util.js';
import { renewed } from './turns.js';

/** Собрать целиком то, что умеет собираться по кускам (генератор); начатое — доделать. */
export const whole = (g) => { let r; do r = g.next(); while (!r.done); return r.value; };
/** Задел: пока режут, раскрой по кускам собирает и то, что понадобится под иглой. sew({ dress, order, tutorial }) → генератор; кладёт сюда сам шов. */
/** Сферы охвата — при сборке: иначе все разом их считает первый же рисунок. Подвижные формы не трогаем: их точки ещё не на месте. */
export function* gauge(root) { const all = []; let n = 0; root.traverse((o) => { const g = o.geometry; if (g && o.frustumCulled && !o.isInstancedMesh && !g.boundingSphere && g.attributes.position?.usage === THREE.StaticDrawUsage) all.push(g); }); for (const g of all) { g.computeBoundingSphere(); if ((n += g.attributes.position.count) > 5000) { n = 0; yield; } } }
/** Репетиция: пока смотрят на титул, шаг по кусочку за кадр собирает свои вещи, делает с ними несколько ходов и выбрасывает. Движок успевает перевести этот код в быстрый — и настоящий вход не спотыкается.
 *  Дела пошли подряд — игрок уже ждёт: бросаем, войти сразу быстрее. */
export function rehearsal(step, make, ms = 3) {
  let gen = null, was = -99; const turn = () => { const t = performance.now(); if (t - was < 6) { gen?.return(); return null; } gen ||= make(); let r; do r = gen.next(); while (!r.done && performance.now() - t < ms); was = performance.now(); return r.done ? null : [turn]; };
  turn.once = true; turn.step = step; return turn;
}
export const ahead = { sew: null };

// ───────────────────────────── треугольники ─────────────────────────────

/** Триангуляция Делоне: точки вставляются по одной, рёбра переворачиваются. X, Y — координаты, n — сколько. Возвращает тройки индексов (против часовой). На каждом yield можно отдать кадр. */
function* delaunay(xs, ys, n) {
  const X = new Float64Array(n + 3), Y = new Float64Array(n + 3); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < n; i++) { X[i] = xs[i]; Y[i] = ys[i]; x0 = Math.min(x0, xs[i]); x1 = Math.max(x1, xs[i]); y0 = Math.min(y0, ys[i]); y1 = Math.max(y1, ys[i]); }
  const S = 60 * Math.max(x1 - x0, y1 - y0) + 1, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; X[n] = cx - S; Y[n] = cy - S; X[n + 1] = cx + S; Y[n + 1] = cy - S; X[n + 2] = cx; Y[n + 2] = cy + S;
  const V = new Int32Array((2 * n + 1) * 3), N = new Int32Array((2 * n + 1) * 3).fill(-1); V[0] = n; V[1] = n + 1; V[2] = n + 2; let m = 1, last = 0; const st = [];
  const side = (a, b, p) => (X[b] - X[a]) * (Y[p] - Y[a]) - (Y[b] - Y[a]) * (X[p] - X[a]);
  const inside = (a, b, c, p) => { const ax = X[a] - X[p], ay = Y[a] - Y[p], bx = X[b] - X[p], by = Y[b] - Y[p], dx = X[c] - X[p], dy = Y[c] - Y[p], A = ax * ax + ay * ay, B = bx * bx + by * by, C = dx * dx + dy * dy; return ax * (by * C - B * dy) - ay * (bx * C - B * dx) + A * (bx * dy - by * dx) > 0; };
  const set = (t, a, b, c, na, nb, nc) => { t *= 3; V[t] = a; V[t + 1] = b; V[t + 2] = c; N[t] = na; N[t + 1] = nb; N[t + 2] = nc; };
  const link = (t, was, now) => { if (t < 0) return; t *= 3; if (N[t] === was) N[t] = now; else if (N[t + 1] === was) N[t + 1] = now; else if (N[t + 2] === was) N[t + 2] = now; };
  const insert = (p) => {
    let t = last;
    for (let guard = 0; guard < m + 8; guard++) { const a = V[t * 3], b = V[t * 3 + 1], c = V[t * 3 + 2]; if (N[t * 3] >= 0 && side(b, c, p) < 0) t = N[t * 3]; else if (N[t * 3 + 1] >= 0 && side(c, a, p) < 0) t = N[t * 3 + 1]; else if (N[t * 3 + 2] >= 0 && side(a, b, p) < 0) t = N[t * 3 + 2]; else break; }
    const a = V[t * 3], b = V[t * 3 + 1], c = V[t * 3 + 2], na = N[t * 3], nb = N[t * 3 + 1], nc = N[t * 3 + 2], u = m++, w = m++;
    set(t, a, b, p, u, w, nc); set(u, b, c, p, w, t, na); set(w, c, a, p, t, u, nb); link(na, t, u); link(nb, t, w); st.push(t, u, w);
    while (st.length) { // точка p всегда третья; ребро напротив неё проверяем на Делоне
      const q = st.pop(), r = N[q * 3 + 2]; if (r < 0) continue; if (!inside(V[r * 3], V[r * 3 + 1], V[r * 3 + 2], p)) continue;
      const e0 = V[q * 3], e1 = V[q * 3 + 1], k = N[r * 3] === q ? 0 : N[r * 3 + 1] === q ? 1 : 2, d = V[r * 3 + k], k0 = V[r * 3] === e0 ? 0 : V[r * 3 + 1] === e0 ? 1 : 2, k1 = 3 - k - k0;
      const qe1 = N[q * 3], qe0 = N[q * 3 + 1], re1 = N[r * 3 + k0], re0 = N[r * 3 + k1]; set(q, e0, d, p, r, qe0, re0); set(r, d, e1, p, qe1, q, re1); link(qe1, q, r); link(re0, r, q); st.push(q, r);
    }
    last = t;
  };
  for (let p = 0; p < n; p++) { insert(p); if (p % 240 === 239) yield; }
  const out = []; for (let t = 0; t < m; t++) { const a = V[t * 3], b = V[t * 3 + 1], c = V[t * 3 + 2]; if (a < n && b < n && c < n && side(a, b, c) > 1e-10) out.push(a, b, c); } return out;
}

/** Внутри ли точка многоугольника (правило чётности). P = { x, y, n }. */
export function inPoly(P, x, y) { let c = false; for (let i = 0, j = P.n - 1; i < P.n; j = i++) { const yi = P.y[i], yj = P.y[j]; if ((yi > y) !== (yj > y) && x < (P.x[j] - P.x[i]) * (y - yi) / (yj - yi) + P.x[i]) c = !c; } return c; }
/** То же для сотен точек: рёбра разложены по строкам высотой h, точка смотрит только в свою. Контуров может быть несколько: дыра — такой же контур. */
function within(loops, y0, y1, h) {
  const rows = Math.max(1, Math.ceil((y1 - y0) / h)), row = (y) => clamp(Math.floor((y - y0) / h), 0, rows - 1), at = new Int32Array(rows + 1), each = (f) => { for (const P of loops) for (let i = 0, j = P.n - 1; i < P.n; j = i++) { const a = P.y[i], b = P.y[j]; if (a !== b) for (let k = row(Math.min(a, b)), to = row(Math.max(a, b)); k <= to; k++) f(k, P, i, j); } };
  each((k) => { at[k + 1]++; }); for (let k = 0; k < rows; k++) at[k + 1] += at[k]; const E = new Float64Array(at[rows] * 4), fill = at.slice(); each((k, P, i, j) => { const q = fill[k]++ * 4; E[q] = P.x[i]; E[q + 1] = P.y[i]; E[q + 2] = P.x[j]; E[q + 3] = P.y[j]; });
  return (x, y) => { let c = false; const k = row(y); for (let q = at[k] * 4, end = at[k + 1] * 4; q < end; q += 4) { const yi = E[q + 1], yj = E[q + 3]; if ((yi > y) !== (yj > y) && x < (E[q + 2] - E[q]) * (y - yi) / (yj - yi) + E[q]) c = !c; } return c; };
}

/** Заполнить область треугольниками: loops — границы [{x, y, n}] (их точки входят как есть), step — шаг внутренних точек, area — что считать областью, если границы — ещё и линии внутри неё.
 *  Возвращает { x, y, n, idx }: первые точки — границы подряд, потом внутренние. На каждом yield можно отдать кадр. */
export function* region(loops, step, seed = 1, area = loops) {
  const x = [], y = [], rnd = mulberry32(seed); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const L of loops) for (let i = 0; i < L.n; i++) { x0 = Math.min(x0, L.x[i]); x1 = Math.max(x1, L.x[i]); y0 = Math.min(y0, L.y[i]); y1 = Math.max(y1, L.y[i]); }
  const h = step * .866, inside = within(area, y0, y1, h), W = Math.floor((x1 - x0) / step) + 4, head = new Int32Array(W * (Math.floor((y1 - y0) / step) + 4)).fill(-1), next = [], cell = (px, py) => (Math.floor((py - y0) / step) + 1) * W + Math.floor((px - x0) / step) + 1; // ячейки шага step: рядом — только в соседних
  const put = (px, py) => { const k = cell(px, py); next.push(head[k]); head[k] = x.length; x.push(px); y.push(py); }; for (const L of loops) for (let i = 0; i < L.n; i++) put(L.x[i], L.y[i]);
  const near = (px, py, r) => { const k = cell(px, py); for (let b = -W; b <= W; b += W) for (let a = -1; a <= 1; a++) for (let q = head[k + a + b]; q >= 0; q = next[q]) if ((x[q] - px) ** 2 + (y[q] - py) ** 2 < r * r) return true; return false; };
  let row = 0; for (let py = y0 + h / 2; py < y1; py += h, row++) { const a = []; for (let px = x0 + (row & 1 ? step / 2 : 0); px < x1; px += step) a.push(px + (rnd() - .5) * step * .08); if (row & 1) a.reverse(); for (const px of a) { const qy = py + (rnd() - .5) * step * .08; if (inside(px, qy) && !near(px, qy, step * .56)) put(px, qy); } }
  yield; const T = yield* delaunay(x, y, x.length), idx = []; for (let i = 0; i < T.length; i += 3) { const a = T[i], b = T[i + 1], c = T[i + 2]; if (inside((x[a] + x[b] + x[c]) / 3, (y[a] + y[b] + y[c]) / 3)) idx.push(a, b, c); }
  return { x, y, n: x.length, idx };
}

// ───────────────────────────── ткань ─────────────────────────────

/** Сетка ткани с атрибутами из стыка «Меш ткани → материал». Лежит на столе: x вправо, z к игроку, нормаль вверх, долевая — к игроку. */
export class ClothMesh {
  constructor(n, idx, mat) {
    const g = this.geo = new THREE.BufferGeometry(), f = (k, s) => { const a = new THREE.BufferAttribute(new Float32Array(n * s), s); g.setAttribute(k, a); return a; };
    this.n = n; this.P = f('position', 3).setUsage(THREE.DynamicDrawUsage); this.N = f('normal', 3).setUsage(THREE.DynamicDrawUsage); this.T = f('tangent', 4); this.U = f('uv', 2); this.V = f('uv1', 2); this.A = f('aux', 4);
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1)); this.idx = g.index.array; const t = this.T.array, m = this.N.array, a = this.A.array;
    for (let i = 0; i < n; i++) { t[i * 4 + 2] = 1; t[i * 4 + 3] = 1; m[i * 3 + 1] = 1; a[i * 4 + 1] = 1; a[i * 4 + 2] = 1; }
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; if (mat.userData.depth) this.mesh.customDepthMaterial = mat.userData.depth;
  }
  /** Нормали по треугольникам (для сильных деформаций). Добавка add(i) не нужна: край и так гладкий. */
  normals() { const p = this.P.array, m = this.N.array, ix = this.idx; m.fill(0); for (let i = 0; i < ix.length; i += 3) { const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; m[a] += nx; m[a + 1] += ny; m[a + 2] += nz; m[b] += nx; m[b + 1] += ny; m[b + 2] += nz; m[c] += nx; m[c + 1] += ny; m[c + 2] += nz; } for (let i = 0; i < m.length; i += 3) { const l = 1 / (Math.hypot(m[i], m[i + 1], m[i + 2]) || 1); m[i] *= l; m[i + 1] *= l; m[i + 2] *= l; } this.N.needsUpdate = true; }
  touch() { this.P.needsUpdate = true; this.N.needsUpdate = true; }
  dispose() { this.geo.dispose(); }
}

/** Лёгкие волны лежащей ткани: сумма пологих складок. amp — м. Возвращает функцию (x, y) → высота. */
export function relief(seed, amp) {
  const r = mulberry32(seed * 131 + 7), W = Array.from({ length: 6 }, (_, i) => { const a = lerp(-.9, .9, r()) + (i & 1 ? 1.9 : .2), k = TAU / lerp(.13, .34, r()); return { x: Math.cos(a) * k, y: Math.sin(a) * k, p: r() * TAU, a: amp * lerp(.35, 1, r()) * (i < 3 ? 1 : .5) }; });
  return (x, y) => { let h = 0; for (const w of W) { const s = Math.sin(x * w.x + y * w.y + w.p); h += w.a * (s > 0 ? s * s * 1.3 : s * .25); } return h * .42; };
}

// ───────────────────────────── протяжка сечений ─────────────────────────────

/** Тело вдоль пути. path — [[x, y, z]…]; sec(t) → [полуширина по нормали, полуширина по бинормали, угловатость 1..0.25]; up — «верх» сечения. closed — замкнуть кольцом. */
export function loft(path, sec, { seg = 64, ring = 20, up = [0, 1, 0], closed = false, caps = true, smoothPath = true } = {}) {
  const curve = smoothPath ? new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p)), closed, 'centripetal') : new THREE.CurvePath(); if (!smoothPath) for (let i = 1; i < path.length; i++) curve.add(new THREE.LineCurve3(new THREE.Vector3(...path[i - 1]), new THREE.Vector3(...path[i])));
  const U = new THREE.Vector3(...up), p = new THREE.Vector3(), t = new THREE.Vector3(), n = new THREE.Vector3(), b = new THREE.Vector3(), pos = [], uv = [], idx = [], rows = closed ? seg : seg + 1, sp = (c, e) => Math.sign(c) * Math.abs(c) ** e;
  for (let i = 0; i < rows; i++) { const u = i / seg; curve.getPointAt(u, p); curve.getTangentAt(u, t); b.crossVectors(t, U).normalize(); n.crossVectors(b, t).normalize(); const [hw, hd, e = 1] = sec(u); for (let j = 0; j <= ring; j++) { const a = j / ring * TAU, c = sp(Math.cos(a), e) * hw, s = sp(Math.sin(a), e) * hd; pos.push(p.x + n.x * c + b.x * s, p.y + n.y * c + b.y * s, p.z + n.z * c + b.z * s); uv.push(j / ring, u); } }
  const w = ring + 1; for (let i = 0; i < seg; i++) for (let j = 0; j < ring; j++) { const a = i * w + j, c = ((i + 1) % rows) * w + j; idx.push(a, a + 1, c, a + 1, c + 1, c); }
  if (caps && !closed) for (const [i, f] of [[0, 1], [seg, -1]]) { const base = i * w, c = pos.length / 3; curve.getPointAt(i / seg, p); const off = pos.length / 3; for (let j = 0; j <= ring; j++) { pos.push(pos[(base + j) * 3], pos[(base + j) * 3 + 1], pos[(base + j) * 3 + 2]); uv.push(0, 0); } pos.push(p.x, p.y, p.z); uv.push(0, 0); const m = pos.length / 3 - 1; for (let j = 0; j < ring; j++) f > 0 ? idx.push(off + j + 1, off + j, m) : idx.push(off + j, off + j + 1, m); void c; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const m = g.attributes.normal; for (let i = 0; i < rows; i++) { const a = i * w, c = a + ring, x = m.getX(a) + m.getX(c), y = m.getY(a) + m.getY(c), z = m.getZ(a) + m.getZ(c), l = Math.hypot(x, y, z) || 1; m.setXYZ(a, x / l, y / l, z / l); m.setXYZ(c, x / l, y / l, z / l); } // шов кольца — без ребра
  return g;
}
/** Плоская фигура толщиной h со скруглёнными рёбрами, лежит в плоскости XZ (вторая координата фигуры — от игрока). */
export function plate(shape, h, bevel = h * .4, seg = 2, curve = 24) { const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(1e-5, h - bevel * 2), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: seg, curveSegments: curve }); g.translate(0, 0, bevel); g.rotateX(-Math.PI / 2); return g; }
/** Скруглённый прямоугольник для plate(). */
export function roundRect(w, h, r) { const s = new THREE.Shape(), x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0); s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2); s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5); return s; }
/** Склеить геометрии одного материала в одну (меньше вызовов отрисовки). */
export function merge(list) { let v = 0, k = 0; const L = list.map((g) => (g.index ? g : (() => { const c = g.clone(); c.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i)); return c; })())); for (const g of L) { v += g.attributes.position.count; k += g.index.count; } const P = new Float32Array(v * 3), N = new Float32Array(v * 3), U = new Float32Array(v * 2), I = new Uint32Array(k); let a = 0, b = 0; for (const g of L) { P.set(g.attributes.position.array, a * 3); N.set(g.attributes.normal.array, a * 3); if (g.attributes.uv) U.set(g.attributes.uv.array.subarray(0, g.attributes.position.count * 2), a * 2); for (let i = 0; i < g.index.count; i++) I[b + i] = g.index.array[i] + a; a += g.attributes.position.count; b += g.index.count; g.dispose(); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setIndex(new THREE.BufferAttribute(I, 1)); return g; }

// ───────────────────────────── краски и тени ─────────────────────────────

const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t; };
/** Картинка из холста: rgb = true — цвет с прозрачностью, иначе данные (альфа, маска). */
export function picture(w, h, draw, rgb = false) { const t = canvas(w, h, draw); if (rgb) t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; return t; }
/** Роспись завитками (белое на чёрном, для alphaMap): стебель с тремя усиками, листьями и розеткой; правая половина. */
export function scrollTexture() {
  return picture(512, 256, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.strokeStyle = g.fillStyle = '#fff'; g.lineCap = 'round';
    const curl = (x, y, a, r, k, turns = 1.25, w0 = 7) => { let px = x, py = y, dir = a; const n = 46; for (let i = 0; i < n; i++) { const t = i / n, st = r * turns * TAU / n * (1 - t * .86); g.lineWidth = w0 * (1 - t * .72); dir += k * turns * TAU / n * (.55 + t * 1.1); const qx = px + Math.cos(dir) * st, qy = py + Math.sin(dir) * st; g.beginPath(); g.moveTo(px, py); g.lineTo(qx, qy); g.stroke(); px = qx; py = qy; } g.beginPath(); g.arc(px, py, w0 * .74, 0, TAU); g.fill(); };
    const leaf = (x, y, a, l) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(l * .3, -l * .34, l * .75, -l * .24, l, 0); g.bezierCurveTo(l * .7, l * .16, l * .3, l * .16, 0, 0); g.fill(); g.restore(); };
    g.lineWidth = 7; g.beginPath(); g.moveTo(26, 128); g.bezierCurveTo(130, 60, 190, 206, 300, 134); g.bezierCurveTo(350, 102, 392, 96, 432, 122); g.stroke();
    curl(120, 104, -.5, 34, -1, 1.15); curl(214, 156, .55, 38, 1, 1.2); curl(304, 132, -.75, 34, -1, 1.15); curl(430, 121, .5, 30, 1, 1.2, 6);
    leaf(70, 104, -1.15, 44); leaf(96, 116, .75, 40); leaf(180, 150, -.9, 42); leaf(252, 158, .9, 40); leaf(276, 146, -1.2, 40); leaf(372, 108, .95, 38); leaf(398, 106, -1.0, 34);
    for (let i = 0; i < 6; i++) leaf(26, 128, i / 6 * TAU, 25); g.fillStyle = '#000'; g.beginPath(); g.arc(26, 128, 6, 0, TAU); g.fill();
  });
}
/** Мягкое круглое пятно: тень под предметом, свет под пальцем. kind: 'soft' | 'ring'. */
export function spotTexture(kind = 'soft') { return canvas(128, 128, (g) => { if (kind === 'star') { g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128); g.globalCompositeOperation = 'lighter'; for (const [a, l, w, k] of [[0, 62, .055, 1], [Math.PI / 2, 62, .055, 1], [Math.PI / 4, 34, .07, .6], [-Math.PI / 4, 34, .07, .6], [0, 22, 1, .75]]) { g.save(); g.translate(64, 64); g.rotate(a); g.scale(1, w); const q = g.createRadialGradient(0, 0, 0, 0, 0, l), v = (x) => `rgb(${Math.round(255 * k * x)},${Math.round(255 * k * x)},${Math.round(255 * k * x)})`; q.addColorStop(0, v(1)); q.addColorStop(.3, v(.52)); q.addColorStop(1, v(0)); g.fillStyle = q; g.beginPath(); g.arc(0, 0, l, 0, TAU); g.fill(); g.restore(); } return; } /* звёздочка: блик */ const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); if (kind === 'ring') { r.addColorStop(0, '#1b1b1b'); r.addColorStop(.50, '#3c3c3c'); r.addColorStop(.66, '#7d7d7d'); r.addColorStop(.74, '#ffffff'); r.addColorStop(.80, '#8d8d8d'); r.addColorStop(.92, '#141414'); r.addColorStop(1, '#000000'); } else for (let i = 0; i <= 8; i++) { const v = Math.round(255 * (1 - smooth(0, 1, i / 8))); r.addColorStop(i / 8, `rgb(${v},${v},${v})`); } g.fillStyle = r; g.fillRect(0, 0, 128, 128); }); }
/** Зерно мела: плитка шума, края черты считает шейдер по расстоянию от линии. */
export function chalkTexture() { const r = mulberry32(77), t = canvas(128, 128, (g, w, h) => { const d = g.createImageData(w, h), a = Float32Array.from({ length: w * h }, () => r()); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) v += a[((y + j + h) % h) * w + (x + i + w) % w]; v = clamp((v / 9 - .5) * 2.6 + .5 + (a[y * w + x] - .5) * .5) * 255; d.data.set([v, v, v, 255], (y * w + x) * 4); } g.putImageData(d, 0, 0); }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; }
/** Яркость цвета 0..1 (для выбора мела и нитки: светлая ткань — тёмный мел). */
export function lum(hex) { const c = new THREE.Color(hex); return .2126 * c.r + .7152 * c.g + .0722 * c.b; }

/** Цвет мела под ткань: на светлой — портновский синий, на тёмной и яркой — белый. */
export const haloFor = (f) => (f.family === 'sequin' ? .78 : f.family === 'brocade' ? .5 : .26);
export function inkFor(f) { const l = lum(f.color); return l > .42 ? '#3558a6' : '#fffaf0'; }
/** Как ткань отзывается под инструментом: вид, звук, вибрация. Куда и насколько она уводит — FEEL.hand в craft.js.
 *  Ножницы: rate, gain — щелчок ниже-выше, тише-громче; buzz — вибрация; kick — вздрагивает край; ridge — высота гребня над лезвием; silk — шелест по ходу; dust — ниточек на щелчок; spray — блёсток из-под лезвий;
 *  flutter — рябь у лезвий: радиус, высота, частота по длине и по времени, ход линии вбок впереди, крутизна для света, тень в ложбинах; glide — полотно едет по столу вслед за лезвиями: сколько секунд хода, жёсткость и затухание (мало — проскальзывает и качается); haul — тянется к убежавшему пальцу: доля, предел, м.
 *  Игла: rate, gain, buzz — стежок; hum — тон мотора; silk — шелест на повороте; stiff — заломы от руля, пока ткань не послушалась; billow — ткань дышит, м. */
export const TOUCH = {
  cotton:  { cut: { rate: 1, gain: 1, buzz: 'snip', kick: 1, ridge: 1, dust: 2 }, sew: { rate: 1, gain: 1, buzz: 'stitch', hum: 1 } },
  satin:   { cut: { rate: 1.10, gain: .74, buzz: 'tick', kick: 1.3, ridge: .82, dust: 1, silk: .9, glide: { s: .036, out: 1.0, k: 62, c: 6.4 } }, sew: { rate: 1.06, gain: .85, buzz: 'stitch', hum: 1.04, silk: .8 } },
  chiffon: { cut: { rate: 1.26, gain: .62, buzz: 'tick', kick: 1.6, ridge: .75, dust: 1, silk: .75, flutter: { r: .128, h: .0095, k: 84, w: 11, a: .0095, lit: 1.0, shade: .62 } }, sew: { rate: 1.18, gain: .72, buzz: 'stitch', hum: 1.08, silk: .5, billow: .0052 } },
  velvet:  { cut: { rate: .74, gain: 1.15, buzz: 'pop', kick: .55, ridge: 1.65, dust: 4, haul: { k: .30, max: .015, s: 70, c: 17 } }, sew: { rate: .82, gain: 1.05, buzz: 'snip', hum: .88 } },
  brocade: { cut: { rate: .84, gain: 1.2, buzz: 'pop', kick: 1.7, ridge: 1.40, dust: 4, crack: 1 }, sew: { rate: .84, gain: 1.15, buzz: 'snip', hum: .92, stiff: 1 } },
  sequin:  { cut: { rate: .96, gain: 1, buzz: 'snip', kick: 1, ridge: 1.15, dust: 0, spray: 2 }, sew: { rate: .94, gain: 1, buzz: 'stitch', hum: 1 } },
};
/** Золото ровной работы: стежки, край детали. */
export const FINE = new THREE.Color('#ffc53d');
let _chalkTex = null, _soft = null, _ring = null, _star = null;
export const tex = { get chalk() { return _chalkTex || (_chalkTex = (() => { return chalkTexture(); })()); }, get soft() { return _soft || (_soft = spotTexture('soft')); }, get ring() { return _ring || (_ring = spotTexture('ring')); }, get star() { return _star || (_star = spotTexture('star')); } };
/** Крупная пайетка у линии — одна и та же на столе и под иглой. Цвет — против ткани: на светлых пайетках малиновая, на тёмных — светлое золото. */
export const bead = (r) => turned([[r * .20, r * .087], [r * .62, r * .043], [r, r * .196], [r * .97, r * .304], [r * .62, r * .174], [r * .20, r * .217]], 18);
export const beadMaterial = () => new THREE.MeshStandardMaterial({ roughness: .16, metalness: .55, emissiveIntensity: .30, emissive: '#ffffff', side: THREE.DoubleSide });
/** Блик-предупреждение: звезда и под ней ореол цвета пайетки (на светлой ткани белый блик не виден). size, halo — от и до, м. pose(x, y, z, k, t) — k от 0 до 1. */
export function makeGlint({ size, halo }) {
  const star = spot(tex.star, { color: '#fff3d4', opacity: 0, size: [1, 1] }), glow = spot(tex.soft, { opacity: 0, size: [1, 1] }), group = new THREE.Group(); let pale = false; star.material.blending = THREE.AdditiveBlending; star.material.depthTest = glow.material.depthTest = false; star.renderOrder = 6; glow.renderOrder = 5; group.add(glow, star); group.visible = false;
  return {
    group, get pale() { return pale; }, dye(f) { pale = !!f && lum(f.color) > .42; glow.material.color.set(beadTint(f)); },
    pose(x, y, z, k, t) { group.visible = k > .02; if (!group.visible) return; group.position.set(x, y, z); star.material.opacity = k; glow.material.opacity = (pale ? .85 : .45) * k; star.scale.setScalar(lerp(size[0], size[1], k)); glow.scale.setScalar(lerp(halo[0], halo[1], k)); star.rotation.y = .5 * Math.sin(t * 2.3); },
    dispose() { for (const m of [star, glow]) { m.geometry.dispose(); m.material.dispose(); } },
  };
}
export const beadTint = (f) => (f && lum(f.color) > .42 ? '#e2386b' : '#ffe9b8');
/** Меловая черта: рисуется от начала; впереди лезвий, пока ждём палец, по ней бегут бусины — куда вести. flow = 0: без бусин; dash — шаг пунктира, м; back — сколько мела остаётся позади лезвия или иглы; halo — ореол. Атрибут aK −1..1 (может не быть): больше нуля — здесь промахнулись, черта остаётся яркой, видно, куда надо было; меньше — прошли ровно, позади мел становится золотом. Атрибут aH 0..1 (может не быть) — место, которое переделываем: мел обводит его петлёй полуширины glow или, если задан tick, штрихует поперёк с этим шагом, м: uHot > 0 — всё, uHot < 0 — только то, что ещё впереди. uTo — докуда черта ещё впереди. uLead — [докуда, сила]: рука-подсказка ведёт по черте, и та золотится следом за ней. */
export const chalkMaterial = (ink, w, flow = 1, dash = 0, back = .5, halo = .26, fade = 0, glow = .0070, tick = 0) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide,
  uniforms: { tC: { value: tex.chalk }, uCol: { value: new THREE.Color(ink) }, uDraw: { value: 1 }, uHead: { value: 0 }, uTime: { value: 0 }, uIdle: { value: 1 }, uW: { value: w }, uFlow: { value: flow }, uDash: { value: dash }, uBack: { value: back }, uFade: { value: fade }, uHalo: { value: new THREE.Color(lum(ink) > .35 ? '#2c0f1e' : '#fff6e8') }, uHaloA: { value: halo }, uGold: { value: FINE }, uBad: { value: new THREE.Color(lum(ink) > .35 ? '#ff7763' : '#cf1737') }, uTo: { value: 1e9 }, uHot: { value: 0 }, uGlow: { value: glow }, uTick: { value: tick }, uLead: { value: new THREE.Vector2(0, 0) } },
  vertexShader: 'attribute float aS, aV, aK, aH, aE; varying vec3 vQ; varying float vH, vE; void main() { vQ = vec3( aS, aV, aK ); vH = aH; vE = aE; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }',
  fragmentShader: `uniform sampler2D tC; uniform vec3 uCol; uniform float uDraw, uHead, uTime, uIdle, uW, uFlow, uDash, uBack, uFade, uHaloA, uTo, uHot, uGlow, uTick; uniform vec2 uLead; uniform vec3 uHalo, uGold, uBad; varying vec3 vQ; varying float vH, vE;
void main() {
  if ( vQ.x > uDraw || vQ.x < -.0004 ) discard; float g = texture2D( tC, vec2( vQ.x * 16., vQ.y * 90. ) ).r, d = vQ.x - uHead, ahead = smoothstep( -.003, .004, d ) * step( vQ.x, uTo );
  float q = ( d - .012 ) / .060 - uTime * 1.5 * uFlow, cell = abs( fract( q ) - .5 ) * .060, bead = smoothstep( .0100, .0035, cell ) * smoothstep( .012, .030, d ) * smoothstep( .34, .16, d ) * uIdle * abs( uFlow );  // бусины бегут вперёд от лезвий и тают
  float fine = max( - vQ.z, 0. ) * ( 1. - ahead ), hot = fine * exp( min( d, 0. ) / .045 ); // золото: у самых лезвий горит
  float ld = uLead.y * ahead * ( 1. - smoothstep( uLead.x - .005, uLead.x + .002, vQ.x ) ), lh = ld * exp( min( vQ.x - uLead.x, 0. ) / .055 ); fine = max( fine, ld ); hot = max( hot, lh );   // рука ведёт по мелу: он загорается следом за ней
  float sour = smoothstep( .12, .45, vQ.z ); vec3 ink = mix( uCol, uBad, sour );   // промах: мел краснеет сразу за лезвиями и за иглой
  float hw = uW * ( 1. + 1.05 * bead + .30 * fine + .55 * hot + .35 * sour ), r = abs( vQ.y ) + ( g - .5 ) * .0017, aa = fwidth( vQ.y ) * .8, line = 1. - smoothstep( hw - aa, hw + aa * .5, r ), dash = 1.; if ( uDash > 0. ) { float k = abs( fract( vQ.x / uDash ) - .5 ) * uDash; dash = 1. - smoothstep( uDash * .30 - fwidth( vQ.x ), uDash * .30 + fwidth( vQ.x ), k + ( g - .5 ) * .0010 ); line *= dash; }
  float k = line * ( .58 + .42 * smoothstep( .16, .55, g ) ), h = uHaloA * ( 1. - smoothstep( hw, hw + .0022, r ) ) * dash, a = k + h * ( 1. - k );  // ореол другого тона: черта видна и на пайетках, и на парче
  vec4 c = vec4( mix( uHalo, mix( ink, uGold * ( .74 + .40 * g + .45 * hot ) * mix( vec3( 1. ), vec3( .80, .46, .10 ), ld * step( .5, uHalo.r ) ), fine ), k / max( a, 1e-3 ) ), a * mix( mix( uBack, 1., vQ.z > 0. ? smoothstep( 0., .45, vQ.z ) : - vQ.z ), 1., uFade > 0. ? max( ahead, exp( min( d, 0. ) / uFade ) ) : ahead ) );
  float hk = min( vH, 1. ), R = uGlow * .88 * sqrt( max( hk * ( 2. - hk ), 0. ) ), s = abs( vQ.y ) - R + ( g - .5 ) * .0009, px = max( fwidth( s ), 1e-6 ), loop = 1. - smoothstep( 1.3, 2.7, abs( s ) / px ), fill = .10 * smoothstep( 0., - .0010, s );      // петля мелом вокруг места, которое переделываем: к концам смыкается
  if ( uTick > 0. ) { float lo = vE < -.0005 ? vE - .0085 : vE > .0005 ? -.0012 : - R * 1.9, hi = abs( vE ) > .0005 ? vE : R * 1.9, t = ( vQ.x + vQ.y * .5 ) / uTick, e = abs( fract( t ) - .5 ) * uTick + ( g - .5 ) * .0010, w = fwidth( vQ.x + vQ.y * .5 ); loop = ( 1. - smoothstep( .0011, .0011 + w * 1.6, e ) ) * ( 1. - smoothstep( - .0012, .0004, max( lo - vQ.y, vQ.y - hi ) ) ) * smoothstep( .30, .55, hk ); fill = 0.; }      // или косые штрихи — у кроя: лишнее между мелом и краем, а где срезали внутрь — полоска вдоль края (vE — где прошёл край)
  float gw = step( .012, hk ) * min( abs( uHot ), 1. ) * ( uHot < 0. ? ahead : 1. ) * max( loop * ( .70 + .30 * smoothstep( .15, .5, g ) ) * ( .90 + .10 * sin( uTime * 5.2 ) ), fill ), gl = ( .46 * ld + .44 * lh ) * ( 1. - smoothstep( uGlow * .18, uGlow, abs( vQ.y ) ) ) * ( .8 + .4 * g ); gw = max( gw, gl );
  gl_FragColor = vec4( mix( mix( uBad, uGold * mix( vec3( 1.12 ), vec3( 1.08, .74, .34 ), step( .5, uHalo.r ) ), ld ), c.rgb, c.a / max( c.a + gw * ( 1. - c.a ), 1e-3 ) ), c.a + gw * ( 1. - c.a ) ); }` });
/** Дорожка под палец: полоска вдоль мела впереди лезвий, шириной ровно в допуск (w, м): палец на ней — рез ровный. Светлая, как калька: рисунок ткани под ней бледнеет; по краям намётка и мягкая тень, посередине бегут стрелки: куда вести. u — метров в одном px.
 *  uHead — где лезвия; uFar — сколько дорожки видно впереди, м; uFrom — откуда бегут стрелки, м от лезвий; uAt — где палец (путь); uOut — [сторона, сила]: палец за краем, эта сторона краснеет; uShow — видимость; uBlade, uRidge — нижнее лезвие и подъём ткани над ним: дорожка поднимается вместе с тканью. */
export const LANE_WIDE = 1.42; // сетка шире самой дорожки: на краю лежит тень
export const laneMaterial = (ink, w, ridge, u = w / 24) => { const dark = lum(ink) > .35; return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -1.5, side: THREE.DoubleSide,
  uniforms: { uCol: { value: new THREE.Color(dark ? '#fff0d0' : '#fffdf6') }, uHem: { value: new THREE.Color(dark ? '#fff6e0' : '#2f55b0') }, uArrow: { value: new THREE.Color(dark ? '#ffcf4a' : '#f08a00') }, uBad: { value: new THREE.Color(dark ? '#ff4538' : '#e3142f') }, uFill: { value: dark ? .30 : .68 }, uShade: { value: dark ? .32 : .34 }, uW: { value: w }, uU: { value: u }, uHead: { value: 0 }, uFar: { value: .27 }, uFrom: { value: .05 }, uAt: { value: 0 }, uTime: { value: 0 }, uShow: { value: 0 }, uOut: { value: new THREE.Vector2(0, 0) }, uBlade: { value: new THREE.Vector4(9, 9, 9, 9.1) }, uRidge: { value: new THREE.Vector4(0, 0, ridge.flat, 1 / (2 * ridge.soft * ridge.soft)) } },
  vertexShader: `attribute float aS, aV; uniform vec4 uBlade, uRidge; varying vec2 vQ; void main() { vec3 p = position; vec2 q = vec2( p.x, - p.z ) - uBlade.xy, e = uBlade.zw - uBlade.xy; float t = clamp( dot( q, e ) / dot( e, e ), 0., 1. ), d = max( length( q - e * t ) - uRidge.z, 0. ); p.y += mix( uRidge.x, uRidge.y, t ) * exp( - d * d * uRidge.w ); vQ = vec2( aS, aV ); gl_Position = projectionMatrix * modelViewMatrix * vec4( p, 1. ); }`,
  fragmentShader: `uniform vec3 uCol, uHem, uArrow, uBad; uniform vec2 uOut; uniform float uFill, uShade, uW, uU, uHead, uFar, uFrom, uAt, uTime, uShow; varying vec2 vQ;
void main() {
  float d = vQ.x - uHead, v = abs( vQ.y ), see = uShow * smoothstep( -.036, .010, d ) * ( 1. - smoothstep( uFar * .52, uFar, d ) ); if ( see < .004 ) discard;
  float aa = max( fwidth( vQ.y ), 1e-6 ), side = step( 0., vQ.y * uOut.x ), red = uOut.y * side * mix( .55, 1., exp( - pow( ( vQ.x - uAt ) / .080, 2. ) ) );
  float body = 1. - smoothstep( uW - aa * .5, uW + aa * .5, v ), out1 = 1. - body, shade = uShade * out1 * pow( 1. - clamp( ( v - uW ) / ( uW * ${(LANE_WIDE - 1).toFixed(3)} ), 0., 1. ), 2. );
  float hw = mix( 1.05, 1.8, red ) * uU, hem = 1. - smoothstep( hw - aa * .5, hw + aa * .5, abs( v - uW + 1.4 * uU ) ), st = abs( fract( vQ.x / ( 12. * uU ) ) - .5 ), fs = fwidth( vQ.x / ( 12. * uU ) ); hem *= mix( 1. - smoothstep( .30 - fs * .5, .30 + fs * .5, st ), 1., step( .3, red ) ); // намётка; за краем — сплошная черта
  float p = d + v * .78, cell = abs( fract( p / ( 21. * uU ) - uTime * 1.7 ) - .5 ), fp = fwidth( p / ( 21. * uU ) ), arrow = ( 1. - smoothstep( .125 - fp * .5, .125 + fp * .5, cell ) ) * ( 1. - smoothstep( 11. * uU, 12. * uU, v ) ) * smoothstep( uFrom, uFrom + 10. * uU, d ) * ( 1. - smoothstep( uFrom + 42. * uU, uFrom + 66. * uU, d ) ) * ( 1. - uOut.y * .85 );
  float a = uFill * body; vec3 c = mix( vec3( .16, .05, .09 ), uCol, body ); a = max( a, shade ); c = mix( c, uArrow, arrow ); a = max( a, arrow ); c = mix( c, uHem, hem ); a = max( a, hem * .92 );
  float rk = red * mix( .25, 1., smoothstep( uW * .10, uW, v ) ) * body; c = mix( c, uBad, max( rk * .85, red * hem ) ); a = max( a, max( rk * .72, red * hem ) );
  gl_FragColor = vec4( c, a * see );
}` }); };
/** Лента из w рядов вдоль контура: aS — путь, aV — поперёк. */
export function ribbon(n, w, a, mat) {
  const g = new THREE.BufferGeometry(), S = new Float32Array(n * w), ix = []; for (let i = 0; i < n; i++) for (let j = 0; j < w; j++) { const q = i * w + j; S[q] = a[i]; if (i && j) ix.push(q - w - 1, q - w, q - 1, q - 1, q - w, q); }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * w * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aS', new THREE.BufferAttribute(S, 1)); g.setAttribute('aV', new THREE.BufferAttribute(new Float32Array(n * w), 1).setUsage(THREE.DynamicDrawUsage)); g.setIndex(ix); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 3; return m;
}
/** Плоская метка: пятно тени или света. */
export function spot(tex, { color = '#000000', opacity = .4, size = [.1, .1], add = false } = {}) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, alphaMap: tex, transparent: true, opacity, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, toneMapped: true })); m.scale.set(size[0], 1, size[1]); m.renderOrder = 1; return m; }

/** Нить: трубка по точкам, перестраивается каждый кадр. begin() → line(…) несколько раз → end(). n — предел точек. */
export class Thread {
  constructor(n, r, mat, ring = 5) {
    this.n = n; this.r = r; this.ring = ring; this.pts = new Float32Array(n * 3); this.k = 0; const g = new THREE.BufferGeometry(), P = this.P = new THREE.BufferAttribute(new Float32Array(n * ring * 3), 3).setUsage(THREE.DynamicDrawUsage), N = this.N = new THREE.BufferAttribute(new Float32Array(n * ring * 3), 3).setUsage(THREE.DynamicDrawUsage), I = []; g.setAttribute('position', P); g.setAttribute('normal', N);
    for (let i = 1; i < n; i++) for (let j = 0; j < ring; j++) { const a = (i - 1) * ring + j, b = (i - 1) * ring + (j + 1) % ring; I.push(a, b, a + ring, b, b + ring, a + ring); } g.setIndex(I); this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.castShadow = true;
  }
  begin() { this.k = 0; }
  /** Отрезок с провисом sag; первая точка совпадает с концом предыдущего и не повторяется. */
  line(x0, y0, z0, x1, y1, z1, m, sag = 0) { for (let i = this.k ? 1 : 0; i <= m && this.k < this.n; i++) { const t = i / m, q = this.k++ * 3; this.pts[q] = x0 + (x1 - x0) * t; this.pts[q + 1] = y0 + (y1 - y0) * t - sag * 4 * t * (1 - t); this.pts[q + 2] = z0 + (z1 - z0) * t; } }
  end() {
    const p = this.pts, P = this.P.array, N = this.N.array, R = this.ring, k = this.k; let ax = 1, ay = 0, az = 0; // рамка переносится вдоль нити, поэтому трубка не перекручивается
    for (let i = 0; i < k; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(k - 1, i + 1) * 3; let tx = p[b] - p[a], ty = p[b + 1] - p[a + 1], tz = p[b + 2] - p[a + 2], l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l; let d = ax * tx + ay * ty + az * tz; ax -= tx * d; ay -= ty * d; az -= tz * d; l = Math.hypot(ax, ay, az); if (l < 1e-4) { ax = tz; ay = 0; az = -tx; l = Math.hypot(ax, az) || 1; } ax /= l; ay /= l; az /= l; const bx = ty * az - tz * ay, by = tz * ax - tx * az, bz = tx * ay - ty * ax;
      for (let j = 0; j < R; j++) { const u = j / R * TAU, c = Math.cos(u), s = Math.sin(u), q = (i * R + j) * 3, nx = ax * c + bx * s, ny = ay * c + by * s, nz = az * c + bz * s; N[q] = nx; N[q + 1] = ny; N[q + 2] = nz; P[q] = p[i * 3] + nx * this.r; P[q + 1] = p[i * 3 + 1] + ny * this.r; P[q + 2] = p[i * 3 + 2] + nz * this.r; }
    }
    this.mesh.geometry.setDrawRange(0, Math.max(0, k - 1) * R * 6); this.P.needsUpdate = this.N.needsUpdate = true;
  }
}

// ───────────────────────────── ножницы ─────────────────────────────

/** Портновские ножницы: сталь и латунь. Ось — винт в начале координат, лезвия смотрят на −Z, лежат в плоскости XZ. open(рад) — раствор: нижнее лезвие (левое) почти неподвижно, верхнее ходит. Собираются по кускам, см. whole(): разом это пять кадров слабого телефона. */
export function* makeScissors(M) {
  const G = new THREE.Group(), steel = M.prop('steel'), brass = M.prop('brass'); steel.color.set('#eef2f6'); steel.metalness = .80; steel.roughness = .27; const halves = [], S = SCISSORS, B = S.blade / S.scale; G.scale.setScalar(S.scale);
  const bl = new THREE.Shape(); { // лезвие: прямая режущая кромка по оси, выпуклая спинка
    bl.moveTo(0, -.010); bl.lineTo(-.0004, B * .5); bl.lineTo(.0004, B); bl.bezierCurveTo(.0046, B * .86, .0104, B * .5, .0112, B * .16); bl.bezierCurveTo(.0116, .004, .0108, -.006, .0074, -.013); bl.lineTo(0, -.010);
  } const blade = plate(bl, .0030, .0009, 2, 20); { const n = blade.attributes.normal, q = blade.attributes.position; for (let i = 0; i < n.count; i++) if (n.getY(i) > .95) { const x = lerp(-.62, .50, clamp(q.getX(i) / .0112)), l = Math.hypot(x, 1); n.setXYZ(i, x / l, 1 / l, 0); } } yield; // вогнутая заточка: свет течёт вдоль лезвия
  const hone = new THREE.Shape(); hone.moveTo(.0004, .012); hone.lineTo(.0003, B * .97); hone.bezierCurveTo(.0022, B * .8, .0036, B * .4, .0036, .012); const edge = plate(hone, .0004, 0, 1, 16); edge.translate(0, .0030, 0); const steelG = merge([blade, edge]); yield;
  // плечо и кольцо — одной протяжкой: от винта наружу, вокруг пальцев и обратно
  const arm = loft([[.004, .0016, .004], [.0005, .0022, .016], [-.0068, .0034, .031], [-.0108, .0042, .042]], (t) => [lerp(.0030, .0028, t), lerp(.0066, .0036, smooth(0, .8, t)), .8], { seg: 22, ring: 14 }); yield;
  const cx = -.0215, cz = .0630, rx = .0140, rz = .0212, tilt = .26, ringPts = Array.from({ length: 18 }, (_, i) => { const a = i / 18 * TAU, x = Math.cos(a) * rx * (1 + .10 * Math.sin(a)), z = Math.sin(a) * rz; return [cx + x * Math.cos(tilt) - z * Math.sin(tilt), .0044, cz + x * Math.sin(tilt) + z * Math.cos(tilt)]; });
  const ring = loft(ringPts, (t) => [.0030, .0036 + .0007 * Math.sin(t * TAU), .9], { seg: 56, ring: 12, closed: true }); yield;
  const rest = loft([[-.0100, .0042, .040], [-.0128, .0044, .046], [-.0165, .0044, .050]], () => [.0028, .0034, .85], { seg: 8, ring: 12 }), brassG = merge([arm, ring, rest]); yield;
  for (const k of [1, -1]) { const H = new THREE.Group(); for (const [g, m] of [[steelG, steel], [brassG, brass]]) { const o = new THREE.Mesh(k > 0 ? g : flip(g.clone()), m); o.castShadow = o.receiveShadow = true; H.add(o); } H.scale.x = k; H.position.y = k > 0 ? .0032 : 0; G.add(H); halves.push(H); } yield;
  const screw = new THREE.Mesh(merge([new THREE.CylinderGeometry(.0052, .0058, .0022, 28).translate(0, .0074, 0), new THREE.TorusGeometry(.0050, .0007, 8, 28).rotateX(Math.PI / 2).translate(0, .0084, 0)]), brass), slot = new THREE.Mesh(new THREE.BoxGeometry(.0078, .0004, .0011).translate(0, .0086, 0).rotateY(.7), new THREE.MeshStandardMaterial({ color: '#5a3d16', roughness: .8 })); screw.castShadow = true; G.add(screw, slot);
  loadProp('scissor_half').then((g) => { if (!g || G.userData.dead) return; const q = g.userData.mesh; halves.forEach((H, i) => { for (const c of [...H.children]) { H.remove(c); c.geometry.dispose(); } const m = new THREE.Mesh(q.geometry, q.material); m.castShadow = m.receiveShadow = true; m.userData.shared = true; H.add(m); if (!i) H.position.y = .0037; }); screw.visible = slot.visible = false; });
  return { group: G, halves, own: [slot.material], open(a) { halves[1].rotation.y = S.low; halves[0].rotation.y = S.low - a; }, dispose() { G.userData.dead = true; G.traverse((o) => { if (!o.userData.shared) o.geometry?.dispose(); }); slot.material.dispose(); steel.dispose(); brass.dispose(); } };
}
/** Ножницы на столе: scale — во сколько раз крупнее модели; blade — длина лезвий от винта, front — где режут, mid — середина нижнего лезвия влево от линии;
 *  y — высота винта, pitch — наклон носом вниз, roll — верхнее лезвие выше ткани, нижнее под ней; low — нижнее почти вдоль линии. Метры уже с масштабом. */
export const SCISSORS = { scale: 1.30, blade: .127, front: .078, mid: .0080, y: .0046, pitch: .036, roll: .12, low: .045 };
/** Зеркальная копия не должна вывернуть треугольники: меняем порядок обхода. */
function flip(g) { const i = g.index.array; for (let k = 0; k < i.length; k += 3) { const t = i[k]; i[k] = i[k + 1]; i[k + 1] = t; } return g; }

// ───────────────────────────── мелочь швеи ─────────────────────────────

const std = (color, roughness = .8, metalness = 0, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
const solid = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; return o; };
/** Тело вращения по точкам [радиус, высота], ось Y. */
export const turned = (pts, seg = 32) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
/** Катушка: деревянные щёчки, намотка цвета нити. Ось Y, низ в нуле. */
export function makeSpool(M, color, { r = .0135, h = .036 } = {}) {
  const G = new THREE.Group(), w = turned([[0, 0], [r * .98, 0], [r, .0008], [r, .0030], [r * .90, .0044], [r * .50, .0056], [r * .50, h - .0056], [r * .90, h - .0044], [r, h - .0030], [r, h - .0008], [r * .98, h], [r * .34, h], [r * .30, h - .004], [0, h - .004]], 36), pts = []; for (let i = 0; i <= 44; i++) { const u = i / 44; pts.push([r * (.80 + .07 * Math.sin(Math.PI * u)) + (i & 1 ? .00022 : -.00022), lerp(.0058, h - .0058, u)]); }
  const thread = std(color, .55); G.add(solid(w, std('#c89259', .55)), solid(turned(pts, 36), thread)); G.userData.thread = thread; void M;
  return swapProp(G, 'spool', { s: [r / .0135, h / .036, r / .0135], on: (m) => { m.material = spoolMaterial(m.material, thread.color); m.userData.own = m.material; G.userData.thread = { color: m.material.userData.thread }; } });
}
/** Несколько одинаковых катушек одной сеткой: место — setMatrixAt, цвет нити — setColorAt. Форма та же, что у makeSpool. */
export function makeSpools(n, { r = .0135, h = .036 } = {}) {
  const w = turned([[0, 0], [r * .98, 0], [r, .0008], [r, .0030], [r * .90, .0044], [r * .80, .0058], [r * .87, h / 2], [r * .80, h - .0058], [r * .90, h - .0044], [r, h - .0030], [r, h - .0008], [r * .98, h], [r * .34, h], [r * .30, h - .004], [0, h - .004]], 32), m = new THREE.InstancedMesh(w, spoolMaterial(std('#c89259', .55), null, h / .036), n); m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
  loadProp('spool').then((g) => { if (!g || m.userData.dead) return; const q = g.userData.mesh; m.geometry.dispose(); m.geometry = q.geometry.clone().scale(r / .0135, h / .036, r / .0135); m.material = spoolMaterial(q.material, null, h / .036); }); return m; // прежний материал не освобождаем: его может греть сцена
}
/** Булавка: стальной стержень остриём вниз (0, 0, 0) и стеклянная головка сверху. Две геометрии — под InstancedMesh. */
export const PIN = { len: .034, head: .0026 };
export const pinShaft = () => new THREE.CylinderGeometry(.00042, .00012, PIN.len, 7).translate(0, PIN.len / 2, 0);
export const pinHead = () => new THREE.SphereGeometry(PIN.head, 16, 12).translate(0, PIN.len, 0);
/** Игольница-подушечка в чашке. Верх подушки — top(x, z) → высота. */
export function makePincushion(M, color = '#b8405e') {
  const G = new THREE.Group(), R = .030, H = .021, base = .012, pts = [], N = 26; for (let i = 0; i <= N; i++) { const a = i / N * Math.PI / 2; pts.push([Math.cos(a) ** .82 * R, base + Math.sin(a) ** .9 * H]); } pts.push([0, base + H]);
  const g = turned(pts, 48), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), r = Math.hypot(x, z) / R, k = 1 - .070 * Math.abs(Math.cos(a * 3)) ** 7 * smooth(0, .5, r); p.setXYZ(i, x * k, base + (y - base) * (1 - .10 * Math.abs(Math.cos(a * 3)) ** 7 * smooth(.02, .4, r) - .16 * Math.exp(-r * r * 30)), z * k); } g.computeVertexNormals();
  const cup = turned([[0, 0], [R * .72, 0], [R * .80, .0012], [R * 1.02, base - .0010], [R * 1.05, base + .0012], [R * 1.00, base + .0024], [R * .93, base + .0012]], 48), cloth = std(color, .82); if (cloth.isMeshStandardMaterial) cloth.envMapIntensity = .8;
  G.add(solid(g, cloth), solid(cup, M.prop('brass'))); const knot = solid(new THREE.SphereGeometry(.0034, 16, 10).scale(1, .55, 1).translate(0, base + H * .83, 0), M.prop('brass')); G.add(knot); G.userData.top = (x, z) => { const r = Math.min(1, Math.hypot(x, z) / R); return base + H * Math.sqrt(1 - r * r) * .97; };
  return swapProp(G, 'pincushion', { on: () => { G.userData.top = (x, z) => .0328 - .0110 * smooth(.0225, .0305, Math.hypot(x, z)); } });
}
/** Мелок портного: скруглённый треугольник с тонкой гранью. */
export function makeChalk(M, color) { const s = new THREE.Shape(), R = .021, r = .007; for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + .3, x = Math.cos(a) * (R - r), y = Math.sin(a) * (R - r); i ? s.absarc(x, y, r, a - TAU / 6, a + TAU / 6) : (s.moveTo(x + Math.cos(a - TAU / 6) * r, y + Math.sin(a - TAU / 6) * r), s.absarc(x, y, r, a - TAU / 6, a + TAU / 6)); } s.closePath(); const m = M.prop('chalk'); m.color.set(color); return solid(plate(s, .0062, .0022, 3, 10), m); }
/** Сантиметр: свободный конец змейкой. Лента шириной 15 мм с делениями. path — [[x, z]…] на столе. На концах — латунные кончики. tapeParts — то же по кускам. */
export const makeTape = (path, opt) => whole(tapeParts(path, opt));
export function* tapeParts(path, { y0 = .0016, wave = .0042 } = {}) {
  const W = .0150, N = 90, c = new THREE.CatmullRomCurve3(path.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal'), L = c.getLength(), P = [], U = [], I = [], p = new THREE.Vector3(), t = new THREE.Vector3();
  for (let i = 0; i <= N; i++) { c.getPointAt(i / N, p); c.getTangentAt(i / N, t); const y = y0 + wave * Math.max(0, Math.sin(i / N * 17 + .6)) ** 2, nx = -t.z * W / 2, nz = t.x * W / 2; P.push(p.x - nx, y, p.z - nz, p.x + nx, y, p.z + nz); U.push(-i / N * L / .10, 0, -i / N * L / .10, 1); if (i) { const q = i * 2; I.push(q - 2, q, q - 1, q - 1, q, q + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); const f = g.attributes.normal; if (f.getY(0) < 0) { const x = g.index.array; for (let k = 0; k < x.length; k += 3) { const q = x[k]; x[k] = x[k + 1]; x[k + 1] = q; } g.computeVertexNormals(); } yield;
  const tex = canvas(1024, 160, (q, w, h) => { q.fillStyle = '#f3d9a0'; q.fillRect(0, 0, w, h); q.fillStyle = '#ecc983'; q.fillRect(0, 0, w, 5); q.fillRect(0, h - 5, w, 5); q.fillStyle = '#4a2f26'; q.font = '700 58px "Rubik", system-ui, sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; for (let i = 0; i < 10; i++) for (let k = 0; k < 10; k++) { const x = (i + k / 10) * w / 10, l = k === 0 ? 74 : k === 5 ? 48 : 28; q.fillRect(x - (k ? 1.4 : 3), 0, k ? 2.8 : 6, l); } for (let i = 0; i < 10; i++) q.fillText(String(i + 1), (i + .5) * w / 10, h * .72); }); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.anisotropy = 8; yield;
  const m = std('#ffffff', .62); m.map = tex; m.side = THREE.DoubleSide; const o = solid(g, m); o.userData.free = () => tex.dispose();
  o.add(solid(merge([0, 1].map((e) => { c.getPointAt(e, p); c.getTangentAt(e, t); return plate(roundRect(.0092, W + .0012, .0014), .0016, .0005, 2, 4).rotateY(Math.atan2(-t.z, t.x)).translate(p.x + t.x * (e ? .0022 : -.0022), y0 + wave * Math.max(0, Math.sin(e * 17 + .6)) ** 2 - .0005, p.z + t.z * (e ? .0022 : -.0022)); })), std('#c08a34', .56, .30))); return o; // матовая латунь: полированная плоскость слепит
}

/** Бумажная выкройка: крафт-бумага по контуру детали, внутри — печатный пунктир, долевая стрелка и надсечки. scale — во сколько раз меньше детали. Картинка — в userData.map. */
export function makePaper(pts, scale, px = 512) {
  let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, R = Math.max(x1 - x0, y1 - y0) * .52, s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x - cx, y - cy))), g = new THREE.ShapeGeometry(s, 4), u = g.attributes.uv, q = g.attributes.position; for (let i = 0; i < q.count; i++) u.setXY(i, q.getX(i) / R / 2 + .5, q.getY(i) / R / 2 + .5); g.scale(scale, scale, 1); g.rotateX(-Math.PI / 2);
  const r = mulberry32(91), t = picture(px, px, (c, w, h) => { c.fillStyle = '#e7cb9b'; c.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { c.strokeStyle = r() < .5 ? 'rgba(150,104,58,.13)' : 'rgba(255,244,218,.20)'; c.lineWidth = .8 + r(); const x = r() * w, y = r() * h, a = r() * TAU, l = 6 + r() * 16; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * l, y + Math.sin(a) * l, x + Math.cos(a + .5) * l * 1.6, y + Math.sin(a + .5) * l * 1.6); c.stroke(); }
    const P = (k) => { c.beginPath(); pts.forEach(([x, y], i) => { const X = ((x - cx) * k / R / 2 + .5) * w, Y = (.5 - (y - cy) * k / R / 2) * h; i ? c.lineTo(X, Y) : c.moveTo(X, Y); }); c.closePath(); c.stroke(); }; c.strokeStyle = 'rgba(112,66,38,.55)'; c.lineWidth = 7; P(1); c.strokeStyle = '#7b4a2c'; c.lineWidth = 3.4; c.setLineDash([15, 10]); P(.86); c.setLineDash([]);
    c.lineWidth = 4; c.beginPath(); c.moveTo(w * .5, h * .27); c.lineTo(w * .5, h * .73); c.stroke(); c.fillStyle = '#7b4a2c'; for (const k of [-1, 1]) { c.beginPath(); c.moveTo(w * .5, h * (.5 + k * .27)); c.lineTo(w * .5 - 12, h * (.5 + k * .215)); c.lineTo(w * .5 + 12, h * (.5 + k * .215)); c.fill(); } }, true);
  const m = std('#ffffff', .86); m.map = t; const o = solid(g, m); o.castShadow = false; o.userData.map = t; o.userData.free = () => t.dispose(); return o;
}
const shelf = new Map();
/** Модель «Арта» assets/props/<name>.glb. Нет файла или это заглушка (граней меньше min) — null: остаётся своя форма. Геометрия и карты общие, их не освобождаем. */
export function loadProp(name, min = 1000) {
  if (!shelf.has(name)) shelf.set(name, new GLTFLoader().loadAsync(new URL(`../../../../a/76346ee8/props/${name}.glb`, import.meta.url).href).then((r) => { const g = r.scene; let tris = 0; g.updateMatrixWorld(true); g.traverse((o) => { if (!o.isMesh) return; o.castShadow = o.receiveShadow = true; g.userData.mesh ||= o; tris += (o.geometry.index?.count || o.geometry.attributes.position.count) / 3; if (o.material.map) o.material.map.anisotropy = 4; }); g.userData.tris = tris; return g; }).catch((e) => { console.warn('props/' + name + ': ' + (e?.message || e)); return null; })); // нет модели — шаг живёт на своей форме
  return shelf.get(name).then((g) => (g && g.userData.tris >= min ? g : null));
}
/** Дождаться моделей, но не дольше cap мс: первый кадр шага — сразу с ними. */
export const propsReady = (names, cap = 250) => Promise.race([Promise.all(names.map((n) => loadProp(n))), new Promise((r) => setTimeout(r, cap))]);
/** Подставить модель в группу G вместо временной формы. s — масштаб (число или [x, y, z]); on(mesh) — после подстановки. */
export function swapProp(G, name, { s = 1, on } = {}) {
  G.userData.ready = loadProp(name).then((g) => { if (!g || G.userData.dead) return null; const q = g.userData.mesh, m = new THREE.Mesh(q.geometry, q.material); for (const c of [...G.children]) { G.remove(c); c.geometry?.dispose(); } m.castShadow = m.receiveShadow = true; m.userData.shared = true; Array.isArray(s) ? m.scale.set(...s) : m.scale.setScalar(s); G.add(m); on?.(m); return m; }); return G;
}
/** Катушка «Арта»: дерево остаётся, витки (y 5,8…30,2 мм модели) красим в цвет нити. color = null — цвет у каждого экземпляра свой; k — во сколько раз сетка ниже модели. */
function spoolMaterial(src, color, k = 1) {
  const m = src.clone(), u = { value: new THREE.Color(color || '#ffffff') }, own = color == null; m.customProgramCacheKey = () => 'twirl.spool' + (own ? '.each' : ''); m.onBeforeCompile = (s) => { s.uniforms.uThread = u; s.uniforms.uTall = { value: k }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vSpool;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpool = position.y;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSpool; uniform vec3 uThread; uniform float uTall;').replace('#include <color_fragment>', own ? '' : '#include <color_fragment>').replace('#include <map_fragment>', '#include <map_fragment>\n{ float ys = vSpool / uTall, z = smoothstep( .0050, .0062, ys ) * smoothstep( .0310, .0298, ys ), l = dot( diffuseColor.rgb, vec3( .30, .59, .11 ) ); diffuseColor.rgb = mix( diffuseColor.rgb, ' + (own ? 'vColor.rgb' : 'uThread') + ' * clamp( .45 + l * 5., .45, 1.25 ), z ); }'); }; m.userData.thread = u.value; return m;
}

// ───────────────────────────── бумага лифа на отрезе и зеркальце ─────────────────────────────

/** Сердечко единичной ширины вокруг нуля, точки по кругу. */
const heart = (n) => Array.from({ length: n }, (_, i) => { const t = i / n * TAU, s = Math.sin(t); return [s * s * s / 2, (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t) + 2.5) / 32]; });
/** Числа бумаги: плотность, припуск до пунктира, тень у края, над тканью, м; краски. */
const PAPER = { a: .42, seam: .0105, shade: .0110, up: .0018, ink: '#8b5a3a', rose: new THREE.Color('#cf2f5c'), gold: new THREE.Color('#ffb52e') };
/** Мягкая тень вдоль края бумаги: снаружи контура и внутри окошка. */
const shadeMaterial = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uK: { value: .5 } }, vertexShader: 'attribute float aA; varying float vA; void main() { vA = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }', fragmentShader: 'uniform float uK; varying float vA; void main() { gl_FragColor = vec4( .10, .045, .04, uK * vA * vA ); }' });
/** Выкройка лифа на отрезе: калька по контуру, сквозь неё виден рисунок ткани, а в окошке-сердечке он в полный цвет. Ложится на волну ткани.
 *  C — контур на столе, at — сердечко [x, y], marks — печатные линии, size — ширина окошка, м; px — сторона картинки; send(t) — отдать её видеокарте своим кадром. Стол: x вправо, y вверх (мир: x, −z). По кускам. */
export function* makePattern({ C, at, marks = [], size, px = 640, send = null }) {
  const G = new THREE.Group(), out = { x: [], y: [], n: 0 }, ids = [], H = heart(56).map(([x, y]) => [at[0] + x * size, at[1] + y * size]), hole = { x: H.map((q) => q[0]), y: H.map((q) => q[1]), n: H.length }; let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
  for (let i = 0; i < C.n - 1; i++) { x0 = Math.min(x0, C.x[i]); x1 = Math.max(x1, C.x[i]); y0 = Math.min(y0, C.y[i]); y1 = Math.max(y1, C.y[i]); if (ids.length && i - ids.at(-1) < 3 && Math.abs(C.k[i]) < 14) continue; ids.push(i); out.x.push(C.x[i]); out.y.push(C.y[i]); out.n++; }
  yield; const F = yield* region([out, hole], .021, 5), n = F.n, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, R = Math.max(x1 - x0, y1 - y0) / 2 + .003, far = new Float32Array(n), attr = (k, w = 3) => new THREE.BufferAttribute(new Float32Array(k * w), w).setUsage(THREE.DynamicDrawUsage);
  const g = new THREE.BufferGeometry(), P = attr(n), N = attr(n), U = new Float32Array(n * 2); for (let q = 0; q < n; q++) { U[q * 2] = (F.x[q] - cx) / R / 2 + .5; U[q * 2 + 1] = (F.y[q] - cy) / R / 2 + .5; far[q] = smooth(.05, .22, Math.hypot(F.x[q] - at[0], F.y[q] - at[1])); } g.setAttribute('position', P); g.setAttribute('normal', N); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setIndex(F.idx); yield;
  const rnd = mulberry32(17), t = picture(px, px, (c, w) => {
    const X = (x) => ((x - cx) / R / 2 + .5) * w, Y = (y) => (.5 - (y - cy) / R / 2) * w, k = w / R / 2; c.fillStyle = `rgba(252,241,217,${PAPER.a})`; c.fillRect(0, 0, w, w); c.lineJoin = c.lineCap = 'round';
    for (let i = 0; i < 620; i++) { c.strokeStyle = rnd() < .5 ? 'rgba(168,124,80,.08)' : 'rgba(255,255,255,.16)'; c.lineWidth = .8 + rnd(); const x = rnd() * w, y = rnd() * w, a = rnd() * TAU, l = 10 + rnd() * 26; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * l, y + Math.sin(a) * l, x + Math.cos(a + .5) * l * 1.6, y + Math.sin(a + .5) * l * 1.6); c.stroke(); }
    /* линия внутри контура на расстоянии d: на острых углах точки, что подошли к краю ближе, пропускаем — угол выходит чистым */
    const inset = (d) => { c.beginPath(); let on = false; for (let i = 0; i < C.n - 1; i++) { const x = C.x[i] - C.nx[i] * d, y = C.y[i] - C.ny[i] * d; let m = 1; for (let j = 0; j < C.n - 1; j += 2) m = Math.min(m, (C.x[j] - x) ** 2 + (C.y[j] - y) ** 2); if (d && Math.sqrt(m) < d - .0014) continue; on ? c.lineTo(X(x), Y(y)) : c.moveTo(X(x), Y(y)); on = true; } c.closePath(); };
    c.strokeStyle = 'rgba(255,251,240,.92)'; c.lineWidth = .0074 * k; inset(0); c.stroke(); c.strokeStyle = PAPER.ink; c.globalAlpha = .85; c.lineWidth = .0026 * k; inset(0); c.stroke(); c.globalAlpha = .60; c.lineWidth = .0014 * k; c.setLineDash([.0090 * k, .0062 * k]); inset(PAPER.seam); c.stroke(); c.setLineDash([]);
    c.globalAlpha = .42; c.lineWidth = .0012 * k; for (const l of marks) { c.beginPath(); l.forEach(([x, y], i) => (i ? c.lineTo(X(x), Y(y)) : c.moveTo(X(x), Y(y)))); c.stroke(); }
    c.globalAlpha = 1; c.strokeStyle = 'rgba(255,252,243,1)'; c.lineWidth = .0150 * k; c.beginPath(); H.forEach(([x, y], i) => (i ? c.lineTo(X(x), Y(y)) : c.moveTo(X(x), Y(y)))); c.closePath(); c.stroke();
  }, true);
  const mat = std('#ffffff', .94); mat.map = t; mat.transparent = true; mat.depthWrite = false; mat.side = THREE.DoubleSide; mat.forceSinglePass = true; mat.envMapIntensity = .7; yield; if (send) { send(t); yield; } const sheet = new THREE.Mesh(g, mat); sheet.receiveShadow = true; sheet.frustumCulled = false; sheet.renderOrder = 4;
  // тень у края: снаружи контура и внутри окошка; свет слева сверху — тень вправо вниз
  const m0 = ids.length, m1 = H.length, S0 = attr((m0 + m1) * 2), SA = new Float32Array((m0 + m1) * 2), SX = new Float32Array((m0 + m1) * 4), si = []; for (let i = 0; i < m0 + m1; i++) { let x, y, nx, ny, a = -.004, b = PAPER.shade; if (i < m0) { const c = ids[i]; x = C.x[c]; y = C.y[c]; nx = C.nx[c]; ny = C.ny[c]; } else { const j = i - m0, [ax, ay] = H[(j + m1 - 1) % m1], [bx, by] = H[(j + 1) % m1], l = Math.hypot(bx - ax, by - ay) || 1; [x, y] = H[j]; nx = (by - ay) / l; ny = -(bx - ax) / l; if (nx * (at[0] - x) + ny * (at[1] - y) < 0) { nx = -nx; ny = -ny; } a = -.002; b = .0060; } SX.set([x + nx * a, y + ny * a, x + nx * b, y + ny * b], i * 4); SA[i * 2] = 1; const e = i < m0 ? (i + 1) % m0 : m0 + (i - m0 + 1) % m1; si.push(i * 2, i * 2 + 1, e * 2, e * 2, i * 2 + 1, e * 2 + 1); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', S0); sg.setAttribute('aA', new THREE.BufferAttribute(SA, 1)); sg.setIndex(si); const shade = new THREE.Mesh(sg, shadeMaterial()); shade.frustumCulled = false; shade.renderOrder = 3;
  // ободок окошка: бьётся, как сердце, а на мотиве становится золотым
  const rp = [], ri = []; H.forEach(([x, y], i) => { const [ax, ay] = H[(i + m1 - 1) % m1], [bx, by] = H[(i + 1) % m1], l = Math.hypot(bx - ax, by - ay) || 1; let nx = (by - ay) / l, ny = -(bx - ax) / l; if (nx * (x - at[0]) + ny * (y - at[1]) < 0) { nx = -nx; ny = -ny; } for (const d of [-.0012, .0022]) rp.push(x - at[0] + nx * d, 0, -(y - at[1] + ny * d)); const e = (i + 1) % m1; ri.push(i * 2, i * 2 + 1, e * 2, e * 2, i * 2 + 1, e * 2 + 1); });
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); rg.setIndex(ri); const rim = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: PAPER.rose, transparent: true, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false })); rim.renderOrder = 5; const halo = spot(tex.soft, { color: '#ffc964', opacity: 0, size: [size * 2.3, size * 2.3], add: true }); halo.renderOrder = 5; G.add(shade, sheet, halo, rim);
  let mode = 'rest', tm = 0, gold = 0, warm = 0, flash = 0; const col = new THREE.Color(), show = (k) => { mat.opacity = k; shade.material.uniforms.uK.value = .46 * k; rim.material.opacity = k; };
  const self = {
    group: G, C, at, x: 0, y: 0,
    /** Положить со сдвигом (x, y). high(x, y) — высота ткани; lift — подъём; wag — насколько вздрагивают края на ходу, t — время. */
    place(x, y, high, lift = 0, wag = 0, t = 0) {
      const A = P.array, B = N.array, e = .006; self.x = x; self.y = y; for (let q = 0; q < n; q++) { const X = F.x[q] + x, Y = F.y[q] + y, h = high(X, Y), gx = (high(X + e, Y) - h) / e, gy = (high(X, Y + e) - h) / e, w = wag * far[q] * (1 + Math.sin(t * 21 + X * 31 + Y * 23)), l = 1 / Math.hypot(gx, 1, gy); A[q * 3] = X; A[q * 3 + 1] = h + PAPER.up + lift + w; A[q * 3 + 2] = -Y; B[q * 3] = -gx * l; B[q * 3 + 1] = l; B[q * 3 + 2] = gy * l; } P.needsUpdate = N.needsUpdate = true;
      const D = S0.array, o = (lift + wag) * .8 + .0016; for (let q = 0; q < (m0 + m1) * 2; q++) { const X = SX[q * 2] + x + o, Y = SX[q * 2 + 1] + y - o; D[q * 3] = X; D[q * 3 + 1] = high(X, Y) + .0009; D[q * 3 + 2] = -Y; } S0.needsUpdate = true; const hy = high(at[0] + x, at[1] + y) + PAPER.up + lift; rim.position.set(at[0] + x, hy + .0016, -(at[1] + y)); halo.position.set(at[0] + x, hy + .0010, -(at[1] + y));
    },
    /** Сердечко на мотиве: ободок золотой. */
    lit(on) { gold = on ? 1 : 0; if (on) flash = 1; },
    land(t) { mode = 'in'; tm = t; G.visible = true; show(0); }, leave(t) { mode = 'out'; tm = t; }, get here() { return mode === 'rest'; },
    /** beat 0..1 — удар сердечка в этот миг. */
    update(h, t, beat = 0) {
      warm = damp(warm, gold, 16, h); flash = damp(flash, 0, 5, h); rim.material.color.copy(col.copy(PAPER.rose).lerp(PAPER.gold, warm)).multiplyScalar(1 + .7 * flash); rim.scale.setScalar(1 + .10 * beat + .16 * flash); halo.material.opacity = (.10 * warm + .55 * flash) * mat.opacity;
      if (mode === 'in') { const u = clamp((t - tm) / .44), s = 1 - ease.out3(u); G.position.set(-.10 * s, .15 * s, .05 * s); G.rotation.y = .16 * s; show(smooth(0, .5, u)); if (u >= 1) mode = 'rest'; }
      if (mode === 'out') { const u = clamp((t - tm) / .32), s = u * u; G.position.set(-.34 * s, .16 * u, -.20 * s); G.rotation.y = .42 * s; show(1 - smooth(.10, .85, u)); if (u >= 1) { mode = 'gone'; G.visible = false; } }
    },
    dispose() { G.removeFromParent(); for (const m of [sheet, shade, rim, halo]) { m.geometry.dispose(); m.material.dispose(); } t.dispose(); },
  };
  return self;
}
/** Стекло зеркальца: отражение, тень у оправы, два блика. */
const glassMaterial = (t) => new THREE.ShaderMaterial({ uniforms: { t: { value: t } }, vertexShader: 'varying vec2 vQ; void main() { vQ = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }',
    fragmentShader: 'uniform sampler2D t; varying vec2 vQ; void main() { vec2 p = vQ * 2. - 1.; float r = dot( p, p ), s = p.x * .80 + p.y * .60, g = smoothstep( .16, .10, abs( s + .62 ) ) * .10 + smoothstep( .035, .015, abs( s + .84 ) ) * .08; vec3 c = texture2D( t, vQ ).rgb * ( 1. - .42 * smoothstep( .62, 1., r ) ) + g * vec3( 1., .97, .92 ) * smoothstep( 1., .7, r ); gl_FragColor = vec4( c, 1. ); }' });
/** Образец стекла для прогрева. */
export function glassSample() { const m = new THREE.Mesh(new THREE.CircleGeometry(.01, 3), glassMaterial(tex.soft)); m.castShadow = true; return m; }
/** Зеркальце с клиенткой: овальное стекло в латунной оправе с ручкой, лежит на отрезе. shot — stage.mirror(…), h — высота стекла, м. По кускам. */
export function* makeMirror(M, shot, h) {
  const G = new THREE.Group(), b = h / 2, a = b * shot.w / shot.h, oval = (x, z, r, y) => loft(Array.from({ length: 36 }, (_, i) => [Math.cos(i / 36 * TAU) * x, y, Math.sin(i / 36 * TAU) * z]), () => [r, r * .85, 1], { seg: 108, ring: 12, closed: true }), q = .62, ex = Math.cos(q) * a, ez = Math.sin(q) * b, dx = Math.cos(q + .12), dz = Math.sin(q + .12), rod = (l) => [ex + dx * l, .0070, ez + dz * l];
  const ball = (l, r) => { const [x, y, z] = rod(l); return new THREE.SphereGeometry(r, 20, 14).translate(x, y, z); }, grip = [[0, .0092], [.09, .0056], [.17, .0088], [.24, .0060], [.42, .0098], [.66, .0122], [.86, .0092], [1, .0062]], L = .118, beads = 46, crest = [[0, .0112, .0125], [.20, .0074, .0098], [-.20, .0074, .0098], [.36, .0052, .0082], [-.36, .0052, .0082]], wide = (u) => { let i = 1; while (i < grip.length - 1 && grip[i][0] < u) i++; const [p, r] = grip[i - 1], [s, e] = grip[i]; return lerp(r, e, smooth(p, s, u)); };
  const ovals = []; for (const o of [[a + .0100, b + .0100, .0046, .0050], [a - .0014, b - .0014, .0034, .0082], [a + .0045, b + .0045, .0060, .0036]]) { ovals.push(oval(...o)); yield; }
  const dots = Array.from({ length: beads }, (_, i) => { const u = (i + .5) / beads * TAU; return new THREE.SphereGeometry(.0030, 10, 7).translate(Math.cos(u) * (a + .0048), .0090, Math.sin(u) * (b + .0048)); }); yield; const curls = crest.map(([u, r, o]) => new THREE.SphereGeometry(r, 18, 12).scale(1, .62, 1).translate(Math.sin(u) * (a + o), .0052, -Math.cos(u) * (b + o))); yield;
  const frame = new THREE.Mesh(merge([...ovals, ...dots, ...curls, loft([rod(.006), rod(L * .3), rod(L * .65), rod(L)], (u) => [wide(u), wide(u) * .72, 1], { seg: 44, ring: 16 }), ball(L + .005, .0088)]), M.prop('brass')); frame.castShadow = frame.receiveShadow = true; yield;
  const glass = new THREE.Mesh(new THREE.CircleGeometry(1, 80).scale(a, b, 1).rotateX(-Math.PI / 2).translate(0, .0072, 0), glassMaterial(shot.texture)); glass.castShadow = true; G.add(frame, glass); G.visible = false; let mode = 'rest', tm = 0; const home = new THREE.Vector3();
  return {
    group: G, shot, a, b, put(x, y, z) { home.set(x, y, z); G.position.copy(home); },
    land(t) { mode = 'in'; tm = t; G.visible = true; }, leave(t) { mode = 'out'; tm = t; },
    update(t) { if (mode === 'in' || mode === 'out') { const u = clamp((t - tm) / (mode === 'in' ? .50 : .34)), s = mode === 'in' ? 1 - ease.out3(u) : u * u; G.position.set(home.x + .06 * s, home.y + .03 * s, home.z - .52 * s); G.rotation.y = -.35 * s; if (u >= 1) { G.visible = mode === 'in'; mode = 'rest'; } } },
    dispose() { G.removeFromParent(); frame.geometry.dispose(); frame.material.dispose(); glass.geometry.dispose(); glass.material.dispose(); shot.dispose(); },
  };
}

/** Переделали хуже прежнего — остаётся прежнее, и об этом говорит слово. wait — через сколько после него выходит окно итога, с: фразу успевают прочесть, а исход в окне её сменяет. */
export const KEPT = { wait: 1.5, text: { ru: 'Было лучше — оставили', en: 'Kept your better one' } };
export function kept(ctx, kind) { ctx.ui?.toast?.(KEPT.text); ctx.audio?.play('whoosh', { gain: .6, rate: .9 }); ctx.audio?.play('pop', { gain: .6, rate: .85 }); ctx.haptic?.('tick'); log('event', 'redo.kept', kind); }

/** Итог шага: слово и след руки на экране (окно — ui.verdict, качество — core.handsGrade). Отвечает 'next' или 'redo'. Нет оценки или окна — честно идём дальше.
 *  skip(fn) — шаг получает способ закрыть итог самому (бот, выход); fabric — ткань лоскута в окне; thread — цвет контрастной нити, null — в тон: след на лоскуте мягче;
 *  worst — доли следа, где худшее место; kept — переделка вышла хуже, это прежняя работа; old — деталь старого платья: лоскут выцветший, а новой ткани у неё нет. */
/** Касанием поторопили стол. Окно итога может открыться под тем же пальцем — оно не должно принять это касание за кнопку. */
let hurried = -1e9; export const hasten = () => { hurried = performance.now(); };
/** Пока палец, что торопил, не успокоится, касания до окна не доходят. Только новые: уже начатое касание отпустить можно всегда. */
function shield(quiet = 380, most = 2200) {
  const t0 = performance.now(), w = globalThis; if (t0 - hurried > 650 || !w.document?.body) return; let last = t0; const eat = (e) => { last = performance.now(); e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault(); }, kinds = ['pointerdown', 'mousedown', 'touchstart', 'click']; for (const k of kinds) w.addEventListener(k, eat, { capture: true, passive: false });
  const look = () => { const t = performance.now(); if (t - last < quiet && t - t0 < most) { setTimeout(look, 60); return; } for (const k of kinds) w.removeEventListener(k, eat, { capture: true }); }; setTimeout(look, quiet);
}
export async function verdict(ctx, kind, { acc, line, skip, fabric, thread, worst, kept = false, old = false, redo = true }) {
  const g = ctx.core?.handsGrade?.(kind, acc), ui = ctx.ui; if (!g || !ui?.verdict) { log('event', 'verdict.skip', kind + (g ? ' нет окна' : ' нет оценки')); return 'next'; }
  shield(); log('event', 'verdict', kind + ' word=' + g.word + ' q=' + g.q.toFixed(2)); const a = await Promise.race([ui.verdict({ kind, word: g.word, q: g.q, line, redo: redo && g.word < 2, fabric, thread, worst: g.word < 2 ? worst : undefined, kept, old: !!old }), new Promise((r) => skip(() => r('next')))]); log('event', 'verdict.done', kind + ' ' + a); return a === 'redo' ? 'redo' : 'next';
}

/** Убрать группу и всё, что в ней: геометрии и материалы (общие текстуры материалов ткани остаются у M). */
export function dispose(root, keep = new Set()) { root.traverse((o) => { if (o.geometry) o.geometry.dispose(); for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) if (!keep.has(m)) m.dispose(); if (o.isInstancedMesh) o.dispose(); }); root.clear(); root.removeFromParent(); }

// ───────────────────────────── переделка: бабушкино платье на столе и под иглой ─────────────────────────────

/** Что режем и шьём у переделки; null — заказ обычный. part — заменённая часть; ничего не заменили (или заменили рукав, а потом его убрали) — юбка: ей подшиваем подол, hem = true. worn — платье ещё ветхое; rest — ткань остального платья. sleeve — есть ли что кроить на рукав. */
export function rework(dress, order, sleeve) {
  const was = order?.old?.fabric; if (!was) return null; let part = renewed(dress, order); if (part === 'sleeve' && !sleeve) part = null;
  return { part: part || 'skirt', hem: !part, worn: !!dress.old, rest: was[part === 'bodice' ? 'skirt' : 'bodice'] };
}
/** Детали, которые кроим у переделки: одной части; на подол — одно полотнище юбки. */
export const pieces = (all, R) => (!R ? all : all.filter((p) => (R.hem ? p.id === 'skirt' : p.part === R.part || (R.part === 'skirt' && p.part === 'over'))));
/** Ткань стола и машинки. old — бабушкина: выцвела и потёрлась, как на платье. */
export function cloth(M, id, old = false) { const m = M.fabric(id), u = m.userData.u; if (u) { u.raw = 0; if (old) u.fade = 1; } return m; }
