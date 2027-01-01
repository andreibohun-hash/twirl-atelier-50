// gazette.js — «Вечерний Подол»: первая полоса наутро после выхода. Чистые данные и выбор, без DOM и three.
// Газета пишет только о том, что игрок правда сделал: платье, руки, прошлые заказы. Неудача смешная, а не обидная.
import { CAMPAIGN_HEADS } from './campaign.js';
import { FABRICS, FAMILIES, TRIMS, DECOR, CLIENTS, byId, ORDERS } from './data.js';

export const PAPER = { ru: 'Вечерний Подол', en: 'The Evening Hem' };

/** Заголовок и подзаголовок по итогу: top — от 2,5 сердечка, fine — от 1,5, odd — ниже. {name} — имя клиентки в именительном.
 *  Письмо заказа иногда приносит другая клиентка (GUESTS в data.js): её полоса — 'заказ:клиентка'. */
export const HEADLINES = {
  ...CAMPAIGN_HEADS,
  roses: {
    top:  [{ ru: 'Цветочница перетанцевала оркестр', en: 'Florist Outdances the Band' }, { ru: 'Музыканты сдались на девятом вальсе. Айрис просила десятый.', en: 'The band gave up at waltz nine. Iris asked for ten.' }],
    fine: [{ ru: 'В саду появилась новая роза', en: 'A New Rose in the Garden' }, { ru: 'Садовник клянётся, что не сажал.', en: 'The gardener swears he never planted it.' }],
    odd:  [{ ru: 'Садовник обознался', en: 'Gardener Waters the Wrong Rose' }, { ru: 'Полил гостью. Гостья не обиделась.', en: 'It was a guest. She did not mind.' }],
  },
  encore: {
    top:  [{ ru: 'Сад вызвал Юну на бис', en: 'Garden Calls Yuna Back for More' }, { ru: 'На бис остались даже соловьи.', en: 'Even the nightingales stayed for more.' }],
    fine: [{ ru: 'В саду снова щёлкают камеры', en: 'Cameras Click in the Garden Again' }, { ru: 'Юна нашла свой лучший ракурс.', en: 'Yuna found her best angle.' }],
    odd:  [{ ru: 'Юна переиграла садового фотографа', en: 'Yuna Outplays the Garden Photographer' }, { ru: 'На каждом снимке новая поза.', en: 'A new pose in every picture.' }],
  },
  tea: {
    top:  [{ ru: 'Скрипачка сбежала с репетиции', en: 'Violinist Skips Rehearsal' }, { ru: 'Дирижёр нашёл Юну на траве, в третьем танце подряд.', en: 'The conductor found Yuna on the lawn, on her third dance.' }],
    fine: [{ ru: 'Чай остыл, никто не заметил', en: 'Tea Goes Cold, Nobody Notices' }, { ru: 'Все смотрели на Юну. Она — в чашку.', en: 'Everyone was watching Yuna. Yuna was watching her cup.' }],
    odd:  [{ ru: 'Чаепитие с приключениями', en: 'A Tea Party to Remember' }, { ru: 'Юна сказала, что так и задумано. Ей поверили.', en: 'Yuna says it was meant to look like that. We believe her.' }],
  },
  'tea:iris': {
    top:  [{ ru: 'Цветочница сбежала с рынка', en: 'Florist Skips Market Day' }, { ru: 'Айрис нашли на траве, в третьем танце подряд.', en: 'Iris was found on the lawn, on her third dance.' }],
    fine: [{ ru: 'Чай остыл, никто не заметил', en: 'Tea Goes Cold, Nobody Notices' }, { ru: 'Все смотрели на Айрис. Она — на пчёл.', en: 'Everyone was watching Iris. Iris was watching the bees.' }],
    odd:  [{ ru: 'Чаепитие с приключениями', en: 'A Tea Party to Remember' }, { ru: 'Айрис сказала, что так и задумано. Ей поверили.', en: 'Iris says it was meant to look like that. We believe her.' }],
  },
  premiere: {
    top:  [{ ru: 'Опера забыла смотреть на сцену', en: 'Opera Forgets the Stage' }, { ru: 'Прима вошла в зал. Увертюру начали заново.', en: 'The prima walked in. They had to restart the overture.' }],
    fine: [{ ru: 'Амара вошла. Зал встал', en: 'Amara Arrives, House Rises' }, { ru: 'Половина просто искала свои места.', en: 'Half of them were just looking for their seats.' }],
    odd:  [{ ru: 'Премьера выдержала и это платье', en: 'Premiere Survives the Dress' }, { ru: 'Прима зовёт это авангардом. Критики записывают.', en: 'The prima calls it avant-garde. The critics are taking notes.' }],
  },
  moon: {
    top:  [{ ru: 'Луна села. Айрис — нет', en: 'The Moon Set. Iris Did Not' }, { ru: 'Последний танец продлили до завтрака.', en: 'The last dance was extended until breakfast.' }],
    fine: [{ ru: 'Бал кружился вокруг одной юбки', en: 'Ball Revolves Around One Skirt' }, { ru: 'Танцевать с цветочницей записывались в очередь.', en: 'Guests lined up to dance with the florist.' }],
    odd:  [{ ru: 'Бал обошёлся без жертв', en: 'Ball Ends Without Casualties' }, { ru: 'Подол наступил на троих. Все трое извинились.', en: 'The hem stepped on three guests. All three apologized.' }],
  },
  'moon:yuna': {
    top:  [{ ru: 'Луна села. Юна — нет', en: 'The Moon Set. Yuna Did Not' }, { ru: 'Оркестр ушёл спать. Она доиграла одна.', en: 'The band went to bed. She played on alone.' }],
    fine: [{ ru: 'Бал кружился вокруг одной юбки', en: 'Ball Revolves Around One Skirt' }, { ru: 'Танцевать со скрипачкой записывались в очередь.', en: 'Guests lined up to dance with the violinist.' }],
    odd:  [{ ru: 'Бал обошёлся без жертв', en: 'Ball Ends Without Casualties' }, { ru: 'Подол наступил на троих. Все трое извинились.', en: 'The hem stepped on three guests. All three apologized.' }],
  },
  box: {
    top:  [{ ru: 'Кто эта дама в третьей ложе?', en: 'Who Is the Lady in Box Three?' }, { ru: 'Айрис, цветочница. Все букеты в тот вечер унесли к ней.', en: 'Iris, the florist. Every bouquet that night went to her.' }],
    fine: [{ ru: 'Все бинокли — на третью ложу', en: 'All Glasses on Box Three' }, { ru: 'Прима кивнула цветочнице со сцены. Лично.', en: 'The prima nodded to the florist from the stage.' }],
    odd:  [{ ru: 'В третьей ложе попросили погасить свет', en: 'Box Three Asks for Less Light' }, { ru: 'Айрис говорит, в темноте цветы пахнут сильнее.', en: 'Iris says flowers smell stronger in the dark.' }],
  },
  'box:yuna': {
    top:  [{ ru: 'Кто эта дама в третьей ложе?', en: 'Who Is the Lady in Box Three?' }, { ru: 'Юна из оркестра. Впервые слушала, а не играла.', en: 'Yuna, from the orchestra. For once she listened.' }],
    fine: [{ ru: 'Все бинокли — на третью ложу', en: 'All Glasses on Box Three' }, { ru: 'Прима кивнула скрипачке со сцены. Лично.', en: 'The prima nodded to the violinist from the stage.' }],
    odd:  [{ ru: 'В третьей ложе попросили погасить свет', en: 'Box Three Asks for Less Light' }, { ru: 'Юна говорит, в темноте лучше слышно.', en: 'Yuna says you hear better in the dark.' }],
  },
  lanterns: {
    top:  [{ ru: 'Озеро подало жалобу', en: 'Lake Files a Complaint' }, { ru: '«Этот синий был занят», — пишет оно.', en: '“That blue was taken,” it writes.' }],
    fine: [{ ru: 'Шептались до последнего фонаря', en: 'Whispers Until the Last Lantern' }, { ru: 'Амара довольна: за этим и шла.', en: 'Amara is pleased. That was the plan.' }],
    odd:  [{ ru: 'Фонари погасили пораньше', en: 'Lanterns Put Out Early' }, { ru: 'Прима спросила имя портного. С улыбкой. Нам страшно.', en: 'The prima asked for the tailor’s name. Smiling. We are scared.' }],
  },
  'lanterns:yuna': {
    top:  [{ ru: 'Озеро подало жалобу', en: 'Lake Files a Complaint' }, { ru: '«Этот синий был занят», — пишет оно.', en: '“That blue was taken,” it writes.' }],
    fine: [{ ru: 'Шептались до последнего фонаря', en: 'Whispers Until the Last Lantern' }, { ru: 'Юна записала шёпот нотами. Вышел вальс.', en: 'Yuna wrote the whispers down. They made a waltz.' }],
    odd:  [{ ru: 'Фонари погасили пораньше', en: 'Lanterns Put Out Early' }, { ru: 'Юна говорит, так даже лучше: слышно озеро.', en: 'Yuna says it’s better this way: you can hear the lake.' }],
  },
  snow: {
    top:  [{ ru: 'Первый снег сыграл соло', en: 'First Snow Plays a Solo' }, { ru: 'Юна вышла одна. Вышла — и не убежала.', en: 'Yuna stepped out alone. And did not run.' }],
    fine: [{ ru: 'Скрипка согрела зимний дворец', en: 'Violin Warms the Winter Palace' }, { ru: 'Гардероб остался без работы.', en: 'The cloakroom had nothing to do.' }],
    odd:  [{ ru: 'Соло прозвучало в чужом пальто', en: 'Solo Performed in a Borrowed Coat' }, { ru: 'Зал всё равно плакал. Пальто тоже.', en: 'The hall wept anyway. So did the coat.' }],
  },
  'snow:amara': {
    top:  [{ ru: 'Прима растопила первый снег', en: 'Prima Melts the First Snow' }, { ru: 'Взяла одну ноту. С крыш закапало.', en: 'She held one note. The roofs began to drip.' }],
    fine: [{ ru: 'Амара согрела зимний дворец', en: 'Amara Warms the Winter Palace' }, { ru: 'Гардероб остался без работы.', en: 'The cloakroom had nothing to do.' }],
    odd:  [{ ru: 'Ария прозвучала в чужом пальто', en: 'Aria Performed in a Borrowed Coat' }, { ru: 'Зал всё равно плакал. Пальто тоже.', en: 'The hall wept anyway. So did the coat.' }],
  },
  crown: {
    top:  [{ ru: 'Королева зимы продаёт фиалки', en: 'Winter Queen Sells Violets' }, { ru: 'По будням, с девяти. Очередь на два квартала.', en: 'Weekdays from nine. The line is two blocks long.' }],
    fine: [{ ru: 'Бал открыла цветочница', en: 'Florist Opens the Ball' }, { ru: 'Юна играла, Амара пела, Айрис кружилась.', en: 'Yuna played, Amara sang, Iris twirled.' }],
    odd:  [{ ru: 'Корона съехала. Королева — нет', en: 'Crown Slips. Queen Does Not' }, { ru: 'Айрис поправила её на ходу и попросила музыку громче.', en: 'Iris fixed it mid-step and asked for louder music.' }],
  },
  'crown:amara': {
    top:  [{ ru: 'Королева зимы взяла верхнее до', en: 'Winter Queen Hits the High C' }, { ru: 'Лёд на озере подпевал.', en: 'The ice on the lake sang along.' }],
    fine: [{ ru: 'Бал открыла прима', en: 'Prima Opens the Ball' }, { ru: 'Юна играла, Айрис бросала цветы, Амара кружилась.', en: 'Yuna played, Iris threw flowers, Amara twirled.' }],
    odd:  [{ ru: 'Корона съехала. Королева — нет', en: 'Crown Slips. Queen Does Not' }, { ru: 'Амара поправила её на ходу и взяла ноту выше.', en: 'Amara fixed it mid-step and went a note higher.' }],
  },
  // свободные заказы — по месту выхода
  '@garden': {
    top:  [{ ru: 'Сад зацвёл второй раз', en: 'Garden Blooms Twice' }, { ru: 'Садовник подозревает одно платье.', en: 'The gardener suspects a dress.' }],
    fine: [{ ru: 'Тихий вечер, громкое платье', en: 'Quiet Evening, Loud Dress' }, { ru: 'Соседи просили повторить.', en: 'The neighbors asked for more.' }],
    odd:  [{ ru: 'Платье ушло через живую изгородь', en: 'Dress Exits Through the Hedge' }, { ru: '{name} вышла следом, смеясь.', en: '{name} followed, laughing.' }],
  },
  '@opera': {
    top:  [{ ru: 'Антракт продлили ради платья', en: 'Intermission Runs Long' }, { ru: 'Все смотрели, как кружится {name}.', en: 'Everyone was watching {name} twirl.' }],
    fine: [{ ru: 'Бинокли смотрели не на сцену', en: 'Opera Glasses Point the Wrong Way' }, { ru: 'Все разглядывали платье в зале.', en: 'Everyone was looking at a dress in the audience.' }],
    odd:  [{ ru: 'Зал решил, что это костюм', en: 'Audience Takes Dress for a Costume' }, { ru: '{name} поклонилась. Ей хлопали стоя.', en: '{name} took a bow. Standing ovation.' }],
  },
  '@ball': {
    top:  [{ ru: 'Паркет просит отпуск', en: 'Dance Floor Requests Leave' }, { ru: 'После вчерашнего его можно понять.', en: 'After last night, who could blame it.' }],
    fine: [{ ru: 'Оркестр сбился со счёта', en: 'Band Loses Count' }, { ru: 'Музыканты засмотрелись на платье.', en: 'The musicians were busy staring at a dress.' }],
    odd:  [{ ru: 'Танцевали вдвоём: она и подол', en: 'A Dance for Two: Her and the Hem' }, { ru: 'Вёл подол, она еле успевала.', en: 'The hem led. She did her best to keep up.' }],
  },
  '@winter': {
    top:  [{ ru: 'Лёд растаял на глазах', en: 'Ice Melts on Sight' }, { ru: 'Это платье согрело весь каток.', en: 'One dress warmed up the whole rink.' }],
    fine: [{ ru: 'Снег шёл только в её сторону', en: 'Snow Falls in One Direction' }, { ru: 'Снежинки тоже хотели посмотреть на платье.', en: 'The snowflakes wanted to see the dress too.' }],
    odd:  [{ ru: 'Платье приняли за сугроб', en: 'Dress Mistaken for a Snowdrift' }, { ru: 'Ненадолго. Дети счастливы.', en: 'Briefly. The children are delighted.' }],
  },
};

