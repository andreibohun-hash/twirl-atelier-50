// simd.js — быстрые ядра без сборщика: текст на языке вроде C прямо в браузере становится WebAssembly SIMD, четыре числа разом.
//
//   const K = build(`fn scale(int p, int end, float k) { for (int i = p; i < end; i += 16) { put4(i, f4(i) * k); } }`, { consts: { … }, memory });
//   K && K.scale(0, 4096, 2)          null — браузер не умеет, считает обычный JS
//
// Типы: int, float, vec (четыре float), маски — тоже vec. Число с точкой — float, без точки — int; float рядом с vec размножается сам.
// Операторы: + − * / % << >> & | ! < <= > >= == != и присваивания с ними; && и || — без короткого пути.
// Память: f4(a) f1(a) i1(a) x4(a) — четвёрка, float, int, один float во все дорожки; put4 put1 — запись. Адреса в байтах, постоянная часть адреса уходит в саму команду.
// Дорожки: lane(v, k) ilane(v, k) set(v, k, x) shuf(a, b, i, j, k, l); выбор sel(маска, да, нет); any(m), andnot(a, b) = a и не b; round-trip: int(x) float(i) ints(v) floats(v).
// Слова: fn, for, while, if / else, continue, break, return. Функция без возврата — void.

const T = { int: 'i', float: 'f', vec: 'v' }, CODE = { i: 0x7f, f: 0x7d, v: 0x7b };
const BIN = {
  i: { '+': [0x6a], '-': [0x6b], '*': [0x6c], '/': [0x6d], '%': [0x6f], '&': [0x71], '|': [0x72], '&&': [0x71], '||': [0x72], '<<': [0x74], '>>': [0x75], '==': [0x46], '!=': [0x47], '<': [0x48], '>': [0x4a], '<=': [0x4c], '>=': [0x4e] },
  f: { '+': [0x92], '-': [0x93], '*': [0x94], '/': [0x95], '==': [0x5b], '!=': [0x5c], '<': [0x5d], '>': [0x5e], '<=': [0x5f], '>=': [0x60] },
  v: { '+': [0xfd, 228, 1], '-': [0xfd, 229, 1], '*': [0xfd, 230, 1], '/': [0xfd, 231, 1], '==': [0xfd, 65], '!=': [0xfd, 66], '<': [0xfd, 67], '>': [0xfd, 68], '<=': [0xfd, 69], '>=': [0xfd, 70], '&': [0xfd, 78], '|': [0xfd, 80] },
};
const COMPARE = new Set(['==', '!=', '<', '>', '<=', '>=']), RANK = { '||': 1, '&&': 2, '|': 3, '&': 4, '==': 5, '!=': 5, '<': 6, '>': 6, '<=': 6, '>=': 6, '<<': 7, '>>': 7, '+': 8, '-': 8, '*': 9, '/': 9, '%': 9 };
// одинаковые по смыслу функции для float и vec
const MATH = { sqrt: { f: [0x91], v: [0xfd, 227, 1] }, abs: { f: [0x8b], v: [0xfd, 224, 1] }, floor: { f: [0x8e], v: [0xfd, 104] }, min: { f: [0x96], v: [0xfd, 232, 1] }, max: { f: [0x97], v: [0xfd, 233, 1] } };
const LOAD = { f4: ['v', [0xfd, 0]], x4: ['v', [0xfd, 9]], f1: ['f', [0x2a]], i1: ['i', [0x28]] }, STORE = { put4: ['v', [0xfd, 11]], put1: ['f', [0x38]] };

const uleb = (n, o) => { n >>>= 0; do { const b = n & 127; n >>>= 7; o.push(n ? b | 128 : b); } while (n); }, sleb = (n, o) => { n |= 0; for (;;) { const b = n & 127; n >>= 7; if (n === 0 && !(b & 64) || n === -1 && b & 64) { o.push(b); return; } o.push(b | 128); } };
const F32 = new Float32Array(1), B32 = new Uint8Array(F32.buffer), put = (o, a) => { for (let i = 0; i < a.length; i++) o.push(a[i]); };
const int = (v) => ({ op: 'const', t: 'i', v: v | 0 }), flt = (v) => ({ op: 'const', t: 'f', v });

