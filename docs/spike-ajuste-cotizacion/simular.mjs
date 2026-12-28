// Spike #054: how many real rates are needed to trust the learned spread, and
// mean vs. median. Synthetic data with a fixed seed; no real movements.
// Usage: node docs/spike-ajuste-cotizacion/simular.mjs
// Plain numbers are fine here: these are ratios for a report, not money.

const RUNS = 20_000;
const SPREAD = 1.03; // real rate = 3 % above the API
const TYPO_CHANCE = 0.05; // chance that a stored sample is a typing mistake
const AFTER_JUMP = 1.08; // new spread in the regime-change table

let state = 54;
function random() {
  // mulberry32
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const gaussian = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());

const realRatio = (spread, noise) => spread * (1 + noise * gaussian());
function sample(spread, noise, typoChance) {
  const ratio = realRatio(spread, noise);
  if (random() >= typoChance) return ratio;
  return random() < 0.5 ? ratio * 10 : ratio / 10; // misplaced decimal point
}

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
function median(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Proposed rule: median of the samples, only if at least 3 of them are within 3 % of it; otherwise the raw API rate. */
function proposed(xs) {
  const m = median(xs);
  return xs.filter((x) => Math.abs(x / m - 1) <= 0.03).length >= 3 ? m : 1;
}

/** Mean absolute error (%) of the suggestion against the next real rate. */
function error(estimate, spreadNow, noise, buildSamples) {
  let total = 0;
  for (let i = 0; i < RUNS; i++) {
    const samples = buildSamples();
    const guess = samples.length === 0 ? 1 : estimate(samples);
    total += Math.abs(guess / realRatio(spreadNow, noise) - 1);
  }
  return ((100 * total) / RUNS).toFixed(2);
}
const repeat = (n, fn) => Array.from({ length: n }, fn);

for (const noise of [0.005, 0.015]) {
  for (const typo of [0, TYPO_CHANCE]) {
    console.log(`\nSpread 3 %, noise ${noise * 100} %, typos ${typo * 100} %: mean error (%)`);
    console.table(
      [0, 1, 2, 3, 5, 10].map((n) => {
        const build = () => repeat(n, () => sample(SPREAD, noise, typo));
        return {
          samples: n,
          mean: error(mean, SPREAD, noise, build),
          median: error(median, SPREAD, noise, build),
          proposed: error(proposed, SPREAD, noise, build),
        };
      }),
    );
  }
}

console.log("\nSpread jumps 3 % -> 8 %, noise 0.5 %, no typos: mean error (%) of the median by window size");
console.table(
  [0, 1, 2, 3, 4, 6].map((fresh) => {
    const row = { samplesAfterJump: fresh };
    for (const window of [3, 5, 10]) {
      const build = () =>
        [...repeat(10, () => sample(SPREAD, 0.005, 0)), ...repeat(fresh, () => sample(AFTER_JUMP, 0.005, 0))].slice(-window);
      row[`window${window}`] = error(median, AFTER_JUMP, 0.005, build);
    }
    return row;
  }),
);
