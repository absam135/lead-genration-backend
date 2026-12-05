const express = require("express");
const validate = require("../middleware/validate");
const { verifySchema } = require("../validators/verificationsSchemas");
const { getVerifications, verify } = require("../controllers/verificationsController");

const router = express.Router();

router.get("/", getVerifications);
router.post("/verify", validate(verifySchema), verify);

module.exports = router;