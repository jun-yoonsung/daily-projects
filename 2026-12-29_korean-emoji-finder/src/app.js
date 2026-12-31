// 화면: 데이터 불러오기, 검색·필터 연결, 격자·상세·모음 칸·최근·즐겨찾기·공유 주소.
import { decode, search, applyTone, formats, scanEmoji, maxVersionOf, removeLastEmoji } from './search.js';
import { versionLabel, versionYear, versionOptions, VERSION_YEARS } from './versions.js';
import { parseHash, toHash, pushRecent, toggleIn, load, save } from './state.js';
import { createDetector, checkAll } from './support.js';
import { buildVocab, suggest, ro } from './suggest.js';

const $ = (id) => document.getElementById(id);
const els = {
  q: $('q'), clearQ: $('clear-q'), groups: $('groups'), ver: $('ver'), tone: $('tone'), share: $('share'),
  personal: $('personal'), status: $('status'), results: $('results'), empty: $('empty'), error: $('error'),
  retry: $('retry'), detail: $('detail'), trayText: $('tray-text'), trayCopy: $('tray-copy'), trayBack: $('tray-back'),
  trayClear: $('tray-clear'), hideUnsup: $('hide-unsup'), trayNote: $('tray-note'), fallback: $('fallback'), fallbackText: $('fallback-text'),
  fallbackClose: $('fallback-close'), toast: $('toast'), controls: document.querySelector('.controls'),
};

let db = null;
const state = { q: '', g: null, v: null, tone: 0, e: null };
let recent = load('recent', []);
let favs = load('favs', []);
let tray = load('tray', '');
let lastItems = [];
let vocab = null; // 빈 결과 제안용 키워드 사전(처음 필요할 때 만든다)
// 기기 지원 판별: 숨기기는 기기마다 다르므로 공유 주소가 아니라 이 브라우저에 저장한다.
let hideUnsup = load('hideUnsup', false) === true;
let detector = null;
const supported = new Map(); // 이모지 문자열 → 이 기기에서 컬러 이모지로 보이는지
let checking = false;
let checkTurn = 0;
let focusIdx = 0;

if (!Array.isArray(recent)) recent = [];
if (!Array.isArray(favs)) favs = [];
if (typeof tray !== 'string') tray = '';

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function fmtNum(n) {
  return n.toLocaleString('ko-KR');
}

// ── 데이터 불러오기 ──
async function boot() {
  els.error.hidden = true;
  els.status.textContent = '이모지 데이터를 불러오는 중…';
  try {
    const res = await fetch('data/emoji.json');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    db = decode(await res.json());
  } catch (err) {
    els.status.textContent = '';
    els.error.hidden = false;
    console.warn('데이터 불러오기 실패', err);
    return;
  }
  setupControls();
  Object.assign(state, parseHash(location.hash, stateOpts()));
  syncControls();
  render();
  renderTray();
  els.q.focus();
  if (hideUnsup) ensureSupport();
}

function stateOpts() {
  return { groupIds: db.groups.map((g) => g.id), versions: VERSION_YEARS.map((x) => x[0]), hexSet: db.byHex };
}

function setupControls() {
  const counts = new Map();
  for (const e of db.list) counts.set(e.group, (counts.get(e.group) || 0) + 1);
  els.groups.innerHTML = [`<button type="button" data-g="" aria-pressed="true">전체 <small>${fmtNum(db.list.length)}</small></button>`]
    .concat(db.groups.map((g) => `<button type="button" data-g="${g.id}" aria-pressed="false">${esc(g.ko)} <small>${fmtNum(counts.get(g.id) || 0)}</small></button>`))
    .join('');
  for (const o of versionOptions()) els.ver.insertAdjacentHTML('beforeend', `<option value="${o.value}">${esc(o.text)}</option>`);
  for (const [k, name] of Object.entries(db.tones)) {
    const hand = applyTone(db.byHex.get('270B'), Number(k)).emoji;
    els.tone.insertAdjacentHTML('beforeend', `<option value="${k}">${esc(name)} ${hand}</option>`);
  }
  for (const el of [els.q, els.ver, els.tone, els.hideUnsup]) el.disabled = false;
}

function syncControls() {
  els.q.value = state.q;
  els.clearQ.hidden = !state.q;
  els.ver.value = state.v == null ? '' : String(state.v);
  els.tone.value = String(state.tone);
  els.hideUnsup.checked = hideUnsup;
  for (const b of els.groups.querySelectorAll('button')) {
    b.setAttribute('aria-pressed', String((b.dataset.g === '' ? null : Number(b.dataset.g)) === state.g));
  }
}

