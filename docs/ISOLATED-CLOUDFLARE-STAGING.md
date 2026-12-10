# REMY isolated Cloudflare staging environment

This runbook prepares a **separate test environment** for the automatic tour-translation draft feature. It must never point Preview at the production D1 database.

## Safety requirements

- Keep the existing Production `DB` binding unchanged.
- Create a new D1 database named `remy-travels-staging`.
- Configure the D1 binding named exactly `DB` for the **Preview** environment only, pointing to `remy-travels-staging`.
- Configure the Workers AI binding named exactly `AI` for the **Preview** environment only.
- Do not copy production booking/customer data into staging. Use synthetic test tours and synthetic translation rows only.
- Do not add API tokens, database IDs, secrets, or credentials to Git.
- Do not run migrations against Production as part of this test.

## 1. Create the isolated D1 database

1. Open Cloudflare Dashboard → **Storage & databases** → **D1 SQL Database**.
2. Create a database named `remy-travels-staging`.
3. Record its database ID locally for the Cloudflare binding screen. Do not paste credentials or secrets into chat.
4. Leave the production database and its bindings untouched.

## 2. Configure the Pages Preview bindings

1. Open **Workers & Pages** → the `remy-travels` Pages project → **Settings** → **Functions**.
2. Under **Preview** (not Production), add a D1 database binding:
   - Variable name: `DB`
   - Database: `remy-travels-staging`
3. Under **Preview** (not Production), add the Workers AI binding:
   - Variable name: `AI`
4. Save the Preview configuration and trigger a new deployment of the test branch so the Functions runtime receives the bindings.
5. Re-open the settings and verify that Production `DB` still points to the original production database. Do not change Production.

> Cloudflare dashboard labels may vary slightly. The critical requirement is that the Preview binding named `DB` resolves to the new staging database, while Production remains unchanged.

## 3. Apply the translation metadata migration to staging only

The migration `migrations/0004_tour_translation_meta.sql` is introduced by the translation-drafts change (PR #59). Apply it only after that change is available in the test branch.

Using Wrangler with an authenticated Cloudflare account:

```bash
npx wrangler d1 migrations apply remy-travels-staging --remote --env preview
```

If the project does not have a Wrangler configuration defining this D1 database under the `preview` environment, do not run the command as written. Instead, use the Cloudflare D1 console to execute the contents of `migrations/0004_tour_translation_meta.sql` against **remy-travels-staging only**, or add a correct non-secret Wrangler configuration after obtaining the staging database ID.

Verify the table exists in staging:

```sql
SELECT name FROM sqlite_master
WHERE type = 'table' AND name = 'tour_translation_meta';
```

Expected result: one row named `tour_translation_meta`.

## 4. Verify isolation before testing

Before invoking the translation endpoint, confirm all of the following:

- Preview `DB` binding points to `remy-travels-staging`.
- Production `DB` binding still points to the original production database.
- Preview `AI` binding is available.
- The metadata migration exists in staging.
- No production customer, booking, or live tour records were copied or modified.

If any item is uncertain, stop. Do not test writes.

## 5. Runtime test plan after isolation is confirmed

Use a clearly synthetic tour slug such as `staging-translation-check` and synthetic content only.

1. Create/update the synthetic tour in the Preview admin.
2. Confirm the translation endpoint creates draft rows for all 13 non-English locales: `ar, ru, pl, fr, it, de, es, lt, zh-CN, ko, ja, nl, mt`.
3. Confirm every generated row has status `draft`; nothing is published automatically.
4. Confirm price and duration are preserved exactly.
5. Confirm an existing published translation remains unchanged.
6. Confirm a legacy/manual translation without trustworthy generation metadata remains unchanged.
7. Edit an AI draft manually, run translation again, and confirm the manual edit is preserved.
8. Simulate a concurrent human edit during generation and confirm compare-and-swap protection skips that locale rather than overwriting it.
9. Confirm the admin shows the correct translation origin and that no Preview test row appears on Production.

## Exit criteria

The staging test is complete only when the actual Cloudflare Preview runtime, real staging D1 database, and Workers AI binding pass the above checks. Unit tests and a successful Pages Preview deployment alone are not sufficient.

No Production migration, publication, booking operation, or customer-data change is part of this procedure.
