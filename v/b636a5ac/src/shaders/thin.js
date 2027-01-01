// thin.js — облегчённые сетки второстепенных проходов: тень ключа, отражение в полу, контакт с полом. Основной кадр рисуется полной сеткой.
// Вершины те же, меняется только список треугольников: у полос и ровных полотен столбцы и строки берём реже, у героини близкие вершины одной кости сливаются.
// И не рисуем лишнего: лиф и рукава не достают до пола, а в отражении видно только то, что выше нижнего края кадра.
import * as THREE from 'three';

const MIN = 6000;                                       // индексов: мелкие сетки не трогаем
const CELL = { shadow: .007, mirror: .020, floor: .030 }; // м: ячейка слияния вершин героини. Тексель тени — 2 мм; отражение размыто от 26 мм, контакт — от 34 мм
const PART = [[.60, .75], [.95, 1.15]];                 // м: видно не выше первого числа — хватает треугольников, что в стойке ниже второго (ноги; до пояса)
const EVERY = 37, SPARE = .06;                          // видна ли сетка, спрашиваем каждую 37-ю вершину, с запасом в метрах
const grids = new WeakMap(), figures = new WeakMap();   // индекс → облегчённый (null — сетка не ровная); геометрия героини → списки по проходам
const live = [], full = [], start = [], count = [], hidden = [], masks = [];

/** Ровная сетка квадратов, номера идут строками или столбцами: узнаём по первым квадратам. Полосы берём через одну, у лент ещё и квадраты внутри столбца — по три. */
function gridOf(ix) {
  const a = ix.array, n = ix.count, W = Math.max(a[1], a[2]); if (n < MIN || a[0] !== 0 || W < 8) return null;
  const across = a[6] === W, q = across ? W : 1; if (a[6] !== q) return null; let per = 0; while (per < n && a[per] === per / 6 * q) per += 6; const bands = n / per, inside = per / 6; if (bands !== Math.floor(bands) || bands < 4 || inside < 2) return null;
  for (let k = 0; k < bands; k++) if (a[k * per] !== k * (across ? 1 : W)) return null;
  const bs = 2, qs = across ? 3 : 1, out = []; let row = 0;
  for (let k = 0; k + bs <= bands; k += bs) { const from = out.length; for (let i = 0; i < inside; i += qs) for (let t = 0; t < 6; t++) { const r = Math.floor(a[t] / W), c = a[t] % W, band = k + ((across ? c : r) ? bs : 0), at = i + ((across ? r : c) ? Math.min(qs, inside - i) : 0); out.push(across ? at * W + band : band * W + at); } row = out.length - from; }
  return { index: new THREE.BufferAttribute(new a.constructor(out), 1), per, row, bs };
}
/** Героиня: вершины одной ячейки и одной кости становятся одной (той, что ближе к середине), вывернутые в точку треугольники уходят. xyz — точки в стойке, bone — главная кость вершины. */
function merge(xyz, bone, ix, cell) {
  const n = bone.length, seat = new Map(), at = new Uint32Array(n), rep = [], out = [], mid = new Float64Array(n * 4), near = new Float64Array(n).fill(1e9), k = 1 / cell;
  for (let i = 0, q = 0; i < n; i++, q += 3) { const key = (((Math.floor(xyz[q] * k) + 512) * 1024 + Math.floor(xyz[q + 1] * k) + 512) * 1024 + Math.floor(xyz[q + 2] * k) + 512) * 1024 + bone[i]; let s = seat.get(key); if (s === undefined) { seat.set(key, s = rep.length); rep.push(i); } at[i] = s; s *= 4; mid[s] += xyz[q]; mid[s + 1] += xyz[q + 1]; mid[s + 2] += xyz[q + 2]; mid[s + 3]++; }
  for (let i = 0, q = 0; i < n; i++, q += 3) { const s = at[i], m = s * 4, w = mid[m + 3], x = xyz[q] - mid[m] / w, y = xyz[q + 1] - mid[m + 1] / w, z = xyz[q + 2] - mid[m + 2] / w, d = x * x + y * y + z * z; if (d < near[s]) { near[s] = d; rep[s] = i; } }
  for (let t = 0; t < ix.length; t += 3) { const A = at[ix[t]], B = at[ix[t + 1]], C = at[ix[t + 2]]; if (A !== B && B !== C && A !== C) out.push(rep[A], rep[B], rep[C]); } return out;
}
function figure(g) {
  let f = figures.get(g); if (f && f.of === g.index) return f; const P = g.attributes.position, J = g.attributes.skinIndex, W = g.attributes.skinWeight, n = P.count, xyz = new Float32Array(n * 3), bone = new Uint16Array(n), ix = g.index.array;
  for (let i = 0; i < n; i++) { xyz[i * 3] = P.getX(i); xyz[i * 3 + 1] = P.getY(i); xyz[i * 3 + 2] = P.getZ(i); if (!J) continue; const a = W.getX(i), b = W.getY(i), c = W.getZ(i), d = W.getW(i), m = Math.max(a, b, c, d); bone[i] = m === a ? J.getX(i) : m === b ? J.getY(i) : m === c ? J.getZ(i) : J.getW(i); }
  const list = (a) => new THREE.BufferAttribute(n > 65535 ? new Uint32Array(a) : new Uint16Array(a), 1), cut = (a, h) => { const o = []; for (let i = 0; i < a.length; i += 3) if (Math.min(xyz[a[i] * 3 + 1], xyz[a[i + 1] * 3 + 1], xyz[a[i + 2] * 3 + 1]) < h) o.push(a[i], a[i + 1], a[i + 2]); return list(o); }, m = merge(xyz, bone, ix, CELL.mirror);
  f = { of: g.index, shadow: list(merge(xyz, bone, ix, CELL.shadow)), mirror: [...PART.map((p) => cut(m, p[1])), list(m)], floor: cut(merge(xyz, bone, ix, CELL.floor), PART[0][1]) }; figures.set(g, f); return f;
}
function swap(g, index, from, n) { live.push(g); full.push(g.index); start.push(g.drawRange.start); count.push(g.drawRange.count); g.index = index; g.drawRange.start = from; g.drawRange.count = n; }

