import { createTourTranslationDrafts } from "../_shared/tour-translations.js";
import { readJsonBody as body, validTravelDate } from "../_shared/request-validation.js";
import { createBooking, createServiceRequest, listBookings, updateBookingStatus } from "../_shared/booking-routes.js";
import { listServiceRequests, updateServiceRequestStatus } from "../_shared/admin-service-request-routes.js";
import { makeSession, validSession, sessionCookie } from "../_shared/admin-auth.js";
import { getPublishedPage, listManagedPages, saveManagedPage } from "../_shared/cms-content-routes.js";
import { getPublicSiteSettings, getManagedSiteSettings, saveManagedSiteSettings } from "../_shared/site-settings-routes.js";
import { parseMediaByteRange, prepareBoundedMediaUploadStream } from "../_shared/media-validation.js";
import { shouldCleanupRequestLimits } from "../_shared/request-rate-limit.js";
import { videoEnabledPatchValue } from "../_shared/tour-video-state.js";

async function ensureHotelMediaTable(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS hotel_media (id TEXT PRIMARY KEY, media_url TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')), sort_order INTEGER NOT NULL DEFAULT 0)").run();
  const columns = await db.prepare("PRAGMA table_info(hotel_media)").all();
  if (!(columns.results || []).some(column => column.name === "sort_order")) {
    try {
      await db.prepare("ALTER TABLE hotel_media ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0").run();
    } catch (error) {
      const refreshed = await db.prepare("PRAGMA table_info(hotel_media)").all();
      if (!(refreshed.results || []).some(column => column.name === "sort_order")) throw error;
    }
  }
}

const corsHeaders = {};
const encoder = new TextEncoder();

const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...corsHeaders, ...extra },
  });

async function allowRequest(db, request, scope, limit) {
 const ip=request.headers.get("CF-Connecting-IP")||"unknown";
 const bucket=Math.floor(Date.now()/60000);
 const key=scope+":"+ip.slice(0,80)+":"+bucket;
 await db.prepare("CREATE TABLE IF NOT EXISTS request_limits (key TEXT PRIMARY KEY, bucket INTEGER NOT NULL, hits INTEGER NOT NULL DEFAULT 0)").run();
 const result=await db.prepare("INSERT INTO request_limits (key,bucket,hits) VALUES (?, ?, 1) ON CONFLICT(key) DO UPDATE SET hits=hits+1 RETURNING hits").bind(key,bucket).first();
 if(shouldCleanupRequestLimits(bucket)) await db.prepare("DELETE FROM request_limits WHERE bucket < ?").bind(bucket-2).run();
 return Number(result?.hits||0)<=limit;
}

