// Живопись на задниках 945 × 2048. Стена сходится с полом на y=1168.
// Превью и сцена используют один ракурс и один рендер мебели (tools/room).
const W = 945, H = 2048;
const colors = ['#b4576c', '#238173', '#425797'];
const finishes = ['rose', 'jade', 'sapphire'];
const lanterns = {};
export const decorations = { atelier: null, garden: null };

export function setLanterns(active) { decorations.garden = active ? lanterns : null; }

// В памяти активное оформление и последний образец. Для первой
// ступени, в том числе при первом запуске, мебель не загружаем.
let sample;
async function layer(name) {
  const img = new Image();
  img.src = new URL('../../../a/cc7854e4/plates/' + name + '.webp', import.meta.url).href;
  try { await img.decode(); return img; } catch { return null; }
}

function furniture({ style, level }) {
  if (level < 2) return null;
  if (sample && sample.style === style && sample.level === level) return sample.ready;
  const finish = finishes[style] || finishes[0];
  const ready = Promise.all([
    layer('vanity-' + finish),
    level >= 3 && layer('sign-' + finish),
    level >= 4 && layer('salon'),
    level >= 6 && layer('drapes-' + finish),
  ]).then(([vanity, sign, salon, drapes]) => {
    const incomplete = [vanity, sign, salon, drapes].includes(null);
    if (incomplete && sample?.ready === ready) sample = null;
    return { vanity, sign, salon, drapes, incomplete };
  });
  sample = { style, level, ready };
  return ready;
}

export function setRoom({ level, style, name }) {
  if (level < 2) { decorations.atelier = sample = null; return; }
  const d = decorations.atelier;
  const same = d?.level === level && d.style === style;
  if (same && d.name === name && !d.props?.incomplete) return;
  const room = { level, style, name, props: same ? d.props : null };
  decorations.atelier = room;
  // Смена ссылки просит сцену обновить текстуру один раз. Предыдущий выбор
  // мог догрузиться после нового или уже после сброса прогресса.
  if (!room.props || room.props.incomplete) furniture(room).then(props => {
    if (decorations.atelier === room) decorations.atelier = { ...room, props };
  });
}

// Исходник в сцене уже перевёрнут при декодировании WebP. Оставляем UV, размеры и тип текстуры прежними.
export function paintPlate(base, decor, flipped, surface, signY = 272) {
  if (!decor || (decor !== lanterns && !decor.props)) return base;
  const c = surface || document.createElement('canvas');
  if (!surface) { c.width = base.width; c.height = base.height; }
  const g = c.getContext('2d', { alpha: false });
  g.drawImage(base, 0, 0);
  g.save();
  if (flipped) { g.translate(0, c.height); g.scale(1, -1); }
  g.scale(c.width / W, c.height / H);
  if (decor === lanterns) festival(g);
  else interior(g, decor, signY, base, flipped);
  g.restore();
  return c;
}

// Держим исходник только на время показа карточки. Менять образцы можно, пока грузится картинка.
const previews = new WeakMap();
export async function roomPreview(canvas, room, topY) {
  let item = previews.get(canvas);
  if (!item) {
    const img = new Image();
    img.src = new URL('../../../a/cc7854e4/plates/atelier.webp', import.meta.url).href;
    item = { img, loaded: img.decode().catch(() => null) };
    previews.set(canvas, item);
  }
  item.room = room;
  const [, props] = await Promise.all([item.loaded, furniture(room)]);
  if (item.room !== room || !canvas.width || !canvas.height) return;
  const g = canvas.getContext('2d'), h = Math.min(H, W * canvas.height / canvas.width);
  const top = topY ?? Math.max(0, 741 - h / 2);
  g.save(); g.scale(canvas.width / W, canvas.height / h); g.translate(0, -top);
  if (item.img.naturalWidth) g.drawImage(item.img, 0, 0, W, H);
  else box(g, 0, 0, W, H, wash(g, 0, 0, W, H, '#fff3ce', '#dfa995', '#aa6d52'));
  if (room.level > 1) interior(g, { ...room, props }, 272, item.img, false);
  g.restore();
  return room.level === 1 || !!props?.vanity;
}

