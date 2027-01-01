// cloth-simd.js — физика ткани быстрыми ядрами (simd.js): те же шаги и тот же порядок, что в cloth.js, но по четыре точки разом.
// Эталон — cloth.js: правка физики делается там и повторяется здесь, сверяет их test/cloth-simd.test.mjs. Без SIMD (старый браузер, запрет страницы) всё считает эталон.
//
// Память: плоскости x, y, z отдельно; строка — nu столбцов и по четыре запасных с краёв. В запасе лежит продолжение круга, поэтому шов считается как все;
// у распашной там копия края, и лишняя пара сама даёт ноль. Адрес i — место в плоскости PX, остальные плоскости стоят на постоянном расстоянии от него.
import { build, pages } from './simd.js';
import { CLOTH, RY, HIP_D, LEG_LEVELS, LEG_N } from './cloth.js';

const PLANES = ['PX', 'PY', 'PZ', 'QX', 'QY', 'QZ', 'VX', 'VY', 'VZ', 'GX', 'GY', 'GZ', 'NX', 'NY', 'NZ', 'LU', 'LV', 'L1', 'L2', 'BU', 'BV', 'LO', 'TH', 'FL'];
const ROWS = ['EFF', 'HOLD', 'SPIN', 'CAP', 'GVA', 'GVB', 'TWS', 'TWC', 'GIR'], COLS = ['GUA', 'GUB', 'SU', 'CU'], LAYER = ['MAPU', 'MAPV', 'GAPS', 'TWR', 'TWB', 'UP', 'UN', 'UV'];
const HS = 20, TAB = 48;                    // столбцов в таблице бёдер с запасом за полный круг; байт в строке таблиц тела и ног
const LOW = [160, 40];                      // больше такой сетки под верхним слоем не бывает

// ───────────── куски текста ядер ─────────────
const n = (x) => (Number.isInteger(x) ? x + '.' : String(x)), AX = ['x', 'y', 'z'], up = (k) => k.toUpperCase(), O3 = ['0', 'SZ', 'SZ2'];
/** Точка целиком: прочесть четыре по адресу at в vx vy vz; записать e(ось); скалярное произведение; сумма дорожек. */
const get = (v, at) => `vec ${AX.map((k) => `${v}${k} = f4(${at} + P${up(k)})`).join(', ')};`, put = (at, e, P = 'P') => AX.map((k) => `put4(${at} + ${P}${up(k)}, ${e(k)});`).join(' '), dot = (a, b = a) => `(${AX.map((k) => `${a}${k} * ${b}${k}`).join(' + ')})`, sum = (v) => `(lane(${v}, 0) + lane(${v}, 1) + lane(${v}, 2) + lane(${v}, 3))`, gap = 'vec dx = bx - ax, dy = by - ay, dz = bz - az';
/** Пары соседей в восьми столбцах: по одному (step 1) или через один (step 2) — разобрать на левые 0 и правые 1 и собрать обратно. */
const pairs = (step, axes = AX) => { const [l, r, a, b] = step === 1 ? ['0, 2, 4, 6', '1, 3, 5, 7', '0, 4, 1, 5', '2, 6, 3, 7'] : ['0, 1, 4, 5', '2, 3, 6, 7', '0, 1, 4, 5', '2, 3, 6, 7'], at = (k) => `i + P${up(k)}`; return { l, get: axes.map((k) => `vec ${k}a = f4(${at(k)}), ${k}b = f4(${at(k)} + 16), ${k}0 = shuf(${k}a, ${k}b, ${l}), ${k}1 = shuf(${k}a, ${k}b, ${r});`).join(' '), put: axes.map((k) => `put4(${at(k)}, shuf(${k}0, ${k}1, ${a})); put4(${at(k)} + 16, shuf(${k}0, ${k}1, ${b}));`).join(' ') }; }, ONE = pairs(1), FLAT = pairs(1, ['x', 'z']), TWO = pairs(2);
const meet = (L, f) => `vec dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, d2 = ${dot('d')}, L = ${L}, s = d2 - L, f = s / (d2 + L) * ${f}; dx *= f; dy *= f; dz *= f; x0 += dx; y0 += dy; z0 += dz; x1 -= dx; y1 -= dy; z1 -= dz;`;
/** Таблица: у каждой дорожки своя строка g0…g3 и доля h0…h3 до следующей. Четыре четвёрки поворачиваются, и столбцы таблицы становятся дорожками с именами out. */
export const PICK = `int g0 = ilane(G, 0), g1 = ilane(G, 1), g2 = ilane(G, 2), g3 = ilane(G, 3); float h0 = lane(T, 0), h1 = lane(T, 1), h2 = lane(T, 2), h3 = lane(T, 3);`;
export const table = (at, off, ...out) => { const k = '_' + out[0], row = (q) => `f4(${at} + g${q} * ${TAB} + ${off})`; return `vec ${[0, 1, 2, 3].map((q) => `${k}${q} = ${row(q)} + (f4(${at} + g${q} * ${TAB} + ${off + TAB}) - ${row(q)}) * h${q}`).join(', ')}, ${k}a = shuf(${k}0, ${k}1, 0, 1, 4, 5), ${k}b = shuf(${k}2, ${k}3, 0, 1, 4, 5), ${k}c = shuf(${k}0, ${k}1, 2, 3, 6, 7), ${k}d = shuf(${k}2, ${k}3, 2, 3, 6, 7), ${out.map((x, i) => `${x} = shuf(${k}${i < 2 ? 'a' : 'c'}, ${k}${i < 2 ? 'b' : 'd'}, ${i % 2 ? '1, 3, 5, 7' : '0, 2, 4, 6'})`).join(', ')};`; };
/** Кадр таза: столбцы x y z и сдвиг t, при move — и их ход за подшаг: X Y Z T. Точка в его системе и обратно. */
export const FRAME = (move = true) => `float ${['x', 'y', 'z', 't'].flatMap((k, i) => [0, 1, 2].flatMap((j) => [`${k}${j} = f1(MAT + ${(i * 3 + j) * 4})`, ...(move ? [`${up(k)}${j} = f1(MAT + ${48 + (i * 3 + j) * 4})`] : [])])).join(', ')};`;
const INTO = 'vec rx = px - t0, ry = py - t1, rz = pz - t2, ly = rx * y0 + ry * y1 + rz * y2;';
/** Вытолкнуть на (mx, my, mz) в системе таза и притормозить о тело: точка на нём едет вместе с ним. */
const pushed = (grip) => AX.map((k, j) => { const g = grip[j]; return `vec n${k} = p${k} + mx * x${j} + my * y${j} + mz * z${j};${g ? ` n${k} -= (n${k} - f4(i + Q${up(k)}) - (lx * X${j} + ly * Y${j} + lz * Z${j} + T${j})) * ${n(g)};` : ''} put4(i + P${up(k)}, sel(hit, n${k}, p${k}));`; }).join(' ');

