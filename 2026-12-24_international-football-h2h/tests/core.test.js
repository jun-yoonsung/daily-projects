import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeMatches, goalMult, expected, computeElo, probs, predict, headToHead, teamRecord, eloHistory,
  ranking, rankOf, searchTeams, resolveTeam, h2hCSV, summaryText, parseState, stateToHash, DEFAULT_STATE,
  fitModel, evaluate, baseRates, evaluateBase, kindOk, perspective, tournamentRecord, recentForm, calibrationGap, opponentSummary, toughestOpponent, rankingCSV, teamSummaryText, indexGoals, h2hScorers, goalsText,
} from '../src/core.js';

// 고정 소형 데이터: 팀 0=대한민국, 1=일본, 2=이란, 3=산마리노
const teams = [
  { en: 'South Korea', ko: '대한민국', n: 5, first: '2000-01-01', last: '2020-01-10' },
  { en: 'Japan', ko: '일본', n: 4, first: '2000-01-01', last: '2020-01-10' },
  { en: 'Iran', ko: '이란', n: 2, first: '2000-01-05', last: '2010-03-01' },
  { en: 'San Marino', ko: '산마리노', n: 1, first: '1990-01-01', last: '1990-01-01' },
];
const meta = {
  tournaments: [['Friendly', 0], ['FIFA World Cup', 4], ['AFC Asian Cup', 3]],
  places: [['South Korea', '대한민국'], ['Japan', '일본'], ['Qatar', '카타르']],
  cities: ['Seoul', 'Tokyo', 'Doha, "Main"'],
};
// [dayDelta, h, a, hs, as, t, place, city, flags]
const json = {
  base: '2000-01-01', stride: 9, rows: [
    0, 0, 1, 2, 1, 0, 0, 0, 0, // 2000-01-01 한국 2:1 일본 (친선, 서울)
    4, 2, 0, 0, 0, 1, 2, 2, 1, // 2000-01-05 이란 0:0 한국 (월드컵, 중립)
    3640, 1, 0, 3, 0, 2, 1, 1, 0, // 2009-12-23 일본 3:0 한국 (아시안컵, 도쿄)
    68, 0, 2, 1, 1, 2, 2, 2, 1 + 2 * 1, // 2010-03-01 한국 1:1 이란 (중립, 승부차기 한국 승)
    3602, 0, 1, 4, 0, 1, 2, 2, 1, // 2020-01-10 한국 4:0 일본 (월드컵, 중립)
  ],
};
const tourK = meta.tournaments.map((t) => t[1]);
const ms = decodeMatches(json, tourK);

test('decodeMatches: 날짜 누적·플래그·K 등급', () => {
  assert.equal(ms.length, 5);
  assert.deepEqual(ms.map((m) => m.date), ['2000-01-01', '2000-01-05', '2009-12-23', '2010-03-01', '2020-01-10']);
  assert.equal(ms[1].neutral, true);
  assert.equal(ms[3].so, 1);
  assert.equal(ms[3].neutral, true);
  assert.equal(ms[4].k, 4);
  assert.throws(() => decodeMatches({ base: '2000-01-01', stride: 9, rows: [1, 2, 3] }), /형식/);
});

test('goalMult·expected: World Football Elo 공식', () => {
  assert.equal(goalMult(0), 1); assert.equal(goalMult(1), 1); assert.equal(goalMult(-2), 1.5);
  assert.equal(goalMult(3), 14 / 8); assert.equal(goalMult(5), 2);
  assert.equal(expected(0), 0.5);
  assert.ok(Math.abs(expected(400) - 10 / 11) < 1e-12);
});

