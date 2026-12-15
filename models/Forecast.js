const mongoose = require("mongoose");

const forecastSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    mode: { type: String, enum: ["live", "practice"], required: true },
    status: { type: String, enum: ["pending", "open", "resolved", "void"], default: "open" },
    marketId: { type: String, required: true },
    question: { type: String, required: true },
    eventTitle: String,
    eventSlug: String,
    category: String,
    image: String,
    outcomes: {
      type: [String],
      validate: { validator: (v) => v.length === 2, message: "A market must have two outcomes." },
    },
    marketEndDate: Date,
    probability: { type: Number, min: 0.01, max: 0.99 },
    reasoning: { type: String, trim: true, maxlength: 500 },
    crowdProbability: { type: Number, min: 0, max: 1, required: true },
    crowdAsOf: { type: Date, required: true },
    winnerIndex: { type: Number, enum: [0, 1] },
    brierScore: Number,
    crowdBrierScore: Number,
    points: Number,
    resolvedAt: Date,
    lastCheckedAt: Date,
  },
  { timestamps: true }
);

forecastSchema.index({ user: 1, marketId: 1 }, { unique: true, partialFilterExpression: { mode: "live" } });

forecastSchema.index({ createdAt: 1 }, { expireAfterSeconds: 86400, partialFilterExpression: { status: "pending" } });

forecastSchema.virtual("winner").get(function () {
  return this.winnerIndex == null ? null : this.outcomes[this.winnerIndex];
});

forecastSchema.methods.score = function (winnerIndex) {
  const result = winnerIndex === 0 ? 1 : 0;
  this.winnerIndex = winnerIndex;
  this.brierScore = (this.probability - result) ** 2;
  this.crowdBrierScore = (this.crowdProbability - result) ** 2;
  this.points = Math.round((this.crowdBrierScore - this.brierScore) * 100);
  this.status = "resolved";
  this.resolvedAt = new Date();
};

module.exports = mongoose.model("Forecast", forecastSchema);
