// 화면: 상태(state) → 그리기. 상태는 URL 해시에 저장되어 공유·새로고침 후에도 유지된다.
import { loadMeta, loadIndex, loadCountry, loadYear } from './data.js';
import {
  SOURCES, METRICS, METRIC, rowAt, yearIndex, metricSeries, commonLatestYear, search, rank,
  fmt, fmtMetric, toCSV, citeSentence, encodeState, decodeState, TABS, parseList, changeSummary, rankMissReason, topic,
} from './logic.js';
import { stackedArea, lineChart } from './charts.js';

const $ = (id) => document.getElementById(id);
const COMPARE_COLORS = ['#1f6f5c', '#c2453d', '#3a68b8', '#a87b12'];
const MAX_COMPARE = 4;
const QUICK = ['WLD', 'OECD', 'JPN', 'CHN', 'USA', 'DEU', 'FRA'];

let meta, index, byCode, state;
let rankSort = { key: 'value', dir: 'desc' };

// ---------- 공통 ----------
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.timer);
  // 긴 안내(여러 곳 추가 결과 등)는 읽을 시간을 더 준다
  toast.timer = setTimeout(() => (t.hidden = true), Math.min(8000, Math.max(2600, msg.length * 80)));
}

function notice(lines) {
  const n = $('notice');
  if (!lines.length) { n.hidden = true; return; }
  n.replaceChildren(...lines.map((l) => Object.assign(document.createElement('p'), { textContent: l })));
  n.hidden = false;
}

async function copyText(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMsg);
  } catch {
    // 클립보드 권한이 없을 때: 선택 가능한 입력창으로 보여 준다
    window.prompt('아래 내용을 복사하세요', text);
  }
}

/** CSV 내려받기. 파일 이름은 영문·숫자만 쓴다(한글 이름은 일부 브라우저에서 "download" 로 바뀐다). */
function download(name, text) {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function saveState() {
  const h = encodeState(state);
  if (location.hash !== h) history.replaceState(null, '', h);
}

const sourceLine = () => `출처: ${meta.citation} (CC BY 4.0) · Our World in Data energy-data 커밋 ${meta.commit.slice(0, 7)} · 받은 날 ${meta.retrieved}`;

function fillSelect(sel, options, value) {
  sel.replaceChildren(...options.map(([v, label]) => {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = label;
    return o;
  }));
  sel.value = String(value);
}

// ---------- 검색 상자 (자동완성 + 키보드) ----------
const MULTI_SEP = /[,，、;]/;

/** 검색 자동완성. multi 가 있으면 쉼표로 여러 이름을 넣을 수 있다(미리보기 1줄 + Enter 로 한꺼번에). */
function setupSearch(input, list, onPick, multi = null) {
  let items = [], active = -1;
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); active = -1; };
  const render = () => {
    list.replaceChildren();
    const q = input.value.trim();
    if (!q) return close();
    if (multi && MULTI_SEP.test(q)) {
      items = [];
      const li = document.createElement('li');
      li.className = 'multi';
      li.id = `${list.id}-multi`;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', 'true');
      li.textContent = multi.preview(q);
      // 터치 화면에서도 누르면 한꺼번에 추가
      li.addEventListener('mousedown', (ev) => { ev.preventDefault(); commitMulti(); });
      list.appendChild(li);
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      input.setAttribute('aria-activedescendant', li.id);
      return;
    }
    items = search(index, q);
    if (!items.length) {
      const li = document.createElement('li');
      li.className = 'none';
      li.textContent = '일치하는 나라·지역이 없습니다';
      list.appendChild(li);
    }
    items.forEach((e, i) => {
      const li = document.createElement('li');
      li.id = `${list.id}-${i}`;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(i === active));
      li.innerHTML = `<b></b> <span class="small"></span>`;
      li.firstChild.textContent = e.ko;
      li.lastChild.textContent = `${e.en} · ${e.code}${e.kind === 'region' ? ' · 지역' : ''} · ${e.first}–${e.last}`;
      li.addEventListener('mousedown', (ev) => { ev.preventDefault(); pick(i); });
      list.appendChild(li);
    });
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    if (active >= 0) input.setAttribute('aria-activedescendant', `${list.id}-${active}`);
    else input.removeAttribute('aria-activedescendant');
  };
  const pick = (i) => {
    const e = items[i];
    if (!e) return;
    input.value = '';
    close();
    onPick(e);
  };
  const commitMulti = () => {
    // 못 찾은 이름만 입력창에 남겨 고쳐 쓸 수 있게 한다
    input.value = multi.commit(input.value);
    if (input.value) render(); else close();
  };
  input.addEventListener('input', () => { active = -1; render(); });
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      if (!items.length) return;
      ev.preventDefault();
      active = (active + (ev.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      render();
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      if (multi && MULTI_SEP.test(input.value)) {
        commitMulti();
        return;
      }
      pick(active >= 0 ? active : 0);
    } else if (ev.key === 'Escape') {
      close();
    }
  });
  input.addEventListener('blur', () => setTimeout(close, 100));
}

