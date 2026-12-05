import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { aiAlong, rsvpStatus } from "./schema";
import { welcome } from "./lib/bot";
import { publicProfile } from "./lib/profiles";
import { getViewer, profileByEmail, requireAdmin } from "./lib/viewer";

// The signed-in viewer: their email, profile (if they've RSVP'd), and what they can do.
export const me = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await getViewer(ctx);
    if (!viewer) return null;
    return {
      email: viewer.email,
      name: viewer.user.name,
      profile: viewer.profile,
      isAdmin: viewer.isAdmin,
      canParticipate: viewer.canParticipate,
    };
  },
});

// Accepted attendees, for the homepage and /people.
export const attendees = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("profiles")
      .withIndex("by_status", (q) => q.eq("status", "accepted"))
      .collect();
    return rows
      .filter((p) => !p.bot)
      .map(publicProfile)
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const get = query({
  args: { id: v.id("profiles") },
  handler: async (ctx, { id }) => {
    const p = await ctx.db.get(id);
    return p && p.status === "accepted" ? publicProfile(p) : null;
  },
});

const profileFields = {
  name: v.string(),
  affiliation: v.optional(v.string()),
  bio: v.optional(v.string()),
  url: v.optional(v.string()),
};

// Edit your own public profile (inline on /people). Leaves RSVP answers alone.
export const updateProfile = mutation({
  args: profileFields,
  handler: async (ctx, args) => {
    const viewer = await getViewer(ctx);
    if (!viewer?.profile) throw new ConvexError("RSVP first.");
    const name = args.name.trim();
    if (!name) throw new ConvexError("Add your name.");
    let url = args.url?.trim() || undefined;
    if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
    await ctx.db.patch(viewer.profile._id, {
      name,
      affiliation: args.affiliation?.trim() || undefined,
      bio: args.bio?.trim() || undefined,
      url,
    });
  },
});

// RSVP, or update your RSVP/profile. Organizers are accepted right away.
export const rsvp = mutation({
  args: {
    ...profileFields,
    memoIdea: v.optional(v.string()),
    aiAlong: v.optional(aiAlong),
  },
  handler: async (ctx, args) => {
    const viewer = await getViewer(ctx);
    if (!viewer) throw new ConvexError("Sign in first.");
    const name = args.name.trim();
    if (!name) throw new ConvexError("Add your name.");
    const fields = {
      name,
      affiliation: args.affiliation?.trim() || undefined,
      bio: args.bio?.trim() || undefined,
      url: args.url?.trim() || undefined,
      memoIdea: args.memoIdea?.trim() || undefined,
      aiAlong: args.aiAlong,
    };
    if (viewer.profile) {
      await ctx.db.patch(viewer.profile._id, fields);
      return viewer.profile._id;
    }
    const id = await ctx.db.insert("profiles", {
      ...fields,
      email: viewer.email,
      image: viewer.user.image ?? undefined,
      status: viewer.isAdmin ? "accepted" : "requested",
    });
    await welcome(ctx, id);
    return id;
  },
});

// Organizers get an accepted profile as soon as they sign in, so they can edit
// and show up on /people without filling in the RSVP form.
export const claimOrganizer = mutation({
  args: {},
  handler: async (ctx) => {
    const viewer = await getViewer(ctx);
    if (!viewer?.isAdmin) return null;
    if (viewer.profile) {
      if (viewer.profile.status !== "accepted") {
        await ctx.db.patch(viewer.profile._id, { status: "accepted" });
        await welcome(ctx, viewer.profile._id);
      }
      return viewer.profile._id;
    }
    const id = await ctx.db.insert("profiles", {
      email: viewer.email,
      name: viewer.user.name?.trim() || viewer.email.split("@")[0],
      image: viewer.user.image ?? undefined,
      status: "accepted",
    });
    await welcome(ctx, id);
    return id;
  },
});

// Organizer view of every RSVP, including emails and notes.
export const allForAdmin = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await getViewer(ctx);
    if (!viewer?.isAdmin) return null;
    const rows = await ctx.db.query("profiles").collect();
    return rows.filter((p) => !p.bot);
  },
});

export const setStatus = mutation({
  args: { id: v.id("profiles"), status: rsvpStatus },
  handler: async (ctx, { id, status }) => {
    await requireAdmin(ctx);
    const before = await ctx.db.get(id);
    await ctx.db.patch(id, { status });
    if (status === "accepted" && before?.status !== "accepted") await welcome(ctx, id);
  },
});

// Organizers can invite by email; the person is accepted once they sign in with it.
export const invite = mutation({
  args: { email: v.string(), name: v.string() },
  handler: async (ctx, { email, name }) => {
    await requireAdmin(ctx);
    const lower = email.trim().toLowerCase();
    const existing = await profileByEmail(ctx, lower);
    if (existing) {
      await ctx.db.patch(existing._id, { status: "accepted" });
      if (existing.status !== "accepted") await welcome(ctx, existing._id);
      return existing._id;
    }
    const id = await ctx.db.insert("profiles", {
      email: lower,
      name: name.trim() || lower,
      status: "accepted",
    });
    await welcome(ctx, id);
    return id;
  },
});
