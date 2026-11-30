/*
 * diff.js — 텍스트 비교 엔진 (외부 의존성 없음)
 * 브라우저: 전역 TextDiff / Node: require('./diff.js')
 *
 * - diffLines(a, b, opts)  : Myers O(ND) 줄 단위 diff
 * - diffWords(a, b)        : 단어·공백·기호 토큰 단위 diff
 * - toSideBySide(ops)      : 나란히 보기 행 목록
 * - stats(ops)             : 추가/삭제/동일/유사도
 * - toUnifiedPatch(ops,..) : unified diff(패치) 텍스트
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TextDiff = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** 줄 분리: \r\n, \n 기준. 마지막 줄바꿈 뒤의 빈 문자열은 줄로 세지 않는다. */
  function splitLines(text) {
    if (text == null || text === '') return [];
    const lines = String(text).split(/\r\n|\n|\r/);
    if (lines[lines.length - 1] === '') lines.pop();
    return lines;
  }

  function endsWithNewline(text) {
    return /(\r\n|\n|\r)$/.test(String(text || ''));
  }

  function normalizer(opts) {
    const ws = !!(opts && opts.ignoreWhitespace);
    const ic = !!(opts && opts.ignoreCase);
    return function (s) {
      let t = s;
      if (ws) t = t.trim().replace(/\s+/g, ' ');
      if (ic) t = t.toLowerCase();
      return t;
    };
  }

  /**
   * Myers 최단 편집 스크립트. a, b 는 비교 가능한 값(정수 id) 배열.
   * 반환: [{type:'equal'|'delete'|'insert', aIndex, bIndex}]
   */
  function myers(a, b) {
    const n = a.length, m = b.length;
    const max = n + m;
    if (max === 0) return [];
    const offset = max + 1;
    const v = new Int32Array(2 * max + 3);
    const snaps = []; // snaps[d] = v 의 k ∈ [-d, d] 구간 복사본
    let D = -1;
    outer:
    for (let d = 0; d <= max; d++) {
      for (let k = -d; k <= d; k += 2) {
        let x;
        if (k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])) x = v[offset + k + 1];
        else x = v[offset + k - 1] + 1;
        let y = x - k;
        while (x < n && y < m && a[x] === b[y]) { x++; y++; }
        v[offset + k] = x;
        if (x >= n && y >= m) {
          snaps.push(v.slice(offset - d, offset + d + 1));
          D = d;
          break outer;
        }
      }
      snaps.push(v.slice(offset - d, offset + d + 1));
    }

    const ops = [];
    let x = n, y = m;
    for (let d = D; d > 0; d--) {
      const prev = snaps[d - 1];
      const get = (k) => prev[k + (d - 1)];
      const k = x - y;
      const down = k === -d || (k !== d && get(k - 1) < get(k + 1));
      const prevK = down ? k + 1 : k - 1;
      const prevX = get(prevK);
      const prevY = prevX - prevK;
      while (x > prevX && y > prevY) { ops.push({ type: 'equal', aIndex: x - 1, bIndex: y - 1 }); x--; y--; }
      if (down) { ops.push({ type: 'insert', aIndex: null, bIndex: y - 1 }); y--; }
      else { ops.push({ type: 'delete', aIndex: x - 1, bIndex: null }); x--; }
    }
    while (x > 0 && y > 0) { ops.push({ type: 'equal', aIndex: x - 1, bIndex: y - 1 }); x--; y--; }
    ops.reverse();
    return reorderRuns(ops);
  }

  /** 연속된 변경 구간 안에서 삭제를 앞에, 추가를 뒤에 둔다(복원 결과는 같음). */
  function reorderRuns(ops) {
    const out = [];
    let dels = [], ins = [];
    const flush = () => { out.push(...dels, ...ins); dels = []; ins = []; };
    for (const op of ops) {
      if (op.type === 'equal') { flush(); out.push(op); }
      else if (op.type === 'delete') dels.push(op);
      else ins.push(op);
    }
    flush();
    return out;
  }

  /** 문자열 배열 두 개를 정수 id 배열로 바꿔 비교 속도를 높인다. */
  function toIds(aKeys, bKeys) {
    const map = new Map();
    const id = (s) => { let v = map.get(s); if (v === undefined) { v = map.size; map.set(s, v); } return v; };
    return [aKeys.map(id), bKeys.map(id)];
  }

  /**
   * 줄 단위 diff.
   * 반환: [{type, aIndex, bIndex, text, aText, bText}]
   *  - text: 화면 표시용 (equal 이면 수정본 원문)
   */
  function diffLines(a, b, opts) {
    const aLines = splitLines(a), bLines = splitLines(b);
    const norm = normalizer(opts);
    const [ai, bi] = toIds(aLines.map(norm), bLines.map(norm));
    return myers(ai, bi).map((op) => {
      const aText = op.aIndex == null ? null : aLines[op.aIndex];
      const bText = op.bIndex == null ? null : bLines[op.bIndex];
      return { type: op.type, aIndex: op.aIndex, bIndex: op.bIndex, text: bText != null ? bText : aText, aText, bText };
    });
  }

  const TOKEN_RE = /\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu;
  function tokenize(s) { return String(s || '').match(TOKEN_RE) || []; }

  /** 단어 단위 diff. 반환: [{type, text}] (인접한 같은 type 은 합침) */
  function diffWords(a, b, opts) {
    const at = tokenize(a), bt = tokenize(b);
    const ic = !!(opts && opts.ignoreCase);
    const key = (t) => (ic ? t.toLowerCase() : t);
    const [ai, bi] = toIds(at.map(key), bt.map(key));
    const out = [];
    for (const op of myers(ai, bi)) {
      const text = op.type === 'insert' || op.type === 'equal' ? bt[op.bIndex] : at[op.aIndex];
      const last = out[out.length - 1];
      if (last && last.type === op.type) last.text += text;
      else out.push({ type: op.type, text });
    }
    return out;
  }

  /**
   * 나란히 보기 행. 연속된 delete 블록과 insert 블록을 순서대로 짝지어 change 행을 만든다.
   * 반환: [{kind, left:{no,text,type}|null, right:{no,text,type}|null}]
   */
  function toSideBySide(ops) {
    const rows = [];
    let dels = [], ins = [];
    const side = (op, which) => ({
      no: (which === 'a' ? op.aIndex : op.bIndex) + 1,
      text: which === 'a' ? op.aText : op.bText,
      type: op.type,
    });
    const flush = () => {
      const len = Math.max(dels.length, ins.length);
      for (let i = 0; i < len; i++) {
        const d = dels[i], s = ins[i];
        if (d && s) rows.push({ kind: 'change', left: side(d, 'a'), right: side(s, 'b') });
        else if (d) rows.push({ kind: 'delete', left: side(d, 'a'), right: null });
        else rows.push({ kind: 'insert', left: null, right: side(s, 'b') });
      }
      dels = []; ins = [];
    };
    for (const op of ops) {
      if (op.type === 'delete') dels.push(op);
      else if (op.type === 'insert') ins.push(op);
      else { flush(); rows.push({ kind: 'equal', left: side(op, 'a'), right: side(op, 'b') }); }
    }
    flush();
    return rows;
  }

  /** 통계. similarity = 2·동일 / (원본 줄 수 + 수정본 줄 수) × 100 (반올림, 둘 다 비면 100) */
  function stats(ops) {
    let added = 0, removed = 0, unchanged = 0;
    for (const op of ops) {
      if (op.type === 'insert') added++;
      else if (op.type === 'delete') removed++;
      else unchanged++;
    }
    const total = (unchanged + removed) + (unchanged + added);
    const similarity = total === 0 ? 100 : Math.round((2 * unchanged / total) * 100);
    return { added, removed, unchanged, similarity };
  }

  /**
   * unified diff 텍스트. 동일하면 ''.
   * opts: { context=3, aName='a', bName='b', aEndsNL=true, bEndsNL=true }
   */
  function toUnifiedPatch(ops, opts) {
    const o = Object.assign({ context: 3, aName: 'a', bName: 'b', aEndsNL: true, bEndsNL: true }, opts || {});
    const ctx = o.context;
    const changeIdx = [];
    ops.forEach((op, i) => { if (op.type !== 'equal') changeIdx.push(i); });
    if (changeIdx.length === 0) return '';

    // 변경 위치를 헝크로 묶는다. 사이의 동일 줄이 2·ctx 이하이면 병합.
    const groups = [];
    let start = changeIdx[0], end = changeIdx[0];
    for (let j = 1; j < changeIdx.length; j++) {
      const i = changeIdx[j];
      if (i - end - 1 <= 2 * ctx) end = i;
      else { groups.push([start, end]); start = end = i; }
    }
    groups.push([start, end]);

    // 각 op 이전까지의 원본/수정본 줄 수
    const aBefore = new Array(ops.length), bBefore = new Array(ops.length);
    let ac = 0, bc = 0;
    ops.forEach((op, i) => {
      aBefore[i] = ac; bBefore[i] = bc;
      if (op.type !== 'insert') ac++;
      if (op.type !== 'delete') bc++;
    });
    const aTotal = ac, bTotal = bc;

    const out = ['--- ' + o.aName, '+++ ' + o.bName];
    for (const [gs, ge] of groups) {
      const hs = Math.max(0, gs - ctx), he = Math.min(ops.length - 1, ge + ctx);
      let aLen = 0, bLen = 0;
      const body = [];
      for (let i = hs; i <= he; i++) {
        const op = ops[i];
        if (op.type === 'equal') {
          aLen++; bLen++; body.push(' ' + op.aText);
          if (op.aIndex === aTotal - 1 && op.bIndex === bTotal - 1 && !o.aEndsNL && !o.bEndsNL) body.push('\\ No newline at end of file');
        } else if (op.type === 'delete') {
          aLen++; body.push('-' + op.aText);
          if (op.aIndex === aTotal - 1 && !o.aEndsNL) body.push('\\ No newline at end of file');
        } else {
          bLen++; body.push('+' + op.bText);
          if (op.bIndex === bTotal - 1 && !o.bEndsNL) body.push('\\ No newline at end of file');
        }
      }
      const aStart = aLen === 0 ? aBefore[hs] : aBefore[hs] + 1;
      const bStart = bLen === 0 ? bBefore[hs] : bBefore[hs] + 1;
      out.push('@@ -' + aStart + ',' + aLen + ' +' + bStart + ',' + bLen + ' @@');
      out.push(...body);
    }
    return out.join('\n') + '\n';
  }

  /**
   * 변경 없는 긴 구간 접기 (F11).
   * rows: toSideBySide 결과. opts: { context=3, minHidden=4 }
   * 반환: 행 또는 { fold:true, id, hidden, rows } 의 배열. 변경이 하나도 없으면 rows 그대로.
   */
  function foldRows(rows, opts) {
    const o = Object.assign({ context: 3, minHidden: 4 }, opts || {});
    if (!rows.some((r) => r.kind !== 'equal')) return rows;
    const out = [];
    let i = 0;
    while (i < rows.length) {
      if (rows[i].kind !== 'equal') { out.push(rows[i]); i++; continue; }
      let j = i;
      while (j < rows.length && rows[j].kind === 'equal') j++;
      // 구간 [i, j): 앞에 변경이 있으면 앞 문맥, 뒤에 변경이 있으면 뒤 문맥을 남긴다.
      const keepHead = i > 0 ? o.context : 0;
      const keepTail = j < rows.length ? o.context : 0;
      const hidden = (j - i) - keepHead - keepTail;
      if (hidden >= o.minHidden) {
        for (let k = i; k < i + keepHead; k++) out.push(rows[k]);
        const s = i + keepHead;
        out.push({ fold: true, id: s, hidden, rows: rows.slice(s, s + hidden) });
        for (let k = s + hidden; k < j; k++) out.push(rows[k]);
      } else {
        for (let k = i; k < j; k++) out.push(rows[k]);
      }
      i = j;
    }
    return out;
  }

  /** 변경 블록(연속된 비-equal 행 묶음)마다 첫 행 인덱스 (F12) */
  function changeBlocks(rows) {
    const starts = [];
    rows.forEach((r, i) => {
      if (r.kind !== 'equal' && (i === 0 || rows[i - 1].kind === 'equal')) starts.push(i);
    });
    return starts;
  }

  /** 한 번에 비교: 화면에서 쓰는 편의 함수 */
  function compare(a, b, opts) {
    const ops = diffLines(a, b, opts);
    return {
      ops,
      rows: toSideBySide(ops),
      stats: stats(ops),
      patch: () => toUnifiedPatch(ops, Object.assign({ aName: '원본', bName: '수정본', aEndsNL: endsWithNewline(a) || a === '', bEndsNL: endsWithNewline(b) || b === '' }, opts)),
    };
  }

  return { splitLines, endsWithNewline, myers, diffLines, tokenize, diffWords, toSideBySide, stats, toUnifiedPatch, foldRows, changeBlocks, compare };
});
