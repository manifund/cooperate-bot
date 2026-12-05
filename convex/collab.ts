// Memo bodies are edited together live: each editor sends ProseMirror steps, which the
// @convex-dev/prosemirror-sync component orders and rebases, so simultaneous edits merge
// instead of overwriting each other. The sync doc's id is the memo's id. Its snapshots are
// copied back into memos.body/text, which previews, /md and llms.txt read.
import { ProsemirrorSync } from "@convex-dev/prosemirror-sync";
import { getSchema, type JSONContent } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import { Node } from "@tiptap/pm/model";
import { Transform } from "@tiptap/pm/transform";
import StarterKit from "@tiptap/starter-kit";
import { ConvexError } from "convex/values";
import { components } from "./_generated/api";
import type { DataModel, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import { getViewer, requireParticipant } from "./lib/viewer";
import { CommentMark } from "../components/memo/comment-mark";
import { ScheduleNode } from "../components/memo/schedule-node";
import { isSitePage } from "../lib/memo-path";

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
  if (isSitePage(memo) && !(await getViewer(ctx))?.isAdmin)
    throw new ConvexError("Only organizers can edit this page.");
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

// The editor's schema (components/memo/editor.tsx), for edits made on the server.
const schema = getSchema([StarterKit, Image, CommentMark, ScheduleNode]);

// Server-side edits (agents) go in as steps, so they merge with whatever people are typing
// and reach open editors. Then the stored copy is refreshed, since no client snapshots it.
async function transformMemo(ctx: MutationCtx, memoId: Id<"memos">, fn: (doc: Node) => Transform) {
  const memo = await ctx.db.get(memoId);
  if (!memo) throw new ConvexError("Memo not found.");
  await ensureSyncDoc(ctx, memoId, memo.body);
  await memoSync.transform(ctx, memoId, schema, fn);
  const { doc } = await memoSync.getDoc(ctx, memoId, schema);
  const json = doc.toJSON() as JSONContent;
  return { body: JSON.stringify(json), text: docText(json) };
}

// Replaces the whole body. Inline comment highlights in it are lost.
export async function replaceMemoBody(ctx: MutationCtx, memoId: Id<"memos">, next: JSONContent) {
  const content = Node.fromJSON(schema, next).content;
  return await transformMemo(ctx, memoId, (doc) =>
    new Transform(doc).replaceWith(0, doc.content.size, content),
  );
}

// Replaces one exact run of text (within a paragraph, heading or list item), keeping the
// formatting and comment highlights around it.
export async function replaceMemoText(
  ctx: MutationCtx,
  memoId: Id<"memos">,
  find: string,
  replace: string,
) {
  if (!find) throw new ConvexError("Give the text to find.");
  return await transformMemo(ctx, memoId, (doc) => {
    const hits: number[] = [];
    doc.descendants((node, pos) => {
      if (!node.isTextblock) return true;
      // One character per position: text as is, other inline nodes as a placeholder.
      const text = node.textBetween(0, node.content.size, undefined, "\ufffc");
      for (let i = text.indexOf(find); i !== -1; i = text.indexOf(find, i + 1))
        hits.push(pos + 1 + i);
      return false;
    });
    if (!hits.length)
      throw new ConvexError("That text isn't in the memo (it must sit within one paragraph).");
    if (hits.length > 1)
      throw new ConvexError(`That text appears ${hits.length} times. Include more of it.`);
    const [from, to] = [hits[0], hits[0] + find.length];
    const tr = new Transform(doc);
    if (!replace) return tr.delete(from, to);
    const $from = doc.resolve(from);
    const marks = $from.marksAcross(doc.resolve(to)) ?? $from.marks(); // keep its formatting
    return tr.replaceWith(from, to, schema.text(replace, marks));
  });
}