let hashTimer = 0;
function writeHash() {
  clearTimeout(hashTimer);
  hashTimer = setTimeout(() => {
    const h = toHash(state);
    history.replaceState(null, '', h || location.pathname + location.search);
  }, 250);
}

// ── 그리기 ──
function cellHTML(e, i) {
  const t = applyTone(e, state.tone);
  return `<button type="button" class="cell${state.e === e.hex ? ' sel' : ''}" data-i="${i}" tabindex="${i === focusIdx ? 0 : -1}" aria-label="${esc(e.ko)}" title="${esc(e.ko)} — 누르면 복사">${t.emoji}</button>`;
}

function render() {
  const visible = hideUnsup && !checking ? (e) => supported.get(applyTone(e, state.tone).emoji) !== false : null;
  const opts = { group: state.g, maxVersion: state.v, visible };
  let { items, mode, synonyms = [], hidden } = search(db, { query: state.q, ...opts });
  // 결과가 없으면 제안을 계산하고, 자판 변환(rhdiddl → 고양이)이나 어미 떼기(축하해 → 축하)로 결과가 나오면 그것을 바로 보여 준다.
  let sug = { keyboard: null, stem: null, words: [] };
  let alt = null;
  if (!items.length && state.q && mode !== 'emoji') {
    vocab ??= buildVocab(db);
    sug = suggest(vocab, state.q, { hasResults: (q) => search(db, { query: q }).items.length > 0 });
    for (const a of [sug.keyboard, sug.stem]) {
      if (!a) continue;
      const r2 = search(db, { query: a, ...opts });
      if (r2.items.length) { alt = a; ({ items, mode, synonyms = [], hidden } = r2); break; }
    }
  }
  lastItems = items;
  if (focusIdx >= items.length) focusIdx = 0;
  // 이모지를 붙여넣으면 첫 이모지를 고른 상태로 그린다(칸 강조와 자세히 패널).
  if (mode === 'emoji' && items.length && !items.some((e) => e.hex === state.e)) state.e = items[0].hex;
  els.results.innerHTML = items.map(cellHTML).join('');
  const filt = [];
  if (state.g != null) filt.push(db.groupMap.get(state.g).ko);
  if (state.v != null) filt.push(`${versionLabel(state.v)} 이하`);
  const fText = (filt.length ? ` (${filt.join(', ')})` : '') + (hidden ? ` · 이 기기에서 안 보이는 ${fmtNum(hidden)}개 숨김` : '');
  if (!state.q) els.status.textContent = `이모지 ${fmtNum(items.length)}개${fText} — 누르면 복사됩니다`;
  else if (mode === 'emoji') els.status.textContent = `붙여넣은 이모지 ${items.length}개를 찾았습니다${fText}`;
  else if (alt) els.status.textContent = `“${state.q}” 결과가 없어 ${alt === sug.keyboard ? '한글 자판으로 바꾼 ' : ''}“${alt}”${ro(alt)} 찾은 결과 ${fmtNum(items.length)}개${fText}`;
  else els.status.textContent = `“${state.q}” 결과 ${fmtNum(items.length)}개${fText}${mode === 'chosung' ? ' · 초성 검색' : ''}${synonyms.length && items.length ? ` · 비슷한 말 “${synonyms.join('”, “')}”도 함께 찾음` : ''}`;

  els.empty.hidden = items.length > 0;
  if (!items.length) {
    const hasFilter = state.g != null || state.v != null || hidden > 0;
    const sugBtn = (w) => `<button type="button" class="tag" data-suggest="${esc(w)}">${esc(w)}</button>`;
    els.empty.innerHTML = `<p><b>결과가 없습니다.</b> 더 짧은 낱말, 초성(예: ㅎㅌ), 영어(예: heart)로 찾아 보세요.</p>
      ${sug.keyboard ? `<p class="sug">한/영 자판이 영문으로 되어 있었나요? ${sugBtn(sug.keyboard)} 로 찾기</p>` : ''}
      ${sug.words.length ? `<p class="sug">혹시 이 낱말인가요? ${sug.words.map(sugBtn).join(' ')}</p>` : ''}
      ${hasFilter ? '<button type="button" id="reset-filter">분류·버전·숨기기 필터 풀고 다시 찾기</button>' : ''}`;
    if (sug.keyboard || sug.words.length) {
      const all = [sug.keyboard, ...sug.words].filter(Boolean);
      els.status.textContent += ` · 제안: ${all.join(', ')}`;
    }
  }
  renderPersonal();
  if (state.e && db.byHex.has(state.e)) {
    renderDetail(db.byHex.get(state.e));
    revealSelected();
  } else { els.detail.hidden = true; document.body.classList.remove('has-detail'); }
  writeHash();
}

