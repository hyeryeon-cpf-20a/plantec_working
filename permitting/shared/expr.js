// 규칙 엔진 조건식 (3치 논리: TRUE / FALSE / UNKNOWN)
//
// 문법 예:
//   fluid.code in ['NH3', 'H2'] and agg.storage_kg >= 1000
//   asset.kind == 'LINE' and asset.pipe_install == '지하매설'
//   not exists(asset.design_pressure) or asset.design_pressure >= 1
//   asset.roles contains '저장'
//
// 연산자 : or, and, not, ==, !=, >, >=, <, <=, in, not in, contains, +, -, *, /
// 함수   : exists(x), coalesce(a, b, ...), min, max, lower, upper, if(조건, 참값, 거짓값), round(x, 자릿수), floor, ceil, abs, sqrt, cbrt, pow(x, y)
// 변수가 없거나 값이 비어 있으면 UNKNOWN 이 되며, 판정 엔진은 이를 "추가 정보 필요"로 처리한다.

export const UNKNOWN = Symbol('UNKNOWN');

const KEYWORDS = new Set(['and', 'or', 'not', 'in', 'contains', 'true', 'false', 'null']);
// 컨텍스트 함수: 판정 엔진이 ctx.__fn 으로 제공 (혼합유체 성분량 등)
export const CTX_FUNCS = ['comp_kg', 'comp_pct', 'ratio_sum'];
const FUNCS = new Set(['exists', 'coalesce', 'min', 'max', 'lower', 'upper', 'if', 'round', 'floor', 'ceil', 'abs', 'sqrt', 'cbrt', 'pow', ...CTX_FUNCS]);

function tokenize(src) {
  const toks = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      let j = i;
      while (j < src.length && /[0-9._eE]/.test(src[j])) {
        if ((src[j] === 'e' || src[j] === 'E') && (src[j + 1] === '-' || src[j + 1] === '+')) j++;
        j++;
      }
      const raw = src.slice(i, j).replace(/_/g, '');
      const n = Number(raw);
      if (Number.isNaN(n)) throw new Error(`잘못된 숫자: ${raw}`);
      toks.push({ t: 'num', v: n, p: i });
      i = j; continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1; let s = '';
      while (j < src.length && src[j] !== c) {
        if (src[j] === '\\' && j + 1 < src.length) { s += src[j + 1]; j += 2; continue; }
        s += src[j]; j++;
      }
      if (j >= src.length) throw new Error(`문자열이 닫히지 않음 (위치 ${i})`);
      toks.push({ t: 'str', v: s, p: i });
      i = j + 1; continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < src.length && /[A-Za-z0-9_.]/.test(src[j])) j++;
      const w = src.slice(i, j);
      if (KEYWORDS.has(w.toLowerCase())) toks.push({ t: 'kw', v: w.toLowerCase(), p: i });
      else toks.push({ t: 'id', v: w, p: i });
      i = j; continue;
    }
    const two = src.slice(i, i + 2);
    if (['==', '!=', '>=', '<=', '&&', '||'].includes(two)) {
      toks.push({ t: 'op', v: two === '&&' ? 'and' : two === '||' ? 'or' : two, p: i });
      if (two === '&&' || two === '||') toks[toks.length - 1].t = 'kw';
      i += 2; continue;
    }
    if ('><+-*/()[],!'.includes(c)) {
      if (c === '!') toks.push({ t: 'kw', v: 'not', p: i });
      else toks.push({ t: 'op', v: c, p: i });
      i++; continue;
    }
    if (c === '=') { toks.push({ t: 'op', v: '==', p: i }); i++; continue; }
    throw new Error(`알 수 없는 문자 '${c}' (위치 ${i})`);
  }
  return toks;
}

