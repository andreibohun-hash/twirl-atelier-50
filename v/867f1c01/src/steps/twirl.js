// twirl.js — твирл: палец ведёт поворот героини 1:1, свайп раскручивает, юбка разлетается, в конце она ловит равновесие лицом к нам.
// createTwirl(ctx) → { pointer, update, auto(n), stop, power, onPeak } — им пользуются титул и выход.
// Здесь же общее для всех шагов на фигуре: поворот на примерке (createTurn) и шорох ткани (createRustle).
import * as THREE from 'three';
import { FABRICS, byId } from '../data.js';
import { TAU, clamp, damp, lerp, smooth, log, mulberry32 } from '../util.js';
import { createTutor } from '../coach.js';

/** Числа ощущения. Углы — радианы, скорости — рад/с, время — секунды. */
export const TWIRL = {
  grip: 0.40,          // м — на этом радиусе ткань под пальцем идёт ровно за пальцем (1:1)
  gripY: 0.80,         // м — высота, на которой мерим масштаб «пиксель → угол»
  follow: 26,          // 1/с — как цепко она держится за палец
  flick: 0.9,          // от этой скорости отпускание — уже свайп, а не «поставил»
  quick: 0.45,         // с — жест короче этого всегда взмах, даже если телефон подвис и отрыв пришёл с опозданием
  min: 5.4,            // самый скромный свайп всё равно даёт настоящий твирл
  novice: [48, 5],     // пока жест учится: провёл поперёк на столько px — уже закружил, как бы медленно ни вёл; с такой скоростью пальца, рад/с
  gain: 0.62,          // прибавка от скорости пальца
  max: 9,              // быстрее не кружим
  again: 2.2,          // повторный свайп добавляет
  brake: 0.85,         // встречный свайп отнимает
  push: 6.5,           // 1/с — разгон после свайпа: толчок ногой, а не рывок
  drag0: 0.45, drag1: 0.30, // торможение: ω' = −(drag0 + drag1·ω)
  settleAt: 4.3,       // ниже этой скорости ищем, где красиво остановиться
  settleA: 1.55,       // рад/с² — с таким торможением она докручивается до лица
  over: 0.13,          // рад — насколько проскакивает анфас, прежде чем поймать равновесие
  lean: 0.045,         // рад — наклон корпуса, когда ловит равновесие
  peakFlare: 0.55,     // юбка взлетела до такого разлёта — это и есть миг, который растягиваем
  peakLate: 0.8,       // не разлетается — пик по времени
  slow: [0.45, 0.7],   // замедление на пике: скорость и длительность
  slowGap: 3.2,        // не чаще
  home: 1.6,           // с покоя — и она сама поворачивается лицом
  tease: [3.4, 5.2],   // ни разу не закружили — сама качнёт юбкой: через столько в первый раз и потом
  teaseA: 0.40, teaseT: 1.7, // на сколько и как долго
  ripe: [.3, .42, 2.6], // с — кадр ловит игрок: раньше не зовём; юбка уже взлетела или нет — пора; лица так и нет — зовём как есть
  ripeEnd: .95,        // рад — она уже останавливается: зовём за столько до лица, пока юбка в воздухе
  huntGap: 1.6,        // с — между такими мгновениями
  faceIn: 1.2,         // рад/с — с такой скоростью она приходит лицом, когда её зовёт кнопка камеры
};
/** Кадр твирла: фигура по центру, по ширине виден весь подол. Чем выше он взлетел, тем камера ниже и ближе — край юбки идёт над объективом. */
const VIEW = {
  wide: [.72, 1.05],         // м: полуширина кадра у фигуры — от разведённых рук до самой широкой юбки
  air: 1.05,                 // запас по краям
  shot: [.84, 1.12],         // когда кадр ловит игрок, вокруг неё ещё рамка: м — не уже этого; запас
  dist: [5.7, 4.2, 4.7],     // м: камера в начале разлёта, на пике под короткую и под бальную юбку
  high: .92,                 // м: её высота в начале
  low: [.40, .80],           // м: на пике — чуть ниже подола; под короткую юбку не заглядывает
  at: [.76, .70],            // м: куда смотрит
  pace: 1.6,                 // 1/с: камера опускается за скоростью — тяжёлая юбка и шлейф сами не взлетают
  tall: 1.22,                // м: столько по высоте в обе стороны видно всегда — для широких экранов
  brow: 1.68,                // м: лоб не выше полоски реплики — на низких экранах кадр шире
  floor: 3.2,                // м: ближе к объективу пол не показываем — там рисунок уже кончился
  ahead: .28, first: .30,    // с: кадр готовится к подолу, каким он станет через столько; м: насколько он обычно вырастет от сильного взмаха
  every: .1, dur: .40,       // с: как часто сверяться с подолом; ход камеры
  hold: [.22, 1.6], off: .14, // м/с и 1/с: как неохотно сужается — и насколько быстрее, когда кадр много шире подола; разлёт, ниже которого пора назад
  back: 1.7,                 // с: возврат в кадр покоя
};
/** Полоска реплики (ui.bubble) кончается на этой высоте экрана, px; notchOf — вырез экрана, на который она ещё сдвинута. */
export const STRIP = 104, notchOf = (ctx) => (ctx.ui?.root ? parseFloat(getComputedStyle(ctx.ui.root).getPropertyValue('--st')) || 0 : 0);
/** Что взлетает на пике: по месту. */
const SPARK = { atelier: ['#ffe6b8', 34], garden: ['#ffb9c8', 44], opera: ['#ffd98a', 42], ball: ['#cfe0ff', 46], winter: ['#ffffff', 50] };

const A = new THREE.Vector3(), B = new THREE.Vector3(), PA = { x: 0, y: 0 }, PB = { x: 0, y: 0 };
/** Сколько пикселей экрана в одном радиане поворота фигуры на текущем кадре. */
export function pxPerRad(stage) {
  A.set(0, TWIRL.gripY, 0); B.set(0, TWIRL.gripY, 0).addScaledVector(X.setFromMatrixColumn(stage.camera.matrixWorld, 0), TWIRL.grip);
  stage.project(A, PA); stage.project(B, PB); return Math.max(40, Math.hypot(PB.x - PA.x, PB.y - PA.y));
}
const X = new THREE.Vector3(), HEM = { pos: new THREE.Vector3(), normal: new THREE.Vector3(), tangent: new THREE.Vector3() };
/** Ближайший угол, равный a по модулю полного оборота. */
export const nearTurn = (a, cur) => a + TAU * Math.round((cur - a) / TAU);

