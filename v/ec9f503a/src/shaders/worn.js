// worn.js — ветхая ткань: любимая вещь из сундука. Краска выцвела и пожелтела, блеск ушёл, на гребнях, у швов и по старым сгибам потёрто.
// Это та же программа FRAG (fabric.js) со вставками. Сам FRAG не меняется ни на букву: пока fade = 0, платье рисует прежняя программа — та же картинка и та же цена.
// fade идёт от 1 к 0 — граница едет сверху вниз по uv1.y, за ней ткань уже ожила, по самой границе — мягкая тёплая кромка света.
import { FRAG } from './fabric.js';

const HEAD_WORN = /* glsl */`
uniform float uFade;
const vec3 W_TEA = vec3( 1., .870, .635 );      // чем пожелтело: чай с молоком
const vec3 W_RUST = vec3( .74, .64, .50 );      // потемневший металл
const float W_DYE = .50, W_KEEP = .32, W_BLOT = .40;   // сколько краски осталось на открытом месте; насколько больше её в глубине складок; разброс пятен
const vec2 W_FOLD = vec2( .235, .310 );         // платье годами лежало сложенным: шаг сгибов поперёк и вдоль, м
/** Краска выцвела: dens — доля оставшейся. Светлее и глуше, но оттенок узнаётся; tea — желтизна поверх, у синего её меньше: иначе он стал бы просто серым. */
vec3 aged( vec3 c, float dens, float tea ) { vec3 f = pow( max( c, vec3( 1e-4 ) ), vec3( dens ) ); float cool = saturate( ( f.b - f.r ) * 2.6 ); return mix( f, vec3( dot( f, LUM ) ), tea * ( .26 + .10 * cool ) ) * mix( vec3( 1. ), W_TEA, tea * ( 1. - .55 * cool ) ); }
`;

