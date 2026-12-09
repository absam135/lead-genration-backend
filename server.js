/**
 * server.js
 *
 * 1) Starts the API (same as before: connect MongoDB, then listen).
 * 2) Contains the public-sources lead scraper and the two Lead Finder endpoints:
 *      GET  /api/leads/daily-usage
 *      POST /api/leads/generate
 *
 * Data sources (no API keys, no paid services):
 *   - OpenStreetMap, queried through the public Overpass API (open data).
 *   - A business's OWN public website (home page + contact/about page) to find an
 *     email address that is publicly listed there. robots.txt is respected.
 * Nothing is guessed or invented: a field stays empty when no source supplied it.
 */
const dns = require("dns").promises;
const net = require("net");
const { z } = require("zod");

const { port } = require("./src/config/env");
const connectDB = require("./src/config/db");
const app = require("./src/app");

// Same router that app.js already mounts at /api. Routes added to it here are
// matched BEFORE the 404 handler, so nothing in app.js has to change.
const apiRouter = require("./src/routes");

const { Lead, DailyUsage, Settings, User } = require("./src/models");
const { BUSINESS_STAGES } = require("./src/constants");
const AppError = require("./src/utils/AppError");
const asyncHandler = require("./src/utils/asyncHandler");
const validate = require("./src/middleware/validate");
const { buildDedupeKey } = require("./src/utils/leadKey");
const verificationsService = require("./src/services/verificationsService");

/* ========================================================================== *
 *  SCRAPER CONFIGURATION
 * ========================================================================== */
const SOURCE_NAME = "OpenStreetMap";

const SCRAPER = {
  // Identify ourselves honestly. Set SCRAPER_CONTACT in .env (an email or URL).
  userAgent: `LeadFinderBot/1.0 (+${process.env.SCRAPER_CONTACT || "contact-not-set"})`,
  robotsToken: "leadfinderbot",
  overpassUrls: [
    process.env.OVERPASS_URL,
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
  ].filter(Boolean),
  overpassTimeoutMs: 120000,
  overpassRetryWaitMs: 5000, // busy (429/503) par ek baar itni der ruk kar isi server par dobara
  maxFetch: 3000, // most OSM records requested in one search
  pageTimeoutMs: 8000,
  maxPageBytes: 500 * 1024,
  maxPagesPerSite: 3,
  concurrency: 5,
  emailBudgetMs: 45000, // total time allowed for website email discovery per search
  politeDelayMs: 400, // pause before each page request
};

// Country name (as used by the frontend) -> ISO 3166-1 alpha-2 code
const COUNTRY_CODES = {
  Argentina: "AR",
  Australia: "AU",
  Austria: "AT",
  Bahrain: "BH",
  Bangladesh: "BD",
  Belgium: "BE",
  Brazil: "BR",
  Canada: "CA",
  Chile: "CL",
  China: "CN",
  Colombia: "CO",
  "Czech Republic": "CZ",
  Denmark: "DK",
  Egypt: "EG",
  Finland: "FI",
  France: "FR",
  Germany: "DE",
  Ghana: "GH",
  Greece: "GR",
  "Hong Kong": "HK",
  Hungary: "HU",
  India: "IN",
  Indonesia: "ID",
  Ireland: "IE",
  Israel: "IL",
  Italy: "IT",
  Japan: "JP",
  Jordan: "JO",
  Kenya: "KE",
  Kuwait: "KW",
  Malaysia: "MY",
  Mexico: "MX",
  Morocco: "MA",
  Netherlands: "NL",
  "New Zealand": "NZ",
  Nigeria: "NG",
  Norway: "NO",
  Oman: "OM",
  Pakistan: "PK",
  Philippines: "PH",
  Poland: "PL",
  Portugal: "PT",
  Qatar: "QA",
  Romania: "RO",
  "Saudi Arabia": "SA",
  Singapore: "SG",
  "South Africa": "ZA",
  "South Korea": "KR",
  Spain: "ES",
  "Sri Lanka": "LK",
  Sweden: "SE",
  Switzerland: "CH",
  Thailand: "TH",
  Turkey: "TR",
  "United Arab Emirates": "AE",
  "United Kingdom": "GB",
  "United States": "US",
  Vietnam: "VN",
};

