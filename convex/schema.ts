import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

// requested: RSVP'd, waiting on an organizer. accepted: can comment, write memos, chat.
export const rsvpStatus = v.union(
  v.literal("requested"),
  v.literal("accepted"),
  v.literal("declined"),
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
    status: rsvpStatus,
    bot: v.optional(v.boolean()), // the cooperate.bot system account (seeded memos)
  })
    .index("by_email", ["email"])
    .index("by_status", ["status"]),

  // A memo is a Tiptap document anyone accepted can edit, like a shared doc.
  memos: defineTable({
    title: v.string(),
    authorId: v.id("profiles"),
    body: v.string(), // Tiptap JSON
    text: v.string(), // plain text, for previews and LLMs
    // Mirrors of memos published elsewhere.
    sourceUrl: v.optional(v.string()),
    sourceAuthor: v.optional(v.string()),
    updatedAt: v.number(),
    updatedBy: v.id("profiles"),
  }).index("by_updated", ["updatedAt"]),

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
    emoji: v.string(),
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
