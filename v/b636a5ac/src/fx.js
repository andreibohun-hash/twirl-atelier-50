// fx.js — эффекты: воздух места (пылинки, лепестки, снег, светлячки, золотая пыль), искры, кольцо, вспышка, вихрь ткани, конфетти, вспышки фотографов из зала.
// Всё движение считает вершинный шейдер от абсолютного времени: процессор только записывает рождение частицы. Пулы постоянные.
// Искра — это свет: маленькое яркое ядро выше единицы, сияние вокруг дорисовывает блум; лучей-звёздочек нет.
import * as THREE from 'three';
import { mulberry32, log, clamp } from './util.js';

const AIR_N = 150, BURST_N = 420, RINGS = 6, RIBBONS = 3;
/** Вспышки фотографов: сколько живёт сразу; за сколько секунд рассыпается одна волна (как затворы в звуке); гаснет, с; бьёт по платью не чаще, чем раз в gap, — иначе стробоскоп.
 *  Ряды стоят по обе стороны прохода: x — от его края, y — на какой высоте камера, z — вдоль. */
const SNAPS = { pool: 28, wave: 1.1, fade: .055, gap: .36, x: [.10, .62], y: [.72, 1.34], z: [-4.7, -.5], size: [.30, .62], max: 14 };
/** Воздух: сколько частиц, размер (м), скорость, яркость, цвет, вид. Вид: 0 — свет (пыль), 1 — лепесток, 2 — снежинка, 3 — светлячок, 4 — золотая пыль. */
const AIR = {
  dust:      { n: 120, size: .0046, k: 1.9, color: '#ffe2b4', kind: 0 },
  petals:    { n: 34,  size: .026,  k: 1.0, color: '#f6c6d2', kind: 1 },
  snow:      { n: 130, size: .0085, k: 1.0, color: '#f4f9ff', kind: 2 },
  fireflies: { n: 110, size: .0105, k: 7.0, color: '#ffd777', kind: 3 },
  gold:      { n: 150, size: .0056, k: 4.6, color: '#ffcf7c', kind: 4 },
};
const CONFETTI = ['#e98aa4', '#f3c86a', '#fff2e0', '#5b3266', '#9fc3c9', '#d9566f'];

const quadGeo = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
const blend = { transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide };

// кружок нерезкости: чем дальше частица от плоскости героини, тем шире и бледнее
const COC = `
uniform float uFocus, uPxM; varying vec2 vQ; varying vec4 vC; varying float vSoft;
float coc( float z ) { return abs( 1. / max( z, .2 ) - 1. / uFocus ) * uFocus; }`;

