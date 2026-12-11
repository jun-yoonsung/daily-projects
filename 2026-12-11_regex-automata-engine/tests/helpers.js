// 테스트 도우미: 시드 고정 난수, 무작위 패턴/문자열 생성, CLI 실행
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ATOMS = ['a', 'b', 'c', 'a', 'b', '.', '[ab]', '[^a]', '[a-b]', '\\d', '\\w', '\\s', '1', '\\n', '[b-c1]', '\\.'];

export function randomPattern(r, depth = 0) {
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const roll = r();
  if (depth > 3 || roll < 0.35) return pick(ATOMS);
  if (roll < 0.55) return randomPattern(r, depth + 1) + randomPattern(r, depth + 1);
  if (roll < 0.68) return '(' + randomPattern(r, depth + 1) + '|' + randomPattern(r, depth + 1) + ')';
  if (roll < 0.72) return '(?:' + randomPattern(r, depth + 1) + '|)';
  const base = randomPattern(r, depth + 1);
  const grp = base.length === 1 || /^(\[[^\]]*\]|\\.)$/.test(base) ? base : '(' + base + ')';
  const q = pick(['*', '+', '?', '{2}', '{0,2}', '{1,}', '{1,3}']);
  return grp + q;
}

export function randomString(r, maxLen = 8) {
  const chars = ['a', 'b', 'c', '1', ' ', '\n', '.', 'x'];
  const len = Math.floor(r() * (maxLen + 1));
  let s = '';
  for (let k = 0; k < len; k++) s += chars[Math.floor(r() * chars.length)];
  return s;
}

export function cli(args, opts = {}) {
  const p = spawnSync(process.execPath, [path.join(ROOT, 'bin/regexa.js'), ...args], { encoding: 'utf8', cwd: ROOT, ...opts });
  return { code: p.status, out: p.stdout, err: p.stderr };
}
