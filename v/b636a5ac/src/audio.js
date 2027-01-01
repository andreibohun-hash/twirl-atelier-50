// audio.js — звук и вибрация. Ни одного файла: эффекты и инструменты считаются формулами (в воркере, кадр не страдает), играются готовыми буферами.
//
// createAudio() → audio
//   audio.unlock()                      первое касание (iOS); сам тоже слушает первый тап по окну
//   audio.play(имя, { gain = 1, rate = 1, n = 0 })     n — номер в серии: heart, gem, coin, lace, perfect поднимаются по ладу; rate — высота и темп
//       tap next snip fall pin pop gem lace whoosh stitch perfect sew_on sew_off heart coin unlock camera shutter applause curtain wow gazette pen fold envelope wax letter
//       повороты: ember — сургуч теплеет, n 0..2; crack — лопнул; taut — отрез натянулся до края; stamp — штамп на карточке итога; wake — цвета старого платья проснулись, волна на полторы секунды
//   hush(name, сек) — увести то, что ещё звучит (аплодисменты при уходе с результата)
//   audio.loop(имя) → { set({ gain, rate }), stop() }  rustle machine scissors wind crowd; рождается тихой, громкость даёт set
//       rustle: gain = g.rustle 0..1, чем громче — тем светлее; machine: rate 1 — восемь стежков в секунду
//   audio.music('atelier'|'garden'|'opera'|'ball'|'winter'|null)     плавный переход; тот же id — ничего не происходит
//   audio.mute(b)   audio.set({ sound, music })   audio.duck(k, сек)   audio.ready — звук уже разрешён
// haptic(имя): 'tick' 'snip' 'stitch' 'pop' 'big'; выключатель — haptic.on
import { log, clamp, lerp, mulberry32, TAU } from './util.js';

const SR = 32000;            // Гц: частота всего синтеза; выше 14 кГц у нас ничего нет — звук мягкий
const MIX = {
  sfx: 1, music: .82,        // общие уровни
  room: .16, hall: .30,      // сколько эффекта уходит в комнату; сколько музыки — в зал (умножается на wet места)
  fadeOut: 1.2, fadeIn: .5, breath: .45,   // с: прежняя музыка уходит, новая вступает с первой доли, между ними — вдох: две тональности разом не звучат
  duck: .42,                 // во столько раз музыка тише под важными эффектами
  ahead: .7,                 // с: на сколько вперёд ставим ноты
  knee: .72, top: .93,       // мягкий потолок: до knee линейно, выше top не бывает никогда
  late: 500,                 // мс: контекст или длинный звук не успел — догоняем, если опоздали не больше
};

// ═════════════════════════════ синтез: чистые функции, без WebAudio ═════════════════════════════
const hz = (m) => 440 * 2 ** ((m - 69) / 12), make = (s) => new Float32Array(Math.ceil(s * SR));
/** Фильтр, который не щёлкает при движении частоты (TPT SVF). run(x, f) → { lp, bp, hp }. */
function svf(q = .707) {
  let a = 0, b = 0, F = -1, g = 0, d = 0; const k = 1 / q, s = { lp: 0, bp: 0, hp: 0 };
  s.run = (x, f) => { if (f !== F) { F = f; g = Math.tan(Math.PI * Math.min(f, SR * .46) / SR); d = 1 / (1 + g * (g + k)); } s.hp = (x - (g + k) * a - b) * d; const v = g * s.hp; s.bp = v + a; a = s.bp + v; const u = g * s.bp; s.lp = u + b; b = s.lp + u; return s; };
  return s;
}
/** Мода: затухающая синусоида. t60 — за сколько секунд стихает на 60 дБ, att — мягкость удара, bend — подъезд частоты (доля) в начале. */
function ring(o, t0, f, t60, amp, { att = .0008, ph = 0, bend = 0, bt = .03 } = {}) {
  let i = Math.round(t0 * SR); const n = Math.min(o.length, i + Math.ceil(t60 * 1.2 * SR)), r = 10 ** (-3 / (t60 * SR)), w = TAU * f / SR, A = Math.max(1, att * SR); let c = Math.cos(w) * r, s = Math.sin(w) * r, x = Math.cos(ph) * amp, y = Math.sin(ph) * amp;
  for (let k = 0; i < n; i++, k++) { if (bend && !(k & 15)) { const ww = w * (1 + bend * Math.exp(-k / (bt * SR))); c = Math.cos(ww) * r; s = Math.sin(ww) * r; } o[i] += y * (k < A ? k / A : 1); const X = x * c - y * s; y = x * s + y * c; x = X; }
}
/** Огибающие от доли длины 0..1. */
const hit = (a, p) => (t) => (t < a ? t / a : (1 - (t - a) / (1 - a)) ** p), swell = (c = 1) => (t) => Math.sin(Math.PI * t ** c) ** 2;
/** Шум через полосу. f — Гц или функция доли длины. */
function puff(o, t0, dur, amp, f, q, env, r, kind = 'bp') {
  const n0 = Math.round(t0 * SR), n = Math.min(Math.round(dur * SR), o.length - n0), F = svf(q), mv = typeof f === 'function'; let fr = mv ? f(0) : f;
  for (let i = 0; i < n; i++) { const t = i / n; if (mv && !(i & 31)) fr = f(t); o[n0 + i] += F.run(r() * 2 - 1, fr)[kind] * env(t) * amp; }
}
function filter(o, kind, f, q = .707) { const F = svf(q); for (let i = 0; i < o.length; i++) o[i] = F.run(o[i], f)[kind]; return o; }
const mixIn = (o, x, t0 = 0, a = 1) => { const n = Math.round(t0 * SR); for (let i = 0; i < x.length && n + i < o.length; i++) o[n + i] += x[i] * a; return o; };

/** Взвешенная громкость (фильтры ITU-R BS.1770): самое громкое окно win секунд, дБ. С ней уравниваются все эффекты. */
export function loudness(chs, win = .1, sr = SR) {
  const biq = (b, a) => { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; return (x) => { const y = b[0] * x + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; }; };
  const k1 = Math.tan(Math.PI * 1681.974 / sr), Vh = 10 ** (3.99984 / 20), Vb = Vh ** .4996667, a0 = 1 + k1 / .70717524 + k1 * k1, sh = [[(Vh + Vb * k1 / .70717524 + k1 * k1) / a0, 2 * (k1 * k1 - Vh) / a0, (Vh - Vb * k1 / .70717524 + k1 * k1) / a0], [2 * (k1 * k1 - 1) / a0, (1 - k1 / .70717524 + k1 * k1) / a0]];
  const k2 = Math.tan(Math.PI * 38.13547 / sr), h0 = 1 + k2 / .5003270 + k2 * k2, hp = [[1, -2, 1], [2 * (k2 * k2 - 1) / h0, (1 - k2 / .5003270 + k2 * k2) / h0]];
  const n = chs[0].length, hop = Math.max(1, Math.round(win * sr / 4)), W = [], e = new Float64Array(Math.ceil(n / hop) + 4); for (const c of chs) { const A = biq(...sh), B = biq(...hp); for (let i = 0; i < n; i++) { const y = B(A(c[i])); e[(i / hop) | 0] += y * y; } }
  for (let i = 0; i < Math.ceil(n / hop); i++) W.push((e[i] + (e[i + 1] || 0) + (e[i + 2] || 0) + (e[i + 3] || 0)) / (4 * hop)); const mx = Math.max(...W); return { max: 10 * Math.log10(mx + 1e-12) - .691, blocks: W };
}
const undc = (chs) => { for (const c of chs) { let x1 = 0, y1 = 0; for (let i = 0; i < c.length; i++) { const x = c[i], y = x - x1 + .9965 * y1; x1 = x; y1 = y; c[i] = y; } } return chs; };
/** Довести: постоянная составляющая прочь, края в ноль, громкость к цели, пик не выше top (мягко). */
function finish(chs, loud, { fin = .0012, fout = .02, top = .84, loop = false } = {}) {
  const n = chs[0].length; if (!loop) { undc(chs); const a = Math.max(2, Math.round(fin * SR)), b = Math.min(n >> 1, Math.round(fout * SR)); for (const c of chs) { for (let i = 0; i < a; i++) c[i] *= .5 - .5 * Math.cos(Math.PI * i / a); for (let i = 0; i < b; i++) c[n - 1 - i] *= .5 - .5 * Math.cos(Math.PI * i / b); } }
  const g = 10 ** ((loud - loudness(chs, loop ? .4 : .1).max) / 20); let pk = 0; for (const c of chs) for (let i = 0; i < n; i++) { c[i] *= g; const a = Math.abs(c[i]); if (a > pk) pk = a; }
  if (pk > top) { const kn = top * .6; for (const c of chs) for (let i = 0; i < n; i++) { const a = Math.abs(c[i]); if (a > kn) c[i] = Math.sign(c[i]) * (kn + (top - kn) * Math.tanh((a - kn) / (top - kn))); } }
  return chs;
}
/** Замкнуть петлю: хвост x секунд вливается в начало — шум с равной мощностью, ровный гул (flat) линейно. */
function seam(chs, x = .5, flat = false) { const k = Math.round(x * SR), n = chs[0].length - k; return chs.map((c) => { const o = c.slice(0, n); for (let i = 0; i < k; i++) { const t = i / k; o[i] = flat ? c[i] * t + c[n + i] * (1 - t) : c[i] * Math.sin(t * Math.PI / 2) + c[n + i] * Math.cos(t * Math.PI / 2); } return o; }); }

// ───────────────────────────── инструменты: одна нота — один буфер ─────────────────────────────
/** Щипок: струна Карплуса—Стронга с дробной задержкой. soft 0..1 — подушечка пальца, pos — где щипнули, body — [частота, добротность, доля]. */
function pluck(f0, len, { t60, soft = .5, damp = .35, pos = .22, seed = 1, body = [], thumb = 0 }) {
  const o = make(len), r = mulberry32(seed), P = SR / f0, L = Math.floor(P - damp - .3), D = P - damp - L, ap = (1 - D) / (1 + D), line = new Float32Array(L), g = 10 ** (-3 * P / (t60 * SR));
  const ex = new Float32Array(L), F = svf(.6), cut = lerp(8200, 2300, soft) * clamp((f0 / 220) ** .22, .8, 1.5); for (let j = 0; j < 2; j++) for (let i = 0; i < L; i++) { const x = i / L, tri = x < pos ? x / pos : (1 - x) / (1 - pos); ex[i] = F.run((tri - .5) * 1.5 + (r() - .5) * .8, cut).lp; }
  let m = 0; for (const v of ex) m += v / L; const k = Math.max(1, Math.round(pos * L)); for (let i = 0; i < L; i++) line[i] = ex[i] - m - (ex[(i - k + L) % L] - m) * .85;
  let i = 0, z = 0, ax = 0, ay = 0; for (let n = 0; n < o.length; n++) { const x = line[i], lp = (1 - damp) * x + damp * z; z = x; const y = ap * lp + ax - ap * ay; ax = lp; ay = y; line[i] = y * g; o[n] = x; i = i + 1 === L ? 0 : i + 1; }
  if (body.length) { const dry = o.slice(); for (const [f, q, a] of body) { const B = svf(q); for (let n = 0; n < o.length; n++) o[n] += B.run(dry[n], f).bp * a; } }
  if (thumb) puff(o, 0, .03, thumb, 380, .8, hit(.08, 2.5), r, 'lp'); return o;
}
/** Таблица волны: амплитуды гармоник → один период. */
function table(amps) { const N = 2048, t = new Float32Array(N + 1); amps.forEach((a, k) => { if (a) for (let i = 0; i <= N; i++) t[i] += a * Math.sin(TAU * (k + 1) * i / N); }); return t; }
const read = (t, p) => { const x = p * 2048, i = x | 0; return t[i] + (t[i + 1] - t[i]) * (x - i); };
const hump = (f, c, w) => Math.exp(-((Math.log2(f / c) / w) ** 2));