test('computeElo: 손 계산과 일치·제로섬', () => {
  const elo = computeElo(ms, 4);
  // 1경기: 한국 홈(+100) 2:1 승, 친선 K=20
  const we1 = 1 / (1 + 10 ** (-100 / 400));
  const d1 = 20 * 1 * (1 - we1);
  assert.ok(Math.abs(elo.post[0] - (1500 + d1)) < 1e-9);
  assert.ok(Math.abs(elo.post[1] - (1500 - d1)) < 1e-9);
  // 2경기: 이란(1500) vs 한국(1500+d1) 중립 0:0, 월드컵 K=60
  const kr1 = 1500 + d1;
  const we2 = 1 / (1 + 10 ** (-(1500 - kr1) / 400));
  const d2 = 60 * (0.5 - we2);
  assert.ok(Math.abs(elo.pre[3] - kr1) < 1e-9);
  assert.ok(Math.abs(elo.post[2] - (1500 + d2)) < 1e-9);
  // 승부차기는 무승부 처리: 4경기 한국-이란 1:1 → w=0.5
  const total = elo.rating.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(total - 4 * 1500) < 1e-9, '레이팅 합 보존');
  assert.deepEqual([...elo.played], [5, 3, 2, 0]);
});

test('probs·predict: 합 1, 대칭, 장소 효과', () => {
  const p = { theta: 120, s: 440, homeAdv: 100 };
  const x = probs(0, p);
  assert.ok(Math.abs(x.win + x.draw + x.loss - 1) < 1e-12);
  assert.ok(Math.abs(x.win - x.loss) < 1e-12);
  assert.ok(x.draw > 0.25 && x.draw < 0.4);
  const n = predict(1800, 1700, 'N', p), a = predict(1800, 1700, 'A', p), b = predict(1800, 1700, 'B', p);
  assert.equal(n.d, 100); assert.equal(a.d, 200); assert.equal(b.d, 0);
  assert.ok(a.win > n.win && n.win > b.win);
  const big = probs(2000, p);
  assert.ok(big.win > 0.99 && big.draw >= 0);
});

test('headToHead: 전적·필터·최다 점수 차·승부차기', () => {
  const h = headToHead(ms, 0, 1);
  assert.equal(h.n, 3);
  assert.deepEqual([h.w, h.d, h.l, h.gf, h.ga], [2, 0, 1, 6, 4]);
  assert.equal(h.first.m.date, '2000-01-01');
  assert.equal(h.last.m.date, '2020-01-10');
  assert.equal(h.list[0].m.date, '2020-01-10', '최신순');
  assert.equal(h.biggestA.m.date, '2020-01-10');
  assert.equal(h.biggestB.m.date, '2009-12-23');
  const comp = headToHead(ms, 0, 1, { kind: 'competitive' });
  assert.deepEqual([comp.n, comp.w, comp.l], [2, 1, 1]);
  const fr = headToHead(ms, 0, 1, { kind: 'friendly' });
  assert.equal(fr.n, 1);
  const from = headToHead(ms, 0, 1, { fromYear: 2010 });
  assert.equal(from.n, 1);
  // 반대 관점
  const r = headToHead(ms, 1, 0);
  assert.deepEqual([r.w, r.l, r.gf, r.ga], [1, 2, 4, 6]);
  // 승부차기
  const ki = headToHead(ms, 0, 2);
  assert.deepEqual([ki.n, ki.d, ki.soW, ki.soL], [2, 2, 1, 0]);
  assert.equal(ki.list[0].so, 'W');
  assert.equal(headToHead(ms, 2, 0).list[0].so, 'L');
  // 없음
  const none = headToHead(ms, 0, 3);
  assert.equal(none.n, 0); assert.equal(none.first, null); assert.equal(none.biggestA, null);
});

test('teamRecord·eloHistory·perspective·kindOk', () => {
  const r = teamRecord(ms, 0);
  assert.deepEqual([r.n, r.w, r.d, r.l, r.gf, r.ga], [5, 2, 2, 1, 7, 5]);
  assert.equal(r.list[0].m.date, '2020-01-10');
  assert.equal(teamRecord(ms, 0, { kind: 'friendly' }).n, 1);
  const elo = computeElo(ms, 4);
  const hist = eloHistory(ms, elo, 1);
  assert.equal(hist.length, 3);
  assert.equal(hist[2][1], elo.rating[1]);
  assert.equal(perspective(ms[2], 0).venue, 'A');
  assert.equal(perspective(ms[2], 1).venue, 'H');
  assert.equal(perspective(ms[1], 0).venue, 'N');
  assert.ok(kindOk(ms[0], 'friendly') && !kindOk(ms[0], 'competitive') && kindOk(ms[0], 'all'));
});

