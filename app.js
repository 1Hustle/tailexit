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


// Solana mainnet verification via public JSON-RPC (free, no key, read-only).
// Purpose: prove the mint actually exists on Solana and read its live supply/decimals
// straight from chain — CoinGecko tells us the market, Solana tells us the asset.
// No wallet, no signing, no transaction. Fails soft: if RPC is unreachable the
// CoinGecko verdict still renders, with chain verification marked unavailable.

const RPC = 'https://api.mainnet-beta.solana.com';

async function rpc(method, params) {
  const res = await fetch(RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error(`Solana RPC ${res.status}`);
  const json = await res.json();
  if (json.error) throw new Error(json.error.message || 'Solana RPC error');
  return json.result;
}

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const isSolanaAddress = (s) => typeof s === 'string' && BASE58.test(s.trim());

async function verifyMint(mint) {
  if (!isSolanaAddress(mint)) return { verified: false, reason: 'Not a valid Solana address format.' };
  try {
    const [account, supply] = await Promise.allSettled([
      rpc('getAccountInfo', [mint, { encoding: 'jsonParsed' }]),
      rpc('getTokenSupply', [mint]),
    ]);
    if (account.status === 'rejected') {
      return { verified: false, reason: `Chain check unavailable (${account.reason?.message || 'RPC error'}).` };
    }
    const acc = account.value?.value;
    if (!acc) return { verified: false, reason: 'Mint account not found on Solana mainnet.' };
    const sup = supply.status === 'fulfilled' ? supply.value?.value : null;
    return {
      verified: true,
      ownerProgram: acc.owner, // Token program vs Token-2022 matters for freeze/transfer hooks
      isToken2022: acc.owner === 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
      decimals: sup?.decimals ?? acc.data?.parsed?.info?.decimals ?? null,
      supply: sup?.uiAmountString ?? null,
      mintAuthorityOnChain: acc.data?.parsed?.info?.mintAuthority ?? null,
      freezeAuthorityOnChain: acc.data?.parsed?.info?.freezeAuthority ?? null,
    };
  } catch (e) {
    return { verified: false, reason: `Chain check unavailable (${e.message}).` };
  }
}




// Static live build: CoinGecko's public GeckoTerminal API (same onchain
// Solana data, no key in the browser) + Solana mainnet RPC verification.
// The full server version in the repo uses the hackathon Analyst key
// server-side and adds the wallet trapped-value scan.
const GT = 'https://api.geckoterminal.com/api/v2';
async function gt(path){ const r=await fetch(GT+path,{headers:{accept:'application/json'}}); if(!r.ok) throw new Error('CoinGecko/GeckoTerminal '+r.status); return r.json(); }
async function discovery(kind){
  const json=await gt('/networks/solana/'+(kind==='new'?'new_pools':'trending_pools')+'?include=base_token&page=1');
  const pools=(json.data||[]).map(p=>normalizePool(p,json.included||[]));
  const byMint=new Map();
  for(const p of pools){ if(!p.address) continue; const prev=byMint.get(p.address); if(!prev||(p.reserveUsd||0)>(prev.reserveUsd||0)) byMint.set(p.address,p); }
  return [...byMint.values()];
}
async function tokenCheck(mint){
  const [tokenJson,infoJson]=await Promise.allSettled([gt('/networks/solana/tokens/'+mint+'?include=top_pools'),gt('/networks/solana/tokens/'+mint+'/info')]);
  if(tokenJson.status==='rejected'&&infoJson.status==='rejected') throw new Error('Token not found on Solana via CoinGecko. Check the mint address.');
  let token={name:'Unknown',symbol:'?',address:mint,priceUsd:null,reserveUsd:null,volume24hUsd:null,fdvUsd:null,marketCapUsd:null,poolCreatedAt:null,priceChange24h:null,gtScore:null,holders:null,top10Pct:null};
  if(tokenJson.status==='fulfilled'){
    const pools=(tokenJson.value.included||[]).filter(i=>i.type==='pool');
    if(pools.length){ const deepest=pools.sort((x,y)=>(num(y.attributes?.reserve_in_usd)||0)-(num(x.attributes?.reserve_in_usd)||0))[0];
      const baseId=deepest.relationships?.base_token?.data?.id||('solana_'+mint);
      token={...token,...normalizePool(deepest,[{id:baseId,attributes:tokenJson.value.data?.attributes||{}}]),address:mint}; }
    const ta=tokenJson.value.data?.attributes||{};
    token.name=ta.name||token.name; token.symbol=ta.symbol||token.symbol;
    token.priceUsd=num(ta.price_usd)??token.priceUsd; token.fdvUsd=num(ta.fdv_usd)??token.fdvUsd;
    token.marketCapUsd=num(ta.market_cap_usd)??token.marketCapUsd; token.volume24hUsd=num(ta.volume_usd?.h24)??token.volume24hUsd;
  }
  if(infoJson.status==='fulfilled') applyTokenInfo(token,infoJson.value);
  return token;
}
async function apiCheck(mint){
  if(!isSolanaAddress(mint)) throw new Error('Paste a valid Solana mint address (32–44 base58 characters).');
  const [token,chain]=await Promise.all([tokenCheck(mint),verifyMint(mint)]);
  if(chain.verified){ if(token.mintAuthority===undefined) token.mintAuthority=chain.mintAuthorityOnChain; if(token.freezeAuthority===undefined) token.freezeAuthority=chain.freezeAuthorityOnChain; }
  return {mode:'live',token,result:scoreToken(token),chain};
}
async function apiDiscovery(kind){
  const tokens=await discovery(kind);
  return {mode:'live',kind,rows:tokens.map(t=>({token:t,result:scoreToken(t)})).sort((a,b)=>b.result.score-a.result.score)};
}

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const usd = (n) => n == null || isNaN(n) ? '—'
  : n >= 1e9 ? '$' + (n / 1e9).toFixed(2) + 'B'
  : n >= 1e6 ? '$' + (n / 1e6).toFixed(2) + 'M'
  : n >= 1e3 ? '$' + (n / 1e3).toFixed(1) + 'k'
  : '$' + Number(n).toFixed(n < 1 ? 4 : 2);
const pillClass = (score) => score >= 70 ? 'good' : score >= 45 ? 'mid' : 'bad';

async function getJson(path) {
  const r = await fetch(path);
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`);
  return j;
}

function renderCheck({ token: t, result: r, chain, mode }) {
  const sample = mode === 'sample';
  const shareText =
    `🚪 TailExit check: $${t.symbol} scores ${r.score}/100 — ${r.verdict}. ` +
    `Pool reserve ${usd(t.reserveUsd)}, max sensible position ~${usd(r.maxPositionUsd)} (≤2% exit impact). ` +
    `Selling $250 ≈ ${r.exits[2].impactPct}% impact. Data by CoinGecko API.`;
  return `
  <div class="verdict">
    <div class="score">${r.score}<span style="font-size:20px;color:var(--muted)">/100</span></div>
    <div>
      <span class="pill ${pillClass(r.score)}">${esc(r.verdict)}</span>
      <div class="meta" style="margin-top:8px">
        <b>${esc(t.name)} (${esc(t.symbol)})</b> · ${usd(t.priceUsd)}
        ${t.priceChange24h != null ? `· 24h ${t.priceChange24h >= 0 ? '+' : ''}${Number(t.priceChange24h).toFixed(1)}%` : ''}
        <br><span style="font-family:monospace;font-size:12px">${esc(t.address)}</span>
        <br>${sample ? '⚠️ SAMPLE token — fictional data for demo of the scoring engine.'
          : chain?.verified
            ? `✅ Mint verified on Solana mainnet${chain.isToken2022 ? ' (Token-2022 program)' : ''}${chain.supply ? ` · supply ${esc(chain.supply)}` : ''}`
            : `Chain check: ${esc(chain?.reason || 'unavailable')}`}
      </div>
    </div>
  </div>
  <div class="grid">
    <div class="stat"><div class="k">Pool reserve</div><div class="v">${usd(t.reserveUsd)}</div></div>
    <div class="stat"><div class="k">Max sensible position</div><div class="v">${usd(r.maxPositionUsd)}</div></div>
    <div class="stat"><div class="k">FDV / liquidity</div><div class="v">${r.fdvToLiquidity ?? '—'}×</div></div>
    <div class="stat"><div class="k">24h volume</div><div class="v">${usd(t.volume24hUsd)}</div></div>
  </div>
  ${r.flags.map((f) => `<div class="flag ${f.level}">${f.level === 'red' ? '🔴' : '🟠'} ${esc(f.text)}</div>`).join('')}
  <h3>What selling actually costs you (estimated)</h3>
  <table><tr><th>You sell</th><th>Price impact</th><th>You roughly receive</th><th></th></tr>
  ${r.exits.map((e) => `<tr><td>${usd(e.sellUsd)}</td><td>${e.impactPct}%</td><td>${usd(e.proceedsUsd)}</td>
    <td>${e.trapped ? '<span class="pill bad">TRAPPED</span>' : e.impactPct > 5 ? '<span class="pill mid">PAINFUL</span>' : '<span class="pill good">FINE</span>'}</td></tr>`).join('')}
  </table>
  <h3>Score breakdown — every point accounted for</h3>
  <table><tr><th>Component</th><th></th><th>Points</th><th>Why</th></tr>
  ${r.components.map((c) => `<tr><td>${esc(c.label)}</td>
    <td><div class="bar"><i style="width:${(c.points / c.max) * 100}%"></i></div></td>
    <td>${c.points}/${c.max}</td><td class="meta">${esc(c.detail)}</td></tr>`).join('')}
  </table>
  <button class="share" onclick="navigator.clipboard.writeText(${JSON.stringify(shareText)});this.textContent='Copied ✓ — paste it anywhere'">Copy shareable verdict</button>`;
}

async function check(mint) {
  const out = $('#check-out');
  out.innerHTML = '<p class="hint">Checking the exit door…</p>';
  try {
    const data = await apiCheck(mint || '');
    out.innerHTML = renderCheck(data);
    if (data.samples) {
      $('#samples').innerHTML = '<span class="hint" style="align-self:center">Try a sample:</span>' +
        data.samples.map((s) => `<button data-mint="${esc(s.address)}">${esc(s.symbol)} — ${esc(s.name.replace('Sample ', ''))}</button>`).join('');
      document.querySelectorAll('#samples button').forEach((b) =>
        b.addEventListener('click', () => { $('#mint').value = b.dataset.mint; check(b.dataset.mint); }));
    }
  } catch (e) {
    out.innerHTML = `<div class="error">${esc(e.message)}</div>`;
  }
}

async function board(kind) {
  const out = $('#board-out');
  out.innerHTML = 'Loading…';
  try {
    const { rows, mode } = await apiDiscovery(kind);
    out.innerHTML = `<table><tr><th>Token</th><th>Exit score</th><th>Verdict</th><th>Reserve</th><th>24h</th><th>Max position</th></tr>
    ${rows.map(({ token: t, result: r }) => `<tr class="clickable" data-mint="${esc(t.address)}">
      <td><b>${esc(t.symbol)}</b><br><span class="meta">${esc(t.name)}</span></td>
      <td><b>${r.score}</b>/100</td>
      <td><span class="pill ${pillClass(r.score)}">${esc(r.verdict)}</span></td>
      <td>${usd(t.reserveUsd)}</td>
      <td>${t.priceChange24h != null ? (t.priceChange24h >= 0 ? '+' : '') + Number(t.priceChange24h).toFixed(1) + '%' : '—'}</td>
      <td>${usd(r.maxPositionUsd)}</td></tr>`).join('')}
    </table>${mode === 'sample' ? '<p class="hint">Sample board — live Solana trending/new pools appear here once the CoinGecko key is set.</p>' : ''}`;
    out.querySelectorAll('tr.clickable').forEach((tr) =>
      tr.addEventListener('click', () => { $('#mint').value = tr.dataset.mint; check(tr.dataset.mint); window.scrollTo({ top: 0, behavior: 'smooth' }); }));
  } catch (e) {
    out.innerHTML = `<div class="error">${esc(e.message)}</div>`;
  }
}

async function wallet() {
  $('#wallet-out').innerHTML = '<p class="hint">Wallet trapped-value scan runs in the full server version (CoinGecko Analyst wallet endpoint, key server-side) — see the GitHub repo to run it. Token check + board above are fully live here.</p>';
}

(async () => {
  const mode = 'live';
  const banner = $('#mode-banner');
  banner.classList.remove('hidden');
  if (mode === 'sample') {
    banner.textContent = '⚠️ SAMPLE DATA MODE — fictional tokens so you can see the scoring engine. Set COINGECKO_API_KEY in .env for live Solana data.';
  } else {
    banner.classList.add('live');
    banner.textContent = '🟢 LIVE — Data by CoinGecko API (Solana onchain).';
  }
  // Deep link: ?mint=<address> preloads that token's check (demo/recording
  // links, shareable verdicts); ?board=new opens the new-pools board.
  const params = new URLSearchParams(location.search);
  const mint = (params.get('mint') || '').trim();
  if (mint) { $('#mint').value = mint; check(mint); }
  else if (mode === 'sample') check('');
  else $('#check-out').innerHTML = '<p class="hint">Paste a mint above, or tap any row on the board below to check its exit door.</p>';
  const kind = params.get('board') === 'new' ? 'new' : 'trending';
  document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x.dataset.kind === kind));
  board(kind);
})();

$('#check-btn').addEventListener('click', () => check($('#mint').value.trim()));
$('#mint').addEventListener('keydown', (e) => { if (e.key === 'Enter') check($('#mint').value.trim()); });
$('#wallet-btn').addEventListener('click', wallet);
document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach((x) => x.classList.remove('active'));
  b.classList.add('active');
  board(b.dataset.kind);
}));
