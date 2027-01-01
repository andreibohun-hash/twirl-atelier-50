// set.js — место действия одним проходом: задник, спроецированный на настоящую стену и пол, плюс живая тень, контакт и отражение.
// Задник нарисован под камеру «в рост», поэтому проекция тем же объективом кладёт рисованный пол ровно на y = 0:
// при движении камеры появляется честный параллакс, а тень и отражение ложатся поверх рисунка.
import * as THREE from 'three';
import { PLATE_CAM, WALL_Z, TABLE_SIZE } from './places.js';

const FLOOR_PX = 256;        // буфер пола: R — свет ключа, G — контактное затенение
const CONTACT_PX = 128; export const CONTACT_H = .42;   // съёмка снизу: всё, что ниже 42 см над полом, темнит пол
export const BLOBS = 8;      // пятен тени в безопасном режиме
export const DEEP = 2.5;     // во сколько раз темнее настоящего лежит размытый задник в безопасном режиме: в восемь бит яркие окна иначе не помещаются
const BOKEH_W = 270, BOKEH_R = 30;         // размытый двойник задника: ширина и радиус кружка в пикселях задника
const ZOOM_MAX = 2.6;        // насколько рисунок может вырасти, чтобы закрыть широкий кадр: пику твирла нужно до 2,1
const setVS = `
varying vec3 vDir; uniform mat4 uInvVP; uniform vec3 uCam; uniform mat3 uSetRot;
void main() { vec4 f = uInvVP * vec4( position.xy, 1., 1. ); vDir = uSetRot * ( f.xyz / f.w - uCam ); gl_Position = vec4( position.xy, 1., 1. ); }`;

