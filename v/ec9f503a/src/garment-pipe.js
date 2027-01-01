// garment-pipe.js — что платье получает за шов само: атласный кант по вырезу, талии и рельефам лифа, бейка по краям оборок
// и кружево нижней юбки, на полтора сантиметра видное из-под подола; у прозрачной юбки — ещё и подкладка. Всё лежит на готовых вершинах ткани, своей физики нет.
import * as THREE from 'three';
import { FABRICS, TRIMS, byId } from './data.js';
import { clamp, smooth } from './util.js';

export const PIPE = {
  neck: .0030, waist: .0030, seam: .0020,          // радиус канта, м
  bind: .0075, thick: .0016,                       // бейка по краю оборки: ширина и толщина, м
  grow: .16,                                       // какая доля линии вырастает разом, пока кант бежит за швом
  look: [.40, 1.5, .55, .40],                      // атлас канта спокойнее ткани: шероховатость, вытянутость и сила блика, отлив
  deep: [1.7, .72], thin: [1.35, 1.0], dim: .06, glow: .40,   // цвет: степень и доля яркости ткани, то же для прозрачной; темнее этой яркости — наоборот, светлее, на столько к отливу
};
const v = () => new THREE.Vector3(), CORD = [-1.75, -.95, 0, .95, 1.75].map((a) => [Math.sin(a), Math.cos(a) + .22, Math.sin(a), Math.cos(a)]), BIND = [[0, .10, .5, .87], [.10, 1, .10, 1], [.90, 1, -.10, 1], [1, .06, -.5, .87]];   // [вбок, вверх, нормаль вбок, нормаль вверх]
const SHOWN = { cord: [[0, 1, 2, 3, 4], [0, 2, 4]], bind: [[0, 1, 2, 3], [1, 2]] };   // точки профиля: вблизи — все, издали — опорные

/** Цвет канта: тон ткани, но глубже; у самых тёмных тканей — светлее, у ткани с рисунком — второй её цвет, если он темнее. */
export function pipeTone(id) {
  const f = byId(FABRICS, id) || FABRICS[0], c = new THREE.Color(f.color), d = new THREE.Color(f.color2), lum = (q) => .2126 * q.r + .7152 * q.g + .0722 * q.b, [p, k] = f.family === 'chiffon' ? PIPE.thin : PIPE.deep; if (f.map && lum(d) < lum(c)) return '#' + d.getHexString(); if (lum(c) < PIPE.dim) c.lerp(d, PIPE.glow); else c.setRGB(c.r ** p * k, c.g ** p * k, c.b ** p * k); return '#' + c.getHexString();
}

