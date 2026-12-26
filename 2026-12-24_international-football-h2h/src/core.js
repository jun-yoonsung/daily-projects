// A매치 맞대결 분석기 — 핵심 로직 (순수 함수, 브라우저·Node 공용 ES 모듈)

export const K_VALUES = [20, 30, 40, 50, 60];
export const HOME_ADV = 100;
export const INITIAL = 1500;
const DAY = 86400000;

/** matches.json(압축) → 경기 객체 배열. tourK[tournamentIdx] = K 등급(0–4). */
export function decodeMatches(json, tourK) {
  const { base, stride, rows } = json;
  if (stride !== 9 || rows.length % stride) throw new Error('경기 데이터 형식이 올바르지 않습니다.');
  const t0 = Date.parse(base + 'T00:00:00Z');
  const out = new Array(rows.length / stride);
  let day = 0;
  for (let i = 0, n = 0; i < rows.length; i += stride, n++) {
    day += rows[i];
    const f = rows[i + 8];
    out[n] = {
      i: n, day, date: new Date(t0 + day * DAY).toISOString().slice(0, 10),
      h: rows[i + 1], a: rows[i + 2], hs: rows[i + 3], as: rows[i + 4],
      t: rows[i + 5], place: rows[i + 6], city: rows[i + 7],
      neutral: (f & 1) === 1, so: f >> 1, k: tourK ? tourK[rows[i + 5]] : 0,
    };
  }
  return out;
}

/** 점수 차 배수 (World Football Elo) */
export function goalMult(diff) {
  const n = Math.abs(diff);
  if (n <= 1) return 1;
  if (n === 2) return 1.5;
  return (11 + n) / 8;
}

/** 기대 승점: 레이팅 차 dr(홈 이점 포함)에 대한 1/(1+10^(-dr/400)) */
export function expected(dr) {
  return 1 / (1 + Math.pow(10, -dr / 400));
}

/**
 * 모든 경기를 시간 순으로 돌며 Elo 계산.
 * 반환: rating(팀별 현재), pre(경기별 [홈 전, 원정 전]), post(경기별 [홈 후, 원정 후]), played(팀별 경기 수)
 */
export function computeElo(matches, nTeams, opts = {}) {
  const home = opts.homeAdv ?? HOME_ADV;
  const kv = opts.kValues ?? K_VALUES;
  const rating = new Float64Array(nTeams).fill(opts.initial ?? INITIAL);
  const played = new Int32Array(nTeams);
  const pre = new Float64Array(matches.length * 2);
  const post = new Float64Array(matches.length * 2);
  for (let n = 0; n < matches.length; n++) {
    const m = matches[n];
    const rh = rating[m.h], ra = rating[m.a];
    pre[2 * n] = rh; pre[2 * n + 1] = ra;
    const dr = rh - ra + (m.neutral ? 0 : home);
    const we = expected(dr);
    const w = m.hs > m.as ? 1 : m.hs < m.as ? 0 : 0.5;
    const delta = kv[m.k] * goalMult(m.hs - m.as) * (w - we);
    rating[m.h] = rh + delta; rating[m.a] = ra - delta;
    post[2 * n] = rating[m.h]; post[2 * n + 1] = rating[m.a];
    played[m.h]++; played[m.a]++;
  }
  return { rating, pre, post, played };
}

/** 순서형 로지스틱 승/무/패 확률. d = (A 레이팅 − B 레이팅 + 장소 보정) */
export function probs(d, p) {
  const win = 1 / (1 + Math.pow(10, (p.theta - d) / p.s));
  const loss = 1 / (1 + Math.pow(10, (p.theta + d) / p.s));
  return { win, draw: Math.max(0, 1 - win - loss), loss };
}

/** 장소: 'A' = A 홈, 'B' = B 홈, 'N' = 중립 */
export function venueAdj(venue, homeAdv = HOME_ADV) {
  return venue === 'A' ? homeAdv : venue === 'B' ? -homeAdv : 0;
}

export function predict(ratingA, ratingB, venue, params) {
  const d = ratingA - ratingB + venueAdj(venue, params.homeAdv ?? HOME_ADV);
  return { d, ...probs(d, params) };
}

