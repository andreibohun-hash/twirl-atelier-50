// steps/offcut.js — полотно вокруг детали: край у разреза отходит и чуть поднимается, местами отворачивается изнанкой; от каждого смыкания по кромке бежит волна;
// контур замкнут — полотно одним движением соскальзывает со стола. Стол: x вправо, y вверх по экрану (мир: x, −z), наружу от контура C — ряды полосы, дальше сетка.
import * as THREE from 'three';
import { ClothMesh, region, lum } from './handkit.js';
import { clamp, lerp, smooth, mulberry32, TAU } from '../util.js';

/** Числа вида. Метры, секунды, радианы. */
export const EDGE = {
  strip: { w: .066, rows: 17 },                                  // полоса вдоль разреза, которая гнётся: ширина и ряды
  gap: { near: .0085, far: [.0140, .0235], reach: .36 },         // щель сразу за лезвиями и вдали (где волна выше, полотно отошло дальше), за сколько м пути раскрывается
  wave: { h: [.0050, .0150], step: .112, deep: [.046, .084] },   // высота волны у кромки, шаг волн вдоль неё, насколько волна уходит в полотно
  relief: 1.5,                                                   // свет видит волну круче, чем она есть
  lee: { cotton: .95, chiffon: .55, velvet: .50, brocade: .50, satin: .22, sequin: .25, valley: .22, fold: .42, max: .56 }, // тёплая тень на волне: на скате, отвёрнутом от света (по семействам), в ложбине, под отворотом; предел. Хлопок под верхним светом без неё плоский
  flap: { n: 6, turn: 2.05, r: [.0058, .0088], tail: [.0150, .0230], half: [.036, .066] }, // отвороты: сколько, угол (до трети оборота), радиус сгиба, длина отворота, полудлина вдоль кромки
  back: { a: .66, mix: [.24, .50], k: 1.36 },                     // изнанка: плотность бледного слоя, доля сливочного в цвете (на тёмной ткани меньше), яркость
  shade: { sheet: .62, piece: .40 },                             // мягкая тень в щели: от полотна и от детали
  spring: { k: 130, c: 10.5 },
  snip: { turn: .62, high: .8, speed: .85, width: .031, fade: .24, time: .30, gap: .0032 }, // волна от смыкания: на сколько вздрагивает и подрастает, м/с, ширина, затухание по пути и по времени, на сколько отскакивает край
  spread: .125,                                                  // за сколько м от кромки затихает сдвиг полотна
  out: { dir: [.95, .31], travel: .74, pow: 1.9, speed: 1.9, lead: .15, bow: .12, waves: [[.078, .062, 0], [.052, .052, .165], [.030, .044, .31]], curl: { turn: 2.6, len: .20, time: [.15, .46] }, under: .050 }, // уход: куда, путь, разгон; гребни (высота, ширина, отставание) бегут к хвосту; хвост заворачивается; под деталью гребень прижат
};
const CREAM = new THREE.Color('#fff4e4'), KEY = new THREE.Vector3(-.516, .719, .465), LX = .743, LZ = -.669;   // откуда светит ключ на столе (places.js: az −48, el 46)

/** Слой поверх ткани. С лица — тёплая тень на волне (aS), цвет от самой ткани. С изнанки — бледный тон: рисунок под ним просвечивает, своя тёмная сторона материала не видна. */
const skinMaterial = (color, a) => new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, uniforms: { uCol: { value: new THREE.Color(color).lerp(CREAM, lerp(...EDGE.back.mix, smooth(.02, .30, lum(color)))) }, uDark: { value: new THREE.Color(color).multiplyScalar(.20).lerp(new THREE.Color('#8a3a28'), .50) }, uA: { value: a }, uL: { value: KEY } },
  vertexShader: 'attribute float aS; varying vec3 vN; varying vec2 vM; varying float vS; void main() { vN = mat3( modelMatrix ) * normal; vM = uv; vS = aS; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }',
  fragmentShader: `uniform vec3 uCol, uDark, uL; uniform float uA; varying vec3 vN; varying vec2 vM; varying float vS; void main() { if ( gl_FrontFacing ) { if ( vS < .004 ) discard; gl_FragColor = vec4( uDark, vS ); return; } vec3 n = - normalize( vN ); float l = clamp( ( dot( n, uL ) + .35 ) / 1.35, 0., 1. ), w = .5 + .25 * ( sin( vM.x * 5200. ) + sin( vM.y * 5200. ) ); gl_FragColor = vec4( uCol * ( .60 + .58 * l ) * ( .97 + .05 * w ) * ${EDGE.back.k.toFixed(2)}, uA ); }` });
/** Тень в щели между деталью и полотном: у приподнятой кромки шире и мягче. Пишет глубину: на остром углу лента ложится сама на себя, второй слой отсекается (куски ступенькой ниже, см. column). */
const shadeMaterial = () => new THREE.ShaderMaterial({ transparent: true, forceSinglePass: true, depthFunc: THREE.LessDepth, side: THREE.DoubleSide, uniforms: { uK: { value: 1 } }, vertexShader: 'attribute vec4 aQ; varying vec4 vQ; void main() { vQ = aQ; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }',
  fragmentShader: `uniform float uK; varying vec4 vQ; void main() { float a = ${EDGE.shade.sheet.toFixed(2)} * exp( - max( vQ.x, 0. ) / ( .0022 + .60 * vQ.z ) ) + ${EDGE.shade.piece.toFixed(2)} * exp( - max( vQ.y, 0. ) / .0024 ); gl_FragColor = vec4( .085, .035, .035, min( a, .8 ) * vQ.w * uK ); }` });
