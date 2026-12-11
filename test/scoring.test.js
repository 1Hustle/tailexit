const { test } = require('node:test');
const assert = require('node:assert');
const { scoreToken, exitEstimate, maxSensiblePosition } = require('../src/scoring');
const { SAMPLE_TOKENS } = require('../src/mock');

test('deep healthy pool scores EXITABLE', () => {
  const r = scoreToken(SAMPLE_TOKENS.find((t) => t.symbol === 'DEEP'));
  assert.ok(r.score >= 70, `score ${r.score}`);
  assert.equal(r.verdict, 'EXITABLE');
});

test('trap token scores TRAP RISK with red flags', () => {
  const r = scoreToken(SAMPLE_TOKENS.find((t) => t.symbol === 'TRAP'));
  assert.ok(r.score < 45, `score ${r.score}`);
  assert.equal(r.verdict, 'TRAP RISK');
  assert.ok(r.flags.some((f) => f.level === 'red' && /Mint authority/.test(f.text)));
  assert.ok(r.flags.some((f) => f.level === 'red' && /Freeze authority/.test(f.text)));
});

test('new launch with live mint authority is flagged despite +212% pump', () => {
  const r = scoreToken(SAMPLE_TOKENS.find((t) => t.symbol === 'NEW'));
  assert.ok(r.flags.some((f) => /Mint authority/.test(f.text)));
  assert.ok(r.score < 70, `pump must not buy a good exit score, got ${r.score}`);
});

test('exit impact grows with size and shrinks with reserve', () => {
  assert.ok(exitEstimate(1000, 10_000).impactPct > exitEstimate(10, 10_000).impactPct);
  assert.ok(exitEstimate(1000, 1_000_000).impactPct < exitEstimate(1000, 10_000).impactPct);
  assert.equal(exitEstimate(50, 0).trapped, true);
});

test('max sensible position respects the 2% impact target', () => {
  const reserve = 100_000;
  const max = maxSensiblePosition(reserve, 2);
  assert.ok(exitEstimate(max, reserve).impactPct <= 2.01);
  assert.ok(exitEstimate(max * 3, reserve).impactPct > 2);
});

test('components sum to the score and max out at 100', () => {
  for (const t of SAMPLE_TOKENS) {
    const r = scoreToken(t);
    assert.equal(r.components.reduce((s, c) => s + c.max, 0), 100);
    assert.ok(Math.abs(r.components.reduce((s, c) => s + c.points, 0) - r.score) <= 1);
  }
});

test('CoinGecko "no" authority strings are renounced, not live', () => {
  // Live token-info returns mint_authority/freeze_authority as "yes"/"no".
  const base = { name: 'X', symbol: 'X', address: 'x', reserveUsd: 500_000, fdvUsd: 2_000_000, volume24hUsd: 100_000, gtScore: 80, top10Pct: 20 };
  const renounced = scoreToken({ ...base, mintAuthority: 'no', freezeAuthority: 'no' });
  assert.ok(!renounced.flags.some((f) => /authority is still live/.test(f.text)));
  const live = scoreToken({ ...base, mintAuthority: 'yes', freezeAuthority: 'no' });
  assert.ok(live.flags.some((f) => /Mint authority is still live/.test(f.text)));
  assert.ok(!live.flags.some((f) => /Freeze authority is still live/.test(f.text)));
  assert.equal(renounced.score - live.score, 8);
});

test('unknown authority scores neutral and says unknown, not renounced', () => {
  const r = scoreToken({ name: 'X', symbol: 'X', address: 'x', reserveUsd: 50_000 });
  const auth = r.components.find((c) => c.label === 'Mint / freeze authority');
  assert.equal(auth.points, 7.5);
  assert.match(auth.detail, /unknown/i);
});

test('unknown fields score neutral, never invented', () => {
  const r = scoreToken({ name: 'X', symbol: 'X', address: 'x', reserveUsd: 50_000 });
  assert.ok(r.score > 0 && r.score < 100);
  assert.ok(r.components.some((c) => /unknown|unavailable/i.test(c.detail)));
});