test('ranking: 필터·정렬·등수', () => {
  const elo = computeElo(ms, 4);
  const all = ranking(elo, teams);
  assert.equal(all.length, 4);
  for (let i = 1; i < all.length; i++) assert.ok(all[i - 1].rating >= all[i].rating);
  assert.deepEqual(all.map((r) => r.rank), [1, 2, 3, 4]);
  const active = ranking(elo, teams, { activeSince: '2015-01-01' });
  assert.deepEqual(active.map((r) => r.team).sort(), [0, 1]);
  const minM = ranking(elo, teams, { minMatches: 3 });
  assert.equal(minM.length, 2);
  assert.equal(rankOf(minM, 2), null);
  assert.equal(rankOf(all, all[0].team), 1);
});

test('searchTeams·resolveTeam: 한/영·별칭·악센트·없음', () => {
  assert.equal(resolveTeam(teams, '일본'), 1);
  assert.equal(resolveTeam(teams, 'japan'), 1);
  assert.equal(resolveTeam(teams, '한국'), 0);
  assert.equal(resolveTeam(teams, 'KOR'), 0);
  assert.equal(resolveTeam(teams, 'san'), 3);
  assert.equal(resolveTeam(teams, 'zzzz'), -1);
  assert.deepEqual(searchTeams(teams, ''), []);
  assert.equal(resolveTeam([{ en: 'Curaçao', ko: '퀴라소', n: 1 }], 'curacao'), 0);
  // 앞부분 일치가 포함보다 먼저
  const t2 = [{ en: 'Guinea-Bissau', ko: '기니비사우', n: 300 }, { en: 'Guinea', ko: '기니', n: 100 }];
  assert.equal(resolveTeam(t2, '기니'), 1, '정확 일치 우선');
});

test('h2hCSV·summaryText: 머리글·행 수·따옴표·출처', () => {
  const h = headToHead(ms, 0, 2);
  const csv = h2hCSV(h, teams, meta, 0);
  const lines = csv.replace(/^\ufeff/, '').trim().split('\r\n');
  assert.equal(lines.length, 1 + h.n);
  assert.ok(lines[0].startsWith('날짜,홈,원정'));
  assert.ok(lines[1].includes('"Doha, ""Main"""'), 'CSV 따옴표 처리');
  assert.ok(lines[1].includes(',South Korea,'), '승부차기 승자');
  const pred = { win: 0.5, draw: 0.3, loss: 0.2 };
  const s = summaryText(headToHead(ms, 0, 1, { kind: 'competitive', fromYear: 2000 }), teams, 0, 1, pred, { asOf: '2026-11-17', kind: 'competitive', fromYear: 2000 });
  assert.match(s, /대한민국 vs 일본 2000년 이후 공식 경기 역대 전적: 2경기 1승 0무 1패/);
  assert.match(s, /승 50% · 무 30% · 일본 승 20%/);
  assert.match(s, /출처: martj42\/international_results \(CC0\), 2026-11-17 기준/);
  assert.match(summaryText(headToHead(ms, 0, 3), teams, 0, 3, null, {}), /맞대결 기록 없음/);
});

test('parseState·stateToHash: 왕복·잘못된 값 무시', () => {
  const st = { ...DEFAULT_STATE, a: 'Jordan', b: 'South Korea', venue: 'B', kind: 'competitive', from: 2000 };
  assert.deepEqual(parseState(stateToHash(st)), st);
  const t = parseState(stateToHash({ ...DEFAULT_STATE, tab: 'team', team: 'Côte' }));
  assert.equal(t.tab, 'team'); assert.equal(t.team, 'Côte');
  const r = parseState(stateToHash({ ...DEFAULT_STATE, tab: 'rank', rmin: 0, ractive: 0 }));
  assert.deepEqual([r.tab, r.rmin, r.ractive], ['rank', 0, 0]);
  const bad = parseState('#tab=xx&venue=Q&kind=zz&from=1700&rmin=-3&ractive=7');
  assert.deepEqual(bad, DEFAULT_STATE);
  assert.deepEqual(parseState(''), DEFAULT_STATE);
});

