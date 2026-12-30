// One-off store operations for the PlaayNow packaging QR, behind a secret key (OPS_KEY).
// The /api/ops route is removed between uses: add api/ops.js (GET -> handleOps) back, with a fresh OPS_KEY, to use it again.
// The QR printed on the boxes opens https://shopplaay.com/plaaynow. That path is a Shopify URL
// redirect, so only its target ever changes. This module can read redirects and discounts, and
// create the /plaaynow redirect if it doesn't exist yet. It never edits or deletes anything.
import crypto from 'node:crypto';
import { listAutomaticDiscounts } from './promos.js';
import { forgetSettings, liveSettings, setSetting } from './express-admin.js';

export const PLAAYNOW_PATH = '/plaaynow';
export const PLAAYNOW_TARGET = '/?utm_source=packaging&utm_medium=qr&utm_campaign=plaaynow';

const same = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

export async function readRedirects(shopify, path = PLAAYNOW_PATH) {
  const r = await shopify.graphql('query($q: String!) { urlRedirects(first: 20, query: $q) { nodes { id path target } } }', { q: `path:${path}` });
  return r.urlRedirects.nodes.filter((n) => n.path.toLowerCase() === path.toLowerCase());
}

export async function createPlaaynowRedirect(shopify) {
  const existing = await readRedirects(shopify);
  if (existing.length) return { created: false, note: 'already exists, left unchanged', redirect: existing[0] };
  const r = await shopify.graphql(
    'mutation($r: UrlRedirectInput!) { urlRedirectCreate(urlRedirect: $r) { urlRedirect { id path target } userErrors { field message } } }',
    { r: { path: PLAAYNOW_PATH, target: PLAAYNOW_TARGET } },
  );
  const out = r.urlRedirectCreate;
  if (out.userErrors?.length) return { created: false, errors: out.userErrors };
  return { created: true, redirect: out.urlRedirect, readBack: await readRedirects(shopify) };
}

export async function readCodeDiscounts(shopify) {
  const r = await shopify.graphql(`{ codeDiscountNodes(first: 50, reverse: true) { nodes { id codeDiscount {
    __typename
    ... on DiscountCodeBasic { title status startsAt endsAt usageLimit appliesOncePerCustomer combinesWith { orderDiscounts productDiscounts shippingDiscounts } codes(first: 3) { nodes { code } } }
    ... on DiscountCodeBxgy { title status startsAt endsAt }
    ... on DiscountCodeFreeShipping { title status startsAt endsAt }
  } } } }`);
  return r.codeDiscountNodes.nodes.map((n) => ({ id: n.id, ...n.codeDiscount }));
}

// Build Your Own Mix is sold only as a box made in the theme's builder. Google and Meta catalog
// checkouts would add a single loose piece, so the product is kept off those channels.
const BYOB_HANDLE = 'build-your-own-mix';
const AD_CHANNEL = /google|youtube|facebook|instagram|meta/i;

export async function byobChannels(shopify) {
  // Every sales channel on the store, then whether the product is on each one.
  const pubs = (await shopify.graphql('{ publications(first: 30) { nodes { id name } } }')).publications.nodes;
  const fields = pubs.map((p, i) => `c${i}: publishedOnPublication(publicationId: "${p.id}")`).join(' ');
  const r = await shopify.graphql(`query($h: String!) { productByIdentifier(identifier: { handle: $h }) { id title ${fields} } }`, { h: BYOB_HANDLE });
  const p = r.productByIdentifier;
  if (!p) return null;
  return { id: p.id, title: p.title, channels: pubs.map((c, i) => ({ id: c.id, name: c.name, published: !!p[`c${i}`] })) };
}

export async function unpublishByobFromAds(shopify) {
  const before = await byobChannels(shopify);
  if (!before) return { error: 'product not found' };
  const off = before.channels.filter((c) => c.published && AD_CHANNEL.test(c.name));
  if (!off.length) return { changed: [], note: 'not on any Google or Meta channel', after: before };
  const r = await shopify.graphql('mutation($id: ID!, $in: [PublicationInput!]!) { publishableUnpublish(id: $id, input: $in) { userErrors { field message } } }',
    { id: before.id, in: off.map((c) => ({ publicationId: c.id })) });
  const errors = r.publishableUnpublish.userErrors;
  return { changed: off.map((c) => c.name), errors, after: await byobChannels(shopify) };
}

// Pause Express (website and checkout) until a set time, after which it comes back by itself.
// Only a future time within 31 days is accepted.
export async function pauseExpressUntil(d, untilText, now = Date.now()) {
  const until = Date.parse(untilText || '');
  if (!Number.isFinite(until) || until <= now || until > now + 31 * 86400e3) return { error: 'until must be a time in the next 31 days, e.g. 2027-01-02T00:00:00+04:00' };
  await setSetting(d.shopify, 'paused', false);
  await setSetting(d.shopify, 'paused_until', new Date(until).toISOString());
  forgetSettings();
  const s = await liveSettings(d);
  return { paused: s.paused, pausedUntil: s.pausedUntil };
}

// GET /api/ops?key=...&op=status|create-plaaynow-redirect|byob-channels|byob-off-ads|express-pause-until&until=ISO|express-settings
export async function handleOps(request, d, env = process.env) {
  const url = new URL(request.url);
  if (!env.OPS_KEY || !same(url.searchParams.get('key') || '', env.OPS_KEY)) return new Response('Not found', { status: 404 });
  const op = url.searchParams.get('op') || 'status';
  try {
    if (op === 'status') {
      const [redirects, automatic, codes] = await Promise.all([readRedirects(d.shopify), listAutomaticDiscounts(d.shopify).catch((e) => ({ error: String(e.message || e) })), readCodeDiscounts(d.shopify).catch((e) => ({ error: String(e.message || e) }))]);
      return Response.json({ redirects, automaticDiscounts: automatic, codeDiscounts: codes });
    }
    if (op === 'create-plaaynow-redirect') return Response.json(await createPlaaynowRedirect(d.shopify));
    if (op === 'byob-channels') return Response.json(await byobChannels(d.shopify));
    if (op === 'express-pause-until') return Response.json(await pauseExpressUntil(d, url.searchParams.get('until')));
    if (op === 'express-settings') { forgetSettings(); const s = await liveSettings(d); return Response.json({ paused: s.paused, pausedUntil: s.pausedUntil, checkout: s.checkout, holidays: s.holidays, expressMaxKm: s.expressMaxKm }); }
    if (op === 'byob-off-ads') return Response.json(await unpublishByobFromAds(d.shopify));
    return Response.json({ error: 'unknown op' }, { status: 400 });
  } catch (e) {
    return Response.json({ error: String(e.message || e) }, { status: 500 });
  }
}
