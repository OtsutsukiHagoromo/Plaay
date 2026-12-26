# Plaay Shopify theme

The theme for https://shopplaay.com. It lives on the live theme **Plaay/staging-main**.
Shopify's GitHub integration keeps that theme and the `staging-main` branch in step both ways:

- push to `staging-main` → live in about a minute
- edit in the theme editor (Online Store → Themes → Customize) → Shopify commits the change back to `staging-main`

## Where things are

| What | Where |
| --- | --- |
| Page layout, header/footer slots, scripts | `layout/theme.liquid` |
| Header + announcement bar (editor: Header area) | `sections/header-group.json` → `sections/pl-announcement.liquid`, `sections/pl-header.liquid` |
| Footer (editor: Footer area) | `sections/footer-group.json` → `sections/pl-footer.liquid` |
| Home, product, collection, page templates | `templates/*.json` (sections and their settings) |
| Page sections (product grid, banners, FAQ…) | `sections/plo-*.liquid` |
| Bag drawer and bag page | `snippets/cart-drawer-*.liquid`, `sections/cart-*.liquid` (also fetched by `assets/pl-cart.js`), `assets/pl-cart.js` |
| Theme-wide settings (Sale, Rewards ladder, Bag & delivery, Express delivery…) | `config/settings_schema.json` (fields), `config/settings_data.json` (values) |
| Styles | `assets/pl-shell.css` (header, shell, shared), `assets/pl-opt*.css` (page types) |
| In-bag quantity selector | `assets/pl-instep.js` |
| Sale switch (on/off by date) | `snippets/sale-active.liquid` |
| Scripts for the team | `tools/` (`sale.py`, `shopify.py`) |

Keep: `assets/bundle.*` (loaded by template name and as webpack chunks), `plo-ph-*` and banner
images (names built at runtime), and the `shogun-*` / `bss` files (still used by those apps).

## How-tos

- Running a sale: [docs/SALES.md](docs/SALES.md)
- Making website changes: [docs/CHANGES.md](docs/CHANGES.md)

## Checks before pushing

```
shopify theme check --fail-level error
```

The 9 errors it reports today are old (Shogun layout and the delivery-date app snippet); nothing new should be added.
