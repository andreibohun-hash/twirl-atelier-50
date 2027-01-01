// post.js — итоговый кадр: сияние от настоящих ярких мест, тон-кривая без потери цвета ткани, цветокоррекция, виньетка, зерно от полос.
import * as THREE from 'three';

const LEVELS = 5;            // уровней сияния: от половины кадра вниз
const BLOOM = { th: [1.55, 3.4], k: .11 };   // порог в единицах «белая ткань на свету = 1»: кожа (до .95) и светлая ткань (до 1.3) не светятся никогда
const quadVS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0., 1. ); }';
// первый спуск: порог по яркости и усмирение одиночных ярких точек (вес 1/(1+яркость))
const downFS = `
varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform vec2 th;
vec3 s( vec2 o ) { return max( texture2D( t, vUv + o * px ).rgb, 0. ); }
void main() {
#ifdef FIRST
  vec3 c = vec3( 0. ); float w = 0.;
  for ( int i = 0; i < 4; i ++ ) { vec3 a = min( s( vec2( i == 0 || i == 3 ? -1. : 1., i < 2 ? -1. : 1. ) ), 24. ); float l = max( a.r, max( a.g, a.b ) ), k = 1. / ( 1. + l * .35 ); c += a * smoothstep( th.x, th.y, l ) * k; w += k; }
  gl_FragColor = vec4( c / w, 1. );
#else
  gl_FragColor = vec4( s( vec2( 0. ) ) * .5 + ( s( vec2( -1., -1. ) ) + s( vec2( 1., -1. ) ) + s( vec2( -1., 1. ) ) + s( vec2( 1., 1. ) ) ) * .125, 1. );
#endif
}`;
const upFS = `
varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float k;
vec3 s( vec2 o ) { return texture2D( t, vUv + o * px ).rgb; }
void main() { vec3 c = s( vec2( -2., 0. ) ) + s( vec2( 2., 0. ) ) + s( vec2( 0., -2. ) ) + s( vec2( 0., 2. ) ) + 2. * ( s( vec2( -1., 1. ) ) + s( vec2( 1., 1. ) ) + s( vec2( -1., -1. ) ) + s( vec2( 1., -1. ) ) ); gl_FragColor = vec4( c / 12. * k, 1. ); }`;

export const GRADE_GLSL = `
#ifndef saturate
#define saturate( a ) clamp( a, 0., 1. )
#endif
uniform vec4 uGrade; uniform vec3 uShad, uHigh; uniform float uSplit;
// Тон: до .62 цвет не трогаем (роза остаётся розой), выше — мягкое плечо по самому яркому каналу и лёгкий уход к белому.
vec3 tone( vec3 c ) {
  const float A = .62; float p = max( c.r, max( c.g, c.b ) ); if ( p < A ) return c;
  float d = 1.02 - A, n = 1.02 - d * d / ( p + d - A ); c *= n / p; float g = 1. - 1. / ( .22 * ( p - n ) + 1. ); return mix( c, vec3( n ), g );
}
vec3 oetf( vec3 c ) { return mix( c * 12.92, 1.055 * pow( max( c, 1e-5 ), vec3( 1. / 2.4 ) ) - .055, step( .0031308, c ) ); }
// uGrade: экспозиция, контраст, насыщенность, виньетка. Контраст — S-кривая вокруг середины с настоящей чёрной точкой.
vec3 grade( vec3 c, vec2 uv, float asp ) {
  vec2 q = ( uv - vec2( .5, .56 ) ) * vec2( mix( 1., asp, .35 ), 1. ); float v = smoothstep( .26, .84, length( q ) * 1.12 );
  c *= uGrade.x; c *= mix( vec3( 1. ), vec3( .52, .47, .55 ), v * uGrade.w );
  c = oetf( saturate( tone( c ) ) ); c = max( ( c - .022 ) / .978, 0. );
  float l = dot( c, vec3( .299, .587, .114 ) ), m = mix( l, l * l * ( 3. - 2. * l ), uGrade.y ); vec3 k = c * ( m / max( l, 1e-3 ) ); c = mix( k, mix( c, c * c * ( 3. - 2. * c ), uGrade.y ), .5 ); l = dot( c, vec3( .299, .587, .114 ) );
  c = mix( vec3( l ), c, uGrade.z );
  c += ( uShad - dot( uShad, vec3( .333 ) ) ) * uSplit * ( 1. - smoothstep( 0., .5, l ) ) * smoothstep( 0., .12, l ) + ( uHigh - dot( uHigh, vec3( .333 ) ) ) * uSplit * smoothstep( .5, 1., l );
  return c;
}
`;
/** Числа итогового прохода: ими же красят себя материалы безопасного режима (safe.js). */
export const gradeUniforms = () => ({ uFlash: { value: new THREE.Vector3() }, uTime: { value: 0 }, uGrade: { value: new THREE.Vector4(1, .15, 1.05, .3) }, uShad: { value: new THREE.Color('#3a2340') }, uHigh: { value: new THREE.Color('#ffe9cf') }, uSplit: { value: .1 } });
const finalFS = `
varying vec2 vUv; uniform sampler2D tHdr, tBloom; uniform vec4 uMix; uniform vec3 uFlash; uniform float uAsp, uTime;
${GRADE_GLSL}
float ign( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( .06711056, .00583715 ) ) ) ); }
void main() {
  vec4 h = texture2D( tHdr, vUv ); vec3 c = h.rgb, b = texture2D( tBloom, vUv ).rgb;
  c = c * ( 1. - uMix.y ) + b * uMix.x;
  c = c * ( 1. + uFlash.x * .55 ) + uFlash.x * vec3( .55, .5, .44 );
  c = grade( c, vUv, uAsp );
  c += ( ign( gl_FragCoord.xy ) + ign( gl_FragCoord.yx + 37. ) - 1. ) / 255. * 1.4;
  gl_FragColor = vec4( c, 1. );
}`;

