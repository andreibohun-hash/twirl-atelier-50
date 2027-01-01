// Рисунок авторской ткани. Квадрат 256 × 256 повторяется в обе стороны.
// В середине раппорта — главный мотив, к нему прищёлкивается бумага на столе.
import { DESIGNER_COLORS, DESIGNER_FABRICS, byId } from './data.js';

const TAU = Math.PI * 2, SIDE = 256, CREAM = '#fff6db', GOLD = '#ffc449';
function dot(g, x, y, r, color) {
  g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
}
function place(g, x, y, size, angle, draw) {
  g.save(); g.translate(x, y); g.rotate(angle); g.scale(size, size); draw(); g.restore();
}
function line(g, width, color) { g.strokeStyle = color; g.lineWidth = width; g.stroke(); }

// Цветки с вырезом на лепестках, прожилки, золотая пыльца и падающие листья.
function sakura(g, p) {
  const flower = (x, y, size, angle, tint) => place(g, x, y, size, angle, () => {
    const petal = g.createRadialGradient(0, 0, 4, 0, 0, 40);
    petal.addColorStop(0, p.ink); petal.addColorStop(.42, p.petal); petal.addColorStop(1, tint);
    for (let i = 0; i < 5; i++) {
      g.rotate(TAU / 5);
      g.beginPath(); g.moveTo(0, 1); g.bezierCurveTo(-26, -17, -15, -45, -4, -40);
      g.lineTo(0, -35); g.lineTo(4, -40); g.bezierCurveTo(18, -46, 24, -16, 0, 1);
      g.fillStyle = petal; g.fill(); line(g, 1.4, CREAM);
      g.beginPath(); g.moveTo(-2, -8); g.quadraticCurveTo(-7, -17, -5, -26); line(g, 1.8, '#ffffff7a');
      g.beginPath(); g.moveTo(0, 0); g.lineTo(2, -17); line(g, 1.5, GOLD);
      dot(g, 2, -17, 2.6, GOLD); dot(g, 7, -11, 1.8, CREAM);
    }
    dot(g, 0, 0, 6, GOLD); dot(g, -1, -2, 2.5, CREAM);
  });
  const leaf = (x, y, size, angle, tint) => place(g, x, y, size, angle, () => {
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(-21, -16, 3, -40); g.quadraticCurveTo(21, -10, 0, 0);
    g.fillStyle = tint; g.fill(); g.beginPath(); g.moveTo(0, 0); g.lineTo(2, -28); line(g, 1.5, p.ink);
  });
  g.beginPath(); g.moveTo(28, 196); g.bezierCurveTo(82, 171, 146, 156, 205, 43);
  line(g, 4, p.ink); line(g, 1.5, GOLD);
  for (const [x, y, a] of [[56, 184, -.7], [74, 175, 3.2], [154, 111, 1.7], [174, 95, -.22], [198, 60, 1.1]]) leaf(x, y, .97, a, p.leaf);
  flower(67, 176, .65, .4, CREAM); flower(193, 72, .68, -.3, p.petal);
  flower(128, 128, 1, .2, CREAM);
  for (const x of [0, SIDE]) for (const y of [0, SIDE]) flower(x, y, .84, -.36, CREAM);
  for (const [x, y, a] of [[63, 55, .4], [85, 65, 1], [27, 128, 2], [136, 34, 3], [223, 160, -1], [136, 202, -1.6], [199, 205, .2], [208, 211, 1]]) leaf(x, y, .49, a, p.petal);
  for (const [x, y] of [[37, 77], [112, 49], [74, 106], [27, 215], [96, 235], [165, 222], [186, 168], [211, 138], [224, 29]]) {
    dot(g, x, y, 3.4, GOLD); dot(g, x + 7, y + 6, 1.8, CREAM);
  }
}

// Контрастный горох с жемчужным отливом. Крупную бусину обрамляет двойное кольцо.
function pearls(g, p) {
  for (let j = 0; j <= 4; j++) for (let i = j % 2 / 2; i <= 4; i++) {
    const x = i * 64, y = j * 64, major = i === 2 && j === 2, r = major ? 20 : j % 2 ? 8 : 13;
    if (major) { dot(g, x, y, 27, p.ink); line(g, 2.5, GOLD); }
    const l = g.createRadialGradient(x - r * .34, y - r * .4, 0, x, y, r);
    l.addColorStop(0, '#fff'); l.addColorStop(.55, CREAM); l.addColorStop(1, j % 2 ? p.petal : p.leaf);
    dot(g, x + 1, y + 2, r + 1, p.ink); dot(g, x, y, r, l); dot(g, x - r * .36, y - r * .4, r * .28, '#fff');
  }
}

