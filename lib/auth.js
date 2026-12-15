const User = require("../models/User");

const COOKIE_NAME = "fj_user";
const COOKIE_OPTIONS = {
  signed: true,
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  maxAge: 30 * 24 * 60 * 60 * 1000,
};

async function loadUser(req, res, next) {
  req.user = null;
  const id = req.signedCookies[COOKIE_NAME];
  if (id) {
    req.user = await User.findById(id).catch(() => null);
    if (!req.user) res.clearCookie(COOKIE_NAME);
  }
  res.locals.user = req.user;
  next();
}

function requireUser(req, res, next) {
  if (req.user) return next();
  res.redirect(`/users/login?next=${encodeURIComponent(req.originalUrl)}`);
}

function logIn(res, user) {
  res.cookie(COOKIE_NAME, String(user._id), COOKIE_OPTIONS);
}

function logOut(res) {
  res.clearCookie(COOKIE_NAME, { ...COOKIE_OPTIONS, maxAge: undefined });
}

function safeNext(next) {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "/forecasts";
}

module.exports = { loadUser, requireUser, logIn, logOut, safeNext };
