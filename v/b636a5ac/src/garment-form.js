// garment-form.js — форма платья числами: длины, силуэт и складки юбки, вырезы, рукава, щелчки пальца.
// Чистые функции без three и DOM: ими пользуются меш, физика, выкройки и тесты.
// Система тела: метры, Y вверх, лицо к +Z, левый бок +X; u 0..1 вокруг тела (0 — перёд, .25 — левый бок, .5 — спина).
import { TAU, clamp, lerp, smooth, mulberry32 } from './util.js';

/** Именованные положения: на них палец слышит щелчок. Пороги пожеланий в core.js согласованы с этими числами. */
export const SNAPS = {
  len: [['mini', 0], ['knee', .35], ['midi', .6], ['floor', .85], ['train', 1]],
  sleeve: [['none', 0], ['strap', .15], ['cap', .3], ['elbow', .55], ['wrist', 1]],
  full: [['slim', 0], ['aline', .5], ['ball', 1]],
  neck: ['heart', 'vee', 'round', 'boat'],
};
export const SHAPE0 = { neck: 'heart', neckDepth: .4, sleeve: 0, puff: 0, drop: 0, len: .6, full: .5, flareAt: 0, tiers: 0, over: 0 };

/** Числа вида. Длины — метры, доли — от длины юбки. */
/** Где пришиты ярусы оборок (доля длины юбки) при tiers = 1, 2, 3; под распашной они уходят вниз, где их видно. */
const TIERS = [[], [.56], [.30, .64], [0, .33, .66]], TIERS_OVER = [[], [.78], [.68, .85], [.60, .74, .88]];
export const tiersOf = (S) => (S.over ? TIERS_OVER : TIERS)[clamp(Math.round(S.tiers || 0), 0, 3)];
export const FORM = {
  miniAboveKnee: .175, kneeBelow: .015, midiBelow: .205, floorGap: .026,   // где кончается подол
  train: .70,                                   // насколько спинка длиннее пола при len = 1
  slope: [[0, .022], [.25, .125], [.5, .250], [.75, .345], [1, .430]],      // full → прирост радиуса силуэта на метр длины
  circle: [[0, .03], [.25, .32], [.5, .66], [.75, .74], [1, .72]],         // full → доля «солнца» в крое: сколько лишней ткани у подола
  gather: [[0, 1.0], [.5, 1.02], [.75, 1.45], [1, 1.95]],                  // full → сборка у талии: ткань к обхвату
  hug: { sewn: .0045, pinned: .010 },           // слой ткани над телом
  dome: .58,                                    // насколько бальная юбка выпуклая под талией (0 — конус)
  trumpet: 1.45,                                // раструб русалки: степень раскрытия к подолу
  back: .10,                                    // сзади юбка пышнее на эту долю
  fan: .42, ripple: .013,                       // шлейф: доля веера против хода назад; полувысота складок, лежащих на полу, м
  calm: [.30, .16],                             // под ярусом складки самой юбки мельче: во сколько раз и на каком пути (доля длины) успокаиваются к шву; у ткани с редкими крупными складками путь вдвое длиннее, иначе над швом остаётся валик
  lean: { tiers: .84, over: .86 },              // под ярусами и распашной сама юбка у́же: объём дают оборки, и платье помещается в узкий кадр. tiers — при трёх ярусах; под одним юбка почти в полную ширину, и оборка продолжает её конус
  underOver: .62,                               // под распашной нижняя юбка спокойнее: гладкая середина против пышных полотнищ
  mark: [.62, .94, .72],                        // метка лифа, середина груди: на какой доле пути от талии до груди она у бюстье и у лифа с плечами; под глубоким вырезом — не выше этой доли пути до его дна
  slimHem: .085,                                // чтобы в узкой длинной юбке можно было шагать, м к радиусу у пола
};

/** Складки по семействам: n — сколько вокруг (делители 144), round — округлость гребня, jit — неровность, crisp — держит ли форму в покое.
 *  Плотная ткань мелко не мнётся: iron — разглаживает рябь по кругу, tuck — какую долю шлейфа подбирает в твирле, rise — выше своей длины подол не взлетает больше чем на столько, м, flute — во сколько раз реже волны её оборок. */
