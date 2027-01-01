// Восемь приёмов портнихи. Квадрат 320 × 320, t в секундах. Состояние содержит только данные.
// Весь незаконченный жест живёт в drag. При отмене остаётся результат предыдущего жеста.
const TOUCH = 25;                 // радиус захвата булавки, ушка или камня
const TURN = Math.PI * 2;
const at = (x, y, point, r = TOUCH) => Math.hypot(x - point[0], y - point[1]) <= r;
const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
const tap = (point) => [point || [160, 160]];
const pull = (from, to) => [from, to];

// Общий стол и материалы. Рисуем только во время показа задания, без картинок и размытия.
const TEAL = ['#6ec7b3', '#308b86', '#145662'];
const BERRY = ['#fbaba9', '#c24665', '#802f50'];
const HONEY = ['#ffda82', '#e89a45', '#b25c31'];
const PEARL = ['#fff8df', '#f7d8b2', '#d09077'];
const GOLD = ['#af622e', '#ffedab', '#eba948', '#fff4bd', '#ae622b'];
const INK = '#6e3938', CREAM = '#fff6db';
const paths = new Map();
function path(d) {
  if (typeof d !== 'string') return d;
  if (!paths.has(d)) paths.set(d, new Path2D(d));
  return paths.get(d);
}
function grad(c, x, y, X, Y, colors) {
  const g = c.createLinearGradient(x, y, X, Y);
  colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
  return g;
}
function paint(c, d, fill, edge, width = 1) {
  const p = path(d);
  if (fill) { c.fillStyle = fill; c.fill(p); }
  if (edge) { c.strokeStyle = edge; c.lineWidth = width; c.stroke(p); }
}
function oval(c, x, y, rx, ry, fill, edge, w) {
  const p = new Path2D(); p.ellipse(x, y, rx, ry, 0, 0, TURN);
  paint(c, p, fill, edge, w);
}
function line(c, points, edge, w = 1) {
  c.beginPath(); c.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) c.lineTo(...points[i]);
  c.strokeStyle = edge; c.lineWidth = w; c.stroke();
}
function box(x, y, w, h, r) {
  const p = new Path2D();
  p.moveTo(x + r, y); p.arcTo(x + w, y, x + w, y + h, r); p.arcTo(x + w, y + h, x, y + h, r);
  p.arcTo(x, y + h, x, y, r); p.arcTo(x, y, x + w, y, r); p.closePath();
  return p;
}
function shadow(c, d, dy = 4) {
  c.save(); c.translate(0, dy); paint(c, d, '#77343b25', '#7339380d', 4); c.restore();
}
function seam(c, d, color = '#fff1beac', w = 1.4) {
  c.setLineDash([3, 5]); paint(c, d, null, color, w); c.setLineDash([]);
}
let weave;
function cloth(c, d, colors, x = 20, y = 30, w = 280, h = 240) {
  if (!weave) {
    weave = new Path2D();
    for (let i = -320; i < 380; i += 4) { weave.moveTo(i, -50); weave.lineTo(i + 350, 370); }
  }
  shadow(c, d); paint(c, d, grad(c, x, y, x + w, y + h, colors), colors[2], 1.6);
  c.save(); c.clip(path(d)); paint(c, weave, null, '#fff8d714', .8); c.restore();
}
function table(c) {
  c.lineCap = c.lineJoin = 'round';
  c.fillStyle = grad(c, 0, 0, 290, 330, ['#ffe2c4', '#fff5db', '#efbeaa']); c.fillRect(0, 0, 320, 320);
}
function pin(c, x, y, r = 9, colors = BERRY) {
  oval(c, x, y + 2, r + 1, r + 1, '#63223857');
  oval(c, x, y, r, r, grad(c, x, y - r, x, y + r, colors), '#ffe599', 1.5);
  oval(c, x - r * .3, y - r * .45, r * .33, r * .22, '#fff8e4d8');
}
function glint(c, x, y, t) {
  const k = .85 + Math.sin(t * 3) * .16;
  c.save(); c.translate(x, y); c.scale(k, k);
  paint(c, 'M0 -12Q1 -1 8 0Q1 1 0 12Q-1 1 -8 0Q-1 -1 0 -12', '#fffde2'); c.restore();
}
function cord(c, points, colors, w) {
  if (points.length < 2) return;
  c.save(); c.translate(0, 2); line(c, points, '#471e3452', w + 1.7); c.translate(0, -2);
  line(c, points, colors[2], w + 1); line(c, points, colors[1], w - 1);
  c.translate(0, -w * .22); line(c, points, colors[0], w * .28); c.restore();
}

