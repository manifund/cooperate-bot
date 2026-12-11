import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

// requested: RSVP'd, waiting on an organizer. accepted: can comment, write memos, chat.
export const rsvpStatus = v.union(
  v.literal("requested"),
  v.literal("accepted"),
  v.literal("declined"),
);

// The invitee's own answer, separate from the organizers' status.
export const attending = v.union(v.literal("yes"), v.literal("maybe"), v.literal("no"));

export const aiAlong = v.union(
  v.literal("no"),
  v.literal("claude"),
  v.literal("chatgpt"),
  v.literal("other"),
);

// Named reacts, offered on memos and comments alongside any emoji (convex/lib/reacts.ts).
export const REACT_KINDS = ["agree", "crux", "citation", "trade"] as const;
export const reactKind = v.union(
  v.literal("agree"),
  v.literal("crux"),
  v.literal("citation"),
  v.literal("trade"),
);

export const improvementStatus = v.union(
  v.literal("queued"),
  v.literal("running"),
  v.literal("answered"),
  v.literal("pr"),
  v.literal("merged"),
  v.literal("closed"),
  v.literal("failed"),
  v.literal("superseded"),
);

export const logKind = v.union(
  v.literal("step"), // a checklist line
  v.literal("text"), // the agent's own words
  v.literal("tool"), // a tool call
  v.literal("result"), // what a tool call returned
  v.literal("shell"), // a command the runner ran itself
  v.literal("info"),
  v.literal("error"),
);

