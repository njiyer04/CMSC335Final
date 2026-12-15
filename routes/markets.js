const express = require("express");
const polymarket = require("../lib/polymarket");
const Forecast = require("../models/Forecast");

const router = express.Router();

const PAGE_SIZE = 24;

router.get("/", async (req, res, next) => {
  try {
    const q = (req.query.q || "").trim().slice(0, 100);
    const category = polymarket.findCategory(req.query.category) || polymarket.CATEGORIES[0];
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);

    let events;
    if (q) {
      events = await polymarket.searchEvents(q);
    } else {
      events = await polymarket.getEvents(category.slug, { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE });
    }

    res.render("markets", {
      title: q ? `Search: ${q}` : `${category.label} markets`,
      q,
      category,
      page,
      events,
      hasNext: !q && events.length > 0,
    });
  } catch (err) {
    next(err);
  }
});

router.get("/event/:slug", async (req, res, next) => {
  try {
    const event = await polymarket.getEventBySlug(req.params.slug);
    if (!event) {
      return res.status(404).render("error", { title: "Not available", message: "That event is not in one of this app's categories." });
    }

    let myForecasts = new Map();
    if (req.user) {
      const mine = await Forecast.find({ user: req.user._id, mode: "live", marketId: { $in: event.markets.map((m) => m.id) } });
      myForecasts = new Map(mine.map((f) => [f.marketId, f]));
    }

    res.render("event", { title: event.title, event, myForecasts });
  } catch (err) {
    next(err);
  }
});

router.get("/event/:slug/:marketId", async (req, res, next) => {
  try {
    const event = await polymarket.getEventBySlug(req.params.slug);
    const market = event && event.markets.find((m) => m.id === req.params.marketId);
    if (!market) {
      return res.status(404).render("error", { title: "Not found", message: "That market could not be found." });
    }

    const range = ["1d", "1w", "1m", "max"].includes(req.query.range) ? req.query.range : "1w";
    const buckets = { "1d": 600, "1w": 3600, "1m": 21600, max: 86400 };
    let history = [];
    try {
      if (market.tokenIds[0]) {
        history = await polymarket.getPriceHistory(market.tokenIds[0], { interval: range, bucketSeconds: buckets[range] });
      }
    } catch (err) {
      console.error(err.message);
    }

    const myForecast = req.user ? await Forecast.findOne({ user: req.user._id, mode: "live", marketId: market.id }) : null;

    const community = await Forecast.aggregate([
      { $match: { mode: "live", marketId: market.id, probability: { $ne: null } } },
      { $group: { _id: null, count: { $sum: 1 }, avg: { $avg: "$probability" } } },
    ]);

    res.render("market", {
      title: market.question,
      event,
      market,
      history,
      range,
      myForecast,
      community: community[0] || null,
      errors: req.query.error ? [String(req.query.error).slice(0, 300)] : [],
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
