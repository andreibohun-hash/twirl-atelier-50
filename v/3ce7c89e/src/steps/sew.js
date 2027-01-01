// steps/sew.js — шов: держишь палец — машинка шьёт, ведёшь влево-вправо — ткань поворачивается вокруг иглы. Отпустил — встала с иглой внизу.
// Правила (ход, увод, точность) — craft.js. Здесь кадр, ткань вокруг иглы, стежки, булавки, нить и порядок событий.
// Оценка видна по ходу: ровные стежки у иглы горят золотом и остывают в цвет нити, кривые лежат вразнобой с петлями, рядом остаётся мел и ткань стянута. В конце — итог (ui.verdict). Просят переделать — распарываем только самое кривое место: оно подсвечено, перешил — слово и след обновились. Вышло хуже — стежки возвращаются, как лежали.
// Ответ — впереди иглы и сразу: правила проходят вперёд по копии шва с нынешним рулём; докуда строчка верна — мел золотой, где сойдёт — красный пунктир и уголки в сторону, куда вести. Самый первый шов — своя дуга (LESSON.bow), и пока вести не научились, машинка ждёт руку (coax).
// Повадка ткани под иглой — FEEL.hand в craft.js, её вид и звук — TOUCH в handkit.js. Нитка: до первого стежка рядом стоят катушки, тап ставит катушку на машинку (dress.thread); в тон — строчка тонет в ткани вместе с неровностями, контрастная — видна вся.
// Переделка: шьём швы заменённой части, снизу — бабушкина ткань: новое ложится на старое. Ничего не заменили — один шов, подол бабушкиной юбки.
// enter() → Promise<{ acc: 0..1, line: [32] }>. Мир: игла в (0, 0, 0), платформа y = 0, ткань едет вдоль −Z.
import * as THREE from 'three';
import { FEEL, sewNew, sewStep, sewReset, sewRip, sewKeep, sewBack, sewWorst, sewTime, pullAt, curvAt, feed, handsBot, handTrace, stray } from '../craft.js';
import { FABRICS, THREADS, byId } from '../data.js';
import { createTutor } from '../coach.js';
import { ClothMesh, region, relief, chalkMaterial, inkFor, haloFor, ribbon, lum, bead, beadMaterial, beadTint, makeGlint, PIN, pinShaft, pinHead, Thread, picture, makeTape, makePaper, spot, tex, propsReady, hasten, verdict, kept, KEPT, TOUCH, FINE as GOLD, rework, pieces, cloth, whole, ahead, gauge, rehearsal } from './handkit.js';
import { buildMachine, createSpools, MACHINE } from './machine.js';
import { clamp, lerp, smooth, damp, ease, log, mulberry32, TAU } from '../util.js';

/** Числа вида. Метры, секунды, радианы; px — экранные. */
const LOOK = {
  seams: 2, second: .235,  // швов за шаг · м: второй короче — приём уже показан, это рифма, а не повтор
  view: { w: .236, h: .500, az: -.28, el: .82, fov: 30, at: [.375, .462] }, // видимая ширина и высота у иглы, откуда смотрим, где на экране игла
  cloth: { y: .0026, right: .021, left: .105, wave: .0082, lap: .0042, uv: 1.7, cell: .0084, step: .0050, head: .045, tail: .060 }, // высота, припуск справа, запас слева, волна, выпуск нижнего слоя, масштаб рисунка (машинка вдвое меньше настоящей), ячейка, шаг вдоль шва, концы
  rows: [-.0190, -.0130, -.0080, -.0040, 0, .0040, .0080, .0130], // ряды вершин вдоль шва: здесь ткань гнётся мельче
  fold: { z: .0360, w: .0100, amp: .0078, x: .030 },              // складка, которую лапка гонит перед собой
  finger: { r: .026, rim: .050, amp: .0010 },                     // палец прижимает ткань, вокруг — валик
  pin: { from: .052, every: .054, pop: .034, fly: .44, arc: .060 },
  stitch: { r: .00105, gap: .00055 },
  bend: { tilt: .62, pitch: .30, long: .20, lift: .0015, loop: .0029, from: .30, pucker: .0027 }, // кривой стежок: перекос и наклон, рад; длиннее; приподнят, м; петля нити рядом — радиус, м, и с какой кривизны; стяжка ткани, м
  mark: { at: [.38, .755], w: .128, held: .5 },                   // меловая метка для пальца: где на экране, ширина; видимость, пока палец ведёт
  tape: [[.230, -.250], [.176, -.176], [.112, -.140], [.050, -.172], [-.020, -.168], [-.088, -.112], [-.150, -.050]],
  paper: [{ i: 1, k: .52, x: .092, z: .262, r: -.42 }, { i: 0, k: .46, x: -.104, z: -.246, r: .5 }], // бумажные выкройки: деталь, масштаб, место
  again: .5,               // с: палец поднят дольше — взялся заново, ткань под ним ложится ровно по мелу
  rush: 5,                 // касание, когда рука не нужна (ткань едет, хвост дошивает машинка, распарывают), ускоряет во столько раз — до места, где рука нужна снова
  in: .62, snip: .16, out: .60, next: .30, far: .46, judge: .34, show: .128, pull: .60,  // judge — от обрезанной нитки до итога: шов успевает блеснуть; show — на сколько ткань подаётся к игроку показать строчку, м, pull — за сколько
  redo: { mend: [.85, .40], wait: .22, back: .72, hot: 1.3, sew: -.8, rise: 7, lead: .006 }, // mend — перешито хуже: через сколько (ткань уже подана к игроку) и за сколько прежние стежки возвращаются на место, с; худшее место на другом шве: через сколько этот шов возвращается и за сколько ложится, с; яркость подсветки на итоге и под иглой, 1/с; сколько ткани оставляем до начала места, м
  rip: { time: .80, pow: 1.7, every: 3, fly: .36, pts: 110, wave: .024, crimp: .0019, rise: .034 }, // распороть: время, разгон, щелчок на каждый третий стежок; нить вылетает за fly; точек, размах, извив, высота, м
  auto: 5.2,
  work: { wait: 5, calm: 3 },                    // мс процессора на кадр сборке: ткани ещё нет; палец не на экране. Шьют — один кусочек за кадр
  gold: { hot: 4, cool: 15, rest: [.10, .26], first: .9 },  // золото ровных стежков: столько стежков от иглы горит, к стольким остывает, сколько остаётся (в тон, контрастная); first — в самом первом шве не остывает: видно, что вышло
  omen: { nap: .0060, k: 170, skew: 60, run: .055, in: .008, out: .030, shade: .52, turn: .42, wind: 1.5, wk: 118, wv: .125, dim: .46 }, // куда сейчас потянет — видно заранее: бархат — валики ворса высотой nap, м, бегут в ту сторону полосами, где ворс силён (k, skew — 1/м, run — м/с, in, out — от строчки, м, shade — тень между ними), turn — весь ворс клонится, рад; шифон — рябь бежит туда же: wind — высота в долях дыхания, wk — 1/м, wv — м/с, dim — тень между волнами
  ray: { n: 14, step: .0045, side: .0050, lim: [.0034, .09], part: [.0022, .0052], near: [2, 5, .35], bad: [.0034, .0062], fair: [.006, .014], join: 5, in: 15, out: 11, catch: .30 }, // впереди иглы: куда ляжет строчка, если палец так и останется — точек, шаг, м, полширины ленты, м; lim — до такого увода мел золотой, м, и на сколько прощаем больше за каждый метр вперёд: там ещё успеешь; part — с какого от него отходит красная строчка, м; near — по каким точкам судим и вес ближней, bad — с какого увода там бегут уголки, м; fair — такой длины золото уже светит, м; join — вернёшься на мел за столько точек — уже верно; 1/с; столько был мимо — возврат звенит, с
  hush: { from: 5, to: 15, keep: .12 },          // нить в тон: на этом расстоянии от иглы, в стежках, мел у кривого места гаснет, сколько его остаётся
  bead: { r: .0046, chips: 7, half: .0050, size: [.017, .042], halo: [.008, .032], y: .012 }, // блёстка на линии: радиус, осколков, на сколько половинки разошлись, м; блик-предупреждение: звезда и ореол, от и до, высота, м
  spools: { pitch: 46, min: 45, top: .577, row: 1.14, side: 26, hit: 31, late: .10 }, // катушки: шаг, px, и не меньше; первый ряд, доля высоты; шаг рядов; от правого края, px; радиус касания; через сколько выходят, с
  trial: { n: 14, in: .26, out: .15, stay: .95, again: .3, wide: 1.4 }, // проба нитки: стежков, за сколько ложатся и тают, с; сколько видна после выбора, с; сменил катушку — с какой доли ряд ложится заново; во сколько раз толще
  lace: { out: .13, dye: .30, in: .36, run: .46 }, // смена нитки, с: старую выдернули, цвет сменился, новую повели, за сколько продели
};
/** Уроки. hold — «держи и веди» одним движением: рука жмёт и тут же ведёт, строчка ложится по дуге; steer — то же с места, где игрок не повёл. Стежков за показ и сколько он длится, с; dip — доля показа, пока лапка опускается; tries — ходы пальца, из которых подсказка выбирает, px; r — радиус светлого, px на экране шириной 390; taught — столько держал, с; gold — на столько впереди иглы мел загорается за рукой, м.
 *  bow — самый первый шов, 1/м и м: прямая до from, дуга набирается за rise, держится len, сходит за fall, дальше прямая. Кто повторил руку, лёг на мел; кто только держит — заметно уходит.
 *  bend — первый шов, машинка ждёт руку: прогноз увода от и до, м (late), — ход падает до slow; стоит, а не ведёт (медленнее idle px/с) — ждёт не дольше wait, с; повёл на долю руля enough дольше taught, с, — изгиб освоен. */
const LESSON = { hold: [11, 1.45], steer: [6, 1.2], dip: .12, tries: [0, 78, -78, 42, -42], r: 60, taught: 1, stay: .75, gold: .046, bow: { k: 9, from: .012, rise: .022, len: .030, fall: .020, L: .30 }, bend: { slow: .10, late: [.0014, .0036], wait: 2.4, idle: 6, enough: .30, taught: .20, early: .006, k: 2.4 }, cue: { w: .058, h: .024, gap: 76, up: 12, near: [50, 58, 1] },
  say: { hold: { ru: 'Держи и веди', en: 'Hold and steer' }, steer: { ru: 'Веди мел под иглу', en: 'Chalk under the needle' }, spool: { ru: 'Выбери нитку', en: 'Pick a thread' } } };
/** Кривизна самого первого шва: одна ровная дуга влево по ходу — рука ведёт влево, а сама её не закрывает. */
const BOW = (() => { const B = LESSON.bow, a = B.from + B.rise, b = a + B.len; return Array.from({ length: 96 }, (_, i) => { const x = i / 95 * B.L; return B.k * smooth(B.from, a, x) * (1 - smooth(b, b + B.fall, x)); }); })();
/** Нить в тон: цвет ткани, чуть глубже на светлой и чуть светлее на тёмной — видно, что строчка есть, а как она легла — почти нет. */
const toneFor = (f) => { const c = new THREE.Color(f.color), h = {}; c.getHSL(h); return '#' + (lum(f.color) > .42 ? c.setHSL(h.h, Math.min(1, h.s * 1.05), h.l * .86) : c.setHSL(h.h, h.s * .92, Math.min(.86, h.l * 1.10 + .055))).getHexString(); };

const PROPS = ['pincushion', 'spool', ...(MACHINE.model ? ['machine'] : [])];