/** Текст → байты модуля. consts — имена, известные заранее: целые — адреса и размеры, дробные — числа. */
export function compile(src, consts = {}) {
  const LEX = /(?:\s|\/\/[^\n]*)*(?:(\d*\.\d+(?:e-?\d+)?|\d+\.|\d+e-?\d+|\d+)|([A-Za-z_]\w*)|(\+=|-=|\*=|\/=|<<|>>|<=|>=|==|!=|&&|\|\||[-+*/%<>=!&|;,(){}]))/y, toks = []; let at = 0;
  for (;;) { LEX.lastIndex = at; const m = LEX.exec(src); if (!m) { const rest = src.slice(at).replace(/\/\/[^\n]*/g, '').trim(); if (rest) throw new SyntaxError('ядро: не понял «' + rest.slice(0, 40) + '»'); break; } at = LEX.lastIndex; toks.push(m[1] ? { n: m[1], at } : { s: m[2] || m[3], id: !!m[2], at }); }
  let p = 0; const die = (what) => { const q = toks[p] || toks[toks.length - 1]; throw new SyntaxError(`ядро, строка ${src.slice(0, q.at).split('\n').length}: ${what}, рядом «${q.s || q.n}»`); };
  const is = (s) => toks[p] && toks[p].s === s, eat = (s) => (is(s) ? (p++, true) : false), need = (s) => { if (!eat(s)) die('жду «' + s + '»'); }, name = () => { const q = toks[p++]; if (!q || !q.id) { p--; die('жду имя'); } return q.s; };
  const fns = [], byName = new Map(); let vars, locals, code, depth, loops, ret;

  // ───── выражения: дерево, потом команды ─────
  const node = (op, a, b) => {
    if (a.t !== b.t) { if (a.t === 'v' && b.t === 'f') b = { op: 'splat', t: 'v', a: b }; else if (a.t === 'f' && b.t === 'v') a = { op: 'splat', t: 'v', a }; else die(`разные типы у «${op}»: ${a.t} и ${b.t}`); }
    if (!BIN[a.t][op]) die(`нет «${op}» для ${a.t}`);
    if (a.op === 'const' && b.op === 'const' && !COMPARE.has(op)) { const x = a.v, y = b.v, r = { '+': x + y, '-': x - y, '*': a.t === 'i' ? Math.imul(x, y) : x * y, '/': a.t === 'i' ? (x / y) | 0 : x / y, '<<': x << y, '>>': x >> y, '&': x & y, '|': x | y, '%': x % y }[op]; if (r !== undefined) return a.t === 'i' ? int(r) : flt(r); }
    return { op, t: COMPARE.has(op) && a.t !== 'v' ? 'i' : a.t, k: a.t, a, b };
  };
  const args = () => { const a = []; if (!is(')')) do a.push(expr()); while (eat(',')); need(')'); return a; }, wide = (x) => (x.t === 'f' ? { op: 'splat', t: 'v', a: x } : x), whole = (x) => (x.op === 'const' && x.t === 'i' ? x.v : die('жду постоянное целое'));
  function call(f) {
    const a = args(), [x, y, z] = a;
    if (LOAD[f]) return { op: 'load', t: LOAD[f][0], c: LOAD[f][1], a: x };
    if (MATH[f]) { if (!y) return { op: 'un', t: x.t, c: MATH[f][x.t], a: x }; const v = x.t === 'v' || y.t === 'v'; return { op: 'two', t: v ? 'v' : x.t, c: MATH[f][v ? 'v' : x.t], a: v ? wide(x) : x, b: v ? wide(y) : y }; }
    switch (f) {
      case 'splat': return wide(x);
      case 'sel': if (x.t === 'v') return { op: 'sel', t: 'v', a: wide(y), b: wide(z), m: x }; if (y.t !== z.t) die('sel: разные типы'); return { op: 'pick', t: y.t, a: y, b: z, m: x };
      case 'any': return { op: 'un', t: 'i', c: [0xfd, 83], a: x };
      case 'andnot': return { op: 'two', t: 'v', c: [0xfd, 79], a: x, b: y };
      case 'lane': return { op: 'un', t: 'f', c: [0xfd, 31, whole(y)], a: x };
      case 'ilane': return { op: 'un', t: 'i', c: [0xfd, 27, whole(y)], a: x };
      case 'set': return { op: 'two', t: 'v', c: [0xfd, 32, whole(y)], a: x, b: z };
      case 'shuf': return { op: 'two', t: 'v', c: [0xfd, 13, ...a.slice(2).flatMap((q) => { const k = whole(q) * 4; return [k, k + 1, k + 2, k + 3]; })], a: x, b: y };
      case 'int': return { op: 'un', t: 'i', c: [0xfc, 0], a: x };
      case 'float': return x.op === 'const' ? flt(x.v) : { op: 'un', t: 'f', c: [0xb2], a: x };
      case 'ints': return { op: 'un', t: 'v', c: [0xfd, 248, 1], a: x };
      case 'floats': return { op: 'un', t: 'v', c: [0xfd, 250, 1], a: x };
    }
    const F = byName.get(f); if (!F) die('нет функции ' + f); if (F.args.length !== a.length) die(f + ': жду ' + F.args.length + ' чисел'); return { op: 'call', t: F.ret, i: F.i, args: a.map((q, i) => (F.args[i] === 'v' ? wide(q) : q.t === F.args[i] ? q : die(f + ': число ' + (i + 1) + ' не того типа'))) };
  }
  function unary() {
    if (eat('-')) { const a = unary(); return a.op === 'const' ? (a.t === 'i' ? int(-a.v) : flt(-a.v)) : a.t === 'i' ? node('-', int(0), a) : { op: 'un', t: a.t, c: a.t === 'f' ? [0x8c] : [0xfd, 225, 1], a }; }
    if (eat('!')) { const a = unary(); return { op: 'un', t: a.t, c: a.t === 'v' ? [0xfd, 77] : [0x45], a }; } if (eat('(')) { const a = expr(); need(')'); return a; }
    const q = toks[p++]; if (!q) die('выражение оборвалось'); if (q.n) return /[.e]/.test(q.n) ? flt(+q.n) : int(+q.n); if (!q.id) { p--; die('жду число или имя'); } if (eat('(')) return call(q.s);
    const v = vars.get(q.s); if (v) return { op: 'get', t: v.t, i: v.i }; if (q.s in consts) { const c = consts[q.s]; return Number.isInteger(c) && !(consts.floats && consts.floats.has(q.s)) ? int(c) : flt(c); } p--; return die('не знаю имени ' + q.s);
  }
  function expr(rank = 1) { let a = unary(); for (;;) { const s = toks[p] && toks[p].s, r = RANK[s]; if (!r || r < rank) return a; p++; a = node(s, a, expr(r + 1)); } }

  /** Адрес: постоянная часть — отдельно, она едет в команде и ничего не стоит. */
  const base = (a) => { if (a.op === 'const') return [null, a.v]; if (a.op === '+' && a.t === 'i') { const [x, c] = base(a.a), [y, d] = base(a.b); return [x && y ? { op: '+', t: 'i', k: 'i', a: x, b: y } : x || y, c + d]; } if (a.op === '-' && a.t === 'i' && a.b.op === 'const') { const [x, c] = base(a.a); return [x, c - a.b.v]; } return [a, 0]; };
  const address = (a) => { if (a.t !== 'i') die('адрес — целое'); let [x, c] = base(a); if (c < 0) { x = x ? { op: '+', t: 'i', k: 'i', a: x, b: int(c) } : int(c); c = 0; } emit(x || int(0)); return c; }, mem = (c, off) => { put(code, c); code.push(2); uleb(off, code); };
  function emit(e) {
    switch (e.op) {
      case 'const': if (e.t === 'i') { code.push(0x41); sleb(e.v, code); } else { code.push(0x43); F32[0] = e.v; put(code, B32); } return;
      case 'get': code.push(0x20); uleb(e.i, code); return;
      case 'load': mem(e.c, address(e.a)); return;
      case 'splat': if (e.a.op === 'const') { code.push(0xfd, 12); F32[0] = e.a.v; for (let i = 0; i < 4; i++) put(code, B32); } else { emit(e.a); code.push(0xfd, 19); } return;
      case 'un': emit(e.a); put(code, e.c); return;
      case 'two': emit(e.a); emit(e.b); put(code, e.c); return;
      case 'sel': emit(e.a); emit(e.b); emit(e.m); code.push(0xfd, 82); return;
      case 'pick': emit(e.a); emit(e.b); emit(e.m); code.push(0x1b); return;
      case 'call': e.args.forEach(emit); code.push(0x10); uleb(e.i, code); return;
      default: emit(e.a); emit(e.b); put(code, BIN[e.k][e.op]);
    }
  }

  // ───── предложения ─────
  const local = (n, t) => { const v = { t, i: locals.length }; locals.push(t); vars.set(n, v); return v; }, fit = (e, t) => (e.t === t ? e : t === 'v' && e.t === 'f' ? wide(e) : die(`жду ${t}, вышло ${e.t}`)), store = (v, e) => { emit(fit(e, v.t)); code.push(0x21); uleb(v.i, code); };
  const jump = (to) => { code.push(0x0c); uleb(depth - to, code); }, truth = () => { const e = expr(); if (e.t !== 'i') die('условие — целое или any(маска)'); return e; };
  function simple() {                      // объявление или присваивание
    const q = toks[p]; if (q.id && T[q.s]) { const t = T[q.s]; p++; do { const n = name(); need('='); const e = expr(); store(local(n, t), e); } while (eat(',')); return; }
    const n = name(); if (eat('(')) { if (STORE[n]) { const [t, c] = STORE[n], a = args(); if (a.length !== 2) die(n + ': адрес и число'); const off = address(a[0]); emit(fit(a[1], t)); mem(c, off); return; } const e = call(n); emit(e); if (e.t) code.push(0x1a); return; }
    const v = vars.get(n); if (!v) die('не объявлено: ' + n); const s = toks[p++].s; if (s === '=') { store(v, expr()); return; } if (!/^[-+*/]=$/.test(s)) { p--; die('жду присваивание'); } store(v, node(s[0], { op: 'get', t: v.t, i: v.i }, expr()));
  }
  function block() { need('{'); const was = vars; vars = new Map(vars); while (!eat('}')) statement(); vars = was; }
  const body = () => (is('{') ? block() : statement());
  function loop(cond, step) {              // block { loop { условие → наружу; block { тело } шаг; обратно } }
    code.push(0x02, 0x40, 0x03, 0x40); depth += 2; const out = depth - 1, top = depth; if (cond) { emit(cond); code.push(0x45, 0x0d); uleb(1, code); } code.push(0x02, 0x40); depth++; loops.push({ out, next: depth }); body(); loops.pop(); code.push(0x0b); depth--; if (step) { const back = p; p = step; simple(); p = back; } jump(top); code.push(0x0b, 0x0b); depth -= 2;
  }
  function statement() {
    if (is('{')) { block(); return; } if (eat(';')) return;
    if (eat('if')) { need('('); const e = truth(); need(')'); emit(e); code.push(0x04, 0x40); depth++; body(); if (eat('else')) { code.push(0x05); body(); } code.push(0x0b); depth--; return; }
    if (eat('while')) { need('('); const e = truth(); need(')'); loop(e); return; }
    if (eat('for')) { const was = vars; vars = new Map(vars); need('('); if (!eat(';')) { simple(); need(';'); } const e = is(';') ? null : truth(); need(';'); const step = is(')') ? 0 : p; for (let d = 0; d || !is(')'); p++) { if (is('(')) d++; else if (is(')')) d--; } need(')'); loop(e, step); vars = was; return; }
    if (eat('continue')) { need(';'); jump(loops[loops.length - 1].next); return; } if (eat('break')) { need(';'); jump(loops[loops.length - 1].out); return; }
    if (eat('return')) { if (!is(';')) emit(fit(expr(), ret)); need(';'); code.push(0x0f); return; } simple(); need(';');
  }
  while (p < toks.length) {
    need('fn'); const n = name(); vars = new Map(); locals = []; code = []; depth = 0; loops = []; need('('); const a = []; if (!is(')')) do { const t = T[name()]; if (!t) { p--; die('жду тип'); } a.push(t); local(name(), t); } while (eat(',')); need(')'); ret = is('{') ? null : T[name()]; const F = { n, args: a, ret, i: fns.length }; byName.set(n, F); fns.push(F); block(); if (ret) code.push(0x00); F.locals = locals.slice(a.length); F.code = code;
  }

  // ───── модуль ─────
  const out = [0, 0x61, 0x73, 0x6d, 1, 0, 0, 0], section = (id, list, write) => { const b = []; uleb(list.length, b); list.forEach((x, i) => write(x, b, i)); out.push(id); uleb(b.length, out); put(out, b); }, text = (s, b) => { uleb(s.length, b); for (const c of s) b.push(c.charCodeAt(0)); };
  section(1, fns, (F, b) => { b.push(0x60); uleb(F.args.length, b); for (const t of F.args) b.push(CODE[t]); if (F.ret) b.push(1, CODE[F.ret]); else b.push(0); });
  section(2, [0], (_, b) => { text('js', b); text('mem', b); b.push(2, 0); uleb(1, b); }); section(3, fns, (F, b) => uleb(F.i, b)); section(7, fns, (F, b) => { text(F.n, b); b.push(0); uleb(F.i, b); });
  section(10, fns, (F, b) => { const c = [], groups = []; for (const t of F.locals) { const g = groups[groups.length - 1]; if (g && g.t === t) g.n++; else groups.push({ t, n: 1 }); } uleb(groups.length, c); for (const g of groups) { uleb(g.n, c); c.push(CODE[g.t]); } put(c, F.code); c.push(0x0b); uleb(c.length, b); put(b, c); });
  return Uint8Array.from(out);
}

