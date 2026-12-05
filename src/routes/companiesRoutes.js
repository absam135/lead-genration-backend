const express = require("express");
const validate = require("../middleware/validate");
const { sendEmailSchema } = require("../validators/companiesSchemas");
const { getCompanies, sendEmail } = require("../controllers/companiesController");
const router = express.Router();

router.get("/", getCompanies);
router.post("/send-email", validate(sendEmailSchema), sendEmail);

module.exports = router;
