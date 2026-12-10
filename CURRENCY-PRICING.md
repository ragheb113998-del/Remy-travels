# REMY TRAVELS — EUR / EGP pricing

## Display rules
- Tour catalogue and private group prices are entered and stored in EUR only.
- Public pages calculate an indicative EGP equivalent from the latest available EUR/EGP reference rate.
- The original EUR price remains the booking price. EGP is an estimate, not a second price or a guaranteed settlement amount.
- The public API endpoint is `/api/exchange-rate`. It never exposes the provider API key.

## Exchange-rate sources
1. If the Cloudflare Worker secret `CURRENCY_API_KEY` is present, the API requests EUR/EGP from CurrencyAPI. The actual refresh interval depends on the subscribed plan. For commercial use with hourly updates, CurrencyAPI lists its Small plan as commercial, hourly, and currently $12.99/month (monthly billing); confirm current terms and pricing before subscribing.
2. If no key is configured or the provider is unavailable, the API falls back to Frankfurter's daily blended reference rate. This is not an intraday/live quote.

The site displays the actual provider and rate date returned by the API. It must not label a daily fallback as live.

## Cloudflare setup for hourly refresh
1. Obtain a CurrencyAPI **commercial** API key on a plan that supports hourly updates.
2. In Cloudflare, open Workers & Pages → the REMY TRAVELS Pages project → Settings → Variables and Secrets.
3. Add a secret named `CURRENCY_API_KEY` and paste the key into Cloudflare's secure secret field. Do not commit it to Git or send it in chat.
4. Deploy the updated `main` branch and verify `/api/exchange-rate` returns `source: "CurrencyAPI"` and a recent `updatedAt` timestamp.
5. If it returns `Frankfurter (daily reference)`, the paid provider secret is missing, invalid, or unavailable; the site is still using the daily fallback.

## Price normalization
- The legacy catalogue values $35 for Blue Hole and $60 for the Canyon & Blue Sea Combo were converted to €32 and €55 respectively, rounded to whole euros using the indicative Egyptian bank sell rates checked on 10 December 2026.
- Any unrecognized non-EUR legacy price is displayed as “Price on request” rather than exposing a USD/EGP amount.
- Admin API writes reject group or private prices not explicitly entered in EUR.
- Legacy private tiers stored in a non-EUR currency are intentionally not displayed as a numeric public price; review and re-enter them in EUR in REMY Studio before publishing.

## Verification
- Run `node --check functions/api/[[path]].js`.
- Run `node --check assets/remy-currency.js`.
- Run `node scripts/quality-check.mjs`.
- Run `node scripts/responsive-smoke.mjs` with the currency endpoint mocked.
- Production verification must check `/api/exchange-rate`, homepage cards, a tour detail page, and private quote display. Do not write to production data during smoke tests.
