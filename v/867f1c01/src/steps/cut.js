// steps/cut.js — раскрой: палец ведёт ножницы по меловой линии, разрез раскрывается, обрезок закручивается и соскальзывает, деталь улетает в стопку.
// Правила (куда едут лезвия, точность) — craft.js. Здесь стол, ткань с настоящим краем, мел, ножницы и порядок событий.
// Куда вести, видно на столе: впереди лезвий вдоль мела лежит светлая дорожка шириной ровно в допуск (FEEL.grip.lane), по ней бегут стрелки, под пальцем — кружок. Палец на дорожке — край ровный; вышел — эта сторона дорожки и кружок краснеют. Где рука не нужна, касание ускоряет (hurried).
// Оценка видна по ходу: за ровным ходом мел становится золотом, где промахнулись — тут же краснеет, а край идёт зубцами и лохматится. Выкройки следующих деталей с первого кадра ждут на краю стола. Детали готовы — итог (ui.verdict), на столе худшая из них, кривые места подсвечены;
// просят переделать — смахиваем и кроим заново только её. Вышло хуже — новую смахиваем, прежняя возвращается на стол.
// Переделка: режем только то, что заменили, — одну деталь руками, её пару и остальные клинья монтажом; в стопке с самого начала лежит сложенное бабушкино платье. Ничего не заменили — подрезаем полотнище бабушкиной юбки.
// Лиф из ткани с рисунком: сперва бумага на отрезе (фаза 'lay') — палец ведёт её по рисунку, к мотиву она притягивается, в зеркальце видно клиентку; коснулся ножниц — режем. Руками тогда одна деталь.
// enter() → Promise<{ acc: 0..1, line: [32] }>. Координаты стола: x вправо, y вверх по экрану (мир: x, −z).
import * as THREE from 'three';
import { FEEL, contour, cutNew, cutStep, cutWorst, gripDown, gripMove, gripUp, handsBot, handTrace, segAt, stray, grip, TEMPO } from '../craft.js';
import { FAMILIES, FABRICS, byId } from '../data.js';
import { createOffcut, offcutSample, reach, border, bolt } from './offcut.js';
import { createTutor } from '../coach.js';
import { ClothMesh, region, inPoly, relief, makeScissors, SCISSORS, chalkMaterial, inkFor, haloFor, lum, ribbon, tex, spot, plate, tapeParts, roundRect, propsReady, makeChalk, makePincushion, makeSpool, makePattern, makePaper, makeMirror, bead, beadMaterial, beadTint, makeGlint, pinShaft, pinHead, laneMaterial, LANE_WIDE, hasten, verdict, kept, KEPT, TOUCH, rework, pieces, cloth, whole, ahead, gauge, rehearsal, glassSample } from './handkit.js';
import { clamp, lerp, smooth, damp, ease, log, mulberry32, TAU } from '../util.js';

