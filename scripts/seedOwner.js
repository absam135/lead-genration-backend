const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { mongoUri } = require("../src/config/env");
const { User } = require("../src/models");

const [email, password, fullName = ""] = process.argv.slice(2);

const run = async () => {
  if (!email || !password) {
    console.log('Usage: node scripts\\seedOwner.js <email> "<password>" ["Full Name"]');
    process.exit(1);
  }
  if (password.length < 8) {
    console.log("Password must be at least 8 characters.");
    process.exit(1);
  }

  await mongoose.connect(mongoUri);
  const passwordHash = await bcrypt.hash(password, 12);

  let owner = await User.findOne().sort({ createdAt: 1 });
  if (owner) {
    owner.email = email;
    owner.passwordHash = passwordHash;
    if (fullName) owner.fullName = fullName;
  } else {
    owner = new User({ email, passwordHash, fullName });
  }
  await owner.save();

  console.log(`Account owner ready: ${owner.email}`);
  await mongoose.disconnect();
};

run().catch((err) => {
  console.error("Seed failed:", err.message);
  process.exit(1);
});