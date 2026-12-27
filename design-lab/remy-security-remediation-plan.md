# REMY Security Remediation Plan — Proposal Only

**Branch context:** `design/remy-visual-directions-lab`
**Purpose:** prioritize source-verified security findings before any admin UI integration or release.
**Execution status:** planning only. No application code, secrets, Cloudflare settings, D1, R2, or production data were changed. No live production requests were sent.

## 1. Severity and priority

| Priority | Finding | Evidence in source | Risk | Required outcome |
|---|---|---|---|---|
| P0 / Critical | Admin management routes return before the broad session gate | `functions/api/[[path]].js`: site settings, CMS management, tour management CRUD/import branches precede the later `validSession` gate and do not check sessions locally. | Unauthenticated parties may read or alter site configuration, page content and tour catalogue, including delete/publish operations. | Every admin-only route rejects missing, invalid and expired sessions before touching data. |
| P0 / Critical | R2 inventory endpoint lacks authentication | `GET media/inventory` is handled before the broad gate and has no local `validSession` check. | Exposes internal object keys and storage metadata. | Require valid admin session; preserve read-only behavior and pagination. |
| P1 / High | `GET /api/me` always returns success | Dispatcher returns `{ok:true}` without checking cookie/session. | Admin UI may mistake an anonymous browser for an authenticated session; confusing UX and weak auth-state semantics. | Return 200 only for a valid session; otherwise 401 with no-store. |
| P2 / Medium | Tour import uses a distinct, narrower validation path | `POST /api/tours/import` does not visibly reuse `cleanMediaLinks`, `cleanPrivatePricing` or configured-destination validation. | Imported records may bypass rules enforced by the normal editor and create inconsistent content. | Reuse a shared validation function and reject invalid rows with an explicit per-row report. |
| P2 / Medium | Public health endpoint should be minimized and documented | `GET /api/health` exposes configuration booleans and operational status. | Configuration metadata may aid reconnaissance if unnecessary details are returned. | Expose only essential non-secret operational indicators; never include secret values, internal paths or detailed error text. |

## 2. Centralized route policy

Implement one explicit route policy near the start of the API dispatcher, before any protected handler can return.

### Public allow-list (confirm exact business need before retaining)
- `GET /api/health` — minimal status only.
- `GET /api/exchange-rate`.
- `GET /api/site-settings/public`.
- `GET /api/pages` — published English content only.
- `GET /api/pages/coverage` — non-sensitive coverage metadata only.
- `GET /api/tours/public` and any intended public tours listing.
- `GET /api/gallery` — public gallery only.
- `GET /api/hotels/see-breeze/media` — public gallery only.
- `GET /api/private-tour-quote` — selected quote only, rate-limited.
- `GET/HEAD /api/media/:key` and intended public media delivery.
- Public booking and service-request creation routes, with existing validation/rate limits.
- Login/logout/session bootstrap routes as explicitly designed.

Everything else should be protected by default unless a documented product requirement says otherwise. Do not simply move the current late gate without first classifying all routes and methods, because some routes are intentionally public and some use explicit checks.

### Admin-only routes to protect
- `GET/PUT /api/site-settings`.
- `GET/PUT /api/pages/manage`.
- `GET /api/tours/manage`.
- `POST /api/tours`, `PATCH /api/tours/:id`, `PATCH /api/tours/:id/visibility`, `DELETE /api/tours/:id`.
- `POST /api/tours/import`.
- `GET /api/media/inventory`.
- `POST /api/media/upload`.
- `GET/POST/PATCH/DELETE /api/gallery/manage...`.
- `POST /api/translations/tour`.
- `GET /api/media/imagekit-check` and `GET /api/media/imagekit-auth`.
- Service-request and booking management reads/updates.
- See Breeze gallery mutations.
- Any future admin diagnostics or destructive tools.

Use a single helper such as `requireAdminSession(request, env)` and ensure each protected handler is unreachable until it succeeds. Keep explicit checks only where they improve clarity; avoid inconsistent duplicate auth logic.

## 3. Session and browser behavior