/** Числа вида. Метры, секунды, радианы; px — экранные. */
const LOOK = {
  hand: 2, old: 3,         // деталей режем руками, остальные — монтаж; у переделки в стопке уже лежит бабушкино платье, во столько сложений
  lift: 56, reach: 44,     // px: у бумаги светлый круг — ниже лезвий, палец их не закрывает; ближе reach к ножницам или кружку — палец, что лежит с прошлой детали, взялся за новую
  lane: { far: .33, up: .0011, lead: 54, ring: 80, arrows: [.046, .040], red: 7, rush: 5 }, // дорожка: сколько её видно впереди и насколько она над тканью, м; кружок-приглашение — на столько px впереди лезвий, кружок под пальцем — такого размера, px; стрелки — от стольких м до лезвий, а если палец впереди, то от стольких за ним; на сколько px за край — и всё красное; касание ускоряет во столько раз
  view: { w: .60, h: 1.28, tilt: .16, fov: 30 }, // видимая ширина и высота стола, наклон камеры от отвеса
  lay: { w: .43, h: .60, max: 1.1, cy: .085 },   // куда ложится деталь: предел ширины и высоты, предел увеличения, центр
  sheet: { x: .277, top: .78, bottom: .175 },    // полотно: полуширина, верх, запас ниже детали
  gown: { waist: .044, side: .046, pow: .8, arc: .022 }, // переделка без замены: на столе бабушкина юбка — талия выше выкройки, запас по бокам, м; как расширяется к подолу; дуга подола, м
  cloth: { y: .0026, thick: .0016, wave: .0098, calm: .22 }, // высота над столом, толщина, волна, доля волны внутри детали
  band: [0, .0012, .0034, .0072, .0125, .0190, .0270, .0360], // ряды кромки детали внутрь от разреза
  ridge: { flat: .0070, soft: .0118, from: .017, h0: .0061, h1: .0026 }, // гребень ткани над нижним лезвием: плоская вершина, спад, высота у винта и у кончика
  tooth: { step: .0125, amp: .0042 },            // зубчики неровного реза: от вершины до впадины, размах
  chalk: { w: .0023, side: .0062 },              // полуширина черты и поле, где она может раздуться
  blade: { max: .52, min: .06, idle: .34, hop: .0125 }, // раствор ножниц, рад; hop — на раскрытии прыгают вперёд, на смыкании стоят, м
  pop: .058,               // м: готовая деталь приподнимается, обрезок уходит под ней
  intro: .55, slide: .70, fly: .56, gap: .20,    // край полотна, волна и его уход — EDGE в offcut.js
  nest: { max: 9, scale: .52, h: .90, cy: .10, step: .034, time: 1.5, in: .30, cut: [.24, .80], go: .84, fly: .32, off: .92 }, // монтаж: остальные детали одним листом
  fine: { grow: .030, drop: .010, chime: 5 },    // ровный край золотится: за сколько м ровного хода полностью и за сколько гаснет на кривом; нота и искра — на каждом пятом ровном щелчке
  fray: { max: 150, step: .0052, from: .30, len: [.0055, .0135], r: .050 }, // нитки на кривом крае: сколько, через сколько м, с какой кривизны, длина, толщина в долях длины
  stud: { r: .0088, out: .0088, size: [.045, .105], halo: [.020, .080], pop: .42, hop: .030, fly: .13 }, // крупная пайетка у линии (пайеточная ткань): радиус, насколько сбоку от линии, м; блик и ореол — размер от и до, м; прошли: за сколько улетает, с, насколько подпрыгнула, если мягко, и отскочила, если с ходу, м
  judge: .50, sweep: .40, fresh: .14, swap: .12, home: .44, // с: от последнего щелчка до итога; прежняя деталь съезжает; новый отрез — следом; худшая деталь поднимается из стопки навстречу последней; прежняя деталь возвращается
  hot: { show: 1.1, cut: -.95, part: .34, from: .16, wide: .012, tick: .0088 }, // кривые места, штрихи мелом: яркость на итоге и на новом отрезе; самая кривая доля контура; но не ровнее from; на сколько шире самого места, м; шаг штриха, м
  slip: { size: .205, fill: .84, x: -.098, low: .468, tilt: -.13, fly: .50, arc: .080, stay: .30, fade: .34 }, // выкройка следующей детали ждёт на краю стола: наибольший размер, доля свободного места под полотном, место, наклон; перелетает на новое полотно, лежит, пока её обводят, и тает: с, высота дуги, м
  auto: 5.0,                                     // с: бот укладывается в это время вместе с переходами
  work: { wait: 5, calm: 3 },                    // мс процессора на кадр: стол ждёт деталь; руки на столе нет. Палец режет — один кусочек за кадр
};
/** Рисунок под выкройкой. Сантиметры — по ткани, метры — по столу. */
const PRINT = {
  w: .38, cy: .018,                                // деталь мельче и ниже обычного: бумаге есть куда ехать, сверху лежит зеркальце
  edge: .020, up: .075, down: .045,                // бумага не ближе edge к краю полотна; ход вверх и вниз
  from: [[7, -5], [-7, -5], [7, 4], [-7, 4]],      // где сердечко вначале, см от мотива: мотив виден сквозь бумагу, до него одно движение; у частого рисунка — посередине между мотивами
  pull: 4.0, free: 5.2, part: .38,                 // магнит: откуда берёт и где отпускает, см; у частого рисунка — доля расстояния между мотивами
  same: { cotton_dots: 3, brocade_gold: 3 },       // одинаковых мотивов в ряду плитки (ряды вразбежку): любой из них главный
  snap: 26, home: 11, rub: .016,                   // 1/с: бумага доскакивает до мотива; едет обратно, если палец забрали; м: насколько поддаётся за пределом хода
  size: .088,                                      // окошко-сердечко
  glass: { h: .290, x: -.030, top: 52, gap: .012, px: 380, live: 1 / 12 }, // зеркальце: высота стекла, место, отступ сверху в px (под полоской шагов), до бумаги; точек по высоте; клиентка дышит раз в столько секунд
  ring: .9,                                        // кружок у ножниц: через сколько секунд покоя
  bot: [.40, .85],                                 // бот: повёл бумагу, взял ножницы
};
/** Уроки: рука ведёт по дорожке на долю line контура; застывшему — на долю more, от ножниц, а в самом первом заказе — уже через quick секунд; четверть линии — выучено; gain — каждые столько метров линии видно, что дело идёт. Радиус светлого, px на экране шириной 390. */
const LESSON = { line: .40, more: .62, learnt: .25, gain: .03, r: 42, heart: 50, time: { trace: 1.15, more: 1.2 }, say: { trace: { ru: 'Веди по дорожке', en: 'Follow the path' }, motif: { ru: 'Поймай цветок', en: 'Catch a bloom' } } };
const fabOf = (id) => byId(FABRICS, id) || FABRICS[0];
export function createCut(ctx) {
  const G = new THREE.Group(); G.name = 'cut'; const own = makeActors(ctx.M), inp = { down: false }, hit = new THREE.Vector3(), v = new THREE.Vector3(), scr = { x: 0, y: 0 };
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -LOOK.cloth.y), rnd = mulberry32(5), ringAt = { x: 0, y: 0 };
  let S = null;                                   // состояние одного захода: детали, фаза, время, счёт
  /** Образцы для прогрева, по одному на кадр: делают их те же сборщики, что и настоящие вещи. Второй раз нужны только ножницы и мелочь на столе — их модели могли подъехать позже. Самым первым делом эти ножницы и мелочь собирают: по куску за кадр. */
  const cutSamples = () => { const C = contour([[0, 0], [.08, 0], [.08, .08], [0, .08]], { step: .012 }); return [offcutSample, () => softFrame(0, 0, .1, .1), chalkSample, () => makeSlip({ pts: [[0, 0], [.08, 0], [.08, .08]] }, 0, .2, 32).group, () => whole(makePattern({ C, at: [.04, .04], size: .02, px: 64 })).group, glassSample]; }; cutSamples.once = true; cutSamples.step = 'cut';
  const tools = () => (own.build() ? own.sample() : [tools]); tools.step = 'cut'; ctx.stage?.warmers?.push(tools, cutSamples, rehearsal('cut', rehearse)); void propsReady(PROPS);
  /** Репетиция: полотно, деталь того платья, что на титуле, полсотни шагов реза и лист монтажа. */
  function* rehearse() {
    const { garment, M } = ctx, all = garment?.patterns?.() || [], p = all[1] || all[0]; if (!p) return; const id = garment.dress?.fabric?.skirt || FABRICS[0].id; yield; const B = sheetOf(p, id, 1); yield; (yield* plain(B, M)).dispose(); yield;
    const P = yield* layPanel(B, M, own.under); try { own.fold(B.k); yield; for (let i = 0; i < 48; i++) { cutStep(P.st, handsBot('good', P.st, 1 / 60), 1 / 60); P.update(1 / 60, P.st, i / 60, 1); P.sync(); yield; } } finally { P.dispose(); } yield; (yield* buildNest(all.slice(0, 2).map((q) => ({ p: q, id })), M, own)).dispose();
  }

  /** Точка экрана → стол. */
  const table = (x, y, out) => { const r = ctx.stage.ray(x, y).ray.intersectPlane(plane, hit); if (r) { out.x = hit.x; out.y = -hit.z; } return !!r; };
  const later = (t, fn) => S.queue.push({ t: S.t + t, fn });

  // ── работа впрок: всё, что ложится на стол, собирают по кускам, и кадр не ждёт никогда ──
  /** Заготовка: gen — сборщик, then(вещь) — готово; rank — чем меньше, тем раньше. */
  function ask(gen, then, rank = 5) { const j = { gen, then, rank }; let i = S.jobs.length; while (i && S.jobs[i - 1].rank > rank) i--; S.jobs.splice(i, 0, j); return j; }
  function turn(j) { const t = performance.now(), r = j.gen.next(), d = performance.now() - t; S.load += d; S.peak = Math.max(S.peak, d); if (!r.done) return; j.gen = null; const i = S.jobs.indexOf(j); if (i >= 0) S.jobs.splice(i, 1); j.then?.(r.value); }
  /** Понадобилось прямо сейчас — дособрать разом. */
  const rush = (j) => { while (j?.gen) turn(j); }, hurry = (j) => { const i = j ? S.jobs.indexOf(j) : -1; if (i < 0) return; S.jobs.splice(i, 1); j.rank = 0; S.jobs.unshift(j); }, quit = (j) => { if (!j?.gen) return; j.gen.return(); j.gen = null; const i = S.jobs.indexOf(j); if (i >= 0) S.jobs.splice(i, 1); };
  function work(ms) { const t = performance.now(); do { if (!S?.jobs.length) return; turn(S.jobs[0]); } while (performance.now() - t < ms); }
  /** Лист i-й ручной детали: у каждой попытки n свой. L — где на нём лежит бумага. */
  const sheet = (i, n = S.tries, L = S.lay) => { const h = S.hand[i]; return withLane(sheetOf(h.p, h.id, i + 1 + n * 10, L && { x: L.x, y: L.y, motif: L.motif, w: PRINT.w, cy: PRINT.cy }, h.old)); }, withLane = (B) => { B.lane = FEEL.grip.lane / S.px; return B; }; // дорожка — ровно в допуск, на любом экране
  function* bed(i, n, L, B) { if (!B) { B = sheet(i, n, L); yield; } own.fold(B.k); yield; const P = yield* layPanel(B, ctx.M, own.under); P.group.visible = false; return P; }
  /** Отрез для переделки: его раскладывают, пока читают итог. */
  function spare(w) { rush(S.brew); const P = S.spare || whole(bed(w)); S.spare = S.brew = null; return P; }
  function place(P, k) { ctx.ui?.part?.(S.turn, S.order.length); S.k = k; S.P = P; S.st = P.st; S.snips = S.run = S.rung = S.bump = 0; S.lit = null; S.sour = false; own.ringInk(P.ink); G.add(P.group); P.group.visible = true; }

  async function enter({ dress, order, tutorial } = {}) {
    const { stage, garment } = ctx; leave(true); const my = S = { t: 0, phase: 'load', setup: null, k: 0, P: null, old: null, st: null, nest: null, rest: null, queue: [], jobs: [], panels: [], bare: null, set: false, bot: false, warp: 1, fast: false, astray: false, tutorial: !!tutorial, tools: null, trail: null, resolve: null, snips: 0, rung: 0, idle: 0, finger: null, deaf: false, halt: false, pile: 0, heat: 0, load: 0, peak: 0, loop: null, hand: [], order: [], turn: 0, worst: 0, spare: null, brew: null, nestJob: null, past: null, swap: false, after: null, run: 0, tries: 0, skip: null, kept: null, tc: 0, silk: null, sl: { x: 0, y: 0, vx: 0, vy: 0 }, lay: null, slips: [], sour: false, dress: dress || garment.dress };
    tutor.begin(); inp.down = false; stage.root.visible = false; await Promise.all([stage.setScene('table', { dur: 0 }), propsReady(PROPS)]); if (S !== my) return { acc: 0 };
    stage.root.visible = false; frame(0); stage.scene.add(G); G.add(own.group); own.reset(); addEventListener('blur', lost); S.setup = layTable({ dress, order }); S.set = true; return new Promise((r) => { S.resolve = r; });
  }
  /** Накрываем стол: выкройки, лист, целое полотно — по части за кадр, это два-три кадра. Дальше полотно лежит, а деталь на нём раскладывают следующие кадры; остальное — пока режут. */
  function* layTable({ dress, order }) {
    const { stage, M, garment } = ctx; if (!own.build()) { let t = performance.now(); while (!own.build()) if (performance.now() - t > 3) { yield; t = performance.now(); } yield; } // вошли раньше репетиции: сперва ножницы и мелочь, миллисекунды по три за кадр
    const every = garment.patterns(), R = rework(dress || {}, order, every.some((p) => p.part === 'sleeve')), all = pieces(every, R), id = (p) => dress?.fabric?.[p.part] || dress?.fabric?.[{ front: 'bodice', back: 'bodice', sleeve: 'sleeve', over: 'over' }[p.id] || 'skirt'] || dress?.fabric?.skirt || 'satin_rose';
    // самый первый заказ: руками одно полотнище юбки — длинная спокойная линия; бумага с мотивом и зеркальце приходят позже (core.tools)
    S.tools = ctx.save && ctx.core?.tools?.(ctx.save, order) || { motif: !S.tutorial, spool: !S.tutorial }; S.lay = S.tools.motif ? plan(all[0], id(all[0])) : null; if (!S.lay && S.dress?.motif && (!R || R.part === 'bodice')) motif(null); const hand = S.tutorial ? [all.find((p) => p.part === 'skirt') || all[0]] : all.slice(0, S.lay || R ? 1 : LOOK.hand);
    S.rest = R?.hem ? [] : all.flatMap((p) => Array.from({ length: Math.max(0, (p.copies || 1) - (hand.includes(p) ? 1 : 0)) }, () => ({ p, id: id(p) }))); S.hand = hand.map((p) => ({ p, id: id(p), old: !!R?.hem && R.worn })); S.panels = hand.map(() => null); S.order = hand.map((_, i) => i); own.ringInk(inkFor(fabOf(S.hand[0].id)));
    yield; const B = sheet(0); yield; if (!S.lay) for (let i = 1; i < S.hand.length; i++) { const q = makeSlip(S.hand[i].p, i, -B.yb); S.slips.push(q); yield; stage.renderer?.initTexture?.(q.map); G.add(q.group); yield; } G.add((S.bare = yield* plain(B, M)).group); if (R) for (let i = 0; i < LOOK.old; i++) own.stack(R.rest, B.k, S.pile++, R.worn).u = 1;
    if (S.lay) { ask(paper(B), spread, 1); if (stage.mirror) ask(mirror(), hang, 2); add(S.lay.x, S.lay.y, S.lay.motif, B); } else S.hand.forEach((h, i) => { h.job = ask(bed(i, 0, null, i ? null : B), (P) => { S.panels[i] = P; if (!i) open(P); }, 3); });
    if (S.rest.length) S.nestJob = ask(buildNest(S.rest, M, own), (N) => { S.nest = N; }); if (ahead.sew) ask(ahead.sew({ dress: S.dress, order, tutorial: S.tutorial }), null, 9);
    ctx.audio?.play('whoosh', { gain: .5 }); S.loop = ctx.audio?.loop?.('scissors') || null; S.loop?.set?.({ gain: 0 }); if (S.lay || S.hand.some((h) => (TOUCH[fabOf(h.id).family] || TOUCH.cotton).cut.silk)) { S.silk = ctx.audio?.loop?.('rustle') || null; S.silk?.set?.({ gain: 0 }); }
  }
  /** Первая деталь разложена: на место целого полотна ложится то же самое, но с прорезью и линией. */
  function open(P) { place(P, 0); P.draw = 0; unroll(); S.phase = 'in'; S.t0 = S.t; }
  /** Целое полотно своё отлежало. */
  function unroll() { S.bare?.dispose(); S.bare = null; }
  /** Палец ушёл. gone — его забрала система, а не поднял игрок: рез замирает там, где стоит, бумага едет туда, откуда её взяли. */
  function drop(gone) { inp.down = false; if (!S) return; S.finger = null; S.stale = false; gripUp(S.st); if (gone && S.phase === 'cut') S.halt = true; if (S.lay?.held) gone ? putBack() : settle(); }
  /** Кадр над столом: одинаково крупно на любом экране. */
  function frame(dur) { const { stage } = ctx, V = LOOK.view, h = Math.max(V.h, V.w / (stage.w / stage.h)), d = h / 2 / Math.tan(V.fov * Math.PI / 360); S.px = stage.h / h; stage.rig.free(new THREE.Vector3(0, Math.cos(V.tilt) * d, Math.sin(V.tilt) * d), new THREE.Vector3(0, 0, 0), V.fov, dur); }

  /** Окно потеряло фокус: отпускания может и не быть. Дальше слушаем только новое касание. */
  function lost() { drop(true); if (S) S.deaf = true; }
  function pointer(type, x, y, now, gone) {
    if (!S || S.bot) return; if (type === 'up') { gone ? lost() : drop(); return; } if (type === 'down') { S.deaf = false; if (S.phase === 'in' || itself()) faster(); } else if (S.deaf) return; S.finger = S.finger || { x, y }; S.finger.x = x; S.finger.y = y;
    if (S.stale) { if (type !== 'down') { if (S.phase !== 'cut' || !byBlades(x, y)) return; type = 'down'; } S.stale = false; }      // палец лежит с прошлой детали: эту он не режет, пока его не поднимут — или пока сам не придёт к кружку
    // взяться можно где угодно: за ножницы, за кружок, за линию впереди — что имел в виду палец, решает gripMove
    const q = scr; if (S.phase === 'in' && type === 'down') start(); if (S.phase === 'lay') { if (S.lay.go || !table(x, y, q)) return; if (!S.lay.held) type = 'down'; /* палец лежал на экране ещё до бумаги — берём её по первому движению */ if (type !== 'down' || !atBlades(q.x, q.y)) { slide(type, q); return; } commit(); } if (S.phase !== 'cut' || !table(x, y, q)) return;
    const st = S.st; if (inp.down) { gripMove(st, q.x, q.y); return; } ctx.haptic?.('tick'); S.heat = 1; S.halt = false; gripDown(st, q.x, q.y, 1 / S.px); inp.down = true;
  }
  /** Палец у ножниц или у кружка на дорожке перед ними. */
  const byBlades = (x, y) => { const st = S.st, near = (a, b) => { ctx.stage.project(v.set(a, LOOK.cloth.y, -b), scr); return Math.hypot(x - scr.x, y - scr.y) < LOOK.reach; }; return near(st.x, st.y) || near(...ahead2(st)); };
  /** Точка дорожки перед лезвиями: сюда зовёт кружок. */
  const ahead2 = (st) => { const C = st.C, a = Math.min(C.L, st.a + LOOK.lane.lead / S.px), i = segAt(C, a), t = clamp((a - C.a[i]) / Math.max(1e-9, C.a[i + 1] - C.a[i])); return [lerp(C.x[i], C.x[i + 1], t), lerp(C.y[i], C.y[i + 1], t)]; };
  function start() { S.phase = 'cut'; S.P.draw = 1; S.idle = S.t; S.fast = false; }
  /** Стол занят сам: деталь летит, полотно меняется, идёт монтаж. Рука не нужна — касание ускоряет до места, где она снова нужна. */
  const itself = () => S.phase === 'out' || S.phase === 'swap' || S.phase === 'nest', faster = () => { S.fast = true; hasten(); };

  // ── рисунок под выкройкой: пока ножницы не тронули, бумага лифа лежит на отрезе ──
  /** Ткань лифа с рисунком → состояние бумаги; гладкая → null. x, y — где бумага (м стола от начала), tx, ty — где она встаёт на мотив; платье помнит прежнее место — начинаем с него. */
  function plan(p, id) {
    const fab = byId(FABRICS, id); if (p.part !== 'bodice' || !fab?.map) return null; const f = fit(p, PRINT.w, LOOK.lay.h), q = PRINT.same[fab.id] || 1, step = fab.tile / q, was = S.dress?.motif, L = { k: f.k, q, a: step * f.k, x: 0, y: 0, ex: 0, ey: 0, tx: 0, ty: 0, u: 0, v: 0, rx: Math.max(.02, LOOK.sheet.x - f.w * f.k / 2 - PRINT.edge), motif: [0, 0], caught: false, held: false, demo: null, gx: 0, gy: 0, wag: 0, px: 9, py: 9, beds: [], bed: null, paper: null, glass: null, took: null, home: false, go: false, shot: -9, idle: 0, look: null };
    const reach = (q > 1 ? step * .7071 : step) * 100 * PRINT.part; L.pull = Math.min(PRINT.pull, reach) * f.k / 100; L.free = L.pull * PRINT.free / PRINT.pull; const n = (fab.id.length + Math.round((S.dress?.seed || 0) + (S.dress?.shape?.len || 0) * 100)) % 4, half = Math.round(step * 50); let m = q > 1 ? [half * (n < 2 ? 1 - 2 * n : 0), half * (n < 2 ? 0 : 2 * n - 5)] : PRINT.from[n];
    if (was) { L.tx = -was[0] * f.k / 100; L.ty = was[1] * f.k / 100; near(L, 0, 0); if (inside(L, -L.u, -L.v)) m = was; } L.tx = -m[0] * f.k / 100; L.ty = m[1] * f.k / 100; near(L, 0, 0); L.motif = [Math.round(L.u / f.k * 100), Math.round(-L.v / f.k * 100)]; L.tx = -L.motif[0] * f.k / 100; L.ty = L.motif[1] * f.k / 100; L.caught = near(L, 0, 0) < 1e-6; return L;
  }
  /** Сдвиг бумаги от ближайшего мотива ложится в L.u, L.v (м стола); возвращает расстояние. */
  function near(L, x, y) { const a = L.a; let u = x - L.tx, v = y - L.ty; u -= Math.round(u / a) * a; v -= Math.round(v / a) * a; if (L.q > 1) { let p = x - L.tx - a / 2, q = y - L.ty - a / 2; p -= Math.round(p / a) * a; q -= Math.round(q / a) * a; if (p * p + q * q < u * u + v * v) { u = p; v = q; } } L.u = u; L.v = v; return Math.hypot(u, v); }
  const inside = (L, x, y) => Math.abs(x) < L.rx + .002 && y > -PRINT.down - .002 && y < PRINT.up + .002, soft = (v, a, b) => (v < a ? a - PRINT.rub * (1 - Math.exp((v - a) / PRINT.rub)) : v > b ? b + PRINT.rub * (1 - Math.exp((b - v) / PRINT.rub)) : v);
  /** Рисунок на платье — тот, что под бумагой: в данные идут целые сантиметры, в зеркальце — как есть, плавно. */
  function motif(m, live) {
    const { garment, stage, M } = ctx, d = S.dress; if (m && !(d.motif && d.motif[0] === m[0] && d.motif[1] === m[1])) { d.motif = [m[0], m[1]]; garment.setMotif?.(d.motif); } else if (!m) { delete d.motif; garment.setMotif?.(null); }
    if (live) { const b = S.lay.look ||= stage.root.getObjectByName('garment:bodice'); if (b?.material?.userData.u?.lay) M.lay?.(b.material, live); }
  }
  /** Бумажная выкройка по кускам: контур, сердечко, картинка. */
  function* paper(B) {
    const L = S.lay, p = S.hand[0].p, f0 = fit(p, PRINT.w, LOOK.lay.h), f = (a) => [(a[0] - f0.mx) * L.k, (a[1] - f0.my) * L.k + PRINT.cy], C = { ...B.C, x: B.C.x.map((x) => x - L.x), y: B.C.y.map((y) => y - L.y) }, at = f(p.mark || [0, 0]); L.sx = C.x[0]; L.sy = C.y[0]; L.shape = { x: C.x, y: C.y, n: C.n - 1 }; L.top = at[1]; for (let i = 0; i < C.n; i++) L.top = Math.max(L.top, C.y[i]);
    yield; L.paper = yield* makePattern({ C, at, marks: (p.marks || []).map((l) => l.map(f)), size: PRINT.size * L.k, send: (t) => ctx.stage.renderer?.initTexture?.(t) });
  }
  /** Зеркальце по кускам: оправа, потом клиентка — шевельнулась, платье за ней, отражение. */
  function* mirror() {
    const L = S.lay, Z = PRINT.glass, { stage } = ctx, h = stage.h / S.px / 2, hh = Math.min(Z.h, h - Z.top / S.px - L.top - Z.gap), g = L.glass = yield* makeMirror(ctx.M, stage.mirror({ w: Math.round(Z.px * .80), h: Z.px, camera: { pos: [0, 1.36, 2.95], at: [0, 1.315, 0], fov: 14.6 } }), hh); g.put(Z.x, .013, -(h - Z.top / S.px - hh / 2));
    yield; ctx.heroine?.update?.(1 / 60, S.now); yield; ctx.garment.step?.(1 / 120, S.now); yield; g.shot.draw(true); yield; yield* gauge(g.group);
  }
  function hang() { const L = S.lay; if (S.phase !== 'lay' || L.go || !L.glass) return; G.add(L.glass.group); L.glass.land(S.t); L.shot = S.now; L.due = false; }
  /** Бумага ложится на отрез, у нижнего угла — ножницы, следом въезжает зеркальце. На новом отрезе (переделка) бумага и зеркальце уже есть. */
  function spread() {
    const L = S.lay, P = S.P; S.phase = 'lay'; S.fast = false; S.t0 = L.idle = S.t; L.go = L.held = false; own.reset(); if (P) { P.draw = 0; P.group.visible = false; unroll(); G.add((S.bare = whole(plain(P.base, ctx.M))).group); L.beds = [{ x: L.x, y: L.y, P, job: null }]; } L.bed = L.beds[0]; if (!L.caught) { near(L, L.x, L.y); add(L.x - L.u, L.y - L.v, [0, 0]); }
    G.add(L.paper.group); L.paper.lit(L.caught); L.paper.land(S.t); hang(); L.px = 9; motif(L.motif, L.motif); ctx.audio?.play('fold', { gain: .8 }); if (S.finger && !S.stale) pointer('down', S.finger.x, S.finger.y);
  }
  /** Отрез с контуром в этом месте: готовый, в работе или новый. Держим не больше трёх. */
  function add(x, y, m, B) {
    const L = S.lay; let b = L.beds.find((o) => Math.hypot(o.x - x, o.y - y) < 1e-5); if (b) return b; const old = L.beds.length > 2 && L.beds.find((o) => o !== L.bed && o.P !== S.P); if (old) { L.beds.splice(L.beds.indexOf(old), 1); quit(old.job); old.P?.dispose(); }
    b = { x, y, P: null, job: null }; b.job = ask(bed(0, S.tries, { x, y, motif: m }, B), (P) => { b.P = P; b.job = null; }, 3); L.beds.push(b); return b;
  }
  /** Палец на ножницах, на кружке под ними или рядом. Внутри бумаги — только вплотную: там берут бумагу. */
  function atBlades(x, y) { const L = S.lay, dx = x - L.sx - L.bed.x, dy = y - L.sy - L.bed.y, d = Math.hypot(dx, dy - clamp(dy, -.150, .012)) * S.px; return d < (inPoly(L.shape, x - L.x, y - L.y) ? 14 : 46); }
  function slide(type, q) {
    const L = S.lay; if (type === 'down') { L.held = true; L.home = false; L.took = { x: L.x, y: L.y, caught: L.caught }; L.gx = q.x - L.x; L.gy = q.y - L.y; L.idle = S.t; ctx.haptic?.('tick'); ctx.audio?.play('fold', { gain: .5, rate: 1.1 }); return; }
    if (L.held) steer(q.x - L.gx, q.y - L.gy);
  }
  /** Бумага под пальцем — один к одному; у мотива прищёлкивает к середине и держит, пока не потянут дальше. */
  function steer(X, Y) {
    const L = S.lay, x0 = L.x + L.ex, y0 = L.y + L.ey, was = L.caught; X = soft(X, -L.rx, L.rx); Y = soft(Y, -PRINT.down, PRINT.up); const d = near(L, X, Y), on = d < (was ? L.free : L.pull) && inside(L, X - L.u, Y - L.v); if (on) { X -= L.u; Y -= L.v; } const hop = on && was && Math.hypot(X - L.x, Y - L.y) > 1e-4; L.wag = Math.min(1, L.wag + Math.hypot(X - L.x, Y - L.y) * 9); L.x = X; L.y = Y; L.caught = on;
    if (on !== was || hop) { L.ex = x0 - X; L.ey = y0 - Y; L.paper.lit(on); if (on) click(); else { ctx.haptic?.('tick'); ctx.audio?.play('tap', { gain: .6, rate: .9 }); ctx.heroine?.face?.('smile', .3); } }
  }
  /** Поймал мотив. */
  function click() { if (!S.bot) tutor.done('motif'); const L = S.lay, [x, y] = L.paper.at; ctx.haptic?.('pop'); ctx.audio?.play('pop', { gain: .9, rate: 1.25 }); ctx.audio?.play('perfect', { n: 2, gain: .55 }); if (!S.bot) ctx.stage.fx?.sparkle?.(v.set(x + L.x, LOOK.cloth.y + .012, -(y + L.y)), { n: 14, color: '#ffc85a', size: .8, spread: .046, speed: .30, life: .7 }); ctx.heroine?.face?.('joy', .2); log('event', 'cut.motif', S.hand[0].id); }
  /** Отпустили: бумага ложится по целым сантиметрам рисунка — ровно так же он ляжет на платье. Ножницы перебегают к новому углу. */
  function settle() {
    const L = S.lay, x0 = L.x + L.ex, y0 = L.y + L.ey, K = L.k / 100; L.held = false; L.idle = S.t; L.x = clamp(L.x, -L.rx, L.rx); L.y = clamp(L.y, -PRINT.down, PRINT.up); near(L, L.x, L.y); const m = L.caught ? [0, 0] : [Math.round(L.u / K), Math.round(-L.v / K)]; L.x += m[0] * K - L.u; L.y += -m[1] * K - L.v; L.ex = x0 - L.x; L.ey = y0 - L.y; L.motif = m; L.bed = add(L.x, L.y, m); hurry(L.bed.job);
  }
  /** Палец забрали: бумага едет туда, откуда её взяли. Отрез под ней и ножницы с места не сходили. */
  function putBack() { const L = S.lay, { x, y, caught } = L.took; L.ex += L.x - x; L.ey += L.y - y; L.x = x; L.y = y; L.held = false; L.home = true; L.idle = S.t; if (L.caught !== caught) L.paper.lit(L.caught = caught); ctx.audio?.play('fold', { gain: .35, rate: .95 }); }
  /** Коснулись ножниц: бумага и зеркальце уходят, под бумагой — меловой контур на том же месте. Деталь ещё раскладывают — уйдут, как только она готова. */
  function commit() {
    const L = S.lay; if (L.held) settle(); if (!L.bed.P) { L.go = true; hurry(L.bed.job); return; } L.go = false; const P = L.bed.P; if (P !== S.P) { S.P?.group.removeFromParent(); place(P, 0); S.panels[0] = P; if (S.past) P.remind(S.past); } P.group.visible = true; unroll(); near(L, L.x, L.y); motif(L.motif, L.motif); L.paper.leave(S.t); L.glass?.leave(S.t); ctx.audio?.play('fold', { gain: .7, rate: 1.2 }); ctx.audio?.play('whoosh', { gain: .45, rate: 1.2 }); if (!S.bot) tutor.done('motif'); ctx.heroine?.face?.('smile', .3); start(); if (S.finger) pointer('down', S.finger.x, S.finger.y);
    const rest = L.beds.filter((b) => b.P !== P); L.beds = []; for (const b of rest) quit(b.job); later(.6, () => { for (const b of rest) b.P?.dispose(); });
  }
  /** Кадр бумаги: ход, прищёлкивание, сердцебиение (ближе к мотиву — чаще), зеркальце, рука-подсказка, бот. */
  function print(h) {
    const L = S.lay, P = L.paper; if (!P || S.phase === 'load') return; const t = S.t - S.t0; let lay = S.phase === 'lay'; if (lay && L.go) { if (L.bed.P) commit(); lay = S.phase === 'lay'; }
    if (lay && S.bot && !L.go) { const [a, b] = PRINT.bot; if (!L.caught) { near(L, L.x, L.y); const u = ease.inOut3(clamp((t - a * .3) / (a * 1.2))); if (!L.from) L.from = [L.x, L.y, L.x - L.u, L.y - L.v]; steer(lerp(L.from[0], L.from[2], u), lerp(L.from[1], L.from[3], u)); } if (t > b) { settle(); commit(); lay = false; } }
    const j = Math.exp(-(L.home ? PRINT.home : PRINT.snap) * h); L.ex *= j; L.ey *= j; if (Math.abs(L.ex) + Math.abs(L.ey) < 2e-5) L.ex = L.ey = 0; L.wag = damp(L.wag, 0, 7, h); if (L.wag < .004) L.wag = 0;
    const calm = S.t - L.idle, D = L.demo, x = L.x + L.ex + (D ? D.x : 0), y = L.y + L.ey + (D ? D.y : 0), d = near(L, D ? x : L.x, D ? y : L.y), go = Math.abs(x - L.px) + Math.abs(y - L.py) > 1e-6 || L.wag > 0; if (lay && go) { L.px = x; L.py = y; const H0 = S.bare.h0; P.place(x, y, (X, Y) => LOOK.cloth.y + H0(X, Y), L.held || D ? .0006 : 0, .0022 * L.wag, S.t); near(L, x, y); motif(D ? L.motif : [Math.round(L.u / L.k * 100), Math.round(-L.v / L.k * 100)], [L.u / L.k * 100, -L.v / L.k * 100]); } // показ руки виден в зеркальце, но в платье не записывается
    const near1 = L.caught ? 1 : clamp(1 - d / (.09 * L.k)), T = lerp(1.35, .62, near1), q = (S.t % T) / T, beat = L.caught ? .35 * Math.exp(-(((q - .1) / .07) ** 2)) : lerp(.55, 1, near1) * (Math.exp(-(((q - .10) / .055) ** 2)) + .6 * Math.exp(-(((q - .30) / .065) ** 2))); P.update(h, S.t, lay ? beat : 0);
    L.glass?.update(S.t); if (!lay) return;
    S.silk?.set?.({ gain: L.held ? .55 * clamp(L.wag * 1.3) : 0, rate: 1.35 }); const e = clamp(t / .60), X = L.sx + L.bed.x, Y = L.sy + L.bed.y; own.lie(X, Y, h, S.t, e); if (table(...at(X, Y, LOOK.lift), ringAt)) own.ring(ringAt.x, ringAt.y, S.t, L.held || L.go || S.bot || own.busy || ctx.coach?.on ? 0 : smooth(PRINT.ring, PRINT.ring + .4, calm));
  }
  /** Клиентка в зеркальце дышит и улыбается. Пока на экране стол, фигуру и платье никто не двигает — шагаем их сами, в такт картинке; юбки в стекле не видно, ей хватает короткого шага. */
  function alive(L, now) { if (!L.glass?.group.visible) return false; if (L.due) { L.due = false; L.glass.shot.draw(true); return true; } if (now - L.shot < PRINT.glass.live && now >= L.shot) return false; const d = clamp(now - L.shot, 1 / 60, .1), { heroine, garment } = ctx; L.shot = now; if (!ctx.stage.root.visible) { heroine?.update?.(d, now); if (!(L.held && (L.odd = !L.odd))) garment.step?.(1 / 120, now); } L.due = true; return true; } /* true — кадр занят; фигура — в одном кадре, отражение — в следующем, под пальцем платье шагает через раз: рука не чувствует толчка */
  /** Точка стола → экран, на dy px ниже. */
  const at = (x, y, dy) => { ctx.stage.project(v.set(x, LOOK.cloth.y, -y), scr); return [scr.x, scr.y + dy]; };

  function update(dt, now = 0) {
    if (!S?.set) return; const t0 = performance.now(); S.now = now; if (S.setup) { if (S.setup.next().done) S.setup = null; const d = performance.now() - t0; S.load += d; S.peak = Math.max(S.peak, d); return; } if (S.bot && !S.paced) pace(); let left = Math.min(dt, .05) * S.warp * (S.fast ? LOOK.lane.rush : 1); while (left > 1e-5 && S) { const h = Math.min(left, 1 / 40); left -= h; tick(h); }
    if (!S) return; if (!(S.lay && alive(S.lay, now)) && S.jobs.length) work(S.phase === 'load' || S.lay?.go ? LOOK.work.wait : (ctx.calm ? ctx.calm() : !S.finger) && !S.bot ? LOOK.work.calm : 0); if (!S) return; tutor.update(now); S.P?.sync(); S.old?.sync(); api.perf = { рез: +(performance.now() - t0).toFixed(2), сборка: +S.load.toFixed(0), кусок: +S.peak.toFixed(1) };
  }
  function tick(h) {
    S.t += h; for (let i = 0; i < S.queue.length; i++) if (S.t >= S.queue[i].t) { const q = S.queue.splice(i--, 1)[0]; q.fn(); if (!S) return; }
    const { bot } = S; let { P, st } = S, heat = 0;
    if (S.phase === 'in') { const e = clamp((S.t - S.t0) / LOOK.intro); P.draw = Math.max(P.draw, smooth(.1, 1, e)); own.arrive(st, e); if (e >= 1 || bot) { start(); if (S.finger && !S.stale) pointer('down', S.finger.x, S.finger.y); } }
    if (S.lay) { print(h); if (!S) return; ({ P, st } = S); }
    if (S.phase === 'cut') {
      const a0 = st.a; if (S.halt && !bot) st.v = 0; else cutStep(st, bot ? handsBot('good', st, h) : inp.down ? st.hand : inp, h); heat = S.heat = damp(S.heat, st.v > .01 ? 1 : 0, 9, h); if (st.a > a0) S.idle = S.t; if (!bot && a0 <= st.L * LESSON.learnt && st.a > st.L * LESSON.learnt) tutor.done('trace');
      if (st.snips > S.snips) { S.snips = st.snips; snip(st, st.bump !== S.bump); } const q = st.studs[st.stud]; if (q?.lit && S.lit !== q) { S.lit = q; if (!bot) ctx.haptic?.('tick'); ctx.audio?.play('pin', { gain: .85, rate: 1.65 }); } if (st.bump !== S.bump) { S.bump = st.bump; if (st.bump) struck(st); } own.follow(st, h, S.t, inp.down || bot || st.v > .02);
    } else if (S.phase !== 'in' && S.phase !== 'lay') own.away(h);
    glide(P, st, h);
    P?.update(h, st, S.t, heat); S.old?.update(h, S.old.st, S.t, 0); for (const q of S.slips) q.step(S.t); if (S.phase === 'nest') S.nest.update(S.t - S.tn, h, nestOn); own.step(h, S.t); if (!S) return;
    if (S.phase === 'cut' || S.phase === 'in') finger(h); else { P?.path(h, S.t, 0); if (S.phase !== 'lay') own.ring(0, 0, 0, 0); } const live = S.phase === 'cut', q = st ? st.v / FEEL.cut.vmax : 0, tc = P?.touch; S.loop?.set?.({ gain: live ? .5 * heat * (clamp(q * 1.6) + .8 * st.go) * (st.F.bite ? .5 + 1.1 * grip(st.ph) : 1) * tc.gain : 0, rate: (.85 + .4 * q) * (live ? tc.rate : 1) }); // на прямой — длинный звук скользящих лезвий
    if (S.phase !== 'lay') S.silk?.set?.({ gain: live && tc.silk ? tc.silk * clamp(q * .5 + Math.abs(st.own) * 110 + st.amp * .3) * heat : 0, rate: .9 + .35 * q });
    if (S.phase === 'cut' && st.done) closed();
  }
  /** Полотно едет по столу: атлас проскальзывает за лезвиями и качается, бархат тянется к убежавшему пальцу. Только вид: линия, палец и точность остаются в координатах ткани. */
  function glide(P, st, h) {
    const o = S.sl, g = P?.touch.glide, u = P?.touch.haul, on = S.phase === 'cut'; let tx = 0, ty = 0, k = 70, c = 15;
    if (on && g) { const s = st.v * g.s, w = st.own * g.out; tx = Math.cos(st.ang) * s + st.nx * w; ty = Math.sin(st.ang) * s + st.ny * w; k = g.k; c = g.c; }
    else if (on && u) { if (inp.down || S.bot) { const i = segAt(st.C, st.aim), dx = st.C.x[i] - st.x, dy = st.C.y[i] - st.y, l = Math.hypot(dx, dy) || 1, m = Math.min(u.max, l * u.k) / l; tx = dx * m; ty = dy * m; } k = u.s; c = u.c; }
    o.vx += ((tx - o.x) * k - o.vx * c) * h; o.vy += ((ty - o.y) * k - o.vy * c) * h; o.x += o.vx * h; o.y += o.vy * h; own.float(o.x, o.y); P?.shift(o.x, o.y);
  }
  /** Дорожка и кружок. Пальца нет — кружок дышит на дорожке перед лезвиями: сюда поставь и веди. Палец на столе — кружок под ним: золотой, пока рез ровный, красный — вышел за край; краснеет и та сторона дорожки, куда вышел. */
  function finger(h) {
    const { st, P } = S, N = LOOK.lane, u = 1 / S.px, live = S.phase === 'cut', held = live && inp.down && S.finger, g = st.hand, bad = held ? clamp(st.over / N.red) : 0;
    if (held && table(S.finger.x, S.finger.y, ringAt)) own.ring(ringAt.x, ringAt.y, S.t, 1, N.ring * u, bad);
    else { const [x, y] = ahead2(st); own.ring(x, y, S.t, live && !S.bot && st.v < .02 && !ctx.coach?.on ? smooth(.0, .35, S.t - S.idle) : 0, N.ring * u); }
    P.path(h, S.t, S.bot ? .5 : live ? 1 : smooth(.45, 1, P.draw), g ? Math.max(st.a, g.at) : st.a, bad * st.side, held && g.on && !g.tight ? Math.max(N.arrows[0], g.at - st.a + N.arrows[1]) : N.arrows[0]);
    if (!!bad !== S.astray) { S.astray = !!bad; if (bad) { ctx.haptic?.('tick'); ctx.audio?.play('tap', { gain: .5, rate: .72 }); } } // сошёл с дорожки — тихий стук ещё до того, как уйдут лезвия
  }
  /** Одно смыкание лезвий: щелчок, вибрация, крошечный толчок, ниточки. Ровная серия звенит и искрит, кривой щелчок глуше и сыплет пухом. */
  function snip(st, met) { // met — на этом щелчке пайетка: звук за ней, иначе защита от повторов проглотит хруст
    if (st.go > .55 && !met && S.snips % 3) { S.P.kick(st, S.t); if (S.run) S.run++; if (!S.bot && S.snips % 3 === 1) ctx.haptic?.('tick'); return; } // скользят по прямой: щелчок — на каждом третьем смыкании, остальное договаривает длинный звук
    const T = S.P.touch, q = st.v / FEEL.cut.vmax, bad = smooth(0, 1, stray(FEEL.cut, st.off)), N = LOOK.fine.chime; if (!(met && st.bump > 0)) ctx.audio?.play('snip', { gain: lerp(.55, 1, q) * (1 - .15 * bad) * T.gain, rate: lerp(.92, 1.08, q) * (S.snips & 1 ? 1.03 : .97) * (1 - .15 * bad) * T.rate }); if (!S.bot) ctx.haptic?.(T.buzz); ctx.stage.rig.nudge(T.crack ? .22 : .10); S.P.kick(st, S.t); own.lint(st, S.P.color, rnd, T.dust ? T.dust + (bad > .3 ? 3 : 0) : 0);
    if (T.crack) ctx.audio?.play('pop', { gain: .5, rate: .62 }); if (T.spray) { own.spray(st, S.P.fab, rnd, Math.round(T.spray * lerp(.5, 1.2, q))); if (!S.bot) ctx.stage.fx?.sparkle?.(v.set(st.x, LOOK.cloth.y + .012, -st.y), { n: 2, color: '#fff6df', size: .6, spread: .030, speed: .45, life: .30 }); }
    if (bad > .40 && !S.sour) { S.sour = true; ctx.audio?.play('pop', { gain: .62, rate: .52 }); if (!S.bot) ctx.haptic?.('pop'); } else if (bad < .10) S.sour = false; // сошли с мела — глухой удар, один на промах
    if (bad >= .06) S.rung = 0; S.run = bad < .06 ? S.run + 1 : 0; if (S.run && S.run - S.rung >= N) { S.rung = S.run; ctx.audio?.play('perfect', { n: Math.floor(S.run / N) - 1, gain: .40 }); if (!S.bot) ctx.stage.fx?.sparkle?.(v.set(st.x, LOOK.cloth.y + .008, -st.y), { n: 6, color: '#ffc85a', size: .75, spread: .030, speed: .26, life: .6 }); }
  }
  /** Лезвия дошли до крупной пайетки. О ней предупредили бликом и звоном: притормозил — прошли мягко, влетел — хруст, и ножницы отбросило. */
  function struck(st) {
    const hard = st.bump > 0, o = { n: hard ? 9 : 6, color: hard ? '#fff6df' : '#ffd98a', size: hard ? 1 : .8, spread: .026, speed: hard ? .60 : .22, life: hard ? .42 : .6 }; if (!S.bot) { ctx.haptic?.(hard ? 'pop' : 'tick'); ctx.stage.fx?.sparkle?.(v.set(st.x, LOOK.cloth.y + .012, -st.y), o); }
    if (hard) { ctx.audio?.play('snip', { gain: 1, rate: .62 }); ctx.audio?.play('pin', { gain: 1, rate: .7 }); ctx.stage.rig.nudge(.34); own.spray(st, S.P.fab, rnd, 9); } else ctx.audio?.play('gem', { gain: .45, n: Math.abs(st.bump) });
  }
  /** Контур замкнулся: щелчок, вспышка кромки, обрезок соскальзывает, деталь — в стопку, следом новый лист. */
  function closed() {
    const P = S.P, st = S.st, k = S.k, t1 = LOOK.slide + .16, more = S.turn + 1 < S.order.length, K = S.kept, back = K && worse(st, K); S.phase = 'out'; S.tc = S.t; inp.down = false; S.stale = !!S.finger; ctx.audio?.play('snip', { rate: .8 }); ctx.audio?.play(st.acc > .9 ? 'perfect' : 'pop', { n: k * 2 }); ctx.haptic?.('big'); ctx.stage.rig.nudge(.35);
    log('event', 'cut.piece', P.id + ' acc=' + st.acc.toFixed(2)); own.leave(); P.free(S.t, st.acc);
    later(.10, () => { ctx.audio?.play('fall'); P.slide(S.t); }); if (more) { later(t1, () => stow(P)); later(t1 + LOOK.gap - .10, () => { S.old = P; bring(S.order[++S.turn]); }); } else if (back) later(LOOK.judge, () => { restore(K); later(LOOK.home, () => (S.bot ? pack() : judge(KEPT.wait - LOOK.home))); }); else if (S.bot) pack(); else later(LOOK.judge, () => (S.bot ? pack() : judge())); if (K && !back) later(LOOK.judge - .1, () => { K.P.dispose(); S.kept = null; });
  }
  /** Перекроили хуже, чем было? Число ниже — да. Одно исключение: на этот раз поймали мотив, а слово то же — новая деталь дороже прежней. */
  function worse(st, K) { const w = (a) => ctx.core?.handsGrade?.('cut', a)?.word, a = st.acc, b = K.P.st.acc; return a < b - 1e-6 && !(K.lay && S.lay.caught && !K.lay.caught && w(a) === w(b)); }
  /** Новую деталь смахиваем в другую сторону, прежняя въезжает на своё место — со своим следом и своим рисунком. */
  function restore(K) {
    const P = S.P, L = S.lay, m = K.lay; S.kept = null; S.old = P; P.sweep(S.t, -1); later(LOOK.sweep, () => { P.dispose(); if (S.old === P) S.old = null; }); S.panels[S.k] = S.P = K.P; S.st = K.P.st; K.P.home(S.t); if (m) { L.x = m.x; L.y = m.y; L.caught = m.caught; near(L, L.x, L.y); motif(L.motif = m.motif, m.motif); } kept(ctx, 'cut');
  }
  /** Деталь улетает в стопку. */
  function stow(P) { ctx.audio?.play('whoosh', { gain: .8 }); P.fly(S.t, S.pile); later(LOOK.fly, () => { P.layer = land(P.fabric, P.k, 0, P.old); P.group.visible = false; if (S.old === P) S.old = null; if (S.P === P) S.P = null; }); }
  /** Новый лист въезжает на стол, следом — ножницы. */
  function bring(k) { rush(S.panels[k] ? null : S.hand[k].job); const N = S.panels[k]; place(N, k); S.phase = 'swap'; N.enter(S.t); S.slips.find((q) => q.i === k)?.go(S.t); ctx.audio?.play('whoosh', { gain: .45, rate: .8 }); later(.5, () => { if (S.lay) { spread(); return; } S.phase = 'in'; S.t0 = S.t; own.reset(); }); }
  /** Руки закончили: последняя деталь — в стопку, остальные — монтажом. */
  function pack() { const P = S.P, t = Math.max(0, S.tc + LOOK.slide + .16 - S.t); S.phase = 'out'; later(t, () => stow(P)); if (S.nestJob) later(t + LOOK.gap - .10, () => { rush(S.nestJob); S.old = P; S.P = null; S.phase = 'nest'; S.tn = S.t; G.add(S.nest.group); S.nest.group.visible = true; ctx.audio?.play('whoosh', { gain: .5, rate: .8 }); }); else later(t + LOOK.fly + .25, finish); }
  const grade = (s) => { let q = 0, l = 0; const all = s.panels.filter(Boolean).map((P) => P.st); for (const st of all) if (st.done) { q += st.acc * st.L; l += st.L; } return { acc: l ? clamp(q / l) : 0, line: handTrace(all) }; };
  /** Место детали w на общем следе: доли 0..1 — окну итога. */
  const span = (w) => { let at = 0, all = 0; S.panels.forEach((P, i) => { if (i < w) at += P.st.L; all += P.st.L; }); return [at / all, (at + S.panels[w].st.L) / all]; };
  /** Итог: на столе лежит худшая деталь, её кривые места подсвечены; под ней — слово и след. Она уже в стопке — поднимается обратно, последняя занимает её место. Пока итог читают, раскладываем запасной отрез: переделка начнётся без задержки. wait — осталась прежняя деталь: окно ждёт, пока прочтут слово об этом. */
  async function judge(wait = 0) {
    const my = S, g = grade(S), P = S.P, low = (ctx.core?.handsGrade?.('cut', g.acc)?.word ?? 2) < 2, w = S.worst = low ? cutWorst(S.panels.map((q) => q.st)) : S.k; S.phase = 'verdict'; S.fast = false; S.after = null; S.swap = false;
    if (low) { later(.95, () => { S.brew = ask(bed(w, S.tries + 1), (Q) => { S.spare = Q; }, 3); }); if (w === S.k) P.hot(); else { S.swap = true; const Q = S.panels[w]; own.lift(Q.layer); S.pile--; stow(P); S.old = P; later(LOOK.swap, () => { S.k = w; S.P = Q; S.st = Q.st; Q.back(S.t); Q.hot(); ctx.audio?.play('whoosh', { gain: .5, rate: 1.15 }); }); later(LOOK.swap + LOOK.fly + .02, () => { S.swap = false; S.after?.(); }); } }
    if (wait) await new Promise((r) => { my.skip = r; later(wait, r); }); const a = S !== my || S.bot ? 'next' : await verdict(ctx, 'cut', { ...g, skip: (f) => { my.skip = f; }, fabric: S.panels[w].fabric, old: S.panels[w].old, worst: low ? span(w) : null, kept: wait > 0 }); if (S !== my) return; S.skip = null; const act = () => { if (a === 'redo') again(); else { S.P.cool(); pack(); } }; if (S.swap) S.after = act; else act();
  }
  /** Новый отрез: худшую деталь смахнули, на стол ложится свежая ткань. Где в прошлый раз вышло криво, мел светится. Смахнутую держим под рукой: выйдет хуже — вернётся. */
  function again() {
    const P = S.P, w = S.worst, L = S.lay; S.kept = { P, lay: L && { x: L.x, y: L.y, motif: L.motif, caught: L.caught } }; log('event', 'cut.redo', P.id + ' ' + (S.tries + 1)); S.queue.length = 0; S.paced = false; S.tries++; S.order = [w]; S.turn = 0; S.phase = 'swap'; S.old = P; S.P = null; P.sweep(S.t); ctx.audio?.play('whoosh', { gain: .8, rate: 1.1 }); ctx.audio?.play('fall', { gain: .7, rate: 1.15 }); ctx.haptic?.('tick');
    later(LOOK.sweep, () => { P.group.visible = false; if (S.old === P) S.old = null; }); const N = S.panels[w] = spare(w); N.remind(S.past = P.st); later(LOOK.fresh, () => bring(w));
  }
  function land(fabric, k, i, old) { const l = own.stack(fabric, k, S.pile++, old); ctx.haptic?.('tick'); ctx.audio?.play('tap', { gain: .6, rate: 1 + i * .06 }); return l; }
  const nestOn = { snip(i) { ctx.audio?.play('snip', { gain: .6, rate: 1 + i * .04 }); if (!S.bot && i % 2 === 0) ctx.haptic?.('snip'); }, cut() { ctx.audio?.play('perfect', { n: 4 }); }, land(p, i) { land(p.fabric, p.k, i); }, slot: () => S.pile, end: () => finish() };
  function finish() { if (S.phase === 'done') return; const r = S.resolve; S.phase = 'done'; S.resolve = null; r?.(grade(S)); }

  function auto() { if (!S) return; tutor.stop(true); S.bot = true; drop(); if (S.phase === 'verdict') { ctx.ui?.verdict?.(null); S.skip?.(); } }
  /** Темп бота: весь остаток шага, вместе с переходами и монтажом, — за LOOK.auto секунд. */
  function pace() {
    S.paced = true; const todo = S.order.slice(S.turn); let len = S.lay && S.phase !== 'cut' ? PRINT.bot[1] * .37 : 0;
    for (const i of todo) { const st = S.panels[i]?.st, h = S.hand[i]; let l = st ? st.L - st.a : 0; if (!st) { const { pts } = h.p; pts.forEach(([x, y], q) => { const [a, b] = pts[(q || pts.length) - 1]; l += Math.hypot(x - a, y - b); }); l *= fit(h.p, S.lay ? PRINT.w : LOOK.lay.w, LOOK.lay.h).k; } /* ещё не разложили — длина по выкройке */ len += l / (TEMPO[fabOf(h.id).family] || 1); }
    S.warp = Math.max(1, (len / .37 + todo.length * 1.15 + (S.rest.length ? LOOK.nest.time : .4)) / LOOK.auto);
  }
  function leave(quiet) { if (!S) return; tutor.stop(); const s = S; S = null; inp.down = false; removeEventListener('blur', lost); s.loop?.stop?.(); s.silk?.stop?.(); if (s.phase === 'verdict') ctx.ui?.verdict?.(null); for (const P of new Set([...s.panels, s.spare, s.old, s.kept?.P, ...(s.lay?.beds || []).map((b) => b.P)])) P?.dispose(); if (s.kept && !(s.panels[s.k].st.done && s.panels[s.k].st.acc >= s.kept.P.st.acc)) { s.panels[s.k] = s.kept.P; if (s.kept.lay && s.dress) s.dress.motif = [...s.kept.lay.motif]; } /* вышли посреди переделки — в счёт идёт прежняя деталь */ s.setup?.return(); for (const j of s.jobs) j.gen?.return(); s.bare?.dispose(); s.lay?.paper?.dispose(); s.lay?.glass?.dispose(); s.nest?.dispose(); for (const q of s.slips) q.dispose(); own.clear(); G.clear(); G.removeFromParent(); if (!quiet) ctx.stage.root.visible = true; s.resolve?.(grade(s)); }
  // ── уроки: рука ведёт по мелу, бумагу — к цветку. Показ ничего не режет и не решает: мел посветился и погас, бумага вернулась ──
  /** Путь руки от ножниц по мелу на долю share контура: ровно по черте — кто повторит, отрежет ровно. */
  function trail(C, a, share) {
    const { w, h } = ctx.stage, q = S.trail; if (q && q.C === C && q.a === a && q.w === w && q.h === h && q.share === share) return q;
    const to = Math.min(C.L, a + C.L * share), pts = [], put = (s) => { const i = segAt(C, s), t = clamp((s - C.a[i]) / Math.max(1e-9, C.a[i + 1] - C.a[i])); pts.push(at(lerp(C.x[i], C.x[i + 1], t), lerp(C.y[i], C.y[i + 1], t), 0)); };
    for (let s = a; s < to - .006; s += .010) put(s); put(to); return (S.trail = { C, a, w, h, share, pts, to });
  }
  const wide = (r) => r * clamp(ctx.stage.w / 390, .85, 1.4);
  /** Веди по мелу — с того места, где ножницы сейчас. lay — на отрезе ещё бумага: мела под ней не видно, ведём по её краю. */
  function tracing(lay) {
    const full = !!ctx.learn?.need?.('trace'), T = () => { const P = !S ? null : lay ? S.lay?.bed?.P : S.P; return P && trail(P.C, lay ? 0 : S.st.a, full ? LESSON.line : LESSON.more); };
    return { id: 'trace', key: lay ? 'lay' : '', hand: 'trace', thread: false, text: LESSON.say.trace, time: { move: LESSON.time[full ? 'trace' : 'more'] }, path: () => T()?.pts, light: () => { const q = T(); if (!q) return []; const [x, y] = q.pts[0], r = wide(LESSON.r); return [{ path: q.pts, r }, { path: [[x, y], [x, y + r * 2.2]], r: r * 1.1 }]; }, // светлые — линия и сами ножницы
      live(k, phase) { const q = T(); if (!q || lay) return; if (phase === 'stop' || phase === 'out' || phase === 'in') S.P.lead(null, phase === 'out' ? k : 0); else S.P.lead(lerp(q.a, q.to, k), phase === 'grab' ? 0 : 1); } };
  }
  /** Ближний цветок, до которого бумага доедет: самый ближний у частого рисунка бывает за краем её хода. → сдвиг от него, м стола. */
  function bloom(L) {
    near(L, L.x, L.y); const s = L.q > 1 ? L.a / 2 : L.a; let best = 1e9, u = L.u, v = L.v;
    for (let i = -2; i < 3; i++) for (let j = -2; j < 3; j++) { const p = L.u + i * s, q = L.v + j * s, d = Math.hypot(p, q); if (L.q > 1 && (i + j) % 2 || d > best - 1e-6 || !inside(L, L.x - p, L.y - q)) continue; best = d; u = p; v = q; } return [u, v];
  }
  /** Поймай цветок: сердечко бумаги — к нему. */
  function catching(L) {
    const [hx, hy] = L.paper.at, way = () => { const [u, v] = bloom(L); return [at(hx + L.x, hy + L.y, 0), at(hx + L.x - u, hy + L.y - v, 0)]; };
    return { id: 'motif', hand: 'drag', text: LESSON.say.motif, path: way, light: () => [{ path: way(), r: wide(LESSON.heart) }], live: (k, phase, x, y) => ferry(L, k, phase, x, y) };
  }
  /** Живой показ: бумага едет за рукой и возвращается. В платье это не записывается; палец коснулся — доезжает на место пружиной. */
  function ferry(L, k, phase, x, y) {
    let D = L.demo; if (!S || S.lay !== L || phase === 'in') return; if (phase === 'stop' || phase === 'out' && !k) { L.demo = null; if (!D) return; L.paper.lit(L.caught); if (phase === 'stop') { L.ex += D.x; L.ey += D.y; } return; }
    if (!D) { if (!table(x, y, scr)) return; const [u, v] = bloom(L); D = L.demo = { x: 0, y: 0, gx: scr.x, gy: scr.y, tx: -u, ty: -v, lit: false }; ctx.audio?.play('fold', { gain: .25, rate: 1.1 }); }
    const x0 = D.x, y0 = D.y; if (phase === 'move' && k < 1) { if (table(x, y, scr)) { D.x = scr.x - D.gx; D.y = scr.y - D.gy; } } else if (phase !== 'grab') { D.x = D.tx * k; D.y = D.ty * k; } L.wag = Math.min(1, L.wag + Math.hypot(D.x - x0, D.y - y0) * 9);
    const on = phase === 'let' || phase === 'move' && k > .96 || phase === 'out' && k > .7; if (on !== D.lit) { D.lit = on; L.paper.lit(on); if (on) ctx.audio?.play('pop', { gain: .3, rate: 1.25 }); }
  }
  /** Что показать сейчас. undefined — стол занят сам: деталь летит, ножницы доходят, палец ведёт. */
  const tutor = createTutor(ctx, () => {
    if (!S?.set || S.setup || S.bot || S.phase === 'verdict' || S.phase === 'done') return null; const L = S.lay, st = S.st;
    if (S.phase === 'lay') { if (L.held || L.go || L.home && Math.abs(L.ex) + Math.abs(L.ey) > .002 || own.busy || S.t - S.t0 < .6) return undefined; return !L.caught ? catching(L) : L.bed.P ? tracing(true) : undefined; }
    if (S.phase !== 'cut' || inp.down || st.v > .01) return undefined; return tracing(false);
  }, () => S && [S.phase, S.k, S.tries, !!S.lay?.caught, Math.floor((S.st?.a || 0) / LESSON.gain)].join());      // ножницы прошли ещё кусок, цветок пойман, легла новая деталь — дело идёт
  const api = { enter, pointer, update, auto, leave, perf: {}, /** Идёт само: в углу ▸▸. */ get scene() { return !!S && !S.bot && itself(); }, /** Торопили, пока стол ещё закрыт. */ hasten() { if (S && !S.bot && (S.phase === 'load' || S.phase === 'in')) faster(); }, state: () => (S ? { phase: S.phase, piece: S.k, s: S.st && +S.st.s.toFixed(3), acc: S.st && +S.st.acc.toFixed(3), off: S.st && +(S.st.off * 1000).toFixed(1), v: S.st && +S.st.v.toFixed(3), snips: S.snips, down: inp.down, px: S.px, ...(S.lay ? { motif: S.lay.motif, caught: S.lay.caught } : {}) } : null), get _S() { return S; } };
  return api;
}

