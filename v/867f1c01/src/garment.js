// garment.js — платье на живой фигуре: собирает лиф, рукава, юбку на физике, ярусы, распашной слой, отделку и декор в один объект.
// Форма меняется под пальцем плавно и без пересборки топологии; ткань и сшивание приходят волной. Платье живёт в мировых координатах.
import * as THREE from 'three';
import * as DATA from './data.js';
import { clamp, lerp, smooth, damp, ease, mulberry32, log } from './util.js';
import { SHAPE0, SNAPS, FORM, skirtGeo, skirtRow, hemOf, lenOf, neckHeight, shoulderOf, strapOf, sleeveSpan, snapTo, overAt, tiersOf } from './garment-form.js';
import { cutPatterns, cutSeams } from './garment-cut.js';
import { bodyOf } from './garment-body.js';
import { Surface } from './garment-surface.js';
import { Skirt, SKIRT } from './garment-skirt.js';
import { fastFor } from './cloth-simd.js';
import { Tier, TIER, Slope, Bed, Frill, FRILL, shadeUnder, shadeSeam, shadeFrill, shadeOver } from './garment-tier.js';
import { TOP, Bodice, Strap, Sleeve, neckWeights } from './garment-bodice.js';
import { LAY, makeTrim, Decor } from './garment-trim.js';
import { PIPE, Piping, Petticoat, Lining, rowRun, colRun } from './garment-pipe.js';
import { Shed } from './garment-shed.js';
import { STITCH, HAND, Stitches, handLine, hemLine, puckerAt, threadTone } from './garment-stitch.js';

export const LOOK = {
  follow: 18,                    // форма догоняет палец: во сколько раз за секунду (0,15–0,25 с на весь ход)
  pinned: { hug: .0075, slack: 1.05, crease: .0046, loose: .006 }, sewn: { hug: FORM.hug.sewn, slack: 1, crease: .0020, loose: .001 },   // сколотое сидит свободнее и мятое
  gores: 6, seamAt: [12, 36, 60, 84, 108, 132], overSeam: [16, 32, 48, 64, 80],   // клинья юбки и столбцы, где идут швы; то же у распашной
  lag: .002,                     // насколько деталь может отстать от общей посадки, в долях хода «сколото — сшито»
  settle: 46, join: [2, 6],      // шагов физики без рисования после новой формы: платье не падает на глазах; join — если ткань уже лежала: тело на месте или ушло
  props: 2500,                   // мс: дольше prepare моделей декора не ждёт
  slice: [4, 16], breath: 4,     // prepare: мс работы подряд — половина прошлой паузы, от и до: на медленном телефоне кадр длиннее и порция крупнее; breath — пауза, в которую встаёт кадр
  wait: .3,                      // с: столько новая героиня ждёт своего платья, прежнее на неё не кроится
  occ: { reach: 4, depth: .052 },   // соседство и глубина складки для затенения
  wave: { soft: .055, glow: 1, rag: .85 },   // край бегущей ткани; rag — насколько рваный край заходит за черту, в долях мягкости
  pins: 46,
  close: [1050, 1700],           // точек экрана на метр: ближе — полная сетка, дальше — вдвое реже по высоте; первое — лиф, рукава и бусины, второе — юбки: у них изгиб по высоте пологий
  hem: { from: .30, crisp: -.05, win: 7, reach: .24, even: .85 },   // подол: с какой доли юбки складки округляются и насколько; по скольким столбцам и на какой высоте (м) ровняется край, и насколько
  slip: { pale: .30, wait: .06, rise: .32 },   // подкладка светлее ткани на pale: сквозь шифон видна она, а не бельё; под только что лёгшим платьем цвет набирается: через wait и за rise, с
  wake: { dur: 1.5, fit: .6, bodice: [0, .50], sleeve: [.08, .66], skirt: [.36, 1], over: [.36, 1], pin: .16 },   // ветхое платье оживает: длина волны, с; за какую её долю ткань садится по фигуре; ход частей — внахлёст, чтобы граница шла по платью одной линией; на каком пути за границей вылетает булавка
  tea: [.16, .28, .50],          // насколько подкладка и нить ветхого платья теряют красный, зелёный и синий — как отделка в materials.js
  pause: .35,                    // с: пауза пальца, после которой накопленный ход щелчка сбрасывается
  neckStep: .050,                // доля высоты экрана на перелистывание выреза
  rim: .80,                      // у распашной v до этого числа — полотнище, дальше — оборки по его краю: так место на оборке помещается в (u, v) детали
};
const { FABRICS, byId } = DATA, PARTS = ['bodice', 'skirt', 'sleeve', 'over'], NUM = ['neckDepth', 'sleeve', 'puff', 'drop', 'len', 'full', 'flareAt'];
const DEF = { v: 1, seed: 1, shape: SHAPE0, fabric: { bodice: 'satin_rose', skirt: 'satin_rose', sleeve: 'satin_rose', over: 'satin_rose' }, trims: [], decor: [], craft: { cut: 0, seam: 0 }, thread: null };
/** Цвет подкладки: ткань, но светлее. */
const slipTone = (id, c = new THREE.Color()) => c.set((byId(FABRICS, id) || FABRICS[0]).color).lerp(PALE, LOOK.slip.pale), PALE = new THREE.Color('#fff');
const V = () => new THREE.Vector3(), clone = (o) => JSON.parse(JSON.stringify(o)), ms = () => performance.now(), partOf = (k) => (k.startsWith('sleeve') ? 'sleeve' : k);

/** Собрать платье: сразу или порциями — turn между ними уступает кадр (shaders/turn.js). */
export function createGarment(o) { const it = build(o); for (;;) { const r = it.next(); if (r.done) return r.value; } }
export async function growGarment(o, turn) { const it = build(o, true); for (;;) { const r = it.next(); if (r.done) return r.value; await turn(); } }

