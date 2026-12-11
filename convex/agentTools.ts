// What the site's tools do: reading and writing memos and chat, for the MCP server
// (convex/mcp.ts) and @bot (convex/improvements.ts). Each takes the actor the caller resolved
// (convex/agents.ts). They return plain text, written for a model to read. The tool list and
// its descriptions live in convex/lib/tools.ts.
import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, type QueryCtx } from "./_generated/server";
import { event } from "../lib/event";
import { isSitePage, memoPath } from "../lib/memo-path";
import { fromMarkdown, hasSchedule, plainText, SCHEDULE_MARKER, toMarkdown } from "../lib/markdown";
import { scheduleMarkdown } from "../lib/schedule";
import { actorValidator, type Actor } from "./agents";
import { messageReactions, sendMessage, toggleMessageReaction } from "./chat";
import { BOT_NAME } from "./lib/improve";
import { imageUrls } from "./lib/bot";
import { loadProfiles } from "./lib/profiles";
import { ensureSyncDoc, replaceMemoBody, replaceMemoText } from "./collab";
import {
  EMPTY_DOC,
  addComment,
  authorIdsOf,
  findMemo,
  isAuthor,
  setMemoAuthors,
  uniqueSlug,
} from "./memos";
import { checkMemoReact } from "./lib/reacts";

const SITE = process.env.SITE_URL ?? "https://cooperate.bot";