test('fitModel·evaluate·baseRates: 시간 순 평가 동작', () => {
  // 강팀(0)이 약팀(1)을 반복해서 이기는 합성 일정 → Elo 모델이 기준 모델보다 나아야 함
  const rows = [];
  for (let i = 0; i < 400; i++) {
    const r = i % 10;
    const hs = r < 7 ? 2 : r < 9 ? 1 : 0, as = r < 7 ? 0 : r < 9 ? 1 : 1;
    rows.push(i ? 3 : 0, i % 2 ? 1 : 0, i % 2 ? 0 : 1, i % 2 ? as : hs, i % 2 ? hs : as, 0, 0, 0, 1);
  }
  const m2 = decodeMatches({ base: '2000-01-01', stride: 9, rows }, [0]);
  const elo = computeElo(m2, 2);
  const train = { from: '2000-01-01', to: '2002-12-31' }, testR = { from: '2003-01-01' };
  const p = fitModel(m2, elo, train);
  assert.ok(p.theta >= 0 && p.s > 0 && p.trainN > 0);
  const ev = evaluate(m2, elo, p, testR);
  const base = evaluateBase(m2, baseRates(m2, train), testR);
  assert.equal(ev.n, base.n);
  assert.ok(ev.logLoss < base.logLoss, `${ev.logLoss} < ${base.logLoss}`);
  assert.equal(ev.calibration.reduce((a, b) => a + b.n, 0), ev.n);
  assert.throws(() => fitModel(m2, elo, { from: '2100-01-01' }), /경기가 없습니다/);
});

test('similarOutcomes: 비슷한 전력 차 경기의 실제 결과(대칭 포함)', async () => {
  const { similarOutcomes } = await import('../src/core.js');
  const elo = computeElo(ms, 4);
  // 첫 경기: 홈(+100) 차 100, 한국 승
  const a = similarOutcomes(ms, elo, 100, { width: 1, range: { to: '2000-01-01' } });
  assert.deepEqual([a.n, a.win, a.draw, a.loss], [1, 1, 0, 0]);
  // 반대 관점(-100) → 같은 경기를 원정팀 기준으로 셈 → 패
  const b = similarOutcomes(ms, elo, -100, { width: 1, range: { to: '2000-01-01' } });
  assert.deepEqual([b.n, b.win, b.loss], [1, 0, 1]);
  const none = similarOutcomes(ms, elo, 5000, {});
  assert.equal(none.n, 0); assert.ok(Number.isNaN(none.win));
  const all = similarOutcomes(ms, elo, 0, { width: 10000 });
  assert.equal(all.n, ms.length);
  assert.ok(Math.abs(all.win + all.draw + all.loss - 1) < 1e-12);
});

test('tournamentRecord: 대회별 출전 연도·전적·득실, 경기 많은 순', () => {
  // 대한민국: 월드컵 2000(0:0 무), 2020(4:0 승) / 아시안컵 2009(0:3 패), 2010(1:1 무·승부차기 승)
  const rows = tournamentRecord(ms, 0, [1, 2]);
  assert.equal(rows.length, 2);
  const wc = rows.find((r) => r.t === 1), ac = rows.find((r) => r.t === 2);
  assert.deepEqual([wc.n, wc.w, wc.d, wc.l, wc.gf, wc.ga, wc.editions, wc.firstYear, wc.lastYear], [2, 1, 1, 0, 4, 0, 2, 2000, 2020]);
  assert.deepEqual([ac.n, ac.w, ac.d, ac.l, ac.gf, ac.ga, ac.editions, ac.soW], [2, 0, 1, 1, 1, 4, 2, 1]);
  // 한 대회 연도에 여러 경기는 출전 1회로 센다 + 일본 관점
  const jp = tournamentRecord(ms, 1, [1, 2]);
  assert.deepEqual(jp.map((r) => [r.t, r.n, r.w, r.l]).sort(), [[1, 1, 0, 1], [2, 1, 1, 0]]);
  // 해당 대회 경기가 없으면 빈 배열, 산마리노는 경기 자체 없음
  assert.deepEqual(tournamentRecord(ms, 3, [1, 2]), []);
  assert.deepEqual(tournamentRecord(ms, 0, []), []);
});

