import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { query } from "./_generated/server";
import { BOT_NAME } from "./lib/improve";
import { loadProfiles } from "./lib/profiles";
import { getViewer } from "./lib/viewer";
import { isAuthor } from "./memos";

// The ⌘K palette (components/command-palette.tsx). `index` is everything small enough to
// filter on the client as you type: memo titles, people, channels. `text` searches inside memo
// bodies and chat messages with Convex full-text search, for the results that show up below.

export const index = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await getViewer(ctx);
    const memos = (await ctx.db.query("memos").collect()).filter(
      (m) => m.status !== "draft" || isAuthor(m, viewer?.profile?._id),
    );
    const authors = await loadProfiles(
      ctx,
      memos.map((m) => m.authorId),
    );
    const people = await ctx.db
      .query("profiles")
      .withIndex("by_status", (q) => q.eq("status", "accepted"))
      .collect();
    const channels = await ctx.db.query("channels").collect();
    return {
      memos: memos.map((m) => ({
        _id: m._id,
        slug: m.home ? "home" : (m.slug ?? m._id),
        title: m.title,
        home: !!m.home,
        draft: m.status === "draft",
        author: m.sourceAuthor ?? authors.get(m.authorId)?.name ?? null,
        mirror: !!m.sourceUrl,
        updatedAt: m.updatedAt,
      })),
      people: people
        .filter((p) => !p.bot)
        .map((p) => ({
          _id: p._id,
          name: p.name,
          affiliation: p.affiliation ?? null,
          image: p.image ?? null,
        })),
      channels: channels
        .sort((a, b) => a.order - b.order)
        .map((c) => ({ _id: c._id, slug: c.slug, name: c.name, description: c.description })),
    };
  },
});

// A window of `text` around the first query word it contains.
function snippet(text: string, q: string, width = 140) {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= width) return flat;
  const lower = flat.toLowerCase();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const at = Math.min(...words.map((w) => lower.indexOf(w)).filter((i) => i >= 0), Infinity);
  if (!isFinite(at) || at < width / 3)
    return flat.slice(0, width) + (flat.length > width ? "…" : "");
  const start = flat.lastIndexOf(" ", at - width / 3) + 1;
  const out = flat.slice(start, start + width);
  return "…" + out + (start + width < flat.length ? "…" : "");
}

export const text = query({
  args: { q: v.string() },
  handler: async (ctx, { q }) => {
    const term = q.trim().slice(0, 200);
    if (term.length < 2) return { memos: [], messages: [] };
    const viewer = await getViewer(ctx);

    const memoHits = (
      await ctx.db
        .query("memos")
        .withSearchIndex("search_text", (s) => s.search("text", term))
        .take(12)
    ).filter((m) => m.status !== "draft" || isAuthor(m, viewer?.profile?._id));

    const messageHits = await ctx.db
      .query("messages")
      .withSearchIndex("search_body", (s) => s.search("body", term))
      .take(12);
    const people = await loadProfiles(
      ctx,
      messageHits.map((m) => m.authorId),
    );
    const channels = new Map<string, Doc<"channels"> | null>();
    for (const m of messageHits)
      if (!channels.has(m.channelId)) channels.set(m.channelId, await ctx.db.get(m.channelId));

    return {
      memos: memoHits.slice(0, 8).map((m) => ({
        _id: m._id,
        slug: m.home ? "home" : (m.slug ?? m._id),
        title: m.title,
        snippet: snippet(m.text, term),
      })),
      messages: messageHits.flatMap((m) => {
        const channel = channels.get(m.channelId);
        if (!channel) return [];
        const author = people.get(m.authorId);
        return [
          {
            _id: m._id,
            channel: channel.slug,
            // Replies open their thread; top-level messages open as a thread of their own.
            thread: m.parentId ?? m._id,
            author: author?.bot ? BOT_NAME : (author?.name ?? "Someone"),
            agentName: m.agentName ?? null,
            at: m._creationTime,
            snippet: snippet(m.body, term),
          },
        ];
      }),
    };
  },
});
