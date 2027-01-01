// shell.js — разговор с приложением: мост window.pfSdk оболочки Proto-vibe (SayGames). Единственное место, где игра его зовёт; баланс из лончера читает remote.js.
// Моста нет — обычный браузер и наша ссылка: те же функции молча отвечают по умолчанию, игра разницы не замечает.
// Правило оболочки: на старт заказа — один start(n), на него — ровно один исход, потом next(). Номер растёт только вперёд.
import { log } from './util.js';

const pf = globalThis.pfSdk || null;
/** Обычная страница, а не архив для бота: работают хеши, хук и клавиши. */
export const DEV = typeof __STORE__ === 'undefined';
const hash = new Set(DEV ? (globalThis.location?.hash || '').slice(1).split(/[&,]/).filter(Boolean) : []);
/** Сборка для бота: без титула-меню, выбора языка, сброса и отладки. В браузере то же самое показывает хеш #store. */
export const STORE = typeof __STORE__ !== 'undefined' ? !!__STORE__ : hash.has('store');
if (STORE) globalThis.document?.documentElement.classList.add('app');     // во весь экран, без рамки-«телефона» (index.html)
/** Обучение для аналитики: прямая линия первого заказа. Порядок не менять и в середину не вставлять — воронка сдвинется. */
const LINE = ['open', 'wish', 'pull', 'trace', 'hold', 'twirl', 'snap', 'card'];
const DEMO = !pf && hash.has('ads');                // предложения за ролик в браузере: вместо ролика — пауза
const SHOW = 1000;                                  // мс: сколько длится пауза вместо ролика

/** Мост старее игры или ответил ошибкой — игра идёт дальше. */
function ask(what, f, or) { if (!pf) return or; try { const r = f(); return r === undefined ? or : r; } catch (e) { log('event', 'shell.' + what, 'нет ответа: ' + (e?.message || e)); return or; } }
const later = async (what, f, or) => { try { const r = await f(); return r === undefined ? or : r; } catch (e) { log('event', 'shell.' + what, 'сорвалось: ' + (e?.message || e)); return or; } };
const ears = {}, tell = (name, x) => { let r; for (const f of ears[name] || []) r = f(x) || r; return r; };
let bar = 0, done = false, step = 0, live = null;
let watching = null, early = false, missed = null; const credit = new Set();      // идёт ролик · подтвердился, пока шёл · на него ответили «нет» · награды, которые выдать было уже не к чему
let pauses = 0;
// У части мостов next() не возвращает признак показа, зато сам показ ставит игру на паузу.
async function adCall(what, request) {
  const before = pauses;
  const answer = await later(what, request, false);
  if (answer === true || pauses !== before) tell('adShown');
  return answer;
}
/** Ролик подтвердился после закрытия. Один ролик — одна награда: второе подтверждение и чужое место не слушаем. Выдаёт main.js; не к чему — следующее нажатие там же без ролика. */
function late(x) {
  const id = typeof x === 'string' ? x : x?.id ?? x?.place ?? x?.placement ?? (watching || missed); if (id === watching && watching) { early = true; return; }
  if (!missed || id !== missed) return; missed = null; const now = !!tell('reward', id); if (!now) credit.add(id); log('event', 'ad.late', id + (now ? '' : ' — в долг'));
}
ask('on', () => { pf.on('rewardLate', late); return null; });

