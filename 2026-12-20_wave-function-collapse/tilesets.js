/*
 * tilesets.js — 내장 타일셋 3종 (직접 만든 가상 타일, 외부 이미지 없음)
 * 브라우저 window.WFCTilesets, Node require('./tilesets.js')
 *
 * draw 정보는 화면(app.js)에서만 쓰고 엔진은 무시한다.
 *  - 지형: color(바탕), mark(작은 무늬 종류)
 *  - 소켓 방식: style.base(바탕색), style.sockets[소켓] = {color, width} — 소켓 쪽 가장자리로 중심에서 선을 긋는다.
 *    style.order 순서대로 그리므로(뒤가 위) 다리는 강 위에 도로가 보인다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WFCTilesets = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var terrain = {
    id: 'terrain',
    name: '지형',
    desc: '깊은 바다 → 바다 → 모래 → 풀 → 숲 → 산. 높이가 한 단계 차이인 타일끼리만 이웃할 수 있습니다.',
    mode: 'neighbors',
    tiles: [
      { id: 'deep', name: '깊은 바다', weight: 3, color: '#1c4e80', mark: 'wave' },
      { id: 'sea', name: '바다', weight: 4, color: '#3a7cc0', mark: 'wave' },
      { id: 'sand', name: '모래', weight: 2, color: '#e8d39a', mark: 'dots' },
      { id: 'grass', name: '풀', weight: 5, color: '#7cbf5a', mark: 'grass' },
      { id: 'forest', name: '숲', weight: 4, color: '#2f7a3b', mark: 'tree' },
      { id: 'mountain', name: '산', weight: 2, color: '#8a8174', mark: 'peak' }
    ],
    neighbors: {
      deep: ['deep', 'sea'],
      sea: ['sea', 'sand'],
      sand: ['sand', 'grass'],
      grass: ['grass', 'forest'],
      forest: ['forest', 'mountain'],
      mountain: ['mountain']
    }
  };

  // 파이프: 소켓 '1' = 파이프 있음, '0' = 없음. 같은 소켓끼리만 맞닿을 수 있다.
  var pipes = {
    id: 'pipes',
    name: '파이프',
    desc: '가장자리 소켓(파이프 있음/없음)이 서로 맞아야 이웃할 수 있습니다. 회전 변형은 자동 생성됩니다.',
    mode: 'edges',
    tiles: [
      { id: 'empty', name: '빈 칸', weight: 7, edges: ['0', '0', '0', '0'], rotations: 1 },
      { id: 'straight', name: '직선', weight: 3, edges: ['1', '0', '1', '0'], rotations: 2 },
      { id: 'corner', name: '모퉁이', weight: 2, edges: ['1', '1', '0', '0'], rotations: 4 },
      { id: 'tee', name: 'T자', weight: 0.8, edges: ['1', '1', '1', '0'], rotations: 4 },
      { id: 'cross', name: '십자', weight: 0.6, edges: ['1', '1', '1', '1'], rotations: 1 },
      { id: 'end', name: '끝 마개', weight: 0.4, edges: ['1', '0', '0', '0'], rotations: 4 }
    ],
    style: { base: '#eef2f6', grid: '#d9e0e8', order: ['1'], sockets: { '1': { color: '#2b6cb0', width: 0.36, cap: true } } }
  };

  // 도로와 강: g=풀, r=도로, w=강. 막다른 도로·끊긴 강 타일이 없어 도로/강은 격자 끝까지 이어지거나 고리를 이룬다.
  var roads = {
    id: 'roads',
    name: '도로와 강',
    desc: '풀(g)·도로(r)·강(w) 소켓. 도로와 강은 중간에 끊길 수 없고 다리로만 교차합니다.',
    mode: 'edges',
    tiles: [
      { id: 'grass', name: '풀밭', weight: 18, edges: ['g', 'g', 'g', 'g'], rotations: 1 },
      { id: 'road', name: '도로', weight: 2, edges: ['r', 'g', 'r', 'g'], rotations: 2 },
      { id: 'roadTurn', name: '도로 굽이', weight: 1, edges: ['r', 'r', 'g', 'g'], rotations: 4 },
      { id: 'roadTee', name: '삼거리', weight: 0.5, edges: ['r', 'r', 'r', 'g'], rotations: 4 },
      { id: 'river', name: '강', weight: 2, edges: ['w', 'g', 'w', 'g'], rotations: 2 },
      { id: 'riverTurn', name: '강 굽이', weight: 1, edges: ['w', 'w', 'g', 'g'], rotations: 4 },
      { id: 'bridge', name: '다리', weight: 0.7, edges: ['r', 'w', 'r', 'w'], rotations: 2 }
    ],
    style: {
      base: '#9fd27f', grid: '#8cc46a', order: ['w', 'r'],
      sockets: { w: { color: '#3b8ede', width: 0.5, cap: false }, r: { color: '#7b7266', width: 0.3, cap: false, dash: '#efe6c8' } }
    }
  };

  var list = [terrain, pipes, roads];
  var byId = {};
  list.forEach(function (t) { byId[t.id] = t; });
  return { list: list, byId: byId };
});