/** Текст ядер. closed — юбка по кругу; иначе полотнище распашной. */
function source(closed) {
  // запас строки a: sides — с обеих сторон, для соседей; right — справа k столбцов (у полотнища — копия from); back — вернуть их в начало круга
  const sides = (a) => O3.map((o) => (closed ? `put4(${a} + ${o} + NB, f4(${a} + ${o})); put4(${a} + ${o} - 16, f4(${a} + ${o} + NB - 16));` : `put1(${a} + ${o} + NB, f1(${a} + ${o} + NB - 4)); put1(${a} + ${o} - 4, f1(${a} + ${o}));`)).join(' ');
  const cols = (k, f) => O3.flatMap((o) => Array.from({ length: k }, (_, c) => f(`${o} + ${c * 4}`))).join(' '), right = (a, k = 1, from = `${a} + NB - ${k * 4}`) => cols(k, (o) => `put1(${a} + NB + ${o}, f1(${closed ? a : from} + ${o}));`), back = (a, k = 1) => (closed ? cols(k, (o) => `put1(${a} + ${o}, f1(${a} + NB + ${o}));`) : '');
  /** По всем строкам с from, четвёрками: b — начало строки, i — место. */
  const rows = (from, to, head, body, step = 16) => `for (int r = ${from}; r < ${to}; r += 1) { int b = P0 + r * S; ${head} for (int i = b; i < b + NB; i += ${step}) { ${body} } }`, ends = 'float wi = 1., wj = 1.; if (r == 0) { wi = 0.; wj = 2.; }';
  /** Чёт и нечет: второй проход начинается со столбца off и заходит за край. */
  const twice = (off, P, body) => `for (int o = 0; o < ${off * 8}; o += ${off * 4}) { if (o) { ${right('b', off)} } for (int i = b + o; i < b + NB; i += 32) { ${P.get} ${body} ${P.put} } if (o) { ${back('b', off)} } }`;
  const slant = (L, A, B) => `for (int i = b; i < b + NB; i += 16) { ${get('a', A)} ${get('b', B)} ${gap}, d2 = ${dot('d')}, L = max(f4(i + ${L}) * k + f4(i + LU) * ka + f4(i + LV) * kb, 1e-7), f = (d2 - L) / (d2 + L), u = f * wi, w = f * wj; ${put(A, (q) => `a${q} + d${q} * u`)} ${put(B, (q) => `b${q} - d${q} * w`)} }`;
  return `
// ───── раскладка: x y z подряд ↔ три плоскости
fn split(int s, int d) { for (int r = 0; r < NV; r += 1) { int i = d + r * S, e = i + NB; for (; i < e; i += 16) { vec a = f4(s), b = f4(s + 16), c = f4(s + 32), t = shuf(b, c, 2, 3, 4, 5), u = shuf(a, b, 1, 2, 4, 5), w = shuf(t, c, 1, 2, 6, 7); put4(i, shuf(a, t, 0, 3, 4, 7)); put4(i + SZ, shuf(u, w, 0, 2, 4, 6)); put4(i + SZ2, shuf(u, w, 1, 3, 5, 7)); s += 48; } } }
fn join(int s, int d) { for (int r = 0; r < NV; r += 1) { int i = s + r * S, e = i + NB; for (; i < e; i += 16) { vec x = f4(i), y = f4(i + SZ), z = f4(i + SZ2), p = shuf(x, y, 0, 4, 1, 5), q = shuf(x, y, 2, 6, 3, 7); put4(d, shuf(p, z, 0, 1, 4, 2)); put4(d + 16, shuf(shuf(p, z, 3, 5, 3, 5), q, 0, 1, 4, 5)); put4(d + 32, shuf(q, z, 6, 2, 3, 7)); d += 48; } } }

// ───── силы такта
fn forces(float H, float grav, float dm, float wx, float wy, float wz, float gust, float air, float sw, float pm, float R, float rk, float rd, float ck, float cd, float ox, float oz) {
  vec sp = splat(0.), go = splat(0.); float R2 = R * R;
  for (int r = 1; r < NV; r += 1) { int b = P0 + r * S, dn = 0, col = 0; if (r < NV - 1) { dn = S; } float f = float(r) / float(NV - 1), g0 = f1(GVA + r * 4) * gust + wx, g1 = f1(GVB + r * 4) * gust + wz, drv = f1(HOLD + r * 4) * H, swr = sw * (1. - .35 * f), pmr = pm * f, sr = f1(SPIN + r * 4) * H, top = f1(CAP + r * 4); ${sides('b')}
    for (int i = b; i < b + NB; i += 16) { ${get('p', 'i')} vec ${AX.map((k) => `a${k} = f4(i + P${up(k)} + 4) - f4(i + P${up(k)} - 4), b${k} = f4(i + dn + P${up(k)}) - f4(i - S + P${up(k)})`).join(', ')};
      vec nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax, l = 1. / sqrt(${dot('n')} + 1e-12); nx *= l; ny *= l; nz *= l; ${put('i', (k) => 'n' + k, 'N')}
      vec vx = f4(i + VX) * dm, vy = f4(i + VY) * dm - grav, vz = f4(i + VZ) * dm, qx = px - ox, qz = pz - oz, rx = vx - g0 - f4(GUA + col) * gust - swr * qz - pmr * qx, ry = vy - wy, rz = vz - g1 - f4(GUB + col) * gust + swr * qx - pmr * qz, a = sqrt(${dot('r')}) * (air * H), k = ${dot('r', 'n')} * a / (1. + a);
      vx = vx - nx * k + (f4(i + GX) - px) * drv + sr * qz; vy = vy - ny * k + (f4(i + GY) - py) * drv; vz = vz - nz * k + (f4(i + GZ) - pz) * drv - sr * qx;
      if (rk > 0.) { vec d2 = qx * qx + qz * qz, far = d2 > R2; if (any(far)) { vec d = sqrt(d2 + 1e-12), out = max((vx * qx + vz * qz) / d, 0.), c = (((d - R) * rk + out * rd) / d) & far; vx -= qx * c; vz -= qz * c; } }
      vec high = py > top; if (any(high)) { vy = sel(high, vy - max(vy, 0.) * cd - (py - top) * ck, vy); }
      vec q2 = ${dot('v')}, z = min(${n(CLOTH.vmax)} / sqrt(q2 + 1e-9), 1.); go += min(q2, ${n(CLOTH.vmax ** 2)}); sp += rx * rx + rz * rz; ${put('i', (k) => `v${k} * z`, 'V')} col += 16; } }
  put1(OUT, ${sum('sp')}); put1(OUT + 4, ${sum('go')});
  // внутреннее трение: чётные столбцы, потом нечётные
  vec even = f4(EVEN); for (int r = 1; r < NV; r += 1) { int b = P0 + VX + r * S; ${['w, v', 'v, w'].map((s) => `${sides('b')} for (int i = b; i < b + NB; i += 16) { ${O3.map((o) => `{ vec v = f4(i + ${o}), w = v + ((f4(i + ${o} - 4) + f4(i + ${o} + 4)) * .5 - v) * ${n(CLOTH.inner)}; put4(i + ${o}, sel(even, ${s})); }`).join(' ')} }`).join(' ')} }
}

// ───── подшаг: предсказать, талия — по кадру; в конце — скорость
fn predict(float h, float t) {
  for (int i = P0 - 16; i < P0 - 16 + SZ3; i += 16) { vec x = f4(i); put4(i + QX, x); put4(i, x + f4(i + VX) * h); }
  for (int i = 0; i < NB; i += 16) { ${O3.map((o, k) => `{ vec a = f4(PINA + i + S * ${k}); put4(P0 + i + ${o}, a + (f4(PINB + i + S * ${k}) - a) * t); }`).join(' ')} }
}
fn finish(float iv) { for (int k = P0 - 16; k < P0 - 16 + SZ3; k += SZ) { for (int i = k + S; i < k + SZ; i += 16) { put4(i + VX, (f4(i) - f4(i + QX)) * iv); } } }

// ───── связи
fn warp(float ks, float kc) { ${rows(0, 'NV - 1', ends, `${get('a', 'i')} ${get('b', 'i + S')} ${gap}, d2 = ${dot('d')}, L = f4(i + LV), s = d2 - L, f = s / (d2 + L) * sel(s > 0., ks, kc), u = f * wi, w = f * wj; ${put('i', (k) => `a${k} + d${k} * u`)} ${put('i + S', (k) => `b${k} - d${k} * w`)}`)} }
fn bendV(float ks) { ${rows(0, 'NV - 2', ends, `${get('a', 'i')} ${get('b', 'i + S2')} ${gap}, d2 = ${dot('d')}, L = f4(i + BV), f = (d2 - L) / (d2 + L) * sel(d2 < L * ${n(CLOTH.fold[0])}, ${n(CLOTH.fold[1])}, ks), u = f * wi, w = f * wj; ${put('i', (k) => `a${k} + d${k} * u`)} ${put('i + S2', (k) => `b${k} - d${k} * w`)}`)} }
fn weft(float ks, float kc) { for (int r = 1; r < NV; r += 1) { int b = P0 + r * S; float g = f1(EFF + r * 4); ${twice(1, ONE, meet(`shuf(f4(i + LU), f4(i + LU + 16), ${ONE.l}) * g`, 'sel(s > 0., ks, kc)'))} } }
fn bendU(float ks) { for (int r = 1; r < NV; r += 1) { int b = P0 + r * S; float g = f1(EFF + r * 4); ${twice(2, TWO, meet(`shuf(f4(i + BU), f4(i + BU + 16), ${TWO.l}) * g`, 'ks'))} } }
fn shear(float ks) { for (int r = 0; r < NV - 1; r += 1) { int b = P0 + r * S, c = b + S; float g = f1(EFF + r * 4), k = sqrt(g), ka = g - k, kb = 1. - k, wi = ks, wj = ks; if (r == 0) { wi = 0.; wj = ks * 2.; }
  ${right('c', 1, 'b + NB - 4')} ${slant('L1', 'i', 'i + S + 4')} ${back('c')}
  ${right('b', 1, 'c + NB - 4')} ${slant('L2', 'i + 4', 'i + S')} ${back('b')} } }
fn unknot(float kv, float ku, float iron, float press) {
  for (int r = 1; r < NV; r += 1) { int b = P0 + r * S, dn = 0; float g = 0.; if (r < NV - 1) { dn = S; g = press; } ${sides('b')} vec ${AX.map((k) => `w${k} = f4(b + P${up(k)} - 16)`).join(', ')}; int calm = (iron == 0.) & (g == 0.);
    for (int i = b; i < b + NB; i += 16) { ${get('p', 'i')} vec ${AX.map((k) => `o${k} = p${k} - shuf(w${k}, p${k}, 3, 4, 5, 6), e${k} = f4(i + P${up(k)} + 4) - p${k}, a${k} = p${k} - f4(i - S + P${up(k)}), d${k} = f4(i + dn + P${up(k)}) - p${k}`).join(', ')}, sv = ${dot('a', 'd')}, su = ${dot('o', 'e')}; wx = px; wy = py; wz = pz;
      if (calm) { if (!any((sv < 0.) | (su < 0.))) { continue; } }
      vec v = (min(sv * sv * ${n(CLOTH.unknot[2])} / (${dot('a')} * ${dot('d')} + 1e-14), 1.) * kv) & (sv < 0.), u = max((min(su * su * ${n(CLOTH.unknot[2])} / (${dot('o')} * ${dot('e')} + 1e-14), 1.) * ku) & (su < 0.), iron), m = (1. - v) * .5, free = !((f4(i + FL) > 0.) & (py < ${n(CLOTH.lying)})), h = (u * m + v * .25) & free, j = (g * m + v * .25) & free;
      ${AX.map((k) => `{ vec c = (e${k} - o${k}) * h + (d${k} - a${k}) * j; put4(i + P${up(k)}, p${k} + c); put4(i + Q${up(k)}, f4(i + Q${up(k)}) + c); }`).join(' ')} } }
}
fn orderly(float X, float Z, float rim) { for (int r = 1; r < NV; r += 1) { int b = P0 + r * S; float wide = sqrt(f1(EFF + r * 4)) * (1. + rim * float(r) / float(NV - 1));
  ${twice(1, FLAT, `vec cx = (x0 + x1) * .5 - X, cz = (z0 + z1) * .5 - Z, w = (x1 - x0) * cz - (z1 - z0) * cx, q = cx * cx + cz * cz, L = shuf(f4(i + LO), f4(i + LO + 16), ${FLAT.l}) * wide, bad = !((w > 0.) & (w * w >= L * L * q)); if (!any(bad)) { continue; } vec d = 1. / sqrt(q + 1e-9), k = ((L - w * d) * .5 * d) & bad, tx = cz * k, tz = cx * k; x0 -= tx; z0 += tz; x1 += tx; z1 -= tz;`)} } }
fn limits() {
  for (int r = 2; r < NV; r += 1) { int d = r * S; for (int i = P0; i < P0 + NB; i += 16) { ${get('a', 'i')} ${get('b', 'i + d')} ${gap}, d2 = ${dot('d')}, L = f4(i + d + TH) * ${n(CLOTH.tether)}, far = d2 > L * L; if (any(far)) { vec f = (1. - L / sqrt(d2 + 1e-12)) & far; ${put('i + d', (k) => `b${k} - d${k} * f`)} } } }
  ${closed ? `for (int r = 2; r < NV; r += 1) { int b = P0 + r * S; vec cx = splat(0.), cz = splat(0.); for (int i = b; i < b + NB; i += 16) { cx += f4(i); cz += f4(i + PZ); } float X = ${sum('cx')} / float(NU), Z = ${sum('cz')} / float(NU), P = 0., ${AX.map((k) => `${k}0 = f1(b + NB - 24 + P${up(k)})`).join(', ')};
    for (int i = b; i < b + NB; i += 24) { float ${AX.map((k) => `${k} = f1(i + P${up(k)}), d${k} = ${k} - ${k}0`).join(', ')}; P += sqrt(${dot('d')}); x0 = x; y0 = y; z0 = z; }
    float L = f1(GIR + r * 4) * ${n(CLOTH.hoop)} * sqrt(f1(EFF + r * 4)); if (P > L) { float f = min(${n(CLOTH.hoopMax)}, (1. - L / P) * .8); for (int i = b; i < b + NB; i += 16) { vec x = f4(i), z = f4(i + PZ); put4(i, x - (x - X) * f); put4(i + PZ, z - (z - Z) * f); } } }` : ''}
}

// ───── тело: таблицы в доле t кадра, таз с подъюбником, ноги, пол
fn pose(float t, int hips) { for (int i = LEGS; i < LEGS + LEGB; i += 16) { vec a = f4(i + LEGB); put4(i, a + (f4(i + LEGB * 2) - a) * t); } if (hips) { for (int i = HIPS; i < HIPS + HIPB; i += 16) { vec a = f4(i + HIPB); put4(i, a + (f4(i + HIPB * 2) - a) * t); } } }
fn body(float low, float iv, float mx_, float top, float span, float sx, float sz, float lay, float hm) { ${FRAME()} ${rows(1, 'NV', 'int col = SU; float ct = f1(TWC + r * 4), st = f1(TWS + r * 4);', `vec su = f4(col), cu = f4(col + CU - SU); col += 16;
    ${get('p', 'i')} ${INTO} vec f = (ly - low) * iv, hit = f < mx_; if (!any(hit)) { continue; } f = min(max(f, 0.), mx_); vec G = ints(f), T = f - floats(G), w = (top - ly) * span; w *= w; ${PICK} ${table('BODY', 0, 'rm', 'cz', 'kk', 'sl')}
    vec lx = rx * x0 + ry * x1 + rz * x2 - sx * w, lz = rx * z0 + ry * z1 + rz * z2 - sz * w - cz, q2 = lx * lx + lz * lz, Rm = rm + (lay + hm); hit = hit & (q2 < Rm * Rm); if (!any(hit)) { continue; }
    vec q = sqrt(q2 + 1e-10), dx = lx / q, dz = lz / q, ax = su * ct + cu * st, az = cu * ct - su * st, side = dx * ax + dz * az, lost = side < .1; dx = sel(lost, ax, dx); dz = sel(lost, az, dz); q = sel(lost, sel(side < 0., -q, q * side), q);   // провалилась за ось — на свою сторону
    ${table('BODY', 16, 'F0', 'F1', 'F2', 'F3')} ${table('BODY', 32, 'F4', 'F5')} vec c2 = 2. * dz * dz - 1., c3 = 2. * dz * c2 - dz, c4 = 2. * c2 * c2 - 1., c5 = 2. * dz * c4 - c3, R = lay + F0 + F1 * dz + F2 * c2 + F3 * c3 + F4 * c4 + F5 * c5;
    if (hm > 0.) { vec ex = abs(dx), e = ex / (ex + abs(dz)), a = sel(dz < 0., sel(dx < 0., 2. + e, 2. - e), sel(dx < 0., 4. - e, e)) * ${n(HIP_D / 4)}, J = ints(a), K = a - floats(J), hb = splat(0.); ${[0, 1, 2, 3].map((k) => `{ int a = HIPS + g${k} * ${HS * 4} + ilane(J, ${k}) * 4; float u = f1(a), v = f1(a + 4); u += (f1(a + ${HS * 4}) - u) * h${k}; v += (f1(a + ${HS * 4 + 4}) - v) * h${k}; hb = set(hb, ${k}, u + (v - u) * lane(K, ${k})); }`).join(' ')} R += hb; }
    hit = hit & (q < R); if (!any(hit)) { continue; } vec k = kk * (R - q) / (1. + sl * sl), mx = dx * k, mz = dz * k, my = sl * k; ${pushed([CLOTH.grip, CLOTH.grip * .3, CLOTH.grip])}`)} }
fn legs(float il, float lay) { ${FRAME()} ${rows(1, 'NV', '', `${get('p', 'i')} ${INTO} vec f = ly * il, hit = f < ${n(LEG_LEVELS - 1.001)}; if (!any(hit)) { continue; } f = min(max(f, 0.), ${n(LEG_LEVELS - 1.001)}); vec G = ints(f), T = f - floats(G), lx = rx * x0 + ry * x1 + rz * x2, lz = rx * z0 + ry * z1 + rz * z2; ${PICK}
    vec far = splat(f1(FAR + g0 * 4)); far = set(far, 1, f1(FAR + g1 * 4)); far = set(far, 2, f1(FAR + g2 * 4)); far = set(far, 3, f1(FAR + g3 * 4)); hit = hit & (lx * lx + lz * lz < far); if (!any(hit)) { continue; }   // сюда ноги не достают
    ${table('LEGS', 0, 'xl', 'zl', 'rl', 'la')} ${table('LEGS', 16, 'lb', 'lc', 'xr', 'zr')} ${table('LEGS', 32, 'rr', 'ra', 'rb', 'rc')}
    vec ex = xr - xl, ez = zr - zl, qx = lx - xl, qz = lz - zl, ma = la + ra, mb = lb + rb, mc = lc + rc, ux = ma * ex + mb * ez, uz = mb * ex + mc * ez, s = min(max(((ma * qx + mb * qz) * ux + (mb * qx + mc * qz) * uz) / (ux * ux + uz * uz + 1e-9), 0.), 1.), R = rl + (rr - rl) * s + lay; qx -= ex * s; qz -= ez * s;
    vec ga = la + (ra - la) * s, gb = lb + (rb - lb) * s, gc = lc + (rc - lc) * s, dx = ga * qx + gb * qz, dz = gb * qx + gc * qz, d2 = dx * dx + dz * dz; hit = hit & (d2 < R * R); if (!any(hit)) { continue; } vec k = R / sqrt(d2 + 1e-8) - 1., mx = qx * k, mz = qz * k, my = splat(0.); ${pushed([CLOTH.legGrip, 0, CLOTH.legGrip])}`)} }
fn ground(float fy) { ${rows(1, 'NV', '', `vec y = f4(i + PY), h = f4(i + FL) + fy, dip = h - y, low = dip >= 0.; if (!any(low)) { continue; } vec x = f4(i), z = f4(i + PZ), q = f4(i + QY), dx = x - f4(i + QX), dz = z - f4(i + QZ), f = min(splat(${n(CLOTH.floorGrip)}), dip * ${n(CLOTH.floorMu)} / sqrt(dx * dx + dz * dz + 1e-12)); put4(i + PY, max(y, h)); put4(i + QY, sel(low, max(q, h), q)); put4(i, x - ((dx * f) & low)); put4(i + PZ, z - ((dz * f) & low));`)} }
${closed ? '' : `
// ───── верхний слой на нижнем: место нижней сетки — между четырьмя узлами, x y z одной четвёркой
fn over(float h, float hold, float soft, int bnu, int bnv) { int W = bnu * 12; float bn = float(bnu);
  for (int r = 1; r < NV; r += 1) { float tw = f1(TWR + r * 4); for (int c = 0; c < NU; c += 1) { int m = (r * NU + c) * 4; float fv = f1(MAPV + m); if (fv >= float(bnv - 1)) { continue; }
    int r0 = int(fv); float t = fv - float(r0), fu = f1(MAPU + m) + (tw - f1(TWB + r0 * 4)) * bn; fu -= floor(fu / bn) * bn; int c0 = int(fu); float s = fu - float(c0); if (c0 >= bnu) { c0 -= bnu; } int c1 = c0 + 1; if (c1 == bnu) { c1 = 0; }
    int a = (r0 * bnu + c0) * 12, b = (r0 * bnu + c1) * 12; vec w0 = splat((1. - s) * (1. - t)), w1 = splat(s * (1. - t)), w2 = splat((1. - s) * t), w3 = splat(s * t);
    int i = P0 + r * S + c * 4; vec p = set(set(splat(f1(i)), 1, f1(i + PY)), 2, f1(i + PZ)), q = set(set(splat(f1(i + QX)), 1, f1(i + QY)), 2, f1(i + QZ)), ${['UN', 'UP'].map((U) => `${U === 'UN' ? 'nn' : 'at'} = f4(${U} + a) * w0 + f4(${U} + b) * w1 + f4(${U} + a + W) * w2 + f4(${U} + b + W) * w3`).join(', ')}, d = (p - at) * nn; float k = f1(GAPS + m) - (lane(d, 0) + lane(d, 1) + lane(d, 2));
    if (k <= 0.) { if ((hold <= 0.) | (k <= ${n(-CLOTH.clingAt)})) { continue; } } vec vh = (f4(UV + a) * w0 + f4(UV + b) * w1 + f4(UV + a + W) * w2 + f4(UV + b + W) * w3) * h;
    if (hold > 0.) { float o = max(-k, 0.) / ${n(CLOTH.clingAt)}; p -= (p - q - vh) * (hold * (1. - o * o * (3. - 2. * o))); }
    if (k > 0.) { float f = min(k, .03) * .85; p += nn * f; vec y = (p - q - vh) * nn; float away = lane(y, 0) + lane(y, 1) + lane(y, 2); if (away > soft) { q += nn * min(f, away - soft); put1(i + QX, lane(q, 0)); put1(i + QY, lane(q, 1)); put1(i + QZ, lane(q, 2)); } }
    put1(i, lane(p, 0)); put1(i + PY, lane(p, 1)); put1(i + PZ, lane(p, 2)); } } }`}
`;
}

