// craft.js — руки портнихи: чистая логика реза и шва. Без DOM и three: один и тот же код играет палец, бот auto() и sim.mjs.
// Рез: вдоль мела лежит дорожка. Палец на ней — лезвия идут ровно по мелу, с любой скоростью и на любой ткани. За краем — сперва притормаживают, потом уходят вбок, соразмерно тому, насколько палец за краем; вернулся — снова ровно. Держать можно на дорожке впереди лезвий или за сами ножницы (gripDown, gripMove).
// Шов: удержание — ход машинки, палец влево-вправо поворачивает ткань вокруг иглы. Всё движется от одной фазы иглы.
// Координаты реза — метры стола: x вправо, y вверх по экрану (в мире это −Z). Контур — против часовой, снаружи — обрезок.
import { clamp, lerp, smooth, damp, mulberry32 } from './util.js';

/** Все числа ощущения в одном месте. */
export const FEEL = {
  dt: 1 / 120,             // с — шаг логики
  dtMax: 1 / 15,           // с — больше за вызов не проходит: свёрнутая вкладка не прыгает
  cut: {
    vmax: 0.46,            // м/с — предел скорости лезвий (палец может убежать, ножницы догонят)
    lead: 7.5,             // 1/с — палец на дорожке впереди: лезвия тянутся к нему, и чем он дальше, тем быстрее; на ходу между ними 30–40 px, палец их не закрывает
    grab: 16,              // 1/с — палец держит сами ножницы: идут за ним как привязанные
    accel: 5.0,            // м/с² — разгон: ножницы тяжёлые, но не вязкие
    brake: 11,             // м/с² — торможение, когда палец отпущен или встал
    turn: 9,               // рад/с — быстрее ножницы не поворачиваются, поэтому на углах сами притормаживают
    glide: 0.50,           // на прямой лезвия не щёлкают, а скользят — во столько раз быстрее предела (0,5 — в полтора)
    glideK: [2.6, 6.5],    // 1/м — до этой кривизны впереди скользят в полную силу, с этой — обычный ход
    glideL: 0.055,         // м — столько прямой впереди нужно, чтобы скользить
    rise: 2.4, fall: 7,    // 1/с — как быстро входит в скольжение и выходит из него
    round: 0.0052,         // м — сглаживание углов контура (радиус угла ~8 мм): лезвия не рвутся
    offMax: 0.010,         // м — дальше от линии лезвия не уходят
    settle: 0.009,         // м пути — за сколько лезвия уходят вбок (стоя вбок не ездят)
    home: 0.0035,          // м пути — за сколько возвращаются на мел: палец снова на дорожке — и сразу ровно
    pull: 1,               // во сколько раз круче растёт увод у этой ткани
    good: 0.0012,          // м — до этого отклонения рез идеален
    bad: 0.0062,           // м — от этого отклонения рез плохой
    floor: 0.22,           // оценка самого кривого участка: провалить нельзя
    snip: 0.050,           // м пути на одно смыкание лезвий: обычный ход — 4–6 щелчков в секунду, на пределе 9
    finish: 0.036,         // м — последний кусочек лезвия дорезают сами: палец бросил у самого угла — контур замкнётся
  },
  /** Палец и дорожка. Всё в CSS px: палец одинаков на любом экране. */
  grip: {
    lane: 24,              // полуширина дорожки: палец внутри — увода нет вовсе
    soft: 4,               // столько за краем лезвия только притормаживают
    full: 8,               // и ещё на столько увод растёт от нуля до полного
    slow: 0.60,            // доля хода у того, кто за краем
    lost: [34, 64],        // дальше за краем — встают: палец потерялся, рвать ткань незачем
    ahead: 8,              // коснулся впереди лезвий хотя бы на столько — ведёт по дорожке; сбоку и позади — взялся за сами ножницы
    near: 16, back: 90,    // столько дорожки позади лезвий: на near палец ещё у самых лезвий, до back — держит кольца ножниц, на готовом разрезе; ведёт он лезвия, только когда впереди них
    reach: 170,            // так далеко впереди ищем палец в первую очередь; коснулся дальше — по всей линии
    turn: 18,              // едет поперёк линии — будто дальше от неё на столько: у угла это сразу выбирает нужную сторону
    centre: 240,           // за столько px пути постоянный сдвиг руки, что держит ножницы, перестаёт быть сдвигом
    step: 6,               // быстрый палец разбираем по таким шагам
    unit: 1 / 650,         // м в одном px, когда экрана нет: боты и симулятор
    last: 20,              // палец у самого конца контура, ближе стольких px, — остаток лезвия дорезают сами
    wait: 0.26,            // с — ножницы доехали и стоят, палец ждёт: разбираем, не за углом ли его место
    rest: 1.0,             // с — палец замер за краем: значит, держит ножницы сбоку, и дальше ведёт их отсюда
    over: 12, beyond: 90,  // за углом ищем на beyond px вперёд; место там годится, если оно дальше ближнего не больше чем на over
  },
  sew: {
    rate: 5.6,             // стежков в секунду на изгибе
    fast: 2.0,             // во столько раз быстрее на прямой, пока строчка ровная
    rise: 4.0, fall: 6.5,  // 1/с — как быстро разгоняется и как сбрасывает
    look: 0.020,           // м — за сколько до изгиба сама начинает сбрасывать
    kFree: 1.4, kSlow: 4.6, // 1/м — до этой кривизны впереди ход свободный, с этой — обычный
    straight: 0.50,        // доля прямых в шве: дольше полутора секунд прямая не тянется
    light: 0.28,           // стежок на прямой весит в оценке столько: ровность видна на изгибах
    stitch: 0.0070,        // м — длина стежка (крупнее настоящего, чтобы читался на телефоне)
    lenMin: 0.29, lenMax: 0.33, // м — шов приводится к этой длине: 6–7 секунд хода
    ramp: 0.25,            // с — разгон от удержания
    slow: 0.16,            // с — сброс хода после отпускания; встаёт только с иглой внизу
    crawl: 0.34,           // доля хода, с которой доезжает до «игла внизу»
    feedFrom: 0.30, feedTo: 0.82, // фаза, в которой рейка двигает ткань: игла в это время наверху
    yaw: 0.42,             // рад — поворот ткани при полном отклонении пальца
    yawK: 15,              // 1/с — как быстро ткань слушается пальца
    bend: 0.056,           // м — на сколько ткань «не доворачивает» сама на изгибе (угол = кривизна × bend)
    bendMax: 0.39,         // рад — предел этого увода
    kMax: 9.5,             // 1/м — круче шов не бывает: излом кроя размазывается по длине
    kLive: 7.0,            // 1/м — размах волны там, где крой прямой: длинная прямая получает свои изгибы
    kMean: 6.6,            // 1/м — средняя кривизна до того, как вырезаны прямые: все швы одинаково интересны
    wave: 0.26, soft: 0.022, calm: 0.030, // м — длина этой волны; окно сглаживания изломов; прямой заход в начале
    center: 19,            // 1/м — лапка-направитель мягко возвращает строчку к линии
    offMax: 0.012,         // м — дальше от линии игла не уходит
    good: 0.0015, bad: 0.0080, floor: 0.15, // как у реза
    even: 0.0021,          // м — стежок считается ровным, серия растёт
    auto: 0.90, tail: 0.78, // доля шва, после которой машинка доезжает сама · отпустили палец позже этой — тоже: хвост в несколько стежков игрок считает готовым
    steerPx: 74,           // px — отклонение пальца от точки касания на полный поворот
    gold: 14,              // ровных стежков подряд до полностью золотой нити
    chime: 4,              // каждый четвёртый ровный стежок — нота перезвона, выше предыдущей
    redo: 0.36, seek: 4,   // распарываем столько шва — самое кривое место; концы сдвигаем до стольких стежков, чтобы новая строчка сошлась со старой
  },
  /** Повадки тканей — поправки к cut и sew: у каждого семейства одна под ножницами и одна под иглой. hard 0..1 — насколько ткань труднее хлопка.
   *  Рез: пока палец на дорожке, край не портит ни одна ткань — повадка остаётся в весе, скорости, звуке и отдаче. Вбок ткань добавляет только тому, кто уже за краем. pull — во сколько раз круче растёт увод; slip, from — быстрее from·vmax лезвия сносит наружу, м; drag — отставшие лезвия тянет к пальцу напрямик, через изгиб;
   *  sway, hz, hold — полотно ходит под лезвиями: размах, м, раз в секунду, насколько лезвия идут за ним сами; bite — какую долю хода съедает смыкание; studs — у самой линии лежат крупные пайетки: одна на столько щелчков, от и до; за warn с до неё пайетка вспыхивает; jolt — толчок вбок, если влетели с ходу, м, wane — на каком пути он гаснет, м; soft — доля полного хода: медленнее первой — прошли мягко, быстрее второй — толкнула в полную силу; stop — какая доля хода остаётся после толчка.
   *  Шов: рулю ткань отвечает в тот же кадр, характер — в весе и скорости. rate, fast — ход; yaw — сколько поворота на палец (больше — руль мягче), center — насколько лапка сама возвращает к линии; bend — насколько ткань упирается на изгибе;
   *  nap, tide — ворс доворачивает ткань в одну сторону, рад, волнами через столько метров; breath, sec — ткань дышит: размах, рад, и период, с; hint — на столько секунд раньше это видно на самой ткани;
   *  beads — блёстки на линии: через сколько стежков от и до; warn — за сколько секунд до иглы она вспыхивает (под лапкой её не видно, а пальцу надо успеть отпустить); jab — толчок иглы, если влетели с ходу, м; soft — сколько стежков после отпускания игла идёт мягко. */
  hand: {
    cotton:  { hard: 0,   cut: { pull: 0.92, glide: 0.52 }, sew: { center: 22 } },
    satin:   { hard: 0.4, cut: { lead: 8.6, grab: 18, accel: 7, glide: 0.66, slip: 0.0043, from: 0.56 }, sew: { yaw: 0.52, yawK: 20, center: 10 } },
    chiffon: { hard: 0.4, cut: { sway: 0.0052, hz: 0.85, hold: 0.60, pull: 1.06, glide: 0.58 }, sew: { breath: 0.16, sec: 2.6, hint: 0.45 } },
    brocade: { hard: 0.5, cut: { vmax: 0.42, bite: 0.50, snip: 0.060, accel: 9, brake: 14, pull: 1.16, glide: 0.20 }, sew: { rate: 5.0, fast: 1.9, bend: 0.068, bendMax: 0.41, yaw: 0.44, center: 14 } },
    velvet:  { hard: 0.8, cut: { vmax: 0.35, lead: 6.6, accel: 4.6, snip: 0.058, drag: 0.40, pull: 1.16, glide: 0.30 }, sew: { nap: 0.17, tide: 0.105, hint: 0.45, bendMax: 0.30, fast: 1.7 } },
    sequin:  { hard: 1.0, cut: { jolt: 0.0240, wane: 0.020, studs: [3, 5], warn: 0.20, soft: [0.45, 0.72], stop: 0.42, snip: 0.046, pull: 1.42, glide: 0.24 }, sew: { beads: [8, 13], warn: 0.30, jab: 0.0046, soft: 1.6, fast: 1.45 } },
  },
};
/** Числа шага для семейства ткани: общие плюс повадка. Незнакомое семейство ведёт себя как хлопок. */
export const handOf = (kind, family) => ({ ...FEEL[kind], ...(FEEL.hand[family] || FEEL.hand.cotton)[kind] });