/** Скорость пальца по последним точкам: 6 отметок, окно 90 мс. Замер перед отрывом гасит взмах плавно: к 160 мс — это уже «поставил».
 *  Подвис кадр — касания приходят пачкой с одним временем: считаем не меньше 8 мс на точку, чтобы взмах не пропал. Приходят редко, раз в 50 мс, — хватает и одной предыдущей.
 *  quick — секунд: жест уложился в это время — берём не меньше его средней скорости. */
export function createSpeed() {
  const t = new Float64Array(6), x = new Float64Array(6); let n = 0, tA = 0, xA = 0;
  return {
    reset() { n = 0; }, add(v, now) { if (!n) { tA = now; xA = v; } const i = n++ % 6; t[i] = now; x[i] = v; },
    get(now, quick = 0) { if (n < 2) return 0; const last = (n - 1) % 6; let j = last, m = 0; for (let k = Math.min(5, n - 1); k > 0; k--) { const i = (n - 1 - k) % 6; if (now - t[i] < .09 || k === 1 && now - t[i] < .2) { j = i; m = k; break; } } const v = m ? (x[last] - x[j]) / Math.max(t[last] - t[j], m * .008) * clamp((.16 - (now - t[last])) / .1) : 0; if (now - tA > quick) return v; const a = (x[last] - xA) / Math.max(now - tA, .05); return a * v >= 0 && Math.abs(a) > Math.abs(v) ? a : v; },
  };
}

/** Взмахнули, пока она ещё идёт: сразу повела бёдрами в ту же сторону — юбка качнулась, видно, что палец услышан. Рад туда-обратно, с. */
const FLIRT = [.42, .95];
export function createFlirt(ctx) {
  let t0 = 0, a = 0; const turn = (y) => { ctx.heroine.group.rotation.y = y; };
  return {
    go(dir, now) { t0 = now; a = FLIRT[0] * dir; ctx.audio?.play('whoosh', { gain: .45, rate: 1.25 }); ctx.haptic?.('tick'); log('event', 'flirt', dir); },
    update(now) { if (!a) return; const k = (now - t0) / FLIRT[1]; turn(k < 1 ? a * Math.sin(TAU * k) * (1 - k) : 0); if (k >= 1) a = 0; },
    stop() { a = 0; turn(0); },
  };
}

/** Отложенное в игровом времени: идёт и при drive(), гаснет вместе с шагом. Отсчёт — от первого кадра после вызова. */
export function createTimers() {
  const list = [];
  return {
    after(s, fn) { list.push({ s, fn, at: null }); },
    wait(s) { return new Promise((r) => list.push({ s, fn: r, at: null })); },
    update(now) { for (let i = 0; i < list.length; i++) { const x = list[i]; if (x.at == null) x.at = now + x.s; if (now >= x.at) { list.splice(i--, 1); x.fn(); } } },
    clear() { list.length = 0; },
  };
}
/** Предмет лотка качает головой: «пока не по карману». */
export function shake(id) { const e = document.querySelector(`.cell[data-id="${id}"]`); e?.animate?.([0, -7, 6, -4, 2, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 320, easing: 'ease-out' }); }

/** Шорох ткани: громкость и высота от g.rustle. Заводится сам, когда ткань задвигалась. */
export function createRustle(ctx) {
  let loop = null, g = 0;
  return {
    /** extra — шорох полотна в воздухе; worn = false — платья на ней ещё нет. */
    update(dt, extra = 0, worn = true) {
      const k = clamp(Math.max(worn && ctx.garment.rustle || 0, extra)); g = damp(g, k, k > g ? 14 : 5, dt);
      if (!loop && g > .04) loop = ctx.audio?.loop('rustle'); if (loop) loop.set({ gain: g ** 1.2, rate: .8 + .5 * g });
      if (loop && g < .012) { loop.stop(); loop = null; }
    },
    stop() { loop?.stop(); loop = null; g = 0; },
  };
}

/** Поворот на примерке: палец ведёт 1:1, короткий доворот после отпускания, по просьбе — мягко лицом. */
export function createTurn(ctx) {
  const speed = createSpeed(); let on = false, x0 = 0, yaw0 = 0, px = 100, goal = 0, k = 6, rate = 0;
  const yaw = () => ctx.heroine.group.rotation.y;
  return {
    get on() { return on; }, get goal() { return goal; },
    reset() { on = false; goal = nearTurn(0, yaw()); k = 6; },
    down(x, now) { on = true; x0 = x; yaw0 = yaw(); goal = yaw0; px = pxPerRad(ctx.stage); speed.reset(); speed.add(x, now); },
    move(x, now) { if (!on) return; speed.add(x, now); goal = yaw0 + (x - x0) / px; k = TWIRL.follow; },
    /** lost — палец забрала система: доворота нет, стоит где стояла. */
    up(now, lost = false) { if (!on) return; on = false; if (lost) goal = yaw(); else goal += clamp(speed.get(now) / px * .24, -1.6, 1.6); k = 5; },
    to(a, stiff = 4) { goal = nearTurn(a, yaw()); k = stiff; },
    push(d) { goal += d; k = 10; },
    /** Насколько сейчас видно лицо: 1 — анфас, −1 — спина. */
    get facing() { return Math.cos(yaw()); },
    /** Скорость, с которой она поворачивается в этом кадре, рад/с. */
    get rate() { return rate; },
    update(dt) { if (dt <= 0) return; rate = clamp((goal - yaw()) * Math.min(k, .7 / dt), -7.5, 7.5); if (Math.abs(rate) < .0004) rate = 0; ctx.heroine.spin(rate); },
    stop() { on = false; rate = 0; ctx.heroine?.spin(0); },
  };
}

