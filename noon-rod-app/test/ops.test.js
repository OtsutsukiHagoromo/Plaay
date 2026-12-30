import test from 'node:test';
import assert from 'node:assert/strict';
import { handleOps, createPlaaynowRedirect, PLAAYNOW_TARGET } from '../lib/ops.js';

const fakeShopify = (existing = []) => {
  const calls = [];
  return {
    calls,
    async graphql(q, v) {
      calls.push(q);
      if (q.includes('urlRedirects')) return { urlRedirects: { nodes: existing } };
      if (q.includes('urlRedirectCreate')) { existing.push({ id: 'gid://1', ...v.r }); return { urlRedirectCreate: { urlRedirect: { id: 'gid://1', ...v.r }, userErrors: [] } }; }
      throw new Error('unexpected ' + q);
    },
  };
};

test('ops is hidden without the right key', async () => {
  const d = { shopify: fakeShopify() };
  assert.equal((await handleOps(new Request('https://x/api/ops?op=status'), d, {})).status, 404);
  assert.equal((await handleOps(new Request('https://x/api/ops?key=nope&op=status'), d, { OPS_KEY: 'secret' })).status, 404);
});

test('creates /plaaynow once and never changes an existing one', async () => {
  const s = fakeShopify();
  const r = await createPlaaynowRedirect(s);
  assert.equal(r.created, true);
  assert.equal(r.redirect.target, PLAAYNOW_TARGET);
  const again = await createPlaaynowRedirect(s);
  assert.equal(again.created, false);
  assert.equal(s.calls.filter((q) => q.includes('urlRedirectCreate')).length, 1);
});

test('takes Build Your Own Mix off Google and Meta only', async () => {
  const { unpublishByobFromAds } = await import('../lib/ops.js');
  let pubs = [['g', 'Google & YouTube', true], ['f', 'Facebook & Instagram', true], ['o', 'Online Store', true], ['s', 'Shop', true]];
  const unpub = [];
  const shopify = { async graphql(q, v) {
    if (q.includes('publications(first')) return { publications: { nodes: pubs.map(([id, name]) => ({ id, name })) } };
    if (q.includes('productByIdentifier')) { const o = { id: 'P', title: 'Build Your Own Mix' }; pubs.forEach(([, , on], i) => { o[`c${i}`] = on; }); return { productByIdentifier: o }; }
    if (q.includes('publishableUnpublish')) { unpub.push(...v.in.map((x) => x.publicationId)); pubs = pubs.map(([id, n, on]) => [id, n, on && !unpub.includes(id)]); return { publishableUnpublish: { userErrors: [] } }; }
    throw new Error(q);
  } };
  const r = await unpublishByobFromAds(shopify);
  assert.deepEqual(r.changed, ['Google & YouTube', 'Facebook & Instagram']);
  assert.deepEqual(r.after.channels.filter((c) => c.published).map((c) => c.name), ['Online Store', 'Shop']);
});

test('timed Express pause: only a future time within 31 days', async () => {
  const { pauseExpressUntil } = await import('../lib/ops.js');
  const set = [];
  const d = { cfg: { express: { paused: false, checkout: 'on', holidays: [] } }, shopify: { async graphql(q, v) {
    if (q.includes('shop { id }')) return { shop: { id: 'S' } };
    if (q.includes('metafieldsSet')) { set.push(...v.m.map((m) => [m.key, m.value])); return { metafieldsSet: { userErrors: [] } }; }
    if (q.includes('pausedUntil')) { const pu = set.filter(([k]) => k === 'paused_until').pop(); return { shop: { paused: { value: 'false' }, checkout: { value: 'on' }, holidays: null, pausedUntil: pu ? { value: pu[1] } : null } }; }
    throw new Error(q);
  } } };
  const now = Date.parse('2026-12-30T08:00:00Z');
  assert.ok((await pauseExpressUntil(d, '2026-12-29T00:00:00Z', now)).error);
  assert.ok((await pauseExpressUntil(d, '2027-03-01T00:00:00Z', now)).error);
  await pauseExpressUntil(d, '2027-01-02T00:00:00+04:00', now);
  assert.deepEqual(set.slice(-2), [['paused', 'false'], ['paused_until', '2027-01-01T20:00:00.000Z']]);
});