export const PLEATS = {
  satin:   { n: 18, round: .20, jit: .34, crisp: 1.0 },
  velvet:  { n: 16, round: .26, jit: .26, crisp: 1.1 },
  chiffon: { n: 24, round: .06, jit: .42, crisp: .55 },
  cotton:  { n: 18, round: .10, jit: .22, crisp: 1.2 },
  brocade: { n: 9, round: .28, jit: .14, crisp: 1.6, iron: .30, tuck: 1, rise: .34, flute: .66 },
  sequin:  { n: 16, round: .24, jit: .28, crisp: .9 },
};

export const knots = (list, x) => { for (let i = 1; i < list.length; i++) if (x <= list[i][0]) { const [a, p] = list[i - 1], [b, q] = list[i]; return lerp(p, q, clamp((x - a) / (b - a || 1))); } return list[list.length - 1][1]; };
const smax = (a, b, k) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.max(a, b) + h * h * k / 4; };   // плавный максимум

/** Опорные высоты фигуры: из fit.levels, а если их нет — по мировым точкам костей. */
export function levels(fit) {
  const b = (fit && fit.bones) || {}, q = (fit && fit.levels) || {}, y = (k, d) => (b[k] ? b[k][1] : d);
  const hips = q.hips || y('hips', .92) - .06, neck = q.neck || y('neck', 1.43) + .02, knee = q.knee || y('shinL', .48), chest = y('chest', 1.275), arm = q.arm || y('armL', 1.374) - .085, waist = q.waist || lerp(y('hips', .95), chest, .40);
  return { waist, hips, knee, neck, arm, bust: q.bust || arm - .065, under: q.under || arm - .135, crotch: q.crotch || y('hips', .95) - .18, shoulder: q.shoulder || arm + .115 };
}

const leanOf = (S) => (S.over ? FORM.lean.over * lerp(1, FORM.lean.tiers, clamp(S.tiers || 0) * .5) : lerp(1, FORM.lean.tiers, clamp((S.tiers || 0) / 3)));
export const slopeOf = (full) => knots(FORM.slope, full);

/** Подол: высота спереди и добавка сзади (шлейф) по len. */
export function hemOf(len, L) {
  const f = FORM.floorGap, y = knots([[0, L.knee + FORM.miniAboveKnee], [.35, L.knee - FORM.kneeBelow], [.6, L.knee - FORM.midiBelow], [.85, f], [1, f]], len);
  return { y, train: FORM.train * smooth(.85, 1, len) };
}
/** Обратное к hemOf: len по высоте подола — чтобы ткань шла ровно за пальцем. */
export function lenOf(y, L) { let a = 0, b = .85; for (let i = 0; i < 22; i++) { const m = (a + b) / 2; if (hemOf(m, L).y > y) a = m; else b = m; } return (a + b) / 2; }

/** Расстояние до оболочки двух ног: sx — модуль синуса угла, cz — его косинус, вытянутый на w (Body.hullAt). */
export function hullOf({ c, z, r }, sx, cz) {
  if (cz > 1e-4 || cz < -1e-4) { const h = cz > 0 ? (z + r) / cz : (r - z) / -cz; if (h > 0 && h * sx <= c) return h; }       // плоский бок между ногами
  const q = sx * sx + cz * cz, b = c * sx + z * cz, e = b * b - q * (c * c + z * z - r * r); return (b + Math.sqrt(Math.max(0, e))) / q;
}
/** Обхват тела под юбкой: радиус от оси на высоте y. Ниже паха — оболочка двух ног (body.leg, если тело её знает). */
export function bodyUnder(body, L, y, u) {
  const c = L.crotch + .02, top = body(Math.max(y, c), u); if (y > c) return top; const t = clamp((c - y) / (c - .12));
  let leg; if (body.leg) leg = body.leg(y, u); else { const a = u * TAU, sx = Math.abs(Math.sin(a)), cz = Math.abs(Math.cos(a)), rx = lerp(.168, .150, smooth(0, .55, t)), rz = lerp(.098, .070, smooth(0, .8, t)); leg = 1 / Math.sqrt((sx / rx) ** 2 + (cz / rz) ** 2); }
  return smax(leg, lerp(top, leg, smooth(0, .26, t)), .012);
}

/** Глубина складки (полуразмах к шагу) по лишней ширине G = ткань / силуэт: обратная к длине синусоиды. */
export const foldOf = (G) => { const e = Math.max(0, G - 1); return Math.sqrt(e) * (.33 + .055 * e); };

