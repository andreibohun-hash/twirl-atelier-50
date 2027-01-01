// meter.js — что чувствует рука: путь до первого ответа, касания без ответа, задержка, самая длинная пауза на каждом экране.
// Ничего никуда не отправляет. Итог — TWIRL_ATELIER.perf(), прошлый сеанс — в localStorage, на живом телефоне — полоска по адресу #perf.
// Задержка здесь — от касания до ОТПРАВКИ первого кадра после него: когда кадр показал экран, браузер не говорит, к числу прибавьте один-два обновления экрана.
//   const m = createMeter();
//   m.mark('ready')                    отметка пути: пишется один раз
//   m.screen('cut')  m.done()          сменился экран · на этом экране игрок дошёл до результата
//   m.touch(e.timeStamp, взяла ли его игра)   m.cancel()   палец опустился · палец забрала система
//   m.frame(gap, logic, draw, gpu, q)  кадр отправлен: мс от прошлого, мс логики, мс отправки, мс до конца на видеокарте (0 — не знаем), q — режим «картинка/ткань»
//   m.report()                         всё это одним объектом

const METER = {
  pause: 100,        // мс: длиннее — игра встала, это видно глазом
  slow: 25,          // мс: дольше — кадр пропущен
  keep: 240,         // последних задержек помним
  screens: 60,       // последних экранов помним
  key: 'twirl-atelier-50.perf',
};
const median = (a) => { const b = Float64Array.from(a).sort(); return b.length ? b[b.length >> 1] : 0; }, r1 = (x) => Math.round(x * 10) / 10;

export function createMeter({ now = () => performance.now() } = {}) {
  const marks = {}, screens = [], lat = [], taps = { all: 0, lost: 0, cancel: 0 }, avg = { gap: 0, logic: 0, draw: 0, gpu: 0 };
  let cur = null, asked = null, q = '';
  const mark = (name) => { marks[name] ??= Math.round(now()); };
  return {
    mark, get q() { return q; }, avg,
    screen(s) {
      if (cur?.s === s) return; screens.push(cur = { s, t: now(), n: 0, sum: 0, slow: 0, worst: 0, at: 0, taps: 0, lost: 0, first: null, done: false }); if (screens.length > METER.screens) screens.shift();
    },
    done() { if (cur) cur.done = true; },
    touch(raw, taken) {
      taps.all++; if (cur) cur.taps++; mark('touch'); if (!taken) { taps.lost++; if (cur) cur.lost++; return; }
      mark('taken'); const t = now(), at = raw > 0 && raw <= t + 1 ? raw : t; asked = asked == null ? at : Math.min(asked, at); if (cur?.first && cur.first.back == null) cur.first.back = Math.round(at - cur.first.end);
    },
    cancel() { taps.cancel++; },
    /** gap = 0 — первый кадр после фона или простоя: мерить не от чего. */
    frame(gap, logic, draw, gpu = 0, mode = '') {
      q = mode; const t = now(); mark('frame');
      if (asked != null) { lat.push(t - asked); if (lat.length > METER.keep) lat.shift(); asked = null; mark('answer'); }
      if (!cur || !gap) return; cur.n++; cur.sum += gap; if (gap > METER.slow) cur.slow++; if (gap > cur.worst) { cur.worst = gap; cur.at = t - cur.t; cur.mode = mode; }
      if (gap > METER.pause && !cur.first) cur.first = { ms: Math.round(gap), at: Math.round(t - cur.t), mode, end: t, back: null };
      const k = gap > 250 ? 0 : .05; avg.gap += (gap - avg.gap) * (avg.gap ? k : 1); avg.logic += (logic - avg.logic) * (avg.logic ? k : 1); avg.draw += (draw - avg.draw) * (avg.draw ? k : 1); if (gpu) avg.gpu += (gpu - avg.gpu) * (avg.gpu ? .2 : 1);
    },
    report() {
      const gap = (a, b) => (marks[a] != null && marks[b] != null ? marks[b] - marks[a] : null), path = { ready: marks.ready ?? null, think: gap('ready', 'touch'), taken: gap('touch', 'taken'), answer: gap('taken', 'answer'), result: gap('touch', 'fabric') };   // мс: запуск → можно играть · думал · касание → игра взяла · → отправлен ответный кадр · касание → первая ткань на платье
      const seen = screens.filter((s) => s.n), worst = seen.reduce((a, s) => (s.worst > (a?.worst || 0) ? s : a), null);
      return {
        path, marks: { ...marks }, taps: { ...taps }, answer: { n: lat.length, median: r1(median(lat)), worst: r1(lat.length ? Math.max(...lat) : 0), what: 'касание → отправка кадра, мс' }, worst: worst && { screen: worst.s, ms: Math.round(worst.worst), at: Math.round(worst.at), mode: worst.mode },
        now: { fps: avg.gap ? Math.round(1000 / avg.gap) : 0, gap: r1(avg.gap), logic: r1(avg.logic), draw: r1(avg.draw), gpu: r1(avg.gpu), mode: q },
        screens: seen.map((s) => ({ screen: s.s, sec: r1((s.sum) / 1000), frames: s.n, ms: r1(s.sum / s.n), slow: s.slow, worst: Math.round(s.worst), at: Math.round(s.at), mode: s.mode, taps: s.taps, lost: s.lost, done: s.done, ...(s.first && { pause: { ms: s.first.ms, at: s.first.at, mode: s.first.mode, next: s.first.back } }) })),
      };
    },
    /** Прошлый сеанс — на случай, если телефон закрыл страницу сам. */
    keep() { try { localStorage.setItem(METER.key, JSON.stringify(this.report())); } catch { /* нет хранилища */ } },
    last() { try { return JSON.parse(localStorage.getItem(METER.key) || 'null'); } catch { return null; } },
  };
}

