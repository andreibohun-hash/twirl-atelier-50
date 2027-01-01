// garment-surface.js — рисуемая поверхность: гладкий сплайн поверх грубой сетки (физической или скиненной).
// Равномерный кубический B-сплайн, C2: нормаль и касательная берутся из производных, поэтому блик атласа течёт без изломов.
// Сглаживание сплайна (он срезает гребни складок) снято предыскажением q = p − Δp/6: поверхность проходит почти через точки сетки.
import * as THREE from 'three';
import { roomFor } from './surface-simd.js';

/** Веса сплайна и его производной в доле t между узлами. */
const basis = (t) => { const s = 1 - t; return [s * s * s / 6, (3 * t * t * t - 6 * t * t + 4) / 6, (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6, t * t * t / 6, -.5 * s * s, 1.5 * t * t - 2 * t, -1.5 * t * t + t + .5, .5 * t * t]; };

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
// Порядок кусков прозрачной ткани: квадратов в куске, полос по высоте, глубин, и когда пересчитать — поворот к камере (рад) или возраст (кадров)
const SPREAD = .02;   // раскрытие сборки мельче этого на рисунке не видно: развёртку не трогаем
const SORT = { cells: 2, bands: 6, deep: 256, turn: .10, age: 10 };
const FRAME = { edge: 1.12, rows: 4, cols: 8 };       // что попало в кадр: запас за его краем (в полувысотах) и через сколько строк и столбцов смотреть
const MV = new THREE.Matrix4(), SEEN = [0, 1];
/** Есть ли в кадре камеры хоть одна точка A[at + i·size], i < n (смотрим каждую by-ю): отделку за краем кадра рисовать незачем. */
export function inFrame(cam, mesh, A, n, size, at, by) {
  const V = MV.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(mesh.matrixWorld).elements;
  for (let i = 0; i < n; i += by) { const o = at + i * size, x = A[o], y = A[o + 1], z = A[o + 2], w = (V[3] * x + V[7] * y + V[11] * z + V[15]) * FRAME.edge; if (w > 0 && Math.abs(V[0] * x + V[4] * y + V[8] * z + V[12]) < w && Math.abs(V[1] * x + V[5] * y + V[9] * z + V[13]) < w) return true; }
  return false;
}

const LINES = Array.from({ length: 8 }, () => new Float64Array(1024));   // строки развёртки в работе: на узел у самой широкой детали места с запасом

export class Surface {
  /**
   * nu × nv — узлы; su, sv — во сколько раз гуще; closed — замкнута по u; seams — номера узловых столбцов, где рвётся uv (швы клиньев);
   * flip — у зеркальной детали (правый рукав) столбцы идут в обратную сторону, u остаётся тем же.
   */
  constructor({ nu, nv, su = 2, sv = 2, closed = true, seams = [], flip = false }) {
    Object.assign(this, { nu, nv, su, sv, closed, flip, seams });
    // Рисуемые столбцы: каждый знает узел и долю; на швах и на замыкании столбец двойной — у половинок разная uv.
    const cols = [], last = closed ? nu : nu - 1; for (let c = 0; c < last; c++) for (let k = 0; k < su; k++) { if (!k && c && seams.includes(c)) cols.push({ c, k, side: -1 }); cols.push({ c, k, side: !k && seams.includes(c) ? 1 : 0 }); } cols.push(closed ? { c: nu, k: 0, side: seams.includes(0) ? -1 : 0, end: true } : { c: nu - 1, k: 0, side: 0, end: true });
    { const w = closed ? nu + 1 : nu; this.at0 = Int32Array.from(cols, (q) => Math.min(w - 2, q.c)); this.at1 = Float64Array.from(cols, (q) => (q.c > w - 2 ? 1 : q.k / su)); }   // между какими узлами рисуемый столбец и доля
    this.cols = cols; this.mu = cols.length; this.mv = (nv - 1) * sv + 1; this.count = this.mu * this.mv;
    this.ci = Int32Array.from(cols, (q) => (closed ? q.c % nu : Math.min(nu - 2, q.c))); this.ck = Int32Array.from(cols, (q) => (!closed && q.end ? su : q.k));
    this.W = Float32Array.from(Array.from({ length: su + 1 }, (_, k) => basis(k / su)).flat()); this.X = Float32Array.from(Array.from({ length: sv + 1 }, (_, k) => basis(k / sv)).flat());
    const n = nu * nv, R = this.room = roomFor(this, this.count * 14 + n * 5 + nv + 1024), floats = (k) => (R ? R.floats(k) : new Float32Array(k)); this.nodes = null; this.q = null; this.occ = floats(n).fill(1); this.dim = floats(n).fill(1); this.crisp = floats(nv).fill(1 / 6); this.even = null;   // затенение складок и тень того, что лежит сверху
    const g = this.geo = new THREE.BufferGeometry(), m = this.count; for (const [k, s, dyn] of [['position', 3, 1], ['normal', 3, 1], ['tangent', 4, 1], ['uv', 2, 0], ['uv1', 2, 0], ['aux', 4, 1]]) { const a = new THREE.BufferAttribute(dyn ? floats(m * s) : new Float32Array(m * s), s); if (dyn) a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); this[k] = a.array; }
    // Четыре частоты одной сетки: 0 — вся (крупный план), 1 — вдвое реже по высоте (фигура целиком; столбцы те же, подол не гранится),
    // 2 — вдвое реже и по кругу (тени), 3 — вчетверо реже (размытые отражение и контакт). Вершины общие, номера лежат подряд по строкам — showRows режет любую.
    const ix = [], mu = this.mu, last1 = this.mv - 1, every = (n) => cols.map((_, c) => c).filter((c) => (cols[c].c * su + cols[c].k) % n === 0 || cols[c].side || cols[c].end); this.lod = [[every(1), 1], [every(1), sv], [every(2), sv], [every(4), sv * 2]].map(([K, st]) => { const from = ix.length; for (let r = 0; r < last1; r += st) for (let k = 0; k < K.length - 1; k++) { if (cols[K[k + 1]].side === 1) continue; const a = r * mu + K[k], q = r * mu + K[k + 1], d = mu * (Math.min(last1, r + st) - r), b = a + d, w = q + d; if (flip) ix.push(a, q, b, q, w, b); else ix.push(a, b, q, q, b, w); } return { from, step: st, row: (ix.length - from) / Math.ceil(last1 / st), a: 0, n: ix.length - from, n0: ix.length - from }; });
    g.setIndex(m > 65535 ? new THREE.BufferAttribute(new Uint32Array(ix), 1) : new THREE.BufferAttribute(new Uint16Array(ix), 1)); this.near = 0; this.use(0); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .9, 0), 4);
    for (let i = 0; i < m; i++) { this.tangent[i * 4 + 3] = flip ? -1 : 1; this.aux[i * 4 + 2] = 1; }
    if (R) this.card = this.deal(R); this.live = this.mv; this.vRow = Float32Array.from({ length: this.mv }, (_, r) => r / (this.mv - 1)); this.setUV1();
  }
  /** Карточка поверхности для ядра: размеры, адреса и отрезки столбцов между швами [столбец сетки, рисуемый столбец, сколько]. */
  deal(R) {
    const { cols, su } = this, { i } = R, S = [[0, 0, 0]]; cols.forEach((q, k) => { if (k && q.side === 1 && cols[k - 1].side === -1) S.push([q.c * su, k, 0]); S[S.length - 1][2]++; }); const seg = R.floats(S.length * 3 + 3).byteOffset, card = R.floats(15); i.set([...S.flat(), 0, 0, 0], seg >> 2);
    i.set([this.nu, this.nv, su, this.sv, this.closed ? 1 : 0, this.mu, ...['position', 'normal', 'tangent', 'aux', 'occ', 'dim', 'crisp'].map((k) => this[k].byteOffset), seg], card.byteOffset >> 2); card[14] = this.flip ? -1 : 1; return card.byteOffset;
  }
  /** Узлы nu × nv рядом с вершинами: считать их прямо здесь дешевле, чем каждый кадр копировать. */
  points() { return this.nodes || (this.nodes = this.floats(this.nu * this.nv * 3)); }
  /** Рабочий массив там же: его видят и ядра. */
  floats(n) { const R = this.room; return R && R.fits(n) ? R.floats(n) : new Float32Array(n); }
  /** (u, v) детали 0..1; us — углы узловых столбцов (складки разной ширины), vs — доли узловых строк; без них — равномерно. */
  setUV1(us = null, vs = null) {
    const { cols, mu, mv, nu, nv, su, sv, closed, uv1, vRow } = this; const was = this.uCol && this.uSeen; this.uCol = this.uCol || new Float32Array(mu); let same = !!was;
    for (let c = 0; c < mu; c++) { const q = cols[c], f = q.k / su; let u; if (us) { const a = us[Math.min(q.c, us.length - 1)], b = q.c + 1 < us.length ? us[q.c + 1] : closed ? us[0] + 1 : a; u = q.c >= us.length ? 1 : a + (b - a) * f; } else u = (q.c + f) / (closed ? nu : nu - 1); if (q.end && closed) u = 1; u = Math.fround(u); if (this.uCol[c] !== u) { this.uCol[c] = u; same = false; } }
    for (let r = 0; r < mv; r++) { const f = r / sv, a = Math.min(nv - 1, f | 0), b = Math.min(nv - 1, a + 1); const v = Math.fround(vs ? vs[a] + (vs[b] - vs[a]) * (f - a) : f / (nv - 1)); if (vRow[r] !== v) { vRow[r] = v; same = false; } } if (same) return; this.uSeen = true;   // под пальцем меняются метры, а не доли
    for (let r = 0; r < mv; r++) for (let c = 0; c < mu; c++) { const i = (r * mu + c) * 2; uv1[i] = this.uCol[c]; uv1[i + 1] = Math.min(1, vRow[r]); }   // подгиб за краем детали уходит вместе с краем: иначе он торчит за волной ткани
    this.geo.attributes.uv1.needsUpdate = true;
  }
  /**
   * Развёртка в метрах и служебные каналы по узлам: X, Y — nu*nv (или (nu+1)*nv у замкнутой: последний столбец — длина круга),
   * gather, edge — то же; hem — расстояние до края, который отрезан рукой (cutEdge); center — { cell, of }: к какому полотнищу относится рисуемый столбец (gores) и где середина полотнища k в строке r развёртки Z.
   * X1 — та же ткань, раскрытая из сборки: между двумя развёртками рисунок ведёт spread. Строки дальше live не нужны: showRows — раньше.
   */
  paint({ X, X1, Y, gather, edge, hem, center, layer = 0 }) {
    const { mu, nu, nv, sv, closed, uv, aux, cut, live, at0: J, at1: S } = this, w = closed ? nu + 1 : nu, F = this.flat = X1 ? this.flat || new Float32Array(this.count * 2) : null, [LX, LY, LG, LE, LH, LF, MX, MF] = LINES, cell = center && center.cell, cells = center ? center.n : 0; this.loose = this.loose || new Float32Array(nv); this.loose.fill(0);
    const line = (Z, L, o, t) => { const u = 1 - t; for (let j = 0, i = o, e = o + w; j < w; j++) L[j] = Z[i++] * u + Z[e++] * t; };   // строка между узловыми: дальше остаются только столбцы
    for (let r = 0, i = 0, d2 = 0, d4 = 0; r < live; r++) {
      const f = r / sv, a = Math.min(nv - 2, f | 0), t = f - a, o = a * w, k = cut && hem ? cut.k[r] : 0; line(X, LX, o, t); line(Y, LY, o, t); if (F) line(X1, LF, o, t); if (gather) line(gather, LG, o, t); if (edge) line(edge, LE, o, t); if (hem) line(hem, LH, o, t);
      for (let g = 0; g < cells; g++) { MX[g] = center.of(g, a, X) * (1 - t) + center.of(g, a + 1, X) * t; if (F) MF[g] = center.of(g, a, X1) * (1 - t) + center.of(g, a + 1, X1) * t; }
      for (let c = 0; c < mu; c++, i++, d2 += 2, d4 += 4) {
        const j = J[c], q = S[c], g = cell ? cell[c] : 0, x = LX[j] + (LX[j + 1] - LX[j]) * q - (cell ? MX[g] : 0), d = cut && hem ? cut.off[c] : 0; uv[d2] = x; uv[d2 + 1] = LY[j] + (LY[j + 1] - LY[j]) * q + d * k; if (F) { F[d2] = x; F[d2 + 1] = LF[j] + (LF[j + 1] - LF[j]) * q - (cell ? MF[g] : 0) - x; }
        aux[d4] = gather ? LG[j] + (LG[j + 1] - LG[j]) * q : 0; aux[d4 + 3] = layer; if (!edge) { aux[d4 + 1] = 1; continue; } let e = LE[j] + (LE[j + 1] - LE[j]) * q; if (hem) { const h = LH[j] + (LH[j + 1] - LH[j]) * q + d * (1 - k); if (h < e) e = h; } aux[d4 + 1] = e > 0 ? e : 0;
      }
    }
    this.geo.attributes.uv.needsUpdate = this.geo.attributes.aux.needsUpdate = true;
  }
  /** Каждому рисуемому столбцу — номер полотнища: of(место столбца в узлах). Половинки шва попадают в разные: левая — в то, что слева. */
  gores(of) { return Uint8Array.from(this.cols, (q) => of(q.c + q.k / this.su - (q.side < 0 ? .01 : 0), q)); }
  /** Ткань раскрылась из сборки — рисунок раскрывается вместе с ней, а не тянется: k — насколько раскрыта каждая узловая строка, 0..1. */
  spread(k) {
    const { flat: F, loose: K, uv, mu, sv, nv, live } = this; if (!F) return; let d = 0, on = 0; for (let r = 0; r < nv; r++) { d = Math.max(d, Math.abs(k[r] - K[r])); on = Math.max(on, k[r]); } if (d === 0 || d < SPREAD && on > .004) return; K.set(k);
    for (let r = 0; r < live; r++) { const f = r / sv, a = Math.min(nv - 2, f | 0), q = k[a] + (k[a + 1] - k[a]) * (f - a); for (let i = r * mu * 2, e = i + mu * 2; i < e; i += 2) uv[i] = F[i] + F[i + 1] * q; } this.geo.attributes.uv.needsUpdate = true;
  }
  /** Край отрезан не по линии: line(u) — на сколько метров столбец длиннее (+) или короче (−), left — метры от узловых строк до края, reach — где сдвиг гаснет. Без line — ровно. */
  cutEdge(line, left, reach) {
    if (!line) { this.cut = null; return; } const { mu, mv, nv, sv, uCol } = this, C = this.cutBuf || (this.cutBuf = { off: new Float32Array(mu), k: new Float32Array(mv), from: 0 }); this.cut = C; for (let c = 0; c < mu; c++) C.off[c] = line(uCol[c]);
    C.k.fill(0); C.from = mv; for (let r = mv - 1; r >= 0; r--) { const f = r / sv, a = Math.min(nv - 2, f | 0), t = f - a, k = (1 - t) * clamp01(1 - left[a] / reach) + t * clamp01(1 - left[a + 1] / reach); if (k <= 0) break; C.k[r] = k; C.from = r; }
  }
  /** Рисовать только строки a..b (в долях детали): закрытую ярусами часть юбки не тратим. */
  showRows(a, b) { const { mv, sv } = this, r0 = Math.floor(clamp01(a) * (mv - 1) / sv) * sv, r1 = Math.ceil(clamp01(b) * (mv - 1) / sv) * sv; this.live = Math.min(mv, r1 + 3); for (const L of this.lod) { const a = Math.floor(r0 / L.step); L.a = a * L.row; L.n = Math.max(0, Math.ceil(r1 / L.step) - a) * L.row; } this.use(this.near); }
  /** Какую частоту сетки рисовать в этом проходе; a, b — только строки между этими v: под волной ткани остальное не видно. */
  use(k, a = 0, b = 1) {
    const L = this.lod[k]; if (this.base && this.geo.index !== this.base) this.geo.index = this.base; if (a <= 0 && b >= 1) { this.geo.setDrawRange(L.from + L.a, L.n); return; } if (b <= a) { this.geo.setDrawRange(L.from, 0); return; }
    const { vRow } = this, last = this.mv - 1, end = (L.a + L.n) / L.row; let i = L.a / L.row, j = end; while (i < end - 1 && vRow[Math.min(last, (i + 1) * L.step)] < a) i++; while (j > i + 1 && vRow[(j - 1) * L.step] > b) j--; this.geo.setDrawRange(L.from + i * L.row, (j - i) * L.row);
  }
  /** Между какими v ткань попала в кадр по высоте: на крупном плане остальное не рисуем. Строка считается видной, и когда она пересекла кадр между точками. */
  framed(cam, mesh) {
    const { position: P, mu, mv, live, vRow } = this, V = MV.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(mesh.matrixWorld).elements, { edge, rows, cols } = FRAME; let a = mv, b = -1;
    for (let r = 0; ; r = Math.min(live - 1, r + rows)) {
      let on = 0; for (let c = 0, i = r * mu * 3; c < mu && on < 3; c += cols, i += cols * 3) { const x = P[i], y = P[i + 1], z = P[i + 2], w = (V[3] * x + V[7] * y + V[11] * z + V[15]) * edge, h = V[1] * x + V[5] * y + V[9] * z + V[13]; if (w > 0) on |= h > w ? 1 : h < -w ? 2 : 3; }
      if (on === 3) { a = Math.min(a, r); b = r; } if (r === live - 1) break;
    }
    SEEN[0] = b < 0 ? 1 : vRow[Math.max(0, a - rows)]; SEEN[1] = b < 0 ? 0 : b + rows >= live - 1 ? 1 : vRow[b + rows]; return SEEN;
  }
  /**
   * То же для прозрачной ткани: куски сетки идут от дальних к ближним. Глубину изнанка не пишет, и при построчном порядке
   * дальняя и ближняя складки в нахлёсте ложатся друг на друга через строку — лесенкой. eye — где камера.
   */
  layered(k, eye) {
    const L = this.lod[k], { geo, mu, position: P } = this, Q = SORT, quads = L.row / 6, cells = Math.ceil(quads / Q.cells), r0 = L.a / L.row, rows = L.n / L.row, nb = cells * Q.bands; if (!rows) { this.use(k); return; }
    let S = this.sorted; if (!S) { this.base = geo.index; const n = this.lod[0].n0; S = this.sorted = { at: new THREE.BufferAttribute(new this.base.array.constructor(n), 1), key: new Uint16Array(nb), ord: new Uint16Array(nb), cnt: new Uint32Array(Q.deep + 1), k: -1, r0: 0, rows: 0, age: 0, turn: 0, n: 0 }; S.at.setUsage(THREE.DynamicDrawUsage); }
    const m = (this.live >> 1) * mu * 3, h = (m + (mu >> 1) * 3), turn = Math.atan2(P[m] - P[h], P[m + 2] - P[h + 2]) - Math.atan2(eye.x - (P[m] + P[h]) * .5, eye.z - (P[m + 2] + P[h + 2]) * .5), d = Math.abs(turn - S.turn) % 6.2832, gone = Math.min(d, 6.2832 - d);
    if (S.k !== k || S.r0 !== r0 || S.rows !== rows || gone > Q.turn || ++S.age > Q.age) {
      Object.assign(S, { k, r0, rows, turn, age: 0 }); const ix = this.base.array, out = S.at.array, { key, ord, cnt } = S, rb = rows / Q.bands; let near = 1e9, far = 0;
      const D = this.deep || (this.deep = new Float32Array(nb)); for (let c = 0, b = 0; c < cells; c++) { const q = Math.min(quads - 1, c * Q.cells + (Q.cells >> 1)); for (let j = 0; j < Q.bands; j++, b++) { const v = ix[L.from + (r0 + Math.min(rows - 1, Math.floor((j + .5) * rb))) * L.row + q * 6] * 3, x = P[v] - eye.x, y = P[v + 1] - eye.y, z = P[v + 2] - eye.z, e = Math.sqrt(x * x + y * y + z * z); D[b] = e; if (e < near) near = e; if (e > far) far = e; } }
      const f = (Q.deep - 1) / Math.max(1e-6, far - near); cnt.fill(0); for (let b = 0; b < nb; b++) { const e = ((far - D[b]) * f) | 0; key[b] = e; cnt[e + 1]++; } for (let i = 0; i < Q.deep; i++) cnt[i + 1] += cnt[i]; for (let b = 0; b < nb; b++) ord[cnt[key[b]]++] = b;
      let o = 0; for (let i = 0; i < nb; i++) { const b = ord[i], j = b % Q.bands, c = (b - j) / Q.bands, a = Math.floor(j * rb), e = Math.floor((j + 1) * rb), q0 = c * Q.cells * 6, q1 = Math.min(quads, (c + 1) * Q.cells) * 6; for (let r = a; r < e; r++) for (let i0 = L.from + (r0 + r) * L.row, x = i0 + q0, y = i0 + q1; x < y; x++) out[o++] = ix[x]; }
      S.n = o; S.at.clearUpdateRanges(); S.at.addUpdateRange(0, o); S.at.needsUpdate = true;
    }
    geo.index = S.at; geo.setDrawRange(0, S.n);
  }

  /** Пересчитать позиции, нормали, касательные и затенение складок по узлам p (nu*nv*3). */
  update(p) {
    const { room: R, live, mv, mu, position: P, tangent: T } = this; if (R && R.K) R.K.mesh(this.card, R.at(p), live, this.near === 1 && this.sv === 2 ? 1 : 0); else this.plain(p); if (this.even && live === mv) this.smoothHem(p);
    if (this.cut) { const { off, k, from } = this.cut; for (let m = from; m < live; m++) for (let c = 0, i = m * mu * 3, j = m * mu * 4; c < mu; c++, i += 3, j += 4) { const d = off[c] * k[m]; P[i] += T[j] * d; P[i + 1] += T[j + 1] * d; P[i + 2] += T[j + 2] * d; } }   // волна неровного края: сдвиг вдоль нити, по самой ткани
    const at = this.geo.attributes; at.position.needsUpdate = at.normal.needsUpdate = at.tangent.needsUpdate = at.aux.needsUpdate = true;
  }
  /** Тот же счёт без ядер — он же эталон для них (surface-simd.js). */
  plain(p) {
    if (!this.q) { const n = this.nu + 3; this.q = new Float32Array(n * (this.nv + 2) * 3); this.rp = new Float32Array(n * 3); this.rv = new Float32Array(n * 3); this.ro = new Float32Array(n); }
    const { nu, nv, su, sv, closed, mu, mv, q, rp, rv, ro, W, X, position: P, normal: N, tangent: T, aux: A, ci, ck, occ, dim, flip } = this, w = nu + 3, w3 = w * 3, sg = flip ? -1 : 1;
    // 1) предыскажение по u и v; столбцы дополнены соседями (−1, nu, nu+1), строки — фантомами на краях
    for (let r = 0; r < nv; r++) { const b = r * nu * 3, o = (r + 1) * w3 + 3, kc = this.crisp[r], kp = 1 + 2 * kc; for (let c = 0; c < nu; c++) { const i = b + c * 3, l = c ? i - 3 : closed ? b + (nu - 1) * 3 : i, e = c < nu - 1 ? i + 3 : closed ? b : i, t = o + c * 3; if (!closed && (c === 0 || c === nu - 1)) { q[t] = p[i]; q[t + 1] = p[i + 1]; q[t + 2] = p[i + 2]; } else { q[t] = p[i] * kp - (p[l] + p[e]) * kc; q[t + 1] = p[i + 1] * kp - (p[l + 1] + p[e + 1]) * kc; q[t + 2] = p[i + 2] * kp - (p[l + 2] + p[e + 2]) * kc; } } }
    for (let d = 0; d < nu * 3; d++) { const o = 3 + d; let a = q[w3 + o]; for (let r = 1; r < nv - 1; r++) { const i = (r + 1) * w3 + o, x = q[i]; q[i] = x * 1.3333333 - (a + q[i + w3]) * .16666667; a = x; } q[o] = 2 * q[w3 + o] - q[2 * w3 + o]; q[(nv + 1) * w3 + o] = 2 * q[nv * w3 + o] - q[(nv - 1) * w3 + o]; }
    // 2) строка за строкой: сплайн по v в буфер строки, потом по u — сразу точка, обе производные, нормаль
    const live = this.live, half = this.near === 1 && sv === 2, w6 = 1 / 6, h1 = 1 / 48, h2 = 23 / 48;     // строки под ярусами не считаем
    for (let m = 0; m < live; m++) {
      if (half && m & 1 && m < live - 1) continue;   // издали строки между узлами не рисуются: отделке и канту хватит среднего (ниже)
      let r = (m / sv) | 0, k = m - r * sv; if (r >= nv - 1) { r = nv - 2; k = sv; } const x = k * 8, a0 = X[x], a1 = X[x + 1], a2 = X[x + 2], a3 = X[x + 3], b0 = X[x + 4], b1 = X[x + 5], b2 = X[x + 6], b3 = X[x + 7], o0 = r * w3, o1 = o0 + w3, o2 = o1 + w3, o3 = o2 + w3, tv = k / sv;
      for (let i = 3, e = 3 + nu * 3; i < e; i++) { const y0 = q[o0 + i], y1 = q[o1 + i], y2 = q[o2 + i], y3 = q[o3 + i]; rp[i] = y0 * a0 + y1 * a1 + y2 * a2 + y3 * a3; rv[i] = y0 * b0 + y1 * b1 + y2 * b2 + y3 * b3; }
      for (let c = 0; c < nu; c++) { const i = r * nu + c, a = occ[i] * dim[i]; ro[c + 1] = a + (occ[i + nu] * dim[i + nu] - a) * tv; }
      if (closed) { for (let d = 0; d < 3; d++) { rp[d] = rp[nu * 3 + d]; rv[d] = rv[nu * 3 + d]; rp[(nu + 1) * 3 + d] = rp[3 + d]; rv[(nu + 1) * 3 + d] = rv[3 + d]; rp[(nu + 2) * 3 + d] = rp[6 + d]; rv[(nu + 2) * 3 + d] = rv[6 + d]; } ro[nu + 1] = ro[1]; ro[nu + 2] = ro[2]; }
      else { const L = nu * 3; for (let d = 0; d < 3; d++) { rp[d] = 2 * rp[3 + d] - rp[6 + d]; rv[d] = 2 * rv[3 + d] - rv[6 + d]; rp[L + 3 + d] = 2 * rp[L + d] - rp[L - 3 + d]; rv[L + 3 + d] = 2 * rv[L + d] - rv[L - 3 + d]; } ro[nu + 1] = ro[nu]; }
      let i3 = m * mu * 3, i4 = m * mu * 4;
      for (let c = 0; c < mu; c++, i3 += 3, i4 += 4) {
        const j = ci[c] * 3, k2 = ck[c], x0 = rp[j], x1 = rp[j + 3], x2 = rp[j + 6], y0 = rp[j + 1], y1 = rp[j + 4], y2 = rp[j + 7], z0 = rp[j + 2], z1 = rp[j + 5], z2 = rp[j + 8]; let ux, uy, uz, vx, vy, vz;
        if (k2 === 0) {                       // столбец в узле: четвёртая опора не нужна
          P[i3] = (x0 + 4 * x1 + x2) * w6; P[i3 + 1] = (y0 + 4 * y1 + y2) * w6; P[i3 + 2] = (z0 + 4 * z1 + z2) * w6; ux = (x2 - x0) * .5; uy = (y2 - y0) * .5; uz = (z2 - z0) * .5;
          vx = (rv[j] + 4 * rv[j + 3] + rv[j + 6]) * w6; vy = (rv[j + 1] + 4 * rv[j + 4] + rv[j + 7]) * w6; vz = (rv[j + 2] + 4 * rv[j + 5] + rv[j + 8]) * w6;
        } else {
          const x3 = rp[j + 9], y3 = rp[j + 10], z3 = rp[j + 11];
          if (su === 2 && k2 === 1) {         // ровно посередине
            P[i3] = (x0 + x3) * h1 + (x1 + x2) * h2; P[i3 + 1] = (y0 + y3) * h1 + (y1 + y2) * h2; P[i3 + 2] = (z0 + z3) * h1 + (z1 + z2) * h2; ux = (x3 - x0) * .125 + (x2 - x1) * .625; uy = (y3 - y0) * .125 + (y2 - y1) * .625; uz = (z3 - z0) * .125 + (z2 - z1) * .625;
            vx = (rv[j] + rv[j + 9]) * h1 + (rv[j + 3] + rv[j + 6]) * h2; vy = (rv[j + 1] + rv[j + 10]) * h1 + (rv[j + 4] + rv[j + 7]) * h2; vz = (rv[j + 2] + rv[j + 11]) * h1 + (rv[j + 5] + rv[j + 8]) * h2;
          } else {
            const y = k2 * 8, w0 = W[y], w1 = W[y + 1], w2 = W[y + 2], w3b = W[y + 3], d0 = W[y + 4], d1 = W[y + 5], d2 = W[y + 6], d3 = W[y + 7];
            P[i3] = x0 * w0 + x1 * w1 + x2 * w2 + x3 * w3b; P[i3 + 1] = y0 * w0 + y1 * w1 + y2 * w2 + y3 * w3b; P[i3 + 2] = z0 * w0 + z1 * w1 + z2 * w2 + z3 * w3b; ux = x0 * d0 + x1 * d1 + x2 * d2 + x3 * d3; uy = y0 * d0 + y1 * d1 + y2 * d2 + y3 * d3; uz = z0 * d0 + z1 * d1 + z2 * d2 + z3 * d3;
            vx = rv[j] * w0 + rv[j + 3] * w1 + rv[j + 6] * w2 + rv[j + 9] * w3b; vy = rv[j + 1] * w0 + rv[j + 4] * w1 + rv[j + 7] * w2 + rv[j + 10] * w3b; vz = rv[j + 2] * w0 + rv[j + 5] * w1 + rv[j + 8] * w2 + rv[j + 11] * w3b;
          }
        }
        const nx = vy * uz - vz * uy, ny = vz * ux - vx * uz, nz = vx * uy - vy * ux, nl = sg / Math.sqrt(nx * nx + ny * ny + nz * nz + 1e-20), tl = 1 / Math.sqrt(vx * vx + vy * vy + vz * vz + 1e-20);
        N[i3] = nx * nl; N[i3 + 1] = ny * nl; N[i3 + 2] = nz * nl; T[i4] = vx * tl; T[i4 + 1] = vy * tl; T[i4 + 2] = vz * tl; const f = ck[c] / su, cc = ci[c] + 1; A[i4 + 2] = ro[cc] + (ro[cc + 1] - ro[cc]) * f;
      }
    }
    if (half) for (let m = 1; m < live - 1; m += 2) { const r3 = mu * 3, r4 = mu * 4; for (let i = m * r3, e = i + r3; i < e; i++) { P[i] = (P[i - r3] + P[i + r3]) * .5; N[i] = (N[i - r3] + N[i + r3]) * .5; } for (let i = m * r4, e = i + r4; i < e; i += 4) { T[i] = (T[i - r4] + T[i + r4]) * .5; T[i + 1] = (T[i + 1 - r4] + T[i + 1 + r4]) * .5; T[i + 2] = (T[i + 2 - r4] + T[i + 2 + r4]) * .5; A[i + 2] = (A[i + 2 - r4] + A[i + 2 + r4]) * .5; } }
  }

  /** Подол ровный: гребень складки поднимает край аркой, ложбина свисает остриём — вдоль нити край сходится к высоте соседних складок. win — столбцов в каждую сторону, k — доля каждой рисуемой строки. */
  smoothHem(p) {
    const { nu, nv, mu, mv, su, ci, ck, position: P, tangent: T } = this, { win, k, from } = this.even, D = this.hemD || (this.hemD = new Float32Array(nu + 1)), H = this.hemH || (this.hemH = new Float32Array(win + 1)), b = (nv - 1) * nu; if (!H[0]) for (let j = 0; j <= win; j++) H[j] = .5 + .5 * Math.cos(Math.PI * j / (win + 1));
    for (let c = 0; c < nu; c++) { let s = 0, w = 0; for (let j = -win; j <= win; j++) { const h = H[j < 0 ? -j : j]; s += p[(b + (c + j + nu) % nu) * 3 + 1] * h; w += h; } D[c] = p[(b + c) * 3 + 1] - s / w; } D[nu] = D[0];
    const o = (mv - 1) * mu * 4; for (let c = 0; c < mu; c++) { const f = ck[c] / su, y = T[o + c * 4 + 1], d = (D[ci[c]] * (1 - f) + D[ci[c] + 1] * f) * (y < 0 ? -y : 0); for (let m = from, i = (m * mu + c) * 3, j = (m * mu + c) * 4; m < mv; m++, i += mu * 3, j += mu * 4) { const e = d * k[m]; P[i] += T[j] * e; P[i + 1] += T[j + 1] * e; P[i + 2] += T[j + 2] * e; } }
  }

  /** Мягкий подол: ниже from (доля детали) сплайн перестаёт идти через каждую точку, у края — жёсткость crisp; на последних reach метрах край сходится к соседним складкам. left — метры от узловых строк до края. */
  soften({ from, crisp, win, reach, even }, left) {
    const { nv, mv, sv } = this, ease = (x) => (x = clamp01(x)) * x * (3 - 2 * x); for (let r = 0; r < nv; r++) this.crisp[r] = 1 / 6 + (crisp - 1 / 6) * ease((r / (nv - 1) - from) / (1 - from));
    const k = this.evenK || (this.evenK = new Float32Array(mv)); let first = mv; for (let m = mv - 1; m >= 0; m--) { const f = m / sv, a = Math.min(nv - 2, f | 0), d = left[a] + (left[a + 1] - left[a]) * (f - a); if (d >= reach) break; k[m] = even * ease(1 - d / reach); first = m; } this.even = even > 0 ? { win, k, from: first } : null;
  }

  /** Затенение складок: насколько узел утоплен относительно соседей наружу (0 — дно складки, 1 — открыто). depth — глубина полного затенения, м; k — доля нового. */
  occlude(p, reach, depth, k = .4) {
    const { nu, nv, occ, closed, flip, room: R } = this, sg = (flip ? -1 : 1) / depth, row = nu * 3; if (R && R.K && nu % 4 === 0 && reach < 13) { R.K.shade(R.at(p), occ.byteOffset, nu, nv, closed ? 1 : 0, reach, sg, k); return; }
    for (let r = 0; r < nv; r++) { const b = r * row; for (let c = 0; c < nu; c++) { const l = c - reach, e = c + reach, i = b + c * 3, a = b + (l < 0 ? (closed ? l + nu : 0) : l) * 3, g = b + (e >= nu ? (closed ? e - nu : nu - 1) : e) * 3, ex = p[g] - p[a], ez = p[g + 2] - p[a + 2], h = (((p[a] + p[g]) * .5 - p[i]) * -ez + ((p[a + 2] + p[g + 2]) * .5 - p[i + 2]) * ex) / Math.sqrt(ex * ex + ez * ez + 1e-9) * sg, v = h > 0 ? 1 - h : 1, o = r * nu + c; occ[o] += ((v < .12 ? .12 : v) - occ[o]) * k; } }
  }

  /** Точка поверхности: u, v → номера и доли; быстро, по готовым вершинам. */
  locate(u, v, out = {}) {
    const { uCol, vRow, mu, mv, closed } = this; if (closed) u -= Math.floor(u); else u = clamp01(u); v = clamp01(v); let a = 0, b = mu - 1; while (b - a > 1) { const m = (a + b) >> 1; if (uCol[m] <= u) a = m; else b = m; } const d = uCol[b] - uCol[a]; let r = 0, e = mv - 1; while (e - r > 1) { const m = (r + e) >> 1; if (vRow[m] <= v) r = m; else e = m; } const h = vRow[e] - vRow[r];
    out.c = a; out.s = d < 1e-9 ? 0 : clamp01((u - uCol[a]) / d); out.r = r; out.t = h < 1e-9 ? 0 : clamp01((v - vRow[r]) / h); return out;
  }
  /** Направление вдоль строки (к росту u) в месте L. */
  along(L, out) { const { mu, position: P } = this, r = L.t > .5 ? L.r + 1 : L.r; let a = r * mu + L.c, b = a + 1; if (this.cols[L.c + 1] && this.cols[L.c + 1].side === 1) b++; if (b >= (r + 1) * mu) { b = a; a--; } out.set(P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]); const l = out.length(); return l > 1e-9 ? out.multiplyScalar(1 / l) : out.set(1, 0, 0); }
  /** Луч по узловым клеткам: { dist, u, v } ближайшего попадания или null. vMax — ниже этой доли деталь не нарисована. */
  raycast(o, d, vMax = 1) {
    const { mu, mv, su, sv, position: P, uCol, vRow, cols } = this; let best = 1e9, bu = 0, bv = 0; const ox = o.x, oy = o.y, oz = o.z, dx = d.x, dy = d.y, dz = d.z, rowMax = Math.min(mv - 1, Math.ceil(vMax * (mv - 1)));
    const tri = (a, b, c) => { const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2], ex = P[b * 3] - ax, ey = P[b * 3 + 1] - ay, ez = P[b * 3 + 2] - az, fx = P[c * 3] - ax, fy = P[c * 3 + 1] - ay, fz = P[c * 3 + 2] - az, px = dy * fz - dz * fy, py = dz * fx - dx * fz, pz = dx * fy - dy * fx, det = ex * px + ey * py + ez * pz; if (det > -1e-12 && det < 1e-12) return -1; const iv = 1 / det, tx = ox - ax, ty = oy - ay, tz = oz - az, u = (tx * px + ty * py + tz * pz) * iv; if (u < 0 || u > 1) return -1; const qx = ty * ez - tz * ey, qy = tz * ex - tx * ez, qz = tx * ey - ty * ex, v = (dx * qx + dy * qy + dz * qz) * iv; if (v < 0 || u + v > 1) return -1; const t = (fx * qx + fy * qy + fz * qz) * iv; if (t <= 0 || t >= best) return -1; HU = u; HV = v; return t; };
    let HU = 0, HV = 0; for (let r = 0; r < rowMax; r += sv) { const r1 = Math.min(mv - 1, r + sv); for (let c = 0; c < mu - 1;) { let e = Math.min(mu - 1, c + su); if (cols[c + 1].side === 1) { c++; continue; } for (let k = c + 1; k < e; k++) if (cols[k].side === -1) { e = k; break; } const a = r * mu + c, b = r1 * mu + c, q = r * mu + e, w = r1 * mu + e; let t = tri(a, b, q); if (t > 0) { best = t; bu = uCol[c] + (uCol[e] - uCol[c]) * HV; bv = vRow[r] + (vRow[r1] - vRow[r]) * HU; } t = tri(w, q, b); if (t > 0) { best = t; bu = uCol[e] + (uCol[c] - uCol[e]) * HV; bv = vRow[r1] + (vRow[r] - vRow[r1]) * HU; } c = e; } }
    return best < 1e9 ? { dist: best, u: bu - Math.floor(bu), v: bv } : null;
  }

  /** Мировая точка, нормаль и касательная (вдоль нити вниз) в месте L из locate. */
  sample(L, pos, nor, tan) {
    const { mu, position: P, normal: N, tangent: T } = this, a = L.r * mu + L.c, w0 = (1 - L.s) * (1 - L.t), w1 = L.s * (1 - L.t), w2 = (1 - L.s) * L.t, w3 = L.s * L.t, i0 = a, i1 = a + 1, i2 = a + mu, i3 = a + mu + 1;
    if (pos) pos.set(P[i0 * 3] * w0 + P[i1 * 3] * w1 + P[i2 * 3] * w2 + P[i3 * 3] * w3, P[i0 * 3 + 1] * w0 + P[i1 * 3 + 1] * w1 + P[i2 * 3 + 1] * w2 + P[i3 * 3 + 1] * w3, P[i0 * 3 + 2] * w0 + P[i1 * 3 + 2] * w1 + P[i2 * 3 + 2] * w2 + P[i3 * 3 + 2] * w3);
    if (nor) nor.set(N[i0 * 3] * w0 + N[i1 * 3] * w1 + N[i2 * 3] * w2 + N[i3 * 3] * w3, N[i0 * 3 + 1] * w0 + N[i1 * 3 + 1] * w1 + N[i2 * 3 + 1] * w2 + N[i3 * 3 + 1] * w3, N[i0 * 3 + 2] * w0 + N[i1 * 3 + 2] * w1 + N[i2 * 3 + 2] * w2 + N[i3 * 3 + 2] * w3).normalize();
    if (tan) tan.set(T[i0 * 4] * w0 + T[i1 * 4] * w1 + T[i2 * 4] * w2 + T[i3 * 4] * w3, T[i0 * 4 + 1] * w0 + T[i1 * 4 + 1] * w1 + T[i2 * 4 + 1] * w2 + T[i3 * 4 + 1] * w3, T[i0 * 4 + 2] * w0 + T[i1 * 4 + 2] * w1 + T[i2 * 4 + 2] * w2 + T[i3 * 4 + 2] * w3).normalize();
  }
}
