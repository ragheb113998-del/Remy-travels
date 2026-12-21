export async function onRequest({ request, next }) {
  const pathname = new URL(request.url).pathname;
  const segments = pathname.split("/").filter(Boolean).map(segment => segment.toLowerCase());
  const filename = segments.at(-1) || "";
  const blockedDirectories = new Set(["docs", "scripts", "migrations", ".github"]);
  const blockedFile = filename === "schema.sql" ||
    /^wrangler.*\.toml$/i.test(filename) ||
    /^readme(?:\..*)?$/i.test(filename) ||
    /^currency-pricing(?:\..*)?$/i.test(filename) ||
    filename.endsWith(".zip");
  if (segments.some(segment => blockedDirectories.has(segment)) || blockedFile) {
    return new Response("Not Found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  const response = await next();
  const contentType = response.headers.get("content-type") || "";
  if (response.status !== 200 || !contentType.toLowerCase().includes("text/html")) {
    return response;
  }

  const html = await response.clone().text();
  const legacyOrigin = "https://remy-travels.pages.dev";
  if (!html.includes(legacyOrigin)) {
    return response;
  }

  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  headers.delete("etag");

  return new Response(html.replaceAll(legacyOrigin, "https://remytravels.com"), {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}
