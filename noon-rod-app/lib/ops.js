// One-off store operations for the PlaayNow packaging QR, behind a secret key (OPS_KEY).
// The /api/ops route is removed between uses: add api/ops.js (GET -> handleOps) back, with a fresh OPS_KEY, to use it again.
// The QR printed on the boxes opens https://shopplaay.com/plaaynow. That path is a Shopify URL
// redirect, so only its target ever changes. This module can read redirects and discounts, and
// create the /plaaynow redirect if it doesn't exist yet. It never edits or deletes anything.
import crypto from 'node:crypto';
import { listAutomaticDiscounts } from './promos.js';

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

// GET /api/ops?key=...&op=status|create-plaaynow-redirect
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
    return Response.json({ error: 'unknown op' }, { status: 400 });
  } catch (e) {
    return Response.json({ error: String(e.message || e) }, { status: 500 });
  }
}