function multiNote(r) {
  const parts = [];
  if (r.dup.length) parts.push(`이미 있음: ${r.dup.map((e) => e.ko).join(', ')}`);
  if (r.unknown.length) parts.push(`찾지 못함: ${r.unknown.join(', ')}`);
  if (r.over.length) parts.push(`최대 ${MAX_COMPARE}곳이라 제외: ${r.over.map((e) => e.ko).join(', ')}`);
  return parts.length ? ` (${parts.join(' · ')})` : '';
}

// 부호가 붙은 차이. 색에만 기대지 않도록 ▲/▼ 와 +/− 를 함께 쓴다.
function signed(v, digits, unit) {
  if (v === null || v === undefined) return '자료 없음';
  const r = Number(v.toFixed(digits));
  if (r === 0) return `변화 없음`;
  return `${r > 0 ? '▲ +' : '▼ −'}${fmt(Math.abs(v), digits)}${unit}`;
}

function renderChange(ser, yr) {
  const span = Number($('pSpan').value) || 10;
  const c = changeSummary(ser, yr, span);
  const table = $('pChange'), line = $('pChangeLine');
  if (!c) {
    line.textContent = `${yr}년보다 앞선 자료가 없어 변화를 계산할 수 없습니다. 연도를 뒤로 옮겨 보세요.`;
    table.replaceChildren();
    table.hidden = true;
    return;
  }
  table.hidden = false;
  const gap = c.to - c.from;
  const parts = [];
  if (c.up) parts.push(`비중이 가장 크게 늘어난 발전원은 ${c.up.ko}(${signed(c.up.diff, 1, '%p').replace('▲ ', '')})`);
  if (c.down) parts.push(`가장 크게 줄어든 발전원은 ${c.down.ko}(${signed(c.down.diff, 1, '%p').replace('▼ ', '')})`);
  line.textContent = `${c.from}년 → ${c.to}년(${gap}년 동안${gap < span ? `, ${c.from}년부터 자료가 있음` : ''}): ` +
    (parts.length ? parts.join(', ') + '입니다.' : '발전원 비중 변화가 없습니다.');
  const head = `<caption class="sr-only">${c.from}년과 ${c.to}년 비교</caption><thead><tr><th scope="col">지표</th><th scope="col" class="num">${c.from}년</th><th scope="col" class="num">${c.to}년</th><th scope="col" class="num">변화</th></tr></thead>`;
  table.innerHTML = head + '<tbody></tbody>';
  const tb = table.tBodies[0];
  for (const it of c.items) {
    const m = METRIC[it.key];
    const tr = document.createElement('tr');
    // 단위는 지표 이름 칸에만 써서 좁은 화면에서도 표가 넘치지 않게 한다
    const isShare = m.unit === '%';
    let ch = signed(it.diff, m.digits, isShare ? '%p' : '');
    if (it.key === 'gen' && it.pct !== null && it.pct !== undefined && ch !== '변화 없음') ch += ` (${it.pct > 0 ? '+' : '−'}${fmt(Math.abs(it.pct), 0)}%)`;
    const val = (v) => (v === null || v === undefined ? '자료 없음' : fmt(v, m.digits) + (isShare ? '%' : ''));
    const label = isShare ? m.ko.replace(' 비중', '') : `${m.ko}\n(${m.unit.replace('gCO₂e/kWh', 'g/kWh')})`;
    const cells = [label, val(it.a), val(it.b), ch];
    cells.forEach((t, j) => {
      const td = document.createElement(j === 0 ? 'th' : 'td');
      if (j === 0) td.scope = 'row';
      td.textContent = t;
      if (j > 0) td.className = 'num';
      tr.appendChild(td);
    });
    tb.appendChild(tr);
  }
}

