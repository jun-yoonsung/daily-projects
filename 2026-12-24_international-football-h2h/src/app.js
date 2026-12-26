// 화면: 데이터 불러오기 → 상태(URL 해시) → 탭별 렌더링
import {
  decodeMatches, computeElo, predict, headToHead, teamRecord, eloHistory, ranking, rankOf,
  searchTeams, resolveTeam, h2hCSV, similarOutcomes, summaryText, parseState, stateToHash, DEFAULT_STATE,
  tournamentRecord, recentForm, CONFS, confRank, groupForecast, calibrationGap, opponentSummary, toughestOpponent, rankingCSV, teamSummaryText, indexGoals, h2hScorers, goalsText,
} from './core.js';
import { lineChart, yearFrac } from './charts.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (x) => Math.round(x * 100) + '%';
const nf = new Intl.NumberFormat('ko-KR');
const RES_KO = { W: '승', D: '무', L: '패' };
// 활동 팀 순위표 기준 연맹 안 등수 문구(예: " · 아시아 4위")
const confTxt = (i) => { const c = confRank(D.activeRank, D.teams, i); return c ? ` · ${CONFS[c.conf].split(' ')[1]} ${c.rank}위` : ''; };

let D = null;          // { meta, teams, matches, elo, model, byEn, activeRank }
let scorers = null;    // 늦게 불러옴
let goalIdx = null;    // 경기별 득점 기록(맞대결 득점자), 늦게 불러옴
let st = { ...DEFAULT_STATE };
let ids = { a: -1, b: -1, team: -1 };
let listLimit = 20;

// ---------- 불러오기 ----------
async function getJSON(name) {
  const r = await fetch('data/' + name);
  if (!r.ok) throw new Error(`${name} 응답 ${r.status}`);
  return r.json();
}

async function load() {
  const status = $('status');
  status.className = 'status';
  status.innerHTML = '<span class="spinner" aria-hidden="true"></span> 경기 기록 5만 건을 불러오는 중…';
  try {
    const [meta, teams, mj, model] = await Promise.all([getJSON('meta.json'), getJSON('teams.json'), getJSON('matches.json'), getJSON('model.json')]);
    const matches = decodeMatches(mj, meta.tournaments.map((t) => t[1]));
    const elo = computeElo(matches, teams.length, { homeAdv: model.params.homeAdv });
    const byEn = new Map(teams.map((t, i) => [t.en, i]));
    D = { meta, teams, matches, elo, model, byEn };
    // 주요 대회: 월드컵·대륙 선수권 본선(K 등급 3·4) + 월드컵 예선
    D.majorTours = meta.tournaments.map((t, i) => (t[1] >= 3 || t[0] === 'FIFA World Cup qualification' ? i : -1)).filter((i) => i >= 0);
    D.activeRank = ranking(elo, teams, { minMatches: 30, activeSince: yearsBefore(meta.last, 2) });
    status.textContent = '';
    $('asof').textContent = `데이터 기준일 ${meta.last} · ${nf.format(meta.count)}경기 · ${meta.teams}팀 (${meta.first.slice(0, 4)}년부터)`;
    $('footRange').textContent = `${meta.first} ~ ${meta.last}, ${nf.format(meta.count)}경기`;
    init();
  } catch (err) {
    status.className = 'status error';
    status.innerHTML = `데이터를 불러오지 못했습니다 (${esc(err.message)}). 인터넷 연결을 확인한 뒤 <button class="btn" type="button" id="retry">다시 시도</button>`;
    $('retry').addEventListener('click', load);
  }
}

function yearsBefore(date, years) {
  return years ? `${+date.slice(0, 4) - years}${date.slice(4)}` : '';
}

const tName = (i) => D.teams[i].ko;
const teamIdx = (en) => (D.byEn.has(en) ? D.byEn.get(en) : resolveTeam(D.teams, en));

// ---------- 상태 ----------
function applyHash() {
  st = parseState(location.hash);
  for (const k of ['a', 'b', 'team', ...GKEYS]) {
    let i = teamIdx(st[k]);
    if (i < 0) i = D.byEn.get(DEFAULT_STATE[k]);
    ids[k] = i; st[k] = D.teams[i].en;
  }
  // 조에 같은 팀이 두 번 있으면 예시 조로 되돌림
  if (new Set(GKEYS.map((k) => ids[k])).size < 4) for (const k of GKEYS) { ids[k] = D.byEn.get(DEFAULT_STATE[k]); st[k] = DEFAULT_STATE[k]; }
  if (ids.a === ids.b) { ids.b = D.byEn.get(ids.a === D.byEn.get('Japan') ? 'South Korea' : 'Japan'); st.b = D.teams[ids.b].en; }
}

function pushState(replace = true) {
  const h = stateToHash(st);
  if (location.hash !== h) history[replace ? 'replaceState' : 'pushState'](null, '', h);
}

// ---------- 탭 ----------
const TABS = ['h2h', 'team', 'rank', 'group'];
const GKEYS = ['g0', 'g1', 'g2', 'g3'];
function showTab(tab, focus = false) {
  st.tab = tab;
  for (const t of TABS) {
    const btn = $('tab-' + t);
    btn.setAttribute('aria-selected', String(t === tab));
    btn.tabIndex = t === tab ? 0 : -1;
    $('panel-' + t).hidden = t !== tab;
  }
  if (focus) $('tab-' + tab).focus();
  render();
  pushState(false);
}

function setupTabs() {
  TABS.forEach((t, k) => {
    const btn = $('tab-' + t);
    btn.addEventListener('click', () => showTab(t));
    btn.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (d) { showTab(TABS[(k + d + TABS.length) % TABS.length], true); e.preventDefault(); }
    });
  });
}

