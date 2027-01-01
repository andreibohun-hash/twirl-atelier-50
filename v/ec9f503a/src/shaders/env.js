// env.js — «световая комната»: из таблицы places.js рисуем высокие окна и софтбоксы на сфере и сворачиваем в PMREM.
// Именно она даёт атласу длинный бегущий блик. Готовые комнаты смешиваются пиксель в пиксель (раскладка у всех одна),
// поэтому смена места не меняет текстуру в материалах и ничего не пересобирает.
import * as THREE from 'three';

const SIZE = 128;          // грань куба: для ткани и жемчуга хватает, 7 комнат ≈ 11 МБ
const MAX_BOX = 8;
const WHITEN = .45;         // доля белого в цвете окон: отражение тёплое, но ткань не желтеет
const rad = THREE.MathUtils.degToRad;

export const dirOf = (az, el, out = new THREE.Vector3()) => out.set(Math.sin(rad(az)) * Math.cos(rad(el)), Math.sin(rad(el)), Math.cos(rad(az)) * Math.cos(rad(el)));

/** Выборка из комнаты — короче, чем у three, с тем же ответом: грань и точка на ней считаются один раз на оба уровня размытия.
 *  Вшивается в каждую программу со светом до пяти раз, так что это и сборка программ видеодрайвером, и кадр. */
THREE.ShaderChunk.cube_uv_reflection_fragment = /* glsl */`
#ifdef ENVMAP_TYPE_CUBE_UV
float roomMip( float r ) { return r >= .8 ? 3. - 5. * r : r >= .4 ? 5. - 7.5 * r : r >= .305 ? 2. + ( .4 - r ) / .095 : r >= .21 ? 3. + ( .305 - r ) / .095 : - 2. * log2( 1.16 * r ); }
// xy — точка на грани 0…1, zw — столбец и строка грани в атласе
vec4 roomFace( vec3 d ) {
  vec3 a = abs( d ); bool x = a.x > a.z && a.x > a.y, z = a.z >= a.x && a.z > a.y; float g = x ? d.x : z ? d.z : d.y, s = g > 0. ? 1. : - 1.;
  return vec4( ( x ? vec2( s * d.z, d.y ) : z ? vec2( - s * d.x, d.y ) : vec2( - d.x, - s * d.z ) ) * .5 / abs( g ) + .5, x ? 0. : z ? 2. : 1., g > 0. ? 0. : 1. );
}
vec3 roomAt( sampler2D m, vec4 f, float mip ) {
  float s = exp2( max( mip, 4. ) );
  return textureLod( m, ( f.xy * ( s - 2. ) + 1. + f.zw * s + vec2( max( 4. - mip, 0. ) * 48., 4. * ( exp2( CUBEUV_MAX_MIP ) - s ) ) ) * vec2( CUBEUV_TEXEL_WIDTH, CUBEUV_TEXEL_HEIGHT ), 0. ).rgb;
}
vec3 bilinearCubeUV( sampler2D m, vec3 d, float mip ) { return roomAt( m, roomFace( d ), mip ); }
vec4 textureCubeUV( sampler2D m, vec3 d, float r ) {
  vec4 f = roomFace( d ); float mip = clamp( roomMip( r ), - 2., CUBEUV_MAX_MIP ), i = floor( mip ); return vec4( mix( roomAt( m, f, i ), roomAt( m, f, i + 1. ), mip - i ), 1. );
}
#endif`;

