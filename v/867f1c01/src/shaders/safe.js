// safe.js — безопасный режим: видеокарта, на которой карты теней и послеобработка дают белый экран (Pixel 10), или у которой нет полуплавающих целей.
// Кадр рисуется сразу на холст. Тон, цвет места, виньетку и вспышку, что обычно ставит итоговый проход (post.js), каждый материал ставит себе сам:
// хвост дописываем в шейдер по дороге к драйверу, числа раздаём раз на программу. Сами материалы — свои и чужие — об этом не знают.
import * as THREE from 'three';
import { GRADE_GLSL, gradeUniforms } from './post.js';

export const RANGE = 8;      // комнаты в восьми битах хранят свет до этой яркости: ярче — окно, и оно всё равно белое
const RAW = /#define SHADER_NAME (PMREM|Spherical|room|bokeh|copy|fabric\.(weave|crease|noise)\b)/;      // рисуют не кадр, а карты для него
const at = (s) => s.replace(/uniform[^;]+;/g, '').replace(/\buGrade\b/g, 'uSafe[ 0 ]').replace(/\buShad\b/g, 'uSafe[ 1 ].rgb').replace(/\buSplit\b/g, 'uSafe[ 1 ].a').replace(/\buHigh\b/g, 'uSafe[ 2 ].rgb').replace(/\b(tone|oetf|grade)\(/g, 'safe_$1(');
// uSafe: 0 — uGrade; 1 — тени и сила раскраски; 2 — света и вспышка; 3 — точка в долях кадра; 0 — писать как есть, 1 — ставить цвет кадра; 1 — светится поверх
const TAIL = `
uniform vec4 uSafe[ 4 ];
${at(GRADE_GLSL)}
void main() {
  scene_main(); if ( uSafe[ 3 ].z < .5 ) return;
  vec4 h = gl_FragColor; float a = clamp( h.a, 0., 1. ), f = uSafe[ 2 ].a; vec3 body = h.rgb, glow = vec3( 0. );
  if ( uSafe[ 3 ].w > .5 ) { body = min( h.rgb, vec3( a ) ); glow = max( h.rgb - body, 0. ); body /= max( a, 1e-3 ); }   // цвет уже умножен на плотность: что сверх неё — чистый свет
  vec3 c = safe_grade( body * ( 1. + f * .55 ) + f * vec3( .55, .5, .44 ), gl_FragCoord.xy * uSafe[ 3 ].xy, uSafe[ 3 ].y / uSafe[ 3 ].x );
  float n = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( .06711056, .00583715 ) ) ) ) + fract( 52.9829189 * fract( dot( gl_FragCoord.yx + 37., vec2( .06711056, .00583715 ) ) ) ) - 1.;
  if ( uSafe[ 3 ].w > .5 ) c = c * a + glow * uSafe[ 0 ].x * .8; else c += n / 255. * 1.4;
  gl_FragColor = vec4( c, a );
}`;

export function createBake(renderer) {
  const gl = renderer.getContext(), V = new Float32Array(16), was = new Float32Array(16), known = new WeakMap(); let ver = 1, kind = 0, cur = null;   // ver — которые числа; kind — рисуем светящееся поверх
  const source = gl.shaderSource, use = gl.useProgram, draw = renderer.renderBufferDirect;
  gl.shaderSource = (s, t) => source.call(gl, s, /pc_fragColor/.test(t) && !RAW.test(t) ? t.replace(/\bvoid\s+main\s*\(\s*(void)?\s*\)/g, 'void scene_main()') + TAIL : t);
  const push = (p) => {
    let q = known.get(p); if (q === undefined) { const loc = gl.getUniformLocation(p, 'uSafe[0]'); known.set(p, q = loc ? { loc, ver: 0, kind: 0 } : null); }
    if (q && (q.ver !== ver || q.kind !== kind)) { V[15] = kind; gl.uniform4fv(q.loc, V); q.ver = ver; q.kind = kind; }
  };
  gl.useProgram = (p) => { use.call(gl, p); cur = p; if (p) push(p); };
  renderer.renderBufferDirect = (cam, scene, g, m, o, part) => { const k = m.blending === THREE.AdditiveBlending || m.blending === THREE.CustomBlending && m.blendSrc === THREE.OneFactor ? 1 : 0; if (k !== kind) { kind = k; if (cur) push(cur); } draw.call(renderer, cam, scene, g, m, o, part); };
  return {
    /** Числа кадра: P — uniform'ы итогового прохода, W×H — цель, on — ставить ли цвет кадра. Без него материал пишет свет как есть. */
    set(P, W, H, on = true) {
      P.uGrade.value.toArray(V, 0); P.uShad.value.toArray(V, 4); V[7] = P.uSplit.value; P.uHigh.value.toArray(V, 8); V[11] = P.uFlash.value.x; V[12] = 1 / W; V[13] = 1 / H; V[14] = on ? 1 : 0;
      let same = true; for (let i = 0; i < 15; i++) if (was[i] !== V[i]) { was[i] = V[i]; same = false; } if (!same) { ver++; if (cur) push(cur); }
    },
    /** Контекст был другой: прежние программы пропали. */
    drop() { cur = null; },
  };
}

/** Вместо цепочки послеобработки: числа те же, работы нет. copy — переложить готовую картинку на холст, если рисовали не сразу на него. */
export function createFlat(renderer, tri) {
  const U = gradeUniforms(), m = new THREE.ShaderMaterial({ name: 'copy', uniforms: { t: { value: null } }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0., 1. ); }', fragmentShader: 'varying vec2 vUv; uniform sampler2D t; void main() { gl_FragColor = vec4( texture2D( t, vUv ).rgb, 1. ); }', depthTest: false, depthWrite: false, toneMapped: false });
  const quad = new THREE.Mesh(tri, m), qs = new THREE.Scene(), qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; qs.add(quad);
  return { uniforms: U, resize() {}, drop() {}, render() {}, chain: () => [], kicks: () => [], copy(rt, target = null) { m.uniforms.t.value = rt.texture; renderer.setRenderTarget(target); renderer.render(qs, qc); } };
}
