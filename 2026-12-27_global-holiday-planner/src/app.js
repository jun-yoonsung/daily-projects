// 화면 — 세계 공휴일·영업일 플래너
import {
  MAX_COUNTRIES, WEEKDAY_KO, DEFAULT_COUNTRIES, addDays, weekdayOf, todayISO, makeCountry,
  combinedDay, reasonText, holidayLabel, commonWorkdays, groupByWeek, longestRuns, commonCSV, josa, addBusinessDays, businessDaysBetween, monthGrid, shiftMonth,
  holidaysOfYear, upcomingHolidays, holidaysCSV, holidaysICS, singleEventICS, searchCountries, canAdd, encodeState, decodeState,
} from './core.js';

const $ = (id) => document.getElementById(id);
const STORE_KEY = 'ghp:countries';

const app = {
  index: null,          // data/index.json
  info: new Map(),      // code → 목록 항목
  cache: new Map(),     // code → 나라 객체
  bounds: null,         // { min, max }
  today: todayISO(),
  st: {},               // 화면 상태(공유 주소와 같음)
  selDay: null,
};

// ---------- 공용 ----------
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
function fmtDate(iso, withYear = true) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${withYear ? `${y}년 ` : ''}${m}월 ${d}일 (${WEEKDAY_KO[weekdayOf(iso)]})`;
}
function shortDate(iso) {
  const [, m, d] = iso.split('-').map(Number);
  return `${m}/${d}(${WEEKDAY_KO[weekdayOf(iso)]})`;
}
function weekendText(days) {
  return [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => WEEKDAY_KO[d]).join('·');
}
function colorIndex(code) {
  return app.st.countries.indexOf(code);
}
function announce(text) {
  $('sr-live').textContent = '';
  setTimeout(() => { $('sr-live').textContent = text; }, 30);
}
let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 3500);
}
function clampISO(iso) {
  if (iso < app.bounds.min) return app.bounds.min;
  if (iso > app.bounds.max) return app.bounds.max;
  return iso;
}
function selectedCountries() {
  return app.st.countries.map((c) => app.cache.get(c)).filter(Boolean);
}
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.append(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    return ok;
  }
}

// ---------- 상태 · 주소 ----------
function syncURL() {
  const q = encodeState(app.st);
  history.replaceState(null, '', q ? `?${q}` : location.pathname);
  try { localStorage.setItem(STORE_KEY, app.st.countries.join(',')); } catch { /* 저장 불가 환경은 무시 */ }
}

function initialState() {
  const known = new Set(app.index.countries.map((c) => c.code));
  const fromURL = decodeState(location.search, known);
  let countries = fromURL.countries;
  if (!countries || !countries.length) {
    try {
      const saved = (localStorage.getItem(STORE_KEY) || '').split(',').filter((c) => known.has(c));
      if (saved.length) countries = saved.slice(0, MAX_COUNTRIES);
    } catch { /* 무시 */ }
  }
  if (!countries || !countries.length) countries = DEFAULT_COUNTRIES.slice();
  const today = clampISO(app.today);
  return {
    countries,
    tab: fromURL.tab || 'cal',
    m: fromURL.m && `${fromURL.m}-01` >= app.bounds.min && `${fromURL.m}-01` <= app.bounds.max ? fromURL.m : today.slice(0, 7),
    s: fromURL.s, e: fromURL.e, bs: fromURL.bs, n: fromURL.n, base: fromURL.base, ba: fromURL.ba, bb: fromURL.bb,
    lc: fromURL.lc, ly: fromURL.ly,
  };
}

// ---------- 데이터 ----------
async function fetchJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} (${r.status})`);
  return r.json();
}

async function ensureCountry(code) {
  if (app.cache.has(code)) return app.cache.get(code);
  const json = await fetchJSON(`data/c/${code}.json`);
  const c = makeCountry(json, app.info.get(code));
  app.cache.set(code, c);
  return c;
}

