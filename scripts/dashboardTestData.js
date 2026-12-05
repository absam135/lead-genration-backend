const mongoose = require("mongoose");
const { mongoUri } = require("../src/config/env");
const { Lead } = require("../src/models");

const action = process.argv[2];

const base = {
  category: "IT & Software",
  subcategory: "Software Houses",
  businessStage: "Startup",
  country: "Pakistan",
  city: "Lahore",
  source: "TEST",
};

const testLeads = [
  { ...base, companyName: "Test A", website: "test-a.example", verificationStatus: "Valid" },
  { ...base, companyName: "Test B", website: "test-b.example", verificationStatus: "Valid" },
  { ...base, companyName: "Test C", website: "test-c.example", verificationStatus: "Risky" },
  { ...base, companyName: "Test D", website: "test-d.example", verificationStatus: null },
];

const run = async () => {
  if (!["add", "remove"].includes(action)) {
    console.log("Usage: node scripts\\dashboardTestData.js add|remove");
    process.exit(1);
  }

  await mongoose.connect(mongoUri);
  await Lead.init();

  if (action === "add") {
    await Lead.create(testLeads);
    console.log("Added 4 test leads (2 Valid, 1 Risky, 1 not checked).");
  } else {
    const result = await Lead.deleteMany({ source: "TEST" });
    console.log(`Removed ${result.deletedCount} test leads.`);
  }

  await mongoose.disconnect();
};

run().catch((err) => {
  console.error("Failed:", err.message);
  process.exit(1);
});