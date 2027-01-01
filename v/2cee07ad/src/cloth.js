// cloth.js — физика ткани: XPBD-сетка вокруг тела (юбка, распашной слой) и опора под ней. Чистый JS без three.
//
// Сетка nu × nv: столбцы — нить основы вниз, строка 0 приколота к талии. Топология постоянна, форма меняется длинами покоя.
// Кадр делится на такты ~1/120 с (силы: воздух, память формы, тяжесть) по два подшага (связи, столкновения).
// Связи обходятся «через одну» (чёт-нечёт): соседние не делят точку, поэтому процессор считает их внахлёст — втрое быстрее цепочки.
// Растяжение без корня: (d² − L²)/(d² + L²) ≈ 1 − L/d — точно у длины покоя и ограничено вдали от неё, поэтому не взрывается.
// Порядок в подшаге: изгиб → сдвиг → основа → уток → привязи → тело: последними стоят те, что важнее глазу.
// Это эталон. Там, где браузер умеет SIMD, тот же счёт ведут быстрые ядра (cloth-simd.js, подключает garment-skirt.js через Cloth.fast): правишь физику здесь — повтори там.
import { TAU, smooth } from './util.js';

export const CLOTH = {
  // Сколько процессора можно тратить (garment.load): такт, с; подшагов в такте; больше тактов в кадре не считаем — длинный кадр удлиняет такт, а не работу; сколько раз за подшаг стянуть основу: на редком такте она иначе тянется в твирле
  load: [{ tick: 1 / 120, subs: 2, max: 5, warps: 1 }, { tick: 1 / 60, subs: 2, max: 2, warps: 2 }, { tick: 1 / 60, subs: 1, max: 2, warps: 3 }],
  dtMax: .05, beat: .25,     // с: длиннее кадра не бывает; за сколько покой привыкает к новой длине такта
  firm: [.6, .8],            // вернули точный счёт посреди движения: за сколько секунд основа набирает жёсткость и на сколько она сперва мягче — иначе растянутая ткань стягивается рывком
  calm: [.25, .60],          // м/с: медленнее первого ткань в покое, быстрее второго — в движении (см. step). Меряет скорость до связей: у спокойной ткани это 0,08–0,22
  g: 9.81,
  air: .72,                  // ½·ρ·Cd воздуха, кг/м³: делится на массу ткани — шифон парит, бархат падает
  squeeze: .22,              // сопротивление сжатию против растяжения: ткань мнётся, а не распирается
  order: .14, orderRim: 4.3, // складка не выворачивается: соседние нити идут вокруг тела по порядку, не ближе этой доли шага ткани; у границы разлёта — во столько раз дальше, чтобы подол шёл волной, а не щелью
  tether: 1.004,             // насколько нить основы может вытянуться от талии
  hoop: 1.01, hoopMax: .03,  // насколько строка может растянуться по окружности; больше этой доли за подшаг не стягиваем
  floorY: .005, floorGrip: .30, floorMu: .15,   // высота ткани над полом; сухое трение: лежащий шлейф стоит (доля хода за подшаг), но держит его не больше собственного веса на этот коэффициент — на ходу он скользит следом, а не тянет подол назад, под туфлю
  grip: .19, legGrip: .12,   // трение: о тело — за такт, о ноги — за подшаг; относительно самого тела
  skin: .004,                // слой ткани над ногой, м
  part: 0,                   // м/с: насколько быстрее самой юбки может отойти вытолкнутый из неё верхний слой: провал исправляется перестановкой, а не броском
  clingAt: .10,              // м: до такого просвета верхний слой ещё держится за нижний — между ними не успевает войти воздух
  vmax: 14,                  // м/с: предохранитель от рывков
  farMax: 2.2,               // м: дальше от талии точка не бывает — вернуть
  rim: [2800, 44],            // край твирла: тяга к оси дальше границы rimR, 1/с² на метр, и гашение разлёта, 1/с — подол не вылетает из узкого кадра, лишняя ткань уходит в волну
  lying: .06,                // м: шлейф, лежащий на полу ниже этого, не разглаживаем — мелкая рябь сошлась бы в одну высокую петлю
  fold: [.7, .5],           // нить основы не складывается пополам: ближе этой доли квадрата длины через одну точку её распирает с такой силой
  inner: .15,                // внутреннее трение: за такт точка на эту долю берёт скорость соседей по утку. Мелкая складка не звенит и не щёлкает от каждого вздоха, а большая волна твирла остаётся
  unknot: [.5, .5, 2],       // точка, у которой нить повернула назад, за такт сходится к соседям на эту долю: [основа, уток, 1/cos² перегиба, с которого поправка целиком — 135°]. Иначе вывернутая ямка живёт секундами, а сжатая сторона идёт гребёнкой
  unknotCalm: [.2, .2, 1],   // в покое — только эта доля поправки; от второго до третьего, м/с, она растёт до полной. Тугую складку связи каждый такт возвращают на место, и полная поправка дрожала бы в ней вечно
  cap: [900, 30],            // потолок подола: тяга вниз выше границы cap, 1/с² на метр, и гашение взлёта, 1/с — рывок не задирает юбку выше бёдер
};

export const RY = 48;               // уровней в таблице опоры
export const LEG_LEVELS = 40, LEG_N = 12, HIP_D = 16;   // высот в таблице ног, чисел на высоту, сторон в таблице бёдер

