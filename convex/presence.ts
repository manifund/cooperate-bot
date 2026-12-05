import { ConvexError, v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { getViewer } from "./lib/viewer";

// Presence: who's on a page right now, and where their cursor is. Each open tab upserts one
// row (keyed by a random session id) with its full state: on arrival, on every cursor move
// (throttled by the client), and as a heartbeat. See lib/presence.ts for the client side.

const HEARTBEAT_MS = 15_000; // lib/presence.ts beats this often
const STALE_MS = 3 * HEARTBEAT_MS;

const cursor = v.object({
  kind: v.union(v.literal("caret"), v.literal("pointer")),
  from: v.number(),
  to: v.number(),
});

export const update = mutation({
  args: {
    room: v.string(),
    session: v.string(),
    cursor: v.optional(cursor),
    typing: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (args.room.length > 120 || args.session.length > 64 || (args.typing?.length ?? 0) > 64)
      throw new ConvexError("Bad presence update.");
    const viewer = await getViewer(ctx);
    const who = viewer?.profile?._id ?? viewer?.user._id;
    const fields = {
      room: args.room,
      who,
      name: viewer ? (viewer.profile?.name ?? viewer.user.name) : undefined,
      image: viewer ? (viewer.profile?.image ?? viewer.user.image ?? undefined) : undefined,
      // Only people with a name get a cursor or a typing line.
      cursor: who ? args.cursor : undefined,
      typing: who ? args.typing : undefined,
      lastSeen: Date.now(),
    };
    const row = await ctx.db
      .query("presence")
      .withIndex("by_session", (q) => q.eq("session", args.session))
      .unique();
    if (row) await ctx.db.patch(row._id, fields);
    else await ctx.db.insert("presence", { ...fields, session: args.session });
  },
});

export const leave = mutation({
  args: { session: v.string() },
  handler: async (ctx, { session }) => {
    const row = await ctx.db
      .query("presence")
      .withIndex("by_session", (q) => q.eq("session", session))
      .unique();
    if (row) await ctx.db.delete(row._id);
  },
});

// Everyone in a room. Public, like the rest of the site.
export const list = query({
  args: { room: v.string() },
  handler: async (ctx, { room }) => {
    const rows = await ctx.db
      .query("presence")
      .withIndex("by_room", (q) => q.eq("room", room).gt("lastSeen", Date.now() - STALE_MS))
      .take(200);
    return rows.map((r) => ({
      session: r.session,
      who: r.who,
      name: r.name,
      image: r.image,
      cursor: r.cursor,
      typing: r.typing,
    }));
  },
});

// Named people in every room under a prefix ("chat:"), for the channel list.
export const rooms = query({
  args: { prefix: v.string() },
  handler: async (ctx, { prefix }) => {
    const since = Date.now() - STALE_MS;
    const rows = await ctx.db
      .query("presence")
      .withIndex("by_room", (q) => q.gte("room", prefix).lt("room", prefix + "\uffff"))
      .take(500);
    const out: Record<string, { who: string; name: string; image?: string }[]> = {};
    for (const r of rows) {
      if (!r.who || !r.name || r.lastSeen < since) continue;
      const people = (out[r.room] ??= []);
      const person = { who: r.who, name: r.name, image: r.image };
      const i = people.findIndex((p) => p.who === r.who);
      if (i === -1) people.push(person);
      else people[i] = person;
    }
    return out;
  },
});

// Tabs that closed without saying goodbye.
export const sweep = internalMutation({
  args: {},
  handler: async (ctx) => {
    const stale = await ctx.db
      .query("presence")
      .withIndex("by_seen", (q) => q.lt("lastSeen", Date.now() - STALE_MS))
      .take(500);
    await Promise.all(stale.map((r) => ctx.db.delete(r._id)));
  },
});