// ───────────────────────────── контур ─────────────────────────────

/** Контур из точек: против часовой, углы скруглены, выборка гуще на изгибах. start — индекс точки, с которой начинаем резать.
 *  Возвращает { n, L, x, y, a, tx, ty, nx, ny, k, vlim, fly }: a — путь от начала, n — внешняя нормаль, vlim — предел скорости по повороту, м/с, fly — 1, где впереди прямая и лезвия могут скользить; последняя точка повторяет первую. */
export function contour(pts, { start = 0, round = FEEL.cut.round, step = 0.005 } = {}) {
  let P = pts.map((p) => [p[0], p[1]]);
  const M0 = P.length; if (Math.hypot(P[0][0] - P[M0 - 1][0], P[0][1] - P[M0 - 1][1]) < 1e-6) P.pop();
  P = P.slice(start % P.length).concat(P.slice(0, start % P.length));
  let area = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; area += a[0] * b[1] - b[0] * a[1]; }
  if (area < 0) P = [P[0], ...P.slice(1).reverse()];
  // 1) частая равномерная выборка
  const M = P.length, cum = new Float64Array(M + 1); for (let i = 0; i < M; i++) cum[i + 1] = cum[i] + Math.hypot(P[(i + 1) % M][0] - P[i][0], P[(i + 1) % M][1] - P[i][1]);
  const L0 = cum[M], D = Math.max(64, Math.round(L0 / 0.0012)), dx = new Float64Array(D), dy = new Float64Array(D);
  for (let i = 0, k = 0; i < D; i++) { const s = i / D * L0; while (cum[k + 1] < s) k++; const t = (s - cum[k]) / Math.max(1e-9, cum[k + 1] - cum[k]), a = P[k % M], b = P[(k + 1) % M]; dx[i] = lerp(a[0], b[0], t); dy[i] = lerp(a[1], b[1], t); }
  // 2) скругление углов: гауссово окно по длине (плавные дуги почти не меняет)
  const sig = round / (L0 / D), R = Math.max(1, Math.ceil(sig * 3)), w = new Float64Array(2 * R + 1); let W = 0; for (let j = -R; j <= R; j++) W += w[j + R] = Math.exp(-j * j / (2 * sig * sig));
  const sx = new Float64Array(D), sy = new Float64Array(D);
  for (let i = 0; i < D; i++) { let x = 0, y = 0; for (let j = -R; j <= R; j++) { const q = (i + j + D * 4) % D, v = w[j + R]; x += dx[q] * v; y += dy[q] * v; } sx[i] = x / W; sy[i] = y / W; }
  // 3) кривизна и шаг выборки: прямые — step, углы — чаще
  const kd = new Float64Array(D), h = L0 / D;
  for (let i = 0; i < D; i++) { const a = (i + D - 2) % D, b = (i + 2) % D, x1 = sx[i] - sx[a], y1 = sy[i] - sy[a], x2 = sx[b] - sx[i], y2 = sy[b] - sy[i]; kd[i] = Math.atan2(x1 * y2 - y1 * x2, x1 * x2 + y1 * y2) / (2 * h); }
  const idx = []; let acc = 1; for (let i = 0; i < D; i++) { let km = 0; for (let j = -5; j <= 5; j++) km = Math.max(km, Math.abs(kd[(i + j + D) % D])); acc += h / clamp(0.13 / (km + 1e-6), 0.0013, step); if (acc >= 1) { idx.push(i); acc -= 1; } }
  const n = idx.length + 1, f = () => new Float32Array(n), C = { n, L: 0, x: f(), y: f(), a: f(), tx: f(), ty: f(), nx: f(), ny: f(), k: f(), vlim: f(), fly: f() };
  for (let i = 0; i < n; i++) { const q = idx[i % (n - 1)]; C.x[i] = sx[q]; C.y[i] = sy[q]; if (i) C.a[i] = C.a[i - 1] + Math.hypot(C.x[i] - C.x[i - 1], C.y[i] - C.y[i - 1]); }
  C.L = C.a[n - 1];
  for (let i = 0; i < n; i++) {
    const q = idx[i % (n - 1)], a = (q + D - 2) % D, b = (q + 2) % D, x = sx[b] - sx[a], y = sy[b] - sy[a], l = Math.hypot(x, y) || 1;
    C.tx[i] = x / l; C.ty[i] = y / l; C.nx[i] = y / l; C.ny[i] = -x / l;
    // кривизна, усреднённая на 26 мм, — от неё зависит, как быстро тут можно вести ножницы
    let ks = 0, c = 0; const r = Math.round(0.013 / h); for (let j = -r; j <= r; j += 2) { ks += kd[(q + j + D * 2) % D]; c++; } C.k[i] = ks / c; C.vlim[i] = Math.min(2, FEEL.cut.turn / (Math.abs(C.k[i]) + 1e-6));
  }
  for (let i = 0; i < n; i++) { let k = 0; for (let j = i; j < n && C.a[j] - C.a[i] < FEEL.cut.glideL; j++) k = Math.max(k, Math.abs(C.k[j])); C.fly[i] = 1 - smooth(...FEEL.cut.glideK, k); }
  return C;
}

/** Индекс отрезка, в который попадает путь a (в метрах). */
export function segAt(C, a) { let lo = 0, hi = C.n - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (C.a[m] <= a) lo = m; else hi = m - 1; } return lo; }
const at = (C, f, a) => { const i = segAt(C, a), t = clamp((a - C.a[i]) / Math.max(1e-9, C.a[i + 1] - C.a[i])); return f[i] + (f[i + 1] - f[i]) * t; };

/** Ближайшая к (x, y) точка контура на участке пути [from, to]; слегка предпочитает близкую к ref. Пишет в out { a, lat, d }: путь, увод по нормали, расстояние.
 *  way { x, y, k } — куда едет палец (длина до 1) и сколько метров стоит ехать поперёк: у угла это сразу выбирает ту сторону, вдоль которой он уже поехал. */
