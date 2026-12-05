const crypto = require("crypto");
const { accessKey } = require("../config/env");
const AppError = require("../utils/AppError");

const hash = (value) => crypto.createHash("sha256").update(String(value)).digest();

// ACCESS_KEY .env mein set ho to har API call ke saath header "x-access-key" zaroori hai.
// ACCESS_KEY set na ho to protection band (pehle jaisa chalta hai).
const requireAccessKey = (req, res, next) => {
  if (!accessKey) return next();
  if (req.method === "OPTIONS" || req.path === "/health") return next();

  const sent = req.get("x-access-key") || "";
  if (!crypto.timingSafeEqual(hash(sent), hash(accessKey))) {
    return next(new AppError("Access denied. Missing or wrong access key.", 401));
  }
  return next();
};

module.exports = requireAccessKey;