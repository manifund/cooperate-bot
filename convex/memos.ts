import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { loadProfiles } from "./lib/profiles";
import { getViewer, requireParticipant } from "./lib/viewer";

const EMPTY_DOC = JSON.stringify({ type: "doc", content: [{ type: "paragraph" }] });

// The forum listing: newest activity first, with comment counts.
export const list = query({
  args: {},
  handler: async (ctx) => {
    const memos = await ctx.db
      .query("memos")
      .withIndex("by_updated")
      .order("desc")
      .collect();
    const authors = await loadProfiles(
      ctx,
      memos.map((m) => m.authorId),
    );
    return await Promise.all(
      memos.map(async (m) => {
        const comments = await ctx.db
          .query("memoComments")
          .withIndex("by_memo", (q) => q.eq("memoId", m._id))
          .collect();
        return {
          _id: m._id,
          _creationTime: m._creationTime,
          title: m.title,
          excerpt: m.text.slice(0, 280),
          words: m.text.split(/\s+/).filter(Boolean).length,
          sourceUrl: m.sourceUrl,
          sourceAuthor: m.sourceAuthor,
          updatedAt: m.updatedAt,
          author: authors.get(m.authorId) ?? null,
          commentCount: comments.length,
        };
      }),
    );
  },
});

export const get = query({
  args: { id: v.string() },
  handler: async (ctx, { id }) => {
    const memoId = ctx.db.normalizeId("memos", id);
    const memo = memoId ? await ctx.db.get(memoId) : null;
    if (!memo) return null;
    const people = await loadProfiles(ctx, [memo.authorId, memo.updatedBy]);
    return {
      ...memo,
      author: people.get(memo.authorId) ?? null,
      editor: people.get(memo.updatedBy) ?? null,
    };
  },
});

export const create = mutation({
  args: { title: v.string() },
  handler: async (ctx, { title }) => {
    const me = await requireParticipant(ctx);
    const clean = title.trim();
    if (!clean) throw new ConvexError("Give your memo a title.");
    return await ctx.db.insert("memos", {
      title: clean,
      authorId: me._id,
      body: EMPTY_DOC,
      text: "",
      updatedAt: Date.now(),
      updatedBy: me._id,
    });
  },
});

// Saves the whole document (last write wins), like a shared doc without live cursors.
export const save = mutation({
  args: {
    id: v.id("memos"),
    title: v.optional(v.string()),
    body: v.optional(v.string()),
    text: v.optional(v.string()),
  },
  handler: async (ctx, { id, title, body, text }) => {
    const me = await requireParticipant(ctx);
    const memo = await ctx.db.get(id);
    if (!memo) throw new ConvexError("Memo not found.");
    if (body !== undefined) JSON.parse(body); // must be a Tiptap document
    await ctx.db.patch(id, {
      ...(title?.trim() ? { title: title.trim() } : {}),
      ...(body !== undefined ? { body, text: text ?? "" } : {}),
      updatedAt: Date.now(),
      updatedBy: me._id,
    });
  },
});

export const remove = mutation({
  args: { id: v.id("memos") },
  handler: async (ctx, { id }) => {
    const me = await requireParticipant(ctx);
    const viewer = await getViewer(ctx);
    const memo = await ctx.db.get(id);
    if (!memo) return;
    if (memo.authorId !== me._id && !viewer?.isAdmin)
      throw new ConvexError("Only the author can delete a memo.");
    for (const table of ["memoComments", "reactions"] as const) {
      const rows = await ctx.db
        .query(table)
        .withIndex("by_memo", (q) => q.eq("memoId", id))
        .collect();
      await Promise.all(rows.map((r) => ctx.db.delete(r._id)));
    }
    await ctx.db.delete(id);
  },
});

// Comments (inline and bottom) and reactions for one memo.
export const discussion = query({
  args: { memoId: v.id("memos") },
  handler: async (ctx, { memoId }) => {
    const comments = await ctx.db
      .query("memoComments")
      .withIndex("by_memo", (q) => q.eq("memoId", memoId))
      .collect();
    const reactions = await ctx.db
      .query("reactions")
      .withIndex("by_memo", (q) => q.eq("memoId", memoId))
      .collect();
    const people = await loadProfiles(ctx, [
      ...comments.map((c) => c.authorId),
      ...reactions.map((r) => r.profileId),
    ]);
    return {
      comments: comments.map((c) => ({
        ...c,
        author: people.get(c.authorId) ?? null,
      })),
      reactions: reactions.map((r) => ({
        commentId: r.commentId ?? null,
        emoji: r.emoji,
        profileId: r.profileId,
        name: people.get(r.profileId)?.name ?? "Someone",
      })),
    };
  },
});

export const comment = mutation({
  args: {
    memoId: v.id("memos"),
    body: v.string(),
    anchorId: v.optional(v.string()),
    quote: v.optional(v.string()),
    parentId: v.optional(v.id("memoComments")),
  },
  handler: async (ctx, args) => {
    const me = await requireParticipant(ctx);
    const body = args.body.trim();
    if (!body) throw new ConvexError("Write something first.");
    let anchorId = args.anchorId;
    if (args.parentId) {
      const parent = await ctx.db.get(args.parentId);
      if (!parent || parent.memoId !== args.memoId)
        throw new ConvexError("Comment not found.");
      anchorId = parent.anchorId; // replies stay in their thread
    }
    return await ctx.db.insert("memoComments", {
      memoId: args.memoId,
      authorId: me._id,
      body,
      anchorId,
      quote: args.parentId ? undefined : args.quote?.slice(0, 500),
      parentId: args.parentId,
    });
  },
});

export const setResolved = mutation({
  args: { id: v.id("memoComments"), resolved: v.boolean() },
  handler: async (ctx, { id, resolved }) => {
    await requireParticipant(ctx);
    await ctx.db.patch(id, { resolved });
  },
});

export const deleteComment = mutation({
  args: { id: v.id("memoComments") },
  handler: async (ctx, { id }) => {
    const me = await requireParticipant(ctx);
    const c = await ctx.db.get(id);
    if (!c) return;
    if (c.authorId !== me._id) throw new ConvexError("Not your comment.");
    await ctx.db.delete(id);
  },
});

export const toggleReaction = mutation({
  args: {
    memoId: v.id("memos"),
    commentId: v.optional(v.id("memoComments")),
    emoji: v.string(),
  },
  handler: async (ctx, { memoId, commentId, emoji }) => {
    const me = await requireParticipant(ctx);
    if ([...emoji].length > 4) throw new ConvexError("One emoji, please.");
    const existing = await ctx.db
      .query("reactions")
      .withIndex("by_target_profile_emoji", (q) =>
        q
          .eq("memoId", memoId)
          .eq("commentId", commentId as Id<"memoComments"> | undefined)
          .eq("profileId", me._id)
          .eq("emoji", emoji),
      )
      .unique();
    if (existing) await ctx.db.delete(existing._id);
    else
      await ctx.db.insert("reactions", {
        memoId,
        commentId,
        profileId: me._id,
        emoji,
      });
  },
});