const roomVS = 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * vec4( mat3( viewMatrix ) * position, 1. ); }';
const roomFS = `
varying vec3 vD; uniform vec3 uTop, uMid, uBot; uniform float uI;
uniform vec3 uDir[ ${MAX_BOX} ]; uniform vec4 uBox[ ${MAX_BOX} ]; uniform vec4 uCol[ ${MAX_BOX} ];
// uBox: 1/tan(полуширины), 1/tan(полувысоты), мягкость, переплёт
void main() {
  vec3 d = normalize( vD ); float y = d.y;
  vec3 c = mix( uMid, uTop, smoothstep( .05, .85, y ) ); c = mix( c, uBot, smoothstep( .06, -.55, y ) );
  for ( int i = 0; i < ${MAX_BOX}; i ++ ) {
    vec3 n = uDir[ i ]; float t = dot( d, n ); if ( t < .05 ) continue;
    vec3 X = normalize( vec3( n.z, 0., - n.x ) + 1e-5 ), Y = cross( n, X ), p = d / t - n;
    vec2 q = vec2( dot( p, X ), dot( p, Y ) ) * uBox[ i ].xy; float s = uBox[ i ].z;
    vec2 a = 1. - smoothstep( 1. - s, 1. + s * .6, abs( q ) ); float m = a.x * a.y;
    if ( uBox[ i ].w > .5 ) { // переплёт окна: одна стойка и три перекладины — читается на жемчуге, камнях и глазах
      float bars = smoothstep( .05, .12, abs( q.x ) ) * smoothstep( .05, .13, abs( fract( q.y * 2. ) - .5 ) * .5 + .02 );
      m *= mix( .45, 1., bars );
      m *= mix( .62, 1.1, smoothstep( -1., 1., q.y ) ); // сверху небо светлее
    }
    c += uCol[ i ].rgb * m;
  }
  gl_FragColor = vec4( c * uI, 1. );
}`;
const quadVS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0., 1. ); }';

