// Живопись на задниках 945 × 2048. Стена сходится с полом на y=1168.
// У превью и у сцены одна роспись. Сама роспись не меняет обстановку в игре.
const W = 945, H = 2048;
const SILK = [
  { dark: '#713345', mid: '#b4576c', light: '#ffbbaf', metal: '#cf8646', shine: '#ffedb7' },
  { dark: '#11413f', mid: '#238173', light: '#a5e1c4', metal: '#c5986b', shine: '#fff7dd' },
  { dark: '#252753', mid: '#425797', light: '#92b8fb', metal: '#c68530', shine: '#fff3a7' },
];
const lanterns = {};
export const decorations = { atelier: null, garden: null };

export function setLanterns(active) { decorations.garden = active ? lanterns : null; }

export function setRoom({ level, style, name }) {
  const d = decorations.atelier;
  if (level < 2) decorations.atelier = null;
  else if (!d || d.level !== level || d.style !== style || d.name !== name) decorations.atelier = { level, style, name };
}

// Исходник в сцене уже перевёрнут при декодировании WebP. Оставляем UV, размеры и тип текстуры прежними.
export function paintPlate(base, decor, flipped, surface, signY = 272) {
  if (!decor) return base;
  const c = surface || document.createElement('canvas');
  if (!surface) { c.width = base.width; c.height = base.height; }
  const g = c.getContext('2d', { alpha: false });
  g.drawImage(base, 0, 0);
  g.save();
  if (flipped) { g.translate(0, c.height); g.scale(1, -1); }
  g.scale(c.width / W, c.height / H);
  if (decor === lanterns) festival(g);
  else interior(g, decor, signY);
  g.restore();
  return c;
}

// Держим исходник только на время показа карточки. Менять образцы можно, пока грузится картинка.
const previews = new WeakMap();
export async function roomPreview(canvas, room) {
  let item = previews.get(canvas);
  if (!item) {
    const img = new Image();
    img.src = new URL('../../../a/76346ee8/plates/atelier.webp', import.meta.url).href;
    item = { img, loaded: img.decode().catch(() => null) };
    previews.set(canvas, item);
  }
  item.room = room;
  await item.loaded;
  if (item.room !== room || !canvas.width || !canvas.height) return;
  const g = canvas.getContext('2d'), h = Math.min(H, Math.max(1070, W * canvas.height / canvas.width));
  // Для низкого баннера шире квадрата оставляем в кадре предметы, вывеску и линию пола.
  const top = Math.max(0, 667 - h / 2);
  g.save(); g.scale(canvas.width / W, canvas.height / h); g.translate(0, -top);
  if (item.img.naturalWidth) g.drawImage(item.img, 0, 0, W, H);
  else box(g, 0, 0, W, H, wash(g, 0, 0, W, H, '#fff3ce', '#dfa995', '#aa6d52'));
  if (room.level > 1) interior(g, room);
  g.restore();
}

function stops(gradient, colors) {
  colors.forEach((c, i) => gradient.addColorStop(i / (colors.length - 1), c));
  return gradient;
}
function wash(g, x, y, X, Y, ...colors) { return stops(g.createLinearGradient(x, y, X, Y), colors); }
function box(g, x, y, w, h, color) { g.fillStyle = color; g.fillRect(x, y, w, h); }
function paint(g, path, fill, edge, width) {
  if (fill) { g.fillStyle = fill; g.fill(path); }
  if (edge) { g.lineWidth = width; g.strokeStyle = edge; g.stroke(path); }
}
function oval(g, x, y, w, h, color, edge, width) {
  const p = new Path2D(); p.ellipse(x, y, w, h, 0, 0, 2 * Math.PI);
  paint(g, p, color, edge, width);
}
function glow(g, x, y, w, h, color) {
  g.save(); g.translate(x, y); g.scale(w, h);
  const a = stops(g.createRadialGradient(0, 0, 0, 0, 0, 1), [color, color.slice(0, 7) + '00']);
  box(g, -1, -1, 2, 2, a); g.restore();
}
function star(g, x, y, r) {
  g.save(); g.translate(x, y); g.scale(r, r);
  glow(g, 0, 0, 2.4, 2.4, '#ffe69794');
  paint(g, new Path2D('M0 -1.6 Q.06 -.05 1 0 Q.06 .05 0 1.6 Q-.06 .05 -1 0 Q-.06 -.05 0 -1.6'), '#fffdeb');
  g.restore();
}

