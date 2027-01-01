// turn.js — порции. Мир собирается под живым столом: за кадр делаем не больше SLICE мс и отдаём ход браузеру, чтобы рука, печать и письмо двигались.
// Игрок уже ждёт — идём подряд, но браузер всё равно успевает показать кадр.
//   const turn = createTurn({ calm, hurry });   await turn()       — между кусками: порция кончилась — уступить кадр, нет — сразу дальше
//                                               await turn(true)   — уступить в любом случае: впереди кусок, который не режется
// Ролик, родное окно, фон — стоим вместе с игрой (util.js, halt).
import { frame } from './prove.js';
import { going } from '../util.js';

const SLICE = 6;         // мс работы за кадр, пока игрок занят своим
const RUSH = 30;         // мс подряд, когда он уже ждёт
const HOLD = 1200;       // мс: столько ждём одного касания. Дальше работаем и под пальцем: мир понадобится и тому, кто письмо не выпускает

export function createTurn({ calm = () => true, hurry = () => true } = {}) {
  const { port1, port2 } = new MessageChannel(), line = []; port1.onmessage = () => line.shift()?.(); let t0 = performance.now(), held = 0;   // held — сколько уже ждали этот палец
  return async function turn(big = false) {
    const n = performance.now(), fast = hurry(); if (!big && n - t0 < (fast ? RUSH : SLICE)) return;
    if (fast) { await new Promise((r) => { line.push(r); port2.postMessage(0); }); await going(); }
    else for (;;) { const a = performance.now(); await frame(); if (hurry() || calm()) { held = 0; break; } if ((held += Math.min(100, performance.now() - a)) > HOLD) break; }
    t0 = performance.now();
  };
}
