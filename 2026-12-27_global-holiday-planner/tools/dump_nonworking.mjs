// core.js 의 근무 판정으로 나라별 "근무하지 않는 날" 목록을 JSON 으로 출력한다(validate_data.py 가 파이썬 결과와 비교).
// 실행: node tools/dump_nonworking.mjs > /tmp/nonworking.json
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { makeCountry, dayStatus, addDays } from '../src/core.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const index = JSON.parse(readFileSync(join(root, 'data/index.json'), 'utf8'));
const [y0, y1] = index.meta.years;
const out = {};
for (const info of index.countries) {
  const c = makeCountry(JSON.parse(readFileSync(join(root, 'data/c', `${info.code}.json`), 'utf8')), info);
  const off = [];
  let nodata = 0;
  for (let iso = `${y0}-01-01`; iso <= `${y1}-12-31`; iso = addDays(iso, 1)) {
    const s = dayStatus(c, iso);
    if (s.type === 'nodata') nodata++;
    else if (!s.working) off.push(iso);
  }
  out[info.code] = { off, nodata };
}
process.stdout.write(JSON.stringify(out));
