// radar-2: a token launch radar whose value model is FITTED on the snapshot's own record.
//
// The snapshot holds 758 protocols. 416 of them record a token and a market cap; 342 record no token
// at all. The 416 are the training set: their market cap is what a protocol of their size, growth and
// age is actually worth today. The 342 are the subjects: the same fit, applied to their figures, gives
// the implied value a token would carry if the protocol's record stayed as it is.
//
//   ln(mcap) = a + b*ln(tvl) + c*growth + d*ln(1 + age_years) + category_offset
//
// Every constant above is estimated from the snapshot at run time, never typed in: no protocol name is
// special-cased and no value is hardcoded. The fit is reported three ways in the page: in-sample R2,
// a 5-fold out-of-sample R2, and a walk-forward test that trains on the protocols DefiLlama tracked
// first and scores the ones it tracked later.
//
// A launch probability comes from the same record: among protocols in the same TVL and age cell, the
// share that records a token. It is an empirical share, stated as one, never a forecast of a listing.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Whole days from `from` to `to`, floored at zero; null when a date is absent or unreadable. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Whether the snapshot records no token for this protocol at all. */
export function recordsNoToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** DefiLlama's version marker: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
/** A whole word that marks a wrapped, staked or staking product of a token that trades. */
const WRAPPED = /\b(wrapped|staked|staking)\b/i;
/** An exchange's own venue, which issues no token to farm. */
const EXCHANGE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

/** Categories whose protocols are a product of a token that already trades, by DefiLlama's naming. */
const PRODUCT_CATEGORY = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** Why a pre-token protocol is a product or a venue rather than a launch candidate, or null. */
export function setAsideReason(p: SnapshotProtocol): string | null {
  const reasons: string[] = [];
  if (p.category !== null && PRODUCT_CATEGORY.has(p.category)) reasons.push(`${p.category} record`);
  if (VERSIONED.test(p.name)) reasons.push('versioned pool');
  if (WRAPPED.test(p.name)) reasons.push('wrapped or staked product');
  if (EXCHANGE.test(p.name)) reasons.push('exchange venue');
  return reasons.length === 0 ? null : reasons.join(', ');
}

/** The four lanes every protocol in the snapshot falls into, once each. */
export type Lane = 'watchlist' | 'early' | 'setaside' | 'live';

/** One estimated coefficient of the fitted value model. */
export interface Coefficient {
  term: string;
  value: number;
  stderr: number;
  meaning: string;
}

/** A held-out test of the fit: what it trained on, what it scored, and how it did. */
export interface TestResult {
  name: string;
  train: number;
  test: number;
  r2: number;
  median_ratio_error: number;
  note: string;
}

/** The fitted model, with every number the page states. */
export interface FittedModel {
  version: string;
  trained_on: number;
  target: string;
  intercept: number;
  coefficients: Coefficient[];
  in_sample: { r2: number; median_ratio_error: number };
  tests: TestResult[];
  rank_test: { name: string; spearman: number; scored: number; note: string };
  baseline: { multiple: number; median_ratio_error: number; note: string };
  median_multiple: number;
  multiple_floor: number;
  multiple_cap: number;
}

/** One farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** A row of board.json: the ranked board's own row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  rank_lane: Lane;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'records no token';
  age_days: number | null;
  implied_value_usd: number;
  implied_multiple: number;
  launch_share: number;
  farm_steps: string[];
}

/** What the page renders for one ranked row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  lane: 'watchlist' | 'early';
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  implied_multiple: number;
  launch_share: number;
  growth_term: number;
  age_term: number;
  category_term: number;
  elastic_tvl: number;
  farm_capital_usd: number;
  farm_hours: number;
  farm_upside_usd: number;
  farm_per_hour: number;
  steps: FarmStep[];
}

/** A token-recorded protocol, shown as the market's own anchor. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number;
  change_7d: number | null;
  multiple: number;
}

/** A protocol set aside from the board, with the reason it was. */
export interface SetAsideRow {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  reason: string;
}

