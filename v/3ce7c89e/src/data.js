// data.js — контент игры таблицами: ткани, отделка, декор, клиентки, места, пожелания, заказы.
// Единый источник идентификаторов: по ним называются файлы арта, материалы, иконки и правила ядра.
import { CAMPAIGN } from './campaign.js';
// Числа баланса (цены, награды, теги) крутит тред «Правила»; id и состав списков меняет только оркестратор.

/** Семейства тканей: как ткань ведёт себя в физике. mass — кг/м², stretch/bend — податливость 0..1, drag — сопротивление воздуха, damp — затухание. */
export const FAMILIES = {
  satin:   { mass: 0.14, stretch: 0.10, bend: 0.25, drag: 0.35, damp: 0.10 },
  velvet:  { mass: 0.30, stretch: 0.06, bend: 0.55, drag: 0.22, damp: 0.20 },
  chiffon: { mass: 0.05, stretch: 0.16, bend: 0.06, drag: 0.85, damp: 0.06 },
  cotton:  { mass: 0.17, stretch: 0.05, bend: 0.45, drag: 0.40, damp: 0.16 },
  brocade: { mass: 0.34, stretch: 0.03, bend: 0.75, drag: 0.20, damp: 0.24 },
  sequin:  { mass: 0.32, stretch: 0.07, bend: 0.35, drag: 0.20, damp: 0.14 },
};

/** Ткани. color — основной цвет, color2 — второй (отлив, рисунок), map — файл рисунка assets/fabrics/<map>.webp (плитка), tile — сторона плитки в метрах.
 *  hue — слово для пожеланий по цвету; tags — свойства для пожеланий; price — монеты за открытие (0 — есть сразу). */
export const FABRICS = [
  { id: 'satin_rose',       family: 'satin',   color: '#d4567d', color2: '#ffc3cf', map: null,              tile: 1,    hue: 'pink',  tags: ['shine'],            price: 0,   name: { ru: 'Атлас «Роза»',        en: 'Rose satin' } },
  { id: 'cotton_meadow',    family: 'cotton',  color: '#f6ecd9', color2: '#7d9a62', map: 'cotton_meadow',   tile: 0.34, hue: 'light', tags: ['print', 'flowers', 'light'], price: 0, name: { ru: 'Хлопок «Луг»',  en: 'Meadow cotton' } },
  { id: 'chiffon_blush',    family: 'chiffon', color: '#f2b3bd', color2: '#fff1ee', map: null,              tile: 1,    hue: 'pink',  tags: ['airy', 'light'],    price: 0,   name: { ru: 'Шифон «Румянец»',     en: 'Blush chiffon' } },
  { id: 'satin_ivory',      family: 'satin',   color: '#efe2cf', color2: '#ffffff', map: null,              tile: 1,    hue: 'light', tags: ['shine', 'light'],   price: 0,   name: { ru: 'Атлас «Айвори»',      en: 'Ivory satin' } },
  { id: 'cotton_dots',      family: 'cotton',  color: '#c42f3a', color2: '#fff6ea', map: 'cotton_dots',     tile: 0.16, hue: 'red',   tags: ['print'],            price: 75,  name: { ru: 'Хлопок «Горошек»',    en: 'Polka cotton' } },
  { id: 'velvet_wine',      family: 'velvet',  color: '#6f0f2f', color2: '#c2476a', map: null,              tile: 1,    hue: 'red',   tags: ['dark'],             price: 0,   name: { ru: 'Бархат «Вино»',       en: 'Wine velvet' } },
  { id: 'satin_emerald',    family: 'satin',   color: '#0d7458', color2: '#7fe3b8', map: null,              tile: 1,    hue: 'green', tags: ['shine'],            price: 200, name: { ru: 'Атлас «Изумруд»',     en: 'Emerald satin' } },
  { id: 'chiffon_sky',      family: 'chiffon', color: '#9fc6ee', color2: '#eef7ff', map: null,              tile: 1,    hue: 'blue',  tags: ['airy', 'light'],    price: 115, name: { ru: 'Шифон «Небо»',        en: 'Sky chiffon' } },
  { id: 'cotton_citrus',    family: 'cotton',  color: '#dfeef2', color2: '#f0b429', map: 'cotton_citrus',   tile: 0.38, hue: 'gold',  tags: ['print', 'light'],   price: 80,  name: { ru: 'Хлопок «Цитрус»',     en: 'Citrus cotton' } },
  { id: 'satin_midnight',   family: 'satin',   color: '#1b2766', color2: '#7f93ff', map: null,              tile: 1,    hue: 'blue',  tags: ['shine', 'dark'],    price: 0,   name: { ru: 'Атлас «Полночь»',     en: 'Midnight satin' } },
  { id: 'velvet_plum',      family: 'velvet',  color: '#3c1a56', color2: '#9a63c9', map: null,              tile: 1,    hue: 'plum',  tags: ['dark'],             price: 850, name: { ru: 'Бархат «Слива»',      en: 'Plum velvet' } },
  { id: 'brocade_gold',     family: 'brocade', color: '#e9d8ad', color2: '#b8862f', map: 'brocade_gold',    tile: 0.42, hue: 'gold',  tags: ['shine', 'print'],   price: 0,   name: { ru: 'Парча «Золото»',      en: 'Gold brocade' } },
  { id: 'sequin_champagne', family: 'sequin',  color: '#e7c594', color2: '#fff3d6', map: null,              tile: 1,    hue: 'gold',  tags: ['shine'],            price: 700, name: { ru: 'Пайетки «Шампань»',   en: 'Champagne sequins' } },
  { id: 'sequin_night',     family: 'sequin',  color: '#141a3a', color2: '#5a7bff', map: null,              tile: 1,    hue: 'blue',  tags: ['shine', 'dark'],    price: 600, name: { ru: 'Пайетки «Ночь»',      en: 'Night sequins' } },
  { id: 'chiffon_peony',    family: 'chiffon', color: '#fcf3e8', color2: '#e46c7c', map: 'chiffon_peony',  tile: 0.52, hue: 'light', tags: ['print', 'flowers', 'airy', 'light'], price: 200, name: { ru: 'Шифон «Пион»', en: 'Peony chiffon' } },
  { id: 'satin_crane',      family: 'satin',   color: '#0b5a55', color2: '#82ded1', map: 'satin_crane',    tile: 0.60, hue: 'green', tags: ['print', 'shine', 'dark'], price: 400, name: { ru: 'Атлас «Журавли»', en: 'Crane satin' } },
  { id: 'velvet_stars',     family: 'velvet',  color: '#121a40', color2: '#eabb64', map: 'velvet_stars',   tile: 0.48, hue: 'blue',  tags: ['print', 'shine', 'dark'], price: 235, name: { ru: 'Бархат «Созвездия»', en: 'Constellation velvet' } },
  { id: 'sequin_fan',       family: 'sequin',  color: '#934952', color2: '#ffe9ca', map: 'sequin_fan',     tile: 0.30, hue: 'pink',  tags: ['print', 'shine'],   price: 830, name: { ru: 'Пайетки «Веер»', en: 'Deco fan sequins' } },
];

/** Авторские отрезы не входят в ассортимент лавки. Индексы цвета и рисунка записаны в id и в сохранении.
 *  Шампань, мята и вишня — награды за коллекции. map здесь обозначает плитку из atelier-print.js, а не файл WebP. */
