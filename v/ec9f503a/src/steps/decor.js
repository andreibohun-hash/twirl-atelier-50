// decor.js — отделка: выбрал кружево — края платья подсвечены намёткой; повёл вдоль края — лента ложится за пальцем; декор прикалывается тапом.
// Дошёл до бока — героиня сама поворачивается навстречу пальцу, поэтому край обходится кругом одним жестом.
import * as THREE from 'three';
import { TRIMS, DECOR, FABRICS, HOW, byId } from '../data.js';
import { T, TAU, clamp, damp, ease, lerp, smooth, log } from '../util.js';
import { createTurn, createRustle, createTimers, shake, STRIP, notchOf } from './twirl.js';
import { NEXT_WAIT, bodySpot, createCounsel, createGuard, createJoy, createLease, createTalk, lifted, nod, onMedal, onSeal, shelfOf, spotOf } from './fabric.js';
import { createPoints } from './shape.js';
import { sealed } from './turns.js';
import { TRAIL, createTrail, createTutor, patience } from '../coach.js';

/** Числа ощущения. Экран — CSS px, ткань — метры, углы — радианы. */
export const LAY = {
  near: 44,            // начать можно на таком расстоянии от края
  reach: { r: 34, step: 12, stop: .18, turn: .64, along: .6, run: 36, thin: 5 }, // лента из лотка цепляется за край ближе r: палец у него встал (с), свернул с пути (косинус) или уже run px идёт вдоль (косинус); ход меряем шагами, px; thin — край уходит за бок и виден с торца, короче стольких px: вдоль него не ведут
  keep: 118,           // рука ушла не дальше — лента не рвётся, идёт по ближайшей точке края
  window: 0.16,        // доля края: дальше за один кадр лента не прыгает
  follow: 30,          // 1/с — конец ленты догоняет палец
  close: 0.955,        // пройдена такая доля замкнутого края — замыкается сама
  whole: [.6, .45], face: .3, run: [.5, 1.05], // отпустил, а лента легла на такую долю видимого края (или всего края) — остаток она обежит сама; face — какой угол ещё виден, косинус; run — за сколько секунд: короткий остаток и целый круг
  linger: 1.1,         // с — после уложенной ленты намётка гаснет: платье чистое, пока снова не возьмутся за ленту
  edge: 0.72, side: -0.05, // косинус угла края впереди по ходу: с edge героиня начинает поворачиваться навстречу, к side — в полную скорость
  ahead: 0.09,         // насколько вперёд смотреть, доля края
  rim: [0.24, 0.40],   // широкий подол не помещается в экран: лента дошла сюда от середины, в долях ширины, — героиня тоже поворачивается
  turn: 2.3,           // рад/с — предел этого поворота
  pan: 1.3, rise: 124, sink: 52, // лента уходит под лоток или к верху экрана — камера идёт за ней: ходов в секунду; запас от верха экрана и от лотка, px
  snap: 0.16,          // м — ближе к концу незамкнутого края (распах, планка) лента сама дотягивается до него
  beat: 0.016,         // м ленты на один звук
  peek: 0.12, eager: 0.03, glance: 0.35, // с — как часто сверять пожелания, пока лента ложится; «угадайте»: лицо отвечает чаще, а на вещь она глянет мельком
  ride: 1.05, quick: 0.5, bot: 5.3, // с — тап по краю: лента обегает его сама; quick — у бота, bot — на всю отделку: вещей много — кладёт чаще
  fork: [9, .6, .8],   // у стыка краёв решает движение: столько px пути; свой край почти поперёк, другой — вдоль: косинусы
  tap: 10, hold: 0.22, // сдвиг и время, до которых касание — тап; дольше — приколоть и сразу вести
  pop: 0.32,           // с — декор «защёлкивается»
  axis: 9,             // px — на этом пути решается: крутить или вести камеру вверх-вниз
  come: 1.9,           // с — на входе камера идёт от всей фигуры к лифу
  clear: 26,           // px — край подола держим настолько выше точек цвета
  glow: [0.42, 0.16], hush: 0.3, // открыт ярлык: края светятся (середина и размах пульса), точка «вниз» притихла
  spots: [[0, 0], [-44, -34], [44, -34], [0, -70], [-58, 40], [58, 40], [0, 64], [-24, -104], [24, -104], [-72, 92], [72, 92], [-36, 118], [36, 118]], mid: 0.47, room: 22, // px на экране высотой 844 — куда позвать с бантом: первое свободное место от середины лифа (у подола — от этой доли высоты экрана); room — просвет до соседа
};
/** Края зовут: выбрал ленту — по каждому бежит намётка, у начала — точка «бери здесь». Секунды: круг бегущего огонька, доля круга в пути, точки выскакивают одна за другой, как часто сверять, откуда вести; least — короче не зовём, px; margin — от края экрана, px; taken — край уже занят: перешить можно, зовём тише; bead — размер точки: у свободного, у занятого, у манжеты; rest — лента легла: намётка гаснет, точки остаются тихими. */
const CALL = { cycle: 2, path: .62, tail: .17, pop: .3, step: .06, look: .2, least: 24, margin: 22, taken: .34, bead: [1, .62, .74], rest: .72 };
/** Подол за кадром, а лента ему к лицу: камера сама опускается к нему один раз за шаг и возвращается. Секунды: после выбора ленты — кто сразу ведёт палец к точке, у того камеру не уводим; сколько стоит внизу. */
const GLANCE = { wait: 1.5, stay: 1.7 };
/** Края, до которых от лифа камера не достаёт. */
const LOWER = /^(hem|over|tier)/;
/** Куда смотрит камера: от лифа до подола. Числа согласованы с кадрами stage.SHOTS. */
const VIEW = { top: { pos: [0, 1.375, 2.75], at: [0, 1.147, 0], fov: 26 }, low: { pos: [0, .80, 3.55], at: [0, .30, 0], fov: 27 } };
/** Показ строчки на входе: вся фигура — камера подходит к талии и ведёт вдоль шва — рабочий кадр. Секунды; метры от шва спереди; say — реплика, секунда и длительность: пока лица нет в кадре, иначе полоска его закроет; skip — так быстро уходит, когда игрок коснулся. */
const SEAM = { say: [.5, 1.7], wait: .2, go: .5, hold: 1.1, back: .75, skip: .35, off: [0, .06, .98], slide: .13, look: -.05, fov: 26, joy: 1.5 };
/** Переделка: сшито — по старому платью сверху вниз идёт свет, и цвета просыпаются. dur — если волну начинаем сами (продолжили с черновика); waist — доля всего хода, пока свет на лифе; low — у подола осталось столько: дошла; max — дольше не ждём, с; hold — реплика; lead — через столько после неё камера идёт к шву; rest — лицо успокоилось; dots — искр по пути. */
const WAKE = { dur: 1.1, waist: .36, low: .06, max: 2.4, hold: 1.6, lead: 1.05, rest: 1.75, dots: 12 };
/** Уроки. Кусок края, по которому рука ведёт ленту: длина и самая короткая, px; rest — короче этого начатую ленту уже не ведём; front — лицом к нам, косинус; hook — заход на его начало: точка перед ним, отступ вбок и вниз, px; veil — нить показа полупрозрачна; move, close, carry, stay — с: ведёт ленту, остаток обегает край сам, несёт украшение, приколотое стоит; pin — показов «приколи»: просим, но не настаиваем; swatch, lift — образец в руке и насколько он выше пальца, px. */
const HINT = { mute: .08, run: 230, least: 70, front: .3, hook: [20, 36, 84], rest: 26, veil: .84, move: 1.8, close: .75, carry: 1.2, stay: .6, pin: 2, swatch: 58, lift: 30 };
const SAYS = { edge: { ru: 'Веди по краю', en: 'Follow the edge' }, neck: { ru: 'Веди по вырезу', en: 'Along the neckline' }, waist: { ru: 'Веди по талии', en: 'Along the waist' }, pin: { ru: 'Приколи', en: 'Pin it' } };
/** Каким словом она отзывается о шве: handsGrade().word → ключ LINES. */
const WORDS = ['wobbly', 'sewn', 'even'];
/** Линия волос, м: полоска реплики не должна опускаться ниже неё. Она у каждой своя: у Амары глаза на два сантиметра выше. */
const hairline = (h) => (h?.eye || 1.585) + .047;
/** Кадр у лифа. Чем ниже экран, тем большую его долю занимает полоска: камера берёт выше, чтобы она не легла на лицо. */
function topView(ctx) {
  const { pos, at, fov } = VIEW.top, H = ctx.stage.h, notch = notchOf(ctx);
  const m = 2 * Math.tan(fov * Math.PI / 360) * pos[2] / H, up = Math.max(0, STRIP + notch - (H / 2 - (hairline(ctx.heroine) - at[1]) / m)) * m;   // m — метров в пикселе
  return { pos: [0, pos[1] + up, pos[2]], at: [0, at[1] + up, 0], fov };
}
/** Кадр у подола: платье в пол иначе прячет край за точками цвета — камера встаёт ниже, пока все края спереди не окажутся выше roof (px). */
function lowView(ctx, edges, roof) {
  const { pos, at, fov } = VIEW.low, a = Math.tan(Math.atan2(pos[1] - at[1], pos[2]) + Math.atan((roof * 2 / ctx.stage.h - 1) * Math.tan(fov * Math.PI / 360))); let y = pos[1];
  for (let i = 0; i < edges.count; i++) { const e = edges.list[i]; for (let k = 0; k <= SEG; k++) if (e.F[k] > .3) y = Math.min(y, e.P[k * 3 + 1] + a * (pos[2] - e.P[k * 3 + 2])); }
  return { pos: [0, y, pos[2]], at: [0, at[1] + y - pos[1], 0], fov };
}
/** Какой край кому не к лицу. «Розарий» растёт вверх от подола, талии и распаха; у выреза и на манжете ему тесно. Гирлянде нужен провис: на талии и манжете его негде взять. */
const CUFFS = ['cuffL', 'cuffR'], NOT = { ruffle_self: ['center'], feather_soft: ['center', 'waist'], lace_flora: ['center'], garland_pearl: ['center', 'waist', ...CUFFS], applique_rose: ['center', 'neck', ...CUFFS] };

// ───────────────────────────── намётка ─────────────────────────────
const SEG = 72, EDGES = 12, VSZ = (SEG + 1) * 2 * EDGES;
const NEAR = .012;                                    // м: линия на столько ближе к нам, чем край ткани, — рука, прижатая к груди, её уже закрывает
const WIDE = 11, PERIOD = .031, DASH = .0092;          // px: полуширина полосы под стежком и светом · м: шаг стежка, его половина
const EVS = `attribute vec3 aB; attribute vec4 aI; attribute vec2 aC; uniform vec2 uView; varying vec4 vI; varying vec2 vC; // aI: сторона, метры вдоль края, видимость, жар; aC: доля пути от точки «бери здесь», сила зова
void main() { mat4 m = projectionMatrix * viewMatrix; vec4 a = m * vec4( position, 1. ), b = m * vec4( aB, 1. ); vec2 d = ( b.xy / b.w - a.xy / a.w ) * uView; float l = length( d ); d = l > 1e-5 ? d / l : vec2( 1., 0. ); a.xy += vec2( - d.y, d.x ) * aI.x * ${WIDE.toFixed(1)} * 2. / uView * a.w;
  vec3 v = ( viewMatrix * vec4( position, 1. ) ).xyz; vec4 c = projectionMatrix * vec4( v * ( 1. - ${NEAR.toFixed(3)} / length( v ) ), 1. ); a.z = c.z / c.w * a.w; gl_Position = aI.z < .004 ? vec4( 0., 0., 2., 1. ) : a; vI = aI; vC = aC; }`;
