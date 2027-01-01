// garment-bodice.js — верх платья: лиф, бретели, рукава. Ткань натянута по телу и едет за костями (скиннинг на процессоре),
// край вырезa подогнут внутрь, у талии и подмышек — заломы, рельефные швы сходятся к талии. Пышный рукав дополнительно отстаёт от руки.
import { TAU, clamp, lerp, smooth, mulberry32 } from './util.js';
import { Surface } from './garment-surface.js';
import { skinPoints } from './garment-body.js';
import { neckHeight, shoulderOf, strapOf, sleeveSpan, hasSleeve, markOf } from './garment-form.js';
import { HAND, pucker, puckerAt } from './garment-stitch.js';
const PK = [0, 1], AX = [0, 0];

export const TOP = {
  nu: 72, nv: 21,                          // узлы лифа: шаг 1,2 см вокруг и ~2 см вниз; последняя строка заправлена под юбку
  tuck: [.012, -.0028],                    // заправка под юбку: [ниже талии, наружу], м
  seams: [6, 18, 30, 42, 54, 66],          // рельефы спереди и сзади, боковые — номера столбцов
  roll: [[.011, -.0034], [.0022, -.0032], [0, -.0014], [.0022, .0002], [.0085, 0]],   // подгиб края: [ниже края, наружу], м
  taper: .26,                              // насколько рельефы сходятся к центру на талии
  pit: .034,                               // бок выкройки кончается на столько ниже подмышки, м
  shoulder: .40,                           // до какого угла спинка ворота подстраивается под перёд
  cup: .42,                                // 0 — ткань барабаном поверх груди, 1 — точно по телу
  give: { pad: .0040, max: .034, skin: [.008, .006, .022], edge: [.011, .004], wide: 5, fall: [.84, .66] },   // руки подняты: зазор над живой кожей и предел, м; героиня втягивает кожу под платьем: на сколько, с какой глубины под краем начинает и где втянула полностью, м; докуда над краем кожа ещё считается (м); сдвиг расходится на столько шагов, на каждом слабея вбок и вниз
  crease: .0022,                           // глубина заломов у талии и подмышек, м
  sleeve: { nu: 48, nv: 30, folds: 12, puff: .066, big: .112, sag: [.22, .50], head: [.018, .013], foot: [.024, .017], tuck: .30, soft: .11, join: .020, step: .012, lie: .045, lap: [-.004, .0012, .0022], wing: [.046, .022] },   // узлы; складок сборки; объём фонарика и большого спущенного (м); провисание к объёму; оборочка над верхней резинкой и под нижней: длина и раструб (м); глубина сборки и мягких складок к объёму; где кривая оката сходит на руку (м), шаг рядов у проймы (м), докуда рукав может лежать на лифе (м), высота первых трёх строк над лифом (м), какой остаток длины под мышкой прячем у коротких (м)
  sway: { f: 2.6, z: .22, k: .030, room: [.74, .45], along: .35, skin: .0005 },       // отставание пышного рукава: частота, затухание, м на 1 м/с; сдвиг поперёк руки не больше такой доли объёма (в середине и у сборки), вдоль — не больше такой; ближе к коже ткань не подходит, м
  strap: { x: .098, nu: 5, nv: 26, tuck: .016, free: .13, rise: .36 },   // бретель: плоскость от центра (м), узлы, сколько заправлено под край лифа (м), на каком пути от края она начинает ехать за плечом (м), насколько приподнять там, где лента спрямлена вбок (доля сдвига)
};
const NW = { heart: 0, vee: 1, round: 2, boat: 3 };
/** Веса видов выреза: при листании соседние формы перетекают. */
export const neckWeights = (S, out = [0, 0, 0, 0]) => { for (let i = 0; i < 4; i++) out[i] = i === (NW[S.neck] || 0) ? 1 : 0; return out; };