function download(text, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- 팀 선택 콤보박스 ----------
function setupCombo(input, list, key, msgEl) {
  let opts = [], active = -1;
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); active = -1; };
  const paint = () => {
    [...list.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === active)));
    if (active >= 0) { input.setAttribute('aria-activedescendant', list.children[active].id); list.children[active].scrollIntoView({ block: 'nearest' }); }
  };
  const open = () => {
    opts = searchTeams(D.teams, input.value, 8);
    list.innerHTML = opts.map((i, k) => {
      const t = D.teams[i];
      return `<li role="option" id="${list.id}-${k}" data-i="${i}">${esc(t.ko)}${t.ko !== t.en ? `<small>${esc(t.en)}</small>` : ''}<small>${nf.format(t.n)}경기</small></li>`;
    }).join('');
    active = opts.length ? 0 : -1;
    list.hidden = !opts.length;
    input.setAttribute('aria-expanded', String(!!opts.length));
    paint();
    $('sr').textContent = input.value.trim() ? (opts.length ? `후보 ${opts.length}개. 위아래 화살표로 고르고 Enter.` : '찾는 팀이 없습니다.') : '';
  };
  const choose = (i) => {
    close();
    msgEl.textContent = '';
    pick(key, i);
  };
  const commit = () => {
    const q = input.value.trim();
    if (!q) { input.value = tName(ids[key]); return; }
    if (q === tName(ids[key])) return;
    const i = active >= 0 && !list.hidden ? opts[active] : resolveTeam(D.teams, q);
    if (i < 0) {
      msgEl.textContent = `"${q}" 에 해당하는 팀이 없습니다. 이전 선택(${tName(ids[key])})을 유지합니다.`;
      input.value = tName(ids[key]);
      close();
      return;
    }
    choose(i);
  };
  input.addEventListener('input', open);
  input.addEventListener('focus', () => input.select());
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { if (list.hidden) open(); else { active = Math.min(opts.length - 1, active + 1); paint(); } e.preventDefault(); }
    else if (e.key === 'ArrowUp') { active = Math.max(0, active - 1); paint(); e.preventDefault(); }
    else if (e.key === 'Enter') { commit(); e.preventDefault(); }
    else if (e.key === 'Escape') { close(); input.value = tName(ids[key]); }
  });
  list.addEventListener('pointerdown', (e) => {
    const li = e.target.closest('li');
    if (li) { e.preventDefault(); choose(+li.dataset.i); }
  });
  input.addEventListener('blur', () => { if (!list.hidden || input.value.trim() !== tName(ids[key])) commit(); close(); });
}

function pick(key, i) {
  if (GKEYS.includes(key)) {
    const dup = GKEYS.find((k) => k !== key && ids[k] === i);
    if (dup) {
      $('groupMsg').textContent = `${tName(i)}은(는) 이미 ${+dup[1] + 1}번 팀입니다. 다른 나라를 고르세요.`;
      $('inG' + key[1]).value = tName(ids[key]);
      return;
    }
    $('groupMsg').textContent = '';
  }
  if ((key === 'a' && i === ids.b) || (key === 'b' && i === ids.a)) {
    $('pickMsg').textContent = `팀 A와 팀 B가 같습니다. 다른 나라를 고르세요.`;
    $(key === 'a' ? 'inA' : 'inB').value = tName(ids[key]);
    return;
  }
  ids[key] = i; st[key] = D.teams[i].en;
  if (key !== 'team') $('pickMsg').textContent = '';
  listLimit = 20;
  render();
  pushState(false);
}

// ---------- 맞대결 탭 ----------
function venueText() {
  return st.venue === 'A' ? `${tName(ids.a)} 홈` : st.venue === 'B' ? `${tName(ids.b)} 홈` : '중립';
}