/** Опора: тело и подъюбник по высоте в системе таза, радиус — ряд cos kθ. Обновляет Skirt, читает Cloth. */
export class Support {
  static fast = null;                                      // (P) → память ядер, где лежат точки P, или null: тогда clearLegs считает сам
  constructor() {
    this.y0 = 0; this.y1 = 1.1; this.n = RY; this.f = new Float32Array(RY * 6); this.cz = new Float32Array(RY); this.rm = new Float32Array(RY); this.sl = new Float32Array(RY); this.k = new Float32Array(RY).fill(1);   // радиус = Σ f[q]·cos qθ, центр по z, наибольший радиус (быстрый отсев), наклон стенки, жёсткость
    this.m0 = new Float32Array(12); this.m1 = new Float32Array(12); this.m = new Float32Array(12); this.d = new Float32Array(12);   // кадр таза: [xx xy xz | yx yy yz | zx zy zz | tx ty tz] — столбцы
    this.m0.set([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]); this.m1.set(this.m0); this.m.set(this.m0);
    this.sway = new Float32Array(4);                       // качание колокола: сдвиг подола x, z и скорость
    const legs = () => new Float32Array(LEG_LEVELS * LEG_N), hips = () => new Float32Array(RY * HIP_D);
    this.legs0 = legs(); this.legs1 = legs(); this.legs = legs();   // по высоте в системе таза, на каждую ногу: центр x z, радиус и срез наклонённой трубы — матрица xx xz zz, сжимающая овал в круг
    this.hb0 = hips(); this.hb1 = hips(); this.hb = hips(); this.lo = hips(); this.hbMax = 0;   // бёдра: на сколько живая кожа выходит за опору, по сторонам от переда по кругу; lo — насколько опора может отступить
    this.legTop = .9; this.legsOn = true; this.ver = 0;       // ver растёт, когда ноги встали по-новому
  }
  /** Положение тела в доле t кадра: таз и ноги едут плавно, а не прыгают раз в кадр. */
  at(t, dt, bare = false) {
    const { m0, m1, m, d } = this; for (let i = 0; i < 12; i++) { const v = m0[i] + (m1[i] - m0[i]) * t; d[i] = (m1[i] - m0[i]) * dt; m[i] = v; } if (bare) return;   // bare — без таблиц: быстрые ядра ведут их сами
    if (this.legsOn) { const a = this.legs0, b = this.legs1, o = this.legs; for (let i = 0; i < o.length; i++) o[i] = a[i] + (b[i] - a[i]) * t; }
    if (this.hbMax > 0) { const a = this.hb0, b = this.hb1, o = this.hb; for (let i = 0; i < o.length; i++) o[i] = a[i] + (b[i] - a[i]) * t; }
  }
  /** Вывести n точек P от номера from из пары ног этого кадра — тот же овал, что в Cloth.collide, со слоем pad. Для того, что физика не ведёт: опоры оборок и рисуемой ткани — сглаженные, они срезают бугор над коленом и туфлей. */
  clearLegs(P, from, n, pad = 0, reach = .24) {
    if (!this.legsOn) return; const F = n > 3 && Support.fast && Support.fast(P); if (F) { F.clear(this, P, from, n, pad, reach); return; } const m = this.m1, L = this.legs1, il = (LEG_LEVELS - 1) / this.legTop, far = reach * reach;
    for (let i = from * 3, end = i + n * 3; i < end; i += 3) {
      const X = P[i] - m[9], Y = P[i + 1] - m[10], Z = P[i + 2] - m[11], f = (m[3] * X + m[4] * Y + m[5] * Z) * il; if (f >= LEG_LEVELS - 1.001) continue; const lx = m[0] * X + m[1] * Y + m[2] * Z, lz = m[6] * X + m[7] * Y + m[8] * Z, g = f < 0 ? 0 : f | 0, t = f < 0 ? 0 : f - g, a = g * LEG_N, b = a + LEG_N;
      const xl = L[a] + (L[b] - L[a]) * t, zl = L[a + 1] + (L[b + 1] - L[a + 1]) * t, ex = L[a + 6] + (L[b + 6] - L[a + 6]) * t - xl, ez = L[a + 7] + (L[b + 7] - L[a + 7]) * t - zl, px = lx - xl, pz = lz - zl, h = (px * ex + pz * ez) / (ex * ex + ez * ez + 1e-9), c = h < 0 ? 0 : h > 1 ? 1 : h; if ((px - ex * c) ** 2 + (pz - ez * c) ** 2 > far) continue;
      const rl = L[a + 2] + (L[b + 2] - L[a + 2]) * t, rr = L[a + 8] + (L[b + 8] - L[a + 8]) * t, la = L[a + 3] + (L[b + 3] - L[a + 3]) * t, lb = L[a + 4] + (L[b + 4] - L[a + 4]) * t, lc = L[a + 5] + (L[b + 5] - L[a + 5]) * t, ra = L[a + 9] + (L[b + 9] - L[a + 9]) * t, rb = L[a + 10] + (L[b + 10] - L[a + 10]) * t, rc = L[a + 11] + (L[b + 11] - L[a + 11]) * t;
      const ux = (la + ra) * ex + (lb + rb) * ez, uz = (lb + rb) * ex + (lc + rc) * ez; let s = (((la + ra) * px + (lb + rb) * pz) * ux + ((lb + rb) * px + (lc + rc) * pz) * uz) / (ux * ux + uz * uz + 1e-9); s = s < 0 ? 0 : s > 1 ? 1 : s; const R = rl + (rr - rl) * s + pad, qx = px - ex * s, qz = pz - ez * s, ga = la + (ra - la) * s, gb = lb + (rb - lb) * s, gc = lc + (rc - lc) * s, dx = ga * qx + gb * qz, dz = gb * qx + gc * qz, d2 = dx * dx + dz * dz; if (d2 >= R * R) continue;
      const k = R / Math.sqrt(d2 + 1e-8) - 1, mx = qx * k, mz = qz * k; P[i] += m[0] * mx + m[6] * mz; P[i + 1] += m[1] * mx + m[7] * mz; P[i + 2] += m[2] * mx + m[8] * mz;
    }
  }
}

export class Cloth {
  static fast = null;                                      // (cloth) → быстрые ядра для неё или null
  constructor(nu, nv, { closed = true } = {}) {
    const n = nu * nv; this.nu = nu; this.nv = nv; this.n = n; this.closed = closed;
    this.p = new Float32Array(n * 3); this.q = new Float32Array(n * 3); this.v = new Float32Array(n * 3);   // точка, точка в начале подшага, скорость
    this.pin0 = new Float32Array(nu * 3); this.pin1 = new Float32Array(nu * 3);                              // талия в начале и конце кадра
    this.goal = new Float32Array(n * 3);                                                                     // память формы: цель в мире
    // квадраты длин покоя: уток, основа, две диагонали, изгиб через одну; привязь — путь от талии
    this.lu = new Float32Array(n); this.lv = new Float32Array(n); this.l1 = new Float32Array(n); this.l2 = new Float32Array(n); this.bu = new Float32Array(n); this.bv = new Float32Array(n); this.lo = new Float32Array(n); this.th = new Float32Array(n); this.girth = new Float32Array(nv);
    this.now = { lv: this.lv, l1: this.l1, l2: this.l2, bv: this.bv, th: this.th };                          // длины, по которым идёт счёт: покоя или с подобранным шлейфом (tuck)
    this.nrm = new Float32Array(n * 3);
    this.gu = new Float32Array(nu * 2); this.gv = new Float32Array(nv * 2);                                  // сквозняк по столбцам и строкам
    this.k = { stretch: .95, warp: 1, shear: .16, bendU: .05, bendV: .03, drive: 40, driveTop: .5, air: 4, damp: .3, gust: .12, squeeze: CLOTH.squeeze, layer: 0, iron: 0, press: 0 };
    this.wind = new Float32Array(3); this.gust = 0; this.swirl = 0; this.cling = 0; this.carryX = this.carryZ = this.pump = 0; this.rimR = 9; this.rimK = 0;   // граница разлёта (м) и её сила 0..1; ветер и его порывы, м/с; закрутка воздуха вместе с фигурой, рад/с; воздух, который идёт вместе с ней, м/с; pump — вертящаяся юбка гонит воздух наружу, 1/с
    this.support = null; this.under = null;                // опора и нижний слой (другая Cloth)
    this.twist = new Float32Array(nv);                     // отставание строки от тела по углу
    this.hold = new Float32Array(nv).fill(40);              // сила памяти формы по строкам, 1/с²: там, где ткань по фигуре, — крепко
    this.floor = null;                                     // своя высота пола у точки (складки шлейфа лежат рябью)
    this.give = new Float32Array(nv).fill(1);              // насколько строка поддалась шагу: множитель квадрата длины утка
    this.snug = new Float32Array(nv).fill(1); this.eff = new Float32Array(nv).fill(1);   // сколько ширины строка подобрала в твирле (тоже к квадрату) и оба множителя вместе
    this.spin = new Float32Array(nv);                      // угловое ускорение строки, рад/с²: не даёт юбке намотаться на ноги
    this.cap = new Float32Array(nv).fill(9);               // выше этой высоты (мир, м) строка не взлетает
    this.ver = 0; this.load = this.was = 0; this.soft = 0; this.beat = CLOTH.load[0].tick; this.time = 0; this.h = 1 / 240; this.speed = 0; this.pace = 0; this.knot = 1;          // средняя скорость относительно воздуха — для шороха; pace — самой ткани, м/с: по ней видно покой
  }

