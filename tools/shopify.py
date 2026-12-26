"""Tiny Shopify Admin GraphQL client for the Plaay store (no secrets in this file).

In a Claude cloud session the network proxy adds the Admin API token for
plaay-store.myshopify.com. Elsewhere, set SHOPIFY_ADMIN_TOKEN (shpat_...) in your shell.

    from shopify import gq
    print(gq('{shop{name}}'))
"""
import json, os, sys, urllib.request

STORE = os.environ.get('SHOPIFY_STORE', 'plaay-store.myshopify.com')
API = os.environ.get('SHOPIFY_API_VERSION', '2025-10')
URL = f'https://{STORE}/admin/api/{API}/graphql.json'


def gq(query, variables=None):
    headers = {'Content-Type': 'application/json'}
    tok = os.environ.get('SHOPIFY_ADMIN_TOKEN')
    if tok:
        headers['X-Shopify-Access-Token'] = tok
    req = urllib.request.Request(URL, json.dumps({'query': query, 'variables': variables or {}}).encode(), headers)
    with urllib.request.urlopen(req, timeout=60) as r:
        out = json.load(r)
    if out.get('errors'):
        raise RuntimeError(json.dumps(out['errors'])[:800])
    return out['data']


if __name__ == '__main__':
    print(json.dumps(gq(sys.argv[1] if len(sys.argv) > 1 else '{shop{name primaryDomain{url}}}'), indent=2))
