# REMY TRAVELS WhatsApp booking notifications

## What happens after a booking

Once a booking request has been safely saved in D1, the site can send:
- A customer booking-received WhatsApp template in the language selected on the website.
- A separate owner alert to the REMY WhatsApp number, using an English template.

The API response status `accepted_by_meta` means Meta accepted the message request and returned a message ID; it does **not** prove delivery or read status. Delivery/read confirmation requires a configured Meta webhook and a later status event. A booking request is **not** a confirmed reservation. The customer template must clearly say the team will check availability and confirm separately. WhatsApp delivery failure never deletes or rejects the saved booking.

## Cloudflare Pages configuration

Set these as production secrets/variables in the Cloudflare Pages project. Keep tokens private; never paste them into GitHub or public code.

Required for customer messages:
- `WHATSAPP_ACCESS_TOKEN`: Meta WhatsApp Cloud API access token.
- `WHATSAPP_PHONE_NUMBER_ID`: WhatsApp Business Platform phone-number ID (not the visible phone number).
- `WHATSAPP_BOOKING_TEMPLATE`: exact name of the approved customer template.

Optional owner alerts:
- `WHATSAPP_ADMIN_ALERT_TO`: REMY owner's WhatsApp number in E.164 format, e.g. `+201554185751`.
- `WHATSAPP_ADMIN_ALERT_TEMPLATE`: exact name of a separate approved owner-alert template. If omitted, owner WhatsApp delivery is skipped.
- `WHATSAPP_GRAPH_VERSION`: optional Meta Graph API version override. The code currently defaults to `v27.0`.

## Customer template contract

The customer template must be approved by Meta and contain six body placeholders in this exact order:

1. Guest name
2. Requested experience
3. Requested travel date
4. Number of guests
5. Booking reference
6. Booking tracking URL

Suggested English body:

Hello {{1}}, thank you for choosing REMY TRAVELS. We have received your request for {{2}} on {{3}} for {{4}} guest(s). Your reference is {{5}}. Track your request: {{6}}. Our Dahab team will check availability and contact you to confirm. This message is a request receipt, not a confirmed reservation.

Suggested Arabic body:

مرحباً {{1}}، شكراً لاختيارك REMY TRAVELS. استلمنا طلبك لرحلة {{2}} بتاريخ {{3}} لعدد {{4}} أفراد. رقم طلبك هو {{5}}. يمكنك متابعة الطلب من هنا: {{6}}. سيراجع فريقنا في دهب التوافر ويتواصل معك لتأكيد الحجز. هذه رسالة استلام طلب وليست تأكيداً نهائياً للحجز.

Suggested additional translations for WhatsApp Manager (keep the six placeholders in exactly the same order):

**Russian (ru)**
Здравствуйте, {{1}}! Спасибо, что выбрали REMY TRAVELS. Мы получили ваш запрос на поездку {{2}} на {{3}} для {{4}} гостей. Номер запроса: {{5}}. Отслеживайте запрос: {{6}}. Наша команда в Дахабе проверит наличие мест и свяжется с вами для подтверждения. Это подтверждение получения запроса, а не подтверждённое бронирование.

**Polish (pl)**
Dzień dobry, {{1}}! Dziękujemy za wybór REMY TRAVELS. Otrzymaliśmy prośbę o wycieczkę {{2}} w dniu {{3}} dla {{4}} osób. Numer zgłoszenia: {{5}}. Śledź zgłoszenie: {{6}}. Nasz zespół w Dahabie sprawdzi dostępność i skontaktuje się z Tobą, aby potwierdzić rezerwację. Ta wiadomość potwierdza otrzymanie prośby, a nie rezerwację.

**French (fr)**
Bonjour {{1}}, merci d’avoir choisi REMY TRAVELS. Nous avons bien reçu votre demande pour {{2}} le {{3}} pour {{4}} personne(s). Votre référence est {{5}}. Suivez votre demande : {{6}}. Notre équipe à Dahab vérifiera les disponibilités et vous contactera pour confirmer. Ce message confirme la réception de votre demande, pas une réservation définitive.