/** Образцы для прогрева программ: наборы вершинных данных — как у настоящих, от них зависит и программа. */
export function offcutSample() { const o = new THREE.Group(), cloth = new ClothMesh(3, [0, 1, 2], skinMaterial('#ffffff', .5)), g = new THREE.BufferGeometry(), put = (to, k, s) => to.setAttribute(k, new THREE.BufferAttribute(new Float32Array(3 * s), s)); put(cloth.geo, 'aS', 1); cloth.mesh.castShadow = false; put(g, 'position', 3); put(g, 'aQ', 4); g.setIndex([0, 1, 2]); return o.add(cloth.mesh, new THREE.Mesh(g, shadeMaterial())); }

/** Сколько можно отойти от контура по нормали, не встретив другую его часть (вписанная окружность). side: 1 — наружу, −1 — внутрь; slope — насколько круто запас может меняться вдоль линии. По кускам. */
export function* reach(C, side, max, slope = .7) {
  const r = new Float32Array(C.n), n = C.n - 1, one = (i) => { let q = max; const X = C.x, Y = C.y, x = X[i], y = Y[i], nx = C.nx[i] * side, ny = C.ny[i] * side; for (let j = 0; j < n; j += 2) { const dx = X[j] - x, dy = Y[j] - y, d = dx * nx + dy * ny; if (d > 1e-7) { const v = (dx * dx + dy * dy) / (2 * d); if (v < q) q = v; } } return q; }; for (let i = 0; i <= n; i++) { r[i] = one(i); if (i % 240 === 239) yield; }
  for (let k = 0; k < 2; k++) { for (let i = 1; i <= n; i++) r[i] = Math.min(r[i], r[i - 1] + (C.a[i] - C.a[i - 1]) * slope); r[0] = Math.min(r[0], r[n]); for (let i = n; i > 0; i--) r[i - 1] = Math.min(r[i - 1], r[i] + (C.a[i] - C.a[i - 1]) * slope); r[n] = Math.min(r[0], r[n]); } return r;
}

/** Край полотна на столе — ещё до того, как на нём что-нибудь разрезали. Точки идут по кругу от прорези sx: низ влево, левый бок, верх, правый бок, низ до прорези. Отрез — прямоугольник, у которого низ и бока чуть живые;
 *  gown — готовая юбка: half(y) — её полуширина на высоте y, hem(x) — линия подола. hemmed(x, y) — сколько метров до подшитого края; дальше .05 — как у отреза: строчки нет. */
export function border({ sx, rnd, X, yb, yt, gown = null }) {
  const rect = { x: [], y: [], n: 0 }, rim = gown ? gown.half : () => X, wob = [0, 1, 2, 3].map((k) => [rnd() * TAU, rnd() * TAU, rnd() * TAU, k]), run = (ax, ay, bx, by, w = 0) => { const m = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / .010)), flat = ay === by, o = wob[(flat ? 0 : 1) + (ax + bx > 0 ? 0 : 2)]; for (let i = 1; i <= m; i++) { const t = i / m, x = lerp(ax, bx, t), y = lerp(ay, by, t), u = flat ? x : y, s = i < m ? w * (Math.sin(u * 61 + o[0]) + .8 * Math.sin(u * 127 + o[1]) + .6 * Math.sin(u * 233 + o[2])) * smooth(0, .03, Math.min(X - Math.abs(x) || 1, flat ? 1 : Math.min(y - yb, yt - y))) : 0; rect.x.push(flat ? x : x + s); rect.y.push(flat ? y + s : y); rect.n++; } };
  if (gown) { const m = 16, low = (x) => [x, yb + gown.hem(x)], edge = (d, k) => { const y = lerp(yb + gown.hem(rim(yb)), yt, k); return [d * rim(y), y]; }, pts = [[sx - .0003, yb]]; for (let i = 1; i <= m; i++) pts.push(low(lerp(sx, -rim(yb), i / m))); for (let i = 1; i <= m; i++) pts.push(edge(-1, i / m)); for (let i = 0; i <= m; i++) pts.push(edge(1, 1 - i / m)); for (let i = 1; i < m; i++) pts.push(low(lerp(rim(yb), sx, i / m))); pts.push([sx + .0003, yb]); for (let i = 1; i < pts.length; i++) run(...pts[i - 1], ...pts[i]); } // подол дугой, бок, талия, бок, подол
  else { run(sx - .0003, yb, -X, yb, .0006); run(-X, yb, -X, yt, .0005); run(-X, yt, X, yt); run(X, yt, X, yb, .0005); run(X, yb, sx + .0003, yb, .0006); }
  const hemmed = (x, y) => { if (!gown || (rim(y) - Math.abs(x) > .09 && y - yb > .09 && yt - y > .06)) return .05; let d = .0025; for (let i = 0; i < rect.n; i++) { const p = (i + rect.n - 1) % rect.n, ax = rect.x[p], ay = rect.y[p], ux = rect.x[i] - ax, uy = rect.y[i] - ay, t = clamp(((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy + 1e-12)), vx = x - ax - ux * t, vy = y - ay - uy * t; d = Math.min(d, vx * vx + vy * vy); } return Math.sqrt(d); };
  return { rect, rim, hemmed };
}
/** Целое полотно ровной сеткой с тем же краем: ложится на стол сразу, а отрез с прорезью раскладывают под ним по кускам. → { x, y, n, idx } */
export function bolt({ rect, rim }, { yb, yt, gown = null }, cell = .019, gap = .015) {
  const w = rim((yb + yt) / 2), A = Math.round(2 * (w - gap) / cell), B = Math.round((yt - yb - 2 * gap) / cell), W = A + 1, n0 = rect.n, x = rect.x.slice(), y = rect.y.slice(), idx = [], q = (i, j) => n0 + j * W + i;
  for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) { const v = lerp(yb + gap, yt - gap, j / B), u = lerp(-1, 1, i / A) * (rim(v) - gap); x.push(u); y.push(gown ? v + gown.hem(u) * (1 - j / B) : v); if (i && j) idx.push(q(i - 1, j - 1), q(i, j - 1), q(i, j), q(i - 1, j - 1), q(i, j), q(i - 1, j)); }
  const ring = []; for (let i = A; i > 0; i--) ring.push(q(i, 0)); for (let j = 0; j < B; j++) ring.push(q(0, j)); for (let i = 0; i < A; i++) ring.push(q(i, B)); for (let j = B; j > 0; j--) ring.push(q(A, j));   // край сетки в том же порядке, что и край полотна
  const m = ring.length, d = (a, b) => (x[a] - x[b]) ** 2 + (y[a] - y[b]) ** 2; let s = 0; for (let k = 1; k < m; k++) if (d(0, ring[k]) < d(0, ring[s])) s = k; for (let a = 0, b = 0; a < n0 || b < m;) { const p = a % n0, r = ring[(s + b) % m], p1 = (a + 1) % n0, r1 = ring[(s + b + 1) % m]; if (b >= m || (a < n0 && d(p1, r) < d(p, r1))) { idx.push(p, r, p1); a++; } else { idx.push(p, r, r1); b++; } }
  return { x, y, n: x.length, idx };
}

