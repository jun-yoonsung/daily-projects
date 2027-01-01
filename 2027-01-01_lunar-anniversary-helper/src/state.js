// 기념일 목록 저장(localStorage)과 공유 주소 만들기·읽기.
import { validateAnniv, KINDS } from './anniv.js';

export const STORAGE_KEY = 'lunar-anniv:v1';
export const YEAR_CHOICES = [5, 10, 20];
const MAX_ITEMS = 50;

let seq = 0;
export function newId() {
  seq += 1;
  return `a${Date.now().toString(36)}${seq.toString(36)}`;
}

/** 바깥에서 들어온 값(저장·주소)을 안전한 기념일로. 틀린 항목은 버린다. */
export function sanitize(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const r of raw.slice(0, MAX_ITEMS)) {
    if (!r || typeof r !== 'object') continue;
    const a = {
      id: typeof r.id === 'string' && /^[a-z0-9]{1,24}$/.test(r.id) ? r.id : newId(),
      name: String(r.name ?? '').trim().slice(0, 30),
      kind: r.kind in KINDS ? r.kind : 'other',
      month: Number(r.month), day: Number(r.day), leap: !!r.leap, eve: !!r.eve,
    };
    if (Object.keys(validateAnniv(a)).length === 0) out.push(a);
  }
  return out;
}

const KIND_CODE = { birthday: 'b', memorial: 'm', other: 'o' };
const CODE_KIND = { b: 'birthday', m: 'memorial', o: 'other' };

const encName = (s) => encodeURIComponent(s).replace(/[.~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
function decName(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return '';
  }
}

/** 목록 → 주소 검색 문자열 값. 항목마다 "종류코드.월.일.윤달.전날.이름(퍼센트 인코딩)", 항목 사이는 "~". */
export function encodeList(list) {
  return list.map((a) => [KIND_CODE[a.kind], a.month, a.day, a.leap ? 1 : 0, a.eve ? 1 : 0, encName(a.name)].join('.')).join('~');
}

export function decodeList(s) {
  if (!s) return [];
  const raw = String(s).split('~').map((part) => {
    const [k, m, d, leap, eve, name = ''] = part.split('.');
    return { kind: CODE_KIND[k], month: Number(m), day: Number(d), leap: leap === '1', eve: eve === '1', name: decName(name) };
  });
  return sanitize(raw);
}

export function shareUrl(base, list, years) {
  const p = new URLSearchParams();
  p.set('a', encodeList(list));
  if (years !== 10) p.set('n', String(years));
  return `${base}#${p.toString()}`;
}

export function readHash(hash) {
  const p = new URLSearchParams(String(hash || '').replace(/^#/, ''));
  const n = Number(p.get('n'));
  return { list: p.has('a') ? decodeList(p.get('a')) : null, years: YEAR_CHOICES.includes(n) ? n : null };
}

export function loadSaved(storage) {
  try {
    const v = JSON.parse(storage.getItem(STORAGE_KEY) || 'null');
    if (!v) return { list: [], years: 10 };
    return { list: sanitize(v.list), years: YEAR_CHOICES.includes(v.years) ? v.years : 10 };
  } catch {
    return { list: [], years: 10 };
  }
}

export function save(storage, list, years) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ list, years }));
    return true;
  } catch {
    return false;
  }
}
