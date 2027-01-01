// garment-skirt.js — юбка на физике: целевая форма → длины покоя, опора под складками, память формы, качание колокола.
// Форма меняет длины и цели, а не топологию: 144 столбца × 32 строки у юбки, 96 × 24 у распашной.
import { TAU, clamp, lerp, smooth, damp } from './util.js';
import { FAMILIES } from './data.js';
import { Cloth, Support, CLOTH, LEG_LEVELS, LEG_N, HIP_D, RY } from './cloth.js';
import { fastFor } from './cloth-simd.js';
import { PLEATS, skirtGeo, skirtTarget, pleatNoise, skirtRow, bodyUnder, tiersOf, overAt, calmAt } from './garment-form.js';

Cloth.fast = fastFor;
const ENV = { u: 48, y: 40 };             // огибающая гребней: углов, высот
export const SKIRT = {
  nu: 144, nv: 32, overU: 96, overV: 24,
  shrink: [.980, .085],                    // нить короче цели: [основа, прибавка за податливость ткани] — столько она вытягивается под своим весом, и подол встаёт ровно в цель
  gap: .012,                               // просвет между слоями, м
  over: { k: .70, train: .62, open: [.020, .165, .78], corner: .86, gap: .020, picks: [.20, .5, .80], pickW: .055, pickV: .86, lift: .085, fold: .015, puff: .022, overTier: .05, above: .20 },   // доля длины; раствор у талии, у низа (u) и дуга; скругление угла; отступ, м; подхваты: где, ширина, на какой высоте, насколько поднимают низ (доля длины), складки и напуск, м; overTier, above: запас над ярусами, м, и насколько выше первого он начинается (доля)
  drive: 150, driveMove: .42, driveHem: .62, tight: 1200, tightLeg: 420, waist: 260, slimBend: .26, iron: .45,   // память формы: 1/с²; скорость (м/с), при которой она слабеет вдвое; доля у подола;
                                           // добавка там, где ткань по фигуре: на бёдрах, вдоль ног, у пояса; изгиб узкой юбки не слабее этого и «утюг» по кругу — без них на атласе видна рябь
  sway: { f: 1.05, z: .26, k: .55 },       // колокол подъюбника: частота качания, затухание, доля от хода таза
  gust: .065,                              // сквозняк в покое, м/с: подол дышит на 1–2 см, а не гуляет
  sink: .42,                               // полоска юбки под швом первого яруса уходит внутрь: м на метр длины
  legSkin: { over: .12, pad: .005 },       // рисуемую ткань выводим из ног: от какой высоты над коленом и на сколько от кожи, м
  legNear: { gap: .03, speed: 2, step: 3, levels: 3 },   // когда считать ноги: запас до ткани, м, и на ход за кадр, м/с; шаг по столбцам; сколько высот таблицы накрывает одна точка
  cling: 30,                               // 1/с: в покое и на шаге распашной верх держится за юбку; в твирле летит сам
  swirl: .85, swirlLag: 3.4,               // какую долю вращения юбка передаёт воздуху и как быстро (1/с): сразу после рывка ткань отстаёт, потом едет вместе
  lag: [.10, .75], lagK: 70, lagD: 5,      // свободное отставание подола (рад) у узкой и пышной юбки; дальше тянет пружина, 1/с² и 1/с
  ghost: .60, retreat: .05,                // ниже паха опора ужата до этой доли: ноги держит живая таблица; насколько опора по телу отступает за кожей, м
  give: 1.02, giveMax: 1.9,                // узкая юбка на шаге: запас к обхвату ног и предел растяжения (квадрат длины)
  cap: { crotch: .16, tiers: .08, rise: .11, bow: 1.5, slim: .03, from: [.15, .45] },   // потолок подола в твирле: на сколько ниже паха (tiers — ещё ниже, когда сверху ярусы: их край отлетает от юбки), но не меньше чем на rise выше своей длины, м; bow — выпуклость купола выше подола; slim — узкой юбке взлетать нечем: насколько ей можно съехать вверх по ногам; from — с какой пышности юбка уже летит
  untwist: [.55, .90],                     // какую часть закрутки память формы прощает: у узкой и у пышной юбки
  cut: 12,                                 // клиньев в крое (швы на каждом втором — см. SEAM)
  loose: { from: [.12, .30], walk: [.25, 1.0, .55], rate: [6, 1.2] },   // под ярусом ткань в покое собрана мелко, в движении сборка расправляется до ширины кроя: с какой доли длины; скорость хода (м/с), на которой распускается, и до какой доли (в твирле — целиком; рисунок раскрывается вместе с ней: Surface.spread); как быстро распускается и собирается обратно, 1/с
  light: { air: [3, 8], press: 2.5, fade: .26, pump: .40, bellow: 1.4 },   // лёгкая ткань (воздух против веса, 1/м: с какого и с какого целиком): на ходу поток давит не сильнее press, м/с² — остальной воздух идёт с ней; в твирле память формы слабеет от вращения (м — плечо скорости), а воздух из-под юбки идёт наружу (pump — доля скорости вращения; bellow — то же на ходу от шагов, 1/м)
  jerk: 5,                                 // м/с²: резче этого разгона ткань не чувствует — остальную скорость получает сразу, иначе на первом шаге весь подол остаётся позади и облепляет ноги
  tuck: { rate: 5, keep: .10 },            // подобранный шлейф: как быстро, 1/с; сколько длины оставить сверх юбки, м. Отпускает вместе с границей разлёта
  reach: { r: .86, tiers: .13, over: .20, from: [1, 3.5], off: .7, slack: 1.22 },   // твирл: где начинается мягкая граница разлёта, м; запас на ярусы и оборки; при какой скорости (рад/с) включается и как быстро отпускает (1/с); slack — сколько ткани оставить на волну у границы (к длине круга), остальное подол подбирает
};
/** Свойства ткани в физике из FAMILIES: податливость → жёсткость связей за подшаг, масса → сколько весит воздух. */
export function clothParams(fam) {
  const F = FAMILIES[fam] || FAMILIES.satin, P = PLEATS[fam] || PLEATS.satin;
  return { stretch: 1 - F.stretch * 1.2, warp: 1 - F.stretch * .6, shear: lerp(.05, .30, F.bend), bendU: lerp(.02, .30, F.bend ** 1.4), bendV: lerp(.015, .35, F.bend ** 1.3), drive: SKIRT.drive * P.crisp, air: CLOTH.air * (.45 + F.drag) / F.mass * .5, damp: .15 + F.damp * 2.2, gust: SKIRT.gust * clamp(.16 / F.mass, .45, 2.4), layer: 0 };
}

