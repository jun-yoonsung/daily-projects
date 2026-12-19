/*
 * fourier.js — 푸리에 에피사이클 수학 모듈 (화면 코드와 분리, 외부 의존성 없음)
 * 브라우저에서는 window.Fourier, Node.js 에서는 require('./fourier.js') 로 사용한다.
 *
 * 표기: 점 (x, y) 를 복소수 z = x + i·y 로 본다.
 *   c_k = (1/N) Σ_{n=0}^{N-1} z_n · e^{-2πi k n / N}     (k = -⌊N/2⌋ … ⌈N/2⌉-1)
 *   z(t) = c_0 + Σ_{선택된 k≠0} c_k · e^{2πi k t}         (t ∈ [0, 1))
 * 원 하나 = 성분 하나: 반지름 |c_k|, 초기 각도 arg(c_k), 한 바퀴(t: 0→1) 동안 k 번 회전.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Fourier = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var TAU = Math.PI * 2;

  function FourierError(message) {
    var e = new Error(message);
    e.name = 'FourierError';
    return e;
  }

  function isFinitePoint(p) {
    return p && typeof p.x === 'number' && typeof p.y === 'number' && isFinite(p.x) && isFinite(p.y);
  }

  /**
   * 닫힌 곡선으로 보고(마지막 점 → 첫 점 구간 포함) 호 길이 기준 n 개의 균일 표본을 만든다.
   * 연속 중복 점(그리고 첫 점과 같은 마지막 점)은 무시한다.
   */
  function resample(points, n) {
    if (!Array.isArray(points)) throw FourierError('점 목록이 배열이 아닙니다.');
    n = n === undefined ? 256 : n;
    if (!(Number.isInteger(n) && n >= 2)) throw FourierError('표본 수는 2 이상의 정수여야 합니다.');
    var pts = [];
    for (var i = 0; i < points.length; i++) {
      var p = points[i];
      if (!isFinitePoint(p)) throw FourierError((i + 1) + '번째 점의 좌표가 올바르지 않습니다.');
      var last = pts[pts.length - 1];
      if (last && last.x === p.x && last.y === p.y) continue;
      pts.push({ x: p.x, y: p.y });
    }
    if (pts.length > 1 && pts[0].x === pts[pts.length - 1].x && pts[0].y === pts[pts.length - 1].y) pts.pop();
    if (pts.length < 2) throw FourierError('서로 다른 점이 2개 이상 필요합니다.');

    // 누적 호 길이 (닫는 구간 포함)
    var m = pts.length;
    var cum = new Array(m + 1);
    cum[0] = 0;
    for (var j = 0; j < m; j++) {
      var a = pts[j], b = pts[(j + 1) % m];
      cum[j + 1] = cum[j] + Math.hypot(b.x - a.x, b.y - a.y);
    }
    var total = cum[m];
    if (!(total > 0)) throw FourierError('곡선의 길이가 0 입니다.');

    var out = new Array(n);
    var seg = 0;
    for (var s = 0; s < n; s++) {
      var target = (total * s) / n;
      while (seg < m - 1 && cum[seg + 1] <= target) seg++;
      var len = cum[seg + 1] - cum[seg];
      var f = len > 0 ? (target - cum[seg]) / len : 0;
      var p0 = pts[seg], p1 = pts[(seg + 1) % m];
      out[s] = { x: p0.x + (p1.x - p0.x) * f, y: p0.y + (p1.y - p0.y) * f };
    }
    return out;
  }

  /** 중심 주파수 표현 DFT. 반환: [{k, re, im, amp, phase}] (k 오름차순) */
  function dft(samples) {
    var N = samples.length;
    if (N < 1) throw FourierError('표본이 비어 있습니다.');
    var kMin = -Math.floor(N / 2), kMax = Math.ceil(N / 2) - 1;
    var out = [];
    for (var k = kMin; k <= kMax; k++) {
      var re = 0, im = 0;
      for (var n = 0; n < N; n++) {
        // 각도는 (k·n mod N) 으로 줄여서 계산해 큰 N 에서도 반올림 오차를 줄인다.
        var r = ((k * n) % N + N) % N;
        var ang = (-TAU * r) / N;
        var c = Math.cos(ang), s = Math.sin(ang);
        var x = samples[n].x, y = samples[n].y;
        re += x * c - y * s;
        im += x * s + y * c;
      }
      re /= N; im /= N;
      out.push({ k: k, re: re, im: im, amp: Math.hypot(re, im), phase: Math.atan2(im, re) });
    }
    return out;
  }

  /** 진폭 내림차순, 같으면 |k| 오름차순, 그래도 같으면 양수 k 먼저 (결정적). */
  function sortByAmplitude(coeffs) {
    return coeffs.slice().sort(function (a, b) {
      var scale = Math.max(a.amp, b.amp, 1e-300);
      if (Math.abs(a.amp - b.amp) > 1e-12 * scale) return b.amp - a.amp;
      if (Math.abs(a.k) !== Math.abs(b.k)) return Math.abs(a.k) - Math.abs(b.k);
      return b.k - a.k;
    });
  }

  /**
   * 점 목록을 분석한다.
   * 반환: { n, c0:{x,y}, comps:[정렬된 k≠0 성분], maxK, energy, suffix }
   * suffix[K] = 상위 K 개를 쓰고 남은(제외된) 성분들의 진폭 제곱합 → 파스발 정리로 오차² 과 같다.
   */
  function analyze(points, n) {
    var samples = resample(points, n === undefined ? 256 : n);
    var coeffs = dft(samples);
    var c0 = null, rest = [];
    for (var i = 0; i < coeffs.length; i++) {
      if (coeffs[i].k === 0) c0 = coeffs[i]; else rest.push(coeffs[i]);
    }
    var comps = sortByAmplitude(rest);
    var suffix = new Array(comps.length + 1);
    suffix[comps.length] = 0;
    for (var j = comps.length - 1; j >= 0; j--) suffix[j] = suffix[j + 1] + comps[j].amp * comps[j].amp;
    return {
      n: samples.length,
      samples: samples,
      c0: { x: c0.re, y: c0.im },
      comps: comps,
      maxK: comps.length,
      energy: suffix[0],
      suffix: suffix
    };
  }

  function clampK(analysis, K) {
    K = Math.floor(K);
    if (!(K >= 0)) K = 0;
    return Math.min(K, analysis.maxK);
  }

  /** 상위 K 개 성분으로 t 에서의 점을 복원한다. */
  function reconstructPoint(analysis, K, t) {
    K = clampK(analysis, K);
    var x = analysis.c0.x, y = analysis.c0.y;
    for (var i = 0; i < K; i++) {
      var c = analysis.comps[i];
      var ang = TAU * c.k * t;
      var cs = Math.cos(ang), sn = Math.sin(ang);
      x += c.re * cs - c.im * sn;
      y += c.re * sn + c.im * cs;
    }
    return { x: x, y: y };
  }

  /** 상위 K 개 성분으로 곡선 전체(m 점)를 복원한다. */
  function reconstruct(analysis, K, m) {
    m = m || analysis.n;
    var out = new Array(m);
    for (var i = 0; i < m; i++) out[i] = reconstructPoint(analysis, K, i / m);
    return out;
  }

  /** 시각 t 의 에피사이클 목록: [{k, cx, cy, r, ex, ey}] — 각 원의 중심은 이전 원의 끝점. */
  function epicycles(analysis, K, t) {
    K = clampK(analysis, K);
    var x = analysis.c0.x, y = analysis.c0.y;
    var circles = new Array(K);
    for (var i = 0; i < K; i++) {
      var c = analysis.comps[i];
      var ang = TAU * c.k * t;
      var cs = Math.cos(ang), sn = Math.sin(ang);
      var nx = x + c.re * cs - c.im * sn;
      var ny = y + c.re * sn + c.im * cs;
      circles[i] = { k: c.k, cx: x, cy: y, r: c.amp, ex: nx, ey: ny };
      x = nx; y = ny;
    }
    return { circles: circles, end: { x: x, y: y } };
  }

  /** 상위 K 개 성분을 쓸 때의 RMS 오차(절대값). 파스발: sqrt(제외 성분 진폭² 합). */
  function rmsError(analysis, K) {
    return Math.sqrt(Math.max(0, analysis.suffix[clampK(analysis, K)]));
  }

  /** 곡선 크기(중심 기준 RMS 반지름) 대비 상대 오차(%). */
  function errorPercent(analysis, K) {
    if (!(analysis.energy > 0)) return 0;
    return (100 * rmsError(analysis, K)) / Math.sqrt(analysis.energy);
  }

  /** 오차가 pct% 이하가 되는 최소 K. */
  function minKForError(analysis, pct) {
    for (var K = 0; K <= analysis.maxK; K++) {
      if (errorPercent(analysis, K) <= pct) return K;
    }
    return analysis.maxK;
  }

  /** 계수 JSON 내보내기용 객체 */
  function toJSON(analysis) {
    var coeffs = [{ k: 0, re: analysis.c0.x, im: analysis.c0.y }];
    for (var i = 0; i < analysis.comps.length; i++) {
      var c = analysis.comps[i];
      coeffs.push({ k: c.k, re: c.re, im: c.im });
    }
    return { format: 'fourier-epicycles', version: 1, n: analysis.n, coefficients: coeffs };
  }

  // ---------- 프리셋 도형 (좌표 범위 약 [-1, 1], y 아래 방향 = 화면 좌표) ----------
  function sampleParam(fn, count) {
    var pts = [];
    for (var i = 0; i < count; i++) pts.push(fn((TAU * i) / count));
    return pts;
  }

  function polygon(vertices) {
    return vertices.map(function (v) { return { x: v[0], y: v[1] }; });
  }

  var PRESETS = [
    {
      id: 'heart', name: '하트',
      make: function () {
        return sampleParam(function (t) {
          var x = 16 * Math.pow(Math.sin(t), 3);
          var y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
          return { x: x / 17, y: -y / 17 + 0.1 };
        }, 400);
      }
    },
    {
      id: 'star', name: '별',
      make: function () {
        var v = [];
        for (var i = 0; i < 10; i++) {
          var r = i % 2 === 0 ? 0.95 : 0.4;
          var a = -Math.PI / 2 + (i * Math.PI) / 5;
          v.push([r * Math.cos(a), r * Math.sin(a) + 0.05]);
        }
        return polygon(v);
      }
    },
    {
      id: 'infinity', name: '무한대 ∞',
      make: function () {
        return sampleParam(function (t) {
          var d = 1 + Math.sin(t) * Math.sin(t);
          return { x: (0.95 * Math.cos(t)) / d, y: (0.95 * Math.sin(t) * Math.cos(t)) / d };
        }, 400);
      }
    },
    {
      id: 'square', name: '사각형',
      make: function () { return polygon([[-0.75, -0.75], [0.75, -0.75], [0.75, 0.75], [-0.75, 0.75]]); }
    },
    {
      id: 'flower', name: '꽃 (5잎 장미 곡선)',
      make: function () {
        return sampleParam(function (t) {
          var th = t / 2; // r = cos(5θ) 는 θ ∈ [0, π) 에서 한 번 닫힌다
          var r = 0.9 * Math.cos(5 * th);
          return { x: r * Math.cos(th), y: r * Math.sin(th) };
        }, 500);
      }
    },
    {
      id: 'fish', name: '물고기',
      make: function () {
        return sampleParam(function (t) {
          var x = Math.cos(t) - (Math.sin(t) * Math.sin(t)) / Math.SQRT2;
          var y = Math.cos(t) * Math.sin(t);
          return { x: x * 0.85 + 0.15, y: y * 0.85 };
        }, 400);
      }
    },
    {
      id: 'note', name: '음표 ♪',
      make: function () {
        // 머리(타원 반 바퀴) + 기둥 + 깃발을 한 붓 윤곽으로
        // 머리: 오른쪽 끝(기둥이 붙는 점)에서 시작해 타원을 한 바퀴 돈다
        var pts = [];
        for (var i = 0; i <= 48; i++) {
          var a = (i / 48) * Math.PI * 2;
          pts.push({ x: -0.1 + 0.3 * Math.cos(a), y: 0.6 - 0.2 * Math.sin(a) });
        }
        pts.push({ x: 0.2, y: -0.85 });
        pts.push({ x: 0.55, y: -0.6 });
        pts.push({ x: 0.55, y: -0.38 });
        pts.push({ x: 0.27, y: -0.58 });
        pts.push({ x: 0.27, y: 0.62 });
        return pts;
      }
    }
  ];

  function presetPoints(id) {
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) return PRESETS[i].make();
    throw FourierError('알 수 없는 프리셋: ' + id);
  }

  return {
    resample: resample,
    dft: dft,
    sortByAmplitude: sortByAmplitude,
    analyze: analyze,
    reconstructPoint: reconstructPoint,
    reconstruct: reconstruct,
    epicycles: epicycles,
    rmsError: rmsError,
    errorPercent: errorPercent,
    minKForError: minKForError,
    toJSON: toJSON,
    PRESETS: PRESETS,
    presetPoints: presetPoints
  };
});
