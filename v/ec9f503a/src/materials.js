// materials.js — ткани, отделка, декор и предметы. Шейдер тканей — shaders/fabric.js, всего остального — shaders/accent.js;
// здесь числа каждой ткани и предмета, карты и образцы для лотка (снимки настоящего материала: лист assets/thumbs.webp печёт lab/bake.mjs).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FABRICS, DESIGNER_FABRICS, TRIMS, DECOR, byId } from './data.js';
import { paintPrint, paintTile } from './atelier-print.js';
import { log, lerp, smooth } from './util.js';
import { file } from './load.js';
import { FAM, FRAG, VERT_PARS, VERT_MAIN, CUT, createDetail } from './shaders/fabric.js';
import { FRAG_WORN } from './shaders/worn.js';
import { KIND, ACC_FRAG, ACC_VERT_PARS, ACC_VERT_MAIN } from './shaders/accent.js';
import { skirtSample, swirlSample, fanSample } from './shaders/swatch.js';
import { boltSample, BOLT } from './shaders/bolt.js';
import { GRADE_GLSL } from './shaders/post.js';

/** Характер семейств. k: [шероховатость блика, вытянутость вдоль нити, сила блика, отлив/плотность слоя];
 *  k2: [сборка, помятость, частота плетения 1/м, рельеф плетения]; lin — изнанка: доля своего цвета. */
const LOOK = {
  satin:   { k: [.25, 3.6, 1.0, 1.0],  k2: [.50, .22, 40, .03], lin: .60 },
  velvet:  { k: [.90, 1.0, 1.0, 0],    k2: [.42, .05, 60, .05], lin: .60 },
  chiffon: { k: [.55, 1.0, 1.0, .52],  k2: [.55, .14, 66, .10], lin: 1 },
  cotton:  { k: [.90, 1.0, 1.0, 0],    k2: [.48, .16, 44, .26], lin: 1 },
  brocade: { k: [.40, 1.0, 1.0, 0],    k2: [.28, .06, 40, .10], lin: .5 },
  sequin:  { k: [.20, 1.0, 1.0, 0],    k2: [.22, .05, 60, 0],   lin: .38 },
};
/** Отделка, декор, инструменты: вид, p — [шероховатость, отражение в лоб, мягкость полутени, просвет], relief — рельеф из картинки, obj — частота рисунка 1/м,
    lev — уровни рисунка [тень, свет, сетка тает]: картинки разной светлоты дают нить одного тона. */
const STUFF = {
  lace:    { kind: 'lace',    p: [.52, .05, .22, .30], relief: 1.5 },  flora: { kind: 'lace', p: [.52, .05, .22, .30], relief: 1.5, lev: [.32, .95, 0] },  applique: { kind: 'lace', p: [.50, .05, .24, .24], relief: 2.7, lev: [.10, .68, 1] },
  braid: { kind: 'braid',   p: [.34, .6, .05, 0],    relief: 1.8 },
  feather: { kind: 'feather', p: [.90, .03, .50, .45], relief: .7 },   pearl: { kind: 'pearl',   p: [.31, .09, .10, .06] },
  gem:     { kind: 'gem',     p: [.06, .17, 0, 0] },                   gold:  { kind: 'metal',   p: [.24, .9, 0, 0] },
  silk:    { kind: 'silk',    p: [.38, .07, .06, .06] },                petal: { kind: 'petal',   p: [.62, .04, .30, .32], relief: .6 },
  wing:    { kind: 'wing',    p: [.42, .05, .35, .55], relief: .4 },
  wood:    { kind: 'wood',    p: [.46, .045, .04, 0], obj: 7,  color: '#a8703f' },  brass: { kind: 'metal', p: [.25, .9, 0, 0], color: '#e4b45c' },  steel: { kind: 'metal', p: [.22, .9, 0, 0], color: '#cdd4dc' },
  paper:   { kind: 'matte',   p: [.92, .03, .14, .10], obj: 60, color: '#f4e9d6' }, chalk: { kind: 'matte', p: [1, .02, .20, .05], obj: 90, color: '#f7f8ff' }, leather: { kind: 'matte', p: [.55, .05, .04, 0], obj: 45, color: '#6b3f2e' },
  velvet:  { kind: 'petal',   p: [.95, .02, .10, 0], color: '#a12a4a' }, enamel: { kind: 'enamel', p: [.20, .055, .06, 0], color: '#f3e7d2' },
};
/** Декор: из чего сделан и цвет, если игрок ещё не выбрал. */
const DECOR_LOOK = { bow_silk: ['silk', '#d4567d'], bow_long: ['silk', '#d4567d'], rose_silk: ['petal', '#e4879f'], peony: ['petal', '#f0a5b6'], gem_drop: ['gem', '#e0457c'], pearl_cluster: ['pearl', '#fdf4e6'], butterfly: ['wing', '#8fb2ee'], brooch_star: ['gold', '#f0c566'] };
const SPARE = { high: 24e6, mid: 16e6, low: 11e6 };   // байт: столько рисунков держим на видеокарте про запас, пока открыт лоток; остальные заедут, когда их наденут
const DOT = 'UklGRhwAAABXRUJQVlA4TBAAAAAvAAAAEAdQsiJXJgIR0f8A';   // webp в одну точку: цвет 200, 100, 50 при альфе 0
const THUMB = 192, THUMB_BACK = { color: '#5b2742', color2: '#a65d80' };   // px клетки; подложка отделки и декора — сливовый бархат, как в ювелирном лотке

/** Подпись образца — числа вещи и текст шейдеров: сошлась с подписью на листе assets/thumbs.webp — снимок ещё похож на вещь. Сторож — test/look.test.mjs, переснять — node lab/bake.mjs. */
const hash = (s, h = 2166136261) => { for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }, TEXT = hash(FRAG + VERT_MAIN + ACC_FRAG + GRADE_GLSL);
export const sign = (id) => { const f = byId(FABRICS, id), t = byId(TRIMS, id), d = byId(DECOR, id); return hash(JSON.stringify(f ? [f.family, f.color, f.color2, f.map, f.tile, f.lining, LOOK[f.family]] : t ? [t.art, t.color, t.width, t.repeat, STUFF] : [d.size, d.tint, DECOR_LOOK[id], STUFF]), TEXT); };