// Образцы в первом знакомстве вырезаны из тех же рендеров, что и мебель в заказах.
export async function seatSample(canvas, style) {
  const { vanity } = await furniture({ level: 2, style });
  if (!vanity) return;
  const g=canvas.getContext('2d'), w=canvas.width, h=canvas.height;
  g.drawImage(vanity, 0, 704, 334, 300, 0, 0, w, h);
  // Тень на паркете выходит за пределы вырезки. Растворяем её у краёв карточки.
  g.save();
  g.globalCompositeOperation='destination-in';
  box(g,0,0,w,h,wash(g,0,0,w,0,'#0000','#000','#000','#000','#000','#000','#000','#000','#0000'));
  const bottom=g.createLinearGradient(0,.81*h,0,h);
  bottom.addColorStop(0,'#000'); bottom.addColorStop(1,'#0000');
  box(g,0,0,w,h,bottom);g.restore();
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

function interior(g, { level, style, name, props }, signY, base, flipped) {
  const silk = colors[style] || colors[0];
  const { vanity, sign, salon, drapes } = props || {};
  g.lineJoin = g.lineCap = 'round';
  // Убираем старый столик вместе с букетом. Продолжаем стену и плинтус
  // из соседнего свободного участка той же иллюстрации.
  if (vanity && base.width && base.height) {
    g.save();
    if (flipped) { g.translate(0, H); g.scale(1, -1); }
    const y = flipped ? H - 1170 : 884;
    g.drawImage(base, 569 * base.width / W, y * base.height / H, 36 * base.width / W, 286 * base.height / H, 604, y, 198, 286);
    g.restore();
  }
  // Перекрас ткани на рейле с сохранением складок подложки.
  g.save();
  g.clip(new Path2D('M825 704L945 628V1168H799Q808 760 825 704'));
  g.globalCompositeOperation = 'color'; box(g, 795, 618, 160, 560, silk);
  g.globalCompositeOperation = 'multiply'; box(g, 795, 618, 160, 560, silk + '62');
  g.restore();
  if (salon) {
    glow(g, 594, 631, 297, 357, '#61353997');
    glow(g, 579, 877, 281, 33, '#914845ab');
    g.drawImage(salon, 320, 0, 530, 780, 320, 140, 530, 780);
    glow(g, 441, 578, 196, 275, '#fff0bd9b');
    glow(g, 496, 1196, 254, 67, '#fff2b273');
    if (level >= 5) {
      // Башня просвечивает за переплётом исходного левого окна.
      g.save();
      g.clip(new Path2D('M30 360L99 408L96 687H55L28 557ZM110 406L173 448L169 678H106Z'));
      g.globalCompositeOperation = 'multiply'; g.globalAlpha = .54;
      g.drawImage(salon, 0, 200, 200, 340, 58, 406, 148, 295);
      g.restore();
      glow(g, 140, 679, 95, 116, '#ffdeb872');
      g.save();
      g.transform(.83,.37,0,1.05,-10,86);
      g.shadowColor = '#71292e77'; g.shadowOffsetY = 10; g.shadowBlur = 13;
      g.drawImage(salon, 0, 0, 268, 188, 0, 0, 268, 188);
      g.restore();
    }
  }
  if (drapes) {
    box(g, 0, 0, W, H, wash(g, 0, 0, 0, 1400, '#30204a77', '#c7758033', silk + '1a'));
    g.drawImage(drapes, 0, 0);
    for (const x of [38, 907]) glow(g, x, 1167, 126, 28, '#57283c8c');
  }
  if (vanity) {
    glow(g, 757, 753, 154, 260, '#672f3a99');
    glow(g, 159, 1241, 142, 41, '#58293284');
    g.drawImage(vanity, 0, 320);
  }
  if (level >= 3) plaque(g, name, sign, level === 6, signY);
}

// Надпись остаётся живой. В атласе две рамки с запасом цепочек под разные экраны.
function plaque(g, name, sign, royal, signY) {
  g.save(); g.translate(511, signY);
  if (sign) {
    g.save();
    g.shadowColor = '#5226318f'; g.shadowOffsetY = 7; g.shadowBlur = 12;
    g.drawImage(sign, royal ? 512 : 0, 0, 512, 488, -256, -418, 512, 488);
    g.restore();
    star(g, -199, -43, 9);
    if (royal) star(g, 0, -117, 11);
  } else {
    g.shadowColor = '#3e1931'; g.shadowBlur = 7;
  }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'italic 600 57px Cormorant, Georgia, serif';
  g.fillStyle = '#fff3d4'; g.fillText(name || '', 0, -1, 352);
  g.restore();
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
