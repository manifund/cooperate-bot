// Functions the sandbox runner (scripts/improve-runner.ts) calls while it works. The sandbox
// never sees CONVEX_SERVER_SECRET: /api/improve gives it a random key for its own run, and
// these accept only that key, only for that run, and only while it's going.
import { v } from "convex/values";
import { mutation } from "./_generated/server";
import { applyReport } from "./improvements";
import { appendLogs, logEvent } from "./lib/improveLogs";
import { checkRunToken } from "./server";

export const report = mutation({
  args: { id: v.id("improvements"), runToken: v.string(), step: v.string() },
  handler: async (ctx, { id, runToken, step }) => {
    const r = await checkRunToken(ctx, id, runToken);
    await applyReport(ctx, r, { step: step.slice(0, 200) });
  },
});

export const log = mutation({
  args: { id: v.id("improvements"), runToken: v.string(), events: v.array(logEvent) },
  handler: async (ctx, { id, runToken, events }) => {
    await checkRunToken(ctx, id, runToken);
    await appendLogs(ctx, id, events);
  },
});
