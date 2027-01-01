// places.js — «как снято»: на каждое место свой свет, световая комната для отражений, пол, воздух и цветокоррекция.
// Цвета ключа, заполнения и контрового приходят из assets/plates/plates.json (сняты «Артом» с картинок);
// здесь — силы, углы и форма света. Углы в градусах: az 0 — от камеры, минус — слева; el — высота.

/** Плоскости кадра из DESIGN.md: стык пола и дальней стены на 57% высоты кадра «в рост» даёт стену в 3,53 м за героиней. */
export const WALL_Z = -3.53;
/** Камера, под которую нарисованы задники: ею картинка проецируется обратно на пол и стену. */
export const PLATE_CAM = { pos: [0, 1.30, 5.4], at: [0, .72, 0], fov: 30, aspect: 1080 / 2340 };
/** Видимый размер столешницы, м (стык «Стол и машинка» в PLAN.md). */
export const TABLE_SIZE = [.62, 1.34];

// Экспозиция. key.i ≈ π — белая матовая ткань лицом к ключу светится ровно на единицу. Комната (env) добавляет в тени около четверти:
// окна узкие и яркие — на атласе видны полосой, а заливки почти не дают. Сверка — .work/look/irr.mjs.
/** Мягкие боксы световой комнаты: [az, el, полуширина°, полувысота°, сила, цвет, мягкость края 0..1, переплёт 0|1]. */
const B = (az, el, hw, hh, i, color, soft = .25, panes = 0) => ({ az, el, hw, hh, i, color, soft, panes });

