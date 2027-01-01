// frame.js — кадром управляет одно место: когда рисовать, который час в игре, когда всё стоит и какое качество держать.
// Правила качества — pace.js, цифры — meter.js, что происходит в кадре — main.js.
//   const F = createFrame({ logic(dt, t), draw(), meter, live(t), heavy(), free(), onStop(why), onGo(why) });
//   F.plan({ reset })            до createStage: с какой ступени начать → { rung, load }
//   F.start(stage, garment)      первый кадр нарисован — дальше сами
//   F.clock()                    время игры, с: стоит, пока вкладка спрятана или картинка потеряна
//   F.stop(why) · F.go(why)      причин может быть несколько сразу: 'hidden', 'lost', 'ad' — игра идёт, когда ушли все. С 'hidden' и 'ad' стоит и подготовка впрок; с 'lost' идёт: картинку как раз собирают заново
//   F.drive(sec) · F.skip(dt)    прогон без экрана · сдвинуть часы, ничего не считая
//   F.mode('auto'|'rich'|'smooth')
import { PACE, createPace, guess } from './pace.js';
import { clamp, halt, log } from './util.js';

const FRAME = {
  dtMax: .05,         // с: длиннее кадр не бывает — физика и анимация не прыгают после паузы
  cap: 10,            // мс: чаще не рисуем — на экране 120 Гц остаётся 60 кадров, телефон греется вдвое меньше
  watchdog: 250,      // мс: запасной ход без картинки…
  hush: 500,          // мс: …если requestAnimationFrame молчит дольше (окно предпросмотра)
  rungs: 6, loads: 3, // сколько ступеней у картинки и у ткани, пока сцена не создана
  probe: 6,           // один кадр из стольких спрашивает видеокарту, когда она освободилась, — и только пока кадры редкие
  bench: { warm: 12, take: 8, times: 2, ref: 1000 },   // мс разогрева, мс замера, сколько раз; ref — счётов за мс на настольном Mac
  key: 'twirl-atelier-50.pace',
};

/** Во сколько раз процессор медленнее настольного. Счёт похож на ткань — расстояния между точками; длится одинаково на любом телефоне. */
export function bench() {
  const n = 64, p = new Float32Array(n * 3).map((_, i) => Math.sin(i * 1.7)), B = FRAME.bench;
  const pass = () => { for (let i = 0; i < n * 3 - 3; i += 3) { const x = p[i + 3] - p[i], y = p[i + 4] - p[i + 1], z = p[i + 5] - p[i + 2], l = Math.sqrt(x * x + y * y + z * z) || 1e-6, e = (l - .5) / l * .1; p[i] += x * e; p[i + 1] += y * e; p[i + 2] += z * e; p[i + 3] -= x * e; p[i + 4] -= y * e; p[i + 5] -= z * e; } };
  const rate = (ms) => { const t = performance.now(); let k = 0, d = 0; do { for (let i = 0; i < 40; i++) pass(); k += 40; d = performance.now() - t; } while (d < ms); return k / d; };
  rate(B.warm); let best = 0; for (let i = 0; i < B.times; i++) best = Math.max(best, rate(B.take)); return B.ref / best;
}

const read = () => { try { return JSON.parse(localStorage.getItem(FRAME.key) || 'null'); } catch { return null; } }, write = (o) => { try { localStorage.setItem(FRAME.key, JSON.stringify(o)); } catch { /* нет хранилища */ } };

