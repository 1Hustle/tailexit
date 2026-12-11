// CoinGecko API client — server-side only. The key NEVER reaches the browser
// (leaked keys = disqualification). Endpoints per the Long Tail Builder Kit:
//   GET /onchain/networks/solana/trending_pools?include=base_token
//   GET /onchain/networks/solana/new_pools?include=base_token
//   GET /onchain/networks/solana/tokens/{address}?include=top_pools
//   GET /onchain/networks/solana/tokens/{address}/info
//   GET /onchain/wallets/{address}/balances?networks=solana   (Analyst+)
//
// Auth: hackathon Analyst key -> https://pro-api.coingecko.com/api/v3 + x-cg-pro-api-key
//       free Demo key          -> https://api.coingecko.com/api/v3     + x-cg-demo-api-key
// No key -> caller falls back to src/mock.js (sample data, banner-labelled in UI).

const PRO_KEY = process.env.COINGECKO_API_KEY || '';
const DEMO_KEY = process.env.COINGECKO_DEMO_KEY || '';
const MODE = PRO_KEY ? 'live-pro' : DEMO_KEY ? 'live-demo' : 'sample';
const BASE = PRO_KEY ? 'https://pro-api.coingecko.com/api/v3' : 'https://api.coingecko.com/api/v3';
const HEADERS = PRO_KEY
  ? { 'x-cg-pro-api-key': PRO_KEY, accept: 'application/json' }
  : { 'x-cg-demo-api-key': DEMO_KEY, accept: 'application/json' };

// Small in-memory cache: judges + demo reloads shouldn't burn the call budget.
const cache = new Map();
async function cg(path, ttlMs = 60_000) {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < ttlMs) return hit.data;
  const res = await fetch(BASE + path, { headers: HEADERS });
  if (!res.ok) throw new Error(`CoinGecko ${res.status} on ${path}`);
  const data = await res.json();
  cache.set(path, { at: Date.now(), data });
  return data;
}

const num = (v) => (v == null || v === '' ? null : Number(v));

// GeckoTerminal-style JSON:API: pool attributes + relationships.base_token.data.id = "solana_<mint>"
function normalizePool(pool, included = []) {
  const a = pool.attributes || {};
  const baseId = pool.relationships?.base_token?.data?.id || '';
  const mint = baseId.replace(/^solana_/, '');
  const inc = included.find((i) => i.id === baseId)?.attributes || {};
  return {
    name: inc.name || (a.name || '').split('/')[0].trim() || 'Unknown',
    symbol: inc.symbol || (a.name || '').split('/')[0].trim() || '?',
    address: mint || inc.address || '',
    poolAddress: a.address || '',
    dex: pool.relationships?.dex?.data?.id || '',
    priceUsd: num(a.base_token_price_usd),
    reserveUsd: num(a.reserve_in_usd),
    volume24hUsd: num(a.volume_usd?.h24),
    fdvUsd: num(a.fdv_usd),
    marketCapUsd: num(a.market_cap_usd),
    poolCreatedAt: a.pool_created_at || null,
    priceChange24h: num(a.price_change_percentage?.h24),
    gtScore: null, mintAuthority: undefined, freezeAuthority: undefined,
    holders: null, top10Pct: null,
  };
}

// Token Info shape varies by plan/version — parse defensively, never invent values.
function applyTokenInfo(token, info) {
  const a = info?.data?.attributes || info?.attributes || {};
  if (a.name) token.name = a.name;
  if (a.symbol) token.symbol = a.symbol;
  token.gtScore = num(a.gt_score ?? a.gtScore);
  // Authorities: CoinGecko reports "yes"/"no" strings (verified live 11 Dec 2026),
  // not addresses. Normalize: "no"/null/false = renounced (null), "yes"/true =
  // live marker, an address stays as-is. Missing field = unknown (undefined).
  const normalizeAuthority = (v) => {
    if (v === null || v === false || v === '' ||
        (typeof v === 'string' && ['no', 'false', 'none', 'renounced'].includes(v.trim().toLowerCase()))) return null;
    if (v === true || (typeof v === 'string' && ['yes', 'true'].includes(v.trim().toLowerCase()))) return 'live';
    return v;
  };
  if ('mint_authority' in a) token.mintAuthority = normalizeAuthority(a.mint_authority);
  if ('freeze_authority' in a) token.freezeAuthority = normalizeAuthority(a.freeze_authority);
  const holders = a.holders || {};
  token.holders = num(holders.count ?? a.holders_count);
  const dist = holders.distribution_percentage || {};
  token.top10Pct = num(dist.top_10 ?? dist.top10);
  return token;
}

