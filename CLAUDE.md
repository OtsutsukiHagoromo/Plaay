# Notes for Claude sessions

- Live theme = branch `staging-main` (Shopify GitHub integration, theme "Plaay/staging-main").
  Push there to go live; also push the session's own branch. Never force-push.
- Always `git fetch origin staging-main && git rebase --autostash origin/staging-main` first:
  theme-editor edits land on `staging-main` as commits.
- After pushing, confirm the live file matches (Admin API `theme.files.checksumMd5` vs local md5),
  then do one live check on phone and desktop. No polling loops on the live site.
- Run `shopify theme check --fail-level error`: no errors beyond the 9 old ones.
- Store changes: `tools/shopify.py` (Admin GraphQL; token comes from the environment/proxy).
- Sales: `tools/sale.py` and docs/SALES.md. Discount, Sale settings and homepage strip must share dates.
- Keep `sections/cart-*` (fetched by `assets/pl-cart.js` with `?sections=`), `assets/bundle.*`,
  `shogun-*` and `bss` files.
- Don't delete old themes or discount codes without the owner's yes.
- No model names in commits; never commit tokens.
