const express = require("express");
const Forecast = require("../models/Forecast");
const { resolveOpenForecasts } = require("../lib/forecasting");

const router = express.Router();

async function buildLeaderboard(mode) {
  const match = { status: "resolved" };
  if (mode !== "all") match.mode = mode;

  return Forecast.aggregate([
    { $match: match },
    {
      $group: {
        _id: "$user",
        forecasts: { $sum: 1 },
        points: { $sum: "$points" },
        brier: { $avg: "$brierScore" },
        crowdBrier: { $avg: "$crowdBrierScore" },
        beatCrowd: { $sum: { $cond: [{ $lt: ["$brierScore", "$crowdBrierScore"] }, 1, 0] } },
      },
    },
    { $lookup: { from: "users", localField: "_id", foreignField: "_id", as: "user" } },
    { $unwind: "$user" },
    { $project: { _id: 0, username: "$user.username", forecasts: 1, points: 1, brier: 1, crowdBrier: 1, beatCrowd: 1 } },
    { $sort: { points: -1, brier: 1, forecasts: -1 } },
    { $limit: 50 },
  ]);
}

router.get("/", async (req, res, next) => {
  try {
    const mode = ["live", "practice", "all"].includes(req.query.mode) ? req.query.mode : "all";

    try {
      await resolveOpenForecasts();
    } catch (err) {
      console.error("Could not check for resolved markets:", err.message);
    }

    const [rows, totals] = await Promise.all([
      buildLeaderboard(mode),
      Forecast.aggregate([
        { $match: { status: { $in: ["open", "resolved"] } } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),
    ]);

    res.render("leaderboard", {
      title: "Leaderboard",
      mode,
      rows,
      openCount: totals.find((t) => t._id === "open")?.count || 0,
      resolvedCount: totals.find((t) => t._id === "resolved")?.count || 0,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