/** Место в d метрах над краем по самой ткани: a — вершина края; в UP — точка и нормаль. */
const UP = new Float32Array(6), climb = (S, a, d) => { const { position: P, normal: N, mu } = S; let i = a * 3; for (let k = 0; k < 6; k++) { const j = i - mu * 3, x = P[j] - P[i], y = P[j + 1] - P[i + 1], z = P[j + 2] - P[i + 2], l = Math.sqrt(x * x + y * y + z * z); if (l < d && k < 5) { d -= l; i = j; continue; } const t = Math.min(1, d / (l + 1e-9)); for (let c = 0; c < 3; c++) { UP[c] = P[i + c] + (P[j + c] - P[i + c]) * t; UP[3 + c] = N[i + c] + (N[j + c] - N[i + c]) * t; } return; } };
/** Кант одной детали. Нитки — списки вершин её поверхностей: { surf, at: Int32Array, closed, r, flat, off }; flat — бейка по краю, иначе круглый шнур; off — сдвиг вниз по ткани, м; fit — доля ширины в каждой точке. По криво отрезанному краю бейка идёт ровно: лишняя ткань выглядывает из-под неё. */
export class Piping {
  constructor(M, name) { this.M = M; this.geo = new THREE.BufferGeometry(); this.mesh = new THREE.Mesh(this.geo); this.mesh.name = 'garment:' + name; this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.visible = false; this.mesh.onBeforeRender = (r, s, cam) => { const [from, n] = this.part[this.far]; this.geo.setDrawRange(from, cam.isPerspectiveCamera && cam.name !== 'mirror' ? n : 0); }; this.key = ''; this.runs = []; this.k = 0; this.far = 0; this.part = [[0, 0], [0, 0]]; }
  /** Сменился набор ниток — собираем сетку заново (число ярусов, распашная). */
  lay(runs) {
    this.runs = runs; let n = 0; const ix = [], uv = []; for (const q of runs) { const m = (q.flat ? BIND : CORD).length, c = q.at.length; q.o = n; for (let i = 0; i < c; i++) for (let j = 0; j < m; j++) uv.push(j * q.r, i * .012); n += c * m; }
    // вблизи — весь профиль, издали — только его опорные точки: столбцы те же, иначе ткань проткнёт кант
    this.part = [0, 1].map((far) => { const from = ix.length; for (const q of runs) { const F = q.flat ? BIND : CORD, J = SHOWN[q.flat ? 'bind' : 'cord'][far], m = F.length, c = q.at.length, e = q.closed ? c : c - 1; for (let i = 0; i < e; i++) for (let k = 0; k < J.length - 1; k++) { const o = q.o + i * m, w = q.o + ((i + 1) % c) * m, a = o + J[k], d = o + J[k + 1], b = w + J[k], f = w + J[k + 1]; if (q.flat) ix.push(a, b, d, d, b, f); else ix.push(a, d, b, d, f, b); } } return [from, ix.length - from]; });
    this.geo.dispose(); const g = this.geo; for (const [k, s] of [['position', 3], ['normal', 3], ['tangent', 4], ['uv1', 2], ['aux', 4]]) { const a = new THREE.BufferAttribute(new Float32Array(n * s), s); if (s > 2 && k !== 'aux') a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); this[k] = a.array; } g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.boundingSphere = new THREE.Sphere(v(), 9); for (let i = 0; i < n; i++) { this.uv1[i * 2] = this.uv1[i * 2 + 1] = .5; this.aux[i * 4 + 1] = this.aux[i * 4 + 2] = this.tangent[i * 4 + 3] = 1; }
  }
  paint(fabric) { if (this.key === fabric) return; this.key = fabric; const color = pipeTone(fabric); const base = byId(FABRICS, fabric) || FABRICS[0]; this.mesh.material = this.M ? (this.M.cloth ? this.M.cloth('satin', { color, color2: base.map ? color : base.color, name: 'pipe', k: PIPE.look }) : this.M.trim('ribbon_satin', { color })) : new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: .4 }); }
  /** k — докуда кант уже добежал, 0..1; far — фигура в кадре целиком. */
  step(on, k, far = 0) {
    this.far = far ? 1 : 0; this.mesh.visible = on && k > .001 && this.runs.length > 0; if (!this.mesh.visible) return; const { position: P, normal: N, tangent: T } = this, w = PIPE.grow;
    for (const q of this.runs) {
      const S = q.surf, A = q.at, c = A.length, F = q.flat ? BIND : CORD, J = SHOWN[q.flat ? 'bind' : 'cord'][this.far], n = J.length, m = F.length, Sp = S.position, Sn = S.normal, St = S.tangent, off = q.off, cut = q.flat && S.cut ? S.cut.off : null;
      for (let i = 0, base = q.o; i < c; i++, base += m) {
        const a = A[i] * 3, l = A[i ? i - 1 : q.closed ? c - 1 : 0] * 3, e = A[i < c - 1 ? i + 1 : q.closed ? 0 : i] * 3, g = (k >= 1 ? 1 : smooth(0, w, k * (1 + w) - i / c)) * (q.fit ? q.fit[i] : 1), over = cut ? cut[A[i] % S.mu] : 0; let nx = Sn[a], ny = Sn[a + 1], nz = Sn[a + 2], x = Sp[a], y = Sp[a + 1], z = Sp[a + 2]; if (over > 0) { climb(S, A[i], over); x = UP[0]; y = UP[1]; z = UP[2]; nx = UP[3]; ny = UP[4]; nz = UP[5]; } if (off) { const d = off[i], b = A[i] * 4; x += St[b] * d; y += St[b + 1] * d; z += St[b + 2] * d; } let ax = Sp[e] - Sp[l], ay = Sp[e + 1] - Sp[l + 1], az = Sp[e + 2] - Sp[l + 2]; const al = 1 / Math.sqrt(ax * ax + ay * ay + az * az + 1e-14); ax *= al; ay *= al; az *= al; let sx, sy, sz, r = q.r * g, h = r;
        if (q.flat) { const t = a - S.mu * (over > 0 ? 5 : 2) * 3; sx = Sp[t] - x; sy = Sp[t + 1] - y; sz = Sp[t + 2] - z; const sl = 1 / Math.sqrt(sx * sx + sy * sy + sz * sz + 1e-14); sx *= sl; sy *= sl; sz *= sl; h = PIPE.thick * g; } else { sx = ay * nz - az * ny; sy = az * nx - ax * nz; sz = ax * ny - ay * nx; const sl = 1 / Math.sqrt(sx * sx + sy * sy + sz * sz + 1e-14); sx *= sl; sy *= sl; sz *= sl; }
        for (let k = 0; k < n; k++) { const j = J[k], f = F[j], b = f[0], u = f[1], p = f[2], d = f[3], o = (base + j) * 3, t = (base + j) * 4; P[o] = x + sx * b * r + nx * u * h; P[o + 1] = y + sy * b * r + ny * u * h; P[o + 2] = z + sz * b * r + nz * u * h; N[o] = sx * p + nx * d; N[o + 1] = sy * p + ny * d; N[o + 2] = sz * p + nz * d; T[t] = q.flat ? -sx : ax; T[t + 1] = q.flat ? -sy : ay; T[t + 2] = q.flat ? -sz : az; }
      }
    }
    const at = this.geo.attributes; at.position.needsUpdate = at.normal.needsUpdate = at.tangent.needsUpdate = true;
  }
  dispose() { this.geo.dispose(); this.mesh.removeFromParent(); }
}
/** Нитки по сетке поверхности: вся строка r или столбец узла c от строки a до b. */
export const rowRun = (surf, r, o) => { const at = []; for (let c = 0; c < surf.mu - (surf.closed ? 1 : 0); c++) if (surf.cols[c].side !== 1) at.push(r * surf.mu + c); return { surf, at: Int32Array.from(at), closed: surf.closed, ...o }; };
export const colRun = (surf, c, a, b, o) => { const k = surf.cols.findIndex((q) => q.c === c && !q.k && q.side !== -1), at = []; for (let r = a; r <= b; r++) at.push(r * surf.mu + k); return { surf, at: Int32Array.from(at), closed: false, ...o }; };

