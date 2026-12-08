const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...corsHeaders, ...extra },
  });

const cookieName = "remy_admin_session";
const encoder = new TextEncoder();

function cookieValue(request, name) {
  const header = request.headers.get("Cookie") || "";
  const part = header.split(";").map(x => x.trim()).find(x => x.startsWith(name + "="));
  return part ? decodeURIComponent(part.slice(name.length + 1)) : "";
}

function toBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function fromBase64Url(value) {
  const base = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base + "=".repeat((4 - base.length % 4) % 4));
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}

async function sign(value, secret) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toBase64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value))));
}

async function makeSession(secret) {
  const payload = toBase64Url(encoder.encode(JSON.stringify({ exp: Date.now() + 8 * 60 * 60 * 1000 })));
  return payload + "." + await sign(payload, secret);
}

async function validSession(request, secret) {
  const token = cookieValue(request, cookieName);
  const [payload, signature] = token.split(".");
  if (!payload || !signature || (await sign(payload, secret)) !== signature) return false;
  try {
    const data = JSON.parse(new TextDecoder().decode(fromBase64Url(payload)));
    return data.exp > Date.now();
  } catch { return false; }
}

function sessionCookie(value, maxAge = 28800) {
  return `${cookieName}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

async function body(request) {
  try { return await request.json(); } catch { return null; }
}

export async function onRequest({ request, env }) {
  if (request.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (!env.DB) return json({ error: "Database is not connected yet. Configure the D1 binding named DB." }, 503);

  const path = new URL(request.url).pathname.replace(/^\/api\/?/, "").replace(/\/$/, "");
  const method = request.method;

  if (path === "health" && method === "GET") return json({ ok: true, service: "REMY TRAVELS booking API", databaseConfigured: Boolean(env.DB), adminPasswordConfigured: Boolean(env.ADMIN_PASSWORD), sessionSecretConfigured: Boolean(env.SESSION_SECRET) });

  if (path === "login" && method === "POST") {
    if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET) return json({ error: "Admin secrets are not configured." }, 503);
    const data = await body(request);
    if (!data || typeof data.password !== "string" || data.password !== env.ADMIN_PASSWORD) {
      return json({ error: "Incorrect password." }, 401);
    }
    const token = await makeSession(env.SESSION_SECRET);
    return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(token) });
  }

  if (path === "logout" && method === "POST") {
    return json({ ok: true }, 200, { "Set-Cookie": sessionCookie("", 0) });
  }

  if (path === "bookings" && method === "POST") {
    const data = await body(request);
    if (!data || !String(data.name || "").trim() || !String(data.contact || "").trim() || !String(data.service || "").trim()) {
      return json({ error: "Name, contact and requested service are required." }, 400);
    }
    const code = "RT-" + Date.now().toString(36).toUpperCase() + "-" + crypto.randomUUID().slice(0, 4).toUpperCase();
    const result = await env.DB.prepare(`INSERT INTO bookings
      (booking_code, customer_name, contact, service_type, service_name, travel_date, guests, pickup_location, duration, budget, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(code, String(data.name).trim().slice(0,120), String(data.contact).trim().slice(0,160),
        String(data.serviceType || "tour").slice(0,40), String(data.service).trim().slice(0,180),
        String(data.date || "").slice(0,20), Math.max(1, Math.min(50, Number(data.guests) || 1)),
        String(data.pickup || "").slice(0,160), String(data.duration || "").slice(0,80),
        String(data.budget || "").slice(0,80), String(data.notes || "").slice(0,2000))
      .run();
    return json({ ok: true, bookingCode: code, id: result.meta.last_row_id }, 201);
  }

  // Public service enquiries are stored separately from tour bookings.
  if (path === "service-requests" && method === "POST") {
    const data = await body(request);
    const allowedTypes = ["hotel", "transfer", "airport", "custom_trip"];
    const requestType = String(data?.requestType || "custom_trip");
    if (!data || !allowedTypes.includes(requestType) || !String(data.name || "").trim() || !String(data.contact || "").trim()) {
      return json({ error: "A valid request type, name and contact are required." }, 400);
    }
    const details = JSON.stringify(data.details && typeof data.details === "object" ? data.details : {});
    const result = await env.DB.prepare("INSERT INTO service_requests (request_type, customer_name, contact, details) VALUES (?, ?, ?, ?)")
      .bind(requestType, String(data.name).trim().slice(0,120), String(data.contact).trim().slice(0,160), details.slice(0,5000)).run();
    const requestCode = "RS-" + Date.now().toString(36).toUpperCase() + "-" + crypto.randomUUID().slice(0,4).toUpperCase();
    return json({ ok: true, requestCode, id: result.meta.last_row_id }, 201);
  }

  // Public catalogue: only active tours are visible on the website.
  if (path === "tours" && method === "GET") {
    const rows = await env.DB.prepare("SELECT id, slug, name, description, price, duration, category FROM tours WHERE active = 1 ORDER BY sort_order, name").all();
    return json({ tours: rows.results || [] });
  }

  if (!env.SESSION_SECRET || !(await validSession(request, env.SESSION_SECRET))) {
    return json({ error: "Authentication required." }, 401);
  }

  if (path === "me" && method === "GET") return json({ ok: true });

  if (path === "bookings" && method === "GET") {
    const rows = await env.DB.prepare("SELECT * FROM bookings ORDER BY created_at DESC LIMIT 500").all();
    return json({ bookings: rows.results || [] });
  }

  const bookingMatch = path.match(/^bookings\/(\d+)$/);
  if (bookingMatch && method === "PATCH") {
    const data = await body(request);
    const allowed = ["new", "pending", "confirmed", "cancelled", "completed"];
    if (!data || !allowed.includes(data.status)) return json({ error: "Invalid booking status." }, 400);
    await env.DB.prepare("UPDATE bookings SET status = ?, updated_at = datetime('now') WHERE id = ?")
      .bind(data.status, Number(bookingMatch[1])).run();
    return json({ ok: true });
  }

  if (path === "tours" && method === "POST") {
    const data = await body(request);
    if (!data || !String(data.name || "").trim()) return json({ error: "Tour name is required." }, 400);
    const slug = String(data.slug || data.name).toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0,80);
    try {
      const result = await env.DB.prepare("INSERT INTO tours (slug,name,description,price,duration,category,active,sort_order) VALUES (?,?,?,?,?,?,?,?)")
        .bind(slug, String(data.name).trim().slice(0,160), String(data.description || "").slice(0,2000),
          String(data.price || "").slice(0,40), String(data.duration || "").slice(0,80),
          String(data.category || "tour").slice(0,60), data.active === false ? 0 : 1, Number(data.sort_order) || 0).run();
      return json({ ok: true, id: result.meta.last_row_id }, 201);
    } catch { return json({ error: "Could not add tour. Check that its name/slug is unique." }, 409); }
  }

  const tourMatch = path.match(/^tours\/(\d+)$/);
  if (tourMatch && method === "PATCH") {
    const data = await body(request);
    if (!data || !String(data.name || "").trim()) return json({ error: "Tour name is required." }, 400);
    await env.DB.prepare("UPDATE tours SET name=?, description=?, price=?, duration=?, category=?, active=?, sort_order=?, updated_at=datetime('now') WHERE id=?")
      .bind(String(data.name).trim().slice(0,160), String(data.description || "").slice(0,2000),
        String(data.price || "").slice(0,40), String(data.duration || "").slice(0,80),
        String(data.category || "tour").slice(0,60), data.active === false ? 0 : 1,
        Number(data.sort_order) || 0, Number(tourMatch[1])).run();
    return json({ ok: true });
  }
  if (tourMatch && method === "DELETE") {
    await env.DB.prepare("DELETE FROM tours WHERE id=?").bind(Number(tourMatch[1])).run();
    return json({ ok: true });
  }

  if (path === "service-requests" && method === "GET") {
    const rows = await env.DB.prepare("SELECT * FROM service_requests ORDER BY created_at DESC LIMIT 500").all();
    return json({ requests: rows.results || [] });
  }

  return json({ error: "Not found." }, 404);
}