function project(C, x, y, from, to, ref, out, way = null) {
  let best = Infinity; from = Math.max(0, from); to = Math.min(C.L, to);
  for (let i = segAt(C, from); i < C.n - 1 && C.a[i] <= to; i++) {
    const ax = C.x[i], ay = C.y[i], bx = C.x[i + 1] - ax, by = C.y[i + 1] - ay, l2 = bx * bx + by * by || 1e-12, t = clamp(((x - ax) * bx + (y - ay) * by) / l2), px = ax + bx * t, py = ay + by * t;
    const a = clamp(lerp(C.a[i], C.a[i + 1], t), from, to), r = (x - px) ** 2 + (y - py) ** 2, d = r + ((a - ref) * 0.16) ** 2 + (way ? (way.k * (1 - way.x * C.tx[i] - way.y * C.ty[i])) ** 2 : 0);
    if (d < best) { best = d; out.a = a; out.d = Math.sqrt(r); out.lat = (x - px) * lerp(C.nx[i], C.nx[i + 1], t) + (y - py) * lerp(C.ny[i], C.ny[i + 1], t); }
  }
  return out;
}

// ───────────────────────────── рез ─────────────────────────────

/** Новый рез. pts — [[x, y]…] в метрах стола или готовый contour(). opt: { start, seed, family — семейство ткани }.
 *  st: s 0..1 — пройдено; x, y, ang — где лезвия и куда смотрят; off — увод от линии, м (+ наружу); acc 0..1; done;
 *  over — на сколько px палец за краем дорожки, side — с какой стороны (+ наружу); lat — насколько он в стороне от мела, м; go 0..1 — лезвия скользят по прямой, не щёлкая;
 *  own — куда тянет сама ткань, м: на дорожке это только вид и звук; wave — на сколько полотно сейчас сдвинуто под лезвиями, м; F — числа этой ткани;
 *  studs — крупные пайетки у линии, stud — какая следующая, bump — чем кончилась последняя встреча: ±номер (минус — прошли мягко);
 *  v — м/с; snips — сомкнулись раз; ph 0..1 — раскрытие лезвий внутри одного смыкания; aim — докуда ведёт палец, м. */
export function cutNew(pts = DEMO.patterns[0].pts, opt = {}) {
  const C = pts.x ? pts : contour(pts, opt), F = handOf('cut', opt.family);
  return { C, L: C.L, s: 0, a: 0, x: C.x[0], y: C.y[0], nx: C.nx[0], ny: C.ny[0], ang: Math.atan2(C.ty[0], C.tx[0]), off: 0, slope: 0, v: 0, go: 0, acc: 1, sum: 0, done: false, snips: 0, ph: 0, aim: 0, lat: 0, over: 0, side: 1, down: false,
    edge: new Float32Array(C.n), cutTo: 0, seed: opt.seed || 1, family: opt.family || 'cotton', F, own: 0, wave: 0, amp: 0, tw: 0, jolt: 0, studs: studsOf(C, F, opt.seed || 1), stud: 0, bump: 0, pace: 0, hand: null, _bot: null };
}
/** Крупные пайетки у линии: k — на каком щелчке, side — куда толкнёт (+ наружу; лежит с другой стороны), big — размер, lit — вспыхнула, met — 0 впереди, 1 прошли мягко, 2 влетели. На углах их нет: там ножницы и так идут тихо. */
function studsOf(C, F, seed) { const out = []; if (!F.studs) return out; const r = mulberry32(seed * 613 + 5), step = () => Math.round(lerp(F.studs[0], F.studs[1], r())); for (let k = step(); k * F.snip < C.L - F.finish - F.snip; k += step()) { const i = segAt(C, k * F.snip), o = { k, a: k * F.snip, side: r() < 0.5 ? -1 : 1, big: lerp(0.8, 1, r()), lit: false, met: 0 }; if (C.vlim[i] >= F.vmax * 0.98) out.push(o); } return out; }

/** Насколько палец, что на over px за краем дорожки, уводит лезвия, 0..1: сперва (soft) не уводит вовсе, дальше — соразмерно. */
export const drift = (over, pull = 1) => clamp((over - FEEL.grip.soft) / FEEL.grip.full * pull);
/** Точка на расстоянии lat от линии в месте a. */
const beside = (C, a, lat, out) => { const i = segAt(C, a), t = clamp((a - C.a[i]) / Math.max(1e-9, C.a[i + 1] - C.a[i])); out.x = lerp(C.x[i], C.x[i + 1], t) + lerp(C.nx[i], C.nx[i + 1], t) * lat; out.y = lerp(C.y[i], C.y[i + 1], t) + lerp(C.ny[i], C.ny[i + 1], t) * lat; return out; };

/** Рука. Палец держит ножницы двумя способами: «по дорожке» — он сам на линии впереди лезвий, они идут к нему (on — палец у линии, at — в каком месте, d и lat0 — как далеко от мела);
 *  «за собой» — взялся за ножницы, и они повторяют его движение (точка палец + ox, oy: to — где она на линии, e и lat1 — как далеко от мела). Что он имел в виду, не гадаем: за край дорожки палец вышел только тогда, когда вышел по обоим счётам, и настолько, насколько меньший из них.
 *  line — чьё место на линии ведёт лезвия; спор решается, только когда ведущий за краем, а другой — нет. Памяти об уводе нет: вернулся — сразу ровно. */
const newHand = () => ({ grip: true, down: false, x: 0, y: 0, u: 1, on: false, line: false, end: false, at: 0, d: 0, lat0: 0, to: 0, e: 0, lat1: 0, ox: 0, oy: 0, rx: 0, ry: 0, wx: 0, wy: 0, aim: 0, lat: 0, over: 0, side: 0, still: 0, calm: 0, _w: { x: 0, y: 0, k: 0 }, _t: { a: 0, lat: 0, d: 0 }, _p: { x: 0, y: 0 } });