test('recentForm: 최근 n경기(최신이 앞)와 승무패 개수', () => {
  const h = headToHead(ms, 0, 1);
  const f = recentForm(h.list, 2);
  assert.deepEqual(f.list.map((p) => p.res), ['W', 'L']);
  assert.deepEqual([f.w, f.d, f.l, f.gf, f.ga], [1, 0, 1, 4, 3]);
  const all = recentForm(h.list, 10);
  assert.equal(all.list.length, 3);
  assert.deepEqual(recentForm([], 5), { list: [], w: 0, d: 0, l: 0, gf: 0, ga: 0 });
});

test('summaryText: 3경기 이상이면 최근 흐름 포함 · calibrationGap', () => {
  const s = summaryText(headToHead(ms, 0, 1), teams, 0, 1, null, {});
  assert.match(s, /3경기 2승 0무 1패/);
  assert.match(s, /최근 3경기 2승 0무 1패/);
  assert.doesNotMatch(summaryText(headToHead(ms, 0, 2), teams, 0, 2, null, {}), /최근/);
  const g = calibrationGap([{ n: 100, predicted: 0.3, observed: 0.35 }, { n: 50, predicted: 0.6, observed: 0.52 }, { n: 5, predicted: 0.9, observed: 0.2 }], 30);
  assert.equal(g.bins, 2);
  assert.ok(Math.abs(g.max - 0.08) < 1e-12);
  assert.deepEqual(calibrationGap([], 30), { max: 0, bins: 0 });
});

test('opponentSummary·toughestOpponent: 상대별 전적과 가장 어려운 상대', () => {
  const rows = opponentSummary(ms, 0);
  // 대한민국: 일본 3경기(2승 1패, 6:4), 이란 2경기(2무, 1:1)
  assert.deepEqual(rows.map((r) => [r.opp, r.n, r.w, r.d, r.l, r.gf, r.ga]), [[1, 3, 2, 0, 1, 6, 4], [2, 2, 0, 2, 0, 1, 1]]);
  assert.equal(rows[0].last, '2020-01-10');
  // 승점률: 일본 2/3, 이란 1/2 → 이란이 더 어려움
  assert.equal(toughestOpponent(rows, 2).opp, 2);
  assert.ok(Math.abs(toughestOpponent(rows, 2).rate - 0.5) < 1e-12);
  assert.equal(toughestOpponent(rows, 3).opp, 1);
  assert.equal(toughestOpponent(rows, 4), null);
  assert.deepEqual(opponentSummary(ms, 3), []);
});

test('rankingCSV: 머리글·행 순서·BOM', () => {
  const elo = computeElo(ms, teams.length);
  const rows = ranking(elo, teams, { minMatches: 1 });
  const lines = rankingCSV(rows, teams).replace(/^\ufeff/, '').trim().split('\r\n');
  assert.equal(lines[0], '순위,전체 순위,팀(한국어),team,연맹,Elo,경기 수,마지막 경기');
  assert.equal(lines.length, rows.length + 1);
  assert.ok(lines[1].startsWith(`1,1,${teams[rows[0].team].ko},${teams[rows[0].team].en},,${rows[0].rating.toFixed(1)},`));
  // 연맹 필터: 순위는 연맹 안, 전체 순위는 그대로
  const ct = teams.map((t, i) => ({ ...t, c: i === 0 ? 'AFC' : 'UEFA' }));
  const sub = ranking(elo, ct, { minMatches: 1, conf: 'AFC' });
  const l2 = rankingCSV(sub, ct).replace(/^\ufeff/, '').trim().split('\r\n');
  assert.equal(l2.length, 2);
  assert.ok(l2[1].startsWith(`1,${sub[0].wrank},대한민국,South Korea,AFC,`));
  assert.ok(rankingCSV(rows, teams).startsWith('\ufeff'));
});

