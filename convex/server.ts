// Functions only the site's own server calls (app/api/improve, lib/improve-finish.ts,
// app/improvements/actions.ts), guarded by CONVEX_SERVER_SECRET. The sandbox never has it.
import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, type MutationCtx } from "./_generated/server";
import { applyReport } from "./improvements";
import { AGENT_MODEL, GLOBAL_DAILY_LIMIT, hashRunToken } from "./lib/improve";
import { checkServerSecret } from "./lib/viewer";
import schema from "./schema";

const SITE = process.env.SITE_URL ?? "https://cooperate.bot";

// Marks a queued code run as running and returns what the runner needs. Null if it was
// already claimed, so a retried request can't start a second sandbox. `runTokenHash` is the
// hash of the key the route hands the sandbox (convex/runner.ts).
export const claimImprovement = mutation({
  args: { secret: v.string(), id: v.id("improvements"), runTokenHash: v.string() },
  handler: async (ctx, { secret, id, runTokenHash }) => {
    checkServerSecret(secret);
    const r = await ctx.db.get(id);
    if (!r || r.status !== "queued" || r.waitingOn || r.kind !== "code") return null;
    await ctx.db.patch(id, {
      status: "running",
      startedAt: Date.now(),
      runTokenHash,
      model: AGENT_MODEL,
    });
    const [root, replies] = await Promise.all([
      ctx.db.get(r.threadId),
      ctx.db
        .query("messages")
        .withIndex("by_parent", (q) => q.eq("parentId", r.threadId))
        .take(200),
    ]);
    const names = new Map<string, string>();
    const thread: { author: string; text: string }[] = [];
    for (const m of [root, ...replies]) {
      if (!m) continue;
      if (!names.has(m.authorId)) {
        const p = await ctx.db.get(m.authorId);
        names.set(m.authorId, p?.bot ? "bot" : (p?.name ?? "Someone"));
      }
      let text = m.body;
      if (m.improvementId) {
        // The bot's own cards: what that run did, instead of the empty body.
        const earlier = await ctx.db.get(m.improvementId);
        if (!earlier || earlier._id === id) continue;
        text = `[Run #${earlier.number}, ${earlier.status}${earlier.prNumber ? `, PR #${earlier.prNumber}` : ""}] ${earlier.summary ?? earlier.error ?? ""}`;
      }
      thread.push({ author: names.get(m.authorId)!, text });
    }
    return {
      number: r.number,
      branch: r.branch,
      prNumber: r.prNumber ?? null,
      ...(await whoAndWhere(ctx, r)),
      thread: thread.slice(-60),
      otherWork: await otherWork(ctx, r),
    };
  },
});

// Other threads' open PRs and latest merges, so the agent knows what else is changing.
async function otherWork(ctx: MutationCtx, r: Doc<"improvements">) {
  const rows = await ctx.db.query("improvements").withIndex("by_number").order("desc").take(100);
  const line = (e: Doc<"improvements">) => ({
    prNumber: e.prNumber!,
    title: e.title ?? e.request.slice(0, 80),
    branch: e.branch,
    files: (e.files ?? []).slice(0, 12),
  });
  return {
    open: rows
      .filter((e) => e.threadId !== r.threadId && e.status === "pr" && e.prNumber)
      .slice(0, 15)
      .map(line),
    merged: rows
      .filter((e) => e.status === "merged" && e.prNumber)
      .slice(0, 8)
      .map(line),
  };
}

async function whoAndWhere(ctx: MutationCtx, r: Doc<"improvements">) {
  const [requester, channel] = await Promise.all([
    ctx.db.get(r.requesterId),
    ctx.db.get(r.channelId),
  ]);
  return {
    request: r.request,
    requester: requester?.name ?? "Someone",
    channel: channel?.name ?? "chat",
    threadUrl: `${SITE}/chat/${channel?.slug ?? "general"}/${r.threadId}`,
  };
}

// The run, if `runToken` is the key for it and it's still going.
export async function checkRunToken(ctx: MutationCtx, id: Id<"improvements">, runToken: string) {
  const r = await ctx.db.get(id);
  if (
    !r ||
    r.status !== "running" ||
    !r.runTokenHash ||
    r.runTokenHash !== (await hashRunToken(runToken))
  )
    throw new ConvexError("This run has ended.");
  return r;
}

// The sandbox is done and asks /api/improve to push its changes. Retires the run's key, so
// this happens once and the sandbox can't report anything after it.
export const startFinish = mutation({
  args: { secret: v.string(), id: v.id("improvements"), runToken: v.string() },
  handler: async (ctx, { secret, id, runToken }) => {
    checkServerSecret(secret);
    const r = await checkRunToken(ctx, id, runToken);
    await ctx.db.patch(id, { runTokenHash: undefined });
    return {
      number: r.number,
      branch: r.branch,
      prNumber: r.prNumber ?? null,
      sandboxId: r.sandboxId ?? null,
      backendAutoMerges: await backendAutoMerges(ctx),
      ...(await whoAndWhere(ctx, r)),
    };
  },
});

// Changes under convex/ that merged without an organizer in the last 24 hours.
async function backendAutoMerges(ctx: MutationCtx) {
  const since = Date.now() - 24 * 60 * 60 * 1000;
  const merged = await ctx.db
    .query("improvements")
    .withIndex("by_status", (q) => q.eq("status", "merged"))
    .order("desc")
    .take(GLOBAL_DAILY_LIMIT);
  return merged.filter(
    (r) =>
      r.touchesConvex &&
      !r.decidedBy &&
      r.verdict?.startsWith("merge:") &&
      (r.finishedAt ?? 0) >= since,
  ).length;
}

// What reportImprovement may set: any field except the ones fixed when the run is created or
// owned by other code.
const improvementPatch = schema.tables.improvements.validator
  .omit(
    "number",
    "requesterId",
    "channelId",
    "threadId",
    "requestMessageId",
    "request",
    "kind",
    "branch",
    "previousId",
    "steps",
    "waitingOn",
    "runTokenHash",
  )
  .partial();

// Progress and results from the route, and organizers' Merge / Close.
export const reportImprovement = mutation({
  args: {
    secret: v.string(),
    id: v.id("improvements"),
    step: v.optional(v.string()),
    fail: v.optional(v.boolean()),
    patch: v.optional(improvementPatch),
  },
  handler: async (ctx, { secret, id, step, fail, patch }) => {
    checkServerSecret(secret);
    const r = await ctx.db.get(id);
    if (r) await applyReport(ctx, r, { step, fail, patch });
  },
});
