const corsHeaders = {};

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
  if (!part) return "";
  try { return decodeURIComponent(part.slice(name.length + 1)); } catch { return ""; }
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

async function allowRequest(db, request, scope, limit) {
 const ip=request.headers.get("CF-Connecting-IP")||"unknown";
 const bucket=Math.floor(Date.now()/60000);
 const key=scope+":"+ip.slice(0,80)+":"+bucket;
 await db.prepare("CREATE TABLE IF NOT EXISTS request_limits (key TEXT PRIMARY KEY, bucket INTEGER NOT NULL, hits INTEGER NOT NULL DEFAULT 0)").run();
 const result=await db.prepare("INSERT INTO request_limits (key,bucket,hits) VALUES (?, ?, 1) ON CONFLICT(key) DO UPDATE SET hits=hits+1 RETURNING hits").bind(key,bucket).first();
 if(bucket%10===0) await db.prepare("DELETE FROM request_limits WHERE bucket < ?").bind(bucket-2).run();
 return Number(result?.hits||0)<=limit;
}

function cleanMediaLinks(data) {
  const source = Array.isArray(data?.image_urls) ? data.image_urls : [];
  if (source.length > 12) return { error: "A maximum of 12 image URLs is allowed." };
  const images = [];
  for (const value of source) {
    if (typeof value !== "string" || value.length > 2048) return { error: "Each image URL must be a valid HTTPS link." };
    try {
      const url = new URL(value);
      if (url.protocol !== "https:" || !url.hostname || url.username || url.password) return { error: "Image URLs must use public HTTPS links." };
      if (!images.includes(url.href)) images.push(url.href);
    } catch { return { error: "Each image URL must be a valid HTTPS link." }; }
  }
  const video = String(data?.video_url || "").trim();
  if (video) {
    try {
      const url = new URL(video);
      if (url.protocol !== "https:" || !url.hostname || url.username || url.password || video.length > 500) return { error: "Video URL must be a valid HTTPS link." };
    } catch { return { error: "Video URL must be a valid HTTPS link." }; }
  }
  return { images, video };
}

function cleanPrivatePricing(data){
 let raw=data?.private_pricing;
 if(raw==null||raw==="")return {tiers:[]};
 let tiers;
 try{tiers=Array.isArray(raw)?raw:JSON.parse(String(raw))}catch{return {error:"Private pricing must be valid JSON tiers."}}
 if(!Array.isArray(tiers)||tiers.length>20)return {error:"Private pricing must contain up to 20 group-size tiers."};
 const cleaned=[];
 for(const tier of tiers){
  const min=Number(tier?.min),max=Number(tier?.max),amount=Number(tier?.amount),currency=String(tier?.currency||"EUR").toUpperCase();
  if(!Number.isInteger(min)||!Number.isInteger(max)||min<1||max<min||max>100||!Number.isFinite(amount)||amount<=0||amount>10000000||!/^[A-Z]{3}$/.test(currency))return {error:"Each private tier needs valid min/max guests, a positive amount and a 3-letter currency code."};
  if(cleaned.some(x=>min<=x.max&&max>=x.min))return {error:"Private pricing tiers cannot overlap."};
  cleaned.push({min,max,amount,currency});
 }
 cleaned.sort((a,b)=>a.min-b.min);
 return {tiers:cleaned};
}

async function ensureBookingNationalityColumn(db) {
  const info = await db.prepare("PRAGMA table_info(bookings)").all();
  const columns = new Set((info.results || []).map(column => column.name));
  if (!columns.has("nationality")) await db.prepare("ALTER TABLE bookings ADD COLUMN nationality TEXT NOT NULL DEFAULT ''").run();
}

async function ensureTourMediaColumns(db) {
  const info = await db.prepare("PRAGMA table_info(tours)").all();
  const columns = new Set((info.results || []).map(column => column.name));
  if (!columns.has("image_urls")) {
    await db.prepare("ALTER TABLE tours ADD COLUMN image_urls TEXT NOT NULL DEFAULT '[]'").run();
  }
  if (!columns.has("video_url")) {
    await db.prepare("ALTER TABLE tours ADD COLUMN video_url TEXT NOT NULL DEFAULT ''").run();
  }
  if (!columns.has("private_pricing")) {
    await db.prepare("ALTER TABLE tours ADD COLUMN private_pricing TEXT NOT NULL DEFAULT '[]'").run();
  }
}

async function ensureMediaAssets(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS media_assets (id TEXT PRIMARY KEY, content_type TEXT NOT NULL, data BLOB NOT NULL, size INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))").run();
}