export const DESIGNER_COLORS = [
  { name: { ru: 'Малина',  en: 'Raspberry' }, color: '#be3b61', hue: 'pink',  ink: '#71183f', petal: '#ffacac', leaf: '#8bdbb7' },
  { name: { ru: 'Лагуна',  en: 'Lagoon' },    color: '#108883', hue: 'green', ink: '#07505d', petal: '#f99b85', leaf: '#95ebc2' },
  { name: { ru: 'Черника', en: 'Blueberry' }, color: '#343e88', hue: 'blue',  ink: '#1e2057', petal: '#dca8fe', leaf: '#88d9ee' },
  { name: { ru: 'Шампань', en: 'Champagne' }, color: '#eac280', hue: 'gold',  ink: '#813547', petal: '#d9526e', leaf: '#217c77' },
  { name: { ru: 'Мята', en: 'Mint' }, color: '#91d6ad', hue: 'green', ink: '#145344', petal: '#fff5ce', leaf: '#258274' },
  { name: { ru: 'Вишня', en: 'Cherry' }, color: '#8b2143', hue: 'red', ink: '#45122f', petal: '#fcb994', leaf: '#ffcb65' },
];
export const DESIGNER_PRINTS = [
  { name: { ru: 'Сакура',  en: 'Sakura' },     family: 'satin',  tile: .42, tags: ['print', 'flowers', 'shine'] },
  { name: { ru: 'Горошек', en: 'Polka dots' }, family: 'cotton', tile: .24, tags: ['print'] },
  { name: { ru: 'Звёзды',  en: 'Stars' },      family: 'velvet', tile: .38, tags: ['print', 'shine'] },
];
const designerNames = [
  [{ ru: 'Малиновая сакура', en: 'Raspberry blossom' }, { ru: 'Малиновый горошек', en: 'Raspberry dots' }, { ru: 'Малиновые звёзды', en: 'Raspberry stars' }],
  [{ ru: 'Сакура у лагуны',  en: 'Lagoon blossom' },    { ru: 'Жемчуг лагуны',     en: 'Lagoon pearls' },  { ru: 'Звёзды лагуны',    en: 'Lagoon stars' }],
  [{ ru: 'Черничная сакура', en: 'Blueberry blossom' }, { ru: 'Черничный горошек', en: 'Blueberry dots' }, { ru: 'Черничные звёзды', en: 'Blueberry stars' }],
  [{ ru: 'Золотая сакура',   en: 'Golden blossom' },    { ru: 'Золотой горошек',   en: 'Golden dots' },    { ru: 'Золотые звёзды',   en: 'Golden stars' }],
  [{ ru: 'Цветущая мята', en: 'Mint blossom' }, { ru: 'Мятный горошек', en: 'Mint dots' }, { ru: 'Мятные звёзды', en: 'Mint stars' }],
  [{ ru: 'Вишнёвый сад', en: 'Cherry orchard' }, { ru: 'Вишнёвый горошек', en: 'Cherry dots' }, { ru: 'Звёзды премьеры', en: 'Premiere stars' }],
];
export const DESIGNER_FABRICS = DESIGNER_COLORS.flatMap(({ color, hue, ink }, palette) =>
  DESIGNER_PRINTS.map(({ family, tile, tags }, print) => {
    const id = 'atelier_' + palette + print;
    return { id, designer: true, palette, print, family, color, color2: hue === 'gold' ? ink : '#fff1cb', map: id, tile, hue,
      tags: ['blue','red'].includes(hue) ? [...tags, 'dark'] : palette === 4 ? [...tags, 'light'] : tags, price: 0, name: designerNames[palette][print] };
  })
);

/** Отделка: ложится пальцем вдоль края. width — м; art — assets/trims/<id>.webp (лента с альфой, повтор по длине repeat, м) или null, если рисует код. */
export const TRIMS = [
  { id: 'lace_scallop', width: 0.035, repeat: 0.10, art: 'lace_scallop', color: '#fff8ee', tags: ['lace'],          price: 0,   name: { ru: 'Кружево-фестон',   en: 'Scallop lace' } },
  { id: 'ribbon_satin', width: 0.022, repeat: 1,    art: null,           color: '#d4567d', tags: ['ribbon'],        price: 0,   name: { ru: 'Атласная лента',   en: 'Satin ribbon' } },
  { id: 'ruffle_self',  width: 0.070, repeat: 1,    art: null,           color: null,      tags: ['ruffle'],        price: 90,  name: { ru: 'Оборка',           en: 'Ruffle' } },
  { id: 'lace_flora',   width: 0.090, repeat: 0.24, art: 'lace_flora',   color: '#fff8ee', tags: ['lace', 'flowers'], price: 100, name: { ru: 'Кружево «Флора»', en: 'Flora lace' } },
  { id: 'pearls',       width: 0.010, repeat: 0.012, art: null,          color: '#fdf4e6', tags: ['pearls'],        price: 0,   name: { ru: 'Нить жемчуга',     en: 'Pearl string' } },
  { id: 'braid_gold',   width: 0.018, repeat: 0.03, art: 'braid_gold',   color: '#d9a845', tags: ['shine', 'gold'], price: 190, name: { ru: 'Золотая тесьма',   en: 'Gold braid' } },
  { id: 'feather_soft', width: 0.080, repeat: 0.20, art: 'feather_soft', color: '#ffffff', tags: ['airy'],          price: 245, name: { ru: 'Пух марабу',       en: 'Marabou' } },
  { id: 'garland_pearl', width: 0.090, repeat: 0.16, art: null,          color: '#fdf4e6', tags: ['pearls'],        price: 130, name: { ru: 'Жемчужные гирлянды', en: 'Pearl garlands' } },
  { id: 'applique_rose', width: 0.280, repeat: 0.56, art: 'applique_rose', color: '#fff8ee', tags: ['lace', 'flowers'], price: 490, name: { ru: 'Аппликация «Розарий»', en: 'Rose appliqué' } },
];

/** Декор: прикалывается тапом. model — assets/props/<id>.glb; size — м по большей стороне; tint — красится ли в выбранный цвет. */
export const DECOR = [
  { id: 'bow_silk',      size: 0.11, tint: true,  tags: ['bow'],              price: 0,   name: { ru: 'Бант',              en: 'Silk bow' } },
  { id: 'rose_silk',     size: 0.07, tint: true,  tags: ['flowers'],          price: 0,   name: { ru: 'Шёлковая роза',     en: 'Silk rose' } },
  { id: 'gem_drop',      size: 0.03, tint: true,  tags: ['shine', 'gem'],     price: 0,   name: { ru: 'Камень-капля',      en: 'Teardrop gem' } },
  { id: 'bow_long',      size: 0.34, tint: true,  tags: ['bow'],              price: 160, name: { ru: 'Бант с лентами',    en: 'Trailing bow' } },
  { id: 'pearl_cluster', size: 0.05, tint: false, tags: ['pearls'],           price: 60,  name: { ru: 'Гроздь жемчуга',    en: 'Pearl cluster' } },
  { id: 'peony',         size: 0.12, tint: true,  tags: ['flowers'],          price: 1020, name: { ru: 'Пион',              en: 'Peony' } },
  { id: 'butterfly',     size: 0.08, tint: true,  tags: ['airy'],             price: 410, name: { ru: 'Бабочка',           en: 'Butterfly' } },
  { id: 'brooch_star',   size: 0.06, tint: false, tags: ['shine', 'gem', 'gold'], price: 880, name: { ru: 'Брошь-звезда',  en: 'Star brooch' } },
];

/** Характер платья: три пары. Ткань, крой и отделка тянут каждую в свою сторону; −1 — левое слово, +1 — правое. */
export const MOODS = {
  bold: [{ ru: 'нежное',  en: 'tender' },  { ru: 'дерзкое',   en: 'daring' }],
  rich: [{ ru: 'простое', en: 'simple' },  { ru: 'роскошное', en: 'lavish' }],
  warm: [{ ru: 'летнее',  en: 'summery' }, { ru: 'зимнее',    en: 'wintry' }],
};

/** Вклад в характер по осям bold, rich, warm в сотых долях шкалы.
 *  Для ткани — на всё платье, с учётом цвета конкретного рулона.
 *  Для отделки — на целый край, для декора — на одно украшение обычного размера. */