/** Палец коснулся стола в (x, y), м; u — метров в одном CSS px. Возвращает руку — её же и подавать в cutStep. */
export function gripDown(st, x, y, u) {
  const F = FEEL.grip, W = F.lane * u, g = st.hand || (st.hand = newHand());
  g.down = true; g.end = g.on = false; g.at = st.a; g.x = x; g.y = y; g.u = u; g.still = g.calm = g._w.x = g._w.y = 0; g._w.k = F.turn * u;
  find(st, g, true); g.line = g.on && g.at > st.a + F.ahead * u;
  if (g.d > W * .6 && past(st, g, x, y, g.d, st.a)) g.end = true; hold(st, g); rule(st, g); return g;
}
/** Палец проехал в (x, y). */
export function gripMove(st, x, y) {
  const g = st.hand; if (!g?.down) return g; const x0 = g.x, y0 = g.y, m = Math.hypot(x - x0, y - y0); if (m < .02 * g.u) return g; if (m > .5 * g.u) g.calm = 0;
  const n = clamp(Math.ceil(m / (FEEL.grip.step * g.u)), 1, 40); for (let i = 1; i <= n; i++) slide(st, g, lerp(x0, x, i / n), lerp(y0, y, i / n), m / n, i === n); return g;
}
/** Палец ушёл: лезвия дойдут до места, куда он их привёл. Ушёл из-за края — остаются, где стоят. */
export function gripUp(st) { const g = st?.hand; if (!g?.down) return; g.down = false; if (g.over > 0 && !g.end) g.aim = st.a; g.over = 0; }
/** Контур замкнут: рука (она у места at линии, в d от неё) уже повернула за его конец, на первую сторону, — осталось дорезать. */
const past = (st, g, x, y, d, at) => { const F = FEEL.grip, C = st.C, u = g.u, T = g._t; if (C.L - st.a > F.reach * u || C.L - at > F.beyond * u) return false; project(C, x, y, 0, F.reach * u, 0, T, g._w); return T.a > F.ahead * u && T.d < Math.min(d, F.lane * u); };
/** Ищем палец на дорожке впереди лезвий; behind — и на готовом разрезе за ними: там пальцу место, только если он держит кольца. Нет его там — дорожка остаётся, какой была. */
function find(st, g, behind) {
  const F = FEEL.grip, C = st.C, u = g.u, W = F.lane * u, T = g._t, to = st.a + F.reach * u; project(C, g.x, g.y, st.a - F.near * u, g.on ? Math.min(to, Math.max(g.at, st.a) + F.beyond * u) : to, clamp(g.at, st.a, to), T, g._w);
  if (T.d > W) { if (!behind) { if (g.on) return; } else { const { a, d, lat } = T; project(C, g.x, g.y, st.a - F.back * u, st.a, st.a, T, g._w); if (T.d > W) { if (g.on) return; T.a = a; T.d = d; T.lat = lat; } } } g.on = T.d <= W; g.at = T.a; g.d = T.d; g.lat0 = T.lat;
}
/** Держит ножницы сбоку, а место под рукой ушло с линии. Либо сдвиг прежний, только ножницы уже на другой стороне угла; либо рука держит кольца, и сдвиг повернулся вместе с ними — ровно такой, какой был при касании (rx, ry — вдоль лезвий и поперёк). Подошло — ошибки нет. Кто ведёт по дорожке, тому кольца ни к чему: вышел — значит, вышел. */
function rings(st, g) {
  const F = FEEL.grip, C = st.C, u = g.u, W = F.lane * u, T = g._t, from = st.a - F.back * .5 * u, to = st.a + F.beyond * .7 * u;
  for (let k = -1; k < (!g.line && Math.hypot(g.rx, g.ry) > W ? 5 : 0); k++) { let { ox, oy } = g; if (k >= 0) { const i = segAt(C, Math.min(C.L, st.a + k * 18 * u)); ox = C.tx[i] * g.rx + C.nx[i] * g.ry; oy = C.ty[i] * g.rx + C.ny[i] * g.ry; }
    project(C, g.x + ox, g.y + oy, from, to, clamp(g.to, from, to), T, g._w); if (T.d <= W && (k < 0 || T.a > st.a - F.near * u)) { g.ox = ox; g.oy = oy; g.to = T.a; g.e = T.d; g.lat1 = T.lat; return; } }
}
/** «За собой» — заново: палец держит точку линии a, в стороне от мела на lat. */
const take = (st, g, a, lat) => { beside(st.C, a, lat, g._p); g.ox = g._p.x - g.x; g.oy = g._p.y - g.y; g.to = a; g.lat1 = lat; g.e = Math.abs(lat); };
/** Каким сдвиг руки был при касании: wx, wy — по столу, rx, ry — вдоль лезвий и поперёк. */
const hold = (st, g) => { const C = st.C, i = segAt(C, st.a); take(st, g, st.a, 0); g.wx = g.ox; g.wy = g.oy; g.rx = g.ox * C.tx[i] + g.oy * C.ty[i]; g.ry = g.ox * C.nx[i] + g.oy * C.ny[i]; };
/** Палец сам и есть та точка, которую держит. */
const same = (g) => { g.ox = g.oy = g.rx = g.ry = 0; g.to = g.at; g.lat1 = g.lat0; g.e = g.d; };
function slide(st, g, x, y, d, last) {
  const F = FEEL.grip, C = st.C, u = g.u, T = g._t, W = F.lane * u, w = g._w, keep = Math.exp(-d / (12 * u)); if (d > 1e-9) { w.x = w.x * keep + (x - g.x) / d * (1 - keep); w.y = w.y * keep + (y - g.y) / d * (1 - keep); } g.x = x; g.y = y; if (g.end) return; // довёл до конца — дальше палец может ехать куда угодно
  if (g.on) { project(C, x, y, Math.max(g.at - d * 1.5 - 8 * u, st.a - F.back * u), g.at + d * 2 + 30 * u, g.at, T, w); g.at = T.a; g.d = T.d; g.lat0 = T.lat; if (T.d > W + F.lost[1] * u || T.a < st.a - (F.back - 1) * u) g.on = false; }
  if (last && !(g.on && g.d <= W)) find(st, g, Math.hypot(g.ox, g.oy) > W); // потерял дорожку и снова на ней — где угодно впереди
  project(C, x + g.ox, y + g.oy, Math.max(st.a - F.back * .5 * u, g.to - d - 40 * u), Math.max(st.a, g.to) + d * 2 + 60 * u, g.to, T, w); g.to = T.a; g.e = T.d; g.lat1 = T.lat;
  if (last && g.e > W) rings(st, g);
  if (g.e <= W && Math.hypot(g.ox, g.oy) > W) { const k = g.lat1 * (1 - Math.exp(-d / (F.centre * u))), i = segAt(C, g.to); g.ox -= C.nx[i] * k; g.oy -= C.ny[i] * k; g.lat1 -= k; g.e = Math.max(0, g.e - Math.abs(k)); } // держит ножницы сбоку, а не ведёт по мелу: привычный сдвиг руки — не ошибка
  if (last && (g.on && past(st, g, x, y, g.d, g.at) || past(st, g, x + g.ox, y + g.oy, g.e, g.to))) g.end = true;
  rule(st, g);
}
/** Чьё место ведёт лезвия и насколько палец за краем. */
function rule(st, g) {
  const F = FEEL.grip, C = st.C, u = g.u; let a = g.on ? Math.max(0, g.d / u - F.lane) : 1e3, b = Math.max(0, g.e / u - F.lane);
  if (g.line) { if (a > 0 && b === 0) { if (!g.on || g.at < st.a + F.ahead * u) { g.line = false; if (g.to < st.a) take(st, g, st.a, 0); } } else if (a === 0 && b > 0) { same(g); b = 0; } }
  else if (a === 0 && g.at > st.a + F.ahead * u) { if (b > 0 || g.to < st.a - F.near * u || Math.hypot(g.ox, g.oy) < F.near * u) { g.line = true; if (b > 0 || g.to < st.a) { same(g); b = 0; } } }
  else if (a === 0 && b > 0 && Math.hypot(g.ox, g.oy) > F.lane * u) { take(st, g, g.to, 0); b = 0; } // палец позади лезвий, на готовом разрезе: держит кольца, и они повернулись вместе с ножницами
  if (a > 0 && b > 0 && g.to < st.a && !(g.on && g.at > st.a)) { project(C, g.x, g.y, st.a - F.back * 2 * u, st.a, st.a, g._t); if (g._t.d <= F.lane * u) { g.over = g.side = 0; g.lat = g._t.lat; g.aim = Math.max(0, st.a - F.near * u); return; } } // вернулся по готовому разрезу — это не промах: ножницы ждут
  const line = a < b || g.line && (a === b || b === 0); g.over = Math.min(a, b); g.lat = line ? g.lat0 : g.lat1; g.side = g.over > 0 ? Math.sign(g.lat) || 1 : 0; g.aim = Math.max(0, line ? g.at : g.to); g.tight = !line; // вёл по дорожке и вышел, а «за собой» всё ещё сходится — лезвия идут туда же, куда шли
  if (g.end || g.over === 0 && g.aim > C.L - F.last * u) { g.end = true; g.over = 0; g.aim = C.L; }
}
/** Ножницы дошли и стоят, палец ждёт или уехал. */
function wait(st, g) {
  const F = FEEL.grip, C = st.C, u = g.u; if (!g.end && !(g.on && g.d <= F.lane * u && g.at > st.a - F.near * u)) { project(C, g.x, g.y, st.a, C.L, st.a, g._t); const T = g._t; if (T.d <= F.lane * u && T.a > st.a + F.ahead * u) { g.on = g.line = true; g.at = T.a; g.d = T.d; g.lat0 = T.lat; same(g); g.still = 0; return rule(st, g); } } // рука уехала дальше, и она на дорожке — где бы ни была, ножницы идут к ней
  if (!g.end && (g.over > 0 || g.tight && g.to < st.a + F.ahead * u) && Math.hypot(g.wx, g.wy) > 0) { const T = g._t; project(C, g.x + g.wx, g.y + g.wy, st.a, st.a + F.beyond * u, st.a, T); if (T.d <= F.lane * (g.over > 0 ? 1 : 2) * u && T.a > st.a + F.ahead * u) { g.line = false; if (T.d <= F.lane * u) { g.ox = g.wx; g.oy = g.wy; g.to = T.a; g.e = T.d; g.lat1 = T.lat; } else take(st, g, T.a, 0); g.still = 0; return rule(st, g); } } // держит сбоку, а место под рукой осталось позади или ушло с линии: меряем от сдвига, какой был при касании
  const line = !g.tight, x = g.x + (line ? 0 : g.ox), y = g.y + (line ? 0 : g.oy), from = line ? g.at : g.to; if (g.over > 0 || g.end) return; if (C.L - from < F.last * 2 * u) { g.end = true; return rule(st, g); }
  // срезал угол внутри дорожки: рядом две стороны, ближняя держит лезвия перед поворотом. Почти поровну — рука уже за углом, ножницы заходят туда сами
  const q = (i) => Math.hypot(C.x[i] - x, C.y[i] - y), i0 = segAt(C, from); let own = q(i0), best = -1; for (let i = i0 + 1; i < C.n && C.a[i] <= from + 12 * u; i++) own = Math.min(own, q(i));
  for (let i = i0 + 2; i < C.n - 1 && C.a[i] <= from + F.beyond * u; i++) { const d = q(i); if (d <= q(i - 1) && d < q(i + 1) && C.a[i] > from + 8 * u && d < F.lane * u && d < own + F.over * u) best = i; }
  if (best < 0) return; g.still = 0; if (line) { g.at = C.a[best]; g.d = q(best); g.lat0 = (x - C.x[best]) * C.nx[best] + (y - C.y[best]) * C.ny[best]; } else take(st, g, C.a[best], 0); rule(st, g);
}
/** Боты и симулятор: точка стола { down, x, y } — тот же палец, что и у игрока, только он всегда ведёт по дорожке: ножницы сбоку не держит. */
const guide = (st, inp) => { const g = st.hand; if (!inp.down) { gripUp(st); return g; } if (g?.down) return gripMove(st, inp.x, inp.y); const h = gripDown(st, inp.x, inp.y, FEEL.grip.unit); h.line = true; same(h); rule(st, h); return h; };
/** Смыкание тугой ткани: 0 — лезвия идут свободно, 1 — жмём. ph — фаза щелчка. */
export const grip = (ph) => smooth(0.34, 0.58, ph) * (1 - smooth(0.90, 1, ph));

