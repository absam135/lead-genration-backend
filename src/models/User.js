const mongoose = require("mongoose");
const applyToJSON = require("../utils/applyToJSON");

const userSchema = new mongoose.Schema(
  {
    // Profile Settings
    fullName: { type: String, trim: true, default: "" },
    email: {
      type: String,
      required: [true, "Email is required."],
      unique: true,
      lowercase: true,
      trim: true,
    },
    phone: { type: String, trim: true, default: "" },

    // Account Settings
    companyName: { type: String, trim: true, default: "" },
    timezone: { type: String, trim: true, default: "UTC" },

    // Security Settings (hash only; never returned by default)
    passwordHash: { type: String, select: false },
  },
  { timestamps: true }
);

applyToJSON(userSchema, ["passwordHash"]);

module.exports = mongoose.model("User", userSchema);