// 핵심 로직: 데이터 해석, 한국어 검색(초성 포함), 필터, 피부색 선택, 복사 형식.
// 화면(DOM)과 분리되어 있어 Node 테스트에서 그대로 불러 쓴다.

import { SYNONYMS } from './synonyms.js';

const CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const CHO_SET = new Set(CHO);

/** 한글 음절을 초성으로 바꾼다. 음절이 아닌 글자는 그대로 둔다. */
export function toChosung(text) {
  let out = '';
  for (const ch of text) {
    const c = ch.codePointAt(0);
    if (c >= 0xac00 && c <= 0xd7a3) out += CHO[Math.floor((c - 0xac00) / 588)];
    else out += ch;
  }
  return out;
}

/** 초성(ㄱ~ㅎ)만으로 이루어진 검색어인지. */
export function isChosungQuery(q) {
  const s = q.replace(/\s+/g, '');
  if (!s) return false;
  for (const ch of s) if (!CHO_SET.has(ch)) return false;
  return true;
}

/** 비교용 정규화: NFC, 소문자, 공백·밑줄·하이픈·콜론 제거. */
export function norm(s) {
  return String(s ?? '').normalize('NFC').toLowerCase().replace(/[\s_:\-]+/g, '');
}

/** 데이터 파일(data/emoji.json)의 압축 행을 객체로 푼다. */
export function decode(raw) {
  const groups = new Map(raw.groups.map((g) => [g.id, g]));
  const list = raw.emojis.map((r, i) => {
    const [emoji, hex, ko, tags, en, group, subgroup, version, skins, shortcodes, emoticon] = r;
    const tagList = tags ? tags.split('|') : [];
    const scList = shortcodes ? shortcodes.split('|') : [];
    const e = {
      idx: i, emoji, hex, ko, tags: tagList, en, group, subgroup, version,
      skins: skins.map(([se, sh, tone, sv]) => ({ emoji: se, hex: sh, tone, version: sv })),
      shortcodes: scList, emoticon: emoticon || '',
    };
    // 검색용 미리 계산한 문자열
    e._ko = norm(ko);
    e._koWords = ko.split(/[\s:,]+/).map(norm).filter(Boolean);
    e._tags = tagList.map(norm);
    e._en = norm(en);
    e._sc = scList.map(norm);
    e._cho = norm(toChosung(ko));
    e._tagCho = tagList.map((t) => norm(toChosung(t)));
    return e;
  });
  const byHex = new Map();
  const byChar = new Map();
  for (const e of list) {
    byHex.set(e.hex, e);
    byChar.set(stripVS(e.emoji), { e, v: e.version, str: e.emoji });
    for (const s of e.skins) {
      byHex.set(s.hex, e);
      byChar.set(stripVS(s.emoji), { e, v: s.version, str: s.emoji });
    }
  }
  return { meta: raw.meta, groups: raw.groups, groupMap: groups, subgroups: raw.subgroups, tones: raw.tones, list, byHex, byChar };
}

function stripVS(s) {
  return s.replace(/\uFE0F/g, '');
}

/** 글 속 이모지를 앞에서부터 찾는다. 긴 시퀀스(ZWJ·피부색)부터 맞춘다. 반환: [{ e, v, str }] */
export function scanEmoji(db, text) {
  const out = [];
  const chars = Array.from(stripVS(String(text)));
  let i = 0;
  while (i < chars.length) {
    let hit = null;
    let len = 0;
    for (let L = Math.min(12, chars.length - i); L >= 1; L--) {
      const h = db.byChar.get(chars.slice(i, i + L).join(''));
      if (h) { hit = h; len = L; break; }
    }
    if (hit) { out.push(hit); i += len; } else i += 1;
  }
  return out;
}

/** 검색어 안에 들어 있는 이모지(중복 제거, 기본형)를 찾는다 — 붙여넣은 이모지 이름 알아보기. */
export function findEmojiInText(db, text) {
  const found = [];
  for (const h of scanEmoji(db, text)) if (!found.includes(h.e)) found.push(h.e);
  return found;
}

/** 검색어 한 낱말이 이모지 하나와 얼마나 맞는지 점수(0이면 불일치). */
export function scoreToken(e, tok, chosung) {
  if (chosung) {
    if (e._cho === tok) return 60;
    if (e._tagCho.some((t) => t === tok)) return 50;
    if (e._cho.startsWith(tok)) return 45;
    if (e._cho.includes(tok)) return 25;
    if (e._tagCho.some((t) => t.startsWith(tok))) return 15;
    return 0;
  }
  if (e._ko === tok) return 100;
  // 이름의 한 낱말과 일치. 한국어 이름은 끝 낱말이 '무엇인지'를 말하므로(빨간색 하트 = 하트, 하트 눈 얼굴 = 얼굴) 끝 낱말을 더 높게.
  if (e._koWords[e._koWords.length - 1] === tok) return 90;
  if (e._koWords.includes(tok)) return 85;
  if (e._tags.includes(tok)) return 80;
  if (e._ko.startsWith(tok)) return 70;
  if (e._sc.includes(tok) || e._en === tok) return 65;
  if (e._tags.some((t) => t.startsWith(tok))) return 50;
  if (e._ko.includes(tok)) return 45;
  if (e._tags.some((t) => t.includes(tok))) return 30;
  if (e._en.startsWith(tok) || e._sc.some((s) => s.startsWith(tok))) return 25;
  if (tok.length >= 3 && (e._en.includes(tok) || e._sc.some((s) => s.includes(tok)))) return 15;
  return 0;
}

