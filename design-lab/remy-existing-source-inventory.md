# REMY TRAVELS — Existing Source Inventory & Screen Mapping

**Inspection ref:** `design/remy-visual-directions-lab`  
**Inspected files:** `index.html`, `admin.html`, `README.md`, `functions/api/[[path]].js`, and the repository tree.  
**Purpose:** distinguish verified source structure from proposed design screens.  
**Safety:** read-only inspection only. No production deployment, merge, database access, or customer-record access was performed.

## 1. What is verified in the repository

The repository README describes a Cloudflare Pages application with static public pages, Pages Functions under `functions/api/`, D1 through the `DB` binding, and media storage through `FEATURED_MEDIA` with a `MEDIA` compatibility fallback. It documents manual booking confirmation and says online payments are not enabled. These are repository statements, not a fresh runtime configuration check.

### Public entry points found in the source tree

| Verified path | Source evidence / role |
|---|---|
| `/` | Main homepage in `index.html`; contains destination discovery, featured experiences, group tours, services, guides, guest trust/gallery and booking request UI. |
| `/tours/` | Tours index page. |
| `/destinations/{slug}/` | Static destination pages found for Cairo, Sharm, Dahab, Hurghada, St Catherine, North Coast, Jordan, Jerusalem, Lebanon and Tour Packages. |
| `/tours/{slug}/` | Many static experience pages found in the tree, including White Canyon, Blue Hole, Weshwash, Sinai, Petra, Cairo, Diving, Hotel, Airport, Private and other experience slugs. Treat the repository tree as the exact inventory; do not assume every slug is currently linked or published. |
| `/hotels/see-breeze/` | See Breeze hotel page. |
| `/guides/` and guide detail paths | Guide index plus Blue Hole/Abu Galum, Mount Sinai from Dahab and Sinai canyon safari articles. |
| `/booking-tracking.html` | Booking tracking page. |
| `/booking-policy/` | Booking policy page. |
| `/cancellation-refund-policy/` | Cancellation and refund policy page. |
| `/privacy-policy/` | Privacy policy page. |
| `/admin.html` | Admin Management Studio; source includes a sign-in view and authenticated workspace sections. |

The homepage source contains two forms: a trip enquiry form (`tripForm`) and a booking request form (`bookingForm`). The booking UI includes a booking mode choice, experience summary, guest name/contact/nationality, date, traveller count and notes, plus a confirmation panel with a reference and tracking link. This is a source-level observation, not a successful submission test.

## 2. Verified admin navigation and screen sections

The admin navigation in `admin.html` exposes these nine workspace sections:

| Navigation key | Visible label | Main source elements observed |
|---|---|---|
| `overview` | Overview | Booking pipeline, additional services, quick actions, summary stats |
| `tours` | Experiences | Tour search and filters, CSV export, bulk publish/hide, catalog import, tour editor and media/video controls |
| `bookings` | Bookings | Search, status/date filters, sorting, booking list and booking detail dialog |
| `services` | Requests | Service request list and service request detail dialog |
| `settings` | Site settings | Settings form and site configuration |
| `pages` | Page content | Managed page content form, English page preview and search-result preview |
| `media` | Media library | Upload, assets in use and R2 storage inventory |
| `ai` | AI Studio | AI service status and related controls |
| `appearance` | Dashboard colors | Dashboard theme and custom color controls |

Other verified admin source elements include login/logout, guest reviews gallery, client-photo controls, immersive visual integrations and destination/booking service-card controls. These appear within the existing admin document; this inspection does not assert their exact persistence behavior.

**Not found as separate top-level admin navigation screens:** dedicated Users & Roles, Audit Activity, Notifications, or Security & Integrations screens. They should remain future/proposed scope unless another verified source file or backend capability supports them. Do not represent them as existing features.

## 3. API route families identified in the Pages Function source

The main API router imports dedicated helpers for bookings, service requests, admin authentication, managed page content, site settings, media validation and tour translations. Route-string inspection identified these route families:

| Route family (relative to `/api/`) | Source-level purpose |
|---|---|
| `health` | Readiness/health response |
| `exchange-rate` | Currency reference conversion |
| `tours`, `tours/public`, `tours/manage` | Public tour data and managed tour operations |
| `bookings`, `booking-track` | Booking requests, admin list/status and public tracking |
| `service-requests` | Additional service request workflow |
| `private-tour-quote` | Private tour quote request |
| `login`, `logout`, `me` | Admin session lifecycle |
| `pages`, `pages/coverage`, `pages/manage` | Published and managed page content |
| `site-settings/public`, `site-settings` | Public and managed site settings |
| `gallery`, `gallery/manage`, `gallery/manage/order` | Guest gallery presentation and management |
| `media/inventory`, `media/upload`, `media/imagekit-check`, `media/imagekit-auth` | Media inventory, upload and optional ImageKit integration |
| `tours/import` | Tour catalog import |
| `translations/tour` | Tour translation draft support |
| `hotels/see-breeze/media`, `hotels/see-breeze/media/order` | See Breeze hotel gallery media management |

This table is a route-family index extracted from the router source. It is not a complete HTTP contract: methods, payload schemas, authorization requirements, status transitions and response shapes must be read from the specific handlers and shared route modules before any UI wiring.

## 4. Reconciliation against the proposed screen matrix

| Proposed screen / capability | Current source status | Safe next action |
|---|---|---|
| Home and destination discovery | Present in homepage source and static destination paths | Map each visible homepage section to its actual content source and CSS. |
| Destination detail | Static destination pages exist | Compare their templates and content consistency before consolidation. |
| Tours listing and detail | Tours index and many static tour pages exist; API has public and managed tour routes | Inventory actual tour slugs, linked state and group/private classification. |
| Booking request and tracking | Homepage booking form, booking tracking page and API route families exist | Inspect shared booking handlers and test only against isolated staging data. |
| Hotel and airport service pages | Hotel and airport tour paths exist; See Breeze has a dedicated page/media route | Confirm which forms submit as service requests and which are informational pages. |
| Guides and policy pages | Guide pages and three policy paths exist | Review factual content, canonical metadata and internal links. |
| Admin dashboard | Present | Map summary metrics to their actual data sources and loading/error behavior. |
| Admin experiences | Present | Verify CRUD fields, publishing safeguards, image/video upload and import behavior. |
| Admin bookings and requests | Present | Trace each displayed action to supported server transitions. |
| Admin page content and settings | Present | Identify exact editable keys and public rendering dependencies. |
| Admin media library | Present | Verify upload limits, storage binding selection, delete/replace behavior and access checks. |
| AI Studio and appearance | Present as UI sections | Verify enabled capabilities and whether controls persist; avoid assuming an AI provider is configured. |
| Users, roles, audit, notifications, integrations management | Not established as separate screens by inspected admin navigation | Keep out of the current implementation scope until source evidence confirms support. |

## 5. Source-level observations and risks to investigate

1. The homepage includes many CSS layers and JavaScript assets, including dedicated public editorial, immersive, rebrand, home identity, luxury, responsive and mobile card visibility styles. A cascade audit is needed before adding another global override.
2. The homepage source includes a dedicated mobile card visibility fix stylesheet. This is relevant to the previously reported issue with destination/tour card labels and overlap; it does not prove the issue is resolved at runtime.
3. The admin document is a large single HTML application with inline structure and several linked stylesheets. Changes should be narrowly scoped and regression-tested across all nine navigation sections.
4. Static page existence does not prove a route is linked, indexable, current, or successfully served in production.
5. The API router contains schema-aware validation and helper modules. Do not infer request payloads or status transitions from form field IDs alone.
6. The router source includes database table/column setup helpers. Do not execute these functions against production as part of design work.
7. The repository README documents automated quality workflows, including browser responsive checks, but no workflow was executed during this inspection.

## 6. Recommended next source-inspection sequence

1. Inspect the shared booking and service-request route modules to document exact request fields, validation and supported status transitions.
2. Inspect the tour-management and CMS route modules to map admin form fields to persisted fields without changing contracts.
3. Inspect the destination/tour templates and shared scripts to identify duplicated markup and the real source of card layout behavior.
4. Inspect the CSS cascade affecting destination/tour cards at mobile breakpoints, especially the existing mobile card visibility and responsive layout styles.
5. Review the GitHub Actions quality workflow and identify the safe checks available on the isolated branch.
6. Run automated checks only in the isolated branch. Authenticated end-to-end tests require a separate staging project, staging D1, staging secrets and isolated media storage as documented in the repository README.

## 7. Explicit limitations

- No browser session, production API, D1, R2, authenticated admin session or customer data was accessed.
- No actual booking or service request was submitted.
- No mobile screenshot or visual browser test was performed.
- No automated workflow was run.
- No production or main-branch file was changed.
- This report describes repository source at the inspected branch revision only; verify again before implementation.