/** Неровность складок от сида: у каждой свой шаг, глубина, наклон и завал. */
export function pleatNoise(n, seed, jit) {
  const r = mulberry32((seed | 0) * 7919 + n * 131 + 17), w = [], amp = [], lean = [], sway = [], at = [0]; let sum = 0;
  for (let i = 0; i < n; i++) { w[i] = 1 + jit * (r() - .5) * 1.3; amp[i] = 1 + jit * (r() - .5) * 1.5; lean[i] = jit * (r() - .5) * 1.1; sway[i] = jit * (r() - .5); sum += w[i]; }
  for (let i = 0; i < n; i++) at[i + 1] = at[i] + w[i] / sum; return { n, at, amp, lean, sway, slow: jit * 1.5, fine: jit * .8, p1: r() * TAU, p2: r() * TAU, p3: r() * TAU, n1: 5 + Math.floor(r() * 3), n2: Math.round(n * 1.62) };
}

const skirtEase = (h, S, geo, o) => { o.slim = geo.slim * smooth(.45, 1, h / Math.max(.01, geo.H)); o.back = FORM.back * S.full; o.rise = smooth(0, .45, h / geo.H); o.tail = smooth(0, .4, S.flareAt); o.soft = lerp(.0008, .018, smooth(0, .07, h)); };
/** Что в силуэте зависит только от глубины h: раскрытие, запас у подола, обхват ткани. o помнит, для какой глубины посчитан: у строки юбки она одна на все столбцы. */
function skirtLine(h, S, geo, o) {
  const { H, slope, circle, gather, h0, free } = geo, t = clamp((h - h0) / free), dome = FORM.dome * smooth(.45, 1, S.full) * (1 - S.flareAt), open = lerp(t, (1 - (1 - t) ** 2.6) ** .82, dome), trump = t ** lerp(1, FORM.trumpet, S.flareAt), F = slope * free * (1 + .55 * S.flareAt);
  o.h = h; o.geo = geo; o.out = F * lerp(open, trump, S.flareAt); skirtEase(h, S, geo, o);
  const s = h * Math.sqrt(1 + slope * slope); o.girth = TAU * (geo.waistR * lerp(gather, 1, smooth(.35, 1, h / H) * .25) + circle * Math.max(0, s - h0 * .85) * (1 + .5 * S.flareAt));
}
/** Силуэт юбки на глубине h (м под талией): внешний радиус, обхват ткани, нижняя граница по телу. cz — косинус угла u, если уже посчитан. */
export function skirtRow(h, S, L, geo, u, body, o, cz = Math.cos(u * TAU)) {
  if (o.h !== h || o.geo !== geo) skirtLine(h, S, geo, o); const hull = o.hull = bodyUnder(body, L, L.waist - h, u) + geo.hug, rw = geo.rw(u);
  const R = ((S.flareAt > .001 ? lerp(rw, hull, o.tail) : rw) + o.out + o.slim) * (1 + o.back * Math.max(0, -cz) * o.rise); o.R = smax(R, hull, o.soft); return o;
}
/** Общие числа юбки для формы S: длина, наклон, начало раскрытия. */
export function skirtGeo(S, L, body, hug = FORM.hug.sewn, over = null) {
  const hem = hemOf(S.len, L), H = Math.max(.2, L.waist - hem.y) * (over ? over.k : 1), kneeH = Math.min(L.waist - L.knee - .03, H * .68), h0 = kneeH * S.flareAt * smooth(.02, .3, S.full + .1), rwT = Array.from({ length: 65 }, (_, i) => body(L.waist, i / 64) + hug);
  const rw = (u) => { const f = (u - Math.floor(u)) * 64, k = f | 0; return lerp(rwT[k], rwT[k + 1], f - k); }, waistR = rwT.slice(0, 64).reduce((a, b) => a + b, 0) / 64;
  return { rwT, hem, H, floor: L.waist - hem.y, h0, free: Math.max(.05, H - h0), slope: knots(FORM.slope, S.full) * leanOf(S), circle: knots(FORM.circle, S.full), gather: lerp(knots(FORM.gather, S.full), 1, smooth(0, .6, S.flareAt)), hug, rw, waistR, train: over ? hem.train * over.train : hem.train, slim: FORM.slimHem * (1 - smooth(0, .35, S.full)) * smooth(.45, .8, S.len) };
}

