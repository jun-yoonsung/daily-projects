// SVG 차트: 외부 라이브러리 없이 직접 그린다.
const NS = 'http://www.w3.org/2000/svg';

function el(name, attrs = {}, parent) {
  const n = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
}

function niceMax(v) {
  if (!(v > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

function yearTicks(y0, y1) {
  const span = y1 - y0;
  const step = span > 30 ? 10 : span > 12 ? 5 : span > 5 ? 2 : 1;
  const out = [];
  for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) out.push(y);
  return out;
}

function frame(svg, { W, H, M, x, y, yTicks, yFmt, years }) {
  const g = el('g', { class: 'axis' }, svg);
  for (const t of yTicks) {
    el('line', { x1: M.l, x2: W - M.r, y1: y(t), y2: y(t), class: 'grid' }, g);
    const tx = el('text', { x: M.l - 6, y: y(t) + 4, 'text-anchor': 'end' }, g);
    tx.textContent = yFmt(t);
  }
  for (const t of yearTicks(years[0], years[years.length - 1])) {
    const tx = el('text', { x: x(t), y: H - M.b + 16, 'text-anchor': 'middle' }, g);
    tx.textContent = t;
  }
}

/**
 * 발전원 비중 누적 영역 차트.
 * rows: [{year, coal, gas, ...(%)}], sources: [{key, ko, color}], markYear
 */
export function stackedArea(svg, rows, sources, { markYear, onPick, readout } = {}) {
  svg.replaceChildren();
  const W = 640, H = 260, M = { l: 40, r: 12, t: 10, b: 26 };
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const years = rows.map((r) => r.year);
  if (years.length < 2) {
    const t = el('text', { x: W / 2, y: H / 2, 'text-anchor': 'middle', class: 'empty' }, svg);
    t.textContent = '추이를 그릴 만큼 자료가 없습니다';
    return;
  }
  const x = (yr) => M.l + ((yr - years[0]) / (years[years.length - 1] - years[0])) * (W - M.l - M.r);
  const y = (v) => H - M.b - (v / 100) * (H - M.t - M.b);
  frame(svg, { W, H, M, x, y, yTicks: [0, 25, 50, 75, 100], yFmt: (t) => t + '%', years });
  const base = rows.map(() => 0);
  for (const s of sources) {
    const top = rows.map((r, i) => base[i] + (r[s.key] ?? 0));
    if (top.every((v, i) => v - base[i] < 0.01)) { top.forEach((v, i) => (base[i] = v)); continue; }
    let d = '';
    rows.forEach((r, i) => { d += (i ? 'L' : 'M') + x(r.year).toFixed(1) + ',' + y(Math.min(top[i], 100)).toFixed(1); });
    for (let i = rows.length - 1; i >= 0; i--) d += 'L' + x(rows[i].year).toFixed(1) + ',' + y(Math.min(base[i], 100)).toFixed(1);
    const p = el('path', { d: d + 'Z', fill: s.color, class: 'area' }, svg);
    const ti = el('title', {}, p);
    ti.textContent = s.ko;
    top.forEach((v, i) => (base[i] = v));
  }
  if (markYear && years.includes(markYear)) {
    el('line', { x1: x(markYear), x2: x(markYear), y1: M.t, y2: H - M.b, class: 'mark' }, svg);
  }
  if (readout) attachReadout(svg, { years, x, M, H, W, readout, onPick, start: markYear });
}

/**
 * 여러 나라 지표 선 그래프. series: [{name, color, points:[{year, value}]}]
 */
export function lineChart(svg, series, { fmtY = String, markYear, readout } = {}) {
  svg.replaceChildren();
  const W = 640, H = 260, M = { l: 52, r: 12, t: 10, b: 26 };
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const pts = series.flatMap((s) => s.points.filter((p) => p.value !== null));
  if (!pts.length) {
    const t = el('text', { x: W / 2, y: H / 2, 'text-anchor': 'middle', class: 'empty' }, svg);
    t.textContent = '이 지표는 고른 나라에 자료가 없습니다';
    return;
  }
  const y0 = Math.min(...pts.map((p) => p.year)), y1 = Math.max(...pts.map((p) => p.year));
  const vmax = niceMax(Math.max(...pts.map((p) => p.value)));
  const x = (yr) => M.l + (y1 === y0 ? 0.5 : (yr - y0) / (y1 - y0)) * (W - M.l - M.r);
  const y = (v) => H - M.b - (v / vmax) * (H - M.t - M.b);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * vmax);
  const yrs = [];
  for (let yy = y0; yy <= y1; yy++) yrs.push(yy);
  frame(svg, { W, H, M, x, y, yTicks: ticks, yFmt: fmtY, years: yrs.length > 1 ? yrs : [y0, y0 + 1] });
  if (markYear && markYear >= y0 && markYear <= y1) {
    el('line', { x1: x(markYear), x2: x(markYear), y1: M.t, y2: H - M.b, class: 'mark' }, svg);
  }
  for (const s of series) {
    let d = '', pen = false;
    for (const p of s.points) {
      if (p.value === null) { pen = false; continue; }
      d += (pen ? 'L' : 'M') + x(p.year).toFixed(1) + ',' + y(p.value).toFixed(1);
      pen = true;
    }
    const path = el('path', { d, stroke: s.color, class: 'line' }, svg);
    el('title', {}, path).textContent = s.name;
    const last = [...s.points].reverse().find((p) => p.value !== null);
    if (last) el('circle', { cx: x(last.year), cy: y(last.value), r: 3, fill: s.color }, svg);
  }
  if (readout) attachReadout(svg, { years: yrs, x, M, H, W, readout, start: markYear });
}

/**
 * 값 읽기: 마우스를 올리거나(포인터) 차트에 포커스 후 ←/→ 키로 연도를 옮기면
 * 안내선을 그리고 readout(year) 로 그 해의 값을 알려 준다. onPick 이 있으면 클릭/Enter 로 그 해를 고른다.
 */
function attachReadout(svg, { years, x, M, H, W, readout, onPick, start }) {
  const guide = el('line', { y1: M.t, y2: H - M.b, class: 'guide', visibility: 'hidden' }, svg);
  let cur = years.includes(start) ? start : years[years.length - 1];
  const show = (yr) => {
    cur = yr;
    guide.setAttribute('x1', x(yr));
    guide.setAttribute('x2', x(yr));
    guide.setAttribute('visibility', 'visible');
    readout(yr);
  };
  const nearest = (ev) => {
    const r = svg.getBoundingClientRect();
    const px = ((ev.clientX - r.left) / r.width) * W;
    let best = years[0];
    for (const yr of years) if (Math.abs(x(yr) - px) < Math.abs(x(best) - px)) best = yr;
    return best;
  };
  svg.tabIndex = 0;
  svg.onpointermove = (ev) => show(nearest(ev));
  svg.onpointerleave = () => guide.setAttribute('visibility', 'hidden');
  svg.onfocus = () => show(cur);
  svg.onblur = () => guide.setAttribute('visibility', 'hidden');
  svg.onkeydown = (ev) => {
    const i = years.indexOf(cur);
    if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
      ev.preventDefault();
      const j = Math.min(years.length - 1, Math.max(0, i + (ev.key === 'ArrowRight' ? 1 : -1)));
      show(years[j]);
    } else if (ev.key === 'Enter' && onPick) {
      ev.preventDefault();
      onPick(cur);
    }
  };
  svg.style.cursor = onPick ? 'pointer' : 'crosshair';
  svg.onclick = onPick ? (ev) => onPick(nearest(ev)) : null;
}
