# REMY visual consistency review

**Scope:** source-level review of the standalone studies on `design/remy-visual-directions-lab`. This is not a rendered-browser audit and does not authorize a production change.

## Files reviewed

- `remy-visual-directions.html`
- `remy-complete-direction-studies.html`
- `remy-hybrid-identity-concept.html`
- `remy-destination-page-study.html`
- `remy-tour-detail-booking-study.html`
- `remy-connected-guest-journey.html`

## Consistent design decisions

The hybrid identity, destination, tour detail and journey studies share the same core palette:

| Token | Value | Role |
|---|---|---|
| Sinai Pine | `#263C39` | Brand, headings, navigation |
| Red Sea Teal | `#147F83` | Eyebrows, secondary emphasis |
| Desert Rock | `#B66D45` | Primary booking accent |
| Sandstone | `#D2B995` | Fine accents and separators |
| Linen | `#F4F0E8` | Warm page surfaces |
| Chalk | `#FBF9F4` | Main content surfaces |
| Ink | `#202725` | Body text |
| Muted | `#68736F` | Supporting text |

The shared typographic direction is editorial serif headings with a plain sans-serif reading face. The page hierarchy is also coherent: destination discovery, tour decision, then booking request. Group tours and private enquiries are visually separated. Prices shown in these studies are limited to the already supplied published values (€49 and €55 in the sample pages).

## Verification completed

All six HTML studies were fetched successfully from the isolated branch. Each includes a viewport declaration, `noindex,nofollow`, and a `prefers-reduced-motion` rule. The destination and detail studies include narrow-screen layout rules. The connected journey links to the hybrid, destination and tour detail studies.

This is a source-level check only. It does not prove pixel-perfect rendering across real devices or browsers.

## Refinements to carry into the next iteration

1. **Lock the shared tokens:** retain the palette above and use the same names/values in every page rather than introducing near-duplicate colors.
2. **Normalize navigation:** keep the REMY wordmark, restrained links and one primary action; on small screens, avoid hidden navigation that contains the only route to booking.
3. **Normalize actions:** terracotta is the primary booking action; teal is informational/secondary. Use one dominant action per section.
4. **Clarify booking state:** repeat the same concise statement wherever a request appears: request received does not mean confirmed; REMY confirms manually.
5. **Use real assets only after approval:** replace every abstract placeholder with correctly licensed or user-approved photography, then generate responsive sizes and modern formats.
6. **Keep detail data authoritative:** populate itinerary, duration, inclusions, pickup information and private-tour pricing only from verified tour records.
7. **Check contrast and focus states:** perform WCAG contrast checks and keyboard/focus review during the rendered-browser QA stage.
8. **Test actual viewports:** review 360px, 390px, 768px, 1024px and wide desktop layouts, including long tour names and content overflow.

## Current recommendation

Use **REMY — The Soul of Sinai** hybrid as the master visual direction. Keep the destination page calm and choice-led, the tour page information-led, and the booking request compact and explicit. Do not combine all page content into one long homepage or add extra CTAs merely for decoration.

## Isolation and release status

This review and all related prototypes remain on `design/remy-visual-directions-lab`. They are standalone studies, not imported into the live site. No production branch, deployment, database, storage bucket, API contract or customer booking data was changed. No merge or deployment is authorized by this review.
