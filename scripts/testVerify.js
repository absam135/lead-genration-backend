// Live test (no database needed): node scripts\testVerify.js a@x.com b@y.com
const emailVerifier = require("../src/providers/emailVerifier");

const emails = process.argv.slice(2);
if (emails.length === 0) {
  console.log("Usage: node scripts\\testVerify.js email1 email2 ...");
  process.exit(1);
}

(async () => {
  const cache = {};
  for (const email of emails) {
    const r = await emailVerifier.verify({ email, cache });
    console.log(`${email.padEnd(36)} ${r.status.padEnd(8)} ${r.reference}`);
  }
})();