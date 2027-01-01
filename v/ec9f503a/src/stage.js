// stage.js — сцена, свет, камера и итоговый кадр.
// Порядок кадра: буфер пола (тень и контакт прошлого кадра) → контакт снизу или отражение, через кадр → карта тени → сцена в HDR (MSAA) → сияние, тон, цвет.
// Место действия вращается вместе с камерой (yaw кадра): задник, свет и отражения всегда «как снято», а платье поворачивается к нам.
import * as THREE from 'three';
import { clamp, damp, going, log, smooth } from './util.js';
import { createFx } from './fx.js';
import { createRooms, dirOf } from './shaders/env.js';
import { createSet, CONTACT_H } from './shaders/set.js';
import { createPost } from './shaders/post.js';
import { thin, back, prep } from './shaders/thin.js';
import { createGlass } from './shaders/glass.js';
import { createProver, frame as tick } from './shaders/prove.js';
import { createTurn } from './shaders/turn.js';
import { probe } from './shaders/driver.js';
import { createBake, createFlat, RANGE } from './shaders/safe.js';
import { createDetail } from './shaders/fabric.js';
import { PLACES, PLATE_OF } from './shaders/places.js';
import { decorations, paintPlate } from './atelier-room.js';
import { RUNGS, density, rungOf } from './shaders/rungs.js';
import { createLedger } from './shaders/ledger.js';
export { RUNGS };

// Object3D.clone() копирует userData через JSON; если там лежит материал, three перегоняет все его картинки в base64 — 20–70 мс на одну копию. Сцену в JSON мы не пишем, так что и нечего.
THREE.Material.prototype.toJSON = function () { return undefined; };

/** Кадры: точка камеры, куда смотрит, угол обзора, доля размытия задника. Метры; героиня в начале координат, лицом к +Z, рост 1,72.
 *  «full» — числа из DESIGN.md. Остальные держат главное выше лотка: нижняя четверть экрана занята интерфейсом. */
export const SHOTS = {
  full:   { pos: [0, 1.30, 5.40], at: [0, .72, 0], fov: 30, blur: .12 },
  bodice: { pos: [0, 1.34, 2.62], at: [0, 1.13, 0], fov: 25, blur: .85 },
  waist:  { pos: [0, 1.20, 2.75], at: [0, .90, 0], fov: 26, blur: .8 },
  hem:    { pos: [0, .92, 3.10], at: [0, .20, 0], fov: 27, blur: .6 },
  sleeve: { pos: [0, 1.38, 2.60], at: [.13, 1.08, 0], fov: 26, blur: .85, yaw: .5 },
  face:   { pos: [0, 1.57, 1.95], at: [0, 1.46, 0], fov: 21, blur: 1 },
  reveal: { pos: [0, 1.02, 7.60], at: [0, .84, 0], fov: 23.5, blur: .10 },
  photo:  { pos: [0, 1.12, 6.60], at: [0, .87, 0], fov: 20, blur: .30 },
};
// Качество — ступени shaders/rungs.js. Контакт снимается на чётных кадрах, отражение на нечётных, оба на облегчённых сетках (shaders/thin.js); карта тени — в начале основного прохода.
const HEM = .42, SAFE_RUNG = 1;                  // безопасный режим: ниже этой высоты, м, подол темнит пол; ступень, выше которой не поднимаемся
const MSAA = 4;                                  // одно на все цели, где стоит фигура: кадр, отражение, зеркальце, снимок. Другое число — другой конвейер видеодрайвера, ещё 60–100 мс сборки на каждую программу
const AIR = { breath: .0011, breathY: .0009 };   // дыхание камеры, доля расстояния до героини
const TRAIN = .5;                                // м: насколько шлейф уходит дальше за фигуру
const FIG_R = 1.38;                              // м: полуширина карты тени вокруг фигуры — юбка в твирле входит целиком
const SMALL = { table: { r: .86, floor: 1.9 }, machine: { r: .62, floor: 1.5 } };   // у стола и машинки мир меньше: карта тени и буфер пола плотнее

const POP = { i: 10, az: 64, el: 12, color: '#eef2ff', from: .10 };   // вспышка фотографа бьёт сбоку вместо контрового того же бока: сила, откуда, цвет; слабее from — контровой уже вернулся

const SHELF = 3;                               // сколько тканей из начала списка ждёт первый шаг, если лоток не назван
const LULL_MS = 9000;                            // дольше подготовка покоя не ждёт
const FALL = 2, ASK_MS = 3000;                   // картинка терялась — на столько ступеней ниже; столько ждём браузер, если её попросил игрок
const SMALL_PHOTO = 3;                           // с этой ступени снимок без двойной чёткости: на миг он занимает 60 МБ, так — 25
const SLEEP_MS = 2500;                           // ушла со сцены и столько не возвращается — её карты отдают видеопамять (13 МБ на девушку)
const WAIT_MS = 4000;                            // дольше предмет за кулисами не держим: покажем, даже если кадр дёрнется
const WHITEN = { key: .66, fill: .25, rim: .30 };   // сколько белого подмешано в цвет источника: роза должна остаться розой и на закате

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Yup = V(0, 1, 0);

/** rung — ступень, с которой начать: буферы сразу заводятся под неё. tier — то же словом, для стендов.
 *  safe — видеокарта, на которой карты теней и послеобработка дают белый экран: рисуем сразу на холст, цвет кадра ставят сами материалы (shaders/safe.js). Вверх из него дороги нет.
 *  calm() — палец не на экране; hurry() — игрок уже ждёт. С ними мир собирается порциями под живым столом (shaders/turn.js), без них — подряд. */