/** 휴대폰에서는 자세히 패널이 화면 아래를 덮으므로 고른 칸이 패널 위로 보이게 스크롤한다(.cell 의 scroll-margin-bottom). */
function revealSelected(cell = els.results.querySelector('.cell.sel')) {
  // 검색 칸·필터를 조작 중이면(이모지 붙여넣기, 피부색 바꾸기 등) 그 조작 칸이 화면 밖으로 밀리지 않게 그대로 둔다.
  if (!cell || els.controls.contains(document.activeElement) || !window.matchMedia('(max-width: 820px)').matches) return;
  requestAnimationFrame(() => cell.scrollIntoView({ block: 'nearest' }));
}

function renderPersonal() {
  if (state.q) { els.personal.innerHTML = ''; return; }
  const favItems = favs.map((h) => db.byHex.get(h)).filter(Boolean);
  const parts = [];
  if (favItems.length) {
    parts.push(`<div class="row"><h2>☆ 즐겨찾기</h2><div class="mini">${favItems
      .map((e) => `<button type="button" class="cell" data-copy="${esc(applyTone(e, state.tone).emoji)}" aria-label="${esc(e.ko)} 복사">${applyTone(e, state.tone).emoji}</button>`).join('')}</div></div>`);
  }
  if (recent.length) {
    parts.push(`<div class="row"><h2>최근 복사</h2><div class="mini">${recent
      .map((s) => `<button type="button" class="cell" data-copy="${esc(s)}" aria-label="${esc(nameOf(s))} 다시 복사">${esc(s)}</button>`).join('')}</div>
      <button type="button" class="ghost small" id="clear-recent">최근 기록 지우기</button></div>`);
  }
  els.personal.innerHTML = parts.join('');
}

function nameOf(str) {
  const hits = scanEmoji(db, str);
  return hits.length ? hits.map((h) => h.e.ko).join(', ') : str;
}

function renderDetail(e) {
  const t = applyTone(e, state.tone);
  const f = formats(t.emoji);
  const year = versionYear(t.version);
  const g = db.groupMap.get(e.group)?.ko ?? '';
  const sg = db.subgroups[String(e.subgroup)] ?? '';
  const isFav = favs.includes(e.hex);
  const skins = e.skins.length
    ? `<div class="skins" aria-label="피부색 변형"><span class="lbl">피부색</span> ${[{ emoji: e.emoji, tone: 0 }, ...e.skins]
        .map((s) => `<button type="button" class="cell sm" data-copy="${esc(s.emoji)}" aria-label="${esc(e.ko)} ${s.tone === 0 ? '기본' : esc(toneName(s.tone))} 복사">${s.emoji}</button>`).join('')}</div>`
    : '';
  els.detail.innerHTML = `
    <button type="button" class="ghost small close" id="detail-close" aria-label="자세히 닫기">✕ 닫기</button>
    <div class="big" aria-hidden="true">${t.emoji}</div>
    <h2 class="name">${esc(e.ko)}</h2>
    <p class="en" lang="en">${esc(e.en)}${e.shortcodes.length ? ` · <code>:${e.shortcodes.map(esc).join(':</code> <code>:')}:</code>` : ''}${e.emoticon ? ` · <code>${esc(e.emoticon)}</code>` : ''}</p>
    <div class="actions">
      <button type="button" data-copy="${esc(t.emoji)}">이모지 복사</button>
      <button type="button" class="ghost" data-add="${esc(t.emoji)}">＋ 모음 칸에 담기</button>
      <button type="button" class="ghost" data-fav="${e.hex}" aria-pressed="${isFav}">${isFav ? '★ 즐겨찾기 해제' : '☆ 즐겨찾기'}</button>
    </div>
    <dl class="facts">
      <dt>분류</dt><dd>${esc(g)} › ${esc(sg)}</dd>
      <dt>버전</dt><dd>${versionLabel(t.version)}${year ? ` (${year}년 발표)` : ''}</dd>
      <dt>코드</dt><dd><code>${esc(f.codepoints)}</code></dd>
    </dl>
    ${supportLine(t.emoji)}
    ${year ? `<p class="hint">${year}년 이전에 나온 기기·앱에서는 네모(□)나 낱글자로 보일 수 있어요.</p>` : ''}
    <div class="tags" aria-label="키워드 — 누르면 그 낱말로 검색">${e.tags.map((k) => `<button type="button" class="tag" data-tag="${esc(k)}">${esc(k)}</button>`).join('')}</div>
    ${skins}
    <div class="formats">
      <button type="button" class="ghost small" data-copy="${esc(f.html)}" data-what="HTML 엔티티">HTML <code>${esc(f.html)}</code></button>
      <button type="button" class="ghost small" data-copy="${esc(f.js)}" data-what="JS 이스케이프">JS <code>${esc(f.js)}</code></button>
      <button type="button" class="ghost small" data-copy="${esc(f.css)}" data-what="CSS content">CSS <code>${esc(f.css)}</code></button>
    </div>`;
  els.detail.hidden = false;
  document.body.classList.add('has-detail');
  setDetailH(); // 스크롤 여백을 바로 맞춰야 아래 scrollIntoView 가 패널 높이를 안다
}

