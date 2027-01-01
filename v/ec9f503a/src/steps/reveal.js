// reveal.js — выход: занавес, из глубины по одной линии идёт героиня, встаёт перед камерой, кланяется, кружится под пальцем.
// Снимок ловит игрок: на пике твирла время почти встаёт, вокруг неё сходится рамка (snap.js) — тап, и уходит именно этот кадр. Затвор внизу между рамками — запасной путь.
// Время выхода — игровое (createTimers): постановка одинаково идёт и вживую, и в прогоне drive().
import * as THREE from 'three';
import { damp, log, smooth } from '../util.js';
import { TWIRL, createFlirt, createTwirl, createTimers, createSpeed, pxPerRad } from './twirl.js';
import { createSnap } from './snap.js';
import { NEXT_WAIT, bodySpot, createTalk, onBody, onSeal, spotOf } from './fabric.js';
import { createTutor, tipOn } from '../coach.js';

/** Числа постановки. Метры, секунды. */
const R = {
  from: 1.7,           // откуда выходит: от печати до взмаха — не дольше трёх секунд, поэтому близко
  walk: 1.4,          // м/с — шаг; клип ходьбы замедлен или ускорен под него
  stride: 1.16,        // м за полный цикл шага, если героиня не скажет своё (h.stride)
  soft: 0.5,           // последние метры — замедляется
  hurry: 1.5,          // палец лёг раньше времени — идёт живее; провели — ещё и закружится, едва дойдёт
  tap: .3, near: .55,  // с: палец лежал короче — это касание: она сразу перед камерой · м: торопили ещё за занавесом — выходит уже отсюда
  call: [.12, 2.2],    // дошла — и рука тут же зовёт закружить; поклон, если он есть, даём докончить, но не дольше второго
  again: 2.6,          // рад/с — не поймал: она докручивается, и на такой скорости рука зовёт закружить ещё
  photoAfter: 9, ripe: 1.6,   // кнопка камеры появляется и без твирла; кто снимать уже умеет — почти сразу
  catch: [.12, 1.8],   // пик: время почти стоит, она в рамке — [скорость, секунды]
  teach: [.03, 1.2],   // первый в жизни кадр: замирает лицом к нам
  freeze: [.015, 9],   // и стоит, пока игрок не снимет: скорость времени; дольше стольких секунд не ждём
  patient: [.02, 4.7], novice: 2, // второе в жизни платье (и вообще первые novice): рамка тоже не торопит — столько стоит время, с
  open: [.85, .45],    // рамка сходится, когда она повернулась к нам ближе, чем на столько рад, и рука открыла лицо; с — но ждёт не дольше
  late: 0.2,           // столько из них — уже без рамки: тап, опоздавший на миг, ловит тот же кадр
  slop: 12,            // px — палец ушёл дальше: это новый взмах, а не снимок
  press: 0.09,         // палец лежит столько — снимаем, не дожидаясь отрыва
  side: [.5, .8],      // рад — настолько вполоборота для кнопки камеры всё ещё «лицом»: стоит; кружится — тогда снимает сразу
  pose: 0.42,          // кнопка, она стоит: успевает встать в позу
  land: [.2, .5, 6],   // докрутилась — встаёт в позу: доля хода, с которой; за сколько; сколько держит, потом снова переминается
  turn: [.55, .3],     // кнопка, она отвернулась: успевает довернуться; время ещё не разогналось после рамки — подождём её, но не дольше
  cry: 0.8,            // оборотов — и у неё вырывается реплика
};
/** Пришли прямо из-под иглы: сперва она, вся, в готовом платье. Секунды: сколько длится; за сколько уходят булавки, а кант обегает края; подпрыгнула; улыбнулась; с какого мига тап торопит. dots — искр за круг; cam — кадр «в рост» без лотка: откуда и куда подаётся камера, за сколько. */
const SEWN = { sec: .62, fit: .66, hop: .2, joy: .26, deaf: .15, dots: 15, cam: [{ y: .09, zoom: 1.03 }, { y: .115, zoom: 1.13, dur: 1.7 }] };      // конец круга искр виден уже между сходящимися полами занавеса
/** Камера встречает низко, широким объективом: героиня вырастает с половины экрана; дошла — камера поднимается в кадр «reveal».
 *  Числа держат взгляд внутри нарисованного задника: выше или ниже он начинает повторяться зеркально. */