export async function createStage({ canvas, w, h, dpr = Math.min(globalThis.devicePixelRatio || 1, 2), tier, rung = tier ? rungOf(tier) : 0, safe = false, calm = null, hurry = () => !calm }) {
  let rush = 0, live = false, dead = false, lost = false; const haste = () => lost || live && rush > 0 || !!hurry(), turn = createTurn({ hurry: haste, calm: () => (live ? stage.calm() : !calm || calm()) }); await turn(true);   // live — мир уже показали: место, которое позвали посреди игры, ждут; rush — сколько мест позвали; dead — контекста нет прямо сейчас; lost — картинки нет, и пока её собирают
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !!safe, alpha: false, stencil: false, depth: !!safe, powerPreference: 'high-performance' }), ledger = createLedger(renderer), loser = renderer.getContext().getExtension('WEBGL_lose_context');
  renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;   // перевод в sRGB делает итоговый проход
  renderer.debug.checkShaderErrors = !globalThis.TWIRL_BUILD;   // в сборке ошибок шейдеров нет, а каждый вопрос о них — остановка до ответа видеопроцесса
  const card = probe(renderer.getContext(), MSAA), plain = !!safe || !card.half, bake = plain ? createBake(renderer) : null; if (plain) log('event', 'gl.safe', safe ? 'видеокарта' : 'нет полуплавающих целей'); else if (card.msaa < MSAA) log('event', 'gl.msaa', card.msaa);   // plain — безопасный режим; полуплавающих целей нет — тоже он, но через восьмибитную цель: у холста сглаживания уже не попросить
  renderer.shadowMap.enabled = !plain; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; renderer.info.autoReset = false;
  canvas.style.backgroundColor = '#e4d3c0';     // пока контекст потерян, видна тёплая стена, а не чёрный экран

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(SHOTS.full.fov, w / h, .08, 60), root = new THREE.Group(), air = new THREE.Group();
  root.name = 'root'; air.name = 'air'; scene.add(root, air);
  const key = new THREE.DirectionalLight('#fff', 3), fill = new THREE.DirectionalLight('#fff', .5), rim = new THREE.DirectionalLight('#fff', 2), hemi = new THREE.HemisphereLight('#fff', '#999', .4);
  key.castShadow = !plain; key.name = 'key'; scene.add(key, key.target, fill, fill.target, rim, rim.target, hemi);
  await turn(true); const glare = plain ? RANGE : 1, rooms = createRooms(renderer, ledger.shed, { eight: plain, range: glare }), set = createSet(renderer, { safe: plain }), post = plain ? createFlat(renderer, set.tri) : createPost(renderer, set.tri), detail = createDetail(renderer); scene.environmentIntensity = glare; scene.add(set.mesh); scene.environment = rooms.texture;
  const texts = [...set.kicks(), ...rooms.kicks(), ...detail.kicks(), ...post.kicks()], kicked = (async () => { for (const k of texts) { await turn(); k(); } })();   // тексты этих программ собираются в фоне, пока едут файлы
  const prover = createProver({ renderer, safe: plain, msaa: card.msaa, depth: (light, n) => shadowSize(n, light), foot: set.foot, room: () => rooms.texture }); prover.prime(scene, camera);

  // ───────────── цели отрисовки ─────────────
  let hdr = null, refl = null, due = true, filled = false, hadR = false;   // due — буферы ещё не под ступень и размер; filled — в карте тени есть рисунок; hadR — в отражении тоже
  const noRefl = set.U.tRefl.value, mirror = new THREE.PerspectiveCamera(), mP = V(), mD = V(), mU = V(), black = new THREE.Color(0); mirror.name = 'mirror';
  const view = (W, H, o) => new THREE.WebGLRenderTarget(W, H, { type: plain ? THREE.UnsignedByteType : THREE.HalfFloatType, samples: plain ? MSAA : card.msaa, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o }), deep = { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter };
  /** Буферы — под ступень и размер экрана. Зовём в начале рисунка: смена размера стирает холст, и между кадрами игрок увидел бы пустоту. Чего на ступени нет, под то нет и памяти.
   *  Программ это не касается: формат и сэмплы у всех ступеней одни. */
  function refit() {
    due = false; const { dpr, reflect, shadow } = stage.q, W = Math.max(2, Math.floor(stage.w * dpr)), H = Math.max(2, Math.floor(stage.h * dpr)), rw = Math.round(W * reflect), rh = Math.round(H * reflect), U = set.U;
    if (canvas.width !== W || canvas.height !== H) renderer.setDrawingBufferSize(stage.w, stage.h, dpr); stage.fx?.resize(stage.w, stage.h, dpr);
    if (safe) return; if (hdr?.width !== W || hdr.height !== H) { hdr?.dispose(); hdr = view(W, H); hdr.texture.name = 'hdr'; post.resize(W, H); } if (plain) return;
    if ((refl?.width || 0) !== rw || (refl?.height || 0) !== rh) { refl?.dispose(); refl = rw ? view(rw, rh, deep) : null; if (refl) { refl.texture.name = 'reflection'; U.uReflPx.value.set(1 / rw, 1 / rh); } U.tRefl.value = refl?.texture || noRefl; hadR = false; }
    if (shadowSize(shadow)) filled = false;
  }
  /** Карта тени своя: нужна только глубина, поэтому цветная половина — один байт на тексель (у three — четыре). */
  function shadowSize(n, light = key) {
    const S = light.shadow; if (S.map && S.map.width === n) return false; S.map?.depthTexture?.dispose(); S.map?.dispose(); S.mapSize.set(n, n);
    const m = new THREE.WebGLRenderTarget(n, n, { format: THREE.RedFormat, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), d = m.depthTexture = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); m.texture.name = light.name + '.shadow.color';
    d.name = light.name + '.shadow'; d.format = THREE.DepthFormat; d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; S.map = m;
    renderer.setRenderTarget(m); renderer.clear(); renderer.setRenderTarget(null); return true;   // пустая карта — «всё освещено»: пока её не нарисовали, ткани уже могут из неё читать
  }

  // ───────────── задники: файл держим сжатым, на видеокарте — текущий и предыдущий ─────────────
  // Кадрирование фона меняется с пропорцией экрана. Между индикатором
  // шагов и головой клиентки оставляем место для вывески.
  const plaqueY = () => Math.min(390, Math.max(200, Math.round(380 - 350 * (stage.h / stage.w - 1.775))));
  const plates = new Map(); let info = {}, lastPlates = [];
  const asset = (p) => new URL('../../../a/76346ee8/plates/' + p, import.meta.url).href;
  const plate = (id) => { if (!plates.has(id)) plates.set(id, { id, blob: null, tex: null, bok: null, used: 0 }); return plates.get(id); };
  async function fetchPlate(id) {
    const p = plate(id); if (p.blob) return p;
    try { const r = await fetch(asset(id + '.webp')); if (!r.ok) throw new Error(r.status); p.blob = await r.blob(); } catch (e) { p.blob = null; log('event', 'plate.missing', id); } return p;
  }
  async function uploadPlate(id) {
    const p = await fetchPlate(id); if (p.tex) return p; if (p.busy) return p.busy;
    p.busy = (async () => {
      let img; if (p.blob) img = await createImageBitmap(p.blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none', imageOrientation: 'flipY' }).catch(() => null);
      const flipped = !!img; if (!img) img = sketchPlate(id);
      p.base = img; p.decor = decorations[id]; p.signY = plaqueY();
      const t = new THREE.Texture(paintPlate(img, p.decor, flipped, null, p.signY)); t.flipY = !flipped; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4; t.needsUpdate = true; t.name = 'plate.' + id;
      await lull(); await turn(true); if (!dead) renderer.initTexture(t); await lull(); await turn(true); p.tex = t; blur(p); p.busy = null; return p;
    })(); return p.busy;
  }
  const blur = (p) => { if (!p.bok && p.tex && !dead) p.bok = set.bokeh(p.tex, PLACES[p.id]?.glow ?? 1.5); return p; };
  function dropPlates(keep) { for (const p of plates.values()) if (p.tex && !keep.includes(p.id)) { p.tex.dispose(); p.base?.close?.(); p.bok?.dispose(); p.tex = p.bok = p.base = null; } }

  // Настройки меняют уже загруженный задник, в том числе в середине перехода.
  // Текстура одна. Подменить в шейдере надо только её размытую копию.
  function redecorate(p) {
    if (!p?.tex || dead) return;
    if (p.decor === decorations[p.id] && (!(p.decor?.level >= 3) || p.signY === plaqueY())) return;
    p.signY = plaqueY();
    const t = p.tex, U = set.U;
    p.decor = decorations[p.id];
    t.image = paintPlate(p.base, p.decor, !t.flipY, t.image === p.base ? null : t.image, p.signY);
    t.needsUpdate = true;
    p.bok?.dispose(); p.bok = null; blur(p);
    if (U.tA.value === t) U.tBokA.value = p.bok.texture;
    if (U.tB.value === t) U.tBokB.value = p.bok.texture;
  }

  // Всё, что готовится заранее, ждёт покоя: рука не на экране, камера стоит. Место уже нужно (rush) — не ждёт ничего.
  const lull = async () => { await going(); const till = performance.now() + LULL_MS; while (!rush && !dead && !stage.calm() && performance.now() < till) await tick(); };
  const furnish = async (id) => { if (!rooms.has(id)) { await lull(); if (!dead) await rooms.grow(id, PLACES[id], turn); } }; let next = null;

  // ───────────── вид места: числа, которые плавно перетекают ─────────────
  const C = new THREE.Color(), rgb = (c) => { C.set(c); return [C.r, C.g, C.b]; };
  /** Место → плоский массив чисел. Цвета света берём из plates.json, силы и углы — из places.js. */
  function pack(id) {
    const p = PLACES[id], j = info[id] || {}, col = (k) => rgb(j[k]?.color || p[k].color).map((c) => c + (1 - c) * WHITEN[k]), az = j.key?.az ?? p.key.az, el = j.key?.el ?? p.key.el, G = p.grade, f = j.floor || {};
    const gloss = f.gloss != null ? f.gloss : p.floor.gloss;
    return [...col('key').map((c) => c * p.key.i), az, el, ...col('fill').map((c) => c * p.fill.i), p.fill.az, p.fill.el, ...col('rim').map((c) => c * p.rim.i), p.rim.az, p.rim.el, // 0..14
      ...rgb(p.hemi.sky).map((c) => c * p.hemi.i), ...rgb(p.hemi.ground).map((c) => c * p.hemi.i),            // 15..20
      gloss, p.floor.rough, p.shadow.k, ...rgb(p.shadow.tint), ...rgb(p.shaft.color), p.shaft.i,               // 21..30
      G.exposure, G.contrast, G.sat, G.vig, ...rgb(G.shadows), ...rgb(G.lights), G.split, p.glow, ...p.back, ...p.tone, p.deep || 0];   // 31..50
  }
  let A = null, B = null; const N = [], L = { key: V(), fill: V(), rim: V() };
  const tr = { from: 'atelier', to: 'atelier', t: 1, dur: .001, done: null };
  const D = V();
  /** Числа места → четыре источника и их направления. */
  function lamps(n, q, d, yaw) {
    const put = (light, o, dir) => { const m = Math.max(n[o], n[o + 1], n[o + 2], 1e-4); light.intensity = m; light.color.setRGB(n[o] / m, n[o + 1] / m, n[o + 2] / m); dirOf(n[o + 3], n[o + 4], dir).applyAxisAngle(Yup, yaw); };
    put(q.key, 0, d.key); put(q.fill, 5, d.fill); put(q.rim, 10, d.rim);
    const hm = Math.max(n[15], n[16], n[17], 1e-4); q.hemi.intensity = hm; q.hemi.color.setRGB(n[15] / hm, n[16] / hm, n[17] / hm); q.hemi.groundColor.setRGB(n[18] / hm, n[19] / hm, n[20] / hm);
  }
  /** Разложить текущие числа по источникам, цветокоррекции и полу. yaw — поворот места вслед за камерой. */
  function applyLook(yaw) {
    const e = tr.t >= 1 ? 1 : tr.t * tr.t * (3 - 2 * tr.t); for (let i = 0; i < B.length; i++) N[i] = A[i] + (B[i] - A[i]) * e;
    lamps(N, stage.lights, L, yaw);
    const U = set.U; U.uSh.value.x = N[23]; U.uShTint.value.setRGB(N[24] * 1.6, N[25] * 1.6, N[26] * 1.6); U.uRefl.value.x = N[21]; U.uRefl.value.y = N[22];
    U.uShaft.value.set(N[27], N[28], N[29], N[30]); U.uBack.value.set(N[43], N[44], N[45], N[46]); U.uTone.value.setRGB(N[47], N[48], N[49]); U.uDeep.value = N[50]; const P = post.uniforms; P.uGrade.value.set(N[31], N[32], N[33], N[34]); P.uShad.value.setRGB(N[35], N[36], N[37]); P.uHigh.value.setRGB(N[38], N[39], N[40]); P.uSplit.value = N[41];
    U.uPlateMix.value = e; const small = (id) => (SMALL[id] ? 1 : 0); U.uTableA.value = small(tr.from); U.uTableB.value = small(tr.to);
    rooms.mix(tr.from, tr.to, e); scene.environmentRotation.y = yaw;
  }

  // ───────────── публичный объект ─────────────
  const tierCb = [], sceneCb = [], lostCb = [], backCb = []; let inked = null, frame = 0, now0 = 0, lookDirty = true;
  const vv = V(), ndc = new THREE.Vector2(), rc = new THREE.Raycaster(), fig = V(); let popped = false;
  const stage = {
    renderer, scene, camera, root, air, lights: { key, fill, rim, hemi }, w, h, sceneId: null, SHOTS, rungs: RUNGS, q: null, prover,
    /** Образцы, которые надо скомпилировать и один раз нарисовать до игры. warmers кладут шаги, у функции может быть step — чья она; stock — материалы: ткани по видам и мелочь по шагам. */
    warmers: [], afterWarm: [], stock: { kind: () => null, kinds: [], cloth: () => [], steps: {} }, rooms, detail, wind: { value: 0 }, time: { value: 0 }, form: { value: new THREE.Vector4(0, 0, 1, 0) }, post: post.uniforms,
    /** Ступень качества, 0 … rungs.length − 1. Буферы сменит ближайший рисунок, целиком: пустого кадра нет, программы те же. */
    setRung(i) {
      const was = stage.q; i = clamp(Math.round(i) || 0, plain ? SAFE_RUNG : 0, RUNGS.length - 1); if (i === was.rung) return was; grade(i); due = true; if (stage.q.tier !== was.tier) tierCb.forEach((f) => f(stage.q.tier)); log('event', 'rung', was.rung + ' → ' + i + ' · ' + stage.q.dpr.toFixed(2)); return stage.q;
    },
    setTier(t) { if (t !== stage.q.tier) stage.setRung(rungOf(t)); },   // уровнем — для стендов
    /** Камера стоит, место не меняется: можно готовить и переключать. */
    get still() { return rig.still && tr.t >= 1 && turned === (stage._turn || 0); },
    /** Рука не на экране и камера стоит. Своё ставит main.js; до тех пор готовим без оглядки. */
    calm: () => true, lull, turn,   // turn — уступить кадр между своими кусками (shaders/turn.js)
    /** Картинка пропала · вернулась: cb({ rung, ms, tries }). Пропала раньше, чем спросили, — ответим сразу. */
    onLost(cb) { lostCb.push(cb); if (lost) cb(); }, onBack(cb) { backCb.push(cb); }, revive,
    onTier(cb) { tierCb.push(cb); }, onScene(cb) { sceneCb.push(cb); },
    /** Материал заведён: его программы собираются в фоне, пока остальное грузится (shaders/prove.js). o — предмет с этим материалом. */
    /** Прочитать цель, не останавливая видеокарту. Картинка пропала по дороге — обычная ошибка с текстом: three в этом случае отказывает молча. */
    read: (rt, w, h, buf) => renderer.readRenderTargetPixelsAsync(rt, 0, 0, w, h, buf).catch((e) => { throw e || new Error('картинка потеряна, снимок не вышел'); }),
    early: prover.early, prime: prover.prime, met: (m) => met.has(m), prove: (o) => prover.run(prover.parts(o), { hurry: () => !stage.sceneId || !root.visible, bold: true }),   // prove — собрать программы предмета, не выводя его на сцену: его уже ждут, поэтому рука не помеха
    /** Карта тени того же формата, что у ключа: у других форматов другие конвейеры. */
    depth: (light, n) => shadowSize(n, light),
    /** Только файлы места, сжатыми: видеокарту не трогаем. */
    fetch(id) { return PLACES[id] ? Promise.all([fetchPlate(PLATE_OF[id]), SMALL[id] ? fetchPlate('table') : null]) : null; },
    /** Подготовить место заранее (картинка, боке, комната): тогда setScene не ждёт ни сети, ни видеокарты. Идёт в покое; позвали место — уже не ждёт ничего. */
    async prepare(id) {
      const p = PLACES[id]; if (!p) return; if (!rush) next = id; await Promise.all([uploadPlate(PLATE_OF[id]), SMALL[id] ? uploadPlate('table') : null]); await furnish(id);
    },
    async setScene(id, { dur = .8 } = {}) {
      if (!PLACES[id]) id = 'atelier'; const my = stage._turn = (stage._turn || 0) + 1; rush++; try { await stage.prepare(id); } finally { rush--; } if (my !== stage._turn) return;
      if (tr.done) { const d = tr.done; tr.done = null; d(); }
      const first = !B, pa = blur(plate(PLATE_OF[tr.to])), pb = blur(plate(PLATE_OF[id])); A = first ? pack(id) : tr.t < 1 ? N.slice() : B; B = pack(id); tr.from = first ? id : tr.to; tr.to = id; tr.t = first || dur <= 0 ? 1 : 0; tr.dur = Math.max(.001, dur); stage.sceneId = id; turned = my; if (!SMALL[id]) home = id;
      const U = set.U, a = first ? pb : pa.tex ? pa : pb; U.tA.value = a.tex; U.tBokA.value = a.bok?.texture; U.tB.value = pb.tex; U.tBokB.value = pb.bok?.texture; U.uGlow.value.set(PLACES[tr.from].glow, PLACES[id].glow);
      if (SMALL[id]) U.tTable.value = plate('table').tex; lastPlates = [...new Set([PLATE_OF[id], ...(SMALL[id] ? ['table'] : []), ...lastPlates])].slice(0, 2); const keep = [...lastPlates, a.id]; if (tr.t < 1 && SMALL[tr.from]) keep.push('table'); if (!keep.includes('table')) U.tTable.value = pb.tex; dropPlates(keep);   // столешницу выгружаем, только когда шейдер места её больше не держит
      const sm = SMALL[id]; reach(sm ? sm.r : FIG_R, sm ? sm.floor : 4.4); if (sm) rig.free(id === 'table' ? V(0, 2.5, .22) : V(0, .62, .86), id === 'table' ? V(0, 0, 0) : V(0, .04, -.10), id === 'table' ? 30 : 34, 0);
      rooms.keep(['atelier', 'table', 'machine', next, tr.from, id].filter(Boolean));   // мастерская нужна зеркальцу, стол и машинка — каждому заказу; прочие комнаты живут, пока там стоят
      lookDirty = true; stage.fx.ambient(PLACES[id].air); log('screen', 'scene', id); sceneCb.forEach((f) => f(id));
      if (tr.t >= 1) return; return new Promise((r) => { tr.done = r; });
    },
    /** Точка мира → экран, CSS px. */
    project(p, out = { x: 0, y: 0 }) { vv.copy(p).project(camera); out.x = (vv.x * .5 + .5) * stage.w; out.y = (.5 - vv.y * .5) * stage.h; out.z = vv.z; return out; },
    /** Луч из точки экрана (CSS px). Объект общий: не хранить. */
    ray(x, y) { ndc.set(x / stage.w * 2 - 1, 1 - y / stage.h * 2); rc.setFromCamera(ndc, camera); return rc; },
    /** Экран стал другим. Буферы сменит ближайший рисунок. */
    resize(w2, h2, d) { if (d) dprMax = Math.min(d, 2); stage.w = w2; stage.h = h2; camera.aspect = w2 / h2; camera.updateProjectionMatrix(); grade(stage.q.rung); due = true; },
    update(dt, now) {
      now0 = now; stage.time.value = now; if (SMALL[stage.sceneId] && root.visible && turned === stage._turn) stage.setScene(home, { dur: 0 });   // героиня уже на виду, а место ещё стол или машинка: возвращаем прежнее, иначе свет чужой и тень обрезана краем малой карты
      rig.update(dt, now);
      if (tr.t < 1) { tr.t = Math.min(1, tr.t + dt / tr.dur); lookDirty = true; if (tr.t >= 1 && tr.done) { const d = tr.done; tr.done = null; setTimeout(d, 0); } }
      if (lookDirty || rig.setYaw !== lastYaw) { applyLook(rig.setYaw); lastYaw = rig.setYaw; lookDirty = tr.t < 1; }
      place(dt); stage.fx.update(dt, now);
    },
    /** Кадр игры. render(true) — всё с нуля в этом же кадре: для снимков и листов. */
    render(full = false) { live = true; if (!lost) shot(full === true); },
    /** Зеркальце: фигура с платьем в маленькой картинке при свете мастерской, какое бы место ни стояло. Подробно — shaders/glass.js. */
    mirror(o) { return glass.make(o); },
    warm, gate, photo, profile, memory,
    get lost() { return lost; }, safe: plain, msaa: plain ? MSAA : card.msaa, raw: plain ? (W, H) => bake.set(post.uniforms, W, H, false) : null,   // safe — безопасный режим: ни теней, ни послеобработки; raw — следующий рисунок пойдёт в свою цель W×H, цвет кадра не ставить
  };
  const grade = (i) => { if (plain) i = Math.max(i, SAFE_RUNG); const { shadow, reflect, tier: t } = RUNGS[i]; stage.q = { rung: i, tier: t, dpr: Math.min(density(i, stage.w, stage.h, dprMax), card.side / Math.max(stage.w, stage.h, 1)), shadow: plain ? 0 : shadow, reflect: plain ? 0 : reflect }; };
  let dprMax = Math.min(dpr, 2), lastYaw = 1e9, turned = 0, home = 'atelier';   // turned — последняя доведённая смена места, home — последнее место с героиней
  grade(clamp(rung | 0, 0, RUNGS.length - 1)); prover.calm = () => stage.calm();

  /** Где стоит фигура: тот, за кем следит камера, иначе дальше всех ушедший от нуля ребёнок root (героиня идёт, платье группу не двигает). */
  function place(dt = 0) {
    fig.set(0, 0, 0); let best = 0; if (rig.obj) { rig.obj.getWorldPosition(fig); } else for (const c of root.children) { const d = c.position.x ** 2 + c.position.z ** 2; if (d > best) { best = d; fig.copy(c.position); } }
    fig.y = 0; const r = key.shadow.camera.right, cy = SMALL[stage.sceneId] ? 0 : .82, step = 2 * r / key.shadow.mapSize.x * 4;
    key.target.position.set(Math.round(fig.x / step) * step, cy, Math.round(fig.z / step) * step); key.position.copy(key.target.position).addScaledVector(L.key, 6); fill.position.copy(L.fill); rim.position.copy(L.rim);
    stage.form.value.set(fig.x, fig.z, SMALL[stage.sceneId] ? 0 : 1, 0); set.rect.x = fig.x; set.rect.y = fig.z; const U = set.U, y = rig.setYaw, c = Math.cos(y), s = Math.sin(y); U.uSetRot.value.set(c, 0, -s, 0, 1, 0, s, 0, c); U.uSetInv.value.set(c, 0, s, 0, 1, 0, -s, 0, c);
    const h = stage.fx?.hit; if (h) { const l = pop(fill, h.l, -1), q = pop(rim, h.r, 1); if (l || q) popped = true; else if (popped) { popped = false; lookDirty = true; } }
    U.uFocus.value = rig.blur; U.uTime.value = post.uniforms.uTime.value = now0 % 1000;
  }
  /** Тень безопасного режима: пятно под подолом и по пятну под стопами. Подол берём с самой ткани, всё сдвинуто от ключа. */
  const soles = [], cloths = []; let cast = -1; const sp = V();
  function spots() {
    const { uBlob: { value: Q }, uBlobK: { value: K }, uSh } = set.U, lx = -L.key.x / Math.max(L.key.y, .3), lz = -L.key.z / Math.max(L.key.y, .3); let n = 0; uSh.value.y = .62; uSh.value.z = .55; for (const k of K) k.set(0, 0);
    if (!root.visible) return; const sum = root.children.reduce((s, c) => s + c.id, 0); if (sum !== cast) { cast = sum; soles.length = cloths.length = 0; root.traverse((o) => { if (/(Left|Right)(Foot|ToeBase)$/.test(o.name)) soles.push(o); else if (o.isMesh && /^garment:(skirt|tier|frill|over)/.test(o.name)) cloths.push(o); }); }
    let x0 = 9, x1 = -9, z0 = 9, z1 = -9, sy = 0, m = 0; for (const o of cloths) { if (!o.visible || !o.parent.visible) continue; const P = o.geometry.attributes.position?.array; if (P) for (let i = 0; i < P.length; i += 111) { const y = P[i + 1]; if (!(y > 0 && y < HEM)) continue; const x = P[i], z = P[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; sy += y; m++; } }
    if (m > 12) { sy /= m; const sx = (x0 + x1) / 2, sz = (z0 + z1) / 2, rx = (x1 - x0) / 2, rz = (z1 - z0) / 2, k = 1 - .5 * clamp(sy / HEM), up = sy + .16; Q[0].set(sx + lx * up, sz + lz * up, rx + sy * .5, rz + sy * .5); K[0].set(.95 * k, 0); Q[1].set(sx + lx * .03, sz + lz * .03, rx * .97 + .02, rz * .97 + .02); K[1].set(.45 * k, .95 * k); n = 2; }   // первое пятно отброшено, второе лежит прямо под подолом
    for (const o of soles) { if (n >= Q.length) break; sp.setFromMatrixPosition(o.matrixWorld); const h = clamp((sp.y - .02) / .28); Q[n].set(sp.x + lx * (sp.y + .06), sp.z + lz * (sp.y + .06), .085 + h * .12, .10 + h * .12); K[n].set(.62 * (1 - h), .75 * (1 - h) ** 2); n++; }
  }
  /** Вспышка сбоку: на миг забирает контровой этого бока. Числа места вернёт applyLook. */
  function pop(light, k, side) {
    if (k < POP.from) { if (popped) { const o = side < 0 ? 5 : 10, m = Math.max(N[o], N[o + 1], N[o + 2], 1e-4); light.intensity = m; light.color.setRGB(N[o] / m, N[o + 1] / m, N[o + 2] / m); } return false; }
    light.intensity = POP.i * k; light.color.set(POP.color); dirOf(POP.az * side, POP.el, light.position).applyAxisAngle(Yup, rig.setYaw); return true;
  }
  function reach(r, floor) { const c = key.shadow.camera; c.left = -r; c.right = r; c.top = r; c.bottom = -r; c.near = .5; c.far = 12; c.updateProjectionMatrix(); key.shadow.bias = -.00045; key.shadow.normalBias = .0045 * r; key.shadow.radius = 2.2; set.rect.z = floor; }

  /** Девушка за кулисами: крупные карты уходят с видеокарты, картинки остаются в памяти. Вернётся — three зальёт их сам. Недолго ждёт только последняя: вдруг позовут обратно. */
  let gone = null;
  function rest(who) {
    if (who.parent || dead) return; let mb = 0; const live = new Set(); scene.traverse((o) => { if (o.material?.map) live.add(o.material.map); });
    who.traverse((o) => { for (const m of [].concat(o.material || [])) for (const k in m) { const t = m[k], i = t?.isTexture && t.image; if (!i || live.has(t) || !(i.width * i.height > 4e5) || !renderer.properties.get(t).__webglInit) continue; t.dispose(); mb += i.width * i.height * 16 / 3 / 1048576; } }); if (mb) log('event', 'asleep', (who.name || 'предмет') + ' −' + mb.toFixed(0) + ' МБ');
  }
  root.addEventListener('childremoved', ({ child }) => { if (gone && gone !== child) rest(gone); gone = child; setTimeout(() => { if (gone === child) { gone = null; rest(child); } }, SLEEP_MS); });

  // ───────────── новый материал не останавливает кадр ─────────────
  // Шаги игры заводят предметы и после прогрева. Пока видеодрайвер собирает для них шейдер (в фоне), предмет ждёт за кулисами — без слоёв, — а кадры идут.
  let met = new WeakSet(); const backstage = [];
  const known = (m) => { const { back: b, near: n } = m.userData, a = prover.ready(m), c = !b || prover.ready(b), d = !n || prover.ready(n); if (!a || !c || !d) return false; met.add(m); return true; };   // у шифона слоёв три, и рисуются они все из одного предмета
  const settled = (o) => { const m = o.material; if (!Array.isArray(m)) return known(m); let ok = true; for (let i = 0; i < m.length; i++) if (!known(m[i])) ok = false; return ok; };
  const fresh = (m) => { if (!Array.isArray(m)) return !met.has(m); for (let i = 0; i < m.length; i++) if (!met.has(m[i])) return true; return false; };
  // Программа готова, а на такой раскладке вершин ещё не рисовали — пробуем предмет целиком там же, за кулисами: это пара кадров.
  const meet = (o) => { if (!o.material || !o.layers.mask || !fresh(o.material)) return; prover.compile(o, camera, scene); const ok = settled(o); if (ok && prover.proven(o)) return; const w = { o, mask: o.layers.mask, till: performance.now() + WAIT_MS, done: false }; prover.run(prover.parts(o), { hurry: () => true, bold: true }).then(() => { w.done = true; }); backstage.push(w); o.layers.mask = 0; log('event', 'shader.wait', [o.name || o.parent?.name, o.material.name || o.material.type, o.geometry.type, ok ? 'раскладка' : 'программа'].filter(Boolean).join(' ')); };
  function curtain() {
    for (let i = backstage.length - 1; i >= 0; i--) { const w = backstage[i]; if (!(w.done && settled(w.o)) && performance.now() < w.till) continue; w.o.layers.mask = w.mask; backstage.splice(i, 1); }
    scene.traverseVisible(meet);
  }

  /** Нижний край кадра — плоскость для отражённого мира: edge > 0 — точка видна в полу. Возвращает, до какой высоты виден дальний бок платья; меньше нуля — отражения в кадре нет. */
  const edge = new THREE.Vector4(), low = new THREE.Vector4(0, -1, 0, CONTACT_H), whole = new THREE.Vector4(0, 0, 0, 1), e1 = V(), e2 = V();
  function seen(cam) {
    const M = set.U.uInvVP.value, c = cam.position; e1.set(-1, -1, 1).applyMatrix4(M).sub(c); e2.set(1, -1, 1).applyMatrix4(M).sub(c); e1.cross(e2).normalize(); if (e1.y < 0) e1.negate(); edge.set(e1.x, -e1.y, e1.z, -e1.dot(c));
    const dx = fig.x - c.x, dz = fig.z - c.z, k = 1 + (FIG_R + TRAIN) / Math.max(Math.hypot(dx, dz), .01); return (edge.x * (c.x + dx * k) + edge.z * (c.z + dz * k) + edge.w) / Math.max(e1.y, 1e-4);
  }
  /** Кадр на экран. */
  function shot(full) { if (due) refit(); draw(camera, null, hdr, refl, undefined, full); }
  /** Кадр безопасного режима: одним проходом и сразу на холст (снимок — в свою цель). Тон и виньетку материалы уже знают. */
  function bare(cam, target, Hd) {
    const to = target || Hd, W = to?.width || canvas.width, H = to?.height || canvas.height, U = set.U; U.uAsp.value = W / H; U.uPx.value.set(1 / W, 1 / H); U.uRefl.value.z = 0; spots(); bake.set(post.uniforms, W, H);
    renderer.setRenderTarget(to); renderer.setClearColor(black, 1); renderer.clear(); renderer.render(scene, cam); if (!target && Hd) post.copy(Hd); renderer.setRenderTarget(null);
  }
  /** Один кадр: cam — чьими глазами, target — экран или цель снимка, Hd и Rf — рабочие цели под этот размер; Rf нет — и отражения нет.
   *  only — один проход из четырёх: 0 контакт с тенью, 1 отражение, 2 сцена, 3 итог. Так под столом рисуется самый первый кадр. */
  function draw(cam, target, Hd, Rf, chain, force, only = -1) {
    if (B) redecorate(plates.get(PLATE_OF[tr.to]));
    if (dead || !B || plain && only >= 0 && only !== 2) return; renderer.info.reset(); const U = set.U, small = !!SMALL[stage.sceneId], main = cam === camera; frame++; if (!force) { curtain(); if (main) glass.tick(now0, frame); }
    cam.updateMatrixWorld(); U.uInvVP.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse); U.uCam.value.setFromMatrixPosition(cam.matrixWorld); U.uCamSet.value.copy(U.uCam.value).applyMatrix3(U.uSetRot.value); set.cover(); U.uFig.value.copy(fig).applyMatrix3(U.uSetRot.value); set.FU.uFig.value = fig; if (plain) return bare(cam, target, Hd);
    const seeAir = air.visible, odd = frame & 1, alive = !small && root.visible && root.children.length > 0, up = alive ? seen(cam) : -1, useR = !!Rf && alive && N[21] > .02 && up > 0, blank = !filled;   // на крупном плане лифа ног в полу не видно — отражение не снимаем; blank — карта тени новая, пустая
    set.mesh.visible = air.visible = false;   // комната читает буферы пола и отражения: пока мы в них рисуем, её на сцене нет
    renderer.shadowMap.needsUpdate = false; let shade = true; U.uSh.value.y = small || !alive ? 0 : .62; U.uSh.value.z = small || !alive ? 0 : .55; U.uRefl.value.z = useR ? 1 : 0; U.tFloor.value = set.floorRT.texture;   // карта тени — в каждом кадре: через кадр по юбке в кружении бьют тёмные пятна
    if (main && inked !== stage.sceneId) { if ((small || SMALL[inked]) && key.shadow.map) { renderer.setRenderTarget(key.shadow.map); renderer.clear(); } inked = stage.sceneId; }   // только что сели за стол или встали из-за него: чужая тень на первый кадр не годится, лучше никакой
    if (!force && !blank) set.floorPass(key, L.key);   // тень на полу — с прошлого кадра: на глаз незаметно, зато всегда одинаково; для снимка — с этого
    // контакт снимаем через кадр и только с того, что ниже 42 см; карту тени — в основном кадре. Снимку она нужна раньше, для пола: там её заводит контакт, и прятать ничего нельзя
    if (alive && (only < 0 || only === 0) && (force || !odd)) { thin(root, 'floor', force ? whole : low); set.contact(scene, force); back(); } if (alive && force) shade = false; if (only === 0) { set.mesh.visible = true; air.visible = seeAir; filled = true; return; }
    if (useR && only < 2 && (force || odd || !hadR)) {
      // зеркальная камера под полом: картинка нужна только для фигуры — пол и стена уже нарисованы на заднике
      mP.setFromMatrixPosition(cam.matrixWorld); cam.getWorldDirection(mD); mU.set(0, 1, 0).applyQuaternion(cam.quaternion); mirror.position.set(mP.x, -mP.y, mP.z); mirror.up.set(mU.x, -mU.y, mU.z); vv.set(mP.x + mD.x, -(mP.y + mD.y), mP.z + mD.z); mirror.lookAt(vv);
      mirror.projectionMatrix.copy(cam.projectionMatrix); mirror.projectionMatrixInverse.copy(cam.projectionMatrixInverse); mirror.updateMatrixWorld(); U.uReflVP.value.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse);
      thin(root, 'mirror', edge); renderer.shadowMap.needsUpdate = blank && shade; renderer.setRenderTarget(Rf); renderer.setClearColor(black, 0); renderer.clear(); renderer.render(scene, mirror); back();
    }
    if (main) hadR = useR; if (only === 1) { set.mesh.visible = true; air.visible = seeAir; return; } if (force && only < 3) set.floorPass(key, L.key); renderer.shadowMap.needsUpdate = shade; filled = true;
    U.uAsp.value = Hd.width / Hd.height; U.uPx.value.set(1 / Hd.width, 1 / Hd.height); set.mesh.visible = true; air.visible = seeAir; if (only < 3) { renderer.setRenderTarget(Hd); renderer.setClearColor(black, 1); renderer.clear(); renderer.render(scene, cam); } if (only === 2) { renderer.setRenderTarget(null); return; }
    post.render(Hd, target, true, chain); renderer.setRenderTarget(null);
  }

  // ───────────── прогрев, снимок, замер ─────────────
  // Прогрев: каждая программа один раз рисуется до показа (shaders/prove.js), на сцене при этом ничего не меняется.
  const rolls = [], tag = (name, f) => { f.tag = name; return f; }, last = (name, f) => { f.after = true; return tag(name, f); }, sample = (f) => tag('образцы ' + (f.tag || f.name || f.toString().slice(0, 40)), () => { const o = typeof f === 'function' ? f() : f; if (o?.isMesh && o.material.userData.family && !rolls.includes(o.geometry)) rolls.push(o.geometry); return Array.isArray(o) ? o.map((x) => sample(x)) : o ? prover.all(o, !!o.userData.low) : null; });   // образцы можно вернуть списком функций — каждая уйдёт в свой кадр. rolls — на чём ещё шаги показывают ткань: рулон в лотке
  /** Чей это образец. Шаг подписывает его сам — f.step = 'cut'; пока подписали не все, узнаём по тексту. */
  const stepOf = (f) => { const t = String(f); return f.step || (/bolts/.test(t) ? 'fabric' : /cutSamples|own\.sample/.test(t) ? 'cut' : /machineParts/.test(t) ? 'sew' : /mesh\.clone/.test(t) ? 'decor' : 'shape'); };
  let gates = null, asked = null; const early = [];   // gates — группы дел: по одной на шаг и на каждую ткань; early — кто спросил раньше, чем прогрев начался
  /** Всё, что нужно шагу, уже пробовано. Пока ждут, эти дела идут первыми. ids — что в лотке: без них первый шаг ждёт первые SHELF тканей из списка прогрева. */
  function gate(step, ids) {
    if (!gates) return new Promise((r) => early.push(() => gate(step, ids).then(r))); const kinds = step !== 'fabric' ? [] : ids ? kindsOf(ids) : gates.first; return Promise.all([gates[step], ...kinds.map((k) => gates[k])].map((g) => prover.wait(g))).then(() => {});
  }
  const kindsOf = (ids) => [...new Set(ids.map((id) => stage.stock.kind(id)).filter(Boolean))];
  /** Очередь на весь заказ — в том порядке, в каком игрок до всего дойдёт. */
  function plan(ids, hurry) {
    const K = stage.stock, own = {}, list = kindsOf(ids), kinds = [...new Set([...list, ...K.kinds])], first = kinds.slice(0, list.length ? Math.min(SHELF, list.length) : 0), room = (id) => tag('комната ' + id, () => { if (!rooms.has(id)) rooms.make(id, PLACES[id]); }), cloth = (k) => tag('ткань ' + k, () => K.cloth(k, rolls).map((o) => sample(tag(k, () => o)))); let hand = null;
    for (const f of stage.warmers) (own[stepOf(f)] ||= []).push(sample(f)); gates = { first }; const put = (name, jobs) => { gates[name] = prover.add(prover.group(name, { hurry }), jobs); }, step = (id, before = [], after = []) => put(id, [...before, ...(K.steps[id] || []).map(sample), ...(own[id] || []), ...after]);
    step('fabric', [tag('воздух', () => prover.all(air))]); for (const k of first) put(k, [cloth(k)]); step('shape'); step('cut', [room('table')], [tag('зеркальце: фон', () => prover.parts(glass.back)), last('зеркальце: свет', () => { hand = glass.make({ w: 32, h: 40 }); hand.draw(true, false); }), last('зеркальце: тень', () => { hand.draw(true); hand.dispose(); })]);
    step('sew', [room('machine')]); step('decor'); step('reveal'); for (const k of kinds) if (!gates[k]) put(k, [cloth(k)]);
    put('tail', [tag('сцена', () => prover.all(scene)), ...stage.warmers.filter((f) => !f.once).map(sample)]);   // второй круг: что стоит на сцене спрятанным и чьи модели подъехали за это время; пробованное повторно не рисуется
    stage.warmers.push = (...list) => { for (const f of list) { Array.prototype.push.call(stage.warmers, f); if (!gates) continue; prover.add(gates[stepOf(f)], [sample(f)]); if (!f.once) prover.add(gates.tail, [sample(f)]); } return stage.warmers.length; };   // шаг завели уже после прогрева — его образцы встают в свою группу сами
    for (const f of early.splice(0)) f(); return Object.values(gates).filter((g) => g !== first);
  }
  /** Первый кадр по проходам: каждый впервые встречается с видеокартой, а вместе это четверть секунды слабого телефона. */
  async function debut() {
    const round = []; scene.traverse((o) => { if (o.boundingSphere === null && o.computeBoundingSphere) round.push(o); }); for (const o of round) { await turn(); o.computeBoundingSphere(); } for (const _ of prep(root)) await turn();
    if (due) refit(); for (let i = 0; i < 4; i++) { await turn(true); if (dead || lost && !B) return; draw(camera, null, hdr, refl, undefined, true, i); }
  }
  /** warm('title') — то, что уже стоит на сцене. warm('rest') — остальное, пока на сцену смотрят: за кадр одна программа, одна комната или один набор образцов — и только в покое (stage.calm);
   *  ids — вещи по порядку, в каком понадобятся: лоток первого шага — вперёд; hurry() — игрок уже ждёт, тогда подряд. warm() — и то и другое сразу: для отладочных входов. */
  async function warm(part, { ids = [], hurry = () => !part } = {}) {
    const ms = stage.warmMs = {}; let t = performance.now(); const lap = (k) => { const n = performance.now(); ms[k] = Math.round(n - t); t = n; };
    if (part !== 'rest') {
      const all = [], maps = new Set(); scene.traverseVisible((o) => { if (o.material && (o.isMesh || o.isPoints || o.isLine)) all.push(...prover.parts(o, o !== set.mesh)); });
      for (const { m } of all) for (const k in m) { const t = m[k]; if (t?.isTexture && t.image && !t.isRenderTargetTexture && !renderer.properties.get(t).__webglInit) maps.add(t); } for (const t of maps) { await turn(true); if (!dead) renderer.initTexture(t); } lap('maps');   // крупные картинки заезжают по одной: иначе все разом — в первой же пробе
      Object.assign(ms, await prover.run(all, { hurry: haste })); lap('proof'); await debut(); lap('draw'); if (part) { log('event', 'warm', part + ' ' + JSON.stringify(ms)); return; }
    }
    asked = { ids, hurry }; const all = plan(ids, hurry); await Promise.all(all.map((g) => prover.wait(g, false))); ms.n = all.reduce((s, g) => s + g.n, ms.n || 0); ms.slow = all.reduce((s, g) => s + g.slow, ms.slow || 0); lap('rest');
    const end = Promise.all(stage.afterWarm.map((f) => f(ids.length ? ids : undefined))).then(() => { lap('samples'); log('event', 'warm', (part || 'всё') + ' ' + JSON.stringify(ms)); }); if (!part) await end;   // образцы ждут сети: первый шаг начинается и без них
  }
  // зеркальце: свет и комната мастерской, фон — размытый задник стоящего места (у стола и машинки это она и есть)
  const glass = createGlass({ renderer, root, tri: set.tri, post, form: stage.form, tier: () => stage.q.tier, bake, glare, samples: plain ? MSAA : card.msaa, lamps: (q, d) => lamps(pack('atelier'), q, d, 0), room: () => rooms.of('atelier') || rooms.texture, plate: () => set.U.tBokB.value, depth: (light, n) => shadowSize(n, light), prime: prover.prime });
  let ph = null; const jpeg = (c, q) => new Promise((ok) => c.toBlob((b) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = () => ok(c.toDataURL('image/jpeg', q)); b ? f.readAsDataURL(b) : f.onerror(); }, 'image/jpeg', q));
  /** Снимок в карточку: свой кадр, свой размер, двойная чёткость. */
  async function photo(pw = 540, phh = 720, { shot = 'photo', zoom = 1, quality = .92, raw = false } = {}) {   // raw — холст в полном размере: для превью ссылки
    const k = !raw && stage.q.rung >= SMALL_PHOTO ? 1 : 1.5, W = Math.round(pw * k), H = Math.round(phh * k), s = SHOTS[shot] || SHOTS.photo, cam = new THREE.PerspectiveCamera(s.fov, pw / phh, .08, 60);
    if (plain) { const out = view(W, H); out.texture.name = 'photo'; ph = { W, H, Hd: null, Rf: null, out, chain: null, all: [out] }; } else { const Hd = view(W, H), Rf = view(W >> 1, H >> 1, deep), out = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false }), chain = post.chain(W >> 1, H >> 1); Hd.texture.name = 'photo.hdr'; Rf.texture.name = 'photo.reflection'; out.texture.name = 'photo'; ph = { W, H, Hd, Rf, out, chain, all: [Hd, Rf, out, ...chain] }; }   // отражение в снимке есть на любой ступени
    // у карточки соотношение сторон шире экрана: фигура по высоте, платье по ширине не режем
    const at = V(...s.at).add(fig), dir = V(...s.pos).sub(V(...s.at)).divideScalar(zoom).applyAxisAngle(Yup, rig.setYaw); cam.position.copy(at).add(dir); cam.lookAt(at); cam.updateMatrixWorld(); const U = set.U, bl = U.uFocus.value, rt0 = U.tRefl.value, px = U.uReflPx.value.clone(); U.uFocus.value = s.blur; if (ph.Rf) { U.tRefl.value = ph.Rf.texture; U.uReflPx.value.set(1 / ph.Rf.width, 1 / ph.Rf.height); }
    draw(cam, ph.out, ph.Hd, ph.Rf, ph.chain, true); U.uFocus.value = bl; U.tRefl.value = rt0; U.uReflPx.value.copy(px);
    const buf = new Uint8Array(W * H * 4), me = ph; ph = null; try { await stage.read(me.out, W, H, buf); } finally { me.all.forEach((t) => t.dispose()); }
    // дальше работает процессор: перевернуть строки, положить на холст, ужать — каждое дело в свой кадр; сжимает браузер в стороне
    await tick(); const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), im = g.createImageData(W, H); for (let y = 0; y < H; y++) im.data.set(buf.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4); await tick(); g.putImageData(im, 0, 0); if (raw) return c;
    await tick(); const o = document.createElement('canvas'); o.width = pw; o.height = phh; const og = o.getContext('2d'); og.imageSmoothingQuality = 'high'; og.drawImage(c, 0, 0, pw, phh); log('event', 'photo', pw + '×' + phh); return jpeg(o, quality);
  }
  /** Честная цена кадра: пачка кадров с ожиданием видеокарты. Возвращает мс на кадр (минимум из трёх пачек) и счётчики. */
  function profile(n = 30, step) {
    const gl = renderer.getContext(), px = new Uint8Array(4), sync = () => { renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }; let best = 1e9, cpu = 1e9, tris = 0, calls = 0; sync();
    for (let k = 0; k < 3; k++) { let c = 0; const t = performance.now(); for (let i = 0; i < n; i++) { step?.(i); const a = performance.now(); shot(false); tris = Math.max(tris, renderer.info.render.triangles); calls = Math.max(calls, renderer.info.render.calls); c += performance.now() - a; } sync(); best = Math.min(best, (performance.now() - t) / n); cpu = Math.min(cpu, c / n); }
    const i = renderer.info; return { ms: +best.toFixed(2), cpu: +cpu.toFixed(2), calls, tris, programs: i.programs.length, textures: i.memory.textures, geometries: i.memory.geometries };
  }

  /** Видеопамять, МБ: цели, текстуры, сетки, экран — и n самых тяжёлых поимённо. */
  function memory(n = 10) {
    const maps = new Set(), add = (x) => { if (x?.isTexture) maps.add(x); }, mat = (m) => { for (const k in m) add(m[k]); for (const u of [m.uniforms, m.userData?.uniforms, m.userData?.u?.uniforms]) for (const k in u) add(u[k]?.value); };
    for (const top of [scene, glass.back]) top.traverse((o) => { for (const m of [].concat(o.material || [], o.customDepthMaterial || [])) mat(m); }); for (const p of plates.values()) add(p.tex); for (const f of stage.hoard) for (const x of f()) add(x);
    return ledger.sum({ maps, scene, screen: canvas.width * canvas.height * 4 * 3, n });
  }

  // ───────────── потеря картинки ─────────────
  // Браузер на это время рисует вместо холста белый лист — прячем холст и показываем на его месте картинку места. Что игроку сказать — дело main.js (onLost, onBack).
  let veil = null, epoch = 0, built = 0, tries = 0, from = 0, coming = null;   // epoch — которая по счёту жизнь контекста, built — в которой собраны наши цели, from — ступень до потери
  function cover() {
    const r = canvas.getBoundingClientRect(), b = canvas.offsetParent?.getBoundingClientRect() || { left: 0, top: 0 }; veil ||= document.createElement('div');
    veil.style.cssText = `position:absolute;left:${r.left - b.left}px;top:${r.top - b.top}px;width:${r.width}px;height:${r.height}px;background:#cdb8a4 url(${asset((PLATE_OF[stage.sceneId] || 'atelier') + '.webp')}) center/cover;filter:brightness(.8) saturate(.8);pointer-events:none;transition:opacity .35s`; canvas.after(veil); canvas.style.visibility = 'hidden';
  }
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); if (dead) return; const again = lost; dead = lost = true; epoch++; prover.halt(); ledger.clear(); if (!again) { from = stage.q.rung; tries = 0; } log('event', 'gl.lost', again ? 'снова, посреди пересборки' : 'ступень ' + from); cover(); if (!again) lostCb.forEach((f) => f());
  });
  canvas.addEventListener('webglcontextrestored', () => { dead = false; setTimeout(revive, 0); });
  /** Собрать картинку заново. Звать можно сколько угодно раз: пересборка уже идёт — вернёт её же, контекста ещё нет — попросит его у браузера. → true, если картинка снова есть. */
  function revive() { return coming ||= rebuild().finally(() => { coming = null; }); }
  async function rebuild() {
    const t0 = performance.now(); let ok = !lost;
    while (!ok) {
      if (dead) { try { loser?.restoreContext(); } catch (e) { /* потерял сам браузер — он и вернёт */ } for (let i = 0; dead && i < ASK_MS / 50; i++) await new Promise((r) => setTimeout(r, 50)); if (dead) return false; }
      const my = epoch; tries++; try { ok = await assemble(() => my === epoch && !dead); } catch (e) { log('event', 'gl.fail', e.message); if (my === epoch) return false; }   // упала сама — ждём, пока позовут ещё раз; контекст пропал посреди сборки — начинаем с начала
    }
    if (!lost) return true; const ms = Math.round(performance.now() - t0); lost = false; log('event', 'gl.restored', ms + ' мс, попыток ' + tries + ', ступень ' + from + ' → ' + stage.q.rung);
    canvas.style.visibility = ''; if (veil) { const v = veil; veil = null; v.style.opacity = 0; setTimeout(() => v.remove(), 400); } const how = { rung: stage.q.rung, ms, tries }; backCb.forEach((f) => f(how)); if (asked) warm('rest', asked); return true;   // остальные программы дойдут в покое, как после титула
  }
  /** Одна попытка. Картинки и сетки three зальёт сам; то, что посчитала видеокарта, считаем снова. good() — контекст всё тот же. */
  async function assemble(good) {
    if (built === epoch) { hdr?.dispose(); refl?.dispose(); key.shadow.map?.depthTexture?.dispose(); key.shadow.map?.dispose(); rooms.keep([]); for (const p of plates.values()) p.bok?.dispose(); } else post.drop(); bake?.drop(); built = epoch;   // прошлая попытка упала при живом контексте — её цели ещё занимают память
    met = new WeakSet(); prover.drop(); prover.prime(scene, camera); gates = null; rooms.drop(); glass.restore(); hdr = refl = key.shadow.map = null; filled = hadR = false; stage.setRung(from + FALL + tries - 1); refit(); for (const p of plates.values()) { if (p.tex) p.tex.needsUpdate = true; p.bok = null; }
    for (const f of stage.restore) f(); for (const p of plates.values()) blur(p); for (const id of new Set([tr.from, tr.to, stage.sceneId || 'atelier'])) rooms.make(id, PLACES[id]); lookDirty = true;
    const U = set.U, a = plate(PLATE_OF[tr.from]), b = plate(PLATE_OF[tr.to]), c = a.tex ? a : b; U.tA.value = c.tex; U.tBokA.value = c.bok?.texture; U.tB.value = b.tex; U.tBokB.value = b.bok?.texture; stage.update(0, now0); await warm('title'); return good();
  }
  stage.restore = []; stage.hoard = [];   // restore — что собрать после потери картинки; hoard — у кого спросить, чьи это текстуры (memory)

  const rig = stage.rig = createRig(camera, () => ({ aspect: stage.w / stage.h })), facts = fetch(asset('plates.json')).then((r) => r.json()).catch(() => ({})), sight = fetchPlate(PLATE_OF.atelier);
  await kicked; await turn(true); stage.fx = createFx(stage); await prover.settle(turn); info = await facts; await sight;
  reach(FIG_R, 4.4); stage.resize(w, h, dpr); await turn(true); refit(); await stage.setScene('atelier', { dur: 0 }); await turn(); stage.update(0, performance.now() / 1000);
  return stage;
}

