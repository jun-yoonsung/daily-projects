// 문자 집합: 정렬·병합된 닫힌 구간 배열 [[lo, hi], ...] (UTF-16 코드 유닛 0..0xFFFF)
export const MAX_CHAR = 0xffff;

export function normalize(ranges) {
  const rs = ranges.map(([a, b]) => [a, b]).filter(([a, b]) => a <= b).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  const out = [];
  for (const [a, b] of rs) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

export function fromChars(str) {
  return normalize([...str].map((ch) => [ch.charCodeAt(0), ch.charCodeAt(0)]));
}

export function single(code) {
  return [[code, code]];
}

export function union(...sets) {
  return normalize(sets.flat());
}

export function complement(set) {
  const s = normalize(set);
  const out = [];
  let next = 0;
  for (const [a, b] of s) {
    if (a > next) out.push([next, a - 1]);
    next = b + 1;
  }
  if (next <= MAX_CHAR) out.push([next, MAX_CHAR]);
  return out;
}

export function contains(set, code) {
  let lo = 0, hi = set.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (code < set[mid][0]) hi = mid - 1;
    else if (code > set[mid][1]) lo = mid + 1;
    else return true;
  }
  return false;
}

export function equals(a, b) {
  return a.length === b.length && a.every((r, i) => r[0] === b[i][0] && r[1] === b[i][1]);
}

// 미리 정의된 집합 (JavaScript RegExp 와 같은 정의)
export const DIGIT = [[0x30, 0x39]];
export const WORD = normalize([[0x30, 0x39], [0x41, 0x5a], [0x5f, 0x5f], [0x61, 0x7a]]);
export const SPACE = normalize([
  [0x09, 0x0d], [0x20, 0x20], [0xa0, 0xa0], [0x1680, 0x1680], [0x2000, 0x200a],
  [0x2028, 0x2029], [0x202f, 0x202f], [0x205f, 0x205f], [0x3000, 0x3000], [0xfeff, 0xfeff],
]);
export const LINE_TERMINATORS = normalize([[0x0a, 0x0a], [0x0d, 0x0d], [0x2028, 0x2029]]);
export const DOT = complement(LINE_TERMINATORS);
export const ALL = [[0, MAX_CHAR]];

// 알파벳 분할: 여러 집합의 경계로 0..MAX_CHAR 를 겹치지 않는 클래스로 나눈다.
// 같은 클래스의 문자는 주어진 모든 집합에 대해 포함 여부가 같다.
export class Partition {
  constructor(sets) {
    const pts = new Set([0]);
    for (const s of sets) for (const [a, b] of s) { pts.add(a); if (b + 1 <= MAX_CHAR) pts.add(b + 1); }
    this.starts = [...pts].sort((x, y) => x - y); // 클래스 i = [starts[i], starts[i+1]-1]
  }
  get size() { return this.starts.length; }
  classRange(i) {
    return [this.starts[i], i + 1 < this.starts.length ? this.starts[i + 1] - 1 : MAX_CHAR];
  }
  classOf(code) {
    let lo = 0, hi = this.starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.starts[mid] <= code) lo = mid; else hi = mid - 1;
    }
    return lo;
  }
  // 집합에 완전히 포함되는 클래스 번호 목록 (분할에 쓰인 집합이면 정확)
  classesIn(set) {
    const out = [];
    for (const [a, b] of set) {
      for (let c = this.classOf(a); c < this.starts.length && this.starts[c] <= b; c++) out.push(c);
    }
    return out;
  }
}

export function showChar(code) {
  const map = { 9: '\\t', 10: '\\n', 13: '\\r', 32: '␠' };
  if (map[code]) return map[code];
  if (code < 0x20 || (code >= 0x7f && code <= 0xa0)) return '\\x' + code.toString(16).padStart(2, '0');
  if (code > 0xff && (code < 0xac00 || code > 0xd7a3)) return '\\u' + code.toString(16).padStart(4, '0');
  return String.fromCharCode(code);
}

export function showSet(set) {
  if (equals(set, ALL)) return 'ANY';
  if (equals(set, DOT)) return '.';
  if (set.length === 1 && set[0][0] === set[0][1]) return `'${showChar(set[0][0])}'`;
  const comp = complement(set);
  const fmt = (s) => s.map(([a, b]) => (a === b ? showChar(a) : b === a + 1 ? showChar(a) + showChar(b) : `${showChar(a)}-${showChar(b)}`)).join('');
  if (comp.length < set.length) return `[^${fmt(comp)}]`;
  return `[${fmt(set)}]`;
}
