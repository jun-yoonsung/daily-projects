// 결과가 없을 때 제안: (1) 한글 자판을 영문 상태로 친 글자(rhdiddl → 고양이)를 한글로 바꾸기,
// (2) 데이터에 있는 키워드·이름 가운데 자모 단위로 가장 가까운 낱말(오타: 고얌이 → 고양이, 덧붙인 말: 고양이들 → 고양이).
// 화면과 분리된 순수 함수라 Node 테스트에서 그대로 쓴다.

const CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const JUNG = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ'];
const JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

// 두벌식 자판: 영문 키 → 자모 (대문자는 된소리·ㅒ·ㅖ, 나머지 대문자는 소문자와 같음)
const KEY = {
  r: 'ㄱ', R: 'ㄲ', s: 'ㄴ', e: 'ㄷ', E: 'ㄸ', f: 'ㄹ', a: 'ㅁ', q: 'ㅂ', Q: 'ㅃ', t: 'ㅅ', T: 'ㅆ', d: 'ㅇ', w: 'ㅈ', W: 'ㅉ',
  c: 'ㅊ', z: 'ㅋ', x: 'ㅌ', v: 'ㅍ', g: 'ㅎ',
  k: 'ㅏ', o: 'ㅐ', i: 'ㅑ', O: 'ㅒ', j: 'ㅓ', p: 'ㅔ', u: 'ㅕ', P: 'ㅖ', h: 'ㅗ', y: 'ㅛ', n: 'ㅜ', b: 'ㅠ', m: 'ㅡ', l: 'ㅣ',
};
const VOWEL_PAIR = { 'ㅗㅏ': 'ㅘ', 'ㅗㅐ': 'ㅙ', 'ㅗㅣ': 'ㅚ', 'ㅜㅓ': 'ㅝ', 'ㅜㅔ': 'ㅞ', 'ㅜㅣ': 'ㅟ', 'ㅡㅣ': 'ㅢ' };
const JONG_PAIR = { 'ㄱㅅ': 'ㄳ', 'ㄴㅈ': 'ㄵ', 'ㄴㅎ': 'ㄶ', 'ㄹㄱ': 'ㄺ', 'ㄹㅁ': 'ㄻ', 'ㄹㅂ': 'ㄼ', 'ㄹㅅ': 'ㄽ', 'ㄹㅌ': 'ㄾ', 'ㄹㅍ': 'ㄿ', 'ㄹㅎ': 'ㅀ', 'ㅂㅅ': 'ㅄ' };
const JONG_SPLIT = Object.fromEntries(Object.entries(JONG_PAIR).map(([k, v]) => [v, [k[0], k[1]]]));
const isVowel = (j) => JUNG.includes(j);
// 낱말 뒤에 흔히 붙는 어미·조사·감탄 글자(여러 개 이어져도 됨): 축하해요, 감사합니다, 고양이들, 하트~~ 등
export const ENDING = /^(?:\s|합니다|했어|하다|하는|해|한|들|이에요|예요|이야|이|가|은|는|을|를|의|에|도|만|와|과|랑|요|야|오|용|ㅋ|ㅎ|ㅠ|ㅜ|~|!|\?|\.)+$/;

/** 영문 자판으로 친 글을 두벌식 한글로 조합한다. 영문자가 아닌 글자는 그대로 둔다. */
export function engToKor(text) {
  let out = '';
  let cur = null; // { cho, jung, jong }
  const flush = () => {
    if (!cur) return;
    if (cur.cho && cur.jung) {
      out += String.fromCharCode(0xac00 + (CHO.indexOf(cur.cho) * 21 + JUNG.indexOf(cur.jung)) * 28 + JONG.indexOf(cur.jong || ''));
    } else out += (cur.cho || '') + (cur.jung || '');
    cur = null;
  };
  for (const ch of text) {
    const j = KEY[ch] ?? KEY[ch.toLowerCase()];
    if (!j) { flush(); out += ch; continue; }
    if (isVowel(j)) {
      if (cur && cur.cho && !cur.jung) cur.jung = j;
      else if (cur && cur.jung && !cur.jong && VOWEL_PAIR[cur.jung + j]) cur.jung = VOWEL_PAIR[cur.jung + j];
      else if (cur && cur.jong) {
        // 받침을 다음 글자의 첫소리로 넘긴다(겹받침이면 뒤 자음만).
        const sp = JONG_SPLIT[cur.jong];
        const next = sp ? sp[1] : cur.jong;
        cur.jong = sp ? sp[0] : '';
        flush();
        cur = { cho: next, jung: j };
      } else { flush(); cur = { jung: j }; }
    } else {
      if (cur && cur.cho && cur.jung && !cur.jong && JONG.includes(j)) cur.jong = j;
      else if (cur && cur.jong && JONG_PAIR[cur.jong + j]) cur.jong = JONG_PAIR[cur.jong + j];
      else { flush(); cur = { cho: j }; }
    }
  }
  flush();
  return out;
}