export function parse(src) {
  if (src == null || String(src).trim() === '') return null;
  const toks = tokenize(String(src));
  let k = 0;
  const peek = () => toks[k];
  const is = (t, v) => toks[k] && toks[k].t === t && (v === undefined || toks[k].v === v);
  const expect = (t, v) => {
    if (!is(t, v)) throw new Error(`'${v ?? t}' 필요 (위치 ${toks[k]?.p ?? 'end'})`);
    return toks[k++];
  };

  function pOr() {
    let l = pAnd();
    while (is('kw', 'or')) { k++; l = { k: 'or', l, r: pAnd() }; }
    return l;
  }
  function pAnd() {
    let l = pNot();
    while (is('kw', 'and')) { k++; l = { k: 'and', l, r: pNot() }; }
    return l;
  }
  function pNot() {
    if (is('kw', 'not')) { k++; return { k: 'not', e: pNot() }; }
    return pCmp();
  }
  function pCmp() {
    const l = pAdd();
    const tk = peek();
    if (!tk) return l;
    if (tk.t === 'op' && ['==', '!=', '>', '>=', '<', '<='].includes(tk.v)) { k++; return { k: 'cmp', op: tk.v, l, r: pAdd() }; }
    if (tk.t === 'kw' && tk.v === 'in') { k++; return { k: 'cmp', op: 'in', l, r: pAdd() }; }
    if (tk.t === 'kw' && tk.v === 'contains') { k++; return { k: 'cmp', op: 'contains', l, r: pAdd() }; }
    if (tk.t === 'kw' && tk.v === 'not' && toks[k + 1]?.t === 'kw' && toks[k + 1].v === 'in') { k += 2; return { k: 'not', e: { k: 'cmp', op: 'in', l, r: pAdd() } }; }
    return l;
  }
  function pAdd() {
    let l = pMul();
    while (is('op', '+') || is('op', '-')) { const op = toks[k++].v; l = { k: 'ar', op, l, r: pMul() }; }
    return l;
  }
  function pMul() {
    let l = pUnary();
    while (is('op', '*') || is('op', '/')) { const op = toks[k++].v; l = { k: 'ar', op, l, r: pUnary() }; }
    return l;
  }
  function pUnary() {
    if (is('op', '-')) { k++; return { k: 'ar', op: '-', l: { k: 'lit', v: 0 }, r: pUnary() }; }
    return pPrimary();
  }
  function pPrimary() {
    const tk = peek();
    if (!tk) throw new Error('식이 끝나지 않음');
    if (tk.t === 'num' || tk.t === 'str') { k++; return { k: 'lit', v: tk.v }; }
    if (tk.t === 'kw' && (tk.v === 'true' || tk.v === 'false')) { k++; return { k: 'lit', v: tk.v === 'true' }; }
    if (tk.t === 'kw' && tk.v === 'null') { k++; return { k: 'lit', v: null }; }
    if (is('op', '(')) { k++; const e = pOr(); expect('op', ')'); return e; }
    if (is('op', '[')) {
      k++; const items = [];
      if (!is('op', ']')) {
        items.push(pOr());
        while (is('op', ',')) { k++; items.push(pOr()); }
      }
      expect('op', ']');
      return { k: 'list', items };
    }
    if (tk.t === 'id') {
      k++;
      if (is('op', '(')) {
        if (!FUNCS.has(tk.v)) throw new Error(`알 수 없는 함수: ${tk.v}`);
        k++; const args = [];
        if (!is('op', ')')) {
          args.push(pOr());
          while (is('op', ',')) { k++; args.push(pOr()); }
        }
        expect('op', ')');
        return { k: 'fn', name: tk.v, args };
      }
      return { k: 'var', path: tk.v };
    }
    throw new Error(`예상하지 못한 토큰 '${tk.v}' (위치 ${tk.p})`);
  }

  const ast = pOr();
  if (k < toks.length) throw new Error(`예상하지 못한 토큰 '${toks[k].v}' (위치 ${toks[k].p})`);
  return ast;
}

/** 구문 검증. 오류 메시지 또는 null */
export function validate(src) {
  try { parse(src); return null; } catch (e) { return e.message; }
}

