# Proposal: per-colour stock and colour-aware images and carts

Status: **for future consideration only. Not implemented, not scheduled.**
Any implementation needs its own review, migration plan and approval.

## The problem today

1. **Stock is not per colour.** The API gives every colour × size variant the product's single
   `StockQuantity`. If Burgundy/L sells out but Stone/L does not, the store cannot show that.
2. **Images are not tagged by colour.** V2 maps images to colours by convention: images split into equal
   groups in the same order as the colours. It works, but it relies on careful uploading. If the image
   count doesn't divide evenly, all images are shown for every colour.
3. **The signed-in cart has no colour.** The server cart stores product + size only. V2 keeps the colour
   in a browser-side map (`rich_house_cart_meta`), so:
   - the colour is lost if the customer switches device;
   - adding the same product and size in two colours merges into one line on the server.

The guest cart (browser storage) already keeps the colour correctly.

## Proposed changes (backend), in independent stages

### Stage 1: tag images by colour (smallest, no behaviour change)
- Add a nullable `ColorSlug` (nvarchar(64)) to `ProductImage`.
- Admin product form: an optional colour selector next to each uploaded image.
- API: include `colorSlug` in the image DTOs.
- Frontend: when present, use `colorSlug` instead of the group convention, and fall back to the
  convention when null. Existing data keeps working unchanged.

### Stage 2: per-variant stock
- Add a `ProductVariant` table (`ProductId`, `ColorSlug`, `SizeId`, `StockQuantity`, unique on the three keys),
  or extend the existing variant model if one is introduced.
- Migration: seed one row per existing colour × size with the product's current `StockQuantity`, so
  nothing changes on day one.
- Admin: an editable stock grid (colours × sizes) on the product form.
- API: return per-variant stock; `StockQuantity` becomes the sum, for compatibility.
- Frontend: V2 already computes availability per colour/size from variant data, so it picks this up
  with a small change.

### Stage 3: colour on cart and order lines
- Add a nullable `ColorSlug` to the cart item and order item tables; include it in the add-to-cart request and the cart DTO.
- The uniqueness key for a cart line becomes product + size + colour.
- Frontend: send the colour, read it back from the server, and retire `rich_house_cart_meta`.

## Risks and safeguards

- Every change is additive (nullable columns or new tables), so existing clients keep working.
- Each migration is generated, reviewed and tested against a copy of production before it is applied.
- **Production DB:** back it up before each migration.
- **Release order:** backend first, then frontend.
- **Out of scope:** Paymob, authentication and the image pipeline are not affected.

## Rough effort

| Stage | Effort |
| --- | --- |
| Stage 1 | ~0.5–1 day |
| Stage 2 | ~2–3 days, including admin UI and migration testing |
| Stage 3 | ~1–2 days |
