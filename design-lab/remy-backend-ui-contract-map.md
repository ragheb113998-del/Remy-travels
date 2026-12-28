# REMY TRAVELS — Backend / Admin UI Contract Map

**Branch:** `design/remy-visual-directions-lab`  
**Scope:** source-only inspection of the branch's `admin.html`, `functions/api/[[path]].js`, and shared route modules. No runtime requests, database access, storage access, or production changes were performed.

## Evidence labels
- **Verified** — directly visible in the inspected UI handler and/or server route.
- **Partial** — one side of the contract is visible, or the mapping is incomplete.
- **Unknown** — requires additional source/runtime evidence; do not infer a payload or outcome.

## 1. Bookings

| Admin/public control | Client handler and request | Server behavior / validation | Result |
|---|---|---|---|
| Public tour booking form | Homepage `bookingForm` submits to `POST /api/bookings`; admin wrapper `api()` uses same-origin credentials. Exact full field-to-control serialization needs a dedicated homepage form pass. **Partial** | `createBooking`: rate limit 8; requires name, contact, service, nationality and valid future date; length caps; guests integer 1–20; language allowlist; optional pickup/duration/budget/notes are truncated. | Inserts booking row; returns `201 {ok, bookingCode, id}`; reference format `RT-` plus 32 uppercase hex characters. **Verified** |
| Booking list / overview | `loadBookings`, `loadOverview`, booking polling call `GET /api/bookings`. | Dispatcher explicitly requires valid admin session; returns up to 500 newest rows and latest WhatsApp status fields. | Admin list refreshes; no pagination beyond the 500-row server cap is visible. **Verified** |
| Booking status selector | `window.setStatus(id,status)` → `PATCH /api/bookings/:id`, JSON `{status}`. | Explicit session gate; allowed values: `new`, `pending`, `confirmed`, `cancelled`, `completed`; missing row → 404. | Updates status and `updated_at`; returns `{ok:true}`. **Verified** |
| Booking filters/details/export | Search, status/date filters, sort, detail dialog and CSV export operate on the loaded in-memory booking list. | No additional endpoint is invoked for these view operations. | Client-side only; bounded by the server's 500-row response. **Verified** |

## 2. Additional service requests

| Admin/public control | Client handler and request | Server behavior / validation | Result |
|---|---|---|---|
| Public hotel / transfer / airport / custom-trip request | Public form submission uses `POST /api/service-requests`. Exact field controls and all request-specific details require a separate public-page serialization pass. **Partial** | `createServiceRequest`: rate limit 8; allowed request types `hotel`, `transfer`, `airport`, `custom_trip`; name/contact required and length-capped; details must be an object; hotel contact must normalize to international E.164-like format. | Inserts request; returns `201 {ok, requestCode, id}`; request reference is `RS-` plus 32 uppercase hex characters. Details JSON is capped at 5,000 characters. **Verified** |
| Service request list / overview | `loadServices` / `loadOverview` → `GET /api/service-requests`. | Explicit valid-session check; returns up to 500 newest requests. | Admin list and summary are populated. **Verified** |
| Service status selector | `window.setServiceStatus(id,status)` → `PATCH /api/service-requests/:id`, JSON `{status}`. | Explicit valid-session check; allowed values match booking statuses; missing row → 404. | Updates status and timestamp; returns `{ok:true}`. **Verified** |
| Request detail / WhatsApp / CSV | Detail dialog parses stored `details`; search/filter/sort/export operate on loaded rows. WhatsApp link is rendered only when a usable number is present. | No write endpoint for viewing/exporting. | Client-side display/export. **Verified** |

## 3. Experience (tour) catalogue

| Admin control | Client handler and request | Server behavior / validation | Result |
|---|---|---|---|
| Experience list/editor load | `loadTours()` → `GET /api/tours/manage`. | Reads tour columns including destination, section, active, order, media, private pricing. | Returns `{tours:[...]}`. No explicit session check appears in this route branch. **Verified observation; authorization concern below** |
| Create experience | `tourForm.onsubmit` builds name, slug, price, duration, category, section, destination, order, description, active, images, video and private-pricing fields; → `POST /api/tours`. | Requires name; validates EUR price marker; validates media links/private pricing; destination must exist; normalizes slug. | Inserts tour and returns `201 {ok,id}`; duplicate/insert conflict returns 409. **Verified** |
| Edit experience | Same form handler → `PATCH /api/tours/:id`. | Same core validation; updates tour fields and timestamp. | Returns `{ok:true}`. **Verified** |
| Publish/hide toggle and bulk actions | `toggleTour` / `bulkSetTourVisibility` → `PATCH /api/tours/:id/visibility`, JSON `{active:boolean}`. | Requires boolean; updates active flag; 404 if tour not found. | Returns `{ok:true,active}`. **Verified** |
| Delete experience | `deleteTour` → `DELETE /api/tours/:id` after browser confirmation. | Deletes row by ID; route returns `{ok:true}`. No explicit session check appears in this route branch. | Permanent record deletion; no soft-delete behavior shown. **Verified** |
| Catalog import | Client fetches static `/tour-catalog.json`, then → `POST /api/tours/import`. | Import route exists; full validation and access control were not fully traced in this pass. | UI reports imported count and says existing records are preserved. **Partial** |
| Tour image/video upload | Client uploads raw file → `POST /api/media/upload`; then stores returned `/api/media/` URL in tour payload. | Explicit session check and rate limit; image/video MIME and byte limits; requires configured media storage for video. | Returns media URL/resource type; upload is a separate operation from saving the tour. **Verified** |

