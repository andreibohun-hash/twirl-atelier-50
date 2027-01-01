// glass.js — зеркальце: фигура в платье в маленькой картинке, пока на экране другое место (стол раскроя).
// Свет, комната и фон — мастерской, карта тени своя: стол и его тени этого не замечают. Пола, сияния и отражений нет.
// Рисуется только по просьбе и не чаще RATE раз в секунду; просьба, попавшая в паузу, не теряется — её выполнит ближайший кадр.
import * as THREE from 'three';
import { log } from '../util.js';
import { DEEP } from './set.js';

const RATE = { high: 12, mid: 12, low: 6 };      // раз в секунду
const SHADE = 4;                                 // карта тени — раз в столько перерисовок: фигура почти стоит, едет только рисунок
const SHADOW = { px: 640, r: .78 };              // тексели и полуширина, м: тень только от того, что видно в кадре
const VIEW = { pos: [0, 1.33, 2.95], at: [0, 1.255, 0], fov: 18 };   // от макушки до бёдер: лицо и лиф целиком
const BACK = { at: [.50, .74], w: .60, k: .92, vig: .85 };           // кусок размытой мастерской за спиной: центр и ширина в долях задника, яркость, виньетка
const PLATE = 1080 / 2340;

const backVS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, .99999, 1. ); }';
const backFS = `varying vec2 vUv; uniform sampler2D t; uniform vec4 uBox; uniform vec2 uK;
void main() { vec2 q = vUv - .5; gl_FragColor = vec4( texture2D( t, uBox.xy + q * uBox.zw ).rgb * uK.x * ( 1. - uK.y * dot( q, q ) ), 1. ); }`;

/**
 * @param c.lamps(lights, dirs) — поставить источникам свет мастерской; c.room() — её комната для отражений; c.plate() — её размытый задник;
 * c.bake — безопасный режим (safe.js): тени нет, цвет ставят сами материалы; c.glare — во сколько раз комната темнее настоящей; c.samples — сэмплы цели;
 * c.depth(light, n) — завести карту тени; c.prime(scene, camera) — сосчитать источники до первого кадра (shaders/prove.js); c.form — uniform формы фигуры, общий с тканями.
 */