/** Заметки. on(f) — правда ли это про сегодняшнее платье; w — насколько заметно; t — варианты [ru, en], чередуются от выпуска к выпуску.
 *  На полосу выходят две самые заметные, но разные по теме. Каждая — одна ясная шутка: что с платьем и что из-за этого вышло. Читается без остального номера. */
export const NOTES = [
  // руки
  { topic: 'hand', w: 9, on: (f) => f.seam === 0 && f.thread, t: [
    ['Яркая строчка ушла вбок. Все решили, что так и задумано.', 'The bright stitching wandered off. Everyone thinks it was planned.'],
    ['Яркий шов на талии петляет. Гости уже хотят такой же.', 'The bright waist seam zigzags. Guests already want one like it.']] },
  { topic: 'hand', w: 8, on: (f) => f.seam === 0 && !f.thread, t: [
    ['Шов на талии кривой. К вечеру это вошло в моду.', 'The waist seam is crooked. By evening it was in fashion.'],
    ['Шов на платье виляет. Зато как оно танцует!', 'The seam wobbles a little. The dress dances a lot.'],
    ['Другие портные увидели этот шов и попросили стул.', 'Rival tailors saw that seam and had to sit down.']] },
  { topic: 'hand', w: 7.5, on: (f) => f.cut === 0, t: [
    ['Подол вышел неровный. Теперь все хотят такой же.', 'The hem came out uneven. Now everyone wants one like it.'],
    ['Подол с одного бока длиннее. Никто не мерил, все танцевали.', 'One side of the hem is longer. Nobody measured. Everybody danced.'],
    ['Подол волнистый, как море. Кто-то принёс лодочку.', 'The hem is as wavy as the sea. Someone brought a boat.']] },
  { topic: 'hand', w: 7, on: (f) => f.seam === 2 && f.thread, t: [
    ['Яркая строчка ровнее линейки. Линейка обиделась.', 'The bright stitching is straighter than a ruler. The ruler is upset.'],
    ['Цветные стежки рассмотрели в лупу. Все до одного ровные.', 'We checked the bright stitches with a magnifying glass. All perfect.']] },
  { topic: 'hand', w: 6, on: (f) => f.seam === 2 && f.cut === 2, t: [
    ['Весь вечер искали кривой стежок. Не нашли ни одного.', 'Guests hunted for a crooked stitch all evening. There isn’t one.'],
    ['Платье сшито так ровно, что другие портные ушли домой.', 'The dress is sewn so neatly that rival tailors went home.'],
    ['Портной увидел эти швы и попросился в ученики.', 'A tailor saw these seams and asked for lessons.'],
    ['По этому подолу можно проверять, ровный ли пол.', 'The hem is so even you could level a floor with it.']] },
  // повороты
  { topic: 'turn', w: 8.7, on: (f) => f.turn === 'old' && f.sleeve < .5, t: [['Платье рассталось со старыми рукавами и помолодело.', 'The dress lost its old sleeves. It looks years younger.'], ['Никто не поверил, что платье достали из сундука.', 'Nobody believed this dress came out of a trunk.']] },
  { topic: 'turn', w: 8.6, on: (f) => f.turn === 'old', t: [['Бабушка не узнала своё старое платье.', 'Grandma did not recognize her own old dress.'], ['Никто не поверил, что платье достали из сундука.', 'Nobody believed this dress came out of a trunk.']] },
  { topic: 'turn', w: 8.6, on: (f) => f.turn === 'guess' && f.guessed > 1, t: [['Она не сказала, чего хочет. Платье угадало.', 'She never said what she wanted. The dress guessed.'], ['Пожелания держали в секрете. Платье вышло точь-в-точь.', 'Her wishes were a secret. The dress got them right anyway.']] },
  { topic: 'turn', w: 8.6, on: (f) => f.turn === 'last' && f.thrift, t: [['Всё платье — из одного отреза. Не осталось ни лоскута.', 'The whole dress came from one piece of cloth. Not a scrap left.'], ['Ткань кончилась ровно там, где кончилось платье.', 'The cloth ran out exactly where the dress ended.']] },
  // не по погоде
  { topic: 'weather', w: 8.5, on: (f) => f.scene === 'garden' && f.family === 'velvet', t: [['Бархат в летнем саду! Жарко, зато как красиво.', 'Velvet in a summer garden! Warm, but worth it.']] },
  { topic: 'weather', w: 8, on: (f) => f.scene === 'winter' && f.bare, t: [['Плечи открыты, а на дворе снег. Ей предложили семь пальто.', 'Bare shoulders in the snow! Seven people offered her a coat.'], ['Плечи у платья открыты. Снег смутился и растаял.', 'The dress left her shoulders bare. The snow blushed and melted.']] },
  { topic: 'weather', w: 7, on: (f) => f.scene === 'winter' && f.family === 'chiffon', t: [['Шифон зимой! Как будто танцует сам снег.', 'Chiffon in winter! It looked like snow that can dance.']] },
  // память города
  { topic: 'echo', w: 7.8, on: (f) => f.twin, t: [['Второе платье из этой ткани подряд. В лавке она кончилась.', 'Two dresses in a row from the same cloth. The shop has sold out.'], ['Опять эта ткань! Теперь её хочет вся улица.', 'That same cloth again! Now the whole street wants it.']] },
  { topic: 'echo', w: 6.5, on: (f) => f.dots > 1, t: [['Снова горошек! Его носит уже полгорода.', 'Polka dots again! Half the town is wearing them now.']] },
  // ткань
  { topic: 'cloth', w: 6.2, on: (f) => f.family === 'sequin' && f.scene !== 'garden', t: [['Платье так сияло, что одну люстру погасили.', 'The dress shone so bright they switched off a chandelier.'], ['Гости до сих пор находят в карманах пайетки.', 'Guests are still finding sequins in their pockets.']] },
  { topic: 'cloth', w: 6.1, on: (f) => f.family === 'sequin', t: [['Пайетки осветили весь сад. Светлячки ушли домой.', 'The sequins lit up the garden. The fireflies went home.']] },
  { topic: 'cloth', w: 5.6, on: (f) => f.family === 'brocade', t: [['Парча такая важная, что гости кланялись платью.', 'The brocade is so grand that people bowed to the dress.'], ['Парча так шуршала, что оркестр заиграл громче.', 'The brocade rustled so loudly that the band played louder.']] },
  { topic: 'cloth', w: 5.4, on: (f) => f.dots === 1, t: [['Горошек! Один гость стал считать и пропустил ужин.', 'Polka dots! One guest started counting them and missed dinner.']] },
  { topic: 'cloth', w: 5, on: (f) => f.family === 'chiffon' && f.scene !== 'winter', t: [['Шифон летал сам. Гости искали, откуда дует.', 'The chiffon kept floating. Guests looked for the breeze.'], ['Платье такое лёгкое, что чуть не улетело без неё.', 'The dress is so light it nearly left without her.']] },
  { topic: 'cloth', w: 4.6, on: (f) => f.family === 'velvet' && f.scene !== 'garden', t: [['Бархат хотели потрогать все. Выстроилась очередь.', 'Everyone wanted to touch the velvet. There was a line.'], ['Бархат такой мягкий, что за ней пошёл кот.', 'The velvet is so soft that a cat followed her home.']] },
  { topic: 'cloth', w: 4.2, on: (f) => f.family === 'satin', t: [['Атлас блестит, как зеркало. Гости поправляли причёски.', 'The satin shines like a mirror. Guests fixed their hair in it.'], ['Атлас сиял ярче луны. Луна ушла за тучу.', 'The satin outshone the moon. The moon hid behind a cloud.']] },
  { topic: 'cloth', w: 4, on: (f) => f.family === 'cotton', t: [['Простой хлопок, а обернулись все.', 'Plain cotton, and still every head turned.'], ['На хлопке ни складочки. Утюг гордится.', 'Not one crease in the cotton. The iron is proud.']] },
  // крой
  { topic: 'shape', w: 6.4, on: (f) => f.len >= .95, t: [['Шлейф такой длинный, что вошёл через минуту после неё.', 'Her train is so long it arrived a minute after she did.'], ['Она уже дома. Конец шлейфа ещё в пути.', 'She has gone home. The end of her train is still on its way.']] },
  { topic: 'shape', w: 6, on: (f) => f.full >= .85, t: [['Юбка такая пышная, что открыли обе двери.', 'The skirt is so full they opened both doors.'], ['Юбке понадобилось три стула. Дали четыре.', 'The skirt needed three chairs. They gave it four.']] },
  { topic: 'shape', w: 5.8, on: (f) => f.len <= .3, t: [['Юбка короткая, а вечер вышел длинный.', 'The skirt was short. The evening was long.'], ['Платье короткое, ноги быстрые. Оркестр еле поспевал.', 'Short dress, quick feet. The band could hardly keep up.']] },
  { topic: 'shape', w: 5.2, on: (f) => f.full <= .2 && f.len > .5, t: [['Платье сидит так, что она не хочет его снимать.', 'The dress fits so well that she won’t take it off.'], ['Платье сидит как влитое. Перчатки завидуют.', 'The dress fits like a glove. The gloves are jealous.']] },
  { topic: 'shape', w: 4.4, on: (f) => f.puff >= .6, t: [['Рукава такие пышные, что она чуть не взлетела.', 'The sleeves are so puffy that she nearly took off.']] },
  // отделка
  { topic: 'trim', w: 6.6, on: (f) => f.pins >= 6, t: [['Гости стали считать украшения и сбились.', 'Guests tried to count the decorations. They lost track.'], ['Больше ни одно украшение не поместится. Мы проверили.', 'There is no room for one more decoration. We checked.']] },
  { topic: 'trim', w: 5.5, on: (f) => f.has('butterfly'), t: [['Бабочку пытались согнать с платья. Она пришита.', 'Guests tried to shoo the butterfly away. It is sewn on.']] },
  { topic: 'trim', w: 5.3, on: (f) => f.tag('bow'), t: [['Она уже остановилась, а бант ещё танцевал.', 'She stopped dancing. The bow did not.'], ['Бант хотели развязать все. Он выстоял.', 'Everyone wanted to untie the bow. It held.']] },
  { topic: 'trim', w: 5.1, on: (f) => f.tag('pearls'), t: [['Одна жемчужина укатилась. Её искал весь оркестр.', 'One pearl rolled away. The whole band went looking for it.'], ['Жемчуг так светился, что убавили свечи.', 'The pearls glowed so much that they blew out some candles.']] },
  { topic: 'trim', w: 4.8, on: (f) => f.roses >= 2, t: [['На платье села пчела. А цветы-то шёлковые!', 'A bee landed on the dress. The flowers are silk!'], ['Цветы на платье кто-то попытался полить.', 'Someone tried to water the flowers on the dress.']] },
  { topic: 'trim', w: 4.1, on: (f) => f.tag('lace'), t: [['Кружево такое тонкое, что паук записывал.', 'The lace is so fine that a spider took notes.'], ['Три бабушки просят узор этого кружева.', 'Three grandmothers want the pattern of that lace.']] },
  { topic: 'trim', w: 3.6, on: (f) => f.pins === 0 && f.edges === 0, t: [['Ни одного украшения, а глаз не отвести.', 'Not a single decoration, and nobody could look away.']] },
  // запасные: подходят любому платью
  { topic: 'maker', w: 1.2, on: () => true, t: [['Все спрашивали, кто сшил платье. Мы сказали.', 'Everyone asked who made the dress. We told them.'], ['Платье хвалили чаще, чем торт.', 'The dress got more compliments than the cake.'], ['Платье просили покружиться ещё. Четыре раза.', 'Guests asked the dress for one more twirl. Four times.']] },
  { topic: 'fans', w: 1, on: () => true, t: [['Трое гостей уже хотят такое же платье.', 'Three guests already want the same dress.'], ['Фотографу не хватило плёнки на это платье.', 'The photographer ran out of film on this dress.'], ['Зеркало просит платье зайти ещё раз.', 'The mirror hopes to see this dress again.']] },
];

