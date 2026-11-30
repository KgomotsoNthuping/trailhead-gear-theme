<h1 align="center">Trailhead Gear</h1>

<p align="center">An outdoor gear storefront built with Shopify Liquid.</p>

<p align="center">
  <a href="./LICENSE.md"><img src="https://img.shields.io/badge/License-MIT-green.svg" alt="MIT licence"></a>
  <img src="https://img.shields.io/badge/Shopify-Liquid-95BF47.svg" alt="Shopify Liquid">
  <img src="https://img.shields.io/badge/Skeleton-v1.0.0-blue.svg" alt="Skeleton v1.0.0">
</p>

Trailhead Gear is a Shopify theme project for jackets, tents, boots, packs and hiking accessories. It starts from Skeleton v1.0.0 and develops reusable product cards, accurate stock badges and collection pages that merchants can customise.

## Getting started

### Prerequisites

- Node.js 22.12 or newer; Node.js 24 is recommended.
- Shopify CLI 5.0.1.
- Git and a Shopify development store on the Plus plan.
- [Shopify Liquid for VS Code](https://shopify.dev/docs/storefronts/themes/tools/shopify-liquid-vscode).

These examples use Windows PowerShell. The `.cmd` launchers also work when PowerShell blocks npm's generated `.ps1` scripts. On macOS or Linux, use `npm` and `shopify` instead.

```powershell
npm.cmd install -g @shopify/cli@5.0.1
shopify.cmd config autoupgrade off
```

### Clone

Replace `YOUR-USERNAME` with the GitHub account that owns your repository.

```powershell
git clone https://github.com/YOUR-USERNAME/trailhead-gear-theme.git
cd trailhead-gear-theme
```

### Run it

Start a development preview against the Trailhead Gear store. Enter the storefront password at the prompt; keep it out of project files and pull requests.

```powershell
$secureStorePassword = Read-Host "Storefront password" -AsSecureString
$storePassword = [System.Net.NetworkCredential]::new("", $secureStorePassword).Password
shopify.cmd theme dev --store "trailhead-gear-6lzt2oex.myshopify.com" --store-password $storePassword
```

Open `http://127.0.0.1:9292/collections/all`. Keep the preview running and use a second terminal for Git commands.

### Store setup

Create the development store without generated test data. Set its currency to South African rand before importing the instructor's `trailhead-gear-products.csv` through Products > Import. The file contains **30 products and 54 variants**.

| Collection | Configuration | Products |
| --- | --- | --- |
| Camping | Automated: tag equals `camping` | 16 |
| Footwear | Automated: product type equals `Boots` | 4 |
| Coming soon | Manual, with no products | 0 |

Make all products active and available to the Online Store. Add your own photographs, with alt text, to two products; leave the other 28 without images.

## Theme architecture

| Folder | Purpose |
| --- | --- |
| `assets/` | Shared styles, scripts, icons and other static files |
| `blocks/` | Reusable components that merchants can arrange |
| `config/` | Theme setting definitions and saved merchant values |
| `layout/` | Page wrappers, including `theme.liquid` |
| `locales/` | Storefront and theme-editor translations |
| `sections/` | Merchant-configurable page components |
| `snippets/` | Reusable Liquid rendered with explicit parameters |
| `templates/` | Page structures that select and arrange sections |

### Templates and sections

JSON templates define the sections used by each page. Sections expose their settings through `{% schema %}`, allowing merchants to customise the storefront in the theme editor. Theme blocks provide smaller components inside supported sections.

### Styling and settings

Skeleton's `critical.css` supplies the shared foundation. Custom card, badge, grid and product styles will live in `assets/trailhead.css`, loaded through the layout. Styles use the existing theme colour and page-width variables so merchant settings remain effective.

## Development

Connect `main` to an **unpublished** theme through Online Store > Themes > Add theme > Connect from GitHub. Add the reviewer as a collaborator on the private repository.

```powershell
git fetch origin
git merge origin/main
shopify.cmd theme check
git diff --check
```

Keep Theme Check's recommended checks enabled. Share the storefront password privately with the reviewer.

## Theme decisions

### 1. Variant selection

Each card uses `product.selected_or_first_available_variant` for its price, compare-at price, availability and badges. Prefer that variant's image, falling back to the product image; link to that same variant.

Without a selection, an unavailable first size is skipped. If every variant is unavailable, Shopify returns the first variant. An explicitly selected unavailable variant is retained.

| Product | Default card | If the first size is unavailable |
| --- | --- | --- |
| Summit Down Jacket | M; 2499.00; Only 2 left | S is already unavailable, so M is used |
| Fynbos Fleece | S; 999.00; no Sale badge | M is next, also 999.00 with no Sale badge |

Fynbos Fleece L alone is on sale: 799.00, previously 999.00. Its discount must not affect the default S card. Display all prices with `money`.

### 2. Stock and badge rules

Sale compares the chosen variant's own prices. Equal or missing compare-at prices are not sales. Sale appears first; the stock badge follows. Two badges are allowed, but Sold out and Only N left never appear together.

| Tracked | Policy | Quantity | Available | On sale | Badges in order |
| --- | --- | --- | --- | --- | --- |
| Yes | deny | 1 | Yes | No | Only 1 left |
| Yes | deny | 4 | Yes | No | Only 4 left |
| Yes | deny | 5 | Yes | No | None |
| Yes | deny | 0 | No | No | Sold out |
| No | Any | Any | Yes | No | None |
| No | Any | Any | Yes | Yes | Sale |
| Yes | continue | 0 or below | Yes | No | None |
| Yes | continue | 2 | Yes | No | None |
| Yes | continue | 0 | Yes | Yes | Sale |
| Yes | deny | 2 | Yes | Yes | Sale, Only 2 left |
| Yes | deny | 0 | No | Yes | Sale, Sold out |

Untracked quantities count items sold. Back-orders remain available. Neither produces a low-stock badge. Basecamp Dome Tent must show Sale and Only 4 left; Bivvy Shelter shows Only 1 left; Drakensberg Insulated Vest shows no stock badge at five.

### 3. One threshold

Only `snippets/product-badges.liquid` assigns `low_stock_threshold = 5` and decides the badges. The card, product page and audit render it with a variant. Changing to under three changes one file.

For the boundary proof, temporarily change `<` to `<=`, capture the vest's new badge, then restore `<`.

### 4. Translations

Custom interface text uses the keys below in `locales/en.default.json`. Product content and photo alt text come from merchant data. Preserve Skeleton's existing translations.

| Translation key | English text | Values or plural forms |
| --- | --- | --- |
| `trailhead.badges.sale` | Sale | None |
| `trailhead.badges.only_left` | Only {{ count }} left | `count`; both `one` and `other` forms |
| `trailhead.badges.sold_out` | Sold out | None |
| `trailhead.types.jacket` | Jacket | None |
| `trailhead.types.tent` | Tent | None |
| `trailhead.types.boots` | Boots | None |
| `trailhead.types.pack` | Pack | None |
| `trailhead.types.accessory` | Accessory | None |
| `trailhead.media.no_image` | No image available for {{ title }} | `title` |
| `trailhead.prices.regular` | Regular price | None |
| `trailhead.prices.sale` | Sale price | None |
| `trailhead.collection.showing` | Showing {{ first }}–{{ last }} of {{ total }} | `first`, `last`, `total` |
| `trailhead.collection.empty` | This collection has no products yet. | None |
| `trailhead.pagination.label` | Pagination | Navigation label |
| `trailhead.pagination.previous` | Previous | None |
| `trailhead.pagination.next` | Next | None |
| `trailhead.pagination.page` | Page {{ number }} | `number` |
| `trailhead.pagination.current_page` | Page {{ number }}, current page | `number` |
| `trailhead.products.variant` | Variant | None |
| `trailhead.products.default_variant` | Default variant | None |
| `trailhead.products.apply_variant` | Update selection | None |
| `trailhead.products.quantity` | Quantity | None |
| `trailhead.products.add_to_cart` | Add to cart | None |
| `trailhead.products.unavailable` | This variant is unavailable. | None |
| `trailhead.products.related` | Also in this collection | None |
| `trailhead.audit.title` | Stock audit | None |
| `trailhead.audit.product` | Product | Table heading |
| `trailhead.audit.variant` | Variant | Table heading |
| `trailhead.audit.tracked` | Stock tracked | Table heading |
| `trailhead.audit.quantity` | Inventory quantity | Table heading |
| `trailhead.audit.policy` | Out-of-stock policy | Table heading |
| `trailhead.audit.available` | Available | Table heading |
| `trailhead.audit.badges` | Badges | Table heading |
| `trailhead.audit.yes` | Yes | None |
| `trailhead.audit.no` | No | None |
| `trailhead.audit.deny` | Stop selling | Policy label |
| `trailhead.audit.continue` | Continue selling | Policy label |
| `trailhead.audit.not_tracked` | Not tracked | None |
| `trailhead.audit.none` | None | No badges |
| `trailhead.audit.empty` | No products to audit. | None |

The low-stock key has `one` and `other` forms, both using `count`. The range key receives `first`, `last` and `total` from pagination; cap `last` at the total item count.

### 5. Images and layout

Use one column below 600px, two from 600–989px and three from 990px, with 20px gaps. With the default 20px side margins, cards measure 350px at a 390px viewport, 354px at 768px and approximately 429px at 1366px.

Use `image_url` at width 1440 and `image_tag` with `widths` of `240, 360, 480, 640, 800, 960, 1200, 1440`. The default `sizes` value is:

```text
(max-width: 599px) calc(100vw - 40px), (max-width: 989px) calc((100vw - 60px) / 2), calc((min(100vw, 90rem) - 80px) / 3)
```

Generate those margins and maximum width from the theme settings. Load the first three cards eagerly to cover the widest first row, then load lazily; this also eagerly loads some lower rows on smaller screens. Pass the loading mode from the loop into the card.

`image_tag` supplies dimensions. Reserve a 4:3 media area and use `placeholder_svg_tag` with translated accessible text when no photo exists. Escape titles, allow long text to wrap and add a greyscale modifier with `unless` when the chosen variant is unavailable.

### 6. File responsibilities

| File | Responsibility |
| --- | --- |
| `README.md` | Setup, design decisions and legacy analysis |
| `assets/trailhead.css` | Shared storefront styling |
| `layout/theme.liquid` | Load the shared stylesheet |
| `snippets/product-badges.liquid` | Single badge rule and threshold location |
| `snippets/product-card.liquid` | Reusable card with explicit parameters |
| `snippets/pagination.liquid` | Shared labelled page navigation |
| `sections/collection.liquid` | Any collection, twelve products per page, range and empty state |
| `sections/collection-audit.liquid` | Inventory table with shared badges, paginated by 50 |
| `sections/product.liquid` | Selected-variant price, badges, purchase form and related cards |
| `templates/collection.audit.json` | Alternate audit view of a collection |
| `locales/en.default.json` | Shopper-facing translation keys |
| `config/settings_data.json` | Preserve actual merchant edits when merging |

Keep the normal collection and product templates. The audit uses `/collections/all?view=audit` so it does not replace the shopping grid. Its page size shows all 30 supplied products together while supporting larger catalogues.

Each new snippet requires a LiquidDoc description, typed parameters, optional parameters in square brackets and a render example.

On product pages, a variant-selection form updates the `variant` URL parameter so the selected price, badges and purchase variant remain consistent. Recommendations use `product.collections.first`, skip the current product and count up to four rendered cards. Hide the heading when there are no other products.

### 7. Git workflow

Halfway through, change `background_color` and `max_page_width` in the connected theme editor. Preserve Shopify's resulting commit by fetching and merging `origin/main` before pushing and before opening the pull request. Resolve conflicts without reverting the merchant's values.

### 8. Checks beyond Theme Check

| Theme Check cannot prove | Manual check |
| --- | --- |
| Correct prices, stock rules and selected variants | Compare the stock table with cards and audit; select Summit S and Fynbos L |
| Correct pagination | All pages contain 12, 12 and 6 cards; page three says 25–30 of 30; Camping has two pages, Footwear has no page links, Coming soon shows the loop's empty message |
| Responsive image requests and loading | Inspect dimensions, srcset, sizes, loading and network requests at three viewport widths; check photos and placeholders |
| Layout and recommendations | Test a long trail map title, greyscale, keyboard navigation and zero to four recommendations without the current product |
| Preserved merchant changes | Inspect the Git graph, saved settings and connected theme after merging |
| Missing or invalid render arguments | Compare calls with their LiquidDoc headers and inspect the collection preview; do not rely on the editor or terminal alone |

Introduce each required failure separately, record the actual output and undo it before the next:

| Deliberate change | Expected observation |
| --- | --- |
| Misspelt card translation key | `TranslationKeyExists` |
| Card called with `include` from a temporary snippet | `DeprecatedTag` |
| Assigned but unused variable | `UnusedAssign` |
| Card rendered without its product on a collection page | Terminal may remain silent; the preview exposes the missing or broken card |

Use the collection page for the last test so the global product object on a product page cannot mask the missing argument. These checks are planned until their actual results are captured.

</details>

### Old badge snippet

```liquid
{% if current_variant.compare_at_price > current_variant.price %}
  {% assign badge_text = 'SALE!' %}
{% elsif product.available == false %}
  {% assign badge_text = 'Sold out' %}
{% elsif current_variant.inventory_quantity < 5 %}
  {% assign badge_text = 'Low stock' %}
{% endif %}
{% if badge_text %}<span class="badge">{{ badge_text }}</span>{% endif %}
```

### Old collection loop

```liquid
{% for product in collection.products %}
  {% assign current_variant = product.selected_or_first_available_variant %}
  {% include 'badge' %}
  …
{% endfor %}
```

| Problem | Product example and shopper-visible effect |
| --- | --- |
| Badge state leaks between products | Put Basecamp Dome Tent before Storm Tarp: the non-sale tarp inherits `SALE!`. Alphabetically, Camp Stove followed by Coastal Softshell exposes the same issue. |
| `elsif` prevents two badges | Basecamp Dome Tent shows Sale but omits Only 4 left. |
| Untracked inventory is treated as remaining stock | Ultralight Trail Tent can show Low stock even though it is made to order. |
| Continue-selling policy is ignored | Family Cabin Tent shows Low stock at zero despite accepting back-orders. |
| Availability is checked on the entire product | If Summit Down Jacket S is selected, other available sizes prevent its Sold out badge; it can show Low stock instead. |
| Remaining quantity is omitted | Bivvy Shelter shows Low stock instead of Only 1 left. |
| Text is hardcoded | Bivvy Shelter's literal English label does not follow the storefront language. |

`include` shares the caller's scope, allowing the snippet to read loop variables and leak `badge_text` into the next iteration. `render` isolates local assignments. Pass the variant explicitly and let the snippet output the translated badges:

```liquid
{% render 'product-badges', variant: current_variant %}
```

Preserve the old comparison's correct use of one variant's own two prices. The replacement card also receives its product and image-loading mode explicitly.

</details>

<details>
<summary>Pull request evidence checklist</summary>

- Preview link to the connected or development theme.
- All products pages 1 and 3, Camping, Footwear and Coming soon.
- The complete audit beside the stock table, plus the temporary inclusive-threshold result.
- A product page with badges and related products, plus a product with a real photograph.
- The Git graph and preserved merchant colour and width values.
- Actual results from the four deliberate failure checks, followed by a clean Theme Check run.

</details>

## License

Built on Shopify Skeleton, distributed under the [MIT licence](./LICENSE.md). The original licence and attribution are retained.

## Resources

- [Shopify theme architecture](https://shopify.dev/docs/storefronts/themes/architecture)
- [Shopify CLI](https://shopify.dev/docs/api/shopify-cli)
- [Liquid reference](https://shopify.dev/docs/api/liquid)
- [Class reference: Ember & Oak](https://github.com/SkyeSenatla/ember-oak-theme)
