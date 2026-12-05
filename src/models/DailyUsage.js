const mongoose = require("mongoose");
const applyToJSON = require("../utils/applyToJSON");
const { DEFAULT_DAILY_LIMIT } = require("../constants");

const dailyUsageSchema = new mongoose.Schema(
  {
    // "YYYY-MM-DD". A new day = a new record = count starts at 0 (daily reset)
    date: { type: String, required: true, unique: true },
    count: { type: Number, default: 0, min: 0 },
    limit: { type: Number, default: DEFAULT_DAILY_LIMIT, min: 1 },
  },
  { timestamps: true }
);

applyToJSON(dailyUsageSchema);

module.exports = mongoose.model("DailyUsage", dailyUsageSchema);