const setFS = `
#ifndef saturate
#define saturate( a ) clamp( a, 0., 1. )
#endif
varying vec3 vDir; uniform vec3 uCamSet; uniform mat4 uPlateVP; uniform float uWallZ, uZoom, uJoin;   // uJoin: высота линии пола на рисунке
uniform sampler2D tA, tB, tBokA, tBokB, tTable, tFloor, tRefl; uniform float uPlateMix, uFocus, uTableA, uTableB;
uniform vec4 uRect; uniform mat4 uReflVP; uniform mat3 uSetInv; uniform vec4 uRefl; // uRefl: сила, размытие, есть ли, радиус фигуры
uniform float uFar; uniform vec3 uShTint, uFig; uniform vec4 uSh; uniform vec2 uGlow; uniform vec2 uReflPx; uniform vec4 uBack, uShaft; uniform vec3 uTone; uniform float uAsp, uTime, uDeep; // uDeep: за краем пола земля продолжается (сад) — тень идёт по ней дальше
const float JOIN = .10;   // на какой доле высоты рисунка пол отпускает рост стены
vec2 mirror( vec2 u ) { return 1. - abs( 1. - mod( u, 2. ) ); }
// Фон — сцена для платья: тише, темнее и глубже рисунка (uBack: яркость, насыщенность, глубина полутонов, тень за фигурой).
// Яркими остаются только нарисованные окна и лампы: они чуть выше единицы и дают настоящее сияние.
vec3 hdr( vec3 c, float g ) { float l = dot( c, vec3( .3, .55, .15 ) ), hi = smoothstep( .46, .92, l ); c = mix( vec3( l ), c, mix( uBack.y, 1.05, hi * hi ) ) * mix( uTone, vec3( 1. ), hi ); return c * ( mix( uBack.x * mix( 1., min( l * 1.9, 1.15 ), uBack.z ), 1., hi * .72 ) + g * smoothstep( .74, 1., l ) ); }
vec3 plate( vec2 u, float blur ) {
  vec3 a = hdr( texture2D( tA, u ).rgb, uGlow.x ), b = hdr( texture2D( tB, u ).rgb, uGlow.y );
  vec3 s = mix( a, b, uPlateMix ), k = mix( texture2D( tBokA, u ).rgb, texture2D( tBokB, u ).rgb, uPlateMix );
#ifdef SAFE
  k *= ${DEEP}; s += k * smoothstep( .75, 1.7, dot( k, vec3( .3, .55, .15 ) ) ) * .16;   // сияние вокруг окон и ламп: послеобработки нет, а размытый рисунок уже есть
#endif
  k = hdr( k, 0. );
  return mix( s, k, blur );
}
// мягкая выборка отражения из мип-уровней: четыре соседних пробы убирают квадраты
vec4 refl( vec2 u, float lod ) { vec2 d = uReflPx * exp2( lod ) * .5; return .25 * ( textureLod( tRefl, u + d * vec2( .5, 1. ), lod ) + textureLod( tRefl, u + d * vec2( -1., .5 ), lod ) + textureLod( tRefl, u + d * vec2( -.5, -1. ), lod ) + textureLod( tRefl, u + d * vec2( 1., -.5 ), lod ) ); }
// луч из верхнего левого окна: три мягкие полосы за спиной героини, чуть дышат
uniform vec2 uPx; const float WALLN = -2.4;
#ifdef SAFE
uniform vec4 uBlob[ 8 ]; uniform vec2 uBlobK[ 8 ];   // пятно: центр и полуоси, м; тень и контакт
#endif
float beams( vec2 u ) {
  vec2 p = ( u - vec2( -.08, 1.06 ) ) * vec2( uAsp, 1. ); float r = length( p ), a = atan( - p.y, p.x );
  float b = exp( -pow( ( a - .98 ) / .055, 2. ) ) * .9 + exp( -pow( ( a - 1.13 ) / .035, 2. ) ) * .6 + exp( -pow( ( a - .80 ) / .045, 2. ) ) * .5;
  return b * ( .85 + .15 * sin( uTime * .35 + a * 9. ) ) * smoothstep( 1.25, .15, r ) * smoothstep( .0, .22, r );
}
// ── сад: кромка террасы утоплена — из-за камня поднимается трава, под кустами тень, по плитам лепестки
vec3 h3( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * vec3( .1031, .1030, .0973 ) ); q += dot( q, q.yxz + 33.33 ); return fract( ( q.xxy + q.yzz ) * q.zyx ); }
float edge( float x ) { return smoothstep( .52, 1.02, abs( x ) / uZoom ); }              // дорожка посередине открыта, трава по бокам — там же, где кусты на рисунке
/** Пучки травы на отвесной плоскости: p — метры, y от камня. Возвращает плотность и место на травинке 0..1. */
vec2 tuft( vec2 p, float seed, float px ) {
  vec2 o = vec2( 0. ); const float W = .0085, CLUMP = 17.;
  for ( int k = -3; k < 4; k ++ ) { // травинки расходятся веером из пучка; пучки разной высоты и местами пропущены
    float i = floor( p.x / W ) + float( k ), j = floor( i / CLUMP ); vec3 r = h3( vec2( i, seed ) ), g = h3( vec2( j, seed + 9. ) ); float x0 = ( i + r.x ) * W, u = ( i + .5 ) / CLUMP - j, H = ( .050 + .085 * r.y ) * ( .55 + .75 * g.x ) * sqrt( 4. * u * ( 1. - u ) ) * edge( x0 ) * step( g.z, .30 + .55 * edge( x0 ) ), t = p.y / max( H, 1e-3 );
    if ( H > .030 && t < 1. ) { float w = mix( .0030, .0004, t ), m = ( 1. - smoothstep( w, w + px * 1.6, abs( p.x - x0 - ( ( u - .5 ) * 1.1 + ( r.z - .5 ) * .5 ) * .075 * t * t ) ) ) * smoothstep( 0., .016, p.y ) * ( 1. - .45 * t ); if ( m > o.x ) o = vec2( m, t ); }
  }
  return o;
}
/** Лепестки на полу: rgb — цвет, a — плотность. Издали лепесток видно с ребра, поэтому вглубь он длиннее. */
vec4 petals( vec2 p, float s, float seed, vec2 px ) { // px — сколько метров в пикселе поперёк и вглубь
  vec2 g = p / vec2( s, s * 1.6 ), c = floor( g ); vec3 r = h3( c + seed ), q = h3( c + seed + 17. ); vec2 m = ( c + .5 ) * vec2( s, s * 1.6 );
  float many = mix( .10, .86, edge( m.x ) * smoothstep( -.7, -2.9, m.y ) ) * smoothstep( .6, -1.2, m.y ); if ( q.z > many ) return vec4( 0. );
  vec2 o = ( g - c - .5 - ( r.xy - .5 ) * .5 ) * vec2( s, s * 1.6 ); float a = q.x * 6.2832, L = mix( .016, .026, q.y ); o.y *= .42; vec2 n = abs( normalize( o + 1e-5 ) ); o = mat2( cos( a ), sin( a ), - sin( a ), cos( a ) ) * o / L; o.y *= 1.45; o.x += o.y * o.y * .35;
  float d = length( o ), w = min( ( n.x * px.x + n.y * px.y * .42 ) / L, .9 ); float body = 1. - smoothstep( 1. - w, 1. + w, d ), sh = ( 1. - smoothstep( .7, 1.6, length( o + vec2( -.2, .3 ) ) ) ) * .30;
  vec3 k = mix( vec3( .74, .27, .30 ), vec3( .92, .60, .52 ), r.z ) * ( .66 + .5 * smoothstep( -1., .9, o.y - o.x * .4 ) ); return vec4( k * body, max( body, sh ) );
}
void main() {
  vec3 d = normalize( vDir ), c = uCamSet; vec3 col; float pa = length( fwidth( d ) ) * .6;   // pa — угол одного пикселя
  float tf = d.y < -1e-4 ? - c.y / d.y : 1e6; vec3 F = c + d * tf;
  float tw = ( uWallZ - c.z ) / min( d.z, -1e-4 ); vec3 W = c + d * tw;
  float table = mix( uTableA, uTableB, uPlateMix );
  bool onFloor = F.z > uWallZ && tf < 60.;
  vec3 P = onFloor ? F : W;
  // камера смотрит шире рисунка (твирл) — он растёт от линии пола и закрывает кадр, см. cover(). Пол растёт только вширь: отблески на нём остаются прямыми, а плиты не едут под ногами
  vec4 q = uPlateVP * vec4( P, 1. ); vec2 qn = q.xy / q.w; float dj = uJoin - qn.y, kz = 1. - 1. / uZoom; qn.x /= uZoom; qn.y = onFloor ? uJoin - dj + kz * JOIN * ( 1. - exp( - dj / JOIN ) ) : uJoin - dj / uZoom;   // у стыка пол растёт вместе со стеной и плавно отстаёт: иначе на линии пола виден перелом
  vec2 u = mirror( qn * .5 + .5 ), out2 = max( abs( qn ) - 1., 0. );
  float far = onFloor ? smoothstep( .2, 2.6, - P.z ) : 1.;
  col = plate( u, max( uFocus * far, .9 * smoothstep( 0., .22, max( out2.x, out2.y ) ) ) );  // за краем рисунка он отражается зеркально — там размыт, как передний план
  if ( uDeep > .01 && table < .5 ) {
    float sharp = uDeep * ( 1. - smoothstep( .25, .75, uFocus ) );
    col *= 1. - uDeep * .50 * edge( P.x ) * ( onFloor ? smoothstep( -2.5, -3.53, F.z ) : smoothstep( .34, 0., W.y ) );   // тень от кустов: по обе стороны стыка одинаковая, поэтому сам стык не виден
    if ( onFloor && F.z < .6 ) {
      vec2 px = pa * tf * vec2( 1., 1. / max( - d.y, .06 ) ); vec4 a = petals( F.xz, .125, 3., px ), b = petals( F.xz + .37, .185, 41., px ); if ( b.a > a.a ) a = b; float lit = .52 + .28 * smoothstep( -3.4, -1.2, F.z ); col = mix( col, a.rgb * lit, a.a * sharp * .85 );
    }
    for ( int k = 0; k < 2; k ++ ) { // два ряда травы: у самой кромки и чуть ближе
      float t = ( uWallZ + .03 + .20 * float( k ) - c.z ) / min( d.z, -1e-4 ); vec2 p = c.xy + d.xy * t; if ( p.y < 0. || p.y > .20 ) continue;
      vec2 g = tuft( p, 5. + float( k ) * 31., pa * t ); col = mix( col, mix( col * .30, mix( vec3( .060, .064, .030 ), vec3( .17, .120, .050 ), step( p.x, 0. ) ), g.y ), g.x * sharp * .85 );   // у корня темно, кончики ловят закат слева
    }
  }
  if ( table > .001 ) { // столешница: своя картинка в метрах, за дальним краем — размытая мастерская
    vec3 t = texture2D( tTable, mirror( F.xz / vec2( ${TABLE_SIZE[0].toFixed(2)}, ${TABLE_SIZE[1].toFixed(2)} ) + .5 ) ).rgb;
    vec4 qb = uPlateVP * vec4( W.x * 1.4, W.y * 1.1 + .75, uWallZ, 1. ); vec3 bk = plate( mirror( qb.xy / qb.w * .5 + .5 ), 1. ) * .9;
    float edge = tf < 40. ? smoothstep( -.70, -.66, F.z ) : 0.; col = mix( col, mix( bk, t, edge ), table );
  }
  float ground = onFloor || table > .5 ? 1. : uDeep;
  if ( tf < 60. && ground > .01 ) {
    vec3 Fw = uSetInv * F; vec2 fu = ( Fw.xz - uRect.xy ) / uRect.z + .5; vec2 e = abs( fu - .5 ); float in1 = ( 1. - smoothstep( .40, .5, max( e.x, e.y ) ) ) * ground;
    if ( in1 > 0. ) {
#ifdef SAFE
      float sh = 1., ct = 1.; for ( int i = 0; i < 8; i ++ ) { vec2 q = ( Fw.xz - uBlob[ i ].xy ) / uBlob[ i ].zw; float m = 1. - smoothstep( .50, 1.35, length( q ) ); sh *= 1. - uBlobK[ i ].x * m; ct *= 1. - uBlobK[ i ].y * m; } sh = ( 1. - sh ) * in1; ct = ( 1. - ct ) * in1;
#else
      vec4 f = texture2D( tFloor, fu ); float sh = ( 1. - f.r ) * in1, ct = f.g * in1;
#endif
      col *= mix( vec3( 1. ), uShTint, uSh.x * sh );
      col *= 1. - uSh.y * ct; col *= mix( vec3( 1. ), uShTint * 1.25, uSh.z * ct );
    }
    float inR = in1;
    if ( uRefl.z > .5 && table < .5 && onFloor ) {
      vec4 r = uReflVP * vec4( Fw, 1. ); vec2 ru = r.xy / r.w * .5 + .5;
      // на какой высоте отражённый луч проходит сквозь фигуру: у ног отражение чёткое, выше расплывается и гаснет
      float hz = max( 0., dot( F.xz - uFig.xz, normalize( - d.xz ) ) ) * ( - d.y ) / max( length( d.xz ), 1e-3 );
      float lod = uRefl.y + 2.9 * uFar * smoothstep( 0., 1.2, hz ); vec4 rc = refl( ru, lod );
      float fr = .35 + .65 * pow( 1. - saturate( - d.y ), 3. ), rw = saturate( rc.a ) * uRefl.x * fr * exp( - hz * uFar ) * inR; vec3 rr = rc.rgb / max( rc.a, 1e-3 );
      col = mix( col, rr, rw );
    }
  }
  // за фигурой фон ещё чуть темнее: силуэт отделяется сам, без обводки
  vec2 pq = ( ( onFloor ? vec2( P.x, 0. ) : P.xy ) - vec2( uFig.x * .6, 1.15 ) ) / vec2( 1.05, 1.5 ); col *= 1. - uBack.w * exp( - dot( pq, pq ) * 1.3 ) * ( onFloor ? 1. - smoothstep( WALLN, 0., P.z ) : 1. );
  col += uShaft.rgb * beams( gl_FragCoord.xy * uPx ) * uShaft.a;
  gl_FragColor = vec4( col, 1. );
}`;