const sizes = new Map();                    // ядра и память — одни на размер сетки: ткань приходит сюда на свой кадр и уходит обратно в cloth.p, v, nrm

/** Быстрый счёт для ткани cloth или null: тогда всё считает cloth.js. */
export function fastFor({ nu, nv, closed }) {
  const key = nu + 'x' + nv + closed; if (!sizes.has(key)) sizes.set(key, nu % 8 ? null : new Fast(nu, nv, closed)); const F = sizes.get(key); return F && F.K ? F : null;
}

class Fast {
  constructor(nu, nv, closed) {
    const S = (nu + 8) * 4, SZ = S * nv, C = { NU: nu, NV: nv, S, S2: S * 2, SZ, SZ2: SZ * 2, SZ3: SZ * 3, NB: nu * 4, OUT: 0, EVEN: 16, MAT: 32, LEGB: LEG_LEVELS * TAB, HIPB: RY * HS * 4 }; let at = 1024; const take = (name, bytes) => { C[name] = at; at += bytes + 31 & ~15; };
    PLANES.forEach((k, i) => { C[k] = i * SZ; }); C.P0 = at + 16; at += SZ * PLANES.length + 32; for (const k of ROWS) take(k, nv * 4); for (const k of COLS) take(k, S); take('PINA', S * 3); take('PINB', S * 3); take('LEGS', C.LEGB * 3); take('HIPS', C.HIPB * 3); take('BODY', (RY + 1) * TAB); take('FAR', LEG_LEVELS * 4 + 16); take('IO', nu * nv * 12);
    if (!closed) for (const k of LAYER) take(k, k[0] === 'U' ? LOW[0] * LOW[1] * 12 : k[0] === 'T' ? 256 : nu * nv * 4);
    const memory = pages(at + 64), f = this.f = new Float32Array(memory.buffer); Object.assign(this, { nu, nv, C, owner: null, ver: -1, io: f.subarray(C.IO >> 2, (C.IO >> 2) + nu * nv * 3) }); new Uint32Array(memory.buffer).set([~0, 0, ~0, 0], C.EVEN >> 2);
    this.K = build(source(closed), { consts: C, memory, ready: (K) => { this.K = K; } });
  }
  /** Плоскость из обычного массива nu × nv; нет массива — нули. */
  plane(name, a) { const { f, C, nu, nv } = this, w = C.S >> 2; for (let r = 0, k = 0, o = C.P0 + C[name] >> 2; r < nv; r++, o += w) for (let c = 0; c < nu; c++) f[o + c] = a ? a[k++] : 0; }
  row(name, a, k = 1) { const { f, C } = this; for (let r = 0, o = C[name] >> 2; r < a.length; r++) f[o + r] = a[r] * k; }
  points(name, a) { this.io.set(a); this.K.split(this.C.IO, this.C.P0 + this.C[name]); }
  pins(name, a) { const { f, C, nu } = this, w = C.S >> 2; for (let c = 0, i = 0, o = C[name] >> 2; c < nu; c++, o++) { f[o] = a[i++]; f[o + w] = a[i++]; f[o + w * 2] = a[i++]; } }