// ───────────────────────────── нижняя кружевная юбка ─────────────────────────────
export const PETTI = { kind: 'lace_scallop', show: .017, inside: .009, from: [.40, .60], rows: 3, color: '#fff8ee', floor: .003 };   // сколько видно под подолом и насколько спрятано внутрь, м; с какой пышности появляется
export class Petticoat {
  constructor(skirt, M) {
    this.skirt = skirt; const n = this.n = skirt.nu * 2, { rows } = PETTI, m = (n + 1) * rows, g = this.geo = new THREE.BufferGeometry(), ix = []; for (const [k, s] of [['position', 3], ['normal', 3], ['tangent', 4], ['uv', 2]]) { const a = new THREE.BufferAttribute(new Float32Array(m * s), s); if (s > 2) a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); this[k] = a.array; }
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < n; c++) { const a = r * (n + 1) + c, b = a + n + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); } g.setIndex(ix); g.boundingSphere = new THREE.Sphere(v(), 9); for (let i = 0; i < m; i++) this.tangent[i * 4 + 3] = 1;
    this.def = byId(TRIMS, PETTI.kind); this.mesh = new THREE.Mesh(g, M ? M.trim(PETTI.kind, { color: PETTI.color }) : new THREE.MeshStandardMaterial({ color: PETTI.color, side: 2 })); this.mesh.name = 'garment:petticoat'; this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.visible = false; this.k = 0;
  }
  shape(S) { this.k = smooth(PETTI.from[0], PETTI.from[1], S.full); const { n, uv } = this, C = this.skirt.cloth, rep = Math.max(1, Math.round(C.girth[C.nv - 1] / this.def.repeat)); for (let r = 0; r < PETTI.rows; r++) for (let c = 0; c <= n; c++) { const i = (r * (n + 1) + c) * 2; uv[i] = c / n * rep; uv[i + 1] = 1 - r / (PETTI.rows - 1); } this.geo.attributes.uv.needsUpdate = true; }
  /** k — насколько платье сшито: кружево выезжает из-под подола вместе со швом. tier — последний ярус: видимый край у ярусной юбки — у него, а не у самой юбки. */
  step(on, k, tier = null) {
    k *= this.k; this.mesh.visible = on && k > .01; if (!this.mesh.visible) return; const { n, position: P, normal: N, tangent: T } = this, S = tier ? tier.surf : this.skirt.surf, at0 = S.hemAt || (S.hemAt = rowRun(S, S.mv - 1).at), L = at0.length, cut = S.cut ? S.cut.off : null, SP = S.position, SN = S.normal, ST = S.tangent, w = this.def.width, W = n + 1, { rows } = PETTI;
    for (let c = 0; c <= n; c++) {   // край — по самой рисуемой ткани: кружево всегда под ней
      const f = (c % n) * L / n, a = at0[f | 0], b = at0[Math.ceil(f) % L], a3 = a * 3, b3 = b * 3, a4 = a * 4, b4 = b * 4, x = (SP[a3] + SP[b3]) * .5, y = (SP[a3 + 1] + SP[b3 + 1]) * .5, z = (SP[a3 + 2] + SP[b3 + 2]) * .5, tx = (ST[a4] + ST[b4]) * .5, ty = (ST[a4 + 1] + ST[b4 + 1]) * .5, tz = (ST[a4 + 2] + ST[b4 + 2]) * .5, nx = (SN[a3] + SN[b3]) * .5, ny = (SN[a3 + 1] + SN[b3 + 1]) * .5, nz = (SN[a3 + 2] + SN[b3 + 2]) * .5, own = Math.min(w - .005, PETTI.show * k - (cut ? (cut[a % S.mu] + cut[b % S.mu]) * .5 : 0));   // своё кружево ровное, как бы криво ни отрезали юбку
      for (let r = 0; r < rows; r++) { const i = r * W + c, j = i * 3, d = own - w * (1 - r / (rows - 1)); P[j] = x + tx * d - nx * PETTI.inside; const h = y + ty * d - ny * PETTI.inside; P[j + 1] = h < PETTI.floor ? PETTI.floor : h; P[j + 2] = z + tz * d - nz * PETTI.inside; N[j] = nx; N[j + 1] = ny; N[j + 2] = nz; T[i * 4] = tx; T[i * 4 + 1] = ty; T[i * 4 + 2] = tz; }
    }
    const at = this.geo.attributes; at.position.needsUpdate = at.normal.needsUpdate = at.tangent.needsUpdate = true;
  }
  dispose() { this.geo.dispose(); this.mesh.removeFromParent(); }
}