function interior(g, { level, style, name }, signY = 272) {
  const p = SILK[style] || SILK[0];
  const gold = wash(g, 0, 0, 870, 240, p.metal, p.shine, p.metal, p.shine, '#a9673a', p.shine, p.metal);
  g.lineJoin = g.lineCap = 'round';
  // Перекрас ткани на рейле с сохранением складок подложки.
  g.save();
  g.clip(new Path2D('M825 704L945 628V1168H799Q808 760 825 704'));
  g.globalCompositeOperation = 'color'; box(g, 795, 618, 160, 560, p.mid);
  g.globalCompositeOperation = 'multiply'; box(g, 795, 618, 160, 560, p.mid + '62');
  g.restore();
  if (level >= 4) windowBay(g, level, p, gold);
  if (level >= 5) paris(g, p, gold, level);
  mirror(g, p);
  seats(g, p, gold);
  if (level >= 6) gala(g, p, gold);
  if (level >= 3) plaque(g, name, p, gold, level, signY);
}

// Трёхслойное овальное зеркало с отражённым окном. Узкий свет идёт от левой створки.
function mirror(g, p) {
  g.save(); g.translate(699, 687);
  const gold = wash(g, -92, -170, 114, 160, '#aa704e', p.shine, p.metal, '#ffefc7', '#ac6740', p.shine, p.metal);
  glow(g, 16, 23, 155, 268, '#54233dc4');
  oval(g, 3, 5, 116, 206, '#8e543e');
  oval(g, 0, 0, 115, 205, gold);
  oval(g, 0, 0, 100, 188, p.dark, '#9d623c', 4);
  const glass = new Path2D(); glass.ellipse(0, 0, 93, 181, 0, 0, 2 * Math.PI);
  paint(g, glass, wash(g, -75, -100, 111, 130, '#fce4c7', '#b9afc5', '#d2dedb', '#ffe8d0', '#ce928c'), gold, 6);
  g.save(); g.clip(glass);
  paint(g, new Path2D('M-97 151L-80 -82Q-33 -211 -34 -78L-45 161ZM-18 126L-12 -45Q6 -132 10 -41L6 122Z'), '#fff4d475');
  paint(g, new Path2D('M-75 -181L103 -52V-9L-104 -152ZM-102 -126L103 26V43L-102 -97Z'), '#fff8ef7e');
  glow(g, -56, 23, 115, 195, '#fff1beac');
  g.restore();
  for (const side of [-1, 1]) {
    g.save(); g.scale(side, 1);
    paint(g, new Path2D('M0 -208 C39 -250 69 -208 39 -201 C61 -218 40 -224 6 -194'), gold);
    paint(g, new Path2D('M0 -225Q32 -202 0 -187Q-27 -202 0 -225'), p.mid, gold, 5);
    g.restore();
  }
  star(g, -91, -106, 20); star(g, 89, 107, 12);
  g.restore();
}

