const asyncHandler = require("../utils/asyncHandler");
const service = require("../services/dashboardService");

const getStats = asyncHandler(async (req, res) => {
  res.json(await service.getStats());
});

module.exports = { getStats };