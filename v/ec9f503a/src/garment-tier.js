// garment-tier.js — оборки. Tier — ярус вокруг юбки, Frill — оборка по краю распашной. Своей физики нет: оборка берёт готовую
// поверхность под собой, отходит от неё собранным воланом, к свободному краю идёт крупной волной и чуть запаздывает за движением.
import { TAU, clamp, lerp, smooth, damp, mulberry32 } from './util.js';
import { Surface } from './garment-surface.js';
import { tiersOf } from './garment-form.js';
import { HAND } from './garment-stitch.js';
import { PIPE } from './garment-pipe.js';

export const TIER = {
  over: .055, join: .02,                           // нахлёст на следующий ярус; сколько самой юбки остаётся под швом первого (доля длины): длиннее — её глубокие складки проткнут ярус зубцами
  tuck: .15, tuckMax: .55,                         // нижние ярусы начинаются выше своего шва — гладкой полосой под верхней оборкой: взлетела — под ней ткань, а не пустота. Доля длины юбки и предел: доля верхнего яруса
  smooth: [3, 9], low: [.22, .05],                 // ярус идёт по сглаженной юбке: ±столбцов её физической сетки, чужие складки не повторяет; у пола, где юбка мнётся, — шире; на какой высоте, м
  foot: .30, slope: [.34, .40], calm: 3,           // ниже этого, м, опора оборок обходит туфлю не шаром, а скатом: насколько сдвиг убывает на метр ткани по кругу и вверх; ±столбцов сглаживания ската
  nv: 8, even: 5, waves: 15, more: 3,              // строк в ярусе; строка, на которой рисунок ткани один к одному; крупных волн вокруг у верхнего и сколько добавляет каждый следующий
  lift: .040, step: .008, amp: .036, side: .50,    // отход края от юбки, прибавка верхним, высота волны (м), завал гребня вбок — волан нависает
  hem: .040, pucker: .0045,                        // гребень волны свисает ниже впадины на столько; мелкая сборка у шва, м
  level: .22, rest: .55,                           // на пологой юбке объём уходит вбок, а не вверх: доля подъёма; сколько пышности гаснет у ткани, лёгшей на пол
  lag: .032, lagMax: .05, above: .008,             // запаздывание: с, м; верхняя оборка над нижней, м: край отстаёт и без этого ушёл бы под неё
  fly: .16, ripple: .016,                          // твирл: насколько край отлетает (доля высоты яруса) и бегущая по нему волна, м
  under: .74, hide: [-.010, .050],                 // сколько пышности гаснет под распашной; где это начинается и кончается, м выше края её нижней оборки
  shade: { deep: .30, reach: .070, seam: [.70, .060] },   // тень оборки на том, что под ней: насколько темно у края и как далеко тянется, м; юбка над первым швом: у самого шва и на каком расстоянии от него уже светло
};

const SKIN = .006;   // оборка над туфлей, м

/** Волны вдоль края: ширины и высоты от сида. at — границы 0..1, amp — высота каждой. closed — последняя переходит в первую. */
export function flutes(n, seed, jit = 1) { const r = mulberry32(seed), w = [], at = [0]; let sum = 0; for (let k = 0; k < n; k++) { w[k] = 1 + (r() - .5) * jit; sum += w[k]; } for (let k = 0; k < n; k++) at[k + 1] = at[k] + w[k] / sum; return { n, at, amp: w.map((x) => (.40 + .62 * x) * (1 + (r() - .5) * .8)) }; }
/** Фаза и высота волны в точке u: пишет [фаза, высота]. */
function flute(F, u, k0, out) { let k = k0; while (k < F.n - 1 && F.at[k + 1] <= u) k++; const x = clamp((u - F.at[k]) / (F.at[k + 1] - F.at[k])), g = x * x * (3 - 2 * x); out[0] = x * TAU; out[1] = lerp(F.amp[k], F.amp[(k + 1) % F.n], g); return k; }

/** Скат: где нога толкает юбку у пола, оборки ложатся на неё широко — сдвиг расходится по кругу и вверх. Считается раз в кадр на точках самой юбки, поэтому у всех ярусов общий. */
export class Slope {
  constructor(base) { const { nu, nv } = base; this.base = base; this.D = new Float32Array(nu * nv * 3); this.R = base.surf.floats(nu * 3); this.Q = new Float32Array(nu * 3); this.E = new Float32Array(nu); this.from = nv; }
  step() {
    const { base, D, R, Q, E } = this, { nu, nv, sup, local, cloth: { p: P } } = base, w3 = nu * 3, old = this.from, side = TIER.slope[0] * TAU * .4 / nu, W = TIER.calm, iw = 1 / (2 * W + 1); this.from = nv; let live = false;
    if (sup.legsOn) for (let r = nv - 1; r > 0; r--) {
      const o = r * w3, y = local[o + 1], own = y < TIER.foot; if (!own && !live) break; let top = 0; const up = live ? TIER.slope[1] * Math.max(0, y - local[o + w3 + 1]) : 9;
      if (own) { const w = Math.round(lerp(...TIER.smooth, smooth(...TIER.low, y))), k = 1 / (2 * w + 1); for (let d = 0; d < 3; d++) { let m = 0; for (let c = -w; c <= w; c++) m += P[o + (c < 0 ? c + nu : c) * 3 + d]; for (let c = 0; c < nu; c++) { Q[c * 3 + d] = R[c * 3 + d] = m * k; const x = c + w + 1, z = c - w; m += P[o + (x >= nu ? x - nu : x) * 3 + d] - P[o + (z < 0 ? z + nu : z) * 3 + d]; } } sup.clearLegs(R, 0, nu); }
      for (let c = 0, i = 0; c < nu; c++, i += 3) {
        let x = 0, z = 0, m = 0; if (own) { x = R[i] - Q[i]; z = R[i + 2] - Q[i + 2]; m = Math.sqrt(x * x + z * z); }
        if (live) { const a = D[o + w3 + i], b = D[o + w3 + i + 2], l = Math.sqrt(a * a + b * b); if (l - up > m) { const k = (l - up) / l; x = a * k; z = b * k; m = l - up; } }
        R[i] = x; R[i + 2] = z; E[c] = m; if (m > top) top = m;
      }
      if (top < 1e-4) { live = false; if (!own) break; D.fill(0, o, o + w3); this.from = r; continue; }
      for (let c = 0, a = nu - 1; c < nu * 2; c++) { const j = c % nu, m = E[a] - side; if (m > E[j]) { const k = m / E[a]; R[j * 3] = R[a * 3] * k; R[j * 3 + 2] = R[a * 3 + 2] * k; E[j] = m; } a = j; }
      for (let c = nu * 2 - 1, a = 0; c >= 0; c--) { const j = c % nu, m = E[a] - side; if (m > E[j]) { const k = m / E[a]; R[j * 3] = R[a * 3] * k; R[j * 3 + 2] = R[a * 3 + 2] * k; E[j] = m; } a = j; }
      for (let d = 0; d < 3; d += 2) { let m = 0; for (let c = -W; c <= W; c++) m += R[(c < 0 ? c + nu : c) * 3 + d]; for (let c = 0; c < nu; c++) { D[o + c * 3 + d] = m * iw; const x = c + W + 1, z = c - W; m += R[(x >= nu ? x - nu : x) * 3 + d] - R[(z < 0 ? z + nu : z) * 3 + d]; } }
      live = true; this.from = r;
    }
    if (old < this.from) D.fill(0, old * w3, this.from * w3);
  }
  /** Прибавить скат к строке яруса: r — строка юбки, t — доля до следующей; столбцов у яруса вдвое больше. */
  add(R, o, r, t) {
    const { nu, nv } = this.base; if (r + 1 < this.from) return; const { D } = this, a = r * nu * 3, dn = r < nv - 1 ? nu * 3 : 0; let px = 0, pz = 0;
    for (let c = 0; c <= nu; c++) { const i = a + (c < nu ? c : 0) * 3, x = D[i] + (D[i + dn] - D[i]) * t, z = D[i + 2] + (D[i + dn + 2] - D[i + 2]) * t; if (c < nu) { const k = o + c * 6; R[k] += x; R[k + 2] += z; } if (c) { const k = o + c * 6 - 3; R[k] += (px + x) * .5; R[k + 2] += (pz + z) * .5; } px = x; pz = z; }
  }
}