/**
 * 조별 리그(한 번씩 맞붙는 4팀 등) 예측. ratings: 팀별 현재 Elo. opts.host: 개최국 번호(그 팀 경기만 홈 이점).
 * 경기 결과(승/무/패)의 모든 조합(4팀이면 3^6 = 729가지)을 확률과 함께 빠짐없이 세어 정확히 계산한다.
 * 반환: pairs [{i, j, win, draw, loss}] (i 기준), teams [{xPts(기대 승점), first(1위 확률), top2(2위 안 확률)}], outcomes(조합 수).
 * 한계: 점수는 다루지 않아 승점 동률이면 같은 확률로 순위를 나눈다(득실차·맞대결 규정 미반영).
 */
export function groupForecast(ratings, params, opts = {}) {
  const n = ratings.length;
  const pairs = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const venue = opts.host === i ? 'A' : opts.host === j ? 'B' : 'N';
    const p = predict(ratings[i], ratings[j], venue, params);
    pairs.push({ i, j, win: p.win, draw: p.draw, loss: p.loss });
  }
  const xPts = new Array(n).fill(0), first = new Array(n).fill(0), top2 = new Array(n).fill(0);
  for (const p of pairs) { xPts[p.i] += 3 * p.win + p.draw; xPts[p.j] += 3 * p.loss + p.draw; }
  const pts = new Array(n).fill(0);
  let outcomes = 0;
  const walk = (k, prob) => {
    if (prob === 0) return;
    if (k === pairs.length) {
      outcomes++;
      for (let t = 0; t < n; t++) {
        let above = 0, tied = 0;
        for (let u = 0; u < n; u++) { if (pts[u] > pts[t]) above++; else if (pts[u] === pts[t]) tied++; }
        // 동률 tied 팀이 순위 above..above+tied-1 을 같은 확률로 나눠 가짐
        if (above === 0) first[t] += prob / tied;
        top2[t] += prob * Math.max(0, Math.min(2, above + tied) - above) / tied;
      }
      return;
    }
    const p = pairs[k];
    pts[p.i] += 3; walk(k + 1, prob * p.win); pts[p.i] -= 3;
    pts[p.i] += 1; pts[p.j] += 1; walk(k + 1, prob * p.draw); pts[p.i] -= 1; pts[p.j] -= 1;
    pts[p.j] += 3; walk(k + 1, prob * p.loss); pts[p.j] -= 3;
  };
  walk(0, 1);
  return { pairs, teams: ratings.map((_, t) => ({ xPts: xPts[t], first: first[t], top2: top2[t] })), outcomes };
}

/** 경기 결과: 1 홈 승, 0 무, −1 원정 승 (승부차기는 무승부) */
export const result = (m) => (m.hs > m.as ? 1 : m.hs < m.as ? -1 : 0);

function inRange(m, range) {
  return (!range.from || m.date >= range.from) && (!range.to || m.date <= range.to);
}

/** 한 경기의 예측 확률(홈 기준)과 실제 결과의 로그 손실·브라이어 */
function scoreOne(pr, r) {
  const pObs = r === 1 ? pr.win : r === 0 ? pr.draw : pr.loss;
  const ll = -Math.log(Math.max(pObs, 1e-12));
  const br = (pr.win - (r === 1)) ** 2 + (pr.draw - (r === 0)) ** 2 + (pr.loss - (r === -1)) ** 2;
  const best = pr.win >= pr.draw && pr.win >= pr.loss ? 1 : pr.loss >= pr.draw ? -1 : 0;
  return { ll, br, hit: best === r ? 1 : 0 };
}

/** 기간 안 경기의 Elo 모델 평가 */
export function evaluate(matches, elo, params, range) {
  let n = 0, ll = 0, br = 0, hit = 0;
  const bins = Array.from({ length: 10 }, () => ({ n: 0, p: 0, obs: 0 }));
  const homeAdv = params.homeAdv ?? HOME_ADV;
  for (const m of matches) {
    if (!inRange(m, range)) continue;
    const d = elo.pre[2 * m.i] - elo.pre[2 * m.i + 1] + (m.neutral ? 0 : homeAdv);
    const pr = probs(d, params);
    const r = result(m);
    const s = scoreOne(pr, r);
    n++; ll += s.ll; br += s.br; hit += s.hit;
    const b = bins[Math.min(9, Math.floor(pr.win * 10))];
    b.n++; b.p += pr.win; b.obs += r === 1 ? 1 : 0;
  }
  return {
    n, logLoss: n ? ll / n : NaN, brier: n ? br / n : NaN, accuracy: n ? hit / n : NaN,
    calibration: bins.map((b, i) => ({ bin: i, n: b.n, predicted: b.n ? b.p / b.n : null, observed: b.n ? b.obs / b.n : null })),
  };
}