/** Под ярусом складки самой юбки мельче: во сколько раз на доле длины v. */
export const calmAt = (tier, v, n = 18) => (tier === undefined ? 1 : lerp(1, FORM.calm[0], smooth(tier - FORM.calm[1] * clamp(18 / n, 1, 2), tier, v)));
/** Угол распашной: x — доля поперёк полотнища, v — вниз. У талии края сходятся, к низу расходятся по дуге. */
export const overAt = (over, x, v) => { const op = lerp(over.open[0], over.open[1], v ** over.open[2]); return op + (1 - 2 * op) * x; };
/** Подхваты: на сколько (доля длины) поднят низ на месте x. */
export const swagLift = (over, x) => { let s = 0; for (const p of over.picks) s += Math.exp(-(((x - p) / over.pickW) ** 2)); return over.lift * Math.min(1, s); };
/** Складки веером от подхвата к талии и мягкий напуск между подхватами, м. len — длина полотнища здесь, w — его ширина. */
function swagFold(over, x, v, len, w) { let f = over.puff * smooth(.25, .8, v) * (1 - smooth(.86, 1, v)); for (const p of over.picks) { const dx = (x - p) * w, dy = (over.pickV - v) * len, r = Math.hypot(dx, dy), a = Math.atan2(dx, dy); f -= over.puff * 1.25 * Math.exp(-((r / .085) ** 2)); f += over.fold * (.5 + .5 * Math.cos(a * 6.5)) * smooth(.02, .09, r) * (1 - smooth(.16, .46, r)) * smooth(-.35, .25, dy / (r + 1e-4)); } return f; }

/**
 * Что у рисунка складок не зависит от формы юбки: угол каждой точки, его синус и косинус, волна складки со своей неровностью, у распашной — срез углов и подхваты.
 * Одна таблица на ткань и сид: под пальцем меняется форма, а не она.
 */
const FOLDS = new WeakMap(); function folds(nu, nv, P, noise, over) {
  let F = FOLDS.get(noise); if (F && F.P === P && F.nu === nu && F.nv === nv) return F; const n = noise.n, per = nu / n, m = nu * nv, f8 = (k) => new Float64Array(k); F = { P, nu, nv, us: f8(nu), amp: f8(nu), W0: f8(nu), px: f8(nu), short: f8(nu).fill(1), UU: f8(m), SX: f8(m), CZ: f8(m), TL: f8(m), WN: f8(m), CI: new Uint8Array(m), CS: f8(m) }; FOLDS.set(noise, F);
  for (let c = 0; c < nu; c++) {
    let u, k, f; if (over) { const x = c / (nu - 1); u = x; k = Math.min(n - 1, Math.floor(x * n)); f = x * n - k; } else { k = Math.floor(c / per) % n; f = c / per - Math.floor(c / per); u = noise.at[k] + (noise.at[k + 1] - noise.at[k]) * (f + noise.lean[k] * .5 * f * (1 - f)); } F.us[c] = u;
    const g = f * f * (3 - 2 * f), W0 = F.W0[c] = -Math.cos(f * TAU), W = W0 - P.round * Math.cos(2 * f * TAU) + P.round, sw = lerp(noise.sway[k], noise.sway[(k + 1) % n], g) * .05; F.amp[c] = lerp(noise.amp[k], noise.amp[(k + 1) % n], g);
    if (over) { const px = F.px[c] = c / (nu - 1); F.short[c] = lerp(over.corner, 1, smooth(0, .20, Math.min(c, nu - 1 - c) / (nu - 1))) - swagLift(over, px); }   // у распашной передние углы скруглены, а у подхватов низ поднят
    for (let r = 0; r < nv; r++) {
      const v = r / (nv - 1), j = r * nu + c; let uu = u + sw * v * v; if (over) uu = overAt(over, u, v); const a = uu * TAU, cz = Math.cos(a), g = (uu - Math.floor(uu)) * 64; F.UU[j] = uu; F.SX[j] = Math.sin(a); F.CZ[j] = cz; F.TL[j] = smooth(.10, 1, Math.max(0, -cz)) ** 1.25; F.CI[j] = g | 0; F.CS[j] = g - (g | 0);
      F.WN[j] = W + (noise.slow * (.6 * Math.sin(a * noise.n1 + noise.p1) + .4 * Math.sin(a * (noise.n1 + 4) + noise.p3 + v * 1.4)) + noise.fine * Math.sin(a * noise.n2 + noise.p2 + v * .9)) * smooth(.10, .75, v);   // к подолу ряд складок теряет строй: одни выступают, другие двоятся
    }
  }
  return F;
}
const LINE = { h: -1 }, SPOT = { h: -1 }, WIDE = new Float64Array(257);
/** Раскрытие юбки по доле пути t таблицей — там, где у каждого столбца своя глубина (шлейф, распашная): степени по одной на точку дороги. Узлы гуще у начала, там кривая круче. */
function spread(S, geo) { const o = SPOT; for (let i = 0; i <= 256; i++) { const x = i / 256; skirtLine(geo.h0 + x * x * geo.free, S, geo, o); WIDE[i] = o.out; } o.h = -1; return WIDE; }
/** Всё, что у точки юбки зависит только от глубины h: силуэт, тело под ней, глубина складки. X — таблица раскрытия, без неё — точно. */
function level(Q, h, S, L, geo, body, axis, A, X) {
  const y = L.waist - h, c = L.crotch + .02, last = A.length - 1, rr = Math.min(1, h / geo.H) * last, r0 = Math.min(last - 1, rr | 0);
  if (X) { const x = Math.sqrt(clamp((h - geo.h0) / geo.free)) * 256, k = Math.min(255, x | 0); Q.h = h; Q.out = X[k] + (X[k + 1] - X[k]) * (x - k); skirtEase(h, S, geo, Q); } else skirtLine(h, S, geo, Q);
  Q.y = y; Q.am = lerp(A[r0], A[r0 + 1], rr - r0); Q.ax = axis(y); body.body.ring(Math.max(y, c), Q); Q.legs = y <= c; if (Q.legs) { Q.mix = smooth(0, .26, clamp((c - y) / (c - .12))); body.body.hullAt(y, axis(y), Q); } return Q;
}
/**
 * Целевая форма юбки в системе тела покоя (пол y = 0, ось тела x = z = 0). out — nu*nv*3, строки сверху вниз.
 * us — куда пишем угол каждого столбца. sup — таблица опоры (внутренний край складок), пишется заодно.
 * over — распашной слой, числа в SKIRT.over: доля длины, раствор спереди от талии к низу, подхваты, отступ от нижнего слоя.
 */