test('teamSummaryText: 수치·선택 항목·출처', () => {
  const rec = teamRecord(ms, 0);
  const rows = opponentSummary(ms, 0);
  const s = teamSummaryText('대한민국', { rating: 1523.6, rank: 3, rankN: 10, rec, form: recentForm(rec.list, 2),
    tough: toughestOpponent(rows, 2), toughName: '이란', topTour: ['FIFA 월드컵', tournamentRecord(ms, 0, [1])[0]], asOf: '2026-11-17' });
  assert.match(s, /^대한민국 국가대표: Elo 1524\(활동 팀 10개 중 3위\), 역대 5경기 2승 2무 1패\(득실 7:5\)\./);
  assert.match(s, /최근 2경기 1승 1무 0패\./);
  assert.match(s, /FIFA 월드컵 2회 출전 2경기 1승 1무 0패\./);
  assert.match(s, /가장 어려운 상대\(10경기 이상\): 이란 2경기 0승 2무 0패\./);
  assert.match(s, /출처: martj42\/international_results \(CC0\), 2026-11-17 기준\.$/);
  const bare = teamSummaryText('산마리노', { rating: 1500, rank: null, rec: teamRecord(ms, 3), asOf: '' });
  assert.equal(bare, '산마리노 국가대표: Elo 1500, 역대 0경기 0승 0무 0패(득실 0:0). 출처: martj42/international_results (CC0).');
});

test('indexGoals·h2hScorers: 팀별 득점자·자책골 제외·원정 경기 쪽 구분·기록 범위', () => {
  // 경기 0: 한국(홈) 2:1 일본 / 경기 2: 일본(홈) 3:0 한국 / 경기 4: 한국 4:0 일본(중립, 한국이 홈 표기)
  const goals = { stride: 5, names: ['손', '기성용', '혼다', '가가와'], rows: [
    0, 0, 0, 10, 0,  0, 1, 0, 50, 1,  0, 2, 1, 70, 0,     // 손, 기성용(PK) / 혼다
    2, 2, 0, 5, 0,   2, 2, 0, 20, 0,  2, 3, 0, -1, 0,     // 일본 홈: 혼다 2, 가가와
    4, 0, 0, 1, 0,   4, 0, 0, 2, 0,   4, 3, 0, 3, 2,      // 손 2, 가가와 자책골(한국 득점)
  ] };
  const idx = indexGoals(goals);
  assert.equal(idx.get(2).length, 3);
  const h = headToHead(ms, 0, 1);
  const r = h2hScorers(idx, h.list, 5);
  assert.deepEqual(r.a.map((x) => [x.name, x.goals, x.pens]), [['손', 3, 0], ['기성용', 1, 1]]);
  assert.deepEqual(r.b.map((x) => [x.name, x.goals]), [['혼다', 3], ['가가와', 1]]);
  assert.equal(r.ownGoals, 1);
  assert.equal(r.goalsAll, 10);       // 2+1, 0+3, 4+0
  assert.equal(r.goalsRecorded, 9);   // 경기 4 는 4골 중 3골만 기록
  // B 관점으로 뒤집으면 a/b 가 바뀜
  const rb = h2hScorers(idx, headToHead(ms, 1, 0).list, 5);
  assert.equal(rb.a[0].name, '혼다');
  assert.equal(h2hScorers(idx, [], 5).goalsAll, 0);
  assert.throws(() => indexGoals({ stride: 4, names: [], rows: [] }), /형식/);
});

