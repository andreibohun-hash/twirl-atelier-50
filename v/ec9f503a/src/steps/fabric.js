// fabric.js — выбор ткани: рулон тянется вверх, полотно спиралью обвивает фигуру и ложится сколотым платьем.
// Полотно (createBolt) — лента настоящего материала. Пока тянут — верёвка от рулона к пальцу; отпустили — летит по дорожке
// «рулон → палец → спираль вокруг фигуры», прижимается и тает, а под ним снизу вверх проступает платье.
import * as THREE from 'three';
import { FABRICS, LINES, MISS, TURNS, TURN_LINES, HOW, WISHES, byId } from '../data.js';
import { TAU, clamp, lerp, smooth, ease, log } from '../util.js';
import { createTurn, createRustle, createTimers, shake } from './twirl.js';
import { createGauge, createYard, layFabric, renewed, sealed } from './turns.js';
import { TRAIL, createTrail, createTutor, patience, tipOn } from '../coach.js';

/** Числа полотна и броска. Метры, секунды. */
export const BOLT = {
  len: 84, across: 10,       // сетка вдоль и поперёк
  width: 0.31,               // ширина полотна
  neck: 0.44, fan: 0.6,      // у рулона полотно узкое (доля ширины) и расходится на такой длине
  pinch: 0.24,               // у пальца край собран в щепоть: доля ширины
  gather: 0.42,              // на какой длине от пальца ткань расправляется
  folds: 2.5,                // продольных складок поперёк
  deep: 0.036, flat: 0.013,  // глубина складки у щепоти и в полёте
  front: 0.62,               // плоскость перед фигурой, по которой ходит палец
  lift: 16,                  // px: щепоть чуть выше пальца, чтобы её было видно
  loose: [0.20, 0.09],       // запас от фигуры у летящей головы: у подола и у груди
  lay: [0.08, 0.60], gap: 0.02, puff: 0.05, // м за головой: здесь полотно начинает ложиться и здесь уже лежит на фигуре · насколько над ней · ниже талии складки юбки выходят ещё на столько
  visible: 0.80,             // какая доля спирали видна разом: хвост сходит с рулона, пока голова ещё летит
  arrive: 0.66, cling: [.48, .72], // доли полёта: голова дошла до верха · ложится и она
  fly: 0.95,                 // с: от отпускания до одетого платья
  tap: 1.18,                 // с: то же от касания рулона
  cover: 0.20,               // доля полёта, когда снизу проступает платье
  melt: 0.58,                // доля полёта, с которой полотно тает снизу вверх
  glow: 0.16,                // свечение кромки: больше — выгорает в белое
  sway: 0.17,                // рад: героиня подаётся вслед за полотном
  throwPx: 56,               // px: вытянул хотя бы настолько — бросок состоялся
  throwV: 420,               // px/с: или дёрнул вверх с такой скоростью
};
/** Где спираль начинается и кончается по высоте фигуры (м) и сколько оборотов — для каждой части платья. Почти половина последнего оборота прячет собранный конец за спиной; витки — внахлёст. */
const ZONES = { all: [.42, 1.25, 2.45], skirt: [.36, .94, 2.45], bodice: [1.00, 1.22, 1.45], sleeve: [1.10, 1.24, 1.45] };

// ───────────────────────────── полотно ─────────────────────────────
const V3 = () => new THREE.Vector3(), TRACK = 260, ROPE = 20;
const T = V3(), N = V3(), B = V3(), Q = V3(), P1 = V3();