// ---------- 탭 ----------
function showTab(t, focus = false) {
  state.t = t;
  for (const name of TABS) {
    const tab = $('tab-' + name), panel = $('panel-' + name);
    const on = name === t;
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
    panel.hidden = !on;
    if (on && focus) tab.focus();
  }
  saveState();
  render();
}

function setupTabs() {
  TABS.forEach((name, i) => {
    const tab = $('tab-' + name);
    tab.addEventListener('click', () => showTab(name));
    tab.addEventListener('keydown', (ev) => {
      let j = null;
      if (ev.key === 'ArrowRight') j = (i + 1) % TABS.length;
      if (ev.key === 'ArrowLeft') j = (i - 1 + TABS.length) % TABS.length;
      if (ev.key === 'Home') j = 0;
      if (ev.key === 'End') j = TABS.length - 1;
      if (j !== null) { ev.preventDefault(); showTab(TABS[j], true); }
    });
  });
}

// ---------- 국가 프로필 ----------
function mixBar(container, legend, row, who = '') {
  container.replaceChildren();
  legend && legend.replaceChildren();
  const parts = [];
  for (const s of SOURCES) {
    const v = row[s.key];
    if (v !== null && v > 0.05) {
      const seg = document.createElement('span');
      seg.style.width = v + '%';
      seg.style.background = s.color;
      seg.style.color = s.ink;
      seg.title = `${s.ko} ${fmt(v, 1)}%`;
      if (v >= 7) {
        const t = document.createElement('em');
        t.textContent = `${s.ko} ${Math.round(v)}%`;
        seg.appendChild(t);
      }
      container.appendChild(seg);
      // 칸이 좁아 글자가 잘리면 글자를 빼고 색만 남긴다(값은 aria-label·범례·표에 있음)
      const label = seg.firstChild;
      if (label && label.offsetWidth + 8 > seg.clientWidth) label.remove();
    }
    parts.push(`${s.ko} ${v === null ? '자료 없음' : fmt(v, 1) + '%'}`);
    if (legend) {
      const li = document.createElement('li');
      li.innerHTML = '<i></i><span></span><b></b>';
      li.children[0].style.background = s.color;
      li.children[1].textContent = s.ko;
      li.children[2].textContent = v === null ? '자료 없음' : `${fmt(v, 1)}% · ${fmt(row.twh[s.key], 1)} TWh`;
      legend.appendChild(li);
    }
  }
  container.setAttribute('aria-label', `${who ? who + ' ' : ''}발전원 비중: ` + parts.join(', '));
}

