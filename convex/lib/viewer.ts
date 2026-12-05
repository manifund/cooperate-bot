import { ConvexError } from "convex/values";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { authComponent } from "../auth";

type Ctx = QueryCtx | MutationCtx;

// Organizers. ADMIN_EMAILS in the Convex env can add more, comma-separated.
const ADMIN_EMAILS = ["akrolsmir@gmail.com"];

export function isAdminEmail(email: string) {
  const fromEnv = (process.env.ADMIN_EMAILS ?? "").split(",");
  return [...ADMIN_EMAILS, ...fromEnv]
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
    .includes(email.toLowerCase());
}

export async function profileByEmail(ctx: Ctx, email: string) {
  return await ctx.db
    .query("profiles")
    .withIndex("by_email", (q) => q.eq("email", email.toLowerCase()))
    .unique();
}

export async function inviteByEmail(ctx: Ctx, email: string) {
  return await ctx.db
    .query("invites")
    .withIndex("by_email", (q) => q.eq("email", email.trim().toLowerCase()))
    .first();
}

// The signed-in user and their profile, if any. Everything is publicly readable;
// only accepted attendees (and organizers) can write.
export async function getViewer(ctx: Ctx) {
  const user = await authComponent.safeGetAuthUser(ctx);
  if (!user) return null;
  const email = user.email.toLowerCase();
  const profile = await profileByEmail(ctx, email);
  if (profile?.bot) return null;
  const isAdmin = isAdminEmail(email);
  const invite = await inviteByEmail(ctx, email);
  return {
    user,
    email,
    profile,
    invite,
    isAdmin,
    canParticipate: !!profile && (profile.status === "accepted" || isAdmin),
  };
}

// Returns the viewer's profile, or throws if they can't take part yet.
export async function requireParticipant(ctx: Ctx) {
  const viewer = await getViewer(ctx);
  if (!viewer) throw new ConvexError("Sign in first.");
  if (!viewer.canParticipate || !viewer.profile)
    throw new ConvexError(
      "Only accepted attendees can do this. RSVP on /rsvp and an organizer will review it.",
    );
  return viewer.profile;
}

export async function requireAdmin(ctx: Ctx) {
  const viewer = await getViewer(ctx);
  if (!viewer?.isAdmin) throw new ConvexError("Organizers only.");
  return viewer;
}

// Checks the shared secret that Next.js server code (app/api/improve, lib/improve-finish.ts,
// app/improvements/actions.ts) passes to server-only functions in convex/server.ts.
export function checkServerSecret(secret: string) {
  const expected = process.env.CONVEX_SERVER_SECRET;
  if (!expected || secret !== expected) throw new ConvexError("Bad server secret.");
}