export function createBolt(ctx) {
  const n = BOLT.len, c = BOLT.across, vn = (n + 1) * (c + 1), arr = (k) => new Float32Array(vn * k), P = arr(3), NR = arr(3), TG = arr(4), UV = arr(2), U1 = arr(2), AX = arr(4), hug = new Float32Array(n + 1), ix = [];      // hug — насколько полотно здесь уже легло на фигуру
  for (let i = 0; i < n; i++) for (let j = 0; j < c; j++) { const a = i * (c + 1) + j; ix.push(a, a + c + 1, a + 1, a + 1, a + c + 1, a + c + 2); }
  const geo = new THREE.BufferGeometry(); for (const [k, a, s] of [['position', P, 3], ['normal', NR, 3], ['tangent', TG, 4], ['uv', UV, 2], ['uv1', U1, 2], ['aux', AX, 4]]) geo.setAttribute(k, new THREE.BufferAttribute(a, s).setUsage(THREE.DynamicDrawUsage)); geo.setIndex(ix);
  const mesh = new THREE.Mesh(geo, undefined); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.visible = false; mesh.name = 'bolt';
  const mats = new Map(), line = new Float32Array((n + 1) * 3), rope = new Float32Array(ROPE * 3), rope0 = new Float32Array(ROPE * 3), track = new Float32Array(TRACK * 3), dist = new Float32Array(TRACK);
  let mode = 'off', id = null, mat = null, acc = 0, t = 0, dur = 1, S0 = 0, S1 = 1, Ls = 3, count = 0, zone = ZONES.all, dir = 1, time = 0, hull = null, covered = false, fade = 0, cling = 0, helix = 0, seed = 0, from = 0, soft = false;      // soft — щепоть догоняет палец, а не прыгает к нему
  const finger = V3(), want = V3(), roll = V3(), head = V3();

  function material(fid) { if (!mats.has(fid)) { const m = ctx.M.fabric(fid); mats.set(fid, m); } return mats.get(fid); }
  function wear(fid) { id = fid; mat = material(fid); mesh.material = mat; mesh.customDepthMaterial = mat.userData.depth; const u = mat.userData.u; if (u) { u.wave.set(2, .10, 1, 0); u.raw = 0; if ('fade' in u) u.fade = api.worn ? 1 : 0; } }
  /** Палец на экране → точка на плоскости перед фигурой. */
  function onPlane(x, y, z, out) { const r = ctx.stage.ray(x, y).ray, k = (z - r.origin.z) / r.direction.z; return out.copy(r.origin).addScaledVector(r.direction, k); }

  function start(fid, x, y) {
    wear(fid); mode = 'pull'; soft = false; onPlane(x, y + 26, BOLT.front + .16, roll); onPlane(x, y - BOLT.lift, BOLT.front, finger); acc = 0; seed = (seed * 1.7 + 2.3) % 9; fade = 0; covered = false; cling = 0;
    for (let i = 0; i < ROPE; i++) for (let d = 0; d < 3; d++) rope[i * 3 + d] = rope0[i * 3 + d] = lerp(finger.getComponent(d), roll.getComponent(d), i / (ROPE - 1)); mesh.visible = true;
  }
  function move(x, y) { if (mode === 'pull') onPlane(x, Math.min(y - BOLT.lift, ctx.stage.h), BOLT.front, soft ? want : finger); }
  /** Полотно перехватили у руки: верёвка та же, щепоть сама подходит к пальцу. */
  function resume(x, y) { mode = 'pull'; soft = true; mesh.visible = true; move(x, y); }
  /** Верёвка от пальца к рулону: провисает, запаздывает, рулон подаёт ткань сам. */
  function ropeStep(h) {
    const L = finger.distanceTo(roll) * 1.045 / (ROPE - 1), k = Math.exp(-5.5 * h);
    for (let i = 1; i < ROPE - 1; i++) for (let d = 0; d < 3; d++) { const a = i * 3 + d, v = (rope[a] - rope0[a]) * k; rope0[a] = rope[a]; rope[a] += v + (d === 1 ? -5 * h * h : 0); }
    for (let d = 0; d < 3; d++) { rope[d] = rope0[d] = finger.getComponent(d); rope[(ROPE - 1) * 3 + d] = roll.getComponent(d); }
    for (let q = 0; q < 10; q++) for (let i = 0; i < ROPE - 1; i++) { const a = i * 3, b = a + 3, x = rope[b] - rope[a], y = rope[b + 1] - rope[a + 1], z = rope[b + 2] - rope[a + 2], l = Math.hypot(x, y, z) || 1e-6, e = (l - L) / l, wa = i ? .5 : 0, wb = i < ROPE - 2 ? .5 : 0, w = wa + wb || 1; rope[a] += x * e * wa / w; rope[a + 1] += y * e * wa / w; rope[a + 2] += z * e * wa / w; rope[b] -= x * e * wb / w; rope[b + 1] -= y * e * wb / w; rope[b + 2] -= z * e * wb / w; }
  }
  /** Точка спирали: q 0..1 снизу вверх. */
  function spiral(q, out) {
    const o = ctx.heroine.group.position, [lo, hi, turns] = zone, a = from + dir * TAU * turns * q, y = lerp(lo, hi, q ** .95), r = hull(y, a) + lerp(BOLT.loose[0], BOLT.loose[1], q); return out.set(o.x + Math.sin(a) * r, y, o.z + Math.cos(a) * r);
  }
  /** Дорожка броска: по верёвке от рулона к пальцу, дугой поперёк фигуры спереди, дальше ровная спираль вверх. */
  function buildTrack(part, pulled) {
    zone = ZONES[part] || ZONES.all; hull = createHull(ctx); let k = 0; const add = (v) => { v.toArray(track, k * 3); k++; }, o = ctx.heroine.group.position, p0 = pulled ? finger : roll, x0 = p0.x - o.x;
    dir = Math.abs(x0) > .04 ? -Math.sign(x0) : -dir; from = clamp(Math.atan2(x0, p0.z - o.z), -.6, .6);                              // первый проход — спереди, через всю фигуру
    if (pulled) { for (let i = 0; i < 50; i++) { ropeAt(1 - i / 50, Q); add(Q); } ropeAt(0, T); ropeAt(.12, Q); T.sub(Q).normalize(); } else T.set(0, 1, 0);
    const q1 = 1.15 / (TAU * zone[2]); helix = k; spiral(q1, P1); spiral(q1 + .01, B).sub(P1).normalize(); const reach = P1.distanceTo(p0), up = reach * (pulled ? .75 : 1.15); T.y = Math.max(T.y, .35); T.normalize();
    for (let i = 0; i < 40; i++) { const u = i / 40, u2 = u * u, u3 = u2 * u; Q.copy(p0).multiplyScalar(2 * u3 - 3 * u2 + 1).addScaledVector(T, (u3 - 2 * u2 + u) * up).addScaledVector(P1, 3 * u2 - 2 * u3).addScaledVector(B, (u3 - u2) * reach * 1.1); add(Q); }
    for (let i = k, n0 = k; i < TRACK; i++) { spiral(lerp(q1, 1, (i - n0) / (TRACK - 1 - n0)), Q); add(Q); }
    count = k; dist[0] = 0; for (let i = 1; i < count; i++) dist[i] = dist[i - 1] + Math.hypot(track[i * 3] - track[i * 3 - 3], track[i * 3 + 1] - track[i * 3 - 2], track[i * 3 + 2] - track[i * 3 - 1]);
    S0 = pulled ? dist[helix] : 0; S1 = dist[count - 1]; Ls = (S1 - dist[helix]) * BOLT.visible;
  }
  function ropeAt(u, out) { const x = clamp(u) * (ROPE - 1), i = Math.min(ROPE - 2, x | 0), f = x - i, a = i * 3, g = (d) => { const p0 = rope[Math.max(0, a - 3) + d], p1 = rope[a + d], p2 = rope[a + 3 + d], p3 = rope[Math.min((ROPE - 1) * 3, a + 6) + d]; return .5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f); }; return out.set(g(0), g(1), g(2)); }

  function go(part, seconds, pulled) { buildTrack(part, pulled); mode = 'fly'; t = 0; dur = seconds; covered = false; cling = 0; }
  const launch = (part, seconds) => go(part, seconds, true);
  /** Тап по рулону: верёвки ещё нет, полотно выстреливает прямо из рулона. */
  function shoot(fid, x, y, part) { start(fid, x, y); go(part, BOLT.tap, false); }
  function back() { if (mode === 'pull') { mode = 'back'; t = 0; } }
  /** Прервали другим рулоном: догорает за четверть секунды. */
  function quit() { if (mode === 'pull') back(); else if (mode === 'fly') { mode = 'quit'; fade = 0; } }
  function kill() { mode = 'off'; mesh.visible = false; }

  /** Точка дорожки на расстоянии s от рулона; ниже рулона — просто вниз, за лоток. */
  let hint = 1;
  function trackAt(s, k) {
    if (s <= 0) { line[k] = track[0]; line[k + 1] = track[1] + s; line[k + 2] = track[2] + .02; return; }
    while (hint < count - 1 && dist[hint] < s) hint++; while (hint > 1 && dist[hint - 1] > s) hint--;
    const f = clamp((s - dist[hint - 1]) / (dist[hint] - dist[hint - 1] || 1)), a = hint * 3; for (let d = 0; d < 3; d++) line[k + d] = lerp(track[a - 3 + d], track[a + d], f);
  }
  function update(dt) {
    if (mode === 'off' || dt <= 0) return; time += dt; hull?.sync(); const u = mat.userData.u, o = ctx.heroine.group.position; let L = 1, out = 0;
    if (mode === 'pull' || mode === 'back') {
      if (mode === 'back') { t += dt; finger.lerp(roll, 1 - Math.exp(-13 * dt)); if (t > .34) return kill(); } else if (soft) { finger.lerp(want, 1 - Math.exp(-26 * dt)); if (finger.distanceTo(want) < .006) soft = false; }
      acc = Math.min(acc + dt, .05); while (acc >= 1 / 120) { ropeStep(1 / 120); acc -= 1 / 120; } L = finger.distanceTo(roll) * 1.05; hug.fill(0); for (let i = 0; i <= n; i++) { ropeAt(i / n, Q); Q.toArray(line, i * 3); }
    } else {
      t += dt; const x = clamp(t / dur), S = lerp(S0, S1, 1 - (1 - clamp(x / BOLT.arrive)) ** 1.7); cling = smooth(...BOLT.cling, x); hint = count - 1; L = Ls * (1 - .45 * smooth(BOLT.arrive - .1, 1, x)); out = S - L;
      for (let i = 0; i <= n; i++) {
        const m = i / n * L, s = S - m, k = i * 3; trackAt(s, k); const free = smooth(dist[helix] + .1, dist[helix] + .7, s), held = hug[i] = free * Math.max(cling, smooth(BOLT.lay[0], BOLT.lay[1], m)); if (free <= 0) continue;
        // Голова летит на просторе и трепещет, а пройденное сразу ложится на фигуру.
        const px = line[k] - o.x, pz = line[k + 2] - o.z, r = Math.hypot(px, pz) || 1, a = Math.atan2(px, pz), want = lerp(r, hull(line[k + 1], a) + BOLT.gap, held), w = (1 - held) * smooth(0, .3, m) * free;
        const f = (want + w * (.034 * Math.sin(m * 6 - time * 17) + .018 * Math.sin(m * 13 - time * 23 + 1.3))) / r; line[k] = o.x + px * f; line[k + 2] = o.z + pz * f; line[k + 1] += w * .026 * Math.sin(m * 5 - time * 14 + 2);
      }
      if (!covered && x >= BOLT.cover) { covered = true; api.onCover?.(dur * (1 - BOLT.cover) * .9); }
      if (mode === 'quit') { fade += dt / .24; if (u) u.wave.set(1 - fade * 1.1, .10, 1, BOLT.glow); if (fade >= 1) return kill(); }
      else { const e = smooth(BOLT.melt, 1, x); if (u) u.wave.set(lerp(1.10, -.10, e), .07, 1, e > 0 ? BOLT.glow : 0); if (x >= 1) { kill(); api.onLand?.(); return; } }
    }
    head.set(line[0], line[1], line[2]); skin(L, out);
  }
  /** Сетка вокруг осевой линии: щепоть у пальца, продольные складки, края живут отдельно. */
  function skin(L, tail) {                             // tail — где на дорожке хвост: меньше нуля — ещё в рулоне
    const o = ctx.heroine.group.position, w0 = BOLT.width * (zone[1] - zone[0] < .5 && mode === 'fly' ? .6 : 1);
    for (let i = 0; i <= n; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(n, i + 1) * 3, k = i * 3, m = i / n * L, held = hug[i];
      T.set(line[a] - line[b], line[a + 1] - line[b + 1], line[a + 2] - line[b + 2]); if (T.lengthSq() < 1e-10) T.set(0, 1, 0); T.normalize();
      N.set(line[k] - o.x, 0, line[k + 2] - o.z).normalize(); N.addScaledVector(T, -N.dot(T)).normalize(); B.crossVectors(T, N);
      const open = smooth(0, BOLT.gather, m), g = lerp(BOLT.pinch, 1, open) * lerp(BOLT.neck, 1, smooth(0, BOLT.fan, tail + L - m)), W = w0 * g * (1 - .1 * cling), dp = lerp(BOLT.deep, BOLT.flat, open) * (1 - .45 * held), ph = m * 2.1 + seed, wob = .012 * (1 - held) * open;
      for (let j = 0; j <= c; j++) {
        const s = j / c - .5, i3 = (i * (c + 1) + j) * 3, wave = Math.cos(TAU * BOLT.folds * s + ph + .5 * Math.sin(m * 3 - time * 2.1)), off = dp * wave + wob * Math.sin(m * 9 - time * 8 + s * 5) + (1 - held) * .05 * open * (s * s * 4 - .3), lat = s * W * (1 + .04 * Math.sin(m * 11 + j));
        P[i3] = line[k] + B.x * lat + N.x * off; P[i3 + 1] = line[k + 1] + B.y * lat + N.y * off; P[i3 + 2] = line[k + 2] + B.z * lat + N.z * off;
        if (held > 0) { const x = P[i3] - o.x, z = P[i3 + 2] - o.z, r = Math.hypot(x, z) || 1, f = 1 + ((hull(P[i3 + 1], Math.atan2(x, z)) + BOLT.gap + dp * (1 + wave)) / r - 1) * held; P[i3] = o.x + x * f; P[i3 + 2] = o.z + z * f; }      // лежит по фигуре и краями тоже: у талии не торчит
        const v = i * (c + 1) + j; UV[v * 2] = (s + .5) * w0; UV[v * 2 + 1] = m; U1[v * 2] = s + .5; U1[v * 2 + 1] = i / n; AX[v * 4] = .15 + .6 * (1 - open); AX[v * 4 + 1] = (.5 - Math.abs(s)) * w0; AX[v * 4 + 2] = .72 + .28 * (wave * .5 + .5); AX[v * 4 + 3] = 0;
      }
    }
    // Гладкие нормали и долевая — разностями по готовой сетке.
    for (let i = 0; i <= n; i++) for (let j = 0; j <= c; j++) {
      const v = i * (c + 1) + j, l = (j ? v - 1 : v) * 3, r = (j < c ? v + 1 : v) * 3, q = (i ? v - c - 1 : v) * 3, d = (i < n ? v + c + 1 : v) * 3;
      T.set(P[d] - P[q], P[d + 1] - P[q + 1], P[d + 2] - P[q + 2]); B.set(P[r] - P[l], P[r + 1] - P[l + 1], P[r + 2] - P[l + 2]); N.crossVectors(T, B).normalize(); T.normalize();
      NR[v * 3] = N.x; NR[v * 3 + 1] = N.y; NR[v * 3 + 2] = N.z; TG[v * 4] = T.x; TG[v * 4 + 1] = T.y; TG[v * 4 + 2] = T.z; TG[v * 4 + 3] = 1;
    }
    for (const k in geo.attributes) geo.attributes[k].needsUpdate = true;
  }
  const api = {
    /** Ткань из сундука: полотно выцвело, как и платье. */ worn: false,
    mesh, head, start, move, resume, launch, shoot, back, quit, kill, update, onCover: null, onLand: null, get mode() { return mode; }, get id() { return id; }, /** Куда закручивает и насколько сейчас, −1..1. */ get twist() { return mode === 'fly' ? dir * Math.sin(Math.PI * clamp(t / dur)) : 0; }, get finger() { return finger; }, get roll() { return roll; },
    dispose() { kill(); mesh.removeFromParent(); for (const m of mats.values()) m.dispose(); mats.clear(); },
  };
  return api;
}

/** Обводка фигуры в платье: радиус на высоте y под углом a. Торс — по меркам героини, юбка — от талии к точке бока. */
function createHull(ctx) {
  const t = ctx.heroine.fit?.torso, hs = ctx.garment.handles?.() || [], side = hs.find((h) => h.id === 'side')?.pos, o = ctx.heroine.group.position, waist = (ctx.heroine.fit?.bones?.hips?.[1] || .92) + .1, hem = side ? side.y : .3, rh = side ? Math.hypot(side.x - o.x, side.z - o.z) : .34;
  const n = t?.y?.length || 0, mid = (c, i, k) => (c ? lerp(c[i], c[i + 1], k) : 0), B = ['hips', 'chest'].map((id) => ({ e: ctx.heroine.bones[id]?.matrixWorld.elements, at: ctx.heroine.fit.bones[id], x: 0, z: 0 })); let yaw = 0;
  /** Она живая: поворачивается и переносит вес. Звать раз в кадр. */
  hull.sync = () => { yaw = ctx.heroine.group.rotation.y; const c = Math.cos(yaw), s = Math.sin(yaw); for (const b of B) if (b.e && b.at) { b.x = b.e[12] - o.x - b.at[0] * c - b.at[2] * s; b.z = b.e[14] - o.z - b.at[2] * c + b.at[0] * s; } };
  function hull(y, a) {
    const [h, c] = B, up = h.at && c.at ? clamp((y - h.at[1]) / (c.at[1] - h.at[1])) : 0, sway = lerp(h.x, c.x, up) * Math.sin(a) + lerp(h.z, c.z, up) * Math.cos(a); a -= yaw; let r = .13, off = 0; if (n > 1) { const f = clamp((y - t.y[0]) / (t.y[n - 1] - t.y[0])) * (n - 1), i = Math.min(n - 2, f | 0), k = f - i, u = ((a / TAU) % 1 + 1) % 1 * 64 | 0; r = lerp(t.r[i * 64 + u], t.r[(i + 1) * 64 + u], k); off = mid(t.cx, i, k) * Math.sin(a) + mid(t.cz, i, k) * Math.cos(a); }      // торс не на оси: он на ладонь впереди пяток
    if (y < waist) { const k = clamp((waist - y) / Math.max(.05, waist - hem)); r = Math.max(r, lerp(r, rh, k ** .8)) + BOLT.puff * Math.sqrt(k); } return r + off + sway;
  }
  hull.sync(); return hull;
}

