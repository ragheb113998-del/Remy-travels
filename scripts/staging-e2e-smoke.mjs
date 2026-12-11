import { chromium } from "playwright";

const base = String(process.env.REMY_STAGING_URL || "").replace(/\/$/, "");
const adminPassword = String(process.env.REMY_STAGING_ADMIN_PASSWORD || "");
if (!base || !adminPassword) throw new Error("REMY_STAGING_URL and REMY_STAGING_ADMIN_PASSWORD are required.");

const browser = await chromium.launch({ headless: true });
const failures = [];
const bookings = [];

try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true
  });
  page.on("pageerror", error => failures.push("Browser JavaScript error: " + error.message));
  page.on("console", message => {
    if (message.type() === "error" &&
        !message.text().includes("401 (Unauthorized)") &&
        !message.text().includes("503 (Service Unavailable)") &&
        !message.text().includes("net::ERR_FAILED")) {
      failures.push("Browser console error: " + message.text());
    }
  });

  const healthResponse = await page.request.get(base + "/api/health");
  if (!healthResponse.ok()) throw new Error("Staging health endpoint returned HTTP " + healthResponse.status());
  const health = await healthResponse.json();
  if (health.databaseConfigured !== true || health.databaseReachable !== true) {
    throw new Error("Staging D1 is not configured and reachable.");
  }

  const coverageResponse = await page.request.get(base + "/api/pages/coverage");
  if (!coverageResponse.ok()) throw new Error("Staging translation coverage returned HTTP " + coverageResponse.status());
  const coverage = await coverageResponse.json();
  const expectedLocales = ["en", "ar", "ru", "pl", "fr", "es", "de"];
  if (JSON.stringify(coverage.languages) !== JSON.stringify(expectedLocales)) {
    throw new Error("Staging translation coverage must expose exactly the seven supported locales in order.");
  }
  if (coverage.expected_page_count !== 57 || coverage.expected_cell_count !== 399 ||
      !Array.isArray(coverage.pages) || coverage.pages.length !== 399) {
    throw new Error("Staging translation coverage matrix must contain 57 pages × 7 locales (399 cells).");
  }
  for (const locale of expectedLocales) {
    const cells = coverage.pages.filter(cell => cell.language === locale);
    if (cells.length !== 57) throw new Error("Staging translation matrix has an incomplete page set for " + locale + ".");
  }
  if (coverage.pages.some(cell => cell.language === "en" && cell.coverage_status !== "source")) {
    throw new Error("English source pages must all be classified as source content.");
  }
  const coverageStatusCounts = coverage.pages.reduce((counts, cell) => {
    counts[cell.coverage_status] = (counts[cell.coverage_status] || 0) + 1;
    return counts;
  }, {});

  const publicChecks = [
    ["/", "REMY TRAVELS"],
    ["/guides/", "Dahab"],
    ["/booking-tracking.html", "Track"]
  ];
  for (const [path, expected] of publicChecks) {
    const response = await page.goto(base + path, { waitUntil: "domcontentloaded" });
    if (!response || !response.ok()) throw new Error(path + " returned HTTP " + (response?.status() || "no response"));
    if (!(await page.locator("body").innerText()).toLowerCase().includes(expected.toLowerCase())) {
      throw new Error(path + " did not render its expected page content.");
    }
  }

  const toursResponse = await page.request.get(base + "/api/tours");
  if (!toursResponse.ok()) throw new Error("/api/tours returned HTTP " + toursResponse.status());
  const toursPayload = await toursResponse.json();
  if (!Array.isArray(toursPayload.tours)) throw new Error("/api/tours returned an invalid catalogue shape.");

  const fxResponse = await page.request.get(base + "/api/exchange-rate");
  if (fxResponse.ok()) {
    const fx = await fxResponse.json();
    if (fx.base !== "EUR" || fx.quote !== "EGP" || !(Number(fx.rate) > 0)) {
      throw new Error("Staging EUR/EGP exchange-rate response is invalid.");
    }
  } else if (fxResponse.status() !== 503) {
    throw new Error("/api/exchange-rate returned unexpected HTTP " + fxResponse.status());
  }

  async function submitBooking(language, marker, mode = "group") {
    await page.goto(base + "/", { waitUntil: "domcontentloaded" });
    await page.locator("#lang").evaluate((element, code) => { element.value = code; element.dispatchEvent(new Event("change", { bubbles: true })); }, language);
    await page.waitForFunction(code => document.documentElement.lang === code, language);
    const bookingButton = mode === "private" ? "#privateCards [data-private-tour-id]" : "#cards [data-tour-id]";
    await page.waitForSelector(bookingButton, { timeout: 15000 });
    await page.locator(bookingButton).first().click();

    const form = page.locator("#bookingForm");
    await form.locator('[name="name"]').fill(marker);
    await form.locator('[name="contact"]').fill("staging-smoke@example.invalid");
    await form.locator('[name="nationality"]').selectOption("British");
    await form.locator('[name="date"]').fill("2030-01-15");
    await form.locator('[name="travellers"]').selectOption(mode === "private" ? "4" : "2");
    await form.locator('[name="notes"]').fill("Automated isolated staging verification. No customer action required.");

    const responsePromise = page.waitForResponse(response =>
      response.url().includes("/api/bookings") && response.request().method() === "POST"
    );
    await form.locator('button[type="submit"]').click();
    const response = await responsePromise;
    if (response.status() !== 201) throw new Error(language + " booking save returned HTTP " + response.status());
    const payload = await response.json();
    if (!/^RT-[A-Z0-9]{32}$/.test(String(payload.bookingCode || ""))) {
      throw new Error(language + " booking did not return a valid reference.");
    }

    const confirmation = page.locator("#bookingConfirmation");
    await confirmation.waitFor({ state: "visible", timeout: 10000 });
    const reference = await page.locator("#bookingConfirmationCode").innerText();
    if (reference !== payload.bookingCode) throw new Error(language + " confirmation reference does not match the saved booking.");

    const wa = page.locator("#bookingWhatsAppLink");
    if (!(await wa.isVisible())) throw new Error(language + " WhatsApp action is not visible.");
    const href = await wa.getAttribute("href");
    const parsed = new URL(href);
    if (parsed.origin !== "https://wa.me" || parsed.pathname !== "/201554185751") {
      throw new Error(language + " WhatsApp destination is incorrect.");
    }
    const message = parsed.searchParams.get("text") || "";
    if (!message.includes(reference) || !message.includes(marker)) {
      throw new Error(language + " prefilled WhatsApp message is missing the reference or guest details.");
    }
    if (language === "ar" && !message.includes("مرحباً")) {
      throw new Error("Arabic booking did not produce an Arabic WhatsApp message.");
    }
    if (language === "en" && !message.includes("Hello REMY TRAVELS Team")) {
      throw new Error("English booking did not produce an English WhatsApp message.");
    }
    const expectedType = language === "ar"
      ? (mode === "private" ? "نوع الحجز: رحلة خاصة" : "نوع الحجز: رحلة جماعية")
      : "Booking type: " + (mode === "private" ? "Private" : "Group");
    if (!message.includes(expectedType)) throw new Error(language + " WhatsApp message is missing the correct booking type.");

    const order = await confirmation.evaluate(root => {
      const ids = ["bookingConfirmationCode", "bookingWhatsAppLink", "bookingTrackLink"];
      return ids.map(id => Array.from(root.querySelectorAll("*")).findIndex(node => node.id === id));
    });
    if (!(order[0] >= 0 && order[1] > order[0] && order[2] > order[1])) {
      throw new Error("Confirmation elements are not ordered as reference, WhatsApp, then tracking.");
    }
    const waWidth = await wa.evaluate(element => element.getBoundingClientRect().width);
    if (waWidth < 250) throw new Error("Mobile WhatsApp action is unexpectedly narrow.");

    const trackingHref = await page.locator("#bookingTrackLink").getAttribute("href");
    if (!trackingHref || !trackingHref.includes(encodeURIComponent(reference))) throw new Error(language + " tracking link is missing its booking reference.");

    const tracking = await page.request.get(base + "/api/booking-track?reference=" + encodeURIComponent(reference));
    if (!tracking.ok()) throw new Error("Booking tracking lookup returned HTTP " + tracking.status());
    const trackingData = await tracking.json();
    if (trackingData.booking?.reference !== reference) throw new Error("Tracking lookup returned a different reference.");
    if ("contact" in (trackingData.booking || {}) || "nationality" in (trackingData.booking || {})) {
      throw new Error("Public booking tracking exposed private customer details.");
    }
    bookings.push({ language, reference, marker });
  }

  await submitBooking("en", "REMY STAGING E2E EN");
  await submitBooking("ar", "REMY STAGING E2E AR", "private");

  const invalidReference = await page.request.get(base + "/api/booking-track?reference=RT-INVALID-REFERENCE-12345");
  if (invalidReference.status() !== 404) throw new Error("Unknown booking reference should return HTTP 404.");

  const protectedResponse = await page.request.get(base + "/api/bookings");
  if (protectedResponse.status() !== 401) throw new Error("Unauthenticated admin bookings API should return HTTP 401.");

  const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await desktop.goto(base + "/admin.html", { waitUntil: "domcontentloaded" });
  await desktop.locator("#password").fill(adminPassword);
  await desktop.locator('#loginForm button[type="submit"]').click();
  await desktop.waitForFunction(() => !document.getElementById("dashboard")?.classList.contains("hidden"), null, { timeout: 15000 });

  const adminBookings = await desktop.evaluate(async () => {
    const response = await fetch("/api/bookings", { cache: "no-store" });
    return { status: response.status, data: await response.json() };
  });
  if (adminBookings.status !== 200 || !Array.isArray(adminBookings.data.bookings)) {
    throw new Error("Authenticated admin booking list did not load.");
  }
  for (const booking of bookings) {
    const record = adminBookings.data.bookings.find(item => item.booking_code === booking.reference);
    if (!record) throw new Error("Admin booking list is missing staging test booking " + booking.reference);

    const confirm = await desktop.evaluate(async ({ id, status }) => {
      const response = await fetch("/api/bookings/" + id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status })
      });
      return { status: response.status, data: await response.json() };
    }, { id: record.id, status: "confirmed" });
    if (confirm.status !== 200) throw new Error("Admin could not confirm staging booking " + booking.reference);

    const confirmedTracking = await desktop.request.get(base + "/api/booking-track?reference=" + encodeURIComponent(booking.reference));
    const confirmedData = await confirmedTracking.json();
    if (confirmedData.booking?.status !== "confirmed") {
      throw new Error("Customer tracking did not reflect the admin confirmation for " + booking.reference);
    }

    const reset = await desktop.evaluate(async ({ id, status }) => {
      const response = await fetch("/api/bookings/" + id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status })
      });
      return response.status;
    }, { id: record.id, status: "new" });
    if (reset !== 200) throw new Error("Could not reset staging test booking to new status.");
  }

  const layout = await page.goto(base + "/", { waitUntil: "domcontentloaded" });
  if (!layout?.ok()) throw new Error("Final mobile homepage reload failed.");
  const dimensions = await page.evaluate(() => ({
    viewport: innerWidth,
    document: document.documentElement.scrollWidth
  }));
  if (dimensions.document > dimensions.viewport + 8) {
    throw new Error("Mobile homepage has horizontal overflow: " + JSON.stringify(dimensions));
  }

  console.log(JSON.stringify({
    ok: true,
    environment: "isolated-staging",
    checks: [
      "health and isolated D1",
      "complete 57-page × seven-locale translation coverage matrix",
      "public pages and tour catalogue",
      "EUR/EGP API shape when available",
      "English and Arabic booking persistence",
      "prefilled WhatsApp link without opening or sending it",
      "booking reference and tracking privacy",
      "unknown-reference and unauthenticated-access boundaries",
      "authenticated admin booking visibility",
      "mobile horizontal overflow"
    ],
    localeCoverage: { pages: coverage.expected_page_count, cells: coverage.expected_cell_count, locales: coverage.languages, statuses: coverageStatusCounts },
    testBookings: bookings
  }, null, 2));
} catch (error) {
  failures.push(error?.stack || String(error));
} finally {
  await browser.close();
}

if (failures.length) {
  for (const failure of failures) console.error(failure);
  process.exit(1);
}