/** Косинусы гармоник 0…5: по 32 углам круга и по сторонам таблицы бёдер. */
const ROUND = { k: 32, cos: Float64Array.from({ length: 6 * 32 }, (_, i) => Math.cos((i >> 5) * (i & 31) / 32 * TAU)), side: Array.from({ length: HIP_D }, (_, k) => { const w = k / HIP_D * 4, q = w | 0, e = w - q; return Math.atan2([e, 1 - e, -e, e - 1][q], [1 - e, -e, e - 1, e][q]) / TAU; }), hip: null }; ROUND.hip = Float64Array.from({ length: 6 * HIP_D }, (_, i) => Math.cos(i % 6 * ROUND.side[i / 6 | 0] * TAU));
export class Skirt {
  constructor(body, { over = false } = {}) {
    this.over = over; this.nu = over ? SKIRT.overU : SKIRT.nu; this.nv = over ? SKIRT.overV : SKIRT.nv; const n = this.nu * this.nv;
    this.cloth = new Cloth(this.nu, this.nv, { closed: !over }); this.sup = over ? null : new Support(); this.local = new Float32Array(n * 3); this.next = new Float32Array(n * 3); this.us = new Float32Array(this.nu); this.world = new Float32Array(n * 3);
    this.pinI = new Int32Array(this.nu * 4); this.pinW = new Float32Array(this.nu * 4); this.pinP = new Float32Array(this.nu * 3); this.frame = new Float32Array(12); this.offs = new Float32Array(this.nv * 2); this.tw0 = new Float32Array(this.nv); this.soft = new Float32Array(this.nv); this.firm = new Float32Array(this.nv); this.room = new Float32Array(this.nv).fill(1); this.loose = new Float32Array(this.nv); this.open = 0;
    this.ridge = new Float32Array(n); this.far = new Float32Array(RY * HIP_D); this.per = new Float32Array(this.nv); this.dep = new Float32Array(this.nv); this.depOk = false; this.flare = 0; this.fresh = true; this.rested = 0; this.tk = this.tkIn = 0; this.tkAt = -1; this.vx = 0; this.vz = 0; this.hip = [0, 0, 0]; this.spinW = 0; this.yaw = null; this.setBody(body);
  }
  setBody(body) { this.body = body; this.fresh = true; this.skin = (y, u) => body.radius(y, u, true); this.skin.leg = (y, u) => body.legHull(y, u, this.axis(y)); this.skin.body = body; const o = [0, 0]; this.axis = (y) => body.axis(Math.max(y, body.L.crotch), o)[1] * smooth(.2, body.L.crotch, y); this.noise = null; }
  /** Ткань меняется — меняется и рисунок складок; число складок другое, поэтому неровность пересчитываем. */
  setFamily(fam, seed) { if (this.fam === fam && this.seed === seed && this.noise) return; this.fam = fam; this.seed = seed; const P = PLEATS[fam] || PLEATS.satin; this.P = P; this.noise = pleatNoise(this.over ? Math.max(8, Math.round(P.n * .75)) : P.n, seed + (this.over ? 5 : 0), P.jit); this.want = clothParams(fam); if (this.over) this.want.layer = SKIRT.gap; if (this.fresh) Object.assign(this.cloth.k, this.want); }

