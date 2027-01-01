// main.js — связывает модули в игру: загрузка, экраны, порядок шагов заказа, цикл кадра, ввод, сейв, дебаг-хук.
// Правил и картинки здесь нет: правила — core.js, картинка — stage/materials/garment/heroine, шаги — steps/*.
// Открывается в два приёма (STORE.md): стол с письмом — чистый DOM, сразу; трёхмерный мир — world.js, фоном, пока письмо читают. Three.js сюда не импортировать.
import { file, later, hurry, release as letGo } from './load.js';   // первым: дальше все файлы игры идут через него
import { shell, STORE, DEV } from './shell.js';
import './remote.js';                               // баланс из лончера: до первого обращения к правилам
import { createUI } from './ui.js';
import { createAtelier } from './atelier-ui.js';
import { setLanterns } from './atelier-room.js';
import { createAudio, haptic } from './audio.js';
import * as core from './core.js';
import { gazette, post } from './gazette.js';
import { createFrame } from './frame.js';
import { createMeter, createStrip } from './meter.js';
import { createRescue } from './rescue.js';
import { createCoach } from './coach.js';
import { ORDERS, SCENES, CLIENTS, FABRICS, TRIMS, DECOR, byId } from './data.js';
import { log, T, clamp, damp, going } from './util.js';
import { createWorkTimer } from './work-timer.js';

const MAIN = {
  refit: 800,         // мс: период сверки размера (адресная строка телефона меняет высоту без события)
  dprMax: 2,
  settle: 3,          // с: после смены экрана плавность не измерять — он ещё въезжает
  patience: 5,        // с: и ещё столько — если вещи других шагов до сих пор собираются в фоне; дальше измеряем как есть: играет-то он сейчас
  prime: 4.5,         // с: дольше рука на титуле первый шаг не ждёт
  rise: 420,          // мс: письмо легло на стол — и мир начинает собираться (вернувшемуся; в первый запуск — с касанием письма, см. fresh)
  lay: 2500,          // мс: дольше картинок и шрифтов стола не ждём
  autoWait: 0.7,      // с: пауза бота перед ответом на экран
  hello: 1.9,         // с: сколько клиентка машет, когда вошла
  photo: [600, 800],  // px: снимок в альбом
  before: [540, 720], // px: снимок «было» у переделки: на карточке и в газете он вдвое меньше нового
  photoKeep: 24,      // сколько снимков хранить
  titleLift: -.17,    // м: на титуле с третьей кнопкой кадр ниже — фигура выше, подол не ложится на логотип
  freeAfter: 1,       // сдано заказов — и открыта свободная мастерская
  stockWait: 6,       // с: дольше первый шаг не ждёт тканей с сети — рисунок ляжет, когда придёт
};
const SAVE_KEY = core.CFG.saveKey, PHOTO_KEY = 'twirl-atelier-50.photo.', BAG = 'twirl-atelier-50:';   // BAG — сейв в имени вкладки: туда, если хранилище не пишет
const STEPS = core.CFG.steps, route = (order) => order.steps || STEPS;   // в первых заказах шагов меньше
/** Что лежит на столе с первого кадра. Клиентка первого письма и место, куда она зовёт, — сверх того. */
const TABLE = ['plates/table.webp', ...['paper', 'envelope', 'envelope_open', 'seal', 'desk_rose', 'desk_scissors', 'desk_album', 'desk_spool', 'hand_point', 'hand_press'].map((x) => 'ui/' + x + '.webp')], FONTS = ['600 24px Cormorant', 'italic 500 24px Cormorant', '500 14px Manrope'];
/** Какой шаг закрывает какую строчку обучения в аналитике (shell.lesson). */
const TAUGHT = { fabric: 'pull', cut: 'trace', sew: 'hold', reveal: 'snap' };
const AD = { double: 'ad_rewarded_double', fix: 'ad_rewarded_fix', loan: 'ad_rewarded_loan' };
/** Платье титула, пока своего нет: образец из этого заказа (лунный бал — пышное и сияет). */
const TITLE_ORDER = 3;

const frame = document.getElementById('frame'), cv = document.getElementById('cv');
const query = new URLSearchParams(DEV ? location.search : ''), hash = new Set(DEV ? location.hash.slice(1).split(/[&,]/).filter(Boolean) : []);   // в архиве для бота ни адрес, ни хеш ничего не включают

// ───────────────────────────── хранилище ─────────────────────────────
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch { /* нет хранилища */ } },
};
const JOURNAL_KEY = 'twirl-atelier-50.print.';
const preview = DEV && !!globalThis.TWIRL_PREVIEW;
const OFFSET = 'twirl-atelier-50.preview.offset';
let skipDays = 0;
function mountAtelier(ui) {
  if (preview) skipDays = Number(store.get(OFFSET)) || 0;
  const read = () => G.save;
  ui.atelier = createAtelier({
    root: document.getElementById('ui'), read,
    write: save => { ctx.save = save; },
    sound: id => ctx.audio?.play(id),
    photo: (a,slot) => store.get(JOURNAL_KEY+slot) || (a && store.get(PHOTO_KEY+a.id)),
    day: () => core.atelier.localDay(new Date()) + skipDays,
    advance: preview ? () => { store.set(OFFSET, String(++skipDays)); } : null,
  });
  if (preview && query.get('fast') === '1') {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'at-fast'; b.hidden = true;
    b.textContent = T(globalThis.TWIRL_PREVIEW.finish);
    b.addEventListener('click', () => {
      if (!G.stepId || !step || G.quick) return;
      G.quick = true; b.hidden = true; step.auto();
    });
    document.getElementById('ui').append(b);
    G.quickButton = b;
  }
}
// Миниатюры выпуска переживают вытеснение исходников из обычного альбома.
async function archivePhoto(slot, url) {
  if (!url || slot < 0 || slot >= core.atelier.size * core.atelier.issues.length) return;
  const pic = new Image(), owner = G.save.album.at(-1)?.id;
  pic.src = url;
  try {
    await pic.decode();
    if (!G.save || !G.save.album.some(a => a.id === owner)) return;
    const c = Object.assign(document.createElement('canvas'), {width:270, height:360});
    c.getContext('2d').drawImage(pic,0,0,c.width,c.height);
    store.set(JOURNAL_KEY+slot,c.toDataURL('image/jpeg',.84));
  } catch { /* В журнале останется исходное фото альбома. */ }
}
async function fromAtelier(action) {
  if (action.fabric) {
    const order = core.atelier.commission(G.save, action.fabric);
    if (!order || G.save.draft) return desk();
    return playOrder(order);
  }
  const card = G.save.album.find(a => a.id === action.shoot);
  if (!card || !core.atelier.lanterns(G.save) || G.save.draft) return desk();
  // Отдельная фотосессия не повторяет сдачу платья и выдачу монет.
  const run = ++G.run, { ui } = ctx;
  G.quick = false;
  ui.screen(null); leaveStep(); ui.menu(null); ui.steps(null); ui.wishes(null);
  const order = {...card, id:card.order, scene:'garden', wishes:[]};
  setLanterns(true);
  try {
    await ui.curtain(async()=>{
      await ready('reveal',order);
      const h=await useHeroine(card.client);
      h.group.position.set(0,0,0);h.group.rotation.y=0;ctx.stage.root.visible=true;
      const dress=structuredClone(card.dress);
      await ctx.M.preload(wear(dress));await ctx.garment.prepare?.(dress,{state:'sewn'});
      ctx.garment.setDress(dress);ctx.garment.setState('sewn',{dur:0});ctx.garment.setCraft?.(dress.craft);
      await ctx.stage.setScene('garden',{dur:0});ctx.audio.music('garden');
    });
    if(run!==G.run)return;
    step=make('reveal');G.stepId='reveal';screenLog('reveal','lanterns');
    const result=await step.enter({dress:ctx.garment.dress,order,again:true,retake:true,tutorial:false});
    if (run!==G.run)return;
    if(result?.photo) {
      await archivePhoto(action.slot,result.photo);
      ctx.save=core.atelier.cover(G.save,Math.floor(action.slot/core.atelier.size),action.slot%core.atelier.size);
      shell.event('atelier_shoot',{tag:'garden'});
    }
    leaveStep();
  } finally {setLanterns(false);}
  if(run===G.run) {
    desk();
    ui.atelier.open(a=>fromAtelier(a).catch(lost),'album',action.slot);
  }
}

