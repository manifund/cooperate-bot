import { convexBetterAuthNextJs } from "@convex-dev/better-auth/nextjs";

// Server-side helpers that call Convex as the signed-in user (via the Better Auth cookie).
// Vercel previews get their own Convex backend at build time (NEXT_PUBLIC_CONVEX_URL), so
// derive its .site URL from that rather than trusting a NEXT_PUBLIC_CONVEX_SITE_URL that
// points at the shared deployment. Local backends (http://127.0.0.1:3210) use the env var.
const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL!;
const convexSiteUrl = convexUrl.endsWith(".convex.cloud")
  ? convexUrl.replace(/\.convex\.cloud$/, ".convex.site")
  : process.env.NEXT_PUBLIC_CONVEX_SITE_URL!;

export const { handler, isAuthenticated, getToken, fetchAuthQuery } = convexBetterAuthNextJs({
  convexUrl,
  convexSiteUrl,
});