async function start() {
  const ls = $('load-state');
  ls.className = 'load-state';
  ls.textContent = '데이터를 불러오는 중…';
  try {
    app.index = await fetchJSON('data/index.json');
    for (const c of app.index.countries) app.info.set(c.code, c);
    const [y0, y1] = app.index.meta.years;
    app.bounds = { min: `${y0}-01-01`, max: `${y1}-12-31` };
    $('data-version').textContent = app.index.meta.version;
    $('data-built').textContent = app.index.meta.built;
    $('country-count').textContent = app.index.meta.countries;
    app.st = initialState();
    await Promise.all(app.st.countries.map(ensureCountry));
  } catch (err) {
    ls.className = 'load-state error';
    ls.innerHTML = `데이터를 불러오지 못했습니다(${esc(err.message)}). 인터넷 연결을 확인한 뒤 <button type="button" id="retry">다시 시도</button>`;
    $('retry').addEventListener('click', start);
    return;
  }
  ls.hidden = true;
  $('picker').hidden = false;
  $('tabbar').hidden = false;
  if (!app.wired) { wire(); app.wired = true; }
  fillDefaults();
  renderChips();
  showTab(app.st.tab, false);
  syncURL();
}

function fillDefaults() {
  const t = clampISO(app.today);
  const st = app.st;
  $('c-start').value = st.s || t;
  $('c-end').value = st.e || clampISO(addDays(t, 13));
  $('b-start').value = st.bs || t;
  $('b-n').value = st.n ?? 10;
  $('w-start').value = st.ba || `${t.slice(0, 7)}-01`;
  $('w-end').value = st.bb || clampISO(addDays(shiftMonth(t.slice(0, 7), 1) + '-01', -1));
  for (const id of ['c-start', 'c-end', 'b-start', 'w-start', 'w-end']) {
    $(id).min = app.bounds.min; $(id).max = app.bounds.max;
  }
}

// ---------- 나라 고르기 ----------
let suggestions = [];
let active = -1;

function renderSuggest() {
  const ul = $('country-list');
  const input = $('country-input');
  if (!suggestions.length) {
    ul.hidden = true; ul.innerHTML = '';
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    return;
  }
  ul.innerHTML = suggestions.map((c, i) => {
    const wk = weekendText(c.weekend);
    const added = app.st.countries.includes(c.code) ? ' · 추가됨' : '';
    return `<li role="option" id="opt-${c.code}" data-code="${c.code}" aria-selected="${i === active}">
      <strong>${esc(c.ko)}</strong> <span class="sub">${esc(c.en)} (${c.code}) · 주말 ${wk}${added}</span></li>`;
  }).join('');
  ul.hidden = false;
  input.setAttribute('aria-expanded', 'true');
  if (active >= 0) input.setAttribute('aria-activedescendant', `opt-${suggestions[active].code}`);
  else input.removeAttribute('aria-activedescendant');
}

function onCountryInput() {
  const q = $('country-input').value;
  suggestions = searchCountries(app.index.countries, q);
  active = suggestions.length ? 0 : -1;
  const msg = $('country-msg');
  msg.className = 'msg';
  if (q.trim() && !suggestions.length) {
    msg.textContent = '찾는 나라가 없습니다. 다른 이름이나 영어·코드(예: DE)로 찾아 보세요.';
    msg.className = 'msg warn';
  } else msg.textContent = q.trim() ? `후보 ${suggestions.length}개` : '';
  renderSuggest();
}

async function addCountry(code) {
  const check = canAdd(app.st.countries, code);
  const msg = $('country-msg');
  suggestions = []; active = -1; renderSuggest();
  if (!check.ok) {
    msg.textContent = check.message; msg.className = 'msg warn';
    return;
  }
  const info = app.info.get(code);
  app.st.countries.push(code);
  $('country-input').value = '';
  renderChips(code);
  try {
    await ensureCountry(code);
  } catch (err) {
    app.st.countries = app.st.countries.filter((c) => c !== code);
    msg.textContent = `${info.ko} 자료를 불러오지 못했습니다. 다시 시도하세요.`; msg.className = 'msg warn';
    renderChips();
    return;
  }
  msg.textContent = `${josa(info.ko, '을', '를')} 추가했습니다.`; msg.className = 'msg';
  announce(`${info.ko} 추가. 고른 나라 ${app.st.countries.length}개.`);
  renderChips();
  refresh();
}

function removeCountry(code) {
  if (app.st.countries.length <= 1) {
    $('country-msg').textContent = '나라는 하나 이상 있어야 합니다.'; $('country-msg').className = 'msg warn';
    return;
  }
  const info = app.info.get(code);
  app.st.countries = app.st.countries.filter((c) => c !== code);
  if (app.st.base === code) app.st.base = undefined;
  if (app.st.lc === code) app.st.lc = undefined;
  $('country-msg').textContent = `${josa(info.ko, '을', '를')} 뺐습니다.`; $('country-msg').className = 'msg';
  renderChips();
  refresh();
  $('country-input').focus();
}