export const NOTES = {
  /** Фортепиано под войлоком: негармоничность, две струны с биением, двойной спад, глухой молоточек. */
  piano: { lo: 33, hi: 88, step: 4, loud: -20, make(m) {
    const f0 = hz(m), o = make(clamp(5 - (m - 33) * .052, 2, 5)), r = mulberry32(m * 97), B = .00022 * 2 ** ((m - 60) / 15), K = Math.min(24, Math.floor(5600 / f0)), T = 9.5 * (f0 / 110) ** -.6;
    for (let k = 1; k <= K; k++) { const f = k * f0 * Math.sqrt(1 + B * k * k), a = k ** -.7 * Math.exp(-k * f0 / 2300) * (.2 + .8 * Math.abs(Math.sin(Math.PI * k / 7.4))), t = T / (1 + .2 * (k - 1) + f / 2400), c = .5 + r() * .5; ring(o, 0, f * 2 ** (-c / 1200), t, a * .5, { att: .005 }); ring(o, 0, f * 2 ** (c * .8 / 1200), t * .9, a * .4, { att: .005, ph: r() * .5 }); ring(o, 0, f, t * .22, a * .8, { att: .0035 }); }
    puff(o, 0, .06, .10, 360, .7, hit(.05, 3), r, 'lp'); ring(o, 0, 88, .12, .05, { att: .004 }); return [o]; } },
  /** Кларнет: нечётные гармоники, мягкая атака, едва заметное вибрато, воздух в трости. Середина зациклена. */
  clarinet: { lo: 52, hi: 86, step: 3, loud: -21, loop: [.9, 2.3], make(m) {
    const f0 = hz(m), hi = clamp((m - 65) / 20), o = make(2.7), r = mulberry32(m * 131), A = [1, .05 + hi * .16, .52, .06 + hi * .1, .26, .05, .15, .04, .09, .03, .055, .02, .03].map((a, k) => a * Math.exp(-(k + 1) * f0 / 3400) * (1 + .35 * hump((k + 1) * f0, 1500, .5))).slice(0, Math.floor(11000 / f0)), full = table(A), dull = table(A.map((a, k) => a * (k ? .3 / (1 + k * .4) : 1))), N = svf(1.1); let p = 0;
    for (let i = 0; i < o.length; i++) { const t = i / SR, v = Math.sin(TAU * 4.7 * t) * clamp((t - .35) / .6) * .0026; p += f0 * (1 + v - .004 * Math.exp(-t / .03)) / SR; p -= p | 0; const e = 1 - Math.exp(-t / .034), b = 1 - Math.exp(-t / .09); o[i] = (read(dull, p) * (1 - b) + read(full, p) * b) * e * (1 + v * 14) + N.run(r() * 2 - 1, 1900 + f0).bp * (.012 + .05 * Math.exp(-t / .05)) * e; } return [o]; } },
  /** Струнная группа: семь смычков с собственным вибрато, корпус-горбами, медленная атака. Стерео, середина зациклена. */
  strings: { lo: 36, hi: 88, step: 4, loud: -22, loop: [1.1, 3.1], make(m) {
    const f0 = hz(m), L = make(3.6), R = make(3.6), r = mulberry32(m * 177), K = Math.min(40, Math.floor(9000 / f0)), body = (f) => .5 + .7 * hump(f, 290, .5) + .7 * hump(f, 560, .45) + .8 * hump(f, 1050, .5) + .5 * hump(f, 2400, .5), W = table(Array.from({ length: K }, (_, i) => (i + 1) ** -.95 * Math.exp(-(i + 1) * f0 / 2900) * body((i + 1) * f0)));
    for (let v = 0; v < 7; v++) { const c = (r() - .5) * 17, vr = 5 + r() * 1.3, vd = (7 + r() * 6) / 1200 * Math.LN2, vp = r() * 7, ar = .3 + r() * .5, ap = r() * 7, on = r() * .05, at = .11 + r() * .09, pan = (v + .5) / 7, gl = Math.cos(pan * Math.PI / 2), gr = Math.sin(pan * Math.PI / 2), f = f0 * 2 ** (c / 1200); let p = r();
      for (let i = Math.round(on * SR); i < L.length; i++) { const t = i / SR - on; p += f * (1 + vd * Math.sin(TAU * vr * t + vp) * Math.min(1, t / .5)) / SR; p -= p | 0; const x = read(W, p) * (1 - Math.exp(-t / at)) * (1 + .1 * Math.sin(TAU * ar * t + ap)); L[i] += x * gl; R[i] += x * gr; } }
    const a = svf(.8), b = svf(.8); for (let i = 0; i < L.length; i++) { const e = 1 - Math.exp(-i / SR / .12); L[i] += a.run(r() * 2 - 1, 2600).bp * .02 * e; R[i] += b.run(r() * 2 - 1, 2600).bp * .02 * e; } return [L, R]; } },
  /** Пиццикато: короткая струна и деревянный корпус. */
  pizz: { lo: 36, hi: 90, step: 3, loud: -19, make: (m) => [pluck(hz(m), clamp(1.5 - (m - 36) * .017, .5, 1.5), { t60: clamp(1.35 * (hz(m) / 110) ** -.55, .24, 1.6), soft: .5, damp: clamp(.2 + (m - 36) * .006, .2, .46), pos: .21, seed: m * 13, thumb: .10, body: [[285, 4, .4], [455, 4, .55], [830, 3, .5], [1350, 3, .24]] })] },
  /** Арфа: долгая мягкая струна. */
  harp: { lo: 31, hi: 96, step: 3, loud: -20, make: (m) => [pluck(hz(m), clamp(4.4 - (m - 31) * .045, 1.4, 4.4), { t60: clamp(4.6 * (hz(m) / 110) ** -.5, 1, 6), soft: .62, damp: clamp(.10 + (m - 31) * .004, .10, .32), pos: .29, seed: m * 29, thumb: .04, body: [[330, 3, .22], [560, 2.5, .5], [900, 2.5, .4]] })] },
  /** Челеста: стальная пластина над деревянной коробкой — почти чистый тон с быстрым звоном сверху. */
  celesta: { lo: 60, hi: 98, step: 4, loud: -22, make(m) { const f = hz(m), o = make(2.4), r = mulberry32(m * 7), T = clamp(2.3 * (f / 520) ** -.42, .9, 2.8); ring(o, 0, f, T, 1, { att: .003 }); ring(o, 0, f * 1.0016, T * .8, .3, { att: .003 }); ring(o, 0, f * 2.002, T * .34, .11, { att: .002 }); ring(o, 0, f * 4.01, T * .2, .13 * Math.exp(-f / 1500), { att: .001 }); ring(o, 0, f * 6.7, T * .07, .05 * Math.exp(-f / 1100), { att: .001 }); puff(o, 0, .02, .06, 900, .7, hit(.1, 3), r, 'lp'); return [o]; } },
  /** Колокольчики: чище и дольше челесты, с медленным биением. */
  bells: { lo: 64, hi: 98, step: 4, loud: -23, make(m) { const f = hz(m), o = make(3.6), T = clamp(3.6 * (f / 700) ** -.35, 1.8, 4); ring(o, 0, f, T, 1, { att: .004 }); ring(o, 0, f * 1.0022, T * .9, .55, { att: .004, ph: 1 }); ring(o, 0, f * 2.756, T * .3, .15 * Math.exp(-f / 1700), { att: .002 }); ring(o, 0, f * 5.404, T * .12, .06 * Math.exp(-f / 1200), { att: .001 }); ring(o, 0, f * .5, T * .5, .1, { att: .01 }); return [o]; } },
};
const DUR = { piano: 0, clarinet: .16, strings: .42, pizz: 0, harp: 0, celesta: 0, bells: 0 };   // хвост после снятия ноты; 0 — звенит сама
export const pitches = (inst) => { const d = NOTES[inst], a = []; for (let m = d.lo; m <= d.hi; m += d.step) a.push(m); return a; };
/** Нота инструмента, выровненная по громкости: { ch: [Float32Array…], loop }. */
export function note(inst, m) { const d = NOTES[inst], ch = finish(d.make(m), d.loud, { fin: .001, fout: d.loop ? .01 : .25, top: .8 }); if (d.loop) { const [a, b] = d.loop.map((x) => Math.round(x * SR)), k = Math.round(.3 * SR); for (const c of ch) for (let i = 0; i < k; i++) { const t = i / k * Math.PI / 2; c[b - k + i] = c[b - k + i] * Math.cos(t) + c[a - k + i] * Math.sin(t); } } return { ch, loop: d.loop || null }; }

// ───────────────────────────── эффекты ─────────────────────────────
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24], step5 = (n) => PENTA[clamp(n | 0, 0, PENTA.length - 1)];   // ступени лада для серий: фальшивых нот не бывает
/** Брусок маримбы: тёплый деревянный тон для кнопок и сердечек. */
function bar(o, t0, f, t60, a) { ring(o, t0, f, t60, a, { att: .004 }); ring(o, t0, f * 3.93, t60 * .22, a * .16, { att: .002 }); ring(o, t0, f * 9.2, t60 * .06, a * .04); }
function chime(o, t0, f, t60, a) { ring(o, t0, f, t60, a, { att: .003 }); ring(o, t0, f * 1.0018, t60 * .8, a * .4, { att: .003 }); ring(o, t0, f * 2.756, t60 * .26, a * .10 * Math.exp(-f / 1600), { att: .001 }); ring(o, t0, f * 4.02, t60 * .16, a * .06 * Math.exp(-f / 1400), { att: .001 }); }
/** Одна пара ладоней: два-три близких хлопка шума в своей полосе. */
function clap(o, t0, a, f, q, r) { const e = [1, .55, .3]; for (let j = 0; j < 3; j++) puff(o, t0 + j * (.004 + r() * .004), .012 + r() * .014, a * e[j], f * (1 + (r() - .5) * .2), q, hit(.05, 3.4), r); }

/** Зал хлопает: n пар ладоней, у каждой свой темп, тембр и место. Вступают за on секунд, расходятся с off[0] в течение off[1]. */
function palms(L, R, r, n, on = .55, off = [2.5, 1.9]) { const T = make(.09); for (let p = 0; p < n; p++) { const per = 1 / (3.4 + r() * 1.9), f = 780 + r() ** 1.3 * 1500, q = .9 + r() * 1.3, pan = r(), far = r(), t0 = r() * on, t1 = off[0] + r() * off[1], a = (.5 + r() * .5) * (1 - far * .55), gl = Math.cos(pan * Math.PI / 2), gr = Math.sin(pan * Math.PI / 2); for (let t = t0; t < t1; t += per * (1 + (r() - .5) * .16)) { T.fill(0); clap(T, .001, 1, f * (1 + (r() - .5) * .12), q, r); if (far > .5) filter(T, 'lp', 2600); const g = a * (.7 + r() * .3) * Math.min(1, (t - t0 + .25) * 1.6) * clamp((t1 - t) * 1.4 + .15), d = Math.round(far * 9) + 1; mixIn(L, T, t, g * gl); mixIn(R, T, t + (pan - .5) * .0006 + d / SR, g * gr); mixIn(pan > .5 ? L : R, T, t + .019 + far * .02, g * .16); } } }
/** Затвор: зеркало или шторка хлопает в маленьком корпусе. */
function slap(o, t, a, f, r) { puff(o, t, .02, a, f, .9, hit(.06, 2.8), r); puff(o, t, .05, a * .5, 420, .7, hit(.08, 2.6), r, 'lp'); for (const [q, d, b] of [[840, .035, .2], [1630, .028, .16], [2740, .018, .08]]) ring(o, t, q * f / 1700, d, a * b, { ph: r() }); }

