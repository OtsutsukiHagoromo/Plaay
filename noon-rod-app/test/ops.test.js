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
