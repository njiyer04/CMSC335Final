const express = require("express");
const mongoose = require("mongoose");
const Forecast = require("../models/Forecast");
const polymarket = require("../lib/polymarket");
const { requireUser } = require("../lib/auth");
const { pickPracticeQuestion } = require("../lib/forecasting");

const router = express.Router();
router.use(requireUser);

router.get("/", async (req, res, next) => {
  try {
    const recent = await Forecast.find({ user: req.user._id, mode: "practice", status: "resolved" }).sort({ resolvedAt: -1 }).limit(10);
    res.render("practice", { title: "Practice", recent });
  } catch (err) {
    next(err);
  }
});

router.post("/new", async (req, res, next) => {
  try {
    const category = polymarket.findCategory(req.body.category);
    if (!category) return res.redirect("/practice");

    const seen = await Forecast.distinct("marketId", { user: req.user._id, mode: "practice" });
    const question = await pickPracticeQuestion(category.slug, seen);
    if (!question) {
      return res.status(503).render("error", {
        title: "No practice question available",
        message: `No suitable resolved ${category.label} market was found right now. Try another category.`,
      });
    }

    const { market } = question;
    const pending = await Forecast.create({
      user: req.user._id,
      mode: "practice",
      status: "pending",
      marketId: market.id,
      question: market.question,
      eventTitle: market.event?.title,
      eventSlug: market.event?.slug,
      category: category.slug,
      image: market.image,
      outcomes: market.outcomes,
      marketEndDate: market.closedTime,
      crowdProbability: question.crowdProbability,
      crowdAsOf: question.snapshotTime,
    });

    res.redirect(`/practice/${pending._id}`);
  } catch (err) {
    next(err);
  }
});

async function findOwnPractice(req) {
  if (!mongoose.isValidObjectId(req.params.id)) return null;
  return Forecast.findOne({ _id: req.params.id, user: req.user._id, mode: "practice" });
}

router.get("/:id", async (req, res, next) => {
  try {
    const forecast = await findOwnPractice(req);
    if (!forecast) return res.status(404).render("error", { title: "Not found", message: "That practice question has expired." });

    if (forecast.status === "resolved") {
      return res.render("practice-result", { title: "Practice result", forecast });
    }

    let history = [];
    try {
      const [market] = await polymarket.getMarketsByIds([forecast.marketId]);
      if (market && market.tokenIds[0]) {
        const start = new Date(Math.max(forecast.crowdAsOf.getTime() - 6 * 24 * 3600 * 1000, (market.startDate || forecast.crowdAsOf).getTime()));
        history = await polymarket.getPriceHistory(market.tokenIds[0], { start, end: forecast.crowdAsOf, bucketSeconds: 3600 });
        history = history.filter((point) => point.t <= forecast.crowdAsOf);
      }
    } catch (err) {
      console.error(err.message);
    }

    res.render("practice-question", { title: "Practice question", forecast, history, errors: [] });
  } catch (err) {
    next(err);
  }
});

router.post("/:id", async (req, res, next) => {
  try {
    const forecast = await findOwnPractice(req);
    if (!forecast) return res.status(404).render("error", { title: "Not found", message: "That practice question has expired." });
    if (forecast.status !== "pending") return res.redirect(`/practice/${forecast._id}`);

    const percent = Number(req.body.probability);
    const reasoning = (req.body.reasoning || "").trim();
    const errors = [];
    if (!Number.isInteger(percent) || percent < 1 || percent > 99) errors.push("Your forecast must be a whole number from 1 to 99 percent.");
    if (reasoning.length > 500) errors.push("Your reasoning can be at most 500 characters.");
    if (errors.length) {
      return res.status(400).render("practice-question", { title: "Practice question", forecast, history: [], errors });
    }

    const [market] = await polymarket.getMarketsByIds([forecast.marketId]);
    if (!market || market.winnerIndex === null) {
      return res.status(502).render("error", { title: "Could not score", message: "Polymarket did not return a result for this market. Try a new question." });
    }

    forecast.probability = percent / 100;
    forecast.reasoning = reasoning;
    forecast.score(market.winnerIndex);
    await forecast.save();

    res.redirect(`/practice/${forecast._id}`);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