export const ITEM_MOODS = {
  //                  дерзость   роскошь   тепло
  satin_rose:          [  -7,        9,      -2 ],
  cotton_meadow:       [ -14,       -6,     -17 ],
  chiffon_blush:       [ -20,       -5,     -19 ],
  satin_ivory:         [ -19,        9,      -2 ],
  cotton_dots:         [  18,       -6,     -16 ],
  velvet_wine:         [  18,        9,      20 ],
  satin_emerald:       [   1,        9,       1 ],
  chiffon_sky:         [ -19,       -5,     -20 ],
  cotton_citrus:       [ -13,       -6,     -17 ],
  satin_midnight:      [   6,        9,       3 ],
  velvet_plum:         [  18,        9,      20 ],
  brocade_gold:        [   6,       38,      19 ],
  sequin_champagne:    [  18,       38,       1 ],
  sequin_night:        [  18,       38,       3 ],
  chiffon_peony:       [ -20,       -5,     -19 ],
  satin_crane:         [   6,        9,       1 ],
  velvet_stars:        [  18,        9,      20 ],
  sequin_fan:          [  18,       38,       3 ],
  atelier_00:          [  -9,        9,      -2 ],
  atelier_01:          [  15,       -6,     -16 ],
  atelier_02:          [  14,        9,      20 ],
  atelier_10:          [  -5,        9,       1 ],
  atelier_11:          [  -8,       -6,     -17 ],
  atelier_12:          [  10,        9,      20 ],
  atelier_20:          [   4,        9,       3 ],
  atelier_21:          [  12,       -6,     -15 ],
  atelier_22:          [  18,        9,      20 ],
  atelier_30:          [  -8,        2,      -2 ],
  atelier_31:          [  -7,      -16,     -17 ],
  atelier_32:          [  13,        7,      20 ],
  atelier_40:          [ -11,        1,      -5 ],
  atelier_41:          [  -6,      -10,     -18 ],
  atelier_42:          [   8,        6,      18 ],
  atelier_50:          [  12,        3,      -3 ],
  atelier_51:          [  11,       -9,     -15 ],
  atelier_52:          [  15,        8,      20 ],
  lace_scallop:        [ -16,        7,       0 ],
  ribbon_satin:        [  -3,        4,       0 ],
  ruffle_self:         [  -6,       10,       3 ],
  lace_flora:          [ -16,       13,     -12 ],
  pearls:              [  -4,       16,       0 ],
  braid_gold:          [   6,       16,       4 ],
  feather_soft:        [  -4,       16,      19 ],
  garland_pearl:       [  -6,       18,       0 ],
  applique_rose:       [ -18,       18,     -12 ],
  bow_silk:            [  -6,       16,       0 ],
  rose_silk:           [ -16,       10,     -13 ],
  gem_drop:            [  16,       14,       2 ],
  bow_long:            [  -6,       17,       1 ],
  pearl_cluster:       [  -5,       16,       0 ],
  peony:               [ -16,       10,     -13 ],
  butterfly:           [  -8,       10,     -14 ],
  brooch_star:         [  17,       16,       4 ],
};

/** Нитки: null в платье — в тон ткани. Контрастная строчка видна на швах. */
export const THREADS = [
  { id: 'ivory',   color: '#fff1d8', name: { ru: 'Сливки',  en: 'Cream' } },
  { id: 'gold',    color: '#d9a845', name: { ru: 'Золото',  en: 'Gold' } },
  { id: 'rose',    color: '#e4668c', name: { ru: 'Роза',    en: 'Rose' } },
  { id: 'scarlet', color: '#c41e3a', name: { ru: 'Алая',    en: 'Scarlet' } },
  { id: 'night',   color: '#26306e', name: { ru: 'Полночь', en: 'Midnight' } },
];

/** Клиентки. Взрослые женщины; assets/heroines/<id>/… */
export const CLIENTS = [
  { id: 'iris',  name: { ru: 'Айрис', en: 'Iris' } },
  { id: 'yuna',  name: { ru: 'Юна',   en: 'Yuna' } },
  { id: 'amara', name: { ru: 'Амара', en: 'Amara' } },
];

/** Реплики клиенток. drape — первая примерка, calm — ткань мимо пожеланий,
 *  wish — пожелание исполнено, sewn — платье сшито (even — строчка ровная, wobbly — кривая),
 *  twirl — первый полный твирл, photo — снимок; of — свои слова на каждое исполненное пожелание (нет — общее wish). */
