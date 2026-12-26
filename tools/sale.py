"""Set up (or switch off) a Plaay sale in one go, with the same dates everywhere.

    # see what would change (nothing is written)
    python3 tools/sale.py --name "New Year Sale" --start "2026-12-31 00:00" --end "2027-01-03 00:00" \
        --pct 20 --min 199 --strip "NEW YEAR SALE · 20% OFF ORDERS ABOVE AED 199 · TILL 2 JAN"

    # do it: Shopify discount + theme settings + homepage strip, then commit and push live
    python3 tools/sale.py ... --apply --push

    # optional Buy 1 Get 1 on some products (they still count towards the % sale)
    python3 tools/sale.py ... --bogo cheesecake-slab-6x80g --bogo-label "Buy 1 Get 1"

    # after a sale: clear the leftover theme settings (discounts end by themselves)
    python3 tools/sale.py --off --apply --push

Times are Dubai time (UTC+4). The end time is when it stops, so "2027-01-03 00:00" means
"till the end of 2 Jan". The site switches the sale on and off by these dates on its own
(snippets/sale-active.liquid); the Shopify discount uses the same dates. See docs/SALES.md.
"""
import argparse, datetime as dt, json, os, re, subprocess, sys

sys.path.insert(0, os.path.dirname(__file__))
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SETTINGS = os.path.join(ROOT, 'config/settings_data.json')
INDEX = os.path.join(ROOT, 'templates/index.json')
DUBAI = dt.timezone(dt.timedelta(hours=4))


def load(path):
    raw = open(path, encoding='utf-8').read()
    m = re.match(r'\s*/\*.*?\*/\s*', raw, re.S)  # Shopify's comment header
    head = raw[:m.end()] if m else ''
    return head, json.loads(raw[len(head):])


def save(path, head, data):
    open(path, 'w', encoding='utf-8').write(head + json.dumps(data, indent=2, ensure_ascii=False) + '\n')


def parse(t):
    return dt.datetime.strptime(t, '%Y-%m-%d %H:%M').replace(tzinfo=DUBAI)


def git(*a):
    print('$ git', ' '.join(a))
    subprocess.run(['git', *a], cwd=ROOT, check=True)


def theme_changes(a):
    _, s = load(SETTINGS)
    _, ix = load(INDEX)
    cur, strip = s['current'], ix['sections']['sale_strip']['settings']
    if a.off:
        new_cur = {'sale_kit_enabled': False, 'bogo_handles': '', 'bogo_label': ''}
        new_strip = {'status': 'off'}
    else:
        st, en = parse(a.start), parse(a.end)
        label = a.end_label or (en - dt.timedelta(minutes=1)).strftime('%-d %b')
        new_cur = {
            'sale_kit_enabled': True, 'sale_name': a.name, 'sale_badge': a.badge or a.name,
            'sale_starts': st.isoformat(), 'sale_ends': en.isoformat(), 'sale_ends_label': label,
            'sale_default_pct': a.pct, 'sale_min_spend': a.min,
            'bogo_handles': ','.join(a.bogo), 'bogo_label': a.bogo_label if a.bogo else '',
        }
        new_strip = {'status': 'live', 'starts': a.start, 'ends': a.end}
        if a.strip:
            new_strip['headline'] = a.strip
    diff = [(f'theme setting {k}', cur.get(k), v) for k, v in new_cur.items() if cur.get(k) != v]
    diff += [(f'homepage strip {k}', strip.get(k), v) for k, v in new_strip.items() if strip.get(k) != v]
    return new_cur, new_strip, diff


def write_theme(new_cur, new_strip):
    h, s = load(SETTINGS); s['current'].update(new_cur); save(SETTINGS, h, s)
    h, ix = load(INDEX); ix['sections']['sale_strip']['settings'].update(new_strip); save(INDEX, h, ix)


def product_ids(gq, handles):
    ids = []
    for hd in handles:
        p = gq('query($h:String!){productByHandle(handle:$h){id title}}', {'h': hd})['productByHandle']
        if not p:
            sys.exit(f'No product with handle {hd!r}')
        ids.append(p['id'])
    return ids