function renderH2H() {
  const A = ids.a, B = ids.b, { teams, elo, model, matches } = D;
  $('inA').value = tName(A); $('inB').value = tName(B);
  $('vA').textContent = `${tName(A)} 홈`; $('vB').textContent = `${tName(B)} 홈`;
  for (const r of document.querySelectorAll('input[name=venue]')) r.checked = r.value === st.venue;
  $('kind').value = st.kind; $('from').value = st.from || '';

  // 예측
  const pr = predict(elo.rating[A], elo.rating[B], st.venue, model.params);
  const rk = (i) => { const r = rankOf(D.activeRank, i); return r ? `활동 팀 중 ${r}위${confTxt(i)}` : '순위 제외(활동·경기 수 기준)'; };
  $('elos').innerHTML = `<div class="ea"><span>${esc(tName(A))} Elo</span><b>${Math.round(elo.rating[A])}</b><span>${rk(A)}</span></div>`
    + `<div class="eb"><span>${esc(tName(B))} Elo</span><b>${Math.round(elo.rating[B])}</b><span>${rk(B)}</span></div>`;
  const bar = $('pbar');
  bar.innerHTML = `<span class="pw" style="width:${pr.win * 100}%">${pr.win > 0.09 ? pct(pr.win) : ''}</span><span class="pd" style="width:${pr.draw * 100}%">${pr.draw > 0.09 ? pct(pr.draw) : ''}</span><span class="pl" style="width:${pr.loss * 100}%">${pr.loss > 0.09 ? pct(pr.loss) : ''}</span>`;
  bar.setAttribute('aria-label', `${venueText()} 경기 예측: ${tName(A)} 승 ${pct(pr.win)}, 무승부 ${pct(pr.draw)}, ${tName(B)} 승 ${pct(pr.loss)}`);
  $('plegend').innerHTML = `<li style="color:var(--a)">${esc(tName(A))} 승 <b>${pct(pr.win)}</b></li><li>무 <b>${pct(pr.draw)}</b></li><li style="color:var(--b)">${esc(tName(B))} 승 <b>${pct(pr.loss)}</b></li>`;

  // 근거: 비슷한 전력 차 과거 경기의 실제 결과
  const ev = similarOutcomes(matches, elo, pr.d, { width: 50, homeAdv: model.params.homeAdv, range: { from: '1990-01-01' } });
  const sign = pr.d >= 0 ? '+' : '−';
  $('evidence').textContent = `근거: 장소를 반영한 Elo 차 ${sign}${Math.abs(Math.round(pr.d))}점(${tName(A)} 기준). `
    + (ev.n ? `1990년 이후 전력 차가 비슷한(±${ev.width}점) ${nf.format(ev.n)}경기의 실제 결과는 ${tName(A)} 쪽 승 ${pct(ev.win)} · 무 ${pct(ev.draw)} · 패 ${pct(ev.loss)}였습니다.`
      : '이만큼 전력 차가 큰 과거 경기는 거의 없어 확률이 극단적일 수 있습니다.');

  // 전적
  const h = headToHead(matches, A, B, { kind: st.kind, fromYear: st.from });
  const rec = $('record');
  const filt = (st.kind !== 'all' || st.from) ? ' (필터 적용)' : '';
  if (!h.n) {
    rec.innerHTML = `<p class="empty">${esc(tName(A))}와(과) ${esc(tName(B))}의 맞대결 기록이 없습니다${filt}.${filt ? ' <button class="linkbtn" type="button" id="clearF">필터 지우기</button>' : ' 예측은 두 팀의 다른 경기로 계산한 Elo 로 보여 줍니다.'}</p>`;
    $('clearF')?.addEventListener('click', clearFilters);
  } else {
    const fact = (label, p) => p ? `<li>${label}: ${p.m.date} ${esc(score(p))} (${esc(tourKo(p.m.t))})</li>` : '';
    rec.innerHTML = `<div class="wdl" aria-label="${h.n}경기 ${tName(A)} 기준 ${h.w}승 ${h.d}무 ${h.l}패">
        <div class="w"><b>${h.w}</b>${esc(tName(A))} 승</div><div class="d"><b>${h.d}</b>무</div><div class="l"><b>${h.l}</b>${esc(tName(B))} 승</div></div>
      <ul class="facts">
        <li><b>${h.n}경기</b>${filt} · 득실 ${h.gf}:${h.ga} · ${esc(tName(A))} 승률 ${pct(h.w / h.n)}${h.soW + h.soL ? ` · 승부차기 ${h.soW}승 ${h.soL}패(무승부에 포함)` : ''}</li>
        ${formLine(h)}
        ${fact('첫 맞대결', h.first)}${fact('마지막 맞대결', h.last)}
        ${fact(`${esc(tName(A))} 최다 점수 차 승`, h.biggestA)}${fact(`${esc(tName(B))} 최다 점수 차 승`, h.biggestB)}
      </ul>`;
  }
  renderList(h);
  renderH2HScorers(h, A, B);
  // 화면 읽기 프로그램용: 바뀐 결과를 한 문장으로 알림
  $('sr').textContent = `${tName(A)} 대 ${tName(B)}: ${h.n ? `${h.n}경기 ${tName(A)} 기준 ${h.w}승 ${h.d}무 ${h.l}패${filt}` : `맞대결 기록 없음${filt}`}. `
    + `${venueText()} 예측 ${tName(A)} 승 ${pct(pr.win)}, 무승부 ${pct(pr.draw)}, ${tName(B)} 승 ${pct(pr.loss)}.`;

  // 두 팀 Elo 추이
  const sa = eloHistory(matches, elo, A).map(([d, v]) => [yearFrac(d), v]);
  const sb = eloHistory(matches, elo, B).map(([d, v]) => [yearFrac(d), v]);
  const first = Math.min(sa[0]?.[0] ?? 9999, sb[0]?.[0] ?? 9999);
  const last = yearFrac(D.meta.last);
  const from = Math.max(Math.floor(first), Math.floor(last) - 60);
  const ch = lineChart($('h2hChart'), [{ name: tName(A), color: '#0b6e4f', points: sa }, { name: tName(B), color: '#b23a24', points: sb }],
    { from, to: last, readout: $('h2hReadout'), label: `${tName(A)}와 ${tName(B)}의 ${from}년 이후 Elo 추이` });
  $('h2hChart').insertAdjacentHTML('afterbegin', `<p class="legendline"><span><i style="background:#0b6e4f"></i>${esc(tName(A))}</span><span><i style="background:#b23a24"></i>${esc(tName(B))}</span><span class="small">${from}년~${D.meta.last.slice(0, 4)}년</span></p>`);
  ch?.show(Math.floor(last));
}

async function renderH2HScorers(h, A, B) {
  const el = $('h2hScorers');
  if (!h.n) { el.innerHTML = '<p class="empty">맞대결 기록이 없어 득점자도 없습니다.</p>'; return; }
  if (!goalIdx) {
    el.innerHTML = '<p class="small">득점 기록 불러오는 중…</p>';
    try { goalIdx = indexGoals(await getJSON('goals.json')); }
    catch { el.innerHTML = '<p class="empty">득점 기록을 불러오지 못했습니다. 새로고침해 다시 시도하세요.</p>'; return; }
    if (ids.a !== A || ids.b !== B) return; // 그 사이 팀이 바뀜
    renderList(h); // 경기 목록에 득점자 줄 추가
  }
  const r = h2hScorers(goalIdx, h.list, 5);
  const col = (name, rows, cls) => `<div><h3 class="${cls}">${esc(name)}</h3>${rows.length
    ? `<ol class="scorers">${rows.map((x) => `<li><span>${esc(x.name)}</span> <b>${x.goals}골</b>${x.pens ? ` <span class="small">(PK ${x.pens})</span>` : ''} <span class="small">마지막 ${x.last.slice(0, 4)}</span></li>`).join('')}</ol>`
    : '<p class="small">기록된 득점자 없음</p>'}</div>`;
  el.innerHTML = `<p class="small">이 맞대결${(st.kind !== 'all' || st.from) ? '(필터 적용)' : ''} 전체 ${h.gf + h.ga}골 중 득점자 기록이 있는 ${r.goalsRecorded}골 기준(주로 공식 대회, 친선 대부분 없음)${r.ownGoals ? `, 자책골 ${r.ownGoals}골 제외` : ''}.</p>
    <div class="grid2 tight">${col(tName(A), r.a, 'ca')}${col(tName(B), r.b, 'cb')}</div>`;
}

function formLine(h) {
  if (h.n < 2) return '';
  const f = recentForm(h.list, 5);
  const chips = f.list.map((p) => `<span class="res ${p.res}" title="${p.m.date} ${esc(score(p))}">${RES_KO[p.res]}</span>`).join('');
  return `<li>최근 ${f.list.length}경기(최신이 왼쪽, ${esc(tName(ids.a))} 기준): <span class="form inline" aria-label="최근 ${f.list.length}경기 ${f.w}승 ${f.d}무 ${f.l}패">${chips}</span> ${f.w}승 ${f.d}무 ${f.l}패 · ${f.gf}:${f.ga}</li>`;
}