function renderChips(loadingCode) {
  $('chips').innerHTML = app.st.countries.map((code, i) => {
    const info = app.info.get(code);
    const wk = weekendText(info.weekend);
    const odd = wk !== '토·일' ? `<span class="wk">주말 ${wk}</span>` : '';
    const loading = code === loadingCode ? ' loading' : '';
    return `<li class="chip k${i}${loading}"><span class="dot" aria-hidden="true"></span><span class="name">${esc(info.ko)}</span><span class="code">${code}</span>${odd}${loading ? '<span class="wk">불러오는 중…</span>' : ''}
      <button type="button" data-remove="${code}" aria-label="${esc(info.ko)} 빼기">×</button></li>`;
  }).join('');
  // 기준·목록 나라 선택 상자
  const opts = app.st.countries.map((c) => `<option value="${c}">${esc(app.info.get(c).ko)}</option>`).join('');
  $('b-base').innerHTML = `<option value="all">고른 나라 모두</option>${opts}`;
  $('b-base').value = app.st.base && app.st.countries.includes(app.st.base) ? app.st.base : 'all';
  $('l-country').innerHTML = opts;
  $('l-country').value = app.st.lc && app.st.countries.includes(app.st.lc) ? app.st.lc : app.st.countries[0];
}

// ---------- 탭 ----------
const TABS = ['cal', 'common', 'biz', 'list'];
function showTab(tab, focus = true) {
  app.st.tab = tab;
  for (const t of TABS) {
    const btn = $(`tab-${t}`);
    const on = t === tab;
    btn.setAttribute('aria-selected', String(on));
    btn.tabIndex = on ? 0 : -1;
    $(`panel-${t}`).hidden = !on;
  }
  if (focus) $(`tab-${tab}`).focus();
  refresh();
}

function refresh() {
  if (!app.index) return;
  const tab = app.st.tab;
  if (tab === 'cal') renderCalendar();
  else if (tab === 'common') runCommon(false);
  else if (tab === 'biz') { runBiz(false); runBetween(false); }
  else if (tab === 'list') renderList();
  syncURL();
}

// ---------- 달력 ----------
function renderCalendar() {
  const countries = selectedCountries();
  const [y, m] = app.st.m.split('-').map(Number);
  $('month-title').textContent = `${y}년 ${m}월`;
  $('prev-month').disabled = `${shiftMonth(app.st.m, -1)}-31` < app.bounds.min;
  $('next-month').disabled = `${shiftMonth(app.st.m, 1)}-01` > app.bounds.max;
  let allCount = 0, days = 0, nodata = 0;
  const rows = monthGrid(y, m).map((week) => `<tr>${week.map((iso) => {
    if (!iso) return '<td></td>';
    days++;
    const d = combinedDay(countries, iso);
    if (d.allWorking) allCount++;
    if (d.nodata.length) nodata++;
    const offAll = d.off.length === countries.length;
    const cls = [d.allWorking ? 'all' : offAll ? 'none' : 'some', iso === app.today ? 'today' : '', iso === app.selDay ? 'sel' : ''].join(' ');
    const tags = d.per.map((p) => {
      const k = colorIndex(p.code);
      if (p.type === 'holiday') return `<span class="k${k}" title="${esc(reasonText(p))}">${p.code}</span>`;
      if (p.type === 'weekend' && !offAll && !isCommonWeekend(countries, iso)) return `<span class="k${k} wkd" title="${esc(p.name)} 주말">${p.code}</span>`;
      if (p.type === 'weekend-work') return `<span class="k${k} wwd" title="${esc(p.name)} 주말 근무일">${p.code}<span class="wwd-t">근무</span></span>`;
      if (p.type === 'nodata') return `<span class="k${k}" title="${esc(p.name)} 자료 없음">${p.code}?</span>`;
      return '';
    }).join('');
    const label = dayAria(d);
    return `<td><button type="button" class="${cls}" data-day="${iso}" aria-label="${esc(label)}" aria-pressed="${iso === app.selDay}">
      <span class="num">${Number(iso.slice(8))}</span>${d.allWorking ? '<span class="all-label" aria-hidden="true"><span class="long">모두 근무</span><span class="short">✓</span></span>' : ''}<span class="tag">${tags}</span></button></td>`;
  }).join('')}</tr>`).join('');
  $('cal-body').innerHTML = rows;
  $('month-summary').innerHTML = `${m}월에 <strong>${countries.length}개 나라가 모두 근무하는 날 ${allCount}일</strong> / ${days}일` +
    (nodata ? ` <span class="msg warn">· 자료 없는 나라가 있는 날 ${nodata}일</span>` : '');
  renderDay();
  renderUpcoming();
}

