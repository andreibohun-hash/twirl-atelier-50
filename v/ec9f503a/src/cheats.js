// Загружается отдельным модулем только из ветки shell.cheats. Сейв и события меняет игра.
import { shell } from './shell.js';
import { T } from './util.js';

const labels = {
  title: { ru: 'Инструменты', en: 'Tools' }, order: { ru: 'Заказ {1}', en: 'Order {1}' },
  go: { ru: 'Начать', en: 'Start' }, finish: { ru: 'Дошить шаг', en: 'Finish step' },
  coins: { ru: '+500 монет', en: '+500 coins' },
  unlock: { ru: 'Открыть всё', en: 'Unlock all' }, reset: { ru: 'Сбросить', en: 'Reset' },
  sure: { ru: 'Стереть всё?', en: 'Erase all?' }, stats: { ru: 'Кадр', en: 'Frame stats' },
};

export function mountCheats(api) {
  if (shell.cheats !== true || document.getElementById('atelier-tools')) return;
  const root = document.createElement('aside');
  root.id = 'atelier-tools';
  root.innerHTML = `<style>
    #atelier-tools{position:absolute;inset:0;pointer-events:none;z-index:72;font:600 13px/1.3 Manrope,system-ui,sans-serif;color:#3b2140}
    #atelier-tools *{box-sizing:border-box}
    #atelier-tools [hidden]{display:none!important}
    #atelier-tools button,#atelier-tools select{appearance:none;-webkit-appearance:none;touch-action:manipulation;cursor:pointer;font:inherit;color:inherit;background:#f4e8d6;border:none;border-radius:13px;min-height:42px;padding:5px 8px;box-shadow:0 3px #d8c29e}
    #atelier-tools button:active{transform:translateY(2px);box-shadow:none}
    #atelier-tools .pin{position:absolute;right:var(--right);top:calc(var(--top) + 60px);pointer-events:auto;min-height:32px;width:32px;padding:0;border-radius:50%;box-shadow:0 2px 4px #33203c30;color:#fcf7ee;background:#3b21408c}
    #atelier-tools .pin svg{vertical-align:middle}
    #atelier-tools .sheet-tools{position:absolute;pointer-events:auto;top:calc(var(--top) + 100px);right:var(--right);width:min(270px,calc(100% - var(--right) - var(--left)));display:grid;grid-template-columns:1fr 1fr;gap:12px 9px;padding:14px 14px 18px;background:#fcf7ee;border:1px solid #d5bc8c;border-radius:22px;box-shadow:0 10px 38px #30143644;max-height:calc(100% - var(--top) - var(--bottom) - 108px);overflow:auto}
    #atelier-tools .sheet-tools select{width:100%;text-align:center;border:1px solid #d5bc8c;color:#3b2140;background:#fff9f1;box-shadow:none}
    #atelier-tools [data-act="go"],#atelier-tools [aria-pressed="true"]{background:#08775f;color:white;box-shadow:0 3px #055340}
    #atelier-tools [data-act="reset"]{background:#ac364e;color:white;box-shadow:0 3px #822b3c}
    #atelier-tools output{position:absolute;top:calc(var(--top) + 63px);right:calc(var(--right) + 38px);max-width:calc(100% - var(--left) - var(--right) - 42px);padding:6px;border-radius:8px;color:#fcf7ee;background:#3b2140de;font:11px/1.3 monospace}
  </style>
  <button type="button" class="pin" aria-expanded="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" width="19" height="19" aria-hidden="true"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8 8l13 11M8 16 21 5"/></svg></button>
  <output hidden></output><div class="sheet-tools" hidden><select></select></div>`;
  const pin = root.querySelector('.pin'), sheet = root.querySelector('.sheet-tools');
  const select = root.querySelector('select'), stats = root.querySelector('output');
  pin.setAttribute('aria-label', T(labels.title));
  for (let n = 1; n <= api.max; n++) select.add(new Option(T(labels.order, n), String(n)));
  const fit = () => {
    const inset = api.inset?.();
    for (const edge of ['top', 'right', 'bottom', 'left']) root.style.setProperty('--' + edge, ((inset?.[edge] || 0) + 7) + 'px');
  };
  fit();
  shell.listen('viewport', fit);
  let ask = false, paused = false, tick;
  const open = (yes) => {
    ask = false; reset.textContent = T(labels.reset);
    pin.setAttribute('aria-expanded', String(yes)); sheet.hidden = !yes;
  };
  pin.onclick = () => open(sheet.hidden);
  function button(id, fn) {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.act = id; b.textContent = T(labels[id]);
    b.onclick = () => { if (!paused) fn(b); };
    sheet.append(b); return b;
  }
  for (const [id, run] of [
    ['go', () => api.order(+select.value)], ['finish', api.finish],
    ['coins', () => api.coins(500)], ['unlock', api.unlock],
  ]) button(id, () => { open(false); run(); });
  function paint() {
    clearTimeout(tick);
    if (paused || stats.hidden || document.hidden) return;
    stats.textContent = api.stats(); tick = setTimeout(paint, 450);
  }
  const stat = button('stats', (b) => {
    stats.hidden = !stats.hidden; b.setAttribute('aria-pressed', String(!stats.hidden)); paint(); open(false);
  });
  stat.setAttribute('aria-pressed', 'false');
  const reset = button('reset', (b) => {
    if (ask) { open(false); api.reset(); }
    else { ask = true; b.textContent = T(labels.sure); }
  });
  shell.listen('pause', () => { paused = true; paint(); });
  shell.listen('resume', () => { paused = false; paint(); });
  document.addEventListener('visibilitychange', paint);
  document.getElementById('frame').append(root);
}
