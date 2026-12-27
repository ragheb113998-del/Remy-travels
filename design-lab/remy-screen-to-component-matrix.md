# REMY TRAVELS — Screen-to-Component Matrix

**Status:** design and implementation planning artifact  
**Branch:** `design/remy-visual-directions-lab`  
**Scope:** public guest experience and private admin workspace  
**Safety boundary:** this document does not authorize production changes. It does not define or change API contracts, database schemas, authentication, payment handling, or customer records.

This matrix translates the approved **REMY — The Soul of Sinai** direction into an implementation map. Screen names below are conceptual labels; they are not claims about existing production routes. Confirm actual routes and source components against the application before implementation.

## 1. Shared experience foundations

| Foundation | Public website | Admin workspace | Acceptance checks |
|---|---|---|---|
| Brand tokens | Linen/chalk surfaces, Sinai Pine, Red Sea Teal, Desert Rock accents | Dark operational surfaces using the same semantic colors | Tokens have one source of truth; sufficient contrast |
| Typography | Editorial serif headlines, readable sans-serif body | Compact sans-serif UI, restrained serif only for page identity | Clear hierarchy; no clipped text |
| Navigation | Destination-led discovery; concise primary navigation | Persistent section navigation; mobile collapsible navigation | Current location is obvious; keyboard accessible |
| Buttons | Few, task-focused booking actions | Clear primary/secondary/destructive hierarchy | Every control has a defined action; no decorative fake controls in production |
| Forms | Short booking request with clear required fields | Validated editing forms with save/cancel states | Labels, errors, focus, loading and success states |
| Trust | Verified review sources and transparent policies | Review/source metadata is not editable as fabricated content | No invented review counts or ratings |
| Responsive behavior | Mobile-first cards and booking flow | Mobile-first operational workflows and tables | No overlap, clipped labels, horizontal overflow |
| Accessibility | Semantic headings, alt text, visible focus, reduced motion | Same, plus accessible status and confirmation patterns | Keyboard-only pass and contrast review |
| Performance | Optimized responsive images; defer non-critical media | Avoid oversized dashboards and unnecessary polling | Measure LCP/CLS/INP on real pages |

## 2. Public website screen matrix

| Proposed screen | User purpose | Reusable components | Data / contract needs (verify; do not assume) | Important states | Responsive & acceptance checks |
|---|---|---|---|---|---|
| Home | Understand REMY and choose where to go | Header, hero, booking entry, destination tiles, featured experiences, trust strip, footer | Published destinations, featured media, selected experiences, approved review summary | Loading, empty featured content, media unavailable | Hero headline and booking entry remain readable on narrow phones; destination cards never overlap |
| Destination directory | Browse all supported destinations | Page intro, destination grid, category filter if supported, breadcrumb | Published destination list and visibility/order fields | Empty list, unavailable image, hidden destination | Cards keep names visible at 360px width; consistent image ratios |
| Destination detail | Understand a destination and discover trips | Destination hero, intro, tour groups, practical info, trust, related destinations | Destination content and associated published tours | No tours, partial content, unavailable media | Clear distinction between group and private tours; no duplicate private-tour cards |
| Tours listing | Compare experiences | Tour card, category tabs/filters if supported, price display, booking CTA | Published tours, category, price/currency, duration and availability fields if present | Loading, no matches, unavailable tour | Price and title remain legible; filter controls wrap without overflow |
| Tour detail | Evaluate one experience | Tour hero, highlights, itinerary, inclusions/exclusions, practical notes, price, booking panel | Tour content and policy facts; exact fields must be checked in source | Missing optional details, unavailable tour, booking disabled | Booking action stays accessible without obscuring content; long itinerary readable |
| Booking request | Submit a request for manual confirmation | Booking summary, traveller details, date/party fields, consent/policy note, submit state | Existing booking request contract must be inspected before implementation | Validation errors, submitting, success/reference, server error | One-column mobile form; preserve entered values after recoverable errors; no payment-card fields |
| Hotels & accommodation | Request hotel assistance | Service intro, hotel cards/details if supported, request form | Existing hotel/service content and booking workflow | No listings, request pending, error | Explain hotel booking is separate and manually confirmed |
| Intercity transfers & limousine | Request a transfer between locations | Transfer intro, route/request fields, service notes, CTA | Supported routes and current transfer request contract | Route unavailable, validation, pending confirmation | Route fields stack cleanly on mobile; do not imply unsupported coverage |
| Airport transfers | Request airport pickup/drop-off | Airport transfer form, pickup details, service notes | Supported airports, locations, transfer request contract | Unsupported route, missing flight details, pending | Essential fields are clear; no invented airport coverage |
| About / story | Build confidence in the operator | Editorial story, image blocks, operating-area summary, trust links | Approved business profile and operating facts | Missing optional media | Keep claims factual and avoid generic filler |
| Guest trust / reviews | Validate service quality | Review summary, review cards or external review links, guest imagery | Verified review source and approved counts; no fabricated testimonials | Source unavailable, no approved media | Attribution remains visible; image consent and alt text checked |
| Policies | Understand booking terms | Policy navigation, readable article layout, last-updated label | Approved Booking, Cancellation & Refund, Privacy policy content | Policy not yet published | Separate pages; readable text on small screens; date accurate |
| Not found / service error | Recover from a broken or unavailable page | Branded error panel, home/destination recovery links | Route and error handling | 404, temporary error, unavailable content | Recovery action visible; no blank screen |

