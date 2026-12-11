import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { deleteSyncDoc, ensureSyncDoc } from "./collab";
import { loadProfiles, type PublicProfile } from "./lib/profiles";
import { getViewer, isAdminEmail, requireParticipant } from "./lib/viewer";
import { isSitePage } from "../lib/memo-path";
import { checkMemoReact } from "./lib/reacts";
import { clearTarget, notifyComment } from "./notifications";

export const EMPTY_DOC = JSON.stringify({ type: "doc", content: [{ type: "paragraph" }] });

const isDraft = (m: Doc<"memos">) => m.status === "draft";

// Everyone credited on a memo. Older memos have only authorId.
export const authorIdsOf = (m: Doc<"memos">) => m.authorIds ?? [m.authorId];
export const isAuthor = (m: Doc<"memos">, id: Id<"profiles"> | undefined) =>
  !!id && authorIdsOf(m).includes(id);

const MAX_AUTHORS = 10;

// Replaces a memo's author list. Organizers can set it to anyone; an author can add people
// and take themselves off, but not take off another person. The bot counts as no one, so a
// memo it holds (a stub, or one it drafted for someone) can be handed over by the bot itself.
export async function setMemoAuthors(
  ctx: MutationCtx,
  memo: Doc<"memos">,
  by: { profileId: Id<"profiles">; isAdmin: boolean },
  ids: Id<"profiles">[],
) {
  if (isSitePage(memo)) throw new ConvexError("Site pages don't have authors.");
  if (memo.sourceUrl) throw new ConvexError("Mirrors are credited to their original author.");
  const current = authorIdsOf(memo);
  if (!by.isAdmin && !current.includes(by.profileId))
    throw new ConvexError("Only its authors and organizers can change who wrote a memo.");
  const next = [...new Set(ids)];
  if (!next.length) throw new ConvexError("A memo needs at least one author.");
  if (next.length > MAX_AUTHORS) throw new ConvexError(`At most ${MAX_AUTHORS} authors.`);
  for (const id of next) {
    const p = await ctx.db.get(id);
    if (!p || p.bot || !(p.status === "accepted" || isAdminEmail(p.email)))
      throw new ConvexError("Authors have to be accepted attendees.");
  }
  if (!by.isAdmin)
    for (const id of current) {
      if (id === by.profileId || next.includes(id)) continue;
      const p = await ctx.db.get(id);
      if (p && !p.bot) throw new ConvexError("Only organizers can take someone else off a memo.");
    }
  await ctx.db.patch(memo._id, { authorIds: next, authorId: next[0] });
  return next;
}

// Whether a memo has no person credited yet: a seeded stub, or a memo the bot started.
async function heldByBot(ctx: QueryCtx, m: Doc<"memos">) {
  const people = await Promise.all(authorIdsOf(m).map((id) => ctx.db.get(id)));
  return people.every((p) => !p || p.bot);
}

export function slugify(title: string) {
  return (
    title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/[\s_-]+/g, "-")
      .slice(0, 60) || "memo"
  );
}

export async function uniqueSlug(ctx: QueryCtx, title: string) {
  const base = slugify(title);
  for (let i = 1; ; i++) {
    const slug = i === 1 ? base : `${base}-${i}`;
    const taken = await ctx.db
      .query("memos")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .first();
    if (!taken) return slug;
  }
}

// By slug, or by id for links made before slugs.
export async function findMemo(ctx: QueryCtx, slugOrId: string) {
  // /memos/home is where organizers edit the homepage memo.
  if (slugOrId === "home") {
    const home = (await ctx.db.query("memos").collect()).find((m) => m.home);
    if (home) return home;
  }
  const bySlug = await ctx.db
    .query("memos")
    .withIndex("by_slug", (q) => q.eq("slug", slugOrId))
    .first();
  if (bySlug) return bySlug;
  const id = ctx.db.normalizeId("memos", slugOrId);
  return id ? await ctx.db.get(id) : null;
}

