# 🚪 TailExit — Can you actually get out?

**Long Tail hackathon (CoinGecko API × Superteam) · Trading & Financial Markets track**

**▶ Live demo: https://1hustle.github.io/tailexit/** — runs in your browser on CoinGecko's public GeckoTerminal API, no key needed. Demo video: https://youtu.be/axzyzQVjsRo

Every screener in crypto asks *"will it pump?"* In the long tail — 51M+ onchain tokens,
most with a few thousand dollars of liquidity — that is the wrong question. The right
question is: **can you actually get out, and at what cost?**

TailExit scores any Solana token's **exit door** before you buy:

- **Exit Score (0–100)** with a fully transparent breakdown — liquidity depth, FDV vs
  liquidity, volume sanity (wash/churn detection), pool age, mint/freeze authority,
  CoinGecko GT Score, holder concentration.
- **What selling actually costs**: estimated price impact and proceeds for selling
  $10 / $50 / $250 / $1,000 into the deepest pool, plus the **maximum sensible position**
  (largest buy whose exit impact stays ≤ 2%).
- **Verdict in plain words**: `EXITABLE` · `THIN — SIZE CAREFULLY` · `TRAP RISK`, with
  red/amber flags explaining exactly why.
- **Long-tail board**: trending and new Solana pools ranked by exit score, *not* by pump —
  the +212% token with a live mint authority sinks; the quiet survivor rises.
- **Wallet trapped-value check**: paste any Solana wallet; every holding gets scored and
  the value sitting in trap-risk (or unvaluable look-alike) tokens is totalled.
- **Shareable verdict**: one click copies a post-ready summary with attribution.

> Exit Score and impact estimates are TailExit's own computation, not CoinGecko fields,
> and not financial advice. Impact model: constant-product pool, quote-side reserve ≈
> pool reserve ÷ 2. It is an estimate, not a swap quote — assumptions are stated in the UI.

## Screenshots

Captured from the live app on 14 Dec 2026 (green "LIVE — Data by CoinGecko API" banner
visible; no API key shown anywhere).

![TailExit home, live CoinGecko data](screenshots/01-home-live.png)

![Thin-pool verdict: Justice for punch, 63/100, $91 max sensible position](screenshots/02-thin-verdict.png)

![Exitable verdict: Catecoin, 91/100](screenshots/03-exitable-verdict.png)

![Long-tail board ranked by exit score](screenshots/04-board.png)

## Run it (judges: 30 seconds, zero dependencies)

Requires Node ≥ 20. No `npm install` — there are no dependencies.

```bash
cp .env.example .env   # add your CoinGecko key (see below), or skip for sample mode
node server.js         # http://localhost:4173
npm test               # scoring-engine unit tests
```

**Sample mode:** with no key configured, the app runs on clearly fictional sample tokens
with a permanent "SAMPLE DATA" banner, so the scoring engine can be inspected offline.
Sample data is never presented as real market data. Set a key and the same code paths
serve live Solana data — the banner flips to "LIVE — Data by CoinGecko API".

## How CoinGecko API is used

CoinGecko data is the product's core input; every number on screen traces to an endpoint:

| Feature | Endpoint |
|---|---|
| Trending / new Solana pools board | `GET /onchain/networks/solana/trending_pools`, `/new_pools` (`include=base_token`) |
| Token market data + deepest pool | `GET /onchain/networks/solana/tokens/{mint}?include=top_pools` |
| GT Score, mint/freeze authority, holders | `GET /onchain/networks/solana/tokens/{mint}/info` |
| Wallet holdings + pool liquidity per holding | `GET /onchain/wallets/{address}/balances?networks=solana` (Analyst) |

Auth: hackathon Analyst key against `https://pro-api.coingecko.com/api/v3`
(`x-cg-pro-api-key`), or a free Demo key against `api.coingecko.com`
(`x-cg-demo-api-key`). The key is read server-side from `.env` only and never reaches
the browser. Responses are cached in-memory (60–120s) to respect rate limits.
All displayed market data is attributed: **Data by CoinGecko API**.

## How Solana is used

- All market data is Solana onchain data (`networks/solana`): Solana DEX pools, reserves,
  volume, and token security fields for Solana mints.
- **On-chain mint verification**: the server queries Solana mainnet JSON-RPC
  (`getAccountInfo`, `getTokenSupply` — read-only, no wallet/signing) to prove the mint
  exists on Solana, identify Token vs Token-2022 program, read live supply/decimals, and
  cross-check mint/freeze authority against the chain itself (chain wins if they differ).
- Wallet mode scores real Solana wallet holdings by their exit doors.

## Architecture

```
server.js          zero-dep HTTP server; API routes; key stays server-side
src/coingecko.js   CoinGecko client (pro/demo/sample modes), JSON:API normalizers, cache
src/scoring.js     Exit Score engine — pure functions, unit-tested, weights in the open
src/solana.js      Solana mainnet RPC mint verification (fails soft)
src/mock.js        fictional sample tokens, used ONLY with no key, banner-labelled
public/            vanilla HTML/CSS/JS frontend (no build step)
test/              node:test suite for the scoring engine
docs/              architecture notes, demo script, submission draft, build plan
```

Built during the Long Tail hackathon (from 11 Dec 2026). New project, not a reskin of a
Builder Kit recipe: the recipes screen for *entry* signals; TailExit is built entirely
around *exit* liquidity and position sizing.
