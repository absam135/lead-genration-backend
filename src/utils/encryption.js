const crypto = require("crypto");
const { encryptionKey } = require("../config/env");

const ALGORITHM = "aes-256-gcm";
const key = Buffer.from(encryptionKey, "hex");

// Returns "iv:authTag:ciphertext" (all hex). A new random iv is used every time.
const encrypt = (plainText) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, encrypted].map((b) => b.toString("hex")).join(":");
};

// Used later by the providers (Step 6) to read a saved API key on the server
const decrypt = (payload) => {
  const [ivHex, tagHex, dataHex] = payload.split(":");
  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
};

module.exports = { encrypt, decrypt };