// 핵심 로직: 화면·네트워크와 무관한 순수 함수 모음 (Node 테스트 대상)

export const SOURCES = [
  { key: 'coal', ink: '#fff', ko: '석탄', color: '#4a4a4a', group: 'fossil' },
  { key: 'gas', ink: '#1c1f22', ko: '가스', color: '#d08a3c', group: 'fossil' },
  { key: 'oil', ink: '#fff', ko: '석유', color: '#8a5a33', group: 'fossil' },
  { key: 'nuclear', ink: '#fff', ko: '원자력', color: '#8268b3', group: 'nuclear' },
  { key: 'hydro', ink: '#fff', ko: '수력', color: '#336fae', group: 'renew' },
  { key: 'wind', ink: '#1c1f22', ko: '풍력', color: '#56b0a0', group: 'renew' },
  { key: 'solar', ink: '#1c1f22', ko: '태양광', color: '#e0bb32', group: 'renew' },
  { key: 'bio', ink: '#1c1f22', ko: '바이오', color: '#6f9440', group: 'renew' },
  { key: 'other', ink: '#1c1f22', ko: '기타 재생', color: '#a7c47a', group: 'renew' },
];
export const SOURCE_KEYS = SOURCES.map((s) => s.key);

// 지표: 순위·비교 선 그래프에서 고를 수 있는 값
export const METRICS = [
  { key: 'ci', ko: '탄소 집약도', unit: 'gCO₂e/kWh', digits: 0, desc: '전기 1kWh 를 만들 때 나오는 온실가스(수명 주기)' },
  { key: 'coal', ko: '석탄 비중', unit: '%', digits: 1 },
  { key: 'gas', ko: '가스 비중', unit: '%', digits: 1 },
  { key: 'fossil', ko: '화석연료 비중', unit: '%', digits: 1 },
  { key: 'nuclear', ko: '원자력 비중', unit: '%', digits: 1 },
  { key: 'renew', ko: '재생에너지 비중', unit: '%', digits: 1 },
  { key: 'solar', ko: '태양광 비중', unit: '%', digits: 1 },
  { key: 'wind', ko: '풍력 비중', unit: '%', digits: 1 },
  { key: 'hydro', ko: '수력 비중', unit: '%', digits: 1 },
  { key: 'lowc', ko: '저탄소 비중', unit: '%', digits: 1, desc: '재생에너지 + 원자력' },
  { key: 'pc', ko: '1인당 발전량', unit: 'kWh', digits: 0 },
  { key: 'gen', ko: '총발전량', unit: 'TWh', digits: 1 },
];
export const METRIC = Object.fromEntries(METRICS.map((m) => [m.key, m]));

const GROUPS = {
  fossil: ['coal', 'gas', 'oil'],
  renew: ['hydro', 'wind', 'solar', 'bio', 'other'],
  lowc: ['hydro', 'wind', 'solar', 'bio', 'other', 'nuclear'],
};

function sumOrNull(obj, keys) {
  let s = 0;
  for (const k of keys) {
    const v = obj[k];
    if (v === null || v === undefined) return null;
    s += v;
  }
  return s;
}

/** 한 해 요약(발전원 비중 %) 에 묶음 지표(화석·재생·저탄소)를 더해 돌려준다. */
export function withGroups(summary) {
  const out = { ...summary };
  // 원본 합계 값이 있으면 그것을, 없으면 구성 요소 합을 쓴다
  for (const [g, keys] of Object.entries(GROUPS)) {
    if (out[g] === undefined || out[g] === null) out[g] = sumOrNull(summary, keys);
  }
  return out;
}

/** 국가 시계열(열 지향)에서 i 번째 해의 요약을 만든다: 발전원 비중 %, 묶음 지표, 원값. */
export function rowAt(series, i) {
  const gen = series.gen[i];
  const s = { year: series.years[i], gen, ci: series.ci[i], pc: series.pc[i], twh: {} };
  for (const k of SOURCE_KEYS) {
    const v = series[k][i];
    s.twh[k] = v;
    s[k] = v === null || v === undefined || !gen ? null : (100 * v) / gen;
  }
  for (const g of Object.keys(GROUPS)) {
    const v = series[g] ? series[g][i] : null;
    s[g] = v === null || v === undefined || !gen ? null : (100 * v) / gen;
  }
  return withGroups(s);
}