// 고른 나라 모두의 주말이면(예: 모두 토·일) 칸에 나라별 주말 표시를 생략
function isCommonWeekend(countries, iso) {
  const wd = weekdayOf(iso);
  return countries.every((c) => c.weekend.has(wd));
}

function dayAria(d) {
  const head = fmtDate(d.iso);
  if (d.allWorking) return `${head}, 모두 근무`;
  const off = d.off.map(reasonText);
  const nod = d.nodata.map(reasonText);
  const wwd = d.per.filter((p) => p.type === 'weekend-work').map((p) => `${p.name} 주말 근무일`);
  return `${head}, 쉬는 나라: ${[...off, ...nod, ...wwd].join(', ')}`;
}

function statusLabel(p) {
  switch (p.type) {
    case 'work': return '<span class="status work">근무</span>';
    case 'weekend-work': return '<span class="status work">근무 (주말 근무일)</span>';
    case 'weekend': return '<span class="status off">주말</span>';
    case 'holiday': return `<span class="status off">공휴일${p.weekend ? ' (주말과 겹침)' : ''}</span>`;
    default: return '<span class="status">자료 없음</span>';
  }
}

function holidayHTML(h) {
  const extra = [h.ko && h.ko !== h.en ? h.en : '', h.local !== h.en && h.local !== h.ko ? h.local : ''].filter(Boolean).join(' · ');
  return `${esc(holidayLabel(h))}${h.observed ? '<span class="badge obs">대체 휴일</span>' : ''}${h.estimated ? '<span class="badge">추정 날짜</span>' : ''}${extra ? ` <span class="hint">${esc(extra)}</span>` : ''}`;
}

function renderDay() {
  const iso = app.selDay;
  if (!iso) {
    $('day-title').textContent = '날짜를 누르면 나라별 상태가 여기에 나옵니다';
    $('day-body').innerHTML = '';
    return;
  }
  const d = combinedDay(selectedCountries(), iso);
  $('day-title').textContent = `${fmtDate(iso)} — ${d.allWorking ? '모두 근무' : `${d.off.length}개 나라 쉼`}`;
  $('day-body').innerHTML = `<ul class="day-list">${d.per.map((p) => `<li><span><span class="dot k${colorIndex(p.code)}" aria-hidden="true"></span> ${esc(p.name)}</span>
    <span>${statusLabel(p)}${p.holidays.length ? ` — ${p.holidays.map(holidayHTML).join(', ')}` : ''}</span></li>`).join('')}</ul>`;
}

function renderUpcoming() {
  const today = app.today;
  const list = upcomingHolidays(selectedCountries(), today, 60);
  $('upcoming-range').textContent = `(오늘 ${shortDate(today)}부터 60일)`;
  if (today < app.bounds.min || today > app.bounds.max) {
    $('upcoming').innerHTML = '<li>오늘이 데이터 범위(2024–2030) 밖이라 표시할 수 없습니다.</li>';
    return;
  }
  $('upcoming').innerHTML = list.length
    ? list.map((h) => `<li><strong>${shortDate(h.date)}</strong> <span class="dot k${colorIndex(h.code)}" aria-hidden="true"></span> ${esc(h.name)} — ${holidayHTML(h)}</li>`).join('')
    : '<li>60일 안에 고른 나라의 공휴일이 없습니다.</li>';
}

