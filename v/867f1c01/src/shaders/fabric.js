// fabric.js — как ткань отвечает свету. Стандартный материал three даёт свет, тени и отражения, а отклик поверхности — свой у каждого семейства.
// Система координат ткани: T — вдоль долевой нити (вниз), B — поперёк, N — наружу. Атрибуты — из PLAN.md: uv в метрах, uv1 по детали, aux.
//   aux.x — густота сборки (мелкие заломы), aux.y — расстояние до края или шва в метрах, aux.z — затенение в складке, aux.w — слой.
// Раскладка (uLay): точка полотна под точкой детали — R·uv + d. Рисунок, нить, ворс и блеск читаются там; сборка, швы и край остаются в осях детали.
// Рисунок (HAS_ART): rgb — краска, a — где металл. Отвечает по законам своей ткани; у гладких тканей — отдельная, более короткая программа.
import * as THREE from 'three';

/** Семейства → номер ветки в шейдере (#define FAM). Программа на семейство одна, ткани отличаются числами. */
export const FAM = { satin: 0, velvet: 1, chiffon: 2, cotton: 3, brocade: 4, sequin: 5 };

// ───────────── карты мелкого рельефа: рисуем один раз на видеокарте, с мип-уровнями — вдали рельеф гаснет без муара ─────────────
const quadVS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0., 1. ); }';
const NOISE = `
varying vec2 vUv;
float h2( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float vn( vec2 p, vec2 per ) { vec2 i = floor( p ), f = fract( p ); f = f * f * f * ( f * ( f * 6. - 15. ) + 10. ); vec2 a = mod( i, per ), b = mod( i + 1., per );
  return mix( mix( h2( a ), h2( vec2( b.x, a.y ) ), f.x ), mix( h2( vec2( a.x, b.y ) ), h2( b ), f.x ), f.y ); }
float fbm( vec2 u, vec2 per ) { float s = 0., a = .5; for ( int i = 0; i < 5; i ++ ) { s += a * vn( u * per, per ); per *= 2.; a *= .5; } return s; }`;
// плетение: RG — наклон нити, B — высота, A — штрих вдоль нити (шёлковая полоска)
const weaveFS = `${NOISE}
float hgt( vec2 u ) { vec2 p = u * 16., c = floor( p ), f = fract( p ) - .5; float o = mod( c.x + c.y, 2. ), j = .82 + .36 * h2( mod( c, 16. ) + 3.1 );
  float warp = cos( f.x * 3.1416 ) * ( .62 + .38 * cos( f.y * 3.1416 ) ), weft = cos( f.y * 3.1416 ) * ( .62 + .38 * cos( f.x * 3.1416 ) ); return ( o > .5 ? warp : weft ) * j; }
void main() { vec2 e = vec2( 1. / 256., 0. ); float h = hgt( vUv ), x = hgt( vUv + e.xy ) - hgt( vUv - e.xy ), y = hgt( vUv + e.yx ) - hgt( vUv - e.yx );
  float s = .5 * vn( vUv * vec2( 96., 3. ), vec2( 96., 3. ) ) + .3 * vn( vUv * vec2( 48., 2. ), vec2( 48., 2. ) ) + .2 * vn( vUv * vec2( 128., 9. ), vec2( 128., 9. ) );
  gl_FragColor = vec4( clamp( vec2( -x, -y ) * .9 * .5 + .5, 0., 1. ), h, s ); }`;
// заломы: RG — сборка (тонкие складочки вдоль нити), BA — мягкая помятость
const creaseFS = `${NOISE}
float g( vec2 u ) { float w = fbm( u, vec2( 3., 2. ) ) - .5; float a = vn( vec2( u.x * 18. + w * 1.6, u.y * 2. ), vec2( 18., 2. ) ), b = vn( vec2( u.x * 41. + w * 2.4, u.y * 3. ), vec2( 41., 3. ) ), c = vn( vec2( u.x * 9. + w, u.y * 2. ), vec2( 9., 2. ) );
  return pow( abs( a * 2. - 1. ), .8 ) * .55 + pow( abs( b * 2. - 1. ), .85 ) * .22 + c * .5; }
float m( vec2 u ) { vec2 q = u + .12 * vec2( fbm( u, vec2( 3. ) ), fbm( u + .37, vec2( 3. ) ) ); float r = abs( fbm( q, vec2( 3., 2. ) ) * 2. - 1. ); return r * .9 + fbm( u, vec2( 5., 3. ) ) * .5; }
void main() { vec2 e = vec2( 1.5 / 512., 0. );
  vec2 a = vec2( g( vUv + e.xy ) - g( vUv - e.xy ), g( vUv + e.yx ) - g( vUv - e.yx ) ), b = vec2( m( vUv + e.xy ) - m( vUv - e.xy ), m( vUv + e.yx ) - m( vUv - e.yx ) );
  gl_FragColor = clamp( vec4( - a * vec2( 3.2, 3.2 ), - b * 9. ) * .5 + .5, 0., 1. ); }`;
// шум общего назначения: R — крупные облака, G — белый шум, B — вторые облака, A — средний шум
const noiseFS = `${NOISE}
void main() { gl_FragColor = vec4( fbm( vUv, vec2( 4. ) ), h2( floor( vUv * 256. ) + 7. ), fbm( vUv + .5, vec2( 6. ) ), vn( vUv * 32., vec2( 32. ) ) ); }`;

