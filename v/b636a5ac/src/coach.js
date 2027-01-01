// coach.js — рука портнихи показывает жест: сумерки со светлыми пятнами, золотая нить стежками, кольцо касания, до четырёх слов.
// Правила и таблица уроков — FTUE.md. Слой лежит над интерфейсом, под страницами и занавесом, касаний не ловит никогда.
//
//   const coach = createCoach({ root, audio, haptic });      root — #frame: слой сам встаёт в #ui между подсказкой и страницами
//   coach.face = () => { x, y, w, h } | null                где сейчас лицо, CSS px: слова его обходят (ставят шаги, как ui.face)
//   coach.play({ id, hand, path, light, dim, text, at, live, … })     показ за показом, пока не коснутся, не выучат или не кончится шаг
//       hand    'pull' 'drag' 'trace' 'steer' — ведёт по пути;  'swipe' — взмах;  'tap' — нажала в первой точке;  'hold' — держит;  null — без руки
//       path    () => [[x, y], …]      CSS px кадра, зовётся каждый кадр. Две точки — рука идёт лёгкой дугой, больше — ровно по ним; null — цели пока нет
//       light   () => [{ x, y, r } | { x, y, w, h, r } | { path, r }]      [] — без сумерек.   dim — насколько темно, .58
//       mark    () => { x, y, w } | null      золотая черта: досюда вести (x — середина)
//       text    { ru, en } | null;     at — 'auto' | 'top' | 'low';     avoid — () => [{ x, y, w, h }], что ещё словам не закрывать
//       by      () => { x, y, w, h }   слова про эту кнопку: встают рядом, слева от неё и чуть выше, одной фразой с ней. Нет её или не влезли — место ищется как всегда
//       live    (k, phase, x, y) => {}  k — доля пути 0…1, (x, y) — кончик пальца.  phase: 'in' 'grab' 'move' 'let' 'out' 'stop'
//               'out' идёт с k от 1 к 0, последний вызов — ровно 0: вернуть можно плавно.  'stop' — вернуть сейчас же: палец уже на экране.
//               Лёг он на саму вещь — она его: шаг перенимает её у руки, см. createTrail внизу
//       over    true — показывать и поверх открытой страницы (встреча)
//       carry   узел — что рука несёт: висит над пальцем, под кистью;   till — число или () => число: доля пути, до которой ноша и нить: дальше за рукой ложится сама вещь
//       way     намётка: белые стежки впереди пальца до самого конца и стрелка — видно, куда вести, ещё до показа. 'tip' — только стрелка (линия и так нарисована, так и при thread: false); false — без неё
//       times   сколько показов (нет — пока не выучат);   wait — с до первого;   thread: false — без нити;   time — { move: 1.4, … }, свой темп
//   coach.touch(down = true)     палец коснулся / ушёл: рука и сумерки прочь в этом же кадре. Слой и сам слышит касания кадра — звать не обязательно
//   coach.done(id)               выучено: искра и звук; в сейв пишет ctx.learn.done(id).        coach.stop() — шаг закончился
//   coach.on — id урока на экране или null;   coach.id — урок идёт, но рука может ждать, пока уберут палец
//   coach.down — палец на экране;   coach.touches — сколько касаний было, coach.bare — сколько из них мимо кнопок и лотка (createTutor внизу считает по ним сам)
// Подсказка застывшему — тот же play: сперва тихо (light: () => [], text: null), потом как в первый раз. Лестницу за шаг держит наставник: createTutor(ctx, pick, work).
import { TAU, clamp, lerp, smooth, damp, ease, log, T } from './util.js';

export const COACH = {
  scale: { min: .76, max: 1.35 },                        // масштаб руки — тот же, что у деталей (UI.scale в ui.js)
  back: 1.2,                                             // с: палец ушёл, а не выучено — рука вернётся
  dusk: { q: 4, ink: '#2b1530', dim: .58, in: .5, out: .18, soft: 30, halo: [120, .36], lead: .22 },   // холст мельче кадра во столько раз · баклажан · как темно · с: темнеет, светлеет · px: мягкость края пятна · дальний отсвет: px и сила · с: рука выходит, когда уже стемнело
  hand: { h: 140, up: [5, -17], off: [54, 92], rise: .06, sink: .035, reach: 120, lag: 13, lean: 24 },  // CSS px: высота картинки · на сколько приподнята, пока парит · откуда приходит · крупнее в воздухе, мельче в нажатии · плечо запястья · 1/с: как быстро оно догоняет палец · градусы: наклон не больше
  shade: { near: [3, 5, .5], far: [17, 27, .3] },        // тень кисти: сдвиг вправо и вниз, сила — прижата и поднята
  thread: { step: 19, stitch: 13, wide: 5.2, pad: 44, eye: 25 },   // CSS px: шаг стежка, сам стежок, толщина, поле холста, от пальца до ушка иглы
  way: { wide: 3.3, edge: 6.4, tip: 15, open: .64, rest: 1.5 },   // намётка, CSS px: толщина, тёмный край, длина усов стрелки · рад: их раствор · с: пауза между показами длиннее — намётку на это время убираем
  bow: { pull: .10, drag: .10, swipe: .20 },             // прогиб пути из двух точек, доля длины
  follow: 34,                                            // px: взмах уносит руку дальше отпускания
  ring: { r: 30, hold: 33, sec: .55 },
  spark: { n: 9, r: 52, sec: .7, box: 170 },
  say: { top: 52, side: 12, gap: 12, two: .5 },          // px: ниже ниток шагов · поля · от того, что закрывать нельзя · цена второй строки
};
const TIME = {                                           // с: подошла · опустилась · ведёт · поднялась · ушла · пауза. Весь показ — 1,8–2,2 с
  way: { in: .40, grab: .24, move: 1.00, let: .18, out: .36, gap: .9 }, swipe: { in: .38, grab: .14, move: .44, let: .16, out: .50, gap: .9 },
  tap: { in: .42, grab: .20, move: .14, let: .20, out: .44, gap: .9 }, hold: { in: .40, grab: .22, move: 1.15, let: .18, out: .36, gap: .9 },
  none: { in: .3, grab: 0, move: 2.4, let: 0, out: .4, gap: 1.1 },
};
const NEXT = { in: 'grab', grab: 'move', move: 'let', let: 'out', out: 'gap', gap: 'in' };
const PINCH = new Set(['pull', 'drag']), LINE = new Set(['pull', 'drag', 'trace', 'steer', 'swipe']);
const LATE = 1.5;                                        // с: столько ждём картинки руки; не приехали — показываем запасную, нарисованную кодом
const POSES = ['point', 'press', 'pinch'], STICKS = /(?:^|\s)(?:\S{1,2}|the|for)$/i;   // после «не», «по», the строку не рвём

