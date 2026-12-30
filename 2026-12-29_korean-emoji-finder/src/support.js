// 이 기기에서 이모지가 컬러 이모지로 제대로 보이는지 판별한다.
// 원리: 캔버스에 이모지를 두 가지 글자색(빨강·파랑)으로 그린다.
//  (1) 컬러 이모지 글꼴의 그림은 글자색을 무시하므로 두 그림이 같다. 글꼴에 없어 네모(□)·코드 상자·흑백 기호로
//      대신 그려지면 글자색을 따르므로 두 그림이 달라진다 → 'mono'.
//  (2) 글자 폭이 기준 이모지(😀)보다 훨씬 넓으면 여러 글자로 갈라진 것(ZWJ·피부색·국기 미지원) → 'split'.
//  (3) 아무것도 안 그려지면 → 'blank'.
// 판정 규칙(judge)·서명(signature)은 순수 함수라 Node 테스트에서 모의 측정값으로 확인한다. 그리기는 브라우저에서만.

/** 갈라졌다고 볼 폭 비율. 지원되는 이모지는 기준 폭의 0.8~1.2배, 두 글자로 갈라지면 2배 안팎. */
export const SPLIT_RATIO = 1.5;

/**
 * 측정값 하나를 판정한다.
 * m: { width, sigA, sigB, blank } — 이 이모지의 글자 폭, 빨강·파랑으로 그린 그림 서명, 빈 그림 여부
 * refWidth: 기준 이모지 폭
 * 반환: { ok: boolean, reason: 'ok'|'blank'|'split'|'mono' }
 */
export function judge(m, refWidth) {
  if (m.blank) return { ok: false, reason: 'blank' };
  if (refWidth > 0 && m.width > refWidth * SPLIT_RATIO) return { ok: false, reason: 'split' };
  if (m.sigA !== m.sigB) return { ok: false, reason: 'mono' };
  return { ok: true, reason: 'ok' };
}

/** 픽셀 RGBA 배열 → 짧은 서명(빈 그림 여부 포함). 반투명 가장자리 차이를 줄이려고 값을 4단계로 묶는다. */
export function signature(data) {
  let h1 = 0x811c9dc5;
  let h2 = 0;
  let blank = true;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] >> 6;
    if (a) blank = false;
    const v = ((data[i] >> 6) << 6) | ((data[i + 1] >> 6) << 4) | ((data[i + 2] >> 6) << 2) | a;
    h1 = Math.imul(h1 ^ v, 0x01000193) >>> 0;
    h2 = (h2 * 31 + v) >>> 0;
  }
  return { sig: h1.toString(36) + '.' + h2.toString(36), blank };
}

export const REF_EMOJI = '\u{1F600}';

/**
 * 브라우저용 판별기. makeCanvas(size) 는 { getContext('2d') } 가 있는 캔버스를 돌려주는 함수(기본: document 캔버스).
 * 같은 문자열은 한 번만 그린다.
 */
export function createDetector({ font = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji","Segoe UI Symbol",sans-serif', size = 24, makeCanvas } = {}) {
  const S = Math.ceil(size * 1.5);
  const canvas = makeCanvas ? makeCanvas(S) : Object.assign(document.createElement('canvas'), { width: S, height: S });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.font = `${size}px ${font}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  const draw = (str, color) => {
    ctx.clearRect(0, 0, S, S);
    ctx.fillStyle = color;
    ctx.fillText(str, S / 2, S / 2);
    return signature(ctx.getImageData(0, 0, S, S).data);
  };
  const measure = (str) => {
    const a = draw(str, '#f00');
    const b = draw(str, '#00f');
    return { width: ctx.measureText(str).width, sigA: a.sig, sigB: b.sig, blank: a.blank && b.blank };
  };
  const refWidth = measure(REF_EMOJI).width;
  const cache = new Map();
  return {
    refWidth,
    check(str) {
      let r = cache.get(str);
      if (!r) { r = judge(measure(str), refWidth); cache.set(str, r); }
      return r;
    },
  };
}

/**
 * 여러 문자열을 쪼개서 판별(화면이 멈추지 않게 덩어리마다 양보). onProgress(done, total).
 * 반환: Map<문자열, boolean>
 */
export async function checkAll(detector, strs, { chunk = 150, onProgress = () => {} } = {}) {
  const out = new Map();
  for (let i = 0; i < strs.length; i += chunk) {
    for (const s of strs.slice(i, i + chunk)) out.set(s, detector.check(s).ok);
    onProgress(Math.min(i + chunk, strs.length), strs.length);
    await new Promise((r) => setTimeout(r, 0));
  }
  return out;
}