async function renderProfile() {
  const code = state.c[0];
  const ser = await loadCountry(code);
  if (state.c[0] !== code) return; // 그동안 다른 나라를 골랐으면 버린다
  const ent = byCode.get(code);
  const yr = state.y && ser.years.includes(state.y) ? state.y : ser.years[ser.years.length - 1];
  const i = yearIndex(ser, yr);
  const row = rowAt(ser, i);
  $('pName').textContent = `${ent.ko} (${ent.en})`;
  const slider = $('pYear');
  slider.min = ser.years[0];
  slider.max = ser.years[ser.years.length - 1];
  slider.value = yr;
  $('pYearOut').textContent = `${yr}년`;
  $('pMixYear').textContent = `${yr}년, 총발전량 대비`;
  if (state.y && state.y !== yr) notice([`${topic(ent.ko)} ${state.y}년 자료가 없어 ${yr}년을 보여 줍니다.`]);

  // 세계 같은 해 값과 비교
  let world = null;
  try {
    const w = await loadCountry('WLD');
    const wi = yearIndex(w, yr);
    if (wi >= 0) world = rowAt(w, wi);
  } catch { /* 세계 값이 없어도 프로필은 보인다 */ }
  const stat = (label, value, sub) => `<div class="stat"><span class="label">${label}</span><b>${value}</b><span class="small">${sub}</span></div>`;
  const vsWorld = (k, d, unit) => (world && code !== 'WLD' && world[k] !== null ? `세계 ${fmt(world[k], d)}${unit}` : '');
  $('pStats').innerHTML =
    stat('총발전량', `${fmt(row.gen, 1)} TWh`, code === 'WLD' || !world ? '' : `세계의 ${fmt((100 * row.gen) / world.gen, 1)}%`) +
    stat('탄소 집약도', row.ci === null ? '자료 없음' : `${fmt(row.ci, 0)} g/kWh`, vsWorld('ci', 0, ' g')) +
    stat('1인당 발전량', row.pc === null ? '자료 없음' : `${fmt(row.pc, 0)} kWh`, vsWorld('pc', 0, ' kWh')) +
    stat('저탄소 비중', row.lowc === null ? '자료 없음' : `${fmt(row.lowc, 1)}%`, `재생 ${row.renew === null ? '자료 없음' : fmt(row.renew, 1) + '%'} + 원자력 ${row.nuclear === null ? '자료 없음' : fmt(row.nuclear, 1) + '%'}`);
  mixBar($('pBar'), $('pLegend'), row);

  const rows = ser.years.map((_, j) => rowAt(ser, j));
  stackedArea($('pArea'), rows, SOURCES, {
    markYear: yr,
    onPick: (y) => { state.y = y; saveState(); render(); },
    readout: (y) => {
      const r = rows.find((q) => q.year === y);
      $('pReadout').textContent = `${y}년: ` + SOURCES.filter((s) => r[s.key] !== null && r[s.key] >= 0.05)
        .sort((a, b) => r[b.key] - r[a.key]).map((s) => `${s.ko} ${fmt(r[s.key], 1)}%`).join(', ') + ' (Enter·클릭: 이 해로 이동)';
    },
  });
  $('pReadout').textContent = '';
  const first = rows[0];
  const big = (r) => SOURCES.filter((s) => r[s.key] !== null).sort((a, b) => r[b.key] - r[a.key])[0];
  const b0 = big(first), b1 = big(row);
  $('pAreaDesc').textContent = `${first.year}년 가장 큰 발전원은 ${b0 ? `${b0.ko}(${fmt(first[b0.key], 1)}%)` : '자료 없음'}, ` +
    `${yr}년은 ${b1 ? `${b1.ko}(${fmt(row[b1.key], 1)}%)` : '자료 없음'}입니다. 색은 아래 범례와 같습니다.`;

  renderChange(ser, yr);

  const cm = $('pCiteMetric').value || 'coal';
  $('pCitePreview').textContent = citeSentence(ent.ko, yr, cm, row[cm], meta.citation);
  $('pAddCompare').disabled = false;
  profileRow = { ent, yr, row };
}
let profileRow = null;