export class Tier {
  constructor(skirt, i, slope) {
    const top = i ? 1 : 0; this.slope = slope; this.i = i; this.base = skirt; this.nu = skirt.nu * 2; this.nv = TIER.nv + top; this.even = TIER.even + top; this.top = top; const { nu, nv } = this, n = nu * nv; this.T = new Float32Array(nv); this.soft = new Uint8Array(nv); this.low = new Uint8Array(nv);   // T — место строки: 0 — шов, 1 — край, меньше нуля — полоса под верхней оборкой
    this.surf = new Surface({ nu, nv, su: 1, sv: 2, seams: [nu >> 1] }); this.surf.top = top; this.X1 = new Float32Array((nu + 1) * nv); this.loose = new Float32Array(nv); this.p = this.surf.points(); this.was = new Float32Array(n * 3); this.s = new Float32Array(n * 3); this.off = new Float32Array(n * 4); this.fresh = true; this.on = false; this.flying = 0; this.time = 0; const m = (nu + 1) * nv; this.X = new Float32Array(m); this.Y = new Float32Array(m); this.G = new Float32Array(m); this.E = new Float32Array(m); this.H = new Float32Array(m); this.left = new Float32Array(nv); this.ra = new Int32Array(nv); this.rt = new Float32Array(nv); this.ring = this.surf.floats(n * 3); this.tmp = new Float32Array(skirt.nu); this.long = new Float32Array(nu + 1);
  }
  /** low — высота нижнего края распашной по кругу (Frill.line) или null: под ней ярусы прижаты и не пробивают её насквозь. cut(u) — волна неровного реза, м: достаётся нижнему ярусу, он и есть подол. */
  shape(S, seed, low = null, cut = null) {
    const list = tiersOf(S), n = list.length; if (!this.on) this.fresh = true; this.on = this.i < n; if (!this.on) return; const { nu, nv, base, off, X, Y, G, E, H, left, i, T, top, even } = this, a = list[i], b = i < n - 1 ? list[i + 1] + TIER.over * (S.over ? .6 : 1) : 1.0, C = base.cloth, L = C.th[(C.nv - 1) * C.nu], few = base.P.flute || 1, W = this.wavesOf(seed, few); this.v0 = a; this.v1 = b; for (let q = 0; q < nv; q++) T[q] = q < top ? -Math.min(TIER.tuck, (a - list[i - 1]) * TIER.tuckMax) / (b - a) : (q - top) / (nv - 1 - top);
    const len = this.len = (b - a) * L, big = lerp(.62, 1.2, S.full) * clamp(len / .30, .55, 1.15), A = TIER.amp * big * few ** -.5, lift = (TIER.lift + TIER.step * (n - 1 - i)) * big;
    for (let q = 0; q < nv; q++) {
      const v = a + (b - a) * T[q], t = Math.max(0, T[q]), f = v * (C.nv - 1), ra = Math.min(C.nv - 2, f | 0); this.ra[q] = ra; this.rt[q] = f - ra; { const y = base.local[Math.round(f) * C.nu * 3 + 1]; this.soft[q] = Math.round(lerp(...TIER.smooth, smooth(...TIER.low, y))); this.low[q] = y < TIER.foot ? 1 : 0; } const open = smooth(-.10, .95, t), rise = lift * (.60 * t ** .75 + .40 * t * t), small = TIER.pucker * (1 - t) ** 1.6 * smooth(0, .12, t), o1 = 2 * A * open, o2 = A * TIER.side * open, o3 = TIER.hem * t * t, y0 = Math.min(C.nv - 1, Math.round(f)) * C.nu;
      for (let c = 0, j = q * nu * 4; c < nu; c++, j += 4) {
        const k = c * 6, am = W[k + 1], w = W[k + 2]; let hid = 1; if (low) { const l = low[(c / nu * low.length) | 0]; hid = 1 - TIER.under * smooth(l + TIER.hide[0], l + TIER.hide[1], base.local[(y0 + (c >> 1)) * 3 + 1]); }
        off[j] = .004 + (rise + o1 * am * w + small * W[k + 3]) * hid; off[j + 1] = o2 * am * W[k + 4] * hid; off[j + 2] = -o3 * am * (w - .35) + .007 * t * W[k + 5]; off[j + 3] = W[k];
      }
    }
    this.wide = this.hemArc(base.local, nv - 1)[nu]; const { X1 } = this;   // рисунок ткани один к одному на строке even: выше его ужимает сборка, ниже чуть растягивает волна
    { const g = this.hemArc(base.local, even); for (let q = 0; q < nv; q++) X.set(g, q * (nu + 1)); } { const g = this.hemArc(this.openRing(even), even); for (let q = 0; q < nv; q++) X1.set(g, q * (nu + 1)); }
    for (let q = 0; q < nv; q++) { const t = T[q], o = q * (nu + 1); left[q] = (1 - t) * len; for (let c = 0; c <= nu; c++) { Y[o + c] = t * len + i * .31; G[o + c] = smooth(.34, 0, t) * .95; E[o + c] = Math.abs(t) * len + .004; H[o + c] = left[q]; } }
    this.surf.setUV1(null, Array.from(T, (t) => a + (b - a) * t)); this.surf.cutEdge(i === n - 1 ? cut : null, left, HAND.reach); this.surf.paint({ X, X1, Y, gather: G, edge: E, hem: H, layer: 1, center: { n: 2, cell: this.gore = this.gore || this.surf.gores((f) => (f >= nu / 2 ? 1 : 0)), of: (k, r, Z) => (k ? Z[nu] : 0) } });   // счёт — от середины переда в обе стороны, рисунок сходится на спине
    this.fresh = this.fresh || 1;
  }
  /** Волны по кругу, одни на сид и густоту: [фаза, высота, гребень 0..1, мелкая сборка, завал, качание низа] на столбец. */
  wavesOf(seed, few) {
    const key = seed + ':' + few; if (this.waveKey === key) return this.wave; this.waveKey = key; const { nu, i } = this, W = this.wave || (this.wave = new Float64Array(nu * 6)), F = flutes(Math.round((TIER.waves + i * TIER.more) * few), seed * 31 + i * 7 + 3), r = mulberry32(seed * 13 + i), p1 = r() * TAU, p2 = r() * TAU, q = [0, 0];
    for (let c = 0, k = 0; c < nu; c++) { const u = c / nu, o = c * 6; k = flute(F, u, k, q); const [ph, am] = q; W[o] = ph; W[o + 1] = am; W[o + 2] = (1 - Math.cos(ph)) / 2; W[o + 3] = Math.cos(ph * 3 + Math.sin(u * 5 * TAU + p1) * 1.3); W[o + 4] = Math.sin(ph * 2); W[o + 5] = Math.sin(u * 3 * TAU + p2); } return W;
  }
  /** Строка q юбки P, сглаженная: скользящее среднее вдоль строки физической сетки, между столбцами — середина по четырём соседям. */
  ringRow(P, q, R) {
    const { nu, ra, rt, tmp: T } = this, bu = this.base.nu, w = this.soft[q], iw = 1 / (2 * w + 1), a = ra[q] * bu * 3, dn = bu * 3, t = rt[q], o = q * nu * 3, own = this.top ? 0 : q === 0 ? 1 : q === 1 ? .55 : q === 2 ? .2 : 0;
    for (let d = 0; d < 3; d++) { for (let c = 0, i = a + d; c < bu; c++, i += 3) T[c] = P[i] + (P[i + dn] - P[i]) * t; let sum = 0; for (let c = -w; c <= w; c++) sum += T[c < 0 ? c + bu : c]; for (let c = 0, i = o + d; c < bu; c++, i += 6) { R[i] = sum * iw + (T[c] - sum * iw) * own; const x = c + w + 1, y = c - w; sum += T[x >= bu ? x - bu : x] - T[y < 0 ? y + bu : y]; } for (let c = 0, i = o + d; c < bu; c++, i += 6) { const l = c ? i - 6 : i + (bu - 1) * 6, e = c < bu - 1 ? i + 6 : o + d, e2 = c < bu - 2 ? i + 12 : i + 12 - bu * 6; R[i + 3] = (R[i] + R[e]) * .5625 - (R[l] + R[e2]) * .0625; } }
  }
  /** Юбка под строкой q, раскрытая из сборки: складок нет, столбцы стоят по кругу каждый на своём месте. */
  openRing(q) { const { base } = this, C = base.cloth, bu = base.nu, P = this.disc || (this.disc = new Float32Array(bu * C.nv * 3)); for (let r = this.ra[q]; r <= this.ra[q] + 1; r++) { const g = C.girth[r], R = g * base.room[r] / TAU; for (let c = 0, s = 0; c < bu; c++) { const i = (r * bu + c) * 3, a = s / g * TAU; P[i] = Math.sin(a) * R; P[i + 2] = Math.cos(a) * R; s += Math.sqrt(C.lu[r * bu + c]); } } return P; }
  /** Строка q в позе покоя P: сколько метров ткани от начала круга до каждого столбца. */
  hemArc(P, q) {
    const { nu, off, ring: R, long: S } = this, o = q * nu * 3; this.ringRow(P, q, R); let px = 0, py = 0, pz = 0; S[0] = 0;
    for (let k = 0; k <= nu; k++) { const c = k % nu, i = o + c * 3, e = o + (c + 1) % nu * 3, l = o + (c + nu - 1) % nu * 3, j = (q * nu + c) * 4; let ax = R[e] - R[l], az = R[e + 2] - R[l + 2]; const al = 1 / Math.sqrt(ax * ax + az * az + 1e-12); ax *= al; az *= al; const x = R[i] - az * off[j] + ax * off[j + 1], y = R[i + 1] + off[j + 2], z = R[i + 2] + ax * off[j] + az * off[j + 1]; if (k) S[k] = S[k - 1] + Math.sqrt((x - px) ** 2 + (y - py) ** 2 + (z - pz) ** 2); px = x; py = y; pz = z; } return S;
  }
  /** Верхняя оборка всегда поверх нижней: столбцы у них общие, место строки на нижней — по доле юбки. Нижние ярусы считаются раньше верхних. */
  above(B) {
    const { nu, nv, p, T, v0, v1 } = this, P = B.p, t0 = B.T[0], n = B.nv - 1, row = nu * 3;
    for (let q = 1; q < nv; q++) {
      const t = (v0 + (v1 - v0) * T[q] - B.v0) / (B.v1 - B.v0); if (t < t0 || t > 1) continue; const f = t < 0 ? 1 - t / t0 : B.top + t * (n - B.top), r = Math.min(n - 1, f | 0), h = f - r, a = r * row, b = a + row, o = q * row;
      for (let c = 0; c < nu; c++) {
        const j = c * 3, l = (c ? c - 1 : nu - 1) * 3, e = (c < nu - 1 ? c + 1 : 0) * 3, i = o + j, A = a + j, D = b + j, tx = P[D] - P[A], ty = P[D + 1] - P[A + 1], tz = P[D + 2] - P[A + 2], ax = P[b + e] - P[b + l], ay = P[b + e + 1] - P[b + l + 1], az = P[b + e + 2] - P[b + l + 2], nx = ty * az - tz * ay, ny = tz * ax - tx * az, nz = tx * ay - ty * ax, w = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + 1e-14);
        const k = TIER.above - ((p[i] - P[A] - tx * h) * nx + (p[i + 1] - P[A + 1] - ty * h) * ny + (p[i + 2] - P[A + 2] - tz * h) * nz) * w; if (k > 0) { const m = Math.min(k, .06) * w; p[i] += nx * m; p[i + 1] += ny * m; p[i + 2] += nz * m; }
      }
    }
  }
  step(dt) {
    if (!this.on) return; const { nu, nv, off, p, was, s, ra, rt, len } = this, P = this.base.cloth.p, bu = this.base.nu, kv = 1 - Math.exp(-14 * dt), vk = dt > 1e-4 ? TIER.lag / dt : 0, M2 = TIER.lagMax * TIER.lagMax, R = this.ring, anew = this.fresh;   // anew: 1 — сменилась форма: это не движение, отставать не от чего; true — ткань легла заново
    this.time = (this.time + dt) % 100; const spin = this.base.spinW, fly = this.flying = damp(this.flying, smooth(1.2, 7, Math.abs(spin)), 3.2, dt), run = this.time * 6.5 * (spin < 0 ? -1 : 1);
    { const L = this.base.loose, a = ra[this.even]; this.surf.spread(this.loose.fill(lerp(L[a], L[a + 1], rt[this.even]))); }
    for (let q = 0; q < nv; q++) { this.ringRow(P, q, R); this.slope.add(R, q * nu * 3, ra[q], rt[q]); if (this.low[q]) this.base.sup.clearLegs(R, q * nu, nu); }
    for (let q = 0; q < nv; q++) { const f = Math.max(0, this.T[q]), o = q * nu * 3, up = q ? o - nu * 3 : o, dn = q < nv - 1 ? o + nu * 3 : o, away = fly * TIER.fly * len * f * f, rp = fly * TIER.ripple * f; for (let c = 0; c < nu; c++) {
      const i = o + c * 3, e = o + (c + 1 < nu ? c + 1 : 0) * 3, l = o + (c ? c - 1 : nu - 1) * 3, U = up + c * 3, D = dn + c * 3; let ax = R[e] - R[l], ay = R[e + 1] - R[l + 1], az = R[e + 2] - R[l + 2]; const al = 1 / Math.sqrt(ax * ax + ay * ay + az * az + 1e-12); ax *= al; ay *= al; az *= al; let tx = R[D] - R[U], ty = R[D + 1] - R[U + 1], tz = R[D + 2] - R[U + 2]; const tl = 1 / Math.sqrt(tx * tx + ty * ty + tz * tz + 1e-12); tx *= tl; ty *= tl; tz *= tl; let nx = ty * az - tz * ay, ny = tz * ax - tx * az, nz = tx * ay - ty * ax; const nl = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + 1e-12); nx *= nl; ny *= nl; nz *= nl;
      const hy = ny > 0 ? ny * TIER.level : ny, hl = 1 / Math.sqrt(nx * nx + hy * hy + nz * nz + 1e-12); const j = (q * nu + c) * 4, d0 = (off[j] + away + (rp > 1e-4 ? rp * (1 + Math.sin(off[j + 3] * .5 + c * .11 - run)) : 0)) * (ny > .8 ? 1 - TIER.rest * smooth(.8, .99, ny) : 1), ed = off[j + 1], dv = -off[j + 2], x = R[i] + nx * hl * d0 + ax * ed + tx * dv, y = R[i + 1] + hy * hl * d0 + ay * ed + ty * dv, z = R[i + 2] + nz * hl * d0 + az * ed + tz * dv; if (anew) { was[i] = x; was[i + 1] = y; was[i + 2] = z; if (anew === true) s[i] = s[i + 1] = s[i + 2] = 0; }
      let lx = (was[i] - x) * vk * f, ly = (was[i + 1] - y) * vk * f, lz = (was[i + 2] - z) * vk * f; const m = lx * lx + ly * ly + lz * lz; if (m > M2) { const k = TIER.lagMax / Math.sqrt(m); lx *= k; ly *= k; lz *= k; } s[i] += (lx - s[i]) * kv; s[i + 1] += (ly - s[i + 1]) * kv; s[i + 2] += (lz - s[i + 2]) * kv; was[i] = x; was[i + 1] = y; was[i + 2] = z;
      const inn = s[i] * nx + s[i + 1] * ny + s[i + 2] * nz, k = inn < -d0 * .6 ? -inn - d0 * .6 : 0; p[i] = x + s[i] + nx * k; const yy = y + s[i + 1] + ny * k; p[i + 1] = yy < .004 ? .004 : yy; p[i + 2] = z + s[i + 2] + nz * k;   // внутрь юбки оборка не уходит
    } }
    for (let q = 0; q < nv; q++) if (this.low[q]) this.base.sup.clearLegs(p, q * nu, nu, SKIN);   // край запаздывает, а носок быстрый
    if (this.next && this.next.on) this.above(this.next);
    this.fresh = false; const F = this.surf; F.occlude(p, 6, .055); F.update(p); let a = 0; while (a < nv && !this.low[a]) a++; a = Math.max(0, a - 1) * F.sv; this.base.sup.clearLegs(F.position, a * F.mu, (F.mv - a) * F.mu, SKIN * .6);   // и между точками — тоже мимо туфли
  }
}

