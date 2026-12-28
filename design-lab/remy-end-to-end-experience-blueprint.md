# REMY TRAVELS — End-to-End Experience Blueprint

**Status:** Design-lab artifact only  
**Branch:** `design/remy-visual-directions-lab`  
**Production impact:** None. No production code, API, database, media bucket, customer data, or deployment was changed.

## 1. Experience architecture

The public website and admin workspace share one identity system but serve different jobs:

- **Public experience:** warm, editorial, cinematic, confidence-building, and focused on helping a guest choose and request a journey.
- **Admin workspace:** dark, operational, information-dense, and focused on safely managing requests and site content.

Shared design tokens: Sinai Pine `#263C39`, Red Sea Teal `#147F83`, Desert Rock `#B66D45`, Sandstone `#D2B995`, Linen `#F4F0E8`, Chalk `#FBF9F4`, Ink `#202725`, Muted `#68736F`.

## 2. Public guest journey

```text
Home
 ├─ Choose a destination
 │   └─ Destination overview
 │       ├─ Browse group experiences
 │       ├─ Request a private journey
 │       └─ Read practical destination information
 ├─ Browse experiences
 │   └─ Tour detail
 │       └─ Booking request
 │           └─ Request received / awaiting manual confirmation
 ├─ Hotels & accommodation
 │   └─ Hotel request → team checks with property → confirmation
 ├─ Intercity transfers
 │   └─ Transfer request → team review → confirmation
 └─ Airport transfers
     └─ Pickup request → team review → confirmation
```

### Required guest-facing states

- Loading and empty states for destination and tour listings.
- Clear distinction between group and private formats; never duplicate the same tour card to represent both.
- Unavailable / request-only state where availability is not live.
- Form validation, submission pending, request received, and recoverable error states.
- A clear statement that a request is not a confirmed booking until the team confirms it.
- Hotel requests remain a separate workflow from tour requests.
- No card-payment fields or implied online payment flow.

## 3. Admin workspace architecture

The admin workspace is organized around the work the team needs to complete:

1. **Overview** — new requests, items requiring attention, operational summary.
2. **Bookings** — tour requests, details, internal status, guest communication and confirmation notes.
3. **Experiences** — tour catalogue, group/private availability configuration, descriptions, prices, inclusions and visibility.
4. **Destinations & services** — destination content, hotel requests, intercity transfers and airport transfers.
5. **Website content studio** — homepage sections, hero content, featured media, guest trust content, policies and brand assets.
6. **Settings & access** — business profile, regional preferences, roles, security, notifications, integrations and audit activity.

### Admin booking lifecycle

```text
New request
  → Review guest details
  → Check operational availability
  → Contact provider when required
  → Confirm with guest OR request clarification
  → Complete / cancel / decline with reason
```

The interface must distinguish **request status** from **payment status**. Do not invent payment states when no payment integration exists. Every consequential status change should be attributable to an authorized admin and recorded in an audit trail where supported.

## 4. Shared interaction patterns

| Pattern | Public website | Admin |
|---|---|---|
| Navigation | Compact editorial header; clear destination and experience paths | Persistent section navigation with mobile-friendly collapse |
| Cards | Image-led, concise, one primary action | Dense data cards/tables with clear status and actions |
| Forms | Short, guest-friendly, context-specific | Explicit labels, validation, safe defaults |
| Status | Request received / awaiting confirmation | New, reviewing, awaiting guest/provider, confirmed, completed, cancelled |
| Media | Cropped, optimized editorial imagery | Upload/replace, preview, visibility and alt-text controls |
| Feedback | Inline success/error and next steps | Toast/inline result plus audit context |
| Destructive actions | Not applicable to guest browsing | Confirm before delete, hide, revoke or overwrite |

## 5. Content and data integrity rules

- Preserve existing published EUR prices; do not silently convert, round or invent prices.
- Keep the established cancellation policy: free cancellation before 48 hours, with full terms shown on the policy page.
- Keep hotel arrangements separate from tour bookings.
- Use only verified review integrations and verified review totals; never create sample testimonials that could be mistaken for real guests.
- Use verified business contact details and service coverage only.
- Do not invent pickup times, live availability, hotel inventory, route promises or tour inclusions.
- Keep the public site and admin UI English-only.
- Keep admin routes out of search indexing.

## 6. Responsive and accessibility requirements

- Design and review at narrow mobile, large mobile, tablet and desktop widths.
- No overlapping cards, clipped labels, hidden titles or horizontal page overflow.
- Use semantic headings, visible focus states, keyboard-operable controls and accessible form labels.
- Maintain readable contrast and comfortable touch targets.
- Respect `prefers-reduced-motion`; motion must never delay access to booking actions.
- Avoid layout shifts by reserving image dimensions and stable content space.
- Target mobile LCP below 2.5 seconds and CLS below 0.1, measured on the production implementation rather than assumed from this static study.

## 7. Implementation sequence

1. Approve the public website visual system and page hierarchy.
2. Approve the admin workspace hierarchy and booking lifecycle.
3. Map each approved screen to the existing production components and data contracts.
4. Implement in an isolated feature branch; preserve current API and database behavior unless a separately reviewed change is required.
5. Use real approved photography and optimized responsive image variants.
6. Add automated checks for build, routes, form validation and critical workflows.
7. Perform real browser QA at mobile, tablet and desktop breakpoints, including admin access and booking lifecycle.
8. Review security, privacy, accessibility, SEO and performance.
9. Present a release diff and test evidence for explicit approval before merge or deployment.

## 8. Related design studies

- [Complete public website study](remy-complete-public-website-study.html)
- [Unified admin workspace study](remy-unified-admin-workspace-study.html)
- [Admin booking management study](remy-admin-booking-management-study.html)
- [Admin experience management study](remy-admin-experience-management-study.html)
- [Admin destinations and services study](remy-admin-destinations-services-study.html)
- [Admin website content studio study](remy-admin-website-content-studio-study.html)
- [Admin settings and access study](remy-admin-settings-access-study.html)
- [Unified design system study](remy-unified-design-system-study.html)

## 9. Scope and limitations

This document is a product and implementation blueprint, not a working application. The linked HTML studies are static concept artifacts. Their buttons do not submit real requests, and no live browser/device test is claimed. Placeholder artwork must be replaced before production. The production website and admin remain untouched.