/**
 * Category -> subcategory -> OpenStreetMap tag rules.
 * `null` = no public data source exists for it (e.g. online-only businesses), and
 * the API says so honestly instead of returning anything made up.
 * A rule may add a name filter; those are keyword matches on the business name
 * (a heuristic, used where OSM has no dedicated tag).
 */
const t = (key, value, nameRegex) => ({ key, value, nameRegex });

const CATALOG = {
  "E-commerce": {
    "Shopify Stores": null,
    "WooCommerce Stores": null,
    "Clothing Stores": [t("shop", "clothes")],
    "Electronics Stores": [t("shop", "electronics")],
    "Beauty & Cosmetics Stores": [
      t("shop", "cosmetics"),
      t("shop", "beauty"),
      t("shop", "perfumery"),
    ],
  },
  "IT & Software": {
    "Software Houses": [t("office", "it")],
    "SaaS Companies": null,
    "Web Development Agencies": [
      t("office", "it", "web|digital|design|development"),
    ],
    "Mobile App Companies": [t("office", "it", "app|mobile")],
    "IT Consulting Firms": [t("office", "it", "consult|solutions|services")],
  },
  "Real Estate": {
    "Real Estate Agencies": [t("office", "estate_agent")],
    "Property Developers": [
      t("office", "company", "develop|properties|housing|builders"),
    ],
    "Property Management Companies": [t("office", "property_management")],
    "Real Estate Brokers": [t("office", "estate_agent")],
    "Commercial Real Estate Firms": [t("office", "estate_agent", "commercial")],
  },
  Healthcare: {
    Hospitals: [t("amenity", "hospital")],
    "Private Clinics": [t("amenity", "clinic"), t("amenity", "doctors")],
    "Dental Clinics": [t("amenity", "dentist"), t("healthcare", "dentist")],
    "Diagnostic Laboratories": [t("healthcare", "laboratory")],
    Pharmacies: [t("amenity", "pharmacy")],
  },
  Construction: {
    "General Contractors": [
      t("office", "construction_company"),
      t("craft", "builder"),
    ],
    "Architecture Firms": [t("office", "architect")],
    "Interior Design Firms": [
      t("shop", "interior_decoration"),
      t("office", "architect", "interior"),
    ],
    "Civil Engineering Firms": [t("office", "engineer")],
    "Building Material Suppliers": [
      t("shop", "building_materials"),
      t("shop", "trade"),
    ],
  },
  Education: {
    Schools: [t("amenity", "school")],
    "Colleges & Universities": [
      t("amenity", "college"),
      t("amenity", "university"),
    ],
    "Training Institutes": [
      t("office", "educational_institution"),
      t("amenity", "prep_school"),
    ],
    "Online Course Providers": null,
    "Language Schools": [t("amenity", "language_school")],
  },
  Retail: {
    Supermarkets: [t("shop", "supermarket")],
    "Fashion Retailers": [
      t("shop", "clothes"),
      t("shop", "boutique"),
      t("shop", "shoes"),
    ],
    "Furniture Stores": [t("shop", "furniture")],
    "Mobile & Gadget Shops": [t("shop", "mobile_phone"), t("shop", "computer")],
    "Home Appliance Stores": [
      t("shop", "houseware"),
      t("shop", "electronics", "appliance"),
    ],
  },
  Marketing: {
    "Digital Marketing Agencies": [t("office", "advertising_agency")],
    "SEO Agencies": [t("office", "advertising_agency", "seo|search")],
    "Social Media Agencies": [
      t("office", "advertising_agency", "social|media"),
    ],
    "Branding & Design Studios": [
      t("office", "advertising_agency", "brand|design|creative|studio"),
    ],
    "PR & Communication Firms": [
      t("office", "advertising_agency", "public relations|communications?"),
    ],
  },
  Manufacturing: {
    "Textile Manufacturers": [
      t("man_made", "works", "textile|garment|apparel|fabric|cotton"),
      t("industrial", "factory", "textile|garment|apparel|fabric|cotton"),
    ],
    "Food Processing Companies": [
      t("man_made", "works", "food|dairy|bakery|beverage"),
      t("industrial", "factory", "food|dairy|bakery|beverage"),
    ],
    "Plastic & Packaging Manufacturers": [
      t("man_made", "works", "plastic|packag"),
      t("industrial", "factory", "plastic|packag"),
    ],
    "Machinery Manufacturers": [
      t("man_made", "works", "machinery|machines|engineering"),
      t("industrial", "factory", "machinery|machines|engineering"),
    ],
    "Furniture Manufacturers": [
      t("man_made", "works", "furniture"),
      t("industrial", "factory", "furniture"),
      t("craft", "carpenter"),
    ],
  },
  Restaurants: {
    "Fine Dining Restaurants": [t("amenity", "restaurant")],
    "Fast Food Chains": [t("amenity", "fast_food")],
    "Cafes & Coffee Shops": [t("amenity", "cafe")],
    Bakeries: [t("shop", "bakery")],
    "Catering Services": [t("craft", "caterer")],
  },
};

