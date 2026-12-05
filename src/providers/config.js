const { Settings } = require("../models");
const { decrypt } = require("../utils/encryption");
const { ProviderError } = require("./errors");

const SECRET_FIELDS = [
  "+integrations.googleMaps.apiKeyEncrypted",
  "+integrations.linkedin.apiKeyEncrypted",
  "+integrations.verification.apiKeyEncrypted",
  "+integrations.email.apiKeyEncrypted",
].join(" ");

const readSecret = (encrypted) => {
  if (!encrypted) return "";
  try {
    return decrypt(encrypted);
  } catch {
    throw new ProviderError(
      "Settings",
      "a saved API key could not be read. Re-enter your API keys in Settings.",
      500
    );
  }
};

// Everything the providers need, in one object
const getProviderConfig = async () => {
  const settings = await Settings.getSingleton().select(SECRET_FIELDS);
  const i = settings.integrations;

  return {
    dailyLeadLimit: settings.dailyLeadLimit,
    autoVerify: settings.verification.autoVerify,
    // which lead sources the user switched on
    sources: {
      googleMaps: settings.leadSources.googleMaps,
      linkedin: settings.leadSources.linkedin,
      other: settings.leadSources.other,
    },
    keys: {
      googleMaps: readSecret(i.googleMaps.apiKeyEncrypted),
      linkedin: readSecret(i.linkedin.apiKeyEncrypted),
      verification: readSecret(i.verification.apiKeyEncrypted),
    },
    email: {
      provider: i.email.provider || "",
      senderEmail: i.email.senderEmail || "",
      password: readSecret(i.email.apiKeyEncrypted),
    },
  };
};

module.exports = { getProviderConfig };