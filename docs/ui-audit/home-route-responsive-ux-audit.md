# RealEST Home Route: Responsive UX Audit

| Review detail | Value |
| --- | --- |
| Review date | 5 November 2026 |
| Route | `/` |
| Local environment | `http://localhost:3000/` |
| Audience | Product, Design, and Engineering |
| Status | First-pass audit of the home route; recommendations are for team review, not implemented changes. |

## Executive summary

The home route currently behaves like the same marketing landing page for signed-out and signed-in visitors. A signed-in test session was checked across the same five viewport sizes: the hero, search area, and four featured listings stayed the same; only the header changed to show the account control. The page does not yet give a signed-in property seeker a distinct, preference-led home experience.

The most important findings are:

- On 360–390 px phones, the hero is about 965–1,009 px tall. The featured section begins around 1,030–1,074 px down the page, so the first property does not appear in the initial viewport.
- The search field looks actionable, but its arrow button does not submit or navigate. Popular-search chips only copy text into the field.
- Property cards show a gradient block instead of listing photos. Availability and example amenities are hard-coded in the card component rather than read from each property.
- At 1,024 px, the grid switches to four columns and cards are about 230 px wide. Titles, locations, and property facts become cramped or truncated.
- A property-fetch error is treated like a legitimate empty result. The user sees “No geo-verified properties available yet” with no retry action.
- There was no horizontal overflow at the five tested widths. This is a good baseline; the main problems are hierarchy, usefulness, and data presentation.

**Recommended direction:** make `/` a property-discovery home first. Keep a compact, trust-building introduction for signed-out visitors; give signed-in buyers a distinct, useful feed; make the search submit; and use truthful, image-led cards that share the same behavior across property-browsing routes.

## Scope and review method

This document covers the home route and the first featured-property section only. It is the first slice of the broader UI walkthrough, not a complete audit of every route.

The review used:

- Five CSS viewport sizes: 360×800, 390×844, 768×1024, 1024×768, and 1440×900.
- A fresh signed-out browser context for the screenshot set, using the dark system theme and loaded property data. The optional-cookie choice was rejected only in that isolated capture context so the page underneath could be reviewed; the shared browser session was not changed.
- The already-open signed-in browser session for comparison. Account details are intentionally omitted from this document.
- Source inspection of the route and its components, plus a read-only browser console check. No console errors or warnings were present during the signed-in visual pass.

The signed-out screenshot set shows the page at the top and at the featured-property section. The first-visit cookie banner is included separately. The live signed-in comparison confirmed the same home content across the five widths, but the saved screenshot set is signed-out so no account identity or session data is embedded in the audit.

## Route and current behavior

### Route composition

In full-site mode, `app/page.tsx` renders this sequence:

1. `Header`
2. `HeroSection`
3. `FeaturedProperties`
4. `Footer`

If the app is running in coming-soon mode, `/` instead renders `ComingSoonHero`. This review was performed against the full-site home page visible at localhost.

The home server component reads the authentication user when authentication is enabled, but it does not use that user to choose different home content. A prior redirect block is commented out, and the same `HeroSection` and `FeaturedProperties` components are rendered without user or preference props. The header independently reads auth state and changes its controls.

### Signed-out and signed-in behavior

| Area | Signed out | Signed in | Audit result |
| --- | --- | --- | --- |
| Home content | Hero, search-looking control, static metrics, featured properties | Same hero, control, metrics, and featured properties | No buyer personalization or intent-based listing feed |
| Small-screen header | Hamburger menu; Log In and Sign Up are inside the menu | Profile control | Auth state changes the header, not the home experience |
| 768 px header | Log In and Sign Up appear; primary navigation remains collapsed | Theme and profile controls; primary navigation remains collapsed | Header behavior changes at the `md` breakpoint |
| 1024 px and wider | Primary navigation, theme, Log In, Sign Up | Primary navigation, theme, profile control | Full navigation appears at `lg` |

The signed-in session was visibly confirmed through the profile menu. Its identity is not reproduced here. In both states, the property results were the same four listings; the home route did not use the signed-in user's saved properties, recent searches, location preferences, or stated intent.

### Search behavior

The hero input stores text in local component state. The chevron button has no submit handler, form action, or navigation target. The “Modern Apartments,” “Exclusive Luxury Villas,” and “Event Spaces” chips update the input text only. As currently implemented, these controls suggest search behavior but do not start a search or show results.

### Featured-property data and cards

`FeaturedProperties` runs a client-side Supabase query for `properties` with `status = live` and `verification_status = verified`, then limits the result to four. It does not apply a visible sort, location filter, or signed-in preference. Each card links to `/property/{id}`.

