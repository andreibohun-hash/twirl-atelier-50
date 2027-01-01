// pace.js — какое качество держать. Чистые правила: ни DOM, ни three, часы приходят снаружи; test/pace.test.mjs гоняет их на выдуманных телефонах.
//
// Ручек две. rung — ступень картинки (stage.RUNGS: разрешение → тень → отражение), load — сколько процессора можно тратить на ткань (garment.load).
// Долгий кадр бывает случайный и бывает серия. Решает середина окна: одна пауза её не сдвинет. Серия — одна ступень вниз, и той ручкой, где время: в логике или в картинке.
// Не помогло — вернуть: в режиме энергосбережения телефон сам держит 30 кадров, и терять ради них красоту незачем. Видно это по видеокарте:
// кадр редкий, а она давно свободна (gpu — через сколько мс после отправки кадра она его доделала; 0 — браузер не говорит, тогда проверяем ступенями до дна).
// Вверх — по одной, только при живой игре с платьем на сцене; сорвалось — в следующий раз ждём вдвое дольше.
//   const P = createPace({ rungs: 6, loads: 3, rung: 0, load: 0, mode: 'auto' });
//   const go = P.frame({ t, gap, cpu, gpu, live, heavy, free })      каждый кадр; go = { rung, load, why } — пора переключить (free — рука и камера стоят)
//   P.reset()   вернулись из фона, сменился экран      P.fall(n, t)   картинка терялась: на n ступеней вниз, дальше поднимется сама
//   P.mode('auto' | 'rich' | 'smooth')   выбор игрока: сами · полное, что бы ни было · не выше PACE.smooth, а ниже — если надо

export const PACE = {
  frames: 30, span: 1.6,     // окно: не меньше стольких живых кадров и секунд
  keep: 90,                  // кадров помним
  slow: 21, fast: 17.9,      // мс: середина окна длиннее — не успевает; короче — успевает
  logic: .55,                // доля кадра, занятая процессором, с которой виновата логика
  minor: .2,                 // доля кадра, меньше которой ткань облегчать незачем: выигрыша не увидит никто
  spare: 9.5,                // мс процессора: больше этого после подъёма ткани быть не должно
  heavier: 1.7,              // во сколько раз ткань дороже ступенью выше, пока не измерили сами
  settle: .8,                // с: сразу после переключения не мерить
  gain: .06,                 // выигрыш меньше этой доли — ступень не помогла
  idle: .62,                 // видеокарта и процессор свободны раньше этой доли кадра — редкие кадры держит сам телефон
  block: [120, 1800],        // с: ручку, что не помогла до самого дна, вернуть и не трогать; каждый раз — впятеро дольше
  wait: [10, 300], again: 2, // с: сколько ровной игры до подъёма и дальше чего не растёт; во сколько раз дольше после неудачи
  watch: 4,                  // с: за это время поднятая ступень должна себя показать
  force: [5, 11],            // с: перегрузка длится — переключаем и на ходу: сперва в любую паузу руки, потом сразу
  smooth: { rung: 3, load: 1 },
};
const median = (a) => { const b = Float64Array.from(a).sort(); return b.length ? b[b.length >> 1] : 0; };

/** С чего начать, пока не создано ни одного буфера. saved — чем кончилось в прошлый раз на этом же устройстве; mem, cores — если браузер их называет; bench — во сколько раз процессор медленнее настольного. */
export function guess({ saved, mem, cores, phone, bench = 1 } = {}, { rungs, loads }) {
  if (saved && saved.rung < rungs && saved.load < loads) return { rung: saved.rung, load: saved.load, why: 'как в прошлый раз' };
  let rung = 0; if (mem) rung = mem <= 2 ? 3 : mem <= 3 ? 2 : mem <= 4 ? 1 : 0; if (phone === 'android' && cores && cores <= 4) rung = Math.max(rung, 2);
  const load = bench < 2 ? 0 : bench < 3.4 ? 1 : 2; if (load === 2) rung = Math.max(rung, 1);
  return { rung: Math.min(rung, rungs - 1), load: Math.min(load, loads - 1), why: 'память ' + (mem || '?') + ', ядер ' + (cores || '?') + ', процессор ×' + bench.toFixed(1) };
}