  /** Новая форма: цель, длины покоя, опора. Точки едут вместе с целью сразу, скорости не трогаем — без рывка и без ожидания. Кусков три: цель, крой с опорой, гребни — prepare отдаёт кадр и между ними. */
  shape(S, slack, hug) { this.aim(S, slack, hug); this.lay(S, slack); this.lean(); }
  aim(S, slack, hug) {
    this.S = S; this.rested++; const { nu, nv, body, next, us } = this, L = body.L, opt = this.over ? (this.opt = this.opt || { ...SKIRT.over, floor: (u, y) => this.base.floor(u, y) + SKIRT.over.overTier * this.base.stack((this.body.L.waist - y) / this.base.geo.H) }) : null, geo = this.geo = skirtGeo(S, L, this.skin, hug + (this.over ? .004 : 0), opt); this.S = S;
    this.depOk = false; this.amp = skirtTarget(next, nu, nv, S, L, this.P, this.noise, this.skin, this.axis, geo, us, opt);
  }
  lay(S, slack) {
    const { nu, nv, cloth, body, next, local, us, geo, amp: A } = this, L = body.L, shrunk = SKIRT.shrink[0] - SKIRT.shrink[1] * (FAMILIES[this.fam] || FAMILIES.satin).stretch; if (this.over) this.seat(shrunk); cloth.setRest(next, slack, shrunk); this.roomOf(S, L, geo); cloth.setU(us); cloth.k.squeeze = lerp(.60, CLOTH.squeeze, smooth(.05, .45, S.full)); this.slim = 1 - smooth(.05, .40, S.full); if (!this.over) this.supportTable(S, L, geo);
    if (!this.fresh && this.frame) { const m = body.frame(body.hip, this.frame), p = cloth.p, tw = cloth.twist; for (let r = 1; r < nv; r++) { const c = Math.cos(tw[r]), s = Math.sin(tw[r]); for (let k = r * nu, e = k + nu; k < e; k++) { const i = k * 3, dx0 = next[i] - local[i], dy = next[i + 1] - local[i + 1], dz0 = next[i + 2] - local[i + 2], dx = dx0 * c + dz0 * s, dz = dz0 * c - dx0 * s; p[i] += m[0] * dx + m[3] * dy + m[6] * dz; p[i + 1] = Math.max(CLOTH.floorY, p[i + 1] + m[1] * dx + m[4] * dy + m[7] * dz); p[i + 2] += m[2] * dx + m[5] * dy + m[8] * dz; } } }
    { const F = cloth.floor = cloth.floor || new Float32Array(nu * nv), on = geo.train > .01, tier = S.over ? undefined : tiersOf(S)[0]; for (let i = 0; i < nu * nv; i++) F[i] = on && next[i * 3 + 1] < .05 ? Math.max(0, next[i * 3 + 1] - .006) : 0; for (let r = 0; r < nv; r++) { const h = geo.H * r / (nv - 1); this.soft[r] = lerp(1, SKIRT.driveHem, r / (nv - 1)); this.firm[r] = lerp(SKIRT.tightLeg, SKIRT.tight, smooth(L.crotch - .06, L.crotch + .06, L.waist - h)) * (1 - smooth(.0025, .013, A[r] / calmAt(tier, r / (nv - 1), this.noise.n))) * smooth(0, .1, h) + SKIRT.waist * (1 - smooth(0, .11, h)); } }
    local.set(next);
  }
  lean() {
    const { nu, nv, cloth, local } = this; if (!this.over) { this.restGirth(this.sup); this.crests(); this.envelope(); } this.pins(); this.rHem = 0; for (let c = 0; c < nu; c++) { const i = ((nv - 1) * nu + c) * 3; this.rHem += Math.hypot(local[i], local[i + 2]); } this.rHem /= nu; this.rMax = Math.max(this.rHem * 1.15, cloth.girth[nv - 1] / TAU);
  }
  /** Сколько ткани спрятано в мелкой сборке строки: крой к тому, что отмерено по складкам покоя. Под распашной сборка остаётся на месте. */
  roomOf(S, L, geo) { const { nv, room, cloth } = this, Q = SKIRT.loose.from, o = { R: 0, girth: 0, hull: 0 }; for (let r = 0; r < nv; r++) { const v = r / (nv - 1); if (S.over) { room[r] = 1; continue; } skirtRow(geo.H * v, S, L, geo, .125, this.skin, o); room[r] = 1 + Math.max(0, o.girth / Math.max(.01, cloth.girth[r]) - 1) * smooth(Q[0], Q[1], v); } }
  /**
   * Распашная: какому месту нижней юбки (столбец, строка) отвечает каждый её узел и насколько обязан отстоять, — а цель тут же выводится из юбки.
   * Это часть кроя, до того как поедут точки ткани: иначе под пальцем их каждый кадр вдавливало бы внутрь и выталкивало обратно.
   */
  seat(shrunk) {
    const { cloth: C, base, next: T, nu, nv } = this, U = C.under, B = base.cloth, us = base.us, n = B.nu, end = (B.nv - 1) * n, was = this.usWas || (this.usWas = new Float32Array(n).fill(-1)), G = this.lift || (this.lift = Float32Array.from({ length: nv }, (_, r) => SKIRT.gap * smooth(0, .12, r / (nv - 1)) + .002)), H = this.rise || (this.rise = new Float64Array(nu)); let same = true; for (let c = 0; c < n; c++) if (was[c] !== us[c]) { same = false; was[c] = us[c]; }
    if (!same) for (let r = 0, i = 0; r < nv; r++) for (let c = 0, k = 0; c < nu; c++, i++) { const a = overAt(SKIRT.over, c / (nu - 1), r / (nv - 1)); while (k < n - 1 && us[k + 1] <= a) k++; U.u[i] = k + clamp((a - us[k]) / Math.max(1e-6, (k + 1 < n ? us[k + 1] : 1) - us[k])); }
    H.fill(0); for (let r = 0, i = 0; r < nv; r++) for (let c = 0; c < nu; c++, i++) {
      if (r) { const a = i * 3, b = a - nu * 3, x = T[a] - T[b], y = T[a + 1] - T[b + 1], z = T[a + 2] - T[b + 2]; H[c] += Math.sqrt(x * x + y * y + z * z) * shrunk; }   // метры по ткани от талии
      const v = U.v[i] = H[c] / Math.max(.05, B.th[end + Math.min(n - 1, Math.round(U.u[i]))]) * (B.nv - 1); U.gaps[i] = G[r] + base.crest(U.u[i], U.v[i]) + U.lift * base.stack(v / (B.nv - 1));
    }
    C.clear(T, base.local, this.out = this.out || {});
  }
  /** Есть ли на доле высоты v ярусы, 0..1: выше первого из них распашной отходить не от чего, у талии она лежит по лифу. */
  stack(v) { const t = tiersOf(this.S)[0]; return t === undefined ? 0 : smooth(t - SKIRT.over.above, t + .04, v); }
  /** Талия едет по коже: точки покоя верхней строки и веса костей. */
  pins() { const { nu, body, local, pinI, pinW, pinP } = this, y = body.L.waist; for (let c = 0; c < nu; c++) { const i = c * 3, u = Math.atan2(local[i], local[i + 2] - this.axis(y)) / TAU; pinP[i] = local[i]; pinP[i + 1] = y; pinP[i + 2] = local[i + 2]; body.weights(y, u, pinI, pinW, c * 4); } }
  pinWorld(out) { const { nu, body, pinI, pinW, pinP } = this, M = body.M; for (let c = 0; c < nu; c++) { const i = c * 3, x = pinP[i], y = pinP[i + 1], z = pinP[i + 2]; let X = 0, Y = 0, Z = 0; for (let j = 0; j < 4; j++) { const w = pinW[c * 4 + j]; if (w === 0) continue; const o = pinI[c * 4 + j] * 12; X += w * (M[o] * x + M[o + 3] * y + M[o + 6] * z + M[o + 9]); Y += w * (M[o + 1] * x + M[o + 4] * y + M[o + 7] * z + M[o + 10]); Z += w * (M[o + 2] * x + M[o + 5] * y + M[o + 8] * z + M[o + 11]); } out[i] = X; out[i + 1] = Y; out[i + 2] = Z; } }