// ---------- 공통 근무일 ----------
function runCommon(fromUser) {
  const s = $('c-start').value, e = $('c-end').value;
  const out = $('common-result');
  const r = commonWorkdays(selectedCountries(), s, e, app.bounds);
  if (r.error) {
    $('common-msg').textContent = r.message;
    if (fromUser) ($(r.error === 'end' ? 'c-end' : 'c-start')).focus();
    return;
  }
  $('common-msg').textContent = '';
  app.st.s = s; app.st.e = e;
  const names = selectedCountries().map((c) => c.ko).join('·');
  const head = `<p class="big">${josa(names, '이', '가')} 모두 근무하는 날 ${r.working.length}일 <span class="hint">/ ${shortDate(s)} ~ ${shortDate(e)} 전체 ${r.total}일</span></p>`;
  const warn = r.nodataDays ? `<p class="warn-box">자료가 없는 나라가 있는 날 ${r.nodataDays}일은 근무일로 세지 않았습니다.</p>` : '';
  const dayBtn = (iso) => `<li><button type="button" data-goto="${iso}" title="달력에서 보기">${shortDate(iso)}</button></li>`;
  const runs = longestRuns(r.days, 3).filter((x) => x.length >= 2);
  const runsHTML = runs.length
    ? `<div class="runs"><h3>연속으로 모두 일하는 구간 <span class="hint">출장·집중 작업 일정용, 긴 순서</span></h3><ol>${runs.map((x) =>
      `<li><button type="button" data-goto="${x.start}" title="달력에서 보기"><strong>${x.length}일</strong> ${shortDate(x.start)} ~ ${shortDate(x.end)}</button></li>`).join('')}</ol></div>`
    : '';
  // 2주가 넘는 기간은 주 단위로 묶어 보여 준다(앞으로 3개월이면 날짜 버튼 60여 개가 한 덩어리가 되는 문제)
  const weekly = r.total > 14;
  const listHTML = weekly
    ? `<div class="table-scroll"><table class="list weeks" role="table"><caption class="sr-only">주별 모두 근무하는 날</caption>
        <thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">주(월~일)</th><th scope="col" role="columnheader">근무일</th><th scope="col" role="columnheader">모두 근무하는 날</th></tr></thead><tbody role="rowgroup">${
        groupByWeek(r.days).map((w) => `<tr role="row"${w.working.length ? '' : ' class="zero"'}><th scope="row" role="rowheader">${shortDate(w.first)} ~ ${shortDate(w.last)}</th><td role="cell">${w.working.length}/${w.total}일</td><td role="cell">${
          w.working.length ? `<ul class="result-days" aria-label="${shortDate(w.first)} 주 모두 근무하는 날">${w.working.map(dayBtn).join('')}</ul>` : '<span class="hint">없음</span>'}</td></tr>`).join('')}</tbody></table></div>`
    : `<ul class="result-days" aria-label="모두 근무하는 날">${r.working.map((d) => dayBtn(d.iso)).join('')}</ul>`;
  const days = r.working.length
    ? `${runsHTML}${listHTML}<div class="quick"><button type="button" id="copy-common">날짜 목록 복사</button><button type="button" id="csv-common">날짜별 표 CSV 내려받기</button></div>`
    : '<p class="warn-box">이 기간에는 모두 근무하는 날이 없습니다. 기간을 늘리거나 나라를 줄여 보세요.</p>';
  const reasons = r.notWorking.length
    ? `<details${r.notWorking.length <= 12 ? ' open' : ''}><summary>근무일이 아닌 날 ${r.notWorking.length}일과 이유</summary><ul class="reasons">${r.notWorking.map((d) => `<li><strong>${shortDate(d.iso)}</strong> — ${esc([...d.off, ...d.nodata].map(reasonText).join(', '))}</li>`).join('')}</ul></details>`
    : '';
  out.innerHTML = head + warn + days + reasons;
  const copyBtn = $('copy-common');
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      const text = `${names} 모두 근무하는 날 (${s} ~ ${e}, ${r.working.length}일): ${r.working.map((d) => shortDate(d.iso)).join(', ')}\n출처: python-holidays ${app.index.meta.version} (MIT)`;
      toast((await copyText(text)) ? '날짜 목록을 복사했습니다.' : '복사하지 못했습니다. 직접 선택해 복사하세요.');
    });
  }
  const csvBtn = $('csv-common');
  if (csvBtn) {
    const codes = selectedCountries();
    csvBtn.addEventListener('click', () => download(`common_workdays_${codes.map((c) => c.code).join('-')}_${s}_${e}.csv`, commonCSV(r.days, codes), 'text/csv;charset=utf-8'));
  }
  if (fromUser) announce(`모두 근무하는 날 ${r.working.length}일, 전체 ${r.total}일.`);
  syncURL();
}

