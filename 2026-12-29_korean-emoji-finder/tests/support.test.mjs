// 기기 지원 판별: 판정 규칙·서명·모의 캔버스로 판별기 흐름 확인.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judge, signature, createDetector, checkAll, SPLIT_RATIO } from '../src/support.js';

test('judge: 정상·갈라짐·흑백 대체·빈 그림', () => {
  const ok = { width: 30, sigA: 'x', sigB: 'x', blank: false };
  assert.deepEqual(judge(ok, 30), { ok: true, reason: 'ok' });
  assert.equal(judge({ ...ok, width: 30 * SPLIT_RATIO + 1 }, 30).reason, 'split');
  assert.equal(judge({ ...ok, width: 30 * 1.2 }, 30).ok, true);
  assert.equal(judge({ ...ok, sigB: 'y' }, 30).reason, 'mono');
  assert.equal(judge({ ...ok, blank: true }, 30).reason, 'blank');
  // 기준 폭을 못 재면(0) 폭 규칙은 건너뛴다
  assert.equal(judge({ ...ok, width: 999 }, 0).ok, true);
});

test('signature: 같은 그림은 같은 서명, 투명하면 blank, 작은 가장자리 차이는 무시', () => {
  const px = (arr) => Uint8ClampedArray.from(arr);
  const a = signature(px([255, 0, 0, 255, 0, 0, 0, 0]));
  const b = signature(px([250, 10, 5, 250, 0, 0, 0, 0]));
  const c = signature(px([0, 0, 255, 255, 0, 0, 0, 0]));
  assert.equal(a.sig, b.sig);
  assert.notEqual(a.sig, c.sig);
  assert.equal(a.blank, false);
  assert.equal(signature(px([0, 0, 0, 0, 0, 0, 0, 0])).blank, true);
});

// 모의 캔버스: '컬러'로 등록한 글자는 글자색과 무관한 그림, 그 밖은 글자색 그림. 폭은 글자 수 × 30.
function mockCanvas(colorSet) {
  return () => {
    let painted = null;
    const ctx = {
      font: '', textBaseline: '', textAlign: '', fillStyle: '#000',
      clearRect() { painted = null; },
      fillText(str) { painted = colorSet.has(str) ? [200, 150, 20, 255] : this.fillStyle === '#f00' ? [255, 0, 0, 255] : [0, 0, 255, 255]; },
      getImageData() { return { data: Uint8ClampedArray.from(painted ?? [0, 0, 0, 0]) }; },
      measureText(str) { return { width: colorSet.has(str) ? 30 : [...str.replace(/\u200d/g, '')].length * 30 }; },
    };
    return { getContext: () => ctx };
  };
}

test('createDetector: 컬러 글꼴에 있는 것만 보임, 갈라진 시퀀스·흑백 대체는 안 보임', async () => {
  const color = new Set(['\u{1F600}', '👍', '🧑‍🍳']);
  const d = createDetector({ makeCanvas: mockCanvas(color) });
  assert.equal(d.refWidth, 30);
  assert.equal(d.check('👍').ok, true);
  assert.equal(d.check('🧑‍🍳').ok, true); // 지원되는 ZWJ 시퀀스는 한 글자 폭
  assert.equal(d.check('\u{1FAEA}').reason, 'mono'); // 글꼴에 없는 새 이모지 → 코드 상자
  assert.equal(d.check('👍🏽').reason, 'split'); // 피부색 미지원 → 두 글자
  const m = await checkAll(d, ['👍', '\u{1FAEA}', '👍🏽'], { chunk: 2 });
  assert.deepEqual([...m.values()], [true, false, false]);
});
