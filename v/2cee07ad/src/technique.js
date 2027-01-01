// Рабочий стол одного приёма. Координаты инструментов и руки в квадрате 320 × 320.
// Общие часы игры замирают при сворачивании. Ввод не зависит от частоты кадров.
import { T, clamp } from './util.js';
import { techniquesA } from './techniques-a.js';
import { techniquesB } from './techniques-b.js';

export const techniques = { ...techniquesA, ...techniquesB };
const COPY = {
  first: { ru: 'Новый приём', en: 'New skill' },
  practice: { ru: 'Практика', en: 'Practice' },
  level: { ru: 'Заказ {1} из {2}', en: 'Order {1} of {2}' },
  solved: { ru: 'Ручная работа · +{1} монет', en: 'Handmade · +{1} coins' },
  helped: { ru: 'Помощница закончила работу', en: 'Your assistant finished the job' },
  help: { ru: 'Поручить помощнице', en: 'Let my assistant finish' },
  tip: { ru: '+{1} монет за ручную работу', en: '+{1} coins for doing it yourself' },
  back: { ru: 'К списку', en: 'All skills' },
  try: { ru: 'Тренировка', en: 'Practice session' },
  done: { ru: 'Приём освоен!', en: 'Skill complete!' },
  reset: { ru: 'Сначала', en: 'Try again' },
};
const el = (tag, cls, label) => {
  const b = document.createElement(tag);
  b.className = 'tc-' + cls;
  if (label) b.textContent = label;
  return b;
};

// Та же последовательность точек ведёт и руку, и помощницу, и бота.
export function stroke(tool, state) {
  const path = tool.guide(state);
  if (!path?.length) return false;
  tool.input(state,'down',...path[0]);
  for (const p of path.slice(1)) tool.input(state,'move',...p);
  tool.input(state,'up',...path.at(-1));
  return true;
}
function point(path, f) {
  const pos = (path.length - 1) * f, a = Math.floor(pos), b = Math.ceil(pos);
  return path[a].map((x,i) => x + (path[b][i] - x) * (pos - a));
}

export function createTechnique(ctx, order, clock, paused) {
  const tool = techniques[order.technique], info = ctx.core.techniqueInfo(order);
  const title = T(tool.title), hint = T(tool.hint);
  const root = el('section','desk'), sheet = el('div','sheet');
  root.setAttribute('role','dialog'); root.setAttribute('aria-label',title);
  const meta = el('div','meta'), bar = el('div','bar'), fill = el('i','fill');
  meta.append(el('span','num',T(COPY.level, order.n, info.total)), el('span','badge',T(info.first ? COPY.first : COPY.practice)));
  const work = el('div','work'), board = el('canvas','board'), hand = el('img','hand');
  const paid = !ctx.practice && info.bonus > 0;
  const label = el('p','hint',hint), message = el('p','message',ctx.practice ? T(COPY.try) : paid ? T(COPY.tip,info.bonus) : '');
  hand.src = new URL('../../../a/cc7854e4/ui/hand_point.webp',import.meta.url).href; hand.alt = ''; hand.hidden = true;
  board.width = board.height = 640; board.setAttribute('aria-label',hint);
  const g = board.getContext('2d');
  const controls = el('div','buttons'), retry = el('button','reset',T(COPY.reset)), help = el('button','help',T(ctx.practice ? COPY.back : COPY.help));
  retry.type = help.type = 'button'; controls.append(retry,help);
  bar.append(fill); work.append(board,hand);
  sheet.append(meta,el('h2','title',title),label,work,bar,message,controls); root.append(sheet);
  document.getElementById('ui').append(root);
  let state = tool.init(order.n), pointer = null, last = clock(), done = false, auto = false;
  let left = false, finishedAt = 0, paintedAt = -1, path, px = 0, py = 0, resolve;
  const result = new Promise(r => { resolve = r; });
  const sound = id => ctx.audio?.play(id);
  function paint(t) {
    paintedAt = t;
    g.save(); g.setTransform(2,0,0,2,0,0);
    g.clearRect(0,0,320,320); tool.draw(g,state,t); g.restore();
    fill.style.transform = 'scaleX(' + clamp(tool.progress(state)) + ')';
  }
  function finish() {
    done = true; finishedAt = clock(); root.classList.add('tc-done'); hand.hidden = true;
    message.textContent = T(auto ? COPY.helped : paid ? COPY.solved : COPY.done, info.bonus);
    help.disabled = retry.disabled = true;
    sound('perfect'); ctx.haptic?.('pop');
  }
  function change(kind,x,y) {
    const before = tool.progress(state);
    tool.input(state,kind,x,y); last = clock(); path = null; hand.hidden = true;
    const value = tool.progress(state);
    if ((kind === 'up' || kind === 'cancel') && value >= 1) finish();
    else if (value > before && value - before > .035) { sound('pin'); ctx.haptic?.('tick'); }
    else if (kind === 'down') sound('tap');
    paint(last);
  }
  function cancel() {
    if (pointer == null) return;
    pointer = null; change('cancel',px,py);
  }
  function handle(e) {
    if (done || left || paused()) return;
    if (e.type === 'pointerdown') {
      if (pointer != null || e.button !== 0) return;
      pointer = e.pointerId;
      try { board.setPointerCapture(pointer); } catch { /* Системный жест мог уже забрать палец. */ }
    }
    if (pointer !== e.pointerId) return;
    if (e.type === 'pointercancel' || e.type === 'lostpointercapture') return cancel();
    const r = board.getBoundingClientRect();
    px = clamp((e.clientX-r.left)/r.width)*320; py = clamp((e.clientY-r.top)/r.height)*320;
    if (e.type === 'pointerup') pointer = null;
    change(e.type.slice(7), px, py);
  }
  for (const ev of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture']) board.addEventListener(ev,handle);
  function assist(bot = false) {
    if (done || left) return;
    cancel(); auto = !bot;
    // Даже если игрок оставил незаконченный жест, помощница начинает с цельной детали.
    if (!bot) state = tool.init(order.n);
    for (let i=0; i<16 && tool.progress(state)<1; i++) if (!stroke(tool,state)) break;
    paint(clock()); finish();
  }
  ctx.ui.press(help,()=>{ if (pointer == null && !paused()) { if (ctx.practice) resolve(null); else assist(); } });
  ctx.ui.press(retry,()=>{
    if (done || pointer != null || paused()) return;
    state = tool.init(order.n); path = null; hand.hidden = true; last = clock(); paint(last);
  });
  const update = (_,t) => {
    if (left) return;
    if (done) {
      if (t >= finishedAt + .86) resolve(auto ? 'assisted' : order.technique);
      return;
    }
    // В покое двигаются пар и подсветка. Касания рисуем сразу, без ограничения.
    if (t - paintedAt >= 1 / 30) paint(t);
    if (pointer != null || t < last + .85) return;
    path ??= tool.guide(state);
    if (!path?.length) return;
    const u = (t-last-.85) % 2.45;
    hand.hidden = u > 1.94;
    const [x,y] = point(path,clamp((u-.24)/1.44));
    hand.style.left = (x/3.2)+'%'; hand.style.top = (y/3.2)+'%';
    hand.style.setProperty('--press',u>.16 && u<1.68?'.9':'1');
  };
  paint(last);
  return { result, update, cancelTechnique:cancel, auto:()=>assist(true), pointer(){},
    guide:()=>done ? [] : tool.guide(state), progress:()=>tool.progress(state),
    leave() { left=true; root.remove(); resolve(null); } };
}