const CSS = `.l-coach{position:absolute;inset:0;z-index:6;overflow:hidden;pointer-events:none} .l-coach *{pointer-events:none!important}
.co-show{position:absolute;inset:0} .co-show>canvas,.co-spark{position:absolute;left:0;top:0} .co-dusk{width:100%;height:100%;opacity:0}
.co-at{position:absolute;left:0;top:0;width:0;height:0;will-change:transform} .co-at>canvas,.co-at>img{position:absolute;max-width:none}
.co-at.carry{transform-origin:0 0} .co-at.carry>*{position:absolute;left:0;bottom:3px;margin:0;transform:translateX(-50%)}
.co-ring{position:absolute;left:-60px;top:-60px;width:120px;height:120px;overflow:visible;fill:none}
.co-mark{position:absolute;left:0;top:-2px;height:4px;border-radius:2px;background:linear-gradient(90deg,rgba(234,181,78,0),#eab54e 14%,#fff3c6 50%,#eab54e 86%,rgba(234,181,78,0));box-shadow:0 1px 2px rgba(47,20,40,.45),0 0 14px rgba(255,214,120,.75);will-change:transform}
.co-mark::before,.co-mark::after{content:"";position:absolute;top:-3px;width:10px;height:10px;background:linear-gradient(135deg,#fff3c6,#c98f35);transform:rotate(45deg);box-shadow:0 1px 3px rgba(47,20,40,.5)} .co-mark::before{left:12%} .co-mark::after{right:12%}
.co-say{position:absolute;left:0;top:0;width:max-content;will-change:transform} .co-say .nm{font-size:max(20px,calc(26px*var(--k,1)));line-height:1;text-align:center} .co-say .leaf0{max-width:none;padding:calc(9px*var(--k,1)) calc(19px*var(--k,1)) calc(12px*var(--k,1))}`;
const h = (tag, cls = '', html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const board = (w, hh, k = 1) => { const c = h('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(hh * k)); c.style.width = w + 'px'; c.style.height = hh + 'px'; const g = c.getContext('2d'); g.scale(k, k); return [c, g]; };

// ───────────────────────────── путь ─────────────────────────────
/** Точки жеста → плавная линия { x, y, s, len }: s — путь до точки. Две точки — дуга с прогибом bow, больше — сплайн ровно через них. */
export function curve(pts, bow = 0) {
  const X = [], Y = [], S = []; const put = (x, y) => { const n = X.length; if (n && Math.hypot(x - X[n - 1], y - Y[n - 1]) < .01) return; S.push(n ? S[n - 1] + Math.hypot(x - X[n - 1], y - Y[n - 1]) : 0); X.push(x); Y.push(y); };
  if (pts.length === 1) put(...pts[0]);
  else if (pts.length === 2) {
    const [[ax, ay], [bx, by]] = pts, d = Math.hypot(bx - ax, by - ay), n = Math.max(2, Math.ceil(d / 6)), side = bx < ax ? -1 : 1, cx = (ax + bx) / 2 + (by - ay) * bow * -side, cy = (ay + by) / 2 + (bx - ax) * bow * -side;   // дуга выгнута вверх: так ведёт кисть
    for (let i = 0; i <= n; i++) { const t = i / n, a = (1 - t) ** 2, b = 2 * t * (1 - t), c = t * t; put(a * ax + b * cx + c * bx, a * ay + b * cy + c * by); }
  } else for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)], d = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), n = Math.max(1, Math.ceil(d / 6)), k1 = Math.min(1, d / (Math.hypot(p2[0] - p0[0], p2[1] - p0[1]) || 1)), k2 = Math.min(1, d / (Math.hypot(p3[0] - p1[0], p3[1] - p1[1]) || 1));
    for (let j = i ? 1 : 0; j <= n; j++) { const t = j / n, t2 = t * t, t3 = t2 * t, a = 2 * t3 - 3 * t2 + 1, b = t3 - 2 * t2 + t, c = -2 * t3 + 3 * t2, e = t3 - t2; put(...[0, 1].map((q) => a * p1[q] + b * (p2[q] - p0[q]) * k1 + c * p2[q] + e * (p3[q] - p1[q]) * k2)); }
  }
  return { X, Y, S, len: S[S.length - 1] || 0 };
}
/** Точка и направление на расстоянии s от начала. */
export function along(C, s, out = {}) {
  const { X, Y, S } = C, n = X.length; if (n < 2) { out.x = X[0] || 0; out.y = Y[0] || 0; out.a = -Math.PI / 2; return out; }
  let lo = 0, hi = n - 1; s = clamp(s, 0, C.len); while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= s) lo = m; else hi = m; }
  const u = (s - S[lo]) / (S[hi] - S[lo] || 1); out.x = lerp(X[lo], X[hi], u); out.y = lerp(Y[lo], Y[hi], u); out.a = Math.atan2(Y[hi] - Y[lo], X[hi] - X[lo]); return out;
}
/** Разгон руки: быстро набирает и долго, мягко подходит. */
export const glide = (u) => { const a = clamp(u); return a < .36 ? 1.95 * a * a : 1 - .747 * ((1 - a) / .64) ** 2.55; };