function readSave() {
  let raw = null; try { raw = JSON.parse(store.get(SAVE_KEY) || (window.name.startsWith(BAG) ? window.name.slice(BAG.length) : 'null')); } catch { /* битый сейв */ } return core.migrate(raw);
}
function persist() { if (G.save) store.set(SAVE_KEY, JSON.stringify(G.save)); }
/** Перед перезагрузкой: записать и прочитать обратно. Хранилище молчит (приватное окно, нет места) — прогресс едет в имени вкладки. */
function secure() { if (!G.save) return; saveDraft(); persist(); const text = JSON.stringify(G.save), ok = store.get(SAVE_KEY) === text; window.name = ok ? '' : BAG + text; log('event', 'secure', ok ? 'хранилище' : 'имя вкладки'); }
/** Черновик заказа — платье ровно таким, какое оно сейчас: перед уходом со страницы, сворачиванием и выходом на титул. */
function saveDraft() {
  if (!G.save?.draft || !G.stepId || !G.order || !ctx.garment) return;
  ctx.save = core.setDraft(G.save, G.order, STEPS.indexOf(G.stepId), structuredClone(ctx.garment.dress));
}
/** Снимок в альбом; WAS — «было» у переделки. Храним последние photoKeep платьев; нет места — уходит самое старое. */
const WAS = '.was';
function keepPhoto(id, url) {
  if (!url) return; if (id === G.save.album.at(-1)?.id) archivePhoto(core.count(G.save)-1,url); const keys = (G.save.album || []).slice(-MAIN.photoKeep).flatMap((a) => [PHOTO_KEY + a.id + WAS, PHOTO_KEY + a.id]), key = PHOTO_KEY + id;
  try { for (const k of Object.keys(localStorage)) if (k.startsWith(PHOTO_KEY) && !keys.includes(k)) localStorage.removeItem(k); } catch { /* нет хранилища */ }
  for (const old of ['', ...keys.filter((k) => k !== key && store.get(k))]) { if (old) store.del(old); if (store.set(key, url)) return; }
}

// ───────────────────────────── состояние ─────────────────────────────
const G = { save: null, slow: null, warp: 1, screen: 'boot', order: null, stepId: null, res: null, auto: hash.has('auto'), run: 0, ready: false, world: false, speed: 1, mute: false, late: null, wanted: null };   // ready — стол ловит палец, world — трёхмерный мир собран
const ctx = {
  stage: null, M: null, core, audio: null, haptic, ui: null, garment: null, heroine: null,
  get save() { return G.save; }, set save(v) { const was = G.save; G.save = v; persist(); bought(was, v); },   // шаг купил ткань — записал ctx.save, сейв на диске
  /** Вещь не по карману — за ролик, на это платье. true — открыта: лоток перерисовать и сразу надеть. */
  async rent(id) { G.wanted = id; if (!await shell.ads.watch(AD.loan)) return false; if (lend(id)) return true; shell.ads.owe(AD.loan); return false; },
  /** Что предложить за ролик в этом лотке: пусто, пока ролика нет. */
  loans(order, kind) { return core.loan && shell.ads.ready(AD.loan) ? core.loan(G.save, order, kind) : []; }, loanShown() { shell.ads.offered(AD.loan); },
  /** Замедление времени: k — скорость, dur — сколько секунд настоящего времени держать; возврат плавный. */
  slow(k, dur) { G.slow = { k, until: clock() + dur }; },
  /** Рука и камера стоят: можно готовить то, что понадобится потом. Игрок уже ждёт — готовим не спрашивая. */
  calm: () => !!G.waiting || !fingers.size && ctx.stage?.still !== false,
  /** Первый шаг готов. До этого рука на титуле молчит: пока героиня стоит, подготовка идёт в полную силу, а кружилась бы — рвала бы кадр. */
  primed: () => !!G.primed || !!G.world && clock() > MAIN.prime + (G.risen || 0),
  coach: null,                                        // рука, сумерки и слова уроков — coach.js; касания кадра слышит сама
  /** Уроки (FTUE.md): каждый — раз в жизни сейва. Боту и отладочным входам не показываем. */
  learn: { /** Подсказывать некому: играет бот или стенд. */ get off() { return !!(G.auto || G.mute); }, need: (id) => !G.auto && !G.mute && !!G.save && !(G.save.learned || []).includes(id), done(id) { if (!core.learn || !G.save || G.save.learned?.includes(id)) return; ctx.save = core.learn(G.save, id); log('event', 'learned', id); shell.lesson(id); } },
};
const steps = {}, heroines = new Map();
function lend(id) { G.wanted = null; const was = G.save, now = core.lend(was, id); if (now === was) return false; ctx.save = now; shell.event('loan', { tag: id }); return true; }   // false — уже некуда: заказ другой или прокат на сегодня вышел
/** Ролик подтвердился уже после закрытия — награда сейчас, где бы игрок ни был. false — выдать не к чему: тогда следующее нажатие там же обойдётся без ролика. */
shell.listen('reward', (id) => {
  if (id === AD.loan) { const x = G.wanted; if (!x || !G.save || !lend(x)) return false; step?.lent?.(x); return true; }
  if (id !== AD.double && id !== AD.fix) return false;
  if (G.late) { G.late(id === AD.double ? 'double' : 'fix'); return true; } if (id !== AD.double || !G.save) return false;
  const was = G.save.coins, next = core.double({ ...G.save, draft: null }); if (next.coins === was) return false; ctx.save = { ...next, draft: G.save.draft }; shell.coins.got('ad_double', G.save.coins - was, was); ctx.ui.coins(G.save.coins); return true;      // карточку уже закрыли — монеты всё равно его
});
let W = null;                                       // модули мира (world.js): их нет, пока на экране стол
/** Игрок уже ждёт: занавес опущен, а письма в руках нет, либо «За работу» нажата. Тогда мир собирается подряд, без оглядки на плавность стола. */
const eager = () => !!G.waiting || !!G.entering && ctx.ui.holding !== 'reading';
/** Уступить кадр между кусками сборки: письмо и рука на нём двигаются. */
const breath = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }), turn = () => (ctx.stage?.turn ? ctx.stage.turn() : breath());
/** Монеты ушли — покупка: в аналитику трата и вещь. */
function bought(was, now) { if (!was || !now || now.coins >= was.coins) return; const id = now.opened.find((x) => !was.opened.includes(x)); shell.coins.spent('shop', was.coins - now.coins, was.coins); if (id) shell.item(id, 0, 'soft'); }
let titleStep = null;
let step = null;                                    // шаг, который сейчас получает ввод и время
// ───────────────────────────── кадр ─────────────────────────────
// Когда рисовать, который час и какое качество держать — frame.js. Здесь только то, что в кадре происходит.
const meter = createMeter(), F = createFrame({
  logic, draw, meter, live: (t) => !!step && !ctx.ui.covered && t >= (G.quiet || 0) + (G.calm ? 0 : MAIN.patience) && (!!G.calm || !!G.stepId), heavy: () => ctx.stage.root.visible, free: () => (fingers.size ? false : ctx.stage.still === false ? 'hand' : true),
  onStop(why, first) { if (first) { drop(); step?.cancelTechnique?.(); saveDraft(); ctx.audio?.sleep?.(true); } log('event', 'pause', why); if (why === 'lost') rescue.lost(); },   // реклама и фон встают здесь же: одно место на всё
  onGo(why, run) { if (run) ctx.audio?.sleep?.(false); log('event', 'resume', why); G.quiet = clock() + MAIN.settle; if (why === 'lost') rescue.back(); },   // после возврата плавность меряем заново
}), clock = F.clock;                                 // часы игры стоят, пока вкладка спрятана или картинка потеряна; drive() двигает их сам
const workTimer = createWorkTimer(core.CFG.ads.intervalMinutes, clock);
shell.listen('adShown', workTimer.reset);
async function afterWork(next) {
  if (!shell.ads.timed || F.still || document.hidden || fingers.size || !workTimer.take(next)) return;
  // Черновик уже стоит на следующем шаге. Ввод закрыт и до первого pause от SDK.
  const inert = frame.inert;
  frame.inert = true;
  F.stop('interval');
  try { await shell.ads.afterWork(); }
  finally { F.go('interval'); frame.inert = inert; }
  await going(); // SDK мог ответить до resume или пока приложение свёрнуто.
}
const rescue = createRescue({ el: document.getElementById('lost'), secure, retry: () => ctx.stage?.revive?.() });
function due(t) { for (let i = waits.length; i--;) if (t >= waits[i].end) waits.splice(i, 1)[0].r(); }
function logic(raw, t) {
  if (G.slow && t > G.slow.until) G.slow = null; G.warp = damp(G.warp, G.slow ? G.slow.k : 1, 9, raw); const dt = raw * G.speed * G.warp;
  due(t); if (!G.world) return;
  const { stage, garment, heroine } = ctx; if (step) step.update(dt, t); const own = !!step?.scene; if (own !== G.own) ctx.ui.skip(G.own = own);      // сцена идёт сама — в углу ▸▸
  if (stage.root.visible && !ctx.ui.covered && G.screen !== 'technique') { heroine.update(dt, t); garment.step(dt, t); }   // под газетой и на столе её не видно — и считать нечего
  stage.update(dt, t);
}
function draw() { if (G.world && !ctx.ui.covered && G.screen !== 'technique') ctx.stage.render(); }                                     // стол с газетой закрывает весь кадр — рисовать под ним нечего

