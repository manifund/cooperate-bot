import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { rsvpStatus } from "./schema";
import { DEV_EMAIL_DOMAIN, devLoginEnabled } from "./lib/dev";
import { getViewer } from "./lib/viewer";

// Whether /dev/login works on this backend.
export const enabled = query({
  args: {},
  handler: async () => devLoginEnabled(),
});

// Gives the signed-in dev user (someone@dev.cooperate.bot) a profile with this status,
// or removes it with status "none".
export const setStatus = mutation({
  args: { status: v.union(rsvpStatus, v.literal("none")), name: v.string() },
  handler: async (ctx, { status, name }) => {
    if (!devLoginEnabled()) throw new ConvexError("Dev login is off on this deployment.");
    const viewer = await getViewer(ctx);
    if (!viewer) throw new ConvexError("Sign in first.");
    if (!viewer.email.endsWith(`@${DEV_EMAIL_DOMAIN}`))
      throw new ConvexError("Only dev users can do this.");
    if (status === "none") {
      if (viewer.profile) await ctx.db.delete(viewer.profile._id);
      return null;
    }
    if (viewer.profile) {
      await ctx.db.patch(viewer.profile._id, { status });
      return viewer.profile._id;
    }
    return await ctx.db.insert("profiles", { email: viewer.email, name, status });
  },
});