**Italian (it)**
Ciao {{1}}, grazie per aver scelto REMY TRAVELS. Abbiamo ricevuto la tua richiesta per {{2}} il {{3}} per {{4}} ospiti. Il tuo riferimento è {{5}}. Segui la richiesta: {{6}}. Il nostro team a Dahab verificherà la disponibilità e ti contatterà per la conferma. Questo messaggio conferma la ricezione della richiesta, non una prenotazione confermata.

**German (de)**
Hallo {{1}}, vielen Dank, dass Sie sich für REMY TRAVELS entschieden haben. Wir haben Ihre Anfrage für {{2}} am {{3}} für {{4}} Personen erhalten. Ihre Referenz lautet {{5}}. Anfrage verfolgen: {{6}}. Unser Team in Dahab prüft die Verfügbarkeit und meldet sich zur Bestätigung bei Ihnen. Diese Nachricht bestätigt den Eingang Ihrer Anfrage, nicht die endgültige Buchung.

**Spanish (es)**
Hola {{1}}, gracias por elegir REMY TRAVELS. Hemos recibido tu solicitud para {{2}} el {{3}} para {{4}} persona(s). Tu referencia es {{5}}. Consulta tu solicitud: {{6}}. Nuestro equipo en Dahab comprobará la disponibilidad y se pondrá en contacto contigo para confirmar. Este mensaje confirma la recepción de la solicitud, no una reserva definitiva.

**Lithuanian (lt)**
Sveiki, {{1}}, dėkojame, kad pasirinkote REMY TRAVELS. Gavome jūsų užklausą dėl {{2}} kelionės {{3}}, skirta {{4}} svečiams. Jūsų užklausos numeris: {{5}}. Stebėkite užklausą: {{6}}. Mūsų komanda Dahabe patikrins užimtumą ir susisieks su jumis dėl patvirtinimo. Ši žinutė patvirtina užklausos gavimą, o ne galutinę rezervaciją.

**Chinese Simplified (zh_CN)**
您好，{{1}}！感谢您选择 REMY TRAVELS。我们已收到您关于 {{2}} 的预订申请，日期为 {{3}}，人数为 {{4}} 位。申请编号：{{5}}。查看申请进度：{{6}}。我们在达哈卜的团队将核实名额，并与您联系确认。此消息仅表示已收到申请，并不代表预订已最终确认。

**Korean (ko)**
안녕하세요, {{1}}님. REMY TRAVELS를 선택해 주셔서 감사합니다. {{3}}에 {{4}}명으로 요청하신 {{2}} 예약 문의를 접수했습니다. 문의 번호: {{5}}. 문의 상태 확인: {{6}}. 다합 팀이 이용 가능 여부를 확인한 후 예약 확정을 위해 연락드리겠습니다. 이 메시지는 문의 접수 안내이며 예약 확정 안내가 아닙니다.

**Japanese (ja)**
{{1}}様、REMY TRAVELSをお選びいただきありがとうございます。{{3}}の{{4}}名様での{{2}}のお申し込みを受け付けました。受付番号：{{5}}。お申し込み状況はこちら：{{6}}。ダハブのチームが空き状況を確認し、確定のためにご連絡いたします。このメッセージはお申し込みの受付通知であり、予約確定ではありません。

**Dutch (nl)**
Hallo {{1}}, bedankt dat je voor REMY TRAVELS hebt gekozen. We hebben je aanvraag voor {{2}} op {{3}} voor {{4}} gast(en) ontvangen. Je referentie is {{5}}. Volg je aanvraag: {{6}}. Ons team in Dahab controleert de beschikbaarheid en neemt contact met je op om te bevestigen. Dit bericht bevestigt de ontvangst van je aanvraag, niet een definitieve reservering.

