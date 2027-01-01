// snap.js — снимок: рамка видоискателя сходится вокруг живой фигуры, кадр — ровно то, что в рамке, вспышка, открытка на экране.
// Рамку каждый кадр меряем по самому платью — оба подола, кисти, причёска, носки: фигура на снимке целиком и посередине, юбка в полёте не срезана.
// Затвор — один на весь выход и всегда на одном месте: offer(fn) — кнопка между рамками, open(now, sec) — та же кнопка с тающим кольцом времени.
// createSnap(ctx) → { seen(), offer(fn | null), open(now, sec), shut(), shoot(now) → Promise<dataURL | null>, card(url), toss(), take(), update(now), clear(), on, landed, onAgain, onTake }
// Время — шага (now): рамка, вспышка и открытка одинаково идут и вживую, и на замороженном стенде.
import * as THREE from 'three';
import { T, clamp, ease, lerp, smooth, log } from '../util.js';

/** Числа снимка. Метры, секунды, px экрана. */
export const SNAP = {
  px: [600, 800],            // px — снимок; рамка той же формы
  air: [.10, .04],           // поля: сверху и снизу, по бокам — доли кадра. Газета срезает по высоте до 12%
  crown: .075, finger: .19, toe: .15,   // м: причёска над ростом · от запястья до кончиков пальцев · носки от оси
  rims: 24, frill: 120,      // точек по каждому подолу и по оборке: она свисает дальше кромки накидки, а гребни волн узкие
  hand: .3,                  // рука ближе к лицу, чем столько его ширин, — уже закрывает
  blur: .34,                 // задник на снимке мягче, чем в игре: она отделяется от фона
  in: .2, out: .16, from: 1.24,         // с: рамка сходится и уходит; откуда — во столько раз шире
  slop: 12, novice: 44,      // px — палец поехал с кнопки: это взмах, отдаём его сцене; novice — пока снимать учится: с неё ещё не ушёл — нажал
  edge: 8, follow: 12,       // px до края экрана; 1/с — как цепко рамка держится за фигуру
  dim: .5,                   // насколько темнеет всё вокруг рамки
  flash: [.07, .42],         // с: белый стоит и тает
  fly: .6, toss: .32, wake: .26,        // с: снимок ложится · улетает · под ним снова светло
  size: [.68, .58, .425],    // открытка: не шире и не выше таких долей экрана; центр по высоте
  tilt: -3,                  // градусы
  veil: .56,                 // темнота за открыткой
  linger: 620,               // мс: принятая открытка ждёт, пока её накроет карточка заказа
};
const TEXT = { again: { ru: 'Ещё раз', en: 'Once more' }, shut: { ru: 'Снять', en: 'Take the shot' } };
const DARK = '28,11,36', CREAM = '#fdf6e6';
const CSS = `
.l-snap{inset:0;overflow:hidden;z-index:4} .l-snap.lie{z-index:2}
.l-snap>*{position:absolute;left:0;top:0}
.l-snap .dim{width:100px;height:100px;transform-origin:0 0;background:rgb(${DARK});will-change:transform,opacity;opacity:0}
.l-snap .cor{width:44px;height:44px;margin:-22px 0 0 -22px;overflow:visible;fill:none;stroke-linecap:round;will-change:transform,opacity;opacity:0}
.l-snap .shut{left:50%;top:auto;bottom:calc(var(--sb,0px) + 20px*var(--k,1));width:calc(92px*var(--k,1));height:calc(92px*var(--k,1));margin:0 0 0 calc(-46px*var(--k,1));padding:0;border:0;background:none;touch-action:none;-webkit-tap-highlight-color:transparent;will-change:transform,opacity;opacity:0}
.l-snap .shut.live{pointer-events:auto;cursor:pointer} .l-snap .shut svg{display:block;width:100%;height:100%;overflow:visible;fill:none}
.l-snap .white{right:0;bottom:0;background:#fffdf6}
.l-snap .post{pointer-events:auto;cursor:pointer;will-change:transform} .l-snap .post .snap{width:100%}
.l-snap .again{left:calc(18px*var(--k,1));top:auto;bottom:calc(var(--sb,0px) + 24px*var(--k,1))}`;
const CORNER = `<path d="M22 44V31a9 9 0 0 1 9-9h13" stroke="rgba(${DARK},.55)" stroke-width="7"/><path d="M22 44V31a9 9 0 0 1 9-9h13" stroke="${CREAM}" stroke-width="3.4"/>`, RING = 2 * Math.PI * 42;
const SHUTTER = `<circle cx="46" cy="46" r="42" fill="rgba(${DARK},.34)" stroke="rgba(253,246,230,.34)" stroke-width="4"/><circle class="arc" cx="46" cy="46" r="42" stroke="${CREAM}" stroke-width="4.6" stroke-linecap="round" stroke-dasharray="${RING.toFixed(2)}" transform="rotate(-90 46 46)"/><g class="disk"><circle cx="46" cy="46" r="32.5" fill="${CREAM}"/><circle cx="46" cy="46" r="28.500" stroke="#b08d4f" stroke-opacity=".55" stroke-width="1.200"/><g class="eye" transform="translate(46 46) scale(1.2) translate(-12 -12.4)" stroke="#3b2140" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"></g></g>`;
const SVG = 'http://www.w3.org/2000/svg';

