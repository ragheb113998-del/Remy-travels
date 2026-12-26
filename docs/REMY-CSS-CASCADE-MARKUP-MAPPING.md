# REMY CSS Cascade and Markup Mapping

Branch: `design/remy-soul-of-sinai-system`  
Review basis: current branch HTML and stylesheet contents, read directly from GitHub. This is a source-level audit; it is not a browser visual test.

## Entry points and cascade order

### Public page

`index.html` loads 15 stylesheets in this order:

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

The document also contains 24 inline style blocks (about 84 KB in total source). Several are narrowly targeted QA/repair layers, including destination-card visibility and mobile booking layout.

### Admin page

`admin.html` loads five stylesheets:

1. `remy-identity.css`
2. `remy-admin-studio.css`
3. `remy-admin-rebrand.css`
4. `remy-admin-editorial.css`
5. `remy-guest-gallery.css`

It also contains 12 inline style blocks (about 42 KB). The final inline blocks include the dark Studio surface palette and tablet/mobile shell spacing corrections. These later declarations currently participate in the final cascade and must not be removed without visual regression coverage.

## Measured stylesheet inventory

Counts below are source-level occurrences, not runtime-computed styles.

| Stylesheet | Bytes/chars | `!important` | Media blocks | Root blocks |
|---|---:|---:|---:|---:|
| remy-identity.css | 24,034 | 25 | 10 | 2 |
| remy-admin-studio.css | 23,779 | 11 | 16 | 1 |
| remy-admin-rebrand.css | 3,606 | 76 | 1 | 1 |
| remy-admin-editorial.css | 10,220 | 258 | 5 | 1 |
| remy-guest-gallery.css | 17,367 | 3 | 14 | 0 |
| remy-public-editorial.css | 3,412 | 6 | 3 | 1 |
| remy-immersive.css | 3,177 | 3 | 4 | 1 |
| remy-review-editorial.css | 3,595 | 36 | 3 | 0 |
| remy-public-experience.css | 9,180 | 4 | 2 | 1 |
| remy-tour-editorial.css | 23,982 | 6 | 16 | 0 |
| remy-rebrand.css | 22,059 | 462 | 7 | 1 |
| remy-home-identity.css | 23,882 | 25 | 10 | 2 |
| remy-luxury-sinai.css | 18,059 | 20 | 11 | 1 |
| remy-tour-discovery.css | 9,918 | 60 | 3 | 1 |
| remy-reference-inspired.css | 12,227 | 153 | 4 | 1 |
| remy-mobile-instagram-fixes.css | 8,716 | 95 | 8 | 0 |
| remy-responsive-layout-fix.css | 6,982 | 84 | 10 | 0 |
| remy-cinematic-motion.css | 4,462 | 4 | 4 | 1 |
| remy-mobile-card-visibility-fix.css | 5,243 | 105 | 2 | 0 |

## Confirmed public-page markup and selector collisions

The destination hub is real static markup in `index.html`: a `.destination-grid.category-grid` container with direct `.destination-card` anchor children. The first destination cards contain direct child `.destination-index`, `.destination-title`, `.destination-desc`, and `.destination-cta` spans. The current static sample includes Cairo, Sharm El Sheikh, Dahab, Hurghada and additional destination/service tiles.

The group-tour cards are not static HTML cards: `renderRegionGroups()` builds `.tour-region-group` sections and `.tour-region-cards` containers dynamically, with cards produced by `renderTourCard()`. CSS must therefore preserve these runtime-generated descendants and their state classes.

### Destination-card mobile cascade

- Earlier inline and linked rules define a two-column mobile destination grid, special first/10th-card spans, and variable tile heights.
- `remy-mobile-card-visibility-fix.css` is loaded last and, through the 760px breakpoint, intentionally forces the direct destination grid to one column, gives tiles a stable responsive minimum height, and explicitly restores visibility of title/description/CTA children.
- That last file also makes dynamic tour-region cards single-column and restores title visibility while neutralizing overflow/clipping constraints.

This is a purposeful corrective override, not evidence that the preceding rules are unused. Removing or moving it could reintroduce the reported invisible titles/overlapping cards. It needs actual viewport regression tests before consolidation.

## Main collision clusters

- Public navigation/header: `.links`, `.brand-logo`, `.navin`, `.menu`, `.navright` are restyled across identity, rebrand, home identity, luxury, reference-inspired, mobile and responsive layers.
- Public destination hub: `.destination-grid`, `.destination-card`, `.destination-title`, `.destination-desc`, `.destination-cta` are restyled across identity/rebrand/home/luxury/reference and mobile fixes.
- Public tour discovery: `.tour-tools`, `.cards`, `.cardbody`, `.card h3`, `.tour-region-cards .cardfoot` overlap across identity/rebrand/home/luxury/discovery/reference and responsive layers.
- Hero: `.hero-banner-title`, `.hero-banner-actions`, and their descendants are repeatedly repositioned across rebrand, luxury, reference-inspired, mobile and responsive files. Several late rules use `!important` to counter earlier layout modes.
- Admin shell: `.sidebar`, `.topbar`, `.content`, `.nav` are styled by identity plus the three admin layers, then overridden again by inline dark-theme styles.

