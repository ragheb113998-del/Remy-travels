export async function getPublicSiteSettings({ env, json, prepareCmsStorage }) {
  const cmsInitError = await prepareCmsStorage(env.DB, false);
  if (cmsInitError) return cmsInitError;
  const safeKeys = ["siteTitle","tagline","contactPhone","whatsapp","instagram","googleMaps","defaultLanguage","announcement","footerText","homeHeadline","homeIntro","homeHeroImageUrl","homeVideoUrl","homeVideoTitle","homeVideoEnabled","seoTitle","seoDescription","destinations"];
  const placeholders = safeKeys.map(() => "?").join(",");
  const rows = await env.DB.prepare("SELECT setting_key,setting_value FROM site_settings WHERE setting_key IN (" + placeholders + ")").bind(...safeKeys).all();
  const settings = {};
  const allowedKeys = new Set(safeKeys);
  for (const row of rows.results || []) {
    if (!allowedKeys.has(row.setting_key)) continue;
    try { settings[row.setting_key] = JSON.parse(row.setting_value); }
    catch { settings[row.setting_key] = row.setting_value; }
  }
  if (Array.isArray(settings.destinations)) {
    const requiredServices = [
      { slug: "hotel-booking", name: "Hotel & Accommodation Booking", description: "Find the right hotel, apartment or beach stay. Share your dates, guests and preferred location for a tailored accommodation request.", imageUrl: "", active: true, sortOrder: 11, kind: "service" },
      { slug: "intercity-transfers", name: "Intercity Transfers & Limousine", description: "Arrange comfortable private travel between cities with a vehicle suited to your route, group size and luggage.", imageUrl: "", active: true, sortOrder: 12, kind: "service" },
      { slug: "airport-transfers", name: "Airport Transfers", description: "Request a private airport pickup or drop-off with your flight details, destination and passenger count.", imageUrl: "", active: true, sortOrder: 13, kind: "service" }
    ];
    const existingSlugs = new Set(settings.destinations.map(item => item && String(item.slug || "").toLowerCase()));
    settings.destinations = [
      ...settings.destinations,
      ...requiredServices.filter(item => !existingSlugs.has(item.slug))
    ];
  }
  settings.defaultLanguage = "en";
  return json({ settings }, 200, { "Cache-Control": "no-store" });
}

export async function getManagedSiteSettings({ env, json, prepareCmsStorage }) {
  const cmsInitError = await prepareCmsStorage(env.DB, false);
  if (cmsInitError) return cmsInitError;
  const rows = await env.DB.prepare("SELECT setting_key, setting_value FROM site_settings").all();
  const settings = {};
  for (const row of rows.results || []) {
    try { settings[row.setting_key] = JSON.parse(row.setting_value); }
    catch { settings[row.setting_key] = row.setting_value; }
  }
  return json({ settings });
}

export async function saveManagedSiteSettings({ request, env, json, body, prepareCmsStorage }) {
  const cmsInitError = await prepareCmsStorage(env.DB, false);
  if (cmsInitError) return cmsInitError;
  const data = await body(request);
  if (!data || !data.settings || typeof data.settings !== "object" || Array.isArray(data.settings)) {
    return json({ error: "Invalid settings payload." }, 400);
  }
  const allowed = ["siteTitle","tagline","contactPhone","whatsapp","instagram","googleMaps","defaultLanguage","announcement","footerText","homeHeadline","homeIntro","homeHeroImageUrl","homeVideoUrl","homeVideoTitle","homeVideoEnabled","seoTitle","seoDescription","destinations"];
  for (const key of allowed) {
    if (Object.prototype.hasOwnProperty.call(data.settings,key)) {
      let value;
      if (key === "destinations") {
        const raw = data.settings[key];
        if (!Array.isArray(raw) || raw.length > 13) return json({ error: "Destinations and booking services must be a list of up to 13 cards." }, 400);
        const seen = new Set();
        const cleaned = [];
        for (const item of raw) {
          const slug = String(item?.slug || "").trim().toLowerCase();
          const name = String(item?.name || "").trim();
          const imageUrl = String(item?.imageUrl || "").trim();
          if (!/^[a-z0-9-]{2,40}$/.test(slug) || !name || name.length > 80 || seen.has(slug)) return json({ error: "Each destination needs a unique valid slug and name." }, 400);
          if (imageUrl && (imageUrl.length > 1000 || !imageUrl.startsWith("/api/media/") || imageUrl.includes("..") || imageUrl.includes("\\"))) return json({ error: "Destination photos must be uploaded to REMY media storage." }, 400);
          seen.add(slug);
          cleaned.push({ slug, name, description: String(item?.description || "").slice(0, 240), imageUrl, active: item?.active !== false, sortOrder: Math.max(0, Math.min(999, Number(item?.sortOrder) || 0)), ...( ["hotel-booking","intercity-transfers","airport-transfers"].includes(slug) ? { kind: "service" } : {} ) });
        }
        value = cleaned;
      } else if (key === "defaultLanguage") value = "en";
      else if (key === "homeVideoEnabled") {
        const enabled = data.settings[key];
        if (typeof enabled !== "boolean") return json({ error: "Featured video visibility must be true or false." }, 400);
        value = enabled;
      } else if (key === "homeHeroImageUrl") {
        const raw = String(data.settings[key] ?? "").trim();
        if (raw.length > 1000 || (raw && (!raw.startsWith("/api/media/") || raw.includes("..") || raw.includes("\\")))) {
          return json({ error: "Homepage hero image must be uploaded to the connected REMY media library." }, 400);
        }
        value = raw;
      } else if (key === "homeVideoUrl") {
        const raw = String(data.settings[key] ?? "").trim();
        if (raw.length > 1000 || (raw && (!raw.startsWith("/api/media/") || raw.includes("..") || raw.includes("\\")))) {
          return json({ error: "Featured video must be uploaded to the connected REMY media library." }, 400);
        }
        value = raw;
      } else if (key === "homeVideoInstagramUrl") {
        const raw = String(data.settings[key] ?? "").trim();
        if (raw.length > 1000) return json({ error: "Instagram video URL is too long." }, 400);
        if (raw) {
          let video;
          try { video = new URL(raw); }
          catch { return json({ error: "Enter a valid public Instagram Reel, post or video URL." }, 400); }
          const host = video.hostname.toLowerCase();
          const instagramHost = ["instagram.com","www.instagram.com","m.instagram.com"].includes(host);
          const validPath = /^\/(reel|p|tv)\/[A-Za-z0-9_-]+\/?$/.test(video.pathname);
          if (video.protocol !== "https:" || !instagramHost || video.username || video.password || !validPath) {
            return json({ error: "Use a public HTTPS Instagram Reel, post or video URL." }, 400);
          }
        }
        value = raw;
      } else {
        value = String(data.settings[key] ?? "").slice(0, key === "homeVideoTitle" ? 160 : 3000);
      }
      await env.DB.prepare("INSERT INTO site_settings (setting_key,setting_value,updated_at) VALUES (?,?,datetime('now')) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=datetime('now')").bind(key,JSON.stringify(value)).run();
    }
  }
  return json({ ok: true });
}
