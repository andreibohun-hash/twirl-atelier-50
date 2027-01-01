/* ЯДРО */
import * as atelier from './atelier-core.js';
export { atelier };
import { FAMILIES, FABRICS, DESIGNER_FABRICS, TRIMS, DECOR, CLIENTS, SCENES, WISHES, HOW, ORDERS, ITEM_MOODS, THREADS, FREE_LINES, TURNS_ON, STORY, TURN_ORDERS, OLD_LINES, OLD_BOX, GUESTS } from './data.js';
import { clamp, mulberry32, smooth, TAU } from './util.js';
import { hasSleeve, FORM, levels, knots, tiersOf } from './garment-form.js';
import { MEASURE } from './garment-cut.js';
import { FEEL } from './craft.js';
export { FEEL, cutNew, cutStep, sewNew, sewStep, handsBot, handTrace } from './craft.js';

export const CFG = {
  saveKey: 'twirl-atelier-50.v1',   // Хранилище читает и пишет main.js.
  techniqueBonus: 18, // Доплата при сдаче за приём, выполненный своими руками.
  albumLimit: 24,                // Свежие карточки в конце, снимки хранятся отдельно.
  steps: ['fabric', 'shape', 'cut', 'sew', 'decor', 'reveal'], // Порядок шагов.
  line: null,                    // Линейка оболочки. В обычной мастерской после сюжета два свободных письма.
  ads: {
    intervalMinutes: 3, // Интервал между запросами межстраничной рекламы из игры, в минутах. Ноль отключает эти запросы.
    doubleFrom: 2, fixFrom: 2, loanFrom: 3, multiplier: 2, limit: 2, // Номер сдачи, множитель, вещей на платье.
  },
  feel: FEEL,                    // Те же допуски и темп, с которыми работают настоящие ножницы и игла.
  lessons: {
    basics: ['spin0', 'wish', 'pull', 'trace', 'hold', 'steer', 'twirl', 'snap', 'hem', 'next', 'edge', 'pin', 'mail'],
    later: ['mood', 'motif', 'spool', 'old', 'last', 'guess', 'buy', 'parts'],
    motif: 4, spool: 4, chips: 4, mood: 4, shop: 3, // Выкройка, катушки, детали, шкала характера и ценники.
    mailAfter: 4,                // Первые четыре письма приходят по одному.
  },
  shape: { neck: 'heart', neckDepth: .45, sleeve: .15, puff: .3, drop: 0,
    len: .6, full: .52, flareAt: .1, tiers: 0, over: 0 }, // Первая примерка.
  fabric: 'satin_rose',          // При старте все детали из одного рулона.
  cuts: { // Полное и частичное попадание, включая границы.
    short: ['len', .3, .42], floor: ['len', .8, .68], train: ['len', .95, .88],
    full: ['full', .7, .5], slim: ['full', .25, .4], sleeves: ['sleeve', .5, .28],
  },
  bare: .05, strap: .28, drop: .6, // Открытые плечи, бретель, спущенное плечо.
  flowers: 2, lace: .5,          // Число цветов и непрерывная или суммарная доля одного пути.
  mood: {
    // Дерзость, роскошь, тепло. В сотых за полный ход ручки от 0 до 1.
    base: [12, -36, 6],
    cut: { len: [-10, 32, 48], full: [-40, 50, 0], flareAt: [32, 0, 0],
      neckDepth: [40, 0, -28], sleeve: [-38, 0, 68], puff: [-31, 0, 12], drop: [54, 0, -66],
      tiers: [-36, 30, 3], over: [0, 12, 34] },
    firstTier: 2,                // С первым ярусом ритм подола меняется сильнее.
    face: .16,                    // Площадь уточняет почти равный вес юбки и лифа у лица.
    velvet: .19,                  // На матовом бархате особенно заметен блеск парчи и пайеток.
    gather: 12, puffStart: .6,    // Дополнительный объём пышного рукава растёт с квадратом его радиуса.
    bare: 9, breeze: 3,           // Снять последние бретели заметнее, чем укоротить рукав на столько же.
    detail: 50, accent: 40,       // Предел отделки в роскоши и дерзости. Одними бусами размах не набрать.
    neck: { heart: -5, vee: 18, round: -14, boat: 2 }, // Форма выреза двигает дерзость.
    tint: 4,                     // Максимальная поправка за выбранный цвет украшения.
    arrow: 22,                   // Вклад в сотых, при котором стрелка лотка самая сильная.
    near: .12,                   // В этом зазоре до золотой зоны даём половину.
    notice: .12,                 // Минимальное движение булавки в совете.
  },
  thread: { same: .08, contrast: .38, bonus: .15 }, // Расстояние цветов в OKLab и премия за контраст.
  motif: { radius: 2.5, bonus: .12 }, // Метка лифа попала в центр мотива, расстояние в см.
  area: {
    bodice: .38, neck: .06,     // Относительная высота лифа и поправка на вырез.
    mini: .31, length: .72,     // Длина мини и прибавка при вытягивании до шлейфа.
    flare: .85, tail: .65,      // Пышность и уменьшение площади у «русалки».
    sleeve: .22, over: .28,     // Веса дополнительных тканей в палитре.
    pin: .045, trim: .08,       // Веса одного украшения и полной ленты.
    accent: .12,                // Минимальная площадь для полного контраста фактур.
  },
  palette: {
    neutral: .05, contrast: .35, // Порог цветности и заметная разница светлоты OKLCH.
    dark: .44, light: .82,       // Светлота тонированной отделки.
    hues: [['red', 5, 39], ['gold', 64, 111], ['blue', 210, 285]], // Диапазоны тона в градусах.
    near: 95, opposite: 60,     // Спад бонуса при удалении от своего и дополнительного тона.
    mono: .75, texture: .55,    // Оценка однотонного и заметная разница жёсткости тканей.
    min: 2, ideal: 5, max: 11,  // Украшения и полные ленты: оптимум 2–5, перегруз с 11.
    color: .44, fabric: .22, decor: .34, // Веса трёх составляющих wow.
  },
  hand: { cut: [.76, .97], seam: [.45, .93] }, // От небрежной работы до ровной по шкале каждого шага.
  words: [.30, .85],             // Пороги «почти» и «ровно» на общей шкале качества.
  weights: { wish: .5, cut: .25, seam: .25 }, // Доля каждой части в сердечках.
  stars: [.55, .85],             // Для совместимости с карточками первой версии.
  tips: 12, hardTip: 3, wowBonus: 6, // Чаевые за руки, надбавка за трудную ткань и премия за сочетание.
  freeCoins: 90,                 // Потолок за сердце в мастерской. До финала — ставка последнего заказа.
  turns: {
    tips: { old: 4, guess: 6, last: 7 }, // Монеты только за выполненный поворот.
    close: .08,                  // Остаток меньше восьми процентов — «до последней нитки».
    heat: .20,                   // Расстояние от границы, при котором сургуч нагрет наполовину.
    width: 1.4, use: .84,        // Ширина рулона в метрах и выход после раскладки деталей.
    neck: .16, narrow: .32,      // Сколько экономят глубокий вырез и поздний клёш.
    tail: .32, tier: 1.3, over: .73, // Доля подола позади, сборка оборок и ширина распашного слоя.
    minCut: 1.95, maxCut: 3.25,  // Свободный отрез покрывает первую примерку и ограничивает размах.
    order: ['old', 'last', 'guess'],
    heirlooms: [
      ['cotton_citrus', { neck: 'boat', neckDepth: .11, sleeve: .94, puff: .24, len: .82, full: .03 }],
      ['satin_crane', { neck: 'round', neckDepth: .04, sleeve: 1, puff: .12, len: .86, full: .16, flareAt: .5 }],
    ],
    offcuts: ['velvet_stars', 'chiffon_sky', 'sequin_night', 'satin_crane', 'velvet_plum', 'sequin_fan', 'chiffon_peony'],
  },
  season: {
    every: 4,                   // Столько сданных платьев длится сезон. За него мастерская просит по слову для каждой клиентки.
    // В каждой строке по слову с каждой оси. Через два сезона меняем оси у клиенток.
    themes: [
      ['tender', 'modest', 'cozy'], ['daring', 'lavish', 'summery'],
      ['tender', 'lavish', 'cozy'], ['daring', 'modest', 'summery'],
      ['daring', 'lavish', 'cozy'], ['tender', 'modest', 'summery'],
      ['daring', 'modest', 'cozy'], ['tender', 'lavish', 'summery'],
    ],
  },
};
export const SAVE_KEY = CFG.saveKey;
const items = new Map([...FABRICS, ...TRIMS, ...DECOR].map(item => [item.id, item]));
const threads = new Map(THREADS.map(t => [t.id, t]));
const catalogue = [...items.keys()];
const initial = [...items.values()].filter(item => item.price === 0).map(item => item.id);
for (const x of DESIGNER_FABRICS) items.set(x.id, x);
// До коронации письма можно делать в разном порядке. В садовом театре
// каждое следующее письмо продолжает историю; рядом всегда свободный заказ.
const opening = ORDERS.filter(o => o.n <= 9);
const techniqueAt = {
  dye:'fabric', measure:'shape', match:'cut', pleat:'cut', patch:'cut', pattern:'cut', stencil:'cut',
  iron:'sew', wind:'sew', mend:'sew', zip:'sew', buttons:'decor', mirror:'decor',
  laceup:'decor', pearls:'decor', bow:'decor',
};
export function techniqueInfo(order) {
  const id = order.technique;
  if (!id) return null;
  return { id, before:techniqueAt[id], first:ORDERS.find(o => o.technique === id)?.id === order.id,
    total:ORDERS.length, bonus:CFG.techniqueBonus };
}
// Работа, которая остаётся на самом платье, поступает в обычную отделку.
// Там её можно снять, передвинуть или перекрасить. Повторный вход не пришивает её заново.
export function techniqueDetails(order, dress) {
  const decor = [], trims = [];
  const pin = (kind,u,v,color,scale=1) => decor.push({kind,part:'bodice',u,v,color,scale,rot:0});
  const edge = (kind,path,color) => trims.push({kind,path,color,t0:0,t1:1});
  if (!dress.craft.technique) {
    switch (order.technique) {
      case 'bow': pin('bow_silk',.095,.91,order.n===50?'#b8274c':'#f8cb91',1.14); break;
      case 'pearls': edge('pearls','neck','#fff4dc'); break;
      case 'buttons': for (const v of [.44,.61,.78]) pin('gem_drop',0,v,'#f9d99d',.72); break;
      case 'mirror': for (const u of [.095,.905]) pin('gem_drop',u,.38,'#f8c56d',1.25); break;
      case 'laceup': edge('ribbon_satin','center','#f5d399'); break;
    }
  }
  return {decor,trims};
}
const gifts = new Set(ORDERS.flatMap(o => o.opens));
const places = SCENES.filter(s => s.id !== 'atelier');
// Второе письмо можно выбрать несколько раз подряд. Учитываем только полученные подарки.
const guaranteed = save => [...initial, ...ORDERS.filter(o => save.done.includes(o.id)).flatMap(o => o.opens)];
const pending = (save, line = ORDERS) => line.filter(o => !save.done.includes(o.id));

// Старый save.order — позиция в линии из восьми заказов. Те же данные нужны
// для соседнего свободного письма: его клиентка, место и пожелания зависели
// от того, какой сюжетный конверт остался на столе. Новые партии их не читают.
const originalLine = ['roses', 'tea', 'premiere', 'moon', 'box', 'lanterns', 'snow', 'crown'].map((id, i) => {
  const { steps, shelf, start, news, ...order } = STORY.find(o => o.id === id);
  if (id === 'roses') Object.assign(order, { wishes: ['flowers', 'airy'], line: OLD_LINES.roses });
  if (id === 'premiere') Object.assign(order, { wishes: ['floor', 'red', 'lavish'], line: OLD_LINES.premiere });
  if (id === 'tea') order.coins = 30;
  if (id === 'box') Object.assign(order, OLD_BOX);
  return { ...order, n: i + 1 };
});
const originalTurns = ['old', 'guess', 'last'];
const originalSpecial = {
  tea: TURN_ORDERS.tea, moon: { turn: 'guess', line: OLD_LINES.moon }, lanterns: TURN_ORDERS.lanterns,
};

