const mongoose = require("mongoose");
const applyToJSON = require("../utils/applyToJSON");
const { SEND_STATUSES, SEND_MODES } = require("../constants");

const companyEmailSchema = new mongoose.Schema(
  {
    lead: { type: mongoose.Schema.Types.ObjectId, ref: "Lead", required: true },
    recipientEmail: { type: String, required: true, trim: true, lowercase: true },
    subject: { type: String, required: true, trim: true },
    message: { type: String, required: true },

    // Only "Sent" when the email provider confirms it
    status: { type: String, required: true, enum: SEND_STATUSES },
    sentAt: { type: Date, default: Date.now }, // date/time of the send attempt
    providerResponse: { type: String, default: "" }, // provider reference or error text
    mode: { type: String, required: true, enum: SEND_MODES },

    // Groups all recipients of one multiple-company send
    batchId: { type: String, default: "" },
  },
  { timestamps: true }
);

companyEmailSchema.index({ lead: 1, sentAt: -1 });

applyToJSON(companyEmailSchema);

module.exports = mongoose.model("CompanyEmail", companyEmailSchema);