const wait = (s) => new Promise((r) => { const end = clock() + s; waits.push({ end, r }); });
const waits = [], idle = setInterval(() => { if (G.world) clearInterval(idle); else due(clock()); }, 60);   // пока мира нет, кадр никто не ведёт — сроки считаем сами
function screenLog(name, info = '') {
  workTimer.track(!!G.save?.draft && !!step && name !== 'reveal' && (name === G.stepId || name === 'technique'));
  if (G.quickButton) G.quickButton.hidden = !G.stepId || G.quick || name !== G.stepId || info === 'lanterns'; G.screen = name; G.quiet = clock() + MAIN.settle; meter.screen(name); log('screen', name, info); shell.screen(name); }

// ───────────────────────────── героини ─────────────────────────────
function fetchHeroine(id) {
  if (!heroines.has(id)) heroines.set(id, W.loadHeroine(id, { stage: ctx.stage }).catch((e) => { heroines.delete(id); throw e; }));
  return heroines.get(id);
}
/** Только файлы: разбирать модель посреди шага — рывок, это подождёт занавеса. */
function fetchFiles(id) { if (!heroines.has(id)) for (const f of ['fit.json', 'model.glb', 'portrait.webp']) later(() => file('heroines/' + id + '/' + f)); }
async function useHeroine(id) {
  const h = await fetchHeroine(id);
  if (ctx.heroine === h) return h;
  if (ctx.heroine) ctx.stage.root.remove(ctx.heroine.group);
  h.group.position.set(0, 0, 0); h.group.rotation.y = 0; ctx.stage.root.add(h.group); ctx.heroine = h;
  if (ctx.garment) ctx.garment.setHeroine(h);
  return h;
}

// ───────────────────────────── экраны ─────────────────────────────
/** Экран интерфейса; у бота — ответ по умолчанию через паузу. */
async function ask(name, props, botAnswer) {
  screenLog(name, props?.order?.id || '');
  const answer = ctx.ui.screen(name, props);
  if (!G.auto) return answer;
  const a = await Promise.race([answer, wait(MAIN.autoWait).then(() => botAnswer)]); ctx.ui.screen(null); return a;
}
const albumItems = () => (G.save.album || []).slice().reverse().map((a) => ({ ...a, photo: store.get(PHOTO_KEY + a.id), before: store.get(PHOTO_KEY + a.id + WAS), name: T(byId(CLIENTS, a.client)?.name) }));

async function settings(inOrder) {
  for (;;) {
    const a = await ask('settings', { save: G.save, inOrder, store: STORE }, 'back');
    if (a === 'unlock' || a === 'lock') { G.save.unlockAll = a === 'unlock'; persist(); log('event', 'unlockAll', G.save.unlockAll); continue; }
    if (a === 'reset') { restart(); return 'reset'; }
    persist(); prefs(); return a;
  }
}
/** Выключатели звука, музыки и вибрации знает и оболочка: её собственные звуки слушаются тех же. */
function prefs() { const s = G.save?.settings || {}; shell.prefs({ sound: s.sound !== false, music: s.music !== false, vibration: s.haptic !== false }); }
function wipe() { store.del(SAVE_KEY); store.del(OFFSET); try { for (const k of Object.keys(localStorage)) if (k.startsWith(PHOTO_KEY) || k.startsWith(JOURNAL_KEY)) localStorage.removeItem(k); } catch { /* нет хранилища */ } log('event', 'reset'); }
/** Стереть всё и начать заново. Сейв в памяти гасим до перезагрузки: уходящая страница иначе запишет его обратно. */
function restart() { wipe(); G.save = null; G.ready = false; location.reload(); }

function dressForTitle() {
  const last = (G.save.album || []).filter((a) => a.dress).at(-1);
  return last ? structuredClone(last.dress) : core.sampleDress(ORDERS[TITLE_ORDER], { showcase: true });
}
/** Чьё платье на титуле, та его и носит. */
const host = () => (G.save.album || []).at(-1)?.client || 'iris';
/** Файлы, из которых сделано платье: рисунки тканей, кружево, украшения. */
const wear = (d) => [...new Set([...Object.values(d.fabric || {}), ...(d.trims || []).map((x) => x.kind), ...(d.decor || []).map((x) => x.kind)])];
const artOf = (id) => { const f = byId(FABRICS, id), t = byId(TRIMS, id); return f ? !f.designer && f.map && 'fabrics/' + f.map + '.webp' : t ? t.art && 'trims/' + t.art + '.webp' : byId(DECOR, id) ? 'props/' + id + '.glb' : null; };
let worn = false;                                   // платье титула надела загрузка: второй раз ткань не кроим
async function wearTitle() { const d = dressForTitle(); await ctx.M.preload(wear(d)); await ctx.garment.prepare?.(d); ctx.garment.setDress(d); ctx.garment.setState('sewn', { dur: 0 }); }