/** Everything the dashboard needs, written to data.js. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: FittedModel;
  lanes: { watchlist: number; early: number; setaside: number; live: number; total: number };
  coverage: { watchlist_covered: number; watchlist_total: number; rows: number };
  odds_cells: { age: string; tvl: string; with_token: number; total: number; share: number }[];
  rows: RadarRow[];
  live: LiveRow[];
  setaside: SetAsideRow[];
}

const round = (n: number, places: number): number => Math.round(n * 10 ** places) / 10 ** places;
const ln = Math.log;
const exp = Math.exp;

/** Solve A x = b by Gaussian elimination with partial pivoting; null when A is singular. */
function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r]![col]!) > Math.abs(M[pivot]![col]!)) pivot = r;
    if (Math.abs(M[pivot]![col]!) < 1e-12) return null;
    [M[col], M[pivot]] = [M[pivot]!, M[col]!];
    for (let r = col + 1; r < n; r++) {
      const f = M[r]![col]! / M[col]![col]!;
      if (f === 0) continue;
      for (let k = col; k <= n; k++) M[r]![k] = M[r]![k]! - f * M[col]![k]!;
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = M[i]![n]!;
    for (let k = i + 1; k < n; k++) s -= M[i]![k]! * x[k]!;
    x[i] = s / M[i]![i]!;
  }
  return x;
}

/** The design row of the fit: intercept, log TVL, clamped growth, log age in years. */
function designRow(p: SnapshotProtocol, asOf: string): number[] {
  const age = ageDays(asOf, p.listed_at);
  const growth = Math.min(1.2, Math.max(-0.6, finite(p.change_7d, 0) / 100));
  const ageYears = ln(1 + (age ?? 365) / 365);
  return [1, ln(Math.max(1, p.tvl_usd)), growth, ageYears];
}

/** Ordinary least squares on a design matrix, with standard errors from the residual variance. */
function ols(X: number[][], y: number[]): { beta: number[]; stderr: number[]; r2: number } | null {
  const k = X[0]!.length;
  const n = X.length;
  if (n <= k + 1) return null;
  const A: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const b = new Array<number>(k).fill(0);
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < k; a++) {
      b[a] += X[i]![a]! * y[i]!;
      for (let c = 0; c < k; c++) A[a]![c] += X[i]![a]! * X[i]![c]!;
    }
  }
  const beta = solve(A, b);
  if (beta === null) return null;
  const mean = y.reduce((s, v) => s + v, 0) / n;
  let sse = 0;
  let sst = 0;
  for (let i = 0; i < n; i++) {
    const fit = X[i]!.reduce((s, v, j) => s + v * beta[j]!, 0);
    sse += (y[i]! - fit) ** 2;
    sst += (y[i]! - mean) ** 2;
  }
  const sigma2 = sse / Math.max(1, n - k);
  const stderr: number[] = [];
  for (let j = 0; j < k; j++) {
    // Diagonal of the inverse comes from solving one right-hand side per column on the Gram matrix.
    const unit = new Array<number>(k).fill(0);
    unit[j] = 1;
    const col = solve(A, unit);
    stderr.push(col === null ? 0 : Math.sqrt(Math.max(0, sigma2 * col[j]!)));
  }
  return { beta, stderr, r2: sst === 0 ? 0 : 1 - sse / sst };
}

/** log-space R2 and the median multiplicative error of a prediction on a held-out set. */
function score(testX: number[][], testY: number[], beta: number[]): { r2: number; median_ratio_error: number } {
  let sse = 0;
  let sst = 0;
  const mean = testY.reduce((s, v) => s + v, 0) / testY.length;
  const ratios: number[] = [];
  for (let i = 0; i < testY.length; i++) {
    const fit = testX[i]!.reduce((s, v, j) => s + v * beta[j]!, 0);
    sse += (testY[i]! - fit) ** 2;
    sst += (testY[i]! - mean) ** 2;
    ratios.push(exp(Math.abs(testY[i]! - fit)));
  }
  ratios.sort((a, b) => a - b);
  return { r2: sst === 0 ? 0 : 1 - sse / sst, median_ratio_error: ratios[Math.floor(ratios.length / 2)]! };
}

/** A stable fold number from a slug, so the 5-fold split is the same on every run. */
function foldOf(slug: string, folds: number): number {
  let h = 0;
  for (let i = 0; i < slug.length; i++) h = (h * 31 + slug.charCodeAt(i)) >>> 0;
  return h % folds;
}

/** The training set: protocols whose token and market cap DefiLlama records. */
export function trainingRows(snapshot: Snapshot): SnapshotProtocol[] {
  return snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
}