export function createSew(ctx) {
  void propsReady(PROPS);
  const G = new THREE.Group(); G.name = 'sew'; let mach = null, live = null, yarn = null, mark = null, pins = null, tape = null, rack = null, beads = null, swatch = null, cue = null, nigh = null, ray = null; const inp = { hold: false, steer: 0 }, eff = { hold: false, steer: 0 }, hit = new THREE.Vector3(), v = new THREE.Vector3(), scr = { x: 0, y: 0 }, plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -LOOK.cloth.y);
  const W = { a: 0, off: 0, yaw: 0, v: 0, tw: 0, ts: 1, foot: 0, gather: .4, push: 0, fx: 0, fz: .17, fk: 0, sew: 0, end: 9, t: 0, bl: 0, ln: 0, fl: 0 }; // всё, от чего зависит форма ткани в кадре
  const D = { on: false, foot: false, a: 0, yaw: 0, off: 0, lead: 0, ph: 0, v: 0 };   // живой показ под рукой-подсказкой: на сколько подалась, повернулась и вернулась на мел ткань, горит ли мел впереди, где игла
  let S = null, stock = null;                      // stock — швы и бумага этого платья: собраны загодя или собираются
  /** Прогрев: на титуле каждая часть машинки уходит в свой кадр, следом — образцы всего, что стоит под иглой. */
  const machineParts = () => (work.next().done ? [sewSamples] : [machineParts]), sewSamples = () => { const g = new THREE.Group(); g.add(mach.group.clone(), live.mesh.clone(), mark.clone(), cue.clone(), ray.mesh.clone(), rack.mesh.clone(), ...[beads, swatch].flatMap((o) => o.group.children.map((c) => c.clone())), new THREE.InstancedMesh(loopShape(), swatch.thread, 1)); return g; };

  /** Всё, что стоит у машинки всегда. Вошли в шаг раньше прогрева — дособирается разом. */
  const work = assemble(), build = () => whole(work); ctx.stage?.warmers?.push(machineParts, rehearsal('sew', rehearse));
  /** Репетиция: ткань под иглой того платья, что на титуле, полсотни шагов строчки и бумага. */
  function* rehearse() {
    const { garment, M } = ctx, seam = garment?.seams?.()[0]; if (!seam) return; const id = garment.dress?.fabric?.skirt || FABRICS[0].id, fab = byId(FABRICS, id) || FABRICS[0], st = sewNew(seam.curv, seam.length, { seed: 1, family: fab.family }), w = { ...W }; let n = 0; yield; const m = yield* buildSeam({ seam, id, fab, seed: 1, st, o: {} }, M);
    try { for (let i = 0; i < 48; i++) { sewStep(st, handsBot('good', st, 1 / 60), 1 / 60); if (st.n > n) m.lay(n = st.n, 1); Object.assign(w, { a: st.a, off: st.off, yaw: st.yaw, v: st.v, sew: st.a, t: i / 60 }); m.update(w, st.a, i / 60, true); yield; } } finally { m.dispose(); }
    const out = new THREE.Group(); yield* papers(garment, null, out); scrap(out);
  }
  function* assemble() {
    mach = yield* buildMachine(ctx.M); yield; live = new Thread(44, .00066, new THREE.MeshStandardMaterial({ roughness: .5 })); yarn = new Thread(LOOK.rip.pts, .00080, new THREE.MeshStandardMaterial({ roughness: .5 })); yarn.mesh.visible = false; pins = createPins(ctx.M, 18); yield; mark = fingerMark(); cue = sideMark(); nigh = cue.clone(); nigh.material = cue.material.clone(); nigh.material.uniforms.uBold.value = 1; ray = createRay(); yield; rack = createSpools(THREADS.length + 1, mach); THREADS.forEach((o, i) => rack.dye(i + 1, o.color)); beads = createBeads(); swatch = createSwatch(); yield;
    G.add(mach.group, live.mesh, yarn.mesh, pins.group, rack.mesh, beads.group, swatch.group, mark, cue, nigh, ray.mesh, tape = makeTape(LOOK.tape, { y0: .0006, wave: 0 })); mach.pose(.5, 0, 0, 0, 0); yield; yield* gauge(G);
  }
  /** Выкройки этого платья — бумагой на столе. */
  function* papers(garment, R, out) { const list = pieces(garment.patterns?.() || [], R); yield; for (const [i, o] of LOOK.paper.entries()) { const p = list[Math.min(list.length - 1, o.i)]; if (!p) continue; const m = makePaper(p.pts, o.k); m.position.set(o.x, .0003 + i * .0002, o.z); m.rotation.y = o.r; const s = spot(tex.soft, { color: '#2a1016', opacity: .34, size: [.40 * o.k * 1.35, .40 * o.k * 1.35] }); s.position.set(o.x + .004, .0002, o.z + .006); yield; ctx.stage.renderer?.initTexture?.(m.userData.map); out.add(s, m); yield; } }
  /** Какие швы у этого платья и чем их шьют. Одно и то же платье — один и тот же задел. */
  function plan({ dress, order, tutorial }) {
    const d = dress || {}, key = JSON.stringify([order?.id, order?.n, d.fabric, d.shape, d.old, !!tutorial]); if (stock?.key === key) return stock; toss();
    const every = ctx.garment.seams(), R = rework(d, order, every.some((s) => s.id === 'armhole')), part = { princess: 'bodice', side: 'bodice', skirt: 'skirt', hem: 'skirt', armhole: 'sleeve' };
    const list = (tutorial ? [every.find((s) => s.id === 'hem') || every[0]] : seamsOf(every, R).slice(0, order?.seams || 9)).map((seam, i) => { /* самый первый шов — подол, но дуга у него своя: одна и сразу */ const id = d.fabric?.[part[seam.id]] || d.fabric?.skirt || 'satin_rose', fab = byId(FABRICS, id) || FABRICS[0]; return { seam, id, fab, seed: i + 1, st: tutorial ? sewNew(BOW, LESSON.bow.L, { seed: 1, family: fab.family, raw: true, lone: true, L: LESSON.bow.L }) : sewNew(seam.curv, seam.length, { seed: i + 1, family: fab.family, L: i ? LOOK.second : 0 }), o: R ? { old: R.hem && R.worn, low: R.hem || seam.id === 'hem' ? null : R.rest, worn: R.worn } : {} }; });
    stock = { key, list, seams: list.map(() => null), papers: new THREE.Group(), gen: null }; stock.gen = stitchUp(stock, R); return stock;
  }
  function* stitchUp(s, R) { for (const [i, q] of s.list.entries()) { const m = yield* buildSeam(q, ctx.M); m.group.visible = false; s.seams[i] = m; yield; if (!i) { yield* papers(ctx.garment, R, s.papers); yield; } } }
  /** Кусочек сборки; сколько он занял — в счёт захода. */
  function grow(s) { const t = performance.now(); if (s.gen.next().done) s.gen = null; const d = performance.now() - t; if (S) { S.load += d; S.peak = Math.max(S.peak, d); } }
  function toss() { const s = stock; stock = null; if (!s) return; s.gen?.return(); for (const m of s.seams) m?.dispose(); scrap(s.papers); s.papers.removeFromParent(); }
  /** Бумага больше не нужна. */
  const scrap = (g) => g.traverse((o) => { o.geometry?.dispose(); o.userData.free?.(); o.material?.dispose(); });
  ahead.sew = function* (o) { const s = plan(o); yield; while (s.gen && s === stock) { grow(s); yield; } };
  /** Живая нить золотится вместе со стежками. */
  const gild = (g) => { const m = live.mesh.material; m.color.set(S.cur.thread).lerp(GOLD, g); m.metalness = .75 * g; m.roughness = lerp(.5, .28, g); };
  const later = (t, fn) => S.queue.push({ t: S.t + t, fn });

  async function enter({ dress, order, tutorial } = {}) {
    const { stage, M, garment } = ctx; leave(true); const my = S = { t: 0, phase: 'load', set: false, k: 0, turn: 0, base: 0, order: [], cur: null, old: null, st: null, seams: [], queue: [], worst: null, bot: false, warp: 1, fast: false, n: 0, turns: 0, ph: .5, foot: 0, footTo: 0, idle: 0, tail: true, tutorial: !!tutorial, tools: null, held: 0, upAt: -9, steered: 0, cued: 0, care: false, drift: 0, fx: 0, cue: 0, way: 1, aimed: {}, gild: 0, fair: 0, veer: 0, miss: 0, astray: 0, lean: 1, beat: false, bend: null, lure: 0, sign: 0, finger: null, resolve: null, loop: null, load: 0, peak: 0, halt: false, deaf: false, rho: 0, sew: 0, cutAt: 9e9, rip: null, yarn: null, skip: null, keep: null, after: null, swap: false, from: 0, goal: 0, pull: 1, dress: null, pick: 0, laced: -9, spots: false, taken: false, try: -1, lit: 0, silk: null, jab: 0 };
    S.tools = ctx.save && ctx.core?.tools?.(ctx.save, order) || { motif: !S.tutorial, spool: !S.tutorial }; Object.assign(D, { on: false, foot: false, a: 0, yaw: 0, ph: 0, v: 0 }); tutor.begin(); inp.hold = false; inp.steer = 0; stage.root.visible = false; await Promise.all([stage.setScene('machine', { dur: 0 }), propsReady(PROPS)]); if (S !== my) return { acc: 0 };
    build(); stage.root.visible = false; frame(0); stage.scene.add(G); addEventListener('blur', lost); pins.reset(); Object.assign(W, { a: -LOOK.far, off: 0, yaw: 0, v: 0, tw: 0, foot: 0, gather: .4, fk: 0, sew: 0 });
    S.dress = dress || null; S.pick = Math.max(0, THREADS.findIndex((o) => o.id === dress?.thread) + 1); beads.clear(); rack.hide(S.pick);
    // швы собраны, пока резали; пришли сюда без раскроя — машинка уже в кадре, а ткань соберётся по кускам и въедет следом
    const s = plan({ dress, order, tutorial }); S.seams = s.seams; S.list = s.list; G.add(s.papers); S.order = s.list.map((_, i) => i); const c = ink() || toneFor(s.list[0].fab); mach.thread(c); live.mesh.material.color.set(c); S.loop = ctx.audio?.loop?.('machine') || null; S.loop?.set?.({ gain: 0, rate: .7 }); if (s.list.some((q) => (TOUCH[q.fab.family] || TOUCH.cotton).sew.silk)) { S.silk = ctx.audio?.loop?.('rustle') || null; S.silk?.set?.({ gain: 0 }); }
    ctx.garment.setThread?.(ink()); S.set = true; if (S.seams[0]) begin(0); return new Promise((r) => { S.resolve = r; });
  }
  /** Новый шов въезжает под поднятую лапку. */
  function begin(k) { ctx.ui?.part?.(S.turn, S.order.length); S.care = !!ctx.learn?.need?.('steer'); while (!S.seams[k]) grow(stock); const m = S.seams[k]; if (!m.group.parent) G.add(m.group); m.dye(ink()); if (m.st.n) m.fresh(); S.k = k; S.cur = m; S.st = m.st; S.n = 0; S.phase = 'in'; S.t0 = S.t; S.footTo = 0; S.tail = true; inp.steer = 0; m.group.visible = true; pins.lay(m, mach.cushion.userData.top); rack.dye(0, m.tone); mach.thread(m.thread); beads.lay(m); chalked(m); if (S.tutorial) m.gilded(LOOK.gold.first); swatch.clear(); gild(0); spools(); ctx.audio?.play('whoosh', { gain: .5, rate: .9 }); }

  /** Метки для пальца — тем же мелом, что линия на этой ткани. */
  const chalked = (m) => { mark.material.color.set(m.ink); for (const { material: { uniforms: u } } of [cue, nigh]) { u.uInk.value.set(m.ink); u.uRim.value.set(lum(m.ink) > .35 ? '#2c0f1e' : '#fff6e8'); } ray.dye(m.ink); };
  /** Цвет выбранной нитки; null — в тон. */
  const ink = () => THREADS[S.pick - 1]?.color ?? null;
  /** Катушки встречают у правого края: пять ниток и место для той, что в тон (она на машинке). Можно выбрать, можно сразу шить. Выходят перед каждым швом и после распарывания: нитка одна на всё платье, передумал — перекрасятся и готовые швы. */
  function spools() { if (S.bot || !S.tools.spool) return; S.spots = false; later(LOOK.spools.late, () => { if (!inp.hold) rack.come(); }); }
  /** Расставить: ряды по три, две и одна — ткань слева уходит вправо вниз, её край не задевают. */
  function stand() { const P = LOOK.spools, { w, h } = ctx.stage, d = Math.max(P.min, P.pitch * S.px / 1690), at = [[2, 0], [1, 0], [0, 0], [1, 1], [0, 1], [0, 2]], spots = at.slice(0, THREADS.length + 1).map(([c, q]) => (table(w - P.side - c * d, h * P.top + q * d * P.row) ? [hit.x, hit.z] : [.1, .1])); rack.place(spots, d / P.pitch * 1690 / S.px, S.pick); S.spots = true; }
  /** Какая катушка под пальцем, −1 — никакая. */
  function spoolAt(x, y) { if (!rack.open || !S.spots) return -1; let best = -1, d = LOOK.spools.hit * Math.max(1, ctx.stage.w / 390); for (let i = 0; i <= THREADS.length; i++) { if (i === S.pick) continue; rack.at(i, v); ctx.stage.project(v, scr); const q = Math.hypot(scr.x - x, (scr.y - y) * .86); if (q < d) { d = q; best = i; } } return best; }
  /** Тап по катушке: летит на штырь, прежняя — на своё место, нитка продевается. Цвет строчки меняется сразу: педаль можно жать, не дожидаясь. */
  function choose(i) {
    tutor.done('spool'); swatch.stay(LOOK.trial.stay);
    S.pick = i; if (S.dress) S.dress.thread = THREADS[i - 1]?.id ?? null; log('input', 'thread', S.dress?.thread || 'в тон'); rack.swap(i); S.laced = S.t; paint();
    ctx.garment.setThread?.(ink()); ctx.audio?.play('tap', { gain: .9 }); ctx.audio?.play('whoosh', { gain: .35, rate: 1.5 }); ctx.haptic?.('tick'); const my = S.laced; later(LOOK.lace.in, () => { if (S.laced !== my) return; ctx.audio?.play('pop', { gain: .55, rate: .9 }); ctx.audio?.play('lace', { gain: .9, n: 2 + i }); ctx.haptic?.('pop'); });
  }
  function paint() { for (const m of S.seams) m?.dye(ink()); mach.thread(S.cur.thread); later(LOOK.lace.dye, () => gild(0)); }
  /** Кадр: игла чуть левее центра и чуть выше середины, строчка за ней уходит влево-вверх мимо головы машинки. */
  function frame(dur) {
    const V = LOOK.view, { stage } = ctx, as = stage.w / stage.h, h = Math.max(V.h, V.w / as), w = h * as, d = h / 2 / Math.tan(V.fov * Math.PI / 360), ca = Math.cos(V.az), sa = Math.sin(V.az), ce = Math.cos(V.el), se = Math.sin(V.el), kx = (.5 - V.at[0]) * w, ky = (.5 - V.at[1]) * h;
    const tx = ca * kx + sa * se * ky, ty = -ce * ky, tz = -sa * kx + ca * se * ky; stage.rig.free(new THREE.Vector3(tx + sa * ce * d, ty + se * d, tz + ca * ce * d), new THREE.Vector3(tx, ty, tz), V.fov, dur); S.px = stage.h / h;
  }
  const table = (x, y) => ctx.stage.ray(x, y).ray.intersectPlane(plane, hit);

  /** Палец на катушке: проба — ряд стежков её цветом ложится у иглы. Можно вести по катушкам и сравнивать; −1 — палец ушёл, проба тает. mime — это показывает рука-подсказка: тише и без вибрации. */
  function tryOn(i, mime) {
    S.try = i; rack.hold(i); if (i < 0) { swatch.stay(0); return; } const c = THREADS[i - 1]?.color; swatch.show(c || S.cur.tone, !c); if (!mime) ctx.haptic?.('tick'); for (let k = 0; k < 4; k++) later(k * .055, () => { if (S.try === i || S.pick === i) ctx.audio?.play('stitch', { gain: (.34 - .05 * k) * (mime ? .6 : 1), rate: 1.35 + .09 * k }); });
  }
  /** Палец ушёл. gone — его забрала система: шов замирает на полустежке, катушка остаётся на своём месте. Последние стежки машинка кладёт сама, им палец не нужен. */
  function drop(gone) { const held = inp.hold; if (held && S) S.upAt = S.t; inp.hold = false; if (!S) return; { const st = S.st; if (held && !gone && S.phase === 'sew' && !S.bot && !st.done && st.n - st.from >= (st.to - st.from) * FEEL.sew.tail) st.auto = true; } S.finger = null; if (gone && S.phase === 'sew' && !S.st.auto) S.halt = true; if (S.taken) { S.taken = false; if (S.try >= 0) tryOn(-1); } }
  /** Окно потеряло фокус: отпускания может и не быть. Дальше слушаем только новое касание. */
  function lost() { drop(true); if (S) S.deaf = true; }
  function pointer(type, x, y, now, gone) {
    if (!S || S.bot) return; if (type === 'up') { const i = S.taken && !gone ? S.try : -1; gone ? lost() : drop(); if (i >= 0) choose(i); return; } if (type === 'down') S.deaf = false; else if (S.deaf) return; if (type === 'down' && !S.finger && (S.phase === 'in' || S.phase === 'sew')) S.taken = spoolAt(x, y) >= 0; if (type === 'down' && !S.taken && (S.phase === 'in' || itself())) faster(); if (S.taken) { const i = spoolAt(x, y); if (i !== S.try) tryOn(i); return; } S.finger = S.finger || { x, y, x0: x, x1: x }; S.finger.x = x; S.finger.y = y; if (S.phase !== 'sew' && S.phase !== 'in') return; const P = FEEL.sew.steerPx, f = S.finger;
    if (!inp.hold) { if (S.t - S.upAt > LOOK.again) inp.steer = level(S.st); f.x1 = x; f.x0 = x - inp.steer * P; inp.hold = true; S.halt = false; S.footTo = 1; S.held = 0; if (S.tools.spool && rack.open && tutor.on === 'spool') tutor.done('spool'); rack.go(); ctx.haptic?.('tick'); ctx.audio?.play('sew_on'); }
    const d = x - f.x0; if (d > P) f.x0 = x - P; else if (d < -P) f.x0 = x + P; inp.steer = clamp((x - f.x0) / P, -1, 1); if (table(x, y)) { S.tx = hit.x; S.tz = hit.z; } // руль «плавает»: за упором точка отсчёта идёт следом, обратный поворот мгновенный
  }

  /** Машинка занята сама: ткань едет, хвост строчки дошивается, шов распарывают. */
  const itself = () => S.phase === 'out' || S.phase === 'rip' || S.phase === 'sew' && !!S.st?.auto, faster = () => { S.fast = true; hasten(); };
  /** Руль, при котором мел входит под иглу прямо. Пока вести вбок не научились — ноль: пусть видно, что ткань поворачивает палец. */
  const level = (st) => (ctx.learn?.need?.('steer') ? 0 : turnAt(st, st.a)), turnAt = (st, a) => { const F = st.F; return clamp(-clamp(curvAt(st, a) * F.bend, -F.bendMax, F.bendMax) / F.yaw, -1, 1); };

  function update(dt, now = 0) {
    if (!S?.set) return; const t0 = performance.now(); if (S.bot && !S.paced) pace(); if (stock?.gen) { const wait = !S.cur, ms = wait ? LOOK.work.wait : (ctx.calm ? ctx.calm() : !S.finger) && !S.bot ? LOOK.work.calm : 0; do grow(stock); while (stock.gen && !(wait && S.seams[0]) && performance.now() - t0 < ms); if (wait && S.seams[0]) begin(0); } let left = Math.min(dt, .05) * S.warp * (S.fast ? LOOK.rush : 1); while (left > 1e-5 && S) { const h = Math.min(left, 1 / 40); left -= h; tick(h); }
    if (!S) return; tutor.update(now); draw(Math.min(dt, .05)); api.perf = { шов: +(performance.now() - t0).toFixed(2), сборка: +S.load.toFixed(0), кусок: +S.peak.toFixed(1) };
  }
  function tick(h) {
    S.t += h; for (let i = 0; i < S.queue.length; i++) if (S.t >= S.queue[i].t) { const q = S.queue.splice(i--, 1)[0]; q.fn(); if (!S) return; }
    if (!S.cur) return; const st = S.st; S.foot = damp(S.foot, D.foot ? 1 : S.footTo, 26, h); let a = st.a; if (!D.on && (D.a || D.yaw || D.off)) { D.off = Math.abs(D.off) < 2e-5 ? 0 : damp(D.off, 0, 45, h); D.a = D.a < 2e-5 ? 0 : damp(D.a, 0, 45, h); D.yaw = Math.abs(D.yaw) < 1e-3 ? 0 : damp(D.yaw, 0, 45, h); }
    if (S.phase === 'in') { const e = clamp((S.t - S.t0) / LOOK.in); a = -LOOK.far * (1 - ease.out3(e)); if (e >= 1 || (e > .8 && (inp.hold || S.bot))) { S.phase = 'sew'; S.fast = false; S.tail = false; S.idle = S.t; if (S.bot) S.footTo = 1; } }
    if (S.phase === 'sew') {
      const src = S.bot ? handsBot('good', st, h) : inp; eff.hold = src.hold && S.foot > .7; eff.steer = src.steer; const was = st.auto; if (S.halt && !S.bot) st.v = 0; else sewStep(st, eff, h * coax(st, h)); a = st.a; if (st.v > .01) S.idle = S.t; if (st.auto && !was) drop(); if (inp.hold && st.v > .05 && (S.held += h) >= LESSON.taught && S.held - h < LESSON.taught) tutor.done('hold');
      if (st.n > S.n) { S.n = st.n; stitched(st); } if (st.lit !== S.lit) { S.lit = st.lit; if (st.lit) { if (!S.bot) ctx.haptic?.('tick'); ctx.audio?.play('pin', { gain: .85, rate: 1.65 }); } } if (st.jab !== S.jab) { S.jab = st.jab; if (st.jab) met(st); } S.ph = D.on ? D.ph : st.ph; S.turns = st.n + S.cur.ghost; if (st.done) closed();
    } else if (S.phase === 'rip') a = unpick(st, h);
    else if (S.phase === 'verdict') { if (S.old === S.cur) a = away(S.cur); else { const u = clamp((S.t - S.t0) / S.pull); a = back(st, lerp(S.from, S.goal, S.from > st.L ? ease.out3(u) : ease.inOut3(u)), h, S.from > st.L ? 24 : 18); } S.ph = damp(S.ph, .5, 9, h); }
    else if (S.phase === 'out' && S.old === S.cur) { a = away(S.cur); if (S.cur.from < st.L) back(st, Math.min(st.L, a), h, 24); S.ph = damp(S.ph, .5, 9, h); }
    else if (S.phase !== 'in') S.ph = damp(S.ph, .5, 9, h);
    if (S.phase === 'in') S.ph = damp(S.ph, .5, 9, h);
    // форма ткани: складка перед лапкой растёт с ходом, заломы — от скорости поворота, палец прижимает
    a += D.a; const m = S.cur, yaw = st.yaw + D.yaw, v = Math.max(st.v, D.v), rho = yaw - m.theta(a), w = clamp((rho - S.rho) / h / 1.3, -1, 1); S.rho = rho; const T = m.touch, stiff = T.stiff || 0, tw = Math.min(1, Math.abs(w) * (1 + 1.6 * stiff)); W.tw = damp(W.tw, S.phase === 'in' ? 0 : tw, tw > W.tw ? lerp(9, 24, stiff) : lerp(3.2, 2.2, stiff), h); if (tw > .1) W.ts = damp(W.ts, Math.sign(w), 8, h);
    W.bl = T.billow ? damp(W.bl, T.billow * (S.phase === 'sew' ? .45 + .55 * st.v : .3), 3, h) : 0; S.turnV = Math.abs(w);
    { const Q = st.F, sew = S.phase === 'sew' && !st.auto, a1 = a + st.v * st.go * Q.rate * Q.stitch * (Q.hint || 0), ln = Q.hint && sew ? pullAt(st, a1, st.t + Q.hint) / (Q.nap || Q.breath) : 0; W.ln = damp(W.ln, ln, 14, h); W.fl += (Q.breath ? LOOK.omen.wv * W.ln : LOOK.omen.run * (.25 + .75 * st.v)) * h; }
    W.a = a; W.off = st.off + D.off; W.yaw = yaw; W.v = v; W.foot = S.foot; W.gather = damp(W.gather, S.phase === 'sew' ? .38 + .62 * v : .15, 7, h); W.push = feed(D.on ? D.ph : st.ph); { const on = inp.hold && !st.auto || D.foot; W.fk = damp(W.fk, on ? 1 : 0, on ? 16 : 9, h); } if (S.tx != null) { W.fx = damp(W.fx, S.tx, 24, h); W.fz = damp(W.fz, S.tz, 24, h); } W.sew = st.done ? st.L : st.a + D.a; m.cover = D.on ? st.a + D.a : swatch.color ? m.cover : 0; W.end = !st.done && st.to < st.N ? st.to * FEEL.sew.stitch : 9; W.t = S.t;
    if (S.old) S.old.gone += h; if (!S.spots && S.t > .05) stand(); rack.step(h);
  }
  /** Один стежок: звук, вибрация, серия; каждый четвёртый ровный — нота выше предыдущей и искра. Кривой — без золота и глуше. */
  function stitched(st) {
    const F = FEEL.sew, T = S.cur.touch, g = clamp(st.streak / (S.tutorial ? 2 : F.gold)), bad = stray(F, st.off); ctx.audio?.play('stitch', { gain: (.5 + .3 * st.v) * T.gain, rate: (.96 + .08 * (st.n & 1)) * (1 - .15 * bad) * T.rate }); if (!S.bot) ctx.haptic?.(T.buzz); S.cur.lay(st.n, Math.abs(st.off) < F.even ? g : 0); gild(g);
    if (st.streak && st.streak % F.chime === 0) { ctx.audio?.play('perfect', { n: st.streak / F.chime - 1, gain: .55 }); if (!S.bot) ctx.stage.fx?.sparkle?.(v.set(0, .006, -.006), { n: 5, color: '#ffc85a', size: .45, spread: .012, speed: .12, life: .55 }); }
  }
  /** Игла дошла до блёстки: с ходу — хруст, осколки и кривой стежок; отпустил на миг — мягко прошла в дырочку, блёстка пришита. */
  function met(st) {
    const i = Math.abs(st.jab), hard = st.jab > 0; beads.meet(S.cur, i, hard, S.t); if (hard) { ctx.audio?.play('snip', { gain: 1, rate: .62 }); ctx.audio?.play('pin', { gain: 1, rate: .7 }); if (!S.bot) ctx.haptic?.('pop'); ctx.stage.rig.nudge(.30); ctx.stage.fx?.sparkle?.(v.set(0, .008, 0), { n: 9, color: '#fff6df', size: .5, spread: .008, speed: .30, life: .40 }); }
    else { ctx.audio?.play('gem', { gain: .5, n: st.bead }); if (!S.bot) ctx.haptic?.('tick'); ctx.stage.fx?.sparkle?.(v.set(0, .007, 0), { n: 6, color: '#ffd98a', size: .42, spread: .010, speed: .10, life: .6 }); }
  }
  function popped(i, from) { ctx.audio?.play('pin', { gain: .8, rate: 1 + .05 * (i % 4) }); if (!S.bot) ctx.haptic?.('tick'); ctx.stage.fx?.sparkle?.(from, { n: 4, color: '#fff1cf', size: .28, spread: .010, speed: .10, life: .45 }); }
  /** Шов закончен: нитка обрезана, по строчке пробегает свет, ткань уезжает из-под лапки, въезжает следующая. */
  function closed() {
    const m = S.cur, st = S.st, more = S.turn + 1 < S.order.length, K = S.keep, back = !!K && st.acc < K.acc - 1e-6; if (!back) S.keep = null; S.phase = 'out'; drop(); m.spot(); log('event', 'sew.seam', m.id + ' acc=' + st.acc.toFixed(2)); ctx.audio?.play('sew_off'); S.footTo = 0;
    later(LOOK.snip, () => { S.cutAt = S.t; S.tail = true; ctx.audio?.play('snip', { rate: 1.15 }); if (back) { restore(m, K); return; } ctx.audio?.play(st.acc > .85 ? 'perfect' : 'pop', { n: 7 }); ctx.haptic?.('big'); m.shine = S.t; ctx.stage.rig.nudge(.2); });
    if (!more && !S.bot) later(LOOK.snip + LOOK.judge, () => (S.bot ? depart(m, finish) : judge(back ? KEPT.wait - LOOK.judge : 0))); else later(LOOK.snip + .22, () => depart(m, more ? null : finish)); if (more) later(LOOK.snip + .22 + LOOK.next, () => begin(S.order[++S.turn]));
  }
  /** Перешили хуже, чем было: стежки перебегают туда, где лежали, — остаётся прежний шов. */
  function restore(m, K) { S.keep = null; m.restore(K, S.t); beads.lay(m); gild(0); kept(ctx, 'seam'); }
  /** Ткань уезжает из-под лапки. */
  function depart(m, then, stay) { if (S.phase === 'verdict' && !stay) S.phase = 'out'; if (S.old && S.old !== m) S.old.group.visible = false; m.gone = 0; m.from = W.a; S.old = m; ctx.audio?.play('whoosh', { gain: .7 }); later(LOOK.out, () => { m.group.visible = false; if (S.old === m) S.old = null; then?.(); }); }
  /** Где сейчас уезжающая ткань. */
  const away = (m) => m.from + LOOK.far * 1.25 * (m.gone / LOOK.out) ** 2;
  /** Поставить ткань в точку a её же следа: увод и поворот — какие были, когда здесь шили. */
  function back(st, a, h, k) { const u = clamp(a / FEEL.sew.stitch, 0, st.N), i = Math.floor(u), f = u - i; st.off = damp(st.off, lerp(st.hits[i], st.hits[i + 1], f), 40, h); st.yaw = damp(st.yaw, lerp(st.heads[i], st.heads[i + 1], f), k, h); return a; }
  const grade = (s = S) => { let q = 0, l = 0; const all = s.list.map((x) => x.st); for (const st of all) if (st.done) { q += st.acc * st.L; l += st.L; } return { acc: l ? clamp(q / l) : 0, line: handTrace(all) }; };
  /** Место w на общем следе: доли 0..1 — окну итога, чтобы показать его и там. */
  function span(w) { let at = 0, all = 0; S.seams.forEach((m, i) => { if (i < w.k) at += m.L; all += m.L; }); const C = FEEL.sew.stitch; return [(at + w.n0 * C) / all, (at + w.n1 * C) / all]; }
  /** Шов готов: на экране итог, под ним — худшее место, подсвеченное и поданное к игроку. Оно на другом шве — этот уезжает, тот возвращается из-под машинки. Дальше — ткань уезжает; переделать — распарываем только это место. wait — остался прежний шов: окно ждёт, пока прочтут слово об этом. */
  async function judge(wait = 0) {
    const my = S, g = grade(), C = FEEL.sew.stitch, low = (ctx.core?.handsGrade?.('seam', g.acc)?.word ?? 2) < 2, w = S.worst = low ? sewWorst(S.seams.map((m) => m.st)) : null, m = w && S.seams[w.k], goal = w && w.n0 * C - LOOK.redo.lead; S.phase = 'verdict'; S.fast = false; S.after = null; S.swap = false; show(S.st.a, S.st.a - LOOK.show, LOOK.pull);
    if (w) { m.spot(w.n0, w.n1); if (m === S.cur) show(S.st.a, Math.min(S.st.a - LOOK.show, goal), LOOK.pull * lerp(1, 1.4, clamp((S.st.a - goal - LOOK.show) / .15))); else { S.swap = true; depart(S.cur, null, true); later(LOOK.redo.wait, () => { take(w.k); show(m.st.L + LOOK.far, goal, LOOK.redo.back); S.swap = false; S.after?.(); }); } }
    if (wait) await new Promise((r) => { my.skip = r; later(wait, r); }); const a = S !== my || S.bot ? 'next' : await verdict(ctx, 'seam', { ...g, skip: (f) => { my.skip = f; }, fabric: (m || S.cur).fabric, old: (m || S.cur).old, thread: ink(), worst: w && span(w), kept: wait > 0 }); if (S !== my) return; S.skip = null; const act = () => { if (a === 'redo' && w) rip(); else { S.cur.spot(); depart(S.cur, finish); } }; if (S.swap) S.after = act; else act();
  }
  /** Ткань под итогом едет от места a до места b. */
  function show(a, b, time) { S.t0 = S.t; S.from = a; S.goal = b; S.pull = time; }
  /** Прошитый шов снова под лапкой. */
  function take(k) { const m = S.seams[k]; S.k = k; S.cur = m; S.st = m.st; m.gone = 0; m.group.visible = true; mach.thread(m.thread); chalked(m); beads.lay(m); gild(0); ctx.audio?.play('whoosh', { gain: .5, rate: 1.2 }); }
  function finish() { const r = S.resolve, g = grade(); S.phase = 'done'; S.resolve = null; ctx.garment.setState?.('sewn', { dur: .9 }); r?.(g); } // сшито: булавки и мел с платья ушли
  function rip() {
    const m = S.cur, w = S.worst, C = FEEL.sew.stitch, a = w.n1 * C; S.keep = m.keep(); log('event', 'sew.redo', m.id + ' ' + w.n0 + '–' + w.n1); S.order = [w.k]; S.turn = 0; S.paced = false; S.phase = 'rip'; S.t0 = S.t; S.rip = { a, b: w.n0 * C, k: w.n1, c: 0, show: a - W.a, time: LOOK.rip.time * lerp(.55, 1, (w.n1 - w.n0) / m.st.N) }; S.yarn = { off: 9e9 }; S.footTo = 0; S.tail = true; S.cutAt = S.t; m.shine = -9; gild(0); yarn.mesh.material.color.set(m.thread); m.st.done = false; m.st.from = w.n0; m.st.to = w.n1; m.late = 0; pins.back(m, S.rip.b, a); beads.back(m, w.n0, w.n1); S.jab = 0;
    ctx.audio?.play('snip', { gain: .8, rate: 1.1 }); ctx.haptic?.('snip');
  }
  /** Распарываем: ткань едет назад тем же путём, стежки участка отпускают один за другим, булавки прыгают обратно. Нить вылетела — можно шить снова. */
  function unpick(st, h) {
    const R = LOOK.rip, Q = S.rip, C = FEEL.sew.stitch, u = clamp((S.t - S.t0) / Q.time), a = lerp(Q.a, Q.b, u ** R.pow), i = Math.max(st.from, Math.min(st.to, Math.floor(a / C + .001))), to = back(st, a - Q.show * (1 - ease.inOut3(u)), h, 30); st.a = a; st.n = i; S.turns = a / C; S.ph = damp(S.ph, .5, 12, h);
    if (Q.k - i >= R.every) { Q.k = i; ctx.audio?.play('stitch', { gain: .36, rate: lerp(1.15, 1.95, u) }); if (Q.c++ % 3 === 0) ctx.haptic?.('tick'); }
    if (u >= 1) { S.yarn.off = S.t; S.cur.fresh(st.from, st.to); S.n = S.turns = st.n; S.phase = 'sew'; S.fast = false; S.tail = false; S.idle = S.t; inp.steer = 0; if (S.bot) S.footTo = 1; spools(); ctx.audio?.play('whoosh', { gain: .6, rate: 1.35 }); ctx.audio?.play('pop', { gain: .8, rate: 1.1 }); ctx.haptic?.('pop'); ctx.stage.rig.nudge(.15); if (S.finger) pointer('down', S.finger.x, S.finger.y); return st.a; } return to;
  }

  const tmp = { x: 0, y: 0, z: 0 }; function surfaceAt(m, p, q, lat, s, out = tmp) { return m.point(p, q, lat, s, out); }
  /** Картинка кадра: машинка, ткань, нить, метка. */
  function draw(dt) {
    const st = S.st, m = S.cur; if (!m) { mach.pose(S.ph, 0, S.foot, 0, 0); thread(null, null); return; } mach.pose(S.ph, S.turns, S.foot, W.v, S.phase === 'sew' ? feed(S.ph) : 0); mach.body.position.y = W.v * .00012 * Math.sin(S.ph * TAU);
    if (S.old && S.old !== m) S.old.update(W, away(S.old), S.t, false); m.update(W, W.a, S.t, true); if (inp.hold || st.n) swatch.stay(0); swatch.step(dt * S.warp, m, st);
    pins.step(dt * S.warp, m, W, S.phase === 'sew' && !D.a || S.phase === 'out', popped, surfaceAt); beads.step(dt * S.warp, m, st, S.t, surfaceAt); thread(m, st); pulled(m, st); S.loop?.set?.({ gain: .55 * W.v * lerp(1, 1.12, st.go - 1), rate: FEEL.sew.rate / 8 * lerp(.45, 1, W.v) * lerp(1, .72, S.cue) * lerp(1, st.go, .62) * m.touch.hum }); S.silk?.set?.({ gain: S.phase === 'sew' && m.touch.silk ? m.touch.silk * clamp(S.turnV * 1.1 + st.v * .25) : 0, rate: 1 }); pins.sync();
    S.sign = S.phase === 'sew' && !inp.hold && !S.bot && st.v < .02 && !st.auto ? damp(S.sign, ctx.coach?.on ? 0 : 1, ctx.coach?.on ? 14 : 7, dt) : 0; const k = S.sign * smooth(.05, .40, S.t - S.idle), on = S.phase === 'sew' && inp.hold && !S.bot && !st.auto && !!S.finger; S.base = damp(S.base, on ? 1 : 0, on ? 8 : 24, dt); mark.visible = Math.max(k, S.base) > .01;
    // палец лежит — кружок остаётся там, где руль стоит прямо: видно, насколько увёл и куда вернуть
    if (mark.visible && (on || S.base > k)) { const f = S.finger; if (f && table(f.x0, f.y)) mark.position.set(hit.x, .013, hit.z); mark.material.opacity = S.base * LOOK.mark.held * (1 - .7 * S.cue); mark.scale.setScalar(1); } else if (mark.visible) { if (table(ctx.stage.w * LOOK.mark.at[0], ctx.stage.h * LOOK.mark.at[1])) mark.position.set(hit.x + .0055 * Math.sin(S.t * 2.6), .013, hit.z); mark.material.opacity = k * (.80 + .2 * Math.sin(S.t * 3.1)); mark.scale.setScalar(1 + .035 * Math.sin(S.t * 3.1)); }
    cue.visible = S.cue > .02 && !!S.finger; if (cue.visible) { const Q = LESSON.cue, f = S.finger; if (table(f.x + S.way * Q.gap * wide(1), f.y - Q.up)) cue.position.set(hit.x, .0135, hit.z); cue.scale.x = S.way; cue.material.uniforms.uK.value = S.cue; cue.material.uniforms.uT.value = S.t; }
    // впереди иглы: мел золотой на столько, на сколько ход верен; где строчка сойдёт — красный пунктир, и от мела к ней бегут уголки: туда и вести
    { const R = LOOK.ray, on = S.phase === 'sew' && inp.hold && !st.auto && !S.halt && !S.bot; if (!on) S.veer = 0; else if ((S.beat = !S.beat)) S.veer = ray.foresee(st, inp.steer); const far = on ? Math.abs(S.veer) : 0, run = on ? ray.run : 0, was = S.fair, fair = smooth(...R.fair, run); S.gild = damp(S.gild, run, run > S.gild ? R.in : R.out, dt); S.fair = damp(S.fair, fair, fair > S.fair ? R.in : R.out, dt); if (D.lead) m.lead(st.a + D.a + LESSON.gold, D.lead); else m.lead(st.a + S.gild, S.fair); S.miss = damp(S.miss, smooth(...R.bad, far), on ? 11 : 20, dt); ray.show(m, on, S.miss); if (far > R.bad[0]) S.lean = Math.sign(S.veer);
      if (on && S.fair < .3 && st.v > .3) S.astray += dt; else if (!on) S.astray = 0; if (S.fair > .7 && was <= .7) { if (S.astray > R.catch) { ctx.audio?.play('gem', { gain: .34, n: 3 }); ctx.haptic?.('tick'); } S.astray = 0; } }
    const nk = Math.max(S.cue, S.miss); if ((nigh.visible = nk > .02)) { const w = S.cue > S.miss ? S.way : S.lean, [dx, dy, z] = LESSON.cue.near, [x, y] = needleAt(), r = wide(1); if (table(x - w * dx * r, y + dy * r)) nigh.position.set(hit.x, .0135, hit.z); nigh.scale.set(w * z, 1, z); const u = nigh.material.uniforms; u.uK.value = nk; u.uT.value = S.t; }
  }
  /** Нить: катушка → направитель → регулятор → рычаг → иглодержатель → ушко → последний прокол. */
  function thread(m, st) {
    const T = live, q = mach.state, e = mach.exit, g = mach.guide, d = mach.dial, cut = S.t - S.cutAt; T.begin(); T.line(e.x, e.y + .004 * Math.sin(S.turns * .7), e.z, g.x, g.y, g.z, 7, .0030); T.line(g.x, g.y, g.z, d.x - .0050, d.y + .0040, d.z, 5, 0); T.line(d.x - .0050, d.y + .0040, d.z, q.lever.x, q.lever.y, q.lever.z, 8, .0010 + .0100 * smooth(.012, -.012, q.lever.y - MACHINE.lever.y));
    const y1 = q.tip + .0385; T.line(q.lever.x, q.lever.y, q.lever.z, .0012, .0625, .0262, 7, 0); T.line(.0012, .0625, .0262, .0012, y1, .0052, 6, 0); T.line(.0012, y1, .0052, q.eye.x, q.eye.y, q.eye.z + .0004, 5, 0);
    if (S.tail) { const k = Math.exp(-Math.max(0, cut) * 7); T.line(q.eye.x, q.eye.y, q.eye.z, -.0055 * (1 - k), Math.max(.0046, q.eye.y - .013) + .005 * k, -.015, 6, .0022); } else { const h = m.hole(st.done ? st.to : st.n + m.ghost); T.line(q.eye.x, q.eye.y, q.eye.z, h.x, h.y, h.z, 6, S.phase === 'in' ? .001 : .0012 * (1 - st.v)); } T.end();
    const Q = LOOK.lace, u = S.t - S.laced, f = u > Q.in + Q.run || (inp.hold && u > Q.dye) ? 1 : u < Q.dye ? 1 - clamp(u / Q.out) : smooth(0, 1, (u - Q.in) / Q.run); if (f < 1) T.mesh.geometry.setDrawRange(0, Math.floor(Math.max(0, T.k - 1) * f) * T.ring * 6); // продеваем: нить бежит от катушки к ушку
  }

  /** Выдернутая нить: пока шов распарывается, её вытягивают из прокола вверх и к игроку; потом хвост вылетает следом за край. */
  function pulled(m, st) {
    const Y = S.yarn, R = LOOK.rip, w = Y ? clamp((S.t - Y.off) / R.fly) : 1; yarn.mesh.visible = w < 1; if (w >= 1) { S.yarn = null; return; }
    if (!table(ctx.stage.w * (LOOK.mark.at[0] - .12), ctx.stage.h * LOOK.mark.at[1])) return; const len = S.rip.a - (w > 0 ? S.rip.b : st.a), g = 1 - Math.exp(-len / .085), q = m.hole(st.n), e = w * w, tx = hit.x - .22 * w * w, ty = .050 + .10 * w, tz = hit.z + .30 * w * w; // конец: к пальцу, потом за нижний край
    const ax = lerp(q.x, tx, e), ay = lerp(q.y, ty, e), az = lerp(q.z, tz, e), bx = lerp(q.x, tx, g), by = lerp(q.y, ty, g), bz = lerp(q.z, tz, g), l = Math.hypot(bx - ax, bz - az) || 1, sx = (bz - az) / l, sz = -(bx - ax) / l, T0 = yarn, P = T0.pts, A = R.wave * g * (1 - .6 * w), k = len / .021 * TAU;
    for (let i = 0; i < R.pts; i++) { const t = i / (R.pts - 1), env = Math.sin(Math.PI * Math.min(1, t * 1.06)) , o = A * env * Math.sin(t * 9.4 - S.t * 13) + R.crimp * Math.sin(t * k) * Math.min(1, t * 9), j = i * 3; P[j] = lerp(ax, bx, t) + sx * o; P[j + 1] = lerp(ay, by, t) + R.rise * g * env + R.crimp * .7 * Math.cos(t * k) * t; P[j + 2] = lerp(az, bz, t) + sz * o; } T0.k = R.pts; T0.end();
  }

  function auto() { if (!S) return; tutor.stop(true); S.bot = true; drop(); if (S.phase === 'verdict') { ctx.ui?.verdict?.(null); S.skip?.(); } rack.go(); if (S.phase === 'sew') S.footTo = 1; }
  function pace() { S.paced = true; let t = 0; for (const i of S.order.slice(S.turn)) { const q = S.list[i].st; t += sewTime(q, S.phase === 'rip' ? S.worst.n0 * FEEL.sew.stitch : q.a) + .6 + LOOK.in + LOOK.snip + LOOK.next + q.beads.length * .4; } S.warp = Math.max(1, t / LOOK.auto); }
  function leave(quiet) { if (!S) return; tutor.stop(); const s = S; S = null; inp.hold = false; removeEventListener('blur', lost); s.loop?.stop?.(); s.silk?.stop?.(); rack?.hide(); beads?.clear(); swatch?.clear(); if (cue) cue.visible = nigh.visible = ray.mesh.visible = false; if (s.phase === 'verdict') ctx.ui?.verdict?.(null); if (s.keep && !(s.st.done && s.st.acc >= s.keep.acc)) sewBack(s.st, s.keep); /* вышли посреди переделки — в счёт идёт прежний шов */ if (s.set) toss(); G.removeFromParent(); if (!quiet) ctx.stage.root.visible = true; s.resolve?.(grade(s)); }
  // ── уроки: рука жмёт педаль, ведёт вбок, берёт катушку. Показ ничего не шьёт: ткань подалась, стежки легли — и всё вернулось ──
  const wide = (r) => r * clamp(ctx.stage.w / 390, .85, 1.4), markAt = () => [ctx.stage.w * LOOK.mark.at[0], ctx.stage.h * LOOK.mark.at[1]], needleAt = () => { ctx.stage.project(v.set(0, .003, 0), scr); return [scr.x, scr.y]; };
  /** Вести ещё не научились — машинка ждёт руку, пока та не пройдёт изгиб и не вернётся. Прогноз тот же, что у золота и уголков: строчка вот-вот сойдёт — ход падает, пока палец не довернёт или не вернёт. Держит и не ведёт — ждём недолго и шьём как есть. → во сколько раз медленнее */
  function coax(st, h) {
    const Q = LESSON.bend, f = S.finger; let on = 0; if (!S.bot && inp.hold && !st.auto && f) {
      if (ctx.learn?.need?.('steer')) { if (S.bend && st.a > S.bend.to) { const ok = S.steered > Q.taught, quiet = ctx.coach?.id !== 'steer'; S.bend = null; S.steered = 0; if (ok) { tutor.done('steer'); if (quiet) { ctx.audio?.play('perfect', { n: 3, gain: .6 }); ctx.haptic?.('pop'); ctx.stage.fx?.sparkle?.(v.set(0, .006, 0), { n: 12, color: '#ffc85a', size: .6, spread: .014, speed: .18, life: .7 }); } } }
        S.bend ||= S.cur.bends.find((b) => st.a > b.from - Q.early && st.a < b.to) || null; if (S.bend && (f.x - f.x1) / FEEL.sew.steerPx * S.bend.way > Q.enough) S.steered += h; }
      if (S.care) { const far = Math.abs(S.veer); S.drift = damp(S.drift, (f.x - S.fx) * Math.sign(S.veer) / h, 5, h); if (far < Q.late[0]) { S.cued = 0; if (!ctx.learn.need('steer')) S.care = false; /* изгиб прошли, руку вернули — дальше сам */ } else if (S.cued < Q.wait) { on = smooth(...Q.late, far); if (!S.cued) ctx.haptic?.('tick'); if (S.drift < Q.idle) S.cued += h * on; S.way = Math.sign(S.veer); } }
    } S.fx = f ? f.x : 0; S.cue = damp(S.cue, on, on > S.cue ? 13 : 20, h); return lerp(1, Q.slow, S.cue);
  }
  /** Живой показ: k — доля показа, n — стежков, turn — ткань доворачивают следом за рукой, (x, y) — её палец. */
  function mime(k, phase, n, turn, x, y) {
    const m = S?.cur, st = S?.st, C = FEEL.sew.stitch; if (!m || S.phase !== 'sew' || st.done || phase === 'stop' || phase === 'out' && !k) return hush(); n = Math.min(n, st.to - st.n - 2); if (phase === 'in' || phase === 'grab' || n < 1) return; const home = (q) => st.off * (Math.exp(-st.F.center * q * C) - 1); // игла мимо мела — ткань сама подводит её обратно
    if (table(x, y)) { S.tx = hit.x; S.tz = hit.z; } D.on = true; D.foot = phase !== 'out' || k > .35; D.v = phase === 'move' ? .35 : 0; if (phase === 'out') { D.ph = .5 * smooth(1, .8, k) * smooth(0, .2, k); D.a = n * C * k; D.off = home(n * k); D.lead = turn ? smooth(.5, 1, k) : 0; D.yaw = turn ? -st.yaw * k : 0; m.show(Math.max(0, Math.ceil(n * k - .02))); return; }
    const q = phase === 'let' ? n : clamp((k - LESSON.dip) / (1 - LESSON.dip)) * n, i = Math.min(n, Math.floor(q + 1e-6)); if (i > m.ghost) ctx.audio?.play('stitch', { gain: .30 * m.touch.gain, rate: (.96 + .08 * (i & 1)) * m.touch.rate }); m.show(i); D.ph = q - i; D.a = (i + feed(D.ph)) * C; D.off = home(i + feed(D.ph)); D.lead = turn ? smooth(.04, .24, k) : 0; D.yaw = turn ? -st.yaw * smooth(0, .3, k) : 0;
  }
  function hush() { D.on = D.foot = false; D.v = D.ph = D.lead = 0; S?.cur?.show(0); }
  /** Светлое: от строчки, что выходит из-под лапки, до пальца. */
  const seam = () => { const [x, y] = needleAt(), r = wide(1); return { path: [[x - 34 * r, y - 44 * r], [x, y], markAt()], r: LESSON.r * r }; };
  /** Мел впереди иглы: словам на него нельзя. */
  const chalk = () => { const m = S?.cur, out = [], r = 9 * wide(1); if (m) for (let a = S.st.a + .015; a < Math.min(m.L, S.st.a + .13); a += .022) { m.line(a, ln); m.point(ln.p, ln.q, 0, a, scr); ctx.stage.project(v.set(scr.x, scr.y, scr.z), scr); if (scr.y < ctx.stage.h) out.push({ x: scr.x - r, y: scr.y - r, w: r * 2, h: r * 2 }); } return out; }, ln = { p: 0, q: 0, t: 0 };
  /** Какой ход пальца отсюда ляжет на мел, px (+ вправо, 0 — просто держать): примеряем по правилам каждый и берём лучший. Рука показывает только то, что сработает. */
  const aim = () => { const st = S.st, lv = level(st), q = S.aimed; if (q.st === st && q.a === st.a && q.lv === lv) return q.d; let best = 9, d = 0; for (const x of LESSON.tries) { const c = ray.trial(st, lv, x) + Math.abs(x) * 1e-4; if (c < best) { best = c; d = x; } } S.aimed = { st, a: st.a, lv, d }; return d; };
  const aside = () => { const [x, y] = markAt(); return [[x, y], [x + aim() * wide(1), y]]; }, both = () => (S ? [seam(), { path: aside(), r: wide(LESSON.r) }] : []);
  /** Держи и веди: нажала — и сразу повела, ткань поворачивается, строчка ложится по дуге. */
  const leading = { id: 'hold', hand: 'steer', avoid: chalk, text: LESSON.say.hold, time: { move: LESSON.hold[1] }, path: () => (S ? aside() : null), light: both, live: (k, phase, x, y) => mime(k, phase, LESSON.hold[0], true, x, y) };
  /** Впереди только прямая: держи. */
  const holding = { ...leading, hand: 'hold', path: () => (S ? [markAt()] : null), light: () => [seam()], live: (k, phase, x, y) => mime(k, phase, LESSON.steer[0], false, x, y) };
  /** Держал, а не повёл: отсюда — вбок. */
  const steering = { ...leading, id: 'steer', text: LESSON.say.steer, time: { move: LESSON.steer[1] }, live: (k, phase, x, y) => mime(k, phase, LESSON.steer[0], true, x, y) };
  /** Катушка, на которой рука показывает: из ближних рядов та, чей цвет дальше всего от ткани. */
  const lure = () => { const f = lum(S.list[0].fab.color); let best = 0, d = -1; for (const i of [3, 4, 5]) { const q = Math.abs(lum(THREADS[i - 1].color) - f); if (i !== S.pick && q > d) { d = q; best = i; } } return best; }, spoolPx = (i) => { rack.at(i, v); ctx.stage.project(v, scr); return [scr.x, scr.y]; };
  const threading = { id: 'spool', hand: 'tap', text: LESSON.say.spool, time: { let: LESSON.stay }, path: () => (S?.lure ? [spoolPx(S.lure)] : null), avoid() { if (!S) return []; const [x, y] = needleAt(), r = wide(1); return [{ x: x - 34 * r, y, w: 130 * r, h: 210 * r }, ...chalk()]; }, light() { if (!S) return []; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let i = 0; i <= THREADS.length; i++) if (i !== S.pick) { const [x, y] = spoolPx(i); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } const r = wide(27), [nx, ny] = needleAt(); return [{ x: x0 - r, y: y0 - r, w: x1 - x0 + r * 2, h: y1 - y0 + r * 2, r }, { path: [[nx, ny], [nx, ny + wide(74)]], r: wide(44) }]; },
    live(k, phase) { if (!S) return; if (phase === 'stop' || phase === 'out' && k < .5) { if (S.try === S.lure) tryOn(-1, true); } else if ((phase === 'move' || phase === 'let') && S.try !== S.lure) tryOn(S.lure, true); } };
  /** Что показать сейчас. undefined — ткань едет сама или палец занят делом. */
  const tutor = createTutor(ctx, () => {
    if (!S?.set || S.bot || S.phase === 'verdict' || S.phase === 'done') return null; const st = S.st; if (S.phase !== 'sew' || inp.hold || S.taken || st.auto || st.v > .01) return undefined;
    if (S.tools.spool && rack.open && !st.n && ctx.learn?.need?.('spool')) { S.lure ||= lure(); return S.spots && S.t - S.t0 > 1 ? threading : undefined; }
    return !aim() ? holding : ctx.learn?.need?.('hold') || !ctx.learn?.need?.('steer') ? leading : steering;
  }, () => S && [S.phase, S.k, S.pick, Math.floor((S.st?.n || 0) / 5)].join());      // ещё пять стежков, другая нить, следующий шов — дело идёт
  const api = { enter, pointer, update, auto, leave, spoolAt, perf: {}, /** Идёт само: в углу ▸▸. */ get scene() { return !!S?.cur && !S.bot && (S.phase === 'out' || S.phase === 'rip'); }, /** Торопили, пока машинка ещё закрыта. */ hasten() { if (S && !S.bot && (!S.cur || S.phase === 'in')) faster(); }, state: () => (S ? { phase: S.phase, seam: S.k, s: S.st && +S.st.s.toFixed(3), acc: S.st && +S.st.acc.toFixed(3), off: S.st && +(S.st.off * 1000).toFixed(2), v: S.st && +S.st.v.toFixed(2), ph: +S.ph.toFixed(2), n: S.n, streak: S.st?.streak, hold: inp.hold, steer: +inp.steer.toFixed(2), auto: S.st?.auto, px: S.px, trial: swatch?.color || null } : null), get _S() { return S; }, W };
  return api;
}

