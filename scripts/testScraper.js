// Live test for the scraper in server.js (uses the real internet + your MongoDB).
//
//   node scripts\testScraper.js [country] [category] [businessStage]
//   node scripts\testScraper.js Pakistan Healthcare Startup
//   node scripts\testScraper.js cleanup     <- removes the OpenStreetMap leads + today's count
const mongoose = require("mongoose");
const { mongoUri } = require("../src/config/env");
const { Lead, DailyUsage } = require("../src/models");
const server = require("../server"); // does not start the API when required like this

const args = process.argv.slice(2);

const run = async () => {
  await mongoose.connect(mongoUri);

  if (args[0] === "cleanup") {
    const leads = await Lead.deleteMany({ source: "OpenStreetMap" });
    const usage = await DailyUsage.deleteOne({ date: await server.todayKey() });
    console.log(
      `Removed ${leads.deletedCount} OpenStreetMap leads and ${usage.deletedCount} daily usage record.`,
    );
    await mongoose.disconnect();
    return;
  }

  const [country = "Pakistan", category = "Healthcare", businessStage = "Startup"] =
    args;
  console.log(
    `Searching: ${category} in ${country}, stage ${businessStage}`,
  );
  console.log("This can take up to a couple of minutes...\n");

  try {
    const { leads, dailyUsage } = await server.runLeadGeneration({
      country,
      businessStage,
      category,
    });

    leads
      .slice(0, 25)
      .forEach((l, i) =>
        console.log(
          `${i + 1}. ${l.companyName} | ${l.phone || "-"} | ${l.website || "-"} | ${l.email || "-"} | ${l.city || "-"}`,
        ),
      );
    if (leads.length > 25) console.log(`... and ${leads.length - 25} more`);

    console.log("\n--- Summary ---");
    console.log("New leads saved :", leads.length);
    console.log("With phone      :", leads.filter((l) => l.phone).length);
    console.log("With website    :", leads.filter((l) => l.website).length);
    console.log("With email      :", leads.filter((l) => l.email).length);
    console.log(
      "Daily usage     :",
      `${dailyUsage.count} / ${dailyUsage.limit}`,
    );
    console.log("Total in DB     :", await Lead.countDocuments());
  } catch (err) {
    console.log("Search failed:", err.message);
  }

  await mongoose.disconnect();
};

run().catch((err) => {
  console.error("Failed:", err.message);
  process.exit(1);
});