export class Bodice {
  constructor(body) {
    const { nu, nv } = TOP; this.nu = nu; this.nv = nv; const n = nu * nv; this.surf = new Surface({ nu, nv, su: 2, sv: 2, seams: TOP.seams });
    this.rest = new Float32Array(n * 3); this.I = new Uint8Array(n * 4); this.W = new Float32Array(n * 4); this.p = this.surf.points(); this.vs = new Float32Array(nv); this.top = new Float32Array(nu); this.len = new Float32Array(nu);
    const m = (nu + 1) * nv; this.X = new Float32Array(m); this.Y = new Float32Array(m); this.G = new Float32Array(m); this.E = new Float32Array(m); this.path = new Float32Array(34 * 3); this.body = body; this.push = new Float32Array(n); this.tmp = new Float32Array(n); this.sc = Float32Array.from({ length: nu * 2 }, (_, i) => (i & 1 ? Math.cos : Math.sin)((i >> 1) / nu * TAU));
  }
  /** Поверхность ткани: между натянутой оболочкой и телом. */
  r(y, u) { const b = this.body; return lerp(b.radius(y, u, true), b.radius(y, u), TOP.cup * smooth(b.L.waist + .02, b.L.bust - .01, y)); }
  /** S — форма (числа), w — веса видов выреза, st: { hug, crease, sewn, hand } — посадка: сколотое сидит свободнее; hand — след строчки: у кривого шва талии ткань собирается. */
  shape(S, w, st) {
    const { nu, nv, body, rest, I, W, vs, top, len, path, X, Y, G, E } = this, nw = nv - 2, L = body.L, k = this.yoke = shoulderOf(S), d = S.neckDepth, o = [0, 0], M = 33, surf = (y, u) => this.r(y, u), roll = TOP.roll, nr = roll.length, hand = st.hand, occ = this.surf.occ; let mean = 0;
    const e = 1e-4, join = [.25, .75].map((u) => { const g = u < .5 ? -e : e; return neckHeight(u + g, w, d, k, L, surf) - neckHeight(u - g, w, d, k, L, surf); });   // перёд и спинка ворота сходятся на плече в одной точке
    for (let c = 0; c < nu; c++) {
      const u0 = c / nu, a0 = u0 > .5 ? 1 - u0 : u0, yT = top[c] = neckHeight(u0, w, d, k, L, surf) + (Math.cos(u0 * TAU) > 0 ? 0 : join[u0 > .5 ? 1 : 0] * (1 - smooth(.25, TOP.shoulder, a0))); let s = 0, pr = 0, py = 0;
      for (let i = 0; i < M; i++) { const y = lerp(yT, L.waist, i / (M - 1)), r = surf(y, u0); if (i) s += Math.hypot(r - pr, y - py); path[i * 3] = s; path[i * 3 + 1] = y; path[i * 3 + 2] = r; pr = r; py = y; } len[c] = s; mean += s / nu;
      let q = 0; for (let r = 0; r <= nw; r++) {
        const fold = r < nr, dn = fold ? roll[r][0] : lerp(roll[nr - 1][0], s, (r - nr + 1) / (nw + 1 - nr)), out = fold ? roll[r][1] : 0; if (r === nr - 3) q = 0; if (fold && r < 2) q = 0; while (q < M - 2 && path[(q + 1) * 3] < dn) q++;
        const a = q * 3, h = Math.max(1e-6, path[a + 3] - path[a]), t = clamp((dn - path[a]) / h), y = lerp(path[a + 1], path[a + 4], t), v = clamp(dn / s), u = u0 - TOP.taper * v * v * Math.sin(2 * TAU * u0) / (2 * TAU), R0 = surf(y, u), dr = path[a + 5] - path[a + 2], dy = path[a + 4] - path[a + 1], l = Math.hypot(dr, dy) || 1, off = st.hug + out + (fold ? 0 : this.crease(u, y, v, L, st) + (hand ? pucker(hand, u0, s - dn, PK)[0] * st.sewn : 0)); occ[r * nu + c] = hand && !fold ? 1 - (1 - PK[1]) * st.sewn : 1;
        const R = R0 - dy / l * off, yy = y + dr / l * off; body.axis(y, o); const i = (r * nu + c) * 3, A = u * TAU; rest[i] = o[0] + Math.sin(A) * R; rest[i + 1] = yy; rest[i + 2] = o[1] + Math.cos(A) * R; body.weights(y, u, I, W, (r * nu + c) * 4); if (k < 1) body.offArm(I, W, (r * nu + c) * 4, k);
      }
      { const y = L.waist - TOP.tuck[0], R = surf(y, u0) + st.hug + TOP.tuck[1], i = ((nv - 1) * nu + c) * 3; body.axis(y, o); rest[i] = o[0] + Math.sin(u0 * TAU) * R; rest[i + 1] = y; rest[i + 2] = o[1] + Math.cos(u0 * TAU) * R; body.weights(y, u0, I, W, ((nv - 1) * nu + c) * 4); }
    }
    for (let r = 0; r < nv; r++) vs[r] = r < 3 ? 0 : r < nr ? roll[r][0] / mean : r > nw ? 1 + TOP.tuck[0] / mean : lerp(roll[nr - 1][0] / mean, 1, (r - nr + 1) / (nw + 1 - nr));
    // развёртка: перёд и спинка — каждый одним полотном, рисунок идёт сквозь рельефы и рвётся только на боку. Начало — метка: середина груди и то же место на спине; поперёк — длина дуги от середины, вниз — метры
    const mark = this.mark = markOf(L, k, top[0]); for (let r = 0; r < nv; r++) { let s = 0; const b = r * (nu + 1); for (let c = 0; c <= nu; c++) { const i = (r * nu + c % nu) * 3; if (c) { const j = (r * nu + c - 1) * 3; s += Math.hypot(rest[i] - rest[j], rest[i + 1] - rest[j + 1], rest[i + 2] - rest[j + 2]); } X[b + c] = s; Y[b + c] = mark - rest[i + 1]; const v = vs[r], l = len[c % nu]; G[b + c] = .55 * smooth(.88, 1, v) + .12 + (hand ? puckerAt(hand, c / nu) * HAND.pucker.gather * smooth(HAND.pucker.reach * 1.3, 0, (1 - v) * l) * st.sewn : 0); E[b + c] = Math.min(Math.max(.0055 * (st.sewn ?? 1), v * l), Math.max(0, (1 - v) * l) + .03 * (st.sewn ?? 1)); } }   // у сшитого края подгиб сделан геометрией: расстояние там постоянное, чтобы шов доходил до выреза без зубцов
    const sm = TOP.seams, ns = sm.length, w1 = nu + 1; for (let r = 0; r < nv; r++) for (let c = 0; c <= nu; c++) { let a = sm[ns - 1] - nu, b = sm[0]; for (let i = 0; i < ns; i++) { if (sm[i] <= c) { a = sm[i]; b = i < ns - 1 ? sm[i + 1] : sm[0] + nu; } } const o1 = r * w1, x = X[o1 + c], T = X[o1 + nu], xa = a < 0 ? X[o1 + a + nu] - T : X[o1 + a], xb = b > nu ? X[o1 + b - nu] + T : X[o1 + b]; const near = Math.min(x - xa, xb - x), k1 = Math.min(c - a, b - c) <= 1 ? st.sewn ?? 1 : 0; E[o1 + c] = lerp(Math.min(E[o1 + c], near), near, k1) + .03 * (st.sewn ?? 1); }   // рядом со швом — только расстояние до шва: у угла «шов + край» градиент не ломается. У сшитого всё это дальше 3 см: строчку кладёт garment-stitch.js, пунктир шейдера не нужен
    const half = nu >> 1, q4 = nu >> 2; this.surf.setUV1(null, vs); this.surf.paint({ X, Y, gather: G, edge: E, layer: 0, center: { n: 3, cell: this.gore = this.gore || this.surf.gores((f) => (f < q4 ? 0 : f < half + q4 ? 1 : 2)), of: (k, r, Z) => Z[r * w1 + k * half] } }); occ.fill(1, nw * nu + nu);
  }
  /**
   * Перёд или спинка в развёрнутом виде — по ним кроится бумага, поэтому рисунок под ней ложится на платье один к одному. Метры: x от середины, y от талии вверх.
   * dip — край у середины, neck — у бока или плеча (nx — на каком он расстоянии от середины), arm — где кончается бок, bust и waist — полуширины, mark — метка;
   * у бюстье ещё side — бок снизу вверх и top — верхний край от бока к середине (лифу с плечами их чертит garment-cut.js); line — рельефный шов снизу вверх.
   */
  flat(back) {
    const { nu, nv, X, rest, top, body: { L } } = this, w1 = nu + 1, q = nu >> 2, m = back ? nu >> 1 : 0, nw = nv - 2, e = TOP.roll.length - 1, y0 = L.waist, k = this.yoke, col = (j) => (back ? m - j : j), x = (r, j) => Math.abs(X[r * w1 + m] - X[r * w1 + col(j)]), y = (r, j) => rest[(r * nu + col(j)) * 3 + 1] - y0, arm = Math.min(top[q] - y0, L.arm - y0 - TOP.pit), at = (h) => { let r = nw; while (r > e && y(r, q) < h) r--; return r; };
    const line = []; for (let r = nw; r >= e; r--) if (y(r, TOP.seams[0]) <= arm * 1.02) line.push([x(r, TOP.seams[0]), y(r, TOP.seams[0])]);
    const out = { dip: top[m] - y0, neck: top[q] - y0, nx: Math.abs(rest[(e * nu + q) * 3]), arm, bust: x(at(arm), q), waist: x(nw, q), mark: this.mark - y0, side: null, top: null, line }; if (k > .5) return out;
    const hi = top[q] - y0; out.side = []; for (let r = nw - 1; r > e; r--) if (y(r, q) < hi - .012) out.side.push([x(r, q), y(r, q)]); out.side.push([x(e, q), hi]); out.top = []; for (let j = q; j >= 0; j--) out.top.push([x(e, j), top[col(j)] - y0]); return out;
  }
  /** Заломы: косые от бока к талии и короткие веером под мышкой. Мелкие — на совести шейдера. */
  crease(u, y, v, L, st) {
    const a = u > .5 ? 1 - u : u, side = Math.exp(-(((a - .25) / .11) ** 2)), low = smooth(.52, .97, v) * (1 - smooth(.95, 1, v)), k = u > .5 ? 1.7 : 0;
    const w1 = Math.sin((y - L.waist) * 165 + Math.sin(a * 21 + k) * 1.5 + a * 9), pit = Math.exp(-(((a - .215) / .05) ** 2)) * Math.exp(-(((y - L.bust - .02) / .035) ** 2)), w2 = Math.sin((a - .215) * 190 + (y - L.bust) * 60 + k);
    return st.crease * (low * (.35 + .65 * side) * Math.max(-.4, w1) + pit * .8 * w2);
  }
  /** Руки подняты — кожа у подмышек идёт за ними наружу. Ткань уступает ей: край лежит на коже, а не прячется под неё. */
  give(M) {
    const B = this.body, S = B.pits || B.pitPoints(); if (!S.n) return; const { nu, nv, p, rest, top, sc } = this, G = TOP.give, nw = nv - 2, g = B.ix.chest * 12, k2 = 1 / (M[g] ** 2 + M[g + 1] ** 2 + M[g + 2] ** 2), k1 = Math.sqrt(k2), ax = AX; let push = this.push, tmp = this.tmp, any = 0; push.fill(0);
    for (let i = 0, a = 0, b = 0; i < S.n; i++, a += 3, b += 4) {
      const x = S.p[a], y = S.p[a + 1], z = S.p[a + 2]; let X = 0, Y = 0, Z = 0; for (let j = b; j < b + 4; j++) { const w = S.W[j]; if (w === 0) break; const o = S.I[j]; X += w * (M[o] * x + M[o + 3] * y + M[o + 6] * z + M[o + 9]); Y += w * (M[o + 1] * x + M[o + 4] * y + M[o + 7] * z + M[o + 10]); Z += w * (M[o + 2] * x + M[o + 5] * y + M[o + 8] * z + M[o + 11]); }
      const dx = X - M[g + 9], dy = Y - M[g + 10], dz = Z - M[g + 11], ly = (M[g + 3] * dx + M[g + 4] * dy + M[g + 5] * dz) * k2; B.axis(ly, ax); const lx = (M[g] * dx + M[g + 1] * dy + M[g + 2] * dz) * k2 - ax[0], lz = (M[g + 6] * dx + M[g + 7] * dy + M[g + 8] * dz) * k2 - ax[1], l = Math.hypot(lx, lz) || 1, u = Math.atan2(lx, lz) / TAU, f = (u - Math.floor(u)) * nu, c = f | 0, c0 = c % nu, c1 = (c + 1) % nu, s = f - c, T = lerp(top[c0], top[c1], s), fade = smooth(T + G.edge[0], T + G.edge[1], ly); if (fade <= 0) continue;
      let r = 4; while (r < nw && rest[((r + 1) * nu + c0) * 3 + 1] > ly) r++; if (r >= nw) continue; const o0 = (r * nu + c0) * 3, o1 = (r * nu + c1) * 3, w3 = nu * 3, t = clamp((rest[o0 + 1] - ly) / Math.max(1e-5, rest[o0 + 1] - rest[o0 + w3 + 1])), A = (1 - s) * (1 - t), C = s * (1 - t), D = (1 - s) * t, E = s * t, sx = lx / l, cz = lz / l;
      const at = (d) => p[o0 + d] * A + p[o1 + d] * C + p[o0 + w3 + d] * D + p[o1 + w3 + d] * E, e = fade * Math.min(G.max, ((X - at(0)) * (M[g] * sx + M[g + 6] * cz) + (Y - at(1)) * (M[g + 1] * sx + M[g + 7] * cz) + (Z - at(2)) * (M[g + 2] * sx + M[g + 8] * cz)) * k1 - G.skin[0] * (1 - S.k[i]) * smooth(G.skin[1], G.skin[2], top[Math.round(S.u[i] * nu) % nu] - y) + G.pad); if (e <= 0) continue; any = 1;
      const q0 = r * nu + c0, q1 = r * nu + c1; if (e > push[q0]) push[q0] = e; if (e > push[q1]) push[q1] = e; if (e > push[q0 + nu]) push[q0 + nu] = e; if (e > push[q1 + nu]) push[q1 + nu] = e;
    }
    this.given = any; if (!any) return;
    // соседям — тот же сдвиг плавным спадом, затем одно сглаживание: горб у края мягкий, а кожа всё равно под тканью
    for (let n = 0; n < G.wide; n++) { for (let r = 4; r <= nw; r++) { const o = r * nu; for (let c = 0; c < nu; c++) { const i = o + c, v = Math.max(push[o + (c + nu - 1) % nu], push[o + (c + 1) % nu]) * G.fall[0], w = Math.max(r > 4 ? push[i - nu] : 0, r < nw ? push[i + nu] : 0) * G.fall[1]; tmp[i] = Math.max(push[i], v, w); } } const h = push; push = tmp; tmp = h; }
    for (let r = 4; r <= nw; r++) { const o = r * nu, u = r > 4 ? -nu : 0, d = r < nw ? nu : 0; for (let c = 0; c < nu; c++) { const i = o + c, a = o + (c + nu - 1) % nu, b = o + (c + 1) % nu; tmp[i] = (push[i] * 4 + (push[a] + push[b] + push[i + u] + push[i + d]) * 2 + push[a + u] + push[b + u] + push[a + d] + push[b + d]) / 16; } } this.push = tmp; this.tmp = push; push = tmp;
    for (let c = 0; c < nu; c++) { const sx = sc[c * 2], cz = sc[c * 2 + 1], X = (M[g] * sx + M[g + 6] * cz) * k1, Y = (M[g + 1] * sx + M[g + 7] * cz) * k1, Z = (M[g + 2] * sx + M[g + 8] * cz) * k1, e4 = push[4 * nu + c]; for (let r = 0; r < nw; r++) { const e = r < 4 ? e4 : push[r * nu + c]; if (e < 1e-5) continue; const i = (r * nu + c) * 3; p[i] += X * e; p[i + 1] += Y * e; p[i + 2] += Z * e; } }
  }
  step(M) { skinPoints(this.rest, this.I, this.W, M, this.p, this.nu * this.nv); this.give(M); this.surf.update(this.p); }
}