/** AST 에서 참조 변수 경로 목록 */
export function variablesOf(src) {
  const out = new Set();
  const walk = (n) => {
    if (!n) return;
    if (n.k === 'var') out.add(n.path);
    for (const key of ['l', 'r', 'e']) if (n[key]) walk(n[key]);
    if (n.items) n.items.forEach(walk);
    if (n.args) n.args.forEach(walk);
  };
  walk(typeof src === 'string' ? parse(src) : src);
  return [...out];
}

function lookup(ctx, path) {
  const parts = path.split('.');
  let cur = ctx;
  for (const p of parts) {
    if (cur == null || typeof cur !== 'object') return UNKNOWN;
    if (!(p in cur)) return UNKNOWN;
    cur = cur[p];
  }
  if (cur === undefined || cur === null || cur === '') return UNKNOWN;
  return cur;
}

function truth(v) {
  if (v === UNKNOWN) return UNKNOWN;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (Array.isArray(v)) return v.length > 0;
  return Boolean(v);
}

function norm(v) {
  return typeof v === 'string' ? v.trim().toLowerCase() : v;
}

function eq(a, b) {
  if (typeof a === 'boolean' && typeof b === 'number') return (a ? 1 : 0) === b;
  if (typeof b === 'boolean' && typeof a === 'number') return (b ? 1 : 0) === a;
  if (typeof a === 'number' && typeof b === 'string' && b.trim() !== '' && !Number.isNaN(Number(b))) return a === Number(b);
  if (typeof b === 'number' && typeof a === 'string' && a.trim() !== '' && !Number.isNaN(Number(a))) return b === Number(a);
  return norm(a) === norm(b);
}

/**
 * @returns {{value: any, missing: string[]}} value 는 true/false/UNKNOWN 또는 값
 */
