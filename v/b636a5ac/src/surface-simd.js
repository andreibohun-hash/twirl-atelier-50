// surface-simd.js — рисуемая сетка быстрыми ядрами (simd.js): сплайн с нормалями, затенение складок, вывод из ног.
// Эталон — Surface.plain и Surface.occlude (garment-surface.js), Support.clearLegs (cloth.js): правка делается там и повторяется здесь,
// сверяет их test/surface-simd.test.mjs. Без SIMD (старый браузер, запрет страницы) всё считает эталон.
//
// Вершины живут прямо в памяти ядер (Room): ядро пишет их готовыми, видеокарта забирает оттуда же — ничего не копируется.
import { build, pages, simd } from './simd.js';
import { Support, LEG_LEVELS, LEG_N } from './cloth.js';
import { FRAME, PICK, table } from './cloth-simd.js';

const MAX = { nu: 288, nv: 34, flat: 500, seams: 14 };   // сетка крупнее считается эталоном
const SIZE = 8 << 20;                        // памяти на одно платье: все его поверхности — около 5 МБ
const LEG_PAD = .012;                        // самый толстый слой, с которым зовут вывод из ног, м
const PAD = 64, W = MAX.nu * 4 + PAD * 2, FW = 2048;   // байт: запас строки с краёв, строка узлов, строка рисуемых столбцов
const C = { PAD, W, W2: W * 2, W3: W * 3, W6: W * 6, W9: W * 9, FW, MAT: 0 };
{ let at = 64; const take = (name, bytes) => { C[name] = at; at += bytes + 63 & ~63; }; take('LEGS', (LEG_LEVELS + 1) * LEG_N * 4); take('FAR', LEG_LEVELS * 4 + 16); take('Q1', C.W3 * MAX.nv); take('Q2', C.W3 * (MAX.nv + 2)); take('RP', C.W3); take('RV', C.W3); take('RO', W); take('FL', FW * 10); take('IO', MAX.nu * MAX.nv * 12 + 64); C.FREE = at; }
C.DQ = C.Q2 + C.W3 - C.Q1; C.DV = C.RV - C.RP; C.ROW = C.RO + PAD; C.FEND = C.FL + FW * 10;

// ───────────── куски текста ядер ─────────────
const AX = ['x', 'y', 'z'], sq = (v) => AX.map((k) => `${v}${k} * ${v}${k}`).join(' + ');
/** Четыре точки x y z подряд ↔ три вектора. */
const LOAD3 = (at) => `vec a = f4(${at}), b = f4(${at} + 16), c = f4(${at} + 32), t = shuf(b, c, 2, 3, 4, 5), u = shuf(a, b, 1, 2, 4, 5), w = shuf(t, c, 1, 2, 6, 7), px = shuf(a, t, 0, 3, 4, 7), py = shuf(u, w, 0, 2, 4, 6), pz = shuf(u, w, 1, 3, 5, 7);`;
const STORE3 = (at, x, y, z) => `vec a = shuf(${x}, ${y}, 0, 4, 1, 5), b = shuf(${x}, ${y}, 2, 6, 3, 7); put4(${at}, shuf(a, ${z}, 0, 1, 4, 2)); put4(${at} + 16, shuf(shuf(a, ${z}, 3, 5, 3, 5), b, 0, 1, 4, 5)); put4(${at} + 32, shuf(b, ${z}, 6, 2, 3, 7));`;
/** Сплайн по кругу: столбцы в узлах (n), при two — ещё и посередине (m); i — место в строке узлов, d — в строке рисуемых столбцов. */
function across(two) {
  const S = two ? ['n', 'm'] : ['n'], out = []; const at = (base, j, c) => `f4(i + ${base + PAD + j * W + c * 4})`;
  AX.forEach((k, j) => {
    const x = (q) => k + q, row = (from, base) => `vec ${[0, 1, 2, 3].slice(0, two ? 4 : 3).map((c) => `${x(from + c)} = ${at(base, j, c - 1)}`).join(', ')};`; out.push(row(0, C.RP), row(4, C.RV));
    out.push(`vec np${k} = (${x(0)} + ${x(2)}) * w1 + ${x(1)} * w4, nu${k} = (${x(2)} - ${x(0)}) * .5, nv${k} = (${x(4)} + ${x(6)}) * w1 + ${x(5)} * w4;`);
    if (two) out.push(`vec mp${k} = (${x(0)} + ${x(3)}) * h1 + (${x(1)} + ${x(2)}) * h2, mu${k} = (${x(3)} - ${x(0)}) * .125 + (${x(2)} - ${x(1)}) * .625, mv${k} = (${x(4)} + ${x(7)}) * h1 + (${x(5)} + ${x(6)}) * h2;`);
  });
  for (const s of S) out.push(`vec ${s}nx = ${s}vy * ${s}uz - ${s}vz * ${s}uy, ${s}ny = ${s}vz * ${s}ux - ${s}vx * ${s}uz, ${s}nz = ${s}vx * ${s}uy - ${s}vy * ${s}ux, ${s}l = side / sqrt(${sq(s + 'n')} + 1e-20), ${s}t = one / sqrt(${sq(s + 'v')} + 1e-20); ${AX.map((k) => `${s}n${k} *= ${s}l; ${s}v${k} *= ${s}t;`).join(' ')}`);
  out.push(`vec ns = f4(i + ${C.ROW})${two ? `, ms = (ns + f4(i + ${C.ROW + 4})) * .5` : ''};`);
  ['px', 'py', 'pz', 'nx', 'ny', 'nz', 'vx', 'vy', 'vz', 's'].forEach((v, k) => { const o = C.FL + k * FW; out.push(two ? `put4(d + ${o}, shuf(n${v}, m${v}, 0, 4, 1, 5)); put4(d + ${o + 16}, shuf(n${v}, m${v}, 2, 6, 3, 7));` : `put4(d + ${o}, n${v});`); });
  return `for (int i = 0, d = 0; i < nb; i += 16) { ${out.join('\n      ')} d += ${two ? 32 : 16}; }`;
}