// ---------- 비교 ----------
async function renderCompare() {
  const codes = [...state.c];
  const list = await Promise.all(codes.map(loadCountry));
  if (codes.join() !== state.c.join()) return;

  const chips = $('cChips');
  chips.replaceChildren(...codes.map((c, i) => {
    const li = document.createElement('li');
    li.innerHTML = '<i></i><span></span><button type="button" class="x"></button>';
    li.children[0].style.background = COMPARE_COLORS[i];
    li.children[1].textContent = byCode.get(c).ko;
    const b = li.children[2];
    b.textContent = '×';
    b.setAttribute('aria-label', `${byCode.get(c).ko} 비교에서 빼기`);
    b.disabled = codes.length === 1;
    b.title = codes.length === 1 ? '최소 한 곳은 있어야 합니다' : '빼기';
    b.addEventListener('click', () => { state.c = state.c.filter((x) => x !== c); saveState(); render(); });
    return li;
  }));
  for (const b of $('cQuick').querySelectorAll('button')) {
    const has = codes.includes(b.dataset.code);
    b.disabled = has || codes.length >= MAX_COMPARE;
    b.setAttribute('aria-pressed', String(has));
  }
  $('q-compare').disabled = codes.length >= MAX_COMPARE;
  $('q-compare').placeholder = codes.length >= MAX_COMPARE ? '4곳이 찼습니다 — × 로 하나를 빼면 추가 가능' : '예: 일본, 독일, 프랑스 — 쉼표로 여러 곳, Enter';

  // 연도: 모두 자료가 있는 해 중에서
  const common = list.reduce((acc, s) => acc.filter((y) => s.years.includes(y)), list[0].years);
  const latest = commonLatestYear(list);
  const yr = state.y && common.includes(state.y) ? state.y : latest;
  fillSelect($('cYear'), [...common].reverse().map((y) => [y, `${y}년`]), yr);
  const note = $('cYearNote');
  if (latest === null) note.textContent = '';
  else if (yr === latest) note.textContent = `고른 나라 모두 자료가 있는 가장 최근 해(${latest}년)입니다.`;
  else {
    // 프로필에서 고른 연도를 이어받은 경우: 왜 이 해인지 알리고 한 번에 최근 해로 돌아갈 수 있게 한다
    note.textContent = `${yr}년을 보고 있습니다(프로필에서 고른 해). `;
    const back = Object.assign(document.createElement('button'), { type: 'button', className: 'btn mini', textContent: `가장 최근 해(${latest}년)로` });
    // 누른 버튼이 사라지므로 포커스를 연도 선택으로 옮긴다(키보드 사용자가 위치를 잃지 않게)
    back.addEventListener('click', async () => { state.y = latest; saveState(); await render(); $('cYear').focus(); });
    note.appendChild(back);
  }

  const bars = $('cBars');
  bars.replaceChildren();
  const tableRows = [];
  list.forEach((ser, k) => {
    const row = rowAt(ser, yearIndex(ser, yr));
    const wrap = document.createElement('div');
    wrap.className = 'cbar';
    const name = document.createElement('div');
    name.className = 'cname';
    name.setAttribute('aria-hidden', 'true'); // 이름은 막대의 aria-label 에 들어 있다
    name.innerHTML = '<i></i><span></span>';
    name.children[0].style.background = COMPARE_COLORS[k];
    name.children[1].textContent = byCode.get(codes[k]).ko;
    const bar = document.createElement('div');
    bar.className = 'mixbar small-bar';
    bar.setAttribute('role', 'img');
    wrap.append(name, bar);
    bars.appendChild(wrap);
    mixBar(bar, null, row, byCode.get(codes[k]).ko); // 화면에 붙인 뒤 그려야 칸 너비로 글자 표시 여부를 정할 수 있다
    tableRows.push([byCode.get(codes[k]).ko, row]);
  });
  const cols = [['gen', '총발전량 TWh', 1], ['ci', '탄소 집약도 g/kWh', 0], ['pc', '1인당 kWh', 0], ['coal', '석탄 %', 1], ['gas', '가스 %', 1], ['nuclear', '원자력 %', 1], ['renew', '재생 %', 1], ['lowc', '저탄소 %', 1]];
  const t = $('cTable');
  t.innerHTML = `<caption>${yr}년 비교</caption><thead><tr><th scope="col">나라</th>${cols.map((c) => `<th scope="col" class="num">${c[1]}</th>`).join('')}</tr></thead>`;
  const tb = document.createElement('tbody');
  for (const [name, row] of tableRows) {
    const tr = document.createElement('tr');
    const th = document.createElement('th');
    th.scope = 'row';
    th.textContent = name;
    tr.appendChild(th);
    for (const [k, , d] of cols) {
      const td = document.createElement('td');
      td.className = 'num';
      td.textContent = fmt(row[k], d);
      tr.appendChild(td);
    }
    tb.appendChild(tr);
  }
  t.appendChild(tb);
  compareData = { yr, codes, list, tableRows, cols };

  // 추이
  const m = state.m;
  const series = list.map((ser, k) => ({ name: byCode.get(codes[k]).ko, color: COMPARE_COLORS[k], points: metricSeries(ser, m) }));
  $('cLegend').replaceChildren(...series.map((s) => {
    const li = document.createElement('li');
    li.innerHTML = '<i></i><span></span><b></b>';
    li.children[0].style.background = s.color;
    li.children[1].textContent = s.name;
    const p = s.points.find((x) => x.year === yr);
    li.children[2].textContent = `${yr}년 ${fmtMetric(p ? p.value : null, m)}`;
    return li;
  }));
  const unit = METRIC[m].unit;
  lineChart($('cLine'), series, {
    fmtY: (v) => fmt(v, v >= 100 || unit !== '%' ? 0 : 1) + (unit === '%' ? '%' : ''),
    markYear: yr,
    readout: (y) => {
      $('cReadout').textContent = `${y}년: ` + series.map((s) => {
        const p = s.points.find((q) => q.year === y);
        return `${s.name} ${fmtMetric(p ? p.value : null, m)}`;
      }).join(', ');
    },
  });
  $('cReadout').textContent = '';
  $('cLineDesc').textContent = `${METRIC[m].ko}(${unit}) 연도별 추이. ` + series.map((s) => {
    const v = s.points.filter((p) => p.value !== null);
    return v.length ? `${s.name} ${v[0].year}년 ${fmtMetric(v[0].value, m)} → ${v[v.length - 1].year}년 ${fmtMetric(v[v.length - 1].value, m)}` : `${s.name} 자료 없음`;
  }).join('; ') + '.';
}
let compareData = null;