// До уроков вид поворота не сохраняли в черновике. После шва у переделки
// снимается признак старой ткани, но остаются минимум две части из сундука.
// У отреза нет метки на платье. Проверяем, были ли повороты в той партии.
function originalTurn({ order, dress, step }, album) {
  if (order === 'moon' && dress.guess) return 'guess';
  if (order === 'tea' && (dress.old || step >= 3 &&
      Object.keys(dress.fabric).filter(k => dress.fabric[k] === TURN_ORDERS.tea.old.fabric[k]).length >= 2)) return 'old';
  if (order === 'lanterns') {
    const previous = album.filter(a => a.order === 'moon' || a.order === 'tea');
    if (previous.length ? previous.some(a => a.turn) : TURNS_ON) return 'last';
  }
}

// В v1 до писем в сейве оставался только id свободного заказа. Его пожелания зависели
// от того, какие ткани и жемчуг уже выдали. Это старый порядок рулонов для такого черновика.
const legacyRolls = [
  ['satin_rose', 'cotton_meadow', 'chiffon_blush', 'satin_ivory', 'brocade_gold'],
  ['cotton_dots'], [], ['velvet_wine'], ['satin_emerald'], ['satin_midnight'],
  ['chiffon_sky'], ['sequin_night'], ['sequin_champagne'],
];
const oldFabrics = n => legacyRolls.slice(0, n + 1).flat().map(id => items.get(id));
// Младшие 32 бита — сид. В старом черновике не хранилось само письмо.
// 0 — до двух писем, 1–3 — до перенастройки характера, 4–6 — до поворотов.
// 7–18 — с поворотами в старой линии, 19–33 — девять заказов с уроками.
// Каждая тройка кодирует обычное письмо или один из трёх поворотов.
const seedRange = 0x100000000, edition = 3;
const freeId = (save, slot) => 'free-' + (slot * seedRange + save.seed);

export function newDress(seed = 1) {
  const { fabric } = CFG;
  return { v: 1, seed: seed >>> 0, shape: { ...CFG.shape },
    fabric: { bodice: fabric, skirt: fabric, sleeve: fabric, over: fabric },
    thread: null, trims: [], decor: [], craft: { cut: 0, seam: 0 } };
}

export function startDress(order, seed = 1) {
  const d = newDress(seed);
  if (order.start) Object.assign(d.shape, order.start.shape);
  if (order.designer) for (const k in d.fabric) d.fabric[k] = order.designer;
  if (order.turn === 'old') {
    Object.assign(d.shape, order.old.shape);
    Object.assign(d.fabric, order.old.fabric);
    d.old = true;
  } else if (order.turn === 'guess') {
    d.guess = { hit: [], told: [] };
    // У атласа уже есть блеск. На скрытой примерке не открываем медаль до первого броска.
    if (order.wishes.includes('shine') || order.wishes.includes('modest')) {
      for (const k in d.fabric) d.fabric[k] = 'cotton_meadow';
    }
  }
  return d;
}

// Приданое появляется только перед выходом. При повторном входе в этот шаг
// не дублируем украшения и сохраняем сделанное игроком в старой версии.
export function dowry(order, dress) {
  if (!order.start) return dress;
  const extra = key => (order.start[key] || []).filter(x => !dress[key].some(y => x.id === y.id));
  const trims = extra('trims'), decor = extra('decor');
  if (!trims.length && !decor.length) return dress;
  const copy = snapshot(dress);
  copy.trims.push(...trims.map(t => ({ ...t })));
  copy.decor.push(...decor.map(p => ({ ...p })));
  return copy;
}

export function tools(save, order) {
  const which = order ?? nextOrder(save);
  const n = which?.designer ? 2 : CFG.line ? count(save) + 1 : which?.n;
  const has = key => !n || n >= CFG.lessons[key] || which?.classic === true;
  return { motif: has('motif'), spool: has('spool'), chips: has('chips'), mood: has('mood'),
    pick2: count(save) >= CFG.lessons.mailAfter };
}

// Сценарий может вернуться, номер попытки меняет только сдача платья.
export function level(save, order) {
  return { n: count(save) + 1, tag: order.designer ? 'designer' : order.n ? order.id : 'free' };
}

// Вчерашний подарок зависит от выбора игрока, включая перестановки и пропуски.
export function previousGift(save) {
  const last = save.album[save.album.length - 1];
  if (!last || last.loop) return [];
  return ORDERS.find(o => o.id === last.order)?.opens.slice() || [];
}

const shopping = save => !CFG.line || count(save) + 1 >= CFG.lessons.shop;

// У полного лотка остаётся прежняя сортировка. Сначала мамин отрез, потом
// доступные предметы по порядку из каталога, затем предметы для покупки.
// Подарок прошлого заказа — не дальше четвёртого места: его видно без прокрутки.
export function shelf(save, order, kind) {
  if (order.steps && !order.steps.includes(kind)) return [];
  const open = unlocked(save, order), fresh = previousGift(save);
  const personal = kind === 'fabric' && !order.designer ? save.opened.filter(id => items.get(id)?.designer).reverse() : [];
  if (order.shelf?.[kind]) {
    const ids = [...order.shelf[kind]], [id, instead] = order.deal || [], at = ids.indexOf(instead);
    if (at >= 0 && (open.has(id) || shopping(save) && save.coins >= items.get(id).price)) ids[at] = id;
    // После перестановки на маленькой полке должно хватить места и новому подарку,
    // и бесплатному решению. Не заменяем им второй рулон с правильным ответом.
    if (CFG.line?.custom) for (const gift of fresh) {
      if (ids.includes(gift) || !!items.get(gift).family !== (kind === 'fabric')) continue;
      ids.splice(3, 0, gift);
    }
    return [...ids, ...personal];
  }
  const list = kind === 'fabric' ? FABRICS : kind === 'decor' ? ornaments : [];
  const first = order.cloth?.fabric;
  const rank = id => id === first ? 0 : open.has(id) ? 1 : 2;
  const ids = list.map(x => x.id).filter(id => shopping(save) || open.has(id)).sort((a, b) => rank(a) - rank(b));
  for (const id of fresh) {
    const at = ids.indexOf(id);
    if (at > 3 && open.has(id)) ids.splice(3, 0, ...ids.splice(at, 1));
  }
  const buyable = offer(save, order, kind), at = ids.indexOf(buyable);
  const spot = kind === 'fabric' || at < 0 || fresh.includes(ids[3]) ? 4 : 3;
  if (at > spot) ids.splice(spot, 0, ...ids.splice(at, 1));
  // Первые пять позиций нужны для подарка, текущего задания и покупки.
  if (personal.length) ids.splice(5, 0, ...personal);
  return ids;
}

// Лежит ли вещь на короткой полке заказа — вместе с той, что предлагают купить.
export const stocked = (order, kind, id) => !order.shelf?.[kind] || order.shelf[kind].includes(id) || order.deal?.[0] === id;

// Прямое попадание в пожелание предпочтительнее небольшого вклада в характер.
function relevance(x, order, kind) {
  let score = 0;
  for (const w of order.wishes) {
    const { axis, zone } = WISHES[w] || {}, { steps, tag, hue } = HOW[w] || {};
    if (!steps?.includes(kind)) continue;
    if (axis) {
      const shift = lean(x.id, axis);
      if (zone[0] === -1 ? shift < -.2 : zone[1] === 1 ? shift > .2 : shift < 0 && shift > -.45) score++;
    } else if (tag ? x.tags.includes(tag) : hue && x.hue === hue) score += 2;
  }
  return score;
}

// Одна покупка всегда на виду. Будущие подарки не подсказываем ни за монеты, ни за ролик.
export function offer(save, order, kind) {
  if (!shopping(save) || order.steps && !order.steps.includes(kind)) return null;
  const have = unlocked(save, order);
  return (kind === 'fabric' ? FABRICS : ornaments)
    .filter(x => x.price > 0 && x.price <= save.coins && !have.has(x.id) && !gifts.has(x.id) && stocked(order, kind, x.id))
    .sort((a, b) => relevance(b, order, kind) - relevance(a, order, kind) || a.price - b.price)[0]?.id ?? null;
}

// Сперва вещь к пожеланию из видимых писем, при равном попадании — к первому.
// Если оба лотка короткие и бесплатные, копим к первому ценнику.
// В следующем заказе лавки ещё нет — не зовём: тратить пока негде. Одинаково в архиве и на ссылке.
export function dream(save) {
  if (count(save) + 1 < CFG.lessons.shop) return null;
  const mail = count(save) >= CFG.lessons.mailAfter ? letters(save) : [nextOrder(save) || freeOrder(save)];
  const have = mail.map(order => unlocked(save, order));
  const firstDeal = pending(save, CFG.line?.orders || ORDERS).find(o => o.deal)?.deal[0];
  let best, rank = Infinity;
  for (const x of items.values()) {
    if (!x.price || gifts.has(x.id) || have.every(open => open.has(x.id))) continue;
    const kind = x.family ? 'fabric' : 'decor';
    let place = x.id === firstDeal ? 4 : 5;
    for (const [i, order] of mail.entries()) {
      if (have[i].has(x.id) || order.steps && !order.steps.includes(kind) || !stocked(order, kind, x.id)) continue;
      place = Math.min(place, i + (relevance(x, order, kind) ? 0 : 2));
    }
    if (place < rank || place === rank && x.price < best.price) {
      best = x;
      rank = place;
    }
  }
  if (!best) return null;
  const { id, price } = best;
  return { id, price, left: Math.max(0, price - save.coins) };
}

export function loan(save, order, kind) {
  const left = CFG.ads.limit - (save.loan?.length || 0);
  if (left <= 0 || count(save) + 1 < CFG.ads.loanFrom || !['fabric', 'decor'].includes(kind)) return [];
  const have = unlocked(save, order);
  return shelf(save, order, kind).map(id => items.get(id))
    .filter(x => x.price > save.coins && !have.has(x.id) && !gifts.has(x.id) && relevance(x, order, kind))
    .sort((a, b) => relevance(b, order, kind) - relevance(a, order, kind) || a.price - b.price)
    .slice(0, left).map(x => x.id);
}

export function lend(save, id) {
  const item = items.get(id), borrowed = save.loan || [];
  if (!item || gifts.has(id) || item.price <= save.coins || unlocked(save).has(id) ||
      borrowed.length >= CFG.ads.limit || count(save) + 1 < CFG.ads.loanFrom) return save;
  if (save.draft) {
    const order = draftOrder(save);
    if (!order || !loan(save, order, item.family ? 'fabric' : 'decor').includes(id)) return save;
  }
  return { ...save, loan: [...borrowed, id] };
}

// Начинаем с исходного платья, так что сменить выбор можно сколько угодно раз.
export function swap(dress, order, part, id) {
  const old = order.turn === 'old' && order.old.fabric;
  const fabric = { ...(old || dress.fabric) };
  if (old && (id === old[part] || !['bodice', 'skirt', 'sleeve'].includes(part))) return fabric;
  if (part === 'all') for (const k in fabric) fabric[k] = id;
  else if (Object.hasOwn(fabric, part)) fabric[part] = id;
  if (old && part === 'skirt') fabric.over = id;
  return fabric;
}

const body = levels();
const hemHeights = [[0, body.knee + FORM.miniAboveKnee], [.35, body.knee - FORM.kneeBelow],
  [.6, body.knee - FORM.midiBelow], [.85, FORM.floorGap], [1, FORM.floorGap]];