// ───────────────────────────── вихрь у пола ─────────────────────────────
/** Что лежит на полу места и взлетает за юбкой: штук, вид (0 — лепесток, 1 — листок золота, 2 — снег), размер в метрах, два цвета, свет на полу; board — пол узкий, м: полуширина доски и её край (shaders/set.js, RUN). */
const WAKE = {
  garden:  { n: 110, kind: 0, size: .036, cols: ['#ee8aa2', '#ffe6e2'], glow: '#ffca92' },
  ball:    { n: 110, kind: 0, size: .032, cols: ['#b7a3f2', '#fdf6ff'], glow: '#b9ceff' },
  opera:   { n: 120, kind: 1, size: .018, cols: ['#ffae3c', '#ffe9b0'], glow: '#ffc978' },
  winter:  { n: 130, kind: 2, size: .030, cols: ['#ffffff', '#cde4ff'], glow: '#dcefff' },
  atelier: { n: 70, kind: 0, size: .030, cols: ['#f3b6b4', '#fff1e0'], glow: '#ffd9a2' },
};
/** Ветер от юбки — бублик: у пола тянет к ней, у подола поднимает, выше выбрасывает наружу. м/с при полном разлёте; drag, fall — как лепесток тормозит и падает. */
const WIND = { spin: 2.3, out: 2.1, up: 2.6, drag: 3.4, fall: 1.8, edge: 3.1, wake: [.9, 7.5] };
const WAKE_N = 130, FLOOR = .004;
const PETAL_VS = `
attribute vec4 aP, aR, aC; uniform vec3 uA, uB, uL, uKey, uSky; uniform float uKind, uFocus, uAmt; varying vec2 vQ; varying vec4 vC; varying float vSoft;
void main() {
  vec2 q = position.xy; float cup = uKind < .5 ? .36 : .08; vec3 p = vec3( q.x, cup * ( q.x * q.x * .75 + q.y * q.y * .5 ), - q.y ), n = normalize( vec3( - 1.5 * cup * q.x, 1., cup * q.y ) );      // ложка: края выше середины
  float cy = cos( aR.x ), sy = sin( aR.x ), cx = cos( aR.y ), sx = sin( aR.y ), cz = cos( aR.z ), sz = sin( aR.z );
  mat3 M = mat3( cy, 0., - sy, 0., 1., 0., sy, 0., cy ) * mat3( 1., 0., 0., 0., cx, sx, 0., - sx, cx ) * mat3( cz, sz, 0., - sz, cz, 0., 0., 0., 1. );
  vec4 m = viewMatrix * vec4( aP.xyz, 1. ); float z = - m.z, b = abs( 1. / max( z, .2 ) - 1. / uFocus ) * uFocus, r = aP.w + b * .005; vSoft = clamp( b * .8, 0., 1. );
  vec3 V = normalize( cameraPosition - aP.xyz ); n = M * n; if ( dot( n, V ) < 0. ) n = - n; float d = dot( n, uL ), lit = max( d, 0. ) + .5 * max( - d, 0. ); vec3 c = mix( uA, uB, aC.x );
  if ( uKind > 1.5 ) { m.xy += q * r; gl_Position = projectionMatrix * m; c *= uSky + uKey * .7; }
  else { gl_Position = projectionMatrix * viewMatrix * vec4( aP.xyz + M * p * r, 1. ); c *= uSky + uKey * lit; if ( uKind > .5 ) c = c * .55 + mix( uA, uB, aC.x ) * pow( max( dot( n, normalize( uL + V ) ), 0. ), 14. ) * 5.; }
  vQ = q; vC = vec4( c, uAmt * aC.w * smoothstep( .22, .8, z ) * mix( 1., .72, vSoft ) );
}`;
const PETAL_FS = `
uniform float uKind; varying vec2 vQ; varying vec4 vC; varying float vSoft;
void main() {
  float e, m; vec3 c = vC.rgb;
  if ( uKind < .5 ) { e = length( vec2( vQ.x / ( .74 + .24 * vQ.y ), vQ.y + ( vQ.y > 0. ? .13 * exp( - vQ.x * vQ.x * 16. ) : 0. ) ) ); m = smoothstep( 1., .90 - .7 * vSoft, e ); c *= mix( vec3( .90, .66, .72 ), vec3( 1. ), smoothstep( -1., .15, vQ.y ) ); }
  else if ( uKind < 1.5 ) { e = max( abs( vQ.x ) * 1.2, abs( vQ.y ) * .8 + abs( vQ.x ) * .4 ); m = smoothstep( 1., .86 - .6 * vSoft, e ); }
  else { e = dot( vQ, vQ ); m = exp( - e * 3. ) * smoothstep( 1., .6, e ); }
  m *= vC.a; if ( m < .01 ) discard; gl_FragColor = vec4( c * m, m );
}`;
/** Тень лепестка: пока лежит — плотная и маленькая, взлетел — расплылась и ушла от света. */
const PSHADE_VS = `
attribute vec4 aP, aR, aC; uniform vec2 uS; uniform float uAmt; varying vec2 vQ; varying float vK;
void main() { float h = max( aP.y - .004, 0. ), r = aP.w * ( 1.15 + h * 2.4 ), c = cos( aR.x ), s = sin( aR.x ); vec2 q = position.xy * vec2( .8, 1. ); vQ = position.xy; vK = uAmt * aC.w * .5 * exp( - h * 4.5 );
  gl_Position = projectionMatrix * viewMatrix * vec4( aP.x + uS.x * h + ( q.x * c - q.y * s ) * r, .002, aP.z + uS.y * h - ( q.x * s + q.y * c ) * r, 1. ); }`;
const PSHADE_FS = 'varying vec2 vQ; varying float vK; void main() { float e = dot( vQ, vQ ), m = exp( - e * 2.6 ) * smoothstep( 1., .5, e ) * vK; if ( m < .004 ) discard; gl_FragColor = vec4( 0., 0., 0., m ); }';
/** Свет на полу: закрученные полосы за юбкой, её цветной отблеск, вихрь, который расходится от пика, и отражение взлетевшей юбки.
 *  У места отражение гаснет к колену и кончается в двух метрах — для твирла его продолжаем до самого объектива (uFar — как быстро гаснет). */
