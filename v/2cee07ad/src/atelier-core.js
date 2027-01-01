// Чистые правила ателье. День приходит извне, поэтому симулятор не зависит от часов машины.
import { DESIGNER_FABRICS } from './data.js';

export const size = 5;
export const issues = [
  { ru: 'Весенний сад', en: 'Spring Garden' },
  { ru: 'Венецианская ночь', en: 'Venetian Night' },
  { ru: 'Королевский бал', en: 'Royal Ball' },
  { ru: 'Свадебный сезон', en: 'Wedding Season' },
  { ru: 'За кулисами', en: 'Backstage' },
  { ru: 'Свет рампы', en: 'In the Spotlight' },
  { ru: 'Летняя труппа', en: 'Summer Troupe' },
  { ru: 'Генеральная репетиция', en: 'Dress Rehearsal' },
  { ru: 'Садовый театр', en: 'The Garden Theatre' },
  { ru: 'На бис', en: 'Encore' }
];
export const rooms = [
  { at: 0, cost: 0, title: { ru: 'Домашняя мастерская', en: 'Home studio' } },
  { at: 5, cost: 0, title: { ru: 'Зеркало и консоль', en: 'Mirror and vanity' } },
  { at: 6, cost: 75, title: { ru: 'Своя вывеска', en: 'Your own sign' } },
  { at: 8, cost: 220, title: { ru: 'Светлый салон', en: 'Sunlit salon' } },
  { at: 10, cost: 500, title: { ru: 'Парижский бутик', en: 'Paris boutique' } },
  { at: 15, cost: 950, title: { ru: 'Дом моды', en: 'Fashion house' } }
];
const printable = id => DESIGNER_FABRICS.some(x => x.id === id && x.palette < 3);
export const special = id => typeof id === 'string' && /^print-[0-2][0-2]$/.test(id);
const validDay = x => Number.isSafeInteger(x) && x >= 0;
const unique = xs => [...new Set(xs)];
const rolls = xs => Array.isArray(xs) ? unique(xs.filter(printable)) : [];
export const label = s => typeof s === 'string' ? [...s.replace(/[<>\x00-\x1f]/g, '').trim()].slice(0, 16).join('') : '';
export function state(save) {
  const x = save.atelier || {};
  // Пороги ограничивают новые покупки. Уже обставленное ателье сохраняется
  // при переносе старта и смене конфига. За один заказ доступна одна ступень.
  const level = Number.isInteger(x.level) && rooms[x.level - 1] && x.level - 1 <= save.count ? x.level : 1;
  const royal = x.royal === true;
  const day = validDay(x.day) ? x.day : -1;
  const pending = day < 0 ? [] : rolls(x.pending).slice(0, 2);
  return { level, royal, name: level >= 3 ? label(x.name) : '', style: level > 1 && (x.style === 1 || x.style === 2 && royal) ? x.style : 0,
    day, pending, briefs: rolls(x.briefs).filter(id => !pending.includes(id)),
    ...(x.visited === true && save.count ? { visited: true } : {}),
    covers: Array.isArray(x.covers) ? x.covers.slice(0, issues.length).map(i => Number.isInteger(i) && i >= 0 && i < size ? i : 0) : [] };
}
// Ранние игроки сохраняют доступ к купленной мебели, посылкам и особым письмам.
export function available(save) {
  if (!save?.count) return false;
  if (save.count >= rooms[1].at) return true;
  const x = state(save);
  return x.level > 1 || x.day >= 0 || !!x.briefs.length || !!x.visited;
}
export function introduction(save) {
  if (!save || save.count < rooms[1].at) return false;
  const x = state(save);
  return x.level === 1 && !x.visited && x.day < 0 && !x.briefs.length;
}
export function deferIntro(save) {
  return introduction(save) ? { ...save, atelier: { ...state(save), visited: true } } : save;
}
export const roomReady = save => rooms[state(save).level]?.at <= save.count;
export function furnish(save, level, style, name, paid = false) {
  const x = state(save), item = rooms[level - 1];
  if (!item || !Number.isInteger(level) || level < Math.max(2, x.level) || level > x.level + 1 ||
      (level > x.level && item.at > save.count) || ![0, 1, 2].includes(style) || (style === 2 && !x.royal && !paid)) return save;
  const cost = level > x.level ? item.cost : 0;
  if (save.coins < cost) return save;
  return { ...save, coins: save.coins - cost, atelier: { ...x, level, style, royal: x.royal || style === 2, name: level >= 3 ? label(name) : '' } };
}
export function localDay(date) {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
}
export function parcel(save, today) {
  if (!validDay(today)) return 'wait';
  const {pending, day} = state(save);
  if (pending.length && today > day) return 'ready';
  if (!available(save) || today < day || pending.length === 2) return 'wait';
  if (today === day) return pending.length === 1 ? 'extra' : 'wait';
  return 'free';
}
export function design(save, today, id, paid = false) {
  const x = state(save), status = parcel(save, today);
  if (!validDay(today) || !printable(id) || x.pending.includes(id) || x.briefs.includes(id) ||
      status !== (paid ? 'extra' : 'free')) return save;
  return { ...save, atelier: { ...x, day: today, pending: [...x.pending, id] } };
}
export function unwrap(save, today) {
  if (parcel(save, today) !== 'ready') return save;
  const x = state(save);
  return { ...save, opened: unique([...save.opened, ...x.pending]),
    atelier: { ...x, pending: [], briefs: unique([...x.pending, ...x.briefs]) } };
}
export function commission(save, fabric) {
  if (!state(save).briefs.includes(fabric)) return null;
  const { palette, print } = DESIGNER_FABRICS.find(x => x.id === fabric);
  return { id: 'print-' + fabric.slice(-2), designer: fabric, client: ['yuna','iris','amara'][palette],
    scene: ['garden','garden','ball'][print], opens: [], coins: 55, seams: 1,
    shelf: { fabric: [fabric] }, steps: ['fabric','shape','cut','sew','reveal'],
    wishes: [['full'], ['short'], ['floor']][print],
    line: [
      { ru: 'Из твоей ткани хочу пышную юбку!', en: 'Make me a full skirt in your print!' },
      { ru: 'Хочу твою ткань! Длина выше колена.', en: 'Your print, above the knee, please!' },
      { ru: 'Твои звёзды — до самого пола!', en: 'Your stars, all the way to the floor!' }
    ][print] };
}
export function complete(save, order) {
  if (save.count % size === 0) {
    const gift = reward(save.count / size - 1);
    if (gift) save = { ...save, opened: unique([...save.opened, gift]) };
    if (save.count === size * 4) save = { ...save, atelier: { ...state(save), royal: true } };
  }
  if (!order.designer) return save;
  const x = state(save);
  return { ...save, atelier: { ...x, briefs: x.briefs.filter(id => id !== order.designer) } };
}
const issueGifts = ['atelier_30','atelier_31','atelier_32',null,
  'atelier_40','atelier_41','atelier_42','atelier_50','atelier_51','atelier_52'];
export const reward = i => issueGifts[i] ?? null;
export const lanterns = save => save.count >= size;
export const current = save => Math.max(0, Math.min(issues.length - 1, Math.floor((save.count - 1) / size)));
export function issue(save, i = current(save)) {
  const start = i * size, filled = Math.max(0, Math.min(size, save.count - start));
  const lead = Math.min(filled - 1, state(save).covers[i] ?? (filled - 1));
  const first = save.count - save.album.length;
  const cards = Array.from({length: size}, (_, j) => start + j < first ? null : save.album[start + j - first] || null);
  return { i, title: issues[i], filled, lead, start, cards, done: filled === size, gift: reward(i) };
}
export function cover(save, i, j) {
  if (!Number.isInteger(i) || !issues[i] || !Number.isInteger(j) || j < 0 || j >= issue(save,i).filled) return save;
  const x = state(save);
  while (x.covers.length <= i) x.covers.push(size - 1);
  x.covers[i] = j;
  return { ...save, atelier: x };
}
