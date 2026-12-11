# TailExit — architecture & design decisions

## The insight
Long-tail Solana tokens fail retail users at the exit, not the entry. A token can show
+$40k FDV and a green chart while its pool holds $2.8k — the first real sell *is* the crash.
Existing screeners (including the Builder Kit's trading recipe) score entry signals:
momentum, buy/watch/avoid. TailExit inverts it: score the door out, size the position to it.

Track fit: **Trading & Financial Markets** — FAQ: "a tool for trading or managing money"
→ Trading. Track lens: "are the numbers right, and is the risk handled?" — every score
component shows its points, max, and the raw input; impact model assumptions are printed
in the UI; unknown fields score neutral and say "unknown" instead of inventing values.

## Scoring model (100 pts, src/scoring.js)
| Component | Max | Input (CoinGecko field) | Logic |
|---|---|---|---|
| Liquidity depth | 30 | pool `reserve_in_usd` | log scale $1k→0, $1M→full |
| FDV vs liquidity | 15 | `fdv_usd` / reserve | ratio >100× ≈ 0; paper value vs exit door |
| Volume sanity | 15 | `volume_usd.h24` / reserve | 0.01–2× healthy; >10× = churn/wash flag |
| Pool age | 10 | `pool_created_at` | log scale 1h→0, 30d→full |
| Mint/freeze authority | 15 | token info (+ chain cross-check) | live mint −8, live freeze −7, red flags |
| GT Score | 10 | `gt_score` | passed through /10 |
| Holder spread | 5 | top-10 distribution % | >50% red flag |

Verdicts: ≥70 EXITABLE · 45–69 THIN — SIZE CAREFULLY · <45 TRAP RISK.
A +212% pump cannot buy a good score (unit-tested): price change is displayed, never scored.

## Exit impact model
Constant-product approximation: quote reserve ≈ `reserve_in_usd / 2`;
impact% ≈ S/(quote+S); proceeds ≈ S·(1−impact/2).
Max sensible position = largest S with impact ≤2% = 0.02·quote/0.98.
Stated in UI as an estimate, not a quote. Honest limits: concentrated-liquidity pools
(Orca Whirlpools, Raydium CLMM) deviate from constant-product; multi-pool routing would
improve exits. Roadmap note, not hidden.

## Data modes (honesty by construction)
1. `live-pro` — hackathon Analyst key, pro-api.coingecko.com. The submission mode.
2. `live-demo` — free Demo key, api.coingecko.com. Fallback if Analyst claim slips.
3. `sample` — no key: fictional tokens (src/mock.js), permanent SAMPLE banner, chain
   check disabled with explanation. Exists so judges can run the repo with zero setup
   and so development isn't blocked on the key. **Demo video must be recorded in live mode.**

## Solana integration depth
- CoinGecko onchain Solana data is the core (pools, reserves, security, wallet balances).
- Plus direct Solana mainnet RPC (public, read-only): mint existence, Token vs Token-2022
  program, supply/decimals, authority cross-check. Verified working 11 Dec against
  wrapped SOL mint. Fails soft with a stated reason.
- Deliberately no wallet-connect/signing: the user is checking *before* buying; asking
  them to connect a wallet to a safety tool is the wrong trust ask. Paste-an-address only.

## Risks / unknowns to verify once the key lands (12–13 Dec)
- Exact Token Info field names for authorities/holders on the Analyst plan
  (parser is defensive: multiple shapes, missing = unknown, chain fills authority gaps).
- Wallet balances response shape + `pool_liquidity` field name (parser tolerant).
- Rate limits under demo reloads → in-memory cache 60–120s already in place.
- Trending/new pools payload size → dedupe by mint, deepest pool wins (done).