const GLOW_VS = 'uniform float uR; varying vec2 vP; void main() { vP = position.xy * uR; gl_Position = projectionMatrix * viewMatrix * vec4( vP.x, .003, vP.y, 1. ); }';
const GLOW_FS = `
#define saturate( a ) clamp( a, 0., 1. )
uniform float uPow, uAng, uPeak, uHem, uAmt, uFar; uniform vec3 uGlow, uCloth; varying vec2 vP;
uniform sampler2D tRefl; uniform mat4 uReflVP; uniform vec4 uRefl, uRect; uniform vec2 uReflPx; uniform vec3 uFig;
vec4 soft( vec2 u, float lod ) { vec2 d = uReflPx * exp2( lod ) * .5; return .25 * ( textureLod( tRefl, u + d * vec2( .5, 1. ), lod ) + textureLod( tRefl, u + d * vec2( -1., .5 ), lod ) + textureLod( tRefl, u + d * vec2( -.5, -1. ), lod ) + textureLod( tRefl, u + d * vec2( 1., -.5 ), lod ) ); }
vec4 mirrored() {
  if ( uRefl.z < .5 ) return vec4( 0. ); vec4 q = uReflVP * vec4( vP.x, 0., vP.y, 1. ); vec2 u = q.xy / q.w * .5 + .5; vec3 d = normalize( vec3( vP.x, 0., vP.y ) - cameraPosition );
  float h = max( 0., dot( vP - uFig.xz, normalize( - d.xz ) ) ) * ( - d.y ) / max( length( d.xz ), 1e-3 ); vec4 c = soft( u, uRefl.y + 2.6 * smoothstep( 0., .9, h ) );      // h — на какой высоте отражённый луч проходит фигуру
  vec2 e = abs( vP - uRect.xy ) / uRect.z; float f = saturate( c.a ) * ( .35 + .65 * pow( 1. - saturate( - d.y ), 3. ) ), have = f * uRefl.x * exp( - h * uFar ) * ( 1. - smoothstep( .40, .50, max( e.x, e.y ) ) ), want = f * min( .82, uRefl.x * 1.7 + .12 ) * exp( - h * .35 );
  return vec4( c.rgb / max( c.a, 1e-3 ) * 1.15, saturate( ( want - have ) / ( 1. - have ) ) * uPow );
}
void main() {
  float r = length( vP ), a = atan( vP.x, vP.y ), q = log( r + .3 );
  float s1 = .5 + .5 * sin( a * 3. - uAng * 1.5 + q * 5.5 ), s2 = .5 + .5 * sin( a * 5. - uAng * 1.9 + q * 8.5 + 1.7 ), arcs = pow( s1, 4. ) * .75 + pow( s2, 7. ) * .55;
  float win = smoothstep( .3, .95, r ) * smoothstep( 3.3, 1.3, r ), d = ( r - uHem * 1.2 ) / .55, pl = r * 1.3 - uAng * 1., fold = .45 + .55 * pow( .5 + .5 * sin( a * 7. + pl ) * sin( a * 3. + pl * .6 + 1. ), 1.5 ), pool = smoothstep( uHem * .7, uHem * 1.35, r ) * smoothstep( uHem + 2., uHem + .5, r ), u = clamp( uPeak, 0., 1. ), e = ( r - uHem - ( 1. - pow( 1. - u, 2.4 ) ) * 2.1 ) / ( .05 + .16 * u );
  vec3 c = uGlow * ( arcs * win * .34 * uPow + exp( - e * e ) * ( 1. - u ) * ( 1. - u ) * step( .001, uPeak ) * ( .25 + 1.1 * arcs ) ) + uCloth * ( exp( - d * d ) * .20 + pool * fold * .16 ) * uPow;
  vec4 m = mirrored(); m.a *= uAmt; gl_FragColor = vec4( m.rgb * m.a + c * uAmt, m.a );
}`;
const wakes = new WeakMap();
/** Слой один на игру: титул и выход пользуются им по очереди. */
function wakeOf(ctx) { if (!wakes.has(ctx)) wakes.set(ctx, createWake(ctx)); return wakes.get(ctx); }
function createWake(ctx) {
  const st = ctx.stage, rnd = mulberry32(917), N = WAKE_N, at = (n) => new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), aP = at(N).setUsage(THREE.DynamicDrawUsage), aR = at(N).setUsage(THREE.DynamicDrawUsage), aC = at(N);
  const v = new Float32Array(N * 3), ph = new Float32Array(N), fly = new Float32Array(N), seed = Float32Array.from({ length: N }, rnd), P = aP.array, Q = aR.array;
  const leaf = (sx, sy) => { const g = new THREE.PlaneGeometry(2, 2, sx, sy), i = new THREE.InstancedBufferGeometry(); i.index = g.index; i.setAttribute('position', g.attributes.position); i.setAttribute('aP', aP); i.setAttribute('aR', aR); i.setAttribute('aC', aC); i.instanceCount = 1; return i; };
  const amt = { value: 0 }, over = { transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }, col = () => ({ value: new THREE.Color() });
  const U = { uA: col(), uB: col(), uL: { value: new THREE.Vector3(0, 1, 0) }, uKey: col(), uSky: col(), uKind: { value: 0 }, uFocus: { value: 5 }, uAmt: amt }, US = { uS: { value: new THREE.Vector2() }, uAmt: amt }, UG = { uR: { value: 3.4 }, uPow: { value: 0 }, uAng: { value: 0 }, uPeak: { value: 1 }, uHem: { value: .6 }, uGlow: col(), uCloth: col(), uAmt: amt }, room = st.scene.getObjectByName('set')?.material.uniforms || {};
  for (const [k, v] of Object.entries({ tRefl: null, uReflVP: new THREE.Matrix4(), uRefl: new THREE.Vector4(), uRect: new THREE.Vector4(0, 0, 1, 0), uReflPx: new THREE.Vector2(), uFig: new THREE.Vector3(), uFar: 1.1 })) UG[k] = room[k] || { value: v };      // то же отражение, что у места: свой проход не нужен
  const mk = (name, geo, uniforms, vertexShader, fragmentShader, order) => { const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ name, uniforms, vertexShader, fragmentShader, ...over })); m.name = name; m.frustumCulled = false; m.renderOrder = order; m.visible = false; (st.air || st.scene).add(m); return m; };
  const glow = mk('wake.glow', new THREE.PlaneGeometry(2, 2), UG, GLOW_VS, GLOW_FS, 40), shade = mk('wake.shade', leaf(1, 1), US, PSHADE_VS, PSHADE_FS, 41), petals = mk('wake.petals', leaf(3, 4), U, PETAL_VS, PETAL_FS, 59);
  let cfg = null, n = 0, pow = 0, peakT = 1, rate = 0, cloth = null;
  const show = (on) => { glow.visible = shade.visible = petals.visible = on; };
  return {
    get on() { return !!cfg; },
    /** Рассыпать по полу; fade — за сколько секунд проявятся. Больше — перед героиней, где пол пуст. */
    strew(place, fade = 0) {
      cfg = WAKE[place] || WAKE.atelier; n = Math.round(cfg.n * (st.q?.tier === 'low' ? .5 : 1)); U.uKind.value = cfg.kind; U.uA.value.set(cfg.cols[0]); U.uB.value.set(cfg.cols[1]); UG.uGlow.value.set(cfg.glow); pow = 0; peakT = 1; rate = fade > 0 ? 3 / fade : 0; amt.value = fade > 0 ? 0 : 1; v.fill(0); fly.fill(0);
      for (let i = 0; i < n; i++) { let x, z; if (i % 5 < 3) { z = .15 + 2.9 * Math.pow(rnd(), .8); x = (rnd() * 2 - 1) * (.12 + .30 * (4.7 - z)); } else { const a = rnd() * TAU, r = .5 + 1.9 * Math.sqrt(rnd()); x = Math.sin(a) * r; z = Math.cos(a) * r; } P.set([x, FLOOR, z, cfg.size * (.65 + .7 * rnd())], i * 4); Q.set([rnd() * TAU, 0, 0, 0], i * 4); aC.array.set([rnd(), rnd(), seed[i], 1], i * 4); ph[i] = rnd() * TAU; }
      aC.needsUpdate = aP.needsUpdate = aR.needsUpdate = true; petals.geometry.instanceCount = shade.geometry.instanceCount = n; show(true);
    },
    /** Пик: всё, что рядом, подбрасывает. */
    kick(k) { if (!cfg) return; peakT = 0; for (let i = 0; i < n; i++) { const x = P[i * 4], z = P[i * 4 + 2], r = Math.hypot(x, z) + .01, f = k * Math.exp(-(((r - 1.1) / 1.1) ** 2)); v[i * 3] += x / r * f * (.3 + .9 * rnd()); v[i * 3 + 1] += f * (.6 + 1.5 * rnd()); v[i * 3 + 2] += z / r * f * (.3 + .9 * rnd()); } },
    /** w — скорость героини, rad/с; rim — её подол. */
    update(dt, now, w, rim) {
      if (!cfg || dt <= 0) return; const S = smooth(...WIND.wake, Math.abs(w)), dir = Math.sign(w), R = rim.r; pow = damp(pow, S, S > pow ? 5 : 1.5, dt); if (rate) amt.value = damp(amt.value, 1, rate, dt);
      for (let i = 0; i < n; i++) {
        const a = i * 4, b = i * 3, s = seed[i]; let x = P[a], y = P[a + 1], z = P[a + 2]; const r = Math.hypot(x, z) + 1e-3, near = Math.exp(-(((r - R) / .95) ** 2)), lifted = y > FLOOR + .012, tw = Math.sin(now * (2.1 + s * 2.3) + s * 40);
        const vt = WIND.spin * pow * near * dir * (.7 + .5 * s), vr = WIND.out * pow * (smooth(.10, .55, y) - .36) * Math.exp(-(((r - 1.4) / 1.2) ** 2)), vy = WIND.up * pow * Math.exp(-(((r - R * .95) / .5) ** 2)) * (.55 + .7 * s) * (1 - y / 1.5) + .16 * pow * tw;
        const wx = z / r * vt + x / r * vr + .12 * pow * tw, wz = -x / r * vt + z / r * vr + .10 * pow * Math.cos(now * 1.7 + s * 30);
        if (lifted || vy > WIND.fall / WIND.drag * (.8 + .5 * s) || v[b + 1] > .05) { const k = 1 - Math.exp(-WIND.drag * dt); v[b] += (wx - v[b]) * k; v[b + 1] += (vy - WIND.fall / WIND.drag - v[b + 1]) * k; v[b + 2] += (wz - v[b + 2]) * k; }
        else { const g = Math.hypot(wx, wz) > .35 ? 1 - Math.exp(-2.5 * dt) : 0, f = Math.exp(-(g ? 1 : 7) * dt); v[b] = (v[b] + (wx * .7 - v[b]) * g) * f; v[b + 2] = (v[b + 2] + (wz * .7 - v[b + 2]) * g) * f; v[b + 1] = Math.max(0, v[b + 1]); }
        x += v[b] * dt; y += v[b + 1] * dt; z += v[b + 2] * dt; if (y <= FLOOR) { y = FLOOR; v[b + 1] = 0; } const e = Math.hypot(x, z); if (e > WIND.edge) { const q = WIND.edge / e; x *= q; z *= q; v[b] *= .6; v[b + 2] *= .6; }
        const go = Math.hypot(v[b], v[b + 1], v[b + 2]); fly[i] = damp(fly[i], y > FLOOR + .01 ? 1 : 0, y > FLOOR + .01 ? 9 : 6, dt); ph[i] += dt * (1.5 + 4.5 * go) * (.6 + .8 * s);
        P[a] = x; P[a + 1] = y; P[a + 2] = z; Q[a] += (dir * near * pow * 2.2 + (s - .5) * 3 * fly[i]) * dt; Q[a + 1] = fly[i] * 1.25 * Math.sin(ph[i]); Q[a + 2] = fly[i] * 1.1 * Math.cos(ph[i] * .73 + s * 9);
      }
      aP.needsUpdate = aR.needsUpdate = true; peakT = Math.min(1, peakT + dt / 1.1); UG.uPow.value = pow; UG.uAng.value = (UG.uAng.value + w * dt) % (TAU * 10); UG.uPeak.value = peakT; UG.uHem.value = damp(UG.uHem.value, R, 6, dt);
      const f = ctx.garment.dress.fabric.skirt; if (f !== cloth) { cloth = f; UG.uCloth.value.set(byId(FABRICS, f)?.color || '#ffffff'); }
      const key = st.lights.key, c = key.color; U.uL.value.copy(key.position).sub(key.target.position).normalize(); U.uKey.value.copy(c).multiplyScalar(.80); U.uSky.value.setRGB(.34, .32, .36); U.uFocus.value = st.camera.position.distanceTo(HEART); US.uS.value.set(-U.uL.value.x, -U.uL.value.z).divideScalar(Math.max(.3, U.uL.value.y));
    },
    clear() { cfg = null; n = 0; amt.value = 0; show(false); },
  };
}
const HEART = new THREE.Vector3(0, 1, 0);