/* ========================================================================== *
 *  SMALL HELPERS
 * ========================================================================== */
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const normHost = (hostname) => hostname.toLowerCase().replace(/^www\./, "");

// Runs fn over items with at most `limit` running at the same time
async function mapLimit(items, limit, fn) {
  let next = 0;
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (next < items.length) {
        const index = next++;
        await fn(items[index]);
      }
    },
  );
  await Promise.all(workers);
}

/* ========================================================================== *
 *  OPENSTREETMAP (OVERPASS) SEARCH
 * ========================================================================== */
// Only records that list at least one contact detail are useful as leads
const CONTACT_FILTER = '[~"^(contact:)?(phone|website|email)$"~"."]';

function buildOverpassQuery(countryCode, rules, limit) {
  const statements = rules.map((rule) => {
    const nameFilter = rule.nameRegex
      ? `["name"~"${rule.nameRegex}",i]`
      : '["name"]';
    return `  nwr["${rule.key}"="${rule.value}"]${nameFilter}${CONTACT_FILTER}(area.a);`;
  });

  return [
    "[out:json][timeout:90][maxsize:268435456];",
    `area["ISO3166-1"="${countryCode}"]["boundary"="administrative"]->.a;`,
    "(",
    ...statements,
    ");",
    `out center tags ${limit};`,
  ].join("\n");
}

async function overpassSearch(query) {
  const problems = [];

  for (const url of SCRAPER.overpassUrls) {
    const host = new URL(url).host;

    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": SCRAPER.userAgent,
            Accept: "application/json",
          },
          body: new URLSearchParams({ data: query }).toString(),
          signal: AbortSignal.timeout(SCRAPER.overpassTimeoutMs),
        });

        // Busy / rate-limited: ek baar thori der ruk kar isi server par dobara, phir agla server
        if ([429, 502, 503, 504].includes(response.status)) {
          problems.push(`${host}: status ${response.status}`);
          if (attempt === 1) {
            await sleep(SCRAPER.overpassRetryWaitMs);
            continue;
          }
          break;
        }
        if (!response.ok) {
          problems.push(`${host}: status ${response.status}`);
          break;
        }

        const data = await response.json();
        if (
          data.remark &&
          /runtime error/i.test(data.remark) &&
          !(data.elements || []).length
        ) {
          problems.push(`${host}: ${data.remark}`);
          break;
        }
        return data.elements || [];
      } catch (err) {
        const reason =
          err.name === "TimeoutError"
            ? "timed out"
            : err.cause?.code || err.message;
        problems.push(`${host}: ${reason}`);
        break;
      }
    }
  }

  console.error(
    `[scraper] Overpass failed on all servers:\n  ${problems.join("\n  ")}`,
  );
  throw new AppError(
    "The OpenStreetMap data service is busy or unreachable right now. Please try again in a few minutes.",
    503,
  );
}

const BLOCKED_EMAIL_DOMAINS = new Set([
  "example.com",
  "example.org",
  "domain.com",
  "email.com",
  "yourdomain.com",
  "mysite.com",
  "sentry.io",
  "wixpress.com",
  "sentry-next.wixpress.com",
]);
const BLOCKED_EMAIL_LOCALS = new Set([
  "you",
  "your",
  "name",
  "user",
  "email",
  "example",
  "test",
]);
const FILE_LIKE_TLDS = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "svg",
  "webp",
  "css",
  "js",
  "woff",
  "woff2",
  "ttf",
  "ico",
]);
const EMAIL_PATTERN =
  /^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,24}$/;

