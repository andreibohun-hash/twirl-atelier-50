// ledger.js — видеопамять: честный счёт и то, чего three держит зря. Сколько байт заняла вещь, знает только сам WebGL: three считает предметы, а не байты.
// Слушаем заведение и удаление; рисования это не касается. Имена даём, когда спросили: у целей — имя их текстуры, у текстур — своё, сетки — по предметам сцены.
const BPP = { 0x8229: 1, 0x822B: 2, 0x8051: 4, 0x8058: 4, 0x8C41: 4, 0x8C43: 4, 0x822D: 2, 0x822F: 4, 0x881A: 8, 0x881B: 8, 0x8C3A: 4, 0x8C3D: 4, 0x8814: 16, 0x822E: 4, 0x8230: 8, 0x8059: 4, 0x81A5: 2, 0x81A6: 4, 0x8CAC: 4, 0x88F0: 4, 0x8CAD: 8, 0x8D62: 2, 0x8056: 2 };   // внутренний формат → байт на точку
const NAME = { 0x8229: 'R8', 0x8058: 'RGBA8', 0x8C43: 'sRGBA8', 0x881A: 'RGBA16F', 0x8C3A: 'R11G11B10F', 0x81A5: 'D16', 0x81A6: 'D24', 0x8CAC: 'D32F', 0x88F0: 'D24S8', 0x8814: 'RGBA32F', 0x822D: 'R16F', 0x822F: 'RG16F' };
const MB = 1 / 1048576;