// Площадь выкроек в м². Для расчёта под пальцем нужны только мерки и кривые кроя.
function metres(s, fabric, id) {
  const y = CFG.turns;
  let area = 0;
  if (fabric.bodice === id) area += MEASURE.nape * (MEASURE.bust + MEASURE.waist) * .5 * (1 - y.neck * s.neckDepth);
  if (fabric.sleeve === id && hasSleeve(s)) {
    const span = MEASURE.arm * s.sleeve;
    area += span * (MEASURE.biceps * (1 + s.puff) + MEASURE.wrist);
  }
  if (fabric.skirt === id || (s.over && fabric.over === id)) {
    const len = body.waist - knots(hemHeights, s.len);
    const slope = knots(FORM.slope, s.full);
    const side = len * Math.sqrt(1 + slope * slope);
    const waist = MEASURE.waist * knots(FORM.gather, s.full);
    const hem = waist + TAU * knots(FORM.circle, s.full) * side * (1 - y.narrow * s.flareAt);
    const train = FORM.train * smooth(.85, 1, s.len);
    const panel = side * (waist + hem) * .5 + train * (hem * y.tail + train * FORM.fan);
    if (fabric.skirt === id) {
      area += panel;
      const tiers = tiersOf(s);
      for (let i = 0; i < tiers.length; i++) {
        const from = tiers[i], to = tiers[i + 1] ?? 1;
        area += side * (to - from) * (waist + (hem - waist) * (to + from) * .5) * y.tier;
      }
    }
    if (s.over && fabric.over === id) area += panel * y.over;
  }
  return area / (y.width * y.use);
}

// На ходе можно передать собственный out и читать его повторно без выделений.
export function yard(dress, order, out = {}) {
  const cloth = order.cloth;
  out.used = cloth ? metres(dress.shape, dress.fabric, cloth.fabric) : 0;
  out.have = cloth?.metres ?? 0;
  out.left = out.have ? atBoundary(clamp(1 - out.used / out.have), CFG.turns.close) : 1;
  return out;
}

export function fitYard(dress, order, patch) {
  const cloth = order.cloth;
  if (!cloth) return patch;
  const shape = dress.shape, trial = { ...shape, ...patch };
  if (metres(trial, dress.fabric, cloth.fabric) <= cloth.metres) return patch;
  const next = { ...patch };
  // Смена фасона может вернуть часть ткани. Сначала сохраняем все такие правки,
  // затем ограничиваем только те, на которые уходит остаток. Ярусы добавляем по одному.
  Object.assign(trial, shape);
  let cost = metres(shape, dress.fabric, cloth.fabric);
  for (const k in patch) {
    trial[k] = patch[k];
    // Укороченный рукав и спущенное плечо могут по отдельности ничего не стоить,
    // а вместе потребовать ткань. Оставляем в примерке уже принятые изменения.
    const changed = metres(trial, dress.fabric, cloth.fabric);
    if (changed > cost) trial[k] = next[k] = shape[k];
    else cost = changed;
  }
  const base = { ...next };
  let lo = 0, hi = 1;
  for (let i = 0; i < 22; i++) {
    const t = (lo + hi) / 2;
    for (const k in patch) {
      if (base[k] === patch[k]) continue;
      const step = t * (patch[k] - base[k]);
      trial[k] = base[k] + (k === 'tiers' || k === 'over' ? Math.round(step) : step);
    }
    if (metres(trial, dress.fabric, cloth.fabric) <= cloth.metres) {
      lo = t;
      for (const k in patch) next[k] = trial[k];
    } else {
      hi = t;
    }
  }
  return next;
}

// done хранит только линию. Счётчик всех сдач не зависит от сида и вместимости альбома.
export function newSave(seed = 1) {
  return { v: 1, seed: seed >>> 0, done: [], count: 0,
    draft: null, opened: [...initial], coins: 0, album: [], learned: [],
    settings: { sound: true, music: true, haptic: true, picture: 'auto' }, unlockAll: false };
}

const lessons = new Set([...CFG.lessons.basics, ...CFG.lessons.later]);
export function learn(save, id) {
  if (!lessons.has(id) || save.learned.includes(id)) return save;
  return { ...save, learned: [...save.learned, id] };
}

export function count(save) {
  return save.count;
}

const inUnit = x => Number.isFinite(x) && x >= 0 && x <= 1;
const uint = x => Number.isSafeInteger(x) && x >= 0;
const isSeed = x => uint(x) && x <= 0xffffffff;
const isId = x => uint(x) || (typeof x === 'string' && /^[\w.-]{1,96}$/.test(x));
const isColor = x => x == null || (uint(x) && x <= 0xffffff) ||
  (typeof x === 'string' && /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(x));
const parts = ['bodice', 'skirt', 'sleeve', 'over'];
const shapeKeys = Object.keys(CFG.shape);
const orderIds = new Set(ORDERS.map(o => o.id));
const lineKeys = ['cutLine', 'seamLine'];
function validLine(line) {
  if (!Array.isArray(line) || line.length !== 32) return false;
  for (const x of line) if (!Number.isInteger(x) || Math.abs(x) > 9) return false;
  return true;
}

// Снимок по белому списку полей. Геометрия, временные поля и фотографии не попадают в сейв.
function snapshot(d) {
  const shape = {}, fabric = {};
  for (const key of shapeKeys) shape[key] = d.shape[key];
  for (const key of parts) fabric[key] = d.fabric[key];
  const craft = { cut: d.craft.cut, seam: d.craft.seam };
  if (d.craft.technique === 'assisted' || Object.hasOwn(techniqueAt, d.craft.technique)) craft.technique = d.craft.technique;
  for (const k of lineKeys) if (validLine(d.craft[k])) craft[k] = d.craft[k].slice();
  return { v: d.v, seed: d.seed, shape, fabric, thread: d.thread ?? null,
    ...(d.old ? { old: true } : {}),
    ...(d.guess ? { guess: { hit: [...d.guess.hit], told: [...d.guess.told] } } : {}),
    ...(d.motif ? { motif: [...d.motif] } : {}),
    trims: d.trims.map(({ id, kind, path, t0, t1, color }) => ({ id, kind, path, t0, t1, color: color ?? null })),
    decor: d.decor.map(({ id, kind, part, u, v, scale, rot, color }) => ({ id, kind, part, u, v, scale, rot, color: color ?? null })),
    craft };
}

function validDress(d) {
  if (d?.v !== 1 || !isSeed(d.seed) || !inUnit(d.craft?.cut) || !inUnit(d.craft?.seam)) return false;
  if (Object.hasOwn(d, 'old') && d.old !== true) return false;
  if (Object.hasOwn(d, 'guess')) {
    if (d.old || !Array.isArray(d.guess?.hit) || !Array.isArray(d.guess.told)) return false;
    const ids = [...d.guess.hit, ...d.guess.told];
    if (ids.length > 3 || new Set(ids).size !== ids.length ||
        !ids.every(id => typeof id === 'string' && Object.hasOwn(WISHES, id))) return false;
  }
  if (Object.hasOwn(d, 'thread') && d.thread !== null && !threads.has(d.thread)) return false;
  if (Object.hasOwn(d, 'motif') && (!Array.isArray(d.motif) || d.motif.length !== 2 ||
      !Number.isSafeInteger(d.motif[0]) || !Number.isSafeInteger(d.motif[1]))) return false;
  for (const k of lineKeys) if (Object.hasOwn(d.craft, k) && !validLine(d.craft[k])) return false;
  const s = d.shape;
  if (!s || !['heart', 'vee', 'round', 'boat'].includes(s.neck) || ![0, 1].includes(s.over) ||
      ![0, 1, 2, 3].includes(s.tiers) || !shapeKeys.every(k => k === 'neck' || k === 'tiers' || inUnit(s[k]))) return false;
  if (!parts.every(k => items.get(d.fabric?.[k])?.family)) return false;
  const valid = x => isId(x?.id) && isColor(x.color);
  const distinct = list => new Set(list.map(x => x.id)).size === list.length;
  return Array.isArray(d.trims) && d.trims.every(t => valid(t) && TRIMS.some(x => x.id === t.kind) &&
      typeof t.path === 'string' && /^(neck|waist|hem|cuff[LR]|center|over|tier[1-3])$/.test(t.path) &&
      Number.isFinite(t.t0) && Number.isFinite(t.t1)) && distinct(d.trims) &&
    Array.isArray(d.decor) && d.decor.every(p => valid(p) && DECOR.some(x => x.id === p.kind) &&
      ['bodice', 'skirt', 'sleeveL', 'sleeveR', 'over'].includes(p.part) && inUnit(p.u) && inUnit(p.v) &&
      Number.isFinite(p.scale) && p.scale > 0 && Number.isFinite(p.rot)) && distinct(d.decor);
}

function validCard(a) {
  return isId(a?.id) && typeof a.order === 'string' && (orderIds.has(a.order) || atelier.special(a.order) || /^free-\d+$/.test(a.order)) &&
    (a.loop === undefined || uint(a.loop) && a.loop > 0 && orderIds.has(a.order)) &&
    (a.multiplier === undefined || [2, 3].includes(a.multiplier)) && (a.amended === undefined || a.amended === true) &&
    (!Object.hasOwn(a, 'turn') || CFG.turns.order.includes(a.turn?.id) && typeof a.turn.good === 'boolean') &&
    CLIENTS.some(x => x.id === a.client) && places.some(x => x.id === a.scene) &&
    Number.isFinite(a.hearts) && uint(a.hearts * 2) && a.hearts <= 3 && [1, 2, 3].includes(a.stars) &&
    inUnit(a.wow) && uint(a.coins) && validDress(a.dress);
}

function card(id, order, client, scene, dress, { hearts, stars, wow, coins, turn, multiplier, amended, loop }) {
  const entry = { id, order, client, scene, dress: snapshot(dress), hearts, stars, wow, coins };
  if (turn) entry.turn = { id: turn.id, good: turn.good };
  if (multiplier) entry.multiplier = multiplier;
  if (amended) entry.amended = true;
  if (loop) entry.loop = loop;
  return entry;
}

export function migrate(raw) {
  try {
    const s = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const fresh = newSave();
    // Старый скаффолд на том же ключе. Прогресс головоломки к платьям не относится.
    if (s && Object.keys(s).sort().join() === 'best,level,muted,unlockAll' && uint(s.level) &&
        typeof s.muted === 'boolean' && typeof s.unlockAll === 'boolean' && s.best && typeof s.best === 'object' && !Array.isArray(s.best)) {
      fresh.settings.sound = fresh.settings.music = !s.muted;
      fresh.unlockAll = s.unlockAll;
      return fresh;
    }
    if (s?.v !== 1 || (s.game != null && s.game !== 'twirl-atelier') || !isSeed(s.seed) ||
        !uint(s.coins) ||
        !Array.isArray(s.opened) || !s.opened.every(id => items.has(id)) || !Array.isArray(s.album) ||
        typeof s.unlockAll !== 'boolean' || !['sound', 'music', 'haptic'].every(k => typeof s.settings?.[k] === 'boolean')) return fresh;
    const { sound, music, haptic, picture = 'auto' } = s.settings;
    if (!['auto', 'rich', 'smooth'].includes(picture)) return fresh;
    const { learned = s.album.length ? CFG.lessons.basics : [] } = s;
    if (!Array.isArray(learned) || !learned.every(id => lessons.has(id))) return fresh;
    const album = s.album.slice(-CFG.albumLimit);
    if (!album.every(validCard) || new Set(album.map(a => a.id)).size !== album.length) return fresh;
    let done, total;
    if (Object.hasOwn(s, 'order')) {
      if (Object.hasOwn(s, 'done') || !uint(s.order) || s.order < 1 || s.order > originalLine.length + 1) return fresh;
      done = originalLine.slice(0, s.order - 1).map(o => o.id);
      // Прежняя игра начинала с seed=1. Только при переполненном альбоме он нужен для старых сдач.
      total = Math.max(done.length, s.album.length, album.length === CFG.albumLimit ? s.seed - 1 : 0);
    } else {
      if (!Array.isArray(s.done) || !s.done.every(id => orderIds.has(id)) || new Set(s.done).size !== s.done.length ||
          !uint(s.count) || s.count < Math.max(s.done.length, album.length)) return fresh;
      done = [...s.done];
      total = s.count;
    }
    // Поля прежнего показа мод (shows, lastShow, showMin) просто не переносим.
    const progress = { seed: s.seed, done, count: total };
    if (s.atelier) {
      progress.atelier = atelier.state({ ...s, count: total });
      progress.atelier.briefs = progress.atelier.briefs.filter(id => s.opened.includes(id));
    }
    if (uint(s.repeats) && s.repeats && s.repeats <= total - done.length) progress.repeats = s.repeats;
    if (Array.isArray(s.loan)) {
      const ids = s.loan.filter(id => items.get(id)?.price && !gifts.has(id) && !s.opened.includes(id));
      if (ids.length) progress.loan = [...new Set(ids)].slice(0, 2);
    }
    if (s.waiting) {
      const { id, client } = s.waiting;
      if (!done.includes(id) && storyOrder(id, client)) progress.waiting = { id, client };
    }
    let draft = null;
    if (s.draft !== null) {
      if (!uint(s.draft?.step) || s.draft.step >= CFG.steps.length || !validDress(s.draft.dress)) return fresh;
      const source = { ...s.draft };
      // Свободный заказ зависит от автора соседнего конверта. В прежней
      // партии с последней «Ложей» соседкой всегда была Юна.
      if (!progress.waiting && !source.mail && source.order?.startsWith('free-') && onlyBox(progress)) {
        progress.waiting = { id: 'box', client: OLD_BOX.client };
      }
      if (!Object.hasOwn(s, 'learned') && originalLine.some(o => o.id === source.order)) {
        source.classic = true;
        source.turn = originalTurn(source, album);
      }
      const order = draftOrder({ ...progress, album, draft: source });
      if (!order) return fresh;
      const dress = snapshot(s.draft.dress), guess = dress.guess;
      // Свободное письмо могло восстановиться с другими пожеланиями. Тогда начатое
      // платье к нему не подходит: убираем только черновик, прогресс остаётся.
      if (!guess || [...guess.hit, ...guess.told].every(id => order.wishes.includes(id))) {
        // Прежние просьбы игрок уже видел. Не запечатываем их заново.
        if (!guess && order.turn === 'guess') dress.guess = { hit: [], told: [...order.wishes] };
        draft = draftRecord(order, source.step, dress, source.mail);
      }
    }
    return { v: 1, ...progress, coins: s.coins, unlockAll: s.unlockAll,
      draft, learned: [...new Set(learned)],
      opened: [...new Set([...s.opened, ...guaranteed(progress)])], settings: { sound, music, haptic, picture },
      album: album.map(a => card(a.id, a.order, a.client, a.scene, a.dress, a)) };
  } catch { return newSave(); }
}

