// Cloudflare Pages route for the protected bookings collection.
// Keep the shared dispatcher as the single source of auth and response behavior.
export { onRequest } from "./[[path]].js";