// ───────────────────────────── первое одевание ─────────────────────────────
/** Платья ещё не было, менять не с чего — поэтому волну от подола к вырезу ведём сами, ручкой ткани wave (PLAN.md), по всем деталям сразу.
 *  Части: [начало, конец] в долях одевания и сторона: −1 — проступает снизу вверх, 1 — сверху вниз. Булавки схватывают ткань по одной. */
const DAWN = { skirt: [0, .56, -1], over: [.03, .60, -1], bodice: [.53, .94, -1], sleeve: [.66, 1, 1] }, SHED = .64, BARE = { top: null, bottom: null, sleeve: 0 }; // SHED — полотно закрыло грудь: здесь боди уступает лифу
/** Героиня замерла: таз медленнее стольких м/с столько секунд подряд; дольше wait не ждём. */
const CALM = { speed: .035, hold: .1, wait: 2.4, low: .96, rise: .6, smile: .7 };   // low — таз ниже этого, м: она в реверансе, руки раскрывает за rise секунд, поднимаясь; smile — через столько вежливо улыбнётся ткани мимо пожеланий
function createDawn(ctx) {
  const mats = new Map(), was = V3(); let k = -1, dur = 1, pins = null, all = 0, bare = false, laid = false, calm = 0, late = 0;
  const put = (x) => { for (const [m, [a, b, dir]] of mats) { const e = clamp((x - a) / (b - a)), on = e > 0 && e < 1; m.userData.u.wave.set(dir < 0 ? lerp(1.08, -.08, e) : lerp(-.08, 1.08, e), .055, dir, on ? BOLT.glow * 1.6 : 0); } if (pins) pins.count = Math.round(all * smooth(.74, 1, x)); };
  const dress = () => { bare = false; ctx.garment.setState('pinned', { dur: 0 }); };
  /** Платье сколото, но его ещё не видно: боди целое. */
  const hide = (now) => { const g = ctx.garment; g.setState('pinned', { dur: 0 }); g.step(1e-3, now); ctx.heroine.cover?.(BARE); bare = true; };
  return {
    /** Заранее, пока платья не видно: ткань улеглась на фигуре. Иначе вся осадка пришлась бы на кадр первого броска. */
    ready(now) { if (laid) return; laid = true; hide(now); ctx.garment.group.visible = false; },
    get laid() { return laid; },
    /** Осадка — это пауза в кадре, посреди реверанса её видно: ждём, пока героиня замрёт. */
    settle(dt, now) {
      if (laid) return; const p = ctx.heroine.bones.hips.position, v = was.distanceTo(p) / Math.max(dt, 1e-3); was.copy(p); calm = v < CALM.speed ? calm + dt : 0; late += dt;
      if (calm >= CALM.hold || late >= CALM.wait) this.ready(now);
    },
    reset() { laid = false; calm = late = 0; was.copy(ctx.heroine.bones.hips.position); },
    /** Повести волну. До лифа ткань доходит не сразу — боди до этого остаётся целым. */
    start(id, sec, now) {
      const g = ctx.garment; g.setFabric('all', id, { dur: 0 }); hide(now); g.group.visible = true;
      mats.clear(); pins = null; ctx.garment.group.traverse((o) => { if (!o.isMesh || !o.name.startsWith('garment:')) return; const part = partOf(o); if (part === 'pins') { pins = o; all = o.count; return; } if (DAWN[part] && o.material?.userData?.u?.wave) mats.set(o.material, DAWN[part]); });
      k = 0; dur = sec; put(0);
    },
    update(dt) { if (k < 0) return; k += dt / dur; if (bare && k > SHED) dress(); if (k >= 1) this.end(); else put(k); },
    end() { if (k < 0) return; k = -1; if (bare) dress(); for (const m of mats.keys()) m.userData.u.wave.set(2, .055, 1, 0); if (pins) pins.count = all; mats.clear(); pins = null; },
  };
}

// ───────────────────────────── какую деталь меняем ─────────────────────────────
/** Выбрали деталь — по ней на платье сверху вниз пробегает блик: видно, что ляжет новой тканью, а что останется. Секунды, доли детали, сила; show — показ самому первому: когда начать и через сколько следующая. */
const GLEAM = { sec: .7, width: .17, power: 2.4, over: .22, show: [1.5, .5] };
export const partOf = (o) => { const key = o.isMesh && o.name.startsWith('garment:') ? o.name.slice(8) : ''; return key.startsWith('sleeve') ? 'sleeve' : key.startsWith('strap') ? 'bodice' : key.startsWith('tier') ? 'skirt' : key; };
export function createGleam(ctx) {
  const on = new Map(), rest = (m) => { m.userData.u.sweep.set(0, 0, 0, 0); on.delete(m); };
  return {
    run(part) { this.end(); ctx.garment.group.traverse((o) => { const p = partOf(o); if (p && (part === 'all' ? ['bodice', 'skirt', 'sleeve', 'over'].includes(p) : p === part) && o.material?.userData?.u?.sweep) on.set(o.material, 0); }); },
    update(dt) { for (const [m, t] of on) { const k = (t + dt) / GLEAM.sec; if (k >= 1) { rest(m); continue; } on.set(m, t + dt); m.userData.u.sweep.set(lerp(-GLEAM.over, 1 + GLEAM.over, smooth(0, 1, k)), GLEAM.width, GLEAM.power, 0); } },
    get on() { return on.size > 0; }, end() { for (const m of [...on.keys()]) rest(m); },
  };
}

// ───────────────────────────── реплики и пожелания ─────────────────────────────
/** Что уже налилось и сказано в этом заказе: общая память всех шагов на фигуре. */
const memo = { key: '', got: [], at: [], heat: undefined, seen: new Set(), said: new Set() };   // heat — «угадайте»: насколько близка отгадка
function recall(ctx, order, fresh) { const key = order.id + '#' + (ctx.save?.album?.length || 0); if (memo.key === key && !fresh) return; memo.key = key; memo.got = []; memo.seen.clear(); memo.said.clear(); }

/** Лицо на экране, CSS px кадра: { x, y, w, h } от линии волос до подбородка и от уха до уха; null — головы в кадре нет или поверх сцены лежит готовый снимок (ctx.covered). По нему интерфейс уводит реплику (ctx.face, он же ui.face). Объект один и тот же.
 *  Метры от сустава черепа вдоль его оси: подбородок, полуширина, сколько от макушки до линии волос; ahead — лицо ближе к нам, чем сустав. */
const FACE = { chin: .022, half: .078, brow: .062, ahead: .07 }, F0 = V3(), F1 = V3(), F2 = V3(), FP = { x: 0, y: 0 }, FQ = { x: 0, y: 0 }, FR = { x: 0, y: 0, w: 0, h: 0 };
export function faceRect(ctx) {
  const h = ctx.heroine, b = h?.bones?.head, st = ctx.stage; if (!b || !st.root.visible || ctx.covered) return null; const m = b.matrixWorld, up = Math.max(.12, h.fit.height - h.fit.bones.head[1]) - FACE.brow;
  F0.setFromMatrixPosition(m).addScaledVector(F2.setFromMatrixColumn(m, 2).normalize(), FACE.ahead); F1.setFromMatrixColumn(m, 1).normalize(); st.project(F2.copy(F1).multiplyScalar(up).add(F0), FP); st.project(F1.multiplyScalar(-FACE.chin).add(F0), FQ); if (FP.z > 1 || FQ.z > 1) return null;
  const k = Math.hypot(FP.x - FQ.x, FP.y - FQ.y) / (up + FACE.chin) * FACE.half; FR.x = Math.min(FP.x, FQ.x) - k; FR.w = Math.abs(FP.x - FQ.x) + k * 2; FR.y = Math.min(FP.y, FQ.y); FR.h = Math.abs(FP.y - FQ.y);
  return FR.x > st.w || FR.y > st.h || FR.x + FR.w < 0 || FR.y + FR.h < 0 ? null : FR;
}

