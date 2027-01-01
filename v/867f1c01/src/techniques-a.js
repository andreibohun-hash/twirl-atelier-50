// Восемь приёмов на портновском столе. Координаты в пикселях поля 320×320.
// Всё положение работы хранится в s. Картинка и подсказка его только читают.
import { TAU, clamp, lerp, mulberry32 } from './util.js';

const FEEL = {
  touch: 29,         // радиус захвата булавки, бусины, бегунка
  align: 11,         // допуск узора на стыке
  steam: 26,         // полоса утюга от середины подошвы
  pinch: .64,        // какую долю защипа довести рукой
  weave: 22,         // поперечный люфт иглы над прорехой
  track: 27,         // насколько далеко от молнии уходит палец
  stamp: 30,         // штамп приклеивается к центру прорези
};
const range = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
const near = (x, y, p, r = FEEL.touch) => Math.hypot(x - p[0], y - p[1]) <= r;
const doneCount = s => s.done / s.goal;
const walk = (a, b) => [a, b].map(p => [...p]);

// Захват один. Отпущенную точку тоже обрабатываем, даже если ни одного move не было.
// Отмена сбрасывает временный жест. Закреплённые стежки и участки работы остаются.
function technique(title, hint, init, next, start, drag, draw, progress = doneCount) {
  return {
    title, hint, init, progress,
    input(s, kind, x, y) {
      if (kind === 'cancel' || progress(s) >= 1) { s.hand = null; return; }
      if (kind === 'down') {
        const grip = start(s, x, y);
        s.hand = grip ? { x, y, ...grip } : null;
      } else if (s.hand && (kind === 'move' || kind === 'up')) {
        const h = s.hand;
        drag(s, h, x, y, kind === 'up');
        h.x = x; h.y = y;
        if (kind === 'up' || progress(s) === 1) s.hand = null;
      }
    },
    guide: s => progress(s) === 1 ? [[160, 160]] : next(s),
    draw(g, s, t) {
      g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
      table(g); draw(g, s, t); g.restore();
    },
  };
}

// Раппорт на трёх лентах. Можно начать с любой, хватая правую половину где угодно.
const lane = i => 65 + i * 95;
const match = technique(
  { ru: 'Стыковка узора', en: 'Pattern match' },
  { ru: 'Двигай правые ленты вверх и вниз, совмещая цветы', en: 'Slide the right halves up or down to match the flowers' },
  n => ({ done: 0, goal: 3, shifts: range(3, i => (i + n) % 2 ? 26 + (n + i * 7) % 12 : -34 + (n + i * 3) % 9), tint: n % 3 }),
  s => {
    const i = s.shifts.findIndex(Boolean), dy = s.shifts[i];
    return [[230, lane(i) + dy / 2], [230, lane(i) - dy / 2]];
  },
  (s, x, y) => {
    const i = Math.round((y - lane(0)) / 95);
    return x >= 136 && s.shifts[i] && { i, y0: y, offset: s.shifts[i], start: s.shifts[i] };
  },
  (s, h, x, y, up) => {
    // Узор цепляется за стык даже при быстром взмахе мимо середины.
    h.offset = Math.sign(h.start) * clamp(Math.abs(h.start) + Math.sign(h.start) * (y - h.y0), 0, 39);
    if (!up) return;
    if (Math.abs(h.offset) <= FEEL.align) { s.shifts[h.i] = 0; s.done++; }
    else s.shifts[h.i] = h.offset;
  },
  drawMatch
);

// Складка исчезает только там, где прошла горячая подошва. Промежутки между
// отсчётами пальца тоже гладят, в том числе при широком быстром взмахе.
const iron = technique(
  { ru: 'Горячий утюг', en: 'Press the silk' },
  { ru: 'Проведи утюгом вдоль каждого залома', en: 'Glide the iron along each crease' },
  n => {
    const count = 4 + (n >> 2) % 2, rnd = mulberry32(n);
    const lines = range(count, i => {
      const base = 62 + i * 196 / (count - 1), slope = 34 * rnd() - 17, bend = 5 + 6 * rnd();
      return range(17, j => {
        const u = j / 16;
        return [54 + u * 212, base + slope * (2 * u - 1) + bend * Math.sin(Math.PI * u * 2), false];
      });
    });
    return { done: 0, goal: lines.length * lines[0].length, lines, backwards: n % 3 === 1 };
  },
  s => {
    const i = s.lines.findIndex(row => row.some(p => !p[2]));
    const row = s.lines[i].map(([x, y]) => [x, y]);
    return (i + s.backwards) % 2 ? row.reverse() : row;
  },
  () => ({}),
  (s, h, x, y) => {
    const dx = x - h.x, dy = y - h.y, d2 = dx * dx + dy * dy;
    if (!d2) return;
    for (const row of s.lines) {
      let left = 0;
      for (const p of row) if (!p[2]) {
        const u = clamp(((p[0] - h.x) * dx + (p[1] - h.y) * dy) / d2);
        if (near(h.x + u * dx, h.y + u * dy, p, FEEL.steam)) { p[2] = true; s.done++; }
        else left++;
      }
      if (left === 1) { row.find(p => !p[2])[2] = true; s.done++; }
    }
  },
  drawIron
);

