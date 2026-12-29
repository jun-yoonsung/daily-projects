// 공유 주소(# 뒤)와 저장소(localStorage) 상태. 순수 함수 + 안전한 저장소 감싸기.

export const DEFAULT_STATE = { q: '', g: null, v: null, tone: 0, e: null };

/** '#q=고양이&g=3&v=11&tone=3&e=1F408' → 상태. 잘못된 값은 기본값으로. */
export function parseHash(hash, { groupIds = [], versions = [], hexSet = null } = {}) {
  const s = { ...DEFAULT_STATE };
  const p = new URLSearchParams(String(hash || '').replace(/^#/, ''));
  const q = p.get('q');
  if (q) s.q = q.slice(0, 100);
  const g = Number(p.get('g'));
  if (p.has('g') && groupIds.includes(g)) s.g = g;
  const v = Number(p.get('v'));
  if (p.has('v') && versions.includes(v)) s.v = v;
  const t = Number(p.get('tone'));
  if (Number.isInteger(t) && t >= 1 && t <= 5) s.tone = t;
  const e = p.get('e');
  if (e && (!hexSet || hexSet.has(e))) s.e = e;
  return s;
}

export function toHash(s) {
  const p = new URLSearchParams();
  if (s.q) p.set('q', s.q);
  if (s.g != null) p.set('g', String(s.g));
  if (s.v != null) p.set('v', String(s.v));
  if (s.tone) p.set('tone', String(s.tone));
  if (s.e) p.set('e', s.e);
  const str = p.toString();
  return str ? '#' + str : '';
}

/** 최근 목록에 앞에서 추가(중복 제거, 최대 n개). */
export function pushRecent(list, item, n = 24) {
  return [item, ...list.filter((x) => x !== item)].slice(0, n);
}

export function toggleIn(list, item) {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

const PREFIX = 'kef:';
export function load(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw == null) return fallback;
    const v = JSON.parse(raw);
    return v ?? fallback;
  } catch {
    return fallback;
  }
}
export function save(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* 저장소를 쓸 수 없는 환경(사생활 보호 모드 등)에서는 저장만 건너뛴다. */
  }
}
