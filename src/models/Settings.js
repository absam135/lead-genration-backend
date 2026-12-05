const mongoose = require("mongoose");
const applyToJSON = require("../utils/applyToJSON");
const { DEFAULT_DAILY_LIMIT } = require("../constants");

const settingsSchema = new mongoose.Schema(
  {
    // Makes sure only one settings document can ever exist
    singleton: { type: String, default: "main", unique: true, immutable: true },

    dailyLeadLimit: { type: Number, default: DEFAULT_DAILY_LIMIT, min: 1 },

    leadSources: {
      googleMaps: { type: Boolean, default: true },
      linkedin: { type: Boolean, default: true },
      other: { type: Boolean, default: true },
    },

    verification: {
      autoVerify: { type: Boolean, default: true },
    },

    // API keys: stored ENCRYPTED (encryption added in Step 4), hidden by default
    integrations: {
      googleMaps: { apiKeyEncrypted: { type: String, select: false } },
      linkedin: { apiKeyEncrypted: { type: String, select: false } },
      verification: { apiKeyEncrypted: { type: String, select: false } },
      email: {
        provider: { type: String, trim: true, default: "" },
        senderEmail: { type: String, trim: true, default: "" },
        apiKeyEncrypted: { type: String, select: false },
      },
    },
  },
  { timestamps: true }
);

// Always returns the one settings document, creating it with defaults if missing
// Always returns the one settings document, creating it with defaults if missing
settingsSchema.statics.getSingleton = function () {
  return this.findOneAndUpdate(
    { singleton: "main" },
    { $setOnInsert: { singleton: "main" } },
    { upsert: true, returnDocument: "after" }
  );
};
applyToJSON(settingsSchema, ["singleton"]);

module.exports = mongoose.model("Settings", settingsSchema);