/** Буфер пола: тень ключа с полутенью, растущей от ног, и контактное затенение, размытое из съёмки снизу. */
const floorFS = `
#ifndef saturate
#define saturate( a ) clamp( a, 0., 1. )
#endif
varying vec2 vUv; uniform highp sampler2DShadow tSh; uniform sampler2D tCt; uniform mat4 uShM; uniform vec4 uRect; uniform vec3 uL, uFig; uniform vec4 uPen; uniform float uHas;
vec2 disk( int i, float n ) { float r = sqrt( ( float( i ) + .5 ) / n ), a = float( i ) * 2.39996323; return vec2( cos( a ), sin( a ) ) * r; }
void main() {
  vec3 P = vec3( uRect.x + ( vUv.x - .5 ) * uRect.z, 0., uRect.y + ( vUv.y - .5 ) * uRect.z );
  vec3 s = ( uShM * vec4( P, 1. ) ).xyz; s.z -= uPen.w;
  float d = max( 0., dot( P.xz - uFig.xz, - normalize( uL.xz ) ) ), r = clamp( uPen.x + uPen.y * d, uPen.x, uPen.z ), sum = 0.;
  r = max( r, uPen.z * .62 * ( 1. - smoothstep( .01, .12, textureLod( tCt, vUv, 3. ).r ) ) );   // низко над полом ничего нет — тень бросил взлетевший подол, край у неё мягкий
  vec2 e = abs( s.xy - .5 ); float in1 = 1. - smoothstep( .47, .5, max( e.x, e.y ) );
  for ( int i = 0; i < 24; i ++ ) sum += texture( tSh, vec3( s.xy + disk( i, 24. ) * r, s.z ) );
  float sh = mix( 1., sum / 24., in1 * uHas );
  float near = 0., wide = 0.;
  for ( int i = 0; i < 10; i ++ ) { vec2 k = disk( i, 10. ); near += textureLod( tCt, vUv + k * .012, 1. ).r; wide += textureLod( tCt, vUv + k * .055, 3. ).r; }
  float ct = saturate( near * .055 + wide * .065 );
  gl_FragColor = vec4( sh, ct, 0., 1. );
}`;
const quadVS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0., 1. ); }';
/** Боке: круг из 90 проб, яркие места весят больше — окна и фонари раскрываются дисками. */
const bokFS = `
varying vec2 vUv; uniform sampler2D t; uniform vec2 uR; uniform float uG;
vec2 mirror( vec2 u ) { return 1. - abs( 1. - mod( u, 2. ) ); }
void main() {
  vec3 s = vec3( 0. ); float w = 0.;
  for ( int i = 0; i < 90; i ++ ) { float r = sqrt( ( float( i ) + .5 ) / 90. ), a = float( i ) * 2.39996323; vec3 c = textureLod( t, mirror( vUv + vec2( cos( a ), sin( a ) ) * r * uR ), 2.2 ).rgb;
    float l = dot( c, vec3( .3, .55, .15 ) ); c *= 1. + uG * smoothstep( .55, 1., l ); float k = 1. + 3.5 * smoothstep( .5, 1., l ); s += c * k; w += k; }
#ifdef SAFE
  w *= ${DEEP};
#endif
  gl_FragColor = vec4( s / w, 1. );
}`;

