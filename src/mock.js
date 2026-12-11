// SAMPLE DATA LAYER — clearly fictional tokens, used ONLY when no CoinGecko API key
// is configured, so the app runs before the hackathon key arrives.
// The UI shows a permanent "SAMPLE DATA" banner in this mode. Never present this
// as real market data (fabricated results = disqualification).
// Swap: set COINGECKO_API_KEY in .env — src/coingecko.js takes over, this file is unused.

const hoursAgo = (h) => new Date(Date.now() - h * 3.6e6).toISOString();

// Fictional mints (not real tokens) spanning the verdict range for demo purposes.
const SAMPLE_TOKENS = [
  {
    name: 'Sample Deep Pool', symbol: 'DEEP', address: 'SAMPLEdeep11111111111111111111111111111111',
    priceUsd: 0.42, reserveUsd: 2_400_000, volume24hUsd: 610_000, fdvUsd: 18_000_000,
    marketCapUsd: 14_000_000, poolCreatedAt: hoursAgo(24 * 210), gtScore: 86,
    mintAuthority: null, freezeAuthority: null, holders: 48210, top10Pct: 18.4,
    priceChange24h: 3.2, dex: 'sample-dex',
  },
  {
    name: 'Sample Mid Cap', symbol: 'MID', address: 'SAMPLEmid111111111111111111111111111111111',
    priceUsd: 0.0081, reserveUsd: 96_000, volume24hUsd: 41_000, fdvUsd: 3_900_000,
    marketCapUsd: 2_600_000, poolCreatedAt: hoursAgo(24 * 19), gtScore: 54,
    mintAuthority: null, freezeAuthority: null, holders: 3120, top10Pct: 38.0,
    priceChange24h: -6.8, dex: 'sample-dex',
  },
  {
    name: 'Sample New Launch', symbol: 'NEW', address: 'SAMPLEnew111111111111111111111111111111111',
    priceUsd: 0.00031, reserveUsd: 14_500, volume24hUsd: 188_000, fdvUsd: 2_900_000,
    marketCapUsd: 2_900_000, poolCreatedAt: hoursAgo(5), gtScore: 31,
    mintAuthority: 'SAMPLEauthority1111111111111111111111111', freezeAuthority: null,
    holders: 640, top10Pct: 57.0, priceChange24h: 212.0, dex: 'sample-dex',
  },
  {
    name: 'Sample Trap', symbol: 'TRAP', address: 'SAMPLEtrap11111111111111111111111111111111',
    priceUsd: 0.12, reserveUsd: 2_800, volume24hUsd: 90, fdvUsd: 41_000_000,
    marketCapUsd: 41_000_000, poolCreatedAt: hoursAgo(24 * 3), gtScore: 12,
    mintAuthority: 'SAMPLEauthority1111111111111111111111111',
    freezeAuthority: 'SAMPLEauthority1111111111111111111111111',
    holders: 211, top10Pct: 81.0, priceChange24h: 0.4, dex: 'sample-dex',
  },
  {
    name: 'Sample Quiet Survivor', symbol: 'SURV', address: 'SAMPLEsurv11111111111111111111111111111111',
    priceUsd: 0.057, reserveUsd: 310_000, volume24hUsd: 18_000, fdvUsd: 1_900_000,
    marketCapUsd: 1_700_000, poolCreatedAt: hoursAgo(24 * 96), gtScore: 71,
    mintAuthority: null, freezeAuthority: null, holders: 8940, top10Pct: 24.0,
    priceChange24h: 1.1, dex: 'sample-dex',
  },
];

module.exports = { SAMPLE_TOKENS };