const LOW = { pos: [0, .50, 5.6], at: [0, .627, 0], fov: 27.4 }, MEET = { pos: [0, .57, 5.5], at: [0, .65, 0], fov: 28.4 };
/** Воздух места: что летает и какой ветер ловит юбка — [м/с по x, по z, порывы]. */
const PLACE = { garden: ['petals', .26, .09, .08], opera: ['gold', 0, 0, 0], ball: ['fireflies', .12, 0, .05], winter: ['snow', .30, .12, .11], atelier: ['dust', 0, 0, 0] };
/** Позы для кнопки камеры. */
const TEXT = { twirl: { ru: 'Закружи!', en: 'Twirl her!' }, again: { ru: 'Закружи ещё!', en: 'Twirl again!' }, snap: { ru: 'Щёлк!', en: 'Snap!' }, done: { ru: 'Готово', en: 'Done' } };
/** Взмах, который показывает рука: откуда и докуда, м от оси и от пола; юбка качнулась вслед — рад, с. */
const WAVE = { x: [-.44, .46], y: [.66, .74], sway: [.5, 1.3] };

/** Рука взмахивает по юбке, и юбка качается вслед. */
function onSkirt(ctx, twirl) {
  let swung = false; return {
    hand: 'swipe', light: () => [bodySpot(ctx, .02, 1.74, .4)], path: () => [0, 1].map((i) => onBody(ctx, WAVE.x[i], WAVE.y[i], .25)),
    live(k, phase) { if (phase === 'move' && !swung) { swung = true; twirl.sway(...WAVE.sway); } else if (phase === 'in' || phase === 'stop') swung = false; },
  };
}

