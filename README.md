# REMY TRAVELS

Production website and booking-management application for REMY TRAVELS, a local tour operator based in Dahab, South Sinai, Egypt.

- Public website: https://remytravels.com/
- Admin studio: https://remytravels.com/admin.html
- Public contact: WhatsApp +20 155 418 5751
- Public site and admin interface: English
- Booking model: enquiry/request submission with manual confirmation by the REMY team
- Online payments: not enabled; never collect or store card details through this application

## Application architecture

This repository contains a Cloudflare Pages application:

- Static public pages, tour pages, editorial guides, SEO metadata, sitemap and robots rules.
- Pages Functions API under `functions/api/`.
- Cloudflare D1 binding named `DB` for tours, booking requests, CMS content, settings and application records.
- Authenticated admin studio at `/admin.html` for tour/content management, booking and service-request workflows, site settings and media management.
- Media delivery streams objects from the `FEATURED_MEDIA` R2 binding (with `MEDIA` as a compatibility fallback). The API also supports D1-backed media and optional ImageKit/Cloudinary integrations where configured.
- EUR is the canonical published tour-price currency. The public interface can display an EGP reference conversion using the exchange-rate endpoint.

The read-only API health endpoint is `/api/health`. It reports configuration/readiness indicators; it does not replace end-to-end workflow tests.

## Quality and verification

The GitHub Actions workflow `.github/workflows/quality.yml` includes:

1. JavaScript syntax checks and automated unit/integration tests for booking, authentication, CMS, media validation, rate limiting, tour video management and exchange-rate behavior.
2. Safe tour-image optimization tests and a read-only production probe for Cloudflare image transformations.
3. SEO metadata, JSON-LD, internal-link and sitemap checks.
4. Chromium, Firefox and WebKit responsive smoke checks, an all-pages Chromium responsive audit, and browser performance budgets.
5. Guest-gallery visual checks against read-only production gallery/media endpoints.

The production runtime smoke workflow checks public routes, public APIs and unauthenticated access boundaries. These automated checks do not prove every authenticated admin CRUD, upload, or complete booking lifecycle has been exercised against isolated staging data.

## Deployment and environment configuration

The production site is hosted on Cloudflare Pages at `remytravels.com`. The Pages Functions runtime expects a D1 binding named `DB`. Depending on enabled features, it can also use:

- `ADMIN_PASSWORD` — admin sign-in credential (secret).
- `SESSION_SECRET` — signing secret for admin sessions (secret).
- `FEATURED_MEDIA` — primary R2 media bucket binding; `MEDIA` is supported as a compatibility fallback.
- `CURRENCY_API_KEY` — optional exchange-rate provider credential.
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` — optional Cloudinary credentials.
- `IMAGEKIT_PUBLIC_KEY`, `IMAGEKIT_PRIVATE_KEY` — optional ImageKit credentials.
- `AI` — optional Cloudflare Workers AI binding.

Never commit secret values, reuse production secrets in a test environment, or connect a preview deployment to production D1 or production media storage.

## Safe staging and release procedure

Before authenticated end-to-end tests, use a separate Cloudflare Pages staging project/environment, a separate D1 database, unique staging-only admin/session secrets, and isolated media storage. Do not copy real customer booking data into staging.

See [docs/FINAL-RELEASE-CHECKLIST.md](docs/FINAL-RELEASE-CHECKLIST.md) for the release gates and staging verification sequence. Treat dated evidence in that checklist as historical until a fresh run confirms it.

## Customer data and booking safety

- A booking request is not a confirmed reservation until the REMY team confirms it manually.
- Do not create test bookings in the production database.
- Do not delete, overwrite, or modify real booking records during QA.
- Do not enable payments or collect card information without a separately reviewed payment integration and explicit business approval.
