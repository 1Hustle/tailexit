// TailExit scoring — OUR computation, not a CoinGecko field (per Builder Kit rules).
// Every input is traceable to a CoinGecko API field; every weight is shown in the UI.
//
// The question this answers is not "will it go up?" but "can you actually get out?"
// A token you cannot sell at a sane price is a trap, whatever the chart says.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const logScale = (v, lo, hi) => {
  if (!v || v <= 0) return 0;
  return clamp((Math.log10(v) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo)), 0, 1);
};

/**
 * Estimate price impact of selling `sellUsd` into a pool.
 * Assumption (stated in UI): constant-product pool, quote-side reserve ≈ reserve_in_usd / 2.
 * impact% ≈ S / (quote + S). This is an estimate, NOT a swap quote.
 */
function exitEstimate(sellUsd, reserveUsd) {
  const quote = (reserveUsd || 0) / 2;
  if (quote <= 0) return { sellUsd, impactPct: 100, proceedsUsd: 0, trapped: true };
  const impact = sellUsd / (quote + sellUsd);
  return {
    sellUsd,
    impactPct: +(impact * 100).toFixed(2),
    // average execution price is roughly halfway down the impact curve
    proceedsUsd: +(sellUsd * (1 - impact / 2)).toFixed(2),
    trapped: impact > 0.25,
  };
}

/** Largest position whose estimated exit impact stays <= targetPct (default 2%). */
function maxSensiblePosition(reserveUsd, targetPct = 2) {
  const quote = (reserveUsd || 0) / 2;
  const t = targetPct / 100;
  if (quote <= 0) return 0;
  return Math.floor((t * quote) / (1 - t));
}

/**
 * Score a normalized token object:
 * { name, symbol, address, priceUsd, reserveUsd, volume24hUsd, fdvUsd, marketCapUsd,
 *   poolCreatedAt, gtScore, mintAuthority, freezeAuthority, holders, top10Pct, priceChange24h }
 * Returns { score 0-100, verdict, components[], flags[], exits[], maxPositionUsd }
 */
