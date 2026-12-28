import { chromium } from "playwright";

const base = String(process.env.REMY_STAGING_URL || "").replace(/\/$/, "");
const baseUrl = base ? new URL(base) : null;
if (!baseUrl || baseUrl.protocol !== "https:" || !/^[a-z0-9-]+\.remy-travels-staging\.pages\.dev$/.test(baseUrl.hostname) || baseUrl.hostname === "staging.remy-travels-staging.pages.dev") {
  throw new Error("REMY_STAGING_URL must be the immutable per-deployment *.remy-travels-staging.pages.dev URL, never the production domain or mutable branch alias.");
}
const baseOrigin = baseUrl.origin;
const adminPassword = String(process.env.REMY_STAGING_ADMIN_PASSWORD || "");
if (!base || !adminPassword) throw new Error("REMY_STAGING_URL and REMY_STAGING_ADMIN_PASSWORD are required.");

const browser = await chromium.launch({ headless: true });
const failures = [];
const bookings = [];
const browserEvents = [];
const skipResponsiveChecks = process.env.REMY_SKIP_RESPONSIVE_CHECKS === "1";

try {
  const page = await browser.newPage({ viewport: skipResponsiveChecks ? { width: 1440, height: 1000 } : { width: 390, height: 844 }, deviceScaleFactor: skipResponsiveChecks ? 1 : 2, isMobile: !skipResponsiveChecks, hasTouch: !skipResponsiveChecks });
  // Hard stop: no browser navigation or API request from this smoke test may reach production.
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.hostname === "remytravels.com" || url.hostname.endsWith(".remytravels.com")) {
      browserEvents.push({ type: "blocked-production-request", url: url.href });
      await route.abort("blockedbyclient");
      return;
    }
    await route.continue();
  });
  async function gotoStaging(path, options = {}) {
    const response = await page.goto(base + path, options);
    if (new URL(page.url()).origin !== baseOrigin) {
      throw new Error("Staging navigation escaped its immutable deployment origin: " + JSON.stringify({ requested: base + path, final: page.url(), status: response?.status() }));
    }
    return response;
  }
  // Keep the smoke test on the booking confirmation page: outbound WhatsApp handoff is verified by inspecting its generated URL, not by navigating to the external service.
  await page.route("https://api.whatsapp.com/**", route => route.abort());
  await page.route("https://wa.me/**", route => route.abort());
  page.on("pageerror", error => { failures.push("Browser JavaScript error: " + error.message); browserEvents.push({ type: "pageerror", message: error.message }); });
  page.on("crash", () => browserEvents.push({ type: "page-crash" }));
  page.on("close", () => browserEvents.push({ type: "page-close" }));
  page.on("framenavigated", frame => { if (frame === page.mainFrame()) browserEvents.push({ type: "navigation", url: frame.url() }); });
  page.on("requestfailed", request => browserEvents.push({ type: "requestfailed", url: request.url(), error: request.failure()?.errorText || "unknown" }));
  page.on("response", response => {
    if (response.status() !== 404) return;
    const url = new URL(response.url());
    if (url.pathname.startsWith("/api/media/")) {
      browserEvents.push({ type: "optional-staging-media-not-seeded", url: url.href });
    } else if (url.pathname.startsWith("/api/") || url.pathname === "/destination-tour-map.json") {
      // Cloudflare Pages can briefly serve a stale edge 404 during immutable
      // deployment propagation. Critical APIs and this JSON asset are re-probed
      // after the browser flow; a persistent miss still fails the test.
      browserEvents.push({ type: "staging-edge-propagation-404", url: url.href });
    } else {
      failures.push("Unexpected staging 404 resource: " + url.href);
    }
  });
  page.on("console", message => {
    const text = message.text();
    const isKnownOptionalWidgetNetworkFailure =
      text.includes("app.wewidget.app/widget.js") ||
      text.includes("[wewidget/track]") ||
      text.includes("[wewidget] initWidget error");
    if (message.type() === "error" && !isKnownOptionalWidgetNetworkFailure &&
        !text.includes("server responded with a status of 404") &&
        !text.includes("401 (Unauthorized)") &&
        !text.includes("503 (Service Unavailable)") && !text.includes("net::ERR_FAILED")) {
      failures.push("Browser console error: " + text);
    }
  });

  async function requestApiReady(path, expectedStatus = 200, method = "GET", data) {
    let lastResponse = null;
    for (let attempt = 1; attempt <= 24; attempt++) {
      const options = { method, headers: { "Cache-Control": "no-cache" } };
      if (data !== undefined) options.data = data;
      lastResponse = await page.request.fetch(base + path, options);
      const contentType = lastResponse.headers()["content-type"] || "";
      console.log("Staging API propagation probe:", JSON.stringify({
        path, method, attempt, status: lastResponse.status(), contentType,
        ray: lastResponse.headers()["cf-ray"] || null
      }));
      if (lastResponse.status() === expectedStatus && contentType.includes("application/json")) return lastResponse;
      if (![404, 502, 503, 504].includes(lastResponse.status())) {
        throw new Error(path + " returned HTTP " + lastResponse.status() + " instead of " + expectedStatus + ".");
      }
      await page.waitForTimeout(2000);
    }
    throw new Error(path + " did not become ready after 24 edge propagation probes; last status " +
      (lastResponse?.status() || "no response") + " (" + (lastResponse?.headers()["content-type"] || "unknown content type") + ").");
  }

  const healthResponse = await requestApiReady("/api/health");
  const health = await healthResponse.json();
  if (health.databaseConfigured !== true || health.databaseReachable !== true) throw new Error("Staging D1 is not configured and reachable.");

  const coverageResponse = await requestApiReady("/api/pages/coverage");
  const coverage = await coverageResponse.json();
  const publicLocaleProbe = await requestApiReady("/api/pages?slug=home&lang=ar");
  await requestApiReady("/api/site-settings/public");
  await requestApiReady("/api/tours");
  await requestApiReady("/api/bookings", 401);
  await requestApiReady("/api/bookings", 400, "POST", {});
  await requestApiReady("/api/service-requests", 400, "POST", {});
  const publicLocaleData = await publicLocaleProbe.json();
  await page.waitForTimeout(5000);
  if (publicLocaleData.page && publicLocaleData.page.language !== "en") throw new Error("Public page API exposed a non-English page despite the English-only setting.");
  const expectedLocales = ["en"];
  if (JSON.stringify(coverage.languages) !== JSON.stringify(expectedLocales)) throw new Error("Staging translation coverage must expose exactly the English locale.");
  if (coverage.expected_page_count !== 57 || coverage.expected_cell_count !== 57 || !Array.isArray(coverage.pages) || coverage.pages.length !== 57) throw new Error("Staging English coverage matrix must contain 57 pages.");
  for (const locale of expectedLocales) if (coverage.pages.filter(cell => cell.language === locale).length !== 57) throw new Error("Staging translation matrix has an incomplete page set for " + locale + ".");
  if (coverage.pages.some(cell => cell.language === "en" && cell.coverage_status !== "source")) throw new Error("English source pages must all be classified as source content.");
  const coverageStatusCounts = coverage.pages.reduce((counts, cell) => { counts[cell.coverage_status] = (counts[cell.coverage_status] || 0) + 1; return counts; }, {});

  for (const [path, expected] of [["/", "REMY TRAVELS"], ["/guides/", "Dahab"], ["/booking-tracking.html", "Track"]]) {
    const response = await gotoStaging(path, { waitUntil: "domcontentloaded" });
    if (!response?.ok()) throw new Error(path + " returned HTTP " + (response?.status() || "no response"));
    if (!(await page.locator("body").innerText()).toLowerCase().includes(expected.toLowerCase())) throw new Error(path + " did not render expected content.");
  }
  const toursResponse = await page.request.get(base + "/api/tours");
  if (!toursResponse.ok() || !Array.isArray((await toursResponse.json()).tours)) throw new Error("/api/tours returned an invalid catalogue.");
  const fxResponse = await page.request.get(base + "/api/exchange-rate");
  if (fxResponse.ok()) { const fx = await fxResponse.json(); if (fx.base !== "EUR" || fx.quote !== "EGP" || !(Number(fx.rate) > 0)) throw new Error("Staging EUR/EGP exchange-rate response is invalid."); }
  else if (fxResponse.status() !== 503) throw new Error("/api/exchange-rate returned unexpected HTTP " + fxResponse.status());

  async function submitBooking(language, marker, mode = "group") {
    await gotoStaging("/tours/blue/", { waitUntil: "domcontentloaded" });
    if (language !== "en") throw new Error("Public booking smoke tests must use the temporary English-only release.");
    await page.waitForFunction(() => document.documentElement.lang === "en");
    if (await page.locator(".language-switcher, #lang, [data-language]").count()) {
      const visibleLanguageControls = await page.locator(".language-switcher, #lang, [data-language]").evaluateAll(nodes => nodes.filter(node => {
        const style = getComputedStyle(node);
        return style.display !== "none" && style.visibility !== "hidden" && node.getBoundingClientRect().width > 0;
      }).length);
      if (visibleLanguageControls) throw new Error("Non-English public language controls must remain hidden.");
    }
    const bookingHref = "/?book=blue#tours";
    const bookingLink = page.locator('a[href="' + bookingHref + '"]').first();
    await bookingLink.waitFor({ state: "visible", timeout: 15000 });
    await bookingLink.click();
    const form = page.locator("#bookingForm");
    await form.waitFor({ state: "visible", timeout: 15000 });
    await form.locator("#bookingModeChoice").selectOption(mode);
    await form.locator('[name="name"]').fill(marker);
    await form.locator('[name="contact"]').fill("staging-smoke@example.invalid");
    await form.locator('[name="nationality"]').selectOption("British");
    await form.locator('[name="date"]').fill("2030-01-15");
    await form.locator('[name="travellers"]').selectOption(mode === "private" ? "4" : "2");
    await form.locator('[name="notes"]').fill("Automated isolated staging verification. No customer action required.");
    await form.locator('[name="policyConsent"]').check();
    const validity = await form.evaluate(node => ({
      valid: node.checkValidity(),
      invalid: Array.from(node.elements).filter(element => !element.disabled && !element.checkValidity()).map(element => ({
        name: element.name || element.id || element.tagName,
        type: element.type || "",
        value: element.type === "checkbox" ? element.checked : String(element.value || "").slice(0, 80),
        message: element.validationMessage
      }))
    }));
    if (!validity.valid) throw new Error("Booking form has invalid required fields before submit: " + JSON.stringify(validity.invalid));
    if (new URL(page.url()).origin !== baseOrigin) throw new Error("Refusing to submit a booking outside the immutable staging deployment: " + page.url());
    const responsePromise = page.waitForResponse(r => r.url().includes("/api/bookings") && r.request().method() === "POST" && new URL(r.url()).origin === baseOrigin, { timeout: 30000 });
    await form.locator('button[type="submit"]').click();
    let response;
    try {
      response = await responsePromise;
    } catch (error) {
      const diagnostics = await page.evaluate(() => ({
        formError: document.getElementById("bookingFormError")?.innerText || "",
        submitText: document.querySelector('#bookingForm button[type="submit"]')?.innerText || "",
        formHidden: document.getElementById("bookingForm")?.hidden,
        confirmationHidden: document.getElementById("bookingConfirmation")?.hidden,
        invalid: Array.from(document.querySelectorAll("#bookingForm input, #bookingForm select, #bookingForm textarea"))
          .filter(element => !element.disabled && !element.checkValidity())
          .map(element => ({ name: element.name || element.id, message: element.validationMessage }))
      }));
      throw new Error("No booking POST response was observed. Browser form diagnostics: " + JSON.stringify(diagnostics) + ". Original wait error: " + error.message);
    }
    if (response.status() !== 201) throw new Error(language + " booking save returned HTTP " + response.status());
    // Read the booking reference from the rendered confirmation instead of response.json().
    // Chromium can discard the intercepted response body after navigation/network activity,
    // even when the POST response itself completed successfully.
    try {
      await page.locator("#bookingConfirmation").waitFor({ state: "visible", timeout: 10000 });
    } catch (error) {
      const diagnostics = await page.evaluate(() => ({
        url: location.href,
        title: document.title,
        readyState: document.readyState,
        bodyText: (document.body?.innerText || "").slice(0, 1200),
        modalExists: Boolean(document.getElementById("modal")),
        modalClass: document.getElementById("modal")?.className || "",
        formError: document.getElementById("bookingFormError")?.innerText || "",
        submitText: document.querySelector('#bookingForm button[type="submit"]')?.innerText || "",
        formHidden: document.getElementById("bookingForm")?.hidden,
        confirmationExists: Boolean(document.getElementById("bookingConfirmation")),
        confirmationHidden: document.getElementById("bookingConfirmation")?.hidden,
        confirmationDisplay: document.getElementById("bookingConfirmation") ? getComputedStyle(document.getElementById("bookingConfirmation")).display : null,
        confirmationText: document.getElementById("bookingConfirmation")?.innerText || "",
        bookingCode: document.getElementById("bookingConfirmationCode")?.innerText || ""
      }));
      diagnostics.browserEvents = browserEvents.slice(-40);
      throw new Error("Booking POST returned HTTP " + response.status() + " but confirmation UI did not become visible. Browser confirmation diagnostics: " + JSON.stringify(diagnostics) + ". Original wait error: " + error.message);
    }
    const reference = (await page.locator("#bookingConfirmationCode").innerText()).trim();
    if (!/^RT-[A-Z0-9]{32}$/.test(reference)) throw new Error(language + " booking confirmation reference invalid.");
    const wa = page.locator("#bookingWhatsAppLink");
    if (!(await wa.isVisible())) throw new Error(language + " WhatsApp action missing.");
    const parsed = new URL(await wa.getAttribute("href"));
    if (parsed.origin !== "https://wa.me" || parsed.pathname !== "/201554185751") throw new Error(language + " WhatsApp destination incorrect.");
    const message = parsed.searchParams.get("text") || "";
    if (!message.includes(reference) || !message.includes(marker)) throw new Error(language + " WhatsApp message missing booking details.");
    if (!message.includes("Hello REMY TRAVELS Team")) throw new Error("English WhatsApp message is not localized.");
    const expectedType = "Booking type: " + (mode === "private" ? "Private" : "Group");
    if (!message.includes(expectedType)) throw new Error(language + " WhatsApp booking type incorrect.");
    const order = await page.locator("#bookingConfirmation").evaluate(root => ["bookingConfirmationCode","bookingWhatsAppLink","bookingTrackLink"].map(id => Array.from(root.querySelectorAll("*")).findIndex(n => n.id === id)));
    if (!(order[0] >= 0 && order[1] > order[0] && order[2] > order[1])) throw new Error("Confirmation elements are in the wrong order.");
    if (await wa.evaluate(el => el.getBoundingClientRect().width) < 250) throw new Error("Mobile WhatsApp action too narrow.");
    const trackingHref = await page.locator("#bookingTrackLink").getAttribute("href");
    if (!trackingHref || !trackingHref.includes(encodeURIComponent(reference))) throw new Error(language + " tracking link missing reference.");
    // D1 writes can be briefly unavailable to the immediately following read while
    // the isolated Pages preview is propagating. Retry only transient 404s, then
    // fail with the exact reference and response body if the row remains missing.
    let tracking;
    let trackingBody = "";
    for (let attempt = 1; attempt <= 6; attempt++) {
      tracking = await page.request.get(base + "/api/booking-track?reference=" + encodeURIComponent(reference), { headers: { "Cache-Control": "no-cache" } });
      if (tracking.ok()) break;
      trackingBody = await tracking.text();
      if (tracking.status() !== 404 || attempt === 6) {
        throw new Error("Booking tracking lookup returned HTTP " + tracking.status() + " after " + attempt + " attempt(s); reference=" + reference + "; body=" + trackingBody.slice(0, 500));
      }
      await page.waitForTimeout(1000);
    }
    const data = await tracking.json();
    if (data.booking?.reference !== reference || "contact" in (data.booking || {}) || "nationality" in (data.booking || {})) throw new Error("Tracking reference mismatch or private data exposure.");
    bookings.push({ language, reference, marker });
  }

  await submitBooking("en", "REMY STAGING E2E EN GROUP");
  await submitBooking("en", "REMY STAGING E2E EN PRIVATE", "private");
  const invalid = await page.request.get(base + "/api/booking-track?reference=RT-INVALID-REFERENCE-12345");
  if (invalid.status() !== 404) throw new Error("Unknown booking reference should return HTTP 404.");
  const protectedResponse = await page.request.get(base + "/api/bookings");
  if (protectedResponse.status() !== 401) throw new Error("Unauthenticated admin bookings API should return HTTP 401.");

  const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await desktop.route("**/*", async route => { const url = new URL(route.request().url()); if (url.hostname === "remytravels.com" || url.hostname.endsWith(".remytravels.com")) { browserEvents.push({ type: "blocked-production-request", url: url.href }); await route.abort("blockedbyclient"); return; } await route.continue(); });
  await desktop.goto(base + "/admin.html", { waitUntil: "domcontentloaded" });
  if (new URL(desktop.url()).origin !== baseOrigin) throw new Error("Admin navigation escaped the immutable staging deployment: " + desktop.url());
  await desktop.locator("#password").fill(adminPassword);
  await desktop.locator('#loginForm button[type="submit"]').click();
  await desktop.waitForFunction(() => !document.getElementById("dashboard")?.classList.contains("hidden"), null, { timeout: 15000 });
  const adminBookings = await desktop.evaluate(async () => {
    let response, body = "";
    for (let attempt = 1; attempt <= 24; attempt++) {
      response = await fetch("/api/bookings", { cache: "no-store", headers: { "Cache-Control": "no-cache" } });
      const type = response.headers.get("content-type") || "";
      if (response.status !== 404 || !type.includes("text/html")) {
        body = await response.text();
        return { status: response.status, body, contentType: type };
      }
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    return { status: response?.status || 0, body, contentType: response?.headers.get("content-type") || "unknown" };
  });
  let adminBookingsData;
  try { adminBookingsData = JSON.parse(adminBookings.body); }
  catch { throw new Error("Authenticated admin booking list returned non-JSON after edge retries: HTTP " + adminBookings.status + " " + adminBookings.contentType + " " + adminBookings.body.slice(0, 300)); }
  if (adminBookings.status !== 200 || !Array.isArray(adminBookingsData.bookings)) throw new Error("Authenticated admin booking list did not load.");

  for (const booking of bookings) {
    const record = adminBookingsData.bookings.find(item => item.booking_code === booking.reference);
    if (!record) throw new Error("Admin booking list missing staging test booking " + booking.reference);
    for (const status of ["confirmed", "new"]) {
      const result = await desktop.evaluate(async ({ id, status }) => {
        let response, body = "";
        for (let attempt = 1; attempt <= 24; attempt++) {
          response = await fetch("/api/bookings/" + id, { method: "PATCH", headers: { "Content-Type": "application/json", "Cache-Control": "no-cache" }, body: JSON.stringify({ status }) });
          body = await response.text();
          if (response.status !== 404 || !(response.headers.get("content-type") || "").includes("text/html")) return { status: response.status, body };
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
        return { status: response?.status || 0, body };
      }, { id: record.id, status });
      if (result.status !== 200) throw new Error("Admin booking status update to '" + status + "' failed for " + booking.reference + ": HTTP " + result.status + " " + result.body.slice(0, 300));
      if (status === "confirmed") {
        const check = await desktop.evaluate(async reference => {
          let response, body = "";
          for (let attempt = 1; attempt <= 24; attempt++) {
            response = await fetch("/api/booking-track?reference=" + encodeURIComponent(reference), { cache: "no-store", headers: { "Cache-Control": "no-cache" } });
            body = await response.text();
            if (response.status !== 404 || !(response.headers.get("content-type") || "").includes("text/html")) return { status: response.status, body, contentType: response.headers.get("content-type") || "unknown" };
            await new Promise(resolve => setTimeout(resolve, 1000));
          }
          return { status: response?.status || 0, body, contentType: response?.headers.get("content-type") || "unknown" };
        }, booking.reference);
        let checkData;
        try { checkData = JSON.parse(check.body); }
        catch { throw new Error("Customer tracking endpoint returned non-JSON after edge retries: HTTP " + check.status + " " + check.contentType + " " + check.body.slice(0, 300)); }
        if (check.status !== 200 || checkData.booking?.status !== "confirmed") throw new Error("Customer tracking did not reflect admin confirmation for " + booking.reference + ": HTTP " + check.status + " " + check.body.slice(0, 300));
      }
    }
  }

  const checks = ["health and isolated D1","57-page English-only CMS coverage matrix","public pages and tour catalogue","EUR/EGP API shape when available","English-only group and private booking persistence","WhatsApp handoff link generation","booking tracking privacy","unknown-reference and unauthenticated-access boundaries","authenticated admin booking visibility and status updates"];
  if (!skipResponsiveChecks) {
    const layout = await gotoStaging("/", { waitUntil: "domcontentloaded" });
    if (!layout?.ok()) throw new Error("Final mobile homepage reload failed.");
    const dimensions = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }));
    if (dimensions.document > dimensions.viewport + 8) throw new Error("Mobile homepage has horizontal overflow: " + JSON.stringify(dimensions));
    checks.push("mobile horizontal overflow");
  }

  // Final edge probes ensure any transient browser 404s recovered and that
  // critical public endpoints plus the destination map are live on this deployment.
  await requestApiReady("/api/tours");
  await requestApiReady("/api/site-settings/public");
  await requestApiReady("/api/pages/coverage");
  await requestApiReady("/destination-tour-map.json");
  await requestApiReady("/api/bookings", 401);
  checks.push("post-browser edge propagation for critical API and destination-map assets");

  console.log(JSON.stringify({ ok: true, environment: "isolated-staging", checks, localeCoverage: { pages: coverage.expected_page_count, cells: coverage.expected_cell_count, locales: coverage.languages, statuses: coverageStatusCounts }, testBookings: bookings, transientEdge404s: browserEvents.filter(event => event.type === "staging-edge-propagation-404").length }, null, 2));
} catch (error) {
  failures.push(error?.stack || String(error));
} finally {
  await browser.close();
}
if (failures.length) { for (const failure of failures) console.error(failure); process.exit(1); }
