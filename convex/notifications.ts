import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx } from "./_generated/server";
import { getBot } from "./lib/bot";
import { loadProfiles } from "./lib/profiles";
import { getViewer } from "./lib/viewer";

// Notifications: one row per person per conversation, not per message. A conversation is a
// chat thread or a memo comment discussion. You're in one once you post in it, are
// @mentioned in it, started it, or (for discussions) wrote the memo it's on.
//
// Two levels. A ping (a number on the bell) is for things addressed to you: an @mention, a
// reply in a conversation you started, @bot finishing your request. Everything else is
// inbox-level (a dot). To keep back-and-forth calm: posting in a conversation marks it read,
// looking at it marks it read (the client calls markRead), and for COOLDOWN_MS after you
// were last active in it, only a fresh @mention can ping you there.

const COOLDOWN_MS = 10 * 60_000;
const PINGS = new Set(["mention", "reply", "bot"]);
const RANK: Record<string, number> = { mention: 3, reply: 2, bot: 2, new: 1, active: 1 };
const rank = (r: string) => RANK[r] ?? 0;

type Target = {
  kind: "thread" | "discussion";
  targetId: string;
  memoId?: Id<"memos">;
  href: string;
  where: string;
  quote?: string;
};

type Item = Target & {
  actorId: Id<"profiles">;
  agentName?: string;
  text: string;
};

