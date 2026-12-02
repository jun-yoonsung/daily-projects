// 5필드 크론 표현식 파서 + 검증기
// 필드 순서: 분 시 일 월 요일

export class CronError extends Error {
  constructor(message, { field = null, token = null } = {}) {
    super(message);
    this.name = 'CronError';
    this.field = field;
    this.token = token;
  }
}

const MONTH_NAMES = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const DOW_NAMES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

export const FIELDS = [
  { key: 'minute', name: '분', min: 0, max: 59 },
  { key: 'hour', name: '시', min: 0, max: 23 },
  { key: 'dom', name: '일', min: 1, max: 31 },
  { key: 'month', name: '월', min: 1, max: 12, names: Object.fromEntries(MONTH_NAMES.map((n, i) => [n, i + 1])) },
  // 요일은 0~7 입력 허용(7 = 일요일), 내부에서는 0~6 으로 정규화
  { key: 'dow', name: '요일', min: 0, max: 7, starMax: 6, names: Object.fromEntries(DOW_NAMES.map((n, i) => [n, i])) },
];

export const MACROS = {
  '@yearly': '0 0 1 1 *',
  '@annually': '0 0 1 1 *',
  '@monthly': '0 0 1 * *',
  '@weekly': '0 0 * * 0',
  '@daily': '0 0 * * *',
  '@midnight': '0 0 * * *',
  '@hourly': '0 * * * *',
};

function josa(word) {
  return `'${word}'은(는)`;
}

function parseValue(token, spec) {
  if (/^\d+$/.test(token)) {
    const v = Number(token);
    if (v < spec.min || v > spec.max) {
      throw new CronError(
        `${spec.name} 필드의 ${josa(token)} 허용 범위(${spec.min}–${spec.max})를 벗어났습니다.`,
        { field: spec.key, token },
      );
    }
    return v;
  }
  const upper = token.toUpperCase();
  if (spec.names && Object.hasOwn(spec.names, upper)) return spec.names[upper];
  if (spec.names) {
    const list = Object.keys(spec.names).join(', ');
    throw new CronError(
      `${spec.name} 필드의 ${josa(token)} 알 수 없는 값입니다. 숫자(${spec.min}–${spec.max}) 또는 이름(${list})을 쓰세요.`,
      { field: spec.key, token },
    );
  }
  throw new CronError(
    `${spec.name} 필드의 ${josa(token)} 숫자가 아닙니다. ${spec.min}–${spec.max} 사이의 정수를 쓰세요.`,
    { field: spec.key, token },
  );
}

function parseItem(item, spec, raw) {
  if (item === '') {
    throw new CronError(`${spec.name} 필드 '${raw}'에 빈 항목이 있습니다(쉼표가 연속되거나 끝에 있음).`, { field: spec.key, token: raw });
  }
  const parts = item.split('/');
  if (parts.length > 2) {
    throw new CronError(`${spec.name} 필드의 ${josa(item)} '/'를 두 번 이상 썼습니다.`, { field: spec.key, token: item });
  }
  const [base, stepStr] = parts;
  let step = 1;
  if (stepStr !== undefined) {
    if (!/^\d+$/.test(stepStr) || Number(stepStr) === 0) {
      throw new CronError(
        `${spec.name} 필드의 단계 ${josa(stepStr)} 올바르지 않습니다. 1 이상의 정수여야 합니다.`,
        { field: spec.key, token: item },
      );
    }
    step = Number(stepStr);
  }

  let lo;
  let hi;
  if (base === '*') {
    lo = spec.min;
    hi = spec.starMax ?? spec.max;
  } else if (base.includes('-')) {
    const rp = base.split('-');
    if (rp.length !== 2 || rp[0] === '' || rp[1] === '') {
      throw new CronError(`${spec.name} 필드의 범위 ${josa(base)} 올바르지 않습니다. 'a-b' 형식으로 쓰세요.`, { field: spec.key, token: base });
    }
    lo = parseValue(rp[0], spec);
    hi = parseValue(rp[1], spec);
    if (lo > hi) {
      throw new CronError(
        `${spec.name} 필드의 범위 ${josa(base)} 시작값이 끝값보다 큽니다(${lo} > ${hi}).`,
        { field: spec.key, token: base },
      );
    }
  } else {
    lo = parseValue(base, spec);
    // 'a/n' 은 a부터 최댓값까지 n 간격
    hi = stepStr !== undefined ? (spec.starMax ?? spec.max) : lo;
    if (stepStr !== undefined && lo > hi) hi = lo; // 요일 '7/2' 같은 경우
  }
  const out = [];
  for (let v = lo; v <= hi; v += step) out.push(v);
  return out;
}

export function parseField(raw, spec) {
  const set = new Set();
  for (const item of raw.split(',')) {
    for (const v of parseItem(item, spec, raw)) set.add(spec.key === 'dow' && v === 7 ? 0 : v);
  }
  return {
    raw,
    values: [...set].sort((a, b) => a - b),
    // vixie-cron 규칙: 필드가 '*' 로 시작하면 "제한 없음"으로 보고 일·요일 OR 판정에서 제외
    star: raw.startsWith('*'),
  };
}

export function normalize(expression) {
  if (typeof expression !== 'string') throw new CronError('표현식은 문자열이어야 합니다.');
  const src = expression.trim();
  if (src === '') throw new CronError('표현식이 비어 있습니다.');
  if (src.startsWith('@')) {
    const key = src.toLowerCase();
    if (!Object.hasOwn(MACROS, key)) {
      throw new CronError(
        `지원하지 않는 매크로 '${src}'입니다. 사용 가능: ${Object.keys(MACROS).join(', ')}`,
        { token: src },
      );
    }
    return MACROS[key];
  }
  return src.split(/\s+/).join(' ');
}

export function parse(expression) {
  const normalized = normalize(expression);
  const parts = normalized.split(' ');
  if (parts.length !== 5) {
    throw new CronError(
      `필드는 5개여야 합니다(현재 ${parts.length}개). 순서: 분 시 일 월 요일`,
      { token: expression.trim() },
    );
  }
  const fields = {};
  FIELDS.forEach((spec, i) => {
    fields[spec.key] = parseField(parts[i], spec);
  });
  return { source: expression.trim(), normalized, fields };
}