/** Бретели: две полоски через плечо в плоскости x = const; концы заправлены под край лифа. */
export class Strap {
  constructor(body, side) {
    const { nu, nv } = TOP.strap; this.nu = nu; this.nv = nv; this.side = side; const n = nu * nv; this.surf = new Surface({ nu, nv, su: 1, sv: 2, closed: false, flip: side > 0 }); this.rest = new Float32Array(n * 3); this.I = new Uint8Array(n * 4); this.W = new Float32Array(n * 4); this.p = this.surf.points(); this.body = body; this.on = false;
    this.X = new Float32Array(n); this.Y = new Float32Array(n); this.E = new Float32Array(n); this.q = new Float32Array(nv); this.top = nv >> 1;
  }
  /** Путь: срез тела плоскостью x = const от края лифа спереди через плечо к спинке; лента натянута, поэтому берём выпуклую оболочку среза. */
  shape(S, bodice, st) {
    const w = strapOf(S), { nu, nv, side, rest, I, W, body, X, Y, E } = this, L = body.L; this.on = w > .002 && shoulderOf(S) < .92; if (!this.on) return; const K = 40, o = [0, 0], skin = (y, u) => body.radius(y, u), P = this.path || (this.path = Array.from({ length: K * 2 + 2 }, () => [0, 0, 0, 0]));
    for (let c = 0; c < nu; c++) {
      const xs = TOP.strap.x + (c / (nu - 1) - .5) * w, solve = (y, back) => { let a = back ? .5 : 0, b = .25; for (let i = 0; i < 13; i++) { const m = (a + b) / 2; if (skin(y, m) * Math.sin(m * TAU) < xs) a = m; else b = m; } return (a + b) / 2; }, reach = (y) => { let m = 0; for (let i = 0; i <= 8; i++) m = Math.max(m, skin(y, .13 + i * .03) * Math.sin((.13 + i * .03) * TAU)); return m; };
      const start = (back) => { let y = L.bust; const at = (u) => { const f = u * bodice.nu, a = Math.floor(f) % bodice.nu; return lerp(bodice.top[a], bodice.top[(a + 1) % bodice.nu], f - Math.floor(f)); }; for (let i = 0; i < 14; i++) y = lerp(y, at(solve(y, back)), .6); return y - TOP.strap.tuck; };
      let hi = L.neck, lo = L.bust; for (let i = 0; i < 16; i++) { const m = (hi + lo) / 2; if (reach(m) > xs) lo = m; else hi = m; } const yTop = lo, y0 = start(false), y1 = start(true); let n = 0;
      for (let b = 0; b < 2; b++) for (let i = 0; i <= K; i++) { const t = b ? 1 - i / K : i / K, y = lerp(b ? y1 : y0, yTop, 1 - (1 - t) ** 2), u = solve(y, !!b), q = P[n++], r = lerp(bodice.r(y, u), skin(y, u), smooth(.02, .07, y - (b ? y1 : y0))); body.axis(y, o); q[0] = Math.cos(u * TAU) * r + o[1]; q[1] = y; q[2] = u; }
      // оболочка среза: точки идут спереди через верх назад, оставляем только выпуклые
      const H = []; for (let i = 0; i < n; i++) { const q = P[i]; while (H.length > 1) { const A = H[H.length - 2], B = H[H.length - 1]; if ((B[0] - A[0]) * (q[1] - A[1]) - (B[1] - A[1]) * (q[0] - A[0]) <= 0) H.pop(); else break; } H.push(q); } let s = 0; for (let i = 0; i < H.length; i++) { if (i) s += Math.hypot(H[i][0] - H[i - 1][0], H[i][1] - H[i - 1][1]); H[i][3] = s; }
      let q = 0; for (let r = 0; r < nv; r++) { const d = s * r / (nv - 1), at = (x) => { x = clamp(x, 0, s); let k = q; while (k > 0 && H[k][3] > x) k--; while (k < H.length - 2 && H[k + 1][3] < x) k++; const A = H[k], B = H[k + 1], t = B[3] - A[3] > 1e-7 ? (x - A[3]) / (B[3] - A[3]) : 0; return [lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t), k]; }, M0 = at(d), A = at(d - .012), B = at(d + .012); q = M0[3]; const z = (A[0] + 2 * M0[0] + B[0]) / 4, y = (A[1] + 2 * M0[1] + B[1]) / 4, tz = B[0] - A[0], ty = B[1] - A[1], l = Math.hypot(ty, tz) || 1, end = smooth(TOP.strap.tuck * .5, TOP.strap.tuck * 1.6, Math.min(d, s - d)), off = lerp(-.001, st.hug * .5 + .0010 + .0012 * (1 - Math.abs(c / (nu - 1) * 2 - 1)), end), i = (r * nu + c) * 3;
        rest[i] = xs * side; rest[i + 1] = y - tz / l * off; rest[i + 2] = z + ty / l * off; { const j = (r * nu + c) * 4; if (!body.skinNear(rest[i], rest[i + 1], rest[i + 2], I, W, j)) body.weights(y, side > 0 ? M0[2] : 1 - M0[2], I, W, j); body.offArm(I, W, j, Math.max(shoulderOf(S), clamp((Math.min(d, s - d) - TOP.strap.tuck) / TOP.strap.free))); } X[r * nu + c] = (c / (nu - 1) - .5) * w; Y[r * nu + c] = d; E[r * nu + c] = Math.min(c, nu - 1 - c) / (nu - 1) * w; }
    }
    { let hi = -9; for (let r = 0; r < nv; r++) { const y = rest[(r * nu + (nu >> 1)) * 3 + 1]; if (y > hi) { hi = y; this.top = r; } } } this.surf.setUV1(); this.surf.paint({ X, Y, edge: E, layer: 0 }); this.surf.occ.fill(1);
  }
  /** Лента натянута: вглубь она лежит по коже, а вбок идёт прямо от края лифа к плечу, даже когда лопатка уехала за рукой. */
  taut(M) {
    const { nu, nv, p, top } = this, g = this.body.ix.chest * 12, l = 1 / Math.hypot(M[g], M[g + 1], M[g + 2]), X = M[g] * l, Y = M[g + 1] * l, Z = M[g + 2] * l, q = this.q, mid = nu >> 1; for (let r = 0; r < nv; r++) { const i = (r * nu + mid) * 3; q[r] = p[i] * X + p[i + 1] * Y + p[i + 2] * Z; }
    const a = 2, b = nv - 3; for (let r = a; r <= b; r++) { const up = r <= top, t = up ? (r - a) / Math.max(1, top - a) : (r - top) / Math.max(1, b - top), d = (up ? lerp(q[a], q[top], t) : lerp(q[top], q[b], t)) - q[r]; if (Math.abs(d) < 1e-5) continue; const n = TOP.strap.rise * Math.abs(d), N = this.surf.normal, su = this.surf.mu, k = (r * this.surf.sv * su + mid) * 3, nx = N[k], ny = N[k + 1], nz = N[k + 2]; for (let c = 0; c < nu; c++) { const i = (r * nu + c) * 3; p[i] += X * d + nx * n; p[i + 1] += Y * d + ny * n; p[i + 2] += Z * d + nz * n; } }
  }
  step(M) { if (!this.on) return; skinPoints(this.rest, this.I, this.W, M, this.p, this.nu * this.nv); this.taut(M); this.surf.update(this.p); }
}