export function unlocked(save, order) {
  const have = new Set(save.unlockAll ? [...catalogue, ...save.opened] : [...save.opened, ...guaranteed(save), ...(save.loan || [])]);
  // Если дарительницу пропустили, рулон из короткого урока всё равно можно
  // использовать в этом заказе. Заказ и подарок в прогрессе не засчитываются.
  if (order?.shelf) for (const ids of Object.values(order.shelf)) {
    for (const id of ids) if (gifts.has(id)) have.add(id);
  }
  if (order?.old) for (const id of Object.values(order.old.fabric)) have.add(id);
  if (order?.cloth) have.add(order.cloth.fabric);
  return have;
}

export function buy(save, id) {
  const item = items.get(id);
  if (!item || item.designer || !shopping(save) || unlocked({ ...save, loan: undefined }).has(id) || save.coins < item.price) return { ok: false, save };
  const next = { ...save, coins: save.coins - item.price, opened: [...save.opened, id] };
  if (save.loan?.includes(id)) {
    next.loan = save.loan.filter(x => x !== id);
    if (!next.loan.length) delete next.loan;
  }
  return { ok: true, save: next };
}

function storyOrder(id, client) {
  const o = ORDERS.find(x => x.id === id);
  if (!o) return null;
  if (client === o.client) return o;
  const variant = GUESTS[id];
  return variant && client === variant.client ? { ...o, ...variant } : null;
}

// Уже показанный конверт сохраняет автора. К нему подбираем новое письмо
// другого типа, пока в очереди есть и обычные заказы, и повороты.
// До урока с почтой и в старом сейве сохраняем первые два сюжетных id.
function storyMail(save, route = CFG.line) {
  let left = pending(save, route?.orders || ORDERS);
  if (!route?.custom && left.length) {
    if (left[0].n > opening.length) return [left[0]];
    left = left.filter(o => o.n <= opening.length);
  }
  if (!left.length) {
    if (!route?.loop.length) return [];
    const i = save.repeats || 0;
    return [{ ...route.loop[i % route.loop.length], opens: [], loop: i + 1 }];
  }
  const held = save.waiting && left.some(o => o.id === save.waiting.id) && storyOrder(save.waiting.id, save.waiting.client);
  const first = held || left[0];
  const pool = left.filter(o => o.id !== first.id);
  if (!pool.length) return [first];
  const seek = held && !route?.custom && left[0].n > CFG.lessons.mailAfter;
  let next = (seek && pool.find(o => !!o.turn !== !!first.turn)) || pool[0];
  if (next.client === first.client) {
    const guest = GUESTS[next.id];
    next = guest ? { ...next, ...guest } : pool.find(o => o.client !== first.client);
  }
  if (!next) return [first];
  return left.findIndex(o => o.id === first.id) < left.findIndex(o => o.id === next.id) ? [first, next] : [next, first];
}

export function nextOrder(save) {
  return storyMail(save)[0] ?? null;
}

export function letters(save) {
  const pair = storyMail(save);
  if (pair.length === 2) return pair;
  if (pair.length) return [pair[0], freeOrder(save)];
  return freePair(save);
}

function freePair(save, previous = false, turns = TURNS_ON, line = ORDERS) {
  const [first, second] = seasonWishes(save, previous);
  const a = makeFree(save, null, { target: first, previous, turns, line });
  return [a, makeFree(save, a, { target: second, previous, turns, line })];
}

function draftRecord(order, step, dress, mail) {
  const record = { order: order.id, step, dress };
  if (order.loop) record.loop = order.loop;
  if (!order.n && mail) record.mail = { ...(mail.id && { id: mail.id, client: mail.client, loop: !!mail.loop }) };
  if (order.id === 'box' || GUESTS[order.id]?.client === order.client) record.client = order.client;
  if (order.classic) {
    record.classic = true;
    if (order.turn) record.turn = order.turn;
  }
  return record;
}

function onlyBox(save) {
  const left = pending(save, opening);
  return left.length === 1 && left[0].id === 'box';
}

export function setDraft(save, order, step, dress) {
  // Сосед участвует в броске свободного письма. Закрепляем его
  // при принятии, иначе новый конфиг может сменить пожелания у недошитого платья.
  let mail;
  if (!order.n && !order.designer) {
    if (save.draft?.order === order.id) mail = save.draft.mail;
    else if (CFG.line || nextOrder(save)?.n > opening.length) {
      const pair = storyMail(save);
      const other = pair.length === 1 && pair[0];
      mail = { ...(other && { id: other.id, client: other.client, loop: !!other.loop }) };
    }
  }
  const next = { ...save, draft: draftRecord(order, step, snapshot(dress), mail) };
  if (save.draft && (save.draft.order !== order.id || save.draft.loop !== order.loop)) delete next.loan;
  if (!order.n && !order.designer && !mail && !save.waiting && onlyBox(save)) {
    const { id, client } = nextOrder(save);
    next.waiting = { id, client };
  }
  return next;
}

export function draftOrder(save) {
  const id = save.draft?.order;
  if (typeof id !== 'string') return null;
  if (atelier.special(id)) return atelier.commission(save, 'atelier_' + id.slice(-2));
  if (!id.startsWith('free-')) {
    if (!save.draft.classic) {
      const o = id === 'box' || save.draft.client ? storyOrder(id, save.draft.client ?? OLD_BOX.client) :
        ORDERS.find(x => x.id === id) || null;
      if (save.draft.loop === undefined) return o;
      return o && save.draft.loop === (save.repeats || 0) + 1 && save.done.includes(id) ?
        { ...o, opens: [], loop: save.draft.loop } : null;
    }
    const o = originalLine.find(x => x.id === id), extra = save.draft.turn && originalSpecial[id];
    if (!o || save.draft.classic !== true || extra?.turn !== save.draft.turn) return null;
    return { ...o, ...extra, classic: true };
  }
  if (id === freeId(save, 0)) return makeFree(save, null, { legacy: true, previous: true, turns: false, line: originalLine });
  const slot = (Number(id.slice(5)) - save.seed) / seedRange;
  if (!Number.isInteger(slot) || slot < 1 || slot > 33) return null;
  const line = slot <= 18 ? originalLine : ORDERS;
  const previous = slot <= edition, turns = slot > 21 || slot > 6 && slot <= 18, role = (slot - 1) % 3 + 1;
  const { mail } = save.draft;
  let left;
  if (mail) {
    const neighbor = mail.id && storyOrder(mail.id, mail.client);
    if (mail.id && !neighbor) return null;
    left = neighbor ? [{ ...neighbor, loop: !!mail.loop }] : [];
  } else {
    left = line === ORDERS ? storyMail(save, null) : pending(save, line);
    // В версии на 9 писем после зимнего бала обе заявки были свободными.
    // У них не было соседа из новой главы. Новые черновики фиксируют его в mail.
    if (line === ORDERS && left[0]?.n > opening.length) left = [];
  }
  let o;
  if (role === 1) {
    // Письмо без слова сезона. Заказ линии и письмо не повторяют пожелания.
    o = makeFree(save, left.length === 1 ? left[0] : null, { previous, turns, line });
  } else if (role === 3) {
    // Нужно ли ещё слово сезона, решает альбом, а от этого зависит номер письма.
    // Начатое платье остаётся со своим номером, даже если пожелания стали другими.
    o = { ...workshopOrder(save, previous, turns, line, left), id };
  } else if (!left.length) o = freePair(save, previous, turns, line)[1];
  return o?.id === id ? o : null;
}

export function finish(save, order, dress, res = evaluate(dress, order)) {
  const { id, n, client, scene } = order;
  if (order.designer && (!save.draft || dress.fabric.skirt !== order.designer || atelier.commission(save, order.designer)?.id !== id)) return save;
  // Повторная сдача той же карточки не даёт денег. Явный повтор через setDraft допустим.
  if (save.draft) {
    if (save.draft.order !== id || save.draft.loop !== order.loop) return save;
  } else {
    // Мастерскую можно открыть с титула, когда оба письма ещё сюжетные.
    const workshop = !n && storyMail(save).length > 1;
    if (workshop ? id !== freeOrder(save).id : !letters(save).some(o => o.id === id && o.loop === order.loop)) return save;
  }
  const entry = card(id + '-' + save.seed, id, client, scene, dress, res);
  const done = n && !save.done.includes(id) ? [...save.done, id] : save.done;
  const next = { ...save, seed: (save.seed + 1) >>> 0, done, count: count(save) + 1,
    draft: null, coins: save.coins + res.coins, opened: [...new Set([...save.opened, ...order.opens])],
    album: [...save.album, entry].slice(-CFG.albumLimit) };
  delete next.loan;
  if (order.loop) {
    entry.loop = order.loop;
    next.repeats = order.loop;
  }
  if (n && done !== save.done) {
    const pair = storyMail(save);
    const other = pair.some(o => o.id === id) && pair.find(o => o.id !== id);
    if (other && (count(save) >= CFG.lessons.mailAfter || GUESTS[other.id]?.client === other.client)) {
      next.waiting = { id: other.id, client: other.client };
    } else delete next.waiting;
  }
  return atelier.complete(next, order);
}

// Результат уже оплачен. На карточке остаётся ровно одна запись даже после
// повторного выхода. Цена исправления и удвоения не зависит от порядка нажатий.
function latest(save, order) {
  const a = save.album[save.album.length - 1];
  if (save.draft || !a || a.id !== a.order + '-' + ((save.seed - 1) >>> 0)) return null;
  // В круге из одного письма две соседние карточки могут совпадать и по id
  // сценария, и по клиентке. Различает их порядковый номер повтора.
  if (order && (a.order !== order.id || a.client !== order.client || a.loop !== order.loop)) return null;
  return a;
}

