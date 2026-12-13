'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { M } = require('./helpers');

test('JSON 왕복과 검증 (A17)', () => {
  const s = new M.Sheet();
  s.setCell('A1', '가계부'); s.setCell('B2', '1200'); s.setCell('B3', '=B2*2'); s.setCell('C1', '=1/0'); s.setCell('D4', '=SUM(B2:B3)');
  const json = JSON.stringify(s.toJSON());
  const t = M.Sheet.fromJSON(json);
  for (const k of s.keys()) {
    assert.equal(t.getRaw(k), s.getRaw(k));
    assert.equal(M.displayText(t.getValue(k)), M.displayText(s.getValue(k)));
  }
  assert.deepEqual(t.keys().sort(), s.keys().sort());
  const bad = [
    '{"version":1,"cells":{}}',
    '{"format":"minisheet","version":2,"cells":{}}',
    '{"format":"minisheet","version":1,"cells":{"AA1":"x"}}',
    '{"format":"minisheet","version":1,"cells":{"A1":5}}',
    '{"format":"minisheet","version":1}',
    '[1,2]',
    '{깨진',
  ];
  for (const b of bad) {
    assert.throws(() => s.load(b), (e) => /[가-힣]/.test(e.message), b);
    assert.equal(s.getRaw('B3'), '=B2*2', '실패해도 기존 시트 유지');
    assert.equal(s.getValue('D4'), 3600);
  }
});

test('CSV (A18)', () => {
  const s = new M.Sheet();
  s.setCell('A1', 'a,b'); s.setCell('B1', 'say "hi"'); s.setCell('C2', '=1/0'); s.setCell('A3', '줄\n바꿈'); s.setCell('B3', '=0.1+0.2');
  assert.equal(s.toCSV(), '"a,b","say ""hi""",\r\n,,#DIV/0!\r\n"줄\n바꿈",0.3,\r\n');
  assert.equal(new M.Sheet().toCSV(), '');
});