  /** Длины покоя из целевой формы (любая система координат). slack — запас ширины (сколотое сидит свободнее), warpK — усадка нити вниз под вес ткани. */
  setRest(t, slack = 1, warpK = 1) {
    const { nu, nv, lu, lv, l1, l2, bu, bv, lo, th, girth, closed } = this, s2 = slack * slack, w2 = warpK * warpK; this.ver++;
    const d2 = (i, j) => { const x = t[i * 3] - t[j * 3], y = t[i * 3 + 1] - t[j * 3 + 1], z = t[i * 3 + 2] - t[j * 3 + 2]; return x * x + y * y + z * z; };
    for (let r = 0; r < nv; r++) {
      const b = r * nu; let g = 0;
      for (let c = 0; c < nu; c++) {
        const i = b + c, e = b + (c + 1) % nu, e2 = b + (c + 2) % nu, wrap = closed || c < nu - 1;
        lu[i] = wrap ? Math.max(1e-7, d2(i, e) * s2) : 1e-7; bu[i] = closed || c < nu - 2 ? Math.max(1e-7, d2(i, e2) * s2) : 1e-7; if (wrap) { const l = Math.sqrt(lu[i]); g += l; lo[i] = l * CLOTH.order; }
        if (r < nv - 1) { lv[i] = Math.max(1e-7, d2(i, i + nu) * w2); l1[i] = wrap ? Math.max(1e-7, d2(i, e + nu)) : 1e-7; l2[i] = wrap ? Math.max(1e-7, d2(e, i + nu)) : 1e-7; }
        if (r < nv - 2) bv[i] = Math.max(1e-7, d2(i, i + nu * 2) * w2);
        th[i] = r ? th[i - nu] + Math.sqrt(lv[i - nu]) : 0;
      }
      girth[r] = g;
    }
  }

  /** Подобрать шлейф: нить длиннее base укорачивается на долю k своего лишка. В твирле лишней длине некуда лечь — граница разлёта ближе, и плотная ткань мнётся клочьями. */
  tuck(k, base) {
    const { nu, nv, lu, lv, l1, l2, bv, th } = this; this.ver++; if (!(k > 0)) { this.now = { lv, l1, l2, bv, th }; return; } const buf = () => new Float32Array(nu * nv), T = this.tucked || (this.tucked = { lv: buf(), l1: buf(), l2: buf(), bv: buf(), th: buf(), f: new Float32Array(nu) }), F = T.f, end = (nv - 1) * nu;
    for (let c = 0; c < nu; c++) { const L = th[end + c]; F[c] = L > base ? 1 - k * (1 - base / L) : 1; }
    for (let r = 0; r < nv; r++) for (let c = 0; c < nu; c++) { const i = r * nu + c, e = c + 1 < nu ? c + 1 : 0, f = F[c], a = f * f, m = (f + F[e]) * .5, d = lu[i] * (1 - m) + (lv[i] + lv[r * nu + e]) * .5 * (m * m - m); T.lv[i] = lv[i] * a; T.bv[i] = bv[i] * a; T.th[i] = th[i] * f; T.l1[i] = Math.max(1e-7, l1[i] * m + d); T.l2[i] = Math.max(1e-7, l2[i] * m + d); }   // диагонали — как в shear
    this.now = T;
  }

  /** Поставить ткань точно в цель и погасить скорость. */
  reset(world) { this.p.set(world); this.q.set(world); this.v.fill(0); const m = this.nu * 3; for (let i = 0; i < m; i++) this.pin0[i] = this.pin1[i] = world[i]; }

  /** Перенести ткань вместе с телом (после прыжка камеры или долгой паузы): p' = B·A⁻¹·p, скорости гасим. */
  carry(a, b) {
    const { p, v, q, n, pin0 } = this, mv = (o, i) => { const x = o[i] - a[9], y = o[i + 1] - a[10], z = o[i + 2] - a[11], lx = a[0] * x + a[1] * y + a[2] * z, ly = a[3] * x + a[4] * y + a[5] * z, lz = a[6] * x + a[7] * y + a[8] * z; o[i] = b[0] * lx + b[3] * ly + b[6] * lz + b[9]; o[i + 1] = b[1] * lx + b[4] * ly + b[7] * lz + b[10]; o[i + 2] = b[2] * lx + b[5] * ly + b[8] * lz + b[11]; };
    for (let i = 0; i < n * 3; i += 3) mv(p, i); for (let i = 0; i < pin0.length; i += 3) mv(pin0, i); q.set(p); v.fill(0);
  }

  /** Кадр длиной dt: такты с силами, внутри — подшаги. От длины такта зависит, насколько ткань провисает, а кадры на телефоне неровные: в покое такт — средний за последнюю секунду, иначе платье вздрагивает в ритме кадров; в движении такты точно ложатся в кадр. */
  step(dt, now = 0) {
    if (this.load < this.was) this.soft = 1; this.was = this.load; if (this.soft > 0) this.soft = Math.max(0, this.soft - dt / CLOTH.firm[0]);
    const S = this.support, { tick, subs, max } = CLOTH.load[this.load], ticks = Math.min(max, Math.max(1, Math.round(dt / tick))), H0 = Math.min(dt, CLOTH.dtMax) / ticks, H = H0 + ((this.beat += (H0 - this.beat) * (1 - Math.exp(-dt / CLOTH.beat))) - H0) * (1 - smooth(CLOTH.calm[0], CLOTH.calm[1], this.pace)), h = H / subs, N = ticks * subs; if (!(H0 > 1e-5)) return; { const [low, a, b] = CLOTH.unknotCalm; this.knot = low + (1 - low) * smooth(a, b, this.pace); } for (let r = 0; r < this.nv; r++) this.eff[r] = this.give[r] * this.snug[r];
    const F = Cloth.fast && Cloth.fast(this), warps = CLOTH.load[this.load].warps; this.h = h; this.breeze(this.time + H0); if (F) { F.enter(this); F.gusts(this); }
    let k = 0; for (let t = 0; t < ticks; t++) { this.time += H0; if (F) F.forces(this, H); else this.forces(H); for (let s = 0; s < subs; s++) { k++; if (S) S.at(k / N, 1 / N, !!F); if (F) F.sub(this, h, k / N, s & 1, s === subs - 1, warps); else this.sub(h, k / N, s & 1, s === subs - 1, warps); } }
    if (F) F.leave(this); this.pin0.set(this.pin1);
  }

  /** Лёгкий сквозняк: бегущие волны по столбцам и строкам — ткань никогда не стоит мёртво. */
  breeze(t) { const { gu, gv, nu, nv } = this; for (let c = 0; c < nu; c++) { const a = c / nu * TAU; gu[c * 2] = Math.sin(a * 2 + t * 1.3) * .6 + Math.sin(a * 5 - t * 2.1 + 1.7) * .4; gu[c * 2 + 1] = Math.cos(a * 3 - t * 1.7) * .6 + Math.sin(a * 4 + t * 2.6) * .4; } for (let r = 0; r < nv; r++) { const f = r / (nv - 1); gv[r * 2] = Math.sin(t * .9 - f * 3.1) * f; gv[r * 2 + 1] = Math.cos(t * .73 - f * 2.6 + 2) * f; } }