export function offers(save, order, dress, res = evaluate(dress, order)) {
  const entry = latest(save, order), n = count(save);
  const out = { double: 0, fix: null };
  if (!entry) return out;
  if (n >= CFG.ads.doubleFrom && entry.coins && !entry.multiplier) out.double = CFG.ads.multiplier;
  if (n < CFG.ads.fixFrom || entry.amended || res.wish === 1) return out;
  const open = unlocked(save, order);
  const visible = order.turn === 'guess' ? { ...dress, guess: { hit: [], told: order.wishes } } : dress;
  for (const { id, got } of res.wishes) {
    if (got === 1) continue;
    for (const step of HOW[id].steps) {
      if (order.steps && !order.steps.includes(step)) continue;
      // Единственного безопасного жеста может не быть. Например, укорачивая
      // подол, придётся ещё расширить юбку, чтобы сохранить характер.
      out.fix ??= { wish: id, step };
      const hint = advice(visible, order, id, step, open);
      if (hint.now.length || step === 'decor' && hint.side === 'hi' && (dress.trims.length || dress.decor.length)) {
        out.fix = { wish: id, step };
        return out;
      }
    }
  }
  return out;
}

function replaceCard(save, entry) {
  const before = save.album[save.album.length - 1];
  return { ...save, coins: save.coins + (entry.coins - before.coins), album: [...save.album.slice(0, -1), entry] };
}

export function double(save) {
  const a = latest(save), { doubleFrom, multiplier } = CFG.ads;
  if (!a || a.multiplier || !a.coins || count(save) < doubleFrom) return save;
  return replaceCard(save, { ...a, coins: a.coins * multiplier, multiplier });
}

export function amend(save, order, dress, res = evaluate(dress, order)) {
  const a = latest(save, order);
  if (!a || a.amended || count(save) < CFG.ads.fixFrom || evaluate(a.dress, order).wish === 1) return save;
  const coins = Math.max(a.coins, res.coins * (a.multiplier || 1));
  const edited = card(a.id, a.order, a.client, a.scene, dress, { ...res, coins, loop: a.loop, multiplier: a.multiplier, amended: true });
  const next = replaceCard(save, edited);
  delete next.loan;
  return next;
}

// Все выдаваемые сочетания можно сшить из начальных тканей. Покупка не меняет письмо.
const swatches = initial.map(id => items.get(id)).filter(item => item?.family);
const materialWishes = new Set(['airy', 'shine', 'dark', 'light', 'red', 'blue', 'gold']);
const alternatives = [['short', 'floor', 'train'], ['full', 'slim'], ['open', 'sleeves']];

function matchingFabric(wishes, fabrics) {
  const needs = wishes.filter(w => materialWishes.has(w));
  return fabrics.find(f => needs.every(w => f.hue === w || f.tags.includes(w)));
}

export function freeOrder(save) {
  return workshopOrder(save, false);
}

function workshopOrder(save, previous, turns = TURNS_ON, line = ORDERS, left = storyMail(save)) {
  const other = left.length === 1 ? left[0] : null;
  const target = seasonWishes(save, previous).find(e => !other?.wishes.includes(e.wish));
  return makeFree(save, other, { target, previous, turns, line });
}

// В новых письмах не сталкиваем два прямо противоположных совета для одной ручки.
const against = {
  tender: ['open', 'slim'], daring: ['sleeves', 'full'], modest: ['full', 'train'], lavish: ['short', 'slim'],
  cozy: ['airy', 'open', 'short'], summery: ['sleeves', 'train', 'floor'],
};
// У переделки всегда есть заметное изменение кроя, совместимое с характером.
// Отделка оставляет выбор новой ткани игроку, даже если он заменил только рукав.
const restyle = {
  tender: ['full', 'train'], daring: ['open', 'train'], modest: ['short', 'open'],
  lavish: ['full', 'train'], cozy: ['full', 'train'], summery: ['short', 'open'],
};

// Ровно одно из пары писем особенное. В одиночной мастерской поворот через раз.
// После принятого поворота следующий берём по кругу, даже если всё время брать
// только особенные письма. Недавние повороты лежат в карточках альбома.
function freeTurn(save, second, completed, sequence) {
  const day = (save.seed - completed - 1) >>> 0;
  if ((day + Number(second)) % 2 === 0) return 0;
  const cycle = sequence.length;
  for (let i = save.album.length - 1; i >= 0; i--) {
    const entry = save.album[i];
    if (entry.turn && entry.order.startsWith('free-')) return (sequence.indexOf(entry.turn.id) + 1) % cycle + 1;
  }
  return Math.floor(day / 2) % cycle + 1;
}

// Если сезон уже задал характер, подходящий отрез может оказаться не первым.
// Примеряем по кругу, без новых бросков генератора. Метраж — с точностью до дециметра.
function possibleLetter(order, previous, seed) {
  const [a, b, style] = order.wishes;
  const last = order.turn === 'last', cuts = CFG.turns.offcuts;
  for (let i = 0; i < (last ? cuts.length : 1); i++) {
    if (last) {
      const fabric = cuts[(seed + i) % cuts.length];
      if (!matchingFabric(order.wishes, [items.get(fabric)])) continue;
      order.cloth = { fabric, metres: 0 };
    }
    const d = sampleDress(order, { previous });
    if (last) {
      const used = metres(d.shape, d.fabric, order.cloth.fabric);
      if (used < CFG.turns.minCut || used > CFG.turns.maxCut) continue;
      order.cloth.metres = Math.ceil(used * 10) / 10;
    }
    const t = inspect(d, true, previous, order);
    if (grade(a, d.shape, t) === 1 && grade(b, d.shape, t) === 1 &&
        fitMood(t.mood, WISHES[style], previous && oldMood.zones[style]).got === 1) return true;
  }
  return false;
}

function makeFree(save, other, { legacy = false, target, previous = false, turns = TURNS_ON, line = ORDERS } = {}) {
  const second = other?.n === 0;
  // В прогнозе следующего утра может быть id свободного или уже сданного заказа.
  // Ставку повышают только разные заказы линии.
  const completed = line.length - pending(save, line).length;
  const fabrics = legacy ? oldFabrics(completed) : swatches;
  const rand = mulberry32(second ? save.seed ^ 0x9e3779b9 : save.seed);
  const pick = a => a[Math.floor(rand() * a.length)];
  const draw = a => a.splice(Math.floor(rand() * a.length), 1)[0];
  const client = target && target.client !== other?.client ? target.client : pick(CLIENTS.filter(x => x.id !== other?.client)).id;
  const scene = pick(places.filter(x => x.id !== other?.scene)).id;
  const wishes = [];
  const allowed = w => !other?.wishes.includes(w) && !(legacy && w === 'pearls' && completed < 3);
  const coins = Math.min(CFG.freeCoins, line[Math.max(0, completed - 1)].coins);
  const sequence = line === ORDERS ? CFG.turns.order : originalTurns;
  let special = turns ? freeTurn(save, second, completed, sequence) : 0;
  if (turns && other?.loop) special = other.turn ? 0 : special || freeTurn(save, true, completed, sequence);
  const base = line === ORDERS ? (turns ? 21 + 3 * special : 18) :
    turns ? 6 + 3 * special : previous ? 0 : edition;
  const slot = legacy ? 0 : base + (second ? 2 : target ? 3 : 1);
  const order = { n: 0, id: freeId(save, slot), client, scene, wishes, coins, opens: [],
    line: FREE_LINES[client][scene][(save.seed + slot) % 2] };
  if (special) order.turn = sequence[special - 1];
  // Перебор без повторов. Если характер задан сезоном, меняем второе пожелание,
  // затем первое. Обычным письмам оставляем прежнюю последовательность бросков.
  const options = Object.keys(WISHES).filter(w => !WISHES[w].axis && allowed(w) && matchingFabric([w], fabrics) &&
    (order.turn !== 'old' || HOW[w].handle || ['lace', 'bow', 'pearls'].includes(w)));
  while (options.length) {
    const a = wishes[0] = draw(options);
    const rest = options.filter(b => !alternatives.some(g => g.includes(a) && g.includes(b)) && matchingFabric([a, b], fabrics) &&
      (special ? !!HOW[a].handle !== !!HOW[b].handle : !turns || second || !HOW[a].handle || !HOW[b].handle));
    while (rest.length) {
      wishes[1] = draw(rest);
      const choices = target ? [target.wish] : Object.keys(styles).filter(allowed);
      while (choices.length) {
        wishes[2] = draw(choices);
        const style = wishes[2];
        if (previous ? style === 'cozy' && wishes.includes('airy') : against[style].some(w => wishes.includes(w))) continue;
        if (order.turn === 'old') {
          if (!restyle[style].some(w => wishes.includes(w))) continue;
          const index = style === 'modest' ? Number(wishes.includes('open')) :
            style === 'lavish' ? 1 : (save.seed >>> 1) % CFG.turns.heirlooms.length;
          const [id, shape] = CFG.turns.heirlooms[index];
          order.old = { shape: { ...CFG.shape, ...shape }, fabric: { bodice: id, skirt: id, sleeve: id, over: id } };
        }
        if (order.turn === 'guess' && hunch(startDress(order), order).some(heat => heat > .6)) continue;
        if (possibleLetter(order, previous, save.seed)) return order;
      }
    }
  }
  throw new Error('Для ' + order.id + ' нет подходящего характера');
}

// Образы витрины. У каждого есть все нужные детали до сдачи, без похода в магазин.
const samples = {
  roses:    ['cotton_meadow', {}],
  encore:   ['satin_ivory', { len: .25 }],
  tea:      ['satin_rose', { len: .25, full: .5, neck: 'round', neckDepth: .35, sleeve: .55, puff: .6, flareAt: 0, tiers: 0 }],
  premiere: ['velvet_wine', { len: .97, full: .84, neck: 'vee', sleeve: .33, puff: .68, flareAt: .62, over: 1, tiers: 2 }],
  moon:     ['satin_rose', { len: .8, full: .72, flareAt: .12, neckDepth: .5, sleeve: .44, puff: .68, drop: .8, tiers: 2, over: 1 }],
  box:      ['velvet_wine', { len: .8, full: .2, neck: 'boat', sleeve: .57, flareAt: .84 }],
  lanterns: ['satin_midnight', { len: .96, full: .46, neck: 'vee', neckDepth: .94, sleeve: 0, puff: 0, flareAt: .96, tiers: 2, over: 1 }],
  snow:     ['satin_ivory', { len: .83, full: .64, flareAt: .52, sleeve: .96, puff: .58, neck: 'boat', neckDepth: .5 }],
  crown:    ['brocade_gold', { len: .96, full: .7, flareAt: .39, sleeve: .33, neckDepth: .22, puff: .25, tiers: 2, over: 1 }],
};

// Начинаем со стиля, затем уточняем силуэт и отделку по остальным двум ярлыкам.
const styles = {
  tender:  { neck: 'round', neckDepth: .24, full: .85, puff: .85, sleeve: .55 },
  daring:  { neck: 'vee', neckDepth: .78, full: .12, flareAt: .82, sleeve: 0, puff: 0 },
  modest:  { neck: 'boat', len: .6, full: .52, sleeve: .44, tiers: 0 },
  lavish:  { len: .97, full: .86, sleeve: .48, puff: .82, tiers: 3, over: 1 },
  summery: { len: .25, sleeve: 0, neckDepth: .75, drop: .66, puff: 0 },
  cozy:    { len: .9, sleeve: .98, neckDepth: .23, puff: .8, over: 1 },
};

// Точная посадка образцов садового театра. Оставляем запас хода у ручек
// даже у крайних силуэтов из свободной мастерской.
const fitting = {
  ivy: {full: 0},
  score: {full: 0.45},
  coda: {drop: 0.2},
  orchard: {sleeve: 0.2},
  audition: {len: 0.05},
  usher: {drop: 0.65},
  whisper: {puff: 0.85},
  singalong: {sleeve: 0.05},
  twilight: {drop: 0.75},
  bid: {tiers: 3},
  rafters: {drop: 0.5},
  garlands: {len: 0.75},
  company: {drop: 0.8},
  snowdrops: {drop: 0.45},
  duet: {neck: "boat"},
  poster: {sleeve: 0.8},
  ribbon: {sleeve: 0.85},
  jubilee: {full: 0.25},
};

