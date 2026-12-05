const { z } = require("zod");

const text = (max) => z.string().trim().max(max);
const secret = z.string().trim().min(1, "Key cannot be empty.").max(500);

const isValidTimeZone = (tz) => {
  if (tz === "") return true; // empty = leave unchanged
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

const profileSchema = z.object({
  fullName: text(100).default(""),
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  phone: text(30).default(""),
});

const accountSchema = z.object({
  companyName: text(150).default(""),
  timezone: z.string().trim().refine(isValidTimeZone, "Invalid time zone.").default(""),
});

const dailyLimitSchema = z.object({
  dailyLeadLimit: z
    .number()
    .int("Daily limit must be a whole number.")
    .min(1, "Daily limit must be at least 1."),
});

const leadSourcesSchema = z.object({
  googleMaps: z.boolean(),
  linkedin: z.boolean(),
  other: z.boolean(),
});

const verificationSchema = z.object({
  autoVerify: z.boolean(),
});

// Keys are optional: only the ones the user typed are sent
const integrationsSchema = z.object({
  googleMapsApiKey: secret.optional(),
  linkedinApiKey: secret.optional(),
  verificationApiKey: secret.optional(),
  email: z
    .object({
      provider: text(100).default(""),
      senderEmail: z
        .union([
          z.literal(""),
          z.string().trim().toLowerCase().email("Enter a valid sender email."),
        ])
        .default(""),
      apiKey: secret.optional(),
    })
    .default({ provider: "", senderEmail: "" }),
});

const passwordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required."),
  newPassword: z
    .string()
    .min(8, "New password must be at least 8 characters.")
    .max(128, "New password is too long."),
});

module.exports = {
  profileSchema,
  accountSchema,
  dailyLimitSchema,
  leadSourcesSchema,
  verificationSchema,
  integrationsSchema,
  passwordSchema,
};