/** На сколько вбок от линии в точке a лежит прямая к точке b контура, м (− внутрь изгиба): туда тянет лезвия, если палец убежал вперёд. */
const chord = (C, a, b) => { if (b <= a) return 0; const i = segAt(C, a); return clamp((at(C, C.x, b) - at(C, C.x, a)) * C.nx[i] + (at(C, C.y, b) - at(C, C.y, a)) * C.ny[i], -0.013, 0.013); };

/** Через сколько секунд лезвия дойдут до места to, если рука не притормозит: её недавний ход, повороты на пути и разгон. */
const soon = (st, to) => { const C = st.C, F = st.F; if (to - st.a > F.warn * F.vmax * (1 + F.glide)) return 9; let t = 0, a = st.a, v = Math.max(st.v, 0.05); for (let i = segAt(C, a) + 1; i < C.n && a < to; i++) { const ds = Math.min(to, C.a[i]) - a; if (ds <= 0) continue; v = Math.min(C.vlim[i], Math.max(st.pace, 0.15), Math.sqrt(v * v + 2 * F.accel * ds)); t += ds / v; a += ds; } return t; };

/** Шаг реза. inp — рука из gripDown / gripMove (палец) или { down, x, y } — точка стола, где палец (боты). */
export function cutStep(st, inp, dt) {
  const F = st.F, C = st.C, Q = FEEL.grip; if (st.done) { st.v = 0; return st; }
  dt = clamp(dt, 0, FEEL.dtMax); const g = inp.grip ? inp : guide(st, inp), down = st.down = !!g?.down;
  if (down) {
    if (st.a > g.aim - g.u) { if ((g.still += dt) > Q.wait) wait(st, g); } else g.still = 0;
    if ((g.calm += dt) > Q.rest && g.over > 0) { hold(st, g); g.line = false; rule(st, g); } // замер за краем — взялся заново: дальше ведёт ножницы отсюда
    st.over = g.over; if (g.side) st.side = g.side; st.lat = g.lat;
  } else { st.over = 0; st.lat = damp(st.lat, 0, 10, dt); } // палец ушёл — лезвия доходят туда, где он уже провёл
  st.aim = g ? Math.max(st.a, g.aim) : st.a;
  const { over } = st, slow = lerp(1, Q.slow, smooth(0, Q.soft * 2, over)) * (1 - smooth(Q.lost[0], Q.lost[1], over)), bad = drift(over, F.pull), out = smooth(Q.soft, Q.soft * 2.4, over), tie = down && !g.tight ? F.lead : F.grab;
  for (let left = dt; left > 1e-6; left -= FEEL.dt) {
    const h = Math.min(left, FEEL.dt), tail = C.L - st.a < F.finish, pull = (st.aim - st.a) * tie; // tail — последний кусочек: сами
    st.go += clamp((!tail && over === 0 && pull > F.vmax * 0.9 ? at(C, C.fly, st.a) : 0) - st.go, -F.fall * h, F.rise * h); // палец впереди, линия прямая — лезвия скользят
    const lim = Math.min(F.vmax * (1 + F.glide * st.go), at(C, C.vlim, Math.min(C.L, st.a + 0.006))) * (F.bite ? 1 - F.bite * (1 - 0.6 * st.go) * grip(st.ph) : 1), want = tail ? Math.min(lim, F.vmax * 0.6) : Math.min(lim * slow, pull);
    st.v = want > st.v ? Math.min(want, st.v + F.accel * h) : Math.max(want, st.v - F.brake * h);
    if (F.jolt) st.pace = st.v > st.pace ? st.v : damp(st.pace, st.v, 1.8, h); // недавний ход руки: притормозила на углу — сейчас снова разгонится
    if (F.sway) { st.amp = damp(st.amp, tail ? 0 : clamp(st.v / F.vmax * 1.25), 4.5, h); st.tw += h * F.hz * Math.PI * 2; st.wave = F.sway * st.amp * (Math.sin(st.tw) * 0.8 + Math.sin(st.tw * 1.7 + 1) * 0.2); }
    const da = Math.min(st.v * h, C.L - st.a, tail ? 1 : Math.max(0, st.aim - st.a)); if (da <= 0) { if (st.v < 1e-4) st.v = 0; continue; }
    // повадка ткани: атлас скользит на ходу, бархат тянет к убежавшему пальцу, шифон ходит под лезвиями, пайетки толкают. Пока палец на дорожке, это видно и слышно, но край ровный
    let own = 0; if (F.slip) own += F.slip * smooth(F.from, 1, st.v / F.vmax); if (F.drag) own += F.drag * chord(C, st.a, Math.min(st.aim, st.a + 0.05)); if (F.sway) own -= st.wave * (1 - F.hold); if (F.jolt) own += st.jolt *= Math.exp(-da / F.wane);
    st.own = tail ? 0 : own; const to = tail || !over ? 0 : clamp(st.side * F.offMax * bad + own * out, -F.offMax, F.offMax), off0 = st.off, away = Math.abs(to) > Math.abs(st.off) || to * st.off < 0;
    st.off += (to - st.off) * (1 - Math.exp(-da / (away ? F.settle / (F.bite ? Math.max(0.15, 1 - 0.8 * grip(st.ph)) : 1) : F.home))); if (!to && Math.abs(st.off) < 1e-5) st.off = 0;
    st.slope = damp(st.slope, (st.off - off0) / da, 40, h);
    st.a += da; st.sum += da * lerp(1, F.floor, smooth(F.good, F.bad, Math.abs(st.off)));
    for (let i = st.cutTo; i < C.n && C.a[i] <= st.a + 1e-6; i++) { st.edge[i] = st.off; st.cutTo = i + 1; } // какой вышла кромка в каждой точке
    const c = st.a / F.snip, k = Math.floor(c); st.ph = c - k; const q = st.studs[st.stud]; if (q && !q.lit && soon(st, q.a) < F.warn) q.lit = true;
    if (k > st.snips) { st.snips = k; if (q && k >= q.k) { const hard = smooth(F.soft[0], F.soft[1], st.v / F.vmax); st.jolt = q.side * F.jolt * q.big * lerp(0.12, 1, hard); q.met = hard > 0.5 ? 2 : 1; st.stud++; st.bump = hard > 0.5 ? st.stud : -st.stud; st.v *= lerp(1, F.stop, hard); st.go *= 1 - hard; } }
    if (st.a >= C.L - 1e-5) { st.a = C.L; st.done = true; st.v = st.go = 0; st.edge[C.n - 1] = st.edge[0]; st.cutTo = C.n; break; }
  }
  st.s = st.a / C.L; st.acc = st.a > 0 ? st.sum / st.a : 1;
  const i = segAt(C, st.a), t = clamp((st.a - C.a[i]) / Math.max(1e-9, C.a[i + 1] - C.a[i])), nx = lerp(C.nx[i], C.nx[i + 1], t), ny = lerp(C.ny[i], C.ny[i + 1], t);
  st.x = lerp(C.x[i], C.x[i + 1], t) + nx * (st.off + st.wave); st.y = lerp(C.y[i], C.y[i + 1], t) + ny * (st.off + st.wave); st.nx = nx; st.ny = ny;
  // куда смотрят лезвия: хорда впереди и позади, плюс наклон увода
  const a0 = Math.max(0, st.a - 0.030), a1 = Math.min(C.L, st.a + 0.034); st.ang = Math.atan2(at(C, C.y, a1) - at(C, C.y, a0), at(C, C.x, a1) - at(C, C.x, a0)) - Math.atan(st.slope) * 0.7;
  return st;
}

// ───────────────────────────── шов ─────────────────────────────