/** 기준 모델: 학습 기간의 장소별(홈/중립) 승·무·패 비율 */
export function baseRates(matches, range) {
  const c = { home: [0, 0, 0], neutral: [0, 0, 0] };
  for (const m of matches) {
    if (!inRange(m, range)) continue;
    c[m.neutral ? 'neutral' : 'home'][1 - result(m)]++;
  }
  const norm = (a) => { const s = a[0] + a[1] + a[2]; return { win: a[0] / s, draw: a[1] / s, loss: a[2] / s, n: s }; };
  return { home: norm(c.home), neutral: norm(c.neutral) };
}

export function evaluateBase(matches, rates, range) {
  let n = 0, ll = 0, br = 0, hit = 0;
  for (const m of matches) {
    if (!inRange(m, range)) continue;
    const s = scoreOne(rates[m.neutral ? 'neutral' : 'home'], result(m));
    n++; ll += s.ll; br += s.br; hit += s.hit;
  }
  return { n, logLoss: ll / n, brier: br / n, accuracy: hit / n };
}

/** θ(무승부 폭)·s(척도) 격자 탐색 — 학습 기간 로그 손실 최소화 (거친 격자 → 세밀한 격자) */
export function fitModel(matches, elo, range, homeAdv = HOME_ADV) {
  const sample = [];
  for (const m of matches) {
    if (!inRange(m, range)) continue;
    sample.push([elo.pre[2 * m.i] - elo.pre[2 * m.i + 1] + (m.neutral ? 0 : homeAdv), result(m)]);
  }
  if (!sample.length) throw new Error('학습 기간에 경기가 없습니다.');
  const loss = (theta, s) => {
    let ll = 0;
    for (const [d, r] of sample) {
      const p = probs(d, { theta, s });
      ll -= Math.log(Math.max(r === 1 ? p.win : r === 0 ? p.draw : p.loss, 1e-12));
    }
    return ll / sample.length;
  };
  let best = { theta: 0, s: 400, loss: Infinity };
  const search = (t0, t1, tStep, s0, s1, sStep) => {
    for (let t = t0; t <= t1 + 1e-9; t += tStep) {
      for (let s = s0; s <= s1 + 1e-9; s += sStep) {
        const l = loss(t, s);
        if (l < best.loss) best = { theta: +t.toFixed(3), s: +s.toFixed(3), loss: l };
      }
    }
  };
  search(0, 300, 20, 100, 1000, 50);
  const { theta, s } = best;
  search(Math.max(0, theta - 20), theta + 20, 2, Math.max(50, s - 50), s + 50, 5);
  return { theta: best.theta, s: best.s, homeAdv, trainLogLoss: best.loss, trainN: sample.length };
}

/** A 관점의 한 경기 정보 */
export function perspective(m, A) {
  const isHome = m.h === A;
  const gf = isHome ? m.hs : m.as, ga = isHome ? m.as : m.hs;
  const res = gf > ga ? 'W' : gf < ga ? 'L' : 'D';
  let so = null;
  if (m.so) so = (m.so === 1) === isHome ? 'W' : 'L';
  return { m, opp: isHome ? m.a : m.h, gf, ga, res, so, venue: m.neutral ? 'N' : isHome ? 'H' : 'A' };
}

/** 경기 종류 필터: all / competitive(친선 제외) / friendly */
export function kindOk(m, kind) {
  if (kind === 'friendly') return m.k === 0;
  if (kind === 'competitive') return m.k !== 0;
  return true;
}

