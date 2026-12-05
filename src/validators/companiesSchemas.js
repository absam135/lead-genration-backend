const { z } = require("zod");

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid company id");

const sendEmailSchema = z.object({
  companyIds: z
    .array(objectId)
    .min(1, "Select at least one company.")
    .max(500, "You can email at most 500 companies at once."),
  subject: z
    .string()
    .trim()
    .min(1, "Subject is required.")
    .max(200, "Subject is too long.")
    .refine((value) => !/[\r\n]/.test(value), "Subject must be a single line."),
  message: z
    .string()
    .trim()
    .min(1, "Message is required.")
    .max(20000, "Message is too long."),
  mode: z.enum(["Individual", "Multiple"]).optional(), // server khud company ginti se mode tay karta hai
});

module.exports = { sendEmailSchema };
