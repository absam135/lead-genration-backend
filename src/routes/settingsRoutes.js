const express = require("express");
const validate = require("../middleware/validate");
const controller = require("../controllers/settingsController");
const schemas = require("../validators/settingsSchemas");

const router = express.Router();

router.get("/", controller.getSettings);
router.put("/profile", validate(schemas.profileSchema), controller.updateProfile);
router.put("/account", validate(schemas.accountSchema), controller.updateAccount);
router.put("/daily-limit", validate(schemas.dailyLimitSchema), controller.updateDailyLimit);
router.put("/lead-sources", validate(schemas.leadSourcesSchema), controller.updateLeadSources);
router.put("/verification", validate(schemas.verificationSchema), controller.updateVerification);
router.put("/integrations", validate(schemas.integrationsSchema), controller.updateIntegrations);
router.put("/security/password", validate(schemas.passwordSchema), controller.changePassword);

module.exports = router;