const airVS = `
attribute vec4 seed; uniform float uTime, uKind, uAmt, uSize; uniform vec3 uCol, uC; uniform vec2 uWind; ${COC}
float h( float n ) { return fract( sin( n * 91.17 ) * 43758.5453 ); }
void main() {
  float t = uTime, s1 = seed.x, s2 = seed.y, s3 = seed.z, s4 = seed.w; vec3 box = vec3( 2.9, 2.7, 4.6 ), p; float a = 1., sz = uSize * ( .55 + s4 * .9 ), rot = 0., tilt = 1.;
  vec3 v = uKind < .5 ? vec3( .018, -.012, .01 ) : uKind < 1.5 ? vec3( .10, -.17, .05 ) : uKind < 2.5 ? vec3( .07, -.24, .06 ) : uKind < 3.5 ? vec3( .02, .012, .0 ) : vec3( .012, -.05, .01 );
  p = fract( vec3( s1, s2, s3 ) + v * t * ( .6 + s4 * .8 ) / box ) - .5; float edge = smoothstep( .5, .40, abs( p.y ) ) * smoothstep( .5, .42, abs( p.x ) ); p *= box; p += uC;
  p.x += sin( t * ( .3 + s4 * .4 ) + s1 * 6.28 ) * .09 + uWind.x * .2; p.z += cos( t * ( .25 + s2 * .4 ) + s3 * 6.28 ) * .09; p.y += sin( t * .5 + s2 * 6.28 ) * .04;
  vec3 c = uCol;
  if ( uKind < .5 || uKind > 3.5 ) a = .35 + .65 * pow( .5 + .5 * sin( t * ( .5 + s4 ) + s1 * 40. ), 3. );
  if ( uKind > .5 && uKind < 1.5 ) { rot = t * ( .5 + s4 ) + s1 * 6.28; tilt = .35 + .65 * abs( sin( t * ( .8 + s2 ) + s3 * 6.28 ) ); c = mix( c, vec3( 1., .93, .92 ), s2 * .7 ) * ( .55 + .5 * tilt ); }
  if ( uKind > 2.5 && uKind < 3.5 ) { p.y = uC.y - 1.1 + fract( s2 + .03 * sin( t * .2 + s1 * 9. ) ) * 1.7 + sin( t * .7 + s4 * 6.28 ) * .1; a = pow( .5 + .5 * sin( t * ( .8 + s4 * .9 ) + s3 * 6.28 ), 4. ); }
  vec4 m = viewMatrix * vec4( p, 1. ); float z = - m.z, b = coc( z ), r = sz + b * .010 * ( uKind > .5 && uKind < 2.5 ? 1.5 : 1.7 ); vSoft = clamp( b * 1.4, 0., 1. ); float dim = ( sz * sz ) / ( r * r );
  vec2 q = position.xy; float cs = cos( rot ), sn = sin( rot ); vec2 o = vec2( q.x * cs - q.y * sn * tilt, q.x * sn + q.y * cs * tilt ); m.xy += o * r; gl_Position = projectionMatrix * m; vQ = q;
  float solid = uKind > .5 && uKind < 2.5 ? 1. : 0.; a *= edge * uAmt * ( uKind > .5 && uKind < 1.5 ? smoothstep( .25, .9, z ) : smoothstep( .70, .96, z / uFocus ) );   // перед фигурой пылинка расплывается в серое пятно на платье — там её гасим; лепестку можно
  vC = vec4( c, solid ) * a * mix( dim, max( dim, .10 ), solid );
}`;
const airFS = `
uniform float uKind; varying vec2 vQ; varying vec4 vC; varying float vSoft;
void main() { float r = length( vQ ), m;
  if ( uKind > .5 && uKind < 1.5 ) { vec2 q = vQ; q.y += .25 * q.x * q.x; m = smoothstep( 1., mix( .82, .2, vSoft ), length( q * vec2( 1.25, 1.75 ) ) ); }
  else { float s = max( 1. - r * r, 0. ); m = mix( exp( - r * r * 5. ), s * s, vSoft ); }   // нерезкая — мягкое пятно света, не монета
  if ( m < .004 ) discard; gl_FragColor = vC * m; }`;

