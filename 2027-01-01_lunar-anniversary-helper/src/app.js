// 화면: 데이터 불러오기, 탭, 기념일 양식·카드·다가오는 날, 변환, 달력, 내보내기.
import { createCalendar, LunarError, yearGapja, dayGapja, weekday, dayNumber, isoFromDay, formatLunar } from './lunar.js';
import { KINDS, RULE_TEXT, validateAnniv, upcoming, nextAll, ddayText, lunarLabel, daysBetween, occurrence } from './anniv.js';
import { loadSaved, save, readHash, shareUrl, newId, YEAR_CHOICES } from './state.js';

const $ = (id) => document.getElementById(id);
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) n.append(c.nodeType ? c : String(c));
  return n;
};

const S = {
  cal: null,
  list: [],
  years: 10,
  shared: false, // 공유 주소로 들어온 목록을 보는 중(저장하지 않음)
  editingId: null,
  calMonth: null, // {y, m} 양력
  today: todayIso(),
};

function todayIso() {
  const q = new URLSearchParams(location.search).get('today'); // 화면 확인(테스트)용 고정 날짜
  if (q && !Number.isNaN(dayNumber(q))) return q;
  const d = new Date();
  const p = (v) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function fmtSolar(iso, withYear = true) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${withYear ? `${y}년 ` : ''}${m}월 ${d}일 (${weekday(iso)})`;
}

/* ---------- 알림(토스트) ---------- */
let toastTimer;
function toast(msg, action) {
  const t = $('toast');
  $('toast-msg').textContent = msg;
  const b = $('toast-act');
  b.hidden = !action;
  b.onclick = null;
  if (action) {
    b.textContent = action.label;
    b.onclick = () => { action.run(); t.hidden = true; };
  }
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, action ? 8000 : 3500);
}

/* ---------- 데이터 불러오기 ---------- */
async function load() {
  const st = $('status');
  st.className = 'status';
  st.textContent = '음력 표를 불러오는 중…';
  try {
    const res = await fetch('data/lunar.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    S.cal = createCalendar(await res.json());
  } catch (e) {
    st.className = 'status error';
    st.textContent = '음력 표를 불러오지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요. ';
    st.append(el('button', { type: 'button', onclick: load, text: '다시 시도' }));
    console.warn('데이터 불러오기 실패', e);
    return;
  }
  st.textContent = '';
  start();
}

function start() {
  const saved = loadSaved(safeStorage());
  const fromHash = readHash(location.hash);
  if (fromHash.list && fromHash.list.length) {
    S.list = fromHash.list;
    S.shared = true;
  } else {
    S.list = saved.list;
  }
  S.years = fromHash.years || saved.years;
  $('years').value = String(S.years);
  const [ty, tm] = S.today.split('-').map(Number);
  S.calMonth = { y: ty, m: tm };
  renderToday();
  setupConvertLimits();
  selectTab('anniv', false);
  setFormOpen(false);
  render();
  renderCalendar();
}

function safeStorage() {
  try {
    return window.localStorage;
  } catch {
    return { getItem: () => null, setItem: () => { throw new Error('저장 불가'); } };
  }
}

function renderToday() {
  try {
    const l = S.cal.toLunar(S.today);
    const g = yearGapja(l.year);
    $('today').textContent = `오늘 ${fmtSolar(S.today)} · 음력 ${formatLunar(l)} · ${g.gapja}년(${g.animal}띠)`;
  } catch {
    $('today').textContent = `오늘 ${S.today} (음력 표 범위 밖)`;
  }
}

/* ---------- 탭 ---------- */
const TABS = ['anniv', 'convert', 'cal'];
function selectTab(name, focus = true) {
  for (const t of TABS) {
    const on = t === name;
    const btn = $(`tab-btn-${t}`);
    btn.setAttribute('aria-selected', String(on));
    btn.tabIndex = on ? 0 : -1;
    $(`tab-${t}`).hidden = !on;
    if (on && focus) btn.focus();
  }
}
for (const t of TABS) {
  $(`tab-btn-${t}`).addEventListener('click', () => selectTab(t, false));
  $(`tab-btn-${t}`).addEventListener('keydown', (e) => {
    const i = TABS.indexOf(t);
    let j = null;
    if (e.key === 'ArrowRight') j = (i + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') j = (i + TABS.length - 1) % TABS.length;
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = TABS.length - 1;
    if (j != null) {
      e.preventDefault();
      selectTab(TABS[j]);
    }
  });
}

/* ---------- 기념일 양식 ---------- */
const form = $('add-form');
function readForm() {
  const num = (id) => {
    const v = $(id).value.trim();
    return v === '' ? NaN : Number(v);
  };
  const kind = $('f-kind').value;
  return {
    name: $('f-name').value.trim(), kind, month: num('f-month'), day: num('f-day'),
    leap: $('f-leap').checked, eve: kind === 'memorial' && $('f-eve').checked,
  };
}
function showErrors(err) {
  for (const k of ['name', 'month', 'day']) {
    $(`e-${k}`).textContent = err[k] || '';
    $(`f-${k}`).setAttribute('aria-invalid', err[k] ? 'true' : 'false');
  }
}
function resetForm() {
  form.reset();
  S.editingId = null;
  $('form-title').textContent = '음력 기념일 추가';
  $('f-submit').textContent = '추가';
  $('f-cancel').textContent = '닫기';
  $('eve-wrap').hidden = true;
  showErrors({});
  setFormOpen(!S.list.length);
}
/** 기념일이 있으면 양식을 접어 목록이 바로 보이게 한다(특히 휴대폰). 없으면 늘 펼침. */
function setFormOpen(open) {
  const show = open || !S.list.length;
  form.hidden = !show;
  $('open-form').hidden = show;
  $('open-form').setAttribute('aria-expanded', String(show));
  $('f-cancel').hidden = !(show && (S.editingId || S.list.length));
}
$('open-form').addEventListener('click', () => {
  setFormOpen(true);
  $('f-name').focus();
});
$('f-kind').addEventListener('change', () => { $('eve-wrap').hidden = $('f-kind').value !== 'memorial'; });
$('f-cancel').addEventListener('click', resetForm);
form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!S.cal) return;
  const a = readForm();
  const err = validateAnniv(a);
  showErrors(err);
  if (Object.keys(err).length) {
    $(`f-${Object.keys(err)[0]}`).focus();
    return;
  }
  let msg;
  if (S.editingId) {
    const i = S.list.findIndex((x) => x.id === S.editingId);
    if (i >= 0) S.list[i] = { ...S.list[i], ...a };
    msg = `“${a.name}”을(를) 고쳤어요.`;
  } else {
    if (S.list.length >= 50) {
      toast('기념일은 50개까지 넣을 수 있어요.');
      return;
    }
    S.list.push({ id: newId(), ...a });
    msg = `“${a.name}”을(를) 추가했어요.`;
  }
  const id = S.editingId;
  resetForm();
  persist();
  render();
  renderCalendar();
  toast(msg);
  const card = document.querySelector(`[data-id="${id || S.list.at(-1).id}"]`);
  if (card) card.scrollIntoView({ block: 'nearest' });
});

function persist() {
  if (S.shared) return; // 공유받은 목록은 "내 목록으로 저장"을 눌러야 저장
  if (!save(safeStorage(), S.list, S.years)) toast('이 브라우저에서는 저장할 수 없어요. 공유 주소나 캘린더 내보내기로 보관해 주세요.');
}

$('years').addEventListener('change', () => {
  const n = Number($('years').value);
  S.years = YEAR_CHOICES.includes(n) ? n : 10;
  persist();
  render();
});

$('example-btn').addEventListener('click', () => {
  S.list.push(
    { id: newId(), name: '어머니 생신', kind: 'birthday', month: 3, day: 12, leap: false, eve: false },
    { id: newId(), name: '할아버지 제사', kind: 'memorial', month: 11, day: 30, leap: false, eve: true },
  );
  persist();
  setFormOpen(false);
  render();
  renderCalendar();
  toast('예시 2개를 넣었어요. 고치거나 지워서 내 기념일로 바꿔 보세요.');
});

/* ---------- 공유받은 목록 띠 ---------- */
$('shared-save').addEventListener('click', () => {
  S.shared = false;
  persist();
  history.replaceState(null, '', location.pathname + location.search);
  render();
  toast('공유받은 목록을 내 목록으로 저장했어요.');
});
$('shared-close').addEventListener('click', () => {
  S.editingId = null;
  S.shared = false;
  const saved = loadSaved(safeStorage());
  S.list = saved.list;
  S.years = saved.years;
  $('years').value = String(S.years);
  history.replaceState(null, '', location.pathname + location.search);
  render();
  renderCalendar();
});

/* ---------- 목록 그리기 ---------- */
function render() {
  $('shared-banner').hidden = !S.shared;
  if (!S.list.length) setFormOpen(true);
  else if (!S.editingId) setFormOpen(!form.hidden);
  const has = S.list.length > 0;
  $('empty').hidden = has;
  $('list-area').hidden = !has;
  if (!has) return;

  const up = $('upcoming');
  up.replaceChildren(...nextAll(S.cal, S.list, S.today).map(({ anniv, occ, diff }) => el('li', {},
    el('span', { class: `dday${diff === 0 ? ' today-mark' : ''}`, text: ddayText(diff) }),
    el('span', {},
      el('button', { type: 'button', class: 'up-name linkish', onclick: () => focusCard(anniv.id), 'aria-label': `${anniv.name} 날짜 표로 가기`, text: anniv.name }), ' ',
      el('span', { class: 'up-sub', text: `${fmtSolar(occ.observed)} · ${lunarLabel(anniv)}${occ.observed !== occ.solar ? ' · 전날 저녁' : ''}` })))));
  const total = S.list.reduce((n, a) => n + upcoming(S.cal, a, S.today, S.years).length, 0);
  $('export-hint').textContent = `내보내기에는 기념일 ${S.list.length}개의 앞으로 ${S.years}년, 일정 ${total}개가 들어갑니다(음력 ${S.cal.lastYear}년까지).`;

  $('cards').replaceChildren(...S.list.map(card));
}

function card(a) {
  const occs = upcoming(S.cal, a, S.today, S.years);
  const rows = occs.map((o) => {
    const g = yearGapja(o.lunarYear);
    const wd = weekday(o.observed);
    const notes = o.rules.map((r) => el('span', { class: 'note', text: r === 'lastDay' ? `${RULE_TEXT[r]}(${o.lunar.day}일)` : RULE_TEXT[r] }));
    if (o.observed !== o.solar) notes.push(el('span', { class: 'note', text: `기일 ${o.solar.slice(5).replace('-', '.')} (${weekday(o.solar)})` }));
    if (a.leap && !o.rules.includes('leapToNormal')) notes.push(el('span', { class: 'note', text: '윤달 있는 해' }));
    return el('tr', {},
      el('td', {}, String(o.lunarYear), el('span', { class: 'gz', text: g.gapja })),
      el('td', { class: `nw ${wd === '토' ? 'sat' : wd === '일' ? 'sun' : ''}`, text: `${o.observed.replaceAll('-', '.')} (${wd})` }),
      el('td', { class: 'nw', text: ddayText(daysBetween(S.today, o.observed)) }),
      el('td', {}, notes));
  });
  const dateHead = a.kind === 'memorial' && a.eve ? '지내는 날(전날 저녁)' : '양력 날짜';
  return el('section', { class: 'panel card', 'data-id': a.id, 'aria-label': a.name },
    el('div', { class: 'card-head' },
      el('div', {},
        el('h3', {}, a.name, el('span', { class: 'tag', text: KINDS[a.kind] })),
        el('div', { class: 'card-meta', text: `${lunarLabel(a)}${a.eve ? ' · 전날 저녁에 지냄' : ''}` })),
      el('div', { class: 'card-actions' },
        el('button', { type: 'button', onclick: () => startEdit(a.id), 'aria-label': `${a.name} 수정`, text: '수정' }),
        el('button', { type: 'button', onclick: () => remove(a.id), 'aria-label': `${a.name} 삭제`, text: '삭제' }))),
    occs.length
      ? el('div', { class: 'tbl-wrap' }, el('table', {},
        el('caption', { class: 'skip', text: `${a.name} 앞으로 ${occs.length}년` }),
        el('thead', {}, el('tr', {}, el('th', { text: '음력 해' }), el('th', { text: dateHead }), el('th', { text: '남은 날' }), el('th', { text: '비고' }))),
        el('tbody', {}, rows)))
      : el('p', { class: 'hint', text: `음력 표가 ${S.cal.lastYear}년까지라 더 보여 줄 날짜가 없어요.` }));
}

function focusCard(id) {
  const c = document.querySelector(`.card[data-id="${id}"]`);
  if (!c) return;
  c.tabIndex = -1;
  c.scrollIntoView({ block: 'start' });
  c.focus({ preventScroll: true });
}

function startEdit(id) {
  const a = S.list.find((x) => x.id === id);
  if (!a) return;
  S.editingId = id;
  $('f-name').value = a.name;
  $('f-kind').value = a.kind;
  $('f-month').value = a.month;
  $('f-day').value = a.day;
  $('f-leap').checked = a.leap;
  $('f-eve').checked = a.eve;
  $('eve-wrap').hidden = a.kind !== 'memorial';
  $('form-title').textContent = `“${a.name}” 고치기`;
  $('f-submit').textContent = '고친 내용 저장';
  $('f-cancel').textContent = '수정 취소';
  setFormOpen(true);
  showErrors({});
  form.scrollIntoView({ block: 'start' });
  $('f-name').focus();
}

function remove(id) {
  const i = S.list.findIndex((x) => x.id === id);
  if (i < 0) return;
  const [gone] = S.list.splice(i, 1);
  if (S.editingId === id) resetForm();
  persist();
  render();
  renderCalendar();
  toast(`“${gone.name}”을(를) 지웠어요.`, {
    label: '되돌리기',
    run: () => {
      S.list.splice(Math.min(i, S.list.length), 0, gone);
      persist();
      render();
      renderCalendar();
    },
  });
}

/* ---------- 내보내기 ---------- */
function allItems() {
  const items = [];
  for (const a of S.list) for (const occ of upcoming(S.cal, a, S.today, S.years)) items.push({ anniv: a, occ });
  return items.sort((p, q) => dayNumber(p.occ.observed) - dayNumber(q.occ.observed));
}
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = el('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$('ics-btn').addEventListener('click', async () => {
  const { buildIcs } = await import('./export.js');
  const now = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const items = allItems();
  download('음력-기념일.ics', buildIcs(items, now), 'text/calendar;charset=utf-8');
  toast(`캘린더 파일을 만들었어요(일정 ${items.length}개). 휴대폰·구글 캘린더에서 가져오기로 여세요.`);
});
$('csv-btn').addEventListener('click', async () => {
  const { buildCsv } = await import('./export.js');
  const items = allItems();
  download('음력-기념일.csv', buildCsv(items), 'text/csv;charset=utf-8');
  toast(`CSV 를 만들었어요(${items.length}줄).`);
});
$('share-btn').addEventListener('click', async () => {
  const url = shareUrl(location.origin + location.pathname, S.list, S.years);
  try {
    await navigator.clipboard.writeText(url);
    toast('공유 주소를 복사했어요. 받은 사람이 열면 같은 목록이 보여요.');
  } catch {
    $('export-hint').replaceChildren('아래 주소를 길게 눌러 복사하세요: ', el('input', { value: url, readonly: true, 'aria-label': '공유 주소', onfocus: (e) => e.target.select() }));
  }
});

/* ---------- 날짜 변환 ---------- */
function setupConvertLimits() {
  const d = $('s2l-date');
  d.min = S.cal.minSolar;
  d.max = S.cal.maxSolar;
  $('l2s-y').min = S.cal.firstYear;
  $('l2s-y').max = S.cal.lastYear;
}
function showError(out, msg) {
  out.className = 'result error';
  out.textContent = msg;
}
$('s2l').addEventListener('submit', (e) => {
  e.preventDefault();
  const out = $('s2l-out');
  const v = $('s2l-date').value;
  if (!v) return showError(out, '양력 날짜를 골라 주세요.');
  try {
    const l = S.cal.toLunar(v);
    const g = yearGapja(l.year);
    out.className = 'result';
    out.replaceChildren(
      el('p', { class: 'big', text: `음력 ${formatLunar(l)}${l.leap ? ' (윤달)' : ' (평달)'}` }),
      el('p', { class: 'sub', text: `양력 ${fmtSolar(v)} · ${g.gapja}년(${g.animal}띠) · 일진 ${dayGapja(v)}일 · 이 달은 ${l.monthDays}일까지` }),
      el('div', { class: 'actions' }, el('button', { type: 'button', onclick: () => prefill(l), text: '이 날을 음력 기념일로 추가' })));
  } catch (err) {
    if (!(err instanceof LunarError)) throw err;
    showError(out, err.message);
  }
});
$('l2s').addEventListener('submit', (e) => {
  e.preventDefault();
  const out = $('l2s-out');
  const n = (id) => ($(id).value.trim() === '' ? NaN : Number($(id).value));
  const [y, m, d] = [n('l2s-y'), n('l2s-m'), n('l2s-d')];
  const leap = $('l2s-leap').checked;
  if (![y, m, d].every(Number.isInteger)) return showError(out, '음력 해·월·일을 모두 숫자로 넣어 주세요.');
  try {
    const iso = S.cal.toSolar(y, m, d, leap);
    const diff = daysBetween(S.today, iso);
    out.className = 'result';
    out.replaceChildren(
      el('p', { class: 'big', text: `양력 ${fmtSolar(iso)}` }),
      el('p', { class: 'sub', text: `음력 ${formatLunar({ year: y, month: m, day: d, leap })} · ${yearGapja(y).gapja}년 · 일진 ${dayGapja(iso)}일 · 오늘부터 ${diff === 0 ? '오늘' : diff > 0 ? `${diff}일 뒤` : `${-diff}일 전`}` }),
      el('div', { class: 'actions' }, el('button', { type: 'button', onclick: () => prefill({ month: m, day: d, leap }), text: '이 날을 음력 기념일로 추가' })));
  } catch (err) {
    if (!(err instanceof LunarError)) throw err;
    showError(out, err.message);
  }
});
function prefill(l) {
  resetForm();
  setFormOpen(true);
  $('f-month').value = l.month;
  $('f-day').value = l.day;
  $('f-leap').checked = !!l.leap;
  selectTab('anniv', false);
  form.scrollIntoView({ block: 'start' });
  $('f-name').focus();
  toast('음력 월·일을 채웠어요. 이름을 넣고 추가를 누르세요.');
}

/* ---------- 달력 ---------- */
const FEASTS = { '1-1': '설날', '1-15': '정월대보름', '4-8': '부처님오신날', '5-5': '단오', '8-15': '추석' };
/** 설날·추석의 전날·다음날(연휴)이면 이름, 아니면 null. */
function holidayAround(iso) {
  const n = dayNumber(iso);
  for (const [delta, word] of [[1, '전날'], [-1, '다음날']]) {
    try {
      const l = S.cal.toLunar(isoFromDay(n + delta));
      if (!l.leap && l.day === (l.month === 1 ? 1 : 15) && (l.month === 1 || l.month === 8)) return `${l.month === 1 ? '설날' : '추석'} ${word}`;
    } catch { /* 범위 밖 */ }
  }
  return null;
}

function renderCalendar() {
  if (!S.cal || !S.calMonth) return;
  const { y, m } = S.calMonth;
  $('cal-title').textContent = `${y}년 ${m}월`;
  const first = dayNumber(`${y}-${String(m).padStart(2, '0')}-01`);
  const daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const startDow = new Date(first * 86400000).getUTCDay();
  // 내 기념일: 이 달에 걸칠 수 있는 음력 해(앞뒤 한 해)의 지내는 날
  const mine = new Map();
  for (const a of S.list) {
    for (let ly = y - 1; ly <= y; ly++) {
      const o = occurrence(S.cal, a, ly);
      if (!o) continue;
      const key = o.observed;
      if (!mine.has(key)) mine.set(key, []);
      mine.get(key).push(a.name);
    }
  }
  const cells = ['일', '월', '화', '수', '목', '금', '토'].map((w) => el('div', { class: 'dow', 'aria-hidden': 'true', text: w }));
  for (let i = 0; i < startDow; i++) cells.push(el('div', { class: 'cell blank', 'aria-hidden': 'true' }));
  for (let d = 1; d <= daysIn; d++) {
    const iso = isoFromDay(first + d - 1);
    let l = null;
    try { l = S.cal.toLunar(iso); } catch { /* 범위 밖 */ }
    const evs = [];
    const labels = [];
    if (l) {
      const feast = !l.leap && FEASTS[`${l.month}-${l.day}`];
      const eve = !feast && holidayAround(iso);
      const name = feast || eve;
      if (name) { evs.push(el('span', { class: 'ev h', text: name })); labels.push(name); }
    }
    for (const name of mine.get(iso) || []) { evs.push(el('span', { class: 'ev a', text: name })); labels.push(name); }
    const lunarText = l ? (l.day === 1 ? `${l.leap ? '윤' : ''}${l.month}.1` : String(l.day)) : '';
    const aria = `${m}월 ${d}일 ${weekday(iso)}요일${l ? `, 음력 ${l.leap ? '윤' : ''}${l.month}월 ${l.day}일` : ''}${labels.length ? `, ${labels.join(', ')}` : ''}`;
    cells.push(el('div', { class: `cell${iso === S.today ? ' is-today' : ''}`, role: 'listitem', 'aria-label': aria },
      el('span', { class: 'd', 'aria-hidden': 'true', text: d }),
      el('span', { class: `ld${l && l.day === 1 ? ' first' : ''}`, 'aria-hidden': 'true', text: lunarText }),
      evs));
  }
  $('cal-grid').replaceChildren(...cells);
  $('cal-prev').disabled = y * 12 + m <= 1900 * 12 + 2;
  $('cal-next').disabled = y * 12 + m >= 2050 * 12 + 1;
}
function moveMonth(delta) {
  let { y, m } = S.calMonth;
  m += delta;
  if (m < 1) { m = 12; y--; }
  if (m > 12) { m = 1; y++; }
  S.calMonth = { y, m };
  renderCalendar();
}
$('cal-prev').addEventListener('click', () => moveMonth(-1));
$('cal-next').addEventListener('click', () => moveMonth(1));
$('cal-today').addEventListener('click', () => {
  const [y, m] = S.today.split('-').map(Number);
  S.calMonth = { y, m };
  renderCalendar();
});

window.addEventListener('hashchange', () => {
  const h = readHash(location.hash);
  if (h.list && h.list.length && S.cal) {
    S.list = h.list;
    S.shared = true;
    if (h.years) { S.years = h.years; $('years').value = String(S.years); }
    render();
    renderCalendar();
  }
});

load();