// ───────────────────────────── деталь на полотне ─────────────────────────────

/** Выкройка следующей детали: ждёт на краю стола — с первого кадра видно, сколько кроить. Подошла очередь — ложится на новое полотно ровно туда, где деталь, её обводят мелом, и она тает. edge — нижний край первого полотна. */
function makeSlip(p, i, edge, px) {
  const Q = LOOK.slip, { k, w, h } = fit(p, LOOK.lay.w, LOOK.lay.h), room = Math.max(.12, Q.low - edge), k0 = Math.min(Q.size, room * Q.fill) / Math.max(w, h), z0 = Q.low - room / 2, y0 = .0012, y1 = LOOK.cloth.y + .010, group = new THREE.Group(), sheet = makePaper(p.pts, 1, px), m = sheet.material, sh = spot(tex.soft, { color: '#2a1016', opacity: .36, size: [1, 1] }); let t0 = -1;
  m.transparent = true; m.depthWrite = false; sheet.renderOrder = 2; sh.renderOrder = 1; group.add(sh, sheet); const put = (s, a) => { const u = lerp(k0, k, s), y = lerp(y0, y1, s) + Q.arc * Math.sin(Math.PI * s), x = lerp(Q.x, 0, s), z = lerp(z0, -LOOK.lay.cy, s); sheet.scale.set(u, 1, u); sheet.position.set(x, y, z); sheet.rotation.y = -Q.tilt * (1 - s); m.opacity = a; const o = y - y0; sh.position.set(x + .004 + o * .3, y0 - .0004 + (s > .5 ? y1 - y0 : 0), z + .006 + o * .5); sh.scale.set(w * u * 1.42 + o, 1, h * u * 1.30 + o); sh.material.opacity = .36 * a * (1 - .5 * clamp(o / Q.arc)); }; put(0, 1);
  return { i, group, map: sheet.userData.map, go(t) { t0 = t; }, step(t) { if (t0 < 0 || !group.visible) return; const u = t - t0, a = 1 - smooth(Q.fly + Q.stay, Q.fly + Q.stay + Q.fade, u); put(ease.inOut3(clamp(u / Q.fly)), a); if (a <= 0) group.visible = false; }, get away() { return t0 >= 0; }, dispose() { group.removeFromParent(); sheet.userData.free(); sheet.geometry.dispose(); m.dispose(); sh.geometry.dispose(); sh.material.dispose(); } };
}
/** Начало реза — перед правым нижним углом: ножницы под большим пальцем правой руки и сразу смотрят вверх. */
function fromCorner(pts) {
  let area = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; } const P = area < 0 ? pts.slice().reverse() : pts, n = P.length;
  let c = 0, best = -1e9; for (let i = 0; i < n; i++) { const s = P[i][0] * .8 - P[i][1]; if (s > best) { best = s; c = i; } }
  let left = .013, i = c; for (;;) { const a = P[i], b = P[(i + n - 1) % n], l = Math.hypot(a[0] - b[0], a[1] - b[1]); if (l >= left) { const t = left / l, q = [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]; return [q, ...P.slice(i), ...P.slice(0, i)]; } left -= l; i = (i + n - 1) % n; }
}