The card renders a colored gradient in the image area, not the property's stored media. It hard-codes the status badge as “available” and creates the same example amenity set for every listing. The query's verified filter does not by itself make those other display values data-driven.

## Responsive observations

All measurements below came from the local page after the listings had loaded. “Featured begins” is the document Y position of the featured section, not a sticky-header-adjusted coordinate. No horizontal overflow was measured at any of the five sizes.

### 360×800 — small mobile

The hero is approximately 1,009 px tall and the featured section begins around 1,074 px down. The title wraps to three lines; the subtitle takes several more lines; the search placeholder is visibly clipped; the popular-search chips stack vertically; and the three metrics also stack vertically. The first property is therefore well below the opening screen. In the captured timed chat-greeting state, the chat prompt also overlaps the popular-search chips.

![Signed-out home hero at 360 by 800](screenshots/home-360x800-hero.jpg)

The featured section uses one column with a card width of approximately 328 px. The card is readable when reached, but its media area is a gradient rather than a property photograph. The separate detail capture shows that the timed chat greeting can cover content around the card.

![Featured section at 360 by 800](screenshots/home-360x800-featured.jpg)

![Mobile property-card detail and chat overlap](screenshots/home-360x800-property-card-detail.jpg)

### 390×844 — standard mobile

The hero is approximately 965 px tall; the featured section begins around 1,030 px down. The title remains three lines. The search placeholder still runs beyond the available width, the popular chips wrap across rows, and the metrics remain vertical. The property grid remains one column, with cards approximately 358 px wide. The chat greeting overlaps the lower property content in the captured state.

![Signed-out home hero at 390 by 844](screenshots/home-390x844-hero.jpg)

![Featured section at 390 by 844](screenshots/home-390x844-featured.jpg)

### 768×1024 — tablet portrait / breakpoint edge

The hero measures approximately 726 px and the featured section starts around 791 px down. The title now fits in two lines and the featured grid changes to two columns, with cards about 356 px wide. The section heading starts to enter the first viewport, but the listings remain lower on the page. The header shows authentication controls, while its main navigation is still collapsed because the desktop navigation begins at `lg`.

![Signed-out home hero at 768 by 1024](screenshots/home-768x1024-hero.jpg)

![Featured section at 768 by 1024](screenshots/home-768x1024-featured.jpg)

### 1024×768 — small desktop / landscape tablet

The hero measures approximately 738 px; the featured section starts around 803 px down, just beyond the initial viewport. The grid jumps directly to four columns, leaving cards about 230 px wide. At this width, the title and address truncation is pronounced, and bedroom/bathroom/area details and amenity chips compete for horizontal space.

![Signed-out home hero at 1024 by 768](screenshots/home-1024x768-hero.jpg)

![Featured section at 1024 by 768](screenshots/home-1024x768-featured.jpg)

### 1440×900 — desktop

The hero remains approximately 738 px tall, so its vertical structure does not shrink much compared with 1024×768. The featured section begins around 803 px down. Four cards are about 294 px wide and are more comfortable than at 1024 px, but titles are still clamped to two lines and some content is shortened. The chat greeting can cover the lower-right card area when it expands.

![Signed-out home hero at 1440 by 900](screenshots/home-1440x900-hero.jpg)

![Featured section at 1440 by 900](screenshots/home-1440x900-featured.jpg)

### First-visit consent overlay

The cookie banner is rendered from the global layout, so it can obscure the home route on a first visit. At 360 px, the overlay occupies most of the visible screen and the icon/title/close-button row leaves a narrow text column. “Accept All Cookies” is the strongest action visually; “Reject All” is much less prominent.

![First-visit cookie banner at 360 by 800](screenshots/cookie-consent-first-visit-360x800.jpg)

## Findings and recommendations

### H1 — The signed-in home is not meaningfully different

**Priority: P1 — product direction and discovery**

**What is there:** authentication changes the header, but the page body remains the same promotional hero and four featured listings. The route reads auth state but does not pass it into the home components or choose a different feed.

**Why it matters:** a returning buyer gets no visible continuation of their search. This misses the opportunity to help them resume browsing, refine their criteria, or see relevant homes immediately.

**Recommendation:** define a buyer home state that keeps search prominent but replaces the large promotional hero with a compact welcome/search block and a clearly labeled feed such as “Matches for your search” or “Recently listed near your chosen area.” Use explicit saved criteria or recent activity only where the product has permission and a clear user control. When no preference exists, fall back to the same trustworthy browse feed rather than showing an empty personalized area.

**Product decision:** confirm whether all signed-in `user` accounts are property seekers, and what should happen for owner, agent, and staff roles. Keep their management dashboards distinct; do not assume every authenticated account should receive a buyer feed.

