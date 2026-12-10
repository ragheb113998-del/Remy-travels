# REMY TRAVELS

REMY TRAVELS is a Dahab-based tour and travel website for South Sinai and Egypt. The public site is deployed on Cloudflare Pages:

- Website: https://remy-travels.pages.dev/
- Admin: https://remy-travels.pages.dev/admin.html
- Booking tracking: https://remy-travels.pages.dev/booking-tracking.html

## Platform architecture

This repository is more than a static-site starter:

- Public, responsive HTML pages and tour landing pages.
- Cloudflare Pages Functions in `functions/api/` for public APIs and protected management endpoints.
- Cloudflare D1 for tours, booking requests, service requests, CMS content, settings and rate limits.
- A password-protected admin studio for tour, booking, service-request, media, page-content and site-setting management.
- Customer booking-reference lookup. A submitted request is not a confirmed reservation; staff must review and confirm it.
- EUR tour prices with an EGP equivalent supplied by the exchange-rate endpoint.
- Image/media integrations with configured providers and a D1 fallback.
- Search metadata, structured data, sitemap and robots rules.

## Languages and translation status

The language system currently recognises 14 locales: English, Arabic, Russian, Polish, French, Italian, German, Spanish, Lithuanian, Simplified Chinese, Korean, Japanese, Dutch and Maltese. This describes technical locale support, **not complete translated content**. Production coverage must be checked through the CMS coverage report before claiming that every page is translated.

AI-generated tour translations are intended to be saved as drafts only. They must never silently replace human-edited or published translations, and must not be published automatically.

## Booking and payment behaviour

- Public booking and service forms submit requests to the website API.
- Staff review requests and confirm them manually.
- The booking tracking page displays the status associated with a booking reference.
- The website does not collect card details or process online payments. Do not describe a request as a confirmed booking or advertise online payment as available.

## Currency behaviour

Tour prices are stored/displayed in EUR. The site can show an EGP equivalent using `/api/exchange-rate`. The no-paid-key fallback is the Frankfurter **daily reference rate**, not a guaranteed intraday/live market quote. If a commercial provider key is configured, the endpoint can use that provider and fall back to the daily reference rate.

## Cloudflare configuration

The deployed Pages Functions require a D1 database binding named `DB`. The admin authentication also requires the `ADMIN_PASSWORD` and `SESSION_SECRET` secrets. Optional integrations are enabled only when their corresponding bindings/secrets are configured (for example, Workers AI uses `AI`; object media storage uses `MEDIA`).

Never point a staging project at the production database. Use a separate Pages project and the dedicated `remy-travels-staging` D1 database for integration testing. Apply migrations to staging first. Do not add production identifiers or secrets to this repository.

## Quality checks

The GitHub Actions quality workflow checks JavaScript syntax, exchange-rate fallback tests, page metadata/structured data, sitemap coverage and responsive browser smoke tests.

The production runtime smoke workflow is read-only. It checks public routes and API response shapes, D1 reachability, EUR-only tour prices, booking tracking, and unauthenticated access boundaries. It does not prove that authenticated CRUD, real media uploads, AI generation or the full staging integration workflow works.

## Release status and known gates

A production smoke run on 10 December 2026 confirmed that the live site, D1-backed public APIs, booking tracking and unauthenticated access boundaries were responding as expected. It also reported incomplete multilingual CMS coverage. The AI translation implementation and its concurrency protection remain subject to real isolated D1 + Workers AI integration tests before merge or production activation.

See [release-readiness issue #64](https://github.com/ragheb113998-del/Remy-travels/issues/64) for the current acceptance gates. Keep production data and bindings unchanged during staging work.