  /** Забрать ткань: точки, скорости и цели — каждый кадр, длины покоя — когда сменились (Cloth.ver). */
  enter(c) {
    const { f, C, nv } = this, S = c.support, U = c.under;
    if (this.owner !== c || this.ver !== c.ver) { this.owner = c; this.ver = c.ver; const N = c.now; this.plane('LU', c.lu); this.plane('LV', N.lv); this.plane('L1', N.l1); this.plane('L2', N.l2); this.plane('BU', c.bu); this.plane('BV', N.bv); this.plane('LO', c.lo); this.plane('TH', N.th); this.plane('FL', c.floor); this.row('GIR', c.girth); if (c.su) { this.row('SU', c.su); this.row('CU', c.cu); } if (U) { this.row('MAPU', U.u); this.row('MAPV', U.v); this.row('GAPS', U.gaps); } }
    this.points('PX', c.p); this.points('VX', c.v); this.points('GX', c.goal); this.pins('PINA', c.pin0); this.pins('PINB', c.pin1); this.row('EFF', c.eff); this.row('HOLD', c.hold); this.row('SPIN', c.spin); this.row('CAP', c.cap);
    if (U) { const B = U.cloth; this.row('TWR', c.twist, 1 / (2 * Math.PI)); this.row('TWB', B.twist, 1 / (2 * Math.PI)); f.set(B.p, C.UP >> 2); f.set(B.v, C.UV >> 2); f.set(c.folds(), C.UN >> 2); return; } if (!S) return;
    for (let r = 0; r < nv; r++) { f[(C.TWS >> 2) + r] = Math.sin(c.twist[r]); f[(C.TWC >> 2) + r] = Math.cos(c.twist[r]); }
    for (let i = 0, o = C.BODY >> 2; i <= RY; i++, o += TAB / 4) { const g = Math.min(RY - 1, i); f[o] = S.rm[g]; f[o + 1] = S.cz[g]; f[o + 2] = S.k[g]; f[o + 3] = S.sl[g]; for (let q = 0; q < 6; q++) f[o + 4 + q] = S.f[g * 6 + q]; }
    if (S.hbMax > 0) { this.hips(S.hb0, C.HIPS + C.HIPB); this.hips(S.hb1, C.HIPS + C.HIPB * 2); } if (S.legsOn) { f.set(S.legs0, C.LEGS + C.LEGB >> 2); f.set(S.legs1, C.LEGS + C.LEGB * 2 >> 2); this.reach(S, c.k.layer + CLOTH.skin); }
  }
  hips(T, at) { const { f } = this; for (let g = 0; g < RY; g++) for (let k = 0, i = (at >> 2) + g * HS; k < HIP_D + 2; k++) f[i++] = T[g * HIP_D + k % HIP_D]; }
  /** Квадрат расстояния от оси таза, дальше которого ноги на этой высоте не достают ни в начале кадра, ни в конце: дальняя ось плюс самый вытянутый овал. */
  reach(S, pad) { const { f, C } = this, o = C.FAR >> 2; let was = 0, wide = 0; for (let g = LEG_LEVELS - 1; g >= 0; g--) { let d = 0, w = 0; for (let j = 0; j < 4; j++) { const L = j < 2 ? S.legs0 : S.legs1, i = g * LEG_N + (j & 1) * 6, a = L[i + 3], b = L[i + 4], c = L[i + 5], low = (a + c) / 2 - Math.sqrt((a - c) * (a - c) / 4 + b * b); d = Math.max(d, Math.hypot(L[i], L[i + 1])); w = Math.max(w, (L[i + 2] + pad) / Math.max(.2, low)); } const far = Math.max(d, was) + Math.max(w, wide) + .002; f[o + g] = far * far; was = d; wide = w; } }
  /** Сквозняк такта. */
  gusts(c) { const { f, C, nu, nv } = this, a = C.GUA >> 2, b = C.GUB >> 2, d = C.GVA >> 2, e = C.GVB >> 2; for (let i = 0; i < nu; i++) { f[a + i] = c.gu[i * 2]; f[b + i] = c.gu[i * 2 + 1]; } for (let r = 0; r < nv; r++) { f[d + r] = c.gv[r * 2]; f[e + r] = c.gv[r * 2 + 1]; } }
  out(name, a) { const { C } = this; this.K.join(C.P0 + C[name], C.IO); a.set(this.io); }
  leave(c) { this.out('PX', c.p); this.out('VX', c.v); this.out('NX', c.nrm); }