## 4. Website settings and destination cards

| Admin control | Client handler and request | Server behavior / validation | Result |
|---|---|---|---|
| Settings form | `loadSettings()` → `GET /api/site-settings`; `settingsForm.onsubmit` → `PUT /api/site-settings`, JSON `{settings}`. | GET returns stored settings. PUT accepts allowlisted keys; destination list max 13, unique slug/name, image URL restricted to REMY media paths; language forced to English; featured-video visibility must be boolean; hero/video URLs must be REMY media paths. | Upserts each supplied allowlisted setting; returns `{ok:true}`. **Verified** |
| Destination cards editor | Save handler sends `settings.destinations` through the same PUT route. | Validates slug uniqueness and destination card structure; normalizes description, image, active and sort order; adds service kind for the three known service slugs. | Public settings reader appends missing required service cards when destinations is an array. **Verified** |
| Admin settings authorization | The inspected `site-settings` GET/PUT dispatcher branches contain no explicit `validSession` check. | Whether a higher-level guard wraps these branches is not established by the reviewed excerpts. | **Security review required before relying on admin-only protection.** |

## 5. Page content / English CMS

| Admin control | Client handler and request | Server behavior / validation | Result |
|---|---|---|---|
| CMS page list | `loadPages()` → `GET /api/pages/manage`; it also loads `GET /api/tours/manage` to add tour pages to the selector. | Lists English page rows and computes translation-origin metadata where available. | Returns `{pages:[...]}`. **Verified** |
| CMS editor save | `pageContentForm.onsubmit` sends `page_key`, `language:'en'`, `title`, `description`, `intro`, `body`, `status` → `PUT /api/pages/manage`. | Valid page key; English only; status draft/published; title/description/intro required; published page requires body; field length caps. | Upserts page content and returns `{ok:true,page_key,language,status}`. **Verified** |
| Public page read | Public route `GET /api/pages?slug=...`. | Validates key; returns only English published page content. | `{page: row|null}`, cache headers included. **Verified** |
| CMS authorization | The inspected `pages/manage` GET/PUT dispatcher branches contain no explicit `validSession` check. | A higher-level guard was not established in this pass. | **Security review required before relying on admin-only protection.** |

## 6. Authorization observations requiring priority review

1. **Verified explicit gates:** booking list/status, service-request list/status, and media upload branches call `validSession`. Login is rate-limited and checks configured admin secrets.
2. **Potentially critical gap:** the inspected dispatcher branches for `GET /tours/manage`, tour create/edit/delete, tour visibility, `GET/PUT /site-settings`, and `GET/PUT /pages/manage` do not show an explicit `validSession` check. The same applies to the observed tour import branch. This is a source-level finding, not a live exploit test.
3. Before changing UI or relying on these operations, inspect the complete dispatcher entry path and deploy a dedicated isolated staging test to establish whether a global authorization wrapper exists. If none exists, add server-side authorization to every admin mutation and sensitive admin read; do not rely on hiding the admin UI or client-side login.
4. Review logout/session behavior and CSRF protections as a separate security task. No claim is made here that these have been tested.

## 7. Gaps / unknowns

- The exact public homepage form-to-payload mapping for every booking field, and each service landing-page form's details schema, needs a focused UI-source pass.
- Exact field-by-field tour editor markup and all private-pricing constraints should be checked against the full route helper functions and automated tests before any form redesign.
- The route-level tour create/edit/import validation was sampled; full validation branches and error mappings still need a complete pass.
- Media/gallery management, hotel gallery ordering, AI Studio, translations, and settings sub-panels have additional endpoints outside this map.
- No live session, browser behavior, D1 schema state, R2 binding, API response, upload, email/WhatsApp delivery, or customer record was tested.
- The source code's existence does not prove that a production route is deployed or currently functioning.

## 8. Recommended next sequence

1. Resolve and verify admin authorization boundaries in source before connecting redesigned controls.
2. Complete the public booking/service form payload map and the remaining tour/gallery/media endpoint contracts.
3. Build a disposable staging environment with separate Pages project, D1 database, media bucket and secrets; run automated contract tests there only.
4. Then implement UI bindings against verified contracts, preserving existing API payloads and statuses unless an explicit migration is approved.