function score(p) { return `${tName(p.m.h)} ${p.m.hs}:${p.m.as} ${tName(p.m.a)}${p.m.so ? ` (승부차기 ${tName(p.m.so === 1 ? p.m.h : p.m.a)} 승)` : ''}`; }
const TOUR_KO = { 'Friendly': '친선', 'FIFA World Cup': 'FIFA 월드컵', 'FIFA World Cup qualification': '월드컵 예선', 'AFC Asian Cup': 'AFC 아시안컵',
  'AFC Asian Cup qualification': '아시안컵 예선', 'EAFF Championship': 'EAFF E-1 챔피언십', 'UEFA Euro': 'UEFA 유로', 'UEFA Euro qualification': '유로 예선',
  'Copa América': '코파 아메리카', 'UEFA Nations League': 'UEFA 네이션스리그', 'African Cup of Nations': '아프리카 네이션스컵', 'Gold Cup': '골드컵',
  'Confederations Cup': 'FIFA 컨페더레이션스컵', 'Asian Games': '아시안게임', 'CONCACAF Championship': 'CONCACAF 챔피언십',
  'Oceania Nations Cup': 'OFC 네이션스컵', 'CONMEBOL–UEFA Cup of Champions': '피날리시마(남미–유럽 챔피언 대결)' };
const tourKo = (t) => TOUR_KO[D.meta.tournaments[t][0]] || D.meta.tournaments[t][0];
const placeKo = (p) => D.meta.places[p][1];

function renderList(h) {
  const wrap = $('listWrap');
  $('btnCsv').disabled = !h.n;
  if (!h.n) { wrap.innerHTML = '<p class="empty">표시할 경기가 없습니다.</p>'; return; }
  const A = ids.a;
  const rows = h.list.slice(0, listLimit).map((p) => {
    const m = p.m;
    const where = `${esc(D.meta.cities[m.city])}, ${esc(placeKo(m.place))}${m.neutral ? ' (중립)' : ''}`;
    const gt = goalIdx ? goalsText(goalIdx.get(m.i), tName(m.h), tName(m.a)) : '';
    return `<tr><td>${m.date}</td><td class="score">${esc(tName(m.h))} ${m.hs}:${m.as} ${esc(tName(m.a))}${gt ? `<br><span class="small goals">${esc(gt)}</span>` : ''}</td>`
      + `<td><span class="res ${p.res}" aria-label="${esc(tName(A))} ${RES_KO[p.res]}">${RES_KO[p.res]}</span>${p.so ? ` <span class="small">승부차기 ${p.so === 'W' ? '승' : '패'}</span>` : ''}</td>`
      + `<td>${esc(tourKo(m.t))}</td><td>${where}</td></tr>`;
  }).join('');
  wrap.innerHTML = `<table><caption class="small" style="text-align:left;caption-side:top;padding-bottom:4px">${esc(tName(A))} 기준 결과 · 최신순 · ${h.n}경기 중 ${Math.min(listLimit, h.n)}경기 표시</caption>
    <thead><tr><th scope="col">날짜</th><th scope="col">점수(홈 먼저)</th><th scope="col">결과</th><th scope="col">대회</th><th scope="col">장소</th></tr></thead><tbody>${rows}</tbody></table>`
    + (h.n > listLimit ? `<button class="btn more" type="button" id="moreList">나머지 ${h.n - listLimit}경기 더 보기</button>` : '');
  $('moreList')?.addEventListener('click', () => { listLimit = Infinity; renderList(h); });
}

function clearFilters() {
  st.kind = 'all'; st.from = 0;
  render(); pushState(false);
}

function setupH2H() {
  setupCombo($('inA'), $('lbA'), 'a', $('pickMsg'));
  setupCombo($('inB'), $('lbB'), 'b', $('pickMsg'));
  $('swap').addEventListener('click', () => {
    [ids.a, ids.b] = [ids.b, ids.a]; [st.a, st.b] = [st.b, st.a];
    st.venue = st.venue === 'A' ? 'B' : st.venue === 'B' ? 'A' : 'N';
    render(); pushState(false);
  });
  for (const r of document.querySelectorAll('input[name=venue]')) r.addEventListener('change', () => { st.venue = r.value; render(); pushState(); });
  $('kind').addEventListener('change', () => { st.kind = $('kind').value; listLimit = 20; render(); pushState(); });
  $('from').addEventListener('change', () => {
    const v = $('from').value.trim();
    const y = +v;
    if (v && !(Number.isInteger(y) && y >= 1872 && y <= 2100)) {
      $('pickMsg').textContent = '시작 연도는 1872 이상 2100 이하의 정수로 입력하세요.';
      $('from').value = st.from || '';
      return;
    }
    $('pickMsg').textContent = '';
    st.from = v ? y : 0; listLimit = 20; render(); pushState();
  });
  const quick = ['Japan', 'Iran', 'Australia', 'Saudi Arabia', 'China', 'Jordan', 'Uzbekistan', 'Iraq', 'Qatar', 'North Korea', 'Brazil', 'Germany'];
  $('quick').innerHTML = '<span>자주 찾는 상대:</span>' + quick.map((en) => `<button type="button" data-en="${esc(en)}">${esc(D.teams[D.byEn.get(en)].ko)}</button>`).join('');
  $('quick').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const i = D.byEn.get(b.dataset.en);
    if (i === ids.a) { $('pickMsg').textContent = '팀 A와 같은 나라입니다.'; return; }
    pick('b', i);
  });
  $('btnCsv').addEventListener('click', () => {
    const h = headToHead(D.matches, ids.a, ids.b, { kind: st.kind, fromYear: st.from });
    const slug = (i) => D.teams[i].en.replace(/[^A-Za-z0-9]+/g, '-');
    download(h2hCSV(h, D.teams, D.meta, ids.a), `h2h_${slug(ids.a)}_vs_${slug(ids.b)}.csv`);
    flash(`CSV 를 내려받았습니다 (${h.n}경기).`);
  });
  $('btnCopy').addEventListener('click', () => {
    const h = headToHead(D.matches, ids.a, ids.b, { kind: st.kind, fromYear: st.from });
    const pr = predict(D.elo.rating[ids.a], D.elo.rating[ids.b], st.venue, D.model.params);
    copy(summaryText(h, D.teams, ids.a, ids.b, pr, { kind: st.kind, fromYear: st.from, venueText: venueText(), asOf: D.meta.last, elos: [D.elo.rating[ids.a], D.elo.rating[ids.b]] }), '요약 문구를 복사했습니다.');
  });
  $('btnShare').addEventListener('click', () => copy(location.href.split('#')[0] + stateToHash(st), '공유 주소를 복사했습니다.'));
  renderModelInfo();
}

