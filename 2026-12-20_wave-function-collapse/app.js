/* app.js — 화면 코드 (엔진은 wfc.js, 타일셋은 tilesets.js) */
(function () {
  'use strict';
  var WFC = window.WFC, SETS = window.WFCTilesets;
  var $ = function (id) { return document.getElementById(id); };
  var SPEEDS = [1, 2, 3, 5, 8, 12, 20, 35, 60, 120]; // 프레임당 단계 수
  var MIN = 4, MAX = 48;

  var app = window.__app = {
    tilesetId: 'terrain', def: null, rules: null, model: null,
    width: 24, height: 24, seed: '2026',
    playing: true, pins: [], pinTile: null,
    showEntropy: true, showGrid: false,
    tileImgs: [], cellSize: 20, hoverCell: -1, frames: 0
  };

  var canvas = $('canvas'), ctx = canvas.getContext('2d');

  /* ---------- 타일 그리기 ---------- */
  function drawTile(g, def, tile, x, y, s) {
    if (def.mode === 'neighbors') {
      var src = def.tiles.filter(function (t) { return t.id === tile.base; })[0];
      g.fillStyle = src.color;
      g.fillRect(x, y, s, s);
      if (s >= 9) drawMark(g, src.mark, x, y, s);
      return;
    }
    var st = def.style;
    g.fillStyle = st.base;
    g.fillRect(x, y, s, s);
    var cx = x + s / 2, cy = y + s / 2;
    st.order.forEach(function (sock) {
      var sty = st.sockets[sock];
      var dirs = [];
      for (var d = 0; d < 4; d++) if (tile.edges[d] === sock) dirs.push(d);
      if (!dirs.length) return;
      var w = Math.max(1, sty.width * s);
      g.strokeStyle = sty.color;
      g.lineWidth = w;
      g.lineCap = 'butt';
      g.beginPath();
      dirs.forEach(function (d) { g.moveTo(cx, cy); g.lineTo(cx + WFC.DX[d] * s / 2, cy + WFC.DY[d] * s / 2); });
      g.stroke();
      g.fillStyle = sty.color;
      g.beginPath();
      var r = dirs.length === 1 && sty.cap ? w * 0.85 : w / 2;
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.fill();
      if (sty.dash && s >= 12) {
        g.strokeStyle = sty.dash;
        g.lineWidth = Math.max(1, s * 0.04);
        g.setLineDash([s * 0.08, s * 0.08]);
        g.beginPath();
        dirs.forEach(function (d) { g.moveTo(cx, cy); g.lineTo(cx + WFC.DX[d] * s / 2, cy + WFC.DY[d] * s / 2); });
        g.stroke();
        g.setLineDash([]);
      }
    });
  }

  function drawMark(g, mark, x, y, s) {
    g.save();
    if (mark === 'wave') {
      g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = Math.max(1, s * 0.06);
      g.beginPath(); g.arc(x + s * 0.35, y + s * 0.62, s * 0.14, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
      g.beginPath(); g.arc(x + s * 0.68, y + s * 0.38, s * 0.12, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
    } else if (mark === 'dots') {
      g.fillStyle = 'rgba(150,110,40,.45)';
      [[.25, .3], [.7, .25], [.5, .65], [.2, .78], [.8, .72]].forEach(function (p) { g.fillRect(x + p[0] * s, y + p[1] * s, Math.max(1, s * 0.06), Math.max(1, s * 0.06)); });
    } else if (mark === 'grass') {
      g.strokeStyle = 'rgba(40,100,30,.55)'; g.lineWidth = Math.max(1, s * 0.05);
      g.beginPath();
      [[.3, .4], [.65, .7], [.75, .3]].forEach(function (p) { var bx = x + p[0] * s, by = y + p[1] * s; g.moveTo(bx - s * .06, by - s * .1); g.lineTo(bx, by); g.lineTo(bx + s * .06, by - s * .1); });
      g.stroke();
    } else if (mark === 'tree') {
      g.fillStyle = '#1d5a29';
      g.beginPath(); g.moveTo(x + s * .5, y + s * .18); g.lineTo(x + s * .78, y + s * .7); g.lineTo(x + s * .22, y + s * .7); g.closePath(); g.fill();
      g.fillStyle = '#5b3a1e'; g.fillRect(x + s * .45, y + s * .7, s * .1, s * .14);
    } else if (mark === 'peak') {
      g.fillStyle = '#5f574c';
      g.beginPath(); g.moveTo(x + s * .5, y + s * .15); g.lineTo(x + s * .88, y + s * .82); g.lineTo(x + s * .12, y + s * .82); g.closePath(); g.fill();
      g.fillStyle = '#f4f4f4';
      g.beginPath(); g.moveTo(x + s * .5, y + s * .15); g.lineTo(x + s * .62, y + s * .37); g.lineTo(x + s * .38, y + s * .37); g.closePath(); g.fill();
    }
    g.restore();
  }

  function buildTileImages() {
    var dpr = window.devicePixelRatio || 1;
    var px = Math.max(1, Math.round(app.cellSize * dpr));
    app.tileImgs = app.rules.tiles.map(function (t) {
      var c = document.createElement('canvas');
      c.width = c.height = px;
      drawTile(c.getContext('2d'), app.def, t, 0, 0, px);
      return c;
    });
  }

  /* ---------- 캔버스 크기 ---------- */
  function layout() {
    var board = $('board');
    var avail = Math.max(120, Math.min(board.clientWidth - 16, 624));
    var cs = Math.max(4, Math.floor(avail / Math.max(app.width, app.height)));
    app.cellSize = cs;
    var cssW = cs * app.width, cssH = cs * app.height;
    var dpr = window.devicePixelRatio || 1;
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildTileImages();
    render();
  }

  /* ---------- 렌더링 ---------- */
  function render() {
    var m = app.model, s = app.cellSize, W = app.width, H = app.height, T = app.rules.T;
    var counts = m.counts();
    var grid = m.getGrid();
    ctx.clearRect(0, 0, W * s, H * s);
    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        var c = y * W + x, t = grid[c];
        if (t >= 0) {
          ctx.drawImage(app.tileImgs[t], x * s, y * s, s, s);
        } else if (t === -2) {
          ctx.fillStyle = '#e03131';
          ctx.fillRect(x * s, y * s, s, s);
        } else {
          var k = counts[c];
          var shade = app.showEntropy ? Math.round(214 - 120 * Math.log(k) / Math.log(Math.max(2, T))) : 170;
          ctx.fillStyle = 'rgb(' + shade + ',' + (shade + 3) + ',' + (shade + 8) + ')';
          ctx.fillRect(x * s, y * s, s, s);
          if (app.showEntropy && s >= 18) {
            ctx.fillStyle = shade < 140 ? 'rgba(255,255,255,.75)' : 'rgba(0,0,0,.55)';
            ctx.font = Math.floor(s * 0.42) + 'px system-ui, sans-serif';
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(String(k), x * s + s / 2, y * s + s / 2 + 1);
          }
        }
      }
    }
    if (app.showGrid) {
      ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (var gx = 0; gx <= W; gx++) { ctx.moveTo(gx * s + .5, 0); ctx.lineTo(gx * s + .5, H * s); }
      for (var gy = 0; gy <= H; gy++) { ctx.moveTo(0, gy * s + .5); ctx.lineTo(W * s, gy * s + .5); }
      ctx.stroke();
    }
    // 핀
    app.pins.forEach(function (p) {
      var px = p.x * s + s / 2, py = p.y * s + s / 2, r = Math.max(2.5, s * 0.16);
      ctx.fillStyle = '#e8590c'; ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1, s * 0.06);
      ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    });
    // 방금 처리한 칸
    if (m.lastCell >= 0 && m.status !== 'done') {
      var lx = m.lastCell % W, ly = (m.lastCell / W) | 0;
      ctx.strokeStyle = m.lastEvent === 'backtrack' ? '#e03131' : '#fab005';
      ctx.lineWidth = Math.max(2, s * 0.12);
      ctx.strokeRect(lx * s + ctx.lineWidth / 2, ly * s + ctx.lineWidth / 2, s - ctx.lineWidth, s - ctx.lineWidth);
    }
    updateStats();
  }

  function updateStats() {
    var m = app.model, N = app.width * app.height;
    var done = m.collapsedCount();
    $('progress').textContent = done + ' / ' + N;
    $('bar').style.width = (100 * done / N).toFixed(1) + '%';
    $('stSteps').textContent = m.stats.steps;
    $('stBack').textContent = m.stats.backtracks;
    $('stRestart').textContent = m.stats.restarts;
    $('stProp').textContent = m.stats.propagations;
    $('stTiles').textContent = app.rules.T;
    var st = $('status');
    st.className = m.status;
    if (m.status === 'done') {
      var v = WFC.verify(app.rules, m.getGrid(), app.width, app.height);
      st.textContent = '✔ 완성';
      $('verify').textContent = v.ok ? '인접 규칙 위반 0' : '위반 ' + v.violations.length + '건';
      $('verify').style.color = v.ok ? 'var(--good)' : 'var(--warn)';
    } else if (m.status === 'failed') {
      st.textContent = '✖ 실패';
      $('verify').textContent = '—';
      $('verify').style.color = '';
    } else {
      st.textContent = app.playing ? '생성 중…' : '일시정지';
      $('verify').textContent = '—';
      $('verify').style.color = '';
    }
    $('btnPlay').textContent = app.playing && m.status === 'running' ? '⏸ 일시정지' : '▶ 실행';
    if (app.hoverCell >= 0) showCellInfo(app.hoverCell);
  }

  function setMsg(text, kind) {
    var el = $('msg');
    el.textContent = text || '';
    el.className = kind || 'info';
  }

  /* ---------- 모델 ---------- */
  function newModel(pins) {
    return WFC.createModel(app.rules, { width: app.width, height: app.height, seed: app.seed, pins: pins });
  }

  function restart(play, skipRender) {
    try {
      app.model = newModel(app.pins);
    } catch (e) {
      // 크기 변경 등으로 핀 조합이 불가능해지면 핀을 비우고 다시 시작
      app.pins = [];
      app.model = newModel([]);
      setMsg(e.message + ' 핀을 모두 지웠습니다.', 'err');
    }
    app.playing = !!play;
    if (!skipRender) render();
  }

  function loadTileset(id) {
    app.tilesetId = id;
    app.def = SETS.byId[id];
    app.rules = WFC.compile(app.def);
    app.pins = [];
    app.pinTile = null;
    $('tilesetDesc').textContent = '타일셋 "' + app.def.name + '": ' + app.def.desc;
    buildPalette();
  }

  function clampSize(v) {
    var n = parseInt(v, 10);
    if (!isFinite(n)) n = 24;
    return Math.min(MAX, Math.max(MIN, n));
  }

  /* ---------- 팔레트 ---------- */
  function buildPalette() {
    var pal = $('palette');
    pal.innerHTML = '';
    app.rules.tiles.forEach(function (t, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.title = t.name + (t.rot ? ' (' + t.rot * 90 + '° 회전)' : '');
      b.setAttribute('aria-label', b.title);
      b.setAttribute('aria-pressed', 'false');
      b.dataset.key = t.key;
      var c = document.createElement('canvas');
      c.width = c.height = 60;
      drawTile(c.getContext('2d'), app.def, t, 0, 0, 60);
      b.appendChild(c);
      b.addEventListener('click', function () {
        app.pinTile = app.pinTile === t.key ? null : t.key;
        syncPalette();
      });
      pal.appendChild(b);
    });
    var er = document.createElement('button');
    er.type = 'button'; er.className = 'erase'; er.dataset.key = '__erase'; er.textContent = '핀 빼기';
    er.setAttribute('aria-pressed', 'false');
    er.addEventListener('click', function () { app.pinTile = app.pinTile === '__erase' ? null : '__erase'; syncPalette(); });
    pal.appendChild(er);
    var clr = document.createElement('button');
    clr.type = 'button'; clr.className = 'erase'; clr.id = 'btnClearPins'; clr.textContent = '모든 핀 지우기';
    clr.addEventListener('click', function () { app.pins = []; app.pinTile = null; syncPalette(); restart(false); setMsg('핀을 모두 지웠습니다.', 'info'); });
    pal.appendChild(clr);
    syncPalette();
  }

  function syncPalette() {
    Array.prototype.forEach.call($('palette').querySelectorAll('button[data-key]'), function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.key === app.pinTile));
    });
    canvas.classList.toggle('pinning', !!app.pinTile);
  }

  function tileName(t) {
    var tile = app.rules.tiles[t];
    return tile.name + (tile.rot ? '(' + tile.rot * 90 + '°)' : '');
  }

  function cellFromEvent(ev) {
    var rect = canvas.getBoundingClientRect();
    var x = Math.floor((ev.clientX - rect.left) / (rect.width / app.width));
    var y = Math.floor((ev.clientY - rect.top) / (rect.height / app.height));
    if (x < 0 || y < 0 || x >= app.width || y >= app.height) return -1;
    return y * app.width + x;
  }

  function showCellInfo(c) {
    var x = c % app.width, y = (c / app.width) | 0;
    var cand = app.model.candidates(x, y);
    var names = cand.slice(0, 8).map(tileName).join(', ') + (cand.length > 8 ? ' 외 ' + (cand.length - 8) + '개' : '');
    var pinned = app.model.isPinned(x, y) ? ' 📌 고정' : '';
    var text = '(' + x + ',' + y + ')' + pinned + ' — ';
    if (cand.length === 1) text += '확정: ' + names;
    else if (cand.length === 0) text += '모순(후보 없음)';
    else text += '후보 ' + cand.length + '개: ' + names + ' · 엔트로피 ' + app.model.entropyAt(x, y).toFixed(2);
    $('cellInfo').textContent = text;
  }

  function onCellClick(c) {
    var x = c % app.width, y = (c / app.width) | 0;
    if (!app.pinTile) { app.hoverCell = c; showCellInfo(c); return; }
    var others = app.pins.filter(function (p) { return !(p.x === x && p.y === y); });
    if (app.pinTile === '__erase') {
      if (others.length === app.pins.length) { setMsg('(' + x + ',' + y + ') 에는 핀이 없습니다.', 'info'); return; }
      app.pins = others;
      restart(false);
      setMsg('(' + x + ',' + y + ') 의 핀을 뺐습니다. ▶ 실행으로 다시 생성하세요.', 'info');
      return;
    }
    var next = others.concat([{ x: x, y: y, key: app.pinTile }]);
    var model;
    try {
      model = newModel(next);
    } catch (e) {
      setMsg('⚠ ' + e.message, 'err');
      return; // 상태 그대로 유지
    }
    app.pins = next;
    app.model = model;
    app.playing = false;
    render();
    setMsg('(' + x + ',' + y + ') 에 ' + tileName(app.rules.index[app.pinTile]) + '을(를) 고정했습니다. 주변 후보가 줄어든 것을 확인하고 ▶ 실행을 누르세요.', 'info');
  }

  /* ---------- 애니메이션 ---------- */
  function frame() {
    app.frames++;
    var m = app.model;
    if (app.playing && m.status === 'running') {
      var n = SPEEDS[+$('speed').value] || 1;
      for (var i = 0; i < n && m.status === 'running'; i++) m.step();
      if (m.status !== 'running') { app.playing = false; announceEnd(); }
      render();
    }
    requestAnimationFrame(frame);
  }

  function announceEnd() {
    var m = app.model;
    if (m.status === 'done') setMsg('완성했습니다: ' + m.stats.steps + '단계, 되돌리기 ' + m.stats.backtracks + '회, 재시작 ' + m.stats.restarts + '회.', 'info');
    else if (m.status === 'failed') setMsg('✖ ' + m.failReason, 'err');
  }

  /* ---------- 저장 ---------- */
  function download(name, blob) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function fileBase() { return 'wfc-' + app.tilesetId + '-' + app.width + 'x' + app.height + '-' + String(app.seed).replace(/[^\w-]/g, '_'); }

  /* ---------- 이벤트 ---------- */
  function init() {
    SETS.list.forEach(function (t) {
      var o = document.createElement('option');
      o.value = t.id; o.textContent = '타일셋: ' + t.name;
      $('tileset').appendChild(o);
    });
    $('tileset').value = app.tilesetId;
    loadTileset(app.tilesetId);
    app.model = newModel([]);

    $('tileset').addEventListener('change', function () { loadTileset(this.value); layoutAndRestart(); setMsg('', 'info'); });
    ['w', 'h'].forEach(function (id) {
      $(id).addEventListener('change', function () {
        var v = clampSize(this.value);
        if (String(v) !== this.value) setMsg('크기는 ' + MIN + '~' + MAX + ' 칸이어야 해서 ' + v + ' 로 맞췄습니다.', 'info');
        this.value = v;
        app.width = clampSize($('w').value); app.height = clampSize($('h').value);
        app.pins = app.pins.filter(function (p) { return p.x < app.width && p.y < app.height; });
        layoutAndRestart();
      });
    });
    $('seed').addEventListener('change', function () { app.seed = this.value.trim() || '0'; this.value = app.seed; restart(true); });
    $('btnDice').addEventListener('click', function () {
      app.seed = String(Math.floor(Math.random() * 1e9));
      $('seed').value = app.seed;
      restart(true);
    });
    $('btnPlay').addEventListener('click', function () {
      if (app.model.status !== 'running') { restart(true); return; }
      app.playing = !app.playing;
      updateStats();
    });
    $('btnStep').addEventListener('click', function () {
      app.playing = false;
      if (app.model.status === 'running') { app.model.step(); if (app.model.status !== 'running') announceEnd(); }
      render();
    });
    $('btnFinish').addEventListener('click', function () {
      app.playing = false;
      app.model.run();
      announceEnd();
      render();
    });
    $('btnReset').addEventListener('click', function () { restart(false); setMsg('초기화했습니다. ▶ 실행 또는 한 단계를 눌러 보세요.', 'info'); });
    $('speed').addEventListener('input', function () { $('speedVal').textContent = SPEEDS[+this.value] + '단계/프레임'; });
    $('speedVal').textContent = SPEEDS[+$('speed').value] + '단계/프레임';
    $('optEntropy').addEventListener('change', function () { app.showEntropy = this.checked; render(); });
    $('optGrid').addEventListener('change', function () { app.showGrid = this.checked; render(); });

    canvas.addEventListener('mousemove', function (ev) { var c = cellFromEvent(ev); if (c >= 0) { app.hoverCell = c; showCellInfo(c); } });
    canvas.addEventListener('click', function (ev) { var c = cellFromEvent(ev); if (c >= 0) onCellClick(c); });

    $('btnPng').addEventListener('click', function () {
      canvas.toBlob(function (b) { if (b) download(fileBase() + '.png', b); });
    });
    $('btnJson').addEventListener('click', function () {
      download(fileBase() + '.json', new Blob([JSON.stringify(app.model.toJSON(), null, 1)], { type: 'application/json' }));
    });

    var resizeTimer = null;
    window.addEventListener('resize', function () { clearTimeout(resizeTimer); resizeTimer = setTimeout(layout, 120); });

    app.playing = true;
    layout();
    requestAnimationFrame(frame);
  }

  function layoutAndRestart() {
    restart(true, true);
    layout();
  }

  app.restart = restart;
  init();
})();
