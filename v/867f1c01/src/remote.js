// Единственная точка чтения баланса. Сканер оболочки ищет буквальный ключ и тип
// значения в каждом вызове. Границы включены. Невалидный ответ или ошибка одного
// запроса возвращают его же буквальное значение по умолчанию, без второго запроса.
import { CFG } from './core.js';
import { rooms } from './atelier-core.js';
import { ORDERS, FABRICS, TRIMS, DECOR } from './data.js';

const defaults = { config: { get: (_, value) => value } };
const goods = new Map([...FABRICS, ...TRIMS, ...DECOR].map(x => [x.id, x]));
const story = new Map(ORDERS.map(o => [o.id, o]));
const numbers = ORDERS.map(o => o.n);
const baseCut = { ...CFG.feel.cut }, baseSeam = { ...CFG.feel.sew };
const brocadeRate = CFG.feel.hand.brocade.sew.rate;

// Номера относятся к каталогу, включая пропущенные сценарии. Изменяем очередь,
// не переставляя каталог: id карточек, подарки и начатые письма остаются прежними.
function buildLine(order, skip, loop) {
  const full = order.length ? order : numbers;
  const kept = full.filter(n => !skip.includes(n));
  const resolve = n => ORDERS.find(o => o.n === n);
  const start = full.includes(loop) ? full.indexOf(loop) : full.findIndex(n => n > loop);
  const suffix = full.slice(Math.max(0, start)).filter(n => kept.includes(n));
  return { orders: kept.map(resolve), loop: (suffix.length ? suffix : kept).map(resolve),
    custom: !!(order.length || skip.length) };
}