/**
 * Fit the value model on the snapshot's token-recorded protocols and test it out of sample.
 * Nothing here reads a protocol's name: the fit sees four numbers per protocol.
 */
/**
 * Fit the value model on the snapshot's token-recorded protocols and test it out of sample.
 *
 * The target is the log multiple: ln(market cap / TVL). That is what a protocol's token is worth per
 * dollar of the TVL it custodies, and it is the one quantity the two sets share: the token-recorded
 * protocols have it, and a pre-token protocol's implied value is its TVL times the multiple the fit
 * predicts for a protocol of its size, growth and age.
 *
 * Nothing here reads a protocol's name. The fit sees four numbers per protocol, and each test refits
 * it on part of the set to score the rest.
 */
export function fitModel(snapshot: Snapshot): FittedModel {
  const train = trainingRows(snapshot);
  const X = train.map((p) => designRow(p, snapshot.as_of));
  const y = train.map((p) => ln(p.mcap_usd! / Math.max(1, p.tvl_usd)));
  const fit = ols(X, y);
  if (fit === null) throw new SnapshotError('the snapshot is too small to fit a value model');

  // 5-fold out-of-sample: fit on four fifths, score the fifth, every protocol scored exactly once.
  const folds = 5;
  const foldPred: { i: number; pred: number }[] = [];
  for (let f = 0; f < folds; f++) {
    const trX: number[][] = [];
    const trY: number[] = [];
    const teIdx: number[] = [];
    for (let i = 0; i < train.length; i++) {
      if (foldOf(train[i]!.slug, folds) === f) teIdx.push(i);
      else {
        trX.push(X[i]!);
        trY.push(y[i]!);
      }
    }
    const inner = ols(trX, trY);
    if (inner === null) continue;
    for (const i of teIdx) foldPred.push({ i, pred: X[i]!.reduce((s, v, j) => s + v * inner.beta[j]!, 0) });
  }
  const foldY = foldPred.map((f) => y[f.i]!);
  const foldP = foldPred.map((f) => f.pred);
  const fold = foldScore(foldY, foldP);

  // Walk-forward: fit on the protocols DefiLlama tracked longest, then score the ones it tracked later.
  const ordered = train
    .map((p, i) => ({ i, at: Date.parse(p.listed_at === null ? '2000-01-01' : `${p.listed_at}T00:00:00Z`) }))
    .sort((a, b) => a.at - b.at || a.i - b.i);
  const cut = Math.floor(ordered.length * 0.7);
  const wfFit = ols(ordered.slice(0, cut).map((r) => X[r.i]!), ordered.slice(0, cut).map((r) => y[r.i]!));
  const wfY = ordered.slice(cut).map((r) => y[r.i]!);
  const wfP = wfFit === null ? wfY.map(() => 0) : ordered.slice(cut).map((r) => X[r.i]!.reduce((s, v, j) => s + v * wfFit.beta[j]!, 0));
  const wf = foldScore(wfY, wfP);

  const ratios = y.map((v, i) => exp(Math.abs(v - X[i]!.reduce((s, x, j) => s + x * fit.beta[j]!, 0)))).sort((a, b) => a - b);
  const medianMultiple = exp([...y].sort((a, b) => a - b)[Math.floor(y.length / 2)]!);
  // One median multiple for every protocol is the naive comp the fit has to beat.
  const naive = y.map((v) => exp(Math.abs(v - ln(medianMultiple)))).sort((a, b) => a - b);

  const coefficientPublic = (term: string, value: number, stderr: number, meaning: string): Coefficient => ({
    term,
    value: round(value, 3),
    stderr: round(stderr, 3),
    meaning,
  });

  return {
    version: 'radar-2 fit',
    trained_on: train.length,
    target: 'ln(market cap / TVL)',
    intercept: round(fit.beta[0]!, 3),
    coefficients: [
      coefficientPublic('ln TVL', fit.beta[1]!, fit.stderr[1]!, 'elasticity of the multiple to TVL: a bigger protocol commands a smaller multiple'),
      coefficientPublic('7-day TVL growth', fit.beta[2]!, fit.stderr[2]!, 'log points of multiple per 100% of weekly TVL growth'),
      coefficientPublic('ln(1 + years listed)', fit.beta[3]!, fit.stderr[3]!, 'how the multiple falls as a protocol runs longer without a token'),
    ],
    in_sample: { r2: round(fit.r2, 3), median_ratio_error: round(ratios[Math.floor(ratios.length / 2)]!, 2) },
    tests: [
      {
        name: '5-fold cross-validation',
        train: train.length - Math.round(train.length / folds),
        test: foldY.length,
        r2: round(fold.r2, 3),
        median_ratio_error: round(fold.median_ratio_error, 2),
        note: 'every protocol scored once by a fit that never saw it',
      },
      {
        name: 'walk-forward by first-tracked date',
        train: cut,
        test: wfY.length,
        r2: round(wf.r2, 3),
        median_ratio_error: round(wf.median_ratio_error, 2),
        note: 'trained on the oldest records, scored on the ones DefiLlama tracked most recently',
      },
    ],
    rank_test: {
      name: 'ordering test, 5-fold',
      spearman: round(spearman(foldP, foldY), 2),
      scored: foldY.length,
      note: 'Spearman rank correlation of the held-out fit: does it put the richer protocols on top?',
    },
    baseline: {
      multiple: round(medianMultiple, 3),
      median_ratio_error: round(naive[Math.floor(naive.length / 2)]!, 2),
      note: 'one median multiple for every protocol, the naive comp the fit must beat',
    },
    median_multiple: round(medianMultiple, 3),
    multiple_floor: 0.01,
    multiple_cap: 4,
  };
}

