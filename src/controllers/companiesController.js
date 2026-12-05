const asyncHandler = require("../utils/asyncHandler");
const companiesService = require("../services/companiesService");

// GET /api/companies -> { companies: [...] }
const getCompanies = asyncHandler(async (req, res) => {
  const limit = Math.min(
    Math.max(parseInt(req.query.limit, 10) || 1000, 1),
    3000,
  );
  const companies = await companiesService.listCompanies(limit);
  res.json({ companies });
});

// POST /api/companies/send-email -> { results: [...] }
const sendEmail = asyncHandler(async (req, res) => {
  const { companyIds, subject, message } = req.validated;
  const results = await companiesService.sendEmails({
    companyIds,
    subject,
    message,
  });
  res.json({ results });
});

module.exports = { getCompanies, sendEmail };
