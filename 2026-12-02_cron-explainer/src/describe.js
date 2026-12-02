// 파싱된 크론 표현식을 한국어 문장과 필드별 해석으로 바꾼다.
import { FIELDS } from './parse.js';
import { DOW_KO } from './schedule.js';

const ALL = { minute: 60, hour: 24, dom: 31, month: 12, dow: 7 };

function isAll(field, key) {
  return field.values.length === ALL[key];
}

/** 연속된 3개 이상은 a~b 로 묶은 조각 목록 */
function runs(values) {
  const out = [];
  let i = 0;
  while (i < values.length) {
    let j = i;
    while (j + 1 < values.length && values[j + 1] === values[j] + 1) j += 1;
    if (j - i >= 2) out.push([values[i], values[j]]);
    else for (let k = i; k <= j; k += 1) out.push([values[k], values[k]]);
    i = j + 1;
  }
  return out;
}

function listWithUnit(values, unit) {
  return runs(values).map(([a, b]) => (a === b ? `${a}${unit}` : `${a}${unit}~${b}${unit}`)).join(', ');
}

function dowList(values) {
  // 월요일부터 보이도록 일요일(0)을 맨 뒤로 보내 연속 구간을 찾는다
  const order = values.map((v) => (v === 0 ? 7 : v)).sort((a, b) => a - b);
  return runs(order).map(([a, b]) => (a === b ? DOW_KO[a % 7] : `${DOW_KO[a % 7]}~${DOW_KO[b % 7]}`)).join('·');
}

function stepOf(raw) {
  const m = /^\*\/(\d+)$/.exec(raw);
  return m ? Number(m[1]) : null;
}

function clock(h, m) {
  const mm = String(m).padStart(2, '0');
  if (h === 0 && m === 0) return '자정(0시 00분)';
  if (h === 12 && m === 0) return '정오(12시 00분)';
  if (h < 12) return `오전 ${h}시 ${mm}분`;
  return `오후 ${h === 12 ? 12 : h - 12}시 ${mm}분`;
}

function minutePhrase(f) {
  const step = stepOf(f.raw);
  if (isAll(f, 'minute')) return '매분';
  if (step) return `${step}분마다`;
  if (f.values.length === 1) return `매시 ${f.values[0]}분`;
  return `매시 ${listWithUnit(f.values, '분')}`;
}

function timePart(fields) {
  const { minute, hour } = fields;
  const hStep = stepOf(hour.raw);
  if (hour.values.length === 1 && minute.values.length === 1) return clock(hour.values[0], minute.values[0]);
  if (isAll(hour, 'hour')) return minutePhrase(minute);
  let hp;
  if (hStep) hp = `0시부터 ${hStep}시간마다`;
  else if (hour.values.length === 1) hp = `${hour.values[0]}시대에`;
  else {
    const r = runs(hour.values);
    hp = r.length === 1 && r[0][0] !== r[0][1] ? `${r[0][0]}시부터 ${r[0][1]}시까지` : listWithUnit(hour.values, '시');
  }
  let mp = minutePhrase(minute);
  if (hStep && minute.values.length === 1) mp = `${minute.values[0]}분`;
  else if (hour.values.length === 1 && mp.startsWith('매시 ')) mp = mp.slice(3);
  return `${hp} ${mp}`;
}

function dowPhrase(values) {
  const key = values.join(',');
  if (key === '1,2,3,4,5') return '평일(월~금)';
  if (key === '0,6') return '주말(토·일)';
  if (values.length === 1) return `매주 ${DOW_KO[values[0]]}요일`;
  return `${dowList(values)}요일`;
}

function datePart(fields) {
  const { dom, month, dow } = fields;
  const monthAll = isAll(month, 'month');
  const domR = !dom.star;
  const dowR = !dow.star;
  const monthStr = monthAll ? '' : listWithUnit(month.values, '월');
  const domStr = isAll(dom, 'dom') ? '매일' : listWithUnit(dom.values, '일');

  if (domR && dowR) {
    const dw = dowPhrase(dow.values).replace(/^매주 /, '');
    return `${monthAll ? '매월' : monthStr} ${domStr} 또는 ${dw}`;
  }
  if (domR) return `${monthAll ? '매월' : monthStr} ${domStr}`;
  if (dowR || !isAll(dow, 'dow') || !isAll(dom, 'dom')) {
    // '*'로 시작하지만 단계가 있는 경우(예: 일 '*/2')도 여기서 설명
    const parts = [];
    if (!monthAll) parts.push(`${monthStr} 중`);
    if (!isAll(dom, 'dom')) parts.push(`${domStr}`);
    if (!isAll(dow, 'dow')) parts.push(dowPhrase(dow.values));
    return parts.join(' ');
  }
  return monthAll ? '매일' : `${monthStr} 매일`;
}

export function describe(parsed) {
  const f = parsed.fields;
  const time = timePart(f);
  let date = datePart(f);
  // 시 필드가 전체이면 "매일 15분마다" 대신 "15분마다" 처럼 '매일'을 생략
  if (date === '매일' && isAll(f.hour, 'hour')) date = '';
  return [date, time].filter(Boolean).join(' ');
}

/** 필드별 해석 표: [{ key, name, raw, meaning }] */
export function explainFields(parsed) {
  const f = parsed.fields;
  const allWord = { minute: '매분', hour: '매시', dom: '매일', month: '매월', dow: '모든 요일' };
  return FIELDS.map(({ key, name }) => {
    const field = f[key];
    let meaning;
    if (isAll(field, key)) meaning = allWord[key];
    else if (key === 'dow') meaning = dowList(field.values);
    else meaning = listWithUnit(field.values, name === '분' ? '분' : name === '시' ? '시' : name === '일' ? '일' : '월');
    return { key, name, raw: field.raw, meaning };
  });
}
