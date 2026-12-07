# RICH HOUSE V2 — storefront redesign: implementation report and release plan

Branch: `redesign/storefront` (from `main` at `a7b2b02`). Frontend only.
No changes to the backend, database schema, migrations, admin dashboard behaviour, authentication,
API contracts, Paymob, email, image pipeline, bulk importer, GitHub Actions or Vercel configuration.

## 1. What changed

- **Brand position:** a suits and formalwear house first. The hero, copy, SEO description and keywords lead
  with suits, wedding suits, formalwear and blazers. Category lists (header, footer, homepage, shop filters)
  are ordered Suits → Wedding Suits → Blazers → accessories → others, in the frontend only
  (`core/utils/category-priority.ts`).
- **Visual identity:** quiet-luxury editorial look, scoped to the storefront (`.rh-store`), so the admin is unaffected.
  - New SVG wordmark and monogram, favicons, app icons and share image.
  - Self-hosted fonts: Bodoni Moda, Inter, IBM Plex Sans Arabic.
  - Old logo files are kept.
- **Header:**
  - Announcement bar, centred wordmark (slightly larger) and more readable nav.
  - Clearer search and bag icons, with the bag count.
  - EN/العربية switch, a collections menu, and an accessible mobile drawer.
- **Home:**
  - Full-bleed tuxedo hero: "The Art of Tailoring", with Explore Suits → `/shop/suits` and Shop All → `/shop`.
  - A separately composed phone crop; no video.
  - Category grid, a Winter Collection section (jacket image), featured items, an editorial block, product rails, stores and a WhatsApp help band.
- **Shop:** category pills, a filter drawer (mobile) or sidebar (desktop), active-filter chips, sort, skeleton/empty/error states and pagination.
- **Product page:**
  - Gallery with swipe, keyboard and zoom; colour swatches that switch images; size and quantity rules.
  - Size guide; Order via WhatsApp; Add to bag with inline confirmation; related products.
- **Bag:**
  - Colour-aware lines, quantity limits and remove with Undo.
  - Order notes, and "Order all via WhatsApp" (the Review Order step is removed from the flow; its route still works).
- **WhatsApp messages:** name, colour, size, quantity, unit price, subtotal, total, product link and notes, in the current language.
- **About, Contact and content pages:**
  - Redesigned.
  - Three equal branches with Get Directions.
  - Instagram `@rich_houseeg` and `c.s@richhouseeg.com` (mailto) everywhere.
- **Footer:** compact, about 327 px on desktop. Brand, Company, Collections in two columns, and Contact & Social;
  accordions on mobile; dynamic copyright.
- **Languages:** English by default; full Arabic RTL, remembered per browser. The admin is not translated.
- **Accessibility:** skip link, visible focus, 44 px touch targets, reduced-motion support, and AA contrast on key text.

### Fixed during QA
- **Price sorting was broken in production before V2.** The frontend sent `priceLowToHigh`/`priceHighToLow`,
  which the API doesn't recognise, so both fell back to newest-first. The frontend now sends the API's own names
  (`price-low-to-high` / `price-high-to-low`); page URLs are unchanged.
- **Layout shift:** the redesign had reduced the main area's minimum height, which moved the footer while pages loaded
  (CLS 0.28). The original `100vh` is restored.
- **Font preloads removed:** about 94 KB of fonts were competing with the LCP image on slow mobile connections.
  Text renders immediately with fallback fonts.

## 2. Tests (all run locally)

| Check | Result |
| --- | --- |
| `npx ng test --watch=false` | **PASS**: 24/24 files, 25/25 tests |
| `npx ng build` (production) | **PASS**. One existing warning: the admin's `sweetalert2` is a CommonJS module. |
| Page sweep: 17 routes × 9 widths (320–1920) × EN/AR = 306 loads | **PASS**: 0 overflow, 0 console errors, 0 broken images, correct `lang`/`dir`, exactly one `h1` per page |
| Journey test, EN + AR (390 px) | **PASS**. Colour changes the image; missing size is caught; qty 2; add to bag; badge 2; bag shows colour/size/price; product and bag WhatsApp messages correct, with notes. `window.open` was stubbed and wa.me blocked, so **no real messages were sent**. |
| Search ("suit") | **PASS**: `/shop?search=suit`, 12 results |
| Category filter and sort | **PASS** after the sort fix: low→high and high→low correct on `/shop` and `/shop/suits` |
| Header/footer/drawer internal links (18) | **PASS**: none lead to 404 |
| Stores | **PASS**: three branches, each with a Google Maps "Get directions" link (new tab) |
| Instagram / email | **PASS**: `https://www.instagram.com/rich_houseeg/` and `mailto:c.s@richhouseeg.com` |
| Favicons and manifest | **PASS**: all 7 references return 200 |
| Winter section | **PASS**: `winter-jacket-741.webp`, "Explore Winter Collection" → `/shop/winter-collection` |
| Header at 320–1920 px, EN/AR | **PASS**: logo never overlaps the nav/controls; no overflow |
| Responsive image fix (commits `8defbe7`, `67989b9`/`c083603`) | **INTACT**: category tiles and product grids load the `responsive/384` variants; the product gallery loads `optimized`; backend image code and `image-url.ts` are unchanged |

### Spec fixes (test files only; no assertions weakened, none skipped)
- **Wrong class names:** 3 specs imported classes that no longer exist (`ProductsService`, `ConfirmEmailComponent`,
  `RegisterComponent`). They now import the current names.
- **Missing constructor argument:** the `Boxshadow` and `Hightlight` directive specs now pass the required `ElementRef`.
- **Missing providers:** 10 component specs that had been hidden by the compile errors needed router/HTTP test
  providers (`provideRouter([])`, `provideHttpClient()`, `provideHttpClientTesting()`). With these, no real HTTP is made.