async function ensureSiteSettings(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS site_settings (setting_key TEXT PRIMARY KEY, setting_value TEXT NOT NULL, updated_at TEXT DEFAULT (datetime('now')))").run();
}
async function ensurePageContent(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS page_content (page_key TEXT NOT NULL, language TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', intro TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published')), updated_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY(page_key,language))").run();
  const seeded = await db.prepare("SELECT setting_key FROM site_settings WHERE setting_key='page_content_seeded_v2'").first();
  if (!seeded) {
  await db.prepare(`INSERT OR IGNORE INTO page_content (page_key,language,title,description,intro,body,status) VALUES ('home','ar','جولات دهب ومغامرات جنوب سيناء | REMY TRAVELS','احجز جولات دهب ورحلات السفاري في جنوب سيناء مع فريق محلي من دهب. اكتشف الأودية والبحر الأحمر ورحلات مصر.','من أودية الصحراء الخفية إلى مياه البحر الأحمر الصافية ورحلات مصر الكبرى. سافر مع أشخاص يعرفون هذه الأرض ويحبون مشاركتها.','','published'),
('home','ru','Туры в Дахабе и приключения Южного Синая | REMY TRAVELS','Бронируйте туры по Дахабу и сафари на Южном Синае с местной командой. Каньоны, Красное море и путешествия по Египту.','От скрытых пустынных каньонов до прозрачных вод Красного моря и больших путешествий по Египту. Путешествуйте с людьми, которые знают этот край и любят им делиться.','','published'),
('guides','ar','أدلة السفر إلى دهب وجنوب سيناء | REMY TRAVELS','أدلة محلية عملية عن دهب وجنوب سيناء: البلو هول وأبو جالوم وجبل موسى ورحلات الوديان.','خطط لرحلتك في سيناء بثقة. أدلة واضحة وعملية للأماكن والمسارات والأسئلة التي يطرحها المسافرون قبل الحجز من دهب.','','published'),
('guides','ru','Путеводители по Дахабу и Южному Синаю | REMY TRAVELS','Практические местные путеводители по Дахабу и Южному Синаю: Голубая дыра, Абу-Галум, гора Синай и каньоны.','Планируйте поездку по Синаю увереннее. Практические путеводители по местам, маршрутам и вопросам, которые путешественники задают перед бронированием в Дахабе.','','published'),
('guide-blue-hole-abu-galum','ar','دليل البلو هول وأبو جالوم من دهب | REMY TRAVELS','خطط ليوم في البلو هول وأبو جالوم والبلو لاجون من دهب، مع معلومات عن المسار والسنوركلينج وحماية الشعاب وما يجب إحضاره.','دليل عملي لساحل دهب الشمالي: كيف ترتبط البلو هول وأبو جالوم والبلو لاجون، وما الذي ينبغي الاستعداد له وكيف تزور المنطقة بمسؤولية.','','published'),
('guide-blue-hole-abu-galum','ru','Голубая дыра и Абу-Галум: практический путеводитель из Дахаба | REMY TRAVELS','Планирование поездки из Дахаба к Голубой дыре, Абу-Галуму и Голубой лагуне: маршрут, сноркелинг, защита рифов и сборы.','Практический путеводитель по северному побережью Дахаба: как связаны Голубая дыра, Абу-Галум и Голубая лагуна, к чему подготовиться и как посещать эти места ответственно.','','published'),
('guide-mount-sinai-from-dahab','ar','دليل صعود جبل موسى ليلاً من دهب | REMY TRAVELS','تعرف على برنامج رحلة جبل موسى ليلاً من دهب، ومتطلبات المشي والملابس والمرشد ومنطقة سانت كاترين.','ما الذي تتوقعه من الرحلة الليلية والصعود سيراً على الأقدام ومنطقة سانت كاترين؟ إليك إرشادات عملية للاستعداد وما لا يمكن ضمانه مسبقاً.','','published'),
('guide-mount-sinai-from-dahab','ru','Ночное восхождение на гору Синай из Дахаба: путеводитель | REMY TRAVELS','Подготовка к ночному походу из Дахаба: расписание, физическая нагрузка, одежда, гид и посещение района Святой Екатерины.','Чего ожидать от ночной поездки, подъёма пешком и района Святой Екатерины — практическая подготовка и честные ограничения того, что можно гарантировать.','','published'),
('guide-sinai-canyon-safari','ar','كيف تختار رحلة أودية سيناء من دهب؟ | REMY TRAVELS','قارن بين رحلات أودية جنوب سيناء من دهب، ومنها الوادي الأبيض والملون وواحة عين خضرة، مع نصائح للمشي وأسئلة الحجز.','دليل عملي لاختيار يوم في أودية جنوب سيناء: طبيعة المشي، وتأثير التوقف في الواحة على برنامج اليوم، وما يجب التأكد منه قبل الحجز.','','published'),
('guide-sinai-canyon-safari','ru','Как выбрать сафари по каньонам Синая из Дахаба | REMY TRAVELS','Сравните поездки по каньонам Южного Синая из Дахаба: Белый и Цветной каньоны, оазис Айн-Худра, советы по прогулкам и бронированию.','Практическое руководство по выбору поездки в каньоны Южного Синая: особенности прогулок, остановка в оазисе и вопросы, которые стоит уточнить до бронирования.','','published')`).run();
  await db.prepare(`INSERT OR IGNORE INTO page_content (page_key,language,title,description,intro,body,status) VALUES ('tour-white','ar','رحلة الوادي الأبيض وواحة عين خضرة والوادي الملون | REMY TRAVELS','انطلق من دهب في رحلة سفاري بسيارات الدفع الرباعي إلى الوادي الأبيض وواحة عين خضرة والصخرة الفطرية والوادي الملون، مع جولات مشي وغداء في الواحة.','رحلة سفاري بصحبة مرشد محلي من دهب عبر أودية جنوب سيناء، مع توقفات للمشي والتصوير واستراحة غداء في واحة عين خضرة.','','published'),
('tour-white','ru','Белый каньон, оазис Айн-Худра и Цветной каньон | REMY TRAVELS','Отправьтесь из Дахаба на сафари 4×4 к Белому каньону, оазису Айн-Худра, Скале-грибу и Цветному каньону. В программе прогулки и обед в оазисе.','Сафари с местным гидом из Дахаба по каньонам Южного Синая, с остановками для прогулок, фотографий и обедом в оазисе Айн-Худра.','','published'),
('tour-blue','ar','رحلة البلو هول وأبو جالوم والبلو لاجون | REMY TRAVELS','اكتشف البلو هول وأبو جالوم والبلو لاجون في رحلة يوم كامل من دهب، تشمل السنوركلينج والغداء ومرشداً محلياً، وفقاً لحالة البحر وإمكانية الدخول.','يوم على ساحل البحر الأحمر يجمع بين البلو هول وأبو جالوم والبلو لاجون، مع وقت للاستمتاع بالمياه والطبيعة والتوقفات المحددة حسب الظروف.','','published'),
('tour-blue','ru','Голубая дыра, Абу-Галум и Голубая лагуна | REMY TRAVELS','Посетите Голубую дыру, Абу-Галум и Голубую лагуну в однодневной поездке из Дахаба со сноркелингом, обедом и местным гидом — в зависимости от моря и доступа.','День на побережье Красного моря: Голубая дыра, Абу-Галум и Голубая лагуна, время для отдыха у воды и остановки с учётом текущих условий.','','published'),
('tour-combo','ar','باقة سفاري الأودية ورحلة البحر الأحمر | REMY TRAVELS','اجمع بين سفاري أودية جنوب سيناء ويوم على البحر الأحمر لزيارة البلو هول وأبو جالوم والبلو لاجون في باقة واحدة من دهب.','تجربتان مميزتان من دهب: مغامرة في أودية سيناء ورحلة بحرية إلى أشهر مواقع الساحل، ويتم تنسيق موعد كل رحلة بشكل منفصل.','','published'),
('tour-combo','ru','Комбо: каньоны Синая и Красное море | REMY TRAVELS','Объедините сафари по каньонам Южного Синая с днём на Красном море у Голубой дыры, Абу-Галума и Голубой лагуны в одном пакете из Дахаба.','Два ярких впечатления из Дахаба: приключение в каньонах Синая и поездка к известным местам побережья. Даты двух выездов согласуются отдельно.','','published'),
('tour-weshwash','ar','وادي الوشواش ورأس الشيطان | REMY TRAVELS','استكشف وادي الوشواش ورأس الشيطان بالقرب من نويبع في رحلة طبيعية بصحبة مرشد، مع مناظر الجبال ووقت للاستمتاع بالساحل.','رحلة إلى طبيعة جنوب سيناء تجمع بين الوادي والمشاهد الجبلية وساحل رأس الشيطان، مع تفاصيل المسار والتوقفات وفقاً للظروف المحلية.','','published'),
('tour-weshwash','ru','Вади-аль-Вешваш и Рас-Шайтан | REMY TRAVELS','Исследуйте Вади-аль-Вешваш и Рас-Шайтан рядом с Нувейбой в поездке с местным гидом, горными пейзажами и временем на побережье.','Природная поездка по Южному Синаю, сочетающая долину, горные виды и побережье Рас-Шайтана. Маршрут и остановки уточняются с учётом местных условий.','','published'),
('tour-sinai','ar','رحلة جبل موسى ودير سانت كاترين من دهب | REMY TRAVELS','انطلق من دهب في رحلة ليلية لصعود جبل موسى وزيارة منطقة سانت كاترين، مع مرشد بدوي وفترات راحة مخططة.','رحلة ليلية من دهب إلى جبل موسى وسانت كاترين، مع صعود سيراً على الأقدام ومرشد محلي وتوقفات للراحة وفقاً للبرنامج وإمكانية الدخول.','','published'),
('tour-sinai','ru','Гора Синай и монастырь Святой Екатерины из Дахаба | REMY TRAVELS','Отправьтесь из Дахаба в ночной поход на гору Синай с посещением района Святой Екатерины, бедуинским гидом и запланированными остановками для отдыха.','Ночная поездка из Дахаба к горе Синай и в район Святой Екатерины: пешее восхождение, местный гид и перерывы по программе и условиям доступа.','','published')`).run();    await db.prepare("INSERT OR IGNORE INTO site_settings (setting_key,setting_value,updated_at) VALUES (?,?,datetime('now'))").bind("page_content_seeded_v2", JSON.stringify("1")).run();
  }
}
function validPageKey(value) {
  return ["home","guides","guide-blue-hole-abu-galum","guide-mount-sinai-from-dahab","guide-sinai-canyon-safari"].includes(value) || /^tour-[a-z0-9-]{1,80}$/.test(value);
}
function validLanguage(value) { return ["en","ar","ru","pl","fr","it","de","es","lt","zh-CN","ko","ja","nl","mt"].includes(value); }

