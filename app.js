const path = require("path");

require("dotenv").config({ path: path.resolve(__dirname, "credentialsDontPost/.env") });

const express = require("express");
const mongoose = require("mongoose");
const cookieParser = require("cookie-parser");

const { loadUser } = require("./lib/auth");
const fmt = require("./lib/format");
const { CATEGORIES } = require("./lib/polymarket");

const indexRouter = require("./routes/index");
const marketsRouter = require("./routes/markets");
const forecastsRouter = require("./routes/forecasts");
const practiceRouter = require("./routes/practice");
const leaderboardRouter = require("./routes/leaderboard");
const usersRouter = require("./routes/users");

const app = express();
const PORT = process.env.PORT || 3000;

if (!process.env.COOKIE_SECRET) {
  console.warn("COOKIE_SECRET is not set; using a development value. Set it in Render's environment variables.");
}

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.set("trust proxy", 1);

app.use(express.urlencoded({ extended: false }));
app.use(express.json());
app.use(cookieParser(process.env.COOKIE_SECRET || "development-only-secret"));
app.use(express.static(path.join(__dirname, "public")));
app.use(loadUser);
app.use((req, res, next) => {
  res.locals.fmt = fmt;
  res.locals.categories = CATEGORIES;
  res.locals.currentPath = req.path;
  next();
});

app.use("/", indexRouter);
app.use("/markets", marketsRouter);
app.use("/forecasts", forecastsRouter);
app.use("/practice", practiceRouter);
app.use("/leaderboard", leaderboardRouter);
app.use("/users", usersRouter);

app.use((req, res) => {
  res.status(404).render("error", { title: "Page not found", message: `There is no page at ${req.originalUrl}.` });
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).render("error", {
    title: "Something went wrong",
    message: err.publicMessage || "An unexpected error occurred. Please try again.",
  });
});

mongoose
  .connect(process.env.MONGO_CONNECTION_STRING, { dbName: process.env.MONGO_DB_NAME || "forecastJournal" })
  .then(() => {
    console.log("Connected to MongoDB");
    app.listen(PORT, () => console.log(`Forecast Journal is running at http://localhost:${PORT}`));
  })
  .catch((err) => {
    console.error("Unable to connect to MongoDB:", err.message);
    process.exit(1);
  });