/** Масштаб и середина детали на столе: { k, mx, my, w, h } — ширина и высота в метрах ткани. */
function fit(p, w, h) { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [x, y] of p.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return { k: Math.min(w / (x1 - x0), h / (y1 - y0), LOOK.lay.max), mx: (x0 + x1) / 2, my: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 }; }
/** Где на столе деталь и её контур — та линия, которую режут. at — рисунок под выкройкой, см. sheetOf. */
export function layout(p, at = null) { const L = LOOK, { k, mx, my, w: pw, h: ph } = fit(p, at?.w || L.lay.w, L.lay.h), cy = at?.cy ?? L.lay.cy, ox = at?.x || 0, oy = cy + (at?.y || 0), map = ([x, y]) => [(x - mx) * k + ox, (y - my) * k + oy]; return { k, pw, ph, cy, ox, oy, map, C: contour(fromCorner(p.pts.map(map)), { step: .0032 }) }; }
/** Лист на столе: где на нём деталь, какой у него край, волна и развёртка. Одни и те же у целого полотна и у отреза с прорезью, который его сменяет. at — рисунок под выкройкой: { x, y } — куда сдвинута бумага, м; motif — [см, см] от мотива до метки; w, cy — своя раскладка. old — ткань бабушкина. Полотно, волна и рисунок при любом сдвиге одни и те же. */
function sheetOf(p, id, seed, at = null, old = false) {
  const L = LOOK, fab = fabOf(id), { k, pw, ph, cy, ox, oy, map, C } = layout(p, at), heart = at ? map(p.mark || [0, 0]) : [0, 0];
  const X = L.sheet.x, yb = cy - ph * k / 2 - L.sheet.bottom, gown = old ? gownOf(C, ox, yb) : null, yt = gown ? gown.yt : L.sheet.top, wave = relief(seed * 3 + fab.id.length, L.cloth.wave * lerp(1.15, .7, FAMILIES[fab.family].bend));
  // волна: под выкройкой ткань разгладили рукой, к краям полотна она живее
  const h0 = (x, y) => wave(x, y) * lerp(L.cloth.calm, 1, smooth(.45, 1.25, Math.hypot(x / (L.lay.w * .62), (y - cy) / (L.lay.h * .66))));
  const slope = (x, y) => { const e = .004; return [(h0(x + e, y) - h0(x - e, y)) / (2 * e), (h0(x, y + e) - h0(x, y - e)) / (2 * e)]; };
  const uvAt = (q, x, y, cm, only) => { cm.U.array[q * 2] = (x - heart[0]) / k; cm.U.array[q * 2 + 1] = (heart[1] - y) / k; if (only) return; cm.V.array[q * 2] = clamp((x - ox) / k / pw + .5); cm.V.array[q * 2 + 1] = clamp((oy - y) / k / ph + .5); };
  const flat = (cm, H, Sl, q, x, y, d) => { const P = cm.P.array, m = cm.N.array, s = slope(x, y), h = h0(x, y); H[q] = h; Sl[q * 2] = s[0]; Sl[q * 2 + 1] = s[1]; P[q * 3] = x; P[q * 3 + 1] = L.cloth.y + h; P[q * 3 + 2] = -y; const l = 1 / Math.hypot(s[0], 1, s[1]); m[q * 3] = -s[0] * l; m[q * 3 + 1] = l; m[q * 3 + 2] = s[1] * l; uvAt(q, x, y, cm); cm.A.array[q * 4 + 1] = d; };
  return { p, id, old, seed, fab, C, k, map, heart, pw, ph, ox, oy, X, yb, yt, gown, motif: at?.motif, h0, uvAt, flat };
}
const clothOf = (B, M) => { const m = cloth(M, B.id, B.old); if (B.motif) M.lay?.(m, B.motif); return m; }, unmake = (m) => { m.dispose(); m.userData.depth?.dispose?.(); };
/** Целое полотно: лежит на столе с самого входа — пока деталь раскладывают и пока на нём бумага. По кускам, как и деталь. */
function* plain(B, M) { const mat = clothOf(B, M); let made = null; try { made = yield* spreadOut(B, mat); return made; } finally { if (!made) unmake(mat); } }
function* spreadOut(B, mat) {
  const E = border({ sx: B.C.x[0], rnd: mulberry32(B.seed + 40), X: B.X, yb: B.yb, yt: B.yt, gown: B.gown }), F = bolt(E, B), cm = new ClothMesh(F.n, F.idx, mat), H = new Float32Array(F.n), Sl = new Float32Array(F.n * 2), group = new THREE.Group(), rim = B.gown ? softEdge(E.rect) : softFrame(-B.X, B.yb, B.X, B.yt);
  yield; for (let q = 0; q < F.n; q++) { if (q % 700 === 699) yield; B.flat(cm, H, Sl, q, F.x[q], F.y[q], E.hemmed(F.x[q], F.y[q])); cm.V.array[q * 2 + 1] = 1; } group.add(cm.mesh, rim);
  return { group, h0: B.h0, dispose() { group.removeFromParent(); cm.dispose(); unmake(mat); rim.geometry.dispose(); rim.material.dispose(); } };
}
/** Деталь и полотно вокруг неё на листе B. Собирается по кускам: на каждом yield можно отдать кадр; бросили на полпути — ткань за собой убирает. */
function* layPanel(B, M, un) { const mat = clothOf(B, M); let made = null; try { made = yield* panel(B, mat, un); return made; } finally { if (!made) unmake(mat); } }
function* panel(B0, mat, un) {
  const L = LOOK, { p, id, old, seed, fab, C, k, map, heart, pw, ph, ox, oy, X, yb, yt, gown, h0, uvAt, flat } = B0, group = new THREE.Group(), n = C.n, st = cutNew(C, { seed, family: fab.family }), touch = (TOUCH[fab.family] || TOUCH.cotton).cut;

  /** Ткань приподнята нижним лезвием: гребень вдоль него. Высота и наклон в точке стола; у шифона ещё рябь и ход вбок (u, v). */
  const RG = L.ridge, S2 = RG.soft * RG.soft, FW = touch.flutter, fw = { x: 0, y: 0, tx: 0, ty: 1, nx: 1, ny: 0, w: 0, a: 0, h: 0, p: 0 }, lifted = (x, y, o) => { hump(x, y, o); o.u = o.v = 0; o.s = 1; if (!FW || fw.h < 1e-5) return; // рябь бежит от лезвий вперёд и в стороны и гаснет к краю пятна
    const dx = x - fw.x, dy = y - fw.y, q = 1 - (dx * dx + dy * dy) / (FW.r * FW.r); if (q <= 0) return; const f = q * q * (3 - 2 * q), s = dx * fw.tx + dy * fw.ty, z = dx * fw.nx + dy * fw.ny, p = s * FW.k - fw.p + z * 24, b = Math.sin(p), hh = fw.h * f, g = hh * FW.lit * Math.cos(p), w = (fw.w + fw.a * smooth(-.004, .055, s) * Math.sin(s * 46 - fw.p * .62)) * f;
    o.h += hh * (.5 + .5 * b); o.x += g * (FW.k * fw.tx + 24 * fw.nx); o.y += g * (FW.k * fw.ty + 24 * fw.ny); o.u = fw.nx * w; o.v = fw.ny * w; o.s = 1 - FW.shade * f * clamp(fw.h / FW.h) * (.5 - .5 * b);
  }, hump = (x, y, o) => {
    const ex = un.bx - un.ax, ey = un.by - un.ay, t = clamp(((x - un.ax) * ex + (y - un.ay) * ey) / un.l2), dx = x - un.ax - ex * t, dy = y - un.ay - ey * t, d = Math.sqrt(dx * dx + dy * dy), q = d - RG.flat; if (un.k < .01 || q > .037) { o.h = o.x = o.y = 0; return; }
    const h = un.k * touch.ridge * lerp(RG.h0, RG.h1, t) * (q > 0 ? Math.exp(-q * q / (2 * S2)) : 1), g = q > 0 ? -h * q / S2 / d : 0; o.h = h; o.x = g * dx; o.y = g * dy;
  }, B = { h: 0, x: 0, y: 0, u: 0, v: 0, s: 1 }, near2 = FW ? (FW.r + .018) ** 2 : .0128, close = (x, y) => { const dx = x - (un.ax + un.bx) / 2, dy = y - (un.ay + un.by) / 2; return dx * dx + dy * dy < near2; };
  const off = yield* createOffcut({ C, mat, fab, seed, X, yb, yt, y0: L.cloth.y, box: { x: ox, y: oy, rx: pw * k / 2, ry: ph * k / 2 }, h0, uvAt, lifted, near: close, ripple: !!FW, gown }), waste = off.cm, { W, tj, sv } = off; yield;

  // ── деталь: кромка точными рядами + середина ──
  const K = L.band.length, bw = K + 1, m = n - 1, D = yield* reach(C, -1, L.band[K - 1] * 1.25), bv = (i, j) => (i % m) * bw + j; for (let i = 0; i < n; i++) D[i] = Math.min(1, D[i] * .8 / L.band[K - 1]);
  const inner = { x: new Float32Array(m), y: new Float32Array(m), n: m }; for (let i = 0; i < m; i++) { const d = L.band[K - 1] * D[i]; inner.x[i] = C.x[i] - C.nx[i] * d; inner.y[i] = C.y[i] - C.ny[i] * d; }
  yield; const I = yield* region([inner], .0135, seed + 9), pn = m * bw + I.n - m, pi = [], iv = (q) => (q < m ? bv(q, K) : m * bw + q - m);
  for (let i = 0; i < m; i++) for (let j = 0; j < K; j++) { const a = bv(i, j), b = bv(i + 1, j); pi.push(a, b, a + 1, b, b + 1, a + 1); } for (const q of I.idx) pi.push(iv(q)); yield;
  const piece = new ClothMesh(pn, pi, mat), pB = new Float32Array(pn), pS = new Float32Array(pn * 2), px = new Float32Array(pn), py = new Float32Array(pn);
  for (let i = 0; i < m; i++) { if (i % 100 === 99) yield; for (let j = 0; j <= K; j++) { const d = j ? L.band[j - 1] * D[i] : 0, q = bv(i, j); px[q] = C.x[i] - C.nx[i] * d; py[q] = C.y[i] - C.ny[i] * d; flat(piece, pB, pS, q, px[q], py[q], .05); if (!j) piece.P.array[q * 3 + 1] = .0004; } }
  for (let q = m; q < I.n; q++) { if (q % 800 === 799) yield; const o = m * bw + q - m; px[o] = I.x[q]; py[o] = I.y[q]; flat(piece, pB, pS, o, I.x[q], I.y[q], .05); }
  group.add(waste.mesh, piece.mesh, off.shade); const under = gown ? softEdge(off.rect) : softFrame(-X, yb, X, yt); group.add(under);

  // ── мел: две половины черты, каждая живёт на своей стороне разреза ──
  yield;
  const ink = inkFor(fab), IR = 5, OR = 5, chalkIn = ribbon(n, IR, C.a, chalkMaterial(ink, LOOK.chalk.w, 1, 0, .5, haloFor(fab), 0, .0076, LOOK.hot.tick)), chalkOut = ribbon(n, OR, C.a, chalkMaterial(ink, LOOK.chalk.w, 1, 0, .10, haloFor(fab), .035, .0076, LOOK.hot.tick)), rim = ribbon(n, 2, C.a, rimMaterial()); rim.visible = false; rim.material.uniforms.uLen.value = C.L; piece.mesh.add(chalkIn, rim); group.add(chalkOut); const CU = chalkIn.material.uniforms; for (const k of ['uDraw', 'uHead', 'uTime', 'uIdle', 'uHot', 'uLead']) chalkOut.material.uniforms[k] = CU[k]; CU.uDraw.value = 0;      // до первого шага мела ещё нет: иначе на кадр мелькает весь контур
  const eIn = new THREE.BufferAttribute(new Float32Array(n * IR), 1), kIn = new THREE.BufferAttribute(new Float32Array(n * IR), 1).setUsage(THREE.DynamicDrawUsage), kOut = new THREE.BufferAttribute(new Float32Array(n * OR), 1).setUsage(THREE.DynamicDrawUsage); chalkIn.geometry.setAttribute('aE', eIn); chalkIn.geometry.setAttribute('aK', kIn); chalkOut.geometry.setAttribute('aK', kOut); const hIn = new THREE.BufferAttribute(new Float32Array(n * IR), 1), hOut = new THREE.BufferAttribute(new Float32Array(n * OR), 1); chalkIn.geometry.setAttribute('aH', hIn); chalkOut.geometry.setAttribute('aH', hOut); let glow = 0, fine = 0, hairA = 0, lead = 0; // fine — сколько золота накопил ровный ход
  // ── нитки: кривой край лохматится. Каждая помнит свою точку контура и идёт за кромкой
  const FR = L.fray, hairs = [], hm = new THREE.InstancedMesh(hairShape(FR.r), new THREE.MeshStandardMaterial({ roughness: .9 }), FR.max), hc = new THREE.Color(fab.color); hc.lerp(new THREE.Color(lum(fab.color) > .42 ? '#fff6e6' : '#ffe9d2'), .45); for (let i = 0; i < FR.max; i++) hm.setColorAt(i, hc); hm.count = 0; hm.visible = false; hm.frustumCulled = false; piece.mesh.add(hm);
  const hx = new THREE.Vector3(), hy = new THREE.Vector3(), hz = new THREE.Vector3(), h4 = new THREE.Matrix4();
  function comb() { // поставить все нитки по текущей кромке
    const P = piece.P.array; for (let q = 0; q < hairs.length; q++) { const o = hairs[q], b = bv(o.i, 1) * 3, nx = C.nx[o.i], ny = C.ny[o.i], ca = Math.cos(o.a), sa = Math.sin(o.a); hy.set(nx * ca - ny * sa, -o.d, -(ny * ca + nx * sa)).normalize(); hx.set(-hy.z, 0, hy.x).normalize().multiplyScalar(o.s); hz.crossVectors(hx, hy); h4.makeBasis(hx.multiplyScalar(o.l), hy.multiplyScalar(o.l), hz.multiplyScalar(o.l)); h4.setPosition(P[b] - nx * .0008, P[b + 1] - .0004, P[b + 2] + ny * .0008); hm.setMatrixAt(q, h4); } hm.count = hairs.length; hm.visible = hairs.length > 0; hm.instanceMatrix.needsUpdate = true;
  }
  // ── дорожка под палец: неподвижная сетка по обе стороны мела, шириной ровно в допуск; шейдер показывает кусок впереди лезвий и поднимает его вместе с тканью
  yield; const LW = B0.lane || FEEL.grip.lane / 650, R1 = yield* reach(C, 1, LW * LANE_WIDE, 9), R0 = yield* reach(C, -1, LW * LANE_WIDE, 9), LC = 11, lane = ribbon(n, LC, C.a, laneMaterial(ink, LW, RG)), LU = lane.material.uniforms; let shown = 0, stray2 = 0; lane.renderOrder = 2; lane.visible = false; LU.uFar.value = L.lane.far; { const A = lane.geometry.attributes; for (let i = 0; i < n; i++) { if (i % 60 === 59) yield; for (let j = 0; j < LC; j++) { const f = (j * 2) / (LC - 1) - 1, w = f * (f > 0 ? R1[i] : R0[i]), x = C.x[i] + C.nx[i] * w, y = C.y[i] + C.ny[i] * w; A.position.setXYZ(i * LC + j, x, L.cloth.y + h0(x, y) + L.lane.up, -y); A.aV.setX(i * LC + j, w); } } } group.add(lane);
  const marks = markMesh((p.marks || []).map((l) => l.map(map)), (x, y) => L.cloth.y + h0(x, y) + .0006, chalkIn.material); if (marks) piece.mesh.add(marks);
  // ── крупные пайетки у линии: лежат с той стороны, откуда толкнут. Ближайшая вспыхивает заранее; прошли мягко — подпрыгнула золотой, влетели — отскочила
  const SD = L.stud, ns = st.studs.length, gems = ns ? new THREE.InstancedMesh(bead(SD.r), beadMaterial(), ns) : null, glint = ns ? makeGlint(SD) : null, sp = new Float32Array(ns * 3), gq = new THREE.Quaternion(), ge = new THREE.Euler(), gc = new THREE.Color(); let shine = 0, last = 0;
  if (ns) { gems.material.color.set(beadTint(fab)); gems.material.emissive.set(beadTint(fab)); gems.frustumCulled = false; gems.castShadow = true; glint.dye(fab); group.add(gems, glint.group); st.studs.forEach((q, i) => { const c = segAt(C, q.a); sp[i * 3] = C.x[c] - C.nx[c] * q.side * SD.out; sp[i * 3 + 1] = C.y[c] - C.ny[c] * q.side * SD.out; }); }
  function twinkle(h, t) {
    let on = -1; for (let i = 0; i < ns; i++) {
      const q = st.studs[i], x = sp[i * 3], y = sp[i * 3 + 1], u = q.met ? (sp[i * 3 + 2] = Math.min(1, sp[i * 3 + 2] + h / SD.pop)) : 0, c = segAt(C, q.a), hard = q.met > 1, go = hard ? -q.side * SD.fly * ease.out3(u) : 0; let k = 1 + .07 * Math.sin(t * 5 + i), glow = .85 + .9 * Math.max(0, Math.sin(t * 3.4 - i * 1.7)) ** 8; if (q.lit && !q.met) { on = i; k = 1 + .5 * shine; glow = 1 + (glint.pale ? .25 : 1.6) * shine; last = i; } if (q.met) k = (hard ? 1.2 : 1.5) * (1 - smooth(.45, 1, u));
      lifted(x, y, B); ge.set(.12 * Math.sin(t * 3 + i) + (hard ? 13 * u : 0), i * 2.4 + 9 * u, .12 * Math.cos(t * 2.6 + i)); h4.compose(hx.set(x + C.nx[c] * go, L.cloth.y + h0(x, y) + B.h + .0016 + (u ? SD.hop * (hard ? 1.5 : 1) * Math.sin(Math.PI * Math.min(1, u * 1.05)) : 0), -(y + C.ny[c] * go)), gq.setFromEuler(ge), hy.setScalar(self.draw > .99 ? k : k * smooth(0, 1, self.draw * 1.6 - .6 * q.a / C.L))); gems.setMatrixAt(i, h4); gems.setColorAt(i, gc.set(q.met === 1 ? '#ffd27a' : '#ffffff').multiplyScalar(glow));
    }
    gems.instanceMatrix.needsUpdate = gems.instanceColor.needsUpdate = true; shine = damp(shine, on < 0 ? 0 : 1, on < 0 ? 16 : 34, h); glint.pose(sp[last * 3], L.cloth.y + .018, -sp[last * 3 + 1], shine, t); gems.visible = !st.done || sp[ns * 3 - 1] < 1;
  }
  const e = off.e, ep = new Float32Array(n), lift = new Float32Array(n), noise = mulberry32(seed + 90), ply = new Float32Array(n); { let b = 0; for (let i = 0; i < n; i++) { b = b * .95 + (noise() - .5) * .14; ply[i] = lerp(.0012, .0034, clamp(.5 + b * 1.6)); } for (let i = 0; i < 30; i++) { ply[i] = lerp(ply[n - 30 + i], ply[i], i / 30); } }
  // зубчики: вершины и впадины стоят ровно в точках контура, между ними — прямые; на углах мельче, чтобы кромка не налезала на себя
  const saw = new Float32Array(n); { const m2 = Math.round(C.L / L.tooth.step / 2) * 2, at = []; for (let q = 0, i = 0; q <= m2; q++) { const a = q / m2 * C.L; while (i < n - 1 && C.a[i + 1] - a < a - C.a[i]) i++; if (!at.length || at.at(-1).i < i) at.push({ i, v: (q & 1 ? -1 : 1) * lerp(.65, 1.15, noise()) * (1 - .8 * smooth(14, 40, Math.abs(C.k[i]))) }); } for (let q = 1; q < at.length; q++) { const a = at[q - 1], b = at[q]; for (let i = a.i; i <= b.i; i++) saw[i] = lerp(a.v, b.v, (i - a.i) / (b.i - a.i)); } saw[n - 1] = saw[0]; }
  let done = 0, dirty = true, mode = 'lie', tm = 0, side = 1, rimT = -9, freeT = 0, dead = false;

  function edge(i) { // деталь: кромка ложится по настоящему резу, чуть приподнята и скруглена
    const P = piece.P.array, N = piece.N.array, c = i % m, nx = C.nx[c], ny = C.ny[c], cut = c < done ? 1 : 0, Lf = lift[c], w0 = L.band[K - 1] * D[c];
    for (let j = 1; j <= K; j++) { const q = bv(c, j), d0 = L.band[j - 1] * D[c], f = 1 - d0 / w0, d = ep[c] * f * f - d0, x = C.x[c] + nx * d, y = C.y[c] + ny * d; lifted(x, y, B); const up = Lf * f * f, g = 2 * Lf * f / w0; P[q * 3] = x + B.u; P[q * 3 + 1] = L.cloth.y + pB[q] + B.h + up; P[q * 3 + 2] = -(y + B.v); if (FW) piece.A.array[q * 4 + 2] = B.s; let gx = pS[q * 2] + B.x + nx * g, gy = pS[q * 2 + 1] + B.y + ny * g; if (j === 1 && cut) { gx -= nx * 1.25; gy -= ny * 1.25; } const l = 1 / Math.hypot(gx, 1, gy); N[q * 3] = -gx * l; N[q * 3 + 1] = l; N[q * 3 + 2] = gy * l;}
    const a = bv(c, 0), b = bv(c, 1); P[a * 3] = P[b * 3]; P[a * 3 + 1] = cut ? Math.max(.0003, P[b * 3 + 1] - L.cloth.thick) : .0004; P[a * 3 + 2] = P[b * 3 + 2]; N[a * 3] = nx; N[a * 3 + 1] = 0; N[a * 3 + 2] = -ny;
  }
  function uvs(i) { const a = i % m, w0 = L.band[K - 1] * D[a]; for (let j = 0; j <= K; j++) { const d0 = j ? L.band[j - 1] * D[a] : 0, f = 1 - d0 / w0, d = ep[a] * f * f - d0; uvAt(bv(a, j), C.x[a] + C.nx[a] * d, C.y[a] + C.ny[a] * d, piece, true); } }
  function chalk(i) { // мел лежит прямо на вершинах ткани, шейдер красит по расстоянию от линии
    const a = i % m, P = piece.P.array, N = piece.N.array, Q = waste.P.array, R = waste.N.array, I = chalkIn.geometry.attributes, O = chalkOut.geometry.attributes, w0 = L.band[K - 1] * D[a], up = .0005;
    for (let j = 0; j < IR; j++) { const q = bv(a, j + 1) * 3, o = (i * IR + j) * 3, d0 = L.band[j] * D[a], f = 1 - d0 / w0; I.position.array[o] = P[q] + N[q] * up; I.position.array[o + 1] = P[q + 1] + N[q + 1] * up; I.position.array[o + 2] = P[q + 2] + N[q + 2] * up; I.aV.array[i * IR + j] = ep[a] * f * f - d0; }
    for (let j = 0; j < OR; j++) { const q = sv(i, j + 1) * 3, o = (i * OR + j) * 3; O.position.array[o] = Q[q] + R[q] * up; O.position.array[o + 1] = Q[q + 1] + R[q + 1] * up; O.position.array[o + 2] = Q[q + 2] + R[q + 2] * up; O.aV.array[i * OR + j] = lerp(e[i], W[i], tj[j]); }
  }
  for (let i = 0; i < n; i++) chalk(i);

  const self = {
    id: p.id, group, C, st, ink, color: fab.color, fab, touch, fabric: id, old, base: B0, draw: 1, piece, waste, k, heart,
    /** Полотно сдвинулось по столу. */
    shift(x, y) { if (mode !== 'enter') { group.position.x = x; group.position.z = -y; } },
    /** Кадр детали. heat — насколько лезвия в работе. */
    update(h, st, t, heat) {
      if (ns) twinkle(h, t); CU.uDraw.value = self.draw * (C.L + .02); CU.uHead.value = st.done ? C.L + 1 : st.a; CU.uTime.value = t; CU.uIdle.value = damp(CU.uIdle.value, st.v > .02 || st.done ? 0 : 1, 6, h); CU.uHot.value = damp(CU.uHot.value, glow, 7, h); if (lead !== CU.uLead.value.y) CU.uLead.value.y = Math.abs(lead - CU.uLead.value.y) < .004 ? lead : damp(CU.uLead.value.y, lead, 22, h); if (rimT > 0) { const u = (t - rimT) / .62; rim.visible = u < 1.25; rim.material.uniforms.uT.value = u; }
      if (mode === 'lie' || mode === 'free') {
        const was = done; done = st.cutTo; void heat; if (FW) { fw.w = st.wave; fw.a = FW.a * st.amp; fw.h = FW.h * st.amp; fw.p = t * FW.w; fw.nx = st.nx ?? 1; fw.ny = st.ny ?? 0; fw.tx = -fw.ny; fw.ty = fw.nx; fw.x = st.x - fw.nx * st.wave; fw.y = st.y - fw.ny * st.wave; }
        for (let i = was; i < done; i++) { const o = st.edge[i], rough = smooth(.0020, .0060, Math.abs(o)); mark(i, smooth(0, 1, stray(FEEL.cut, o))); off.trim(i, o + rough * saw[i] * L.tooth.amp); ep[i] = Math.max(e[i], -.7 * L.band[K - 1] * D[i % m]); lift[i] = 0; uvs(i); piece.U.needsUpdate = true; } if (done === n && was < n) { off.trim(n - 1, e[0]); ep[n - 1] = ep[0]; uvs(0); }
        const moved = off.update(st.a, h, t, done); let busy = false; for (let i = 0; i < n; i++) {
          const to = i < done ? ply[i] * smooth(.004, .06, st.a - C.a[i]) : 0, hot = close(C.x[i], C.y[i]) || Math.abs(to - lift[i]) > .0001; if (hot) { busy = true; lift[i] = damp(lift[i], to, 12, h); if (i < m) edge(i); } if (hot || off.ch[i]) chalk(i);
        }
        if (busy) { zone(piece, m * bw, pn, px, py, pB, pS); if (hairs.length) comb(); } if (busy || moved) dirty = true;
      } if (mode === 'free' || mode === 'slide') { const u = clamp((t - freeT) / .20); piece.mesh.position.y = L.pop * ease.back(u); }
      if (mode === 'slide' || mode === 'fly' || mode === 'back' || mode === 'sweep' || mode === 'home') motion(h, t);
      else if (mode === 'enter') { const u = clamp((t - tm) / .5), s = ease.out3(u); group.position.z = -1.35 * (1 - s); group.position.y = .05 * (1 - s) * (1 - s); if (u >= 1) { mode = 'lie'; group.position.set(0, 0, 0); } }
    },
    /** Кривые места светятся: hot — у готовой детали, remind — на новом отрезе, где промахнулась прошлая рука. */
    hot() { spots(st, true); glow = L.hot.show; }, cool() { glow = 0; }, remind(old) { spots(old); glow = L.hot.cut; },
    /** Рука-подсказка ведёт по линии: мел золотится до места to (null — где был), сила k. */
    lead(to, k) { if (to != null) CU.uLead.value.x = to; lead = k; },
    /** Дорожка: k — видимость; at — где палец (путь, м); out — насколько он за краем, со знаком стороны (+ наружу); from — откуда бегут стрелки, м от лезвий. */
    path(h, t, k, at = 0, out = 0, from = L.lane.arrows[0]) {
      shown = damp(shown, k, k > shown ? 10 : 18, h); lane.visible = shown > .01; if (!lane.visible) return; const o = Math.abs(out); if (o) LU.uOut.value.x = Math.sign(out); stray2 = damp(stray2, o, o > stray2 ? 34 : 14, h); LU.uOut.value.y = stray2; LU.uAt.value = damp(LU.uAt.value, at, 30, h); LU.uFrom.value = damp(LU.uFrom.value, from, 12, h); LU.uShow.value = shown; LU.uTime.value = t; LU.uHead.value = st.a;
      LU.uBlade.value.set(un.ax, un.ay, un.bx, un.by); LU.uRidge.value.x = un.k * touch.ridge * RG.h0; LU.uRidge.value.y = un.k * touch.ridge * RG.h1; if (FW) lane.position.y = fw.h * .9; const i0 = segAt(C, Math.max(0, st.a - .036)), i1 = Math.min(n - 1, segAt(C, Math.min(C.L, st.a + L.lane.far)) + 1), q = (LC - 1) * 6; lane.geometry.setDrawRange(i0 * q, Math.max(0, i1 - i0) * q);
    },
    /** Обратно из стопки на стол — тем же путём. */
    back(t) { self.flyT = t; mode = 'back'; group.visible = piece.mesh.visible = true; if (marks) marks.visible = true; },
    /** Не вышло: деталь смахивают со стола — вправо или (−1) влево. home — вернулась туда же, откуда смахнули. */
    sweep(t, d = 1) { mode = 'sweep'; tm = t; side = d; }, home(t) { mode = 'home'; tm = t; group.visible = piece.mesh.visible = true; },
    /** Смыкание: по кромке полотна от лезвий бежит волна. */
    kick(st, t) { off.kick(st.a, t, lerp(.75, 1.15, noise()) * touch.kick); },
    enter(t) { mode = 'enter'; tm = t; self.draw = 0; group.position.z = -1.35; },
    free(t, acc) { mode = 'free'; freeT = rimT = t; done = n; off.free(t); rim.material.uniforms.uK.value = lerp(1.2, 3.4, smooth(.6, .95, acc)); rim.material.uniforms.uCol.value.set(acc > .9 ? '#ffcf74' : '#fff0d8'); const A = rim.geometry.attributes, P = piece.P.array; for (let i = 0; i < n; i++) { const a = i % m, q = bv(a, 1) * 3, z = i * 2; A.position.setXYZ(z, P[q] - C.nx[a] * .0055, P[q + 1] + .0014, P[q + 2] + C.ny[a] * .0055); A.position.setXYZ(z + 1, P[q] + C.nx[a] * .013, P[q + 1] - .0004, P[q + 2] - C.ny[a] * .013); A.aV.setX(z, 0); A.aV.setX(z + 1, 1); } A.position.needsUpdate = A.aV.needsUpdate = true; },
    slide(t) { under.visible = chalkOut.visible = false; mode = 'slide'; off.slide(t); },
    fly(t, slot) { under.visible = false; self.flyT = t; self.slot = slot; self.snap = piece.P.array.slice(); if (marks) marks.visible = false; mode = 'fly'; },
    /** Отправить изменённые вершины на видеокарту — один раз за кадр. */
    sync() { if (!dirty) return; dirty = false; waste.touch(); piece.touch(); if (FW) waste.A.needsUpdate = piece.A.needsUpdate = true; for (const r of [chalkIn, chalkOut]) { r.geometry.attributes.position.needsUpdate = true; r.geometry.attributes.aV.needsUpdate = true; } },
    dispose() { if (dead) return; dead = true; group.removeFromParent(); off.dispose(); piece.dispose(); unmake(mat); for (const r of [chalkIn, chalkOut, lane, rim, hm]) { r.geometry.dispose(); r.material.dispose(); } hm.dispose(); if (ns) { gems.geometry.dispose(); gems.material.dispose(); gems.dispose(); glint.dispose(); } marks?.geometry.dispose(); under.geometry.dispose(); under.material.dispose(); },
  };
  /** Точку i разрезали: bad — насколько мимо. Ровный ход копит золото, кривой гасит его, оставляет мел ярким и треплет край. */
  function mark(i, bad) {
    const d = i ? C.a[i] - C.a[i - 1] : 0, ok = bad < .06; fine = clamp(fine + (ok ? d / L.fine.grow : -d / L.fine.drop)); const k = ok ? -fine : bad; kIn.array.fill(k, i * IR, i * IR + IR); kOut.array.fill(Math.max(0, k), i * OR, i * OR + OR); kIn.needsUpdate = kOut.needsUpdate = true;
    if (bad > FR.from && i < m) for (; hairA < C.a[i] && hairs.length < FR.max; hairA += FR.step * lerp(.5, 1.5, noise())) hairs.push({ i, a: (noise() - .5) * 2.1, d: lerp(.10, .42, noise()), l: lerp(...FR.len, noise() ** 1.4) * lerp(.6, 1, bad), s: noise() < .5 ? -1 : 1 }); else hairA = Math.max(hairA, C.a[i]);
  }
  /** Где у реза o кривые места: ложатся в aH с запасом по краям. */
  function spots(o, own) {
    for (let i = 0; i < n; i++) eIn.array.fill(own ? ep[i % m] : 0, i * IR, i * IR + IR); eIn.needsUpdate = true;
    const w = Math.round(L.hot.wide / (C.L / m)), bad = Float32Array.from({ length: m }, (_, i) => { let v = 0, c = 0; for (let j = -w; j <= w; j++) { v += stray(FEEL.cut, o.edge[(i + j + m * 2) % m]); c++; } return v / c; }), f0 = Math.max(L.hot.from, bad.slice().sort()[Math.floor(m * (1 - L.hot.part))]); for (let i = 0; i < n; i++) { let v = 0; for (let j = -w; j <= w; j++) v = Math.max(v, smooth(f0 - .02, f0 + .06, bad[(i + j + m) % m]) * (1 - smooth(w * .5, w + 1, Math.abs(j)))); hIn.array.fill(v, i * IR, i * IR + IR); hOut.array.fill(v, i * OR, i * OR + OR); } hIn.needsUpdate = hOut.needsUpdate = true;
  }
  /** Вершины вне полос рядом с лезвиями: приподнять и наклонить. */
  function zone(cm, from, to, xs, ys, B0, Sl) { const P = cm.P.array, N = cm.N.array; for (let q = from; q < to; q++) { if (!close(xs[q], ys[q])) continue; lifted(xs[q], ys[q], B); const gx = Sl[q * 2] + B.x, gy = Sl[q * 2 + 1] + B.y, l = 1 / Math.sqrt(gx * gx + 1 + gy * gy); P[q * 3] = xs[q] + B.u; P[q * 3 + 2] = -(ys[q] + B.v); P[q * 3 + 1] = L.cloth.y + B0[q] + B.h; if (FW) cm.A.array[q * 4 + 2] = B.s; N[q * 3] = -gx * l; N[q * 3 + 1] = l; N[q * 3 + 2] = gy * l; } }
  /** Полотно соскальзывает волной (offcut.js); деталь поднимается, выгибается и летит в стопку. */
  function motion(h, t) {
    if (off.motion(t, L.slide)) dirty = true; if (mode === 'sweep' || mode === 'home') { const out = mode === 'sweep', u = out ? clamp((t - tm) / L.sweep) : 1 - clamp((t - tm) / L.home), s = u * u, g = piece.mesh; g.position.set(1.25 * s * side, L.pop + .05 * Math.sin(Math.PI * u), .22 * s); g.rotation.y = -.7 * s * side; if (out && u >= 1) g.visible = false; if (!out && u <= 0) mode = 'rest'; }
    if (mode === 'fly' || mode === 'back') {
      const rev = mode === 'back', u = rev ? 1 - clamp((t - self.flyT) / L.fly) : clamp((t - self.flyT) / L.fly), s = ease.inOut3(u), g = piece.mesh, T = PILE.at(self.slot), kq = lerp(1, PILE.scale / Math.max(ph, pw) / k, smooth(.15, 1, s)), arc = Math.sin(Math.PI * smooth(0, 1, u));
      g.scale.setScalar(kq); g.rotation.y = -.9 * s; g.rotation.x = -.5 * arc; v3.set(ox, 0, -oy).multiplyScalar(kq).applyEuler(g.rotation); g.position.set(lerp(ox, T[0], s) - v3.x, lerp(L.pop, T[1], s) + arc * .22 - v3.y, lerp(-oy, T[2], s) - v3.z); g.updateMatrix();
      const P = piece.P.array, S0 = self.snap, bend = arc * .10; for (let q = 0; q < pn; q++) { const x = S0[q * 3] - ox, z = S0[q * 3 + 2] + oy; P[q * 3 + 1] = S0[q * 3 + 1] + bend * ((x * x) * 9 - .1) + Math.sin(z * 16 + x * 7 - u * 15) * .014 * arc; } piece.normals(); dirty = true; if (hairs.length) comb(); if (off.gone) for (let i = 0; i < n; i++) chalk(i); rim.visible = rim.visible && u < .1; if (u >= 1 && !rev) piece.mesh.visible = false; if (rev && u <= 0) mode = 'rest';
    }
  }
  const v3 = new THREE.Vector3(); return self;
}

