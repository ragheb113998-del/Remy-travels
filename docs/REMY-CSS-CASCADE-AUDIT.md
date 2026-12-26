# REMY TRAVELS — CSS Cascade Audit

Audit scope: source-level inspection of `index.html`, `admin.html`, and the currently linked administration stylesheets on branch `design/remy-soul-of-sinai-system`.

This is a structural audit, not a visual/browser QA sign-off. No production files, data, APIs, booking flows, or deployment settings were changed.

## 1. Public site cascade

The public page currently links 15 stylesheets in this order:

1. `remy-guest-gallery.css`
2. `remy-public-editorial.css`
3. `remy-immersive.css`
4. `remy-review-editorial.css`
5. `remy-public-experience.css`
6. `remy-tour-editorial.css`
7. `remy-rebrand.css`
8. `remy-home-identity.css`
9. `remy-luxury-sinai.css`
10. `remy-tour-discovery.css`
11. `remy-reference-inspired.css`
12. `remy-mobile-instagram-fixes.css`
13. `remy-responsive-layout-fix.css`
14. `remy-cinematic-motion.css`
15. `remy-mobile-card-visibility-fix.css`

The document also contains 24 inline style blocks (approximately 84 KB of inline CSS). This makes the true cascade depend on both the long external stylesheet sequence and later inline rules. The HTML itself contains foundational design declarations, while several linked stylesheets add further identity, card, hero, and responsive overrides.

### Risks confirmed by source
- Multiple identity layers are loaded sequentially rather than from one clearly authoritative token source.
- Responsive fixes are distributed across multiple files, including late mobile-specific overrides.
- Hero, destination-card, tour-card, and booking UI rules have accumulated across the page and linked stylesheets.
- A file-level stylesheet consolidation cannot safely be done by deleting apparently old files: selectors and override order must first be mapped against actual markup and runtime states.

## 2. Admin cascade

The admin page links these stylesheets in order:

1. `remy-identity.css`
2. `remy-admin-studio.css`
3. `remy-admin-rebrand.css`
4. `remy-admin-editorial.css`
5. `remy-guest-gallery.css`

It also contains 12 inline style blocks (approximately 42 KB). The inspected inline rules include multiple root-level palette definitions, including dark palette overrides. The linked files introduce additional, sometimes conflicting palettes:

- `remy-admin-studio.css` defines a small Studio token pair and layout/component rules.
- `remy-admin-rebrand.css` defines a light palette and typography, with 76 uses of `!important`.
- `remy-admin-editorial.css` defines another light palette and broad component overrides, with 249 uses of `!important`.
- Inline admin styles include later dark-theme declarations and additional mobile navigation adjustments.

This creates a real cascade conflict: the intended final admin appearance is not represented by one source of truth, and the final result is sensitive to selector specificity and source order.

## 3. Recommended refactor sequence

### Phase A — map before changing
- Inventory every stylesheet reference and inline style block, including its exact document position.
- Identify duplicate selectors and root token declarations.
- Map selectors for the homepage hero, destination grid/cards, tour cards, booking modal/form, shared navigation, admin shell, admin forms, tables, media library, and mobile navigation.
- Confirm which stylesheets are still referenced by markup or dynamically injected content.

### Phase B — consolidate safely
- Establish one canonical public token set and one separate admin token set.
- Move only verified shared foundations into the appropriate existing stylesheet; do not add another late override layer.
- Consolidate component rules by responsibility (public experience vs admin workspace).
- Retain compatibility rules until visual and automated tests prove they are no longer needed.
- Remove obsolete declarations only after selector and runtime coverage is demonstrated.

### Phase C — validate
- Run repository quality checks and runtime smoke tests.
- Validate the staging site at desktop, tablet, and narrow mobile widths.
- Specifically verify destination-card names, card overlap, image aspect ratios, tour-card content, booking modal, consent row, admin navigation, forms, tables, and media controls.
- Check keyboard focus, reduced-motion behavior, console errors, network failures, and layout shift.
- Do not deploy production until staging verification and regression checks pass.

## 4. Guardrails

- No changes to D1 schema/data, R2 objects, booking API contracts, authentication, customer records, prices, or review counts as part of this visual refactor.
- No production deployment during the refactor.
- Preserve the existing REMY wordmark and approved brand direction.
- Keep public and admin tokens separate so an admin theme change cannot unexpectedly alter the public site.
- Treat automated checks as necessary but not sufficient; visual staging verification is required.

## 5. Current conclusion

The primary technical issue is cascade fragmentation, not a lack of CSS. The safest next change is a selector-and-token map followed by a minimal-diff consolidation in the existing stylesheets. A broad rewrite or blind stylesheet deletion would be unsafe at this stage.


## 6. Verification update — 2026-12-26

The latest branch CI run (run ID `52017970703`) completed successfully:
- Responsive visual checks: passed.
- Guest-gallery visual checks: passed.
- JavaScript/backend syntax, exchange-rate fallback, safe image resizing, SEO/sitemap checks: passed.
- Chromium, Firefox, and WebKit interaction smoke suites: passed.
- All-pages Chromium responsive audit: passed.
- All-pages Chromium performance audit: passed.
- Responsive screenshot artifact uploaded (8 files).

The performance audit is a local browser fixture and should be treated as regression coverage, not as a production Lighthouse score. Its captured page sample reported no failed requests and a CLS sample of 0.0315; these values are not a substitute for a live production measurement.

A fresh source count on this branch confirms:
- `admin.html`: 3 `:root` blocks, 234 `!important` occurrences, 22 media-query blocks.
- `remy-admin-studio.css`: 1 `:root` block, 11 `!important` occurrences, 16 media-query blocks.
- `remy-admin-rebrand.css`: 76 `!important` occurrences.
- `remy-admin-editorial.css`: 249 `!important` occurrences.
- `remy-identity.css`: 2 `:root` blocks, 25 `!important` occurrences, 10 media-query blocks.

No broad stylesheet deletion or root-token removal is approved by this audit alone. The remaining root declarations encode distinct default/preset and identity values; any further consolidation must preserve theme switching, dark workspace surfaces, and dynamic components, and must be followed by the full CI suite.
