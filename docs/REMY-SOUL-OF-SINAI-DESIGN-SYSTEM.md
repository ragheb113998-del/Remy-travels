# REMY TRAVELS — The Soul of Sinai
## Unified visual direction and implementation brief

**Status:** Design direction approved for exploration; visual implementation is not yet applied.
**Scope:** Public website and Admin Studio.
**Principle:** One brand world, two purpose-built experiences.

## 1. Creative concept

The Soul of Sinai combines three complementary qualities:
- **Editorial luxury:** confident typography, generous composition, restrained detailing and a travel-journal sensibility.
- **Contemporary Red Sea clarity:** clean navigation, legible information, clear booking paths and modern responsive components.
- **Wild Sinai atmosphere:** cinematic landscape photography, natural textures, warm light and restrained motion.

The result must feel unmistakably rooted in Dahab and South Sinai—not like a generic tour marketplace, resort template or adventure-sports brand.

Brand line: **Between the desert and the deep blue.**

## 2. Design tokens

| Token | Value | Role |
|---|---|---|
| Sinai Pine | `#263C39` | Primary brand, navigation, deep surfaces |
| Red Sea Teal | `#147F83` | Interactive accents, links, selected states |
| Desert Rock | `#B66D45` | Editorial emphasis, warm accent |
| Sandstone | `#D2B995` | Secondary surfaces, borders and warm details |
| Linen | `#F4F0E8` | Main light canvas |
| Chalk | `#FBF9F4` | Cards and content surfaces |
| Ink | `#202725` | Primary text |
| Muted | `#68736F` | Supporting text |

Use pine and ink for contrast; teal for functional interaction; rock sparingly. Avoid large gradients, purple hues, glassmorphism and decorative shadows. Color must never be the only way to communicate state.

## 3. Typography

- **Display/editorial:** Cormorant Garamond (or the already available Playfair Display where asset compatibility requires it).
- **Interface/body:** DM Sans.
- **Micro-labels/data:** DM Sans with restrained uppercase tracking; use tabular numerals for prices and metrics.
- Keep body copy highly readable. Do not use display serif for dense tables, form labels or operational data.

Prefer existing locally hosted font assets. Do not introduce remote font dependencies without a performance reason.

## 4. Public website experience

### Homepage hierarchy
1. Compact, accessible navigation with one primary booking action.
2. Cinematic hero using authentic Sinai/Red Sea imagery; headline and booking action remain readable and visible immediately.
3. Destination discovery: ten geographic destinations plus the separate Tour Packages category.
4. Group Tours and Private Tours as distinct, non-duplicated paths.
5. Selected experiences and tour cards with consistent image ratios, concise descriptions, duration and verified price.
6. The 13-card service/destination system, including accommodation, intercity transfers/limousine and airport transfers.
7. Guest stories, verified review content and gallery in the established lower-page position.
8. Clear practical information, policies and footer.

### Image direction
Use authentic, licensed or owner-supplied imagery. Prioritize real landscapes, guests and experiences. Avoid fabricated guest photography, generated review imagery, mismatched destinations and repeated stock images. Every image needs a deliberate focal point and mobile crop.

### Booking UX
- Make the next action obvious and minimize competing buttons.
- Keep booking forms short and accessible.
- Explain that requests are manually confirmed; do not imply instant confirmation or online payment.
- Preserve current booking API contracts, validation, D1 records and WhatsApp continuation behavior unless separately tested and approved.
- Never collect card data while online payments are not enabled.

## 5. Admin Studio experience

Admin is an operational control room, not a marketing landing page:
- Same brand tokens, but denser layouts and stronger information hierarchy.
- Pine sidebar; linen workspace; chalk panels; teal for active controls; rock only for selective emphasis.
- Clear dashboard priorities: new booking requests, pending actions, tour catalogue health and media status.
- Tables remain readable with sticky or clear headers, status text and accessible action controls.
- Forms use consistent labels, help text, validation and save-state feedback.
- Destructive actions require explicit confirmation and clear recovery guidance.
- Responsive navigation must remain usable on phones; tables may scroll within their own container rather than overflow the page.

Do not invent dashboard metrics, reviews or booking activity.

## 6. Motion and interaction

Use motion to support orientation, not decoration:
- A short hero entrance and restrained section reveals.
- Small hover/focus transitions on cards and controls.
- No animation may delay booking access, hide important text, or create layout shifts.
- Respect `prefers-reduced-motion`; touch devices must never depend on hover to reveal content.

## 7. Responsive rules

Design and verify at 360/390px, 768px, 1024px and 1440px:
- No horizontal page overflow.
- No overlapping cards or clipped titles.
- Destination and tour names stay visible without hover.
- Touch targets should be comfortably usable (aim for 44px).
- Images preserve intentional focal crops.
- Admin tables scroll inside their wrapper; forms collapse to one column on narrow screens.

## 8. Accessibility and performance

- Target WCAG 2.2 AA contrast and keyboard usability.
- Visible focus, semantic headings, labels, alt text and accessible dialogs.
- Reserve media dimensions to prevent CLS.
- Use responsive AVIF/WebP where supported, lazy-load below-the-fold media and provide video posters.
- Keep hero media small and intentional; do not autoplay unmuted video.
- Targets: LCP under 2.5s, CLS under 0.1, and no avoidable third-party blocking.

## 9. Technical guardrails

- Preserve existing routes, SEO metadata, sitemap, canonical URLs, schema markup, language behavior and analytics.
- Preserve D1 schema, booking endpoints, authentication, authorization and Cloudflare bindings.
- Keep production data untouched during design work.
- Use staging for end-to-end testing and browser QA.
- Consolidate overlapping CSS only after mapping load order and checking visual regressions. Existing editorial/admin styles contain competing token overrides; avoid adding another permanent patch layer.
- Any release must be reversible and pass syntax, functional, responsive and accessibility checks.

## 10. Acceptance checklist

- [ ] Brand reads as editorial + coastal contemporary + cinematic Sinai.
- [ ] Public homepage hierarchy is clear and booking is easy to find.
- [ ] All 13 destination/service cards are represented without duplication.
- [ ] Tour content and prices match the authoritative live catalogue.
- [ ] Admin visual language matches the brand while remaining operationally efficient.
- [ ] Mobile card titles and actions remain visible at all target widths.
- [ ] No booking/API/auth/data regressions.
- [ ] Performance and accessibility budgets are checked on staging.
- [ ] Final visual review is completed before production deployment.

## 11. Implementation sequence

1. Inventory current stylesheet order, component ownership and existing responsive fixes.
2. Establish a single token layer and remove conflicting overrides incrementally.
3. Update shared primitives (buttons, fields, cards, typography, spacing).
4. Apply the public-site visual hierarchy without changing data contracts.
5. Align Admin Studio and verify all operational screens.
6. Run staging E2E, responsive browser checks, accessibility checks and performance audit.
7. Merge and deploy only after evidence-based review; retain a rollback path.