export default defineSchema({
  // One row per person who has RSVP'd (or been added by an organizer), keyed by email.
  profiles: defineTable({
    email: v.string(), // lowercase
    name: v.string(),
    affiliation: v.optional(v.string()),
    bio: v.optional(v.string()),
    url: v.optional(v.string()),
    image: v.optional(v.string()),
    note: v.optional(v.string()), // RSVP note to organizers; not public
    memoIdea: v.optional(v.string()), // "What would you write a memo about?"; organizers only
    aiAlong: v.optional(aiAlong), // "Bringing an AI along?"
    status: rsvpStatus,
    bot: v.optional(v.boolean()), // the cooperate.bot system account (seeded memos)
    welcomed: v.optional(v.boolean()), // the bot has said hello in #general (lib/bot.ts#welcome)
    attending: v.optional(attending), // yes / maybe / no; unset = hasn't answered (or RSVP'd before this existed)
    invited: v.optional(v.boolean()), // created from the invite whitelist (convex/invites.ts)
  })
    .index("by_email", ["email"])
    .index("by_status", ["status"]),

  // The invite whitelist: signing in with one of these emails accepts you automatically.
  // public: listed by name and relevance under "Invited" on /people. notes: organizers only.
  invites: defineTable({
    email: v.string(), // lowercase
    name: v.string(),
    affiliation: v.optional(v.string()),
    relevance: v.optional(v.string()),
    location: v.optional(v.string()),
    notes: v.optional(v.string()),
    public: v.boolean(),
    // Organizer outreach, for /admin: when the invite email went out, and the last nudge.
    invitedAt: v.optional(v.number()),
    repingedAt: v.optional(v.number()),
  }).index("by_email", ["email"]),

  // A memo is a Tiptap document anyone accepted can edit, like a shared doc.
  // The homepage is itself a memo (home: true, number 0), and so are other site pages
  // (page: "schedule" is /schedule). Only organizers edit those.
  memos: defineTable({
    title: v.string(),
    slug: v.optional(v.string()),
    number: v.optional(v.number()), // 0, 1, 2… in the sidebar; mirrors have none
    status: v.optional(v.union(v.literal("draft"), v.literal("published"))), // unset = published
    home: v.optional(v.boolean()),
    page: v.optional(v.string()),
    authorId: v.id("profiles"), // the first of authorIds
    // Everyone credited, who can publish, rename and delete it. Unset = [authorId].
    authorIds: v.optional(v.array(v.id("profiles"))),
    body: v.string(), // Tiptap JSON
    text: v.string(), // plain text, for previews and LLMs
    // Mirrors of memos published elsewhere.
    sourceUrl: v.optional(v.string()),
    sourceAuthor: v.optional(v.string()),
    updatedAt: v.number(),
    updatedBy: v.id("profiles"),
  })
    .index("by_updated", ["updatedAt"])
    .index("by_slug", ["slug"])
    .searchIndex("search_text", { searchField: "text" }), // the ⌘K palette (convex/search.ts)

  // Inline comments carry anchorId (the id on the highlighted span in the memo);
  // comments at the bottom of the memo don't. Replies set parentId.
  memoComments: defineTable({
    memoId: v.id("memos"),
    authorId: v.id("profiles"),
    body: v.string(),
    anchorId: v.optional(v.string()),
    quote: v.optional(v.string()),
    parentId: v.optional(v.id("memoComments")),
    resolved: v.optional(v.boolean()),
    agentName: v.optional(v.string()), // written by the author's agent over MCP
  })
    .index("by_memo", ["memoId"])
    .index("by_memo_anchor", ["memoId", "anchorId"]),

  // Reactions on a memo, or on one of its comments.
  reactions: defineTable({
    memoId: v.id("memos"),
    commentId: v.optional(v.id("memoComments")),
    profileId: v.id("profiles"),
    emoji: v.string(), // an emoji, or a named react kind (REACT_KINDS)
  })
    .index("by_memo", ["memoId"])
    .index("by_target_profile_emoji", ["memoId", "commentId", "profileId", "emoji"]),

  // Emoji reactions on chat messages, Slack-style.
  messageReactions: defineTable({
    messageId: v.id("messages"),
    profileId: v.id("profiles"),
    emoji: v.string(),
  })
    .index("by_message", ["messageId"])
    .index("by_message_profile_emoji", ["messageId", "profileId", "emoji"]),

  // Images people have uploaded (pasted, dropped or picked) into memos and chat. Files live
  // in Convex file storage; this records who put each one there. See convex/files.ts.
  uploads: defineTable({
    storageId: v.id("_storage"),
    authorId: v.id("profiles"),
    contentType: v.string(),
    size: v.number(),
  }).index("by_storage", ["storageId"]),

  channels: defineTable({
    slug: v.string(),
    name: v.string(),
    description: v.string(),
    order: v.number(),
  }).index("by_slug", ["slug"]),

  // Top-level messages have no parentId; replies in a thread point at its first message,
  // which keeps a count of them.
  messages: defineTable({
    channelId: v.id("channels"),
    authorId: v.id("profiles"),
    body: v.string(), // plain text
    editedAt: v.optional(v.number()),
    parentId: v.optional(v.id("messages")),
    replyCount: v.optional(v.number()),
    lastReplyAt: v.optional(v.number()),
    improvementId: v.optional(v.id("improvements")), // the bot's live card for a run
    images: v.optional(v.array(v.id("_storage"))), // attached images (convex/files.ts)
    agentName: v.optional(v.string()), // sent by the author's agent over MCP: "<author>'s <agentName>"
  })
    .index("by_channel", ["channelId"])
    .index("by_channel_parent", ["channelId", "parentId"])
    .index("by_parent", ["parentId"])
    .searchIndex("search_body", { searchField: "body" }), // the ⌘K palette (convex/search.ts)

  // @bot runs: one row per request. The bot's card in the thread renders from here
  // (components/bot-card.tsx). See convex/improvements.ts.
  improvements: defineTable({
    number: v.number(), // 1, 2, 3…; the branch is bot/<number> unless it continues a PR
    requesterId: v.id("profiles"),
    channelId: v.id("channels"),
    threadId: v.id("messages"), // first message of the thread the run lives in
    requestMessageId: v.id("messages"),
    replyMessageId: v.optional(v.id("messages")),
    request: v.string(),
    kind: v.optional(v.union(v.literal("answer"), v.literal("code"))), // unset until decided
    status: improvementStatus,
    steps: v.array(
      v.object({
        label: v.string(),
        state: v.union(v.literal("active"), v.literal("done"), v.literal("failed")),
      }),
    ),
    branch: v.string(),
    previousId: v.optional(v.id("improvements")), // the earlier run whose PR this continues
    waitingOn: v.optional(v.id("improvements")), // sent while this earlier run was going
    title: v.optional(v.string()),
    summary: v.optional(v.string()), // what the bot says in chat
    files: v.optional(v.array(v.string())),
    checksPassed: v.optional(v.boolean()),
    touchesConvex: v.optional(v.boolean()),
    verdict: v.optional(v.string()), // the merge decision and why
    prNumber: v.optional(v.number()),
    prUrl: v.optional(v.string()),
    previewUrl: v.optional(v.string()),
    sandboxId: v.optional(v.string()),
    model: v.optional(v.string()),
    runTokenHash: v.optional(v.string()), // SHA-256 of the sandbox's key; cleared when it ends
    error: v.optional(v.string()),
    startedAt: v.optional(v.number()),
    finishedAt: v.optional(v.number()),
    decidedBy: v.optional(v.id("profiles")), // organizer who merged or closed it
  })
    .index("by_number", ["number"])
    .index("by_thread", ["threadId"])
    .index("by_pr", ["prNumber"])
    .index("by_status", ["status"]),

  // The saved sandbox @bot code runs start from (lib/improve-snapshot.ts). One row, key "base".
  sandboxSnapshots: defineTable({
    key: v.string(),
    snapshotId: v.optional(v.string()), // Vercel Sandbox snapshot
    commit: v.optional(v.string()), // the main commit it was built from
    builtAt: v.optional(v.number()),
    expiresAt: v.optional(v.number()),
    refreshingSince: v.optional(v.number()), // a rebuild is going (SNAPSHOT_LEASE_MS)
  }).index("by_key", ["key"]),

  // Keys people make on /agents so their AI can use the MCP server (convex/mcp.ts) as their
  // labelled delegate. Only the SHA-256 of the key is kept.
  agentKeys: defineTable({
    profileId: v.id("profiles"),
    name: v.string(), // the agent's name, e.g. "Claude": shows as "<person>'s Claude"
    keyHash: v.string(),
    prefix: v.string(), // the first characters, to tell keys apart
    lastUsedAt: v.optional(v.number()),
    revokedAt: v.optional(v.number()),
  })
    .index("by_hash", ["keyHash"])
    .index("by_profile", ["profileId"]),

  // Who's on a page right now, one row per open tab (lib/presence.ts). Rooms: "memo:<id>",
  // "chat:<slug>". Signed-out visitors have no who/name and never a cursor. Rows a tab
  // didn't clean up are swept by a cron (convex/presence.ts).
  presence: defineTable({
    room: v.string(),
    session: v.string(), // random per tab and page
    who: v.optional(v.string()), // profile id, or auth user id before an RSVP
    name: v.optional(v.string()),
    image: v.optional(v.string()),
    // Memos: an editor's caret/selection, or a reader's pointer, as ProseMirror positions.
    cursor: v.optional(
      v.object({
        kind: v.union(v.literal("caret"), v.literal("pointer")),
        from: v.number(),
        to: v.number(),
      }),
    ),
    typing: v.optional(v.string()), // chat: "channel", or the thread's id
    lastSeen: v.number(),
  })
    .index("by_session", ["session"])
    .index("by_room", ["room", "lastSeen"])
    .index("by_seen", ["lastSeen"]),

  // One row per person per conversation they're in (a chat thread, or a memo comment
  // discussion), updated in place as it gets new activity. The row is also the subscription.
  // See convex/notifications.ts.
  notifications: defineTable({
    profileId: v.id("profiles"),
    kind: v.union(v.literal("thread"), v.literal("discussion")),
    targetId: v.string(), // the thread's first message, or the discussion's first comment
    memoId: v.optional(v.id("memos")),
    href: v.string(),
    where: v.string(), // "#general", or the memo's title
    quote: v.optional(v.string()), // the memo passage a discussion is on
    level: v.union(v.literal("ping"), v.literal("inbox")),
    reason: v.string(), // the strongest since it was last read: mention, reply, bot, new, active
    actorIds: v.array(v.id("profiles")), // the latest few, newest first
    agentName: v.optional(v.string()), // the latest item came from the actor's agent
    count: v.number(), // unread items; 0 = read
    snippet: v.string(),
    latestAt: v.number(),
    readAt: v.optional(v.number()),
    lastActiveAt: v.optional(v.number()), // they last posted in it or looked at it
  })
    .index("by_profile_target", ["profileId", "targetId"])
    .index("by_profile_latest", ["profileId", "latestAt"])
    .index("by_target", ["targetId"]),

  // What each run did, step by step, for /improvements/<number>.
  improvementLogs: defineTable({
    improvementId: v.id("improvements"),
    seq: v.number(),
    at: v.number(),
    kind: logKind,
    text: v.string(),
  }).index("by_improvement", ["improvementId", "seq"]),
});