/** Заголовки заказов с поворотом (data.js, TURNS): они важнее обычных — о повороте вечером и говорили. */
export const TURN_HEADS = {
  old: {
    top:  [{ ru: 'Бабушкино платье снова танцует', en: 'Grandma’s Dress Dances Again' }, { ru: 'Бабушка прислала телеграмму: «Наконец-то».', en: 'Grandma sent a telegram: “At last.”' }],
    fine: [{ ru: 'Платье помолодело на сорок лет', en: 'Dress Sheds Forty Years' }, { ru: 'Рецепт в ателье не раскрывают.', en: 'The atelier will not share the recipe.' }],
    odd:  [{ ru: 'Сундук просит платье обратно', en: 'Trunk Wants Its Dress Back' }, { ru: '{name} отказала. Вежливо.', en: '{name} declined. Politely.' }],
  },
  guess: {
    top:  [{ ru: 'В ателье читают мысли', en: 'The Atelier Reads Minds' }, { ru: '{name} промолчала. Вышло ровно то, о чём она молчала.', en: '{name} said nothing. That is exactly what she got.' }],
    fine: [{ ru: 'Угадали почти всё', en: 'Nearly All of It Guessed' }, { ru: 'Остальное {name} подсказала бровями.', en: '{name} gave away the rest with her eyebrows.' }],
    odd:  [{ ru: 'Сюрприз удался. Даже слишком', en: 'The Surprise Worked Too Well' }, { ru: '{name} удивляется до сих пор.', en: '{name} is still surprised.' }],
  },
  last: {
    top:  [{ ru: 'Последний шёлк вышел на поклон', en: 'The Last of the Silk Takes a Bow' }, { ru: 'От отреза осталась одна нитка. Её берегут.', en: 'One thread is left. She keeps it in a box.' }],
    fine: [{ ru: 'Шёлка хватило на овацию', en: 'Enough Silk for an Ovation' }, { ru: 'А вот на бант его уже не осталось.', en: 'There was none left for a bow, though.' }],
    odd:  [{ ru: 'Ткань кончилась раньше вечера', en: 'Cloth Runs Out Before the Evening' }, { ru: '{name} довольна: ничего лишнего.', en: '{name} is pleased: nothing wasted.' }],
  },
};