## 3. Admin workspace screen matrix

| Proposed screen | Operator purpose | Reusable components | Data / contract needs (verify; do not assume) | Important states | Responsive & acceptance checks |
|---|---|---|---|---|---|
| Admin sign-in | Securely access operations | Sign-in form, password visibility, error feedback | Existing authentication mechanism and session rules | Invalid credentials, locked/expired session, loading | No credential leakage; usable on phone; no auth redesign without security review |
| Dashboard | Understand operational status | KPI tiles, booking queue, recent activity, shortcuts | Existing aggregate endpoints and permitted metrics | Empty account, partial API failure, loading | Critical booking work first; no misleading placeholder metrics |
| Booking inbox | Find and triage requests | Search, filters, status tabs, booking rows/cards | Existing booking list/query contract | No results, loading, API error | Mobile card layout preserves guest, date, request type and status |
| Booking detail | Review one request | Guest summary, itinerary/request details, internal status, activity timeline | Existing booking detail fields and actions | New, pending, confirmed, cancelled, completed, error | Destructive actions require confirmation; protect personal data |
| Booking status/action flow | Process manual confirmation | Status control, confirmation dialog, notes, action feedback | Exact supported status transitions must be read from backend | Invalid transition, conflict, success, failure | Prevent accidental duplicate actions; clear final state |
| Tour management | Create and maintain experiences | Tour table/cards, editor, media selector, publish visibility | Existing tour schema and CRUD endpoints | Draft, published, hidden, validation error | Group/private classification explicit; no accidental duplicates |
| Tour editor | Edit tour content and pricing | Section editor, price field, image picker, preview | Existing writable fields; EUR pricing rules and any derived display logic | Unsaved changes, invalid price, save failure | Numeric price input; no silent currency conversion or invented fields |
| Destination management | Manage destination pages and visibility | Destination list, editor, image selector, visibility/order controls | Existing destination schema and endpoints | Empty, hidden, save error | Destination names remain visible; ordering is understandable |
| Services management | Manage hotels and transfer service content | Service cards, service editor, request-routing notes | Existing service models and request workflows | Inactive service, missing content, save failure | Clearly separate hotels, intercity transfers and airport transfers |
| Website content studio | Manage homepage, hero, featured media and trust content | Content sections, media library, preview, publish safeguards | Existing content settings and media endpoints | Draft, published, media missing, upload failure | Preview must not expose private admin content; large media optimized |
| Media library | Find and manage approved assets | Media grid, filters, metadata, replace/remove confirmation | Existing R2/media API and access policy | Uploading, unsupported file, failed upload, unused asset | Responsive grid; file size/type visible; confirm destructive actions |
| Reviews / trust controls | Manage approved trust presentation | Source link, approved summary fields, guest-media controls | Verified external source facts and existing content controls | Source stale/unavailable, no approved media | Never allow fabricated ratings or review counts |
| Policy editor | Maintain legal/policy pages | Policy navigation, rich text/plain text editor, last-updated field | Approved policy content and existing content persistence | Draft, published, validation error | Preserve separate policy pages; preview long content |
| Business profile | Maintain operator information | Contact/profile fields, service-area summary | Verified business facts and writable fields | Missing required info, save failure | Public contact details accurate; avoid exposing private settings |
| Regional preferences | Configure locale/display defaults | Currency/language/timezone controls if supported | Existing configuration capabilities | Unsupported option, unsaved changes | Public site remains English-only unless user changes scope |
| Users & roles | Manage authorized staff | User list, role editor, invitation/status controls | Existing authorization model and permission boundaries | Pending invite, revoked access, failure | Least privilege; high-impact changes confirmed |
| Security & integrations | Review connected services and security options | Integration status, connection actions, security settings | Actual configured integrations and supported controls | Connected, disconnected, needs attention | Never display secrets; no unsupported integration promises |
| Notifications | Configure operational alerts | Notification preferences, delivery status | Existing notification capabilities | Disabled, failed delivery, unsaved | Explain what each notification controls |
| Audit activity | Review important admin actions | Activity list, filters, event detail | Existing audit log availability and retention | No events, partial history, loading | Clearly distinguish actual recorded events from unavailable history |
| Settings / danger zone | Manage high-impact configuration | Settings groups, confirmation dialog, re-authentication if supported | Existing settings and security requirements | Pending, denied, completed, error | Destructive controls isolated and strongly confirmed |