// Сантиметр ложится от кнопки до противоположной булавки. Важна именно точка отпускания.
const measure = {
  title: { ru: 'Снимаем мерки', en: 'Taking measurements' },
  hint: { ru: 'Тяни ленту до булавки и отпускай.', en: 'Pull the tape to the pin and release.' },
  init(n) {
    const waist = 61 + n % 12, bust = 87 + n % 7;
    return { rows: [[90, bust], [164, waist], [259, 108 + n % 10]], done: 0, drag: null, jewel: n % 2, right: n % 3 };
  },
  progress: s => s.done / s.rows.length,
  guide(s) {
    const [y, r] = s.rows[s.done] || s.rows[2];
    return s.done === s.right ? pull([160 + r, y], [160 - r, y]) : pull([160 - r, y], [160 + r, y]);
  },
  input(s, kind, x, y) {
    if (kind === 'cancel') { s.drag = null; return; }
    if (!s.rows[s.done]) return;
    const [a, b] = measure.guide(s);
    if (kind === 'down') s.drag = at(x, y, a, 34) ? { x: a[0] } : null;
    if (!s.drag) return;
    s.drag.x = clamp(x, 13, 307);
    if (kind === 'up') {
      if (Math.abs(x - b[0]) <= 26 && Math.abs(y - b[1]) < 72) s.done++;
      s.drag = null;
    }
  },
  draw(c, s, t) {
    table(c);
    const dress = 'M116 14Q160 77 204 14L252 46Q221 68 255 90Q225 134 231 167Q272 223 299 283Q160 326 21 283Q48 223 89 167Q95 134 65 90Q99 68 68 46Z';
    cloth(c, dress, s.jewel ? TEAL : BERRY);
    paint(c, 'M115 15Q160 78 205 15M28 277Q160 317 292 277', null, '#ffd385', 4);
    seam(c, 'M114 25Q160 87 206 25M31 270Q160 303 289 270');
    for (const side of [-1, 1]) {
      c.save(); c.translate(160, 0); c.scale(side, 1);
      paint(c, 'M39 45Q64 102 37 168L87 289Q54 214 48 168Q70 97 39 45', '#14394c4d');
      paint(c, 'M17 169L42 294L20 296Z', '#ffefd936'); c.restore();
    }
    s.rows.forEach(([y, r], i) => {
      const x = 160 - r, X = 160 + r, front = i === s.done;
      if (i > s.done) { seam(c, box(x, y - 3, 2 * r, 6, 3), '#fbe2b65c', 1); return; }
      c.save();
      const flip = i === s.right;
      if (flip) { c.translate(320, 0); c.scale(-1, 1); }
      const end = front ? (s.drag ? (flip ? 320 - s.drag.x : s.drag.x) : x) : X;
      if (front) {
        c.setLineDash([4, 6]); line(c, [[x, y], [X, y]], CREAM, 2); c.setLineDash([]);
        pin(c, X, y, 11); glint(c, X + 6, y - 7, t);
      }
      if (end > x + 7) {
        const tape = box(x - 5, y - 11, end - x + 11, 22, 3);
        shadow(c, tape, 3); paint(c, tape, grad(c, 0, y - 11, 0, y + 11, ['#fff5b5', '#ffd86d', '#efa336']), '#ae642f');
        for (let j = 0; x + j * 5 < end; j++) {
          const u = x + j * 5;
          line(c, [[u, y - 10], [u, y - (j % 5 ? 5 : 0)]], INK, 1);
        }
      }
      if (front) pin(c, Math.max(x, end), y, 15, HONEY); else pin(c, end, y, 8, PEARL);
      c.restore();
    });
  },
};

