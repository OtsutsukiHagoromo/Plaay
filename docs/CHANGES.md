# Making website changes

## Content and settings (no code)

Use the theme editor: Online Store → Themes → **Plaay/staging-main** → Customize.
Text, images, links, product picks, sale settings, header and footer are all there.
Saving publishes immediately, and Shopify commits the change to GitHub (`staging-main`).

## Code changes

**Small, low-risk** (copy in a snippet, a style tweak): commit to `staging-main` and push; live in about a minute.

Before every push:

```
git fetch origin staging-main
git rebase --autostash origin/staging-main   # picks up edits made in the theme editor
shopify theme check --fail-level error        # no new errors
git push origin HEAD:staging-main
```

Never force-push `staging-main`: it would wipe theme-editor edits.

**Bigger changes** (new sections, layout changes, anything you want to look at first): use a preview theme.

One-time setup (Shopify admin):
1. Online Store → Themes → Add theme → **Connect from GitHub** → repo `OtsutsukiHagoromo/Plaay`, branch `preview`.
   (Create the `preview` branch from `staging-main` first.) It appears as an unpublished theme.
2. Its **Preview** button gives a link you can open on your phone and share.

Each change:
1. Push the change to `preview` → check it with the preview link.
2. Happy with it → merge `preview` into `staging-main` and push → live.
3. Bring `preview` back in line: `git checkout preview && git merge staging-main && git push`.

## After a change goes live

- Open the page on a phone and on desktop.
- If something broke: `git revert <commit>` and push to `staging-main` (live in a minute).

## Motion rules

Everything that moves uses the same few values, set in `assets/plaay-ui.css.liquid`:

| Use | Value |
|---|---|
| Presses, colour changes | `--pl-dur-1` (.15s), `ease` |
| Small moves (arrows, toasts) | `--pl-dur-2` (.25s), `--pl-ease-out` |
| Panels, photos, scroll reveal | `--pl-dur-3` (.4s), `--pl-ease-out` |
| Celebrations only (bag count, rewards, gift) | `--pl-ease-pop` |

- **Press feedback** lives in one block in `assets/pl-shell.css`. Add a new button's class to that list; don't write a separate `:active` scale.
- **Scroll reveal** is `initReveal()` in `assets/pl-opt.js`. Add a selector there; don't build another one.
- Move things with `transform`, `scale` or `opacity`, not `width`, `height` or `top`, so scrolling stays smooth.
- **Panels** (menu, search, account, bag) open at `--pl-dur-3` and close at `--pl-dur-2`, backdrop included.
  Swipe to close is `swipeToClose()` in `assets/pl-app.js`: bag right, menu left, account down.

## Product pairings (what we suggest with what)

Theme editor → Theme settings → Bag & delivery → **Product pairings**. One product per line:
`product-handle: suggestion, suggestion`. The line starting with `*` is for products without a line.
Used in the bag, on the cart page and under "Add to bag" (`snippets/pl-pairs.liquid`). Suggestions
already in the bag or sold out are skipped. The first list comes from six months of orders (Dec 2026).