function getDetector() {
  if (!detector) {
    try { detector = createDetector(); } catch (err) { console.warn('기기 지원 판별을 쓸 수 없음', err); detector = false; }
  }
  return detector || null;
}

function supportLine(str) {
  const d = getDetector();
  if (!d) return '';
  const r = d.check(str);
  supported.set(str, r.ok);
  return r.ok
    ? '<p class="support ok">✓ 이 기기에서 컬러 이모지로 보입니다.</p>'
    : `<p class="support no">✕ 이 기기에서는 ${r.reason === 'split' ? '여러 글자로 갈라져' : '네모(□)나 흑백 기호로'} 보입니다. 받는 사람 기기에서는 보일 수도 있어요.</p>`;
}

/** 숨기기를 켜면 지금 피부색 기준으로 아직 확인하지 않은 이모지를 쪼개서 판별한 뒤 다시 그린다. */
async function ensureSupport() {
  const d = getDetector();
  if (!d) { hideUnsup = false; els.hideUnsup.checked = false; els.hideUnsup.disabled = true; return; }
  const todo = db.list.map((e) => applyTone(e, state.tone).emoji).filter((s) => !supported.has(s));
  if (!todo.length) { render(); return; }
  // 판별 중에 피부색을 또 바꾸면 새 판별이 시작된다. 먼저 끝난 이전 판별이 '확인 중' 상태를 풀지 않도록 차례 번호로 구분.
  const turn = ++checkTurn;
  checking = true;
  els.hideUnsup.disabled = true;
  const m = await checkAll(d, todo, {
    onProgress: (done, total) => { if (turn === checkTurn) els.status.textContent = `이 기기에서 보이는 이모지 확인 중… ${Math.round((done / total) * 100)}%`; },
  });
  for (const [k, v] of m) supported.set(k, v);
  if (turn !== checkTurn) return;
  checking = false;
  els.hideUnsup.disabled = false;
  render();
}

function toneName(tone) {
  const arr = Array.isArray(tone) ? tone : [tone];
  return arr.map((t) => db.tones[String(t)]).join(' + ');
}

function renderTray() {
  els.trayText.value = tray;
  const empty = !tray;
  els.trayCopy.disabled = empty;
  els.trayBack.disabled = empty;
  els.trayClear.disabled = empty;
  if (empty) { els.trayNote.textContent = ''; return; }
  const v = maxVersionOf(db, tray);
  const y = v != null ? versionYear(v) : null;
  els.trayNote.textContent = v != null
    ? `가장 최근 이모지: ${versionLabel(v)}${y ? ` (${y}년)` : ''} — ${y ? `${y}년 이전 기기에서는 일부가 안 보일 수 있어요.` : ''}`
    : '';
  save('tray', tray);
}

// ── 복사 ──
let toastTimer = 0;
let fallbackReturn = null;
function toast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), 1800);
}