  /** Опора: внутренний край складок по высоте — радиус рядом Фурье (cos kθ), тело внутри него. */
  supportTable(S, L, geo) {
    const T = this.sup, K = ROUND.k, C = ROUND.cos, o = { R: 0, girth: 0, hull: 0 }, rr = new Float64Array(K), un = new Float64Array(K), { nv } = this; T.y0 = 0; T.y1 = L.waist + .02;
    for (let i = 0; i < T.n; i++) {
      const y = T.y0 + (T.y1 - T.y0) * i / (T.n - 1), h = clamp(L.waist - y, 0, geo.H * 1.2), v = clamp(h / geo.H) * (nv - 1), r0 = Math.min(nv - 2, v | 0), t = v - r0, cz = this.axis(y), slim = lerp(SKIRT.ghost, 1, smooth(L.crotch - .10, L.crotch, y)), fold = this.depth(r0, t) * 2 + .004; let mx = 0;
      for (let k = 0; k < K; k++) { const u = k / K; skirtRow(Math.min(h, geo.H), S, L, geo, u, this.skin, o, C[K + k]); const R = rr[k] = Math.max(((un[k] = bodyUnder(this.skin, L, y, u)) + geo.hug * .6) * slim, o.R - fold); mx = Math.max(mx, R); }
      const a = [0, 0, 0, 0, 0, 0]; for (let q = 0; q < 6; q++) { let s = 0; for (let k = 0; k < K; k++) s += rr[k] * C[q * K + k]; a[q] = s / K * (q ? 2 : 1); }
      let lack = 0; for (let k = 0; k < K; k++) { let f = 0; for (let q = 0; q < 6; q++) f += a[q] * C[q * K + k]; lack = Math.max(lack, un[k] * (slim - .02) - f); } a[0] += Math.max(0, lack);   // ряд нигде не должен зайти под кожу
      for (let q = 0; q < 6; q++) T.f[i * 6 + q] = a[q]; for (let k = 0; k < HIP_D; k++) { let f = 0; for (let j = 0; j < 6; j++) f += a[j] * ROUND.hip[k * 6 + j]; T.lo[i * HIP_D + k] = -SKIRT.retreat * (1 - smooth(.004, .03, f - this.skin(Math.max(y, L.crotch), ROUND.side[k]))); }   // опора, лежащая по телу, отступает вместе с ним; подъюбник стоит на месте
      T.cz[i] = cz; T.rm[i] = mx + .012; T.k[i] = lerp(1, .5, smooth(.02, .16, h) * smooth(.15, .6, S.full));
    }
    for (let i = 0; i < T.n - 1; i++) T.sl[i] = clamp((T.f[i * 6] - T.f[i * 6 + 6]) / ((T.y1 - T.y0) / (T.n - 1)), -.5, 3); T.sl[T.n - 1] = 0;
  }
  /** Гребни: насколько соседние складки выступают над каждым узлом, м. Верхний слой лежит на гребнях, а не затекает во впадины. */
  crests() {
    const { nu, nv, local, ridge } = this, W = Math.ceil(nu / this.noise.n * .62), R = this.rad || (this.rad = new Float32Array(nu * 3)), T = this.rad2 || (this.rad2 = new Float32Array(nu + 4));
    for (let r = 0; r < nv; r++) {
      const o = r * nu, z0 = this.axis(local[o * 3 + 1]); for (let c = 0; c < nu; c++) { const i = (o + c) * 3, x = local[i], z = local[i + 2] - z0; R[c + W] = Math.sqrt(x * x + z * z); } for (let c = 0; c < W; c++) { R[c] = R[c + nu]; R[c + nu + W] = R[c + W]; }   // строка с нахлёстом краёв: по кругу ходим без деления
      for (let c = 0; c < nu; c++) { let m = 0; for (let k = c, e = c + 2 * W; k <= e; k++) if (R[k] > m) m = R[k]; T[c + 2] = m; } T[0] = T[nu]; T[1] = T[nu + 1]; T[nu + 2] = T[2]; T[nu + 3] = T[3]; for (let c = 0; c < nu; c++) ridge[o + c] = (T[c] + T[c + 1] + T[c + 2] + T[c + 3] + T[c + 4]) / 5 - R[c + W];
    }
  }
  /** Огибающая гребней по углу u и высоте y — форма, на которую ложится распашная. */
  envelope() {
    const { nu, nv, us, local, ridge } = this, K = ENV.u, H = ENV.y, T = this.env || (this.env = new Float32Array(K * H)), top = this.top = this.body.L.waist, B = this.env2 || (this.env2 = new Float32Array(K)); let c = 0;
    for (let k = 0; k < K; k++) { const u = k / K; while (c < nu - 1 && us[c + 1] <= u) c++; let r = 0; const R = (q) => { const i = (q * nu + c) * 3; return Math.hypot(local[i], local[i + 2] - this.axis(local[i + 1])) + ridge[q * nu + c]; }; let a = R(0), b = R(1); for (let j = 0; j < H; j++) { const y = top * (1 - j / (H - 1)); while (r < nv - 2 && local[((r + 1) * nu + c) * 3 + 1] > y) { r++; a = b; b = R(r + 1); } const y0 = local[(r * nu + c) * 3 + 1], y1 = local[((r + 1) * nu + c) * 3 + 1]; T[j * K + k] = lerp(a, b, clamp((y0 - y) / Math.max(1e-4, y0 - y1))); } }
    for (let j = 0; j < H; j++) for (let s = 0; s < 3; s++) { const o = j * K; for (let k = 0; k < K; k++) B[k] = (T[o + (k + K - 1) % K] + 2 * T[o + k] + T[o + (k + 1) % K]) / 4; for (let k = 0; k < K; k++) T[o + k] = B[k]; }
  }
  floor(u, y) { const K = ENV.u, H = ENV.y, T = this.env, g = (u - Math.floor(u)) * K, k = g | 0, s = g - k, f = clamp(1 - y / this.top) * (H - 1), j = Math.min(H - 2, f | 0), t = f - j, a = j * K + k % K, b = j * K + (k + 1) % K; return lerp(lerp(T[a], T[b], s), lerp(T[a + K], T[b + K], s), t); }
  crest(fu, fv) { const { nu, nv, ridge } = this, c = Math.floor(fu), h = fu - c, r = Math.min(nv - 2, Math.max(0, fv | 0)), t = clamp(fv - r), a = r * nu + (c + nu) % nu, b = r * nu + (c + 1 + nu) % nu; return lerp(lerp(ridge[a], ridge[b], h), lerp(ridge[a + nu], ridge[b + nu], h), t); }
  depth(r, t) { const { nu, nv, next } = this; if (!this.depOk) { this.depOk = true; for (let q = 0; q < nv; q++) { let a = 9, b = 0; for (let c = 0; c < nu; c++) { const i = (q * nu + c) * 3, R = Math.hypot(next[i], next[i + 2]); if (Math.abs(this.us[c] - .25) < .16) { a = Math.min(a, R); b = Math.max(b, R); } } this.dep[q] = Math.max(0, b - a) * .42; } } return lerp(this.dep[r], this.dep[Math.min(nv - 1, r + 1)], t); }