// Роза ветров, полумесяцы и маленькие четырёхлучевые звёзды на бархате.
function stars(g, p) {
  const night = p.hue === 'gold' ? p.ink : GOLD;
  const star = (x, y, r, tilt, large) => place(g, x, y, r, tilt, () => {
    if (large) { dot(g, 0, 0, .63, p.ink); line(g, .04, GOLD); }
    const n = large ? 8 : 4;
    for (let i = 0; i < n; i++) {
      g.rotate(TAU / n);
      const h = large && i % 2 ? .72 : 1;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(-.21, -.18); g.lineTo(0, -h); g.lineTo(.21, -.18);
      g.fillStyle = i % 2 ? night : CREAM; g.fill();
      g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -h); g.lineTo(.21, -.18); g.fillStyle = i % 2 ? p.petal : large ? GOLD : night; g.fill();
    }
    dot(g, 0, 0, .23, CREAM);
    if (large) { dot(g, 0, 0, .17, p.leaf); line(g, .04, p.ink); }
  });
  star(128, 128, 51, 0, true);
  for (const x of [0, SIDE]) for (const y of [0, SIDE]) star(x, y, 32, .42, true);
  for (const [x, y, a] of [[47, 159, -.3], [204, 89, 2.6]]) place(g, x, y, 1, a, () => {
    g.beginPath(); g.arc(0, 0, 23, -1.2, 1.2, true); g.bezierCurveTo(-15, 16, -11, -16, 8, -21);
    g.fillStyle = night; g.fill(); line(g, 1.8, CREAM); star(9, -1, 9, 0, false);
  });
  for (const [x, y, r] of [[49, 54, 18], [89, 32, 9], [158, 53, 12], [223, 34, 7], [38, 103, 7], [88, 174, 10], [39, 210, 14], [136, 219, 17], [203, 189, 24], [224, 141, 10]]) star(x, y, r, .14, false);
  for (const [x, y] of [[20, 72], [70, 87], [110, 63], [147, 23], [179, 40], [236, 58], [188, 144], [171, 181], [93, 218], [52, 233], [175, 231], [224, 220]]) dot(g, x, y, 3, p.leaf);
}

const motifs = [sakura, pearls, stars];
/** Чистая плитка для шейдера и рулонов. Прямоугольную карточку заполняем повторами без растяжения. */
export function paintTile(canvas, id) {
  const f = byId(DESIGNER_FABRICS, id);
  const { width: w, height: h } = canvas, side = Math.min(w, h);
  if (!f || !side) return canvas;
  const g = canvas.getContext('2d'), nx = Math.ceil((w / side - 1) / 2), ny = Math.ceil((h / side - 1) / 2);
  g.save(); g.fillStyle = f.color; g.fillRect(0, 0, w, h);
  for (let j = -ny; j <= ny; j++) for (let i = -nx; i <= nx; i++) {
    place(g, (w - side) / 2 + i * side, (h - side) / 2 + j * side, side / SIDE, 0, () => {
      g.beginPath(); g.rect(0, 0, SIDE, SIDE); g.clip(); motifs[f.print](g, DESIGNER_COLORS[f.palette]);
    });
  }
  g.restore(); return canvas;
}

/** На эскизе и карточках свет на складках уже есть. На платье тот же рисунок освещает сцена. */
export function paintPrint(canvas, id) {
  paintTile(canvas, id);
  const g = canvas.getContext('2d'), { width: w, height: h } = canvas;
  const fold = g.createLinearGradient(0, 0, w, h * .22);
  for (const [u, color] of [[0, '#300b3955'], [.13, '#ffefef35'], [.28, '#300b3938'], [.49, '#fff7dd15'], [.61, '#300b3920'], [.72, '#fff7dd35'], [.87, '#300b3949'], [1, '#fff7dd14']]) fold.addColorStop(u, color);
  g.save(); g.fillStyle = fold; g.fillRect(0, 0, w, h); g.restore(); return canvas;
}
