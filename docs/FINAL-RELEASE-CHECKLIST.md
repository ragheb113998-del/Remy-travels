# REMY TRAVELS — Final Release Checklist

This checklist separates checks already covered by automated production smoke tests from the remaining authenticated staging checks. Do not mark an item complete without evidence from the relevant environment.

## Release baseline

- [x] English is the intended primary language for the current public site and admin studio.
- [x] Booking flow is request-only with manual confirmation; no online payment is enabled.
- [x] Production public pages, robots.txt and sitemap.xml returned HTTP 200 in the latest recorded production smoke run.
- [x] All 56 sitemap URLs returned HTTP 200 in that run.
- [x] Public API response shape checks passed for tours, home page content, public settings and exchange rate.
- [x] Tour catalogue and database matched: 52 active tours, with no missing or extra slugs.
- [x] Published numeric tour prices were EUR-only in the recorded audit.
- [x] Unauthenticated requests to protected admin APIs were rejected.
- [x] Cross-origin state-changing request and malformed session-cookie checks passed.
- [x] Automated syntax, unit, SEO/JSON-LD, internal-link, sitemap and Chromium responsive checks passed.
- [x] Latest recorded GitHub Actions quality and production smoke runs completed successfully.

Evidence:
- Quality workflow: https://github.com/ragheb113998-del/Remy-travels/actions/runs/48785752734
- Production smoke workflow: https://github.com/ragheb113998-del/Remy-travels/actions/runs/48785752843

## Required before final sign-off

### 1. Isolated staging environment

- [ ] Create a separate Cloudflare Pages staging project or an explicitly isolated preview environment.
- [ ] Create a new staging-only D1 database; do not bind the staging app to production D1.
- [ ] Configure the staging D1 binding with the exact binding name `DB`.
- [ ] Configure a unique staging-only `ADMIN_PASSWORD` and `SESSION_SECRET`.
- [ ] Configure staging-only media storage/provider credentials, or disable uploads until isolated storage is ready.
- [ ] Do not reuse production secrets or customer data.
- [ ] Verify `/api/health` reports a reachable staging database and the expected feature-configuration flags.

### 2. Authenticated admin and CMS

- [ ] Sign in to the staging admin studio.
- [ ] Create a clearly labelled test tour; verify it appears on the public staging site.
- [ ] Edit the test tour; verify the updated content and price appear correctly.
- [ ] Unpublish or delete only the test tour; verify the public result and admin list.
- [ ] Edit and publish a test CMS page; verify the public page.
- [ ] Verify settings changes persist after reload.
- [ ] Verify invalid input is rejected with a useful error and does not corrupt existing records.

### 3. Media

- [ ] Upload a harmless test image to staging.
- [ ] Verify the upload response, public URL, image preview and tour association.
- [ ] Verify unsupported file types and malformed uploads are rejected.
- [ ] Verify uploaded media persists after reload.
- [ ] Remove only the test media after confirming it is not used elsewhere.

### 4. Booking lifecycle

- [ ] Submit a test booking request through the staging public site.
- [ ] Verify the request appears once in the staging admin dashboard.
- [ ] Verify all submitted fields and the generated booking reference.
- [ ] Verify notification behavior, if configured, without contacting real customers.
- [ ] Update the test request through the supported admin workflow and verify persistence.
- [ ] Open the staging tracking page and verify the expected status.
- [ ] Test an invalid tracking reference and confirm it does not disclose another booking.
- [ ] Delete or archive only the test booking according to the staging retention policy.

### 5. Final production verification

- [ ] Confirm the latest reviewed commit is the intended release commit.
- [ ] Confirm all required GitHub Actions checks pass on the release commit.
- [ ] Confirm Cloudflare Pages production deployment completed for that commit.
- [ ] Re-run production smoke checks after deployment.
- [ ] Recheck public homepage, a sample of tour pages, admin login page, sitemap and robots rules.
- [ ] Confirm the production D1 binding and secret configuration were not changed by staging setup.
- [ ] Confirm no test tours, bookings, test media or debug content reached production.
- [ ] Record the release commit SHA, deployment time and test evidence.

## Stop conditions

Do not promote or sign off if staging shares production D1 or production media storage; if an authenticated workflow fails; if any real customer record is modified; if secrets are exposed; or if a required production check fails.

A successful unauthenticated smoke test is not evidence that authenticated CRUD, image upload, or booking lifecycle operations work end to end.