const grade = (hearts) => hearts >= 2.5 ? 'top' : hearts >= 1.5 ? 'fine' : 'odd';
/** Что газета знает о платье. album — прошлые платья, сегодняшнего там ещё нет или оно последнее (last). */
export function facts(order, dress, res, album = []) {
  const s = dress.shape, skirt = byId(FABRICS, dress.fabric.skirt), pins = dress.decor || [], runs = dress.trims || [], kinds = new Set([...pins, ...runs].map((x) => x.kind));
  const past = album.filter((a) => a.dress && a.dress !== dress && a.order !== order.id).slice(-3), other = past[past.length - 1];
  const tags = new Set([...kinds].flatMap((k) => (byId(TRIMS, k) || byId(DECOR, k))?.tags || [])), dots = (d) => d?.fabric?.skirt === 'cotton_dots';
  return {
    scene: order.scene, family: FAMILIES[skirt?.family] ? skirt.family : 'cotton', len: s.len, full: s.full, puff: s.sleeve > .1 ? s.puff || 0 : 0, bare: s.sleeve <= .05 || s.drop >= .6,
    seam: res.seam?.word ?? 1, cut: res.cut?.word ?? 1, thread: !!dress.thread, pins: pins.length, edges: runs.length, roses: pins.filter((p) => byId(DECOR, p.kind)?.tags.includes('flowers')).length,
    dots: dots(dress) ? 1 + past.filter((a) => dots(a.dress)).length : 0, twin: !!other && other.client !== order.client && other.dress.fabric?.skirt === dress.fabric.skirt,
    turn: order.turn || null, sleeve: s.sleeve, guessed: dress.guess?.hit?.length || 0, thrift: order.turn === 'last' && !!res.turn?.good,
    has: (k) => kinds.has(k), tag: (t) => tags.has(t),
  };
}
const fill = (t, order) => { const c = byId(CLIENTS, order.client)?.name || { ru: '', en: '' }; return { ru: t.ru.replace('{name}', c.ru), en: t.en.replace('{name}', c.en) }; };
/** Первая полоса. → { paper, no, head, sub, notes: [2], mood: 'top'|'fine'|'odd' }; каждый текст — пара { ru, en }. */
export function gazette(order, dress, res, album = []) {
  const no = album.filter((a) => a.dress !== dress).length + 1, mood = grade(res.hearts), [head, sub] = (TURN_HEADS[order.turn] || HEADLINES[order.id + ':' + order.client] || HEADLINES[order.id] || HEADLINES['@' + order.scene] || HEADLINES['@ball'])[mood], f = facts(order, dress, res, album);
  const notes = [], seen = new Set();
  for (const n of NOTES.filter((x) => x.on(f)).sort((a, b) => b.w - a.w)) { if (seen.has(n.topic)) continue; seen.add(n.topic); const [ru, en] = n.t[(no + notes.length) % n.t.length]; notes.push({ ru, en }); if (notes.length === 2) break; }
  return { paper: PAPER, no, head: fill(head, order), sub: fill(no === 1 && order.news || sub, order), notes, mood };
}

