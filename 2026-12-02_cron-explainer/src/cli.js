// cronx 명령행 인터페이스. run(argv) 는 { code, stdout, stderr } 를 돌려준다(테스트 용이성).
import { parse, CronError } from './parse.js';
import { describe, explainFields } from './describe.js';
import {
  nextRuns, runsBetween, weekGrid, parseOffset, parseLocal, formatOffset, makeRun, UsageError,
} from './schedule.js';

export const HELP = `cronx — 크론 표현식 해석기

사용법:
  cronx explain <표현식>                    한국어 설명과 필드별 해석
  cronx next <표현식> [--count N] [--from 시각]  다음 실행 시각 N개 (기본 5, 최대 1000)
  cronx check <표현식>                      검증만 수행 (올바르면 종료 코드 0, 오류면 1)
  cronx between <표현식> <시작> <끝> [--limit N]  [시작, 끝) 구간 실행 횟수와 목록 (기본 표시 20)
  cronx week <표현식> [--from 날짜]          기준 날짜가 속한 주(월~일)의 7×24 히트맵

공통 옵션:
  --tz <±HH:MM|UTC>   벽시계 기준 UTC 오프셋 (기본 +09:00)
  --from <시각>        "YYYY-MM-DD HH:MM" 또는 "YYYY-MM-DD" (기본: 현재 시각)
  --json               JSON 으로 출력
  -h, --help           이 도움말

표현식: "분 시 일 월 요일" 5필드 또는 @yearly @annually @monthly @weekly @daily @midnight @hourly
종료 코드: 0 정상 / 1 표현식 오류 / 2 사용법 오류`;

const COMMANDS = new Set(['explain', 'next', 'check', 'between', 'week']);
const VALUE_OPTS = new Set(['--count', '--from', '--tz', '--limit']);

function parseArgs(argv) {
  const opts = { json: false, help: false };
  const pos = [];
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--json') opts.json = true;
    else if (a === '-h' || a === '--help') opts.help = true;
    else if (VALUE_OPTS.has(a)) {
      if (i + 1 >= argv.length) throw new UsageError(`${a} 옵션에 값이 필요합니다.`);
      opts[a.slice(2)] = argv[(i += 1)];
    } else if (a.startsWith('--') && a.includes('=') && VALUE_OPTS.has(a.split('=')[0])) {
      const [k, ...rest] = a.split('=');
      opts[k.slice(2)] = rest.join('=');
    } else if (a.startsWith('--')) throw new UsageError(`알 수 없는 옵션 '${a}' 입니다.`);
    else pos.push(a);
  }
  return { opts, pos };
}

function intOpt(value, name, def, min, max) {
  if (value === undefined) return def;
  if (!/^\d+$/.test(value) || Number(value) < min || Number(value) > max) {
    throw new UsageError(`--${name} 값 '${value}' 이(가) 올바르지 않습니다. ${min}~${max} 사이 정수를 쓰세요.`);
  }
  return Number(value);
}

function pad(s, n) {
  // 한글은 터미널에서 2칸을 차지하므로 표시 폭 기준으로 채운다
  const w = [...s].reduce((acc, ch) => acc + (/[ᄀ-ᇿ㄰-㆏가-힣]/.test(ch) ? 2 : 1), 0);
  return s + ' '.repeat(Math.max(1, n - w));
}

function header(desc, offsetMin, fromRun) {
  return `${desc}  (UTC${formatOffset(offsetMin)}${fromRun ? `, 기준 ${fromRun.local}` : ''})`;
}

function cellChar(n) {
  if (n === 0) return '.';
  if (n === 60) return '#';
  if (n >= 10) return '+';
  return String(n);
}