const snippetOf = (text: string) =>
  text
    .replace(/```[\s\S]*?```/g, "[code]")
    .replace(/[*_~`>#]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// People @mentioned by name in plain text, matched like the chat's pills (chat-text.tsx):
// known names only, longest first.
async function mentioned(ctx: MutationCtx, text: string) {
  if (!text.includes("@")) return [];
  const people = (
    await ctx.db
      .query("profiles")
      .withIndex("by_status", (q) => q.eq("status", "accepted"))
      .collect()
  ).filter((p) => !p.bot && p.name.trim());
  if (!people.length) return [];
  const byName = new Map(people.map((p) => [p.name.toLowerCase(), p._id]));
  const alt = [...byName.keys()].sort((a, b) => b.length - a.length).map(escape);
  const re = new RegExp(`(?<![\\p{L}\\p{N}_@#])@(${alt.join("|")})(?![\\p{L}\\p{N}_])`, "giu");
  const out = new Set<Id<"profiles">>();
  for (const m of text.matchAll(re)) {
    const id = byName.get(m[1].toLowerCase());
    if (id) out.add(id);
  }
  return [...out];
}

async function rowFor(ctx: MutationCtx, profileId: Id<"profiles">, targetId: string) {
  return await ctx.db
    .query("notifications")
    .withIndex("by_profile_target", (q) => q.eq("profileId", profileId).eq("targetId", targetId))
    .unique();
}

const placeOf = (t: Target) => ({
  kind: t.kind,
  memoId: t.memoId,
  href: t.href,
  where: t.where,
  quote: t.quote,
});

// Adds one item to someone's row for the conversation.
async function deliver(ctx: MutationCtx, profileId: Id<"profiles">, item: Item, reason: string) {
  const now = Date.now();
  const row = await rowFor(ctx, profileId, item.targetId);
  const cooling =
    reason !== "mention" && !!row?.lastActiveAt && now - row.lastActiveAt < COOLDOWN_MS;
  const level: "ping" | "inbox" = PINGS.has(reason) && !cooling ? "ping" : "inbox";
  const unread = !!row && row.count > 0;
  const fields = {
    ...placeOf(item),
    level: unread && row.level === "ping" ? ("ping" as const) : level,
    reason: unread && rank(row.reason) > rank(reason) ? row.reason : reason,
    actorIds: [
      item.actorId,
      ...(unread ? row.actorIds.filter((id) => id !== item.actorId) : []),
    ].slice(0, 4),
    agentName: item.agentName,
    count: (unread ? row.count : 0) + 1,
    snippet: snippetOf(item.text),
    latestAt: now,
  };
  if (row) await ctx.db.patch(row._id, fields);
  else await ctx.db.insert("notifications", { profileId, targetId: item.targetId, ...fields });
}

// The poster is in the conversation now. Posting yourself means you've seen it; your agent
// posting for you doesn't.
async function join(ctx: MutationCtx, profileId: Id<"profiles">, item: Item) {
  const now = Date.now();
  const row = await rowFor(ctx, profileId, item.targetId);
  const seen = item.agentName ? {} : { count: 0, readAt: now, lastActiveAt: now };
  if (row) {
    if (!item.agentName) await ctx.db.patch(row._id, seen);
    return;
  }
  await ctx.db.insert("notifications", {
    profileId,
    targetId: item.targetId,
    ...placeOf(item),
    level: "inbox",
    reason: "active",
    actorIds: [],
    count: 0,
    snippet: "",
    latestAt: now,
    ...seen,
  });
}

// Everyone who should hear about an item, with the strongest reason each has.
async function fanOut(
  ctx: MutationCtx,
  item: Item,
  direct: { profileId: Id<"profiles">; reason: string }[],
  isReply: boolean,
) {
  const who = new Map<Id<"profiles">, string>();
  const add = (id: Id<"profiles">, reason: string) => {
    const had = who.get(id);
    if (!had || rank(reason) > rank(had)) who.set(id, reason);
  };
  for (const id of await mentioned(ctx, item.text)) add(id, "mention");
  for (const d of direct) add(d.profileId, d.reason);
  if (isReply) {
    const rows = await ctx.db
      .query("notifications")
      .withIndex("by_target", (q) => q.eq("targetId", item.targetId))
      .take(200);
    for (const r of rows) add(r.profileId, "active");
  }
  who.delete(item.actorId);
  const people = await loadProfiles(ctx, [...who.keys()]);
  for (const [id, reason] of who) {
    if (!people.get(id) || people.get(id)?.bot) continue;
    await deliver(ctx, id, item, reason);
  }
  return who.size;
}

// After a chat message is posted (chat.sendMessage).
export async function notifyChat(
  ctx: MutationCtx,
  message: Doc<"messages">,
  author: Doc<"profiles">,
) {
  const channel = await ctx.db.get(message.channelId);
  const root = message.parentId ? await ctx.db.get(message.parentId) : message;
  if (!channel || !root) return;
  const item: Item = {
    kind: "thread",
    targetId: root._id,
    href: `/chat/${channel.slug}/${root._id}`,
    where: `#${channel.slug}`,
    actorId: author._id,
    agentName: message.agentName,
    text: message.body,
  };
  const isReply = !!message.parentId;
  const sent = await fanOut(
    ctx,
    item,
    isReply ? [{ profileId: root.authorId, reason: "reply" }] : [],
    isReply,
  );
  // A top-level message nobody was told about isn't a conversation yet.
  if (!author.bot && (isReply || sent)) await join(ctx, author._id, item);
}

// After a memo comment is posted (memos.addComment).
export async function notifyComment(
  ctx: MutationCtx,
  comment: Doc<"memoComments">,
  agentName?: string,
) {
  const memo = await ctx.db.get(comment.memoId);
  const root = comment.parentId ? await ctx.db.get(comment.parentId) : comment;
  const author = await ctx.db.get(comment.authorId);
  if (!memo || !root || !author) return;
  const path = memo.home ? "/" : memo.page ? `/${memo.page}` : `/memos/${memo.slug ?? memo._id}`;
  const item: Item = {
    kind: "discussion",
    targetId: root._id,
    memoId: memo._id,
    href: root.anchorId ? `${path}#c-${root.anchorId}` : path,
    where: memo.title,
    quote: root.quote,
    actorId: author._id,
    agentName,
    text: comment.body,
  };
  const isReply = !!comment.parentId;
  // A new discussion goes to the memo's authors, which also puts them in it.
  const direct = isReply
    ? [{ profileId: root.authorId, reason: "reply" }]
    : (memo.authorIds ?? [memo.authorId]).map((profileId) => ({ profileId, reason: "new" }));
  await fanOut(ctx, item, direct, isReply);
  if (!author.bot) await join(ctx, author._id, item);
}

// @bot finished a request: tell whoever asked, in the thread the run lives in.
export async function notifyBotDone(ctx: MutationCtx, r: Doc<"improvements">, text: string) {
  const [channel, bot] = await Promise.all([ctx.db.get(r.channelId), getBot(ctx)]);
  if (!channel || !bot) return;
  await deliver(
    ctx,
    r.requesterId,
    {
      kind: "thread",
      targetId: r.threadId,
      href: `/chat/${channel.slug}/${r.threadId}`,
      where: `#${channel.slug}`,
      actorId: bot._id,
      text,
    },
    "bot",
  );
}

// A resolved discussion is done: clear it for everyone.
export async function clearTarget(ctx: MutationCtx, targetId: string) {
  const rows = await ctx.db
    .query("notifications")
    .withIndex("by_target", (q) => q.eq("targetId", targetId))
    .take(200);
  const now = Date.now();
  for (const r of rows) if (r.count > 0) await ctx.db.patch(r._id, { count: 0, readAt: now });
}

// The signed-in person's notifications: unread pings first, then unread, then recent.
export const inbox = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await getViewer(ctx);
    const me = viewer?.profile;
    if (!me) return null;
    const rows = (
      await ctx.db
        .query("notifications")
        .withIndex("by_profile_latest", (q) => q.eq("profileId", me._id))
        .order("desc")
        .take(60)
    ).filter((r) => r.actorIds.length > 0);
    const people = await loadProfiles(
      ctx,
      rows.flatMap((r) => r.actorIds),
    );
    const order = (r: Doc<"notifications">) => (r.count === 0 ? 2 : r.level === "ping" ? 0 : 1);
    const items = rows
      .sort((a, b) => order(a) - order(b) || b.latestAt - a.latestAt)
      .slice(0, 40)
      .map((r) => ({
        _id: r._id,
        kind: r.kind,
        targetId: r.targetId,
        memoId: r.memoId,
        href: r.href,
        where: r.where,
        quote: r.quote,
        level: r.level,
        reason: r.reason,
        agentName: r.agentName,
        count: r.count,
        snippet: r.snippet,
        latestAt: r.latestAt,
        actors: r.actorIds.map((id) => {
          const p = people.get(id);
          return { _id: id, name: p?.bot ? "bot" : (p?.name ?? "Someone"), image: p?.image };
        }),
      }));
    return {
      items,
      pings: rows.filter((r) => r.count > 0 && r.level === "ping").length,
      unread: rows.filter((r) => r.count > 0).length,
    };
  },
});

// Marks conversations read: when you open one from the bell, or while you're looking at it.
export const markRead = mutation({
  args: { targetIds: v.array(v.string()) },
  handler: async (ctx, { targetIds }) => {
    const me = (await getViewer(ctx))?.profile;
    if (!me) return;
    const now = Date.now();
    for (const targetId of targetIds.slice(0, 50)) {
      const row = await rowFor(ctx, me._id, targetId);
      if (row) await ctx.db.patch(row._id, { count: 0, readAt: now, lastActiveAt: now });
    }
  },
});

export const markAllRead = mutation({
  args: {},
  handler: async (ctx) => {
    const me = (await getViewer(ctx))?.profile;
    if (!me) return;
    const now = Date.now();
    const rows = await ctx.db
      .query("notifications")
      .withIndex("by_profile_latest", (q) => q.eq("profileId", me._id))
      .order("desc")
      .take(500);
    for (const r of rows) if (r.count > 0) await ctx.db.patch(r._id, { count: 0, readAt: now });
  },
});