export const LINES = {
  iris: {
    over:  { ru: 'Ой… это уже не я.',          en: 'Oh… that’s not quite me.' },
    drape: { ru: 'Ой, какая мягкая!',          en: 'Oh, it’s so soft!' },
    calm:  { ru: 'Посмотрим, что выйдет.',     en: 'Let’s see how it turns out.' },
    wish:  { ru: 'Да! Вот это!',               en: 'Yes! That’s it!' },
    sewn:  { ru: 'Сидит как влитое!',          en: 'Fits like a dream!' },
    even:  { ru: 'Швов будто и нет!', en: 'It’s like there are no seams!' },
    wobbly: { ru: 'Шов с характером. Как я!', en: 'That seam has character. Like me!' },
    twirl: { ru: 'Я лечу!',                    en: 'I’m flying!' },
    photo: { ru: 'Запомните меня такой!',      en: 'Remember me like this!' },
    of: {
      flowers: { ru: 'Целый сад на мне!', en: 'A whole garden!' },
      airy: { ru: 'Как облачко!', en: 'Like a little cloud!' },
      short: { ru: 'В таком и побегать можно!', en: 'I could run in this!' },
      floor: { ru: 'До самых туфель!', en: 'All the way to my shoes!' },
      full: { ru: 'Кружится сама!', en: 'It twirls by itself!' },
      slim: { ru: 'Будто нарисовали!', en: 'As if it were drawn on!' },
      sleeves: { ru: 'Рукава! Обожаю!', en: 'Sleeves! I love them!' },
      open: { ru: 'Плечам так легко!', en: 'My shoulders feel so free!' },
      train: { ru: 'Шлейф! Настоящий!', en: 'A train! A real one!' },
      shine: { ru: 'Сияет! Смотрите!', en: 'Look, it shines!' },
      bow: { ru: 'Бант! Какой бант!', en: 'A bow! What a bow!' },
      lace: { ru: 'Кружево, как иней!', en: 'Lace like frost!' },
      pearls: { ru: 'Жемчужинки!', en: 'Little pearls!' },
      dark: { ru: 'Тёмное… и красиво!', en: 'Dark… and so lovely!' },
      light: { ru: 'Светлое, как утро!', en: 'Light as morning!' },
      red: { ru: 'Красное! Решено!', en: 'Red! That settles it!' },
      blue: { ru: 'Синее, как вечер!', en: 'Blue like the evening!' },
      gold: { ru: 'Золото! Правда мне?', en: 'Gold! Really, for me?' },
      tender: { ru: 'Нежно-нежно!', en: 'So very tender!' },
      daring: { ru: 'Ух, какая я смелая!', en: 'Ooh, I feel brave!' },
      modest: { ru: 'Нарядно и не слишком!', en: 'Dressy, and not too much!' },
      lavish: { ru: 'Я как королева!', en: 'I feel like a queen!' },
      summery: { ru: 'Пахнет летом!', en: 'It smells of summer!' },
      cozy: { ru: 'Тепло, как в варежке!', en: 'Warm as a mitten!' },
    },
  },
  yuna: {
    over:  { ru: 'Чуть тише. Пожалуйста.',     en: 'A little quieter. Please.' },
    drape: { ru: 'Нежно. Мне нравится.',       en: 'Gentle. I like it.' },
    calm:  { ru: 'Я пока присмотрюсь.',        en: 'I’ll take a closer look.' },
    wish:  { ru: 'Именно это я и имела в виду.', en: 'Exactly what I meant.' },
    sewn:  { ru: 'Ни одной лишней складки.',   en: 'Not a fold out of place.' },
    even:  { ru: 'Строчка ровная. Я проверила.', en: 'The seam is straight. I checked.' },
    wobbly: { ru: 'Шов гуляет. Зато живой.', en: 'The seam wanders. It feels alive.' },
    twirl: { ru: 'Ещё раз. Для науки.',        en: 'Again. For science.' },
    photo: { ru: 'Готово. Я почти не моргнула.', en: 'Done. I hardly blinked.' },
    of: {
      flowers: { ru: 'Цветы пересчитала. Хватает.', en: 'I counted the flowers. Plenty.' },
      airy: { ru: 'Почти ничего не весит.', en: 'It weighs almost nothing.' },
      short: { ru: 'Теперь ноги держат такт.', en: 'Now my feet keep time.' },
      floor: { ru: 'В пол. Ровно в пол.', en: 'To the floor. Exactly.' },
      full: { ru: 'Объём верный.', en: 'The volume is right.' },
      slim: { ru: 'Чистая линия.', en: 'A clean line.' },
      sleeves: { ru: 'Рукав не мешает смычку.', en: 'The sleeve clears my bow arm.' },
      open: { ru: 'Плечам просторно.', en: 'Room for the shoulders.' },
      train: { ru: 'Шлейф вступил вовремя.', en: 'The train came in on time.' },
      shine: { ru: 'Сияет. Без фальши.', en: 'It shines. In tune.' },
      bow: { ru: 'Бант на месте.', en: 'The bow is in place.' },
      lace: { ru: 'Кружево тоньше струны.', en: 'Lace finer than a string.' },
      pearls: { ru: 'Жемчуг. Как ноты.', en: 'Pearls. Like notes.' },
      dark: { ru: 'Темно, как в зале.', en: 'Dark as the concert hall.' },
      light: { ru: 'Светло, как в до мажоре.', en: 'Bright as C major.' },
      red: { ru: 'Красный. Уверенно.', en: 'Red. Confident.' },
      blue: { ru: 'Синий. Мой регистр.', en: 'Blue. My register.' },
      gold: { ru: 'Золото. Сыграно чисто.', en: 'Gold. Cleanly played.' },
      tender: { ru: 'Пианиссимо. Да.', en: 'Pianissimo. Yes.' },
      daring: { ru: 'Громко. Мне нравится.', en: 'Loud. I like it.' },
      modest: { ru: 'Ничего лишнего. Спасибо.', en: 'Just enough. Thank you.' },
      lavish: { ru: 'Целый оркестр.', en: 'A whole orchestra.' },
      summery: { ru: 'Легко. Аллегретто.', en: 'Light. Allegretto.' },
      cozy: { ru: 'Тепло. Можно не спешить.', en: 'Warm. No need to hurry.' },
    },
  },
  amara: {
    over:  { ru: 'Нет. Верните, как было.',    en: 'No. Put it back.' },
    drape: { ru: 'Вот это — ткань.',           en: 'Now that is fabric.' },
    calm:  { ru: 'Посмотрим в движении.',      en: 'Let’s see it in motion.' },
    wish:  { ru: 'Вы читаете мои мысли.',      en: 'You read my mind.' },
    sewn:  { ru: 'Можно открывать двери.',     en: 'You may open the doors.' },
    even:  { ru: 'Безупречная строчка.', en: 'Flawless stitching.' },
    wobbly: { ru: 'Дерзкий шов. Мне идёт.', en: 'A daring seam. It suits me.' },
    twirl: { ru: 'Пусть смотрят.',             en: 'Let them look.' },
    photo: { ru: 'С этой стороны я тоже хороша.', en: 'This side is good, too.' },
    of: {
      flowers: { ru: 'Цветы без букета. Ценю.', en: 'Flowers, no bouquet. Bravo.' },
      airy: { ru: 'Легче моей верхней ноты.', en: 'Lighter than my top note.' },
      short: { ru: 'Длина дерзкая. Беру.', en: 'A bold length. I’ll take it.' },
      floor: { ru: 'До пола. Как занавес.', en: 'To the floor. Like a curtain.' },
      full: { ru: 'Сцена станет теснее.', en: 'The stage will feel smaller.' },
      slim: { ru: 'Ни складки лишней.', en: 'Not a fold wasted.' },
      sleeves: { ru: 'Рукавам — овация.', en: 'An ovation for the sleeves.' },
      open: { ru: 'Плечи видно с галёрки.', en: 'Shoulders for the gallery.' },
      train: { ru: 'Шлейф уйдёт последним.', en: 'The train leaves last.' },
      shine: { ru: 'Свет найдёт меня сам.', en: 'The light will find me.' },
      bow: { ru: 'Бант с характером.', en: 'A bow with character.' },
      lace: { ru: 'Кружево держит паузу.', en: 'Lace that holds a pause.' },
      pearls: { ru: 'Жемчуг. На бис.', en: 'Pearls. Encore.' },
      dark: { ru: 'Темно. Значит, скоро я.', en: 'Dark. I must be next.' },
      light: { ru: 'Светло, как в первом акте.', en: 'Bright as act one.' },
      red: { ru: 'Красное. Слов не нужно.', en: 'Red. No words needed.' },
      blue: { ru: 'Синее. Как перед грозой.', en: 'Blue. Like before a storm.' },
      gold: { ru: 'Золото. Наконец-то.', en: 'Gold. At last.' },
      tender: { ru: 'Нежно. Колыбельная.', en: 'Tender. A lullaby.' },
      daring: { ru: 'Дерзко. Как я люблю.', en: 'Daring. Just as I like it.' },
      modest: { ru: 'Скромно. А обернутся все.', en: 'Modest. Heads will still turn.' },
      lavish: { ru: 'Вот теперь — премьера.', en: 'Now this is opening night.' },
      summery: { ru: 'Лето. Без антракта.', en: 'Summer. No intermission.' },
      cozy: { ru: 'Тепло. Голос скажет спасибо.', en: 'Warm. My voice says thanks.' },
    },
  },
};

/** Слова про руки, от худшего к лучшему. Индекс — word из core.handsGrade. words — на карточке заказа, в строке с именем; said — итог шага (ui.verdict): там имени рядом нет, фраза называет работу сама; how — на ярлыке карточки: как в другой раз взять целое сердце. */
export const HANDS = {
  cut:  { name: { ru: 'Крой',    en: 'Cut' },  redo: { ru: 'Новый отрез', en: 'Fresh cloth' }, how: { ru: 'Держите палец на дорожке', en: 'Keep your finger on the path' },
    words: [{ ru: 'кривовато', en: 'a bit wobbly' }, { ru: 'почти чисто', en: 'nearly clean' }, { ru: 'чисто', en: 'clean' }],
    said: [{ ru: 'кривоватый крой', en: 'a wobbly cut' }, { ru: 'почти чистый крой', en: 'a nearly clean cut' }, { ru: 'чистый крой', en: 'a clean cut' }] },
  seam: { name: { ru: 'Строчка', en: 'Seam' }, redo: { ru: 'Распороть',   en: 'Unpick it' }, how: { ru: 'Держите мел под иглой', en: 'Keep the chalk under the needle' },
    words: [{ ru: 'кривовато', en: 'a bit wobbly' }, { ru: 'почти ровно', en: 'almost straight' }, { ru: 'ровно', en: 'straight' }],
    said: [{ ru: 'кривоватый шов', en: 'a wobbly seam' }, { ru: 'почти ровный шов', en: 'an almost straight seam' }, { ru: 'ровный шов', en: 'a straight seam' }] },
};

