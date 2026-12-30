import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decode, search, toChosung, isChosungQuery, applyTone, formats, findEmojiInText, maxVersionOf, norm, removeLastEmoji } from '../src/search.js';
import { versionYear, versionOptions, VERSION_YEARS } from '../src/versions.js';

const raw = JSON.parse(readFileSync(new URL('../data/emoji.json', import.meta.url), 'utf8'));
const db = decode(raw);

test('데이터 해석: 개수와 기본 필드', () => {
  assert.equal(db.list.length, raw.meta.count);
  const heart = db.byHex.get('2764');
  assert.equal(heart.ko, '빨간색 하트');
  assert.ok(heart.tags.length > 0);
  assert.equal(heart.en, 'red heart');
});

test('초성 변환과 초성 검색어 판별', () => {
  assert.equal(toChosung('하트 모양'), 'ㅎㅌ ㅁㅇ');
  assert.equal(toChosung('abc'), 'abc');
  assert.ok(isChosungQuery('ㅎㅌ'));
  assert.ok(isChosungQuery(' ㅎ ㅌ '));
  assert.ok(!isChosungQuery('하ㅌ'));
  assert.ok(!isChosungQuery(''));
});

test('정규화: 공백·밑줄·대소문자', () => {
  assert.equal(norm(' Red_Heart '), 'redheart');
});

test('한국어 이름 정확히 일치가 맨 앞', () => {
  const r = search(db, { query: '빨간색 하트' });
  assert.equal(r.items[0].hex, '2764');
});

test('키워드로 찾기: 고양이', () => {
  const r = search(db, { query: '고양이' });
  assert.ok(r.items.length >= 5);
  assert.ok(r.items.slice(0, 5).some((e) => e.hex === '1F408' || e.hex === '1F431'));
});

test('여러 낱말은 모두 맞아야 함(AND)', () => {
  const both = search(db, { query: '웃는 고양이' }).items;
  assert.ok(both.length > 0);
  for (const e of both) {
    const hay = [e._ko, ...e._tags].join(' ');
    assert.ok(hay.includes('웃는') && hay.includes('고양이'), e.ko);
  }
});

test('초성 검색: ㅎㅌ 에 하트가 나온다', () => {
  const r = search(db, { query: 'ㅎㅌ' });
  assert.equal(r.mode, 'chosung');
  assert.ok(r.items.slice(0, 30).some((e) => e.ko.includes('하트')));
});

test('영어 이름·GitHub 단축 코드로 찾기', () => {
  assert.ok(search(db, { query: 'thumbs up' }).items.some((e) => e.hex === '1F44D'));
  assert.equal(search(db, { query: ':+1:' }).items[0]?.hex, '1F44D');
  assert.equal(search(db, { query: 'tada' }).items[0]?.hex, '1F389');
});

test('붙여넣은 이모지로 이름 찾기(ZWJ·피부색 포함)', () => {
  const r = search(db, { query: '👍🏽 ❤️' });
  assert.equal(r.mode, 'emoji');
  assert.deepEqual(r.items.map((e) => e.hex), ['1F44D', '2764']);
  const fam = findEmojiInText(db, '👩‍💻');
  assert.equal(fam.length, 1);
  assert.equal(fam[0].hex, '1F469-200D-1F4BB');
});

test('그룹·버전 필터', () => {
  const food = search(db, { group: 4 }).items;
  assert.ok(food.length > 50 && food.every((e) => e.group === 4));
  const old = search(db, { maxVersion: 5 }).items;
  assert.ok(old.length > 1000 && old.every((e) => e.version <= 5));
  const all = search(db, {}).items.length;
  assert.equal(all, db.list.length);
  assert.ok(search(db, { query: '고양이', maxVersion: 1 }).items.every((e) => e.version <= 1));
});

test('결과 없음', () => {
  const r = search(db, { query: '존재하지않는낱말xyz' });
  assert.equal(r.items.length, 0);
});

test('피부색 적용: 한 사람·두 사람', () => {
  const wave = db.byHex.get('1F44B');
  assert.equal(applyTone(wave, 0).emoji, '👋');
  assert.equal(applyTone(wave, 3).emoji, '👋🏽');
  const shake = db.byHex.get('1F91D');
  assert.equal(applyTone(shake, 5).emoji, '🤝🏿');
  const cat = db.byHex.get('1F408');
  assert.equal(applyTone(cat, 2).emoji, cat.emoji);
});

