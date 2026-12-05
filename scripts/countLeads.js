// Database mein leads ke phone/email/website count karta hai (server ki zarurat nahi)
const mongoose = require("mongoose");
const { mongoUri } = require("../src/config/env");
const { Lead } = require("../src/models");

const filled = { $nin: [null, ""] };

(async () => {
  await mongoose.connect(mongoUri);

  const total = await Lead.countDocuments();
  const phone = await Lead.countDocuments({ phone: filled });
  const email = await Lead.countDocuments({ email: filled });
  const website = await Lead.countDocuments({ website: filled });

  console.log(
    `total: ${total} | phone: ${phone} | email: ${email} | website: ${website}`,
  );

  const sample = await Lead.findOne().sort({ collectedAt: -1 });
  console.log("\nSabse nayi lead:");
  console.log(
    sample ? JSON.stringify(sample.toJSON(), null, 2) : "koi lead nahi mili",
  );

  await mongoose.disconnect();
})().catch((err) => {
  console.error("Failed:", err.message);
  process.exit(1);
});