// ───────────────────────────── сумерки ─────────────────────────────
function shapeOf(g, s, grow) {
  g.beginPath();
  if (s.path) { s.path.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (s.path.length === 1) g.lineTo(s.path[0][0] + .1, s.path[0][1]); g.lineWidth = 2 * (s.r + grow); g.stroke(); return; }
  if (s.w == null) g.arc(s.x, s.y, s.r + grow, 0, TAU);
  else { const x = s.x - grow, y = s.y - grow, w = s.w + grow * 2, hh = s.h + grow * 2, r = Math.min((s.r || 0) + grow, w / 2, hh / 2); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + hh, r); g.arcTo(x + w, y + hh, x, y + hh, r); g.arcTo(x, y + hh, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  g.fill();
}
/** Вырезать пятно с мягким краем: сама фигура за кадром, вырезает её размытая тень. Гладко и за один мазок. */
function carve(g, s, soft, most = 1) { const q = 1 / COACH.dusk.q, far = 4096; g.save(); g.shadowColor = `rgba(0,0,0,${most})`; g.shadowBlur = soft * q * .62; g.shadowOffsetX = far; g.translate(-far / q, 0); shapeOf(g, s, soft * .5); g.restore(); }
const boxOf = (s) => { if (!s.path) return s.w == null ? { x: s.x - s.r, y: s.y - s.r, w: s.r * 2, h: s.r * 2 } : s; const X = s.path.map((p) => p[0]), Y = s.path.map((p) => p[1]), x = Math.min(...X) - s.r, y = Math.min(...Y) - s.r; return { x, y, w: Math.max(...X) + s.r - x, h: Math.max(...Y) + s.r - y }; };
const markOf = (list) => list.map((s) => [s.x, s.y, s.w, s.h, s.r, ...(s.path || []).flat()].map((v) => (v == null ? '' : Math.round(v))).join()).join(';');

// ───────────────────────────── рука ─────────────────────────────
/** Запасная рука: картинки не приехали — простая варежка с той же точкой касания. Настоящая — assets/ui/hand_*.webp, точки касания — в hand.json рядом. */
function mitten(pose) {
  const [c, g] = board(300, 420), tip = [66, pose === 'point' ? 32 : 46]; g.lineCap = g.lineJoin = 'round';
  for (const [w, col] of [[6, '#a98a83'], [0, '#f6ebda']]) { g.strokeStyle = col; for (const [x, y, x1, y1, t] of [[214, 324, 178, 212, 124], [142, 250, 78, 196, 44], [150, 214, 104, 118, 50], [104, 118, ...tip, 40]]) { g.lineWidth = t + w; g.beginPath(); g.moveTo(x, y); g.lineTo(x1, y1); g.stroke(); } }
  g.strokeStyle = '#3b2140'; g.lineWidth = 46; g.beginPath(); g.moveTo(174, 372); g.lineTo(268, 334); g.stroke(); g.fillStyle = '#dba84a'; g.beginPath(); g.arc(...tip, 21, 0, TAU); g.fill();
  return { img: c, w: 300, h: 420, at: [tip[0] / 300, (tip[1] - 21) / 420] };
}
/** Тень кисти: силуэт картинки, размытый; двух хватает на любую высоту — остальное даёт их смесь. */
function shadeOf(P, k, blur) { const m = blur * 2.4, [c, g] = board(P.w * k + m * 2, P.h * k + m * 2, .5), far = 4000; g.shadowColor = '#2a1020'; g.shadowBlur = blur; g.shadowOffsetX = far * .5; g.drawImage(P.img, m - far, m, P.w * k, P.h * k); c.style.left = -(P.at[0] * P.w * k + m) + 'px'; c.style.top = -(P.at[1] * P.h * k + m) + 'px'; return c; }
/** Игла: ушко сзади, остриё вперёд; ноль — под пальцем. */
function needleArt() {
  const [c, g] = board(76, 18, 2), y = 7, body = (dy, col, w) => { g.fillStyle = col; g.beginPath(); g.moveTo(4, y + dy - 3.1 * w); g.quadraticCurveTo(32, y + dy - 2.9 * w, 73, y + dy); g.quadraticCurveTo(32, y + dy + 2.9 * w, 4, y + dy + 3.1 * w); g.arc(4, y + dy, 3.1 * w, Math.PI / 2, Math.PI * 1.5); g.fill(); };
  body(3.4, 'rgba(47,20,40,.4)', 1.05); const m = g.createLinearGradient(0, y - 3.2, 0, y + 3.2); m.addColorStop(0, '#fffdf4'); m.addColorStop(.45, '#e9d3a2'); m.addColorStop(1, '#8b672f'); body(0, '#6d4a1c', 1.18); body(0, m, 1); g.fillStyle = '#4a2c18'; g.beginPath(); g.ellipse(8, y, 3.9, 1.15, 0, 0, TAU); g.fill();
  c.style.left = -(COACH.thread.eye + 8) + 'px'; c.style.top = -y + 'px'; return c;
}

// ───────────────────────────── слой ─────────────────────────────
export function createCoach({ root, audio = null, haptic = null, raf = true }) {
  if (!document.getElementById('coach-css')) { const s = h('style'); s.id = 'coach-css'; s.textContent = CSS; document.head.append(s); }
  const el = h('div', 'l-coach'), show = h('div', 'co-show'), dusk = h('canvas', 'co-dusk'), dg = dusk.getContext('2d'), ahead = h('canvas'), ag = ahead.getContext('2d'), line = h('canvas'), lg = line.getContext('2d'), ringAt = h('div', 'co-at'), needle = h('div', 'co-at'), carry = h('div', 'co-at carry'), mark = h('div', 'co-mark'), shadeAt = h('div', 'co-at'), handAt = h('div', 'co-at'), say = h('div', 'co-say'), leaf = h('div', 'leaf0 big'), word = h('b', 'nm'), [spark, sg] = board(COACH.spark.box, COACH.spark.box, 2);
  const R = COACH.ring, CIRC = TAU * R.hold, notch = h('i'); notch.style.cssText = 'position:absolute;height:var(--st,env(safe-area-inset-top,0px))'; spark.className = 'co-spark'; spark.style.display = show.style.display = 'none'; el.setAttribute('aria-hidden', 'true'); leaf.append(word); say.append(leaf); needle.append(needleArt());
  ringAt.innerHTML = `<svg class="co-ring" viewBox="-60 -60 120 120"><defs><linearGradient id="co-brass" x1="0" y1="0" x2=".7" y2="1"><stop offset="0" stop-color="#fff3cd"/><stop offset=".45" stop-color="#e2b55c"/><stop offset="1" stop-color="#8f6426"/></linearGradient></defs><g><circle r="${R.r}" stroke="rgba(47,20,40,.35)" stroke-width="5"/><circle r="${R.r}" stroke="url(#co-brass)" stroke-width="3"/></g><g transform="rotate(-90)"><circle r="${R.hold}" stroke="rgba(47,20,40,.42)" stroke-width="7"/><circle r="${R.hold}" stroke="rgba(255,246,226,.55)" stroke-width="3.4"/><circle r="${R.hold}" stroke="url(#co-brass)" stroke-width="5" stroke-linecap="round" stroke-dasharray="${CIRC}"/></g></svg>`;
  const [wave, fill] = ringAt.querySelectorAll('g'), arc = fill.lastChild; show.append(dusk, mark, ahead, line, ringAt, needle, carry, shadeAt, handAt, say); el.append(notch, show, spark);
  const pages = root.querySelector('.l-pages'), host = pages?.parentNode || root.querySelector('.ta') || root; host.insertBefore(el, pages);

  let W = 0, H = 0, K = 1, safe = 0, L = null, shown = false, lean = 0, phase = 'gap', fresh = false, t = 0, k = 0, now = 0, fade = 0, bye = 0, passes = 0, inked = '', routed = '', C = null, box = null, wx = 0, wy = 0, contact = -9, pose = '', drawn = -1, laid = -1, glint = null, on = false, id = 0, last = 0, where = null, spot = [0, 0], lifted = -9;
  const fingers = new Set(), sizes = new Map(); let touches = 0, bare = 0, ready = false; const A = {}, B = {}, arts = {}, shades = {}; let sized = 0; document.fonts?.addEventListener?.('loadingdone', () => sizes.clear());

  /** Картинки руки под нынешний масштаб; тени считаются один раз. */
  function dressHand() {
    if (sized === K) return; sized = K; handAt.replaceChildren(); shadeAt.replaceChildren(); pose = '';
    for (const p of POSES) { const P = arts[p] ||= mitten(p), z = COACH.hand.h * K / P.h; Object.assign(P.img.style, { width: P.w * z + 'px', height: P.h * z + 'px', left: -P.at[0] * P.w * z + 'px', top: -P.at[1] * P.h * z + 'px', visibility: 'hidden' }); handAt.append(P.img); const pair = shades[p] = [shadeOf(P, z, 5 * K), shadeOf(P, z, 15 * K)]; for (const s of pair) { s.style.visibility = 'hidden'; shadeAt.append(s); } }
  }
  (async () => { try { const at = await (await fetch(new URL('../../../a/cc7854e4/ui/hand.json', import.meta.url))).json(); const got = await Promise.all(POSES.map(async (p) => { const i = new Image(); i.src = new URL('../../../a/cc7854e4/ui/hand_' + p + '.webp', import.meta.url).href; await i.decode(); return { img: i, w: i.naturalWidth, h: i.naturalHeight, at: at[p] }; })); POSES.forEach((p, i) => { arts[p] = got[i]; }); sized = 0; } catch (e) { log('event', 'coach.art', e?.message || e); } ready = true; if (W) dressHand(); })();

  function fit() {
    const w = root.clientWidth, hh = root.clientHeight; if (!w || (w === W && hh === H)) return; W = w; H = hh; K = clamp(Math.min(w / 390, hh / 780), COACH.scale.min, COACH.scale.max); safe = notch.offsetHeight;
    dusk.width = Math.ceil(w / COACH.dusk.q); dusk.height = Math.ceil(hh / COACH.dusk.q); inked = routed = ''; box = null; sizes.clear(); if (ready) dressHand();
  }
  const guard = (f, ...a) => { try { return f?.(...a); } catch (e) { console.error(e); const x = L; L = null; hide(); log('event', 'coach.fail', (x?.id || '') + ' ' + e.message); return null; } };
  /** Открыта страница (настройки, альбом) — рука под ней не машет. Титул не в счёт: он прозрачный, и первый урок — на нём. */
  const covered = () => { if (L?.over) return false; const p = pages?.lastElementChild, c = host.querySelector('.l-curtain'); return !!(p && !p.matches('.p-title,.out')) || !!(c && !c.hidden && c.childElementCount); };

  function paintDusk() {
    const spots = guard(L.light) || [], key = markOf(spots); L.spots = spots; if (key === inked) return; inked = key; const D = COACH.dusk, q = 1 / D.q;
    dg.setTransform(1, 0, 0, 1, 0, 0); dg.globalCompositeOperation = 'source-over'; dg.clearRect(0, 0, dusk.width, dusk.height); if (!spots.length) return; dg.fillStyle = D.ink; dg.fillRect(0, 0, dusk.width, dusk.height);
    dg.setTransform(q, 0, 0, q, 0, 0); dg.globalCompositeOperation = 'destination-out'; dg.fillStyle = dg.strokeStyle = '#000'; dg.lineCap = dg.lineJoin = 'round'; for (const s of spots) { carve(dg, s, D.halo[0] * K, D.halo[1]); carve(dg, s, D.soft * K); }
  }
  /** Путь изменился — новая линия и холст под неё. */
  function route() {
    const pts = guard(L?.path); if (!pts?.length) { C = null; return false; } const key = pts.map((q) => Math.round(q[0] * 2) + ',' + Math.round(q[1] * 2)).join(';'); if (key === routed && C) return true; routed = key; C = curve(pts, COACH.bow[L.hand] || 0); drawn = laid = -1;
    const gold = LINE.has(L.hand) && L.thread !== false, white = LINE.has(L.hand) && L.way !== false; if (!gold && !white) { line.style.display = ahead.style.display = 'none'; return true; }
    const p = COACH.thread.pad, x0 = Math.floor(Math.min(...C.X) - p), y0 = Math.floor(Math.min(...C.Y) - p), w = Math.ceil(Math.max(...C.X) + p - x0), hh = Math.ceil(Math.max(...C.Y) + p - y0), z = Math.min(2, window.devicePixelRatio || 1);
    for (const c of [line, ahead]) { if (!box || box.w !== w || box.h !== hh || box.z !== z) { c.width = w * z; c.height = hh * z; c.style.width = w + 'px'; c.style.height = hh + 'px'; } c.style.transform = `translate(${x0}px,${y0}px)`; c.style.display = (c === line ? gold : white) ? '' : 'none'; } box = { x: x0, y: y0, w, h: hh, z }; return true;
  }
  /** Стежки от начала до to; последний тянется к ушку иглы. */
  function sew(to, tail) {
    if (!box || line.style.display === 'none' || Math.abs(to - drawn) < .2) return; drawn = to; const M = COACH.thread, step = M.step * K, st = M.stitch * K, q = {}, run = new Path2D(), dots = new Path2D(); lg.setTransform(box.z, 0, 0, box.z, 0, 0); lg.clearRect(0, 0, box.w, box.h); if (to <= 0) return; lg.translate(-box.x, -box.y); lg.lineCap = lg.lineJoin = 'round';
    for (let a = 0; a < to; a += step) { const b = Math.min(a + st, to), n = Math.max(1, Math.ceil((b - a) / 4)); if (b - a < 1) break; for (let i = 0; i <= n; i++) { along(C, lerp(a, b, i / n), q); if (i) run.lineTo(q.x, q.y); else { run.moveTo(q.x, q.y); dots.moveTo(q.x + 2.4, q.y); dots.arc(q.x, q.y, 2.4, 0, TAU); } } dots.moveTo(q.x + 2.4, q.y); dots.arc(q.x, q.y, 2.4, 0, TAU); }
    if (tail) { along(C, Math.floor(to / step) * step + Math.min(st, to % step), q); run.moveTo(q.x, q.y); run.lineTo(tail.x, tail.y); }
    lg.fillStyle = 'rgba(47,20,40,.5)'; lg.fill(dots); const ink = (col, w, dx, dy) => { lg.save(); lg.translate(dx * K, dy * K); lg.strokeStyle = col; lg.lineWidth = w * M.wide * K; lg.stroke(run); lg.restore(); };
    ink('rgba(47,20,40,.4)', 1.1, 1.2, 2.6); ink('#7d4f18', 1, 0, 0); ink('#eab54e', .74, -.1, -.3); ink('#fff4c8', .28, -.6, -1);
  }
  /** Намётка: белые стежки от пальца до конца и стрелка. Шаг тот же, что у золотой строчки: она ложится ровно поверх. */
  function baste(from, a) {
    if (!box || ahead.style.display === 'none') return; ahead.style.opacity = a.toFixed(3); if (a <= 0 || Math.abs(from - laid) < .2) return; laid = from; const tip = L.way === 'tip' || L.thread === false;
    const M = COACH.thread, V = COACH.way, step = M.step * K, st = M.stitch * K, q = {}, run = new Path2D(); ag.setTransform(box.z, 0, 0, box.z, 0, 0); ag.clearRect(0, 0, box.w, box.h); if (from >= C.len) return; ag.translate(-box.x, -box.y); ag.lineCap = ag.lineJoin = 'round';
    const end = C.len - V.tip * .5 * K; if (!tip) for (let a = Math.floor(from / step) * step; a < end; a += step) { const x = Math.max(a, from), b = Math.min(a + st, end), n = Math.max(1, Math.ceil((b - x) / 4)); if (b - x < 2) continue; for (let i = 0; i <= n; i++) { along(C, lerp(x, b, i / n), q); if (i) run.lineTo(q.x, q.y); else run.moveTo(q.x, q.y); } }
    along(C, C.len, q); for (const d of [-1, 1]) { const u = q.a + Math.PI + d * V.open; run.moveTo(q.x + Math.cos(u) * V.tip * K, q.y + Math.sin(u) * V.tip * K); run.lineTo(q.x, q.y); }
    for (const [col, w] of [['rgba(47,20,40,.6)', V.edge], ['#fffaf0', V.wide]]) { ag.strokeStyle = col; ag.lineWidth = w * K; ag.stroke(run); }
  }
  function setPose(p) { if (p === pose) return; for (const x of [pose, p]) if (x) { const v = x === p ? '' : 'hidden'; arts[x].img.style.visibility = v; shades[x].forEach((s) => { s.style.visibility = v; }); } pose = p; }
  /** Кисть: (x, y) — точка на экране, up — высота 0…1, (ox, oy) — ещё не дошла или уже уходит, a — видимость. */
  function putHand(x, y, up, ox, oy, a, dt) {
    const Q = COACH.hand, tx = x + (Q.up[0] * up + ox) * K, ty = y + (Q.up[1] * up + oy) * K, rx = Q.reach * .46 * K, ry = Q.reach * .89 * K; if (dt == null) { wx = tx + rx; wy = ty + ry; } else { wx = damp(wx, tx + rx, Q.lag, dt); wy = damp(wy, ty + ry, Q.lag, dt); }
    let r = (Math.atan2(wy - ty, wx - tx) - Math.atan2(ry, rx)) * 360 / TAU; lean = r = Q.lean * Math.tanh(r / Q.lean); const z = 1 + Q.rise * up - Q.sink * (1 - up), S = COACH.shade;
    // Картинки совмещены по запястью. Пока меняется поза, ведём точку привязки плавно.
    const grip = PINCH.has(L.hand) ? 'pinch' : 'press', nextPose = up > .4 ? 'point' : grip;
    const hi = arts.point, lo = arts[grip], shift = ((nextPose === 'point' ? 1 : 0) - up) * Q.h * K;
    const dx = (hi.at[0] * hi.w / hi.h - lo.at[0] * lo.w / lo.h) * shift, dy = (hi.at[1] - lo.at[1]) * shift;
    const offset = ' translate3d(' + dx.toFixed(2) + 'px,' + dy.toFixed(2) + 'px,0)';
    handAt.style.transform = `translate3d(${tx.toFixed(2)}px,${ty.toFixed(2)}px,0) rotate(${r.toFixed(2)}deg) scale(${z.toFixed(4)})` + offset; handAt.style.opacity = a.toFixed(3);
    shadeAt.style.transform = `translate3d(${(x + (lerp(S.near[0], S.far[0], up) + ox) * K).toFixed(2)}px,${(y + (lerp(S.near[1], S.far[1], up) + oy) * K).toFixed(2)}px,0) rotate(${r.toFixed(2)}deg) scale(${z.toFixed(4)})` + offset; shadeAt.style.opacity = a.toFixed(3);
    setPose(nextPose); const [n, f] = shades[pose]; n.style.opacity = (S.near[2] * (1 - up)).toFixed(3); f.style.opacity = (S.far[2] * (.35 + .65 * up)).toFixed(3);
  }
  function putRing() {
    if (C) ringAt.style.transform = `translate(${C.X[0].toFixed(1)}px,${C.Y[0].toFixed(1)}px) scale(${K.toFixed(3)})`; const hold = L.hand === 'hold', q = (now - contact) / R.sec, live = L.hand && q >= 0 && q < 1; wave.style.display = live ? '' : 'none'; if (live) { wave.style.transform = `scale(${lerp(.3, 1.55, ease.out3(q)).toFixed(3)})`; wave.style.opacity = (1 - smooth(.3, 1, q)).toFixed(3); }
    const f = hold && (phase === 'move' || phase === 'let' || phase === 'grab' && t > TIME.hold.grab * .6); fill.style.display = f ? '' : 'none'; if (f) { arc.setAttribute('stroke-dashoffset', (CIRC * (1 - (phase === 'let' ? 1 : k))).toFixed(2)); fill.style.opacity = phase === 'let' ? (1 - smooth(0, 1, t / TIME.hold.let)).toFixed(3) : 1; }
  }

  /** Размер ярлыка с этими словами. Меряется один раз на масштаб и шрифт: замер после новой строки — вёрстка посреди кадра. */
  function sizeOf(v) { let q = sizes.get(v); if (q) return q; if (word.textContent !== v) word.textContent = v; q = [say.offsetWidth, say.offsetHeight]; if (q[0]) sizes.set(v, q); return q; }
  /** Где словам место: сетка мест, у каждого цена — что закроет и как далеко от начала жеста. Строка одна или две. */
  function place() {
    const s = T(L.text); if (!s) { say.style.display = 'none'; return; } say.style.display = ''; const V = COACH.say, pad = V.gap * K, m = V.side * K, by = guard(L.by); if (!L) return;
    if (by) { const [w, hh] = sizeOf(s), x = by.x - pad - w; if (x >= m) { if (word.textContent !== s) word.textContent = s; where = { x, y: by.y + by.h / 2 - pad / 2 - hh, v: s }; return; } }
    const bad = [], add = (b, c, g = pad) => { if (b) bad.push({ x: b.x - g, y: b.y - g, w: b.w + g * 2, h: b.h + g * 2, c }); };
    add(guard(coach.face), 30); const shy = L && guard(L.avoid) || []; if (!L) return; for (const b of shy) add(b, 14); const o = root.getBoundingClientRect(); for (const e of host.querySelectorAll('.wish .medal,.wish .leaf0,.l-bubble>*')) { const b = e.getBoundingClientRect(); if (b.width && b.height && getComputedStyle(e).opacity > .2) add({ x: b.left - o.left, y: b.top - o.top, w: b.width, h: b.height }, 14, 3 * K); } for (const b of L.spots || []) { const q = boxOf(b); add(q, q.w * q.h > W * H * .16 ? 3 : 7, 0); } add({ x: 0, y: 0, w: 58 * K, h: 200 * K }, 5, 0); add({ x: W - 58 * K, y: 0, w: 58 * K, h: 52 * K }, 9, 0);
    if (C && L.hand) for (let i = 0; i <= 6; i++) { along(C, C.len * i / 6, A); add({ x: A.x - 10 * K, y: A.y - 12 * K, w: 104 * K, h: 138 * K }, 5, 0); add({ x: A.x - 20 * K, y: A.y - 20 * K, w: 40 * K, h: 40 * K }, 12, 0); }
    const y0 = safe + (L.at === 'low' ? H * .58 : V.top * K), y1 = L.at === 'top' ? y0 + 30 * K : H - m, from = C ? { x: C.X[0], y: C.Y[0] } : L.spots?.[0] ? boxOf(L.spots[0]) : { x: W / 2, y: H / 2 }, cut = s.length > 7 && s.includes(' ') ? (() => { const far = (i) => Math.abs(i - s.length / 2) + (STICKS.test(s.slice(0, i)) ? 5 : 0), a = [...s].map((c, i) => (c === ' ' ? i : -1)).filter((i) => i > 0).sort((a, b) => far(a) - far(b))[0]; return s.slice(0, a) + '\n' + s.slice(a + 1); })() : null; let best = null;
    for (const v of cut ? [s, cut] : [s]) { const [w, hh] = sizeOf(v); if (w > W - m * 2 && v === s && cut) continue; for (let y = y0; y <= (L.at === 'top' ? y1 : y1 - hh); y += 10 * K) for (let i = 0; i <= 6; i++) { const x = lerp(m, W - m - w, i / 6); let c = (v === s ? 0 : V.two) + Math.abs(x + w / 2 - W / 2) / W * 1.2 + Math.hypot(x + w / 2 - from.x, y + hh / 2 - from.y) / H * 1.6; for (const b of bad) { const ox = Math.min(x + w, b.x + b.w) - Math.max(x, b.x), oy = Math.min(y + hh, b.y + b.h) - Math.max(y, b.y); if (ox > 0 && oy > 0) c += b.c * (.25 + ox * oy / (w * hh)); } if (!best || c < best.c) best = { c, x, y, v }; } }
    if (!best) best = { x: m, y: y0, v: cut || s }; if (word.textContent !== best.v) word.textContent = best.v; where = best;
  }
  /** Черта, до которой вести: дошла рука — вспыхивает. */
  function putMark(a) { const m = L.mark && a > 0 ? guard(L.mark) : null; mark.style.display = m ? '' : 'none'; if (!m) return; const hit = phase === 'move' ? smooth(.86, 1, k) : phase === 'let' ? 1 : phase === 'out' ? k : 0; mark.style.width = m.w.toFixed(0) + 'px'; mark.style.transform = `translate(${(m.x - m.w / 2).toFixed(1)}px,${m.y.toFixed(1)}px) scale(${lerp(.4, 1 + .06 * hit, a).toFixed(3)},${(1 + .7 * hit).toFixed(3)})`; mark.style.opacity = (a * lerp(.82, 1, hit)).toFixed(3); }
  const putSay = (a) => { if (where && L.text) { say.style.transform = `translate3d(${where.x.toFixed(1)}px,${(where.y + (1 - a) * 9 * K).toFixed(1)}px,0)`; say.style.opacity = a.toFixed(3); } };

  /** Рука выходит за два кадра. В первом — только записи: слой ложится на экран прозрачным, и браузер верстает его один раз, в свой черёд. Во втором меряем цель и слова: чтение сразу после записи — вторая вёрстка посреди кадра. */
  function begin() { fit(); dressHand(); shown = fresh = true; C = null; L.spots = []; bye = 0; fade = 0; phase = 'gap'; t = -9; routed = inked = ''; where = null; show.style.display = ''; show.style.opacity = ''; for (const e of [handAt, shadeAt, needle, carry, dusk, say]) e.style.opacity = 0; carry.replaceChildren(...(L?.carry ? [L.carry] : [])); wave.style.display = fill.style.display = line.style.display = ahead.style.display = mark.style.display = 'none'; const s = T(L.text); say.style.display = s ? '' : 'none'; if (s && word.textContent !== s) word.textContent = s; }
  function settle() { fresh = false; paintDusk(); if (!L) return; if (L.hand) route(); if (!L) return; place(); if (L) log('event', 'coach', L.id); }
  /** Сразу: палец уже на экране. */
  function hide() { if (!shown) return; shown = false; show.style.display = 'none'; const x = L; if (x && phase !== 'gap') guard(x.live, k, 'stop', A.x, A.y); phase = 'gap'; }
  /** Тихо погасить: показы кончились или шаг ушёл. */
  function dim() { if (!shown) return; if (phase !== 'gap') guard(L?.live, k, 'stop', A.x, A.y); shown = false; phase = 'gap'; bye = COACH.dusk.out; }

  function advance(dt) {
    const time = L.beat; paintDusk(); if (!L) return; fade = Math.min(1, fade + dt / COACH.dusk.in); const f = smooth(0, 1, fade); dusk.style.opacity = (L.spots.length ? (L.dim ?? COACH.dusk.dim) * f : 0).toFixed(3); putSay(f); if (L.mark) { putMark(f); if (!L) return; }
    if (t === -9) { t = 0; phase = 'gap'; L.lead = L.spots.length ? COACH.dusk.lead : 0; } t += dt; const calm = time.gap > COACH.way.rest;
    if (phase === 'gap') { if (t < (L.lead ?? time.gap)) return; if (L.times && passes >= L.times) { const x = L; dim(); L = null; x.end?.(); return; } L.lead = null; t = 0; phase = 'in'; contact = -9; if (L.hand) { if (!route()) { if (L) phase = 'gap'; return; } sew(0); along(C, 0, A); putHand(A.x, A.y, 1, ...COACH.hand.off, 0, null); } place(); }
    for (let d = time[phase]; t >= d && phase !== 'gap'; d = time[phase]) { // конец отрезка сообщаем ровно: k = 1 в конце пути, 0 — когда всё вернулось
      if (phase === 'move') { k = 1; guard(L.live, 1, 'move', A.x, A.y); } if (phase === 'out') { k = 0; guard(L.live, 0, 'out', A.x, A.y); passes++; } if (!L || !shown) return; t -= d; phase = NEXT[phase]; if (phase === 'move' && L.hand) contact = now - (L.hand === 'tap' ? .02 : 0);
    }
    if (phase === 'gap') { if (C && L.hand) baste(0, calm ? 0 : f); for (const e of [handAt, shadeAt, needle, carry]) e.style.opacity = 0; sew(0); wave.style.display = fill.style.display = 'none'; return; }
    const u = clamp(t / (time[phase] || 1)), run = L.hand !== 'tap' && L.hand !== 'hold'; if (L.hand && !route()) { hide(); if (L) L.due = now + .3; return; }
    k = phase === 'in' || phase === 'grab' ? 0 : phase === 'move' ? (L.hand === 'swipe' ? ease.inOut3(.12 + .88 * u) : L.hand && L.hand !== 'hold' ? glide(u) : L.hand === 'hold' ? u : smooth(0, 1, u)) : phase === 'let' ? 1 : 1 - smooth(0, 1, u);
    if (L.hand) {
      const fly = L.hand === 'swipe' ? COACH.follow * K * (phase === 'let' ? ease.out3(u) * .6 : phase === 'out' ? .6 + .4 * ease.out3(u) : 0) : 0, s = !run ? 0 : phase === 'in' || phase === 'grab' ? 0 : phase === 'move' ? C.len * k : C.len; along(C, s, A); const x = A.x + Math.cos(A.a) * fly, y = A.y + Math.sin(A.a) * fly, O = COACH.hand.off, a = ease.out3(u);
      if (phase === 'in') putHand(x, y, 1, O[0] * (1 - a), O[1] * (1 - a), smooth(0, .55, u), dt); else if (phase === 'grab') putHand(x, y, 1 - smooth(.1, .92, u), 0, 0, 1, dt); else if (phase === 'move') putHand(x, y, 0, 0, 0, 1, dt); else if (phase === 'let') putHand(x, y, smooth(0, 1, u), 0, 0, 1, dt); else { const q = u * u; putHand(x, y, 1, O[0] * q * .8, O[1] * q * .8, 1 - smooth(.35, 1, u), dt); }
      if (run) baste(phase === 'move' ? Math.min(C.len, s + 4 * K) : 0, f * (phase === 'in' ? (calm ? smooth(0, .6, u) : 1) : phase === 'let' ? 0 : phase === 'out' ? (calm ? 0 : smooth(.4, 1, u)) : 1));
      if (run && line.style.display !== 'none') { const up = phase === 'out' ? 1 - smooth(.1, .8, u) : 1; line.style.opacity = up.toFixed(3); const seen = phase === 'in' ? 0 : phase === 'grab' ? smooth(.55, 1, u) : up; needle.style.opacity = seen.toFixed(3); needle.style.transform = `translate3d(${A.x.toFixed(2)}px,${A.y.toFixed(2)}px,0) rotate(${(A.a * 360 / TAU).toFixed(2)}deg) scale(${K.toFixed(3)})`; const e = COACH.thread.eye * K, till = typeof L.till === 'function' ? L.till() : L.till, most = C.len * till, near = s - e < most; sew(phase === 'in' || phase === 'grab' ? 0 : clamp(s - e, 0, most), near && (phase === 'move' || phase === 'let') ? Object.assign(B, { x: A.x - Math.cos(A.a) * e, y: A.y - Math.sin(A.a) * e }) : null); }
      if (L.carry) { const till = typeof L.till === 'function' ? L.till() : L.till; carry.style.opacity = (phase === 'grab' ? smooth(.3, .8, u) : phase === 'move' ? 1 - smooth(till - .05, till, k) : 0).toFixed(3); carry.style.transform = `translate3d(${A.x.toFixed(2)}px,${A.y.toFixed(2)}px,0) rotate(${(lean - 6).toFixed(2)}deg)`; }
      putRing(); A.x = x; A.y = y;
    }
    guard(L.live, k, phase, A.x, A.y);
  }
  function glow(dt) {
    const G = COACH.spark, q = (glint.t += dt) / G.sec, c = G.box / 2; sg.clearRect(0, 0, G.box, G.box); if (q >= 1) { glint = null; spark.style.display = 'none'; return; } const a = ease.out3(q), z = 1 - smooth(.45, 1, q);
    for (const [w, col] of [[5.5, 'rgba(47,20,40,.28)'], [3.4, '#d9a748'], [1.3, '#fff3cd']]) { sg.globalAlpha = z; sg.lineWidth = w * (1 - .55 * q); sg.strokeStyle = col; sg.beginPath(); sg.arc(c, c, lerp(8, 34, a) * K, 0, TAU); sg.stroke(); }
    for (let i = 0; i < G.n; i++) { const b = i / G.n * TAU + .35 * (i % 2), r = lerp(12, G.r * (i % 2 ? 1 : .78), a) * K, s = (i % 2 ? 6.5 : 4.5) * z * K, x = c + Math.cos(b) * r, y = c + Math.sin(b) * r + 10 * q * q; sg.globalAlpha = 1; for (const [m, col] of [[1.5, 'rgba(120,72,20,.45)'], [1, '#ffe9a9']]) { sg.fillStyle = col; sg.beginPath(); for (let j = 0; j < 8; j++) { const e = b + j * TAU / 8, d = s * m * (j % 2 ? .3 : 1); sg[j ? 'lineTo' : 'moveTo'](x + Math.cos(e) * d, y + Math.sin(e) * d); } sg.fill(); } }
  }
  function tick(dt) {
    now += dt; if (L && !shown && !fingers.size && now >= L.due && (ready || !L.hand || now - L.due > LATE)) { if (covered()) L.due = now + .3; else begin(); } else if (shown && L) { if (root.clientWidth !== W || root.clientHeight !== H || covered()) { hide(); if (L) L.due = now + .3; } else {      /* экран сменил размер — урок начинается заново: и путь руки, и место слов меряются по новой картинке */ if (fresh) settle(); if (shown && L) advance(dt); } }
    if (bye > 0 && !shown) { bye -= dt; show.style.opacity = clamp(bye / COACH.dusk.out).toFixed(3); if (bye <= 0) show.style.display = 'none'; } if (glint) glow(dt);
  }
  function wake() { if (raf && !on) { on = true; last = performance.now(); id = requestAnimationFrame(loop); } }
  function loop(ms) { const dt = clamp((ms - last) / 1000, 0, .05); last = ms; tick(dt); if (L || glint || bye > 0) id = requestAnimationFrame(loop); else on = false; }

  function touch(down = true) { if (down) { bye = 0; show.style.display = 'none'; hide(); if (L) L.due = Infinity; } else { lifted = now; if (L) L.due = now + COACH.back; } }
  const spotOf = (e) => { const r = root.getBoundingClientRect(); spot = [e.clientX - r.left, e.clientY - r.top]; };
  root.addEventListener('pointerdown', (e) => { fingers.add(e.pointerId); touches++; if (!e.target?.closest?.('button,a,input,[role=button],.l-tray,.l-chips')) bare++; spotOf(e); touch(true); }, { capture: true, passive: true });
  addEventListener('pointermove', (e) => { if (fingers.has(e.pointerId)) spotOf(e); }, { capture: true, passive: true });
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, (e) => { if (fingers.delete(e.pointerId) && !fingers.size) touch(false); }, { capture: true, passive: true });
  // Уходит страница — вещь на место раньше, чем main.js запишет черновик.
  const away = () => { if (shown) { hide(); if (L) L.due = now + .6; } fingers.clear(); }; addEventListener('visibilitychange', () => { if (document.hidden) away(); }, true); addEventListener('pagehide', away, true);

  const coach = {
    face: null,
    play(o) {
      if (!o?.id) return; const rest = { thread: undefined, way: undefined, times: 0, text: null, dim: undefined, at: 'auto', avoid: null, by: null, mark: null, live: null, light: () => [], path: null, end: null, over: false, carry: null, till: 1 }, beat = { ...TIME[!o.hand ? 'none' : TIME[o.hand] ? o.hand : 'way'], ...o.time };
      if (L?.id === o.id) { const text = L.text; Object.assign(L, o, { beat }); if (shown && T(text) !== T(L.text)) place(); return; }                  // тот же урок — новые данные, показ не сбивается
      if (shown) hide(); passes = 0; L = { ...rest, ...o, beat, due: fingers.size ? Infinity : now + (o.wait || 0) }; fit(); wake();   // прошлый показ, если он гаснет, догасает сам: begin() начнёт с чистого
    },
    touch(down = true) { touch(down); if (down && L && !fingers.size) L.due = now + COACH.back; },   // позвали без настоящего касания — отсчёт сразу
    done(id) { if (L?.id !== id) return; if (C) along(C, C.len, B); const p = fingers.size || now - lifted < .35 || !C ? spot : [B.x, B.y]; hide(); L = null;   // палец ещё здесь — искра под ним, ушёл — там, куда вела рука
       glint = { t: 0 }; spark.style.display = ''; spark.style.transform = `translate(${(p[0] - COACH.spark.box / 2).toFixed(1)}px,${(p[1] - COACH.spark.box / 2).toFixed(1)}px)`; audio?.play?.('perfect', { n: 3, gain: .6 }); haptic?.('pop'); log('event', 'learned', id); wake(); },
    stop() { if (shown) dim(); L = null; },
    /** Не сейчас: игрок занят делом. Руки на экране ещё нет — пусть подождёт. */
    later(s = .4) { if (L && !shown && L.due !== Infinity) L.due = Math.max(L.due, now + s); },
    get on() { return shown && L ? L.id : null; }, get id() { return L?.id || null; }, get down() { return fingers.size > 0; }, get touches() { return touches; }, get bare() { return bare; },
    /** Для стендов и проверок: createCoach({ raf: false }) и свой ход времени. state — что сейчас на экране. */
    tick, state: () => ({ id: L?.id || null, hand: L?.hand || null, shown, phase, k, x: A.x, y: A.y, pose, passes, words: where && L?.text ? { ...where, w: say.offsetWidth, h: say.offsetHeight } : null, spots: L?.spots || [], path: C ? C.X.map((x, i) => [x, C.Y[i]]) : null }),
    dispose() { L = null; hide(); cancelAnimationFrame(id); el.remove(); }, el,
  };
  fit(); return coach;
}