test('goalsText: 팀별·분 순·PK/자책 표시', () => {
  const gs = [{ name: 'B', side: 0, minute: 50, pen: true, og: false }, { name: 'A', side: 0, minute: 10, pen: false, og: false },
    { name: 'C', side: 1, minute: -1, pen: false, og: true }];
  assert.equal(goalsText(gs, '한국', '일본'), "한국: A 10', B 50'(PK) · 일본: C(자책)");
  assert.equal(goalsText([gs[2]], '한국', '일본'), '일본: C(자책)');
  assert.equal(goalsText(undefined, '한국', '일본'), '');
});

test('ranking: 대륙 연맹 필터·연맹 내 등수·confRank', async () => {
  const { CONFS, confRank } = await import('../src/core.js');
  const ct = teams.map((t, i) => ({ ...t, c: ['AFC', 'AFC', 'AFC', 'UEFA'][i] }));
  const elo = computeElo(ms, 4);
  const all = ranking(elo, ct);
  const afc = ranking(elo, ct, { conf: 'AFC' });
  assert.equal(afc.length, 3);
  assert.ok(afc.every((r) => ct[r.team].c === 'AFC'));
  assert.deepEqual(afc.map((r) => r.rank), [1, 2, 3]);              // 연맹 안 등수
  assert.deepEqual(afc.map((r) => r.wrank), afc.map((r) => rankOf(all, r.team))); // 전체 등수 유지
  assert.deepEqual(ranking(elo, ct, { conf: 'UEFA' }).map((r) => r.team), [3]);
  assert.equal(ranking(elo, ct, { conf: 'OFC' }).length, 0);
  assert.equal(ranking(elo, ct, { conf: '' }).length, 4);
  // confRank: 팀의 연맹 안 등수(필터 조건 같음), 연맹 없음이면 null
  const kor = confRank(all, ct, 0);
  assert.equal(kor.conf, 'AFC'); assert.equal(kor.rank, afc.find((r) => r.team === 0).rank); assert.equal(kor.of, 3);
  assert.equal(confRank(all, teams, 0), null);
  assert.ok(CONFS.AFC.includes('아시아'));
  // 상태 주소 왕복, 잘못된 연맹 무시
  const st = parseState(stateToHash({ ...DEFAULT_STATE, tab: 'rank', rconf: 'UEFA' }));
  assert.equal(st.rconf, 'UEFA');
  assert.equal(parseState('#tab=rank&rconf=XYZ').rconf, '');
});

test('teamSummaryText: 연맹 안 등수', () => {
  const rec = { n: 10, w: 5, d: 3, l: 2, gf: 12, ga: 8 };
  const s = teamSummaryText('대한민국', { rating: 1838, rank: 31, rankN: 227, confRank: { conf: 'AFC', rank: 4, of: 44 }, rec });
  assert.ok(s.includes('(활동 팀 227개 중 31위, AFC 아시아 44팀 중 4위)'), s);
  assert.ok(!teamSummaryText('X', { rating: 1500, rank: 3, rankN: 10, rec }).includes('팀 중'), '연맹 없으면 생략');
});

test('summaryText: 예측에 두 팀 현재 Elo(선택)', () => {
  const pred = { win: 0.2, draw: 0.27, loss: 0.53 };
  const s = summaryText(headToHead(ms, 0, 1), teams, 0, 1, pred, { venueText: '중립', elos: [1838.4, 1976.6] });
  assert.ok(s.includes('Elo 예측(중립, 대한민국 1838 vs 일본 1977) 대한민국 승 20%'), s);
  assert.ok(summaryText(headToHead(ms, 0, 1), teams, 0, 1, pred, {}).includes('Elo 예측(중립) '));
});