// Только на титуле можно примерить дорогую отделку. Игровой образец обходится подарками.
export function sampleDress(order, { showcase = false, previous = false } = {}) {
  const id = order.id;
  const seed = order.n ? 1 + order.n * 101 : Number(id.slice(5));
  const rolls = !order.n && seed < seedRange ? oldFabrics(ORDERS.length) : swatches;
  const preset = order.n && samples[id];
  const [fabric, shape] = preset || [order.designer || order.cloth?.fabric || matchingFabric(order.wishes, rolls).id, {}];
  const d = newDress(seed);
  Object.assign(d.shape, order.start?.shape, shape);
  for (const key of Object.keys(d.fabric)) d.fabric[key] = fabric;
  const trim = (kind, path, color) => d.trims.push({ id: 'look-t' + d.trims.length, kind, path, t0: 0, t1: 1, color: color ?? items.get(kind).color });
  const pin = (kind, u, v, color, scale = 1, rot = 0) => d.decor.push({ id: 'look-d' + d.decor.length, kind, part: 'bodice', u, v, scale, rot, color });
  if (!preset) {
    const has = w => order.wishes.includes(w);
    if (order.turn === 'old') {
      d.fabric = swap(d, order, order.wishes.some(w => materialWishes.has(w)) ? 'skirt' : 'bodice', fabric);
    }
    Object.assign(d.shape, styles[order.wishes.find(w => WISHES[w].axis)]);
    if (order.turn === 'last') {
      Object.assign(d.shape, { len: .7, full: .5, over: 0, tiers: 0 });
      if (has('daring') && has('floor')) Object.assign(d.shape, { full: .53, drop: .66, flareAt: .1 });
      if (has('daring') && has('open')) Object.assign(d.shape, { full: .52, drop: .68, flareAt: .45 });
      if (has('lavish')) {
        Object.assign(d.shape, { full: .85, puff: 1 });
        pin('gem_drop', 0, .28, '#ffe4be');
        if (!has('pearls')) trim('pearls', 'center');
      }
    }
    if (!previous && has('tender')) d.shape.neckDepth = .16;
    if (!previous && has('daring')) d.shape.neckDepth = .86;
    if (previous && has('modest')) Object.assign(d.shape, { len: .72, full: .64, tiers: 1 });
    if (has('tender') && !has('lace')) trim('lace_scallop', 'hem');
    if (has('lavish')) {
      trim('lace_scallop', 'neck');
      trim('ribbon_satin', 'waist', '#ffe4be');
    }
    if (has('short')) d.shape.len = .26;
    if (order.old && has('short') && has('modest')) d.shape.full = .78;
    if (has('floor')) d.shape.len = .85;
    if (has('train')) d.shape.len = 1;
    if (has('full')) d.shape.full = .82;
    if (has('slim')) d.shape.full = .16;
    if (has('open')) d.shape.sleeve = 0;
    if (has('sleeves')) d.shape.sleeve = .55;
    if (has('lace')) trim('lace_scallop', 'hem');
    if (has('pearls')) trim('pearls', 'neck');
    if (has('bow')) pin('bow_silk', .11, .9, '#ffe4be');
    if (has('flowers')) {
      pin('rose_silk', .9, .8, '#d4567d');
      pin('rose_silk', .95, .88, '#ffdccf', .78);
    }
    // В ранних письмах встречались, например, «роскошное + по фигуре».
    // Подгоняем только новый образец для старого письма. Сам черновик не меняем.
    if (!order.n && !previous && seed < (edition + 1) * seedRange) {
      if (has('modest') && mood(d).rich > WISHES.modest.zone[1]) {
        d.shape.full = has('full') ? CFG.cuts.full[1] : .2;
        if (mood(d).rich > WISHES.modest.zone[1] && !has('floor') && !has('train')) d.shape.len = .25;
      }
      if (has('lavish') && mood(d).rich < WISHES.lavish.zone[0]) {
        d.shape.puff = 1;
        pin('gem_drop', 0, .23, '#ffe4be');
        if (mood(d).rich < WISHES.lavish.zone[0]) d.fabric.bodice = 'brocade_gold';
      }
    }
    if (order.n) Object.assign(d.shape, fitting[id]);
  } else if (order.classic && id === 'roses') {
    // У старого письма было два условия и все шесть шагов.
    for (const k in d.fabric) d.fabric[k] = 'chiffon_blush';
    d.fabric.bodice = 'cotton_meadow';
    trim('lace_scallop', 'hem');
    pin('rose_silk', .89, .78, '#ca4760');
    pin('rose_silk', .94, .88, '#ffdccf', .78);
  } else if (id === 'tea') {
    if (order.turn === 'old') {
      Object.assign(d.shape, { neck: 'heart', neckDepth: .56, len: .27, full: .64, sleeve: .3, puff: .35 });
      d.fabric = swap(d, order, 'bodice', 'satin_ivory');
    }
    trim('ribbon_satin', 'waist', order.turn === 'old' ? '#b62131' : '#fff3d4');
    pin('bow_silk', 0, .94, '#fff3d4', 1.12);
  } else if (id === 'premiere') {
    trim('pearls', 'neck');
    trim('ribbon_satin', 'waist', '#9c2135');
    trim('lace_scallop', 'over', '#ffe7c0');
    trim('lace_scallop', 'hem');
    pin('gem_drop', 0, .23, '#a61830');
  } else if (id === 'moon') {
    d.fabric.bodice = d.fabric.sleeve = 'velvet_wine';
    if (showcase) d.fabric.over = 'velvet_wine';
    trim('pearls', 'neck');
    trim(showcase ? 'garland_pearl' : 'lace_scallop', 'over', '#ffe7da');
    trim('lace_scallop', 'tier1', '#ffe7da');
    trim(showcase ? 'applique_rose' : 'lace_scallop', 'hem', '#ffe7da');
    pin('bow_silk', .095, .79, '#ec90ac', 1.04, -.12);
    pin('gem_drop', 0, .18, '#ffe4be');
  } else if (id === 'box') {
    if (order.wishes.includes('pearls')) trim('pearls', 'neck');
    else {
      d.shape.drop = .64;
      pin('rose_silk', .89, .28, '#f7c3bb');
      pin('rose_silk', .95, .38, '#cb5268', .78, .35);
    }
  } else if (id === 'lanterns') {
    if (order.turn === 'last') {
      Object.assign(d.shape, { len: 1, full: .57, neckDepth: 1, flareAt: 1, drop: .28 });
      d.fabric.skirt = 'satin_ivory';
    }
    trim(showcase ? 'lace_flora' : 'lace_scallop', 'hem', '#d2eaff');
    trim(showcase ? 'garland_pearl' : 'pearls', 'tier1', '#f3f5ff');
    trim(showcase ? 'applique_rose' : 'lace_scallop', 'over', '#bfd8ff');
    trim('pearls', 'neck');
    pin('gem_drop', 0, .16, '#bfd8ff');
    pin(showcase ? 'bow_long' : 'bow_silk', .5, .92, '#334579');
  } else if (id === 'snow') {
    trim('lace_scallop', 'hem');
    trim('lace_scallop', 'neck');
    pin('rose_silk', .9, .3, '#92b8ea');
  } else if (id === 'crown') {
    d.fabric.sleeve = 'satin_ivory';
    if (showcase) d.fabric.over = 'satin_ivory';
    trim('pearls', 'neck');
    trim(showcase ? 'applique_rose' : 'lace_scallop', 'over', '#ffe9b8');
    trim(showcase ? 'garland_pearl' : 'pearls', 'tier1', '#ffd67e');
    trim(showcase ? 'lace_flora' : 'lace_scallop', 'hem', '#fff4cf');
    pin('gem_drop', 0, .2, '#4e72ba');
  }
  if (order.turn === 'guess') d.guess = { hit: [...order.wishes], told: [] };
  d.craft = { cut: .98, seam: .94 };
  return dowry(order, d);
}

// sRGB → линейный RGB → OKLab → OKLCH. Угол в градусах, светлота от 0 до 1.
function linear(byte) {
  const x = byte / 255;
  return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4;
}

function oklch(color) {
  if (typeof color === 'string') {
    const hex = color.slice(1);
    color = parseInt(hex.length === 3 ? hex.replace(/./g, c => c + c) : hex, 16);
  }
  const r = linear((color >> 16) & 255), g = linear((color >> 8) & 255), b = linear(color & 255);
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
  const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
  const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  const L = .2104542553 * l + .793617785 * m - .0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s;
  const B = .0259040371 * l + .7827717662 * m - .808675766 * s;
  return { L, a, b: B, C: Math.hypot(a, B), h: (Math.atan2(B, a) * 180 / Math.PI + 360) % 360 };
}
const colors = new Map([...items.values(), ...THREADS].filter(x => x.color).map(x => [x.color, oklch(x.color)]));

// Нитка в тон не участвует. С ростом контраста заметнее и аккуратность, и неровности.
function stitching(dress, base) {
  const thread = threads.get(dress.thread);
  if (!thread) return 0;
  const t = colors.get(thread.color), { same, contrast, bonus } = CFG.thread;
  const distance = Math.hypot(t.L - base.L, t.a - base.a, t.b - base.b);
  const visible = clamp((distance - same) / (contrast - same));
  return bonus * visible * (2 * handsGrade('seam', dress.craft.seam).q - 1);
}

// Родственные и дополнительные тона. У почти серого цветовой угол ненадёжен.
function harmony(a, b) {
  const { neutral, near, opposite } = CFG.palette;
  const angle = Math.abs(a.h - b.h), dh = Math.min(angle, 360 - angle);
  const tones = Math.max(1 - dh / near, 1 - (180 - dh) / opposite, 0);
  const tint = clamp(Math.min(a.C, b.C) / neutral);
  const contrast = clamp(Math.abs(a.L - b.L) / CFG.palette.contrast);
  return .8 * (1 - tint + tint * tones) + .2 * contrast;
}

function addRun(runs, path, start, width) {
  const a = start - Math.floor(start), end = a + width;
  if (!runs.has(path)) runs.set(path, []);
  const row = runs.get(path);
  row.push([a, Math.min(end, 1)]);
  if (end > 1) row.push([0, end - 1]);
}

// Доля конкретного пути без двойного счёта наложенных лент и с разрезом на шве t = 0.
function coverage(runs) {
  let best = 0;
  for (const intervals of runs.values()) {
    intervals.sort((a, b) => a[0] - b[0]);
    let end = 0, sum = 0;
    for (const [a, b] of intervals) {
      sum += Math.max(0, b - Math.max(a, end));
      end = Math.max(end, b);
    }
    best = Math.max(best, sum);
  }
  return clamp(best);
}

// Относительная видимая площадь, без зависимости от сетки, камеры и позы клиентки.
function skirtShare(s) {
  const a = CFG.area;
  const bodice = a.bodice - a.neck * s.neckDepth;
  const skirt = (a.mini + a.length * s.len) * (1 + a.flare * s.full * (1 - a.tail * s.flareAt));
  return skirt / (bodice + skirt);
}

// Числа первого выпуска для чтения уже начатого свободного заказа. Его сид
// задавал и перебор сочетаний, и выбор недостающего в альбоме слова.
// Новые письма и оценка любого платья всегда используют текущие таблицы.
const oldMood = {
  base: [16, -10, 4],
  cut: { len: [-10, 36, 44], full: [-35, 42, 4], flareAt: [32, 6, 0],
    neckDepth: [40, 0, -14], sleeve: [-36, 2, 66], puff: [-31, 16, 12], drop: [54, 0, -16],
    tiers: [-24, 44, 3], over: [0, 35, 10] },
  zones: { tender: [-1, -.28], daring: [.27, 1], modest: [-.09, .12], lavish: [.38, 1],
    summery: [-1, -.26], cozy: [.24, 1] },
  items: {
    satin_rose: [-16, 10, -3], cotton_meadow: [-14, -21, -16], chiffon_blush: [-22, 1, -22],
    satin_ivory: [-18, 12, -2], cotton_dots: [17, -17, -14], velvet_wine: [21, 14, 22],
    satin_emerald: [8, 12, 1], chiffon_sky: [-17, 1, -21], cotton_citrus: [-6, -19, -17],
    satin_midnight: [16, 13, 6], velvet_plum: [18, 16, 22], brocade_gold: [12, 22, 18],
    sequin_champagne: [15, 21, 3], sequin_night: [22, 22, 5], chiffon_peony: [-21, 5, -20],
    satin_crane: [8, 15, 2], velvet_stars: [16, 19, 21], sequin_fan: [-6, 21, 4],
    lace_scallop: [-12, 8, -3], ribbon_satin: [-3, 7, 0], ruffle_self: [-6, 10, 3],
    lace_flora: [-16, 13, -4], pearls: [-3, 12, 1], braid_gold: [6, 16, 4],
    feather_soft: [-4, 16, 19], garland_pearl: [-6, 19, 3], applique_rose: [-18, 20, -2],
    bow_silk: [-6, 6, 0], rose_silk: [-13, 7, -3], gem_drop: [8, 11, 2],
    bow_long: [-6, 11, 1], pearl_cluster: [-5, 12, 2], peony: [-14, 10, -3],
    butterfly: [-8, 6, -6], brooch_star: [9, 16, 4],
  },
};