// ───────────────────────────── палец перенимает вещь у руки ─────────────────────────────
/** px от пути руки: ближе — палец лёг на вещь. wide — идёт урок, берём щедро; tip — тихая подсказка: только там, где вещь сейчас. */
/** Куда рука ставит палец на кнопке { x, y, w, h }: у широкой — на нижний край, у круглой — правее и ниже середины. Слова и значок под пальцем остаются видны. */
export const tipOn = (b) => b && (b.w > b.h * 1.5 ? [b.x + b.w * .6, b.y + b.h * .86] : [b.x + b.w * .68, b.y + b.h * .74]);
export const TRAIL = { wide: 64, tip: 44 };
/** След руки. Палец лёг посреди показа — вещь переходит к нему, а не прыгает на место у него из-под пальца. Шаг зовёт note() из своего live, а на касании первым делом take(): 'stop' и касание приходят одним событием. */
export function createTrail() {
  let way = [], held = null;
  return {
    /** keep — что помнить о вещи: вернётся из take(). */
    note(k, phase, x, y, keep) { if (phase === 'grab') way = [[x, y, 0]]; else if (phase === 'move' && way.length) way.push([x, y, k]); else if (phase === 'stop') held = way.length ? { ...keep, at: k, way } : null; },
    /** → { d, k, way, … }: сколько px от пальца до пройденного рукой пути и какая его доля под ним. tip — мерить только у самой вещи. null — руки не было. */
    take(x, y, tip = false) {
      const h = held; held = null; if (!h) return null; let d = 1e9, k = 0;
      for (let i = 0; i < h.way.length; i++) { const a = h.way[Math.max(0, i - 1)], b = h.way[i]; if (tip && (a[2] > h.at || b[2] < h.at)) continue; const dx = b[0] - a[0], dy = b[1] - a[1], s = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)), q = Math.hypot(a[0] + dx * s - x, a[1] + dy * s - y); if (q < d) { d = q; k = lerp(a[2], b[2], s); } }
      return { ...h, d, k };
    },
    /** Новый кадр: касание, что оборвало показ, уже разобрано. */
    clear() { held = null; },
  };
}

