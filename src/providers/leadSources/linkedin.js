const { ProviderNotConfiguredError } = require("../errors");

const NAME = "LinkedIn";

// LinkedIn has no open company-search API. This source needs an approved
// partnership or a licensed data provider. Until one is connected, it reports
// that clearly instead of returning anything made up.
const search = async () => {
  throw new ProviderNotConfiguredError(
    NAME,
    "no authorized API or data provider is connected for this source yet."
  );
};

module.exports = { key: "linkedin", name: NAME, search };