// ───────────────────────────── ткань под иглой ─────────────────────────────

/** Дыхание шифона: тихая рябь, а перед тем как потянуть — волны бегут в ту сторону. */
const breeze = (x, z, w) => { const O = LOOK.omen, a = Math.abs(w.ln); return (.5 + .5 * Math.sin(x * 26 + z * 58 - w.t * 3.2)) * (1 - .6 * a) + O.wind * a * (.5 + .5 * Math.sin((x - w.fl) * O.wk + z * 30)); };
/** Высота ткани в точке мира (x, z). wv — волна ткани здесь, lat — увод от шва (дальше рядов — 1 + расстояние до него), s — путь по шву; l — увод от самой строчки, g — насколько она тут крива. */
function heightAt(x, z, wv, lat, s, w, l = lat, g = 0) {
  const Y = LOOK.cloth.y, r = Math.sqrt(x * x + z * z), D = LOOK.fold; let h = Y + wv * smooth(.026, .105, r);
  if (x > -.07 && x < .07 && z > .004 && z < .10) { const gx = x / D.x, g1 = (z - D.z + .0034 * w.push) / D.w, g2 = (z - D.z - .025) / .015; h += (D.amp * Math.exp(-g1 * g1) + D.amp * .50 * w.v * Math.exp(-g2 * g2)) * Math.exp(-gx * gx) * w.gather; }
  if (w.bl) h += w.bl * breeze(x, z, w) * smooth(.026, .095, r) * lerp(.22, 1, smooth(.006, .040, lat < .5 ? Math.abs(lat) : lat - 1)); // шифон дышит; у строчки тише
  if (w.tw > .02 && r > .02 && r < .30) { const p = Math.atan2(x, z); h += w.tw * .0068 * (.5 + .5 * Math.sin(p * 7 + r * 38 * w.ts)) * smooth(.020, .055, r) * Math.exp(-r / .10); }
  if (w.fk > .01) { const F = LOOK.finger, fx = x - w.fx, fz = z - w.fz, d = Math.sqrt(fx * fx + fz * fz); if (d < .105) { const e = Math.exp(-d * d / (2 * F.r * F.r)), b = (d - F.rim) / .0150; h = lerp(h, Y - .0006, w.fk * e) + w.fk * F.amp * Math.exp(-b * b); } }
  if (x > .07 && z > .01 && z < .09) { const C = MACHINE.cushion, dx = x - C.x, dz = z - C.z, d = Math.sqrt(dx * dx + dz * dz); if (d < .040) h = Math.max(h, .0265 * smooth(.039, .017, d)); } // резко повернул — ткань наползает на игольницу, а не проходит сквозь неё
  if (z > -.024 && z < .030 && x > -.016 && x < .016) h = lerp(h, Y, smooth(.0155, .0085, Math.abs(x)) * smooth(-.024, -.013, z) * smooth(.030, .0205, z) * w.foot);
  if (lat < .02 && lat > -.02 && (s < w.sew || s > w.end)) { const e = Math.exp(-l * l / 1.1e-5); h += ((.0013 * Math.sin(s * 310 + l * 60) + g * LOOK.bend.pucker * Math.sin(s * 185 + l * 34 + 1)) * (1 - e) * Math.exp(-l * l / (9e-5 + 1.5e-4 * g)) - .0009 * e) * (s > w.end ? smooth(0, .02, s - w.end) : smooth(0, .02, w.sew - s)); } // бороздка под нитью и сборка рядом; кривое место стягивает ткань
  return h;
}

