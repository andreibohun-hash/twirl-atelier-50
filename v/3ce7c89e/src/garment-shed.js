// garment-shed.js — срезанная полоса подола. «Переделка»: подол отпустили заметно выше, и всё, что было ниже нового края, падает к ногам,
// ложится складками и тает. Физики нет: каждый узел знает, как быстро падает его ткань и в каком слое кучки он ляжет.
import * as THREE from 'three';
import { clamp, lerp, smooth, mulberry32 } from './util.js';
import { Surface } from './garment-surface.js';

const TAU = Math.PI * 2, G = 9.8;
export const SHED = {
  nu: 96, nv: 15, life: 1.0, leave: .28,         // узлов по кругу и по высоте; сколько живёт и сколько из этого тает, с
  least: .03, most: .95,                         // полоса короче не падает, длиннее не бывает, м
  even: 9, join: .10, legs: .012,                // край в движении шумит — сглажен по кругу на ±столбцов; за сколько метров полоса переходит от него к прежнему силуэту; зазор до ног, м
  feet: .205, near: .085, soft: .012,            // радиус кучки у ног, м; на какой высоте над своим слоем ткань начинает ложиться, мягкость касания, м
  keep: .22, iron: .7, turn: 7,                  // сколько от складок юбки остаётся в слоях кучки и насколько их разгладил пол у самого края; на сколько столбцов слой повёрнут к прежнему — иначе кучка ложится цветком
  grip: .85, glow: .55,                          // насколько край остаётся там, где коснулся пола; свет тающего края
  // vt — предельная скорость падения, м/с; tilt — разброс по кругу, с; swell — воздух раздувает кольцо; sway — качание в полёте, м;
  // wide — ширина кучки, м; layer — толщина слоя, м; bump — бугры, м; hold — какая доля радиуса полёта остаётся у кучки: мягкая ткань стекает к ногам, жёсткая садится кольцом
  cotton: { vt: 2.7, tilt: .055, swell: .06, sway: .010, wide: .150, layer: .0120, bump: .011, hold: .30 },
  satin: { vt: 3.8, tilt: .085, swell: .03, sway: .016, wide: .185, layer: .0075, bump: .008, hold: .22 },
  velvet: { vt: 6.0, tilt: .030, swell: 0, sway: .003, wide: .145, layer: .0140, bump: .012, hold: .25 },
  chiffon: { vt: 1.5, tilt: .100, swell: .13, sway: .030, wide: .200, layer: .0065, bump: .014, hold: .40 },
  brocade: { vt: 5.0, tilt: .026, swell: .02, sway: .002, wide: .135, layer: .0170, bump: .014, hold: .50 },
  sequin: { vt: 5.2, tilt: .050, swell: .01, sway: .006, wide: .160, layer: .0100, bump: .008, hold: .25 },
};