export function skirtTarget(out, nu, nv, S, L, P, noise, body, axis, geo, us, over = null) {
  const n = noise.n, per = nu / n, o = { R: 0, girth: 0, hull: 0 }, A = new Float32Array(nv), { H, train, floor: Hf } = geo;   // Hf — путь до пола: распашная короче, но её шлейф сначала идёт вниз по нижней юбке и только потом ложится
  // глубина складок по строкам: из лишней ткани, шаг складки — по среднему радиусу; у футляра складок нет
  const full = smooth(0, .22, S.full), tier = tiersOf(S)[0], quiet = S.over ? FORM.underOver : 1, calm = (v) => (over ? lerp(1, .34, smooth(.10, .55, v)) : quiet) * (over ? 1 : calmAt(tier, v, n));
  for (let r = 0; r < nv; r++) { const h = H * r / (nv - 1); skirtRow(h, S, L, geo, .125, body, o); let a = 0; for (let k = 0; k < 4; k++) { const Rm = Math.max(.02, o.R - a), G = o.girth / (TAU * Rm); a = foldOf(Math.min(3, G)) * TAU * Rm / n * full; } A[r] = Math.min(a, Math.max(.0004, (o.R - o.hull) * .5 * smooth(.004, .03, o.R - o.hull) + (.016 * smooth(.02, .4, S.full)) * (1 - S.flareAt * (1 - smooth(geo.h0 - .06, geo.h0 + .10, h))))) * smooth(-.008, .055, h) * (over ? .8 : 1) * calm(r / (nv - 1)); }
  const F = folds(nu, nv, P, noise, over), { CI, CS, SX, CZ, TL, WN, UU } = F, { rwT, hug } = geo, bend = S.flareAt > .001, X = over || train > 0 ? spread(S, geo) : null; us.set(F.us);
  for (let r = 0; r < nv; r++) {
    const v = r / (nv - 1), gap = over ? over.gap * smooth(0, .12, v) : 0, row = level(LINE, Math.min(v * H, Hf), S, L, geo, body, axis, A, null);
    for (let c = 0, j = r * nu; c < nu; c++, j++) {
      const sx = SX[j], cz = CZ[j], short = over ? F.short[c] : 1, tail = TL[j], want = v * (H * short + train * tail), h = Math.min(want, Hf), Q = h === row.h ? row : level(SPOT, h, S, L, geo, body, axis, A, X);
      const k = CI[j], q = k + 1 & 63, t = CS[j], T = Q.R, top = lerp(lerp(T[Q.a + k], T[Q.a + q], t), lerp(T[Q.b + k], T[Q.b + q], t), Q.t); let hull = top; if (Q.legs) { const g = hullOf(Q, sx < 0 ? -sx : sx, cz * Q.w); hull = smax(g, lerp(top, g, Q.mix), .012); } hull += hug;
      const rw = lerp(rwT[k], rwT[k + 1], t), Ro = smax(((bend ? lerp(rw, hull, Q.tail) : rw) + Q.out + Q.slim) * (1 + Q.back * (cz < 0 ? -cz : 0) * Q.rise), hull, Q.soft), am = Q.am * F.amp[c], Wn = WN[j], crest = over && over.floor ? over.floor(UU[j], Q.y) : 0;
      let R = crest > 0 ? crest + am * (1 + clamp(Wn, -1, 1.4)) + .0016 + gap + swagFold(over, F.px[c], v, H * short, TAU * Ro * .8) : Ro - am + am * clamp(Wn, -1.35, 1.6) + Math.max(0, hull - (Ro - 2.2 * am)) + (over ? .0016 + gap : 0), y = Q.y, sweep = 0;
      if (want > Hf) { const e = want - Hf; R += e * FORM.fan; sweep = e * (1 - FORM.fan * (cz < 0 ? -cz : 0)) * .98; y = lerp(geo.hem.y, FORM.ripple * (1 + F.W0[c]) + .006, clamp(e * 8)) + (over ? .012 : 0); }   // ткань легла на пол — остаток уходит назад шлейфом, складки остаются рябью
      const i = j * 3; out[i] = sx * R; out[i + 1] = y; out[i + 2] = cz * R + Q.ax - sweep;
    }
  }
  return A;
}