/** Умеет ли браузер: одна команда SIMD в пустой функции. */
let able; export const noSimd = () => { able = false; };          // считать всё обычным JS — для проверок; звать до создания платья
export const simd = () => { if (able === undefined) { try { able = typeof WebAssembly === 'object' && WebAssembly.validate(compile('fn a() float { vec v = splat(1.); return lane(v * v, 0); }')); } catch { able = false; } } return able; };
export const pages = (bytes) => new WebAssembly.Memory({ initial: Math.ceil(bytes / 65536) });

/** Собрать ядра над памятью. null — не умеет или нельзя (правила страницы, старый браузер): считает обычный JS. ready(K) — если собралось не сразу. */
export function build(src, { consts, memory, ready }) {
  if (!simd()) return null; const bytes = compile(src, consts), env = { js: { mem: memory } };
  try { return new WebAssembly.Instance(new WebAssembly.Module(bytes), env).exports; } catch (e) { if (e instanceof WebAssembly.CompileError && !/disallowed/.test(e.message)) { console.warn('ядро не собралось: ' + e.message); return null; } }
  WebAssembly.instantiate(bytes, env).then((r) => ready && ready(r.instance.exports)).catch(() => {}); return null;   // иным браузерам большой модуль на главном потоке можно только не спеша
}