// Встречные защипы на юбке. Под пальцем край плиссе поднимается и ложится на метку.
function fold(s, i) {
  const centre = 160 + ((s.reverse ? s.goal - 1 - i : i) - (s.goal - 1) / 2) * 247 / s.goal;
  const dir = (i + s.left) % 2 ? -1 : 1;
  return [[centre - dir * 22, 177], [centre + dir * 22, 177]];
}
const pleat = technique(
  { ru: 'Плиссе', en: 'Pleats' },
  { ru: 'По очереди подтяни ткань от булавки к метке', en: 'Pull each pin across to the chalk mark' },
  n => ({ done: 0, goal: 4 + (n >> 3) % 2, reverse: !!(n % 3), left: (n >> 1) % 2 }),
  s => fold(s, s.done),
  (s, x, y) => {
    const [a, b] = fold(s, s.done);
    return Math.abs(x - a[0]) <= 31 && y > 62 && y < 275 && { offset: x, width: b[0] - a[0], lift: 0 };
  },
  (s, h, x, y, up) => {
    h.lift = clamp((x - h.offset) / h.width);
    if (up && h.lift >= FEEL.pinch) s.done++;
  },
  drawPleat
);

// Нить выходит из одного отверстия. Затягиваем её, когда игла входит в другое.
const stitches = [[0, 2, 1, 3, 0], [1, 0, 3, 2, 1], [2, 0, 1, 3, 2], [0, 1, 2, 3, 0]];
const buttonPath = s => walk(s.holes[s.seq[s.done]], s.holes[s.seq[s.done + 1]]);
const buttons = technique(
  { ru: 'Пуговица', en: 'Sew a button' },
  { ru: 'Проведи иглу в подсвеченное отверстие', en: 'Pull the needle into the glowing hole' },
  n => {
    const angle = (n % 5 - 2) * .17 - Math.PI * .75;
    return { done: 0, goal: 4, seq: [...stitches[n % 4]], holes: range(4, i => [160 + 54 * Math.cos(angle + i * TAU / 4), 160 + 54 * Math.sin(angle + i * TAU / 4)]) };
  },
  buttonPath,
  (s, x, y) => {
    const [a, b] = buttonPath(s), dir = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const eye = [a[0] - 33 * Math.cos(dir), a[1] - 33 * Math.sin(dir)];
    return (near(x, y, a) || near(x, y, eye)) && {};
  },
  (s, h, x, y) => {
    if (near(x, y, buttonPath(s)[1], 28)) { s.done++; s.hand = null; }
  },
  drawButtons
);

// Штопка змейкой. Можно пройти все ряды одним непрерывным движением.
// Игла проходит то над нитью основы, то под ней. У края разворачивается.
function rowPath(s, i) {
  const y = 110 + i * 100 / (s.goal - 1), reverse = (i + s.left) % 2;
  return [[reverse ? 239 : 81, y], [reverse ? 81 : 239, y]];
}
const mend = technique(
  { ru: 'Штопка', en: 'Darning' },
  { ru: 'Веди нить змейкой от края к краю прорехи', en: 'Weave back and forth across the tear' },
  n => ({ done: 0, goal: 5 + (n >> 2) % 2, left: (n >> 1) % 2, warps: 8 + (n >> 1) % 3 }),
  s => rowPath(s, s.done),
  (s, x, y) => near(x, y, rowPath(s, s.done)[0], 38) && { span: 0 },
  (s, h, x, y) => {
    const [a, b] = rowPath(s, s.done);
    if (Math.abs(y - a[1]) > FEEL.weave) return;
    h.span = clamp((x - a[0]) / (b[0] - a[0]));
    if (h.span >= .89) { s.done++; h.span = 0; }
  },
  drawMend
);

// Зубцы смыкаются только за бегунком. Нельзя замкнуть молнию поперёк изгиба.
// Частые короткие отрезки внутри одного события не дают потерять быстрое движение.
const zip = technique(
  { ru: 'Потайная молния', en: 'Zip it up' },
  { ru: 'Веди бегунок по изгибу молнии до самого верха', en: 'Pull the slider all the way up the curved zip' },
  n => {
    const amp = (n % 3 ? -1 : 1) * (37 + n % 10), phase = (n % 5 - 2) * .18;
    return { done: 0, goal: 48, track: range(49, i => [160 + amp * Math.sin(TAU * i / 48 + phase), 275 - i * 4.875]) };
  },
  s => s.track.slice(s.done).map(p => [...p]),
  (s, x, y) => near(x, y, s.track[s.done], 40) && {},
  (s, h, x, y) => {
    const steps = Math.ceil(Math.hypot(x - h.x, y - h.y) / 4);
    for (let i = 1; i <= steps && s.done < s.goal; i++) {
      const u = lerp(h.x, x, i / steps), v = lerp(h.y, y, i / steps);
      while (s.done < s.goal && v <= s.track[s.done + 1][1] + 4 && near(u, v, s.track[s.done + 1], FEEL.track)) s.done++;
      if (s.done > s.goal - 4 && near(u, v, s.track[s.goal], 20)) s.done = s.goal;
    }
  },
  drawZip
);