  forces(c, H) {
    const { K, f } = this, Q = c.k, m = c.support ? c.support.m : null; K.forces(H, CLOTH.g * H, Math.max(0, 1 - Q.damp * H), c.wind[0] + c.carryX, c.wind[1], c.wind[2] + c.carryZ, (Q.gust || 0) + c.gust, Q.air, c.swirl, c.pump, c.rimR, c.rimK * CLOTH.rim[0] * H, c.rimK * (1 - Math.exp(-CLOTH.rim[1] * H)), CLOTH.cap[0] * H, 1 - Math.exp(-CLOTH.cap[1] * H), m ? m[9] : 0, m ? m[11] : 0); c.speed = Math.sqrt(f[0] / c.n); c.pace = Math.sqrt(f[1] / c.n);
  }
  bodies(c, last) { const { K, f, C } = this, S = c.support, Q = c.k, a = C.MAT >> 2; for (let i = 0; i < 12; i++) { f[a + i] = S.m[i]; f[a + 12 + i] = S.d[i]; } if (last) { const span = 1 / (S.y1 - S.y0); K.body(S.y0, (S.n - 1) * span, S.n - 1.001, S.y1, span, S.sway[0], S.sway[1], Q.layer, S.hbMax); } if (S.legsOn) K.legs((LEG_LEVELS - 1) / S.legTop, Q.layer + CLOTH.skin); }
  /** Подшаг — в том же порядке, что Cloth.sub. */
  sub(c, h, t, odd, last, warps) {
    const { K } = this, Q = c.k, S = c.support, firm = 1 - CLOTH.firm[1] * c.soft, kw = Q.warp * firm, kt = Q.stretch * firm; K.predict(h, t); if (odd || last) { K.bendU(Q.bendU); K.shear(Q.shear); } if (!odd) K.bendV(Q.bendV); for (let i = warps; i--;) K.warp(kw * .5, kw * CLOTH.squeeze); K.weft(kt * .5, kt * Q.squeeze * .5);
    if (last) K.unknot(CLOTH.unknot[0] * c.knot, CLOTH.unknot[1] * c.knot, Q.iron || 0, Q.press || 0); if (S) K.orderly(S.m[9], S.m[11], (CLOTH.orderRim - 1) * c.rimK); K.limits();
    if (S && !c.under) { K.pose(t, S.hbMax > 0 ? 1 : 0); this.bodies(c, last); } if (c.under && last) K.over(h, c.held(h), CLOTH.part * h, c.under.cloth.nu, c.under.cloth.nv); K.ground(CLOTH.floorY + Q.layer * .4); K.finish(1 / h);
  }
}
