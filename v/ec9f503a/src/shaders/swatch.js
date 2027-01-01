// swatch.js — образцовые драпировки со всеми атрибутами ткани (PLAN.md «Меш ткани → материал»):
// skirtSample — юбка со складками для стенда и прогрева, swirlSample — закрученный лоскут для образцов в лотке.
import * as THREE from 'three';
import { TAU, clamp, smooth, lerp } from '../util.js';

/** Общая сборка: P(u, v) → точка; нормаль и касательная — разностью самой функции, поэтому гладкие на любой сетке. */
export function build(P, cols, rows, closed, W, L, aux, flip = 1) {
  const n = (cols + 1) * (rows + 1), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), tan = new Float32Array(n * 4), uv = new Float32Array(n * 2), uv1 = new Float32Array(n * 2), ax = new Float32Array(n * 4), ix = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3(), N = new THREE.Vector3(), e = 1e-3; let k = 0;
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++, k++) {
    const u = i / cols, v = j / rows, uu = closed ? u % 1 : u; P(uu, v, a); a.toArray(pos, k * 3);
    P(u - e, v, b); P(u + e, v, c); c.sub(b); P(u, Math.max(0, v - e), b); P(u, Math.min(1, v + e), d); d.sub(b); N.crossVectors(d, c).multiplyScalar(flip).normalize(); N.toArray(nor, k * 3); d.normalize(); d.toArray(tan, k * 4); tan[k * 4 + 3] = 1;
    uv[k * 2] = u * W; uv[k * 2 + 1] = v * L; uv1[k * 2] = u; uv1[k * 2 + 1] = v; ax.set(aux(u, v), k * 4);
    if (i < cols && j < rows) { const q = k + cols + 1; if (flip > 0) ix.push(k, q, k + 1, k + 1, q, q + 1); else ix.push(k, k + 1, q, k + 1, q + 1, q); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('tangent', new THREE.BufferAttribute(tan, 4)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2)); g.setAttribute('aux', new THREE.BufferAttribute(ax, 4)); g.setIndex(ix); return g;
}

/** Юбка: у талии сборка, книзу складки-омеги разной ширины. r0/r1 — радиус талии и подола, top — высота талии, folds — число складок. */
export function skirtSample({ r0 = .125, r1 = .50, top = 1.02, bottom = .025, folds = 13, amp = .085, cols = 420, rows = 90 } = {}) {
  const L = Math.hypot(top - bottom, r1 - r0), W = TAU * r1 * 1.75;
  const ph = (u, v) => TAU * (folds * u + .23 * Math.sin(TAU * u * 3 + 1.1) + .16 * Math.sin(TAU * u * 5 + 2.4) + .10 * Math.sin(TAU * u * 2 + v * 1.4) * v);
  const A = (u, v) => amp * Math.pow(v, 1.15) * (.72 + .28 * Math.sin(TAU * u * 4 + .7)) + .004 * (1 - v);
  const P = (u, v, o) => {
    const p = ph(u, v), a = A(u, v), base = lerp(r0, r1, .10 * v + .90 * Math.pow(v, 1.05)) * (1 + .05 * Math.sin(Math.PI * v)), small = .006 * v * v * Math.sin(p * 2 + 1.3 + v * 3), r = base + a * Math.cos(p) + small, th = TAU * u + a / Math.max(base, .05) * .62 * Math.sin(2 * p) * v;
    return o.set(Math.sin(th) * r, lerp(top, bottom, v) + .010 * v * v * Math.cos(p), Math.cos(th) * r);
  };
  const aux = (u, v) => { const c = .5 + .5 * Math.cos(ph(u, v)), seam = Math.abs(((u * 6 + .5) % 1) - .5) / 6 * W; return [smooth(.26, .01, v), Math.min((1 - v) * L, v * L, seam), clamp(1 - (1 - Math.pow(c, .7)) * .86 * smooth(.02, .5, v), .08, 1), 0]; };
  return build(P, cols, rows, true, W, L, aux);
}

/** Лоскут для лотка: ткань собрана к точке и закручена веером. Лежит в плоскости XY, лицом к +Z, примерно size × size метров. */
export function swirlSample({ size = .34, n = 150 } = {}) {
  const S = size * 1.25; const H = (x, y) => {
    const px = x + .10 * S, py = y - .16 * S, r = Math.hypot(px, py) / S, a = Math.atan2(py, px) + 1.9 * Math.exp(-r * 2.6), k = smooth(.0, .22, r) * smooth(1.3, .35, r);
    const f = Math.cos(a * 7 + .8 * Math.sin(a * 2 + .6)) * .55 + Math.cos(a * 4 + 1.9) * .6 + Math.cos(a * 12 + r * 5) * .16; return S * (.085 * k * f + .055 * Math.exp(-r * r * 40) + .03 * Math.sin(x / S * 5 + 1) * smooth(.2, .8, r));
  };
  const P = (u, v, o) => { const x = (u - .5) * S * 1.12, y = (.5 - v) * S * 1.12; return o.set(x, y, H(x, y)); };
  const aux = (u, v) => { const x = (u - .5) * S * 1.12, y = (.5 - v) * S * 1.12, e = .012 * S * 3, c = (H(x + e, y) + H(x - e, y) + H(x, y + e) + H(x, y - e)) / 4 - H(x, y); return [.12, 1, clamp(1 - c / (.010 * S) * .62, .22, 1), 0]; };
  return build(P, n, n, false, S * 1.35, S * 1.35, aux, 1);
}

/** Прозрачный веер для образца шифона: ткань собрана в точке и раскрыта сектором, складки расходятся лучами. Лицом к +Z. */
export function fanSample({ R = .40, open = 1.15, folds = 5, amp = .030, seed = 0, cols = 160, rows = 60 } = {}) {
  const W = R * open, ph = (u) => TAU * (folds * u + .20 * Math.sin(TAU * u * 1.6 + seed) + .1 * Math.sin(TAU * u * 3 + seed * 2)), P = (u, v, o) => { const p = ph(u), k = Math.pow(v, 1.1), a = (u - .5) * open - Math.sin(2 * p) * .035 * k, r = R * (.03 + .97 * v) * (1 + .02 * Math.cos(p) * v); return o.set(Math.sin(a) * r, -Math.cos(a) * r - Math.sin(p) * amp * k * .25, Math.sin(p) * amp * k); };
  const aux = (u, v) => [smooth(.4, .02, v), Math.min((1 - v) * R, Math.min(u, 1 - u) * W * v + .002), clamp(.45 + .55 * smooth(-.9, .5, Math.sin(ph(u))) + .4 * (1 - v), 0, 1), 0]; return build(P, cols, rows, false, W, R, aux, 1);
}