const burstVS = `
attribute vec4 aP, aV, aC, aS; uniform float uTime; uniform vec4 uFace; ${COC}
void main() { // aP: точка и рождение; aV: скорость и жизнь; aC: цвет и вид; aS: размер, вращение, сопротивление, тяжесть
  float t = uTime - aP.w, L = aV.w, u = t / L; if ( t < 0. || u >= 1. || L <= 0. ) { gl_Position = vec4( 0., 0., 2., 1. ); vQ = vec2( 0. ); vC = vec4( 0. ); vSoft = 0.; return; }
  float k = aS.z; vec3 p = aP.xyz + aV.xyz * ( 1. - exp( - k * t ) ) / k; float kind = aC.w, a, tilt = 1., rot = aS.y * 6.28;
  if ( kind > 1.5 ) { // конфетти: летит, тормозит, планирует, качаясь
    float g = aS.w; p.y -= g * ( t - ( 1. - exp( - k * t ) ) / k ) / k; p.x += sin( t * ( 2. + aS.y * 3. ) + rot ) * .05 * min( t, 1. ); p.y = max( p.y, .006 ); rot += t * ( 3. + aS.y * 6. ) * ( p.y > .01 ? 1. : 0. ); tilt = p.y > .01 ? cos( t * ( 5. + aS.y * 7. ) ) : .25; a = smoothstep( 1., .82, u );
  } else { p.y -= .5 * aS.w * t * t; a = pow( 1. - u, 1.6 ) * smoothstep( 0., .06, u ) * ( .62 + .38 * sin( t * ( 26. + aS.y * 30. ) + aS.y * 50. ) ); }
  vec4 m = viewMatrix * vec4( p, 1. );
  if ( kind > 1.5 && uFace.w > .5 ) { // бумажки перед ней обтекают лицо, как вода камень: на экране внутрь овала не заходит ни одна
    vec3 f = ( viewMatrix * vec4( uFace.xyz, 1. ) ).xyz; if ( m.z > f.z - .1 ) { float k = f.z / m.z; vec2 q = ( m.xy * k - f.xy ) / vec2( .19, .27 ); float r = length( q ) + 1e-4; q *= sqrt( r * r + 1.1 ) / r; m.xy = ( q * vec2( .19, .27 ) + f.xy ) / k; }
  }
  float sz = aS.x * ( kind > 1.5 ? 1. : mix( 1., .45, u ) ); vec2 q = position.xy; vQ = q; vSoft = 0.;
  if ( kind > 1.5 ) q *= vec2( .62, abs( tilt ) + .06 ); float cs = cos( rot ), sn = sin( rot ); m.xy += vec2( q.x * cs - q.y * sn, q.x * sn + q.y * cs ) * sz; gl_Position = projectionMatrix * m;
  float lit = kind > 1.5 ? .62 + .55 * abs( tilt ) : 1.; vC = vec4( aC.rgb * lit * a, kind > 1.5 ? a : 0. );
}`;
const burstFS = `
varying vec2 vQ; varying vec4 vC; varying float vSoft;
void main() { if ( vC.a > 0. ) { gl_FragColor = vC; return; } float r = dot( vQ, vQ ), m = exp( - r * 9. ) * 1.0 + exp( - r * 60. ) * 5.; if ( r > 1. ) discard; gl_FragColor = vec4( vC.rgb * m, 0. ); }`;

const ringVS = 'attribute vec4 aP, aC; uniform float uTime; varying vec2 vQ; varying vec4 vC; void main() { float u = ( uTime - aP.w ) / .75; if ( u < 0. || u > 1. || aC.w <= 0. ) { gl_Position = vec4( 0., 0., 2., 1. ); vQ = vec2( 0. ); vC = vec4( 0. ); return; } vec4 m = viewMatrix * vec4( aP.xyz, 1. ); float e = 1. - pow( 1. - u, 3. ); m.xy += position.xy * aC.w * ( .25 + e ); gl_Position = projectionMatrix * m; vQ = position.xy; vC = vec4( aC.rgb, 1. - u ); }';
const ringFS = 'varying vec2 vQ; varying vec4 vC; void main() { float r = length( vQ ), w = .014 + .030 * vC.a, d = ( r - .84 ) / w; float m = ( exp( - d * d ) * .75 + exp( - abs( d ) * .55 ) * .10 ) * vC.a * vC.a + exp( - r * r * 9. ) * pow( vC.a, 7. ) * .5; if ( r > 1. ) discard; gl_FragColor = vec4( vC.rgb * m, 0. ); }';

