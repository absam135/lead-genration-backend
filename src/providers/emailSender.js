const nodemailer = require("nodemailer");
const { ProviderNotConfiguredError } = require("./errors");

const NAME = "Email sending";

const normalize = (address) => String(address).trim().toLowerCase();

// recipients: array of email addresses
// useBcc: true for multiple recipients, so nobody sees each other's address
// Returns one result per recipient. "Sent" ONLY when the mail server accepted it.
const sendEmail = async ({ config, recipients, subject, message, useBcc }) => {
  const { provider, senderEmail, password } = config.email;

  if (!provider || !senderEmail || !password) {
    throw new ProviderNotConfiguredError(
      NAME,
      "provider, sender email and key are required. Add them in Settings > API Integrations."
    );
  }

  const transporter = nodemailer.createTransport({
    service: provider, // e.g. "Gmail", "Outlook365", "Yahoo", "Zoho"
    auth: { user: senderEmail, pass: password },
  });

  const mail = {
    from: senderEmail,
    subject,
    text: message,
    ...(useBcc
      ? { to: senderEmail, bcc: recipients } // BCC keeps recipients hidden
      : { to: recipients[0] }),
  };

  try {
    const info = await transporter.sendMail(mail);
    const accepted = new Set((info.accepted || []).map(normalize));

    return recipients.map((email) => {
      const ok = accepted.has(normalize(email));
      return {
        email,
        status: ok ? "Sent" : "Failed",
        reference: ok ? info.messageId || "" : "",
        error: ok ? "" : "The mail server did not accept this address.",
      };
    });
  } catch (err) {
    // Auth failure, connection problem, etc.: nothing is reported as sent
    return recipients.map((email) => ({
      email,
      status: "Failed",
      reference: "",
      error: err.message || "The email provider returned an error.",
    }));
  } finally {
    transporter.close();
  }
};

module.exports = { name: NAME, sendEmail };