/** Повод свободного заказа: клиентка → место → две строки на выбор. О платье ни слова: о нём говорят пожелания, строка не должна с ними спорить. */
export const FREE_LINES = {
  iris: {
    garden: [{ ru: 'Яблони зацвели. Это же повод!', en: 'The apple trees are in bloom. Reason enough!' }, { ru: 'В саду праздник, а я ещё в фартуке!', en: 'A garden party, and I’m still in my apron!' }],
    opera: [{ ru: 'Мне достался билет! На сегодня!', en: 'I got a ticket! For tonight!' }, { ru: 'Дома пою сама. А тут — в оперу!', en: 'I sing at home. And now — the opera!' }],
    ball: [{ ru: 'Луна полная, туфли готовы. Пора!', en: 'Full moon, shoes ready. Time to go!' }, { ru: 'Обещала танец каждому фонарю!', en: 'I promised every lantern a dance!' }],
    winter: [{ ru: 'Снег пошёл! А во дворце горка!', en: 'It’s snowing! And the palace has a slide!' }, { ru: 'Зовут на ёлку! На самую большую!', en: 'I’m invited to see the tree! The big one!' }],
  },
  yuna: {
    garden: [{ ru: 'Играю в саду. Комары уже настроились.', en: 'I play in the garden. The mosquitoes have tuned up.' }, { ru: 'Три вальса под яблоней. Третий мой.', en: 'Three waltzes under the apple tree. The third is mine.' }],
    opera: [{ ru: 'Первая скрипка заболела. Теперь это я.', en: 'The first violin is ill. Now it is me.' }, { ru: 'Третий ряд, середина. Видно всем.', en: 'Third row, center. Everyone can see.' }],
    ball: [{ ru: 'Оркестр просит паузу. Я — танец.', en: 'The orchestra asks for a pause. I ask for a dance.' }, { ru: 'Луна сегодня в ми миноре. Подберите.', en: 'The moon is in E minor tonight. Please match it.' }],
    winter: [{ ru: 'Лёд держит ритм. Я проверила.', en: 'The ice keeps time. I checked.' }, { ru: 'Концерт во дворце. Эхо обещали хорошее.', en: 'A palace concert. I was promised a good echo.' }],
  },
  amara: {
    garden: [{ ru: 'Пою розам. Они придирчивы.', en: 'I sing to the roses. They are hard to please.' }, { ru: 'Вечер без сцены. Сцена — это я.', en: 'An evening without a stage. I am the stage.' }],
    opera: [{ ru: 'Выхожу в третьем акте. Ждать буду красиво.', en: 'I enter in act three. I shall wait beautifully.' }, { ru: 'Сегодня пою не я. Усложним ей вечер.', en: 'Someone else sings tonight. Let us not make it easy.' }],
    ball: [{ ru: 'Луна уже вышла. Я — следом.', en: 'The moon is out. I follow.' }, { ru: 'Приглашений девять. Платье одно.', en: 'Nine invitations. One dress.' }],
    winter: [{ ru: 'Дворец замёрз. Растопим.', en: 'The palace is frozen. We shall thaw it.' }, { ru: 'Зал холодный. Овации будут жаркие.', en: 'A cold hall. A warm ovation.' }],
  },
};

/** Места. Фон — assets/plates/<id>.webp. atelier — мастерская, остальные — выходы. */
export const SCENES = [
  { id: 'atelier', name: { ru: 'Мастерская',      en: 'The atelier' } },
  { id: 'garden',  name: { ru: 'Вечер в саду',    en: 'Garden party' } },
  { id: 'opera',   name: { ru: 'Премьера в опере', en: 'Opera premiere' } },
  { id: 'ball',    name: { ru: 'Лунный бал',      en: 'Moonlit ball' } },
  { id: 'winter',  name: { ru: 'Зимний дворец',   en: 'Winter palace' } },
];

/** Пожелания клиентки: одна иконка — одно видимое свойство платья. Иконка — assets/ui/wish_<id>.webp. Проверяет ядро (evaluate). */
export const WISHES = {
  flowers: { ru: 'цветы',            en: 'flowers' },
  airy:    { ru: 'лёгкая ткань',     en: 'airy fabric' },
  short:   { ru: 'выше колена',      en: 'above the knee' },
  floor:   { ru: 'в пол',            en: 'floor-length' },
  full:    { ru: 'пышная юбка',      en: 'full skirt' },
  slim:    { ru: 'по фигуре',        en: 'slim fit' },
  sleeves: { ru: 'с рукавами',       en: 'sleeves' },
  open:    { ru: 'открытые плечи',   en: 'bare shoulders' },
  train:   { ru: 'шлейф',            en: 'a train' },
  shine:   { ru: 'сияет',            en: 'it shines' },
  bow:     { ru: 'бант',             en: 'a bow' },
  lace:    { ru: 'кружево',          en: 'lace' },
  pearls:  { ru: 'жемчуг',           en: 'pearls' },
  dark:    { ru: 'тёмное',           en: 'dark' },
  light:   { ru: 'светлое',          en: 'light' },
  red:     { ru: 'красное',          en: 'red' },
  blue:    { ru: 'синее',            en: 'blue' },
  gold:    { ru: 'золото',           en: 'gold' },
  tender:  { ru: 'нежное',              en: 'tender',            axis: 'bold', zone: [-1, -0.32] },
  daring:  { ru: 'дерзкое',             en: 'daring',            axis: 'bold', zone: [0.36, 1] },
  modest:  { ru: 'нарядно, но скромно', en: 'dressy, not showy', axis: 'rich', zone: [-0.43, -0.16] },
  lavish:  { ru: 'роскошное',           en: 'lavish',            axis: 'rich', zone: [0.22, 1] },
  summery: { ru: 'летнее',              en: 'summery',           axis: 'warm', zone: [-1, -0.34] },
  cozy:    { ru: 'тёплое',              en: 'warm',              axis: 'warm', zone: [0.34, 1] },
};

/** Ткань легла мимо пожелания: клиентка сама напоминает, чего не хватает. Вежливое «посмотрим, что выйдет» новичок читал как согласие. */
export const MISS = {
  flowers: { ru: 'Красиво… А цветы?',    en: 'Lovely… And the flowers?' },
  airy:    { ru: 'А полегче найдётся?',  en: 'Anything airier?' },
  shine:   { ru: 'А где же блеск?',      en: 'Where’s the sparkle?' },
  dark:    { ru: 'А потемнее есть?',     en: 'Anything darker?' },
  light:   { ru: 'А посветлее есть?',    en: 'Anything paler?' },
  red:     { ru: 'Хорошо… А красное?',   en: 'Nice… Where’s the red?' },
  blue:    { ru: 'Хорошо… А синее?',     en: 'Nice… Where’s the blue?' },
  gold:    { ru: 'Хорошо… А золото?',    en: 'Nice… Where’s the gold?' },
  // характер: lo — булавка не дотянула до зоны, hi — перелетела
  tender:  { ru: 'Мне бы понежнее…',     en: 'Something softer, maybe…' },
  daring:  { ru: 'Мне бы дерзче…',       en: 'Something bolder, maybe…' },
  modest:  { lo: { ru: 'Мне бы понаряднее…', en: 'A touch dressier, maybe…' }, hi: { ru: 'Мне бы поскромнее…', en: 'Something quieter, maybe…' } },
  lavish:  { ru: 'Мне бы пороскошнее…',  en: 'Something richer, maybe…' },
  summery: { ru: 'Мне бы полегче…',      en: 'Something more summery…' },
  cozy:    { ru: 'Мне бы потеплее…',     en: 'Something warmer, maybe…' },
};

/** Как исполнить пожелание: подсказка по тапу на медаль. steps — на каких шагах это делается; handle и dir — за какую точку силуэта и куда тянуть;
 *  tag / hue — что подходит в лотке (свойство или цвет ткани). Проверяет test.mjs: совет обязан исполнять пожелание. */