/** 한글 음절을 자모로 푼다(겹모음·겹받침은 한 글자로). 비교용. */
export function toJamo(text) {
  let out = '';
  for (const ch of text) {
    const c = ch.codePointAt(0) - 0xac00;
    if (c >= 0 && c < 11172) out += CHO[Math.floor(c / 588)] + JUNG[Math.floor((c % 588) / 28)] + JONG[c % 28];
    else out += ch.toLowerCase();
  }
  return out;
}

/** 편집 거리(레벤슈타인). limit 을 넘으면 limit+1 을 돌려 일찍 멈춘다. */
export function editDistance(a, b, limit = Infinity) {
  const A = [...a];
  const B = [...b];
  if (Math.abs(A.length - B.length) > limit) return limit + 1;
  let prev = Array.from({ length: B.length + 1 }, (_, i) => i);
  for (let i = 1; i <= A.length; i++) {
    const row = [i];
    let best = i;
    for (let k = 1; k <= B.length; k++) {
      row[k] = Math.min(prev[k] + 1, row[k - 1] + 1, prev[k - 1] + (A[i - 1] === B[k - 1] ? 0 : 1));
      if (row[k] < best) best = row[k];
    }
    if (best > limit) return limit + 1;
    prev = row;
  }
  return prev[B.length];
}

/** 키워드 사전: 낱말 → 그 낱말을 키워드·이름으로 가진 이모지 수. 한 번 만들어 재사용. */
export function buildVocab(db) {
  const m = new Map();
  for (const e of db.list) {
    for (const w of new Set([e.ko, ...e.tags])) {
      const k = w.trim();
      if (k) m.set(k, (m.get(k) || 0) + 1);
    }
  }
  return [...m].map(([word, count]) => ({ word, count, jamo: toJamo(word.replace(/\s+/g, '')) }));
}

/**
 * 결과가 없는 검색어에 대한 제안.
 * hasResults(q) 는 그 검색어로 결과가 있는지 알려 주는 함수(자판 변환 확인용).
 * 반환: { keyboard: 한글로 바꾼 검색어 또는 null, stem: 검색어가 그 낱말로 시작하는 가장 긴 데이터 낱말(축하해 → 축하) 또는 null,
 *         words: 가까운 낱말 최대 n개 }
 */
export function suggest(vocab, query, { n = 5, hasResults = () => true } = {}) {
  const q = String(query).normalize('NFC').trim();
  if (!q) return { keyboard: null, stem: null, words: [] };
  let keyboard = null;
  let base = q; // 가까운 낱말을 찾을 기준: 영문 자판으로 친 글이면 한글로 바꾼 것(ekqhd → 다봉 → 따봉 제안)
  if (/^[a-zA-Z\s]+$/.test(q)) {
    const k = engToKor(q);
    if (/[가-힣]/.test(k)) {
      base = k;
      if (hasResults(k)) keyboard = k;
    }
  }
  // 어미·덧붙인 말 떼기: 검색어가 데이터 낱말(2글자 이상) + 흔한 어미·조사(ENDING)로 이루어졌으면 그 낱말 중 가장 긴 것.
  // (파이팅 → 파이 처럼 낱말 일부가 우연히 겹치는 경우를 막으려고 남는 부분이 어미·조사일 때만)
  let stem = null;
  for (const v of vocab) {
    const L = [...v.word].length;
    if (L >= 2 && v.word !== base && base.startsWith(v.word) && ENDING.test(base.slice(v.word.length)) && (!stem || L > [...stem].length)) stem = v.word;
  }
  if (stem && !hasResults(stem)) stem = null;
  const qj = toJamo(base.replace(/\s+/g, ''));
  const limit = Math.max(1, Math.floor([...qj].length / 3));
  const cands = [];
  for (const v of vocab) {
    if (v.word === base) continue;
    let d = editDistance(qj, v.jamo, limit);
    // 검색어가 데이터 낱말로 시작하면(고양이들 → 고양이) 덧붙인 말로 보고 가깝게 친다.
    if (d > limit && [...v.word].length >= 2 && base.startsWith(v.word)) d = limit;
    if (d <= limit) cands.push([d, -v.count, [...v.word].length, v.word]);
  }
  cands.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || (a[3] < b[3] ? -1 : 1));
  const words = cands.map((c) => c[3]).filter((w) => w !== keyboard).slice(0, n);
  return { keyboard, stem, words };
}

/** 조사 '로/으로': 받침이 있으면(ㄹ 받침 제외) '으로', 한글이 아니면 '로'. (사랑 → 으로, 고양이·하늘 → 로) */
export function ro(word) {
  const c = String(word).codePointAt(String(word).length - 1) - 0xac00;
  if (!(c >= 0 && c < 11172)) return '로';
  const jong = c % 28;
  return jong && jong !== 8 ? '으로' : '로';
}
