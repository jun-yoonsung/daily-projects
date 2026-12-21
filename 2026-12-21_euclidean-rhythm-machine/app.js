/* 화면과 재생. 리듬 계산은 rhythm.js, 소리는 synth.js 가 맡는다. */
(function () {
  'use strict';
  var R = window.Rhythm, S = window.Synth, L = R.LIMITS;
  var COLORS = ['#F5C32C', '#FF7A93', '#5FD9B8', '#74B4FF', '#C9A2FF', '#B7E04A'];
  var SVG = 'http://www.w3.org/2000/svg';
  var $ = function (id) { return document.getElementById(id); };
  var song, activePreset = '', rows = [], dots = [], hashTimer = 0;

  function el(tag, props, kids) {
    var n = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) { if (k in n) n[k] = props[k]; else n.setAttribute(k, props[k]); });
    (kids || []).forEach(function (c) { n.append(c); });
    return n;
  }
  function svg(tag, attrs) {
    var n = document.createElementNS(SVG, tag);
    Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    return n;
  }
  function say(text) { $('msg').textContent = text; }

  /* ---------- 상태 변경 ---------- */
  function changed() {
    activePreset = '';
    $('shareUrl').hidden = true;
    refresh();
  }
  function refresh() {
    drawRings();
    rows.forEach(function (r, i) { r.update(song.tracks[i]); });
    $('bpm').value = song.bpm; $('bpmOut').textContent = song.bpm;
    $('swing').value = song.swing; $('swingOut').textContent = song.swing + '%';
    var steps = R.cycleSteps(song), sec = R.stepTime(steps, song.bpm, song.swing);
    $('cycle').textContent = '전체 주기 ' + steps.toLocaleString('ko-KR') + '칸, ' + (sec < 100 ? sec.toFixed(1) : Math.round(sec).toLocaleString('ko-KR')) + '초마다 처음으로 돌아옵니다.';
    $('add').disabled = song.tracks.length >= L.maxTracks;
    Array.prototype.forEach.call($('presets').children, function (b) { b.setAttribute('aria-pressed', String(b.dataset.id === activePreset)); });
    clearTimeout(hashTimer);
    hashTimer = setTimeout(function () { try { history.replaceState(null, '', '#' + R.encodeSong(song)); } catch (e) { /* 주소 갱신이 막혀도 연주는 계속 */ } }, 300);
  }
  function load(next, presetId) {
    song = next; activePreset = presetId || '';
    $('shareUrl').hidden = true;
    rebuildRows(); refresh();
  }
  function setTrack(i, t) { song.tracks[i] = t; changed(); }

  /* ---------- 원판 ---------- */
  function drawRings() {
    var g = $('rings'), n = song.tracks.length, gap = Math.min(27, 112 / Math.max(1, n - 1));
    g.replaceChildren(svg('circle', { cx: 200, cy: 200, r: 199, fill: '#221C4E' }));
    dots = song.tracks.map(function (t, j) {
      var r = 182 - j * gap, color = COLORS[j], pts = t.pattern.map(function (_, i) {
        var a = Math.PI * 2 * i / t.steps - Math.PI / 2;
        return [200 + r * Math.cos(a), 200 + r * Math.sin(a)];
      });
      var layer = svg('g', { opacity: t.mute ? 0.25 : 1 });
      layer.append(svg('circle', { cx: 200, cy: 200, r: r, fill: 'none', stroke: '#5A5392', 'stroke-width': 1.2 }));
      var on = pts.filter(function (_, i) { return t.pattern[i]; });
      if (on.length > 1) layer.append(svg('polygon', { points: on.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' '), fill: 'none', stroke: color, 'stroke-width': 2, 'stroke-linejoin': 'round', opacity: 0.55 }));
      var size = Math.min(9, gap * 0.42, Math.PI * r / t.steps * 0.8);
      var list = pts.map(function (p, i) {
        var c = svg('circle', { cx: p[0], cy: p[1], r: t.pattern[i] ? size : size * 0.4, fill: t.pattern[i] ? color : '#8F88C4' });
        layer.append(c);
        return { node: c, on: t.pattern[i], size: size };
      });
      pts.forEach(function (p, i) {
        var h = svg('circle', { cx: p[0], cy: p[1], r: Math.min(gap / 2, Math.PI * r / t.steps), class: 'hit', 'data-track': j, 'data-step': i });
        h.addEventListener('click', function () { setTrack(j, R.toggleStep(song.tracks[j], i)); });
        layer.append(h);
      });
      g.append(layer);
      return list;
    });
    if (player.shown >= 0) highlight(player.shown);
  }
  function highlight(step) {
    song.tracks.forEach(function (t, j) {
      var now = step < 0 ? -1 : step % t.steps, cells = rows[j] && rows[j].cells.children;
      dots[j].forEach(function (d, i) {
        var big = i === now;
        d.node.setAttribute('r', d.on ? d.size * (big ? 1.65 : 1) : d.size * (big ? 0.8 : 0.4));
        d.node.setAttribute('fill', big ? '#FFFFFF' : d.on ? COLORS[j] : '#8F88C4');
        if (cells && cells[i]) cells[i].classList.toggle('now', big);
      });
    });
  }

  /* ---------- 트랙 목록 ---------- */
  function stepper(label, key, i) {
    var input = el('input', { type: 'number', inputMode: 'numeric', 'aria-label': label });
    function apply(v) { if (v !== song.tracks[i][key]) setTrack(i, R.withParam(song.tracks[i], key, v)); }
    var down = el('button', { type: 'button', textContent: '−', 'aria-label': label + ' 줄이기' });
    var up = el('button', { type: 'button', textContent: '+', 'aria-label': label + ' 늘리기' });
    down.addEventListener('click', function () { apply(song.tracks[i][key] - 1); });
    up.addEventListener('click', function () { apply(song.tracks[i][key] + 1); });
    input.addEventListener('change', function () {
      if (/^-?\d+$/.test(input.value)) apply(+input.value);
      input.value = song.tracks[i][key];
    });
    return { node: el('div', { className: 'param' }, [el('span', { textContent: label }), down, input, up]), input: input };
  }

  function makeRow(i) {
    var li = el('li'), cells = el('div', { className: 'cells', role: 'group', 'aria-label': '칸' });
    li.style.setProperty('--c', COLORS[i]);
    var swatch = el('span', { className: 'swatch' }); swatch.style.background = COLORS[i];
    var voice = el('select', { 'aria-label': (i + 1) + '번 트랙 음색' }, R.VOICES.map(function (v) { return el('option', { value: v.id, textContent: v.name }); }));
    voice.addEventListener('change', function () { setTrack(i, Object.assign({}, song.tracks[i], { voice: voice.value })); });
    var vol = el('input', { type: 'range', min: 0, max: 100 });
    vol.addEventListener('input', function () { setTrack(i, Object.assign({}, song.tracks[i], { vol: +vol.value })); });
    var mute = el('button', { type: 'button', className: 'plain', textContent: '음소거' });
    mute.addEventListener('click', function () { setTrack(i, Object.assign({}, song.tracks[i], { mute: !song.tracks[i].mute })); });
    var del = el('button', { type: 'button', className: 'plain', textContent: '삭제' });
    del.addEventListener('click', function () {
      song.tracks.splice(i, 1); rebuildRows(); changed();
      var next = rows[Math.min(i, rows.length - 1)]; next.voice.focus();
    });
    var ps = { hits: stepper('타격', 'hits', i), steps: stepper('칸', 'steps', i), rot: stepper('회전', 'rot', i) };
    var note = el('p', { className: 'note' });
    li.append(el('div', { className: 'head' }, [swatch, voice, mute, del, el('label', { className: 'vol' }, ['음량', vol])]),
      el('div', { className: 'params' }, [ps.hits.node, ps.steps.node, ps.rot.node]), cells, note);

    function update(t) {
      voice.value = t.voice; vol.value = t.vol;
      mute.setAttribute('aria-pressed', String(t.mute)); li.classList.toggle('muted', t.mute);
      del.disabled = song.tracks.length <= L.minTracks; del.hidden = del.disabled;
      Object.keys(ps).forEach(function (k) { ps[k].input.value = t[k]; });
      while (cells.children.length > t.steps) cells.lastChild.remove();
      while (cells.children.length < t.steps) (function (s) {
        var b = el('button', { type: 'button', 'aria-label': (s + 1) + '번째 칸' });
        b.addEventListener('click', function () { setTrack(i, R.toggleStep(song.tracks[i], s)); });
        cells.append(b);
      })(cells.children.length);
      t.pattern.forEach(function (v, s) { cells.children[s].setAttribute('aria-pressed', String(!!v)); });
      var name = R.nameOf(t.pattern), pct = Math.round(R.evenness(t.pattern) * 1000) / 10;
      note.replaceChildren();
      if (name) note.append(el('b', { textContent: name }), ' ');
      if (t.custom) note.append('직접 고침 ');
      note.append(t.hits < 2 ? '타격이 2번 이상이면 고른 정도를 보여 줍니다.' : '고른 정도 ' + pct + '% ');
      if (t.custom) {
        var back = el('button', { type: 'button', className: 'plain', textContent: '고르게 되돌리기' });
        back.addEventListener('click', function () { setTrack(i, R.withParam(song.tracks[i], 'hits', song.tracks[i].hits)); });
        note.append(back);
      }
    }
    return { node: li, cells: cells, voice: voice, update: update };
  }
  function rebuildRows() {
    rows = song.tracks.map(function (_, i) { return makeRow(i); });
    $('tracks').replaceChildren.apply($('tracks'), rows.map(function (r) { return r.node; }));
  }

  /* ---------- 재생: 오디오 시계 기준 미리 예약 ---------- */
  var player = { on: false, ctx: null, out: null, analyser: null, timer: 0, step: 0, time: 0, queue: [], shown: -1, buffers: {} };

  function buffer(id) {
    var ctx = player.ctx;
    if (!player.buffers[id]) {
      var data = S.renderVoice(id, ctx.sampleRate), b = ctx.createBuffer(1, data.length, ctx.sampleRate);
      b.getChannelData(0).set(data);
      player.buffers[id] = b;
    }
    return player.buffers[id];
  }
  function schedule() {
    var ctx = player.ctx, ahead = document.hidden ? 1.6 : 0.12; // 숨은 탭은 타이머가 1초 간격으로 느려진다
    if (player.time < ctx.currentTime) player.time = ctx.currentTime + 0.03; // 밀렸으면 몰아 치지 않고 지금부터
    while (player.time < ctx.currentTime + ahead) {
      R.hitsAt(song, player.step).forEach(function (t) {
        var src = ctx.createBufferSource(), g = ctx.createGain();
        src.buffer = buffer(t.voice); g.gain.value = S.gainOf(t.vol);
        src.connect(g); g.connect(player.out); src.start(player.time);
      });
      player.queue.push({ step: player.step, time: player.time });
      player.time += R.stepSeconds(player.step, song.bpm, song.swing);
      player.step++;
    }
  }
  function frame() {
    if (!player.on) return;
    var step = player.shown;
    while (player.queue.length && player.queue[0].time <= player.ctx.currentTime) step = player.queue.shift().step;
    if (step !== player.shown) { player.shown = step; highlight(step); }
    requestAnimationFrame(frame);
  }
  function start() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { say('이 브라우저는 소리 재생을 지원하지 않습니다. WAV 저장은 쓸 수 있습니다.'); return; }
    if (!player.ctx) player.ctx = new AC();
    var ctx = player.ctx;
    ctx.resume();
    player.out = ctx.createGain(); player.analyser = ctx.createAnalyser();
    var comp = ctx.createDynamicsCompressor();
    player.out.connect(comp); comp.connect(player.analyser); player.analyser.connect(ctx.destination);
    player.on = true; player.step = 0; player.time = ctx.currentTime + 0.06; player.queue = []; player.shown = -1;
    schedule(); player.timer = setInterval(schedule, 25);
    requestAnimationFrame(frame);
    $('play').textContent = '정지'; $('play').setAttribute('aria-pressed', 'true');
  }
  function stop() {
    var out = player.out, an = player.analyser;
    player.on = false; clearInterval(player.timer); player.queue = []; player.shown = -1;
    out.gain.setTargetAtTime(0, player.ctx.currentTime, 0.01); // 이미 예약된 소리까지 조용히 끈다
    setTimeout(function () { out.disconnect(); an.disconnect(); }, 200);
    highlight(-1);
    $('play').textContent = '재생'; $('play').setAttribute('aria-pressed', 'false');
  }
  function toggle() { if (player.on) stop(); else start(); }

  /* ---------- 저장·공유 ---------- */
  function saveWav() {
    var r = S.renderCycle(song, 44100);
    var url = URL.createObjectURL(new Blob([S.encodeWav(r.samples, 44100)], { type: 'audio/wav' }));
    var a = el('a', { href: url, download: 'euclid-rhythm-' + song.bpm + 'bpm.wav' });
    document.body.append(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
    say(r.truncated ? '전체 주기가 길어 앞부분 ' + r.seconds.toFixed(1) + '초만 저장했습니다.' : '한 주기 ' + r.seconds.toFixed(1) + '초를 저장했습니다. 반복해도 끊기지 않습니다.');
  }
  function share() {
    var url = location.href.split('#')[0] + '#' + R.encodeSong(song), box = $('shareUrl');
    function fallback() { box.value = url; box.hidden = false; box.focus(); box.select(); say('자동 복사가 막혀 있습니다. 아래 주소를 직접 복사하세요.'); }
    if (!navigator.clipboard) { fallback(); return; }
    navigator.clipboard.writeText(url).then(function () { say('주소를 복사했습니다. 이 주소를 열면 같은 리듬이 나옵니다.'); }, fallback);
  }

  /* ---------- 시작 ---------- */
  function openHash() {
    var first = R.PRESETS[0];
    if (location.hash.length < 2) { load(first.make(), first.id); return; }
    try { load(R.decodeSong(location.hash)); say(''); }
    catch (e) {
      if (!(e instanceof R.RhythmError)) throw e;
      load(first.make(), first.id);
      say('주소의 리듬을 읽지 못해 기본 리듬을 열었습니다. ' + e.message);
    }
  }
  R.PRESETS.forEach(function (p) {
    var b = el('button', { type: 'button', textContent: p.name }); b.dataset.id = p.id;
    b.addEventListener('click', function () { load(p.make(), p.id); say(''); });
    $('presets').append(b);
  });
  $('play').addEventListener('click', toggle);
  $('bpm').addEventListener('input', function () { song.bpm = +this.value; changed(); });
  $('swing').addEventListener('input', function () { song.swing = +this.value; changed(); });
  $('add').addEventListener('click', function () {
    var used = song.tracks.map(function (t) { return t.voice; });
    var v = R.VOICES.filter(function (x) { return used.indexOf(x.id) < 0; })[0];
    song.tracks.push(R.makeTrack(v.id, 3, 7, 0, 60)); rebuildRows(); changed();
  });
  $('wav').addEventListener('click', saveWav);
  $('share').addEventListener('click', share);
  window.addEventListener('hashchange', openHash);
  document.addEventListener('keydown', function (e) {
    if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input, select, button, a')) return;
    e.preventDefault(); toggle();
  });

  window.RhythmApp = { // 화면 확인 스크립트용 읽기 전용 창구
    song: function () { return JSON.parse(JSON.stringify(song)); },
    level: function () {
      if (!player.analyser) return 0;
      var d = new Float32Array(player.analyser.fftSize); player.analyser.getFloatTimeDomainData(d);
      return d.reduce(function (m, x) { return Math.max(m, Math.abs(x)); }, 0);
    },
    step: function () { return player.shown; }
  };
  openHash();
})();