**Maltese (mt)**
Bongu {{1}}, grazzi talli għażilt REMY TRAVELS. Irċevejna t-talba tiegħek għal {{2}} fid-data {{3}} għal {{4}} persuna/i. Ir-referenza tiegħek hija {{5}}. Segwi t-talba tiegħek: {{6}}. It-tim tagħna f'Dahab se jiċċekkja d-disponibbiltà u jikkuntattjak biex jikkonferma. Dan il-messaġġ jikkonferma li rċevejna t-talba, mhux li l-prenotazzjoni hija kkonfermata.

Submit the translations above as language variants in WhatsApp Manager. Meta must approve each language variant before it can be used. If a locale or translation is unavailable or rejected, do not silently send an English message as though it were in the guest's language; the booking remains stored and the dashboard/owner alert is the fallback.

Create and obtain approval for translations in WhatsApp Manager for every language you intend to send. The website saves the visitor's selected locale (14 supported locales) and requests the matching template language. A customer WhatsApp message is sent only when the guest explicitly ticks the optional WhatsApp updates consent box; a booking can still be submitted without consent. Meta must have an approved translation for that locale; otherwise the provider may reject the message. The booking remains stored and the owner/admin alerts remain available.

## Owner alert template contract

The owner template also uses six body placeholders in this order: guest name, requested experience, requested travel date, guest count, booking reference, customer contact.

Suggested English owner body:

New REMY TRAVELS booking request. Guest: {{1}}. Experience: {{2}}. Travel date: {{3}}. Guests: {{4}}. Reference: {{5}}. Customer contact: {{6}}. Please review the request in the admin dashboard and confirm availability manually.

## Dashboard alerts

The redesigned admin dashboard checks for new bookings every 30 seconds and can show browser notifications after the administrator grants permission. The dashboard must remain open for these browser alerts. The WhatsApp owner template is the channel that can notify the owner while the dashboard is closed.

## Verification checklist

- Configure and test with a Meta WhatsApp test recipient and staging D1 first.
- Verify the customer and owner templates are approved, including translations and placeholder order.
- Submit a test booking using a full international phone number and each target locale.
- Confirm the booking reference is saved even when WhatsApp delivery is unavailable.
- Confirm customer and owner messages are delivered to the intended numbers.
- Confirm an email address or local number without a country code is not sent to WhatsApp.
- Never mark a booking confirmed automatically.


## Optional WhatsApp consent evidence

The booking form's WhatsApp updates checkbox is optional. A booking is accepted whether the visitor opts in or not. When the visitor explicitly checks the box, the server stores the following fields on the booking row:

- `whatsapp_opt_in`: `1` only for an explicit affirmative choice; otherwise `0`.
- `whatsapp_consent_at`: server-generated UTC ISO-8601 timestamp, or `NULL` when not opted in.
- `whatsapp_consent_source`: fixed server value `website_booking_form`, or `NULL`.
- `whatsapp_consent_version`: `whatsapp-booking-updates-v1`, identifying the consent wording version, or `NULL`.

Consent wording version `whatsapp-booking-updates-v1` refers to the optional form text: “I agree to receive booking updates on WhatsApp at this number.” The browser cannot choose or forge the evidence fields. Existing bookings are migrated with `whatsapp_opt_in = 0` and NULL evidence; no historical consent is inferred.


## Delivery status webhooks

To record actual WhatsApp delivery progress, configure these additional Cloudflare Pages secrets:

- `WHATSAPP_APP_SECRET`: Meta app secret, used only to verify the HMAC signature on incoming webhooks.
- `WHATSAPP_WEBHOOK_VERIFY_TOKEN`: a private random verification string chosen by the account owner.

Set the Meta callback URL to `https://remy-travels.pages.dev/api/whatsapp-webhook`, use the same verification token, and subscribe to the WhatsApp message status notifications. The endpoint verifies `X-Hub-Signature-256` using the app secret before processing a webhook body. It accepts only known status values and updates the matching message record only when the incoming event timestamp is not older than the saved status.

The admin booking table displays separate guest and owner statuses. `accepted_by_meta` means Meta accepted the send request; only a later `sent`, `delivered`, or `read` webhook confirms the corresponding stage. Failed or unconfigured sends remain visible as such. Webhook status records contain message IDs and status metadata, not the full Meta payload.