/** Секунды: сколько видна реплика, пауза до следующей, сколько следующая согласна ждать; calm — вежливая реплика короче; quick — ответ на лету; told — «ладно, скажу», и открывается ярлык. */
const SAY = { hold: 2.1, gap: .35, wait: 3, calm: 1.3, least: .7, quick: 1.5, told: 1.25 };
/** Слова клиентки по ключу: повод из LINES или TURN_LINES, 'of:short' — её собственная строка на пожелание, 'miss:red' — чего не хватает (MISS). */
const wordsOf = (who, key) => { const L = LINES[who] || {}; return key.startsWith('of:') ? L.of?.[key.slice(3)] : key.startsWith('miss:') ? key.split(':').slice(1).reduce((m, k) => m?.[k], MISS) : L[key] ?? TURN_LINES[who]?.[key]; };
/** Чего не хватает — ключом для say и quick. at — где булавка: до зоны и за ней слова разные. */
export const missing = (id, at) => (MISS[id] ? 'miss:' + id + (MISS[id].lo ? at < WISHES[id].zone[0] ? ':lo' : ':hi' : '') : null);
/** Реплики клиентки (LINES): каждая — один раз за заказ, на экране всегда одна. Занято — ждёт очереди; не дождалась — скажет при следующем поводе. Перестала быть правдой — уходит, но не раньше чем через SAY.least. */
export function createTalk(ctx) {
  const queue = []; let order = null, on = null, till = 0, since = 0, clock = 0; ctx.face ||= () => faceRect(ctx); ctx.ui.face ||= ctx.face; if (ctx.coach) ctx.coach.face ||= ctx.face;
  return {
    begin(o) { order = o; queue.length = 0; recall(ctx, o, false); },
    /** what — повод: каждый звучит раз за заказ; ok — в силе ли он ещё: спрашиваем перед показом и пока реплика висит; line — какими словами, если их несколько; hold — сколько держать, с. */
    say(what, ok = null, line = what, hold = SAY.hold) { const key = [line, what].find((k) => wordsOf(order?.client, k)); if (key && !memo.said.has(what) && !queue.some((q) => q.what === what)) queue.push({ what, line: key, ok, hold, by: null }); },
    /** Исполнилось пожелание id — говорит именно о нём; своей строки нет — общая. */
    wish(id, ok = null) { const own = 'of:' + id; this.say(wordsOf(order?.client, own) ? own : 'wish', ok); },
    /** Ответ на лету, сколько угодно раз: звучит сейчас или никогда — запоздалый хуже молчания. true — прозвучал. */
    quick(line, hold = SAY.quick) { const s = wordsOf(order?.client, line); if (!s || queue.length || on && !on.quick) return false; on = { quick: true, ok: null }; since = clock; till = clock + hold; ctx.ui.bubble?.(s, order.client); log('event', 'say', line); return true; },
    said: (what) => memo.said.has(what), get busy() { return !!on || queue.length > 0; },
    /** now — время шага. */
    update(now) {
      clock = now; for (const q of queue) q.by ??= now + SAY.wait;
      if (on && (now >= till || on.ok && now - since > SAY.least && !on.ok())) { on = null; till = now + SAY.gap; ctx.ui.bubble?.(null); }
      while (!on && queue.length && now >= till) { const q = queue.shift(); if (now > q.by || q.ok && !q.ok()) continue; on = q; since = now; till = now + q.hold; memo.said.add(q.what); ctx.ui.bubble?.(wordsOf(order.client, q.line), order.client); log('event', 'say', q.line); }
    },
    /** Замолчать: ушли из шага или сейчас будет реплика важнее. */
    hush() { queue.length = 0; till = 0; if (on) { on = null; ctx.ui.bubble?.(null); } },
  };
}
/** Характер платья (WISHES[id].axis и zone): насколько стрелка не дошла до зоны. 0 — в зоне, null — пожелание не про характер. */
export const gapOf = (id, at) => { const z = WISHES[id]?.zone; return !z || at == null ? null : Math.max(0, z[0] - at, at - z[1]); };
/** Лицо, пока меняется характер: step — сдвиг стрелки, на который она отвечает; off — насколько надо выйти из зоны, чтобы огорчиться; near — уже почти. Секунды: ойкнула, растерялась, снова улыбается. */
const FEEL = { off: .03, far: .7, warm: .74, rest: .6, doubt: 2.2, oops: .5, again: 1.6 };   // far — дальше от зоны улыбка обычная; warm — у самого края, внутри — 1; rest — доля, что остаётся, когда палец отпустил; doubt, oops — сколько держатся, с; again — не чаще
/** Насколько характер близок к своей зоне: 0 — далеко, 1 — внутри; null — характера не просили. */
export const warmth = (id, at) => { const g = gapOf(id, at); return g == null ? null : g <= 0 ? 1 : FEEL.warm * clamp(1 - g / FEEL.far); };
/** Искра от пальца к медали: секунды полёта; размер, px; выгиб дуги, доли пути; хвостинок за ней и их отставание, с. */
const FLY = { sec: .52, size: 30, bend: .24, tail: 7, lag: .022 };
/** Ответ у самого пальца: пожелание исполнилось — от места касания к его медали летит искра; долетела — медаль наливается. */
export function createSparks(ctx) {
  const list = [], drop = (s) => { for (const e of s.els) e.remove(); list.splice(list.indexOf(s), 1); };
  return {
    /** id — пожелание или сама медаль. Медали не видно — then сразу. */
    fly(id, x, y, now, then) {
      const root = ctx.ui.root, m = id?.nodeType ? id : root?.querySelector?.(`.wish[data-id="${id}"] .medal`); if (!m) return then(); const o = root.getBoundingClientRect(), b = m.getBoundingClientRect(), X = b.left - o.left + b.width / 2, Y = b.top - o.top + b.height / 2;
      const els = Array.from({ length: FLY.tail }, (_, i) => { const e = document.createElement('i'), d = FLY.size * (1 - .72 * i / FLY.tail); e.style.cssText = `position:absolute;left:0;top:0;width:${d}px;height:${d}px;margin:${-d / 2}px 0 0 ${-d / 2}px;border-radius:50%;z-index:6;pointer-events:none;will-change:transform;opacity:${(1 - .8 * i / FLY.tail).toFixed(2)};background:radial-gradient(circle,#fffdf3 0 ${i ? 12 : 26}%,#ffdf94 ${i ? 30 : 42}%,rgba(233,160,62,.6) 58%,rgba(233,160,62,0) 72%);transform:translate(${x}px,${y}px) scale(0)`; root.append(e); return e; });
      list.push({ els, t0: now, x, y, X, Y, cx: (x + X) / 2 + (Y - y) * FLY.bend, cy: (y + Y) / 2 - (X - x) * FLY.bend, then });
    },
    update(now) {
      for (const s of [...list]) {
        s.els.forEach((e, i) => { const t = clamp((now - s.t0 - i * FLY.lag) / FLY.sec), u = smooth(0, 1, t), v = 1 - u, x = v * v * s.x + 2 * v * u * s.cx + u * u * s.X, y = v * v * s.y + 2 * v * u * s.cy + u * u * s.Y, k = t <= 0 ? 0 : t >= 1 ? 0 : (.55 + 1.1 * Math.sin(Math.PI * Math.min(1, t * 1.15 + .12))) * (i ? 1 : 1 + .16 * Math.sin(now * 46)); e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(${Math.max(0, k).toFixed(3)})`; });
        if (now - s.t0 >= FLY.sec && !s.hit) { s.hit = true; s.then(); } if (now - s.t0 >= FLY.sec + FLY.tail * FLY.lag) drop(s);
      }
    },
    /** Ушли из шага: недолетевшее засчитать сразу. mute — забыть: исполненного больше нет. */
    clear(mute = false) { for (const s of [...list]) { drop(s); if (!s.hit && !mute) s.then(); } },
  };
}
/** Следит за пожеланиями: новое — от пальца к медали летит искра и наливает её, героиня коротко радуется, один раз на каждое.
 *  Характер: булавка едет за пальцем, и чем ближе зона, тем шире улыбка; вышла из зоны, где уже была, — сомнение и «это уже не я», слова один раз за шаг (step — его имя). Потеряла исполненное — ойкнула.
 *  «Угадайте»: лицом правит createGauge — по всем пожеланиям сразу, под сургучом они или нет. */
export function createJoy(ctx, talk = null, step = '') {
  const timers = createTimers(), track = [], sparks = createSparks(ctx), gauge = createGauge(ctx, talk, step), wait = new Map(), waist = { x: 0, y: 0 }; let clock = 0, hand = null, owe = false, busy = false, lost = false, spoke = false, near = null, back = -9;   // owe — обрадовалась лицом, телом — когда палец отпустит; busy — лицо отвечает пальцу; lost — сбилась, лицо занято; near — насколько близок характер; back — раньше этого не ойкает
  // wait — чья искра ещё летит: медаль держим прежней; hand — где палец коснулся в последний раз, null — ответ идёт от самого платья
  const show = (order, by) => ctx.ui.wishes(order, memo.got.map((g, i) => (wait.has(i) ? Math.min(g, wait.get(i)) : g)), memo.at, by, memo.heat);
  function send(order, i, was) { let q = hand; if (!q) { Q.set(0, 1, .16); q = ctx.stage.project(Q, waist); } wait.set(i, was); sparks.fly(order.wishes[i], q.x, q.y, clock, () => { wait.delete(i); show(order); ctx.audio?.play('heart'); ctx.haptic?.('pop'); }); }
  /** Лицо в покое: улыбка тем теплее, чем ближе характер. */
  const rest = (dur = .7) => { busy = false; if (gauge.on) gauge.rest(dur); else ctx.heroine.face(near == null ? 'smile' : near * FEEL.rest, dur); };
  const cheer = () => { owe = busy = false; const h = ctx.heroine; h.play('happy', { fade: .25 }).then(() => { if (ctx.heroine === h) { h.play('idle'); if (!lost) rest(.5); } }); };
  /** Сбилась: выражение постояло — и лицо вернулось. */
  function slip(name, sec, dur) { busy = false; lost = true; timers.clear(); ctx.heroine.face(name, dur); timers.after(sec, () => { lost = false; rest(.45); }); }
  const oops = () => { if (clock < back) return; back = clock + FEEL.again; slip('oops', FEEL.oops, .12); };
  function over(i) { if (!gauge.on) slip('doubt', FEEL.doubt, .2); if (spoke) return; spoke = true; ctx.haptic?.('tick'); talk?.say('over@' + step, () => !track[i]?.was, 'over'); log('event', 'over', step); }
  return {
    /** fresh — заказ с начала: память чистая; bare — на ней ещё ничего нет, сверять нечего. */
    begin(order, fresh = false, bare = fresh) {
      recall(ctx, order, fresh); sparks.clear(); wait.clear(); hand = near = null; owe = busy = lost = spoke = false; back = -9; track.length = 0; timers.clear(); memo.got = order.wishes.map(() => 0); memo.at = [];
      const { core } = ctx, guess = order.turn === 'guess' && !!core.hunch; gauge.begin(order, guess ? core.hunch(bare ? core.startDress(order) : ctx.garment.dress, order) : null); memo.heat = guess ? order.wishes.map(() => 0) : undefined; if (bare) show(order); else this.check(order, 'quiet');
    },
    update(now) { clock = now; timers.update(now); sparks.update(now); },
    /** Где палец: отсюда полетит искра. Без точки — от талии. */
    touch(x, y) { if (x == null) hand = null; else if (hand) { hand.x = x; hand.y = y; } else hand = { x, y }; },
    end() { sparks.clear(); }, get lost() { return lost; }, rest, oops,
    /** «Угадайте»: лицо — прибор, смотреть надо на нас. */
    get guess() { return gauge.on; },
    /** Ткань только показали (k — насколько близко, 0…1): лицо отвечает раньше, чем она надета. */
    ponder(order, part, id, k) { if (!gauge.on || lost) return; const d = ctx.garment.dress; timers.clear(); gauge.ponder(ctx.core.hunch({ ...d, fabric: ctx.core.swap(d, order, part, id) }, order), k); },
    /** Сказала сама: сургуч снят, дальше обычные подсказки. */
    tell(order, ids) { ctx.garment.dress.guess.told.push(...ids); timers.clear(); owe = busy = lost = false; ctx.heroine.face('shy', .25); timers.after(1.6, rest); show(order); },
    /** Где сейчас булавка характера. */
    at: (order, id) => memo.at[order.wishes.indexOf(id)],
    /** Пожелание уже исполнено. */
    done: (order, id) => memo.got[order.wishes.indexOf(id)] >= 1,
    /** how: 'quiet' — только показать (вошли в шаг), 'held' — палец ещё ведёт: значок и лицо сразу, тело потом, 'lost' — касание отняла система: что успело налиться, забыть, и пусть потом обрадует снова. by — что изменилось, ключ CAUSE: слово у булавки характера. Возвращает, сколько новых. */
    check(order, how = '', by) {
      const dress = ctx.garment.dress, got = ctx.core.evaluate(dress, order).wishes, heat = gauge.on ? ctx.core.hunch(dress, order) : null, lost1 = how === 'lost', quiet = lost1 || how === 'quiet'; let fresh = 0, won = null, diff = quiet, home = -1, out = -1, gone = false, close = null;
      if (lost1) { sparks.clear(true); wait.clear(); timers.clear(); owe = busy = lost = false; got.forEach((w) => w.got < 1 && memo.seen.delete(w.id)); }
      if (heat) { diff ||= heat.some((v, i) => Math.abs(v - memo.heat[i]) > .002); memo.heat = heat; }
      for (let i = 0; i < got.length; i++) {
        const w = got[i], shut = sealed(dress, w.id), gap = shut && w.got < 1 ? null : gapOf(w.id, w.at), was = memo.got[i] || 0; if (shut && w.got >= 1) { dress.guess.hit.push(w.id); log('event', 'guess', w.id); } if (memo.got[i] !== w.got || memo.at[i] !== w.at) { memo.got[i] = w.got; memo.at[i] = w.at; diff = true; }
        if (w.got >= 1 && !memo.seen.has(w.id)) { memo.seen.add(w.id); if (!quiet) { fresh++; won ??= i; send(order, i, was); } } if (gap == null) { if (was >= 1 && w.got < 1) gone = true; continue; }
        close = Math.max(close ?? 0, warmth(w.id, w.at)); const k = track[i]; if (!k || quiet) { track[i] = { was: gap <= 0 }; continue; }
        if (gap <= 0) { if (!k.was) home = i; k.was = true; } else if (k.was && gap > FEEL.off) { k.was = false; out = i; owe = false; }
      }
      near = close; if (lost1) rest(.4);
      if (!fresh && home >= 0 && !wait.has(home)) send(order, home, Math.min(.5, memo.got[home]));      // вернулась в зону: ответ тот же, радость тише
      if (diff) show(order, by);
      if (fresh) { ctx.haptic?.('tick'); lost = false; timers.clear(); busy = true; ctx.heroine.face('joy', .25); log('event', 'wish', fresh); owe = true; talk?.wish(order.wishes[won], () => memo.got[won] >= 1); }      // два сразу — реплика одна
      else if (home >= 0) { lost = false; timers.clear(); busy = true; ctx.heroine.face('joy', .3); }
      else if (!quiet) {
        if (out >= 0) over(out); else if (gone) oops(); if (heat) { if (!lost) { busy = true; timers.clear(); } if (how === '') gauge.judge(heat, clock, by, lost); else if (!lost) gauge.follow(heat); } else if (!lost && close != null && diff && out < 0 && !gone) { busy = true; ctx.heroine.face(close, .24); }
      }
      if (how === '') { if (heat) gauge.mark(heat); if (owe) cheer(); else if (busy && !lost) { busy = false; timers.after(gauge.on ? gauge.hold : .5, rest); } }
      return fresh;
    },
  };
}
/** Не дать уйти случайно: первый «дальше» с пожеланием, которое дальше нигде не исполнить, печать придерживает — качнулась, и искра от неё показывает, о чём забыли. Второй — уходит. Бот сюда не заходит. */
export function createGuard(ctx, step, talk = null, joy = null) {
  let asked = false; const timers = createTimers();
  return {
    reset() { asked = false; timers.clear(); }, update(now) { timers.update(now); },
    /** true — остаёмся. */
    stop(order) {
      if (asked || !ctx.ui.tag) return false; const d = ctx.garment.dress, left = ctx.core.evaluate(d, order).wishes.filter((x) => x.got < 1 && HOW[x.id]?.steps.filter((k) => !order.steps || order.steps.includes(k)).at(-1) === step).map((x) => x.id); if (!left.length) return false;
      const shut = left.filter((id) => sealed(d, id)), id = shut[0] || left[0]; asked = true; ctx.haptic?.('tick'); log('event', 'nudge', id); ctx.ui.refuse?.(shut.length ? null : id); if (!shut.length) { if (!ctx.ui.refuse) ctx.ui.tag(id, { nudge: true }); return true; }
      const nudge = () => ctx.ui.tag(id, { nudge: true }); joy.tell(order, shut); talk.hush(); talk.say('told@' + step, null, 'told', SAY.told); timers.after(SAY.told, nudge); return true;      // под сургучом: сначала «ладно, скажу», потом ярлык
    },
  };
}

// ───────────────────────────── совет приходит сам ─────────────────────────────
/** Столько вещей подряд не приблизили характер — или столько секунд покоя, — и ярлык раскрывается сам. moved — сдвиг булавки, который видно как «ближе»: кружево и роза дают больше, бант и жемчуг — меньше; wait — сперва видно, что легло, с; open — вошли поправить: через столько ярлык раскрыт, с. */
const COUNSEL = { tries: 2, still: 4, moved: .12, wait: .8, open: .5 };
/** o: free() — руки свободны; key() — каким платье было, когда советовали: пока оно то же, второй раз не лезем; any — совет и о том, что не характер; moved — свой порог шага.
 *  «Поправить» (step.enter({ fix })) — тоже совет: ярлык этого пожелания, а закрыли его — метки на том, что поможет, пока оно не исполнено; исполнено — печать вспухает. */
export function createCounsel(ctx, step, joy, timers, o) {
  let order = null, fix = null, own = null, miss = 0, gap = null, told = null, lit = null, seen = null, won = false, seq = 0; const dress = () => ctx.garment.dress;
  /** Что открыто. Поправляем сданное: взятое за ролик вернулось на полку, но что на платье — то её. */
  const open = () => { const q = ctx.core.unlocked(ctx.save, order); return own ? new Set([...q, ...own]) : q; };
  /** Чему на этом шаге есть что посоветовать. Под сургучом молчим. */
  const wanting = (axis) => order.wishes.find((w) => (!fix || w === fix) && (!axis || WISHES[w].axis) && HOW[w]?.steps.includes(step) && !joy.done(order, w) && !sealed(dress(), w) && ctx.core.advice(dress(), order, w, step, open()).now.length);
  const far = (w) => gapOf(w, joy.at(order, w));
  function say(w) { if (!o.free()) return false; told = o.key(); log('event', 'counsel', w); ctx.haptic?.('tick'); ctx.ui.tag?.(w); return true; }
  return {
    open, get fix() { return fix; }, /** Поправляем и ещё не вышло: это пожелание, иначе null. */ get wish() { return fix && !joy.done(order, fix) ? fix : null; },
    begin(q) { seq++; order = q.order; fix = q.fix || null; own = gap = told = lit = null; miss = 0; won = false; if (!fix) return; const d = dress(), n = seq; own = [...Object.values(d.fabric), ...d.trims.map((t) => t.kind), ...d.decor.map((t) => t.kind)]; if (sealed(d, fix)) d.guess.told.push(fix); timers.after(COUNSEL.open, () => { if (n === seq) say(fix); }); },
    /** Точка отсчёта: сколько до характера сейчас. */
    mark() { seen = o.key(); const w = wanting(true); miss = 0; gap = w ? far(w) : null; },
    /** Платье изменили: стала ли булавка ближе. */
    weigh() { const k = o.key(); if (k === seen) return; seen = k; const w = wanting(true); if (!w) { miss = 0; gap = null; return; } const v = far(w), n = seq; miss = gap != null && gap - v > (o.moved ?? COUNSEL.moved) ? 0 : miss + 1; gap = v; if (miss < COUNSEL.tries) return; miss = 0; timers.after(COUNSEL.wait, () => { if (n === seq && !joy.done(order, w)) say(w); }); },
    /** Рука и платье в покое sec секунд. true — ярлык раскрыли. */
    still(sec) { if (sec < COUNSEL.still || !o.free() || told === o.key()) return false; told = o.key(); const w = wanting(!o.any && !fix); return !!w && say(w); },
    /** Каждый кадр; tagged — ярлык открыт. */
    update(tagged) { if (!fix) return; const done = !this.wish, id = done || tagged ? null : fix; if (id !== lit) { lit = id; ctx.ui.point?.(id); } if (done && !won) ctx.ui.root?.querySelector?.('.l-next .seal')?.animate?.([1, 1.18, 1, 1.12, 1].map((k) => ({ transform: `scale(${k})` })), { duration: 900, delay: 350, easing: 'ease-in-out' }); won = done; },
    end() { seq++; if (lit) ctx.ui.point?.(null); fix = own = lit = null; },
  };
}

// ───────────────────────────── вещь за ролик ─────────────────────────────
/** Не по карману, но к месту: за ролик вещь открыта до конца заказа. kinds — о чём спросить правила, wear(id) — «да»: сразу надеть; палец занят другим — как только освободится. */
export function createLease(ctx, kinds, wear) {
  let order = null, ids = [], front = [], seen = false, busy = false, run = 0, got = null, at = 0;
  const inView = (id) => { const b = spotOf(ctx, `.cell[data-id="${id}"]`), x = b && b.x + b.w / 2; return !!b && x > 0 && x < ctx.stage.w; };
  return {
    /** null — предлагать нечего: заказ уже сдан. */
    begin(o) { run++; order = o; ids = []; front = []; seen = busy = false; got = null; },
    /** Что предложить сейчас. */
    offer() { ids = order ? [...new Set(kinds.flatMap((k) => ctx.loans?.(order, k) || []))] : []; return ids; },
    /** Предложение лежит на виду, четвёртым, а не за краем лотка. Взятая вещь остаётся на том же месте до конца шага. */
    arrange(list) { this.offer(); for (const id of ids) if (!front.includes(id)) front.push(id); const up = front.filter((id) => list.indexOf(id) > 3); if (!up.length) return list; const rest = list.filter((id) => !up.includes(id)); rest.splice(3, 0, ...up); return rest; },
    has: (id) => ids.includes(id),
    async take(id) { if (busy || !ids.includes(id)) return; busy = true; const r = run, ok = await ctx.rent?.(id); if (r !== run) return; busy = false; if (ok) this.lent(id); },
    /** Открыта: сейчас или позже — ролик засчитали, когда его уже закрыли. */
    lent(id) { if (order) got = id; },
    /** Каждый кадр; free — рука свободна. Предложение показано, когда вещь въехала в кадр, а не когда лежит за краем лотка; за шаг — один раз. */
    update(free, now) { if (!seen && ids.length && now - at > .25) { at = now; if (ids.some(inView)) { seen = true; ctx.loanShown?.(); } } if (!got || !free) return; const id = got; got = null; ctx.haptic?.('pop'); log('event', 'lease', id); wear(id); },
    end() { run++; order = got = null; ids = []; },
  };
}

// ───────────────────────────── уроки: куда светить и вести ─────────────────────────────
const LP = V3(), LA = { x: 0, y: 0 };
/** Элемент интерфейса, CSS px кадра: { x, y, w, h, r }; null — его нет. */
export function spotOf(ctx, sel, grow = 0, r = 14) { const root = ctx.ui.root, b = root?.querySelector?.(sel)?.getBoundingClientRect(); if (!b?.width) return null; const o = root.getBoundingClientRect(); return { x: b.left - o.left - grow, y: b.top - o.top - grow, w: b.width + grow * 2, h: b.height + grow * 2, r }; }
/** Лоток и печать: из него выбирают, её жмут — слова урока встанут над ними. */
export const shelfOf = (ctx) => [spotOf(ctx, '.l-tray'), spotOf(ctx, '.l-next .seal')].filter((b) => b);
/** Точка у фигуры, м от её оси → [x, y] на экране. */
export function onBody(ctx, x, y, z = .16) { const o = ctx.heroine.group.position; ctx.stage.project(LP.set(o.x + x, y, o.z + z), LA); return [LA.x, LA.y]; }
/** Путь из лотка: сперва вверх, потом к ней. По первым пикселям лоток решает, вытянули или прокрутили, — за такой рукой повторят верно и с крайнего места. Доли пути вбок и вверх, прогиб отвесного, px. */
const RISE = [.2, .46, 14];
export function lifted([x0, y0], [x1, y1]) { const dx = x1 - x0; return [[x0, y0], [x0 + dx * RISE[0] + (dx < 0 ? -1 : 1) * RISE[2] * Math.max(0, 1 - Math.abs(dx) / 60), y0 + (y1 - y0) * RISE[1]], [x1, y1]]; }
/** Свет вокруг фигуры: от высоты lo до hi, полуширина half, м. */
export function bodySpot(ctx, lo, hi, half) { const [x, y] = onBody(ctx, 0, hi, 0), y1 = onBody(ctx, 0, lo, 0)[1], m = (y1 - y) / (hi - lo); return { x: x - half * m, y, w: half * 2 * m, h: y1 - y, r: half * .6 * m }; }
/** Медаль отзывается: вспухла — «это про меня»; no — качнулась: «не то»; loud — то же, но так, что не пропустить. */
export function nod(ctx, id, no = false, loud = false) { ctx.ui.root?.querySelector?.(`.wish[data-id="${id}"] .medal`)?.animate?.(loud ? [[0, 1], [-20, 1.34], [17, 1.38], [-13, 1.32], [8, 1.2], [-3, 1.06], [0, 1]].map(([a, k]) => ({ transform: `rotate(${a}deg) scale(${k})` })) : no ? [0, -15, 12, -8, 4, 0].map((a) => ({ transform: `rotate(${a}deg)` })) : [1, 1.24, .96, 1].map((k) => ({ transform: `scale(${k})` })), { duration: loud ? 1150 : no ? 620 : 460, easing: 'ease-out' }); }
/** Рука на печати или на широкой кнопке, что встала на её место: «дальше». На кнопке слово своё, у печати его говорит ярлык. */
export const onSeal = (ctx, key) => {
  const at = () => spotOf(ctx, '.l-next>button'), wide = () => !!ctx.ui.root?.querySelector?.('.l-next.worded'), text = { ru: 'Готово? Дальше!', en: 'Done? Next!' };
  return { id: 'next', key, hand: 'tap', get text() { return wide() ? null : text; }, by: at, path: () => { const b = at(); return b && [tipOn(b)]; }, light: () => { const b = at(); return !b ? [] : wide() ? [{ x: b.x - 6, y: b.y - 6, w: b.w + 12, h: b.h + 12, r: b.h / 2 + 6 }] : [{ x: b.x + b.w / 2, y: b.y + b.h / 2, r: b.w * .62 }]; } };
};
/** Рука на медали: под ней ярлык «как исполнить». Своего урока нет — только подсказка застывшему. */
export const onMedal = (ctx, id) => { const at = () => spotOf(ctx, `.wish[data-id="${id}"] .medal`); return { id: 'ask', key: id, soft: true, hand: 'tap', text: { ru: 'Нажми — подскажу', en: 'Tap for a hint' }, path: () => { const b = at(); return b && [tipOn(b)]; }, light: () => { const b = at(); return b ? [{ x: b.x + b.w / 2, y: b.y + b.h / 2, r: b.w * .74 }] : []; } }; };
/** Печать впервые ожила — столько секунд покоя, и рука жмёт на неё. */
export const NEXT_WAIT = 3;
/** Лоток сам подвинулся к нужному рулону — столько секунд не трогаем его снова: пусть доедет. */
const SLIDE = 1.2;

// ───────────────────────────── шаг ─────────────────────────────
const WORDS = { mood: { ru: 'Возьми нежную ткань', en: 'Pick a tender fabric' }, near: { ru: 'Возьми ткань с биркой', en: 'Pick a tagged fabric' }, pull: { ru: 'Потяни ткань на неё', en: 'Pull it onto her' }, guess: { ru: 'Лицо подскажет', en: 'Her face will tell' }, part: { ru: 'Выбери деталь', en: 'Pick a part' } };
/** Коснулись значка части — на миг подпись: выбираем не фасон, а куда ляжет ткань. */
const NAMED = { all: { ru: 'Ткань на всё платье', en: 'Whole dress fabric' }, skirt: { ru: 'Ткань на юбку', en: 'Skirt fabric' }, bodice: { ru: 'Ткань на лиф', en: 'Bodice fabric' }, sleeve: { ru: 'Ткань на рукава', en: 'Sleeve fabric' } };
/** Первый заказ: печати нет, исполнила пожелание — столько секунд радуется, и шаг кончается сам. Урок характера: ярлык открывается через open с. */
const FLOW = 1.3, MOOD = { open: .7, again: 2.4, moved: .02, hand: .8, go: .45, home: .5 };   // характер, с: ярлык откроется сам, а если ткань уже легла и не помогла — позже; сдвиг булавки, который засчитан; касание не старше — закрыл сам, а не время вышло; доли пути руки: ткань у неё — булавка поехала, рука уходит — вернулась
/** Переделка: булавки и мел проступают на бабушкином платье — через столько и за столько; hello — когда она о нём скажет, с. «Угадайте»: на таком пути рулона вверх, px, лицо отвечает в полную силу. */
const OLD = { wait: .35, pin: .9, hello: .8 }, SHOWN = 150;
/** Самое первое платье, а ткань мимо: глянула на неё, потом — на серую медаль, и та качается. Раз за примерку, без слов. Секунды: через сколько после ткани и сколько смотрит; м перед ней — где висит медаль в её мире. */
const TELL = { wait: .5, look: 1.7, ahead: .5 }, TV = V3();
export function createFabric(ctx) {
  const turn = createTurn(ctx), rustle = createRustle(ctx), talk = createTalk(ctx), joy = createJoy(ctx, talk, 'fabric'), guard = createGuard(ctx, 'fabric', talk, joy), yard = createYard(ctx), dawn = createDawn(ctx), gleam = createGleam(ctx), timers = createTimers(), trail = createTrail(), bolts = [createBolt(ctx), createBolt(ctx), createBolt(ctx)], gaze = V3();
  let run = 0, order = null, part = 'all', dressed = false, passing = false, done = null, cur = null, pull = null, seq = 0, solo = false, told = false, tapAt = -9, taps = 0, shelfY = null, tools = null, flow = null, ghost = null, tagged = null, shown = false, led = '', lead0 = null, trip = 0, thumbs = new Map(), speedY = 0, lastY = 0, lastT = 0, clock = 0, came = -1, slid = -9, bot = false;
  const thumb = (id) => { if (!thumbs.has(id)) thumbs.set(id, ctx.M.thumb(id, 192)); return thumbs.get(id); };
  ctx.stage.warmers?.push(Object.assign(() => { const m = new THREE.Mesh(bolts[0].mesh.geometry, ctx.M.fabric(FABRICS[0].id)); m.castShadow = m.receiveShadow = true; m.customDepthMaterial = m.material.userData.depth; m.frustumCulled = false; return m; }, { step: 'fabric' }));   // первый бросок не ждёт шейдеров
  const counsel = createCounsel(ctx, 'fabric', joy, timers, { free: () => !!done && !bot && !solo && dressed && !pull && !ghost && !tagged && flow == null && cur?.mode !== 'fly', key: () => Object.values(ctx.garment.dress.fabric).join() }), lease = createLease(ctx, ['fabric'], (id) => { tray(); tap(id); });
  const open = counsel.open, split = () => tools.chips || !!order.old, worn = () => (!dressed || order.old && renewed(ctx.garment.dress, order) !== part ? null : ctx.garment.dress.fabric[part === 'all' ? 'skirt' : part]);      // бабушкина ткань — не выбор: на ней отметки нет
  function tray() { const o = open(), on = worn(), rent = lease.offer(), list = lease.arrange(ctx.core.shelf?.(ctx.save, order, 'fabric') || FABRICS.map((f) => f.id)).map((id) => ({ id, thumb: thumb(id), locked: !o.has(id), price: byId(FABRICS, id).price, on: id === on, ...(rent.includes(id) && { loan: true }) })); ctx.ui.tray({ items: list, ask: TURNS[order.turn]?.ask, onPick: (id) => tap(id), onPull, onBuy: buy, onLoan: (id) => lease.take(id) }); }      // какие рулоны и в каком порядке — решают правила: последний отрез первым, в первых заказах их три-пять
  const PARTS = ['all', 'bodice', 'skirt', 'sleeve'], chips = () => { const was = dressed ? renewed(ctx.garment.dress, order) : null; ctx.ui.chips(dressed && split() ? PARTS.slice(order.old ? 1 : 0).map((id) => ({ id, icon: id, on: id === part, ...(order.old && { done: id === was }) })) : null, (id) => { ctx.learn?.done?.('parts'); choose(id); }); };      // у переделки «всего платья» нет: замена одна
  /** Меняем эту деталь: блик пробегает по ней на платье. */
  function choose(id) { part = id; chips(); tray(); gleam.run(id); ctx.ui.toast?.(NAMED[id]); ctx.audio?.play('whoosh', { gain: .28, rate: 1.5 }); }
  /** Ряд деталей появился впервые: детали по очереди отзываются на платье вместе со своим значком — это не фасоны. Пока не нажали ни на один — в каждом заказе. */
  function parade(live) {
    if (!tools.chips || !ctx.learn?.need?.('parts')) return; PARTS.slice(1).forEach((id, i) => timers.after(GLEAM.show[0] + i * GLEAM.show[1], () => {
      if (!live() || pull || ctx.coach?.on || ctx.coach?.down || id === 'sleeve' && ctx.garment.dress.shape.sleeve < .05) return; gleam.run(id); ctx.audio?.play('tap', { gain: .5, rate: 1 + i * .12 }); if (!i) log('event', 'parade');
      ctx.ui.root?.querySelector?.(`.chip[data-id="${id}"]`)?.animate?.([1, 1.26, 1].map((k) => ({ transform: `scale(${k})` })), { duration: 460, easing: 'ease-out' });
    }));
  }
  const finish = (r) => { const f = done; done = null; passing = !!f; f?.(r); }, next = () => { if (!solo) ctx.ui.next({ enabled: true, ...(counsel.fix && { icon: 'check' }), onTap: () => { tutor.done('next'); if (counsel.fix || !guard.stop(order)) finish({}); } }); };
  const has = (w) => joy.done(order, w), left = () => order.wishes.filter((w) => (!counsel.fix || w === counsel.fix) && HOW[w]?.steps.includes('fabric') && !has(w));
  /** Рулоны, что видны в лотке целиком. */
  const onView = () => { const box = ctx.ui.root.getBoundingClientRect(); return [...document.querySelectorAll('.cell[data-id]')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.left > box.left && r.right < box.right; }).map((e) => e.dataset.id); };
  /** Подойдёт любой: рука ходит по первым трём из доступных, что на виду. */
  const anyRoll = () => { const o = open(); return onView().filter((id) => o.has(id) && id !== order.old?.fabric[part]).slice(0, 3); };
  /** Рулон, к которому вести руку: { id, part, wish }. Исполняет то, чего ещё нет; берём видимый без прокрутки. Первыми — пожелания, которые дальше не исполнить: цветы можно приколоть и потом, лёгкость — только сейчас. Есть far, но нет id — все подходящие за краем лотка, far — ближний по совету. null — вести не к чему. */
  function lead() {
    const key = [seq, part, dressed, ctx.save?.opened?.length, ...left().map((w) => w + sealed(ctx.garment.dress, w))].join(); if (key === led) return lead0; led = key; lead0 = null; const o = open(), here = onView(), seen = (id) => here.includes(id);
    for (const w of left().sort((a, b) => HOW[a].steps.length - HOW[b].steps.length)) { const a = ctx.core.advice(dressed ? ctx.garment.dress : null, order, w, 'fabric', o), id = a.now.find(seen); if (id) return (lead0 = { id, part: a.part, wish: w }); if (a.now.length) lead0 ||= { wish: w, far: a.now[0] }; } if (lead0) led = ''; return lead0;      // за краем — смотрим каждый раз: лоток подъедет или его подвинут
  }
  /** Где на экране лежит рулон: из него вылетает полотно. */
  function rollAt(id) { const W = ctx.stage.w, H = ctx.stage.h, e = document.querySelector(`.cell[data-id="${id}"]`), root = ctx.ui.root?.getBoundingClientRect?.(); if (e && root) { const r = e.getBoundingClientRect(); return [clamp(r.left + r.width / 2 - root.left, 24, W - 24), Math.max(H * .74, r.top - root.top)]; } return [W / 2, H * .8]; }

  function buy(id) {
    const r = ctx.core.buy(ctx.save, id); if (!r.ok) { ctx.haptic?.('tick'); shake(id); return false; }
    ctx.save = r.save; ctx.audio?.play('coin'); ctx.haptic?.('pop'); ctx.ui.coins(r.save.coins); tray(); tap(id); return true;
  }
  /** Свободное полотно; прежнее в полёте догорает. */
  function take() { if (cur && cur.mode !== 'off') cur.quit(); cur = bolts.find((b) => b.mode === 'off') || bolts[0]; if (cur.mode !== 'off') cur.kill(); if (!cur.mesh.parent) ctx.stage.root.add(cur.mesh); cur.worn = false; return cur; }
  /** Полотно для рулона id: бабушкина ткань выцвела вместе с платьем. */
  const clothOf = (id) => { const b = take(); b.worn = order.old?.fabric[part] === id; return b; };

  // ── уроки ──
  /** Живой показ: настоящее полотно идёт из рулона за рукой и сматывается обратно; медаль пожелания отзывается. */
  const drawn = (of, w) => (k, phase, x, y) => {
    const h = ctx.heroine, id = of(); if (phase === 'grab' && !ghost) { ghost = bolts.find((b) => b.mode === 'off'); if (!ghost) return; if (!ghost.mesh.parent) ctx.stage.root.add(ghost.mesh); ghost.worn = order.old?.fabric[part] === id; ghost.start(id, x, y); h.look(gaze); }
    if (!ghost) return; trail.note(k, phase, x, y, { bolt: ghost, id: ghost.id }); if (phase === 'move') { ghost.move(x, y); if (joy.guess) joy.ponder(order, part, id, k); if (k === 1 && w) nod(ctx, w); }
    if (phase === 'out' && ghost.mode === 'pull') { ghost.back(); h.look(null); if (joy.guess) joy.rest(.4); } if (phase === 'stop') { ghost.kill(); h.look(null); if (joy.guess) joy.rest(.2); } if (phase === 'stop' || phase === 'out' && !k) { ghost = null; trip++; }
  };
  const cellOf = (id, grow) => spotOf(ctx, `.cell[data-id="${id}"]`, grow);
  /** Куда вести ткань, м от оси и от пола: талия, а не низ боди. */
  const TO = { all: [0, 1.18], skirt: [0, .62], bodice: [0, 1.28], sleeve: [.2, 1.25] };
  /** Рулон — к ней: of — какой (спрашиваем каждый раз), to — куда, м; светлые он и она. */
  const pulling = (of, w, to = TO.all, more) => ({ id: 'pull', key: of(), hand: 'pull', path: () => { const b = cellOf(of()); return b && lifted([b.x + b.w / 2, b.y + b.h * .45], onBody(ctx, ...to)); }, light: () => [cellOf(of(), 2), bodySpot(ctx, .02, 1.74, .34)].filter(Boolean), avoid: () => shelfOf(ctx), text: WORDS.pull, live: drawn(of, w), ...more });
  /** Сперва — нужный кусок платья. */
  const onPart = (id) => { const at = (grow) => spotOf(ctx, `.l-chips .chip[data-id="${id}"]`, grow); return { id: 'part', key: id, soft: true, hand: 'tap', text: WORDS.part, avoid: () => shelfOf(ctx), path: () => { const b = at(); return b && [tipOn(b)]; }, light: () => [at(5), bodySpot(ctx, .02, 1.74, .34)].filter(Boolean) }; };
  /** Чем характер w сдвинуть к пожеланию: { id, part } — рулон из совета, что на виду. id: null — подходящий есть, но за краем; null — ткань тут не поможет. */
  function softer(w) { const a = ctx.core.advice(dressed ? ctx.garment.dress : null, order, w, 'fabric', open()), to = dressed ? a.part : 'all', here = onView(); return a.now.length && to === (dressed ? part : 'all') ? { id: a.now.find((id) => here.includes(id)) || null, part: to, side: a.side } : null; }
  /** Характер: ярлык со шкалой открыт сам; рука несёт к ней ткань, что сдвинет его к пожеланию, — у самой фигуры булавка идёт к золотому. На ней ещё ничего — булавка выезжает с того края, откуда зовут слова совета («Наряднее…» — слева). Ход у ярлыка свой, плавный: ставим её один раз, а не каждый кадр. */
  function leaning(w, { id, part: to, side }) {
    const i = order.wishes.indexOf(w), d = dressed ? ctx.garment.dress : ctx.core.startDress(order), at = (q) => ctx.core.evaluate(q, order).wishes[i].at, v0 = memo.at[i] ?? (dressed ? at(d) : { lo: -1, hi: 1 }[side] ?? 0), v1 = at({ ...d, fabric: ctx.core.swap(d, order, to, id) }), put = (v) => { if (v === pinned) return; pinned = v; const all = order.wishes.map((_, j) => memo.at[j]); all[i] = v; ctx.ui.wishes(order, memo.got, all, undefined, memo.heat); }, q = pulling(() => id, w, TO[to]); let pinned = memo.at[i];
    return { ...q, id: 'mood', text: w === 'tender' ? WORDS.mood : WORDS.near, light: () => [spotOf(ctx, '.ticket .leaf0', 0, 12), ...q.light()].filter(Boolean), live(k, phase, x, y) { if (phase === 'in') { shown = true; ctx.ui.tag(w); put(v0); } q.live(k, phase, x, y); if (phase === 'move' && k > MOOD.go) put(v1); if (phase === 'stop' || phase === 'out' && k < MOOD.home) put(v0); if (phase === 'stop') put(memo.at[i]); } };
  }
  /** Рука зовёт дальше, а полка и платье светлые: передумать ещё можно, и это видно. */
  const onward = () => { const q = onSeal(ctx); return { ...q, light: () => [...q.light(), spotOf(ctx, '.l-tray', -5, 20), spotOf(ctx, '.l-chips', 4, 22), bodySpot(ctx, .02, 1.74, .36)].filter(Boolean) }; };
  /** Лоток ещё выезжает — руке рано: и рулон, и место для слов сдвинутся. */
  const settled = () => { const y = shelfOf(ctx)[0]?.y ?? 0, ok = y === shelfY; shelfY = y; return ok; };
  /** Что показать сейчас. undefined — игрок занят делом или она ещё не встала. */
  function pick(still) {
    if (!done || passing) return null; if (pull || flow != null || cur && cur.mode === 'fly' || !dressed && !dawn.laid) return undefined; const need = (id) => ctx.learn?.need?.(id), axis = tools.mood && !order.turn && !counsel.fix && need('mood') && order.wishes.find((w) => WISHES[w].axis && !joy.done(order, w)), to = axis && softer(axis); if (!settled()) return undefined;
    if (to) { if (tagged === axis) return to.id ? leaning(axis, to) : undefined; if (!tagged) { if (still > (dressed ? MOOD.again : MOOD.open)) { shown = true; ctx.ui.tag(axis); return undefined; } if (!dressed) return null; } }
    if (tagged) return null; if ((order.old || joy.guess) && (talk.busy || clock - came < OLD.hello + .1)) return undefined;
    if (order.old && !renewed(ctx.garment.dress, order)) {                      // замена одна и любая: пожелания к ткани тут почти не бывает
      const L = lead(), mine = L?.id && L.part === part; if (L?.id && !mine && !need('old')) return onPart(L.part); const all = mine ? [L.id] : anyRoll(), of = () => all[trip % all.length]; if (all.length) return pulling(of, mine ? L.wish : null, TO[part], { key: all.join(), ...(need('old') && { id: 'old', text: TURNS.old.rule }) });
    }
    if (joy.guess && !dressed) { const all = anyRoll(), of = () => all[trip % all.length]; if (!all.length) return null; return pulling(of, null, TO.all, { key: '', id: need('guess') ? 'guess' : 'pull', text: WORDS.guess, at: 'top', light: () => { const f = ctx.face?.(); return [cellOf(of(), 2), f && { x: f.x + f.w / 2, y: f.y + f.h / 2, r: f.h * .95 }].filter(Boolean); } }); }      // что ей по душе, рука не знает: тянет разные, а лицо отвечает
    if (counsel.still(still)) return null; const L = lead(); if (L?.id) { if (dressed && L.part !== part && split()) return onPart(L.part); return pulling(() => L.id, L.wish, TO[dressed ? L.part : 'all']); }
    if (L) { if (still >= patience(ctx) && clock - slid > SLIDE) { slid = clock; ctx.ui.peek?.(L.far); } return null; }      // лоток сам подъезжает к нужному рулону, и рука идёт уже за ним
    if (!dressed) { const [id] = anyRoll(); return id ? pulling(() => id, null) : null; }
    return solo || need('next') && still < NEXT_WAIT ? null : onward();
  }
  const tutor = createTutor(ctx, pick, () => [seq, part, dressed, ...left()].join());      // ткань легла, сменили кусок, пожелание исполнено — дело идёт

  /** Руки в стороны. Застали в реверансе — встаёт плавно, без рывка. */
  function spread(fade) { const h = ctx.heroine; h.play('arms', { fade: h.bones.hips.position.y < CALM.low ? CALM.rise : fade }); }
  /** Полотно у пальца: она готова принять. */
  function grasp() { if (!dressed) dawn.ready(clock); ctx.audio?.play('tap', { gain: .6 }); ctx.haptic?.('tick'); spread(.35); ctx.heroine.look(gaze); }
  /** Палец лёг на полотно, что несла рука, или на его путь: дальше оно идёт за пальцем, как будто он сам вытянул его из рулона. */
  function reclaim(x, y) {
    const quiet = tutor.soft, s = trail.take(x, y, quiet), b = s?.bolt; if (!b || s.d > (quiet ? TRAIL.tip : TRAIL.wide)) return false; if (cur && cur !== b && cur.mode !== 'off') cur.quit(); cur = b; cur.resume(x, y);
    pull = { id: s.id, x0: s.way[0][0], y0: s.way[0][1], locked: false, gone: false, hand: true }; lastY = y; lastT = 0; speedY = 0; turn.reset(); grasp(); log('input', 'reclaim', s.id); return true;
  }
  function onPull(id, x, y, phase) {
    if (phase === 'start') { const locked = !open().has(id); pull = { id, x0: x, y0: y, locked, gone: false }; lastY = y; lastT = 0; speedY = 0; if (locked) return false; clothOf(id).start(id, x, y); grasp(); return false; }   // false — полотно рисуем сами, не лоток
    if (!pull || pull.gone) { if (phase !== 'move') pull = null; return; }
    if (phase === 'move') {
      const t = performance.now() / 1000; if (lastT) speedY = lerp(speedY, (lastY - y) / Math.max(.004, t - lastT), .4); lastY = y; lastT = t; if (pull.locked) return;
      cur.move(x, y); joy.ponder(order, part, id, clamp((pull.y0 - y) / SHOWN)); const f = cur.finger; if (f.y > .62 && Math.abs(f.x) < .42) { pull.gone = true; fling(id); } return;      // донёс до фигуры
    }
    const up = pull.y0 - y > BOLT.throwPx || speedY > BOLT.throwV, p = pull; pull = null;
    if (p.locked) { if (phase === 'end' && up) { if (lease.has(id)) lease.take(id); else buy(id); } return; }
    if (phase === 'end' && up) fling(id); else { cur.back(); ctx.heroine.play('idle'); ctx.heroine.look(null); if (joy.guess) joy.rest(.4); }
  }
  const tap = (id) => { const [x, y] = rollAt(id); dress(id, clothOf(id)); cur.shoot(id, x, y, part); };
  const fling = (id) => { dress(id, cur); cur.launch(part, BOLT.fly); };
  /** Общая часть броска: героиня, звук, платье проступает под полотном, булавки. */
  function dress(id, bolt) {
    const r = run, n = ++seq, g = ctx.garment, h = ctx.heroine, first = !dressed, where = first ? 'all' : part, live = () => r === run && n === seq; flow = null; if (first) { part = 'all'; dawn.ready(clock); }
    spread(.3); h.look(gaze); if (joy.guess) joy.ponder(order, where, id, 1); else h.face('wow', .18); turn.to(0, 5); ctx.audio?.play('whoosh', { gain: .8 }); ctx.haptic?.('tick'); ctx.stage.rig.nudge(.35); log('event', 'fling', where + '=' + id);
    bolt.onCover = (dur) => {
      if (!live()) return; if (where === 'sleeve' && g.dress.shape.sleeve < .28) { const s = { sleeve: .3, puff: Math.max(.55, g.dress.shape.puff) }; g.setShape(yard.on ? yard.fit({ ...g.dress.shape }, { ...g.dress.shape, ...s }).shape : s); }     // выбрали ткань рукава — рукав появился
      dawn.end(); if (first) dawn.start(id, dur, clock); else layFabric(ctx, order, where, id, { dur, from: 'hem' }); dressed = true; next();
    };
    const was = order.wishes.map((w, i) => gapOf(w, memo.at[i] ?? ctx.core.evaluate(ctx.core.startDress(order), order).wishes[i].at)), lean = () => order.wishes.some((w, i) => was[i] != null && (gapOf(w, memo.at[i]) <= 0 || was[i] - gapOf(w, memo.at[i]) > MOOD.moved));      // булавка пошла куда просили
    bolt.onLand = () => {
      if (!live()) return; ctx.haptic?.('pop'); for (let i = 0; i < 3; i++) timers.after(i * .07, () => ctx.audio?.play('pin', { gain: .7, n: i * 2 })); pins(); h.look(null); h.face('neutral', .3);
      // Лицо не врёт: попали в пожелание — радость и «wish»; мимо — ойкнула, оглядела ткань, вежливая улыбка и реплика короче.
      const hint = !told && !ctx.save?.album?.length && left()[0]; if (!joy.check(order, '', byId(FABRICS, id).family)) if (joy.guess) h.play('idle', { fade: .3 }); else { h.play(first && !hint ? 'look' : 'idle', { fade: .3 }).then(() => { if (live()) h.play('idle'); }); timers.after(CALM.smile, () => { if (live() && !joy.lost) joy.rest(.8); }); if (first) { const w = left().find((x) => MISS[x]?.ru); joy.oops(); if (w) talk.say('drape', () => !has(w), missing(w)); else talk.say('drape', null, 'calm', SAY.calm); } if (hint) tell(hint, live); else if (!tools.chips) for (const w of left()) nod(ctx, w, true); }
      tutor.done('pull'); if (order.old && renewed(g.dress, order)) tutor.done('old'); if (joy.guess) tutor.done('guess'); if (shown && lean()) tutor.done('mood'); if (solo && !left().length) flow = clock + FLOW; if (first || order.old) chips(); tray(); if (first) { parade(live); counsel.mark(); } else counsel.weigh(); log('event', 'dressed', id);
    };
  }
  /** Показать, чего не хватило: взгляд на ткань, потом на медаль. */
  function tell(id, live) {
    told = true; const h = ctx.heroine, free = () => live() && !pull && !ghost; h.look(TV.set(0, .95, .75));
    timers.after(TELL.wait, () => {
      const b = free() && spotOf(ctx, `.wish[data-id="${id}"] .medal`); if (!b) return; const { origin: o, direction: d } = ctx.stage.ray(b.x + b.w / 2, b.y + b.h / 2).ray; h.look(TV.copy(o).addScaledVector(d, (h.group.position.z + TELL.ahead - o.z) / d.z));
      nod(ctx, id, true, true); ctx.audio?.play('pin', { gain: .7 }); ctx.haptic?.('tick'); log('event', 'tell', id); timers.after(TELL.look, () => { if (free()) h.look(null); });
    });
  }
  /** Искры у талии и выреза: платье «схватилось» булавками. */
  function pins() { for (const p of ctx.garment.handles()) if (p.id !== 'side') ctx.stage.fx.sparkle(p.pos, { n: 5, size: .8, spread: .05 }); }

  return {
    bolts,
    enter(p) {
      const r = ++run, old = !!(order = p.order).old, fix = p.fix || null; dressed = old || !!fix; bot = false; part = old ? renewed(ctx.garment.dress, order) || 'skirt' : 'all'; pull = null; passing = false; came = -1; cur = ghost = flow = tagged = null; shown = false; led = ''; trip = 0; solo = !!p.tutorial; told = false; tools = ctx.core.tools?.(ctx.save, order) || { chips: true, mood: true }; seq++; timers.clear(); tutor.begin(); turn.reset(); guard.reset(); counsel.begin(p); lease.begin(fix ? null : order); joy.begin(order, true, !dressed); talk.begin(order); yard.begin(order, !fix); if (dressed) counsel.mark(); const h = ctx.heroine; h.face('smile', .5); h.look(null);     // позу не трогаем: клиентка, может быть, ещё в реверансе
      ctx.stage.rig.shot('full', { dur: .9 }); ctx.ui.coins(ctx.save.coins); if (dressed) next(); else ctx.ui.next(null); chips(); tray(); dawn.reset();
      // Переделка: она пришла в бабушкином. Булавки и мел проступают прямо на нём, ткань можно брать сразу.
      if (old) ctx.garment.aged?.(order.old.fabric); if (old && !fix) { const n = seq; timers.after(OLD.wait, () => { ctx.garment.setState('pinned', { dur: OLD.pin }); for (let i = 0; i < 4; i++) timers.after(.12 + i * .16, () => ctx.audio?.play('pin', { gain: .5, n: i })); }); timers.after(OLD.hello, () => { if (n === seq && !pull) talk.say('old'); }); }
      return new Promise((q) => { done = q; });
    },
    pointer(type, x, y, now, lost) { if (type === 'down') { if (!reclaim(x, y)) turn.down(x, now); } else if (pull?.hand) onPull(pull.id, x, y, type === 'move' ? type : lost ? 'cancel' : 'end'); else if (type === 'move') turn.move(x, now); else turn.up(now, lost); },
    update(dt, now) { clock = now; trail.clear(); if (came < 0) came = now; if (ctx.coach && (ctx.coach.down || ctx.coach.touches !== taps)) { taps = ctx.coach.touches; tapAt = now; } timers.update(now); talk.update(now); joy.update(now); guard.update(now); counsel.update(!!tagged); lease.update(!!done && !pull && !ghost, now); yard.update(dt, false, !dressed); tutor.update(now); for (const b of bolts) b.update(dt); if (!dressed) dawn.settle(dt, now); dawn.update(dt); gleam.update(dt); if (flow != null && now >= flow && !pull && !turn.on) { flow = null; finish({}); } const lead1 = ghost || cur; if (lead1 && lead1.mode !== 'off') { const p = lead1.head; gaze.lerp(Q.set(p.x * 1.15, Math.max(p.y, .72), Math.max(p.z, .4)), 1 - Math.exp(-11 * dt)); if (lead1.mode === 'fly' && !turn.on) turn.to(lead1.twist * BOLT.sway, 8); } turn.update(dt); rustle.update(dt, cur && cur.mode === 'fly' ? .7 : 0, dressed); },
    /** Ролик засчитали позже: вещь открыта. */
    lent: (id) => lease.lent(id),
    /** Открыт ярлык пожелания: выбран не тот кусок платья — переключаемся на нужный. Ткань за игрока не выбираем. Ярлык закрылся — кусок остаётся: следующий рулон должен лечь на него. */
    wish(id) {
      if (!id && tagged && WISHES[tagged].axis && shown) timers.after(.05, () => { if (clock - tapAt < MOOD.hand) tutor.done('mood'); }); tagged = id; if (!id || !dressed || joy.done(order, id)) return; const a = ctx.core.advice(ctx.garment.dress, order, id, 'fabric', open());
      if (!a.now.length || a.part === part || !split() || order.old && a.part === 'all') return; choose(a.part); ctx.haptic?.('tick'); log('event', 'part', part);
    },
    /** Бот: ткани образца — юбка, потом лиф и рукава, если они другие. */
    async auto() {
      tutor.stop(true); bot = true; const r = run, { fabric: want, shape } = ctx.core.sampleDress(order);
      if (order.old) { const p = PARTS.slice(1).find((q) => want[q] !== order.old.fabric[q]); await timers.wait(OLD.hello + .5); if (r !== run) return; if (p) { part = p; chips(); tray(); tap(want[p]); await timers.wait(BOLT.tap + .1); } await timers.wait(1); if (r === run) finish({}); return; }
      for (let i = 0; i < 50 && !dawn.laid && r === run; i++) await timers.wait(.05); if (r !== run) return;                    // даёт докончить реверанс
      tap(shape.over ? want.over : want.skirt); await timers.wait(BOLT.tap + .3);                  // накидке свою ткань даёт только «всё платье»: начинаем с неё
      for (const p of ['skirt', 'bodice', 'sleeve']) { if (r !== run) return; if (ctx.garment.dress.fabric[p] === want[p]) continue; part = p; chips(); tray(); tap(want[p]); await timers.wait(BOLT.tap + .1); }
      await timers.wait(.6); if (r === run) finish({});
    },
    leave() { const { fix } = counsel; run++; done = null; pull = null; tutor.stop(); trail.clear(); cur = ghost = flow = null; shown = false; ctx.ui.tag?.(null); counsel.end(); lease.end(); joy.end(); guard.reset(); timers.clear(); talk.hush(); yard.end(passing); gleam.end(); if (order?.old && !fix && ctx.garment.state === 'sewn') ctx.garment.setState('pinned', { dur: 0 });      // поправляем сшитое — сшитым и остаётся
      dawn.end(); if (!dressed && ctx.garment.state === 'pinned') ctx.garment.setState('none'); for (const b of bolts) { b.onCover = b.onLand = null; b.kill(); b.mesh.removeFromParent(); } turn.stop(); rustle.stop(); ctx.heroine?.look(null); ctx.ui.tray(null); ctx.ui.chips(null); ctx.ui.next(null); ctx.ui.coins(null); },
  };
}
