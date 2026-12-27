# REMY hybrid identity implementation

## Approved direction

REMY — The Soul of Sinai combines an editorial public guest experience with a dark, operational admin workspace.

### Shared identity tokens

- Sinai Pine: `#263C39`
- Red Sea Teal: `#147F83`
- Desert Rock: `#B66D45`
- Sandstone: `#D2B995`
- Linen: `#F4F0E8`
- Chalk: `#FBF9F4`
- Ink: `#202725`
- Muted: `#68736F`

Display typography uses Cormorant Garamond / Playfair Display fallbacks; interface typography uses DM Sans / system sans-serif.

## Implementation strategy

- Keep the existing REMY repository, Pages project, routes, APIs, D1 schema, and R2 contracts.
- Apply the hybrid visual layer through `assets/remy-hybrid-identity.css`, loaded last by the public homepage and admin shell.
- Keep the public site light, warm, editorial, and image-led.
- Keep admin dark, compact, and operational; reuse the same brand accents without introducing white admin surfaces.
- Preserve English-only content, manual booking confirmation, existing booking payloads/statuses, and all existing backend contracts.
- Respect reduced-motion preferences and visible keyboard focus.
- Do not deploy, merge to `main`, run production CRUD, or change production bindings as part of this implementation branch.

## First implementation slice

The first slice introduces the approved design tokens and applies them to the public homepage and admin shell. It is intentionally a visual foundation rather than a wholesale page rewrite. Subsequent slices should refine public destination discovery, tour detail and booking flows, then admin overview, bookings, experiences, CMS, media, and settings while retaining existing selectors and API contracts.

## Verification status

- Admin API authorization regression workflow: passed on the implementation branch.
- Full website quality/browser checks: configured to run on this branch; inspect the resulting GitHub Actions run before considering this slice verified.
- Cloudflare Pages Preview and live runtime checks: not run.
- Production deployment and data: unchanged.