/** Рукав: труба вокруг руки, объём и сборка — от puff; отстаёт от руки пружиной. */
export class Sleeve {
  constructor(body, key) {
    const { nu, nv } = TOP.sleeve; this.key = key; this.nu = nu; this.nv = nv; const n = nu * nv; this.surf = new Surface({ nu, nv, su: 2, sv: 2, flip: key === 'R' }); this.rest = new Float32Array(n * 3); this.I = new Uint8Array(n * 4); this.W = new Float32Array(n * 4); this.p = this.surf.points(); this.lag = new Float32Array(nv); this.sink = new Float32Array(nv); this.room = new Float32Array(nv * 2); this.axis = new Float32Array(nv * 3); this.low = new Float32Array(n); this.gap = new Float32Array(n); this.vs = new Float32Array(nv); this.body = body; this.on = false;
    const m = (nu + 1) * nv; this.X = new Float32Array(m); this.Y = new Float32Array(m); this.G = new Float32Array(m); this.E = new Float32Array(m); this.hole = new Float32Array(nu * 16); this.f = new Float32Array(nu); this.g = new Float32Array(nu); this.d = [0, 0, 0]; this.o = new Float32Array(6); this.c0 = new Float32Array(3); this.v0 = new Float32Array(3); this.fresh = true; const r = mulberry32(key === 'L' ? 41 : 97), F = TOP.sleeve.folds; this.jit = Float32Array.from({ length: F + 1 }, () => r() - .5); this.jit[F] = this.jit[0];
  }
  shape(S, st) {
    this.on = hasSleeve(S); if (!this.on) return; const { nu, nv, key, body, rest, I, W, lag, sink, room, low, gap: free, vs, X, Y, G, E, jit } = this, A = body.arms[key], C = TOP.sleeve, F = C.folds, len = A.len, elbow = len * .53, { a, b } = sleeveSpan(S, len, elbow), P = [0, 0, 0], N = [0, 0, 0], aw = [0, 0], puff = S.puff, long = smooth(.45, .95, S.sleeve), span = b - a;
    const rows = nv - 4, seat = 1 - smooth(.02, .30, S.drop), dense = clamp(C.step * rows / (span + .05), .35, 1);   // три строки подгиба у манжеты, две у верхнего края; у проймы ряды чаще
    // спущенный рукав сидит на двух резинках: над верхней и под нижней остаётся оборочка, между ними — большой мягкий объём
    const drop = smooth(.25, 1, S.drop), hd = C.head[0] * drop * Math.min(1, puff * 1.5), ft = C.foot[0] * Math.min(1, puff * 1.4) * smooth(.20, .50, S.sleeve), th = Math.min(.18, hd / span), tf = 1 - Math.min(.18, ft / span), kh = 5 * th, kf = 4 * (1 - tf), Qs = (t) => (dense > .999 ? t : (Math.sqrt(dense * dense + 4 * (1 - dense) * t) - dense) / (2 * (1 - dense))), Qt = (t) => (Qs(t) + kh * smooth(0, 2 * th + .02, t) + kf * smooth(2 * tf - 1.02, 1, t)) / (1 + kh + kf), rowT = (q) => { let x = 0, y = 1; for (let i = 0; i < 18; i++) { const m = (x + y) / 2; if (Qt(m) < q) x = m; else y = m; } return (x + y) / 2; }, bigR = Math.min(lerp(C.puff * (1 + .25 * long), C.big, drop), span * lerp(.42, .50, drop));
    // Столбец начинается на пройме лифа (0..2 точка, 3..5 нормаль ткани, 6 угол), кривой J метров сходит на руку в месте s1 (8..10, ось руки) и дальше идёт по ней до b0.
    const H = this.hole, line = seat > .001 ? body.armhole(key) : null, T = A.t; for (let c = 0; c < nu; c++) {
      const o = c * 16, u = c / nu; let a0 = a, x = 0, y = 0, z = 0, hid = 0; if (line) {
        const k = Math.round(u * line.n) % line.n * 3; x = line.p[k]; y = line.p[k + 1]; z = line.p[k + 2]; body.axis(y, aw); const v = Math.atan2(x - aw[0], z - aw[1]) / TAU, q = body.radius(y, v, true) + st.hug, sl = (body.radius(y - .004, v, true) - body.radius(y + .004, v, true)) / .008, nl = Math.sqrt(1 + sl * sl), sx = Math.sin(v * TAU), cz = Math.cos(v * TAU);
        H[o] = x = sx * q + aw[0]; H[o + 1] = y; H[o + 2] = z = cz * q + aw[1]; H[o + 3] = sx / nl; H[o + 4] = sl / nl; H[o + 5] = cz / nl; H[o + 6] = v; a0 = Math.max(a, (x - A.p[0]) * T[0] + (y - A.p[1]) * T[1] + (z - A.p[2]) * T[2]);
        hid = seat * smooth(b - C.wing[0], b - C.wing[1], a0); a0 = lerp(a, Math.min(a0, b - .003), seat); }   // короткий рукав кончился раньше, чем рука вышла из лифа, — столбец стянут в линию проймы под тканью лифа
      const b0 = b, j = Math.min(C.join, (b0 - a0) * .5), s1 = a0 + j; body.armPoint(key, s1, u, P, N); const J = line ? lerp(j, Math.max(j, Math.hypot(P[0] - x, P[1] - y, P[2] - z)), seat) : j; H[o + 15] = hid; H[o + 7] = J; H[o + 8] = P[0]; H[o + 9] = P[1]; H[o + 10] = P[2]; H[o + 11] = s1; H[o + 12] = b0; H[o + 13] = J + b0 - s1; H[o + 14] = Math.min(1, (b0 - a0) / span);
    }
    for (let r = 0; r < nv; r++) {
      const q = (r - 1) / rows, t = r < 2 ? 0 : r === 2 ? .0022 / span : r > nv - 3 ? 1 : r === nv - 3 ? 1 - .0022 / span : rowT(q), off = [-.0032, -.0012][r] ?? [.0002, -.0014, -.0034][r - nv + 3] ?? 0, inner = r === 0 || r === nv - 1, bt = clamp((t - th) / (tf - th)), bulb = Math.sin(Math.PI * bt) ** .62, bell = smooth(.05, .86, bt) * (1 - smooth(.90, 1, bt)) ** .7, pear = Math.sin(Math.PI * bt ** 1.22) ** .56;
      const vol0 = puff * lerp(lerp(bulb, bell * 1.15, long), pear, drop) * bigR, frill = th > 1e-4 && t < th ? C.head[1] * drop * puff * (1 - t / th) ** .8 : tf < 1 - 1e-4 && t > tf ? C.foot[1] * puff * ((t - tf) / (1 - tf)) ** .8 : 0, near = Math.min(Math.abs(t - th), Math.abs(t - tf)) * span, ends = Math.max(1 - smooth(0, .22, bt), smooth(.80, 1, bt)), sag = lerp(lerp(C.sag[0], .42, long), C.sag[1], drop); vs[r] = t; lag[r] = vol0 / C.puff; sink[r] = vol0 * sag; room[r * 2] = vol0 * lerp(TOP.sway.room[0], TOP.sway.room[1], ends) + st.hug * .5; room[r * 2 + 1] = vol0 * TOP.sway.along;
      for (let c = 0; c < nu; c++) {
        const o = c * 16, u = c / nu, J = H[o + 7], s1 = H[o + 11], b0 = H[o + 12], full = H[o + 14], hid = H[o + 15], sit = seat, l = r === 2 ? .0022 : r === nv - 3 ? H[o + 13] - .0022 : r === nv - 1 ? H[o + 13] - .010 : t * H[o + 13], e = r < 2 ? 0 : Math.min(1, l / J), s = l >= J ? s1 + l - J : lerp(b0 - (H[o + 13] - J) - J, s1, e), vol = vol0 * full, jf = Math.floor(u * F), wave = Math.cos((u * F + jit[jf] * .3) * TAU + jit[2] * 3 + t * 1.2), amp = 1 + .7 * lerp(jit[jf], jit[jf + 1], u * F % 1), slow = Math.cos((u * 5 + jit[3]) * TAU + bt * 1.9) + .6 * Math.cos((u * 3 + jit[5]) * TAU - bt * 2.6);
        body.armPoint(key, Math.max(s, a), u, P, N); const fold = vol * lerp(C.tuck * wave * amp * (.35 + .65 * ends), C.soft * slow * (1 - ends) + C.tuck * .5 * wave * amp * ends, drop) + puff * .0030 * wave * amp * Math.exp(-near / .016) * drop + puff * .0016 * wave * ends * full + frill * (1 + .42 * Math.cos((u * F + .5) * TAU + jit[jf] * 2)), wr = st.crease * 1.1 * (1 - puff) * Math.sin((s - elbow) * 190 + Math.cos(u * TAU + 2.4) * 2.2) * Math.exp(-(((s - elbow) / .045) ** 2)) * (.6 + .4 * Math.cos(u * TAU)), R = st.hug * .8 + off + (inner ? 0 : .0035 * Math.sin(Math.PI * t) + st.loose + fold + wr) + vol, i = (r * nu + c) * 3;
        let x = P[0] + N[0] * R, y = P[1] + N[1] * R - vol * sag, z = P[2] + N[2] * R, on = 0, wy = H[o + 1], wu = H[o + 6], hang = full;
        if (sit > 0 && e < 1) {                  // окат: кривая от проймы к руке; край подогнут и лежит на лифе внахлёст
          const e2 = e * e, e3 = e2 * e, h1 = 3 * e2 - 2 * e3, h0 = 1 - h1, g0 = (e3 - 2 * e2 + e) * J, g1 = (e3 - e2) * J, k = 1 / (Math.hypot(H[o + 8] - H[o], H[o + 9] - H[o + 1], H[o + 10] - H[o + 2]) || 1), up = C.lap[Math.min(r, 2)], D = this.d;
          for (let d = 0; d < 3; d++) D[d] = h0 * (H[o + d] + H[o + 3 + d] * up) + h1 * (H[o + 8 + d] + N[d] * R) + g0 * (H[o + 8 + d] - H[o + d]) * k + g1 * T[d]; D[1] -= h1 * vol * sag; hang *= lerp(1, h1, sit); x = lerp(x, D[0], sit); y = lerp(y, D[1], sit); z = lerp(z, D[2], sit); on = sit * h0; }
        if (sit > 0 && r > 1 && l < C.lie + J) {   // где рукав лежит на лифе, он поднят над ним по нормали и едет вместе с ним
          let gap = 1, v = 0; for (let k = 0; k < 3; k++) { body.axis(y, aw); const dx = x - aw[0], dz = z - aw[1], d = Math.hypot(dx, dz) || 1; v = Math.atan2(dx, dz) / TAU; const sl = (body.radius(y - .004, v, true) - body.radius(y + .004, v, true)) / .008, nl = Math.sqrt(1 + sl * sl); gap = (d - body.radius(y, v, true) - st.hug) / nl; const need = (C.lap[2] - gap) * sit; if (need <= 1e-5 || k === 2) break; x += dx / d * need / nl; z += dz / d * need / nl; y += sl / nl * need; }
          const lie = sit * (1 - smooth(.003, .022, gap)) * (1 - smooth(J, C.lie + J, l)); if (lie > on) { on = lie; wy = y; wu = v; } }
        if (hid > 0) { hang *= 1 - hid; x = lerp(x, H[o] + H[o + 3] * C.lap[0], hid); y = lerp(y, H[o + 1] + H[o + 4] * C.lap[0], hid); z = lerp(z, H[o + 2] + H[o + 5] * C.lap[0], hid); if (hid > on) { on = hid; wy = H[o + 1]; wu = H[o + 6]; } }
        low[r * nu + c] = hang; free[r * nu + c] = Math.max(0, (x - P[0]) * N[0] + (y + hang * sink[r] - P[1]) * N[1] + (z - P[2]) * N[2]); rest[i] = x; rest[i + 1] = y; rest[i + 2] = z; body.armWeights(key, Math.max(0, s), u, I, W, (r * nu + c) * 4, on, wy, wu); G[r * (nu + 1) + c] = puff * Math.max(ends, frill > 0 ? .5 : 0);
      }
    }
    // развёртка: вниз — длина самой ткани по столбцу, поперёк — по строке; складки сглажены, а сборка ужимает узор, как настоящая
    const w1 = nu + 1, f = this.f, g = this.g, D = (i, j) => Math.hypot(rest[i] - rest[j], rest[i + 1] - rest[j + 1], rest[i + 2] - rest[j + 2]), soft = () => { for (let c = 0; c < nu; c++) { let v = 0; for (let k = -4; k <= 4; k++) v += f[(c + k + nu) % nu] * (5 - Math.abs(k)); g[c] = v / 25; } }; let wide = 0;
    for (let r = 1; r < nv - 1; r++) { const o = r * w1; for (let c = 0; c < nu; c++) f[c] = r > 1 ? D((r * nu + c) * 3, ((r - 1) * nu + c) * 3) : 0; soft(); for (let c = 0; c < nu; c++) Y[o + c] = r > 1 ? Y[o - w1 + c] + g[c] : 0; }
    for (let c = 0; c < nu; c++) { const l = Y[(nv - 2) * w1 + c]; Y[c] = .010; Y[(nv - 1) * w1 + c] = l - .010; for (let r = 0; r < nv; r++) E[r * w1 + c] = Math.max(0, Math.min(Y[r * w1 + c], l - Y[r * w1 + c])); }
    for (let r = 0; r < nv; r++) { const o = r * w1; let x = 0; for (let c = 0; c < nu; c++) f[c] = D((r * nu + (c + 1) % nu) * 3, (r * nu + c) * 3); soft(); G[o + nu] = G[o]; Y[o + nu] = Y[o]; E[o + nu] = E[o]; X[o] = 0; for (let c = 0; c < nu; c++) X[o + c + 1] = x += g[c]; wide = Math.max(wide, x); }
    if (puff > .01) for (let r = 0; r < nv; r++) { const o = r * w1, k = lerp(1, wide / X[o + nu], Math.min(1, puff * 1.6)); for (let c = 1; c <= nu; c++) X[o + c] *= k; }
    this.surf.setUV1(null, vs); this.surf.paint({ X, Y, gather: G, edge: E, layer: 0, center: { n: 1, cell: this.gore = this.gore || this.surf.gores(() => 0), of: (k, r, Z) => Z[r * w1 + (nu >> 2)] } }); this.surf.occ.fill(1);
    for (let r = 0; r < nv; r++) for (let c = 0; c < nu; c++) rest[(r * nu + c) * 3 + 1] += low[r * nu + c] * sink[r];   // провис — вниз в мире, а не по руке: его добавит кадр
  }
  step(M, dt) {
    if (!this.on) return; const { nu, nv, p, lag, sink, room, axis: A, low, gap, o, c0, v0 } = this, n = nu * nv, row = nu * 3, half = (nu >> 1) * 3; skinPoints(this.rest, this.I, this.W, M, p, n);
    // пружина: средняя точка рукава → сдвиг объёма против ускорения руки
    const m = (nv >> 1) * nu * 3, W = TOP.sway, w = TAU * W.f, h = Math.min(dt, .04); for (let d = 0; d < 3; d++) { const x = (p[m + d] + p[m + (nu >> 1) * 3 + d]) / 2; if (this.fresh) { c0[d] = x; v0[d] = 0; o[d] = o[d + 3] = 0; } const v = dt > 1e-4 ? clamp((x - c0[d]) / dt, -4, 4) : 0; o[d + 3] += (-w * w * (o[d] + v * W.k) - 2 * W.z * w * o[d + 3]) * h; o[d] = clamp(o[d] + o[d + 3] * h, -.06, .06); c0[d] = x; v0[d] = v; if (!(o[d] === o[d])) o[d] = o[d + 3] = 0; } this.fresh = false;
    for (let r = 0; r < nv; r++) { const a = Math.min(nv - 6, Math.max(2, r - 2)) * row, b = Math.max(4, Math.min(nv - 4, r + 2)) * row, x = p[b] + p[b + half] - p[a] - p[a + half], y = p[b + 1] + p[b + half + 1] - p[a + 1] - p[a + half + 1], z = p[b + 2] + p[b + half + 2] - p[a + 2] - p[a + half + 2], l = 1 / Math.sqrt(x * x + y * y + z * z + 1e-12), q = r * 3; A[q] = x * l; A[q + 1] = y * l; A[q + 2] = z * l; }
    // объём провисает вниз и отстаёт от руки, но не дальше, чем позволяет он сам; с той стороны, куда рука набегает, ткань ложится на неё — у каждого узла свой зазор
    for (let r = 0; r < nv; r++) {
      const k = lag[r], g = sink[r]; if (k < .02 && g < 1e-4) continue; const q = r * 3, ax = A[q], ay = A[q + 1], az = A[q + 2], x = o[0] * k, y = o[1] * k, z = o[2] * k, s = x * ax + y * ay + z * az, d = -g * ay, px = x - ax * s, py = y - ay * s, pz = z - az * s, gx = -ax * d, gy = -g - ay * d, gz = -az * d, sum = Math.hypot(px + gx, py + gy, pz + gz), f = sum > room[r * 2] ? room[r * 2] / sum : 1, e = Math.abs(s + d), h = e > room[r * 2 + 1] ? room[r * 2 + 1] / e : 1;
      const ux = px * f + ax * s * h, uy = py * f + ay * s * h, uz = pz * f + az * s * h, wx = gx * f + ax * d * h, wy = gy * f + ay * d * h, wz = gz * f + az * d * h; let cx = 0, cy = 0, cz = 0; for (let c = 0, i = r * row; c < nu; c++, i += 3) { cx += p[i]; cy += p[i + 1]; cz += p[i + 2]; } cx /= nu; cy /= nu; cz /= nu; const mx = ux + wx, my = uy + wy, mz = uz + wz;
      for (let c = 0, i = r * row; c < nu; c++, i += 3) {
        const j = r * nu + c, t = low[j]; let dx = mx * t, dy = my * t, dz = mz * t, nx = p[i] - cx, ny = p[i + 1] - cy, nz = p[i + 2] - cz; const s = nx * ax + ny * ay + nz * az; nx -= ax * s; ny -= ay * s; nz -= az * s; const l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + 1e-9), near = -(dx * nx + dy * ny + dz * nz) * l;
        if (near > 0) { const x = near / (gap[j] + W.skin), e = near * (1 - 1 / Math.sqrt(Math.sqrt(1 + x * x * x * x))) * l; dx += nx * e; dy += ny * e; dz += nz * e; } p[i] += dx; p[i + 1] += dy; p[i + 2] += dz;
      }
    }
    this.surf.update(p);
  }
}
