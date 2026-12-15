const express = require("express");
const mongoose = require("mongoose");
const Forecast = require("../models/Forecast");
const polymarket = require("../lib/polymarket");
const { requireUser } = require("../lib/auth");
const { resolveOpenForecasts } = require("../lib/forecasting");

const router = express.Router();
router.use(requireUser);

function readForecastForm(body) {
  const errors = [];
  const percent = Number(body.probability);
  if (!Number.isInteger(percent) || percent < 1 || percent > 99) {
    errors.push("Your forecast must be a whole number from 1 to 99 percent.");
  }
  const reasoning = (body.reasoning || "").trim();
  if (reasoning.length > 500) errors.push("Your reasoning can be at most 500 characters.");
  return { errors, probability: percent / 100, reasoning };
}

async function loadOpenMarket(eventSlug, marketId) {
  const event = await polymarket.getEventBySlug(eventSlug);
  const market = event && event.markets.find((m) => m.id === marketId);
  return { event, market };
}

async function findOwnForecast(req) {
  if (!mongoose.isValidObjectId(req.params.id)) return null;
  return Forecast.findOne({ _id: req.params.id, user: req.user._id });
}

function notFound(res) {
  return res.status(404).render("error", { title: "Not found", message: "That forecast does not exist or is not yours." });
}

router.get("/", async (req, res, next) => {
  try {
    try {
      await resolveOpenForecasts({ user: req.user._id });
    } catch (err) {
      console.error("Could not check for resolved markets:", err.message);
    }

    const [open, resolved, voided, summary] = await Promise.all([
      Forecast.find({ user: req.user._id, status: "open" }).sort({ marketEndDate: 1 }),
      Forecast.find({ user: req.user._id, status: "resolved" }).sort({ resolvedAt: -1 }),
      Forecast.find({ user: req.user._id, status: "void" }).sort({ updatedAt: -1 }),
      Forecast.aggregate([
        { $match: { user: req.user._id, status: "resolved" } },
        {
          $group: {
            _id: "$mode",
            count: { $sum: 1 },
            points: { $sum: "$points" },
            brier: { $avg: "$brierScore" },
            crowdBrier: { $avg: "$crowdBrierScore" },
            beatCrowd: { $sum: { $cond: [{ $lt: ["$brierScore", "$crowdBrierScore"] }, 1, 0] } },
          },
        },
      ]),
    ]);

    const tab = req.query.tab === "resolved" ? "resolved" : "open";
    res.render("forecasts", {
      title: "My forecasts",
      tab,
      open,
      resolved,
      voided,
      summary: {
        live: summary.find((s) => s._id === "live") || null,
        practice: summary.find((s) => s._id === "practice") || null,
      },
      message: req.query.message || null,
    });
  } catch (err) {
    next(err);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const eventSlug = String(req.body.eventSlug || "");
    const marketId = String(req.body.marketId || "");
    const back = `/markets/event/${encodeURIComponent(eventSlug)}/${encodeURIComponent(marketId)}`;

    const { errors, probability, reasoning } = readForecastForm(req.body);
    if (errors.length) return res.redirect(`${back}?error=${encodeURIComponent(errors.join(" "))}`);

    const existing = await Forecast.findOne({ user: req.user._id, mode: "live", marketId });
    if (existing) return res.redirect(`/forecasts/${existing._id}/edit`);

    const { event, market } = await loadOpenMarket(eventSlug, marketId);
    if (!market) return notFound(res);
    if (!market.isOpen) {
      return res.redirect(`${back}?error=${encodeURIComponent("This market has closed, so it no longer takes forecasts.")}`);
    }

    await Forecast.create({
      user: req.user._id,
      mode: "live",
      status: "open",
      marketId: market.id,
      question: market.question,
      eventTitle: event.title,
      eventSlug: event.slug,
      category: event.category,
      image: market.image || event.image,
      outcomes: market.outcomes,
      marketEndDate: market.endDate || event.endDate,
      probability,
      reasoning,
      crowdProbability: market.prices[0],
      crowdAsOf: new Date(),
    });

    res.redirect("/forecasts?message=created");
  } catch (err) {
    next(err);
  }
});

router.get("/:id/edit", async (req, res, next) => {
  try {
    const forecast = await findOwnForecast(req);
    if (!forecast) return notFound(res);
    if (forecast.mode !== "live" || forecast.status !== "open") {
      return res.redirect("/forecasts?tab=resolved&message=locked");
    }
    res.render("forecast-edit", { title: "Edit forecast", forecast, errors: [] });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/update", async (req, res, next) => {
  try {
    const forecast = await findOwnForecast(req);
    if (!forecast) return notFound(res);
    if (forecast.mode !== "live" || forecast.status !== "open") {
      return res.redirect("/forecasts?tab=resolved&message=locked");
    }

    const { errors, probability, reasoning } = readForecastForm(req.body);
    if (errors.length) {
      forecast.probability = Number(req.body.probability) / 100 || forecast.probability;
      forecast.reasoning = reasoning;
      return res.status(400).render("forecast-edit", { title: "Edit forecast", forecast, errors });
    }

    const { market } = await loadOpenMarket(forecast.eventSlug, forecast.marketId);
    if (!market || !market.isOpen) {
      return res.status(400).render("forecast-edit", {
        title: "Edit forecast",
        forecast,
        errors: ["This market has closed, so the forecast can no longer be changed."],
      });
    }

    forecast.probability = probability;
    forecast.reasoning = reasoning;
    forecast.crowdProbability = market.prices[0];
    forecast.crowdAsOf = new Date();
    await forecast.save();

    res.redirect("/forecasts?message=updated");
  } catch (err) {
    next(err);
  }
});

router.post("/:id/delete", async (req, res, next) => {
  try {
    const forecast = await findOwnForecast(req);
    if (!forecast) return notFound(res);
    if (forecast.status !== "open" && forecast.status !== "void") {
      return res.redirect("/forecasts?tab=resolved&message=locked");
    }
    await forecast.deleteOne();
    res.redirect("/forecasts?message=deleted");
  } catch (err) {
    next(err);
  }
});

module.exports = router;