export async function createMaterials(stage) {
  const { renderer } = stage, detail = stage.detail || createDetail(renderer); if (stage.turn) await detail.grow(stage.turn); else detail.draw(); stage.restore.push(detail.draw);
  const num = { high: 2, mid: 1, low: 0 }, Q = { value: num[stage.q.tier] }; stage.onTier((t) => { Q.value = num[t]; });
  const shared = { tWeave: { value: detail.weave }, tCrease: { value: detail.crease }, tNoise: { value: detail.noise }, uTime: stage.time, uWind: stage.wind, uQ: Q, uForm: stage.form };

  // ───────────── карты ─────────────
  const reader = (o) => { const l = new THREE.ImageBitmapLoader(); l.setOptions({ premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...o }); return l; };
  // Safari: createImageBitmap обнуляет краску там, где альфа 0, а у ткани альфа — «где металл»: платье выходит чёрным. Проверяем один раз на точке DOT; не прошла — картинки читает обычный Image
  const honest = (async () => { try {
    const b = await createImageBitmap(new Blob([Uint8Array.from(atob(DOT), (c) => c.charCodeAt(0))], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), gl = renderer.getContext(), t = gl.createTexture(), f = gl.createFramebuffer(), p = gl.createBuffer(), d = new Uint8Array(4); if (gl.isContextLost()) return true;
    renderer.resetState(); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, b); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, p); gl.bufferData(gl.PIXEL_PACK_BUFFER, 4, gl.STREAM_READ); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.deleteFramebuffer(f); gl.deleteTexture(t); renderer.resetState(); await stage.prover.idle(); if (gl.isContextLost()) return true;   // ответ ждём, не останавливая страницу
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, p); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, d); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.deleteBuffer(p); return d[0] > 100; } catch { return false; } })();
  const picture = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(url); const src = URL.createObjectURL(await r.blob()), img = new Image(); img.src = src; try { await img.decode(); } finally { URL.revokeObjectURL(src); } return img; };
  honest.then((ok) => ok || log('event', 'art.image', 'createImageBitmap теряет краску под нулевой альфой'));
  const load = { fabrics: reader({}), trims: reader({ imageOrientation: 'flipY' }) };   // у ткани v растёт вниз по нити, у отделки — вверх, к пришивному краю: так обе картинки стоят на платье, как нарисованы
  const px = (r, g, b, a = 255, srgb = true) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  const WHITE = px(255, 255, 255), FLAT = px(128, 128, 255, 255, false), maps = new Map();
  /** Плитка с печатного стола. Канал A в шейдере — металл, не прозрачность.
   *  У золотой нити (#ffc449) G−B = 123, у всех остальных красок ≤ 66. На границах оставляем полутон. */
  function designerMap(f, name) {
    const n = f.family === 'cotton' ? 256 : 384, canvas = document.createElement('canvas');
    canvas.width = canvas.height = n;
    const g = canvas.getContext('2d', { willReadFrequently: true });
    paintTile(canvas, f.id);
    const rgba = g.getImageData(0, 0, n, n).data;
    for (let i = 3; i < rgba.length; i += 4) rgba[i] = (rgba[i - 2] - rgba[i - 1] - 68) * 5;
    const t = new THREE.DataTexture(new Uint8Array(rgba.buffer), n, n);
    t.name = name; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.generateMipmaps = true; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; t.needsUpdate = true;
    return { dir: 'fabrics', value: t, size: { value: new THREE.Vector3(1 / n, 1 / n, 0) }, ready: Promise.resolve() };
  }
  /** Карта рисунка: объект { value } живёт в uniform'ах сразу, картинка подставляется, когда придёт. */
  function art(dir, name, stub) {
    const k = dir + '/' + name, was = maps.get(k); if (was) { maps.delete(k); maps.set(k, was); return was; }   // порядок в maps — от давних к недавним
    const designer = dir === 'fabrics' && byId(DESIGNER_FABRICS, name);
    if (designer) { const o = designerMap(designer, k); maps.set(k, o); return o; }
    const o = { dir, value: stub || WHITE, size: { value: new THREE.Vector3(1 / 1024, 1 / 1024, 0) }, ready: null };
    const url = new URL(`../../../a/76346ee8/${k}.webp`, import.meta.url).href; o.ready = honest.then((ok) => (ok ? load[dir].loadAsync(url) : picture(url))).then((img) => { const t = new THREE.Texture(img); t.flipY = dir === 'trims' && img.tagName === 'IMG';   // битмап уже перевёрнут при чтении
       t.wrapS = t.wrapT = THREE.RepeatWrapping; if (dir === 'trims') t.wrapT = THREE.ClampToEdgeWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.name = k; t.needsUpdate = true; o.value = t; o.size.value.set(1 / img.width, 1 / img.height, 0); if (!stage.lost && idle().reduce((s, x) => s + bytes(x), bytes(o)) <= SPARE[stage.q.tier]) renderer.initTexture(t); }).catch(() => log('event', 'map.missing', k)); maps.set(k, o); return o;
  }
  const gltf = new GLTFLoader(), models = new Map();
  /** Модель предмета и её карты: материал берёт рисунок из того же GLB, что ставит на платье «Платье» (файл — из кэша браузера). */
  function model(id) {
    if (models.has(id)) return models.get(id); const o = { scene: null, map: { value: WHITE }, nrm: { value: FLAT }, size: { value: new THREE.Vector3(1, 1, 0) }, ready: null }; models.set(id, o);
    o.ready = gltf.loadAsync(new URL(`../../../a/76346ee8/props/${id}.glb`, import.meta.url).href).then((g) => { o.scene = g.scene; g.scene.traverse((m) => { const s = m.isMesh && m.material; if (!s) return; if (s.map && o.map.value === WHITE) { o.map.value = s.map; if (!stage.lost) renderer.initTexture(s.map); } if (s.normalMap && o.nrm.value === FLAT) { o.nrm.value = s.normalMap; o.size.value.z = 1; } }); }).catch(() => log('event', 'model.missing', id)); return o;
  }

  /** Лоток открыт — рисунки его тканей по одному заезжают на видеокарту, чтобы выбор пальцем не дёргал кадр. */
  const line = []; let hauling = false;
  function wake(id) {
    const f = byId(FABRICS, id), t = byId(TRIMS, id), k = f?.map ? 'fabrics/' + f.map : t?.art ? 'trims/' + t.art : null, o = k && maps.get(k); if (!o || line.includes(o) || !stage.sceneId) return; if (busy) { busy.then(() => wake(id)); return; } line.push(o); if (hauling) return; hauling = true;
    (async () => { while (line.length) { const m = line[0]; await m.ready; await new Promise((r) => requestAnimationFrame(r)); await stage.lull(); if (!stage.lost && room(m)) renderer.initTexture(m.value); line.shift(); } hauling = false; })();
  }
  const bytes = (o) => { const i = o.value.image; return i && i.width > 1 ? i.width * i.height * 16 / 3 : 0; };   // rgba и мип-уровни
  /** Рисунки, что лежат на видеокарте без дела, от давних к недавним. */
  const idle = () => { const live = worn(), out = []; for (const o of maps.values()) if (!live.has(o.value) && bytes(o) && renderer.properties.get(o.value).__webglInit) out.push(o); return out; };
  /** Есть ли место ещё одному рисунку про запас. Открыли отделку — место уступают ткани, и наоборот. */
  function room(m) { const q = idle(); if (!bytes(m) || q.includes(m)) return false; let over = q.reduce((s, o) => s + bytes(o), bytes(m)) - SPARE[stage.q.tier]; for (const o of q) if (over > 0 && o.dir !== m.dir) { over -= bytes(o); o.value.dispose(); } return over <= 0; }
  /** Надели новую ткань: лишний запас уходит, начиная с давних. */
  function spare() { const q = idle(); let sum = q.reduce((s, o) => s + bytes(o), 0); while (q.length && sum > SPARE[stage.q.tier]) { const o = q.shift(); sum -= bytes(o); o.value.dispose(); } }
  /** Рисунки, которых сейчас нет на сцене, уходят с видеокарты; сами картинки остаются в памяти и вернутся при первом показе. */
  function release() { for (const o of idle()) o.value.dispose(); }
  function worn() { const live = new Set(); stage.scene.traverse((o) => { const m = o.material, u = m && !Array.isArray(m) && (m.userData.u?.uniforms || m.userData.uniforms); if (u) { u.tArt && live.add(u.tArt.value); u.tMap && live.add(u.tMap.value); } }); return live; }

  // Программа нового материала уходит драйверу сразу, вместе с теневой: к первому показу текст уже собран.
  const swatch = new THREE.Mesh(swirlSample({ size: .5, n: 4 })); swatch.castShadow = true;
  let hush = false;   // образцы для прогрева программы не торопят: их по одной возьмёт проба
  function early(mat) { if (hush) return mat; swatch.material = mat; swatch.customDepthMaterial = mat.userData.depth; stage.early?.(swatch); return mat; }

  // ───────────── ткань ─────────────
  const C = (c) => new THREE.Color(c), white = C('#fff'), tint = (c, k) => C(c).lerp(white, k);
  /** Карта тени и контакта: прячет то же, что спрятала волна; шифон отбрасывает неполную тень. */
  function depthOf(U, fam) {
    const d = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); d.name = 'fabric.depth'; d.defaultAttributeValues = { uv1: [.5, .5], uv: [0, 0] };
    d.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uWave: U.uWave, uRaw: U.uRaw, tNoise: U.tNoise }); s.vertexShader = '#ifndef USE_UV1\nattribute vec2 uv1;\n#endif\nvarying vec2 vP; varying vec2 vM;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = uv1; vM = uv;'); s.fragmentShader = 'varying vec2 vP; varying vec2 vM;\n' + CUT + s.fragmentShader.replace('void main() {', `void main() { if ( waveCut( vP, vM ) > 0. ) discard;${fam === 'chiffon' ? ' if ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( .06711056, .00583715 ) ) ) ) < .42 ) discard;' : ''}`); };
    d.customProgramCacheKey = () => 'fabric.depth.' + (fam === 'chiffon' ? 'thin' : 'solid'); return d;
  }
  // У ткани с рисунком второй цвет в таблице — цвет мотива. Отлив ворса и тонкий слой шифона берём от самого полотна, иначе синий бархат ловит золото, а кремовый шифон розовеет.
  const hsl = {}, pile = (c) => { c.getHSL(hsl, THREE.SRGBColorSpace); return new THREE.Color().setHSL(hsl.h, hsl.s, .58, THREE.SRGBColorSpace); };
  function cloth(family, { color, color2, map = null, pic = null, tile = 1, name = '', lining = null, thread = null, k = null }) {
    const L = LOOK[family], a = C(color), thin = family === 'chiffon', own = family === 'cotton' || family === 'brocade', drawn = !!(map || pic), hasArt = own || drawn, b = drawn && thin ? a.clone().lerp(white, .6) : drawn && family === 'velvet' ? pile(a) : C(color2);   // own — рисунок читают все ткани семейства; у остальных он в отдельной программе, гладкая ткань за него не платит
    const mat = new THREE.MeshStandardMaterial({ color: a, side: thin ? THREE.FrontSide : THREE.DoubleSide, transparent: thin, depthWrite: !thin, roughness: 1 }); mat.name = 'fabric:' + name;
    if (map && !busy) spare();
    if (drawn) mat.color.copy(family === 'brocade' ? a : white);   // краску целиком несёт картинка, цвет материала её только подкрашивает
    const U = { uWave: { value: new THREE.Vector4(2, .02, 1, 0) }, uRaw: { value: 0 }, uSweep: { value: new THREE.Vector4(0, 0, 0, 0) }, uC2: { value: b }, uLin: { value: lining ? C(lining) : a.clone().multiplyScalar(L.lin).lerp(b, .06) }, uK: { value: new THREE.Vector4(...(k || L.k)) }, uK2: { value: new THREE.Vector4(...L.k2) }, uTile: { value: tile }, uLay: { value: new THREE.Vector4(0, 0, 1, 0) }, uThread: { value: thread ? C(thread) : a.clone().lerp(white, .30) }, uFade: { value: 0 }, ...shared }; let worn = false;   // worn — рисует ветхая программа (shaders/worn.js)
    if (hasArt) U.tArt = pic || (map ? art('fabrics', map, px(...a.clone().convertLinearToSRGB().toArray().map((x) => Math.round(x * 255)), family === 'brocade' ? 90 : 0)) : { value: px(255, 255, 255, 0) });
    const wire = (m, side) => {
      m.defines = { ...m.defines, FAM: FAM[family], ...(hasArt ? { HAS_ART: '' } : {}) }; m.defaultAttributeValues = { uv1: [.5, .5], aux: [0, 1, 1, 0], tangent: [0, 0, 0, 1] };
      m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); s.vertexShader = VERT_PARS + s.vertexShader.replace('#include <normal_vertex>', '#include <normal_vertex>\n' + VERT_MAIN); s.fragmentShader = worn ? FRAG_WORN : FRAG; }; m.customProgramCacheKey = () => 'fabric.' + family + (drawn && !own ? '.art' : '') + side + (worn ? '.worn' : '');
    };
    wire(mat, '');
    if (thin) { // шифон: дальняя сторона, затем одна глубина ближних складок (иначе в нахлёсте слои спорят и дают зубцы), потом лицо; в отражении хватает одного лица.
      // Сетка у всех трёх проходов одна и та же: с прореженной дальней стороной треугольники у сгиба не сходятся, и по складке идёт гребёнка дыр
      const back = new THREE.MeshStandardMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, roughness: 1 }); back.color = mat.color; back.name = mat.name + ':back'; wire(back, '.back'); mat.shadowSide = THREE.DoubleSide; mat.userData.back = back;
      const near = depthOf(U, 'solid'); near.side = THREE.FrontSide; near.colorWrite = false; near.polygonOffset = true; near.polygonOffsetFactor = near.polygonOffsetUnits = 1; near.name = mat.name + ':near'; mat.userData.near = near;
      mat.onBeforeRender = (r, scene, camera, geometry, object, group) => { if (camera.name === 'mirror') return; const S = scene.isScene ? scene : null; back.opacity = mat.opacity; r.renderBufferDirect(camera, S, geometry, back, object, group); r.renderBufferDirect(camera, S, geometry, near, object, group); };
    }
    /** Ручки ткани (PLAN.md): wave — Vector4(край, мягкость, сторона, свечение); raw — 1 сколото … 0 сшито, на пути волна с бликом бежит сверху вниз;
     *  sweep — Vector4(где по v, ширина, сила): отдельный проход блика, ничего не прячет; wind — порыв 0..1 (общий на сцену);
     *  fade — ветхость, 1 … 0: старое платье; на пути к нулю цвета оживают сверху вниз по uv1.y. При нуле рисует прежняя программа, до последнего бита та же;
     *  lay — раскладка, Vector4(dx, dy, cos, sin), м: рисунок, нить, ворс и направление блеска читаются в точке R·uv + d. Из сантиметров выкройки её считает M.lay. */
    mat.userData.u = { wave: U.uWave.value, sweep: U.uSweep.value, lay: U.uLay.value, get raw() { return U.uRaw.value; }, set raw(v) { U.uRaw.value = v; }, get fade() { return U.uFade.value; }, set fade(v) { U.uFade.value = v = Math.min(1, Math.max(0, v)); if (v > 0 !== worn) age(v > 0); }, get wind() { return stage.wind.value; }, set wind(v) { stage.wind.value = v; }, uniforms: U };
    mat.userData.depth = depthOf(U, family); mat.userData.family = family; return early(mat);
    /** Сменить программу. Новая ткань — сразу: до первого показа её ждёт сцена. Та, что уже на виду, носит прежнюю, пока ветхая собирается в фоне. */
    function age(on) { const o = on && stage.met(mat) ? ripe(family, drawn) : null; if (o && !o.ready) { o.wait.then(() => { if (U.uFade.value > 0 && !worn) turn(true); }); return; } turn(on); }
    function turn(on) { worn = on; mat.needsUpdate = true; if (mat.userData.back) mat.userData.back.needsUpdate = true; if (on) early(mat); }
  }
  /** Ветхие программы собираются, только когда впереди старое платье: по одной на семейство, гладкое и с рисунком. Образец держит программу живой. */
  const oldies = new Map(); stage.restore.push(() => oldies.clear());
  function ripe(family, drawn) {
    const k = family + (drawn ? '.art' : ''); let o = oldies.get(k); if (o) return o; const m = cloth(family, { color: '#8a6a5a', color2: '#c9a78f', name: 'worn.' + k, pic: drawn ? dot : null }), mesh = new THREE.Mesh(patch, m); m.userData.u.fade = 1; mesh.castShadow = mesh.receiveShadow = true; mesh.customDepthMaterial = m.userData.depth;
    oldies.set(k, o = { mesh, ready: false, wait: null }); o.wait = stage.prove(mesh).then(() => { o.ready = true; }); return o;
  }

  // ───────────── отделка, декор, предметы ─────────────
  /** name — строка STUFF; pic — { value, size } карта; from — модель с картами; size — м, для рисунка граней. */
  function stuff(name, { color, color2, pic = null, from = null, size = .05 } = {}) {
    const S = STUFF[name], c = C(color || S.color || '#ffffff'), veil = S.kind === 'lace' || S.kind === 'feather' || S.kind === 'braid';
    const mat = new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide, roughness: 1 }); mat.name = 'stuff:' + name; if (veil) mat.alphaToCoverage = true;
    const U = { uKind: { value: KIND[S.kind] }, uC2: { value: color2 ? C(color2) : tint(c, .62) }, uP: { value: new THREE.Vector4(...S.p) }, uRelief: { value: S.relief || 0 }, uObj: { value: S.obj || 1 / size }, uLev: { value: new THREE.Vector3(...(S.lev || [.38, .97, 0])) }, tMap: from ? from.map : pic || { value: WHITE }, tNrm: from ? from.nrm : { value: FLAT }, uMapPx: from ? from.size : pic ? pic.size : { value: new THREE.Vector3(1, 1, 0) }, tNoise: shared.tNoise, uTime: shared.uTime, uQ: Q };
    mat.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); s.vertexShader = ACC_VERT_PARS + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>' + ACC_VERT_MAIN); s.fragmentShader = ACC_FRAG; }; mat.customProgramCacheKey = () => 'stuff'; mat.userData.uniforms = U;
    if (veil) { const d = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, alphaTest: S.lev?.[2] ? .75 : .4 }); d.map = pic.value; pic.ready?.then(() => { d.map = pic.value; }); mat.userData.depth = d; }
    // fade — та же ручка, что у тканей: кружево, пух и жемчуг старого платья пожелтели целиком, без волны; программа не меняется
    let old = 0; const was = new THREE.Color(); mat.userData.u = { get fade() { return old; }, set fade(v) { v = Math.min(1, Math.max(0, v)); if (v === old) return; if (!old) was.copy(mat.color); old = v; mat.color.copy(was); if (v) mat.color.multiply(tea.setRGB(1 - v * .16, 1 - v * .28, 1 - v * .50)); } };
    return early(mat);
  }
  const GOLD = C('#d9a845'), tea = new THREE.Color();

  const M = {
    fabric(id) { const f = byId(FABRICS, id) || FABRICS[0]; return cloth(f.family, { ...f, name: f.id }); },
    /** Отделка. uv ленты: x — в повторах рисунка (метры / repeat), y — 1 у пришивного края, 0 у свободного. */
    trim(id, { color, fabric } = {}) {
      const t = byId(TRIMS, id) || TRIMS[0], c = color || t.color; if (t.id === 'ruffle_self') return M.fabric(fabric || 'satin_ivory');
      if (t.id === 'ribbon_satin') return cloth('satin', { color: c, color2: tint(c, .66), name: 'ribbon' }); if (!t.art) return stuff('pearl', { color: c, size: t.width });   // без картинки — жемчуг: нить и гирлянды
      if (t.id === 'braid_gold') { const g = C(c); return stuff('braid', { color: c, color2: new THREE.Color(g.r / GOLD.r, g.g / GOLD.g, g.b / GOLD.b), pic: art('trims', t.art, WHITE) }); }
      return stuff({ feather_soft: 'feather', lace_flora: 'flora', applique_rose: 'applique' }[t.id] || 'lace', { color: c, pic: art('trims', t.art, WHITE) });
    },
    /** Декор: рисунок и рельеф берутся из assets/props/<id>.glb, поэтому материал можно вешать прямо на сетку модели. */
    decor(id, { color } = {}) { const d = byId(DECOR, id) || DECOR[0], [what, own] = DECOR_LOOK[d.id] || ['silk', '#ffffff']; return stuff(what, { color: d.tint && color ? color : own, from: model(d.id), size: d.size }); },
    /** Разобранная модель предмета: { ready, scene }. «Платье» берёт её же — один GLB разбирается один раз. */
    model,
    /** Инструменты: wood, brass, steel, paper, chalk, leather; сверх плана — velvet, enamel, gold, gem, pearl. */
    prop(name, { color } = {}) { return stuff(STUFF[name] ? name : 'wood', { color }); },
    /** Образец для лотка; если он ещё не приехал, холст дорисуется сам. thumbsReady() — всё, что просили, готово. bake() — снять все заново: { page, sheet } для lab/bake.mjs. */
    strip, thumb, thumbsReady: () => develop(), bake, release,
    /** Картинки и модели вещей. old — ткани выйдут ветхими: заодно собрать их программы, иначе платье первые мгновения ждёт драйвер. */
    async preload(ids = [], { old = false } = {}) { await Promise.all([...ids.map(files), ...(old ? ids.map((id) => byId(FABRICS, id)).filter(Boolean).map((f) => ripe(f.family, !!f.map).wait) : [])]); },
    /** Раскладка выкройки → ручка lay. at — [x, y, r] из dress.layout: где метка детали легла относительно главного мотива (см), r = 1 — по косой; пусто — мотив ровно под меткой.
     *  Одна формула для стола и для платья: что под бумагой, то и на фигуре. У гладкой ткани мотива нет — работает только сдвиг и поворот. */
    lay(mat, at) {
      const u = mat?.userData.u; if (!u?.lay) return mat; const [x = 0, y = 0, r = 0] = at || [], c = u.uniforms.tArt ? u.uniforms.uTile.value / 2 : 0, a = r * Math.PI / 4; u.lay.set(c + x / 100, c + y / 100, Math.cos(a), Math.sin(a)); return mat;
    },
    cloth, stuff, skirtSample, swirlSample,
  };
  const files = (id) => { const f = byId(FABRICS, id), t = byId(TRIMS, id); return f ? (f.map ? art('fabrics', f.map).ready : null) : t ? (t.art ? art('trims', t.art).ready : null) : byId(DECOR, id) ? model(id).ready : null; };

  // ───────────── образцы для лотка ─────────────
  // Снимки настоящего материала лежат готовым листом: assets/thumbs.webp и подписи к нему. Подпись — числа вещи и текст шейдеров; изменили ткань или свет — не сошлась, и образец снимается заново прямо в игре.
  // Холсты держит процессор: интерфейс читает их цвета, а чтение с видеокарты каждый раз останавливало бы кадр.
  const shelf = new Map(), ink = { willReadFrequently: true }; let studio = null, busy = null, sheet = null, sheetAt = null; const wait = [];
  /** Лист образцов: один файл на все вещи. Нет его — каждый образец снимается вживую. */
  const loadSheet = () => (sheetAt ||= (async () => { try { const [b, j] = await Promise.all([file('thumbs.webp'), file('thumbs.json')]); if (b && j) sheet = { ...JSON.parse(await j.text()), img: await createImageBitmap(b) }; } catch (e) { sheet = null; } if (!sheet) log('event', 'thumbs.missing'); else { const old = Object.keys(sheet.ids).filter((id) => sheet.ids[id][1] !== sign(id)); if (old.length) log('event', 'thumbs.stale', old.join(' ')); } })());
  const baked = (id) => { const q = sheet?.ids[id]; return q && q[1] === sign(id) ? q : null; };
  function print(c, id) {
    const g = c.getContext('2d', ink), q = baked(id), t = shelf.get(id); if (!q && !t?.img) return false; g.imageSmoothingQuality = 'high'; g.clearRect(0, 0, c.width, c.height);
    if (q) g.drawImage(sheet.img, q[0] % sheet.cols * sheet.size, Math.floor(q[0] / sheet.cols) * sheet.size, sheet.size, sheet.size, 0, 0, c.width, c.height); else g.drawImage(t.img, 0, 0, c.width, c.height); if (c.tint) redye(g, c, byId(TRIMS, id)?.color || DECOR_LOOK[id]?.[1], c.tint); return true;
  }
  /** Тот же образец другого цвета: предмет ложится на платье цветом к ткани — и в лотке он уже такой. Тень и блик свои: яркость точки — от прежнего цвета, краска — новая; тёмный бархат под предметом не трогаем. У светлой краски блики прижаты, иначе складки выгорают. */
  function redye(g, c, from, to) {
    const rgb = (x) => [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16)), a = rgb(from), b = rgb(to), n = a[0] * a[0] + a[1] * a[1] + a[2] * a[2], soft = 1 - .55 * (b[0] * .3 + b[1] * .59 + b[2] * .11) / 255, d = g.getImageData(0, 0, c.width, c.height), p = d.data;
    for (let i = 0; i < p.length; i += 4) {
      const s = (p[i] * a[0] + p[i + 1] * a[1] + p[i + 2] * a[2]) / n, t = Math.min(1, (s - .44) / .20); if (t <= 0) continue; const m = t * t * (3 - 2 * t), q = s < .8 ? s : .8 + (s - .8) * soft;
      for (let k = 0; k < 3; k++) { const v = p[i + k]; p[i + k] = v + (q * b[k] + (v - s * a[k]) * .5 - v) * m; }
    }
    g.putImageData(d, 0, 0);
  }
  function thumb(id, size = 96, tint = null) {
    const c = document.createElement('canvas'); c.width = c.height = size; if (tint && tint !== (byId(TRIMS, id)?.color || DECOR_LOOK[id]?.[1])) c.tint = tint; wake(id);
    if (byId(DESIGNER_FABRICS, id)) return paintPrint(c, id);
    if (print(c, id)) return c;
    const f = byId(FABRICS, id), g = c.getContext('2d', ink), l = g.createLinearGradient(0, 0, size, size * .5); for (let i = 0; i <= 4; i++) l.addColorStop(i / 4, i % 2 ? (f ? f.color2 : THUMB_BACK.color2) : f ? f.color : THUMB_BACK.color); g.fillStyle = l; g.fillRect(0, 0, size, size); order(id).push(c); develop(); return c;
  }
  const order = (id) => { let t = shelf.get(id); if (!t) shelf.set(id, t = { img: null, want: [] }); if (!t.img && !wait.includes(id)) wait.push(id); return t.want; };
  /** Проявить всё, что ждёт: с листа — сразу; чего на нём нет — снять по одному, без остановки видеокарты. */
  function develop() {
    return busy ||= (async () => {
      await loadSheet(); let live = false; while (wait.length) { const id = wait[0], t = shelf.get(id); try { if (!baked(id)) { live = true; await files(id); await stage.lull(); if (stage.lost) break; t.img = await shoot(id); } for (const c of t.want) print(c, id); t.want.length = 0; } catch (e) { log('event', 'thumb', id + ' ' + e.message); } wait.shift(); }
      if (studio && !stage.lost) { studio.hdr.dispose(); studio.out.dispose(); studio.key.shadow.map?.depthTexture?.dispose(); studio.key.shadow.map?.dispose(); studio.key.shadow.map = null; } if (live) release(); busy = null;
    })();
  }
  /** Снять все образцы заново и разложить на один лист. */
  async function bake() {
    await develop(); sheet = null; const ids = [...FABRICS, ...TRIMS, ...DECOR].map((x) => x.id), cols = 8, page = document.createElement('canvas'), out = {}; page.width = cols * THUMB; page.height = Math.ceil(ids.length / cols) * THUMB; const g = page.getContext('2d', ink);
    for (let i = 0; i < ids.length; i++) { await files(ids[i]); g.drawImage(await shoot(ids[i]), i % cols * THUMB, Math.floor(i / cols) * THUMB); out[ids[i]] = [i, sign(ids[i])]; } return { page, sheet: { size: THUMB, cols, ids: out } };
  }
  /** Цель съёмки — такая, какую тянет видеокарта: в безопасном режиме восьмибитная, образцов на точку — сколько она обещала. */
  const film = (w, h) => new THREE.WebGLRenderTarget(w, h, { ...(stage.safe ? { colorSpace: THREE.SRGBColorSpace } : { type: THREE.HalfFloatType }), samples: stage.msaa ?? 4, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  function makeStudio() {
    // света столько же, сколько в игре: программы те же самые, новых не собирается
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, .05, 10), key = new THREE.DirectionalLight('#fff4e6', 3), fill = new THREE.DirectionalLight('#dfe6ff', .4), rim = new THREE.DirectionalLight('#fff1dc', 1.6), hemi = new THREE.HemisphereLight('#fff6ec', '#a98a78', .16);
    key.position.set(-.8, 1.0, 1.0); key.castShadow = !stage.safe; const s = key.shadow.camera; s.left = s.bottom = -.3; s.right = s.top = .3; s.near = .2; s.far = 4; key.shadow.bias = -.0006; key.shadow.normalBias = .0012; fill.position.set(1.4, .2, .9); rim.position.set(.6, .8, -1);
    scene.add(key, key.target, fill, fill.target, rim, rim.target, hemi); scene.environment = stage.rooms.texture; scene.environmentIntensity = stage.scene?.environmentIntensity ?? 1; cam.position.set(0, 0, .80); cam.lookAt(0, 0, 0);
    const n = THUMB * 2, hdr = film(n, n), out = new THREE.WebGLRenderTarget(THUMB, THUMB, { depthBuffer: false });
    const tone = new THREE.ShaderMaterial({ name: 'thumb.tone', uniforms: { t: { value: hdr.texture }, uGrade: { value: new THREE.Vector4(1.06, .22, 1.05, 0) }, uShad: { value: new THREE.Color(.33, .33, .33) }, uHigh: { value: new THREE.Color(.33, .33, .33) }, uSplit: { value: 0 }, uCut: { value: 0 } }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0., 1. ); }', fragmentShader: `varying vec2 vUv; uniform sampler2D t; uniform float uCut; ${GRADE_GLSL} void main() { vec4 c = texture2D( t, vUv ); float a = mix( 1., c.a, uCut ); gl_FragColor = vec4( grade( c.rgb / max( a, .004 ), vUv, 1. ), a ); }`, depthTest: false, depthWrite: false });
    const qs = new THREE.Scene(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), tone); q.frustumCulled = false; qs.add(q); let swirl = null, back = null;   // лоскут и подложка нужны только образцам, а их почти всегда читаем с листа
    return { scene, cam, hdr, out, qs, qc: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), tone, key, get swirl() { return swirl ||= swirlSample({ size: .36 }); }, get back() { if (!back) { back = new THREE.Mesh(this.swirl, cloth('velvet', { ...THUMB_BACK, name: 'thumb' })); back.receiveShadow = true; } return back; } };
  }
  /** Снять группу в студии: hdr — цель съёмки, out — куда ложится готовый снимок; фон прозрачный или чёрный. Читаем без остановки кадра. */
  async function snap(S, g, cam, hdr, out, clear, trash) {
    const F = stage.form.value.z, W = stage.wind.value, old = renderer.getRenderTarget(), au = renderer.shadowMap.autoUpdate, nu = renderer.shadowMap.needsUpdate; stage.form.value.z = 0; stage.wind.value = 0; S.scene.add(g); S.tone.uniforms.t.value = hdr.texture; S.tone.uniforms.uCut.value = clear ? 0 : 1;
    stage.prime(S.scene, cam); renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = !stage.safe; stage.raw?.(hdr.width, hdr.height); renderer.setRenderTarget(hdr); renderer.setClearColor(0x000000, clear); renderer.clear(); renderer.render(S.scene, cam); renderer.setRenderTarget(out); renderer.render(S.qs, S.qc);
    renderer.setClearColor(0x000000, 1); renderer.setRenderTarget(old); renderer.shadowMap.autoUpdate = au; renderer.shadowMap.needsUpdate = nu; stage.form.value.z = F; stage.wind.value = W; S.scene.remove(g); trash.forEach((x) => { for (const k of ['depth', 'back', 'near']) x.userData?.[k]?.dispose?.(); x.dispose(); });
    const { width: w, height: h } = out, buf = new Uint8Array(w * h * 4); await stage.read(out, w, h, buf);
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', ink), im = x.createImageData(w, h); for (let y = 0; y < h; y++) im.data.set(buf.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); x.putImageData(im, 0, 0); return c;
  }
  /** Волнистая полоса отделки для образца: x — вдоль, y — поперёк, uv как у ленты на платье. */
  function wavy(t, y0, tall) {
    const n = 90, W = .40, g = new THREE.PlaneGeometry(1, 1, n, 6), p = g.attributes.position, uv = g.attributes.uv, rep = t.repeat < .05 ? t.repeat * (tall / t.width) : t.repeat * (tall / t.width); for (let i = 0; i < p.count; i++) { const x = uv.getX(i) - .5, v = uv.getY(i); p.setXYZ(i, x * W, y0 + (v - 1) * tall + Math.sin(x * 9 + y0 * 20) * .010, .034 + Math.sin(x * 17 + y0 * 30) * .009 * (1.5 - v) - (v - .5) * (v - .5) * .02); uv.setXY(i, x * W / rep + (t.width > .2 ? .5 : 0), v); } g.computeVertexNormals(); return g;   // у широкой аппликации главная роза — посередине
  }
  /** Оборка для образца: сверху сборка, книзу веер волн, край виден чуть сверху — ложится буквой S; aux — сборка и тень в складке. */
  function frill(r) {
    const n = 260, m = 18, g = new THREE.PlaneGeometry(1, 1, n, m), p = g.attributes.position, uv = g.attributes.uv, aux = new Float32Array(p.count * 4);
    for (let i = 0; i < p.count; i++) { const u = uv.getX(i) - .5, k = 1 - uv.getY(i), x = u * .46, ph = x * 118 + r * 2.1 + Math.sin(x * 37 + r) * 1.0 + Math.sin(x * 91) * .35, w = Math.sin(ph), open = Math.pow(k, .75), z = w * .017 * open; p.setXYZ(i, x - Math.sin(2 * ph) * .0068 * open, .150 - r * .088 - k * .112 - z * .62, .020 + (2 - r) * .020 + z + k * .012); uv.setXY(i, x * 1.8, k * .11); aux.set([1 - k * .8, Math.min(k, 1 - k) * .1 + .03 * (k < .5), .30 + .70 * smooth((w + 1.1) / 1.5), 0], i * 4); }
    g.setAttribute('aux', new THREE.BufferAttribute(aux, 4)); g.computeVertexNormals(); return g;
  }
  async function shoot(id) {
    const S = studio ||= makeStudio(); if (!S.key.shadow.map && !stage.safe) stage.depth(S.key, 512); const f = byId(FABRICS, id), t = byId(TRIMS, id), g = new THREE.Group(), trash = []; const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; if (mat.userData.depth) m.customDepthMaterial = mat.userData.depth; g.add(m); trash.push(mat); if (geo !== S.swirl) trash.push(geo); return m; };
    if (f && f.family === 'chiffon') { const b = add(S.swirl, cloth('cotton', { color: '#f6ead9', color2: '#ffffff', name: 'thumb.light' })); b.scale.set(1.3, 1.3, .3); b.position.z = -.06; for (const [a, z, sd] of [[-.62, 0, 1], [.58, .02, 2.6], [-.03, .045, 4]]) { const m = add(fanSample({ seed: sd }), M.fabric(id)); m.position.set(.0, .175, z); m.rotation.z = a; if (f.map) m.material.userData.u.lay.set(f.tile / 2 - .23, f.tile / 2 - .24, 1, 0); } }   // главный цветок — на середину верхнего веера
    else if (f) add(S.swirl, M.fabric(id));
    else {
      g.add(S.back); S.back.scale.set(1.25, 1.25, t ? .30 : .55); S.back.position.z = -.012; S.back.rotation.z = 2.4;
      if (t && t.id === 'pearls') { const s = new THREE.SphereGeometry(1, 28, 20), mat = M.trim(id); for (let r = 0; r < 3; r++) for (let i = 0; i < 12; i++) { const x = (i - 5.5) * .031 + r * .012, m = add(s, mat); m.position.set(x, .085 - r * .085 + Math.sin(x * 11 + r) * .016 - x * x * .9, .040); m.scale.setScalar(.0148); } }
      else if (t && t.id === 'garland_pearl') { // две гирлянды внахлёст: дуги из бусин, в стыках крупная жемчужина с каплей
        const s = new THREE.SphereGeometry(1, 24, 18), mat = M.trim(id), bead = (x, y, r, z = .034, tall = 1) => { const m = add(s, mat); m.position.set(x, y, z); m.scale.set(r, r * tall, r); };
        for (let row = 0; row < 2; row++) for (let a = -1; a < 2; a++) { const x0 = (a + row * .5 - .25) * .19, y0 = .142 - row * .140; for (let i = 0; i < 13; i++) { const u = (i + .5) / 13, k = 2 * u - 1; bead(x0 + .19 * (u - .5), y0 - .100 * (1 - k * k), .0105, .030 + row * .004); } bead(x0 - .095, y0 + .004, .0185, .038); bead(x0 - .095, y0 - .040, .0120, .036, 1.6); }
      }
      else if (t && t.id === 'ruffle_self') for (let r = 0; r < 3; r++) add(frill(r), M.fabric('satin_rose'));
      else if (t) { const tall = { ribbon_satin: .052, braid_gold: .062, feather_soft: .13, lace_flora: .13, lace_scallop: .105, applique_rose: .30 }[t.id] || .1, rows = tall > .2 ? 1 : tall > .1 ? 2 : 3, gap = tall > .1 ? .145 : .098; for (let r = 0; r < rows; r++) add(wavy(t, (rows - 1) / 2 * gap + tall / 2 - r * gap, tall), M.trim(id)); }
      else { const d = byId(DECOR, id), o = model(id).scene; if (o) { const m = o.clone(true), mat = M.decor(id); trash.push(mat); m.traverse((x) => { if (x.isMesh) { x.material = mat; x.castShadow = x.receiveShadow = true; } }); const b = new THREE.Box3().setFromObject(m), c = b.getCenter(new THREE.Vector3()), e = b.getSize(new THREE.Vector3()), k = .235 / Math.max(e.x, e.y); m.scale.multiplyScalar(k); m.position.set(-c.x * k, -c.y * k, .045 - b.min.z * k); g.add(m); } }
    }
    return snap(S, g, S.cam, S.hdr, S.out, 1, trash);
  }

  // ───────────── отрез для интерфейса ─────────────
  const bolts = new Map(), sum = new Float32Array(4), TAIL = 30, MELT = 9, SS = 2;   // px: хвост с сырым краем и сколько из него тает в полотно; во сколько раз крупнее снимаем
  /** Верх и низ полотна в каждом столбце снимка, px холста с долями: по ним хвост сходится с полотном без ступеньки. */
  function rims(pic) {
    const { width: w, height: h } = pic, d = pic.getContext('2d', ink).getImageData(0, 0, w, h).data, out = new Float32Array(w * 2), a = (x, y) => (y < 0 || y >= h ? 0 : d[(y * w + x) * 4 + 3]);
    for (let x = 0; x < w; x++) { let max = 0; for (let y = 0; y < h; y++) max = Math.max(max, a(x, y)); const half = Math.max(1, max / 2), edge = (y, s) => { while (y >= 0 && y < h && a(x, y) < half) y += s; const p = a(x, y); return y - s * (p - half) / Math.max(1, p - a(x, y - s)); }; out[x * 2] = edge(0, 1); out[x * 2 + 1] = edge(h - 1, -1); }
    return out;
  }
  async function unroll(id, w, h) {
    await files(id); const S = studio ||= makeStudio(); if (!S.key.shadow.map && !stage.safe) stage.depth(S.key, 512); await stage.prove(S.qs.children[0]); await stage.lull();
    const high = BOLT.high, wide = high * w / h, B = boltSample({ wide }), g = new THREE.Group(), trash = [], mat = M.fabric(id), f = byId(FABRICS, id), thin = f.family === 'chiffon'; const add = (geo, m, cast = true) => { const o = new THREE.Mesh(geo, m); o.castShadow = cast; o.receiveShadow = true; if (m.userData.depth) o.customDepthMaterial = m.userData.depth; g.add(o); trash.push(geo); if (!trash.includes(m)) trash.push(m); return o; };
    if (thin) add(B.core, cloth('cotton', { color: f.color, color2: '#ffffff', name: 'bolt.core' }));   // намотано много слоёв: рулон шифона не просвечивает
    add(B.sheet, mat); add(B.roll, mat, false); add(B.face, mat, false); add(B.rod, stuff('wood', { color: '#b07a48' })); add(B.tube, stuff('paper', { color: '#d9c19a' })); const hue = C(f.color), light = hue.r * .3 + hue.g * .55 + hue.b * .15; add(B.threads, new THREE.MeshBasicMaterial({ color: light > .45 ? hue.multiplyScalar(.62) : hue.lerp(white, .10), transparent: true, depthWrite: false }), false);   // нитка в тон, у светлой ткани — темнее: иначе её не видно на бумаге
    const far = 3.6, cam = new THREE.PerspectiveCamera(2 * Math.atan(high / 2 / far) * 180 / Math.PI, w / h, .5, 10), t = BOLT.tilt, up = .0145; cam.position.set(0, -Math.sin(t) * far, Math.cos(t) * far); cam.up.set(0, 1, 0); cam.lookAt(0, 0, 0); cam.translateY(up);
    const s = S.key.shadow.camera, was = [s.left, s.right, s.top, s.bottom], a = wide * .40 + .06, b = wide * .20 + .09; Object.assign(s, { left: -a, right: a, top: b, bottom: -b }); s.updateProjectionMatrix(); const sun = S.key.position.clone(), warm = S.key.intensity, nb = S.key.shadow.normalBias; S.key.position.set(-1.30, .30, .78); S.key.intensity = 4.4; S.key.shadow.normalBias = .0040;   // ключ ниже и сбоку: ровное полотно остаётся глубоким, горят гребни
    const hdr = film(w * 2 * SS, h * 2 * SS), out = new THREE.WebGLRenderTarget(w * 2, h * 2, { depthBuffer: false }); const shot = snap(S, g, cam, hdr, out, 0, trash); [s.left, s.right, s.top, s.bottom] = was; s.updateProjectionMatrix(); S.key.position.copy(sun); S.key.intensity = warm; S.key.shadow.normalBias = nb;
    const pic = await shot; hdr.dispose(); out.dispose();
    // тень на бумаге — от самого силуэта: близкая и широкая
    const make = (cw) => { const c = document.createElement('canvas'); c.width = cw; c.height = h * 2; return c; }, all = make(w * 2), x = all.getContext('2d'); for (const [blur, y, k] of [[12, 6, .20], [5, 3, .32], [0, 0, 0]]) { x.shadowColor = `rgba(58,30,46,${k})`; x.shadowBlur = blur; x.shadowOffsetY = y; x.drawImage(pic, 0, 0); }
    const px = (q) => (q / wide + .5) * w, from = px(B.where), to = px(B.edge), seam = make(MELT * 2);
    return { all, px: x.getImageData(0, 0, w * 2, h * 2).data, rims: rims(pic), at: Math.round((to - TAIL) * 2), seam, patch: seam.getContext('2d', ink).createImageData(MELT * 2, h * 2), from, to };
  }
  /**
   * Отрез ткани: холст 2x шириной w и высотой h, снимается один раз. c.draw(left, dx) — сколько осталось, 1 … 0: полотно короче, а сырой край с ниткой едет вместе с обрезом; dx — дрожь края, px.
   * c.from, c.to — px: где полотно выходит из-под рулона и где его край, когда отрез целый. c.ready — снимок лёг на холст.
   */
  function strip(id, w = 340, h = 64) {
    const f = byId(FABRICS, id) || FABRICS[0], key = [f.id, w, h].join(), c = document.createElement('canvas'), g = c.getContext('2d'); c.width = w * 2; c.height = h * 2; let b = bolts.get(key), rest = 1; if (!b) { bolts.set(key, b = { ready: null }); b.ready = unroll(f.id, w, h).then((r) => Object.assign(b, r)).catch((e) => { bolts.delete(key); log('event', 'strip', e.message); return b; }); }
    c.draw = (left = 1, dx = 0) => {
      rest = left = Math.min(1, Math.max(0, left)); g.clearRect(0, 0, c.width, c.height); if (!b.all) { const l = g.createLinearGradient(0, h * .5, 0, h * 1.6); l.addColorStop(0, f.color2); l.addColorStop(.35, f.color); l.addColorStop(1, f.color); g.fillStyle = l; g.globalAlpha = .85; g.fillRect(8, h * .42, (w * 2 - 60) * left + 20, h * 1.2); g.globalAlpha = 1; return c; }
      // тело — до стыка, дальше хвост; рулон всегда сверху
      const m = MELT * 2, H = h * 2, x = b.from + (b.to - b.from) * left, roll = Math.round(b.from * 2), t = Math.round((x - TAIL + dx) * 2), s = Math.max(0, roll - t), n = Math.max(m, s), part = (img, sx, dst, n) => { if (n > 0) g.drawImage(img, sx, 0, n, H, dst, 0, n, H); }; part(b.all, 0, 0, Math.max(roll, t));
      if (s < m) {   // стык, столбец за столбцом: верх и низ сходятся, одно тает, другое проступает (сложением) — ни шва, ни ступеньки, ни двойной тени
        const D = b.px, R = b.rims, o = b.patch.data, W = w * 2, mix = (X, y, k) => { const y0 = Math.floor(y); for (let j = 0; j < 2; j++) { const v = y0 + j; if (v < 0 || v >= H) continue; const p = (v * W + X) * 4, a = D[p + 3] * k * (j ? y - y0 : 1 - y + y0); sum[0] += D[p] * a; sum[1] += D[p + 1] * a; sum[2] += D[p + 2] * a; sum[3] += a; } };
        for (let i = s; i < m; i++) {
          const A = t + i, Z = b.at + i, k = smooth(0, m, i), f = (i + .5) / m, a0 = R[A * 2], z0 = R[Z * 2], y0 = lerp(a0, z0, k), tall = lerp(R[A * 2 + 1], R[Z * 2 + 1], k) - y0, ka = (R[A * 2 + 1] - a0) / tall, kz = (R[Z * 2 + 1] - z0) / tall;
          for (let y = 0; y < H; y++) { sum.fill(0); mix(A, a0 + (y - y0) * ka, 1 - f); mix(Z, z0 + (y - y0) * kz, f); const q = (y * m + i) * 4, a = sum[3] || 1; o[q] = sum[0] / a; o[q + 1] = sum[1] / a; o[q + 2] = sum[2] / a; o[q + 3] = sum[3]; }
        }
        b.seam.getContext('2d', ink).putImageData(b.patch, 0, 0); part(b.seam, s, t + s, m - s);
      }
      part(b.all, b.at + n, t + n, w * 2 - b.at - n); return c;
    };
    c.ready = b.ready.then(() => { c.from = b.from; c.to = b.to; return c.draw(rest); }); return c.draw(1);
  }

  // ───────────── прогрев: каждая программа на той раскладке вершин, что у платья и лент (иначе видеодрайвер достраивает её при первом показе) ─────────────
  const tiny = new THREE.SphereGeometry(1, 8, 6), patch = swatch.geometry, dot = { value: WHITE, size: { value: new THREE.Vector3(1, 1, 0) } };
  // У видеокарты раскладка вершин — часть программы. packed — как в GLB, всё в одном массиве; inked — с цветом у каждой вершины
  const packed = new THREE.BufferGeometry(), inked = tiny.clone(); { const n = tiny.attributes.position.count, a = new Float32Array(n * 8), all = new THREE.InterleavedBuffer(a, 8); for (const [k, m, at] of [['position', 3, 0], ['normal', 3, 3], ['uv', 2, 6]]) { const q = tiny.attributes[k].array; for (let i = 0; i < n * m; i++) a[(i / m | 0) * 8 + at + i % m] = q[i]; packed.setAttribute(k, new THREE.InterleavedBufferAttribute(all, m, at)); } packed.setIndex(tiny.index); inked.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3)); }
  const solo = (...list) => { const g = new THREE.Group(); g.userData.low = true; for (const m of list) { if (!m.material.isMeshBasicMaterial) m.castShadow = m.receiveShadow = true; if (m.material.userData.depth) m.customDepthMaterial = m.material.userData.depth; if (m.isInstancedMesh) m.setMatrixAt(0, new THREE.Matrix4()); g.add(m); } return g; };
  const basic = (o) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, ...o }), plain = (o) => new THREE.MeshStandardMaterial(o), quiet = (f) => () => { hush = true; try { return f(); } finally { hush = false; } };
  const kindOf = (f) => f.family + (f.map ? '.art' : '');   // гладкая ткань и ткань с рисунком — разные программы
  /** Обычный материал шага: сам по себе (0), россыпью (1) и россыпью с цветом (2) — вместе с тенью и контактом. */
  const bare = (make, kind = 0, geo = tiny) => quiet(() => { const m = kind ? new THREE.InstancedMesh(geo, make(), 1) : new THREE.Mesh(geo, make()); if (kind > 1) m.setColorAt(0, new THREE.Color('#fff')); return solo(m); });
  /** Прогрев: виды тканей и образцы по шагам (stage.gate). Каждый образец уходит в свой кадр. */
  stage.stock = {
    kind: (id) => { const f = byId(FABRICS, id); return f ? kindOf(f) : null; }, kinds: [...new Set(FABRICS.map(kindOf))],
    /** Ткань этого вида на каждой раскладке вершин: платье и всё, что заведут шаги (рулон, лоскут). Картинке хватит белой точки: программа та же, а настоящая зря заняла бы видеопамять. */
    cloth: (kind, geos = []) => { const f = FABRICS.find((x) => kindOf(x) === kind), m = quiet(() => cloth(f.family, { ...f, name: f.id, map: null, pic: f.map ? dot : null }))(); return [patch, ...geos].map((g) => solo(new THREE.Mesh(g, m))); },
    steps: {
      fabric: [bare(() => plain({ vertexColors: true }), 2, inked)],
      sew: [bare(() => plain(), 1), bare(() => plain({ map: WHITE })), bare(() => new THREE.MeshPhysicalMaterial({ clearcoat: 1 }), 2), bare(() => plain({ vertexColors: true }), 0, inked)],
      decor: [bare(() => stuff('gem'), 0, packed)],
    },
  };
  stage.hoard.push(() => [...[...maps.values()].map((o) => o.value), ...[...models.values()].flatMap((o) => [o.map.value, o.nrm.value]), WHITE, FLAT, detail.weave, detail.crease, detail.noise]);
  stage.onScene((id) => { if (id === 'table' || id === 'machine') release(); });
  stage.afterWarm.push(async (ids) => { spare(); await loadSheet(); for (const id of ids || [...FABRICS, ...TRIMS, ...DECOR].map((x) => x.id)) if (!baked(id) && !byId(DESIGNER_FABRICS, id)) order(id); return develop(); });
  return M;
}