/** Где старое, где уже ожило, где стёрто; отсюда же — выцветшие цвета вместо uniform'ов. */
const START = /* glsl */`
  // ── ветхость: W — насколько фрагмент старый, wEdge — до границы (доли детали; меньше нуля — ожило)
  float wEdge = vP.y - ( 1.17 - uFade * 1.36 ) - ( texture2D( tNoise, vec2( vP.x * 2., vP.y * .6 + .3 ) ).r - .5 ) * .12, W = smoothstep( -.02, .07, wEdge );
  bool wWhole = fwidth( vP.y ) < 1e-6; if ( wWhole ) W = smoothstep( .20, .80, uFade );   // кант и ленты своей длины не знают: оживают целиком, без кромки
  vec2 wq = vec2( vM.x * .83 + vM.y * .56, vM.y * .83 - vM.x * .56 );   // сетка шума повёрнута и искривлена сама собой: прямая читается квадратами
  vec4 wBig = texture2D( tNoise, wq * vec2( .92, .71 ) + .17 ), wMid = texture2D( tNoise, wq.yx * vec2( 2.3, 1.7 ) + wBig.rb * .35 ), wFine = texture2D( tNoise, vM * vec2( 19., 4.7 ) );   // где выцвело сильнее; пятна с ладонь; штрихи вдоль нити
  vec2 wF = vM / W_FOLD + ( wBig.rb - .5 ) * .05, wL = ( fract( wF ) - .5 ) * W_FOLD, wLa = abs( wL ), wLine = 1. - smoothstep( vec2( .0010 ), vec2( .0052 + pxm ), wLa );   // старые сгибы крест-накрест
  #if FAM == 1
    float wGrit = smoothstep( .38, .60, texture2D( tNoise, wq * vec2( 7.3, 4.6 ) ).r * .55 + wMid.b * .45 );   // ворс вытирается пятнами, не нитками
  #else
    float wGrit = smoothstep( .22, .70, wFine.a * .6 + wFine.r * .5 );
  #endif
  float wTop = smoothstep( .74, 1., ao ), wSeam = ( 1. - smoothstep( .002, .015, ed ) ) * step( ed, .03 );
  float wRub = W * saturate( ( wTop * ( .30 + .55 * gath + .75 * smoothstep( .52, .74, wBig.b ) ) + .9 * wSeam ) * wGrit + max( wLine.x, wLine.y ) * ( FAM == 1 ? .30 + .18 * wGrit : .22 + .63 * wGrit ) );
  float wDens = mix( 1., clamp( W_DYE + W_KEEP * ( 1. - ao ) + W_BLOT * ( wBig.r - .5 ), .34, 1. ), W ), wSoft = mix( 1., .80, W ), wTea = W * ( .56 + .92 * wMid.r );   // wTea: пожелтело облаками, не ровно
  #if defined( HAS_ART ) && FAM != 4
    vec3 wDye = diffuse;   // краску несёт рисунок — выцветает он
  #else
    vec3 wDye = aged( diffuse, wDens, wTea );
  #endif
  #if FAM == 4 || FAM == 5
    vec3 wC2 = mix( uC2, vec3( dot( uC2, LUM ) ), .22 * W ) * mix( vec3( 1. ), vec3( .98, .90, .76 ), W );
  #else
    vec3 wC2 = aged( uC2, wSoft, W );
  #endif
  vec3 wLin = aged( uLin, wSoft, W ), wThread = aged( uThread, wSoft, W ); vec4 wK = uK;
  #define diffuse wDye
  #define uC2 wC2
  #define uLin wLin
  #define uThread wThread
  #if FAM == 0
    float wNar = mix( S_NARROW, .30, W ), wNarK = S_NARROW_K * mix( 1., .46, W ), wWin = mix( S_WIN, .70, W ), wWinK = S_WIN_K * mix( 1., .42, W );   // атлас: зеркальце рассыпалось в мягкий отсвет
    #define S_NARROW wNar
    #define S_NARROW_K wNarK
    #define S_WIN wWin
    #define S_WIN_K wWinK
  #elif FAM == 1
    wK.z *= mix( 1., .38, W ) * ( 1. - .85 * wRub );   // бархат: ворс запылился, а где вытерт — светиться нечему
    #define uK wK
  #endif
`;
const ART = /* glsl */`
      #if FAM == 4
        art.a *= 1. - W * .55 * smoothstep( .40, .78, wFine.r * .55 + wBig.b * .55 );   // металл местами осыпался с нити
      #else
        art.rgb = aged( mix( art.rgb, textureLod( tArt, au, 7. ).rgb, .26 * W ), wDens, wTea ); art.a *= 1. - .30 * W;   // рисунок бледнее: ближе к своему среднему цвету; вышивка и фольга поистёрлись
      #endif
`;
const ART_SEQUIN = ` art.rgb = aged( mix( art.rgb, textureLod( tArt, au, 7. ).rgb, .22 * W ), wDens, wTea );`;
/** После цвета семейства: потёртость, пятна, потемневший металл, мягкая помятость. */
const RUB = /* glsl */`
  { // ── потёрто до нити: светлее, без ворса и металла, видно плетение; у подола — след прожитых балов
    vec3 bare = aged( alb, .66, .55 * W ) * mix( 1., .80 + .34 * w0.b, close ) + .030;
    #if FAM == 4
      alb *= mix( vec3( 1. ), mix( vec3( .88, .82, .70 ), W_RUST * ( .72 + .56 * wBig.r ), metal ), W ); metal *= 1. - .42 * W; bare = wDye * .90;   // нить потускнела: уже не зеркало, а матовая бронза; шёлк под ней — чай с молоком
    #elif FAM == 5
      float dull = W * smoothstep( .30, .58, id.y * .62 + wBig.r * .5 ); alb *= mix( vec3( 1. ), W_RUST * ( .62 + .30 * id.x ), dull ) * mix( vec3( 1. ), vec3( .94, .84, .68 ), W ); metal *= 1. - .78 * dull;   // часть чешуек потускнела — каждая сама по себе
    #elif FAM == 1
      bare = mix( bare, vec3( dot( bare, LUM ) ) * vec3( 1.22, .98, .90 ), .42 ); alb *= 1. + W * ( smoothstep( .38, .60, wMid.b ) - .5 ) * .30; pile = mix( pile, bare, wRub );   // мятый ворс лёг пятнами; основа под ним сероватая
    #endif
    #if defined( HAS_ART ) && ( FAM == 0 || FAM == 1 )
      metC = mix( metC, vec3( dot( metC, LUM ) ) * vec3( 1.10, .92, .66 ), .55 * W ) * mix( 1., .74, W );   // золотая нить и фольга потемнели
    #endif
    alb = mix( alb, bare, wRub * ( FAM == 1 ? .85 : .70 ) ); metal *= 1. - .75 * wRub; gr += .14 * W;
    alb *= mix( vec3( 1. ), vec3( .80, .69, .54 ), W * ( .62 * smoothstep( .74, 1.04, vP.y + ( wMid.r - .5 ) * .46 ) * smoothstep( .50, .85, vM.y ) + .34 * smoothstep( .50, .74, wBig.b ) ) );
    vec2 press = sign( wL ) * ( 1. - smoothstep( vec2( 0. ), vec2( .010 ), wLa ) ) * .20 * W; Nd = normalize( Nd + B0 * press.x + T0 * press.y );
  }
`;
const CRUMPLE = `  bend += cr.zw * ( .16 * W );   // залежалось: мягкая помятость\n`;
const DULL = `  if ( uFade > 0. && uFade < 1. ) sw = tail = 0.;   // цвета просыпаются: линия света одна — тёплая кромка ниже, блик «сшито» ей уступает
  spc *= mix( 1., FAM == 0 ? .82 : FAM == 1 ? .90 : FAM == 4 ? .80 : FAM == 5 ? .50 : .50, W ) * ( 1. - .55 * wRub );   // блеск ушёл\n\n`;
