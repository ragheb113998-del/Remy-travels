# REMY TRAVELS — free static website starter

Premium responsive, multilingual (EN / AR / RU / FR / DE) website for REMY TRAVELS, based in Dahab, South Sinai.

## Included
- Responsive editorial-style design inspired by Sinai desert and Red Sea tones.
- Five language selector and Arabic RTL layout.
- Tour catalogue with supplied public prices and summaries.
- Request forms that open WhatsApp with a prefilled enquiry to +20 155 418 5751.
- Accommodation, private transfers, airport pickup, Egypt itineraries and custom-trip enquiry sections.
- Clear request-only / manual confirmation wording; no online payment or card-data collection.
- Petra/Jordan and Jerusalem cross-border disclaimer.
- Basic SEO metadata and social sharing metadata.

## Important current limitation
This is the public-facing frontend starter. Enquiries are handed to WhatsApp and are **not yet stored in a database**. There is no secure admin dashboard in this static-only version. To add persistent bookings and admin CRUD without paid subscriptions, connect a Cloudflare Worker + D1 database (free-tier availability/limits apply) in a second deployment step. Do not describe a WhatsApp enquiry as a confirmed booking.

## Deploy to Cloudflare Pages (free static hosting)
1. Create a GitHub repository and upload `index.html` to its root.
2. In Cloudflare Dashboard open **Workers & Pages → Create → Pages → Connect to Git**.
3. Select the repository. Framework preset: **None**. Build command: leave blank. Build output directory: `/` (or `.` if the UI requires a value).
4. Deploy. Cloudflare will provide a `*.pages.dev` address. Later, a custom domain can be connected if you own one.

No API keys or payment credentials are required for this frontend.
