const bcrypt = require("bcryptjs");
const { Settings, User } = require("../models");
const AppError = require("../utils/AppError");
const { encrypt } = require("../utils/encryption");

// Encrypted keys are hidden by default, so we ask for them explicitly.
// They are only used to compute "configured" and are never sent out.
const SECRET_FIELDS = [
  "+integrations.googleMaps.apiKeyEncrypted",
  "+integrations.linkedin.apiKeyEncrypted",
  "+integrations.verification.apiKeyEncrypted",
  "+integrations.email.apiKeyEncrypted",
].join(" ");

const loadSettingsWithSecrets = () => Settings.getSingleton().select(SECRET_FIELDS);

// The platform has a single account owner
const getOwner = () => User.findOne().sort({ createdAt: 1 });

// Builds exactly the shape the frontend Settings page expects
const buildResponse = (settings, owner) => {
  const i = settings.integrations;
  return {
    profile: {
      fullName: owner?.fullName || "",
      email: owner?.email || "",
      phone: owner?.phone || "",
    },
    account: {
      companyName: owner?.companyName || "",
      timezone: owner?.timezone || "",
    },
    dailyLeadLimit: settings.dailyLeadLimit,
    leadSources: {
      googleMaps: settings.leadSources.googleMaps,
      linkedin: settings.leadSources.linkedin,
      other: settings.leadSources.other,
    },
    verification: { autoVerify: settings.verification.autoVerify },
    integrations: {
      googleMaps: { configured: Boolean(i.googleMaps.apiKeyEncrypted) },
      linkedin: { configured: Boolean(i.linkedin.apiKeyEncrypted) },
      verification: { configured: Boolean(i.verification.apiKeyEncrypted) },
      email: {
        configured: Boolean(i.email.provider && i.email.senderEmail && i.email.apiKeyEncrypted),
        provider: i.email.provider || "",
        senderEmail: i.email.senderEmail || "",
      },
    },
  };
};

const getSettings = async () => {
  const [settings, owner] = await Promise.all([loadSettingsWithSecrets(), getOwner()]);
  return buildResponse(settings, owner);
};

const updateProfile = async (data) => {
  let owner = await getOwner();
  if (owner) owner.set(data);
  else owner = new User(data); // first save creates the account owner
  await owner.save();
  return getSettings();
};

const updateAccount = async ({ companyName, timezone }) => {
  const owner = await getOwner();
  if (!owner) {
    throw new AppError("Save your Profile Settings (with an email) first.", 400);
  }
  owner.companyName = companyName;
  if (timezone) owner.timezone = timezone;
  await owner.save();
  return getSettings();
};

const updateDailyLimit = async ({ dailyLeadLimit }) => {
  const settings = await Settings.getSingleton();
  settings.dailyLeadLimit = dailyLeadLimit;
  await settings.save();
  return getSettings();
};

const updateLeadSources = async (data) => {
  const settings = await Settings.getSingleton();
  settings.set("leadSources", data);
  await settings.save();
  return getSettings();
};

const updateVerification = async ({ autoVerify }) => {
  const settings = await Settings.getSingleton();
  settings.verification.autoVerify = autoVerify;
  await settings.save();
  return getSettings();
};

const updateIntegrations = async (data) => {
  const settings = await loadSettingsWithSecrets();
  const i = settings.integrations;

  // Only keys the user actually typed are replaced; they are encrypted first
  if (data.googleMapsApiKey) i.googleMaps.apiKeyEncrypted = encrypt(data.googleMapsApiKey);
  if (data.linkedinApiKey) i.linkedin.apiKeyEncrypted = encrypt(data.linkedinApiKey);
  if (data.verificationApiKey) i.verification.apiKeyEncrypted = encrypt(data.verificationApiKey);

  i.email.provider = data.email.provider;
  i.email.senderEmail = data.email.senderEmail;
  if (data.email.apiKey) i.email.apiKeyEncrypted = encrypt(data.email.apiKey);

  await settings.save();
  return getSettings(); // contains integrations: { ...configured } for the badges
};

const changePassword = async ({ currentPassword, newPassword }) => {
  const owner = await User.findOne().sort({ createdAt: 1 }).select("+passwordHash");
  if (!owner || !owner.passwordHash) {
    throw new AppError("No account password is set yet. Run the seed script first.", 400);
  }

  const matches = await bcrypt.compare(currentPassword, owner.passwordHash);
  if (!matches) throw new AppError("Current password is incorrect.", 400);

  owner.passwordHash = await bcrypt.hash(newPassword, 12);
  await owner.save();
  return { message: "Password updated." };
};

module.exports = {
  getSettings,
  updateProfile,
  updateAccount,
  updateDailyLimit,
  updateLeadSources,
  updateVerification,
  updateIntegrations,
  changePassword,
};