/** Тень героини — со своей сеткой: карта тени снимается внутри основного кадра, поэтому список меняем на входе и возвращаем на выходе. */
const bare = THREE.Object3D.prototype.onBeforeShadow;
function shade(o) {
  if (o.userData.thin || o.onBeforeShadow !== bare) return; o.userData.thin = true; let keep = null;
  o.onBeforeShadow = () => { const g = o.geometry, f = figures.get(g) || (live.includes(g) ? null : figure(g)); if (!f || g.drawRange.count !== Infinity) return; keep = g.index; g.index = f.shadow; }; o.onAfterShadow = () => { if (keep) { o.geometry.index = keep; keep = null; } };
}
let pass = 'mirror', E = new THREE.Vector4();
/** Есть ли у сетки точка по видимую сторону плоскости. Нулевые вершины — запас полосы, которого на платье нет. */
function inside(o) {
  const p = o.geometry.attributes.position, m = o.matrixWorld.elements, a = E.x * m[0] + E.y * m[1] + E.z * m[2], b = E.x * m[4] + E.y * m[5] + E.z * m[6], c = E.x * m[8] + E.y * m[9] + E.z * m[10], d = E.x * m[12] + E.y * m[13] + E.z * m[14] + E.w + SPARE;
  for (let i = 0, n = p.count; i < n; i += EVERY) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); if ((x || y || z) && a * x + b * y + c * z + d > 0) return true; } return false;
}
function take(o) {
  if (!o.isMesh || !o.layers.mask || o.isInstancedMesh) return; const g = o.geometry, m = o.matrixWorld.elements;
  if (o.isSkinnedMesh) { shade(o); if (!g.index || g.index.count < MIN || live.includes(g) || g.drawRange.count !== Infinity) return; const f = figure(g), h = E.y ? -(E.x * m[12] + E.z * m[14] + E.w) / E.y + SPARE : 9; let k = 0; while (k < PART.length && h > PART[k][0]) k++; swap(g, pass === 'floor' ? f.floor : f.mirror[k], 0, Infinity); return; }
  if (!inside(o)) { hidden.push(o); masks.push(o.layers.mask); o.layers.mask = 0; return; }
  const ix = g.index; if (!ix || ix.count < MIN || live.includes(g)) return; let t = grids.get(ix); if (t === undefined) grids.set(ix, t = gridOf(ix)); if (!t) return;
  const r = g.drawRange, a = r.start / t.per, b = Math.min(ix.count, r.start + r.count) / t.per; if (a % 1 || b % 1) return; swap(g, t.index, Math.floor(a / t.bs) * t.row, Math.max(0, Math.floor(b / t.bs) - Math.floor(a / t.bs)) * t.row);
}
/** Подменить сетки перед проходом: what — 'mirror' или 'floor', side — плоскость (a, b, c, d): видно то, где a·x + b·y + c·z + d > 0. Обязательно вернуть back() до основного кадра. */
export function thin(root, what, side) { pass = what; E.copy(side); root.traverseVisible(take); }
export function back() {
  for (let i = live.length - 1; i >= 0; i--) { const g = live[i]; g.index = full[i]; g.drawRange.start = start[i]; g.drawRange.count = count[i]; } for (let i = 0; i < hidden.length; i++) hidden[i].layers.mask = masks[i];
  live.length = full.length = start.length = count.length = hidden.length = masks.length = 0;
}
/** Облегчённые сетки заранее, по одной за шаг: первый кадр их уже не ждёт. */
export function* prep(root) {
  const list = []; root.traverseVisible((o) => { if (o.isMesh && !o.isInstancedMesh && o.geometry.index?.count >= MIN) list.push(o); });
  for (const o of list) { const g = o.geometry; if (o.isSkinnedMesh) { if (!figures.has(g)) { yield; figure(g); } } else if (!grids.has(g.index)) { yield; grids.set(g.index, gridOf(g.index)); } }
}