async function discovery(kind = 'trending') {
  const path = kind === 'new'
    ? '/onchain/networks/solana/new_pools?include=base_token&page=1'
    : '/onchain/networks/solana/trending_pools?include=base_token&page=1';
  const json = await cg(path);
  const pools = (json.data || []).map((p) => normalizePool(p, json.included || []));
  // One pool per token (the deepest), so the board isn't 8 rows of the same mint.
  const byMint = new Map();
  for (const p of pools) {
    if (!p.address) continue;
    const prev = byMint.get(p.address);
    if (!prev || (p.reserveUsd || 0) > (prev.reserveUsd || 0)) byMint.set(p.address, p);
  }
  return [...byMint.values()];
}

async function tokenCheck(mint) {
  const [tokenJson, infoJson] = await Promise.allSettled([
    cg(`/onchain/networks/solana/tokens/${mint}?include=top_pools`),
    cg(`/onchain/networks/solana/tokens/${mint}/info`),
  ]);
  if (tokenJson.status === 'rejected' && infoJson.status === 'rejected') {
    throw new Error('Token not found on Solana via CoinGecko. Check the mint address.');
  }
  let token = {
    name: 'Unknown', symbol: '?', address: mint, priceUsd: null, reserveUsd: null,
    volume24hUsd: null, fdvUsd: null, marketCapUsd: null, poolCreatedAt: null,
    priceChange24h: null, gtScore: null, holders: null, top10Pct: null,
  };
  if (tokenJson.status === 'fulfilled') {
    const pools = (tokenJson.value.included || []).filter((i) => i.type === 'pool');
    if (pools.length) {
      const deepest = pools.sort(
        (x, y) => (num(y.attributes?.reserve_in_usd) || 0) - (num(x.attributes?.reserve_in_usd) || 0)
      )[0];
      token = { ...token, ...normalizePool(deepest, tokenJson.value.included || []), address: mint };
    }
    const ta = tokenJson.value.data?.attributes || {};
    token.name = ta.name || token.name;
    token.symbol = ta.symbol || token.symbol;
    token.priceUsd = num(ta.price_usd) ?? token.priceUsd;
    token.fdvUsd = num(ta.fdv_usd) ?? token.fdvUsd;
    token.marketCapUsd = num(ta.market_cap_usd) ?? token.marketCapUsd;
    token.volume24hUsd = num(ta.volume_usd?.h24) ?? token.volume24hUsd;
  }
  if (infoJson.status === 'fulfilled') applyTokenInfo(token, infoJson.value);
  return token;
}

// Analyst+ endpoint. Returns holdings; caller scores each holding's exit door.
async function walletBalances(wallet) {
  const json = await cg(`/onchain/wallets/${wallet}/balances?networks=solana`, 120_000);
  const rows = json.data?.attributes?.balances || json.data || [];
  return (Array.isArray(rows) ? rows : []).map((r) => {
    const a = r.attributes || r;
    return {
      name: a.name || 'Unknown', symbol: a.symbol || '?',
      address: (a.address || '').replace(/^solana_/, ''),
      balance: num(a.balance), priceUsd: num(a.price_usd),
      valueUsd: num(a.value_usd), // null = CoinGecko could not value it (look-alike risk)
      reserveUsd: num(a.pool_liquidity_usd ?? a.liquidity_usd),
      priceChange24h: num(a.price_change_percentage_24h),
    };
  });
}

module.exports = { MODE, discovery, tokenCheck, walletBalances, normalizePool, applyTokenInfo };