export function createGlass({ renderer, root, tri, post, form, tier, lamps, room, plate, depth, prime, bake = null, glare = 1, samples = 4 }) {
  const scene = new THREE.Scene(), key = new THREE.DirectionalLight(), fill = new THREE.DirectionalLight(), rim = new THREE.DirectionalLight(), hemi = new THREE.HemisphereLight(), dir = { key: new THREE.Vector3(), fill: new THREE.Vector3(), rim: new THREE.Vector3() };
  const U = { t: { value: null }, uBox: { value: new THREE.Vector4() }, uK: { value: new THREE.Vector2(BACK.k * (bake ? DEEP : 1), BACK.vig) } };
  const back = new THREE.Mesh(tri, new THREE.ShaderMaterial({ name: 'glass.back', uniforms: U, vertexShader: backVS, fragmentShader: backFS, depthWrite: false, toneMapped: false })); back.frustumCulled = false; back.renderOrder = 900;
  scene.name = 'glass'; key.name = 'glass.key'; key.castShadow = !bake; scene.environmentIntensity = glare; scene.add(key, key.target, fill, rim, hemi, back); scene.children.push(root);   // root остаётся ребёнком главной сцены: здесь его только обходят
  const list = [], black = new THREE.Color(0), f0 = new THREE.Vector4(), at = new THREE.Vector3(); let lit = false;

  function light(g) {
    if (!lit) { lit = true; prime(scene, g.camera); lamps({ key, fill, rim, hemi }, dir); fill.position.copy(dir.fill); rim.position.copy(dir.rim); if (!bake) depth(key, SHADOW.px); key.shadow.normalBias = .0036; key.shadow.bias = -.00045; key.shadow.radius = 2.2; }
    key.target.position.copy(g.at); key.position.copy(g.at).addScaledVector(dir.key, 6); const c = key.shadow.camera, r = SHADOW.r; if (c.right !== r) { c.left = c.bottom = -r; c.right = c.top = r; c.near = .5; c.far = 12; c.updateProjectionMatrix(); }
  }
  /** Зеркалец больше нет — карта тени уходит с видеокарты. */
  function dim() { const m = key.shadow.map; lit = false; key.shadow.map = null; m?.depthTexture?.dispose(); m?.dispose(); }
  /** Одета ли клиентка: платье показано и хотя бы раз построено. Раздетую фигуру зеркальце не показывает никогда. */
  const dressed = () => { const b = root.getObjectByName('garment:bodice'); return !!b && b.parent.visible && b.geometry.attributes.position?.array[1] > 0; };
  /** Нарисовать сейчас. Всё чужое состояние — видимость фигуры, форма, цель — возвращаем. */
  function shoot(g, now) {
    g.want = false; g.last = now; light(g); const seen = root.visible, kids = root.children; let x = 0, z = 0, far = 0; for (let i = 0; i < kids.length; i++) { const p = kids[i].position, d = p.x * p.x + p.z * p.z; if (d > far) { far = d; x = p.x; z = p.z; } }
    const on = dressed(); if (!on && !g.bare) log('event', 'glass', 'платье не построено'); g.bare = !on; if (!on) g.want = true;
    f0.copy(form.value); form.value.set(x, z, 1, 0); root.visible = on; U.t.value = plate(); U.uBox.value.set(BACK.at[0], BACK.at[1], BACK.w, BACK.w * PLATE * g.h / g.w); scene.environment = room();
    renderer.shadowMap.needsUpdate = on && !bake ? g.shots++ % SHADE === 0 : false; const to = bake && g.page ? g.out : g.rt; if (to === g.out && g.busy) { g.want = true; root.visible = seen; form.value.copy(f0); return; } bake?.set(post.uniforms, g.w, g.h, !!g.page); renderer.setRenderTarget(to); renderer.setClearColor(black, 1); renderer.clear(); renderer.render(scene, g.camera); renderer.shadowMap.needsUpdate = false;
    form.value.copy(f0); root.visible = seen; if (g.page) develop(g); renderer.setRenderTarget(null);
  }
  /** Холст для интерфейса: тон и цвет места — тем же итоговым проходом, чтение без остановки видеокарты (картинка отстаёт на кадр-два). */
  function develop(g) {
    if (g.busy) { g.want = true; return; } const { w, h, page } = g; if (!bake) post.render(g.rt, g.out, false); g.busy = true;
    renderer.readRenderTargetPixelsAsync(g.out, 0, 0, w, h, g.buf).then(() => { const n = w * 4, d = page.im.data; for (let y = 0; y < h; y++) d.set(g.buf.subarray((h - 1 - y) * n, (h - y) * n), y * n); page.g.putImageData(page.im, 0, 0); }).catch(() => {}).then(() => { g.busy = false; });
  }

  return {
    back,   // фон зеркальца: программа своя, собрать её заранее — дело пробы (stage.warm)
    /**
     * Завести зеркальце. w, h — точки картинки (не CSS px). camera — { pos, at, fov } или готовая THREE-камера; без неё — лицо и лиф.
     * → { texture, canvas, draw, dispose }: texture — линейная, для предмета в сцене; canvas — живой холст для интерфейса, чтение включается, когда его взяли.
     */
    make({ camera = null, w = 220, h = 280 } = {}) {
      const v = camera && !camera.isCamera ? { ...VIEW, ...camera } : VIEW, cam = camera?.isCamera ? camera : new THREE.PerspectiveCamera(v.fov, w / h, .1, 20); if (!camera?.isCamera) { cam.position.set(...v.pos); cam.lookAt(...v.at); } cam.name ||= 'mirror';   // по этому имени платье отдаёт лёгкую сетку, без бусин и кантов: в картинке 220 px разницы нет, а треугольников вдвое-вчетверо меньше
      const rt = new THREE.WebGLRenderTarget(w, h, { ...(bake ? { colorSpace: THREE.SRGBColorSpace } : { type: THREE.HalfFloatType }), samples, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); rt.texture.name = 'glass';
      const g = { w, h, rt, camera: cam, at: at.clone().set(...(camera?.isCamera ? VIEW.at : v.at)), want: false, last: -9, shots: 0, busy: false, bare: false, page: null, out: null, buf: null }; list.push(g);
      return {
        texture: rt.texture, camera: cam, w, h,
        /** Попросить перерисовать; можно звать каждый кадр. draw(true) — сразу, вместе с тенью: первый показ, новая ткань или поза. */
        draw(now = false, shade = true) { if (now) { g.shots = shade ? 0 : 1; shoot(g, g.last); } else g.want = true; },   // shade: false — без тени: прогрев разводит свет и тень по кадрам
        get canvas() {
          if (!g.page) { const c = document.createElement('canvas'); c.width = w; c.height = h; const q = c.getContext('2d'); g.page = { c, g: q, im: q.createImageData(w, h) }; g.out = new THREE.WebGLRenderTarget(w, h, bake ? { samples: 4 } : { depthBuffer: false }); g.buf = new Uint8Array(w * h * 4); g.want = true; }
          return g.page.c;
        },
        dispose() { const i = list.indexOf(g); if (i >= 0) list.splice(i, 1); rt.dispose(); g.out?.dispose(); if (!list.length) dim(); },
      };
    },
    /** Раз в кадр: выполнить одну просьбу, если пауза прошла. На слабом уровне — не в тот кадр, где обновляется тень места. */
    tick(now, frame) {
      const q = tier(); if (q === 'low' && !(frame & 1)) return;
      for (let i = 0; i < list.length; i++) { const g = list[i]; if (!g.want || now - g.last < 1 / RATE[q] && now >= g.last) continue; shoot(g, now); return; }
    },
    /** После потери контекста: карту тени завести заново, картинки перерисовать. */
    restore() { lit = false; key.shadow.map = null; for (const g of list) { g.shots = 0; g.want = true; g.busy = false; } },
  };
}
