// 확률 모델 학습·평가: 학습 1990–2017 → 검증 2018–(시간 순 분할). 결과를 data/model.json 에 저장.
// 실행: node tools/fit_model.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeMatches, computeElo, fitModel, evaluate, baseRates, evaluateBase, HOME_ADV } from '../src/core.js';

const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const load = (f) => JSON.parse(readFileSync(path.join(DATA, f), 'utf8'));
const meta = load('meta.json');
const teams = load('teams.json');
const matches = decodeMatches(load('matches.json'), meta.tournaments.map((t) => t[1]));
const elo = computeElo(matches, teams.length);

const train = { from: '1990-01-01', to: '2017-12-31' };
const test = { from: '2018-01-01', to: meta.last };
const t0 = Date.now();
const params = fitModel(matches, elo, train, HOME_ADV);
const ev = evaluate(matches, elo, params, test);
const rates = baseRates(matches, train);
const base = evaluateBase(matches, rates, test);
const round = (x, d = 4) => (x == null ? null : +x.toFixed(d));
const model = {
  params: { theta: params.theta, s: params.s, homeAdv: params.homeAdv },
  train: { ...train, n: params.trainN, logLoss: round(params.trainLogLoss) },
  test: { ...test, n: ev.n, logLoss: round(ev.logLoss), brier: round(ev.brier), accuracy: round(ev.accuracy),
    calibration: ev.calibration.map((b) => ({ ...b, predicted: round(b.predicted, 3), observed: round(b.observed, 3) })) },
  baseline: { rates: { home: mapR(rates.home), neutral: mapR(rates.neutral) },
    test: { n: base.n, logLoss: round(base.logLoss), brier: round(base.brier), accuracy: round(base.accuracy) } },
};
function mapR(r) { return { win: round(r.win), draw: round(r.draw), loss: round(r.loss), n: r.n }; }
writeFileSync(path.join(DATA, 'model.json'), JSON.stringify(model, null, 1));
console.log(`θ=${params.theta} s=${params.s} (학습 ${params.trainN}경기, ${Date.now() - t0}ms)`);
console.log(`검증 ${ev.n}경기: 로그 손실 ${ev.logLoss.toFixed(4)} · 브라이어 ${ev.brier.toFixed(4)} · 정답률 ${(ev.accuracy * 100).toFixed(1)}%`);
console.log(`기준 모델: 로그 손실 ${base.logLoss.toFixed(4)} · 브라이어 ${base.brier.toFixed(4)} · 정답률 ${(base.accuracy * 100).toFixed(1)}%`);
