const { Lead } = require("../models");

// Counts come straight from stored lead records (nothing estimated or invented)
const getStats = async () => {
  const [totalLeads, verifiedLeads] = await Promise.all([
    Lead.countDocuments(),
    Lead.countDocuments({ verificationStatus: "Valid" }),
  ]);

  return { totalLeads, verifiedLeads };
};

module.exports = { getStats };