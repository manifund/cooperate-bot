import { createClient, type GenericCtx } from "@convex-dev/better-auth";
import { convex } from "@convex-dev/better-auth/plugins";
import { betterAuth, type BetterAuthOptions } from "better-auth/minimal";
import { magicLink } from "better-auth/plugins/magic-link";
import { components } from "./_generated/api";
import type { DataModel } from "./_generated/dataModel";
import authConfig from "./auth.config";
import { devLoginEnabled, isSharedDeployment } from "./lib/dev";
import { sendEmail } from "./lib/email";

export const authComponent = createClient<DataModel>(components.betterAuth);

// One Convex deployment serves local dev and cooperate.bot, so auth links and
// redirects use whichever of these hosts the request came from.
const PRODUCTION = "https://cooperate.bot";
const ORIGINS = ["http://localhost:3000", PRODUCTION];
// Vercel previews get their own backend (see CLAUDE.md), which also trusts preview URLs.
// The shared deployment never does: anyone can name a Vercel project cooperate-bot-*.
const PREVIEW_ORIGINS = ["https://cooperate-bot-*.vercel.app"];

export const createAuth = (ctx: GenericCtx<DataModel>) => {
  const origins = isSharedDeployment() ? ORIGINS : [...ORIGINS, ...PREVIEW_ORIGINS];
  const google =
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ? {
          google: {
            clientId: process.env.GOOGLE_CLIENT_ID,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET,
            prompt: "select_account" as const,
          },
        }
      : undefined;

  return betterAuth({
    baseURL: {
      allowedHosts: origins.map((o) => o.replace(/^https?:\/\//, "")),
      fallback: process.env.SITE_URL,
      protocol: "auto",
    },
    trustedOrigins: origins,
    database: authComponent.adapter(ctx),
    account: {
      // Google and a magic link to the same address are one account.
      accountLinking: { enabled: true, trustedProviders: ["google"] },
    },
    socialProviders: google,
    // Password sign-in exists only for /dev/login, on backends where it's allowed.
    emailAndPassword: { enabled: devLoginEnabled() },
    plugins: [
      magicLink({
        expiresIn: 60 * 15,
        // Hash stored tokens so OAuth state in the same table can't double as a magic link.
        storeToken: "hashed",
        sendMagicLink: async ({ email, url }) => {
          await sendEmail({
            to: email,
            subject: "Your cooperate.bot sign-in link",
            text: `Sign in to cooperate.bot:\n\n${url}\n\nThis link expires in 15 minutes. If you didn't ask for it, you can ignore this email.`,
            html: `<div style="font-family:Georgia,serif;color:#1d3a2c;max-width:520px;margin:0 auto;padding:32px 24px;background:#f6f1e4">
  <p style="font-size:22px;margin:0 0 24px">cooperate<span style="color:#c7892b">.bot</span></p>
  <p style="font-size:16px;line-height:1.55">Click below to sign in. This link expires in 15 minutes.</p>
  <p style="margin:28px 0"><a href="${url}" style="background:#1d3a2c;color:#f6f1e4;padding:14px 24px;text-decoration:none;font-size:17px;border-radius:999px">Sign in</a></p>
  <p style="font-size:14px;line-height:1.55;color:#55685d">If you didn't ask for this, you can ignore it.</p>
</div>`,
          });
        },
      }),
      convex({ authConfig }),
    ],
  } satisfies BetterAuthOptions);
};