### H2 — The hero delays the inventory and reads like a campaign landing page

**Priority: P1 — mobile-first hierarchy**

**What is there:** a trust badge, a large two-part headline, a long promotional subtitle, a search-looking control, three popular-search chips, three static metrics, decorative animated shapes, and a wave separator. On mobile, that content makes the hero taller than the viewport before any result appears.

**Recommendation:** make the opening section task-first and short:

1. One direct headline, such as “Find a verified home.”
2. A real location/intent search with an explicit Search action.
3. Compact Buy / Rent / Short stay options.
4. A small verified-listing trust cue.
5. Property results immediately after that.

As a working design target for review, make the first listing card visible within the initial 360×800 viewport. Move market metrics below the first results or remove them unless each claim has a current, traceable source. Keep decorative animation out of the primary task path unless it adds information.

### H3 — Search controls do not perform a search

**Priority: P1 — core interaction**

**What is there:** text entry changes local state, the chevron has no action, and popular-search chips only populate the field.

**Recommendation:** connect the control to the existing property-search route or a defined results view. Support keyboard Enter and the visible button equally; make the button label accessible (for example, “Search properties”); preserve the query in the URL so results can be shared and revisited. If a chip only fills a query, communicate that it is a suggestion and keep submission explicit.

### H4 — Property imagery and several card claims are not property-specific

**Priority: P1 — trust and listing quality**

**What is there:** the image container contains only a gradient. The availability badge is fixed to “available,” and the amenity list is built from the same demonstration values for each card.

**Recommendation:** render the property's selected cover image with a stable aspect ratio, a meaningful alternative description, lazy loading below the fold, and a designed missing-image fallback. Derive verification, availability, and amenities from the listing data. Do not show “available” or a facility unless its source field supports that claim. Keep the same badge meaning and ordering on home, explore, buy, and rent cards.

### H5 — Four columns at 1024 px make property cards too narrow

**Priority: P1 — responsive card readability**

**What is there:** the card grid uses one column by default, two from `md`, then four from `lg`. At 1024 px, the four-card layout yields roughly 230 px cards; at 1440 px they grow to about 294 px.

**Recommendation:** use a card minimum width rather than switching to four columns at the first `lg` pixel. A reasonable starting point to review is one column below 768 px, two columns from 768–1023 px, two or three from 1024–1279 px, and up to four only when each card remains at least about 270–280 px wide. Validate at intermediate widths as well as the five audited sizes.

### H6 — Query failure and a genuinely empty result look the same

**Priority: P1 — operational clarity / P2 — presentation**

**What is there:** the Supabase error value is not handled. If the query fails, `properties` remains empty and the page displays the normal “No geo-verified properties available yet” message. There is no retry action. The empty state itself was not observed during this pass because four listings loaded successfully; this finding is confirmed from the component logic.

**Recommendation:** keep empty and error states separate. For an empty result, explain that there are no matching listings and provide a useful next action such as broadening the search. For a fetch error, show a concise inline message (“We couldn’t load properties”) with Retry, preserve the rest of the page, and log the underlying error for engineering. Do not tell the user that inventory is empty when the service actually failed.

### H7 — Loading placeholders do not match the finished property card

**Priority: P2 — consistency and perceived performance**

**What is there:** while loading, the component renders four generic 320 px pulse blocks in the same responsive grid. They do not reserve the final card's image, price, location, or amenities structure. This state is code-inspected; the screenshot set was captured after the data loaded.

**Recommendation:** use a card-shaped skeleton that preserves the final image ratio and text/action positions. Keep the number of placeholders appropriate to the viewport. Mark the region busy for assistive technology, and avoid making the loading transition change the section's layout dramatically.

### H8 — The timed chat greeting competes with the property content

**Priority: P2 — overlay behavior**

**What is there:** the chat launcher is visible in the live page. In the captured expanded-greeting state, its prompt overlaps mobile search suggestions and parts of listing cards; on larger screens it can sit over the lower-right card.

**Recommendation:** keep the collapsed launcher clear of primary controls and card text. Delay or suppress the greeting while a user is interacting with search or a listing, and ensure the expanded panel has a clear close action and does not cover the listing's primary information at mobile widths. Verify the same behavior at the site's other routes.

### H9 — First-visit cookie banner is too dominant on mobile

**Priority: P2 — first-visit experience**

**What is there:** the fixed banner takes up most of the 360×800 viewport. Its side-by-side icon, message, and close control constrain the message to a narrow column. The accept action has strong primary styling while reject is visually quiet.

**Recommendation:** reflow the content on mobile: title and close control in one row, explanatory text at full width below, then clearly labeled actions. Give Accept and Reject comparable prominence and tap size; keep Manage Preferences available without making it the only discoverable alternative. Make the overlay dismissible without hiding important context or trapping the user.