/** Временный задник, если файла нет: мягкая стена, свет слева и пол по числам DESIGN.md. */
function sketchPlate(id) {
  const c = document.createElement('canvas'); c.width = 540; c.height = 1170; const g = c.getContext('2d'), P = { atelier: ['#f3dcc0', '#cbb1a2', '#a9774f'], garden: ['#f0c49a', '#8f9fc4', '#8c8468'], opera: ['#e8b678', '#7a4a44', '#a8755a'], ball: ['#8ea4dc', '#3a3f78', '#5a5688'], winter: ['#e6f2ff', '#a9c4e4', '#b9d2ea'] }[id] || ['#e9d3b8', '#c7a98f', '#a9774f'];
  let l = g.createLinearGradient(0, 0, 540, 300); l.addColorStop(0, P[0]); l.addColorStop(1, P[1]); g.fillStyle = l; g.fillRect(0, 0, 540, 1170); l = g.createLinearGradient(0, 667, 0, 1170); l.addColorStop(0, P[2]); l.addColorStop(1, P[1]); g.fillStyle = l; g.fillRect(0, 667, 540, 503); return c;
}

/**
 * Камера. Состояние хранится как «точка взгляда + расстояние + углы», поэтому переход идёт по дуге вокруг героини, а не сквозь неё.
 * Скорость в начале перехода сохраняется: новый кадр посреди старого не дёргает. Гаснет она за brake секунд, каким бы долгим ни был новый ход:
 * иначе камера, которую на просевшем кадре застали на полном ходу, проскакивала цель и влетала внутрь платья.
 * yaw именованного кадра поворачивает вместе с камерой и всё место — будто повернулась клиентка.
 */
