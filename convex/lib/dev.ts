// Test-only sign-in (/dev/login). It never runs on the shared deployment that serves
// cooperate.bot, whatever its env says, so it can't be turned on in production. Elsewhere
// (Vercel preview backends, a local backend) it also needs DEV_LOGIN=1 in the Convex env.
export const SHARED_DEPLOYMENT = "incredible-skunk-751";

export function isSharedDeployment() {
  // Convex sets CONVEX_CLOUD_URL for every function. Treat a missing value as shared.
  const url = process.env.CONVEX_CLOUD_URL;
  return !url || url.includes(SHARED_DEPLOYMENT);
}

export function devLoginEnabled() {
  return !isSharedDeployment() && process.env.DEV_LOGIN === "1";
}

// Every dev login gets this password; it only works where devLoginEnabled() is true.
export const DEV_PASSWORD = "dev-login-only";
export const DEV_EMAIL_DOMAIN = "dev.cooperate.bot";
