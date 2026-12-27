# REMY TRAVELS — Public Forms, Media & Gallery Contracts

**Branch:** `design/remy-visual-directions-lab`  
**Purpose:** Continue the source-only contract audit with public form serialization and media/gallery administration. This document supplements `remy-backend-ui-contract-map.md`; it does not authorize production changes.

## Evidence and safety
- **Verified** means the form handler and route implementation were both inspected.
- **Partial** means one side or a subset of fields was inspected.
- **Unknown** means the contract needs more source or isolated staging evidence.
- No API requests were sent. No D1/R2 storage was read or changed. No production or `main` changes were made.

## 1. Public forms

### A. Tour booking form — `#bookingForm`

**Client handler:** `saveEnquiry(form, 'tour')`, invoked by `bookingForm.onsubmit`.

The form serializes named controls with `Object.fromEntries(new FormData(form).entries())`. The handler validates contact as either a basic email or phone-like value before submission.

**Verified payload sent to `POST /api/bookings`:**
- `name` ← `name`
- `contact` ← `contact`
- `nationality` ← `nationality`
- `language` ← current client language
- `serviceType` ← literal `tour`
- `service` ← `Group tour — ` or `Private tour — ` + selected experience
- `date` ← `date`
- `guests` ← numeric conversion of `travellers`
- `notes` ← booking mode / private quote context + optional notes

The form markup also includes booking mode, experience summary, private-price quote state and traveller/contact/date/nationality controls. Only the values listed above are persisted in the booking payload; the booking mode and private quote are folded into `service` / `notes`, not sent as dedicated API fields.

**Server checks:** rate limit 8 per minute bucket; required name/contact/service/nationality and valid non-past ISO date; maximum lengths; guests must be an integer from 1 to 20. Optional pickup, duration, budget and notes are accepted and length-limited by the handler, but this homepage serializer does not populate pickup/duration/budget as dedicated fields.

**Response:** HTTP 201 with `{ok:true, bookingCode, id}`; reference prefix `RT-`. The UI shows a saved-request confirmation and tracking reference. This is an enquiry, not confirmed availability.

**Gap:** The exact selected tour ID/slug is not sent; experience is a text label. Any redesign must preserve this contract unless a deliberate API migration is separately approved.

### B. Custom trip / service enquiry form — `#tripForm`

**Client handler:** `saveEnquiry(form, 'custom')`, invoked by `tripForm.onsubmit`.

The form serializes its named controls, including:
- name, contact
- optional travel date
- travellers
- interest
- trip length
- notes

The client maps the interest text to one of four request types:
- accommodation/hotel wording → `hotel`
- airport wording → `airport`
- intercity/limousine/transfer wording → `transfer`
- everything else → `custom_trip`

For hotel requests only, the client requires a WhatsApp-style international number. It sends `POST /api/service-requests` with `{requestType,name,contact,details:data}`; the full original form values are stored inside `details`.

**Server checks:** rate limit 8; request type must be one of `hotel`, `transfer`, `airport`, `custom_trip`; name/contact required and length-limited; details must be an object; hotel contact is normalized and must match international E.164-like format. Details are capped at 5,000 serialized characters; oversized details are replaced with a reference and explanatory note.

**Response:** HTTP 201 with `{ok:true, requestCode, id}`; reference prefix `RS-`.

**Important limitation:** The request type classifier depends on matching the visible interest option's text. Changing labels or adding new interest values without updating the classifier can silently route enquiries to `custom_trip`. The server does not independently interpret the `interest` field.

## 2. Media upload

### Admin uploader
The admin sends the raw file body to `POST /api/media/upload`, with the file MIME type as `Content-Type`. Upload requires a valid admin session and is rate-limited to 15 uploads per minute bucket.

Server-side checks include:
- supported image MIME types: JPEG, PNG, WebP, AVIF, GIF
- supported video MIME types: MP4, WebM, M4V
- file signature inspection (not MIME alone)
- maximum image size: 25 MB when media bucket is configured; otherwise 1.4 MB for the D1 fallback path
- maximum video size: 95 MB; video requires configured media bucket
- bounded streaming upload and minimum byte checks

The response includes a media URL and `resource_type`; admin code validates that returned URLs are same-origin `/api/media/` paths before linking them to content.

**Unknown:** Exact production storage provider/binding health, bucket permissions, and deployed upload behavior are not established by source inspection.

## 3. Guest galleries

Admin UI uses categories `review` and `memory`.

| UI action | Request | Server contract |
|---|---|---|
| Load gallery | `GET /api/gallery/manage?category=review|memory` (or no category) | Session gate is present before these routes. Returns `{items:[{id,url,category,created_at,sort_order}]}`. |
| Add uploaded photo | `POST /api/gallery/manage`, JSON `{url,category}` | Requires REMY `/api/media/` path and allowed category. Duplicate returns 200; new item returns 201. |
| Reorder | `PATCH /api/gallery/manage/order`, JSON `{category,ids:[...]}` | Validates category, UUID IDs, uniqueness, and exact membership of current gallery; stale list returns 409. |
| Remove from gallery | `DELETE /api/gallery/manage/:uuid` | Removes gallery record; media file is retained. Missing item returns 404. |

**Verified distinction:** Removing an item from the gallery does not delete the underlying media object.

## 4. See Breeze hotel gallery

| UI action | Request | Server contract |
|---|---|---|
| Load hotel photos | `GET /api/hotels/see-breeze/media` | Public read; returns ordered `items`. |
| Add uploaded photo | `POST /api/hotels/see-breeze/media`, JSON `{url}` | Requires admin session; URL must resolve to same-origin REMY media path; duplicates are reported without creating another row. |
| Replace photo | `PATCH /api/hotels/see-breeze/media/:uuid`, JSON `{url}` | Requires admin session; duplicate URL returns 409; preserves gallery record identity/order. |
| Reorder photos | `PATCH /api/hotels/see-breeze/media/order`, JSON `{ids:[...]}` | Requires admin session; validates UUIDs and exact current membership; stale list returns 409. |
| Remove photo | `DELETE /api/hotels/see-breeze/media/:uuid` | Requires admin session; removes gallery record, not necessarily underlying media object. |

## 5. Authorization map correction / priority

The router has a broad session gate before the guest-gallery management routes. Therefore the gallery management routes listed above are session-protected in the inspected dispatcher.

However, the following route branches appear **before** that broad gate and do not show their own `validSession` call:
- `GET /api/tours/manage`
- `POST /api/tours`
- `PATCH /api/tours/:id`
- `PATCH /api/tours/:id/visibility`
- `DELETE /api/tours/:id`
- `POST /api/tours/import`
- `GET/PUT /api/site-settings`
- `GET/PUT /api/pages/manage`

The broad gate later in the dispatcher does not protect routes that have already returned. This makes the authorization concern more specific than a generic uncertainty: the reviewed route ordering indicates these branches bypass that later gate. Still, this is a source-level finding only; do not attempt live access against production.

Routes that explicitly show session checks include bookings list/status, service-request list/status, media upload, hotel gallery mutations, and the guest-gallery management block.

**Required next action:** review this authorization issue as a security fix on an isolated branch, then test it only against a disposable staging project with separate secrets and data. Do not use customer or production records.

## 6. Remaining audit work
1. Inspect all remaining admin UI controls for AI Studio, translations, gallery display toggles, media inventory, and site settings to finish the component-to-endpoint map.
2. Inspect the exact full tour route validation and route ordering, then add automated authorization regression tests.
3. Confirm staging infrastructure exists and is isolated before any browser/API testing.
4. Only after those steps, begin implementing the approved visual system against verified payloads.

