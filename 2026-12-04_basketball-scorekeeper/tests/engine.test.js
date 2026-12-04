'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../scorekeeper.js');

const newGame = () => S.createGame(S.sampleSetup());
const add = (g, team, playerId, type, n = 1) => { for (let i = 0; i < n; i++) S.addEvent(g, { team, playerId, type }); };

test('createGame 기본 상태', () => {
  const g = newGame();
  assert.equal(g.teams.home.name, '한강 레이커스');
  assert.equal(g.teams.away.players.length, 8);
  assert.equal(g.teams.home.players[0].id, 'h1');
  assert.equal(g.teams.away.players[7].id, 'a8');
  assert.equal(g.period, 1);
  assert.equal(g.events.length, 0);
  const ids = [...g.teams.home.players, ...g.teams.away.players].map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('createGame 검증', () => {
  const base = () => S.sampleSetup();
  let s = base(); s.home.players[1].no = s.home.players[0].no;
  assert.throws(() => S.createGame(s), /등번호 4 이\(가\) 중복/);
  s = base(); s.away.players[2].name = '  ';
  assert.throws(() => S.createGame(s), /이름이 비었습니다/);
  s = base(); s.home.players = [];
  assert.throws(() => S.createGame(s), /1명 이상/);
  s = base(); s.away.players = Array.from({ length: 16 }, (_, i) => ({ no: i, name: 'P' + i }));
  assert.throws(() => S.createGame(s), /최대 15명/);
  s = base(); s.home.name = '';
  assert.throws(() => S.createGame(s), /홈 팀명이 비었습니다/);
  s = base(); s.away.name = s.home.name;
  assert.throws(() => S.createGame(s), /이름이 같습니다/);
  // 등번호가 다른 팀끼리 같은 것은 허용
  s = base(); s.away.players[0].no = 4;
  assert.doesNotThrow(() => S.createGame(s));
});

test('parseRoster', () => {
  assert.deepEqual(S.parseRoster('4 김도윤\n\n#7  이준호 \r\n'), [{ no: 4, name: '김도윤' }, { no: 7, name: '이준호' }]);
  assert.throws(() => S.parseRoster('김도윤'), /1번째 줄/);
  assert.deepEqual(S.parseRoster('9'), [{ no: 9, name: '' }]); // 이름 누락은 createGame 이 잡는다
});

test('addEvent 기본·오류', () => {
  const g = newGame();
  const e1 = S.addEvent(g, { team: 'home', playerId: 'h2', type: 'FG2_MADE' });
  S.nextPeriod(g);
  const e2 = S.addEvent(g, { team: 'away', playerId: 'a1', type: 'PF' });
  assert.equal(e1.seq, 1); assert.equal(e1.period, 1);
  assert.equal(e2.seq, 2); assert.equal(e2.period, 2);
  assert.throws(() => S.addEvent(g, { team: 'home', playerId: 'h2', type: 'DUNK' }), /알 수 없는 기록 종류/);
  assert.throws(() => S.addEvent(g, { team: 'bench', playerId: 'h2', type: 'PF' }), /알 수 없는 팀/);
  assert.throws(() => S.addEvent(g, { team: 'home', playerId: 'a1', type: 'PF' }), /해당 팀에 없는 선수/);
  assert.throws(() => S.addEvent(g, { team: 'home', playerId: 'h99', type: 'PF' }), /해당 팀에 없는 선수/);
  assert.equal(g.events.length, 2);
});

test('쿼터 이동과 라벨', () => {
  const g = newGame();
  for (let i = 0; i < 5; i++) S.nextPeriod(g);
  assert.equal(g.period, 6);
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(S.periodLabel), ['1Q', '2Q', '3Q', '4Q', 'OT1', 'OT2']);
  const g2 = newGame();
  S.prevPeriod(g2); S.prevPeriod(g2);
  assert.equal(g2.period, 1);
});

test('박스스코어 계산', () => {
  const g = newGame();
  const P = 'h2';
  add(g, 'home', P, 'FG2_MADE', 3); add(g, 'home', P, 'FG2_MISS', 2);
  add(g, 'home', P, 'FG3_MADE', 2); add(g, 'home', P, 'FG3_MISS', 2);
  add(g, 'home', P, 'FT_MADE', 3); add(g, 'home', P, 'FT_MISS', 1);
  add(g, 'home', P, 'OREB', 1); add(g, 'home', P, 'DREB', 4);
  add(g, 'home', P, 'AST', 5); add(g, 'home', P, 'STL', 2); add(g, 'home', P, 'BLK', 1);
  add(g, 'home', P, 'TOV', 3); add(g, 'home', P, 'PF', 2);
  const l = S.boxScore(g, 'home').players.find((p) => p.id === P);
  assert.equal(l.pts, 15);
  assert.deepEqual([l.fgm, l.fga, l.fg3m, l.fg3a, l.ftm, l.fta], [5, 9, 2, 4, 3, 4]);
  assert.deepEqual([l.oreb, l.dreb, l.reb, l.ast, l.stl, l.blk, l.tov, l.pf], [1, 4, 5, 5, 2, 1, 3, 2]);
  assert.equal(l.eff, 20);
  assert.ok(Math.abs(l.tsPct - 15 / (2 * (9 + 0.44 * 4))) < 1e-12);
  assert.ok(Math.abs(l.tsPct - 0.6970) < 1e-4);
  assert.ok(Math.abs(l.fgPct - 5 / 9) < 1e-12);
  assert.equal(l.fg3Pct, 0.5);
  assert.equal(l.ftPct, 0.75);
});

test('팀 합계와 0 나눗셈', () => {
  const g = newGame();
  add(g, 'home', 'h1', 'FG3_MADE', 2); add(g, 'home', 'h1', 'FG2_MISS');
  add(g, 'home', 'h3', 'FT_MADE', 2); add(g, 'home', 'h3', 'DREB', 3);
  add(g, 'home', 'h5', 'AST', 4);
  add(g, 'away', 'a1', 'FG2_MADE', 4);
  const box = S.boxScore(g, 'home');
  const keys = ['pts', 'fgm', 'fga', 'fg3m', 'fg3a', 'ftm', 'fta', 'oreb', 'dreb', 'reb', 'ast', 'stl', 'blk', 'tov', 'pf', 'eff'];
  for (const k of keys) assert.equal(box.totals[k], box.players.reduce((s, p) => s + p[k], 0), k);
  assert.equal(box.totals.pts, S.score(g).home);
  assert.equal(S.boxScore(g, 'away').totals.pts, S.score(g).away);
  const h5 = box.players.find((p) => p.id === 'h5');
  assert.equal(h5.fgPct, null); assert.equal(h5.tsPct, null); assert.equal(h5.ftPct, null);
  const h3 = box.players.find((p) => p.id === 'h3');
  assert.equal(h3.fgPct, null); // FGA 0
  assert.ok(Math.abs(h3.tsPct - 2 / (2 * 0.88)) < 1e-12); // 자유투만 있어도 TS% 계산
});

test('쿼터별 점수', () => {
  const g = newGame();
  add(g, 'home', 'h1', 'FG2_MADE'); add(g, 'home', 'h2', 'FG3_MADE');
  S.nextPeriod(g);
  add(g, 'away', 'a1', 'FT_MADE');
  let ps = S.periodScores(g);
  assert.deepEqual(ps.labels, ['1Q', '2Q', '3Q', '4Q']);
  assert.deepEqual(ps.home, [5, 0, 0, 0]);
  assert.deepEqual(ps.away, [0, 1, 0, 0]);
  assert.deepEqual(ps.total, { home: 5, away: 1 });
  S.nextPeriod(g); S.nextPeriod(g); S.nextPeriod(g); // OT1
  add(g, 'away', 'a2', 'FG2_MADE');
  ps = S.periodScores(g);
  assert.deepEqual(ps.labels, ['1Q', '2Q', '3Q', '4Q', 'OT1']);
  assert.deepEqual(ps.away, [0, 1, 0, 0, 2]);
});

test('팀 파울과 페널티', () => {
  const g = newGame();
  ['h1', 'h2', 'h3', 'h4'].forEach((id) => add(g, 'home', id, 'PF'));
  assert.equal(S.teamFouls(g, 'home'), 4);
  assert.equal(S.inPenalty(g, 'home'), false);
  add(g, 'home', 'h5', 'PF');
  assert.equal(S.teamFouls(g, 'home'), 5);
  assert.equal(S.inPenalty(g, 'home'), true);
  assert.equal(S.teamFouls(g, 'away'), 0);
  S.nextPeriod(g);
  assert.equal(S.teamFouls(g, 'home'), 0);
  assert.equal(S.inPenalty(g, 'home'), false);
  assert.equal(S.teamFouls(g, 'home', 1), 5);
});

test('연장 팀 파울은 4쿼터에 이어서', () => {
  const g = newGame();
  g.period = 4;
  ['h1', 'h2', 'h3'].forEach((id) => add(g, 'home', id, 'PF'));
  S.nextPeriod(g); // OT1
  add(g, 'home', 'h4', 'PF'); add(g, 'home', 'h5', 'PF');
  assert.equal(S.teamFouls(g, 'home'), 5);
  assert.equal(S.inPenalty(g, 'home'), true);
  S.nextPeriod(g); // OT2 도 같은 구간
  assert.equal(S.teamFouls(g, 'home'), 5);
  assert.equal(S.teamFouls(g, 'home', 3), 0);
});

test('5반칙 퇴장', () => {
  const g = newGame();
  add(g, 'away', 'a3', 'PF', 4);
  assert.equal(S.isFouledOut(g, 'a3'), false);
  add(g, 'away', 'a3', 'PF');
  assert.equal(S.personalFouls(g, 'a3'), 5);
  assert.equal(S.isFouledOut(g, 'a3'), true);
  assert.throws(() => S.addEvent(g, { team: 'away', playerId: 'a3', type: 'FG2_MADE' }), /5반칙 퇴장/);
  assert.equal(S.boxScore(g, 'away').players.find((p) => p.id === 'a3').fouledOut, true);
});

test('플레이 로그', () => {
  const g = newGame();
  add(g, 'home', 'h2', 'FG2_MADE');
  add(g, 'away', 'a1', 'FG3_MADE');
  S.nextPeriod(g);
  add(g, 'home', 'h1', 'FT_MISS');
  const log = S.playByPlay(g);
  assert.equal(log.length, 3);
  assert.deepEqual(log[0], { seq: 3, period: '2Q', team: 'home', teamName: '한강 레이커스', player: '#4 김도윤', text: '자유투 실패', score: '2-3' });
  assert.equal(log[1].score, '2-3'); assert.equal(log[1].teamName, '북악 불스'); assert.equal(log[1].text, '3점 성공');
  assert.equal(log[2].score, '2-0'); assert.equal(log[2].player, '#7 이준호'); assert.equal(log[2].period, '1Q');
});

test('되돌리기와 삭제', () => {
  const g = newGame();
  add(g, 'home', 'h1', 'FG2_MADE'); add(g, 'home', 'h1', 'FG3_MADE'); add(g, 'away', 'a1', 'FT_MADE');
  const u = S.undo(g);
  assert.equal(u.type, 'FT_MADE');
  assert.equal(g.events.length, 2);
  assert.deepEqual(S.score(g), { home: 5, away: 0 });
  assert.equal(S.removeEvent(g, 1), true);
  assert.deepEqual(S.score(g), { home: 3, away: 0 });
  assert.equal(S.removeEvent(g, 1), false);
  // seq 는 재사용하지 않는다
  assert.equal(S.addEvent(g, { team: 'home', playerId: 'h1', type: 'AST' }).seq, 4);
  const empty = newGame();
  assert.equal(S.undo(empty), null);
  // 퇴장 원인 파울을 지우면 다시 기록 가능
  add(empty, 'home', 'h2', 'PF', 5);
  assert.equal(S.isFouledOut(empty, 'h2'), true);
  S.removeEvent(empty, empty.events[2].seq);
  assert.equal(S.isFouledOut(empty, 'h2'), false);
  assert.doesNotThrow(() => add(empty, 'home', 'h2', 'FG2_MADE'));
});

test('JSON 왕복', () => {
  const g = newGame();
  add(g, 'home', 'h1', 'FG2_MADE'); S.nextPeriod(g); add(g, 'away', 'a4', 'PF'); add(g, 'away', 'a4', 'DREB');
  S.removeEvent(g, 2);
  const g2 = S.importJSON(S.exportJSON(g));
  assert.deepEqual(g2.teams, g.teams);
  assert.deepEqual(g2.events, g.events);
  assert.equal(g2.period, 2);
  assert.equal(g2.nextSeq, g.nextSeq);
  assert.deepEqual(S.score(g2), S.score(g));
  // 불러온 경기에 이어서 기록하면 seq 가 겹치지 않는다
  assert.equal(S.addEvent(g2, { team: 'home', playerId: 'h1', type: 'AST' }).seq, 4);
});

test('JSON 검증', () => {
  const good = JSON.parse(S.exportJSON((() => { const g = newGame(); add(g, 'home', 'h1', 'FG2_MADE'); return g; })()));
  const bad = (mut) => { const o = JSON.parse(JSON.stringify(good)); mut(o); return JSON.stringify(o); };
  assert.throws(() => S.importJSON('{ "format": '), /JSON 문법 오류/);
  assert.throws(() => S.importJSON(bad((o) => { o.format = 'other'; })), /경기 파일 형식이 아닙니다/);
  assert.throws(() => S.importJSON(bad((o) => { o.version = 9; })), /지원하지 않는 버전/);
  assert.throws(() => S.importJSON(bad((o) => { o.events[0].playerId = 'a1'; })), /해당 팀에 없는 선수/);
  assert.throws(() => S.importJSON(bad((o) => { o.events[0].playerId = 'zz'; })), /해당 팀에 없는 선수/);
  assert.throws(() => S.importJSON(bad((o) => { o.events[0].type = 'SLAM'; })), /알 수 없는 기록 종류/);
  assert.throws(() => S.importJSON(bad((o) => { o.events.push(Object.assign({}, o.events[0])); })), /seq/);
  assert.throws(() => S.importJSON(bad((o) => { o.teams.home.players[1].no = o.teams.home.players[0].no; })), /중복/);
  assert.throws(() => S.importJSON(bad((o) => { o.teams.away.players[0].id = 'h1'; })), /id/);
  assert.throws(() => S.importJSON('[]'), /형식이 아닙니다/);
  for (const t of ['{ "format": ', bad((o) => { o.format = 'x'; })]) {
    try { S.importJSON(t); } catch (e) { assert.ok(e instanceof S.ScoreError); }
  }
});

test('CSV 출력', () => {
  const setup = S.sampleSetup();
  setup.home.players[0].name = '김, "도윤"';
  const g = S.createGame(setup);
  add(g, 'home', 'h1', 'FG3_MADE'); add(g, 'home', 'h1', 'FG2_MISS');
  const csv = S.toCSV(g);
  const lines = csv.trimEnd().split('\r\n');
  assert.equal(lines[0], '팀,번호,이름,PTS,FGM,FGA,FG%,3PM,3PA,FTM,FTA,OREB,DREB,REB,AST,STL,BLK,TOV,PF,EFF,TS%');
  assert.equal(lines.length, 1 + 8 + 1 + 8 + 1);
  assert.equal(lines[1], '한강 레이커스,4,"김, ""도윤""",3,1,2,50.0,1,1,0,0,0,0,0,0,0,0,0,0,2,75.0');
  assert.match(lines[9], /^한강 레이커스,,합계,3,1,2,50\.0,/);
  assert.match(lines[10], /^북악 불스,3,박서준,0,0,0,-,/);
  assert.match(lines[18], /^북악 불스,,합계,0,/);
});

test('경기 리더', () => {
  const g = newGame();
  assert.deepEqual(S.leaders(g, 'home'), { pts: null, reb: null, ast: null });
  add(g, 'home', 'h3', 'FG2_MADE', 2); // #11 4점
  add(g, 'home', 'h2', 'FG3_MADE');    // #7 3점
  add(g, 'home', 'h2', 'FT_MADE');     // #7 4점 → 동률, 등번호 작은 #7
  add(g, 'home', 'h5', 'DREB', 3);
  add(g, 'home', 'h1', 'AST', 2);
  const L = S.leaders(g, 'home');
  assert.deepEqual(L.pts, { id: 'h2', no: 7, name: '이준호', value: 4 });
  assert.equal(L.reb.no, 23); assert.equal(L.reb.value, 3);
  assert.equal(L.ast.no, 4);
  assert.deepEqual(S.leaders(g, 'away'), { pts: null, reb: null, ast: null });
});
