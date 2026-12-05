const mongoose = require("mongoose");
const { mongoUri } = require("../src/config/env");
const { Lead, Settings, DailyUsage } = require("../src/models");

const run = async () => {
  await mongoose.connect(mongoUri);
  await Lead.init(); // make sure the unique index exists

  const base = {
    companyName: "Test Company",
    category: "IT & Software",
    subcategory: "Software Houses",
    businessStage: "Startup",
    country: "Pakistan",
    city: "Lahore",
    source: "TEST",
  };

  // 1) A lead saves, and the dedupe key is built from the website domain
  const lead = await Lead.create({ ...base, website: "https://www.TestCompany.com/about" });
  console.log("1) Saved lead, id:", lead.toJSON().id, "| has dedupeKey in JSON:", "dedupeKey" in lead.toJSON());

  // 2) Same domain in a different format must be rejected as a duplicate
  try {
    await Lead.create({ ...base, companyName: "Other Name", website: "testcompany.com" });
    console.log("2) FAIL: duplicate was allowed");
  } catch (err) {
    console.log("2) Duplicate rejected (code", err.code + ") - OK");
  }

  // 3) Settings singleton defaults
  const settings = await Settings.getSingleton();
  console.log("3) Settings daily limit:", settings.dailyLeadLimit, "(expected 500)");

  // 4) Daily usage record
  const usage = await DailyUsage.create({ date: "2099-01-01" });
  console.log("4) Daily usage count:", usage.count, "limit:", usage.limit);

  // Clean up test data
  await Lead.deleteMany({ source: "TEST" });
  await DailyUsage.deleteOne({ date: "2099-01-01" });
  console.log("Test data removed.");

  await mongoose.disconnect();
};

run().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});