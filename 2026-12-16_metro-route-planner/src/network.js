'use strict';
// 노선 데이터 로드·검증, 역 이름 정규화·찾기, 연결성 검사.

class DataError extends Error {
  constructor(errors) {
    super(errors.join('\n'));
    this.name = 'DataError';
    this.errors = errors;
  }
}

class NameError extends Error {
  constructor(message, suggestions = []) {
    super(message);
    this.name = 'NameError';
    this.suggestions = suggestions;
  }
}

/** 역 이름 정규화: 앞뒤·중간 공백 제거, 끝의 "역" 접미사 제거(이름이 "역" 하나뿐이면 유지). */
function normalizeName(name) {
  let s = String(name).replace(/\s+/g, '');
  if (s.length > 1 && s.endsWith('역')) s = s.slice(0, -1);
  return s;
}

const isPosNum = (x) => typeof x === 'number' && Number.isFinite(x) && x > 0;

/** 원시 JSON 객체를 검증하고 모든 문제를 모아 반환한다. */
function validateRaw(raw) {
  const errors = [];
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return ['최상위 값은 객체여야 합니다.'];
  }
  if (!Array.isArray(raw.lines) || raw.lines.length === 0) {
    errors.push("'lines' 는 노선이 하나 이상 있는 배열이어야 합니다.");
    return errors;
  }
  if (raw.defaultTransfer !== undefined && !isPosNum(raw.defaultTransfer)) {
    errors.push(`'defaultTransfer' 는 양수여야 합니다: ${JSON.stringify(raw.defaultTransfer)}`);
  }
  const ids = new Set();
  const allStations = new Set();
  raw.lines.forEach((line, li) => {
    const label = line && (line.name || line.id) ? `노선 '${line.name || line.id}'` : `노선 #${li + 1}`;
    if (!line || typeof line !== 'object') { errors.push(`${label}: 객체가 아닙니다.`); return; }
    if (line.id === undefined || line.id === null || String(line.id) === '') errors.push(`${label}: 'id' 가 없습니다.`);
    else if (ids.has(String(line.id))) errors.push(`${label}: 노선 id '${line.id}' 가 중복됩니다.`);
    else ids.add(String(line.id));
    if (!Array.isArray(line.stations)) { errors.push(`${label}: 'stations' 배열이 없습니다.`); return; }
    const names = line.stations.map((s) => (typeof s === 'string' ? normalizeName(s) : ''));
    names.forEach((n, i) => { if (!n) errors.push(`${label}: ${i + 1}번째 역 이름이 비어 있거나 문자열이 아닙니다.`); });
    const loop = !!line.loop;
    const minStations = loop ? 3 : 2;
    if (names.length < minStations) errors.push(`${label}: ${loop ? '순환선은' : '노선은'} 역이 ${minStations}개 이상이어야 합니다(현재 ${names.length}개).`);
    const seen = new Set();
    for (const n of names) {
      if (!n) continue;
      if (seen.has(n)) errors.push(`${label}: 역 '${n}' 이(가) 한 노선에 두 번 나옵니다.`);
      seen.add(n);
      allStations.add(n);
    }
    const need = loop ? names.length : names.length - 1;
    if (!Array.isArray(line.times)) {
      errors.push(`${label}: 'times' 배열이 없습니다.`);
    } else {
      if (line.times.length !== need) {
        errors.push(`${label}: 역 ${names.length}개${loop ? '(순환)' : ''}에는 구간 시간 ${need}개가 필요하지만 ${line.times.length}개입니다.`);
      }
      line.times.forEach((t, i) => {
        if (!isPosNum(t)) {
          const a = names[i] || `역${i + 1}`;
          const b = names[(i + 1) % Math.max(names.length, 1)] || `역${i + 2}`;
          errors.push(`${label}: 구간 ${i + 1}(${a}→${b}) 시간은 양수여야 합니다: ${JSON.stringify(t)}`);
        }
      });
    }
  });
  if (raw.transfers !== undefined) {
    if (raw.transfers === null || typeof raw.transfers !== 'object' || Array.isArray(raw.transfers)) {
      errors.push("'transfers' 는 {역: 분} 객체여야 합니다.");
    } else {
      for (const [k, v] of Object.entries(raw.transfers)) {
        const n = normalizeName(k);
        if (!allStations.has(n)) errors.push(`환승 시간: 역 '${k}' 은(는) 어느 노선에도 없습니다.`);
        if (!isPosNum(v)) errors.push(`환승 시간: 역 '${k}' 의 값은 양수여야 합니다: ${JSON.stringify(v)}`);
      }
    }
  }
  return errors;
}