/** Какие швы шьём. У переделки — заменённой части: у юбки бок и подол, у лифа оба рельефа, у рукавов оба оката (второй — зеркальный); на подол — он один. */
function seamsOf(all, R) {
  if (!R) return all.slice(0, LOOK.seams); const by = (id) => all.find((s) => s.id === id), twin = (s) => [s, { ...s, curv: s.curv.map((k) => -k) }];
  return R.hem ? [by('hem')] : R.part === 'skirt' ? [by('skirt'), by('hem')] : twin(by(R.part === 'bodice' ? 'princess' : 'armhole'));
}
/** Один шов: ткань по его изгибам, мел, стежки. st — правила шва; old — ткань бабушкина; low — чем лежит нижний слой, если он из другой ткани, worn — тоже бабушкиной. Материал ткани — координаты (p, q): q вдоль шва к игроку, p вправо. По кускам; бросили на полпути — ткань за собой убирает. */
function* buildSeam(q, M) { const mats = []; let made = null; try { made = yield* seamCloth(q, M, mats); return made; } finally { if (!made) for (const m of mats) { m.dispose(); m.userData.depth?.dispose?.(); } } }
function* seamCloth({ seam, id, fab, seed, st, o: { old = false, low: rest = null, worn = false } }, M, mats) {
  const L0 = LOOK.cloth, L = st.L, ds = L0.step, i0 = -Math.round(L0.head / ds), n = Math.round((L + L0.tail) / ds) - i0 + 1, s0 = i0 * ds, th = new Float32Array(n), cp = new Float32Array(n), cq = new Float32Array(n), group = new THREE.Group(), tone = toneFor(fab), touch = (TOUCH[fab.family] || TOUCH.cotton).sew, soft = !!touch.billow;
  { const z = -i0; for (let i = z + 1; i < n; i++) { const k = (i - .5 - z) * ds; th[i] = th[i - 1] + (k < L ? curvAt(st, k) : 0) * ds; const m = (th[i] + th[i - 1]) / 2; cp[i] = cp[i - 1] + Math.sin(m) * ds; cq[i] = cq[i - 1] + Math.cos(m) * ds; } for (let i = z - 1; i >= 0; i--) { th[i] = 0; cp[i] = 0; cq[i] = cq[i + 1] - ds; } }
  const at = (f, s) => { const u = clamp((s - s0) / ds, 0, n - 1.001), i = Math.floor(u); return f[i] + (f[i + 1] - f[i]) * (u - i); }, theta = (s) => at(th, s), end = s0 + (n - 1) * ds;
  /** Точка линии шва и продолжение за концами. */
  const line = (s, o) => { const q = clamp(s, s0, end), t = theta(q), d = s - q; o.p = at(cp, q) + Math.sin(t) * d; o.q = at(cq, q) + Math.cos(t) * d; o.t = t; return o; }, lo = { p: 0, q: 0, t: 0 };
  // ── раскрой куска: справа припуск вдоль шва, слева плавный край
  const loop = { x: [], y: [], n: 0 }, put = (p, q) => { loop.x.push(p); loop.y.push(-q); loop.n++; }, run = (a, b, c, d) => { const m = Math.max(1, Math.round(Math.hypot(c - a, d - b) / L0.cell)); for (let i = 1; i < m; i++) put(lerp(a, c, i / m), lerp(b, d, i / m)); }; let pl = 1e9; for (let i = 0; i < n; i++) pl = Math.min(pl, cp[i]); pl -= L0.left;
  for (let i = 0; i < n; i++) put(cp[i] + Math.cos(th[i]) * L0.right, cq[i] - Math.sin(th[i]) * L0.right); const ex = loop.x[n - 1], ey = -loop.y[n - 1], bx = loop.x[0], by = -loop.y[0], side = [[pl + .012, ey - .004], [pl - .004, lerp(by, ey, .66)], [pl + .004, lerp(by, ey, .33)], [pl + .010, by + .004]]; { const c = Math.cos(th[n - 1]), t = Math.sin(th[n - 1]), a = [cp[n - 1] - c * .024, cq[n - 1] + t * .024]; run(ex, ey, ...a); put(...a); side[0][1] = Math.min(ey - .004, a[1] - .002); side[0][0] = Math.min(side[0][0], a[0] - .02); run(...a, ...side[0]); put(...side[0]); }
  { const c = new THREE.CatmullRomCurve3(side.map(([a, b]) => new THREE.Vector3(a, b, 0))), m = Math.round(c.getLength() / L0.cell); for (let i = 1; i <= m; i++) { const q = c.getPointAt(i / m); put(q.x, q.y); } } run(...side[3], cp[0] - .024, cq[0]); put(cp[0] - .024, cq[0]); run(cp[0] - .024, cq[0], bx, by);
  const R = LOOK.rows, rows = R.map((lat) => { const o = { x: new Float32Array(n - 2), y: new Float32Array(n - 2), n: n - 2 }; for (let i = 0; i < n - 2; i++) { const j = i + 1; o.x[i] = cp[j] + Math.cos(th[j]) * lat; o.y[i] = -(cq[j] - Math.sin(th[j]) * lat); } return o; });
  yield; const F = yield* region([loop, ...rows], L0.cell, seed + 3, [loop]), mat = cloth(M, id, old); mats.push(mat); yield; const cm = new ClothMesh(F.n, F.idx, mat), N = F.n, folds = relief(seed * 5 + fab.id.length, L0.wave), wave = (p, q) => folds(p * 1.25, q * .42), wv = new Float32Array(N), lat = new Float32Array(N).fill(1), ss = new Float32Array(N), qv = new Float32Array(N), qa = by, qb = ey;
  for (let i = 0; i < N; i++) { const p = F.x[i], q = -F.y[i]; qv[i] = q; wv[i] = wave(p, q); cm.U.array[i * 2] = p * L0.uv; cm.U.array[i * 2 + 1] = q * L0.uv; cm.V.array[i * 2] = clamp((p - pl) / (L0.left + L0.right + .05)); cm.V.array[i * 2 + 1] = clamp((q - qa) / (qb - qa)); cm.A.array[i * 4 + 1] = .05; cm.A.array[i * 4 + 2] = .74 + .26 * smooth(-.0002, L0.wave * .42, wv[i]); }
  R.forEach((l, j) => { for (let i = 0; i < n - 2; i++) { const o = loop.n + j * (n - 2) + i; lat[o] = l; ss[o] = s0 + (i + 1) * ds; } });
  yield; const low = cloth(M, rest || id, rest ? worn : old); mats.push(low); if (!rest) low.color.lerp(new THREE.Color(lum(fab.color) > .42 ? '#d98f93' : '#fff4e6'), .40).multiplyScalar(.84); const g2 = new THREE.BufferGeometry(); for (const k of ['normal', 'tangent', 'uv', 'uv1', 'aux']) g2.setAttribute(k, cm.geo.attributes[k]); g2.setIndex(cm.geo.index); const P2 = new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage); g2.setAttribute('position', P2); const under = new THREE.Mesh(g2, low), lap = new Float32Array(loop.n * 2); under.frustumCulled = false; under.castShadow = true; { let ar = 0; const m = loop.n; for (let i = 0; i < m; i++) { const j = (i + 1) % m; ar += loop.x[i] * loop.y[j] - loop.x[j] * loop.y[i]; } const sg = Math.sign(ar) * L0.lap; for (let i = 0; i < m; i++) { const a = (i + m - 2) % m, b = (i + 2) % m, x = loop.x[b] - loop.x[a], y = loop.y[b] - loop.y[a], l = Math.hypot(x, y) || 1; lap[i * 2] = y / l * sg; lap[i * 2 + 1] = x / l * sg; } } under.receiveShadow = true; group.add(cm.mesh, under);
  // ── мел на рядах −8 … +8 мм: лежит на тех же вершинах
  const mid = R.indexOf(0), cr = [mid - 2, mid - 1, mid, mid + 1, mid + 2], cw = cr.length, ca = Float32Array.from({ length: n - 2 }, (_, i) => s0 + (i + 1) * ds), chalk = ribbon(n - 2, cw, ca, chalkMaterial(inkFor(fab), .00130, 0, .0105, .30, haloFor(fab))), CU = chalk.material.uniforms; { const V = chalk.geometry.attributes.aV.array; for (let i = 0; i < n - 2; i++) for (let j = 0; j < cw; j++) V[i * cw + j] = R[cr[j]]; } CU.uDraw.value = L + .002; group.add(chalk);
  // ── стежки: нить с тенью и проколами
  yield; const C = FEEL.sew.stitch, cnt = st.N + 1, S0 = LOOK.stitch, seg = new THREE.CapsuleGeometry(S0.r, C - S0.gap * 2 - S0.r * 2, 3, 8).rotateX(Math.PI / 2), sm = new THREE.InstancedMesh(seg, stitchMaterial(new THREE.Color(tone)), cnt), sh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), stitchShade(), cnt); sm.frustumCulled = sh.frustumCulled = false; sm.count = sh.count = 0; sm.castShadow = false; sm.receiveShadow = true; sh.renderOrder = 2; group.add(sh, sm);
  const B = LOOK.bend, loops = new THREE.InstancedMesh(loopShape(), sm.material, cnt), nr = n - 2, dev = new Float32Array(cnt + 1), ro = new Float32Array(nr), fo = new Float32Array(nr), KA = new THREE.BufferAttribute(new Float32Array(nr * cw), 1).setUsage(THREE.DynamicDrawUsage), HA = new THREE.BufferAttribute(new Float32Array(nr * cw), 1), dice = mulberry32(seed * 31 + 7), rn = Float32Array.from({ length: (cnt + 1) * 2 }, () => dice() * 2 - 1), X2 = new THREE.Vector3(), Y2 = new THREE.Vector3(), Z2 = new THREE.Vector3(); loops.count = 0; loops.frustumCulled = false; loops.receiveShadow = true; group.add(loops); chalk.geometry.setAttribute('aK', KA); chalk.geometry.setAttribute('aH', HA);
  const gold = new Float32Array(cnt + 1), slip = new Float32Array(cnt + 1), skew = new Float32Array(cnt + 1); let mend = 0, mendT = -9; const aG = new THREE.InstancedBufferAttribute(new Float32Array(cnt), 1).setUsage(THREE.DynamicDrawUsage); seg.setAttribute('aGold', aG); const o1 = { x: 0, y: 0, z: 0 }, o2 = { x: 0, y: 0, z: 0 }, m4 = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(); let c = 1, s = 0, px = 0, py = 0, w = { v: 0, tw: 0, ts: 1, foot: 0, gather: 0, push: 0, fk: 0, sew: 0, bl: 0, t: 0 }, first = true, plain = true; const az = soft || st.F.nap ? cm.A.array.slice() : null, O = LOOK.omen, na = st.F.nap ? new Float32Array(N) : null, nu = na && new Float32Array(N), lay = na && mat.userData.u?.lay;
  yield; if (az) for (let i = 0; i < N; i++) { if (i % 1200 === 1199) yield; let b = 0, d = 1e9; for (let j = 0; j < n; j += 2) { const x = F.x[i] - cp[j], y = qv[i] - cq[j], e = x * x + y * y; if (e < d) { d = e; b = j; } } const l = (F.x[i] - cp[b]) * Math.cos(th[b]) - (qv[i] - cq[b]) * Math.sin(th[b]), a = s0 + b * ds; if (lat[i] > .5) lat[i] = 1 + Math.abs(l); if (!na) continue; na[i] = (pullAt(st, a, 0) / st.F.nap) ** 2 * smooth(O.in, O.out, Math.abs(l)) * smooth(L + .02, L - .03, a); nu[i] = l * O.k + a * O.skew; } // ворс: насколько силён здесь и фаза валика
  /** Нить в тон: мел у кривых мест за иглой гаснет. */
  const quiet = (i) => { const H = LOOK.hush; for (let j = Math.max(0, Math.floor(((i - H.to - 2) * C - s0) / ds)), end = Math.min(nr - 1, Math.ceil(((i - H.from) * C - s0) / ds)); j <= end; j++) KA.array.fill(ro[j] * lerp(1, H.keep, smooth(H.from, H.to, i - (s0 + (j + 1) * ds) / C)), j * cw, j * cw + cw); KA.needsUpdate = true; }; let hot = 0;
  /** Материал → мир при текущем положении ткани. */
  const point = (p, q, l, sv, o) => { const dx = p - px, dy = q - py, x = dx * c + dy * s, z = -dx * s + dy * c; o.x = x; o.z = z; o.y = heightAt(x, z, wave(p, q), l, sv, w); return o; };
  const holeAt = (i, o) => { const a = i * C; line(a, lo); const f = !i ? 0 : self.ghost && i > st.n && i <= st.n + self.ghost ? st.off * Math.exp(-st.F.center * (i - st.n) * C) : st.hits[Math.min(i, st.N + 1)] + mend * slip[Math.min(i, cnt)]; return point(lo.p + Math.cos(lo.t) * f, lo.q - Math.sin(lo.t) * f, 0, a, o); };
  const self = {
    id: seam.id, fabric: id, old, from: L, st, group, tone, thread: tone, touch, ink: inkFor(fab), theta, L, gone: 0, late: 0, shine: -9, hot: false, cover: 0, ghost: 0, lasting: null, bends: bendsOf(st), point, line, hole: (i) => holeAt(i, o1),
    /** Стежок i лёг: g — сколько в нём золота. Насколько он крив — от этого вид нити, мел рядом и стяжка ткани. */
    lay(i, g) {
      if (plain) quiet(i);
      i = Math.min(cnt, i); gold[i] = g; dev[i] = smooth(0, 1, stray(FEEL.sew, st.hits[i])); const j1 = Math.min(nr - 1, Math.ceil(((i + 1) * C - s0) / ds)); for (let j = Math.max(0, Math.floor(((i - 2) * C - s0) / ds) - 1); j <= j1; j++) { const u = clamp((s0 + (j + 1) * ds) / C, 0, i), a = Math.floor(u), b = Math.min(i, a + 1); fo[j] = lerp(st.hits[a], st.hits[b], u - a); ro[j] = lerp(dev[a], dev[b], u - a); KA.array.fill(ro[j], j * cw, j * cw + cw); } KA.needsUpdate = true;
    },
    /** g стежков впереди иглы — понарошку, под рукой-подсказкой: золотые, в счёт не идут. */
    /** Самый первый шов не остывает: весь остаётся золотым на долю k. На светлой ткани золото медовое — светлое на ней не видно. */
    gilded(k) { self.lasting = k; if (lum(fab.color) > .42) sm.material.userData.gold.value = HONEY; },
    show(g) { if (g === self.ghost) return; for (let i = st.n + 1, end = Math.min(cnt, st.n + Math.max(g, self.ghost)); i <= end; i++) { gold[i] = i <= st.n + g ? 1 : 0; dev[i] = 0; } self.ghost = g; },
    /** Нитка: цвет или null — в тон, тогда строчка и мел у кривых мест тонут в ткани, как только отошли от иглы. */
    dye(c) { plain = !c; self.thread = c || tone; sm.material.color.set(self.thread); sh.material.opacity = plain ? .55 : 1; },
    /** С чистого листа: весь шов или только стежки n0+1..n1. */
    fresh(n0 = 0, n1 = st.N) { if (n0 > 0 || n1 < st.N) sewRip(st, n0, n1); else { sewReset(st); n1 = cnt; } for (let i = n0 + 1; i <= n1; i++) gold[i] = dev[i] = 0; for (let j = 0; j < nr; j++) { const a = s0 + (j + 1) * ds; if (a > n0 * C && a <= n1 * C + ds) { ro[j] = fo[j] = 0; KA.array.fill(0, j * cw, j * cw + cw); } } KA.needsUpdate = true; self.shine = -9; self.gone = self.late = 0; },
    /** Запомнить шов перед тем, как распороть, и вернуть, если перешито хуже: стежки за миг перебегают туда, где лежали. */
    keep: () => ({ ...sewKeep(st), gold: gold.slice() }),
    restore(k, t) { for (let i = 1; i <= st.N; i++) { slip[i] = st.hits[i] - k.hits[i]; skew[i] = dev[i]; } sewBack(st, k); for (let i = st.from + 1; i <= st.to; i++) self.lay(i, k.gold[i]); for (let i = 1; i <= st.N; i++) skew[i] -= dev[i]; mend = 1; mendT = t; self.late = 0; self.shine = -9; },
    /** Подсветить место от стежка n0 до n1 — его переделываем; пусто — погасить. */
    /** Мел впереди иглы золотой до to, м; k — сила. */
    lead(to, k) { CU.uLead.value.set(to, k); },
    spot(n0, n1) { self.hot = n1 > 0; if (!self.hot) return; for (let j = 0; j < nr; j++) { const a = s0 + (j + 1) * ds, q = .006; HA.array.fill(smooth(n0 * C - q, n0 * C + q, a) * smooth(n1 * C + q, n1 * C - q, a), j * cw, j * cw + cw); } HA.needsUpdate = true; },
    /** Кадр ткани: a — сколько подано (может быть и до начала, и после конца шва), w — общая форма. */
    update(W, a, t, own) {
      w = own ? W : (self.idle = self.idle || { ...W, v: 0, tw: 0, fk: 0, foot: 0, gather: 0, ln: 0, sew: L, end: 9 }); w.t = t; if (mend) mend = 1 - ease.inOut3(clamp((t - mendT - LOOK.redo.mend[0]) / LOOK.redo.mend[1])); const part = st.to < st.N, head = st.done ? st.to : st.n + self.ghost; if (st.done && self.late < 26) { self.late += .5; if (plain) quiet(head + self.late); } line(a, lo); const off = own ? W.off : st.off, rho = (own ? W.yaw : st.yaw) - lo.t; c = Math.cos(rho); s = Math.sin(rho); px = lo.p + Math.cos(lo.t) * off; py = lo.q - Math.sin(lo.t) * off;
      const P = cm.P.array, T = cm.T.array, x0 = F.x; for (let i = 0; i < N; i++) { const dx = x0[i] - px, dy = qv[i] - py, x = dx * c + dy * s, z = -dx * s + dy * c; P[i * 3] = x; P[i * 3 + 1] = lat[i] < .5 ? heightAt(x, z, wv[i], lat[i], ss[i], w, lat[i] - fo[(i - loop.n) % nr], ro[(i - loop.n) % nr]) : heightAt(x, z, wv[i], lat[i], 0, w); P[i * 3 + 2] = z; T[i * 4] = s; T[i * 4 + 2] = c; } const Q = P2.array; for (let i = 0; i < N * 3; i += 3) { Q[i] = P[i]; Q[i + 1] = P[i + 1] - .0014; Q[i + 2] = P[i + 2]; } for (let i = 0; i < loop.n; i++) { const a = lap[i * 2], b = lap[i * 2 + 1]; Q[i * 3] += a * c + b * s; Q[i * 3 + 2] += b * c - a * s; } P2.needsUpdate = true; if (soft) { const A = cm.A.array; for (let i = 0; i < N; i++) { const x = P[i * 3], z = P[i * 3 + 2]; A[i * 4 + 2] = az[i * 4 + 2] * (1 - O.dim * clamp(w.bl / .005) * (1 - clamp(breeze(x, z, w) * .7)) * smooth(.026, .095, Math.sqrt(x * x + z * z))); } cm.A.needsUpdate = true; }
      if (na) { const A = cm.A.array, f = w.fl * O.k; for (let i = 0; i < N; i++) { const q = na[i]; if (q < .01) continue; const b = Math.sin(nu[i] - f); P[i * 3 + 1] += O.nap * q * (.5 + .5 * b); A[i * 4 + 2] = az[i * 4 + 2] * (1 - O.shade * q * (.5 - .5 * b)); } cm.A.needsUpdate = true; if (lay) { const r = O.turn * w.ln, cr = Math.cos(r), sr = Math.sin(r), x = px * L0.uv, y = py * L0.uv; lay.set(x - cr * x + sr * y, y - sr * x - cr * y, cr, sr); } } // ворс клонится вокруг иглы: рисунок пятен на месте, меняется тон
      cm.normals(); cm.P.needsUpdate = cm.T.needsUpdate = true;
      const H = cm.N.array, K = chalk.geometry.attributes.position.array; for (let j = 0; j < cw; j++) { const b = loop.n + cr[j] * (n - 2); for (let i = 0; i < n - 2; i++) { const q = (b + i) * 3, o = (i * cw + j) * 3; K[o] = P[q] + H[q] * .0003; K[o + 1] = P[q + 1] + H[q + 1] * .0003; K[o + 2] = P[q + 2] + H[q + 2] * .0003; } } chalk.geometry.attributes.position.needsUpdate = true; if (first) { chalk.geometry.attributes.aV.needsUpdate = true; first = false; } CU.uHead.value = own && !st.done ? Math.max(0, st.a, self.cover) : L + .01; CU.uTo.value = part && !st.done ? st.to * C : 1e9; hot = damp(hot, self.hot ? (st.done ? LOOK.redo.hot : LOOK.redo.sew) : 0, LOOK.redo.rise, .016); CU.uHot.value = hot; CU.uTime.value = t; CU.uIdle.value = own && st.v < .05 && !st.done ? 1 : damp(CU.uIdle.value, 0, 8, .016);
      const skip = part && !st.done ? st.to : 0, k = skip ? st.N : Math.min(st.n + self.ghost, st.N); let lp = 0; sm.count = sh.count = k; /* skip — распороли: стежков от head до него нет, дальше лежат прежние */ if (k) { holeAt(0, o1); const run = (t - self.shine) * L * 2.1, Q = LOOK.gold, rest = self.lasting ?? Q.rest[plain ? 0 : 1], age = head + self.late; for (let i = 1; i <= k; i++) { holeAt(i, o2); if (skip && i > head && i <= skip) { m4.makeScale(0, 0, 0); sm.setMatrixAt(i - 1, m4); sh.setMatrixAt(i - 1, m4); o1.x = o2.x; o1.y = o2.y; o1.z = o2.z; continue; } Z.set(o2.x - o1.x, o2.y - o1.y, o2.z - o1.z); const l = Z.length() || 1e-6; Z.multiplyScalar(1 / l); X.set(Z.z, 0, -Z.x).normalize(); Y.crossVectors(Z, X); const mx = (o1.x + o2.x) / 2, my = (o1.y + o2.y) / 2, mz = (o1.z + o2.z) / 2, d = clamp(dev[i] + mend * skew[i]); let q = l / C, up = .00062;
        if (d > .02) { // кривой стежок лёг вразнобой: перекошен, приподнят, у самых кривых — петля
          const t = d * B.tilt * rn[i * 2], v = d * B.pitch * rn[i * 2 + 1], ct = Math.cos(t), sn = Math.sin(t), cv = Math.cos(v), sv = Math.sin(v); X2.copy(X).multiplyScalar(ct).addScaledVector(Z, -sn); Z2.copy(Z).multiplyScalar(ct).addScaledVector(X, sn); Y2.copy(Y).multiplyScalar(cv).addScaledVector(Z2, -sv); Z2.multiplyScalar(cv).addScaledVector(Y, sv); q *= 1 + B.long * d; up += B.lift * d;
          if (d > B.from) { const g = lerp(.55, 1.15, d) * (.8 + .2 * rn[i * 2 + 1]), sd = rn[i * 2] < 0 ? -1 : 1; m4.makeBasis(X.multiplyScalar(g * sd), Y, Z.multiplyScalar(g * sd)); m4.setPosition(o2.x + X.x * B.loop, o2.y + .0026, o2.z + X.z * B.loop); loops.setMatrixAt(lp++, m4); } X.copy(X2); Y.copy(Y2); Z.copy(Z2);
        }
        m4.makeBasis(X, Y, Z.multiplyScalar(q)); m4.setPosition(mx, my + up, mz); sm.setMatrixAt(i - 1, m4); X.multiplyScalar(.0052); Z.multiplyScalar(C * 1.30); m4.makeBasis(X, Y, Z); m4.setPosition(mx + .0005, my + .00022, mz + .0002); sh.setMatrixAt(i - 1, m4); const b = Math.exp(-(((i * C - run) / .030) ** 2)); aG.array[i - 1] = Math.max(gold[i] * lerp(1, rest, i > head ? 1 : smooth(Q.hot, Q.cool, age - i)), b) + b; o1.x = o2.x; o1.y = o2.y; o1.z = o2.z; } sm.instanceMatrix.needsUpdate = sh.instanceMatrix.needsUpdate = aG.needsUpdate = true; if (lp) loops.instanceMatrix.needsUpdate = true; } loops.count = lp;
    },
    dispose() { group.removeFromParent(); cm.dispose(); g2.dispose(); for (const x of [mat, low]) { x.dispose(); x.userData.depth?.dispose?.(); } chalk.geometry.dispose(); chalk.material.dispose(); seg.dispose(); sm.material.dispose(); sm.dispose(); sh.material.dispose(); sh.geometry.dispose(); sh.dispose(); loops.geometry.dispose(); loops.dispose(); },
  }; return self;
}
/** Изгибы шва: от и до, м; way — куда вести палец, чтобы строчка осталась на мелу: 1 — вправо. */
function bendsOf(st) { const out = [], Q = LESSON.bend; let b = null; for (let a = 0; a < st.L * FEEL.sew.auto; a += .004) { const k = curvAt(st, a), way = Math.abs(k) > Q.k ? -Math.sign(k) : 0; if (way && b?.way === way) b.to = a; else if (way) out.push(b = { from: a, to: a, way }); else if (b && a - b.to > .012) b = null; } return out.filter((q) => q.to - q.from > .012); }
/** Петля у кривого стежка. */
const loopShape = () => new THREE.TorusGeometry(LOOK.bend.loop, .00060, 5, 18, 5.3).rotateX(Math.PI / 2).rotateY(2.6);
const HONEY = new THREE.Color('#dc9a14');
/** Кручёная нить: aGold 0..1 — сколько в стежке золота (настоящий металл, а не краска), больше 1 — по нему бежит свет. Цвет золота слабеет быстрее блеска: остывший стежок — цвета своей нитки, и тёмная не буреет. */
function stitchMaterial(base) {
  const m = new THREE.MeshStandardMaterial({ color: base, roughness: .5 }), u = { uGold: { value: GOLD } }; m.userData.gold = u.uGold; m.customProgramCacheKey = () => 'twirl.stitch'; m.onBeforeCompile = (s) => {
    s.uniforms.uGold = u.uGold; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGold; varying float vGold; varying vec3 vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGold = aGold; vL = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uGold; varying float vGold; varying vec3 vL;').replace('#include <color_fragment>', '#include <color_fragment>\nfloat gd = clamp( vGold, 0., 1. ), gc = gd * gd, tw = .5 + .5 * sin( vL.z * 5200. + atan( vL.y, vL.x ) ); diffuseColor.rgb = mix( diffuseColor.rgb, uGold, gc ) * mix( .66, 1.06, tw );')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, .26, gd );').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix( metalnessFactor, .74, gd );').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uGold * ( .10 * gc + 2.6 * max( 0., vGold - 1. ) );'); };
  return m;
}
let _shade = null;
/** Тень от нити и прокол в начале стежка. */
function stitchShade() { return (_shade || (_shade = new THREE.MeshBasicMaterial({ color: '#1c0c10', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, alphaMap: picture(32, 64, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); const blob = (x, y, rx, ry, a) => { g.save(); g.translate(x, y); g.scale(rx, ry); const q = g.createRadialGradient(0, 0, 0, 0, 0, 1), v = Math.round(255 * a); q.addColorStop(0, `rgba(${v},${v},${v},1)`); q.addColorStop(.45, `rgba(${v},${v},${v},.7)`); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.beginPath(); g.arc(0, 0, 1, 0, TAU); g.fill(); g.restore(); }; g.globalCompositeOperation = 'lighter'; blob(w / 2, h / 2, w * .46, h * .46, .62); blob(w / 2, h * .10, w * .26, h * .075, 1); blob(w / 2, h * .90, w * .26, h * .075, 1); }) }))).clone(); }