test('복사 형식', () => {
  const f = formats('👍🏽');
  assert.equal(f.html, '&#x1F44D;&#x1F3FD;');
  assert.equal(f.js, '\\u{1F44D}\\u{1F3FD}');
  assert.equal(f.codepoints, 'U+1F44D U+1F3FD');
});

test('글의 최고 이모지 버전', () => {
  assert.equal(maxVersionOf(db, '안녕 👋'), 0.6);
  assert.equal(maxVersionOf(db, '👋🏽'), 1);
  assert.equal(maxVersionOf(db, '글자만'), null);
});

test('버전 연도 표: 데이터의 모든 버전을 덮는다', () => {
  for (const e of db.list) assert.ok(versionYear(e.version), `연도 없음 ${e.version}`);
  assert.equal(versionYear(13), 2020);
  assert.equal(versionOptions()[0].value, 1);
  const years = VERSION_YEARS.map((x) => x[1]);
  assert.deepEqual(years, [...years].sort((a, b) => a - b));
});

test('모음 칸 마지막 이모지 지우기(ZWJ·피부색·FE0F 통째)', () => {
  assert.equal(removeLastEmoji(db, '🎉👩‍💻'), '🎉');
  assert.equal(removeLastEmoji(db, '😀❤️'), '😀');
  assert.equal(removeLastEmoji(db, '👋🏽👍🏿'), '👋🏽');
  assert.equal(removeLastEmoji(db, '🇰🇷'), '');
  assert.equal(removeLastEmoji(db, 'ab'), 'a');
  assert.equal(removeLastEmoji(db, ''), '');
});

test('초성 ㅊㅎ: 키워드 "축하" 정확 일치가 이름 접두보다 앞', () => {
  const top = search(db, { query: 'ㅊㅎ' }).items.slice(0, 15).map((e) => e.ko);
  assert.ok(top.includes('파티하는 얼굴'), top.join(','));
});

test('검색 보조 동의어: 대상 낱말은 모두 데이터에 있다', async () => {
  const { SYNONYMS } = await import('../src/synonyms.js');
  for (const [k, ws] of Object.entries(SYNONYMS)) {
    for (const w of ws) assert.ok(search(db, { query: w }).items.length > 0, `${k}→${w} 데이터에 없음`);
  }
});

test('검색 보조 동의어: 한국·미안·ㅊㅋ·눈', () => {
  const kr = search(db, { query: '한국' });
  assert.equal(kr.items[0].emoji, '🇰🇷');
  assert.deepEqual(kr.synonyms, ['대한민국']);
  assert.equal(search(db, { query: '태극기' }).items[0].emoji, '🇰🇷');
  assert.ok(search(db, { query: '미안' }).items.slice(0, 3).some((e) => e.hex === '1F647'));
  assert.ok(search(db, { query: 'ㅊㅋ' }).items.slice(0, 10).some((e) => e.emoji === '🥳'));
  const snow = search(db, { query: '눈' }).items.slice(0, 10).map((e) => e.emoji);
  assert.ok(snow.includes('❄️') && snow.includes('👁️'), snow.join(''));
  assert.deepEqual(search(db, { query: '고양이' }).synonyms, []);
  assert.equal(search(db, { query: '화이팅' }).items[0].emoji, '💪');
  assert.ok(search(db, { query: '졸려' }).items.some((e) => e.emoji === '😪'));
});

test('visible: 보이지 않는 이모지를 숨기고 숨긴 수를 센다', () => {
  const hide = new Set(['👍', '👎']);
  const all = search(db, { query: '엄지' });
  const r = search(db, { query: '엄지', visible: (e) => !hide.has(e.emoji) });
  assert.equal(r.hidden, all.items.filter((e) => hide.has(e.emoji)).length);
  assert.ok(r.hidden >= 1);
  assert.ok(!r.items.some((e) => hide.has(e.emoji)));
  assert.equal(r.items.length + r.hidden, all.items.length);
  assert.equal(search(db, {}).hidden, 0);
});
