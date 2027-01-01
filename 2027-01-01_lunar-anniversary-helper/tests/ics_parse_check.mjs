// 선택 검사: 만든 ICS 를 실제 캘린더 파서(ical.js, MPL-2.0 — 저장소에 넣지 않음)로 읽어 날짜·제목을 대조한다.
// 실행: mkdir -p /tmp/icalchk && (cd /tmp/icalchk && npm i ical.js@2)  →  node tests/ics_parse_check.mjs /tmp/icalchk
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const ICAL = createRequire((process.argv[2] || '/tmp/icalchk') + '/')('ical.js');
const root = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
const { createCalendar } = await import(root + '/src/lunar.js');
const { upcoming } = await import(root + '/src/anniv.js');
const { buildIcs } = await import(root + '/src/export.js');
const fs = await import('node:fs');
const cal = createCalendar(JSON.parse(fs.readFileSync(root + '/data/lunar.json')));
const list = [
  { id: 'a1', name: '어머니 생신; 쉼표, 포함', kind: 'birthday', month: 3, day: 12, leap: false, eve: false },
  { id: 'a2', name: '할아버지 제사', kind: 'memorial', month: 11, day: 30, leap: false, eve: true },
  { id: 'a3', name: '윤달 생일', kind: 'birthday', month: 4, day: 5, leap: true, eve: false },
];
const items = list.flatMap((a) => upcoming(cal, a, '2027-01-01', 20).map((occ) => ({ anniv: a, occ })));
const comp = new ICAL.Component(ICAL.parse(buildIcs(items, '20270101T000000Z')));
const evs = comp.getAllSubcomponents('vevent').map((v) => new ICAL.Event(v));
let bad = 0;
evs.forEach((e, i) => {
  const it = items[i];
  if (e.startDate.toString() !== it.occ.observed || !e.startDate.isDate || !e.summary.startsWith(it.anniv.name)) bad++;
});
console.log(`ical.js 로 읽은 일정 ${evs.length}/${items.length}, 날짜·제목 불일치 ${bad}, 첫 제목: ${evs[0].summary}`);