/** Заставка с девушкой, которую можно кружить: альбом, мастерская, настройки. В сборке для бота её нет — вместо меню стол. */
async function title() {
  if (STORE) return desk(); saveDraft(); const run = ++G.run; leaveStep(); away('menu'); await raise(); if (run !== G.run) return;
  const { stage, audio, ui } = ctx, next = core.nextOrder(G.save), free = !next || G.save.unlockAll || G.save.album.length >= MAIN.freeAfter;
  ui.menu(null); ui.steps(null); ui.wishes(null);
  await useHeroine(host()); await stage.setScene('atelier', { dur: stage.sceneId === 'atelier' ? 0 : .8 }); stage.root.visible = true; if (!worn) await wearTitle(); worn = false; if (run !== G.run) return;
  ctx.heroine.play('idle'); ctx.heroine.face('smile', .4); stage.rig.shot('full', { dur: 0, y: free ? MAIN.titleLift : 0 }); audio.music('atelier');
  step = titleStep; // на титуле свайп уже кружит героиню: первое касание игры — её главное удовольствие
  while (run === G.run) {
    const a = await ask('title', { canContinue: !!G.save.draft, free, first: !G.save.album.length && !G.save.draft }, 'play');
    if (run !== G.run) return; meter.mark('play'); meter.done();
    if (a === 'album') { await ask('album', { items: albumItems() }, 'back'); continue; }
    if (a === 'settings') { if (await settings(false) === 'reset') return; continue; }
    if (a === 'free') return playOrder(core.freeOrder(G.save));
    const paused = core.draftOrder(G.save); if (paused) return playOrder(paused, G.save.draft);
    return G.save.album.length ? morning(() => run === G.run) : playOrder(next || core.freeOrder(G.save));   // самое первое платье — сразу, без почты
  }
}

// ───────────────────────────── стол ─────────────────────────────
/** С него начинается каждый запуск: первое письмо в жизни, недошитый заказ или свежая почта. Всё, что на нём, — DOM: мир в это время собирается под ним. */
async function desk() {
  saveDraft(); const run = ++G.run, alive = () => run === G.run; leaveStep(); ctx.ui.menu(null); ctx.ui.steps(null); ctx.ui.wishes(null); const paused = core.draftOrder(G.save);
  if (!paused) return morning(alive); const k = await ask('morning', { page: null, letters: [{ order: paused, draft: true, dress: G.save.draft.dress }], tools: tools() }, 0); if (!alive()) return;
  if (await aside(k)) return alive() ? desk() : undefined; return playOrder(paused, G.save.draft);
}
/** Самый первый запуск. Пока письмо не тронули, телефон не качает и не собирает ничего сверх стола: бот Proto-vibe считает и то, что началось сразу после ready() (до 3 МБ и 7 программ, qa/bot.js), а игроку ещё читать письмо — за ним мир и собирается. Вернувшемуся мир собирается сам: его программы уже в кэше, и ждать он не любит. */
const fresh = () => !G.save.album.length && !core.draftOrder(G.save);
/** Вещи на столе: альбом и настройки. Пока шить не научились, их нет. */
const tools = () => (G.save.album.length ? ['album', 'settings'] : []);
/** Игрок взял со стола не письмо. true — посмотрел и вернулся. */
async function aside(k) { if (k !== 'album' && k !== 'settings') return false; if (k === 'album') await ask('album', { items: albumItems() }, 'back'); else await settings(false); return true; }

// ───────────────────────────── утро ─────────────────────────────
/** Кто пишет сейчас. Первые утра — одно письмо: сперва научиться шить, потом выбирать. */
const mailOf = () => { const pair = core.letters(G.save); return core.tools?.(G.save).pick2 === false ? pair.slice(0, 1) : pair; };
/** Утро в ателье: газета о платье, которое только что сдали, и два письма. Кому шить первой, решает игрок. С титула — без газеты. */
async function morning(alive, props = { page: null }) {
  const letters = post(mailOf(), G.save.album || [], core.count(G.save), core.handsGrade); if (!fresh()) letters.forEach((l) => fetchFiles(l.order.client));
  if (!props.page) for (const l of letters) if (l.order.n === 2) l.clip = albumItems()[0]?.photo;      // с титула газеты нет — вырезка с первым платьем едет в самом письме
  if (!G.save.album.length) Object.assign(letters[0], { first: true, begin: () => raise().catch(lost) }); const k = await ask('morning', { ...props, letters, dream: core.dream?.(G.save) || null, coins: G.save.coins, tools: tools() }, 0); if (!alive()) return;
  if (k?.fabric || k?.shoot) return fromAtelier(k);
  if (await aside(k)) return alive() ? morning(alive) : undefined; if (letters[0].first) shell.lesson('open'); playOrder((letters[k] || letters[0]).order);
}

// ───────────────────────────── заказ ─────────────────────────────
function leaveStep() { if (!step) return; workTimer.track(false); const s = step; step = null; G.stepId = null; ctx.ui?.tag?.(null); ctx.coach?.stop?.(); try { s.leave(); } catch (e) { console.error(e); } pointer = null; }   // палец ещё на экране — его жест остался прошлому шагу
function stepDone(id, info = '') { log('event', 'step.done', id + info); meter.mark(id); meter.done(); if (!core.count(G.save) && TAUGHT[id]) shell.lesson(TAUGHT[id]); }