/** Проба нитки: ряд стежков от иглы к игроку — как ляжет этот цвет на эту ткань. Мел под ней гаснет, как под настоящей строчкой. */
function createSwatch() {
  const T = LOOK.trial, S0 = LOOK.stitch, C = FEEL.sew.stitch, seg = new THREE.CapsuleGeometry(S0.r * T.wide, C - S0.gap * 2 - S0.r * 2, 3, 8).rotateX(Math.PI / 2), gold = new THREE.InstancedBufferAttribute(new Float32Array(T.n), 1), sm = new THREE.InstancedMesh(seg, stitchMaterial(new THREE.Color('#ffffff')), T.n), sh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), stitchShade(), T.n), group = new THREE.Group(), m4 = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), a = { x: 0, y: 0, z: 0 };
  seg.setAttribute('aGold', gold); sm.frustumCulled = sh.frustumCulled = false; sm.receiveShadow = true; sh.renderOrder = 2; group.add(sh, sm); group.visible = false; let u = 0, left = 0, seam = null;
  const self = {
    group, thread: sm.material, color: null,
    show(c, plain) { self.color = c; sm.material.color.set(c); sh.material.opacity = plain ? .55 : 1; gold.array.fill(LOOK.gold.rest[plain ? 0 : 1]); gold.needsUpdate = true; u = Math.min(u, T.again); left = 1e9; },
    /** Ещё столько секунд — и растает. */
    stay(t) { left = t; },
    clear() { u = left = 0; self.color = null; group.visible = false; if (seam) seam.cover = 0; seam = null; },
    step(h, m, st) {
      if (!self.color) return; left -= h; u = left > 0 ? Math.min(1, u + h / T.in) : u - h / T.out; if (u <= 0) { self.clear(); return; } seam = m; m.cover = u * T.n * C; group.visible = true; Object.assign(a, m.hole(st.n));
      for (let i = 0; i < T.n; i++) { const b = m.hole(st.n + i + 1), k = Math.max(0, ease.back(clamp((u * (T.n + 3) - i) / 3))); Z.set(b.x - a.x, b.y - a.y, b.z - a.z); const l = Z.length() || 1e-6; Z.multiplyScalar(1 / l); X.set(Z.z, 0, -Z.x).normalize(); Y.crossVectors(Z, X); const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, z = (a.z + b.z) / 2; Z.multiplyScalar(k * l / C); X.multiplyScalar(k); Y.multiplyScalar(k); m4.makeBasis(X, Y, Z); m4.setPosition(x, y + .00066, z); sm.setMatrixAt(i, m4); X.multiplyScalar(.0060); Z.multiplyScalar(C * 1.30); m4.makeBasis(X, Y, Z); m4.setPosition(x + .0005, y + .00022, z + .0002); sh.setMatrixAt(i, m4); Object.assign(a, b); }
      sm.instanceMatrix.needsUpdate = sh.instanceMatrix.needsUpdate = true;
    },
  }; return self;
}