// ---------- 순위 ----------
async function renderRank() {
  const years = Object.keys(meta.coverage).map(Number);
  const ry = state.ry && years.includes(state.ry) ? state.ry : 2024;
  const yd = await loadYear(ry);
  if ((state.ry && years.includes(state.ry) ? state.ry : 2024) !== ry) return;
  const m = state.rm;
  let rows = rank(yd, index, { metric: m, dir: 'desc', countriesOnly: !!state.cf, minGen: state.mg });
  const focus = state.c[0];
  const fe = byCode.get(focus);
  const fr = rows.find((r) => r.code === focus);
  const what = state.cf ? '나라' : '나라·지역';
  $('rSentence').textContent = fr
    ? `${ry}년 ${METRIC[m].ko}: ${rows.length}개 ${what} 중 ${fe.ko} ${fr.rank}위 (${fmtMetric(fr.value, m)}, 높은 순)`
    : `${ry}년 ${METRIC[m].ko}: ${rows.length}개 ${what}. ` + rankMissReason(fe, yd, { metric: m, countriesOnly: !!state.cf, minGen: state.mg });
  $('rDesc').textContent = `${ry}년 자료가 있는 나라 ${meta.coverage[ry]}곳 중 이 지표 값이 있고 필터를 통과한 곳만 셉니다.` +
    (METRIC[m].desc ? ` ${METRIC[m].ko}: ${METRIC[m].desc}.` : '') + ' 이름을 누르면 프로필로 갑니다.';

  // 화면 정렬(순위 숫자는 높은 순 기준 그대로)
  const sorted = [...rows];
  const dir = rankSort.dir === 'asc' ? 1 : -1;
  if (rankSort.key === 'name') sorted.sort((a, b) => dir * a.ko.localeCompare(b.ko, 'ko'));
  else if (rankSort.key === 'gen') sorted.sort((a, b) => dir * (a.gen - b.gen));
  else sorted.sort((a, b) => dir * (a.value - b.value) || a.ko.localeCompare(b.ko, 'ko'));

  const t = $('rTable');
  const head = (key, label, cls = '') => {
    const on = rankSort.key === key;
    const aria = on ? (rankSort.dir === 'asc' ? 'ascending' : 'descending') : 'none';
    return `<th scope="col" class="${cls}" aria-sort="${aria}"><button type="button" data-sort="${key}">${label}${on ? (rankSort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</button></th>`;
  };
  t.innerHTML = `<caption>${ry}년 ${METRIC[m].ko} 순위</caption><thead><tr><th scope="col" class="num">순위</th>${head('name', '나라')}${head('value', `${METRIC[m].ko} (${METRIC[m].unit})`, 'num')}${head('gen', '총발전량 TWh', 'num')}</tr></thead>`;
  const tb = document.createElement('tbody');
  if (!sorted.length) {
    tb.innerHTML = '<tr><td colspan="4" class="empty-row">조건에 맞는 나라가 없습니다. 최소 총발전량을 낮추거나 다른 연도를 골라 보세요.</td></tr>';
  }
  for (const r of sorted) {
    const tr = document.createElement('tr');
    if (r.code === focus) tr.className = 'focus';
    tr.innerHTML = `<td class="num">${r.rank}</td><th scope="row"><button type="button" class="link"></button></th><td class="num">${fmt(r.value, METRIC[m].digits)}</td><td class="num">${fmt(r.gen, 1)}</td>`;
    const b = tr.querySelector('button');
    b.textContent = r.ko + (r.kind === 'region' ? ' (지역)' : '');
    b.addEventListener('click', () => { state.c = [r.code, ...state.c.filter((c) => c !== r.code)].slice(0, MAX_COMPARE); state.y = ry; showTab('profile'); });
    tb.appendChild(tr);
  }
  t.appendChild(tb);
  t.querySelectorAll('[data-sort]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.sort;
    rankSort = rankSort.key === k ? { key: k, dir: rankSort.dir === 'asc' ? 'desc' : 'asc' } : { key: k, dir: k === 'name' ? 'asc' : 'desc' };
    render().then(() => $('rTable').querySelector(`[data-sort="${k}"]`)?.focus());
  }));
  rankData = { ry, m, rows };
}
let rankData = null;