// Заплатки совпадают по силуэту, принт лишь украшает ткань.
const PATCHES = [
  'M0 33C-10 23 -39 7 -33 -14Q-22 -40 0 -17Q22 -40 33 -14C39 7 10 23 0 33Z',
  'M0 -37L11 -14L36 -10L18 8L22 33L0 21L-22 33L-18 8L-36 -10L-11 -14Z',
  'M0 -24C14 -48 42 -27 25 -8C49 -3 38 29 13 19C13 44 -15 44 -14 19C-38 29 -48 -4 -25 -8C-42 -27 -14 -48 0 -24Z',
  'M-34 0L0 -37L34 0L0 37Z',
];
const patch = {
  title: { ru: 'Фигурные заплатки', en: 'Patchwork' },
  hint: { ru: 'Закрой каждый вырез лоскутом той же формы.', en: 'Drag each patch onto its matching cutout.' },
  init(n) {
    const y = n % 3 ? 80 : 128;
    const slots = [[65, y], [160, 210 - y], [255, y]];
    return {
      pieces: slots.map((_, i) => ({ shape: (i + Math.floor(n / 3)) % PATCHES.length, from: [62 + i * 98, 256], to: slots[(i + 1 + Math.floor(n / 4) % 2) % 3], placed: false })),
      drag: null,
    };
  },
  progress: s => s.pieces.filter(p => p.placed).length / s.pieces.length,
  guide(s) {
    const p = s.pieces.find(p => !p.placed);
    return p ? pull(p.from, p.to) : tap(s.pieces[0].to);
  },
  input(s, kind, x, y) {
    if (kind === 'cancel') { s.drag = null; return; }
    if (kind === 'down') {
      const i = s.pieces.findIndex(p => !p.placed && at(x, y, p.from, 43));
      s.drag = i < 0 ? null : { i, x, y };
    }
    if (!s.drag) return;
    s.drag.x = x; s.drag.y = y;
    if (kind === 'up') {
      const p = s.pieces[s.drag.i];
      if (at(x, y, p.to, 42)) p.placed = true;
      s.drag = null;
    }
  },
  draw(c, s) {
    table(c); cloth(c, box(12, 17, 296, 177, 19), TEAL); seam(c, box(20, 25, 280, 161, 13));
    for (const p of s.pieces) {
      c.save(); c.translate(...p.to);
      const d = PATCHES[p.shape];
      paint(c, d, grad(c, 0, -36, 0, 36, ['#592a35', '#cd8574', '#ffc694']));
      c.scale(1.13, 1.13); seam(c, d); c.restore();
    }
    const show = (i, xy) => {
      const d = PATCHES[s.pieces[i].shape], colors = [BERRY, HONEY, PEARL][i];
      c.save(); c.translate(...xy); shadow(c, d);
      paint(c, d, grad(c, -21, -22, 29, 34, colors), colors[2], 2);
      c.save(); c.clip(path(d));
      for (let y = -24; y <= 24; y += 12) for (let x = -24; x <= 24; x += 12) oval(c, x + y % 8, y, 2, 2, '#fff8db86');
      c.restore(); c.scale(.83, .83); seam(c, d, i === 2 ? '#a85649' : CREAM, 1.4); c.restore();
    };
    s.pieces.forEach((p, i) => { if (i !== s.drag?.i) show(i, p.placed ? p.to : p.from); });
    if (s.drag) show(s.drag.i, [s.drag.x, s.drag.y]);
  },
};

// Оба конца ленты свободны. Можно провести целый зигзаг или отпускать после каждого люверса.
const laceup = {
  title: { ru: 'Шнуровка корсета', en: 'Corset lacing' },
  hint: { ru: 'Веди обе ленты через ушки крест-накрест.', en: 'Pull each ribbon diagonally through the eyelets.' },
  init(n) {
    const a = 48 + n % 12;
    const tracks = [-1, 1].map(side => [a, a - 13, a - 21, a - 5].map((r, i) => [160 + (i % 2 ? -side : side) * r, 53 + i * 71]));
    return { tracks, done: [0, 0], drag: null, jewel: Math.floor(n / 4) % 2 };
  },
  progress: s => (s.done[0] + s.done[1]) / 6,
  guide(s) {
    const i = s.done[0] < 3 ? 0 : 1;
    return s.tracks[i].slice(s.done[i]);
  },
  input(s, kind, x, y) {
    if (kind === 'cancel') { s.drag = null; return; }
    if (kind === 'down') {
      const i = s.tracks.findIndex((a, j) => s.done[j] < 3 && at(x, y, a[s.done[j]], 26));
      s.drag = i < 0 ? null : { i, row: s.done[i], x, y };
    }
    const d = s.drag;
    if (!d) return;
    d.x = x; d.y = y;
    if (d.row < 3 && at(x, y, s.tracks[d.i][d.row + 1], 29)) d.row++;
    if (kind === 'up') { s.done[d.i] = d.row; s.drag = null; }
  },
  draw(c, s, t) {
    table(c);
    const colors = s.jewel ? TEAL : BERRY;
    cloth(c, 'M10 15Q160 42 310 15Q249 184 307 289Q160 331 13 289Q71 184 10 15', colors);
    paint(c, 'M10 16Q160 44 310 16M14 289Q160 331 306 289', null, '#ffdc89', 5);
    for (const side of [-1, 1]) {
      c.save(); c.translate(160, 0); c.scale(side, 1);
      paint(c, 'M109 26Q47 165 100 298L89 300Q36 165 109 26', '#41182f48');
      seam(c, 'M108 32Q53 162 106 292');
      c.restore();
    }
    const neck = 'M127 28Q169 169 133 309H187Q151 169 193 28Z';
    paint(c, neck, grad(c, 127, 0, 193, 0, ['#63263f', '#f6bc9d', '#6e2d45']), '#f6cd89', 3);
    const gold = grad(c, 96, 25, 216, 290, GOLD);
    for (const track of s.tracks) for (const [x, y] of track) {
      oval(c, x, y + 2, 16, 16, '#4b1f3655'); oval(c, x, y, 14, 14, gold); oval(c, x, y, 8, 8, '#5d2937', '#fff5bd');
    }
    cord(c, [s.tracks[0][0], s.tracks[1][0]], PEARL, 10);
    s.tracks.forEach((track, i) => {
      const d = s.drag?.i === i ? s.drag : null, row = d?.row ?? s.done[i], points = track.slice(0, row + 1);
      if (d && row < 3) {
        const [x, y] = track[row + 1];
        oval(c, x, y, 19, 19, null, CREAM, 2); points.push([d.x, d.y]);
      }
      cord(c, points, i ? HONEY : PEARL, 12);
      if (row < 3) {
        const [x, y] = points[points.length - 1];
        pin(c, x, y, 11, i ? HONEY : PEARL); glint(c, x - 5, y - 6, t);
      }
    });
  },
};