  /** Кадр: положение тела, отставание строк, цели памяти формы, такты физики. */
  step(dt, now) {
    const { cloth, body, sup, nu, nv, local } = this, m = body.frame(body.hip, this.frame), K = cloth.k, W = this.want; const mix = 1 - Math.exp(-5 * dt); for (const k in W) K[k] += (W[k] - K[k]) * mix; K.bendU = Math.max(K.bendU, SKIRT.slimBend * this.slim); K.iron = Math.max(SKIRT.iron * this.slim, this.P.iron || 0); K.press = this.P.press || 0;
    const S = this.support = sup || this.support; if (this.fresh) { S.m0.set(m); S.m1.set(m); }
    if (!this.over) { S.m0.set(S.m1); S.m1.set(m); const top = body.L.crotch - .02; S.legTop = top; if (this.fresh) { body.legTable(S.legs1, top, m); } S.legs0.set(S.legs1); body.legTable(S.legs1, top, m); S.ver++; S.legsOn = this.needLegs(S, dt); S.hb0.set(S.hb1); const hb = body.hipSkin(S, S.hb1, this.far, m); S.hbMax = Math.max(hb, this.hbWas || 0); this.hbWas = hb; if (this.fresh) S.hb0.set(S.hb1); this.yields(S, dt); }
    // прыжок тела (новая сцена, долгая пауза): ткань переносится вместе с ним, а не летит вдогонку
    const jump = Math.hypot(S.m1[9] - S.m0[9], S.m1[10] - S.m0[10], S.m1[11] - S.m0[11]), turn = 1 - (S.m0[0] * S.m1[0] + S.m0[1] * S.m1[1] + S.m0[2] * S.m1[2]);
    if (!this.over) { if (!this.fresh && (this.moved && jump + turn > 1e-4 || jump > .35 || turn > .6)) this.jumped = S.m0.slice(); this.moved = false; }   // moved — ткань лежала, пока её не видели: догоняет тело разом
    const J = this.over ? this.base && this.base.jumped : this.jumped; if (J && !this.fresh) cloth.carry(J, m); if (J && !this.over) S.m0.set(m);
    this.pinWorld(cloth.pin1); if (this.fresh) { this.goals(m, true); cloth.support = S; cloth.reset(cloth.goal); this.fresh = false; this.yaw = null; this.spinW = this.airW = this.vx = this.vz = cloth.rimK = this.tk = this.open = 0; if (!this.over) S.sway.fill(0); } if (J) cloth.pin0.set(cloth.pin1);   // новое платье стоит спокойно: поворот фигуры до него — не твирл
    // угловая скорость тела — для воздуха, который юбка тащит с собой, и для раздутого колокола
    const yaw = Math.atan2(m[6], m[8]); if (this.yaw == null || J) this.yaw = yaw; let dy = yaw - this.yaw; if (dy > Math.PI) dy -= TAU; if (dy < -Math.PI) dy += TAU; this.yaw = yaw; this.spinW = damp(this.spinW, dy / Math.max(dt, 1e-3), 14, dt); this.airW = J ? 0 : damp(this.airW || 0, this.spinW * SKIRT.swirl, SKIRT.swirlLag, dt); cloth.swirl = this.airW; const lite = smooth(SKIRT.light.air[0], SKIRT.light.air[1], K.air); cloth.pump = lite * (SKIRT.light.pump * Math.abs(this.airW) + SKIRT.light.bellow * Math.hypot(this.vx, this.vz)); { const Q = SKIRT.reach; cloth.rimR = Q.r - (this.S.over ? Q.over : 0) - (this.S.tiers && !this.over ? Q.tiers : 0); cloth.rimK = Math.max(smooth(Q.from[0], Q.from[1], Math.abs(this.spinW)), cloth.rimK - dt * Q.off); cloth.cling = SKIRT.cling * (1 - cloth.rimK);
      { const L = body.L, P = SKIRT.cap, slim = 1 - smooth(P.from[0], P.from[1], this.S.full), top = L.waist - .004, hem = Math.min(Math.max(L.crotch - P.crotch - (this.S.tiers && !this.S.over ? P.tiers : 0), this.geo.hem.y + P.rise), L.waist - this.geo.H + (this.P.rise || 9)); for (let r = 0; r < nv; r++) { const v = r / (nv - 1); cloth.cap[r] = m[10] + lerp(top - (top - hem) * v ** P.bow, local[r * nu * 3 + 1] + P.slim * v, slim); } }
      { const F = SKIRT.loose, a = Math.max(cloth.rimK, F.walk[2] * smooth(F.walk[0], F.walk[1], Math.hypot(this.vx, this.vz))); this.open = damp(this.open, a, a > this.open ? F.rate[0] : F.rate[1], dt); }
      const ring = TAU * cloth.rimR * Q.slack; for (let r = 0; r < nv; r++) { const w = 1 + (this.room[r] - 1) * this.open, G = cloth.girth[r] * w, v = r / (nv - 1), lim = this.over ? ring * (1 - 2 * overAt(SKIRT.over, 0, v)) : ring, q = (G > lim ? lerp(1, lim / G, cloth.rimK) : 1) * w; cloth.snug[r] = q * q; this.loose[r] = this.room[r] > 1.01 ? clamp((q - 1) / (this.room[r] - 1)) : 0; } }
    { const Q = SKIRT.tuck, a = (this.P.tuck || 0) * cloth.rimK, k = this.geo.train > .01 ? a > this.tk ? Math.min(a, damp(this.tk, a + .02, Q.rate, dt)) : a : 0; if (this.tkAt !== this.rested || Math.abs(k - this.tkIn) > .003 || !k !== !this.tkIn) { this.tkAt = this.rested; this.tkIn = k; cloth.tuck(k, this.geo.H + Q.keep); } this.tk = k; }
    if (!this.over) this.swing(m, dt); { const B = this.over ? this.base : this, V = cloth.v; if (B.kickX || B.kickZ) for (let i = nu * 3; i < V.length; i += 3) { V[i] += B.kickX; V[i + 2] += B.kickZ; } }
    { const B = this.over ? this.base : this, v = Math.hypot(B.vx, B.vz), k = v > .05 ? Math.max(0, 1 - Math.sqrt(SKIRT.light.press / K.air) / v) : 0; this.carried = damp(this.carried || 0, k, 8, dt); cloth.carryX = B.vx * this.carried; cloth.carryZ = B.vz * this.carried; }
    this.goals(m, false, dt); const mv = Math.hypot(cloth.speed, lite * SKIRT.light.fade * this.spinW) / SKIRT.driveMove; { const k = K.drive / (1 + mv * mv) ** 1.25; for (let r = 0; r < nv; r++) cloth.hold[r] = k * this.soft[r] + this.firm[r]; } cloth.support = S; cloth.step(dt, now); this.bad = cloth.heal(); if (!this.over) this.jumpedOut = J; this.measure(m);
  }
  /** Рисуемая ткань мягче физической и у колена, голени и носка снова прижимается к ноге: выводим из ног и её. Звать после surf.update. */
  overLegs() {
    const S = this.sup, F = this.surf, Q = SKIRT.legSkin; if (!S || !S.legsOn) return; if (this.legRowAt !== this.rested) { this.legRowAt = this.rested; const y = this.body.L.knee + Q.over; let r = 0; while (r < this.nv && this.local[r * this.nu * 3 + 1] > y) r++; this.legRow = r * F.sv; }
    if (this.legRow < F.live) S.clearLegs(F.position, this.legRow * F.mu, (F.live - this.legRow) * F.mu, Q.pad);
  }
  /** Полоска юбки под швом первого яруса уходит внутрь: её складки глубже, чем у оборки, и прокалывали бы ту у самого шва. */
  tuckUnder(v) {
    const { mu, mv, live, vRow, position: P, normal: N } = this.surf, len = this.cloth.th[(this.nv - 1) * this.nu] * SKIRT.sink;
    for (let r = Math.max(1, Math.floor(v * (mv - 1))); r < live; r++) { const d = (vRow[r] - v) * len; if (d > 0) for (let i = r * mu * 3, e = i + mu * 3; i < e; i++) P[i] -= N[i] * d; }
  }
  /** После шага всех слоёв снять отметку прыжка. */
  settle() { this.jumped = null; }
  /** Ушло ли тело с тех пор, как ткань считали: дальше 2 см или заметно повернулось. */
  left() { const a = this.sup.m1, b = this.body.frame(this.body.hip, this.frame); return Math.hypot(b[9] - a[9], b[10] - a[10], b[11] - a[11]) > .02 || a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < .999; }