/** Что клиентка говорит о прошлом платье — первой строкой в письме. mine — прошлое платье было её. Повод берётся из тех же фактов, что у газеты. */
export const REMARKS = {
  iris: {
    mine:    [['Прошлое платье я так и не сняла. Почти.', 'I never took the last dress off. Almost.'], ['Меня узнают на улице! По юбке.', 'People know me in the street now! By the skirt.']],
    wobbly:  [['Шов убежал? Правильно, пусть гуляет!', 'The seam ran off? Good, let it wander!']],
    even:    [['Строчка — как стебелёк! Ровная-ровная.', 'That stitching! Straight as a stem.']],
    train:   [['Я шла за тем шлейфом три квартала!', 'I followed that train for three blocks!']],
    dots:    [['Горошек! Теперь всё вокруг в горошек.', 'Polka dots! I see them everywhere now.']],
    shine:   [['Блестело так, что мои фиалки повернулись.', 'It shone so bright that my violets turned to look.']],
    roses:   [['Те розы лучше моих. А я цветочница!', 'Those roses beat mine. And I’m a florist!']],
    bow:     [['Тот бант! Я бы за ним на край света.', 'That bow! I’d follow it anywhere.']],
    pearls:  [['Жемчуг — как роса в шесть утра.', 'Those pearls! Like dew at six in the morning.']],
    short:   [['Коротко — это смело. Хочу так же смело!', 'Short is brave. I want to be brave too!']],
    full:    [['Та юбка закрыла мне весь оркестр. И не жалко!', 'That skirt hid the whole band from me. Worth it!']],
    velvet:  [['Тот бархат… можно я его просто поглажу?', 'That velvet… may I just stroke it?']],
    chiffon: [['Видели, как оно летело? Я тоже хочу.', 'Did you see it fly? I want that too.']],
    lace:    [['Кружево — как мороз на моём окне!', 'That lace! Like frost on my shop window.']],
    old:     [['То старое платье моложе меня!', 'That old dress is younger than me!']],
    guess:   [['Вы читаете мысли? Тогда уже всё знаете!', 'You read minds? Then you know already!']],
    thrift:  [['Весь отрез, до ниточки! Вот это да!', 'The whole cut, to the last thread! Wow!']],
    any:     [['Газету я уже прочла. Дважды!', 'I’ve read the paper. Twice!']],
  },
  yuna: {
    mine:    [['В прошлом платье я не взяла ни одной фальшивой ноты.', 'I did not miss a single note in the last dress.'], ['Меня попросили повернуться. На репетиции.', 'They asked me to turn around. At rehearsal.']],
    wobbly:  [['Шов там сбился с ритма. Мне понравилось.', 'The seam lost the beat there. I liked it.']],
    even:    [['Я проверила швы по снимку. Ровные.', 'I checked the seams in the photograph. Straight.']],
    train:   [['Шлейф вошёл точно в сильную долю. Я засекла.', 'The train came in on the downbeat. I timed it.']],
    dots:    [['Горошек. Я его сыграла: выходит стаккато.', 'Polka dots. I tried playing them. Staccato.']],
    shine:   [['Блестело громче, чем медные.', 'It was louder than the brass section.']],
    roses:   [['Розы я сосчитала. Больше, чем нот в адажио.', 'I counted the roses. More than notes in an adagio.']],
    bow:     [['Тот бант держался лучше, чем мой смычок.', 'That bow behaved better than mine.']],
    pearls:  [['Жемчужины на равных расстояниях. Спасибо.', 'The pearls were evenly spaced. Thank you.']],
    short:   [['Коротко и точно. Как хорошая пьеса.', 'Short and exact. Like a good piece.']],
    full:    [['Юбка заняла два такта. И четыре стула.', 'That skirt took up two bars. And four chairs.']],
    velvet:  [['Бархат звучит низко. Как виолончель.', 'Velvet sounds low. Like a cello.']],
    chiffon: [['Шифон почти не слышно. Это похвала.', 'You can hardly hear chiffon. That is praise.']],
    lace:    [['В том кружеве рисунок не сбился ни разу. Редкость.', 'The pattern in that lace never slipped. Rare.']],
    old:     [['Старое платье звучит теплее нового.', 'An old dress sounds warmer than a new one.']],
    guess:   [['Говорят, вы угадываете. Проверим.', 'They say you can guess. We shall see.']],
    thrift:  [['Остаток ткани — ноль. Красивое число.', 'Cloth left over: zero. A beautiful number.']],
    any:     [['Газету читала. Прогноз погоды верный.', 'I read the paper. The forecast was accurate.']],
  },
  amara: {
    mine:    [['О прошлом платье всё ещё пишут. Я храню вырезки.', 'They still write about my last dress. I keep the clippings.'], ['Вчера меня вызвали на бис. Платье — дважды.', 'I got one encore last night. The dress got two.']],
    wobbly:  [['Кривой шов? Уверенный взгляд — и это мода.', 'A crooked seam? Look confident and it’s fashion.']],
    even:    [['В той строчке ни одной фальшивой ноты.', 'Not one false note in that stitching.']],
    train:   [['Шлейф должен опаздывать. Тот — опоздал безупречно.', 'A train should be late. That one was late perfectly.']],
    dots:    [['Горошек. Дерзко для вторника.', 'Polka dots. Daring for a Tuesday.']],
    shine:   [['Блестело. Люстра звонила мне жаловаться.', 'It sparkled. The chandelier called me to complain.']],
    roses:   [['Розы мне бросают на сцену. Ваши свежее.', 'They throw me roses on stage. Yours looked fresher.']],
    bow:     [['Тот бант кланялся лучше нашего тенора.', 'That bow took a better bow than our tenor.']],
    pearls:  [['Тот жемчуг слышно с галёрки. Одобряю.', 'You could hear those pearls from the gallery. I approve.']],
    short:   [['Коротко. Дирижёр дважды терял палочку.', 'Short. The conductor dropped his baton. Twice.']],
    full:    [['Такую юбку объявляют отдельно.', 'A skirt like that deserves its own announcement.']],
    velvet:  [['Бархат. Наконец кто-то одет не хуже занавеса.', 'Velvet. At last, someone dressed as well as the curtain.']],
    chiffon: [['Шифон. Одно неосторожное «ля» — и улетит.', 'Chiffon. One careless high note and it’s gone.']],
    lace:    [['Видела кружево. Паук в гримёрной подал в отставку.', 'I saw the lace. The spider in my dressing room resigned.']],
    old:     [['Из сундука — на первую полосу. Уважаю.', 'From a trunk to the front page. Respect.']],
    guess:   [['Угадали без слов. Мой режиссёр так не умеет.', 'You guessed without a word. My director can’t.']],
    thrift:  [['Ни сантиметра впустую. Как хорошая ария.', 'Not an inch wasted. Like a good aria.']],
    any:     [['О вас пишут. Значит, шьёте не зря.', 'They write about you. You must be doing something right.']],
  },
};
const TOPICS = [
  ['old', (f) => f.turn === 'old'], ['guess', (f) => f.turn === 'guess' && f.guessed > 1], ['thrift', (f) => f.thrift], ['wobbly', (f) => f.seam === 0 || f.cut === 0], ['train', (f) => f.len >= .95], ['dots', (f) => f.dots > 0], ['shine', (f) => f.family === 'sequin' || f.family === 'brocade'], ['roses', (f) => f.roses >= 2],
  ['bow', (f) => f.tag('bow')], ['pearls', (f) => f.tag('pearls')], ['short', (f) => f.len <= .3], ['full', (f) => f.full >= .85], ['even', (f) => f.seam === 2 && f.cut === 2], ['velvet', (f) => f.family === 'velvet'],
  ['chiffon', (f) => f.family === 'chiffon'], ['lace', (f) => f.tag('lace')], ['any', () => true],
];
/** Первая строка письма: клиентка client о прошлом платье. last = { client, facts }, no — номер выпуска, taken — темы, занятые соседним письмом. → { ru, en, topic } */
export function remark(client, last, no = 1, taken = []) {
  const R = REMARKS[client] || REMARKS.iris, topic = last.client === client ? 'mine' : TOPICS.find(([id, on]) => !taken.includes(id) && on(last.facts))?.[0] || 'any', L = R[topic], [ru, en] = L[no % L.length];
  return { ru, en, topic };
}
/** Почта на утро: orders — core.letters(save), grade — core.handsGrade. Первая строка каждого письма — о последнем сданном платье; двум письмам разом один повод не достаётся.
 *  → [{ order, note: { ru, en } | null }], note пуст, пока ни одного платья не сдано. */
export function post(orders, album, no, grade) {
  const a = album.filter((x) => x.dress).pop(), taken = [];
  return orders.map((order) => {
    if (!a) return { order, note: null };
    if (a.order === 'roses' && order.note) return { order, note: order.note };
    const was = byId(ORDERS, a.order) || { id: a.order, client: a.client, scene: a.scene }, hand = (k) => grade(k, a.dress.craft?.[k] ?? .7);
    const { ru, en, topic } = remark(order.client, { client: a.client, facts: facts(was, a.dress, { seam: hand('seam'), cut: hand('cut'), turn: a.turn }, album) }, no, taken); taken.push(topic); return { order, note: { ru, en } };
  });
}