// Равномерные отсчёты по длине. У учебной дуги значения уже даны в 1/м на конечном шве.
function sampleCurvature(curv, scale = 1) {
  const raw = new Float32Array(96), m = curv.length;
  if (m < 2) return raw.fill(curv[0] || 0);
  for (let i = 0; i < raw.length; i++) {
    const u = i / (raw.length - 1) * (m - 1), j = Math.min(m - 2, Math.floor(u));
    raw[i] = (curv[j] + (curv[j + 1] - curv[j]) * (u - j)) * scale;
  }
  return raw;
}

/** Кривизна кроя → кривизна для рук. Рисунок изгибов остаётся, но излом (бёдра юбки) размазан, а слишком длинная прямая получает свои изгибы.
 *  Между изгибами — настоящие прямые: на них машинка летит, рука отдыхает. Доля прямых у всех швов одна. */
export function rideable(curv, length, L) {
  const F = FEEL.sew, raw = sampleCurvature(curv, length / L), n = raw.length, ds = L / (n - 1), c = new Float32Array(n), R = Math.ceil(F.soft * 2.6 / ds);
  const sm = (f, q, w) => { let a = 0, b = 0; for (let j = -w; j <= w; j++) { const v = Math.exp(-((j * ds / F.soft) ** 2) / 2); a += f[clamp(q + j, 0, n - 1)] * v; b += v; } return a / b; };
  for (let i = 0; i < n; i++) c[i] = F.kMax * Math.tanh(sm(raw, i, R) / F.kMax);
  // где крой почти прямой — волна; её знак продолжает последний настоящий изгиб
  const w = Math.round(0.030 / ds), live = new Float32Array(n); for (let i = 0; i < n; i++) { let q = 0; for (let j = -w; j <= w; j++) q = Math.max(q, Math.abs(c[clamp(i + j, 0, n - 1)])); live[i] = 1 - smooth(2.2, 5.6, q); }
  let sg = 1; for (let i = 0; i < n; i++) if (Math.abs(c[i]) > 2) { sg = -Math.sign(c[i]); break; } if (live[0] < .5) sg = -sg;
  for (let i = 0; i < n; i++) { const s = i * ds; raw[i] = (c[i] + sg * F.kLive * sm(live, i, R) * Math.sin((s - F.calm) / F.wave * Math.PI * 2)) * smooth(F.calm * .4, F.calm * 1.6, s); }
  let mean = 0; for (let i = 0; i < n; i++) mean += Math.abs(raw[i]) / n; const g = clamp(F.kMean / (mean + 1e-6), .8, 3.2); for (let i = 0; i < n; i++) c[i] = F.kMax * Math.tanh(sm(raw, i, 2) * g / F.kMax);
  // прямые: всё, что ниже порога, распрямляем, остальное снова подтягиваем до полного изгиба; порог — по нужной доле
  const cut = (x0, out) => { let k = 0; for (let i = 0; i < n; i++) { const m = smooth(x0, 1, Math.abs(c[i]) / F.kMax * 1.12); out[i] = Math.sign(c[i]) * F.kMax * m; if (Math.abs(out[i]) < F.kFree) k++; } return k / n; }; let a = 0, b = .95; for (let i = 0; i < 12; i++) { const x = (a + b) / 2; if (cut(x, live) < F.straight) a = x; else b = x; } cut((a + b) / 2, live); return live;
}

/** Новый шов. curv — кривизна по длине (1/м, + влево по ходу), length — м (приводится к FEEL.sew.lenMin..lenMax). opt: { seed, L }.
 *  opt.raw — готовая учебная дуга, без сглаживания, разгона изгибов и обрезки lone.
 *  opt.family — семейство ткани; opt.lone — изгиб один, первый: дальше прямая до конца (самый первый шов в игре). st: s 0..1; v 0..1 — ход машинки; off — игла от линии, м (+ правее линии); acc; done; streak — ровных подряд; n — стежков;
 *  go — во сколько раз ход сейчас быстрее обычного; own — куда доворачивает сама ткань, рад; beads — номера стежков, где на линии лежит блёстка; jab — последняя встреча с ней: ±номер стежка (минус — прошли мягко); soft — игла идёт мягко ещё столько стежков; lit — какая по счёту блёстка вспыхнула: игла вот-вот до неё дойдёт;
 *  ph 0..1 — фаза иглы (0 — внизу); a — подано ткани, м; yaw — на сколько ткань повёрнута от линии хода, рад; auto — доезжает сама. */
export function sewNew(curv = DEMO.seams[0].curv, length = DEMO.seams[0].length, opt = {}) {
  const F = handOf('sew', opt.family), L = opt.L || clamp(length, F.lenMin, F.lenMax), N = Math.max(24, Math.round(L / F.stitch)), seed = opt.seed || 1, r = mulberry32(seed * 977 + 3), beads = [];
  const c = opt.raw ? sampleCurvature(curv) : rideable(curv, length, N * F.stitch);
  if (!opt.raw && opt.lone) { let i = 0; while (i < c.length && Math.abs(c[i]) < F.kFree) i++; const s = Math.sign(c[i] || 1); while (i < c.length && c[i] * s >= F.kFree) i++; for (let j = i; j < c.length; j++) c[j] *= Math.max(0, 1 - (j - i + 1) / 4); }
  if (F.beads) for (let i = 5; i < N * F.auto - 2; i += Math.round(lerp(...F.beads, r()))) beads.push(i);
  const ahead = new Float32Array(c.length), w = Math.ceil(F.look / (N * F.stitch) * (c.length - 1)); for (let i = 0; i < c.length; i++) for (let j = i; j <= Math.min(c.length - 1, i + w); j++) ahead[i] = Math.max(ahead[i], Math.abs(c[j])); // самый крутой изгиб на look впереди
  return sewReset({ curv: c, ahead, L: N * F.stitch, N, hits: new Float32Array(N + 2), heads: new Float32Array(N + 2), qs: new Float32Array(N + 2), ws: new Float32Array(N + 2), met: new Uint8Array(beads.length), seed, family: opt.family || 'cotton', F, beads });
}
/** Шов с чистого листа. Массивы те же. from, to — между какими стежками шьём: весь шов или распоротый участок. */
export function sewReset(st) { for (const a of [st.hits, st.heads, st.qs, st.ws, st.met]) a.fill(0); return Object.assign(st, { from: 0, to: st.N, s: 0, a: 0, v: 0, off: 0, yaw: 0, steer: 0, acc: 1, sum: 0, mass: 0, done: false, streak: 0, best: 0, n: 0, ph: 0, hold: false, auto: false, k: 0, own: 0, go: 1, t: 0, jab: 0, soft: st.F.soft || 0, bead: 0, lit: 0, _bot: null }); }
/** Распороть участок: стежки n0+1..n1 долой, остальные лежат, где лежали, и в оценке остаются. Игла — у последнего целого стежка. */
export function sewRip(st, n0, n1) {
  let q = 0, w = 0; for (let i = 1; i <= st.N; i++) if (i <= n0 || i > n1) { q += st.qs[i]; w += st.ws[i]; } const b = st.beads.findIndex((i) => i > n0); for (let i = 0; i < st.beads.length; i++) if (st.beads[i] > n0 && st.beads[i] <= n1) st.met[i] = 0;
  return Object.assign(st, { from: n0, to: n1, n: n0, a: n0 * st.F.stitch, sum: q, mass: w, acc: w > 0 ? q / w : 1, done: false, auto: false, v: 0, ph: 0, go: 1, off: st.hits[n0], yaw: st.heads[n0], steer: 0, streak: 0, jab: 0, soft: st.F.soft || 0, bead: b < 0 ? st.beads.length : b, lit: 0, _bot: null });
}
/** Снимок шва перед тем, как распороть участок, и возврат к нему: перешито хуже — остаётся как было, и число, и след. */
export const sewKeep = (st) => ({ hits: st.hits.slice(), heads: st.heads.slice(), qs: st.qs.slice(), ws: st.ws.slice(), met: st.met.slice(), sum: st.sum, mass: st.mass, acc: st.acc });
export function sewBack(st, k) { for (const f of ['hits', 'heads', 'qs', 'ws', 'met']) st[f].set(k[f]); return Object.assign(st, { sum: k.sum, mass: k.mass, acc: k.acc, n: st.N, done: true, v: 0, ph: 0 }); }
/** Худший участок сшитого: где кривизна стоила оценке дороже всего. list — швы подряд. → { k — какой шов, n0, n1 — между какими стежками } */
export function sewWorst(list) {
  let best = null; list.forEach((st, k) => { const W = Math.round(st.N * FEEL.sew.redo), loss = (i) => st.ws[i] - st.qs[i]; let s = 0; for (let i = 1; i <= st.N; i++) { s += loss(i); if (i > W) s -= loss(i - W); if (i >= W && (!best || s > best.s + 1e-6)) best = { k, n0: i - W, n1: i, s }; } });
  const st = list[best.k], R = FEEL.sew.seek, calm = (n, a, b) => { let q = n, m = 1e9; for (let i = Math.max(0, n + a); i <= Math.min(st.N, n + b); i++) { const v = Math.abs(st.hits[i]) + Math.abs(i - n) * 1.5e-4; if (v < m) { m = v; q = i; } } return q; };
  best.n0 = best.n0 <= R ? 0 : calm(best.n0, -R, 1); best.n1 = best.n1 >= st.N - R ? st.N : calm(best.n1, -1, R); return best;
}
/** Худшая деталь: какую перекроить, чтобы оценка выросла сильнее всего. */
export const cutWorst = (list) => { let k = 0, m = -1; list.forEach((st, i) => { const v = (1 - st.acc) * st.L; if (v > m + 1e-9) { m = v; k = i; } }); return k; };
/** Кривизна шва в точке a (м), линейно между отсчётами. */
export function curvAt(st, a, c = st.curv) { const u = clamp(a / st.L) * (c.length - 1), i = Math.min(c.length - 2, Math.floor(u)); return c[i] + (c[i + 1] - c[i]) * (u - i); }
/** Насколько здесь можно лететь: 1 — впереди прямая, 0 — изгиб. */
export const openAt = (st, a) => 1 - smooth(st.F.kFree, st.F.kSlow, curvAt(st, a, st.ahead));
/** Сколько секунд шить без остановок от места a до b: по этому auto() выбирает темп показа. */
export function sewTime(st, a = st.a, b = st.to * st.F.stitch) { const F = st.F, n = 48, d = Math.max(0, b - a) / n; let t = 0; for (let i = 0; i < n; i++) t += d / (F.stitch * F.rate * lerp(1, F.fast, openAt(st, a + (i + .5) * d) * .86)); return t; }
/** Куда ткань доворачивает сама, рад: место шва a, время t. С запасом в F.hint секунд то же самое показывает сама ткань — до того, как потянет. */
export const pullAt = (st, a, t) => { const F = st.F; return (F.nap ? F.nap * smooth(0, 2.4 * F.stitch, a) * (0.30 + 0.70 * Math.sin((a / F.tide + st.seed * 0.37) * Math.PI) ** 2) : 0) + (F.breath ? F.breath * Math.sin(t / F.sec * Math.PI * 2) : 0); };
/** Сколько подано к фазе ph: 0 — игла ещё в ткани, 1 — шаг закончен. */
export const feed = (ph) => smooth(FEEL.sew.feedFrom, FEEL.sew.feedTo, ph);

