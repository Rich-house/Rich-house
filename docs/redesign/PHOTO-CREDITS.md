# RICH HOUSE V2 — photography and asset register

Every image added by the storefront redesign, where it came from, its licence, and where it is used.
Stock photographs are editorial mood imagery only: they do not show RICH HOUSE staff, stores,
workshops or products, and the site does not present them as such.

## 1. Owner-supplied editorial images (AI-generated)

Supplied by the RICH HOUSE owner during the redesign and identified by the owner as
AI-generated editorial imagery. They are not photographs of real people, stores or stock items,
and they are not Unsplash images. Usage rights rest with the owner.

| File(s) | Content | Used on |
| --- | --- | --- |
| `frontend/public/assets/editorial/hero-tailoring-960/1280/1672.webp` | Man in a midnight tuxedo with black silk bow tie, ivory wall (landscape, 1672×941 original) | Home hero, tablet/desktop |
| `frontend/public/assets/editorial/hero-tailoring-m-480/640.webp` | Portrait crop of the same image, composed for phones | Home hero, phones |
| `frontend/public/assets/editorial/winter-jacket-480/741.webp` | Burgundy suede bomber jacket with a RICH HOUSE label on a rail (741×668 original) | Home, Winter Collection section |

Notes:
- The jacket image shows a RICH HOUSE neck label. Because it is AI-generated, it should not be
  presented as a photograph of a specific product in stock.
- Both originals are small for very wide screens (1672 px and 741 px wide). Supplying larger
  originals would sharpen them on 1920 px+ displays.

## 2. Unsplash photographs (Unsplash License)

Downloaded through each photo's official Unsplash download endpoint. All returned HTTP 200;
Unsplash+ (paid) images return 403 there and none were used. The Unsplash License allows free
commercial use without attribution. Credit is still recorded here, and given where a photographer
asks for it.

| Asset | Unsplash photo ID | Photographer (from the Unsplash download name) | Used on |
| --- | --- | --- | --- |
| `editorial/editorial-portrait-600/1000.webp` | `Kt8eGw8_S8Y` | drew | Home, editorial section |
| `editorial/editorial-street-600/1000.webp` | `PpLrGyWo7-Q` | Charles Etoroma | Home, editorial section |
| `editorial/about-tailor-800/1400.webp` | `oshVSMH6JZQ` | SIL Group: **the photographer asks for credit to Pepper Lee** | About page |
| `editorial/about-wool-600/1000.webp` | `Xg8ZjNCjNhw` | Engin Akyurt | About page |

Page URL pattern: `https://unsplash.com/photos/<ID>`.

### Category covers (uploaded through the admin, not bundled with the frontend)

Prepared in `docs/redesign/category-covers/` for upload through the admin dashboard. In this
redesign they were applied **only to the local development database**.

| Category | Unsplash photo ID | Photographer |
| --- | --- | --- |
| Suits | `v6771a4avV4` | Redd Francisco |
| Blazers | `lQQpyVvW0l0` | Benjamin R. |
| Wedding Suits | `UlKB1hWzb_0` | Michael Fousert |
| Kids | `BKLvRq76H3E` | Manuel Figueroa |
| Tie | `NGGi-IaZZEg` | Tim Mossholder |
| Belts | `KAx7H0jxo28` | L S |
| Shoes | `LkuH3Txi_gs` | Noah Smith |
| T-Shirts | `YWCKPhC_2E4` | Kibeom Jin |
| Winter Collection (cover) | `hsZbpq_HCNk` | Gabriel Martin |

## 3. Winter Collection product photographs

`docs/redesign/winter-collection/images/` holds 42 product images (1200×1500) supplied by the owner.
They are used only by the local Winter Collection import (see `PUBLISHING.md`). They are not
committed to git (about 20 MB).

Before publishing: some garments show **third-party branding**: a SHOMAN label, a Calvin Klein
shirt, a ZARA tee, and DACCI / FA-YPCLBK embroidery. The owner should confirm these are acceptable
or replace those shots.

## 4. Brand and type assets created for V2

| Asset | Notes |
| --- | --- |
| `assets/brand/rich-house-wordmark-{dark,light}.svg`, `rich-house-monogram-{dark,light}.svg` | New vector wordmark and monogram (text converted to outlines). |
| `assets/brand/rich-house-favicon.svg`, `rh-favicon-16/32/48.png`, `rh-apple-touch-icon-180.png`, `rh-icon-192/512.png`, `rh-icon-maskable-512.png` | Favicons and app icons. The browser tab icon also changes on admin pages, because the admin shares `index.html`. |
| `assets/brand/rh-social-1200x630.{png,webp}` | Open Graph / Twitter share image. |
| `assets/fonts/*.woff2` (Bodoni Moda, Inter, IBM Plex Sans Arabic) | Self-hosted subsets; all three are SIL Open Font License 1.1. |

Old brand files (`rich-house-logo*.png/webp`, earlier icons) are kept unchanged; the admin still uses them.
