const Forecast = require("../models/Forecast");
const polymarket = require("./polymarket");

const RECHECK_MINUTES = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

async function resolveOpenForecasts(filter = {}) {
  const cutoff = new Date(Date.now() - RECHECK_MINUTES * 60 * 1000);
  const open = await Forecast.find({
    ...filter,
    mode: "live",
    status: "open",
    $or: [{ lastCheckedAt: { $exists: false } }, { lastCheckedAt: { $lt: cutoff } }],
  }).limit(100);
  if (!open.length) return;

  const ids = [...new Set(open.map((f) => f.marketId))];
  const markets = new Map();
  for (let i = 0; i < ids.length; i += 50) {
    const batch = await polymarket.getMarketsByIds(ids.slice(i, i + 50));
    batch.forEach((m) => markets.set(m.id, m));
  }

  for (const forecast of open) {
    const market = markets.get(forecast.marketId);
    forecast.lastCheckedAt = new Date();
    if (market && market.winnerIndex !== null) {
      forecast.score(market.winnerIndex);
    } else if (market && market.closed && !market.isOpen && market.prices.every((p) => p > 0 && p < 1)) {
      forecast.status = "void";
    }
    await forecast.save();
  }
}

function priceAt(history, time) {
  let price = null;
  for (const point of history) {
    if (point.t <= time) price = point.p;
    else break;
  }
  return price;
}

async function pickPracticeQuestion(categorySlug, excludeIds = []) {
  const markets = (await polymarket.getResolvedMarkets(categorySlug)).filter((m) => !excludeIds.includes(m.id));

  for (let i = markets.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [markets[i], markets[j]] = [markets[j], markets[i]];
  }

  for (const market of markets.slice(0, 8)) {
    const end = market.closedTime;
    const start = new Date(Math.max(end.getTime() - 7 * DAY_MS, (market.startDate || end).getTime()));
    const history = await polymarket.getPriceHistory(market.tokenIds[0], { start, end, bucketSeconds: 3600 });
    if (history.length < 6) continue;

    const first = history[0].t.getTime();
    const snapshotTime = new Date(Math.max(end.getTime() - DAY_MS, first + (end.getTime() - first) / 2));
    const crowd = priceAt(history, snapshotTime);
    if (crowd === null || crowd < 0.08 || crowd > 0.92) continue;

    return {
      market,
      snapshotTime,
      crowdProbability: crowd,
      historyBefore: history.filter((point) => point.t <= snapshotTime),
    };
  }
  return null;
}

module.exports = { resolveOpenForecasts, pickPracticeQuestion };
