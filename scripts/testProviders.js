const mongoose = require("mongoose");
const { mongoUri } = require("../src/config/env");
const providers = require("../src/providers");

const [mode, arg1, arg2] = process.argv.slice(2);

const run = async () => {
  await mongoose.connect(mongoUri);
  const config = await providers.getProviderConfig();

  if (mode === "config") {
    // Shows what is set up (never prints the keys themselves)
    console.log("Enabled sources:", providers.getEnabledLeadSources(config).map((s) => s.name));
    console.log("Google Maps key saved:", Boolean(config.keys.googleMaps));
    console.log("Verification key saved:", Boolean(config.keys.verification));
    console.log("Email provider:", config.email.provider || "(none)");
    console.log("Email sender:", config.email.senderEmail || "(none)");
    console.log("Email password saved:", Boolean(config.email.password));
  } else if (mode === "search") {
    const country = arg1 || "Pakistan";
    const subcategory = arg2 || "Software Houses";
    console.log(`Searching Google Maps: "${subcategory}" in ${country} (limit 5)...`);
    try {
      const result = await providers.leadSources.googleMaps.search({
        criteria: { country, subcategory },
        limit: 5,
        apiKey: config.keys.googleMaps,
      });
      result.leads.forEach((l, n) =>
        console.log(`${n + 1}. ${l.companyName} | ${l.phone || "-"} | ${l.website || "-"} | ${l.city || "-"}, ${l.country}`)
      );
      console.log(`Found ${result.leads.length} leads.`, result.warning ? `Warning: ${result.warning}` : "");
    } catch (err) {
      console.log("Search failed (handled):", err.message);
    }
  } else if (mode === "email") {
    if (!arg1) {
      console.log("Usage: node scripts\\testProviders.js email <your-address>");
    } else {
      const results = await providers.emailSender.sendEmail({
        config,
        recipients: [arg1],
        subject: "Provider layer test",
        message: "If you received this, SMTP sending works.",
        useBcc: false,
      });
      console.log(results);
    }
  } else {
    console.log("Usage: node scripts\\testProviders.js config | search [country] [subcategory] | email <address>");
  }

  await mongoose.disconnect();
};

run().catch((err) => {
  console.error("Failed:", err.message);
  process.exit(1);
});