/** Сама юбка над первым швом v ни под чем не лежит: светлая, лишь у шва чуть глубже. */
export function shadeSeam(surf, len, v) { const { nv, sv, vRow, nu } = surf, [k, d] = TIER.shade.seam; for (let r = 0; r < nv; r++) surf.dim.fill(v < 1 ? lerp(k, 1, smooth(0, d, (v - vRow[r * sv]) * len)) : 1, r * nu, (r + 1) * nu); }
/** Тень оборок на детали: len — длина юбки, hems — где над деталью кончаются края оборок (доли юбки, как и её собственные строки). */
export function shadeUnder(surf, len, hems) { const { nv, sv, vRow } = surf, D = surf.dim, S = TIER.shade; for (let r = 0; r < nv; r++) { const v = vRow[r * sv]; let k = 1; for (const h of hems) { const d = (v - h) * len; k *= d < 0 ? lerp(S.deep, .62, smooth(0, -.14, d)) : lerp(S.deep, 1, smooth(-.01, S.reach, d)); } D.fill(k, r * surf.nu, (r + 1) * surf.nu); } }

// ───────────────────────────── оборка по краю распашной ─────────────────────────────
export const FRILL = {
  nu: 240, nv: 6, soft: 3, turn: 14,               // столбцов вдоль кромки, строк, проходов сглаживания кромки; то же для её поворота у плотной ткани — тугая оборка не ломается языками
  layers: [                                        // верхняя короче, нижняя выглядывает из-под неё; w — ширина, up — где пришита выше кромки, gap и lift — отход у шва и у края, м; seam — притачана с изнанки: первая строка идёт по складкам самого полотнища на столько под ним, м; gather — сборка в материале: у нижней видна полоска в 8 мм, густая идёт на ней зубцами
    { w: .150, up: .004, seam: .003, gap: .009, lift: .034, amp: .025, waves: 27, gather: .45, seed: 5 },
    { w: .255, up: .012, seam: .007, gap: .004, lift: .022, amp: .026, waves: 23, gather: .22, seed: 11 },
  ],
  meet: .94,                                       // оборки двух полотнищ сходятся спереди, но не заходят друг в друга: доля половины раствора
  taper: .72, bend: .75, from: 0, free: .030, root: [.16, .70], pleat: .002,   // путь от талии, на котором оборка набирает ширину, м; сколько ткани добавляет поворот кромки (доля ширины на радиан); на сколько ниже талии начинается; сколько ширины должно выглянуть из-под полотнища, чтобы оборка отошла от него целиком, м; у начала она прижата: на каком пути отходит в полную силу и с какой доли начинает; высота сборки у шва, м, — только наружу
  // две повадки: внизу полотнища оборка висит глубокими складками, вдоль бокового края лежит мягкой волной поперёк кромки и нигде не заворачивается
  slant: [.30, .80],                               // насколько отвесна кромка: до первого числа — «низ», от второго — «бок»
  fall: [1.35, .55], amp: [1, .66], side: [.50, .16], hem: [.13, .070],   // вес против «поперёк кромки»; высота волны; завал гребня вбок; насколько гребень длиннее впадины
  bed: 5, seek: [10, 4.5], every: 4, ease: 4, rim: 1.6,   // ложе — нижняя юбка, сглаженная на ±столбцов; место под точкой ищем не дальше чем за столько столбцов и строк, считаем через столько столбцов оборки; вывод наружу сглажен на ±столбцов оборки и гаснет за столько строк до подола
  fly: .18, skin: .012, over: .006,                            // какую часть веса снимает твирл; слой над нижней юбкой и верхняя оборка над нижней, м
  floor: .012, rest: .45, out: .35,                // у шлейфа кромка сама лежит на полу и висеть оборке некуда — она стелется наружу: на какой высоте ложится край, м; сколько волны остаётся; насколько тянется поперёк кромки
  shade: { deep: .42, reach: .080 },
};

