// Settings mein saved email ko Gmail se login karke test karta hai (mail nahi bhejta).
// node scripts\testEmailLogin.js
const mongoose = require("mongoose");
const nodemailer = require("nodemailer");
const { mongoUri } = require("../src/config/env");
const { getProviderConfig } = require("../src/providers");

(async () => {
  await mongoose.connect(mongoUri);
  const { email } = await getProviderConfig();

  console.log("Provider      :", email.provider || "(empty)");
  console.log("Sender email  :", email.senderEmail || "(empty)");
  console.log(
    "Key length    :",
    email.password.length,
    "(Gmail App Password mein 16 hone chahiye)",
  );
  console.log("Key has spaces:", /\s/.test(email.password));

  const transporter = nodemailer.createTransport({
    service: email.provider,
    auth: { user: email.senderEmail, pass: email.password },
  });

  try {
    await transporter.verify();
    console.log("\nRESULT: Login OK. Google ne credentials accept kar liye.");
  } catch (err) {
    console.log("\nRESULT: Login FAILED:", err.message);
  }
  transporter.close();
  await mongoose.disconnect();
})().catch((err) => {
  console.error("Failed:", err.message);
  process.exit(1);
});