// ───────────────────────────── наставник шага ─────────────────────────────
/** Лестница подсказок, секунды (FTUE.md, «Если игрок застыл»). Тройки — по числу сданных платьев: ни одного · одно-два · от трёх. Новичок замирает не от раздумий, а от «что дальше?». */
export const TUTOR = {
  poll: .15,                 // как часто спрашиваем шаг, что показать
  still: [2.5, 3.5, 5],      // экрана не касались столько — выходит рука, тихо: без сумерек и слов, один раз
  loud: [.2, .8, 2.5],       // и после неё не тронули — ещё через столько громко, как в самый первый раз: темнеет, слова, рука
  again: 3, rest: 5, most: 4,   // проходов в громкой · передышка перед следующей, каждый раз вдвое длиннее · но не больше чем во столько раз
  lost: [2, 3, 8], after: 1, // касаний подряд мимо кнопок, от которых работа не сдвинулась: пробует и не попадает — громко сразу; через столько после последнего. Кто сшил три платья, тот, может быть, просто её крутит
  see: .9,                   // палец ушёл: столько ждём, сдвинулась ли от него работа
};
/** Значение из тройки для этого игрока; без сейва — как у бывалого. */
export const patience = (ctx, list = TUTOR.still) => { const n = ctx.save ? ctx.save.album?.length || 0 : 9; return list[n > 2 ? 2 : n ? 1 : 0]; };
/** Что показать — решает шаг, когда и насколько громко — наставник.
 *  pick(still, now) → урок, каким его берёт play; null — показывать нечего, убрать; undefined — игрок занят делом: руку придержать, урок не снимать. still — сколько секунд экрана никто не касался.
 *  work() → что игрок уже сделал, одной строкой или числом: сменилось — у него получается, и лестница начинается сначала. Нет work — сначала после любого касания.
 *  now: true — ждать нечего: сейчас же и громко (рамка вот-вот закроется, а он её уже раз упустил).
 *  Не выучен — с сумерками и словами, пока не выучат. Выучен — тихая рука, а не помогла — снова громко. Новичку, которому этот жест показывали громко, дальше громко сразу. key — если один жест ведёт к разным целям; soft: true — это только подсказка, урока такого нет. */