/** Ложе оборок распашной: нижняя юбка без собственных складок и высота её гребней над этой гладкой формой. Оборка лежит на нём ровно, а не повторяет чужие складки зигзагом. */
export class Bed {
  constructor(base, slope) { const n = base.nu * base.nv; this.base = base; this.slope = slope; this.P = new Float32Array(n * 3); this.N = new Float32Array(n * 3); this.rise = new Float32Array(n); }
  flat(src) {
    const { P } = this, { nu, nv } = this.base, w = FRILL.bed, k = 1 / (2 * w + 1); for (let r = 0; r < nv; r++) { const o = r * nu * 3; for (let d = o; d < o + 3; d++) { let m = 0; for (let c = -w; c <= w; c++) m += src[d + (c < 0 ? c + nu : c) * 3]; for (let c = 0; c < nu; c++) { P[d + c * 3] = m * k; const x = c + w + 1, z = c - w; m += src[d + (x >= nu ? x - nu : x) * 3] - src[d + (z < 0 ? z + nu : z) * 3]; } } }
  }
  shape() { const { base, P, rise } = this, { nu, nv, local: B, ridge } = base; this.flat(B); for (let r = 0; r < nv; r++) { const z0 = base.axis(B[r * nu * 3 + 1]); for (let c = 0; c < nu; c++) { const k = r * nu + c, i = k * 3; rise[k] = Math.max(0, Math.hypot(B[i], B[i + 2] - z0) + ridge[k] - Math.hypot(P[i], P[i + 2] - z0)); } } }
  step() {
    const { base, slope, P, N } = this, { nu, nv } = base, w3 = nu * 3; this.flat(base.cloth.p); for (let i = slope.from * w3; i < P.length; i++) P[i] += slope.D[i];
    for (let r = 0; r < nv; r++) { const o = r * w3, up = r ? -w3 : 0, dn = r < nv - 1 ? w3 : 0; for (let c = 0, i = o; c < nu; c++, i += 3) { const e = c < nu - 1 ? i + 3 : o, w = c ? i - 3 : o + w3 - 3, s = i + dn, u = i + up, ax = P[e] - P[w], ay = P[e + 1] - P[w + 1], az = P[e + 2] - P[w + 2], bx = P[s] - P[u], by = P[s + 1] - P[u + 1], bz = P[s + 2] - P[u + 2], x = by * az - bz * ay, y = bz * ax - bx * az, z = bx * ay - by * ax, l = 1 / Math.sqrt(x * x + y * y + z * z + 1e-14); N[i] = x * l; N[i + 1] = y * l; N[i + 2] = z * l; } }
  }
}

