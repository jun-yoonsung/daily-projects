/* 드럼 음색 합성 · 한 주기 믹스 · WAV 인코딩. 재생과 저장이 같은 표본을 쓴다. (브라우저: window.Synth, Node: require) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rhythm.js'));
  else root.Synth = factory(root.Rhythm);
})(typeof self !== 'undefined' ? self : this, function (R) {
  'use strict';
  var TAU = Math.PI * 2, MAX_SECONDS = 60;

  function noise(seed) { // xorshift32: 같은 시드면 늘 같은 잡음
    var x = seed | 0;
    return function () { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 2147483648 - 1; };
  }
  function highpass(cut, sr) {
    var a = Math.exp(-TAU * cut / sr), y = 0, px = 0;
    return function (x) { y = a * (y + x - px); px = x; return y; };
  }
  function square(ph) { return Math.sin(ph) + Math.sin(3 * ph) / 3 + Math.sin(5 * ph) / 5; }

  /* 각 음색: 길이(초)와 표본 함수 생성기. e(t, 감쇠시간) = 지수 감쇠 */
  function e(t, tau) { return Math.exp(-t / tau); }
  var DEFS = {
    kick: [0.45, function (sr) { var ph = 0; return function (t) { ph += TAU * (48 + 120 * e(t, 0.028)) / sr; return Math.sin(ph) * e(t, 0.13); }; }],
    snare: [0.28, function (sr) { var n = noise(11), h = highpass(1200, sr); return function (t) { return 0.7 * h(n()) * e(t, 0.06) + 0.5 * Math.sin(TAU * 190 * t) * e(t, 0.045); }; }],
    hat: [0.09, function (sr) { var n = noise(23), h = highpass(7000, sr); return function (t) { return h(n()) * e(t, 0.018); }; }],
    openhat: [0.4, function (sr) { var n = noise(37), h = highpass(6500, sr); return function (t) { return h(n()) * e(t, 0.1); }; }],
    clave: [0.14, function () { return function (t) { return (Math.sin(TAU * 2480 * t) + 0.3 * Math.sin(TAU * 3720 * t)) * e(t, 0.022); }; }],
    cowbell: [0.35, function () { return function (t) { return (square(TAU * 562 * t) + square(TAU * 845 * t)) * (0.6 * e(t, 0.02) + 0.4 * e(t, 0.09)); }; }],
    conga: [0.32, function (sr) { var ph = 0; return function (t) { ph += TAU * (205 + 60 * e(t, 0.015)) / sr; return (Math.sin(ph) + 0.25 * Math.sin(1.59 * ph)) * e(t, 0.075); }; }],
    shaker: [0.12, function (sr) { var n = noise(53), h = highpass(4500, sr); return function (t) { return h(n()) * Math.min(1, t / 0.02) * e(t, 0.03); }; }]
  };

  var cache = {};
  function renderVoice(id, sr) {
    var key = id + '@' + sr;
    if (cache[key]) return cache[key];
    var def = DEFS[id];
    if (!def) throw new R.RhythmError('알 수 없는 음색입니다: ' + id);
    var len = Math.round(def[0] * sr), out = new Float32Array(len), f = def[1](sr), peak = 0, i, v;
    var fade = Math.round(0.01 * sr);
    for (i = 0; i < len; i++) {
      v = f(i / sr) * Math.min(1, i / (0.0007 * sr)) * Math.min(1, (len - 1 - i) / fade); // 앞뒤 딱 소리 방지
      out[i] = v; peak = Math.max(peak, Math.abs(v));
    }
    for (i = 0; i < len; i++) out[i] *= 0.9 / peak;
    return (cache[key] = out);
  }
  function gainOf(vol) { return 0.6 * Math.pow(vol / 100, 1.5); }

  /* 전역 칸 [from, to) 를 렌더한다. wrap=true 면 끝을 넘는 울림을 앞에 더해 반복해도 이음매가 없다. */
  function mix(song, sr, from, to, wrap) {
    var t0 = R.stepTime(from, song.bpm, song.swing);
    var len = Math.round((R.stepTime(to, song.bpm, song.swing) - t0) * sr), out = new Float32Array(len);
    for (var g = from; g < to; g++) {
      var at = Math.round((R.stepTime(g, song.bpm, song.swing) - t0) * sr);
      R.hitsAt(song, g).forEach(function (t) {
        var v = renderVoice(t.voice, sr), gain = gainOf(t.vol);
        for (var i = 0; i < v.length; i++) {
          var p = at + i;
          if (p >= len) { if (!wrap) break; p %= len; }
          out[p] += v[i] * gain;
        }
      });
    }
    return out;
  }

  /* 한 주기를 렌더. 60초를 넘으면 그 안에 들어가는 칸까지만 자른다. */
  function renderCycle(song, sr) {
    var steps = R.cycleSteps(song), max = steps;
    if (R.stepTime(steps, song.bpm, song.swing) > MAX_SECONDS) {
      max = Math.floor(MAX_SECONDS / (60 / song.bpm / 2)) * 2;
    }
    var truncated = max < steps, samples = mix(song, sr, 0, max, !truncated), peak = 0, i;
    for (i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
    if (peak > 0.95) for (i = 0; i < samples.length; i++) samples[i] *= 0.95 / peak;
    return { samples: samples, truncated: truncated, seconds: samples.length / sr };
  }

  function encodeWav(samples, sr) {
    var n = samples.length, buf = new ArrayBuffer(44 + n * 2), d = new DataView(buf);
    function str(o, s) { for (var i = 0; i < s.length; i++) d.setUint8(o + i, s.charCodeAt(i)); }
    str(0, 'RIFF'); d.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
    d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
    d.setUint32(24, sr, true); d.setUint32(28, sr * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true);
    str(36, 'data'); d.setUint32(40, n * 2, true);
    for (var i = 0; i < n; i++) d.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), true);
    return buf;
  }

  return { MAX_SECONDS: MAX_SECONDS, renderVoice: renderVoice, gainOf: gainOf, mix: mix, renderCycle: renderCycle, encodeWav: encodeWav };
});