// Выбрать бусины по образцу. Цвет продублирован огранкой и силуэтом.
const bowl = i => [58 + i * 102, 254];
const pearls = technique(
  { ru: 'Жемчужное колье', en: 'Pearl necklace' },
  { ru: 'Нажимай на бусины в порядке, показанном сверху', en: 'Tap the beads in the order shown above' },
  n => {
    const rnd = mulberry32(n), goal = 5 + (n >> 2) % 2, pattern = [n % 3];
    for (let i = 1; i < goal; i++) pattern.push((pattern[i - 1] + 1 + (rnd() > .5 ? 1 : 0)) % 3);
    return { done: 0, goal, pattern };
  },
  s => [bowl(s.pattern[s.done])],
  (s, x, y) => {
    const bead = [0, 1, 2].find(i => near(x, y, bowl(i), 45));
    return bead != null && { bead };
  },
  (s, h, x, y, up) => {
    if (up && h.bead === s.pattern[s.done] && near(x, y, bowl(h.bead), 48)) s.done++;
  },
  drawPearls
);

// Для каждого оттиска переносим штамп с подушечки на свободную прорезь трафарета.
const pad = [160, 266];
const stencil = technique(
  { ru: 'Печатный узор', en: 'Stencil printing' },
  { ru: 'Переноси штамп с подушечки на каждый цветок', en: 'Drag the stamp from the ink pad to each flower' },
  n => {
    const rnd = mulberry32(n), goal = 5 - (n >> 3) % 2;
    const marks = range(goal, i => [50 + 220 * i / (goal - 1), 111 + (36 + 12 * rnd()) * ((i + n) % 2 ? -1 : 1)]);
    return { done: 0, goal, marks, filled: range(goal, () => false), petals: 5 + n % 3 };
  },
  s => walk(pad, s.marks[s.filled.indexOf(false)]),
  (s, x, y) => near(x, y, pad, 53) && {},
  (s, h, x, y, up) => {
    if (!up) return;
    const i = s.marks.findIndex((p, i) => !s.filled[i] && near(x, y, p, FEEL.stamp));
    if (i >= 0) { s.filled[i] = true; s.done++; }
  },
  drawStencil
);

export const techniquesA = { match, iron, pleat, buttons, mend, zip, pearls, stencil };