// Комод под старым букетом и бархатный пуф на ножках.
function seats(g, p, gold) {
  const silk = wash(g, 38, 0, 268, 0, p.mid, p.light, p.mid, p.dark);
  glow(g, 720, 1172, 211, 30, '#6d30488c');
  for (const x of [613, 789, 62, 234]) {
    paint(g, new Path2D('M'+x+' 1100h23l-7 63h-9Z'), gold, '#854939', 2);
  }
  box(g, 605, 1020, 213, 122, wash(g, 599, 1005, 826, 1165, p.mid, p.dark));
  for (const y of [1028, 1082]) {
    box(g, 613, y, 195, 50, gold);
    box(g, 616, y + 3, 189, 43, wash(g, 0, y, 0, y + 50, p.mid, p.dark));
    oval(g, 711, y + 25, 16, 9, gold);
  }
  box(g, 590, 1014, 239, 15, wash(g, 0, 1014, 0, 1029, '#fff5d5', p.metal, '#a35f44'));
  glow(g, 160, 1168, 206, 39, '#6d30489a');
  const velvet = new Path2D('M32 1022Q35 983 153 984T270 1022L264 1108Q156 1154 40 1108Z');
  paint(g, velvet, silk, p.dark, 3);
  paint(g, new Path2D('M40 1102Q155 1146 265 1102'), null, gold, 10);
  oval(g, 151, 1021, 118, 34, wash(g, 32, 984, 230, 1054, '#ffecd0', p.light, p.mid), p.mid, 4);
  for (let i = -2; i < 3; i++) oval(g, 151 + i * 44, 1080 - i * i * 3, 5, 5, gold);
}

// Именная эмаль на двух подвесах, центральное поле рассчитано под заголовок во всю ширину.
function plaque(g, name, p, gold, level, signY) {
  g.save(); g.translate(511, signY);
  for (const x of [-159, 159]) box(g, x, -signY, 5, signY - 26, gold);
  const sign = new Path2D('M-236 0Q-214 -7 -209 -44H-79Q0 -77 79 -44H209Q214 -7 236 0Q214 7 209 44H79Q0 77 -79 44H-209Q-214 7 -236 0Z');
  g.translate(4, 9); paint(g, sign, '#7f4e3ec9', '#8b483c7a', 9); g.translate(-4, -9);
  paint(g, sign, wash(g, 0, -61, 0, 47, p.dark, p.mid, p.dark), gold, 9);
  g.save(); g.scale(.953, .84); paint(g, sign, null, p.shine, 2); g.restore();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'italic 600 57px Cormorant, Georgia, serif';
  g.fillStyle = '#fff3d4'; g.fillText(name || '', 0, -1, 357);
  star(g, -202, -38, 12); star(g, 212, 19, 9);
  if (level === 6) {
    paint(g, new Path2D('M-45 -59L-61 -98L-26 -80L0 -117L26 -80L61 -98L45 -59Z'), gold, p.shine, 3);
    oval(g, 0, -85, 8, 12, p.mid); star(g, 0, -116, 12);
  }
  g.restore();
}

// Высокий эркер, радиальные переплёты и мягкая глубина за стеклом. Столик с цветами остаётся перед окном.
function windowBay(g, level, p, gold) {
  const aperture = new Path2D('M343 855V562A235 235 0 0 1 813 562L807 855Z');
  g.save(); g.clip(aperture);
  const sky = level === 6 ? ['#767bb1', '#e4aec2', '#ffdeb5'] : ['#a4cadc', '#ffe8d9', '#ffdda7'];
  box(g, 316, 295, 509, 858, wash(g, 0, 330, 0, 817, ...sky, '#edc5a5'));
  glow(g, 433, 571, 194, 250, '#fffdd9c7');
  for (let i = 0; i < 13; i++) {
    const x = 340 + 38 * i, y = 714 + 64 * Math.cos(i * 5);
    oval(g, x, y, 78, 118, wash(g, x, y - 100, x + 40, y + 80, '#eca29556', '#a379946a'));
    oval(g, x + 19, y + 104, 60, 120, '#90799333');
    glow(g, x, y - 24, 30, 43, '#ffefbca9');
  }
  box(g, 339, 800, 490, 350, wash(g, 0, 800, 0, 1150, '#eab9ac', '#fff0d6', '#d2ad97'));
  for (const y of [564, 805, 841]) box(g, 333, y, 490, 9, gold);
  for (let a = 0; a <= Math.PI; a += Math.PI / 8) {
    g.save(); g.translate(578, 564); g.rotate(a);
    box(g, -230, -3, 224, 6, '#ae715e9b'); g.restore();
  }
  for (const r of [78, 198, 226]) {
    const fan = new Path2D(); fan.arc(578, 564, r, Math.PI, 2 * Math.PI);
    paint(g, fan, null, gold, 8);
  }
  for (const x of [423, 575, 730]) box(g, x, 562, 11, 600, gold);
  paint(g, new Path2D('M343 475L564 994H616L395 432Z'), '#fff5db52');
  g.restore();
  paint(g, new Path2D('M344 855V562A235 235 0 0 1 814 562V855'), null, gold, 15);
  box(g, 335, 855, 483, 22, wash(g, 0, 855, 0, 877, '#fff2de', '#f3c599', '#b67956'));
  box(g, 345, 877, 464, 14, wash(g, 0, 877, 0, 891, '#77333651', '#935a3100'));
  box(g, 358, 898, 225, 228, '#ae715947');
  box(g, 364, 904, 213, 216, wash(g, 370, 900, 528, 1095, '#d6a999', '#ffcfa8', '#e5b3a5'));
  glow(g, 453, 671, 191, 224, '#fff6db93');
  glow(g, 426, 1170, 238, 31, '#fff7b797');
}

