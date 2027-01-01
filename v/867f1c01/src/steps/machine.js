// steps/machine.js — швейная машинка (тред «Руки»): эмаль айвори, пудровая вставка, латунь — по эскизу «Арта».
// Игла в (0, 0, 0), платформа y = 0, рукав вправо, лицом к +Z. Корпус свой; MACHINE.model = true — вместо него assets/props/machine.glb «Арта» (те же размеры, маховик и регулятор узлами).
// Игла, лапка, маховик, рычаг нити и регулятор всегда свои: они двигаются от одной фазы.
import * as THREE from 'three';
import { loft, plate, roundRect, merge, turned, makeSpool, makeSpools, makePincushion, scrollTexture, loadProp, whole } from './handkit.js';
import { clamp, lerp, smooth, damp, ease, TAU } from '../util.js';

/** Размеры и ход, м. */
export const MACHINE = {
  head: { x: .0215, z: .0235, y0: .0640, y1: .1520 },
  needle: { len: .040, r: .00135, mid: .0040, amp: .0135 },   // кончик: mid ± amp, при фазе 0 — внизу
  lever: { y: .1090, amp: .0125, lag: .58, z: .0355 },        // глазок рычага: середина, размах, отставание по фазе
  foot: { up: .0070, hop: .0009 },                            // подъём лапки и подскок на подаче
  wheel: { x: .1290, y: .1150, r: .0360 },
  spool: { x: .0540, y: .1425 }, cushion: { x: .1120, z: .0470, k: .72 },
  model: false,
  ivory: '#f4e8d2', rose: '#c98783', dark: '#3a2622',
};
/** Катушки на выбор: полёт до штыря, высота дуги, прыжок при встрече; уезжают вправо: за сколько, как далеко, с каким отставанием друг от друга. */
const RACK = { fly: .40, arc: .072, hop: .012, go: .40, far: .20, lag: .028, bob: .0022, held: [.011, .16] };
const POLY = (keys) => (u) => { let i = 1; while (i < keys.length - 1 && keys[i][0] < u) i++; const [a, x] = keys[i - 1], [b, y] = keys[i]; return lerp(x, y, smooth(a, b, u)); };
const sp = (c, e) => Math.sign(c) * Math.abs(c) ** e;