/** Карты рельефа: программы уходят драйверу сразу, сами карты рисует draw() — он же после потери контекста. */
export function createDetail(renderer) {
  const mk = (n) => { const t = new THREE.WebGLRenderTarget(n, n, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4 }); return t; };
  const weave = mk(256), crease = mk(512), noise = mk(256); weave.texture.name = 'fabric.weave'; crease.texture.name = 'fabric.crease'; noise.texture.name = 'fabric.noise';
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); q.frustumCulled = false; scene.add(q); let mats = [];
  const LIST = [[weave, weaveFS], [crease, creaseFS], [noise, noiseFS]], kicks = () => LIST.map(([t, fs], i) => () => { q.material = new THREE.ShaderMaterial({ name: t.texture.name, vertexShader: quadVS, fragmentShader: fs, depthTest: false, depthWrite: false, toneMapped: false }); renderer.compile(scene, cam); mats[i] = q.material; });
  /** Нарисовать узоры; turn — между ними уступать кадр (shaders/turn.js). */
  const one = (i) => { if (!mats[i]) kicks()[i](); const old = renderer.getRenderTarget(); q.material = mats[i]; renderer.setRenderTarget(LIST[i][0]); renderer.render(scene, cam); mats[i].dispose(); mats[i] = null; renderer.setRenderTarget(old); }, draw = () => LIST.forEach((_, i) => one(i)), grow = async (turn) => { for (let i = 0; i < LIST.length; i++) { await turn(); one(i); } };
  return { weave: weave.texture, crease: crease.texture, noise: noise.texture, kicks, draw, grow };
}

// ───────────── вершины ─────────────
export const VERT_PARS = `
#ifndef USE_TANGENT
attribute vec4 tangent;
#endif
#ifndef USE_UV1
attribute vec2 uv1;
#endif
attribute vec4 aux; varying vec3 vTan; varying vec2 vM; varying vec2 vP; varying vec4 vAux; varying vec3 vForm; uniform vec4 uForm;
`;
export const VERT_MAIN = `
  vM = uv; vP = uv1; vAux = aux; vec3 tan3 = tangent.xyz * ( tangent.w < 0. ? 8. : 1. );   // зеркальная деталь (правый рукав) помечена длиной касательной: лишний varying не нужен
  { vec4 wp = modelMatrix * vec4( position, 1. ); vForm = ( viewMatrix * vec4( wp.x - uForm.x, .12, wp.z - uForm.y, 0. ) ).xyz; }
  #ifdef USE_INSTANCING
    vTan = ( viewMatrix * modelMatrix * instanceMatrix * vec4( tan3, 0. ) ).xyz;
  #else
    vTan = ( modelViewMatrix * vec4( tan3, 0. ) ).xyz;
  #endif
`;

/** Край «волны» и сырой край: общий кусок для вида и для карты тени — форма совпадает. */
export const CUT = `
uniform vec4 uWave; uniform float uRaw; uniform sampler2D tNoise;
// > 0 — фрагмент ещё не появился (или уже ушёл). Кромка живая: рвётся мягким шумом шириной uWave.y
float waveCut( vec2 p, vec2 m ) { float n = texture2D( tNoise, m * 1.7 ).r - .5; return uWave.z * ( p.y - uWave.x ) + n * uWave.y * 1.6; }
`;

// ───────────── общий свет: тень ключа, блики, затенение, отражение комнаты ─────────────
export const LIGHT = /* glsl */`
// ── тень ключа: ровная «палатка» 5×5 текселей из девяти аппаратных проб — без зерна и без полос на пологих складках
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0 && defined( SHADOWMAP_TYPE_PCF )
#define SHT( x, y ) texture( directionalShadowMap[ 0 ], vec3( b + vec2( x, y ) * px, c.z ) )
#endif
const float BACK_LIFT = .0012;   // изнанка: сдвиг по нормали уводит её за саму ткань — подаём к свету на 14 мм, иначе лежит в собственной тени
float keyShadow( float back ) {
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0 && defined( SHADOWMAP_TYPE_PCF )
    if ( ! receiveShadow ) return 1.;
    vec3 c = vDirectionalShadowCoord[ 0 ].xyz; vec2 e = abs( c.xy - .5 ); if ( max( e.x, e.y ) > .495 || c.z > 1. ) return 1.;
    c.z += directionalLightShadows[ 0 ].shadowBias - back * BACK_LIFT; vec2 sz = directionalLightShadows[ 0 ].shadowMapSize, px = 1. / sz, uv = c.xy * sz, b = floor( uv + .5 ), st = uv + .5 - b; b = ( b - .5 ) * px;
    if ( uQ < .5 ) { vec2 w0 = 3. - 2. * st, w1 = 1. + 2. * st, o0 = ( 2. - st ) / w0 - 1., o1 = st / w1 + 1.; return ( w0.x * w0.y * SHT( o0.x, o0.y ) + w1.x * w0.y * SHT( o1.x, o0.y ) + w0.x * w1.y * SHT( o0.x, o1.y ) + w1.x * w1.y * SHT( o1.x, o1.y ) ) / 16.; }
    vec2 w0 = 4. - 3. * st, w2 = 1. + 3. * st, o0 = ( 3. - 2. * st ) / w0 - 2., o1 = ( 3. + st ) / 7., o2 = st / w2 + 2.;
    return ( w0.x * w0.y * SHT( o0.x, o0.y ) + 7. * w0.y * SHT( o1.x, o0.y ) + w2.x * w0.y * SHT( o2.x, o0.y ) + 7. * w0.x * SHT( o0.x, o1.y ) + 49. * SHT( o1.x, o1.y ) + 7. * w2.x * SHT( o2.x, o1.y )
      + w0.x * w2.y * SHT( o0.x, o2.y ) + 7. * w2.y * SHT( o1.x, o2.y ) + w2.x * w2.y * SHT( o2.x, o2.y ) ) / 144.;
  #else
    return 1.;
  #endif
}
float Dan( float at, float ab, float nh, float th, float bh ) { float a2 = at * ab; vec3 v = vec3( ab * th, at * bh, a2 * nh ); float w = a2 / dot( v, v ); return RECIPROCAL_PI * a2 * w * w; }
float Diso( float a, float nh ) { float a2 = a * a, d = nh * nh * ( a2 - 1. ) + 1.; return RECIPROCAL_PI * a2 / ( d * d ); }
float Vis( float a, float nl, float nv ) { return .5 / max( mix( 2. * nl * nv, nl + nv, a ), .02 ); }
float F5( float x ) { float a = max( 1. - x, 0. ), b = a * a; return b * b * a; }
// затенение складки с переотражением: в глубине розовый становится гуще, а не сереет
vec3 aoTint( float ao, vec3 alb ) { vec3 a = 2.0404 * alb - .3324, b = - 4.7951 * alb + .6417, c = 2.7552 * alb + .6903; return max( vec3( ao ), ( ( ao * a + b ) * ao + c ) * ao ); }
vec3 envR( vec3 V, vec3 n, float r ) { return getIBLRadiance( V, n, r ); }
`;
/** Шапка фрагментного шейдера: куски three, которыми пользуются и ткань, и отделка. */
export const HEAD = `
#define STANDARD
uniform vec3 diffuse; uniform float opacity; varying vec3 vViewPosition;
#include <common>
#include <cube_uv_reflection_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_physical_pars_fragment>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <shadowmap_pars_fragment>
uniform float uQ;
`;

