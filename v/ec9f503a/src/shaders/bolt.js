// bolt.js — отрез для интерфейса: полотно лежит вдоль кадра, слева уходит под рулон, справа — сырой край с бахромой и ниткой.
// Всё лежит в плоскости XY, лицом к +Z; x — вдоль отреза, y — поперёк. Складки идут поперёк и разложены ровно: интерфейс обрезает отрез справа в любом месте.
import * as THREE from 'three';
import { TAU, clamp, smooth, lerp } from '../util.js';
import { build } from './swatch.js';

export const BOLT = {
  high: .154, tall: .110,            // м: сколько видно по высоте кадра; ширина полотна
  R: .0300, core: .0088, rod: .0056, // рулон, картонная втулка, деревянный стержень
  pitch: .0042,                      // виток на торце: крупнее настоящего, иначе сольётся
  fold: .100, rise: [.0085, .0170], half: [.0125, .0200], lean: [.10, .55], swell: .0052,   // складки: шаг, высота, полуширина, насколько завалены вправо; мягкая волна между ними
  left: .021, right: .064,           // поля кадра: слева от рулона, справа под нитку
  fringe: 76, tilt: .56,             // ниток в бахроме; наклон камеры к полотну, рад
};
const rnd = (s) => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

/** wide — ширина кадра, м. Возвращает сетки и две отметки: where — откуда полотно видно из-под рулона, edge — где сырой край. */
export function boltSample({ wide = .9, seed = 5 } = {}) {
  const B = BOLT, r = rnd(seed), T = B.tall, xr = -wide / 2 + B.left + B.R, x1 = wide / 2 - B.right, x0 = xr, len = x1 - x0, from = xr + B.R + .030, n = Math.max(2, Math.round((x1 - .030 - from) / B.fold)), step = (x1 - .030 - from) / n;
  const folds = Array.from({ length: n }, (_, i) => ({ c: from + (i + .5 + (r() - .5) * .30) * step, a: lerp(...B.rise, i % 2 ? r() * .55 : .45 + r() * .55), w: lerp(...B.half, r()), k: lerp(...B.lean, r()), skew: (r() - .5) * .30, bow: (r() - .5) * .10, fade: (r() - .5) * 1.1, ph: r() * 6 }));
  // складка: гребень, заваленный вправо; к одному краю она ниже, за ней — мелкая волна
  const at = (f, x, y) => (x - f.c - f.skew * y - f.bow * (y / T) * (y / T) * T * 2) / f.w, tall = (f, y) => f.a * (1 + f.fade * y / T * .7);
  let lean = 0; const z = (x, y) => { let h = B.swell * (.5 + .5 * Math.sin(x * 58 + y * 9 + 1 + 1.4 * Math.sin(x * 13))) + .0014 * Math.sin(x * 97 - y * 31) + .0024 * smooth(x1 - .05, x1, x) * (1 + .4 * Math.sin(y * 34 + 1.4)), s = 0; for (const f of folds) { const q = at(f, x, y); if (q < -3.2 || q > 5.2) continue; const a = tall(f, y), g = a * Math.exp(-q * q) + a * .24 * Math.exp(-Math.pow((q - 2.5) / .9, 2)); h += g; s += g * f.k; } const k = smooth(x0 + B.R * .4, from, x); lean = s * k; return Math.max(0, h * k) + .0006; };   // lean — попутно: насколько точку увело вправо
  const open = (x, y) => { let o = lerp(.28, 1, smooth(xr + B.R * .80, xr + B.R * 2.1, x)); for (const f of folds) { const q = at(f, x, y); if (q < -3.6 || q > 3.6) continue; const k = tall(f, y) / B.rise[1]; o *= (1 - .62 * k * Math.exp(-Math.pow((q - 1.25) / .75, 2))) * (1 - .26 * k * Math.exp(-Math.pow((q + 1.5) / .9, 2))); } return clamp(o, .06, 1); };
  const rag = Array.from({ length: 40 }, () => r() - .5), ragged = (u) => { const k = u * 38, i = k | 0; return lerp(rag[i], rag[Math.min(39, i + 1)], k - i) * .0030; };
  const sheet = build((u, v, o) => { const x = x0 + v * len, q = clamp(u, 0, 1), y = (q - .5) * T, h = z(x, y); return o.set(x + lean + (v > .97 ? ragged(q) * smooth(.97, 1, v) : 0), y * (1 + .010 * Math.sin(x * 60)), h); }, 14, Math.round(len * 480), false, T, len, (u, v) => { const x = x0 + v * len; return [0, .2, open(x, (u - .5) * T), 0]; });
  // рулон: верхний виток чуть волнится — по нему бегут блики
  const turn = (a, y) => B.R * (1 + .020 * Math.sin(a * 3 + .8) + .012 * Math.sin(a * 7 + y * 26) + .010 * Math.sin(y * 70 + a)), W = T * 1.055;
  const roll = build((u, v, o) => { const a = v * TAU, y = (u - .5) * W, q = turn(a, y); return o.set(xr - Math.sin(a) * q, y, B.R - Math.cos(a) * q); }, 16, 110, false, W, TAU * B.R, (u, v) => [0, .2, lerp(.42, 1, smooth(.0, .30, Math.min(v, 1 - v))), 0]);
  // торец: виток за витком, спиралью
  const face = build((u, v, o) => { const a = u * TAU, q = lerp(B.core, turn(-a, -W / 2) * .995, v), s = Math.sin(TAU * ((q - B.core) / B.pitch + u)); return o.set(xr + Math.sin(a) * q, -W / 2 - .0009 * s - .0015 * (1 - v), B.R - Math.cos(a) * q); }, 90, 34, false, TAU * B.R, B.R, (u, v) => { const q = (B.R - B.core) * v, s = .5 + .5 * Math.cos(TAU * (q / B.pitch + u)); return [0, .2, .52 + .48 * s, 0]; }, -1); { const n = face.attributes.normal; for (let i = 0; i < n.count; i++) { const x = n.getX(i) * .8 - .42, y = n.getY(i) * .6, h = n.getZ(i) * .8 + .62, l = Math.hypot(x, y, h); n.setXYZ(i, x / l, y / l, h / l); } }   // торец смотрит от света — чуть доворачиваем нормали, чтобы витки читались
  const core = new THREE.CylinderGeometry(B.R * .955, B.R * .955, W * .99, 40, 1); core.translate(xr, 0, B.R); const rod = new THREE.CapsuleGeometry(B.rod, W + .020, 4, 14), tube = new THREE.CylinderGeometry(B.core, B.core, W + .0045, 26, 1); rod.translate(xr, 0, B.R); tube.translate(xr, 0, B.R);
  // бахрома: короткие ниточки по сырому краю, каждая в свою сторону
  const pos = [], nor = [], ix = [], hair = (pts, w) => { const o = pos.length / 3; pts.forEach(([x, y, h], i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, e = w * (1 - .45 * i / (pts.length - 1)); pos.push(x - dy / l * e, y + dx / l * e, h, x + dy / l * e, y - dx / l * e, h); nor.push(-.2, .2, 1, -.2, .2, 1); if (i) { const k = o + i * 2; ix.push(k - 2, k - 1, k, k - 1, k + 1, k); } }); };
  for (let i = 0; i < B.fringe; i++) { const u = (i + r()) / B.fringe, y = (u - .5) * T, l = .0022 + Math.pow(r(), 2.4) * .0105, d = (r() - .5) * 1.1, x = x1 + ragged(u) - .0006, h = z(x1, y) + .0004; hair([[x, y, h], [x + l * .5, y + d * l * .22, h * .8], [x + l, y + d * l * .75, h * .45 + .0004]], .00062); }
  // длинная нитка вытянулась из угла и легла петлёй; вторая, короткая, — у другого края
  const line = (p) => new THREE.CatmullRomCurve3(p.map(([x, y, h]) => new THREE.Vector3(x1 + x, y * T, h))).getPoints(60).map((q) => [q.x, q.y, q.z]);
  hair(line([[-.0010, -.36, .0050], [.0090, -.33, .0036], [.0200, -.21, .0012], [.0330, -.20, .0010], [.0405, -.33, .0010], [.0320, -.45, .0010], [.0250, -.34, .0022], [.0360, -.12, .0010], [.0540, -.02, .0010]]), .00092); hair(line([[-.0010, .30, .0042], [.0070, .33, .0030], [.0150, .29, .0010], [.0225, .37, .0010]]), .00078);
  const threads = new THREE.BufferGeometry(); threads.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); threads.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); threads.setIndex(ix);
  return { sheet, roll, face, core, rod, tube, threads, where: xr + B.R * 1.02, edge: x1 };
}