export class Frill {
  constructor(over, skirt, k, bed) {
    this.bed = bed;
    const { nu, nv } = FRILL, n = nu * nv, M = 2 * over.nv + over.nu - 2; this.over = over; this.base = skirt; this.def = FRILL.layers[k]; this.nu = nu; this.nv = nv; this.surf = new Surface({ nu, nv, su: 2, sv: 2, closed: false }); this.fall = new Float32Array(nu); this.p = this.surf.points(); this.was = new Float32Array(n * 3); this.s = new Float32Array(n * 3); this.off = new Float32Array(n * 3); this.fresh = true; this.fly = 0;
    // кромка полотнища: узлы сетки сверху вниз по левому краю, по низу и вверх по правому; рядом — сосед внутрь, от него считается «наружу»
    const e = this.edge = new Int32Array(M), g = this.inner = new Int32Array(M), a = over.nu, b = over.nv; let i = 0; for (let r = 0; r < b; r++, i++) { e[i] = r * a; g[i] = r * a + 3; } for (let c = 1; c < a - 1; c++, i++) { e[i] = (b - 1) * a + c; g[i] = (b - 3) * a + c; } for (let r = b - 1; r >= 0; r--, i++) { e[i] = r * a + a - 1; g[i] = r * a + a - 4; }
    this.M = M; this.P = new Float32Array(M * 3); this.R = new Float32Array(M * 3); this.D = new Float32Array(M * 3); this.tmp = new Float32Array(M * 3); this.at = new Int32Array(nu); this.fr = new Float32Array(nu); this.w = new Float32Array(nu); this.free = new Float32Array(nu); this.fit = new Float32Array(this.surf.mu); this.lie = new Float32Array(nu); this.mu = new Float32Array(n); this.mv = new Float32Array(n); this.need = new Float32Array(n); { const m = Math.ceil((nu - 1) / FRILL.every) + 1; this.cu = new Float32Array(m); this.cv = new Float32Array(m); } this.push = new Float32Array(nu * 3); this.X = new Float32Array(n); this.Y = new Float32Array(n); this.G = new Float32Array(n); this.E = new Float32Array(n); this.H = new Float32Array(n); this.left = new Float32Array(nv);
    // внутрь полотнища в его же долях: у боков — поперёк, у низа — вверх, на скруглении — наискось
    this.inU = new Float32Array(M); this.inV = new Float32Array(M); for (let k = 0; k < M; k++) { let x = 0, y = 0; for (let j = -5; j <= 5; j++) { const q = clamp(k + j, 0, M - 1), left = q < b, right = q >= b + a - 2; if (left) x++; else if (right) x--; else y++; } const l = Math.hypot(x, y) || 1; this.inU[k] = x / l; this.inV[k] = -y / l; }
  }
  /** Место в d метрах от кромки: + по верхней оборке наружу, − по полотнищу внутрь. t — доля пути вдоль кромки. */
  spot(t, d, out) {
    t = clamp(t); const { nu, w, M, arc, len, def, over, edge } = this; if (d > -def.up) { const f = t * (nu - 1), c = Math.min(nu - 2, f | 0); this.surf.locate(t, (d + def.up) / lerp(w[c], w[c + 1], f - c), out); out.surf = this.surf; return out; }
    const s = t * len; let a = 0, b = M - 1; while (b - a > 1) { const m = (a + b) >> 1; if (arc[m] <= s) a = m; else b = m; } const f = clamp((s - arc[a]) / Math.max(1e-6, arc[b] - arc[a])), on = over.nu, C = over.cloth, at = (k) => { const e = edge[k], r = (e / on) | 0, c = e % on; return [c / (on - 1) - d * this.inU[k] / Math.max(.05, C.girth[r]), r / (over.nv - 1) - d * this.inV[k] / Math.max(.05, C.th[(C.nv - 1) * on + c])]; }, A = at(a), B = at(b); over.surf.locate(lerp(A[0], B[0], f), lerp(A[1], B[1], f), out); out.surf = over.surf; return out;
  }
  /** Сколько оборки видно из-под полотнища в доле пути t, м. */
  wide(t) { const { nu, w, def } = this, f = clamp(t) * (nu - 1), c = Math.min(nu - 2, f | 0); return Math.max(0, lerp(w[c], w[c + 1], f - c) - def.up); }
  /** Кромка в точках сетки q (мир или покой): положение и направление наружу, сглаженные вдоль. */
  rim(q) {
    const { M, edge, inner, P, D, tmp } = this; for (let k = 0; k < M; k++) { const a = edge[k] * 3, b = inner[k] * 3, o = k * 3; let x = q[a] - q[b], y = q[a + 1] - q[b + 1], z = q[a + 2] - q[b + 2]; const l = 1 / Math.sqrt(x * x + y * y + z * z + 1e-12); P[o] = q[a]; P[o + 1] = q[a + 1]; P[o + 2] = q[a + 2]; D[o] = x * l; D[o + 1] = y * l; D[o + 2] = z * l; } this.R.set(P);
    const e = (M - 1) * 3, turn = this.over.P.iron ? FRILL.turn : FRILL.soft; for (let s = 0; s < turn; s++) for (const A of s < FRILL.soft ? [P, D] : [D]) { for (let i = 3; i < e; i++) tmp[i] = (A[i - 3] + 2 * A[i] + A[i + 3]) * .25; for (let i = 3; i < e; i++) A[i] = tmp[i]; }
  }
  shape(S, seed, cut = null) {
    const { nu, nv, over, base, def, M, P, at, fr, w, off, X, Y, G, E, H, left, surf, mu, mv, need } = this, big = clamp(over.geo.H / .77, .5, 1), W = def.w * big, few = over.P.flute || 1, F = flutes(Math.max(8, Math.round(def.waves * (.55 + .45 * big) * few)), seed * 17 + def.seed), ph = [0, 0]; this.rim(over.local); let L = 0; const len = this.arc || (this.arc = new Float32Array(M)); const D = this.D; for (let k = 1; k < M; k++) { const i = k * 3, turn = Math.acos(clamp(D[i] * D[i - 3] + D[i + 1] * D[i - 2] + D[i + 2] * D[i - 1], -1, 1)); L += Math.hypot(P[i] - P[i - 3], P[i + 1] - P[i - 2], P[i + 2] - P[i - 1]) + turn * W * FRILL.bend; len[k] = L; } this.len = L; let k = 0, f = 0;
    const near = this.near || (this.near = new Float32Array(nu)), room = (n) => { const i = Math.min(M - 1, n) * 3, x = Math.abs(P[i]), z = P[i + 2] - base.axis(P[i + 1]), a = Math.atan2(x, z); return Math.min(1.5, a) * Math.hypot(x, z) * FRILL.meet * def.w / FRILL.layers[FRILL.layers.length - 1].w; };   // сколько места у оборки до середины раствора
    for (let c = 0; c < nu; c++) {
      const s = FRILL.from + (L - 2 * FRILL.from) * c / (nu - 1); near[c] = lerp(FRILL.root[1], 1, smooth(0, FRILL.root[0], Math.min(s, L - s))); while (k < M - 2 && len[k + 1] < s) k++; at[c] = k; fr[c] = clamp((s - len[k]) / Math.max(1e-6, len[k + 1] - len[k])); w[c] = W * Math.max(.02, clamp(Math.min(s, L - s) / (FRILL.taper * big)) ** .85); w[c] = Math.min(w[c], Math.max(.012, lerp(room(k), room(k + 1), fr[c]))); const out = this.free[c] = smooth(0, FRILL.free, w[c] - def.up); near[c] *= out; f = flute(F, c / (nu - 1), f, ph); const [p, am] = ph, z = (1 - Math.cos(p)) / 2, k1 = w[c] / W;
      const i0 = Math.max(0, k - 4) * 3, i1 = Math.min(M - 1, k + 5) * 3, rise = Math.abs(P[i1 + 1] - P[i0 + 1]) / (Math.hypot(P[i1] - P[i0], P[i1 + 1] - P[i0 + 1], P[i1 + 2] - P[i0 + 2]) + 1e-6), v = smooth(FRILL.slant[0], FRILL.slant[1], rise), of = (q) => lerp(q[0], q[1], v), side = of(FRILL.side), hem = of(FRILL.hem); this.fall[c] = of(FRILL.fall); const A = def.amp * (.5 + .5 * big) * of(FRILL.amp) * few ** -.5;
      for (let q = 0; q < nv; q++) { const t = q / (nv - 1), o = (q * nu + c) * 3, open = smooth(-.10, .95, t) * k1; off[o] = def.gap * near[c] - def.seam * (1 - out) + def.lift * big * k1 * (.6 * t ** .75 + .4 * t * t) + 2 * A * am * z * open + FRILL.pleat * (1 + Math.cos(p * 3)) * (1 - t) ** 1.6 * smooth(0, .15, t) * k1; off[o + 1] = A * side * am * Math.sin(p * 2) * open; off[o + 2] = w[c] * (t + hem * am * (z - .35) * t * t) - def.up; const i = q * nu + c; Y[i] = t * w[c]; G[i] = smooth(.42, 0, t) * def.gather; E[i] = t * w[c] + .004; H[i] = (1 - t) * w[c]; left[q] = (1 - t) * W; }
    }
    { const { fit, surf: { cols, su } } = this; for (let i = 0; i < fit.length; i++) { const q = cols[i], a = Math.min(nu - 2, q.c); fit[i] = clamp((lerp(w[a], w[a + 1], q.c - a + q.k / su) - def.up) * .5 / PIPE.bind); } }   // бейка не шире того, что выглянуло
    if (this.below) { const B = this.below, m = this.col || (this.col = new Float32Array(nu)); let j = 0; for (let c = 0; c < nu; c++) { const s = at[c] + fr[c]; while (j < nu - 2 && B.at[j + 1] + B.fr[j + 1] < s) j++; const a = B.at[j] + B.fr[j], b = B.at[j + 1] + B.fr[j + 1]; m[c] = j + clamp((s - a) / Math.max(1e-6, b - a)); } }   // пути у оборок разной длины: на том же месте кромки номер столбца у нижней свой
    this.place(this.p, 0, null); { const p = this.p, o = (nv - 2) * nu; let x = 0; for (let c = 0; c < nu; c++) { const i = (o + c) * 3; if (c) x += Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2], p[i + 2] - p[i - 1]); for (let q = 0; q < nv; q++) X[q * nu + c] = x; } }   // поперёк — длина ткани у самого края: у шва она присборена
    surf.setUV1(); for (let r = 0; r < surf.mv; r++) for (let c = 0; c < surf.mu; c++) { const e = this.edge[at[surf.cols[c].c]], v = Math.floor(e / over.nu) / (over.nv - 1); surf.uv1[(r * surf.mu + c) * 2 + 1] = clamp(v * .96 + .04 * r / (surf.mv - 1)); } surf.geo.attributes.uv1.needsUpdate = true; surf.cutEdge(cut && ((u) => cut(u * 2) * Math.min(1, w[Math.round(u * (nu - 1))] / .10)), left, HAND.reach); surf.paint({ X, Y, gather: G, edge: E, hem: H, layer: 2 });
    // над каким местом нижней юбки висит каждый узел: по позе покоя
    const us = base.us, B = base.local, bn = base.nu, bv = base.nv; for (let i = 0; i < nu * nv; i++) { const x = this.p[i * 3], y = this.p[i * 3 + 1], z = this.p[i * 3 + 2]; let u = Math.atan2(x, z - base.axis(y)) / TAU; u -= Math.floor(u); let a = 0, b = bn; while (b - a > 1) { const m = (a + b) >> 1; if (us[m] <= u) a = m; else b = m; } const n1 = a + 1 < bn ? us[a + 1] : 1; mu[i] = a + clamp((u - us[a]) / Math.max(1e-6, n1 - us[a])); let r = 0; while (r < bv - 2 && B[((r + 1) * bn + a) * 3 + 1] > y) r++; const y0 = B[(r * bn + a) * 3 + 1], y1 = B[((r + 1) * bn + a) * 3 + 1]; mv[i] = r + clamp((y0 - y) / Math.max(1e-5, y0 - y1)); need[i] = (FRILL.skin + def.gap * .6) * near[i % nu] + TIER.lift * base.stack(mv[i] / (bv - 1)); } this.fresh = this.fresh || 1;
  }
  /** Высота края оборки по кругу в позе покоя — звать сразу после shape: всё, что выше неё, закрыто распашной. */
  line(out) { const { nu, nv, p, base } = this, n = out.length; out.fill(9); for (let c = 0; c < nu; c++) { const i = ((nv - 1) * nu + c) * 3; let u = Math.atan2(p[i], p[i + 2] - base.axis(p[i + 1])) / TAU; u -= Math.floor(u); const k = Math.min(n - 1, (u * n) | 0); out[k] = Math.min(out[k], p[i + 1] - this.lie[c] * .1); } for (let s = 0; s < n; s++) for (let k = 0; k < n; k++) if (out[k] > 8) { const a = out[(k + n - 1) % n], b = out[(k + 1) % n]; if (a < 8 || b < 8) out[k] = a > 8 ? b : b > 8 ? a : (a + b) / 2; } return out; }
  /** Развесить оборку по кромке rim: fly — насколько она в полёте (твирл), run — фаза бегущей волны. */
  place(out, fly, run) {
    const { nu, nv, M, P, R, D, at, fr, w, off } = this;
    for (let c = 0; c < nu; c++) {
      const fall = this.fall[c] * (1 - FRILL.fly * fly), k = at[c], f = fr[c], a = k * 3, b = Math.min(M - 1, k + 1) * 3, l = Math.max(0, k - 2) * 3, e = Math.min(M - 1, k + 3) * 3, a0 = Math.max(0, k - 1) * 3, b1 = Math.min(M - 1, k + 2) * 3, f1 = 1 - f, c0 = f1 * f1 * f1 / 6, c1 = 2 / 3 - f * f * (1 - f * .5), c3 = f * f * f / 6, c2 = 1 - c0 - c1 - c3, x0 = P[a0] * c0 + P[a] * c1 + P[b] * c2 + P[b1] * c3, y0 = P[a0 + 1] * c0 + P[a + 1] * c1 + P[b + 1] * c2 + P[b1 + 1] * c3, z0 = P[a0 + 2] * c0 + P[a + 2] * c1 + P[b + 2] * c2 + P[b1 + 2] * c3; let ax = P[e] - P[l], ay = P[e + 1] - P[l + 1], az = P[e + 2] - P[l + 2]; const al = 1 / Math.sqrt(ax * ax + ay * ay + az * az + 1e-12); ax *= al; ay *= al; az *= al;
      let dx = D[a0] * c0 + D[a] * c1 + D[b] * c2 + D[b1] * c3, dy = D[a0 + 1] * c0 + D[a + 1] * c1 + D[b + 1] * c2 + D[b1 + 1] * c3 - fall, dz = D[a0 + 2] * c0 + D[a + 2] * c1 + D[b + 2] * c2 + D[b1 + 2] * c3; const dl = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz + 1e-12); dx *= dl; dy *= dl; dz *= dl; const low = Math.min(0, (FRILL.floor - y0) / w[c]); let lie = 0;
      if (dy < low) { lie = 1 - low / dy; const x = dx - az * FRILL.out * lie, z = dz + ax * FRILL.out * lie, h = Math.sqrt((1 - low * low) / (x * x + z * z + 1e-9)); dx = x * h; dy = low; dz = z * h; }
      this.lie[c] = lie; lie = 1 - lie * (1 - FRILL.rest); let nx = dy * az - dz * ay, ny = dz * ax - dx * az, nz = dx * ay - dy * ax; const nl = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + 1e-12); nx *= nl; ny *= nl; nz *= nl;
      { const i = c * 3, d = off[i + 2], n = -this.def.seam; out[i] = R[a0] * c0 + R[a] * c1 + R[b] * c2 + R[b1] * c3 + dx * d + nx * n; out[i + 1] = R[a0 + 1] * c0 + R[a + 1] * c1 + R[b + 1] * c2 + R[b1 + 1] * c3 + dy * d + ny * n; out[i + 2] = R[a0 + 2] * c0 + R[a + 2] * c1 + R[b + 2] * c2 + R[b1 + 2] * c3 + dz * d + nz * n; }
      for (let q = 1; q < nv; q++) { const i = (q * nu + c) * 3, t = q / (nv - 1), n = off[i] * lie + fly * w[c] * t * t * (.18 + (run == null ? 0 : .10 * Math.sin(c * .21 - run))), s = off[i + 1], d = off[i + 2]; out[i] = x0 + dx * d + nx * n + ax * s; out[i + 1] = y0 + dy * d + ny * n + ay * s; out[i + 2] = z0 + dz * d + nz * n + az * s; }
    }
  }
  /** Место на ложе под точками строки r: полотнище на ходу съезжает по юбке на ладонь, и сравнивать с тем местом, над которым оборка висела в покое, нельзя — вывод был бы мнимым. Одно приближение от позы покоя, без памяти о прошлом кадре: второе над вогнутым местом прыгает между двумя ответами, и оборка дрожит. cu, cv — сдвиг места в столбцах и строках юбки. */
  seek(r) {
    const { nu, p, mu, mv, cu, cv, base, bed: { P: B } } = this, bn = base.nu, bv = base.nv, [su, sv] = FRILL.seek, m = cu.length;
    for (let k = 0; k < m; k++) {
      const j = r * nu + Math.min(nu - 1, k * FRILL.every), i = j * 3, x = p[i], y = p[i + 1], z = p[i + 2]; const V = clamp(mv[j], 0, bv - 1.001);
      {
        let fu = mu[j]; fu -= Math.floor(fu / bn) * bn; const c0 = Math.min(bn - 1, fu | 0), r0 = V | 0, h = fu - c0, t = V - r0, h1 = 1 - h, t1 = 1 - t, a = (r0 * bn + c0) * 3, b = (r0 * bn + (c0 + 1 === bn ? 0 : c0 + 1)) * 3, e = a + bn * 3, g = b + bn * 3, w0 = h1 * t1, w1 = h * t1, w2 = h1 * t, w3 = h * t;
        const dx = x - B[a] * w0 - B[b] * w1 - B[e] * w2 - B[g] * w3, dy = y - B[a + 1] * w0 - B[b + 1] * w1 - B[e + 1] * w2 - B[g + 1] * w3, dz = z - B[a + 2] * w0 - B[b + 2] * w1 - B[e + 2] * w2 - B[g + 2] * w3;
        const ux = (B[b] - B[a]) * t1 + (B[g] - B[e]) * t, uy = (B[b + 1] - B[a + 1]) * t1 + (B[g + 1] - B[e + 1]) * t, uz = (B[b + 2] - B[a + 2]) * t1 + (B[g + 2] - B[e + 2]) * t, vx = (B[e] - B[a]) * h1 + (B[g] - B[b]) * h, vy = (B[e + 1] - B[a + 1]) * h1 + (B[g + 1] - B[b + 1]) * h, vz = (B[e + 2] - B[a + 2]) * h1 + (B[g + 2] - B[b + 2]) * h;
        const uu = ux * ux + uy * uy + uz * uz + 1e-8, vv = vx * vx + vy * vy + vz * vz + 1e-8, uv = ux * vx + uy * vy + uz * vz, du = dx * ux + dy * uy + dz * uz, dv = dx * vx + dy * vy + dz * vz, det = 1 / Math.max(uu * vv - uv * uv, uu * vv * .05); cu[k] = clamp((du * vv - dv * uv) * det, -su, su); cv[k] = clamp((dv * uu - du * uv) * det, -sv, sv);
      }
    }
  }
  step(dt) {
    const { nu, nv, p, was, s, over, base, cu, cv, mu, mv, free, push: D, need, bed: { P: B, N, rise } } = this, T = TIER, q = this.q || (this.q = new Float32Array(nu * nv * 3)), spin = base.spinW, kv = 1 - Math.exp(-14 * dt), vk = dt > 1e-4 ? T.lag / dt : 0, M2 = T.lagMax * T.lagMax, bn = base.nu, bv = base.nv, W = FRILL.ease, iw = 1 / (2 * W + 1), last = nu - 1, ev = FRILL.every, anew = this.fresh;
    this.time = ((this.time || 0) + dt) % 100; this.fly = damp(this.fly, smooth(1.2, 7, Math.abs(spin)), 3.2, dt); this.rim(over.cloth.p); this.place(q, this.fly, this.time * 6.5 * (spin < 0 ? -1 : 1));
    for (let r = 0; r < nv; r++) {
      const f = r / (nv - 1), o = r * nu; for (let c = 0, i = o * 3; c < nu; c++, i += 3) { const x = q[i], y = q[i + 1], z = q[i + 2]; if (anew) { was[i] = x; was[i + 1] = y; was[i + 2] = z; if (anew === true) s[i] = s[i + 1] = s[i + 2] = 0; } let lx = (was[i] - x) * vk * f, ly = (was[i + 1] - y) * vk * f, lz = (was[i + 2] - z) * vk * f; const m = lx * lx + ly * ly + lz * lz; if (m > M2) { const k = T.lagMax / Math.sqrt(m); lx *= k; ly *= k; lz *= k; } s[i] += (lx - s[i]) * kv; s[i + 1] += (ly - s[i + 1]) * kv; s[i + 2] += (lz - s[i + 2]) * kv; was[i] = x; was[i + 1] = y; was[i + 2] = z; p[i] = x + s[i]; p[i + 1] = y + s[i + 1]; p[i + 2] = z + s[i + 2]; }
      // не глубже нижней юбки; шов держит само полотнище
      if (!r) continue; this.seek(r); let any = false; for (let c = 0; c < nu; c++) {
        const j = o + c, i = j * 3, g0 = (c / ev) | 0, gt = Math.min(1, (c - g0 * ev) / Math.max(1, Math.min(last, (g0 + 1) * ev) - g0 * ev)), g1 = Math.min(cu.length - 1, g0 + 1); let fu = mu[j] + cu[g0] + (cu[g1] - cu[g0]) * gt; fu -= Math.floor(fu / bn) * bn; const fv = clamp(mv[j] + cv[g0] + (cv[g1] - cv[g0]) * gt, 0, bv - 1.001), c0 = Math.min(bn - 1, fu | 0), r0 = fv | 0, h = fu - c0, t = fv - r0, ia = r0 * bn + c0, ib = r0 * bn + (c0 + 1 === bn ? 0 : c0 + 1), a = ia * 3, b = ib * 3, e = a + bn * 3, g = b + bn * 3, w0 = (1 - h) * (1 - t), w1 = h * (1 - t), w2 = (1 - h) * t, w3 = h * t;
        const nx = N[a] * w0 + N[b] * w1 + N[e] * w2 + N[g] * w3, ny = N[a + 1] * w0 + N[b + 1] * w1 + N[e + 1] * w2 + N[g + 1] * w3, nz = N[a + 2] * w0 + N[b + 2] * w1 + N[e + 2] * w2 + N[g + 2] * w3, k = need[j] + rise[ia] * w0 + rise[ib] * w1 + rise[ia + bn] * w2 + rise[ib + bn] * w3 - (p[i] - B[a] * w0 - B[b] * w1 - B[e] * w2 - B[g] * w3) * nx - (p[i + 1] - B[a + 1] * w0 - B[b + 1] * w1 - B[e + 1] * w2 - B[g + 1] * w3) * ny - (p[i + 2] - B[a + 2] * w0 - B[b + 2] * w1 - B[e + 2] * w2 - B[g + 2] * w3) * nz;
        const m = k > 0 ? Math.min(k, .10) * clamp((bv - 1 - fv) / FRILL.rim) * free[c] : 0; if (m > 0) any = true; D[c * 3] = nx * m; D[c * 3 + 1] = ny * m; D[c * 3 + 2] = nz * m;
      }
      // вывод вдоль оборки меняется плавно, иначе край идёт шипами
      for (let d = 0; d < 3; d++) { const a = o * 3 + d; let m = 0; if (any) for (let c = -W; c <= W; c++) m += D[(c < 0 ? 0 : c) * 3 + d]; for (let c = 0; c < nu; c++) { const i = a + c * 3; if (any) { p[i] += m * iw; const x = c + W + 1, z = c - W; m += D[(x > last ? last : x) * 3 + d] - D[(z < 0 ? 0 : z) * 3 + d]; } if (d === 1 && p[i] < .004) p[i] = .004; } }
    }
    if (this.below) this.above(); this.fresh = false; this.surf.occlude(p, 5, .050); this.surf.update(p);
  }
  /** Верхняя оборка всегда поверх нижней: у них разные волны, и без этого гребень нижней протыкает впадину верхней; шов — тоже, иначе он идёт зубцами. */
  above() {
    const { nu, nv, p, w, def, col, below: B } = this, P = B.p, m = B.nv, row = nu * 3;
    for (let c = 0; c < nu; c++) {
      const j0 = Math.min(nu - 2, col[c] | 0), h = col[c] - j0, j = j0 * 3, l = Math.max(0, j0 - 1) * 3, e = Math.min(nu - 1, j0 + 2) * 3, wb = lerp(B.w[j0], B.w[j0 + 1], h);
      for (let r = 1; r < nv; r++) {
        const f = clamp((r / (nv - 1) * w[c] - def.up + B.def.up) / wb) * (m - 1), r0 = Math.min(m - 2, f | 0), t = f - r0, a = r0 * row, b = a + row, i = r * row + c * 3, A = a + j, D = b + j;
        const x0 = P[A] + (P[A + 3] - P[A]) * h, y0 = P[A + 1] + (P[A + 4] - P[A + 1]) * h, z0 = P[A + 2] + (P[A + 5] - P[A + 2]) * h, tx = P[D] + (P[D + 3] - P[D]) * h - x0, ty = P[D + 1] + (P[D + 4] - P[D + 1]) * h - y0, tz = P[D + 2] + (P[D + 5] - P[D + 2]) * h - z0, ax = P[b + e] - P[b + l], ay = P[b + e + 1] - P[b + l + 1], az = P[b + e + 2] - P[b + l + 2];
        let nx = ty * az - tz * ay, ny = tz * ax - tx * az, nz = tx * ay - ty * ax; const nl = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + 1e-14); nx *= nl; ny *= nl; nz *= nl;
        const k = FRILL.over - (p[i] - x0 - tx * t) * nx - (p[i + 1] - y0 - ty * t) * ny - (p[i + 2] - z0 - tz * t) * nz; if (k > 0) { const o = Math.min(k, .06); p[i] += nx * o; p[i + 1] += ny * o; p[i + 2] += nz * o; }
      }
    }
  }
}