// ───────────────────────────── вырез ─────────────────────────────
/** Раствор горловины: полуширина выреза x на доле высоты t (0 — дно, 1 — у шеи). Считается на виде спереди. */
const OPEN = {
  vee:   (t) => t ** 1.06,
  round: (t) => (1 - (1 - t) ** 2.5) ** .5,
  boat:  (t) => (1 - (1 - t) ** 3.2) ** .5,
  heart: (t) => (t < .2 ? .80 * Math.asin(Math.min(1, (t / .2)) ** 1.25) / (Math.PI / 2) : lerp(.80, 1, smooth(.2, 1, t))),
};
/** Горловина: где кончается у шеи (м от центра) и насколько глубоко уходит при neckDepth 0..1 (доля от шеи до груди). */
const NECK = { heart: { x: .094, d0: .42, d1: .80 }, vee: { x: .078, d0: .36, d1: 1.0 }, round: { x: .088, d0: .24, d1: .74 }, boat: { x: .132, d0: .13, d1: .34 } };

/** Под рукой край бюстье проходит ниже дна подмышки: рука поднимается, а ткань остаётся на месте. a — где дно (доля круга от середины переда), under — на сколько ниже, м; from, to — где перёд начинает спускаться и где спинка выходит на свою высоту. */
const PIT = { a: .325, under: .010, from: .175, to: .47 };
/** Верхний край бюстье на угле u: сердце — две круглые доли с ложбинкой, мыс, дуга или прямая; под мышкой ниже, спинка пологая. Возвращает высоту y. */
function corsageY(u, w, d, L) {
  const a = u > .5 ? 1 - u : u, base = L.bust + .046, A = .092, pit = Math.min(L.arm ?? L.bust, L.bust + .012) - PIT.under; if (a >= PIT.a) return lerp(pit, base - .020 - .040 * d, smooth(PIT.a, PIT.to, a));
  const side = smooth(A, .25, a), t = a < A ? 1 - a / A : 0, heart = .013 - (.030 + .048 * d) * (1 - (1 - t ** 2.1) ** .72), vee = .012 - (.034 + .062 * d) * t ** 1.15, round = .012 - (.010 + .030 * d) * t ** 2, boat = .012;
  return lerp(base + (w[0] * heart + w[1] * vee + w[2] * round + w[3] * boat) * (1 - side) + side * .002, pit, smooth(PIT.from, PIT.a, a));
}
/**
 * Верхний край лифа по столбцам: возвращает высоту y (покой) для угла u. k: 0 — бюстье, 1 — с плечами; w — веса видов выреза.
 * surf(y, u) → радиус натянутой поверхности; по нему ищется, где столбец пересекает вырез на виде спереди.
 */