/**
 * 검색 + 필터.
 * opts: { query, group (숫자 또는 null), maxVersion (숫자 또는 null), visible (이모지 → 보이는지, 없으면 모두 보임) }
 * 반환: { items: 이모지 배열, mode: 'all'|'text'|'chosung'|'emoji', hidden: visible 로 숨긴 수, synonyms }
 * 여러 낱말은 모두 맞아야(AND) 하고 점수 합이 높은 순, 같으면 이름 낱말 수가 적은 순, 그다음 원래 순서.
 */
export function search(db, { query = '', group = null, maxVersion = null, visible = null } = {}) {
  const r = searchAll(db, { query, group, maxVersion });
  if (!visible) return { ...r, hidden: 0 };
  const items = r.items.filter(visible);
  return { ...r, items, hidden: r.items.length - items.length };
}

function searchAll(db, { query, group, maxVersion }) {
  const pass = (e) => (group == null || e.group === group) && (maxVersion == null || e.version <= maxVersion);
  const q = String(query).normalize('NFC').trim();
  if (!q) return { items: db.list.filter(pass), mode: 'all' };

  const emojiHits = findEmojiInText(db, q);
  if (emojiHits.length) return { items: emojiHits.filter(pass), mode: 'emoji' };

  // 검색어 전체나 낱말이 동의어 표에 있으면 대상 낱말로도 찾는다(점수는 조금 낮게).
  const synFor = (t) => SYNONYMS[t] ?? [];
  const wholeSyn = synFor(norm(q));
  const chosung = isChosungQuery(q) && !wholeSyn.length;
  const tokens = q.split(/\s+/).map(norm).filter(Boolean);
  const phrase = norm(q);
  const usedSyn = new Set();
  const scored = [];
  for (const e of db.list) {
    if (!pass(e)) continue;
    // 낱말마다 모두 맞으면(AND) 점수 합, 띄어쓰기를 무시한 전체 구절이 맞으면 그 점수 — 둘 중 큰 값.
    let total = 0;
    for (const t of tokens) {
      let s = chosung ? scoreToken(e, t, true) : scoreToken(e, t, false);
      for (const w of synFor(t)) {
        const ws = Math.round(scoreToken(e, norm(w), false) * 0.95);
        if (ws > s) { s = ws; usedSyn.add(w); }
      }
      if (!s) { total = 0; break; }
      total += s;
    }
    if (tokens.length > 1) {
      let ps = scoreToken(e, phrase, chosung);
      for (const w of wholeSyn) {
        const ws = Math.round(scoreToken(e, norm(w), false) * 0.95);
        if (ws > ps) { ps = ws; usedSyn.add(w); }
      }
      total = Math.max(total, ps * tokens.length);
    }
    // 이름 낱말로 맞은 경우(낱말당 85점 이상)에만 이름 길이로 순서를 가른다. 키워드로 맞은 경우는 원래(CLDR) 순서가 더 낫다.
    if (total) scored.push([total, e.idx, total >= 85 * tokens.length ? e._koWords.length : 0, e]);
  }
  // 이름 낱말로 맞았고 점수가 같으면 이름이 짧은(낱말 수가 적은) 것을 앞에 — 꾸밈말이 적을수록 그 낱말의 대표 이모지일 가능성이 크다
  // (하트 → 빨간색 하트가 화살이 꽂힌 하트보다, 고양이 → 고양이 얼굴이 썩소 짓는 고양이보다 앞). 그다음 원래 순서.
  scored.sort((a, b) => b[0] - a[0] || a[2] - b[2] || a[1] - b[1]);
  return { items: scored.map((x) => x[3]), mode: chosung ? 'chosung' : 'text', synonyms: [...usedSyn] };
}

/** 고른 피부색(1~5, 0=기본)에 맞는 변형. 두 사람 이모지는 두 톤이 같은 것을 고른다. */
export function applyTone(e, tone) {
  if (!tone || !e.skins.length) return { emoji: e.emoji, hex: e.hex, version: e.version };
  const s = e.skins.find((k) => (Array.isArray(k.tone) ? k.tone.every((t) => t === tone) : k.tone === tone));
  return s ? { emoji: s.emoji, hex: s.hex, version: s.version } : { emoji: e.emoji, hex: e.hex, version: e.version };
}

/** 코드 포인트 목록(U+XXXX). */
export function codepoints(str) {
  return Array.from(str).map((c) => 'U+' + c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0'));
}

/** 복사 형식들. */
export function formats(str) {
  const cps = Array.from(str).map((c) => c.codePointAt(0));
  return {
    emoji: str,
    html: cps.map((c) => `&#x${c.toString(16).toUpperCase()};`).join(''),
    js: cps.map((c) => `\\u{${c.toString(16).toUpperCase()}}`).join(''),
    css: cps.map((c) => `\\${c.toString(16).toUpperCase()}`).join(' '),
    codepoints: codepoints(str).join(' '),
  };
}

/** 문자열의 이모지 버전(가장 높은 버전) — 상대 기기에서 보일지 판단에 쓴다. */
export function maxVersionOf(db, text) {
  let v = null;
  for (const h of scanEmoji(db, text)) if (v == null || h.v > v) v = h.v;
  return v;
}

/** 글 끝의 이모지 하나(ZWJ·피부색 시퀀스 통째)를 지운다. 이모지가 아니면 마지막 글자 하나. */
export function removeLastEmoji(db, text) {
  const chars = Array.from(String(text));
  for (let k = Math.max(0, chars.length - 12); k < chars.length; k++) {
    const tail = stripVS(chars.slice(k).join(''));
    if (tail && db.byChar.has(tail)) return chars.slice(0, k).join('');
  }
  return chars.slice(0, -1).join('');
}