async function copy(text, what = '') {
  let ok = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      ok = true;
    }
  } catch {
    ok = false;
  }
  if (!ok) {
    fallbackReturn = document.activeElement;
    els.fallbackText.value = text;
    els.fallback.hidden = false;
    els.fallbackText.focus();
    els.fallbackText.select();
    return false;
  }
  toast(`${what || text} 복사됨`);
  return true;
}

async function copyEmoji(str) {
  if (await copy(str)) {
    recent = pushRecent(recent, str);
    save('recent', recent);
    if (!state.q) renderPersonal();
  }
}

function addToTray(str) {
  tray += str;
  renderTray();
  toast(`${str} 모음 칸에 담음`);
}

/** 자세히 패널을 닫고 포커스를 고르던 칸으로 돌려준다(✕ 닫기 버튼·Esc 공통). */
function closeDetail() {
  state.e = null;
  els.detail.hidden = true;
  document.body.classList.remove('has-detail');
  for (const c of els.results.querySelectorAll('.cell.sel')) c.classList.remove('sel');
  writeHash();
  els.results.querySelector(`.cell[data-i="${focusIdx}"]`)?.focus();
}

// ── 이벤트 ──
let inputTimer = 0;
els.q.addEventListener('input', () => {
  clearTimeout(inputTimer);
  inputTimer = setTimeout(() => {
    state.q = els.q.value.trim();
    state.e = null;
    focusIdx = 0;
    els.clearQ.hidden = !state.q;
    render();
  }, 120);
});
els.q.addEventListener('keydown', (ev) => {
  if (ev.key !== 'ArrowDown' && ev.key !== 'Enter') return;
  if (lastItems.length) { ev.preventDefault(); focusCell(0); return; }
  // 결과가 없으면 첫 제안 버튼(예: 비헹기 → 비행기)으로 옮겨 Enter 한 번 더로 찾게 한다.
  const first = els.empty.hidden ? null : els.empty.querySelector('button');
  if (first) { ev.preventDefault(); first.focus(); }
});
els.clearQ.addEventListener('click', () => {
  els.q.value = '';
  state.q = '';
  state.e = null;
  els.clearQ.hidden = true;
  render();
  els.q.focus();
});
// 입력 지연(120ms) 중에 필터를 바꿔도 막 입력한 검색어를 잃지 않게 먼저 반영한다.
function flushQuery() {
  clearTimeout(inputTimer);
  const q = els.q.value.trim();
  if (q !== state.q) { state.q = q; state.e = null; }
}

els.groups.addEventListener('click', (ev) => {
  const b = ev.target.closest('button[data-g]');
  if (!b) return;
  flushQuery();
  state.g = b.dataset.g === '' ? null : Number(b.dataset.g);
  focusIdx = 0;
  syncControls();
  render();
});
els.ver.addEventListener('change', () => {
  flushQuery();
  state.v = els.ver.value === '' ? null : Number(els.ver.value);
  focusIdx = 0;
  render();
});
els.tone.addEventListener('change', () => {
  flushQuery();
  state.tone = Number(els.tone.value);
  render();
  if (hideUnsup) ensureSupport();
});
els.hideUnsup.addEventListener('change', () => {
  flushQuery();
  hideUnsup = els.hideUnsup.checked;
  save('hideUnsup', hideUnsup);
  if (hideUnsup) ensureSupport();
  else render();
});
els.share.addEventListener('click', () => {
  flushQuery();
  const url = location.origin + location.pathname + toHash(state);
  copy(url, '공유 주소');
});

function focusCell(i) {
  const cells = els.results.querySelectorAll('.cell');
  if (!cells.length) return;
  i = Math.max(0, Math.min(cells.length - 1, i));
  cells[focusIdx]?.setAttribute('tabindex', '-1');
  focusIdx = i;
  cells[i].setAttribute('tabindex', '0');
  // 기본 포커스 스크롤은 휴대폰 아래 자세히 패널을 모르므로, 직접 nearest 로 스크롤해 .cell 의 scroll-margin 을 따르게 한다.
  cells[i].focus({ preventScroll: true });
  cells[i].scrollIntoView({ block: 'nearest' });
}

function columns() {
  const cells = els.results.querySelectorAll('.cell');
  if (cells.length < 2) return 1;
  const top = cells[0].offsetTop;
  let n = 0;
  for (const c of cells) { if (c.offsetTop !== top) break; n++; }
  return n || 1;
}