def make_discounts(a):
    from shopify import gq
    st = parse(a.start).astimezone(dt.timezone.utc).isoformat()
    en = parse(a.end).astimezone(dt.timezone.utc).isoformat()
    combine = {'productDiscounts': False, 'orderDiscounts': False, 'shippingDiscounts': True}
    title = a.title or f"{a.name} · {a.pct}% off" + (f" orders over AED {a.min}" if a.min else '')
    basic = {
        'title': title, 'startsAt': st, 'endsAt': en, 'combinesWith': combine,
        'customerGets': {'value': {'percentage': a.pct / 100}, 'items': {'all': True}},
        'minimumRequirement': {'subtotal': {'greaterThanOrEqualToSubtotal': str(a.min)}} if a.min else None,
    }
    if a.update:
        r = gq('''mutation($id:ID!,$d:DiscountAutomaticBasicInput!){discountAutomaticBasicUpdate(id:$id,automaticBasicDiscount:$d){
                 automaticDiscountNode{id} userErrors{field message}}}''',
               {'id': f'gid://shopify/DiscountAutomaticNode/{a.update}', 'd': basic})['discountAutomaticBasicUpdate']
    else:
        r = gq('''mutation($d:DiscountAutomaticBasicInput!){discountAutomaticBasicCreate(automaticBasicDiscount:$d){
                 automaticDiscountNode{id} userErrors{field message}}}''', {'d': basic})['discountAutomaticBasicCreate']
    if r['userErrors']:
        sys.exit(f"Discount error: {r['userErrors']}")
    print('Discount ready:', title, r['automaticDiscountNode']['id'])
    if a.bogo:
        ids = product_ids(gq, a.bogo)
        bx = {
            'title': f"{a.name} · Buy 1 Get 1", 'startsAt': st, 'endsAt': en,
            'combinesWith': {'productDiscounts': False, 'orderDiscounts': True, 'shippingDiscounts': True},
            'customerBuys': {'value': {'quantity': '1'}, 'items': {'products': {'productsToAdd': ids}}},
            'customerGets': {'value': {'discountOnQuantity': {'quantity': '1', 'effect': {'percentage': 1.0}}},
                             'items': {'products': {'productsToAdd': ids}}},
        }
        r = gq('''mutation($d:DiscountAutomaticBxgyInput!){discountAutomaticBxgyCreate(automaticBxgyDiscount:$d){
                 automaticDiscountNode{id} userErrors{field message}}}''', {'d': bx})['discountAutomaticBxgyCreate']
        if r['userErrors']:
            sys.exit(f"BOGO error: {r['userErrors']}")
        print('Buy 1 Get 1 ready:', r['automaticDiscountNode']['id'])


def test_baskets(a):
    """Price a basket just under and just over the minimum (only meaningful once the sale has started)."""
    from shopify import gq
    v = gq('{products(first:1,query:"status:active handle:plaay-70-dark-chocolate-hazelnut-bar-6-x-80g"){nodes{variants(first:1){nodes{id price}}}}}')
    var = v['products']['nodes'][0]['variants']['nodes'][0]
    price = float(var['price'])
    for qty in sorted({1, max(1, int((a.min or 0) // price) + 1)}):
        r = gq('''mutation($i:DraftOrderInput!){draftOrderCalculate(input:$i){calculatedDraftOrder{
                 subtotalPriceSet{shopMoney{amount}} totalDiscountsSet{shopMoney{amount}}} userErrors{message}}}''',
               {'i': {'acceptAutomaticDiscounts': True, 'lineItems': [{'variantId': var['id'], 'quantity': qty}]}})['draftOrderCalculate']
        c = r['calculatedDraftOrder']
        print(f"  test basket {qty} x AED {price:g}: subtotal {c['subtotalPriceSet']['shopMoney']['amount']}, "
              f"discount {c['totalDiscountsSet']['shopMoney']['amount']}")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('--name'); p.add_argument('--start'); p.add_argument('--end')
    p.add_argument('--pct', type=int); p.add_argument('--min', type=int, default=0)
    p.add_argument('--strip', help='homepage strip text'); p.add_argument('--badge')
    p.add_argument('--end-label', help='e.g. "2 Jan" (default: day before the end time)')
    p.add_argument('--bogo', type=lambda s: [x.strip() for x in s.split(',') if x.strip()], default=[])
    p.add_argument('--bogo-label', default='Buy 1 Get 1')
    p.add_argument('--title', help='discount title in Shopify admin')
    p.add_argument('--update', help='id of an existing automatic discount to change instead of creating one')
    p.add_argument('--off', action='store_true', help='clear the sale settings after a sale')
    p.add_argument('--theme-only', action='store_true', help='skip the Shopify discount')
    p.add_argument('--apply', action='store_true'); p.add_argument('--push', action='store_true')
    a = p.parse_args()
    if not a.off and not (a.name and a.start and a.end and a.pct):
        p.error('--name, --start, --end and --pct are needed (or --off)')

    new_cur, new_strip, diff = theme_changes(a)
    print('Changes:' if diff else 'Theme already matches.')
    for what, old, new in diff:
        print(f'  {what}: {old!r} -> {new!r}')
    if not a.off and not a.theme_only:
        print(f"  Shopify discount: {a.pct}% off{f' orders AED {a.min}+' if a.min else ' everything'}, "
              f"{a.start} -> {a.end} Dubai" + (f", plus Buy 1 Get 1 on {', '.join(a.bogo)}" if a.bogo else ''))
    if not a.apply:
        print('\nDry run. Add --apply to do it (and --push to put the theme change live).')
        return
    if not a.off and not a.theme_only:
        make_discounts(a)
    write_theme(new_cur, new_strip)
    print('Theme files updated.')
    if a.push:
        git('fetch', '-q', 'origin', 'staging-main')
        git('stash', '-q', '--include-untracked')
        git('rebase', '-q', 'origin/staging-main')
        git('stash', 'pop', '-q')
        git('add', 'config/settings_data.json', 'templates/index.json')
        git('commit', '-qm', 'Sale off: clear sale settings' if a.off else f'Sale: {a.name} {a.start} -> {a.end} Dubai')
        git('push', '-q', 'origin', 'HEAD:staging-main')
        print('Pushed to staging-main: live in about a minute.')
    if not a.off and not a.theme_only:
        test_baskets(a)


if __name__ == '__main__':
    main()
