import { ConvexError, v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import { aiAlong, attending, rsvpStatus } from "./schema";
import { welcome } from "./lib/bot";
import { publicProfile } from "./lib/profiles";
import { getViewer, requireAdmin } from "./lib/viewer";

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
      invite: viewer.invite ? { name: viewer.invite.name } : null,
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

// Who's coming, for /people: accepted people who said yes or maybe. Invitees who haven't
// answered are listed separately (invites.publicList); people who said no aren't listed.
export const people = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("profiles")
      .withIndex("by_status", (q) => q.eq("status", "accepted"))
      .collect();
    return rows
      .filter((p) => !p.bot && p.attending !== "no" && (p.attending || !p.invited))
      .map((p) => ({ ...publicProfile(p), attending: p.attending ?? "yes" }))
      .sort(
        (a, b) =>
          Number(a.attending === "maybe") - Number(b.attending === "maybe") ||
          a.name.localeCompare(b.name),
      );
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
      status: viewer.isAdmin || viewer.invite ? "accepted" : "requested",
      invited: viewer.invite ? true : undefined,
      attending: "yes",
    });
    await welcome(ctx, id);
    return id;
  },
});

// Organizers and invitees get an accepted profile as soon as they sign in, so they can take
// part (and organizers show up on /people) without filling in the RSVP form. Invitees are
// prefilled from the whitelist; they're welcomed in #general once they answer yes or maybe.
export const claim = mutation({
  args: {},
  handler: async (ctx) => {
    const viewer = await getViewer(ctx);
    if (!viewer) return null;
    const { profile, invite, isAdmin } = viewer;
    if (!isAdmin && !invite) return profile?._id ?? null;
    if (profile) {
      // An organizer's decline of an invitee sticks; an open request is accepted.
      if (profile.status === "requested" || (isAdmin && profile.status !== "accepted")) {
        await ctx.db.patch(profile._id, {
          status: "accepted",
          invited: invite ? true : undefined,
        });
        if (isAdmin || (profile.attending && profile.attending !== "no"))
          await welcome(ctx, profile._id);
      }
      return profile._id;
    }
    return await createAccepted(ctx, viewer);
  },
});

async function createAccepted(
  ctx: MutationCtx,
  viewer: NonNullable<Awaited<ReturnType<typeof getViewer>>>,
) {
  const { invite, isAdmin } = viewer;
  const id = await ctx.db.insert("profiles", {
    email: viewer.email,
    name: invite?.name || viewer.user.name?.trim() || viewer.email.split("@")[0],
    affiliation: invite?.affiliation,
    image: viewer.user.image ?? undefined,
    status: "accepted",
    invited: invite ? true : undefined,
  });
  if (isAdmin) await welcome(ctx, id);
  return id;
}

// An invitee's (or anyone accepted's) yes / maybe / no.
export const setAttending = mutation({
  args: { attending },
  handler: async (ctx, { attending }) => {
    const viewer = await getViewer(ctx);
    if (!viewer) throw new ConvexError("Sign in first.");
    let id = viewer.profile?._id;
    if (!id) {
      if (!viewer.invite && !viewer.isAdmin)
        throw new ConvexError("You're not on the invite list. Request an invite instead.");
      id = await createAccepted(ctx, viewer);
    }
    await ctx.db.patch(id, { attending });
    if (attending !== "no") await welcome(ctx, id);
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

// Set people's profile photos from the CLI, e.g. images hosted in public/avatars:
// bunx convex run profiles:setImages '{"images":[{"id":"…","image":"https://cooperate.bot/avatars/x.jpg"}]}'
export const setImages = internalMutation({
  args: { images: v.array(v.object({ id: v.id("profiles"), image: v.string() })) },
  handler: async (ctx, { images }) => {
    for (const { id, image } of images) await ctx.db.patch(id, { image });
  },
});