els.results.addEventListener('keydown', (ev) => {
  const cell = ev.target.closest('.cell');
  if (!cell) return;
  const i = Number(cell.dataset.i);
  const cols = columns();
  const moves = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols, Home: -i, End: lastItems.length - 1 - i };
  if (ev.key === '+' || ev.key === '=') {
    ev.preventDefault();
    const e = lastItems[i];
    if (e) addToTray(applyTone(e, state.tone).emoji);
    return;
  }
  if (ev.key in moves) {
    ev.preventDefault();
    if (ev.key === 'ArrowUp' && i < cols) { els.q.focus(); return; }
    focusCell(i + moves[ev.key]);
  }
});

els.results.addEventListener('click', (ev) => {
  const cell = ev.target.closest('.cell');
  if (!cell) return;
  const e = lastItems[Number(cell.dataset.i)];
  if (!e) return;
  focusIdx = Number(cell.dataset.i);
  for (const c of els.results.querySelectorAll('.cell.sel')) c.classList.remove('sel');
  cell.classList.add('sel');
  state.e = e.hex;
  renderDetail(e);
  writeHash();
  copyEmoji(applyTone(e, state.tone).emoji);
  revealSelected(cell);
});

document.addEventListener('click', (ev) => {
  const t = ev.target.closest('button');
  if (!t || els.results.contains(t)) return;
  if (t.dataset.copy != null) {
    if (t.dataset.what) copy(t.dataset.copy, t.dataset.what);
    else copyEmoji(t.dataset.copy);
  } else if (t.dataset.add != null) {
    addToTray(t.dataset.add);
  } else if (t.dataset.fav) {
    favs = toggleIn(favs, t.dataset.fav);
    save('favs', favs);
    renderDetail(db.byHex.get(t.dataset.fav));
    if (!state.q) renderPersonal();
    els.detail.querySelector('[data-fav]')?.focus();
  } else if (t.dataset.tag || t.dataset.suggest) {
    state.q = t.dataset.tag || t.dataset.suggest;
    state.e = null;
    focusIdx = 0;
    syncControls();
    render();
    els.q.focus();
  } else if (t.id === 'detail-close') {
    closeDetail();
  } else if (t.id === 'clear-recent') {
    recent = [];
    save('recent', recent);
    renderPersonal();
  } else if (t.id === 'reset-filter') {
    state.g = null;
    state.v = null;
    if (hideUnsup) { hideUnsup = false; save('hideUnsup', false); }
    syncControls();
    render();
  }
});

els.trayCopy.addEventListener('click', () => copy(tray, '모음 칸 글'));
els.trayBack.addEventListener('click', () => {
  tray = removeLastEmoji(db, tray);
  renderTray();
  if (!tray) save('tray', tray);
});
els.trayClear.addEventListener('click', () => {
  tray = '';
  renderTray();
  save('tray', tray);
});
function closeFallback() {
  els.fallback.hidden = true;
  fallbackReturn?.focus();
  fallbackReturn = null;
}
els.fallbackClose.addEventListener('click', closeFallback);
// Esc: 복사 안내 상자 → 자세히 패널 순서로 닫는다(검색 칸 안의 Esc 는 검색어 지우기로 남겨 둔다).
document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape') return;
  if (!els.fallback.hidden) { ev.preventDefault(); closeFallback(); return; }
  if (ev.target === els.q) return;
  if (!els.detail.hidden) { ev.preventDefault(); closeDetail(); }
});
els.retry.addEventListener('click', boot);
window.addEventListener('hashchange', () => {
  if (!db) return;
  Object.assign(state, parseHash(location.hash, stateOpts()));
  syncControls();
  render();
});

// 모바일에서 아래에 붙는 자세히 패널이 모음 칸을 가리지 않도록 모음 칸 높이를 CSS 변수로 넘긴다.
const trayEl = document.getElementById('tray');
const setTrayH = () => document.documentElement.style.setProperty('--tray-h', trayEl.offsetHeight + 'px');
if ('ResizeObserver' in window) new ResizeObserver(setTrayH).observe(trayEl);
setTrayH();
// 휴대폰에서 자세히 패널 높이만큼 아래 여백·스크롤 여백을 준다(style.css 의 --detail-h).
function setDetailH() {
  document.documentElement.style.setProperty('--detail-h', (els.detail.hidden ? 0 : els.detail.offsetHeight) + 'px');
}
if ('ResizeObserver' in window) new ResizeObserver(setDetailH).observe(els.detail);

boot();