/** 연도 → 인덱스 (없으면 -1) */
export function yearIndex(series, year) {
  return series.years.indexOf(year);
}

/** 지표 하나를 연도별 배열로: [{year, value}] (값 없는 해는 value=null) */
export function metricSeries(series, metric) {
  return series.years.map((year, i) => ({ year, value: rowAt(series, i)[metric] ?? null }));
}

/** 여러 나라 모두 총발전량 자료가 있는 가장 최근 해. 공통 연도가 없으면 null. */
export function commonLatestYear(seriesList) {
  if (!seriesList.length) return null;
  let common = new Set(seriesList[0].years);
  for (const s of seriesList.slice(1)) common = new Set(s.years.filter((y) => common.has(y)));
  return common.size ? Math.max(...common) : null;
}

const norm = (s) => String(s).toLowerCase().replace(/[\s·.,'()\-]/g, '');

/**
 * 흔히 쓰는 다른 이름(별칭). 데이터의 이름(i18n-iso-countries)이 공식 국명이라
 * "한국"·"대만"·"US" 처럼 사람들이 실제로 치는 말로는 찾지 못하던 문제를 막는다.
 */
export const ALIASES = {
  KOR: ['한국', '남한', '한국남한', 'rok', 'southkorea', 'republicofkorea'],
  PRK: ['조선', 'dprk', 'northkorea'],
  USA: ['us', 'usa', 'america', '미합중국', 'unitedstates'],
  GBR: ['uk', 'britain', 'greatbritain', '그레이트브리튼'],
  EU27: ['eu', '유럽연합', 'europeanunion'],
  TWN: ['대만', '타이완', 'taiwan'],
  CZE: ['체코', 'czechia'],
  MKD: ['북마케도니아', 'northmacedonia'],
  SWZ: ['에스와티니', 'eswatini'],
  TUR: ['튀르키예', 'turkiye'],
  COD: ['민주콩고', 'drc', '콩고민주공화국'],
  CIV: ['아이보리코스트', 'ivorycoast'],
  RUS: ['러시아'],
  CHN: ['중화인민공화국', 'prc'],
};
const ALIAS_OF = new Map();
for (const [code, list] of Object.entries(ALIASES)) for (const a of list) ALIAS_OF.set(norm(a), code);

/** 나라 검색: 코드·별칭 일치 > 이름 일치 > 이름 시작 > 이름 포함. 국가가 지역보다 앞. 최대 limit 개. */
export function search(index, query, limit = 8) {
  const q = norm(query);
  if (!q) return [];
  const aliasCode = ALIAS_OF.get(q);
  const scored = [];
  for (const e of index) {
    const ko = norm(e.ko), en = norm(e.en), code = e.code.toLowerCase();
    let score = -1;
    if (code === q || e.code === aliasCode) score = 0;
    else if (ko === q || en === q) score = 1;
    else if (ko.startsWith(q) || en.startsWith(q)) score = 2;
    else if (ko.includes(q) || en.includes(q)) score = 3;
    if (score >= 0) scored.push({ e, score: score * 2 + (e.kind === 'region' ? 1 : 0) });
  }
  scored.sort((a, b) => a.score - b.score || a.e.ko.localeCompare(b.e.ko, 'ko'));
  return scored.slice(0, limit).map((x) => x.e);
}

/**
 * 쉼표(, ， 、 ;)나 줄바꿈으로 나눈 여러 이름을 한꺼번에 해석한다(각 이름의 첫 검색 결과).
 * current: 이미 고른 코드, max: 최대 개수.
 * 돌려줌: add(추가할 항목), dup(이미 있거나 같은 입력에서 겹친 항목), unknown(못 찾은 말), over(한도 초과 항목)
 */
export function parseList(index, text, current, max) {
  const out = { add: [], dup: [], unknown: [], over: [] };
  const seen = new Set(current);
  for (const term of String(text).split(/[,，、;\n]+/).map((t) => t.trim()).filter(Boolean)) {
    const e = search(index, term, 1)[0];
    if (!e) out.unknown.push(term);
    else if (seen.has(e.code)) out.dup.push(e);
    else if (seen.size >= max) { out.over.push(e); seen.add(e.code); }
    else { out.add.push(e); seen.add(e.code); }
  }
  return out;
}

/**
 * 순위 계산.
 * yearData: {코드: 요약}, index: 목록, opts: {metric, dir:'desc'|'asc', countriesOnly, minGen}
 * 값이 없는 나라는 빠진다. 같은 값은 같은 순위(1,2,2,4).
 */
export function rank(yearData, index, { metric, dir = 'desc', countriesOnly = true, minGen = 0 }) {
  const rows = [];
  for (const e of index) {
    const s = yearData[e.code];
    if (!s) continue;
    if (countriesOnly && e.kind !== 'country') continue;
    if ((s.gen ?? 0) < minGen) continue;
    const v = withGroups(s)[metric];
    if (v === null || v === undefined) continue;
    rows.push({ code: e.code, ko: e.ko, en: e.en, kind: e.kind, value: v, gen: s.gen });
  }
  const sign = dir === 'asc' ? 1 : -1;
  rows.sort((a, b) => sign * (a.value - b.value) || a.ko.localeCompare(b.ko, 'ko'));
  let prev = null;
  rows.forEach((r, i) => {
    r.rank = prev !== null && r.value === prev.value ? prev.rank : i + 1;
    prev = r;
  });
  return rows;
}

/** 숫자 표시: 천 단위 쉼표, 자릿수 고정, null 은 '자료 없음' */
export function fmt(v, digits = 1) {
  if (v === null || v === undefined || Number.isNaN(v)) return '자료 없음';
  return v.toLocaleString('ko-KR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function fmtMetric(v, metric) {
  const m = METRIC[metric];
  if (v === null || v === undefined) return '자료 없음';
  return fmt(v, m.digits) + (m.unit === '%' ? '%' : ' ' + m.unit);
}

/** CSV: 첫 줄 출처 주석, 따옴표·쉼표·줄바꿈 이스케이프, UTF-8 BOM */
export function toCSV(header, rows, sourceLine) {
  const esc = (v) => {
    if (v === null || v === undefined) return '';
    const s = typeof v === 'number' ? String(Math.round(v * 1000) / 1000) : String(v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const lines = [];
  if (sourceLine) lines.push(esc('# ' + sourceLine));
  lines.push(header.map(esc).join(','));
  for (const r of rows) lines.push(r.map(esc).join(','));
  return '\ufeff' + lines.join('\r\n') + '\r\n';
}

/** 인용 문장 */
export function citeSentence(name, year, metric, value, citation) {
  const m = METRIC[metric];
  return `${name}의 ${year}년 ${m.ko}${hasBatchim(m.ko) ? '은' : '는'} ${fmtMetric(value, metric)}이다 ` +
    `(출처: ${citation}, CC BY 4.0).`;
}

export function hasBatchim(word) {
  const ch = word.charCodeAt(word.length - 1);
  if (ch < 0xac00 || ch > 0xd7a3) return false;
  return (ch - 0xac00) % 28 !== 0;
}

export const TABS = ['profile', 'compare', 'rank'];
export const DEFAULT_STATE = { t: 'profile', c: ['KOR'], y: null, m: 'ci', rm: 'coal', ry: null, cf: 1, mg: 0 };

/** 화면 상태 → URL 해시 */
export function encodeState(st) {
  const p = new URLSearchParams();
  p.set('t', st.t);
  p.set('c', st.c.join(','));
  if (st.y) p.set('y', String(st.y));
  p.set('m', st.m);
  p.set('rm', st.rm);
  if (st.ry) p.set('ry', String(st.ry));
  p.set('cf', st.cf ? '1' : '0');
  if (st.mg) p.set('mg', String(st.mg));
  // 쉼표는 해시에서 그대로 써도 안전하다: 공유 주소를 사람이 읽기 쉽게(c=KOR,JPN)
  return '#' + p.toString().replace(/%2C/gi, ',');
}

/**
 * URL 해시 → 상태. 알 수 없는 값은 버리고 warnings 에 적는다.
 * validCodes: Set, years: [min, max]
 */
export function decodeState(hash, validCodes, [yMin, yMax]) {
  const st = { ...DEFAULT_STATE, c: [...DEFAULT_STATE.c] };
  const warnings = [];
  const raw = String(hash || '').replace(/^#/, '');
  if (!raw) return { state: st, warnings };
  const p = new URLSearchParams(raw);
  const year = (k) => {
    if (!p.has(k)) return null;
    const v = Number(p.get(k));
    if (Number.isInteger(v) && v >= yMin && v <= yMax) return v;
    warnings.push(`연도 "${p.get(k)}" 는 자료 범위(${yMin}–${yMax}) 밖이라 무시했습니다.`);
    return null;
  };
  if (p.has('t')) {
    if (TABS.includes(p.get('t'))) st.t = p.get('t');
    else warnings.push(`알 수 없는 화면 "${p.get('t')}" 는 무시했습니다.`);
  }
  if (p.has('c')) {
    const codes = [];
    for (const c of p.get('c').split(',').map((x) => x.trim().toUpperCase()).filter(Boolean)) {
      if (!validCodes.has(c)) warnings.push(`알 수 없는 국가 코드 "${c}" 는 무시했습니다.`);
      else if (!codes.includes(c) && codes.length < 4) codes.push(c);
    }
    if (codes.length) st.c = codes;
  }
  st.y = year('y');
  st.ry = year('ry');
  for (const k of ['m', 'rm']) {
    if (!p.has(k)) continue;
    if (METRIC[p.get(k)]) st[k] = p.get(k);
    else warnings.push(`알 수 없는 지표 "${p.get(k)}" 는 무시했습니다.`);
  }
  if (p.has('cf')) st.cf = p.get('cf') === '0' ? 0 : 1;
  if (p.has('mg')) {
    const v = Number(p.get('mg'));
    st.mg = Number.isFinite(v) && v >= 0 ? v : 0;
  }
  return { state: st, warnings };
}

/** 변화 요약에 쓰는 지표(순서대로 화면에 나온다) */
export const CHANGE_KEYS = ['coal', 'gas', 'nuclear', 'renew', 'solar', 'wind', 'lowc', 'ci', 'gen'];

/**
 * year 와 span 년 전(그 해 자료가 없으면 그 뒤 가장 이른 해)을 비교한다.
 * 비중 지표는 %p 차이(diff), 탄소 집약도는 g 차이, 총발전량은 TWh 차이와 증감률(pct).
 * up/down: 비중이 가장 크게 늘어난/줄어든 발전원(동률이면 SOURCES 순서). 비교할 앞선 해가 없으면 null.
 */
export function changeSummary(series, year, span = 10) {
  const i1 = series.years.indexOf(year);
  if (i1 < 0) return null;
  const i0 = series.years.findIndex((y) => y >= year - span && y < year);
  if (i0 < 0) return null;
  const a = rowAt(series, i0), b = rowAt(series, i1);
  const items = CHANGE_KEYS.map((key) => {
    const va = a[key] ?? null, vb = b[key] ?? null;
    const diff = va === null || vb === null ? null : vb - va;
    const item = { key, ko: METRIC[key].ko, unit: METRIC[key].unit, a: va, b: vb, diff };
    if (key === 'gen') item.pct = diff === null || !va ? null : (100 * diff) / va;
    return item;
  });
  let up = null, down = null;
  for (const s of SOURCES) {
    if (a[s.key] === null || b[s.key] === null) continue;
    const d = b[s.key] - a[s.key];
    if (!up || d > up.diff) up = { key: s.key, ko: s.ko, diff: d };
    if (!down || d < down.diff) down = { key: s.key, ko: s.ko, diff: d };
  }
  if (up && up.diff <= 0) up = null;
  if (down && down.diff >= 0) down = null;
  return { from: a.year, to: b.year, items, up, down };
}

/** 은/는 */
export const topic = (word) => word + (hasBatchim(word) ? '은' : '는');

/** 고른 나라가 순위 표에서 빠진 이유(rank 와 같은 조건 순서로 판단) */
export function rankMissReason(ent, yearData, { metric, countriesOnly = true, minGen = 0 }) {
  const name = topic(ent.ko);
  const s = yearData[ent.code];
  if (!s) return `${name} 이 해 자료가 없습니다.`;
  if (countriesOnly && ent.kind !== 'country') return `${name} 지역이라 빠졌습니다. '국가만'을 끄면 순위에 나옵니다.`;
  if ((s.gen ?? 0) < minGen) return `${name} 총발전량(${fmt(s.gen ?? 0, 1)} TWh)이 최소 기준 ${fmt(minGen, minGen % 1 ? 1 : 0)} TWh 보다 작아 빠졌습니다.`;
  return `${name} 이 해 ${METRIC[metric].ko} 자료가 없습니다.`;
}