export function createSnap(ctx) {
  const V = () => new THREE.Vector3(), pool = Array.from({ length: 200 }, V), R = V(), U = V(), F = V(), D = V(), N = V(), P = V(), Q = V(), S = { x: 0, y: 0 }, H = { pos: V(), normal: V(), tangent: V() };
  const shot = { tan: .2, x: 0, y: 0, w: 300, h: 400 }, rect = { x: 0, y: 0, w: 0, h: 0 };   // shot — что снимет камера; rect — что нарисовано: чуть отстаёт и не выходит за экран
  let n = 0, rims = ['hem'], frill = null, el = null, k = 0, goal = 0, t0 = 0, till = 0, last = 0, white = -9, post = null, taken = false, grab = null, ask = null, s = 0;      // ask — что делает кнопка между рамками; s — насколько она вышла

  function build() {
    if (el) return; if (!document.getElementById('snap-css')) { const s = document.createElement('style'); s.id = 'snap-css'; s.textContent = CSS; document.head.append(s); }
    const box = document.createElement('div'), svg = (cls, size, html) => { const e = document.createElementNS(SVG, 'svg'); e.setAttribute('class', cls); e.setAttribute('viewBox', `0 0 ${size} ${size}`); e.innerHTML = html; return e; }, div = (cls) => { const e = document.createElement('div'); e.className = cls; return e; };
    box.className = 'l-snap'; el = { box, dims: [0, 1, 2, 3].map(() => div('dim')), cors: [0, 1, 2, 3].map(() => svg('cor', 44, CORNER)), shut: button(svg('', 92, SHUTTER)), white: div('white'), veil: div('dim') }; el.shut.querySelector('.eye').innerHTML = ctx.ui.ICONS?.camera || ''; el.arc = el.shut.querySelector('.arc'); el.disk = el.shut.querySelector('.disk'); el.disk.style.transformOrigin = '46px 46px';
    box.append(el.veil, ...el.dims, ...el.cors, el.shut, el.white); el.white.hidden = true; el.veil.style.opacity = '0'; ctx.ui.root.append(box);
  }

  /** Кнопка затвора. Палец поехал с неё — это взмах: сцена получает его с того же места. */
  function button(face) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'shut'; b.setAttribute('aria-label', T(TEXT.shut)); b.append(face); let q = null; const end = () => { q = null; b.classList.remove('down'); };
    b.addEventListener('pointerdown', (e) => { if (q || !e.isPrimary) return; ctx.audio?.unlock?.(); q = { id: e.pointerId, x: e.clientX, y: e.clientY }; b.classList.add('down'); });
    b.addEventListener('pointermove', (e) => { if (e.pointerId !== q?.id || Math.hypot(e.clientX - q.x, e.clientY - q.y) < (ctx.learn?.need?.('snap') ? SNAP.novice : SNAP.slop)) return; const { x, y } = q; end(); for (const [type, X, Y] of [['pointerdown', x, y], ['pointermove', e.clientX, e.clientY]]) ctx.stage.renderer.domElement.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: true, button: 0, buttons: 1, clientX: X, clientY: Y })); });
    b.addEventListener('pointerup', (e) => { if (e.pointerId === q?.id) { end(); ask?.(); } }); b.addEventListener('pointercancel', end); b.addEventListener('click', (e) => { if (!e.detail) ask?.(); }); return b;      // detail 0 — нажали с клавиатуры
  }

  // ───────────── кадр ─────────────
  const add = (p) => { if (n < pool.length) pool[n++].copy(p); };
  /** Всё, что обязано попасть в снимок. */
  function gather() {
    n = 0; const h = ctx.heroine, o = h.group.position, b = h.bones; add(P.set(o.x, o.y + h.fit.height + SNAP.crown, o.z)); for (const s of [-1, 1]) { add(P.set(o.x + s * SNAP.toe, 0, o.z)); add(P.set(o.x, 0, o.z + s * SNAP.toe)); }
    for (const s of ['L', 'R']) { P.setFromMatrixPosition(b['hand' + s].matrixWorld); Q.setFromMatrixPosition(b['fore' + s].matrixWorld); add(Q.sub(P).normalize().multiplyScalar(-SNAP.finger).add(P)); }
    for (const id of rims) for (let i = 0; i < SNAP.rims; i++) add(ctx.garment.at(id, i / SNAP.rims, H).pos);
    if (frill?.visible) { const a = frill.geometry.attributes.position; for (let i = 0; i < SNAP.frill; i++) { P.fromBufferAttribute(a, Math.floor(i / SNAP.frill * a.count)); if (P.y > 0 || P.x || P.z) add(P); } }
  }
  /** Кадр 3:4 вокруг фигуры глазами игровой камеры: направление D, тангенс полувысоты и та же рамка на экране. */
  function aim() {
    const cam = ctx.stage.camera, c = cam.position, half = Math.tan(cam.fov * Math.PI / 360), { w, h } = ctx.stage; cam.updateMatrixWorld(); R.setFromMatrixColumn(cam.matrixWorld, 0); U.setFromMatrixColumn(cam.matrixWorld, 1); F.setFromMatrixColumn(cam.matrixWorld, 2).negate(); gather();
    let lo = 9, hi = -9, H1 = 0, W1 = 0; for (let i = 0; i < n; i++) { P.subVectors(pool[i], c); const a = Math.atan2(P.dot(U), P.dot(F)); lo = Math.min(lo, a); hi = Math.max(hi, a); } const a = (lo + hi) / 2;
    D.copy(F).multiplyScalar(Math.cos(a)).addScaledVector(U, Math.sin(a)); N.copy(U).multiplyScalar(Math.cos(a)).addScaledVector(F, -Math.sin(a)); for (let i = 0; i < n; i++) { P.subVectors(pool[i], c); const z = P.dot(D); H1 = Math.max(H1, Math.abs(P.dot(N)) / z); W1 = Math.max(W1, Math.abs(P.dot(R)) / z); }
    const [pw, ph] = SNAP.px, t = shot.tan = Math.max(H1 / (1 - 2 * SNAP.air[0]), W1 / (1 - 2 * SNAP.air[1]) * ph / pw), at = (sx, sy) => { P.copy(D).addScaledVector(N, t * sy).addScaledVector(R, t * pw / ph * sx); const z = P.dot(F); return [(P.dot(R) / z / (half * w / h) * .5 + .5) * w, (.5 - P.dot(U) / z / half * .5) * h]; };
    const A = at(-1, 1), B = at(1, 1), C = at(-1, -1), E = at(1, -1); shot.x = (A[0] + C[0]) / 2; shot.w = (B[0] + E[0]) / 2 - shot.x; shot.y = (A[1] + B[1]) / 2; shot.h = (C[1] + E[1]) / 2 - shot.y; return shot;
  }
  /** Открыто ли лицо: рука, которая ближе к нам, чем голова, его не закрывает. */
  function seen() {
    const f = ctx.face?.(), b = ctx.heroine.bones, c = ctx.stage.camera.position; if (!f) return true; const pad = f.w * SNAP.hand, far = P.setFromMatrixPosition(b.head.matrixWorld).distanceTo(c);
    for (const s of ['L', 'R']) { P.setFromMatrixPosition(b['hand' + s].matrixWorld); Q.setFromMatrixPosition(b['fore' + s].matrixWorld); for (let i = 0; i <= 10; i++) { R.lerpVectors(Q, P, i / 6); if (R.distanceTo(c) > far) continue; ctx.stage.project(R, S); if (S.x > f.x - pad && S.x < f.x + f.w + pad && S.y > f.y - pad && S.y < f.y + f.h + pad) return false; } }      // от локтя до кончиков пальцев
    return true;
  }
  /** Рамка на экране: та же, но целиком видна. */
  function follow(dt) {
    aim(); const { w, h } = ctx.stage, e = SNAP.edge, x0 = Math.max(e, shot.x), x1 = Math.min(w - e, shot.x + shot.w), y0 = Math.max(e, shot.y), y1 = Math.min(h - e, shot.y + shot.h), q = dt < 0 ? 1 : 1 - Math.exp(-SNAP.follow * dt);
    rect.x = lerp(rect.x, x0, q); rect.y = lerp(rect.y, y0, q); rect.w = lerp(rect.w, x1 - x0, q); rect.h = lerp(rect.h, y1 - y0, q);
  }
  function draw(now) {
    const { w, h } = ctx.stage, e = ease.out3(k), s = lerp(SNAP.from, 1, e), W = rect.w * s, H = rect.h * s, x = rect.x - (W - rect.w) / 2, y = rect.y - (H - rect.h) / 2, a = SNAP.dim * e;
    [[0, 0, w, y], [0, y + H, w, h - y - H], [0, y, x, H], [x + W, y, w - x - W, H]].forEach(([X, Y, dw, dh], i) => { const d = el.dims[i].style; d.opacity = a.toFixed(3); d.transform = `translate(${X.toFixed(1)}px,${Y.toFixed(1)}px) scale(${Math.max(0, dw / 100).toFixed(4)},${Math.max(0, dh / 100).toFixed(4)})`; });
    [[x, y], [x + W, y], [x + W, y + H], [x, y + H]].forEach(([X, Y], i) => { const c = el.cors[i].style; c.opacity = Math.min(1, k * 1.6).toFixed(3); c.transform = `translate(${X.toFixed(1)}px,${Y.toFixed(1)}px) rotate(${i * 90}deg)`; });
  }
  /** Затвор: вышел — и стоит, где стоял. Пока рамка ограничена временем — кольцо тает, диск дышит, а касание идёт мимо кнопки: снимает тап в любом месте. */
  function knob(now, dt) {
    const ring = goal > 0 && till > t0, show = ring || !!ask; if (!show && s <= 0) return; s = clamp(s + (show ? dt / SNAP.in : -dt / SNAP.out)); const b = el.shut, f = ring ? clamp((till - now) / (till - t0)) : 0;
    b.classList.toggle('live', !!ask && !ring); b.style.opacity = Math.min(1, s * 1.6).toFixed(3); b.style.transform = `scale(${((show ? ease.back(s) : s) * (b.classList.contains('down') ? .92 : 1)).toFixed(3)})`; el.arc.style.opacity = ring ? '1' : '0'; el.arc.style.strokeDashoffset = (RING * (1 - f)).toFixed(1); el.disk.style.transform = ring ? `scale(${(1 - .075 * (.5 + .5 * Math.sin((now - t0) * 11))).toFixed(3)})` : '';
  }

  /** Снимок: игровая камера, ровно то, что в рамке. */
  function take() {
    const { done } = grab, c = ctx.stage.camera.position, yaw = ctx.stage.rig.setYaw || 0, o = ctx.heroine.group.position; grab = null; aim(); P.copy(D).multiplyScalar(-4); if (yaw) P.applyAxisAngle(U.set(0, 1, 0), -yaw); Q.copy(c).addScaledVector(D, 4); Q.x -= o.x; Q.z -= o.z;   // photo() сам доворачивает кадр на yaw и прибавляет место героини
    ctx.stage.SHOTS.snap = { pos: Q.clone().add(P).toArray(), at: Q.toArray(), fov: Math.atan(shot.tan) * 360 / Math.PI, blur: SNAP.blur };
    ctx.stage.photo(...SNAP.px, { shot: 'snap' }).then(done, (e) => { log('event', 'photo.fail', e?.message); done(null); });
  }

  // ───────────── открытка ─────────────
  function place(now) {
    const { w, h } = ctx.stage, u = clamp((now - post.t0) / SNAP.fly), e = ease.back(u), g = post.from, x = lerp(g.x + g.w / 2, w / 2, e), y = lerp(g.y + g.h / 2, h * SNAP.size[2], e), s = lerp(g.w / post.in, 1, e); el.veil.style.transform = `scale(${w / 100},${h / 100})`; el.veil.style.opacity = (SNAP.veil * smooth(0, .7, u)).toFixed(3);
    post.e.style.transform = `translate(${(x - post.w / 2).toFixed(1)}px,${(y - post.h / 2).toFixed(1)}px) scale(${s.toFixed(4)}) rotate(${(SNAP.tilt * e).toFixed(2)}deg)`; if (u >= 1 && !post.down) { post.down = true; ctx.audio?.play('tap', { gain: .7 }); ctx.haptic?.('tick'); post.again.hidden = false; post.again.animate?.([{ transform: 'translateY(90px)' }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.3,1.5,.5,1)' }); }
  }
  const scale = () => parseFloat(getComputedStyle(ctx.ui.root).getPropertyValue('--k')) || 1;
  /** Кнопка на бумаге, как у остального интерфейса. */
  function paperBtn(icon, label, fn) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn plain again'; b.innerHTML = `<svg class="ic" viewBox="0 0 24 24">${ctx.ui.ICONS?.[icon] || ''}</svg><span></span>`; b.lastChild.textContent = label; ctx.ui.press(b, fn); return b;
  }
  const api = {
    onAgain: null, onTake: null, seen,
    /** Кнопка между рамками: fn — что делает; null — убрать. */
    offer(fn) { if (fn) { build(); el.box.classList.remove('lie'); } ask = fn; },
    /** Рамка на экране. */ get on() { return goal > 0; }, /** Открытка легла: можно решать. */ get landed() { return !!post?.down; }, get rect() { return rect; }, get shot() { return shot; }, get till() { return till; },
    /** Рамка сходится на фигуре. sec — миг ограничен: под ней затвор, его кольцо тает. */
    open(now, sec = 0) {
      build(); rims = (ctx.garment.paths?.() || [{ id: 'hem' }]).map((p) => p.id).filter((id) => id === 'hem' || id === 'over'); frill = rims.length > 1 ? ctx.garment.group.getObjectByName?.('garment:bind-over') || null : null; goal = 1; k = 0; t0 = last = now; till = sec ? now + sec : 0; el.box.hidden = false; el.box.classList.remove('lie'); follow(-1); draw(now); log('event', 'frame', sec ? sec.toFixed(2) + ' с' : 'кнопка');
    },
    /** Рамка уходит, ничего не случилось. */
    shut() { goal = 0; },
    /** Высота, на которой стоит затвор, px. */
    button() { const b = el?.shut.getBoundingClientRect(), r = ctx.ui.root.getBoundingClientRect(); return b ? b.top + b.height / 2 - r.top : ctx.stage.h * .9; },
    /** Вспышка — сразу, сам кадр снимаем следующим тиком под ней: снимок тяжелее обычного кадра, и глаз этого видеть не должен. Время в этот миг почти стоит — кадр тот же. */
    shoot(now) { build(); if (!goal) api.open(now); follow(-1); goal = 0; k = 0; draw(now); white = now; el.white.hidden = false; el.white.style.opacity = '1'; return new Promise((done) => { grab = { done, skip: 1 }; }); },
    get busy() { return !!grab; },
    /** Снимок ложится открыткой: вылетает из рамки, где был пойман. */
    async card(url) {
      const im = new Image(); im.alt = ''; im.draggable = false; im.src = url; try { await im.decode(); } catch { /* покажем как есть */ } if (!el) return; taken = false; ctx.covered = true; ctx.stage.root.visible = false;      // под вспышкой она ушла в снимок: место остаётся, второй фигуры под открыткой нет, лица — тоже: реплика встаёт сверху по центру
      const { w, h } = ctx.stage, K = scale(), W = Math.round(Math.min(w * SNAP.size[0], h * SNAP.size[1] * .75)), e = document.createElement('div'), s = document.createElement('div'), i = document.createElement('i'); e.className = 'post'; s.className = 'snap'; i.append(im); s.append(i); e.append(s); e.style.width = W + 'px'; e.setAttribute('role', 'button');
      post?.e.remove(); post?.again.remove(); const again = paperBtn('camera', T(TEXT.again), () => { if (post?.down) api.onAgain?.(); }); again.hidden = true; ctx.ui.press(e, () => { if (post?.down) api.onTake?.(); }); el.box.classList.add('lie'); el.box.append(e, again); post = { e, again, w: W, h: W * 4 / 3, in: W - 18 * K, from: { x: shot.x, y: shot.y, w: shot.w, h: shot.h }, t0: last, down: false }; place(post.t0); ctx.audio?.play('whoosh', { gain: .45, rate: 1.15 });
    },
    /** Открытка улетает: «ещё раз». */
    toss() { ctx.covered = false; ctx.stage.root.visible = true; if (!post) return; const { e, again } = post, a = e.style.transform, dim = el.veil.style.opacity; post = null; again.remove(); el.veil.style.opacity = '0'; el.veil.animate?.([{ opacity: dim }, { opacity: 0 }], { duration: SNAP.wake * 1000, easing: 'ease-out' }); const x = e.animate?.([{ transform: a }, { transform: `translate(${-ctx.stage.w}px,${ctx.stage.h * .55}px) rotate(-38deg)` }], { duration: SNAP.toss * 1000, easing: 'cubic-bezier(.5,0,.9,.5)', fill: 'forwards' }); if (x) { x.onfinish = x.oncancel = () => e.remove(); } else e.remove(); },
    /** Принята: открытка лежит, пока её не накроет карточка заказа. */
    take() { taken = true; if (post) post.again.remove(); },
    update(now) {
      if (!el) return; const dt = clamp(now - last, 0, .05); last = now; if (grab && !grab.skip--) take();
      if (goal || k > 0) { k = clamp(k + (goal ? dt / SNAP.in : -dt / SNAP.out)); if (goal) follow(dt); draw(now); } knob(now, dt);
      if (!el.white.hidden) { const u = (now - white - SNAP.flash[0]) / SNAP.flash[1]; el.white.style.opacity = (1 - smooth(0, 1, u)).toFixed(3); if (u >= 1) el.white.hidden = true; }
      if (post) place(now);
    },
    clear() { const e = el, gone = !!post; goal = 0; k = 0; till = 0; grab = null; ask = null; s = 0; if (!e) return; el = null; post = null; const off = () => { e.box.remove(); if (!el) { ctx.covered = false; if (gone) ctx.stage.root.visible = true; } }; if (taken) setTimeout(off, SNAP.linger); else off(); taken = false; },
  };
  return api;
}