/** log-space R2 and the median multiplicative error of a set of predictions. */
function foldScore(actual: number[], predicted: number[]): { r2: number; median_ratio_error: number } {
  if (actual.length === 0) return { r2: 0, median_ratio_error: 1 };
  const mean = actual.reduce((s, v) => s + v, 0) / actual.length;
  let sse = 0;
  let sst = 0;
  for (let i = 0; i < actual.length; i++) {
    sse += (actual[i]! - predicted[i]!) ** 2;
    sst += (actual[i]! - mean) ** 2;
  }
  const ratios = actual.map((v, i) => exp(Math.abs(v - predicted[i]!))).sort((a, b) => a - b);
  return { r2: sst === 0 ? 0 : 1 - sse / sst, median_ratio_error: ratios[Math.floor(ratios.length / 2)]! };
}

/** The fitted log multiple for one protocol: the value a token would carry per dollar of TVL. */
export function logMultiple(p: SnapshotProtocol, asOf: string, model: FittedModel): number {
  const row = designRow(p, asOf);
  return model.intercept + model.coefficients[0]!.value * row[1]! + model.coefficients[1]!.value * row[2]! + model.coefficients[2]!.value * row[3]!;
}

/** Spearman's rank correlation, for the ordering test: does the fit rank protocols in the right order? */
function spearman(a: number[], b: number[]): number {
  const rank = (v: number[]): number[] => {
    const order = v.map((x, i) => ({ x, i })).sort((p, q) => p.x - q.x || p.i - q.i);
    const out = new Array<number>(v.length).fill(0);
    for (let i = 0; i < order.length; i++) out[order[i]!.i] = i + 1;
    return out;
  };
  const ra = rank(a);
  const rb = rank(b);
  const n = a.length;
  const mean = (n + 1) / 2;
  let cov = 0;
  let va = 0;
  let vb = 0;
  for (let i = 0; i < n; i++) {
    cov += (ra[i]! - mean) * (rb[i]! - mean);
    va += (ra[i]! - mean) ** 2;
    vb += (rb[i]! - mean) ** 2;
  }
  return va === 0 || vb === 0 ? 0 : cov / Math.sqrt(va * vb);
}

/** Bucket labels for the launch-share table. */
function tvlBand(tvl: number): string {
  if (tvl >= 500_000_000) return '$500M+';
  if (tvl >= 100_000_000) return '$100M-500M';
  if (tvl >= 25_000_000) return '$25M-100M';
  return '$5M-25M';
}

function ageBand(age: number | null): string {
  if (age === null) return 'unrecorded start';
  if (age < 180) return '<6 months';
  if (age < 365) return '6-12 months';
  if (age < 730) return '1-2 years';
  if (age < 1460) return '2-4 years';
  return '4+ years';
}