// ───────────────────────────── блёстки на линии ─────────────────────────────

/** Крупные блёстки на линии шва (пайетки). Впереди мерцают; прошли мягко — остаются пришитыми, влетели — раскалываются, осколки в стороны. */
function createBeads() {
  const B = LOOK.bead, max = 10, group = new THREE.Group(), disc = bead(B.r), half = new THREE.CircleGeometry(B.r, 10, 0, Math.PI).rotateX(-Math.PI / 2), mat = beadMaterial, whole = new THREE.InstancedMesh(disc, mat(), max), broken = new THREE.InstancedMesh(half, mat(), max * 2), chips = new THREE.InstancedMesh(new THREE.CircleGeometry(.0017, 3), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 28);
  const glint = makeGlint(B), list = [], P = Array.from({ length: 28 }, () => ({ t: 9, p: new THREE.Vector3(), v: new THREE.Vector3(), r: 0, w: 0 })), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color(), lo = { p: 0, q: 0, t: 0 }, o = { x: 0, y: 0, z: 0 }, d = mulberry32(41); let ci = 0, own = null, tint = '#ffffff', shine = 0, gx = 0, gz = 0; group.add(glint.group);
  for (const m of [whole, broken, chips]) { m.setColorAt(0, col.set('#ffffff')); /* цвет есть с самого начала: прогрев соберёт тот же шейдер */ m.frustumCulled = false; m.castShadow = m !== chips; m.count = m === chips ? 28 : 0; group.add(m); } for (let i = 0; i < 28; i++) chips.setColorAt(i, col.set('#fff')); chips.visible = false; group.visible = false;
  return {
    group, clear() { list.length = 0; own = null; group.visible = chips.visible = false; for (const c of P) c.t = 9; },
    /** Разложить по шву m. */
    lay(m) { list.length = 0; own = m; tint = beadTint(byId(FABRICS, m.fabric)); glint.dye(byId(FABRICS, m.fabric)); shine = 0; glint.pose(0, 0, 0, 0, 0); m.st.beads.slice(0, max).forEach((i, j) => list.push({ i, on: m.st.met[j], t: 0, a: d() * TAU })); group.visible = list.length > 0; whole.material.color.set(tint); broken.material.color.set(tint); whole.material.emissive.set(tint); broken.material.emissive.set(tint); },
    /** Шов распарывают: всё снова целое, как только стежок отпустил. */
    back(m, n0, n1) { if (m === own) for (const b of list) b.back = b.i > n0 && b.i <= n1; },
    meet(m, i, hard, t) { const b = list.find((x) => x.i === i); if (!b || m !== own) return; b.on = hard ? 2 : 1; b.t = t; if (!hard) return; chips.visible = true; for (let k = 0; k < B.chips; k++) { const c = P[ci]; chips.setColorAt(ci, col.set(d() < .35 ? '#ffffff' : tint)); ci = (ci + 1) % 28; const a = d() * TAU, u = lerp(.05, .20, d()); c.t = 0; c.p.set(0, .006, 0); c.v.set(Math.cos(a) * u, lerp(.18, .42, d()), Math.sin(a) * u); c.r = d() * TAU; c.w = (d() - .5) * 40; } chips.instanceColor.needsUpdate = true; },
    step(h, m, st, t, at) {
      if (!group.visible) return; let w = 0, k = 0; const next = m === own && st.lit > st.bead && !st.done ? st.beads[st.bead] : -1; shine = damp(shine, next > 0 ? 1 : 0, next > 0 ? 34 : 16, h); if (m === own) for (const b of list) {
        if (b.back && st.n < b.i) { b.on = 0; b.back = false; } const a = b.i * FEEL.sew.stitch, f = b.on ? st.hits[b.i] : 0; m.line(a, lo); at(m, lo.p + Math.cos(lo.t) * f, lo.q - Math.sin(lo.t) * f, 0, a, o); const near = b.i === next, g = 1 + .10 * Math.sin(t * 5 + b.i) * (b.on ? 0 : 1) + (near ? .45 * shine : 0); if (near) { gx = o.x; gz = o.z; }
        if (b.on < 2) { const n = b.on ? Math.max(0, 1 - (t - b.t) / .25) : 0; e.set(.10 * Math.sin(t * 3 + b.i), b.a, .10 * Math.cos(t * 2.6 + b.i)); m4.compose(p.set(o.x, o.y + (b.on ? .0004 : .0013), o.z), q.setFromEuler(e), s.setScalar(g * (1 + .5 * n))); whole.setMatrixAt(w, m4); whole.setColorAt(w++, col.set(b.on ? '#ffd27a' : '#ffffff').multiplyScalar(b.on ? 1 : near ? 1 + (glint.pale ? .25 : 1.6) * shine : .85 + .9 * Math.max(0, Math.sin(t * 4.2 - b.i * .9)) ** 8)); }
        else for (const z of [-1, 1]) { const u = Math.min(1, (t - b.t) / .16), r = B.half * u; e.set(.22 * z * u, b.a + z * .5 * u, .16 * u); m4.compose(p.set(o.x + Math.cos(b.a) * r * z, o.y + .0021, o.z - Math.sin(b.a) * r * z), q.setFromEuler(e), s.set(.96, 1, .96 * z)); broken.setMatrixAt(k++, m4); }
      } whole.count = w; broken.count = k; whole.instanceMatrix.needsUpdate = broken.instanceMatrix.needsUpdate = true; if (w) whole.instanceColor.needsUpdate = true; glint.pose(gx, LOOK.cloth.y + B.y, gz, shine, t);
      if (chips.visible) { let any = false; for (let i = 0; i < 28; i++) { const c = P[i]; if (c.t < .6) { any = true; c.t += h; c.v.y -= 2.2 * h; c.p.addScaledVector(c.v, h); if (c.p.y < .0042) { c.p.y = .0042; c.v.multiplyScalar(.4); c.v.y = Math.abs(c.v.y); c.w *= .5; } c.r += c.w * h; } m4.compose(c.p, q.setFromEuler(e.set(-1.57 + Math.sin(c.r), c.r, 0)), s.setScalar(c.t < .6 ? 1 - smooth(.4, .6, c.t) : 0)); chips.setMatrixAt(i, m4); } chips.instanceMatrix.needsUpdate = true; chips.visible = any; }
    },
  };
}

