import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { mutation, type MutationCtx } from "./_generated/server";
import { requireParticipant } from "./lib/viewer";

// Image hosting for memos and chat, in Convex file storage. The browser asks for an upload URL,
// POSTs the file there, then calls `save`, which checks it and returns its public URL.
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif"];

export const uploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requireParticipant(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});

export const save = mutation({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, { storageId }) => {
    const me = await requireParticipant(ctx);
    const file = await ctx.db.system.get(storageId);
    if (!file) throw new ConvexError("That upload didn't finish. Try again.");
    const type = file.contentType ?? "";
    if (!IMAGE_TYPES.includes(type) || file.size > MAX_IMAGE_BYTES) {
      await ctx.storage.delete(storageId);
      throw new ConvexError(
        IMAGE_TYPES.includes(type)
          ? "Images can be up to 10 MB."
          : "Only PNG, JPEG, GIF, WebP and AVIF images can be uploaded.",
      );
    }
    const existing = await ctx.db
      .query("uploads")
      .withIndex("by_storage", (q) => q.eq("storageId", storageId))
      .unique();
    if (existing && existing.authorId !== me._id) throw new ConvexError("That isn't your upload.");
    if (!existing)
      await ctx.db.insert("uploads", {
        storageId,
        authorId: me._id,
        contentType: type,
        size: file.size,
      });
    const url = await ctx.storage.getUrl(storageId);
    if (!url) throw new ConvexError("That upload is gone. Try again.");
    return { storageId, url };
  },
});

// Throws unless every file is an image this person uploaded.
export async function requireOwnUploads(
  ctx: MutationCtx,
  authorId: Id<"profiles">,
  storageIds: Id<"_storage">[],
) {
  for (const storageId of storageIds) {
    const row = await ctx.db
      .query("uploads")
      .withIndex("by_storage", (q) => q.eq("storageId", storageId))
      .unique();
    if (!row || row.authorId !== authorId) throw new ConvexError("That image didn't upload.");
  }
}