// ───────────────────────────── свет по кромке, тень, метки ─────────────────────────────

/** Одна нитка единичной длины: корень в нуле, растёт вверх и загибается. */
const hairShape = (r) => new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(), new THREE.Vector3(0, .55, 0), new THREE.Vector3(.42, .95, 0)), 5, r, 4);
/** Свет, который обегает кромку готовой детали. */
const rimMaterial = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uT: { value: 0 }, uK: { value: 2 }, uCol: { value: new THREE.Color('#ffcf74') }, uLen: { value: 1 } },
  vertexShader: 'attribute float aS, aV; varying vec2 vQ; void main() { vQ = vec2( aS, aV ); gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }',
  fragmentShader: 'uniform float uT, uK, uLen; uniform vec3 uCol; varying vec2 vQ; void main() { float s = vQ.x / uLen, h = uT * 1.5 - s, tail = smoothstep( 0., .02, h ) * exp( - max( h, 0. ) * 5. ), all = exp( - pow( ( uT - .12 ) * 6., 2. ) ) * .8; float w = exp( - pow( ( vQ.y - .24 ) * 6.5, 2. ) ) + .28 * exp( - pow( ( vQ.y - .35 ) * 2.6, 2. ) ); gl_FragColor = vec4( uCol * ( tail + all ) * w * uK, 1. ); }' });
