# REMY TRAVELS isolated Preview environment

## Isolation design

- Cloudflare Pages project: `remy-travels` — the existing project that serves the production domain.
- Preview branch: `staging`.
- Preview URL: `https://staging.remy-travels.pages.dev`.
- Production branch remains `main`; the staging workflow deploys only the `staging` Preview branch.
- Production D1 remains the existing production database configured on the Pages project.
- Preview D1 binding: `DB` → `remy-travels-staging`.
- Preview D1 ID: `9abef412-0a80-4e32-9138-714330e3b214`.
- Preview R2 bindings: `MEDIA` and `FEATURED_MEDIA` → `remy-travels-staging-media`.
- Preview-only secrets: `ADMIN_PASSWORD` and `SESSION_SECRET`.

The workflow reads the existing Pages project's production deployment configuration from the Cloudflare Pages API, then resolves the exact production D1 ID through the D1 metadata API. It fails closed unless the Pages `DB` binding matches the known production database `remy-db-8157` and the production media bindings are present and distinct from staging. It writes a Wrangler config that preserves the verified production bindings and places isolated staging bindings only under `env.preview`. The schema command targets the staging D1 ID explicitly. The workflow does not create another Pages project, deploy the production branch, or run migrations against production D1.

Cloudflare Pages Wrangler configuration is the source of truth after it is introduced. The workflow therefore downloads the current dashboard configuration first and retains the existing production settings rather than constructing a partial config. If the production project has additional resource bindings beyond the mappings the script knows, the workflow stops and requires an explicit safe mapping before deployment.

**Preview binding limitation:** Cloudflare Pages currently applies Wrangler's Preview environment configuration to all Preview deployments in the project; it does not support separate binding configurations per preview branch. Therefore all Preview branches will use the isolated staging D1/R2 resources and Preview secrets. Production deployments continue to use the preserved production bindings. See the [Cloudflare Pages Wrangler configuration guidance](https://developers.cloudflare.com/pages/functions/wrangler-configuration/).

## One-time GitHub configuration

Add these repository Actions secrets in GitHub:

1. `CLOUDFLARE_API_TOKEN`: a scoped Cloudflare API token permitted to read the existing Pages project configuration, read D1 database metadata, deploy Pages Preview, manage the staging R2 bucket, and execute D1 commands for this account.
2. `CLOUDFLARE_ACCOUNT_ID`: the Cloudflare account ID.
3. `REMY_STAGING_ADMIN_PASSWORD`: a new staging-only admin password (do not reuse the production password).

The workflow generates a fresh random session-signing secret for the Preview environment on each staging deployment; you do not need to provide or share it.

Do not paste any of these values into chat, source code, issue comments, or workflow logs.

## Run the staging deployment

After adding the secrets, open the repository's Actions tab and select **REMY production runtime smoke checks**. Choose the review branch `feat/remy-hybrid-identity-implementation`, select **Run workflow**, and set `target` to **staging-deploy**.

The workflow:
1. Verifies the Cloudflare credentials without printing them.
2. Reads the existing Pages production bindings through the Cloudflare Pages API and resolves the production D1 database name/ID through the D1 metadata API.
3. Creates the staging R2 bucket if it does not already exist.
4. Generates Preview-only D1/R2 overrides and verifies production bindings remain unchanged.
5. Applies `schema.sql` to the staging D1 ID only.
6. Sets the staging-only admin password and a fresh session secret in the Pages Preview environment.
7. Deploys the review branch as the `staging` Preview branch in the existing Pages project.
8. Checks database reachability, authentication boundaries, real browser booking/admin flows, media CRUD, and mobile layout.

The staging D1 database must already exist in this Cloudflare account with the ID above. The workflow does not create it and does not attempt to infer or substitute a different database.

## Required post-deployment checks

- Confirm `/api/health` reports `databaseConfigured: true` and `databaseReachable: true`.
- Confirm the admin session can be created and protected admin endpoints reject unauthenticated requests.
- Create clearly marked test bookings and service requests in Preview only; verify that records appear in the admin dashboard.
- Confirm the public tracking endpoint exposes only the booking reference and trip/status fields, never guest contact or nationality.
- Exercise tour create/edit/visibility and media upload/delivery using staging-only records and the staging R2 bucket.
- Confirm Preview never writes to the production D1 or production media bucket.
- Delete test records only after capturing the test results.

WhatsApp remains a customer-initiated, prefilled link. Automated Meta delivery is not used by these smoke tests.