// Характер в сотых долях. Нуль каждой ручки — середина диапазона.
const controls = Object.keys(CFG.mood.cut);
function shapeMood(s, previous) {
  const { base, cut } = previous ? oldMood : CFG.mood;
  const m = [...base];
  m[0] += CFG.mood.neck[s.neck];
  if (!previous) {
    const bare = clamp(1 - s.sleeve / CFG.shape.sleeve);
    m[0] += CFG.mood.bare * bare;
    m[2] -= CFG.mood.breeze * bare;
    m[1] += CFG.mood.gather * clamp((s.puff - CFG.mood.puffStart) / (1 - CFG.mood.puffStart)) ** 2;
  }
  for (const key of controls) {
    const values = cut[key];
    // Первый ярус должен сдвинуть ленту даже на самом коротком платье.
    if (!previous && key === 'tiers' && s.tiers === 1) m[1] += CFG.mood.firstTier;
    const v = (key === 'tiers' ? s.tiers / 3 : s[key]) - .5;
    for (let i = 0; i < 3; i++) m[i] += v * values[i];
  }
  return m;
}

const axisIndex = { bold: 0, rich: 1, warm: 2 };
// Стрелки в лотке сравнивают предметы до выбора цвета или длины ленты.
export function lean(id, axis) {
  const n = ITEM_MOODS[id]?.[axisIndex[axis]] ?? 0;
  return clamp(n / CFG.mood.arrow, -1, 1);
}

export function mood(dress) {
  return inspect(dress, true).mood;
}

export function traits(dress, order) {
  return inspect(dress, false, false, order);
}

const axisValue = x => Math.round(clamp(x, -100, 100)) / 100 || 0;
function rawAxis(raw, plain, i) {
  if (i === 0) return clamp(raw[0], plain[0] - CFG.mood.accent, plain[0] + CFG.mood.accent);
  if (i === 1) return Math.min(raw[1], plain[1] + CFG.mood.detail);
  return raw[2];
}
function scaleMood(raw, plain, previous = false) {
  const bold = previous ? raw[0] : rawAxis(raw, plain, 0);
  const rich = previous ? raw[1] : rawAxis(raw, plain, 1);
  return { bold: axisValue(bold), rich: axisValue(rich), warm: axisValue(raw[2]) };
}

// В переборе сохраняем сотые до округления, пропускаем гармонию, фактуры и шов.
function inspect(dress, quick, previous = false, order, fractions) {
  const { shape: s, fabric, decor, trims } = dress;
  const tags = {}, hue = {}, runs = new Map(), floral = new Map();
  const share = skirtShare(s), skirt = items.get(fabric.skirt), bodice = items.get(fabric.bodice);
  const main = share >= .5 ? skirt : bodice, base = colors.get(main.color);
  const sleeves = hasSleeve(s);
  const sleeveArea = sleeves ? CFG.area.sleeve * s.sleeve : 0;
  const areaSum = 1 + sleeveArea + CFG.area.over * s.over;
  const profiles = previous ? oldMood.items : ITEM_MOODS;
  const m = shapeMood(s, previous);
  let balance = 0, weight = 0, texture = 0, density = 0, flowers = 0;

  function add(item, score, area, color = item.color, amount = area / areaSum) {
    const profile = profiles[item.id] || ITEM_MOODS[item.id];
    for (let i = 0; i < 3; i++) m[i] += profile[i] * amount;
    for (const tag of item.tags) tags[tag] = Math.max(tags[tag] || 0, score);
    if (item.hue) hue[item.hue] = Math.max(hue[item.hue] || 0, score);
    if (fractions && item.family) {
      // Половины основной площади достаточно. Рукав и второй слой — только часть пути.
      for (const tag of item.tags) fractions[tag] = Math.max(fractions[tag] || 0, area * 2);
      if (item.hue) fractions[item.hue] = Math.max(fractions[item.hue] || 0, area * 2);
    }
    if (quick && item.family) return;
    if (item.family && item.family !== main.family) {
      const shine = main.tags.includes('shine') !== item.tags.includes('shine');
      const bend = Math.abs(FAMILIES[main.family].bend - FAMILIES[item.family].bend);
      texture = Math.max(texture, (shine ? 1 : clamp(bend / CFG.palette.texture)) * clamp(area / CFG.area.accent));
    }
    if (color == null) return;
    const c = colors.get(color) || oklch(color);
    // Ткань оценивается по словарю художника. Отдельно окрашенная отделка даёт только половину.
    if (!item.family) {
      const p = CFG.palette;
      // Тёмная или насыщенно-красная отделка смелее, светлая нежнее.
      m[0] += CFG.mood.tint * amount * clamp((.65 - c.L + c.a) * 2, -1, 1);
      if (c.L <= p.dark) tags.dark = Math.max(tags.dark || 0, .5);
      if (c.L >= p.light) tags.light = Math.max(tags.light || 0, .5);
      if (c.C >= p.neutral) {
        for (const [id, lo, hi] of p.hues) {
          if (c.h >= lo && c.h <= hi) hue[id] = Math.max(hue[id] || 0, .5);
        }
      }
    }
    if (!quick && item !== main) {
      balance += harmony(base, c) * area;
      weight += area;
    }
  }

  const focus = previous ? share : .5 + CFG.mood.face * (share - .5);
  add(skirt, share >= .5 ? 1 : .5, share, skirt.color, focus / areaSum);
  add(bodice, share < .5 ? 1 : .5, 1 - share, bodice.color, (1 - focus) / areaSum);
  if (!previous && (skirt.family === 'velvet' || bodice.family === 'velvet')) {
    m[1] += CFG.mood.velvet * Math.abs(profiles[skirt.id][1] - profiles[bodice.id][1]) / areaSum;
  }
  // Повторяющийся принт на лифе виден как несколько цветов. Можно оставить «Луг»
  // у лица и надеть шифоновую юбку, сохранив сразу обе просьбы Айрис.
  if (!previous && bodice.map && bodice.tags.includes('flowers')) tags.flowers = 1;
  if (sleeves) add(items.get(fabric.sleeve), .5, sleeveArea);
  // Материнский отрез на распашной юбке виден по всей длине, даже с другой нижней юбкой.
  if (s.over) add(items.get(fabric.over), order?.cloth?.fabric === fabric.over ? 1 : .5, CFG.area.over);
  const plain = [m[0], m[1]];
  for (const d of decor) {
    const item = items.get(d.kind);
    if (!item || (d.part === 'over' && !s.over) || (!sleeves && (d.part === 'sleeveL' || d.part === 'sleeveR'))) continue;
    const size = d.scale ?? 1;
    add(item, .5, CFG.area.pin * size, item.tint ? d.color : item.color, clamp(size, 0, 1.5));
    density += size;
    if (item.tags.includes('flowers')) flowers++;
  }
  for (const t of trims) {
    const item = items.get(t.kind), path = t.path;
    if (!item || (path === 'over' && !s.over) || (!sleeves && (path === 'cuffL' || path === 'cuffR')) ||
        (path.startsWith('tier') && Number(path.slice(4)) >= s.tiers)) continue; // Край последнего яруса — hem.
    // У распашного края и середины лифа есть концы. На кольце жест может уйти за t = 1.
    const open = path === 'center' || path === 'over';
    const from = open ? clamp(t.t0) : t.t0, to = open ? clamp(t.t1) : t.t1;
    const width = clamp(Math.abs(to - from));
    if (!width) continue;
    add(item, .5, CFG.area.trim * width, t.color ?? item.color, width);
    density += width;
    if (item.tags.includes('lace')) addRun(runs, path, Math.min(from, to), width);
    if (item.tags.includes('flowers')) addRun(floral, path, Math.min(from, to), width);
  }
  const mood = scaleMood(m, plain, previous);
  const lace = coverage(runs), petals = coverage(floral);
  if (fractions) {
    fractions.lace = lace / CFG.lace;
    fractions.flowers = Math.max(fractions.flowers || 0, flowers / CFG.flowers, petals / CFG.lace);
  }
  if (flowers >= CFG.flowers || petals >= CFG.lace - 1e-12) tags.flowers = 1;
  if (tags.bow) tags.bow = 1;
  if (tags.pearls) tags.pearls = 1;
  tags.lace = lace >= CFG.lace - 1e-12 ? 1 : lace > 0 ? .5 : 0;

  if (quick) return { tags, hue, flowers, lace, mood, raw: m, plain };
  const p = CFG.palette;
  const color = weight > 0 ? balance / weight : p.mono;
  const ornaments = clamp(density / p.min) * clamp((p.max - density) / (p.max - p.ideal));
  // Тригонометрия в браузере и Node различается в последних битах. Округляем до начисления.
  const style = color * p.color + texture * p.fabric + ornaments * p.decor;
  const motif = bodice.map && dress.motif && Math.hypot(...dress.motif) <= CFG.motif.radius ? CFG.motif.bonus : 0;
  const wow = Math.round(clamp(style + stitching(dress, base) + motif) * 1e6) / 1e6;
  return { tags, hue, lace, flowers, skirtShare: share, wow, mood };
}

function grade(id, shape, t) {
  if (id === 'open') return shape.sleeve <= CFG.bare || shape.drop >= CFG.drop ? 1 : shape.sleeve < CFG.strap ? .5 : 0;
  if (Object.hasOwn(CFG.cuts, id)) {
    const [key, full, half] = CFG.cuts[id], v = shape[key];
    return full > half ? (v >= full ? 1 : v >= half ? .5 : 0) : (v <= full ? 1 : v <= half ? .5 : 0);
  }
  return Object.hasOwn(WISHES, id) ? Math.max(t.tags[id] || 0, t.hue[id] || 0) : 0;
}

// .594 даёт q = .2999999999999999. Убираем только машинную погрешность у порога.
const atBoundary = (x, edge) => Math.abs(x - edge) <= 4 * Number.EPSILON ? edge : x;

// На ходе, в реплике клиентки и на итоговой карточке слово означает одно и то же.
export function handsGrade(kind, acc) {
  const [lo, hi] = CFG.hand[kind];
  const [almost, even] = CFG.words;
  const q = atBoundary(atBoundary(clamp((acc - lo) / (hi - lo)), almost), even);
  const word = q >= even ? 2 : q >= almost ? 1 : 0;
  return { q, word };
}

// У примерочной и заказа одна и та же золотая зона, включая допуск на полбалла.
function fitMood(m, wish, zone) {
  const at = m[wish.axis], [lo, hi] = zone || wish.zone;
  const gap = Math.max(lo - at, at - hi);
  return { got: gap <= 0 ? 1 : gap <= CFG.mood.near + 1e-12 ? .5 : 0, at };
}

// Медаль открывается на той же границе, что и галочка. Между границами
// используем исходное значение ручки или оси до округления до сотых.
export function hunch(dress, order) {
  const fractions = {};
  const t = inspect(dress, true, false, order, fractions), s = dress.shape, heat = CFG.turns.heat;
  return order.wishes.map(id => {
    const w = WISHES[id], got = scoreWish(id, s, t);
    if (got === 1) return 1;
    let gap;
    if (w.axis) {
      const value = rawAxis(t.raw, t.plain, axisIndex[w.axis]) / 100;
      gap = Math.max(w.zone[0] - value, value - w.zone[1]) - .005;
    } else if (CFG.cuts[id]) {
      const [key, edge] = CFG.cuts[id];
      gap = Math.abs(s[key] - edge);
    } else if (id === 'open') gap = Math.min(s.sleeve - CFG.bare, CFG.drop - s.drop);
    else return Math.min(1 - Number.EPSILON, fractions[id] ?? got);
    return heat / (heat + Math.max(1e-10, gap));
  });
}

