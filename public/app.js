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
    const data = await getJson('/api/check?mint=' + encodeURIComponent(mint || ''));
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
    const { rows, mode } = await getJson('/api/discovery?kind=' + kind);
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
  const out = $('#wallet-out');
  out.innerHTML = '<p class="hint">Scanning holdings…</p>';
  try {
    const data = await getJson('/api/wallet?address=' + encodeURIComponent($('#wallet').value.trim()));
    out.innerHTML = `
      ${data.note ? `<p class="hint">${esc(data.note)}</p>` : ''}
      ${data.trappedUsd != null ? `<div class="flag ${data.trappedUsd > 0 ? 'red' : 'amber'}">Trapped value (score &lt; 45): <b>${usd(data.trappedUsd)}</b></div>` : ''}
      <table><tr><th>Holding</th><th>Value</th><th>Exit score</th><th>Verdict</th></tr>
      ${data.holdings.map((h) => `<tr><td><b>${esc(h.token.symbol)}</b> <span class="meta">${esc(h.token.name)}</span></td>
        <td>${h.unvalued ? '<span class="pill bad">UNVALUED — look-alike risk</span>' : usd(h.valueUsd)}</td>
        <td>${h.result ? h.result.score + '/100' : '—'}</td>
        <td>${h.result ? `<span class="pill ${pillClass(h.result.score)}">${esc(h.result.verdict)}</span>` : 'No pool data'}</td></tr>`).join('')}
      </table>`;
  } catch (e) {
    out.innerHTML = `<div class="error">${esc(e.message)}</div>`;
  }
}

(async () => {
  const { mode } = await getJson('/api/status');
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