// нить света вокруг фигуры: тонкая полоса по винтовой линии снаружи юбки, бежит снизу вверх и тает
const ribVS = `attribute vec3 aT; uniform float uTime; uniform vec4 uS[ 3 ]; uniform vec4 uO[ 3 ]; varying vec3 vR; varying vec3 vCol; uniform vec3 uCol;
void main() {
  int i = int( aT.z ); vec4 s = uS[ i ], o = uO[ i ]; float u = ( uTime - s.x ) / s.y; if ( u < 0. || u > 1. ) { gl_Position = vec4( 0., 0., 2., 1. ); vR = vec3( 0. ); vCol = vec3( 0. ); return; }
  float e = 1. - pow( 1. - u, 2.2 ), x = aT.x, a = s.z + ( x * .95 + e * 1.35 ) * 6.2832, y = mix( .05, 1.34, clamp( x * .42 + e * .62, 0., 1.1 ) ) + .03 * sin( x * 7. + s.z );
  float r = mix( .80, .34, smoothstep( .05, 1.25, y ) ) * s.w + .02 * sin( x * 11. + s.z * 2. ); vec3 p = o.xyz + vec3( sin( a ) * r, y, cos( a ) * r );
  p.y += aT.y * ( .008 + .016 * sin( 3.1416 * x ) ); gl_Position = projectionMatrix * viewMatrix * vec4( p, 1. ); vR = vec3( x, aT.y, u ); vCol = uCol * ( .55 + .45 * cos( a ) );
}`;
const ribFS = `varying vec3 vR; varying vec3 vCol;
void main() { float x = vR.x, u = vR.z, v = 1. - abs( vR.y ), m = smoothstep( 0., .55, x ) * smoothstep( 1., .93, x ) * ( .22 * v * v + 1.1 * pow( v, 9. ) ) * smoothstep( 0., .10, u ) * pow( 1. - u, 1.2 ); gl_FragColor = vec4( vCol * m * 1.5, 0. ); }`;

// вспышка фотографа: белое ядро и мягкий ореол, гаснет за десятую долю секунды. Лучей нет — сияние дорисует блум
const snapVS = `
attribute vec4 aP; attribute vec2 aQ; uniform float uTime, uFade; varying vec2 vQ; varying float vI;
void main() { float t = uTime - aP.w; vQ = position.xy; vI = 0.; if ( t < 0. || t > uFade * 5. ) { gl_Position = vec4( 0., 0., 2., 1. ); return; }
  vI = aQ.y * exp( - t / uFade ); vec4 m = viewMatrix * vec4( aP.xyz, 1. ); m.xy += position.xy * aQ.x; gl_Position = projectionMatrix * m; }`;
const snapFS = `
varying vec2 vQ; varying float vI;
void main() { float r = length( vQ ); if ( r > 1. || vI <= 0. ) discard; float e = 1. - r; vec3 c = vec3( .86, .92, 1. ) * ( 26. * exp( - r * r * 620. ) + 1.5 * exp( - r * r * 42. ) ) + vec3( .62, .70, 1. ) * .20 * e * e; gl_FragColor = vec4( c * vI, 0. ); }`;