// Бутик. Башня и мансарды за прежним левым окном, шёлковая маркиза над витриной.
function paris(g, p, gold, level) {
  g.save();
  g.clip(new Path2D('M21 607L32 340Q41 96 114 54Q192 156 185 327L178 1047Q51 855 21 607Z'));
  box(g, -10, 30, 202, 1020, wash(g, 0, 106, 0, 775, level === 6 ? '#7785c1' : '#f5bbb5', '#ffd8b0', '#ffeaba'));
  glow(g, 47, 498, 113, 127, '#fffbe3');
  const steel = wash(g, 0, -117, 0, 188, '#925970', '#935967', '#b48379');
  g.translate(101, 478);
  paint(g, new Path2D('M-4 -91H4Q7 91 89 219H48C32 158 -32 158 -48 219H-89Q-7 91 -4 -91ZM0 0L-25 126H25Z'), steel);
  for (const [y, w] of [[-98, 9], [36, 22], [89, 39], [149, 63]]) box(g, -w, y, 2 * w, 9, steel);
  box(g, -2, -133, 4, 41, steel);
  for (let i = 0; i < 5; i++) {
    const y = 183 + 33 * Math.cos(i * 3);
    const x = i * 48 - 117;
    box(g, x, y, 52, 420, wash(g, x, y, x + 70, y + 257, '#bf8590', '#e5b49e'));
    box(g, x + 13, y - 24, 11, 25, '#a67682');
    paint(g, new Path2D('M' + (x - 3) + ' ' + (y + 22) + 'l8 -33h42l8 33Z'), '#9c7585');
    for (let j = 0; j < 3; j++) for (let k = 0; k < 5; k++) box(g, x + 8 + j * 15, y + 32 + k * 33, 7, 17, '#ffdf94');
  }
  for (const y of [-177, 289]) box(g, -132, y, 248, 8, gold);
  glow(g, -90, 226, 238, 128, '#ffe895e0');
  glow(g, -40, 442, 210, 226, '#ffefc991');
  g.restore();
  for (let i = -1; i < 6; i++) {
    g.save(); g.translate(51 * i, 0);
    const cloth = i % 2 ? ['#fff8df', '#ecb88b'] : [p.mid, p.dark];
    paint(g, new Path2D('M0 165H52V311C52 348 0 348 0 311Z'), wash(g, 0, 165, 0, 333, cloth[1], cloth[0], cloth[0], cloth[1], cloth[0]), gold, 2);
    g.restore();
  }
  box(g, 0, 159, 306, 13, gold);
}