/** shed — отпустить глубину готовой комнаты: в неё больше не рисуют, а весит она треть. Набор комнат: make(place) → текстура; mix(a, b, t) — в общую текстуру scene.environment. */
/** eight — без полуплавающих целей: свет делим на range и храним в sRGB, а материалы умножают обратно (scene.environmentIntensity). */
export function createRooms(renderer, shed = (rt) => rt, { eight = false, range = 1 } = {}) {
  let pm = null; const store = new Map(), kind = eight ? { type: THREE.UnsignedByteType, colorSpace: THREE.SRGBColorSpace } : { type: THREE.HalfFloatType };
  const born = () => { const g = new THREE.PMREMGenerator(renderer); if (eight) { const f = g._allocateTargets; g._allocateTargets = () => { const rt = f.call(g); for (const t of [rt, g._pingPongRenderTarget]) Object.assign(t.texture, kind); return rt; }; } return g; };
  const U = { uTop: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uBot: { value: new THREE.Color() }, uI: { value: 1 },
    uDir: { value: [] }, uBox: { value: [] }, uCol: { value: [] } };
  for (let i = 0; i < MAX_BOX; i++) { U.uDir.value.push(new THREE.Vector3(0, 1, 0)); U.uBox.value.push(new THREE.Vector4(1, 1, .2, 0)); U.uCol.value.push(new THREE.Vector4()); }
  const room = new THREE.Scene(); room.add(new THREE.Mesh(new THREE.SphereGeometry(5, 48, 32), new THREE.ShaderMaterial({ name: 'room', uniforms: U, vertexShader: roomVS, fragmentShader: roomFS, side: THREE.BackSide, depthTest: false, depthWrite: false, toneMapped: false })));
  room.background = new THREE.Color(0);
  const W = 3 * Math.max(SIZE, 112), H = 4 * SIZE;
  const now = new THREE.WebGLRenderTarget(W, H, { ...kind, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false });
  now.texture.mapping = THREE.CubeUVReflectionMapping; now.texture.name = 'room.now';
  const mixMat = new THREE.ShaderMaterial({ name: 'room.mix', uniforms: { a: { value: null }, b: { value: null }, t: { value: 0 } }, vertexShader: quadVS, depthTest: false, depthWrite: false, toneMapped: false,
    fragmentShader: 'varying vec2 vUv; uniform sampler2D a, b; uniform float t; void main() { gl_FragColor = mix( texture2D( a, vUv ), texture2D( b, vUv ), t ); }' });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mixMat), qs = new THREE.Scene(), qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; qs.add(quad);
  const col = new THREE.Color(), zero = new THREE.Vector3(), paper = new THREE.MeshBasicMaterial({ name: 'PMREM.Background', side: THREE.BackSide, depthWrite: false, depthTest: false }); let line = Promise.resolve();   // paper — двойник фона PMREM: программа у них одна
  function light(place) {
    const e = place.env; U.uTop.value.setRGB(...e.top); U.uMid.value.setRGB(...e.mid); U.uBot.value.setRGB(...e.bot); U.uI.value = e.i / range;
    for (let i = 0; i < MAX_BOX; i++) {
      const b = e.boxes[i]; if (!b) { U.uCol.value[i].set(0, 0, 0, 0); continue; }
      dirOf(b.az, b.el, U.uDir.value[i]); U.uBox.value[i].set(1 / Math.tan(rad(b.hw)), 1 / Math.tan(rad(b.hh)), b.soft, b.panes); col.set(b.color); col.r += (1 - col.r) * WHITEN; col.g += (1 - col.g) * WHITEN; col.b += (1 - col.b) * WHITEN; U.uCol.value[i].set(col.r * b.i / range, col.g * b.i / range, col.b * b.i / range, 1);
    }
  }
  const put = (id, made) => { const old = store.get(id); if (old) old.dispose(); const rt = shed(made); rt.texture.name = 'room.' + id; store.set(id, rt); return rt.texture; };
  /** Шаги fromScene из three r185 по одному. Между ними кадр рисует кто угодно, поэтому цель и очистку каждый раз возвращаем. */
  async function build(id, place, turn) {
    if (store.has(id)) return store.get(id).texture; pm ||= born(); const step = (f) => { const t = renderer.getRenderTarget(), a = renderer.autoClear; renderer.autoClear = false; f(); renderer.autoClear = a; renderer.setRenderTarget(t); };
    pm._setSize(SIZE); const rt = pm._allocateTargets(); rt.depthBuffer = true; await turn(); light(place); step(() => pm._sceneToCubeUV(room, .1, 20, rt, zero));
    for (let i = 1; i < pm._lodMeshes.length; i++) { await turn(); if (renderer.getContext().isContextLost()) return null; step(() => pm._applyGGXFilter(rt, i - 1, i)); }
    rt.scissorTest = false; rt.viewport.set(0, 0, rt.width, rt.height); rt.scissor.set(0, 0, rt.width, rt.height); return put(id, rt);
  }
  const rooms = {
    texture: now.texture, size: SIZE,
    /** Программы комнаты — драйверу заранее, пока едут файлы: список коротких дел. Своё размытие PMREM заводит только в работе, поэтому просим его сами. */
    kicks: () => [() => renderer.compile(room, qc), () => renderer.compile(qs, qc), () => { pm ||= born(); pm._setSize(SIZE); pm._allocateTargets(); renderer.compile(new THREE.Mesh(pm._lodMeshes[1].geometry, pm._ggxMaterial), qc); }, () => renderer.compile(new THREE.Mesh(new THREE.BoxGeometry(), paper), qc)],   // сетки — настоящие: по их полям three выбирает программу
    make(id, place) { light(place); pm ||= born(); return put(id, pm.fromScene(room, 0, .1, 20, { size: SIZE })); },
    /** То же самое порциями: шесть граней, потом размытие по уровню за раз. Комнаты идут по одной — фонари у них общие. */
    grow(id, place, turn) { return (line = line.then(() => build(id, place, turn), () => build(id, place, turn))); },
    has: (id) => store.has(id),
    /** Готовая комната одного места — без смешивания. */
    of: (id) => store.get(id)?.texture || null,
    /** Оставить только эти комнаты: остальные соберутся, когда туда соберутся идти. */
    keep(ids) { for (const [id, rt] of store) if (!ids.includes(id)) { rt.dispose(); store.delete(id); } },
    /** После потери контекста содержимое комнат пропадает — собрать заново. */
    drop() { store.clear(); pm = null; },
    mix(a, b, t) {
      const A = store.get(a), B = store.get(b); if (!B) return; mixMat.uniforms.a.value = (A || B).texture; mixMat.uniforms.b.value = B.texture; mixMat.uniforms.t.value = t;
      const old = renderer.getRenderTarget(), ac = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(now); renderer.render(qs, qc); renderer.setRenderTarget(old); renderer.autoClear = ac;
    },
  };
  return rooms;
}
