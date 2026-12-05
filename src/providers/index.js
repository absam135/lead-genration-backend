const { getProviderConfig } = require("./config");
const errors = require("./errors");

const leadSources = {
  googleMaps: require("./leadSources/googleMaps"),
  linkedin: require("./leadSources/linkedin"),
  // "Other supported platforms": add new source adapters here later
};

// Lead sources the user switched on in Settings
const getEnabledLeadSources = (config) =>
  Object.values(leadSources).filter((adapter) => config.sources[adapter.key]);

module.exports = {
  getProviderConfig,
  getEnabledLeadSources,
  leadSources,
  emailFinder: require("./emailFinder"),
  emailVerifier: require("./emailVerifier"),
  emailSender: require("./emailSender"),
  errors,
};