/**
 * Тень оборок распашной на нижней юбке: темнее под полотнищем и у края нижней оборки, дальше сходит на нет. Считает множители в out (узел юбки — число), дорого; кладёт их shadeOver.
 * Для узла ищем ближайшую точку края и сторону: сначала через LOOKS столбцов и у самого конца, потом рядом с найденной через три.
 */
const LOOKS = 6;
export function shadeFrill(skirt, over, frills, out) {
  const { nu, nv, local: B } = skirt, S = FRILL.shade, f = frills[frills.length - 1], P = f.p, n = f.nu, last = (f.nv - 1) * n * 3; f.rim(over.local); f.place(P, 0, null);
  for (let i = 0, a = 0; a < nu * nv; a++, i += 3) {
    const x = B[i], y = B[i + 1], z = B[i + 2]; let best = 81, at = 0; const seek = (from, to, step) => { for (let k = from; k <= to; k += step) { const j = last + k * 3, dx = x - P[j], dy = y - P[j + 1], dz = z - P[j + 2], d = dx * dx + dy * dy + dz * dz; if (d < best) { best = d; at = k; } } };
    seek(0, n - 1, LOOKS); seek(n - 3, n - 3, 3); seek(Math.max(0, at - LOOKS + 3), Math.min(n - 1, at + LOOKS - 3), 3); const j = last + at * 3, o = at * 3, side = (x - P[j]) * (P[j] - P[o]) + (y - P[j + 1]) * (P[j + 1] - P[o + 1]) + (z - P[j + 2]) * (P[j + 2] - P[o + 2]), d = Math.sqrt(best) * (side < 0 ? -1 : 1);
    out[a] = d < 0 ? lerp(S.deep, .60, smooth(0, -.12, d)) : lerp(S.deep, 1, smooth(0, S.reach, d));
  }
}
/** Положить посчитанную тень оборок поверх тени швов. */
export function shadeOver(surf, by) { const D = surf.dim; for (let i = 0; i < D.length; i++) D[i] *= by[i]; }