// Один жест, одно изменение. Считаем только видимые вещи и не снимаем уже полученных галочек.
const guideSteps = ['fabric', 'shape', 'decor'];
const handles = { hem: 'len', side: 'full', sleeve: 'sleeve', neck: 'neckDepth' };
const targets = { short: .25, floor: .85, train: 1, full: 1, slim: .15, sleeves: .55, open: 0 };
const staples = { flowers: 'rose_silk', pearls: 'pearls', lace: 'lace_scallop', bow: 'bow_silk' };
const ornaments = [...TRIMS, ...DECOR];
function scoreWish(id, shape, t) {
  const w = WISHES[id];
  return w.axis ? fitMood(t.mood, w).got : grade(id, shape, t);
}

function pull(d, handle, value, order) {
  const patch = fitYard(d, order, { [handles[handle]]: value });
  return { ...d, shape: { ...d.shape, ...patch } };
}

// Добавляется целая лента на свободный край или одно украшение обычного размера.
// В худшем оттенке из палитры совет тоже должен сработать. Раскладка лент не нужна.
function embellished(t, item, style) {
  const tags = { ...t.tags }, raw = t.raw.slice(), delta = ITEM_MOODS[item.id];
  for (let i = 0; i < 3; i++) raw[i] += delta[i];
  if (item.tint || item.color) raw[0] += style?.id === 'tender' ? CFG.mood.tint : -CFG.mood.tint;
  let flowers = t.flowers;
  for (const tag of item.tags) {
    if (tag === 'flowers' && !item.width && ++flowers < CFG.flowers) tags.flowers = Math.max(.5, tags.flowers || 0);
    else if (staples[tag]) tags[tag] = 1;
  }
  return { ...t, tags, flowers, raw, mood: scaleMood(raw, t.plain) };
}

export function advice(dress, order, id, step, open) {
  const result = { now: [], part: 'all', side: null, later: null };
  const wish = WISHES[id], hint = HOW[id], start = guideSteps.indexOf(step);
  if (!hint || start < 0 || !order.wishes.includes(id)) return result;
  if (order.turn === 'guess' && !dress?.guess?.hit.includes(id) && !dress?.guess?.told.includes(id)) return result;
  const d = dress || startDress(order), before = inspect(d, true, false, order), { axis, zone } = wish;
  const mixed = dress && parts.some(k => d.fabric[k] !== d.fabric.skirt);
  const original = order.old?.fabric;
  const replaced = original && parts.find(k => k !== 'over' && original[k] !== d.fabric[k]);
  const fitsCloth = test => !order.cloth || metres(test.shape, test.fabric, order.cloth.fabric) <= order.cloth.metres;
  const old = dress ? scoreWish(id, d.shape, before) : 0;
  if (old === 1) return result;
  const at = before.mood[axis], dir = !axis ? 0 : at < zone[0] ? 1 : at > zone[1] ? -1 : 0;
  if (id === 'modest' && dir) result.side = dir > 0 ? 'lo' : 'hi';

  const keep = [], required = [], pending = [], finish = [];
  let style;
  for (const w of order.wishes) {
    const got = scoreWish(w, d.shape, before);
    if (dress && w !== id && got) keep.push([w, got]);
    if (WISHES[w].axis) style = { ...WISHES[w], id: w };
    if (materialWishes.has(w)) required.push(w);
    if (got < 1 && HOW[w].handle) pending.push(w);
    if (got < 1 && staples[w]) finish.push(w);
  }
  const safe = (test, t) => keep.every(([w, min]) => scoreWish(w, test.shape, t) >= min);
  const choices = [];

  // Пышность может закрыть «скромно» сейчас, но не оставить места для обещанного банта.
  // Проверяем и промежуточные состояния, пока остальные пожелания исполняются по очереди.
  function forecast(test, t, where) {
    let prev = fitMood(t.mood, style).got;
    if (where !== 'decor') for (const w of pending) {
      if (w === id) continue;
      test = pull(test, HOW[w].handle, targets[w], order);
      t = inspect(test, true, false, order);
      const n = fitMood(t.mood, style).got;
      if (n < prev) return -1;
      prev = n;
    }
    for (const w of finish) {
      const item = items.get(staples[w]);
      for (let k = 0; k < CFG.flowers && grade(w, test.shape, t) < 1; k++) {
        t = embellished(t, item, style);
        const n = fitMood(t.mood, style).got;
        if (n < prev) return -1;
        prev = n;
      }
    }
    return prev;
  }

  function offer(key, part, trial, where, t = inspect(trial, true, false, order)) {
    if (!fitsCloth(trial) || !safe(trial, t)) return;
    const got = scoreWish(id, trial.shape, t);
    let move = 0, end = got;
    if (axis) {
      const next = t.mood[axis];
      move = dir * (next - at);
      if (dress && (move + 1e-12 < CFG.mood.notice || (dir > 0 ? next > zone[1] : next < zone[0]))) return;
      if (!dress && ITEM_MOODS[key] && lean(key, axis) * dir <= 0) return;
      if (where === 'fabric' && required.some(w => grade(w, trial.shape, t) < 1)) return;
      if (where === 'fabric' && order.cloth && d.fabric.skirt === order.cloth.fabric && trial.fabric.skirt !== order.cloth.fabric) return;
      end = forecast(trial, t, where);
      if (end < 0) return;
    } else {
      if (got <= old) return;
      if (style && where !== 'decor') {
        end = forecast(trial, t, where);
        if (end < 0 && (id === 'flowers' || where === 'shape' && pending.length > 1)) return;
      }
    }
    choices.push({ key, part, got, move, end });
  }

  for (let i = start; i < guideSteps.length; i++) {
    const where = guideSteps[i];
    if (!hint.steps.includes(where) || order.steps && !order.steps.includes(where)) continue;
    if (axis && where !== 'decor' && dress && finish.length && forecast(d, before, where) === 1) continue;
    if (where === 'fabric') {
      for (const f of FABRICS) {
        if (!stocked(order, 'fabric', f.id)) continue;
        if (!open.has(f.id) && order.cloth?.fabric !== f.id && original?.skirt !== f.id) continue;
        if (!axis && !(hint.tag ? f.tags.includes(hint.tag) : f.hue === hint.hue)) continue;
        if (!axis && !matchingFabric(required, [f])) continue;
        if (original && id === 'modest' && (f.family === 'brocade' || f.family === 'sequin')) continue;
        const options = original ? (replaced ? [replaced] : ['skirt', 'bodice', 'sleeve']) :
          !dress || order.shelf?.fabric ? ['all'] : ['all', 'skirt', 'bodice', 'sleeve'];
        for (const part of options) {
          if (part !== 'all' && d.fabric[part] === f.id) continue;
          if (part === 'sleeve' && !hasSleeve(d.shape)) continue;
          const fabric = swap(d, order, part, f.id);
          offer(f.id, part, { ...d, fabric }, where);
        }
      }
    } else if (where === 'shape') {
      for (const handle of Object.keys(handles)) {
        if (!axis && hint.handle !== handle) continue;
        if (axis && pending.some(w => HOW[w].handle === handle)) continue;
        for (const v of axis ? [0, 1] : [targets[id]]) offer(handle, 'all', pull(d, handle, v, order), where);
      }
    } else {
      for (const item of ornaments) {
        if (!stocked(order, 'decor', item.id)) continue;
        if (!open.has(item.id) || !axis && !item.tags.includes(hint.tag)) continue;
        let t = embellished(before, item, style);
        if (id === 'flowers' && !before.flowers && !item.width) {
          if (!safe(d, t)) continue;
          t = embellished(t, item, style);
        }
        offer(item.id, 'all', d, where, t);
      }
    }
    if (!choices.length) continue;
    if (where !== step) result.later = where;
    else {
      // Когда на платье уже разные ткани, для целой галочки меняем одну деталь.
      const whole = a => mixed && a.got === 1 && a.part === 'all' ? 1 : 0;
      choices.sort((a, b) => b.got - a.got || whole(a) - whole(b) || b.end - a.end || b.move - a.move);
      result.part = choices[0].part;
      result.now = [...new Set(choices.filter(x => x.part === result.part).map(x => x.key))];
    }
    break;
  }
  return result;
}

export function evaluate(dress, order) {
  const t = traits(dress, order);
  const wishes = order.wishes.map(id => {
    const wish = WISHES[id];
    if (!wish?.axis) return { id, got: grade(id, dress.shape, t) };
    return { id, ...fitMood(t.mood, wish) };
  });
  const wish = wishes.reduce((s, w) => s + w.got, 0) / (wishes.length || 1);
  const cut = handsGrade('cut', dress.craft.cut), seam = handsGrade('seam', dress.craft.seam);
  const w = CFG.weights;
  const score = w.wish * wish + w.cut * cut.q + w.seam * seam.q;
  const total = atBoundary(score, Math.round(12 * score) / 12); // Границы округления между половинами сердца.
  const hearts = Math.round(6 * total) / 2;
  const craft = (clamp(dress.craft.cut) + clamp(dress.craft.seam)) / 2;
  const stars = craft >= CFG.stars[1] ? 3 : craft >= CFG.stars[0] ? 2 : 1;
  const wow = t.wow;
  // Рельеф лифа и бок юбки — два шва под иглой. Сложность определяет тот же модуль, что и ход иглы.
  const hard = part => FEEL?.hand?.[items.get(dress.fabric[part]).family]?.hard ?? 0;
  const difficulty = seam.word === 2 ? hard('bodice') * (1 - t.skirtShare) + hard('skirt') * t.skirtShare : 0;
  const coins = Math.round(order.coins * hearts + CFG.tips * craft + CFG.hardTip * difficulty + CFG.wowBonus * wow);
  const result = { wishes, wish, cut, seam, total, hearts, craft, stars, wow, coins };
  if (order.technique && dress.craft.technique === order.technique) {
    result.technique = { id: order.technique, coins: CFG.techniqueBonus };
    result.coins += result.technique.coins;
  }
  if (order.turn) {
    const id = order.turn;
    const cloth = id === 'last' && yard(dress, order);
    const good = id === 'guess' ? order.wishes.filter(w => dress.guess?.hit.includes(w) && !dress.guess.told.includes(w)).length >= 2 :
      wish === 1 && (id === 'old' || cloth.used <= cloth.have && cloth.left < CFG.turns.close);
    const bonus = good ? CFG.turns.tips[id] : 0;
    result.turn = { id, good, coins: bonus };
    result.coins += bonus;
  }
  return result;
}

// Сезон — каждые четыре сданных платья: три слова характера, по одному на клиентку.
export function season(save) {
  const { every, themes } = CFG.season;
  const n = Math.floor(count(save) / every), theme = themes[n % themes.length];
  const shift = Math.floor(n / 2);
  const exits = CLIENTS.map(({ id }, i) => ({ client: id, wish: theme[(i + shift) % theme.length] }));
  return { left: every - count(save) % every, exits };
}

// Свободные письма просят то, чего в платьях этого сезона ещё нет. Одно платье
// закрывает только одно слово, поэтому сперва раздаём слова с наименьшим выбором.
function seasonWishes(save, previous = false) {
  const { left, exits } = season(save);
  const sewn = CFG.season.every - left;
  const album = save.album.slice(Math.max(0, save.album.length - sewn)).map(a => inspect(a.dress, true, previous).mood);
  const slots = exits.map(exit => ({
    exit, options: album.filter(m => fitMood(m, WISHES[exit.wish], previous && oldMood.zones[exit.wish]).got === 1),
  })).sort((a, b) => a.options.length - b.options.length);
  const taken = new Map();
  function assign(slot, seen) {
    for (const card of slot.options) {
      if (seen.has(card)) continue;
      seen.add(card);
      // Занятую карточку можно отдать, если предыдущему слову найдётся замена.
      if (!taken.has(card) || assign(taken.get(card), seen)) {
        taken.set(card, slot);
        return true;
      }
    }
    return false;
  }
  const missing = slots.filter(slot => !assign(slot, new Set()));
  return missing.map(slot => slot.exit);
}

/* КОНЕЦ ЯДРА */