// The sidebar and index: numbered memos in order, then mirrors, then the rest.
// Drafts show only to their author.
export const list = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await getViewer(ctx);
    const all = await ctx.db.query("memos").collect();
    const visible = all.filter((m) => !isDraft(m) || isAuthor(m, viewer?.profile?._id));
    const authors = await loadProfiles(ctx, visible.flatMap(authorIdsOf));
    const rows = await Promise.all(
      visible.map(async (m) => {
        const comments = await ctx.db
          .query("memoComments")
          .withIndex("by_memo", (q) => q.eq("memoId", m._id))
          .collect();
        return {
          _id: m._id,
          slug: m.slug ?? m._id,
          number: m.number,
          home: !!m.home,
          page: m.page,
          draft: isDraft(m),
          title: m.title,
          excerpt: m.text.slice(0, 280),
          words: m.text.split(/\s+/).filter(Boolean).length,
          sourceUrl: m.sourceUrl,
          sourceAuthor: m.sourceAuthor,
          updatedAt: m.updatedAt,
          author: authors.get(m.authorId) ?? null,
          authors: credited(authorIdsOf(m), authors),
          commentCount: comments.length,
        };
      }),
    );
    const group = (r: (typeof rows)[number]) =>
      r.draft ? 0 : r.home ? 1 : r.page ? 2 : r.number !== undefined ? 3 : r.sourceUrl ? 4 : 5;
    return rows.sort(
      (a, b) =>
        group(a) - group(b) || (a.number ?? 0) - (b.number ?? 0) || b.updatedAt - a.updatedAt,
    );
  },
});

export const get = query({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const memo = await findMemo(ctx, slug);
    if (!memo) return null;
    const people = await loadProfiles(ctx, [...authorIdsOf(memo), memo.updatedBy]);
    return {
      ...memo,
      slug: memo.slug ?? memo._id,
      draft: isDraft(memo),
      author: people.get(memo.authorId) ?? null,
      authors: credited(authorIdsOf(memo), people),
      editor: people.get(memo.updatedBy) ?? null,
    };
  },
});

// The people credited, in order, leaving out the bot.
function credited(ids: Id<"profiles">[], people: Map<Id<"profiles">, PublicProfile>) {
  return ids.map((id) => people.get(id)).filter((p): p is PublicProfile => !!p && !p.bot);
}

// Memo 00, the homepage.
export const home = query({
  args: {},
  handler: async (ctx) => {
    const memo = (await ctx.db.query("memos").collect()).find((m) => m.home);
    if (!memo) return null;
    return {
      ...memo,
      slug: memo.slug ?? memo._id,
      draft: false,
      author: null,
      authors: [],
      editor: null,
    };
  },
});

// A site page that is a memo, like /schedule.
export const page = query({
  args: { name: v.string() },
  handler: async (ctx, { name }) => {
    const memo = (await ctx.db.query("memos").collect()).find((m) => m.page === name);
    if (!memo) return null;
    return {
      ...memo,
      slug: memo.slug ?? memo._id,
      draft: false,
      author: null,
      authors: [],
      editor: null,
    };
  },
});

export const create = mutation({
  args: { title: v.string() },
  handler: async (ctx, { title }) => {
    const me = await requireParticipant(ctx);
    const clean = title.trim();
    if (!clean) throw new ConvexError("Give your memo a title.");
    const slug = await uniqueSlug(ctx, clean);
    const id = await ctx.db.insert("memos", {
      title: clean,
      slug,
      status: "draft",
      authorId: me._id,
      body: EMPTY_DOC,
      text: "",
      updatedAt: Date.now(),
      updatedBy: me._id,
    });
    await ensureSyncDoc(ctx, id, EMPTY_DOC);
    return slug;
  },
});

// Publishing gives the memo the next number and puts it in everyone's sidebar.
export const publish = mutation({
  args: { id: v.id("memos") },
  handler: async (ctx, { id }) => {
    const me = await requireParticipant(ctx);
    const viewer = await getViewer(ctx);
    const memo = await ctx.db.get(id);
    if (!memo) throw new ConvexError("Memo not found.");
    if (!isAuthor(memo, me._id) && !viewer?.isAdmin)
      throw new ConvexError("Only its authors can publish this memo.");
    const numbers = (await ctx.db.query("memos").collect()).map((m) => m.number ?? -1);
    await ctx.db.patch(id, {
      status: "published",
      number: memo.number ?? Math.max(0, ...numbers) + 1,
    });
  },
});

// The authors box on a memo (components/memo/authors.tsx).
export const setAuthors = mutation({
  args: { id: v.id("memos"), authorIds: v.array(v.id("profiles")) },
  handler: async (ctx, { id, authorIds }) => {
    const me = await requireParticipant(ctx);
    const viewer = await getViewer(ctx);
    const memo = await ctx.db.get(id);
    if (!memo) throw new ConvexError("Memo not found.");
    await setMemoAuthors(ctx, memo, { profileId: me._id, isAdmin: !!viewer?.isAdmin }, authorIds);
  },
});

