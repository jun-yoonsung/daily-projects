// 빈 결과 제안: 영문 자판 → 한글, 자모 편집 거리, 실제 데이터로 제안이 결과를 내는지.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decode, search } from '../src/search.js';
import { engToKor, toJamo, editDistance, buildVocab, suggest, ro } from '../src/suggest.js';

const db = decode(JSON.parse(readFileSync(new URL('../data/emoji.json', import.meta.url), 'utf8')));
const vocab = buildVocab(db);
const hasResults = (q) => search(db, { query: q }).items.length > 0;

test('engToKor: 두벌식 조합(받침 넘김·겹모음·겹받침·된소리)', () => {
  assert.equal(engToKor('rhdiddl'), '고양이');
  assert.equal(engToKor('Ekqhd'), '따봉');
  assert.equal(engToKor('ekfrrhrl'), '닭고기');
  assert.equal(engToKor('ekfr'), '닭');
  assert.equal(engToKor('ghkfkd'), '화랑');
  assert.equal(engToKor('dmlwk'), '의자');
  assert.equal(engToKor('gkxm'), '하트');
  assert.equal(engToKor('rkqt'), '값');
  assert.equal(engToKor('k'), 'ㅏ');
  assert.equal(engToKor('rr'), 'ㄱㄱ');
  assert.equal(engToKor('gkxm 1'), '하트 1');
});

test('toJamo·editDistance', () => {
  assert.equal(toJamo('강'), 'ㄱㅏㅇ');
  assert.equal(editDistance(toJamo('고얌이'), toJamo('고양이')), 1);
  assert.equal(editDistance('abc', 'abc'), 0);
  assert.equal(editDistance('kitten', 'sitting'), 3);
  assert.equal(editDistance('a', 'abcdef', 2), 3); // 길이 차가 한도를 넘으면 일찍 멈춤
});

test('suggest: 자판 실수는 한글 검색어로, 오타·덧붙인 말은 데이터 낱말로', () => {
  const s1 = suggest(vocab, 'rhdiddl', { hasResults });
  assert.equal(s1.keyboard, '고양이');
  const s2 = suggest(vocab, '고얌이', { hasResults });
  assert.equal(s2.keyboard, null);
  assert.ok(s2.words.includes('고양이'), s2.words.join(','));
  const s3 = suggest(vocab, '고양이들', { hasResults });
  assert.ok(s3.words.includes('고양이'), s3.words.join(','));
  // 영어 단어 자체는 한글로 바꾸지 않는다(결과 없는 조합이면 null)
  assert.equal(suggest(vocab, 'xyzzyq', { hasResults }).keyboard, null);
  assert.deepEqual(suggest(vocab, '', { hasResults }), { keyboard: null, stem: null, words: [] });
});

test('suggest: 제안 낱말은 모두 데이터에 있고 검색하면 결과가 나온다', () => {
  for (const q of ['고얌이', '하뜨', '축하해요오', '커퓌', '비헹기']) {
    const { words } = suggest(vocab, q, { hasResults });
    assert.ok(words.length <= 5);
    for (const w of words) assert.ok(hasResults(w), `${q} → ${w}`);
  }
});

test('suggest.stem: 어미·덧붙인 말을 뗀 가장 긴 데이터 낱말', () => {
  assert.equal(suggest(vocab, '축하해', { hasResults }).stem, '축하');
  assert.equal(suggest(vocab, '고양이들', { hasResults }).stem, '고양이');
  assert.equal(suggest(vocab, '비헹기', { hasResults }).stem, null);
  assert.equal(suggest(vocab, '하트', { hasResults }).stem, null); // 검색어 자체가 낱말이면 떼지 않음
  assert.equal(suggest(vocab, '감사합니다', { hasResults }).stem, '감사');
  assert.equal(suggest(vocab, '사랑해요오', { hasResults }).stem, '사랑해');
  assert.equal(suggest(vocab, '파이팅팅', { hasResults }).stem, null); // 남는 '팅팅'은 어미가 아님 → 파이(🥧)로 바꾸지 않음
});

test('suggest: 영문 자판 + 오타(된소리 Shift 빠뜨림) ekqhd → 다봉 → 따봉 제안', () => {
  const r = suggest(vocab, 'ekqhd', { hasResults });
  assert.equal(r.keyboard, null);
  assert.ok(r.words.includes('따봉'), r.words.join(','));
  assert.equal(suggest(vocab, 'cnrgkgo', { hasResults }).stem, '축하'); // 축하해 → 축하
});

test('ro: 받침에 따른 조사', () => {
  assert.equal(ro('사랑'), '으로');
  assert.equal(ro('고양이'), '로');
  assert.equal(ro('하늘'), '로'); // ㄹ 받침
  assert.equal(ro('heart'), '로');
});