// Краски. Рецепт под образцом показывает остаток капель. Пустая пипетка закрывается.
const INKS = [[225, 58, 103], [26, 154, 171], [250, 169, 41]];
const total = a => a.reduce((x, y) => x + y, 0);
const flacon = i => [61 + i * 99, 254];
function pigment(amount) {
  const count = total(amount);
  if (!count) return '#f9e9d8';
  const rgb = INKS[0].map((_, i) => Math.round(amount.reduce((sum, qty, j) => sum + qty * INKS[j][i], 0) / count));
  return 'rgb(' + rgb.join(',') + ')';
}
const dye = {
  title: { ru: 'Цвет по образцу', en: 'Mixing dyes' },
  hint: { ru: 'Касайся флаконов по рецепту под образцом.', en: 'Tap the bottles to match the drops under the swatch.' },
  init(n) {
    const goal = [1, 1, 1];
    goal[n % 3]++; goal[Math.floor(n / 3) % 3]++;
    if (n > 32) goal[(n + 1) % 3]++;
    return { goal, drops: [0, 0, 0], drag: null };
  },
  progress: s => total(s.drops) / total(s.goal),
  guide: s => tap(flacon(Math.max(0, s.drops.findIndex((v, i) => v < s.goal[i])))),
  input(s, kind, x, y) {
    if (kind === 'cancel') { s.drag = null; return; }
    if (kind === 'down') {
      const i = s.drops.findIndex((v, j) => v < s.goal[j] && Math.abs(x - flacon(j)[0]) < 45 && y >= 184 && y < 313);
      s.drag = i < 0 ? null : { i };
    }
    if (s.drag && kind === 'up') {
      if (at(x, y, flacon(s.drag.i), 78)) s.drops[s.drag.i]++;
      s.drag = null;
    }
  },
  draw(c, s, t) {
    table(c);
    const paintNow = pigment(s.drops), target = pigment(s.goal);
    oval(c, 86, 93, 73, 71, '#71303929');
    oval(c, 85, 85, 72, 72, grad(c, 37, 18, 147, 146, PEARL), '#b7836a', 2);
    oval(c, 85, 85, 63, 63, paintNow, '#fff3d4', 4);
    oval(c, 85, 85, 61, 61, grad(c, 80, 18, 96, 142, ['#6b143d59', '#ffedca0a', '#fff2d866']));
    c.save(); c.translate(85, 85); c.rotate(.18 * Math.sin(t * 2));
    paint(c, 'M-48 5A48 48 0 0 1 4 -48M-39 24A44 44 0 0 0 -18 41', null, '#fff8e9ba', 5); c.restore();
    // Отрез ткани на булавке.
    c.save(); c.translate(239, 73); c.rotate(.1);
    const swatch = box(-56, -47, 112, 94, 6);
    shadow(c, swatch); paint(c, swatch, target, CREAM, 3); seam(c, box(-49, -40, 98, 80, 4));
    paint(c, 'M-54 42Q-14 3 6 -46H23Q0 15 -54 42', '#fffbe326'); pin(c, 0, -46, 8, PEARL); c.restore();
    const count = total(s.goal);
    let dot = 0;
    s.goal.forEach((v, i) => {
      const colors = [BERRY, TEAL, HONEY][i];
      for (let j = 0; j < v; j++) {
        c.save(); c.translate(231 + (dot++ - (count - 1) / 2) * 25, 158);
        const filled = j < s.drops[i];
        paint(c, 'M0 -15C-28 18 28 18 0 -15', filled ? CREAM : colors[1], colors[2], 1.5);
        if (filled) paint(c, 'M-4 0L-1 4L5 -4', null, colors[2], 2); else oval(c, -3, -1, 2, 4, '#ffffff89');
        c.restore();
      }
      const closed = s.drops[i] === v;
      c.save(); c.translate(...flacon(i)); if (s.drag?.i === i) c.translate(0, 5);
      oval(c, 0, 43, 41, 8, '#85434436');
      const bottle = 'M-16 -42H16V-24Q37 -18 37 2V31Q37 44 26 44H-26Q-37 44 -37 31V2Q-37 -18 -16 -24Z';
      paint(c, bottle, '#fffbea84', '#b98e78', 1.8);
      c.save(); c.clip(path(bottle));
      const y = -19 + s.drops[i] / v * 50;
      paint(c, box(-35, y, 70, 42 - y, 7), grad(c, -30, -10, 25, 31, colors));
      oval(c, 0, y + 3, 32, 5, colors[0]);
      paint(c, 'M-25 -5V19M26 27V33', null, '#fff8ddab', 5); c.restore();
      paint(c, box(-19, -50, 38, 21, 4), grad(c, -19, 0, 19, 0, GOLD), '#a5603f');
      paint(c, box(-10, -70, 20, 24, 8), closed ? '#896559' : colors[2]);
      if (closed) paint(c, 'M-12 8L-3 17L15 -4', null, colors[2], 4);
      c.restore();
    });
  },
};

