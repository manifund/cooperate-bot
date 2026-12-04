import { convexBetterAuthNextJs } from "@convex-dev/better-auth/nextjs";

// Server-side helpers that call Convex as the signed-in user (via the Better Auth cookie).
export const { handler, isAuthenticated, getToken, fetchAuthQuery } =
  convexBetterAuthNextJs({
    convexUrl: process.env.NEXT_PUBLIC_CONVEX_URL!,
    convexSiteUrl: process.env.NEXT_PUBLIC_CONVEX_SITE_URL!,
  });