export const createMachine = (M) => whole(buildMachine(M));
/** То же по частям: на каждом yield можно отдать кадр. */
export function* buildMachine(M) {
  const G = new THREE.Group(), D = MACHINE, body = new THREE.Group(), own = new THREE.Group(); G.name = 'machine'; G.add(body); body.add(own);
  const enamel = (c, r = .30) => new THREE.MeshPhysicalMaterial({ color: c, roughness: r, clearcoat: 1, clearcoatRoughness: .10 }), ivory = enamel(D.ivory), rose = enamel(D.rose, .34), brass = M.prop('brass'), steel = M.prop('steel'), dark = new THREE.MeshStandardMaterial({ color: D.dark, roughness: .9 }); brass.roughness = .24; steel.color.set('#d3d7dd'); steel.metalness = .66; steel.roughness = .30; const bright = new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: .30, roughness: .20 });
  let gilt = null; const gold = [], trim = [], put = (g, m, to = G) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
  const cyl = (r0, r1, h, seg = 24) => new THREE.CylinderGeometry(r1, r0, h, seg).translate(0, h / 2, 0);

  // ── корпус: стойка и рукав одной протяжкой, голова, платформа ──
  const path = [[.1020, 0, 0], [.1020, .030, 0], [.1003, .064, 0], [.0956, .096, 0], [.0826, .1170, 0], [.0630, .1245, 0], [.0420, .1245, 0], [.0220, .1240, 0], [.0050, .1240, 0]];
  const hz = POLY([[0, .0315], [.18, .0225], [.45, .0205], [.75, .0182], [1, .0205]]), hp = POLY([[0, .0400], [.16, .0262], [.32, .0232], [.50, .0252], [.74, .0178], [1, .0225]]), E = .74;
  const arm = loft(path, (u) => [hz(u), hp(u), E], { seg: 96, ring: 36, up: [0, 0, 1] });
  const H = D.head, dome = (y) => { const a = clamp((y - (H.y1 - .034)) / .034), b = clamp((H.y0 + .0055 - y) / .0055); return Math.sqrt(Math.max(1e-4, 1 - a * a)) ** .86 * Math.sqrt(1 - b * b * .55); }, hx = (y) => lerp(.0186, H.x, smooth(H.y0, H.y0 + .045, y)) * dome(y), hd = (y) => lerp(.0205, H.z, smooth(H.y0, H.y0 + .040, y)) * dome(y);
  const head = loft([[0, H.y0, 0], [0, H.y1, 0]], (u) => { const y = lerp(H.y0, H.y1, u); return [hd(y), hx(y), .64]; }, { seg: 72, ring: 40, up: [0, 0, 1], smoothPath: false });
  const bed = plate(roundRect(.206, .128, .017), .0052, .0014, 3, 10).translate(.050, -.0046, 0); put(merge([arm, head, bed]), ivory, own);
  yield;
  // латунь: пояс головы, кант платформы, воротник у основания
  const band = []; { const x0 = .0088, n = 26, z = (y) => hd(y) * Math.max(0, 1 - Math.min(1, x0 / Math.max(1e-4, hx(y))) ** (2 / .64)) ** (.64 / 2); let top = H.y1; while (z(top) < .0015 && top > H.y0) top -= .0004; for (let i = 0; i <= n; i++) { const y = lerp(H.y0 + .0010, top, i / n); band.push([x0, y, z(y) + .0002]); } for (let i = n; i >= 0; i--) { const y = lerp(H.y0 + .0010, top, i / n); band.push([x0, y, -z(y) - .0002]); } }
  const rim = []; { const w = .103, d = .064, r = .017; for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, .25], [-1, -1, .5], [1, -1, .75]]) for (let i = 0; i <= 8; i++) { const a = (a0 + i / 32) * TAU; rim.push([.050 + sx * (w - r) + Math.cos(a) * r, .0002, sz * (d - r) + Math.sin(a) * r]); } }
  const collar = loft(Array.from({ length: 40 }, (_, i) => { const a = i / 40 * TAU, u = .012; return [.1020 + sp(Math.sin(a), E) * (hp(u) + .0004), .0022, sp(Math.cos(a), E) * (hz(u) + .0004)]; }), () => [.0014, .0014], { seg: 120, ring: 8, closed: true });
  trim.push(loft(band, () => [.0009, .0009], { seg: 110, ring: 8, up: [1, 0, 0] }), loft(rim, () => [.0011, .0013], { seg: 150, ring: 8, closed: true }), collar);
  // пудровая вставка: полоса по лицу рукава и стойки, сходит в остриё у регулятора; по краю — латунная нить
  { const curve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p)), false, 'centripetal'), p = new THREE.Vector3(), t = new THREE.Vector3(), N = 70, C = 8, P = [], I = [], up = [], lo = [], mid = POLY([[.08, .06], [.5, .10], [.86, -.10]]), wid = POLY([[.08, .46], [.40, .46], [.62, .40], [.86, .02]]);
    const spot = (u, s, lift) => { curve.getPointAt(u, p); curve.getTangentAt(u, t); const bx = t.y, by = -t.x, a = Math.asin(clamp(Math.abs(s) ** (1 / E))) * Math.sign(s), z = sp(Math.cos(a), E) * hz(u), b = sp(Math.sin(a), E) * hp(u); let nz = Math.abs(Math.cos(a)) ** (2 - E) / hz(u), nb = Math.sign(s) * Math.abs(Math.sin(a)) ** (2 - E) / hp(u); const l = Math.hypot(nz, nb); nz /= l; nb /= l; return [p.x + bx * (b + nb * lift), p.y + by * (b + nb * lift), z + nz * lift]; };
    for (let i = 0; i <= N; i++) { const u = lerp(.085, .86, i / N), r = i < 5 ? Math.sqrt(1 - (1 - i / 5) ** 2) * .30 + .70 : 1, w = wid(u) * r, c = mid(u); for (let j = 0; j <= C; j++) { P.push(...spot(u, c + w * (j / C * 2 - 1), .00035)); if (i && j) { const q = i * (C + 1) + j; I.push(q - C - 2, q - C - 1, q - 1, q - 1, q - C - 1, q); } } up.push(spot(u, c + w, .0005)); lo.push(spot(u, c - w, .0005)); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); if (g.attributes.normal.getZ(40) < 0) { const x = g.index.array; for (let k = 0; k < x.length; k += 3) { const q = x[k]; x[k] = x[k + 1]; x[k + 1] = q; } g.computeVertexNormals(); } put(g, rose, own); trim.push(loft([...up, ...lo.reverse()], () => [.00075, .00075], { seg: 300, ring: 6, closed: true, up: [0, 0, 1] })); }

  // роспись: лежит прямо на форме — голова, платформа
  { const P = [], U = [], I = [], sheet = (nu, nv, f) => { const o = P.length / 3; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { P.push(...f(i / nu, j / nv)); U.push(i / nu, j / nv); if (i && j) { const q = o + j * (nu + 1) + i; I.push(q - nu - 2, q - nu - 1, q, q - nu - 2, q, q - 1); } } };
    const face = (x, y) => hd(y) * Math.max(0, 1 - Math.min(1, Math.abs(x) / Math.max(1e-4, hx(y))) ** (2 / .64)) ** (.64 / 2) + .00022;
    sheet(8, 26, (u, v) => { const x = lerp(-.0030, -.0165, u), y = lerp(.0800, .1420, v); return [x, y, face(x, y)]; }); { const o = U.length - 2 * 9 * 27; for (let i = o; i < U.length; i += 2) { const a = U[i], b = U[i + 1]; U[i] = b; U[i + 1] = a; } }
    const flat = (cx, cz, w, d, a, f = 1) => sheet(1, 1, (u, v) => { const x = (u - .5) * w * f, z = (.5 - v) * d; return [cx + x * Math.cos(a) + z * Math.sin(a), .00075, cz - x * Math.sin(a) + z * Math.cos(a)]; }); flat(.0600, .0470, .056, .028, 0, -1); flat(.1330, .0150, .050, .024, Math.PI / 2, 1);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); const m = new THREE.MeshStandardMaterial({ color: '#d79a35', metalness: .35, roughness: .34, alphaMap: scrollTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }); { const n = g.attributes.normal; for (let i = 0; i < n.count; i++) if (n.getZ(i) + n.getY(i) < 0) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); } const o = put(g, m, own); o.castShadow = false; gilt = m; }
  yield; put(merge(trim), brass, own); yield;

  // ── игольная пластина и рейка ──
  const plateM = put(plate(roundRect(.034, .048, .006), .0016, .0004, 1, 6).translate(0, -.0002, 0), brass), slot = put(plate(roundRect(.0040, .020, .0018), .0002, 0, 1, 6).translate(0, .0015, .002), dark), dogs = new THREE.Group(); plateM.castShadow = false; slot.castShadow = false; for (const x of [-.0062, .0062]) { const t = []; for (let i = 0; i < 7; i++) t.push(new THREE.BoxGeometry(.0030, .0014, .0014).rotateX(.6).translate(x, 0, (i - 3) * .0028)); put(merge(t), steel, dogs).castShadow = false; } G.add(dogs);

  // ── подвижное ──
  const N = D.needle, bar = new THREE.Group(), lever = new THREE.Group(), foot = new THREE.Group(), wheel = new THREE.Group(), dial = new THREE.Group();
  // игла: колба, стержень с ушком, остриё; иглодержатель с винтом; игловодитель
  const nd = turned([[0, 0], [.00022, .0008], [N.r * .82, .0052], [N.r, .0080], [N.r, .0250], [N.r * 1.45, .0275], [N.r * 1.45, N.len], [0, N.len]], 16); put(nd, bright, bar); const eye = put(new THREE.SphereGeometry(.00060, 8, 6).scale(1, 2.4, 1).translate(0, .0068, N.r * .78), dark, bar); eye.castShadow = false;
  put(merge([turned([[0, .0348], [.0034, .0348], [.0042, .0358], [.0042, .0428], [.0034, .0438], [.0026, .0440], [.0026, .1000], [0, .1000]], 22), cyl(.0013, .0013, .0058, 12).rotateZ(Math.PI / 2).translate(-.0030, .0392, 0)]), steel, bar); put(turned([[0, 0], [.0030, 0], [.0034, .0006], [.0034, .0022], [.0028, .0028], [0, .0028]], 18).rotateZ(Math.PI / 2).translate(-.0082, .0392, 0), brass, bar); G.add(bar);
  // лапка: подошва с прорезью, носки загнуты вверх, шарнир, стержень
  { const s = new THREE.Shape(), w = .0072, f = .0215, b = -.0115, r = .0024, g = .0019; s.moveTo(-w + r, b); s.lineTo(w - r, b); s.absarc(w - r, b + r, r, -Math.PI / 2, 0); s.lineTo(w, f - .004); s.bezierCurveTo(w, f, g + .0008, f, g, f - .003); s.lineTo(g, .001); s.absarc(0, .001, g, 0, -Math.PI, true); s.lineTo(-g, f - .003); s.bezierCurveTo(-g - .0008, f, -w, f, -w, f - .004); s.lineTo(-w, b + r); s.absarc(-w + r, b + r, r, Math.PI, Math.PI * 1.5);
    const h = new THREE.ExtrudeGeometry(s, { depth: .0011, bevelEnabled: true, bevelThickness: .00035, bevelSize: .00035, bevelOffset: -.00035, bevelSegments: 2, curveSegments: 10, steps: 1 }).rotateX(Math.PI / 2).translate(0, .0015, 0), q = h.attributes.position; for (let i = 0; i < q.count; i++) { const z = q.getZ(i), k = clamp((z - .0125) / .009); q.setY(i, q.getY(i) + k * k * .0046); } h.computeVertexNormals();
    put(merge([h, new THREE.BoxGeometry(.0088, .0044, .0066).translate(0, .0038, -.0068), cyl(.0015, .0015, .0108, 12).rotateZ(-Math.PI / 2).translate(-.0054, .0044, -.0068), loft([[.0010, .0046, -.0076], [.0052, .0072, -.0096], [.0084, .0112, -.0118], [.0086, .0170, -.0122]], () => [.0022, .0030, .7], { seg: 18, ring: 12, up: [0, 0, 1] }), turned([[0, .0140], [.0034, .0140], [.0040, .0150], [.0040, .0232], [.0030, .0244], [.0024, .0246], [.0024, .1000], [0, .1000]], 20).translate(.0086, 0, -.0122)]), steel, foot); put(turned([[0, 0], [.0036, 0], [.0041, .0007], [.0041, .0028], [.0034, .0036], [0, .0036]], 18).rotateZ(-Math.PI / 2).translate(.0122, .0190, -.0122), brass, foot); G.add(foot); }
  yield;
  // рычаг нитепритягивателя: ходит в щели на лице головы
  let slit = null; { const z = hd(.109), sl = slit = put(plate(roundRect(.0036, .0410, .0017), .0004, 0, 1, 6).rotateX(Math.PI / 2).translate(0, .1090, z - .0002), dark, body); sl.castShadow = false; put(loft([[0, 0, z - .006], [0, .0004, z + .004], [0, .0020, D.lever.z - .0035], [0, .0022, D.lever.z - .001]], (u) => [lerp(.0012, .0009, u), lerp(.0019, .0014, u)], { seg: 16, ring: 10 }), brass, lever); put(new THREE.TorusGeometry(.0021, .0008, 8, 18).rotateY(Math.PI / 2).translate(0, .0022, D.lever.z + .0010), brass, lever); G.add(lever); }
  // регулятор натяжения: две тарелки и гайка с накаткой
  { const kn = []; for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; kn.push(new THREE.BoxGeometry(.0009, .0050, .0009).translate(Math.cos(a) * .0074, .0058, Math.sin(a) * .0074)); } put(merge([turned([[0, 0], [.0088, 0], [.0094, .0006], [.0088, .0012], [.0050, .0016], [.0050, .0022], [.0088, .0026], [.0088, .0030], [.0072, .0033], [.0074, .0036], [.0074, .0078], [.0062, .0088], [.0020, .0084], [0, .0084]], 40), ...kn]).rotateX(Math.PI / 2), brass, dial); dial.position.set(.0315, .1225, hz(.82) - .0006); G.add(dial); }
  // маховик: обод, шесть спиц, ступица; розовая дуга на ободе — по ней видно вращение
  { const W = D.wheel, r = W.r, parts = [new THREE.TorusGeometry(r, .0043, 14, 72).rotateY(Math.PI / 2).scale(1.5, 1, 1), turned([[0, -.0085], [.0088, -.0085], [.0098, -.0072], [.0098, .0060], [.0082, .0078], [.0040, .0088], [0, .0088]], 28).rotateZ(-Math.PI / 2)]; for (let i = 0; i < 6; i++) parts.push(cyl(.0024, .0018, r - .006, 10).translate(0, .005, 0).rotateX(i / 6 * TAU)); put(merge(parts), brass, wheel); put(merge([0, 1].map((k) => new THREE.TorusGeometry(r, .0046, 12, 26, TAU * .16).rotateZ(k * Math.PI).rotateY(Math.PI / 2).scale(1.42, 1, 1))), rose, wheel); gold.push(cyl(.0052, .0062, .0105, 18).rotateZ(-Math.PI / 2).translate(W.x - .0180, W.y, 0)); wheel.position.set(W.x, W.y, 0); G.add(wheel); }
  // катушка на рукаве и игольница на платформе
  const spool = makeSpool(M, '#fff', { r: .0120, h: .0300 }), pin = merge([cyl(.0016, .0013, .0400, 12), turned([[0, 0], [.0080, 0], [.0088, .0008], [.0080, .0016], [0, .0016]], 24)]).translate(D.spool.x, D.spool.y - .0010, 0); gold.push(pin); spool.position.set(D.spool.x, D.spool.y, 0); G.add(spool);
  gold.push(new THREE.TorusGeometry(.0020, .0007, 8, 16).rotateY(Math.PI / 2).translate(.0150, H.y1 - .0035, .0060), new THREE.TorusGeometry(.0017, .0006, 8, 16).rotateX(Math.PI / 2).translate(.0012, .0625, .0262), cyl(.0009, .0009, .0070, 8).rotateX(Math.PI / 2).translate(.0012, .0628, .0180)); put(merge(gold), brass, body); const cushion = makePincushion(M, '#a8385c'); cushion.scale.setScalar(D.cushion.k); cushion.position.set(D.cushion.x, .0006, D.cushion.z); G.add(cushion);

  // MACHINE.model: корпус, маховик и регулятор — узлы модели «Арта»; игла, лапка, рычаг и направители остаются свои, щель рычага ложится на его голову
  const dialAt = new THREE.Vector3(.0315, .1225, hz(.82) + .0040);
  if (D.model) loadProp('machine').then((g) => {
    if (!g || G.userData.dead) return; const pick = (n) => { const o = g.getObjectByName(n).clone(); o.traverse((q) => { q.userData.shared = true; }); return o; }, swap = (to, n) => { for (const c of [...to.children]) { to.remove(c); c.geometry.dispose(); } const o = pick(n); to.position.copy(o.position); o.position.set(0, 0, 0); to.add(o); };
    const shell = pick('body'), ray = new THREE.Raycaster(), face = (y) => { ray.set(new THREE.Vector3(0, y, .1), new THREE.Vector3(0, 0, -1)); return ray.intersectObject(shell, true)[0]?.point.z ?? hd(y); }; own.visible = false; body.add(shell); swap(wheel, 'wheel'); swap(dial, 'dial'); dialAt.set(dial.position.x, dial.position.y, dial.position.z + .0040);
    const p = slit.geometry.attributes.position, z0 = hd(.109) - .0002; for (let i = 0; i < p.count; i++) p.setZ(i, face(p.getY(i)) + .0003 + p.getZ(i) - z0); p.needsUpdate = true; slit.geometry.computeVertexNormals();
  });
  let turn = 0; const st = { tip: 0, eye: new THREE.Vector3(), lever: new THREE.Vector3(), foot: 1 };
  return {
    group: G, body, spool, cushion, state: st, guide: new THREE.Vector3(.0150, H.y1 - .0035, .0060), dial: dialAt, exit: new THREE.Vector3(D.spool.x - .0100, D.spool.y + .0170, .0050),
    /** Всё от одной фазы: ph — фаза иглы (0 — внизу), n — полных оборотов, down — лапка опущена 0..1, v — ход 0..1, feed — подача 0..1 внутри шага. */
    pose(ph, n, down, v, feed) {
      const a = ph * TAU, tip = N.mid - N.amp * Math.cos(a), k = 1 - down; bar.position.y = tip; st.tip = tip; const L = D.lever, y = L.y + L.amp * Math.cos((ph - L.lag) * TAU); lever.position.y = y; lever.rotation.x = -.10 * Math.cos((ph - L.lag) * TAU);
      turn = (n + ph) * TAU; wheel.rotation.x = turn; const hop = v * D.foot.hop * Math.sin(Math.PI * clamp(feed)); foot.position.y = .0024 + k * D.foot.up + hop; foot.rotation.x = -k * .10 - hop * 12; st.foot = foot.position.y;
      const q = Math.sin(Math.PI * clamp(feed)); dogs.position.set(0, .0006 + .0012 * q, .003 - .005 * feed); st.eye.set(0, tip + .0068, .0004); st.lever.set(0, y + .0022, L.z + .0008);
    },
    thread(c) { spool.userData.thread.color.set(c); },
    dispose() { G.userData.dead = true; G.traverse((o) => { if (!o.userData.shared) o.geometry?.dispose(); }); gilt.alphaMap.dispose(); for (const m of [ivory, rose, brass, steel, dark, bright, gilt]) m.dispose(); },
  };
}