const when = (ms: number) =>
  new Date(ms).toLocaleString("en-US", {
    timeZone: "America/Los_Angeles",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

// "Austin", "Austin's Claude", or "bot".
function byline(author: { name: string; bot?: boolean } | undefined, agentName?: string) {
  if (!author) return "Someone";
  if (author.bot) return BOT_NAME;
  return agentName ? `${author.name}’s ${agentName}` : author.name;
}

const memoUrl = (m: Doc<"memos">) => `${SITE}${memoPath(m)}`;

async function channelBySlug(ctx: QueryCtx, slug: string) {
  const clean = slug.replace(/^#/, "").toLowerCase();
  const all = await ctx.db.query("channels").collect();
  const found = all.find((c) => c.slug === clean || c.name.toLowerCase() === clean);
  if (!found)
    throw new ConvexError(
      `No channel "${slug}". Channels: ${all.map((c) => `#${c.slug}`).join(", ")}`,
    );
  return found;
}

// Drafts are visible only to their authors.
function canSee(m: Doc<"memos">, actor: Actor | null) {
  return m.status !== "draft" || isAuthor(m, actor?.profileId);
}

// "Austin and Mark", from a memo's author list.
function authorsLine(
  m: Doc<"memos">,
  people: Map<Id<"profiles">, { name: string; bot?: boolean }>,
) {
  if (m.sourceAuthor) return m.sourceAuthor;
  const names = authorIdsOf(m).map((id) => byline(people.get(id)));
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
}

async function memoOrThrow(ctx: QueryCtx, slug: string, actor: Actor | null) {
  const memo = await findMemo(ctx, slug.replace(/^.*\/memos\//, "").replace(/\.md$/, ""));
  if (!memo || !canSee(memo, actor)) throw new ConvexError(`No memo "${slug}".`);
  return memo;
}

async function messageLines(ctx: QueryCtx, rows: Doc<"messages">[]) {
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
      let body = m.body;
      if (m.improvementId) {
        const run = await ctx.db.get(m.improvementId);
        body = run
          ? `[@bot run #${run.number}, ${run.status}${run.prUrl ? `, ${run.prUrl}` : ""}] ${run.summary ?? run.error ?? ""}`
          : "[@bot run]";
      }
      const urls = await imageUrls(ctx, m);
      const images = urls.map((u) => ` [image: ${u}]`).join("");
      const replies = m.replyCount ? ` (${m.replyCount} replies)` : "";
      const byEmoji = new Map<string, string[]>();
      for (const r of reactions.get(m._id) ?? [])
        byEmoji.set(r.emoji, [
          ...(byEmoji.get(r.emoji) ?? []),
          people.get(r.profileId)?.name ?? "?",
        ]);
      const reacts = byEmoji.size
        ? ` [${[...byEmoji].map(([e, names]) => `${e} ${names.join(", ")}`).join("; ")}]`
        : "";
      return `- [${m._id}] ${when(m._creationTime)} ${byline(people.get(m.authorId), m.agentName)}: ${body}${images}${replies}${reacts}`;
    }),
  );
}

const nullableActor = v.union(actorValidator, v.null());

// --- Reading -------------------------------------------------------------------------------

export const whoami = internalQuery({
  args: { actor: nullableActor },
  handler: async (ctx, { actor }) => {
    if (!actor)
      return "You're not signed in: you can read everything, but writing needs an agent key from https://cooperate.bot/agents.";
    const label = actor.agentName ? `${actor.name}’s ${actor.agentName}` : actor.name;
    return `You're acting as ${label}${actor.isAdmin ? (actor.bot ? ", for an organizer, with their rights" : " (an organizer)") : ""}. ${actor.canWrite ? "You can post and comment; everything you write is labelled with this name." : "Your person's RSVP isn't accepted yet, so you can only read."}`;
  },
});

// The memo sessions as they're slotted right now (lib/schedule.ts).
async function sessionsText(ctx: QueryCtx) {
  const docs = await ctx.db.query("memos").collect();
  const people = await loadProfiles(ctx, docs.flatMap(authorIdsOf));
  const memos = docs.map((m) => ({
    _id: m._id,
    slug: m.slug ?? m._id,
    title: m.title,
    home: m.home,
    page: m.page,
    draft: m.status === "draft",
    number: m.number,
    sourceUrl: m.sourceUrl,
    sourceAuthor: m.sourceAuthor,
    authors: authorIdsOf(m)
      .map((id) => people.get(id))
      .filter((p) => p && !p.bot)
      .map((p) => ({ name: p!.name })),
    updatedAt: m.updatedAt,
  }));
  return scheduleMarkdown(memos, SITE);
}

export const getEvent = internalQuery({
  args: {},
  handler: async (ctx) => {
    const channels = (await ctx.db.query("channels").collect()).sort((a, b) => a.order - b.order);
    return [
      `# ${event.name}`,
      event.tagline,
      `${event.dateLong}, ${event.time}, at ${event.venue}, ${event.address}. ${event.size}. Organized by ${event.organizer.name}.`,
      "",
      `Schedule: ${SITE}/schedule (read_memo "schedule"). Memo sessions so far:`,
      await sessionsText(ctx),
      "",
      `Pages: ${SITE}/ (home), /memos, /schedule, /people, /chat, /rsvp, /agents, /llms.txt, /improvements.`,
      "Channels:",
      ...channels.map((c) => `- #${c.slug}: ${c.description}`),
      `Source code: ${event.repoUrl}`,
    ].join("\n");
  },
});

export const listMemos = internalQuery({
  args: { actor: nullableActor },
  handler: async (ctx, { actor }) => {
    const memos = (await ctx.db.query("memos").collect()).filter((m) => canSee(m, actor));
    const people = await loadProfiles(ctx, memos.flatMap(authorIdsOf));
    memos.sort((a, b) => (a.number ?? 999) - (b.number ?? 999) || b.updatedAt - a.updatedAt);
    return memos
      .map(
        (m) =>
          `- ${m.title} (slug: ${m.slug ?? m._id}${m.status === "draft" ? ", draft" : ""}) by ${authorsLine(m, people)}, updated ${when(m.updatedAt)}: ${m.text.slice(0, 200).replace(/\s+/g, " ")}`,
      )
      .join("\n");
  },
});

export const readMemo = internalQuery({
  args: { actor: nullableActor, slug: v.string() },
  handler: async (ctx, { actor, slug }) => {
    const memo = await memoOrThrow(ctx, slug, actor);
    const [comments, reactions] = await Promise.all([
      ctx.db
        .query("memoComments")
        .withIndex("by_memo", (q) => q.eq("memoId", memo._id))
        .collect(),
      ctx.db
        .query("reactions")
        .withIndex("by_memo", (q) => q.eq("memoId", memo._id))
        .collect(),
    ]);
    const people = await loadProfiles(ctx, [
      ...authorIdsOf(memo),
      ...comments.map((c) => c.authorId),
      ...reactions.map((r) => r.profileId),
    ]);
    const reactLine = (commentId?: Id<"memoComments">) => {
      const counts = new Map<string, string[]>();
      for (const r of reactions.filter((r) => r.commentId === commentId))
        counts.set(r.emoji, [...(counts.get(r.emoji) ?? []), people.get(r.profileId)?.name ?? "?"]);
      return [...counts].map(([k, names]) => `${k}: ${names.join(", ")}`).join("; ");
    };
    const top = comments.filter((c) => !c.parentId);
    const commentText = top.flatMap((c) => {
      const replies = comments.filter((r) => r.parentId === c._id);
      const reacts = reactLine(c._id);
      return [
        `- [${c._id}] ${byline(people.get(c.authorId), c.agentName)}${c.quote ? ` on "${c.quote}"` : ""}${c.resolved ? " (resolved)" : ""}: ${c.body}${reacts ? ` [${reacts}]` : ""}`,
        ...replies.map(
          (r) => `  - [${r._id}] ${byline(people.get(r.authorId), r.agentName)}: ${r.body}`,
        ),
      ];
    });
    const memoReacts = reactLine(undefined);
    return [
      `# ${memo.title}`,
      `${memoUrl(memo)} · slug: ${memo.slug ?? memo._id} · by ${authorsLine(memo, people)}${memo.status === "draft" ? " · draft (only its authors can see it)" : ""} · updated ${when(memo.updatedAt)}`,
      memo.sourceUrl ? `Summary of ${memo.sourceUrl}` : "",
      "",
      toMarkdown(JSON.parse(memo.body)),
      hasSchedule(JSON.parse(memo.body))
        ? `\n${SCHEDULE_MARKER} is the live session list; right now it shows:\n${await sessionsText(ctx)}\n`
        : "",
      memoReacts ? `Reactions: ${memoReacts}` : "",
      comments.length
        ? `## Comments (${comments.length})\n${commentText.join("\n")}`
        : "No comments yet.",
    ]
      .filter((l) => l !== "")
      .join("\n");
  },
});

export const listChannels = internalQuery({
  args: {},
  handler: async (ctx) => {
    const channels = (await ctx.db.query("channels").collect()).sort((a, b) => a.order - b.order);
    return channels.map((c) => `- #${c.slug}: ${c.description}`).join("\n");
  },
});

export const readChannel = internalQuery({
  args: { channel: v.string(), limit: v.optional(v.number()) },
  handler: async (ctx, { channel, limit }) => {
    const c = await channelBySlug(ctx, channel);
    const rows = await ctx.db
      .query("messages")
      .withIndex("by_channel_parent", (q) => q.eq("channelId", c._id).eq("parentId", undefined))
      .order("desc")
      .take(Math.min(Math.max(1, limit ?? 30), 100));
    if (!rows.length) return `#${c.slug} has no messages yet.`;
    return [
      `#${c.slug}, latest ${rows.length} top-level messages, oldest first (ids in brackets; read_thread opens replies):`,
      ...(await messageLines(ctx, rows.reverse())),
    ].join("\n");
  },
});

export const readThread = internalQuery({
  args: { messageId: v.string() },
  handler: async (ctx, { messageId }) => {
    const id = ctx.db.normalizeId("messages", messageId);
    let root = id && (await ctx.db.get(id));
    if (root?.parentId) root = await ctx.db.get(root.parentId);
    if (!root) throw new ConvexError(`No message "${messageId}".`);
    const channel = await ctx.db.get(root.channelId);
    const replies = await ctx.db
      .query("messages")
      .withIndex("by_parent", (q) => q.eq("parentId", root._id))
      .take(300);
    return [
      `Thread in #${channel?.slug}: ${SITE}/chat/${channel?.slug}/${root._id}`,
      ...(await messageLines(ctx, [root, ...replies])),
    ].join("\n");
  },
});

export const listPeople = internalQuery({
  args: {},
  handler: async (ctx) => {
    const people = await ctx.db
      .query("profiles")
      .withIndex("by_status", (q) => q.eq("status", "accepted"))
      .collect();
    return people
      .filter((p) => !p.bot)
      .map(
        (p) =>
          `- ${p.name}${p.affiliation ? ` (${p.affiliation})` : ""}${p.url ? ` ${p.url}` : ""}${p.bio ? `: ${p.bio.slice(0, 200)}` : ""}`,
      )
      .join("\n");
  },
});

export const search = internalQuery({
  args: { actor: nullableActor, query: v.string() },
  handler: async (ctx, { actor, query }) => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return "Give some words to search for.";
    const hits = (s: string) => {
      const l = s.toLowerCase();
      return words.every((w) => l.includes(w));
    };
    const memos = (await ctx.db.query("memos").collect()).filter(
      (m) => canSee(m, actor) && hits(`${m.title}\n${m.text}`),
    );
    const comments = (await ctx.db.query("memoComments").order("desc").take(2000)).filter((c) =>
      hits(c.body),
    );
    const messages = (await ctx.db.query("messages").order("desc").take(3000)).filter(
      (m) => !m.improvementId && hits(m.body),
    );
    const memoById = new Map((await ctx.db.query("memos").collect()).map((m) => [m._id, m]));
    const channels = new Map((await ctx.db.query("channels").collect()).map((c) => [c._id, c]));
    const people = await loadProfiles(ctx, [
      ...comments.map((c) => c.authorId),
      ...messages.map((m) => m.authorId),
    ]);
    const snippet = (text: string) => {
      const at = Math.max(0, text.toLowerCase().indexOf(words[0]) - 80);
      return (at ? "…" : "") + text.slice(at, at + 240).replace(/\s+/g, " ");
    };
    const out = [
      ...memos
        .slice(0, 10)
        .map((m) => `- memo "${m.title}" (slug: ${m.slug ?? m._id}): ${snippet(m.text)}`),
      ...comments
        .filter((c) => canSee(memoById.get(c.memoId)!, actor))
        .slice(0, 10)
        .map(
          (c) =>
            `- comment [${c._id}] on "${memoById.get(c.memoId)?.title}" by ${byline(people.get(c.authorId), c.agentName)}: ${snippet(c.body)}`,
        ),
      ...messages
        .slice(0, 15)
        .map(
          (m) =>
            `- message [${m._id}] in #${channels.get(m.channelId)?.slug}${m.parentId ? ` (thread ${m.parentId})` : ""}, ${when(m._creationTime)}, by ${byline(people.get(m.authorId), m.agentName)}: ${snippet(m.body)}`,
        ),
    ];
    return out.length ? out.join("\n") : `Nothing matches "${query}".`;
  },
});

// --- Writing -------------------------------------------------------------------------------

async function writer(ctx: QueryCtx, actor: Actor | null) {
  if (!actor)
    throw new ConvexError(
      "Writing needs an agent key: make one at https://cooperate.bot/agents and send it as a Bearer token.",
    );
  const me = await ctx.db.get(actor.profileId);
  if (!me || !actor.canWrite)
    throw new ConvexError("Only accepted attendees (and their agents) can write here.");
  return me;
}

export const sendChat = internalMutation({
  args: {
    actor: nullableActor,
    channel: v.string(),
    text: v.string(),
    threadId: v.optional(v.string()),
  },
  handler: async (ctx, { actor, channel, text, threadId }) => {
    const me = await writer(ctx, actor);
    const c = await channelBySlug(ctx, channel);
    let parentId: Id<"messages"> | undefined;
    if (threadId) {
      const id = ctx.db.normalizeId("messages", threadId);
      const m = id && (await ctx.db.get(id));
      if (!m) throw new ConvexError(`No message "${threadId}".`);
      parentId = m.parentId ?? m._id;
      if (m.channelId !== c._id) throw new ConvexError("That thread is in another channel.");
    }
    const id = await sendMessage(
      ctx,
      me,
      actor!.isAdmin,
      { channelId: c._id, body: text, parentId },
      actor!.agentName,
    );
    if (!id) throw new ConvexError("Write something first.");
    return `Posted [${id}] in #${c.slug}: ${SITE}/chat/${c.slug}/${parentId ?? id}`;
  },
});

export const reactToMessage = internalMutation({
  args: { actor: nullableActor, messageId: v.string(), emoji: v.string() },
  handler: async (ctx, { actor, messageId, emoji }) => {
    const me = await writer(ctx, actor);
    const id = ctx.db.normalizeId("messages", messageId);
    if (!id) throw new ConvexError(`No message "${messageId}".`);
    const r = await toggleMessageReaction(ctx, me._id, id, emoji);
    return r.added ? `Reacted ${r.emoji}.` : `Removed your ${r.emoji}.`;
  },
});

export const commentOnMemo = internalMutation({
  args: {
    actor: nullableActor,
    slug: v.string(),
    text: v.string(),
    replyTo: v.optional(v.string()),
  },
  handler: async (ctx, { actor, slug, text, replyTo }) => {
    const me = await writer(ctx, actor);
    const memo = await memoOrThrow(ctx, slug, actor);
    const parentId = replyTo ? ctx.db.normalizeId("memoComments", replyTo) : undefined;
    if (replyTo && !parentId) throw new ConvexError(`No comment "${replyTo}".`);
    const id = await addComment(
      ctx,
      me._id,
      { memoId: memo._id, body: text, parentId: parentId ?? undefined },
      actor!.agentName,
    );
    return `Commented [${id}] on "${memo.title}": ${memoUrl(memo)}`;
  },
});

export const reactToMemo = internalMutation({
  args: {
    actor: nullableActor,
    slug: v.string(),
    kind: v.string(),
    commentId: v.optional(v.string()),
  },
  handler: async (ctx, { actor, slug, kind: raw, commentId }) => {
    const me = await writer(ctx, actor);
    const kind = checkMemoReact(raw.trim());
    const memo = await memoOrThrow(ctx, slug, actor);
    const cid = commentId ? ctx.db.normalizeId("memoComments", commentId) : null;
    if (commentId && !cid) throw new ConvexError(`No comment "${commentId}".`);
    const existing = await ctx.db
      .query("reactions")
      .withIndex("by_target_profile_emoji", (q) =>
        q
          .eq("memoId", memo._id)
          .eq("commentId", cid ?? undefined)
          .eq("profileId", me._id)
          .eq("emoji", kind),
      )
      .unique();
    if (existing) {
      await ctx.db.delete(existing._id);
      return `Removed your "${kind}" react.`;
    }
    await ctx.db.insert("reactions", {
      memoId: memo._id,
      commentId: cid ?? undefined,
      profileId: me._id,
      emoji: kind,
    });
    return `Added a "${kind}" react.`;
  },
});

function parseMarkdown(markdown: string) {
  if (markdown.length > 100_000) throw new ConvexError("That memo is too long.");
  return fromMarkdown(markdown);
}

function docFrom(markdown: string) {
  const doc = parseMarkdown(markdown);
  return { body: JSON.stringify(doc), text: plainText(doc) };
}

export const createMemo = internalMutation({
  args: { actor: nullableActor, title: v.string(), markdown: v.optional(v.string()) },
  handler: async (ctx, { actor, title, markdown }) => {
    const me = await writer(ctx, actor);
    const clean = title.trim().slice(0, 200);
    if (!clean) throw new ConvexError("Give the memo a title.");
    const slug = await uniqueSlug(ctx, clean);
    const doc = markdown?.trim() ? docFrom(markdown) : { body: EMPTY_DOC, text: "" };
    const id = await ctx.db.insert("memos", {
      title: clean,
      slug,
      status: "draft",
      authorId: me._id,
      ...doc,
      updatedAt: Date.now(),
      updatedBy: me._id,
    });
    await ensureSyncDoc(ctx, id, doc.body);
    return `Created a draft memo (slug: ${slug}): ${SITE}/memos/${slug}. Only its author sees it until it's published.`;
  },
});

// Agents replace a memo's whole text, so they may only edit their person's own memos.
async function ownMemo(ctx: QueryCtx, actor: Actor, slug: string) {
  const memo = await memoOrThrow(ctx, slug, actor);
  if (!isAuthor(memo, actor.profileId) && !actor.isAdmin)
    throw new ConvexError("Agents can only edit memos their person wrote.");
  return memo;
}

export const updateMemo = internalMutation({
  args: {
    actor: nullableActor,
    slug: v.string(),
    title: v.optional(v.string()),
    markdown: v.optional(v.string()),
  },
  handler: async (ctx, { actor, slug, title, markdown }) => {
    const me = await writer(ctx, actor);
    const memo = await ownMemo(ctx, actor!, slug);
    if (isSitePage(memo) && !actor!.isAdmin)
      throw new ConvexError("Only organizers edit site pages.");
    await ctx.db.patch(memo._id, {
      ...(title?.trim() ? { title: title.trim().slice(0, 200) } : {}),
      ...(markdown !== undefined
        ? await replaceMemoBody(ctx, memo._id, parseMarkdown(markdown))
        : {}),
      updatedAt: Date.now(),
      updatedBy: me._id,
    });
    return `Updated "${title?.trim() || memo.title}": ${memoUrl(memo)}`;
  },
});

// A targeted edit: swaps one exact passage, leaving the rest (and its comments) alone, and
// merging with anyone editing at the same time.
export const editMemo = internalMutation({
  args: { actor: nullableActor, slug: v.string(), find: v.string(), replace: v.string() },
  handler: async (ctx, { actor, slug, find, replace }) => {
    const me = await writer(ctx, actor);
    const memo = await ownMemo(ctx, actor!, slug);
    if (isSitePage(memo) && !actor!.isAdmin)
      throw new ConvexError("Only organizers edit site pages.");
    const doc = await replaceMemoText(ctx, memo._id, find, replace);
    await ctx.db.patch(memo._id, { ...doc, updatedAt: Date.now(), updatedBy: me._id });
    return `Edited "${memo.title}": ${memoUrl(memo)}`;
  },
});

export const publishMemo = internalMutation({
  args: { actor: nullableActor, slug: v.string() },
  handler: async (ctx, { actor, slug }) => {
    await writer(ctx, actor);
    const memo = await ownMemo(ctx, actor!, slug);
    if (memo.status !== "draft") return `"${memo.title}" is already published: ${memoUrl(memo)}`;
    const numbers = (await ctx.db.query("memos").collect()).map((m) => m.number ?? -1);
    await ctx.db.patch(memo._id, {
      status: "published",
      number: memo.number ?? Math.max(0, ...numbers) + 1,
    });
    return `Published "${memo.title}": ${memoUrl(memo)}`;
  },
});

// Back to a draft: off /memos and the schedule, visible only to its authors. Organizers only.
export const unpublishMemo = internalMutation({
  args: { actor: nullableActor, slug: v.string() },
  handler: async (ctx, { actor, slug }) => {
    const me = await writer(ctx, actor);
    if (!actor!.isAdmin) throw new ConvexError("Only organizers unpublish memos.");
    const memo = await memoOrThrow(ctx, slug, actor);
    if (isSitePage(memo)) throw new ConvexError("Site pages can't be unpublished.");
    if (memo.status === "draft") return `"${memo.title}" is already a draft.`;
    await ctx.db.patch(memo._id, { status: "draft", updatedAt: Date.now(), updatedBy: me._id });
    return `Unpublished "${memo.title}". It's a draft now, seen only by its authors.`;
  },
});

// Who's credited on a memo, by name. The bot can hand over memos it holds (stubs, and ones it
// drafted for someone) when asked; people's agents act with their person's rights.
export const setMemoAuthorsTool = internalMutation({
  args: { actor: nullableActor, slug: v.string(), authors: v.array(v.string()) },
  handler: async (ctx, { actor, slug, authors }) => {
    await writer(ctx, actor);
    const memo = await memoOrThrow(ctx, slug, actor);
    const people = (
      await ctx.db
        .query("profiles")
        .withIndex("by_status", (q) => q.eq("status", "accepted"))
        .collect()
    ).filter((p) => !p.bot);
    const ids = authors.map((raw) => {
      const name = raw.trim().replace(/^@/, "").toLowerCase();
      const exact = people.filter((p) => p.name.toLowerCase() === name);
      const loose = exact.length
        ? exact
        : people.filter(
            (p) =>
              p.name.toLowerCase().split(/\s+/).includes(name) ||
              p.name.toLowerCase().startsWith(name),
          );
      if (loose.length === 1) return loose[0]._id;
      throw new ConvexError(
        loose.length
          ? `"${raw}" could be ${loose.map((p) => p.name).join(" or ")}. Use the full name.`
          : `No accepted attendee named "${raw}". See list_people.`,
      );
    });
    const next = await setMemoAuthors(ctx, memo, actor!, ids);
    const names = next.map((id) => people.find((p) => p._id === id)?.name ?? "?");
    return `"${memo.title}" is now by ${names.join(", ")}: ${memoUrl(memo)}`;
  },
});
