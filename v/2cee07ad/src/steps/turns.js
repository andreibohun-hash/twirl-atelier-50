// turns.js — заказы с поворотом (DEPTH.md, пункт 7): переделка, «угадайте», один отрез. Здесь общее для шагов на фигуре; у обычного заказа всё это спит.
import { HOW } from '../data.js';
import { clamp, damp, log } from '../util.js';

/** Пожелание под сургучом: не угадано и не подсказано. */
export const sealed = (dress, id) => !!dress?.guess && !dress.guess.hit.includes(id) && !dress.guess.told.includes(id);

// ───────────────────────────── угадайте: лицо — прибор ─────────────────────────────
/** cold — отгадка холоднее, и улыбки нет вовсе; back — на сколько надо отойти назад, чтобы лицо передумало (меньше — это дрожь пальца); dur — лицо догоняет палец, с.
 *  word — какое изменение ткани, а какое вещи стоит слов; every — секунд между словами; hold — сколько стоит ответ, с. */
const GAUGE = { cold: .3, back: .05, dur: .15, word: { fabric: .03, shape: .02, decor: .01 }, every: 2.5, hold: 1.3, least: .3 };
const POINTS = new Set(['hem', 'side', 'sleeve', 'neck']);
/** Сколько ещё идти до отгадки: ровно в шагах пальца, а не в градусах. */
const far = (h) => Math.min(20, 1 / Math.max(h, .01) - 1);

/** Ближе — улыбка шире, дальше — сомнение, и всё это под пальцем. Слова — только на смену ткани или вещи. heat — core.hunch. */
export function createGauge(ctx, talk, step) {
  let on = false, order = null, was = [], now = [], best = 0, low = 0, dir = 0, lead = 0, said = -9; const drift = [];
  const total = (heat) => -heat.reduce((s, h) => s + far(h), 0), h = () => ctx.heroine;
  const warm = (v, dur, least = 0) => h().face(v < GAUGE.cold && !least ? 'neutral' : Math.max(least, clamp((v - GAUGE.cold) / (1 - GAUGE.cold))), dur);
  const settle = () => { best = low = total(now); dir = 0; drift.length = 0; };
  /** Как изменилась отгадка в целом и какое пожелание сдвинулось сильнее. */
  function change(a, b) { let d = 0, top = -1; b.forEach((v, i) => { const e = v - (a[i] ?? 0); d += e; if (Math.abs(e) > top) { top = Math.abs(e); lead = i; } }); return d; }
  return {
    get on() { return on; },
    /** heat — с чего начинаем; null — заказ обычный. */
    begin(o, heat) { order = o; on = !!heat; said = -9; if (on) { was = heat.slice(); now = heat.slice(); settle(); } },
    /** Палец ведёт: звать каждый кадр. */
    follow(heat) {
      let top = 0; heat.forEach((v, i) => { drift[i] = (drift[i] || 0) * .9 + v - (now[i] ?? v); if (Math.abs(drift[i]) > top) { top = Math.abs(drift[i]); lead = i; } }); now = heat.slice(); const s = total(now);
      if (dir >= 0) { best = Math.max(best, s); if (s < best - GAUGE.back) { dir = -1; low = s; } } if (dir <= 0) { low = Math.min(low, s); if (s > low + GAUGE.back) { dir = 1; best = s; } }
      if (dir > 0) warm(now[lead], GAUGE.dur); else if (dir < 0) h().face('doubt', GAUGE.dur);
    },
    /** Легла ткань, приколота вещь, перетёк силуэт, отпущена точка: ответ целиком. mute — лицо занято другим, отвечаем только словом. Возвращает −1 | 0 | 1. */
    judge(heat, t, by, mute = false) {
      const d = change(was, heat), eps = GAUGE.word[step] ?? .02; was = heat.slice(); now = heat.slice(); settle(); if (POINTS.has(by)) return 0;
      let way = Math.abs(d) >= eps ? Math.sign(d) : 0; if (!way && step === 'fabric' && order.wishes.some((w, i) => heat[i] < 1 && HOW[w]?.steps.at(-1) === step)) way = -1;      // ткань мимо того, что исполняет только ткань, — тоже ответ
      if (!way) { if (!mute) h().face('neutral', .3); return 0; } if (mute) { /* лицо уже ответило */ } else if (way > 0) warm(now[lead], .2, GAUGE.least); else h().face('doubt', .2);
      if (t - said >= GAUGE.every && talk?.quick(way > 0 ? 'hot' : 'cold')) said = t; log('event', 'hunch', (way > 0 ? 'hot ' : 'cold ') + heat.map((v) => v.toFixed(2)).join(' ')); return way;
    },
    /** Платье стоит, как есть: отсюда считаем следующую смену. */
    mark(heat) { was = heat.slice(); now = heat.slice(); settle(); },
    /** Ткань только показали: heat — что вышло бы, k — насколько близко её поднесли, 0…1. */
    ponder(heat, k) { if (k < .3) { this.rest(.3); return; } const d = change(was, heat); if (Math.abs(d) < GAUGE.word.fabric) h().face('neutral', .25); else if (d > 0) warm(heat[lead], .2, GAUGE.least); else h().face('doubt', .2); },
    /** Никто ничего не трогает: лицо помнит, насколько близко. */
    rest(dur = .7) { const v = Math.max(0, ...now.filter((x) => x < 1)); if (v < GAUGE.cold) h().face(now.every((x) => x >= 1) ? 'smile' : 'neutral', dur); else warm(GAUGE.cold + (v - GAUGE.cold) * .5, dur); },
    hold: GAUGE.hold,
  };
}

