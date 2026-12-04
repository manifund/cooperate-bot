import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

// requested: RSVP'd, waiting on an organizer. accepted: can comment, write memos, chat.
export const rsvpStatus = v.union(
  v.literal("requested"),
  v.literal("accepted"),
  v.literal("declined"),
);

export const aiAlong = v.union(
  v.literal("no"),
  v.literal("claude"),
  v.literal("chatgpt"),
  v.literal("other"),
);

// Named reacts, used on memos and comments.
export const REACT_KINDS = ["agree", "crux", "citation", "trade"] as const;
export const reactKind = v.union(
  v.literal("agree"),
  v.literal("crux"),
  v.literal("citation"),
  v.literal("trade"),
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
  })
    .index("by_email", ["email"])
    .index("by_status", ["status"]),

  // A memo is a Tiptap document anyone accepted can edit, like a shared doc.
  // The homepage is itself a memo (home: true, number 0).
  memos: defineTable({
    title: v.string(),
    slug: v.optional(v.string()),
    number: v.optional(v.number()), // 0, 1, 2… in the sidebar; mirrors have none
    status: v.optional(v.union(v.literal("draft"), v.literal("published"))), // unset = published
    home: v.optional(v.boolean()),
    authorId: v.id("profiles"),
    body: v.string(), // Tiptap JSON
    text: v.string(), // plain text, for previews and LLMs
    // Mirrors of memos published elsewhere.
    sourceUrl: v.optional(v.string()),
    sourceAuthor: v.optional(v.string()),
    updatedAt: v.number(),
    updatedBy: v.id("profiles"),
  })
    .index("by_updated", ["updatedAt"])
    .index("by_slug", ["slug"]),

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
  })
    .index("by_memo", ["memoId"])
    .index("by_memo_anchor", ["memoId", "anchorId"]),

  // Reactions on a memo, or on one of its comments.
  reactions: defineTable({
    memoId: v.id("memos"),
    commentId: v.optional(v.id("memoComments")),
    profileId: v.id("profiles"),
    emoji: v.string(), // a react kind (REACT_KINDS); the column name predates named reacts
  })
    .index("by_memo", ["memoId"])
    .index("by_target_profile_emoji", [
      "memoId",
      "commentId",
      "profileId",
      "emoji",
    ]),

  channels: defineTable({
    slug: v.string(),
    name: v.string(),
    description: v.string(),
    order: v.number(),
  }).index("by_slug", ["slug"]),

  messages: defineTable({
    channelId: v.id("channels"),
    authorId: v.id("profiles"),
    body: v.string(), // plain text
    editedAt: v.optional(v.number()),
  }).index("by_channel", ["channelId"]),
});