export function createReveal(ctx) {
  const twirl = createTwirl(ctx, { base: 'reveal' }), snap = createSnap(ctx), timers = createTimers(), talk = createTalk(ctx), speed = createSpeed(), flirt = createFlirt(ctx), cp = new THREE.Vector3(), ca = new THREE.Vector3(), gaze = new THREE.Vector3(), wind = new THREE.Vector3(), rim = {};
  // off → sewn (со стола — к ней) → stage (занавес) → walk → play (поклон, твирл, на пике — рамка) → aim (кнопка камеры) → photo (вспышка, открытка)
  let shots = 0, stood = 0, tLand = 0, run = 0, phase = 'off', t0 = 0, done = null, again = false, order = null, tutorial = false, crowd = null, hum = 0, humTo = 0, shown = false, spun = false, greet = false, early = 0, urged = false, px = 100, clock = 0, due = 0, held = null, calm = -1, grace = -1, soon = null, posed = false, ready = false, slowed = false, url = null, missed = false, lapsed = false, seen = 0, frozen = 0, under = false, spoiled = false, hurry = null, hasty = false, press = null;      // missed — рамка ушла непойманной: рука позовёт закружить ещё; frozen — когда замер первый кадр; under — снято, а палец ещё лежит; spoiled — его отняла система: кадра не было
  const free = (c, dur) => ctx.stage.rig.free(cp.set(...c.pos), ca.set(...c.at), c.fov, dur), finish = (r) => { const f = done; done = null; f?.(r); };
  const need = (id) => !!ctx.learn?.need?.(id), novice = () => (ctx.save?.album?.length ?? R.novice) < R.novice;

  function enter(p) {
    const r = ++run, { stage, ui, audio, heroine: h, garment } = ctx, alive = () => r === run; order = p.order; again = !!p.again; tutorial = !!p.tutorial; stage.root.visible = true; stood = 0; h.figure?.((ctx.save?.album || []).filter((a) => a.client === h.id).length); shown = posed = ready = spun = under = spoiled = greet = urged = missed = lapsed = false; early = 0; hasty = false; press = null; tutor.begin(); url = held = soon = hurry = null; calm = grace = -1; phase = 'stage'; timers.clear(); twirl.reset(); talk.begin(order);
    const result = new Promise((res) => { done = res; }), [, wx, wz, gust] = PLACE[order.scene] || PLACE.atelier; stage.prepare?.(order.scene); twirl.onPeak = (k, sec) => { humTo = .55 + .4 * k; timers.after(1.4, () => { humTo = .3; }); if (sec && twirl.hunt) offer(sec); };
    twirl.hunt = again && !p.retake ? null : need('snap') ? R.teach : novice() ? R.patient : R.catch; snap.onAgain = retake; snap.onTake = take;
    if (again) { h.play('idle'); h.face('joy', .3); h.group.position.set(0, 0, 0); stage.rig.shot('reveal', { dur: .8 }); twirl.strew(order.scene); hear(.3); play(); return result; }
    ui.tray(null); ui.chips(null); ui.next(null);
    const go = () => ui.curtain(async () => {
      await p.dark?.(); if (!alive()) return; await stage.setScene(order.scene, { dur: 0 }); if (!alive()) return; twirl.strew(order.scene); ui.wishes(null); ui.steps(null); audio?.music(order.scene); stage.fx.ambient((PLACE[order.scene] || [])[0] || null); garment.wind?.(wind.set(wx, 0, wz), gust);
      const far = hasty ? R.near : R.from; h.group.position.set(0, 0, -far); h.group.rotation.set(0, 0, 0); h.look(null); h.play('walk', { fade: 0, speed: R.walk / (h.stride || R.stride) }); h.face('smile', 0); free(hasty ? MEET : LOW, 0); free(MEET, far / R.walk + .4); hear(.34); phase = 'walk';
    });
    if (p.from === 'sew') sewn(go); else go(); return result;
  }
  /** «Вот что я сшила»: стол исчез, перед нами она. Булавки уходят, платье садится по фигуре, искры бегут по краям вместе с кантом и смыкаются спереди. Тап торопит. */
  function sewn(go) {
    const { stage, garment: g, heroine: h, audio } = ctx, S = SEWN, at = (sec, f) => timers.after(sec, () => { if (phase === 'sewn') f(); }), end = () => { if (phase !== 'sewn') return; phase = 'stage'; hurry = null; go(); };
    phase = 'sewn'; stage.setScene('atelier', { dur: 0 }); stage.rig.shot('full', { ...S.cam[0], dur: 0 }); stage.rig.shot('full', S.cam[1]); h.play('idle', { fade: 0 }); h.look(null); h.face('wow', .1); g.setState('pinned', { dur: 0 }); g.setState('sewn', { dur: S.fit }); audio?.play('wake'); ctx.haptic?.('pop');
    const rims = g.paths().map((p) => p.id).filter((id) => /^(waist|hem|tier)/.test(id)), glint = (id, k, o) => { g.at(id, k % 1, rim); if (rim.normal.z > -.1) stage.fx.sparkle(rim.pos, o); };
    for (let i = 0; i < S.dots; i++) { const k = i / (S.dots - 1); at(k * S.fit, () => { for (const id of rims) glint(id, k, k < 1 ? { n: 3, size: 1.25, spread: .025, speed: .22, life: .8 } : { n: 7, size: 1.4, spread: .05 }); if (k === 1) { g.at('waist', 0, rim); stage.fx.ring(rim.pos, { r: .16 }); ctx.haptic?.('tick'); } }); }
    at(S.hop, () => h.play('happy', { fade: .25 })); at(S.joy, () => h.face('joy', .3)); at(S.deaf, () => { hurry = end; }); at(S.sec, end);
  }
  /** Шёпот зала: громче — когда она остановилась и на пике твирла. */
  function hear(k) { humTo = k; hum = 0; if (!crowd) crowd = ctx.audio?.loop('crowd') || null; }
  /** Коснулись — она уже перед камерой: зал ослепил вспышкой. */
  function leap() { const p = ctx.heroine.group.position; if (phase !== 'walk') return; if (p.z < -.3) { ctx.heroine.play('idle', { fade: .12 }); ctx.stage.fx.flashes?.(8); ctx.audio?.play('shutter', { gain: .5 }); } p.z = 0; }
  /** Поклон больше не ждут: она наша. */
  function settle() { if (!greet) return; greet = false; ctx.heroine.play('idle', { fade: .2 }); ctx.heroine.look(null); t0 = Math.min(t0, clock - R.call[0]); }
  /** Дошла: поклон или взгляд по сторонам, камера поднимается, управление уже у пальца. */
  function arrive() {
    const h = ctx.heroine; h.group.position.z = 0; flirt.stop(); play(); humTo = .85; timers.after(1.5, () => { humTo = .3; }); ctx.stage.rig.shot('reveal', { dur: 2.4 });
    if (early) { h.play('idle', { fade: .3 }); twirl.kick(early, clock); return; }
    if (need('twirl')) { h.play('idle', { fade: .3 }); h.face('joy', .3); return; }      // кружить ещё не умеет: не кланяемся, рука зовёт сразу
    greet = true; const r = run, over = () => { if (r !== run || !greet) return; greet = false; h.play('idle'); h.look(null); };
    if ((order.n || 0) % 2) h.play('curtsy', { fade: .3 }).then(over); else { h.play('idle', { fade: .35 }); timers.after(.25, () => { if (greet) h.look(gaze.set(-1.7, 1.5, 2)); }); timers.after(.95, () => { if (greet) gaze.set(1.7, 1.5, 2); }); timers.after(1.75, over); }
  }
  function play() {
    phase = 'play'; t0 = 0; if (again) ctx.ui.next({ text: TEXT.done, onTap: () => finish({}) });
  }
  const camera = () => { shown = true; ctx.ui.next(null); snap.offer(photo); };
  // ───────────── снимок ─────────────
  /** Пик: время почти встало. Взгляд не трогаем: на каждом обороте она сама держит зал. */
  function offer(sec) { if (phase !== 'play') return; soon = { till: clock + sec - R.late, by: clock + R.open[1], n: twirl.swipes }; held = null; talk.hush(); ctx.heroine.face('joy', sec + .6); }
  /** Рука открыла лицо — рамка сошлась. Тап — и кадр пойман. Самый первый в жизни ждёт: время замерло, затвор под рамкой живой. */
  function frame() { const { till } = soon; soon = null; if (!need('snap')) return snap.open(clock, till - clock); shown = true; frozen = clock; snap.offer(photo); snap.open(clock); }
  /** Не поймал или махнул ещё раз — ничего страшного: крутится дальше. */
  function miss(late = 0, gone = false) { snap.shut(); if (gone && !again && novice()) missed = lapsed = true; held = soon = null; calm = clock; grace = clock + late; if (!late) ctx.slow?.(1, 0); if (!again) camera(); }
  /** Вспышка: уходит ровно тот кадр, что в рамке. down — палец ещё на экране. */
  function shoot(down = false) {
    missed = lapsed = false; under = down; spoiled = false; const r = run, { ui, audio } = ctx; phase = 'photo'; held = soon = null; ready = false; slowed = true; ctx.slow?.(R.catch[0], .3); calm = clock; talk.hush(); ui.next(null); snap.offer(null); const job = snap.shoot(clock); audio?.play('camera'); audio?.play('applause', { gain: .7 }); ctx.haptic?.('pop'); humTo = .8;
    job.then((u) => { if (r !== run) return; if (!u || spoiled) { retake(); return; } url = u; snap.card(u); tutor.done('snap'); });
  }
  /** Поза для снимка — из её собственных, каждый раз следующая: ни два заказа подряд, ни пересъёмка не повторяют прежнюю. */
  const pose = () => { const l = ctx.heroine.snaps || ['pose1', 'pose2', 'pose3']; return l[((ctx.save?.album?.length || 0) + shots++) % l.length]; };
  /** Затвор без рамки: только что закрылась или она вполоборота — снимает сразу; стоит — встанет в позу; отвернулась — довернётся лицом. */
  function photo() {
    if (phase !== 'play') return; const h = ctx.heroine, still = Math.abs(twirl.omega) < 1, near = Math.abs(twirl.off) < R.side[still ? 0 : 1]; if (snap.on || clock < grace || near && !still) return shoot();
    phase = 'aim'; soon = null; talk.hush(); greet = false; h.look(near ? ctx.stage.camera.position : null); h.face('joy', 1.4); snap.open(clock); if (near && posed) due = Math.max(clock + .1, tLand + R.land[1]); else if (near) { posed = true; h.play(pose(), { fade: .34 }); due = clock + R.pose; } else { h.play('idle', { fade: .2 }); ctx.slow?.(1, 0); twirl.face(R.turn[0]); due = clock + R.turn[0]; }
  }
  function take() { if (!snap.landed || !url) return; snap.take(); finish({ photo: url }); }
  /** «Ещё раз»: открытка улетела, она снова под пальцем. */
  function retake() { const h = ctx.heroine; snap.toss(); url = null; ready = false; talk.hush(); h.look(null); if (posed) h.play('idle'); posed = false; phase = 'play'; humTo = .3; if (again) ctx.ui.next({ text: TEXT.done, onTap: () => finish({}) }); else camera(); }

  // ───────────── уроки ─────────────
  const swiping = () => ({ ...onSkirt(ctx, twirl), id: 'twirl', text: TEXT.twirl });
  /** Рука на затворе: рамка сошлась и ждёт — или просто кнопка камеры. */
  const catching = () => { const at = () => [ctx.stage.w / 2, snap.button()], on = snap.on; return { id: 'snap', key: on ? 'frame' : 'button', hand: 'tap', text: TEXT.snap, dim: on ? .4 : undefined, path: () => [tipOn(spotOf(ctx, '.l-snap .shut')) || at()], light: () => { const [x, y] = at(), q = snap.rect; return [{ x, y, r: 58 }, on ? { x: q.x, y: q.y, w: q.w, h: q.h, r: 16 } : bodySpot(ctx, .02, 1.74, .4)]; } }; };
  /** Что показать сейчас. undefined — она ещё кружится. */
  function pick(still) {
    if (phase === 'photo') { if (!snap.landed || need('next') && still < NEXT_WAIT) return null; const q = onSeal(ctx); return { ...q, light: () => [...q.light(), spotOf(ctx, '.l-snap .post', 4, 6)].filter((b) => b) }; } if (phase !== 'play' || !t0 || soon || held) return null; if (snap.on) return !snap.till ? catching() : lapsed ? { ...catching(), now: true } : null;      // раз уже упустил — в следующей рамке рука сразу на затворе
    if (!twirl.swipes) return clock - t0 < R.call[greet ? 1 : 0] ? null : swiping(); if (missed) return Math.abs(twirl.omega) > R.again ? undefined : { ...swiping(), id: 'again', text: TEXT.again };      // урока с таким именем в сейве нет: зовёт каждый раз, пока не закружат
    if (twirl.mode !== 'rest') return undefined; return again ? onSeal(ctx) : shown ? catching() : null;
  }
  const tutor = createTutor(ctx, pick, () => [phase, twirl.swipes, snap.on, shown].join());      // закружил, поймал кадр — дело идёт

  function pointer(type, x, y, now, lost) {
    if (phase === 'sewn') { if (type === 'down') hurry?.(); return; }
    if (phase === 'walk') {                            // не терпится — она прибавит шаг, а взмах запомним: закружится, едва дойдёт
      if (type === 'down') { speed.reset(); px = pxPerRad(ctx.stage); if (!urged) { urged = true; ctx.haptic?.('tick'); ctx.heroine.face('joy', .3); timers.after(.9, () => { if (phase === 'walk') ctx.heroine.face('smile', .5); }); } } speed.add(x, now);
      if (type === 'down') press = { x, y, t: now }; if (type === 'up' && !lost) { const v = speed.get(now, TWIRL.quick) / px, q = press; if (Math.abs(v) > TWIRL.flick) { early = v; flirt.go(Math.sign(v), now); } else if (q && now - q.t < R.tap && Math.hypot(x - q.x, y - q.y) < R.slop) leap(); } return;
    }
    if (phase === 'play' && greet && type === 'down') settle();
    if (type === 'up' && under) { under = false; if (lost && phase === 'photo') { if (url) retake(); else spoiled = true; } return; }      // палец ещё лежал на снимке, и его отняла система — кадра не было
    if (phase !== 'play') return;
    if (snap.on || held || now < grace) {              // рамка на экране: тап — снимок, взмах — крутим дальше
      if (type === 'down') { held = { x, y, t: now }; return; }
      if (held) { if (type === 'up') { if (lost) held = null; else shoot(); return; } if (Math.hypot(x - held.x, y - held.y) < R.slop) return; const q = held; miss(); twirl.pointer('down', q.x, q.y, q.t); }
    }
    twirl.pointer(type, x, y, now, lost);
  }
  function update(dt, now) {
    const h = ctx.heroine; if (!h || phase === 'off') return; clock = now; timers.update(now); tutor.update(now); talk.update(now); hum = damp(hum, humTo, humTo > hum ? 2.6 : 1.1, dt); crowd?.set({ gain: hum });
    if (phase === 'walk') { const p = h.group.position, left = -p.z, v = R.walk * (urged || bot ? R.hurry * (bot ? 1.5 : 1) : 1) * (.32 + .68 * smooth(0, R.soft, left)); p.z = Math.min(0, p.z + v * dt); if (left < .3 && left + v * dt >= .3) h.play('idle', { fade: .45 }); flirt.update(now); if (p.z >= -.004) arrive(); }
    if (phase === 'play') {
      if (!t0) t0 = now; if (greet && twirl.mode !== 'rest') { greet = false; h.look(null); h.play('idle', { fade: .2 }); } twirl.update(dt, now); if (twirl.swipes && !spun) { spun = true; tutor.done('twirl'); } if (missed && twirl.swipes !== seen) { missed = false; tutor.done('again'); } if (!missed) seen = twirl.swipes;
      if (posed && (twirl.swipes !== stood || now - tLand > R.land[2])) { posed = false; h.play('idle', { fade: .5 }); }
      if (twirl.swipes !== stood && twirl.mode !== 'push' && twirl.power < R.land[0] && !snap.on && !soon && !held) { stood = twirl.swipes; posed = true; tLand = now; h.play(pose(), { fade: R.land[1] }); }      // как в танце: последний оборот кончается позой
      if (soon) { if (twirl.swipes !== soon.n) miss(); else if (Math.abs(twirl.off) < R.open[0] && snap.seen() || now > soon.by) frame(); }
      if (snap.on && !snap.till) ctx.slow?.(R.freeze[0], .3); if (held) { if (now - held.t > R.press) shoot(true); } else if (snap.on && !snap.till) { if (now - frozen > R.freeze[1]) miss(0, true); } else if (snap.on && now > snap.till) miss(R.late, true);
      if (!again && !snap.on && !soon && twirl.swipes && (calm >= 0 && now - calm > .35 || twirl.turns > 2) && twirl.turns > R.cry) talk.say('twirl');
      if (!again && !shown && !snap.on && !soon && (twirl.turns >= .9 && twirl.swipes && twirl.mode === 'rest' || now - t0 > (need('snap') || novice() ? R.photoAfter : R.ripe))) camera();
    }
    if (phase === 'aim') { twirl.update(dt, now); if (now >= due && (posed || Math.abs(twirl.off) < R.side[0] || now >= due + R.turn[1])) shoot(); }
    if (phase === 'photo') { if (!snap.busy && slowed) { slowed = false; ctx.slow?.(1, 0); } if (ctx.stage.root.visible) twirl.update(dt, now);      // ушла в снимок — и ждёт там же: «ещё раз» продолжает с этого мига
      if (snap.landed && !ready) { ready = true; ctx.ui.next({ text: TEXT.done, onTap: take }); talk.say('photo'); } }
    snap.update(now);
  }
  let bot = false;
  /** Бот: дошла, взмах, на первом пике — снимок, открытка принята. */
  async function auto() {
    tutor.stop(true); const r = run, till = async (f, sec) => { for (let i = 0; i < sec * 20 && r === run && !f(); i++) await timers.wait(.05); return r === run; }; bot = true; if (!await till(() => { hurry?.(); return phase === 'play'; }, 8)) return;
    await timers.wait(.2); if (r !== run) return; twirl.auto(1); if (!twirl.hunt) { await timers.wait(1.9); if (r === run) finish({}); return; }
    if (!await till(() => snap.on, 3)) return; await timers.wait(tutorial ? .7 : .45); if (r !== run) return; photo(); if (!await till(() => snap.landed, 5)) return; await timers.wait(.5); if (r === run) take();
  }
  function leave() {
    run++; phase = 'off'; done = null; bot = false; greet = false; tutor.stop(); url = held = soon = hurry = null; timers.clear(); talk.hush(); snap.clear(); twirl.stop(); twirl.onPeak = twirl.hunt = null; ctx.slow?.(1, 0); crowd?.stop(); crowd = null; const { ui, heroine: h, garment } = ctx; ui.next(null); garment.wind?.(wind.set(0, 0, 0), 0);
    if (h) { h.look(null); h.group.position.set(0, 0, 0); h.group.rotation.set(0, 0, 0); }
  }
  return { enter, pointer, update, auto, leave, twirl, snap, photo, get phase() { return phase; }, /** Идёт само: в углу ▸▸. */ get scene() { return (phase === 'sewn' || phase === 'stage' || phase === 'walk') && !bot; }, /** Торопили, пока сцена ещё закрыта. */ hasten() { hasty = true; } };
}