const EFS = `uniform float uTime, uHead; varying vec4 vI; varying vec2 vC;
void main() { float y = abs( vI.x ) * ${WIDE.toFixed(1)}, k = vI.w, c = vC.y, m = max( 1e-5, length( vec2( dFdx( vI.y ), dFdy( vI.y ) ) ) ), d = uHead - vC.x;
  float run = c * smoothstep( -.02, .01, d ) * exp( - max( d, 0. ) / ${CALL.tail.toFixed(2)} ) * smoothstep( -.03, .0, vC.x ) * smoothstep( 1.22, 1., vC.x );      // огонёк бежит от точки по краю, хвост за ним
  float r = 1.55 + .75 * c + .7 * k + 1.1 * run, x = ( fract( vI.y / ${PERIOD.toFixed(3)} - uTime * ( .3 + .5 * c ) ) - .5 ) * ${PERIOD.toFixed(3)} / m, q = length( vec2( max( abs( x ) - ${DASH.toFixed(4)} / m + r, 0. ), y ) ) - r;
  float core = smoothstep( .7, -.7, q ), rim = smoothstep( 2.9, .3, q ) * ( .46 + .36 * c ), glow = exp( - y * y / 30. ) * ( .13 * c + .72 * run + .26 * k );
  vec3 col = mix( mix( vec3( 1.24, 1.08, .82 ), vec3( 1.5, .62, .09 ), min( 1., k * 1.8 ) ), vec3( 1.75, 1.12, .42 ), min( 1., run * 1.2 ) );
  vec4 o = vec4( vec3( 1.12, .66, .17 ), 1. ) * glow; o = o * ( 1. - rim ) + vec4( .075, .022, .08, 1. ) * rim; o = o * ( 1. - core ) + vec4( col, 1. ) * core; o *= vI.z; if ( o.a < .004 ) discard; gl_FragColor = o; }`;

/** Края платья: точки в мире и на экране, поиск ближайшего, подсветка намёткой — всё одним вызовом отрисовки. */
function createEdges(ctx) {
  const list = Array.from({ length: EDGES }, () => ({ id: null, closed: false, length: 1, P: new Float32Array((SEG + 1) * 3), F: new Float32Array(SEG + 1), X: new Float32Array(SEG + 1), Y: new Float32Array(SEG + 1), heat: 0, show: 0, fit: true, call: 0, goal: 1, run: null, at: 0, bits: 0, bead: 0, pop: 0 }));      // call — сила зова сейчас, goal — нужная; run — номера точек от начала до конца видного куска, at — доля края, где стоит точка «бери здесь», bits — стрелка, bead — видимость точки, pop — когда выскочила
  const A = new Float32Array(VSZ * 3), Bn = new Float32Array(VSZ * 3), I = new Float32Array(VSZ * 4), Cl = new Float32Array(VSZ * 2), ix = []; for (let e = 0; e < EDGES; e++) for (let i = 0; i < SEG; i++) { const a = (e * (SEG + 1) + i) * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry(), U = { uView: { value: new THREE.Vector2() }, uTime: { value: 0 }, uHead: { value: 9 } }; for (const [k, a, s] of [['position', A, 3], ['aB', Bn, 3], ['aI', I, 4], ['aC', Cl, 2]]) g.setAttribute(k, new THREE.BufferAttribute(a, s).setUsage(THREE.DynamicDrawUsage)); g.setIndex(ix);
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'edges', uniforms: U, vertexShader: EVS, fragmentShader: EFS, transparent: true, depthTest: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })); mesh.frustumCulled = false; mesh.renderOrder = 78; mesh.name = 'edges'; ctx.stage.warmers?.push(Object.assign(() => mesh.clone(), { step: 'decor' }));
  const o = { pos: new THREE.Vector3(), normal: new THREE.Vector3(), tangent: new THREE.Vector3() }, S = { x: 0, y: 0, z: 0 }, V = new THREE.Vector3(); let count = 0;
  const api = {
    mesh, list, get count() { return count; },
    refresh() { const ps = ctx.garment.paths(); count = Math.min(EDGES, ps.length); for (let i = 0; i < count; i++) { const e = list[i], p = ps[i]; if (e.id !== p.id) { e.id = p.id; e.show = e.heat = e.call = e.bead = 0; e.run = null; } e.closed = p.closed; e.length = 0; } for (let i = count; i < EDGES; i++) { list[i].id = null; list[i].show = 0; } },
    get(id) { for (let i = 0; i < count; i++) if (list[i].id === id) return list[i]; return null; },
    /** Снять края с живой ткани. Лицом или спиной — по углу вокруг оси тела, у манжет — по нормали. twist — на сколько героиня повернётся в этом же кадре: подсветка не отстаёт от платья. */
    sample(twist) {
      const cam = ctx.stage.camera.position, c = Math.cos(twist), s = Math.sin(twist);
      const at0 = ctx.heroine.group.position; for (let k = 0; k < count; k++) { const e = list[k], cuff = e.id[0] === 'c' && e.id[1] === 'u'; for (let i = 0; i <= SEG; i++) { ctx.garment.at(e.id, e.closed ? (i % SEG) / SEG : i / SEG * .9999, o); const p = o.pos, n = o.normal, x = p.x * c + p.z * s, z = p.z * c - p.x * s, nx = n.x * c + n.z * s, nz = n.z * c - n.x * s; e.P[i * 3] = x; e.P[i * 3 + 1] = p.y; e.P[i * 3 + 2] = z; const dx = cam.x - x, dz = cam.z - z, l = Math.hypot(dx, dz) || 1, ox = cuff ? nx : x - at0.x, oz = cuff ? nz : z - at0.z, ol = Math.hypot(ox, oz) || 1; e.F[i] = (ox * dx + oz * dz) / l / ol; V.set(x, p.y, z); ctx.stage.project(V, S); e.X[i] = S.x; e.Y[i] = S.y; }
        const Q = e.P; let len = 0; for (let i = 3; i < Q.length; i += 3) len += Math.hypot(Q[i] - Q[i - 3], Q[i + 1] - Q[i - 2], Q[i + 2] - Q[i - 1]); e.length = e.length > .05 ? e.length + (len - e.length) * .02 : len; }      // длина — по живой ткани: на входе платье ещё не разложено и отдаёт ноль
    },
    /** Ближайшая точка края e к пальцу; around — искать только рядом с этим t. Возвращает { t, d } (один и тот же объект). */
    nearest(e, x, y, around = null, back = false) {
      let bd = 1e9, bt = 0, bf = 0; const n = SEG;
      for (let i = 0; i < n; i++) {
        const t = (i + .5) / n; let off = 0; if (around != null) { off = t - around; if (e.closed) off -= Math.round(off); if (Math.abs(off) > LAY.window) continue; } const f = (e.F[i] + e.F[i + 1]) / 2; if (!back && f < .06) continue;
        const ax = e.X[i], ay = e.Y[i], bx = e.X[i + 1] - ax, by = e.Y[i + 1] - ay, u = clamp(((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by || 1)), d = Math.hypot(ax + bx * u - x, ay + by * u - y) + Math.abs(off) * 34 + (f < .06 ? 40 : 0); if (d < bd) { bd = d; bt = (i + u) / n; bf = f; }
      }
      R.t = bt; R.d = bd; R.front = bf; return R;
    },
    /** Косинус угла между точкой края и камерой: 1 — прямо к нам, −1 — на спине. */
    facing(e, t) { return e.F[Math.round((e.closed ? t - Math.floor(t) : clamp(t)) * SEG)]; },
    /** Где точка края на экране, px. */
    screenX(e, t) { return e.X[Math.round((e.closed ? t - Math.floor(t) : clamp(t)) * SEG)]; }, screenY(e, t) { return e.Y[Math.round((e.closed ? t - Math.floor(t) : clamp(t)) * SEG)]; },
    /** Точка края в мире. */
    point(e, t, out) { let x = (e.closed ? t - Math.floor(t) : clamp(t)) * SEG, i = Math.min(SEG - 1, x | 0), f = x - i, a = i * 3; return out.set(lerp(e.P[a], e.P[a + 3], f), lerp(e.P[a + 1], e.P[a + 4], f), lerp(e.P[a + 2], e.P[a + 5], f)); },
    /** hot — край, который сейчас ведут; glow — 0..1, насколько теплее все остальные; sole — урок: ярок один этот край, остальные едва видны; head — где огонёк, доля пути. */
    draw(dt, now, on, hot, glow = 0, sole = null, head = 9) {
      let v = 0; for (let k = 0; k < EDGES; k++) {
        const e = list[k], live = k < count && e.id, lit = live && on && e.fit && e.goal > 0, call = lit && !hot && (!sole || sole === e.id) ? e.goal : 0; e.show = damp(e.show, lit || live && hot === e.id ? (sole && e.id !== sole && e.id !== hot ? HINT.mute : 1) : 0, lit ? 12 : 7, dt); e.call = damp(e.call, call, 9, dt); e.heat = damp(e.heat, live && hot === e.id ? 1 : live && e.fit ? glow : 0, 9, dt);
        const a = live && e.show > .01 ? e.show * (e.goal < 1 && hot !== e.id ? .62 : 1) : 0, [r0, r1] = e.run || [0, SEG], mid = (r0 + r1) / 2, way = Math.sign(r1 - r0) || 1;
        for (let i = 0; i <= SEG; i++) {
          const q = Math.min(SEG - 1, i) * 3, r = q + 3, p = i * 3, al = a * smooth(-.02, .3, e.F[i]), s = i / SEG * e.length * way, u = ((e.closed ? i - Math.round((i - mid) / SEG) * SEG : i) - r0) / (r1 - r0);
          for (let j = -1; j < 2; j += 2, v++) { A[v * 3] = e.P[p]; A[v * 3 + 1] = e.P[p + 1]; A[v * 3 + 2] = e.P[p + 2]; Bn[v * 3] = e.P[p] + e.P[r] - e.P[q]; Bn[v * 3 + 1] = e.P[p + 1] + e.P[r + 1] - e.P[q + 1]; Bn[v * 3 + 2] = e.P[p + 2] + e.P[r + 2] - e.P[q + 2]; I[v * 4] = j; I[v * 4 + 1] = s; I[v * 4 + 2] = al; I[v * 4 + 3] = e.heat; Cl[v * 2] = e.run ? u : -1; Cl[v * 2 + 1] = e.call; }
        }
      }
      for (const k in g.attributes) g.attributes[k].needsUpdate = true; U.uTime.value = now % 1000; U.uHead.value = head; U.uView.value.set(ctx.stage.w, ctx.stage.h);
    },
  };
  const R = { t: 0, d: 0, front: 0 };
  return api;
}

