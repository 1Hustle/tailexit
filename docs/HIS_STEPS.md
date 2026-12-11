# Thunter's exact steps — Long Tail / TailExit

## ✅ STEP 1 — DONE 11 Dec: CoinGecko Analyst key claimed, wired into the app server `.env`, and verified live
(Trending/new pools, token check, and wallet balances all confirmed serving real Solana
data on 11 Dec 2026. Key lives only in `.env`, gitignored, never committed.)

1. Open https://superteam.fun/earn/hackathon/long-tail on your phone, sign in to Superteam Earn (your profile is already live).
2. Tap the "claim it here" / access-form link (direct: https://tally.so/r/4arjxO).
3. Fill the form — it asks for your Superteam Earn profile and email. Use **hustleone21@gmail.com**.
4. CoinGecko emails you an API key with Analyst plan access (500k calls, 500 RPM), free until 31 Dec. No card, no payment.
5. **Send Flint the key privately in chat** (never post it publicly, never put it in GitHub — a leaked key = disqualified). Flint puts it in the server `.env` only.
   - If the email hasn't arrived within a few hours, tell Flint — fallback is a free CoinGecko Demo key from coingecko.com (Flint will walk you through it), but Analyst unlocks the wallet endpoint, so claim first.

## STEP 2 — GitHub repo (13 Dec, ~5 minutes, your tap)
Flint prepares everything locally. You:
1. On github.com (account **1Hustle**), create a **public** repo named `tailexit` (no README/.gitignore — Flint's files include them).
2. Tell Flint it's created. Flint pushes (or gives you the exact push commands if credentials need your tap).
3. Check no `.env` file is in the repo — Flint verifies this before/after push.

## STEP 3 — Demo video ≤3 minutes (14 Dec, phone screen-record is fine)
Script is in `docs/DEMO_SCRIPT.md` — read it once, then record in one take; it does not need to be polished, it needs to be clear and show **live data** (green LIVE banner visible).
1. Screen-record your phone browser with the live app open (Flint gives you the link), narrate the script in your own voice.
2. Upload to YouTube (unlisted is fine if "anyone with the link" can view) or X. Copy the link.
3. Send Flint the link.

## STEP 4 — Submit on Superteam (14–15 Dec, before 15 Dec 23:59 UTC = 16 Dec 00:59 WAT)
Submit through the **Trading & Financial Markets** track listing:
https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data/
Fields (draft text ready in `docs/SUBMISSION.md` — Flint fills, you review + tap submit):
- Project name: TailExit
- Live app/demo link (or repo link)
- Public GitHub repo link
- Demo video link (≤3 min)
- Pitch: what it does, how CoinGecko API is used, how Solana is used
- Your X handle: @hustleone21
Aim to submit **14 Dec**, not deadline night. Results 22 Dec.

## What you do NOT need to do
- No payment, no card, no wallet funding, no trading. Paper/analysis only.
- No new accounts beyond the Tally form (uses your existing Superteam profile + email).
- Don't share the API key with anyone except Flint in this chat.