/** Катушки рядом с машинкой: нулевая — в тон ткани, дальше нитки из THREADS. Выбранная стоит на штыре. Уехали — рисуется одна, та же самая: родную катушку машинки прячем навсегда, чтобы штырь не мигал. */
export function createSpools(n, mach) {
  const R = RACK, D = MACHINE.spool, mesh = makeSpools(n, { r: .0120, h: .0300 }), list = Array.from({ length: n }, () => ({ x: .1, z: .1, hx: .1, hz: .1, u: 0, to: 0, land: 9, wait: 0, y: 0, up: 0 })), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), cols = list.map(() => new THREE.Color('#ffffff')); let open = 0, show = 0, size = 1, t = 0, out = 0, rush = 1, on = 0, held = -1, slim = true; mach.spool.visible = false;
  /** На столе пусто: одна катушка на штыре. */
  const tuck = () => { slim = true; list.forEach((o, i) => { o.u = o.to = i === on ? 1 : 0; }); mesh.setMatrixAt(0, m4.compose(p.set(D.x, D.y, 0), q.setFromEuler(e.set(0, TAU + on * 1.3, 0)), s.set(1, 1, 1))); mesh.setColorAt(0, cols[on]); mesh.count = 1; mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true; };
  const lay = () => { slim = false; mesh.count = n; cols.forEach((o, i) => mesh.setColorAt(i, o)); mesh.instanceColor.needsUpdate = true; }; lay(); tuck();
  const self = {
    mesh, get open() { return show > 0; }, get busy() { return list.some((o) => o.u !== o.to); }, at: (i, o) => o.set(list[i].hx, .016 * size, list[i].hz),
    /** Где стоят: spots — [[x, z]…] на столе, k — во сколько раз крупнее (маленький экран), on — какая на штыре: её место занимает та, что в тон. */
    place(spots, k, one) { size = k; on = one; list.forEach((o, i) => { [o.x, o.z] = [o.hx, o.hz] = spots[i ? i : on]; o.u = o.to = i === on ? 1 : 0; o.land = 9; }); },
    dye(i, col) { cols[i].set(col); if (slim && i !== on) return; mesh.setColorAt(slim ? 0 : i, cols[i]); mesh.instanceColor.needsUpdate = true; },
    come() { show = 1; rush = 1; if (slim) lay(); }, go() { if (!show) return; show = 0; out = 0; rush = 3.5; },
    /** Сразу убрать; one — какая остаётся на штыре. */
    hide(one = on) { show = open = 0; on = one; held = -1; for (const o of list) o.up = 0; tuck(); },
    /** Катушка i летит на штырь, прежняя — на её место. */
    swap(i) { on = i; const was = list.find((o, j) => o.to && j !== i); if (was) { was.hx = list[i].hx; was.hz = list[i].hz; if (was.u > .6) { was.x = was.hx; was.z = was.hz; } } list.forEach((o, j) => { o.to = j === i ? 1 : 0; o.y = o.u !== o.to ? (j === i ? 1 : .55) : 0; }); },
    /** Палец на катушке i: приподнялась и подросла; −1 — палец ушёл. */
    hold(i) { held = i; if (i >= 0) list[i].land = 0; },
    step(h) {
      if (slim) return; t += h; open = damp(open, show, show ? 9 : 40, h); if (!show) out += h; let gone = !show;
      list.forEach((o, i) => {
        o.x = damp(o.x, o.hx, 14, h); o.z = damp(o.z, o.hz, 14, h); if (o.u !== o.to) { const d = h / R.fly * rush; o.u = o.to ? Math.min(1, o.u + d) : Math.max(0, o.u - d); if (o.u === o.to) o.land = 0; } o.land += h; o.up = damp(o.up, i === held && !o.to ? 1 : 0, 20, h);
        const f = ease.inOut3(o.u), up = Math.sin(Math.PI * o.u), b = o.land < .22 ? Math.sin(o.land / .22 * Math.PI) * .16 : 0, k = lerp(size, 1, f) * (1 + R.held[1] * o.up), w = show ? (1 - open) : clamp((out - R.lag * i) / R.go) ** 2, off = R.far * w * (1 - f); if (off < R.far * .999 && f < .5) gone = false;
        p.set(lerp(o.x, D.x, f) + off, lerp(.0004, D.y, f) + up * R.arc * o.y + R.held[0] * o.up * (1 - f) + (o.u ? 0 : R.bob * Math.max(0, Math.sin(t * 2.4 - i * .7)) * open), lerp(o.z, 0, f) + up * .020 * o.y); e.set(up * .35, f * TAU + i * 1.3, -up * .30 - off * 6); m4.compose(p, q.setFromEuler(e), s.set(k * (1 + b * .5), k * (1 - b), k * (1 + b * .5))); mesh.setMatrixAt(i, m4);
      }); mesh.instanceMatrix.needsUpdate = true; if (gone && !self.busy) tuck();
    },
    dispose() { mesh.userData.dead = true; mesh.geometry.dispose(); mesh.material.dispose(); mesh.dispose(); },
  }; return self;
}