function execute(argv) {
  const { opts, pos } = parseArgs(argv);
  if (opts.help || pos.length === 0) {
    if (pos.length === 0 && !opts.help) throw new UsageError('명령이 필요합니다.');
    return { code: 0, out: HELP };
  }
  const [cmd, expr, ...rest] = pos;
  if (!COMMANDS.has(cmd)) throw new UsageError(`알 수 없는 명령 '${cmd}' 입니다.`);
  if (expr === undefined) throw new UsageError(`${cmd} 명령에는 크론 표현식이 필요합니다.`);
  const expectedRest = cmd === 'between' ? 2 : 0;
  if (rest.length !== expectedRest) {
    throw new UsageError(cmd === 'between'
      ? 'between 명령에는 <시작> <끝> 두 시각이 필요합니다.'
      : `인자가 너무 많습니다: ${rest.join(' ')} (표현식은 따옴표로 감싸세요)`);
  }

  const offsetMin = parseOffset(opts.tz);
  const count = intOpt(opts.count, 'count', 5, 1, 1000);
  const limit = intOpt(opts.limit, 'limit', 20, 0, 100000);
  const from = opts.from !== undefined ? parseLocal(opts.from, offsetMin) : new Date();

  const parsed = parse(expr); // CronError 는 바깥에서 처리
  const desc = describe(parsed);
  const tz = formatOffset(offsetMin);
  const base = { expression: parsed.source, normalized: parsed.normalized, description: desc };

  if (cmd === 'check') {
    if (opts.json) return { code: 0, out: JSON.stringify({ valid: true, ...base }, null, 2) };
    return { code: 0, out: `올바른 표현식입니다: ${desc}` };
  }

  if (cmd === 'explain') {
    const rows = explainFields(parsed);
    if (opts.json) return { code: 0, out: JSON.stringify({ ...base, fields: rows }, null, 2) };
    const lines = [desc, '', `${pad('필드', 8)}${pad('원문', 10)}해석`];
    for (const r of rows) lines.push(`${pad(r.name, 8)}${pad(r.raw, 10)}${r.meaning}`);
    return { code: 0, out: lines.join('\n') };
  }

  if (cmd === 'next') {
    const runs = nextRuns(parsed, { from, count, offsetMin });
    const fromRun = makeRun(from.getTime() + offsetMin * 60_000, offsetMin);
    if (opts.json) {
      return { code: 0, out: JSON.stringify({ ...base, timezone: tz, from: fromRun.iso, runs: runs.map((r) => r.iso) }, null, 2) };
    }
    const lines = [header(desc, offsetMin, fromRun)];
    if (runs.length === 0) lines.push('  실행 없음: 앞으로 29년 안에 이 표현식과 일치하는 시각이 없습니다(예: 2월 30일).');
    runs.forEach((r, i) => lines.push(`${String(i + 1).padStart(3)}. ${r.label}`));
    return { code: 0, out: lines.join('\n') };
  }

  if (cmd === 'between') {
    const start = parseLocal(rest[0], offsetMin);
    const end = parseLocal(rest[1], offsetMin);
    if (end.getTime() < start.getTime()) throw new UsageError('<끝> 시각이 <시작> 시각보다 앞섭니다.');
    const res = runsBetween(parsed, { from: start, to: end, offsetMin, limit });
    const s = makeRun(start.getTime() + offsetMin * 60_000, offsetMin);
    const e = makeRun(end.getTime() + offsetMin * 60_000, offsetMin);
    if (opts.json) {
      return { code: 0, out: JSON.stringify({ ...base, timezone: tz, start: s.iso, end: e.iso, total: res.total, truncated: res.truncated, runs: res.runs.map((r) => r.iso) }, null, 2) };
    }
    const lines = [header(desc, offsetMin), `기간 ${s.local} ~ ${e.local} (시작 포함, 끝 제외): 총 ${res.total}회${res.truncated ? ' 이상(집계 상한 도달)' : ''}`];
    res.runs.forEach((r, i) => lines.push(`${String(i + 1).padStart(3)}. ${r.label}`));
    if (res.total > res.runs.length) lines.push(`  … 외 ${res.total - res.runs.length}회`);
    return { code: 0, out: lines.join('\n') };
  }

  // week
  const wk = weekGrid(parsed, { from, offsetMin });
  if (opts.json) return { code: 0, out: JSON.stringify({ ...base, timezone: tz, days: wk.days, grid: wk.grid, total: wk.total }, null, 2) };
  const first = wk.days[0];
  const last = wk.days[6];
  const lines = [`${desc} — ${first.date}(${first.dow}) ~ ${last.date}(${last.dow}), 시간당 실행 횟수 (UTC${tz})`];
  lines.push(`${' '.repeat(10)}${Array.from({ length: 24 }, (_, h) => h % 10).join(' ')}`);
  wk.days.forEach((d, i) => {
    lines.push(`${d.date.slice(5)} ${d.dow}  ${wk.grid[i].map(cellChar).join(' ')}`);
  });
  lines.push(`합계 ${wk.total}회   (표시: . 없음, 1~9 횟수, + 10회 이상, # 매분 60회)`);
  return { code: 0, out: lines.join('\n') };
}

export function run(argv) {
  try {
    const { code, out } = execute(argv);
    return { code, stdout: `${out}\n`, stderr: '' };
  } catch (err) {
    if (err instanceof CronError) {
      if (argv.includes('--json') && argv[0] === 'check') {
        return { code: 1, stdout: `${JSON.stringify({ valid: false, error: err.message, field: err.field, token: err.token }, null, 2)}\n`, stderr: '' };
      }
      return { code: 1, stdout: '', stderr: `오류: ${err.message}\n` };
    }
    if (err instanceof UsageError) {
      return { code: 2, stdout: '', stderr: `사용법 오류: ${err.message}\n\n${HELP}\n` };
    }
    throw err;
  }
}