export function createPost(renderer, tri) {
  const mat = (o) => new THREE.ShaderMaterial({ vertexShader: quadVS, depthTest: false, depthWrite: false, toneMapped: false, ...o });
  const first = mat({ name: 'bloom.first', defines: { FIRST: 1 }, uniforms: { t: { value: null }, px: { value: new THREE.Vector2() }, th: { value: new THREE.Vector2(...BLOOM.th) } }, fragmentShader: downFS });
  const down = mat({ name: 'bloom.down', uniforms: { t: { value: null }, px: { value: new THREE.Vector2() }, th: { value: new THREE.Vector2() } }, fragmentShader: downFS });
  const up = mat({ name: 'bloom.up', uniforms: { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, fragmentShader: upFS, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
  const fin = mat({ name: 'final', uniforms: { tHdr: { value: null }, tBloom: { value: null }, uMix: { value: new THREE.Vector4(BLOOM.k, 0, 0, 0) }, uAsp: { value: .46 }, ...gradeUniforms() }, fragmentShader: finalFS });
  const quad = new THREE.Mesh(tri, fin), qs = new THREE.Scene(), qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; qs.add(quad);
  const chain = (w, h) => { const a = []; for (let i = 0; i < LEVELS; i++) { w = Math.max(4, w >> 1); h = Math.max(4, h >> 1); const t = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter }); t.texture.name = 'bloom.' + i; a.push(t); } return a; };
  let mips = [];
  const draw = (m, target) => { quad.material = m; renderer.setRenderTarget(target); renderer.render(qs, qc); };
  return {
    uniforms: fin.uniforms,
    resize(w, h) { mips.forEach((m) => m.dispose()); mips = chain(w >> 1, h >> 1); },
    /** Контекст был другой: прежние уровни пропали вместе с ним. */
    drop() { mips = []; },
    /** hdr — свёрнутая цель сцены; target — экран (null) или 8-битная цель для снимка; glow — сияние включено. */
    render(hdr, target, glow, chainOf = mips) {
      const ac = renderer.autoClear, sm = renderer.shadowMap.autoUpdate; renderer.autoClear = false; renderer.shadowMap.autoUpdate = false;
      if (glow) {
        let src = hdr; for (let i = 0; i < chainOf.length; i++) { const m = i ? down : first; m.uniforms.t.value = src.texture; m.uniforms.px.value.set(i ? 1 / src.width : 1.5 / src.width, i ? 1 / src.height : 1.5 / src.height); draw(m, chainOf[i]); src = chainOf[i]; }
        for (let i = chainOf.length - 1; i > 0; i--) { up.uniforms.t.value = chainOf[i].texture; up.uniforms.px.value.set(.5 / chainOf[i].width, .5 / chainOf[i].height); up.uniforms.k.value = [0, .9, .85, .8, .75][i] ?? .8; draw(up, chainOf[i - 1]); }
      }
      fin.uniforms.tHdr.value = hdr.texture; fin.uniforms.tBloom.value = chainOf[0].texture; const k = fin.uniforms.uMix.value.x; if (!glow) fin.uniforms.uMix.value.x = 0; fin.uniforms.uAsp.value = hdr.width / hdr.height;
      draw(fin, target); fin.uniforms.uMix.value.x = k; renderer.autoClear = ac; renderer.shadowMap.autoUpdate = sm;
    },
    chain, kicks: () => [first, down, up, fin].map((m) => () => { quad.material = m; renderer.compile(qs, qc); }),
  };
}
