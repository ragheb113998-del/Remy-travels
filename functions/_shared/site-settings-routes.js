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
      if (key === "defaultLanguage") value = "en";
      else if (key === "homeVideoEnabled") {
        const enabled = data.settings[key];
        if (typeof enabled !== "boolean") return json({ error: "Featured video visibility must be true or false." }, 400);
        value = enabled;
      } else if (key === "homeHeroImageUrl") {
        const raw = String(data.settings[key] ?? "").trim();
        if (raw.length > 1000 || (raw && (!raw.startsWith("/api/media/") || raw.includes("..") || raw.includes("\\\\")))) {
          return json({ error: "Homepage hero image must be uploaded to the connected REMY media library." }, 400);
        }
        value = raw;
      } else if (key === "homeVideoUrl") {
        const raw = String(data.settings[key] ?? "").trim();
        if (raw.length > 1000 || (raw && (!raw.startsWith("/api/media/") || raw.includes("..") || raw.includes("\\\\")))) {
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