// ───────────────────────────── один отрез ─────────────────────────────
/** close — остаток меньше: ушло до нитки (то же число у правил); ease — отрез догоняет смену ткани, 1/с; tug — м, дальше точка за пальцем не тянется; back, damp — как она отскакивает: жёсткость и трение пружины; least — с чего готовый силуэт начинает расти, когда шёлка мало. */
const YARD = { close: .08, ease: 7, tug: .055, back: 420, damp: 17, least: { len: .35, full: .15, sleeve: .15, puff: 0 } };
/** Отрез внизу кадра и упор, когда он кончился. dress — платье, которое сейчас меряем. */
export function createYard(ctx) {
  const Y = {}; let order = null, shown = 1, stuck = false, drawn = '';
  const read = () => ctx.core.yard(ctx.garment.dress, order, Y).left, draw = () => { const key = shown.toFixed(4) + stuck; if (key !== drawn) { drawn = key; ctx.ui.cloth?.({ fabric: order.cloth.fabric, left: shown, stuck }); } };
  return {
    get on() { return !!order; }, /** Из отреза сшита юбка: длина и пышность его тратят. */ get skirt() { return !!order && ctx.garment.dress.fabric.skirt === order.cloth.fabric; }, get stuck() { return stuck; }, get left() { return order ? read() : 1; }, get spent() { return !!order && read() < (ctx.core.CFG?.turns?.close ?? YARD.close); },
    /** whole — отрез ещё целый: на ней ничего нет. */
    begin(o, whole) { order = o.cloth && ctx.core.yard ? o : null; stuck = false; drawn = ''; if (order) { shown = whole ? 1 : read(); draw(); } },
    /** direct — палец ведёт: отрез едет вместе с ним, а не догоняет. whole — как в begin. */
    update(dt, direct, whole) { if (!order) return; const to = whole ? 1 : read(); shown = direct ? to : damp(shown, to, YARD.ease, dt); if (Math.abs(shown - to) < 1e-4) shown = to; draw(); },
    /** Уткнулись или отпустило. Возвращает true, если уткнулись только что. */
    stop(k) { const fresh = k && !stuck; stuck = !!k; return fresh; },
    /** Форма, на которую хватает отреза: was — до жеста, want — после. Возвращает { shape, short: { ключ: какая доля хода не прошла } | null }. */
    fit(was, want) {
      const patch = {}; for (const k in want) if (want[k] !== was[k]) patch[k] = want[k]; const got = ctx.core.fitYard({ ...ctx.garment.dress, shape: was }, order, patch); if (got === patch) return { shape: want, short: null };
      let short = null; for (const k in patch) if (got[k] !== patch[k]) (short ||= {})[k] = typeof got[k] === 'number' ? 1 - (got[k] - was[k]) / (patch[k] - was[k]) : 1; return { shape: { ...was, ...got }, short };
    },
    /** Готовый силуэт из остатка: сам он остаётся собой, а длина, пышность и рукав — на сколько хватит. Хватает на весь — вернёт его же. */
    cut(shape) {
      const d = ctx.garment.dress, low = { ...shape }; for (const k in YARD.least) low[k] = Math.min(shape[k], YARD.least[k]); if (ctx.core.yard({ ...d, shape: low }, order, Y).used > Y.have) return ctx.core.fitYard(d, order, shape);
      const got = ctx.core.fitYard({ ...d, shape: low }, order, shape); return got === shape ? shape : { ...low, ...got };
    },
    /** keep — следующий шаг покажет его сам. */
    end(keep = false) { if (order && !keep) ctx.ui.cloth?.(null); order = null; },
  };
}
/** Точка на упоре: тянется за пальцем всё неохотнее, отпустили — отскакивает. x — смещение, v — его скорость; to — куда тянет палец (THREE.Vector3, метры) или null. */
export function spring(s, to, dt) {
  if (to) { const l = to.length() || 1e-6, k = YARD.tug * (1 - Math.exp(-l / YARD.tug)) / l; s.v.set(0, 0, 0); s.x.lerp(s.t.copy(to).multiplyScalar(k), 1 - Math.exp(-34 * dt)); return; }
  if (s.x.lengthSq() < 1e-9 && s.v.lengthSq() < 1e-6) { s.x.set(0, 0, 0); return; } const n = Math.ceil(dt / .008), h = dt / n; for (let i = 0; i < n; i++) { s.v.addScaledVector(s.x, -YARD.back * h).multiplyScalar(Math.exp(-YARD.damp * h)); s.x.addScaledVector(s.v, h); }
}

// ───────────────────────────── переделка ─────────────────────────────
/** Ткань на часть платья. У переделки замена одна: прежняя в тот же миг возвращается к бабушкиной. */
export function layFabric(ctx, order, part, id, opt) {
  const g = ctx.garment; if (!order.old) return g.setFabric(part, id, opt); const f = ctx.core.swap(g.dress, order, part, id); for (const p in f) if (f[p] !== g.dress.fabric[p]) g.setFabric(p, f[p], opt);
}
/** Какая часть бабушкиного платья уже заменена; null — ни одной. */
export const renewed = (dress, order) => (order.old ? ['skirt', 'bodice', 'sleeve'].find((p) => dress.fabric[p] !== order.old.fabric[p]) || null : null);
