import type { Doc, Id } from "./_generated/dataModel";
import { query } from "./_generated/server";
import { BOT_NAME } from "./lib/improve";
import { loadProfiles } from "./lib/profiles";
import { memoPath } from "../lib/memo-path";

const CONVERSATIONS = 60; // shown in #activity
const SHOWN = 3; // latest comments shown per conversation

// #activity: the latest memo comment discussions across the site, oldest first like a
// channel. Each item is one discussion (a comment and its replies) on a published memo.
export const feed = query({
  args: {},
  handler: async (ctx) => {
    const recent = await ctx.db.query("memoComments").order("desc").take(400);
    const memos = new Map<Id<"memos">, Doc<"memos"> | null>();
    const rootIds: Id<"memoComments">[] = [];
    for (const c of recent) {
      if (!memos.has(c.memoId)) memos.set(c.memoId, await ctx.db.get(c.memoId));
      const memo = memos.get(c.memoId);
      if (!memo || memo.status === "draft") continue;
      const root = c.parentId ?? c._id;
      if (!rootIds.includes(root)) rootIds.push(root);
      if (rootIds.length >= CONVERSATIONS) break;
    }

    // Every comment on the memos involved, so older replies still count.
    const byRoot = new Map<Id<"memoComments">, Doc<"memoComments">[]>();
    const wanted = new Set(rootIds);
    for (const memoId of new Set(recent.map((c) => c.memoId))) {
      const memo = memos.get(memoId);
      if (!memo || memo.status === "draft") continue;
      const all = await ctx.db
        .query("memoComments")
        .withIndex("by_memo", (q) => q.eq("memoId", memoId))
        .collect();
      for (const c of all) {
        const root = c.parentId ?? c._id;
        if (wanted.has(root)) byRoot.set(root, [...(byRoot.get(root) ?? []), c]);
      }
    }

    const items = rootIds.flatMap((id) => {
      const comments = (byRoot.get(id) ?? []).sort((a, b) => a._creationTime - b._creationTime);
      const root = comments[0];
      if (!root || root._id !== id) return []; // the first comment was deleted
      const memo = memos.get(root.memoId)!;
      const path = memoPath(memo);
      return [
        {
          id,
          memo: { title: memo.title, href: path },
          href: root.anchorId ? `${path}#c-${root.anchorId}` : path,
          quote: root.quote,
          resolved: !!root.resolved,
          latestAt: comments.at(-1)!._creationTime,
          earlier: Math.max(0, comments.length - SHOWN),
          comments: comments.slice(-SHOWN),
        },
      ];
    });

    const people = await loadProfiles(
      ctx,
      items.flatMap((i) => i.comments.map((c) => c.authorId)),
    );
    return items
      .map((i) => ({
        ...i,
        comments: i.comments.map((c) => {
          const who = people.get(c.authorId);
          return {
            _id: c._id,
            _creationTime: c._creationTime,
            body: c.body,
            agentName: c.agentName,
            author: who
              ? { name: who.bot ? BOT_NAME : who.name, image: who.image, bot: !!who.bot }
              : null,
          };
        }),
      }))
      .sort((a, b) => a.latestAt - b.latestAt);
  },
});
