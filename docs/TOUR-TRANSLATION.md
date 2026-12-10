# REMY TRAVELS multilingual tour translation

## Behaviour

When an administrator creates or edits a tour, the admin interface requests 13 non-English language drafts through the protected `POST /api/translations/tour` endpoint. English remains the source language. The supported locales are Arabic, Russian, Polish, French, Italian, German, Spanish, Lithuanian, Simplified Chinese, Korean, Japanese, Dutch, and Maltese.

- AI output is saved as `draft`; it is never published automatically.
- The source tour's EUR price and duration must remain exact in each generated body.
- Numeric facts, dates, times, and currency symbols are checked before any batch is saved.
- Incomplete output or a failed validation saves no new translation batch.
- Existing published rows, untracked legacy/manual rows, and human-edited drafts are preserved.
- A previously generated draft can be regenerated after the English source changes only when its stored content still matches the previous AI-generated hash.
- Compare-and-swap conditions prevent a concurrent human edit from being overwritten while the model is running.
- If translation fails, the tour itself remains saved and the admin interface reports that translation drafts are pending.

## Runtime

The endpoint requires a Cloudflare Workers AI binding named `AI`. It currently uses `@cf/google/gemma-4-26b-a4b-it`, which is listed in Cloudflare's Workers AI model catalogue. The isolated staging Wrangler config declares the `AI` binding. Production activation requires a separate deliberate binding configuration in the production Pages environment.

Model documentation: https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/

## Database

The `tour_translation_meta` table stores the English source hash and the generated-content hash for each tour/language pair. The table is included in `schema.sql` and migration `0004_tour_translation_meta.sql`; the API also creates it idempotently before use so an older database does not break the CMS.

## Verification gates

Before enabling this feature in production:
1. Deploy the isolated staging branch with the `DB` and `AI` bindings.
2. Create a test tour and confirm 13 drafts are saved without publishing.
3. Edit one draft manually while a translation job is running and confirm the human edit wins.
4. Publish a human-reviewed translation and confirm later source edits do not overwrite it.
5. Change source price/duration and confirm the generated drafts retain exact values or the batch is rejected.
6. Verify the CMS displays AI draft, human-edited, legacy/manual, and published origins correctly.

Never copy production customer data into staging. AI translation is a draft-writing operation only; a human must review every language before publication.
