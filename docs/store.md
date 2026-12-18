# Store: simulated shopping and checkout (data plan)

Status: built on branch `feature/51-one-page-store-demo` and tested locally, issue [#51](https://github.com/AdobeDrago/viasatinternet/issues/51). Prices taken from the Plans and Add-ons pages on 2026-12-14.

The store is a demo. Plans, prices, test addresses and coverage come from mock data, nothing is ordered and no personal data leaves the browser. It follows the [Adobe Commerce boilerplate](https://github.com/hlxsites/aem-boilerplate-commerce) wherever it can: the same site config keys, the same product data shape (Catalog Service `ProductView`) and the same product URL pattern. Connecting Adobe Commerce later fills in config values and swaps the mock data source; the store's UI does not change.

## 1. How the simulated store works

1. The visitor reaches `/store` in one of three ways:
   - Types an address into the store's own address field and presses "Check availability". The field is the site's shared address-lookup form (`scripts/address-lookup.js`), pointed at the store page itself, so it reloads the page as `/store?addressLine1=…`.
   - Arrives from the site's address lookup with the address in the URL: `/store?addressLine1=…&addressLine2=…`. When the visitor picked an address suggestion (PR #65), `addressLine1` holds only the street and the rest comes as `municipality`, `region` and `postalCode`; the store joins them back into one address. Whether the lookup on existing pages sends visitors to `/store` is set by `store-entry` in the config (section 2).
   - Clicks a link to buy.viasat.com, such as a plan button on the Plans page ("Get Viasat Unleashed Max"), when `store-entry` allows it. The link opens `/store?plan=unleashed-max`: the plan named in the link text, or the `plan` parameter on the authored link (URL key or SKU), which wins. The store keeps the plan for the tab and selects it once an address offers it. A link that names no plan ("Check availability") opens `/store` without one.
2. The store copies the address into the session cart (`sessionStorage`) and removes it from the URL.
3. The store finds the address in the mock coverage sheet:
   - The store corrects the address the way an address-validation service such as USPS would, against the sheet: a misspelled street ("450 Rnach Rd") or a different way of writing it ("Road" for "Rd") still matches when the house number is the same, a wrong or missing ZIP is fixed when the street and city match, a missing unit still finds the building, and ZIP+4 is added from the `zip4` column.
   - ZIP first: a ZIP alone ("79843") fills in its city and state from the sheet ("Marfa, TX 79843") and asks for the street, with the cursor in front of it. A ZIP not in the sheet is not available. No paid ZIP service is needed for the demo; a real one would replace the sheet (section 6).
   - A different house number is a different address and is not matched.
   - Found (available or not): "Please confirm your address" first, like buy.viasat.com. It offers the address from the sheet as "Recommended" and what was typed as "Original"; when they are the same, it shows the one address. Continue with Recommended uses the sheet's address, which also replaces the typed text in the address field. Continue with Original keeps the address as typed and the plans found for it, as a real address check would: the wording doesn't change where the address is. "Edit my address" returns to the field. A confirmed address isn't asked about again in the same tab.
   - Then, if available: "Coverage found" and the plans for that address. If not: a "not available at this address" message.
   - Not found: a "not available" message without the confirmation. With no ZIP and no match, the message asks the visitor to include their ZIP code.
4. The visitor picks a plan, then add-ons. EasyCare is one product with three tiers, so only one tier can be chosen. Add-ons excluded in the address's state are hidden.
5. The order summary updates on every change: monthly total during the promotion, monthly total after it, and one-time total.
6. Checkout on the same page: contact details, service address (pre-filled from the matched test address), preferred installation date, order summary. With `?dates=1`, the date field becomes a list of suggested dates (section 4, "Installation dates").
7. "Place order" shows a confirmation that says this is a demo. Nothing is sent anywhere. The session cart is cleared.
8. After a plan is picked, 45 seconds with no mouse, key, scroll, touch or form activity (typing, autofill, the date picker) shows "Still thinking it over?". It can be dismissed; its button scrolls to checkout with the plan and add-ons still selected. The cart lasts only while the tab is open.

`store-entry` is the site-wide switch for the demo. With the POC setting (`param`), existing pages keep today's behavior: links and lookups go to buy.viasat.com unless the visitor opened the site with `?store=1`. That is kept for the browser tab, so the demo can be shown across pages; `?store=0` ends it. With `off`, everything goes to buy.viasat.com and `/store` can still be opened directly to show the demo. The address lookup's checks against the live site (issue #34 and the EMA gap analysis) keep working, and a demo can still start from any page.

`?dates=1` turns on the suggested installation dates. Like `?store=1`, it works on any page and is kept for the browser tab; `?dates=0` ends it. It is off by default, and checkout then shows the plain date field.

### Code

| File | Role |
| --- | --- |
| `blocks/store/` | The store UI: address field, coverage result, plans, add-ons, checkout, confirmation, idle notice. It only handles `ProductView` objects. Authoring and Gherkin scenarios are in `blocks/store/README.md`. |
| `scripts/store-config.js` | `loadStoreConfig()` once, then `getConfigValue(key)` and `getHeaders(scope)`, with the same names and arguments as the boilerplate's `@dropins/tools/lib/aem/configs.js` (synchronous after loading, like the boilerplate's after `initializeConfig`) |
| `scripts/store-data.js` | The only place that reads data: `getProducts(skus)`, `checkCoverage(address)`, `getInstallDates()`, `placeOrder(cart)`. In mock mode it reads the `/data/mock/` sheets and returns `ProductView` objects. |
| `scripts/store-cart.js` | Session cart (selection, address, suggested installation date) and the idle timer |
| `scripts/date-slots.js` | Turns the installation date rules into upcoming dates. Loaded only with `?dates=1`. |
| `scripts/date-picker.js`, `styles/date-picker.css` | The list of dates and time windows. Loaded only with `?dates=1`. It knows nothing about the store: another page can call it with its own dates and text. |
| `scripts/placeholders.js` | The boilerplate's `fetchPlaceholders()`, unchanged. The store reads all its text through it (section 5, "Store text"). |
| `scripts/store-entry.js` | The switch: `storeDestination()` decides whether a buy.viasat.com link or lookup goes to `/store`, and `routeStoreLinks()` (loaded by `scripts/scripts.js` in the lazy phase) handles link clicks. It reads the config and the plans only when such a link is clicked. |
| `scripts/address-lookup.js` | Unchanged, except asking `scripts/store-entry.js` for the destination. That happens on the form's first focus, before its submit handler runs, so the handler stays as on main and merges cleanly with the address suggestions in PR #65. |
| `blocks/header/header.js` | Page metadata `Lookup: off` hides the address bar under the header, as `Offers: off` already hides the offers strip. The `/store` page sets both, since it has its own address field. |

The Commerce drop-ins (`@dropins/*`) are not installed. They are copied into `scripts/__dropins__` by an npm install step, which this project does not have, and the cart and checkout drop-ins need a real Commerce backend.

## 2. Where the commerce config lives

In the site config's `public.default` section, served at `/config.json`: the same place and the same key names as the Commerce boilerplate. The site config is managed at tools.aem.live by a site admin. Today this site serves no `/config.json`.

```json
{
  "public": {
    "default": {
      "commerce-core-endpoint": "",
      "commerce-endpoint": "",
      "headers": {
        "all": { "Store": "" },
        "cs": {
          "Magento-Store-Code": "",
          "Magento-Store-View-Code": "",
          "Magento-Website-Code": "",
          "x-api-key": "",
          "Magento-Environment-Id": ""
        }
      },
      "store-mode": "mock",
      "store-entry": "param",
      "store-abandon-delay-seconds": 45
    }
  }
}
```

| Key | Value now | Meaning |
| --- | --- | --- |
| `commerce-core-endpoint` | empty | Commerce core GraphQL endpoint (cart, checkout). Boilerplate key. |
| `commerce-endpoint` | empty | Catalog Service GraphQL endpoint (products). Boilerplate key. |
| `headers.all.Store` | empty | Store header sent with every Commerce request. Boilerplate key. |
| `headers.cs.*` | empty | Catalog Service headers: store, store view and website codes, public API key, environment ID. Boilerplate keys. |
| `store-mode` | `mock` | Where product data comes from. `mock` reads the `/data/mock/` sheets. `commerce` reads Adobe Commerce. |
| `store-entry` | `param` | The demo's site-wide switch: where buy.viasat.com links and the address lookup send visitors. `param`: to `/store` once the visitor opened the site with `?store=1` (kept for the browser tab; `?store=0` ends it), otherwise buy.viasat.com. `always`: always `/store`. `off`: always buy.viasat.com. `/store` itself works with any value. |
| `store-abandon-delay-seconds` | `45` | Idle time before "Still thinking it over?" |
| `store-labels-url` | `https://da-sc.adobeaem.workers.dev/preview/adobedrago/viasatinternet/products` | Where the broadband label documents are read (section 5, "Broadband labels"). `preview` reads previewed documents; use `live` once they are published. Empty: no labels. |

Everything in `public` is served to every visitor. It must never hold a secret; the Catalog Service `x-api-key` is a public key by design.

While the site serves no `/config.json`, `scripts/store-config.js` uses built-in defaults: `store-mode: mock`, `store-entry: param`, and `store-abandon-delay-seconds: 45`. So the POC needs no site config change; a config value, once set, overrides the default.

## 3. Who edits what

Each part of the store has one home. Mock data is replaced; everything authored in DA stays.

| Lives in | What | Replaced by | Edited by |
| --- | --- | --- | --- |
| Mock sheet `/data/mock/store-products` (section 4) | Plans, add-ons and fees: names, prices, promotions, badge, highlight tab, card features, price lock, what is included, what every order adds, where each is sold | Adobe Commerce: the catalog and its product attributes | Merchandising, in Commerce once connected |
| Mock sheet `/data/mock/store-coverage` (section 4) | Test addresses and the plans each one gets | Viasat's availability service and an address-validation service, not Commerce | Nobody: test data |
| Mock sheet `/data/mock/store-install-dates` (section 4) | The rules for suggested installation dates | Viasat's scheduling service, not Commerce | DA authors |
| DA `/placeholders` (section 5) | Every word of store text, `store-` keys | Stays | DA authors |
| DA `/store` page | The introduction and the page metadata (`Offers`, `Lookup`) | Stays | DA authors |
| DA `/products/<url key>`, Broadband label schema (section 5) | Each plan's FCC broadband label | Stays for the demo; a real store gets per-address labels from Viasat's systems | DA authors |
| Site config, `store-` keys (section 2) | Mode, demo switch, idle delay, label source | Stays; Commerce adds its own keys | Site admins |

The line between the two is what Commerce owns: anything that describes or prices a product is a product attribute there, so it is in the mock products sheet now, including marketing such as card features and the price lock. Text about the store, and the legal labels, are authored in DA.

## 4. Mock data (replaced later)

Mock data lives in the DA folder `/data/mock/`. Everything in that folder is a stand-in that gets replaced, and the folder can be deleted once Commerce and a real availability service are connected. Each sheet has a single tab, so its `.json` returns `{ data: [rows] }`. Authors can edit them in DA without a code change.

### Where the values come from

| Values | Source |
| --- | --- |
| Plan and add-on names, regular and promotional prices, promotion lengths, card features and the price lock, what Unleashed Max includes, equipment lease and installation | Viasat's Plans and Add-ons pages, 2026-12-14 |
| Unlimited Bronze, Silver and Gold 12 plans | buy.viasat.com's plan page for 450 Ranch Rd, Marfa, TX 79843, and their broadband labels, 2026-12-15 |
| Administrative Cost Recovery Fee ($3.49/mo.) | The broadband labels on buy.viasat.com, which list it on every plan |
| `excluded_regions` on the EasyCare tiers | The Add-ons page's legal text: EasyCare and EasyCare+ are not available in AK or HI; EasyCare Premium is not available in AK, HI, CA or FL |
| SKUs and `url_key` values | Made up for the demo, following the Commerce naming pattern |
| The test addresses | 23 from the address-suggestion list in PR #65 (the `address-suggestion` sheet in DA), plus Bethel, AK added for the Alaska rule. Fictional addresses, not customer data. |
| Which addresses are covered, and the plans each one gets | **Made up as test cases.** They are not real Viasat availability, which only Viasat's availability service can answer. |

The made-up coverage rows each test one result:

- **New York, Philadelphia, Seattle:** city addresses that are not available.
- **Ely, NV and Norway, ME:** rural addresses that are also not available, so "not available" is not the same as "city".
- **Kayenta, AZ:** a `plans` list with only Essentials and Unleashed, to test limiting plans by address. Viasat's site says plans are "not available in all areas" but does not say where.
- **Marfa, TX:** a `plans` list with only the Unlimited Bronze, Silver and Gold 12 plans, because buy.viasat.com offered that plan family for this address. This one row's plans are real, not made up; its coverage is still a test case. The three plans are marked `address_only`, so no other address shows them.
- **Quincy, CA:** the one California address, to test the CA rule on EasyCare Premium.
- **Bethel, AK:** the one Alaska address, to test the AK rule that hides every EasyCare tier, including the one Unleashed Max normally includes.

No Hawaii address is in the sheet; Bethel, AK covers the same rule.

| Sheet | Served at | Contents | Replaced by |
| --- | --- | --- | --- |
| `/data/mock/store-products` | `/data/mock/store-products.json` | Plans, add-ons and fees, one row per SKU | Catalog Service `products(skus: …)` |
| `/data/mock/store-coverage` | `/data/mock/store-coverage.json` | Test addresses, whether each is covered, which plans it gets | Viasat's availability service |
| `/data/mock/store-install-dates` | `/data/mock/store-install-dates.json` | Rules for suggested installation dates | Viasat's scheduling service |

### Products sheet

The sheet is flat so authors can edit it. `getProducts()` turns each row into a Catalog Service `ProductView`, the shape the boilerplate's product drop-ins read.

| Column | Meaning | `ProductView` field |
| --- | --- | --- |
| sku | Unique product ID (made up for the demo) | `sku` |
| url_key | URL name, used in `/products/{url_key}/{sku}` | `urlKey` |
| type | `plan`, `addon` or `fee` | `attributes` (`product_type`) |
| name | Display name, as on the Plans and Add-ons pages | `name` |
| short_description | One line shown on cards | `shortDescription` |
| parent_sku | Groups variants into one product with options (EasyCare tiers) | `ComplexProductView.options[].values[]` |
| billing | `monthly` or `one_time` | `attributes` (`billing`) |
| price_regular | Price after any promotion, in USD | `price.regular.amount` |
| price_promo | Promotional price; empty = same as regular | `price.final.amount` |
| promo_months | Months the promotional price lasts | `attributes` (`promo_months`) |
| badge | Card label | `attributes` (`badge`) |
| includes | SKUs included free with this product | `attributes` (`includes`) |
| required | `yes` = added to every order | `attributes` (`required`) |
| excluded_regions | States where it is not sold, comma-separated | `attributes` (`excluded_regions`) |
| address_only | `yes` = a plan offered only at addresses whose coverage `plans` cell lists it | `attributes` (`address_only`) |
| features | Plan card bullets, comma-separated, as on the Plans page (data, contract and the like) | `attributes` (`features`) |
| highlight | A tab on the card's top edge, such as "Priority Network" on Unleashed Max as on buy.viasat.com; empty = none | `attributes` (`highlight`) |
| price_lock | `yes` = the card shows "Plus, 2-year price lock guarantee***" with its note under the plans. Set for the three plans the Plans page shows it on; buy.viasat.com does not show it | `attributes` (`price_lock`) |

Data:

| sku | url_key | type | name | short_description | parent_sku | billing | price_regular | price_promo | promo_months | badge | includes | required | excluded_regions | address_only | features | price_lock | highlight |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| VS-PLAN-ESSENTIALS | essentials | plan | Essentials | Reliable internet for lighter data users. | | monthly | 69.99 | 39.99 | 12 | Most affordable | | | | | 150 GB High-Speed Data, Unlimited Standard Data, 24-month contract | yes | |
| VS-PLAN-UNLEASHED | unleashed | plan | Unleashed | Faster internet for households who stream. | | monthly | 99.99 | 69.99 | 12 | Best value | | | | | Unlimited High-Speed Data, No data caps or contracts, No contract | yes | |
| VS-PLAN-UNLEASHED-MAX | unleashed-max | plan | Unleashed Max | Max internet for super users & fully connected homes. | | monthly | 179.99 | 109.99 | 12 | Maximum performance | VS-EASYCARE | | | | Priority network, Unlimited High-Speed Data, No contract, EasyCare included | yes | Priority Network |
| VS-PLAN-BRONZE-12 | unlimited-bronze-12 | plan | Unlimited Bronze 12 | Download speeds up to 12 Mbps. | | monthly | 99.99 | 69.99 | 3 | | | | | yes | 35 GB High-Speed Data, Unlimited Standard Data, 24-month contract | | |
| VS-PLAN-SILVER-12 | unlimited-silver-12 | plan | Unlimited Silver 12 | Download speeds up to 12 Mbps. | | monthly | 149.99 | 99.99 | 3 | | | | | yes | 45 GB High-Speed Data, Unlimited Standard Data, 24-month contract | | |
| VS-PLAN-GOLD-12 | unlimited-gold-12 | plan | Unlimited Gold 12 | Download speeds up to 12 Mbps. | | monthly | 199.99 | 149.99 | 3 | | | | | yes | 65 GB High-Speed Data, Unlimited Standard Data, 24-month contract | | |
| VS-FEE-EQUIPMENT | equipment-lease | fee | Equipment lease | | | monthly | 15.00 | | | | | yes | | | | | |
| VS-FEE-INSTALL | professional-installation | fee | Professional installation | | | one_time | 0.00 | | | | | yes | | | | | |
| VS-FEE-ADMIN | administrative-cost-recovery-fee | fee | Administrative Cost Recovery Fee | | | monthly | 3.49 | | | | | yes | | | | | |
| VS-CYBERPROTECT | cyberprotect | addon | Viasat CyberProtect | Cybersecurity powered by Bitdefender. | | monthly | 6.99 | 0.00 | 1 | | | | | | | | |
| VS-VOICE | voice | addon | Viasat Voice | Home phone service that works with your Viasat internet. | | monthly | 35.00 | 25.00 | 3 | | | | | | | | |
| VS-EASYCARE-GROUP | easycare | addon | EasyCare | Enhanced support options. | | monthly | | | | | | | | | | | |
| VS-EASYCARE | easycare-basic | addon | EasyCare | Basic support for your service and equipment. | VS-EASYCARE-GROUP | monthly | 9.99 | 0.00 | 3 | | | | AK, HI | | | | |
| VS-EASYCARE-PLUS | easycare-plus | addon | EasyCare+ | Adds a dedicated team of tech experts. | VS-EASYCARE-GROUP | monthly | 14.99 | 0.00 | 3 | | | | AK, HI | | | | |
| VS-EASYCARE-PREMIUM | easycare-premium | addon | EasyCare Premium | Adds coverage for your eligible devices. | VS-EASYCARE-GROUP | monthly | 24.99 | 9.99 | 3 | | | | AK, HI, CA, FL | | | | |

There is no activation fee row. The marketing pages say a one-time activation fee "may be charged at the time of sale" without an amount, and the broadband labels on buy.viasat.com, which list every fee, don't include one. If Viasat confirms an amount, add it as a `fee` row with `required` set to `yes`. A row without a number in `price_regular` is skipped. Voice is $35/mo. with $10/mo. off for the first 3 months, from the Voice page (`/satellite-internet/add-ons/voip/`).

The DA sheets are the only copy of the mock data; the code has none. If a sheet is missing, fails to load or has no rows, the store shows "Store unavailable" in place of the coverage result and plans, and logs the reason in the browser console. The tables in this document record what the sheets held when this was written.

What `getProducts()` returns for one plan (abridged):

```json
{
  "__typename": "SimpleProductView",
  "sku": "VS-PLAN-UNLEASHED",
  "urlKey": "unleashed",
  "name": "Unleashed",
  "shortDescription": "Faster internet for households who stream.",
  "price": {
    "regular": { "amount": { "value": 99.99, "currency": "USD" } },
    "final": { "amount": { "value": 69.99, "currency": "USD" } }
  },
  "attributes": [
    { "name": "product_type", "label": "Type", "value": "plan" },
    { "name": "billing", "label": "Billing", "value": "monthly" },
    { "name": "promo_months", "label": "Promotion months", "value": "12" },
    { "name": "data", "label": "Data", "value": "Unlimited high-speed" },
    { "name": "contract", "label": "Contract", "value": "No contract" },
    { "name": "badge", "label": "Badge", "value": "Best value" }
  ]
}
```

The EasyCare group row becomes a `ComplexProductView` whose one option lists the three tier products (`options[0].values[].product`), each with its own `sku`, `name` and `price`.

### Coverage sheet

Columns:

| Column | Meaning |
| --- | --- |
| street | Street line, including any unit |
| city | City |
| region | 2-letter state code |
| postal_code | 5-digit ZIP, stored as text so leading zeros stay |
| zip4 | The ZIP+4 add-on, made up for the demo; optional. The recommended address shows it, as USPS would. |
| available | `yes` or `no` |
| plans | Plan SKUs offered, comma-separated. Empty = all plans. |
| note | Why this test row exists |

Data:

| street | city | region | postal_code | available | plans | note | zip4 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 100 Main St | Ashford | AL | 36312 | yes | | All plans | 6701 |
| 100 Main St | Bigfork | MT | 59911 | yes | | All plans | 4659 |
| 100 Main St | Canyon | TX | 79015 | yes | | All plans | 2597 |
| 100 Main St Apt 4B | Durango | CO | 81301 | yes | | Address with a unit | 5749 |
| 100 Main St Unit 2 | Ely | NV | 89301 | no | | Rural, not available | 4947 |
| 1000 Main St | Fairfield | IA | 52556 | yes | | All plans | 5263 |
| 115 Oak Ridge Rd | Galax | VA | 24333 | yes | | All plans | 5385 |
| 250 Prairie View Ln | Hays | KS | 67601 | yes | | All plans | 2465 |
| 2400 County Road 12 | Ione | WA | 99139 | yes | | All plans | 3972 |
| 31 Pine Hollow Dr | Jasper | AR | 72641 | yes | | All plans | 5226 |
| 3500 Mesa Verde Rd | Kayenta | AZ | 86033 | yes | VS-PLAN-ESSENTIALS, VS-PLAN-UNLEASHED | No Unleashed Max | 6912 |
| 42 Lakeview Ct | Lander | WY | 82520 | yes | | All plans | 8371 |
| 450 Ranch Rd | Marfa | TX | 79843 | yes | VS-PLAN-BRONZE-12, VS-PLAN-SILVER-12, VS-PLAN-GOLD-12 | Unlimited Bronze, Silver and Gold 12 plans only | 2927 |
| 5 Mill Pond Way | Norway | ME | 04268 | no | | Rural, not available; ZIP with a leading zero | 2456 |
| 560 Cedar Creek Dr | Ozark | MO | 65721 | yes | | All plans | 5905 |
| 600 Main St | Pagosa Springs | CO | 81147 | yes | | All plans | 1066 |
| 7 Sawmill Rd | Quincy | CA | 95971 | yes | | No EasyCare Premium (CA) | 6311 |
| 200 Ridgecrest Dr | Bethel | AK | 99559 | yes | | No EasyCare tiers (AK); Unleashed Max without EasyCare | 4996 |
| 720 Birch Ave | Red Lodge | MT | 59068 | yes | | All plans | 5631 |
| 8800 Highway 9 | Salida | CO | 81201 | yes | | All plans | 9705 |
| 90 River Bend Rd | Taos | NM | 87571 | yes | | All plans | 2522 |
| 123 Broadway | New York | NY | 10006 | no | | City, not available | 7997 |
| 1234 Market St | Philadelphia | PA | 19107 | no | | City, not available | 3117 |
| 12345 Lake City Way NE | Seattle | WA | 98125 | no | | City, not available | 9162 |

Any address not in this sheet is not available.

### Installation dates

With `?dates=1`, checkout suggests installation dates, soonest first. They are worked out in the browser from the rules in `/data/mock/store-install-dates`. To change the dates, edit the sheet in DA and preview it; no code change is needed.

| rule | value | capacity | note |
| --- | --- | --- | --- |
| lead_days | 2 | | First possible date, in days from today |
| days_ahead | 30 | | Last possible date, in days from today |
| closed_weekday | Sunday | | One row per weekday |
| closed_date | 2026-12-25 | | One row per date, YYYY-MM-DD |
| closed_date | 2027-01-01 | | One row per date, YYYY-MM-DD |
| window | 8 am – 12 pm | 3 | One row per time window |
| window | 12 pm – 5 pm | 2 | One row per time window |
| max_bookings | 3 | | Most simulated bookings per window |

- **Time windows** show in the order of their rows. Without any `window` row, the visitor picks only a date.
- **Capacity** is how many installations a window can take. Empty means no limit, and 0 means always full.
- **Full:** the demo takes no real orders, so bookings are simulated. Each window on each date gets a number from 0 to `max_bookings`, and is full when that number reaches its capacity. The same date always gives the same result. A date is full when all its windows are. For more full dates, raise `max_bookings` or lower the capacity. With `max_bookings` at 0, only windows with capacity 0 are full.
- **Missing or wrong rows:** a row that can't be read is skipped and named in the browser console. Without their rows, `lead_days` is 1, `days_ahead` is 30 and `max_bookings` is 0.
- **No open dates:** checkout says so, and the order can't be placed.
- **Sheet or text missing:** checkout shows the plain date field, and the browser console says why.

Connecting a real system is out of scope for the demo. These rules could come from one later:

| Rule | Could come from |
| --- | --- |
| lead_days | Equipment shipping times from a logistics API |
| closed_weekday, closed_date | Technician calendars for the region |
| window, capacity | Installer routes and the number of technicians on shift |
| max_bookings | Not needed: real bookings replace the simulated ones |

Such a service replaces `getInstallDates()` in `scripts/store-data.js`. It returns `[{ date: '2026-12-18', full: false, windows: [{ label: '8 am – 12 pm', full: false }] }]`, so the picker does not change. Real dates would also depend on the address.

## 5. Authored in DA

Authors edit these in DA as part of normal site work. They are not mock data and stay when Commerce is connected.

### Broadband labels (structured content)

Each plan's FCC broadband label lives in DA as structured content: one document per plan in `/products/`, made with the **Broadband label** schema ([docs/schemas/broadband-label.json](schemas/broadband-label.json), created in the Schema Editor as `broadband-label`). It is a schema of its own because the label is a legal disclosure, owned and reviewed apart from the marketing text. Each document holds:

- `sku` and `name`: which plan it is for. The store skips a document whose SKU is not the plan's.
- the label as Viasat publishes it, copied from "View Broadband facts" on buy.viasat.com: the title and headline, the contract term and terms link, the monthly and one-time fees as worded on the label (such as "$0 - $500"), typical speeds and latency, data included and the data policy (rich text), additional data charges, policy and support links, the support phone and the label ID.

Each document is named after the plan's URL key (`/products/essentials`, `/products/unleashed-max`). After loading the catalog, `getBroadbandLabels()` in `scripts/store-data.js` reads one document per plan from the structured content delivery service (`store-labels-url`, section 2). That needs no query index and, with `preview`, nothing published. A plan without a document, or whose document fails to load, is sold without a label, and the console says why.

The labels of the offered plans show side by side in one "Broadband label" section under the store, as on buy.viasat.com, and each plan card has a "View Broadband facts" link to its label. Each label follows Viasat's layout. Only the Monthly Service Fee and the "will be $X after N months" line come from the catalog, because those are the prices the cart charges. The fees are the label's own wording, not the cart's: a label lists every fee a customer may pay (a lifetime lease instead of the monthly one, installation from $0 to $500), and the cart charges only one of each. The sentences that are the same on every label (the speeds note, the FCC line, the headings) are `store-label-` keys in `/placeholders`. The data policy's rich text is cleaned before it shows: only paragraphs, lists, emphasis and https, mailto or tel links are kept.

This is the part that stays when Commerce replaces the catalog: Commerce owns prices, promotions and fees, and `urlKey` is a standard Commerce product field, so the same lookup keeps working.

Setup, done once: the org config's `editor.path` maps `/adobedrago/viasatinternet/products` to the structured content editor (`https://da.live/form#`). The store needs no query index of `/products/**`; one can be added for other uses.

### Store text

Every word the store shows, apart from the authored introduction and the product data, comes from the site's placeholders sheet: the DA sheet `/placeholders`, served at `/placeholders.json`. It has two columns, `Key` and `Text`, and the store's keys all start with `store-`. Authors change the wording in DA and preview the sheet; no code change is needed. Other blocks can add their own keys to the same sheet.

Text in `{braces}` is filled in by the store: `{address}`, `{price}`, `{term}`, `{months}`, `{name}`, `{plan}`, `{dates}`, `{choice}`. Keep the braces and the word inside them when rewording.

The keys the store needs are listed in `TEXT_KEYS` in `blocks/store/store.js`. If the sheet is missing, or any of those keys has no text, the store shows "Store unavailable", hides its address form and logs which keys are missing. That message is the only text written in the code, because it has to show when the sheet does not load. The `store-dates-` keys are only needed with `?dates=1`, and are listed in `DATES_TEXT_KEYS`: without them, checkout keeps the plain date field.

| Key | Text |
| --- | --- |
| `store-check-availability` | Check availability |
| `store-unavailable-title` | Store unavailable |
| `store-unavailable-text` | The store is unavailable right now. Please try again later. |
| `store-confirm-heading` | Please confirm your address |
| `store-confirm-recommended` | Recommended |
| `store-confirm-original` | Original |
| `store-confirm-edit` | Edit my address |
| `store-confirm-continue` | Continue |
| `store-coverage-found` | Coverage found |
| `store-coverage-found-text` | Viasat internet is available at {address}. |
| `store-not-available` | Not available |
| `store-not-available-text` | Viasat internet isn’t available at {address} in this demo. |
| `store-this-address` | this address |
| `store-need-zip-text` | We couldn’t find that address. Include your ZIP code, for example “450 Ranch Rd, Marfa, TX 79843”. |
| `store-need-street` | Add your street address |
| `store-need-street-text` | We filled in {place} from your ZIP code. Type your street address in front of it, then check availability again. |
| `store-plans-heading` | Choose your plan |
| `store-addons-heading` | Add to your plan |
| `store-no-addon` | No {name} |
| `store-included-with-plan` | Included with your plan |
| `store-per-month` | {price}/mo. |
| `store-promo` | for {term}, then {price} |
| `store-promo-free` | Free for {term}, then {price} |
| `store-promo-first-month` | the first month |
| `store-promo-months` | {months} months |
| `store-checkout-heading` | Checkout |
| `store-first-name` | First name |
| `store-last-name` | Last name |
| `store-email` | Email |
| `store-phone` | Phone |
| `store-service-address` | Service address |
| `store-change-address` | Change address |
| `store-install-date` | Preferred installation date |
| `store-dates-heading` | Choose an installation date |
| `store-dates-note` | These dates are simulated for this demo. |
| `store-dates-soonest` | Soonest available |
| `store-dates-full` | Full |
| `store-dates-more` | Show more dates |
| `store-dates-windows` | Choose a time window |
| `store-dates-none` | No installation dates are available right now. Please check back later. |
| `store-dates-required` | Choose an installation date |
| `store-dates-full-list` | Full: {dates} |
| `store-dates-chosen` | Chosen: {choice} |
| `store-dates-summary` | Installation |
| `store-demo-notice` | This is a demo. No order is placed and no information is sent. |
| `store-place-order` | Place demo order |
| `store-summary-heading` | Order summary |
| `store-included` | Included |
| `store-free` | Free |
| `store-total-flat` | Monthly |
| `store-total-month` | Month {month} |
| `store-total-months` | Months {from}–{to} |
| `store-total-after` | After {months} months |
| `store-total-after-one` | After the first month |
| `store-label-per-month` | {price}/month |
| `store-label-monthly-price` | Monthly Service Fee |
| `store-label-intro` | This Monthly Service Fee is an introductory rate. |
| `store-label-after` | Monthly Service Fee will be {price} after {months} months. |
| `store-label-contract` | Contract term |
| `store-label-terms` | Contract Terms and Conditions |
| `store-label-charges` | Additional Charges & Terms |
| `store-label-monthly-fees` | Monthly fees |
| `store-label-one-time-fees` | One-time fees |
| `store-label-speeds` | Speeds Provided with Plan |
| `store-label-download` | Typical download speeds |
| `store-label-upload` | Typical upload speeds |
| `store-label-latency` | Typical latency |
| `store-label-speeds-note` | Typical Speeds are the expected speeds during network congestion when you have not exceeded your plan’s data or usage thresholds. |
| `store-label-data` | Data included with Monthly Price |
| `store-label-data-charges` | Charges for Additional Data Usage |
| `store-label-network` | Network Management Policy |
| `store-label-privacy` | Privacy Policy |
| `store-label-support` | Customer support |
| `store-label-fcc` | Learn more about the terms used on this label by visiting the Federal Communications Commission’s Consumer Resource Center: |
| `store-label-fcc-link` | fcc.gov/consumer |
| `store-label-fcc-url` | https://www.fcc.gov/consumer |
| `store-plan-price-lock` | Plus, 2-year price lock guarantee*** |
| `store-price-lock-note` | ***The price lock guarantee applies only to the standard monthly internet service fee and the monthly equipment lease fee (in each case, before any promotional discounts) and excludes all taxes and surcharges. |
| `store-label-link` | View Broadband facts |
| `store-labels-heading` | Broadband label |
| `store-labels-intro` | At Viasat, we like to help our customers make informed decisions about their internet service. The Broadband Consumer Label program gives customers a better understanding of the service they're purchasing. These are the broadband facts for the internet plans Viasat offers at your address. |
| `store-labels-note` | *The Viasat Essentials plan requires a 24-month minimum service term. Viasat updates Typical Speed data within the Broadband Labels quarterly to ensure customers are aware of the most current expected speeds for their plans. If customers consistently experience speeds lower than those shown as the Typical Speeds for their plan, they should contact Viasat for further diagnostic assistance. |
| `store-total-due` | Due at installation |
| `store-idle-title` | Still thinking it over? |
| `store-idle-text` | Your plan is saved. Finish your order while it’s still here. |
| `store-idle-button` | Complete your order |
| `store-idle-dismiss` | Dismiss |
| `store-order-placed` | Your demo order is placed |
| `store-order-reference` | Reference: |
| `store-order-plan` | {plan} at {address} |
| `store-start-over` | Start over |

## 6. What gets replaced when Adobe Commerce is connected

Fill in the `commerce-*` and `headers` values in the site config and set `store-mode` to `commerce`. The store UI keeps working on the same `ProductView` objects. Then `/data/mock/` is deleted. Sending every visitor to the store is a separate step: set `store-entry` to `always`.

| Today (mock) | Replaced by | Notes |
| --- | --- | --- |
| `scripts/store-config.js` reading `/config.json` | `getConfigValue` and `getHeaders` from `@dropins/tools/lib/aem/configs.js` | Same names and arguments, so only the import changes |
| `getProducts()` mapping `/data/mock/store-products` rows to `ProductView` | Catalog Service query `products(skus: …)` on `commerce-endpoint` with the `headers.cs` headers | Same SKUs created in Commerce, same return shape |
| `price_regular` and `price_promo` | Commerce regular and final (special) price | |
| `promo_months`, `features`, `price_lock`, `highlight`, `badge`, `billing` | Commerce product attributes with the same names | Commerce has no built-in "first 12 months" term, so `promo_months` stays an attribute or becomes a cart price rule |
| `parent_sku` (EasyCare tiers) | A Commerce product with options (configurable or bundle) | Decide with the Commerce reviewer |
| `includes` and `required` | Bundle items or cart price rules | Decide with the Commerce reviewer |
| `excluded_regions` | Product attribute, or a rule on the service address's state | |
| `url_key` and `/products/{url_key}/{sku}` | Commerce URL key; product pages from the boilerplate's `product-details` block, with authored content from `/enrichment/` | Generated product pages are not part of #51 |
| `/data/mock/store-coverage`, read by `checkCoverage()` | Viasat's real availability service, and an address-validation service (such as USPS Addresses) for corrections, ZIP+4 and ZIP-to-city | Not part of Commerce. Each is an outside service with its own contract. The sheet's `zip4` column and the matching in `checkCoverage()` only imitate them. |
| Matching a typed address against test addresses, and the "Please confirm your address" step | A real address service with suggestions and a standardized (recommended) address | The confirmation step stays; only its recommended address comes from the service. The store's own address field can then be replaced by the site's address lookup. |
| `/data/mock/store-install-dates`, read by `getInstallDates()` | Viasat's scheduling service | Not part of Commerce. See "Installation dates" in section 4. |
| `sessionStorage` cart in `scripts/store-cart.js` | Cart drop-in (`@dropins/storefront-cart`) on `commerce-core-endpoint` | Needs the drop-ins installed. The idle notice keeps working the same way. |
| The `store-` keys in `/placeholders` | The drop-ins' own text, overridden through their `langDefinitions` | The plan, add-on and summary text stays in `/placeholders`; cart and checkout text moves to the drop-ins |
| `placeOrder()` shows a confirmation and sends nothing | Checkout drop-in or Viasat's order system | Payment and order placement need their own ticket and a privacy review |
| Broadband labels from the broadband label documents | One FCC Broadband Consumer Label per plan and address, from Viasat's systems | Required by law wherever a plan is sold. The demo's labels are authored per plan, not per address. See below. |

### Broadband labels

Since 2024 the FCC has required internet providers to show a Broadband Consumer Label for each plan wherever the plan is sold, including the checkout. buy.viasat.com shows one per plan with a "View Broadband facts" link on each plan card. The demo does the same: a link on each card to its label in one section under the store, built from the broadband label documents (section 5) and the catalog.

Labels depend on the address as well as the plan: the Unlimited Bronze, Silver and Gold 12 plans in Marfa, TX have their own labels. So they should come from Viasat's systems with the plan list, not be authored in DA. In Commerce they are usually a content fragment or a set of attributes per product.

The demo's labels are typed in from each plan's label on buy.viasat.com, one per plan (section 5, "Broadband labels"); a real store needs one per plan and address. The catalog's admin fee and monthly lease are the same figures, charged in the cart.

## 7. How to test

The `/store` page must first be authored in DA: one `store` block with a heading, a short paragraph and a link (any URL) whose text is the button label. Then run the site locally with `npx -y @adobe/aem-cli up` and open `http://localhost:3000/store`, or open the branch preview `feature-51-one-page-store-demo--viasatinternet--adobedrago.aem.page/store`. Type each address into the store's address field, press "Check availability", then press "Continue" to accept the recommended address.

Addresses that find plans:

| Type | Expected |
| --- | --- |
| `100 Main St, Ashford, AL 36312` | Essentials, Unleashed and Unleashed Max |
| `450 Ranch Rd, Marfa, TX 79843` | Unlimited Bronze, Silver and Gold 12 only |
| `79843` | "Add your street address", with Marfa, TX 79843 filled in; then type `450 Ranch Rd, ` in front |
| `450 Ranch Rd, Marfa` | The same as Marfa (matched by street and city, no ZIP) |
| `100 Main St Apt 4B, Durango, CO 81301` | Essentials, Unleashed and Unleashed Max, unit carried to checkout |
| `3500 Mesa Verde Rd, Kayenta, AZ 86033` | Essentials and Unleashed only |
| `7 Sawmill Rd, Quincy, CA 95971` | All plans, EasyCare Premium hidden |
| `200 Ridgecrest Dr, Bethel, AK 99559` | All plans, no EasyCare at all; Unleashed Max shows no included EasyCare |

Addresses that do not find a plan:

| Type | Expected |
| --- | --- |
| `100 Main St Unit 2, Ely, NV 89301` | Not available |
| `5 Mill Pond Way, Norway, ME 04268` | Not available |
| `123 Broadway, New York, NY 10006` | Not available |
| `1234 Market St, Philadelphia, PA 19107` | Not available |
| `1 Test Rd, Nowhere, KS 99999` | Not available (ZIP not in the sheet) |
| `1 Test Rd` | Not available, asks for a ZIP code |

From the URL, without using the address field:

- `/store?addressLine1=450%20Ranch%20Rd%2C%20Marfa%2C%20TX%2079843`: coverage found, and the address is removed from the URL.
- `/store?addressLine1=123%20Broadway%2C%20New%20York%2C%20NY%2010006`: not available.

Other checks:

- Type `450 Rnach Rd, Marfa, 99559` (a misspelled street and the wrong ZIP): the confirmation recommends 450 Ranch Rd, Marfa, TX 79843-2927. Continue gives Marfa's plans with the corrected address; Original gives the same plans with the address as typed; "Edit my address" puts focus back in the field. `450 Ranch Rd, Marfa, TX 79843-2927` shows the one address with no choice. `451 Ranch Rd, Marfa, TX 79843` is not matched.
- Pick Unleashed Max: EasyCare shows as included, not as a paid add-on. Pick EasyCare+ instead: it replaces the included EasyCare in the summary.
- Pick EasyCare, then EasyCare+: only one EasyCare tier stays selected.
- Change plan or add-ons: monthly (promotion), monthly (after promotion) and one-time totals update.
- Pick a plan, then leave the mouse and keyboard alone for 45 seconds: "Still thinking it over?" appears. Moving the mouse restarts the 45 seconds. "Complete your order" closes it and moves focus to the first checkout field; Escape or the close button dismisses it.
- Press "Place demo order" with empty fields: the order is not placed and focus moves to the first missing field.
- Reload the page after picking a plan: the address, plan and add-ons are still selected.
- Keyboard only: Tab reaches the plans, arrow keys change the plan, Space toggles add-ons, and every control shows a focus ring.
- At 375px wide the plans, add-ons and summary stack in one column with no sideways scrolling.
- Place an order: the confirmation says it is a demo, and the browser's network tab shows no request with the form data.
- Open `/store?dates=1` and pick a plan: checkout lists dates, soonest first. Pick one: the order summary shows the date and window, and so does the confirmation. Change a rule in the sheet and preview it: the dates change after a reload. Open `/store?dates=0`: the plain date field is back.
- On an existing page with an address lookup, with `store-entry: param`: without `?store=1`, "Check availability" still goes to buy.viasat.com. With `?store=1` it goes to `/store`.
- Open `/?store=1`, then go to the Plans page (the URL no longer has `?store=1`) and press "Get Viasat Unleashed Max": `/store` opens, and after an address check and Continue, Unleashed Max is selected. At Marfa, which has no Unleashed Max, nothing is selected. Open any page with `?store=0`: plan buttons go to buy.viasat.com again.
- On `/store`, with page metadata `Offers: off` and `Lookup: off`, scrolling shows no bar under the header.
- In the browser console, the products the store uses have the `ProductView` shape: `sku`, `name`, `price.regular.amount.value`, `price.final.amount.value`, `attributes`.
- Rename a sheet, or empty it, and preview: the store shows "Store unavailable" and the console says which sheet failed. Put it back afterwards.