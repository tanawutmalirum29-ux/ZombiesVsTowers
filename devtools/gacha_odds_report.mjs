// Pure probability report for independent draws from the currently unlocked pool.
// Run: node devtools/gacha_odds_report.mjs > devtools/gacha_odds_results.json
import { GACHA_POOLS, availablePool, poolChance, poolWeight } from "../scr/data/gachaPools.js";

const screenshotWallet = { money: 97733, diamond: 1461 };
const diamondStages = [20, 40, 60].map(clearedWave => {
  // bestWave stores the wave reached; the unlock contract uses bestWave - 1.
  const pool = availablePool("diamond", clearedWave + 1);
  const affordableDraws = Math.floor(screenshotWallet.diamond / pool.cost);
  return {
    clearedWave,
    reachedWave: clearedWave + 1,
    cost: pool.cost,
    totalWeight: pool.towers.reduce((total, type) => total + poolWeight(pool, type), 0),
    rows: pool.towers.map(type => {
      const probability = poolChance(pool, type) / 100;
      return {
        type,
        weight: poolWeight(pool, type),
        chancePercent: probability * 100,
        expectedDrawsForFirstCopy: 1 / probability,
        expectedGemsForFirstCopy: pool.cost / probability,
        noCopyPercent: Object.fromEntries([10, 20, 50].map(n => [n, 100 * (1 - probability) ** n])),
        screenshotWallet: {
          affordableDraws,
          gemsLeft: screenshotWallet.diamond % pool.cost,
          expectedCopies: affordableDraws * probability,
          noCopyPercent: 100 * (1 - probability) ** affordableDraws,
        },
      };
    }),
  };
});

const wallets = Object.entries(GACHA_POOLS).map(([poolKey, pool]) => ({
  pool: poolKey,
  currency: pool.currency,
  cost: pool.cost,
  affordableDraws: Math.floor(screenshotWallet[pool.currency] / pool.cost),
  remainder: screenshotWallet[pool.currency] % pool.cost,
  condition: "Each row is a separate allocation of the same wallet, not simultaneous purchases.",
}));

const coinPools = Object.entries(GACHA_POOLS)
  .filter(([, pool]) => pool.currency === "money")
  .map(([poolKey, pool]) => ({
    pool: poolKey,
    cost: pool.cost,
    rows: pool.towers.map(type => ({
      type,
      chancePercent: poolChance(pool, type),
      expectedGoldForFirstCopy: pool.cost * 100 / poolChance(pool, type),
    })),
  }));

console.log(JSON.stringify({
  model: "independent_gacha_draws_no_guarantees",
  source: "scr/data/gachaPools.js",
  formulas: {
    chance: "weight / sum of weights for currently unlocked outcomes",
    noCopyAfterN: "(1 - p)^n",
    expectedDrawsForFirstCopy: "1 / p",
    expectedCopiesInN: "n * p",
  },
  assumptions: [
    "The selected pool, unlock state and per-outcome weights stay fixed throughout each calculation.",
    "No first-draw substitution, point exchange, pity, ownership bias or guaranteed tenth draw.",
    "Expectations are long-run averages; no finite number of draws guarantees a requested outcome.",
    "This is exact probability arithmetic, not a combat simulation or an observed player outcome.",
  ],
  screenshotWallet,
  wallets,
  diamondStages,
  coinPools,
}, null, 2));
