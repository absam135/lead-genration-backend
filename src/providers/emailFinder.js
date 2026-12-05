const { ProviderNotConfiguredError } = require("./errors");

// PLACEHOLDER. Plug in your chosen email-finder provider here.
// Contract: findEmail({ companyName, website, apiKey }) -> returns an email
// string, or "" when the provider has none. Never guess or invent an address.
const findEmail = async () => {
  throw new ProviderNotConfiguredError(
    "Email finder",
    "no email-finder provider is connected yet."
  );
};

module.exports = { name: "Email finder", findEmail };