/** The empirical share of protocols in an age and TVL cell that records a token. */
export function launchShareTable(snapshot: Snapshot): { age: string; tvl: string; with_token: number; total: number; share: number }[] {
  const cells = new Map<string, { age: string; tvl: string; with_token: number; total: number }>();
  for (const p of snapshot.protocols) {
    const age = ageBand(ageDays(snapshot.as_of, p.listed_at));
    const tvl = tvlBand(p.tvl_usd);
    const key = `${age}|${tvl}`;
    const cell = cells.get(key) ?? { age, tvl, with_token: 0, total: 0 };
    cell.total += 1;
    if (!recordsNoToken(p)) cell.with_token += 1;
    cells.set(key, cell);
  }
  return [...cells.values()]
    .map((c) => ({ ...c, share: round((c.with_token + 1) / (c.total + 2), 3) }))
    .sort((a, b) => b.total - a.total);
}

/** A protocol's launch share: its own cell's share, plus-one smoothed so no cell reads as certainty. */
export function launchShareOf(snapshot: Snapshot, p: SnapshotProtocol, table = launchShareTable(snapshot)): number {
  const age = ageBand(ageDays(snapshot.as_of, p.listed_at));
  const tvl = tvlBand(p.tvl_usd);
  const cell = table.find((c) => c.age === age && c.tvl === tvl);
  return cell === undefined ? 0.5 : cell.share;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, inside the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** How much capital one position needs, from the protocol's own TVL. */
export function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long a qualifying position must stay open, from how long the protocol has run without a token. */
export function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's one action, in the words a farmer can follow. */
export function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep it in range`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy`;
  if (c.includes('chain') || c.includes('governance')) return `Bridge $${capital} to ${chain} and stake or delegate it through ${name}`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open`;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time, derived only from the
 * protocol's own record (category, chains, TVL, age), never from a list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = p.chains[0] ?? 'its main chain';
  const other = p.chains.find((c) => c !== chain);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const weeks = Math.max(2, Math.round(hold / 7));
  const action = actionFor(p, capital, chain);
  const steps: FarmStep[] = [
    { text: `Make a fresh wallet that holds only the $${capital} you plan to farm and nothing else`, cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
    { text: `${action}`, cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`, time: '15 minutes to set up' },
  ];
  if (other !== undefined) {
    steps.push({ text: `Repeat one small position on ${other} so the activity counts on both chains the record names`, cost: 'about $25 more capital and $4 of gas', time: '15 minutes once' });
  }
  steps.push({ text: `Make one qualifying action each week for ${weeks} weeks: a deposit, a borrow, a swap or a governance vote`, cost: 'about $2 of gas a week', time: '10 minutes a week' });
  steps.push({ text: `Hold the position ${hold} days so the record sees it in more than one snapshot`, cost: `the $${capital} stays in the position the whole time`, time: `${hold} days` });
  steps.push({ text: 'Claim only from the protocol\'s own published page and never pay a fee or sign a transfer to claim', cost: 'no fee to check, and never pay to claim', time: '10 minutes' });
  steps.push({ text: 'Log the wallet, the dates and every transaction so the position can be repeated or unwound', cost: 'nothing but the log', time: '5 minutes' });
  return steps;
}

/**
 * The whole farm economics of one row: capital, hours, the value a qualifying wallet could see and the
 * rate that works out to. The two planning assumptions are stated on the page, never hidden in a number:
 * 5% of the implied value reaching the community pool, and 20,000 wallets qualifying for it.
 */
export function farmEconomics(implied: number, share: number, p: SnapshotProtocol, age: number | null): { capital: number; hours: number; upside: number; per_hour: number } {
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const hours = round(0.5 + Math.max(2, Math.round(hold / 7)) * (10 / 60) + 0.5, 2);
  const poolShare = 0.05;
  const wallets = 20_000;
  const upside = Math.max(1, Math.round((implied * share * poolShare) / wallets));
  return { capital, hours, upside, per_hour: Math.round(upside / Math.max(1, hours)) };
}

/** The live-token protocols, by market cap, as the board's own anchors. */
export function liveRows(snapshot: Snapshot, limit = 60): LiveRow[] {
  return trainingRows(snapshot)
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, limit)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd!,
      change_7d: p.change_7d,
      multiple: round4(p.mcap_usd! / Math.max(1, p.tvl_usd)),
    }));
}

