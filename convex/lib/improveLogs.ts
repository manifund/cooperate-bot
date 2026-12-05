// The log of a @bot run (/improvements/<number>). The runner sends what the agent does in
// batches (convex/runner.ts#log); checklist steps and the final status are added here too.
import { v, type Infer } from "convex/values";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { logKind } from "../schema";
import { LOG_BATCH_EVENTS, LOG_EVENT_CHARS, LOG_RUN_EVENTS, clip } from "./improve";

export const logEvent = v.object({
  kind: logKind,
  text: v.string(),
  ago: v.optional(v.number()), // ms before it was sent, so the sandbox's clock doesn't matter
});
type LogEvent = Infer<typeof logEvent>;

export async function appendLogs(
  ctx: MutationCtx,
  improvementId: Id<"improvements">,
  events: LogEvent[],
) {
  if (events.length === 0) return;
  const last = await ctx.db
    .query("improvementLogs")
    .withIndex("by_improvement", (q) => q.eq("improvementId", improvementId))
    .order("desc")
    .first();
  let seq = last?.seq ?? 0;
  const now = Date.now();
  for (const e of events.slice(0, LOG_BATCH_EVENTS)) {
    // Steps and errors still get in past the cap, so a long run's log shows how it ended.
    if (seq >= LOG_RUN_EVENTS && e.kind !== "step" && e.kind !== "error") continue;
    seq++;
    await ctx.db.insert("improvementLogs", {
      improvementId,
      seq,
      at: now - Math.min(Math.max(e.ago ?? 0, 0), 60 * 60_000),
      kind: e.kind,
      text: clip(e.text, LOG_EVENT_CHARS),
    });
  }
}