/** Урок титула: через столько покоя рука взмахнёт по фигуре — и она правда закружится. Метры: откуда и докуда, на какой высоте; скорость взмаха, рад/с; передышка — пока докружится, с. */
const SPIN0 = { rest: 1.5, x: [-.40, .42], y: [.70, .76], v: 7.5, gap: 9.6 };
export function createTwirl(ctx, { base = 'full', title = base === 'full', lesson = title ? 'spin0' : 'twirl' } = {}) {      // title — первый взмах игрока учит здесь; lesson — какой урок взмаха здесь идёт: пока не выучен, засчитан и медленный
  const speed = createSpeed(), rustle = createRustle(ctx), pos = new THREE.Vector3(), at = new THREE.Vector3();
  let mode = 'rest', turn = null, w = 0, goal = 0, wGoal = 0, x0 = 0, px0 = 0, px1 = 0, yaw0 = 0, px = 100, down = false, moved = false, still = 0;
  const wake = wakeOf(ctx), rim = { r: .5, y: .3 };
  let idle = 0, tease = -1, swing = [TWIRL.teaseA, TWIRL.teaseT], teased = 0, peaked = true, tSwipe = 0, flareTop = 0, lushTop = 0, lastSlow = -9, cam = 0, view = 0, shown = 0, low = 0, shownH = 0, rWas = 0, lift = 0, backAt = -9, call = false, end = 0, lean = 0, leanV = 0, swipes = 0, travelled = 0, bot = null, pace = 0, roof = STRIP, twin = false, clock = 0, ghost = false;
  const yaw = () => ctx.heroine.group.rotation.y;

  /** Точка у фигуры на экране. */
  const onScreen = (x, y) => { const o = ctx.heroine.group.position; ctx.stage.project(A.set(o.x + x, y, o.z + .25), PA); return [PA.x, PA.y]; };
  /** Вывеска, кнопки титула и сама фигура: слову урока сюда нельзя. */
  const signs = () => { const r = ctx.ui?.root; if (!r?.querySelectorAll) return []; const o = r.getBoundingClientRect(), body = [[.36, 0, 1], [.33, 1, 1.32], [.19, 1.32, 1.76]].map(([w, a, b]) => { const [l, t] = onScreen(-w, b), [q, d] = onScreen(w, a); return { x: l, y: t, w: q - l, h: d - t }; }); return body.concat([...r.querySelectorAll('.p-title .word-mark,.p-title .btn')].map((e) => { const b = e.getBoundingClientRect(); return { x: b.left - o.left, y: b.top - o.top, w: b.width, h: b.height }; })); };
  const tutor = title ? createTutor(ctx, (rest) => (down || !ctx.learn?.need?.('spin0') || rest < SPIN0.rest || ctx.primed?.() === false ? null : {
    id: 'spin0', hand: 'swipe', text: { ru: 'Закружи!', en: 'Twirl her!' }, avoid: signs, time: { gap: SPIN0.gap }, path: () => [onScreen(SPIN0.x[0], SPIN0.y[0]), onScreen(SPIN0.x[1], SPIN0.y[1])], live(k, phase) { if (phase === 'grab') ghost = true; if (phase === 'let' && ghost) { ghost = false; swipe(SPIN0.v, clock, true); } },
  })) : null;

  function swipe(v, now, shown = false) {              // отпустили на ходу: v — рад/с пальца; shown — это показала рука, а не сделал игрок
    const same = v * w > 0 && Math.abs(w) > 2.4, against = v * w < 0 && Math.abs(w) > 2.4 && mode !== 'grip';
    if (against) { const n = w + v * TWIRL.brake; if (Math.abs(n) < 2.4 || n * w > 0 && Math.abs(n) < TWIRL.min * .7) { wGoal = 0; mode = 'brake'; return; } wGoal = n * w > 0 ? n : Math.sign(n) * Math.max(TWIRL.min, Math.abs(n)); }
    else wGoal = Math.sign(v) * Math.min(TWIRL.max, Math.max(TWIRL.min, 3.4 + TWIRL.gain * Math.abs(v), same ? Math.abs(w) + TWIRL.again : 0));
    if (!cam && now > backAt && api.base === 'full') { const c = ctx.stage.camera; c.getWorldDirection(A); lift = c.position.y - A.y * c.position.z / A.z - ctx.stage.SHOTS.full.at[1]; }      // титул держит кадр ниже обычного — вернёмся туда же
    if (!wake.on) wake.strew(ctx.stage.sceneId, .5); wGoal = clamp(wGoal, -TWIRL.max, TWIRL.max); mode = 'push'; peaked = false; flareTop = lushTop = 0; tSwipe = now; ctx.heroine.figure?.(); if (!shown) { swipes++; tutor?.done('spin0'); } call = true; roof = STRIP + notchOf(ctx) + 4; twin = !!ctx.garment.paths?.().some((p) => p.id === 'over');
    ctx.audio?.play('whoosh', { gain: .5 + .5 * Math.abs(wGoal) / TWIRL.max, rate: .8 + .04 * Math.abs(wGoal) }); ctx.haptic?.('pop'); log('event', 'twirl', 'w=' + wGoal.toFixed(1));
  }
  function pointer(type, x, y, now, lost) {
    idle = 0; tease = -1;
    if (type === 'down') { down = true; moved = false; x0 = px0 = px1 = x; still = now; px = pxPerRad(ctx.stage); speed.reset(); speed.add(x, now); yaw0 = yaw(); return; }
    if (!down) return;
    if (type === 'move') {
      px1 = x; speed.add(x, now); if (Math.abs(x - x0) > 6) moved = true; if (!moved) return; still = now;
      // Крутится — палец не хватает её намертво, а подгоняет или придерживает; стоит — ведёт 1:1.
      if (mode === 'rest' || mode === 'settle' && Math.abs(w) < 1.6 || mode === 'grip') { if (mode !== 'grip') { mode = 'grip'; x0 = x; yaw0 = yaw(); } goal = yaw0 + (x - x0) / px; }
      return;
    }
    down = false; let v = speed.get(now, TWIRL.quick) / px; const way = px1 - px0;
    if (moved && Math.abs(v) <= TWIRL.flick && Math.abs(way) > TWIRL.novice[0] && ctx.learn?.need?.(lesson)) v = Math.sign(way) * TWIRL.novice[1];      // первый раз ведут осторожно — это тоже взмах
    if (!lost && moved && Math.abs(v) > TWIRL.flick) return swipe(v, now); if (mode === 'grip') { mode = 'rest'; end = now; }
  }
  /** Подол сейчас: самая дальняя от оси точка обеих юбок и средняя высота нижней, м. */
  function hem() {
    const o = ctx.heroine.group.position; let r = 0, y = 0; for (let i = 0; i < 12; i++) { ctx.garment.at('hem', i / 12, HEM); r = Math.max(r, Math.hypot(HEM.pos.x - o.x, HEM.pos.z - o.z)); y += HEM.pos.y / 12; }
    if (twin) for (let i = 0; i < 12; i++) { ctx.garment.at('over', i / 12, HEM); r = Math.max(r, Math.hypot(HEM.pos.x - o.x, HEM.pos.z - o.z)); } rim.r = r; rim.y = y;
  }
  /** Самая малая высота камеры, при которой низ кадра не заходит за край нарисованного пола. */
  const above = (d, half, aim) => { let h = aim; for (let i = 0; i < 3; i++) h = (d - VIEW.floor) * Math.tan(half + Math.atan((h - aim) / d)); return h; };
  /** Камера за подолом. */
  function watch(now, flare) {
    if (now < cam) return; const first = !cam, S = VIEW.every; cam = now + S;
    if (mode !== 'push' && Math.abs(w) < 1.8 && flare < VIEW.off) { cam = view = low = shown = 0; backAt = now + VIEW.back; ctx.stage.rig.shot(api.base, { dur: VIEW.back, y: lift, zoom: api.zoom }); return; }
    const grow = first ? VIEW.first * smooth(3, 8, Math.abs(wGoal)) * smooth(.95, .65, rim.r) : Math.max(0, rim.r - rWas) / S * VIEW.ahead, need = rim.r * (api.hunt ? VIEW.shot[1] : VIEW.air) + grow; rWas = rim.r; view = Math.max(need, view - (VIEW.hold[0] + VIEW.hold[1] * Math.max(0, view - need - .08)) * S); low = Math.max(smooth(.15, .7, flare), low - .5 * S);
    const W = clamp(view, api.hunt ? VIEW.shot[0] : VIEW.wide[0], VIEW.wide[1]);
    const [far, near, wide] = VIEW.dist, foot = api.foot, H = ctx.stage.h - foot, d = lerp(far, lerp(near, wide, smooth(.8, 1.05, W)), low), y = clamp(rim.y - lerp(.14, .04, smooth(.5, .75, rim.y)), ...VIEW.low), aim = lerp(...VIEW.at, low), r = Math.min(rim.r, W), c = ctx.stage.camera, tall = (half) => Math.max(lerp(VIEW.high, y, low), above(d, half, aim), foot ? 0 : above(c.position.z, c.fov * Math.PI / 360, aim));
    let half = Math.atan(Math.max(W / Math.sqrt(d * d - r * r) / (ctx.stage.w / H), VIEW.tall / d)), h = tall(half);
    const brow = Math.atan(Math.tan(Math.atan((VIEW.brow - h) / d) + Math.atan((h - aim) / d)) / (1 - 2 * roof / H)); if (brow > half) { half = brow; h = tall(half); }
    if (Math.abs(half - shown) < .006 && Math.abs(h - shownH) < .015) return; shown = half; shownH = h;
    const all = Math.tan(half) * ctx.stage.h / H, low1 = foot ? h + d * Math.tan(Math.atan((aim - h) / d) - Math.atan(all * foot / ctx.stage.h)) : aim;      // тот же кадр в полосе над лотком: угол шире, взгляд ниже
    ctx.stage.rig.free(pos.set(0, h, d), at.set(0, low1, 0), Math.atan(all) * 360 / Math.PI, VIEW.dur);
  }
  /** Пик ли это. Когда кадр ловит игрок, мгновение ждёт лица: посередине замедления она смотрит на нас. */
  function ripe(now, late) {
    const H = api.hunt; if (!H) return late > .22 && flareTop > TWIRL.peakFlare || late > TWIRL.peakLate; if (now - lastSlow < TWIRL.huntGap) return false;      // махнули поверх рамки — следующая сойдётся, когда время разгонится
    if (late < TWIRL.ripe[0] || late < TWIRL.ripe[1] && flareTop < TWIRL.peakFlare) return false; const s = Math.sign(w) || 1, left = nearTurn(0, s * yaw() + Math.PI) - s * yaw(), [k, dur] = H, lead = Math.abs(w) * (k * dur * .55 + (1 - k) / 9); if (mode === 'settle') return left <= TWIRL.ripeEnd;
    return left <= lead && left > lead * .5 || late > TWIRL.ripe[2];
  }
  function peak(now) {
    peaked = true; const id = ctx.stage.sceneId || 'atelier', [color, n] = SPARK[id] || SPARK.atelier, k = smooth(.15, .7, lushTop);
    log('event', 'twirl.peak', 'flare=' + flareTop.toFixed(2)); ctx.haptic?.('big'); ctx.audio?.play('wow', { gain: .55 + .45 * k });
    A.setFromMatrixPosition(ctx.heroine.bones.hips.matrixWorld); A.y -= .25; ctx.stage.fx.sparkle(A, { n: Math.round(n * (.6 + .4 * k)), color, size: 1.9, spread: .7, speed: 1.1, life: 1.5 });
    wake.kick(.55 + .45 * k); for (let i = 0; i < 9; i++) { const a = (i / 8 - .5) * 2.6, r = rim.r + .25 + .16 * (i * 5 % 9); B.set(Math.sin(a) * r, .03, Math.cos(a) * r); ctx.stage.fx.sparkle(B, { n: 4, color, size: 1.3, spread: .16, speed: .5, life: 1.4 }); }      // и по полу перед ней
    const S = api.hunt || TWIRL.slow, hold = now - lastSlow > (api.hunt ? TWIRL.huntGap : TWIRL.slowGap); if (hold) { lastSlow = now; ctx.slow?.(...S); }
    api.onPeak?.(k, hold ? S[1] : 0);
  }
  function update(dt, now) {
    const h = ctx.heroine; clock = now; tutor?.update(now); if (!h || dt <= 0) return; const y = yaw(), flare = ctx.garment.flare || 0, w0 = w;
    if (bot) bot(now);
    if (mode === 'grip') w = clamp((goal - y) * Math.min(TWIRL.follow, .7 / dt), -TWIRL.max, TWIRL.max);
    else if (mode === 'push') { w = damp(w, wGoal, TWIRL.push, dt); if (Math.abs(w) > Math.abs(wGoal) * .97) mode = 'spin'; }
    else if (mode === 'brake') { w = damp(w, 0, 3.2, dt); if (Math.abs(w) < 1.6) { mode = 'rest'; end = now - TWIRL.home; } }
    else if (mode === 'spin') {
      w -= Math.sign(w) * Math.min(Math.abs(w), (TWIRL.drag0 + TWIRL.drag1 * Math.abs(w)) * dt);
      if (down && !moved && now - still > .16) w = damp(w, 0, 1.6, dt);                                       // придержал пальцем
      const s = Math.sign(w) || 1, a = s * y, left = Math.ceil((a + .35) / TAU) * TAU - a;                     // сколько до анфаса по ходу
      if (Math.abs(w) < TWIRL.settleAt && left <= w * w / (2 * TWIRL.settleA)) { mode = 'settle'; goal = s * (a + left + TWIRL.over); }
    } else if (mode === 'settle') {
      const s = Math.sign(goal - y), left = Math.abs(goal - y);
      if (left > .015 && s * w > .02) w -= s * Math.min(Math.abs(w), w * w / (2 * left) * dt * 1.02); else { mode = 'rest'; end = now - TWIRL.home; leanV += (Math.sign(w0) || 1) * 1.1; }
    } else if (mode === 'turn') {                      // кнопка камеры: ровно к сроку — лицом
      const q = turn, t0 = q.t, t1 = q.t = Math.min(1, t0 + dt / q.T), f = (t) => q.d * t * t * (3 - 2 * t) + q.T * (q.v * t * (1 - t) * (1 - t) - q.s * TWIRL.faceIn * t * t * (1 - t)); w = (f(t1) - f(t0)) / dt;
      if (t1 >= 1) { mode = 'settle'; goal = q.y + q.d + q.s * TWIRL.over; }
    } else {                                           // покой: через паузу мягко лицом к нам
      idle += dt; if (!swipes && !down && tease < 0 && !tutor?.on && idle > TWIRL.tease[teased ? 1 : 0]) { swing = [TWIRL.teaseA, TWIRL.teaseT]; tease = 0; teased++; idle = 0; }
      if (tease >= 0) { tease += dt / swing[1]; const u = Math.min(1, tease); w = clamp((nearTurn(0, y) + swing[0] * Math.sin(TAU * u) * (1 - .45 * u) - y) * 9, -3, 3); if (tease >= 1.15) { tease = -1; idle = 0; } }        // приглашает: туда-обратно, юбка колыхнулась
      else w = down || now - end < TWIRL.home ? damp(w, 0, 10, dt) : damp(w, clamp((nearTurn(0, y) - y) * 3.2, -2.4, 2.4), 7, dt); if (Math.abs(w) < .0005) w = 0;
    }
    // Равновесие: корпус коротко отклоняется и возвращается пружиной.
    leanV += (-lean * 62 - leanV * 7.5) * dt; lean += leanV * dt; const g = h.group; g.rotation.z = clamp(lean * TWIRL.lean / .1, -.07, .07);
    h.spin(w); travelled += Math.abs(w) * dt; rustle.update(dt); if (Math.abs(w) > .8 || cam) hem(); wake.update(dt, now, w, rim);
    pace = damp(pace, smooth(3, 7.5, Math.abs(w)), VIEW.pace, dt); const lush = Math.max(flare, pace * .8);     // шлейф и тяжёлая юбка не взлетают: для них пик — скорость
    if (!peaked && (mode === 'spin' || mode === 'push' || mode === 'settle')) { const late = now - tSwipe; flareTop = Math.max(flareTop, flare); lushTop = Math.max(lushTop, lush); if (ripe(now, late)) peak(now); }
    if (cam || call && now - tSwipe > .05) { call = false; watch(now, lush); }
  }
  /** Бот: n свайпов подряд с паузой, потом ждёт покоя. */
  function auto(n = 1) {
    return new Promise((done) => {
      let left = n, next = 0, t0 = 0; bot = (now) => {
        if (!t0) { t0 = now; next = now + .2; } if (left > 0 && now >= next) { left--; next = now + 1.5; const W = ctx.stage.w; pointer('down', W * .25, 400, now - .09); for (let i = 1; i <= 5; i++) pointer('move', W * (.25 + .1 * i), 400, now - .09 + i * .018); pointer('up', W * .75, 400, now); }
        else if (!left && (mode === 'rest' || now - t0 > 9)) { bot = null; done(); }
      };
    });
  }
  const api = {
    base, pointer, update, auto,
    /** Пик: k — сила; sec — сколько держится замедление (0 — его не было). */
    onPeak: null,
    /** [скорость, секунды] — на пике время почти стоит, пока игрок ловит кадр; null — обычный пик. */
    hunt: null,
    /** px снизу закрыты лотком: кадр твирла держим над ним. */
    foot: 0, zoom: 1,       // zoom — крупность кадра покоя, если она не обычная
    get power() { return clamp(Math.abs(w) / TWIRL.max); }, get turns() { return travelled / TAU; }, get swipes() { return swipes; }, get mode() { return mode; }, get omega() { return w; },
    /** Закружить без пальца: v — скорость взмаха, рад/с. */
    kick(v, now) { swipe(v, now); },
    /** Качнуть юбкой: на a рад туда-обратно за T секунд. Крутится или под пальцем — не мешаем. */
    sway(a, T) { if (mode === 'rest' && !down) { swing = [a, T]; tease = 0; idle = 0; } },
    /** Насколько широк подол сейчас, м от оси. */
    get reach() { hem(); return rim.r; },
    /** Рассыпать по полу то, что лежит в этом месте: лепестки, листки золота, снег. */
    strew(place) { wake.strew(place); },
    /** Угол до лица, рад: 0 — смотрит на нас. */
    get off() { return nearTurn(0, yaw()) - yaw(); },
    /** Довернуться лицом ровно за sec секунд: крутится — по ходу и столько оборотов, сколько выходит само, стоит — коротким путём. */
    face(sec) { down = call = false; tease = -1; peaked = true; const y = yaw(), s = Math.sign(w); let d = api.off; if (Math.abs(w) > 1) { if (d * s < 0) d += TAU * s; d += TAU * s * Math.max(0, Math.round((Math.abs(w) * sec * .45 - Math.abs(d)) / TAU)); } turn = { y, d, v: w, s: Math.sign(d) || 1, t: 0, T: sec }; mode = 'turn'; },
    /** Обнулить счётчики перед новым выходом. */
    reset() { travelled = 0; swipes = 0; idle = teased = 0; tease = -1; w = 0; mode = 'rest'; end = -9; peaked = true; down = call = false; cam = view = shown = low = shownH = lift = pace = 0; backAt = -9; rim.r = .5; rim.y = .3; lean = leanV = 0; bot = null; tutor?.begin(); },
    stop() { tutor?.stop(); api.reset(); rustle.stop(); wake.clear(); if (ctx.heroine) { ctx.heroine.spin(0); ctx.heroine.group.rotation.z = 0; } },
  };
  return api;
}