async function playOrder(order, draft) {
  G.quick = false;
  const run = ++G.run, alive = () => run === G.run; leaveStep();
  const { ui, audio } = ctx; let garment, stage; G.order = order;                      // платья и сцены ещё может не быть: письмо открывают раньше, чем собрался мир
  wait(6).then(() => core.letters({ ...G.save, done: [...(G.save.done || []), order.id] }).forEach((o) => fetchFiles(o.client)));   // кто напишет завтра — та уже в пути
  const tutorial = !core.count(G.save) && order.id === (core.nextOrder(G.save) || order).id, steps1 = route(order), seed = 1 + (order.n || 0) * 101 + G.save.album.length, first = () => (core.startDress ? core.startDress(order, seed) : core.newDress(seed)); let from = 0, dress = first(), before = null;
  if (draft && draft.dress) { from = clamp(draft.step | 0, 0, STEPS.length - 1); dress = structuredClone(draft.dress); }
  // Клиентка и платье меняются за занавесом: подмену на глазах игрок видеть не должен.
  const enter = async () => {
    await raise(); if (!alive()) return; ({ garment, stage } = ctx); if (from) await ready(STEPS[from], order); const h = await useHeroine(order.client); if (!alive()) return; h.group.rotation.y = 0; await stage.setScene('atelier', { dur: 0 }); stage.root.visible = true; stage.rig.shot('full', { dur: 0 });
    h.play(from ? 'idle' : 'rest', { fade: 0 }); h.face('smile', 0); if (order.turn === 'old') before = await snapBefore(first()); if (!alive()) return;
    await garment.prepare?.(dress); if (!alive()) return; garment.setDress(dress); garment.setState(from === 0 ? (dress.old ? 'sewn' : 'none') : from < 4 ? 'pinned' : 'sewn', { dur: 0 }); audio.music('atelier');
  };
  const hello = () => { const h = ctx.heroine; h.play('wave'); wait(MAIN.hello).then(() => { if (alive() && ctx.heroine === h && !G.stepId && h.stance === 'wave') h.play('rest'); }); };   // машет рукой: реверанс — для платья, без юбки он выглядит приседанием      // rest — ждёт вольно: руки где угодно. idle — стоит в своём характере, но рук перед платьем не держит
  G.entering = true; if (G.screen === 'boot') await enter(); else { ui.screen(null); await ui.curtain(enter); } G.entering = false; if (!alive()) return;
  if (!from && !tutorial) hello(); if (!from || ui.holding) { if (!tutorial || ui.holding) await ask('order', { order, draft: !!from }, 'start'); if (!alive()) return; }   // письмо в руках поверх занавеса — за ним и собирался мир
  if (tutorial && !from) { hello(); screenLog('meet', order.id); const said = ui.meet(order); await (G.auto ? Promise.race([said, wait(MAIN.autoWait)]) : said); if (!alive()) return; shell.lesson('wish'); }   // первая клиентка о пожелании говорит сама
  const lv = core.level?.(G.save, order) || { n: core.count(G.save) + 1, tag: order.id }; shell.level.start(lv.n, lv.tag);
  await ready('fabric', order); if (!alive()) return;   // нажал «Играть» раньше, чем доехал лоток: карточка заказа ещё на экране
  const told = from ? core.evaluate(garment.dress, order).wishes : []; ui.screen(null); ui.wishes(order, order.wishes.map((_, i) => told[i]?.got ?? 0), told.map((w) => w.at), undefined, order.turn === 'guess' ? core.hunch?.(garment.dress, order) : undefined);   // продолжили с черновика — и булавка характера стоит, где стояла
  ui.menu(async () => { const a = await settings(true); if (a === 'home') title(); else if (a !== 'reset' && G.stepId) screenLog(G.stepId); });
  let photo = null;
  for (let k = from; k < STEPS.length; k++) {
    const id = STEPS[k]; if (!steps1.includes(id)) continue; if (k > from) { await ready(id, order); if (!alive()) return; } ctx.save = core.setDraft(G.save, order, k, structuredClone(garment.dress));
    if (k > from && steps1.indexOf(id) > 0) {
      await afterWork(id);
      if (!alive()) return;
    }
    // Подготовка к конкретной операции. Черновик уже хранит эту операцию,
    // поэтому закрытие игры на столе повторит только незавершённый приём.
    if (core.techniqueInfo(order)?.before === id && !garment.dress.craft.technique) {
      step = W.createTechnique(ctx, order, clock, () => F.still);
      screenLog('technique', order.technique);
      shell.event('technique_start', { tag:order.technique, param1:order.n });
      if (G.quick || G.auto) step.auto();
      const mark = await step.result;
      if (!alive() || !mark) return;
      leaveStep();
      const made = core.techniqueDetails(order, garment.dress);
      for (const d of made.decor) garment.addDecor(d);
      for (const t of made.trims) garment.addTrim(t);
      garment.dress.craft.technique = mark;
      ctx.save = core.setDraft(G.save, order, k, garment.dress);
      shell.event('technique_done', { tag:order.technique, param1:order.n, param2:Number(mark === 'assisted') });
      await afterWork(id);
      if (!alive()) return;
    }
    ui.steps(steps1.indexOf(id), steps1.length, steps1); step = steps[id]; G.stepId = id; if (!k) ctx.heroine.play('idle');      // дальше с ней работают
    screenLog(id, order.id);
    const p = step.enter({ dress: garment.dress, order, tutorial, from: k > from ? steps1[steps1.indexOf(id) - 1] || null : null, dark: id === 'reveal' ? () => bring(order) : null }); if (G.auto || G.quick) wait(MAIN.autoWait).then(() => { if (alive() && G.stepId === id) steps[id].auto(); });
    if (steps1[steps1.indexOf(id) + 1] === 'cut') later(() => alive() && stage.prepare?.('table'));      // стол и его бумага ложатся на видеокарту, пока выбирают ткань и силуэт
    const r = (await p) || {}; if (!alive()) return;
    if (id === 'cut' || id === 'sew') { // точность и след руки уходят в платье: их читают оценка, карточка и сама ткань
      const key = id === 'cut' ? 'cut' : 'seam', craft = garment.dress.craft; craft[key] = clamp(r.acc ?? 0); if (r.line) craft[key + 'Line'] = Array.from(r.line); else delete craft[key + 'Line'];
      garment.setCraft?.(craft);
    }
    if (r.photo) photo = r.photo;
    stepDone(id, r.acc != null ? ' acc=' + r.acc.toFixed(2) : ''); leaveStep();
  }
  G.quick = false;
  await result(order, structuredClone(garment.dress), photo, alive, before);
}
/** Приданое: в первых заказах кружево и бант клиентка принесла с собой. Надеваем за занавесом перед выходом. */
async function bring(order) {
  const { garment, M } = ctx, d = core.dowry ? core.dowry(order, garment.dress) : garment.dress; if (d === garment.dress) return; const dress = structuredClone(d);
  await M.preload(wear(dress)); await garment.prepare?.(dress); garment.setDress(dress); garment.setState('sewn', { dur: 0 }); if (dress.craft) garment.setCraft?.(dress.craft);
}
/** Переделка: снимок «было». За занавесом и всегда заново — поэтому он есть и после перезагрузки посреди заказа. */
async function snapBefore(old) {
  const { garment, heroine, stage } = ctx; await ctx.M.preload(wear(old), { old: true }); await garment.prepare?.(old, { state: 'sewn' }); garment.setDress(old); garment.setState('sewn', { dur: 0 });
  for (let i = 0; i < 3; i++) { F.skip(1 / 60); heroine.update(1 / 60, clock()); garment.step(1 / 60, clock()); }   // уложил ткань prepare, здесь она только встаёт по нынешней позе
  return stage.photo(...MAIN.before, { shot: 'photo' }).catch(() => null);
}

async function result(order, dress, photo, alive, before = null) {
  const { ui } = ctx, had = core.unlocked({ ...G.save, loan: undefined }), past = (G.save.album || []).slice(), purse = G.save.coins; let res = core.evaluate(dress, order), doubled = false, mended = false;
  G.res = res; meter.mark('card'); ctx.save = { ...core.finish(G.save, order, dress, res), draft: null };
  shell.coins.got('order', G.save.coins - purse, purse); shell.level.complete(Math.round(res.hearts * 100)); for (const id of order.opens || []) if (!had.has(id)) shell.item(id, 0, 'free'); if (core.count(G.save) === 1) shell.lesson('card');
  const card = (G.save.album || []).at(-1); if (card && photo) { if (before) keepPhoto(card.id + WAS, before); keepPhoto(card.id, photo); } persist();
  let side = null;
  const opened = [...core.unlocked(G.save)].filter((id) => !had.has(id));
  log('event', 'order.done', order.id + ' hearts=' + res.hearts + ' coins=' + res.coins); ui.menu(null); ui.steps(null); ui.wishes(null);
  for (;;) {
    const o = core.offers?.(G.save, order, dress, res) || {}, double = !doubled && o.double > 1 && shell.ads.ready(AD.double) ? o.double : 0, offer = !mended && o.fix || null, fix = offer && shell.ads.ready(AD.fix) ? offer : null; if (double) shell.ads.offered(AD.double); if (fix) shell.ads.offered(AD.fix);
    let paid = false; const bell = new Promise((r) => { G.late = (x) => { paid = true; r(x); }; }), a = await Promise.race([ask('result', { order, res, dress, photo, before, coins: G.save.coins, opened, offers: { double, fix }, doubled, dream: core.dream?.(G.save) || null, next: mailOf().map((o) => o.client) }, 'next'), bell]); G.late = null; if (!alive()) return;      // bell — ролик подтвердился, когда карточка уже снова открыта
    if (a === 'double') {
      ui.hold?.(); const was = G.save.coins; if ((paid || await shell.ads.watch(AD.double)) && alive()) { ctx.save = core.double(G.save); doubled = true; shell.coins.got('ad_double', G.save.coins - was, was); } if (!alive()) return; continue;
    }
    if (a === 'fix') {
      ui.hold?.(); const way = fix || offer; if (!way || !paid && !(await shell.ads.watch(AD.fix))) { if (!alive()) return; continue; } if (!alive()) return;
      const r = await mend(order, dress, way, alive); if (!r) return; mended = true; dress = r.dress; res = core.evaluate(dress, order); const was = G.save.coins; ctx.save = core.amend(G.save, order, dress, res); const card1 = G.save.album.at(-1); G.res = res = { ...res, coins: Math.round(card1.coins / (card1.multiplier || 1)) }; shell.coins.got('ad_fix', G.save.coins - was, was);      // вышло хуже прежнего — плата остаётся прежней
      if (r.photo) { photo = r.photo; if (card) keepPhoto(card.id, photo); } continue;
    }
    if (a?.shoot || a?.fabric) side = a;
    if (a !== 'again') break;
    ui.screen(null); step = steps.reveal; G.stepId = 'reveal'; screenLog('reveal', 'again'); const r = await step.enter({ dress, order, tutorial: false, again: true, retake: true }); if (!alive()) return; leaveStep();
    if (r?.photo) { photo = r.photo; if (card) { keepPhoto(card.id, photo); persist(); } }   // поймал удачнее — в альбом, газету и на карточку уходит новый
  }
  // Наутро — газета и письма, а после них сразу платье: заставка между заказами только рвала ход. На главную ведут настройки.
  ui.hold?.(); await shell.level.next(); if (!alive()) return;      // реклама между заказами: показать ли её, решает оболочка
  if (side) return fromAtelier(side);
  return morning(alive, { order, page: { ...gazette(order, dress, res, past), no: core.count(G.save) }, photo, before, dress });
}

