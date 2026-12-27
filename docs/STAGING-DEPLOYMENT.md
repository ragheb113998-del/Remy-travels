# REMY TRAVELS isolated staging environment

## Isolation guarantees

- Staging Pages project: `remy-travels-staging`.
- Staging preview URL: `https://staging.remy-travels-staging.pages.dev` (the `staging` branch is a preview branch; the project's production branch is `main`).
- Staging D1 database: `remy-travels-staging`.
- D1 binding name: `DB`.
- Database ID: `9abef412-0a80-4e32-9138-714330e3b214`.
- The staging config is separate from production and is used only by the manual staging workflow.
- The workflow deploys the current review branch and initializes only the staging D1 database. It does not deploy the production project or run production migrations.

## One-time GitHub configuration

Add these repository Actions secrets in GitHub:

1. `CLOUDFLARE_API_TOKEN`: a scoped Cloudflare API token permitted to manage the Pages project, deploy Pages Functions, and execute D1 commands for this account.
2. `CLOUDFLARE_ACCOUNT_ID`: the Cloudflare account ID.
3. `REMY_STAGING_ADMIN_PASSWORD`: a new staging-only admin password (do not reuse the production password).
The workflow generates a fresh random session-signing secret for the Preview environment on each staging deployment; you do not need to provide or share it.

Do not paste any of these values into chat, source code, issue comments, or workflow logs.

## Run the staging deployment

After adding the secrets, open the repository's Actions tab and select **REMY production runtime smoke checks**. Choose the review branch `fix/admin-api-session-gate-2026-12-27`, select **Run workflow**, and set `target` to **staging-deploy**. Use the default-branch workflow definition for dispatch; it checks out the selected review branch as the deployment source. The workflow file is an existing default-branch workflow with an added dispatch option, so this avoids relying on a brand-new workflow that GitHub would not yet expose for manual dispatch. The workflow creates the separate Pages project if needed, creates the isolated staging R2 bucket if needed, applies the baseline `schema.sql` only to the staging D1 database, sets staging-only admin credentials in the **Preview** environment (not Production), deploys the selected review branch, then checks D1 reachability and the unauthenticated admin boundary. The configured D1 UUID must already identify the `remy-travels-staging` database in this Cloudflare account; the workflow does not create or modify any production database.

The application performs additive compatibility checks for older booking columns when the API is first used. Existing staging bookings are retained; new consent fields default to no consent.

## Required post-deployment checks

- Confirm `/api/health` reports `databaseConfigured: true` and `databaseReachable: true`.
- Confirm the admin session can be created and protected admin endpoints reject unauthenticated requests.
- Create a clearly marked test booking with WhatsApp consent off; verify no customer message is attempted and all consent evidence fields remain empty/default.
- Create a clearly marked test booking with consent on and a test international number; verify the consent timestamp/source/version are saved. Do not send to a real guest.
- Exercise tour create/edit/preview and booking status updates using staging-only records.
- Confirm the public tracking endpoint exposes only the booking reference and trip/status fields, never guest contact or nationality.
- Delete test records only after capturing the test results.

WhatsApp API delivery remains disabled until Meta credentials and approved templates are deliberately configured in the staging environment. Do not copy production credentials into staging.