  /** Ноги нужны физике, только если за кадр могут достать до ткани: под летящим или бальным колоколом их не считаем. Опора держит ткань сама; ближайшая к оси ткань на каждой высоте — по точкам через одну строку. */
  needLegs(S, dt) {
    const { nu, nv, cloth: { p } } = this, m = S.m1, L = S.legs1, n = LEG_LEVELS, il = (n - 1) / S.legTop, R = this.near || (this.near = new Float32Array(n)), iy = (S.n - 1) / (S.y1 - S.y0), Q = SKIRT.legNear, gap = Q.gap + Q.speed * dt; if (this.fresh || Math.hypot(m[9] - S.m0[9], m[11] - S.m0[11]) > gap) return true; R.fill(9);
    for (let r = 2; r < nv; r += 2) for (let c = 0, i = r * nu * 3; c < nu; c += Q.step, i += Q.step * 3) { const X = p[i] - m[9], Y = p[i + 1] - m[10], Z = p[i + 2] - m[11], f = (m[3] * X + m[4] * Y + m[5] * Z) * il; if (f >= n) continue; const x = m[0] * X + m[1] * Y + m[2] * Z, z = m[6] * X + m[7] * Y + m[8] * Z, d = x * x + z * z, l = f < 0 ? 0 : f | 0; if (!(d >= R[l])) R[l] = d; }
    for (let l = 0; l < n; l++) { let d = 9; for (let k = Math.max(0, l - Q.levels), e = Math.min(n - 1, l + Q.levels); k <= e; k++) if (!(R[k] >= d)) d = R[k]; if (d >= 9) continue; const far = Math.max(S.f[(clamp(l / il * iy, 0, S.n - 1) | 0) * 6] - .02, Math.sqrt(d) - gap), i = l * LEG_N; for (let o = i; o < i + LEG_N; o += 6) if (!(Math.hypot(L[o], L[o + 1]) + L[o + 2] / Math.max(.3, L[o + 3] + L[o + 5] - 1) <= far)) return true; } return false;
  }