const ALL = ['fabric', 'shape', 'decor'];
export const HOW = {
  flowers: { steps: ['fabric', 'decor'], tag: 'flowers', ru: 'Ткань с цветами на юбку. Или приколите две розы в отделке', en: 'A floral fabric for the skirt. Or pin two roses when trimming',
    at: { fabric: { ru: 'Ткань с цветами на юбку', en: 'A floral fabric for the skirt' }, decor: { ru: 'Приколите две розы', en: 'Pin two roses' } } },
  airy:    { steps: ['fabric'], tag: 'airy',             ru: 'Шифон на юбку: он самый лёгкий',              en: 'Chiffon for the skirt, the lightest of all' },
  short:   { steps: ['shape'], handle: 'hem', dir: 'up',     ru: 'Потяните подол вверх, выше колена',         en: 'Pull the hem up, above the knee' },
  floor:   { steps: ['shape'], handle: 'hem', dir: 'down',   ru: 'Потяните подол вниз, до пола',              en: 'Pull the hem down to the floor' },
  full:    { steps: ['shape'], handle: 'side', dir: 'out',   ru: 'Потяните бок юбки наружу',                  en: 'Pull the side of the skirt outward' },
  slim:    { steps: ['shape'], handle: 'side', dir: 'in',    ru: 'Прижмите бок юбки к ногам',                 en: 'Push the side of the skirt in' },
  sleeves: { steps: ['shape'], handle: 'sleeve', dir: 'down', ru: 'Потяните рукав вниз, хотя бы до локтя',    en: 'Pull the sleeve down, at least to the elbow' },
  open:    { steps: ['shape'], handle: 'sleeve', dir: 'up',  ru: 'Потяните рукав вверх, пока плечи не откроются', en: 'Pull the sleeve up until the shoulders are bare' },
  train:   { steps: ['shape'], handle: 'hem', dir: 'down',   ru: 'Тяните подол вниз до конца: ляжет шлейф',   en: 'Pull the hem all the way down for a train' },
  shine:   { steps: ['fabric'], tag: 'shine',            ru: 'Атлас, парча или пайетки на юбку',            en: 'Satin, brocade or sequins for the skirt' },
  bow:     { steps: ['decor'], tag: 'bow',               ru: 'Приколите бант',                              en: 'Pin a bow' },
  lace:    { steps: ['decor'], tag: 'lace',              ru: 'Проведите кружевом по краю, хотя бы половину', en: 'Run lace along an edge, at least halfway' },
  pearls:  { steps: ['decor'], tag: 'pearls',            ru: 'Жемчуг: нитью по краю или гроздью',           en: 'Pearls, as a string or a cluster' },
  dark:    { steps: ['fabric'], tag: 'dark',             ru: 'Тёмная ткань на юбку',                        en: 'A dark fabric for the skirt' },
  light:   { steps: ['fabric'], tag: 'light',            ru: 'Светлая ткань на юбку',                       en: 'A light fabric for the skirt' },
  red:     { steps: ['fabric'], hue: 'red',              ru: 'Красная ткань на юбку',                       en: 'A red fabric for the skirt' },
  blue:    { steps: ['fabric'], hue: 'blue',             ru: 'Синяя ткань на юбку',                         en: 'A blue fabric for the skirt' },
  gold:    { steps: ['fabric'], hue: 'gold',             ru: 'Золотая ткань на юбку',                       en: 'A golden fabric for the skirt' },
  tender:  { steps: ALL, ru: 'Нежнее: светлое, шифон, кружево, розы',              en: 'Softer: pale cloth, chiffon, lace, roses',
    at: { fabric: { ru: 'Нежнее: шифон, светлый атлас', en: 'Softer: chiffon, pale satin' }, shape: { ru: 'Нежнее: пышный рукав, пышная юбка, ярусы', en: 'Softer: puffed sleeves, a full skirt, tiers' }, decor: { ru: 'Нежнее: розы, пионы, кружево', en: 'Softer: roses, peonies, lace' } } },
  daring:  { steps: ALL, ru: 'Дерзче: открытые плечи, узкая юбка, красное, бархат', en: 'Bolder: bare shoulders, slim skirt, red, velvet',
    at: { fabric: { ru: 'Дерзче: бархат, пайетки, тёмный атлас', en: 'Bolder: velvet, sequins, dark satin' }, shape: { ru: 'Дерзче: открытые плечи, глубокий вырез, узкая юбка', en: 'Bolder: bare shoulders, a deep neckline, a slim skirt' }, decor: { ru: 'Дерзче: камни и брошь', en: 'Bolder: gems and a brooch' } } },
  modest:  { steps: ALL, ru: 'Скромнее: хлопок и меньше отделки. Наряднее: атлас и жемчуг', en: 'Quieter: cotton, fewer trims. Dressier: satin, pearls',
    at: { fabric: { lo: { ru: 'Наряднее: атлас или бархат', en: 'Dressier: satin or velvet' }, hi: { ru: 'Скромнее: хлопок или шифон', en: 'Quieter: cotton or chiffon' } },
      shape: { lo: { ru: 'Наряднее: юбка пышнее, ярус, пышный рукав', en: 'Dressier: a fuller skirt, a tier, puffed sleeves' }, hi: { ru: 'Скромнее: юбка уже, без ярусов и накидки', en: 'Quieter: a slimmer skirt, no tiers or overskirt' } },
      decor: { lo: { ru: 'Наряднее: жемчуг, бант', en: 'Dressier: pearls, a bow' }, hi: { ru: 'Скромнее: снимите лишнее', en: 'Quieter: take something off' } } } },
  lavish:  { steps: ALL, ru: 'Роскошнее: парча, пайетки, пышность, шлейф',         en: 'Richer: brocade, sequins, volume, a train',
    at: { fabric: { ru: 'Роскошнее: парча, пайетки', en: 'Richer: brocade, sequins' }, shape: { ru: 'Роскошнее: ярусы, пышность, шлейф', en: 'Richer: tiers, volume, a train' }, decor: { ru: 'Роскошнее: брошь, жемчуг, золотая тесьма', en: 'Richer: a brooch, pearls, gold braid' } } },
  summery: { steps: ALL, ru: 'Легче: шифон, хлопок, открытые руки, короткий подол', en: 'Lighter: chiffon, cotton, bare arms, a short hem',
    at: { fabric: { ru: 'Легче: шифон, хлопок', en: 'Lighter: chiffon, cotton' }, shape: { ru: 'Легче: открытые плечи, короткий подол', en: 'Lighter: bare shoulders, a short hem' }, decor: { ru: 'Легче: бабочка, цветы', en: 'Lighter: a butterfly, flowers' } } },
  cozy:    { steps: ALL, ru: 'Теплее: бархат, парча, длинный рукав, пух',          en: 'Warmer: velvet, brocade, long sleeves, marabou',
    at: { fabric: { ru: 'Теплее: бархат, парча', en: 'Warmer: velvet, brocade' }, shape: { ru: 'Теплее: длинный рукав, длинный подол', en: 'Warmer: long sleeves, a long hem' }, decor: { ru: 'Теплее: оторочка из пуха', en: 'Warmer: marabou trim' } } },
};
/** Совет, когда на юбке уже лежит то, что просили в другом пожелании: юбку не трогаем. Ключ — шаг, где это делается. */
export const HOW_LATER = {
  shape: { ru: 'Это сделает силуэт', en: 'The silhouette will do it' },
  decor: { ru: 'Юбка уже хороша. Это сделает отделка', en: 'The skirt is right as it is. Trims will do it' },
};
/** Что сдвинуло булавку характера: слово у следа. Ткань — по семейству, силуэт — по точке, отделка — по предмету. */
export const CAUSE = {
  satin: { ru: 'атлас', en: 'satin' }, cotton: { ru: 'хлопок', en: 'cotton' }, chiffon: { ru: 'шифон', en: 'chiffon' }, velvet: { ru: 'бархат', en: 'velvet' }, brocade: { ru: 'парча', en: 'brocade' }, sequin: { ru: 'пайетки', en: 'sequins' },
  hem: { ru: 'длина', en: 'length' }, side: { ru: 'ширина', en: 'volume' }, sleeve: { ru: 'рукав', en: 'sleeves' }, neck: { ru: 'вырез', en: 'neckline' }, preset: { ru: 'фасон', en: 'the cut' },
  lace_scallop: { ru: 'кружево', en: 'lace' }, lace_flora: { ru: 'кружево', en: 'lace' }, ribbon_satin: { ru: 'лента', en: 'ribbon' }, ruffle_self: { ru: 'оборка', en: 'ruffle' }, pearls: { ru: 'жемчуг', en: 'pearls' },
  braid_gold: { ru: 'тесьма', en: 'braid' }, feather_soft: { ru: 'пух', en: 'marabou' }, garland_pearl: { ru: 'гирлянда', en: 'garland' }, applique_rose: { ru: 'розы', en: 'roses' },
  bow_silk: { ru: 'бант', en: 'bow' }, bow_long: { ru: 'бант', en: 'bow' }, rose_silk: { ru: 'роза', en: 'rose' }, gem_drop: { ru: 'камень', en: 'gem' }, pearl_cluster: { ru: 'жемчуг', en: 'pearls' }, peony: { ru: 'пион', en: 'peony' }, butterfly: { ru: 'бабочка', en: 'butterfly' }, brooch_star: { ru: 'брошь', en: 'brooch' },
};