export function createFx(stage) {
  const air = stage.air, rnd = mulberry32(4021), C = new THREE.Color(), T = { value: 0 }, F = { value: 5.4 }, P = { value: 1 }, FACE = new THREE.Vector4(0, 1.57, 0, 0);   // FACE — где её лицо; w — есть ли она на сцене
  // ── воздух
  const ag = quadGeo(), seed = new Float32Array(AIR_N * 4); for (let i = 0; i < seed.length; i++) seed[i] = rnd(); ag.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4)); ag.instanceCount = 0;
  const aU = { uTime: T, uFocus: F, uPxM: P, uKind: { value: 0 }, uAmt: { value: 0 }, uSize: { value: .005 }, uCol: { value: new THREE.Color() }, uC: { value: new THREE.Vector3(0, 1.1, -.2) }, uWind: { value: new THREE.Vector2() } };
  const airM = new THREE.Mesh(ag, new THREE.ShaderMaterial({ name: 'fx.air', uniforms: aU, vertexShader: airVS, fragmentShader: airFS, ...blend })); airM.frustumCulled = false; airM.renderOrder = 60; air.add(airM);
  let kind = null, next = null, amt = 0;
  // ── искры и конфетти: общий пул по кругу
  const bg = quadGeo(), at = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(BURST_N * 4), 4); a.setUsage(THREE.DynamicDrawUsage); bg.setAttribute(n, a); return a; }, aP = at('aP'), aV = at('aV'), aC = at('aC'), aS = at('aS'); bg.instanceCount = BURST_N;
  for (let i = 0; i < BURST_N; i++) aP.array[i * 4 + 3] = -100;
  const bm = new THREE.Mesh(bg, new THREE.ShaderMaterial({ name: 'fx.burst', uniforms: { uTime: T, uFocus: F, uPxM: P, uFace: { value: FACE } }, vertexShader: burstVS, fragmentShader: burstFS, ...blend })); bm.frustumCulled = false; bm.renderOrder = 62; bm.visible = false; air.add(bm);
  let head = 0, busyTill = -1; const lives = [];
  const put = (px, py, pz, t0, vx, vy, vz, life, r, g, b, k, size, rot, drag, grav) => {
    const i = head * 4; aP.array[i] = px; aP.array[i + 1] = py; aP.array[i + 2] = pz; aP.array[i + 3] = t0; aV.array[i] = vx; aV.array[i + 1] = vy; aV.array[i + 2] = vz; aV.array[i + 3] = life; aC.array[i] = r; aC.array[i + 1] = g; aC.array[i + 2] = b; aC.array[i + 3] = k; aS.array[i] = size; aS.array[i + 1] = rot; aS.array[i + 2] = drag; aS.array[i + 3] = grav;
    head = (head + 1) % BURST_N; busyTill = Math.max(busyTill, t0 + life);
  };
  const flush = () => { aP.needsUpdate = aV.needsUpdate = aC.needsUpdate = aS.needsUpdate = true; bm.visible = true; };
  // ── кольца
  const rg = quadGeo(), rP = new THREE.InstancedBufferAttribute(new Float32Array(RINGS * 4).fill(-100), 4), rC = new THREE.InstancedBufferAttribute(new Float32Array(RINGS * 4), 4); rg.setAttribute('aP', rP); rg.setAttribute('aC', rC); rg.instanceCount = RINGS;
  const ringM = new THREE.Mesh(rg, new THREE.ShaderMaterial({ name: 'fx.ring', uniforms: { uTime: T }, vertexShader: ringVS, fragmentShader: ringFS, ...blend, depthTest: false })); ringM.frustumCulled = false; ringM.renderOrder = 63; ringM.visible = false; air.add(ringM); let ringI = 0, ringTill = -1;
  // ── ленты вихря
  const SEG = 72, n = RIBBONS * (SEG + 1) * 2, rt = new Float32Array(n * 3), ix = []; for (let r = 0; r < RIBBONS; r++) for (let i = 0; i <= SEG; i++) { const b = (r * (SEG + 1) + i) * 2; rt.set([i / SEG, -1, r, i / SEG, 1, r], b * 3); if (i < SEG) ix.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); wg.setAttribute('aT', new THREE.BufferAttribute(rt, 3)); wg.setIndex(ix);
  const wU = { uTime: T, uCol: { value: new THREE.Color(1, .9, .7) }, uS: { value: Array.from({ length: 3 }, () => new THREE.Vector4(-100, 1, 0, 1)) }, uO: { value: Array.from({ length: 3 }, () => new THREE.Vector4()) } };
  const ribM = new THREE.Mesh(wg, new THREE.ShaderMaterial({ name: 'fx.ribbon', uniforms: wU, vertexShader: ribVS, fragmentShader: ribFS, ...blend })); ribM.frustumCulled = false; ribM.renderOrder = 61; ribM.visible = false; air.add(ribM); let ribTill = -1;
  // ── вспышки фотографов
  const sg = quadGeo(), sP = new THREE.InstancedBufferAttribute(new Float32Array(SNAPS.pool * 4).fill(-100), 4), sQ = new THREE.InstancedBufferAttribute(new Float32Array(SNAPS.pool * 2), 2); sP.setUsage(THREE.DynamicDrawUsage); sQ.setUsage(THREE.DynamicDrawUsage); sg.setAttribute('aP', sP); sg.setAttribute('aQ', sQ); sg.instanceCount = SNAPS.pool;
  const snapM = new THREE.Mesh(sg, new THREE.ShaderMaterial({ name: 'fx.snaps', uniforms: { uTime: T, uFade: { value: SNAPS.fade } }, vertexShader: snapVS, fragmentShader: snapFS, ...blend })); snapM.frustumCulled = false; snapM.renderOrder = 59; snapM.visible = false; air.add(snapM);
  let snapI = 0, snapTill = -1, lastHit = -1, snapSide = 1; const hits = Array.from({ length: 12 }, () => ({ t: -9, side: 1, k: 0 })); let hitI = 0;
  // ── конец эффекта — в журнал (PROTO-BASE §11: пара fx.start / fx.end)
  const start = (name, life, info = '') => { log('fx.start', name, info); lives.push({ name, end: T.value + life }); };
  let flash = 0, flashV = 0;
  const fx = {
    /** Искры света: разлетаются, мерцают и гаснут. size — множитель размера, spread — разброс рождения, м. */
    sparkle(pos, { n: cnt = 12, color = '#ffe2a6', size = 1, spread = .1, speed = .35, life = .9 } = {}) {
      C.set(color); const t = T.value, m = 2.6; for (let i = 0; i < Math.min(cnt, 120); i++) { const a = rnd() * 6.283, z = rnd() * 2 - 1, q = Math.sqrt(1 - z * z), r = Math.cbrt(rnd()), v = speed * (.3 + rnd()); const dx = Math.cos(a) * q, dy = z, dz = Math.sin(a) * q;
        put(pos.x + dx * r * spread, pos.y + dy * r * spread, pos.z + dz * r * spread, t + rnd() * .12, dx * v, dy * v + .12, dz * v, life * (.5 + rnd() * .8), C.r * m, C.g * m, C.b * m, 0, size * (.010 + rnd() * .012), rnd(), 3.2, .25); } flush(); start('sparkle', life, cnt);
    },
    /** Мягкое кольцо света, раскрывается от точки. r — радиус, м. */
    ring(pos, { color = '#ffe2a6', r = .2 } = {}) { C.set(color); const i = ringI * 4; rP.array.set([pos.x, pos.y, pos.z, T.value], i); rC.array.set([C.r * 1.5, C.g * 1.5, C.b * 1.5, r], i); ringI = (ringI + 1) % RINGS; rP.needsUpdate = rC.needsUpdate = true; ringTill = T.value + .8; ringM.visible = true; start('ring', .75, r); },
    /** Вспышка всего кадра: k = 1 — как у фотоаппарата. */
    flash(k = 1) { flash = Math.max(flash, k); start('flash', .5, k); },
    /** Сколько света от вспышек сейчас падает на неё слева и справа, 0…1: свет ставит stage.js. */
    hit: { l: 0, r: 0 },
    /** Вспышки фотографов по обе стороны прохода: n штук россыпью за SNAPS.wave секунд, первая — сразу. */
    flashes(n = 4) {
      n = Math.min(Math.round(n), SNAPS.max); const t = T.value, mix = (a, k) => a[0] + (a[1] - a[0]) * k; if (n <= 0) return;
      for (let i = 0; i < n; i++) {
        const t0 = t + (i ? SNAPS.wave * (i - .5 + rnd()) / n : 0), side = snapSide = -snapSide, z = mix(SNAPS.z, rnd()), k = .55 + .45 * rnd(), j = snapI++ % SNAPS.pool; sP.setXYZW(j, side * (.80 + .0487 * z + mix(SNAPS.x, rnd())), mix(SNAPS.y, rnd()), z, t0); sQ.setXY(j, mix(SNAPS.size, rnd()), k);
        if (t0 - lastHit >= SNAPS.gap) { lastHit = t0; const h = hits[hitI++ % hits.length]; h.t = t0; h.side = side; h.k = k; }
      }
      sP.needsUpdate = sQ.needsUpdate = true; snapM.visible = true; snapTill = Math.max(snapTill, t + SNAPS.wave + SNAPS.fade * 5); start('flashes', SNAPS.wave, n);
    },
    ambient(name) { next = AIR[name] ? name : null; fx.kind = next; if (next !== kind) log('event', 'ambient', next || 'none'); },
    /** Вихрь при набросе ткани: ленты света по спирали вокруг фигуры и пыль, которую они поднимают. */
    swirl(center, power = 1, { color = '#ffe6bd' } = {}) {
      C.set(color); wU.uCol.value.copy(C).multiplyScalar(1.1 * power); const y = 0; for (let i = 0; i < RIBBONS; i++) { wU.uS.value[i].set(T.value + i * .10, 1.25 + i * .12, i * 2.09 + .4, 1 + i * .12); wU.uO.value[i].set(center.x, y, center.z, 0); }
      ribTill = T.value + 1.8; ribM.visible = true; const cnt = Math.round(46 * clamp(power, .2, 2)); for (let i = 0; i < cnt; i++) { const a = rnd() * 6.283, h = rnd() * 1.3, r = .78 - h * .34 + rnd() * .16, v = .8 + rnd() * .9; put(center.x + Math.sin(a) * r, .05 + h, center.z + Math.cos(a) * r, T.value + h * .45 + rnd() * .2, Math.cos(a) * v * power, .35 + rnd() * .5, -Math.sin(a) * v * power, .7 + rnd() * .7, C.r * 3, C.g * 3, C.b * 3, 0, .008 + rnd() * .011, rnd(), 2.4, .1); } flush(); start('swirl', 1.5, power);
    },
    confetti() {
      const t = T.value, c = aU.uC.value; for (let i = 0; i < 130; i++) { C.set(CONFETTI[(rnd() * CONFETTI.length) | 0]); const s = i % 2 ? 1 : -1, up = 1.7 + rnd() * 1.5; put(c.x + s * (.95 + rnd() * .2), .35 + rnd() * .3, c.z + .2 + (rnd() - .5) * .8, t + rnd() * .22, -s * (.7 + rnd() * 1.6), up * 1.7, (rnd() - .4) * 1.5, 3.2 + rnd() * 1.6, C.r, C.g, C.b, 2, .011 + rnd() * .010, rnd(), 1.9, 1.5 + rnd() * .6); } flush(); start('confetti', 4.6);
    },
    resize(w, h, dpr) { P.value = h * dpr; },
    update(dt, now) {
      T.value = now; const cam = stage.camera; F.value = Math.max(.5, cam.position.distanceTo(FOCUS.set(stage.set_x || 0, 1, stage.set_z || 0)));
      // воздух: старый тает, новый проявляется — без хлопка
      if (kind !== next) { amt -= dt / .5; if (amt <= 0) { amt = 0; kind = next; const a = AIR[kind]; ag.instanceCount = a ? a.n : 0; if (a) { aU.uKind.value = a.kind; aU.uSize.value = a.size; aU.uCol.value.set(a.color).multiplyScalar(a.k); } } } else if (kind) amt = Math.min(1, amt + dt / 1.2);
      aU.uAmt.value = amt; airM.visible = amt > .001 && !!kind; aU.uC.value.set(stage.root.visible ? 0 : 0, 1.25, .1); aU.uWind.value.x = stage.wind.value; { const f = stage.form.value; FACE.x = f.x; FACE.z = f.y + .08; FACE.w = f.z && stage.root.visible ? 1 : 0; }
      if (bm.visible && now > busyTill + .1) bm.visible = false; if (ringM.visible && now > ringTill) ringM.visible = false; if (ribM.visible && now > ribTill) ribM.visible = false;
      let hl = 0, hr = 0; if (now < snapTill + .1) for (const h of hits) { const u = now - h.t; if (u < 0 || u > SNAPS.fade * 5) continue; const k = h.k * Math.exp(-u / SNAPS.fade); if (h.side < 0) hl = Math.max(hl, k); else hr = Math.max(hr, k); } fx.hit.l = hl; fx.hit.r = hr; if (snapM.visible && now > snapTill) snapM.visible = false;
      flash = flash > .002 ? flash * Math.exp(-dt * 7) : 0; if (stage.post) stage.post.uFlash.value.x = flash;
      for (let i = lives.length - 1; i >= 0; i--) if (now >= lives[i].end) { log('fx.end', lives[i].name); lives.splice(i, 1); }
    },
  };
  const FOCUS = new THREE.Vector3();
  return fx;
}
