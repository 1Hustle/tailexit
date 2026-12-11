// TailExit server — zero dependencies. Run: node server.js  (PORT env optional)
// The CoinGecko key lives ONLY here (server-side .env), never in browser code.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
try { process.loadEnvFile(path.join(__dirname, '.env')); } catch { /* no .env yet — sample mode */ }

const cg = require('./src/coingecko');
const { SAMPLE_TOKENS } = require('./src/mock');
const { scoreToken } = require('./src/scoring');
const { verifyMint, isSolanaAddress } = require('./src/solana');

const PORT = process.env.PORT || 4173;
const PUBLIC = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png' };

const sendJson = (res, code, obj) => {
  res.writeHead(code, { 'content-type': 'application/json' });
  res.end(JSON.stringify(obj));
};

async function handleApi(req, res, url) {
  const mode = cg.MODE; // 'live-pro' | 'live-demo' | 'sample'

  if (url.pathname === '/api/status') {
    return sendJson(res, 200, { mode, sample: mode === 'sample' });
  }

  // Discovery board: trending/new Solana pools ranked by EXIT score, not by pump.
  if (url.pathname === '/api/discovery') {
    const kind = url.searchParams.get('kind') === 'new' ? 'new' : 'trending';
    const tokens = mode === 'sample' ? SAMPLE_TOKENS : await cg.discovery(kind);
    const rows = tokens
      .map((t) => ({ token: t, result: scoreToken(t) }))
      .sort((a, b) => b.result.score - a.result.score);
    return sendJson(res, 200, { mode, kind, rows });
  }

  // Single-token exit check.
  if (url.pathname === '/api/check') {
    const mint = (url.searchParams.get('mint') || '').trim();
    if (mode === 'sample') {
      const t = SAMPLE_TOKENS.find((s) => s.address === mint) || SAMPLE_TOKENS[0];
      return sendJson(res, 200, {
        mode, token: t, result: scoreToken(t),
        chain: { verified: false, reason: 'Sample mode — fictional token, no chain check.' },
        samples: SAMPLE_TOKENS.map((s) => ({ name: s.name, symbol: s.symbol, address: s.address })),
      });
    }
    if (!isSolanaAddress(mint)) return sendJson(res, 400, { error: 'Paste a valid Solana mint address (32–44 base58 characters).' });
    const [token, chain] = await Promise.all([cg.tokenCheck(mint), verifyMint(mint)]);
    // Chain is ground truth for authorities if CoinGecko info was silent.
    if (chain.verified) {
      if (token.mintAuthority === undefined) token.mintAuthority = chain.mintAuthorityOnChain;
      if (token.freezeAuthority === undefined) token.freezeAuthority = chain.freezeAuthorityOnChain;
    }
    return sendJson(res, 200, { mode, token, result: scoreToken(token), chain });
  }

  // Wallet trapped-value check (Analyst endpoint; live mode only).
  if (url.pathname === '/api/wallet') {
    const wallet = (url.searchParams.get('address') || '').trim();
    if (mode === 'sample') {
      return sendJson(res, 200, {
        mode, sample: true,
        note: 'Sample mode: wallet check activates with the CoinGecko Analyst key.',
        holdings: SAMPLE_TOKENS.slice(0, 3).map((t, i) => ({
          token: t, valueUsd: [420, 180, 95][i], result: scoreToken(t),
        })),
      });
    }
    if (!isSolanaAddress(wallet)) return sendJson(res, 400, { error: 'Paste a valid Solana wallet address.' });
    const balances = await cg.walletBalances(wallet);
    const holdings = balances
      .filter((b) => b.valueUsd == null || b.valueUsd > 0.5)
      .slice(0, 12)
      .map((b) => ({
        token: b, valueUsd: b.valueUsd,
        result: b.reserveUsd ? scoreToken({ ...b, volume24hUsd: null }) : null,
        unvalued: b.valueUsd == null,
      }));
    const trappedUsd = holdings
      .filter((h) => h.result && h.result.score < 45)
      .reduce((s, h) => s + (h.valueUsd || 0), 0);
    return sendJson(res, 200, { mode, holdings, trappedUsd: +trappedUsd.toFixed(2) });
  }

  return sendJson(res, 404, { error: 'Not found' });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  try {
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const full = path.join(PUBLIC, path.normalize(file));
    if (!full.startsWith(PUBLIC) || !fs.existsSync(full)) {
      res.writeHead(404); return res.end('Not found');
    }
    res.writeHead(200, { 'content-type': MIME[path.extname(full)] || 'application/octet-stream' });
    fs.createReadStream(full).pipe(res);
  } catch (e) {
    sendJson(res, 502, { error: e.message });
  }
});

server.listen(PORT, () => {
  console.log(`TailExit running at http://localhost:${PORT}  (data mode: ${cg.MODE})`);
  if (cg.MODE === 'sample') console.log('No COINGECKO_API_KEY set — SAMPLE DATA mode. See .env.example.');
});
