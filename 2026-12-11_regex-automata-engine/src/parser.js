// 재귀 하강 정규식 파서 → AST
// 노드: {type:'empty'} | {type:'set', set} | {type:'cat', items} | {type:'alt', items}
//       | {type:'star'|'plus'|'opt', child} | {type:'repeat', child, min, max(null=무한)} | {type:'group', child}
import { single, normalize, complement, union, DIGIT, WORD, SPACE, DOT, ALL } from './charset.js';

export const MAX_REPEAT = 1000;

export class RegexSyntaxError extends Error {
  constructor(message, index, pattern) {
    super(message);
    this.name = 'RegexSyntaxError';
    this.index = index;
    this.pattern = pattern;
  }
  pretty() {
    return `오류: ${this.message} (위치 ${this.index})\n  ${this.pattern}\n  ${' '.repeat(this.index)}^`;
  }
}

const CLASS_ESC = { d: DIGIT, D: complement(DIGIT), w: WORD, W: complement(WORD), s: SPACE, S: complement(SPACE) };
const CTRL_ESC = { n: 10, t: 9, r: 13, f: 12, v: 11, '0': 0 };

export function parse(pattern) {
  let i = 0;
  const n = pattern.length;
  const err = (msg, at = i) => { throw new RegexSyntaxError(msg, at, pattern); };
  const peek = () => pattern[i];

  // 앵커: 패턴 전체의 맨 앞 '^' 와 맨 뒤 '$' 만 허용 (전체 매칭이므로 의미 없음)
  let end = n;
  if (pattern[0] === '^') i = 1;
  if (n > i && pattern[n - 1] === '$') {
    let bs = 0;
    for (let k = n - 2; k >= 0 && pattern[k] === '\\'; k--) bs++;
    if (bs % 2 === 0) end = n - 1;
  }

  function parseHex(len) {
    const s = pattern.slice(i, i + len);
    if (s.length !== len || !/^[0-9a-fA-F]+$/.test(s)) err(`\\${len === 2 ? 'x' : 'u'} 뒤에 16진수 ${len}자리가 필요합니다`);
    i += len;
    return parseInt(s, 16);
  }

  // 이스케이프 하나를 읽어 집합으로 반환 (i 는 '\' 다음 위치)
  function parseEscape(inClass) {
    const at = i - 1;
    if (i >= end) err('패턴이 역슬래시(\\)로 끝났습니다', at);
    const c = pattern[i++];
    if (CLASS_ESC[c]) return { set: CLASS_ESC[c], isClass: true };
    if (c in CTRL_ESC) {
      if (c === '0' && /[0-9]/.test(pattern[i] || '')) err('8진수 이스케이프는 지원하지 않습니다', at);
      return { set: single(CTRL_ESC[c]) };
    }
    if (c === 'x') return { set: single(parseHex(2)) };
    if (c === 'u') return { set: single(parseHex(4)) };
    if (c === 'b' && inClass) return { set: single(8) };
    if (c === 'b' || c === 'B') err('단어 경계(\\b, \\B)는 지원하지 않습니다', at);
    if (/[1-9]/.test(c)) err('역참조(\\1 등)는 지원하지 않습니다', at);
    if (/[A-Za-z0-9]/.test(c)) err(`알 수 없는 이스케이프 '\\${c}' 입니다`, at);
    return { set: single(c.charCodeAt(0)) };
  }

  function parseClass() {
    const open = i - 1;
    let negate = false;
    if (peek() === '^') { negate = true; i++; }
    const parts = [];
    for (;;) {
      if (i >= end) err("닫는 대괄호 ']' 가 없습니다", open);
      if (pattern[i] === ']' ) { i++; break; }
      const startAt = i;
      let lo = readClassAtom();
      if (pattern[i] === '-' && i + 1 < end && pattern[i + 1] !== ']') {
        i++;
        const hi = readClassAtom();
        if (lo.isClass || hi.isClass) err('문자 범위의 양 끝에 \\d 같은 클래스를 쓸 수 없습니다', startAt);
        const a = lo.set[0][0], b = hi.set[0][0];
        if (a > b) err(`문자 범위 순서가 잘못되었습니다 (${String.fromCharCode(a)} > ${String.fromCharCode(b)})`, startAt);
        parts.push([[a, b]]);
      } else parts.push(lo.set);
    }
    const set = union(...parts);
    return negate ? complement(set) : set;
  }

  function readClassAtom() {
    const c = pattern[i++];
    if (c === '\\') return parseEscape(true);
    return { set: single(c.charCodeAt(0)) };
  }

  // 수량자 {m}, {m,}, {m,n} — '{' 위치에서 호출, 형식이 아니면 오류
  function parseBrace() {
    const at = i;
    const m = /^\{(\d+)(,(\d*))?\}/.exec(pattern.slice(i, end));
    if (!m) err("'{' 수량자 형식이 잘못되었습니다 ({m}, {m,}, {m,n} 만 지원, 문자 '{' 는 \\{ 로 쓰세요)", at);
    i += m[0].length;
    const min = parseInt(m[1], 10);
    const max = m[2] === undefined ? min : m[3] === '' ? null : parseInt(m[3], 10);
    if (min > MAX_REPEAT || (max !== null && max > MAX_REPEAT)) err(`반복 횟수는 ${MAX_REPEAT} 이하만 지원합니다`, at);
    if (max !== null && min > max) err(`반복 범위가 잘못되었습니다 (${min} > ${max})`, at);
    return { min, max };
  }

  function parseAlt() {
    const items = [parseCat()];
    while (i < end && peek() === '|') { i++; items.push(parseCat()); }
    return items.length === 1 ? items[0] : { type: 'alt', items };
  }

  function parseCat() {
    const items = [];
    while (i < end && peek() !== '|' && peek() !== ')') items.push(parseRepeat());
    if (items.length === 0) return { type: 'empty' };
    return items.length === 1 ? items[0] : { type: 'cat', items };
  }

  function parseRepeat() {
    let node = parseAtom();
    if (i < end) {
      const c = peek();
      if (c === '*' || c === '+' || c === '?') { i++; node = { type: c === '*' ? 'star' : c === '+' ? 'plus' : 'opt', child: node }; }
      else if (c === '{') { const { min, max } = parseBrace(); node = { type: 'repeat', child: node, min, max }; }
      else return node;
      if (i < end && peek() === '?') err('게으른 수량자(*?, +? 등)는 지원하지 않습니다', i);
      if (i < end && '*+?{'.includes(peek())) err('수량자를 연달아 쓸 수 없습니다', i);
    }
    return node;
  }

  function parseAtom() {
    const at = i;
    const c = pattern[i++];
    switch (c) {
      case '(': {
        if (pattern.startsWith('?:', i)) i += 2;
        else if (pattern[i] === '?') err('전후방 탐색·이름 있는 그룹 등 (?…) 문법은 (?: ) 외에는 지원하지 않습니다', at);
        const child = parseAlt();
        if (i >= end || peek() !== ')') err("닫는 괄호 ')' 가 없습니다", i);
        i++;
        return { type: 'group', child };
      }
      case ')': return err("여는 괄호 없이 ')' 가 나왔습니다", at);
      case '[': return { type: 'set', set: parseClass() };
      case '.': return { type: 'set', set: DOT };
      case '\\': return { type: 'set', set: parseEscape(false).set };
      case '*': case '+': case '?': return err(`수량자 '${c}' 앞에 반복할 대상이 없습니다`, at);
      case '{': return err("수량자 '{' 앞에 반복할 대상이 없습니다", at);
      case '^': case '$': return err(`'${c}' 앵커는 패턴 맨 앞(^)과 맨 뒤($)에서만 지원합니다`, at);
      default: return { type: 'set', set: single(c.charCodeAt(0)) };
    }
  }

  const ast = parseAlt();
  if (i < end) {
    if (peek() === ')') err("여는 괄호 없이 ')' 가 나왔습니다", i);
    err('해석할 수 없는 문자가 남았습니다', i);
  }
  return ast;
}

// 모든 문자 집합 수집 (알파벳 분할용)
export function collectSets(ast, out = []) {
  if (ast.type === 'set') out.push(ast.set);
  else if (ast.items) ast.items.forEach((x) => collectSets(x, out));
  else if (ast.child) collectSets(ast.child, out);
  return out;
}

export { normalize, ALL };