const gray = (() => { const t = new THREE.DataTexture(new Uint8Array([214, 196, 178, 255]), 1, 1); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; })();
const white = (() => { const t = new THREE.DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1); t.needsUpdate = true; return t; })();

/** safe — безопасный режим: пол без буферов, тень-пятно считает сам рисунок, сияние окон — из размытого двойника. */
export function createSet(renderer, { safe = false } = {}) {
  const mode = safe ? { SAFE: 1 } : {}, cam = new THREE.PerspectiveCamera(PLATE_CAM.fov, PLATE_CAM.aspect, .1, 100); cam.position.set(...PLATE_CAM.pos); cam.lookAt(...PLATE_CAM.at); cam.updateMatrixWorld();
  const plateVP = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, ...o });
  const floorRT = rt(FLOOR_PX, FLOOR_PX, { type: THREE.UnsignedByteType }); floorRT.texture.name = 'floor.light';
  const ctRT = rt(CONTACT_PX, CONTACT_PX, { depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); ctRT.texture.name = 'floor.contact';
  const U = {
    uInvVP: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uCamSet: { value: new THREE.Vector3() }, uSetRot: { value: new THREE.Matrix3() }, uSetInv: { value: new THREE.Matrix3() },
    uPlateVP: { value: plateVP }, uWallZ: { value: WALL_Z }, uZoom: { value: 1 }, uJoin: { value: new THREE.Vector3(0, 0, WALL_Z).applyMatrix4(plateVP).y }, tA: { value: gray }, tB: { value: gray }, tBokA: { value: gray }, tBokB: { value: gray }, tTable: { value: gray }, tFloor: { value: white }, tRefl: { value: white },
    uPlateMix: { value: 1 }, uFocus: { value: 0 }, uTableA: { value: 0 }, uTableB: { value: 0 }, uRect: { value: new THREE.Vector4(0, 0, 4.4, 0) }, uReflVP: { value: new THREE.Matrix4() },
    uRefl: { value: new THREE.Vector4(0, 2, 0, .4) }, uShTint: { value: new THREE.Color(.4, .3, .35) }, uBack: { value: new THREE.Vector4(.6, .8, .4, .2) }, uTone: { value: new THREE.Color(1, 1, 1) }, uShaft: { value: new THREE.Vector4(1, .85, .6, 0) }, uAsp: { value: .46 }, uTime: { value: 0 }, uDeep: { value: 0 }, uPx: { value: new THREE.Vector2(.001, .001) }, uFig: { value: new THREE.Vector3() }, uSh: { value: new THREE.Vector4(.6, .5, .5, 0) }, uGlow: { value: new THREE.Vector2(1.5, 1.5) }, uReflPx: { value: new THREE.Vector2(.004, .002) }, uFar: { value: 1.1 },
    uBlob: { value: Array.from({ length: BLOBS }, () => new THREE.Vector4(0, 0, 1, 1)) }, uBlobK: { value: Array.from({ length: BLOBS }, () => new THREE.Vector2()) },
  };
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); tri.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
  // рисуется последним из непрозрачного, на самой дальней глубине: под героиней пол и стена не считаются
  const mesh = new THREE.Mesh(tri, new THREE.ShaderMaterial({ name: 'set', defines: { ...mode }, uniforms: U, vertexShader: setVS, fragmentShader: setFS, depthWrite: false, toneMapped: false })); mesh.frustumCulled = false; mesh.renderOrder = 900; mesh.name = 'set';
  const FU = { tSh: { value: null }, tCt: { value: ctRT.texture }, uShM: { value: new THREE.Matrix4() }, uRect: U.uRect, uL: { value: new THREE.Vector3(0, 1, 0) }, uFig: U.uFig, uPen: { value: new THREE.Vector4(.002, .02, .03, .002) }, uHas: { value: 0 } };
  const floorMat = new THREE.ShaderMaterial({ name: 'floor.light', uniforms: FU, vertexShader: quadVS, fragmentShader: floorFS, depthTest: false, depthWrite: false, toneMapped: false });
  const bokMat = new THREE.ShaderMaterial({ name: 'bokeh', defines: { ...mode }, uniforms: { t: { value: null }, uR: { value: new THREE.Vector2() }, uG: { value: 1.5 } }, vertexShader: quadVS, fragmentShader: bokFS, depthTest: false, depthWrite: false, toneMapped: false });
  const quad = new THREE.Mesh(tri, floorMat), qs = new THREE.Scene(), qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; qs.add(quad);
  const pass = (mat, target) => { const o = renderer.getRenderTarget(); quad.material = mat; renderer.setRenderTarget(target); renderer.render(qs, qc); renderer.setRenderTarget(o); };

  // съёмка снизу: глубина = высота над полом; скелет и инстансы MeshDepthMaterial понимает сам
  const ctCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, CONTACT_H); ctCam.up.set(0, 0, 1);
  const ctMat = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); ctMat.name = 'contact'; ctMat.blending = THREE.NoBlending;
  ctMat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace(/gl_FragColor = vec4\( vec3\( 1\.0 - fragCoordZ \), opacity \);/, 'gl_FragColor = vec4( pow( 1. - gl_FragCoord.z, 1.6 ), 0., 0., 1. );'); };
  const black = new THREE.Color(0), oldC = new THREE.Color(), ray = new THREE.Vector3();

  return {
    mesh, U, FU, floorRT, ctRT, tri, foot: ctMat,
    /** Программы пола и размытия задника — драйверу заранее, пока едут файлы. */
    kicks: () => (safe ? [bokMat] : [bokMat, floorMat]).map((m) => () => { quad.material = m; renderer.compile(qs, qc); }),
    rect: U.uRect.value,
    /** Во сколько раз вырастить рисунок, чтобы он закрыл стену в этом кадре: проверяем верхние углы и бока. Звать после uInvVP, uCam, uCamSet. */
    cover() {
      let s = 1; const c = U.uCamSet.value, j = U.uJoin.value, wz = U.uWallZ.value;
      for (let i = 0; i < 4; i++) {
        ray.set(i & 1 ? 1 : -1, i & 2 ? 1 : 0, 1).applyMatrix4(U.uInvVP.value).sub(U.uCam.value).applyMatrix3(U.uSetRot.value); if (ray.z > -1e-3) continue;
        ray.multiplyScalar((wz - c.z) / ray.z).add(c).applyMatrix4(plateVP); s = Math.max(s, Math.abs(ray.x), (ray.y - j) / (1 - j));
      }
      U.uZoom.value = Math.min(s, ZOOM_MAX);
    },
    /** Контакт: снять фигуру снизу. shadow — заодно обновить карту тени ключа (она рисуется в начале того же прохода). */
    contact(scene, shadow = false) {
      const r = U.uRect.value, s = r.z / 2; ctCam.left = -s; ctCam.right = s; ctCam.top = s; ctCam.bottom = -s; ctCam.position.set(r.x, -.002, r.y); ctCam.rotation.set(Math.PI / 2, 0, 0); ctCam.updateProjectionMatrix(); ctCam.updateMatrixWorld();
      const o = renderer.getRenderTarget(), bg = scene.background, ov = scene.overrideMaterial, a = renderer.getClearAlpha(); renderer.getClearColor(oldC);
      scene.background = null; scene.overrideMaterial = ctMat; renderer.setClearColor(black, 1); renderer.shadowMap.needsUpdate = shadow;
      renderer.setRenderTarget(ctRT); renderer.clear(); renderer.render(scene, ctCam);
      scene.overrideMaterial = ov; scene.background = bg; renderer.setClearColor(oldC, a); renderer.setRenderTarget(o);
    },
    /** Собрать буфер пола из карты тени ключа и контакта. */
    floorPass(key, lightDir) {
      const m = key.shadow.map; FU.tSh.value = m ? m.depthTexture : null; FU.uHas.value = m ? 1 : 0; if (!m) return; FU.uShM.value.copy(key.shadow.matrix); FU.uL.value.copy(lightDir);
      const w = key.shadow.camera.right - key.shadow.camera.left; FU.uPen.value.set(.010 / w, .085 / w, .16 / w, .0025); pass(floorMat, floorRT);
    },
    /** Размытый двойник задника — один раз на картинку. */
    bokeh(tex, glow = 1.5) {
      const b = rt(BOKEH_W, Math.round(BOKEH_W * 2340 / 1080), safe ? { colorSpace: THREE.SRGBColorSpace } : { type: THREE.HalfFloatType }); b.texture.name = 'plate.bokeh'; bokMat.uniforms.t.value = tex; bokMat.uniforms.uR.value.set(BOKEH_R / 1080, BOKEH_R / 2340); bokMat.uniforms.uG.value = glow; pass(bokMat, b); return b;
    },
    pass,
  };
}
