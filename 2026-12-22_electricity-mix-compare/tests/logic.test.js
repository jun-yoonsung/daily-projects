// 실행: node --test tests/   (프로젝트 폴더에서)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  rowAt, metricSeries, commonLatestYear, search, rank, toCSV, citeSentence,
  encodeState, decodeState, withGroups, fmtMetric, DEFAULT_STATE, SOURCES, parseList, changeSummary, ALIASES, rankMissReason, fmt,
} from '../src/logic.js';

const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const load = (...p) => JSON.parse(readFileSync(path.join(DATA, ...p), 'utf8'));
const index = load('index.json');
const meta = load('meta.json');

// 작은 고정 데이터
const fake = {
  years: [2000, 2001, 2002], gen: [100, 200, 0], ci: [500, null, 300], pc: [1, 2, 3],
  coal: [50, 100, 0], gas: [10, 20, 0], oil: [0, 0, 0], nuclear: [30, 40, 0], hydro: [5, 10, 0],
  wind: [5, 20, 0], solar: [0, 10, null], bio: [0, 0, 0], other: [0, 0, 0],
};

test('rowAt: 비중·묶음 지표 계산, 총발전량 0 이나 결측은 null', () => {
  const r = rowAt(fake, 1);
  assert.equal(r.coal, 50);
  assert.equal(r.fossil, 60);
  assert.equal(r.renew, 20);
  assert.equal(r.lowc, 40);
  const z = rowAt(fake, 2);
  assert.equal(z.coal, null);
  assert.equal(z.renew, null);
});

test('metricSeries: 결측 해는 value=null 로 남는다(선이 끊김)', () => {
  const s = metricSeries(fake, 'ci');
  assert.deepEqual(s.map((x) => x.value), [500, null, 300]);
  assert.deepEqual(s.map((x) => x.year), [2000, 2001, 2002]);
});

test('commonLatestYear: 모두 자료가 있는 가장 최근 해', () => {
  const a = { years: [2020, 2021, 2022, 2023, 2024, 2025] };
  const b = { years: [2019, 2020, 2021, 2022, 2023, 2024] };
  const c = { years: [2010, 2022] };
  assert.equal(commonLatestYear([a, b]), 2024);
  assert.equal(commonLatestYear([a, b, c]), 2022);
  assert.equal(commonLatestYear([a, { years: [1990] }]), null);
  assert.equal(commonLatestYear([]), null);
});

test('search: 한국어·영어·코드, 국가 우선, 없으면 빈 배열', () => {
  assert.equal(search(index, '일본')[0].code, 'JPN');
  assert.equal(search(index, 'japan')[0].code, 'JPN');
  assert.equal(search(index, 'jpn')[0].code, 'JPN');
  assert.equal(search(index, '대한')[0].code, 'KOR');
  assert.equal(search(index, 'south korea')[0].code, 'KOR');
  assert.equal(search(index, '세계')[0].code, 'WLD');
  assert.deepEqual(search(index, '없는나라'), []);
  assert.deepEqual(search(index, '   '), []);
  assert.ok(search(index, '아', 5).length <= 5);
});

test('rank: 실제 2024 석탄 비중 순위가 원본 비중으로 직접 계산한 순위와 같다', () => {
  const y = load('y', '2024.json');
  const rows = rank(y, index, { metric: 'coal', countriesOnly: true, minGen: 0 });
  const kor = rows.find((r) => r.code === 'KOR');
  const expected = 1 + rows.filter((r) => r.value > kor.value).length;
  assert.equal(kor.rank, expected);
  assert.ok(Math.abs(kor.value - 30.51) < 0.02, `대한민국 석탄 비중 ${kor.value}`);
  // 내림차순, 지역 제외
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1].value >= rows[i].value);
  assert.ok(rows.every((r) => r.kind === 'country'));
  // 결측 제외: 2024 파일에 있는 국가 수 이하
  assert.ok(rows.length <= meta.coverage['2024']);
});

