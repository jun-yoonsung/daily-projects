'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../rhythm.js');
const S = require('../synth.js');
const bits = s => [...s].map(c => (c === 'x' ? 1 : 0));
const txt = p => p.map(v => (v ? 'x' : '.')).join('');
let seed = 7; const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * n); };
function randomSong() {
  const tracks = Array.from({ length: 1 + rnd(6) }, () => {
    const n = 2 + rnd(31); let t = R.makeTrack(R.VOICES[rnd(8)].id, rnd(n + 1), n, rnd(n), rnd(101));
    for (let i = rnd(3); i > 0; i--) t = R.toggleStep(t, rnd(n));
    if (rnd(2)) t = R.withParam(t, 'rot', rnd(n));
    t.mute = rnd(2) === 1; return t;
  });
  return { bpm: 40 + rnd(181), swing: 50 + rnd(26), tracks };
}

test('알려진 리듬', () => { // Toussaint(2005) 표기
  const known = { '2,5': 'x.x..', '3,4': 'x.xx', '3,7': 'x.x.x..', '3,8': 'x..x..x.', '4,7': 'x.x.x.x', '4,9': 'x.x.x.x..', '4,11': 'x..x..x..x.',
    '5,6': 'x.xxxx', '5,7': 'x.xx.xx', '5,8': 'x.xx.xx.', '5,9': 'x.x.x.x.x', '5,12': 'x..x.x..x.x.', '5,16': 'x..x..x..x..x...',
    '7,8': 'x.xxxxxx', '7,12': 'x.xx.x.xx.x.', '7,16': 'x..x.x.x..x.x.x.', '9,16': 'x.xx.x.x.xx.x.x.' };
  for (const [kn, s] of Object.entries(known)) assert.equal(txt(R.euclid(...kn.split(',').map(Number))), s, kn);
});
test('생성 성질 전수', () => {
  for (let n = 2; n <= 32; n++) for (let k = 0; k <= n; k++) {
    const p = R.euclid(k, n); assert.equal(p.length, n); assert.equal(R.hits(p), k);
    if (!k) continue;
    assert.equal(p[0], 1);
    const on = p.flatMap((v, i) => v ? [i] : []), gaps = on.map((v, i) => (i + 1 < k ? on[i + 1] : n + on[0]) - v);
    assert.ok(Math.max(...gaps) - Math.min(...gaps) <= 1, `${k},${n}`);
  }
  assert.throws(() => R.euclid(5, 4), R.RhythmError);
});
test('고른 정도 전수 대조', () => {
  for (let n = 2; n <= 12; n++) for (let m = 0; m < 1 << n; m++) {
    const p = Array.from({ length: n }, (_, i) => m >> i & 1), k = R.hits(p); if (k < 2) continue;
    const e = R.euclid(k, n), d = R.chordSum(e) - R.chordSum(p);
    assert.ok(d > -1e-9, txt(p));
    assert.equal(Math.abs(d) < 1e-9, R.sameNecklace(p, e), txt(p));
  }
  assert.equal(R.evenness(bits('x.......')), 1);
});
test('회전', () => {
  const p = bits('x..x.');
  assert.equal(txt(R.rotate(p, 1)), '.x..x'); assert.equal(txt(R.rotate(p, -1)), '..x.x');
  assert.deepEqual(R.rotate(p, 5), p);
  let t = R.toggleStep(R.makeTrack('kick', 3, 8, 0), 1); const orig = t.pattern;
  for (let i = 1; i <= 8; i++) t = R.withParam(t, 'rot', t.rot + 1);
  assert.deepEqual(t.pattern, orig); assert.ok(t.custom);
});
test('트랙 편집', () => {
  const t = R.makeTrack('kick', 5, 8, 6);
  const u = R.withParam(t, 'steps', 4); assert.deepEqual([u.steps, u.hits, u.rot], [4, 4, 2]);
  assert.equal(R.withParam(t, 'steps', 99).steps, 32); assert.equal(R.withParam(t, 'hits', -1).hits, 0);
  const c = R.toggleStep(t, 0); assert.equal(c.custom, true); assert.equal(R.toggleStep(c, 0).custom, false);
  assert.equal(t.custom, false, '원본 불변');
});
test('주기와 폴리미터', () => {
  const song = { bpm: 120, swing: 50, tracks: [16, 12, 7].map((n, i) => R.makeTrack(R.VOICES[i].id, 3, n)) };
  assert.equal(R.cycleSteps(song), 336);
  for (let g = 0; g < 336; g++) assert.equal(R.hitsAt(song, g).length, song.tracks.filter(t => t.pattern[g % t.steps]).length);
  const odd = { bpm: 120, swing: 60, tracks: [R.makeTrack('kick', 2, 5)] };
  assert.equal(R.cycleSteps(odd), 10); assert.equal(R.cycleSteps({ ...odd, swing: 50 }), 5);
});
test('칸 시간과 스윙', () => {
  assert.equal(R.stepSeconds(0, 120, 50), 0.125);
  for (const sw of [50, 58, 75]) {
    assert.ok(Math.abs(R.stepSeconds(0, 97, sw) + R.stepSeconds(1, 97, sw) - 30 / 97) < 1e-12);
    assert.ok(Math.abs(R.stepSeconds(0, 97, sw) / (30 / 97) - sw / 100) < 1e-12);
    let t = 0; for (let g = 0; g < 50; g++) { assert.ok(Math.abs(R.stepTime(g, 97, sw) - t) < 1e-9); t += R.stepSeconds(g, 97, sw); }
  }
});
test('공유 주소 왕복', () => {
  for (let i = 0; i < 300; i++) { const s = randomSong(); assert.deepEqual(R.decodeSong('#' + R.encodeSong(s)), s, R.encodeSong(s)); }
  for (const p of R.PRESETS) assert.deepEqual(R.decodeSong(R.encodeSong(p.make())), p.make());
});
test('잘못된 주소', () => {
  for (const bad of ['', 'b=120&s=50', 'b=999&s=50&t=kick~3~8~0~80~0', 'b=120&s=50&t=piano~3~8~0~80~0', 'b=120&s=50&t=kick~9~8~0~80~0', 'b=120&s=50&t=kick~3~8~8~80~0',
    'b=120&s=50&t=kick~x~0~80~0', 'b=120&s=50&t=kick~3~8~0~80', 'b=120&s=50&t=kick~3~8~0~1e1~0', 'b=120&s=50&t=' + Array(7).fill('kick~3~8~0~80~0').join('!')])
    assert.throws(() => R.decodeSong(bad), e => e instanceof R.RhythmError && /[가-힣]/.test(e.message), bad);
});
test('리듬 이름', () => {
  assert.match(R.nameOf(R.euclid(3, 8)), /트레시요/); assert.match(R.nameOf(R.rotate(R.euclid(5, 8), 3)), /싱키요/);
  assert.equal(R.nameOf(bits('xxx.....')), '');
});
test('음색 합성', () => {
  for (const { id } of R.VOICES) for (const sr of [44100, 48000]) {
    const v = S.renderVoice(id, sr); let peak = 0, energy = 0;
    for (const x of v) { assert.ok(Number.isFinite(x)); peak = Math.max(peak, Math.abs(x)); energy += x * x; }
    assert.ok(peak <= 1 && peak > 0.5, id); assert.ok(energy > 1, id); assert.equal(Math.abs(v[v.length - 1]), 0);
  }
  delete require.cache[require.resolve('../synth.js')];
  assert.deepEqual(require('../synth.js').renderVoice('snare', 44100), S.renderVoice('snare', 44100));
});
test('이음매 없는 반복', () => {
  const sr = 8000, song = { bpm: 120, swing: 60, tracks: [R.makeTrack('openhat', 2, 5), R.makeTrack('kick', 3, 4, 1)] }, c = R.cycleSteps(song);
  const loop = S.mix(song, sr, 0, c, true), long = S.mix(song, sr, 0, c * 2, false);
  assert.equal(long.length, loop.length * 2);
  for (let i = 0; i < loop.length; i++) assert.ok(Math.abs(loop[i] - long[loop.length + i]) < 1e-6, 'i=' + i);
  song.tracks.forEach(t => { t.mute = true; });
  assert.ok(S.mix(song, sr, 0, c, true).every(x => x === 0));
});
test('WAV 헤더', () => {
  const b = S.encodeWav(new Float32Array([0, 1, -1, 2]), 44100), d = new DataView(b), s = (o) => Buffer.from(b, o, 4).toString();
  assert.equal(b.byteLength, 52); assert.deepEqual([s(0), s(8), s(12), s(36)], ['RIFF', 'WAVE', 'fmt ', 'data']);
  assert.equal(d.getUint32(4, true), 44); assert.equal(d.getUint32(24, true), 44100); assert.equal(d.getUint16(34, true), 16); assert.equal(d.getUint32(40, true), 8);
  assert.deepEqual([0, 1, 2, 3].map(i => d.getInt16(44 + i * 2, true)), [0, 32767, -32767, 32767]);
});
test('길이 제한', () => {
  const long = { bpm: 40, swing: 50, tracks: [31, 29, 23].map(n => R.makeTrack('clave', 3, n)) };
  const r = S.renderCycle(long, 8000); assert.ok(r.truncated); assert.ok(r.seconds <= 60 && r.seconds > 58);
  const p = S.renderCycle(R.PRESETS[0].make(), 8000); assert.equal(p.truncated, false);
  assert.ok(Math.abs(p.seconds - 60 / 104 * 4) < 1e-3); assert.ok(p.samples.every(x => Math.abs(x) <= 0.9501));
});