/** Имена шагов и слова состояния на ярлыке пожелания. {1} — имя шага. */
export const STEP_NAMES = {
  fabric: { ru: 'Ткань',    en: 'Fabric' },     shape: { ru: 'Силуэт',  en: 'Silhouette' }, cut:    { ru: 'Раскрой', en: 'Cutting' },
  sew:    { ru: 'Машинка',  en: 'Sewing' },     decor: { ru: 'Отделка', en: 'Trimming' },   reveal: { ru: 'Выход',   en: 'The reveal' },
};
export const WISH_STATE = {
  done:  { ru: 'Готово',                en: 'Done' },
  half:  { ru: 'Почти',                 en: 'Almost' },
  later: { ru: 'Дальше, на шаге «{1}»', en: 'Later, at “{1}”' },
  past:  { ru: 'На этом платье уже не изменить', en: 'Too late for this dress' },
};

/** Заказы по порядку. opens — что открывается бесплатно после сдачи (ткань, отделка, декор). */
export const STORY = [
  { n: 1, id: 'roses', client: 'iris', scene: 'garden', wishes: ['flowers'], coins: 27, opens: ['chiffon_peony'],
    line: { ru: 'Хочу платье в цветах!', en: 'Flowers, please!' },
    news: { ru: 'Юна увидела снимок Айрис и написала.', en: 'Yuna saw Iris’s photo and wrote.' },
    steps: ['fabric', 'cut', 'sew', 'reveal'],
    shelf: { fabric: ['satin_rose', 'cotton_meadow', 'chiffon_blush'] },
    start: {
      shape: { neck: 'heart', neckDepth: .44, sleeve: .33, puff: .86, drop: .16, len: .56, full: .85, flareAt: .12, tiers: 2, over: 0 },
      trims: [
        { id: 'iris-lace', kind: 'lace_scallop', path: 'hem', t0: 0, t1: 1, color: '#fff8ee' },
        { id: 'iris-sash', kind: 'ribbon_satin', path: 'waist', t0: 0, t1: 1, color: '#bf365d' },
      ],
      decor: [{ id: 'iris-bow', kind: 'bow_silk', part: 'bodice', u: .105, v: .91, scale: 1.18, rot: -.16, color: '#c83e64' }],
    } },
  { n: 2, id: 'encore', client: 'yuna', scene: 'garden', wishes: ['light', 'short'], coins: 30, opens: ['chiffon_sky'],
    line: { ru: 'Такое же светлое, только короче!', en: 'Light like Iris’s, only shorter!' },
    note: { ru: 'Видела снимок Айрис в газете.', en: 'I saw Iris’s newspaper photo.' },
    steps: ['fabric', 'shape', 'cut', 'sew', 'reveal'], seams: 1,      // новый приём здесь — силуэт; под иглой один шов, второй появится у Амары
    shelf: { fabric: ['satin_rose', 'satin_ivory', 'chiffon_peony', 'satin_midnight'] },      // «Пион» подарила Айрис — он лежит на полке уже сегодня
    start: {
      shape: { neck: 'boat', neckDepth: .55, sleeve: .12, puff: .3, drop: .25, len: .62, full: .58, flareAt: .15, tiers: 0, over: 0 },
      trims: [{ id: 'yuna-sash', kind: 'ribbon_satin', path: 'waist', t0: 0, t1: 1, color: '#354578' }],
      decor: [{ id: 'yuna-bow', kind: 'bow_silk', part: 'bodice', u: .89, v: .92, scale: 1.08, rot: .14, color: '#354578' }],
    } },
  { n: 3, id: 'premiere', client: 'amara', scene: 'opera', wishes: ['red', 'floor', 'pearls'], coins: 36, opens: ['velvet_stars'],
    line: { ru: 'В красном. Жемчуг у горла.', en: 'Red. Pearls at my throat.' },
    shelf: { fabric: ['satin_midnight', 'velvet_wine', 'chiffon_sky', 'satin_ivory', 'brocade_gold'],      // «Небо» — подарок Юны
      decor: ['lace_scallop', 'pearls', 'ribbon_satin', 'bow_silk', 'rose_silk', 'gem_drop'] },
    deal: ['cotton_dots', 'satin_ivory'] },      // первая покупка: хватает монет — вместо «Айвори» лежит красный горошек с ценником, тоже «красное»
  { n: 4, id: 'moon',     client: 'iris',  scene: 'ball',   wishes: ['shine', 'full', 'tender'],      coins: 50, opens: ['satin_emerald'],       line: { ru: 'Хочу кружиться, пока луна не сядет.',   en: 'I want to twirl until the moon sets.' },
    start: { shape: { neck: 'heart', neckDepth: .38, sleeve: .34, puff: .7 } } },      // первая встреча с характером: покрой уже мягкий, и нежная ткань доводит булавку до золотого сразу, а не «почти»
  { n: 5, id: 'tea',      client: 'yuna',  scene: 'garden', wishes: ['short', 'bow', 'modest'],       coins: 58, opens: ['satin_crane'],         line: { ru: 'Коротко, с бантом. Но без лишнего блеска.', en: 'Short, with a bow. But nothing flashy.' } },
  { n: 6, id: 'box',      client: 'iris',  scene: 'opera',  wishes: ['dark', 'flowers', 'modest'],    coins: 65, opens: ['butterfly'],           line: { ru: 'Тёмное. И всего две розочки!', en: 'Something dark. Just two little roses!' } },
  { n: 7, id: 'lanterns', client: 'amara', scene: 'ball',   wishes: ['blue', 'train', 'daring'],      coins: 75, opens: ['sequin_night'],        line: { ru: 'Синее, как озеро ночью. И пусть шепчутся.', en: 'Blue like the lake at night. Let them whisper.' } },
  { n: 8, id: 'snow',     client: 'yuna',  scene: 'winter', wishes: ['light', 'lace', 'cozy'],        coins: 85, opens: ['sequin_champagne'],    line: { ru: 'Как первый снег. И чтобы не замёрзнуть.', en: 'Like first snow. But warm.' } },
  { n: 9, id: 'crown',    client: 'iris',  scene: 'winter', wishes: ['gold', 'train', 'tender'],      coins: 95, opens: ['brooch_star'],         line: { ru: 'Сегодня я — королева зимы. Но добрая!',     en: 'Tonight I am the queen of winter. A kind one!' } },
  ...CAMPAIGN,
];

/** Заказы с поворотом (DEPTH.md, пункт 7): каждый второй заказ играется иначе. old — она приходит в старом платье; guess — пожелания под сургучом, подсказывает лицо; last — ткани ровно один отрез.
 *  Выключатель один: TURNS_ON. Прежние сейвы переживают его в обе стороны (test/turns.test.mjs). */
