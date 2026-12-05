const asyncHandler = require("../utils/asyncHandler");
const verificationsService = require("../services/verificationsService");

// GET /api/verifications -> { records: [...] }
const getVerifications = asyncHandler(async (req, res) => {
  const records = await verificationsService.listRecords();
  res.json({ records });
});

// POST /api/verifications/verify  { ids } -> { results: [...] }
const verify = asyncHandler(async (req, res) => {
  const results = await verificationsService.verifyLeads(req.validated.ids);
  res.json({ results });
});

module.exports = { getVerifications, verify };