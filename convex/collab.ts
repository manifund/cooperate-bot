// Memo bodies are edited together live: each editor sends ProseMirror steps, which the
// @convex-dev/prosemirror-sync component orders and rebases, so simultaneous edits merge
// instead of overwriting each other. The sync doc's id is the memo's id. Its snapshots are
// copied back into memos.body/text, which previews, /md and llms.txt read.
import { ProsemirrorSync } from "@convex-dev/prosemirror-sync";
import type { JSONContent } from "@tiptap/core";
import { ConvexError } from "convex/values";
import { components } from "./_generated/api";
import type { DataModel, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import { getViewer, requireParticipant } from "./lib/viewer";

export const memoSync = new ProsemirrorSync<Id<"memos">>(components.prosemirrorSync);

async function memoOrThrow(ctx: QueryCtx, id: string) {
  const memoId = ctx.db.normalizeId("memos", id);
  const memo = memoId && (await ctx.db.get(memoId));
  if (!memo) throw new ConvexError("Memo not found.");
  return memo;
}

async function checkWrite(ctx: MutationCtx, id: string) {
  await requireParticipant(ctx);
  const memo = await memoOrThrow(ctx, id);
  if (memo.home && !(await getViewer(ctx))?.isAdmin)
    throw new ConvexError("Only organizers can edit the homepage.");
}

export const { getSnapshot, submitSnapshot, latestVersion, getSteps, submitSteps } =
  memoSync.syncApi<DataModel>({
    checkRead: async (ctx, id) => void (await memoOrThrow(ctx, id)), // memos are public
    checkWrite,
    onSnapshot: async (ctx, id, snapshot) => {
      const memo = await memoOrThrow(ctx, id);
      if (snapshot === memo.body) return;
      const me = (await getViewer(ctx))?.profile;
      await ctx.db.patch(memo._id, {
        body: snapshot,
        text: docText(JSON.parse(snapshot)),
        updatedAt: Date.now(),
        updatedBy: me?._id ?? memo.updatedBy,
      });
    },
  });

// Starts a memo's sync doc from its stored body, if it doesn't have one yet.
export async function ensureSyncDoc(ctx: MutationCtx, memoId: Id<"memos">, body: string) {
  const version = await ctx.runQuery(components.prosemirrorSync.lib.latestVersion, { id: memoId });
  if (version !== null) return false;
  await memoSync.create(ctx, memoId, JSON.parse(body));
  return true;
}

// One-off, for memos written before live editing: `bunx convex run collab:backfill`.
// (Editors also create a missing sync doc when they open the memo.)
export const backfill = internalMutation({
  args: {},
  handler: async (ctx) => {
    let created = 0;
    for (const memo of await ctx.db.query("memos").collect())
      if (await ensureSyncDoc(ctx, memo._id, memo.body)) created++;
    return created;
  },
});

// Plain text of a Tiptap document, one line per block, like editor.getText().
export function docText(doc: JSONContent): string {
  const lines: string[] = [];
  const walk = (n: JSONContent) => {
    if (n.type === "image") return;
    if (n.content?.some((c) => c.type === "text" || c.type === "hardBreak"))
      lines.push(n.content.map((c) => (c.type === "hardBreak" ? "\n" : (c.text ?? ""))).join(""));
    else (n.content ?? []).forEach(walk);
  };
  walk(doc);
  return lines.join("\n");
}

export async function deleteSyncDoc(ctx: MutationCtx, memoId: Id<"memos">) {
  await ctx.runMutation(components.prosemirrorSync.lib.deleteDocument, { id: memoId });
}
