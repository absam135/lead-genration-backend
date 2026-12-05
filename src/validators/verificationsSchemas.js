const { z } = require("zod");

const verifySchema = z.object({
  ids: z
    .array(z.string().regex(/^[a-f\d]{24}$/i, "Invalid id"))
    .min(1, "Select at least one email to verify.")
    .max(500, "You can verify at most 500 emails at once."),
});

module.exports = { verifySchema };