// Кристаллы на парных половинках воротника. У трёх дорожек разные огранки.
const GEMS = [
  'M0 -16L13 0L0 16L-13 0Z',
  'M-14 0A14 14 0 1 0 14 0A14 14 0 1 0 -14 0Z',
  'M0 -18C-40 24 40 24 0 -18Z',
];
const reflect = p => [320 - p[0], p[1]];
const mirror = {
  title: { ru: 'Парные броши', en: 'Matching brooches' },
  hint: { ru: 'Коснись точек справа, чтобы повторить узор зеркально.', en: 'Tap the dots on the right to mirror the gems.' },
  init(n) {
    const count = n >= 32 ? 5 : 4;
    return {
      pins: Array.from({ length: count }, (_, i) => [48 + (i * (1 + n % 2) + (i === 2 ? 1 : 0) + n) % 3 * 43, 56 + i * 208 / (count - 1)]),
      placed: Array(count).fill(false), drag: null,
    };
  },
  progress: s => s.placed.filter(Boolean).length / s.pins.length,
  guide: s => tap(reflect(s.pins[Math.max(0, s.placed.indexOf(false))])),
  input(s, kind, x, y) {
    if (kind === 'cancel') { s.drag = null; return; }
    if (kind === 'down') {
      const i = s.pins.findIndex((p, j) => !s.placed[j] && at(x, y, reflect(p), 22));
      s.drag = i < 0 ? null : { i };
    }
    if (kind === 'up' && s.drag) {
      if (at(x, y, reflect(s.pins[s.drag.i]), 29)) s.placed[s.drag.i] = true;
      s.drag = null;
    }
  },
  draw(c, s, t) {
    table(c); cloth(c, box(12, 12, 296, 296, 25), TEAL); seam(c, box(20, 20, 280, 280, 18));
    paint(c, 'M160 14L160 306', null, '#12404c87', 9); paint(c, 'M158 14V306', null, '#ffe7b0', 2);
    const active = s.placed.indexOf(false);
    for (const [i, p] of s.pins.entries()) {
      if (i) {
        line(c, [s.pins[i - 1], p], '#f4c372', 2);
        if (s.placed[i - 1] && s.placed[i]) line(c, [reflect(s.pins[i - 1]), reflect(p)], '#f4c372', 2);
      }
      for (const x of [48, 91, 134, 186, 229, 272]) {
        oval(c, x, p[1], 9, 9, '#1b485571', '#f8db9e85', 1.5); oval(c, x, p[1], 2, 2, CREAM);
      }
    }
    s.pins.forEach((p, i) => {
      for (const [x, y] of s.placed[i] || s.drag?.i === i ? [p, reflect(p)] : [p]) {
        c.save(); c.translate(x, y);
        const d = GEMS[i % 3], colors = [BERRY, PEARL, HONEY][i % 3];
        shadow(c, d, 3); paint(c, d, grad(c, -5, -12, 5, 15, colors), '#ffc760', 3);
        paint(c, 'M0 -10L5 0L0 8L-5 0Z', '#fff4bd75');
        if (i === active) glint(c, 8, -9, t); c.restore();
      }
    });
  },
};

