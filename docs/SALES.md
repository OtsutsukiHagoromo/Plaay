# Running a sale

A sale has three parts, and they must use the **same dates** (Dubai time):

1. **Shopify discount**: what actually takes money off at checkout (Admin → Discounts, automatic).
2. **Sale settings** in the theme (editor → Theme settings → **Sale**): badges, sale prices on cards,
   the bag note and countdown.
3. **Homepage strip** (editor → Home page → **Sale strip** section): the banner text.

The site switches 2 and 3 on and off by those dates on its own, so nothing has to be done at
the start or end time.

## The quick way (one command)

```
python3 tools/sale.py --name "New Year Sale" --start "2026-12-31 00:00" --end "2027-01-03 00:00" \
    --pct 20 --min 199 --strip "NEW YEAR SALE · 20% OFF ORDERS ABOVE AED 199 · TILL 2 JAN"
```

That's a dry run: it lists every change. Add `--apply --push` to create the discount, write the
theme settings and strip, and put it live. It then prices two test baskets (under and over the
minimum) so you can see the discount working once the sale has started.

Options:
- `--bogo handle1,handle2`: adds a Buy 1 Get 1 on those products, same dates.
  When the sale is a % off everything, first limit that discount to a collection without the Buy 1 Get 1
  products and let it combine with product discounts; otherwise shoppers get only one of the two offers
  (collection `xmas25-excl-cheesecake` is set up this way for Christmas 2026).
- `--update <discount id>`: change an existing discount (e.g. extend it) instead of creating one.
- `--theme-only`: only the site side (when the discount is made by hand).
- `--off --apply --push`: after a sale, clear the leftover settings.

The end time is when it **stops**: `2027-01-03 00:00` = "till the end of 2 Jan".

## By hand (no command line)

1. Admin → Discounts → Create → Amount off order (or products) → **Automatic**. Set start and
   end date/time (the admin uses store time, Dubai). Combinations: shipping only.
2. Theme editor → Theme settings → **Sale**: tick *Show the sale kit*, fill name, start, end
   (format `2026-12-31T00:00:00+04:00`), "End date as shown to customers" (e.g. `2 Jan`), % off and minimum spend.
3. Theme editor → Home page → **Sale strip**: Status *Live*, same start and end
   (`2026-12-31 00:00`), offer text. Save.
4. Check on your phone: a product card shows the sale price, the bag shows the note, and a basket
   over the minimum gets the discount at checkout.

## Checklist

- [ ] Same start and end everywhere (discount, Sale settings, strip)
- [ ] Minimum spend matches the strip text
- [ ] Test basket at checkout: under the minimum = no discount, over = discount
- [ ] After the sale: `python3 tools/sale.py --off --apply --push` (or untick the sale kit and set the strip to Off)

## Extending a sale

Change the end date in all three places (or `tools/sale.py ... --update <id>`). Remember: when a sale
has a Buy 1 Get 1 that ends earlier, give each discount its own end date.