export const shell = {
  on: !!pf,
  cheats: pf?.cheats === true,                             // только в сборке с читами: в стор она не попадает
  get safe() { return !!pf?.gpu?.safe || hash.has('safe'); },   // видеокарта, на которой тени и послеобработка дают белый экран

  /** Полоса загрузки, 0…1, только вперёд. */
  progress(k) { if (done || !(k > bar)) return; bar = Math.min(1, k); const e = globalThis.document?.querySelector('[data-pf-fill]'); if (e) e.style.width = (bar * 100).toFixed(1) + '%'; ask('progress', () => pf.loadingProgress(bar)); },
  /** Игра нарисована и ловит палец. Один раз за запуск, до первого start(). */
  ready() { if (done) return; shell.progress(1); done = true; const e = globalThis.document?.getElementById('pf-loading'); if (e) { e.classList.add('gone'); setTimeout(() => e.remove(), 600); } log('event', 'shell.ready'); ask('ready', () => pf.ready()); },

  level: {
    start(n, tag) { live = { n, tag }; log('event', 'level.start', n + ' ' + tag); ask('start', () => pf.level.start(n, tag)); },
    complete(score) { if (!live) return; log('event', 'level.complete', live.n + ' ' + score); live = null; ask('complete', () => pf.level.complete(score)); },
    /** Игрок сам ушёл с заказа: такое бывает только в дев-сборке и у читов. */
    leave(why) { if (!live) return; log('event', 'level.leave', live.n + ' ' + why); live = null; ask('leave', () => pf.leave(why)); },
    /** Между заказами: здесь оболочка решает, показать ли рекламу. Ждём, сколько она скажет. */
    next: () => adCall('next', () => pf?.level.next()),
  },

  ads: {
    get timed() { return !watching && (DEMO || typeof pf?.ads?.interstitial === 'function'); },
    async afterWork() {
      if (!this.timed) return;
      log('event', 'ad.interstitial', 'work_done');
      if (DEMO) { tell('pause'); await new Promise(r => setTimeout(r, SHOW)); tell('resume'); return; }
      await later('interstitial', () => pf.ads.interstitial("ad_interstitial_work_done"), false);
    },
    ready: (id) => (DEMO || credit.has(id) ? true : ask('ads', () => !!pf.ads.isRewardedReady(id), false)),
    offered(id) { log('event', 'ad.offer', id); ask('ads', () => pf.ads.offerShown(id)); },
    /** true — ролик досмотрен, награду выдать. Своего срока не ставим: оболочка отвечает всегда. */
    async watch(id) {
      if (credit.delete(id)) return true; log('event', 'ad.watch', id); if (DEMO) { tell('pause'); await new Promise((r) => setTimeout(r, SHOW)); tell('resume'); tell('adShown'); return true; }
      watching = id; early = missed = null; const ok = (await adCall('ads', () => pf?.ads.rewarded(id))) === true || !!early; watching = null; missed = ok ? null : id; log('event', 'ad.' + (ok ? 'done' : 'none'), id); return ok;
    },
    /** Ролик досмотрен, а выдать награду уже не к чему: следующее нажатие там же — без ролика. */
    owe(id) { credit.add(id); log('event', 'ad.owe', id); },
  },
  /** before — сколько монет было до изменения. */
  coins: { got(from, n, before) { if (n > 0) ask('coins', () => pf.events.softIncome(from, n, before)); }, spent(on, n, before) { if (n > 0) ask('coins', () => pf.events.softOutcome(on, n, before)); } },
  /** Шаг обучения. Пропущенные по дороге досылаем: линия без дыр. */
  lesson(id) { const k = LINE.indexOf(id); if (k < step) return; for (; step <= k; step++) ask('tutorial', () => pf.tutorial.step('main', String((step + 1) * 10).padStart(3, '0') + '_' + LINE[step])); if (step === LINE.length) ask('tutorial', () => pf.tutorial.complete()); },
  /** Обучение пройдено раньше — в прошлый запуск или другим сейвом. */
  taught() { step = LINE.length; },
  screen(name) { ask('screen', () => pf.events.screen?.(name)); },
  click(screen, what) { ask('click', () => pf.events.click?.(screen, what)); },
  item(name, owned, from) { ask('item', () => pf.events.itemReceived?.(name, owned, from)); },
  event(name, o = {}) { log('event', 'own.' + name, JSON.stringify(o)); ask('event', () => (pf.events.custom ? pf.events.custom(name, o) : pf.events.track(name, String(o.tag ?? ''), o.param1 ?? 0))); },

  /** Вырез и нижняя полоса, CSS px: env(safe-area-inset-*) в Android WebView отвечает нулём. null — моста нет, верим CSS. */
  inset() { const s = ask('viewport', () => pf.viewport?.safe, null); return s ? { top: +s.top || 0, right: +s.right || 0, bottom: +s.bottom || 0, left: +s.left || 0 } : null; },
  /** Окно настроек у нас своё: выключатели передаём оболочке, чтобы её звук и вибрация слушались тех же. */
  prefs({ sound, music, vibration }) { ask('settings', () => { Promise.resolve(pf.settings.set({ sound, music, vibration })).catch(() => 0); return null; }); },
  /** Перевод строки из лончера; null — нет, берём свою. */
  loc: (key) => ask('loc', () => (pf.loc.has(key) ? pf.loc.get(key) : null), null),
  /** 'pause' 'resume' — реклама, родное окно, фон · 'viewport' · 'back' — вернуть true, если нажатие забрала игра · 'reward' — наше: запоздалая награда, true — выдана. */
  listen(name, f) { (ears[name] ||= []).push(f); if (name !== 'reward' && name !== 'adShown' && ears[name].length === 1) ask('on', () => { pf.on(name, (x) => tell(name, x)); return null; }); },
};
shell.listen('pause', () => { pauses++; });