// ───────────── Мастерская ─────────────
// Цвета от кромки в тени до освещённого гребня. Объём резких краёв даёт
// вторая кромка со сдвигом, мягких — полупрозрачный градиент без фильтров.
const sea = ['#104650', '#10857e', '#41bab0', '#91e0c3'];
const berry = ['#6b2248', '#b9335b', '#e86882', '#ffbba4'];
const honey = ['#8a452d', '#df923e', '#ffc963', '#fff0b6'];
const ivory = ['#b47262', '#edb899', '#ffe8c9', '#fffbed'];
const shadow = '#46172e50', light = '#fff9df', gold = '#ffcb5b';
function stops(gr, colors) {
  colors.forEach((v, i) => gr.addColorStop(i / (colors.length - 1), v));
  return gr;
}
function silk(g, x, y, w, h, ...colors) { return stops(g.createLinearGradient(x, y, x + w, y + h), colors); }
function brass(g, x, y, w, h) { return silk(g, x, y, w, h, honey[0], gold, light, '#ef9d3e', '#ffde8d', honey[0]); }
function paint(g, fill, edge, width = 1) {
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (edge) { g.lineWidth = width; g.strokeStyle = edge; g.stroke(); }
}
function oval(g, x, y, a, b, color, edge, w, angle = 0) {
  g.beginPath(); g.ellipse(x, y, a, b, angle, 0, TAU); paint(g, color, edge, w);
}
function disk(g, x, y, r, color, edge, w) { oval(g, x, y, r, r, color, edge, w); }
function box(g, x, y, w, h, r, color, edge, width) {
  g.beginPath(); g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  paint(g, color, edge, width);
}
function line(g, a, b, ink, width) {
  g.beginPath(); g.moveTo(...a); g.lineTo(...b); paint(g, null, ink, width);
}
function chain(g, points, ink, width, fill) {
  g.beginPath(); g.moveTo(...points[0]); for (let i = 1; i < points.length; i++) g.lineTo(...points[i]);
  if (fill) g.closePath(); paint(g, fill, ink, width);
}
function cord(g, a, b, tint, width) {
  line(g, a, b, tint[0], width + 2); line(g, a, b, tint[2], width);
  line(g, [a[0], a[1] - width * .18], [b[0], b[1] - width * .18], tint[3], width * .32);
}
function table(g) {
  g.fillStyle = silk(g, 0, 0, 80, 320, '#fff0ce', '#ffdebb', '#efaf8e'); g.fillRect(0, 0, 320, 320);
  for (let y = 28; y < 320; y += 84) {
    g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(95, y - 10, 145, y + 9, 320, y - 4);
    paint(g, null, '#b36d4727', 1.4);
  }
  g.lineCap = 'round';
}
function patch(g, x, y, w, h, c, r = 12) {
  box(g, x + 2, y + 6, w, h, r, '#58213427'); box(g, x, y + 3, w, h, r, c[0]);
  box(g, x, y, w, h, r, silk(g, x, y, w * .87, h * .6, c[1], c[2], c[1], c[0], c[1]), c[0], 1.2);
  g.save(); g.clip();
  g.beginPath(); for (let a = 0; a <= h; a += 3) { g.moveTo(x, y + a); g.lineTo(x + w, y + a); }
  paint(g, null, '#fff2ce16', .8); g.restore();
  g.setLineDash([4, 4]); box(g, x + 6, y + 6, w - 12, h - 12, Math.max(r - 6, 3), null, '#ffe6adad', 1.4); g.setLineDash([]);
}
function jewel(g, x, y, r, c) {
  disk(g, x + 1, y + 2, r + .7, shadow);
  disk(g, x, y, r, stops(g.createRadialGradient(x - r * .34, y - r * .44, 0, x, y, r), [light, c[3], c[2], c[1], c[0]]));
  oval(g, x - r * .28, y - r * .45, r * .28, r * .16, '#ffffffea', null, 0, -.54);
}
function glow(g, x, y, r, t) {
  const size = r + 4 + 2 * Math.sin(t * 5);
  disk(g, x, y, size, '#ffdf6345', '#55203d54', 5); disk(g, x, y, size, null, gold, 3);
  disk(g, x, y, size - 2, null, light, 1.5);
}
// Стрелка показывает направление, её основание остаётся в стороне от пальца.
function chevron(g, x, y, angle, scale = 1) {
  g.save(); g.translate(x, y); g.rotate(angle); g.scale(scale, scale);
  chain(g, [[-5, -8], [4, 0], [-5, 8]], '#5b243e8a', 8);
  chain(g, [[-5, -8], [4, 0], [-5, 8]], light, 4); g.restore();
}
function bloom(g, x, y, r, count, ink, border, centre) {
  g.save(); g.translate(x, y); g.scale(r / 32, r / 32);
  for (let k = 0; k < count; k++) {
    g.rotate(TAU / count);
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-22, -18, -9, -34, 0, -30);
    g.bezierCurveTo(9, -34, 22, -18, 0, 0); paint(g, ink, border, 1.3);
    if (centre) line(g, [0, -6], [0, -17], '#fff0d594', 2);
  }
  disk(g, 0, 0, 9, ink);
  if (centre) { disk(g, 0, 0, 8, centre, border, 1.6); disk(g, -2, -3, 2.7, light); }
  g.restore();
}

function drawMatch(g, s, t) {
  for (let i = 0; i < s.goal; i++) {
    const y = lane(i), offset = s.hand?.i === i ? s.hand.offset : s.shifts[i];
    const c = [sea, berry, sea][(i + s.tint) % 3], closed = !s.shifts[i];
    patch(g, 15, y - 41, 290, 82, c);
    for (const dir of [-1, 1]) {
      g.save(); g.beginPath(); g.rect(dir < 0 ? 23 : 160, y - 34, 137, 68); g.clip();
      g.translate(160, y + (dir === 1 ? offset : 0));
      for (const sign of [-1, 1]) {
        g.save(); g.scale(sign, 1);
        g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(38, -26, 50, 23, 100, -4); paint(g, null, gold, 2);
        for (const [x, v, a] of [[43, -11, -.9], [54, 13, .9], [76, -6, -.65]]) oval(g, x, v, 12, 4.7, '#c6e7ad', '#ffdc91', 1, a);
        bloom(g, 93, -3, 14, 5, '#ffc89a', light, honey[1]); g.restore();
      }
      bloom(g, 0, 0, 31, 5 + i, c === berry ? '#ffd4ad' : '#f39293', light, gold);
      g.restore();
    }
    line(g, [160, y - 38], [160, y + 38], closed ? '#f5bc63' : shadow, closed ? 1 : 3);
    if (closed) jewel(g, 160, y, 7, honey);
    else {
      const cy = y + offset * .42;
      glow(g, 279, cy, 10, t); chevron(g, 279, cy, -Math.sign(offset) * Math.PI / 2, .75);
    }
  }
}

