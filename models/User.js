const crypto = require("crypto");
const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      minlength: 3,
      maxlength: 20,
      match: /^[a-z0-9_]+$/,
    },
    passwordHash: { type: String, required: true },
    salt: { type: String, required: true },
  },
  { timestamps: true }
);

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

userSchema.methods.setPassword = function (password) {
  this.salt = crypto.randomBytes(16).toString("hex");
  this.passwordHash = hashPassword(password, this.salt);
};

userSchema.methods.checkPassword = function (password) {
  const attempt = Buffer.from(hashPassword(password, this.salt), "hex");
  const stored = Buffer.from(this.passwordHash, "hex");
  return attempt.length === stored.length && crypto.timingSafeEqual(attempt, stored);
};

module.exports = mongoose.model("User", userSchema);