/** 두 팀 맞대결 집계 (A 관점) */
export function headToHead(matches, A, B, filter = {}) {
  const kind = filter.kind || 'all';
  const fromYear = filter.fromYear || 0;
  const list = [];
  for (const m of matches) {
    if (!((m.h === A && m.a === B) || (m.h === B && m.a === A))) continue;
    if (!kindOk(m, kind)) continue;
    if (fromYear && +m.date.slice(0, 4) < fromYear) continue;
    list.push(perspective(m, A));
  }
  const s = { n: list.length, w: 0, d: 0, l: 0, gf: 0, ga: 0, soW: 0, soL: 0 };
  let bigA = null, bigB = null;
  for (const p of list) {
    s[p.res === 'W' ? 'w' : p.res === 'L' ? 'l' : 'd']++;
    s.gf += p.gf; s.ga += p.ga;
    if (p.so === 'W') s.soW++; else if (p.so === 'L') s.soL++;
    const diff = p.gf - p.ga;
    // 점수 차가 같으면 득점이 많은 경기, 그래도 같으면 최근 경기
    if (diff > 0 && (!bigA || diff > bigA.gf - bigA.ga || (diff === bigA.gf - bigA.ga && p.gf >= bigA.gf))) bigA = p;
    if (diff < 0 && (!bigB || -diff > bigB.ga - bigB.gf || (-diff === bigB.ga - bigB.gf && p.ga >= bigB.ga))) bigB = p;
  }
  return {
    ...s, first: list[0] || null, last: list[list.length - 1] || null,
    biggestA: bigA, biggestB: bigB, list: list.slice().reverse(),
  };
}

/** 한 팀의 경기 목록(A 관점, 최신순)과 전적 */
export function teamRecord(matches, A, filter = {}) {
  const kind = filter.kind || 'all';
  const list = [];
  const s = { n: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 };
  for (const m of matches) {
    if (m.h !== A && m.a !== A) continue;
    if (!kindOk(m, kind)) continue;
    const p = perspective(m, A);
    list.push(p);
    s.n++; s[p.res === 'W' ? 'w' : p.res === 'L' ? 'l' : 'd']++; s.gf += p.gf; s.ga += p.ga;
  }
  return { ...s, list: list.reverse() };
}

/** 팀의 Elo 추이: [날짜, 경기 후 레이팅] (경기 순) */
export function eloHistory(matches, elo, A) {
  const out = [];
  for (const m of matches) {
    if (m.h === A) out.push([m.date, elo.post[2 * m.i]]);
    else if (m.a === A) out.push([m.date, elo.post[2 * m.i + 1]]);
  }
  return out;
}

/** 대회별 성적: tours(대회 인덱스 배열)에 속한 A 의 경기를 대회별로 묶음. 출전 = 서로 다른 연도 수. 경기 많은 순. */
export function tournamentRecord(matches, A, tours) {
  const want = new Set(tours);
  const by = new Map();
  for (const m of matches) {
    if (m.h !== A && m.a !== A) continue;
    if (!want.has(m.t)) continue;
    const p = perspective(m, A);
    let r = by.get(m.t);
    if (!r) { r = { t: m.t, n: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, soW: 0, soL: 0, years: new Set(), firstYear: 0, lastYear: 0 }; by.set(m.t, r); }
    const y = +m.date.slice(0, 4);
    r.n++; r[p.res === 'W' ? 'w' : p.res === 'L' ? 'l' : 'd']++; r.gf += p.gf; r.ga += p.ga;
    if (p.so === 'W') r.soW++; else if (p.so === 'L') r.soL++;
    r.years.add(y);
    if (!r.firstYear) r.firstYear = y;
    r.lastYear = y;
  }
  return [...by.values()].map(({ years, ...r }) => ({ ...r, editions: years.size }))
    .sort((x, y) => y.n - x.n || x.t - y.t);
}

/** 상대별 전적(A 관점). 경기 많은 순, 같으면 팀 번호 순 */
export function opponentSummary(matches, A) {
  const by = new Map();
  for (const m of matches) {
    if (m.h !== A && m.a !== A) continue;
    const p = perspective(m, A);
    let r = by.get(p.opp);
    if (!r) { r = { opp: p.opp, n: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, last: '' }; by.set(p.opp, r); }
    r.n++; r[p.res === 'W' ? 'w' : p.res === 'L' ? 'l' : 'd']++; r.gf += p.gf; r.ga += p.ga; r.last = m.date;
  }
  return [...by.values()].sort((x, y) => y.n - x.n || x.opp - y.opp);
}