function drawIron(g, s, t) {
  patch(g, 15, 17, 290, 282, sea, 23);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) {
    const x = 43 + 45 * i + (j % 2) * 9, y = 51 + 53 * j;
    oval(g, x - 3, y, 5, 2.7, '#fff1ab73', null, 0, .9); oval(g, x + 3, y - 1, 5, 2.7, '#fff1ab73', null, 0, -.9);
  }
  // Две грани залома сходят на нет к обоим концам каждого неглаженого отрезка.
  for (const row of s.lines) {
    let start = 0;
    while (start < row.length) {
      if (row[start][2]) { start++; continue; }
      let end = start;
      while (end + 1 < row.length && !row[end + 1][2]) end++;
      const high = i => (12 + 4 * Math.sin(i * .83)) * Math.min(1, (i - start + 1) / 4, (end - i + 1) / 4);
      for (const [rise, ink] of [[1.45, '#03212b36'], [.84, '#05253b58'], [.33, '#04203896'], [-1.17, '#bcffde38'], [-.7, '#c6ffdb57'], [-.27, '#dcffe49b']]) {
        g.beginPath(); g.moveTo(row[start][0] - 12, row[start][1]);
        for (let i = start; i <= end; i++) g.lineTo(row[i][0], row[i][1] + high(i) * rise);
        g.lineTo(row[end][0] + 12, row[end][1]);
        for (let i = end; i >= start; i--) g.lineTo(row[i][0], row[i][1]);
        paint(g, ink);
      }
      start = end + 1;
    }
  }
  const pos = s.hand ? [s.hand.x, s.hand.y] : s.done === s.goal ? [269, 265] : iron.guide(s)[0];
  g.save(); g.translate(...pos); g.rotate(-.27);
  if (s.hand) for (let i = 0; i < 3; i++) {
    const u = (t + .33 * i) % 1;
    g.beginPath(); g.moveTo(16 * (i - 1), -32);
    g.quadraticCurveTo(16 * (i - 1) + Math.sin(t * 7) * 9, -50, 18 * (i - 1), -49 - u * 25);
    g.globalAlpha = .68 * (1 - u); paint(g, null, light, 4); g.globalAlpha = 1;
  }
  for (const [y, color] of [[7, shadow], [3, '#4e4b59'], [0, silk(g, -26, 0, 56, 0, '#acacad', light, '#8a97aa', '#ffe7b9')], [-3, silk(g, -22, 0, 44, 0, berry[0], berry[2], berry[1])]]) {
    g.save(); g.translate(0, y); if (y === -3) g.scale(.86, .86);
    g.beginPath(); g.moveTo(0, -43); g.quadraticCurveTo(34, -22, 26, 31);
    g.quadraticCurveTo(0, 41, -26, 31); g.quadraticCurveTo(-34, -22, 0, -43); paint(g, color); g.restore();
  }
  disk(g, 0, -21, 4, '#ffd476', berry[0], 1.5);
  box(g, -9, -12, 20, 42, 9, shadow);
  box(g, -10, -14, 19, 40, 8, silk(g, -10, 0, 19, 0, '#a35f48', light, '#ffe2b6', '#aa7051'));
  g.restore();
}

function drawPleat(g, s, t) {
  // У пояса складки сходятся, к подолу раскрываются. Грань следует за защипом.
  const skirt = y => [[56, 49 + y], [264, 49 + y], [304, 270 + y], [259, 277 + y], [160, 283 + y], [61, 277 + y], [16, 270 + y]];
  chain(g, skirt(7), null, 0, shadow);
  chain(g, skirt(0), berry[0], 2, silk(g, 50, 50, 225, 214, berry[2], berry[1], berry[2], berry[0]));
  g.save(); g.clip();
  const skirtX = (x, v) => 160 + (x - 160) * v;
  for (let i = 0; i < s.goal; i++) {
    const [a, b] = fold(s, i), lifted = i < s.done ? 1 : i === s.done ? s.hand?.lift || 0 : 0;
    const edge = lerp(a[0], b[0], lifted), from = a[0], tip = [skirtX(edge, .78), 52], end = [skirtX(edge, 1.17), 286];
    if (lifted) {
      line(g, tip, end, '#4d102a66', 7);
      const grad = silk(g, from, 164, edge - from, 0, '#671934', berry[1], berry[2], berry[3]);
      chain(g, [[skirtX(from, .78), 52], tip, end, [skirtX(from, 1.17), 286]], null, 0, grad);
      line(g, tip, end, '#ffd9bd', 2);
    } else {
      g.setLineDash([6, 6]); line(g, tip, end, '#fce8d799', 1.6); g.setLineDash([]);
    }
  }
  g.beginPath(); g.moveTo(14, 255); g.quadraticCurveTo(160, 283, 306, 255); paint(g, null, gold, 3);
  g.setLineDash([3, 5]); paint(g, null, light, 1.6); g.setLineDash([]); g.restore();
  patch(g, 49, 31, 222, 42, berry, 9);
  for (let i = 0; i < s.goal; i++) {
    const [a, b] = fold(s, i);
    if (i < s.done) { jewel(g, skirtX((a[0] + b[0]) / 2, .78), 52, 8, honey); continue; }
    if (i !== s.done) continue;
    const x = lerp(a[0], b[0], s.hand?.lift || 0);
    disk(g, ...b, 10, shadow, light, 2);
    if (!s.hand) chevron(g, (a[0] + b[0]) / 2, a[1], b[0] > a[0] ? 0 : Math.PI, .77);
    line(g, [x, 178], [x - 5, 144], '#673349', 4); line(g, [x, 178], [x - 5, 144], light, 2);
    glow(g, x, a[1], 11, t); jewel(g, x, a[1], 12, honey);
  }
}