// ───────────────────────────── подкладка прозрачной юбки ─────────────────────────────
export const LINING = {
  step: 2, rows: 30, win: 3,                       // столбец сетки на столько столбцов физики; строк с запасом: их столько же, сколько у физики, — через редкие в твирле перескакивала волна, и подкладка вылезала наружу; ± столбцов, по которым берётся внутренняя сторона складок
  gap: .0035, top: .0010, sink: .06,               // насколько она глубже самой глубокой складки, сколько от этого у талии и на каком пути от неё набирается, м
  share: [.86, .58], below: .10, hem: .03,         // докуда: доля длины юбки — у гладкой почти до подола (край у колен читается узкой трубой), у ярусной сразу под шов первого яруса; но не выше паха + below и не ниже подола − hem, м
};
/** Непрозрачный чехол от талии до середины бедра: идёт по внутренней стороне складок, поэтому сквозь шифон видно его, а не бельё. */
export class Lining {
  constructor(skirt, make) {
    this.skirt = skirt; this.make = make; this.mats = new Map(); const n = this.n = skirt.nu / LINING.step, { rows } = LINING, W = n + 1, m = W * rows, g = this.geo = new THREE.BufferGeometry(), ix = []; for (const [k, s] of [['position', 3], ['normal', 3], ['tangent', 4], ['uv', 2], ['uv1', 2]]) { const a = new THREE.BufferAttribute(new Float32Array(m * s), s); if (s > 2) a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); this[k] = a.array; }
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < n; c++) { const a = r * W + c, b = a + W; ix.push(a, b, a + 1, a + 1, b, b + 1); } g.setIndex(ix); g.boundingSphere = new THREE.Sphere(v(), 9); for (let i = 0; i < m; i++) this.tangent[i * 4 + 3] = 1;
    this.used = rows; this.at = new Float32Array(rows); this.row = new Float32Array(skirt.nu * 3); this.mid = new Float32Array(rows * n * 3); this.dip = new Float32Array(n);
    this.mesh = new THREE.Mesh(g); this.ghost = new THREE.Mesh(g); for (const x of [this.mesh, this.ghost]) { x.name = 'garment:lining'; x.frustumCulled = false; x.receiveShadow = true; x.visible = false; }
  }
  /** Новая форма юбки: докуда идёт подкладка и развёртка. */
  shape(L, tiered) {
    const { n, uv, uv1, skirt } = this, { rows, below, hem } = LINING, share = LINING.share[tiered ? 1 : 0], H = skirt.geo.H, C = skirt.cloth, W = n + 1, last = C.nv - 1, end = Math.min((rows - 1) / last, clamp(Math.min(H - hem, Math.max(L.waist - L.crotch + below, share * H)) / H)); this.used = Math.ceil(end * last - 1e-6) + 1; this.geo.setDrawRange(0, (this.used - 1) * n * 6); for (let r = 0; r < rows; r++) { const f = this.at[r] = Math.min(end, r / last); for (let c = 0; c <= n; c++) { const i = (r * W + c) * 2; uv[i] = c / n * C.girth[0]; uv[i + 1] = f * H; uv1[i] = c / n; uv1[i + 1] = f; } } this.geo.attributes.uv.needsUpdate = this.geo.attributes.uv1.needsUpdate = true;
  }
  /** cur и old — ткань юбки и прежняя под волной: у прозрачной своя подкладка, и волна у них общая. */
  step(on, cur, old, sheer) {
    const wear = (x, m) => { x.visible = on && !!m && sheer(m); if (!x.visible) return false; const id = m.userData.fid; let a = this.mats.get(id); if (!a) this.mats.set(id, a = this.make(id)); x.material = a; const p = a.userData.u, q = m.userData.u; if (p && q) { p.wave.copy(q.wave).setW(0); if ('fade' in p && p.fade !== q.fade) p.fade = q.fade; } return true; }; const a = wear(this.mesh, cur), b = wear(this.ghost, old); if (!a && !b) return;
    const { n, used: rows, at: V, row: Q, mid: A, dip, position: P, normal: N, tangent: T } = this, { step, win, gap, top, sink } = LINING, { nu, nv, p } = this.skirt.cloth, { H } = this.skirt.geo, W = n + 1, iw = 1 / (2 * win + 1);
    // строки — те же, что у физики, и читаются прямо у неё; только последняя, у края подкладки, приходится между ними
    { const f = V[rows - 1] * (nv - 1), a = Math.min(nv - 2, f | 0), t = f - a, dn = nu * 3, s = a * dn; for (let i = 0; i < dn; i++) Q[i] = p[s + i] + (p[s + dn + i] - p[s + i]) * t; }
    for (let r = 0; r < rows; r++) { const S = r < rows - 1 ? p : Q, o = r < rows - 1 ? r * nu * 3 : 0, e = r * n * 3; for (let d = 0; d < 3; d++) { let sum = 0; for (let k = -win; k <= win; k++) sum += S[o + (k < 0 ? k + nu : k) * 3 + d]; for (let c = 0, i = e + d; c < nu; c += step, i += 3) { A[i] = sum * iw; for (let j = c; j < c + step; j++) { const x = j + win + 1, y = j - win; sum += S[o + (x >= nu ? x - nu : x) * 3 + d] - S[o + (y < 0 ? y + nu : y) * 3 + d]; } } } }
    for (let r = 0; r < rows; r++) {
      const o = r * n * 3, up = r ? o - n * 3 : o, dn = r < rows - 1 ? o + n * 3 : o, S = r < rows - 1 ? p : Q, q = r < rows - 1 ? r * nu * 3 : 0, deep = top + (gap - top) * Math.min(1, V[r] * H / sink);
      for (let c = 0; c < n; c++) {
        const i = c * 3, l = o + (c ? i - 3 : (n - 1) * 3), e = o + (c < n - 1 ? i + 3 : 0), ax = A[e] - A[l], ay = A[e + 1] - A[l + 1], az = A[e + 2] - A[l + 2]; let tx = A[dn + i] - A[up + i], ty = A[dn + i + 1] - A[up + i + 1], tz = A[dn + i + 2] - A[up + i + 2]; const tl = 1 / Math.sqrt(tx * tx + ty * ty + tz * tz + 1e-12); tx *= tl; ty *= tl; tz *= tl; let nx = ty * az - tz * ay, ny = tz * ax - tx * az, nz = tx * ay - ty * ax; const nl = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + 1e-12); nx *= nl; ny *= nl; nz *= nl;
        const x = A[o + i], y = A[o + i + 1], z = A[o + i + 2], c0 = c * step; let m = 0; for (let k = -win; k <= win; k++) { const w = c0 + k, j = q + (w < 0 ? w + nu : w >= nu ? w - nu : w) * 3, d = (S[j] - x) * nx + (S[j + 1] - y) * ny + (S[j + 2] - z) * nz; if (d < m) m = d; } dip[c] = m; const j = r * W + c; N[j * 3] = nx; N[j * 3 + 1] = ny; N[j * 3 + 2] = nz; T[j * 4] = tx; T[j * 4 + 1] = ty; T[j * 4 + 2] = tz;
      }
      for (let c = 0; c < n; c++) { const j = (r * W + c) * 3, i = o + c * 3, d = (dip[c ? c - 1 : n - 1] + 2 * dip[c] + dip[c < n - 1 ? c + 1 : 0]) / 4 - deep; P[j] = A[i] + N[j] * d; P[j + 1] = A[i + 1] + N[j + 1] * d; P[j + 2] = A[i + 2] + N[j + 2] * d; }
      const a = r * W, b = a + n; for (let d = 0; d < 3; d++) { P[b * 3 + d] = P[a * 3 + d]; N[b * 3 + d] = N[a * 3 + d]; T[b * 4 + d] = T[a * 4 + d]; }
    }
    const at = this.geo.attributes; at.position.needsUpdate = at.normal.needsUpdate = at.tangent.needsUpdate = true;
  }
  dispose() { this.geo.dispose(); for (const m of this.mats.values()) m.dispose(); this.mesh.removeFromParent(); this.ghost.removeFromParent(); }
}
