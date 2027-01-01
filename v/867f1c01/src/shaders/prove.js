// prove.js — «проба»: каждая программа встречается с видеокартой заранее, по одной и не на глазах.
// Драйвер собирает программу в четыре приёма. Текст переводит в фоне. Связывает тоже в фоне, но перевода ждёт стоя. На вопрос о ней отвечает, только разобрав всю свою очередь, — стоим мы.
// Конвейер под цель и состояние строит при первом рисунке — стоит он, а с ним кадр. Поэтому: текст отдаём сразу, связываем, когда перевод готов, спрашиваем, когда очередь пуста,
// а первый рисунок делаем сами: двойник предмета — в цель 8×8 того же формата, что у кадра. На сцену образцы не выходят и картинку не трогают.
// Очередь одна на всех. У дела есть группа — например, шаг игры, которому оно нужно: чего ждут, то и вперёд.
import * as THREE from 'three';
import { going, log } from '../util.js';

const PX = 8;            // сторона цели: считаются вершины, пикселей почти нет
const SLOW = 28;         // мс: проба ответила позже — драйвер видит программу впервые (сам ответ приходит через кадр, это около 15 мс)
const TEXT = [80, 1500]; // мс: сколько даём тексту на перевод, если спросить нельзя, и сколько ждём, если можно
const CHUNK = 6;         // мс: игрок ждёт — идём подряд, но такими кусками: между ними браузер успевает показать кадр
const BUSY = 2;          // мс: дело заняло больше — остальное ждёт следующего кадра
const LONG = 12;         // мс: такое дело на глазах у игрока — рывок, пишем в журнал, чьё оно
const REST = 4;          // столько обычных кадров проходит после долгой пробы: рывки не сливаются в один
const GIVE_UP = 9000;    // мс: программу, которая всё не готова, отпускаем — соберётся при показе
const DONE = 0x91B1;     // COMPLETION_STATUS_KHR

const nap = (ms) => new Promise((r) => setTimeout(r, ms));
/** Ближайший кадр; игра на паузе — первый после неё. Кадров нет без паузы — идём по часам. */
export const frame = async () => { await Promise.race([new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))), nap(90)]); await going(); };   // не в самом кадре, а сразу после: его рисунок уже в очереди и в счёт пробы не попадёт