export function applyRemote(sdk) {
  function read(get) {
    try { return get(sdk); } catch { return undefined; }
  }
  function numeric(get, lo, hi, valid) {
    const x = read(get);
    return valid(x) && x >= lo && x <= hi ? x : get(defaults);
  }
  const integer = (get, lo, hi) => numeric(get, lo, hi, Number.isSafeInteger);
  const decimal = (get, lo, hi) => numeric(get, lo, hi, Number.isFinite);
  function list(get) {
    const raw = read(get);
    if (typeof raw !== 'string' || raw.length > 256 || !raw.trim()) return [];
    const tokens = raw.split(',').map(s => s.trim());
    if (!tokens.every(s => /^[1-9]\d*$/.test(s) && numbers.includes(Number(s)))) return [];
    return [...new Set(tokens.map(Number))];
  }

  const order = list(pf => pf.config.get("levels_order", "")); // Порядок сюжетных номеров через запятую. Пусто — по порядку. Номера 1–50.
  const skip = list(pf => pf.config.get("skip_levels", "")); // Список исключений. Пусто — оставить все. Номера 1–50.
  const loop = integer(pf => pf.config.get("levels_loop_from", 1), 1, numbers.length); // С какого номера повторять сюжет после первого круга.

  story.get('roses').coins = integer(pf => pf.config.get("coins_per_heart", 27), 1, 200); // Сад Айрис, монет за сердце.
  story.get('encore').coins = integer(pf => pf.config.get("coins_per_heart_encore", 30), 1, 200); // Юна в саду, монет за сердце.
  story.get('premiere').coins = integer(pf => pf.config.get("coins_per_heart_premiere", 36), 1, 200); // Премьера, монет за сердце.
  story.get('moon').coins = integer(pf => pf.config.get("coins_per_heart_moon", 50), 1, 200); // Луна, монет за сердце.
  story.get('tea').coins = integer(pf => pf.config.get("coins_per_heart_tea", 58), 1, 200); // Чай, монет за сердце.
  story.get('box').coins = integer(pf => pf.config.get("coins_per_heart_box", 65), 1, 200); // Ложа, монет за сердце.
  story.get('lanterns').coins = integer(pf => pf.config.get("coins_per_heart_lanterns", 75), 1, 200); // Фонарики, монет за сердце.
  story.get('snow').coins = integer(pf => pf.config.get("coins_per_heart_snow", 85), 1, 200); // Снег, монет за сердце.
  story.get('crown').coins = integer(pf => pf.config.get("coins_per_heart_crown", 95), 1, 200); // Корона, монет за сердце.
  story.get('key').coins = integer(pf => pf.config.get("coins_per_heart_key", 96), 1, 200); // Заказ 10.
  story.get('wings').coins = integer(pf => pf.config.get("coins_per_heart_wings", 98), 1, 200); // Заказ 11.
  story.get('ivy').coins = integer(pf => pf.config.get("coins_per_heart_ivy", 98), 1, 200); // Заказ 12.
  story.get('echo').coins = integer(pf => pf.config.get("coins_per_heart_echo", 99), 1, 200); // Заказ 13.
  story.get('score').coins = integer(pf => pf.config.get("coins_per_heart_score", 100), 1, 200); // Заказ 14.
  story.get('picnic').coins = integer(pf => pf.config.get("coins_per_heart_picnic", 100), 1, 200); // Заказ 15.
  story.get('council').coins = integer(pf => pf.config.get("coins_per_heart_council", 101), 1, 200); // Заказ 16.
  story.get('coda').coins = integer(pf => pf.config.get("coins_per_heart_coda", 102), 1, 200); // Заказ 17.
  story.get('stall').coins = integer(pf => pf.config.get("coins_per_heart_stall", 103), 1, 200); // Заказ 18.
  story.get('curtain').coins = integer(pf => pf.config.get("coins_per_heart_curtain", 104), 1, 200); // Заказ 19.
  story.get('orchard').coins = integer(pf => pf.config.get("coins_per_heart_orchard", 105), 1, 200); // Заказ 20.
  story.get('fan').coins = integer(pf => pf.config.get("coins_per_heart_fan", 106), 1, 200); // Заказ 21.
  story.get('chorus').coins = integer(pf => pf.config.get("coins_per_heart_chorus", 107), 1, 200); // Заказ 22.
  story.get('audition').coins = integer(pf => pf.config.get("coins_per_heart_audition", 108), 1, 200); // Заказ 23.
  story.get('usher').coins = integer(pf => pf.config.get("coins_per_heart_usher", 109), 1, 200); // Заказ 24.
  story.get('whisper').coins = integer(pf => pf.config.get("coins_per_heart_whisper", 110), 1, 200); // Заказ 25.
  story.get('baton').coins = integer(pf => pf.config.get("coins_per_heart_baton", 111), 1, 200); // Заказ 26.
  story.get('singalong').coins = integer(pf => pf.config.get("coins_per_heart_singalong", 112), 1, 200); // Заказ 27.
  story.get('humming').coins = integer(pf => pf.config.get("coins_per_heart_humming", 113), 1, 200); // Заказ 28.
  story.get('twilight').coins = integer(pf => pf.config.get("coins_per_heart_twilight", 114), 1, 200); // Заказ 29.
  story.get('rain').coins = integer(pf => pf.config.get("coins_per_heart_rain", 115), 1, 200); // Заказ 30.
  story.get('snag').coins = integer(pf => pf.config.get("coins_per_heart_snag", 116), 1, 200); // Заказ 31.
  story.get('drops').coins = integer(pf => pf.config.get("coins_per_heart_drops", 117), 1, 200); // Заказ 32.
  story.get('tickets').coins = integer(pf => pf.config.get("coins_per_heart_tickets", 118), 1, 200); // Заказ 33.
  story.get('auction').coins = integer(pf => pf.config.get("coins_per_heart_auction", 119), 1, 200); // Заказ 34.
  story.get('bid').coins = integer(pf => pf.config.get("coins_per_heart_bid", 120), 1, 200); // Заказ 35.
  story.get('rush').coins = integer(pf => pf.config.get("coins_per_heart_rush", 121), 1, 200); // Заказ 36.
  story.get('rafters').coins = integer(pf => pf.config.get("coins_per_heart_rafters", 122), 1, 200); // Заказ 37.
  story.get('maestra').coins = integer(pf => pf.config.get("coins_per_heart_maestra", 123), 1, 200); // Заказ 38.
  story.get('garlands').coins = integer(pf => pf.config.get("coins_per_heart_garlands", 124), 1, 200); // Заказ 39.
  story.get('company').coins = integer(pf => pf.config.get("coins_per_heart_company", 125), 1, 200); // Заказ 40.
  story.get('heirloom').coins = integer(pf => pf.config.get("coins_per_heart_heirloom", 126), 1, 200); // Заказ 41.
  story.get('snowdrops').coins = integer(pf => pf.config.get("coins_per_heart_snowdrops", 127), 1, 200); // Заказ 42.
  story.get('duet').coins = integer(pf => pf.config.get("coins_per_heart_duet", 128), 1, 200); // Заказ 43.
  story.get('layout').coins = integer(pf => pf.config.get("coins_per_heart_layout", 129), 1, 200); // Заказ 44.
  story.get('bouquet').coins = integer(pf => pf.config.get("coins_per_heart_bouquet", 130), 1, 200); // Заказ 45.
  story.get('poster').coins = integer(pf => pf.config.get("coins_per_heart_poster", 131), 1, 200); // Заказ 46.
  story.get('overture').coins = integer(pf => pf.config.get("coins_per_heart_overture", 132), 1, 200); // Заказ 47.
  story.get('footlights').coins = integer(pf => pf.config.get("coins_per_heart_footlights", 133), 1, 200); // Заказ 48.
  story.get('ribbon').coins = integer(pf => pf.config.get("coins_per_heart_ribbon", 135), 1, 200); // Заказ 49.
  story.get('jubilee').coins = integer(pf => pf.config.get("coins_per_heart_jubilee", 145), 1, 200); // Заказ 50.
  CFG.freeCoins = integer(pf => pf.config.get("coins_per_heart_free", 90), 1, 200); // Верхняя ставка мастерской за сердце.

  CFG.tips = integer(pf => pf.config.get("hands_tip_coins", 12), 0, 100); // Чаевые за точные руки, максимум.
  CFG.hardTip = integer(pf => pf.config.get("hard_fabric_tip_coins", 3), 0, 50); // Доплата за ровный шов на трудной ткани, максимум.
  CFG.wowBonus = integer(pf => pf.config.get("wow_tip_coins", 6), 0, 100); // Доплата за красоту, максимум.
  CFG.turns.tips.old = integer(pf => pf.config.get("restyle_tip_coins", 4), 0, 100); // Чаевые за переделку.
  CFG.turns.tips.last = integer(pf => pf.config.get("cloth_tip_coins", 7), 0, 100); // Чаевые за точный расход отреза.
  CFG.turns.tips.guess = integer(pf => pf.config.get("guess_tip_coins", 6), 0, 100); // Чаевые за отгадку.
  CFG.techniqueBonus = integer(pf => pf.config.get("technique_bonus_coins", 18), 0, 100); // Доплата за приём, выполненный без помощницы.

  // После скольких сдач открыть ателье и каждую следующую комнату.
  // При нарушении порядка откатываем всю последовательность, сохраняя остальные настройки.
  const gates = [
    pf => pf.config.get("atelier_unlock_after", 5),
    pf => pf.config.get("atelier_room_3_unlock_after", 6),
    pf => pf.config.get("atelier_room_4_unlock_after", 8),
    pf => pf.config.get("atelier_room_5_unlock_after", 10),
    pf => pf.config.get("atelier_room_6_unlock_after", 15),
  ];
  const thresholds = gates.map(get => integer(get, 1, 50));
  const ordered = thresholds.every((at, i) => !i || at > thresholds[i - 1]);
  gates.forEach((get, i) => { rooms[i + 1].at = ordered ? thresholds[i] : get(defaults); });
  rooms[2].cost = integer(pf => pf.config.get("atelier_room_3_price", 75), 1, 2000); // Своя вывеска.
  rooms[3].cost = integer(pf => pf.config.get("atelier_room_4_price", 220), 1, 2000); // Светлый салон.
  rooms[4].cost = integer(pf => pf.config.get("atelier_room_5_price", 500), 1, 2000); // Парижский бутик.
  rooms[5].cost = integer(pf => pf.config.get("atelier_room_6_price", 950), 1, 2000); // Дом моды.

  const ease = decimal(pf => pf.config.get("hands_forgiveness", 1.0), 0.6, 1.6); // Общий множитель допусков реза и шва. Больше — легче.
  const blade = decimal(pf => pf.config.get("cut_tolerance_mm", 1.2), 0.6, 2.4); // Идеальный рез, отклонение от линии в мм до множителя.
  CFG.feel.grip.lane = integer(pf => pf.config.get("cut_lane_px", 24), 18, 32); // Половина ширины дорожки под палец на раскрое, px. На ней рез ровный.
  const needle = decimal(pf => pf.config.get("seam_tolerance_mm", 1.5), 0.75, 3); // Идеальный шов, отклонение в мм до множителя.
  const rate = decimal(pf => pf.config.get("sew_stitches_per_sec", 5.6), 3, 8); // Темп на изгибе, стежков в секунду. На прямой быстрее.
  CFG.hand.cut[0] = integer(pf => pf.config.get("cut_score_from_pct", 76), 20, 79) / 100; // Точность реза, с которой растёт оценка, %.
  CFG.hand.cut[1] = integer(pf => pf.config.get("cut_score_full_pct", 97), 80, 100) / 100; // Точность реза для полной оценки, %.
  CFG.hand.seam[0] = integer(pf => pf.config.get("seam_score_from_pct", 45), 15, 65) / 100; // Точность шва, с которой растёт оценка, %.
  CFG.hand.seam[1] = integer(pf => pf.config.get("seam_score_full_pct", 93), 75, 100) / 100; // Точность шва для полной оценки, %.
  CFG.words[0] = integer(pf => pf.config.get("hands_almost_pct", 30), 5, 49) / 100; // «Почти» на шкале оценки работы, %.
  CFG.words[1] = integer(pf => pf.config.get("hands_even_pct", 85), 50, 100) / 100; // «Ровно» на шкале оценки работы, %.

  CFG.lessons.mailAfter = integer(pf => pf.config.get("mail_unlock_level", 5), 1, 50) - 1; // Первое утро с двумя письмами.
  CFG.lessons.shop = integer(pf => pf.config.get("shop_unlock_level", 3), 1, 50); // Открыть ценники на полке.
  CFG.lessons.motif = integer(pf => pf.config.get("motif_unlock_level", 4), 1, 50); // Двигать рисунок под выкройкой.
  CFG.lessons.spool = integer(pf => pf.config.get("spool_unlock_level", 4), 1, 50); // Выбирать катушку для шва.
  CFG.lessons.chips = integer(pf => pf.config.get("chips_unlock_level", 4), 1, 50); // Выбирать детали, фасоны и цвета отделки.
  CFG.lessons.mood = integer(pf => pf.config.get("mood_unlock_level", 4), 1, 50); // Показывать урок характера платья.

  CFG.ads.intervalMinutes = integer(pf => pf.config.get("interstitial_interval_min", 3), 0, 60); // Интервал в минутах. Ноль отключает запросы из игры.
  CFG.ads.doubleFrom = integer(pf => pf.config.get("double_unlock_level", 2), 1, 100); // С какой сдачи предлагать ролик за монеты.
  CFG.ads.fixFrom = integer(pf => pf.config.get("fix_unlock_level", 2), 1, 100); // С какой сдачи предлагать исправление.
  CFG.ads.loanFrom = integer(pf => pf.config.get("loan_unlock_level", 3), 1, 100); // С какого заказа можно брать вещи за ролик.
  CFG.ads.multiplier = integer(pf => pf.config.get("rewarded_multiplier", 2), 2, 3); // Во сколько раз ролик увеличивает плату за платье.
  CFG.ads.limit = integer(pf => pf.config.get("loan_items_per_order", 2), 0, 2); // Сколько вещей можно взять на одно платье.

  goods.get('cotton_dots').price = integer(pf => pf.config.get("cotton_dots_price", 75), 1, 2000); // Хлопок «Горошек».
  goods.get('satin_emerald').price = integer(pf => pf.config.get("satin_emerald_price", 200), 1, 2000); // Атлас «Изумруд».
  goods.get('chiffon_sky').price = integer(pf => pf.config.get("chiffon_sky_price", 115), 1, 2000); // Шифон «Небо».
  goods.get('cotton_citrus').price = integer(pf => pf.config.get("cotton_citrus_price", 80), 1, 2000); // Хлопок «Цитрус».
  goods.get('velvet_plum').price = integer(pf => pf.config.get("velvet_plum_price", 850), 1, 2000); // Бархат «Слива».
  goods.get('sequin_champagne').price = integer(pf => pf.config.get("sequin_champagne_price", 700), 1, 2000); // Пайетки «Шампань».
  goods.get('sequin_night').price = integer(pf => pf.config.get("sequin_night_price", 600), 1, 2000); // Пайетки «Ночь».
  goods.get('chiffon_peony').price = integer(pf => pf.config.get("chiffon_peony_price", 200), 1, 2000); // Шифон «Пион».
  goods.get('satin_crane').price = integer(pf => pf.config.get("satin_crane_price", 400), 1, 2000); // Атлас «Журавли».
  goods.get('velvet_stars').price = integer(pf => pf.config.get("velvet_stars_price", 235), 1, 2000); // Бархат «Созвездия».
  goods.get('sequin_fan').price = integer(pf => pf.config.get("sequin_fan_price", 830), 1, 2000); // Пайетки «Веер».

  goods.get('ruffle_self').price = integer(pf => pf.config.get("ruffle_self_price", 90), 1, 2000); // Оборка.
  goods.get('lace_flora').price = integer(pf => pf.config.get("lace_flora_price", 100), 1, 2000); // Кружево «Флора».
  goods.get('braid_gold').price = integer(pf => pf.config.get("braid_gold_price", 190), 1, 2000); // Золотая тесьма.
  goods.get('feather_soft').price = integer(pf => pf.config.get("feather_soft_price", 245), 1, 2000); // Пух марабу.
  goods.get('garland_pearl').price = integer(pf => pf.config.get("garland_pearl_price", 130), 1, 2000); // Жемчужные гирлянды.
  goods.get('applique_rose').price = integer(pf => pf.config.get("applique_rose_price", 490), 1, 2000); // Аппликация «Розарий».

  goods.get('bow_long').price = integer(pf => pf.config.get("bow_long_price", 160), 1, 2000); // Бант с лентами.
  goods.get('pearl_cluster').price = integer(pf => pf.config.get("pearl_cluster_price", 60), 1, 2000); // Гроздь жемчуга.
  goods.get('peony').price = integer(pf => pf.config.get("peony_price", 1020), 1, 2000); // Пион.
  goods.get('butterfly').price = integer(pf => pf.config.get("butterfly_price", 410), 1, 2000); // Бабочка.
  goods.get('brooch_star').price = integer(pf => pf.config.get("brooch_star_price", 880), 1, 2000); // Брошь-звезда.

  CFG.line = buildLine(order, skip, loop);
  // С тем же коэффициентом меняем зону частичного попадания и порог серии.
  // Верхний предел — физический упор инструмента. У парчи сохраняем более медленный ход.
  const { cut, sew, hand } = CFG.feel;
  const c = ease * (blade / (1000 * baseCut.good)), s = ease * (needle / (1000 * baseSeam.good));
  cut.good = baseCut.good * c;
  cut.bad = Math.min(cut.offMax, baseCut.bad * c);
  sew.good = baseSeam.good * s;
  sew.bad = Math.min(sew.offMax, baseSeam.bad * s);
  sew.even = baseSeam.even * s;
  sew.rate = rate;
  hand.brocade.sew.rate = brocadeRate * (rate / baseSeam.rate);
}

// Обычная ссылка без моста оставляет прежнюю свободную мастерскую.
// В релизе даже при отсутствии ответа оболочки работает стандартный круг.
const bridge = globalThis.pfSdk || globalThis.window?.pfSdk;
if (bridge || (typeof __STORE__ !== 'undefined' && __STORE__)) applyRemote(bridge || defaults);
