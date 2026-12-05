const express = require("express");
const cors = require("cors");
const morgan = require("morgan");
const { frontendUrl, nodeEnv } = require("./config/env");
const routes = require("./routes");
const requireAccessKey = require("./middleware/requireAccessKey");
const rateLimit = require("./middleware/rateLimit");
const { notFound, errorHandler } = require("./middleware/errorHandler");

const app = express();

app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cache-Control", "no-store");
  next();
});

// Only the frontend may call this API
app.use(cors({ origin: frontendUrl }));
app.use(express.json({ limit: "100kb" }));

if (nodeEnv === "development") {
  app.use(morgan("dev"));
}

// All endpoints live under /api (matches the frontend's REACT_APP_API_URL)
app.use("/api", requireAccessKey, rateLimit, routes);

// Must stay last: unknown routes, then the global error handler
app.use(notFound);
app.use(errorHandler);

module.exports = app;