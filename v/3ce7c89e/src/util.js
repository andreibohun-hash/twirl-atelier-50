// util.js — мелочь, общая для всех модулей: числа, генератор случайных чисел с сидом, журнал, язык.
export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Плавное приближение, не зависящее от частоты кадров: k — «во сколько раз за секунду» (6 — мягко, 18 — цепко). */
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const ease = { out3: (t) => 1 - (1 - t) ** 3, inOut3: (t) => (t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2), back: (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2 };

/** Генератор случайных чисел с сидом (PROTO-BASE §5): Math.random в проекте не используется. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const T0 = typeof performance !== 'undefined' ? performance.now() : 0;
export const now = () => performance.now() / 1000;
/** Журнал событий (PROTO-BASE §11): одна строка на событие. kind: screen | fx.start | fx.end | event | input | sound. */
export function log(kind, name, info = '') {
  console.log('[game] ' + JSON.stringify({ t: +((performance.now() - T0) / 1000).toFixed(3), kind, name, info: String(info) }));
}

// Пауза для всего, что готовится впрок: программы, места, картинки. Ролик, родное окно или фон — встаёт вместе с игрой и потом идёт с того же места. Включает frame.js, ждут shaders/prove.js, shaders/turn.js и stage.lull.
let shut = null, open = null;
export const halt = (on) => { if (on) shut ||= new Promise((r) => { open = r; }); else if (shut) { shut = null; open(); } };
/** Дождаться конца паузы. Паузы нет — сразу. */
export const going = async () => { while (shut) await shut; };

/** Язык: ?lang=ru|en → сохранённый выбор → язык устройства. */
const LANG_KEY = 'twirl-atelier-50.lang';
let _lang = null;
export function lang() {
  if (typeof __STORE__ !== 'undefined' && __STORE__) return 'en';
  if (_lang) return _lang;
  let q = null; try { q = new URLSearchParams(location.search).get('lang') || localStorage.getItem(LANG_KEY); } catch { /* нет хранилища */ }
  _lang = q === 'ru' || q === 'en' ? q : (typeof navigator !== 'undefined' && /^(ru|be|uk|kk)/i.test(navigator.language || '') ? 'ru' : 'en');
  return _lang;
}
export function setLang(l) { _lang = l; try { localStorage.setItem(LANG_KEY, l); } catch { /* нет хранилища */ } }
/** На сайте — пара { ru, en }. В архиве сборщик подставляет ключ, общую таблицу EN и shell.loc. */
export function T(o, ...args) {
  if (o == null) return '';
  let value;
  if (typeof o === 'string') value = o;
  else if (typeof __STORE__ !== 'undefined' && __STORE__) {
    if (!o.key) return '';
    const translated = __STORE_LOC__(o.key);
    value = typeof translated === 'string' && translated ? translated : __STORE_EN__[o.key] || '';
  } else value = o[lang()] || o.en || o.ru || '';
  if (!args.length || typeof value !== 'string') return value;
  return value.replace(/\{([1-5])\}/g, (token, n) => args[n - 1] ?? token);
}
