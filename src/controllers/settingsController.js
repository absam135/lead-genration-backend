const asyncHandler = require("../utils/asyncHandler");
const service = require("../services/settingsService");

module.exports = {
  getSettings: asyncHandler(async (req, res) => res.json(await service.getSettings())),
  updateProfile: asyncHandler(async (req, res) =>
    res.json(await service.updateProfile(req.validated))
  ),
  updateAccount: asyncHandler(async (req, res) =>
    res.json(await service.updateAccount(req.validated))
  ),
  updateDailyLimit: asyncHandler(async (req, res) =>
    res.json(await service.updateDailyLimit(req.validated))
  ),
  updateLeadSources: asyncHandler(async (req, res) =>
    res.json(await service.updateLeadSources(req.validated))
  ),
  updateVerification: asyncHandler(async (req, res) =>
    res.json(await service.updateVerification(req.validated))
  ),
  updateIntegrations: asyncHandler(async (req, res) =>
    res.json(await service.updateIntegrations(req.validated))
  ),
  changePassword: asyncHandler(async (req, res) =>
    res.json(await service.changePassword(req.validated))
  ),
};