const RIM = /* glsl */`  if ( uFade > 0. && uFade < 1. && ! wWhole ) { // граница: нить тёплого света; ткань рядом она освещает, а не закрашивает — ни бумажной каймы, ни молочной дымки
    float e = wEdge - .012, core = exp( - e * e / .00009 ), near = exp( - abs( e ) * ( e > 0. ? 30. : 14. ) ), up = NV * NV * ( .35 + .65 * ao ); const vec3 GLOW = vec3( 1., .68, .33 );
    emi += GLOW * core * ( .12 + 1.15 * up ) + max( alb, wC2 * .30 ) * GLOW * near * ( .25 + 1.05 * up );
  }
`;

/** [место в FRAG, вставка, после него (иначе — перед)]. Место встречается в тексте ровно один раз. */
export const PUT = [
  ['void main() {\n  float cut = waveCut( vP, vM );', HEAD_WORN],
  ['  vec3 alb = diffuse; float metal = 0., alpha = opacity;\n', START],
  ['  // ── край: подгиб закругляет ткань, у шва — валик и утяжка\n', CRUMPLE],
  ['      vec4 art = texture2D( tArt, au );\n', ART, true],
  ['uTile * float( textureSize( tArt, 0 ).x ) ) - .8 ) );', ART_SEQUIN, true],
  ['  // изнанка юбки: свет приходит снизу, у подола светлее; на столе она лежит открыто\n', RUB],
  ['  // ── свечение: кромка набрасываемой ткани, волна «сшито», проход блика по uSweep\n', DULL],
  ['  if ( uSweep.y > 0. ) {', RIM],
];
export const FRAG_WORN = PUT.reduce((s, [at, code, after]) => {
  const i = s.indexOf(at); if (i < 0 || s.indexOf(at, i + 1) >= 0) throw new Error('worn.js: в fabric.js нет места для вставки — ' + at.trim().slice(0, 60)); const k = after ? i + at.length : i; return s.slice(0, k) + code + s.slice(k);
}, FRAG);
