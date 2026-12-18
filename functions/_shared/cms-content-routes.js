export async function getPublishedPage({ request, env, json, prepareCmsStorage, validPageKey }) {
  const cmsInitError = await prepareCmsStorage(env.DB, true);
  if (cmsInitError) return cmsInitError;
  const pageKey = String(new URL(request.url).searchParams.get("slug") || "");
  if (!validPageKey(pageKey)) return json({ error: "Invalid page." }, 400);
  const row = await env.DB.prepare("SELECT page_key,language,title,description,intro,body,status,updated_at FROM page_content WHERE page_key=? AND language=? AND status='published'").bind(pageKey, "en").first();
  return json({ page: row || null }, 200, { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" });
}

export async function listManagedPages({ env, json, prepareCmsStorage, ensureTourTranslationMeta }) {
  const cmsInitError = await prepareCmsStorage(env.DB, true);
  if (cmsInitError) return cmsInitError;
  try { await ensureTourTranslationMeta(env.DB); } catch { /* Origin labels are optional; keep the CMS readable. */ }
  const rows = await env.DB.prepare("SELECT page_key,language,title,description,intro,body,status,updated_at FROM page_content WHERE language='en' ORDER BY page_key").all();
  let metadata = new Map();
  try {
    const tracked = await env.DB.prepare("SELECT page_key,language,generated_hash FROM tour_translation_meta").all();
    metadata = new Map((tracked.results || []).map(item => [item.page_key + ":" + item.language, item.generated_hash]));
  } catch {
    // Older databases may not have the optional metadata table yet.
  }
  const pages = await Promise.all((rows.results || []).map(async row => {
    let translation_origin = row.status === "published" ? "published" : "legacy_or_manual";
    const generatedHash = metadata.get(row.page_key + ":" + row.language);
    if (row.page_key.startsWith("tour-") && generatedHash) {
      const canonical = JSON.stringify({ title: row.title, description: row.description, intro: row.intro, body: row.body });
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
      const currentHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
      translation_origin = currentHash === generatedHash ? "ai_generated_draft" : "human_modified";
    }
    return { ...row, translation_origin };
  }));
  return json({ pages });
}

export async function saveManagedPage({ request, env, json, body, prepareCmsStorage, validPageKey }) {
  const cmsInitError = await prepareCmsStorage(env.DB, true);
  if (cmsInitError) return cmsInitError;
  const data = await body(request);
  const pageKey = String(data?.page_key || "");
  const language = String(data?.language || "");
  const status = String(data?.status || "draft");
  if (!validPageKey(pageKey) || language !== "en" || !["draft","published"].includes(status)) return json({ error: "Only English page content can be managed." }, 400);
  const title = String(data.title || "").trim().slice(0,180);
  const description = String(data.description || "").trim().slice(0,320);
  const intro = String(data.intro || "").trim().slice(0,1200);
  const pageBody = String(data.body || "").trim().slice(0,12000);
  if (!title || !description || !intro) return json({ error: "Page title, SEO description and introduction are required." }, 400);
  if (status === "published" && !pageBody) return json({ error: "A complete page body is required before this translation can be published." }, 400);
  await env.DB.prepare("INSERT INTO page_content (page_key,language,title,description,intro,body,status,updated_at) VALUES (?,?,?,?,?,?,?,datetime('now')) ON CONFLICT(page_key,language) DO UPDATE SET title=excluded.title,description=excluded.description,intro=excluded.intro,body=excluded.body,status=excluded.status,updated_at=datetime('now')").bind(pageKey,language,title,description,intro,pageBody,status).run();
  return json({ ok: true, page_key: pageKey, language, status });
}