function renderModelInfo() {
  const m = D.model;
  const cal = m.test.calibration.filter((b) => b.n >= 30)
    .map((b) => `<tr><td>${b.bin * 10}–${b.bin * 10 + 10}%</td><td class="num">${nf.format(b.n)}</td><td class="num">${pct(b.predicted)}</td><td class="num">${pct(b.observed)}</td></tr>`).join('');
  const gap = calibrationGap(m.test.calibration, 30);
  $('modelInfo').innerHTML = `
    <p class="plain"><b>쉽게 말해</b>: ${m.test.from.slice(0, 4)}년 이후 ${nf.format(m.test.n)}경기에서 이 모델이 가장 가능성 높다고 본 결과가 <b>${(m.test.accuracy * 100).toFixed(0)}%</b> 맞았습니다.
    아무 정보 없이 장소별 평균 비율로만 찍으면 ${(m.baseline.test.accuracy * 100).toFixed(0)}% 입니다. "승리 확률 60%"처럼 나온 경기는 실제로도 대체로 그 비율로 이겼습니다(구간별 차이 최대 ${(gap.max * 100).toFixed(0)}%p).</p>
    <p>${m.train.from.slice(0, 4)}–${m.train.to.slice(0, 4)}년 ${nf.format(m.train.n)}경기로 무승부 폭(θ=${m.params.theta})과 척도(s=${m.params.s})를 맞추고,
    그 뒤 기간 <b>${m.test.from.slice(0, 4)}년~${m.test.to}</b> ${nf.format(m.test.n)}경기를 경기 전 Elo 만으로 예측해 채점했습니다(시간 순 분할).</p>
    <table><caption class="sr-only">${'모델 시간 순 검증 성능'}</caption><thead><tr><th scope="col">모델</th><th class="num" scope="col">정답률</th><th class="num" scope="col">로그 손실</th><th class="num" scope="col">브라이어</th></tr></thead><tbody>
      <tr><td>Elo 모델</td><td class="num">${(m.test.accuracy * 100).toFixed(1)}%</td><td class="num">${m.test.logLoss.toFixed(3)}</td><td class="num">${m.test.brier.toFixed(3)}</td></tr>
      <tr><td>기준(장소별 평균 비율)</td><td class="num">${(m.baseline.test.accuracy * 100).toFixed(1)}%</td><td class="num">${m.baseline.test.logLoss.toFixed(3)}</td><td class="num">${m.baseline.test.brier.toFixed(3)}</td></tr>
    </tbody></table>
    <p class="small">정답률 = 가장 높은 확률의 결과가 맞은 비율. 로그 손실·브라이어는 확률이 실제 결과와 얼마나 가까웠는지 재는 점수로, 낮을수록 좋습니다(맞힌 결과에 높은 확률을 줄수록 낮아짐). 무승부를 가장 높게 예측하는 경우는 거의 없어 무승부 경기는 대부분 "틀림"으로 셉니다.</p>
    <p><b>보정 상태</b> — 홈(또는 A)팀 승리 확률을 구간으로 나눠 실제 승리 비율과 비교:</p>
    <div class="tablewrap"><table><caption class="sr-only">${'예측 구간별 실제 비율(보정표)'}</caption><thead><tr><th scope="col">예측 구간</th><th class="num" scope="col">경기</th><th class="num" scope="col">평균 예측</th><th class="num" scope="col">실제</th></tr></thead><tbody>${cal}</tbody></table></div>
    <p class="small">한계: 선수 구성·부상·감독 교체·대회 동기 등은 모릅니다. 경기 수가 적은 팀은 Elo 가 불안정합니다. 확률은 참고용입니다.</p>`;
}

let flashTimer;
function flash(msg, id = 'copyMsg') { const e = $(id); e.textContent = msg; clearTimeout(flashTimer); flashTimer = setTimeout(() => { e.textContent = ''; }, 4000); }
async function copy(text, okMsg, msgId) {
  try { await navigator.clipboard.writeText(text); flash(okMsg, msgId); }
  catch { window.prompt('복사할 수 없어 아래 내용을 직접 복사하세요:', text); }
}

