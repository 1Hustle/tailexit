// Solana mainnet verification via public JSON-RPC (free, no key, read-only).
// Purpose: prove the mint actually exists on Solana and read its live supply/decimals
// straight from chain — CoinGecko tells us the market, Solana tells us the asset.
// No wallet, no signing, no transaction. Fails soft: if RPC is unreachable the
// CoinGecko verdict still renders, with chain verification marked unavailable.

const RPC = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';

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

module.exports = { verifyMint, isSolanaAddress };