// Игла с полым ушком и остриём.
function needle(g, x, y, angle) {
  g.save(); g.translate(x, y); g.rotate(angle);
  line(g, [-30, 2], [15, 2], shadow, 5);
  chain(g, [[-31, -2.6], [21, 0], [-31, 2.6]], '#64576a', 1, silk(g, 0, -3, 0, 6, '#afabbb', light, '#b8ccce'));
  oval(g, -31, 0, 5, 2.7, '#755663', '#f9f4dc', 1.3); g.restore();
}
function drawButtons(g, s, t) {
  patch(g, 21, 19, 278, 277, berry, 35);
  for (const x of [70, 250]) cord(g, [x, 34], [x, 281], ivory, 2.5);
  disk(g, 163, 171, 120, shadow); disk(g, 160, 166, 118, sea[0]);
  disk(g, 160, 160, 117, silk(g, 66, 66, 175, 172, sea[3], sea[2], sea[1], sea[2], sea[0]), brass(g, 43, 43, 235, 235), 4);
  disk(g, 160, 160, 95, silk(g, 91, 91, 135, 135, sea[0], sea[1], sea[2]), '#135150', 4);
  disk(g, 160, 161, 98, null, '#d7ffd48a', 2.2);
  for (let i = 0; i < 32; i++) {
    const a = i * TAU / 32; disk(g, 160 + 106 * Math.cos(a), 160 + 106 * Math.sin(a), i % 4 ? 1.4 : 3.2, '#fff0b1');
  }
  for (const [x, y] of s.holes) {
    disk(g, x, y + 2, 16, '#bcf9d1'); disk(g, x, y, 16, '#1c3041');
    disk(g, x, y + 3, 11, berry[0]);
  }
  for (let i = 0; i < s.done; i++) {
    const a = s.holes[s.seq[i]], b = s.holes[s.seq[i + 1]];
    cord(g, a, b, honey, 8);
    line(g, [a[0] - 2, a[1] + 1], [b[0] - 2, b[1] + 1], '#fff0bcad', 2);
  }
  if (s.done === s.goal) return;
  const [a, b] = buttonPath(s), dir = Math.atan2(b[1] - a[1], b[0] - a[0]);
  if (!s.hand) {
    g.setLineDash([3, 7]); line(g, a, b, '#fff1c3ba', 3); g.setLineDash([]);
    chevron(g, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, dir);
    jewel(g, ...a, 11, honey); glow(g, ...a, 15, t);
    needle(g, a[0] - 17 * Math.cos(dir), a[1] - 17 * Math.sin(dir), dir);
  } else {
    const h = s.hand;
    cord(g, a, [h.x, h.y], honey, 6);
    needle(g, h.x, h.y, Math.atan2(b[1] - h.y, b[0] - h.x));
  }
  glow(g, ...b, 15, t + .3);
}