/** «Поправить»: то же платье, один шаг ради одного пожелания — и снова выход. → { dress, photo } | null, если ушли. */
async function mend(order, dress, { wish, step: id }, alive) {
  const { ui, garment, stage } = ctx; ui.screen(null);
  await ui.curtain(async () => {
    await ready(id, order); await stage.setScene('atelier', { dur: 0 }); stage.root.visible = true; stage.rig.shot('full', { dur: 0 }); ctx.heroine.group.rotation.y = 0; ctx.heroine.play('idle', { fade: 0 }); ctx.heroine.face('smile', 0);
    await garment.prepare?.(dress, { state: 'sewn' }); garment.setDress(dress); garment.setState('sewn', { dur: 0 }); if (dress.craft) garment.setCraft?.(dress.craft); ctx.audio.music('atelier');
  }); if (!alive()) return null;
  const told = core.evaluate(garment.dress, order).wishes, way = [id, 'reveal']; ui.wishes(order, order.wishes.map((_, i) => told[i]?.got ?? 0), told.map((w) => w.at)); let photo = null; shell.event('fix', { tag: wish });
  for (const [k, s] of way.entries()) {
    await ready(s, order); if (!alive()) return null; ui.steps(k, way.length, way); step = steps[s]; G.stepId = s; screenLog(s, 'fix ' + wish);
    const p = step.enter({ dress: garment.dress, order, tutorial: false, fix: k ? null : wish, from: k ? way[0] : null, dark: null }); if (G.auto || G.quick) wait(MAIN.autoWait).then(() => { if (alive() && G.stepId === s) steps[s].auto(); });
    const r = (await p) || {}; if (!alive()) return null; if (r.photo) photo = r.photo; stepDone(s, ' fix'); leaveStep();
  }
  ui.steps(null); ui.wishes(null); return { dress: structuredClone(garment.dress), photo };
}

// ───────────────────────────── ввод ─────────────────────────────
let pointer = null, spot = [0, 0];                  // шаг слышит один палец; spot — где он был в последний раз
const fingers = new Set();                          // все пальцы на экране, и на кнопках тоже: пока хоть один лежит, фоновая работа ждёт
const at = (e) => { const r = cv.getBoundingClientRect(); return (spot = [e.clientX - r.left, e.clientY - r.top]); };
frame.addEventListener('pointerdown', (e) => { fingers.add(e.pointerId); if (ctx.ui?.rush?.()) step?.hasten?.(); ctx.heroine?.hush?.(); ctx.audio?.unlock(); meter.touch(e.timeStamp, e.target === cv ? !!step && !F.still : !e.target.closest?.('.l-loading,.l-curtain,#lost')); }, { capture: true });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, (e) => { fingers.delete(e.pointerId); if (t === 'pointercancel') meter.cancel(); }, { capture: true });
addEventListener('pointermove', (e) => { if (!e.buttons && fingers.size) fingers.delete(e.pointerId); }, { capture: true, passive: true });   // мышь отпустили за окном
cv.addEventListener('pointerdown', (e) => {
  if (pointer != null || !step || F.still) return;
  pointer = e.pointerId; try { cv.setPointerCapture(e.pointerId); } catch { /* палец уже ушёл */ } step.pointer('down', ...at(e), clock());
});
cv.addEventListener('pointermove', (e) => { if (e.pointerId === pointer && step) ctx.heroine?.hush?.(), step.pointer('move', ...at(e), clock()); });
/** Последний довод step.pointer — lost: палец забрала система (звонок, жест «домой»), а не поднял игрок. Такой жест ничего не завершает. */
const release = (e) => { if (e.pointerId !== pointer) return; pointer = null; if (step) step.pointer('up', ...at(e), clock(), e.type !== 'pointerup'); };
cv.addEventListener('pointerup', release); cv.addEventListener('pointercancel', release); cv.addEventListener('lostpointercapture', release);
function drop() { fingers.clear(); if (pointer == null) return; pointer = null; if (step) step.pointer('up', ...spot, clock(), true); }
frame.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('pagehide', saveDraft);

let size = '';
function fit() {
  const w = frame.clientWidth, h = frame.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, MAIN.dprMax), key = w + 'x' + h + '@' + dpr;
  if (key === size || !w || !h) return; size = key; ctx.stage?.resize(w, h, dpr);
}
new ResizeObserver(fit).observe(frame); addEventListener('orientationchange', () => setTimeout(fit, 140)); setInterval(fit, MAIN.refit);

