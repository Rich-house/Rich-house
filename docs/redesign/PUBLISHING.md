# Publishing the Winter Collection and category covers to production

The V2 frontend does **not** depend on these steps. Without them:
- the home Winter Collection section stays hidden (it renders only when a category whose slug
  contains `winter` exists);
- category tiles keep their current production covers.

Do them only after the frontend release is live and verified, one step at a time, each with
explicit owner approval. Nothing here changes the database schema, migrations, API contracts or the
image pipeline. Every write goes through the same authenticated admin API the dashboard uses.

## 0. Before you start

- [ ] **The owner confirms the 14 prices.** The values in `winter-collection/products.json` are placeholders:
      2450, 2250, 1450, 2150, 1950, 2850, 1250, 1850, 1750, 1750, 1350, 1150, 2950, 2350 EGP.
- [ ] **The owner confirms stock** (placeholder: 6 per product), names, descriptions and colours.
- [ ] **The owner accepts or replaces the photos that show third-party branding**
      (SHOMAN, Calvin Klein, ZARA, DACCI / FA-YPCLBK). See `PHOTO-CREDITS.md`.
- [ ] **Decide merchandising flags.** In the manifest, all 14 are `isNewArrival: true`, and two are featured
      (Flap-Pocket Bomber, Textured Knit Track Jacket).
- [ ] **Take a backup or snapshot of the production database** (hosting panel), so the change can be rolled back.
- [ ] **Have a current Admin/SuperAdmin token for production ready.** Never paste it into a command line,
      file or chat. Use `read -rs RICH_HOUSE_ADMIN_TOKEN`.

## 1. Create the Winter Collection category (admin dashboard)

Dashboard → Categories → Add category:
- **Name:** `Winter Collection` (the importer matches this exact name).
- **Image:** `docs/redesign/category-covers/winter-cover.webp`.
- **Display order:** your choice. The storefront already orders categories in code: Suits, Wedding Suits, Blazers,
  accessories, then the rest.

Check that `https://www.richhouseeg.com/shop/winter-collection` loads an empty category page.

## 2. Import the 14 products (dry run first)

From the repository root, on the machine that holds `docs/redesign/winter-collection/images/`:

```bash
read -rs RICH_HOUSE_ADMIN_TOKEN && export RICH_HOUSE_ADMIN_TOKEN

# 2a. Dry run against production: authenticated GET requests only, no writes.
RICH_HOUSE_API_BASE_URL=https://richhouse-api.runasp.net \
python3 scripts/product-import/import-products.py docs/redesign/winter-collection/products.json --dry-run
```

Review the plan. It should show 14 creates, 0 conflicts, and the category resolved to Winter Collection,
with sizes M/L/XL/XXL and the expected colour names. Stop if anything is unexpected.

```bash
# 2b. Execute only after the dry run has been reviewed and approved.
RICH_HOUSE_API_BASE_URL=https://richhouse-api.runasp.net \
RICH_HOUSE_CONFIRM_PRODUCTION_IMPORT=YES \
python3 scripts/product-import/import-products.py docs/redesign/winter-collection/products.json --execute

unset RICH_HOUSE_ADMIN_TOKEN
```

The importer stops at the first failure and can be rerun safely: products it already created are skipped.

**Colour order matters.** Each product's images are listed in the same order as its `colors`, in equal
groups. For example, Burgundy, Stone and Sage map to images 1, 2 and 3. The product page uses that order to
switch images when a colour is chosen. Keep it if you edit the manifest.

## 3. Replace the category covers (one category at a time)

Dashboard → Categories → edit each category → upload the matching file from `docs/redesign/category-covers/`:

| Category | File |
| --- | --- |
| Suits | `suits.webp` |
| Wedding Suits | `wedding.webp` |
| Blazers | `blazers.webp` |
| Tie | `tie.webp` |
| Belts | `belts.webp` |
| Shoes | `shoes.webp` |
| Kids | `kids.webp` |
| T-Shirts | `tshirts.webp` |

**Note.** When a category image is replaced, the backend deletes the previous image file. Before replacing,
download the current covers from the production site, or record their URLs, so they can be restored.

## 4. Verify

- [ ] **Home:** the Winter Collection section appears with the jacket image, and "Explore Winter Collection" opens the category.
- [ ] **Winter category:** 14 products, prices as approved, images load.
- [ ] **Product page:** choosing a colour switches the images.
- [ ] **Category tiles:** the new covers load, using the responsive 384 px variants.
- [ ] **WhatsApp:** order messages show the right name, colour, size, price and link. Check the generated text only;
      don't send it.

## Rollback

- **Products:** in the admin dashboard, set each Winter product to Draft or inactive (preferred), or delete it.
- **Category:** set the Winter Collection category to hidden or inactive. The home section then disappears automatically.
- **Covers:** re-upload the previous cover files you saved in step 3.