const BRAKE = .35;                // с — за столько гаснет скорость прерванного хода; проскочить успевает не больше 5 см на каждый метр в секунду
export function createRig(camera, view) {
  const K = ['x', 'y', 'z', 'd', 'a', 'p', 'f', 's', 'b'];   // точка взгляда, расстояние, азимут, наклон, угол обзора, поворот места, размытие
  const S = {}, S0 = {}, S1 = {}, W0 = {}, W = {}; const foll = V(), kick = { x: 0, v: 0 }, off = V(), at = V();
  let t = 1, dur = .001, done = null, pace = 0; const wrap = (a, ref) => { while (a - ref > Math.PI) a -= Math.PI * 2; while (a - ref < -Math.PI) a += Math.PI * 2; return a; };
  const from = (pos, tgt, fov, yaw, blur) => { const dx = pos.x - tgt.x, dy = pos.y - tgt.y, dz = pos.z - tgt.z, d = Math.hypot(dx, dy, dz); return { x: tgt.x, y: tgt.y, z: tgt.z, d, a: Math.atan2(dx, dz), p: Math.asin(clamp(dy / d, -1, 1)), f: fov, s: yaw, b: blur }; };
  const go = (to, d) => { if (done) { const f = done; done = null; f(); } for (const k of K) { S0[k] = S[k]; W0[k] = t < 1 ? W[k] : 0; S1[k] = to[k]; } S1.a = wrap(S1.a, S0.a); S1.s = wrap(S1.s, S0.s); t = 0; dur = Math.max(.001, d); if (d <= 0) { t = 1; for (const k of K) { S[k] = S1[k]; W[k] = 0; } return Promise.resolve(); } return new Promise((r) => { done = r; }); };
  const rig = {
    name: 'full', obj: null, setYaw: 0, blur: .12,
    /** Доехала, не дрожит и ни за кем не идёт. Дыхание не в счёт. */
    get still() { return t >= 1 && Math.abs(kick.v) + Math.abs(kick.x) * 9 < .02 && pace < .02; },
    /** Именованный кадр. yaw — поворот вокруг героини, y — сдвиг по высоте, zoom — крупнее (>1) или дальше (<1). */
    shot(name, { dur: d = .9, yaw = 0, y = 0, zoom = 1 } = {}) {
      const s = SHOTS[name] || SHOTS.full, tgt = V(...s.at), pos = V(...s.pos), a = yaw + (s.yaw || 0); pos.sub(tgt).divideScalar(zoom).add(tgt); const o = from(pos, tgt, s.fov, a, s.blur);
      if (a) { tgt.applyAxisAngle(Yup, a); o.x = tgt.x; o.z = tgt.z; o.a += a; } o.y += y; rig.name = name; log('event', 'shot', name); return go(o, d);
    },
    free(pos, target, fov = 30, d = .9) { rig.name = 'free'; return go(from(pos, target, fov, S.s || 0, .5), d); },
    follow(o) { rig.obj = o || null; }, nudge(k = 1) { kick.v += k * .9; },
    update(dt, now) {
      if (t < 1) {
        // эрмитов сплайн от текущего положения и скорости к новому кадру с нулевой скоростью
        t = Math.min(1, t + dt / dur); const t2 = t * t, t3 = t2 * t, h0 = 2 * t3 - 3 * t2 + 1, h2 = 1 - h0, g0 = (6 * t2 - 6 * t) / dur, brake = Math.min(dur, BRAKE), u = Math.min(1, t * dur / brake), h1 = (u * u * u - 2 * u * u + u) * brake, g1 = 3 * u * u - 4 * u + 1;
        for (const k of K) { S[k] = h0 * S0[k] + h1 * W0[k] + h2 * S1[k]; W[k] = g0 * (S0[k] - S1[k]) + g1 * W0[k]; } if (t >= 1 && done) { const f = done; done = null; f(); }
      }
      const o = rig.obj, x0 = foll.x, z0 = foll.z; if (o) { o.getWorldPosition(at); foll.x = damp(foll.x, at.x, 5, dt); foll.z = damp(foll.z, at.z, 5, dt); } else { foll.x = damp(foll.x, 0, 3, dt); foll.z = damp(foll.z, 0, 3, dt); } if (dt > 0) pace = Math.hypot(foll.x - x0, foll.z - z0) / dt;
      kick.v += (-150 * kick.x - 17 * kick.v) * Math.min(dt, .033); kick.x += kick.v * Math.min(dt, .033);
      const cp = Math.cos(S.p), d = S.d * (1 - kick.x * .05); off.set(Math.sin(S.a) * cp * d, Math.sin(S.p) * d, Math.cos(S.a) * cp * d); at.set(S.x + foll.x, S.y, S.z + foll.z);
      const bx = (Math.sin(now * .47) + .5 * Math.sin(now * .91 + 1.7)) * AIR.breath * d, by = (Math.sin(now * .62 + .6) + .4 * Math.sin(now * 1.13)) * AIR.breathY * d;
      camera.position.copy(at).add(off); camera.position.x += bx * Math.cos(S.a); camera.position.z -= bx * Math.sin(S.a); camera.position.y = Math.max(.02, camera.position.y + by); camera.up.set(0, 1, 0); if (S.p > 1.45) camera.up.set(-Math.sin(S.a), 0, -Math.cos(S.a)); camera.lookAt(at);
      if (Math.abs(camera.fov - S.f) > 1e-4) { camera.fov = S.f; camera.updateProjectionMatrix(); } camera.updateMatrixWorld(); rig.setYaw = S.s; rig.blur = S.b;
    },
  };
  const s = SHOTS.full; Object.assign(S, from(V(...s.pos), V(...s.at), s.fov, 0, s.blur)); for (const k of K) W[k] = 0;
  return rig;
}
