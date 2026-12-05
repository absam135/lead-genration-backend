require("dotenv").config();

const required = ["MONGO_URI", "ENCRYPTION_KEY"];

required.forEach((key) => {
  if (!process.env[key]) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
});

// AES-256 needs exactly 32 bytes = 64 hex characters
if (!/^[0-9a-fA-F]{64}$/.test(process.env.ENCRYPTION_KEY)) {
  throw new Error("ENCRYPTION_KEY must be exactly 64 hex characters (32 bytes).");
}

// Optional: API ko secret key se band karna. Set karo to kam az kam 16 characters.
const accessKey = process.env.ACCESS_KEY || "";
if (accessKey && accessKey.length < 16) {
  throw new Error("ACCESS_KEY must be at least 16 characters long.");
}

module.exports = {
  nodeEnv: process.env.NODE_ENV || "development",
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGO_URI,
  frontendUrl: process.env.FRONTEND_URL || "http://localhost:3000",
  encryptionKey: process.env.ENCRYPTION_KEY,
  accessKey,
};