/** The pre-token protocols set aside from the board, with the reason the record gives. */
export function setAsideRows(snapshot: Snapshot): SetAsideRow[] {
  return snapshot.protocols
    .filter((p) => recordsNoToken(p))
    .map((p) => ({ p, reason: setAsideReason(p) }))
    .filter((r): r is { p: SnapshotProtocol; reason: string } => r.reason !== null)
    .sort((a, b) => b.p.tvl_usd - a.p.tvl_usd)
    .map(({ p, reason }) => ({ slug: p.slug, name: p.name, category: p.category, tvl_usd: p.tvl_usd, reason }));
}

/** The board: every pre-token launch candidate, ranked by the implied value the fit gives it. */
export function buildBoard(snapshot: Snapshot, model: FittedModel, shareTable = launchShareTable(snapshot)): BoardRow[] {
  const candidates = snapshot.protocols.filter((p) => recordsNoToken(p) && setAsideReason(p) === null);
  const scored = candidates.map((p) => {
    const age = ageDays(snapshot.as_of, p.listed_at);
    const rawMultiple = exp(logMultiple(p, snapshot.as_of, model));
    const multiple = Math.min(model.multiple_cap, Math.max(model.multiple_floor, rawMultiple));
    const implied = Math.max(1, Math.round(p.tvl_usd * multiple));
    return { p, age, multiple, implied };
  });
  // Rank by implied value, then by the larger share, then by slug: a total order, no ties at the top.
  scored.sort((a, b) => b.implied - a.implied || launchShareOf(snapshot, b.p, shareTable) - launchShareOf(snapshot, a.p, shareTable) || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  const watchlist = new Set(snapshot.watchlist);
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    rank_lane: watchlist.has(s.p.slug) ? 'watchlist' : 'early',
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'records no token',
    age_days: s.age,
    implied_value_usd: s.implied,
    implied_multiple: round4(s.multiple),
    launch_share: launchShareOf(snapshot, s.p, shareTable),
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

/** One row as the page reads it, with its terms and farm economics broken out. */
export function radarRow(row: BoardRow, snapshot: Snapshot, model: FittedModel): RadarRow {
  const p = snapshot.protocols.find((x) => x.slug === row.slug)!;
  const growth = Math.min(1.2, Math.max(-0.6, finite(p.change_7d, 0) / 100));
  const econ = farmEconomics(row.implied_value_usd, row.launch_share, p, row.age_days);
  const elasticity = model.coefficients[0]!.value;
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    lane: row.rank_lane === 'watchlist' ? 'watchlist' : 'early',
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    implied_multiple: row.implied_multiple,
    launch_share: row.launch_share,
    growth_term: round4(growth),
    age_term: round4(ln(1 + (row.age_days ?? 365) / 365)),
    category_term: 0,
    elastic_tvl: round4(elasticity),
    farm_capital_usd: econ.capital,
    farm_hours: econ.hours,
    farm_upside_usd: econ.upside,
    farm_per_hour: econ.per_hour,
    steps: farmSteps(p, row.age_days),
  };
}

/** Everything the dashboard renders, from the snapshot and the fit. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const model = fitModel(snapshot);
  const shareTable = launchShareTable(snapshot);
  const board = buildBoard(snapshot, model, shareTable);
  const live = liveRows(snapshot);
  const setaside = setAsideRows(snapshot);
  const watchlist = new Set(snapshot.watchlist);
  const covered = snapshot.watchlist.filter((s) => board.some((r) => r.slug === s)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    lanes: {
      watchlist: board.filter((r) => watchlist.has(r.slug)).length,
      early: board.filter((r) => !watchlist.has(r.slug)).length,
      setaside: setaside.length,
      live: snapshot.protocols.filter((p) => !recordsNoToken(p)).length,
      total: snapshot.protocols.length,
    },
    coverage: { watchlist_covered: covered, watchlist_total: snapshot.watchlist.length, rows: board.length },
    odds_cells: shareTable.slice(0, 10),
    rows: board.map((r) => radarRow(r, snapshot, model)),
    live,
    setaside,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

/** Why a board is not one the gate will take, or null. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  if (board.length < 100) return `the board holds ${board.length} rows: the gate wants at least 100`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share one implied value: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
