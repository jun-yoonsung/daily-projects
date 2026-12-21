/* 리듬 핵심 로직: 화면·오디오와 무관한 순수 함수만 둔다. (브라우저: window.Rhythm, Node: require) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Rhythm = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var LIMITS = { minSteps: 2, maxSteps: 32, minTracks: 1, maxTracks: 6, minBpm: 40, maxBpm: 220, minSwing: 50, maxSwing: 75 };
  var VOICES = [
    { id: 'kick', name: '킥' }, { id: 'snare', name: '스네어' }, { id: 'hat', name: '닫힌 하이햇' }, { id: 'openhat', name: '열린 하이햇' },
    { id: 'clave', name: '클라베' }, { id: 'cowbell', name: '카우벨' }, { id: 'conga', name: '콩가' }, { id: 'shaker', name: '셰이커' }
  ];

  function RhythmError(message) { this.name = 'RhythmError'; this.message = message; this.stack = new Error(message).stack; }
  RhythmError.prototype = Object.create(Error.prototype);
  RhythmError.prototype.constructor = RhythmError;

  function isInt(v, lo, hi) { return typeof v === 'number' && Math.floor(v) === v && v >= lo && v <= hi; }
  function mod(a, n) { return ((a % n) + n) % n; }
  function gcd(a, b) { while (b) { var t = a % b; a = b; b = t; } return a; }
  function lcm(a, b) { return a / gcd(a, b) * b; }

  /* Bjorklund: [1]×k 와 [0]×(n-k) 묶음을 짝지어 붙이고, 남는 묶음이 1개 이하가 될 때까지 되풀이한다. */
  function euclid(k, n) {
    if (!isInt(n, 1, 1024)) throw new RhythmError('칸 수가 올바르지 않습니다: ' + n);
    if (!isInt(k, 0, n)) throw new RhythmError('타격 수는 0~' + n + ' 이어야 합니다: ' + k);
    var out = [], i;
    if (k === 0 || k === n) { for (i = 0; i < n; i++) out.push(k ? 1 : 0); return out; }
    var a = [], b = [];
    for (i = 0; i < k; i++) a.push([1]);
    for (i = 0; i < n - k; i++) b.push([0]);
    do {
      var m = Math.min(a.length, b.length), joined = [];
      for (i = 0; i < m; i++) joined.push(a[i].concat(b[i]));
      b = a.length > m ? a.slice(m) : b.slice(m);
      a = joined;
    } while (b.length > 1);
    return [].concat.apply([], a.concat(b));
  }

  /* r 칸 뒤로 민다: i 번 칸의 타격이 i+r 번 칸으로 간다. */
  function rotate(p, r) {
    var n = p.length;
    return p.map(function (_, i) { return p[mod(i - r, n)]; });
  }

  function hits(p) { return p.reduce(function (s, v) { return s + v; }, 0); }
  function toText(p) { return p.map(function (v) { return v ? 'x' : '-'; }).join(''); }

  /* 원 위 타격점들 사이 현 길이의 합 (지름 2 기준) */
  function chordSum(p) {
    var on = [], s = 0, i, j;
    p.forEach(function (v, i) { if (v) on.push(i); });
    for (i = 0; i < on.length; i++) for (j = i + 1; j < on.length; j++) s += 2 * Math.sin(Math.PI * (on[j] - on[i]) / p.length);
    return s;
  }
  /* 고른 정도 0~1. 비교할 타격 쌍이 없으면(0·1번) 1. */
  function evenness(p) {
    var k = hits(p);
    return k < 2 ? 1 : Math.min(1, chordSum(p) / chordSum(euclid(k, p.length)));
  }

  function sameNecklace(a, b) {
    if (a.length !== b.length) return false;
    var s = toText(a);
    return (s + s).indexOf(toText(b)) >= 0;
  }

  /* Toussaint(2005) "The Euclidean Algorithm Generates Traditional Musical Rhythms" 에 나온 대표 이름 */
  var NAMES = [
    [2, 5, '카피프 에 라말 (페르시아)'], [3, 4, '쿰비아 (콜롬비아)'], [3, 7, '루체니차 (불가리아)'], [3, 8, '트레시요 (쿠바)'],
    [4, 9, '악사크 (튀르키예)'], [5, 7, '나와크트 (아랍)'], [5, 8, '싱키요 (쿠바)'], [5, 9, '아그사그 사마이 (아랍)'],
    [5, 12, '벤다 손뼉 리듬 (남아프리카)'], [5, 16, '보사노바 (브라질)'], [7, 12, '벰베 종 리듬 (서아프리카)'], [7, 16, '삼바 (브라질)']
  ];
  function nameOf(p) {
    var k = hits(p);
    for (var i = 0; i < NAMES.length; i++) {
      if (NAMES[i][0] === k && NAMES[i][1] === p.length && sameNecklace(p, euclid(k, p.length))) return NAMES[i][2];
    }
    return '';
  }

  /* ---- 트랙과 곡 ---- */
  function makeTrack(voice, k, n, rot, vol) {
    var r = mod(rot || 0, n);
    return { voice: voice, hits: k, steps: n, rot: r, pattern: rotate(euclid(k, n), r), custom: false, vol: vol == null ? 80 : vol, mute: false };
  }
  function customTrack(voice, pattern, vol) {
    return { voice: voice, hits: hits(pattern), steps: pattern.length, rot: 0, pattern: pattern.slice(), custom: true, vol: vol == null ? 80 : vol, mute: false };
  }
  /* 타격·칸 수를 바꾸면 유클리드 리듬으로 다시 만들고, 회전은 현재 패턴(직접 고친 것 포함)을 돌린다. */
  function withParam(t, key, value) {
    var L = LIMITS, c = Object.assign({}, t);
    if (key === 'rot') {
      var r = mod(value, t.steps);
      c.pattern = rotate(t.pattern, r - t.rot); c.rot = r;
      return c;
    }
    if (key === 'steps') { c.steps = Math.max(L.minSteps, Math.min(L.maxSteps, value)); c.hits = Math.min(c.hits, c.steps); }
    if (key === 'hits') c.hits = Math.max(0, Math.min(c.steps, value));
    c.rot = mod(c.rot, c.steps); c.custom = false;
    c.pattern = rotate(euclid(c.hits, c.steps), c.rot);
    return c;
  }
  function toggleStep(t, i) {
    var c = Object.assign({}, t);
    c.pattern = t.pattern.slice(); c.pattern[i] = c.pattern[i] ? 0 : 1;
    c.hits = hits(c.pattern);
    c.custom = toText(c.pattern) !== toText(rotate(euclid(c.hits, c.steps), c.rot));
    return c;
  }

  function cycleSteps(song) {
    var c = song.tracks.reduce(function (a, t) { return lcm(a, t.steps); }, 1);
    return song.swing > 50 ? lcm(c, 2) : c;
  }
  /* 전역 칸 g 의 길이(초). 한 칸 = 16분음표. */
  function stepSeconds(g, bpm, swing) {
    var pair = 60 / bpm / 2;
    return pair * (g % 2 === 0 ? swing : 100 - swing) / 100;
  }
  function stepTime(g, bpm, swing) {
    return Math.floor(g / 2) * (60 / bpm / 2) + (g % 2 ? stepSeconds(0, bpm, swing) : 0);
  }
  function hitsAt(song, g) {
    return song.tracks.filter(function (t) { return !t.mute && t.vol > 0 && t.pattern[g % t.steps]; });
  }

  /* ---- 공유 주소 ---- */
  function encodeSong(s) {
    return 'b=' + s.bpm + '&s=' + s.swing + '&t=' + s.tracks.map(function (t) {
      var body = t.custom ? toText(t.pattern) + '~' + t.rot : [t.hits, t.steps, t.rot].join('~');
      return [t.voice, body, t.vol, t.mute ? 1 : 0].join('~');
    }).join('!');
  }
  function num(s, lo, hi, label) {
    if (!/^\d{1,3}$/.test(s || '') || !isInt(+s, lo, hi)) throw new RhythmError(label + ' 값은 ' + lo + '~' + hi + ' 이어야 합니다.');
    return +s;
  }
  function decodeSong(text) {
    var L = LIMITS, q = {};
    String(text).replace(/^#/, '').split('&').forEach(function (kv) { var i = kv.indexOf('='); if (i > 0) q[kv.slice(0, i)] = kv.slice(i + 1); });
    if (!q.t) throw new RhythmError('트랙 정보가 없습니다.');
    var parts = q.t.split('!');
    if (parts.length > L.maxTracks) throw new RhythmError('트랙은 ' + L.maxTracks + '개까지입니다.');
    return {
      bpm: num(q.b, L.minBpm, L.maxBpm, '템포'), swing: num(q.s, L.minSwing, L.maxSwing, '스윙'),
      tracks: parts.map(function (p) {
        var f = p.split('~'), t;
        if (!VOICES.some(function (v) { return v.id === f[0]; })) throw new RhythmError('알 수 없는 음색입니다: ' + f[0]);
        if (/^[x-]+$/.test(f[1] || '')) {
          if (f.length !== 5) throw new RhythmError('트랙 형식이 올바르지 않습니다.');
          num(String(f[1].length), L.minSteps, L.maxSteps, '칸 수');
          t = customTrack(f[0], f[1].split('').map(function (c) { return c === 'x' ? 1 : 0; }));
          t.rot = num(f[2], 0, t.steps - 1, '회전');
        } else {
          if (f.length !== 6) throw new RhythmError('트랙 형식이 올바르지 않습니다.');
          var n = num(f[2], L.minSteps, L.maxSteps, '칸 수');
          t = makeTrack(f[0], num(f[1], 0, n, '타격 수'), n, num(f[3], 0, n - 1, '회전'));
        }
        t.vol = num(f[f.length - 2], 0, 100, '음량');
        t.mute = num(f[f.length - 1], 0, 1, '음소거') === 1;
        return t;
      })
    };
  }

  function bits(s) { return s.split('').map(function (c) { return c === 'x' ? 1 : 0; }); }
  var PRESETS = [
    { id: 'tresillo', name: '트레시요', make: function () { return { bpm: 104, swing: 50, tracks: [makeTrack('clave', 3, 8, 0, 85), makeTrack('kick', 4, 16, 0, 90), makeTrack('hat', 8, 16, 2, 45)] }; } },
    { id: 'son', name: '손 클라베', make: function () { return { bpm: 96, swing: 50, tracks: [customTrack('clave', bits('x--x---x--x-x---'), 90), makeTrack('conga', 5, 16, 2, 70), makeTrack('kick', 3, 8, 0, 80), makeTrack('shaker', 16, 16, 0, 35)] }; } },
    { id: 'bossa', name: '보사노바', make: function () { return { bpm: 132, swing: 50, tracks: [makeTrack('clave', 5, 16, 0, 80), makeTrack('kick', 4, 16, 0, 80), makeTrack('hat', 8, 8, 0, 40), makeTrack('snare', 2, 16, 4, 35)] }; } },
    { id: 'bembe', name: '벰베 12박', make: function () { return { bpm: 150, swing: 50, tracks: [makeTrack('cowbell', 7, 12, 0, 65), makeTrack('conga', 5, 12, 1, 75), makeTrack('kick', 4, 12, 0, 85), makeTrack('shaker', 6, 12, 0, 40)] }; } },
    { id: 'swing', name: '스윙 하우스', make: function () { return { bpm: 122, swing: 62, tracks: [makeTrack('kick', 4, 16, 0, 95), makeTrack('snare', 2, 16, 4, 60), makeTrack('openhat', 4, 16, 2, 40), makeTrack('hat', 11, 16, 0, 40), makeTrack('cowbell', 5, 16, 3, 35)] }; } },
    { id: 'poly', name: '5·7·9 어긋남', make: function () { return { bpm: 110, swing: 50, tracks: [makeTrack('kick', 2, 5, 0, 85), makeTrack('conga', 3, 7, 0, 75), makeTrack('clave', 4, 9, 0, 65), makeTrack('hat', 4, 8, 0, 40)] }; } }
  ];

  return {
    LIMITS: LIMITS, VOICES: VOICES, NAMES: NAMES, PRESETS: PRESETS, RhythmError: RhythmError,
    euclid: euclid, rotate: rotate, hits: hits, toText: toText, chordSum: chordSum, evenness: evenness, sameNecklace: sameNecklace, nameOf: nameOf,
    makeTrack: makeTrack, customTrack: customTrack, withParam: withParam, toggleStep: toggleStep,
    cycleSteps: cycleSteps, stepSeconds: stepSeconds, stepTime: stepTime, hitsAt: hitsAt, encodeSong: encodeSong, decodeSong: decodeSong
  };
});