// Катушка. Разворачиваем угол на переходе ±π. Смена направления внутри жеста разматывает нить.
const radius = (x, y) => Math.hypot(x - 160, y - 160);
const polar = (a, r) => [160 + r * Math.cos(a), 160 + r * Math.sin(a)];
const wind = {
  title: { ru: 'Намотка нити', en: 'Winding thread' },
  hint: { ru: 'Веди пальцем по кругу, пока катушка не заполнится.', en: 'Circle the spool to fill it with thread.' },
  init: n => ({ length: 0, target: TURN * (1.75 + (n % 5) * .25), drag: null, jewel: Math.floor(n / 4) % 2 }),
  progress: s => s.length / s.target,
  guide: s => Array.from({ length: 21 }, (_, i) => polar(i * TURN / 20 - Math.PI / 2, 102)),
  input(s, kind, x, y) {
    if (kind === 'cancel') { s.drag = null; return; }
    const a = Math.atan2(y - 160, x - 160), r = radius(x, y);
    if (kind === 'down') s.drag = r > 32 && r < 160 && s.length < s.target ? { angle: a, turn: 0 } : null;
    const d = s.drag;
    if (!d) return;
    const delta = Math.atan2(Math.sin(a - d.angle), Math.cos(a - d.angle));
    if (r > 25 && Math.abs(delta) <= Math.PI * .65) d.turn += delta;
    d.angle = a;
    if (kind === 'up') {
      s.length += Math.abs(d.turn);
      if (s.length >= s.target - 1e-8) s.length = s.target;
      s.drag = null;
    }
  },
  draw(c, s, t) {
    table(c);
    const turn = s.drag?.turn || 0, progress = Math.min(1, (s.length + Math.abs(turn)) / s.target);
    const colors = s.jewel ? TEAL : BERRY, r = 51 + 61 * progress;
    oval(c, 160, 168, 138, 139, '#6225342c');
    oval(c, 160, 160, 138, 138, grad(c, 36, 25, 226, 290, ['#b47250', '#fff2b0', '#ce7b42']), INK, 2);
    oval(c, 160, 160, 127, 127, grad(c, 60, 53, 252, 257, ['#f0ab66', '#e4a06a', '#965033']), '#fff0bd', 2);
    const rim = new Path2D(); rim.arc(160, 160, 132, -Math.PI / 2, TURN * progress - Math.PI / 2);
    paint(c, rim, null, colors[1], 7);
    const end = s.drag?.angle ?? -.6, p = polar(end, r), to = polar(end + .85, 230);
    cord(c, [p, to], colors, 5);
    oval(c, 160, 160, r, r, grad(c, 56, 106, 259, 186, colors), colors[2], 2);
    for (let i = 48; i <= r; i += 4) oval(c, 160, 160, i, i, null, '#fff4ce5e', 1);
    c.save(); c.translate(160, 160); c.rotate(s.length + turn);
    const gold = grad(c, -65, -12, 21, 68, GOLD);
    oval(c, 0, 0, 49, 49, gold, INK, 1.5);
    for (let i = 0; i < 6; i++) {
      c.rotate(TURN / 6);
      paint(c, 'M0 -43C-22 -36 -9 -18 0 -15C9 -18 22 -36 0 -43', colors[2], CREAM);
    }
    oval(c, 0, 0, 12, 12, '#5c3434', '#ffe8a6', 3); c.restore();
    if (progress < 1) {
      const a = -.36 + .13 * Math.sin(t * 4);
      const arc = new Path2D(); arc.arc(160, 160, 95, a - 1.65, a);
      paint(c, arc, null, '#fff3d4c8', 4);
      c.save(); c.translate(...polar(a, 95)); c.rotate(a);
      paint(c, 'M-16 -8L0 8L16 -8', null, CREAM, 5); c.restore();
    }
  },
};

// Выкройки. Карта задаёт один из способов заполнить отрез. Подходит любое полное покрытие.
// Возврат на нижнюю полку освобождает место, если первая деталь заняла чужие клетки.
const CUTS = [
  ['AABB', 'ACCB', 'ACCB'],
  ['AAAB', 'ACBB', 'CCCB'],
  ['AABB', 'AACB', 'CCCB'],
];
const GRID = { x: 52, y: 17, step: 54, tray: 254, mini: 28 };
function block(s, i) {
  const part = s.parts[i], step = part.pos ? GRID.step : GRID.mini;
  const x = part.pos ? GRID.x + step * part.pos[0] : 60 + i * 100 - step * part.w / 2;
  const y = part.pos ? GRID.y + step * part.pos[1] : GRID.tray - step * part.h / 2;
  return { x, y, step };
}
function centre(p, cell) {
  return [p.x + (cell[0] + .5) * p.step, p.y + (cell[1] + .5) * p.step];
}
function fits(s, i, col, row) {
  const a = s.parts[i];
  if (col < 0 || row < 0 || col + a.w > 4 || row + a.h > 3) return false;
  return !s.parts.some((b, j) => i !== j && b.pos && a.cells.some(([x, y]) =>
    b.cells.some(([u, v]) => u + b.pos[0] === x + col && v + b.pos[1] === y + row)));
}
function hover(d) {
  const x = d.x - (d.cell[0] + .5) * GRID.step, y = d.y - (d.cell[1] + .5) * GRID.step;
  return { x, y, step: GRID.step, col: Math.round((x - GRID.x) / GRID.step), row: Math.round((y - GRID.y) / GRID.step) };
}
function cutout(c, part, p, colors, lifted) {
  const shape = new Path2D(), seamPath = new Path2D(), d = p.step;
  for (const [u, v] of part.cells) {
    const x = p.x + u * d, y = p.y + v * d;
    shape.rect(x + 1, y + 1, d - 2, d - 2);
    for (const [a, b] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const connected = part.cells.some(q => q[0] === u + a && q[1] === v + b);
      const X = x + d / 2 + a * (d / 2 - 4), Y = y + d / 2 + b * (d / 2 - 4);
      if (connected) shape.rect(X - 5, Y - 5, 10, 10);
      else {
        const half = d / 2 - 4;
        seamPath.moveTo(X - b * half, Y + a * half); seamPath.lineTo(X + b * half, Y - a * half);
      }
    }
  }
  if (lifted) shadow(c, shape, 8);
  paint(c, shape, grad(c, p.x, p.y, p.x + part.w * d, p.y + part.h * d, colors));
  seam(c, seamPath, '#fff3d5', 1.4);
  const a = centre(p, part.cells[0]), b = centre(p, part.cells[1]);
  line(c, [a, b], '#fff0bdad', 2);
  pin(c, ...a, d * .14, PEARL);
}

