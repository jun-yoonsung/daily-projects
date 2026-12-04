/*
 * scorekeeper.js — 농구 경기 기록 엔진 (외부 의존성 없음)
 * 브라우저: 전역 Scorekeeper / Node: require('./scorekeeper.js')
 *
 * 경기 상태는 "팀/선수 + 이벤트 목록" 뿐이며, 점수·박스스코어·파울은 모두 이벤트에서 다시 계산한다.
 * 규칙 기준: FIBA (쿼터당 팀 파울 5개부터 페널티, 연장은 4쿼터에 이어서 셈, 개인 파울 5개 퇴장)
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Scorekeeper = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const FORMAT = 'bb-scorekeeper';
  const VERSION = 1;
  const MAX_PLAYERS = 15;
  const FOUL_OUT = 5;
  const PENALTY_FOULS = 5;
  const TEAMS = ['home', 'away'];

  /** 이벤트 종류: 라벨, 점수, 단축키 */
  const EVENT_TYPES = {
    FG2_MADE: { label: '2점 성공', pts: 2, key: '2' },
    FG2_MISS: { label: '2점 실패', pts: 0, key: 'w' },
    FG3_MADE: { label: '3점 성공', pts: 3, key: '3' },
    FG3_MISS: { label: '3점 실패', pts: 0, key: 'e' },
    FT_MADE: { label: '자유투 성공', pts: 1, key: '1' },
    FT_MISS: { label: '자유투 실패', pts: 0, key: 'q' },
    OREB: { label: '공격 리바운드', pts: 0, key: 'o' },
    DREB: { label: '수비 리바운드', pts: 0, key: 'd' },
    AST: { label: '어시스트', pts: 0, key: 'a' },
    STL: { label: '스틸', pts: 0, key: 's' },
    BLK: { label: '블록', pts: 0, key: 'b' },
    TOV: { label: '턴오버', pts: 0, key: 't' },
    PF: { label: '파울', pts: 0, key: 'f' },
  };

  class ScoreError extends Error {
    constructor(msg) { super(msg); this.name = 'ScoreError'; }
  }

  // ---------------------------------------------------------------- 설정

  /** "번호 이름" 한 줄씩인 텍스트를 선수 목록으로. 빈 줄은 무시. */
  function parseRoster(text) {
    const out = [];
    String(text || '').split(/\r?\n/).forEach((raw, i) => {
      const line = raw.trim();
      if (!line) return;
      const m = line.match(/^#?(\d{1,3})\s*(.*)$/);
      if (!m) throw new ScoreError(`${i + 1}번째 줄 "${line}": "번호 이름" 형식이어야 합니다.`);
      out.push({ no: Number(m[1]), name: m[2].trim() });
    });
    return out;
  }

  function validateTeam(team, side) {
    const sideName = side === 'home' ? '홈' : '원정';
    if (!team || typeof team !== 'object') throw new ScoreError(`${sideName} 팀 정보가 없습니다.`);
    const name = String(team.name || '').trim();
    if (!name) throw new ScoreError(`${sideName} 팀명이 비었습니다.`);
    const players = team.players;
    if (!Array.isArray(players) || players.length === 0) throw new ScoreError(`${name}: 선수가 1명 이상 있어야 합니다.`);
    if (players.length > MAX_PLAYERS) throw new ScoreError(`${name}: 선수는 최대 ${MAX_PLAYERS}명입니다(현재 ${players.length}명).`);
    const seen = new Set();
    for (const p of players) {
      const no = Number(p.no);
      if (!Number.isInteger(no) || no < 0 || no > 999) throw new ScoreError(`${name}: 등번호 "${p.no}" 은(는) 0~999 정수여야 합니다.`);
      if (!String(p.name || '').trim()) throw new ScoreError(`${name}: 등번호 ${no} 선수의 이름이 비었습니다.`);
      if (seen.has(no)) throw new ScoreError(`${name}: 등번호 ${no} 이(가) 중복되었습니다.`);
      seen.add(no);
    }
    return name;
  }

  /** 새 경기. setup = { home: {name, players:[{no,name}]}, away: {...} } */
  function createGame(setup) {
    if (!setup) throw new ScoreError('경기 설정이 없습니다.');
    const teams = {};
    for (const side of TEAMS) {
      const name = validateTeam(setup[side], side);
      const prefix = side === 'home' ? 'h' : 'a';
      teams[side] = {
        name,
        players: setup[side].players.map((p, i) => ({ id: prefix + (i + 1), no: Number(p.no), name: String(p.name).trim() })),
      };
    }
    if (teams.home.name === teams.away.name) throw new ScoreError('두 팀의 이름이 같습니다.');
    return { format: FORMAT, version: VERSION, teams, period: 1, nextSeq: 1, events: [] };
  }

  // ---------------------------------------------------------------- 조회 도우미

  function findPlayer(game, playerId) {
    for (const side of TEAMS) {
      const p = game.teams[side].players.find((x) => x.id === playerId);
      if (p) return { side, player: p };
    }
    return null;
  }

  function periodLabel(p) {
    return p <= 4 ? `${p}Q` : `OT${p - 4}`;
  }

  /** 팀 파울 구간: 연장(5 이상)은 4쿼터와 같은 구간 */
  function foulBucket(p) { return Math.min(p, 4); }

  function personalFouls(game, playerId) {
    return game.events.filter((e) => e.playerId === playerId && e.type === 'PF').length;
  }

  function isFouledOut(game, playerId) { return personalFouls(game, playerId) >= FOUL_OUT; }

  function teamFouls(game, side, period) {
    const b = foulBucket(period == null ? game.period : period);
    return game.events.filter((e) => e.team === side && e.type === 'PF' && foulBucket(e.period) === b).length;
  }

  function inPenalty(game, side, period) { return teamFouls(game, side, period) >= PENALTY_FOULS; }

  // ---------------------------------------------------------------- 변경

  function addEvent(game, ev) {
    if (!ev || !TEAMS.includes(ev.team)) throw new ScoreError(`알 수 없는 팀입니다: ${ev && ev.team}`);
    if (!EVENT_TYPES[ev.type]) throw new ScoreError(`알 수 없는 기록 종류입니다: ${ev.type}`);
    const found = findPlayer(game, ev.playerId);
    if (!found || found.side !== ev.team) throw new ScoreError(`해당 팀에 없는 선수입니다: ${ev.playerId}`);
    if (isFouledOut(game, ev.playerId)) {
      throw new ScoreError(`#${found.player.no} ${found.player.name} 선수는 5반칙 퇴장이라 기록할 수 없습니다.`);
    }
    const e = { seq: game.nextSeq++, period: game.period, team: ev.team, playerId: ev.playerId, type: ev.type };
    game.events.push(e);
    return e;
  }

  function undo(game) {
    return game.events.length ? game.events.pop() : null;
  }

  function removeEvent(game, seq) {
    const i = game.events.findIndex((e) => e.seq === seq);
    if (i < 0) return false;
    game.events.splice(i, 1);
    return true;
  }

  function nextPeriod(game) { game.period += 1; return game.period; }
  function prevPeriod(game) { if (game.period > 1) game.period -= 1; return game.period; }

  // ---------------------------------------------------------------- 통계

  const STAT_KEYS = ['pts', 'fgm', 'fga', 'fg3m', 'fg3a', 'ftm', 'fta', 'oreb', 'dreb', 'reb', 'ast', 'stl', 'blk', 'tov', 'pf'];

  function emptyLine() {
    const o = {};
    STAT_KEYS.forEach((k) => { o[k] = 0; });
    return o;
  }

  function accumulate(line, type) {
    switch (type) {
      case 'FG2_MADE': line.fgm++; line.fga++; line.pts += 2; break;
      case 'FG2_MISS': line.fga++; break;
      case 'FG3_MADE': line.fgm++; line.fga++; line.fg3m++; line.fg3a++; line.pts += 3; break;
      case 'FG3_MISS': line.fga++; line.fg3a++; break;
      case 'FT_MADE': line.ftm++; line.fta++; line.pts += 1; break;
      case 'FT_MISS': line.fta++; break;
      case 'OREB': line.oreb++; line.reb++; break;
      case 'DREB': line.dreb++; line.reb++; break;
      case 'AST': line.ast++; break;
      case 'STL': line.stl++; break;
      case 'BLK': line.blk++; break;
      case 'TOV': line.tov++; break;
      case 'PF': line.pf++; break;
      default: break;
    }
  }

  /** 파생 지표: FG%, 3P%, FT%, EFF, TS% (분모 0 이면 null) */
  function derive(line) {
    const ratio = (a, b) => (b > 0 ? a / b : null);
    line.fgPct = ratio(line.fgm, line.fga);
    line.fg3Pct = ratio(line.fg3m, line.fg3a);
    line.ftPct = ratio(line.ftm, line.fta);
    line.eff = line.pts + line.reb + line.ast + line.stl + line.blk - (line.fga - line.fgm) - (line.fta - line.ftm) - line.tov;
    const tsa = line.fga + 0.44 * line.fta;
    line.tsPct = tsa > 0 ? line.pts / (2 * tsa) : null;
    return line;
  }

  /** 팀 박스스코어: { players: [{id,no,name,fouledOut,...stats}], totals } */
  function boxScore(game, side) {
    const team = game.teams[side];
    const lines = new Map(team.players.map((p) => [p.id, Object.assign({ id: p.id, no: p.no, name: p.name }, emptyLine())]));
    for (const e of game.events) {
      if (e.team !== side) continue;
      const l = lines.get(e.playerId);
      if (l) accumulate(l, e.type);
    }
    const players = [...lines.values()].map((l) => { derive(l); l.fouledOut = l.pf >= FOUL_OUT; return l; });
    const totals = emptyLine();
    for (const l of players) STAT_KEYS.forEach((k) => { totals[k] += l[k]; });
    derive(totals);
    return { name: team.name, players, totals };
  }

  function score(game) {
    const s = { home: 0, away: 0 };
    for (const e of game.events) s[e.team] += EVENT_TYPES[e.type].pts;
    return s;
  }

  /** 쿼터별 점수. 최소 4칸, 현재 쿼터·이벤트 중 가장 큰 쿼터까지 칸을 만든다. */
  function periodScores(game) {
    const maxP = Math.max(4, game.period, ...game.events.map((e) => e.period));
    const labels = [];
    for (let p = 1; p <= maxP; p++) labels.push(periodLabel(p));
    const home = new Array(maxP).fill(0);
    const away = new Array(maxP).fill(0);
    for (const e of game.events) {
      const arr = e.team === 'home' ? home : away;
      arr[e.period - 1] += EVENT_TYPES[e.type].pts;
    }
    const total = score(game);
    return { labels, home, away, total };
  }

  /** 플레이 로그(최신순). 각 줄에 그 시점 점수("홈-원정") */
  function playByPlay(game) {
    const run = { home: 0, away: 0 };
    const rows = game.events.map((e) => {
      run[e.team] += EVENT_TYPES[e.type].pts;
      const f = findPlayer(game, e.playerId);
      const p = f ? f.player : { no: '?', name: '?' };
      return {
        seq: e.seq,
        period: periodLabel(e.period),
        team: e.team,
        teamName: game.teams[e.team].name,
        player: `#${p.no} ${p.name}`,
        text: EVENT_TYPES[e.type].label,
        score: `${run.home}-${run.away}`,
      };
    });
    return rows.reverse();
  }

  /** 팀별 득점·리바운드·어시스트 1위 (동률이면 등번호 작은 선수, 모두 0 이면 null) */
  function leaders(game, side) {
    const { players } = boxScore(game, side);
    const pick = (key) => {
      let best = null;
      for (const p of players) {
        if (p[key] <= 0) continue;
        if (!best || p[key] > best[key] || (p[key] === best[key] && p.no < best.no)) best = p;
      }
      return best ? { id: best.id, no: best.no, name: best.name, value: best[key] } : null;
    };
    return { pts: pick('pts'), reb: pick('reb'), ast: pick('ast') };
  }

  // ---------------------------------------------------------------- 내보내기 / 불러오기

  function exportJSON(game) {
    return JSON.stringify({
      format: FORMAT, version: VERSION, teams: game.teams, period: game.period, nextSeq: game.nextSeq, events: game.events,
    }, null, 2);
  }

  function importJSON(text) {
    let obj;
    try { obj = typeof text === 'string' ? JSON.parse(text) : text; } catch (err) {
      throw new ScoreError('JSON 문법 오류로 읽을 수 없습니다.');
    }
    if (!obj || typeof obj !== 'object') throw new ScoreError('경기 파일 형식이 아닙니다.');
    if (obj.format !== FORMAT) throw new ScoreError(`경기 파일 형식이 아닙니다(format 이 "${FORMAT}" 이어야 함).`);
    if (obj.version !== VERSION) throw new ScoreError(`지원하지 않는 버전입니다: ${obj.version}`);
    if (!obj.teams) throw new ScoreError('teams 항목이 없습니다.');
    const ids = new Set();
    for (const side of TEAMS) {
      validateTeam(obj.teams[side], side);
      for (const p of obj.teams[side].players) {
        if (typeof p.id !== 'string' || !p.id || ids.has(p.id)) throw new ScoreError(`선수 id 가 없거나 중복되었습니다: ${p.id}`);
        ids.add(p.id);
      }
    }
    if (!Number.isInteger(obj.period) || obj.period < 1) throw new ScoreError('period 는 1 이상의 정수여야 합니다.');
    if (!Array.isArray(obj.events)) throw new ScoreError('events 는 배열이어야 합니다.');
    const game = {
      format: FORMAT, version: VERSION,
      teams: {
        home: { name: obj.teams.home.name.trim(), players: obj.teams.home.players.map((p) => ({ id: p.id, no: Number(p.no), name: String(p.name).trim() })) },
        away: { name: obj.teams.away.name.trim(), players: obj.teams.away.players.map((p) => ({ id: p.id, no: Number(p.no), name: String(p.name).trim() })) },
      },
      period: obj.period, nextSeq: 1, events: [],
    };
    const seqs = new Set();
    obj.events.forEach((e, i) => {
      const where = `${i + 1}번째 기록`;
      if (!e || !EVENT_TYPES[e.type]) throw new ScoreError(`${where}: 알 수 없는 기록 종류입니다(${e && e.type}).`);
      if (!TEAMS.includes(e.team)) throw new ScoreError(`${where}: 알 수 없는 팀입니다(${e.team}).`);
      const f = findPlayer(game, e.playerId);
      if (!f || f.side !== e.team) throw new ScoreError(`${where}: 해당 팀에 없는 선수입니다(${e.playerId}).`);
      if (!Number.isInteger(e.period) || e.period < 1) throw new ScoreError(`${where}: period 가 올바르지 않습니다.`);
      if (!Number.isInteger(e.seq) || seqs.has(e.seq)) throw new ScoreError(`${where}: seq 가 없거나 중복되었습니다.`);
      seqs.add(e.seq);
      game.events.push({ seq: e.seq, period: e.period, team: e.team, playerId: e.playerId, type: e.type });
    });
    const maxSeq = game.events.reduce((m, e) => Math.max(m, e.seq), 0);
    game.nextSeq = Math.max(maxSeq + 1, Number.isInteger(obj.nextSeq) ? obj.nextSeq : 1);
    return game;
  }

  function csvCell(v) {
    const s = v == null ? '' : String(v);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  const pct1 = (r) => (r == null ? '-' : (r * 100).toFixed(1));

  const CSV_HEADER = ['팀', '번호', '이름', 'PTS', 'FGM', 'FGA', 'FG%', '3PM', '3PA', 'FTM', 'FTA', 'OREB', 'DREB', 'REB', 'AST', 'STL', 'BLK', 'TOV', 'PF', 'EFF', 'TS%'];

  function csvRow(teamName, no, name, l) {
    return [teamName, no, name, l.pts, l.fgm, l.fga, pct1(l.fgPct), l.fg3m, l.fg3a, l.ftm, l.fta, l.oreb, l.dreb, l.reb, l.ast, l.stl, l.blk, l.tov, l.pf, l.eff, pct1(l.tsPct)];
  }

  /** 박스스코어 CSV (BOM 은 화면에서 붙인다) */
  function toCSV(game) {
    const rows = [CSV_HEADER];
    for (const side of TEAMS) {
      const box = boxScore(game, side);
      for (const p of box.players) rows.push(csvRow(box.name, p.no, p.name, p));
      rows.push(csvRow(box.name, '', '합계', box.totals));
    }
    return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }

  /** 가상 샘플 로스터 (실존 인물·팀과 무관) */
  function sampleSetup() {
    return {
      home: {
        name: '한강 레이커스',
        players: [[4, '김도윤'], [7, '이준호'], [11, '최민재'], [13, '강현우'], [23, '윤시우'], [30, '임태경'], [33, '오세훈'], [45, '서하람']]
          .map(([no, name]) => ({ no, name })),
      },
      away: {
        name: '북악 불스',
        players: [[3, '박서준'], [5, '정다온'], [10, '한지훈'], [14, '조은결'], [21, '배규민'], [24, '신유찬'], [32, '권나루'], [55, '홍재이']]
          .map(([no, name]) => ({ no, name })),
      },
    };
  }

  return {
    FORMAT, VERSION, FOUL_OUT, PENALTY_FOULS, MAX_PLAYERS, EVENT_TYPES, ScoreError,
    parseRoster, createGame, findPlayer, periodLabel, personalFouls, isFouledOut, teamFouls, inPenalty,
    addEvent, undo, removeEvent, nextPeriod, prevPeriod,
    boxScore, score, periodScores, playByPlay, leaders,
    exportJSON, importJSON, toCSV, sampleSetup, pct1,
  };
});
