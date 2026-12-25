// SVG 선 그래프 (외부 라이브러리 없음). 키보드 ←/→·Home/End, 마우스/터치로 연도별 값 읽기.
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
};

/** 'YYYY-MM-DD' → 소수 연도 */
export const yearFrac = (d) => +d.slice(0, 4) + ((+d.slice(5, 7) - 1) * 30.4 + (+d.slice(8, 10) - 1)) / 365;

/** 연도 year 말 기준 시리즈 값(그해까지의 마지막 값). 없으면 null */
export function valueAtYear(points, year) {
  let lo = 0, hi = points.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid][0] < year + 1) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans < 0 ? null : points[ans][1];
}

/** 연도 눈금 간격: 눈금 사이가 minGap(px) 이상이 되는 가장 작은 "보기 좋은" 간격 */
export function yearStep(span, plotWidth, minGap = 46) {
  for (const s of [1, 2, 5, 10, 20, 25, 50]) if (span <= 0 || (s / span) * plotWidth >= minGap) return s;
  return 100;
}

/**
 * series: [{ name, color, points: [[소수 연도, 값], ...] }]
 * opts: { from, to, readout(HTMLElement), label, format(v) }
 */
export function lineChart(box, series, opts) {
  box.textContent = '';
  // 좁은 화면에서도 글자가 작아지지 않도록 실제 폭에 맞춘 좌표계
  const W = Math.max(320, Math.min(760, box.clientWidth || 760)), H = W < 500 ? 220 : 260, L = 46, R = 12, T = 12, B = 28;
  const from = opts.from, to = opts.to;
  let lo = Infinity, hi = -Infinity;
  for (const s of series) for (const [x, v] of s.points) if (x >= from) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  if (!isFinite(lo)) { box.innerHTML = '<p class="empty">표시할 기록이 없습니다.</p>'; if (opts.readout) opts.readout.textContent = ''; return; }
  const pad = Math.max(20, (hi - lo) * 0.08);
  lo = Math.floor((lo - pad) / 50) * 50; hi = Math.ceil((hi + pad) / 50) * 50;
  const X = (x) => L + ((x - from) / (to - from)) * (W - L - R);
  const Y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);

  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', tabindex: '0', 'aria-label': opts.label || '' }, box);
  const stepY = (hi - lo) > 800 ? 200 : (hi - lo) > 400 ? 100 : 50;
  for (let v = lo; v <= hi; v += stepY) {
    el('line', { x1: L, x2: W - R, y1: Y(v), y2: Y(v), stroke: '#e3e8e5' }, svg);
    el('text', { x: L - 6, y: Y(v) + 4, 'text-anchor': 'end', 'font-size': 11, fill: '#56625c' }, svg).textContent = v;
  }
  const span = to - from;
  const stepX = yearStep(span, W - L - R);
  for (let y = Math.ceil(from / stepX) * stepX; y <= to; y += stepX) {
    el('text', { x: X(y), y: H - 8, 'text-anchor': 'middle', 'font-size': 11, fill: '#56625c' }, svg).textContent = y;
  }
  for (const s of series) {
    const pts = s.points.filter((p) => p[0] >= from);
    if (!pts.length) continue;
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join('');
    el('path', { d, fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round' }, svg);
  }
  const mark = el('line', { y1: T, y2: H - B, stroke: '#17201c', 'stroke-dasharray': '3 3', visibility: 'hidden' }, svg);
  const dots = series.map((s) => el('circle', { r: 4, fill: s.color, stroke: '#fff', 'stroke-width': 1.5, visibility: 'hidden' }, svg));

  const y0 = Math.ceil(from), y1 = Math.floor(to);
  let cur = null;
  const fmt = opts.format || ((v) => Math.round(v));
  const show = (year) => {
    cur = Math.max(y0, Math.min(y1, year));
    const x = X(Math.min(cur + 1, to));
    mark.setAttribute('x1', x); mark.setAttribute('x2', x); mark.setAttribute('visibility', 'visible');
    const parts = [];
    series.forEach((s, i) => {
      const v = valueAtYear(s.points, cur);
      if (v == null) { dots[i].setAttribute('visibility', 'hidden'); parts.push(`${s.name} 기록 없음`); return; }
      dots[i].setAttribute('cx', x); dots[i].setAttribute('cy', Y(v)); dots[i].setAttribute('visibility', 'visible');
      parts.push(`${s.name} ${fmt(v)}`);
    });
    if (opts.readout) opts.readout.textContent = `${cur}년 말: ${parts.join(' · ')}`;
  };
  svg.addEventListener('keydown', (e) => {
    const map = { ArrowLeft: -1, ArrowRight: 1, PageUp: -10, PageDown: 10 };
    if (e.key in map) { show((cur ?? y1) + map[e.key]); e.preventDefault(); }
    else if (e.key === 'Home') { show(y0); e.preventDefault(); }
    else if (e.key === 'End') { show(y1); e.preventDefault(); }
  });
  const fromPointer = (e) => {
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    show(Math.floor(from + ((px - L) / (W - L - R)) * (to - from)));
  };
  svg.addEventListener('pointermove', fromPointer);
  svg.addEventListener('pointerdown', fromPointer);
  if (opts.readout) opts.readout.textContent = '';
  return { show };
}
