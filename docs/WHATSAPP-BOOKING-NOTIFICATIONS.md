# REMY TRAVELS customer-initiated WhatsApp booking flow

REMY TRAVELS does not send automated WhatsApp messages through Meta Cloud API.

## Customer journey

1. The visitor submits the booking form on the website.
2. The website saves the booking request in D1 and returns a booking reference.
3. The confirmation screen displays a WhatsApp link with a prefilled message containing the booking reference and the details supplied by the visitor.
4. The visitor chooses whether to open WhatsApp and must press Send themselves.
5. The booking remains a request pending review. It is not confirmed automatically.

## WhatsApp destination

The customer-initiated link opens the public REMY TRAVELS WhatsApp contact using the international number configured in the website.

## Message content

The prefilled message includes the customer's name, experience, booking type, requested travel date, guest count, nationality, contact details, pickup/hotel notes, and private quote when applicable. Missing optional details are clearly marked as not specified.

## Operational and privacy guarantees

- Saving a booking does not depend on WhatsApp being installed, available, or opened.
- The browser does not send a WhatsApp message automatically. The customer must review and send it.
- No Meta access token, phone-number ID, approved template, webhook secret, or WhatsApp API binding is required.
- No WhatsApp opt-in checkbox or automated WhatsApp consent record is required for this customer-initiated message.
- Do not place customer contact details in analytics, public logs, or URLs other than the WhatsApp compose link the customer explicitly opens.
- Admin booking review and manual confirmation remain authoritative.
- A customer who closes WhatsApp without sending still has a saved booking request and can use the booking reference to track it.
