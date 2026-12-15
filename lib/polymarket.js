const GAMMA = "https://gamma-api.polymarket.com";
const DATA = "https://data-api.polymarket.com";

const CATEGORIES = [
  { slug: "sports", tagId: 1, label: "Sports" },
  { slug: "crypto", tagId: 21, label: "Crypto" },
  { slug: "tech", tagId: 1401, label: "Tech" },
  { slug: "science", tagId: 74, label: "Science" },
  { slug: "pop-culture", tagId: 596, label: "Pop Culture" },
];
const CATEGORY_SLUGS = CATEGORIES.map((c) => c.slug);

const BLOCKED_TAGS = [
  "politics", "us-politics", "geopolitics", "elections", "global-elections", "world-elections",
  "trump", "middle-east", "ukraine", "russia", "israel", "iran", "gaza", "war", "military",
];

function findCategory(slug) {
  return CATEGORIES.find((c) => c.slug === slug) || null;
}

async function getJson(url) {
  let response;
  try {
    response = await fetch(url, { headers: { Accept: "application/json" } });
  } catch (cause) {
    const err = new Error(`Polymarket request failed: ${url} (${cause.message})`);
    err.status = 502;
    err.publicMessage = "Polymarket could not be reached. Please try again in a moment.";
    throw err;
  }
  if (!response.ok) {
    const err = new Error(`Polymarket request failed (${response.status}): ${url}`);
    err.status = response.status === 404 ? 404 : 502;
    err.publicMessage =
      response.status === 404 ? "That market could not be found on Polymarket." : "Polymarket is not responding right now. Please try again in a moment.";
    throw err;
  }
  return response.json();
}

function query(params) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (Array.isArray(value)) value.forEach((v) => search.append(key, v));
    else if (value !== undefined && value !== null) search.append(key, String(value));
  });
  return search.toString();
}

function parseList(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string" || !value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function categoryOf(tags) {
  const slugs = (tags || []).map((t) => t.slug);
  if (slugs.some((slug) => BLOCKED_TAGS.includes(slug))) return null;
  return CATEGORY_SLUGS.find((slug) => slugs.includes(slug)) || null;
}

function parseMarket(m) {
  const outcomes = parseList(m.outcomes);
  const prices = parseList(m.outcomePrices).map(Number);
  const tokenIds = parseList(m.clobTokenIds);

  let winnerIndex = null;
  if (m.closed && prices.length === 2) {
    if (prices[0] === 1 && prices[1] === 0) winnerIndex = 0;
    if (prices[0] === 0 && prices[1] === 1) winnerIndex = 1;
  }

  return {
    id: String(m.id),
    question: m.question,
    label: m.groupItemTitle || m.question,
    description: m.description || "",
    image: m.image || m.icon || null,
    outcomes,
    prices,
    tokenIds,
    volume: Number(m.volumeNum ?? m.volume ?? 0),
    startDate: m.startDate ? new Date(m.startDate) : null,
    endDate: m.endDate ? new Date(m.endDate) : null,
    closedTime: m.closedTime ? new Date(m.closedTime.replace(" ", "T").replace(/\+00$/, "Z")) : null,
    closed: Boolean(m.closed),
    isOpen: Boolean(
      m.active && !m.closed && m.acceptingOrders !== false &&
      outcomes.length === 2 && prices.length === 2 && prices.every((p) => p > 0.001 && p < 0.999)
    ),
    winnerIndex,
  };
}

function parseEvent(e) {
  const markets = (e.markets || []).map(parseMarket);
  const openMarkets = markets.filter((m) => m.isOpen).sort((a, b) => b.volume - a.volume);
  return {
    slug: e.slug,
    title: e.title,
    description: e.description || "",
    image: e.image || e.icon || null,
    endDate: e.endDate ? new Date(e.endDate) : null,
    volume: Number(e.volume ?? 0),
    volume24hr: Number(e.volume24hr ?? 0),
    category: categoryOf(e.tags),
    markets,
    openMarkets,
  };
}

async function getEvents(categorySlug, { limit = 24, offset = 0 } = {}) {
  const category = findCategory(categorySlug);
  if (!category) return [];
  const url = `${GAMMA}/events?${query({
    closed: false,
    tag_slug: category.slug,
    order: "volume24hr",
    ascending: false,
    limit,
    offset,
  })}`;
  const events = (await getJson(url)).map(parseEvent);
  return events.filter((e) => e.category && e.openMarkets.length > 0);
}

async function searchEvents(text) {
  const url = `${GAMMA}/public-search?${query({ q: text, limit_per_type: 30, events_status: "active" })}`;
  const data = await getJson(url);
  return (data.events || [])
    .map(parseEvent)
    .filter((e) => e.category && e.openMarkets.length > 0);
}

async function getEventBySlug(slug) {
  if (!/^[a-z0-9-]+$/i.test(slug)) return null;
  const event = parseEvent(await getJson(`${GAMMA}/events/slug/${encodeURIComponent(slug)}`));
  return event.category ? event : null;
}

async function getMarketsByIds(ids) {
  if (!ids.length) return [];
  const url = `${GAMMA}/markets?${query({ id: ids, closed: "any", limit: ids.length })}`;
  return (await getJson(url)).map(parseMarket);
}

async function getResolvedMarkets(categorySlug, { limit = 100 } = {}) {
  const category = findCategory(categorySlug);
  if (!category) return [];
  const url = `${GAMMA}/markets?${query({
    closed: true,
    tag_id: category.tagId,
    order: "closedTime",
    ascending: false,
    volume_num_min: 20000,
    include_tag: true,
    limit,
  })}`;
  const raw = await getJson(url);
  return raw
    .map((m) => ({ ...parseMarket(m), event: (m.events || [])[0] || null, category: categoryOf(m.tags) }))
    .filter((m) => m.category && m.winnerIndex !== null && m.tokenIds.length === 2 && m.closedTime);
}

async function getPriceHistory(tokenId, { interval, start, end, bucketSeconds } = {}) {
  const params = { token_id: tokenId };
  if (start) {
    params.start = Math.floor(start.getTime() / 1000);
    if (end) params.end = Math.floor(end.getTime() / 1000);
  } else {
    params.interval = interval || "1w";
  }
  if (bucketSeconds) params.bucket_seconds = bucketSeconds;

  const data = await getJson(`${DATA}/v2/prices-history?${query(params)}`);
  return (data.data || [])
    .filter((point) => typeof point.price === "number")
    .filter((point) => !end || point.resolution_seconds !== 0)
    .map((point) => ({ t: new Date(point.timestamp * 1000), p: point.price }));
}

module.exports = {
  CATEGORIES,
  findCategory,
  getEvents,
  searchEvents,
  getEventBySlug,
  getMarketsByIds,
  getResolvedMarkets,
  getPriceHistory,
};