export const PLACES = {
  atelier: {
    key: { i: 3.1, color: '#ffd9ab', az: -40, el: 42 }, fill: { i: .30, color: '#c3cdf0', az: 62, el: 14 }, rim: { i: 1.9, color: '#ffe6bd', az: 150, el: 32 },
    hemi: { i: .12, sky: '#fff1de', ground: '#b98d6c' },
    env: { i: 1, top: [.17, .155, .15], mid: [.13, .112, .105], bot: [.075, .052, .038], boxes: [
      B(-50, 24, 5, 38, 9, '#ffd8a6', .12, 1), B(-78, 24, 5, 38, 7.5, '#ffcf98', .12, 1), B(-112, 22, 5, 34, 5, '#ffc58a', .14, 1),
      B(72, 18, 20, 42, .34, '#cfd6f2', .6), B(148, 30, 6, 36, 6, '#ffe3bb', .2), B(12, 72, 30, 9, .8, '#fff0dc', .5) ] },
    floor: { type: 'wood', gloss: .30, rough: 2.6 }, shadow: { k: .72, tint: '#5a3c4a' }, shaft: { i: .16, color: '#ffd9a0' }, glow: 1.35, back: [.62, .76, .46, .14], tone: [.955, 1, .95],
    air: 'dust', grade: { exposure: 1.0, contrast: .30, sat: 1.06, shadows: '#3a2340', lights: '#ffe9cf', split: .06, vig: .42 },
  },
  garden: {
    key: { i: 3.0, color: '#ffcf98', az: -40, el: 34 }, fill: { i: .40, color: '#a9c4ee', az: 58, el: 22 }, rim: { i: 2.4, color: '#ffe0a6', az: 150, el: 26 },
    hemi: { i: .14, sky: '#cdbfe6', ground: '#7f7a55' },
    env: { i: 1, top: [.15, .17, .30], mid: [.20, .15, .15], bot: [.055, .06, .04], boxes: [
      B(-56, 12, 13, 12, 6.5, '#ffb877', .7), B(-28, 40, 26, 10, .9, '#ffd2b6', .8), B(148, 14, 9, 16, 6, '#ffcf86', .5), B(80, 40, 34, 24, .40, '#a9bcf0', .8),
      B(-100, 34, 4, 4, 14, '#ffc56e', .4), B(38, 34, 3, 3, 12, '#ffc56e', .4), B(102, 24, 3, 3, 12, '#ffc56e', .4) ] },
    floor: { type: 'stone', gloss: .10, rough: 3.6 }, shadow: { k: .66, tint: '#463a5c' }, shaft: { i: .10, color: '#ffc98a' }, deep: 1, glow: 1.2, back: [.60, .80, .46, .16], tone: [.96, 1, 1],
    air: 'fireflies', grade: { exposure: 1.0, contrast: .30, sat: 1.07, shadows: '#2c2750', lights: '#ffe3bd', split: .08, vig: .44 },
  },
  opera: {
    key: { i: 3.2, color: '#ffdcae', az: -38, el: 46 }, fill: { i: .30, color: '#d2b6de', az: 60, el: 16 }, rim: { i: 2.6, color: '#ffcf7a', az: 150, el: 36 },
    hemi: { i: .10, sky: '#ffe6c8', ground: '#7a4640' },
    env: { i: 1, top: [.16, .11, .08], mid: [.12, .08, .075], bot: [.05, .03, .028], boxes: [
      B(-46, 26, 4, 40, 9.5, '#ffd596', .15, 1), B(-76, 26, 4, 40, 8, '#ffcd88', .15, 1), B(48, 24, 3.5, 38, 3.6, '#ffcf92', .2, 1), B(80, 24, 4, 38, 3, '#ffc988', .2, 1),
      B(150, 30, 5, 36, 7, '#ffd38a', .2), B(-10, 66, 16, 8, 4, '#ffdfae', .5), B(-140, 24, 6, 30, 2.6, '#ff9f7a', .3) ] },
    floor: { type: 'marble', gloss: .52, rough: 1.5 }, shadow: { k: .66, tint: '#4a2a36' }, shaft: { i: .06, color: '#ffd79a' }, glow: 1.3, back: [.84, .84, .30, .08], tone: [1, 1, .98],
    air: 'gold', grade: { exposure: 1.0, contrast: .30, sat: 1.05, shadows: '#3a1530', lights: '#ffe4b8', split: .08, vig: .44 },
  },
  ball: {
    key: { i: 3.0, color: '#dfe8ff', az: -42, el: 48 }, fill: { i: .55, color: '#ffc48e', az: 64, el: 10 }, rim: { i: 2.8, color: '#b9d4ff', az: 152, el: 34 },
    hemi: { i: .14, sky: '#a9bdf2', ground: '#54507e' },
    env: { i: 1, top: [.09, .12, .24], mid: [.10, .11, .20], bot: [.04, .04, .08], boxes: [
      B(-52, 34, 6, 32, 8, '#dbe8ff', .25), B(-90, 24, 5, 38, 4.5, '#a9c4ff', .2, 1), B(66, 10, 5, 12, 6, '#ffb56c', .5), B(96, 22, 3.5, 3.5, 14, '#ffbe74', .4), B(38, 26, 3, 3, 13, '#ffc27c', .4),
      B(150, 32, 6, 36, 7.5, '#bcd5ff', .22), B(8, 74, 30, 9, .8, '#b8c8ff', .6) ] },
    floor: { type: 'marble', gloss: .50, rough: 1.7 }, shadow: { k: .62, tint: '#24244c' }, shaft: { i: .10, color: '#b9ccff' }, glow: 1.3, back: [.72, .88, .40, .10], tone: [.95, 1, 1.04],
    air: 'petals', grade: { exposure: 1.02, contrast: .30, sat: 1.06, shadows: '#17184a', lights: '#eaf0ff', split: .08, vig: .44 },
  },
  winter: {
    key: { i: 3.0, color: '#fff0dd', az: -40, el: 40 }, fill: { i: .40, color: '#a8ccff', az: 62, el: 16 }, rim: { i: 2.5, color: '#e4f4ff', az: 150, el: 34 },
    hemi: { i: .15, sky: '#e2f1ff', ground: '#93aecb' },
    env: { i: 1, top: [.17, .20, .26], mid: [.14, .165, .21], bot: [.10, .125, .165], boxes: [
      B(-50, 26, 4.5, 42, 8, '#f1f7ff', .12, 1), B(-80, 26, 4.5, 42, 7, '#e2f0ff', .12, 1), B(-112, 26, 4.5, 40, 5, '#cfe6ff', .15, 1), B(70, 22, 5, 40, 2.0, '#c5e0ff', .2, 1), B(100, 22, 5, 40, 1.6, '#bcdcff', .2, 1),
      B(150, 32, 6, 38, 7, '#eef8ff', .2), B(6, 70, 26, 9, 1.0, '#f4faff', .5) ] },
    floor: { type: 'ice', gloss: .62, rough: 1.2 }, shadow: { k: .56, tint: '#4a6a9c' }, shaft: { i: .10, color: '#e8f4ff' }, glow: 1.0, back: [.58, .95, .46, .12], tone: [.95, 1, 1.03],
    air: 'snow', grade: { exposure: 1.0, contrast: .28, sat: 1.07, shadows: '#1c2f5e', lights: '#fff6ea', split: .06, vig: .36 },
  },
  table: {
    key: { i: 3.0, color: '#ffe3c2', az: -48, el: 46 }, fill: { i: .35, color: '#c9d4f2', az: 60, el: 40 }, rim: { i: 1.0, color: '#ffe9cd', az: 165, el: 34 },
    hemi: { i: .15, sky: '#fff4e6', ground: '#b08d72' },
    env: { i: 1, top: [.20, .185, .17], mid: [.13, .115, .105], bot: [.08, .06, .046], boxes: [
      B(-60, 44, 11, 26, 5, '#ffe0b6', .3, 1), B(170, 52, 20, 12, 2.4, '#fff0dc', .5), B(66, 40, 18, 30, .5, '#cfd8f4', .6), B(-110, 30, 7, 34, 4, '#ffd3a0', .2, 1) ] },
    floor: { type: 'table', gloss: .10, rough: 3.4 }, shadow: { k: .70, tint: '#4e342e' }, shaft: { i: 0, color: '#ffffff' }, glow: .9, back: [.62, .75, .30, 0], tone: [.95, 1, .96],
    air: null, grade: { exposure: 1.0, contrast: .24, sat: 1.05, shadows: '#3a2434', lights: '#ffeeda', split: .05, vig: .28 },
  },
  machine: {
    key: { i: 3.0, color: '#ffe0bb', az: -46, el: 44 }, fill: { i: .40, color: '#c6d2f4', az: 60, el: 26 }, rim: { i: 1.6, color: '#ffe6c4', az: 158, el: 36 },
    hemi: { i: .14, sky: '#fff2e2', ground: '#a98468' },
    env: { i: 1, top: [.19, .17, .155], mid: [.135, .115, .105], bot: [.08, .058, .044], boxes: [
      B(-56, 28, 6, 36, 8, '#ffd9aa', .12, 1), B(-88, 28, 6, 36, 6.5, '#ffd09b', .12, 1), B(70, 24, 20, 38, .45, '#cfd8f4', .5), B(150, 40, 8, 30, 5, '#ffe7c6', .25), B(10, 74, 30, 9, .9, '#fff0dc', .5) ] },
    floor: { type: 'table', gloss: .14, rough: 3.0 }, shadow: { k: .68, tint: '#4e342e' }, shaft: { i: .08, color: '#ffdcaa' }, glow: 1.0, back: [.58, .72, .35, 0], tone: [.94, 1, .96],
    air: 'dust', grade: { exposure: 1.0, contrast: .26, sat: 1.05, shadows: '#3a2434', lights: '#ffeeda', split: .05, vig: .34 },
  },
};
/** Задник для каждого места: у стола и машинки за столешницей видна размытая мастерская. */
export const PLATE_OF = { atelier: 'atelier', garden: 'garden', opera: 'opera', ball: 'ball', winter: 'winter', table: 'atelier', machine: 'atelier' };