/** 상대별 전적에서 minN 경기 이상 중 승점률(승 1, 무 0.5)이 가장 낮은 상대(=가장 어려운 상대). 없으면 null */
export function toughestOpponent(rows, minN = 5) {
  let best = null, bestRate = Infinity;
  for (const r of rows) {
    if (r.n < minN) continue;
    const rate = (r.w + 0.5 * r.d) / r.n;
    if (rate < bestRate || (rate === bestRate && r.n > best.n)) { best = r; bestRate = rate; }
  }
  return best ? { ...best, rate: bestRate } : null;
}

/** goals.json → Map(경기 번호 → [{name, side, minute, pen, og}]) */
export function indexGoals(json) {
  const { stride, names, rows } = json;
  if (stride !== 5 || rows.length % stride) throw new Error('득점 데이터 형식이 올바르지 않습니다.');
  const by = new Map();
  for (let i = 0; i < rows.length; i += 5) {
    const g = { name: names[rows[i + 1]], side: rows[i + 2], minute: rows[i + 3], pen: (rows[i + 4] & 1) === 1, og: (rows[i + 4] & 2) === 2 };
    const a = by.get(rows[i]);
    if (a) a.push(g); else by.set(rows[i], [g]);
  }
  return by;
}

/** 한 경기 득점 기록 → "홈: 이름 10', 이름 50'(PK) · 원정: 이름 70'(자책)" (분 순, 자책골은 득점 팀 쪽에 표시) */
export function goalsText(gs, homeName, awayName) {
  if (!gs || !gs.length) return '';
  const fmt = (g) => `${g.name}${g.minute >= 0 ? ` ${g.minute}'` : ''}${g.pen ? '(PK)' : ''}${g.og ? '(자책)' : ''}`;
  const side = (k) => gs.filter((g) => g.side === k).sort((x, y) => x.minute - y.minute).map(fmt).join(', ');
  const h = side(0), a = side(1);
  return [h && `${homeName}: ${h}`, a && `${awayName}: ${a}`].filter(Boolean).join(' · ');
}

/** 맞대결 득점자: list(A 관점 perspective 목록)에서 팀별 득점자 순위(자책골 제외)와 기록 범위 */
export function h2hScorers(goalIdx, list, limit = 5) {
  const tally = [new Map(), new Map()]; // 0 = A, 1 = B
  let goalsAll = 0, goalsRecorded = 0, og = 0;
  for (const p of list) {
    goalsAll += p.gf + p.ga;
    const gs = goalIdx.get(p.m.i);
    if (!gs) continue;
    const aSide = p.m.h === p.opp ? 1 : 0; // A 가 원정(상대가 홈)이면 A 쪽 득점은 side 1
    for (const g of gs) {
      goalsRecorded++;
      if (g.og) { og++; continue; }
      const who = g.side === aSide ? 0 : 1;
      const t = tally[who].get(g.name) || { name: g.name, goals: 0, pens: 0, last: '' };
      t.goals++; t.pens += g.pen; t.last = p.m.date > t.last ? p.m.date : t.last;
      tally[who].set(g.name, t);
    }
  }
  const top = (m) => [...m.values()].sort((x, y) => y.goals - x.goals || (y.last > x.last ? 1 : y.last < x.last ? -1 : 0) || (x.name < y.name ? -1 : 1)).slice(0, limit);
  return { a: top(tally[0]), b: top(tally[1]), goalsAll, goalsRecorded, ownGoals: og };
}

/** 최근 n경기 흐름: list 는 최신순(headToHead/teamRecord 의 list) */
export function recentForm(list, n = 5) {
  const out = { list: list.slice(0, n), w: 0, d: 0, l: 0, gf: 0, ga: 0 };
  for (const p of out.list) { out[p.res === 'W' ? 'w' : p.res === 'L' ? 'l' : 'd']++; out.gf += p.gf; out.ga += p.ga; }
  return out;
}

/** 보정표에서 경기 수 minN 이상 구간의 |평균 예측 − 실제| 최댓값과 그 구간 수 */
export function calibrationGap(cal, minN = 30) {
  const bins = cal.filter((b) => b.n >= minN);
  let max = 0;
  for (const b of bins) max = Math.max(max, Math.abs(b.predicted - b.observed));
  return { max, bins: bins.length };
}