  /** Узкая юбка на широком шаге: ткань поддаётся ровно настолько, чтобы обойти ноги, и делит растяжение на всю строку. Иначе оно собирается дырой у колена. */
  yields(S, dt) {
    const { cloth, body, local, nu, nv, per } = this, G = cloth.give, k = 1 - Math.exp(-9 * dt), gap = TAU * (CLOTH.skin + .003);
    for (let r = 1; r < nv; r++) { const y = local[r * nu * 3 + 1]; let w = 1; if (y < S.legTop ? S.legsOn : S.hbMax > 0) { const P = Math.max(body.hipGirth(S, this.far, y), y < S.legTop ? body.legGirth(S.legs1, S.legTop, y) : 0), g = cloth.girth[r], q = Math.min((P + gap) * SKIRT.give, g + Math.max(0, P - per[r]) * SKIRT.give) / g; w = clamp(q * q, 1, SKIRT.giveMax); } G[r] = w > G[r] ? w : G[r] + (w - G[r]) * k; }
  }
  /** Те же обхваты в покое: растягиваем только на прибавку. */
  restGirth(S) { const { body, local, nu, nv, per, far } = this; body.hipSkin(S, S.hb, far, null); for (let r = 0; r < nv; r++) { const y = local[r * nu * 3 + 1]; per[r] = Math.max(body.hipGirth(S, far, y), y < body.L.crotch - .02 ? body.legGirth(body.legRest, body.legRestTop, y) : 0); } }