/** Шаг шва. inp: { hold, steer: −1..1 } — steer: палец вправо (+) тянет ближний край ткани вправо. */
export function sewStep(st, inp, dt) {
  const F = st.F; if (st.done) { st.v = 0; st.hold = false; return st; }
  dt = clamp(dt, 0, FEEL.dtMax); const hold = !!inp.hold || st.auto; st.hold = hold; st.steer = st.auto ? damp(st.steer, 0, 8, dt) : clamp(inp.steer || 0, -1, 1);
  for (let left = dt; left > 1e-6 && !st.done; left -= FEEL.dt) {
    const h = Math.min(left, FEEL.dt), moving = st.ph > 0 || hold;
    if (hold) st.v = Math.min(1, st.v + h / F.ramp); else if (moving) st.v = Math.max(F.crawl, st.v - h / F.slow); else st.v = 0;
    if (F.beads && !hold) st.soft = F.soft; // отпустил хоть на миг — игла уже идёт мягко, ждать конца стежка не надо
    // прямая и строчка на линии — разгоняется; впереди изгиб — сама сбрасывает
    const go = hold ? lerp(1, F.fast, openAt(st, st.a) * (st.auto ? 1 : 1 - smooth(F.even * 1.4, F.even * 3.2, Math.abs(st.off)))) : 1; st.go += clamp(go - st.go, -F.fall * h, F.rise * h);
    // ткань слушается пальца и на месте, пока держишь: игла внизу — ось поворота
    const k = curvAt(st, st.a); st.k = k; const bend = st.auto ? 0 : clamp(k * F.bend, -F.bendMax, F.bendMax);
    if (!moving) continue; // отпустил — ткань лежит, как лежала
    if (F.breath) st.t += h; st.own = st.auto ? 0 : pullAt(st, st.a, st.t); st.yaw = damp(st.yaw, st.steer * F.yaw + bend + st.own, F.yawK, h);
    const p0 = st.ph; let p1 = p0 + st.v * st.go * F.rate * h; const hit = p1 >= 1; if (hit) p1 = hold ? p1 - 1 : 0;
    const da = F.stitch * ((hit ? 1 - feed(p0) + feed(p1) : feed(p1) - feed(p0)));
    st.a += da; st.ph = p1;
    st.off = clamp(st.off - (Math.sin(st.yaw) + st.off * F.center * (st.auto ? 2.4 : 1)) * da, -F.offMax, F.offMax);
    if (F.beads && st.lit <= st.bead && (st.beads[st.bead] - st.n - (hit ? 1 : p1)) / (F.rate * st.go * Math.max(st.v, 0.35)) < F.warn) st.lit = st.bead + 1;
    if (hit) {
      st.n++; if (F.beads) { st.soft = hold ? st.soft - 1 : F.soft; if (st.beads[st.bead] === st.n) { const hard = hold && st.soft < 0; st.met[st.bead++] = hard ? 2 : 1; st.jab = hard ? st.n : -st.n; if (hard) st.off = clamp(st.off + F.jab * (st.off + st.yaw * 0.004 > 0 ? 1 : -1), -F.offMax, F.offMax); } }
      if (!hold) st.v = 0; const e = Math.abs(st.off), w = lerp(F.light, 1, clamp(Math.abs(k) / 5)), q = lerp(1, F.floor, smooth(F.good, F.bad, e)); st.sum += st.qs[st.n] = q * w; st.mass += st.ws[st.n] = w; st.acc = st.sum / st.mass;
      if (e < F.even) st.streak++; else st.streak = Math.floor(st.streak * 0.35); st.best = Math.max(st.best, st.streak);
      st.hits[Math.min(st.n, st.N + 1)] = st.off; st.heads[Math.min(st.n, st.N + 1)] = st.yaw;
      if (st.n >= (st.to < st.N ? st.to - 2 : st.N * F.auto)) st.auto = true;
      if (st.n >= st.to) { st.done = true; st.a = st.to * F.stitch; st.n = st.N; st.ph = 0; st.v = 0; } // участок сошёлся со старой строчкой — шов снова целый
    }
  }
  st.s = Math.min(1, st.a / st.L); return st;
}

// ───────────────────────────── след руки ─────────────────────────────

/** Насколько место вышло кривым: 0 — ещё идеально (good), 1 — плохо (bad и дальше). Одна мера для следа, петель, оставшегося мела и ниток. F — FEEL.cut или FEEL.sew. */
export const stray = (F, off) => clamp((Math.abs(off) - F.good) / (F.bad - F.good));

/** След руки по пройденному: детали и швы подряд, место каждого — по длине. n целых −9..9: 0 — по линии, ±9 — FEEL.bad и дальше; + наружу у реза, вправо у шва.
 *  Отклонение уже лежит в состоянии шага (edge у реза, hits у шва) — здесь только сводим. В делении — среднеквадратичный увод со знаком того, что перевесило: рывок виден, дрожь в обе стороны себя не гасит. */
export function handTrace(list, n = 32) {
  const sum = new Float64Array(n), way = new Float64Array(n), len = new Float64Array(n), out = Array(n).fill(0); let total = 0, from = 0; const reach = (st) => (st.done ? st.L : st.a); for (const st of list) total += reach(st); if (!(total > 1e-6)) return out;
  const put = (a, b, off, F) => { const v = stray(F, off), k = total / n; for (let i = Math.max(0, Math.floor(a / k)); i < n && i * k < b; i++) { const w = Math.min(b, (i + 1) * k) - Math.max(a, i * k); if (w <= 0) continue; len[i] += w; sum[i] += w * v * v; way[i] += w * v * v * Math.sign(off); } };
  for (const st of list) {
    if (st.C) for (let i = 1, a = st.C.a; i < st.cutTo; i++) put(from + a[i - 1], from + a[i], st.edge[i], FEEL.cut);
    else for (let i = 1, d = FEEL.sew.stitch; i <= st.n; i++) put(from + (i - 1) * d, from + i * d, st.hits[i], FEEL.sew);
    from += reach(st);
  }
  for (let i = 0; i < n; i++) out[i] = len[i] > 0 ? Math.round(9 * Math.sqrt(sum[i] / len[i]) * Math.sign(way[i])) || 0 : i ? out[i - 1] : 0; return out;
}

