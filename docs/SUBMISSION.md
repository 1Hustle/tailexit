# Superteam submission draft — Trading & Financial Markets track
Listing: https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data/
Deadline: 15 Dec 2026 23:59 UTC (16 Dec 00:59 WAT) · Target: submit 14 Dec

**Project name:** TailExit — Can you actually get out?

**One-liner:** Exit-liquidity scoring and position sizing for long-tail Solana tokens.
Every screener scores entry; TailExit scores the door out.

**Pitch (paste-ready):**
In the long tail, retail traders don't lose money entering — they lose it exiting.
A token can show a multi-million FDV and a green chart while its pool holds $3k;
the first real sell is the crash. TailExit checks any Solana token's exit door
before you buy: a transparent 0–100 Exit Score (liquidity depth, FDV vs liquidity,
volume sanity/wash detection, pool age, mint/freeze authority, GT Score, holder
concentration), estimated price impact and proceeds for selling $10–$1,000, the
maximum sensible position that still exits under 2% impact, and a plain-words
verdict — EXITABLE, THIN, or TRAP RISK — with every flag explained. A discovery
board ranks trending and new Solana pools by exit score instead of pump, and a
wallet scan totals the value trapped in tokens you couldn't sell without crashing
your own price. Built for the small trader the long tail actually hurts: position
sizing matched to real liquidity, risk visible before entry, no profit promises.

**How CoinGecko API is used:**
CoinGecko onchain Solana data drives every number: trending/new pools for the
board (`/onchain/networks/solana/trending_pools`, `/new_pools`), token + top pools
for reserve/volume/FDV (`/onchain/networks/solana/tokens/{mint}?include=top_pools`),
GT Score, mint/freeze authority and holder distribution from token info
(`/onchain/networks/solana/tokens/{mint}/info`), and wallet holdings with per-holding
pool liquidity (`/onchain/wallets/{address}/balances?networks=solana`). The Exit Score
and impact model are our computation on top, labelled as such in the UI. Key is
server-side only; responses cached; data attributed as "Data by CoinGecko API".

**How Solana is used:**
All market data is Solana onchain data (Solana DEX pools and mints). On top of that,
the server verifies each mint directly against Solana mainnet JSON-RPC
(getAccountInfo/getTokenSupply, read-only): mint existence, Token vs Token-2022
program, live supply, and an authority cross-check where the chain is ground truth.
Wallet mode scores real Solana wallet holdings. No wallet connection is requested —
a safety tool shouldn't ask for trust before giving value.

**Links to fill at submission:**
- Live app: [deploy URL — see PLAN.md; fallback: repo link]
- GitHub (public): https://github.com/1Hustle/tailexit [confirm after push]
- Demo video (≤3 min): [awaiting his YouTube/X upload link — video ready, 2:21]
- X: @hustleone21

**Pre-submit checklist (from listing rules):**
- [x] Working build, live data in demo (not sample mode) — 2:21 demo built 14 Dec, awaiting his upload link
- [ ] Public GitHub repo, README with setup + .env.example (no real keys — verify!)
- [ ] README "How CoinGecko API is used" + "How Solana is used" sections ✓ (written)
- [x] 2–4 screenshots/GIFs in README (4 live screenshots added 14 Dec)
- [ ] Demo video ≤3 min, viewable by anyone with link
- [ ] CoinGecko attribution visible wherever data is shown ✓ (banner + footer)
- [ ] One project, one track (Trading) ✓
