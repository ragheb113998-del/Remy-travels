# REMY Admin Remaining Contracts Review

**Scope:** source-only review of the existing admin UI and API dispatcher on `design/remy-visual-directions-lab`.
**Status:** static source inspection; no browser session, API request, database, R2, or production operation was performed.
**Confidence labels:** Verified = directly matched in the inspected UI and route source; Partial = route behavior inspected but caller/contract only partly traced; Unknown = not established by source inspected in this pass.

## 1. UI action → endpoint contract map

| Admin action / UI area | UI call | API contract observed | Validation / authorization | Status |
|---|---|---|---|---|
| Dashboard AI diagnostics | `GET /api/health` | Returns service, D1 reachability/configuration, admin/session configuration, media and ImageKit configuration; UI reads `workersAiConfigured`. | Public health/diagnostic response; no session check in this branch. Verify that only non-secret booleans/status are exposed in the complete response. | Partial |
| Dashboard entry check | `GET /api/me` | Returns `{ok:true}` unconditionally in the dispatcher. | No session validation. The UI `check()` therefore cannot establish that an admin session is valid; later protected calls may fail with 401. | **Verified UI/session-state defect** |
| Site settings load | `GET /api/site-settings` | `getManagedSiteSettings` reads and returns every row in `site_settings`. | Route occurs before the dispatcher’s broad session gate and has no local session check. | **Verified authorization gap** |
| Site settings save | `PUT /api/site-settings` | `saveManagedSiteSettings` accepts a settings object and persists allow-listed keys. | Input validation exists for destinations, image/video paths, booleans and string lengths, but route occurs before the broad session gate and has no local session check. | **Verified authorization gap** |
| Destination/service cards save | `PUT /api/site-settings` | Same settings writer; destinations list capped at 13, unique slug/name, media URL constrained to `/api/media/`, active/sort order normalized. | Same missing route-level session check. | **Verified authorization gap** |
| English CMS load | `GET /api/pages/manage` | `listManagedPages` returns English CMS records and translation-origin metadata. | Route occurs before the broad session gate; no local session check. | **Verified authorization gap** |
| English CMS save/publish | `PUT /api/pages/manage` | Saves one page key, English language only, draft/published status; requires title, description, intro; published page also requires body. | Content validation exists, but route occurs before the broad session gate and has no local session check. | **Verified authorization gap** |
| CMS tour selector | `GET /api/tours/manage` | Returns all tour rows including IDs, slugs, prices, active state, image/video URLs and private-pricing tiers. | Route occurs before the broad session gate; no local session check. | **Verified authorization gap** |
| Experience catalogue load | `GET /api/tours/manage` | Same complete management catalogue. | Same missing session check. | **Verified authorization gap** |
| Experience create | `POST /api/tours` | Inserts tour; validates name, EUR price symbol, media links, private-price tiers and configured destination. | Route occurs before the broad session gate; no local session check. | **Verified authorization gap** |
| Experience edit | `PATCH /api/tours/:id` | Updates tour content, price, destination, media, visibility, private pricing. | Validation exists; no local session check before returning from this route. | **Verified authorization gap** |
| Experience visibility | `PATCH /api/tours/:id/visibility` | Requires boolean `active`; updates row by numeric ID. | Boolean validation exists; no local session check before returning from this route. | **Verified authorization gap** |
| Experience delete | `DELETE /api/tours/:id` | Deletes row by numeric ID. | No explicit session check in route. | **Verified authorization gap** |
| Catalogue import | `POST /api/tours/import` | Accepts up to 100 tour records; sanitizes slug/name and image URL list; insert-ignore. | No explicit session check in route. | **Verified authorization gap** |
| R2 inventory scan | `GET /api/media/inventory?limit=1000&cursor=...` | Lists object key, size, upload time, ETag and content metadata under `remy-travels/`; read-only, paginated, max 1000/page. | Located before the broad session gate and contains no local session check. Requires R2 binding. | **Verified authorization gap** |
| Media upload | `POST /api/media/upload` | Raw supported image/video upload; size/type/signature checks; R2 or constrained D1 fallback. | Explicit `validSession`; rate limit 15/min; MIME and byte validation. | Verified protected |
| Guest gallery load/manage | `GET/POST /api/gallery/manage`, `PATCH /order`, `DELETE /:id` | Read/add/reorder/remove gallery records; media files retained on record deletion. | These routes are after the broad session gate. Category, URL, UUID, duplicate and exact-order membership validation exists. | Verified protected by dispatcher gate |
| See Breeze gallery | `GET /api/hotels/see-breeze/media`; POST/PATCH/DELETE mutations | Public list; protected add/replace/reorder/delete; media URL restricted to same-origin REMY media. | Mutations explicitly validate session; list intentionally public. | Verified |
| Translation generation | No active admin UI control found; UI states English-only and disabled. | `POST /api/translations/tour` creates non-English drafts through Workers AI; validates source and output, preserves published/manual rows, performs compare-and-swap writes. | Route is after the broad session gate; additionally rate-limited to 10/min. UI currently does not expose it. | Verified route; UI dormant |
| ImageKit key diagnostic | No active control located in the inspected UI excerpts. | `GET /api/media/imagekit-check` tests private-key acceptance against ImageKit and returns format/configuration/status metadata. | Route is after the broad session gate; rate-limited to 3/min. | Verified route; UI caller unknown |
| ImageKit upload authorization | No active control located in the inspected UI excerpts. | `GET /api/media/imagekit-auth` returns short-lived signed upload token (10-minute expiry), public key and folder. | Explicit session validation; rate-limited to 20/min; no-store response. | Verified route; UI caller unknown |
| Private tour quote (public booking UI) | UI caller not fully traced in this pass. | `GET /api/private-tour-quote?slug=...&guests=...`; returns only selected tier amount/currency/guest count, never complete tier schedule. | Valid slug, guests 1–20; rate-limited to 12/min; only active tours. Public by design. | Partial |
| Public settings / public gallery / published pages | Public site calls corresponding public read routes. | `GET /api/site-settings/public`, `GET /api/gallery`, `GET /api/pages`. | Public responses are deliberately filtered/published-only; gallery pagination 1–24. | Verified route shape |