### Not tested / blocked
- **Signed-in cart, end to end:** not exercised. The guest cart was tested; signed-in carts use the server API, plus a
  browser-side colour map.
- **Real devices and Safari/Firefox:** not tested. The automated tests used Chromium only.
- **Production API under V2:** not tested. Production was deliberately not called; lab measurements rerouted it to the local API.
- **INP:** not measured; there is no reliable lab number.

## 3. Performance (lab, same machine and method for both builds)

Original = `main` at `a7b2b02`; V2 = this branch. Both are production builds, served locally with gzip, with the API
answered by the local backend.
- **Mobile:** 390×844 @2×, 4× CPU slowdown, 150 ms RTT, 1.6 Mbps.
- **Desktop:** 1440×900, unthrottled.
- **Method:** median of 3 runs.

| Viewport | Page | LCP before | LCP after | CLS before | CLS after | Transfer before | Transfer after |
| --- | --- | --- | --- | --- | --- | --- | --- |
| mobile | / | 2616 ms | 2708 ms | 0 | 0.001 | 308 KB | 427 KB |
| mobile | /shop | 2404 ms | 2612 ms | 0 | 0.003 | 221 KB | 390 KB |
| mobile | /shop/suits | 2404 ms | 2640 ms | 0 | 0.001 | 221 KB | 390 KB |
| mobile | /details/2002 | 2448 ms | 2760 ms | 0 | 0 | 224 KB | 395 KB |
| desktop | / | 1636 ms | 232 ms | 0.001 | 0.002 | 3190 KB | 395 KB |
| desktop | /shop | 320 ms | 248 ms | 0.001 | 0.002 | 221 KB | 348 KB |
| desktop | /shop/suits | 276 ms | 304 ms | 0.001 | 0.002 | 221 KB | 348 KB |
| desktop | /details/2002 | 380 ms | 652 ms | 0.001 | 0.002 | 224 KB | 353 KB |

The transfer figures count same-origin files only; API images are cross-origin and are not counted in either build.

| Initial JS + CSS bundle | Raw | Transfer |
| --- | --- | --- |
| Before | 467.39 kB | 120.32 kB |
| After | 574.32 kB | 143.11 kB |

**Reading:**
- **CLS:** within target (≤ 0.1) everywhere.
- **Desktop homepage:** much faster. The 3.1 MB hero video is gone.
- **Open item: mobile LCP under this harsh throttle is 90–310 ms slower than the original, at 2.6–2.8 s against
  a 2.5 s target.** The original was already over target on the homepage. The extra weight is mostly the
  self-hosted fonts (~94 KB) and the larger storefront CSS and JS (+23 KB transferred). Candidates for a later
  pass: subset or drop a font weight; inline less global CSS.
- **Recommendation:** check real-user numbers after release (Vercel Analytics or Search Console Core Web Vitals).

## 4. Diff review

- **70 modified files:** 66 in `frontend/src/app` (including 15 spec files), plus `index.html`, `styles.css`,
  `manifest.webmanifest` and `browserconfig.xml`.
- **New files:**
  - Code: i18n (dictionaries, service, pipes); the icon and logo components; the colour-swatch and category-priority helpers.
  - Assets: brand assets, fonts and editorial images.
  - Docs: this folder.
- **Untouched:** backend, `.github/workflows`, `vercel.json`, environment files, `sitemap.xml`, `robots.txt`,
  migrations, scripts.
- **Secrets:** none. The diff was scanned for tokens, keys and passwords, and the local admin token never left the scratch area.
- **Excluded from git:**
  - 237 local upload files under `backend/wwwroot/images/**`, created by the local Winter import and cover replacement.
    They belong to the local database only.
  - The 20 MB `docs/redesign/winter-collection/images/` folder.
- **Restored:** 24 tracked category images that the local cover replacement had deleted were restored with `git restore`.
- **Removed:** unused V2 images (the earlier overcoat hero and winter cover).

## 5. Known limitations

- **Per-colour stock:** there is none; every colour shares the product's stock. See `PROPOSAL-PER-COLOUR-STOCK.md`.
- **Signed-in cart colour:** kept in the browser, and lost across devices. On the server, the same product + size in two colours merges.
- **Content pages:** Size guide, Returns, Privacy and Terms contain provisional copy for the owner to review, in EN and AR.
- **Admin favicon:** the admin's browser tab now shows the new favicon (shared `index.html`).
- **Hero image:** the tuxedo original is 1672 px wide, so it is slightly soft on displays 1920 px and wider.

## 6. Production release plan

1. **Approval:** the owner reviews this branch locally, then approves the release.
2. **Pull request:** open a PR `redesign/storefront` → `main`. GitHub Actions `build.yml` must be green.
3. **Preview check:** review the Vercel preview deployment on a phone and a desktop, in EN and AR:
   home, shop, a product, bag, contact.
4. **Merge** into `main` → Vercel deploys the frontend.
5. **Verify production:**
   - the GitHub Actions run is green;
   - the Vercel deployment shows *Ready*;
   - `https://richhouse-api.runasp.net/health` is healthy;
   - smoke-test home, `/shop/suits`, a product page, add to bag, and the WhatsApp message text (don't send);
     language switch; favicon (hard refresh); admin login and the dashboard still work.
6. **Rollback:** in Vercel, "Promote" the previous production deployment (instant), or revert the merge commit on `main`.
7. **After release, optional and separate:** Winter Collection and category covers, following `PUBLISHING.md`,
   with owner-approved prices.