// ───────────────────────────── боты ─────────────────────────────

/** Руки ботов. amp — размах увода пальца, м (рез) или доля руля (шов); lead, speed — насколько и как быстро палец ведёт вперёд; clip — срезает изгибы;
 *  lag — реакция, 1/с; bend — какую долю изгиба подхватывает рулём; fix — как сильно правит увод, 1/м; ahead — смотрит вперёд, м. */
export const BOT = {
  novice: { cut: { lead: 0.050, speed: 0.30, amp: 0.0420, wide: 2.5, far: 0.0420, every: [0.5, 1.5], last: [0.6, 1.2] }, sew: { lag: 2.5, bend: 0.40, fix: 36, amp: 0.55, ahead: 0 } },
  good: { cut: { lead: 0.085, speed: 0.60, amp: 0.0078, wide: 1, far: 0 }, sew: { lag: 11, bend: 0.96, fix: 95, amp: 0.20, ahead: 0.006 } },
};
/** Во сколько раз мастер режет эту ткань медленнее хлопка: по нему auto() считает, насколько ускорить показ. */
export const TEMPO = { satin: 0.68, brocade: 0.69, velvet: 0.79, sequin: 0.76 };
/** Боты: 'none' — ни касания; 'novice' — палец гуляет, срезает углы, отвлекается; 'good' — уверенная рука. Возвращает ввод для cutStep / sewStep. */
export function handsBot(kind, st, dt) {
  const cut = !!st.C, B = st._bot || (st._bot = { r: mulberry32((st.seed || 1) * 7919 + (kind === 'good' ? 17 : 3)), t: 0, w1: 0, w2: 0, rest: 0, next: 0.9, u: 0, e: 0, k: 0, slip: 0.6, gone: 0, far: 0, out: { down: false, hold: false, x: 0, y: 0, steer: 0 } }), o = B.out;
  if (kind === 'none') { o.down = o.hold = false; o.steer = 0; return o; }
  const good = kind === 'good', H = (BOT[kind] || BOT.novice)[cut ? 'cut' : 'sew']; B.t += dt;
  // плавный шум руки: два слоя — медленный увод и мелкая дрожь
  const n = (B.r() * 2 - 1), m = (B.r() * 2 - 1), sq = Math.sqrt(Math.max(dt, 1e-4)); B.w1 += -B.w1 * 1.5 * dt + n * 1.75 * sq; B.w2 += -B.w2 * 7 * dt + m * 3.7 * sq;
  if (!good) { B.next -= dt; if (B.rest > 0) B.rest -= dt; else if (B.next <= 0) { B.rest = 0.18 + B.r() * 0.3; B.next = 1.6 + B.r() * 2.4; } } else B.rest = 0;
  if (cut) {
    const C = st.C; B.u = clamp(B.u + H.speed * dt, st.a, Math.min(C.L, st.a + H.lead));
    // мастер ведёт по самой линии, новичок ходит у края дорожки
    const u = Math.min(C.L, B.u + 0.004), i = segAt(C, u), side = Math.tanh(B.w1 * H.wide);
    if (H.far && (B.slip -= dt) < 0) { B.gone = B.gone ? 0 : side < 0 ? -1 : 1; const [a, b] = B.gone ? H.last : H.every; B.slip = lerp(a, b, B.r()); } B.far = damp(B.far, B.gone, 9, dt); // то и дело теряет дорожку и возвращается
    const lat = (side + B.w2 * 0.2) * H.amp + B.far * H.far;
    o.x = at(C, C.x, u) + C.nx[i] * lat; o.y = at(C, C.y, u) + C.ny[i] * lat; o.down = B.rest <= 0;
  } else {
    const F = st.F; B.e = damp(B.e, st.off, H.lag, dt); B.k = damp(B.k, curvAt(st, st.a + H.ahead), H.lag, dt);
    const need = -clamp(B.k * F.bend, -F.bendMax, F.bendMax) / F.yaw; // сколько руля просит изгиб
    o.steer = clamp(need * H.bend + B.e * H.fix + (B.w1 * 0.8 + B.w2 * 0.4) * H.amp - (good ? st.own / F.yaw : 0), -1, 1);
    o.hold = B.rest <= 0 && !(good && F.beads && st.soft < 1 && st.beads[st.bead] - st.n <= 1); // мастер отпускает перед блёсткой
  }
  return o;
}

/** Прогон бота от начала до конца. what: 'cut' | 'sew'. Возвращает { acc, time, done, st }. Для sim.mjs, тестов и настройки чисел. */
export function runHands(what, kind, { pts, curv, length, seed = 1, family, max = 90, dt = 1 / 60, input } = {}) {
  const st = what === 'cut' ? cutNew(pts || DEMO.patterns[0].pts, { seed, family }) : sewNew(curv || DEMO.seams[0].curv, length || DEMO.seams[0].length, { seed, family }), step = what === 'cut' ? cutStep : sewStep; let t = 0;
  while (!st.done && t < max) { step(st, input ? input(st, t) : handsBot(kind, st, dt), dt); t += dt; } return { acc: st.acc, time: t, done: st.done, st };
}

// ───────────────────────────── образцы ─────────────────────────────
// Выкройки и швы для sim.mjs, тестов и стенда: игра берёт настоящие из g.patterns() и g.seams().
const arc = (x0, y0, cx, cy, x1, y1, n = 14) => Array.from({ length: n }, (_, i) => { const t = i / n; return [(1 - t) ** 2 * x0 + 2 * t * (1 - t) * cx + t * t * x1, (1 - t) ** 2 * y0 + 2 * t * (1 - t) * cy + t * t * y1]; });
const curve = (f) => Float32Array.from({ length: 64 }, (_, i) => f(i / 63));
export const DEMO = {
  patterns: [
    { id: 'bodiceF', copies: 1, closed: true, pts: [...arc(-0.135, -0.20, 0, -0.226, 0.135, -0.20), ...arc(0.135, -0.20, 0.150, -0.08, 0.182, 0.02), ...arc(0.182, 0.02, 0.112, 0.07, 0.128, 0.185), ...arc(0.128, 0.185, 0.098, 0.206, 0.068, 0.200), ...arc(0.068, 0.200, 0.052, 0.085, 0, 0.082), ...arc(0, 0.082, -0.052, 0.085, -0.068, 0.200), ...arc(-0.068, 0.200, -0.098, 0.206, -0.128, 0.185), ...arc(-0.128, 0.185, -0.112, 0.07, -0.182, 0.02), ...arc(-0.182, 0.02, -0.150, -0.08, -0.135, -0.20)] },
    { id: 'skirt', copies: 6, closed: true, pts: [...arc(-0.205, -0.27, 0, -0.350, 0.205, -0.27), ...arc(0.205, -0.27, 0.135, 0.02, 0.074, 0.30), ...arc(0.074, 0.30, 0, 0.274, -0.074, 0.30), ...arc(-0.074, 0.30, -0.135, 0.02, -0.205, -0.27)] },
    { id: 'sleeve', copies: 2, closed: true, pts: [...arc(-0.120, -0.22, 0, -0.236, 0.120, -0.22), ...arc(0.120, -0.22, 0.150, -0.05, 0.176, 0.06), ...arc(0.176, 0.06, 0.112, 0.07, 0.074, 0.15), ...arc(0.074, 0.15, 0, 0.268, -0.074, 0.15), ...arc(-0.074, 0.15, -0.112, 0.07, -0.176, 0.06), ...arc(-0.176, 0.06, -0.150, -0.05, -0.120, -0.22)] },
    { id: 'bodiceB', copies: 2, closed: true, pts: [...arc(-0.075, -0.20, 0, -0.21, 0.072, -0.20), ...arc(0.072, -0.20, 0.092, -0.08, 0.112, 0.02), ...arc(0.112, 0.02, 0.052, 0.07, 0.064, 0.19), ...arc(0.064, 0.19, 0.03, 0.212, 0.0, 0.206), ...arc(0, 0.206, -0.03, 0.15, -0.075, 0.148), ...arc(-0.075, 0.148, -0.075, 0, -0.075, -0.20)] },
  ],
  seams: [
    { id: 'side', length: 0.36, curv: curve((t) => 8.5 * Math.sin(t * Math.PI * 2.0) * smooth(0, 0.12, t)) },
    { id: 'princess', length: 0.40, curv: curve((t) => 9 * Math.sin(t * Math.PI * 3.1 + 0.5) * smooth(0, 0.1, t)) },
  ],
};