test('groupForecast: 4팀 리그 확률·기대 승점·1위·2위 안 확률(전수 계산)', async () => {
  const { groupForecast } = await import('../src/core.js');
  const params = { theta: 122, s: 440, homeAdv: 100 };
  // 같은 전력: 모두 대칭
  const eq = groupForecast([1700, 1700, 1700, 1700], params);
  assert.equal(eq.pairs.length, 6);
  for (const p of eq.pairs) assert.ok(Math.abs(p.win + p.draw + p.loss - 1) < 1e-9 && Math.abs(p.win - p.loss) < 1e-9);
  for (const t of eq.teams) assert.ok(Math.abs(t.xPts - eq.teams[0].xPts) < 1e-9);
  assert.ok(Math.abs(eq.teams.reduce((a, t) => a + t.top2, 0) - 2) < 1e-9, '2위 안 확률 합 = 2');
  assert.ok(Math.abs(eq.teams.reduce((a, t) => a + t.first, 0) - 1) < 1e-9, '1위 확률 합 = 1');
  for (const t of eq.teams) assert.ok(Math.abs(t.top2 - 0.5) < 1e-9 && Math.abs(t.first - 0.25) < 1e-9, `대칭이면 정확히 50%·25% (${t.top2})`);
  assert.equal(eq.outcomes, 729);
  // 기대 승점 = Σ(3·승 + 무), 강팀이 더 높음, 개최국 이점
  const g = groupForecast([1900, 1700, 1600, 1500], params);
  assert.ok(Math.abs(g.teams.reduce((a, t) => a + t.top2, 0) - 2) < 1e-9 && Math.abs(g.teams.reduce((a, t) => a + t.first, 0) - 1) < 1e-9);
  const p01 = g.pairs.find((p) => p.i === 0 && p.j === 1);
  const x0 = g.pairs.filter((p) => p.i === 0).reduce((a, p) => a + 3 * p.win + p.draw, 0);
  assert.ok(Math.abs(g.teams[0].xPts - x0) < 1e-9);
  assert.ok(g.teams[0].xPts > g.teams[1].xPts && g.teams[1].xPts > g.teams[3].xPts && g.teams[0].top2 > g.teams[3].top2);
  const host = groupForecast([1900, 1700, 1600, 1500], params, { host: 1 });
  assert.ok(host.pairs.find((p) => p.i === 0 && p.j === 1).win < p01.win, '개최국(1) 홈 이점');
  // 2팀이면 손으로 계산 가능: 1위 = 승 + 무/2, 2위 안 = 100%
  const two = groupForecast([1800, 1600], params);
  const pp = two.pairs[0];
  assert.ok(Math.abs(two.teams[0].first - (pp.win + pp.draw / 2)) < 1e-12 && two.teams[0].top2 === 1 && two.outcomes === 3);
  // 모의 실험(무작위 동률 처리)과 비교: 2만 번 모의 결과가 정확 계산과 1.5%p 안
  let a = 99; const rnd = () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; };
  const cnt = [0, 0, 0, 0], N = 20000;
  for (let k = 0; k < N; k++) {
    const pts = [0, 0, 0, 0];
    for (const p of g.pairs) { const r = rnd(); if (r < p.win) pts[p.i] += 3; else if (r < p.win + p.draw) { pts[p.i]++; pts[p.j]++; } else pts[p.j] += 3; }
    const key = pts.map((v) => v + rnd() * 0.5);
    const ord = [0, 1, 2, 3].sort((x, y) => key[y] - key[x]);
    cnt[ord[0]]++; cnt[ord[1]]++;
  }
  g.teams.forEach((t, i) => assert.ok(Math.abs(t.top2 - cnt[i] / N) < 0.015, `${i}: ${t.top2} vs ${cnt[i] / N}`));
});

test('parseState·stateToHash: 조 예측 상태', () => {
  const st = { ...DEFAULT_STATE, tab: 'group', g0: 'Jordan', g1: 'Bahrain', g2: 'South Korea', g3: 'Malaysia', host: 2 };
  assert.deepEqual(parseState(stateToHash(st)), st);
  assert.equal(parseState('#tab=group&host=9').host, -1);
  assert.equal(parseState(stateToHash({ ...st, host: -1 })).host, -1);
});