function quickRange(kind) {
  const t = clampISO(app.today);
  let s, e;
  if (kind === 'week') { s = addDays(t, -weekdayOf(t)); e = addDays(s, 6); }
  else if (kind === 'next2') { s = t; e = addDays(t, 13); }
  else if (kind === 'nextmonth') { s = `${shiftMonth(t.slice(0, 7), 1)}-01`; e = addDays(`${shiftMonth(t.slice(0, 7), 2)}-01`, -1); }
  else { s = t; e = addDays(t, 90); }
  $('c-start').value = clampISO(s); $('c-end').value = clampISO(e);
  runCommon(true);
}

// ---------- 영업일 ----------
function bizCountries() {
  const base = $('b-base').value;
  if (base === 'all') return selectedCountries();
  return [app.cache.get(base)].filter(Boolean);
}
function baseLabel() {
  const base = $('b-base').value;
  return base === 'all' ? `고른 나라 모두(${selectedCountries().map((c) => c.ko).join('·')})` : app.info.get(base).ko;
}

function runBiz(fromUser) {
  const s = $('b-start').value, n = $('b-n').value;
  app.st.base = $('b-base').value === 'all' ? undefined : $('b-base').value;
  const r = addBusinessDays(bizCountries(), s, n, app.bounds);
  if (r.error) {
    $('biz-msg').textContent = r.message;
    if (fromUser) $(r.error === 'n' ? 'b-n' : 'b-start').focus();
    syncURL();
    return;
  }
  $('biz-msg').textContent = '';
  app.st.bs = s; app.st.n = Number(n);
  const skippedHol = r.skipped.filter((d) => d.off.some((p) => p.type === 'holiday'));
  const wwd = [];
  for (let iso = addDays(s, 1); iso <= r.result; iso = addDays(iso, 1)) {
    const d = combinedDay(bizCountries(), iso);
    if (d.per.some((p) => p.type === 'weekend-work')) wwd.push(iso);
  }
  $('biz-result').innerHTML = `<p class="big">결과: ${fmtDate(r.result)}</p>
    <p>${esc(baseLabel())} 기준, ${fmtDate(s)} + ${Number(n)}영업일. 달력으로는 ${r.calendarDays}일 뒤이며, 그사이 쉬는 날 ${r.skipped.length}일(공휴일이 낀 날 ${skippedHol.length}일)을 건너뛰었습니다.${wwd.length ? ` 주말 근무일 ${wwd.map(shortDate).join(', ')}은 영업일로 셌습니다.` : ''}</p>
    ${skippedHol.length ? `<details open><summary>건너뛴 공휴일</summary><ul class="reasons">${skippedHol.map((d) => `<li><strong>${shortDate(d.iso)}</strong> — ${esc(d.off.map(reasonText).join(', '))}</li>`).join('')}</ul></details>` : ''}
    <div class="quick"><button type="button" data-goto="${r.result}">달력에서 보기</button>
    <button type="button" id="biz-ics">캘린더에 추가(ICS)</button><button type="button" id="biz-copy">결과 문장 복사</button></div>`;
  const sentence = `${baseLabel()} 기준 ${s} + ${Number(n)}영업일 = ${r.result} (${WEEKDAY_KO[weekdayOf(r.result)]}). 출처: python-holidays ${app.index.meta.version} (MIT)`;
  $('biz-ics').addEventListener('click', () => {
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    download(`deadline_${r.result}.ics`, singleEventICS(r.result, `${Number(n)}영업일 뒤 (${baseLabel()} 기준)`, sentence, stamp), 'text/calendar;charset=utf-8');
    toast('결과 날짜를 캘린더 파일(ICS)로 내려받았습니다.');
  });
  $('biz-copy').addEventListener('click', async () => {
    toast((await copyText(sentence)) ? '결과 문장을 복사했습니다.' : '복사하지 못했습니다.');
  });
  if (fromUser) announce(`결과 ${fmtDate(r.result)}.`);
  syncURL();
}