  /** Силы такта: тяжесть, давление воздуха по нормали (сразу и сопротивление, и подъёмная сила), память формы. */
  forces(H) {
    const { p, v, goal, nu, nv, gu, gv, nrm, closed, hold } = this, K = this.k, S = this.support, m = S ? S.m : null, wx = this.wind[0], wy = this.wind[1], wz = this.wind[2], gust = (K.gust || 0) + this.gust, air = K.air, sw = this.swirl, pm = this.pump, wcx = wx + this.carryX, wcz = wz + this.carryZ, ox = m ? m[9] : 0, oz = m ? m[11] : 0;
    const G = CLOTH.g * H, dm = Math.max(0, 1 - K.damp * H), vm2 = CLOTH.vmax * CLOTH.vmax, row = nu * 3, R2 = this.rimR * this.rimR, rk = this.rimK * CLOTH.rim[0] * H, rd = this.rimK * (1 - Math.exp(-CLOTH.rim[1] * H)), ck = CLOTH.cap[0] * H, cd = 1 - Math.exp(-CLOTH.cap[1] * H); let sp = 0, go = 0;
    for (let r = 1; r < nv; r++) {
      const b = r * row, up = -row, dn = r < nv - 1 ? row : 0, g0 = gv[r * 2] * gust, g1 = gv[r * 2 + 1] * gust, f = r / (nv - 1), drv = hold[r] * H, swr = sw * (1 - .35 * f), pmr = pm * f, sr = this.spin[r] * H, top = this.cap[r];
      for (let c = 0; c < nu; c++) {
        const i = b + c * 3, e = c < nu - 1 ? i + 3 : closed ? b : i, w = c > 0 ? i - 3 : closed ? b + row - 3 : i, s = i + dn, u = i + up;
        const ax = p[e] - p[w], ay = p[e + 1] - p[w + 1], az = p[e + 2] - p[w + 2], bx = p[s] - p[u], by = p[s + 1] - p[u + 1], bz = p[s + 2] - p[u + 2];
        let nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax; const l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + 1e-12); nx *= l; ny *= l; nz *= l; nrm[i] = nx; nrm[i + 1] = ny; nrm[i + 2] = nz;
        let vx = v[i] * dm, vy = v[i + 1] * dm - G, vz = v[i + 2] * dm;
        // воздух: ветер, сквозняк и вихрь, который юбка тащит за собой
        const px = p[i] - ox, pz = p[i + 2] - oz, rx = vx - wcx - g0 - gu[c * 2] * gust - swr * pz - pmr * px, ry = vy - wy, rz = vz - wcz - g1 - gu[c * 2 + 1] * gust + swr * px - pmr * pz, vn = rx * nx + ry * ny + rz * nz, sp2 = Math.sqrt(rx * rx + ry * ry + rz * rz), a = air * sp2 * H, k = vn * a / (1 + a);
        vx -= nx * k; vy -= ny * k; vz -= nz * k;
        vx += (goal[i] - p[i]) * drv + sr * (p[i + 2] - oz); vy += (goal[i + 1] - p[i + 1]) * drv; vz += (goal[i + 2] - p[i + 2]) * drv - sr * (p[i] - ox);
        if (rk > 0) { const x = p[i] - ox, z = p[i + 2] - oz, d2 = x * x + z * z; if (d2 > R2) { const d = Math.sqrt(d2), out = (vx * x + vz * z) / d, a = ((d - this.rimR) * rk + (out > 0 ? out * rd : 0)) / d; vx -= x * a; vz -= z * a; } }
        if (p[i + 1] > top) { if (vy > 0) vy -= vy * cd; vy -= (p[i + 1] - top) * ck; }
        const q2 = vx * vx + vy * vy + vz * vz; go += q2 < vm2 ? q2 : vm2; if (q2 > vm2) { const z = CLOTH.vmax / Math.sqrt(q2); vx *= z; vy *= z; vz *= z; }
        v[i] = vx; v[i + 1] = vy; v[i + 2] = vz; sp += rx * rx + rz * rz;
      }
    }
    this.speed = Math.sqrt(sp / this.n); this.pace = Math.sqrt(go / this.n);
    // внутреннее трение: чётные точки, потом нечётные — порядок обхода не толкает ткань в сторону
    const kd = CLOTH.inner; for (let r = 1; r < nv; r++) { const b = r * row, last = b + row - 3; for (let o = 0; o < 6; o += 3) for (let i = b + o; i <= last; i += 6) { const w = i > b ? i - 3 : closed ? last : i, e = i < last ? i + 3 : closed ? b : i; v[i] += ((v[w] + v[e]) * .5 - v[i]) * kd; v[i + 1] += ((v[w + 1] + v[e + 1]) * .5 - v[i + 1]) * kd; v[i + 2] += ((v[w + 2] + v[e + 2]) * .5 - v[i + 2]) * kd; } }
  }

  /** Подшаг: предсказать, стянуть связи, вытолкнуть из тела, вывести скорость. Мягкие связи (изгиб, сдвиг) идут через подшаг с двойной силой, опора — на последнем подшаге такта. */
  sub(h, t, odd, last, warps = 1) {
    const { p, q, v, nu, nv, n } = this, K = this.k, row = nu * 3, end = n * 3;
    { const a = this.pin0, b = this.pin1; for (let i = 0; i < row; i++) { q[i] = p[i]; p[i] = a[i] + (b[i] - a[i]) * t; } }
    for (let i = row; i < end; i++) { const x = p[i]; q[i] = x; p[i] = x + v[i] * h; }
    if (odd || last) { this.bendU(K.bendU); this.shear(K.shear); } if (!odd) this.bendV(K.bendV);
    const firm = 1 - CLOTH.firm[1] * this.soft, kw = K.warp * firm, ks = K.stretch * firm; for (let i = warps; i--;) this.warp(kw * .5, kw * CLOTH.squeeze); this.weft(ks * .5, ks * K.squeeze * .5);
    if (last) this.unknot(); this.orderly(); this.limits(); this.collide(last);
    const iv = 1 / h; for (let i = row; i < end; i++) v[i] = (p[i] - q[i]) * iv;
  }

  warp(ks, kc) {
    const { p, nu, nv } = this, { lv } = this.now, row = nu * 3; { let k = 0; for (let i = 0; i < row; i += 3, k++) { const j = i + row, dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], dz = p[j + 2] - p[i + 2], d2 = dx * dx + dy * dy + dz * dz, L = lv[k], s = d2 - L, f = s / (d2 + L) * (s > 0 ? ks : kc) * 2; p[j] -= dx * f; p[j + 1] -= dy * f; p[j + 2] -= dz * f; } }
    for (let r = 1; r < nv - 1; r++) { let i = r * row, j = i + row; for (let k = r * nu, e = k + nu; k < e; k++, i += 3, j += 3) { const x0 = p[i], y0 = p[i + 1], z0 = p[i + 2], x1 = p[j], y1 = p[j + 1], z1 = p[j + 2], dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, d2 = dx * dx + dy * dy + dz * dz, L = lv[k], s = d2 - L, f = s / (d2 + L) * (s > 0 ? ks : kc), ax = dx * f, ay = dy * f, az = dz * f; p[i] = x0 + ax; p[i + 1] = y0 + ay; p[i + 2] = z0 + az; p[j] = x1 - ax; p[j + 1] = y1 - ay; p[j + 2] = z1 - az; } }
  }
  weft(ks, kc) {
    const { p, lu, nu, nv, closed, eff: give } = this, last = closed ? nu : nu - 1;
    for (let r = 1; r < nv; r++) { const b = r * nu, b3 = b * 3, gv = give[r]; for (let o = 0; o < 2; o++) for (let c = o; c < last; c += 2) { const i = b3 + c * 3, j = c === nu - 1 ? b3 : i + 3, x0 = p[i], y0 = p[i + 1], z0 = p[i + 2], x1 = p[j], y1 = p[j + 1], z1 = p[j + 2], dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, d2 = dx * dx + dy * dy + dz * dz, L = lu[b + c] * gv, s = d2 - L, f = s / (d2 + L) * (s > 0 ? ks : kc), ax = dx * f, ay = dy * f, az = dz * f; p[i] = x0 + ax; p[i + 1] = y0 + ay; p[i + 2] = z0 + az; p[j] = x1 - ax; p[j + 1] = y1 - ay; p[j + 2] = z1 - az; } }
  }
  /** Порядок нитей вокруг тела: своих столкновений у сетки нет, без этого складка выворачивается петлёй и видна изнанка. */
  orderly() {
    const { p, lo, nu, nv, closed } = this, S = this.support; if (!S) return; const X = S.m[9], Z = S.m[11], last = closed ? nu : nu - 1, rim = (CLOTH.orderRim - 1) * this.rimK;
    for (let r = 1; r < nv; r++) { const b = r * nu, b3 = b * 3, wide = Math.sqrt(this.eff[r]) * (1 + rim * r / (nv - 1)); for (let o = 0; o < 2; o++) for (let c = o; c < last; c += 2) { const i = b3 + c * 3, j = c === nu - 1 ? b3 : i + 3, xi = p[i], zi = p[i + 2], xj = p[j], zj = p[j + 2], cx = (xi + xj) * .5 - X, cz = (zi + zj) * .5 - Z, w = (xj - xi) * cz - (zj - zi) * cx, q = cx * cx + cz * cz, L = lo[b + c] * wide; if (w > 0 && w * w >= L * L * q) continue; const d = 1 / Math.sqrt(q + 1e-9), k = (L - w * d) * .5 * d, tx = cz * k, tz = cx * k; p[i] = xi - tx; p[i + 2] = zi + tz; p[j] = xj + tx; p[j + 2] = zj - tz; } }
  }
  /** Диагонали клетки. Ряд присобран в √e раз (eff), и длина покоя считается заново: |√e·a + b|² = √e·d² + (e − √e)·a² + (1 − √e)·b². Приближение d² + (e − 1)·a² у косой клетки шлейфа уходило ниже нуля, знаменатель поправки — через ноль, и подол за кадр улетал на метр. */
  shear(ks) {
    const { p, lu, nu, nv, closed, eff: give } = this, { l1, l2, lv } = this.now, row = nu * 3, last = closed ? nu : nu - 1;
    for (let r = 0; r < nv - 1; r++) { const b = r * nu, b3 = b * 3, k = Math.sqrt(give[r]), ka = give[r] - k, kb = 1 - k, wi = r ? ks : 0, wj = r ? ks : ks * 2;
      for (let c = 0; c < last; c++) { const i = b3 + c * 3, j = (c === nu - 1 ? b3 : i + 3) + row, dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], dz = p[j + 2] - p[i + 2], d2 = dx * dx + dy * dy + dz * dz, S = l1[b + c] * k + lu[b + c] * ka + lv[b + c] * kb, L = S > 1e-7 ? S : 1e-7, f = (d2 - L) / (d2 + L), a = f * wi, e = f * wj; p[i] += dx * a; p[i + 1] += dy * a; p[i + 2] += dz * a; p[j] -= dx * e; p[j + 1] -= dy * e; p[j + 2] -= dz * e; }
      for (let c = 0; c < last; c++) { const i = c === nu - 1 ? b3 : b3 + c * 3 + 3, j = b3 + c * 3 + row, dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], dz = p[j + 2] - p[i + 2], d2 = dx * dx + dy * dy + dz * dz, S = l2[b + c] * k + lu[b + c] * ka + lv[b + c] * kb, L = S > 1e-7 ? S : 1e-7, f = (d2 - L) / (d2 + L), a = f * wi, e = f * wj; p[i] += dx * a; p[i + 1] += dy * a; p[i + 2] += dz * a; p[j] -= dx * e; p[j + 1] -= dy * e; p[j + 2] -= dz * e; } }
  }
  bendU(ks) {                             // пары (c, c + 2): четыре прохода с шагом 4 — внутри прохода точки не повторяются
    const { p, bu, nu, nv, closed, eff: give } = this, last = closed ? nu : nu - 2;
    for (let r = 1; r < nv; r++) { const b = r * nu, b3 = b * 3, gv = give[r]; for (let o = 0; o < 4; o++) for (let c = o; c < last; c += 4) { const c2 = c + 2 >= nu ? c + 2 - nu : c + 2, i = b3 + c * 3, j = b3 + c2 * 3, x0 = p[i], y0 = p[i + 1], z0 = p[i + 2], x1 = p[j], y1 = p[j + 1], z1 = p[j + 2], dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, d2 = dx * dx + dy * dy + dz * dz, L = bu[b + c] * gv, f = (d2 - L) / (d2 + L) * ks, ax = dx * f, ay = dy * f, az = dz * f; p[i] = x0 + ax; p[i + 1] = y0 + ay; p[i + 2] = z0 + az; p[j] = x1 - ax; p[j + 1] = y1 - ay; p[j + 2] = z1 - az; } }
  }
  bendV(ks) {
    const { p, nu, nv } = this, { bv } = this.now, row = nu * 3, [sharp, prop] = CLOTH.fold; for (let r = 0; r < nv - 2; r++) { let i = r * row, j = i + row * 2; for (let k = r * nu, e = k + nu; k < e; k++, i += 3, j += 3) { const dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], dz = p[j + 2] - p[i + 2], d2 = dx * dx + dy * dy + dz * dz, L = bv[k], q = d2 < L * sharp ? prop : ks, f = (d2 - L) / (d2 + L) * q, a = r ? f : 0, b = r ? f : f * 2; p[i] += dx * a; p[i + 1] += dy * a; p[i + 2] += dz * a; p[j] -= dx * b; p[j + 1] -= dy * b; p[j + 2] -= dz * b; } }
  }

  /** Узелки: острый перегиб нити — зерно вывернутой ямки, его точка сходится к соседям. Поправка растёт от 90° плавно и не становится скоростью (q едет вместе с p): с порогом «да / нет» и толчком складка вечно скачет через порог и сама раскачивает юбку в покое.
   *  Соседи по строке берутся прежние, до поправки: порядок обхода не тянет складку в сторону.
   *  iron — утюг узкой юбки: так же, но слабее, разглаживает по кругу всё подряд, мелкая рябь гаснет, широкие заломы остаются. */
  unknot() {
    const { p, q, nu, nv, closed, knot } = this, row = nu * 3, [kv0, ku0, full] = CLOTH.unknot, kv = kv0 * knot, ku = ku0 * knot, iron = this.k.iron || 0, press = this.k.press || 0, FL = this.floor;
    for (let r = 1; r < nv; r++) { const b = r * row, dn = r < nv - 1 ? row : 0, g = dn ? press : 0, o0 = p[b], o1 = p[b + 1], o2 = p[b + 2], w0 = closed ? b + row - 3 : b; let ux = p[w0], uy = p[w0 + 1], uz = p[w0 + 2]; for (let c = 0, i = b; c < nu; c++, i += 3) {
      const x = p[i], y = p[i + 1], z = p[i + 2], wx = x - ux, wy = y - uy, wz = z - uz; ux = x; uy = y; uz = z; if (FL && FL[r * nu + c] > 0 && y < CLOTH.lying) continue; const a = i - row, d = i + dn, on = c < nu - 1;
      const ax = x - p[a], ay = y - p[a + 1], az = z - p[a + 2], dx = p[d] - x, dy = p[d + 1] - y, dz = p[d + 2] - z, ex = on ? p[i + 3] - x : closed ? o0 - x : 0, ey = on ? p[i + 4] - y : closed ? o1 - y : 0, ez = on ? p[i + 5] - z : closed ? o2 - z : 0, sv = ax * dx + ay * dy + az * dz, su = wx * ex + wy * ey + wz * ez;   // косинус перегиба основы и утка (без длин)
      let v = 0, u = iron; if (sv < 0) { const k = sv * sv * full / ((ax * ax + ay * ay + az * az) * (dx * dx + dy * dy + dz * dz) + 1e-14); v = k < 1 ? kv * k : kv; } if (su < 0) { const k = su * su * full / ((wx * wx + wy * wy + wz * wz) * (ex * ex + ey * ey + ez * ez) + 1e-14), f = k < 1 ? ku * k : ku; if (f > u) u = f; } if (v + u + g === 0) continue;
      const m = (1 - v) * .5, h = u * m + v * .25, j = g * m + v * .25, X = (ex - wx) * h + (dx - ax) * j, Y = (ey - wy) * h + (dy - ay) * j, Z = (ez - wz) * h + (dz - az) * j; p[i] = x + X; p[i + 1] = y + Y; p[i + 2] = z + Z; q[i] += X; q[i + 1] += Y; q[i + 2] += Z;
    } }
  }

  /** Дальние связи: нить не длиннее своего пути от талии, строка не шире своей ткани. Без них мелкая сетка тянется резиной. */
  limits() {
    const { p, girth, nu, nv, closed } = this, { th } = this.now, row = nu * 3, T = CLOTH.tether, Hp = CLOTH.hoop;
    for (let r = 2; r < nv; r++) { const b = r * row; for (let c = 0, i = b, a = 0; c < nu; c++, i += 3, a += 3) { const dx = p[i] - p[a], dy = p[i + 1] - p[a + 1], dz = p[i + 2] - p[a + 2], d2 = dx * dx + dy * dy + dz * dz, L = th[r * nu + c] * T; if (d2 > L * L) { const f = 1 - L / Math.sqrt(d2); p[i] -= dx * f; p[i + 1] -= dy * f; p[i + 2] -= dz * f; } } }
    if (!closed) return;
    for (let r = 2; r < nv; r++) { const b = r * row; let cx = 0, cz = 0, cy = 0; for (let i = b; i < b + row; i += 3) { cx += p[i]; cy += p[i + 1]; cz += p[i + 2]; } cx /= nu; cy /= nu; cz /= nu; let P = 0; const st = 18; let x0 = p[b + row - st], y0 = p[b + row - st + 1], z0 = p[b + row - st + 2]; for (let i = b; i < b + row; i += st) { const x = p[i], y = p[i + 1], z = p[i + 2], dx = x - x0, dy = y - y0, dz = z - z0; P += Math.sqrt(dx * dx + dy * dy + dz * dz); x0 = x; y0 = y; z0 = z; }   // хорды через 6 столбцов: складки не в счёт, меряем разворот полотна
      const L = girth[r] * Hp * Math.sqrt(this.eff[r]); if (P > L) { const f = Math.min(CLOTH.hoopMax, (1 - L / P) * .8); for (let i = b; i < b + row; i += 3) { p[i] -= (p[i] - cx) * f; p[i + 2] -= (p[i + 2] - cz) * f; } } }
  }

  /** Тело: овалы таза и подъюбника, ноги (пара труб как одно тело — ткань не проваливается между ними), нижний слой, пол. */
  collide(last = true) {
    const { p, q, nu, nv, twist } = this, S = this.support, K = this.k, row = nu * 3, fy = Math.fround(CLOTH.floorY + K.layer * .4), fg = CLOTH.floorGrip;
    if (S && !this.under) {                // верхнему слою тело не нужно: под ним уже лежит юбка
      const m = S.m, d = S.d, x0 = m[0], x1 = m[1], x2 = m[2], y0 = m[3], y1 = m[4], y2 = m[5], z0 = m[6], z1 = m[7], z2 = m[8], tx = m[9], ty = m[10], tz = m[11], { f: F, rm: RM, sl: SL, cz: CZ, k: KK } = S, iv = (S.n - 1) / (S.y1 - S.y0), mx = S.n - 1.001, lay = K.layer, sx = S.sway[0], sz = S.sway[1], HB = S.hb, hm = S.hbMax, grip = CLOTH.grip, top = S.y1, span = 1 / (S.y1 - S.y0), su = this.su, cu = this.cu;
      if (last) for (let r = 1; r < nv; r++) {
        const b = r * row, ct = Math.cos(twist[r]), st = Math.sin(twist[r]);
        for (let c = 0, i = b; c < nu; c++, i += 3) {
          const X = p[i] - tx, Y = p[i + 1] - ty, Z = p[i + 2] - tz, ly = y0 * X + y1 * Y + y2 * Z; let f = (ly - S.y0) * iv; if (f >= mx) continue; if (f < 0) f = 0; const g = f | 0, t = f - g, g1 = g + 1, w = (top - ly) * span, sway = w * w;
          const lx = x0 * X + x1 * Y + x2 * Z - sx * sway, zc = z0 * X + z1 * Y + z2 * Z - sz * sway - (CZ[g] + (CZ[g1] - CZ[g]) * t), q2 = lx * lx + zc * zc, Rm = RM[g] + (RM[g1] - RM[g]) * t + lay + hm; if (q2 >= Rm * Rm) continue;
          let q0 = Math.sqrt(q2 + 1e-10), dx = lx / q0, dz = zc / q0; const nx = su[c] * ct + cu[c] * st, nz = cu[c] * ct - su[c] * st; let side = dx * nx + dz * nz; if (side < .1) { dx = nx; dz = nz; q0 = side < 0 ? -q0 : q0 * side; }   // провалилась за ось — вытаскиваем на свою сторону
          const a = g * 6, e = a + 6, s = 1 - t, c2 = 2 * dz * dz - 1, c3 = 2 * dz * c2 - dz, c4 = 2 * c2 * c2 - 1, c5 = 2 * dz * c4 - c3;
          let R = lay + (F[a] * s + F[e] * t) + (F[a + 1] * s + F[e + 1] * t) * dz + (F[a + 2] * s + F[e + 2] * t) * c2 + (F[a + 3] * s + F[e + 3] * t) * c3 + (F[a + 4] * s + F[e + 4] * t) * c4 + (F[a + 5] * s + F[e + 5] * t) * c5;
          if (hm > 0) { const ax = dx < 0 ? -dx : dx, az = dz < 0 ? -dz : dz, w0 = ax / (ax + az), w = (dz < 0 ? (dx < 0 ? 2 + w0 : 2 - w0) : dx < 0 ? 4 - w0 : w0) * (HIP_D / 4), j = w | 0, k = w - j, h = g * HIP_D, i0 = h + (j & HIP_D - 1), i1 = h + (j + 1 & HIP_D - 1); R += (HB[i0] * s + HB[i0 + HIP_D] * t) * (1 - k) + (HB[i1] * s + HB[i1 + HIP_D] * t) * k; }   // бедро сгибается или отводится — кожа едет за ним
          if (q0 >= R) continue;
          const sl = SL[g] + (SL[g1] - SL[g]) * t, kk = (KK[g] + (KK[g1] - KK[g]) * t) * (R - q0) / (1 + sl * sl), mxl = dx * kk, mzl = dz * kk, myl = sl * kk;   // толкаем по нормали стенки: на куполе ткань лежит, а не съезжает
          p[i] += x0 * mxl + y0 * myl + z0 * mzl; p[i + 1] += x1 * mxl + y1 * myl + z1 * mzl; p[i + 2] += x2 * mxl + y2 * myl + z2 * mzl;
          const lz = zc, bx = d[0] * lx + d[3] * ly + d[6] * lz + d[9], by = d[1] * lx + d[4] * ly + d[7] * lz + d[10], bz = d[2] * lx + d[5] * ly + d[8] * lz + d[11];   // трение: точка на опоре едет вместе с ней
          p[i] -= (p[i] - q[i] - bx) * grip; p[i + 1] -= (p[i + 1] - q[i + 1] - by) * grip * .3; p[i + 2] -= (p[i + 2] - q[i + 2] - bz) * grip;
        }
      }
      if (S.legsOn) {
        const L = S.legs, il = (LEG_LEVELS - 1) / S.legTop, end = nu * nv * 3, lay2 = K.layer + CLOTH.skin, lg = CLOTH.legGrip;
        for (let i = row; i < end; i += 3) {
          const X = p[i] - tx, Y = p[i + 1] - ty, Z = p[i + 2] - tz, ly = y0 * X + y1 * Y + y2 * Z, f = ly * il; if (f >= LEG_LEVELS - 1.001) continue;
          const ff = f < 0 ? 0 : f, g = ff | 0, t = ff - g, a = g * LEG_N, b = a + LEG_N, xl = L[a] + (L[b] - L[a]) * t, zl = L[a + 1] + (L[b + 1] - L[a + 1]) * t, rl = L[a + 2] + (L[b + 2] - L[a + 2]) * t, xr = L[a + 6] + (L[b + 6] - L[a + 6]) * t, zr = L[a + 7] + (L[b + 7] - L[a + 7]) * t, rr = L[a + 8] + (L[b + 8] - L[a + 8]) * t;
          const la = L[a + 3] + (L[b + 3] - L[a + 3]) * t, lb = L[a + 4] + (L[b + 4] - L[a + 4]) * t, lc = L[a + 5] + (L[b + 5] - L[a + 5]) * t, ra = L[a + 9] + (L[b + 9] - L[a + 9]) * t, rb = L[a + 10] + (L[b + 10] - L[a + 10]) * t, rc = L[a + 11] + (L[b + 11] - L[a + 11]) * t;
          // точка против пары труб: где она между ногами (s) — в средней мере, дальше овал этого места
          const lx = x0 * X + x1 * Y + x2 * Z, lz = z0 * X + z1 * Y + z2 * Z, ex = xr - xl, ez = zr - zl, px = lx - xl, pz = lz - zl, ma = la + ra, mb = lb + rb, mc = lc + rc, ux = ma * ex + mb * ez, uz = mb * ex + mc * ez; let s = ((ma * px + mb * pz) * ux + (mb * px + mc * pz) * uz) / (ux * ux + uz * uz + 1e-9); s = s < 0 ? 0 : s > 1 ? 1 : s;
          const R = rl + (rr - rl) * s + lay2, qx = px - ex * s, qz = pz - ez * s, ga = la + (ra - la) * s, gb = lb + (rb - lb) * s, gc = lc + (rc - lc) * s, dx = ga * qx + gb * qz, dz = gb * qx + gc * qz, d2 = dx * dx + dz * dz; if (d2 >= R * R) continue;
          const k = R / Math.sqrt(d2 + 1e-8) - 1, mx = qx * k, mz = qz * k, ax = p[i] + x0 * mx + z0 * mz, ay = p[i + 1] + x1 * mx + z1 * mz, az = p[i + 2] + x2 * mx + z2 * mz;
          p[i] = ax - (ax - q[i] - d[0] * lx - d[3] * ly - d[6] * lz - d[9]) * lg; p[i + 1] = ay; p[i + 2] = az - (az - q[i + 2] - d[2] * lx - d[5] * ly - d[8] * lz - d[11]) * lg;   // нога едет вместе с тазом: трение — относительно неё, а не мира
        }
      }
    }
    if (this.under && last) this.layerOver();
    const FL = this.floor; for (let i = row, e = nu * nv * 3, k = nu; i < e; i += 3, k++) { const h = FL ? Math.fround(FL[k] + fy) : fy, dip = h - p[i + 1]; if (dip >= 0) { const dx = p[i] - q[i], dz = p[i + 2] - q[i + 2], f = Math.min(fg, CLOTH.floorMu * dip / Math.sqrt(dx * dx + dz * dz + 1e-12)); p[i + 1] = h; if (q[i + 1] < h) q[i + 1] = h; p[i] -= dx * f; p[i + 2] -= dz * f; } }   // пол поднимает, но не подбрасывает; лежащая точка стоит ровно на h — число одинарной точности, иначе трение то есть, то нет
  }

  /** Какую долю своей скорости относительно юбки верхний слой теряет за такт. */
  held(h) { return this.cling > 0 ? 1 - Math.exp(-this.cling * h * CLOTH.load[this.load].subs) : 0; }
  /** Нормали нижнего слоя — направление всей складки, а не её склона. Раз за кадр. */
  folds() {
    const U = this.under, B = U.cloth, bn = B.nrm, W = B.nu * 3, N = U.n3 || (U.n3 = new Float32Array(W * B.nv)); if (U.at === B.time) return N; U.at = B.time;
    for (let b = 0; b < N.length; b += W) for (let c = 0, i = b; c < W; c += 3, i += 3) { const l = c < 12 ? i + W - 12 : i - 12, w = c + 15 < W ? i + 15 : i + 15 - W, x = bn[l] + bn[i] + bn[w], y = bn[l + 1] + bn[i + 1] + bn[w + 1], z = bn[l + 2] + bn[i + 2] + bn[w + 2], k = 1 / Math.sqrt(x * x + y * y + z * z + 1e-9); N[i] = x * k; N[i + 1] = y * k; N[i + 2] = z * k; } return N;
  }
  /** Верхний слой лежит на нижнем: сравниваем с точкой нижней сетки того же места кроя, по нормали всей складки — у её склона нормаль смотрит вбок и раскидала бы ткань. cling, 1/с — вблизи слой теряет скорость относительно нижнего: шаг ноги не выбивает полотнище парусом. */
  layerOver() {
    const { p, q, nu, nv, twist, h } = this, soft = CLOTH.part * h, U = this.under, B = U.cloth, bp = B.p, bv = B.v, bnu = B.nu, gaps = U.gaps, mapU = U.u, mapV = U.v, tw = B.twist, hold = this.held(h), far = CLOTH.clingAt, N = this.folds();
    for (let r = 1; r < nv; r++) for (let c = 0; c < nu; c++) {
      const i = (r * nu + c) * 3, fv = mapV[r * nu + c]; if (fv >= B.nv - 1) continue; const r0 = fv | 0, t = fv - r0; let fu = mapU[r * nu + c] + (twist[r] - tw[r0]) / TAU * bnu; fu -= Math.floor(fu / bnu) * bnu; const c0 = (fu | 0) % bnu, s = fu - (fu | 0), c1 = c0 + 1 === bnu ? 0 : c0 + 1, a = (r0 * bnu + c0) * 3, b = (r0 * bnu + c1) * 3, e = a + bnu * 3, g = b + bnu * 3, w0 = (1 - s) * (1 - t), w1 = s * (1 - t), w2 = (1 - s) * t, w3 = s * t;
      const x = bp[a] * w0 + bp[b] * w1 + bp[e] * w2 + bp[g] * w3, y = bp[a + 1] * w0 + bp[b + 1] * w1 + bp[e + 1] * w2 + bp[g + 1] * w3, z = bp[a + 2] * w0 + bp[b + 2] * w1 + bp[e + 2] * w2 + bp[g + 2] * w3, nx = N[a] * w0 + N[b] * w1 + N[e] * w2 + N[g] * w3, ny = N[a + 1] * w0 + N[b + 1] * w1 + N[e + 1] * w2 + N[g + 1] * w3, nz = N[a + 2] * w0 + N[b + 2] * w1 + N[e + 2] * w2 + N[g + 2] * w3;   // непрерывно по месту: ближайший столбец на границе двух дёргал бы точку туда-сюда
      const d = (p[i] - x) * nx + (p[i + 1] - y) * ny + (p[i + 2] - z) * nz, k = gaps[r * nu + c] - d;
      if (hold > 0 && k > -far) { const o = k < 0 ? -k / far : 0, f = hold * (1 - o * o * (3 - 2 * o)); p[i] -= (p[i] - q[i] - (bv[a] * w0 + bv[b] * w1 + bv[e] * w2 + bv[g] * w3) * h) * f; p[i + 1] -= (p[i + 1] - q[i + 1] - (bv[a + 1] * w0 + bv[b + 1] * w1 + bv[e + 1] * w2 + bv[g + 1] * w3) * h) * f; p[i + 2] -= (p[i + 2] - q[i + 2] - (bv[a + 2] * w0 + bv[b + 2] * w1 + bv[e + 2] * w2 + bv[g + 2] * w3) * h) * f; }   // скорость — вслед за нижним
      if (k > 0) {   // контакт неупругий: вытолкнутая точка уходит не быстрее самой юбки, иначе она отскакивает и звенит
        const f = Math.min(k, .03) * .85; p[i] += nx * f; p[i + 1] += ny * f; p[i + 2] += nz * f;
        const away = (p[i] - q[i] - (bv[a] * w0 + bv[b] * w1 + bv[e] * w2 + bv[g] * w3) * h) * nx + (p[i + 1] - q[i + 1] - (bv[a + 1] * w0 + bv[b + 1] * w1 + bv[e + 1] * w2 + bv[g + 1] * w3) * h) * ny + (p[i + 2] - q[i + 2] - (bv[a + 2] * w0 + bv[b + 2] * w1 + bv[e + 2] * w2 + bv[g + 2] * w3) * h) * nz, j = away > soft ? Math.min(f, away - soft) : 0; q[i] += nx * j; q[i + 1] += ny * j; q[i + 2] += nz * j; }
    }
  }
  /** То же для цели t верхнего слоя над целью нижнего bt, до начала движения: выводит её наружу и разглаживает поправку. out — буфер поправок. */
  clear(t, bt, out) {
    const { nu, nv } = this, U = this.under, B = U.cloth, bnu = B.nu, bnv = B.nv, N = out.n || (out.n = new Float32Array(bnu * bnv * 3)), D = out.d || (out.d = new Float32Array(nu * nv * 3)), T = out.t || (out.t = new Float32Array(nu * nv * 3)); D.fill(0);
    for (let r = 0; r < bnv; r++) for (let c = 0; c < bnu; c++) { const i = (r * bnu + c) * 3, e = (r * bnu + (c + 1) % bnu) * 3, w = (r * bnu + (c + bnu - 1) % bnu) * 3, s = r < bnv - 1 ? i + bnu * 3 : i, u = r ? i - bnu * 3 : i, ax = bt[e] - bt[w], ay = bt[e + 1] - bt[w + 1], az = bt[e + 2] - bt[w + 2], bx = bt[s] - bt[u], by = bt[s + 1] - bt[u + 1], bz = bt[s + 2] - bt[u + 2], nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax, l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + 1e-12); N[i] = nx * l; N[i + 1] = ny * l; N[i + 2] = nz * l; }
    let worst = 0; for (let r = 1; r < nv; r++) for (let c = 0; c < nu; c++) {
      const k = r * nu + c, i = k * 3, fv = Math.min(bnv - 1.001, U.v[k]), r0 = fv | 0, h = fv - r0, fu = U.u[k] % bnu, c0 = fu | 0, s = fu - c0, c1 = (c0 + 1) % bnu, a = (r0 * bnu + c0) * 3, b = (r0 * bnu + c1) * 3, e = a + bnu * 3, g = b + bnu * 3, l = ((r0 + 1) * bnu + (c0 + bnu - 4) % bnu) * 3, w = ((r0 + 1) * bnu + (c0 + 5) % bnu) * 3, w0 = (1 - s) * (1 - h), w1 = s * (1 - h), w2 = (1 - s) * h, w3 = s * h; let nx = N[l] + N[e] + N[w], ny = N[l + 1] + N[e + 1] + N[w + 1], nz = N[l + 2] + N[e + 2] + N[w + 2]; const n1 = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + 1e-9); nx *= n1; ny *= n1; nz *= n1;
      const d = (t[i] - bt[a] * w0 - bt[b] * w1 - bt[e] * w2 - bt[g] * w3) * nx + (t[i + 1] - bt[a + 1] * w0 - bt[b + 1] * w1 - bt[e + 1] * w2 - bt[g + 1] * w3) * ny + (t[i + 2] - bt[a + 2] * w0 - bt[b + 2] * w1 - bt[e + 2] * w2 - bt[g + 2] * w3) * nz, m = U.gaps[k] - d; if (m > 0) { D[i] = nx * m; D[i + 1] = ny * m; D[i + 2] = nz * m; if (m > worst) worst = m; }
    }
    for (let q = 0; q < 2; q++) { T.set(D); for (let r = 1; r < nv; r++) for (let c = 0; c < nu; c++) { const i = (r * nu + c) * 3, w = c ? i - 3 : i, e = c < nu - 1 ? i + 3 : i, u = r > 1 ? i - nu * 3 : i, s = r < nv - 1 ? i + nu * 3 : i; for (let x = 0; x < 3; x++) D[i + x] = T[i + x] * .4 + (T[w + x] + T[e + x] + T[u + x] + T[s + x]) * .15; } }
    for (let i = nu * 3; i < nu * nv * 3; i++) t[i] += D[i]; return worst;
  }

  /** Направления столбцов вокруг тела (для вытаскивания глубоко провалившихся точек). */
  setU(us) { const { nu } = this; this.su = new Float32Array(nu); this.cu = new Float32Array(nu); this.u = new Float32Array(us); for (let c = 0; c < nu; c++) { this.su[c] = Math.sin(us[c] * TAU); this.cu[c] = Math.cos(us[c] * TAU); } }

  /** Проверка здоровья: NaN и слишком далёкие точки возвращаются в цель. Возвращает число исправленных. */
  heal() {
    const { p, q, v, goal, n } = this, S = this.support, ox = S ? S.m1[9] : 0, oy = S ? S.m1[10] + .9 : .9, oz = S ? S.m1[11] : 0, F = CLOTH.farMax; let bad = 0;
    for (let i = 0; i < n * 3; i += 3) { const x = p[i] - ox, y = p[i + 1] - oy, z = p[i + 2] - oz, d = x * x + y * y + z * z; if (!(d < F * F)) { bad++; for (let k = 0; k < 3; k++) { p[i + k] = q[i + k] = goal[i + k]; v[i + k] = 0; } } }
    return bad;
  }
}
