# REMY TRAVELS

Production website and booking-management application for REMY TRAVELS, a local tour operator based in Dahab, South Sinai, Egypt.

- Public website: https://remy-travels.pages.dev/
- Admin studio: https://remy-travels.pages.dev/admin.html
- Public contact: WhatsApp +20 155 418 5751
- Primary content language: English
- Booking model: enquiry/request submission with manual confirmation by the REMY team
- Online payments: not enabled; never collect or store card details through this application

## Application architecture

This repository contains a Cloudflare Pages application:

- Static public pages, tour pages, editorial guides, SEO metadata, sitemap and robots rules.
- Pages Functions API under `functions/api/`.
- Cloudflare D1 database binding named `DB` for tours, booking requests, CMS content, settings and application records.
- Authenticated admin studio at `/admin.html` for tour/content management, booking and service-request workflows, site settings and media management.
- Image uploads use the application's supported media-storage path; the API also includes optional provider integrations. Keep production media credentials private.
- EUR is the canonical published tour-price currency. The public interface can display an EGP reference conversion using the exchange-rate endpoint.

The API health endpoint is `/api/health`. It reports configuration/readiness indicators; it does not replace end-to-end workflow tests.

## Local quality checks

The GitHub Actions workflow `.github/workflows/quality.yml` runs:

1. JavaScript syntax checks.
2. Exchange-rate, booking-notification and translation unit tests.
3. SEO metadata, JSON-LD, internal-link and sitemap checks.
4. Chromium responsive smoke checks.

The production runtime workflow checks public pages, public APIs and unauthenticated access boundaries. These checks do not prove that authenticated admin CRUD, image upload, or a complete booking lifecycle has been exercised.

## Deployment and environment configuration

The production site is hosted on Cloudflare Pages. Keep the production project and its D1 database unchanged while preparing a release.

The Pages Functions runtime expects a D1 binding named `DB`. Depending on enabled features, it can also use the following runtime variables/secrets:

- `ADMIN_PASSWORD` — admin sign-in credential (secret).
- `SESSION_SECRET` — signing secret for admin sessions (secret).
- `CURRENCY_API_KEY` — optional exchange-rate provider credential.
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` — optional Cloudinary credentials.
- `IMAGEKIT_PUBLIC_KEY`, `IMAGEKIT_PRIVATE_KEY` — optional ImageKit credentials.
- `AI` — optional Cloudflare Workers AI binding.
- `MEDIA` — optional Cloudflare media/R2 binding.

Never commit secret values, reuse production secrets in a test environment, or connect a preview deployment to the production D1 database or production media storage.

## Safe staging and release procedure

Before authenticated end-to-end tests, create a separate Cloudflare Pages staging project/environment and a separate D1 database. Give staging its own unique admin password and session secret. Configure separate media storage or a staging-only media namespace. Do not copy real customer booking data into staging.

See [docs/FINAL-RELEASE-CHECKLIST.md](docs/FINAL-RELEASE-CHECKLIST.md) for the release gates and the staging verification sequence.

## Customer data and booking safety

- A booking request is not a confirmed reservation until the REMY team confirms it manually.
- Do not create test bookings in the production database.
- Do not delete, overwrite, or modify real booking records during QA.
- Do not enable payments or collect card information without a separately reviewed payment integration and explicit business approval.
