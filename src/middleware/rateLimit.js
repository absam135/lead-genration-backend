const AppError = require("../utils/AppError");

// Har rule: kaunsi request, kitne waqt mein, kitni baar
const MINUTE = 60 * 1000;
const RULES = [
  { method: "POST", path: "/companies/send-email", windowMs: 10 * MINUTE, max: 20, label: "email-sending requests" },
  { method: "POST", path: "/verifications/verify", windowMs: 10 * MINUTE, max: 20, label: "verification requests" },
  { method: "POST", path: "/leads/generate", windowMs: 10 * MINUTE, max: 15, label: "lead-generation requests" },
  { method: "PUT", path: "/settings/security/password", windowMs: 15 * MINUTE, max: 10, label: "password attempts" },
];
const GENERAL = { windowMs: MINUTE, max: 300, label: "requests" };

const hits = new Map(); // "ruleKey|ip" -> { count, resetAt }

// Purani entries saaf (memory na barhe)
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of hits) if (entry.resetAt <= now) hits.delete(key);
}, MINUTE).unref();

const check = (key, rule, ip, now) => {
  const id = `${key}|${ip}`;
  let entry = hits.get(id);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + rule.windowMs };
    hits.set(id, entry);
  }
  entry.count += 1;
  return entry.count > rule.max ? entry : null; // blocked ho to entry wapas
};

const rateLimit = (req, res, next) => {
  if (req.method === "OPTIONS" || req.path === "/health") return next();
  const now = Date.now();
  const ip = req.ip || "unknown";

  const checks = [["general", GENERAL]];
  const special = RULES.find((r) => r.method === req.method && r.path === req.path);
  if (special) checks.push([`${special.method} ${special.path}`, special]);

  for (const [key, rule] of checks) {
    const blocked = check(key, rule, ip, now);
    if (blocked) {
      const seconds = Math.max(1, Math.ceil((blocked.resetAt - now) / 1000));
      res.set("Retry-After", String(seconds));
      return next(new AppError(`Too many ${rule.label}. Please try again in ${Math.ceil(seconds / 60)} minute(s).`, 429));
    }
  }
  return next();
};

module.exports = rateLimit;