/** Ставить сразу после создания renderer. */
export function createLedger(renderer) {
  const gl = renderer.getContext(), book = new Map(), targets = new Set(), cube = (t) => t >= 0x8515 && t <= 0x851A, bpp = (f) => BPP[f] || 4;
  const hook = (n, f) => { const o = gl[n]; gl[n] = function (...a) { const r = o.apply(gl, a); f(...a); return r; }; };
  const tex = (t) => gl.getParameter(t === gl.TEXTURE_CUBE_MAP || cube(t) ? gl.TEXTURE_BINDING_CUBE_MAP : t === gl.TEXTURE_3D ? gl.TEXTURE_BINDING_3D : t === gl.TEXTURE_2D_ARRAY ? gl.TEXTURE_BINDING_2D_ARRAY : gl.TEXTURE_BINDING_2D);   // отвечает сам браузер, видеокарту не спрашивает
  const put = (x, o) => { if (x) book.set(x, o); };
  hook('texStorage2D', (t, l, f, w, h) => put(tex(t), { k: 'tex', b: w * h * bpp(f) * (l > 1 ? 4 / 3 : 1) * (t === gl.TEXTURE_CUBE_MAP ? 6 : 1), w, h, f }));
  hook('texStorage3D', (t, l, f, w, h, d) => put(tex(t), { k: 'tex', b: w * h * d * bpp(f) * (l > 1 ? 4 / 3 : 1), w, h, f }));
  hook('texImage2D', (t, l, f, w, h, ...r) => { if (l === 0 && r.length > 1 && !cube(t)) put(tex(t), { k: 'tex', b: w * h * bpp(f), w, h, f }); });
  hook('renderbufferStorage', (t, f, w, h) => put(gl.getParameter(gl.RENDERBUFFER_BINDING), { k: 'buf', b: w * h * bpp(f), w, h, f }));
  hook('renderbufferStorageMultisample', (t, s, f, w, h) => put(gl.getParameter(gl.RENDERBUFFER_BINDING), { k: 'buf', b: w * h * bpp(f) * Math.max(1, s), w, h, f, s }));
  hook('bufferData', (t, d) => put(gl.getParameter(t === gl.ELEMENT_ARRAY_BUFFER ? gl.ELEMENT_ARRAY_BUFFER_BINDING : t === gl.UNIFORM_BUFFER ? gl.UNIFORM_BUFFER_BINDING : gl.ARRAY_BUFFER_BINDING), { k: 'geo', b: typeof d === 'number' ? d : d?.byteLength || 0 }));
  for (const n of ['deleteTexture', 'deleteRenderbuffer', 'deleteBuffer']) hook(n, (x) => book.delete(x));
  // Цели узнаём в лицо: каждая хоть раз побывала у renderer. Заодно снимаем лишнее. Глубина нужна, только пока рисуем: three держит у цели с MSAA вторую, сведённую, и каждый кадр её копирует —
  // это 5 МБ и проход по всему кадру впустую. (invalidateFramebuffer пробовали: глубина — без разницы, цвет — дороже на 0,4 мс.)
  const bind = renderer.setRenderTarget;
  function meet(rt) { targets.add(rt); rt.addEventListener('dispose', function gone() { targets.delete(rt); rt.removeEventListener('dispose', gone); }); if (rt.samples > 0) { rt.resolveDepthBuffer = false; renderer.initRenderTarget(rt); shed(rt); } }
  /** Отпустить глубину у сведённой картинки: рисуют в неё или никогда, или больше не будут. */
  function shed(rt) { const p = renderer.properties.get(rt), d = p.__webglDepthbuffer; if (!d || Array.isArray(d)) return rt; renderer.state.bindFramebuffer(gl.FRAMEBUFFER, p.__webglFramebuffer); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, null); renderer.state.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteRenderbuffer(d); delete p.__webglDepthbuffer; return rt; }
  renderer.setRenderTarget = function (rt, ...a) { if (rt && !targets.has(rt)) meet(rt); return bind.call(this, rt, ...a); };

  return {
    book, shed, clear() { book.clear(); targets.clear(); },
    /** maps — текстуры, которым есть у кого спросить имя; scene — чьи сетки назвать; screen — байты самого холста. → { total, targets, textures, meshes, screen, count, top: [{ name, mb, size, what }] }, МБ. */
    sum({ maps = [], scene, screen = 0, n = 10 }) {
      const P = renderer.properties, own = new Map(), named = new Map(), row = new Map(), S = { targets: 0, textures: 0, meshes: 0 }, note = (name, b, size, f) => { const r = row.get(name) || { name, b: 0, size, what: [] }; r.b += b; if (f && !r.what.includes(f)) r.what.push(f); row.set(name, r); };
      for (const rt of targets) { const p = P.get(rt), name = rt.texture.name || 'цель ' + rt.width + '×' + rt.height, all = [p.__webglColorRenderbuffer, p.__webglDepthRenderbuffer, p.__webglDepthbuffer].flat(); for (const t of [...rt.textures, rt.depthTexture]) if (t) all.push(P.get(t).__webglTexture); for (const x of all) if (x) own.set(x, name); }
      for (const t of maps) { const x = P.get(t).__webglTexture; if (x) named.set(x, t.name || (t.image?.src || '').split('/').pop() || 'текстура'); }
      for (const [x, o] of book) { const name = own.get(x), f = (NAME[o.f] || (o.f ? '0x' + o.f.toString(16) : '')) + (o.s ? '×' + o.s : ''), part = o.k === 'geo' ? 'meshes' : name || o.k === 'buf' ? 'targets' : 'textures'; S[part] += o.b; if (o.k !== 'geo') note(name || named.get(x) || 'без имени ' + o.w + '×' + o.h + ' ' + f, o.b, o.w + '×' + o.h, f); }
      // сетки: у буфера имени не узнать, поэтому по предметам — сколько весят их массивы
      let rest = S.meshes; const seen = new Set(), weigh = (a) => { const x = a?.isInterleavedBufferAttribute ? a.data : a; if (!x?.array || seen.has(x)) return 0; seen.add(x); return x.array.byteLength; };
      scene?.traverse((o) => { const g = o.geometry; if (!g) return; let b = weigh(g.index) + weigh(o.instanceMatrix) + weigh(o.instanceColor); for (const k in g.attributes) b += weigh(g.attributes[k]); if (b > 3e5 && b <= rest) { rest -= b; note('сетка ' + (o.name || o.parent?.name || '?'), b, (g.attributes.position?.count || 0) + ' вершин'); } }); if (rest) note('сетки прочие', rest, '');
      const mb = (b) => +(b * MB).toFixed(1); return { total: mb(S.targets + S.textures + S.meshes + screen), targets: mb(S.targets), textures: mb(S.textures), meshes: mb(S.meshes), screen: mb(screen), count: book.size, top: [...row.values()].sort((a, b) => b.b - a.b).slice(0, n).map((r) => ({ name: r.name, mb: mb(r.b), size: r.size, what: r.what.join('+') })) };
    },
  };
}