// ───────────────────────────── запуск ─────────────────────────────
/** Лоток первого шага: без этих тканей заказ не начать, остальное может доехать потом. */
const shelfOf = (order) => (order && core.shelf?.(G.save, order, 'fabric') || [...core.unlocked(G.save, order)].filter((id) => byId(FABRICS, id)));
/** Программы шагов. Титулу не нужны: собираются, пока на него смотрят, — в том порядке, в каком понадобятся. */
let proving = null;
function prove(order) {
  return proving ||= (async () => {
    const open = core.unlocked(G.save), all = [...FABRICS, ...TRIMS, ...DECOR].map((x) => x.id);
    await ctx.stage.warm('rest', { ids: [...new Set([...shelfOf(order), ...all.filter((id) => open.has(id)), ...all])], hurry: () => eager() || G.screen === 'title' && !G.primed && !fingers.size });   // на титуле первый шаг — подряд: он в это время стоит, рука на нём ждёт того же; под письмом — порциями, пока игрок не нажал «За работу»
  })();
}
/** Всё, чего нет на титуле, — пока игрок на него смотрит: сперва то, до чего он дойдёт первым. */
let stocking = null;
const POST = ['envelope', 'seal', 'seal_broken'].map((x) => 'ui/' + x + '.webp');
/** Можно ли входить в шаг. Игрок уже ждёт, поэтому нужное едет и собирается подряд, без оглядки на плавность. */
async function ready(id = 'fabric', order = G.order) {
  await raise(); if (G.stocked) return; const { stage, M } = ctx, alive = G.run; G.waiting = true; ctx.ui?.hold?.(); hurry(); stock();
  const goods = id === 'fabric' ? shelfOf(order) : id === 'reveal' ? [] : [...core.unlocked(G.save, order)].filter(artOf), T0 = performance.now();
  await Promise.race([Promise.all(goods.map((x) => M.preload([x]))), wait(MAIN.stockWait)]); await (stage.gate ? stage.gate(id, id === 'fabric' ? goods : undefined) : prove(order)); if (alive === G.run) G.waiting = false; const ms = Math.round(performance.now() - T0); if (ms > 60) log('event', 'waited', id + ' ' + ms + ' мс');
}
function stock() {
  return stocking ||= (async () => {
    const { M, stage } = ctx, T0 = performance.now(), order = core.draftOrder(G.save) || core.nextOrder(G.save), open = [...core.unlocked(G.save)].filter(artOf), need = shelfOf(order), since = () => Math.round(performance.now() - T0) + ' мс после титула';
    const who = CLIENTS.map((c) => c.id).sort((a, b) => (b === order?.client) - (a === order?.client)), page = (list) => list.map((f) => later(() => file(f))), goods = (list) => Promise.all(list.map((id) => later(() => M.preload([id]))));
    page(['ui/curtain.webp', 'heroines/' + who[0] + '/portrait.webp', ...(order ? [...order.wishes.map((id) => 'ui/wish_' + id + '.webp'), 'plates/' + order.scene + '.webp'] : []), ...(G.save.album.length ? POST : [])]);   // занавес, портрет, медали и марка письма, почта — первое, что откроет «Играть»
    const first = goods(need), gift = order?.start ? wear({ fabric: {}, ...order.start }).filter((id) => !need.includes(id)) : [], rest = goods([...new Set([...gift, ...open])].filter((id) => !need.includes(id)));   // лоток первого шага → приданое → остальное открытое
    const tail = [() => file('plates/table.webp'), ...[order?.scene, ...SCENES.map((x) => x.id)].filter((id, i, a) => id && a.indexOf(id) === i).map((id) => () => stage.fetch(id))].map(later);   // стол, место выхода, остальные места
    tail.push(...page([...who.slice(1).map((id) => 'heroines/' + id + '/portrait.webp'), 'ui/gazette.webp', ...POST]));
    const made = (async () => { for (const id of STEPS) { make(id); await turn(); } })(); await first; log('event', 'shelf', since()); await made; const proved = prove(order);      // шаги — до прогрева: свои образцы они отдают ему сами
    stage.gate?.('fabric', need).then(() => { G.primed = true; log('event', 'primed', since()); }); await Promise.all([rest, proved]); G.stocked = true; G.waiting = false;
    M.thumbsReady().then(() => { G.calm = true; G.quiet = clock() + MAIN.settle; }); log('event', 'stocked', since()); Promise.all(tail).then(() => log('event', 'all.loaded', since()));
  })();
}
/** Первый приём — стол: сейв, интерфейс, письмо. Three.js сюда не едет, поэтому палец работает раньше, чем телефон разберёт ателье. */
async function boot() {
  const T0 = performance.now(), jumpTo = jumpOrder(), three = !!jumpTo || hash.has('title');
  G.save = readSave(); window.name = ''; if (hash.has('reset')) { wipe(); G.save = core.newSave(); } if (hash.has('unlock')) G.save.unlockAll = true; G.mute = [...hash].some((x) => x.startsWith('step=')) && !hash.has('lessons');
  if (G.save.album.length) shell.taught(); shell.progress(.2);
  const audio = ctx.audio = createAudio(), ui = ctx.ui = createUI({ root: document.getElementById('ui'), audio, haptic, M: null, core, save: G.save });
  mountAtelier(ui);
  ui.onTag = (id, read) => { try { step?.wish?.(id, read); } catch (e) { console.error(e); } };   // открыт ярлык пожелания — шаг показывает, где оно исполняется
  ui.worn = () => ({ dress: !ctx.garment || ctx.garment.state === 'none' ? null : ctx.garment.dress, open: core.unlocked(G.save, G.order), fresh: core.previousGift(G.save), save: G.save });      // что на ней, что открыто и что подарили вчера — по этому ядро считает совет, а лоток ставит звёздочку
  ui.onPicture = (v) => F.mode(v); ui.onPrefs = prefs; prefs(); ctx.coach = ui.coach = createCoach({ root: frame, audio, haptic }); ui.learn = ctx.learn; if (hash.has('perf')) createStrip(frame, meter, () => 'картинка/ткань ' + F.label + ' · ' + size);
  const seat = () => { const s = shell.inset(); if (s) ui.inset?.(s); fit(); }; seat(); shell.listen('viewport', seat);
  shell.listen('pause', () => F.stop('ad')); shell.listen('resume', () => F.go('ad')); shell.listen('back', () => ui.atelier.back() || !!ui.back?.());
  document.addEventListener('visibilitychange', () => { if (!G.world) (document.hidden ? F.stop : F.go)('hidden'); });      // с миром это делает сам кадр
  if (three) { await raise(); open(); return jumpTo ? jump() : title(); }
  // Письмо, печать, стол и почерк — до первого кадра: собираться на глазах ему нечего.
  const mail = core.draftOrder(G.save) || core.nextOrder(G.save) || core.freeOrder(G.save), look = (f) => new Promise((r) => { const im = new Image(); im.onload = im.onerror = () => r(shell.progress(k += .7 / all.length)); im.src = new URL('../../../a/76346ee8/' + f, import.meta.url).href; }), all = [...TABLE, 'heroines/' + mail.client + '/portrait.webp', ...(mail.scene ? ['plates/' + mail.scene + '.webp'] : [])]; let k = .2;
  await Promise.race([Promise.all([...all.map(look), ...[...FONTS, '20px "Hand ' + mail.client[0].toUpperCase() + mail.client.slice(1) + '"'].map((f) => document.fonts?.load(f, 'Aa').catch(() => 0))]), new Promise((r) => setTimeout(r, MAIN.lay))]);
  desk(); await new Promise((r) => { let n = 0; const t = setTimeout(r, 300), go = () => (++n > 2 ? (clearTimeout(t), r()) : requestAnimationFrame(go)); go(); });    // конверт на экране
  open(); log('event', 'desk', Math.round(performance.now()) + ' мс от перехода, свои ' + Math.round(performance.now() - T0)); if (!fresh()) setTimeout(() => raise().catch(lost), MAIN.rise);
  /** Игра видна и слышит палец. */
  function open() { G.ready = true; G.readyAt = clock(); meter.mark('ready'); shell.ready(); window.__ready = true; letGo(); }
}
const lost = (e) => { console.error(e); window.__ready = true; rescue.fail(e); };
let raising = null;
/** Второй приём — мир: сцена, материалы, клиентка первого письма, платье, шаги. Зовут его все, кому он нужен, собирается он один раз. */
function raise() {
  return raising ||= (async () => {
    const T0 = performance.now(), marks = []; let prev = T0; const mark = (name) => { const n = performance.now(); marks.push(name + ' ' + Math.round(n - prev)); prev = n; }, jumpTo = jumpOrder(), who = jumpTo?.client || (core.draftOrder(G.save) || core.nextOrder(G.save))?.client || host();
    for (const u of window.TWIRL_WORLD || []) document.head.append(Object.assign(document.createElement('link'), { rel: 'modulepreload', href: u }));      // модули мира просим разом, а не по цепочке
    for (const f of ['ui/curtain.webp', 'plates/plates.json', 'plates/atelier.webp', ...['fit.json', 'model.glb'].map((x) => 'heroines/' + who + '/' + x)]) file(f);      // занавес — первым: он закроется раньше, чем приедет остальное
    W = await import('./world.js'); mark('код'); const w = frame.clientWidth, h = frame.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, MAIN.dprMax), { ui } = ctx;
    const plan = F.plan({ reset: hash.has('reset') }), stage = ctx.stage = await W.createStage({ canvas: cv, w, h, dpr, rung: plan.rung, safe: shell.safe, calm: ctx.calm, hurry: eager }); stage.calm = ctx.calm; stage.onScene(() => ctx.ui?.swept?.()); size = ''; fit(); mark('stage');
    const M = ctx.M = await W.createMaterials(stage); ui.M = M; mark('materials');
    await turn(); await useHeroine(who); await turn(); mark('heroine');
    const o = { stage, M, heroine: ctx.heroine }, garment = ctx.garment = W.growGarment ? await W.growGarment(o, turn) : W.createGarment(o); stage.root.add(garment.group); await turn(); if (garment.ready) await garment.ready; mark('garment');
    const twirl = W.createTwirl(ctx); titleStep = { pointer: twirl.pointer, update: twirl.update, auto() {}, leave() { twirl.stop?.(); } };
    if (jumpTo) { await M.preload([...core.unlocked(G.save)]); STEPS.forEach(make); proving = stocking = Promise.resolve(); G.stocked = G.calm = true; } mark('steps');
    await stage.setScene('atelier', { dur: 0 }); mark('scene'); await stage.warm(jumpTo ? undefined : 'title'); mark('warm');
    G.world = true; logic(0, clock()); draw(); mark('frame'); meter.mark('world'); F.start(stage, garment, G.save.settings?.picture); G.risen = clock(); log('event', 'world', size + ', ' + Math.round(performance.now() - T0) + ' мс: ' + marks.join(', ')); if (!jumpTo) stock();
  })();
}
const make = (id) => (steps[id] ||= W.MAKERS[id](ctx));
/** Заказ из отладочного хеша: #order=3 или #step=decor. */
function jumpOrder() { const val = (k) => [...hash].find((x) => x.startsWith(k + '='))?.slice(k.length + 1); return val('order') || val('step') ? ORDERS[clamp((+val('order') || 1) - 1, 0, ORDERS.length - 1)] : null; }
/** Хеши для отладки: #order=3, #step=decor, #auto, #unlock, #reset — вместе через запятую. */
function jump() {
  const order = jumpOrder(), s = [...hash].find((x) => x.startsWith('step='))?.slice(5);
  playOrder(order, s ? { step: Math.max(0, STEPS.indexOf(s)), dress: core.sampleDress(order) } : null);
}