// ───────────────────────────── булавки ─────────────────────────────

/** Булавки поперёк шва: перед лапкой выскакивают и втыкаются в игольницу. Шов распарывают — прыгают обратно. */
function createPins(M, max) {
  const group = new THREE.Group(), sh = new THREE.InstancedMesh(pinShaft(), M.prop('steel'), max), hd = new THREE.InstancedMesh(pinHead(), new THREE.MeshPhysicalMaterial({ roughness: .18, clearcoat: 1 }), max), list = Array.from({ length: max }, () => ({ on: 0, m: null, s: 0, t: 0, i: 0, q0: new THREE.Quaternion(), p0: new THREE.Vector3(), q1: new THREE.Quaternion(), p1: new THREE.Vector3(), q: new THREE.Quaternion(), p: new THREE.Vector3() })), hue = ['#fff0dc', '#e4476a', '#f5b93f', '#fff0dc', '#6d9be0', '#e4476a'], m4 = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), nil = new THREE.Vector3(0, 0, 0), up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), spin = new THREE.Quaternion(), col = new THREE.Color(), a = { x: 0, y: 0, z: 0 }, b = { x: 0, y: 0, z: 0 }, lo = { p: 0, q: 0, t: 0 }, small = new THREE.Vector3(), tp = new THREE.Vector3(), tq = new THREE.Quaternion(); let used = 0, dirty = true;
  /** Место булавки p в ткани m → tp, tq. */
  const seat = (p, m, at) => { m.line(p.s, lo); const cx = Math.cos(lo.t), sx = Math.sin(lo.t), hr = .0125, tl = hr - PIN.len; at(m, lo.p + cx * hr, lo.q - sx * hr, 1 + hr, 0, a); at(m, lo.p + cx * tl, lo.q - sx * tl, 1 - tl, 0, b); d.set(a.x - b.x, a.y - b.y, a.z - b.z).normalize(); tq.setFromUnitVectors(up, d); tp.set(b.x, b.y + .0011, b.z); };
  sh.frustumCulled = hd.frustumCulled = false; sh.castShadow = hd.castShadow = true; group.add(sh, hd); for (let i = 0; i < max; i++) hd.setColorAt(i, col.set(hue[i % hue.length]));
  return {
    group, reset() { used = 0; for (const p of list) { p.on = 0; p.m = null; } dirty = true; },
    /** Участок шва m распарывают: булавки из него ждут своей очереди вернуться, остальные торчат в игольнице. */
    back(m, a, b) { for (const p of list) if (p.on > 1 && p.m === m && p.s > a + LOOK.pin.pop && p.s < b) { p.on = 4; p.t = 0; } },
    /** Заколоть новый шов. */
    lay(m, top) { const P = LOOK.pin; for (let s = P.from; s < m.L * .86; s += P.every) { const old = list.find((q) => q.m === m && q.s === s); if (old) { old.on = 1; old.t = 0; continue; } if (used >= max) break; const p = list[used]; p.on = 1; p.m = m; p.s = s; p.i = used++; p.t = 0; const j = p.i, an = j * 2.4, r = .0045 + .0125 * Math.sqrt((j % 14) / 14), c = MACHINE.cushion, x = Math.cos(an) * r, z = Math.sin(an) * r; p.p1.set(c.x + x, .0006 + c.k * top(x / c.k, z / c.k) - .0022, c.z + z); d.set(x * 26, 1, z * 26).normalize(); p.q1.setFromUnitVectors(up, d); } dirty = true; },
    step(h, m, W, live, pop, at) {
      const P = LOOK.pin; for (const p of list) {
        if (p.on === 1) { if (p.m !== m) { p.on = 0; continue; } seat(p, m, at); p.p.copy(tp); p.q.copy(tq); dirty = true; if (live && p.s - W.a < P.pop) { p.on = 2; p.t = 0; p.p0.copy(p.p); p.q0.copy(p.q); pop(p.i, p.p0); } }
        else if (p.on === 2) { p.t = Math.min(1, p.t + h / P.fly); const u = p.t, e = u < .5 ? 2 * u * u : 1 - (1 - u) * (1 - u) * 2; p.p.lerpVectors(p.p0, p.p1, e); p.p.y += Math.sin(Math.PI * u) * P.arc + (1 - u) * u * .02; p.q.slerpQuaternions(p.q0, p.q1, smooth(.1, .85, u)); spin.setFromAxisAngle(d.set(0, 0, 1), Math.sin(Math.PI * u) * 2.2); p.q.premultiply(spin); dirty = true; if (u >= 1) { p.on = 3; p.p.copy(p.p1); p.q.copy(p.q1); } }
        else if (p.on === 4) { if (W.a < p.s - P.pop) { p.on = 5; p.t = 0; p.p0.copy(p.p); p.q0.copy(p.q); } }
        else if (p.on === 5) { p.t = Math.min(1, p.t + h / (P.fly * .7)); const u = p.t, e = smooth(0, 1, u); seat(p, m, at); p.p.lerpVectors(p.p0, tp, e); p.p.y += Math.sin(Math.PI * u) * P.arc; p.q.slerpQuaternions(p.q0, tq, e); dirty = true; if (u >= 1) p.on = 1; }
        else if (p.on === 6) { p.t += h / .22; dirty = true; if (p.t >= 1) p.on = 0; }
      }
    },
    sync() { if (!dirty) return; dirty = false; for (let i = 0; i < max; i++) { const p = list[i]; m4.compose(p.p, p.q, p.on === 6 ? small.setScalar(Math.max(0, 1 - p.t)) : p.on ? one : nil); sh.setMatrixAt(i, m4); hd.setMatrixAt(i, m4); } sh.instanceMatrix.needsUpdate = hd.instanceMatrix.needsUpdate = true; },
  };
}

