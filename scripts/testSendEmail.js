// Settings ki email se ek asli test mail bhejta hai.
// node scripts\testSendEmail.js tumhara@gmail.com
const mongoose = require("mongoose");
const { mongoUri } = require("../src/config/env");
const { getProviderConfig, emailSender } = require("../src/providers");

const to = process.argv[2];
if (!to) {
  console.log("Usage: node scripts\\testSendEmail.js tumhara@gmail.com");
  process.exit(1);
}

(async () => {
  await mongoose.connect(mongoUri);
  const config = await getProviderConfig();

  const results = await emailSender.sendEmail({
    config,
    recipients: [to],
    subject: "Test email from Lead Platform",
    message:
      "Agar ye mail tumhein mili, to email sending theek kaam kar rahi hai.",
    useBcc: false,
  });

  console.log(results);
  await mongoose.disconnect();
})().catch((err) => {
  console.error("Failed:", err.message);
  process.exit(1);
});