function isUsableEmail(email) {
  if (!EMAIL_PATTERN.test(email) || email.length > 120) return false;
  const [local, domain] = email.split("@");
  const tld = domain.split(".").pop();
  if (FILE_LIKE_TLDS.has(tld)) return false;
  if (BLOCKED_EMAIL_DOMAINS.has(domain)) return false;
  if (BLOCKED_EMAIL_LOCALS.has(local)) return false;
  return true;
}

const firstValue = (value) => (value ? String(value).split(";")[0].trim() : "");

// Turns one OpenStreetMap element into a lead. Only copies what the tags contain.
function elementToLead(element) {
  const tags = element.tags || {};
  const companyName = (tags.name || tags["name:en"] || "").trim();
  if (companyName.length < 2) return null;

  const website = firstValue(
    tags.website || tags["contact:website"] || tags.url,
  );
  const phone = firstValue(
    tags.phone ||
      tags["contact:phone"] ||
      tags.mobile ||
      tags["contact:mobile"],
  );
  const rawEmail = firstValue(
    tags.email || tags["contact:email"],
  ).toLowerCase();
  const email = isUsableEmail(rawEmail) ? rawEmail : "";

  if (!website && !phone && !email) return null;

  const city = (
    tags["addr:city"] ||
    tags["addr:town"] ||
    tags["addr:village"] ||
    tags["addr:suburb"] ||
    ""
  ).trim();

  return { companyName, website, phone, email, city };
}

/* ========================================================================== *
 *  SAFE WEB ACCESS (used for website email discovery)
 * ========================================================================== */
function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  const v6 = ip.toLowerCase();
  if (v6 === "::" || v6 === "::1") return true;
  if (v6.startsWith("::ffff:")) {
    const v4 = v6.slice(7);
    return net.isIPv4(v4) ? isPrivateIp(v4) : true;
  }
  return /^(fc|fd)/.test(v6) || /^fe[89ab]/.test(v6);
}

// Website addresses come from public data, so never let them point at our own network
async function assertPublicHost(hostname) {
  const host = hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error("Blocked address");
    return;
  }
  const addresses = await dns.lookup(host, { all: true });
  if (!addresses.length || addresses.some((a) => isPrivateIp(a.address))) {
    throw new Error("Blocked address");
  }
}

async function readCapped(response, maxBytes) {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    if (received > maxBytes) {
      await reader.cancel();
      break;
    }
  }
  return Buffer.concat(chunks).toString("utf8");
}

// Fetches a page as text. Follows redirects only within the same website.
async function safeFetchText(startUrl) {
  let url = new URL(startUrl);
  const startHost = normHost(url.hostname);

  for (let hop = 0; hop <= 3; hop++) {
    if (!["http:", "https:"].includes(url.protocol))
      throw new Error("Unsupported protocol");
    if (url.port && !["80", "443"].includes(url.port))
      throw new Error("Unsupported port");
    await assertPublicHost(url.hostname);

    const response = await fetch(url, {
      redirect: "manual",
      headers: {
        "User-Agent": SCRAPER.userAgent,
        Accept: "text/html,text/plain;q=0.9,*/*;q=0.1",
      },
      signal: AbortSignal.timeout(SCRAPER.pageTimeoutMs),
    });

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location) return { status: response.status, text: "" };
      const next = new URL(location, url);
      if (normHost(next.hostname) !== startHost) return { status: 0, text: "" };
      url = next;
      continue;
    }

    if (!response.ok) return { status: response.status, text: "" };

    const type = (response.headers.get("content-type") || "").toLowerCase();
    if (type && !type.includes("text/") && !type.includes("xml"))
      return { status: 415, text: "" };

    return {
      status: response.status,
      text: await readCapped(response, SCRAPER.maxPageBytes),
    };
  }
  return { status: 0, text: "" };
}

/* ========================================================================== *
 *  robots.txt
 * ========================================================================== */
function parseRobots(text) {
  const groups = [];
  let current = null;
  let lastWasAgent = false;

  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (field === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if (field === "allow" || field === "disallow") {
      if (current)
        current.rules.push({ allow: field === "allow", path: value });
      lastWasAgent = false;
    } else {
      lastWasAgent = false;
    }
  }
  return groups;
}

