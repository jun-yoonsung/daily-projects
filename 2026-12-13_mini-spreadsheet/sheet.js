/*
 * minisheet 엔진 (DOM 독립, 브라우저·Node 공용 UMD)
 *  - 주소: A1 ~ Z50 (26열 × 50행), 절대 참조 $A$1 / A$1 / $A1
 *  - 수식: 재귀 하강 파서 → AST → 평가 (엑셀 우선순위: 단항 - > % > ^ > * / > + - > & > 비교)
 *  - 의존성 그래프: 셀 → 참조 셀(refs), 역방향 dependents. 변경 시 영향 받는 셀만 Kahn 위상 정렬로 재계산
 *  - 순환: 위상 정렬 후 남는 셀(순환 참여 + 순환 하류) = #CYCLE!
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MiniSheet = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const COLS = 26;
  const ROWS = 50;

  // ───────────────────────── 주소 ─────────────────────────
  const colName = (c) => String.fromCharCode(65 + c);
  const keyOf = (col, row) => colName(col) + (row + 1);
  const ADDR_RE = /^(\$?)([A-Za-z]+)(\$?)(\d+)$/;

  /** "A1", "$B$3" → {col,row(0부터),absCol,absRow} | null(형식 오류·범위 밖) */
  function parseAddr(text) {
    const m = ADDR_RE.exec(String(text).trim());
    if (!m) return null;
    const letters = m[2].toUpperCase();
    if (letters.length !== 1) return null;
    const col = letters.charCodeAt(0) - 65;
    const row = Number(m[4]) - 1;
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS || !/^[1-9]\d*$/.test(m[4])) return null;
    return { col, row, absCol: m[1] === '$', absRow: m[3] === '$' };
  }

  /** 범위 정규화: 두 꼭짓점 → {c1,r1,c2,r2} (c1<=c2, r1<=r2) */
  function normRange(a, b) {
    return { c1: Math.min(a.col, b.col), r1: Math.min(a.row, b.row), c2: Math.max(a.col, b.col), r2: Math.max(a.row, b.row) };
  }

  function rangeKeys(rg) {
    const out = [];
    for (let r = rg.r1; r <= rg.r2; r++) for (let c = rg.c1; c <= rg.c2; c++) out.push(keyOf(c, r));
    return out;
  }

  /** "B3:A1" → 키 목록(행 우선) | null */
  function expandRange(text) {
    const parts = String(text).split(':');
    if (parts.length !== 2) return null;
    const a = parseAddr(parts[0]);
    const b = parseAddr(parts[1]);
    if (!a || !b) return null;
    return rangeKeys(normRange(a, b));
  }

  // ───────────────────────── 값·오류 ─────────────────────────
  class CellError {
    constructor(code, message) { this.error = code; this.message = message || ''; }
    toString() { return this.error; }
  }
  const err = (code, message) => new CellError(code, message);
  const isErr = (v) => v instanceof CellError;

  class FormulaSyntaxError extends Error {
    constructor(message, pos) { super(`수식 오류: ${pos}번째 글자 근처 — ${message}`); this.pos = pos; }
  }

  /** 표시용 텍스트(천 단위 구분 없음). 숫자는 유효숫자 15자리로 반올림 */
  function displayText(v) {
    if (v === null || v === undefined) return '';
    if (isErr(v)) return v.error;
    if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
    if (typeof v === 'number') return numText(v);
    return String(v);
  }
  function numText(n) {
    if (Object.is(n, -0)) return '0';
    const p = Number(n.toPrecision(15));
    return String(p);
  }

  // ───────────────────────── 토크나이저 ─────────────────────────
  // pos 는 원본 입력(맨 앞 '=' 포함) 기준 1부터 시작하는 글자 번호
  function tokenize(src, offset) {
    const toks = [];
    let i = 0;
    const n = src.length;
    while (i < n) {
      const ch = src[i];
      const pos = i + offset;
      if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') { i++; continue; }
      // 숫자
      let m = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(src.slice(i));
      if (m) { toks.push({ t: 'num', v: Number(m[0]), pos, text: m[0], start: i, end: i + m[0].length }); i += m[0].length; continue; }
      // 문자열 ("" 이스케이프)
      if (ch === '"') {
        let j = i + 1, s = '';
        for (;;) {
          if (j >= n) throw new FormulaSyntaxError('문자열이 닫히지 않았습니다(" 가 필요합니다)', pos);
          if (src[j] === '"') {
            if (src[j + 1] === '"') { s += '"'; j += 2; continue; }
            j++; break;
          }
          s += src[j++];
        }
        toks.push({ t: 'str', v: s, pos, start: i, end: j }); i = j; continue;
      }
      // #REF! 리터럴(복사로 밀려난 참조)
      if (src.startsWith('#REF!', i)) { toks.push({ t: 'refErr', pos, start: i, end: i + 5 }); i += 5; continue; }
      // 셀 참조 또는 식별자
      m = /^\$?[A-Za-z]+\$?\d+/.exec(src.slice(i));
      if (m && src[i + m[0].length] !== '(' && !/[A-Za-z0-9_.]/.test(src[i + m[0].length] || '')) {
        toks.push({ t: 'ref', text: m[0], addr: parseAddr(m[0]), pos, start: i, end: i + m[0].length });
        i += m[0].length; continue;
      }
      m = /^[A-Za-z_][A-Za-z0-9_.]*/.exec(src.slice(i));
      if (m) { toks.push({ t: 'id', v: m[0].toUpperCase(), pos, start: i, end: i + m[0].length }); i += m[0].length; continue; }
      // 연산자
      const two = src.substr(i, 2);
      if (two === '<>' || two === '<=' || two === '>=') { toks.push({ t: 'op', v: two, pos, start: i, end: i + 2 }); i += 2; continue; }
      if ('+-*/^&%=<>(),:'.includes(ch)) { toks.push({ t: 'op', v: ch, pos, start: i, end: i + 1 }); i++; continue; }
      throw new FormulaSyntaxError(`알 수 없는 문자 '${ch}'`, pos);
    }
    toks.push({ t: 'eof', pos: n + offset, start: n, end: n });
    return toks;
  }

  // ───────────────────────── 파서 ─────────────────────────
  const CMP = new Set(['=', '<>', '<', '>', '<=', '>=']);

  function parseFormula(body) {
    // body: '=' 뒤의 문자열. 위치는 '=' 를 1번째 글자로 센다.
    const toks = tokenize(body, 2);
    let k = 0;
    const peek = () => toks[k];
    const isOp = (v) => toks[k].t === 'op' && toks[k].v === v;
    const describe = (t) => (t.t === 'eof' ? '입력이 끝났습니다' : `'${body.slice(t.start, t.end)}' 가 올 수 없습니다`);
    const fail = (what) => { throw new FormulaSyntaxError(`${what} 필요한데 ${describe(peek())}`, peek().pos); };

    function comparison() {
      let left = concat();
      while (toks[k].t === 'op' && CMP.has(toks[k].v)) {
        const op = toks[k++];
        left = { type: 'binary', op: op.v, left, right: concat(), pos: op.pos };
      }
      return left;
    }
    function concat() {
      let left = additive();
      while (isOp('&')) { const op = toks[k++]; left = { type: 'binary', op: '&', left, right: additive(), pos: op.pos }; }
      return left;
    }
    function additive() {
      let left = multiplicative();
      while (isOp('+') || isOp('-')) { const op = toks[k++]; left = { type: 'binary', op: op.v, left, right: multiplicative(), pos: op.pos }; }
      return left;
    }
    function multiplicative() {
      let left = power();
      while (isOp('*') || isOp('/')) { const op = toks[k++]; left = { type: 'binary', op: op.v, left, right: power(), pos: op.pos }; }
      return left;
    }
    function power() {
      let left = unary();
      while (isOp('^')) { const op = toks[k++]; left = { type: 'binary', op: '^', left, right: unary(), pos: op.pos }; }
      return left;
    }
    function unary() {
      if (isOp('-') || isOp('+')) { const op = toks[k++]; return { type: 'unary', op: op.v, arg: unary(), pos: op.pos }; }
      return percent();
    }
    function percent() {
      let e = primary();
      while (isOp('%')) { const op = toks[k++]; e = { type: 'percent', arg: e, pos: op.pos }; }
      return e;
    }
    function refOrErr() {
      const t = peek();
      if (t.t === 'ref' || t.t === 'refErr') { k++; return t; }
      return null;
    }
    function primary() {
      const t = peek();
      if (t.t === 'num') { k++; return { type: 'num', v: t.v, pos: t.pos }; }
      if (t.t === 'str') { k++; return { type: 'str', v: t.v, pos: t.pos }; }
      if (t.t === 'ref' || t.t === 'refErr') {
        k++;
        if (isOp(':')) {
          k++;
          const t2 = refOrErr();
          if (!t2) fail('범위의 끝 셀 주소가');
          if (t.t === 'refErr' || t2.t === 'refErr' || !t.addr || !t2.addr) return { type: 'error', code: '#REF!', message: '잘못된 범위 참조', pos: t.pos };
          return { type: 'range', a: t.addr, b: t2.addr, pos: t.pos };
        }
        if (t.t === 'refErr') return { type: 'error', code: '#REF!', message: '삭제되었거나 시트 밖으로 밀려난 참조', pos: t.pos };
        if (!t.addr) return { type: 'error', code: '#REF!', message: `시트 범위(A1:Z50) 밖 참조: ${t.text}`, pos: t.pos };
        return { type: 'ref', addr: t.addr, pos: t.pos };
      }
      if (t.t === 'id') {
        k++;
        if (isOp('(')) {
          k++;
          const args = [];
          if (!isOp(')')) {
            for (;;) {
              args.push(comparison());
              if (isOp(',')) { k++; continue; }
              if (isOp(')')) break;
              fail("',' 또는 ')' 가");
            }
          }
          k++; // ')'
          return { type: 'call', name: t.v, args, pos: t.pos };
        }
        if (t.v === 'TRUE' || t.v === 'FALSE') return { type: 'bool', v: t.v === 'TRUE', pos: t.pos };
        return { type: 'error', code: '#NAME?', message: `알 수 없는 이름: ${t.v}`, pos: t.pos };
      }
      if (isOp('(')) {
        k++;
        const e = comparison();
        if (!isOp(')')) fail("')' 가");
        k++;
        return e;
      }
      fail('식이');
    }

    if (peek().t === 'eof') fail('식이');
    const ast = comparison();
    if (peek().t !== 'eof') throw new FormulaSyntaxError(`식이 끝나야 하는데 ${describe(peek())}`, peek().pos);
    return ast;
  }

  /** AST 에서 참조 셀 키 집합(범위는 펼침) */
  function collectRefs(ast, out) {
    if (!ast) return out;
    switch (ast.type) {
      case 'ref': out.add(keyOf(ast.addr.col, ast.addr.row)); break;
      case 'range': for (const kk of rangeKeys(normRange(ast.a, ast.b))) out.add(kk); break;
      case 'unary': case 'percent': collectRefs(ast.arg, out); break;
      case 'binary': collectRefs(ast.left, out); collectRefs(ast.right, out); break;
      case 'call': for (const a of ast.args) collectRefs(a, out); break;
      default: break;
    }
    return out;
  }

  // ───────────────────────── 형 변환 ─────────────────────────
  const NUM_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

  function toNum(v) {
    if (isErr(v)) return v;
    if (v === null || v === undefined) return 0;
    if (typeof v === 'number') return v;
    if (typeof v === 'boolean') return v ? 1 : 0;
    const s = String(v).trim();
    if (NUM_RE.test(s)) return Number(s);
    return err('#VALUE!', `숫자가 필요한데 문자열 "${v}" 입니다`);
  }
  function toStr(v) {
    if (isErr(v)) return v;
    return displayText(v);
  }
  function toBool(v) {
    if (isErr(v)) return v;
    if (v === null || v === undefined) return false;
    if (typeof v === 'boolean') return v;
    if (typeof v === 'number') return v !== 0;
    const s = String(v).trim().toUpperCase();
    if (s === 'TRUE') return true;
    if (s === 'FALSE') return false;
    return err('#VALUE!', `논리값이 필요한데 문자열 "${v}" 입니다`);
  }
  const fix = (x) => (Object.is(x, -0) ? 0 : x);
  function numResult(x, what) {
    if (!Number.isFinite(x)) return err('#VALUE!', `${what} 결과가 유효한 숫자가 아닙니다`);
    return fix(x);
  }

  function typeRank(v) { return typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2; }
  function compare(a, b) {
    if (a === null && b === null) return 0;
    if (a === null) a = typeof b === 'number' ? 0 : typeof b === 'string' ? '' : false;
    if (b === null) b = typeof a === 'number' ? 0 : typeof a === 'string' ? '' : false;
    const ra = typeRank(a), rb = typeRank(b);
    if (ra !== rb) return ra < rb ? -1 : 1;
    if (ra === 1) { a = a.toLowerCase(); b = b.toLowerCase(); }
    if (ra === 2) { a = a ? 1 : 0; b = b ? 1 : 0; }
    return a < b ? -1 : a > b ? 1 : 0;
  }

  function roundHalfAway(x, d) {
    const sign = x < 0 ? -1 : 1;
    const ax = Math.abs(x);
    let r = Number(Math.round(Number(ax + 'e' + d)) + 'e' + -d);
    if (!Number.isFinite(r)) { const f = Math.pow(10, d); r = Math.round(ax * f) / f; }
    return fix(sign * r);
  }

  // ───────────────────────── 함수 ─────────────────────────
  // 인자 평가 방식: 'lazy' 는 AST 를 그대로 받음, 그 외는 값 목록.
  // 범위/참조 인자는 {range:true, values:[...]} 로 전달(집계 함수에서 문자열·빈 칸 무시용).
  const FUNCS = {
    SUM: { min: 1, agg: true, fn: (nums) => numResult(nums.reduce((s, x) => s + x, 0), 'SUM') },
    AVERAGE: { min: 1, agg: true, fn: (nums) => (nums.length ? numResult(nums.reduce((s, x) => s + x, 0) / nums.length, 'AVERAGE') : err('#DIV/0!', 'AVERAGE 할 숫자가 없습니다')) },
    MIN: { min: 1, agg: true, fn: (nums) => (nums.length ? Math.min(...nums) : 0) },
    MAX: { min: 1, agg: true, fn: (nums) => (nums.length ? Math.max(...nums) : 0) },
    COUNT: { min: 1, raw: true, fn: (args) => {
      let c = 0;
      for (const a of args) {
        if (a.range) { for (const v of a.values) if (typeof v === 'number') c++; }
        else if (!isErr(a.value) && !isErr(toNum(a.value)) && a.value !== null) c++;
      }
      return c;
    } },
    COUNTA: { min: 1, raw: true, fn: (args) => {
      let c = 0;
      for (const a of args) {
        if (a.range) { for (const v of a.values) if (v !== null && v !== undefined) c++; }
        else if (a.value !== null) c++;
      }
      return c;
    } },
    IF: { min: 2, max: 3, lazy: true },
    IFERROR: { min: 2, max: 2, lazy: true },
    AND: { min: 1, bools: true, fn: (bs) => bs.every(Boolean) },
    OR: { min: 1, bools: true, fn: (bs) => bs.some(Boolean) },
    NOT: { min: 1, max: 1, fn: ([a]) => { const b = toBool(a); return isErr(b) ? b : !b; } },
    ROUND: { min: 1, max: 2, fn: ([a, d]) => {
      const x = toNum(a); if (isErr(x)) return x;
      const dd = d === undefined ? 0 : toNum(d); if (isErr(dd)) return dd;
      return roundHalfAway(x, Math.trunc(dd));
    } },
    ABS: { min: 1, max: 1, fn: ([a]) => { const x = toNum(a); return isErr(x) ? x : fix(Math.abs(x)); } },
    SQRT: { min: 1, max: 1, fn: ([a]) => {
      const x = toNum(a); if (isErr(x)) return x;
      if (x < 0) return err('#VALUE!', 'SQRT 인자가 음수입니다');
      return Math.sqrt(x);
    } },
    POWER: { min: 2, max: 2, fn: ([a, b]) => {
      const x = toNum(a); if (isErr(x)) return x;
      const y = toNum(b); if (isErr(y)) return y;
      return powerOf(x, y);
    } },
    MOD: { min: 2, max: 2, fn: ([a, b]) => {
      const x = toNum(a); if (isErr(x)) return x;
      const y = toNum(b); if (isErr(y)) return y;
      if (y === 0) return err('#DIV/0!', 'MOD 의 나누는 수가 0 입니다');
      return numResult(x - y * Math.floor(x / y), 'MOD');
    } },
    CONCAT: { min: 1, raw: true, fn: (args) => {
      let s = '';
      for (const a of args) {
        const vals = a.range ? a.values : [a.value];
        for (const v of vals) { if (isErr(v)) return v; s += toStr(v); }
      }
      return s;
    } },
    LEN: { min: 1, max: 1, fn: ([a]) => { const s = toStr(a); return isErr(s) ? s : [...s].length; } },
    UPPER: { min: 1, max: 1, fn: ([a]) => { const s = toStr(a); return isErr(s) ? s : s.toUpperCase(); } },
    LOWER: { min: 1, max: 1, fn: ([a]) => { const s = toStr(a); return isErr(s) ? s : s.toLowerCase(); } },
  };

  function powerOf(x, y) {
    if (x === 0 && y < 0) return err('#DIV/0!', '0 의 음수 거듭제곱입니다');
    return numResult(Math.pow(x, y), '거듭제곱');
  }

  // ───────────────────────── 시트 ─────────────────────────
  class Sheet {
    constructor() {
      this.cells = new Map(); // key → {raw, kind, ast, parseError, value, refs:Set}
      this.dependents = new Map(); // key → Set(key) : key 를 참조하는 셀들
    }

    static parseRaw(raw) {
      const s = raw == null ? '' : String(raw);
      if (s === '') return { kind: 'empty' };
      if (s[0] === '=' && s.length > 1) {
        try {
          const ast = parseFormula(s.slice(1));
          return { kind: 'formula', ast, refs: collectRefs(ast, new Set()) };
        } catch (e) {
          if (e instanceof FormulaSyntaxError) return { kind: 'formula', ast: null, parseError: e.message, refs: new Set() };
          throw e;
        }
      }
      const t = s.trim();
      if (NUM_RE.test(t)) return { kind: 'value', value: fix(Number(t)) };
      const up = t.toUpperCase();
      if (up === 'TRUE' || up === 'FALSE') return { kind: 'value', value: up === 'TRUE' };
      return { kind: 'value', value: s };
    }

    getRaw(key) { const c = this.cells.get(key); return c ? c.raw : ''; }
    getValue(key) { const c = this.cells.get(key); return c ? c.value : null; }
    getText(key) { return displayText(this.getValue(key)); }
    precedentsOf(key) { const c = this.cells.get(key); return c && c.refs ? [...c.refs] : []; }
    dependentsOf(key) { const s = this.dependents.get(key); return s ? [...s].filter((k) => this.cells.has(k)) : []; }
    keys() { return [...this.cells.keys()]; }

    _unlink(key) {
      const c = this.cells.get(key);
      if (!c || !c.refs) return;
      for (const r of c.refs) {
        const s = this.dependents.get(r);
        if (s) { s.delete(key); if (!s.size) this.dependents.delete(r); }
      }
    }
    _link(key, refs) {
      for (const r of refs) {
        let s = this.dependents.get(r);
        if (!s) { s = new Set(); this.dependents.set(r, s); }
        s.add(key);
      }
    }

    /** 원본 입력만 바꾸고 재계산은 하지 않음 (일괄 적용용) */
    _put(key, raw) {
      if (!parseAddr(key)) throw new Error(`잘못된 셀 주소: ${key}`);
      key = key.toUpperCase().replace(/\$/g, '');
      this._unlink(key);
      const p = Sheet.parseRaw(raw);
      if (p.kind === 'empty') { this.cells.delete(key); return key; }
      const cell = { raw: String(raw), kind: p.kind, ast: p.ast || null, parseError: p.parseError || null, refs: p.refs || new Set(), value: null };
      if (p.kind === 'value') cell.value = p.value;
      this.cells.set(key, cell);
      this._link(key, cell.refs);
      return key;
    }

    /**
     * 셀 하나 설정 후 증분 재계산.
     * 반환: {key, recalculated:[편집 셀을 제외하고 다시 계산된 셀(계산 순서)]}
     */
    setCell(key, raw) {
      const k = this._put(key, raw);
      const order = this._recalc([k]);
      return { key: k, recalculated: order.filter((x) => x !== k) };
    }

    /** 여러 셀을 한 번에 설정(붙여넣기·되돌리기용) */
    setCells(entries) {
      const ks = entries.map(([key, raw]) => this._put(key, raw));
      const order = this._recalc(ks);
      const set = new Set(ks);
      return { keys: ks, recalculated: order.filter((x) => !set.has(x)) };
    }

    recalcAll() { return this._recalc([...this.cells.keys()]); }

    /** start 에서 dependents 를 따라 영향 받는 셀을 모아 위상 순서로 평가. 평가 순서 반환 */
    _recalc(start) {
      const affected = new Set();
      const stack = [...start];
      while (stack.length) {
        const k = stack.pop();
        if (affected.has(k)) continue;
        affected.add(k);
        const ds = this.dependents.get(k);
        if (ds) for (const d of ds) if (!affected.has(d)) stack.push(d);
      }
      // 영향 받는 부분 그래프의 진입 차수
      const indeg = new Map();
      for (const k of affected) indeg.set(k, 0);
      for (const k of affected) {
        const c = this.cells.get(k);
        if (!c) continue;
        for (const r of c.refs) if (affected.has(r)) indeg.set(k, indeg.get(k) + 1);
      }
      const queue = [];
      for (const [k, d] of indeg) if (d === 0) queue.push(k);
      queue.sort(keyCompare);
      const order = [];
      let qi = 0;
      while (qi < queue.length) {
        const k = queue[qi++];
        const c = this.cells.get(k);
        if (c) { this._evalCell(c); order.push(k); }
        const ds = this.dependents.get(k);
        if (ds) {
          for (const d of ds) {
            if (!indeg.has(d)) continue;
            const nd = indeg.get(d) - 1;
            indeg.set(d, nd);
            if (nd === 0) queue.push(d);
          }
        }
      }
      // 남은 셀: 순환에 참여하거나 순환의 하류
      const left = [...indeg.keys()].filter((k) => indeg.get(k) > 0).sort(keyCompare);
      for (const k of left) {
        const c = this.cells.get(k);
        if (!c) continue;
        c.value = err('#CYCLE!', '순환 참조: 이 셀의 계산이 자기 자신으로 되돌아옵니다');
        order.push(k);
      }
      return order;
    }

    _evalCell(c) {
      if (c.kind !== 'formula') return;
      if (c.parseError) { c.value = err('#ERROR!', c.parseError); return; }
      let v = this._eval(c.ast);
      if (v && v.range) v = err('#VALUE!', '범위는 함수 인자로만 쓸 수 있습니다(예: =SUM(A1:B2))');
      c.value = v === undefined ? null : v;
    }

    _refValue(addr) { return this.getValue(keyOf(addr.col, addr.row)); }

    /** 식 평가. 범위는 {range:true, values} 로 반환 */
    _eval(n) {
      switch (n.type) {
        case 'num': return n.v;
        case 'str': return n.v;
        case 'bool': return n.v;
        case 'error': return err(n.code, n.message);
        case 'ref': return this._refValue(n.addr);
        case 'range': return { range: true, values: rangeKeys(normRange(n.a, n.b)).map((k) => this.getValue(k)) };
        case 'unary': {
          const v = this._scalar(n.arg); if (isErr(v)) return v;
          const x = toNum(v); if (isErr(x)) return x;
          return fix(n.op === '-' ? -x : x);
        }
        case 'percent': {
          const v = this._scalar(n.arg); if (isErr(v)) return v;
          const x = toNum(v); if (isErr(x)) return x;
          return x / 100;
        }
        case 'binary': return this._binary(n);
        case 'call': return this._call(n);
        default: return err('#ERROR!', '알 수 없는 식');
      }
    }

    _scalar(node) {
      const v = this._eval(node);
      if (v && v.range) return err('#VALUE!', '범위는 함수 인자로만 쓸 수 있습니다');
      return v;
    }

    _binary(n) {
      const a = this._scalar(n.left); if (isErr(a)) return a;
      const b = this._scalar(n.right); if (isErr(b)) return b;
      if (n.op === '&') return toStr(a) + toStr(b);
      if (CMP.has(n.op)) {
        const c = compare(a, b);
        switch (n.op) {
          case '=': return c === 0;
          case '<>': return c !== 0;
          case '<': return c < 0;
          case '>': return c > 0;
          case '<=': return c <= 0;
          default: return c >= 0;
        }
      }
      const x = toNum(a); if (isErr(x)) return x;
      const y = toNum(b); if (isErr(y)) return y;
      switch (n.op) {
        case '+': return numResult(x + y, '덧셈');
        case '-': return numResult(x - y, '뺄셈');
        case '*': return numResult(x * y, '곱셈');
        case '/': return y === 0 ? err('#DIV/0!', '0 으로 나눌 수 없습니다') : numResult(x / y, '나눗셈');
        default: return powerOf(x, y);
      }
    }

    _call(n) {
      const f = FUNCS[n.name];
      if (!f) return err('#NAME?', `알 수 없는 함수: ${n.name}`);
      const argc = n.args.length;
      if (argc < f.min || (f.max !== undefined && argc > f.max)) {
        const want = f.max === undefined ? `${f.min}개 이상` : f.min === f.max ? `${f.min}개` : `${f.min}~${f.max}개`;
        return err('#VALUE!', `${n.name} 함수의 인자 개수가 맞지 않습니다(필요 ${want}, 받음 ${argc}개)`);
      }
      if (f.lazy) {
        if (n.name === 'IF') {
          const c = toBool(this._scalar(n.args[0])); if (isErr(c)) return c;
          if (c) return this._scalar(n.args[1]);
          return argc === 3 ? this._scalar(n.args[2]) : false;
        }
        // IFERROR
        const v = this._scalar(n.args[0]);
        return isErr(v) ? this._scalar(n.args[1]) : v;
      }
      // 인자 평가: 범위·단일 참조는 "범위형"(집계에서 문자열/빈 칸 무시)
      const args = n.args.map((a) => {
        const v = this._eval(a);
        if (v && v.range) return v;
        if (a.type === 'ref') return { range: true, values: [v], single: true, value: v };
        return { range: false, value: v };
      });
      if (f.agg) {
        const nums = [];
        for (const a of args) {
          if (a.range) {
            for (const v of a.values) { if (isErr(v)) return v; if (typeof v === 'number') nums.push(v); }
          } else {
            const x = toNum(a.value); if (isErr(x)) return x;
            nums.push(x);
          }
        }
        return f.fn(nums);
      }
      if (f.bools) {
        const bs = [];
        for (const a of args) {
          if (a.range) {
            for (const v of a.values) { if (isErr(v)) return v; if (typeof v === 'number' || typeof v === 'boolean') bs.push(toBool(v)); }
          } else {
            const b = toBool(a.value); if (isErr(b)) return b;
            bs.push(b);
          }
        }
        if (!bs.length) return err('#VALUE!', `${n.name} 에 논리값이 없습니다`);
        return f.fn(bs);
      }
      if (f.raw) {
        if (n.name !== 'COUNT' && n.name !== 'COUNTA') {
          for (const a of args) if (!a.range && isErr(a.value)) return a.value;
        }
        return f.fn(args);
      }
      // 일반 스칼라 함수
      const vals = [];
      for (const a of args) {
        let v;
        if (a.single) v = a.value;
        else if (a.range) return err('#VALUE!', `${n.name} 에는 범위를 넣을 수 없습니다`);
        else v = a.value;
        if (isErr(v)) return v;
        vals.push(v);
      }
      return f.fn(vals);
    }

    // ── 직렬화 ──
    toJSON() {
      const cells = {};
      for (const k of [...this.cells.keys()].sort(keyCompare)) cells[k] = this.cells.get(k).raw;
      return { format: 'minisheet', version: 1, cells };
    }

    /** 검증 후 전체 교체. 실패 시 Error(한국어) 를 던지고 기존 내용 유지 */
    load(obj) {
      const data = Sheet.validate(obj);
      this.cells = new Map();
      this.dependents = new Map();
      for (const [k, raw] of Object.entries(data.cells)) this._put(k, raw);
      this.recalcAll();
      return this;
    }

    static validate(obj) {
      let data = obj;
      if (typeof obj === 'string') {
        try { data = JSON.parse(obj); } catch (e) { throw new Error('JSON 형식이 아닙니다: ' + e.message); }
      }
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('JSON 최상위는 객체여야 합니다');
      if (data.format !== 'minisheet') throw new Error('minisheet 파일이 아닙니다(format 값이 "minisheet" 가 아님)');
      if (data.version !== 1) throw new Error(`지원하지 않는 버전입니다: ${data.version}`);
      if (!data.cells || typeof data.cells !== 'object' || Array.isArray(data.cells)) throw new Error('cells 객체가 없습니다');
      for (const [k, v] of Object.entries(data.cells)) {
        const a = parseAddr(k);
        if (!a || a.absCol || a.absRow) throw new Error(`잘못된 셀 주소: ${k}`);
        if (typeof v !== 'string') throw new Error(`셀 ${k} 의 값은 문자열이어야 합니다`);
      }
      return data;
    }

    static fromJSON(obj) { return new Sheet().load(obj); }

    /** 사용 영역(A1 ~ 마지막 사용 행·열)의 표시 값 CSV */
    toCSV() {
      let maxC = -1, maxR = -1;
      for (const k of this.cells.keys()) { const a = parseAddr(k); maxC = Math.max(maxC, a.col); maxR = Math.max(maxR, a.row); }
      const lines = [];
      for (let r = 0; r <= maxR; r++) {
        const row = [];
        for (let c = 0; c <= maxC; c++) row.push(csvEscape(displayText(this.getValue(keyOf(c, r)))));
        lines.push(row.join(','));
      }
      return lines.length ? lines.join('\r\n') + '\r\n' : '';
    }
  }

  function csvEscape(s) {
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function keyCompare(a, b) {
    const pa = parseAddr(a), pb = parseAddr(b);
    return pa.row - pb.row || pa.col - pb.col;
  }

  // ───────────────────────── 복사 시 참조 이동 ─────────────────────────
  /** 수식 원본을 (dCol, dRow) 만큼 옮긴 원본으로. 수식이 아니면 그대로. 밖으로 밀린 참조는 #REF! */
  function shiftFormula(raw, dCol, dRow) {
    const s = String(raw);
    if (s[0] !== '=' || s.length < 2) return s;
    const body = s.slice(1);
    let toks;
    try { toks = tokenize(body, 2); } catch (e) { return s; }
    let out = '';
    let last = 0;
    for (const t of toks) {
      if (t.t !== 'ref' || !t.addr) continue;
      const a = t.addr;
      const col = a.absCol ? a.col : a.col + dCol;
      const row = a.absRow ? a.row : a.row + dRow;
      let rep;
      if (col < 0 || col >= COLS || row < 0 || row >= ROWS) rep = '#REF!';
      else rep = (a.absCol ? '$' : '') + colName(col) + (a.absRow ? '$' : '') + (row + 1);
      out += body.slice(last, t.start) + rep;
      last = t.end;
    }
    out += body.slice(last);
    return '=' + out;
  }

  return {
    COLS, ROWS, Sheet, CellError, FormulaSyntaxError, FUNCS,
    colName, keyOf, parseAddr, expandRange, displayText, numText, tokenize, parseFormula, collectRefs, shiftFormula, keyCompare, isErr,
  };
});