// ───────────── фрагменты ─────────────
export const FRAG = /* glsl */`${HEAD}varying vec3 vTan; varying vec2 vM; varying vec2 vP; varying vec4 vAux; varying vec3 vForm; uniform vec4 uForm;
uniform sampler2D tWeave, tCrease;
uniform vec3 uC2, uLin; uniform vec4 uK, uK2, uLay; uniform float uTime, uTile, uWind; uniform vec3 uThread; uniform vec4 uSweep;
#ifdef HAS_ART
uniform sampler2D tArt;
#endif
${CUT}
const float FLAT_K = FAM == 0 ? .38 : .45;   // насколько заметнее помятость, когда ткань лежит на столе
const float EDGE_AA = 2.0;                    // опора для угла у сгиба, в ширинах пикселя
const vec3 IN_K = vec3( .20, .58, .34 );      // изнанка: свет от пола у талии и у подола, просвет сквозь ткань (доли ключа и контрового)
const vec3 LUM = vec3( .3, .55, .15 );        // светлота краски
const float PALE = 1.;
const float SH_FILL = .30;                    // светлая ткань сама подсвечивает свои тени: доля света, которая в них остаётся
const vec3 NAP_TO = vec3( .80, .60, 0. );     // бархат: ворс, повёрнутый сюда (вправо-вверх от глаза), светлеет, в обратную сторону — темнеет
const float NAP_LEAN = .42, NAP_TONE = .95, INK_DENSE = .22, LACQUER = .42;   // бархат по косой: наклон ворса и сдвиг тона; шифон: насколько краска плотнее чистой нити; пайетки с рисунком: зеркальность крашеной чешуйки

#if FAM == 0
// атлас: узкий блик (ширина, сила), основа (на свету, в тени), отлив (ширина, сила), окно (размытость, сила), дальний свет, контровой
const float S_NARROW = .11, S_NARROW_K = .70, S_BASE = .46, S_SHADE = .42, S_SHEEN = .38, S_SHEEN_K = .38, S_WIN = .46, S_WIN_K = .68, S_FAR_K = .30, S_RIM_K = .40;
#endif
${LIGHT}
#if FAM == 5
// пайетки: чешуя кружков рядами, верхний ряд лежит на нижнем. m — метры, s — шаг; out: наклон, край, номер, центр кружка в метрах
vec3 hash3( vec2 p ) { vec3 q = vec3( dot( p, vec2( 127.1, 311.7 ) ), dot( p, vec2( 269.5, 183.3 ) ), dot( p, vec2( 419.2, 371.9 ) ) ); return fract( sin( q ) * 43758.5453 ); }
vec4 scale( vec2 m, float s, out vec3 id, out vec2 at ) {
  vec2 q = m / s; q.y /= .78; float j = floor( q.y );
  for ( int k = -1; k <= 1; k ++ ) { float row = j + float( k ), off = mod( row, 2. ) * .5, col = floor( q.x - off + .5 ); vec2 d = vec2( q.x - off - col, ( q.y - row - .5 ) * .78 ); float r = length( d ) / .60;
    if ( r < 1. ) { id = hash3( vec2( col, row ) ); at = vec2( col + off, ( row + .5 ) * .78 ) * s; return vec4( d / .60, r, 1. ); } }
  id = vec3( .5 ); at = m; return vec4( 0., 0., 1., 0. );
}
#endif

void main() {
  float cut = waveCut( vP, vM ); if ( cut > 0. ) discard;
  vec2 mA = vec2( uLay.z * vM.x - uLay.w * vM.y, uLay.w * vM.x + uLay.z * vM.y ) + uLay.xy;   // точка полотна под этой точкой детали
  float face = gl_FrontFacing ? 1. : -1., inside = step( face, 0. );
  vec3 V = normalize( vViewPosition ), Ng = normalize( vNormal ) * face, N = Ng, T = vTan; float hand = dot( T, T ) > 20. ? - 1. : 1.;
  vec3 dx = dFdx( vViewPosition ), dy = dFdy( vViewPosition ); vec2 mx = dFdx( vM ), my = dFdy( vM );
  if ( dot( T, T ) < .01 ) { T = - ( dy * mx.x - dx * my.x ); T *= sign( mx.x * my.y - mx.y * my.x ); if ( dot( T, T ) < 1e-14 ) T = vec3( .02, -1., .02 ); } // у готовых моделей касательных нет — берём из развёртки
  T = normalize( T - Ng * dot( Ng, T ) + 1e-6 ); vec3 T0 = T, B0 = cross( Ng, T ); T = T0 * uLay.z + B0 * ( uLay.w * face * hand ); vec3 B = cross( Ng, T );   // T0, B0 — оси детали; T, B — нить и уток полотна
  // метров ткани в пикселе — из угла пикселя, дальности и гладкой нормали: производные развёртки постоянны внутри треугольника, и зерно скакало бы на его рёбрах
  float pxm = abs( dFdx( vViewPosition.x / vViewPosition.z ) ) * abs( vViewPosition.z ) / max( abs( dot( Ng, V ) ), .16 ), close = 1. - smoothstep( .0005, .0017, pxm ), mid = 1. - smoothstep( .0014, .0040, pxm ), macro = 1. - smoothstep( .00022, .00055, pxm ), flatK = 1. - uForm.z;  // вблизи видно плетение, вдали — нет; flatK — ткань лежит на столе
  float gath = vAux.x, blank = step( vAux.y + vAux.z, 1e-6 ), ed = max( vAux.y, 0. ) + blank, ao = saturate( vAux.z + blank );  // blank: данных нет — складка открыта, край далеко
  vec3 alb = diffuse; float metal = 0., alpha = opacity;

  // ── заломы: сборка у талии и рукава, лёгкая помятость сколотой ткани
  vec4 cr = texture2D( tCrease, vM * vec2( 3.1, 2.3 ) ) * 2. - 1.; float rawF = uRaw;
  // волна «сшито»: пока raw идёт от 1 к 0, граница бежит сверху вниз, на ней горит блик
  float front = 1.15 - uRaw * 1.3, sw = 0., tail = 0.; if ( uRaw > 0. && uRaw < 1. ) { rawF = smoothstep( front - .07, front + .02, vP.y ); float d = vP.y - front - ( texture2D( tNoise, vec2( vP.x * 3., .3 ) ).r - .5 ) * .05; sw = exp( - d * d / ( .018 * .018 ) ); tail = exp( - max( 0., - d ) * 11. ) * step( d, 0. ); }
  vec2 bend = cr.xy * vec2( 1., .5 ) * ( gath * uK2.x ) + cr.zw * ( uK2.y * ( .35 + .65 * rawF + FLAT_K * flatK ) );

  // ── край: подгиб закругляет ткань, у шва — валик и утяжка
  vec2 gd = vec2( dFdx( vAux.y ), dFdy( vAux.y ) ); float det = mx.x * my.y - mx.y * my.x; vec2 gu = abs( det ) > 1e-14 ? vec2( gd.x * my.y - gd.y * mx.y, gd.y * mx.x - gd.x * my.x ) / det : vec2( 0. ); float gl = length( gu ); gu = gl > 1e-4 ? gu / gl : vec2( 0. );
  float hemFade = 1. - smoothstep( .0011, .0030, pxm ), sewn = 1. - rawF;
  float roll = exp( - ed * ed / ( 2. * .0024 * .0024 ) ), dent = exp( - pow( ( ed - .0125 ) / .0022, 2. ) );
  bend += - gu * ( roll * .85 + ( smoothstep( .004, .012, ed ) - smoothstep( .012, .020, ed ) ) * .16 * sewn - dent * .0 ) * hemFade * step( ed, .03 );
  ao *= 1. - .22 * dent * hemFade * sewn;

  // ── плетение
  vec4 w0 = texture2D( tWeave, mA * uK2.z ); vec2 wv = w0.xy * 2. - 1., wb = wv * uK2.w * close;

  vec3 Nd = normalize( Ng + B0 * bend.x + T0 * bend.y + B * wb.x + T * wb.y );
  vec3 dn = max( abs( dFdx( Ng ) ), abs( dFdy( Ng ) ) ); float gr = min( max( max( dn.x, dn.y ), dn.z ), .3 );
  float NV = saturate( abs( dot( Nd, V ) ) ) + 1e-3, NVg = saturate( abs( dot( Ng, V ) ) ) + 1e-3;
  vec3 dif = vec3( 0. ), spc = vec3( 0. ), emi = vec3( 0. ); vec3 specC = vec3( 1. ); float rough = uK.x, wrap = FAM == 0 ? .06 : .16, trans = 0., shK = FAM == 1 ? .70 : 1., shK0 = 0.;   // бархат: в тени остаётся доля света, иначе тень груди на боку лифа — чёрная дыра

  // ── рисунок: краска и металл. Рельеф металла — из его же края
  #ifdef HAS_ART
    vec2 au = mA / uTile; vec3 metC = uC2;
    #if FAM != 5
      vec4 art = texture2D( tArt, au );
      #if FAM == 0 || FAM == 1 || FAM == 4
        const float AE = 1.4 / 1024.; vec2 ad = vec2( texture2D( tArt, au + vec2( AE, 0. ) ).a, texture2D( tArt, au + vec2( 0., AE ) ).a ) - art.a;
      #endif
    #endif
  #endif

  // ── своё у каждого семейства: цвет, рельеф, прозрачность
  #if FAM == 0 // атлас
    vec3 sC = uC2; float pale = 0.;   // цвет отлива; светлый атлас: светится само полотно, отражений меньше, иначе айвори выходит хромом
    #ifdef HAS_ART // краска лежит под блеском: отлив над светлой краской — её цвета, над тёмной — цвета полотна. Металл — вышивка: выпуклая и своего цвета
      alb *= art.rgb; metal = smoothstep( .05, .85, art.a ) * ( 1. - inside ); metC = min( art.rgb * 1.55 + vec3( .05, .034, .010 ), 1. );
      sC = mix( mix( uC2, alb / max( max( alb.r, max( alb.g, alb.b ) ), .05 ), .85 * smoothstep( .16, .60, dot( alb, LUM ) ) ), metC, metal );
    #endif
    float lum0 = dot( alb, LUM ), deep = mix( .52, 1., smoothstep( .02, .22, lum0 ) ); pale = PALE * smoothstep( .34, .62, lum0 ) * ( 1. - metal ); vec3 hue = alb / max( alb.r, max( alb.g, max( alb.b, .05 ) ) ); sC = mix( sC, hue, .60 * pale ); alb *= mix( 1., .86, smoothstep( .40, .80, lum0 ) ); float streak = w0.a - .5; alb *= 1. + streak * ( .10 + .10 * macro ) * mid; vec2 rip = textureLod( tNoise, mA * vec2( 1.5, .55 ), 3. ).rb - .5; Nd = normalize( Nd + B * ( streak * ( .03 + .05 * macro ) * mid + rip.x * .75 * flatK ) + T * rip.y * .45 * flatK );
    #ifdef HAS_ART
      Nd = normalize( Nd - ( B * ad.x + T * ad.y ) * 1.5 * mid ); alb *= 1. - .72 * metal;
    #endif
    if ( inside > .5 ) { alb = mix( alb, uLin, .75 ); }
  #elif FAM == 1 // бархат: ворс приглажен пятнами, каждое ловит свет чуть иначе
    // пятна ворса — облака нескольких размеров на повёрнутой сетке: одна клетка шума читалась квадратами
    // узор сдвинут случайно в каждом пятне: иначе повтор тайла каждые 4 см складывается на широкой юбке в клетку. Мип — от той же гладкой меры
    float lz = max( 0., log2( pxm * 6200. ) ), calm = 1. - smoothstep( .0008, .0026, pxm ); vec2 ua = vec2( mA.x * .83 + mA.y * .56, mA.y * .83 - mA.x * .56 ) * vec2( 27., 17. );
    vec4 nz = textureLod( tNoise, mA * vec2( 1.3, .9 ), 2.5 ), nm = textureLod( tNoise, mA * vec2( 34., 21. ), lz ), ns = textureLod( tNoise, mA.yx * vec2( 23., 31. ), lz ); float soft1 = 1. - .85 * macro;
    float ix = ( nz.r + nz.b * .7 ) * 13., ii = floor( ix ); vec2 na = textureLod( tNoise, ua + sin( vec2( 3., 7. ) * ii ), lz ).rb, nc = textureLod( tNoise, ua + sin( vec2( 3., 7. ) * ( ii + 1. ) ), lz ).rb, nb = mix( na, nc, smoothstep( .2, .8, ix - ii - .4 * ( na.x - nc.x ) ) ) - .48;
    float nap = ( nz.r - .5 ) * 1.1 + ( nz.b - .5 ) * .5, grain = nb.y * 1.2 * calm * soft1 + ( nm.g - .5 + ( ns.a - .5 ) * .8 ) * macro, blot = nb.x * 1.35 * calm * soft1, fuzz = grain + blot * .6;
    // ворс другой детали лежит иначе: по косой он смотрит вбок, и тон уходит — по умолчанию разница осей ноль
    vec3 lean = T - T0; float napT = dot( lean, NAP_TO ); vec3 pile = diffuse;
    #ifdef HAS_ART // фольга: ворс под ней примят, по краю ворсинки заходят на металл, каждый кусочек лежит под своим углом
      pile *= art.rgb; metal = smoothstep( .28, .74, art.a + ( nb.y + nm.g - .5 ) * .22 * calm ) * ( 1. - inside ); metC = min( art.rgb * 1.5 + vec3( .06, .042, .014 ), 1. );
    #endif
    alb = pile; Nd = normalize( Nd + T * nap * .32 + B * ( nz.b - .5 ) * .25 + ( T * blot + B * grain ) * .22 + lean * NAP_LEAN ); alb *= ( 1. + fuzz * .35 ) * ( 1. + NAP_TONE * napT );
    #ifdef HAS_ART
      vec4 fz = textureLod( tNoise, mA * vec2( 6.1, 5.3 ), 1. ); Nd = normalize( mix( Nd, normalize( Ng + B * ( ( fz.r - .5 ) * .85 + ad.x * 1.2 * mid ) + T * ( ( fz.b - .5 ) * .85 + ad.y * 1.2 * mid ) ), metal ) ); alb *= 1. - .86 * metal; ao *= 1. - .35 * smoothstep( .02, .45, art.a ) * ( 1. - metal ) * mid;
    #endif
    if ( inside > .5 ) alb = uLin;
  #elif FAM == 2 // шифон
    float thread = mix( 1., .72 + .56 * w0.b, close ), ink = 0.; vec3 dye = diffuse; vec2 crepe = ( texture2D( tCrease, mA * 9.3 ).zw * 2. - 1. ); Nd = normalize( Nd + ( B * crepe.x + T * crepe.y ) * .20 * mid );
    #ifdef HAS_ART // акварель прокрасила нить насквозь: где краски больше, слой чуть плотнее, в нахлёсте рисунки складываются
      dye *= art.rgb; ink = smoothstep( .24, .62, 1. - min( dye.r, min( dye.g, dye.b ) ) );
    #endif
    float layer = 1. - pow( 1. - uK.w - INK_DENSE * ink, 1. / max( NVg, .13 ) ); alpha *= saturate( layer * thread + roll * .35 * hemFade + dent * .12 * hemFade ); alb = mix( mix( uC2, dye, .45 + .50 * ink ), dye * mix( vec3( 1. ), dye, .35 ), smoothstep( .30, 1., layer ) ); trans = 1.; shK = .70; shK0 = 2.; wrap = .24;
  #elif FAM == 3 // хлопок
    #ifdef HAS_ART
      alb = art.rgb * diffuse;
    #endif
    alb *= mix( 1., .80 + .30 * w0.b, close * .9 ); alb *= 1. + ( texture2D( tNoise, mA * vec2( 14., 2. ) ).r - .5 ) * .07 * mid; trans = .10; wrap = .10;
    if ( inside > .5 ) alb = mix( alb, vec3( dot( alb, vec3( .333 ) ) ), .25 ) * .92 + .03;
  #elif FAM == 4 // парча: металл только по узору, узор выпуклый
    #ifdef HAS_ART
      metal = smoothstep( .25, .75, art.a ); if ( inside > .5 ) metal = ( 1. - metal ) * .5;
      float lum = dot( art.rgb, vec3( .35, .5, .15 ) ); metC = min( uC2 * mix( 1.25, .55 + 2.1 * lum, .75 ), 1. ); vec2 rel = - ad * 2.6 * mid + wv * .10 * close; Nd = normalize( Ng + B * rel.x + T * rel.y + B * ( w0.a - .5 ) * .16 * mid );
    #endif
    float rib = .5 + .5 * sin( mA.y * 6.2832 / .0016 ); alb = mix( alb * mix( 1., .84 + .20 * w0.b, close ), metC, metal ); alb *= 1. - .16 * rib * close * metal; ao *= mix( 1., .90, ( 1. - metal ) * mid );
  #elif FAM == 5 // пайетки: шаг растёт с расстоянием, чтобы кружок всегда был крупнее пикселя
    float s0 = .0056, lv = max( 0., log2( pxm * 3.0 / s0 ) ), l0 = floor( lv ), lf = smoothstep( .25, .75, lv - l0 ); vec3 i0, i1; vec2 c0, c1; vec4 q0 = scale( mA, s0 * exp2( l0 ), i0, c0 ), q1 = scale( mA, s0 * exp2( l0 + 1. ), i1, c1 );
    vec4 q = lf < .5 ? q0 : q1; vec3 id = lf < .5 ? i0 : i1; float big = close; // вблизи видны кружки, дырочки и тень между ними
    vec3 dye = diffuse, glint = uC2; float vary = 1., foil = .9;   // vary — насколько чешуйки разнятся тоном и наклоном, foil — зеркальность
    #ifdef HAS_ART // чешуйка берёт один цвет — тот, что под её серединой. Мип — по размеру чешуйки, иначе тонкая линия мигала бы от кружка к кружку
      vec4 art = textureLod( tArt, ( lf < .5 ? c0 : c1 ) / uTile, max( 0., log2( s0 * exp2( l0 + step( .5, lf ) ) / uTile * float( textureSize( tArt, 0 ).x ) ) - .8 ) ); dye *= art.rgb; metC = min( dye * 1.45 + .03, 1. ); glint = mix( dye * 1.3 + .02, metC, art.a ); vary = .45; foil = mix( LACQUER, .92, art.a );   // крашеная чешуйка — лаковая: показывает свой цвет, а не комнату; разнобой меньше, веер собирают ровные ряды
    #endif
    vec2 tilt = ( id.xy - .5 ) * ( .62 + .25 * uWind ) * mix( .8, 1., vary ) + q.xy * .30 * mid; Nd = normalize( Ng + B * tilt.x + T * ( tilt.y + .10 ) + ( B0 * bend.x + T0 * bend.y ) * .5 );
    float rimD = smoothstep( .80, 1., q.z ), hole = 1. - smoothstep( .09, .13, length( q.xy + vec2( 0., .42 ) ) ); alb = mix( dye, glint, id.z * .55 ) * ( 1. + ( id.z - .5 ) * .56 * vary ); ao *= mix( 1., 1. - .55 * rimD, mid ) * ( 1. - .7 * hole * big ); metal = foil;
    if ( inside > .5 ) { alb = uLin; metal = 0.; }
  #endif
  // изнанка юбки: свет приходит снизу, у подола светлее; на столе она лежит открыто
  float hemIn = smoothstep( .1, 1., vP.y );
  #if FAM == 2
    ao *= mix( 1., mix( .34, .80, hemIn ), inside );
  #else
    ao *= mix( 1., mix( .55, 1., hemIn ), inside * uForm.z );
  #endif
  if ( inside > .5 ) rough = min( 1., rough + .25 );
  // у самого сгиба угол к глазу меняется быстрее пикселя: без этой опоры вдоль складок бегут белые точки. wide — сгиб шире пикселя, контровому свету есть где лечь
  // угол со знаком: у самой кромки он проходит через ноль, и модуль занизил бы крутизну вдвое — отсюда пунктир светлых точек
  float bendPx = fwidth( dot( Ng, V ) ), wide = 1. - smoothstep( .05, .24, bendPx ); NV = max( saturate( abs( dot( Nd, V ) ) ) * .999 + .001, min( bendPx * EDGE_AA, .6 ) ); float iV = 1. - NV, fold = smoothstep( -.15, .85, ao );

  // ── строчка у шва, мел и намётка на сколотом
  float along = abs( gu.x ) > abs( gu.y ) ? vM.y : vM.x, aa = pxm * .9;   // шаг стежка — по одной оси: проекция на касательную дрожала вместе с ней и крошила строчку
  if ( hemFade > 0. && ed < .03 && gl > .2 ) {
    float line = 1. - smoothstep( .00045, .00045 + aa, abs( ed - .0125 ) ), dash = smoothstep( .0, .0006 + aa, .0016 - abs( fract( along / .0046 ) - .5 ) * .0046 ), st = line * dash * hemFade * sewn * ( 1. - .7 * inside );
    alb = mix( alb, uThread, st * .8 ); metal *= 1. - st; Nd = normalize( Nd + ( B0 * gu.x + T0 * gu.y ) * st * ( ed - .0125 ) * 900. );
    float cn = texture2D( tNoise, vM * 21. ).a, chalk = ( 1. - smoothstep( .0008, .0011 + aa, abs( ed - .017 ) ) ) * smoothstep( .28, .62, cn + .15 ), bl = ( 1. - smoothstep( .0006, .0006 + aa, abs( ed - .007 ) ) ) * step( .38, fract( along / .021 ) );
    float mk = max( chalk * .85, bl ) * rawF * hemFade; alb = mix( alb, mix( vec3( .93, .95, 1. ), vec3( 1., .97, .9 ), bl ), mk ); metal *= 1. - mk; alpha = mix( alpha, 1., mk * .8 );
  }
  if ( rawF > .01 && ed < .006 ) { // сырой край: бахрома только на свободном крае (подол, вырез) и только вблизи; у сколотого шва полотна лежат внахлёст, щели нет — одна мягкая тень
    float side = smoothstep( .45, .75, abs( gu.x ) ), free = rawF * ( 1. - side ) * step( .5, gl ) * ( 1. - smoothstep( .02, .10, gath ) ) * ( 1. - smoothstep( .0006, .0013, pxm ) );
    if ( ed < texture2D( tNoise, vec2( along * 26., ed * 3. ) ).g * .0045 * free ) discard; ao *= 1. - .55 * rawF * max( side, 1. - step( .5, gl ) ) * ( 1. - smoothstep( 0., .0016 + aa, ed ) ) * hemFade; }

  // ── свет
  vec3 aoD = aoTint( ao, alb ); float aoS = saturate( pow( NVg + ao, 1.6 ) - 1. + ao ); float lit = SH_FILL * smoothstep( .10, .70, dot( alb, LUM ) );  // светлая ткань подсвечивает свои тени сама: на айвори тень руки — тон, а не грязь
  float sh = mix( 1., keyShadow( inside ), shK * ( 1. - lit ) ), win = mix( .38 + lit, 1., sh );  // win: где закрыт ключ, там закрыто и окно в отражении
  #if FAM == 1
    // край ворса светлый только у самого сгиба: на широком склоне юбки в разлёте он густой, в цвет ткани, иначе вино уходит в розовый
    // склон или сгиб — по тому, насколько ткань отвернулась от формы фигуры
    vec3 up = ( viewMatrix * vec4( 0., 1., 0., 0. ) ).xyz, nh = Ng - up * dot( Ng, up ), fh = vForm - up * dot( vForm, up ); float turn = 1. - dot( nh, fh ) / max( length( nh ) * length( fh ), 1e-5 );
    float sharp = mix( 1., mix( .50, 1., smoothstep( .04, .45, turn ) ), uForm.z ), rimV = pow( iV, 2.8 ) * sharp; vec3 vc = mix( min( pile * 2.4, vec3( 1. ) ), uC2, smoothstep( .10, .80, rimV ) ) * ( 1. + NAP_TONE * napT );
  #endif
  #if NUM_DIR_LIGHTS > 0
  // большая форма: к ключу обращённая сторона фигуры светлее, дальняя уходит в тень — объём читается раньше складок
  float form = mix( 1., mix( .42, 1.08, smoothstep( -.95, .55, dot( normalize( vForm ), directionalLights[ 0 ].direction ) ) ), uForm.z ); sh *= form; aoD *= mix( 1., form, .55 ); aoS *= mix( 1., form, .6 );
  for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
    vec3 L = directionalLights[ i ].direction, Lc = directionalLights[ i ].color; float nlr = dot( Nd, L ), nl = saturate( nlr ), nlg = dot( Ng, L ), s = i == 0 ? sh * smoothstep( -.02, FAM == 1 ? .42 : .16, nlg + shK0 ) : ( i == 2 ? smoothstep( .15, .75, ao ) : 1. );
    vec3 H = normalize( L + V ); float NH = saturate( dot( Nd, H ) ), VH = saturate( dot( V, H ) ), TH = dot( T, H ), BH = dot( B, H );
    float hor = saturate( nlg * 4. + 1. ); vec3 E = Lc * s;  // hor: блик не вылезает на теневую сторону складки
    float soft = saturate( ( nlr + wrap ) / ( 1. + wrap ) );
    #if FAM == 0
      // сочная тёмная основа; узкая полоса вдоль складки, вокруг неё — цветной отлив
      float a1 = S_NARROW + gr * .5, at = min( 1., a1 * uK.y + .10 ); vec3 F1 = mix( mix( vec3( .10 ), sC, .40 ), sC * 1.2, metal ) + .5 * F5( VH ); if ( i == 2 ) E *= S_RIM_K * wide;
      dif += E * soft * S_BASE * ( 1. + .45 * pale ) * fold; float sp = Dan( at, a1, NH, TH, BH ) * Vis( a1, nl, NV ), sb = Diso( S_SHEEN, NH ) * Vis( S_SHEEN, nl, NV );
      spc += E * nl * hor * ( F1 * sp * S_NARROW_K * uK.z + sC * sb * S_SHEEN_K * mix( deep, 1.5, metal ) * uK.w ) * ( 1. - .28 * pale ) * fold;
    #elif FAM == 1
      // ворс: в лоб гаснет, по краю и на сгибе светится; светит и свет сзади
      float sinV = sqrt( 1. - min( NV * NV, 1. ) ), th = dot( Nd, H ), sinH = sqrt( max( 1. - th * th, 0. ) ); float ch = ( 2. + 1. / .16 ) * pow( max( sinH, .02 ), 1. / .16 * .5 ) * .159;
      dif += E * soft * .26 * fold; spc += E * vc * ( ch * .30 * saturate( nlr + .20 ) + pow( sinV, 9. ) * saturate( nlr + .5 ) * .40 * sharp ) * uK.z * ( .15 + .85 * ao ) * ( 1. - .8 * inside ) * ( 1. - metal );
      #ifdef HAS_ART
        float a1 = .20 + gr; spc += E * nl * hor * metC * metal * ( Diso( a1, NH ) * Vis( a1, nl, NV ) * .9 + Diso( .5, NH ) * Vis( .5, nl, NV ) * .5 );
      #endif
    #elif FAM == 2
      float back = saturate( - nlr * .85 + .20 ); dif += E * ( soft * .78 + back * .62 * ( i == 0 ? 1. : 1.3 ) ) * mix( .34, 1., fold ); float a1 = .34; spc += E * nl * hor * Diso( a1, NH ) * Vis( a1, nl, NV ) * .09;
    #elif FAM == 3
      float on = soft * ( .77 + .12 * iV ) * mix( .42, 1., fold ); dif += E * ( on + trans * saturate( - nlr ) ); float a1 = .55; spc += E * nl * hor * Diso( a1, NH ) * Vis( a1, nl, NV ) * .035; spc += E * alb * pow( iV, 4. ) * nl * .25;
    #elif FAM == 4
      float a1 = .20 + gr, a2 = .40; dif += E * soft * ( 1. - metal ) * .70 * mix( .45, 1., fold ); vec3 F = alb + ( 1. - alb ) * F5( VH );
      spc += E * nl * hor * ( metal * F * mix( vec3( 1. ), F * .72, flatK ) * ( Dan( a1 * 1.9, a1, NH, TH, BH ) * Vis( a1, nl, NV ) * .85 + Diso( .5, NH ) * Vis( .5, nl, NV ) * .55 ) + ( 1. - metal ) * .07 * Diso( a2, NH ) * Vis( a2, nl, NV ) ) * mix( .5, 1., aoS );
    #else
      float a1 = inside > .5 ? .6 : .085; dif += E * soft * mix( .8, .20, metal ); vec3 F = mix( vec3( .05 ), min( alb * 1.25 + .08, 1. ), metal );
      spc += E * nl * hor * F * min( Diso( a1, NH ) * Vis( a1, nl, NV ), 26. ) * uK.z; spc += E * F * nl * hor * Diso( .5, NH ) * Vis( .5, nl, NV ) * .5;
    #endif
  }
  #if FAM != 2
  if ( inside > .5 ) { // под юбкой светло от пола, а складки видны на просвет: сзади по ним бьёт контровой
    float dn = .62 - .38 * dot( Nd, ( viewMatrix * vec4( 0., 1., 0., 0. ) ).xyz ), k = mix( IN_K.x, IN_K.y, hemIn ) * uForm.z * ( 1. - .7 * sh );
    dif += ( directionalLights[ 0 ].color * k * dn + directionalLights[ 2 ].color * IN_K.z * uForm.z * saturate( .15 - dot( Nd, directionalLights[ 2 ].direction ) ) ) * mix( .55, 1., fold );
  }
  #endif
  #endif

  // ── свет комнаты: рассеянный и отражения окон
  vec3 irr = getIBLIrradiance( Nd ) * RECIPROCAL_PI;
  #if NUM_HEMI_LIGHTS > 0
    irr += getHemisphereLightIrradiance( hemisphereLights[ 0 ], Nd ) * RECIPROCAL_PI;
  #endif
  dif *= RECIPROCAL_PI * alb;
  #if FAM == 0
    // отражение окна вытянуто вдоль нити: несколько проб веером
    vec3 r0 = envR( V, Nd, S_WIN ); if ( uQ > .5 ) r0 = r0 * .44 + .28 * ( envR( V, normalize( Nd + T * .34 ), S_WIN ) + envR( V, normalize( Nd - T * .34 ), S_WIN ) ); vec3 r1 = envR( V, Nd, .62 );
    float fr = F5( NV ); spc += ( r0 * win * ( mix( mix( vec3( .07 ), sC, .22 * deep ), sC * .85, metal ) + .50 * fr * mix( vec3( 1. ), sC, .60 ) ) * S_WIN_K + r1 * sC * ( .07 + .45 * fr ) * S_FAR_K * deep ) * ( 1. - .42 * pale ) * aoS * mix( 1., .35, inside );
    dif += irr * alb * aoD * S_SHADE * ( 1. + .80 * pale ) * mix( vec3( 1. ), hue * 1.12, pale * ( 1. - ao ) );   // в глубине складки светит соседняя складка — тень уходит в тон ткани
  #elif FAM == 1
    dif += irr * alb * ( aoD * .34 + .11 ); spc += ( irr * .55 + envR( V, Nd, .9 ) * .45 ) * vc * ( rimV * 1.05 + .02 ) * uK.z * ao * win * mix( 1., .25, inside ) * ( 1. - metal );
    #ifdef HAS_ART
      spc += metal * metC * ( envR( V, Nd, .26 + gr ) * 1.15 + irr * .30 ) * mix( .55, 1., win ) * aoS;
    #endif
  #elif FAM == 2
    vec3 irb = getIBLIrradiance( - Nd ) * RECIPROCAL_PI; dif += ( irr * .56 + irb * .40 ) * alb * aoD; spc += envR( V, Nd, .55 ) * ( .035 + .30 * F5( NV ) ) * ao;
  #elif FAM == 3
    dif += irr * alb * mix( aoD, vec3( ao ), .65 ) * .78; spc += irr * alb * pow( iV, 4. ) * .30 * ao;
  #elif FAM == 4
    vec3 rm = envR( V, Nd, .34 + gr ); vec3 F = alb + ( 1. - alb ) * F5( NV ) * .7; dif += irr * alb * mix( aoD, vec3( ao ), .4 ) * ( .85 - metal * .60 ); spc += ( metal * F * ( rm * 1.35 + irr * .35 ) * mix( 1., .62, flatK ) * mix( .6, 1., win ) + ( 1. - metal ) * envR( V, Nd, .5 ) * ( .05 + .3 * F5( NV ) ) ) * aoS;
  #else
    vec3 rm = envR( V, Nd, .16 ); vec3 F = mix( vec3( .05 ), min( alb * 1.2 + .06, 1. ), metal ) + ( 1. - alb ) * F5( NV ) * .5; dif += irr * alb * aoD * mix( .9, .34, metal ); spc += rm * F * aoS * mix( .3, 1., metal );
  #endif

  // ── свечение: кромка набрасываемой ткани, волна «сшито», проход блика по uSweep
  // сама кромка тёплая, ореол вокруг неё — цвета ткани: на бархате не должно быть молочной дымки
  vec3 warm = mix( vec3( 1., .86, .62 ), uC2 + .15, .35 ); emi += warm * ( uWave.w * exp( cut / .012 ) * 1.5 + sw * ( .06 + .62 * NV * NV * ao ) ) + uC2 * ( uWave.w * exp( cut / .06 ) * .55 + tail * ( .03 + .22 * pow( NV, 3. ) * ao ) );
  if ( uSweep.y > 0. ) { float d = ( vP.y - uSweep.x ) / uSweep.y; emi += mix( vec3( 1. ), uC2, .5 ) * exp( - d * d ) * uSweep.z * ( .25 + pow( iV, 2. ) ); }
  vec3 outgoingLight = dif + spc + emi;
  outgoingLight = min( outgoingLight, vec3( 14. ) );
  #if FAM == 2
    float l = saturate( max( spc.r, max( spc.g, spc.b ) ) ); alpha = saturate( alpha + l * .5 ); gl_FragColor = vec4( outgoingLight, alpha );
  #else
    gl_FragColor = vec4( outgoingLight, 1. );
  #endif
}`;
