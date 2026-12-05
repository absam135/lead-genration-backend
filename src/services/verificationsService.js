const { Lead, VerificationRecord } = require("../models");
const emailVerifier = require("../providers/emailVerifier");

const CONCURRENCY = 5; // ek waqt mein itni emails check hoti hain

// Chhote worker-pool: sab items process hote hain, ek waqt mein limit tak
const mapLimit = async (items, limit, worker) => {
  const out = new Array(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next;
      next += 1;
      out[i] = await worker(items[i]);
    }
  });
  await Promise.all(runners);
  return out;
};

// GET /api/verifications -> records (har email wali company ka ek row)
const listRecords = async (limit = 1000) => {
  const leads = await Lead.find({ email: { $nin: [null, ""] } })
    .sort({ collectedAt: -1 })
    .limit(limit)
    .select("companyName email verificationStatus collectedAt")
    .lean();

  const latest = await VerificationRecord.aggregate([
    { $match: { lead: { $in: leads.map((l) => l._id) } } },
    { $sort: { verifiedAt: -1 } },
    {
      $group: {
        _id: "$lead",
        status: { $first: "$status" },
        verifiedAt: { $first: "$verifiedAt" },
        reference: { $first: "$reference" },
      },
    },
  ]);
  const byLead = new Map(latest.map((r) => [String(r._id), r]));

  const records = leads.map((lead) => {
    const rec = byLead.get(String(lead._id));
    return {
      id: String(lead._id),
      companyName: lead.companyName,
      email: lead.email,
      status: rec ? rec.status : lead.verificationStatus || null,
      verifiedAt: rec ? rec.verifiedAt : null,
      reference: rec ? rec.reference : "",
    };
  });

  // Jin ka result nahi aaya wo pehle (stable: baqi nayi tareekh ke hisaab se)
  return [...records.filter((r) => !r.status), ...records.filter((r) => r.status)];
};

// POST /api/verifications/verify -> [{ id, status, verifiedAt, reference }]
const verifyLeads = async (ids) => {
  const unique = [...new Set(ids.map(String))];
  const leads = await Lead.find({ _id: { $in: unique } }).select("email");
  const leadById = new Map(leads.map((l) => [String(l._id), l]));
  const cache = {}; // MX results + port-25 health, is batch ke liye

  return mapLimit(unique, CONCURRENCY, async (id) => {
    const lead = leadById.get(id);
    if (!lead || !lead.email) {
      return { id, status: "Unknown", verifiedAt: null, reference: "No email address to verify" };
    }

    let outcome;
    try {
      outcome = await emailVerifier.verify({ email: lead.email, cache });
    } catch (err) {
      // Verifier toot jaye to "Valid" kabhi nahi, aur record bhi save nahi hota
      return { id, status: "Unknown", verifiedAt: null, reference: err.message || "Verification failed" };
    }

    const verifiedAt = new Date();
    try {
      await VerificationRecord.create({
        lead: lead._id,
        email: lead.email,
        status: outcome.status,
        verifiedAt,
        provider: outcome.provider || "",
        reference: outcome.reference || "",
      });
      await Lead.updateOne({ _id: lead._id }, { $set: { verificationStatus: outcome.status } });
    } catch (err) {
      console.error("[verify] could not save result:", err.message);
    }
    return { id, status: outcome.status, verifiedAt, reference: outcome.reference || "" };
  });
};

module.exports = { listRecords, verifyLeads };