test('rank: 동점은 같은 순위, 오름차순, 최소 발전량 필터, 결측 제외', () => {
  const idx = [
    { code: 'A', ko: '가', en: 'A', kind: 'country' },
    { code: 'B', ko: '나', en: 'B', kind: 'country' },
    { code: 'C', ko: '다', en: 'C', kind: 'country' },
    { code: 'D', ko: '라', en: 'D', kind: 'region' },
    { code: 'E', ko: '마', en: 'E', kind: 'country' },
  ];
  const yd = { A: { gen: 50, ci: 300 }, B: { gen: 5, ci: 300 }, C: { gen: 20, ci: 100 }, D: { gen: 900, ci: 50 }, E: { gen: 30, ci: null } };
  const r = rank(yd, idx, { metric: 'ci' });
  assert.deepEqual(r.map((x) => [x.code, x.rank]), [['A', 1], ['B', 1], ['C', 3]]);
  const asc = rank(yd, idx, { metric: 'ci', dir: 'asc', countriesOnly: false });
  assert.deepEqual(asc.map((x) => x.code), ['D', 'C', 'A', 'B']);
  const big = rank(yd, idx, { metric: 'ci', minGen: 10 });
  assert.deepEqual(big.map((x) => x.code), ['A', 'C']);
});

test('withGroups: 구성 요소 하나라도 결측이면 묶음 지표는 null', () => {
  const g = withGroups({ coal: 10, gas: 10, oil: null, hydro: 1, wind: 1, solar: 1, bio: 1, other: 1, nuclear: 5 });
  assert.equal(g.fossil, null);
  assert.equal(g.renew, 5);
  assert.equal(g.lowc, 10);
});

test('toCSV: BOM·출처 줄·이스케이프·결측은 빈 칸', () => {
  const csv = toCSV(['나라', '값'], [['가, "나"', 1.23456], ['다', null]], '출처: 테스트');
  assert.ok(csv.startsWith('\ufeff# 출처: 테스트\r\n'));
  const lines = csv.slice(1).trim().split('\r\n');
  assert.equal(lines[1], '나라,값');
  assert.equal(lines[2], '"가, ""나""",1.235');
  assert.equal(lines[3], '다,');
});

test('citeSentence: 받침에 맞는 조사와 출처 포함', () => {
  const s = citeSentence('대한민국', 2024, 'coal', 30.506, 'Ember (2026)');
  assert.equal(s, '대한민국의 2024년 석탄 비중은 30.5%이다 (출처: Ember (2026), CC BY 4.0).');
  const t = citeSentence('일본', 2024, 'ci', 480.2, 'X');
  assert.ok(t.includes('탄소 집약도는 480 gCO₂e/kWh이다'));
  assert.equal(fmtMetric(null, 'ci'), '자료 없음');
});

test('공유 주소: 인코딩 → 디코딩 왕복이 같고, 잘못된 값은 무시 + 경고', () => {
  const codes = new Set(index.map((e) => e.code));
  const st = { t: 'compare', c: ['KOR', 'JPN', 'DEU', 'FRA'], y: 2020, m: 'ci', rm: 'nuclear', ry: 2024, cf: 0, mg: 10 };
  assert.ok(encodeState(st).includes('c=' + st.c.join(',')), '공유 주소의 쉼표는 읽기 쉽게 그대로');
  const back = decodeState(encodeState(st), codes, [1985, 2025]);
  assert.deepEqual(back.state, st);
  assert.deepEqual(back.warnings, []);
  const bad = decodeState('#t=zzz&c=ZZZ,kor,KOR&y=1800&m=nope&mg=-3', codes, [1985, 2025]);
  assert.equal(bad.state.t, 'profile');
  assert.deepEqual(bad.state.c, ['KOR']);
  assert.equal(bad.state.y, null);
  assert.equal(bad.state.m, DEFAULT_STATE.m);
  assert.equal(bad.state.mg, 0);
  assert.equal(bad.warnings.length, 4);
  const none = decodeState('#c=ZZZ', codes, [1985, 2025]);
  assert.deepEqual(none.state.c, ['KOR']);
  const five = decodeState('#c=KOR,JPN,DEU,FRA,USA', codes, [1985, 2025]);
  assert.equal(five.state.c.length, 4);
  assert.deepEqual(decodeState('', codes, [1985, 2025]).state, DEFAULT_STATE);
});