const TEXT = `
fn unpack(int s, int d, int n) { for (int e = d + n * 4; d < e; d += 16) { ${LOAD3('s')} put4(d, px); put4(d + W, py); put4(d + W2, pz); s += 48; } }
// края строки: у круга — продолжение, у полотнища — по прямой
fn wrap(int d, int nb, int closed) { if (closed) { put1(d - 4, f1(d + nb - 4)); put1(d + nb, f1(d)); put1(d + nb + 4, f1(d + 4)); } else { float e = 2. * f1(d + nb - 4) - f1(d + nb - 8); put1(d - 4, 2. * f1(d) - f1(d + 4)); put1(d + nb, e); put1(d + nb + 4, e); } }
// строка за краем: продолжение двух соседних, s — шаг к ним
fn ghost(int d, int s, int nb) { for (int o = d; o < d + W3; o += W) { for (int i = o, e = o + nb; i < e; i += 16) { put4(i, f4(i + s) * 2. - f4(i + s + s)); } } }
// рисуемые столбцы f…f + n строки — в вершины: точка, нормаль, касательная с её знаком и третий канал aux
fn weave(int f, int P, int N, int T, int A, int n, float sign) { vec g = splat(sign);
  for (int e = f + n * 4; f < e; f += 16) {
    { vec x = f4(f), y = f4(f + ${FW}), z = f4(f + ${FW * 2}); ${STORE3('P', 'x', 'y', 'z')} }
    { vec x = f4(f + ${FW * 3}), y = f4(f + ${FW * 4}), z = f4(f + ${FW * 5}); ${STORE3('N', 'x', 'y', 'z')} }
    { vec x = f4(f + ${FW * 6}), y = f4(f + ${FW * 7}), z = f4(f + ${FW * 8}), a = shuf(x, y, 0, 4, 1, 5), b = shuf(z, g, 0, 4, 1, 5), c = shuf(x, y, 2, 6, 3, 7), d = shuf(z, g, 2, 6, 3, 7); put4(T, shuf(a, b, 0, 1, 4, 5)); put4(T + 16, shuf(a, b, 2, 3, 6, 7)); put4(T + 32, shuf(c, d, 0, 1, 4, 5)); put4(T + 48, shuf(c, d, 2, 3, 6, 7)); }
    vec s = f4(f + ${FW * 9}); put1(A, lane(s, 0)); put1(A + 16, lane(s, 1)); put1(A + 32, lane(s, 2)); put1(A + 48, lane(s, 3)); P += 48; N += 48; T += 64; A += 64; } }
// строка a — середина соседних, n чисел
fn between(int a, int s, int n) { int e = a + n / 4 * 16; for (; a < e; a += 16) { put4(a, (f4(a - s) + f4(a + s)) * .5); } e += n % 4 * 4; for (; a < e; a += 4) { put1(a, (f1(a - s) + f1(a + s)) * .5); } }

fn mesh(int card, int p, int live, int half) {
  int nu = i1(card), nv = i1(card + 4), su = i1(card + 8), sv = i1(card + 12), closed = i1(card + 16), mu = i1(card + 20), P = i1(card + 24), N = i1(card + 28), T = i1(card + 32), A = i1(card + 36) + 8, occ = i1(card + 40), dim = i1(card + 44), crisp = i1(card + 48), segs = i1(card + 52); float sign = f1(card + 56);
  int nb = nu * 4, last = (live - 1) / sv; if (last > nv - 2) { last = nv - 2; } int rows = last + 4; if (rows > nv) { rows = nv; }
  // 1) предыскажение по кругу
  for (int r = 0; r < rows; r += 1) { int q = Q1 + PAD + r * W3; unpack(p + r * nu * 12, q, nu); float kc = f1(crisp + r * 4); vec c = splat(kc), k = splat(1. + 2. * kc);
    for (int o = q; o < q + W3; o += W) { float a = f1(o), z = f1(o + nb - 4); if (closed) { put1(o - 4, z); put1(o + nb, a); } vec was = f4(o - 16); for (int i = o, e = o + nb; i < e; i += 16) { vec x = f4(i), l = shuf(was, x, 3, 4, 5, 6), n = f4(i + 4); was = x; put4(i, x * k - (l + n) * c); } if (!closed) { put1(o, a); put1(o + nb - 4, z); } } }
  // 2) и по высоте — в другую таблицу; крайние строки как есть, за ними — продолжение
  for (int r = 0; r < rows; r += 1) { int q = Q1 + PAD + r * W3, edge = (r == 0) | (r == nv - 1); if (!edge) { if (r == rows - 1) { break; } }
    for (int o = q; o < q + W3; o += W) { int i = o, e = o + nb; if (edge) { for (; i < e; i += 16) { put4(i + DQ, f4(i)); } } else { for (; i < e; i += 16) { put4(i + DQ, f4(i) * 1.3333333 - (f4(i - W3) + f4(i + W3)) * .16666667); } } } }
  ghost(Q2 + PAD, W3, nb); if (rows == nv) { ghost(Q2 + PAD + (nv + 1) * W3, -W3, nb); }
  // 3) строка за строкой: сплайн по высоте, потом по кругу
  vec w1 = splat(${1 / 6}), w4 = splat(${2 / 3}), h1 = splat(${1 / 48}), h2 = splat(${23 / 48}), one = splat(1.), side = splat(sign);
  for (int m = 0; m < live; m += 1) { if (half & m & 1) { if (m < live - 1) { continue; } }
    int r = m / sv, k = m - r * sv; if (r > nv - 2) { r = nv - 2; k = sv; } float t = float(k) / float(sv), s = 1. - t;
    vec a0 = splat(s * s * s / 6.), a1 = splat((3. * t * t * t - 6. * t * t + 4.) / 6.), a2 = splat((3. * t * t - 3. * t * t * t + 3. * t + 1.) / 6.), a3 = splat(t * t * t / 6.), b0 = splat(-.5 * s * s), b1 = splat(1.5 * t * t - 2. * t), b2 = splat(t - 1.5 * t * t + .5), b3 = splat(.5 * t * t);
    for (int o = 0; o < W3; o += W) { int d = RP + PAD + o; for (int i = Q2 + PAD + r * W3 + o, e = i + nb; i < e; i += 16) { vec y0 = f4(i), y1 = f4(i + W3), y2 = f4(i + W6), y3 = f4(i + W9); put4(d, y0 * a0 + y1 * a1 + y2 * a2 + y3 * a3); put4(d + DV, y0 * b0 + y1 * b1 + y2 * b2 + y3 * b3); d += 16; } d = RP + PAD + o; wrap(d, nb, closed); wrap(d + DV, nb, closed); }
    { int i = occ + r * nb, j = dim + r * nb; vec f = splat(t); for (int d = ROW, e = ROW + nb; d < e; d += 16) { vec a = f4(i) * f4(j), b = f4(i + nb) * f4(j + nb); put4(d, a + (b - a) * f); i += 16; j += 16; } if (closed) { put1(ROW + nb, f1(ROW)); } else { put1(ROW + nb, f1(ROW + nb - 4)); } }
    if (su == 2) { ${across(true)} } else { ${across(false)} }
    if (closed) { for (int d = FL; d < FEND; d += FW) { put1(d + nb * su, f1(d)); } }
    for (int g = segs; i1(g + 8) > 0; g += 12) { int o = m * mu + i1(g + 4); weave(FL + i1(g) * 4, P + o * 12, N + o * 12, T + o * 16, A + o * 16, i1(g + 8), sign); } }
  // 4) издали строки между узлами не рисуются: отделке хватит среднего
  if (half) { int d3 = mu * 12, d4 = mu * 16; for (int m = 1; m < live - 1; m += 2) { between(P + m * d3, d3, mu * 3); between(N + m * d3, d3, mu * 3); between(T + m * d4, d4, mu * 4); for (int a = A + m * d4, e = a + d4; a < e; a += 16) { put1(a, (f1(a - d4) + f1(a + d4)) * .5); } } }
}

// ───── затенение складок
fn shade(int p, int occ, int nu, int nv, int closed, int reach, float deep, float k) { int nb = nu * 4, w = reach * 4;
  for (int r = 0; r < nv; r += 1) { int q = Q1 + PAD; unpack(p, q, nu); p += nu * 12;
    for (int o = q; o < q + W3; o += W2) { for (int j = 4; j <= w; j += 4) { if (closed) { put1(o - j, f1(o + nb - j)); put1(o + nb + j - 4, f1(o + j - 4)); } else { put1(o - j, f1(o)); put1(o + nb + j - 4, f1(o + nb - 4)); } } }
    for (int i = q, e = q + nb; i < e; i += 16) { vec ax = f4(i - w), az = f4(i - w + W2), gx = f4(i + w), gz = f4(i + w + W2), ex = gx - ax, ez = gz - az, h = (((az + gz) * .5 - f4(i + W2)) * ex - ((ax + gx) * .5 - f4(i)) * ez) / sqrt(ex * ex + ez * ez + 1e-9) * deep, o = f4(occ); put4(occ, o + (max(1. - max(h, 0.), .12) - o) * k); occ += 16; } } }

// ───── вывести n точек из пары ног; последняя четвёрка сдвигается назад, чтобы кончиться ровно на n
fn clear(int P, int n, float pad, float reach, float il) { ${FRAME(false)} int end = P + n * 12 - 48;
  for (int i = P; i < end + 48; i += 48) { if (i > end) { i = end; } ${LOAD3('i')}
    vec rx = px - t0, ry = py - t1, rz = pz - t2, f = (rx * y0 + ry * y1 + rz * y2) * il, hit = f < ${LEG_LEVELS - 1.001}; if (!any(hit)) { continue; } f = min(max(f, 0.), ${LEG_LEVELS - 1.001}); vec G = ints(f), T = f - floats(G), lx = rx * x0 + ry * x1 + rz * x2, lz = rx * z0 + ry * z1 + rz * z2; ${PICK}
    vec far = splat(f1(FAR + g0 * 4)); far = set(far, 1, f1(FAR + g1 * 4)); far = set(far, 2, f1(FAR + g2 * 4)); far = set(far, 3, f1(FAR + g3 * 4)); hit = hit & (lx * lx + lz * lz < far); if (!any(hit)) { continue; }   // сюда ноги не достают
    ${table('LEGS', 0, 'xl', 'zl', 'rl', 'la')} ${table('LEGS', 16, 'lb', 'lc', 'xr', 'zr')}
    vec ex = xr - xl, ez = zr - zl, qx = lx - xl, qz = lz - zl, h = min(max((qx * ex + qz * ez) / (ex * ex + ez * ez + 1e-9), 0.), 1.), wx = qx - ex * h, wz = qz - ez * h; hit = hit & (wx * wx + wz * wz <= reach * reach); if (!any(hit)) { continue; }
    ${table('LEGS', 32, 'rr', 'ra', 'rb', 'rc')} vec ma = la + ra, mb = lb + rb, mc = lc + rc, ux = ma * ex + mb * ez, uz = mb * ex + mc * ez, s = min(max(((ma * qx + mb * qz) * ux + (mb * qx + mc * qz) * uz) / (ux * ux + uz * uz + 1e-9), 0.), 1.), R = rl + (rr - rl) * s + pad; qx -= ex * s; qz -= ez * s;
    vec ga = la + (ra - la) * s, gb = lb + (rb - lb) * s, gc = lc + (rc - lc) * s, dx = ga * qx + gb * qz, dz = gb * qx + gc * qz, d2 = dx * dx + dz * dz; hit = hit & (d2 < R * R); if (!any(hit)) { continue; } vec k = (R / sqrt(d2 + 1e-8) - 1.) & hit, mx = qx * k, mz = qz * k;
    px += mx * x0 + mz * z0; py += mx * x1 + mz * z1; pz += mx * x2 + mz * z2; { ${STORE3('i', 'px', 'py', 'pz')} } } }
`;