### H10 — Small content inconsistencies reduce confidence

**Priority: P2 — content quality**

- Correct “Seemlessly” to “Seamlessly” in the hero.
- Give the search icon button an accessible name and the mobile menu button a clear accessible label.
- Verify the “10K+,” “50K+,” and “99.9%” claims against an owned source before displaying them as facts. If the numbers are static campaign copy, label and maintain them accordingly.
- Add a “View all properties” action after the four featured cards so users can continue to the full inventory.

## Proposed property-display contract

Use one shared property-card pattern across `/`, `/explore`, `/buy`, and `/rent`. The exact wording can vary by route, but the same information should have the same order and behavior.

1. **Photo:** real listing cover image, fixed aspect ratio, stable fallback, and appropriate alt text.
2. **Truthful badges:** verification and availability derived from listing fields; avoid duplicate or contradictory status labels.
3. **Title and price:** title up to two lines; price prominent and frequency explicit (night, month, or year as applicable).
4. **Location:** one readable line, with the full location available on the detail page.
5. **Core facts:** bedrooms, bathrooms, and area where the listing supplies them; hide unavailable facts instead of inventing values.
6. **Amenities:** show only the two or three most decision-useful items, followed by a consistent “+N” affordance for the rest.
7. **Actions:** card opens the same detail route; save/favorite is a separate, consistently placed, keyboard-accessible action with an explicit label.

On phones, prefer one compact, full-width card per row with its content easy to scan. At larger widths, add columns only while the card preserves the minimum readable width. Do not make the card shorter by hiding price, location, or verification; reduce decorative and secondary content first.

## Recommended state behavior for this route

| State | Current behavior | Recommended consistent behavior |
| --- | --- | --- |
| Loading | Four generic pulse blocks; no final-card structure | Card-shaped skeletons that preserve image and text dimensions; region marked busy |
| Success | Up to four linked cards | Show the same card contract used elsewhere and a clear “View all” route |
| Empty | “No geo-verified properties available yet” | State that inventory is empty or no criteria matched; offer a next step |
| Error | Query error is discarded and falls through to the empty state | Distinct inline service-error message, retry action, and engineering log |
| Search submission | No submit behavior | Search button and Enter produce the same results and URL state |

Buttons that perform the same action should use the same visual hierarchy, loading/disabled behavior, accessible name, and success/error feedback. Apply this rule to search, retry, save, and “View all” actions across the app.

## Suggested team decisions

1. Should signed-in individual users land on a preference-based property feed, or on the same broad inventory with a personalized section above it?
2. Which preference signals are in scope: explicit saved criteria, recent searches, saved properties, or chosen area? How can a user edit or clear them?
3. What should `/` show for owner, agent, and staff roles? Should the route remain a buyer marketplace for everyone, or provide role-aware entry points while preserving their dashboards?
4. What backend fields are authoritative for “geo-verified,” “available,” property photos, and amenities?
5. Who owns the ranking of the first four listings, and what is the user-facing “View all” destination?
6. Which source owns the three hero metrics, and should they be removed until their data is current and verifiable?

## Implementation references

- `app/page.tsx:8–47` — app-mode check and route composition; auth-specific redirect is commented out.
- `components/marketing/HeroSection.tsx:15–24, 46–99, 101–127` — hero copy, search state, suggestion chips, and static metrics.
- `components/property/FeaturedProperties.tsx:38–59` — property query and loading state.
- `components/property/FeaturedProperties.tsx:61–95` — generic loading skeleton.
- `components/property/FeaturedProperties.tsx:130–145` — empty state and responsive grid breakpoints.
- `components/property/FeaturedProperties.tsx:146–239` — card, gradient-only media area, fixed status, and demonstration amenities.
- `components/layout/Header.tsx:24–73, 75–145` — auth-aware header controls and responsive navigation breakpoints.
- `components/providers/AuthProvider.tsx:19–49` — client auth state exposed to the header.
- `components/shared/CookieBanner.tsx:42–73, 144–205` — consent persistence and first-visit banner layout/actions.
- `app/layout.tsx:208` — cookie banner is mounted from the global layout.

## Screenshot files

The screenshots referenced above are stored in `docs/ui-audit/screenshots/`. For a Confluence handoff, upload the Markdown file and its screenshot folder together, or attach the JPGs to the Confluence page and update the image references to the corresponding attachments.

## Next audit slice

Compare the property-search experience and card behavior on `/explore`, `/buy`, and `/rent` against the contract in this document. Then continue through property details and the signed-in buyer journey (favorites, inquiries, and profile preferences) so the home-feed recommendation can be reviewed as a complete user path.