export class Shed {
  constructor() {
    const { nu, nv } = SHED, n = nu * nv; this.surf = null; this.t = -1; this.n = 0; this.p = new Float32Array(n * 3); this.from = new Float32Array(n * 3); this.lag = new Float32Array(nu); this.R = new Float32Array(n); this.h = new Float32Array(n); this.ph = new Float32Array(nu); this.row = new Float32Array(nu * 3); this.own = new Float32Array(nu); this.off = new Float32Array(nu);
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry()); this.mesh.name = 'garment:shed'; this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.visible = false; this.mesh.renderOrder = 1;
  }
  get on() { return this.t >= 0; }
  /** Сетка заводится под занавесом, вместе с ветхим платьем: в руках у игрока она уже готова. */
  ready() {
    if (this.surf) return; const { nu, nv } = SHED, S = this.surf = new Surface({ nu, nv, su: 2, sv: 2 }), n = (nu + 1) * nv; this.mesh.geometry.dispose(); this.mesh.geometry = S.geo; S.setUV1(); this.uv = { X: new Float32Array(n), Y: new Float32Array(n), edge: new Float32Array(n), layer: 0 };
  }
  /** hem — поверхность с нынешним подолом; drop — на сколько прежний был ниже, м; mat — ткань полосы; H — длина юбки, м; was(a, y) → { R, hull } — прежняя юбка в y метрах под нынешним краем: её радиус и ноги под ней. */
  start(hem, drop, mat, family, H, was) {
    if (!(drop > SHED.least)) return false; this.ready(); const { nu, nv } = SHED, { surf: S, from: A, lag, R, h, ph, row, own, off, uv: { X, Y, edge } } = this, F = this.F = SHED[family] || SHED.cotton, L = Math.min(drop, SHED.most), l = L / (nv - 1), r = mulberry32(++this.n * 7919 + 5), w = [0, 0, 0, 0, 0, 0].map(() => r() * TAU);
    const at = {}, P = new THREE.Vector3(); let cx = 0, cz = 0, girth = 0, mid = 0; for (let c = 0; c < nu; c++) { hem.locate(c / nu, 1, at); hem.sample(at, P); row[c * 3] = P.x; row[c * 3 + 1] = P.y; row[c * 3 + 2] = P.z; cx += P.x / nu; cz += P.z / nu; } this.x = cx; this.z = cz;
    // край отличается от прежнего силуэта складками (own — они остаются) и тем, куда его качнуло (off — это сходит за join)
    for (let c = 0; c < nu; c++) { const x = row[c * 3] - cx, z = row[c * 3 + 2] - cz, q = Math.hypot(x, z); mid += q / nu; own[c] = q - was(Math.atan2(x, z), 0).R; } for (let c = 0; c < nu; c++) { let m = 0; for (let k = -SHED.even; k <= SHED.even; k++) m += own[(c + k + nu) % nu]; off[c] = m / (2 * SHED.even + 1); } for (let c = 0; c < nu; c++) own[c] -= off[c];
    for (let c = 0; c <= nu; c++) { const i = c % nu * 3, q = (c + nu - 1) % nu * 3; if (c) girth += Math.hypot(row[i] - row[q], row[i + 1] - row[q + 1], row[i + 2] - row[q + 2]); for (let k = 0; k < nv; k++) { const j = k * (nu + 1) + c; X[j] = girth; Y[j] = H + k * l; edge[j] = Math.min(k * l, L - k * l) + .001; } }
    const ring = lerp(SHED.feet, mid, F.hold), extra = clamp(girth / (TAU * ring) - 1, .2, 1.6);   // чем больше в полосе ткани, тем бугристее кучка
    for (let c = 0; c < nu; c++) {
      const i = c * 3, u = c / nu * TAU, x = row[i] - cx, z = row[i + 2] - cz, q = Math.hypot(x, z) || 1e-6, dir = Math.atan2(x, z), W = F.wide * (1 + .26 * Math.sin(2 * u + w[0]) + .16 * Math.sin(5 * u + w[1])), mids = ring * (1 + .10 * Math.sin(2 * u + w[2]) + .06 * Math.sin(3 * u + w[3])), a = 1.1 * Math.sin(2 * u + w[4]) + .9 * Math.sin(3 * u + w[5]);
      lag[c] = F.tilt * (1 + .75 * Math.cos(u - w[0]) + .25 * Math.cos(2 * u + w[1])); ph[c] = a;
      for (let k = 0; k < nv; k++) {
        const n = k * nu + c, j = n * 3, y = k * l, s = (L - y) / W, o = was(dir, y), rad = Math.max(o.R + own[c] + off[c] * Math.exp(-y / SHED.join), o.hull + SHED.legs * Math.min(1, y / SHED.join)) / q; A[j] = cx + x * rad; A[j + 1] = row[i + 1] - y; A[j + 2] = cz + z * rad;
        R[n] = lerp(mids, (rad * q - own[c] * SHED.iron) * .97, SHED.grip * Math.exp(-s * .8)) + own[(c + Math.round(s * SHED.turn)) % nu] * SHED.keep / (1 + s) + W * (.5 + .10 * Math.sin(3 * u + 2.3 * s + w[1])) * Math.sin(Math.PI * s + a + .7 * Math.sin(u - s)); h[n] = .004 + F.layer * (.4 + s) + F.bump * extra * (.5 + .5 * Math.sin(u * 7 + s * 1.9 + w[2])) * (.35 + .65 * Math.sin(u * 4 - s * 1.3 + w[3]) ** 2) * Math.min(1, s);
      }
    }
    S.paint(this.uv); this.mesh.material = mat; this.mesh.customDepthMaterial = mat.userData.depth || undefined; this.t = 0; this.pose(0); this.mesh.visible = true; return true;
  }
  /** Поза в момент t. */
  pose(t) {
    const { nu, nv } = SHED, { from: A, p, lag, R, h, ph, x: cx, z: cz, F, surf: S } = this, tau = F.vt / G, melt = clamp((t - SHED.life + SHED.leave) / SHED.leave), flat = 1 - .7 * smooth(0, 1, melt);
    for (let c = 0; c < nu; c++) {
      const q = Math.max(0, t - lag[c]), fall = F.vt * (q + tau * (Math.exp(-q / tau) - 1)), air = 1 + F.swell * Math.sin(Math.PI * clamp(q / .55)), sw = F.sway * Math.sin(q * 11 + ph[c]) * clamp(q * 6);
      for (let k = 0; k < nv; k++) { const n = k * nu + c, j = n * 3, y0 = h[n] * flat, y = A[j + 1] - fall - y0, d = .5 * (y + Math.sqrt(y * y + SHED.soft * SHED.soft)), g = smooth(SHED.near, 0, y), dx = A[j] - cx, dz = A[j + 2] - cz, r = Math.sqrt(dx * dx + dz * dz) || 1e-6, to = lerp(r * air + sw, R[n], g) / r; p[j] = cx + dx * to; p[j + 1] = y0 + d; p[j + 2] = cz + dz * to; }
    }
    S.occlude(p, 4, .045); S.update(p); const u = this.mesh.material.userData.u; if (u && u.wave) { if (melt > 0) u.wave.set(lerp(-.12, 1.12, melt), .16, -1, SHED.glow * (1 - melt)); else u.wave.set(-1, .16, -1, 0); }   // тает сверху кучки вниз
  }
  step(dt) { if (this.t < 0) return; this.t += dt; if (this.t >= SHED.life) { this.stop(); return; } this.pose(this.t); }
  stop() { if (this.t < 0) return; this.t = -1; this.mesh.visible = false; }
  dispose() { this.mesh.geometry.dispose(); this.mesh.removeFromParent(); }
}