/** Полоска для живого телефона (#perf): что держится сейчас и худшее за сеанс. Касаний не ловит; кнопка — весь отчёт в буфер обмена. */
export function createStrip(root, meter, more = () => '') {
  const el = document.createElement('pre'); el.style.cssText = 'position:absolute;left:6px;top:46%;z-index:98;margin:0;padding:6px 8px;border-radius:8px;background:rgba(28,14,33,.82);color:#fdf2dd;font:500 10.5px/1.45 ui-monospace,Menlo,monospace;white-space:pre;pointer-events:none'; const chip = document.createElement('button'); chip.textContent = 'копировать'; chip.style.cssText = 'position:absolute;left:6px;top:calc(46% - 34px);z-index:98;height:30px;padding:0 12px;border:0;border-radius:8px;background:rgba(28,14,33,.82);color:#e6cc92;font:500 11px/1 ui-monospace,Menlo,monospace'; root.append(el, chip);
  const f = (x) => String(x).replace('.', ','), paint = () => {
    const r = meter.report(), n = r.now, w = r.worst;
    el.textContent = `${n.fps} к/с · логика ${f(n.logic)} · отправка ${f(n.draw)}${n.gpu ? ' · видеокарта ' + f(n.gpu) : ''}\n${more()}\nкасаний ${r.taps.all}, без ответа ${r.taps.lost} · ответ ${f(r.answer.median)}, худший ${f(r.answer.worst)} мс` + (w ? `\nпауза ${w.ms} мс — ${w.screen}, ${f(r1(w.at / 1000))} с` : '');
  };
  setInterval(paint, 500); paint();
  chip.addEventListener('click', async () => { try { await navigator.clipboard.writeText(JSON.stringify({ ua: navigator.userAgent, dpr: devicePixelRatio, mode: more(), ...meter.report() })); chip.textContent = 'скопировано'; setTimeout(() => { chip.textContent = 'копировать'; }, 1200); } catch { /* буфер закрыт */ } });
  return el;
}