  /** Качание колокола: подъюбник — маятник под тазом, подол отстаёт от шага и доезжает. */
  swing(m, dt) {
    const S = this.sup, W = SKIRT.sway, w = TAU * W.f, k = W.k * smooth(.15, .8, this.S ? this.S.full : 0), st = Math.min(dt, .05); const vx = (S.m1[9] - S.m0[9]) / Math.max(dt, 1e-3), vz = (S.m1[11] - S.m0[11]) / Math.max(dt, 1e-3), ax = clamp((vx - this.vx) / Math.max(dt, 1e-3), -12, 12), az = clamp((vz - this.vz) / Math.max(dt, 1e-3), -12, 12); { const dx = vx - this.vx, dz = vz - this.vz, a = Math.hypot(dx, dz) / Math.max(dt, 1e-3), k = a > SKIRT.jerk ? 1 - SKIRT.jerk / a : 0; this.kickX = dx * k; this.kickZ = dz * k; } this.vx = vx; this.vz = vz;
    const lx = m[0] * ax + m[2] * az, lz = m[6] * ax + m[8] * az, s = S.sway; s[2] += (-lx * k - w * w * s[0] - 2 * W.z * w * s[2]) * st; s[3] += (-lz * k - w * w * s[1] - 2 * W.z * w * s[3]) * st; s[0] = clamp(s[0] + s[2] * st, -.10, .10); s[1] = clamp(s[1] + s[3] * st, -.10, .10); if (!(Math.abs(s[2]) < 9)) s[2] = 0; if (!(Math.abs(s[3]) < 9)) s[3] = 0;
  }

  /** Цели памяти формы: каждая строка повёрнута и сдвинута туда, куда ткань уже ушла, — держим складки, а не место. */
  goals(m, init, dt = 0) {
    const { cloth, local, nu, nv, offs, tw0 } = this, spin = cloth.spin, free = lerp(SKIRT.lag[0], SKIRT.lag[1], smooth(0, .5, this.S.full)) * lerp(.15, 1, smooth(.4, 4, Math.abs(this.spinW))), p = cloth.p, g = cloth.goal, tw = cloth.twist, keep = lerp(SKIRT.untwist[0], SKIRT.untwist[1], smooth(0, .5, this.S.full));
    for (let r = 0; r < nv; r++) {
      const b = r * nu * 3, e = b + nu * 3; let S = 0, C = 0, mx = 0, mz = 0, lx = 0, lz = 0;
      if (!init) { for (let i = b; i < e; i += 6) { const X = p[i] - m[9], Y = p[i + 1] - m[10], Z = p[i + 2] - m[11], x = m[0] * X + m[1] * Y + m[2] * Z, z = m[6] * X + m[7] * Y + m[8] * Z, tx = local[i], tz = local[i + 2]; mx += x; mz += z; lx += tx; lz += tz; S += tz * x - tx * z; C += tx * x + tz * z; } const n = nu / 2; mx /= n; mz /= n; lx /= n; lz /= n; S -= n * (lz * mx - lx * mz); C -= n * (lx * mx + lz * mz); let a = Math.atan2(S, C); if (!(a === a)) a = 0; const near = r ? tw[r - 1] : 0; a += Math.round((near - a) / TAU) * TAU; tw[r] += clamp(a - tw[r], -1, 1) * .7; }   // угол разворачиваем от строки выше: закрутка больше половины оборота не путается
      else { tw[r] = 0; offs[r * 2] = offs[r * 2 + 1] = 0; }
      { const f = r / (nv - 1), lim = free * f, ex = tw[r] > lim ? tw[r] - lim : tw[r] < -lim ? tw[r] + lim : 0, rate = dt > 0 ? clamp((tw[r] - tw0[r]) / dt, -12, 12) : 0; tw0[r] = tw[r]; spin[r] = -SKIRT.lagK * clamp(ex, -1.5, 1.5) - (ex ? SKIRT.lagD * rate : 0); }
      const ga = tw[r] * keep, c = Math.cos(ga), s = Math.sin(ga), f = r / (nv - 1), ox = init ? 0 : (mx - (lx * c + lz * s)) * .72 * f, oz = init ? 0 : (mz - (lz * c - lx * s)) * .72 * f;
      for (let i = b; i < e; i += 3) { const x = local[i] * c + local[i + 2] * s + ox, y = local[i + 1], z = local[i + 2] * c - local[i] * s + oz; g[i] = m[0] * x + m[3] * y + m[6] * z + m[9]; const wy = m[1] * x + m[4] * y + m[7] * z + m[10]; g[i + 1] = wy < CLOTH.floorY ? CLOTH.floorY : wy; g[i + 2] = m[2] * x + m[5] * y + m[8] * z + m[11]; }
    }
  }
  /** Разлёт подола 0..1 — для звука, камеры и правил твирла. */
  measure(m) { const { cloth, nu, nv } = this, p = cloth.p; let R = 0; for (let c = 0; c < nu; c += 3) { const i = ((nv - 1) * nu + c) * 3; R += Math.hypot(p[i] - m[9], p[i + 2] - m[11]); } R /= nu / 3; this.flare = clamp((R - this.rHem * 1.04) / Math.max(.05, this.rMax - this.rHem)); }
}
