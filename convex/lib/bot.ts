import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { BOT_EMAIL } from "./improve";

// The bot's profile: it authors the starter memos and answers @bot in chat.
export async function getBot(ctx: QueryCtx | MutationCtx) {
  return await ctx.db
    .query("profiles")
    .withIndex("by_email", (q) => q.eq("email", BOT_EMAIL))
    .unique();
}

export async function ensureBot(ctx: MutationCtx): Promise<Id<"profiles">> {
  const existing = await getBot(ctx);
  if (existing) return existing._id;
  return await ctx.db.insert("profiles", {
    email: BOT_EMAIL,
    name: "cooperate.bot",
    status: "accepted",
    bot: true,
  });
}

// Inserts a message, bumping its thread's reply count if it's a reply.
export async function insertMessage(
  ctx: MutationCtx,
  args: {
    channelId: Id<"channels">;
    authorId: Id<"profiles">;
    body: string;
    parentId?: Id<"messages">;
    improvementId?: Id<"improvements">;
    images?: Id<"_storage">[];
    agentName?: string;
  },
) {
  if (args.parentId) {
    const parent = await ctx.db.get(args.parentId);
    if (parent)
      await ctx.db.patch(parent._id, {
        replyCount: (parent.replyCount ?? 0) + 1,
        lastReplyAt: Date.now(),
      });
  }
  return await ctx.db.insert("messages", args);
}

export async function postAsBot(
  ctx: MutationCtx,
  args: {
    channelId: Id<"channels">;
    body: string;
    parentId?: Id<"messages">;
    improvementId?: Id<"improvements">;
  },
) {
  const authorId = await ensureBot(ctx);
  return await insertMessage(ctx, { ...args, authorId });
}

// Says hello in #general the first time someone is accepted, once per person.
export async function welcome(ctx: MutationCtx, profileId: Id<"profiles">) {
  const p = await ctx.db.get(profileId);
  if (!p || p.bot || p.welcomed || p.status !== "accepted") return;
  if (p.name.includes("@")) return; // invited without a name: never post an email
  await ctx.db.patch(p._id, { welcomed: true });
  const general = await ctx.db
    .query("channels")
    .withIndex("by_slug", (q) => q.eq("slug", "general"))
    .unique();
  if (!general) return;
  const about = p.affiliation ? ` from ${p.affiliation}` : "";
  await postAsBot(ctx, {
    channelId: general._id,
    body: `Welcome, ${p.name}${about}! Glad you’re joining us.`,
  });
}

// Public URLs of a message's attached images, so the bot and agents can look at them.
export async function imageUrls(ctx: QueryCtx | MutationCtx, m: Doc<"messages">) {
  const urls = await Promise.all((m.images ?? []).map((id) => ctx.storage.getUrl(id)));
  return urls.filter((u): u is string => !!u);
}