function patternToRegex(pattern) {
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*");
  return new RegExp("^" + escaped.replace(/\\\$$/, "$"));
}

// True if robots.txt allows our bot to fetch `path`
function robotsAllows(robotsText, path) {
  const groups = parseRobots(robotsText);
  const specific = groups.filter((g) =>
    g.agents.some(
      (agent) => agent !== "*" && SCRAPER.robotsToken.includes(agent),
    ),
  );
  const wildcard = groups.filter((g) => g.agents.includes("*"));
  const rules = (specific.length ? specific : wildcard).flatMap((g) => g.rules);

  let best = null;
  for (const rule of rules) {
    if (rule.path === "") continue; // empty Disallow means "allow everything"
    if (!patternToRegex(rule.path).test(path)) continue;
    if (
      !best ||
      rule.path.length > best.path.length ||
      (rule.path.length === best.path.length && rule.allow)
    ) {
      best = rule;
    }
  }
  return best ? best.allow : true;
}

/* ========================================================================== *
 *  PUBLIC EMAIL DISCOVERY (business's own website)
 * ========================================================================== */
const sameSite = (emailDomain, siteHost) => {
  const a = normHost(emailDomain);
  const b = normHost(siteHost);
  return a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`);
};

// Finds emails that are printed on the page (mailto: links and visible text)
function extractEmails(html, siteHost) {
  const text = html
    .replace(/&#0*64;|&#x0*40;|&commat;/gi, "@")
    .replace(/&amp;/gi, "&");
  const found = new Map(); // email -> found in a mailto: link?

  const mailtoPattern = /mailto:([^"'<>\s?]+)/gi;
  let match;
  while ((match = mailtoPattern.exec(text))) {
    let decoded = match[1];
    try {
      decoded = decodeURIComponent(decoded);
    } catch {
      /* keep as is */
    }
    for (const part of decoded.split(/[,;]/)) {
      const email = part.trim().toLowerCase();
      if (isUsableEmail(email)) found.set(email, true);
    }
  }

  const plainPattern =
    /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,24}/gi;
  while ((match = plainPattern.exec(text))) {
    const email = match[0].toLowerCase();
    if (isUsableEmail(email) && !found.has(email)) found.set(email, false);
  }

  return [...found.entries()].map(([email, mailto]) => ({
    email,
    mailto,
    sameDomain: sameSite(email.split("@")[1], siteHost),
  }));
}

// Prefer an address on the company's own domain; otherwise one it linked with mailto:
const pickBestEmail = (candidates) =>
  candidates.find((c) => c.sameDomain) ||
  candidates.find((c) => c.mailto) ||
  null;

function findContactLinks(html, base) {
  const links = [];
  const hrefPattern = /href=["']([^"'#]+)["']/gi;
  let match;
  while ((match = hrefPattern.exec(html))) {
    try {
      const url = new URL(match[1], base);
      if (normHost(url.hostname) !== normHost(base.hostname)) continue;
      if (!["http:", "https:"].includes(url.protocol)) continue;
      if (/contact/i.test(url.pathname) || /about/i.test(url.pathname))
        links.push(url.href);
    } catch {
      /* ignore bad links */
    }
  }
  const unique = [...new Set(links)];
  unique.sort(
    (a, b) => Number(/contact/i.test(b)) - Number(/contact/i.test(a)),
  );
  return unique.slice(0, 2);
}

async function discoverEmailForSite(website, ctx) {
  let base;
  try {
    base = new URL(
      /^https?:\/\//i.test(website) ? website : `https://${website}`,
    );
  } catch {
    return "";
  }
  if (!["http:", "https:"].includes(base.protocol)) return "";

  const host = normHost(base.hostname);
  const robots = await ctx.getRobots(base.origin);
  if (robots === null) return ""; // robots.txt could not be read: do not crawl

  const visited = new Set();
  const queue = [base.href];
  const candidates = [];

  while (queue.length && visited.size < SCRAPER.maxPagesPerSite) {
    if (Date.now() > ctx.deadline) break;
    const url = queue.shift();
    if (visited.has(url)) continue;
    visited.add(url);

    const parsed = new URL(url);
    if (!robotsAllows(robots, parsed.pathname + parsed.search)) continue;

    await sleep(ctx.delayMs);
    let page;
    try {
      page = await ctx.fetchPage(url);
    } catch {
      continue;
    }
    if (!page || page.status !== 200 || !page.text) continue;

    candidates.push(...extractEmails(page.text, host));
    const best = pickBestEmail(candidates);
    if (best && best.sameDomain) break;
    if (visited.size === 1) queue.push(...findContactLinks(page.text, base));
  }

  const best = pickBestEmail(candidates);
  return best ? best.email : "";
}

