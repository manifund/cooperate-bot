// Agent keys: how a person's AI signs in to the MCP server (convex/mcp.ts). People make them
// on /agents. A key acts as its owner, labelled as their agent ("Austin's Claude"), with the
// same permissions they have. Only the key's SHA-256 is stored.
import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
  type QueryCtx,
} from "./_generated/server";
import { getBot } from "./lib/bot";
import { hashRunToken } from "./lib/improve";
import { getViewer, isAdminEmail, requireParticipant } from "./lib/viewer";

const KEY_PREFIX = "cb_";
const MAX_KEYS = 10;

// Who a tool call runs as. Anonymous callers can only read.
export type Actor = {
  profileId: Id<"profiles">;
  name: string; // the person's name, or "bot"
  agentName?: string; // set for agent keys: shows as "<name>'s <agentName>"
  bot: boolean;
  isAdmin: boolean;
  canWrite: boolean;
};

export const actorValidator = v.object({
  profileId: v.id("profiles"),
  name: v.string(),
  agentName: v.optional(v.string()),
  bot: v.boolean(),
  isAdmin: v.boolean(),
  canWrite: v.boolean(),
});

function actorFor(p: Doc<"profiles">, agentName?: string): Actor {
  const isAdmin = !p.bot && isAdminEmail(p.email);
  return {
    profileId: p._id,
    name: p.bot ? "bot" : p.name,
    agentName,
    bot: !!p.bot,
    isAdmin,
    canWrite: p.status === "accepted" || isAdmin,
  };
}

export const myKeys = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await getViewer(ctx);
    if (!viewer?.profile) return null;
    const rows = await ctx.db
      .query("agentKeys")
      .withIndex("by_profile", (q) => q.eq("profileId", viewer.profile!._id))
      .collect();
    return {
      ownerName: viewer.profile.name,
      canParticipate: viewer.canParticipate,
      keys: rows
        .filter((k) => !k.revokedAt)
        .map((k) => ({
          _id: k._id,
          name: k.name,
          prefix: k.prefix,
          createdAt: k._creationTime,
          lastUsedAt: k.lastUsedAt ?? null,
        })),
    };
  },
});

// Returns the key once; it can't be shown again.
export const createKey = mutation({
  args: { name: v.string() },
  handler: async (ctx, { name }) => {
    const me = await requireParticipant(ctx);
    const clean = name.trim().replace(/\s+/g, " ").slice(0, 40);
    if (!clean) throw new ConvexError("Name your agent, e.g. Claude.");
    const live = (
      await ctx.db
        .query("agentKeys")
        .withIndex("by_profile", (q) => q.eq("profileId", me._id))
        .collect()
    ).filter((k) => !k.revokedAt);
    if (live.length >= MAX_KEYS)
      throw new ConvexError(`You can have up to ${MAX_KEYS} keys. Revoke one first.`);
    const bytes = crypto.getRandomValues(new Uint8Array(24));
    const key =
      KEY_PREFIX +
      btoa(String.fromCharCode(...bytes))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");
    await ctx.db.insert("agentKeys", {
      profileId: me._id,
      name: clean,
      keyHash: await hashRunToken(key),
      prefix: key.slice(0, KEY_PREFIX.length + 4),
    });
    return key;
  },
});

export const revokeKey = mutation({
  args: { id: v.id("agentKeys") },
  handler: async (ctx, { id }) => {
    const viewer = await getViewer(ctx);
    const k = await ctx.db.get(id);
    if (!k || !viewer?.profile || k.profileId !== viewer.profile._id) return;
    await ctx.db.patch(id, { revokedAt: Date.now() });
  },
});

async function byKey(ctx: QueryCtx, key: string) {
  const row = await ctx.db
    .query("agentKeys")
    .withIndex("by_hash", (q) => q.eq("keyHash", key))
    .unique();
  if (!row || row.revokedAt) return null;
  const p = await ctx.db.get(row.profileId);
  return p && !p.bot ? { row, actor: actorFor(p, row.name) } : null;
}

// The actor for a bearer token: an agent key ("cb_…"), or a running @bot code run's own key
// ("run.<id>.<token>", see app/api/improve and scripts/improve-runner/agent.ts), which acts as
// the bot. Null if it's neither.
export const resolveToken = internalQuery({
  args: { token: v.string() },
  handler: async (ctx, { token }): Promise<{ actor: Actor; keyId?: Id<"agentKeys"> } | null> => {
    if (token.startsWith(KEY_PREFIX)) {
      const found = await byKey(ctx, await hashRunToken(token));
      return found ? { actor: found.actor, keyId: found.row._id } : null;
    }
    const m = /^run\.([^.]+)\.(.+)$/.exec(token);
    if (!m) return null;
    const id = ctx.db.normalizeId("improvements", m[1]);
    const r = id && (await ctx.db.get(id));
    if (!r || r.status !== "running" || r.runTokenHash !== (await hashRunToken(m[2]))) return null;
    return { actor: await botActor(ctx, r) };
  },
});

// The bot, with an organizer's rights when an organizer started the run.
export async function botActor(ctx: QueryCtx, run?: Doc<"improvements"> | null): Promise<Actor> {
  const bot = await getBot(ctx);
  if (!bot) throw new ConvexError("The bot's profile is missing. Run seed:all.");
  const requester = run && (await ctx.db.get(run.requesterId));
  const forOrganizer = !!requester && !requester.bot && isAdminEmail(requester.email);
  return { ...actorFor(bot), isAdmin: forOrganizer };
}

export const botActorQuery = internalQuery({
  args: { run: v.optional(v.id("improvements")) },
  handler: async (ctx, { run }) => await botActor(ctx, run && (await ctx.db.get(run))),
});

export const touchKey = internalMutation({
  args: { id: v.id("agentKeys") },
  handler: async (ctx, { id }) => {
    const k = await ctx.db.get(id);
    // At most once a minute, to keep writes down.
    if (k && (!k.lastUsedAt || Date.now() - k.lastUsedAt > 60_000))
      await ctx.db.patch(id, { lastUsedAt: Date.now() });
  },
});