/** Elo 순위: activeSince(YYYY-MM-DD) 이후 경기했고 minMatches 이상인 팀만 */
export const CONFS = {
  AFC: 'AFC 아시아', UEFA: 'UEFA 유럽', CAF: 'CAF 아프리카', CONMEBOL: 'CONMEBOL 남미', CONCACAF: 'CONCACAF 북중미·카리브', OFC: 'OFC 오세아니아',
};

/**
 * Elo 순위. opts: minMatches, activeSince(YYYY-MM-DD), conf(연맹 코드, '' = 전체).
 * rank = 보이는 목록 안 등수(연맹을 고르면 연맹 안 등수), wrank = 같은 조건의 전체 등수.
 */
export function ranking(elo, teams, opts = {}) {
  const minMatches = opts.minMatches ?? 0;
  const activeSince = opts.activeSince || '';
  const conf = opts.conf || '';
  const rows = [];
  teams.forEach((t, i) => {
    if (elo.played[i] < minMatches) return;
    if (activeSince && t.last < activeSince) return;
    rows.push({ team: i, rating: elo.rating[i], played: elo.played[i], last: t.last });
  });
  rows.sort((x, y) => y.rating - x.rating || x.team - y.team);
  rows.forEach((r, k) => { r.rank = k + 1; r.wrank = k + 1; });
  if (!conf) return rows;
  const sub = rows.filter((r) => teams[r.team].c === conf);
  sub.forEach((r, k) => { r.rank = k + 1; });
  return sub;
}

/** 전체 순위표 rows(연맹 필터 없이 만든 것)에서 팀의 연맹 안 등수 → { conf, rank, of } 또는 null */
export function confRank(rows, teams, team) {
  const c = teams[team].c;
  if (!c) return null;
  const sub = rows.filter((r) => teams[r.team].c === c);
  const k = sub.findIndex((r) => r.team === team);
  return k < 0 ? null : { conf: c, rank: k + 1, of: sub.length };
}

/** 순위표 rows 에서 팀의 등수 (없으면 null) */
export function rankOf(rows, team) {
  const r = rows.find((x) => x.team === team);
  return r ? r.rank : null;
}

// ---------- 검색 ----------
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\s.\-'’]/g, '');

export const ALIASES = {
  '한국': 'South Korea', '남한': 'South Korea', '대한민국': 'South Korea', 'korea': 'South Korea', 'kor': 'South Korea',
  'jpn': 'Japan', '북한': 'North Korea', 'usa': 'United States', 'us': 'United States', '미국': 'United States',
  'uk': 'England', '영국': 'England', 'holland': 'Netherlands', '네덜란드': 'Netherlands', '홀란드': 'Netherlands',
  '중국': 'China', '이란': 'Iran', '터키': 'Turkey', '튀르키예': 'Turkey',
  '아일랜드': 'Republic of Ireland', 'ireland': 'Republic of Ireland', '체코': 'Czech Republic',
  '코트디부아르': 'Ivory Coast', '아이보리코스트': 'Ivory Coast', 'uae': 'United Arab Emirates', '아랍에미리트': 'United Arab Emirates',
  '사우디': 'Saudi Arabia', '호주': 'Australia', '독일': 'Germany', '서독': 'Germany',
};

/** 팀 검색: 정확 일치 > 별칭 > 앞부분 일치 > 포함 (경기 수 많은 순) */
export function searchTeams(teams, q, limit = 8) {
  const k = norm(q || '');
  if (!k) return [];
  const scored = [];
  const alias = ALIASES[k] || ALIASES[(q || '').trim()];
  teams.forEach((t, i) => {
    const ko = norm(t.ko), en = norm(t.en);
    let s = 0;
    if (ko === k || en === k) s = 4;
    else if (alias && t.en === alias) s = 3.5;
    else if (ko.startsWith(k) || en.startsWith(k)) s = 3;
    else if (ko.includes(k) || en.includes(k)) s = 2;
    if (s) scored.push([s, t.n, i]);
  });
  scored.sort((x, y) => y[0] - x[0] || y[1] - x[1] || x[2] - y[2]);
  return scored.slice(0, limit).map((x) => x[2]);
}