function cleanMediaLinks(data) {
  const cleanUrl = (value, maxLength) => {
    if (typeof value !== "string" || !value.trim() || value.length > maxLength) return null;
    const raw = value.trim();
    // REMY uploads are stored as same-origin relative media paths; keep them relative.
    if (raw.startsWith("/api/media/")) {
      try {
        const rawPath = raw.split(/[?#]/, 1)[0];
        const decodedRawPath = decodeURIComponent(rawPath);
        if (decodedRawPath.includes(String.fromCharCode(92)) || decodedRawPath.split("/").some(part => part === "." || part === "..")) return null;
        const url = new URL(raw, "https://remy.invalid");
        if (url.origin !== "https://remy.invalid" || !url.pathname.startsWith("/api/media/")) return null;
        const decoded = decodeURIComponent(url.pathname);
        if (decoded.includes(String.fromCharCode(92)) || decoded.split("/").some(part => part === "." || part === "..")) return null;
        return url.pathname + url.search;
      } catch { return null; }
    }
    try {
      const url = new URL(raw);
      if (url.protocol !== "https:" || !url.hostname || url.username || url.password) return null;
      return url.href;
    } catch { return null; }
  };
  const source = Array.isArray(data?.image_urls) ? data.image_urls : [];
  if (source.length > 12) return { error: "A maximum of 12 image URLs is allowed." };
  const images = [];
  for (const value of source) {
    const cleaned = cleanUrl(value, 2048);
    if (!cleaned) return { error: "Each image URL must be a valid REMY media path or public HTTPS link." };
    if (!images.includes(cleaned)) images.push(cleaned);
  }
  const rawVideo = String(data?.video_url || "").trim();
  const video = rawVideo ? cleanUrl(rawVideo, 500) : "";
  if (rawVideo && !video) return { error: "Video URL must be a valid REMY media path or public HTTPS link." };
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
  if(!Number.isInteger(min)||!Number.isInteger(max)||min<1||max<min||max>100||!Number.isFinite(amount)||amount<=0||amount>10000000||currency!=="EUR")return {error:"Private tour prices must be valid positive amounts in EUR only."};
  if(cleaned.some(x=>min<=x.max&&max>=x.min))return {error:"Private pricing tiers cannot overlap."};
  cleaned.push({min,max,amount,currency});
 }
 cleaned.sort((a,b)=>a.min-b.min);
 return {tiers:cleaned};
}

async function cleanTourDestination(db, value) {
  const slug = String(value || "dahab").trim().toLowerCase();
  if (!/^[a-z0-9-]{2,40}$/.test(slug)) return null;
  const configured = await db.prepare("SELECT setting_value FROM site_settings WHERE setting_key='destinations'").first();
  if (configured) {
    try {
      const destinations = JSON.parse(configured.setting_value);
      if (!Array.isArray(destinations)) return null;
      return destinations.some(item => String(item?.slug || "") === slug) ? slug : null;
    } catch {
      return null;
    }
  }
  const defaults = ["cairo","sharm","dahab","hurghada","st-catherine","north-coast","jordan","jerusalem","lebanon","tour-packages"];
  return defaults.includes(slug) ? slug : null;
}

async function ensureBookingNationalityColumn(db) {
  const requiredColumns = [
    ["nationality", "ALTER TABLE bookings ADD COLUMN nationality TEXT NOT NULL DEFAULT ''"],
    ["language", "ALTER TABLE bookings ADD COLUMN language TEXT NOT NULL DEFAULT 'en'"]
  ];
  let info = await db.prepare("PRAGMA table_info(bookings)").all();
  let columns = new Set((info.results || []).map(column => column.name));
  for (const [name, statement] of requiredColumns) {
    if (columns.has(name)) continue;
    try {
      await db.prepare(statement).run();
      columns.add(name);
    } catch (error) {
      // Concurrent first requests can race on additive D1 migrations. Treat a
      // duplicate-column error as success only after re-reading the real schema.
      info = await db.prepare("PRAGMA table_info(bookings)").all();
      columns = new Set((info.results || []).map(column => column.name));
      if (!columns.has(name)) throw error;
    }
  }
}

async function ensureTourTranslationMeta(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS tour_translation_meta (
    page_key TEXT NOT NULL,
    language TEXT NOT NULL CHECK (language IN ('ar','ru','pl','fr','es','de')),
    source_hash TEXT NOT NULL,
    generated_hash TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (page_key, language)
  )`).run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_tour_translation_meta_page ON tour_translation_meta(page_key, language)").run();
}


async function ensureTourMediaColumns(db) {
  const requiredColumns = [
    ["image_urls", "ALTER TABLE tours ADD COLUMN image_urls TEXT NOT NULL DEFAULT '[]'"],
    ["video_url", "ALTER TABLE tours ADD COLUMN video_url TEXT NOT NULL DEFAULT ''"],
    ["video_enabled", "ALTER TABLE tours ADD COLUMN video_enabled INTEGER NOT NULL DEFAULT 1"],
    ["private_pricing", "ALTER TABLE tours ADD COLUMN private_pricing TEXT NOT NULL DEFAULT '[]'"],
    ["section", "ALTER TABLE tours ADD COLUMN section TEXT NOT NULL DEFAULT ''"],
    ["destination", "ALTER TABLE tours ADD COLUMN destination TEXT NOT NULL DEFAULT 'dahab'"]
  ];
  let info = await db.prepare("PRAGMA table_info(tours)").all();
  let columns = new Set((info.results || []).map(column => column.name));
  for (const [name, statement] of requiredColumns) {
    if (columns.has(name)) continue;
    try {
      await db.prepare(statement).run();
      columns.add(name);
    } catch (error) {
      // Multiple first requests may attempt the same additive migration at once.
      // Accept a concurrent winner only when a fresh schema read confirms the column.
      info = await db.prepare("PRAGMA table_info(tours)").all();
      columns = new Set((info.results || []).map(column => column.name));
      if (!columns.has(name)) {
        error.tourMediaMigrationStage = "add-" + name;
        throw error;
      }
    }
  }
  // Keep legacy tours in the same seven public sections used by the new website.
  const sectionCases = {
    "safaris": ["white","weshwash","sinai","threepools","quad","buggy","bluecanyon","wadinakb","serabit","mountcatherine","horse"],
    "sea-trips": ["blue","combo","rasmohammed","rasroad","tiran","morningyacht","sunsetboat","snorkel","whiteisland","rasnasrani","nabaq","hurghada","marsa","nuweiba","taba"],
    "diving-water": ["diving","freedive","sub","semisub","parasailing"],
    "stays": ["hotel"],
    "transfers": ["airport"],
    "egypt-jordan": ["petra","cairo","cairotrip","luxor","aswan","alex","fayoum","siwa","whitedesert","nilecruise","private"],
    "local-experiences": ["camel","bedouinnight","tawilat","lagunabbq","sharmcity","farsha","dahabcity","stcatherine"]
  };
  // Assign legacy tour rows once; after this seed, the admin's destination choices remain authoritative.
  await ensureSiteSettings(db);
  const destinationSeed = await db.prepare("SELECT setting_key FROM site_settings WHERE setting_key='tour_destination_seed_v1'").first();
  if (!destinationSeed) {
    const destinationCases = {
      cairo: ["cairo","cairotrip","giza","pyramids","cairodaytrip"],
      sharm: ["sharmcity","sharm","farsha","rasmohammed","rasnasrani","tiran","nabaq","parasailing"],
      hurghada: ["hurghada","marsa","marsa-alam","orange-bay","giftun-island"],
      "st-catherine": ["sinai","mountcatherine","stcatherine","serabit","mount-sinai","mount-sinai-trip"],
      jordan: ["petra","wadi-rum","petra-wadi-rum"],
      "north-coast": ["alex","alexandria","north-coast","alamein","el-alamein","marassi"],
      jerusalem: ["jerusalem","jerusalemtrip","bethlehem"],
      lebanon: ["lebanon","beirut"]
    };
    for (const [destination, slugs] of Object.entries(destinationCases)) {
      const placeholders = slugs.map(() => "?").join(",");
      await db.prepare(`UPDATE tours SET destination=? WHERE slug IN (${placeholders})`).bind(destination, ...slugs).run();
    }
    await db.prepare("UPDATE tours SET destination='dahab' WHERE destination IS NULL OR destination=''").run();
    await db.prepare("INSERT OR IGNORE INTO site_settings (setting_key,setting_value) VALUES ('tour_destination_seed_v1','true')").run();
  }

  // Horse riding belongs in the safari category; correct rows previously assigned to local experiences.
  await db.prepare("UPDATE tours SET section='safaris' WHERE slug='horse' AND (section IS NULL OR section!='safaris')").run();
  for (const [section, slugs] of Object.entries(sectionCases)) {
    const placeholders = slugs.map(() => "?").join(",");
    // Reconcile every known legacy tour to its canonical section, including rows
    // that already have a stale but non-empty section from an earlier release.
    await db.prepare(`UPDATE tours SET section=? WHERE slug IN (${placeholders}) AND (section IS NULL OR section != ?)`).bind(section, ...slugs, section).run();
  }
}

async function ensureMediaAssets(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS media_assets (id TEXT PRIMARY KEY, content_type TEXT NOT NULL, data BLOB NOT NULL, size INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))").run();
}

async function ensureHomeGallery(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS home_gallery (id TEXT PRIMARY KEY, media_url TEXT NOT NULL, category TEXT NOT NULL CHECK(category IN ('review','memory')), created_at TEXT NOT NULL DEFAULT (datetime('now')), sort_order INTEGER NOT NULL DEFAULT 0)").run();
  const columns = await db.prepare("PRAGMA table_info(home_gallery)").all();
  if (!(columns.results || []).some(column => column.name === "sort_order")) {
    try {
      await db.prepare("ALTER TABLE home_gallery ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0").run();
    } catch (error) {
      const refreshed = await db.prepare("PRAGMA table_info(home_gallery)").all();
      if (!(refreshed.results || []).some(column => column.name === "sort_order")) throw error;
    }
  }
}
async function ensureSiteSettings(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS site_settings (setting_key TEXT PRIMARY KEY, setting_value TEXT NOT NULL, updated_at TEXT DEFAULT (datetime('now')))").run();
}
async function ensurePageContent(db) {
  let stage = "create-page-content";
  try {
  await db.prepare("CREATE TABLE IF NOT EXISTS page_content (page_key TEXT NOT NULL, language TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', intro TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published')), updated_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY(page_key,language))").run();
  // Older production databases were created by migration 0003, which restricted
  // language to EN/AR/RU. Rebuild that table once so all 14 supported locales can
  // be saved. D1 batch is transactional; all existing translation rows are copied.
  stage = "inspect-page-content-schema";
  const pageContentSchema = await db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='page_content'").first();
  stage = "rebuild-page-content-schema";
  if (/CHECK\s*\(\s*language\s+IN\s*\(/i.test(String(pageContentSchema?.sql || ""))) {
    await db.batch([
      db.prepare("DROP TABLE IF EXISTS page_content_rebuild"),
      db.prepare("CREATE TABLE page_content_rebuild (page_key TEXT NOT NULL, language TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', intro TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published')), updated_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (page_key,language))"),
      db.prepare("INSERT INTO page_content_rebuild (page_key,language,title,description,intro,body,status,updated_at) SELECT page_key,language,title,description,intro,body,status,updated_at FROM page_content"),
      db.prepare("DROP TABLE page_content"),
      db.prepare("ALTER TABLE page_content_rebuild RENAME TO page_content"),
      db.prepare("CREATE INDEX IF NOT EXISTS idx_page_content_status ON page_content(status, page_key, language)")
    ]);
  }
  stage = "check-v2-seed-marker";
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

  // Reviewed first content batch: complete Arabic and Russian guide articles.
  // Versioned independently so existing production databases receive this additive migration once.
  stage = "read-v3-seed-marker";
  const seededV3 = await db.prepare("SELECT setting_key FROM site_settings WHERE setting_key='page_content_seeded_v3'").first();
  // Reconcile published guide rows whose one-time seed marker exists but whose body is still empty.
  // This makes the migration self-healing while preserving any already non-empty published edits.
  const expectedGuideRows = [
    ["guide-blue-hole-abu-galum", "ar"],
    ["guide-blue-hole-abu-galum", "ru"],
    ["guide-mount-sinai-from-dahab", "ar"],
    ["guide-mount-sinai-from-dahab", "ru"],
    ["guide-sinai-canyon-safari", "ar"],
    ["guide-sinai-canyon-safari", "ru"]
  ];
  let incompleteGuideBodies = 0;
  for (const [pageKey, language] of expectedGuideRows) {
    stage = "check-guide-body-" + language;
    const guideRow = await db.prepare(
      "SELECT status, body FROM page_content WHERE page_key = ? AND language = ? LIMIT 1"
    ).bind(pageKey, language).first();
    if (!guideRow || guideRow.status !== "published" || !String(guideRow.body || "").trim()) {
      incompleteGuideBodies += 1;
    }
  }
  if (!seededV3 || incompleteGuideBodies > 0) {
    stage = "seed-reviewed-guide-translations";
    const guideTranslations = [
      ["guide-blue-hole-abu-galum","ar","رحلة البلو هول وأبو جالوم والبلو لاجون: دليل عملي من دهب","يوم على الساحل الشمالي لدهب يجمع بين البلو هول ومحمية أبو جالوم والبلو لاجون. تعرّف على طبيعة كل محطة، وإرشادات السنوركلينج، وما ينبغي تأكيده قبل الحجز.","يمتد الساحل شمال دهب من الجبال الوعرة إلى الشواطئ المحاطة بالشعاب المرجانية والإطلالات المفتوحة على خليج العقبة. تجمع الرحلة التي تشمل البلو هول ورأس أبو جالوم والبلو لاجون بين بيئات ساحلية مختلفة في يوم واحد. من المهم معرفة طبيعة كل محطة وترك مساحة للتغيير وفق حالة البحر وتعليمات المحميات.",
      "<h2>تعرّف على المحطات الثلاث</h2><h3>البلو هول</h3><p>البلو هول موقع شهير للغوص والسنوركلينج شمال دهب. لكنه ليس حمام سباحة عادياً؛ فحواف الشعاب وتغير الأعماق والتيارات وظروف الدخول إلى الماء تتطلب الحذر. ابقَ في حدود قدرتك على السباحة، واستخدم وسيلة طفو مناسبة عند الحاجة، واتبع إرشادات المرشد المحلي. مسارات الغوص التقني ليست جزءاً من الرحلة السياحية أو رحلة السنوركلينج المعتادة.</p><h3>رأس أبو جالوم</h3><p>أبو جالوم منطقة ساحلية محمية تلتقي فيها الجبال بالبحر. وتوضح معلومات جهاز شؤون البيئة المصري أن المنطقة تضم جبالاً مرتفعة وودياناً وكثباناً ساحلية وشاطئاً غنياً بالشعاب المرجانية، كما أنها موطن لنباتات وكائنات برية. لا تترك مخلفات، ولا تتلف العناصر الطبيعية، ولا تلمس الشعاب المرجانية أو تمشِ أو تجلس فوقها. راجع <a href=\"https://www.eeaa.gov.eg/Uploads/Topics/Files/20221213133959402.pdf\" target=\"_blank\" rel=\"noopener noreferrer\">دليل زوار محمية أبو جالوم</a> قبل الزيارة.</p><h3>البلو لاجون</h3><p>تشتهر البلو لاجون بمياهها الفيروزية الضحلة وأجوائها الساحلية الهادئة. ويتحدد الوقت المتاح هناك وفق مسار اليوم وإمكانية الوصول المحلية. تعامل معها كمحطة للاسترخاء، لا كنشاط له توقيت مضمون في كل الظروف.</p><h2>ماذا تتضمن الرحلة عادةً؟</h2><p>تعرض REMY TRAVELS برنامجاً جماعياً تقريبياً من 08:30 إلى 17:00 بسعر حالي قدره 35 دولاراً للفرد. يشمل العرض الانتقالات من دهب، ورسوم التذكرة أو دخول المنطقة المحمية المدرجة في البرنامج، والغداء، وقناع السنوركلينج، وسترة النجاة، ومرشداً محلياً. يتم تأكيد نقطة الالتقاء والتوافر والمسار النهائي لكل تاريخ. وقد تؤثر حالة البحر والرؤية وتعليمات الدخول في ترتيب المحطات والوقت المتاح بكل منها.</p><div class=\"callout\"><strong>مهم:</strong> لا تفترض أن عروض البلو هول وأبو جالوم لدى جميع الشركات تشمل وسائل النقل أو رسوم الدخول أو الوجبات أو المعدات نفسها. اطلب قائمة مكتوبة بالمشتملات الخاصة بتاريخك.</div><h2>إرشادات مهمة للسنوركلينج</h2><ul><li>كن صريحاً بشأن قدرتك على السباحة وأخبر المرشد قبل دخول الماء.</li><li>تأكد من ملاءمة القناع واستخدم وسيلة طفو عند الحاجة.</li><li>لا تقف على الشعاب المرجانية ولا تستخدمها للتشبث.</li><li>حافظ على مسافة مناسبة من الأسماك والكائنات البحرية، ولا تطعمها أو تطاردها.</li><li>لا تدخل الماء إذا كانت الظروف تتجاوز قدرتك أو مستوى راحتك.</li></ul><h2>ماذا تحضر معك؟</h2><ul><li>ملابس سباحة ومنشفة وملابس جافة للعودة.</li><li>واقي شمس ونظارة شمسية وقبعة.</li><li>حذاء مناسب للممرات الصخرية المؤدية إلى الشاطئ.</li><li>زجاجة مياه قابلة لإعادة الاستخدام وحافظة مقاومة للماء للأغراض الثمينة.</li><li>معدات السنوركلينج الشخصية إذا كنت تفضلها، مع التأكد من الفريق قبل الانطلاق.</li></ul><h2>أسئلة يُفضّل تأكيدها قبل الحجز</h2><ol><li>هل يشمل السعر الاستلام من مكان إقامتي في دهب؟</li><li>ما رسوم الدخول أو المحمية المشمولة في السعر؟</li><li>هل الغداء مشمول، وهل تتوفر خيارات نباتية؟</li><li>ما وسيلة الانتقال بين البلو هول وأبو جالوم والبلو لاجون؟</li><li>ما الخطة البديلة إذا تغيرت حالة البحر أو تعليمات الدخول؟</li></ol><h2>السياحة المسؤولة على ساحل البحر الأحمر</h2><p>أبو جالوم منطقة محمية وليست مجرد خلفية للتصوير. التزم بالمسار المتفق عليه، وخذ مخلفاتك معك، واترك الشعاب والصخور والنباتات والحياة البرية دون إزعاج. كما توفر وزارة البيئة <a href=\"https://parks.moenv.gov.eg/booking?governorate_id=1\" target=\"_blank\" rel=\"noopener noreferrer\">بوابة المناطق المحمية للزوار والحجز</a> لمراجعة المناطق وخيارات الزيارة والمعلومات المتاحة.</p><p>لا يُقاس اليوم الناجح بعدد المحطات التي تزورها بسرعة، بل بمدى توافق المسار وإرشادات السلامة والمشتملات مع ما تم الاتفاق عليه مسبقاً.</p><section class=\"cta\"><h2>هل ترغب في خوض التجربة مع فريق محلي؟</h2><p>أرسل إلينا تاريخ الرحلة وعدد الأشخاص ومكان الإقامة. سنتحقق من المسار والاستلام والمشتملات المتاحة قبل تأكيد الرحلة.</p><a href=\"https://wa.me/201554185751?text=Hello%20REMY%20TRAVELS%2C%20I%20read%20your%20Blue%20Hole%20%26%20Abu%20Galum%20guide%20and%20would%20like%20to%20ask%20about%20a%20trip.\">استفسر عن الرحلة</a></section>"],
      ["guide-blue-hole-abu-galum","ru","Голубая дыра, Абу-Галум и Голубая лагуна: практический путеводитель из Дахаба","Планирование поездки на северное побережье Дахаба: Голубая дыра, заповедник Абу-Галум и Голубая лагуна. Особенности остановок, сноркелинг и вопросы перед бронированием.","К северу от Дахаба городские улицы быстро сменяются суровыми горами, побережьем с коралловыми рифами и видами на залив Акаба. Поездка, объединяющая Голубую дыру, Рас-Абу-Галум и Голубую лагуну, знакомит с разными прибрежными ландшафтами за один день. Важно понимать особенности каждой остановки и учитывать состояние моря и правила заповедной территории.",
      "<h2>Три остановки маршрута</h2><h3>Голубая дыра</h3><p>Голубая дыра — известное место для дайвинга и сноркелинга к северу от Дахаба. Это не обычный бассейн: края рифа, перепады глубины, течения и условия входа в воду требуют осторожности. Оставайтесь в пределах своих навыков плавания, при необходимости используйте подходящее плавсредство и следуйте указаниям местного гида. Технические маршруты для дайвинга не входят в обычную экскурсионную программу или стандартный сноркелинг.</p><h3>Рас-Абу-Галум</h3><p>Абу-Галум — охраняемая прибрежная территория, где горы встречаются с морем. По данным Египетского агентства по охране окружающей среды, здесь есть высокие горы, долины, прибрежные дюны и побережье с коралловыми рифами. Заповедник также служит местом обитания растений и диких животных. Не оставляйте мусор, не повреждайте природные объекты и не трогайте кораллы, не наступайте на них и не садитесь на них. Перед поездкой ознакомьтесь с <a href=\"https://www.eeaa.gov.eg/Uploads/Topics/Files/20221213133959402.pdf\" target=\"_blank\" rel=\"noopener noreferrer\">памяткой для посетителей заповедника Абу-Галум</a>.</p><h3>Голубая лагуна</h3><p>Голубая лагуна известна мелководьем бирюзового цвета и спокойной атмосферой побережья. Продолжительность остановки зависит от маршрута дня и местных условий доступа. Воспринимайте это место как возможность отдохнуть, а не как активность с гарантированным расписанием при любых обстоятельствах.</p><h2>Что обычно входит в однодневную поездку?</h2><p>REMY TRAVELS предлагает групповую программу примерно с 08:30 до 17:00. Текущая цена — 35 долларов США с человека. В предложение входят трансфер из Дахаба, указанный билет или сбор за посещение охраняемой территории, обед, маска для сноркелинга, спасательный жилет и местный гид. Место встречи, наличие мест и окончательный маршрут подтверждаются для каждой даты. Состояние моря, видимость и правила доступа могут изменить порядок остановок и время пребывания на каждой из них.</p><div class=\"callout\"><strong>Важно:</strong> Не считайте, что у всех операторов в стоимость поездки к Голубой дыре и Абу-Галуму включены одинаковые транспорт, входные сборы, питание и оборудование. Запросите письменный список услуг для вашей даты.</div><h2>Правила безопасного сноркелинга</h2><ul><li>Оцените свои навыки плавания и сообщите гиду о своём уровне до входа в воду.</li><li>Проверьте посадку маски и при необходимости используйте средство плавучести.</li><li>Не наступайте на кораллы и не опирайтесь на них руками.</li><li>Соблюдайте дистанцию от рыб и морских животных; не кормите и не преследуйте их.</li><li>Не заходите в воду, если условия кажутся вам небезопасными.</li></ul><h2>Что взять с собой?</h2><ul><li>Купальник или плавки, полотенце и сухую одежду для обратной дороги.</li><li>Солнцезащитное средство, очки и головной убор.</li><li>Обувь, удобную для каменистого подхода к берегу.</li><li>Многоразовую бутылку для воды и водонепроницаемый чехол для ценных вещей.</li><li>Собственное снаряжение для сноркелинга, если предпочитаете его; заранее уточните это у команды.</li></ul><h2>Что уточнить до бронирования?</h2><ol><li>Включён ли трансфер от места проживания в Дахабе?</li><li>Какие входные сборы или сборы заповедника включены в цену?</li><li>Включён ли обед и есть ли вегетарианские варианты?</li><li>Как организован транспорт между Голубой дырой, Абу-Галумом и Голубой лагуной?</li><li>Что произойдёт, если изменятся состояние моря или правила доступа?</li></ol><h2>Ответственный туризм на побережье Красного моря</h2><p>Абу-Галум — охраняемая территория, а не просто фон для фотографий. Следуйте согласованному маршруту, забирайте мусор с собой и не тревожьте рифы, камни, растения и животных. Министерство окружающей среды Египта также предоставляет <a href=\"https://parks.moenv.gov.eg/booking?governorate_id=1\" target=\"_blank\" rel=\"noopener noreferrer\">портал охраняемых территорий для посетителей и бронирования</a>, где можно проверить доступные варианты посещения и актуальную информацию.</p><p>Хорошо организованный день определяется не количеством остановок, которые удалось быстро посетить, а тем, насколько маршрут, правила безопасности и включённые услуги соответствуют предварительной договорённости.</p><section class=\"cta\"><h2>Хотите отправиться в поездку с местной командой?</h2><p>Сообщите нам дату, количество участников и место проживания. Перед подтверждением мы проверим маршрут, трансфер и доступные услуги.</p><a href=\"https://wa.me/201554185751?text=Hello%20REMY%20TRAVELS%2C%20I%20read%20your%20Blue%20Hole%20%26%20Abu%20Galum%20guide%20and%20would%20like%20to%20ask%20about%20a%20trip.\">Задать вопрос о поездке</a></section>"],
      ["guide-mount-sinai-from-dahab","ar","دليل صعود جبل موسى من دهب: التخطيط للرحلة الليلية","استعد لرحلة جبل موسى الليلية من دهب: المواعيد والمجهود البدني والملابس والمرشد وزيارة منطقة سانت كاترين.","يُعد جبل موسى من أبرز التجارب الجبلية في جنوب سيناء. تنطلق الرحلة من دهب في وقت متأخر من المساء إلى منطقة جبال سانت كاترين. ويتم الصعود في الظلام مع فترات راحة مخططة ومرشد بدوي محلي. هذه تجربة خارجية تتطلب مجهوداً بدنياً، وليست نزهة مسائية سهلة؛ لذلك فإن الاستعداد أهم من تجهيز الكاميرا.",
      "<h2>ما منطقة سانت كاترين؟</h2><p>أُدرجت منطقة سانت كاترين على قائمة التراث العالمي لليونسكو لما لها من أهمية دينية وثقافية وطبيعية. وتشير اليونسكو إلى الدير الواقع عند سفح جبل حوريب وإلى أهمية المنطقة للديانات المسيحية والإسلامية واليهودية. وتضم المنطقة أيضاً جبالاً شاهقة وموائل طبيعية محمية. يمكنك قراءة <a href=\"https://whc.unesco.org/en/list/954/\" target=\"_blank\" rel=\"noopener noreferrer\">الملف التعريفي لليونسكو عن موقع التراث العالمي</a>.</p><h2>البرنامج المعتاد من دهب</h2><p>برنامج REMY TRAVELS الجماعي الحالي تقريبي من الساعة 22:00 حتى 11:30 من اليوم التالي. ويشمل الانتقالات من دهب، ومرشداً بدوياً يتحدث الإنجليزية، وخمس فترات راحة مخططة وثلاث محطات لدورات المياه. وقد تتغير سرعة الصعود وموعد الوصول إلى القمة والعودة حسب الطقس وإمكانية الدخول وظروف المجموعة.</p><ol><li><strong>آخر المساء:</strong> مغادرة دهب في موعد الاستلام المؤكد والتوجه إلى منطقة الجبل.</li><li><strong>أثناء الليل:</strong> بدء الصعود مع المرشد والتوقف للراحة وفق الخطة.</li><li><strong>الصباح الباكر:</strong> الوصول إلى منطقة القمة إذا سمحت الظروف وإمكانية الدخول. وتعتمد رؤية الشروق على الطقس ووضوح الرؤية.</li><li><strong>الصباح:</strong> استكمال زيارة منطقة سانت كاترين وفق البرنامج ومواعيد فتح المواقع وإمكانية الدخول.</li><li><strong>آخر الصباح:</strong> العودة إلى دهب، عادةً قرابة 11:30.</li></ol><h2>ما مدى صعوبة الصعود؟</h2><p>يتضمن الصعود مجهوداً متواصلاً إلى أعلى، ودرجات غير منتظمة ومقاطع صخرية. وتؤثر اللياقة البدنية والحذاء ودرجة الحرارة في مدى سهولة الرحلة. إذا كانت لديك حالة صحية أو صعوبة في الحركة أو شك بشأن قدرتك على المشي صعوداً لفترة طويلة، فناقش مدى ملاءمة الرحلة مع مختص مناسب وأخبر الشركة قبل الحجز. وجود فترات راحة لا يعني أن الصعود مناسب للجميع.</p><h2>ماذا ترتدي وماذا تحمل؟</h2><ul><li>حذاء مشي متين بنعل جيد وثبات مناسب.</li><li>ملابس دافئة متعددة الطبقات، مع طبقة خارجية مقاومة للرياح؛ فالطقس في الجبل قد يكون أبرد بكثير من دهب.</li><li>مصباح رأس أو كشاف مع بطارية احتياطية.</li><li>مياه ووجبات خفيفة للمشي الليلي.</li><li>الأدوية الشخصية وحقيبة ظهر صغيرة.</li><li>نقود للمشتريات الشخصية أو الرسوم التي لا يشملها تأكيد الحجز.</li></ul><h2>الدخول إلى مواقع سانت كاترين: ما الذي لا ينبغي افتراضه؟</h2><p>صعود جبل موسى وزيارة منطقة سانت كاترين ليسا ضماناً لدخول كل المواقع التراثية. فقد تتغير مواعيد العمل والتعليمات الأمنية والمناسبات الدينية وترتيبات الدخول المحلية. لا تعتبر زيارة الدير نفسه مشمولة إلا إذا تم تأكيدها كتابةً لتاريخ رحلتك. ارتدِ ملابس مناسبة واحترم تعليمات العاملين بالموقع.</p><div class=\"callout\"><strong>العرض الجماعي الحالي:</strong> 40 يورو للفرد، من نحو 22:00 حتى 11:30. تأكد مما يشمله السعر وما لا يشمله: الوجبات والمشروبات والملابس الدافئة ومعدات المشي الشخصية ورسوم الدخول غير مشمولة إلا إذا نص تأكيدك الكتابي على ذلك.</div><h2>أسئلة يجب تأكيدها قبل الحجز</h2><ol><li>ما نقطة الاستلام وموعد المغادرة المحددان في دهب؟</li><li>ما ترتيبات المرشد وفترات الراحة المشمولة؟</li><li>هل زيارة موقع سانت كاترين متاحة في تاريخ رحلتي؟</li><li>هل تشمل الرحلة أي رسوم دخول أو وجبات، أم يجب تخصيص ميزانية منفصلة؟</li><li>ما الخطة إذا تغير الطقس أو تعذّر الدخول؟</li></ol><p>يساعدك التخطيط الجيد على الاستمتاع بالتجربة: استعد لليلة باردة، وقدّر المجهود البدني المطلوب، واترك توقعاتك مرنة فيما يتعلق بالقمة وزيارة المواقع التراثية.</p><section class=\"cta\"><h2>هل ترغب في خوض التجربة مع فريق محلي؟</h2><p>أرسل إلينا تاريخ الرحلة وعدد الأشخاص ومكان الإقامة. سنتحقق من الاستلام والبرنامج وإمكانية زيارة المواقع قبل تأكيد الحجز.</p><a href=\"https://wa.me/201554185751?text=Hello%20REMY%20TRAVELS%2C%20I%20read%20your%20Mount%20Sinai%20from%20Dahab%20guide%20and%20would%20like%20to%20ask%20about%20a%20trip.\">استفسر عن الرحلة</a></section>"],
      ["guide-mount-sinai-from-dahab","ru","Гора Синай из Дахаба: путеводитель по ночному восхождению","Подготовьтесь к ночной поездке из Дахаба на гору Синай: расписание, физическая нагрузка, одежда, гид и посещение района Святой Екатерины.","Гора Синай — одно из самых известных горных впечатлений Южного Синая. Из Дахаба поездка начинается поздно вечером и продолжается вглубь полуострова, в район гор Святой Екатерины. Подъём проходит в темноте, с запланированными остановками для отдыха и местным бедуинским гидом. Это активный поход, а не лёгкая вечерняя прогулка, поэтому подготовка важнее фотоаппарата.",
      "<h2>Что представляет собой район Святой Екатерины?</h2><p>Район Святой Екатерины включён в Список всемирного наследия ЮНЕСКО благодаря религиозному, культурному и природному значению. ЮНЕСКО отмечает монастырь у подножия горы Хорив и важность этой территории для христианства, ислама и иудаизма. Здесь также находятся высокие горы и охраняемые природные места обитания. Подробнее — в <a href=\"https://whc.unesco.org/en/list/954/\" target=\"_blank\" rel=\"noopener noreferrer\">профиле объекта всемирного наследия ЮНЕСКО</a>.</p><h2>Типичное расписание из Дахаба</h2><p>Текущая групповая программа REMY TRAVELS рассчитана примерно с 22:00 до 11:30 следующего дня. В неё входят трансфер из Дахаба, англоговорящий бедуинский гид, пять запланированных остановок для отдыха и три остановки у туалетов. Темп подъёма, время на вершине и возвращение могут меняться в зависимости от погоды, доступа и условий группы.</p><ol><li><strong>Поздний вечер:</strong> выезд из Дахаба в подтверждённое время и дорога к горному району.</li><li><strong>Ночь:</strong> начало подъёма с гидом и запланированные перерывы.</li><li><strong>Раннее утро:</strong> прибытие в район вершины, если позволяют условия и правила доступа. Вид на рассвет зависит от погоды и видимости.</li><li><strong>Утро:</strong> продолжение посещения района Святой Екатерины с учётом часов работы и доступа к объектам.</li><li><strong>Позднее утро:</strong> возвращение в Дахаб, обычно около 11:30.</li></ol><h2>Насколько сложен подъём?</h2><p>Подъём требует продолжительного движения вверх, включает неровные ступени и каменистые участки. На сложность влияют физическая подготовка, обувь и температура. Если у вас есть проблемы со здоровьем, ограничения подвижности или сомнения насчёт длительного подъёма, обсудите пригодность маршрута с соответствующим специалистом и заранее сообщите оператору. Наличие остановок для отдыха не означает, что маршрут подходит каждому.</p><h2>Одежда и необходимые вещи</h2><ul><li>Прочные походные ботинки или обувь с хорошим сцеплением и поддержкой.</li><li>Тёплая многослойная одежда и ветроустойчивый верхний слой: в горах может быть значительно холоднее, чем в Дахабе.</li><li>Налобный фонарь или фонарик с запасной батареей.</li><li>Вода и лёгкие перекусы для ночного похода.</li><li>Личные лекарства и небольшой рюкзак.</li><li>Наличные на личные покупки и сборы, не включённые в подтверждение бронирования.</li></ul><h2>Доступ к объектам Святой Екатерины: чего не следует предполагать</h2><p>Восхождение на гору Синай и посещение района Святой Екатерины не гарантируют вход во все исторические объекты. Часы работы, требования безопасности, религиозные мероприятия и местные правила доступа могут меняться. Считайте посещение самого монастыря включённым только в том случае, если оно письменно подтверждено для вашей даты. Одевайтесь уважительно и соблюдайте указания сотрудников.</p><div class=\"callout\"><strong>Текущее групповое предложение:</strong> 40 евро с человека, примерно с 22:00 до 11:30. Уточните, что входит в стоимость: питание, напитки, тёплая одежда, личное походное снаряжение и входные сборы не включены, если в письменном подтверждении не указано иное.</div><h2>Что уточнить до бронирования?</h2><ol><li>Каковы точное место встречи и время отправления в Дахабе?</li><li>Какие услуги гида и остановки для отдыха включены?</li><li>Работает ли объект посещения в районе Святой Екатерины в выбранную дату?</li><li>Включены ли входные сборы или питание, либо их нужно оплатить отдельно?</li><li>Каков план на случай изменения погоды или ограничений доступа?</li></ol><p>Хорошая подготовка сделает поездку комфортнее: возьмите вещи для холодной ночи, учитывайте физическую нагрузку и сохраняйте гибкость ожиданий относительно вершины и посещения исторических объектов.</p><section class=\"cta\"><h2>Хотите отправиться в поездку с местной командой?</h2><p>Сообщите нам дату, количество участников и место проживания. Перед подтверждением мы проверим трансфер, программу и возможность посещения объектов.</p><a href=\"https://wa.me/201554185751?text=Hello%20REMY%20TRAVELS%2C%20I%20read%20your%20Mount%20Sinai%20from%20Dahab%20guide%20and%20would%20like%20to%20ask%20about%20a%20trip.\">Задать вопрос о поездке</a></section>"],
      ["guide-sinai-canyon-safari","ar","رحلات أودية سيناء من دهب: كيف تختار المسار المناسب؟","قارن بين رحلات أودية جنوب سيناء من دهب، وتعرّف على المشي في الوادي الأبيض والملون والتوقف في واحة عين خضرة قبل الحجز.","تتنوع الجبال الواقعة داخل سيناء بعيداً عن دهب بين ممرات الحجر الرملي والوديان الواسعة والمسارات الصخرية والواحات الصغيرة. وتختلف التجربة حسب الطريق المختار. عند مقارنة رحلات السفاري، لا تكتفِ باسم الرحلة؛ بل اسأل عن الوادي الذي ستزوره فعلياً ومدة المشي والغداء ومدة اليوم.",
      "<h2>الوادي الأبيض والوادي الملون: مساران مختلفان</h2><p>يشتهر مسار الوادي الأبيض بممرات الحجر الرملي الفاتح والمقاطع الضيقة التي تجعل الزائر قريباً من الصخور. أما مسارات الوادي الملون فتتميز بطبقات الحجر الرملي وألوانه وتكويناته المتعرجة. ويتوقف مسار المشي الدقيق ونقطة الدخول على البرنامج المؤكد؛ فاسم الرحلة وحده لا يكفي لمعرفة الوادي الذي ستتم زيارته.</p><h2>لماذا تتضمن الرحلة واحة عين خضرة؟</h2><p>تمنح محطة الواحة فرصة للراحة وتناول الطعام وشرب الشاي البدوي بعد القيادة والمشي. وفي مسار REMY TRAVELS الأساسي، تُعد عين خضرة محطة الغداء بين زيارات الأودية. أما الصخرة الفطرية فهي توقف قصير للتصوير، وليست رحلة مشي طويلة.</p><h2>المسار الأساسي لدى REMY TRAVELS</h2><p>السعر الجماعي الحالي 45 يورو للفرد، والبرنامج التقريبي من 08:00 إلى 14:30. الترتيب المخطط هو الوادي الأبيض، ثم واحة عين خضرة، ثم الصخرة الفطرية، ثم الوادي الملون. يشمل المسار الانتقالات ذهاباً وعودة من دهب، وتصريح المنطقة المحمية، ومرشداً محلياً يتحدث الإنجليزية، والغداء في عين خضرة، والشاي البدوي وزجاجة مياه.</p><ul><li><strong>الوادي الأبيض:</strong> نحو ساعة ونصف من المشي.</li><li><strong>عين خضرة:</strong> غداء واستراحة بين أشجار النخيل.</li><li><strong>الصخرة الفطرية:</strong> نحو 15 دقيقة للتصوير.</li><li><strong>الوادي الملون:</strong> نحو 45 دقيقة من المشي.</li></ul><h2>ما مدى صعوبة سفاري الأودية؟</h2><p>توقع أرضاً صحراوية غير مستوية وحصى سائبة وشمساً مباشرة ومقاطع ضيقة في بعض الأماكن. الحذاء المغلق ذو النعل الجيد أنسب من الصنادل المفتوحة. وقد لا يناسب المسار من لا يستطيع المشي براحة على أرض صخرية أو المرور في ممرات ضيقة. إذا كانت لديك احتياجات تتعلق بالحركة، اطلب تقييماً للمسار المحدد قبل التأكيد.</p><h2>ماذا تحضر معك؟</h2><ul><li>حذاء مغلق للمشي بنعل مانع للانزلاق.</li><li>قبعة ونظارة شمسية ووسيلة حماية من الشمس.</li><li>حقيبة صغيرة للأغراض الشخصية والأدوية.</li><li>كاميرا أو هاتف مع حمايته من الغبار.</li><li>ملابس خفيفة مناسبة للموسم وموعد الانطلاق.</li></ul><h2>السياحة الصحراوية المسؤولة</h2><p>ابقَ مع المرشد، ولا تتسلق التكوينات الهشة من أجل الصور، ولا تجمع الأحجار أو النباتات، وخذ جميع المخلفات معك. يمكن أن تترك حركة الزوار والمركبات آثاراً واضحة في البيئة الصحراوية. ومن مسؤولية الشركة الجيدة شرح المسار وقواعد الدخول قبل الانطلاق.</p><h2>قارن تفاصيل المسار قبل الدفع</h2><p>اطلب تأكيد أسماء الأودية التي ستزورها فعلياً ومدة المشي المتوقعة ومكان الغداء ورسوم المنطقة المحمية ووسيلة الانتقال ونقطة الاستلام. واسأل أيضاً عما إذا كانت الرحلة جماعية أم بسيارة خاصة؛ فهذه التفاصيل قد تختلف بين العروض حتى لو تشابه الاسم.</p><div class=\"callout\"><strong>رحلة جماعية أم خاصة؟</strong> سعر 45 يورو المنشور يخص التجربة الجماعية الموضحة. ويتم تسعير الرحلات الخاصة بصورة منفصلة وفق التاريخ ومكان الاستلام وعدد الأشخاص.</div><p>أفضل رحلة أودية هي التي تناسب وقتك وقدرتك على المشي وتوقعاتك، مع توضيح البرنامج والمشتملات كتابةً قبل يوم الرحلة.</p><p class=\"source-note\">للمعلومات الرسمية عن المحميات الطبيعية في مصر وجنوب سيناء، راجع <a href=\"https://www.eeaa.gov.eg/Topics/85/36/65/Details\" target=\"_blank\" rel=\"noopener noreferrer\">دليل المحميات الطبيعية بجهاز شؤون البيئة المصري</a>.</p><section class=\"cta\"><h2>هل ترغب في خوض التجربة مع فريق محلي؟</h2><p>أرسل إلينا تاريخ الرحلة وعدد الأشخاص ومكان الإقامة. سنتحقق من المسار والاستلام والمشتملات قبل تأكيد الرحلة.</p><a href=\"https://wa.me/201554185751?text=Hello%20REMY%20TRAVELS%2C%20I%20read%20your%20Sinai%20Canyon%20Safaris%20guide%20and%20would%20like%20to%20ask%20about%20a%20trip.\">استفسر عن الرحلة</a></section>"],
      ["guide-sinai-canyon-safari","ru","Каньонные сафари Синая из Дахаба: как выбрать маршрут","Сравните поездки по каньонам Южного Синая из Дахаба. Узнайте о прогулках по Белому и Цветному каньонам и остановке в оазисе Айн-Худра перед бронированием.","Горы в глубине Синая отличаются друг от друга: здесь есть узкие проходы в песчанике, широкие долины, каменистые дороги и небольшие оазисы. Впечатления зависят от выбранного маршрута. Сравнивая сафари, смотрите не только на название: уточните, какой именно каньон посещается, сколько длится пешая часть, где проходит обед и сколько занимает весь день.",
      "<h2>Белый и Цветной каньоны — разные маршруты</h2><p>Белый каньон известен светлыми проходами в песчанике и узкими участками, где скалы находятся совсем рядом. Маршруты Цветного каньона отличаются слоями песчаника, оттенками и извилистыми скальными формами. Точный пешеходный маршрут и место входа зависят от подтверждённой программы: одно лишь название экскурсии не гарантирует посещение конкретного каньона.</p><h2>Зачем включать оазис Айн-Худра?</h2><p>Остановка в оазисе позволяет отдохнуть, поесть и выпить бедуинский чай после дороги и прогулок. В основном маршруте REMY TRAVELS Айн-Худра служит местом обеда между посещениями каньонов. Скала-гриб предусмотрена как короткая фотостановка, а не длительный поход.</p><h2>Основной маршрут REMY TRAVELS</h2><p>Текущая групповая цена — 45 евро с человека, примерное время поездки — с 08:00 до 14:30. Планируемая последовательность: Белый каньон, оазис Айн-Худра, Скала-гриб и Цветной каньон. В стоимость входят трансфер из Дахаба и обратно, разрешение на посещение охраняемой территории, англоговорящий местный гид, обед в Айн-Худре, бедуинский чай и бутылка воды.</p><ul><li><strong>Белый каньон:</strong> около 1,5 часа пешком.</li><li><strong>Айн-Худра:</strong> обед и отдых среди пальм.</li><li><strong>Скала-гриб:</strong> около 15 минут на фотографии.</li><li><strong>Цветной каньон:</strong> около 45 минут пешком.</li></ul><h2>Насколько сложен поход по каньонам?</h2><p>Будьте готовы к неровной пустынной поверхности, рыхлым камням, открытому солнцу и узким проходам на отдельных участках. Закрытая обувь с хорошим сцеплением предпочтительнее открытых сандалий. Маршрут может не подойти тем, кому трудно ходить по каменистой местности или проходить через узкие места. Если у вас есть ограничения подвижности, заранее запросите оценку именно этого маршрута.</p><h2>Что взять с собой?</h2><ul><li>Закрытую обувь для ходьбы с нескользящей подошвой.</li><li>Головной убор, солнцезащитные очки и защиту от солнца.</li><li>Небольшую сумку для личных вещей и лекарств.</li><li>Камеру или телефон с защитой от пыли.</li><li>Лёгкую одежду с учётом сезона и времени отправления.</li></ul><h2>Ответственное путешествие по пустыне</h2><p>Не отходите от гида, не забирайтесь на хрупкие скальные образования ради фотографий, не собирайте камни и растения и забирайте весь мусор с собой. Неосторожное движение людей и автомобилей оставляет заметные следы в пустынном ландшафте. Ответственный оператор должен объяснить маршрут и правила доступа до отправления.</p><h2>Сравните маршрут до оплаты</h2><p>Попросите подтвердить названия каньонов, которые вы действительно посетите, предполагаемое время пешей части, место обеда, сборы за охраняемую территорию, транспорт и место встречи. Также уточните, будет ли поездка групповой или на частном автомобиле. Эти детали могут отличаться даже у предложений с похожими названиями.</p><div class=\"callout\"><strong>Групповая или индивидуальная поездка?</strong> Опубликованная цена 45 евро относится к описанной групповой программе. Стоимость индивидуального выезда рассчитывается отдельно с учётом даты, места встречи и количества участников.</div><p>Лучшая поездка по каньонам — та, которая соответствует вашему времени, физическим возможностям и ожиданиям, а маршрут и услуги подтверждены письменно до дня выезда.</p><p class=\"source-note\">Официальную информацию о природных заповедниках Египта и Южного Синая можно найти в <a href=\"https://www.eeaa.gov.eg/Topics/85/36/65/Details\" target=\"_blank\" rel=\"noopener noreferrer\">справочнике природных заповедников Египетского агентства по охране окружающей среды</a>.</p><section class=\"cta\"><h2>Хотите отправиться в поездку с местной командой?</h2><p>Сообщите нам дату, количество участников и место проживания. Перед подтверждением мы проверим маршрут, трансфер и включённые услуги.</p><a href=\"https://wa.me/201554185751?text=Hello%20REMY%20TRAVELS%2C%20I%20read%20your%20Sinai%20Canyon%20Safaris%20guide%20and%20would%20like%20to%20ask%20about%20a%20trip.\">Задать вопрос о поездке</a></section>"]
    ];
    stage = "write-reviewed-guide-translations";
    for (const [pageKey, language, title, description, intro, pageBody] of guideTranslations) {
      await db.prepare("INSERT INTO page_content (page_key,language,title,description,intro,body,status) VALUES (?,?,?,?,?,?,'published') ON CONFLICT(page_key,language) DO UPDATE SET title=excluded.title,description=excluded.description,intro=excluded.intro,body=excluded.body,status='published',updated_at=datetime('now') WHERE page_content.status!='published' OR trim(page_content.body)=''")
        .bind(pageKey, language, title, description, intro, pageBody).run();
    }
    await db.prepare("INSERT OR IGNORE INTO site_settings (setting_key,setting_value,updated_at) VALUES (?,?,datetime('now'))").bind("page_content_seeded_v3", JSON.stringify("1")).run();
  }
  } catch (error) {
    const wrapped = new Error(error?.message || String(error));
    wrapped.name = error?.name || "Error";
    wrapped.cmsStage = stage;
    throw wrapped;
  }
}
async function prepareCmsStorage(db, includePages = false) {
  let stage = "ensure-site-settings";
  try {
    await ensureSiteSettings(db);
    if (includePages) {
      stage = "ensure-page-content";
      await ensurePageContent(db);
    }
    return null;
  } catch (error) {
    const diagnosticStage = error?.cmsStage || stage;
    const errorName = String(error?.name || "Error").slice(0, 80);
    const errorMessage = String(error?.message || "unknown initialization error").slice(0, 240);
    const diagnosticCode = /no such table/i.test(errorMessage) ? "SQLITE_NO_SUCH_TABLE"
      : /no such column/i.test(errorMessage) ? "SQLITE_NO_SUCH_COLUMN"
      : /syntax error|incomplete input/i.test(errorMessage) ? "SQLITE_SYNTAX"
      : /constraint failed|constraint/i.test(errorMessage) ? "SQLITE_CONSTRAINT"
      : /database is locked|busy/i.test(errorMessage) ? "SQLITE_BUSY"
      : "CMS_STORAGE_ERROR";
    console.error("REMY CMS storage initialization failed", JSON.stringify({ stage: diagnosticStage, code: diagnosticCode, name: errorName, message: errorMessage }));
    // Expose only a fixed diagnostic category; never return raw database errors to visitors.
    return json({ error: "Could not prepare website content storage.", diagnosticStage, diagnosticCode }, 503, { "Cache-Control": "no-store" });
  }
}

function validPageKey(value) {
  return ["home","guides","guide-blue-hole-abu-galum","guide-mount-sinai-from-dahab","guide-sinai-canyon-safari"].includes(value) || /^tour-[a-z0-9-]{1,80}$/.test(value);
}
function validLanguage(value) { return ["en","ar","ru","pl","fr","es","de"].includes(value); }

async function loadEurEgpRate(env) {
  if (env.CURRENCY_API_KEY) {
    try {
      const response = await fetch("https://api.currencyapi.com/v3/latest?base_currency=EUR&currencies=EGP", {
        headers: { apikey: String(env.CURRENCY_API_KEY) },
        cf: { cacheTtl: 300, cacheEverything: true }
      });
      if (response.ok) {
        const payload = await response.json();
        const rate = Number(payload?.data?.EGP?.value);
        const updatedAt = payload?.meta?.last_updated_at;
        if (Number.isFinite(rate) && rate > 0 && updatedAt) {
          return { rate, updatedAt, source: "CurrencyAPI", sourceUrl: "https://currencyapi.com/", updateMode: "Provider subscription interval" };
        }
      }
    } catch (error) {
      console.warn("REMY live FX provider unavailable; using daily reference data", error?.message || "fetch failed");
    }
  }
  const response = await fetch("https://api.frankfurter.dev/v2/rate/eur/egp", {
    cf: { cacheTtl: 3600, cacheEverything: true }
  });
  if (!response.ok) throw new Error("Exchange-rate reference is temporarily unavailable.");
  const payload = await response.json();
  const rate = Number(payload?.rate);
  if (!Number.isFinite(rate) || rate <= 0 || !payload?.date) throw new Error("Exchange-rate response was invalid.");
  return { rate, updatedAt: payload.date, source: "Frankfurter (daily reference)", sourceUrl: "https://frankfurter.dev/", updateMode: "Daily reference rate" };
}

function normalizePublicTourPrice(tour) {
  const price = String(tour?.price || "").trim();
  if (!price || /€/.test(price)) return price || "Price on request";
  const legacy = { blue: { "$35": "€32" }, combo: { "$60": "€55" } };
  return legacy[String(tour?.slug || "").toLowerCase()]?.[price] || "Price on request";
}

export async function onRequest({ request, env }) {
  const mediaBucket = env.FEATURED_MEDIA || env.MEDIA;
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });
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
  if (path === "exchange-rate" && method === "GET") {
    try {
      const fx = await loadEurEgpRate(env);
      return json({ base: "EUR", quote: "EGP", rate: fx.rate, updatedAt: fx.updatedAt, source: fx.source, sourceUrl: fx.sourceUrl, updateMode: fx.updateMode }, 200, { "Cache-Control": "public, max-age=300, stale-while-revalidate=3600" });
    } catch {
      return json({ error: "Exchange-rate data is temporarily unavailable." }, 503, { "Cache-Control": "no-store" });
    }
  }

  // Stream homepage and tour media directly from the configured R2 bucket.
  // This route intentionally runs before the D1 guard: media delivery must not
  // depend on database availability.
  const mediaMatch = path.match(/^media\/(?!imagekit-auth(?:\/|$)|d1(?:\/|$)|inventory(?:\/|$))(.+)$/);
  if (mediaMatch && (method === "GET" || method === "HEAD")) {
    if (!mediaBucket) return json({ error: "Media storage is not configured. Connect the FEATURED_MEDIA R2 binding." }, 503, { "Cache-Control": "no-store" });
    let key;
    try {
      key = mediaMatch[1].split("/").map(segment => decodeURIComponent(segment)).join("/");
    } catch {
      return json({ error: "Invalid media path." }, 400, { "Cache-Control": "no-store" });
    }
    if (!key || key.startsWith("/") || key.includes("\\") || key.split("/").some(part => !part || part === "." || part === "..")) {
      return json({ error: "Invalid media path." }, 400, { "Cache-Control": "no-store" });
    }
    const rangeHeader = request.headers.get("Range");
    let parsedRange = null;
    let object;
    try {
      if (rangeHeader) {
        const head = await mediaBucket.head(key);
        if (!head) return json({ error: "Media not found." }, 404, { "Cache-Control": "no-store" });
        parsedRange = parseMediaByteRange(rangeHeader, head.size);
        if (!parsedRange) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${head.size}`, "Accept-Ranges": "bytes" } });
        object = await mediaBucket.get(key, { range: { offset: parsedRange.offset, length: parsedRange.length } });
      } else {
        object = await mediaBucket.get(key);
      }
    } catch (error) {
      console.error("REMY media read failed:", error?.name || "Error");
      return json({ error: "Media could not be loaded." }, 502, { "Cache-Control": "no-store" });
    }
    if (!object) return json({ error: "Media not found." }, 404, { "Cache-Control": "no-store" });
    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set("Accept-Ranges", "bytes");
    if (!headers.has("Cache-Control")) headers.set("Cache-Control", "public, max-age=86400");
    headers.set("X-Content-Type-Options", "nosniff");
    if (object.httpEtag) headers.set("ETag", object.httpEtag);
    const partial = Boolean(rangeHeader);
    if (partial) {
      // Use the validated request range and original object size from R2 HEAD.
      // R2 range responses may expose only the selected body length.
      headers.set("Content-Range", `bytes ${parsedRange.offset}-${parsedRange.end}/${parsedRange.size}`);
      headers.set("Content-Length", String(parsedRange.length));
    } else {
      headers.set("Content-Length", String(object.size));
    }
    return new Response(method === "HEAD" ? null : object.body, { status: partial ? 206 : 200, headers });
  }

  if (!env.DB) return json({ error: "Database is not connected yet. Configure the D1 binding named DB." }, 503);

  // Health is deliberately independent from content migrations so an initialization
  // failure can be diagnosed without masking the D1 connection status.
  if (path === "health" && method === "GET") {
    let databaseReachable = false;
    try {
      const ping = await env.DB.prepare("SELECT 1 AS ok").first();
      databaseReachable = Number(ping?.ok) === 1;
    } catch (error) {
      console.error("REMY health D1 ping failed:", error?.name || "Error", error?.message || "unknown database error");
    }
    return json({
      ok: databaseReachable,
      service: "REMY TRAVELS booking API",
      databaseConfigured: Boolean(env.DB),
      databaseReachable,
      adminPasswordConfigured: Boolean(env.ADMIN_PASSWORD),
      sessionSecretConfigured: Boolean(env.SESSION_SECRET),
      mediaStorageConfigured: Boolean(mediaBucket) || Boolean(env.DB),
      d1MediaConfigured: Boolean(env.DB),
      cloudflareR2Configured: Boolean(mediaBucket),
      imagekitConfigured: Boolean(String(env.IMAGEKIT_PUBLIC_KEY || "").trim() && String(env.IMAGEKIT_PRIVATE_KEY || "").trim()),
      imagekitPublicKeyConfigured: Boolean(String(env.IMAGEKIT_PUBLIC_KEY || "").trim()),
      imagekitPrivateKeyConfigured: Boolean(String(env.IMAGEKIT_PRIVATE_KEY || "").trim()),
      cloudinaryConfigured: Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET),
      workersAiConfigured: Boolean(env.AI)
    }, databaseReachable ? 200 : 503, { "Cache-Control": "no-store" });
  }



  // Additive migration for existing booking records.
  if (path === "bookings" || path.startsWith("bookings/")) {
    try { await ensureBookingNationalityColumn(env.DB); }
    catch { return json({ error: "Booking database upgrade failed. Please check the D1 bookings table." }, 503); }
  }

  // Upgrade older D1 databases automatically before using the media columns.
  if (path === "tours" || path.startsWith("tours/")) {
    try { await ensureTourMediaColumns(env.DB); }
    catch (error) {
      console.error("Tour media D1 schema upgrade failed", {
        stage: error?.tourMediaMigrationStage || "inspect-tours-schema",
        message: String(error?.message || error).slice(0, 500)
      });
      return json({ error: "Tour media database setup failed. Please check the D1 tours table." }, 503);
    }
  }

  // Public active catalogue for the seven website sections. Keep admin-only fields private.
  if (path === "tours/public" && method === "GET") {
    const section = String(new URL(request.url).searchParams.get("section") || "").trim();
    const allowedSections = new Set(["safaris","sea-trips","diving-water","stays","transfers","egypt-jordan","local-experiences"]);
    if (section && !allowedSections.has(section)) return json({ error: "Unknown website section." }, 400);
    const query = section
      ? env.DB.prepare("SELECT id,slug,name,description,price,duration,category,section,destination,active,sort_order,image_urls,video_url,video_enabled FROM tours WHERE active=1 AND section=? ORDER BY destination,sort_order,name").bind(section)
      : env.DB.prepare("SELECT id,slug,name,description,price,duration,category,section,destination,active,sort_order,image_urls,video_url,video_enabled FROM tours WHERE active=1 ORDER BY destination,section,sort_order,name");
    const rows = await query.all();
    return json({ tours: (rows.results || []).map(t => ({ ...t, price: normalizePublicTourPrice(t) })) }, 200, { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" });
  }

  // Unified public tracking. High-entropy references act as unguessable lookup keys.
  // Never return customer identity, contact information, nationality, or raw request details.
  if (path === "booking-track" && method === "GET") {
    if (!(await allowRequest(env.DB, request, "booking-track", 5))) {
      return json({ error: "Too many lookup attempts. Please wait one minute and try again." }, 429, { "Retry-After": "60", "Cache-Control": "no-store" });
    }
    const reference = String(new URL(request.url).searchParams.get("reference") || "").trim().toUpperCase();
    const noStore = { "Cache-Control": "no-store, max-age=0" };
    if (/^RT-[A-F0-9]{32}$/.test(reference)) {
      const row = await env.DB.prepare("SELECT booking_code, service_name, travel_date, guests, status, created_at, updated_at FROM bookings WHERE booking_code = ? LIMIT 1").bind(reference).first();
      if (!row) return json({ error: "Request not found. Check your reference and try again." }, 404, noStore);
      return json({ ok: true, booking: { reference: row.booking_code, experience: row.service_name, travelDate: row.travel_date || "", travellers: row.guests, status: row.status, submittedAt: row.created_at, updatedAt: row.updated_at, requestKind: "tour" } }, 200, noStore);
    }
    if (/^RS-[A-F0-9]{32}$/.test(reference)) {
      const row = await env.DB.prepare("SELECT request_type, status, created_at, updated_at FROM service_requests WHERE json_extract(details, '$.requestReference') = ? LIMIT 1").bind(reference).first();
      if (!row) return json({ error: "Request not found. Check your reference and try again." }, 404, noStore);
      const labels = { hotel: "Hotel / stay request", transfer: "Transfer request", airport: "Airport pickup request", custom_trip: "Custom trip request" };
      return json({ ok: true, booking: { reference, experience: labels[row.request_type] || "Service request", travelDate: "", travellers: "—", status: row.status, submittedAt: row.created_at, updatedAt: row.updated_at, requestKind: "service" } }, 200, noStore);
    }
    return json({ error: "Request not found. Check your reference and try again." }, 404, noStore);
  }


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
    return createBooking({ request, env, json, body, allowRequest, validTravelDate });
  }

  if (path === "service-requests" && method === "POST") {
    return createServiceRequest({ request, env, json, body, allowRequest });
  }

  // Public catalogue: explicitly allowlist fields so internal pricing metadata never leaves this route.
  if (path === "tours" && method === "GET") {
    const rows = await env.DB.prepare("SELECT id, slug, name, description, price, duration, category, destination, image_urls, video_url, video_enabled FROM tours WHERE active = 1 ORDER BY destination, sort_order, name").all();
    return json({ tours: (rows.results || []).map(t => ({
      id: t.id,
      slug: t.slug,
      name: t.name,
      description: t.description,
      price: normalizePublicTourPrice(t),
      duration: t.duration,
      category: t.category,
      destination: t.destination || "dahab",
      image_urls: t.image_urls,
      video_url: t.video_url,
      video_enabled: t.video_enabled
    })) }, 200, { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" });
  }

  // Return only the selected private-tour quote, never the complete tier schedule.
  if (path === "private-tour-quote" && method === "GET") {
    const url = new URL(request.url);
    const slug = String(url.searchParams.get("slug") || "").trim().toLowerCase();
    const guests = Number(url.searchParams.get("guests"));
    if (!/^[a-z0-9-]{1,80}$/.test(slug) || !Number.isInteger(guests) || guests < 1 || guests > 20) {
      return json({ error: "Choose a valid tour and a group size between 1 and 20." }, 400, { "Cache-Control": "no-store" });
    }
    if (!(await allowRequest(env.DB, request, "private-tour-quote", 12))) {
      return json({ error: "Quote limit reached. Please wait one minute and try again." }, 429, { "Retry-After": "60", "Cache-Control": "no-store" });
    }
    const tour = await env.DB.prepare("SELECT private_pricing FROM tours WHERE slug = ? AND active = 1 LIMIT 1").bind(slug).first();
    let tiers = [];
    try {
      const parsed = Array.isArray(tour?.private_pricing) ? tour.private_pricing : JSON.parse(String(tour?.private_pricing || "[]"));
      if (Array.isArray(parsed)) tiers = parsed;
    } catch {
      tiers = [];
    }
    const tier = tiers.find(item =>
      Number.isInteger(Number(item?.min)) &&
      Number.isInteger(Number(item?.max)) &&
      guests >= Number(item.min) &&
      guests <= Number(item.max) &&
      String(item?.currency || "").toUpperCase() === "EUR" &&
      Number.isFinite(Number(item?.amount)) &&
      Number(item.amount) > 0
    );
    return json({
      quote: tier ? { amount: Number(tier.amount), currency: "EUR", guests } : null
    }, 200, { "Cache-Control": "no-store" });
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
    if (!mediaBucket) return json({error:"Media storage is not configured."},503);
    const key=decodeURIComponent(path.slice(6));
    if (!key || key.includes("..") || key.startsWith("/")) return json({error:"Invalid media key."},400);
    const rangeHeader=request.headers.get("Range");
    let object;
    let status=200;
    const headers=new Headers(corsHeaders);
    if(rangeHeader){
      const match=rangeHeader.match(/^bytes=(\d*)-(\d*)$/);
      if(!match)return new Response(null,{status:416,headers:{"Content-Range":"bytes */*"}});
      const sizeObject=await mediaBucket.head(key);
      if(!sizeObject)return json({error:"Media not found."},404);
      const total=sizeObject.size;
      let start=match[1]?Number(match[1]):Math.max(0,total-Number(match[2]||0));
      let end=match[2]&&match[1]?Number(match[2]):total-1;
      if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<start||start>=total)return new Response(null,{status:416,headers:{"Content-Range":"bytes */"+total}});
      end=Math.min(end,total-1);
      object=await mediaBucket.get(key,{range:{offset:start,length:end-start+1}});
      if(!object)return json({error:"Media not found."},404);
      headers.set("Content-Range","bytes "+start+"-"+end+"/"+total);
      headers.set("Content-Length",String(end-start+1));
      status=206;
    }else{
      object=await mediaBucket.get(key);
      if(!object)return json({error:"Media not found."},404);
      headers.set("Content-Length",String(object.size));
    }
    headers.set("Content-Type",object.httpMetadata?.contentType||"application/octet-stream");
    headers.set("Accept-Ranges","bytes");
    headers.set("Cache-Control","public, max-age=31536000, immutable");
    headers.set("X-Content-Type-Options","nosniff");
    return new Response(object.body,{status,headers});
  }

  if (path === "pages" && method === "GET") {
    return getPublishedPage({ request, env, json, prepareCmsStorage, validPageKey });
  }

  if (path === "gallery" && method === "GET") {
    await ensureHomeGallery(env.DB);
    const url = new URL(request.url);
    const offset = Math.max(0, Math.min(1000000, Number.parseInt(url.searchParams.get("offset") || "0", 10) || 0));
    const limit = Math.max(1, Math.min(24, Number.parseInt(url.searchParams.get("limit") || "12", 10) || 12));
    const category = String(url.searchParams.get("category") || "");
    if (category && !["review","memory"].includes(category)) return json({error:"Choose a valid gallery category."},400);
    const filterSql = category ? " WHERE category=?" : "";
    const [rows,total] = await Promise.all([
      category
        ? env.DB.prepare("SELECT id,media_url AS url,category FROM home_gallery"+filterSql+" ORDER BY sort_order ASC,created_at DESC,id DESC LIMIT ? OFFSET ?").bind(category,limit,offset).all()
        : env.DB.prepare("SELECT id,media_url AS url,category FROM home_gallery ORDER BY sort_order ASC,created_at DESC,id DESC LIMIT ? OFFSET ?").bind(limit,offset).all(),
      category
        ? env.DB.prepare("SELECT COUNT(*) AS total FROM home_gallery"+filterSql).bind(category).first()
        : env.DB.prepare("SELECT COUNT(*) AS total FROM home_gallery").first()
    ]);
    const items = rows.results || [];
    return json({items,total:Number(total?.total||0),has_more:offset+items.length<Number(total?.total||0)},200,{"Cache-Control":"public, max-age=0, must-revalidate"});
  }
  if (path === "site-settings/public" && method === "GET") {
    return getPublicSiteSettings({ env, json, prepareCmsStorage });
  }

  // Public coverage matrix: every canonical public page × supported locale.
  // Only non-sensitive metadata is exposed; CMS text is never returned.
  if (path === "pages/coverage" && method === "GET") {
    const cmsInitError = await prepareCmsStorage(env.DB, true);
    if (cmsInitError) return cmsInitError;
    const languages = ["en"];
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

  if (path === "media/inventory" && method === "GET") {
    if (!mediaBucket || typeof mediaBucket.list !== "function") {
      return json({ error: "Cloudflare R2 inventory is unavailable for this storage binding." }, 503, { "Cache-Control": "no-store" });
    }
    const url = new URL(request.url);
    const rawLimit = Number(url.searchParams.get("limit") || 500);
    const limit = Number.isInteger(rawLimit) ? Math.max(1, Math.min(rawLimit, 1000)) : 500;
    const cursor = url.searchParams.get("cursor") || undefined;
    const prefix = "remy-travels/";
    try {
      const page = await mediaBucket.list({
        prefix,
        limit,
        ...(cursor ? { cursor } : {}),
        include: ["httpMetadata", "customMetadata"]
      });
      const objects = (page.objects || []).map(object => ({
        key: object.key,
        size: Number(object.size || 0),
        uploaded: object.uploaded ? new Date(object.uploaded).toISOString() : null,
        etag: object.etag || null,
        httpMetadata: {
          contentType: object.httpMetadata?.contentType || null,
          cacheControl: object.httpMetadata?.cacheControl || null
        }
      }));
      return json({
        objects,
        count: objects.length,
        truncated: Boolean(page.truncated),
        cursor: page.truncated ? (page.cursor || null) : null,
        prefix,
        readOnly: true
      }, 200, { "Cache-Control": "no-store" });
    } catch (error) {
      console.error("REMY R2 inventory listing failed:", error?.name || "Error");
      return json({ error: "R2 inventory could not be listed. Check the media bucket binding and permissions." }, 502, { "Cache-Control": "no-store" });
    }
  }

  if (path === "gallery/manage" && method === "GET") {
    await ensureHomeGallery(env.DB);
    const url = new URL(request.url);
    const category = String(url.searchParams.get("category") || "");
    if (category && !["review","memory"].includes(category)) return json({error:"Choose a valid gallery category."},400);
    const rows = category
      ? await env.DB.prepare("SELECT id,media_url AS url,category,created_at,sort_order FROM home_gallery WHERE category=? ORDER BY sort_order ASC,created_at DESC,id DESC").bind(category).all()
      : await env.DB.prepare("SELECT id,media_url AS url,category,created_at,sort_order FROM home_gallery ORDER BY sort_order ASC,created_at DESC,id DESC").all();
    return json({items:rows.results||[]});
  }
  if (path === "gallery/manage" && method === "POST") {
    await ensureHomeGallery(env.DB);
    const data = await body(request);
    const mediaUrl = String(data?.url||"").trim();
    const category = String(data?.category||"memory");
    if (!mediaUrl || mediaUrl.length>1000 || !mediaUrl.startsWith("/api/media/") || mediaUrl.includes("..") || mediaUrl.includes("\\")) return json({error:"Choose an image uploaded to REMY media storage."},400);
    if (!["review","memory"].includes(category)) return json({error:"Choose a valid gallery category."},400);
    const existing = await env.DB.prepare("SELECT id FROM home_gallery WHERE media_url=? AND category=? ORDER BY created_at DESC,id DESC LIMIT 1").bind(mediaUrl,category).first();
    if (existing?.id) return json({ok:true,id:existing.id,url:mediaUrl,category,duplicate:true},200);
    const id = crypto.randomUUID();
    const nextOrder = await env.DB.prepare("SELECT COALESCE(MAX(sort_order),-1)+1 AS next_order FROM home_gallery WHERE category=?").bind(category).first();
    await env.DB.prepare("INSERT INTO home_gallery (id,media_url,category,sort_order) VALUES (?,?,?,?)").bind(id,mediaUrl,category,Number(nextOrder?.next_order||0)).run();
    return json({ok:true,id,url:mediaUrl,category,duplicate:false},201);
  }
  if (path === "gallery/manage/order" && method === "PATCH") {
    await ensureHomeGallery(env.DB);
    const data=await body(request),category=String(data?.category||""),ids=Array.isArray(data?.ids)?data.ids:[];
    if(!["review","memory"].includes(category)) return json({error:"Choose a valid gallery category."},400);
    if(ids.length>500||ids.some(id=>typeof id!=="string"||!/^[0-9a-f-]{36}$/i.test(id))||new Set(ids).size!==ids.length) return json({error:"Provide a valid ordered list of gallery photo IDs."},400);
    const existing=await env.DB.prepare("SELECT id FROM home_gallery WHERE category=?").bind(category).all();
    const existingIds=(existing.results||[]).map(row=>String(row.id));
    if(ids.length!==existingIds.length||ids.some(id=>!existingIds.includes(id))) return json({error:"This gallery changed. Refresh it and try again."},409);
    for(let index=0;index<ids.length;index++) await env.DB.prepare("UPDATE home_gallery SET sort_order=? WHERE id=? AND category=?").bind(index,ids[index],category).run();
    return json({ok:true,category,ordered:ids.length});
  }
  const galleryDeleteMatch = path.match(/^gallery\/manage\/([0-9a-f-]{36})$/i);
  if (galleryDeleteMatch && method === "DELETE") {
    await ensureHomeGallery(env.DB);
    const result = await env.DB.prepare("DELETE FROM home_gallery WHERE id=?").bind(galleryDeleteMatch[1]).run();
    if (!result.meta.changes) return json({error:"Gallery photo not found."},404);
    return json({ok:true,removedFromGallery:true,mediaRetained:true});
  }


  if (path === "translations/tour" && method === "POST") {
    if (!(await allowRequest(env.DB, request, "tour-translation", 10))) {
      return json({ error: "Translation limit reached." }, 429, { "Retry-After": "60" });
    }
    const data = await body(request);
    try {
      await ensureTourTranslationMeta(env.DB);
      const translation = await createTourTranslationDrafts(env.DB, env.AI, data || {}, validPageKey);
      return json({ ok: true, translation }, 200, { "Cache-Control": "no-store" });
    } catch (error) {
      return json({ ok: false, error: String(error && error.message || "Automatic translation failed.") }, 502, { "Cache-Control": "no-store" });
    }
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
    return getManagedSiteSettings({ env, json, prepareCmsStorage });
  }
  if (path === "site-settings" && method === "PUT") {
    return saveManagedSiteSettings({ request, env, json, body, prepareCmsStorage });
  }
  if (path === "pages/manage" && method === "GET") {
    return listManagedPages({ env, json, prepareCmsStorage, ensureTourTranslationMeta });
  }
  if (path === "pages/manage" && method === "PUT") {
    return saveManagedPage({ request, env, json, body, prepareCmsStorage, validPageKey });
  }

  if (path === "tours/manage" && method === "GET") {
    const rows = await env.DB.prepare("SELECT id,slug,name,description,price,duration,category,section,destination,active,sort_order,image_urls,video_url,video_enabled,private_pricing FROM tours ORDER BY destination,section,sort_order,name").all();
    return json({ tours: (rows.results || []).map(t => ({ ...t, price: normalizePublicTourPrice(t) })) });
  }
  const visibilityMatch = path.match(/^tours\/(\d+)\/visibility$/);
  if (visibilityMatch && method === "PATCH") {
    const data = await body(request);
    if (!data || typeof data.active !== "boolean") return json({ error: "Visibility must be true or false." }, 400);
    const result = await env.DB.prepare("UPDATE tours SET active=?,updated_at=datetime('now') WHERE id=?").bind(data.active ? 1 : 0, Number(visibilityMatch[1])).run();
    if (!result.meta.changes) return json({ error: "Tour not found." }, 404);
    return json({ ok: true, active: data.active });
  }


  const passportMatch = path.match(/^bookings\/(\d+)\/passport$/);
  if (passportMatch && method === "POST") {
    if (!env.PASSPORTS) return json({ error: "Private passport storage is not configured. Please contact the team." }, 503, { "Cache-Control": "no-store" });
    if (!(await allowRequest(env.DB, request, "passport-upload", 3))) return json({ error: "Upload limit reached. Please wait one minute and try again." }, 429, { "Retry-After": "60", "Cache-Control": "no-store" });
    const bookingId = Number(passportMatch[1]);
    const reference = String(request.headers.get("X-Booking-Reference") || "").trim().toUpperCase();
    if (!/^RT-[A-F0-9]{32}$/.test(reference)) return json({ error: "Booking reference is invalid." }, 403, { "Cache-Control": "no-store" });
    const booking = await env.DB.prepare("SELECT id, booking_code, passport_key FROM bookings WHERE id=? AND booking_code=? LIMIT 1").bind(bookingId, reference).first();
    if (!booking) return json({ error: "Booking request not found." }, 404, { "Cache-Control": "no-store" });
    if (booking.passport_key) return json({ error: "A passport image has already been uploaded for this booking." }, 409, { "Cache-Control": "no-store" });
    const type = (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
    if (!["image/jpeg", "image/png", "image/webp"].includes(type)) return json({ error: "Upload a JPG, PNG or WebP passport image." }, 415, { "Cache-Control": "no-store" });
    const declaredLength = request.headers.get("Content-Length");
    if (declaredLength !== null && (!Number.isSafeInteger(Number(declaredLength)) || Number(declaredLength) < 16 || Number(declaredLength) > 5 * 1024 * 1024)) return json({ error: "Passport images must be 5 MB or smaller." }, 413, { "Cache-Control": "no-store" });
    if (!request.body) return json({ error: "Choose a passport image to upload." }, 400, { "Cache-Control": "no-store" });
    const prepared = await prepareBoundedMediaUploadStream(request.body, type, 5 * 1024 * 1024, 16);
    if (prepared.error === "too_large") return json({ error: "Passport images must be 5 MB or smaller." }, 413, { "Cache-Control": "no-store" });
    if (prepared.error) return json({ error: "The passport image is invalid or its file type does not match its contents." }, 415, { "Cache-Control": "no-store" });
    let bytes;
    try { bytes = await new Response(prepared.body).arrayBuffer(); }
    catch { return json({ error: prepared.exceeded ? "Passport images must be 5 MB or smaller." : "The passport image could not be read." }, prepared.exceeded ? 413 : 400, { "Cache-Control": "no-store" }); }
    if (bytes.byteLength > 5 * 1024 * 1024) return json({ error: "Passport images must be 5 MB or smaller." }, 413, { "Cache-Control": "no-store" });
    const key = "private-passports/" + crypto.randomUUID() + "." + prepared.inspected.extension;
    try {
      await env.PASSPORTS.put(key, bytes, { httpMetadata: { contentType: type, cacheControl: "private, no-store" } });
      await env.DB.prepare("UPDATE bookings SET passport_key=? WHERE id=? AND booking_code=?").bind(key, bookingId, reference).run();
    } catch (error) {
      try { await env.PASSPORTS.delete(key); } catch {}
      console.error("REMY private passport save failed", String(error?.message || error).slice(0, 240));
      return json({ error: "The passport image could not be saved. Please contact our team with your booking reference." }, 502, { "Cache-Control": "no-store" });
    }
    return json({ ok: true, uploaded: true }, 201, { "Cache-Control": "no-store" });
  }
  if (passportMatch && method === "GET") {
    if (!env.SESSION_SECRET || !(await validSession(request, env.SESSION_SECRET))) return json({ error: "Administrator sign-in required." }, 401, { "Cache-Control": "no-store" });
    if (!env.PASSPORTS) return json({ error: "Private passport storage is not configured." }, 503, { "Cache-Control": "no-store" });
    const booking = await env.DB.prepare("SELECT passport_key FROM bookings WHERE id=? LIMIT 1").bind(Number(passportMatch[1])).first();
    if (!booking?.passport_key) return json({ error: "No passport image is attached to this booking." }, 404, { "Cache-Control": "no-store" });
    const object = await env.PASSPORTS.get(booking.passport_key);
    if (!object) return json({ error: "Passport image not found." }, 404, { "Cache-Control": "no-store" });
    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set("Cache-Control", "private, no-store, max-age=0");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Content-Disposition", 'inline; filename="passport-image.' + booking.passport_key.split(".").pop() + '"');
    headers.set("Cross-Origin-Resource-Policy", "same-origin");
    return new Response(object.body, { status: 200, headers });
  }
  if (passportMatch && method === "DELETE") {
    if (!env.SESSION_SECRET || !(await validSession(request, env.SESSION_SECRET))) return json({ error: "Administrator sign-in required." }, 401, { "Cache-Control": "no-store" });
    if (!env.PASSPORTS) return json({ error: "Private passport storage is not configured." }, 503, { "Cache-Control": "no-store" });
    const booking = await env.DB.prepare("SELECT passport_key FROM bookings WHERE id=? LIMIT 1").bind(Number(passportMatch[1])).first();
    if (!booking?.passport_key) return json({ error: "No passport image is attached to this booking." }, 404, { "Cache-Control": "no-store" });
    await env.PASSPORTS.delete(booking.passport_key);
    await env.DB.prepare("UPDATE bookings SET passport_key=NULL WHERE id=?").bind(Number(passportMatch[1])).run();
    return json({ ok: true, deleted: true }, 200, { "Cache-Control": "no-store" });
  }

  if (path === "bookings" && method === "GET") {
    if (!env.SESSION_SECRET || !(await validSession(request, env.SESSION_SECRET))) return json({ error: "Administrator sign-in required." }, 401, { "Cache-Control": "no-store" });
    return listBookings({ env, json });
  }

  const bookingMatch = path.match(/^bookings\/(\d+)$/);
  if (bookingMatch && method === "PATCH") {
    if (!env.SESSION_SECRET || !(await validSession(request, env.SESSION_SECRET))) return json({ error: "Administrator sign-in required." }, 401, { "Cache-Control": "no-store" });
    return updateBookingStatus({ request, env, json, body, bookingId: bookingMatch[1] });
  }

if (path === "media/upload" && method === "POST") {
 if (!env.SESSION_SECRET || !(await validSession(request, env.SESSION_SECRET))) return json({error:"Administrator sign-in required."},401,{"Cache-Control":"no-store"});
 if (!(await allowRequest(env.DB,request,"media-upload",15))) return json({error:"Upload limit reached. Please wait one minute."},429,{"Retry-After":"60"});
 const type=(request.headers.get("Content-Type")||"").split(";")[0].trim().toLowerCase();
 const img=["image/jpeg","image/png","image/webp","image/avif","image/gif"].includes(type);
 const video=["video/mp4","video/webm","video/x-m4v"].includes(type);
 if (!img && !video) return json({error:"Send a raw supported image or MP4/WebM video file. Refresh the admin page if you are using an older uploader."},415);
 if (video && !mediaBucket) return json({error:"Video storage is not configured. Connect the Cloudflare R2 MEDIA bucket first."},503);
 const maxBytes=video?95_000_000:(mediaBucket?25*1024*1024:1_400_000);
 const minBytes=video?1024:16;
 const declaredLength=request.headers.get("Content-Length");
 if (declaredLength!==null) {
  const declared=Number(declaredLength);
  if (!Number.isSafeInteger(declared)||declared<0) return json({error:"Invalid upload size."},400);
  if (declared>maxBytes) return json({error:video?"Video exceeds the 95 MB upload limit.":"Photo exceeds the 25 MB upload limit."},413);
 }
 if (!request.body) return json({error:"Choose a file to upload."},400);
 const prepared=await prepareBoundedMediaUploadStream(request.body,type,maxBytes,minBytes);
 if (prepared.error==="too_large") return json({error:video?"Video exceeds the 95 MB upload limit.":"Photo exceeds the upload size limit."},413);
 if (prepared.error==="too_small") return json({error:video?"Video file is empty or invalid.":"Photo is empty or invalid."},400);
 if (prepared.error) return json({error:"The file contents do not match the selected media type."},415);
 const {inspected,body:uploadBody}=prepared;
 if (inspected.kind!==(video?"video":"image")) return json({error:"The file contents do not match the selected media type."},415);
 if (mediaBucket) {
  const folder=video?"videos":"tours";
  const key="remy-travels/"+folder+"/"+Date.now().toString(36)+"-"+crypto.randomUUID()+"."+inspected.extension;
  try {
   let r2Body=uploadBody;
   let streamPipe=null;
   if (typeof FixedLengthStream === "function") {
    if (declaredLength===null) return json({error:"This upload requires a known Content-Length. Please retry using the current REMY admin uploader."},411);
    const fixed=new FixedLengthStream(Number(declaredLength));
    streamPipe=uploadBody.pipeTo(fixed.writable);
    r2Body=fixed.readable;
   }
   const putPromise=mediaBucket.put(key,r2Body,{httpMetadata:{contentType:inspected.contentType||type,cacheControl:"public, max-age=31536000, immutable"}});
   if (streamPipe) {
    const [putResult,pipeResult]=await Promise.allSettled([putPromise,streamPipe]);
    if (putResult.status==="rejected") throw putResult.reason;
    if (pipeResult.status==="rejected") throw pipeResult.reason;
   } else {
    await putPromise;
   }
  } catch (error) {
   console.error("REMY R2 media upload failed", { kind: inspected.kind, bytes: prepared.size, message: String(error?.message||error).slice(0,500) });
   if (prepared.exceeded || String(error?.message||error).includes("MEDIA_UPLOAD_TOO_LARGE")) return json({error:"Upload exceeds the allowed file size."},413);
   throw error;
  }
  const publicUrl=new URL(request.url).origin+"/api/media/"+key.split("/").map(encodeURIComponent).join("/");
  return json({ok:true,key,url:publicUrl,secure_url:publicUrl,bytes:prepared.size,resource_type:video?"video":"image",provider:"cloudflare-r2"},201);
 }
 // D1 fallback is deliberately limited to small images and buffers at most 1.4 MB.
 const bytes=new Uint8Array(await new Response(uploadBody).arrayBuffer());
 await ensureMediaAssets(env.DB);
 const usage=await env.DB.prepare("SELECT COALESCE(SUM(size),0) AS total FROM media_assets").first();
 if (Number(usage?.total||0)+bytes.byteLength>120*1024*1024) return json({error:"Built-in photo storage reached its 120 MB limit. Use public HTTPS image links or connect object storage."},507);
 const id=crypto.randomUUID();
 const data=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
 await env.DB.prepare("INSERT INTO media_assets (id,content_type,data,size) VALUES (?,?,?,?)").bind(id,type,data,bytes.byteLength).run();
 const publicUrl=new URL(request.url).origin+"/api/media/d1/"+id;
 return json({ok:true,key:id,url:publicUrl,secure_url:publicUrl,bytes:bytes.byteLength,resource_type:"image",provider:"cloudflare-d1"},201);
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
    if (String(data.price || "").trim() && (/[\$]|\b(?:USD|EGP)\b/i.test(String(data.price)) || !/€/.test(String(data.price)))) return json({ error: "All published tour prices must be entered in EUR using the € symbol." }, 400);
    const media = cleanMediaLinks(data); if (media.error) return json({ error: media.error }, 400);
    const pricing = cleanPrivatePricing(data.private_pricing); if (pricing.error) return json({ error: pricing.error }, 400);
    const slug = String(data.slug || data.name).toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0,80);
    const destination = await cleanTourDestination(env.DB, data.destination);
    if (!destination) return json({ error: "Choose a destination section that exists in the website settings." }, 400);
    try {
      const result = await env.DB.prepare("INSERT INTO tours (slug,name,description,price,duration,category,section,destination,active,sort_order,image_urls,video_url,video_enabled,private_pricing) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
        .bind(slug, String(data.name).trim().slice(0,160), String(data.description || "").slice(0,2000),
          String(data.price || "").slice(0,40), String(data.duration || "").slice(0,80),
          String(data.category || "tour").slice(0,60), String(data.section || "").slice(0,40), destination, data.active === false ? 0 : 1, Number(data.sort_order) || 0, JSON.stringify(media.images), media.video, data.video_enabled === false ? 0 : 1, JSON.stringify(pricing.tiers)).run();
      return json({ ok: true, id: result.meta.last_row_id }, 201);
    } catch { return json({ error: "Could not add tour. Check that its name/slug is unique." }, 409); }
  }

  const tourMatch = path.match(/^tours\/(\d+)$/);
  if (tourMatch && method === "PATCH") {
    const data = await body(request);
    if (!data || !String(data.name || "").trim()) return json({ error: "Tour name is required." }, 400);
    if (String(data.price || "").trim() && (/[\$]|\b(?:USD|EGP)\b/i.test(String(data.price)) || !/€/.test(String(data.price)))) return json({ error: "All published tour prices must be entered in EUR using the € symbol." }, 400);
    const media = cleanMediaLinks(data); if (media.error) return json({ error: media.error }, 400);
    const pricing = cleanPrivatePricing(data.private_pricing); if (pricing.error) return json({ error: pricing.error }, 400);
    const destination = await cleanTourDestination(env.DB, data.destination);
    if (!destination) return json({ error: "Choose a destination section that exists in the website settings." }, 400);
    const videoEnabledPatch = videoEnabledPatchValue(data);
    await env.DB.prepare("UPDATE tours SET slug=?, name=?, description=?, price=?, duration=?, category=?, section=?, destination=?, active=?, sort_order=?, image_urls=?, video_url=?, video_enabled=CASE WHEN ? IS NULL THEN video_enabled ELSE ? END, private_pricing=?, updated_at=datetime('now') WHERE id=?")
      .bind(String(data.slug || data.name).toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0,80), String(data.name).trim().slice(0,160), String(data.description || "").slice(0,2000),
        String(data.price || "").slice(0,40), String(data.duration || "").slice(0,80),
        String(data.category || "tour").slice(0,60), String(data.section || "").slice(0,40), destination, data.active === false ? 0 : 1,
        Number(data.sort_order) || 0, JSON.stringify(media.images), media.video,
        videoEnabledPatch, videoEnabledPatch,
        JSON.stringify(pricing.tiers), Number(tourMatch[1])).run();
    return json({ ok: true });
  }
  if (tourMatch && method === "DELETE") {
    await env.DB.prepare("DELETE FROM tours WHERE id=?").bind(Number(tourMatch[1])).run();
    return json({ ok: true });
  }

  if (path === "service-requests" && method === "GET") {
    if (!(await validSession(request,env.SESSION_SECRET||""))) return json({error:"Administrator sign-in required."},401);
    return listServiceRequests({ env, json });
  }
  const serviceMatch = path.match(/^service-requests\/(\d+)$/);
  if (serviceMatch && method === "PATCH") {
    if (!(await validSession(request,env.SESSION_SECRET||""))) return json({error:"Administrator sign-in required."},401);
    return updateServiceRequestStatus({ request, env, json, body, requestId: serviceMatch[1] });
  }


  if (path === "hotels/see-breeze/media" && method === "GET") {
    await ensureHotelMediaTable(env.DB);
    const rows=await env.DB.prepare("SELECT id,media_url AS url,sort_order FROM hotel_media ORDER BY sort_order ASC,created_at DESC,id DESC").all();
    return json({items:rows.results||[]},200,{"Cache-Control":"public, max-age=0, must-revalidate"});
  }
  if (path === "hotels/see-breeze/media" && method === "POST") {
    if (!(await validSession(request,env.SESSION_SECRET||""))) return json({error:"Administrator sign-in required."},401);
    await ensureHotelMediaTable(env.DB);
    const data=await body(request),rawUrl=String(data?.url||"").trim();
    let url;
    try { const parsed=new URL(rawUrl, new URL(request.url).origin); if(rawUrl.includes("\\") || parsed.origin!==new URL(request.url).origin || !parsed.pathname.startsWith("/api/media/") || parsed.pathname.includes("..") || parsed.pathname.includes("\\")) throw new Error(); url=parsed.pathname+parsed.search; }
    catch { return json({error:"Choose a photo uploaded to REMY media storage."},400); }
    const existing=await env.DB.prepare("SELECT id FROM hotel_media WHERE media_url=? ORDER BY created_at DESC,id DESC LIMIT 1").bind(url).first();
    if(existing?.id)return json({ok:true,id:existing.id,url,duplicate:true},200);
    const id=crypto.randomUUID();
    const nextOrder=await env.DB.prepare("SELECT COALESCE(MAX(sort_order),-1)+1 AS next_order FROM hotel_media").first();
    await env.DB.prepare("INSERT INTO hotel_media (id,media_url,sort_order) VALUES (?,?,?)").bind(id,url,Number(nextOrder?.next_order||0)).run();
    return json({ok:true,id,url,duplicate:false},201);
  }
  const hotelMediaReplace=path.match(/^hotels\/see-breeze\/media\/([0-9a-f-]{36})$/i);
  if(hotelMediaReplace&&method==="PATCH"){
    if (!(await validSession(request,env.SESSION_SECRET||""))) return json({error:"Administrator sign-in required."},401);
    await ensureHotelMediaTable(env.DB);
    const data=await body(request),rawUrl=String(data?.url||"").trim();
    let url;
    try { const parsed=new URL(rawUrl,new URL(request.url).origin); if(rawUrl.includes("\\") || parsed.origin!==new URL(request.url).origin || !parsed.pathname.startsWith("/api/media/") || parsed.pathname.includes("..") || parsed.pathname.includes("\\")) throw new Error(); url=parsed.pathname+parsed.search; }
    catch { return json({error:"Choose a photo uploaded to REMY media storage."},400); }
    const current=await env.DB.prepare("SELECT id FROM hotel_media WHERE id=?").bind(hotelMediaReplace[1]).first();
    if(!current)return json({error:"Hotel photo not found."},404);
    const duplicate=await env.DB.prepare("SELECT id FROM hotel_media WHERE media_url=? AND id<>? LIMIT 1").bind(url,hotelMediaReplace[1]).first();
    if(duplicate)return json({error:"This photo is already present in the See Breeze gallery. Choose another image."},409);
    await env.DB.prepare("UPDATE hotel_media SET media_url=? WHERE id=?").bind(url,hotelMediaReplace[1]).run();
    return json({ok:true,replaced:true,id:hotelMediaReplace[1],url});
  }
  if (path === "hotels/see-breeze/media/order" && method === "PATCH") {
    if (!(await validSession(request,env.SESSION_SECRET||""))) return json({error:"Administrator sign-in required."},401);
    await ensureHotelMediaTable(env.DB);
    const data=await body(request),ids=Array.isArray(data?.ids)?data.ids:[];
    if(ids.length>100||ids.some(id=>typeof id!=="string"||!/^[0-9a-f-]{36}$/i.test(id))||new Set(ids).size!==ids.length) return json({error:"Provide a valid ordered list of hotel photo IDs."},400);
    const existing=await env.DB.prepare("SELECT id FROM hotel_media").all();
    const existingIds=(existing.results||[]).map(row=>String(row.id));
    if(ids.length!==existingIds.length||ids.some(id=>!existingIds.includes(id))) return json({error:"The hotel gallery changed. Refresh it and try again."},409);
    for(let index=0;index<ids.length;index++) await env.DB.prepare("UPDATE hotel_media SET sort_order=? WHERE id=?").bind(index,ids[index]).run();
    return json({ok:true,ordered:ids.length});
  }
  const hotelMediaDelete=path.match(/^hotels\/see-breeze\/media\/([0-9a-f-]{36})$/i);
  if(hotelMediaDelete&&method==="DELETE"){
    if (!(await validSession(request,env.SESSION_SECRET||""))) return json({error:"Administrator sign-in required."},401);
    await ensureHotelMediaTable(env.DB);
    const removed=await env.DB.prepare("DELETE FROM hotel_media WHERE id=?").bind(hotelMediaDelete[1]).run();
    if(!removed.meta.changes)return json({error:"Hotel photo not found."},404);
    return json({ok:true,removedFromGallery:true,mediaRetained:true});
  }
  return json({ error: "Not found." }, 404);
}
