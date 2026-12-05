// Builds the key used to detect duplicate companies (PRD: no duplicate leads).

const normalizeText = (value) =>
  (value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// "https://www.Example.com/about" -> "example.com"
const normalizeDomain = (website) => {
  if (!website) return "";
  try {
    const url = new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`);
    return url.hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
};

// Same website domain = same company. Without a website, fall back to
// company name + country + city.
const buildDedupeKey = ({ companyName, website, country, city }) => {
  const domain = normalizeDomain(website);
  if (domain) return `domain:${domain}`;
  return `name:${normalizeText(companyName)}|${normalizeText(country)}|${normalizeText(city)}`;
};

module.exports = { buildDedupeKey, normalizeDomain };