function drawMend(g, s, t) {
  // Пяльцы стягивают трикотаж вокруг прорехи. Тёмная основа видна между стежками.
  disk(g, 162, 170, 143, shadow);
  box(g, 145, 7, 30, 34, 3, honey[0]);
  box(g, 139, 4, 42, 16, 4, brass(g, 139, 4, 42, 0), honey[0]);
  disk(g, 160, 162, 143, brass(g, 34, 69, 235, 184), honey[0], 2);
  disk(g, 160, 162, 132, silk(g, 65, 50, 130, 200, sea[0], sea[2], sea[1], sea[0]), '#894728', 3);
  g.save(); g.clip(); g.beginPath();
  for (let x = -140; x < 475; x += 8) { g.moveTo(x, 20); g.lineTo(x + 156, 306); g.moveTo(x, 20); g.lineTo(x - 156, 306); }
  paint(g, null, '#dcffd42a', 1); g.restore();
  const tear = [[96, 93], [138, 98], [145, 89], [186, 98], [224, 90], [228, 129], [222, 167], [228, 217], [199, 222], [170, 218], [134, 231], [94, 222], [99, 185], [91, 145]];
  const stop = s.done / s.goal;
  const under = g.createLinearGradient(0, 94, 0, 222);
  under.addColorStop(stop, '#813450'); under.addColorStop(Math.min(1, stop + .05), '#241933');
  chain(g, tear, '#baecc7', 5, under);
  g.setLineDash([3, 5]); chain(g, tear, sea[0], 4); g.setLineDash([]);
  const warpX = i => 103 + i * 114 / (s.warps - 1);
  for (let k = 0; k < s.warps; k++) {
    const x = warpX(k);
    cord(g, [x, 85], [x, 234], sea, 7);
  }
  const thick = 100 / (s.goal - 1) - 3;
  for (let i = 0; i <= s.done && i < s.goal; i++) {
    const [a, b] = rowPath(s, i), y = a[1], thread = i % 2 ? honey : berry;
    const x = lerp(a[0], b[0], i === s.done ? s.hand?.span || 0 : 1);
    if (i) {
      const prev = rowPath(s, i - 1)[1];
      g.beginPath(); g.moveTo(...prev); g.quadraticCurveTo(a[0] + (a[0] < 160 ? -15 : 15), (prev[1] + y) / 2, ...a);
      paint(g, null, thread[0], 9); paint(g, null, thread[2], 6);
    }
    cord(g, a, [x, y], thread, thick);
    for (let j = 8; j < Math.abs(x - a[0]); j += 8) {
      const p = a[0] + Math.sign(x - a[0]) * j;
      line(g, [p - 3, y + thick / 2 - 1], [p + 3, y - thick / 2 + 1], '#671b3b40', 1.5);
    }
    for (let k = i % 2; k < s.warps; k += 2) {
      const xx = warpX(k);
      if (xx > Math.min(a[0], x) && xx < Math.max(a[0], x)) cord(g, [xx, y - thick / 2], [xx, y + thick / 2], sea, 7);
    }
    if (i === s.done) {
      const dir = x < b[0] ? 0 : Math.PI;
      glow(g, ...b, 8, t); disk(g, ...b, 5, '#f8ead2');
      if (!s.hand) { glow(g, x, y, 12, t); chevron(g, 160, y, dir); }
      needle(g, x, y, dir);
    }
  }
}

function drawZip(g, s, t) {
  patch(g, 21, 13, 278, 291, sea);
  const metal = brass(g, 85, 0, 155, 0);
  // Подкладка и две тесьмы расходятся выше замка. На закрытой части зубцы чередуются.
  const tape = sign => s.track.map(([x, y], i) => [x + sign * (6 + 47 * Math.sin(Math.PI * Math.min(.5, Math.max(i - s.done, 0) / 54))), y]);
  const l = tape(-1), r = tape(1);
  chain(g, l.concat([...r].reverse()), null, 0, silk(g, 95, 55, 96, 238, berry[0], berry[2], berry[1], berry[0]));
  g.setLineDash([3, 7]); chain(g, s.track, light, 2.4); g.setLineDash([]);
  for (const [edge, sign] of [[l, -1], [r, 1]]) {
    const backing = edge.map(([x, y]) => [x + sign * 8, y]);
    chain(g, backing, shadow, 27); chain(g, backing, '#1a4a51', 23);
    g.setLineDash([5, 5]); chain(g, backing, '#f7d8aa', 1.7); g.setLineDash([]);
    for (let i = 0; i < edge.length; i++) {
      const [x, y] = edge[i];
      if (i <= s.done && i % 2 === (sign > 0 ? 1 : 0)) continue;
      const end = [x - sign * (i <= s.done ? 11 : 6), y];
      line(g, [x + sign * 2, y + 1], end, '#773e32', 5.3);
      line(g, [x + sign * 2, y - 1], end, metal, 4);
    }
  }
  const [x, y] = s.track[s.done], [u, v] = s.track[Math.min(s.goal, s.done + 1)];
  if (s.done < s.goal) {
    const [xx, yy] = s.track[Math.min(s.goal, s.done + 9)];
    chevron(g, xx, yy, -Math.PI / 2); glow(g, x, y, 22, t);
  }
  g.save(); g.translate(x, y); g.rotate(Math.atan2(u - x, y - v) * .46);
  box(g, -18, -17, 38, 40, 10, shadow);
  box(g, -19, -20, 38, 39, 10, brass(g, -19, -16, 38, 20), honey[0], 2);
  box(g, -11, -9, 22, 43, 9, brass(g, -9, -9, 17, 8), honey[0], 2);
  box(g, -4, 9, 8, 18, 4, '#744331', light, 1); jewel(g, 0, -6, 8, berry);
  g.restore();
}