/** Мел и свет по кромке — образцы для прогрева. */
function chalkSample() { const a = Float32Array.from([0, .1, .2]), g = new THREE.Group(), line = ribbon(3, 2, a, chalkMaterial('#ffffff', LOOK.chalk.w)); for (const k of ['aK', 'aH']) line.geometry.setAttribute(k, new THREE.BufferAttribute(new Float32Array(6), 1)); return g.add(line, ribbon(3, 2, a, chalkMaterial('#ffffff', LOOK.chalk.w)), ribbon(3, 3, a, laneMaterial('#ffffff', .037, LOOK.ridge)), ribbon(3, 2, a, rimMaterial())); }
/** Мягкая тень вокруг полотна: ткань лежит на столе, а не нарисована на нём. */
function softFrame(x0, y0, x1, y1, r = .022, dx = .004, dy = -.005) {
  const P = [], V = [], I = [], X = [x0 - r + dx, x0, x1, x1 + r + dx], Y = [y0 - r + dy, y0, y1, y1 + r + dy]; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { P.push(X[i], .0006, -Y[j]); V.push(i % 3 ? 0 : 1, j % 3 ? 0 : 1); } for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { if (i === 1 && j === 1) continue; const q = j * 4 + i; I.push(q, q + 1, q + 4, q + 1, q + 5, q + 4); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(V, 2)); g.setIndex(I);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'varying vec2 vQ; void main() { vQ = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }', fragmentShader: 'varying vec2 vQ; void main() { float a = max( 0., 1. - length( vQ ) ); gl_FragColor = vec4( .10, .045, .04, .50 * a * a ); }' })); m.renderOrder = -1; return m;
}
/** То же вокруг края любой формы. */
function softEdge(o, r = .022, dx = .004, dy = -.005) {
  const P = [], V = [], I = [], n = o.n; for (let i = 0; i <= n; i++) { const a = (i + n - 2) % n, b = (i + 2) % n, c = i % n, x = o.x[b] - o.x[a], y = o.y[b] - o.y[a], l = Math.hypot(x, y) || 1; for (const k of [0, 1]) { P.push(o.x[c] + k * (dx - y / l * r), .0006, -(o.y[c] + k * (dy + x / l * r))); V.push(k, 0); } if (i) I.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); }
  const m = softFrame(0, 0, 1, 1), g = m.geometry; g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(V, 2)); g.setIndex(I); m.frustumCulled = false; return m;
}
/** Бабушкина юбка вокруг выкройки: талия над ней, бока с запасом, к подолу — во всю ширину стола. Подол проходит через прорезь, где её начали. */
function gownOf(C, ox, yb) {
  const G = LOOK.gown, X = LOOK.sheet.x; let hi = -1e9, a = .05; for (let i = 0; i < C.n; i++) hi = Math.max(hi, C.y[i]); const yt = hi + G.waist, t = (y) => clamp((yt - y) / (yt - yb)) ** G.pow; for (let i = 0; i < C.n; i++) { const q = t(C.y[i]); if (q < .9) a = Math.max(a, (Math.abs(C.x[i] - ox) + G.side - X * q) / (1 - q)); } a = Math.min(a, X - .02);
  return { yt, half: (y) => lerp(a, X, t(y)), hem: (x) => G.arc * (x * x - C.x[0] * C.x[0]) / (X * X) };
}
/** Вытачки и метки мелом внутри детали — тонко, чтобы не спорили с линией реза. */
function markMesh(lines, height, mat) {
  const P = [], S = [], Vv = [], ix = [], hw = .0017; for (const l of lines) for (let i = 1; i < l.length; i++) { const [ax, ay] = l[i - 1], [bx, by] = l[i], len = Math.hypot(bx - ax, by - ay), nx = -(by - ay) / len * hw, ny = (bx - ax) / len * hw, m = Math.max(1, Math.round(len / .02)); for (let j = 0; j <= m; j++) { const t = j / m, x = lerp(ax, bx, t), y = lerp(ay, by, t), q = P.length / 3; P.push(x - nx, height(x, y), -(y - ny), x + nx, height(x, y), -(y + ny)); S.push(-9 - len * t, -9 - len * t); Vv.push(-.0042, .0042); if (j) ix.push(q - 2, q - 1, q, q, q - 1, q + 1); } }
  if (!P.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(S, 1)); g.setAttribute('aV', new THREE.Float32BufferAttribute(Vv, 1)); g.setIndex(ix); const m = new THREE.Mesh(g, mat); m.renderOrder = 3; m.frustumCulled = false; return m;
}