// ───────────────────────────── цвета ─────────────────────────────
const C1 = new THREE.Color(), HSL = { h: 0, s: 0, l: 0 }, SRGB = THREE.SRGBColorSpace, ch = (c, i) => parseInt(c.slice(i, i + 2), 16) / 255;
/** Насколько два цвета разные на глаз: расстояние в sRGB, 0..1,7. */
const apart = (a, b) => Math.hypot(ch(a, 1) - ch(b, 1), ch(a, 3) - ch(b, 3), ch(a, 5) - ch(b, 5)), DIFFER = .17, SEEN = .25;
/** Первый цвет палитры, который виден на этой ткани: белое кружево на айвори ложится невидимым. */
export const visibleOn = (list, fabric) => list.find((c) => apart(c, fabric.color) > SEEN) || list[0] || null;
/** Глубокий тон насыщенного цвета; у светлых и блёклых его нет — выходит муть. */
const deep = (c) => { C1.set(c).getHSL(HSL, SRGB); return HSL.s > .3 && HSL.l < .8 ? '#' + C1.setHSL(HSL.h, clamp(HSL.s * 1.05), Math.min(.3, HSL.l * .62), SRGB).getHexString() : null; };
/** Что к лицу ткани этого тона: первый — главный акцент, он же по умолчанию, если свой цвет предмета на ткани не виден. */
const ACCENT = { light: ['#d4567d', '#a9304f'], pink: ['#fff8ee', '#9c2f55', '#7f9b78'], red: ['#fff8ee', '#f2b3bd'], green: ['#fff8ee', '#e7c594'], blue: ['#fff8ee', '#cfe0ff'], plum: ['#fff8ee', '#c9a6e4'], gold: ['#fff8ee', '#8e1f3f', '#0d7458'] };
/** Пять-шесть цветов к этой ткани: свой цвет предмета, акценты к её тону, второй цвет рисунка, юбка, её глубокий тон, золото, баклажан. */
export function paletteFor(dress, it) {
  const f = byId(FABRICS, dress.fabric.bodice) || FABRICS[0], k = byId(FABRICS, dress.fabric.skirt) || f, out = [];
  for (const c of [it?.color, ACCENT[f.hue]?.[0], f.color2, ACCENT[f.hue]?.[1], k === f ? null : k.color, ACCENT[f.hue]?.[2], '#d9a845', '#fff8ee', deep(k.color), '#3b2140']) if (c && out.length < 6 && out.every((x) => apart(x, c) > DIFFER)) out.push(c.toLowerCase());
  return out;
}

/** Образец в руке: лоскут из лотка идёт за пальцем, пока лента не легла на край. */
function createSwatch(ctx, thumb) {
  let el = null; const off = () => { const e = el; el = null; if (e) e.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'forwards' }).onfinish = () => e.remove(); };
  return {
    off, move(x, y) { if (el) el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-94%) rotate(-7deg)`; },
    /** Сам лоскут; его же несёт рука в показе. */
    make(id) { const c = thumb(id), q = document.createElement('canvas'); q.width = c.width; q.height = c.height; q.getContext('2d').drawImage(c, 0, 0); q.style.cssText = `width:calc(${HINT.swatch}px*var(--k,1));border-radius:12px;box-shadow:0 0 0 2px #fff8ea,0 8px 12px rgba(47,26,53,.45)`; return q; },
    show(id, x, y) { off(); el = this.make(id); el.style.cssText += ';position:absolute;left:0;top:0;z-index:5;pointer-events:none;will-change:transform'; ctx.ui.root.append(el); this.move(x, y); },
  };
}

// ───────────────────────────── куда смотрит камера ─────────────────────────────
/** Окошко у края экрана: фигурка в платье и рамка видоискателя на лифе или на подоле. Тап — рамка и камера переезжают. На платье ничего похожего нет: точки там — только у лент. */
const LENS = `
.ta .lens{position:absolute;right:0;bottom:calc(var(--h)*.25 + 62px*var(--k));width:max(44px,calc(50px*var(--k)));height:max(76px,calc(92px*var(--k)));margin:0;padding:0;border:0;border-radius:calc(20px*var(--k)) 0 0 calc(20px*var(--k));background:var(--paper);box-shadow:inset 0 0 0 1px var(--hair),0 4px 14px -4px var(--shade);pointer-events:auto;touch-action:none;cursor:pointer;z-index:3;-webkit-tap-highlight-color:transparent;transition:transform .32s cubic-bezier(.3,1.35,.5,1),opacity .2s}
.ta .lens.off{transform:translateX(108%);opacity:0;pointer-events:none} .ta .lens.down{transform:scale(.94);transform-origin:100% 50%}
.ta .lens svg{display:block;width:100%;height:100%;overflow:visible;fill:none}`;
const LENS_ART = `<g class="up" fill="#4a2a52"><path d="M18.600 17.500q6.400 5.600 12.800 0l4.600 4.300-3.200 4.600-1.400-.9-1 10.500H19.600l-1-10.500-1.400.9-3.200-4.600z"/></g><g class="lo" fill="#4a2a52"><path d="M19.400 37.800h11.200L40.500 69q-15.500 5.600-31 0z"/></g><g class="eye" stroke="#b9853a" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"><path d="M5.500 18v-5.500a4 4 0 0 1 4-4H15M35 8.500h5.500a4 4 0 0 1 4 4V18M44.500 31v5.500a4 4 0 0 1-4 4H35M15 40.500H9.500a4 4 0 0 1-4-4V31"/></g><path class="go" stroke="#b9853a" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round" d="M20.500 79.500l4.500 4.500 4.500-4.500"/>`;
const TEXT = { low: { ru: 'Показать подол', en: 'Show the hem' }, top: { ru: 'Показать лиф', en: 'Show the bodice' } };
function createLens(ctx, fn) {
  let el = null, was = -1, on = false; const part = (c) => el.querySelector('.' + c);
  return {
    show() { if (el) return; if (!document.getElementById('lens-css')) { const s = document.createElement('style'); s.id = 'lens-css'; s.textContent = LENS; document.head.append(s); } el = document.createElement('button'); el.type = 'button'; el.className = 'lens off'; el.innerHTML = `<svg viewBox="0 0 50 92">${LENS_ART}</svg>`; ctx.ui.press ? ctx.ui.press(el, fn) : el.addEventListener('click', fn); ctx.ui.root.append(el); was = -1; on = false; },
    /** k — где камера: 0 — лиф, 1 — подол. */
    set(k, live) {
      if (!el) return; if (live !== on) { on = live; el.classList.toggle('off', !on); } k = clamp(k); if (Math.abs(k - was) < .004) return; const low = k > .5; if (was < 0 || low !== was > .5) el.setAttribute('aria-label', T(low ? TEXT.top : TEXT.low)); was = k;
      part('eye').setAttribute('transform', `translate(0 ${(k * 29.5).toFixed(2)}) `); part('up').setAttribute('opacity', lerp(1, .36, k).toFixed(3)); part('lo').setAttribute('opacity', lerp(.36, 1, k).toFixed(3)); part('go').setAttribute('transform', low ? 'rotate(180 25 81.800)' : '');
    },
    hide() { el?.remove(); el = null; },
  };
}

