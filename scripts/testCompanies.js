// node scripts\testCompany.js add your@gmail.com
// node scripts\testCompany.js remove
const mongoose = require("mongoose");
const { mongoUri } = require("../src/config/env");
const { Lead } = require("../src/models");

const [action, email] = process.argv.slice(2);

const run = async () => {
  if (!["add", "remove"].includes(action) || (action === "add" && !email)) {
    console.log(
      "Usage: node scripts\\testCompany.js add your@email.com | remove",
    );
    process.exit(1);
  }
  await mongoose.connect(mongoUri);
  await Lead.init();

  if (action === "add") {
    await Lead.create({
      companyName: `TEST Company (${email})`,
      category: "IT & Software",
      subcategory: "Software Houses",
      businessStage: "Startup",
      country: "Pakistan",
      city: "Lahore",
      website: `test-${Date.now()}.example`,
      email,
      source: "TEST",
    });
    console.log("Test company added with email:", email);
  } else {
    const r = await Lead.deleteMany({ source: "TEST" });
    console.log(`Removed ${r.deletedCount} test companies.`);
  }
  await mongoose.disconnect();
};

run().catch((err) => {
  console.error("Failed:", err.message);
  process.exit(1);
});
