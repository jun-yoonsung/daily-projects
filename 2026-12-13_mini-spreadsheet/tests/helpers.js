'use strict';
const M = require('../sheet.js');
/** 수식 하나를 빈 시트(또는 준비된 셀)에서 평가해 값 반환 */
function ev(formula, setup = {}) {
  const s = new M.Sheet();
  for (const [k, v] of Object.entries(setup)) s.setCell(k, v);
  s.setCell('Z50', formula);
  return s.getValue('Z50');
}
const code = (v) => (M.isErr(v) ? v.error : v);
module.exports = { M, ev, code };