export function neckHeight(u, w, d, k, L, surf) {
  u -= Math.floor(u); const low = corsageY(u, w, d, L); if (k <= 0) return low;
  const a = u * TAU, sx = Math.abs(Math.sin(a)), front = Math.cos(a) > 0; let xn = 0, yc = 0; const top = L.neck; for (let i = 0; i < 4; i++) { const n = NECK[SNAPS.neck[i]]; xn += w[i] * n.x; yc += w[i] * (front ? lerp(n.d0, n.d1, d) : lerp(.06, .30, d) * (i === 3 ? .7 : 1)); }
  yc = top - (top - L.bust) * yc; const open = (y) => { const t = clamp((y - yc) / (top - yc)); if (y <= yc) return 0; let x = 0; for (let i = 0; i < 4; i++) if (w[i] > 0) x += w[i] * (front ? OPEN[SNAPS.neck[i]](t) : OPEN.round(t)); return x * xn; };
  let y = Math.min(yc, top - .004), hi = top; for (let it = 0; it < 40; it++) { const ny = y + .008; if (ny > top || surf(ny, u) * sx < open(ny)) { hi = Math.min(ny, top); break; } y = ny; } for (let it = 0; it < 9; it++) { const m = (y + hi) / 2; if (surf(m, u) * sx < open(m)) hi = m; else y = m; } return lerp(low, Math.max(low, y), k);
}
/** Высота метки лифа: от неё считается рисунок ткани, её же видно сердечком на бумаге. k — насколько закрыты плечи, dip — высота дна выреза. */
export const markOf = (L, k, dip) => L.waist + Math.min((L.bust - L.waist) * lerp(FORM.mark[0], FORM.mark[1], k), (dip - L.waist) * FORM.mark[2]);
/** Насколько плечи закрыты лифом: 0 — бюстье или бретели, 1 — полноценное плечо. */
export const shoulderOf = (S) => smooth(.19, .30, S.sleeve) * (1 - smooth(.12, .60, S.drop));
/** Ширина бретели, м: растёт из ничего к .15 и расширяется к плечу. */
export const strapOf = (S) => (.016 * smooth(.01, .12, S.sleeve) + .030 * smooth(.16, .29, S.sleeve)) * (1 - smooth(.15, .5, S.drop));
/** Рукав: от какого и до какого пути по руке (м от плеча) он идёт. */
export function sleeveSpan(S, len, elbow) { const a = lerp(-.018, .085, smooth(.05, .9, S.drop)), end = knots([[.15, -.01], [.22, .02], [.3, .085], [.42, elbow * .62], [.55, elbow - .012], [.75, lerp(elbow, len, .52)], [1, len - .006]], S.sleeve); return { a, b: Math.max(end, a + lerp(.01, .10 + .10 * clamp(S.sleeve / .55), smooth(.1, .6, S.drop))) }; }
export const hasSleeve = (S) => S.sleeve > .235 || (S.drop > .5 && S.sleeve > .1);   // короче 3 см рукав рвётся о плечо: там остаётся широкая бретель

// ───────────────────────────── палец ─────────────────────────────
const MAGNET = .03;     // насколько близко к имени цепляет щелчок
const LEAP = { sleeve: ['strap', 'cap'] };   // между этими именами форме стоять негде: палец перещёлкивает с одного на другое
/** Значение с магнитом: возвращает [значение, имя|null]. */
export function snapTo(kind, x) {
  for (const [name, at] of SNAPS[kind]) if (Math.abs(x - at) < MAGNET) return [at, name];
  if (LEAP[kind]) { const [a, b] = LEAP[kind].map((n) => SNAPS[kind].find((s) => s[0] === n)); if (x > a[1] && x < b[1]) { const [name, at] = x < (a[1] + b[1]) / 2 ? a : b; return [at, name]; } }
  return [x, null];
}