// ---------- 그리기 ----------
let renderSeq = 0;
async function render() {
  const seq = ++renderSeq;
  try {
    if (state.t === 'profile') await renderProfile();
    else if (state.t === 'compare') await renderCompare();
    else await renderRank();
  } catch (e) {
    if (seq === renderSeq) showError(e);
  }
}

function showError(e) {
  console.warn(e);
  $('error').hidden = false;
  $('errorDetail').textContent = String(e.message || e);
  for (const n of TABS) $('panel-' + n).hidden = true;
}

// ---------- 시작 ----------
function bindControls() {
  setupSearch($('q-profile'), $('q-profile-list'), (e) => {
    state.c = [e.code, ...state.c.filter((c) => c !== e.code)].slice(0, MAX_COMPARE);
    saveState();
    notice([]);
    render();
  });
  setupSearch($('q-compare'), $('q-compare-list'), (e) => {
    if (state.c.includes(e.code)) return toast(`${topic(e.ko)} 이미 비교 중입니다`);
    if (state.c.length >= MAX_COMPARE) return toast('최대 4곳까지 비교할 수 있습니다');
    state.c = [...state.c, e.code];
    saveState();
    render();
  }, {
    preview: (text) => {
      const r = parseList(index, text, state.c, MAX_COMPARE);
      return r.add.length ? `Enter: ${r.add.map((e) => e.ko).join(', ')} 추가` + multiNote(r) : '추가할 나라가 없습니다' + multiNote(r);
    },
    commit: (text) => {
      const r = parseList(index, text, state.c, MAX_COMPARE);
      if (r.add.length) {
        state.c = [...state.c, ...r.add.map((e) => e.code)];
        saveState();
        render();
      }
      toast((r.add.length ? `${r.add.length}곳 추가` : '추가한 나라 없음') + multiNote(r));
      return r.unknown.join(', ');
    },
  });
  for (const code of QUICK.filter((c) => byCode.has(c))) {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'btn mini', textContent: '+ ' + byCode.get(code).ko });
    b.dataset.code = code;
    b.addEventListener('click', () => {
      if (state.c.includes(code) || state.c.length >= MAX_COMPARE) return;
      state.c = [...state.c, code];
      saveState();
      render();
    });
    $('cQuick').appendChild(b);
  }
  $('pYear').addEventListener('input', (ev) => { state.y = Number(ev.target.value); saveState(); notice([]); render(); });
  fillSelect($('pCiteMetric'), METRICS.map((m) => [m.key, m.ko]), 'coal');
  $('pCiteMetric').addEventListener('change', () => render());
  $('pCite').addEventListener('click', () => copyText($('pCitePreview').textContent, '인용 문구를 복사했습니다'));
  $('pAddCompare').addEventListener('click', () => showTab('compare'));
  $('pSpan').addEventListener('change', () => render());

  fillSelect($('cMetric'), METRICS.map((m) => [m.key, `${m.ko} (${m.unit})`]), state.m);
  $('cMetric').addEventListener('change', (ev) => { state.m = ev.target.value; saveState(); render(); });
  $('cYear').addEventListener('change', (ev) => { state.y = Number(ev.target.value); saveState(); render(); });
  $('cCsv').addEventListener('click', () => {
    const { yr, tableRows, cols } = compareData;
    download(`electricity-mix_compare_${compareData.codes.join('-')}_${yr}.csv`, toCSV(['나라', '연도', ...cols.map((c) => c[1])], tableRows.map(([n, r]) => [n, yr, ...cols.map((c) => r[c[0]])]), sourceLine()));
  });
  $('cCsvSeries').addEventListener('click', () => {
    const { codes, list } = compareData;
    const m = state.m;
    const years = [...new Set(list.flatMap((s) => s.years))].sort((a, b) => a - b);
    const pts = list.map((s) => new Map(metricSeries(s, m).map((p) => [p.year, p.value])));
    download(`electricity-mix_trend_${m}_${codes.join('-')}.csv`, toCSV(['연도', ...codes.map((c) => `${byCode.get(c).ko} ${METRIC[m].ko} (${METRIC[m].unit})`)], years.map((y) => [y, ...pts.map((p) => p.get(y) ?? null)]), sourceLine()));
  });
  $('cShare').addEventListener('click', () => { saveState(); copyText(location.href, '공유 주소를 복사했습니다'); });

  fillSelect($('rMetric'), METRICS.map((m) => [m.key, m.ko]), state.rm);
  const years = Object.keys(meta.coverage).map(Number).reverse();
  fillSelect($('rYear'), years.map((y) => [y, `${y}년 (${meta.coverage[y]}개국)`]), state.ry || 2024);
  $('rCountries').checked = !!state.cf;
  $('rMinGen').value = state.mg;
  $('rMetric').addEventListener('change', (ev) => { state.rm = ev.target.value; rankSort = { key: 'value', dir: 'desc' }; saveState(); render(); });
  $('rYear').addEventListener('change', (ev) => { state.ry = Number(ev.target.value); saveState(); render(); });
  $('rCountries').addEventListener('change', (ev) => { state.cf = ev.target.checked ? 1 : 0; saveState(); render(); });
  $('rMinGen').addEventListener('input', (ev) => {
    const v = Number(ev.target.value);
    const bad = ev.target.value !== '' && (!Number.isFinite(v) || v < 0);
    ev.target.setAttribute('aria-invalid', String(bad));
    if (bad) return toast('최소 총발전량은 0 이상의 숫자로 입력하세요');
    state.mg = ev.target.value === '' ? 0 : v;
    saveState();
    render();
  });
  $('rCsv').addEventListener('click', () => {
    const { ry, m, rows } = rankData;
    download(`electricity-mix_rank_${m}_${ry}.csv`, toCSV(['순위', '나라', '영문', '코드', `${METRIC[m].ko} (${METRIC[m].unit})`, '총발전량 TWh', '연도'], rows.map((r) => [r.rank, r.ko, r.en, r.code, r.value, r.gen, ry]), sourceLine()));
  });
  $('rShare').addEventListener('click', () => { saveState(); copyText(location.href, '공유 주소를 복사했습니다'); });
  window.addEventListener('hashchange', () => {
    if (location.hash === encodeState(state)) return;
    const { state: st, warnings } = decodeState(location.hash, new Set(byCode.keys()), [meta.yearMin, meta.yearMax]);
    state = st;
    notice(warnings);
    syncControls();
    showTab(state.t);
  });
}

