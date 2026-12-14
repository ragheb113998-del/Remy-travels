export async function onRequest({ next }) {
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