1. Change `GET /api/me` to validate the signed `remy_admin_session` cookie using `validSession` and `SESSION_SECRET`.
2. Missing `SESSION_SECRET`, missing cookie, malformed token, invalid signature and expired token must all return 401 with `Cache-Control: no-store`.
3. Keep session cookie flags `HttpOnly; Secure; SameSite=Lax; Path=/`; review session rotation/logout behavior separately.
4. Ensure the login UI shows the sign-in screen on 401 and does not treat a generic network error as a successful session.
5. Preserve same-origin checks for state-changing browser requests. Treat them as CSRF defense-in-depth, not authentication.
6. Consider a deliberate CSRF token strategy if future cross-origin admin workflows are introduced; do not weaken the current Origin rejection.

## 4. Validation and data integrity

- Extract a single canonical tour payload validator used by create, update and import.
- Validate imported destination against configured destinations, EUR-only price rules, private-price tier overlap/bounds, media URL scheme/path, string lengths and slug uniqueness.
- Return structured import results: imported, skipped, rejected rows and safe row-level reasons. Avoid silently dropping invalid rows.
- Keep gallery reorder exact-membership checks and stale-write 409 behavior.
- Keep gallery record deletion separate from media-object deletion; any future physical deletion must be a separate explicit, authenticated operation with confirmation and reference checks.
- Preserve upload signature checks, byte caps, MIME allow-list and R2/D1 storage constraints.
- Keep ImageKit private keys server-side. Only short-lived signed upload authorization may reach the authenticated browser; never log or return the private key.

## 5. Staging-only verification plan

Do not run these tests against production. First provision an isolated Cloudflare Pages preview/staging environment with:
- a separate D1 database, seeded only with synthetic test records;
- separate session secret and admin credentials;
- a separate R2 bucket/prefix with disposable fixtures;
- no production customer, booking, guest-photo or private-tour data;
- no production ImageKit credentials unless a dedicated test account is available.

### Authorization matrix

| Test identity | Admin read endpoints | Admin write endpoints | Public endpoints |
|---|---|---|---|
| No cookie | 401 | 401; database/storage unchanged | Expected public response |
| Malformed/invalid cookie | 401 | 401; database/storage unchanged | Expected public response |
| Expired cookie | 401 | 401; database/storage unchanged | Expected public response |
| Valid admin session | 200 where data exists | Validated mutation succeeds | Expected public response |

Exercise every admin-only route, not just the login screen:
- site settings read/write;
- CMS read/save/draft/publish;
- tours list/create/edit/visibility/delete/import;
- R2 inventory;
- media upload;
- guest gallery list/add/reorder/delete;
- service requests and booking list/status;
- See Breeze gallery mutations;
- translation generation and ImageKit diagnostics/authorization.

### CSRF and input tests
- Foreign Origin on POST/PUT/PATCH/DELETE returns 403 and causes no mutation.
- Same-origin valid-session requests follow normal validation.
- Invalid payloads return 400/415/413/409 as appropriate and do not partially mutate data.
- R2 inventory pagination cannot escape the intended prefix and remains read-only.
- Import rejects malformed slugs, destinations, prices, pricing tiers, media and over-limit batches.
- Upload rejects MIME/signature mismatch, oversized and undersized payloads.
- Gallery reorder rejects duplicates, stale IDs, incomplete membership and cross-category IDs.

### UI regression checks
- Anonymous visit reliably shows sign-in.
- Invalid/expired session returns to sign-in without stale dashboard data.
- Valid admin can load each section and perform expected actions.
- No false “saved” toast when API rejects a request.
- Keyboard focus, mobile navigation, narrow viewport tables and reduced-motion behavior remain intact.

## 6. Safe rollout sequence

1. Confirm all route families and public exceptions against the complete dispatcher.
2. Implement route protection on an isolated branch only.
3. Add automated unit tests for the route policy and session validation.
4. Deploy to isolated staging with synthetic D1/R2.
5. Run the full authorization, CSRF, validation and admin UI matrix.
6. Review logs for accidental secrets or customer data.
7. Present a concise diff and test report for explicit approval.
8. Only after approval, prepare a production deployment plan and rollback procedure. Do not merge/deploy or alter production bindings without a separate explicit go-ahead.

## 7. Release gate

**Do not release the current admin build while the P0 authorization gaps remain unresolved.** The source review establishes missing checks in the dispatcher branches, but it does not establish whether any uninspected external deployment middleware adds protection. Verify the actual staging deployment after the code-level fix; do not probe production to resolve that uncertainty.

This document is a proposal. It does not authorize implementing the fixes, deploying, changing secrets, or touching production data.
