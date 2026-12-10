# REMY isolated Cloudflare staging environment

This runbook prepares a **separate test environment** for the automatic tour-translation draft feature. It must never point Preview or a staging project at the production D1 database.

## Safety requirements

- Keep the existing Production `DB` binding unchanged.
- Use the D1 database named `remy-travels-staging` (database ID: `9abef412-0a80-4e32-9138-714330e3b214`).
- Bind the staging runtime variable named exactly `DB` to `remy-travels-staging`.
- Configure the Workers AI binding named exactly `AI` in the test runtime.
- Do not copy production booking/customer data into staging. Use synthetic test tours and synthetic translation rows only.
- Do not add API tokens, credentials, or secrets to Git.
- Do not run migrations against Production as part of this test.
- Do not merge the translation PRs or enable automatic publication before real staging tests pass.

## 1. Preferred route: separate Pages staging project

Use this route if the existing `remy-travels` project does not expose a Preview environment selector or Preview bindings in its dashboard. It does **not** require knowing the Production database ID.

1. In Cloudflare, create a second Pages project named `remy-travels-staging` connected to the same GitHub repository.
2. Set its production branch to the isolated translation test branch (currently `fix/safe-tour-translation-drafts`, or a later dedicated test branch containing the required changes). Do not change the production branch of the existing `remy-travels` project.
3. Copy the existing site's build command, output directory, root directory, and compatibility settings. Do not copy production secrets or production D1 bindings.
4. In the new project's **Settings → Functions → D1 database bindings**, add:
   - Variable name: `DB`
   - Database: `remy-travels-staging`
5. Add the Workers AI binding:
   - Variable name: `AI`
   - Resource: Workers AI
6. Save and deploy the test branch. The test site should use its own `*.pages.dev` address, separate from `remy-travels.pages.dev`.
7. Confirm the new project's `DB` binding points to the staging database before making any write request.

This separate project has its own Pages runtime. Its `DB` binding is exclusively staging; the existing production project's settings are not edited.

## 2. Alternative: Preview bindings on the existing project

Use this only if the existing Pages project actually exposes a Preview environment configuration.

1. Open **Workers & Pages** → `remy-travels` → **Settings** → **Functions**.
2. Under **Preview** (not Production), add a D1 database binding:
   - Variable name: `DB`
   - Database: `remy-travels-staging`
3. Under **Preview** (not Production), add the Workers AI binding named `AI`.
4. Save the Preview configuration and trigger a new Preview deployment.
5. Verify Production `DB` remains unchanged.

If no Preview controls are visible, stop using this route and use the separate Pages project above. Do not guess at hidden dashboard controls and do not edit Production bindings.

## 3. Apply the translation metadata migration to staging only

The migration `migrations/0004_tour_translation_meta.sql` is introduced by the translation-drafts change (PR #59). Apply it only after that change is deployed to the isolated test project.

Use the Cloudflare D1 dashboard's SQL console for the database `remy-travels-staging` and execute this migration there:

```sql
CREATE TABLE IF NOT EXISTS tour_translation_meta (
  page_key TEXT NOT NULL,
  language TEXT NOT NULL CHECK (language IN ('ar','ru','pl','fr','it','de','es','lt','zh-CN','ko','ja','nl','mt')),
  source_hash TEXT NOT NULL,
  generated_hash TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (page_key, language)
);
CREATE INDEX IF NOT EXISTS idx_tour_translation_meta_page ON tour_translation_meta(page_key, language);
```

Verify the table exists in staging:

```sql
SELECT name FROM sqlite_master
WHERE type = 'table' AND name = 'tour_translation_meta';
```

Expected result: one row named `tour_translation_meta`.

Do not run this migration against the existing production database.

## 4. Verify isolation before testing

Before invoking the translation endpoint, confirm all of the following:

- The test Pages project or Preview runtime has `DB` bound to `remy-travels-staging`.
- The test runtime has the `AI` binding.
- The metadata migration exists in staging.
- No production customer, booking, or live tour records were copied or modified.
- The test URL is not the production URL.

If any item is uncertain, stop. Do not test writes.

## 5. Runtime test plan after isolation is confirmed

Use a clearly synthetic tour slug such as `staging-translation-check` and synthetic content only.

1. Create/update the synthetic tour in the test admin.
2. Confirm the translation endpoint creates draft rows for all 13 non-English locales: `ar, ru, pl, fr, it, de, es, lt, zh-CN, ko, ja, nl, mt`.
3. Confirm every generated row has status `draft`; nothing is published automatically.
4. Confirm price and duration are preserved exactly.
5. Confirm an existing published translation remains unchanged.
6. Confirm a legacy/manual translation without trustworthy generation metadata remains unchanged.
7. Edit an AI draft manually, run translation again, and confirm the manual edit is preserved.
8. Simulate a concurrent human edit during generation and confirm compare-and-swap protection skips that locale rather than overwriting it.
9. Confirm the admin shows the correct translation origin and that no test row appears on Production.

## Exit criteria

The staging test is complete only when the actual Cloudflare test runtime, real staging D1 database, and Workers AI binding pass the above checks. Unit tests and a successful Pages deployment alone are not sufficient.

No Production migration, publication, booking operation, or customer-data change is part of this procedure.