export function createTutor(ctx, pick, work = null) {
  let cur = null, plan = null, mode = 'full', seen = -1, since = null, free = 0, next = 0, clock = 0, rest = 0, mute = false, moved = false, tier = 0, round = 0, lost = 0, was, tried = false, bare = 0; const hard = new Set();
  const off = () => { if (cur) { cur = null; ctx.coach.stop(); } }, age = (list) => patience(ctx, list);
  const show = (o, key) => {
    plan = o; if (mode === 'full') return ctx.coach.play(o);
    if (mode === 'soft') return ctx.coach.play({ ...o, id: '~' + key, light: () => [], text: null, mark: null, wait: 0, times: 1, end() { cur = null; tier = 1; rest = clock + age(TUTOR.loud); } });
    hard.add(o.id); tier = 1; ctx.coach.play({ ...o, id: '!' + key, wait: 0, times: TUTOR.again, end() { cur = null; rest = clock + TUTOR.rest * Math.min(TUTOR.most, 2 ** round++); } });
  };
  /** Помогло ли касание: смотрим, когда палец ушёл и рука ничего не показывает — показ сам меняет платье. */
  function weigh(c, now) {
    const w = work(); if (w !== was) { was = w; bare = c.bare; tried = false; lost = tier = 0; return; }
    if (tried && now - since > TUTOR.see) { tried = false; lost += c.bare - bare; bare = c.bare; }
  }
  return {
    /** Шаг начался. */
    begin() { cur = since = null; mute = moved = tried = false; next = rest = free = tier = round = lost = 0; was = undefined; bare = ctx.coach?.bare ?? 0; if (age([0, 0, 1])) hard.clear(); },
    update(now) {
      const c = ctx.coach; if (!c || mute) return; clock = now;
      if (since == null || c.down || c.touches !== seen) { if (since != null && c.touches !== seen) { tried = true; rest = round = 0; if (!work) tier = 0; } moved = since != null; seen = c.touches; since = now; if (mode !== 'full') off(); }
      if (now < next) return; next = now + TUTOR.poll; if (work && !c.down && !c.on) weigh(c, now);
      const still = now - since, o = pick(still, now); if (o === undefined) { free = now; return c.on ? undefined : c.later(); } if (!o) return off();
      const key = o.id + (o.key ? ':' + o.key : ''), full = !o.soft && !!ctx.learn?.need?.(o.id), stuck = tier > 0 || lost >= age(TUTOR.lost), quiet = now - Math.max(since, free);      // quiet — с тех пор, как игрок вправду может что-то сделать
      if (cur === key && (mode === 'full') === full) { if (o !== plan && !c.on) show(o, key); return; }            // урок тот же, а вещь игрок уже сдвинул сам: руки на экране нет — отдаём ей новый план, иначе она повела бы от прежнего места и вернула прежнее
      off(); if (full ? moved && still < COACH.back : !o.now && (quiet < (stuck ? TUTOR.after : age(TUTOR.still)) || now < rest)) return; cur = key; mode = full ? 'full' : o.now || stuck || hard.has(o.id) ? 'loud' : 'soft'; show(o, key);
    },
    /** Сделал сам, как показывали: в сейв, а если рука как раз учила — искра. */
    done(id) { const now = mode === 'full' && cur && ctx.coach?.id === id; if (ctx.learn?.need?.(id)) ctx.learn.done(id); if (now) ctx.coach.done(id); else if (cur && (mode !== 'full' || cur.split(':')[0] === id)) ctx.coach.stop(); else return; cur = null; },
    /** Что сейчас показывает: id урока; подсказка — тоже. soft — рука без слов и сумерек. */
    get on() { return cur; }, get soft() { return !!cur && mode === 'soft'; },
    /** Ушли из шага; mute — играет бот, подсказывать некому. */
    stop(quiet = false) { off(); mute = quiet; },
  };
}
