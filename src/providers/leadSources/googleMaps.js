const {
  ProviderError,
  ProviderNotConfiguredError,
  ProviderRateLimitError,
} = require("../errors");

const NAME = "Google Maps";
const ENDPOINT = "https://places.googleapis.com/v1/places:searchText";
const PAGE_SIZE = 20; // Places returns up to 20 per page
const FIELD_MASK = [
  "places.id",
  "places.displayName",
  "places.websiteUri",
  "places.nationalPhoneNumber",
  "places.internationalPhoneNumber",
  "places.addressComponents",
  "places.businessStatus",
  "nextPageToken",
].join(",");

const component = (components = [], type) =>
  components.find((c) => c.types && c.types.includes(type))?.longText || "";

// Only copies what Google actually returned; missing values stay empty
const mapPlace = (place, criteria) => {
  const parts = place.addressComponents;
  return {
    companyName: place.displayName?.text || "",
    website: place.websiteUri || "",
    phone: place.internationalPhoneNumber || place.nationalPhoneNumber || "",
    email: "", // Google Maps does not provide emails
    city: component(parts, "locality") || component(parts, "administrative_area_level_2"),
    country: component(parts, "country") || criteria.country,
  };
};

const search = async ({ criteria, limit, apiKey }) => {
  if (!apiKey) {
    throw new ProviderNotConfiguredError(
      NAME,
      "API key is missing. Add it in Settings > API Integrations."
    );
  }

  const location = [criteria.city, criteria.country].filter(Boolean).join(", ");
  const textQuery = `${criteria.subcategory} in ${location}`;
  const leads = [];
  const seen = new Set();
  let pageToken;
  let warning = "";

  try {
    while (leads.length < limit) {
      const body = { textQuery, pageSize: Math.min(PAGE_SIZE, limit - leads.length) };
      if (pageToken) body.pageToken = pageToken;

      let response;
      try {
        response = await fetch(ENDPOINT, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": apiKey,
            "X-Goog-FieldMask": FIELD_MASK,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(15000),
        });
      } catch (err) {
        throw new ProviderError(
          NAME,
          err.name === "TimeoutError" ? "the request timed out." : "could not be reached."
        );
      }

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (response.status === 429) throw new ProviderRateLimitError(NAME);
        throw new ProviderError(
          NAME,
          data?.error?.message || `request failed (status ${response.status}).`
        );
      }

      for (const place of data.places || []) {
        if (place.businessStatus === "CLOSED_PERMANENTLY") continue;
        if (seen.has(place.id)) continue;
        seen.add(place.id);
        leads.push(mapPlace(place, criteria));
        if (leads.length >= limit) break;
      }

      pageToken = data.nextPageToken;
      if (!pageToken) break;
    }
  } catch (err) {
    // If a later page fails, keep what we already collected and report why
    if (leads.length === 0) throw err;
    warning = err.message;
  }

  return { source: NAME, leads, warning };
};

module.exports = { key: "googleMaps", name: NAME, search };