/** 검증 후 정규화된 노선망 객체를 만든다. 문제가 있으면 DataError. */
function loadNetwork(raw) {
  const errors = validateRaw(raw);
  if (errors.length) throw new DataError(errors);
  const lines = raw.lines.map((l) => ({
    id: String(l.id),
    name: l.name ? String(l.name) : `${l.id}호선`,
    color: typeof l.color === 'string' ? l.color : '#888888',
    loop: !!l.loop,
    stations: l.stations.map(normalizeName),
    times: l.times.slice(),
  }));
  const transfers = {};
  for (const [k, v] of Object.entries(raw.transfers || {})) transfers[normalizeName(k)] = v;
  const stationLines = new Map(); // 역 → [노선 id] (데이터 순서)
  for (const l of lines) {
    for (const s of l.stations) {
      if (!stationLines.has(s)) stationLines.set(s, []);
      stationLines.get(s).push(l.id);
    }
  }
  const lineById = new Map(lines.map((l) => [l.id, l]));
  return {
    city: raw.city ? String(raw.city) : '이름 없는 도시',
    defaultTransfer: raw.defaultTransfer === undefined ? 4 : raw.defaultTransfer,
    transfers,
    lines,
    lineById,
    stationLines,
    stations: [...stationLines.keys()],
  };
}

function transferTime(net, station) {
  return Object.prototype.hasOwnProperty.call(net.transfers, station) ? net.transfers[station] : net.defaultTransfer;
}

/** 레벤슈타인 편집 거리. */
function editDistance(a, b) {
  const A = [...a], B = [...b];
  let prev = Array.from({ length: B.length + 1 }, (_, j) => j);
  for (let i = 1; i <= A.length; i++) {
    const cur = [i];
    for (let j = 1; j <= B.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[B.length];
}

/** 이름과 가까운 역 후보(편집 거리 ≤ max(1, 길이/2), 부분 문자열 포함) 최대 3개. */
function suggest(net, name, limit = 3) {
  const n = normalizeName(name);
  const scored = [];
  for (const s of net.stations) {
    const d = editDistance(n, s);
    const sub = n.length >= 1 && (s.includes(n) || n.includes(s));
    const limitD = Math.max(1, Math.floor(Math.max([...n].length, [...s].length) / 2));
    if (d <= limitD || sub) scored.push([sub ? Math.min(d, 1) : d, s]);
  }
  scored.sort((x, y) => x[0] - y[0] || x[1].localeCompare(y[1], 'ko'));
  return scored.slice(0, limit).map((x) => x[1]);
}

/** 역 이름을 노선망의 역으로 해석한다. 없으면 제안을 담은 NameError. */
function resolveStation(net, name) {
  const n = normalizeName(name);
  if (net.stationLines.has(n)) return n;
  const sug = suggest(net, name);
  const msg = `역 '${String(name).trim()}'을(를) 찾을 수 없습니다.` + (sug.length ? ` 혹시: ${sug.join(', ')}?` : '');
  throw new NameError(msg, sug);
}

/** 노선 id 또는 이름(예: "2", "2호선", "공항선")으로 노선 찾기. */
function resolveLine(net, key) {
  const k = String(key).replace(/\s+/g, '');
  for (const l of net.lines) if (l.id === k || l.name === k) return l;
  for (const l of net.lines) if (`${l.id}호선` === k) return l;
  const names = net.lines.map((l) => `${l.name}(${l.id})`).join(', ');
  throw new NameError(`노선 '${key}' 을(를) 찾을 수 없습니다. 노선: ${names}`);
}

/** 역 단위 연결 요소(노선으로 이어진 역 묶음) 목록. 큰 묶음 먼저. */
function components(net) {
  const parent = new Map(net.stations.map((s) => [s, s]));
  const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  for (const l of net.lines) for (let i = 1; i < l.stations.length; i++) {
    const a = find(l.stations[i - 1]), b = find(l.stations[i]);
    if (a !== b) parent.set(a, b);
  }
  const groups = new Map();
  for (const s of net.stations) {
    const r = find(s);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(s);
  }
  return [...groups.values()].sort((a, b) => b.length - a.length);
}

module.exports = {
  DataError, NameError, normalizeName, validateRaw, loadNetwork, transferTime,
  editDistance, suggest, resolveStation, resolveLine, components,
};
