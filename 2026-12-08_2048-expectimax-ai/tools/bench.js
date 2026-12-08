#!/usr/bin/env node
// 2048 벤치마크: 같은 시드 목록으로 AI(Expectimax) 와 무작위 플레이를 끝까지 돌려 비교
// 실행: node tools/bench.js [--games N] [--depth D] [--seed S] [--json]
'use strict';
const G = require('../game2048.js');

function parseArgs(argv) {
  const o = { games: 10, depth: 2, seed: 1, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') { o.json = true; continue; }
    if (a === '-h' || a === '--help') { o.help = true; continue; }
    const key = { '--games': 'games', '--depth': 'depth', '--seed': 'seed' }[a];
    if (!key) throw new Error(`알 수 없는 인자: ${a}`);
    const v = argv[++i];
    if (v === undefined || !/^\d+$/.test(v)) throw new Error(`${a} 에는 0 이상의 정수가 필요합니다 (입력: ${v ?? '없음'})`);
    o[key] = Number(v);
  }
  if (o.games < 1 || o.games > 1000) throw new Error('--games 는 1~1000 사이여야 합니다');
  if (o.depth < 1 || o.depth > 3) throw new Error('--depth 는 1~3 사이여야 합니다');
  return o;
}

function summarize(strategy, games) {
  const scores = games.map((g) => g.score).sort((a, b) => a - b);
  const n = scores.length;
  const median = n % 2 ? scores[(n - 1) / 2] : (scores[n / 2 - 1] + scores[n / 2]) / 2;
  const dist = {};
  for (const g of games) dist[g.maxTile] = (dist[g.maxTile] || 0) + 1;
  const totalMoves = games.reduce((s, g) => s + g.moves, 0);
  const totalMs = games.reduce((s, g) => s + g.ms, 0);
  return {
    strategy,
    games: n,
    avgScore: Math.round(scores.reduce((a, b) => a + b, 0) / n),
    medianScore: median,
    maxTileDist: dist,
    reach2048: games.filter((g) => g.maxTile >= 2048).length / n,
    avgMoves: Math.round(totalMoves / n),
    msPerMove: totalMoves ? Number((totalMs / totalMoves).toFixed(2)) : 0,
    scores: games.map((g) => ({ seed: g.seed, score: g.score, maxTile: g.maxTile, moves: g.moves })),
  };
}

const fmt = (n) => n.toLocaleString('en-US');
const pad = (s, w, left) => { s = String(s); const len = [...s].reduce((a, ch) => a + (/[ㄱ-힝]/.test(ch) ? 2 : 1), 0); const sp = ' '.repeat(Math.max(0, w - len)); return left ? s + sp : sp + s; };

function main() {
  let opts;
  try { opts = parseArgs(process.argv.slice(2)); } catch (e) {
    console.error('오류: ' + e.message);
    console.error('사용법: node tools/bench.js [--games N] [--depth 1~3] [--seed S] [--json]');
    process.exit(2);
  }
  if (opts.help) { console.log('사용법: node tools/bench.js [--games N] [--depth 1~3] [--seed S] [--json]'); return; }
  const seeds = Array.from({ length: opts.games }, (_, i) => opts.seed + i);
  const ai = summarize('AI', seeds.map((s) => G.playOut(s, 'ai', { depth: opts.depth })));
  const rnd = summarize('무작위', seeds.map((s) => G.playOut(s, 'random')));
  if (opts.json) {
    console.log(JSON.stringify({ games: opts.games, depth: opts.depth, seeds: [seeds[0], seeds[seeds.length - 1]], results: [ai, rnd] }, null, 2));
    return;
  }
  console.log(`2048 벤치마크 — ${opts.games}판, 시드 ${seeds[0]}~${seeds[seeds.length - 1]}, 깊이 ${opts.depth}`);
  console.log(pad('전략', 8, true) + pad('평균 점수', 11) + pad('중앙값', 9) + '  ' + pad('최대 타일 분포', 30, true) + pad('2048', 6) + pad('평균 수', 9) + pad('ms/수', 8));
  for (const r of [ai, rnd]) {
    const dist = Object.keys(r.maxTileDist).map(Number).sort((a, b) => b - a).map((t) => `${t}:${r.maxTileDist[t]}`).join(' ');
    console.log(pad(r.strategy, 8, true) + pad(fmt(r.avgScore), 11) + pad(fmt(r.medianScore), 9) + '  ' + pad(dist, 30, true) +
      pad(Math.round(r.reach2048 * 100) + '%', 6) + pad(fmt(r.avgMoves), 9) + pad(r.msPerMove.toFixed(2), 8));
  }
}

if (require.main === module) main();
module.exports = { parseArgs, summarize };