export const TURNS_ON = true;
export const TURNS = {
  old:   { name: { ru: 'Переделка',  en: 'Makeover' },     rule: { ru: 'Заменить можно что-то одно',              en: 'You may replace just one part' },            ask: { ru: 'Что заменим?', en: 'What shall we replace?' },     good: { ru: 'Как новое',            en: 'Good as new' } },
  guess: { name: { ru: 'Угадайте',   en: 'Guess' },        rule: { ru: 'Лицо подскажет: теплее или холоднее',     en: 'Her face says warmer or colder' },           ask: { ru: 'Что ей по душе?', en: 'What does she like?' },     good: { ru: 'Без единого слова',    en: 'Not a word said' } },
  last:  { name: { ru: 'Один отрез', en: 'One last cut' }, rule: { ru: 'Длина, пышность, рукав: на всё не хватит', en: 'Length, volume, sleeves: not enough for all' }, ask: { ru: 'Куда пустим шёлк?', en: 'Where will the silk go?' }, good: { ru: 'До последней нитки',   en: 'Down to the last thread' } },
};
/** Загадка вместо имени: что видно по тапу на запечатанное пожелание. Не называет ни ткани, ни шага. */
export const RIDDLES = {
  flowers: { ru: 'Чтобы пчёлы перепутали',        en: 'Enough to confuse the bees' },
  airy:    { ru: 'Дунешь — и улетит',             en: 'One breath and it floats off' },
  short:   { ru: 'Коленям тоже хочется на бал',   en: 'Knees want to see the ball too' },
  floor:   { ru: 'Туфли останутся секретом',      en: 'The shoes stay a secret' },
  full:    { ru: 'Чтобы занять весь паркет',      en: 'Enough to fill the whole floor' },
  slim:    { ru: 'Как ваза, только теплее',       en: 'Like a vase, only warmer' },
  sleeves: { ru: 'Локтям зябко',                  en: 'My elbows are chilly' },
  open:    { ru: 'Плечи просятся наружу',         en: 'Shoulders asking to be let out' },
  train:   { ru: 'Я вошла, а платье ещё входит',  en: 'I’m in; the dress is still arriving' },
  shine:   { ru: 'Чтобы луна засмотрелась',       en: 'Make the moon stare' },
  bow:     { ru: 'Подарок, который не развязали', en: 'A gift no one has untied' },
  lace:    { ru: 'Дырочки, за которые доплачивают', en: 'Holes that cost more than cloth' },
  pearls:  { ru: 'Море отдало по зёрнышку',       en: 'The sea gave it grain by grain' },
  dark:    { ru: 'Цвет, в котором хранят тайны',  en: 'The color that keeps secrets' },
  light:   { ru: 'Цвет чистой страницы',          en: 'The color of a blank page' },
  red:     { ru: 'Цвет, который слышно',          en: 'A color you can hear' },
  blue:    { ru: 'Цвет, на который смотрят с берега', en: 'The color you watch from the shore' },
  gold:    { ru: 'Закат, но на вес',              en: 'Sunset, sold by weight' },
  tender:  { ru: 'Тише шёпота',                   en: 'Softer than a whisper' },
  daring:  { ru: 'Чтобы дирижёр сбился',          en: 'Make the conductor lose count' },
  modest:  { ru: 'Праздник, но вполголоса',       en: 'A celebration at half volume' },
  lavish:  { ru: 'Много не бывает',               en: 'There is no such thing as too much' },
  summery: { ru: 'Нагретая солнцем веранда',      en: 'A porch warmed by the sun' },
  cozy:    { ru: 'Чтобы зима завидовала',         en: 'Make winter jealous' },
};
/** Реплики поворотов. old — вошла в старом; fresh — после шва цвета ожили; hot / cold — теплее, холоднее; told — подсказала сама; last — отрез кончился; saved — пошёл в дело до конца. */
export const TURN_LINES = {
  iris: {
    old: { ru: 'Моль его не доела!', en: 'The moths left me some!' }, fresh: { ru: 'Оно проснулось!', en: 'It woke up!' },
    hot: { ru: 'Теплее! Ещё!', en: 'Warmer! More!' }, cold: { ru: 'Ой, не туда…', en: 'Oh, not that way…' }, told: { ru: 'Ладно, скажу!', en: 'All right, I’ll tell!' },
    last: { ru: 'Кончился! Весь!', en: 'That’s all of it!' }, saved: { ru: 'Ни лоскутка не пропало!', en: 'Not a scrap wasted!' },
  },
  yuna: {
    old: { ru: 'Оно помнит её вальс.', en: 'It remembers her waltz.' }, fresh: { ru: 'Теперь оно моё.', en: 'Now it is mine.' },
    hot: { ru: 'Близко.', en: 'Close.' }, cold: { ru: 'Не совсем.', en: 'Not quite.' }, told: { ru: 'Подскажу. Тихо.', en: 'I’ll say it. Quietly.' },
    last: { ru: 'Ткань кончилась. Выбираем.', en: 'No more cloth. We choose.' }, saved: { ru: 'До последней нитки.', en: 'To the last thread.' },
  },
  amara: {
    old: { ru: 'Его носила легенда.', en: 'A legend wore this.' }, fresh: { ru: 'Вот теперь — мой выход.', en: 'Now it makes an entrance.' },
    hot: { ru: 'Уже горячо.', en: 'Getting hot.' }, cold: { ru: 'Холодно.', en: 'Cold.' }, told: { ru: 'Хорошо. Слушайте.', en: 'Very well. Listen.' },
    last: { ru: 'Шёлк кончился. Решайте.', en: 'The silk ends here. Decide.' }, saved: { ru: 'Мама бы одобрила.', en: 'Mother would approve.' },
  },
};
/** Чем поворот отличает заказ линии. old: в чём она пришла (числа — «Правила»). cloth: какой ткани ровно один отрез; сколько метров — «Правила». */
export const TURN_ORDERS = {
  tea:      { turn: 'old',   line: { ru: 'Бабушкино. Короче, с бантом — и моё.', en: 'Grandma’s. Shorter, with a bow — and mine.' },
    old: { shape: { neck: 'round', neckDepth: 0.06, sleeve: 1, puff: 0.14, drop: 0, len: 0.84, full: 0.03, flareAt: 0.2, tiers: 0, over: 0 }, fabric: { bodice: 'cotton_dots', skirt: 'cotton_dots', sleeve: 'cotton_dots', over: 'cotton_dots' } } },
  crown:    { turn: 'guess', line: { ru: 'Королева зимы! Угадайте мой наряд.', en: 'Winter queen! Guess my gown.' } },
  lanterns: { turn: 'last',  line: { ru: 'Мамин шёлк, последний. Хватит на шлейф?', en: 'Mother’s last silk. Will it make a train?' }, cloth: { fabric: 'satin_midnight', metres: 2.6 } },
};
export const ORDERS = STORY.map(o => TURNS_ON && TURN_ORDERS[o.id] ? { ...o, ...TURN_ORDERS[o.id] } : o);

// Уже принятые заказы Юны сохраняют прежнюю просьбу и голос.
export const OLD_BOX = { client: 'yuna', wishes: ['dark', 'pearls', 'modest'],
  line: { ru: 'Ложа, полумрак, жемчуг. И ничего лишнего.', en: 'A box seat, low light, pearls. Nothing more.' } };

// Если у клиентки уже есть конверт на столе, новое письмо пишет другая.
// Последние пять платьев делятся между тремя клиентками как 2 + 2 + 1.
// Для старых сейвов здесь есть и письма до открытия почты в новой линии.
export const GUESTS = {
  moon:     { client: 'yuna',  line: { ru: 'Хочу танцевать в лунном свете.', en: 'Let me dance in moonlight.' } },
  tea:      { client: 'iris',  line: { ru: 'Бабушкино! Укоротим и добавим бант?', en: 'Grandma’s! Shorter, with a bow?' } },
  box:      OLD_BOX,
  lanterns: { client: 'yuna',  line: { ru: 'Мамин шёлк. На шлейф хватит?', en: 'Mother’s silk. Enough for a train?' } },
  snow:     { client: 'amara', line: { ru: 'Белое кружево! Но чтобы грело.', en: 'White lace! But keep me warm.' } },
  crown:    { client: 'amara', line: { ru: 'Корона моя. Угадайте наряд!', en: 'The crown is mine. Guess my gown!' } },
};

// Только для уже начатых писем из линии до уроков.
export const OLD_LINES = {
  roses: { ru: 'Сад, закат и я в лёгком платье!', en: 'A garden, a sunset and me in something light!' },
  premiere: { ru: 'Премьера. Пусть обернутся все.', en: 'Opening night. Let every head turn.' },
  moon: { ru: 'Буду кружиться до луны! В чём? Угадайте!', en: 'I’ll twirl till moonset! In what? Guess!' },
};

export const byId = (list, id) => list.find((x) => x.id === id) || (list === FABRICS && DESIGNER_FABRICS.find((x) => x.id === id)) || null;
