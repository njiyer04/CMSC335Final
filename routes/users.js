const express = require("express");
const User = require("../models/User");
const { logIn, logOut, safeNext } = require("../lib/auth");

const router = express.Router();

router.get("/register", (req, res) => {
  res.render("register", { title: "Create account", errors: [], form: {}, next: safeNext(req.query.next) });
});

router.post("/register", async (req, res, next) => {
  try {
    const username = (req.body.username || "").trim().toLowerCase();
    const password = req.body.password || "";
    const confirm = req.body.confirm || "";
    const nextUrl = safeNext(req.body.next);

    const errors = [];
    if (!/^[a-z0-9_]{3,20}$/.test(username)) errors.push("Usernames are 3 to 20 letters, numbers or underscores.");
    if (password.length < 8) errors.push("Passwords must be at least 8 characters.");
    if (password !== confirm) errors.push("The two passwords do not match.");
    if (!errors.length && (await User.exists({ username }))) errors.push("That username is taken.");

    if (errors.length) {
      return res.status(400).render("register", { title: "Create account", errors, form: { username }, next: nextUrl });
    }

    const user = new User({ username });
    user.setPassword(password);
    await user.save();

    logIn(res, user);
    res.redirect(nextUrl);
  } catch (err) {
    next(err);
  }
});

router.get("/login", (req, res) => {
  res.render("login", { title: "Log in", errors: [], form: {}, next: safeNext(req.query.next) });
});

router.post("/login", async (req, res, next) => {
  try {
    const username = (req.body.username || "").trim().toLowerCase();
    const nextUrl = safeNext(req.body.next);
    const user = await User.findOne({ username });

    if (!user || !user.checkPassword(req.body.password || "")) {
      return res.status(401).render("login", {
        title: "Log in",
        errors: ["Wrong username or password."],
        form: { username },
        next: nextUrl,
      });
    }

    logIn(res, user);
    res.redirect(nextUrl);
  } catch (err) {
    next(err);
  }
});

router.post("/logout", (req, res) => {
  logOut(res);
  res.redirect("/");
});

module.exports = router;