/** 입력 문자열을 팀 하나로 해석 (가장 높은 후보) — 없으면 −1 */
export function resolveTeam(teams, q) {
  const r = searchTeams(teams, q, 1);
  return r.length ? r[0] : -1;
}

// ---------- 내보내기 ----------
const csvCell = (v) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};

export function toCSV(header, rows) {
  return '\ufeff' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** 순위표 CSV (화면에 보이는 순서 그대로) */
export function rankingCSV(rows, teams) {
  return toCSV(['순위', '전체 순위', '팀(한국어)', 'team', '연맹', 'Elo', '경기 수', '마지막 경기'],
    rows.map((r) => [r.rank, r.wrank ?? r.rank, teams[r.team].ko, teams[r.team].en, teams[r.team].c || '', r.rating.toFixed(1), r.played, r.last]));
}

export function h2hCSV(h2h, teams, meta, A) {
  const name = (i) => teams[i].ko;
  const header = ['날짜', '홈', '원정', '홈 득점', '원정 득점', `${name(A)} 결과`, '승부차기 승자', '대회', '도시', '개최국', '중립'];
  const rows = h2h.list.map((p) => {
    const m = p.m;
    return [m.date, teams[m.h].en, teams[m.a].en, m.hs, m.as, { W: '승', D: '무', L: '패' }[p.res],
      m.so ? teams[m.so === 1 ? m.h : m.a].en : '', meta.tournaments[m.t][0], meta.cities[m.city], meta.places[m.place][0], m.neutral ? 'Y' : 'N'];
  });
  return toCSV(header, rows);
}

const pct = (x) => (x * 100).toFixed(0) + '%';

/** 출처가 붙은 요약 문구 */
export function summaryText(h2h, teams, A, B, pred, opts = {}) {
  const a = teams[A].ko, b = teams[B].ko;
  const kindTxt = { all: '', competitive: '공식 경기 ', friendly: '친선 경기 ' }[opts.kind || 'all'];
  const fromTxt = opts.fromYear ? `${opts.fromYear}년 이후 ` : '';
  let s = `${a} vs ${b} ${fromTxt}${kindTxt}역대 전적: `;
  if (!h2h.n) s += '맞대결 기록 없음.';
  else {
    s += `${h2h.n}경기 ${h2h.w}승 ${h2h.d}무 ${h2h.l}패 (득실 ${h2h.gf}:${h2h.ga})`;
    if (h2h.n >= 3) { const f = recentForm(h2h.list, 5); s += `, 최근 ${f.list.length}경기 ${f.w}승 ${f.d}무 ${f.l}패`; }
    if (h2h.last) s += `, 마지막 맞대결 ${h2h.last.m.date} ${h2h.last.gf}:${h2h.last.ga}`;
    s += '.';
  }
  if (pred) s += ` Elo 예측(${opts.venueText || '중립'}${opts.elos ? `, ${a} ${Math.round(opts.elos[0])} vs ${b} ${Math.round(opts.elos[1])}` : ''}) ${a} 승 ${pct(pred.win)} · 무 ${pct(pred.draw)} · ${b} 승 ${pct(pred.loss)}.`;
  s += ` 출처: martj42/international_results (CC0)${opts.asOf ? `, ${opts.asOf} 기준` : ''}.`;
  return s;
}

/** 팀 프로필 요약 문구. o: { rating, rank, rankN, rec, form(recentForm), tough(toughestOpponent), toughName, topTour: [이름, 행], asOf } */
export function teamSummaryText(name, o) {
  const cr = o.confRank ? `, ${CONFS[o.confRank.conf]} ${o.confRank.of}팀 중 ${o.confRank.rank}위` : '';
  let s = `${name} 국가대표: Elo ${Math.round(o.rating)}${o.rank ? `(활동 팀 ${o.rankN}개 중 ${o.rank}위${cr})` : ''}, 역대 ${o.rec.n}경기 ${o.rec.w}승 ${o.rec.d}무 ${o.rec.l}패(득실 ${o.rec.gf}:${o.rec.ga}).`;
  if (o.form && o.form.list.length) s += ` 최근 ${o.form.list.length}경기 ${o.form.w}승 ${o.form.d}무 ${o.form.l}패.`;
  if (o.topTour) s += ` ${o.topTour[0]} ${o.topTour[1].editions}회 출전 ${o.topTour[1].n}경기 ${o.topTour[1].w}승 ${o.topTour[1].d}무 ${o.topTour[1].l}패.`;
  if (o.tough) s += ` 가장 어려운 상대(10경기 이상): ${o.toughName} ${o.tough.n}경기 ${o.tough.w}승 ${o.tough.d}무 ${o.tough.l}패.`;
  s += ` 출처: martj42/international_results (CC0)${o.asOf ? `, ${o.asOf} 기준` : ''}.`;
  return s;
}

// ---------- URL 상태 ----------
export const DEFAULT_STATE = { tab: 'h2h', a: 'South Korea', b: 'Japan', venue: 'N', kind: 'all', from: 0, team: 'South Korea', rmin: 30, ractive: 2, rconf: '',
  g0: 'South Korea', g1: 'Japan', g2: 'Iran', g3: 'Australia', host: -1 };

export function parseState(hash) {
  const st = { ...DEFAULT_STATE };
  const p = new URLSearchParams((hash || '').replace(/^#/, ''));
  if (['h2h', 'team', 'rank', 'group'].includes(p.get('tab'))) st.tab = p.get('tab');
  for (const k of ['a', 'b', 'team', 'g0', 'g1', 'g2', 'g3']) if (p.get(k)) st[k] = p.get(k);
  const host = +p.get('host');
  if (p.has('host') && Number.isInteger(host) && host >= -1 && host <= 3) st.host = host;
  if (['A', 'B', 'N'].includes(p.get('venue'))) st.venue = p.get('venue');
  if (['all', 'competitive', 'friendly'].includes(p.get('kind'))) st.kind = p.get('kind');
  const from = +p.get('from');
  if (Number.isInteger(from) && from >= 1872 && from <= 2100) st.from = from;
  const rmin = +p.get('rmin');
  if (Number.isInteger(rmin) && rmin >= 0 && rmin <= 1000 && p.has('rmin')) st.rmin = rmin;
  const ra = +p.get('ractive');
  if ([0, 2, 4, 10].includes(ra) && p.has('ractive')) st.ractive = ra;
  if (Object.hasOwn(CONFS, p.get('rconf') || '')) st.rconf = p.get('rconf');
  return st;
}

export function stateToHash(st) {
  const p = new URLSearchParams();
  p.set('tab', st.tab);
  if (st.tab === 'h2h') {
    p.set('a', st.a); p.set('b', st.b); p.set('venue', st.venue); p.set('kind', st.kind);
    if (st.from) p.set('from', st.from);
  } else if (st.tab === 'team') p.set('team', st.team);
  else if (st.tab === 'group') { for (const k of ['g0', 'g1', 'g2', 'g3']) p.set(k, st[k]); if (st.host >= 0) p.set('host', st.host); }
  else { p.set('rmin', st.rmin); p.set('ractive', st.ractive); if (st.rconf) p.set('rconf', st.rconf); }
  return '#' + p.toString();
}

/**
 * 근거 표: 경기 전 Elo 차(장소 보정 포함, 홈팀 기준)가 d±width 인 과거 경기의 실제 결과 비율.
 * d 가 음수면 원정팀 관점으로 뒤집어 같은 표본을 센다(대칭). range 로 기간 제한.
 */
export function similarOutcomes(matches, elo, d, opts = {}) {
  const width = opts.width ?? 50;
  const homeAdv = opts.homeAdv ?? HOME_ADV;
  const range = opts.range || {};
  let n = 0, w = 0, dr = 0;
  for (const m of matches) {
    if (!inRange(m, range)) continue;
    const md = elo.pre[2 * m.i] - elo.pre[2 * m.i + 1] + (m.neutral ? 0 : homeAdv);
    const r = result(m);
    if (Math.abs(md - d) <= width) { n++; if (r === 1) w++; else if (r === 0) dr++; }
    else if (Math.abs(-md - d) <= width) { n++; if (r === -1) w++; else if (r === 0) dr++; }
  }
  return { n, win: n ? w / n : NaN, draw: n ? dr / n : NaN, loss: n ? (n - w - dr) / n : NaN, width };
}