// Жемчужина, гранатовый ромб и огранённый изумруд.
function bead(g, x, y, r, i) {
  if (!i) { jewel(g, x, y, r, ivory); return; }
  const c = i === 1 ? berry : sea, sides = i === 1 ? 4 : 6;
  g.save(); g.translate(x, y); g.scale(r, r);
  const pts = range(sides, k => [Math.cos(k * TAU / sides) * 1.13, Math.sin(k * TAU / sides) * 1.13]);
  chain(g, pts, c[0], .16, c[1]);
  for (let k = 0; k < sides; k++) chain(g, [pts[k], pts[(k + 1) % sides], [0, 0]], null, 0, c[(k + 1) % sides >= sides / 2 ? 3 : 1]);
  g.scale(.65, .65);
  chain(g, pts, c[2], .07, silk(g, 0, -1, .2, 1.6, c[3], c[1], c[0]));
  oval(g, -.36, -.55, .4, .14, '#fff8dcde', null, 0, -.54);
  g.restore();
}
function drawPearls(g, s, t) {
  patch(g, 14, 14, 292, 181, sea, 24);
  box(g, 32, 24, 256, 50, 20, '#0936409a', gold, 1.6);
  const stand = i => [46 + i * 228 / (s.goal - 1), 104 + 56 * Math.sin(Math.PI * i / (s.goal - 1))];
  const wire = range(s.goal, stand);
  chain(g, wire, honey[0], 5); chain(g, wire, gold, 3);
  for (let i = 0; i < s.goal; i++) {
    const x = 160 + (i - (s.goal - 1) / 2) * 40;
    const [u, v] = wire[i], kind = s.pattern[i];
    if (i === s.done) glow(g, x, 49, 13, t);
    g.save(); if (i < s.done) g.globalAlpha = .45; bead(g, x, 49, 11, kind); g.restore();
    if (i < s.done) bead(g, u, v, 18, kind);
    else {
      disk(g, u, v, 15, '#1d5759', '#fbdeb2', 1.5);
      if (i === s.done) glow(g, u, v, 14, t);
    }
  }
  for (let i = 0; i < 3; i++) {
    const [x, y] = bowl(i), active = s.hand?.bead === i;
    disk(g, x + 1, y + 6, 44, shadow);
    disk(g, x, y, 44, brass(g, x - 23, y - 28, 60, 59), honey[0], 1.3);
    disk(g, x, y, 37, silk(g, x - 17, y - 34, 30, 75, '#381735', '#8d3b5c'));
    for (let j = 0; j < 5; j++) bead(g, x + Math.cos(j * TAU / 5) * 24, y + Math.sin(j * TAU / 5) * 23, 8, i);
    if (active) glow(g, x, y, 16, t);
    bead(g, x, y - (active ? 5 : 0), 19, i);
  }
}
function drawStencil(g, s, t) {
  patch(g, 13, 16, 294, 195, sea, 18);
  // Прорези в листе лежат над светлой тканью. Лист уходит после последнего оттиска.
  const done = s.done === s.goal;
  box(g, 21, 24, 278, 179, 12, silk(g, 21, 24, 258, 135, '#fff7da', '#ffedca', '#eab69b'));
  g.beginPath(); g.moveTo(24, 110);
  for (const [x, y] of s.marks) g.quadraticCurveTo(x - 20, 112, x, y);
  g.quadraticCurveTo(285, 116, 296, 110); paint(g, null, sea[0], 5); paint(g, null, sea[2], 2.8);
  for (const [x, y] of s.marks) {
    const dir = y > 110 ? -1 : 1;
    oval(g, x - 9, y + dir * 41, 12, 4.8, sea[1], sea[0], 1, -dir * .75);
    oval(g, x + 5, y + dir * 36, 10, 4, sea[2], sea[0], 1, dir * .72);
  }
  if (!done) box(g, 21, 24, 278, 179, 12, '#43877f89', light, 1);
  for (const [i, [x, y]] of s.marks.entries()) {
    if (s.filled[i]) bloom(g, x, y, 28, s.petals, berry[2], berry[0], honey[2]);
    else {
      bloom(g, x, y - 2, 29, s.petals, sea[0], sea[0]);
      const focus = s.hand && near(s.hand.x, s.hand.y, [x, y], FEEL.stamp);
      bloom(g, x, y, 28, s.petals, focus ? gold : ivory[2], light);
    }
  }
  box(g, 97, 230, 126, 74, 15, shadow);
  box(g, 96, 226, 128, 74, 15, brass(g, 95, 220, 111, 63), honey[0], 1.4);
  box(g, 104, 233, 112, 60, 10, silk(g, 105, 235, 113, 48, berry[0], berry[1], berry[0]));
  const [x, y] = s.hand ? [s.hand.x, s.hand.y] : pad;
  if (!s.hand && !done) glow(g, x, y, 29, t);
  disk(g, x + 6, y + 7, 29, shadow);
  disk(g, x, y, 29, berry[0]); disk(g, x, y - 4, 29, brass(g, x - 17, y - 26, 34, 44), honey[0], 1.8);
  disk(g, x, y - 5, 23, '#843928'); jewel(g, x, y - 10, 20, honey);
  bloom(g, x, y - 12, 13, s.petals, berry[1], light, gold);
}
