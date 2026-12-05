const mongoose = require("mongoose");
const applyToJSON = require("../utils/applyToJSON");
const { VERIFICATION_STATUSES } = require("../constants");

const verificationSchema = new mongoose.Schema(
  {
    lead: { type: mongoose.Schema.Types.ObjectId, ref: "Lead", required: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    status: { type: String, required: true, enum: VERIFICATION_STATUSES },
    verifiedAt: { type: Date, default: Date.now },

    // From the verification provider, when supplied
    provider: { type: String, trim: true, default: "" },
    reference: { type: String, trim: true, default: "" },
  },
  { timestamps: true }
);

verificationSchema.index({ lead: 1, verifiedAt: -1 });

applyToJSON(verificationSchema);

module.exports = mongoose.model("VerificationRecord", verificationSchema);