async function loadRobots(origin) {
  try {
    const result = await safeFetchText(`${origin}/robots.txt`);
    if (result.status >= 200 && result.status < 300) return result.text;
    if (result.status >= 400 && result.status < 500) return ""; // no robots.txt: allowed
    return null; // server error: be careful and skip this site
  } catch {
    return null;
  }
}

// Fills in `email` for leads that have a website but no email. Returns how many it found.
async function discoverEmails(leads) {
  const targets = leads.filter((lead) => !lead.email && lead.website);
  if (!targets.length) return 0;

  const robotsCache = new Map();
  const ctx = {
    deadline: Date.now() + SCRAPER.emailBudgetMs,
    delayMs: SCRAPER.politeDelayMs,
    fetchPage: (url) => safeFetchText(url),
    getRobots: (origin) => {
      if (!robotsCache.has(origin)) robotsCache.set(origin, loadRobots(origin));
      return robotsCache.get(origin);
    },
  };

  await mapLimit(targets, SCRAPER.concurrency, async (lead) => {
    try {
      const email = await discoverEmailForSite(lead.website, ctx);
      if (email) lead.email = email;
    } catch {
      /* one bad website must not stop the search */
    }
  });

  return targets.filter((lead) => lead.email).length;
}

/* ========================================================================== *
 *  DAILY USAGE + LEAD GENERATION
 * ========================================================================== */