/** safe — безопасный режим: ни теней, ни контакта, кадр восьмибитный; msaa — сэмплы кадра; depth(light, n) — завести источнику карту тени, как у ключа; foot — материал контакта с полом; room() — отражения места. */
export function createProver({ renderer, msaa, depth, foot, room, safe = false }) {
  const gl = renderer.getContext(), stand = new THREE.Scene(), eye = new THREE.PerspectiveCamera(30, 1, .01, 10), every = new THREE.Layers(), ball = new THREE.Sphere(), plain = new Map(), key = new THREE.DirectionalLight(), asks = !!gl.getExtension('KHR_parallel_shader_compile');
  let aim = null, seen = new Set(), life = 0; stand.name = 'proof'; stand.matrixWorldAutoUpdate = false; every.enableAll(); eye.layers.enableAll(); eye.name = 'mirror';   // по этому имени шифон рисует один слой: остальные пробуем отдельно
  key.castShadow = !safe; stand.add(key, new THREE.DirectionalLight(), new THREE.DirectionalLight(), new THREE.HemisphereLight());   // источников столько же, сколько в игре: программы выходят те же самые
  const LAMPS = stand.children.length;
  /** Отдать ход браузеру и сразу продолжить: у setTimeout в цепочке меньше 4 мс не бывает. */
  const { port1, port2 } = new MessageChannel(), turns = [], breath = () => new Promise((r) => { turns.push(r); port2.postMessage(0); }); port1.onmessage = () => turns.shift()?.();

  // ───────────── связывание ─────────────
  // three отдаёт тексты и тут же связывает программу, а видеопроцесс на связывании стоит, пока их переводят. Свои программы связываем позже — или в тот миг, когда программа понадобилась кадру.
  const link = gl.linkProgram.bind(gl), open = [], mine = new WeakSet(), met = new WeakSet(); let hold = false;   // mine — собраны здесь; met — из них те, о которых уже всё спрошено: кадр на них не встанет
  gl.linkProgram = (p) => { if (hold) open.push({ p, at: performance.now(), text: gl.getAttachedShaders(p) || [], prog: null }); else link(p); };
  function compile(o, cam = eye, scene = stand) {
    hold = true; try { renderer.compile(o, cam, scene); } finally { hold = false; }
    for (const x of [...open]) if (!x.prog) {
      const g = x.prog = renderer.info.programs.find((q) => q.program === x.p), out = () => { const i = open.indexOf(x); if (i >= 0) open.splice(i, 1); }; if (!g) { out(); link(x.p); continue; }
      const own = { getUniforms: g.getUniforms, getAttributes: g.getAttributes, isReady: g.isReady }; let tied = false; mine.add(g);
      x.tie = () => { if (tied) return; tied = true; g.isReady = own.isReady; out(); if (g.program) link(x.p); };
      const first = (k) => () => { x.tie(); g.getUniforms = own.getUniforms; g.getAttributes = own.getAttributes; met.add(g); return g[k](); };
      g.getUniforms = first('getUniforms'); g.getAttributes = first('getAttributes'); g.isReady = () => false;
    }
  }
  /** Связать до n программ, чьи тексты переведены. Звать, когда очередь видеопроцесса пуста: тогда ответ мгновенный. */
  function tie(n = 99) {
    const now = performance.now(); for (const x of [...open]) { const age = now - x.at; if (asks ? age < TEXT[1] && !x.text.every((s) => gl.getShaderParameter(s, DONE)) : age < TEXT[0]) return; x.tie(); if (!--n) return; }
  }
  /** Спросить программу обо всём, что three спросил бы в кадре. */
  const greet = (g) => { if (!met.has(g)) { g.getUniforms(); g.getAttributes(); met.add(g); } };
  /** Видеокарта всё доделала; возвращает, сколько ждали. Страницу не останавливает. */
  const idle = () => new Promise((r) => {
    const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), t0 = performance.now(); gl.flush();
    const look = () => { if (!gl.isContextLost() && s && gl.clientWaitSync(s, 0, 0) === gl.TIMEOUT_EXPIRED && performance.now() - t0 < 1500) { setTimeout(look, 3); return; } gl.deleteSync(s); r(performance.now() - t0); }; setTimeout(look, 0);
  });
  /** Программы, что отданы драйверу в обход очереди: дождаться и расспросить, пока он свободен. Дальше ими рисуют, не вставая. */
  async function settle(turn) {
    const my = life, till = performance.now() + GIVE_UP, left = () => renderer.info.programs.filter((g) => !mine.has(g) && !met.has(g)), over = () => my !== life || gl.isContextLost();
    while (asks && !over() && performance.now() < till && !left().every((g) => g.isReady())) await frame(); await idle(); for (const g of left()) { await turn(); if (over()) return; greet(g); }
  }
  // Тех, кто уже выходит на сцену, доводим вне очереди: связать, спросить — и можно показывать.
  const late = new Set(); let looking = -1;
  async function look() {
    const my = looking = life; while (late.size && my === life) { await idle(); if (my !== life) return; tie(); for (const g of late) if (met.has(g) || g.isReady()) { greet(g); late.delete(g); } if (late.size) await nap(8); } if (looking === my) looking = -1;
  }
  const hasten = (g) => { late.add(g); if (looking !== life) look(); };
  /** Можно ли рисовать материал, не останавливая кадр. Нет — программа уже в пути, спросите в следующем. */
  function ready(m) { const g = renderer.properties.get(m).currentProgram; if (!g || !mine.has(g) || met.has(g)) return true; hasten(g); return false; }

  // ───────────── что и куда рисуется ─────────────
  /** Цели: кадр (он же отражение, зеркальце, снимок и образцы), карта тени, контакт с полом. */
  function aims() {
    if (aim) return aim; stand.environment = room(); if (safe) return aim = { view: new THREE.WebGLRenderTarget(PX, PX, { samples: 4 }) }; const lamp = new THREE.DirectionalLight(); depth(key, PX); depth(lamp, PX);
    return aim = { view: new THREE.WebGLRenderTarget(PX, PX, { type: THREE.HalfFloatType, samples: msaa }), shade: lamp.shadow.map, foot: new THREE.WebGLRenderTarget(PX, PX) };
  }
  // Тени обычных предметов three рисует одним материалом на всех, и какая у него программа, решает тот, кто отбросил тень раньше: угадать её нельзя. Подменяем своими — по одному на вид
  // (сам по себе, россыпь, россыпь с цветом…): программа у каждого одна и известна заранее. Код тот же, до пикселя: картинка и цвет тени без прозрачности не нужны.
  const kindOf = (o) => (o.isInstancedMesh ? (o.instanceColor ? 2 : 1) : 0) + (o.isSkinnedMesh ? 4 : 0) + (o.morphTargetInfluences?.length ? 8 : 0), solid = (o) => { const k = kindOf(o); let d = plain.get(k); if (!d) { plain.set(k, d = new THREE.MeshDepthMaterial()); d.name = 'shade'; d.userData.solid = true; } return d; };
  const draw = renderer.renderBufferDirect; renderer.renderBufferDirect = (cam, scene, g, m, o, part) => { if (scene === null && m.isMeshDepthMaterial && !o.customDepthMaterial && !(m.alphaTest > 0)) { const d = solid(o); d.side = m.side; m = d; } draw(cam, scene, g, m, o, part); };
  /** Чем нарисуется тень предмета: та же настройка, что в getDepthMaterial. */
  function shadeOf(o, m) {
    const side = m.shadowSide ?? (m.side === THREE.DoubleSide ? THREE.DoubleSide : m.side === THREE.FrontSide ? THREE.BackSide : THREE.FrontSide), test = m.alphaToCoverage ? .5 : m.alphaTest, k = side + '|' + !!m.map + !!m.alphaMap;
    let d = o.customDepthMaterial; if (!d && !(test > 0)) { d = solid(o); d.side = side; return d; } if (!d) { d = plain.get(k); if (!d) plain.set(k, d = new THREE.MeshDepthMaterial()); } d.side = side; d.map = m.map || null; d.alphaMap = m.alphaMap || null; d.alphaTest = test; return d;
  }
  /** Сцена узнаёт свои источники света до первого кадра. Иначе тени, что рисуются раньше света, выберут программы «без света» — и так с ними и останутся. */
  const none = new THREE.Object3D(), prime = (scene, cam) => renderer.compile(none, cam, scene);
  /** Всё, что рисуется за один предмет: сам, слои шифона, тень, у стоящих на полу — контакт. */
  function parts(o, low = false) {
    const out = [], put = (m, to) => { if (m) out.push({ o, m, to }); };
    for (const m of [].concat(o.material)) { put(m, 'view'); put(m.userData.back, 'view'); put(m.userData.near, 'view'); if (o.castShadow && !safe) put(shadeOf(o, m), 'shade'); } if (low && !safe) put(foot, 'foot'); return out;
  }
  /** Предметы группы → части. Сетку, которую ещё не собрали (бейка оборок, пока оборок нет), пропускаем: у неё нет ни одного атрибута, и программа вышла бы не та. */
  const empty = (g) => { for (const _ in g.attributes) return false; return true; };
  function all(group, low) { const out = []; group.traverse((o) => { if (o.material && (o.isMesh || o.isPoints || o.isLine) && !empty(o.geometry)) out.push(...parts(o, low)); }); return out; }

  /** Двойник: тот же предмет с другим материалом. Настоящий об этом не узнаёт — ни слои, ни видимость, ни матрицы не меняем. */
  function twin(o, m) { const t = Object.create(o); t.material = m; t.children = []; t.parent = stand; t.layers = every; t.frustumCulled = false; t.visible = true; t.onBeforeRender = t.onAfterRender = () => {}; if (o.boundingSphere !== undefined) t.boundingSphere = ball; return t; }
  /** Конвейер зависит и от раскладки вершин — но только тех атрибутов, что программа читает: контакту всё равно, есть ли у платья складки. Спрашивать, когда программа уже знакома. */
  function shape(o, g) { const a = o.geometry.attributes; let s = o.isInstancedMesh ? 'I' : ''; for (const k in g.getAttributes()) { const q = k === 'instanceColor' ? o.instanceColor : k === 'instanceMatrix' ? o.instanceMatrix : a[k]; s += ' ' + k + (q ? q.itemSize + (q.isInterleavedBufferAttribute ? 'i' + q.data.stride + '.' + q.offset : '') + (q.array?.BYTES_PER_ELEMENT || 0) + (q.normalized ? 'n' : '') : '-'); } return s; }
  const sign = (o, m, to, g = renderer.properties.get(m).currentProgram) => [g.id, to, shape(o, g), m.blending, m.transparent, m.colorWrite, m.alphaToCoverage].join('|');
  /** Всё ли, чем рисуется предмет, — и цвет, и тень — уже пробовано на его раскладке. */
  const proven = (o) => parts(o).every(({ m, to }) => { const g = renderer.properties.get(m).currentProgram; return !!g && (!mine.has(g) || met.has(g)) && seen.has(sign(o, m, to, g)); });
  /** Отдать программу драйверу: текст собирается в фоне. false — такая уже пробована. Незнакомую узнаем, когда соберётся. */
  function kick(u) { aims(); u.t = twin(u.o, u.m); if (!u.m.userData.solid || !renderer.properties.get(u.m).currentProgram) compile(u.t); u.prog = renderer.properties.get(u.m).currentProgram; u.set = u.m.userData.solid ? [u.prog] : [...renderer.properties.get(u.m).programs.values()]; if (!u.prog) throw new Error('нет программы: ' + (u.m.name || u.m.type)); u.at = performance.now(); return u.set.some((g) => mine.has(g) && !met.has(g)) || !seen.has(sign(u.o, u.m, u.to, u.prog)); }   // u.set — все программы материала: у прозрачного с двумя сторонами их две, изнанка и лицо
  function shoot(u) {
    for (const g of u.set) seen.add(sign(u.o, u.m, u.to, g)); const rt = renderer.getRenderTarget(); stand.children.push(u.t); renderer.shadowMap.needsUpdate = false; renderer.setRenderTarget(aim[u.to]); renderer.render(stand, eye); renderer.setRenderTarget(rt); stand.children.length = LAMPS;
  }

  // ───────────── очередь ─────────────
  // Дело — часть предмета { o, m, to } или функция: та строит образцы и может вернуть ещё дела. f.after — рисует сама: ждёт, пока пробовано всё прежнее в её группе.
  const line = [], soon = [], groups = new Set(); let busy = -1;   // line — дела по порядку, soon — ждут драйвер
  /** Группа дел. hurry() — её ждут стоя: идём подряд; bold — рука на экране ей не помеха; first — вперёд остальных. */
  const group = (name, { hurry = () => false, bold = false, first = false } = {}) => ({ name, hurry, bold, first, asked: false, left: 0, n: 0, slow: 0, wait: [] });
  const put = (j, g) => { g.left++; groups.add(g); return { j, g }; };
  const end = ({ g }) => { if (--g.left) return; groups.delete(g); g.asked = false; for (const r of g.wait.splice(0)) r(); };
  /** Дождаться группы. Пока её ждут, она идёт первой; ask = false — просто узнать, когда закончится. */
  const wait = (g, ask = true) => (g?.left > 0 ? new Promise((r) => { if (ask) g.asked = true; g.wait.push(r); }) : Promise.resolve());
  function add(g, jobs) { if (gl.isContextLost()) return g; for (const j of jobs) line.push(put(j, g)); if (groups.size && busy !== life) work(); return g; }
  async function work() {
    const my = busy = life, alive = () => my === life && !gl.isContextLost(); let rest = 0, many = 1;
    while (groups.size && alive()) {
      const list = [...groups], asked = list.filter((g) => g.asked || g.first), pool = asked.length ? asked : list, ours = (x) => pool.includes(x.g), fast = pool.some((g) => g.hurry());
      if (fast) { await breath(); await going(); } else { await frame(); if (alive() && !pool.some((g) => g.bold) && !api.calm()) continue; } if (!alive()) break;
      // 1. достать дело: образцы — построить, программу — отдать драйверу
      const t0 = performance.now(); let did = false;
      do {
        const i = line.findIndex(ours); if (i < 0 || line[i].j.after && soon.some((x) => x.g === line[i].g)) break; const x = line.splice(i, 1)[0], t1 = performance.now(); let hangs = false; did = true;
        try { if (typeof x.j === 'function') { const more = x.j(); if (Array.isArray(more)) line.splice(i, 0, ...more.map((j) => put(j, x.g))); } else if (hangs = kick(x.j)) soon.push(x); } catch (e) { hangs = false; log('event', 'proof', e.message); }
        if (!hangs) end(x); const d = performance.now() - t1; if (d > LONG) log('event', 'proof.long', Math.round(d) + ' мс ' + (x.j.tag || x.j.m?.name || x.j.m?.type || 'дело'));
        if (fast && typeof x.j === 'function') { await breath(); if (!alive()) break; }   // модель, что уже загружена, встаёт на место обещанием: следующий образец должен увидеть её, а не заготовку
      } while (fast && performance.now() - t0 < CHUNK);
      if (!fast && performance.now() - t0 > BUSY || !open.length && !soon.some(ours)) continue;   // дело вышло длинным — на этот кадр хватит
      // 2. связать, спросить, нарисовать — когда видеопроцесс разобрал всё прежнее
      await idle(); if (!alive()) break; tie(fast ? 6 : 1); if (!fast && rest-- > 0) continue;
      const shot = [], now = performance.now();
      for (let i = 0; i < soon.length && shot.length < many; i++) {
        const x = soon[i], u = x.j; if (!ours(x) || !u.set.every((g) => met.has(g) || g.isReady()) && now - u.at < GIVE_UP) continue; soon.splice(i--, 1);
        try { u.set.forEach(greet); if (seen.has(sign(u.o, u.m, u.to, u.prog))) { end(x); continue; } shoot(u); shot.push(x); } catch (e) { log('event', 'proof', e.message); end(x); }
      }
      if (shot.length) { const ms = await idle(); many = !fast || ms > SLOW ? 1 : Math.min(4, many + 1); if (ms > SLOW) rest = REST; for (const x of shot) { x.g.n++; if (ms > SLOW) x.g.slow++; api.tape?.push([x.j.o.name || '', x.j.m.name || x.j.m.type, x.j.to, Math.round(ms), shot.length]); if (my === life) end(x); } } else if (fast && !did) await nap(3);
    }
    if (busy === my) busy = -1;
  }

  const api = {
    parts, all, group, add, wait, ready, proven, prime, idle, settle, sign, solid, calm: () => true, tape: null,   // calm() — рука не на экране, камера стоит; tape = [] — записывать, сколько стоила каждая проба
    get seen() { return seen; },
    /** Предмет вышел на сцену с программой, которой ещё нет: то же, что renderer.compile, но видеокарта перевода не ждёт. */
    compile(o, cam, scene) { compile(o, cam, scene); },
    /** Материал только что завели: пусть программа собирается, пока грузится остальное. */
    early(o) { try { for (const u of parts(o)) { kick(u); if (mine.has(u.prog) && !met.has(u.prog)) hasten(u.prog); } } catch (e) { log('event', 'proof', e.message); } },
    /** Выполнить дела вне очереди и дождаться. Дело — часть предмета или функция (может вернуть ещё дела). */
    async run(jobs, how) { const g = add(group('', { first: true, ...how }), jobs); await wait(g); return { n: g.n, slow: g.slow }; },
    /** Картинка потеряна: очередь распущена, кто ждал — идёт дальше. */
    halt() { life++; line.length = soon.length = open.length = 0; late.clear(); for (const g of [...groups]) { groups.delete(g); g.left = 0; g.asked = false; for (const r of g.wait.splice(0)) r(); } },
    /** После потери контекста конвейеров нет — знакомимся заново. */
    drop() { api.halt(); seen = new Set(); aim = null; key.shadow.map = null; },
  };
  return api;
}