/** Хруст бумаги: n коротких щелчков за dur секунд, высота — между lo и hi. */
const crackle = (o, r) => (t0, dur, n, amp, lo, hi) => { for (let i = 0; i < n; i++) { const t = t0 + dur * (i + r()) / n, d = .006 + r() * .02; puff(o, t, d, amp * (.35 + r() * .65), lo * (hi / lo) ** r(), .9 + r(), hit(.12, 2.2), r); } };

/** v — сколько вариантов, loud — громкость, дБ (окно 0,1 с), gap — мс, чаще не играет, max — голосов сразу, duck — музыка уступает, wet — доля комнаты, key — высота растёт с n. */
export const SFX = {
  tap:     { v: 4, loud: -25, gap: 25, max: 3, make(r) { const o = make(.1), k = .94 + r() * .12; puff(o, 0, .03, .5, 1300 + r() * 500, .8, hit(.08, 3), r); ring(o, .001, 215 * k, .07, .34, { att: .002 }); ring(o, .001, 560 * k, .055, .42, { att: .0014 }); ring(o, .001, 1130 * k, .03, .14, { att: .001 }); return [o]; } },
  next:    { v: 2, loud: -20, gap: 80, max: 2, wet: 1.4, make(r) { const o = make(.8); puff(o, 0, .16, .10, (t) => 700 + 1500 * t, .8, swell(.6), r); bar(o, .012, hz(67), .42, .5); bar(o, .095, hz(72), .6, .56); return [o]; } },
  /** Ножницы: лезвия съезжаются с шорохом, волокна хрустят, в конце — мягкий смык металла. */
  snip:    { v: 7, loud: -19, gap: 40, max: 4, make(r) {
    const o = make(.25), k = .92 + r() * .16, d = .062 + r() * .018; let g = 0; const F = svf(1.3), C = svf(.9);
    for (let i = 0; i < d * SR; i++) { const t = i / (d * SR); if (r() < .02 + .03 * t) g = .5 + r() * .5; g *= .988; const x = r() * 2 - 1; o[i] += (F.run(x, (2100 + 2300 * t) * k).bp * (.18 + g * .5) * t ** 1.4 * .5 + C.run(x * g, 1050 * k).bp * t * .5); }
    for (const [f, t, a] of [[1290, .075, .26], [2150, .06, .20], [3370, .045, .12], [4720, .03, .06]]) ring(o, d, f * k * (1 + (r() - .5) * .03), t, a, { att: .0009, ph: r() }); puff(o, d - .002, .03, .5, 1700 * k, .9, hit(.06, 3), r); ring(o, d, 158 * k, .07, .34, { att: .003 }); puff(o, d + .008, .1, .1, 900, .7, hit(.1, 2), r, 'lp'); return [o]; } },
  fall:    { v: 3, loud: -23, gap: 60, max: 2, make(r) { const o = make(.55), F = 1 + r() * .2; puff(o, 0, .34, .4, (t) => (500 + 900 * Math.sin(Math.PI * t)) * F, .8, swell(.8), r); for (let i = 0; i < 4; i++) puff(o, .04 + i * .06 + r() * .02, .05, .22, 1400 * F, 1, swell(), r); puff(o, .26, .16, .5, 300, .7, hit(.12, 2.4), r, 'lp'); ring(o, .27, 96 * F, .16, .3, { att: .008 }); return [o]; } },
  /** Булавка: крошечный мягкий «дзинь» и один отскок. */
  pin:     { v: 5, loud: -27, gap: 30, max: 4, wet: 1.3, make(r) { const o = make(.42), k = .94 + r() * .12, z = (t, a) => { ring(o, t, 1910 * k, .22, a * .5, { att: .0012 }); ring(o, t, 3140 * k, .13, a * .26, { att: .001, ph: 1 }); ring(o, t, 4680 * k, .07, a * .10, { att: .001 }); puff(o, t, .01, a * .3, 2600, 1, hit(.1, 3), r); }; z(.001, 1); z(.082 + r() * .03, .34); z(.15 + r() * .03, .12); ring(o, 0, 300, .04, .16, { att: .002 }); return [o]; } },
  pop:     { v: 4, loud: -21, gap: 40, max: 3, make(r) { const o = make(.2), k = .95 + r() * .1; ring(o, 0, 640 * k, .13, .8, { att: .004, bend: -.42, bt: .02 }); ring(o, .004, 1290 * k, .05, .16, { att: .002, bend: -.3, bt: .014 }); puff(o, 0, .016, .16, 1500, .8, hit(.1, 3), r); return [o]; } },
  gem:     { v: 1, loud: -21, gap: 60, max: 4, wet: 1.8, key: step5, make(r) { const o = make(1.3); chime(o, .002, hz(76), .95, .5); chime(o, .07, hz(83), .8, .3); chime(o, .15, hz(88), .6, .14); puff(o, 0, .3, .02, 5200, .9, swell(.5), r); return [o]; } },
  /** Кружево: шорох нитей с петельками и тихая струна, которая поднимается вместе с пальцем. */
  lace:    { v: 4, loud: -26, gap: 45, max: 5, wet: 1.5, key: step5, make(r) { const o = make(.7); for (let i = 0; i < 6; i++) { const t = i * .017 + r() * .006; puff(o, t, .012, .3 + .1 * i / 6, 1500 + i * 260 + r() * 300, 1.4, hit(.2, 2), r); } puff(o, 0, .14, .14, (t) => 1200 + 1800 * t, .7, swell(.8), r); mixIn(o, pluck(hz(67), .65, { t60: 1, soft: .8, damp: .4, pos: .35, seed: 5 }), .01, .42); return [o]; } },
  whoosh:  { v: 4, loud: -21, gap: 90, max: 3, make(r) { const o = make(.62), k = .85 + r() * .3, w = 13 + r() * 5, p = r() * 6; const e = swell(.72); puff(o, 0, .6, .7, (t) => (260 + 1150 * Math.sin(Math.PI * t ** .8)) * k, .75, (t) => e(t) * (1 + .4 * Math.sin(w * t * 3.6 + p)), r); puff(o, .05, .46, .16, (t) => 2300 * k + 1500 * t, .9, (t) => e(t) * (.6 + .4 * Math.sin(w * t * 5 + p)), r); return [o]; } },
  /** Стежок: игла проходит ткань — глухой толчок, щелчок челнока, выдох ткани. Много раз в секунду, поэтому короткий и низкий. */
  stitch:  { v: 7, loud: -23, gap: 28, max: 5, make(r) { const o = make(.13), k = .95 + r() * .1; ring(o, 0, 148 * k, .055, .5, { att: .0025, bend: .5, bt: .008 }); ring(o, .0015, 455 * k, .05, .5, { att: .0014, bend: .16, bt: .01 }); for (const [f, t, a] of [[830, .034, .34], [1370, .026, .2], [2240, .016, .09]]) ring(o, .005 + r() * .002, f * k * (.98 + r() * .04), t, a, { ph: r() }); puff(o, .001, .05, .42, 980 * k, .8, hit(.1, 2.4), r); puff(o, .03, .06, .12, 1700 * k, .8, hit(.25, 2), r); return [o]; } },
  perfect: { v: 1, loud: -20, gap: 90, max: 3, wet: 1.8, key: step5, make() { const o = make(1.2); bar(o, 0, hz(72), .5, .34); chime(o, 0, hz(72), .8, .24); chime(o, .085, hz(79), 1, .42); return [o]; } },
  /** Машинка набирает и сбрасывает обороты: гул с призвуками в середине и щелчок педали. */
  sew_on:  { v: 2, loud: -26, gap: 100, max: 1, make(r) { const o = make(.42), F = svf(1.1), W = table([.30, .34, .30, .26, .34, .42, .34, .22, .16, .20, .15, .10, .07, .05, .03]); let p = 0; for (let i = 0; i < o.length; i++) { const t = i / o.length, f = lerp(62, 118, t ** .7); p += f / SR; p -= p | 0; o[i] = (read(W, p) * .42 + F.run(r() * 2 - 1, 700 + 700 * t).bp * .24) * Math.min(1, t * 5) * (1 - t) ** .6; } puff(o, 0, .02, .5, 1100, 1, hit(.1, 3), r); ring(o, 0, 480, .05, .3, { att: .002 }); return [o]; } },
  sew_off: { v: 2, loud: -26, gap: 100, max: 1, make(r) { const o = make(.46), F = svf(1.1), W = table([.30, .34, .30, .26, .34, .42, .34, .22, .16, .20, .15, .10, .07, .05, .03]); let p = 0; for (let i = 0; i < o.length; i++) { const t = i / o.length, f = lerp(118, 40, t ** .6); p += f / SR; p -= p | 0; o[i] = (read(W, p) * .42 + F.run(r() * 2 - 1, 700 + 700 * (1 - t)).bp * .24) * Math.min(1, t * 24) * (1 - t) ** 1.4; } puff(o, .3, .02, .45, 900, 1, hit(.1, 3), r); ring(o, .3, 420, .07, .34, { att: .002 }); return [o]; } },
  /** Сердечко: тёплый аккорд, каждое следующее — выше по трезвучию фа мажора. */
  heart:   { v: 1, loud: -18, gap: 90, max: 3, wet: 1.6, duck: .5, key: (n) => [0, 4, 7, 12][clamp(n | 0, 0, 3)], make() { const o = make(1.3); ring(o, 0, hz(65), .12, .4, { att: .004, bend: -.35, bt: .02 }); bar(o, .01, hz(65), .8, .44); bar(o, .014, hz(72), .75, .36); chime(o, .05, hz(77), .95, .26); ring(o, 0, hz(53), .5, .2, { att: .012 }); return [o]; } },
  coin:    { v: 4, loud: -25, gap: 35, max: 4, wet: 1.2, key: (n) => step5(n) * .5, make(r) { const o = make(.5), k = .97 + r() * .06; for (const [f, t, a] of [[1180, .28, .5], [1770, .2, .3], [2890, .11, .15], [4100, .06, .06]]) { ring(o, 0, f * k, t, a, { att: .0012, ph: r() }); ring(o, .048, f * k * 1.122, t * 1.1, a * .55, { att: .0012 }); } ring(o, 0, 340, .05, .22, { att: .002 }); return [o]; } },
  unlock:  { v: 1, loud: -19, gap: 200, max: 1, wet: 1.7, duck: .4, make(r) { const o = make(1.7); puff(o, 0, .014, .4, 1500, 1.2, hit(.1, 3), r); ring(o, 0, 520, .05, .3); puff(o, .07, .02, .5, 1000, 1, hit(.1, 3), r); ring(o, .07, 260, .08, .4, { att: .002 }); [65, 69, 72, 77, 81].forEach((m, i) => mixIn(o, pluck(hz(m), 1.2, { t60: 1.8, soft: .7, damp: .34, pos: .33, seed: m }), .13 + i * .07, .42)); chime(o, .5, hz(84), .9, .1); return [o]; } },
  /** Газета: шуршит в полёте, шлёпается сложенной (0,36 с), с хрустом раскрывается и хлопает низом о стол (0,61 с). Времена — UI.gazette в ui.js. */
  gazette: { v: 2, loud: -19, gap: 400, max: 1, wet: 1.2, duck: .7, make(r) {
    const o = make(1.05), crisp = crackle(o, r);
    puff(o, 0, .40, .34, (t) => 620 + 1500 * Math.sin(Math.PI * t ** .8), .7, (t) => swell(.85)(t) * (1 + .35 * Math.sin(t * 34)), r); crisp(.03, .32, 26, .16, 1500, 4200);
    puff(o, .358, .07, .52, 520, .7, hit(.05, 2.6), r, 'lp'); ring(o, .358, 104, .12, .28, { att: .004, bend: .3, bt: .02 }); puff(o, .36, .035, .24, 1700, .8, hit(.06, 2.8), r);
    puff(o, .38, .23, .20, (t) => 900 + 1700 * t, .7, (t) => t ** 1.4, r); crisp(.385, .21, 22, .22, 1300, 3900);
    puff(o, .608, .018, 1.1, 2100, .7, hit(.05, 2.4), r); puff(o, .608, .06, 1.25, 940, .7, hit(.04, 2.8), r); puff(o, .609, .12, .85, 330, .7, hit(.05, 2.4), r, 'lp'); ring(o, .608, 128, .11, .46, { att: .003, bend: .4, bt: .015 }); puff(o, .63, .2, .10, 2100, .7, hit(.05, 2.6), r); crisp(.65, .22, 9, .07, 1500, 3200); return [o]; } },
  /** Перо по бумаге: нажим сверху вниз и точка. Времена — штрихи восклицания в ui.js (0 и 0,27 с). */
  pen:     { v: 2, loud: -27, gap: 200, max: 1, wet: .8, make(r) { const o = make(.42), k = .94 + r() * .12, F = svf(1.1), G = svf(1.6); let g = .6; for (let i = 0; i < .2 * SR; i++) { const t = i / (.2 * SR); if (r() < .012) g = .45 + r() * .75; g += (.6 - g) * .002; const x = r() * 2 - 1; o[i] += (F.run(x, (1500 + 900 * t) * k).bp * .5 + G.run(x * g, 3300 * k).bp * .3) * g * Math.min(1, t * 14) * (1 - t) ** .5; } puff(o, .27, .045, .55, 1250 * k, .9, hit(.08, 2.4), r); ring(o, .27, 420 * k, .035, .2, { att: .002 }); return [o]; } },
  /** Полоса складывается или раскрывается: шелест растёт, низ мягко ложится (0,28 с). */
  fold:    { v: 2, loud: -25, gap: 120, max: 2, wet: .9, make(r) { const o = make(.5), k = .94 + r() * .12; puff(o, 0, .29, .34, (t) => (760 + 1300 * t) * k, .7, (t) => swell(1.3)(t) * (1 + .3 * Math.sin(t * 27)), r); crackle(o, r)(.02, .25, 13, .15, 1400, 3600); puff(o, .28, .06, .55, 480 * k, .7, hit(.05, 2.6), r, 'lp'); puff(o, .28, .03, .26, 1500 * k, .8, hit(.06, 2.8), r); return [o]; } },
  /** Конверт влетел на стол: быстро скользит, затихает, плотная бумага мягко стукает (0,22 с). */
  envelope: { v: 3, loud: -25, gap: 40, max: 3, wet: .9, make(r) { const o = make(.46), k = .92 + r() * .16; puff(o, 0, .36, .42, (t) => (1450 - 750 * t) * k, .8, (t) => Math.min(1, t * 14) * (1 - t) ** 2, r); puff(o, 0, .28, .13, (t) => (3300 - 1500 * t) * k, 1.1, (t) => Math.min(1, t * 18) * (1 - t) ** 2.4, r); puff(o, .22, .05, .42, 430 * k, .7, hit(.05, 2.6), r, 'lp'); ring(o, .22, 158 * k, .06, .16, { att: .003, bend: .25, bt: .02 }); return [o]; } },
  /** Сургуч: сухой треск в два щелчка, крошки по бумаге, и письмо выходит из конверта (0,11…0,36 с). Времена — UI.morning в ui.js. */
  wax:     { v: 3, loud: -21, gap: 200, max: 1, wet: .9, duck: .8, make(r) { const o = make(.6), k = .94 + r() * .12; puff(o, 0, .012, 1, 2500 * k, 1.1, hit(.06, 2.6), r); ring(o, 0, 930 * k, .024, .5, { att: .0008 }); ring(o, 0, 1730 * k, .015, .26, { att: .0008 }); ring(o, 0, 188, .055, .42, { att: .002, bend: .4, bt: .012 }); puff(o, .026, .009, .6, 3000 * k, 1.3, hit(.06, 2.6), r); ring(o, .026, 1240 * k, .02, .3, { att: .0008 }); for (let i = 0; i < 7; i++) puff(o, .06 + r() * .19, .004 + r() * .004, .08 + r() * .12, 2600 + r() * 1800, 1.8, hit(.1, 2.4), r); puff(o, .11, .25, .24, (t) => (850 + 1300 * t) * k, .8, swell(.85), r); puff(o, .35, .045, .2, 760 * k, .8, hit(.06, 2.6), r); return [o]; } },
  /** Письмо раскрывается: шелест и два сгиба, один за другим (0,21 и 0,32 с). */
  letter:  { v: 2, loud: -24, gap: 200, max: 1, wet: 1, make(r) { const o = make(.62), k = .95 + r() * .1, cr = crackle(o, r); puff(o, .02, .30, .22, (t) => (900 + 1100 * t) * k, .7, swell(1.1), r); cr(.03, .28, 11, .13, 1500, 3600); for (const [t, a, f] of [[.21, 1, 1], [.32, .72, 1.14]]) { puff(o, t, .02, .62 * a, 1650 * f * k, .8, hit(.06, 2.6), r); puff(o, t, .055, .7 * a, 640 * f * k, .7, hit(.05, 2.6), r); puff(o, t, .07, .4 * a, 280, .7, hit(.05, 2.4), r, 'lp'); } cr(.35, .16, 5, .05, 1400, 2800); return [o]; } },
  // ── повороты заказов ──
  /** Сургуч теплеет: вздох без удара и пара крошечных потрескиваний. Звучит под пальцем, поэтому тихо; n 0..2 — ля, до, фа: трезвучие ателье. */
  ember:   { v: 1, loud: -27, gap: 220, max: 2, wet: 1.4, key: (n) => [0, 3, 8][clamp(n | 0, 0, 2)], make(r) { const o = make(1.15); ring(o, 0, hz(69), .9, .5, { att: .10 }); ring(o, .01, hz(76), .75, .26, { att: .13 }); ring(o, .02, hz(81), .6, .16, { att: .15 }); ring(o, .03, hz(88), .4, .05, { att: .16 }); puff(o, 0, .6, .22, (t) => 420 + 620 * t, .7, swell(.7), r, 'lp'); for (let i = 0; i < 4; i++) puff(o, .05 + i * .07 + r() * .05, .004 + r() * .003, .16 + r() * .12, 2300 + r() * 1300, 1.7, hit(.1, 2.4), r); return [o]; } },
  /** Печать лопнула: звонче и суше, чем на письме, половинки разлетаются, крошки сыплются по бумаге. Мелодии нет — её несёт камешек. */
  crack:   { v: 3, loud: -20, gap: 120, max: 2, wet: 1.2, duck: .8, make(r) { const o = make(.7), k = .95 + r() * .1; puff(o, 0, .010, 1.1, 2700 * k, 1, hit(.05, 2.6), r); ring(o, 0, 1180 * k, .03, .5, { att: .0007 }); ring(o, 0, 2140 * k, .02, .28, { att: .0007 }); ring(o, 0, 214, .07, .5, { att: .002, bend: .5, bt: .012 }); for (const [t, a, f] of [[.021, .7, 1.1], [.048, .42, 1.3]]) { puff(o, t, .007, a, 2700 * k * f, 1.2, hit(.06, 2.6), r); ring(o, t, 1320 * k * f, .018, a * .4, { att: .0007 }); } puff(o, .02, .22, .16, (t) => (1400 + 1500 * t) * k, .8, swell(.6), r); for (let i = 0; i < 12; i++) { const u = r() ** 1.3; puff(o, .1 + .36 * u, .004 + r() * .005, .17 * (1 - .6 * u) * (.5 + r() * .7), 2200 + r() * 2000, 1.9, hit(.1, 2.4), r); } return [o]; } },
  /** Отрез натянулся: полотно хлопнуло, нитки скрипнули, под ними глухая струна. */
  taut:    { v: 3, loud: -22, gap: 260, max: 1, make(r) { const o = make(.52), k = .94 + r() * .12; puff(o, 0, .07, .5, (t) => (500 + 1500 * t) * k, .8, (t) => t ** 1.6, r); puff(o, .066, .03, .9, 1250 * k, .8, hit(.05, 2.6), r); puff(o, .066, .09, .7, 380 * k, .7, hit(.05, 2.4), r, 'lp'); ring(o, .067, 540 * k, .07, .3, { att: .0015, bend: .3, bt: .02 }); for (const [m, a] of [[65, .5], [53, .5], [41, .3]]) mixIn(o, pluck(hz(m) * k, .42, { t60: .28, soft: .85, damp: .6, pos: .3, seed: m }), .068, a); crackle(o, r)(.09, .2, 9, .12, 900, 2100); return [o]; } },
  /** Штамп: деревянная ручка, резина шлёпает по бумаге, краска чмокает, отпуская (0,13 с). */
  stamp:   { v: 2, loud: -18, gap: 200, max: 1, wet: 1.1, duck: .7, make(r) { const o = make(.5), k = .96 + r() * .08; puff(o, 0, .03, 1.2, 860 * k, .8, hit(.05, 2.6), r); puff(o, 0, .09, .9, 340 * k, .7, hit(.04, 2.4), r, 'lp'); ring(o, 0, 122 * k, .13, .66, { att: .002, bend: .5, bt: .018 }); ring(o, 0, 415 * k, .07, .5, { att: .0012, bend: .12 }); ring(o, .001, 690 * k, .045, .36, { att: .001 }); ring(o, .002, 1240 * k, .022, .16, { att: .001 }); puff(o, .13, .05, .26, (t) => (600 + 1700 * t) * k, 1.6, hit(.55, 1.6), r); puff(o, .178, .012, .16, 2100 * k, 1.4, hit(.1, 2.4), r); return [o]; } },
  /** Цвета проснулись: пока волна идёт по платью (полторы секунды), арфа взбегает, воздух светлеет, в конце — тихий свет. */
  wake:    { v: 1, loud: -20, gap: 600, max: 1, wet: 1.9, duck: .5, long: true, make(r) { const L = make(3), R = make(3), up = [53, 57, 60, 62, 65, 67, 69, 72, 74, 77, 79, 81, 84]; up.forEach((m, i) => { const p = i / (up.length - 1), t = 1.36 * p ** .86, x = pluck(hz(m), 1.5, { t60: 2 - p * .7, soft: .75, damp: .32, pos: .35, seed: m * 5 }), a = .34 + .16 * Math.sin(Math.PI * p); mixIn(L, x, t, a * (1 - p * .5)); mixIn(R, x, t + .0004, a * (.5 + p * .5)); }); for (const c of [L, R]) puff(c, 0, 1.75, .2, (t) => 500 + 3300 * t * t, .8, swell(1.4), r); chime(L, 1.42, hz(89), 1.2, .12); chime(R, 1.45, hz(84), 1.3, .16); return [L, R]; } },
  /** Снимок: зеркало, шторка, мягкая вспышка и перемотка плёнки. */
  camera:  { v: 2, loud: -17, gap: 200, max: 1, wet: 1.3, duck: .7, make(r) { const o = make(.85); slap(o, .002, .5, 1900, r); slap(o, .075, .9, 1500, r); ring(o, .075, 132, .09, .3, { att: .003 }); ring(o, .076, 520, .05, .34, { att: .0015 }); puff(o, .08, .42, .13, (t) => 2600 - 1700 * t, .7, hit(.08, 2.6), r); for (let i = 0; i < 13; i++) { const t = .27 + i * .0185; puff(o, t, .008, .13 * (1 - i / 17), 1350, 1.4, hit(.1, 2.4), r); ring(o, t, 510, .012, .05); } return [o]; } },
  /** Аплодисменты: тридцать пар ладоней, у каждой свой темп, тембр и место в зале. */
  applause: { v: 1, loud: -19, gap: 5000, max: 1, wet: 2.2, duck: .8, long: true, make(r) { const L = make(4.8), R = make(4.8); palms(L, R, r, 30); const w = [svf(.7), svf(.7)]; for (let i = 0; i < L.length; i++) { const e = swell(.8)(i / L.length); L[i] += w[0].run(r() * 2 - 1, 700).lp * .03 * e; R[i] += w[1].run(r() * 2 - 1, 700).lp * .03 * e; } return [L, R]; } },
  /** Занавес: тяжёлый бархат едет по штанге, кольца постукивают. */
  curtain: { v: 2, loud: -21, gap: 200, max: 2, make(r) { const o = make(.95), e = swell(.75); puff(o, 0, .9, .9, (t) => 190 + 520 * Math.sin(Math.PI * t ** .8), .7, (t) => e(t) * (1 + .25 * Math.sin(t * 40)), r); puff(o, .03, .8, .12, 1500, .7, (t) => e(t) * (.7 + .3 * Math.sin(t * 63)), r); for (let i = 0; i < 15; i++) { const t = .05 + .74 * (i / 15) ** .85 + r() * .012, a = .05 * Math.sin(Math.PI * (i + 1) / 16); for (const [f, d] of [[1380, .05], [2270, .035]]) ring(o, t, f * (.94 + r() * .12), d, a, { ph: r() }); } puff(o, .74, .16, .3, 260, .7, hit(.2, 2), r, 'lp'); return [o]; } },
  /** «Ах!»: арфа взлетает, под ней раскрывается мягкий аккорд. */
  wow:     { v: 1, loud: -18, gap: 400, max: 1, wet: 2, duck: .6, long: true, make(r) { const L = make(2.6), R = make(2.6); [53, 60, 65, 69, 72, 74, 77, 81, 84, 89].forEach((m, i) => { const x = pluck(hz(m), 1.6, { t60: 2.4, soft: .72, damp: .32, pos: .35, seed: m * 3 }), p = i / 9, t = i * .038; mixIn(L, x, t, .4 * (1 - p * .5)); mixIn(R, x, t + .0004, .4 * (.5 + p * .5)); }); [53, 60, 69, 72, 77].forEach((m, j) => { const f = hz(m), W = table(Array.from({ length: Math.min(16, Math.floor(4200 / f)) }, (_, k) => (k + 1) ** -1.3 * (.4 + 1.1 * hump((k + 1) * f, 720, .45) + .7 * hump((k + 1) * f, 1150, .35)))); for (let v = 0; v < 3; v++) { let p = r(); const c = f * 2 ** ((r() - .5) * 14 / 1200), vp = r() * 6, pan = (j + v / 3) / 5; for (let i = 0; i < L.length; i++) { const t = i / SR; p += c * (1 + .0034 * Math.sin(TAU * 5.1 * t + vp)) / SR; p -= p | 0; const e = clamp(t / .5) ** 1.5 * clamp((2.5 - t) / 1.5) ** 1.6 * .05, x = read(W, p) * e; L[i] += x * (1 - pan); R[i] += x * pan; } } }); return [L, R]; } },
  /** Затворы фотографов: россыпь двойных щелчков из зала, густо в начале; один держит кнопку — три кадра подряд. */
  shutter: { v: 3, loud: -21, gap: 120, max: 3, wet: 1.7, make(r) {
    const L = make(1.5), R = make(1.5), T = make(.1), one = (t, far, pan) => { const k = .8 + r() * .5, g = 1 - .7 * far; T.fill(0); slap(T, .001, .5, 1900 * k, r); slap(T, .026 + r() * .03, .8, 1500 * k, r); if (far > .4) filter(T, 'lp', 4200 - 2200 * far); mixIn(L, T, t, g * Math.cos(pan * Math.PI / 2)); mixIn(R, T, t + far * .0004, g * Math.sin(pan * Math.PI / 2)); };
    for (let i = 0; i < 12; i++) one(1.08 * ((i + r() * .8) / 12) ** 1.5, r(), r()); const t0 = .14 + r() * .25, pan = .2 + r() * .6; for (let j = 0; j < 3; j++) one(t0 + j * .118, .12, pan); return [L, R]; } },
};
/** Петли: seam секунд в конце вливаются в начало. */
export const LOOPS = {
  /** Шёлк о шёлк: тысячи коротких зёрен шума, взмахи неровные — не дождь и не помехи. */
  rustle:  { loud: -20, seam: .6, make(r) { const n = 5.2, L = make(n), R = make(n); for (let k = 0; k < n * 30; k++) { const d = .05 + r() * .15, t = r() * (n - d), f = 900 * 2 ** (r() * 2.3), a = (.25 + r() ** 2) * (1.15 - f / 6000), up = r() < .5 ? .7 : 1.4, p = r(), s = Math.round(t * SR), m = Math.round(d * SR), F = svf(.7 + r() * .7), gl = Math.cos(p * Math.PI / 2) * a, gr = Math.sin(p * Math.PI / 2) * a; let c = 0; for (let i = 0; i < m; i++) { const u = i / m, e = Math.sin(Math.PI * u ** .7) ** 2; if (r() < .01) c = r(); c *= .994; const x = F.run((r() * 2 - 1) * (.55 + c), i & 63 ? F.at : (F.at = f * (1 + (up - 1) * u))).bp * e; L[s + i] += x * gl; R[s + i] += x * gr; } } const A = [svf(.6), svf(.6)]; for (let i = 0; i < L.length; i++) { L[i] += A[0].run(r() * 2 - 1, 1500).bp * .10; R[i] += A[1].run(r() * 2 - 1, 1500).bp * .10; } return [L, R]; } },
  /** Машинка: восемь оборотов в секунду — гул маховика, шорох ремня, лёгкий перестук. Темп меняет rate. */
  machine: { loud: -25, seam: .5, flat: true, make(r) { const n = 2.5, o = make(n), F = svf(1.1), G = svf(.8), W = table([.34, .30, .22, .16, .20, .30, .26, .17, .10, .12, .08, .05, .03]); let p = 0; for (let i = 0; i < o.length; i++) { const t = i / SR, c = (t * 8) % 1, e = .74 + .26 * Math.cos(TAU * c); p += 96 / SR; p -= p | 0; o[i] = read(W, p) * .15 * e + Math.sin(TAU * 48 * t) * .05 + F.run(r() * 2 - 1, 760).bp * (.06 + .07 * e) + G.run(r() * 2 - 1, 2100).bp * .03 * (1 - c); } for (let k = 0; k < n * 8; k++) { const t = k / 8, j = 1 + (r() - .5) * .04; ring(o, t + .012, 470 * j, .045, .20, { att: .002 }); ring(o, t + .012, 1150 * j, .025, .08, { att: .001 }); puff(o, t + .012, .025, .16, 1300, .9, hit(.1, 2.6), r); ring(o, t + .070, 690 * j, .035, .13, { att: .0015 }); puff(o, t + .070, .02, .10, 1900, .9, hit(.1, 2.6), r); } return [o]; } },
  /** Лезвия в ткани: тихий непрерывный шорох с редким хрустом волокон. */
  scissors: { loud: -24, seam: .4, make(r) { const o = make(2.9), A = svf(1), B = svf(1.4); let g = 0, s = .5, S = .5; for (let i = 0; i < o.length; i++) { if (!(i % 900)) S = .5 + r() * .5; s += (S - s) * .002; if (r() < .0035) g = .4 + r() * .6; g *= .993; const x = r() * 2 - 1; o[i] = (A.run(x, 1500).bp * .34 + B.run(x * g, 2900).bp * .7) * s; } return [o]; } },
  wind:    { loud: -27, seam: 1.2, make(r) { const n = 9.2, o = [make(n), make(n)]; for (let k = 0; k < 2; k++) { const A = svf(1.3), B = svf(.7); let f = 420, F = 420, s = .6, S = .6; for (let i = 0; i < o[k].length; i++) { if (!(i % 16000)) { F = 260 + r() * 520; S = .4 + r() * .6; } f += (F - f) * .00006; s += (S - s) * .00005; const x = r() * 2 - 1; o[k][i] = (A.run(x, i & 31 ? A.f || f : (A.f = f)).bp * .8 + B.run(x, 240).lp * .5) * s; } } return o; } },
  /** Гул зала: двенадцать голосов бормочут гласными, слов не разобрать. */
  crowd:   { loud: -25, seam: 1, make(r) { const n = 7, L = make(n), R = make(n), V = [[640, 1080], [480, 1650], [360, 820], [560, 1240], [420, 1950]]; for (let v = 0; v < 12; v++) { const man = r() < .45, f0 = man ? 98 + r() * 40 : 178 + r() * 60, A = svf(5), B = svf(7), pan = r(), far = .35 + r() * .65; let p = 0, e = 0, E = 0, a = 600, b = 1200, W = V[0], next = 0, talk = r() * 1.5; for (let i = 0; i < L.length; i++) { const t = i / SR; if (t >= next) { W = V[(r() * 5) | 0]; E = r() < .18 ? 0 : .4 + r() * .6; next = t + .11 + r() * .17; if (r() < .07) { E = 0; next += .4 + r() * .9; } } if (t < talk) E = 0; e += (E - e) * .0016; if (!(i & 31)) { a += (W[0] - a) * .06; b += (W[1] - b) * .06; } p += f0 * (1 + .05 * Math.sin(t * 2.1 + v) + .03 * e) / SR; p -= p | 0; const x = (p * 2 - 1) * .5 + (r() - .5) * .16, y = (A.run(x, a).bp * .9 + B.run(x, b).bp * .4) * e * far; L[i] += y * (1 - pan); R[i] += y * pan; } } filter(L, 'lp', 1500); filter(R, 'lp', 1500); return [L, R]; } },
};
export const variant = (name, v) => finish(SFX[name].make(mulberry32(name.length * 1009 + name.charCodeAt(0) * 31 + v * 7919), v), SFX[name].loud, { fin: .0008, fout: SFX[name].long ? .3 : .02 });
export const loopWave = (name) => { const d = LOOPS[name]; return finish(seam(undc(d.make(mulberry32(name.length * 77 + name.charCodeAt(1)))), d.seam, d.flat), d.loud, { loop: true }); };
/** Отклик помещения: шум, спадающий в трёх полосах с разной скоростью, — верх гаснет первым. sr — частота контекста. */
export function space(kind, sr) { const [T, pre, dark] = kind === 'hall' ? [2.5, .022, 1] : [.75, .006, .8], n = Math.round((T * 1.05 + pre) * sr), out = [0, 1].map((k) => { const o = new Float32Array(n), r = mulberry32(kind.length * 5 + k * 99); let a = 0, b = 0; const p = Math.round(pre * sr), c1 = 1 - Math.exp(-TAU * 420 / sr), c2 = 1 - Math.exp(-TAU * 3000 / sr); for (let i = 0; i < n - p; i++) { const t = i / sr, x = r() * 2 - 1; a += (x - a) * c1; b += (x - b) * c2; o[p + i] = (a * 2.4 * 10 ** (-3 * t / T) + (b - a) * 10 ** (-3 * t / (T * .82)) + (x - b) * .42 * 10 ** (-3 * t / (T * .42 * dark))) * Math.min(1, i / (sr * .004)); } for (let j = 0; j < 7; j++) { const at = p + Math.round((.004 + r() * .05 * T) * sr); if (at < n) o[at] += (r() - .5) * 2.4 * (1 - j / 9); } return o; }); let e = 0; for (const o of out) for (const x of o) e += x * x; const g = 1 / Math.sqrt(e / 2); for (const o of out) for (let i = 0; i < n; i++) o[i] *= g; return out; }