// Claiming a memo no person holds yet (a stub) makes you its author.
export const claim = mutation({
  args: { id: v.id("memos") },
  handler: async (ctx, { id }) => {
    const me = await requireParticipant(ctx);
    const memo = await ctx.db.get(id);
    if (!memo || isSitePage(memo) || memo.sourceUrl) throw new ConvexError("Memo not found.");
    if (!(await heldByBot(ctx, memo))) throw new ConvexError("Someone has already claimed this.");
    await ctx.db.patch(id, { authorIds: [me._id], authorId: me._id });
  },
});

// Renames a memo. Bodies are edited live through convex/collab.ts.
export const save = mutation({
  args: { id: v.id("memos"), title: v.string() },
  handler: async (ctx, { id, title }) => {
    const me = await requireParticipant(ctx);
    const memo = await ctx.db.get(id);
    if (!memo) throw new ConvexError("Memo not found.");
    if (isSitePage(memo) && !(await getViewer(ctx))?.isAdmin)
      throw new ConvexError("Only organizers can edit this page.");
    if (!title.trim()) return;
    await ctx.db.patch(id, { title: title.trim(), updatedAt: Date.now(), updatedBy: me._id });
  },
});

export const remove = mutation({
  args: { id: v.id("memos") },
  handler: async (ctx, { id }) => {
    const me = await requireParticipant(ctx);
    const viewer = await getViewer(ctx);
    const memo = await ctx.db.get(id);
    if (!memo || isSitePage(memo)) return;
    if (!isAuthor(memo, me._id) && !viewer?.isAdmin)
      throw new ConvexError("Only its authors can delete a memo.");
    for (const table of ["memoComments", "reactions"] as const) {
      const rows = await ctx.db
        .query(table)
        .withIndex("by_memo", (q) => q.eq("memoId", id))
        .collect();
      await Promise.all(rows.map((r) => ctx.db.delete(r._id)));
    }
    await deleteSyncDoc(ctx, id);
    await ctx.db.delete(id);
  },
});

// Comments (inline and general) and reactions for one memo.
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
        kind: r.emoji,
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
    return await addComment(ctx, me._id, args);
  },
});

// Also used by agents over MCP (convex/agentTools.ts), which set agentName.
export async function addComment(
  ctx: MutationCtx,
  authorId: Id<"profiles">,
  args: {
    memoId: Id<"memos">;
    body: string;
    anchorId?: string;
    quote?: string;
    parentId?: Id<"memoComments">;
  },
  agentName?: string,
) {
  const body = args.body.trim();
  if (!body) throw new ConvexError("Write something first.");
  if (body.length > 8000) throw new ConvexError("That comment is too long.");
  let anchorId = args.anchorId;
  if (args.parentId) {
    const parent = await ctx.db.get(args.parentId);
    if (!parent || parent.memoId !== args.memoId) throw new ConvexError("Comment not found.");
    anchorId = parent.anchorId; // replies stay in their thread
  }
  const id = await ctx.db.insert("memoComments", {
    memoId: args.memoId,
    authorId,
    body,
    anchorId,
    quote: args.parentId ? undefined : args.quote?.slice(0, 500),
    parentId: args.parentId,
    ...(agentName ? { agentName } : {}),
  });
  const comment = await ctx.db.get(id);
  if (comment) await notifyComment(ctx, comment, agentName);
  return id;
}

export const setResolved = mutation({
  args: { id: v.id("memoComments"), resolved: v.boolean() },
  handler: async (ctx, { id, resolved }) => {
    await requireParticipant(ctx);
    await ctx.db.patch(id, { resolved });
    if (resolved) await clearTarget(ctx, id);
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
    kind: v.string(), // a named react (REACT_KINDS) or an emoji
  },
  handler: async (ctx, { memoId, commentId, kind: raw }) => {
    const me = await requireParticipant(ctx);
    const kind = checkMemoReact(raw.trim());
    const existing = await ctx.db
      .query("reactions")
      .withIndex("by_target_profile_emoji", (q) =>
        q
          .eq("memoId", memoId)
          .eq("commentId", commentId as Id<"memoComments"> | undefined)
          .eq("profileId", me._id)
          .eq("emoji", kind),
      )
      .unique();
    if (existing) await ctx.db.delete(existing._id);
    else
      await ctx.db.insert("reactions", {
        memoId,
        commentId,
        profileId: me._id,
        emoji: kind,
      });
  },
});