// ---------- 팀 프로필 ----------
async function renderTeam() {
  const T = ids.team, t = D.teams[T], { elo, matches } = D;
  $('inT').value = t.ko;
  const rec = teamRecord(matches, T);
  const comp = teamRecord(matches, T, { kind: 'competitive' });
  const r = rankOf(D.activeRank, T);
  $('teamStats').innerHTML = `<h2>${esc(t.ko)}${t.ko !== t.en ? ` <small>${esc(t.en)}</small>` : ''}${t.c ? ` <small class="conf">${esc(CONFS[t.c])}</small>` : ''}</h2>
    <div><span>현재 Elo</span><b>${Math.round(elo.rating[T])}</b><span>${r ? `활동 팀 중 ${r}위 / ${D.activeRank.length}${confTxt(T)}` : '순위 제외(최근 2년 경기 없음 또는 30경기 미만)'}</span>${t.c ? `<button class="linkbtn small" type="button" data-conf="${t.c}">${esc(CONFS[t.c].split(' ')[1])} 순위표 보기 →</button>` : ''}</div>
    <div><span>역대 전적</span><b>${nf.format(rec.n)}경기</b><span>${rec.w}승 ${rec.d}무 ${rec.l}패 · 승률 ${rec.n ? pct(rec.w / rec.n) : '—'}</span></div>
    <div><span>공식 경기(친선 제외)</span><b>${nf.format(comp.n)}경기</b><span>${comp.w}승 ${comp.d}무 ${comp.l}패</span></div>
    <div><span>득실</span><b>${nf.format(rec.gf)}:${nf.format(rec.ga)}</b><span>경기당 ${(rec.gf / Math.max(1, rec.n)).toFixed(2)}골</span></div>
    <div><span>기록 기간</span><b>${t.first.slice(0, 4)}–${t.last.slice(0, 4)}</b><span>마지막 경기 ${t.last}</span></div>`;

  const pts = eloHistory(matches, elo, T).map(([d, v]) => [yearFrac(d), v]);
  const last = yearFrac(D.meta.last);
  const ch = lineChart($('teamChart'), [{ name: t.ko, color: '#0b6e4f', points: pts }],
    { from: Math.floor(pts[0][0]), to: Math.max(last, pts[pts.length - 1][0]), readout: $('teamReadout'), label: `${t.ko}의 Elo 추이` });
  ch?.show(+t.last.slice(0, 4));

  const recent = rec.list.slice(0, 10);
  $('recent').innerHTML = `<p class="form" aria-label="최근 10경기 결과(최신이 왼쪽)">${recent.map((p) => `<span class="res ${p.res}">${RES_KO[p.res]}</span>`).join('')}</p>
    <table><caption class="sr-only">${`${esc(t.ko)} 최근 10경기`}</caption><thead><tr><th scope="col">날짜</th><th scope="col">상대</th><th scope="col">점수</th><th scope="col">대회</th></tr></thead><tbody>${recent.map((p) =>
      `<tr><td>${p.m.date}</td><td><button class="linkbtn" type="button" data-opp="${p.opp}" title="${esc(t.ko)}와(과) ${esc(tName(p.opp))} 맞대결 보기">${esc(tName(p.opp))}</button> <span class="small">${{ H: '홈', A: '원정', N: '중립' }[p.venue]}</span></td>`
      + `<td><span class="res ${p.res}">${RES_KO[p.res]}</span> ${p.gf}:${p.ga}${p.so ? ` <span class="small">(승부차기 ${p.so === 'W' ? '승' : '패'})</span>` : ''}</td><td>${esc(tourKo(p.m.t))}</td></tr>`).join('')}</tbody></table>`;

  renderTours(T);
  renderOpps(T);

  const sc = $('scorers');
  if (!scorers) {
    sc.innerHTML = '<p class="small">불러오는 중…</p>';
    try { scorers = await getJSON('scorers.json'); } catch { sc.innerHTML = '<p class="empty">득점자 자료를 불러오지 못했습니다.</p>'; return; }
    if (ids.team !== T) return;
  }
  const s = scorers[T];
  if (!s || !s.top.length) { sc.innerHTML = '<p class="empty">이 팀은 득점자 기록이 없습니다.</p>'; return; }
  sc.innerHTML = `<p class="small">득점 기록이 있는 경기 기준(주로 월드컵·대륙 선수권·예선, 친선 대부분 없음) — 이 팀 전체 ${nf.format(s.cov[1])}골 중 ${nf.format(s.cov[0])}골(${pct(s.cov[0] / Math.max(1, s.cov[1]))})만 기록됨. 자책골 제외.</p>
    <div class="tablewrap"><table><caption class="sr-only">${esc(tName(T))} 최다 득점자</caption><thead><tr><th class="num" scope="col">#</th><th scope="col">선수</th><th class="num" scope="col">골</th><th class="num" scope="col">PK</th><th scope="col">기간</th></tr></thead><tbody>${s.top.map((x, k) =>
      `<tr><td class="num">${k + 1}</td><td>${esc(x[0])}</td><td class="num">${x[1]}</td><td class="num">${x[2]}</td><td>${x[3]}${x[4] !== x[3] ? '–' + x[4] : ''}</td></tr>`).join('')}</tbody></table></div>`;
}

function renderOpps(T) {
  const rows = opponentSummary(D.matches, T);
  const tough = toughestOpponent(rows, 10);
  const btn = (o) => `<button class="linkbtn" type="button" data-opp="${o}" title="${esc(tName(T))}와(과) ${esc(tName(o))} 맞대결 보기">${esc(tName(o))}</button>`;
  $('tough').innerHTML = tough
    ? `10경기 이상 만난 상대 중 가장 어려웠던 상대: ${btn(tough.opp)} — ${tough.n}경기 ${tough.w}승 ${tough.d}무 ${tough.l}패(승점률 ${pct(tough.rate)}, 승 1·무 0.5로 계산). 상대 이름을 누르면 맞대결로 갑니다.`
    : '상대 이름을 누르면 맞대결로 갑니다.';
  $('opps').innerHTML = rows.length ? `<table><caption class="sr-only">${esc(tName(T))} 상대별 전적(경기 많은 순 10팀)</caption><thead><tr><th scope="col">상대</th><th class="num" scope="col">경기</th><th class="num" scope="col">승</th><th class="num" scope="col">무</th><th class="num" scope="col">패</th><th class="num" scope="col">득실</th><th scope="col">마지막</th></tr></thead><tbody>${rows.slice(0, 10).map((r) =>
    `<tr><td>${btn(r.opp)}</td><td class="num">${r.n}</td><td class="num">${r.w}</td><td class="num">${r.d}</td><td class="num">${r.l}</td><td class="num">${r.gf}:${r.ga}</td><td>${r.last}</td></tr>`).join('')}</tbody></table>`
    : '<p class="empty">경기 기록이 없습니다.</p>';
}

function renderTours(T) {
  const rows = tournamentRecord(D.matches, T, D.majorTours);
  const el = $('tours');
  if (!rows.length) { el.innerHTML = `<p class="empty">${esc(tName(T))}은(는) 월드컵·대륙 선수권 본선이나 월드컵 예선 경기 기록이 없습니다.</p>`; return; }
  el.innerHTML = `<table><caption class="sr-only">${`${esc(tName(T))} 주요 대회 성적`}</caption><thead><tr><th scope="col">대회</th><th class="num" scope="col">출전</th><th scope="col">기간</th><th class="num" scope="col">경기</th><th class="num" scope="col">승</th><th class="num" scope="col">무</th><th class="num" scope="col">패</th><th class="num" scope="col">득실</th><th class="num" scope="col">승률</th></tr></thead><tbody>${rows.map((r) =>
    `<tr><th scope="row">${esc(tourKo(r.t))}</th><td class="num">${r.editions}회</td><td>${r.firstYear}${r.lastYear !== r.firstYear ? '–' + r.lastYear : ''}</td><td class="num">${r.n}</td><td class="num">${r.w}</td><td class="num">${r.d}${r.soW + r.soL ? `<br><span class="small nowrap">승부차기 ${r.soW}승 ${r.soL}패</span>` : ''}</td><td class="num">${r.l}</td><td class="num">${r.gf}:${r.ga}</td><td class="num">${pct(r.w / r.n)}</td></tr>`).join('')}</tbody></table>`;
}

