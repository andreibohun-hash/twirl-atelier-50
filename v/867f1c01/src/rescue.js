// rescue.js — экран на случай, когда пропала картинка или мастерская не открылась. Игра под ним стоит, касания до неё не доходят.
// Страница сама себя не перезагружает никогда: только по кнопке и только когда сейв записан и прочитан обратно (secure).
//   const R = createRescue({ el, secure, retry });
//   R.lost()   картинка пропала: через R.show мс — «Секунду…», через wait с — кнопка   R.back()   вернулась   R.fail(e)   не открылось совсем
import { T, log } from './util.js';

const RESCUE = {
  show: 220,         // мс: вернулась быстрее — экран не мелькнёт
  wait: 7,           // с: столько ждём браузер, потом даём кнопку
  again: 5,          // с: кнопка не помогла — вместо неё «Открыть заново»
};
const SAY = {
  wait: [{ ru: 'Секунду…', en: 'One moment…' }, { ru: 'Телефон отвлёкся. Платье на месте', en: 'Your phone got distracted. The dress is safe' }],
  stuck: [{ ru: 'Нитка оборвалась', en: 'The thread snapped' }, { ru: 'Платье и прогресс сохранены', en: 'Your dress and progress are saved' }],
  fail: [{ ru: 'Мастерская не открылась', en: 'The atelier did not open' }, null],
  retry: { ru: 'Продолжить', en: 'Continue' }, reopen: { ru: 'Открыть ещё раз', en: 'Open again' },
};

export function createRescue({ el, secure, retry }) {
  let timers = [], on = null; const [title, line, why, button] = ['h2', 'p', 'small', 'button'].map((t) => el.querySelector(t));
  const later = (s, f) => timers.push(setTimeout(f, s * 1000)), clear = () => { timers.forEach(clearTimeout); timers = []; };
  function say([a, b], label, act, note = '') {
    title.textContent = T(a); line.textContent = T(b); why.textContent = note; button.hidden = !label; button.textContent = T(label); button.onclick = null; button.disabled = false;
    if (label) button.onclick = () => { button.disabled = true; log('event', 'rescue', T(label)); act(); }; el.hidden = false; el.classList.toggle('stuck', !!label);
  }
  const reopen = () => { secure(); location.reload(); };
  const stuck = () => say(SAY.stuck, SAY.reopen, reopen);
  return {
    get on() { return on; },
    lost() {
      if (on === 'fail') return; clear(); on = 'lost'; later(RESCUE.show / 1000, () => say(SAY.wait)); secure();
      later(RESCUE.wait, () => say(SAY.wait, SAY.retry, async () => { later(RESCUE.again, stuck); try { await retry?.(); } catch (e) { console.error(e); stuck(); } }));
    },
    back() { if (on !== 'lost') return; clear(); on = null; el.hidden = true; },
    fail(e) { clear(); on = 'fail'; say(SAY.fail, SAY.reopen, reopen, String(e?.message || e || '').slice(0, 160)); },
  };
}
