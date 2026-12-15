const express = require("express");
const polymarket = require("../lib/polymarket");
const Forecast = require("../models/Forecast");

const router = express.Router();

router.get("/", async (req, res, next) => {
  try {
    const sections = await Promise.all(
      polymarket.CATEGORIES.map(async (category) => {
        try {
          return { category, events: (await polymarket.getEvents(category.slug, { limit: 6 })).slice(0, 3) };
        } catch (err) {
          console.error(err.message);
          return { category, events: [], failed: true };
        }
      })
    );

    const recent = req.user ? await Forecast.find({ user: req.user._id, status: { $ne: "pending" } }).sort({ updatedAt: -1 }).limit(3) : [];

    res.render("index", { title: "Home", sections, recent });
  } catch (err) {
    next(err);
  }
});

router.get("/about", (req, res) => {
  res.render("about", { title: "How it works" });
});

module.exports = router;