export function createPace({ rungs, loads, rung = 0, load = 0, mode = 'auto' }) {
  const S = { rung, load, mode, ms: 0, cpu: 0, gpu: 0, capped: false, wait: PACE.wait[0], tries: 0 }, gaps = [], cpus = [], gpus = [], max = { rung: rungs - 1, load: loads - 1 }, dead = { rung: 0, load: 0 }, rest = { rung: PACE.block[0], load: PACE.block[0] }, ratio = [];
  let span = 0, hold = 0, due = 0, good = 0, last = null, up = null, left = null, stack = [];      // last — проверяем, помогла ли ступень вниз; up — поднятая ступень на испытании; left — сколько стоила ткань перед тем, как её облегчили; stack — в каком порядке опускались
  const seed = () => { stack = []; for (let i = 0; i < S.rung; i++) stack.push('rung'); for (let i = 0; i < S.load; i++) stack.push('load'); };
  const clear = () => { gaps.length = cpus.length = gpus.length = 0; span = 0; };
  const put = (k, d) => { S[k] += d; if (d > 0) stack.push(k); else { const i = stack.lastIndexOf(k); if (i >= 0) stack.splice(i, 1); } };
  const go = (why, t) => { S.tries++; hold = t + PACE.settle; due = good = 0; clear(); return { rung: S.rung, load: S.load, why }; };
  seed();

  function frame({ t, gap, cpu, gpu = 0, live, heavy = true, free = true }) {
    if (!live || gap > 250) { if (span) clear(); due = 0; return null; }                    // фон, меню, прогрев, провал длиннее четверти секунды — не игра
    if (t < hold) return null;
    gaps.push(gap); cpus.push(cpu); if (gpu > 0) gpus.push(gpu); if (gpus.length > 12) gpus.shift(); span += gap / 1000; if (gaps.length > PACE.keep) { gaps.shift(); cpus.shift(); }
    if (gaps.length < PACE.frames || span < PACE.span) return null;
    const ms = S.ms = median(gaps), c = S.cpu = median(cpus), g = S.gpu = gpus.length > 2 ? median(gpus) : 0; S.capped = ms > PACE.slow && g > 0 && Math.max(g, c) < ms * PACE.idle; const slow = ms > PACE.slow && !S.capped;
    if (heavy && left) { if (left.load === S.load - 1) ratio[left.load] = Math.min(3, Math.max(1.05, left.c / c)); left = null; }      // во сколько раз ступени отличаются — помним; сами миллисекунды — нет: телефон остыл, и они другие

    if (S.mode === 'rich') return null;                                                     // «Красивее» выбрал игрок: держим, что бы ни показал замер

    // поднятая ступень на испытании
    if (up) { if (slow) { const k = up.k; up = null; S.wait = Math.min(PACE.wait[1], S.wait * PACE.again); put(k, 1); return go('рано: ' + k + ' обратно, ждём ' + S.wait + ' с', t); } if (t > up.till) { up = null; S.wait = PACE.wait[0]; } }

    if (slow) {
      good = 0;
      if (last) {                                                                           // прошлая ступень вниз: помогла ли
        if (1 - ms / last.ms >= PACE.gain) last = null;                                      // сравниваем с тем, что было до первой впустую отданной ступени
        else if (S[last.k] >= max[last.k]) { const { k, from } = last; last = null; dead[k] = t + rest[k]; rest[k] = Math.min(PACE.block[1], rest[k] * 5); while (S[k] > from) put(k, -1); return go('не помогло: ' + k + ' как было', t); }
      }
      const can = (k) => S[k] < max[k] && t >= dead[k], k = c > ms * PACE.logic ? (can('load') ? 'load' : 'rung') : can('rung') ? 'rung' : c > ms * PACE.minor ? 'load' : null; if (!k || !can(k)) return null;
      if (!due) due = t; const over = t - due; if (!free && over < PACE.force[1] && !(free !== null && over >= PACE.force[0] && free === 'hand')) return null;   // free: true — всё стоит, 'hand' — руки нет, но камера едет, false — палец на экране
      last = last && last.k === k ? last : { k, from: S[k], ms }; left = k === 'load' && heavy ? { load: S.load, c } : null; put(k, 1); return go('медленно ' + ms.toFixed(1) + ' мс, процессор ' + c.toFixed(1), t);
    }
    due = 0; last = null;
    const calm = ms <= PACE.fast || S.capped; if (S.mode !== 'auto' || !calm || !heavy || !stack.length) { if (!calm || !heavy) good = 0; return null; }
    if (!good) good = t; if (t - good < S.wait || free !== true) return null;
    // вверх: возвращаем то, что отдали последним; ткань — только если процессор её потянет
    const roomy = (l) => c * (ratio[l] ?? PACE.heavier) <= PACE.spare; let k = stack.at(-1); if (k === 'load' && !roomy(S.load - 1)) k = stack.includes('rung') ? 'rung' : null; if (!k) { good = t; return null; }
    put(k, -1); const r = go('есть запас: ' + k + ' вверх', t); up = { k, till: t + PACE.settle + PACE.watch }; return r;
  }
  return {
    frame, get rung() { return S.rung; }, get load() { return S.load; }, state: S,
    reset() { clear(); hold = due = good = 0; last = null; },
    /** Картинка терялась: щадящий режим. Подниматься начнёт не раньше обычного срока. */
    fall(n, t = 0) { const to = Math.min(max.rung, S.rung + n); while (S.rung < to) put('rung', 1); up = last = null; return go('после потери картинки', t); },
    mode(m) { S.mode = m; if (m === 'rich') { S.rung = S.load = 0; } else if (m === 'smooth') { S.rung = Math.max(S.rung, Math.min(max.rung, PACE.smooth.rung)); S.load = Math.max(S.load, Math.min(max.load, PACE.smooth.load)); } seed(); up = last = null; dead.rung = dead.load = 0; S.wait = PACE.wait[0]; clear(); return { rung: S.rung, load: S.load, why: 'выбор игрока: ' + m }; },
    /** Что запомнить на следующий запуск: ступень, на которой игра шла ровно. */
    keep() { return up ? null : { rung: S.rung, load: S.load }; },
  };
}