const rooms = new WeakMap(); let room = null;
/** Память ядер на одно платье: вершины поверхностей, их узлы и рабочие таблицы. */
export class Room {
  constructor() { const memory = this.memory = pages(SIZE), B = this.buffer = memory.buffer; this.f = new Float32Array(B); this.i = new Int32Array(B); this.top = C.FREE; this.sup = null; this.ver = -1; rooms.set(B, this); this.K = null; const K = build(TEXT, { consts: C, memory, ready: (k) => { this.K = k; } }); if (K) this.K = K; }
  /** Массив из n чисел в этой памяти; за концом — запас, ядра читают и пишут четвёрками. */
  floats(n) { const at = this.top; this.top = at + n * 4 + 127 & ~63; return new Float32Array(this.buffer, at, n); }
  fits(n) { return this.top + n * 4 < SIZE; }
  /** Адрес узлов p; чужой массив сперва копируется. */
  at(p) { if (p.buffer === this.buffer) return p.byteOffset; this.f.set(p, C.IO >> 2); return C.IO; }
  /** Ноги этого кадра (Support.ver): кадр таза, таблица и квадрат расстояния от оси, дальше которого на этой высоте они не достают: дальняя ось плюс самый вытянутый овал. */
  legs(S) {
    if (this.sup === S && this.ver === S.ver) return; this.sup = S; this.ver = S.ver; const { f } = this, L = S.legs1, o = C.FAR >> 2; f.set(S.m1, 0); f.set(L, C.LEGS >> 2); let was = 0, wide = 0;
    for (let g = LEG_LEVELS - 1; g >= 0; g--) { let d = 0, w = 0; for (let i = g * LEG_N, e = i + LEG_N; i < e; i += 6) { const a = L[i + 3], b = L[i + 4], c = L[i + 5], low = (a + c) / 2 - Math.sqrt((a - c) * (a - c) / 4 + b * b); d = Math.max(d, L[i] * L[i] + L[i + 1] * L[i + 1]); w = Math.max(w, (L[i + 2] + LEG_PAD) / Math.max(.2, low)); } d = Math.sqrt(d); const far = Math.max(d, was) + Math.max(w, wide) + .002; f[o + g] = far * far; was = d; wide = w; }
  }
  clear(S, P, from, n, pad, reach) { this.legs(S); this.K.clear(P.byteOffset + from * 12, n, pad, reach, (LEG_LEVELS - 1) / S.legTop); }
}
/** Место под поверхность: n чисел одним куском памяти или null — тогда обычные массивы и эталонный счёт. */
export function roomFor({ nu, nv, su, seams }, n) { if (!simd() || nu > MAX.nu || nu < 4 || nv > MAX.nv || su > 2 || nu * su >= MAX.flat || seams.length > MAX.seams) return null; if (!room || !room.fits(n)) room = new Room(); return room.fits(n) ? room : null; }
Support.fast = (P) => { const R = rooms.get(P.buffer); return R && R.K ? R : null; };