test('실제 데이터 표본: 대한민국 2024 프로필 값', () => {
  const kor = load('c', 'KOR.json');
  const r = rowAt(kor, kor.years.indexOf(2024));
  assert.equal(r.gen, 625.38);
  assert.equal(r.ci, 415.5);
  assert.ok(Math.abs(r.coal - 30.506) < 0.01);
  assert.ok(Math.abs(r.nuclear - 30.182) < 0.01);
  // 기타 재생 구성 값이 비어도 원본 합계 열로 저탄소·재생 비중을 낸다
  assert.ok(Math.abs(r.lowc - (100 * 249.47) / 625.38) < 0.01, `저탄소 ${r.lowc}`);
  assert.ok(Math.abs(r.renew - (100 * 60.72) / 625.38) < 0.01, `재생 ${r.renew}`);
  assert.equal(r.other, 0);
});

test('접근성: 막대 위 글자색과 발전원 색의 대비가 4.5:1 이상', () => {
  const lum = (hex) => {
    let h = hex.replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  for (const s of SOURCES) {
    const [a, b] = [lum(s.ink), lum(s.color)];
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    assert.ok(ratio >= 4.5, `${s.ko} 대비 ${ratio.toFixed(2)}`);
  }
});

test('search: 자주 쓰는 별칭(한국·남한·US·UK·EU 등)도 찾는다', () => {
  assert.equal(search(index, '한국')[0].code, 'KOR');
  assert.equal(search(index, '남한')[0].code, 'KOR');
  assert.equal(search(index, 'us')[0].code, 'USA');
  assert.equal(search(index, 'UK')[0].code, 'GBR');
  assert.equal(search(index, 'eu')[0].code, 'EU27');
  assert.equal(search(index, '대만')[0].code, 'TWN');
  // 별칭이 다른 결과를 밀어내지 않는다
  assert.ok(search(index, 'korea').some((e) => e.code === 'PRK'));
  assert.deepEqual(search(index, '독일').map((e) => e.code), ['DEU']);
});

test('parseList: 쉼표로 여러 나라를 한꺼번에 해석(중복·모름·한도 구분)', () => {
  const r = parseList(index, '일본, 독일 ,프랑스', ['KOR'], 4);
  assert.deepEqual(r.add.map((e) => e.code), ['JPN', 'DEU', 'FRA']);
  assert.deepEqual([r.unknown, r.dup, r.over], [[], [], []]);
  const r2 = parseList(index, '대한민국、japan;;zzzz, 일본, 중국, 미국', ['KOR'], 4);
  assert.deepEqual(r2.add.map((e) => e.code), ['JPN', 'CHN', 'USA']);
  assert.deepEqual(r2.dup.map((e) => e.code), ['KOR', 'JPN']);
  assert.deepEqual(r2.unknown, ['zzzz']);
  assert.deepEqual(r2.over, []);
  const r3 = parseList(index, '일본, 독일, 프랑스, 영국', ['KOR', 'CHN'], 4);
  assert.deepEqual(r3.add.map((e) => e.code), ['JPN', 'DEU']);
  assert.deepEqual(r3.over.map((e) => e.code), ['FRA', 'GBR']);
  assert.deepEqual(parseList(index, ' , ,', [], 4), { add: [], dup: [], unknown: [], over: [] });
});

test('changeSummary: N년 전 대비 비중 %p·탄소 집약도·총발전량 변화와 가장 크게 늘고 준 발전원', () => {
  const c = changeSummary(fake, 2001, 10); // 2001-10 은 없으므로 가장 이른 해 2000 부터
  assert.equal(c.from, 2000);
  assert.equal(c.to, 2001);
  const by = Object.fromEntries(c.items.map((x) => [x.key, x]));
  assert.equal(by.coal.diff, 0); // 50% → 50%
  assert.equal(by.nuclear.diff, 20 - 30); // 30% → 20%
  assert.equal(by.wind.diff, 10 - 5);
  assert.equal(by.ci.diff, null); // 2001 ci 결측
  assert.equal(by.gen.diff, 100); // TWh 차이
  assert.equal(by.gen.pct, 100); // 100 → 200 = +100%
  assert.equal(c.up.key, 'wind'); // 풍력 +5%p 와 태양광 +5%p 동률 → 발전원 순서(SOURCES)상 앞선 풍력
  assert.equal(c.down.key, 'nuclear');
  assert.equal(changeSummary(fake, 2000, 10), null); // 비교할 앞선 해 없음
  // 실제 데이터: 대한민국 2024 vs 2014 — 원본 비중으로 다시 계산한 값과 같다
  const kor = load('c', 'KOR.json');
  const k = changeSummary(kor, 2024, 10);
  assert.equal(k.from, 2014);
  const i0 = kor.years.indexOf(2014), i1 = kor.years.indexOf(2024);
  const share = (key, i) => (100 * kor[key][i]) / kor.gen[i];
  const kc = k.items.find((x) => x.key === 'coal');
  assert.ok(Math.abs(kc.diff - (share('coal', i1) - share('coal', i0))) < 1e-9);
  assert.ok(kc.diff < 0, '한국 석탄 비중은 10년 동안 줄었다');
});

test('ALIASES: 모든 별칭이 데이터에 있는 코드를 가리키고, 별칭끼리 겹치지 않으며, 그 나라가 첫 후보다', () => {
  const codes = new Set(index.map((e) => e.code));
  const seen = new Map();
  for (const [code, list] of Object.entries(ALIASES)) {
    assert.ok(codes.has(code), `${code} 가 데이터에 없음`);
    for (const a of list) {
      assert.ok(!seen.has(a) || seen.get(a) === code, `별칭 ${a} 가 ${seen.get(a)}·${code} 에 겹침`);
      seen.set(a, code);
      assert.equal(search(index, a)[0].code, code, `별칭 ${a}`);
    }
  }
  // 지역도 쉼표 목록으로 추가할 수 있다
  assert.deepEqual(parseList(index, '세계, OECD', ['KOR'], 4).add.map((e) => e.code), ['WLD', 'OECD']);
});

test('rankMissReason: 순위에서 빠진 이유를 조사에 맞게 알려 준다', () => {
  const ent = (code) => index.find((e) => e.code === code);
  const y = load('y', '2024.json');
  assert.equal(rankMissReason(ent('WLD'), y, { metric: 'nuclear', countriesOnly: true, minGen: 0 }), "세계는 지역이라 빠졌습니다. '국가만'을 끄면 순위에 나옵니다.");
  assert.equal(rankMissReason(ent('ABW'), y, { metric: 'nuclear', countriesOnly: true, minGen: 10 }), `아루바는 총발전량(${fmt(y.ABW.gen, 1)} TWh)이 최소 기준 10 TWh 보다 작아 빠졌습니다.`);
  assert.equal(rankMissReason(ent('KOR'), {}, { metric: 'coal', countriesOnly: true, minGen: 0 }), '대한민국은 이 해 자료가 없습니다.');
  assert.equal(rankMissReason(ent('KOR'), { KOR: { gen: 600, coal: null } }, { metric: 'coal', countriesOnly: true, minGen: 0 }), '대한민국은 이 해 석탄 비중 자료가 없습니다.');
});
