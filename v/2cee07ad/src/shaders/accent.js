// accent.js — отделка, декор и инструменты: один шейдер на всё, вид выбирает uKind. Свет общий с тканью (LIGHT из fabric.js),
// поэтому кружево и жемчуг лежат в том же воздухе, что и платье. Программ всего три: сплошная, с прозрачным краем (кружево, пух) и для инстансов (нить жемчуга).
import { HEAD, LIGHT } from './fabric.js';

export const KIND = { lace: 0, braid: 1, feather: 2, pearl: 3, gem: 4, metal: 5, silk: 6, petal: 7, wing: 8, matte: 9, wood: 10, enamel: 11 };

export const ACC_VERT_PARS = 'varying vec2 vU; varying vec3 vObj;\n';
export const ACC_VERT_MAIN = '\n  vU = uv; vObj = position;\n';

export const ACC_FRAG = /* glsl */`${HEAD}
varying vec2 vU; varying vec3 vObj; uniform int uKind; uniform vec3 uC2; uniform vec4 uP; uniform float uRelief, uTime, uObj; uniform sampler2D tNoise;
uniform sampler2D tMap, tNrm; uniform vec3 uMapPx, uLev;   // uMapPx: размер текселя и «есть карта нормалей»; uLev: светлота рисунка в тени и на свету, прозрачность сетки издали
${LIGHT}
const float PEARL_HL = 5.5;   // жемчуг: блик — окошко в четверть бусины с ярким зерном; просто узкий блик на бусине в несколько пикселей пропадал
vec3 h3( vec3 p ) { p = fract( p * vec3( .1031, .1030, .0973 ) ); p += dot( p, p.yxz + 33.33 ); return fract( ( p.xxy + p.yxx ) * p.zyx ); }
float lum( vec3 c ) { return dot( c, vec3( .3, .55, .15 ) ); }
vec3 envD( vec3 V, vec3 d, float r ) { return envR( V, normalize( V + d + 1e-4 ), r ); }   // комната в произвольном направлении

void main() {
  float face = gl_FrontFacing ? 1. : -1.; vec3 V = normalize( vViewPosition ), Ng = normalize( vNormal ) * face, N = Ng;
  vec4 tx = texture2D( tMap, vU ); vec3 dx = dFdx( vViewPosition ), dy = dFdy( vViewPosition ); vec2 ux = dFdx( vU ), uy = dFdy( vU );
    { // рельеф: светлая нить выше тёмного просвета, а у моделей — своя карта нормалей
      vec3 q0 = cross( N, dx ), q1 = cross( dy, N ); vec3 T = - ( q1 * ux.x + q0 * uy.x ), B = - ( q1 * ux.y + q0 * uy.y ); float k = inversesqrt( max( max( dot( T, T ), dot( B, B ) ), 1e-20 ) );
      if ( uMapPx.z > .5 ) { vec3 n = texture2D( tNrm, vU ).xyz * 2. - 1.; N = normalize( T * k * n.x + B * k * n.y + N * max( n.z, .2 ) ); }
      else if ( uRelief > 0. ) {
        vec2 e = uMapPx.xy * 1.5; vec4 a = texture2D( tMap, vU + vec2( e.x, 0. ) ), b = texture2D( tMap, vU + vec2( 0., e.y ) ); float h = lum( tx.rgb ) * tx.a; vec2 g = vec2( lum( a.rgb ) * a.a, lum( b.rgb ) * b.a ) - h;
        N = normalize( N - uRelief * ( T * k * g.x + B * k * g.y ) ); }
    }
  vec3 alb = diffuse; float alpha = 1., rough = uP.x, F0 = uP.y, wrap = uP.z, trans = uP.w, ao = 1., metal = 0., L0 = lum( tx.rgb );
  if ( uKind <= 2 ) { float w = max( fwidth( tx.a ), 1e-3 ); alpha = mix( saturate( ( tx.a - .5 ) / w + .5 ), saturate( tx.a * 1.25 ), smoothstep( .30, .75, w ) ); if ( uKind == 2 ) alpha = saturate( tx.a * 1.15 - .06 ); alpha = mix( alpha, smoothstep( .52, .96, tx.a ), uLev.z ); if ( alpha < .06 ) discard; }   // издали сетка сливается в серую плёнку — у аппликации она тает, остаются цветы
  if ( uKind == 0 ) { float d = smoothstep( uLev.x, uLev.y, L0 ); alb *= mix( vec3( .56, .475, .41 ), vec3( .98, .965, .94 ), d ); ao = mix( .66, 1., d ); }   // в глубине нить теплее, а не серее
  else if ( uKind == 1 ) { metal = 1.; alb = tx.rgb * uC2 * 1.55; ao = smoothstep( -.05, .32, L0 ); }
  else if ( uKind == 2 ) { float d = smoothstep( .50, .98, L0 ); alb *= mix( .46, .90, d ); ao = mix( .55, 1., d ); }
  else if ( uKind == 4 ) { N = normalize( cross( dx, dy ) ); N *= sign( dot( N, V ) ) * 1.; }
  else if ( uKind == 5 ) { metal = 1.; alb *= tx.rgb; }
  else if ( uKind == 6 ) { float d = smoothstep( .06, .52, L0 ); alb = mix( alb, alb * alb, .45 ) * mix( .62, 1., d ); ao = mix( .45, 1., d ); }   // шёлк гуще цветом; из рисунка берём только глубину складок: светлые куски развёртки разной яркости дали бы заплатки
  else if ( uKind == 7 ) { vec3 deep = alb * alb * 1.05; alb = mix( deep, mix( alb, uC2, .25 ), smoothstep( .25, 1., L0 ) ); ao = mix( .5, 1., L0 ); }
  else if ( uKind == 8 ) { alb = mix( alb * .35, mix( alb, uC2, .3 ), L0 ); }
  else if ( uKind == 9 ) { alb *= tx.rgb; vec4 nz = texture2D( tNoise, vObj.xz * uObj ); alb *= .93 + .14 * nz.a; }
  else if ( uKind == 10 ) { vec3 p = vObj * uObj; float r = texture2D( tNoise, vec2( p.x * .9 + p.y * .7, p.z * .06 ) ).r, f = texture2D( tNoise, vec2( p.x * 7. + p.y * 5., p.z * .22 ) ).a; alb *= mix( .58, 1.22, smoothstep( .25, .75, r ) ) * ( .86 + .24 * f ); }
  else if ( uKind == 11 ) alb *= tx.rgb;

  float NV = saturate( abs( dot( N, V ) ) ) * .999 + .001, iV = 1. - NV, sh = keyShadow( gl_FrontFacing ? 0. : 1. ), win = mix( .4, 1., sh ), a = rough * rough; vec3 dif = vec3( 0. ), spc = vec3( 0. ), F = mix( vec3( F0 ), alb, metal ); if ( uKind == 6 ) F *= mix( vec3( 1. ), uC2, .65 );   // блик шёлка окрашен нитью, иначе цвет пыльный
  #if NUM_DIR_LIGHTS > 0
  for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
    vec3 L = directionalLights[ i ].direction, E = directionalLights[ i ].color * ( i == 0 ? sh : 1. ), H = normalize( L + V ); float nlr = dot( N, L ), nl = saturate( nlr ), NH = saturate( dot( N, H ) );
    dif += E * ( saturate( ( nlr + wrap ) / ( 1. + wrap ) ) + trans * saturate( - nlr ) );
    float s1 = uKind == 3 ? PEARL_HL * ( .55 * smoothstep( .950, .985, NH ) + 1.2 * smoothstep( .984, .996, NH ) ) : min( Diso( a, NH ) * Vis( a, nl, NV ), 40. ); vec3 Fh = F + ( 1. - F ) * F5( saturate( dot( V, H ) ) );
    spc += E * nl * Fh * s1 * mix( .4, 1., ao );
    if ( metal > .5 ) spc += E * nl * F * Diso( .5, NH ) * Vis( .5, nl, NV ) * .7 * ao;
    if ( uKind == 6 ) spc += E * nl * uC2 * Diso( .36, NH ) * Vis( .36, nl, NV ) * .24 * ao;
    if ( uKind == 4 ) { vec3 r = refract( - V, N, .58 ); vec3 c = floor( vObj * uObj * 7. ), j = h3( c ) - .5; spc += E * ( alb * .6 + .4 ) * pow( saturate( dot( reflect( r, normalize( - N + j * 1.1 ) ), L ) ), 40. ) * 5.; }
  }
  #endif
  dif *= RECIPROCAL_PI;
  vec3 irr = getIBLIrradiance( N ) * RECIPROCAL_PI;
  #if NUM_HEMI_LIGHTS > 0
    irr += getHemisphereLightIrradiance( hemisphereLights[ 0 ], N ) * RECIPROCAL_PI;
  #endif
  vec3 aoD = aoTint( ao, alb ), fr = F + ( 1. - F ) * F5( NV ) * mix( .7, .3, rough ), col;
  dif = ( dif * mix( .5, 1., ao ) + irr * aoD ) * alb * ( 1. - metal );
  col = dif + spc + envR( V, N, rough ) * fr * ao * win * ( metal > .5 ? 1.25 : 1. );
  if ( uKind == 0 ) col += ( irr + dif ) * alb * pow( iV, 3. ) * .25;                             // нить светится по краю
  else if ( uKind == 2 ) col += irr * alb * ( .10 + pow( iV, 2. ) * .5 );                             // пух ловит свет изнутри
  else if ( uKind == 3 ) { // жемчуг: перламутр меняет оттенок от центра к краю, внутри мягкий свет, по краю — отражение комнаты
    vec3 nac = mix( vec3( 1., .82, .90 ), mix( vec3( .93, .96, 1.03 ), vec3( 1., .97, .95 ), smoothstep( .45, .92, NV ) ), smoothstep( .05, .60, NV ) );
    col = dif * nac * mix( .40, .82, pow( NV, 1.5 ) ) + spc * 1.6 + envR( V, N, .10 ) * nac * ( .09 + .75 * F5( NV ) ) * win + envR( V, N, .45 ) * nac * .20 * win + alb * irr * pow( NV, 3. ) * .14; }
  else if ( uKind == 4 ) { // камень: комната преломляется в гранях, цвет густеет внутри
    vec3 j = h3( floor( vObj * uObj * 5. ) ) - .5, r = refract( - V, N, .58 ), d1 = reflect( r, normalize( - N + j * .9 ) ), d2 = reflect( r, normalize( - N - j.zxy * 1.1 ) ); vec3 ins = envD( V, d1, .04 ) * .8 + envD( V, d2, .10 ) * .6 + irr * .5;
    col = ins * mix( alb * alb, alb, NV ) * 2.1 + envR( V, N, .03 ) * ( .10 + .9 * F5( NV ) ) * win + spc; }
  else if ( uKind == 6 ) col += ( envR( V, N, .5 ) * win * .55 * ( .04 + .13 * uC2 ) + envR( V, N, .62 ) * uC2 * F5( NV ) * .22 ) * ao;
  else if ( uKind == 7 ) col += irr * mix( alb, vec3( 1. ), .35 ) * pow( iV, 2.5 ) * .45 * ao;
  else if ( uKind == 8 ) { vec3 ir = .5 + .5 * cos( 6.2832 * ( vec3( 0., .33, .67 ) + NV * 1.6 + L0 * .4 ) ); col += envR( V, N, .35 ) * mix( uC2, ir, .45 ) * ( .10 + .5 * F5( NV ) ) * smoothstep( .1, .6, L0 ); }
  gl_FragColor = vec4( min( col, vec3( 12. ) ), alpha );
}`;
