import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { insertMessage } from "./lib/bot";
import { AUTO_REPLY_CHANNELS, BOT_NAME, mentionsBot } from "./lib/improve";
import { loadProfiles } from "./lib/profiles";
import { getViewer, requireParticipant } from "./lib/viewer";
import { requireOwnUploads } from "./files";
import { checkEmoji } from "./lib/reacts";
import { internal } from "./_generated/api";
import { startFromMessage } from "./improvements";
import { notifyChat } from "./notifications";

export const channels = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("channels").collect();
    // #general comes first, then #site, whatever order the live rows were seeded in.
    const rank = (c: Doc<"channels">) =>
      c.slug === "general" ? -2 : c.slug === "site" ? -1 : c.order;
    return rows.sort((a, b) => rank(a) - rank(b));
  },
});

// Every message's emoji reactions, keyed by message id.
export async function messageReactions(ctx: QueryCtx, ids: Id<"messages">[]) {
  const lists = await Promise.all(
    ids.map((id) =>
      ctx.db
        .query("messageReactions")
        .withIndex("by_message", (q) => q.eq("messageId", id))
        .collect(),
    ),
  );
  return new Map(ids.map((id, i) => [id, lists[i]]));
}

// Authors (and reactions) for a list of messages. The bot shows as "bot".
async function withAuthors(ctx: QueryCtx, rows: Doc<"messages">[]) {
  const reactions = await messageReactions(
    ctx,
    rows.map((m) => m._id),
  );
  const people = await loadProfiles(ctx, [
    ...rows.map((m) => m.authorId),
    ...[...reactions.values()].flat().map((r) => r.profileId),
  ]);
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
        reactions: (reactions.get(m._id) ?? []).map((r) => {
          const who = people.get(r.profileId);
          return {
            emoji: r.emoji,
            profileId: r.profileId,
            name: who?.bot ? BOT_NAME : (who?.name ?? "Someone"),
          };
        }),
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
  handler: async (ctx, args) => {
    const me = await requireParticipant(ctx);
    const viewer = await getViewer(ctx);
    return await sendMessage(ctx, me, !!viewer?.isAdmin, args);
  },
});

// Posts as `me`, from the chat box or from an agent over MCP (convex/agentTools.ts, which
// sets agentName). The caller checks that `me` can take part.
export async function sendMessage(
  ctx: MutationCtx,
  me: Doc<"profiles">,
  isAdmin: boolean,
  {
    channelId,
    body,
    parentId,
    images,
  }: {
    channelId: Id<"channels">;
    body: string;
    parentId?: Id<"messages">;
    images?: Id<"_storage">[];
  },
  agentName?: string,
) {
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
    ...(agentName ? { agentName } : {}),
  });
  const message = await ctx.db.get(messageId);
  if (message) await notifyChat(ctx, message, me);
  // The bot doesn't answer itself.
  if (mentionsBot(text) && !me.bot)
    await startFromMessage(ctx, {
      profile: me,
      isAdmin,
      channelId,
      messageId,
      parentId,
      text,
    });
  else if (text && !me.bot) {
    // In some channels the bot also answers messages that seem meant for it without @bot.
    const channel = await ctx.db.get(channelId);
    if (channel && AUTO_REPLY_CHANNELS.includes(channel.slug))
      await ctx.scheduler.runAfter(0, internal.improvements.checkAddressed, {
        messageId,
        isAdmin,
      });
  }
  return messageId;
}

export const remove = mutation({
  args: { id: v.id("messages") },
  handler: async (ctx, { id }) => {
    const me = await requireParticipant(ctx);
    const m = await ctx.db.get(id);
    if (!m || m.authorId !== me._id) return;
    await ctx.db.delete(id);
    for (const r of (await messageReactions(ctx, [id])).get(id) ?? []) await ctx.db.delete(r._id);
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

// Add or take back one emoji reaction. Also used by agents over MCP (convex/agentTools.ts).
export async function toggleMessageReaction(
  ctx: MutationCtx,
  profileId: Id<"profiles">,
  messageId: Id<"messages">,
  raw: string,
) {
  const emoji = checkEmoji(raw);
  if (!(await ctx.db.get(messageId))) throw new ConvexError("Message not found.");
  const existing = await ctx.db
    .query("messageReactions")
    .withIndex("by_message_profile_emoji", (q) =>
      q.eq("messageId", messageId).eq("profileId", profileId).eq("emoji", emoji),
    )
    .unique();
  if (existing) {
    await ctx.db.delete(existing._id);
    return { emoji, added: false };
  }
  const count = (
    await ctx.db
      .query("messageReactions")
      .withIndex("by_message", (q) => q.eq("messageId", messageId))
      .collect()
  ).length;
  if (count >= 200) throw new ConvexError("That message has enough reactions.");
  await ctx.db.insert("messageReactions", { messageId, profileId, emoji });
  return { emoji, added: true };
}

export const toggleReaction = mutation({
  args: { messageId: v.id("messages"), emoji: v.string() },
  handler: async (ctx, { messageId, emoji }) => {
    const me = await requireParticipant(ctx);
    await toggleMessageReaction(ctx, me._id, messageId, emoji);
  },
});