// "YYYY-MM-DD" in the account's time zone; a new day means a fresh count (the reset)
async function todayKey() {
  const owner = await User.findOne()
    .sort({ createdAt: 1 })
    .select("timezone")
    .lean();
  const timeZone = (owner && owner.timezone) || "UTC";
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

const leadScore = (lead) =>
  (lead.email ? 4 : 0) + (lead.website ? 2 : 0) + (lead.phone ? 1 : 0);

async function runLeadGeneration({
  country,
  businessStage,
  category,
  subcategory,
}) {
  const startedAt = Date.now();

  const settings = await Settings.getSingleton();
  if (!settings.leadSources.other) {
    throw new AppError(
      'The "Other supported platforms" source is switched off in Settings > Lead Sources.',
      400,
    );
  }

  const rules = CATALOG[category][subcategory];
  if (!rules) {
    throw new AppError(
      `"${subcategory}" cannot be searched with the public data sources (these businesses are not listed there). Try another subcategory.`,
      400,
    );
  }

  // Daily limit
  const limit = settings.dailyLeadLimit;
  const date = await todayKey();
  const usage = await DailyUsage.findOneAndUpdate(
    { date },
    { $setOnInsert: { count: 0 }, $set: { limit } },
    { upsert: true, returnDocument: "after" },
  );
  const remaining = limit - usage.count;
  if (remaining <= 0) {
    throw new AppError("Daily lead limit reached. Try again tomorrow.", 429);
  }

  // Ask for more records each time, so repeat searches get past ones already saved
  const alreadySaved = await Lead.countDocuments({ country, subcategory });
  const fetchLimit = Math.min(
    SCRAPER.maxFetch,
    alreadySaved + remaining * 5 + 50,
  );

  const elements = await overpassSearch(
    buildOverpassQuery(COUNTRY_CODES[country], rules, fetchLimit),
  );
  const candidates = elements.map(elementToLead).filter(Boolean);

  // Remove duplicates inside this batch and against leads already in the database
  const keyed = new Map();
  for (const lead of candidates) {
    const key = buildDedupeKey({ ...lead, country });
    if (!keyed.has(key)) keyed.set(key, lead);
  }
  const existing = new Set(
    (
      await Lead.find({ dedupeKey: { $in: [...keyed.keys()] } })
        .select("dedupeKey")
        .lean()
    ).map((doc) => doc.dedupeKey),
  );
  const fresh = [...keyed.entries()]
    .filter(([key]) => !existing.has(key))
    .map(([, lead]) => lead);

  // Leads that already have contact details come first, then take what the limit allows
  fresh.sort((a, b) => leadScore(b) - leadScore(a));
  const selected = fresh.slice(0, remaining);

  const emailsFound = await discoverEmails(selected);

  // Save
  const saved = [];
  for (const lead of selected) {
    try {
      saved.push(
        await Lead.create({
          ...lead,
          category,
          subcategory,
          businessStage,
          country,
          source: SOURCE_NAME,
        }),
      );
    } catch (err) {
      if (err.code !== 11000)
        console.error("[scraper] could not save a lead:", err.message);
    }
  }

  const updated = await DailyUsage.findOneAndUpdate(
    { date },
    { $inc: { count: saved.length }, $set: { limit } },
    { returnDocument: "after" },
  );

  console.log(
    `[scraper] ${country} / ${subcategory}: osm=${elements.length} usable=${candidates.length} ` +
      `new=${fresh.length} emailsFromWebsites=${emailsFound} saved=${saved.length} ` +
      `(${Math.round((Date.now() - startedAt) / 1000)}s)`,
  );

  // Settings mein "Auto-verify" on ho to nayi emails background mein verify hon
  if (settings.verification && settings.verification.autoVerify) {
    const ids = saved.filter((doc) => doc.email).map((doc) => String(doc._id));
    if (ids.length > 0) {
      verificationsService
        .verifyLeads(ids)
        .catch((err) => console.error("[auto-verify] failed:", err.message));
    }
  }

  return {
    leads: saved.map((doc) => doc.toJSON()),
    dailyUsage: { count: updated.count, limit: updated.limit },
  };
}

/* ========================================================================== *
 *  LEAD FINDER ENDPOINTS (the exact calls the frontend already makes)
 * ========================================================================== */
const generateSchema = z
  .object({
    country: z
      .string()
      .trim()
      .refine((c) => Object.hasOwn(COUNTRY_CODES, c), "Unsupported country."),
    businessStage: z.enum(BUSINESS_STAGES),
    category: z
      .string()
      .trim()
      .refine((c) => Object.hasOwn(CATALOG, c), "Unknown category."),
    subcategory: z.string().trim(),
  })
  .refine(
    (data) =>
      Object.hasOwn(CATALOG, data.category) &&
      Object.hasOwn(CATALOG[data.category], data.subcategory),
    {
      message: "Subcategory does not belong to the selected category.",
      path: ["subcategory"],
    },
  );

// One search at a time keeps us polite to the data sources and the daily count exact
let generationRunning = false;

// GET /api/leads/daily-usage -> { count, limit }
apiRouter.get(
  "/leads/daily-usage",
  asyncHandler(async (req, res) => {
    const settings = await Settings.getSingleton();
    const usage = await DailyUsage.findOne({ date: await todayKey() }).lean();
    res.json({
      count: usage ? usage.count : 0,
      limit: settings.dailyLeadLimit,
    });
  }),
);

// POST /api/leads/generate -> { leads, dailyUsage: { count, limit } }
apiRouter.post(
  "/leads/generate",
  validate(generateSchema),
  asyncHandler(async (req, res) => {
    if (generationRunning) {
      throw new AppError(
        "A lead search is already running. Please wait for it to finish.",
        409,
      );
    }
    generationRunning = true;
    try {
      res.json(await runLeadGeneration(req.validated));
    } finally {
      generationRunning = false;
    }
  }),
);

/* ========================================================================== *
 *  SERVER START (unchanged behaviour)
 * ========================================================================== */
const start = async () => {
  await connectDB();
  app.listen(port, () => {
    console.log(`Server running on http://localhost:${port}`);
  });
};

// Starts only when run directly (node server.js / nodemon). Requiring this file
// from a test script does not start the server.
if (require.main === module) {
  start();
}

module.exports = {
  runLeadGeneration,
  buildOverpassQuery,
  elementToLead,
  extractEmails,
  pickBestEmail,
  robotsAllows,
  isPrivateIp,
  isUsableEmail,
  discoverEmailForSite,
  assertPublicHost,
  todayKey,
  CATALOG,
  COUNTRY_CODES,
};