const pattern = {
  title: { ru: 'Раскладка выкроек', en: 'Pattern layout' },
  hint: { ru: 'Заполни отрез без нахлёста. Детали можно переложить.', en: 'Cover the fabric without overlap. Move pieces as needed.' },
  init(n) {
    let rows = CUTS[n % CUTS.length];
    if (n % 2) rows = rows.map(r => [...r].reverse().join(''));
    if (n % 4 >= 2) rows = [...rows].reverse();
    const parts = ['A', 'B', 'C'].map((_, i, keys) => {
      const all = [];
      rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === keys[(n + i) % 3]) all.push([x, y]); }));
      const col = Math.min(...all.map(([x]) => x)), row = all[0][1];
      const cells = all.map(([x, y]) => [x - col, y - row]);
      return { cells, home: [col, row], pos: null, w: 1 + Math.max(...cells.map(([x]) => x)), h: 1 + cells.at(-1)[1] };
    });
    return { parts, drag: null };
  },
  progress: s => s.parts.filter(p => p.pos).length / s.parts.length,
  guide(s) {
    const wrong = s.parts.findIndex(p => p.pos && (p.home[0] !== p.pos[0] || p.home[1] !== p.pos[1]));
    const i = wrong < 0 ? s.parts.findIndex(p => !p.pos) : wrong;
    if (i < 0 || pattern.progress(s) >= 1) return tap();
    const p = s.parts[i], [u, v] = p.cells[0];
    const dest = wrong < 0
      ? [GRID.x + (u + p.home[0] + .5) * GRID.step, GRID.y + (v + p.home[1] + .5) * GRID.step]
      : [60 + 100 * i, GRID.tray];
    return pull(centre(block(s, i), p.cells[0]), dest);
  },
  input(s, kind, x, y) {
    if (kind === 'cancel') { s.drag = null; return; }
    if (pattern.progress(s) >= 1) return;
    if (kind === 'down') {
      let best = 39;
      s.drag = null;
      s.parts.forEach((p, i) => {
        const b = block(s, i);
        for (const cell of p.cells) {
          const [u, v] = centre(b, cell), distance = Math.hypot(u - x, v - y);
          if (distance < best) { best = distance; s.drag = { i, cell, x, y }; }
        }
      });
    }
    const d = s.drag;
    if (!d) return;
    d.x = x; d.y = y;
    if (kind === 'up') {
      const { col, row } = hover(d);
      if (y >= 213) s.parts[d.i].pos = null;
      else if (fits(s, d.i, col, row)) s.parts[d.i].pos = [col, row];
      s.drag = null;
    }
  },
  draw(c, s) {
    table(c);
    cloth(c, box(39, 5, 242, 188, 10), ['#cbaba6', '#936777', '#5a3850']); seam(c, box(45, 10, 230, 176, 6));
    for (let x = 0; x < 4; x++) for (let y = 0; y < 3; y++) {
      const a = GRID.x + x * GRID.step, b = GRID.y + y * GRID.step;
      paint(c, box(a, b, GRID.step, GRID.step, 3), '#fbe5da24', '#ffe8c68a', 1);
    }
    const colors = [BERRY, TEAL, HONEY], d = s.drag;
    s.parts.forEach((part, i) => {
      seam(c, box(15 + 100 * i, 208, 90, 92, 12), '#9f664f9e');
      if (d?.i !== i) cutout(c, part, block(s, i), colors[i], !part.pos);
    });
    if (!d) return;
    const pos = hover(d);
    if (fits(s, d.i, pos.col, pos.row)) {
      pos.x = GRID.x + pos.col * GRID.step; pos.y = GRID.y + pos.row * GRID.step;
    }
    cutout(c, s.parts[d.i], pos, colors[d.i], true);
  },
};

