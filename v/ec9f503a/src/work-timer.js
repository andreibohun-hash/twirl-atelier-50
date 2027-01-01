// Секунды по часам кадра. Они уже исключают фон, остановки SDK и потерю WebGL.
// Никаких таймаутов: право запросить один показ проверяется только на стыке работ.
export function createWorkTimer(minutes, clock) {
  const interval = minutes * 60;
  let seconds = 0, since = null;
  function track(active) {
    const now = clock();
    if (since !== null) seconds += Math.max(0, now - since);
    since = active ? now : null;
  }
  function reset() {
    seconds = 0;
    if (since !== null) since = clock();
  }
  function take(next) {
    // Нельзя разрывать готовое платье и выход. Рекламу на результате решит level.next().
    if (!interval || since !== null || !next || next === 'reveal' || seconds < interval) return false;
    reset(); // Даже после очень долгой работы или отказа SDK нет очереди из роликов.
    return true;
  }
  return { track, reset, take };
}
