// The secret Next.js server code passes to convex/server.ts. Never sent to the browser or the
// bot's sandbox.
export function serverSecret() {
  const s = process.env.CONVEX_SERVER_SECRET;
  if (!s) throw new Error("CONVEX_SERVER_SECRET is not set");
  return s;
}