/** Что будет, если палец так и останется. Считают те же правила: копия шва проходит вперёд, настоящий шов не тронут; блёстки ей не встречаются. Рисуется только то, что ляжет мимо мела. */
function createRay() {
  const R = LOOK.ray, at = Float32Array.from({ length: R.n }, (_, i) => i * R.step), aG = new THREE.BufferAttribute(new Float32Array(R.n * 2), 1).setUsage(THREE.DynamicDrawUsage), mesh = ribbon(R.n, 2, at, rayMaterial()), U = mesh.material.uniforms, P = mesh.geometry.attributes.position, V = mesh.geometry.attributes.aV, way = new Float32Array(R.n), off = new Float32Array(R.n), twin = {}, push = { hold: true, steer: 0 }, none = [], copy = (st) => { if (sink.length < st.N + 2) sink = new Float32Array(st.N + 2); return Object.assign(twin, st, { hits: sink, heads: sink, qs: sink, ws: sink, met: sink, beads: none, _bot: null }); }, lo = { p: 0, q: 0, t: 0 }, o = { x: 0, y: 0, z: 0 }; let sink = new Float32Array(0);
  mesh.geometry.setAttribute('aG', aG); for (let i = 0; i < R.n * 2; i++) V.array[i] = i & 1 ? R.side : -R.side; mesh.renderOrder = 4; mesh.visible = false;
  const self = {
    mesh, off, run: 0,
    dye(ink) { const dark = lum(ink) > .35; U.uInk.value.set(dark ? '#ff7a66' : '#c8193c'); U.uRim.value.set(dark ? '#2a0710' : '#fffaf0'); },
    /** Пройти вперёд с таким рулём; run — докуда строчка верна, м. → увод у самой иглы, м: + — игла окажется правее мела. */
    foresee(st, steer) {
      copy(st); push.steer = steer; way[0] = st.a; off[0] = st.off; let i = 1, p = st.a, q = st.off;
      for (let g = 0; g < 110 && i < R.n; g++) { sewStep(twin, push, 1 / 60); while (i < R.n && twin.a >= st.a + at[i]) { const u = (st.a + at[i] - p) / (twin.a - p || 1); way[i] = st.a + at[i]; off[i++] = lerp(q, twin.off, u); } p = twin.a; q = twin.off; if (twin.done) break; } for (; i < R.n; i++) { way[i] = st.a + at[i]; off[i] = q; }
      let j = 0; const ok = (i) => R.lim[0] + R.lim[1] * at[i] - Math.abs(off[i]); while (j <= R.join && ok(j) < 0) j++; if (j > R.join) self.run = 0; else { let e = j + 1; while (e < R.n && ok(e) >= 0) e++; self.run = e < R.n ? at[e - 1] + R.step * ok(e - 1) / (ok(e - 1) - ok(e)) : at[R.n - 1]; }
      const [a, b, w] = R.near; return off[a] * w + off[b] * (1 - w);
    },
    /** Примерить жест: палец лёг с рулём lv, за время показа ушёл на d px, подержал и отпустил. → насколько мимо мела, 0 — ровно */
    trial(st, lv, d) {
      copy(st); const P = FEEL.sew.steerPx, T = LESSON.hold[1], h = 1 / 60; let x0 = -lv * P, c = 0, n = 0; for (let t = 0; t < T + .6 && !twin.done; t += h) { const x = d * smooth(0, T, t); x0 = clamp(x0, x - P, x + P); push.steer = clamp((x - x0) / P, -1, 1); sewStep(twin, push, h); c += stray(FEEL.sew, twin.off); n++; } return n ? c / n + .5 * stray(FEEL.sew, twin.off) : 0;
    },
    show(m, on, k) {
      mesh.visible = k > .02; if (!mesh.visible) return; U.uK.value = k; U.uShift.value = way[0]; if (!on) return;
      for (let i = 0; i < R.n; i++) { m.line(way[i], lo); const c = Math.cos(lo.t), s = Math.sin(lo.t), g = smooth(...R.part, Math.abs(off[i])); for (let j = 0; j < 2; j++) { const l = off[i] + V.array[j]; m.point(lo.p + c * l, lo.q - s * l, l, way[i], o); P.setXYZ(i * 2 + j, o.x, o.y + .0009, o.z); aG.array[i * 2 + j] = g; } } P.needsUpdate = aG.needsUpdate = true;
    },
  }; return self;
}
const rayMaterial = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: THREE.DoubleSide, uniforms: { uK: { value: 0 }, uShift: { value: 0 }, uC: { value: FEEL.sew.stitch }, uLen: { value: (LOOK.ray.n - 1) * LOOK.ray.step }, uInk: { value: new THREE.Color('#c8193c') }, uRim: { value: new THREE.Color('#fffaf0') } },
  vertexShader: 'attribute float aS, aV, aG; varying vec3 vQ; void main() { vQ = vec3( aS, aV, aG ); gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }',
  fragmentShader: `uniform float uK, uShift, uC, uLen; uniform vec3 uInk, uRim; varying vec3 vQ;
void main() { float v = abs( vQ.y ), aa = fwidth( vQ.y ) * .8, cell = abs( fract( ( vQ.x + uShift ) / uC ) - .5 ) * uC, px = fwidth( vQ.x ) * 1.6, core = ( 1. - smoothstep( .0012 - aa, .0012 + aa, v ) ) * ( 1. - smoothstep( .0026, .0026 + px, cell ) ), rim = ( 1. - smoothstep( .0019 - aa, .0019 + aa, v ) ) * ( 1. - smoothstep( .0034, .0034 + px, cell ) ) * .92, o = max( core, rim );
  gl_FragColor = vec4( mix( uRim, uInk, core ), o * uK * vQ.z * ( 1. - smoothstep( uLen * .62, uLen, vQ.x ) ) ); }` });
/** Уголки рядом с пальцем: бегут туда, куда вести ткань. Смотрят вправо; влево — тот же узор зеркально. uBold — те, что у иглы: плотнее и с каймой, на пёстрой ткани их видно сразу. */
function sideMark() {
  const Q = LESSON.cue, m = new THREE.Mesh(new THREE.PlaneGeometry(Q.w, Q.h).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, uniforms: { uK: { value: 0 }, uT: { value: 0 }, uBold: { value: 0 }, uA: { value: Q.w / Q.h }, uInk: { value: new THREE.Color('#3558a6') }, uRim: { value: new THREE.Color('#fff6e8') } }, vertexShader: 'varying vec2 vP; void main() { vP = uv - .5; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }',
    fragmentShader: `uniform float uK, uT, uA, uBold; uniform vec3 uInk, uRim; varying vec2 vP;
void main() { vec2 p = vec2( vP.x * uA, vP.y ); float a = 0., s = 0.; for ( int i = 0; i < 3; i++ ) { float c = ( float( i ) - 1. ) * .60 + .10, y = abs( p.y ), d = length( vec2( ( p.x - c + y * .62 ) * .85, max( y - .33, 0. ) ) ), t = fract( uT * 1.15 - float( i ) * .20 ), w = exp( - t * 3.2 ) * smoothstep( 0., .06, t ), k = mix( .46, .74, uBold ) + mix( .54, .26, uBold ) * w, z = mix( .058, .084, uBold ); a = max( a, k * ( 1. - smoothstep( z, z + .022, d ) ) ); s = max( s, mix( .60, .92, uBold ) * k * ( 1. - smoothstep( z + .002, z + .092, d ) ) ); }
  float o = a + s * ( 1. - a ); gl_FragColor = vec4( mix( uRim, uInk, a / max( o, 1e-3 ) ), o * uK ); }` }));
  m.rotation.y = LOOK.view.az; m.renderOrder = 6; m.visible = false; m.frustumCulled = false; return m;
}
/** Меловая метка: кружок для пальца и стрелки влево-вправо — держи и веди. */
function fingerMark() {
  const t = picture(512, 192, (g, w, h) => { g.clearRect(0, 0, w, h); g.lineCap = g.lineJoin = 'round'; const draw = (c, lw) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.arc(w / 2, h / 2, 62, 0, TAU); g.stroke(); for (const k of [-1, 1]) for (const [x, a] of [[118, 1], [156, .75]]) { g.globalAlpha = a; g.beginPath(); g.moveTo(w / 2 + k * (x - 12), h / 2 - 30); g.lineTo(w / 2 + k * (x + 14), h / 2); g.lineTo(w / 2 + k * (x - 12), h / 2 + 30); g.stroke(); g.globalAlpha = 1; } }; g.shadowColor = 'rgba(40,14,24,.55)'; g.shadowBlur = 14; draw('rgba(60,22,36,.35)', 17); g.shadowBlur = 0; draw('#fffaf0', 10); }, true);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, .375).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false })); m.geometry.scale(LOOK.mark.w, 1, LOOK.mark.w); m.rotation.y = LOOK.view.az; m.renderOrder = 6; m.visible = false;
  return m;
}
