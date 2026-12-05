const crypto = require("crypto");
const { Lead, CompanyEmail } = require("../models");
const { getProviderConfig, emailSender } = require("../providers");

const BCC_CHUNK_SIZE = 50; // ek mail mein itne BCC recipients
const CHUNK_DELAY_MS = 1000; // do mails ke beech chhota waqfa (mail server ko ease)

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const toCompany = (lead) => ({
  id: String(lead._id),
  companyName: lead.companyName,
  category: lead.category,
  subcategory: lead.subcategory,
  email: lead.email || "",
  phone: lead.phone || "",
  website: lead.website || "",
  city: lead.city || "",
  country: lead.country || "",
});

// Companies page list: email wali companies pehle, phir nayi tareekh pehle
const listCompanies = async (limit = 1000) => {
  const rows = await Lead.aggregate([
    {
      $addFields: {
        _hasEmail: {
          $cond: [
            { $gt: [{ $strLenCP: { $ifNull: ["$email", ""] } }, 0] },
            1,
            0,
          ],
        },
        _day: {
          $dateToString: {
            format: "%Y-%m-%d",
            date: "$collectedAt",
            timezone: "Asia/Karachi",
          },
        },
      },
    },
    { $sort: { _hasEmail: -1, _day: -1, collectedAt: -1 } },
    { $limit: limit },
  ]);
  return rows.map(toCompany);
};

const chunk = (items, size) => {
  const out = [];
  for (let i = 0; i < items.length; i += size)
    out.push(items.slice(i, i + size));
  return out;
};

// Returns [{ companyId, email, status: "Sent" | "Failed", error }]
const sendEmails = async ({ companyIds, subject, message }) => {
  const ids = [...new Set(companyIds)];
  const leads = await Lead.find({ _id: { $in: ids } });
  const leadById = new Map(leads.map((lead) => [String(lead._id), lead]));

  const resultById = new Map(); // companyId -> result
  const byEmail = new Map(); // email -> [lead, ...] (same email = ek hi mail)

  for (const id of ids) {
    const lead = leadById.get(id);
    if (!lead) {
      resultById.set(id, {
        companyId: id,
        email: "",
        status: "Failed",
        error: "Company not found.",
      });
      continue;
    }
    const email = (lead.email || "").trim().toLowerCase();
    if (!email) {
      resultById.set(id, {
        companyId: id,
        email: "",
        status: "Failed",
        error: "This company has no email address.",
      });
      continue;
    }
    if (!byEmail.has(email)) byEmail.set(email, []);
    byEmail.get(email).push(lead);
  }

  if (byEmail.size > 0) {
    const config = await getProviderConfig();
    const emails = [...byEmail.keys()];
    const isMultiple = ids.length > 1;
    const mode = isMultiple ? "Multiple" : "Individual";
    const batchId = isMultiple ? crypto.randomUUID() : "";

    // Email settings missing ho to emailSender error throw karta hai (kuch bhi send nahi hota)
    const outcome = new Map(); // email -> provider result
    const groups = chunk(emails, BCC_CHUNK_SIZE);
    for (let i = 0; i < groups.length; i += 1) {
      const sent = await emailSender.sendEmail({
        config,
        recipients: groups[i],
        subject,
        message,
        useBcc: isMultiple,
      });
      sent.forEach((r) => outcome.set(r.email.trim().toLowerCase(), r));
      if (i < groups.length - 1) await sleep(CHUNK_DELAY_MS);
    }

    const records = [];
    for (const [email, group] of byEmail) {
      const r = outcome.get(email) || {
        status: "Failed",
        error: "No response from the email provider.",
      };
      const status = r.status === "Sent" ? "Sent" : "Failed";
      for (const lead of group) {
        resultById.set(String(lead._id), {
          companyId: String(lead._id),
          email,
          status,
          error: status === "Failed" ? r.error || "Could not send." : "",
        });
        records.push({
          lead: lead._id,
          recipientEmail: email,
          subject,
          message,
          status,
          providerResponse:
            status === "Sent" ? r.reference || "" : r.error || "",
          mode,
          batchId,
        });
      }
    }

    // Mail ja chuki hai: history save na ho sakay to bhi user ko result dikhao
    try {
      await CompanyEmail.insertMany(records);
    } catch (err) {
      console.error("Could not save email history:", err.message);
    }
  }

  return ids.map((id) => resultById.get(id));
};

module.exports = { listCompanies, sendEmails };