// ───────────────────────────── шаг ─────────────────────────────
export function createDecor(ctx) {
  const turn = createTurn(ctx), rustle = createRustle(ctx), talk = createTalk(ctx), joy = createJoy(ctx, talk, 'decor'), guard = createGuard(ctx, 'decor', talk, joy), timers = createTimers(), trail = createTrail(), edges = createEdges(ctx), points = createPoints(ctx, 1 + EDGES), lens = createLens(ctx, () => { endShow(); glances++; glancing = false; panGoal = panGoal > .5 ? 0 : 1; }), P = new THREE.Vector3(), gaze = new THREE.Vector3(), cp = new THREE.Vector3(), ca = new THREE.Vector3(), spot = { pos: new THREE.Vector3(), a: 0, at: null }; let top = VIEW.top, low = VIEW.low;
  let run = 0, order = null, waking = null, done = null, sel = null, palette = [], color = null, picked = false, lay = null, ride = null, hold = null, press = null, undo = [], pops = [], pan = 0, panGoal = 0, mode = null, thumbs = new Map(), t0 = -1, pulled = null, busyArms = false, peek = 0, cx = 0, cy = 0, acted = false, show = false, ready = false, tools = null, clock = 0, plan = null, stamp = '', ghost = null, begged = false, waived = false, asked = null, read = new Set(), aim = false, bot = false, pace = 1, forked = false, glances = 0, glancing = false, peeked = false, wave = 0, surveyed = 0;   // ready — камера доехала, можно учить; ghost — лента или украшение показа; begged, waived — «приколи» уже просили; не захотел; asked — чей ярлык открыт; aim — в руке то, что ему подходит; pace — темп бота; glances — номер показа подола: сменился — прежний отменён; peeked — подол уже показали; wave — с какого мига зовут края
  const item = (id) => byId(TRIMS, id) || byId(DECOR, id), isTrim = (id) => !!byId(TRIMS, id), finish = (r) => { const f = done; done = null; f?.(r); }, g = () => ctx.garment;
  const counsel = createCounsel(ctx, 'decor', joy, timers, { any: true, free: () => !!done && !bot && !asked && !lay && !hold && !ride && !pulled && !press && !show, key: () => [...g().dress.trims.map((q) => q.kind + q.path), ...g().dress.decor.map((q) => q.kind)].join() }), lease = createLease(ctx, ['trim', 'decor'], (id) => { endShow(); settle(); pick(id); wear(id); }), { open } = counsel;
  const thumb = (id) => { const tone = toneOf(id), key = id + (tone || ''); if (!thumbs.has(key)) thumbs.set(key, ctx.M.thumb(id, 192, tone)); return thumbs.get(key); };      // образец того цвета, каким вещь ляжет на эту ткань
  const swatch = createSwatch(ctx, thumb), goods = () => ctx.core.shelf?.(ctx.save, order, 'decor') || [...TRIMS, ...DECOR].map((t) => t.id);      // что в лотке и в каком порядке — решают правила: в первом заказе с отделкой вещей шесть
  const chipsTop = () => { const e = document.querySelector('.l-chips:not([hidden])'), r = e && e.getBoundingClientRect(), o = ctx.ui.root?.getBoundingClientRect?.(); return r && o && r.height > 20 ? r.top - o.top : trayTop() - 56; };
  const trayTop = () => { const e = document.querySelector('.l-tray:not([hidden])'), r = e && e.getBoundingClientRect(), o = ctx.ui.root?.getBoundingClientRect?.(); return r && o && r.height > 40 ? r.top - o.top : ctx.stage.h * .75; };

  function tray() { const o = open(), rent = lease.offer(); ctx.ui.tray({ items: lease.arrange(goods()).map((id) => ({ id, thumb: thumb(id), locked: !o.has(id), price: item(id).price, on: id === sel, ...(rent.includes(id) && { loan: true }) })), onPick: choose, onPull, onBuy: buy, onLoan: (id) => lease.take(id) }); }
  function chips() { const list = tools.chips ? palette.map((c) => ({ id: c, icon: c, on: c === color })) : []; if (undo.length || acted) list.unshift({ id: 'undo', icon: 'undo', on: false }); ctx.ui.chips(list.length ? list : null, (id) => { endShow(); if (id === 'undo') back(); else { color = id; picked = true; recolor(); chips(); } }); }
  /** Пока цвет не выбран рукой — подбирается к ткани места, куда кладём. */
  function suit(part) { if (picked || !palette.length) return; const c = visibleOn(palette, byId(FABRICS, g().dress.fabric[part]) || FABRICS[0]); if (c !== color) { color = c; chips(); } }
  /** Камера у шва: side −1…1 — сколько прошла вдоль талии. */
  function atSeam(side, dur) { g().at('waist', 0, S3); const p = S3.pos, [x, y, z] = SEAM.off; ctx.stage.rig.free(cp.set(p.x + x + side * SEAM.slide, p.y + y, p.z + z), ca.set(p.x + side * SEAM.slide * .45, p.y + SEAM.look, p.z), SEAM.fov, dur); }
  /** В рабочий кадр; доехали — рука может показывать, что делать. */
  function toWork(dur) { ctx.stage.rig.free(cp.set(...top.pos), ca.set(...top.at), top.fov, dur); timers.after(dur + .2, () => { ready = true; if (aim) glow(); }); }      // место для броши искали, пока камера ехала, — ищем заново
  /** Показ окончен или игрок коснулся. */
  function endShow(dur = SEAM.skip) { if (!show) return; show = false; toWork(dur); }
  const partOf = (path) => (path === 'hem' || path.startsWith('tier') ? 'skirt' : path.startsWith('cuff') ? 'sleeve' : path.startsWith('over') ? 'over' : 'bodice');
  function choose(id) { endShow(); pick(id); glance(); }
  function pick(id) {
    sel = id; rested = Infinity; const it = item(id), colored = isTrim(id) ? it.color : it.tint; palette = colored ? paletteFor(g().dress, isTrim(id) ? it : null) : []; picked = false; color = palette.length ? visibleOn(palette, byId(FABRICS, g().dress.fabric.bodice) || FABRICS[0]) : null; last = null;
    let here = false; for (let i = 0; i < edges.count; i++) { const e = edges.list[i]; e.fit = !(NOT[id] || []).includes(e.id); if (e.fit && !/^(hem|over|tier)/.test(e.id)) here = true; } if (isTrim(id) && !here) panGoal = 1;      // этой ленте место только на подолах — камера сама опускается к ним
    call(); glow(); tray(); chips();
  }
  /** Взяли за ролик — сразу на неё: лента обегает лучший край сама, украшение — на свободное место. */
  function wear(id) {
    if (isTrim(id)) { const to = shore(id); if (!to) return glance(); begin(to.e, to.run[0] / SEG, 0, 0); return release(); } const at = freeSpot(), q = at && pinAt(...at); if (q) place(q);
  }
  function buy(id) { endShow(); const r = ctx.core.buy(ctx.save, id); if (!r.ok) { ctx.haptic?.('tick'); shake(id); return; } ctx.save = r.save; ctx.audio?.play('coin'); ctx.haptic?.('pop'); ctx.ui.coins(r.save.coins); choose(id); }
  let last = null, rested = Infinity;                  // last — последнее положенное: ему сразу меняет цвет точка; rested — с этого мига намётка погашена: белые стежки на готовом платье похожи на недошитые
  /** Что отменить: by — вещь, о которой речь; её же назовёт булавка характера. */
  const keep = (by, fn) => undo.push({ by, fn }), kindOf = (id) => g().dress.decor.find((q) => q.id === id)?.kind;
  function recolor() { if (!last) return; const l = last, before = l.color; if (l.trim) g().setTrim(l.id, { color }); else g().setDecor(l.id, { color }); l.color = color; keep(null, () => { if (l.trim) g().setTrim(l.id, { color: before }); else g().setDecor(l.id, { color: before }); l.color = before; }); ctx.audio?.play('pop', { gain: .6 }); }
  function back() {
    const l = lay || ride; if (l) { unlay(l); ctx.audio?.play('fall', { gain: .6 }); joy.check(order, '', l.kind); chips(); return; }     // лента ещё ложится — снимаем её
    const u = undo.pop(); if (!u) { ctx.haptic?.('tick'); return; } u.fn(); last = null; rested = Infinity; ctx.audio?.play('fall', { gain: .6 }); joy.check(order, '', u.by); chips(); counsel.mark(); }

  // ── края зовут ──
  /** Сколько края path уже закрыто лентой: любой или вида kind. */
  const cover = (path, kind = null) => g().dress.trims.reduce((q, t) => (t.path === path && (!kind || t.kind === kind) && t.id !== ghost?.id ? q + Math.abs((t.t1 ?? 1) - (t.t0 || 0)) : q), 0);
  /** Взяли ленту: намётка вспыхивает разом, точки выскакивают одна за другой. */
  function call() { wave = clock; let n = 0; for (let i = 0; i < edges.count; i++) { const e = edges.list[i]; e.show = e.call = 0; e.pop = clock + CALL.step * n++; } survey(); }
  /** Откуда вести по каждому краю, что виден спереди: от конца такой же ленты или с левого (у распаха — с верхнего) края. Закрыт такой же лентой целиком — звать незачем. */
  function survey() {
    surveyed = clock; for (let i = 0; i < edges.count; i++) {
      const e = edges.list[i]; e.run = null; const mine = e.fit ? cover(e.id, sel) : 9; e.goal = mine >= LAY.close ? 0 : cover(e.id) > .5 ? CALL.taken : 1; if (!e.goal) continue; const all = front(e, 1e9, CALL.least); if (!all) continue;
      const q = mine ? onward(e, sel, all) : all; if (q.length < 2) continue; e.run = [q[0], q.at(-1)]; e.at = q[0] / SEG; const k = q[Math.min(q.length - 1, 2)] / SEG, dx = edges.screenX(e, k) - edges.screenX(e, e.at), dy = edges.screenY(e, k) - edges.screenY(e, e.at); e.bits = Math.abs(dx) >= Math.abs(dy) * .8 ? (dx > 0 ? 8 : 4) : dy > 0 ? 2 : 1;
    }
  }
  /** Точки «бери здесь». live — зовут; calm — лента легла: точки стоят тихо. */
  function beads(dt, now, live, calm, sole) {
    for (let i = 0; i < EDGES; i++) {
      const e = edges.list[i], on = live && i < edges.count && !!e.run && e.goal > 0 && (!sole || sole === e.id); e.bead = damp(e.bead, on ? 1 : 0, on ? 13 : 22, dt); if (e.bead < .02 || !e.id) { points.set(1 + i, P, 0, 0, 0, 0); continue; }
      const full = e.goal < 1, [free, busy, cuff] = CALL.bead, size = full || calm ? busy : e.id.startsWith('cuff') ? cuff : free, born = ease.back(clamp((now - e.pop) / CALL.pop)); edges.point(e, e.at, P); points.set(1 + i, P, Math.max(0, born) * size, full || calm ? 0 : 2, e.bead * (calm || full ? CALL.rest : 1), full || calm ? 0 : e.bits);
    }
  }
  /** Точка под пальцем: тот край и поведём, хоть рядом и проходит другой. */
  function beadAt(x, y) { let best = null, bd = LAY.near; for (let i = 0; i < edges.count; i++) { const e = edges.list[i]; if (e.bead < .3 || !e.run || !e.fit) continue; const d = Math.hypot(edges.screenX(e, e.at) - x, edges.screenY(e, e.at) - y); if (d < bd) { bd = d; best = { e, t: e.closed ? e.at - Math.floor(e.at) : clamp(e.at) }; } } return best; }
  /** Подол за кадром, а он свободен и лента ему к лицу: камера показывает его сама — один раз за шаг — и возвращается. */
  function glance() {
    const n = ++glances, idle = () => !bot && !lay && !ride && !hold && !pulled && !press && !show; if (peeked || !idle() || !tools.chips || !isTrim(sel) || panGoal > .5 || ctx.learn?.need?.('edge') || !edges.list.slice(0, edges.count).some((e) => e.fit && LOWER.test(e.id) && cover(e.id) <= .5)) return;
    timers.after(GLANCE.wait, () => { if (n !== glances || !idle() || asked || panGoal > .5) return; peeked = glancing = true; panGoal = 1; wave = clock; ctx.audio?.play('whoosh', { gain: .22, rate: 1.3 }); log('event', 'glance', sel); timers.after(GLANCE.stay, () => { if (!glancing) return; glancing = false; if (idle()) { panGoal = 0; wave = clock; } }); });
  }
  /** Палец на платье: показ подола кончился, камера замерла там, где он её застал, — край из-под пальца не уедет. */
  function freeze() { glances++; if (glancing) { glancing = false; panGoal = pan; } }

  // ── лента ──
  /** Лента, что ещё ложится, снята; продолжала прежнюю — та какой была. */
  function unlay(l) { lay = ride = null; if (l.old) g().setTrim(l.id, { t0: l.old.t0, t1: l.old.t1 }); else g().removeTrim(l.id); last = null; arms(false); }
  function edgeAt(x, y, r = LAY.near) { let best = null, bd = r, bt = 0; for (let i = 0; i < edges.count; i++) { const e = edges.list[i]; if (!e.fit) continue; const q = edges.nearest(e, x, y); if (q.d < bd) { bd = q.d; best = e; bt = q.t; } } return best && { e: best, t: bt }; }
  function begin(e, t, x, y) {
    swatch.off(); acted = true; suit(partOf(e.id)); const it = item(sel); let old = null, from = e.closed ? t : dock(e, t), at = t;
    for (const q of g().dress.trims) if (q.path === e.id && q.kind === sel && Math.abs(q.t1 - q.t0) < LAY.close) for (const [a, b] of [[q.t1, q.t0], [q.t0, q.t1]]) { let d = t - a; if (e.closed) d -= Math.round(d); if (Math.abs(d) < .05) { old = { id: q.id, t0: q.t0, t1: q.t1 }; from = b; at = t = a; } }   // начал у конца прежней — продолжает её
    if (!old) at = from;                                 // от конца края лента сама догоняет палец
    const id = old ? old.id : g().addTrim({ kind: sel, path: e.id, t0: at, t1: at + .0005, color: it.color ? color : null });
    lay = { id, e, old, floor: trayTop(), t0: from, t, vis: at, x, y, sum: 0, spd: 0, kind: sel, color, moved: false, a: t }; ctx.audio?.play('pin', { gain: .6 }); ctx.haptic?.('tick'); log('event', 'trim.start', sel + '@' + e.id);
  }
  /** Конец незамкнутого края притягивает: t у самого конца → сам конец. */
  function dock(e, t) { const s = Math.min(LAY.snap / e.length, .2); return t < s ? 0 : t > 1 - s ? 1 : t; }
  function put(l) { const a = Math.min(l.t0, l.vis), b = Math.max(l.t0, l.vis, a + .0005); g().setTrim(l.id, { t0: a, t1: b }); }
  /** Лента идёт за пальцем; у бока героиня поворачивается ему навстречу. */
  function follow(l, dt) {
    const e = l.e, q = edges.nearest(e, l.x, l.y, l.t, true); if (q.d < LAY.keep + 40) { let d = q.t - l.t; if (e.closed) d -= Math.round(d); l.t += clamp(d, -LAY.window, LAY.window); if (!e.closed) { const q = dock(e, clamp(l.t)); l.t = q === l.t0 ? clamp(l.t) : q; } }
    const was = l.vis; l.vis = damp(l.vis, l.t, LAY.follow, dt); const run = Math.abs(l.vis - was) * e.length; l.sum += run; l.spd = damp(l.spd, run / Math.max(dt, 1e-3), 12, dt); beat(l); put(l);
    const way = Math.sign(l.t - l.t0), f = Math.min(edges.facing(e, l.t), edges.facing(e, l.t + way * LAY.ahead / 2), edges.facing(e, l.t + way * LAY.ahead)), sx = edges.screenX(e, l.t), off = sx - ctx.stage.w / 2, rim = (edges.screenX(e, l.t + way * .03) - sx) * off > 0 ? smooth(...LAY.rim, Math.abs(off) / ctx.stage.w) : 0, w = way && e.id !== 'center' ? LAY.turn * Math.max(rim, smooth(LAY.edge, LAY.side, f)) : 0; edges.point(e, l.t, P);
    if (w > .02) turn.push((e.id[1] === 'u' ? -Math.sign(P.x - ctx.heroine.group.position.x) : -way) * w * dt);     // край идёт по u — героиня поворачивается ему навстречу
    const sy = edges.screenY(e, l.t + way * .03); if (sy > l.floor - LAY.sink) panGoal = Math.min(1, panGoal + LAY.pan * dt); else if (sy < LAY.rise) panGoal = Math.max(0, panGoal - LAY.pan * dt);
    if (Math.abs(l.t - l.t0) >= LAY.close) shut(l);
  }
  function beat(l) { while (l.sum > LAY.beat) { l.sum -= LAY.beat; l.n = (l.n || 0) + 1; ctx.audio?.play('lace', { gain: clamp(.25 + l.spd * .5, .25, .8), rate: clamp(.9 + l.spd * .25, .9, 1.35), n: l.n }); if (l.n % 3 === 0) ctx.haptic?.('stitch'); } }
  /** Замкнулась (или дошла до конца незамкнутого края): последний кусочек дотягивается сам, по краю пробегает свет. */
  function shut(l) {
    const s = Math.sign(l.t - l.t0) || 1; if (!l.e.closed) l.t0 = s > 0 ? 0 : 1; l.vis = l.t = l.t0 + s; put(l); lay = null; ride = null; commit(l); ctx.audio?.play('perfect'); ctx.haptic?.('big'); edges.point(l.e, l.t0, P); ctx.stage.fx.ring(P, { r: .12 });
    for (let i = 0; i < 10; i++) timers.after(i * .035, () => { edges.point(l.e, l.t0 + s * i / 10, P); ctx.stage.fx.sparkle(P, { n: 4, size: .8, spread: .03 }); }); timers.after(.5, () => turn.to(0, 2.6)); log('event', 'trim.closed', l.kind + '@' + l.e.id);
  }
  function commit(l) {
    const d = g(), a = Math.min(l.t0, l.vis), b = Math.max(l.t0, l.vis), gone = d.dress.trims.filter((q) => q.id !== l.id && q.path === l.e.id && q.kind === l.kind && q.t0 >= a - .02 && q.t1 <= b + .02).map((q) => ({ ...q })); for (const q of gone) d.removeTrim(q.id);
    keep(l.kind, () => { if (l.old) d.setTrim(l.id, { t0: l.old.t0, t1: l.old.t1 }); else d.removeTrim(l.id); for (const q of gone) d.addTrim(q); }); last = { trim: true, id: l.id, color: l.color }; rested = clock + LAY.linger; arms(false); joy.check(order, '', l.kind); chips(); if (aim) glow(); tutor.done('edge'); counsel.weigh();
  }
  function arms(on) { if (busyArms === on) return; busyArms = on; ctx.heroine.play(on ? 'arms' : 'idle', { fade: .4 }); }

  // ── декор ──
  function pinAt(x, y) { const q = g().pick(ctx.stage.ray(x, y)); return q; }
  function addAt(q) { acted = true; suit(q.part); const it = item(sel), id = g().addDecor({ kind: sel, part: q.part, u: q.u, v: q.v, scale: .25, rot: 0, color: it.tint ? color : null }); pops.push({ id, t: 0, a: .25, b: 1 }); P.copy(q.pos); ctx.stage.fx.sparkle(P, { n: it.tags.includes('gem') || it.tags.includes('pearls') ? 10 : 5, size: .8, spread: .03 }); ctx.audio?.play(it.tags.includes('gem') || it.tags.includes('pearls') ? 'gem' : 'pop'); ctx.haptic?.('pop'); last = { id, color }; look(q.pos, 1.1); log('event', 'decor', sel + '@' + q.part); return id; }
  function place(q) { const id = addAt(q); keep(sel, () => g().removeDecor(id)); joy.check(order, '', sel); chips(); if (aim) glow(); tutor.done('pin'); counsel.weigh(); return id; }
  const pop = (id, b, a = null) => { const i = pops.findIndex((p) => p.id === id), d = g().dress.decor.find((x) => x.id === id); if (i >= 0) pops.splice(i, 1); pops.push({ id, t: 0, a: a ?? d?.scale ?? 1, b }); };
  function grab(id) { const d = g().dress.decor.find((x) => x.id === id); if (!d) return null; hold = { id, from: { part: d.part, u: d.u, v: d.v }, out: false }; pop(id, 1.14); ctx.audio?.play('tap', { gain: .6 }); ctx.haptic?.('tick'); last = { id, color: d.color }; return hold; }
  /** Декор под пальцем: ближайшая точка платья на пути от пальца к фигуре; над лотком — сжимается, «отколется». */
  function carry(x, y) {
    const out = y > trayTop() - 6; if (out !== hold.out) { hold.out = out; pop(hold.id, out ? .5 : 1.14); ctx.haptic?.('tick'); } if (out && !hold.fresh) return; ctx.stage.project(P.set(0, lerp(1.1, .4, pan), 0), S); for (let i = 0; i < 7; i++) { const k = i / 7, q = pinAt(lerp(x, S.x, k), lerp(Math.min(y, trayTop() - 10), S.y, k)); if (q) { g().setDecor(hold.id, { part: q.part, u: q.u, v: q.v }); return; } }
  }
  function drop(x, y) {
    const h = hold, by = kindOf(h.id); hold = null; if (h.out) { const d = { ...g().dress.decor.find((q) => q.id === h.id), scale: 1 }; g().removeDecor(h.id); if (!h.fresh) { keep(by, () => { g().addDecor({ ...d, ...h.from }); }); acted = true; } ctx.audio?.play('fall'); last = null; } else { pop(h.id, 1); ctx.audio?.play('pin', { gain: .8 }); ctx.haptic?.('pop'); const { from, id } = h; keep(by, h.fresh ? () => g().removeDecor(id) : () => g().setDecor(id, from)); acted = true; if (h.fresh) tutor.done('pin'); } joy.check(order, '', by); chips(); if (aim) glow(); if (h.fresh && !h.out) counsel.weigh();
  }
  /** Касание отняла система: что было в руке — как не бывало. Новое украшение исчезает, старое — на прежнем месте, лента снята; пожелание, что успело налиться, обрадует ещё раз. */
  function lose() {
    const h = hold, l = lay; hold = press = pulled = null; mode = null; swatch.off(); if (h) { last = null; if (h.fresh) { g().removeDecor(h.id); pops = pops.filter((p) => p.id !== h.id); } else { g().setDecor(h.id, h.from); pop(h.id, 1); } }
    if (l) { unlay(l); timers.after(.9, () => { if (!lay && !turn.on) turn.to(0, 2.4); }); } if (h || l) { joy.check(order, 'lost'); chips(); if (aim) glow(); }
  }
  const S = { x: 0, y: 0 };
  let lookTill = 0; const look = (p, sec) => { if (joy.guess) { if (lay) return; sec = Math.min(sec, LAY.glance); } gaze.set(p.x * 1.4, Math.max(p.y, 1.18), Math.abs(p.z) + .55); lookTill = sec; ctx.heroine.look(gaze); };

  // ── лоток: вытянул предмет — он сразу на платье под пальцем; ленту — ведёт к краю ──
  function onPull(id, x, y, phase) {
    if (phase === 'move') joy.touch(x, y);
    if (phase === 'start') { endShow(); if (!open().has(id)) return false; if (sel !== id) choose(id); pulled = { id, trim: isTrim(id), x0: x, y0: y, x, y, still: 0, near: null }; if (pulled.trim) swatch.show(id, x, y - HINT.lift); else { ctx.stage.project(P.set(0, lerp(1.0, .3, pan), 0), S); const q = pinAt(S.x, S.y); if (q) { hold = { id: addAt(q), fresh: true, out: false }; carry(x, y); if (joy.guess) joy.check(order, 'held', id); } } return false; }
    if (!pulled) return; if (phase === 'move') { if (hold) carry(x, y); else if (lay) { lay.x = x; lay.y = y; lay.moved = true; } else if (pulled.trim) { swatch.move(x, y - HINT.lift); seek(x, y); } return; }
    if (phase === 'cancel') return lose(); const { trim } = pulled; pulled = null; swatch.off(); if (hold) return drop(x, y); if (trim && !lay) { const n = calledEdge(id, x, y - 10, LAY.near) || edgeAt(x, y - 10); if (n) begin(n.e, n.t, x, y); } if (lay) release();      // донёс до края и отпустил — лента обежит его сама
  }
  /** Край, по которому рука только что звала вести эту же ленту: рядом с ним он важнее соседних — у середины выреза ближе бывает планка. */
  const calledEdge = (id, x, y, r) => { const e = plan?.sole && plan.key?.startsWith(id + '@') ? edges.get(plan.sole) : null; if (!e?.fit) return null; const q = edges.nearest(e, x, y); return q.d < r ? { e, t: q.t } : null; };
  /** Лента из лотка ищет край. По дороге к вырезу палец пересекает талию, идёт вдоль распаха и планки, минует манжету — эти не цепляются: нужен край, вдоль которого повели, свернув с пути. */
  function seek(x, y) {
    const p = pulled, R = LAY.reach, dx = x - p.x, dy = y - p.y, l = Math.hypot(dx, dy); if (l < R.step) return; p.x = x; p.y = y; p.still = 0; const n = calledEdge(p.id, x, y - 10, R.r) || edgeAt(x, y - 10, R.r); if (!n) { p.near = null; return; }
    const { e, t } = n, tx = edges.screenX(e, t + .02) - edges.screenX(e, t - .02), ty = edges.screenY(e, t + .02) - edges.screenY(e, t - .02), ux = x - p.x0, uy = y - p.y0, long = Math.hypot(tx, ty), sx = edges.screenX(e, t), sy = edges.screenY(e, t); if (long < R.thin || Math.abs(dx * tx + dy * ty) < R.along * l * long) { p.near = null; return; }
    if (p.near?.e !== e) p.near = { e, t, run: 0 }; else p.near.run += Math.min(l, Math.hypot(sx - p.near.x, sy - p.near.y)); p.near.x = sx; p.near.y = sy;      // меряем, сколько прошли по самому краю: мимо торца талии палец идёт, а место на ней то же
    if (dx * ux + dy * uy < R.turn * l * Math.hypot(ux, uy) || /^(neck|waist|hem|tier)/.test(e.id) && p.near.run >= R.run) take(e, p.near.t);
  }
  const take = (e, t) => { begin(e, t, pulled.x, pulled.y); lay.moved = true; arms(true); };
  /** Палец лёг у стыка (в середине выреза начинается ещё и распах), а повёл вдоль другого края — лента ложится по тому. */
  function fork(x, y) {
    const l = lay, dx = x - cx, dy = y - cy, n = Math.hypot(dx, dy), [, own, other] = LAY.fork, along = (e, t) => { const tx = edges.screenX(e, t + .02) - edges.screenX(e, t - .02), ty = edges.screenY(e, t + .02) - edges.screenY(e, t - .02); const c = (dx * tx + dy * ty) / (n * (Math.hypot(tx, ty) || 1)); return !e.closed && (t < .05 ? c < 0 : t > .95 && c > 0) ? 0 : Math.abs(c); };      // от конца края «вдоль» — это внутрь
    if (along(l.e, edges.nearest(l.e, cx, cy).t) > own) return; let best = null, bc = other, bt = 0; for (let i = 0; i < edges.count; i++) { const e = edges.list[i]; if (e === l.e || !e.fit) continue; const { d, t } = edges.nearest(e, cx, cy); if (d > LAY.near) continue; const c = along(e, t); if (c > bc) { bc = c; best = e; bt = t; } }
    if (best) { unlay(l); begin(best, bt, x, y); }
  }
  function release() {
    const l = lay; lay = null; if (!l) return; if ((!l.moved || Math.abs(l.t - l.a) * l.e.length < .03) && !l.old) { ride = Object.assign(l, { k: 0, a: l.t0, b: l.vis, sec: LAY.ride }); return; }
    l.vis = l.t; put(l); if (whole(l)) { ride = Object.assign(l, { k: 0, a: l.t0, b: l.vis, flow: true, sec: lerp(...LAY.run, clamp(1 - Math.abs(l.vis - l.t0))) }); arms(false); ctx.haptic?.('tick'); return; }
    commit(l); ctx.audio?.play('pin', { gain: .6 }); timers.after(.9, () => { if (!lay && !turn.on) turn.to(0, 2.4); });
  }
  /** Лента закрыла почти всё, что видно: вести её по спине не просим. */
  function whole(l) {
    const e = l.e, a = Math.min(l.t0, l.vis), b = Math.max(l.t0, l.vis); if (b - a >= LAY.whole[1]) return true; let all = 0, got = 0;
    for (let i = 0; i < SEG; i++) { if ((e.F[i] + e.F[i + 1]) / 2 < LAY.face) continue; const t = (i + .5) / SEG, w = Math.hypot(e.X[i + 1] - e.X[i], e.Y[i + 1] - e.Y[i]); all += w; if ((e.closed ? [-1, 0, 1] : [0]).some((q) => t + q > a && t + q < b)) got += w; } return all > 0 && got / all >= LAY.whole[0];
  }
  /** Лента ещё бежит сама, а игрок уже занят другим — она ложится целиком сейчас же. */
  function settle() { const l = ride; if (!l) return; ride = null; const back = l.b < l.a; if (l.e.closed) l.vis = l.t = l.t0 + (back ? -1 : 1); else { l.t0 = back ? 1 : 0; l.vis = l.t = back ? 0 : 1; } put(l); commit(l); }

  /** Палец лёг на то, что несла рука: лента ложится за ним дальше с того же начала, вещь из лотка — уже у него. */
  function reclaim(x, y) {
    const quiet = tutor.soft, s = trail.take(x, y, quiet); if (!s?.ripe || s.d > (quiet ? TRAIL.tip : TRAIL.wide)) return false; if (sel !== s.id) pick(s.id); log('input', 'reclaim', s.id);
    if (s.k < s.on) { onPull(s.id, x, y, 'start'); if (pulled) Object.assign(pulled, { hand: true, x0: s.way[0][0], y0: s.way[0][1] }); return true; }
    const { e, a } = s, q = edges.nearest(e, x, y, lerp(a, s.t, clamp((s.k - s.on) / Math.max(1e-6, s.way.at(-1)[2] - s.on))), true).t; begin(e, a, x, y); let d = q - a; if (e.closed) d -= Math.round(d); if (d * (s.t - a) > 0) { lay.t = lay.vis = lay.a = e.closed ? lay.t0 + d : q; put(lay); } return true;
  }
  function pointer(type, x, y, now, lost) {
    if (type !== 'up') joy.touch(x, y); else if (lost) { if (mode === 'turn') turn.up(now, true); else turn.reset(); return lose(); }
    if (pulled?.hand && type !== 'down') return onPull(sel, x, y, type === 'move' ? type : 'end');
    if (type === 'down') {
      freeze(); if (show) return endShow();
      cx = x; cy = y; mode = null; press = null; settle(); if (reclaim(x, y)) return; const id = g().pickDecor(ctx.stage.ray(x, y)); if (id && grab(id)) return;
      if (isTrim(sel)) { const b = beadAt(x, y), n = b || edgeAt(x, y); if (n) { const t = b ? edges.nearest(b.e, x, y).t : 0; begin(n.e, n.t, x, y); forked = false; if (b && !lay.old) { const d = t - lay.t0; lay.a = lay.t0 + (b.e.closed ? d - Math.round(d) : d); } return; } } press = { x, y, at: now }; turn.down(x, now); return;
    }
    if (type === 'move') {
      if (hold) { carry(x, y); return; } if (lay) { const way = Math.hypot(x - cx, y - cy); if (!forked && way > LAY.fork[0]) { forked = true; fork(x, y); } lay.x = x; lay.y = y; if (!lay.moved && way > 5) { lay.moved = true; arms(true); } return; } if (!press) return;
      if (!mode && Math.hypot(x - press.x, y - press.y) > LAY.axis) { mode = Math.abs(y - press.y) > Math.abs(x - press.x) * 1.2 ? 'pan' : 'turn'; }
      if (mode === 'turn') turn.move(x, now); else if (mode === 'pan') { panGoal = clamp(panGoal - (y - cy) / (ctx.stage.h * .5)); } cx = x; cy = y; return;
    }
    if (hold) drop(x, y); else if (lay) release(); else if (press) { if (mode === 'turn') turn.up(now); else { turn.reset(); if (!mode && sel && !isTrim(sel)) { const q = pinAt(x, y); if (q) place(q); } } } press = null; mode = null;
  }
  function update(dt, now) {
    clock = now; trail.clear(); if (t0 < 0) t0 = now; timers.update(now); tutor.update(now); if (pulled?.trim && !lay && (pulled.still += Math.min(dt, .04)) > LAY.reach.stop) { const n = calledEdge(pulled.id, pulled.x, pulled.y - 10, LAY.reach.r) || edgeAt(pulled.x, pulled.y - 10, LAY.reach.r); if (n) take(n.e, n.t); } talk.update(now); joy.update(now); guard.update(now); counsel.update(!!asked); lease.update(!!done && !lay && !ride && !hold && !pulled && !press && !ghost && !waking, now); if (waking) dawning(dt); turn.update(dt); rustle.update(dt); const twist = turn.rate * dt; edges.sample(twist);
    if (lay && lay.moved) { const { kind } = lay; follow(lay, dt); if (now - peek > (joy.guess ? LAY.eager : LAY.peek)) { peek = now; joy.check(order, 'held', kind); } if (lay) { edges.point(lay.e, lay.t, P); look(P, .4); } }
    if (ride) { const l = ride; l.k = Math.min(1, l.k + dt / (bot ? LAY.quick * pace : l.sec)); if (!bot && now - peek > LAY.peek) { peek = now; joy.check(order, 'held', l.kind); } const full = l.e.closed ? 1 : 0, back = l.b < l.a, go = l.flow ? 1 - (1 - l.k) ** 2 : smooth(0, 1, l.k); if (full) { const was = l.vis; l.vis = l.t = lerp(l.b, l.t0 + (back ? -1 : 1), go); l.spd = 1; l.sum += Math.abs(l.vis - was) * l.e.length; beat(l); put(l); if (l.k >= 1) shut(l); } else { const s = go; l.t0 = lerp(l.a, back ? 1 : 0, s); l.vis = l.t = lerp(l.b, back ? 0 : 1, s); put(l); if (l.k >= 1) { ride = null; commit(l); ctx.audio?.play('perfect', { gain: .7 }); } } }
    if (press && !mode && !isTrim(sel) && now - press.at > LAY.hold) { const q = pinAt(press.x, press.y); press = null; if (q) { turn.reset(); hold = { id: addAt(q), fresh: true, out: false }; pop(hold.id, 1.14, .25); } }
    for (let i = pops.length - 1; i >= 0; i--) { const p = pops[i]; p.t = Math.min(1, p.t + dt / LAY.pop); const u = p.t - 1, k = 1 + 2.7 * u * u * u + 1.7 * u * u; g().setDecor(p.id, { scale: lerp(p.a, p.b, k) }); if (p.t >= 1) pops.splice(i, 1); }
    if (lookTill > 0) { lookTill -= dt; if (lookTill <= 0) ctx.heroine.look(null); }
    // Камера между лифом и подолом: ведётся вертикальным свайпом или окошком у правого края.
    if (Math.abs(pan - panGoal) > .0015) { if (pan < .01) low = lowView(ctx, edges, chipsTop() - LAY.clear); pan = damp(pan, panGoal, 7, dt); const k = pan, a = top, b = low; ctx.stage.rig.free(cp.set(0, lerp(a.pos[1], b.pos[1], k), lerp(a.pos[2], b.pos[2], k)), ca.set(0, lerp(a.at[1], b.at[1], k), 0), lerp(a.fov, b.fov, k), .12); }
    if (now - surveyed > CALL.look && !lay && !ride) survey(); const trims = isTrim(sel), hot = lay ? lay.e.id : ride ? ride.e.id : null, sole = !bot && ctx.learn?.need?.('edge') ? soleEdge() : null, still = Math.abs(pan - panGoal) < .03 && !turn.on && turn.facing > .9, loop = ((now - wave) % CALL.cycle) / (CALL.cycle * CALL.path), head = loop < 1.4 ? loop : 9;
    edges.draw(dt, now, trims && !hold && !show && (now < rested || !!hot || !!pulled || aim), hot, aim ? LAY.glow[0] + LAY.glow[1] * Math.sin(now * 5) : 0, sole, head); if (show) t0 = now;
    beads(dt, now, trims && !show && !lay && !ride && !hold && !pulled && still && !ghost, now >= rested && !aim, sole);
    lens.set(pan, !bot && !show && now - t0 > .9 && (tools.chips || panGoal > .5 || pan > .5) && !(tutor.on && !tutor.soft));
    { const q = aim && !trims && spot.at ? pinAt(...spot.at) : null; if (q) spot.pos.copy(q.pos).addScaledVector(q.normal, .01); spot.a = damp(spot.a, q ? 1 : 0, 12, dt); points.set(0, spot.pos, .4 + .75 * spot.a, 2, spot.a, 0); } points.flush(now);     // место для банта: латунная точка на лифе
  }
  /** Переделка сшита: волна цвета уже идёт или начинаем её сами. then — когда она дошла до подола. */
  function wake(then) {
    const raw = (name) => { /* первый с этим именем — сама деталь, второй — прежняя ткань, что под ней гаснет */ let m = null; g().group.traverse((o) => { if (!m && o.name === 'garment:' + name) m = o; }); return () => m?.material?.userData?.u?.raw ?? 0; }; if (raw('skirt')() < .5) { g().setState('pinned', { dur: 0 }); g().setState('sewn', { dur: WAKE.dur }); }
    ctx.heroine.face('wow', .15); ctx.audio?.play('wake'); g().at('neck', 0, S3); const y0 = S3.pos.y + .1; g().at('hem', 0, S3); waking = { bodice: raw('bodice'), skirt: raw('skirt'), y0, y1: S3.pos.y, t: 0, n: 0, then };
  }
  /** Искры идут вместе со светом; дошёл до подола — «оно проснулось». */
  function dawning(dt) {
    const w = waking, s = w.skirt(), k = s < 1 ? lerp(WAKE.waist, 1, 1 - s) : WAKE.waist * (1 - w.bodice()); w.t += dt;
    for (; w.n < WAKE.dots && w.n < k * WAKE.dots; w.n++) { const q = w.n / (WAKE.dots - 1); P.set((w.n % 2 ? 1 : -1) * lerp(.10, .30, q), lerp(w.y0, w.y1, q), .20); ctx.stage.fx.sparkle(P, { n: 5, size: .9, spread: .06 }); }
    if (s > WAKE.low && w.t < WAKE.max) return; waking = null; ctx.heroine.face('joy', .3); talk.say('fresh', null, 'fresh', WAKE.hold); timers.after(WAKE.rest, () => { if (!joy.lost) joy.rest(.6); }); w.then();
  }
  /** Показ строчки через lead секунд: слово о шве, камера вдоль талии, рабочий кадр. word — 0 | 1 | 2. */
  function seam(lead, word) {
    const D = SEAM, a = lead + D.wait + D.go, b = a + D.hold; timers.after(lead + D.say[0], () => talk.say('sewn', null, WORDS[word], D.say[1])); timers.after(lead + D.wait, () => { if (show) atSeam(-1, D.go); }); timers.after(a, () => { if (show) atSeam(1, D.hold); }); timers.after(b, () => endShow(D.back));
    if (word === 2 || joy.guess) timers.after(b + D.back + D.joy, () => { if (!joy.lost && !lay && !hold) joy.rest(.6); });
  }
  /** Свободное место на платье под палец: следующая вещь не ляжет на прежнюю. Мест не осталось — null: не зовём никуда. */
  function freeSpot() {
    const yOf = (id) => { g().at(id, 0, S3); return ctx.stage.project(S3.pos, S).y; }, W = ctx.stage.w / 2, H = pan < .5 ? (yOf('neck') + yOf('waist')) / 2 : ctx.stage.h * LAY.mid, busy = (x, y) => g().pickDecor(ctx.stage.ray(x, y)), floor = chipsTop() - 20, k = ctx.stage.h / 844;
    for (const [dx, dy] of LAY.spots) { const x = W + dx * k, y = H + dy * k, r = LAY.room * k; if (y > floor || !pinAt(x, y) || !pinAt(x - r * .7, y) || !pinAt(x + r * .7, y) || busy(x, y) || busy(x - r, y) || busy(x + r, y) || busy(x, y - r) || busy(x, y + r)) continue; return [x, y]; } return null;
  }
  /** Открыт ярлык (или поправляем это пожелание), и в руке то, что ему подходит, — светятся края под эту ленту или место на платье. Подходящее советует ядро; полку к нему подводит сам лоток. */
  function glow() { const w = asked || counsel.wish; aim = !!w && !joy.done(order, w) && ctx.core.advice(g().dress, order, w, 'decor', open()).now.includes(sel); if (aim) spot.at = isTrim(sel) ? null : freeSpot(); }
  /** Что в руке на входе: первая открытая вещь, которая сама ни одного пожелания не исполняет. Решает игрок; подсказка — тап по медали. */
  function first() { const o = open(); return (goods().map(item).find((x) => o.has(x.id) && !order.wishes.some((w) => x.tags.includes(w))) || TRIMS[0]).id; }

  // ── уроки ──
  const cell = (id, grow) => spotOf(ctx, `.cell[data-id="${id}"]`, grow), from = (id) => { const b = cell(id); return b && [b.x + b.w / 2, b.y + b.h * .45]; }, seen = (id) => { const b = cell(id); return !!b && b.x > 0 && b.x + b.w < ctx.stage.w; };
  /** Цвет, который вещь получит на этом платье. */
  const toneOf = (id) => { const it = item(id), trim = isTrim(id); return (trim ? it.color : it.tint) ? visibleOn(paletteFor(g().dress, trim ? it : null), byId(FABRICS, g().dress.fabric.bodice) || FABRICS[0]) : null; };
  /** Полупрозрачность — смешиванием готового цвета: программа материала прежняя, собирать нечего. */
  const veil = (m, on) => { const q = m?.material; if (!q || q.transparent) return; q.blending = on ? THREE.CustomBlending : THREE.NormalBlending; if (on) { q.blendSrc = THREE.ConstantAlphaFactor; q.blendDst = THREE.OneMinusConstantAlphaFactor; q.blendAlpha = HINT.veil; } m.renderOrder = on ? 1 : 0; };
  /** Показанное — прочь с платья. */
  function vanish() { const q = ghost; ghost = null; if (!q) return; if (q.e) { veil(q.mesh, false); g().removeTrim(q.id); } else { pops = pops.filter((p) => p.id !== q.id); g().removeDecor(q.id); } }
  /** Кусок края лицом к нам, слева направо: номера точек. null — показать на нём нечего. */
  function front(e, most = HINT.run, least = HINT.least) {
    const at = (i) => (e.closed ? (i % SEG + SEG) % SEG : i), floor = chipsTop() - 14, gap = (i, j) => Math.hypot(e.X[at(i)] - e.X[at(j)], e.Y[at(i)] - e.Y[at(j)]), ok = (i) => { if (!e.closed && (i < 0 || i > SEG)) return false; const k = at(i); return e.F[k] > HINT.front && e.Y[k] > LAY.rise && e.Y[k] < floor && e.X[k] > CALL.margin && e.X[k] < ctx.stage.w - CALL.margin; };
    let a = 0, len = 0; for (let i = 1; i < SEG; i++) if (e.F[i] > e.F[a]) a = i; if (!ok(a)) return null; let b = a; for (let go = true; go && len < most && b - a < SEG - 2;) { go = false; if (ok(a - 1)) { len += gap(a, a - 1); a--; go = true; } if (ok(b + 1)) { len += gap(b, b + 1); b++; go = true; } }
    if (len < least) return null; const n = Math.max(2, Math.round(len / 26)), q = Array.from({ length: n + 1 }, (_, i) => a + Math.round((b - a) * i / n)); const [X, Y] = [edges.screenX, edges.screenY].map((f) => f(e, b / SEG) - f(e, a / SEG)); return (Math.abs(Y) > Math.abs(X) * 1.4 ? Y : X) >= 0 ? q : q.reverse();
  }
  /** Такая же лента уже лежит тут куском — рука ведёт от её конца дальше, а не сначала: точки пути, первая — ровно конец ленты. */
  function onward(e, id, run) {
    const lies = g().dress.trims.filter((q) => q.path === e.id && q.kind === id).map((q) => [Math.min(q.t0, q.t1), Math.max(q.t0, q.t1)]); if (!lies.length) return run;
    const on = run.map((i) => lies.findIndex(([a, b]) => (e.closed ? [-1, 0, 1] : [0]).some((k) => i / SEG + k > a - .004 && i / SEG + k < b + .004))), a = on.findIndex((k) => k >= 0), b = on.findLastIndex((k) => k >= 0); if (a < 0) return run;
    const up = run.at(-1) > run[0], end = (t, i) => (e.closed ? t + Math.round(i / SEG - t) : t) * SEG, right = run.slice(b + 1), left = run.slice(0, a).reverse();
    return right.length >= left.length ? [end(lies[on[b]][up ? 1 : 0], run[b]), ...right] : [end(lies[on[a]][up ? 0 : 1], run[a]), ...left];
  }
  /** Край под эту ленту: ещё пустой и видный целиком спереди; сперва вырез. */
  function shore(id) {
    const full = (e) => g().dress.trims.some((q) => q.path === e.id && Math.abs((q.t1 ?? 1) - (q.t0 || 0)) > .5), all = [...['neck', 'waist', 'hem'].map((k) => edges.get(k)), ...edges.list.slice(0, edges.count)].filter((e) => e?.id && !(NOT[id] || []).includes(e.id));
    const long = (e, q) => q.reduce((s, i, n) => s + (n ? Math.hypot(edges.screenX(e, i / SEG) - edges.screenX(e, q[n - 1] / SEG), edges.screenY(e, i / SEG) - edges.screenY(e, q[n - 1] / SEG)) : 0), 0);
    for (const e of [...all.filter((e) => !full(e)), ...all]) { const all1 = front(e), run = all1 && onward(e, id, all1); if (run?.length > 1 && (run === all1 || long(e, run) >= HINT.rest)) return { e, run }; } return null;
  }
  /** Линия края кусками, px: словам урока её не закрывать — на низком экране они ложились прямо на вырез. */
  function strip(q, n = 4) {
    return Array.from({ length: n }, (_, i) => {
      const m = q.length - 1, p = q.slice(Math.floor(i * m / n), Math.floor((i + 1) * m / n) + 1), X = p.map((v) => v[0]), Y = p.map((v) => v[1]), x = Math.min(...X), y = Math.min(...Y);
      return { x, y, w: Math.max(...X) - x, h: Math.max(...Y) - y };
    });
  }
  /** Ленту — из лотка к краю и вдоль него: нить ложится за рукой, остаток обегает сама, как и у игрока, постоит и сматывается. */
  function ribbon(id, wish, lesson = false) {
    const to = shore(id); if (!to) return null; const { e, run } = to, a = run[0] / SEG, way = Math.sign(run.at(-1) - run[0]), line = () => run.map((i) => [edges.screenX(e, i / SEG), edges.screenY(e, i / SEG)]), put = (t) => g().setTrim(ghost.id, { t0: Math.min(a, t), t1: Math.max(a, t, Math.min(a, t) + .0005) });
    let share = 1, on = 9; return {                    // on — доля пути, с которой ложится лента
      id: lesson ? 'edge' : 'lay', key: id + '@' + e.id, soft: !lesson, hand: 'drag', text: SAYS[e.id] || SAYS.edge, sole: e.id, avoid: () => [...shelfOf(ctx), ...strip(line())], time: { move: HINT.move, let: HINT.close }, carry: swatch.make(id), till: () => share, light: () => [cell(id, 2), { path: line(), r: 34 }].filter((q) => q),
      path() {
        const c = from(id), q = line(), [[ax, ay], [bx, by]] = q, l = Math.hypot(bx - ax, by - ay) || 1, [back, side, up] = HINT.hook; if (!c) return null; const all = [c, [ax - side, ay + up], [ax - (bx - ax) / l * back, ay - (by - ay) / l * back], ...q], way = all.map(([x, y], i) => (i ? Math.hypot(x - all[i - 1][0], y - all[i - 1][1]) : 0));
        share = way.slice(0, 4).reduce((s, v) => s + v, 0) / way.reduce((s, v) => s + v, 0); return all;      // золотая нить — до края; дальше за рукой ложится сама лента
      },
      live(k, phase, x, y) {
        if (phase === 'grab') on = 9; trail.note(k, phase, x, y, { ripe: true, id, e, a, on, t: ghost?.t }); if (phase === 'stop' || phase === 'out' && !k) return vanish(); if (lesson && phase === 'in' && sel !== id) pick(id);      // лента урока в руке сразу: палец может лечь на край раньше, чем рука дойдёт
        if (phase === 'move' && !ghost) { if (k < .4 || edges.nearest(e, x, y, a, true).d > 10) return; on = k; ghost = { e, t: a, id: g().addTrim({ kind: id, path: e.id, t0: a, t1: a + .0005, color: toneOf(id) }), mesh: null }; return; } if (!ghost) return;
        if (!ghost.mesh) { ghost.mesh = g().group.children.findLast((m) => m.name === 'trim:' + id); if (!g().dress.trims.some((q) => q.kind === id && q.id !== ghost.id)) veil(ghost.mesh, true); }      // такая уже лежит — материал у них общий, её не трогаем
        if (phase === 'move') { let d = edges.nearest(e, x, y, ghost.t, true).t - ghost.t; if (e.closed) d -= Math.round(d); if (d * way > 0) ghost.t += d; put(ghost.t); ghost.end = ghost.t; edges.point(e, ghost.t, P); look(P, .4); if (k === 1 && wish) nod(ctx, wish); }
        else if (phase === 'let') { ghost.at ??= clock; ghost.end = lerp(ghost.t, e.closed ? a + way : way > 0 ? 1 : 0, 1 - (1 - clamp((clock - ghost.at) / (HINT.close * .8))) ** 2); put(ghost.end); } else if (phase === 'out') put(lerp(a, ghost.end ?? ghost.t, k));
      },
    };
  }
  /** Украшение — на свободное место. Урок: оно уже в руке, тронуть лиф. Подсказка: вынести из лотка. */
  function brooch(id, wish, lesson = false) {
    const at = freeSpot(); if (!at) return null; return {
      id: lesson ? 'pin' : 'put', key: id, soft: !lesson, hand: lesson ? 'tap' : 'drag', text: SAYS.pin, time: { let: HINT.stay, ...(!lesson && { move: HINT.carry }) }, ...(lesson && { times: HINT.pin, end() { waived = true; } }),
      carry: lesson ? null : swatch.make(id), path: () => { if (lesson) return [at]; const c = from(id); return c && lifted(c, at); }, light: () => [cell(id, 2), bodySpot(ctx, 1.0, 1.4, .19)].filter((q) => q),
      live(k, phase, x, y) {
        trail.note(k, phase, x, y, { ripe: !lesson || !!ghost, id, on: 9 }); if (phase === 'stop' || phase === 'out' && !k) return vanish(); if (lesson && phase === 'in') { begged = true; if (sel !== id) pick(id); }
        if (phase === 'move' && !ghost && (lesson || k > .97)) { const q = pinAt(...at); if (!q) return; ghost = { id: g().addDecor({ kind: id, part: q.part, u: q.u, v: q.v, scale: .25, rot: 0, color: toneOf(id) }) }; pops.push({ id: ghost.id, t: 0, a: .25, b: 1 }); if (wish) nod(ctx, wish); }
        if (phase === 'out' && ghost) { pops = pops.filter((p) => p.id !== ghost.id); g().setDecor(ghost.id, { scale: Math.max(.05, k) }); }
      },
    };
  }
  /** Пока ленте учат, ярок только край, по которому поведут; камера ещё едет — ни один. Игрок взял ленту, которой там не место, — видны все. */
  const soleEdge = () => { if (!ready || !plan) return '-'; const e = plan.id === 'edge' && edges.get(plan.sole); return e && e.fit ? e.id : null; };
  /** Чему учить или что подсказать — в порядке пользы: лента, неисполненное пожелание, «приколи». peek — нужная вещь за краем лотка. null — всё сделано. */
  function compose(need) {
    const d = g().dress, o = open(), has = (id) => o.has(id) && seen(id), left = order.wishes.filter((w) => (!counsel.fix || w === counsel.fix) && HOW[w]?.steps.includes('decor') && !joy.done(order, w)), used = (id) => +[...d.trims, ...d.decor].some((q) => q.kind === id), asks = left.filter((w) => !sealed(d, w)).map((w) => [w, ctx.core.advice(d, order, w, 'decor', o).now.sort((a, b) => used(a) - used(b) || seen(b) - seen(a))]);      // сперва то, чего на платье ещё нет: тот же жест второй раз читается как «ты не сделал»
    if (need('edge')) { const [w, l] = asks.map(([w, l]) => [w, l.filter(seen)]).find(([, l]) => l.some(isTrim)) || [null, goods().filter(has)], id = l.find(isTrim), q = id && ribbon(id, w, true); if (q) return q; }
    for (const [w, l] of asks) for (const id of l) { if (!seen(id)) return { peek: id }; const q = isTrim(id) ? ribbon(id, w) : brooch(id, w); if (q) return q; } { const w = left.find((w) => !read.has(w)); if (w) return onMedal(ctx, w); }      // read — какие ярлыки уже открывал: второй раз туда же не зовём
    if (need('pin') && !waived && d.trims.length) { const id = goods().find((x) => !isTrim(x) && has(x)); return id ? brooch(id, null, true) : null; } return null;
  }
  /** Что показать сейчас. undefined — игрок занят делом или камера едет. План меняется вместе с платьем, медалями, лотком и камерой — но не посреди показа: он сам меняет платье. */
  function lesson(still) {
    if (!done || !ready || show || waking) return null; if (lay || ride || hold || press || pulled || turn.on || turn.facing < .95 || Math.abs(pan - panGoal) > .02) return undefined; if (asked) return null; const need = (id) => ctx.learn?.need?.(id), d = g().dress;
    const key = ghost ? stamp : [need('edge'), need('pin'), waived, read.size, pan > .5, goods().find(seen), d.decor.length, ...d.trims.map((q) => q.kind + q.path), ...order.wishes.map((w) => +joy.done(order, w) + 2 * sealed(d, w))].join(); if (stamp !== key) { stamp = key; plan = compose(need); }
    if (!ghost && !need('edge') && counsel.still(still)) return null;
    if (plan?.peek) { if (still >= patience(ctx)) { ctx.ui.peek?.(plan.peek); stamp = ''; } return null; }      // лоток сам подъезжает к ней, и рука идёт уже за ней
    if (plan) return plan.id === 'pin' && !begged && still < patience(ctx) ? null : plan; return need('next') && still < NEXT_WAIT ? null : onSeal(ctx);
  }
  const tutor = createTutor(ctx, lesson, () => { const d = g().dress; return [sel, color, d.decor.length, ...d.trims.map((q) => q.kind + q.path), ...order.wishes.map((w) => +joy.done(order, w))].join(); });      // взяли другое, легло, приколото — дело идёт
  return {
    edges, points, get laying() { return !!lay; }, /** Идёт вступление: касание его пропускает. */ get scene() { return show && !bot; },
    enter(p) {
      const r = ++run; order = p.order; undo = []; pops = []; lay = ride = hold = press = pulled = last = waking = null; mode = null; asked = null; aim = bot = false; guard.reset(); pan = panGoal = 0; t0 = -1; acted = busyArms = ready = begged = waived = false; read.clear(); plan = ghost = null; stamp = ''; tools = ctx.core.tools?.(ctx.save, order) || { chips: true }; lookTill = 0; glances++; peeked = glancing = false; surveyed = 0; timers.clear(); tutor.begin(); turn.reset(); counsel.begin(p); lease.begin(p.fix ? null : order); joy.begin(order); talk.begin(order);
      // Сшито: сперва вся она в новом платье и реплика, камера тем временем подъезжает к лифу. Работать можно с первого кадра.
      const { stage: st, heroine: h } = ctx, word = ctx.core.handsGrade?.('seam', p.dress.craft?.seam ?? 0)?.word ?? 1, old = !!g().dress.old && !p.fix; st.setScene('atelier', { dur: 0 }); top = topView(ctx); st.rig.shot('full', { dur: 0 }); h.play(p.fix ? 'idle' : 'look', { fade: p.fix ? .3 : 0 }); h.face(!p.fix && word === 2 ? 'joy' : 'smile', 0); h.look(null); show = !p.fix && (old || !talk.said('sewn'));
      if (old) wake(() => seam(WAKE.lead, word)); else if (show) seam(0, word); else toWork(LAY.come);
      edges.refresh(); edges.sample(0); (st.air || st.scene).add(edges.mesh); points.show(); lens.show(); counsel.mark();
      if (p.fix || p.dress.craft?.technique) { const { trims, decor } = g().dress; for (const q of trims) keep(q.kind, () => g().removeTrim(q.id)); for (const q of decor) keep(q.kind, () => g().removeDecor(q.id)); }      // поправить — это и снять лишнее: «назад» снимает и то, что легло в прошлый раз
      ctx.ui.coins(ctx.save.coins); pick(p.fix && ctx.core.advice(g().dress, order, p.fix, 'decor', open()).now[0] || first()); ctx.ui.next({ enabled: true, icon: 'check', onTap: () => { settle(); tutor.done('next'); if (p.fix || !guard.stop(order)) finish({}); } });
      return new Promise((q) => { done = q; });
    },
    pointer, update,
    /** Ролик засчитали позже: вещь открыта. */
    lent: (id) => lease.lent(id),
    /** Открыт ярлык пожелания. В руку ничего не кладём — выбирает игрок; взял подходящее — светится, куда его. null — свечение гаснет. */
    wish(id, paper = id) { asked = id && order ? id : null; if (paper) read.add(paper); if (asked) endShow(); if (!lay && !hold) glow(); else if (!asked) aim = false; },
    /** Бот: отделка и декор образца, каждый край обегается сам; камера идёт к тому, что кладёт. */
    async auto() {
      tutor.stop(true); const r = run, ok = () => r === run, want = ctx.core.sampleDress(order), lead = show ? 1.6 : .3, end = .7; bot = true; pace = Math.min(1, (LAY.bot - lead - end) / Math.max(.1, want.trims.length * (LAY.quick + .1) + want.decor.length * .3)); await timers.wait(lead); if (!ok()) return; endShow();
      for (const t of want.trims) { if (cover(t.path,t.kind) >= .99) continue; const e = edges.get(t.path); if (!ok()) return; if (!e) continue; choose(t.kind); if (t.color) { color = t.color; picked = true; } panGoal = /^(hem|over|tier)/.test(t.path) ? 1 : 0; begin(e, 0, 0, 0); release(); await timers.wait((LAY.quick + .1) * pace); }
      for (const d of want.decor) { if (d.kind === 'bow_silk' && g().dress.decor.some(x => x.kind === d.kind)) continue; if (!ok()) return; choose(d.kind); if (d.color) { color = d.color; picked = true; } panGoal = 0; g().at('waist', 0, S3); place({ part: d.part, u: d.u, v: d.v, pos: S3.pos }); await timers.wait(.3 * pace); }
      await timers.wait(end); if (ok()) finish({});
    },
    leave() { run++; done = null; show = false; tutor.stop(); trail.clear(); swatch.off(); ctx.ui.tag?.(null); counsel.end(); lease.end(); asked = null; aim = false; joy.end(); guard.reset(); if (lay) unlay(lay); lay = ride = hold = press = pulled = waking = null; undo = []; for (const p of pops) g().setDecor(p.id, { scale: p.b > .6 ? 1 : p.b }); pops = []; timers.clear(); talk.hush(); edges.mesh.removeFromParent(); points.hide(); lens.hide(); turn.stop(); rustle.stop(); ctx.heroine?.look(null); ctx.ui.tray(null); ctx.ui.chips(null); ctx.ui.next(null); ctx.ui.coins(null); },
  };
}
const S3 = { pos: new THREE.Vector3(), normal: new THREE.Vector3(), tangent: new THREE.Vector3() };