/** Сборка кусками: yield стоит перед каждым весомым. ahead — заодно снять с героини мерки, которые иначе снял бы первый же крой. */
function* build({ stage, M, heroine }, ahead = false) {
  const group = new THREE.Group(); group.name = 'garment'; if (stage && stage.root) stage.root.add(group);
  let hero = heroine, body = bodyOf(heroine), dress = clone(DEF), state = 'none', nid = 1, pinnedK = 0, fitK = 1, needWarm = 2, lain = false, now = 0;   // needWarm: 2 — уложить ткань заново, 1 — уже лежала (lain), только перенести к телу
  // показанная форма догоняет заданную: числа плавно, вырез — весами видов
  const D = { ...clone(SHAPE0), w: [1, 0, 0, 0] }, dirty = { top: true, sleeve: true, skirt: true, over: true, tier: true, cover: true };

  // ───────────── детали ─────────────
  yield; const bodice = new Bodice(body); yield; const strapL = new Strap(body, 1), strapR = new Strap(body, -1); yield; const sleeveL = new Sleeve(body, 'L'); yield; const sleeveR = new Sleeve(body, 'R'); yield;
  const skirt = new Skirt(body); yield; const over = new Skirt(body, { over: true }); yield; over.base = skirt; over.support = skirt.sup;
  skirt.surf = new Surface({ nu: skirt.nu, nv: skirt.nv, su: 2, sv: 2, seams: LOOK.seamAt }); yield; over.surf = new Surface({ nu: over.nu, nv: over.nv, su: 2, sv: 2, closed: false, seams: LOOK.overSeam }); for (const s of [skirt, over]) s.cloth.p = s.surf.points(); over.cloth.under = { cloth: skirt.cloth, u: new Float32Array(over.nu * over.nv), v: new Float32Array(over.nu * over.nv), gaps: new Float32Array(over.nu * over.nv).fill(SKIRT.gap), lift: TIER.lift };
  yield; const slope = new Slope(skirt), tiers = []; for (let i = 0; i < 3; i++) { tiers.push(new Tier(skirt, i, slope)); yield; } const bed = new Bed(skirt, slope), frills = []; for (let i = 0; i < FRILL.layers.length; i++) { frills.push(new Frill(over, skirt, i, bed)); yield; } frills[0].below = frills[1]; tiers[0].next = tiers[1]; tiers[1].next = tiers[2];
  const piece = {}, add = (key, part, surf, order) => { const m = new THREE.Mesh(surf.geo), g = new THREE.Mesh(surf.geo); surf.ver = 0; for (const x of [m, g]) { x.frustumCulled = false; x.castShadow = x.receiveShadow = true; x.onBeforeRender = (r, sc, cam) => { const [a, b] = x.bare; if (!cam.isPerspectiveCamera || cam.name === 'mirror') surf.use(2 + surf.near, a, b); else { const own = !!stage && cam === stage.camera, k = own ? surf.near : 0; if (x.material.transparent) surf.layered(k, cam.position); else if (own && view < 2) { const seen = surf.framed(cam, x); surf.use(k, Math.max(a, seen[0]), Math.min(b, seen[1])); } else surf.use(k, a, b); } }; x.onAfterRender = () => surf.use(surf.near); x.onBeforeShadow = () => surf.use(2, x.bare[0], x.bare[1]); x.bare = [0, 1]; x.name = 'garment:' + key; group.add(x); } m.renderOrder = order + .5; g.renderOrder = order; g.visible = false; piece[key] = { key, part, surf, mesh: m, ghost: g, on: true }; };
  add('skirt', 'skirt', skirt.surf, 1); tiers.forEach((t, i) => add('tier' + (i + 1), 'skirt', t.surf, 2 + (3 - i) * .1)); frills.forEach((f, i) => add('frill' + (i + 1), 'over', f.surf, 3.9 - i * .1)); add('over', 'over', over.surf, 4); add('bodice', 'bodice', bodice.surf, 3); add('strapL', 'bodice', strapL.surf, 3); add('strapR', 'bodice', strapR.surf, 3); add('sleeveL', 'sleeve', sleeveL.surf, 3.2); add('sleeveR', 'sleeve', sleeveR.surf, 3.2);
  // за шов платье получает кант и бейку, а пышная юбка — кружево из-под подола
  yield; const pipes = { bodice: new Piping(M, 'pipe'), skirt: new Piping(M, 'bind'), over: new Piping(M, 'bind-over') }, petti = new Petticoat(skirt, M), lining = new Lining(skirt, (id) => { const color = '#' + slipTone(id).getHexString(); return M ? M.trim('ribbon_satin', { color }) : new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide }); }); for (const k in pipes) group.add(pipes[k].mesh); const shed = new Shed(); group.add(petti.mesh, lining.mesh, lining.ghost, shed.mesh);
  yield; { const S = bodice.surf, a = 2 * S.sv, b = (bodice.nv - 2) * S.sv; pipes.bodice.lay([rowRun(S, a, { r: PIPE.neck }), rowRun(S, b, { r: PIPE.waist }), ...TOP.seams.map((c) => colRun(S, c, a, b, { r: PIPE.seam }))]); yield; pipes.over.lay(frills.map((f) => rowRun(f.surf, f.surf.mv - 1, { r: PIPE.bind, flat: true, fit: f.fit }))); }
  const bindTiers = () => { const key = tiers.map((t) => +t.on).join(''); if (key === bindTiers.key) return; bindTiers.key = key; pipes.skirt.lay(tiers.filter((t) => t.on).map((t) => rowRun(t.surf, t.surf.mv - 1, { r: PIPE.bind, flat: true }))); };
  // след руки: hands.cut ведёт край подола, hands.seam — строчки, сборку у талии и кант; thread — цвет нити или null (в тон)
  const stitch = new Stitches(), hands = { cut: null, seam: null, edge: null }; group.add(stitch.mesh); let thread = null, resew = true;   // resew — строчку разложить заново: true — сразу, 1 — когда крой доведён (посадка меняет её на доли миллиметра)
  const all = Object.values(piece), pieceOn = () => { piece.strapL.on = strapL.on; piece.strapR.on = strapR.on; piece.sleeveL.on = sleeveL.on; piece.sleeveR.on = sleeveR.on; piece.over.on = overK > .001; frills.forEach((f, i) => { piece['frill' + (i + 1)].on = overK > .001; }); tiers.forEach((t, i) => { piece['tier' + (i + 1)].on = t.on; }); for (const p of all) { const m = cur[p.part], g = old[p.part]; p.mesh.visible = p.on && open(p, m, p.mesh.bare); p.ghost.visible = p.on && !!g && open(p, g, p.ghost.bare); } };
  /** Какую часть детали занимает кусок по v: ярус — свою полосу. Считаем заново, только когда форма сменилась. */
  const spanOf = (p) => { const S = p.surf, A = S.uv1, w = S.mu * 2; if (p.at === S.ver && p.live === S.live) return p; p.at = S.ver; p.live = S.live; let a = 9, b = -9; for (const r of [0, S.live - 1]) for (let i = r * w + 1, e = i + w - 1; i < e; i += 8) { const v = A[i]; if (v < a) a = v; if (v > b) b = v; } p.v0 = a; p.v1 = b; return p; };
  /** Видно ли на куске хоть что-то при волне его ткани: рваный край шире мягкости на LOOK.wave.rag. out — между какими v; у оборок распашной v идёт вдоль края, они рисуются целиком. */
  const open = (p, m, out) => { out[0] = 0; out[1] = 1; const w = m.userData.u && m.userData.u.wave; if (!w) return true; const e = w.y * LOOK.wave.rag, dn = w.z > 0; if (dn ? w.x > 1 + e : w.x < -e) return true; const { v0, v1 } = spanOf(p); if (!p.key.startsWith('frill')) if (dn) out[1] = w.x + e; else out[0] = w.x - e; return dn ? v0 < w.x + e : v1 > w.x - e; };
  let overK = 0;

  // ───────────── ткань ─────────────
  const cur = {}, old = {}, wave = (m, edge, dir, glow) => { const u = m && m.userData.u; if (u && u.wave) u.wave.set(edge, LOOK.wave.soft, dir, glow); };
  /** Насколько часть сколота, 1 … 0: у ветхого платья волна «сшито» идёт по ним внахлёст. */
  const raw = { bodice: 0, sleeve: 0, skirt: 0, over: 0 }, setRaw = (f) => { pinnedK = 0; for (const p of PARTS) { const v = raw[p] = f(p); pinnedK = Math.max(pinnedK, v); for (const m of [cur[p], old[p]]) if (m && m.userData.u) m.userData.u.raw = v; } };
  /** Ветхость (PLAN.md, «Заказы с поворотом»). gran — бабушкины ткани по частям: пока у платья стоит old, ветхо то, что с ними совпадает; остальное уже перешито и свежее. */
  let gran = null; const agedAt = (part, id) => (dress.old && gran && gran[part] === id ? 1 : 0), fadeOn = (m, v) => { const u = m && m.userData.u; if (u && 'fade' in u && u.fade !== v) u.fade = v; }, fadeOf = (m) => (m && m.userData.u && m.userData.u.fade) || 0;
  /** Чья это ткань, если ещё не сказали: замена у переделки одна, значит, бабушкиной сшито большинство. */
  const guess = ({ bodice: b, skirt: s, sleeve: l, over: o }) => { const g = b === l || b === s ? b : s === l ? s : null; return g ? { bodice: g, skirt: g, sleeve: g, over: g } : { bodice: b, skirt: s, sleeve: l, over: o }; };
  const TEA = new THREE.Color(), steep = (c, k) => (k > 0 ? c.multiply(TEA.setRGB(1 - k * LOOK.tea[0], 1 - k * LOOK.tea[1], 1 - k * LOOK.tea[2])) : c);
  const makeFabric = (id, part) => { const m = M ? M.fabric(id) : new THREE.MeshStandardMaterial({ color: (byId(FABRICS, id) || FABRICS[0]).color, side: THREE.DoubleSide }); m.userData.fid = id; if (m.userData.u) m.userData.u.raw = raw[part]; fadeOn(m, agedAt(part, id)); dye(m, part); return m; };
  /** Нить: у ткани своя ручка цвета пунктира. Рукав прошит им, а лиф и юбку прошивает garment-stitch.js — там пунктир в цвет ткани, чтобы строчка не двоилась. */
  const dye = (m, part) => { const u = m && m.userData.u && m.userData.u.uniforms && m.userData.u.uniforms.uThread; if (!u) return; if (!m.userData.tone) m.userData.tone = u.value.clone(); if (part !== 'sleeve') u.value.set((byId(FABRICS, m.userData.fid) || FABRICS[0]).color); else if (thread) u.value.set(thread); else u.value.copy(m.userData.tone); };
  const setThread = (color) => { thread = color || null; for (const p of PARTS) { dye(cur[p], p); dye(old[p], p); } resew = true; };
  const apply = (part) => { for (const p of all) if (p.part === part) { p.mesh.material = cur[part]; p.mesh.customDepthMaterial = cur[part].userData.depth || undefined; if (old[part]) { p.ghost.material = old[part]; p.ghost.customDepthMaterial = old[part].userData.depth || undefined; } } };
  /** Рисунок под выкройкой: [x, y] — где метка лифа легла относительно главного мотива ткани, см; пусто — половина плитки в сторону. */
  const place = () => { const m = cur.bodice, L = m.userData.u && m.userData.u.lay; if (!L) return; if (dress.motif) M.lay(m, dress.motif); else L.set(0, 0, 1, 0); };
  const setMat = (part, id) => { if (cur[part] && cur[part].userData.fid === id) return false; cur[part] = makeFabric(id, part); if (part === 'bodice') place(); resew = true; apply(part); if (pipes[part]) pipes[part].paint(id); return true; };
  for (const p of PARTS) { yield; setMat(p, dress.fabric[p]); }
  /** Подкладка. Сквозь шифон видно боди, и оно красится в его тон — но только под тканью, которая уже лежит. В воздухе, без платья и под плотной тканью боди своё, белое.
   *  Зовётся каждый кадр: волну ткани ведёт не только setFabric, но и первая примерка (steps/fabric.js). */
  const under = { lay: 0, laid: false, own: new THREE.Color().setRGB(.883, .754, .599), a: new THREE.Color(), b: new THREE.Color() };   // lay — насколько набрался цвет, с задержкой ниже нуля; laid — платье надето сразу, без примерки; own — цвет боди из heroine.js
  const fabOf = (m) => byId(FABRICS, m.userData.fid) || FABRICS[0], sheer = (m) => fabOf(m).family === 'chiffon', shows = (m) => sheer(m) || fabOf(m).family === 'satin' && fabOf(m).tags.includes('light'), toneOf = (sk, bo, c) => { const m = shows(sk) ? sk : shows(bo) ? bo : null; return m && steep(slipTone(m.userData.fid, c), fadeOf(m)); };
  /** Какую долю боди уже закрыла новая ткань детали: волна (край, мягкость, сторона) идёт сверху или снизу; low — где на детали кончается боди. */
  const veil = (part, low) => { const u = cur[part].userData.u, w = u && u.wave; if (!w) return 1; const e = w.x - w.z * w.y * .8; return clamp((w.z < 0 ? low - e : e) / low); };
  /** Доля юбки, на которой кончается боди. */
  const hips = () => { const L = body.L; return clamp((L.waist - (L.crotch + L.knee) * .5) / Math.max(.1, skirt.geo ? skirt.geo.H : 1), .05, 1); };
  function underlay(dt) {
    if (!hero) return; { const { top, low } = on; laidOn(); if (top !== on.top || low !== on.low) cover(); } if (!hero.slip) return; const P = LOOK.slip; if (state === 'none' || !group.visible) { under.lay = -P.wait / P.rise; hero.slip(null); return; }
    const held = old.skirt || old.bodice, was = held ? toneOf(old.skirt || cur.skirt, old.bodice || cur.bodice, under.a) : null, tone = toneOf(cur.skirt, cur.bodice, under.b);   // held — под волной ещё лежит прежняя ткань, боди закрыто
    if (under.laid || held && !was) under.lay = 1; else if (held || on.top && on.low) under.lay = Math.min(1, under.lay + dt / P.rise); else under.lay = -P.wait / P.rise; under.laid = false;
    const c = was && tone ? was.lerp(tone, old.skirt ? veil('skirt', hips()) : veil('bodice', 1)) : was || tone; hero.slip(c && under.lay > 0 ? c.lerp(under.own, 1 - under.lay) : null);
  }

  // ───────────── форма ─────────────
  const fam = (part) => (byId(FABRICS, dress.fabric[part]) || FABRICS[0]).family, st = { hug: 0, slack: 1, crease: 0, loose: 0 };
  /** Где работали ножницы и игла. Обычное платье кроят и шьют целиком; у переделки — только заменённую часть и шов талии у неё, а если ничего не заменили — подол. Остальное бабушкино: ровно. */
  const worked = { bodice: true, skirt: true, over: true, waist: true };
  const touch = () => { if (!dress.old || !gran) return; const n = (p) => !!gran[p] && dress.fabric[p] !== gran[p], any = PARTS.some(n); worked.bodice = n('bodice'); worked.over = n('over'); worked.waist = worked.bodice || worked.over || n('skirt'); worked.skirt = n('skirt') || !any; };
  /** След из dress.craft: 32 числа → плавные линии. Нет следа — ровно. Нитки прежнего края уходят сразу: на общем плане строчку новому платью могут и не перекладывать. После волны платье уже не ветхое, но сшитым оно помнит то же. */
  function trace() { const c = dress.craft || {}; stitch.tails.length = 0; touch(); hands.cut = handLine(c.cutLine); hands.seam = handLine(c.seamLine); st.hand = worked.waist ? hands.seam : null; }
  const edgeOf = (part) => (worked[part] ? hands.edge : null);
  const fitting = () => { for (const k in LOOK.sewn) st[k] = lerp(LOOK.pinned[k], LOOK.sewn[k], fitK); st.sewn = fitK; return st; };
  function follow(dt) {
    const S = dress.shape, k = dt == null ? 1 : 1 - Math.exp(-LOOK.follow * dt); const sh = shoulderOf(D), sp = strapOf(D); let top = false, sl = false, sk = false; for (const n of NUM) { const d = S[n] - D[n]; if (d === 0) continue; D[n] = k === 1 || Math.abs(d) < 6e-4 ? S[n] : D[n] + d * k; if (n === 'len' || n === 'full' || n === 'flareAt') sk = true; else if (n === 'neckDepth') top = true; else sl = true; }
    if (shoulderOf(D) !== sh || strapOf(D) !== sp) top = true;   // от рукава лиф зависит только плечом и бретелью
    const nw = neckWeights(S, W4); for (let i = 0; i < 4; i++) { const d = nw[i] - D.w[i]; if (d !== 0) { D.w[i] = k === 1 || Math.abs(d) < .004 ? nw[i] : D.w[i] + d * k; top = true; } } D.neck = S.neck; if (D.tiers !== S.tiers) { D.tiers = S.tiers; dirty.tier = dirty.skirt = whole = true; } if (D.over !== S.over) { D.over = S.over; dirty.skirt = whole = true; }
    const ow = S.over ? 1 : 0; if (overK !== ow) { overK = dt == null ? ow : Math.abs(ow - overK) < .02 ? ow : lerp(overK, ow, k * .4); wave(cur.over, overK >= 1 ? 2 : overK * 1.1, 1, overK >= 1 ? 0 : LOOK.wave.glow); }
    if (top) dirty.top = dirty.cover = true; if (sl) dirty.sleeve = dirty.cover = true; if (sk) dirty.skirt = dirty.over = dirty.tier = dirty.cover = true;
  }
  const W4 = [0, 0, 0, 0], LOW = new Float32Array(96), CUTS = ['top', 'sleeve', 'skirt', 'top', 'sleeve', 'over'], cutAt = { top: -1, sleeve: -1, skirt: -1, over: -1 }; let turn = 0, whole = true;   // whole — сменились сами детали, а не числа: кроить всё сразу
  const hasOver = () => D.over || overK > 0, redo = () => { for (const k in dirty) dirty[k] = true; whole = true; };
  /** Есть ли что перекраивать. Распашная ждёт своего часа, пока её нет на платье. */
  const rough = () => dirty.top || dirty.sleeve || dirty.skirt || dirty.tier || dirty.over && hasOver();
  const drain = (gen) => { while (!gen.next().done); };
  const fits = (q) => Math.abs(cutAt[q] - fitK) < LOOK.lag || q === 'over' && !D.over && overK <= 0;
  /** Посадка меняется (fitK), а деталь помнит, под какую скроена (cutAt; NaN — сменился след руки или ткань). Перекрой дорог, а за кадр посадка уходит на доли миллиметра: отставшие детали кроим по кругу, по одному куску за кадр (cutting). all — всех разом: платье надевают сразу. */
  let cutting = null, cutPart = ''; const refit = (all) => { if (cutting) { if (cutting.next().done) cutting = null; if (!all) return; } for (let i = 0; i < CUTS.length; i++) { const q = CUTS[turn++ % CUTS.length]; if (fits(q)) continue; const off = cutAt[q] - fitK; if (!all) { cutting = tailor({ [cutPart = q]: true }); if (cutting.next().done) cutting = null; return; } if (off === off) dirty[q] = true; } };
  /** Новый след руки: детали, на которых он виден, кроятся заново. */
  const recut = () => { trace(); cutAt.top = cutAt.skirt = cutAt.over = NaN; turn = 0; };
  /** Всё, что устарело, — сейчас же. Начатый по кускам перекрой той же детали бросаем: её кроят целиком. */
  function reshape() {
    if (cutting && dirty[cutPart]) cutting = null; if (dirty.skirt && hasOver()) dirty.over = true;   // распашная лежит на юбке
    const { top, sleeve, skirt: sk, tier, cover: cv } = dirty, ov = dirty.over && hasOver(), soft = !whole && !needWarm; whole = false; for (const k in dirty) if (k !== 'over' || ov) dirty[k] = false;
    if (!soft) { drain(tailor({ top, sleeve, skirt: sk, over: ov, tier, cover: cv })); return; } if (top || sleeve || cv) drain(tailor({ top, sleeve, cover: cv })); if (!sk && !ov) return;
    const inTurn = sk && ov && skirt.cloth.load > 0; if (inTurn) pair = !pair; if (sk) if (!inTurn || pair) cutSkirt(); else dirty.skirt = true; if (ov) if (!inTurn || !pair) cutOver(); else dirty.over = true; for (const q of rings) { const n = q.list.length; q.left = n + (n - q.at % n) % n; }   // дойти до конца и ещё раз весь круг: куски ниже по списку опираются на верхние
  }
  // ───── куски кройки: каждый — [нужен ли, работа]
  const seedOf = () => dress.seed || 1, frillDim = new Float32Array(skirt.nu * skirt.nv).fill(1);   // тень оборок распашной на юбке: дорога, поэтому между перекроями помним
  const cutSkirt = () => { const F = fitting(); cutAt.skirt = fitK; skirt.setFamily(fam('skirt'), seedOf()); skirt.shape(D, F.slack, F.hug); }, cutOver = () => { const F = fitting(); cutAt.over = fitK; over.setFamily(fam('over'), seedOf()); over.shape(D, F.slack, F.hug); };
  const shade = () => { const H = skirt.cloth.th[(skirt.nv - 1) * skirt.nu]; shadeSeam(skirt.surf, H, showSkirt()); if (D.over) shadeOver(skirt.surf, frillDim); };
  /** Развёртки юбок. */
  const MAPS = [[() => true, () => { skirtUV(); skirt.surf.ver++; }], [hasOver, () => { overUV(); over.surf.ver++; }]];
  /** Что держится на распашной, а потом — что на самой юбке: ложе и оборки; ярусы, кружево с подкладкой и тени. */
  const HANG = [[hasOver, () => bed.shape()], ...[1, 0].map((i) => [hasOver, () => { frills[i].shape(D, seedOf(), edgeOf('over')); frills[i].surf.ver++; if (i) frills[i].line(LOW); }]), ...tiers.map((t) => [() => t.on || tiersOf(D).length > t.i, () => { t.shape(D, seedOf(), D.over ? LOW : null, edgeOf('skirt')); t.surf.ver++; }]),
    [() => true, () => { const H = skirt.cloth.th[(skirt.nv - 1) * skirt.nu]; bindTiers(); petti.shape(D); lining.shape(body.L, tiers[0].on); shade(); tiers.forEach((t, i) => { if (t.on) shadeUnder(t.surf, H, i && tiers[i - 1].on ? [tiers[i - 1].v1] : []); }); }], [() => D.over, () => { shadeFrill(skirt, over, frills, frillDim); shade(); over.surf.dim.fill(1); }]], ON_OVER = 3;
  /** Под пальцем юбки кроятся каждый кадр (на load > 0 — по очереди), а остальное обходим по кругу: одна развёртка и один кусок за кадр. Отстают они на несколько кадров, глаз этого не видит. left — сколько ещё не обошли. */
  const rings = [{ list: MAPS, at: 0, left: 0 }, { list: HANG, at: 0, left: 0 }], behind = () => rings[0].left + rings[1].left > 0; let pair = false;
  const catchUp = () => { for (const q of rings) while (q.left > 0) { const [on, work] = q.list[q.at++ % q.list.length]; q.left--; if (on()) { work(); break; } } formVer++; resew = resew || 1; };
  /** Кройка по кускам: yield стоит перед каждым весомым, между ними можно отдать кадр. */
  function* tailor(todo, fine = false) {   // fine — делить и саму юбку: её кроит prepare, а не живая посадка
    if (!body.warmed) yield* body.warm(); const F = fitting(); let busy = false; formVer++; resew = resew || 1; const go = function* (list, a = 0, b = list.length) { for (let i = a; i < b; i++) if (list[i][0]()) { if (busy) yield; busy = true; list[i][1](); } };
    if (todo.top) { busy = true; cutAt.top = fitK; bodice.shape(D, D.w, F); strapL.shape(D, bodice, F); strapR.shape(D, bodice, F); bodice.surf.ver++; }
    if (todo.sleeve) { if (busy) yield; cutAt.sleeve = fitK; sleeveL.shape(D, F); sleeveL.surf.ver++; busy = sleeveL.on; if (busy) yield; sleeveR.shape(D, F); sleeveR.surf.ver++; }
    if (todo.skirt) { if (busy) yield; busy = true; if (fine) { cutAt.skirt = fitK; skirt.setFamily(fam('skirt'), seedOf()); skirt.aim(D, F.slack, F.hug); yield; skirt.lay(D, F.slack); yield; skirt.lean(); } else cutSkirt(); yield* go(MAPS, 0, 1); }
    if (todo.over) { if (busy) yield; busy = true; cutOver(); yield* go(MAPS, 1, 2); yield* go(HANG, 0, ON_OVER); }
    if (todo.skirt || todo.over || todo.tier) { yield* go(HANG, ON_OVER); if (todo.skirt && (todo.over || !hasOver())) for (const q of rings) q.left = q.at = 0; }
    if (todo.cover) cover(); formVer++; resew = resew || 1; pieceOn();
  }
  // чем героиня закрыта: боди уступает лифу и юбке только там, где ткань уже легла, — в первой примерке она приходит волной
  const NECK = new Float32Array(64), COV = { top: null, bottom: null, sleeve: 0, drop: 0 }, on = { top: false, low: false };
  const laidOn = () => { const v = state !== 'none' && group.visible; on.top = v && (!!old.bodice || veil('bodice', 1) >= 1); on.low = v && (!!old.skirt || veil('skirt', hips()) >= 1); return on; };
  function cover() {
    laidOn(); if (hero && hero.cover) { if (on.top) { const k = shoulderOf(D), R = (y, u) => bodice.r(y, u); for (let i = 0; i < 64; i++) NECK[i] = neckHeight(i / 64, D.w, D.neckDepth, k, body.L, R) - .012; } COV.top = on.top ? NECK : null; COV.bottom = on.low ? hemOf(D.len, body.L).y : null; COV.sleeve = on.top ? D.sleeve : 0; COV.drop = D.drop; hero.cover(COV); }
    if (hero && hero.arms) {
      // Верхняя юбка и оборка от самой талии дают объём уже на высоте кистей.
      const layers = hasOver() ? .85 : tiersOf(D)[0] === 0 ? .94 : 0;
      const fullness = smooth(.35, 1, D.full) * (1 - .6 * D.flareAt);
      hero.arms(state === 'none' ? 0 : Math.max(fullness, layers));
    }
    if (hero && hero.calm) hero.calm(on.low ? smooth(.66, .36, hemOf(D.len, body.L).y) : 0);      // под длинной юбкой она переступает мягче: подол не разгоняется, край верхней юбки не заворачивается
  }

  // развёртка юбки: клинья с долевой посередине; x — метры поперёк ткани, y — метры вниз от талии. Длины — покоя самой ткани: на складках столбцы разной ширины, и рисунок их не чувствует
  const uvBuf = (nu, nv) => { const n = nu * nv; return { X: new Float32Array(n), Y: new Float32Array(n), gather: new Float32Array(n), edge: new Float32Array(n), hem: new Float32Array(n), layer: 1 }; }, U1 = uvBuf(skirt.nu + 1, skirt.nv), U2 = uvBuf(over.nu, over.nv), HEM = new Float32Array(skirt.nv); U1.X1 = new Float32Array(U1.X.length); U2.layer = 2; U2.hem = null;
  /** Метры от начала строки до каждого её столбца. */
  const unroll = (C, X, W) => { const { nu, nv, lu } = C; for (let r = 0; r < nv; r++) { let x = 0; for (let c = 0; c < W; c++) { X[r * W + c] = x; if (c < nu) x += Math.sqrt(lu[r * nu + c]); } } };
  const GORE = { n: LOOK.gores + 1, cell: skirt.surf.gores((f) => Math.floor((f - LOOK.seamAt[0]) / (skirt.nu / LOOK.gores)) + 1), of: null }, OVER = { n: LOOK.overSeam.length + 1, cell: over.surf.gores((f) => Math.min(LOOK.overSeam.length, Math.floor(f / LOOK.overSeam[0]))), of: null };
  /** Сколько строк юбки рисовать: под ярусами её не видно. Возвращает, где первый шов. */
  const showSkirt = () => { const a = tiersOf(D)[0] ?? 1, b = skirt.shown = a < 1 ? a + TIER.join : 1; skirt.surf.showRows(0, b); return a; };
  function skirtUV() {
    const C = skirt.cloth, { nu, nv } = C, W = nu + 1, { X, X1, Y, gather, edge, hem } = U1, hand = st.hand, bare = !tiersOf(D).length, G = LOOK.gores, per = nu / G, a0 = LOOK.seamAt[0], ga = clamp(skirt.geo.gather - 1), H = C.th[(nv - 1) * nu]; showSkirt(); unroll(C, X, W); for (let r = 0; r < nv; r++) for (let c = r * W; c < (r + 1) * W; c++) X1[c] = X[c] * skirt.room[r];
    const at = (r, c, Z) => (c < 0 ? Z[r * W + c + nu] - Z[r * W + nu] : c > nu ? Z[r * W + c - nu] + Z[r * W + nu] : Z[r * W + c]);   // столбец по кругу
    for (let r = 0; r < nv; r++) {
      const o = r * W, end = (nv - 1) * nu; for (let g = -1; g < G; g++) { const l = a0 + g * per, x0 = at(r, l, X), x1 = at(r, l + per, X); for (let c = Math.max(0, l), e = Math.min(nu, l + per - 1); c <= e; c++) {   // клин за клином: у переднего, разрезанного началом круга, две половины
        const i = o + c, q = c < nu ? c : 0, y = C.th[r * nu + q]; Y[i] = y; gather[i] = Math.min(1, smooth(.20, 0, y) * (.22 + .78 * ga) + (hand ? puckerAt(hand, c / nu) * HAND.pucker.gather * smooth(.10, 0, y) * st.sewn : 0)); edge[i] = Math.min(X[i] - x0, x1 - X[i], y + .004 + .03 * st.sewn); hem[i] = C.th[end + q] - y; } } HEM[r] = H - C.th[r * nu];
    }
    hands.edge = hemLine(hands.cut, C.girth[nv - 1], skirt.surf.mu, dress.seed || 1); skirt.surf.setUV1(skirt.us, null); GORE.of = (g, r, Z) => { const l = a0 + (g - 1) * per; return (at(r, l, Z) + at(r, l + per, Z)) / 2 - (g - 1 + G) % G * .43; }; U1.center = GORE; skirt.surf.cutEdge(bare ? edgeOf('skirt') : null, HEM, HAND.reach); skirt.surf.soften(LOOK.hem, HEM); skirt.surf.paint(U1);
  }
  function overUV() {
    const OG = LOOK.overSeam[0], C = over.cloth, { nu, nv } = C, { X, Y, gather, edge } = U2, ga = clamp(over.geo.gather - 1), n = nu - 1; unroll(C, X, nu); for (let r = 0; r < nv; r++) for (let c = 0; c < nu; c++) { const o = r * nu, i = o + c, y = C.th[i], l = Math.min(n - n % OG, c - c % OG), e = Math.min(n, l + OG); Y[i] = y; gather[i] = smooth(.20, 0, y) * (.25 + .75 * ga); edge[i] = Math.min(l > 0 && c < n - 4 ? X[i] - X[o + l] : 9, e < n && c > 3 ? X[o + e] - X[i] : 9, X[i], X[o + n] - X[i], C.th[(nv - 1) * nu + c] - y, y + .004); }
    OVER.of = (k, r, Z) => (Z[r * nu + k * OG] + Z[r * nu + Math.min(n, k * OG + OG)]) / 2 - k * .43; U2.center = OVER; over.surf.paint(U2);
  }

  // ───────────── пути ─────────────
  const O = V(), Q = V(), LL = {};
  const skirtLen = (u) => { const C = skirt.cloth, c = Math.round((u - Math.floor(u)) * C.nu) % C.nu; return C.th[(C.nv - 1) * C.nu + c]; }, bLen = (u) => bodice.len[Math.round((u - Math.floor(u)) * bodice.nu) % bodice.nu] || .3, cuffLen = (s) => () => Math.max(.04, s.Y[(s.nv - 2) * (s.nu + 1)]);
  const lastTier = () => { for (let i = 2; i >= 0; i--) if (tiers[i].on) return tiers[i]; return null; }, hemSurf = () => { const t = lastTier(); return t ? t.surf : skirt.surf; }, one = () => 1, nil = () => 0, yes = () => true, skirtVer = () => skirt.surf.ver + over.surf.ver + tiers[0].surf.ver + (overK > .5 ? .5 : 0);
  /** Верхняя из юбочных поверхностей в y метрах под талией: распашная, ярус или сама юбка. from — с какого яруса смотреть (−1 — с распашной). */
  function outer(t, y, out, from = -1) {
    const u = t - Math.floor(t); if (from < 0 && overK > .5) { const C = over.cloth, v = clamp(y / C.th[(C.nv - 1) * C.nu + (C.nu >> 2)]), op = overAt(SKIRT.over, 0, v); if (u > op && u < 1 - op) { over.surf.locate((u - op) / (1 - 2 * op), v, out); out.surf = over.surf; return out; } }
    const v = y / skirtLen(u); let s = skirt.surf; for (let i = Math.max(0, from); i < 3; i++) { const q = tiers[i]; if (q.on && v >= q.v0 && v <= q.v1) { s = q.surf; break; } } s.locate(u, v, out); out.surf = s; return out;
  }
  /** Линия отделки (стык с garment-trim.js): find(t, d, out) — место в d метрах от неё, + вниз, − вверх; v0 — где она на своей поверхности, below — что лежит ниже неё. */
  function row(id, kind, surf, v0, live, len, ver, below = null) {
    const L = { id, kind, v0, len, closed: true, grid: true, get live() { return live(); }, get surf() { return surf(); }, get ver() { return ver(); }, room: () => { const s = surf(); return Math.abs(v0() - (kind === 'neck' ? 1 : s.vRow[(s.top || 0) * s.sv])) * Math.min(len(0), len(.25), len(.5)); },
      find(t, d, out) { if (d > 0 && below) return below(t, d, out); const s = surf(); s.locate(t, v0() + d / len(t), out); out.surf = s; return out; }, at(t, pos, nor, tan) { L.find(t, 0, LL); LL.surf.sample(LL, pos, nor, tan); return LL; }, along(t, out) { L.find(t, 0, LL); return LL.surf.along(LL, out); } }; return L;
  }
  const lines = {
    neck: row('neck', 'neck', () => bodice.surf, nil, yes, bLen, () => bodice.surf.ver), waist: row('waist', 'waist', () => bodice.surf, one, yes, bLen, () => bodice.surf.ver + skirtVer(), (t, d, out) => outer(t, d, out)), hem: row('hem', 'hem', hemSurf, one, yes, skirtLen, skirtVer),
    cuffL: row('cuffL', 'cuff', () => sleeveL.surf, one, () => sleeveL.on, cuffLen(sleeveL), () => sleeveL.surf.ver), cuffR: row('cuffR', 'cuff', () => sleeveR.surf, one, () => sleeveR.on, cuffLen(sleeveR), () => sleeveR.surf.ver),
    // край распашной: от талии вниз по одному полотнищу, по низу и обратно к талии
    over: { id: 'over', kind: 'over', closed: false, get live() { return overK > .5; }, get surf() { return over.surf; }, get ver() { return skirtVer(); }, room: () => .5 * over.geo.H, find: (t, d, out) => frills[0].spot(t, d, out), wide: (t) => frills[0].wide(t), at(t, pos, nor, tan) { frills[0].spot(t, 0, LL); LL.surf.sample(LL, pos, nor, tan); return LL; }, along(t, out) { this.at(clamp(t + .004), out); this.at(clamp(t - .004), Q); return out.sub(Q).normalize(); } },
    center: { id: 'center', kind: 'center', closed: false, live: true, get surf() { return bodice.surf; }, get ver() { return bodice.surf.ver; }, room: () => .5, find(t, d, out) { bodice.surf.locate(d / .84, clamp(t), out); out.surf = bodice.surf; return out; }, at(t, pos, nor, tan) { this.find(t, 0, LL); LL.surf.sample(LL, pos, nor, tan); return LL; }, along(t, out) { this.find(t, 0, LL); bodice.surf.sample(LL, null, null, out); return out; } },
  };
  tiers.forEach((q, i) => { lines['tier' + (i + 1)] = row('tier' + (i + 1), 'tier', () => q.surf, () => q.v1 || 1, () => q.on && q !== lastTier(), skirtLen, skirtVer, (t, d, out) => outer(t, (q.v1 || 1) * skirtLen(t) + d, out, i + 1)); });
  function at(id, t, out = {}) { const L = lines[id] || lines.waist, p = out.pos || (out.pos = V()), n = out.normal || (out.normal = V()), g = out.tangent || (out.tangent = V()); L.at(t, p, n, null); L.along(t, g); return out; }
  const lengthOf = (id) => { const L = lines[id]; let s = 0; for (let i = 0; i <= 96; i++) { L.at(i / 96, O); if (i) s += O.distanceTo(Q); Q.copy(O); } return s; };

  // ───────────── отделка и декор ─────────────
  let laced = false; const trims = new Map(), decor = new Map(), fabricOf = (path) => dress.fabric[path === 'neck' || path === 'center' ? 'bodice' : path.startsWith('cuff') ? 'sleeve' : path === 'over' ? 'over' : 'skirt'];
  function sync() {
    const seen = new Set(); for (const t of dress.trims) { if (!t.id) t.id = 't' + nid++; seen.add(t.id); let x = trims.get(t.id); if (x && x.spec.kind !== t.kind) { x.dispose(); trims.delete(t.id); x = null; } if (!x) { x = makeTrim(t, M, fabricOf); x.worn = false; trims.set(t.id, x); group.add(x.mesh); } x.spec = t; x.dirty = true; x.paint(); } for (const [id, x] of trims) if (!seen.has(id)) { x.dispose(); trims.delete(id); }
    seen.clear(); for (const d of dress.decor) { if (!d.id) d.id = 'd' + nid++; seen.add(d.id); let x = decor.get(d.id); if (x && x.spec.kind !== d.kind) { x.dispose(); decor.delete(d.id); x = null; } if (!x) { x = new Decor(d, M); x.worn = false; decor.set(d.id, x); group.add(x.mesh); } x.spec = d; x.dirty = true; x.paint(); } for (const [id, x] of decor) if (!seen.has(id)) { x.dispose(); decor.delete(id); }
    for (const a of [...dress.trims, ...dress.decor]) nid = Math.max(nid, (+String(a.id).slice(1) || 0) + 1); resew = true; laced = dress.trims.some((t) => t.path === 'hem' && (LAY[t.kind] || {}).hang && Math.abs((t.t1 ?? 1) - (t.t0 || 0)) > .5);
  }
  const PART = { neck: 'bodice', waist: 'bodice', center: 'bodice', cuffL: 'sleeve', cuffR: 'sleeve', over: 'over' }, tintAll = (o, v) => o.traverse((m) => { if (m.material && !Array.isArray(m.material)) fadeOn(m.material, v); });
  /** Состарить всё, что надето: ткань, кант, бейку, кружево, пришедшую отделку. left(часть) — сколько ветхости у неё осталось на волне, 1 … 0. */
  function tint(left = one) {
    for (const p of PARTS) { const v = agedAt(p, cur[p].userData.fid) * left(p); fadeOn(cur[p], v); if (pipes[p]) fadeOn(pipes[p].mesh.material, v); if (p === 'skirt') fadeOn(petti.mesh.material, v); }
    for (const x of trims.values()) if (x.worn) tintAll(x.mesh, dress.old ? left(PART[x.spec.path] || 'skirt') : 0); for (const x of decor.values()) if (x.worn) tintAll(x.mesh, dress.old ? left(partOf(x.spec.part)) : 0);
  }
  const tierAt = (vv) => { let t = null; for (const x of tiers) if (x.on && vv >= x.v0 && vv <= x.v1) t = t && t.v1 > vv && t.i < x.i ? t : x; return t; };
  /** Поверхность, на которой сидит предмет: на ярусной юбке — верхний из ярусов в этом месте. */
  const surfFor = (part, vv) => { if (part === 'skirt') { const t = tierAt(vv); return t ? t.surf : skirt.surf; } return part === 'over' ? over.surf : part === 'sleeveR' ? sleeveR.surf : part.startsWith('sleeve') ? sleeveL.surf : bodice.surf; };
  /** Место на платье в dx м вбок и dy м вниз от точки (u, vv) детали; с лифа путь продолжается на юбку. out — L для sample плюс surf. */
  const around = (sk, vv) => { const o = Math.round(clamp(vv) * (sk.nv - 1)) * sk.nu; let s = 0; for (let c = 0; c < sk.nu; c += 8) s += Math.hypot(sk.local[(o + c) * 3], sk.local[(o + c) * 3 + 2]); return Math.max(.3, s / (sk.nu / 8) * 6.2832); };
  function spot(part, u, vv, dx, dy, out) {
    if (part === 'over') { const R = LOOK.rim; if (vv > R) { const q = (vv - R) / (1 - R) * 2, f = frills[q < 1 ? 0 : 1], c = Math.round(clamp(u) * (f.nu - 1)); out.surf = f.surf; return f.surf.locate(u + dx / f.len, q % 1 + (q >= 2 ? 1 : 0) + dy / Math.max(.03, f.w[c]), out); } const w = vv / R + dy / Math.max(.1, over.geo.H); out.surf = over.surf; return over.surf.locate(u + dx / Math.max(.3, around(over, w)), w, out); }
    let p = part, w = vv, g = .3; if (p === 'bodice') { const l = bLen(u), q = vv + dy / l; if (q > 1) { p = 'skirt'; w = (q - 1) * l / skirtLen(u); } else { w = q; g = bodice.X[Math.round(clamp(q) * (bodice.nv - 2)) * (bodice.nu + 1) + bodice.nu] || .8; } } else if (p.startsWith('sleeve')) { const sl = p === 'sleeveR' ? sleeveR : sleeveL, n1 = sl.nu + 1; w = vv + dy / Math.max(.05, sl.Y[(sl.nv - 2) * n1]); g = sl.X[(sl.nv >> 1) * n1 + sl.nu] || .3; } else w = vv + dy / skirtLen(u);
    if (p === 'skirt') g = around(skirt, w); out.surf = surfFor(p, clamp(w)); return out.surf.locate(u + dx / g, w, out);
  }
  // ───────────── строчка ─────────────
  const inv = (A, o, n, x) => { let a = 0, b = n; while (b - a > 1) { const m = (a + b) >> 1; if (A[o + m] <= x) a = m; else b = m; } return a + clamp((x - A[o + a]) / Math.max(1e-6, A[o + b] - A[o + a])); };
  const busy = (path) => dress.trims.some((t) => t.path === path && Math.abs((t.t1 ?? 1) - (t.t0 || 0)) > .4), ink = new THREE.Color(), inkOf = (part) => { if (thread) ink.set(thread); else threadTone(dress.fabric[part], ink); return waking ? ink : steep(ink, agedAt(part, dress.fabric[part])); };
  /** Разложить строчки по готовым деталям: талия, вырез, по обе стороны рельефов и подол. Где лежит отделка, строчки нет — она под ней. */
  function sew() {
    resew = false; stitch.begin(); const { at } = STITCH, W = HAND.line, seamAt = (part) => (worked[part] && hands.seam) || nil, seam = seamAt('bodice'), waist = seamAt('waist'), low = seamAt('skirt'), B = bodice, { nu, nv, X, vs } = B, w1 = nu + 1, len = (u) => { const f = (u - Math.floor(u)) * nu, a = f | 0; return lerp(B.len[a % nu], B.len[(a + 1) % nu], f - a); };
    const ring = (r, v) => { const o = r * w1, total = X[o + nu]; stitch.run(B.surf, total, true, (x, q) => { q.u = inv(X, o, nu, x % total) / nu; q.v = v(q.u); }, ink); };
    inkOf('bodice'); if (!busy('waist')) ring(nv - 2, (u) => 1 - (at + W.waist * waist(u)) / len(u)); if (!busy('neck')) ring(4, (u) => (at + W.neck * seam(u + .4)) / len(u));
    TOP.seams.forEach((c, i) => { const l = B.len[c], a = at * 1.6; for (const s of [-1, 1]) stitch.run(B.surf, l - a * 2, false, (x, q) => { const v = q.v = (a + x) / l; let r = 4; while (r < nv - 3 && vs[r + 1] < v) r++; const o = r * w1 + c, w = s > 0 ? X[o + 1] - X[o] : X[o] - X[o - 1]; q.u = (c + s * (at + W.seam * seam(i * .37 + s * .11 + x * 1.6)) / Math.max(.002, w)) / nu; }, ink); });
    const T = lastTier(), S = hemSurf(), C = skirt.cloth, total = T ? T.wide : C.girth[C.nv - 1], us = skirt.us; inkOf('skirt');
    if (!busy('hem')) stitch.run(S, total, true, (x, q) => { let u = x / total % 1; if (!T) { const f = u * C.nu, a = Math.min(C.nu - 1, f | 0); u = lerp(us[a], a + 1 < C.nu ? us[a + 1] : 1, f - a); } const edge = edgeOf('skirt'), off = edge && hands.cut ? edge(u) : 0; q.u = u; q.v = 1 - (at + W.hem * low(u * 3 + .2) + Math.max(0, off)) / (1 + off / HAND.reach) / skirtLen(u); }, ink);   // строчка, как и бейка, — по ровной линии
    stitch.fray(S, worked.skirt ? hands.cut : null, dress.seed || 1, threadTone(dress.fabric.skirt, ink)); stitch.ready();
    const R = pipes.bodice.runs[1], hs = st.hand; R.r = busy('waist') ? 0 : PIPE.waist; R.off = hs ? R.off || new Float32Array(R.at.length) : null; if (hs) for (let i = 0; i < R.at.length; i++) R.off[i] = -HAND.cord * hs(B.surf.uCol[R.at[i] % B.surf.mu]);
  }
  let formVer = 0, view = 0, waking = false, warm = false;   // warm — в этом кадре ткань догоняет тело: на первый кадр после стола работы и так больше, перекрой под посадку и строчка подождут следующего

  // ───────────── укладка и порции ─────────────
  const anew = () => { g.flare = 0; for (const x of [...trims.values(), ...decor.values(), ...tiers, ...frills, sleeveL, sleeveR]) x.fresh = true; skirt.surf.occlude(skirt.cloth.p, LOOK.occ.reach, LOOK.occ.depth, 1); if (overK > 0) over.surf.occlude(over.cloth.p, 3, LOOK.occ.depth, 1); };
  const tick = () => { skirt.step(1 / 60, now); if (overK > 0) over.step(1 / 60, now); skirt.settle(); };
  /** Ткань падает и успокаивается, пока её не видно. Уже лежала — переезжает к телу целиком. */
  function* settle() { for (const s of overK > 0 ? [skirt, over] : [skirt]) { fastFor(s.cloth); yield; } const again = needWarm < 2; needWarm = 0; if (again) skirt.moved = true; else skirt.fresh = over.fresh = true; for (let i = again ? LOOK.join[+skirt.left()] : LOOK.settle; i > 0; i--) { tick(); yield; } anew(); lain = true; }
  /** Рисуемая ткань кадра, кусками: юбка, ярусы, распашная с оборками, лиф и рукава, канты со строчкой, отделка. */
  const drape = [
    (h) => { skirt.surf.occlude(skirt.cloth.p, LOOK.occ.reach, LOOK.occ.depth); skirt.surf.spread(skirt.loose); skirt.surf.update(skirt.cloth.p); skirt.overLegs(); if (tiers[0].on) { skirt.tuckUnder(tiers[0].v0); slope.step(); } for (let i = tiers.length - 1; i >= 0; i--) tiers[i].step(h); },
    (h) => { if (overK <= 0) return; over.surf.occlude(over.cloth.p, 3, LOOK.occ.depth); over.surf.update(over.cloth.p); bed.step(); for (let i = frills.length - 1; i >= 0; i--) frills[i].step(h); },
    (h) => { const C = stage && stage.camera; if (C && C.isPerspectiveCamera) { const m = body.hip * 12, d = Math.hypot(C.position.x - body.M[m + 9], C.position.y - 1, C.position.z - body.M[m + 11]), k = stage.h * (stage.q ? stage.q.dpr : 2) / (2 * d * Math.tan(C.fov * Math.PI / 360)); view = k < LOOK.close[0] ? 2 : k < LOOK.close[1] ? 1 : 0; for (const p of all) p.surf.near = view > (p.part === 'bodice' || p.part === 'sleeve' ? 1 : 0) ? 1 : 0; } const BM = body.M; bodice.step(BM); strapL.step(BM); strapR.step(BM); sleeveL.step(BM, h); sleeveR.step(BM, h); },
    () => { const k = 1 - (raw.bodice + raw.skirt) / 2, far = bodice.surf.near === 1; pipes.bodice.step(true, 1 - raw.bodice, far); pipes.skirt.step(tiers[0].on, 1 - raw.skirt, far); pipes.over.step(overK > .5, 1 - raw.over, far); petti.step(!laced, 1 - raw.skirt, lastTier()); lining.step(true, cur.skirt, old.skirt, sheer); const on = k > .001 && (!!thread || !far); if (resew && (on || hands.cut) && !warm && (resew === true || !cutting && !behind() && CUTS.every(fits))) sew(); stitch.step(on, k); },
    (h) => { shed.step(h); for (const x of trims.values()) x.step(lines[x.spec.path], h, view); for (const x of decor.values()) x.step(spot, formVer, partLive(x.spec.part), h); },
  ];
  /** Что решает крой: форма, ткани юбок, след руки, посадка. Совпало с надетым — кроить и укладывать нечего. */
  const cutOf = () => JSON.stringify([dress.shape, fam('skirt'), fam('over'), dress.seed, dress.craft.cutLine, dress.craft.seamLine, worked, fitK]);
  /** Надеть платье. fit — посадка, в которой его покажут (0 сколото, 1 сшито): тогда ткань сразу и укладывается; null — уложится первым кадром. */
  function* dressing(d, fit = null) {
    warm = false; for (const x of anims) x.end(); follow(null); const was = lain && !cutting && !behind() && !rough() && CUTS.every(fits) ? cutOf() : '', a = clone(DEF), b = clone(d || {}); hold = 0;
    dress = { ...a, ...b, shape: { ...SHAPE0, ...(b.shape || {}) }, fabric: { ...a.fabric, ...(b.fabric || {}) }, craft: { ...a.craft, ...(b.craft || {}) } }; gran = dress.old ? guess(dress.fabric) : null; worked.bodice = worked.skirt = worked.over = worked.waist = true; shed.stop(); if (dress.old) shed.ready();
    trace(); setThread((byId(DATA.THREADS || [], dress.thread) || {}).color); for (const p of PARTS) { old[p] = null; setMat(p, dress.fabric[p]); wave(cur[p], 2, 1, 0); } place(); follow(null); if (fit != null) fitK = fit;
    const same = was && cutOf() === was; if (!same) { redo(); lain = false; needWarm = 2; } dirty.cover = true; sync(); for (const x of [...trims.values(), ...decor.values()]) x.worn = !!dress.old; tint(); if (fit != null) yield;
    if (cutting) { drain(cutting); cutting = null; } const todo = { ...dirty, over: dirty.over && hasOver() }; whole = false; for (const k in dirty) if (k !== 'over' || todo.over) dirty[k] = false; yield* tailor(todo, true); if (fit == null) return;
    if (!same) { yield; body.update(); yield* settle(); } for (const f of drape) { yield; f(1 / 60); }
  }
  /** Модели декора приезжают файлами: платье готово, когда они на нём, — иначе бант встаёт уже на виду. */
  const arrived = () => (decor.size ? Promise.race([Promise.all([...decor.values()].map((x) => x.ready)), new Promise((r) => setTimeout(r, LOOK.props))]) : Promise.resolve());
  /** Платье, которое надевают порциями: { key, gen, done, end }. hold — до этого времени платье ждёт: героиня сменилась, новое вот-вот наденут. */
  let job = null, hold = 0; const drop = () => { const j = job; job = null; if (!j || j.done) return; j.done = true; lain = false; redo(); needWarm = 2; j.end(); };
  const partLive = (part) => (part === 'over' ? overK > .5 : part.startsWith('sleeve') ? sleeveL.on : true);

  // ───────────── булавки ─────────────
  yield; const pins = makePins(LOOK.pins); pins.visible = false; group.add(pins); const PIN = []; { const r = mulberry32(11); for (let i = 0; i < LOOK.pins; i++) { if (i < 20) PIN.push({ part: 'bodice', s: () => bodice.surf, u: [.083, .25, .417, .583, .75, .917][i % 6] + (r() - .5) * .006, v: .10 + .82 * ((i / 6 | 0) + r() * .5) / 3.6, a: 1.57 + (r() - .5) * .7 }); else if (i < 34) PIN.push({ part: 'bodice', s: () => bodice.surf, u: (i - 20) / 14 + r() * .02, v: .965, a: (r() - .5) * .6 }); else PIN.push({ part: 'skirt', s: hemSurf, u: (i - 34) / 12 + r() * .03, v: .97, a: 1.57 + (r() - .5) * .5 }); } }
  const pL = {}, pX = V(), pY = V();
  function stepPins() {
    pins.visible = pinnedK > .001; if (!pins.visible) return; const a = pins.instanceMatrix.array, pt = V.p || (V.p = V()), nn = V.n || (V.n = V()), tt = V.t || (V.t = V()); PIN.forEach((q, i) => { const s = q.s(); s.locate(q.u, q.v, pL); s.sample(pL, pt, nn, tt); s.along(pL, pX); const gone = clamp((1.15 - 1.3 * raw[q.part] - q.v) / LOOK.wake.pin), k = gone <= 0 ? 1 : (1 - gone) * (1 + gone * 1.5), c = Math.cos(q.a), z = Math.sin(q.a); pX.multiplyScalar(c).addScaledVector(tt, z).addScaledVector(nn, .16).normalize(); pY.crossVectors(nn, pX).normalize(); nn.crossVectors(pX, pY); const o = i * 16, up = .0035 + gone * .10; a[o] = pX.x * k; a[o + 1] = pX.y * k; a[o + 2] = pX.z * k; a[o + 4] = pY.x * k; a[o + 5] = pY.y * k; a[o + 6] = pY.z * k; a[o + 8] = nn.x * k; a[o + 9] = nn.y * k; a[o + 10] = nn.z * k; a[o + 12] = pt.x + nn.x * up; a[o + 13] = pt.y + nn.y * up - gone * gone * .12; a[o + 14] = pt.z + nn.z * up; a[o + 15] = 1; }); pins.instanceMatrix.needsUpdate = true;
  }

  // ───────────── переходы: ткань волной, сшивание ─────────────
  const anims = []; const run = (key, dur, fn) => { for (const a of anims) if (a.key === key) a.end(); return new Promise((res) => { const a = { key, t: 0, dur: Math.max(1e-3, dur), fn, end() { if (a.over) return; a.over = true; fn(1); clearTimeout(a.safe); res(); } }; if (dur <= 0) { a.end(); return; } fn(0); a.safe = setTimeout(() => a.end(), dur * 1000 + 900); anims.push(a); }); };
  const stepAnims = (dt) => { for (let i = anims.length - 1; i >= 0; i--) { const a = anims[i]; if (!a.over) { a.t += dt; if (a.t >= a.dur) a.end(); else a.fn(a.t / a.dur); } if (a.over) anims.splice(i, 1); } };
  /** Край волны для детали: [доля пути 0..1, сторона]. Сторона +1 — ткань появляется сверху вниз. */
  function front(part, k, from) { const e = ease.inOut3(k); if (from === 'hem') return part === 'bodice' ? [1 - clamp(e * 2.2 - 1.2), -1] : part === 'sleeve' ? [clamp(e * 2.4 - 1.4), 1] : [1 - clamp(e * 1.6), -1]; if (from === 'top') return part === 'bodice' ? [clamp(e * 2.6), 1] : part === 'sleeve' ? [clamp(e * 2.2 - .15), 1] : [clamp(e * 1.55 - .55), 1]; return part === 'bodice' ? [1 - clamp(e * 1.5), -1] : part === 'sleeve' ? [clamp(e * 1.8 - .8), 1] : [clamp(e), 1]; }

  // ───────────── щелчки пальца ─────────────
  const acc = {}, mps = () => { const c = stage && stage.camera; if (!c || !c.isPerspectiveCamera) return 2.6; O.set(0, 1, 0); return 2 * c.position.distanceTo(O) * Math.tan(c.fov * Math.PI / 360); };
  const roll = (key, was, d) => { const a = acc[key] || (acc[key] = { at: -9, out: NaN }); if (now - a.at > LOOK.pause || a.out !== was) a.raw = null; a.at = now; return a; };
  const H4 = ['hem', 'side', 'neck', 'sleeve'].map((id) => ({ id, pos: V() }));

  const g = {
    group, get dress() { return dress; }, get state() { return state; }, stats: { particles: skirt.nu * skirt.nv, verts: 0, msSim: 0, msMesh: 0, slices: 0, slice: 0 },   // slices, slice — сколько порций было у последнего prepare и самая длинная, мс
     flare: 0, rustle: 0, parts: { bodice, skirt, over, tiers, frills, sleeveL, sleeveR, body: () => body },
    /** Сколько процессора можно тратить: 0 — всё, 1 — половину, 2 — треть. Ткань не замечает смены: посадка у всех уровней одна. */
    get load() { return skirt.cloth.load; }, set load(v) { skirt.cloth.load = over.cloth.load = clamp(Math.round(v) || 0, 0, 2); },
    /** Другая героиня. Кроить сразу незачем: следом надевают платье — prepare, setDress, а нет — перекроит первый кадр. */
    setHeroine(h) { drop(); hero = h; body = bodyOf(h); for (const p of [bodice, strapL, strapR, sleeveL, sleeveR]) p.body = body; sleeveL.fresh = sleeveR.fresh = true; skirt.setBody(body); over.setBody(body); cutting = null; redo(); needWarm = 2; lain = false; hold = now + LOOK.wait; underlay(0); },
    /** Надеть платье сразу. Если его уже надел prepare — почти бесплатно. */
    setDress(d) { const j = job; if (j && j.key === JSON.stringify(d)) { job = null; if (!j.done) { j.done = true; drain(j.gen); j.end(); } } else { drop(); drain(dressing(d)); } under.laid = true; },
    /**
     * Надеть платье порциями, пока его не видно — под занавесом: крой, укладка и первый кадр сетки идут кусками по LOOK.slice мс, между ними успевают кадры. Меняет платье на месте; step до конца ждёт.
     * Потом setDress с этим же платьем и setState(state) почти бесплатны. state — в каком виде покажут: 'pinned' или 'sewn'; не сказали — по платью. Крой и ткань те же, что на ней сейчас, — готово сразу.
     */
    prepare(d, { state: s } = {}) {
      drop(); const b = d || {}, sewn = s ? s === 'sewn' : !!b.old || (b.craft || {}).seam > 0 || (b.trims || []).length + (b.decor || []).length > 0, me = job = { key: JSON.stringify(d), gen: dressing(d, sewn ? 1 : 0), done: false, end: null }; g.stats.slices = g.stats.slice = 0;
      let left = ms(); return new Promise((res, rej) => { me.end = res; const go = () => { if (me.done) return; const t = ms(), room = clamp((t - left) / 2, LOOK.slice[0], LOOK.slice[1]); try { do if (me.gen.next().done) { me.done = true; arrived().then(res); return; } while (ms() - t < room); } catch (e) { rej(e); drop(); return; } left = ms(); g.stats.slices++; g.stats.slice = Math.max(g.stats.slice, left - t); setTimeout(go, LOOK.breath); }; go(); });
    },
    /** Переделка: какие ткани на платье бабушкины — по частям; ветхо то, что с ними совпадает. Без вызова считаем бабушкиным большинство. */
    aged(fabric) { if (!dress.old) return; gran = fabric ? { ...fabric } : guess(dress.fabric); if (hands.cut || hands.seam) recut(); resew = true; tint(); },
    /** Подол отпустили заметно выше: полоса от нынешнего подола до прежнего (len — прежняя длина из shape) падает к ногам и уходит. */
    shed(len) {
      if (state === 'none' || !group.visible) return; const L = body.L, was = { ...D, len }, geo = skirtGeo(was, L, skirt.skin, st.hug), H = skirt.geo.H, yaw = skirt.yaw || 0, o = { R: 0, girth: 0, hull: 0 }, m = makeFabric(dress.fabric.skirt, 'skirt'); wave(m, 2, 1, 0);
      if (shed.start(hemSurf(), hemOf(D.len, L).y - hemOf(len, L).y, m, fam('skirt'), H, (a, y) => { const u = (a - yaw) / 6.28318531; return skirtRow(Math.min(H + y, geo.H), was, L, geo, u - Math.floor(u), skirt.skin, o); })) log('event', 'shed', len.toFixed(2));
    },
    /** След руки после реза и после шва: край подола и строчки; нет линий — ровно. */
    setCraft(c) { const w = JSON.stringify([dress.craft.cutLine, dress.craft.seamLine]); dress.craft = { cut: 0, seam: 0, ...clone(c || {}) }; if (JSON.stringify([dress.craft.cutLine, dress.craft.seamLine]) !== w) recut(); }, setThread,
    /** Рисунок на лифе едет вместе с бумагой: можно звать каждый кадр, это четыре числа. */
    setMotif(at) { if (at) dress.motif = [at[0], at[1]]; else delete dress.motif; place(); },
    setShape(p) { for (const k in p) dress.shape[k] = p[k]; },
    setFabric(part, id, { dur = 1.1, from = 'waist' } = {}) {
      const list = part === 'all' ? PARTS : [part.startsWith('sleeve') ? 'sleeve' : part]; log('event', 'fabric', part + '=' + id); const go = []; for (const p of list) { const was = cur[p], change = dress.fabric[p] !== id, kin = fam(p); dress.fabric[p] = id; if (!change && was.userData.fid === id) continue; for (const a of anims) if (a.key === 'fab:' + p) a.end(); if (dur > 0) old[p] = was; setMat(p, id); go.push(p); if ((p === 'skirt' || p === 'over') && fam(p) !== kin) cutAt[p] = NaN; } for (const t of trims.values()) t.paint(); tint(); pieceOn();
      return Promise.all(go.map((p) => run('fab:' + p, dur, (k) => { if (k >= 1) { wave(cur[p], 2, 1, 0); old[p] = null; pieceOn(); return; } const [e, dir] = front(p, k, from), rag = LOOK.wave.soft * .8, x = e * 1.1 - (dir > 0 ? .04 : .06), laid = dir > 0 ? x >= 1 + rag : x <= -rag; wave(cur[p], x, dir, LOOK.wave.glow); if (old[p]) wave(old[p], laid ? 3 * dir : x - dir * rag, -dir, 0); pieceOn(); }))).then(() => {});   // rag — рваный край волны; новая ткань легла вся — от прежней не остаётся клочьев
    },
    setState(s, { dur = .9 } = {}) {
      const was = state; state = s; group.visible = s !== 'none'; if (was === 'none' && s !== 'none') needWarm = lain ? Math.max(needWarm, 1) : 2; dirty.cover = true; if (s === 'none') { under.laid = false; underlay(0); cover(); return Promise.resolve(); }
      const W = LOOK.wake, f0 = fitK, r0 = { ...raw }, end = s === 'pinned' ? 1 : 0, f1 = 1 - end, mine = dress; if (was === 'none') dur = 0; const same = f0 === f1 && PARTS.every((p) => raw[p] === end), wakes = !end && !same && !!dress.old && dur > 0; if (wakes) { dur = Math.max(dur, W.dur); touch(); } waking = wakes; resew = resew || wakes;
      return run('state', same ? 0 : dur, (k) => {
        if (wakes) { const left = (p) => 1 - clamp((k - W[p][0]) / (W[p][1] - W[p][0])); setRaw((p) => r0[p] * left(p)); if (k < 1) tint(left); else { delete mine.old; waking = false; gran = null; tint(); } } else setRaw((p) => lerp(r0[p], end, k));   // ветхое платье просыпается: шов и цвет идут вместе
        fitK = lerp(f0, f1, ease.inOut3(wakes ? Math.min(1, k / W.fit) : k)); if (!(dur > 0) && needWarm > 1) refit(true);   // ткань уже лежала — и мгновенная посадка доходит по детали за кадр
      });
    },
    handles() { const [a, b, c, d] = H4; at('hem', 0, HO); a.pos.copy(HO.pos); surfFor('skirt', .62).locate(.25, .62, LL); surfFor('skirt', .62).sample(LL, b.pos); at('neck', 0, HO); c.pos.copy(HO.pos); if (sleeveL.on) { at('cuffL', .25, HO); d.pos.copy(HO.pos); } else { const A = body.ix.armL * 12, R = body.fit.bones.armL, m = body.M, x = R[0] + .035, y = R[1] - .01, z = R[2] + .03; d.pos.set(m[A] * x + m[A + 3] * y + m[A + 6] * z + m[A + 9], m[A + 1] * x + m[A + 4] * y + m[A + 7] * z + m[A + 10], m[A + 2] * x + m[A + 5] * y + m[A + 8] * z + m[A + 11]); } return H4; },
    drag(id, dx, dy) {
      const S = dress.shape, L = body.L, k = mps(); let snap = null; const put = (n, a, x, kind) => { const was = S[n], [v, name] = kind ? snapTo(kind, clamp(x)) : [clamp(x), null]; S[n] = a.out = v; if (name && was !== v) { snap = name; log('event', 'snap', n + ':' + name); } };
      if (id === 'hem') { const a = roll('len', S.len, dy); if (a.raw == null) a.raw = S.len >= .85 ? FORM.floorGap - (S.len - .85) / .15 * .34 : hemOf(S.len, L).y; a.raw = clamp(a.raw - dy * k, FORM.floorGap - .36, hemOf(0, L).y + .02); put('len', a, a.raw >= FORM.floorGap ? lenOf(a.raw, L) : .85 + .15 * (FORM.floorGap - a.raw) / .34, 'len'); const b = roll('full', S.full, dx); if (b.raw == null) b.raw = S.full; b.raw = clamp(b.raw + dx * k / Math.max(.25, .41 * skirt.geo.H)); put('full', b, b.raw, 'full'); }
      else if (id === 'side') { const b = roll('full', S.full, dx); if (b.raw == null) b.raw = S.full; b.raw = clamp(b.raw + dx * k / Math.max(.20, .30 * skirt.geo.H)); put('full', b, b.raw, 'full'); const f = roll('flareAt', S.flareAt, dy); if (f.raw == null) f.raw = S.flareAt; f.raw = clamp(f.raw + dy * k / .60); put('flareAt', f, f.raw < .06 ? 0 : f.raw, null); }
      else if (id === 'neck') { const a = roll('neckDepth', S.neckDepth, dy); if (a.raw == null) a.raw = S.neckDepth; a.raw = clamp(a.raw + dy * k / .13); put('neckDepth', a, a.raw, null); const n = acc.nk || (acc.nk = { x: 0, at: -9 }); if (now - n.at > LOOK.pause) n.x = 0; n.at = now; n.x += dx; if (Math.abs(n.x) > LOOK.neckStep) { const N = SNAPS.neck; S.neck = N[(N.indexOf(S.neck) + (n.x > 0 ? 1 : N.length - 1)) % N.length]; n.x = 0; snap = S.neck; log('event', 'snap', 'neck:' + S.neck); } }
      else if (id === 'sleeve') { const len = body.arms.L.len, el = len * .53, end = (x) => (x < .15 ? -.01 - (.15 - x) * .4 : sleeveSpan({ ...S, sleeve: x, drop: 0 }, len, el).b), a = roll('sleeve', S.sleeve, dy); if (a.raw == null) a.raw = end(S.sleeve); a.raw = clamp(a.raw + dy * k, end(0), end(1)); let lo = 0, hi = 1; for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (end(m) < a.raw) lo = m; else hi = m; } put('sleeve', a, (lo + hi) / 2, 'sleeve'); const p = roll('puff', S.puff, dx); if (p.raw == null) p.raw = S.puff; p.raw = clamp(p.raw + dx * k / .16); put('puff', p, p.raw, null); }
      return { snap };
    },
    paths() { return Object.keys(lines).filter((id) => lines[id].live).map((id) => ({ id, length: lengthOf(id), closed: !!lines[id].closed })); }, at,
    nearestPath(ray, max = .12) { const r = ray.ray || ray; let best = null, bs = 1e9; for (const id in lines) { const L = lines[id]; if (!L.live) continue; const n = L.closed || id === 'over' ? 120 : 60; for (let i = 0; i < n; i++) { const t = i / (L.closed ? n : n - 1); L.at(t, O, Q); const d = r.distanceToPoint(O), away = Q.dot(r.direction) > .25 ? .08 : 0; if (d < max && d + away < bs) { bs = d + away; best = best || {}; best.id = id; best.t = t; best.dist = d; } } } return best; },
    pick(ray) { const r = ray.ray || ray; let best = null; for (const p of all) { if (!p.on || p.key.startsWith('strap')) continue; const h = p.surf.raycast(r.origin, r.direction, p.key === 'skirt' ? skirt.shown || 1 : 1); if (h && (!best || h.dist < best.dist)) best = { ...h, key: p.key, surf: p.surf }; } if (!best) return null; const pos = V(), normal = V(), R = LOOK.rim, k = best.key; let { v } = best; best.surf.locate(best.u, v, LL); best.surf.sample(LL, pos, normal); if (normal.dot(r.direction) > 0) normal.negate(); if (k === 'over') v *= R; else if (k.startsWith('frill')) v = R + (1 - R) * (+k[5] - 1 + clamp(v, .002, .998)) / 2; return { part: k.startsWith('tier') ? 'skirt' : k.startsWith('frill') ? 'over' : k, u: best.u, v, pos, normal }; },
    pickDecor(ray) { const r = ray.ray || ray; let id = null, near = 1e9; for (const [k, d] of decor) { if (!d.mesh.visible) continue; O.copy(d.pos); if (r.distanceToPoint(O) < Math.max(.022, d.def.size * .55 * (d.spec.scale || 1)) && O.distanceTo(r.origin) < near) { near = O.distanceTo(r.origin); id = k; } } return id; },
    addTrim(t) { const id = 't' + nid++; dress.trims.push({ t0: 0, t1: 1, color: null, ...t, id }); sync(); return id; }, setTrim(id, p) { const t = dress.trims.find((x) => x.id === id); if (!t) return; const c = p.color !== undefined && p.color !== t.color || p.kind && p.kind !== t.kind || p.path && p.path !== t.path; Object.assign(t, p, { id }); const x = trims.get(id); if (c || !x) sync(); else x.dirty = resew = true; }, removeTrim(id) { dress.trims = dress.trims.filter((t) => t.id !== id); sync(); },
    addDecor(d) { const id = 'd' + nid++; dress.decor.push({ scale: 1, rot: 0, color: null, ...d, id }); sync(); return id; }, setDecor(id, p) { const t = dress.decor.find((x) => x.id === id); if (!t) return; const c = p.color !== undefined && p.color !== t.color || p.kind && p.kind !== t.kind; Object.assign(t, p, { id }); const x = decor.get(id); if (c || !x) sync(); else x.dirty = true; }, removeDecor(id) { dress.decor = dress.decor.filter((t) => t.id !== id); sync(); },
    patterns() { follow(null); if (dirty.top) { if (cutPart === 'top') cutting = null; dirty.top = false; drain(tailor({ top: true })); } return cutPatterns(dress.shape, body.fit, (back) => bodice.flat(back)); }, seams: () => cutSeams(dress.shape, body.fit),
    wind(v3, gust = 0) { for (const c of [skirt.cloth, over.cloth]) { c.wind[0] = v3 ? v3.x : 0; c.wind[1] = v3 ? v3.y : 0; c.wind[2] = v3 ? v3.z : 0; } skirt.cloth.gust = over.cloth.gust = gust || 0; },
    /** Кадр. dt — секунды (с замедлением), t — абсолютное время. */
    step(dt, t) {
      now = t == null ? now + dt : t; if (job && !job.done || now < hold) return; stepAnims(dt); if (state === 'none' || !group.visible) { if (state !== 'none') needWarm = Math.max(needWarm, 1); g.flare = damp(g.flare, 0, 6, dt); g.rustle = damp(g.rustle, 0, 6, dt); return; }   // спрятано — не считаем: покажут — ткань переедет к телу
      if (!(dt > 0)) dt = 1e-4; const h = Math.min(dt, .05), a = ms();
      pieceOn(); body.update(); follow(h); if (needWarm > 1 || !needWarm && !warm) refit(); if (rough()) reshape(); else if (dirty.cover) { dirty.cover = false; cover(); } if (behind()) catchUp(); warm = needWarm > 0; if (needWarm) { if (cutting && needWarm > 1) { drain(cutting); cutting = null; } drain(settle()); }
      const b = ms(); skirt.step(h, now); if (overK > 0) over.step(h, now); skirt.settle(); const c = ms();
      for (const f of drape) f(h); stepPins(); underlay(h); const e = ms();
      g.flare = damp(g.flare, skirt.flare, 10, h); g.rustle = damp(g.rustle, clamp((skirt.cloth.speed - .30) / 2.2), 9, h); const s = g.stats; s.msSim = lerp(s.msSim || c - b, c - b, .08); s.msMesh = lerp(s.msMesh || e - c, e - c, .08); s.msShape = b - a; s.rawSim = c - b; s.rawMesh = e - c; s.particles = skirt.nu * skirt.nv + (overK > 0 ? over.nu * over.nv : 0); s.verts = 0; for (const p of all) if (p.on) s.verts += p.surf.count;
    },
    dispose() { for (const x of trims.values()) x.dispose(); for (const x of decor.values()) x.dispose(); for (const p of all) p.surf.geo.dispose(); for (const k in pipes) pipes[k].dispose(); petti.dispose(); lining.dispose(); stitch.dispose(); shed.dispose(); group.removeFromParent(); },
  };
  const HO = {}; follow(null); group.visible = false; if (ahead) { yield; yield* body.warm(); } return g;
}

/** Булавки: иголка и цветная головка одним мешем; живут, пока платье сколото. */
function makePins(n) {
  const need = new THREE.CylinderGeometry(.00055, .00035, .030, 5, 1).rotateZ(Math.PI / 2), head = new THREE.SphereGeometry(.0034, 8, 6).translate(-.0155, 0, 0), parts = [need.toNonIndexed(), head.toNonIndexed()], pos = [], nor = [], col = []; parts.forEach((q, i) => { pos.push(...q.attributes.position.array); nor.push(...q.attributes.normal.array); for (let k = 0; k < q.attributes.position.count; k++) col.push(...(i ? [1, 1, 1] : [.78, .80, .84])); }); const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .25, metalness: .1 }), n), c = new THREE.Color(), tones = ['#ffffff', '#ff5d7a', '#ffd35c', '#5ec7e8', '#fff3e2']; for (let i = 0; i < n; i++) m.setColorAt(i, c.set(tones[i % tones.length])); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.name = 'garment:pins'; return m;
}