## Admin token conflict and first consolidation change

The source audit found repeated `--bg`, `--paper`, `--ink`, `--muted`, `--line`, `--green`, `--gold`, `--red`, and `--shadow` declarations in the admin HTML and the two admin rebrand/editorial stylesheets. A late inline `:root` block also used `!important`, which could outrank the JavaScript theme controls that update `--green` and `--gold` through `document.documentElement.style.setProperty()`.

The first controlled consolidation has now been committed on this branch:

- `remy-admin-studio.css` owns the canonical dark REMY Studio token set, including the existing `--studio-primary` and `--studio-accent` tokens.
- Duplicate root token blocks were removed from `remy-admin-rebrand.css` and `remy-admin-editorial.css`; their component styling remains in place.
- The two later inline root override blocks were removed from `admin.html`. The earlier initial fallback palettes remain in the first inline style block, but the later-loaded Studio token declaration now owns the final base values.
- The existing JavaScript theme controls remain unchanged. Their inline `--green` and `--gold` values can now override the canonical stylesheet defaults instead of being blocked by author-level `!important` root declarations.

This is a source-level cascade correction. It has not yet been visually verified in a browser, so the theme swatches and dashboard surfaces still require staging/browser regression checks before merge or production deployment.

## Safe next implementation sequence

1. Keep all current stylesheets and inline patches in place while documenting ownership.
2. Establish visual baselines at 360, 390, 430, 768, 1024 and 1440 CSS pixels for the destination hub, dynamic tour cards, hero, navigation and admin shell.
3. Move one isolated token group at a time into a canonical existing stylesheet; do not add another catch-all override file.
4. Replace duplicated declarations only after computed-style and screenshot comparisons confirm no visual or responsive regression.
5. Consolidate admin palette separately from public-site tokens.
6. Run existing CI checks and staging smoke tests; production deployment remains out of scope until review and approval.

## Verification boundary

This mapping is based on source inspection and selector inventory. It does not claim that the live site was opened in a browser, that computed styles were inspected, or that visual tests were run. No HTML, CSS, API, database, booking, or deployment behavior was changed by this audit.


## Verification update — 2026-12-27

A fresh read of the current branch confirms that the Admin cascade is **not yet unified** and must not be treated as visually validated:

- Admin stylesheet load order is `remy-identity.css`, `remy-admin-studio.css`, `remy-admin-rebrand.css`, `remy-admin-editorial.css`, then `remy-guest-gallery.css`.
- `admin.html` still contains three inline `:root` declarations. They define light palettes first and a dark palette later in the document; their exact placement relative to runtime theme initialization must be preserved and tested.
- `remy-admin-studio.css` contains a dark `:root` token set (one root block, 11 `!important` declarations, 16 media queries).
- `remy-admin-rebrand.css` contains 76 `!important` declarations; `remy-admin-editorial.css` contains 249. Both remain later in the cascade than the Studio stylesheet and still contain substantial hard-coded visual overrides.
- The current markup links all five stylesheets in the order above. Do not remove or reorder them until selector coverage, inline theme behavior, and screenshots across login/dashboard/editor states are verified.
- The public page still loads 15 stylesheets. The mobile card-visibility fix remains last in the cascade and includes high-specificity mobile rules; retain it until destination/tour cards are checked at narrow and tablet widths.

### Verification status

The current PR head is `d6731ce1a071df3190bc2b651da76cb4bfbefb31`. For this head, the production runtime smoke workflow completed successfully; the website quality and live EUR-to-EGP browser workflows were still in progress at the time of inspection. These workflow results do not constitute visual browser QA of the Admin palette or mobile cards.

### Safe next implementation step

Before further palette consolidation, inventory the three inline theme blocks and the runtime theme-switch/persistence code, then test whether the dark Studio tokens or the earlier light tokens are the intended default. Only then remove one conflicting declaration at a time and run the full Admin interaction suite.


## Admin theme runtime inspection — 2026-12-27

Inspection of the actual `admin.html` theme code clarifies the intended behavior:

- The dashboard is explicitly styled as a dark workspace by the final `remy-admin-midnight-surfaces` inline style block; the current intended default is dark, not light.
- The theme picker offers Lagoon, Desert and Midnight presets. The picker and custom color controls update only `--green`, `--gold`, `--studio-primary` and `--studio-accent`.
- Theme preferences are stored in browser-local `localStorage` under `remy-studio-colors`; they are not account-wide settings and do not sync between browsers/devices.
- The dark surface treatment is implemented in a late inline style block with many `!important` rules. Removing the earlier light root blocks alone would not consolidate the cascade, and changing the final block could regress many dashboard modules.
- Safe consolidation therefore requires a deliberate theme contract: decide which surfaces are preset-controlled versus fixed dark surfaces, map all affected components, and verify login, dashboard, tables, forms, media library, content editors, and responsive navigation before deleting any legacy rule.

No further Admin CSS or runtime theme behavior was changed in this verification pass. The current PR head's new documentation commit did not have an associated Actions run returned by the workflow query; earlier workflow status must not be assumed to validate this latest commit.