// Бант. Петля идёт от узла через верх, край и низ обратно к узлу, затем затягивается хвост.
// Контрольные точки стоят редко, поэтому не требуется провести пальцем по пикселям кривой.
function loop(side, w, h) {
  return [[160, 157], [160 + side * .47 * w, 157 - h * .7], [160 + side * .86 * w, 157 - h],
    [160 + side * w, 152 - h * .45], [160 + side * w, 157 + h * .2],
    [160 + side * w * .67, 157 + h * .42], [160 + side * w * .35, 157 + h * .17], [160, 157]];
}
function ribbon(c, points, colors) {
  if (points.length < 2) return;
  const p = new Path2D();
  p.moveTo(...points[0]);
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i], [u, v] = points[i + 1];
    p.quadraticCurveTo(x, y, (x + u) / 2, (y + v) / 2);
  }
  p.lineTo(...points[points.length - 1]);
  c.save(); c.translate(0, 5); paint(c, p, null, '#56142c55', 24); c.translate(0, -5);
  paint(c, p, null, colors[2], 25);
  paint(c, p, null, grad(c, 55, 71, 90, 204, [colors[0], colors[1], colors[0], colors[1], colors[2]]), 22);
  seam(c, p, '#ffefbc96', 2); c.restore();
}
const bow = {
  title: { ru: 'Шёлковый бант', en: 'Silk bow' },
  hint: { ru: 'Обведи обе петли от узла и потяни за хвостик.', en: 'Trace both loops from the knot, then pull the tail.' },
  init(n) {
    const w = 101 + n % 17, h = 63 + n % 23, a = n % 2 ? 1 : -1;
    return {
      paths: [loop(a, w, h), loop(-a, w, h), [[160, 157], [160 - a * 16, 198], [160 - a * 60, 269]]],
      jewel: n % 2, done: 0, drag: null,
    };
  },
  progress: s => s.done / s.paths.length,
  guide: s => s.paths[s.done] || tap(),
  input(s, kind, x, y) {
    if (kind === 'cancel') { s.drag = null; return; }
    const p = s.paths[s.done];
    if (!p) return;
    if (kind === 'down') s.drag = at(x, y, p[0], 33) ? { step: 1, x, y } : null;
    const d = s.drag;
    if (!d) return;
    // Отрезок между двумя событиями тоже касается точек, даже на редких движениях.
    const dx = x - d.x, dy = y - d.y;
    while (d.step < p.length) {
      const [u, v] = p[d.step];
      const k = clamp(((u - d.x) * dx + (v - d.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      if (!at(d.x + k * dx, d.y + k * dy, p[d.step], 35)) break;
      d.step++;
    }
    d.x = x; d.y = y;
    if (kind === 'up') {
      if (d.step === p.length && at(x, y, p[p.length - 1], 40)) s.done++;
      s.drag = null;
    }
  },
  draw(c, s, t) {
    table(c);
    const colors = s.jewel ? BERRY : TEAL;
    cloth(c, box(25, 28, 270, 263, 20), s.jewel ? TEAL : BERRY); seam(c, box(34, 37, 252, 245, 16));
    const sash = box(20, 131, 280, 52, 4);
    shadow(c, sash); paint(c, sash, grad(c, 59, 126, 62, 189, colors), colors[2]);
    seam(c, box(23, 137, 274, 40, 4));
    const side = s.jewel ? 1 : -1;
    ribbon(c, [[160, 157], [160 + side * 9, 212], [160 + side * 67, 255]], colors);
    for (let i = 0; i < s.paths.length; i++) {
      const p = s.paths[i];
      if (i < s.done) { ribbon(c, p, colors); continue; }
      if (i > s.done && i === 2) continue;
      c.setLineDash([4, 8]); line(c, p, i === s.done ? CREAM : '#ffe4ba73', 3); c.setLineDash([]);
      if (i !== s.done) continue;
      const d = s.drag;
      if (d) ribbon(c, [...p.slice(0, d.step), [d.x, d.y]], colors);
      const next = p[Math.min(d?.step || 1, p.length - 1)];
      pin(c, ...next, 7, HONEY); glint(c, ...next, t);
    }
    paint(c, box(138, 129, 44, 58, 12), grad(c, 138, 141, 182, 149, colors), colors[2], 2);
    pin(c, 160, 157, 15, HONEY); glint(c, 165, 149, t);
  },
};

export const techniquesB = { measure, patch, laceup, dye, mirror, wind, pattern, bow };
