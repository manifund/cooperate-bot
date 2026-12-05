import { ConvexError, v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { insertMessage } from "./lib/bot";
import { BOT_NAME, mentionsBot } from "./lib/improve";
import { loadProfiles } from "./lib/profiles";
import { getViewer, requireParticipant } from "./lib/viewer";
import { requireOwnUploads } from "./files";
import { startFromMessage } from "./improvements";

export const channels = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("channels").collect();
    return rows.sort((a, b) => a.order - b.order);
  },
});

// Authors for a list of messages. The bot shows as "bot".
async function withAuthors(ctx: QueryCtx, rows: Doc<"messages">[]) {
  const people = await loadProfiles(
    ctx,
    rows.map((m) => m.authorId),
  );
  return await Promise.all(
    rows.map(async (m) => {
      const author = people.get(m.authorId) ?? null;
      const imageUrls = m.images?.length
        ? (await Promise.all(m.images.map((id) => ctx.storage.getUrl(id)))).filter(
            (u): u is string => !!u,
          )
        : [];
      return {
        ...m,
        author: author?.bot ? { ...author, name: BOT_NAME } : author,
        imageUrls,
      };
    }),
  );
}

// The latest top-level messages in a channel, oldest first. Chat is publicly readable.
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
      .withIndex("by_channel_parent", (q) =>
        q.eq("channelId", channel._id).eq("parentId", undefined),
      )
      .order("desc")
      .take(200);
    return { channel, messages: await withAuthors(ctx, rows.reverse()) };
  },
});

// A thread: its first message and every reply, oldest first.
export const thread = query({
  args: { id: v.string() },
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId("messages", args.id);
    const root = id && (await ctx.db.get(id));
    if (!root || root.parentId) return null;
    const replies = await ctx.db
      .query("messages")
      .withIndex("by_parent", (q) => q.eq("parentId", root._id))
      .take(500);
    const [first, ...rest] = await withAuthors(ctx, [root, ...replies]);
    return { root: first, replies: rest };
  },
});

export const send = mutation({
  args: {
    channelId: v.id("channels"),
    body: v.string(),
    parentId: v.optional(v.id("messages")),
    images: v.optional(v.array(v.id("_storage"))),
  },
  handler: async (ctx, { channelId, body, parentId, images }) => {
    const me = await requireParticipant(ctx);
    const text = body.trim();
    if (!text && !images?.length) return null;
    if (text.length > 8000) throw new ConvexError("That message is too long.");
    if (images && images.length > 10) throw new ConvexError("Attach up to 10 images at a time.");
    if (images?.length) await requireOwnUploads(ctx, me._id, images);
    if (parentId) {
      const parent = await ctx.db.get(parentId);
      if (!parent || parent.channelId !== channelId || parent.parentId)
        throw new ConvexError("That thread is gone.");
    }
    const messageId = await insertMessage(ctx, {
      channelId,
      authorId: me._id,
      body: text,
      parentId,
      ...(images?.length ? { images } : {}),
    });
    if (mentionsBot(text)) {
      const viewer = await getViewer(ctx);
      await startFromMessage(ctx, {
        profile: me,
        isAdmin: !!viewer?.isAdmin,
        channelId,
        messageId,
        parentId,
        text,
      });
    }
    return messageId;
  },
});

export const remove = mutation({
  args: { id: v.id("messages") },
  handler: async (ctx, { id }) => {
    const me = await requireParticipant(ctx);
    const m = await ctx.db.get(id);
    if (!m || m.authorId !== me._id) return;
    await ctx.db.delete(id);
    for (const storageId of m.images ?? []) {
      await ctx.storage.delete(storageId);
      const row = await ctx.db
        .query("uploads")
        .withIndex("by_storage", (q) => q.eq("storageId", storageId))
        .unique();
      if (row) await ctx.db.delete(row._id);
    }
    if (m.parentId) {
      const parent = await ctx.db.get(m.parentId);
      if (parent)
        await ctx.db.patch(parent._id, {
          replyCount: Math.max(0, (parent.replyCount ?? 1) - 1),
        });
    }
  },
});