// Последняя ступень — кулисы из бархата, золотые кисти и подвесы из хрусталя.
function gala(g, p, gold) {
  box(g, 0, 0, W, H, wash(g, 0, 0, 0, 1400, p.dark + '8a', p.dark + '22', p.mid + '35'));
  for (const side of [0, 1]) {
    g.save();
    if (side) { g.translate(W, 0); g.scale(-1, 1); }
    for (let i = 0; i < 4; i++) {
      const w = 409 - i * 87;
      const silk = new Path2D('M0 -10H' + w + 'Q' + (w - 81) + ' 306 ' + (61 - i * 13) + ' 417Q45 863 ' + (109 - i * 26) + ' 1169H0Z');
      paint(g, silk, wash(g, 0, 0, w * .65, w * .42, p.dark, p.mid, p.dark, p.mid, p.dark), gold, i ? 2 : 8);
    }
    for (let i = 0; i < 4; i++) {
      const x = 25 * i;
      const strip = new Path2D('M' + (4 + 13 * i) + ' 416Q' + (x * .56) + ' 880 ' + x + ' 1168h26Q' + (x * .56 + 17) + ' 840 ' + (17 + 13 * i) + ' 416Z');
      paint(g, strip, wash(g, x, 0, x + 26, 0, p.mid, p.dark, p.mid));
    }
    box(g, 0, 409, 66, 22, gold);
    paint(g, new Path2D('M66 421Q86 443 69 493L100 493Z'), gold);
    for (const [x, y] of [[131, 264], [212, 378], [270, 244], [309, 320]]) {
      box(g, x, 0, 3, y, gold);
      for (let k = 0; k < 4; k++) oval(g, x + 1, y - k * 17, 5, 6, '#fff5b9');
      glow(g, x, y + 19, 62, 80, '#ffdc6edb');
      oval(g, x, y + 27, 11, 21, '#fff9d6', '#ffefab', 3);
      star(g, x, y + 28, 27);
    }
    g.restore();
  }
}

// Фотосессия. Красный рисовый шёлк над дорожкой, цветные пятна света на камне.
function festival(g) {
  box(g, 0, 0, W, H, wash(g, 0, 0, 0, H, '#2823548e', '#48265582', '#71395335'));
  for (const [y, h] of [[-90, 246], [221, 130]]) {
    const cord = new Path2D(); cord.moveTo(-2, y); cord.quadraticCurveTo(W / 2, y + h * 2, W + 2, y);
    paint(g, cord, null, '#53253c', 5);
    for (let x = 16; x < W; x += 43) {
      const f = x / W, Y = y + h * 4 * f * (1 - f) + 10;
      glow(g, x, Y, 43, 41, '#ffba58d6'); oval(g, x, Y, 5, 6, '#fff9c9');
    }
  }
  for (const [x, y, r] of [[49, 633, 76], [195, 412, 58], [304, 232, 46], [733, 552, 47], [860, 393, 86], [621, 261, 39], [92, 176, 70], [914, 763, 66]]) {
    g.save(); g.translate(x, y); g.scale(r / 60, r / 60);
    box(g, -1.5, -800, 3, 746, '#482440');
    glow(g, 0, 0, 137, 156, '#ff9749da');
    const paper = stops(g.createRadialGradient(-7, 10, 0, 0, 0, 76), ['#fffbd0', '#ffe788', '#ff854b', '#d72738', '#8a2038']);
    oval(g, 0, 0, 59, 65, paper, '#ffbc68', 2);
    for (let k = -4; k <= 4; k++) {
      const w = 58 * Math.sqrt(1 - (k * .18) ** 2);
      paint(g, new Path2D('M-' + w + ' ' + k * 11.6 + 'q' + w + ' 9 ' + w * 2 + ' 0'), null, '#a6353b56', 1.8);
    }
    for (const dy of [-68, 57]) box(g, -24, dy, 48, 11, '#6b2632');
    box(g, -2, 67, 4, 26, '#ffb248'); oval(g, 0, 87, 7, 7, '#ffd578');
    paint(g, new Path2D('M-5 94H5L11 126H-10Z'), '#e4383d');
    g.restore();
    glow(g, x, 1268, 92, 332, '#ff874b60');
  }
}