function scoreToken(t, now = Date.now()) {
  const components = [];
  const flags = [];
  const add = (label, points, max, detail) =>
    components.push({ label, points: +points.toFixed(1), max, detail });

  // 1. Liquidity depth (30) — $1k reserve = 0, $1M+ = full marks (log scale)
  const liqPts = 30 * logScale(t.reserveUsd, 1_000, 1_000_000);
  add('Liquidity depth', liqPts, 30, `Pool reserve $${fmt(t.reserveUsd)}`);
  if ((t.reserveUsd || 0) < 5_000) flags.push({ level: 'red', text: `Only $${fmt(t.reserveUsd)} in the pool — almost any sell moves the price hard.` });
  else if ((t.reserveUsd || 0) < 25_000) flags.push({ level: 'amber', text: `Thin pool ($${fmt(t.reserveUsd)} reserve). Small positions only.` });

  // 2. Valuation vs liquidity (15) — FDV/reserve. >100x means paper value dwarfs exit door.
  const fdv = t.fdvUsd || t.marketCapUsd || 0;
  const ratio = t.reserveUsd > 0 && fdv > 0 ? fdv / t.reserveUsd : null;
  let ratioPts = 7.5; // unknown = neutral, and we say so
  if (ratio !== null) ratioPts = 15 * clamp(1 - (Math.log10(Math.max(ratio, 1)) / 2.5), 0, 1);
  add('FDV vs liquidity', ratioPts, 15, ratio === null ? 'FDV unknown' : `FDV is ${ratio.toFixed(0)}× the pool reserve`);
  if (ratio !== null && ratio > 100) flags.push({ level: 'red', text: `FDV is ${ratio.toFixed(0)}× the liquidity. The headline value cannot exit through this door.` });
  else if (ratio !== null && ratio > 30) flags.push({ level: 'amber', text: `FDV is ${ratio.toFixed(0)}× the liquidity — valuation runs far ahead of exit depth.` });

  // 3. Volume sanity (15) — healthy turnover vs wash/churn. vol/reserve ~0.1–2 good; >10 suspicious.
  const volRatio = t.reserveUsd > 0 && t.volume24hUsd != null ? t.volume24hUsd / t.reserveUsd : null;
  let volPts = 7.5;
  if (volRatio !== null) {
    if (volRatio < 0.01) volPts = 3;
    else if (volRatio <= 2) volPts = 15;
    else if (volRatio <= 10) volPts = 15 - (volRatio - 2) * 1.2;
    else volPts = 2;
  }
  add('Volume sanity', clamp(volPts, 0, 15), 15,
    volRatio === null ? '24h volume unknown' : `24h volume is ${volRatio.toFixed(2)}× reserve`);
  if (volRatio !== null && volRatio > 10) flags.push({ level: 'amber', text: `24h volume is ${volRatio.toFixed(0)}× the reserve — churn/wash pattern, not steady demand.` });
  if (volRatio !== null && volRatio < 0.01) flags.push({ level: 'amber', text: 'Almost no trading in 24h. You may be the exit liquidity problem.' });

  // 4. Pool age (10) — <1h = 0, 30d+ = full
  let agePts = 5, ageH = null;
  if (t.poolCreatedAt) {
    ageH = (now - new Date(t.poolCreatedAt).getTime()) / 3.6e6;
    agePts = 10 * logScale(ageH, 1, 24 * 30);
    if (ageH < 24) flags.push({ level: 'amber', text: `Pool is only ${ageH < 1 ? Math.round(ageH * 60) + ' minutes' : ageH.toFixed(1) + ' hours'} old. Most new pools die in week one.` });
  }
  add('Pool age', agePts, 10, ageH === null ? 'Pool age unknown' : `Pool age ${ageH < 48 ? ageH.toFixed(1) + 'h' : (ageH / 24).toFixed(1) + 'd'}`);

  // 5. Authorities (15) — live mint/freeze authority = someone can print or freeze you.
  // CoinGecko token-info reports these as "yes"/"no" strings, not addresses/null:
  // "no" is truthy, so it must never be read as a live authority. Unknown
  // (undefined, e.g. board rows) scores neutral half-points, never "renounced".
  const authState = (v) => {
    if (v === undefined) return 'unknown';
    if (v === null || v === false || v === '' ||
        (typeof v === 'string' && ['no', 'false', 'none', 'renounced'].includes(v.trim().toLowerCase()))) return 'absent';
    return 'live';
  };
  const mintState = authState(t.mintAuthority);
  const freezeState = authState(t.freezeAuthority);
  let authPts = (mintState === 'absent' ? 8 : mintState === 'unknown' ? 4 : 0) +
                (freezeState === 'absent' ? 7 : freezeState === 'unknown' ? 3.5 : 0);
  if (mintState === 'live') flags.push({ level: 'red', text: 'Mint authority is still live — supply can be inflated after you buy.' });
  if (freezeState === 'live') flags.push({ level: 'red', text: 'Freeze authority is still live — your tokens can be frozen in your wallet.' });
  add('Mint / freeze authority', authPts, 15,
    mintState === 'live' || freezeState === 'live' ? 'One or more authorities still live'
    : mintState === 'unknown' || freezeState === 'unknown' ? 'Authority status unknown — check the token for the full verdict'
    : 'Both authorities renounced / absent');

  // 6. GT Score (10) — CoinGecko's own token score, passed through
  const gtPts = t.gtScore != null ? 10 * clamp(t.gtScore / 100, 0, 1) : 5;
  add('GT Score (CoinGecko)', gtPts, 10, t.gtScore != null ? `GT Score ${t.gtScore}/100` : 'GT Score unavailable');
  if (t.gtScore != null && t.gtScore < 30) flags.push({ level: 'amber', text: `Low GT Score (${t.gtScore}/100) on CoinGecko's own measure.` });

  // 7. Holder concentration (5)
  let holderPts = 2.5;
  if (t.top10Pct != null) {
    holderPts = 5 * clamp(1 - Math.max(0, t.top10Pct - 20) / 60, 0, 1);
    if (t.top10Pct > 50) flags.push({ level: 'red', text: `Top 10 wallets hold ${t.top10Pct.toFixed(0)}% — one seller can drain the pool.` });
    else if (t.top10Pct > 35) flags.push({ level: 'amber', text: `Top 10 wallets hold ${t.top10Pct.toFixed(0)}%.` });
  }
  add('Holder spread', holderPts, 5,
    t.top10Pct != null ? `Top 10 hold ${t.top10Pct.toFixed(0)}%${t.holders ? ` · ${fmt(t.holders)} holders` : ''}` : 'Holder data unavailable');

  const score = Math.round(components.reduce((s, c) => s + c.points, 0));
  const verdict = score >= 70 ? 'EXITABLE' : score >= 45 ? 'THIN — SIZE CAREFULLY' : 'TRAP RISK';
  return {
    score, verdict, components, flags,
    exits: [10, 50, 250, 1000].map((s) => exitEstimate(s, t.reserveUsd)),
    maxPositionUsd: maxSensiblePosition(t.reserveUsd, 2),
    fdvToLiquidity: ratio === null ? null : +ratio.toFixed(1),
    volumeToLiquidity: volRatio === null ? null : +volRatio.toFixed(2),
    poolAgeHours: ageH === null ? null : +ageH.toFixed(1),
  };
}

function fmt(n) {
  if (n == null || isNaN(n)) return '—';
  if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'k';
  return (+n).toFixed(n < 1 ? 4 : 0);
}

module.exports = { scoreToken, exitEstimate, maxSensiblePosition, fmt };