function syncControls() {
  $('cMetric').value = state.m;
  $('rMetric').value = state.rm;
  $('rYear').value = state.ry || 2024;
  $('rCountries').checked = !!state.cf;
  $('rMinGen').value = state.mg;
}

let bound = false;
async function start() {
  $('error').hidden = true;
  $('loading').hidden = false;
  try {
    [meta, index] = await Promise.all([loadMeta(), loadIndex()]);
    byCode = new Map(index.map((e) => [e.code, e]));
    const { state: st, warnings } = decodeState(location.hash, new Set(byCode.keys()), [meta.yearMin, meta.yearMax]);
    state = st;
    notice(warnings);
    const nC = index.filter((e) => e.kind === 'country').length;
    $('metaLine').textContent = `${nC}개 나라 · ${meta.yearMin}–${meta.yearMax}년 · 원본 갱신 ${meta.dataUpdated} · Ember·Energy Institute via Our World in Data (CC BY 4.0)`;
    $('citation').textContent = meta.citation;
    $('dataNote').textContent = `데이터 버전: owid/energy-data 커밋 ${meta.commit.slice(0, 7)} (받은 날 ${meta.retrieved}). 재현 방법과 검증은 DATA.md 를 보세요.`;
    if (!bound) { bindControls(); setupTabs(); bound = true; }
    $('loading').hidden = true;
    showTab(state.t);
  } catch (e) {
    $('loading').hidden = true;
    showError(e);
  }
}

$('retry').addEventListener('click', start);
start();
