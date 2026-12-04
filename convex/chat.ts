import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { loadProfiles } from "./lib/profiles";
import { requireParticipant } from "./lib/viewer";

export const channels = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("channels").collect();
    return rows.sort((a, b) => a.order - b.order);
  },
});

// The latest messages in a channel, oldest first. Chat is publicly readable.
export const messages = query({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const channel = await ctx.db
      .query("channels")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .unique();
    if (!channel) return null;
    const rows = await ctx.db
      .query("messages")
      .withIndex("by_channel", (q) => q.eq("channelId", channel._id))
      .order("desc")
      .take(200);
    const people = await loadProfiles(
      ctx,
      rows.map((m) => m.authorId),
    );
    return {
      channel,
      messages: rows.reverse().map((m) => ({
        ...m,
        author: people.get(m.authorId) ?? null,
      })),
    };
  },
});

export const send = mutation({
  args: { channelId: v.id("channels"), body: v.string() },
  handler: async (ctx, { channelId, body }) => {
    const me = await requireParticipant(ctx);
    const text = body.trim();
    if (!text) return;
    if (text.length > 8000) throw new ConvexError("That message is too long.");
    await ctx.db.insert("messages", { channelId, authorId: me._id, body: text });
  },
});

export const remove = mutation({
  args: { id: v.id("messages") },
  handler: async (ctx, { id }) => {
    const me = await requireParticipant(ctx);
    const m = await ctx.db.get(id);
    if (m && m.authorId === me._id) await ctx.db.delete(id);
  },
});