// ───────────────────────────── монтаж ─────────────────────────────

/** Остальные детали одним листом: по контурам пробегает свет, детали одна за другой улетают в стопку. На каждую ткань — свой лист. По кускам. */
function* buildNest(rest, M, own) {
  const L = LOOK, Q = L.nest, X = L.sheet.x, group = new THREE.Group(), by = new Map(), items = [], sheets = [], chalks = [], paths = []; group.visible = false;
  for (const r of rest.slice(0, Q.max)) by.set(r.id, [...(by.get(r.id) || []), r.p]);
  const sets = [...by].map(([id, ps]) => { let w = 0, h = 0; for (const p of ps) { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [x, y] of p.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } w = Math.max(w, x1 - x0); h = Math.max(h, y1 - y0); } const cols = Math.min(3, ps.length); return { id, ps, w, h, cols, rows: Math.ceil(ps.length / cols) }; });
  let k = Q.scale, tall = 0, seed = 70; for (const s of sets) { k = Math.min(k, 2 * X / s.cols * .90 / s.w); tall += s.rows * s.h * 1.10; } k = Math.min(k, (Q.h - sets.length * .045) / tall); let top = Q.cy + (tall * k + sets.length * .045) / 2;
  for (const s of sets) {
    const rowH = s.h * k * 1.10, H = rowH * s.rows + .028, yb = top - H, yt = top, mat = M.fabric(s.id), wave = relief(seed++, .0075), holes = [], mine = []; top = yb - .017;
    yield; const fill = (F, ox, oy) => { const cm = new ClothMesh(F.n, F.idx, mat), P = cm.P.array, N = cm.N.array; for (let q = 0; q < F.n; q++) { const x = F.x[q], y = F.y[q], e = .004, gx = (wave(x + e, y) - wave(x - e, y)) / (2 * e), gy = (wave(x, y + e) - wave(x, y - e)) / (2 * e), l = 1 / Math.hypot(gx, 1, gy); P[q * 3] = x - ox; P[q * 3 + 1] = L.cloth.y + wave(x, y); P[q * 3 + 2] = -(y - oy); N[q * 3] = -gx * l; N[q * 3 + 1] = l; N[q * 3 + 2] = gy * l; cm.U.array[q * 2] = x / k; cm.U.array[q * 2 + 1] = -y / k; cm.V.array[q * 2] = (x + X) / (2 * X); cm.V.array[q * 2 + 1] = (yt - y) / H; cm.A.array[q * 4 + 1] = .05; } return cm; };
    for (const [i, p] of s.ps.entries()) {
      const r = Math.floor(i / s.cols), c = Math.min(s.cols, s.ps.length - r * s.cols), cx = (i % s.cols - (c - 1) / 2) * 2 * X / s.cols, cy = yt - .014 - (r + .5) * rowH, f = i & 1 ? -1 : 1, C = contour(p.pts.map(([x, y]) => [f * x * k + cx, f * y * k + cy]), { round: .003, step: .010 }), loop = { x: C.x, y: C.y, n: C.n - 1 };
      holes.push(loop); mine.push(C); paths.push(C); yield; const cm = fill(yield* region([loop], Q.step, seed + i * 3), cx, cy); cm.mesh.position.set(cx, 0, -cy); group.add(cm.mesh); items.push({ cm, mesh: cm.mesh, x: cx, z: -cy, fabric: s.id, k, size: Math.max(s.w, s.h) * k, spin: (i & 1 ? 1 : -1) * .7, got: false }); yield;
    }
    const rect = { x: [], y: [], n: 0 }, side = (ax, ay, bx, by) => { const m = Math.round(Math.hypot(bx - ax, by - ay) / Q.step); for (let i = 0; i < m; i++) { rect.x.push(lerp(ax, bx, i / m)); rect.y.push(lerp(ay, by, i / m)); rect.n++; } }; side(-X, yb, X, yb); side(X, yb, X, yt); side(X, yt, -X, yt); side(-X, yt, -X, yb);
    own.fold(k); yield; const net = yield* region([rect, ...holes], Q.step, seed); yield; const sheet = fill(net, 0, 0); sheets.push({ cm: sheet, mat }); group.add(sheet.mesh); yield;
    const line = new THREE.Mesh(outline(mine, .0040, (x, y) => L.cloth.y + wave(x, y) + .0010), chalkMaterial(inkFor(fabOf(s.id)), .0019)); line.material.uniforms.uDraw.value = 2; line.material.uniforms.uIdle.value = 0; line.renderOrder = 3; line.frustumCulled = false; chalks.push(line); group.add(line); yield;
  }
  items.sort((a, b) => Math.hypot(a.x - PILE.x, a.z - PILE.z) - Math.hypot(b.x - PILE.x, b.z - PILE.z)); const rim = new THREE.Mesh(outline(paths, .013, () => L.cloth.y + .009), rimMaterial()); rim.visible = false; rim.renderOrder = 4; rim.frustumCulled = false; rim.material.uniforms.uK.value = 2.2; group.add(rim);
  const C0 = paths[paths.length >> 1], stag = (Q.time - Q.fly - Q.go) / Math.max(1, items.length - 1); let snips = 0, cut = false, over = false, base = -1, dead = false;
  return {
    group,
    update(t, h, on) {
      if (dead) return; group.position.z = -1.35 * (1 - ease.out3(clamp(t / Q.in))); const c = clamp((t - Q.cut[0]) / (Q.cut[1] - Q.cut[0])); for (const l of chalks) l.material.uniforms.uHead.value = c * 1.05; rim.visible = c > 0 && t < Q.go + .10; rim.material.uniforms.uT.value = c * .80;
      if (c > 0 && c < 1) { const a = ease.inOut3(c) * C0.L, i = segAt(C0, a); own.pose(C0.x[i], C0.y[i], Math.atan2(C0.ty[i], C0.tx[i]), .5 + .5 * Math.sin(c * 60)); const n = Math.floor(c * 8); if (n > snips) { snips = n; on.snip(n); } }
      if (c >= 1 && !cut) { cut = true; base = on.slot(); own.leave(); on.cut(); }
      items.forEach((it, i) => {
        if (it.got) return; const t0 = Q.go + i * stag, u = clamp((t - t0) / Q.fly), s = ease.inOut3(u), arc = Math.sin(Math.PI * u), pop = cut ? ease.back(clamp((t - Q.cut[1]) / .16)) : 0, T = PILE.at(Math.max(0, base) + i), m = it.mesh;
        m.position.set(lerp(it.x, T[0], s), .011 * pop * (1 - s) + T[1] * s + arc * .17, lerp(it.z, T[2], s)); m.scale.setScalar(lerp(1 - .018 * pop, PILE.w * 1.05 / it.size, smooth(.15, 1, s))); m.rotation.set(-.45 * arc, it.spin * s, .25 * arc * Math.sign(it.x || 1)); if (u >= 1) { it.got = true; m.visible = false; on.land(it, i); }
      });
      if (cut) for (const l of chalks) l.visible = false; const a = clamp((t - Q.off) / .52); for (const w of sheets) { w.cm.mesh.position.set(1.05 * a * a, .001, .24 * a * a); w.cm.mesh.rotation.y = -.18 * a * a; if (a >= 1) w.cm.mesh.visible = false; }
      if (t > Q.time + .10 && !over) { over = true; on.end(); }
    },
    dispose() { if (dead) return; dead = true; group.removeFromParent(); for (const it of items) it.cm.dispose(); for (const w of sheets) { w.cm.dispose(); w.mat.dispose(); w.mat.userData.depth?.dispose?.(); } for (const l of [...chalks, rim]) { l.geometry.dispose(); l.material.dispose(); } },
  };
}
/** Ленты вдоль нескольких контуров одной сеткой: путь у каждого — от 0 до 1. */
function outline(list, hw, height) {
  const P = [], S = [], V = [], I = []; for (const C of list) for (let i = 0; i < C.n; i++) { const q = P.length / 3; for (const k of [-1, 1]) { const x = C.x[i] + C.nx[i] * hw * k, y = C.y[i] + C.ny[i] * hw * k; P.push(x, height(x, y), -y); S.push(C.a[i] / C.L); V.push(hw === .013 ? (k + 1) / 2 : hw * k); } if (i) I.push(q - 2, q - 1, q, q, q - 1, q + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(S, 1)); g.setAttribute('aV', new THREE.Float32BufferAttribute(V, 1)); g.setIndex(I); return g;
}

// ───────────────────────────── ножницы, стопка, мелочь на столе ─────────────────────────────

/** Стопка готовых деталей в левом нижнем углу стола. */
const PILE = { x: -.182, z: .505, w: .128, d: .094, h: .0052, scale: .17, at: (i) => [PILE.x, .003 + i * PILE.h, PILE.z] };

const PROPS = ['scissor_half', 'pincushion', 'spool'];   // модели «Арта», которые ждём перед первым кадром

function makeActors(M) {
  const group = new THREE.Group(), drift = new THREE.Group(), S = SCISSORS, K = LOOK.blade, lintN = 48, layers = [], mats = new Map(), folds = new Map(), under = { ax: 9, ay: 9, bx: 9, by: 9.1, l2: .01, k: 0 }; let sc = null, bale = null, mode = 'hide', shut = 0, px = 0, py = 0, ang = Math.PI / 2, out = 0, li = 0, sway = 0, cur = 0, jx = 0, jy = 0; const lie = { x: 0, y: 0, fx: 0, fy: 0, gx: 0, gy: 0, u: 1 };
  const idleInk = new THREE.Color('#fff7ea'), okInk = new THREE.Color('#ffd873'), badInk = new THREE.Color('#ff4b3e'), ring = spot(tex.ring, { color: '#fff7ea', opacity: 0, size: [.1, .1] }); ring.renderOrder = 5; ring.material.depthTest = false; const rig = new THREE.Group(); rig.rotation.order = 'YXZ'; drift.add(rig); group.add(drift, ring);
  const flakeN = 72, flake = new THREE.InstancedMesh(new THREE.CircleGeometry(.0056, 14), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), flakeN), Fp = Array.from({ length: flakeN }, () => ({ c: new THREE.Color(), t: 9, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 0, w: 0 })); let fi = 0; flake.frustumCulled = false; flake.castShadow = true; flake.visible = false;
  const lint = new THREE.InstancedMesh(new THREE.CapsuleGeometry(.00045, .0062, 2, 5), new THREE.MeshStandardMaterial({ roughness: .9 }), lintN), Lp = Array.from({ length: lintN }, () => ({ t: 9, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 0, w: 0 })), m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e3 = new THREE.Euler(), p3 = new THREE.Vector3(), s3 = new THREE.Vector3(), col = new THREE.Color(); lint.frustumCulled = false; group.add(lint, flake);
  const hideLint = () => { m4.makeScale(0, 0, 0); for (let i = 0; i < lintN; i++) { lint.setMatrixAt(i, m4); Lp[i].t = 9; } lint.instanceMatrix.needsUpdate = true; for (const p of Fp) p.t = 9; flake.visible = false; }; hideLint(); for (let i = 0; i < lintN; i++) lint.setColorAt(i, col.set('#fff'));
  const work = (function* () { sc = yield* makeScissors(M); rig.add(sc.group); yield; group.add(yield* stillLife(M)); yield* gauge(group); })();
  /** Поставить ножницы: точка реза (x, y), курс, раствор 0..1. На раскрытии корпус уходит вперёд, на смыкании стоит — как в руке. */
  function pose(x, y, a, f, lift = 0, hop = K.hop) {
    const k = S.front - lerp(-hop, hop, f), dx = Math.cos(a), dy = Math.sin(a), ox = x - dx * k, oy = y - dy * k; rig.position.set(ox, S.y + lift, -oy); rig.rotation.set(-S.pitch - lift * .8, a - Math.PI / 2, S.roll); sc?.open(lerp(K.min, K.max, f)); rig.visible = true; px = x; py = y; ang = a;
    const lx = Math.cos(a + S.low), ly = Math.sin(a + S.low); under.ax = ox + dx * LOOK.ridge.from - dy * S.mid; under.ay = oy + dy * LOOK.ridge.from + dx * S.mid; under.bx = ox + lx * S.blade - dy * S.mid * .3; under.by = oy + ly * S.blade + dx * S.mid * .3; under.l2 = (under.bx - under.ax) ** 2 + (under.by - under.ay) ** 2;
  }
  const turn = (a, b, k) => { let d = b - a; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return a + d * k; };
  return {
    /** Ножницы и мелочь у края стола — по куску за вызов. → всё ли готово */
    build: () => !!work.next().done,
    group, under, pose, ringInk(ink) { idleInk.set(ink); const dark = lum(ink) > .35; okInk.set(dark ? '#ffd873' : '#e08a00'); badInk.set(dark ? '#ff4b3e' : '#e0203c'); ring.material.color.copy(idleInk); },
    /** Ножницы едут вместе с полотном. */
    float(x, y) { drift.position.set(x, 0, -y); },
    reset() { mode = 'in'; rig.visible = false; under.k = 0; under.ax = under.bx = 9; },
    /** Ножницы въезжают снизу по прорези от края полотна до контура. */
    arrive(st, e) { mode = 'in'; const s = ease.out3(e); pose(st.x, lerp(st.y - .34, st.y, s), Math.PI / 2, .45 + .4 * Math.sin(e * 19), .02 * (1 - s)); under.k = smooth(.2, .8, s); },
    /** Ведём лезвия по линии. Пайетка толкнула — вздрогнули; парчу жмут с дрожью. */
    follow(st, h, t, down) {
      if (mode !== 'cut') { mode = 'cut'; jx = rig.visible ? px - st.x : 0; jy = rig.visible ? py - st.y : 0; cur = ang; shut = 1; } const f = st.ph, q = clamp(st.v / FEEL.cut.vmax), open = smooth(0, .36, f) * (1 - smooth(.40, .985, f)), idle = K.idle / K.max + .08 * Math.sin(t * 2.1), j = Math.exp(-14 * h);
      shut = damp(shut, st.a < .001 && !down ? 1 : 0, 10, h); const a = st.a < .02 ? turn(Math.PI / 2, st.ang, smooth(0, .02, st.a)) : st.ang; sway = damp(sway, down && st.over ? -st.side * clamp(st.over * .008, 0, .16) : 0, 9, h); // палец за краем — ножницы клонятся за ним
      cur = turn(cur, a + sway - st.jolt * 9 + (st.F.bite ? grip(f) * q * .022 * Math.sin(t * 95) : 0), 1 - Math.exp(-26 * h)); jx *= j; jy *= j; under.k = damp(under.k, 1, 14, h); pose(st.x + jx, st.y + jy, cur, lerp(lerp(open, idle, shut), .46, .85 * (st.go || 0)), 0, K.hop * (1 - .45 * q));
    },
    /** Кружок для пальца. k — видимость 0..1, d — размер, м; bad 0..1 — палец на столе: от золотого до красного; без bad — приглашение, дышит. */
    ring(x, y, t, k, d = .112, bad = -1) { ring.visible = k > .01; if (!ring.visible) return; const p = .5 + .5 * Math.sin(t * 3.4), q = bad < 0 ? d * (1 + .14 * p) : d * (1 + .12 * bad); ring.position.set(x, .014, -y); ring.scale.set(q, 1, q); ring.material.opacity = bad < 0 ? k * (.70 + .3 * p) : .95; if (bad < 0) ring.material.color.copy(idleInk); else ring.material.color.lerpColors(okInk, badInk, bad); },
    /** Ножницы ждут у угла бумаги, поверх ткани. Бумагу передвинули — перебегают сами, пощёлкивая. e — въезд снизу 0..1. */
    lie(x, y, h, t, e) { if (mode !== 'lie') { mode = 'lie'; lie.x = lie.fx = lie.gx = x; lie.y = lie.fy = lie.gy = y; lie.u = 1; } if (Math.abs(x - lie.gx) + Math.abs(y - lie.gy) > 1e-5) { lie.fx = lie.x; lie.fy = lie.y; lie.gx = x; lie.gy = y; lie.u = 0; } lie.u = Math.min(1, lie.u + h / .34); const s = ease.inOut3(lie.u), run = Math.sin(Math.PI * lie.u), k = 1 - ease.out3(e); lie.x = lerp(lie.fx, lie.gx, s); lie.y = lerp(lie.fy, lie.gy, s); under.k = 0; pose(lie.x, lie.y - .36 * k, Math.PI / 2 - clamp((lie.gx - lie.fx) * 3, -.25, .25) * run, K.idle / K.max + .07 * Math.sin(t * 2.1) + .42 * run * Math.sin(lie.u * 19) ** 2 + .30 * k * Math.sin(e * 19), .0075 + .010 * run + .014 * k, 0); },
    get busy() { return mode === 'lie' && lie.u < 1; },
    leave() { mode = 'out'; out = 0; },
    away(h) { under.k = damp(under.k, 0, 34, h); if (mode !== 'out') return; out += h; const u = clamp(out / .42), s = u * u; pose(px + 5.4 * s * h, py - 5.4 * s * h, ang - h * 2.4, .1 + .5 * Math.sin(u * 9) ** 2 * (1 - u), .10 * s); if (u >= 1) { rig.visible = false; mode = 'hide'; } },
    lint(st, color, rnd, many = 2) { if (!many) return; for (let k = 0; k < many; k++) { const p = Lp[li]; lint.setColorAt(li, col.set(color).multiplyScalar(lerp(.7, 1.1, rnd()))); li = (li + 1) % lintN; const a = st.ang - Math.PI / 2 + (rnd() - .5) * 2.4, s = lerp(.10, .26, rnd()); p.t = 0; p.x = st.x + drift.position.x; p.y = .010; p.z = -st.y + drift.position.z; p.vx = Math.cos(a) * s; p.vz = -Math.sin(a) * s; p.vy = lerp(.18, .42, rnd()); p.r = rnd() * TAU; p.w = (rnd() - .5) * 20; } lint.instanceColor.needsUpdate = true; },
    /** Блёстки летят из-под лезвий, скачут по ткани и вспыхивают на поворотах. */
    spray(st, fab, rnd, many) { for (let k = 0; k < many; k++) { const p = Fp[fi], q = rnd(); p.c.set(lum(fab.color) > .42 ? (q < .6 ? '#c07f16' : '#fff3cf') : q < .6 ? fab.color2 : '#ffffff'); fi = (fi + 1) % flakeN; const a = st.ang + (rnd() < .5 ? -1 : 1) * lerp(.5, 2.0, rnd()), s = lerp(.16, .48, rnd()); p.t = 0; p.x = st.x + drift.position.x; p.y = .012; p.z = -st.y + drift.position.z; p.vx = Math.cos(a) * s; p.vz = -Math.sin(a) * s; p.vy = lerp(.35, .85, rnd()); p.r = rnd() * TAU; p.w = (rnd() - .5) * 34; } flake.visible = true; },
    step(h) {
      if (flake.visible) { let on = false; for (let i = 0; i < flakeN; i++) { const p = Fp[i]; if (p.t < .95) { on = true; p.t += h; p.vy -= 3.4 * h; p.x += p.vx * h; p.z += p.vz * h; p.y += p.vy * h; p.r += p.w * h; if (p.y < .0052) { p.y = .0052; p.vy = Math.abs(p.vy) * .38; p.vx *= .55; p.vz *= .55; p.w *= .6; } } m4.compose(p3.set(p.x, p.y, p.z), q4.setFromEuler(e3.set(-Math.PI / 2 + .9 * Math.sin(p.r), p.r * .6, .7 * Math.cos(p.r * 1.3))), s3.setScalar(p.t < .95 ? 1 - smooth(.70, .95, p.t) : 0)); flake.setMatrixAt(i, m4); flake.setColorAt(i, col.copy(p.c).multiplyScalar(.62 + 2.6 * Math.max(0, Math.sin(p.r * 1.6)) ** 7)); } flake.instanceMatrix.needsUpdate = flake.instanceColor.needsUpdate = true; flake.visible = on; } // повернулась к свету — вспыхнула
      let any = false; for (let i = 0; i < lintN; i++) { const p = Lp[i]; if (p.t > 1.1) continue; p.t += h; any = true; if (p.y > .0045) { p.vy -= 2.6 * h; const d = Math.exp(-2.6 * h); p.vx *= d; p.vz *= d; p.x += p.vx * h; p.z += p.vz * h; p.y = Math.max(.0045, p.y + p.vy * h); p.r += p.w * h; } const k = 1 - smooth(.75, 1.1, p.t); m4.compose(p3.set(p.x, p.y, p.z), q4.setFromEuler(e3.set(Math.PI / 2, p.r, p.r * .7)), s3.setScalar(k)); lint.setMatrixAt(i, m4); }
      if (any) lint.instanceMatrix.needsUpdate = true; 
      for (const l of layers) if (l.u < 1) { l.u = Math.min(1, l.u + h / .22); const b = Math.sin(l.u * Math.PI) * .16; l.mesh.scale.set(1 + b * .5, 1 - b * 1.6, 1 + b * .5); }
    },
    /** Сложенная ткань этого масштаба понадобится скоро. */
    fold,
    /** Деталь легла в стопку сложенной: fabric — ткань, k — масштаб рисунка, i — которая по счёту; old — бабушкина. */
    stack(fabric, k, i, old = false) { const key = fabric + old; if (!mats.has(key)) mats.set(key, cloth(M, fabric, old)); const m = new THREE.Mesh(fold(k), mats.get(key)), [x, y, z] = PILE.at(i); m.castShadow = m.receiveShadow = true; m.position.set(x + .003 * Math.sin(i * 5), y, z + .003 * Math.cos(i * 3)); m.rotation.y = .05 * Math.sin(i * 7 + 1); group.add(m); const l = { mesh: m, u: 0 }; layers.push(l); return l; },
    /** Деталь подняли из стопки: слоя больше нет, верхние опустились. */
    lift(l) { const i = layers.indexOf(l); if (i < 0) return; layers.splice(i, 1); l.mesh.removeFromParent(); for (let j = i; j < layers.length; j++) layers[j].mesh.position.y -= PILE.h; },
    clear() { for (const l of layers) l.mesh.removeFromParent(); layers.length = 0; for (const g of folds.values()) g.dispose(); folds.clear(); for (const m of mats.values()) { m.dispose(); m.userData.depth?.dispose?.(); } mats.clear(); hideLint(); rig.visible = false; ring.visible = false; mode = 'hide'; under.k = 0; drift.position.set(0, 0, 0); group.removeFromParent(); },
    /** Образцы для прогрева: всё, что стоит на столе, и крупная пайетка. */
    sample() { const g = new THREE.Group(); g.add(group.clone()); const gem = new THREE.InstancedMesh(bead(.002), beadMaterial(), 1); gem.setColorAt(0, new THREE.Color('#ffffff')); gem.castShadow = true; g.add(gem); g.traverse((o) => { o.visible = true; }); return g; },
  };
  /** Сложенная ткань: форма у всех слоёв одна, от масштаба k зависит только рисунок. */
  function fold(k) {
    let g = folds.get(k); if (g) return g; if (!bale) { bale = plate(roundRect(PILE.w, PILE.d, .010), PILE.h, .0022, 3, 8).attributes; const n = bale.position.count, t = new Float32Array(n * 4), a = new Float32Array(n * 4); for (let i = 0; i < n; i++) { t[i * 4 + 2] = t[i * 4 + 3] = 1; a[i * 4 + 1] = .05; a[i * 4 + 2] = 1; } bale.uv1 = new THREE.BufferAttribute(new Float32Array(n * 2).fill(.5), 2); bale.tangent = new THREE.BufferAttribute(t, 4); bale.aux = new THREE.BufferAttribute(a, 4); }
    g = new THREE.BufferGeometry(); const p = bale.position.array, u = new Float32Array(bale.position.count * 2); for (let i = 0; i < u.length / 2; i++) { u[i * 2] = p[i * 3] / k; u[i * 2 + 1] = p[i * 3 + 2] / k; } for (const name in bale) g.setAttribute(name, bale[name]); g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); folds.set(k, g); return g;
  }
}
/** Натюрморт у нижнего края стола: сантиметр, игольница, катушка, мелок. Модели «Арта» подменяют свои, когда готовы. */
function* stillLife(M) {
  const g = new THREE.Group(), at = (o, x, z, r = 0) => { o.position.set(x, 0, z); o.rotation.y = r; g.add(o); return o; }, cushion = at(makePincushion(M), .222, .478, .4); yield; const spool = at(makeSpool(M, '#e58aa0', { r: .0145, h: .038 }), .150, .470, .9); spool.rotation.set(0, .9, Math.PI / 2, 'YXZ'); spool.position.y = .0145; yield; at(makeChalk(M, '#e6ecff'), -.052, .478, .5); yield; at(yield* tapeParts([[.330, .606], [.262, .566], [.188, .550], [.110, .572], [.040, .604], [-.030, .600], [-.078, .566]]), 0, 0); yield;
  const n = 7, sh = new THREE.InstancedMesh(pinShaft(), M.prop('steel'), n), hd = new THREE.InstancedMesh(pinHead(), new THREE.MeshStandardMaterial({ roughness: .22 }), n), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color(), hue = ['#fff1da', '#e8506e', '#fff1da', '#f2b63c', '#5f8fd8', '#fff1da', '#e8506e']; for (let i = 0; i < n; i++) { const a = i * 2.4, r = .006 + .0165 * Math.sqrt(i / n), x = Math.cos(a) * r, z = Math.sin(a) * r; m.compose(new THREE.Vector3(x, cushion.userData.top(x, z) - .011, z), q.setFromEuler(e.set(z * 18, 0, -x * 18)), new THREE.Vector3(1, 1, 1)); sh.setMatrixAt(i, m); hd.setMatrixAt(i, m); hd.setColorAt(i, c.set(hue[i])); } sh.castShadow = hd.castShadow = true; cushion.add(sh, hd);
  return g;
}