export function evaluate(src, ctx, { strictIncomplete = false } = {}) {
  const ast = typeof src === 'string' || src == null ? parse(src) : src;
  const missing = new Set();
  const incomplete = new Set();   // 합산이 불완전한 경우 (부피 단위 혼용, 성분 농도 미입력 등)
  if (!ast) return { value: true, missing: [], incomplete: [] };

  function ev(n) {
    switch (n.k) {
      case 'lit': return n.v;
      case 'list': return n.items.map(ev);
      case 'var': {
        const v = lookup(ctx, n.path);
        if (v === UNKNOWN) missing.add(n.path);
        return v;
      }
      case 'fn': {
        if (n.name === 'exists') {
          const a = n.args[0];
          if (!a) return false;
          if (a.k === 'var') return lookup(ctx, a.path) !== UNKNOWN;
          return ev(a) !== UNKNOWN;
        }
        if (n.name === 'coalesce') {
          for (const a of n.args) {
            const v = a.k === 'var' ? lookup(ctx, a.path) : ev(a);
            if (v !== UNKNOWN && v !== null) return v;
          }
          n.args.forEach((a) => { if (a.k === 'var') missing.add(a.path); });
          return UNKNOWN;
        }
        if (n.name === 'if') {
          // if(조건, 참일 때 값, 거짓일 때 값) — 조건이 UNKNOWN 이면 결과도 UNKNOWN
          const c = truth(ev(n.args[0]));
          if (c === UNKNOWN) return UNKNOWN;
          return ev(c ? n.args[1] : n.args[2]);
        }
        const vals = n.args.map(ev);
        if (vals.some((v) => v === UNKNOWN)) return UNKNOWN;
        if (CTX_FUNCS.includes(n.name)) {
          const f = ctx?.__fn?.[n.name];
          if (!f) { missing.add(`${n.name}()`); return UNKNOWN; }
          let partial = false;
          const r = f(vals, (msg) => { incomplete.add(msg); partial = true; });
          if (r === UNKNOWN || r == null) { missing.add(`${n.name}(${vals.join(', ')})`); return UNKNOWN; }
          if (partial && strictIncomplete) return UNKNOWN;   // 불완전 합산값을 "모름"으로 보고 재평가
          return r;
        }
        const num = vals.map(Number);
        if (n.name === 'round') { const d = num[1] || 0; return Math.round(num[0] * 10 ** d) / 10 ** d; }
        if (n.name === 'floor') return Math.floor(num[0]);
        if (n.name === 'ceil') return Math.ceil(num[0]);
        if (n.name === 'abs') return Math.abs(num[0]);
        if (n.name === 'sqrt') return num[0] < 0 ? UNKNOWN : Math.sqrt(num[0]);
        if (n.name === 'cbrt') return Math.cbrt(num[0]);
        if (n.name === 'pow') return num[0] ** num[1];
        if (n.name === 'min') return Math.min(...vals.map(Number));
        if (n.name === 'max') return Math.max(...vals.map(Number));
        if (n.name === 'lower') return String(vals[0]).toLowerCase();
        if (n.name === 'upper') return String(vals[0]).toUpperCase();
        return UNKNOWN;
      }
      case 'not': {
        const v = truth(ev(n.e));
        return v === UNKNOWN ? UNKNOWN : !v;
      }
      case 'and': {
        const a = truth(ev(n.l));
        const b = truth(ev(n.r));
        if (a === false || b === false) return false;
        if (a === UNKNOWN || b === UNKNOWN) return UNKNOWN;
        return true;
      }
      case 'or': {
        const a = truth(ev(n.l));
        const b = truth(ev(n.r));
        if (a === true || b === true) return true;
        if (a === UNKNOWN || b === UNKNOWN) return UNKNOWN;
        return false;
      }
      case 'ar': {
        const a = ev(n.l); const b = ev(n.r);
        if (a === UNKNOWN || b === UNKNOWN) return UNKNOWN;
        const x = Number(a); const y = Number(b);
        if (Number.isNaN(x) || Number.isNaN(y)) return UNKNOWN;
        if (n.op === '+') return x + y;
        if (n.op === '-') return x - y;
        if (n.op === '*') return x * y;
        if (n.op === '/') return y === 0 ? UNKNOWN : x / y;
        return UNKNOWN;
      }
      case 'cmp': {
        const a = ev(n.l); const b = ev(n.r);
        if (a === UNKNOWN || b === UNKNOWN) return UNKNOWN;
        switch (n.op) {
          case '==': return eq(a, b);
          case '!=': return !eq(a, b);
          case 'in': {
            const list = Array.isArray(b) ? b : String(b).split(',').map((s) => s.trim());
            return list.some((x) => eq(a, x));
          }
          case 'contains': {
            if (Array.isArray(a)) return a.some((x) => eq(x, b));
            const parts = String(a).split(',').map((s) => s.trim());
            return parts.some((x) => eq(x, b)) || norm(String(a)).includes(norm(String(b)));
          }
          default: {
            const x = Number(a); const y = Number(b);
            if (Number.isNaN(x) || Number.isNaN(y)) return UNKNOWN;
            if (n.op === '>') return x > y;
            if (n.op === '>=') return x >= y;
            if (n.op === '<') return x < y;
            if (n.op === '<=') return x <= y;
          }
        }
        return UNKNOWN;
      }
      default: return UNKNOWN;
    }
  }
  const value = ev(ast);
  return { value, missing: [...missing], incomplete: [...incomplete] };
}

/** 조건식 판정: 'TRUE' | 'FALSE' | 'UNKNOWN' */
export function test(src, ctx) {
  const { value, missing, incomplete } = evaluate(src, ctx);
  const t = truth(value);
  // 합산이 불완전한데 거짓이면, 불완전 값을 "모름"으로 놓고 다시 평가해 결과가 그 값에 좌우되는 경우에만 UNKNOWN
  if (t === false && incomplete.length) {
    const strict = truth(evaluate(src, ctx, { strictIncomplete: true }).value);
    if (strict === UNKNOWN) return { result: 'UNKNOWN', missing: [...missing, ...incomplete] };
    return { result: 'FALSE', missing, incomplete };
  }
  return { result: t === UNKNOWN ? 'UNKNOWN' : t ? 'TRUE' : 'FALSE', missing, incomplete };
}
