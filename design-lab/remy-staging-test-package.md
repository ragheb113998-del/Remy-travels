# REMY Staging Test Package — Admin Authorization Gate

**Branch:** `design/remy-visual-directions-lab`
**Purpose:** add a repeatable regression gate for the admin-route authorization findings before implementing application fixes.
**Execution:** the new automated suite uses an in-memory D1/R2 mock and invokes the Pages Function handler directly. It does not contact any deployed site or real storage.

## What was added

- `scripts/admin-route-auth.test.mjs`
  - anonymous access to admin management reads must return 401 before storage reads;
  - anonymous attempts at management mutations must return 401 before storage writes;
  - cross-origin state changes must return 403 before route execution;
  - includes the `/api/me` session-state endpoint.
- `.github/workflows/quality.yml`
  - syntax-checks the new test file;
  - runs it as part of the existing Node test suite on quality workflow runs.

Run locally with Node 22:

```bash
node --test scripts/admin-route-auth.test.mjs
```

Or use the existing GitHub Actions **REMY website quality checks** workflow. A pull request targeting `main` triggers the workflow. The workflow's existing branch filters do not run on a normal push to this design branch.

## Expected current status

The new tests are intentionally written as a regression gate for the findings in `remy-security-remediation-plan.md`. They are expected to fail against source that still lacks the route-level authentication guard. Do not weaken the expected 401/403 assertions merely to make the current source pass.

The test mocks record attempted writes in memory only. Even a failing assertion cannot change D1, R2, production, a preview deployment, or customer data.

## Test coverage

| Route / behavior | Anonymous expectation | Cross-origin expectation |
|---|---:|---:|
| `GET /api/me` | 401 | n/a |
| `GET /api/site-settings` | 401 | n/a |
| `GET /api/pages/manage` | 401 | n/a |
| `GET /api/tours/manage` | 401 | n/a |
| `GET /api/media/inventory` | 401 | n/a |
| `PUT /api/site-settings` | 401 | 403 |
| `PUT /api/pages/manage` | 401 | 403 |
| `POST /api/tours` | 401 | 403 |
| `PATCH /api/tours/:id` | 401 | 403 |
| `PATCH /api/tours/:id/visibility` | 401 | 403 |
| `POST /api/tours/import` | 401 | 403 |
| `DELETE /api/tours/:id` | 401 | 403 |

Mutation probes use deliberately invalid/minimal payloads and a disposable in-memory database mock. They do not create, update or delete any persistent records.

## Staging end-to-end checks still required

The regression suite proves the dispatcher boundary in-process; it does not prove deployed Cloudflare configuration, browser login, cookies, D1 migrations, R2 permissions or full authenticated workflows.

Before any authenticated end-to-end tests:
1. Provision a separate Cloudflare Pages staging project or isolated preview deployment.
2. Bind a new staging-only D1 database as `DB`.
3. Use unique staging-only `ADMIN_PASSWORD` and `SESSION_SECRET`.
4. Use a separate staging R2 bucket; never bind production `FEATURED_MEDIA` or `MEDIA`.
5. Seed only synthetic tours, pages, settings, bookings and media.
6. Verify the staging hostname and health response before testing.
7. Exercise anonymous, malformed-cookie, expired-cookie and valid-admin-session cases against every management route.
8. Test valid CRUD, upload, booking and service-request lifecycle only with disposable staging records.
9. Verify database/storage state before and after each test; remove only synthetic fixtures.
10. Save the workflow run URL, commit SHA, environment name and test evidence.

## Safety restrictions

- Never use `https://remytravels.com` or its `www` hostname as a test target for this package.
- Do not use production D1, R2, ImageKit, customer records, bookings, guest photos or secrets.
- Do not run a manual quality workflow that targets production as a substitute for staging verification.
- Do not add authenticated write tests until the staging environment and synthetic fixtures are confirmed.
- Do not merge this design branch or deploy it as part of preparing the test package.

## Existing workflow caveat

The existing quality workflow contains separate read-only production probes and gallery visual checks when manually dispatched or run on selected events. Those steps are not staging tests. Review the workflow's environment variables and skip or isolate production-targeted jobs when the goal is staging verification.

The repository release checklist contains historical statements that unauthenticated admin APIs were rejected. The current source inspection identifies route branches that appear to return before the broad session gate. Treat the historical checklist evidence as stale for these routes until the new regression suite and fresh environment-specific checks pass.

## Completion state

- [x] Add isolated in-process authorization regression tests.
- [x] Wire the tests into the existing quality workflow.
- [x] Document coverage, expected current failure, and staging safety requirements.
- [ ] Run the suite and record actual output.
- [ ] Fix the route authorization gaps on a separately approved implementation branch.
- [ ] Provision and verify isolated staging.
- [ ] Run authenticated end-to-end tests against staging only.

No application runtime code, production configuration, D1, R2, or deployed environment was changed.