async function body(request) {
  try { return await request.json(); } catch { return null; }
}

export async function onRequest({ request, env }) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });
  if (!env.DB) return json({ error: "Database is not connected yet. Configure the D1 binding named DB." }, 503);

  const path = new URL(request.url).pathname.replace(/^\/api\/?/, "").replace(/\/$/, "");
  const method = request.method;
  // Reject cross-origin browser state changes while allowing same-origin requests and server-to-server calls without Origin.
  if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    const origin = request.headers.get("Origin");
    if (origin) {
      try { if (new URL(origin).origin !== new URL(request.url).origin) return json({ error: "Cross-origin request rejected." }, 403, { "Cache-Control": "no-store" }); }
      catch { return json({ error: "Invalid request origin." }, 403, { "Cache-Control": "no-store" }); }
    }
  }
  try { await ensureSiteSettings(env.DB); await ensurePageContent(env.DB); } catch { return json({ error: "Could not prepare website content storage." }, 503); }

  // Additive migration for existing booking records.
  if (path === "bookings" || path.startsWith("bookings/")) {
    try { await ensureBookingNationalityColumn(env.DB); }
    catch { return json({ error: "Booking database upgrade failed. Please check the D1 bookings table." }, 503); }
  }

  // Upgrade older D1 databases automatically before using the media columns.
  if (path === "tours" || path.startsWith("tours/")) {
    try { await ensureTourMediaColumns(env.DB); }
    catch { return json({ error: "Tour media database setup failed. Please check the D1 tours table." }, 503); }
  }

  // Public, rate-limited booking lookup. Exposes status and trip details only, never guest contact or nationality.
  if (path === "booking-track" && method === "GET") {
    if (!(await allowRequest(env.DB, request, "booking-track", 5))) {
      return json({ error: "Too many lookup attempts. Please wait one minute and try again." }, 429, { "Retry-After": "60", "Cache-Control": "no-store" });
    }
    const reference = String(new URL(request.url).searchParams.get("reference") || "").trim().toUpperCase();
    if (!/^RT-[A-Z0-9-]{8,48}$/.test(reference)) return json({ error: "Booking not found. Check your reference and try again." }, 404, { "Cache-Control": "no-store" });
    const booking = await env.DB.prepare("SELECT booking_code, service_name, travel_date, guests, status, created_at, updated_at FROM bookings WHERE booking_code = ? LIMIT 1").bind(reference).first();
    if (!booking) return json({ error: "Booking not found. Check your reference and try again." }, 404, { "Cache-Control": "no-store" });
    return json({ ok: true, booking: {
      reference: booking.booking_code,
      experience: booking.service_name,
      travelDate: booking.travel_date || "",
      travellers: booking.guests,
      status: booking.status,
      submittedAt: booking.created_at,
      updatedAt: booking.updated_at
    } }, 200, { "Cache-Control": "no-store, max-age=0" });
  }

  if (path === "health" && method === "GET") return json({ ok: true, service: "REMY TRAVELS booking API", databaseConfigured: Boolean(env.DB), adminPasswordConfigured: Boolean(env.ADMIN_PASSWORD), sessionSecretConfigured: Boolean(env.SESSION_SECRET), mediaStorageConfigured: Boolean(env.MEDIA) || Boolean(env.DB), d1MediaConfigured: Boolean(env.DB), cloudflareR2Configured: Boolean(env.MEDIA), imagekitConfigured: Boolean(String(env.IMAGEKIT_PUBLIC_KEY || "").trim() && String(env.IMAGEKIT_PRIVATE_KEY || "").trim()), imagekitPublicKeyConfigured: Boolean(String(env.IMAGEKIT_PUBLIC_KEY || "").trim()), imagekitPrivateKeyConfigured: Boolean(String(env.IMAGEKIT_PRIVATE_KEY || "").trim()), cloudinaryConfigured: Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET) });

  if (path === "login" && method === "POST") {
    if (!(await allowRequest(env.DB,request,"login",5))) return json({error:"Too many login attempts. Please wait one minute and try again."},429,{"Retry-After":"60"});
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
    if (!(await allowRequest(env.DB,request,"booking",8))) return json({error:"Too many requests. Please wait one minute and try again."},429,{"Retry-After":"60"});
    const data = await body(request);
    if (!data || !String(data.name || "").trim() || !String(data.contact || "").trim() || !String(data.service || "").trim() || !String(data.nationality || "").trim() || !String(data.date || "").trim()) {
      return json({ error: "Name, contact, nationality, travel date and requested service are required." }, 400);
    }
    const guests = Number(data.guests);
    if (!Number.isInteger(guests) || guests < 1 || guests > 20) return json({ error: "Choose between 1 and 20 travellers." }, 400);
    const nationality = String(data.nationality).trim().slice(0,80);
    const code = "RT-" + crypto.randomUUID().replace(/-/g, "").toUpperCase();
    const result = await env.DB.prepare(`INSERT INTO bookings
      (booking_code, customer_name, contact, nationality, service_type, service_name, travel_date, guests, pickup_location, duration, budget, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(code, String(data.name).trim().slice(0,120), String(data.contact).trim().slice(0,160), nationality,
        String(data.serviceType || "tour").slice(0,40), String(data.service).trim().slice(0,180),
        String(data.date || "").slice(0,20), guests,
        String(data.pickup || "").slice(0,160), String(data.duration || "").slice(0,80),
        String(data.budget || "").slice(0,80), String(data.notes || "").slice(0,2000))
      .run();
    return json({ ok: true, bookingCode: code, id: result.meta.last_row_id }, 201);
  }

  // Public service enquiries are stored separately from tour bookings.
  if (path === "service-requests" && method === "POST") {
    if (!(await allowRequest(env.DB,request,"service",8))) return json({error:"Too many requests. Please wait one minute and try again."},429,{"Retry-After":"60"});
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
    const rows = await env.DB.prepare("SELECT id, slug, name, description, price, duration, category, image_urls, video_url, private_pricing FROM tours WHERE active = 1 ORDER BY sort_order, name").all();
    return json({ tours: rows.results || [] });
  }

  // First-party D1 media fallback: tour photos work without an external upload provider or R2.
  if (path.startsWith("media/d1/") && method === "GET") {
    const id = path.slice("media/d1/".length);
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Invalid media ID." }, 400);
    let asset;
    try { asset = await env.DB.prepare("SELECT content_type, data, size FROM media_assets WHERE id=?").bind(id).first(); }
    catch { return json({ error: "Media is not available." }, 404); }
    if (!asset) return json({ error: "Media not found." }, 404);
    const bytes = new Uint8Array(asset.data);
    const headers = new Headers(corsHeaders);
    headers.set("Content-Type", asset.content_type);
    headers.set("Content-Length", String(asset.size));
    headers.set("Cache-Control", "public, max-age=31536000, immutable");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Cross-Origin-Resource-Policy", "cross-origin");
    return new Response(bytes, { headers });
  }

  if (path.startsWith("media/") && path !== "media/imagekit-auth" && method === "GET") {
    if (!env.MEDIA) return json({error:"Media storage is not configured."},503);
    const key=decodeURIComponent(path.slice(6));
    if (!key || key.includes("..") || key.startsWith("/")) return json({error:"Invalid media key."},400);
    const object=await env.MEDIA.get(key);
    if (!object) return json({error:"Media not found."},404);
    const headers=new Headers(corsHeaders);
    headers.set("Content-Type",object.httpMetadata?.contentType||"application/octet-stream");
    headers.set("Cache-Control","public, max-age=31536000, immutable");
    return new Response(object.body,{headers});
  }

  if (path === "pages" && method === "GET") {
    const url = new URL(request.url);
    const pageKey = String(url.searchParams.get("slug") || "");
    const language = String(url.searchParams.get("lang") || "en");
    if (!validPageKey(pageKey) || !validLanguage(language)) return json({ error: "Invalid page or language." }, 400);
    const row = await env.DB.prepare("SELECT page_key,language,title,description,intro,body,status,updated_at FROM page_content WHERE page_key=? AND language=? AND status='published'").bind(pageKey,language).first();
    return json({ page: row || null }, 200, { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" });
  }

  if (path === "site-settings/public" && method === "GET") {
    const safeKeys = ["siteTitle","tagline","contactPhone","whatsapp","instagram","googleMaps","defaultLanguage","announcement","footerText","homeHeadline","homeIntro","seoTitle","seoDescription"];
    const placeholders = safeKeys.map(() => "?").join(",");
    const rows = await env.DB.prepare("SELECT setting_key,setting_value FROM site_settings WHERE setting_key IN (" + placeholders + ")").bind(...safeKeys).all();
    const settings = {};
    for (const row of rows.results || []) { try { settings[row.setting_key] = JSON.parse(row.setting_value); } catch { settings[row.setting_key] = row.setting_value; } }
    return json({ settings }, 200, { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" });
  }


  // Public coverage matrix: every canonical public page × supported locale.
  // Only non-sensitive metadata is exposed; CMS text is never returned.
  if (path === "pages/coverage" && method === "GET") {
    const languages = ["en","ar","ru","pl","fr","it","de","es","lt","zh-CN","ko","ja","nl","mt"];
    const pageKeys = ["home","guides","guide-blue-hole-abu-galum","guide-mount-sinai-from-dahab","guide-sinai-canyon-safari","tour-airport","tour-alex","tour-aswan","tour-bedouinnight","tour-blue","tour-bluecanyon","tour-buggy","tour-cairo","tour-cairotrip","tour-camel","tour-combo","tour-dahabcity","tour-diving","tour-farsha","tour-fayoum","tour-freedive","tour-horse","tour-hotel","tour-hurghada","tour-lagunabbq","tour-luxor","tour-marsa","tour-morningyacht","tour-mountcatherine","tour-nabaq","tour-nilecruise","tour-nuweiba","tour-parasailing","tour-petra","tour-private","tour-quad","tour-rasmohammed","tour-rasnasrani","tour-rasroad","tour-semisub","tour-serabit","tour-sharmcity","tour-sinai","tour-siwa","tour-snorkel","tour-stcatherine","tour-sub","tour-sunsetboat","tour-taba","tour-tawilat","tour-threepools","tour-tiran","tour-wadinakb","tour-weshwash","tour-white","tour-whitedesert","tour-whiteisland"];
    const rows = await env.DB.prepare("SELECT page_key,language,status,title,description,intro,body FROM page_content").all();
    const byKey = new Map((rows.results || []).map(row => [row.page_key + "::" + row.language, row]));
    const pages = [];
    for (const page_key of pageKeys) {
      for (const language of languages) {
        const row = byKey.get(page_key + "::" + language);
        const fields = {
          title_complete: Boolean(String(row?.title || "").trim()),
          description_complete: Boolean(String(row?.description || "").trim()),
          intro_complete: Boolean(String(row?.intro || "").trim()),
          body_complete: Boolean(String(row?.body || "").trim())
        };
        const allComplete = Object.values(fields).every(Boolean);
        let coverage_status = "missing";
        let translation_mode = "cms";
        if (language === "en") {
          coverage_status = "source";
          translation_mode = "source";
          Object.keys(fields).forEach(key => fields[key] = true);
        } else if (page_key === "home" && ["ar","ru","fr","de"].includes(language)) {
          coverage_status = "native_dictionary";
          translation_mode = "native_dictionary";
        } else if (row && row.status === "published" && allComplete) {
          coverage_status = "complete";
        } else if (row && (fields.title_complete || fields.description_complete || fields.intro_complete || fields.body_complete)) {
          coverage_status = "partial";
        } else if (row) {
          coverage_status = "empty";
        }
        pages.push({
          page_key, language, coverage_status, translation_mode,
          cms_status: row?.status || null, ...fields
        });
      }
    }
    const summary = pages.reduce((acc, item) => {
      acc[item.coverage_status] = (acc[item.coverage_status] || 0) + 1;
      return acc;
    }, {});
    return json({
      languages, expected_page_count: pageKeys.length, expected_cell_count: pages.length,
      cms_record_count: (rows.results || []).length, summary, pages
    }, 200, { "Cache-Control": "no-store" });
  }

  if (!env.SESSION_SECRET || !(await validSession(request, env.SESSION_SECRET))) {
    return json({ error: "Authentication required." }, 401);
  }

  if (path === "media/imagekit-check" && method === "GET") {
    if (!(await allowRequest(env.DB, request, "imagekit-check", 3))) return json({ error: "Diagnostic limit reached. Wait one minute and retry." }, 429, { "Retry-After": "60" });
    const publicKey = String(env.IMAGEKIT_PUBLIC_KEY || "").trim();
    const privateKey = String(env.IMAGEKIT_PRIVATE_KEY || "").trim();
    if (!publicKey || !privateKey) return json({ ok: false, configured: false, publicKeyFormatValid: publicKey.startsWith("public_"), privateKeyFormatValid: privateKey.startsWith("private_"), message: "ImageKit keys are missing." }, 503);
    let upstream;
    try {
      upstream = await fetch("https://api.imagekit.io/v1/files?limit=1", {
        headers: { Authorization: "Basic " + btoa(privateKey + ":") }
      });
    } catch {
      return json({ ok: false, configured: true, publicKeyFormatValid: publicKey.startsWith("public_"), privateKeyFormatValid: privateKey.startsWith("private_"), message: "Could not reach ImageKit API from the server." }, 502);
    }
    const requestId = upstream.headers.get("x-ik-requestId") || "";
    const payload = await upstream.json().catch(() => ({}));
    return json({
      ok: upstream.ok,
      configured: true,
      publicKeyFormatValid: publicKey.startsWith("public_"),
      privateKeyFormatValid: privateKey.startsWith("private_"),
      privateKeyAccepted: upstream.ok,
      imagekitStatus: upstream.status,
      requestId,
      message: upstream.ok ? "ImageKit accepted the private API key." : String(payload.message || "ImageKit rejected the private API key or account.")
    }, 200, { "Cache-Control": "no-store" });
  }

  if (path === "media/imagekit-auth" && method === "GET") {
    if (!env.SESSION_SECRET || !(await validSession(request, env.SESSION_SECRET))) return json({ error: "Authentication required." }, 401);
    const publicKey = String(env.IMAGEKIT_PUBLIC_KEY || "").trim();
    const privateKey = String(env.IMAGEKIT_PRIVATE_KEY || "").trim();
    if (!publicKey || !privateKey) return json({ error: "ImageKit is not configured. Add IMAGEKIT_PUBLIC_KEY and IMAGEKIT_PRIVATE_KEY in Cloudflare Pages Production environment variables." }, 503);
    if (!(await allowRequest(env.DB, request, "imagekit-auth", 20))) return json({ error: "Too many upload authorization requests. Wait one minute and retry." }, 429, { "Retry-After": "60" });
    const token = crypto.randomUUID();
    const expire = Math.floor(Date.now() / 1000) + 10 * 60;
    const key = await crypto.subtle.importKey("raw", encoder.encode(privateKey), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
    const signature = Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(token + expire))), b => b.toString(16).padStart(2, "0")).join("");
    return json({ token, expire, signature, publicKey, folder: "/remy-travels/tours" }, 200, { "Cache-Control": "no-store" });
  }


  if (path === "me" && method === "GET") return json({ ok: true });

  if (path === "site-settings" && method === "GET") {
    const rows = await env.DB.prepare("SELECT setting_key, setting_value FROM site_settings").all();
    const settings = {};
    for (const row of rows.results || []) { try { settings[row.setting_key] = JSON.parse(row.setting_value); } catch { settings[row.setting_key] = row.setting_value; } }
    return json({ settings });
  }
  if (path === "site-settings" && method === "PUT") {
    const data = await body(request);
    if (!data || !data.settings || typeof data.settings !== "object" || Array.isArray(data.settings)) return json({ error: "Invalid settings payload." }, 400);
    const allowed = ["siteTitle","tagline","contactPhone","whatsapp","instagram","googleMaps","defaultLanguage","announcement","footerText","homeHeadline","homeIntro","seoTitle","seoDescription"];
    for (const key of allowed) {
      if (Object.prototype.hasOwnProperty.call(data.settings,key)) {
        const value = String(data.settings[key] ?? "").slice(0,3000);
        await env.DB.prepare("INSERT INTO site_settings (setting_key,setting_value,updated_at) VALUES (?,?,datetime('now')) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=datetime('now')").bind(key,JSON.stringify(value)).run();
      }
    }
    return json({ ok: true });
  }
  if (path === "pages/manage" && method === "GET") {
    const rows = await env.DB.prepare("SELECT page_key,language,title,description,intro,body,status,updated_at FROM page_content ORDER BY page_key,language").all();
    return json({ pages: rows.results || [] });
  }
  if (path === "pages/manage" && method === "PUT") {
    const data = await body(request);
    const pageKey = String(data?.page_key || "");
    const language = String(data?.language || "");
    const status = String(data?.status || "draft");
    if (!validPageKey(pageKey) || !validLanguage(language) || !["draft","published"].includes(status)) return json({ error: "Invalid page, language or publication status." }, 400);
    const title = String(data.title || "").trim().slice(0,180);
    const description = String(data.description || "").trim().slice(0,320);
    const intro = String(data.intro || "").trim().slice(0,1200);
    const pageBody = String(data.body || "").trim().slice(0,12000);
    if (!title || !description || !intro) return json({ error: "Page title, SEO description and introduction are required." }, 400);
    if (status === "published" && !pageBody) return json({ error: "A complete page body is required before this translation can be published." }, 400);
    await env.DB.prepare("INSERT INTO page_content (page_key,language,title,description,intro,body,status,updated_at) VALUES (?,?,?,?,?,?,?,datetime('now')) ON CONFLICT(page_key,language) DO UPDATE SET title=excluded.title,description=excluded.description,intro=excluded.intro,body=excluded.body,status=excluded.status,updated_at=datetime('now')").bind(pageKey,language,title,description,intro,pageBody,status).run();
    return json({ ok: true, page_key: pageKey, language, status });
  }

  if (path === "tours/manage" && method === "GET") {
    const rows = await env.DB.prepare("SELECT id,slug,name,description,price,duration,category,active,sort_order,image_urls,video_url,private_pricing FROM tours ORDER BY sort_order,name").all();
    return json({ tours: rows.results || [] });
  }
  const visibilityMatch = path.match(/^tours\/(\d+)\/visibility$/);
  if (visibilityMatch && method === "PATCH") {
    const data = await body(request);
    if (!data || typeof data.active !== "boolean") return json({ error: "Visibility must be true or false." }, 400);
    const result = await env.DB.prepare("UPDATE tours SET active=?,updated_at=datetime('now') WHERE id=?").bind(data.active ? 1 : 0, Number(visibilityMatch[1])).run();
    if (!result.meta.changes) return json({ error: "Tour not found." }, 404);
    return json({ ok: true, active: data.active });
  }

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

if (path === "media/upload" && method === "POST") {
 if (!(await allowRequest(env.DB,request,"media-upload",15))) return json({error:"Upload limit reached. Please wait one minute."},429,{"Retry-After":"60"});
 let form;
 try { form=await request.formData(); } catch { return json({error:"Could not read uploaded file."},400); }
 const file=form.get("file");
 if (!file || typeof file.arrayBuffer!=="function") return json({error:"Choose an image file."},400);
 const type=file.type||"";
 const img=["image/jpeg","image/png","image/webp","image/avif","image/gif"].includes(type);
 const vid=["video/mp4","video/webm","video/quicktime"].includes(type);
 if (!img && !vid) return json({error:"Unsupported media type."},415);
 if(file.size<16 || file.size>(vid?104857600:26214400)) return json({error:"File is empty or too large."},413);
 const bytes=new Uint8Array(await file.arrayBuffer());
 const ascii=(a,b)=>String.fromCharCode(...bytes.slice(a,b));
 const valid=type==="image/jpeg"?bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff:
  type==="image/png"?ascii(0,4)==="\x89PNG":
  type==="image/gif"?ascii(0,3)==="GIF":
  type==="image/webp"?ascii(0,4)==="RIFF"&&ascii(8,12)==="WEBP":
  type==="image/avif"?ascii(4,8)==="ftyp"&&/avif|avis/.test(ascii(8,16)):
  type==="video/webm"?bytes[0]===0x1a&&bytes[1]===0x45&&bytes[2]===0xdf&&bytes[3]===0xa3:
  (type==="video/mp4"||type==="video/quicktime")?ascii(4,8)==="ftyp":false;
 if(!valid)return json({error:"The file contents do not match the selected media type."},415);

 // Prefer R2 if already connected; otherwise save optimized photos in the existing D1 database.
 if (env.MEDIA) {
  const extension = ({"image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/avif":"avif","image/gif":"gif","video/mp4":"mp4","video/webm":"webm","video/quicktime":"mov"})[type] || "bin";
  const key = "remy-travels/tours/" + Date.now().toString(36) + "-" + crypto.randomUUID() + "." + extension;
  await env.MEDIA.put(key, bytes, { httpMetadata: { contentType: type, cacheControl: "public, max-age=31536000, immutable" } });
  const publicUrl = new URL(request.url).origin + "/api/media/" + key.split("/").map(encodeURIComponent).join("/");
  return json({ok:true,key,url:publicUrl,secure_url:publicUrl,bytes:file.size,resource_type:img?"image":"video",provider:"cloudflare-r2"},201);
 }

 if (img) {
  // D1 limits each row/value to 2 MB. Keep a safety margin and cap total media at 120 MB.
  if (file.size > 1400000) return json({error:"Photo is too large for database storage. Please choose a smaller image or compress it before upload."},413);
  await ensureMediaAssets(env.DB);
  const usage = await env.DB.prepare("SELECT COALESCE(SUM(size),0) AS total FROM media_assets").first();
  if (Number(usage?.total || 0) + file.size > 120 * 1024 * 1024) {
    return json({error:"Built-in photo storage reached its 120 MB limit. Use public HTTPS image links or connect object storage."},507);
  }
  const id = crypto.randomUUID();
  const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  await env.DB.prepare("INSERT INTO media_assets (id,content_type,data,size) VALUES (?,?,?,?)").bind(id,type,data,file.size).run();
  const publicUrl = new URL(request.url).origin + "/api/media/d1/" + id;
  return json({ok:true,key:id,url:publicUrl,secure_url:publicUrl,bytes:file.size,resource_type:"image",provider:"cloudflare-d1"},201);
 }

 return json({error:"Video file uploads need object storage. Paste a public HTTPS video URL in the Video URL field; photo uploads work without an external storage account."},503);
}
if (path === "tours/import" && method === "POST") {
    const data = await body(request);
    if (!data || !Array.isArray(data.tours) || data.tours.length > 100) return json({ error: "Invalid catalogue import." }, 400);
    let imported = 0;
    for (let i = 0; i < data.tours.length; i++) {
      const t = data.tours[i] || {};
      const slug = String(t.slug || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0,80);
      const name = String(t.name || "").trim().slice(0,160);
      if (!slug || !name) continue;
      const images = Array.isArray(t.image_urls) ? t.image_urls.filter(u => typeof u === "string" && /^https:\/\//i.test(u)).slice(0,12) : [];
      const result = await env.DB.prepare("INSERT OR IGNORE INTO tours (slug,name,description,price,duration,category,active,sort_order,image_urls,video_url) VALUES (?,?,?,?,?,?,?,?,?,?)")
        .bind(slug, name, String(t.description || "").slice(0,2000), String(t.price || "").slice(0,40),
          String(t.duration || "").slice(0,80), String(t.category || "tour").slice(0,60),
          t.active === false ? 0 : 1, Number.isFinite(Number(t.sort_order)) ? Number(t.sort_order) : i,
          JSON.stringify(images), String(t.video_url || "").slice(0,500)).run();
      imported += Number(result.meta.changes || 0);
    }
    return json({ ok: true, imported, received: data.tours.length });
  }

  if (path === "tours" && method === "POST") {
    const data = await body(request);
    if (!data || !String(data.name || "").trim()) return json({ error: "Tour name is required." }, 400);
    const media = cleanMediaLinks(data); if (media.error) return json({ error: media.error }, 400);
    const pricing = cleanPrivatePricing(data.private_pricing); if (pricing.error) return json({ error: pricing.error }, 400);
    const slug = String(data.slug || data.name).toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0,80);
    try {
      const result = await env.DB.prepare("INSERT INTO tours (slug,name,description,price,duration,category,active,sort_order,image_urls,video_url,private_pricing) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
        .bind(slug, String(data.name).trim().slice(0,160), String(data.description || "").slice(0,2000),
          String(data.price || "").slice(0,40), String(data.duration || "").slice(0,80),
          String(data.category || "tour").slice(0,60), data.active === false ? 0 : 1, Number(data.sort_order) || 0, JSON.stringify(media.images), media.video, JSON.stringify(pricing.tiers)).run();
      return json({ ok: true, id: result.meta.last_row_id }, 201);
    } catch { return json({ error: "Could not add tour. Check that its name/slug is unique." }, 409); }
  }

  const tourMatch = path.match(/^tours\/(\d+)$/);
  if (tourMatch && method === "PATCH") {
    const data = await body(request);
    if (!data || !String(data.name || "").trim()) return json({ error: "Tour name is required." }, 400);
    const media = cleanMediaLinks(data); if (media.error) return json({ error: media.error }, 400);
    const pricing = cleanPrivatePricing(data.private_pricing); if (pricing.error) return json({ error: pricing.error }, 400);
    await env.DB.prepare("UPDATE tours SET slug=?, name=?, description=?, price=?, duration=?, category=?, active=?, sort_order=?, image_urls=?, video_url=?, private_pricing=?, updated_at=datetime('now') WHERE id=?")
      .bind(String(data.slug || data.name).toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0,80), String(data.name).trim().slice(0,160), String(data.description || "").slice(0,2000),
        String(data.price || "").slice(0,40), String(data.duration || "").slice(0,80),
        String(data.category || "tour").slice(0,60), data.active === false ? 0 : 1,
        Number(data.sort_order) || 0, JSON.stringify(media.images), media.video, JSON.stringify(pricing.tiers), Number(tourMatch[1])).run();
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
  const serviceMatch = path.match(/^service-requests\/(\d+)$/);
  if (serviceMatch && method === "PATCH") {
    const data = await body(request);
    const allowed = ["new","pending","confirmed","cancelled","completed"];
    if (!data || !allowed.includes(data.status)) return json({error:"Invalid request status."},400);
    await env.DB.prepare("UPDATE service_requests SET status=?, updated_at=datetime('now') WHERE id=?").bind(data.status,Number(serviceMatch[1])).run();
    return json({ok:true});
  }

  return json({ error: "Not found." }, 404);
}