## 2. Authorization boundary observations

The API dispatcher begins with a same-origin check for state-changing methods when an `Origin` header is present. This is a useful CSRF layer, but it is **not authentication** and does not replace a session check.

The broad `validSession` gate appears only after several routes have already returned. Therefore it does not protect earlier route branches. In particular, the following are source-verified gaps:
- `GET/PUT /api/site-settings`
- `GET/PUT /api/pages/manage`
- `GET /api/tours/manage`
- `POST /api/tours`
- `PATCH /api/tours/:id`
- `PATCH /api/tours/:id/visibility`
- `DELETE /api/tours/:id`
- `POST /api/tours/import`
- `GET /api/media/inventory`

The `GET /api/me` response is unconditional `{ok:true}`; the admin login bootstrap can consequently reveal the dashboard shell without proving a valid session. Protected API calls still reject invalid sessions where checks exist, but the UI check itself is not an authentication test.

The broad gate does protect the guest-gallery management and translation branches that appear after it. Do not incorrectly classify those as unauthenticated merely because they lack an inline `validSession` call.

## 3. Validation and data-integrity notes

- Site settings writer allow-lists persisted keys and performs field-specific checks. It does not make an unauthenticated write safe.
- Tour create/update validate EUR formatting, media URLs and private pricing. The import route has a separate, narrower validation path and does not visibly reuse the full create/update validation. It accepts only HTTPS image URLs in the inspected branch, whereas the regular tour editor supports REMY relative media paths and HTTPS links.
- Gallery reorder endpoints compare the submitted IDs to the exact current membership and return 409 on stale/incomplete lists. Gallery record deletion deliberately retains the underlying media object.
- ImageKit diagnostics do not return the private key itself; upload authorization is explicitly session-protected.
- The public private-tour quote endpoint reveals only a selected quote, not the full private-price tiers.
- R2 inventory is read-only, but object keys and storage metadata can still disclose internal asset naming and inventory details. Restrict it to authenticated administrators.

## 4. UI and persistence notes

- Dashboard appearance is saved in browser `localStorage` under `remy-studio-colors`; it is a local preference, not a website setting.
- AI Studio currently reports Cloudflare AI health and explicitly says multilingual translation generation is disabled. The translation API remains present server-side and should be treated as dormant/admin-only functionality, not as a live UI feature.
- Media library composes data from tours, settings, guest galleries and See Breeze gallery; R2 inventory is a separate read-only scan.
- Source inspection confirms event handlers and fetch calls, not successful runtime persistence or correct behavior against a deployed environment.

## 5. Not established in this pass

- Runtime behavior, browser rendering, mobile interactions, actual deployed API responses, D1 schema state, R2 object inventory and Cloudflare binding configuration.
- Whether an outer deployment-level middleware not present in this inspected function file applies additional protection. No such protection is established by this source review; the dispatcher itself has the gaps listed above.
- Exact current UI callers for private-tour quote and ImageKit endpoints.
- Whether the public health response contains only the non-secret fields observed in the inspected excerpt; review the complete response before changing its exposure policy.

## 6. Recommended next step

Treat the authorization findings as a release blocker. Before any functional or visual rollout:
1. Add a centralized authentication guard before every admin-only route, with an explicit allow-list for public endpoints; do not rely on a late broad gate.
2. Require a valid session for R2 inventory and all management reads/writes.
3. Make `/api/me` return 401 unless the session is valid, and make the admin UI login bootstrap depend on that result.
4. Preserve the intentional public endpoints (public site settings, public pages, public gallery, published tours, health with minimal non-secret fields, private quote).
5. Add isolated staging tests for anonymous, invalid-session and valid-session requests, including state-change attempts and CSRF-origin cases.
6. Re-run UI contract tests after route protection is corrected.

No code or production configuration was changed during this review.