export function createFrame({ logic, draw, meter, live, heavy, free, onStop, onGo }) {
  const why = new Set(), real = () => performance.now() / 1000 + shift, clock = () => stood ?? real();
  let fell = false, shift = 0, stood = null, lastT = 0, lastMs = 0, beat = 0, on = false, P = null, stage = null, garment = null, from = { rung: 0, load: 0 }, gl = null, asked = null, gpu = 0, count = 0, ms = 16.7;
  const skip = (dt) => { if (stood != null) stood += dt; else shift += dt; }, label = () => (P ? P.rung + '/' + P.load : '');

  // ───────────── качество ─────────────
  /** open остаётся true, только если страницу закрыли не мы и не игрок: телефону не хватило памяти. Второй раз туда же не идём. */
  const keep = (open) => { const k = P?.keep(); if (k) from = k; if (P) write({ v: 1, ...from, open }); };
  function apply(go, quiet) { if (stage.setRung) stage.setRung(go.rung); else stage.setTier(['high', 'mid', 'low'][go.rung]); garment.load = go.load; if (!quiet) { log('event', 'pace', go.rung + '/' + go.load + ' — ' + go.why); keep(true); } }
  /** Когда видеокарта доделала кадр, начатый в a. Спрашиваем редко и только пока кадры редкие: ответ отличает перегрузку от телефона, который сам держит 30 кадров. */
  function ask(a) {
    if (asked || !gl?.fenceSync || ++count % FRAME.probe) return; const s = asked = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); if (!s) return; gl.flush();
    const look = () => { if (asked !== s) return; const r = gl.clientWaitSync(s, 0, 0), d = performance.now() - a; if (r === gl.TIMEOUT_EXPIRED && d < 80) { setTimeout(look, 3); return; } gl.deleteSync(s); asked = null; if (r !== gl.WAIT_FAILED) gpu = d; }; setTimeout(look, 2);
  }

  // ───────────── кадр ─────────────
  function run(gap, paint) {
    const a = performance.now(), t = clock(), dt = clamp(t - lastT, 0, FRAME.dtMax); lastT = t; logic(dt, t); const b = performance.now(); if (!paint) return; draw(); const c = performance.now();
    if (gap > PACE.slow && !why.size) ask(a); const g = gpu; gpu = 0; if (gap) ms += (Math.min(gap, 100) - ms) * .06; meter.frame(gap, b - a, c - b, g, label());
    const go = gap && P.frame({ t: c / 1000, gap, cpu: b - a, gpu: g, live: live(t), heavy: heavy(), free: free() }); if (go) apply(go);
  }
  function loop(now) {
    requestAnimationFrame(loop); beat = performance.now(); if (!on || stood != null) return; const gap = lastMs ? now - lastMs : 0; if (gap && gap < FRAME.cap) return; lastMs = now; run(gap, true);
  }

  // ───────────── остановка ─────────────
  /** onStop(r, first) — first: игра шла и встала. onGo(r, run) — run: причин больше нет, пошла. */
  const rest = () => halt([...why].some((r) => r !== 'lost'));
  function stop(r) { if (why.has(r)) return; const first = !why.size; why.add(r); rest(); if (first) { stood = real(); if (on) { keep(false); meter.keep(); } } onStop?.(r, first); }
  function go(r) { if (!why.delete(r)) return; rest(); const run = !why.size; if (run) { shift -= real() - stood; stood = null; lastT = clock(); lastMs = 0; asked = null; P?.reset(); if (on) keep(true); } onGo?.(r, run); }

  return {
    clock, skip, stop, go, bench, get ms() { return ms; }, get still() { return stood != null; }, get pace() { return P?.state; }, get rung() { return P?.rung ?? 0; }, get load() { return P?.load ?? 0; }, get label() { return label(); },
    plan({ reset } = {}) {
      let was = reset ? null : read(); if (was?.v !== 1) was = null; const ua = navigator.userAgent, phone = /Android/i.test(ua) ? 'android' : /iPhone|iPad/i.test(ua) ? 'ios' : '', b = was ? 1 : bench();
      from = guess({ saved: was, mem: navigator.deviceMemory, cores: navigator.hardwareConcurrency, phone, bench: b }, FRAME);
      fell = !!was?.open; if (fell) { from.rung = Math.min(FRAME.rungs - 1, from.rung + 2); from.load = Math.min(FRAME.loads - 1, from.load + 1); from.why = 'прошлый раз оборвался — начинаем скромнее'; }
      log('event', 'pace', from.rung + '/' + from.load + ' — ' + from.why); return from;
    },
    start(s, g, mode = 'auto') {
      stage = s; garment = g; gl = s.renderer.getContext(); const rungs = s.rungs?.length || 3, rung = Math.min(from.rung, rungs - 1); P = createPace({ rungs, loads: FRAME.loads, rung, load: from.load }); garment.load = from.load; if (mode !== 'auto' && !(fell && mode === 'rich')) apply(P.mode(mode), true); else if (!s.setRung) s.setTier(['high', 'mid', 'low'][rung]);
      s.onLost?.(() => { asked = null; stop('lost'); }); s.onBack?.((b) => { const f = P.fall(2, performance.now() / 1000); if (b?.rung > f.rung) Object.assign(f, P.fall(b.rung - f.rung, performance.now() / 1000)); apply(f); go('lost'); });      // потерялась второй раз подряд — сцена просит ещё ниже
      on = true; lastT = clock(); if (document.hidden) stop('hidden'); else keep(true); requestAnimationFrame(loop);
      setInterval(() => { if (on && stood == null && performance.now() - beat > FRAME.hush) run(0, false); }, FRAME.watchdog);
      document.addEventListener('visibilitychange', () => (document.hidden ? stop('hidden') : go('hidden'))); addEventListener('pagehide', () => { keep(false); meter.keep(); });
    },
    mode(m) { if (P) apply(P.mode(m)); },
    /** Ступени руками: для стендов и сравнения. Дальше за них снова отвечает pace. */
    set(rung, load = P.load) { P = createPace({ rungs: stage.rungs?.length || 3, loads: FRAME.loads, rung, load, mode: P.state.mode }); apply({ rung, load, why: 'руками' }); },
    drive(sec) { const n = Math.round(sec * 60); for (let i = 0; i < n; i++) { skip(1 / 60); run(0, i === n - 1); } lastMs = 0; },
  };
}