/** Полотно с вырезом. X, yb, yt — его размер; y0 — высота над столом; box — деталь на столе {x, y, rx, ry}; h0(x, y) — лежачая волна; uvAt(q, x, y, cm) — развёртка вершины;
 *  gown — на столе не отрез, а готовая юбка (см. border): край у неё подшит, строчку и потёртости материал рисует сам.
 *  lifted(x, y, out) — подъём нижним лезвием {h, x, y}; near(x, y) — рядом ли лезвия. Собирается по кускам: на каждом yield можно отдать кадр. */
export function* createOffcut({ C, mat, fab, seed, X, yb, yt, y0, box, h0, uvAt, lifted, near, ripple = false, gown = null }) {
  const Q = EDGE, n = C.n, J = Q.strip.rows, w = J + 1, sv = (i, j) => i * w + j, a = C.a, len = C.L, rnd = mulberry32(seed + 40), f32 = (k) => new Float32Array(k), { rect, rim, hemmed } = border({ sx: C.x[0], rnd, X, yb, yt, gown });
  // ── сетка: полоса вдоль контура + остальное полотно; прорезь от края к контуру — настоящая щель, у неё столбцы полосы встают отвесно
  const R0 = yield* reach(C, 1, .110), W = f32(n), Nx = f32(n), Ny = f32(n);
  for (let i = 0; i < n; i++) { const t = Math.max(smooth(.012, 0, a[i]), smooth(.055, 0, len - a[i])), x = lerp(C.nx[i], 0, t), y = lerp(C.ny[i], -1, t), l = Math.hypot(x, y) || 1; Nx[i] = x / l; Ny[i] = y / l; let q = Math.min(Q.strip.w, R0[i] * .62); if (Math.abs(Nx[i]) > 1e-3) q = Math.min(q, (Nx[i] > 0 ? rim(C.y[i]) - C.x[i] : C.x[i] + rim(C.y[i])) / Math.abs(Nx[i]) - .011); if (Math.abs(Ny[i]) > 1e-3) q = Math.min(q, (Ny[i] > 0 ? yt - C.y[i] : C.y[i] - yb) / Math.abs(Ny[i]) - .011); W[i] = Math.max(.004, q); }
  for (let k = 0; k < 10; k++) for (let i = 1; i < n - 1; i++) W[i] = Math.min(W[i], (W[i - 1] + W[i] * 2 + W[i + 1]) / 4 + .0004); W[0] = W[n - 1] = Math.min(W[0], W[n - 1]);
  const slit = (i) => (i === 0 ? .0003 : i === n - 1 ? -.0003 : 0), tj = Float32Array.from({ length: J }, (_, j) => (j / (J - 1)) ** 1.45); // ряд 0 — нижняя губа среза, ряды 1..J — от разреза наружу, у кромки чаще
  const loop = { x: [], y: [], n: 0 }, put = (x, y) => { loop.x.push(x); loop.y.push(y); loop.n++; }, ex = (i) => C.x[i] + Nx[i] * W[i] + slit(i), ey = (i) => C.y[i] + Ny[i] * W[i];
  for (let i = 0; i < n; i++) put(ex(i), ey(i)); const sx = C.x[0], sy = C.y[0];
  const lips = [.002, .005, .010].map((d) => ey(0) - d); { const y = lips[2], m = Math.max(1, Math.round((y - yb) / .010)); for (let k = 1; k <= m; k++) lips.push(lerp(y, yb, k / m)); } // губы прорези: у стыка с полосой точки чаще, иначе треугольник перешагнёт щель
  for (const y of lips) put(sx - .0003, y); for (let k = 0; k < rect.n; k++) put(rect.x[k], rect.y[k]); for (let k = lips.length - 2; k >= 0; k--) put(sx + .0003, lips[k]);
  yield; const F = yield* region([loop], .017, seed), fn = F.n, vn = n * w + fn - n, idx = [], fv = (q) => (q < n ? sv(q, J) : n * w + q - n);
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < J; j++) { const p = sv(i, j), b = sv(i + 1, j); idx.push(p, p + 1, b, b, p + 1, b + 1); } const nf = idx.length; for (let i = 0; i < F.idx.length; i += 3) idx.push(fv(F.idx[i]), fv(F.idx[i + 1]), fv(F.idx[i + 2]));
  yield; const cm = new ClothMesh(vn, idx, mat), P = cm.P.array, N = cm.N.array, A = cm.A.array, bh = f32(vn), e = f32(n);
  const base = (q, x, y) => { bh[q] = h0(x, y); P[q * 3] = x; P[q * 3 + 1] = y0 + bh[q]; P[q * 3 + 2] = -y; uvAt(q, x, y, cm); A[q * 4 + 1] = hemmed(x, y); }; // расстояние до края .05: материал не рисует строчку на раскроенном листе
  for (let i = 0; i < n; i++) { if (i % 100 === 0) yield; for (let j = 0; j <= J; j++) { const q = sv(i, j), d = j ? tj[j - 1] * W[i] : 0; base(q, C.x[i] + Nx[i] * d + slit(i), C.y[i] + Ny[i] * d); if (!j) P[q * 3 + 1] = .0004; } } for (let q = n; q < fn; q++) { if (q % 1500 === 0) yield; base(n * w + q - n, F.x[q], F.y[q]); } for (let q = 0; q < vn; q++) cm.V.array[q * 2 + 1] = 1; // uv1.y = 1: изнанка на свету
  const SA = new THREE.BufferAttribute(f32(vn), 1).setUsage(THREE.DynamicDrawUsage); cm.geo.setAttribute('aS', SA); const skin = new THREE.Mesh(cm.geo, skinMaterial(fab.color, fab.family === 'chiffon' ? .34 : Q.back.a)); skin.frustumCulled = false; skin.renderOrder = 2; cm.mesh.add(skin);

  // ── характер кромки: у каждой точки своё направление, щель, подъём, глубина волны, радиус и отворот
  yield;
  const dx = f32(n), dy = f32(n), hw = f32(n), dp = f32(n), gw = f32(n), va = f32(n), fl = f32(n), br = f32(n), tl = f32(n), ps = Array.from({ length: 9 }, () => rnd() * TAU), sn = (s, l, k) => .5 + .5 * Math.sin(TAU * s / l + ps[k]);
  for (let i = 0; i < n; i++) { if (i % 110 === 109) yield; // нормаль, сглаженная вдоль: в проймах и горловине язык полотна идёт целиком, а не сходится веером; губы прорези — каждая в свою сторону
    const sg = lerp(.060, .022, smooth(.045, .100, R0[i])); let x = 0, y = 0, s = 0; const add = (j) => { const q = (a[i] - a[j]) / sg, k = Math.exp(-q * q) * (a[Math.min(n - 1, j + 1)] - a[Math.max(0, j - 1)]); x += C.nx[j] * k; y += C.ny[j] * k; s += k; }; for (let j = i; j >= 0 && a[i] - a[j] < sg * 2.4; j--) add(j); for (let j = i + 1; j < n && a[j] - a[i] < sg * 2.4; j++) add(j);
    const r = smooth(.060, .012, a[i]), l = smooth(.075, .015, len - a[i]); dx[i] = lerp(lerp(x / s, .97, r), -.20, l); dy[i] = lerp(lerp(y / s, -.20, r), -.97, l);
  }
  for (let i = 0; i < n; i++) { const s = a[i], wide = smooth(.016, .046, W[i]), crest = (.5 + .5 * Math.sin(TAU * s / Q.wave.step + ps[0] + 1.3 * Math.sin(TAU * s / .37 + ps[1]))) ** 1.2 * lerp(.50, 1, sn(s, .53, 2)); hw[i] = lerp(...Q.wave.h, crest) * lerp(.25, 1, wide); va[i] = 1 - crest; dp[i] = lerp(...Q.wave.deep, sn(s, .29, 3)); gw[i] = lerp(...Q.gap.far, .35 * sn(s, .24, 4) + .65 * crest) * lerp(.55, 1, smooth(.025, .085, R0[i])); br[i] = lerp(...Q.flap.r, sn(s, .083, 5)); }
  { const spots = [], T = Q.flap; for (let k = 0; k < 120 && spots.length < T.n; k++) { const c = lerp(.08, len - .10, rnd()), hl = lerp(...T.half, rnd()); let i = 0; while (i < n - 1 && a[i] < c) i++; if (W[i] < .040 || Math.abs(C.k[i]) > 8 || spots.some((s) => Math.abs(s.c - c) < .10 + s.hl + hl * .5)) continue; spots.push({ c, hl, k: lerp(.80, 1, rnd()), t: lerp(...T.tail, rnd()), q: lerp(-.55, .55, rnd()) }); }
    for (const s of spots) for (let i = 0; i < n; i++) { const x = (a[i] - s.c) / s.hl; const u = 1 - x * x; if (u > 0) { fl[i] = s.k * u * (1.5 - .5 * u); tl[i] = s.t * u * (1 + s.q * x); } } } // отворот — косой сегмент: линия сгиба почти прямая, к концам сходит на нет

  // ── поле: каждая вершина полотна идёт за ближайшими точками кромки; губы прорези — каждая за своей стороной
  const K = 9, fi = new Uint16Array(fn * K), fw = f32(fn * K), fd = f32(fn), ff = f32(fn), kf = f32(fn), FX = f32(n), FY = f32(n), FZ = f32(n), was = f32(n * 3), g = f32(n), gs = f32(n), hs = f32(n), sum = f32(n + 1);
  { const m1 = Math.ceil(n / 4), D = f32(m1), quarter = len * .25, near9 = new Uint16Array(K + 1), dist = f32(K + 1);
    for (let q = 0; q < fn; q++) { if (q % 120 === 0) yield;
      const x = F.x[q], y = F.y[q]; let m = 9, mi = 0; for (let k = 0; k < m1; k++) { const ux = C.x[k * 4] - x, uy = C.y[k * 4] - y, r = D[k] = Math.sqrt(ux * ux + uy * uy); if (r < m) { m = r; mi = k * 4; } }
      const side = q < n ? (q < n / 2 ? 1 : -1) : y < sy + .004 ? (x > sx ? 1 : -1) : a[mi] < quarter ? 1 : a[mi] > len - quarter ? -1 : 0; if (side) { m = 9; for (let k = 0; k < m1; k++) { const s = a[k * 4]; if (side > 0 ? s > len - quarter : s < quarter) D[k] = 9; else if (D[k] < m) m = D[k]; } }
      const step = m < .03 ? 1 : m < .07 ? 2 : 4; let c = 0; for (let k = 0; k < m1; k += step) { const r = D[k]; if (r > 8 || (c > K && r >= dist[K])) continue; let z = Math.min(c, K); while (z > 0 && dist[z - 1] > r) { dist[z] = dist[z - 1]; near9[z] = near9[z - 1]; z--; } dist[z] = r; near9[z] = k * 4; if (c <= K) c++; }
      const sg = .012 + .30 * m, last = c > K ? Math.exp(-(dist[K] - m) / sg) : 0, top = Math.min(K, c); let s = 0; for (let k = 0; k < top; k++) s += fw[q * K + k] = Math.max(1e-6, Math.exp(-(dist[k] - m) / sg) - last); for (let k = 0; k < top; k++) { fw[q * K + k] /= s; fi[q * K + k] = near9[k]; } fd[q] = m; ff[q] = Math.exp(-((m / Q.spread) ** 2)); // вес последнего соседа вычтен: поле гладкое, когда соседи сменяются
    } }

  const o = f32(n), v = f32(n), pl = f32(n), ch = new Uint8Array(n), snips = [], lee = Q.lee[fab.family] ?? .4, dim = f32(vn), XX = f32(n * w), YY = f32(n * w), B = { h: 0, x: 0, y: 0, u: 0, v: 0, s: 1 };
  // ── тень в щели: под полотном, у его видимой кромки, у кромки детали, под деталью
  const sg = new THREE.BufferGeometry(), SP = new THREE.BufferAttribute(f32(n * 12), 3).setUsage(THREE.DynamicDrawUsage), SQ = new THREE.BufferAttribute(f32(n * 16), 4).setUsage(THREE.DynamicDrawUsage); { const ix = []; for (let i = 1; i < n; i++) for (let j = 0; j < 3; j++) { const q = i * 4 + j; ix.push(q - 4, q - 3, q, q, q - 3, q + 1); } sg.setAttribute('position', SP); sg.setAttribute('aQ', SQ); sg.setIndex(ix); } const shade = new THREE.Mesh(sg, shadeMaterial()); shade.frustumCulled = false; shade.renderOrder = -.5; const step = .0008 / n;
  const open = (q) => (q <= 0 ? 0 : smooth(0, .018, q) * lerp(Q.gap.near / Q.gap.far[1], 1, smooth(.05, Q.gap.reach, q)));
  /** Один столбец поперёк кромки: от корня к разрезу угол складывается из пологой волны, вздрагивания и отворота; длина ткани сохраняется. */
  function column(i) {
    const r = o[i], up = 1 - (1 - clamp(r)) ** 2.2, fo = fl[i] * smooth(.42, .97, r), pi = pl[i], H = hw[i] * up * (1 + Q.snip.high * pi), D = dp[i], Wi = W[i], ei = e[i], S = Math.min(Wi * .97 - ei, .064), dark = Q.lee.valley * va[i] * up; hs[i] = H;
    let turn = Math.min(2.09, Math.max(0, fo * Q.flap.turn * (1 + .10 * pi) + pi * Q.snip.turn * (1 - fo) * up)), tail = tl[i] * fo, zone = Math.max(br[i] * turn, .034 * (1 - fo)); { const k = S * .92 / (tail + zone); if (k < 1) { tail *= k; zone *= k; } }
    let x = ei + S, y = H * Math.max(0, 1 - S / D) ** 2, s = S, mn = 1e9, top = 0; const c = i * w;
    for (let j = J; j >= 1; j--) {
      const d = lerp(ei, Wi, tj[j - 1]), sj = d - ei; if (sj >= S) { XX[c + j] = d; YY[c + j] = H * Math.max(0, 1 - sj / D) ** 2; } else { const m = Math.max(1, Math.ceil((s - sj) / .0035)), ds = (s - sj) / m; for (let z = 0; z < m; z++) { const q = s - ds / 2, an = Math.atan(2 * H / D * Math.max(0, 1 - q / D)) + turn * (1 - smooth(tail, tail + zone, q)); x -= Math.cos(an) * ds; y += Math.sin(an) * ds; s -= ds; if (x < mn) { mn = x; top = y; } } XX[c + j] = x; YY[c + j] = y; }
      dim[c + j] = dark * Math.max(0, 1 - sj / D) + Q.lee.fold * fo * Math.exp(-(((sj - tail - zone) / .011) ** 2)); // ложбина и место под отворотом темнее
    }
    const G = g[i] = Math.max(-.009, r * gw[i] + pi * Q.snip.gap - (mn - ei)), q0 = i * 4, h = top, vx = C.x[i] + Nx[i] * mn + dx[i] * G, vy = C.y[i] + Ny[i] * mn + dy[i] * G, px = C.x[i] + Nx[i] * ei, py = C.y[i] + Ny[i] * ei, gap = Math.hypot(vx - px, vy - py), S1 = SP.array, S2 = SQ.array, seen = clamp(r * 4) * smooth(0, .022, Math.min(a[i], len - a[i])); // к прорези тень сходит на нет
    for (let k = 0; k < 4; k++) { const f = k === 0 ? .014 : k === 3 ? -.007 : 0, l = k < 2 ? 1 : 0, q = q0 + k; S1[q * 3] = (l ? vx : px) + Nx[i] * f; S1[q * 3 + 1] = .0016 - i * step; S1[q * 3 + 2] = -((l ? vy : py) + Ny[i] * f); S2[q * 4] = (l ? 0 : gap) - f; S2[q * 4 + 1] = (l ? gap : 0) + f; S2[q * 4 + 2] = h; S2[q * 4 + 3] = seen; }
  }
  /** Поставить столбец: у кромки свой сдвиг и высота, у корня — общие с полотном. */
  for (let i = 0; i < n; i++) for (let j = 1; j <= J; j++) XX[sv(i, j)] = tj[j - 1] * W[i];
  function place(i) { const mx = dx[i] * g[i], my = dy[i] * g[i], ei = e[i], Wi = W[i], nx = Nx[i], ny = Ny[i], hot = near(C.x[i], C.y[i]), dz = FZ[i] - YY[sv(i, J)]; B.h = B.u = B.v = 0; B.s = 1; for (let j = 1; j <= J; j++) { const q = sv(i, j), d = lerp(ei, Wi, tj[j - 1]), k = smooth(0, 1, d / Wi); if (hot) lifted(C.x[i] + nx * d, C.y[i] + ny * d, B); P[q * 3] = C.x[i] + nx * XX[q] + slit(i) + lerp(mx, FX[i], k) + B.u; P[q * 3 + 1] = y0 + bh[q] + B.h + YY[q] + dz * k * k; P[q * 3 + 2] = -(C.y[i] + ny * XX[q] + lerp(my, FY[i], k) + B.v); if (ripple) A[q * 4 + 2] = B.s; } }
  /** Сдвиг вдоль кромки сглажен: корень полосы и полотно за ней идут ровно, даже если рядом отворот. */
  function calm(from, to, src, dst, R) { sum[0] = 0; for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + src[i]; for (let i = from; i < to; i++) { const p = Math.max(0, i - R), b = Math.min(n - 1, i + R); dst[i] = (sum[b + 1] - sum[p]) / (b + 1 - p); } }
  /** Полотно за полосой: сдвиг и высота — от ближайших точек кромки, у лезвий — гребень. */
  function field() {
    calm(0, n, g, gs, 16); for (let q = 0; q < fn; q++) { let x = 0, y = 0, z = 0, k1 = 0; const m = fd[q]; for (let k = q * K, end = k + K; k < end && fw[k] > 0; k++) { const i = fi[k], t = fw[k], b = 1 - m / dp[i]; x += t * dx[i] * gs[i]; y += t * dy[i] * gs[i]; k1 += t * o[i]; if (b > 0) z += t * hs[i] * b * b; } x *= ff[q]; y *= ff[q]; kf[q] = k1 * ff[q]; if (q < n) { FX[q] = x; FY[q] = y; FZ[q] = z; continue; }
      const p = n * w + q - n, X0 = F.x[q], Y0 = F.y[q]; if (near(X0, Y0)) lifted(X0, Y0, B); else { B.h = B.u = B.v = 0; B.s = 1; } if (ripple) A[p * 4 + 2] = B.s; P[p * 3] = X0 + x + B.u; P[p * 3 + 1] = y0 + bh[p] + B.h + z; P[p * 3 + 2] = -(Y0 + y + B.v); }
  }
  /** Нормали: полосу — по соседям сетки, остальное — по треугольникам; там, где край поднялся, рельеф для света усилен. Губа среза — светлый кант в полтора пикселя; к отвороту он сперва сливается с тканью и только потом сужается, иначе рвётся в пунктир. */
  const unit = (q, k) => { const x = N[q] * k, y = N[q + 1], z = N[q + 2] * k, l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1); N[q] = x * l; N[q + 1] = y * l; N[q + 2] = z * l; }, sharp = (r) => 1 + (Q.relief - 1) * clamp(r);
  function normals(all, done) {
    const ix = cm.idx; for (let q = n * w; q < vn; q++) N[q * 3] = N[q * 3 + 1] = N[q * 3 + 2] = 0; for (let i = 0; i < n; i++) { const q = sv(i, J) * 3; N[q] = N[q + 1] = N[q + 2] = 0; }
    for (let k = nf; k < ix.length; k += 3) { const p = ix[k] * 3, b = ix[k + 1] * 3, c = ix[k + 2] * 3, ux = P[b] - P[p], uy = P[b + 1] - P[p + 1], uz = P[b + 2] - P[p + 2], vx = P[c] - P[p], vy = P[c + 1] - P[p + 1], vz = P[c + 2] - P[p + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; N[p] += nx; N[p + 1] += ny; N[p + 2] += nz; N[b] += nx; N[b + 1] += ny; N[b + 2] += nz; N[c] += nx; N[c + 1] += ny; N[c + 2] += nz; }
    for (let q = n; q < fn; q++) unit((n * w + q - n) * 3, sharp(kf[q])); for (let i = 0; i < n; i++) unit(sv(i, J) * 3, sharp(o[i]));
    for (let i = 0; i < n; i++) { if (!all && !ch[i] && !ch[Math.max(0, i - 1)] && !ch[Math.min(n - 1, i + 1)]) continue; const l = sv(Math.max(0, i - 1), 0), r = sv(Math.min(n - 1, i + 1), 0), c = sv(i, 0), k = sharp(o[i] * (1 - fl[i]));
      for (let j = 1; j < J; j++) { const p = (l + j) * 3, q = (r + j) * 3, s = (c + Math.max(1, j - 1)) * 3, t = (c + j + 1) * 3, m = (c + j) * 3, ux = P[q] - P[p], uy = P[q + 1] - P[p + 1], uz = P[q + 2] - P[p + 2], vx = P[t] - P[s], vy = P[t + 1] - P[s + 1], vz = P[t + 2] - P[s + 2]; N[m] = vy * uz - vz * uy; N[m + 1] = vz * ux - vx * uz; N[m + 2] = vx * uy - vy * ux; unit(m, k); }
      const p = c * 3, b = p + 3, u = fl[i] * smooth(.3, .7, o[i]), mix = smooth(0, .35, u), f = i < done ? .0014 * (1 - smooth(.35, .8, u)) : 0; P[p] = P[b] - Nx[i] * f; P[p + 1] = i < done ? P[b + 1] - f * .65 : .0004; P[p + 2] = P[b + 2] + Ny[i] * f; if (i < done) { N[p] = lerp(-Nx[i] * .45, N[b], mix); N[p + 1] = lerp(.89, N[b + 1], mix); N[p + 2] = lerp(Ny[i] * .45, N[b + 2], mix); dim[c] = dim[c + 1] * mix; } }
  }
  /** Тень на волне: ложбины и скаты, отвёрнутые от света. */
  const tint = (q) => { const m = q * 3, b = N[m] * LX + N[m + 2] * LZ - .05; SA.array[q] = Math.min(Q.lee.max, dim[q] + (b > 0 ? lee * b : 0)); }, tone = (all) => { for (let i = 0; i < n; i++) if (all || ch[i] || ch[Math.max(0, i - 1)] || ch[Math.min(n - 1, i + 1)]) for (let j = 0; j <= J; j++) tint(i * w + j); for (let q = n * w; q < vn; q++) tint(q); SA.needsUpdate = true; };
  yield; normals(true, 0);

  // ── уход со стола: гребни бегут от правого края к хвосту, полотно идёт за рукой с разгоном, хвост заворачивается изнанкой; вдоль хода длина ткани сохраняется
  const O = Q.out, NU = 90, NV = 13, hy = f32(NU * NV), hx = f32(NU * NV); let snap = null, su = null, sw = null, T0 = 0, U0 = 0, U1 = 0, V0 = 0, V1 = 0; const tail = (z) => -X * O.dir[0] + O.dir[1] * (z - X * O.dir[1]) / O.dir[0]; // левый край полотна в ряду z
  const self = {
    cm, W, tj, sv, J, e, ch, shade, rect, gone: false,
    /** Кромка прошла в стороне от мела на off: сдвигаем рисунок и край. */
    trim(i, off) { e[i] = off; for (let j = 0; j <= J; j++) { const d = j ? lerp(off, W[i], tj[j - 1]) : off; uvAt(sv(i, j), C.x[i] + Nx[i] * d, C.y[i] + Ny[i] * d, cm, true); } cm.U.needsUpdate = true; },
    kick(s, t, k) { snips.push({ a: s, t, k }); if (snips.length > 9) snips.shift(); },
    /** Контур замкнут: вздрагивает вся кромка разом. */
    free(t) { for (let k = 0; k < 5; k++) self.kick(len * (k + .6) / 5, t - .03 * k, 1); },
    /** Кадр полотна: s — пройденный путь лезвий, done — сколько точек контура уже разрезано. Возвращает true, если что-то сдвинулось; ch[i] — какие столбцы. */
    update(s, h, t, done) {
      const Z = Q.snip, G = Q.spring; let busy = false; while (snips.length && t - snips[0].t > .9) snips.shift();
      for (let i = 0; i < n; i++) {
        const cut = i < done, to = cut ? open(s - a[i]) : 0; let p = 0; if (cut) for (const k of snips) { const u = k.a - a[i], ag = t - k.t, x = (u - Z.speed * ag) / Z.width; if (x < 2.6 && x > -2.6) p += k.k * Math.exp(-Math.max(0, u) / Z.fade - ag / Z.time - x * x) * Math.cos(x * 1.9); }
        ch[i] = 0; if (!near(C.x[i], C.y[i]) && Math.abs(to - o[i]) < .0015 && Math.abs(v[i]) < .008 && Math.abs(p) < .004 && Math.abs(pl[i]) < .004) continue; ch[i] = 1; busy = true; v[i] += (G.k * (to - o[i]) - G.c * v[i]) * h; o[i] = clamp(o[i] + v[i] * h, 0, 1.12); pl[i] = p; column(i);
      }
      if (busy) { field(); for (let i = 0; i < n; i++) { const q = i * 3; if (!ch[i] && Math.abs(FX[i] - was[q]) + Math.abs(FY[i] - was[q + 1]) + Math.abs(FZ[i] - was[q + 2]) < 4e-5) continue; ch[i] = 1; was[q] = FX[i]; was[q + 1] = FY[i]; was[q + 2] = FZ[i]; place(i); } normals(false, done); tone(false); SP.needsUpdate = SQ.needsUpdate = true; } return busy;
    },
    slide(t) { T0 = t; snap = P.slice(); su = f32(vn); sw = f32(vn); U0 = V0 = 1e9; U1 = V1 = -1e9; const [cx, cy] = O.dir; for (let q = 0; q < vn; q++) { const x = P[q * 3], y = -P[q * 3 + 2]; su[q] = x * cx + y * cy; sw[q] = -x * cy + y * cx; U0 = Math.min(U0, su[q]); U1 = Math.max(U1, su[q]); V0 = Math.min(V0, sw[q]); V1 = Math.max(V1, sw[q]); } },
    motion(t, time) {
      if (!snap || self.gone) return false; const T = t - T0, k = clamp(T / time), D = O.travel * k ** O.pow, du = (U1 - U0) / (NU - 1), [cx, cy] = O.dir, low = 1 - .6 * smooth(0, .20, T), up = smooth(0, .20, T), Z = O.curl; shade.material.uniforms.uK.value = 1 - smooth(0, .10, T); shade.visible = T < .10;
      for (let b = 0; b < NV; b++) {
        const q = b / (NV - 1) * 2 - 1, c1 = U1 - O.lead - O.speed * T + O.bow * q * q + .025 * Math.sin(q * 4.2 + 1), amp = up * (1 + .22 * Math.sin(q * 5.1 + .8)), turn = Z.turn * smooth(Z.time[0], Z.time[1], T - .03 * q) * (.86 + .14 * Math.sin(q * 3.3 + .5)), end = tail(V0 + b / (NV - 1) * (V1 - V0)); let x = 0, y = 0;
        for (let i = NU - 1; i >= 0; i--) { const c = b * NU + i, u = U0 + (i - .5) * du; hx[c] = x; hy[c] = Math.max(0, y); let s = 0; for (const [A1, wd, bk] of O.waves) { const z = (u - c1 - bk) / wd; s -= 2 * z / wd * A1 * Math.exp(-z * z); } const an = turn * smooth(end + Z.len, end + .03, u) - Math.atan(s * amp); x -= Math.cos(an) * du; y += Math.sin(an) * du; }
      }
      for (let q = 0; q < vn; q++) {
        const fu = clamp((su[q] - U0) / du, 0, NU - 1.001), fr = clamp((sw[q] - V0) / (V1 - V0)) * (NV - 1.001), i = Math.floor(fu), j = Math.floor(fr), a1 = fu - i, b1 = fr - j, c = j * NU + i, x0 = lerp(lerp(hx[c], hx[c + 1], a1), lerp(hx[c + NU], hx[c + NU + 1], a1), b1), h = lerp(lerp(hy[c], hy[c + 1], a1), lerp(hy[c + NU], hy[c + NU + 1], a1), b1), ux = U1 + x0 + D, z = sw[q], X1 = ux * cx - z * cy, Y1 = ux * cy + z * cx, r = Math.hypot((X1 - box.x) / box.rx, (Y1 - box.y) / box.ry), cover = smooth(1.55, 1.12, r);
        P[q * 3] = X1; P[q * 3 + 1] = y0 + (snap[q * 3 + 1] - y0) * low + lerp(h, O.under * (1 - Math.exp(-h / O.under)), cover); P[q * 3 + 2] = -Y1;
      }
      cm.normals(); if (T < .16) for (let i = 0; i < n; i++) { const f = lerp(sharp(o[i]), 1, T / .16); for (let j = 1; j <= J; j++) unit(sv(i, j) * 3, f); } tone(true); if (k >= 1) { self.gone = true; cm.mesh.visible = false; } return true;
    },
    dispose() { cm.dispose(); skin.material.dispose(); sg.dispose(); shade.material.dispose(); },
  };
  return self;
}
