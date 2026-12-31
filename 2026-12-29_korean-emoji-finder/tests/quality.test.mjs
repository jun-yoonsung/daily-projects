// 검색 품질 표본: 자주 쓰는 한국어 낱말 50개에 대해 '누구나 기대할 만한' 이모지 하나가 상위 10위 안에 드는지.
// 기대 이모지는 사람이 정한 것(데이터 아님)이고, 결과는 README 의 검색 품질 항목에 적는다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decode, search } from '../src/search.js';

const db = decode(JSON.parse(readFileSync(new URL('../data/emoji.json', import.meta.url), 'utf8')));
export const SAMPLE = [
  ['웃음', '😂'], ['하트', '❤️'], ['축하', '🥳'], ['감사', '🙏'], ['미안', '🙏'], ['화남', '💢'], ['울음', '😭'], ['박수', '👏'],
  ['불', '🔥'], ['별', '⭐'], ['꽃', '🌸'], ['생일', '🎂'], ['커피', '☕'], ['술', '🍺'], ['돈', '💵'], ['집', '🏠'],
  ['학교', '🏫'], ['비행기', '✈️'], ['비', '🌧️'], ['눈', '❄️'], ['해', '☀️'], ['달', '🌙'], ['개', '🐶'], ['고양이', '🐱'],
  ['음악', '🎵'], ['공부', '📚'], ['운동', '🏋️'], ['축구', '⚽'], ['컴퓨터', '💻'], ['사랑', '😍'],
  // 2026-12-30 추가: 순위 규칙을 고친 뒤 새로 고른 10개(규칙을 맞추려고 고르지 않음)
  ['돼지', '🐷'], ['피자', '🍕'], ['선물', '🎁'], ['크리스마스', '🎄'], ['잠', '😴'], ['물', '💧'], ['전화', '📞'],
  ['자동차', '🚗'], ['눈물', '😢'], ['엄지', '👍'],
  // 2026-12-30 2차 추가: 자판·어미 기능을 만든 뒤 새로 고른 10개(규칙을 맞추려고 고르지 않음)
  ['책', '📖'], ['사과', '🍎'], ['병원', '🏥'], ['버스', '🚌'], ['우산', '☂️'], ['나무', '🌳'], ['시계', '⌚'],
  ['카메라', '📷'], ['토끼', '🐰'], ['무지개', '🌈'],
];

test('검색 품질 표본: 상위 10위 안 비율 80% 이상', () => {
  const misses = [];
  let hit = 0;
  for (const [q, want] of SAMPLE) {
    const top = search(db, { query: q }).items.slice(0, 10).map((e) => e.emoji);
    if (top.includes(want)) hit++;
    else misses.push(`${q}→${want}`);
  }
  console.log(`검색 품질 표본 ${hit}/${SAMPLE.length} (${Math.round((hit / SAMPLE.length) * 100)}%), 놓친 것: ${misses.join(', ') || '없음'}`);
  assert.ok(hit / SAMPLE.length >= 0.8, misses.join(', '));
});

// 2026-12-31 처음 온 사용자 재점검 2차: “축하”에 🎉 가 12번째이던 문제(🎉 는 키워드로만 ‘축하’가 맞아 원래 순서 뒤쪽) → 동의어 축하→파티(🎉 이름)로 이름 일치 점수를 받게 함.
test('축하·ㅊㅋ 로 🎉 가 앞쪽에 나온다', () => {
  const rank = (q) => search(db, { query: q }).items.findIndex((e) => e.emoji === '🎉');
  assert.ok(rank('축하') >= 0 && rank('축하') < 3, `축하 → 🎉 ${rank('축하')}위`);
  assert.ok(rank('ㅊㅋ') >= 0 && rank('ㅊㅋ') < 10, `ㅊㅋ → 🎉 ${rank('ㅊㅋ')}위`);
  // 데이터에서 ‘축하’로 바로 맞는 이모지(㊗️·🥳)는 계속 나온다
  const top = search(db, { query: '축하' }).items.slice(0, 5).map((e) => e.emoji);
  assert.ok(top.includes('㊗️') && top.includes('🥳'));
});
