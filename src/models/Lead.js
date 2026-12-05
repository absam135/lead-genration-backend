const mongoose = require("mongoose");
const applyToJSON = require("../utils/applyToJSON");
const { buildDedupeKey } = require("../utils/leadKey");
const { BUSINESS_STAGES, VERIFICATION_STATUSES } = require("../constants");

const leadSchema = new mongoose.Schema(
  {
    companyName: { type: String, required: [true, "Company name is required."], trim: true },
    category: { type: String, required: [true, "Category is required."], trim: true },
    subcategory: { type: String, trim: true, default: "" },
    businessStage: { type: String, required: true, enum: BUSINESS_STAGES },

    country: { type: String, required: [true, "Country is required."], trim: true },
    city: { type: String, trim: true, default: "" },

    // Only filled when a real source provides them; never invented
    website: { type: String, trim: true, default: "" },
    email: { type: String, trim: true, lowercase: true, default: "" },
    phone: { type: String, trim: true, default: "" },

    // Which platform the lead was found on (e.g. "Google Maps")
    source: { type: String, required: [true, "Source is required."], trim: true },

    // Latest verification result. null = not checked yet
    verificationStatus: { type: String, enum: [...VERIFICATION_STATUSES, null], default: null },

    collectedAt: { type: Date, default: Date.now },

    // Duplicate detection (see utils/leadKey.js)
    dedupeKey: { type: String, required: true, unique: true },
  },
  { timestamps: true }
);

leadSchema.index({ collectedAt: -1 });
leadSchema.index({ email: 1 });

// Build the duplicate key automatically before every save
// Build the duplicate key automatically before every save
leadSchema.pre("validate", function () {
  this.dedupeKey = buildDedupeKey(this);
});

applyToJSON(leadSchema, ["dedupeKey"]);

module.exports = mongoose.model("Lead", leadSchema);