// ═════════════════════════════ музыка: порождается фразами, с сидом ═════════════════════════════
const PC = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
const QUAL = { '': [0, 4, 7], m: [0, 3, 7], 6: [0, 4, 7, 9], m6: [0, 3, 7, 9], 7: [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], 9: [0, 4, 7, 10, 2], maj9: [0, 4, 7, 11, 2], m9: [0, 3, 7, 10, 2], sus: [0, 5, 7], '7sus': [0, 5, 7, 10], '9sus': [0, 5, 7, 10, 2], add9: [0, 4, 7, 2], madd9: [0, 3, 7, 2], '7b9': [0, 4, 7, 10, 1], dim7: [0, 3, 6, 9] };
function chord(s) { const [, r, q, b] = s.match(/^([A-G][b#]?)([^/]*)(?:\/([A-G][b#]?))?$/), root = PC[r]; return { name: s, root, bass: b ? PC[b] : root, tones: QUAL[q].map((x) => (root + x) % 12), core: QUAL[q].slice(0, 3).map((x) => (root + x) % 12) }; }
/** Места: темп, размер, лад и последовательности аккордов (по такту на аккорд). form — порядок частей. */
export const PLACES = {
  atelier: { bpm: 69, beats: 4, key: 'F', mode: [0, 2, 4, 5, 7, 9, 11], seed: 11, wet: .7, level: -23, inst: ['piano', 'clarinet'], form: 'aAbA', parts: {
    a: ['Fmaj9', 'Dm9', 'Bbmaj7', 'C9sus', 'Am7', 'Dm7', 'Gm9', 'C9sus'], A: ['Fmaj9', 'Dm9', 'Gm7', 'C7', 'Fmaj7', 'Bbmaj7', 'Gm9', 'F6'], b: ['Bbmaj7', 'C6', 'Am7', 'Dm9', 'Gm7', 'Bbm6', 'F6/A', 'C9sus'] } },
  garden: { bpm: 138, beats: 3, key: 'G', mode: [0, 2, 4, 5, 7, 9, 11], seed: 23, wet: .8, level: -23, inst: ['pizz', 'clarinet'], form: 'aAbA', parts: {
    a: ['G', 'G/B', 'C6', 'Am7', 'D7', 'D7', 'G6', 'D7'], A: ['G', 'G/B', 'C6', 'A7', 'D7', 'D7', 'G6', 'G'], b: ['Em', 'Em7', 'B7', 'B7', 'C6', 'Cm6', 'G/D', 'D7'] } },
  opera: { bpm: 58, beats: 4, key: 'C', mode: [0, 2, 3, 5, 7, 8, 10], seed: 37, wet: 1.25, level: -23, inst: ['strings', 'harp'], form: 'abAb', parts: {
    a: ['Cmadd9', 'Abmaj7', 'Fm9', 'G7sus', 'Cmadd9', 'Abmaj7', 'Fm7', 'G7'], A: ['Cmadd9', 'Abmaj7', 'Ebmaj7', 'Bb/D', 'Fm9', 'G7sus', 'Cmadd9', 'Cmadd9'], b: ['Ebmaj7', 'Bb/D', 'Cm7', 'Gm7', 'Abmaj7', 'Eb/G', 'Fm9', 'Bb9sus'] } },
  ball: { bpm: 116, beats: 3, key: 'D', mode: [0, 2, 4, 5, 7, 9, 11], seed: 41, wet: 1.2, level: -23, inst: ['celesta', 'strings', 'pizz'], form: 'aAbA', parts: {
    a: ['Dmaj7', 'D6', 'Em7', 'A7', 'Em7', 'A9sus', 'Dmaj7', 'D6'], A: ['F#m7', 'Bm7', 'Em7', 'A7', 'Gmaj7', 'Gm6', 'D6/F#', 'D6'], b: ['Gmaj7', 'Gm6', 'F#m7', 'B7', 'Em9', 'A9sus', 'D6', 'A7'] } },
  winter: { bpm: 72, beats: 4, key: 'A', mode: [0, 2, 4, 5, 7, 9, 11], seed: 53, wet: 1.35, level: -23.5, inst: ['harp', 'bells', 'strings'], form: 'abAb', parts: {
    a: ['Amaj9', 'F#m9', 'Dmaj9', 'E9sus', 'A/C#', 'Dmaj9', 'Bm9', 'E9sus'], A: ['Amaj9', 'F#m9', 'Dmaj9', 'A/C#', 'Bm9', 'E9sus', 'Aadd9', 'Aadd9'], b: ['F#m9', 'C#m7', 'Dmaj9', 'A/C#', 'Bm7', 'C#m7', 'Dmaj9', 'E9sus'] } },
};
/** Ритм мелодии: [доля, длина]. Последний в списке — для конца фразы. */
const RHYTHM = {
  4: [[[0, 1.5], [1.5, .5], [2, 2]], [[0, 3], [3, 1]], [[0, 1], [1, 1], [2, 2]], [[.5, .5], [1, 1], [2, 1.5], [3.5, .5]], [[0, 2], [2, 1], [3, 1]], [[0, 3.5]]],
  3: [[[0, 2], [2, 1]], [[0, 1], [1, 1], [2, 1]], [[0, 1.5], [1.5, .5], [2, 1]], [[0, 1], [1, .5], [1.5, .5], [2, 1]], [[1, 1], [2, 1]], [[0, 2.6]]],
};
const near = (pcs, target, lo, hi) => { let best = null, d = 99; for (let m = lo; m <= hi; m++) if (pcs.includes(m % 12)) { const x = Math.abs(m - target); if (x < d) { d = x; best = m; } } return best; };
/** Лад такта: тоны тональности, но чужие ступени аккорда вытесняют соседние — мелодия не спорит с гармонией. */
function scaleOf(P, c) { let s = P.mode.map((x) => (PC[P.key] + x) % 12); for (const t of c.tones) if (!s.includes(t)) { s = s.filter((x) => c.tones.includes(x) || ((x - t + 12) % 12 !== 1 && (t - x + 12) % 12 !== 1)); s.push(t); } return s; }
/** Мелодия на 8 тактов: два четырёхтакта, второй повторяет ритм первого и садится на устой. Сильные доли — тоны аккорда, слабые — шаги лада между ними. */
export function melody(P, bars, r, { lo, hi, rest = 0, start = null }) {
  const R = RHYTHM[P.beats], cad = R[R.length - 1], pick = () => R[(r() * (R.length - 1)) | 0], m1 = pick(), m2 = pick(), rh = [m1, m2, m1, cad, m1, m2, r() < .5 ? m2 : m1, cad], mid = (lo + hi) / 2, amp = (hi - lo) * .32, turn = r() < .5 ? 1 : -1, out = []; let prev = start ?? mid;
  const strong = (b) => b === 0 || (P.beats === 4 && b === 2);
  bars.forEach((c, i) => { if (rest && (i === 3 || i === 7) && r() < rest * .3) return; const arc = Math.sin((i + .5) / 8 * Math.PI) * .75 + Math.sin((i % 4 + .5) / 4 * Math.PI) * .35 * turn, ground = [c.core, c.tones][i % 4 === 3 ? 0 : 1]; for (const [b, d] of rh[i]) out.push({ bar: i, b, d, c, s: strong(b) || rh[i][0][0] === b, aim: mid + arc * amp, ground, m: null }); });
  for (const n of out) if (n.s) { const aim = prev + clamp(n.aim - prev, -5, 5) + (r() - .5) * 3; let m = near(n.ground, aim, lo, hi); if (m === prev && r() < .6) m = near(n.ground.filter((x) => x !== m % 12), aim + (n.aim > prev ? 2 : -2), lo, hi) ?? m; n.m = prev = m; }
  out.forEach((n, i) => { if (n.m != null) return; const a = out[i - 1]?.m ?? prev, z = out.slice(i).find((x) => x.m != null)?.m ?? a, sc = scaleOf(P, n.c), t = a === z ? a + (r() < .6 ? 2 : -2) : Math.abs(z - a) <= 2 ? z + Math.sign(z - a) * 2 : (a + z) / 2; let m = near(sc, t, lo, hi); if (m === a && a !== z) m = near(sc.filter((x) => x !== a % 12), t, lo, hi); n.m = m; });
  return out.map((n, i) => { const gap = out[i + 1] ? (out[i + 1].bar - n.bar) * P.beats + out[i + 1].b - n.b : n.d; return { bar: n.bar, b: n.b, d: Math.min(n.d, gap), m: n.m, s: n.s }; });
}
/** Голоса аккорда рядом с прошлыми: ни скачков, ни грязи внизу; тон в малой секунде от мелодии выпадает. */
function voicing(c, prev, n, lo, hi, tune = []) { const pcs = [...new Set(c.tones.length > 3 && n < c.tones.length ? c.tones.filter((_, i) => i !== 2) : c.tones)].slice(0, 5), out = []; const base = prev && prev.length ? prev : Array.from({ length: n }, (_, i) => lerp(lo + 2, hi - 2, n > 1 ? i / (n - 1) : .5)); for (const p of base) { const m = near(pcs.filter((x) => !out.some((o) => o % 12 === x)), p, lo, hi); if (m != null) out.push(m); } return out.sort((a, b) => a - b).filter((m, i, a) => (!i || m - a[i - 1] > 1) && !tune.some((t) => { const d = Math.abs(t - m); return d === 1 || d === 13 || (d === 11 && t > m && false); })); }
/** Фраза в восемь тактов: события { t, d (с), m, v 0..1, i инструмент, p панорама }. idx — порядковый номер фразы, растёт бесконечно. */
export function phrase(id, idx) {
  const P = PLACES[id], beat = 60 / P.bpm, bar = beat * P.beats, r = mulberry32(P.seed * 1000 + idx * 37), F = P.form[idx % P.form.length], bars = P.parts[F].map(chord), E = [], round = Math.floor(idx / P.form.length), last = idx % P.form.length === P.form.length - 1;
  const put = (i, b, d, m, v, inst, p = 0) => { if (m == null) return; E.push({ t: Math.max(0, i * bar + b * beat + (r() - .5) * .014), d: d * beat, m, v: clamp(v * (.92 + r() * .16) * (.86 + .14 * Math.sin((i + b / P.beats) / 8 * Math.PI)), .05, 1), i: inst, p }); };
  const low = (c, a, b, x = null) => near([x ?? c.bass], x != null ? a + 5 : (a + b) / 2, a, b), tuneAt = (T, i) => (T || []).filter((n) => n.bar === i).map((n) => n.m); let prev = null, T = null;
  const same = mulberry32(P.seed * 77 + (F === 'b' ? 5 : 1) + round);       // «а» и «А» поют один мотив, «б» — другой: слух узнаёт возврат
  if (id === 'atelier') {
    const lead = (idx + round) % 3 === 1 ? 'clarinet' : (idx + round) % 3 === 2 ? 'both' : 'piano'; T = melody(P, bars, same, lead === 'piano' ? { lo: 69, hi: 84 } : { lo: 62, hi: 79 });
    bars.forEach((c, i) => { const v = prev = voicing(c, prev, 3, 53, 66, tuneAt(T, i)), b = low(c, 36, 50), f = near([(c.root + 7) % 12], b + 8, b + 3, 58); put(i, 0, 3.6, b, .5, 'piano', -.2); put(i, 1, 2, f, .26, 'piano', -.15); v.forEach((m, k) => put(i, 1.5 + k * .5, 2.4 - k * .4, m, .27 + (k === v.length - 1 ? .05 : 0), 'piano', -.05 + k * .08)); if (r() < .45) put(i, 3.5, .6, v[v.length - 1] ?? f, .2, 'piano', .1); });
    for (const n of T) { if (lead === 'piano') { put(n.bar, n.b, n.d * 1.1, n.m, n.s ? .46 : .36, 'piano', .2); if (n.s && n.d >= 2 && r() < .3) put(n.bar, n.b, n.d, n.m - 12, .22, 'piano', .15); } else if (lead === 'clarinet' || n.bar < 4) put(n.bar, n.b, n.d * .95, n.m, n.s ? .52 : .42, 'clarinet', .28); else put(n.bar, n.b, n.d * 1.1, n.m + 12, n.s ? .42 : .34, 'piano', .2); }
  }
  if (id === 'garden') {
    const lead = idx % 4 === 1 || idx % 4 === 2 ? 'clarinet' : 'pizz'; T = melody(P, bars, same, lead === 'pizz' ? { lo: 72, hi: 88 } : { lo: 67, hi: 82 });
    bars.forEach((c, i) => { const v = prev = voicing(c, prev, 3, 57, 70, tuneAt(T, i)), b = i % 2 && c.bass === c.root ? low(c, 38, 52, (c.root + 7) % 12) : low(c, 38, 52); put(i, 0, .9, b, .62, 'pizz', -.35); for (const q of [1, 2]) for (const m of v) put(i, q, .5, m, q === 1 ? .30 : .26, 'pizz', .1 + (m - 60) * .02); });
    for (const n of T) { put(n.bar, n.b, n.d * .92, n.m, n.s ? .58 : .46, lead, lead === 'pizz' ? .3 : .24); if (lead === 'clarinet' && n.s) put(n.bar, n.b, .5, n.m + 12, .22, 'pizz', .4); }
  }
  if (id === 'opera') {
    T = melody(P, bars, same, { lo: 67, hi: 82 }); const sing = idx % 4 !== 0;
    bars.forEach((c, i) => { const v = prev = voicing(c, prev, 4, 52, 70, sing ? tuneAt(T, i) : []), b = low(c, 36, 48); put(i, 0, 4.05, b, .44, 'strings', -.1); if (F === 'b' || last) put(i, 0, 4.05, b + 12, .28, 'strings', 0); v.forEach((m) => put(i, 0, 4.05, m, .34, 'strings')); if (!sing || r() < .55) [b + 12, ...v, v[0] + 12, (v[1] ?? v[0]) + 12].slice(0, 6).forEach((m, k) => put(i, k * .5 + (sing ? 1 : 0), 2, m, .24 + k * .012, 'harp', .3)); });
    if (sing) for (const n of T) put(n.bar, n.b, n.d * 1.04, n.m, n.s ? .6 : .48, 'strings', .12);
  }
  if (id === 'ball') {
    T = melody(P, bars, same, { lo: 72, hi: 89 }); const sing = idx % 4 === 2;
    bars.forEach((c, i) => { const v = prev = voicing(c, prev, 3, 56, 70, tuneAt(T, i)), b = i % 2 && c.bass === c.root ? low(c, 36, 50, (c.root + 7) % 12) : low(c, 36, 50); put(i, 0, 1, b, .6, 'pizz', -.3); for (const q of [1, 2]) for (const m of v) put(i, q, .55, m, .2, 'pizz', -.1); if (!(i % 1)) v.forEach((m) => put(i, 0, 3.05, m, .2, 'strings')); });
    for (const n of T) { put(n.bar, n.b, n.d, n.m, n.s ? .56 : .42, 'celesta', .22); if (sing && n.s) put(n.bar, n.b, n.d * 1.02, n.m - 12, .34, 'strings', .1); if (n.d >= 2 && !sing) { const c = bars[n.bar], u = near(c.tones, n.m - 4, 64, 88), w = near(c.tones.filter((x) => x !== u % 12), n.m - 8, 62, 88); put(n.bar, n.b + 1, .5, u, .26, 'celesta', .32); put(n.bar, n.b + 1.5, .5, w, .22, 'celesta', .36); } }
  }
  if (id === 'winter') {
    T = melody(P, bars, same, { lo: 76, hi: 93 }); const quiet = idx % 4 === 0;
    bars.forEach((c, i) => { const b = low(c, 36, 48), v = prev = voicing(c, prev, 4, 55, 74, tuneAt(T, i).map((m) => m - 12)), up = [b, near([(c.root + 7) % 12], b + 8, b + 3, 60), ...v]; const k = up.length, run = [...up, ...up.slice(1, k - 1).reverse()]; for (let j = 0; j < 8; j++) put(i, j * .5, 2.4 - j * .12, run[j % run.length], j ? .30 - .012 * j : .46, 'harp', -.35 + j * .09); if (idx % 2) v.slice(0, 3).forEach((m) => put(i, 0, 4.05, m, .17, 'strings')); });
    for (const n of T) if (!quiet || n.s) { put(n.bar, n.b, Math.max(1.5, n.d), n.m, n.s ? .46 : .32, 'bells', .25); if (n.s && r() < .22) put(n.bar, n.b + .5, 1, near(bars[n.bar].tones, n.m - 5, 70, 93), .2, 'bells', .42); }
  }
  return { len: bar * 8, notes: E.sort((a, b) => a.t - b.t), bars: bars.map((c) => c.name), part: F };
}

// ═════════════════════════════ воркер: тот же файл считает буферы в стороне ═════════════════════════════
const compute = (q) => (q.k === 'sfx' ? { ch: variant(q.name, q.v) } : q.k === 'loop' ? { ch: loopWave(q.name) } : q.k === 'note' ? note(q.name, q.v) : { ch: space(q.name, q.v) });
if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope) onmessage = (e) => { const a = compute(e.data.q); postMessage({ id: e.data.id, a }, a.ch.map((c) => c.buffer)); };

// ═════════════════════════════ WebAudio: микшер, голоса, петли, колода музыки ═════════════════════════════
const VIBRO = { tick: 8, snip: 14, stitch: 7, pop: 20, big: [24, 36, 46] };
let _sw = null, _swT = 0;
/** Вибрация. На Android — vibrate; на iPhone его нет, там слабый тик даёт системный переключатель (Safari 17.4+). */
export function haptic(name) {
  if (!haptic.on || typeof navigator === 'undefined') return;
  try { if (navigator.vibrate) { if (navigator.userActivation?.hasBeenActive === false) return; navigator.vibrate(VIBRO[name] || 8); return; } const t = performance.now(); if (t - _swT < 45) return; _swT = t; if (!_sw) { _sw = document.createElement('label'); _sw.setAttribute('aria-hidden', 'true'); _sw.style.display = 'none'; const i = document.createElement('input'); i.type = 'checkbox'; i.setAttribute('switch', ''); _sw.append(i); document.head.append(_sw); } _sw.click(); } catch { /* нет вибрации */ }
}
haptic.on = true;

/** Счётная: воркер, если дали; иначе — по одному буферу между кадрами. */
function bank() {
  const done = new Map(), wait = new Map(); let w = null, id = 0, queue = [], busy = false; const back = new Map();
  try { w = new Worker(new URL('./audio.js', import.meta.url), { type: 'module' }); w.onmessage = (e) => { const f = back.get(e.data.id); back.delete(e.data.id); f?.(e.data.a); }; w.onerror = () => { w = null; const l = [...back]; back.clear(); for (const [k, f] of l) queue.push([f.q, f]); pump(); }; } catch { w = null; }
  const pump = () => { if (busy || !queue.length) return; busy = true; setTimeout(() => { const [q, f] = queue.shift(); f(compute(q)); busy = false; pump(); }, 4); };
  const key = (q) => q.k + ':' + q.name + ':' + (q.v ?? '');
  const wrap = (a) => { const b = new AudioBuffer({ length: a.ch[0].length, numberOfChannels: a.ch.length, sampleRate: a.sr || SR }); a.ch.forEach((c, i) => b.copyToChannel(c, i)); b.loopAt = a.loop || null; return b; };
  return {
    get(q) { const k = key(q); if (done.has(k)) return Promise.resolve(done.get(k)); if (wait.has(k)) return wait.get(k); const p = new Promise((r) => { const f = (a) => { if (q.k === 'space') a.sr = q.v; const b = wrap(a); done.set(k, b); wait.delete(k); r(b); }; f.q = q; if (w) { back.set(++id, f); w.postMessage({ id, q }); } else { queue.push([q, f]); pump(); } }); wait.set(k, p); return p; },
    now(q) { return done.get(key(q)) || null; }, sync(q) { const k = key(q); if (!done.has(k)) done.set(k, wrap(compute(q))); return done.get(k); },
    drop(test) { for (const k of done.keys()) if (test(k)) done.delete(k); }, get size() { let n = 0; for (const b of done.values()) n += b.length * b.numberOfChannels * 4; return n; },
  };
}
/** Общий тракт: шины, комната, зал, мягкий потолок. Им же пользуется проверка в OfflineAudioContext. */
export function tract(ac, B) {
  const G = (v, to) => { const g = ac.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }, shape = ac.createWaveShaper(), N = 2049, c = new Float32Array(N); for (let i = 0; i < N; i++) { const x = (i / (N - 1) * 2 - 1) * 2, a = Math.abs(x), k = MIX.knee, t = MIX.top; c[i] = Math.sign(x) * (a < k ? a : k + (t - k) * Math.tanh((a - k) / (t - k))); } shape.curve = c;
  const out = G(1, ac.destination); shape.connect(out); const pre = G(.5, shape), master = G(1, pre), duck = G(1, master), sfx = G(MIX.sfx, master), music = G(MIX.music, duck);   // кривая считает вход до ±2, поэтому перед ней половина
  const rev = (name, to) => { const v = ac.createConvolver(); v.normalize = false; const inp = G(1, v); v.connect(to); const p = B.get({ k: 'space', name, v: ac.sampleRate }).then((b) => { v.buffer = b; }); return { inp, p }; }, room = rev('room', sfx), hall = rev('hall', music), send = G(MIX.room, room.inp);
  return { ac, out, master, sfx, music, duck, send, hall: hall.inp, ready: Promise.all([room.p, hall.p]) };
}
/** Поставить ноту музыки на время at. */
function strike(X, B, deck, n, at) {
  const d = NOTES[n.i], k = clamp(Math.round((n.m - d.lo) / d.step), 0, Math.floor((d.hi - d.lo) / d.step)), base = d.lo + k * d.step, b = B.now({ k: 'note', name: n.i, v: base }); if (!b) return null;
  const { ac } = X, s = ac.createBufferSource(), g = ac.createGain(), rate = 2 ** ((n.m - base) / 12), tail = DUR[n.i], v = n.v ** 1.35; s.buffer = b; s.playbackRate.value = rate; if (b.loopAt) { s.loop = true; [s.loopStart, s.loopEnd] = b.loopAt; } g.gain.setValueAtTime(v, at); let end = at + b.duration / rate;
  if (tail) { end = at + n.d + tail; g.gain.setValueAtTime(v, Math.max(at, at + n.d - .04)); g.gain.setTargetAtTime(0, Math.max(at, at + n.d - .04), tail / 4.2); } else if (n.d < 1.2 && n.i === 'piano') { g.gain.setValueAtTime(v, at + n.d + .7); g.gain.setTargetAtTime(0, at + n.d + .7, .25); end = Math.min(end, at + n.d + 2.4); }
  let to = deck.in; if (ac.createStereoPanner && Math.abs(n.p) > .02) { const q = clamp(Math.round(n.p * 6), -6, 6); to = deck.pans[q] ||= (() => { const p = ac.createStereoPanner(); p.pan.value = q / 6; p.connect(deck.in); return p; })(); }
  s.connect(g).connect(to); s.start(at); s.stop(end + .02); return s;
}
function newDeck(X, id) { const { ac } = X, P = PLACES[id], inp = ac.createGain(), vol = ac.createGain(), wet = ac.createGain(); wet.gain.value = MIX.hall * P.wet; inp.connect(vol); vol.connect(X.music); vol.connect(wet).connect(X.hall); return { id, in: inp, vol, pans: {}, idx: 0, at: 0, next: 0, ph: null }; }
const trim = { atelier: 3.4, garden: 1.65, opera: 1.5, ball: 2, winter: 2.2 };   // поправки уровня места, подобраны замером (lab/ui.html#sound)
const askInst = (B, id) => Promise.all(PLACES[id].inst.flatMap((i) => pitches(i).map((v) => B.get({ k: 'note', name: i, v }))));

/** Эффект на время at. Общая для живого звука и проверки. */
export function fire(X, b, name, { gain = 1, rate = 1, n = 0, at = 0 } = {}) {
  const { ac } = X, d = SFX[name], s = ac.createBufferSource(), g = ac.createGain(), t = at || ac.currentTime; s.buffer = b; s.playbackRate.value = clamp(rate * 2 ** ((d.key ? d.key(n) : 0) / 12), .25, 4); g.gain.value = clamp(gain, 0, 2); s.connect(g); g.connect(X.sfx); const w = ac.createGain(); w.gain.value = d.wet ?? .8; g.connect(w).connect(X.send); s.start(t); return { s, g, t, end: t + b.duration / s.playbackRate.value };
}
/** Петля: рождается тихой, громкость и темп идут плавно, гаснет без щелчка. Общая для живого звука и проверки. */
function spin(X, b, name, at = 0, skip = 0) {
  const { ac } = X, s = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter(), soft = name === 'rustle' || name === 'wind'; f.type = 'lowpass'; f.Q.value = .4; f.frequency.value = name === 'rustle' ? 1100 : 11000; s.buffer = b; s.loop = true; g.gain.value = 0; s.connect(f).connect(g).connect(X.sfx); s.start(at || ac.currentTime, skip);
  return {
    set(G, R, c = ac.currentTime) { g.gain.setTargetAtTime(soft ? G ** 1.4 : G, c, .035); s.playbackRate.setTargetAtTime(R, c, .05); if (name === 'rustle') f.frequency.setTargetAtTime(1100 + 6800 * Math.min(1, G), c, .05); },
    stop(c = ac.currentTime) { g.gain.cancelScheduledValues(c); g.gain.setTargetAtTime(0, c, .045); try { s.stop(c + .45); } catch { /* уже умолк */ } },
  };
}
/** Прогон в стороне для проверки: 'sfx' | 'loop' | 'music' → AudioBuffer с выхода всего тракта. */
export async function offline(kind, name, sec, { from = 0, v = 0, rate = 44100 } = {}) {
  const B = offline.bank ||= bank(), ac = new OfflineAudioContext(2, Math.ceil(sec * rate), rate), X = tract(ac, B); await X.ready;
  if (kind === 'sfx') fire(X, await B.get({ k: 'sfx', name, v }), name, { at: .05 });
  if (kind === 'loop') { const L = spin(X, await B.get({ k: 'loop', name }), name, .05); L.set(1, 1, .05); L.stop(sec - 1.2); }
  if (kind === 'music') { await askInst(B, name); const D = newDeck(X, name); D.vol.gain.value = trim[name]; let t = .05; for (let i = from; t < sec; i++) { const p = phrase(name, i); for (const n of p.notes) if (t + n.t < sec) strike(X, B, D, n, t + n.t); t += p.len; } }
  return ac.startRendering();
}

export function createAudio() {
  const B = bank(), flags = { sound: true, music: true }, rr = {}, live = {}, lastAt = {}, loops = new Set(), rnd = mulberry32(99); let X = null, ac = null, muted = false, want = null, deck = null, timer = 0, hidden = false, held = false, away = false, leaving = 0, late = null;
  const still = () => { hidden = held || away || document.hidden; if (!ac) return; if (hidden) ac.suspend().catch(() => {}); else ac.resume().catch(() => {}); };
  // первыми — те, что звучат в первые секунды
  const list = Object.keys(SFX); for (const n of list) if (!SFX[n].long) B.get({ k: 'sfx', name: n, v: 0 }); for (const n of list) for (let v = SFX[n].long ? 0 : 1; v < SFX[n].v; v++) B.get({ k: 'sfx', name: n, v }); for (const n of Object.keys(LOOPS)) B.get({ k: 'loop', name: n }); askInst(B, 'atelier');
  const ramp = (p, v, t = .12) => { const c = ac.currentTime; p.cancelScheduledValues(c); p.setValueAtTime(p.value, c); p.linearRampToValueAtTime(v, c + t); };
  function boot() {
    try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch { /* старый Safari */ }   // не глушить музыку самого игрока, слушаться боковой кнопки «без звука»
    try { ac = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); } catch { return; }
    ac.onstatechange = () => { if (ac.state !== 'running') return; const l = late; late = null; if (l && performance.now() - l.t < MIX.late) sound(l.name, l.o); };   // самое первое касание тоже звучит: контекст просыпается не сразу
    X = tract(ac, B); X.out.gain.value = muted ? 0 : 1; X.sfx.gain.value = flags.sound ? MIX.sfx : 0; X.music.gain.value = flags.music ? MIX.music : 0; for (const l of loops) l.wake(); if (want) start(want); timer = setInterval(pulse, 120);
  }
  /** Сам звук: вариант по кругу, не больше max голосов, музыка уступает. */
  function sound(name, o) {
    const d = SFX[name], t = performance.now(); let v = rr[name] = ((rr[name] ?? -1) + 1 + (d.v > 3 && rnd() < .4 ? 1 : 0)) % d.v; let b = B.now({ k: 'sfx', name, v }) || B.now({ k: 'sfx', name, v: 0 }); if (!b) { if (d.long) { B.get({ k: 'sfx', name, v: 0 }).then(() => { if (performance.now() - t < MIX.late) sound(name, o); }); return; } b = B.sync({ k: 'sfx', name, v: 0 }); }
    const c = ac.currentTime, l = (live[name] = (live[name] || []).filter((x) => x.end > c)); if (l.length >= d.max) { const x = l.shift(); x.g.gain.cancelScheduledValues(c); x.g.gain.setTargetAtTime(0, c, .006); try { x.s.stop(c + .05); } catch { /* уже умолк */ } } l.push(fire(X, b, name, o)); if (d.duck) audio.duck(lerp(1, MIX.duck, d.duck), Math.min(1.8, b.duration * .5));
  }
  const audio = {
    get ready() { return !!ac && ac.state === 'running'; }, get context() { return ac; }, get tract() { return X; }, get bytes() { return B.size; },
    unlock() { if (!ac) boot(); if (ac && ac.state !== 'running' && !hidden) ac.resume().catch(() => {}); },
    /** Игра стоит — свернули, реклама, потеряна картинка: тишина; пошла — с той же ноты. */
    sleep(on) { held = !!on; still(); },
    mute(b) { muted = !!b; if (X) ramp(X.out.gain, muted ? 0 : 1); },
    set(f = {}) { if (f.sound != null) flags.sound = !!f.sound; if (f.music != null) flags.music = !!f.music; if (X) { ramp(X.sfx.gain, flags.sound ? MIX.sfx : 0); ramp(X.music.gain, flags.music ? MIX.music : 0, .4); } },
    duck(k = MIX.duck, sec = .5) { if (!X) return; const p = X.duck.gain, t = ac.currentTime; p.cancelScheduledValues(ac.currentTime); p.setValueAtTime(p.value, ac.currentTime); p.setValueAtTime(p.value, t); p.linearRampToValueAtTime(k, t + .05); p.setValueAtTime(k, t + .05 + sec); p.linearRampToValueAtTime(1, t + .75 + sec); },
    play(name, o = {}) {
      const d = SFX[name]; if (!d) { console.warn('audio: нет звука «' + name + '»'); return; } const t = performance.now(); if (t - (lastAt[name] || -1e9) < d.gap) return; lastAt[name] = t; log('sound', name, o.n != null ? 'n=' + o.n : ''); if (muted || !flags.sound) return; if (!audio.ready) { late = { name, o, t }; return; } sound(name, o);
    },
    /** Увести то, что ещё звучит: аплодисменты не тянутся на следующий экран. */
    hush(name, sec = .7) { if (!ac) return; const c = ac.currentTime; for (const x of live[name] || []) { if (x.end <= c) continue; x.g.gain.cancelScheduledValues(c); x.g.gain.setTargetAtTime(0, c, sec / 4); try { x.s.stop(c + sec * 1.5); } catch { /* уже умолк */ } } },
    loop(name) {
      let v = null, dead = false, G = 0, R = 1, was = ''; const apply = () => { const k = G.toFixed(3) + R.toFixed(3); if (v && k !== was) { was = k; v.set(G, R); } }, L = {
        wake() { if (dead || !X || v) return; B.get({ k: 'loop', name }).then((b) => { if (dead || v) return; v = spin(X, b, name, 0, rnd() * b.duration); apply(); }); },
        set({ gain, rate } = {}) { if (gain != null) G = clamp(gain, 0, 1.5); if (rate != null) R = clamp(rate, .3, 3); apply(); },
        stop() { if (dead) return; dead = true; loops.delete(L); log('sound', name, 'stop'); v?.stop(); },
      };
      if (!LOOPS[name]) { console.warn('audio: нет петли «' + name + '»'); return { set() {}, stop() {} }; } log('sound', name, 'loop'); loops.add(L); L.wake(); return L;
    },
    music(id) { id = PLACES[id] ? id : null; if (id === want) return; want = id; log('sound', 'music', id || 'off'); if (id) askInst(B, id); if (!X) return; if (deck) { const d = deck; deck = null; ramp(d.vol.gain, 0, MIX.fadeOut); setTimeout(() => { try { d.vol.disconnect(); } catch { /* уже снята */ } }, MIX.fadeOut * 1000 + 3500); leaving = ac.currentTime + MIX.breath; } if (id) start(id); },
    /** Для стенда: фраза, которая играет сейчас. */
    get song() { return deck && deck.ph ? { id: deck.id, idx: deck.idx - 1, part: deck.ph.part } : null; },
  };
  const place = {};                                           // где остановились в каждом месте: вернулись — играем дальше, а не с начала
  function start(id) { askInst(B, id).then(() => { if (want !== id || (deck && deck.id === id) || !X) return; deck = newDeck(X, id); deck.idx = place[id] || 0; deck.at = Math.max(ac.currentTime + .15, leaving); deck.vol.gain.setValueAtTime(trim[id] * .3, ac.currentTime); deck.vol.gain.setValueAtTime(trim[id] * .3, deck.at); deck.vol.gain.linearRampToValueAtTime(trim[id], deck.at + MIX.fadeIn); keepOnly(id); }); }
  function keepOnly(id) { const keep = new Set([id, 'atelier'].flatMap((k) => PLACES[k]?.inst || [])); B.drop((k) => k.startsWith('note:') && !keep.has(k.split(':')[1])); }   // ноты прежнего места больше не нужны, мастерская остаётся: в неё возвращаются
  /** Ставит ноты вперёд на MIX.ahead. Часы — звуковые: при свёрнутой вкладке они стоят, и ничего не копится. */
  function pulse() {
    if (!deck || !audio.ready) return; const t = ac.currentTime;
    if (!deck.ph || deck.next >= deck.ph.notes.length) { if (deck.ph) deck.at += deck.ph.len; if (deck.ph && deck.at > t + MIX.ahead * 2 && deck.wait !== deck.idx) { deck.wait = deck.idx; deck.at -= deck.ph.len; return; } if (deck.at < t) deck.at = t + .1; deck.ph = phrase(deck.id, deck.idx); deck.next = 0; deck.idx++; place[deck.id] = deck.idx; }
    while (deck.next < deck.ph.notes.length && deck.at + deck.ph.notes[deck.next].t < t + MIX.ahead) { const n = deck.ph.notes[deck.next++], at = deck.at + n.t; strike(X, B, deck, n, Math.max(t + .005, at)); }
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', still); addEventListener('pagehide', () => { away = true; still(); }); addEventListener('pageshow', () => { away = false; still(); });
    for (const e of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(e, () => audio.unlock(), { capture: true, passive: true });
  }
  return audio;
}