function setupTeam() {
  setupCombo($('inT'), $('lbT'), 'team', $('teamMsg'));
  $('btnTeamShare').addEventListener('click', () => copy(location.href.split('#')[0] + stateToHash(st), '공유 주소를 복사했습니다.', 'teamCopyMsg'));
  $('btnTeamCopy').addEventListener('click', () => {
    const T = ids.team, rec = teamRecord(D.matches, T);
    const tough = toughestOpponent(opponentSummary(D.matches, T), 10);
    const tours = tournamentRecord(D.matches, T, D.majorTours);
    const wc = tours.find((r) => D.meta.tournaments[r.t][0] === 'FIFA World Cup');
    copy(teamSummaryText(tName(T), {
      rating: D.elo.rating[T], rank: rankOf(D.activeRank, T), rankN: D.activeRank.length, confRank: confRank(D.activeRank, D.teams, T), rec, form: recentForm(rec.list, 10),
      tough, toughName: tough ? tName(tough.opp) : '', topTour: wc ? [tourKo(wc.t), wc] : null, asOf: D.meta.last,
    }), '팀 요약 문구를 복사했습니다.', 'teamCopyMsg');
  });
  // 연맹 순위표로: 같은 활동·경기 수 조건에 연맹 필터만 바꿔 Elo 순위 탭으로
  $('teamStats').addEventListener('click', (e) => {
    const c = e.target.closest('button[data-conf]');
    if (!c) return;
    st.rconf = c.dataset.conf; st.rmin = DEFAULT_STATE.rmin; st.ractive = DEFAULT_STATE.ractive;
    $('rq').value = '';
    showTab('rank'); window.scrollTo(0, 0); $('rconf').focus();
  });
  // 최근 10경기·상대별 전적·가장 어려운 상대의 상대 이름 → 그 상대와의 맞대결
  $('panel-team').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-opp]');
    if (!b) return;
    ids.a = ids.team; st.a = D.teams[ids.a].en;
    ids.b = +b.dataset.opp; st.b = D.teams[ids.b].en;
    st.kind = 'all'; st.from = 0;
    showTab('h2h');
    window.scrollTo(0, 0);
  });
}

// ---------- Elo 순위 ----------
let sortKey = 'rank', sortDir = 1;
let rankView = [];
function renderRank() {
  $('rmin').value = st.rmin; $('ractive').value = String(st.ractive); $('rconf').value = st.rconf;
  const rows = ranking(D.elo, D.teams, { minMatches: st.rmin, activeSince: yearsBefore(D.meta.last, st.ractive), conf: st.rconf });
  const cf = st.rconf;
  const q = $('rq').value.trim();
  const hit = q ? new Set(searchTeams(D.teams, q, 400)) : null;
  let view = hit ? rows.filter((r) => hit.has(r.team)) : rows;
  const val = { rank: (r) => r.rank, wrank: (r) => r.wrank, team: (r) => tName(r.team), rating: (r) => r.rating, played: (r) => r.played, last: (r) => r.last };
  const f = val[sortKey];
  view = view.slice().sort((x, y) => { const a = f(x), b = f(y); return (a < b ? -1 : a > b ? 1 : 0) * sortDir || x.rank - y.rank; });
  $('rankInfo').textContent = `조건에 맞는 ${cf ? CONFS[cf] + ' ' : ''}${rows.length}팀${q ? ` 중 "${q}" 검색 결과 ${view.length}팀` : ''} · ${D.meta.last} 기준. 팀 이름을 누르면 프로필로 갑니다.`;
  const th = (k, label, num) => `<th scope="col"${num ? ' class="num"' : ''} aria-sort="${sortKey === k ? (sortDir > 0 ? 'ascending' : 'descending') : 'none'}"><button type="button" data-sort="${k}">${label}</button></th>`;
  rankView = view;
  $('btnRankCsv').disabled = !view.length;
  const me = D.byEn.get('South Korea');
  $('rankWrap').innerHTML = !view.length ? '<p class="empty">조건에 맞는 팀이 없습니다. 최소 경기 수를 낮추거나 검색어를 지워 보세요.</p>'
    : `<table><caption class="sr-only">${cf ? esc(CONFS[cf]) + ' ' : ''}Elo 순위표</caption><thead><tr>${th('rank', cf ? '연맹 순위' : '순위', true)}${cf ? th('wrank', '전체', true) : ''}${th('team', '팀')}${th('rating', 'Elo', true)}${th('played', '경기', true)}${th('last', '마지막 경기')}</tr></thead><tbody>${view.map((r) =>
      `<tr${r.team === me ? ' class="me"' : ''}><td class="num">${r.rank}</td>${cf ? `<td class="num">${r.wrank}</td>` : ''}<td><button class="linkbtn" type="button" data-team="${r.team}">${esc(tName(r.team))}</button></td><td class="num">${Math.round(r.rating)}</td><td class="num">${nf.format(r.played)}</td><td>${r.last}</td></tr>`).join('')}</tbody></table>`;
}

function setupRank() {
  $('rmin').addEventListener('change', () => {
    const v = +$('rmin').value;
    st.rmin = Number.isInteger(v) && v >= 0 && v <= 1000 ? v : DEFAULT_STATE.rmin;
    render(); pushState();
  });
  $('ractive').addEventListener('change', () => { st.ractive = +$('ractive').value; render(); pushState(); });
  $('rconf').addEventListener('change', () => { st.rconf = $('rconf').value; if (sortKey === 'wrank') sortKey = 'rank'; render(); pushState(); });
  $('rq').addEventListener('input', renderRank);
  $('btnRankCsv').addEventListener('click', () => download(rankingCSV(rankView, D.teams), `elo_ranking_${st.rconf ? st.rconf + '_' : ''}${D.meta.last}.csv`));
  $('rankWrap').addEventListener('click', (e) => {
    const s = e.target.closest('button[data-sort]');
    if (s) {
      const k = s.dataset.sort;
      if (sortKey === k) sortDir = -sortDir; else { sortKey = k; sortDir = k === 'rating' || k === 'played' || k === 'last' ? -1 : 1; }
      renderRank();
      document.querySelector(`#rankWrap button[data-sort="${k}"]`)?.focus();
      return;
    }
    const t = e.target.closest('button[data-team]');
    if (t) { ids.team = +t.dataset.team; st.team = D.teams[ids.team].en; showTab('team'); window.scrollTo(0, 0); }
  });
}

