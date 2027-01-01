// load.js — файлы игры: один адрес — один запрос; что нужно сейчас, едет сразу, что пригодится — фоном, по несколько штук.
// fetch подменяется только для папки assets: GLTFLoader, ImageBitmapLoader и прямые fetch модулей получают один и тот же ответ и ничего об этом не знают.
// Без этого Safari качает файл дважды, если второй желающий пришёл, пока первый ещё едет, а мобильная сеть моргнула — и модели нет.
//   file('plates/atelier.webp') → Promise<Blob|null>      later(() => Promise) → Promise    фоновое дело в очередь
//   hurry()                                              игрок уже ждёт: очередь идёт без ограничения
//   release()                                            первый экран готов: до этого фоновая очередь стоит — оболочка считает каждый мегабайт до него

const LOAD = {
  lanes: 3,           // фоновых дел разом: больше — и они отбирают канал у того, что нужно сейчас
  hold: 45,           // с: сколько держать файл для второго желающего; дальше его отдаст кэш браузера
  tries: [.5, 1.5, 4],  // с: паузы перед повтором, если сеть моргнула
};
const base = new URL('../../../a/76346ee8/', import.meta.url).href, held = new Map(), sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
const real = globalThis.fetch?.bind(globalThis);

/** Ответ целиком, с повторами. early — запрос, который index.html отправил ещё до прихода модулей. */
async function pull(url, early) {
  for (let i = 0; ; i++) {
    try {
      const r = await (early || real(url)); early = null; if (r.ok) return { blob: await r.blob(), type: r.headers.get('content-type') || '' };
      if (r.status < 500 || i >= LOAD.tries.length) return { status: r.status };
    } catch (e) { early = null; if (i >= LOAD.tries.length) throw e; }
    await sleep(LOAD.tries[i]);
  }
}
function take(url) {
  let p = held.get(url);
  if (!p) { p = pull(url, globalThis.TWIRL_EARLY?.[url]); held.set(url, p); const drop = () => held.delete(url); p.then(() => setTimeout(drop, LOAD.hold * 1000), drop); if (globalThis.TWIRL_EARLY) delete globalThis.TWIRL_EARLY[url]; }
  return p.then((x) => (x.blob ? new Response(x.blob, { headers: { 'content-type': x.type, 'content-length': x.blob.size } }) : new Response(null, { status: x.status })));
}
if (real) globalThis.fetch = (what, opt) => { const url = what?.url || String(what), own = url.startsWith(base) && (!opt?.method || opt.method === 'GET'); return own ? take(url) : real(what, opt); };

export const file = (path) => take(base + path).then((r) => (r.ok ? r.blob() : null)).catch(() => null);

const line = []; let busy = 0, lanes = LOAD.lanes, shut = true;
export function release() { shut = false; pump(); }
export function later(job) { return new Promise((done) => { line.push({ job, done }); pump(); }); }
export function hurry() { lanes = Infinity; pump(); lanes = LOAD.lanes; }
function pump() {
  while (!shut && busy < lanes && line.length) { const { job, done } = line.shift(); busy++; Promise.resolve().then(job).catch((e) => { console.warn('фон: ' + (e?.message || e)); }).then((x) => { busy--; done(x); pump(); }); }
}
