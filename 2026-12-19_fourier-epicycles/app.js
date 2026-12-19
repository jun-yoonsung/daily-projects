/* app.js — 화면 코드. 수학은 fourier.js(window.Fourier)에 있다. */
(function () {
  'use strict';
  var F = window.Fourier;
  var SIZE = 600;          // 캔버스 논리 좌표 크기
  var N = 256;             // 표본 수
  var PERIOD = 8;          // 속도 1× 에서 한 바퀴 걸리는 초
  var MIN_DRAW_POINTS = 10;
  var MIN_DRAW_LENGTH = 40;

  var $ = function (id) { return document.getElementById(id); };
  var canvas = $('canvas'), ctx = canvas.getContext('2d');
  var spec = $('spectrum'), sctx = spec.getContext('2d');

  var state = {
    analysis: null, source: '', K: 30, t: 0, playing: true, speed: 1,
    showCircles: true, showOriginal: true, mode: 'play', drawPoints: [], message: '',
    curve: null, frames: 0
  };
  window.__app = state; // 화면 확인 스크립트용

  // ---------- 분석 ----------
  function presetToWorld(pts) {
    return pts.map(function (p) { return { x: SIZE / 2 + p.x * SIZE * 0.4, y: SIZE / 2 + p.y * SIZE * 0.4 }; });
  }

  function load(points, sourceLabel) {
    var an = F.analyze(points, N);
    state.analysis = an;
    state.source = sourceLabel;
    state.t = 0;
    var slider = $('kSlider');
    slider.max = String(an.maxK);
    $('kMax').textContent = an.maxK;
    $('nVal').textContent = an.n;
    $('srcVal').textContent = sourceLabel;
    $('bigVal').textContent = an.comps.length ? 'k = ' + an.comps[0].k + ', r = ' + an.comps[0].amp.toFixed(1) : '-';
    var K = Math.max(1, Math.min(an.maxK, F.minKForError(an, 1)));
    setK(K);
  }

  function setK(K) {
    var an = state.analysis;
    K = Math.max(1, Math.min(an.maxK, Math.round(K)));
    state.K = K;
    $('kSlider').value = String(K);
    $('kVal').textContent = K;
    state.errorPercent = F.errorPercent(an, K);
    $('errVal').textContent = formatPct(state.errorPercent);
    state.curve = F.reconstruct(an, K, 720);
    drawSpectrum();
  }

  function formatPct(p) {
    if (p < 0.01) return p.toExponential(1) + '%';
    return p.toFixed(2) + '%';
  }

  // ---------- 그리기(렌더) ----------
  function setupCanvas() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = canvas.clientWidth || SIZE;
    var px = Math.round(w * dpr);
    if (canvas.width !== px) { canvas.width = px; canvas.height = px; }
    ctx.setTransform(px / SIZE, 0, 0, px / SIZE, 0, 0);
    var sw = spec.clientWidth || 300, sh = spec.clientHeight || 120;
    var sdpr = Math.min(window.devicePixelRatio || 1, 2);
    if (spec.width !== Math.round(sw * sdpr)) { spec.width = Math.round(sw * sdpr); spec.height = Math.round(sh * sdpr); }
    sctx.setTransform(sdpr, 0, 0, sdpr, 0, 0);
    drawSpectrum();
  }

  function render() {
    ctx.clearRect(0, 0, SIZE, SIZE);
    if (state.mode === 'draw') { renderDrawing(); return; }
    var an = state.analysis;
    if (!an) return;
    // 원래 곡선(재표본화된 표본)
    if (state.showOriginal) {
      ctx.save();
      ctx.setLineDash([4, 5]);
      ctx.strokeStyle = 'rgba(220,225,232,.45)';
      ctx.lineWidth = 1.2;
      polyline(an.samples, true);
      ctx.restore();
    }
    // 자취: 근사 곡선의 0 ~ t 구간
    var curve = state.curve, m = curve.length;
    var upto = Math.max(1, Math.floor(state.t * m));
    ctx.strokeStyle = '#ff7a33';
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(curve[0].x, curve[0].y);
    for (var i = 1; i <= upto && i < m; i++) ctx.lineTo(curve[i].x, curve[i].y);
    var ep = F.epicycles(an, state.K, state.t);
    ctx.lineTo(ep.end.x, ep.end.y);
    ctx.stroke();
    // 에피사이클
    if (state.showCircles) {
      ctx.lineWidth = 1;
      for (var j = 0; j < ep.circles.length; j++) {
        var c = ep.circles[j];
        if (c.r < 0.6) continue;
        ctx.strokeStyle = 'rgba(77,171,247,' + (j < 3 ? 0.7 : 0.35) + ')';
        ctx.beginPath(); ctx.arc(c.cx, c.cy, c.r, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = 'rgba(208,235,255,.75)';
        ctx.beginPath(); ctx.moveTo(c.cx, c.cy); ctx.lineTo(c.ex, c.ey); ctx.stroke();
      }
    }
    ctx.fillStyle = '#ff7a33';
    ctx.beginPath(); ctx.arc(ep.end.x, ep.end.y, 4, 0, Math.PI * 2); ctx.fill();
  }

  function polyline(pts, close) {
    if (!pts.length) return;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    if (close) ctx.closePath();
    ctx.stroke();
  }

  function renderDrawing() {
    var pts = state.drawPoints;
    ctx.strokeStyle = '#74c0fc';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    polyline(pts, false);
    if (pts.length > 1) {
      ctx.save(); ctx.setLineDash([3, 6]); ctx.strokeStyle = 'rgba(116,192,252,.4)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(pts[pts.length - 1].x, pts[pts.length - 1].y); ctx.lineTo(pts[0].x, pts[0].y); ctx.stroke();
      ctx.restore();
    }
  }

  function drawSpectrum() {
    var an = state.analysis;
    if (!an) return;
    var w = spec.clientWidth || 300, h = spec.clientHeight || 120;
    sctx.clearRect(0, 0, w, h);
    var count = Math.min(64, an.comps.length);
    var maxAmp = an.comps[0] ? an.comps[0].amp : 1;
    var bw = w / count;
    var used = 0;
    for (var i = 0; i < count; i++) {
      var c = an.comps[i];
      var bh = Math.max(1, (Math.sqrt(c.amp / maxAmp)) * (h - 6)); // 제곱근 눈금: 작은 성분도 보이게
      var on = i < state.K;
      if (on) used++;
      sctx.fillStyle = on ? '#4dabf7' : 'rgba(140,150,160,.45)';
      sctx.fillRect(i * bw + 0.5, h - bh, Math.max(1, bw - 1), bh);
    }
    spec.dataset.used = String(Math.min(state.K, count));
    spec.dataset.bars = String(count);
    var top = an.comps.slice(0, 8).map(function (c) { return c.k; }).join(', ');
    $('specInfo').textContent = '막대 높이는 √(진폭) 눈금. 큰 순서 k: ' + top + ' …  (사용 중 ' + state.K + '개 중 ' + used + '개 표시)';
  }

  // ---------- 애니메이션 ----------
  var last = null;
  function frame(ts) {
    if (last === null) last = ts;
    var dt = Math.min(0.1, (ts - last) / 1000);
    last = ts;
    if (state.playing && state.mode === 'play' && state.analysis) {
      state.t += (dt * state.speed) / PERIOD;
      if (state.t >= 1) state.t -= 1;
    }
    state.frames++;
    render();
    requestAnimationFrame(frame);
  }

  function setPlaying(on) {
    state.playing = on;
    $('btnPlay').textContent = on ? '⏸ 일시정지' : '▶ 재생';
  }

  // ---------- 직접 그리기 ----------
  function setMessage(text) { state.message = text; $('msg').textContent = text; }

  function enterDraw() {
    state.mode = 'draw';
    state.drawPoints = [];
    $('btnDraw').setAttribute('aria-pressed', 'true');
    $('board').classList.add('drawing');
    $('hint').hidden = false;
    setMessage('');
  }

  function exitDraw() {
    state.mode = 'play';
    $('btnDraw').setAttribute('aria-pressed', 'false');
    $('board').classList.remove('drawing');
    $('hint').hidden = true;
  }

  function toWorld(ev) {
    var r = canvas.getBoundingClientRect();
    return { x: ((ev.clientX - r.left) / r.width) * SIZE, y: ((ev.clientY - r.top) / r.height) * SIZE };
  }

  var drawing = false;
  canvas.addEventListener('pointerdown', function (ev) {
    if (state.mode !== 'draw') return;
    drawing = true;
    state.drawPoints = [toWorld(ev)];
    $('hint').hidden = true;
    try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* 무시 */ }
    ev.preventDefault();
  });
  canvas.addEventListener('pointermove', function (ev) {
    if (!drawing) return;
    var p = toWorld(ev), q = state.drawPoints[state.drawPoints.length - 1];
    if (Math.hypot(p.x - q.x, p.y - q.y) >= 1.5) state.drawPoints.push(p);
    ev.preventDefault();
  });
  function finishDraw() {
    if (!drawing) return;
    drawing = false;
    var pts = state.drawPoints, len = 0;
    for (var i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (pts.length < MIN_DRAW_POINTS || len < MIN_DRAW_LENGTH) {
      setMessage('그림이 너무 짧아요. 조금 더 길게 그려 주세요. (이전 그림을 유지합니다)');
      state.drawPoints = [];
      exitDraw();
      return;
    }
    try {
      load(pts, '직접 그림 (점 ' + pts.length + '개)');
      $('preset').value = '';
      setMessage('');
    } catch (e) {
      setMessage(e.message + ' 다시 그려 주세요.');
    }
    exitDraw();
    setPlaying(true);
  }
  canvas.addEventListener('pointerup', finishDraw);
  canvas.addEventListener('pointercancel', finishDraw);

  // ---------- 컨트롤 ----------
  var sel = $('preset');
  var blank = document.createElement('option');
  blank.value = ''; blank.textContent = '프리셋 선택…'; blank.disabled = true;
  sel.appendChild(blank);
  F.PRESETS.forEach(function (p) {
    var o = document.createElement('option');
    o.value = p.id; o.textContent = p.name;
    sel.appendChild(o);
  });
  sel.addEventListener('change', function () {
    if (!sel.value) return;
    exitDraw();
    var p = F.PRESETS.filter(function (x) { return x.id === sel.value; })[0];
    load(presetToWorld(F.presetPoints(p.id)), '프리셋: ' + p.name);
    setMessage('');
    setPlaying(true);
  });
  $('btnDraw').addEventListener('click', function () {
    if (state.mode === 'draw') exitDraw(); else enterDraw();
  });
  $('btnPlay').addEventListener('click', function () { setPlaying(!state.playing); });
  $('speed').addEventListener('input', function () {
    state.speed = parseFloat(this.value);
    $('speedVal').textContent = state.speed + '×';
  });
  $('kSlider').addEventListener('input', function () { setK(parseInt(this.value, 10)); });
  $('btnTarget').addEventListener('click', function () { setK(F.minKForError(state.analysis, 1)); });
  $('optCircles').addEventListener('change', function () { state.showCircles = this.checked; });
  $('optOriginal').addEventListener('change', function () { state.showOriginal = this.checked; });
  $('btnExport').addEventListener('click', function () {
    var data = JSON.stringify(F.toJSON(state.analysis), null, 1);
    var url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    var a = document.createElement('a');
    a.href = url; a.download = 'fourier-epicycles.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  });
  window.addEventListener('resize', setupCanvas);

  // ---------- 시작 ----------
  sel.value = 'heart';
  load(presetToWorld(F.presetPoints('heart')), '프리셋: 하트');
  setupCanvas();
  requestAnimationFrame(frame);
})();