function runBetween(fromUser) {
  const a = $('w-start').value, b = $('w-end').value;
  const r = businessDaysBetween(bizCountries(), a, b, app.bounds);
  if (r.error) {
    $('between-msg').textContent = r.message;
    $('between-result').textContent = '';
    if (fromUser) $(r.error === 'end' ? 'w-end' : 'w-start').focus();
    return;
  }
  $('between-msg').textContent = '';
  app.st.ba = a; app.st.bb = b;
  $('between-result').textContent = `${shortDate(r.start)} ~ ${shortDate(r.end)}: 영업일 ${r.count}일 (달력 ${r.total}일, ${baseLabel()} 기준)`;
  if (fromUser) announce($('between-result').textContent);
  syncURL();
}

// ---------- 공휴일 목록 ----------
function renderList() {
  const code = $('l-country').value || app.st.countries[0];
  const c = app.cache.get(code);
  if (!c) return;
  const [y0, y1] = app.index.meta.years;
  const cur = Number($('l-year').value) || app.st.ly || Number(clampISO(app.today).slice(0, 4));
  $('l-year').innerHTML = Array.from({ length: y1 - y0 + 1 }, (_, i) => y0 + i).map((y) => `<option value="${y}">${y}년</option>`).join('');
  $('l-year').value = String(Math.min(Math.max(cur, y0), y1));
  const year = Number($('l-year').value);
  app.st.lc = code === app.st.countries[0] ? undefined : code;
  app.st.ly = year;
  const rows = holidaysOfYear(c, year);
  const outside = year < c.coverage[0] || year > c.coverage[1];
  const wk = weekendText(c.weekend);
  const wwd = [...c.weekendWorkdays].filter((d) => d.startsWith(String(year)));
  let note = `${c.ko}: 공휴일 ${new Set(rows.map((r) => r.date)).size}일, 주말 ${wk}요일.`;
  if (wwd.length) note += ` 주말 근무일 ${wwd.map(shortDate).join(', ')}.`;
  if (outside) note = `${c.ko}는 ${year}년 자료가 없습니다(자료가 있는 연도: ${c.coverage[0]}–${c.coverage[1]}).`;
  else if (!rows.length && code === 'UA') note += ' 계엄령 기간에는 공휴일이 적용되지 않습니다.';
  if (rows.some((r) => r.estimated)) note += ' "추정 날짜"는 달 관측 등으로 확정되므로 실제와 다를 수 있습니다.';
  $('list-note').textContent = note;
  $('list-caption').textContent = `${c.ko} ${year}년 공휴일`;
  $('list-body').innerHTML = rows.length
    ? rows.map((r) => `<tr class="${c.weekend.has(weekdayOf(r.date)) ? 'weekend' : ''}"><td>${r.date}</td><td>${r.weekday}</td>
        <td>${esc(holidayLabel(r))}${r.observed ? '<span class="badge obs">대체 휴일</span>' : ''}${r.estimated ? '<span class="badge">추정 날짜</span>' : ''}</td>
        <td class="sub">${esc(r.en)}${r.local !== r.en ? ` · ${esc(r.local)}` : ''}</td></tr>`).join('')
    : `<tr><td colspan="4">${outside ? '자료 없음' : '이 해에 등록된 공휴일이 없습니다.'}</td></tr>`;
  $('dl-csv').disabled = !rows.length;
  $('dl-ics').disabled = !rows.length;
  syncURL();
}

function listExport(kind) {
  const c = app.cache.get($('l-country').value);
  const year = Number($('l-year').value);
  const rows = holidaysOfYear(c, year);
  if (!rows.length) return;
  if (kind === 'csv') download(`holidays_${c.code}_${year}.csv`, holidaysCSV(c, rows), 'text/csv;charset=utf-8');
  else {
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    download(`holidays_${c.code}_${year}.ics`, holidaysICS(c, rows, stamp), 'text/calendar;charset=utf-8');
  }
  toast(`${c.ko} ${year}년 공휴일 ${rows.length}건을 ${kind === 'csv' ? 'CSV' : 'ICS'}로 내려받았습니다.`);
}

// ---------- 이벤트 ----------
function goToDay(iso) {
  app.st.m = iso.slice(0, 7);
  app.selDay = iso;
  showTab('cal', false);
  const btn = document.querySelector(`[data-day="${iso}"]`);
  if (btn) btn.focus();
}

