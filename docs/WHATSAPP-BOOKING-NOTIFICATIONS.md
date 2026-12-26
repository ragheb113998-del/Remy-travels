# REMY TRAVELS WhatsApp booking notifications

## Message flows

### Owner-only automated alert

After a tour booking has been successfully inserted into D1, the server makes a best-effort request to Meta WhatsApp Cloud API and sends an approved template notification to the REMY TRAVELS operations number:

- WhatsApp sender/business number: +201554185751
- Owner alert recipient: +201280988388
- Destination environment variable: `WHATSAPP_BOOKING_ALERT_TO=+201280988388`

The owner alert contains six template variables, in this order:

1. Booking reference
2. Customer name
3. Requested service
4. Requested travel date
5. Number of guests
6. Nationality

The alert is sent only to the owner/operations recipient. The website does not automatically message the customer. The WhatsApp call is best-effort: a Meta/API or status-log failure must not undo a saved booking or change the successful booking response.

### Customer-initiated WhatsApp contact

1. The visitor submits the booking form on the website.
2. The website saves the booking request in D1 and returns a booking reference.
3. The confirmation screen displays a WhatsApp link with a prefilled message containing the booking reference and details supplied by the visitor.
4. The customer must review the message and press Send themselves.
5. The booking remains a request pending review. It is not confirmed automatically.

## Required Cloudflare Pages environment variables

Configure these in the production Pages environment (and separately in preview if needed):

- `WHATSAPP_ACCESS_TOKEN`: Meta WhatsApp Cloud API access token. Store as a secret; never commit it.
- `WHATSAPP_PHONE_NUMBER_ID`: Meta phone-number ID for the sender/business number +201554185751.
- `WHATSAPP_BOOKING_TEMPLATE`: exact name of the approved Meta template.
- `WHATSAPP_BOOKING_ALERT_TO`: `+201280988388` (recipient in international format).
- `WHATSAPP_GRAPH_VERSION`: optional; defaults to `v27.0`.

The sender must be connected to the WhatsApp Business Platform and have permission to send the approved template. The recipient must be a valid WhatsApp account. Do not configure the sender number as its own recipient.

## Meta template requirements

Create and obtain approval for an English utility template. It must contain six body placeholders matching the variable order above. Suggested body:

`New REMY TRAVELS booking: {{1}}. Guest: {{2}}. Service: {{3}}. Travel date: {{4}}. Guests: {{5}}. Nationality: {{6}}. Please review the request in the admin dashboard. This is not a confirmed booking.`

The template name configured in Cloudflare must exactly match the approved Meta template name. Until the token, phone-number ID, recipient, and approved template are configured, the server records the alert as not configured or not requested; it does not pretend that a message was delivered.

## D1 status tracking

Apply migration `0005_whatsapp_message_statuses.sql` to the production D1 database. The API records the owner's latest alert state against the booking, including `not_configured`, `failed`, or `accepted_by_meta`. `accepted_by_meta` means Meta accepted the API request; it is not proof that the recipient device received or read the message.

## Privacy and booking guarantees

- Customer contact details are not included in the owner alert template.
- The browser does not call Meta or receive the access token.
- No automated customer message is sent by this integration.
- Admin review and manual confirmation remain authoritative.
- Saving a booking does not depend on WhatsApp being installed, available, or configured.
- A customer who closes WhatsApp without sending still has a saved booking request and can use the booking reference to track it.