## 4. Shared component inventory

| Component | Required behavior | Used in |
|---|---|---|
| Site header / admin navigation | Responsive, semantic, active state, keyboard support | Public and admin shells |
| Breadcrumb | Reflect real hierarchy; omit when it adds no value | Destination, tour, policy and admin detail screens |
| Editorial hero | Responsive media, readable overlay or adjacent text, stable dimensions | Home, destination, about |
| Destination card | Fixed image ratio, visible title, optional factual descriptor | Home, destination directory |
| Tour card | Title, factual category, price only when verified, one clear action | Destination and tour listing |
| Booking summary | Accurate selected experience and request details | Tour detail, booking, admin detail |
| Form field | Label, hint, validation, error and disabled states | All forms |
| Status badge | Consistent labels and semantic colors | Admin booking and content workflows |
| Data table / mobile record card | Same information hierarchy across viewport sizes | Admin lists |
| Empty / error / loading state | Explain status and offer safe recovery | All data-driven screens |
| Confirmation dialog | Explain consequence and require deliberate action | Admin destructive/high-impact actions |
| Media picker | Preview, file metadata, upload state, permission-aware actions | Tour, destination, content editors |
| Toast / inline feedback | Announce save and error outcomes accessibly | Admin operations |
| Policy article | Comfortable reading width and clear update date | Public policy pages and admin editor |

## 5. Data-contract and implementation guardrails

1. Treat all data/API mappings in this document as **to be verified**. Inspect the existing application and backend before connecting any screen.
2. Do not rename endpoints, fields, status values, database columns, D1 bindings, R2 buckets, or authentication behavior as part of visual implementation.
3. Do not invent booking statuses or transitions. Build only around transitions already supported by the server.
4. Preserve manual booking confirmation. No online payment integration or card-data collection is in scope.
5. Preserve the distinct hotel request flow: requests go to the admin, then the operator confirms with the hotel.
6. Use only approved destination/tour content, prices, operating areas, policies and review figures.
7. Distinguish draft/preview from published content. Any publish or delete action needs an explicit confirmation and a recoverable error path where feasible.
8. Keep the design branch isolated. No production deploy, merge, database migration, or media mutation is authorized by this planning document.

## 6. Release acceptance checklist

### Public experience
- [ ] Every agreed public screen has a clear purpose and one primary action.
- [ ] Destination and tour names remain visible at 360px and 390px viewport widths.
- [ ] No overlapping cards, clipped controls, or unintended horizontal scrolling.
- [ ] Group and private tour sections are distinct; private tours are not duplicated.
- [ ] Booking requests follow the verified existing contract and remain manual-confirmation requests.
- [ ] Hotel and transfer request flows are clearly differentiated.
- [ ] Policy links and factual trust information are accurate.
- [ ] Images have stable dimensions, useful alt text and optimized delivery.
- [ ] Keyboard navigation, focus visibility, contrast and reduced-motion behavior pass review.

### Admin experience
- [ ] Every screen is mapped to an existing verified capability or explicitly marked as future scope.
- [ ] Booking queue and detail preserve all operationally important fields.
- [ ] Status actions match backend-supported transitions and require confirmation when consequential.
- [ ] Editors preserve existing fields and do not silently discard unsaved work.
- [ ] Upload, save, publish and delete flows expose loading, success and error states.
- [ ] Role and permission boundaries are preserved.
- [ ] Mobile workflows remain usable without table overflow or hidden critical actions.

### Technical and release safety
- [ ] Actual production routes, components and API contracts have been inspected before implementation.
- [ ] Automated checks and build pass on the isolated branch.
- [ ] Real browser testing covers desktop and mobile viewports.
- [ ] Accessibility and performance checks are recorded with measured results.
- [ ] No unintended changes to production configuration, D1, R2, bookings or customer data.
- [ ] Merge and deployment happen only after explicit approval.

## 7. Recommended implementation sequence

1. **Source inventory:** map actual routes, components, data contracts and current behavior to this matrix.
2. **Design foundations:** consolidate tokens, typography, spacing, buttons, cards, forms and status patterns.
3. **Public shell and discovery:** header/footer, homepage, destination directory and destination details.
4. **Tour and booking journey:** listings, details, booking request and confirmation/error states.
5. **Service and trust pages:** hotels, transfers, about, reviews and policies.
6. **Admin shell:** navigation, dashboard, booking inbox and booking detail.
7. **Admin content operations:** tours, destinations, services, content studio and media.
8. **Admin governance:** policies, profile, users/roles, security, notifications and audit.
9. **Integrated QA:** responsive, accessibility, performance, data integrity and regression tests.
10. **Release review:** report verified results and unresolved risks; request approval before merge/deploy.

---

**Current limitation:** this is a traceability and planning matrix, not evidence that each proposed screen or component already exists in production. Actual routes, contracts, and browser behavior must be inspected before implementation.