window.__ready = false;
const unlockAll = (on = true) => { G.save.unlockAll = on; persist(); return on; };
/** Хук для стенда. Функцией, а не готовым объектом: в архиве для бота его никто не зовёт, и сборка выбрасывает его целиком. */
const hook = () => ({
  G, ctx, steps, raise,
  technique() { return G.screen === 'technique' && step?.guide ? { path:step.guide(), progress:step.progress() } : null; },
  state() { return { screen: G.screen, order: G.order?.id || null, step: G.stepId, dress: ctx.garment ? structuredClone(ctx.garment.dress) : null, res: G.res, coins: G.save?.coins, done: G.save?.count ?? 0, tier: ctx.stage?.q.tier, rung: F.rung, load: F.load, ms: +F.ms.toFixed(1), still: F.still, size, unlockAll: !!G.save?.unlockAll }; },
  play(n = 1) { return playOrder(ORDERS[clamp(n - 1, 0, ORDERS.length - 1)]); },
  async goto(name, n) {
    G.mute = !hash.has('lessons'); if (name === 'desk') return desk(); await raise();
    if (name === 'technique') {
      const o = ORDERS[n-1], stage = o && core.techniqueInfo(o)?.before;
      if (!stage) return false;
      const dress = core.sampleDress(o);
      // До первого входа в отделку на платье ещё нет украшений из образца.
      dress.decor = []; dress.trims = [];
      return playOrder(o, {step:STEPS.indexOf(stage),dress});
    }
    if (STEPS.includes(name)) { const o = ORDERS[clamp((n || G.order?.n || 1) - 1, 0, ORDERS.length - 1)]; return playOrder(o, { step: STEPS.indexOf(name), dress: name === STEPS[0] ? null : core.sampleDress(o) }); }
    if (name === 'title') return title(); if (name === 'settings') return settings(false); if (name === 'album') return ask('album', { items: albumItems() }, 'back');
    if (name === 'order') return playOrder(ORDERS[clamp((n || 1) - 1, 0, ORDERS.length - 1)]);
    if (name === 'morning') return morning(() => true);
    if (name === 'result') { const o = ORDERS[clamp((n || 1) - 1, 0, ORDERS.length - 1)], d = core.sampleDress(o); return ask('result', { order: o, res: core.evaluate(d, o), dress: d, photo: null, coins: G.save.coins, opened: o.opens, next: mailOf().map((q) => q.client) }, 'next'); }
    return 'экраны: desk title order result album settings morning ' + STEPS.join(' ');
  },
  drive(sec = 1) { F.drive(sec); return G.screen; },
  /** Цифры для чек-листа (PERF.md): путь до первого ответа, касания, паузы по экранам. perf('last') — прошлый сеанс. */
  perf(which) { return which === 'last' ? meter.last() : meter.report(); },
  /** Ступень картинки и ткани руками; pause('ad') · resume('ad') — реклама и всё, что накрывает игру. */
  rung(i, load) { F.set(i, load); return F.label; }, pause(why = 'ad') { F.stop(why); }, resume(why = 'ad') { F.go(why); }, frame: F, meter,
  auto(on = true) { G.auto = on; if (on && step) step.auto(); return G.auto; },
  /** Другая клиентка в сшитом платье — стендам поз и фигур. */
  async swap(client, dress) { const h = await useHeroine(client), d = structuredClone(dress), g = ctx.garment; await ctx.M.preload(wear(d)); await g.prepare?.(d, { state: 'sewn' }); g.setDress(d); g.setState('sewn', { dur: 0 }); return h; },
  /** Сколько процентов кадра занимает ткань: тот же кадр рисуем без юбки и без лифа и считаем, где стало иначе. Сетка бывает включена и при этом не рисуется — это видно только так. */
  drawn() {
    const c = Object.assign(document.createElement('canvas'), { width: 98, height: 212 }), g = c.getContext('2d', { willReadFrequently: true }), take = () => { ctx.stage.render(true); g.drawImage(cv, 0, 0, c.width, c.height); return g.getImageData(0, 0, c.width, c.height).data; }, full = take();
    const part = (re) => { const off = []; ctx.garment.group.traverse((o) => { if (o.visible && re.test(o.name)) off.push(o); }); off.forEach((o) => { o.visible = false; }); const a = take(); off.forEach((o) => { o.visible = true; }); let n = 0; for (let i = 0; i < a.length; i += 4) n += Math.abs(a[i] - full[i]) + Math.abs(a[i + 1] - full[i + 1]) + Math.abs(a[i + 2] - full[i + 2]) > 24; return +(400 * n / a.length).toFixed(1); };
    const r = { skirt: part(/:(skirt|tier|frill|over)/), bodice: part(/:bodice/) }; ctx.stage.render(true); return r;
  },
  scene(id) { return ctx.stage.setScene(id); }, scenes: SCENES.map((s) => s.id),
  speed(x) { G.speed = clamp(x, 0, 4); return G.speed; }, tier(t) { ctx.stage.setTier(t); return t; },
  unlockAll, reset() { restart(); },
});
if (DEV) window.TWIRL_ATELIER = hook();
/** Ушли с заказа не через его конец (чит, дев-меню): у начатого уровня всё равно ровно один исход. */
const away = (why) => shell.level.leave(why);
if (shell.cheats) import('./cheats.js').then(({ mountCheats }) => mountCheats({ // панель для сборки с читами: ходит обычными путями игры, поэтому аналитика и реклама — как у игрока
  order: (n) => { away('cheat'); return raise().then(() => playOrder(ORDERS[clamp(n - 1, 0, ORDERS.length - 1)])); }, finish: () => step?.auto(),
  coins(n) { const was = G.save.coins; ctx.save = { ...G.save, coins: Math.max(0, was + n) }; shell.coins.got('cheats', G.save.coins - was, was); ctx.ui.coins(G.save.coins); }, unlock: () => unlockAll(true), reset() { away('cheat'); restart(); }, max: ORDERS.length, inset: shell.inset,
  stats: () => { const r = meter.report().now; return r.fps + ' fps · ' + r.logic + ' + ' + r.draw + ' ms · ' + F.label; },
})).catch((e) => log('event', 'cheats', e?.message || e));
if (DEV) addEventListener('keydown', (e) => { if (ctx.ui?.atelier?.visible) { if (e.key === 'Escape') ctx.ui.atelier.back(); return; } const n = +e.key; if (n >= 1 && n <= 6) window.TWIRL_ATELIER.goto(STEPS[n - 1]); else if (e.key === 'm') title(); else if (e.key === 'a') window.TWIRL_ATELIER.auto(!G.auto); });
boot().catch(lost);
if (query.get('speed')) G.speed = clamp(+query.get('speed') || 1, 0, 4);
