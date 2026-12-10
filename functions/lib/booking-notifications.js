const SUPPORTED_LOCALES = new Set(["en","ar","ru","pl","fr","it","de","es","lt","zh-CN","ko","ja","nl","mt"]);


/**
 * Persist minimal, auditable evidence for the optional booking-update consent.
 * The server owns the source and wording version; callers cannot supply either.
 */
export function buildWhatsAppConsentRecord(optedIn, timestamp = new Date().toISOString()) {
  if (optedIn !== true) {
    return { whatsapp_opt_in: 0, consent_at: null, consent_source: null, consent_version: null };
  }
  return {
    whatsapp_opt_in: 1,
    consent_at: String(timestamp),
    consent_source: "website_booking_form",
    consent_version: "whatsapp-booking-updates-v1"
  };
}

export function normalizeWhatsAppPhone(value) {
  let phone = String(value || "").trim();
  if (phone.startsWith("00")) phone = "+" + phone.slice(2);
  if (!phone.startsWith("+")) return "";
  const digits = phone.slice(1).replace(/[^0-9]/g, "");
  return /^\d{8,15}$/.test(digits) ? digits : "";
}

export function whatsappTemplateLocale(locale) {
  const value = SUPPORTED_LOCALES.has(String(locale || "")) ? String(locale) : "en";
  return value === "zh-CN" ? "zh_CN" : value;
}

/**
 * Sends an approved WhatsApp Business template. The template must exist and have
 * translations approved by Meta for each language the site offers.
 */
export async function sendWhatsAppBookingTemplate({ env, to, language = "en", variables = [], templateName = "", fetchImpl = fetch }) {
  const recipient = normalizeWhatsAppPhone(to);
  if (!recipient) return { status: "skipped_no_whatsapp_number" };
  const token = String(env?.WHATSAPP_ACCESS_TOKEN || "").trim();
  const phoneId = String(env?.WHATSAPP_PHONE_NUMBER_ID || "").trim();
  const template = templateName === null ? "" : String(templateName || env?.WHATSAPP_BOOKING_TEMPLATE || "").trim();
  if (!token || !phoneId || !template) return { status: "not_configured" };
  const version = String(env?.WHATSAPP_GRAPH_VERSION || "v27.0").replace(/[^v0-9.]/g, "");
  const body = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: recipient,
    type: "template",
    template: {
      name: template,
      language: { code: whatsappTemplateLocale(language) },
      components: [{
        type: "body",
        parameters: variables.slice(0, 6).map(text => ({ type: "text", text: String(text ?? "").slice(0, 1024) }))
      }]
    }
  };
  try {
    const response = await fetchImpl(`https://graph.facebook.com/${version}/${phoneId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.error("REMY WhatsApp booking template failed:", response.status, detail.slice(0, 500));
      return { status: "failed" };
    }
    const result = await response.json().catch(() => ({}));
    return { status: "accepted_by_meta", messageId: result?.messages?.[0]?.id || null };
  } catch (error) {
    console.error("REMY WhatsApp booking template request failed:", error?.message || "network error");
    return { status: "failed" };
  }
}