// ---------- 조 예측 ----------
function renderGroup() {
  const T = GKEYS.map((k) => ids[k]);
  GKEYS.forEach((k, n) => { $('inG' + n).value = tName(ids[k]); });
  const host = $('ghost');
  host.innerHTML = '<option value="-1">없음(모두 중립)</option>' + T.map((t, n) => `<option value="${n}">${esc(tName(t))}</option>`).join('');
  host.value = String(st.host);
  const g = groupForecast(T.map((t) => D.elo.rating[t]), D.model.params, { host: st.host });
  const order = [0, 1, 2, 3].sort((x, y) => g.teams[y].xPts - g.teams[x].xPts || g.teams[y].top2 - g.teams[x].top2);
  const bar = (x) => `<span class="bar-cell"><i style="width:${Math.round(x * 60)}px" aria-hidden="true"></i>${pct(x)}</span>`;
  $('gTable').innerHTML = `<table><caption class="sr-only">조 예상 순위(기대 승점 순)</caption><thead><tr><th scope="col">팀</th><th scope="col" class="num">Elo</th><th scope="col" class="num">기대 승점</th><th scope="col">1위</th><th scope="col">2위 안</th></tr></thead><tbody>${order.map((n) => {
    const t = T[n], r = g.teams[n];
    return `<tr${t === D.byEn.get('South Korea') ? ' class="me"' : ''}><td><button class="linkbtn" type="button" data-team="${t}">${esc(tName(t))}</button>${st.host === n ? ' <small>(개최국)</small>' : ''}</td><td class="num">${Math.round(D.elo.rating[t])}</td><td class="num">${r.xPts.toFixed(1)}</td><td>${bar(r.first)}</td><td>${bar(r.top2)}</td></tr>`;
  }).join('')}</tbody></table>`;
  $('gPairs').innerHTML = `<table><caption class="sr-only">조 경기별 승/무/패 확률</caption><thead><tr><th scope="col">경기</th><th scope="col" class="num">앞 팀 승</th><th scope="col" class="num">무</th><th scope="col" class="num">뒤 팀 승</th></tr></thead><tbody>${g.pairs.map((p) =>
    `<tr><td><button class="linkbtn" type="button" data-h2h="${T[p.i]},${T[p.j]}">${esc(tName(T[p.i]))} vs ${esc(tName(T[p.j]))}</button></td><td class="num">${pct(p.win)}</td><td class="num">${pct(p.draw)}</td><td class="num">${pct(p.loss)}</td></tr>`).join('')}</tbody></table>`;
  $('gNote').textContent = `기대 승점은 경기별 확률로 바로 계산하고, 1위·2위 안 확률은 경기 결과(승/무/패)의 모든 조합 ${nf.format(g.outcomes)}가지를 빠짐없이 세어 계산합니다. 점수는 다루지 않아 승점이 같으면 같은 확률로 순위를 나눕니다(실제 대회의 득실차·맞대결 규정은 반영하지 않음). 각 경기 확률 모델의 2018년 이후 검증 정답률은 약 ${Math.round(D.model.test.accuracy * 100)}%입니다. 팀 이름을 누르면 팀 프로필, 경기 이름을 누르면 그 경기의 맞대결 탭으로 갑니다.`;
  $('sr').textContent = `조 예측: ${order.map((n) => `${tName(T[n])} 기대 승점 ${g.teams[n].xPts.toFixed(1)}, 2위 안 ${pct(g.teams[n].top2)}`).join('; ')}`;
}

function setupGroup() {
  GKEYS.forEach((k, n) => setupCombo($('inG' + n), $('lbG' + n), k, $('groupMsg')));
  $('ghost').addEventListener('change', () => { st.host = +$('ghost').value; render(); pushState(); });
  $('btnGroupShare').addEventListener('click', () => copy(location.href.split('#')[0] + stateToHash(st), '공유 주소를 복사했습니다.', 'groupCopyMsg'));
  $('panel-group').addEventListener('click', (e) => {
    const t = e.target.closest('button[data-team]');
    if (t) { ids.team = +t.dataset.team; st.team = D.teams[ids.team].en; showTab('team'); window.scrollTo(0, 0); return; }
    const h = e.target.closest('button[data-h2h]');
    if (h) {
      const [A, B] = h.dataset.h2h.split(',').map(Number);
      ids.a = A; ids.b = B; st.a = D.teams[A].en; st.b = D.teams[B].en;
      st.venue = st.host >= 0 && ids[GKEYS[st.host]] === A ? 'A' : st.host >= 0 && ids[GKEYS[st.host]] === B ? 'B' : 'N';
      showTab('h2h'); window.scrollTo(0, 0);
    }
  });
}

// ---------- 시작 ----------
function render() {
  if (st.tab === 'h2h') renderH2H();
  else if (st.tab === 'team') renderTeam();
  else if (st.tab === 'group') renderGroup();
  else renderRank();
}

// 화면 안 바로 가기: 해시는 상태 주소로 쓰이므로 a href 대신 스크롤·초점 이동
function setupJumps() {
  const smooth = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const go = (el) => {
    if (!el) return;
    el.setAttribute('tabindex', '-1');
    el.scrollIntoView({ behavior: smooth() ? 'smooth' : 'auto', block: 'start' });
    el.focus({ preventScroll: true });
  };
  document.querySelectorAll('[data-jump]').forEach((b) => b.addEventListener('click', () => go($(b.dataset.jump))));
  const top = $('toTop');
  const onScroll = () => { top.hidden = window.scrollY < 900; };
  window.addEventListener('scroll', onScroll, { passive: true });
  top.addEventListener('click', () => {
    const panel = $('panel-' + st.tab);
    const input = panel && panel.querySelector('input');
    window.scrollTo({ top: 0, behavior: smooth() ? 'smooth' : 'auto' });
    if (input) input.focus({ preventScroll: true });
  });
  onScroll();
}

function init() {
  applyHash();
  setupJumps();
  setupTabs(); setupH2H(); setupTeam(); setupRank(); setupGroup();
  showTab(st.tab);
  window.addEventListener('hashchange', () => { applyHash(); showTab(st.tab); });
}

load();