function wire() {
  const input = $('country-input');
  input.addEventListener('input', onCountryInput);
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowDown' && suggestions.length) { active = (active + 1) % suggestions.length; renderSuggest(); ev.preventDefault(); }
    else if (ev.key === 'ArrowUp' && suggestions.length) { active = (active - 1 + suggestions.length) % suggestions.length; renderSuggest(); ev.preventDefault(); }
    else if (ev.key === 'Enter') {
      ev.preventDefault();
      if (active >= 0 && suggestions[active]) addCountry(suggestions[active].code);
      else if (input.value.trim()) onCountryInput();
    } else if (ev.key === 'Escape') { suggestions = []; renderSuggest(); }
  });
  input.addEventListener('blur', () => setTimeout(() => { suggestions = []; renderSuggest(); }, 150));
  $('country-list').addEventListener('mousedown', (ev) => {
    const li = ev.target.closest('li[data-code]');
    if (li) { ev.preventDefault(); addCountry(li.dataset.code); }
  });
  $('chips').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-remove]');
    if (b) removeCountry(b.dataset.remove);
  });

  const tablist = document.querySelector('[role="tablist"]');
  tablist.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-tab]');
    if (b) showTab(b.dataset.tab, false);
  });
  tablist.addEventListener('keydown', (ev) => {
    const i = TABS.indexOf(app.st.tab);
    if (ev.key === 'ArrowRight') { showTab(TABS[(i + 1) % TABS.length]); ev.preventDefault(); }
    else if (ev.key === 'ArrowLeft') { showTab(TABS[(i + TABS.length - 1) % TABS.length]); ev.preventDefault(); }
    else if (ev.key === 'Home') { showTab(TABS[0]); ev.preventDefault(); }
    else if (ev.key === 'End') { showTab(TABS[TABS.length - 1]); ev.preventDefault(); }
  });

  $('share').addEventListener('click', async () => {
    syncURL();
    toast((await copyText(location.href)) ? '현재 화면의 공유 주소를 복사했습니다.' : `복사하지 못했습니다: ${location.href}`);
  });

  $('prev-month').addEventListener('click', () => { app.st.m = shiftMonth(app.st.m, -1); renderCalendar(); syncURL(); });
  $('next-month').addEventListener('click', () => { app.st.m = shiftMonth(app.st.m, 1); renderCalendar(); syncURL(); });
  $('month-to-common').addEventListener('click', () => {
    const first = `${app.st.m}-01`;
    $('c-start').value = clampISO(first); $('c-end').value = clampISO(addDays(`${shiftMonth(app.st.m, 1)}-01`, -1));
    showTab('common');
    runCommon(true);
  });
  $('this-month').addEventListener('click', () => { app.st.m = clampISO(app.today).slice(0, 7); renderCalendar(); syncURL(); });
  $('cal-body').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-day]');
    if (!b) return;
    app.selDay = b.dataset.day;
    renderCalendar();
    document.querySelector(`[data-day="${app.selDay}"]`)?.focus();
    announce($('day-title').textContent);
  });
  // 달력 화살표 이동
  $('cal-body').addEventListener('keydown', (ev) => {
    const b = ev.target.closest('[data-day]');
    if (!b) return;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[ev.key];
    if (!step) return;
    ev.preventDefault();
    const next = addDays(b.dataset.day, step);
    if (next < app.bounds.min || next > app.bounds.max) return;
    if (next.slice(0, 7) !== app.st.m) { app.st.m = next.slice(0, 7); renderCalendar(); syncURL(); }
    document.querySelector(`[data-day="${next}"]`)?.focus();
  });

  $('common-form').addEventListener('submit', (ev) => { ev.preventDefault(); runCommon(true); });
  document.querySelector('.quick').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-range]');
    if (b) quickRange(b.dataset.range);
  });
  document.addEventListener('click', (ev) => {
    const g = ev.target.closest('[data-goto]');
    if (g) goToDay(g.dataset.goto);
  });

  $('biz-form').addEventListener('submit', (ev) => { ev.preventDefault(); runBiz(true); });
  $('between-form').addEventListener('submit', (ev) => { ev.preventDefault(); runBetween(true); });
  $('b-base').addEventListener('change', () => { runBiz(true); runBetween(false); });

  $('l-country').addEventListener('change', renderList);
  $('l-year').addEventListener('change', renderList);
  $('dl-csv').addEventListener('click', () => listExport('csv'));
  $('dl-ics').addEventListener('click', () => listExport('ics'));
}

start();
