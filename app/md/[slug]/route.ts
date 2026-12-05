import { ConvexHttpClient } from "convex/browser";
import { api } from "@/convex/_generated/api";
import { hasSchedule, toMarkdown } from "@/lib/markdown";
import { memoPath } from "@/lib/memo-path";
import { scheduleMarkdown } from "@/lib/schedule";

// /memos/<slug>.md (rewritten here in next.config.ts): a memo as Markdown, for LLMs.
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const convex = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);
  const memo = await convex.query(api.memos.get, { slug });
  if (!memo || memo.draft) return new Response("Not found\n", { status: 404 });
  const site = process.env.SITE_URL ?? "https://cooperate.bot";
  const head = [
    `# ${memo.title}`,
    "",
    `${site}${memoPath(memo)}`,
    memo.sourceUrl ? `Summary of ${memo.sourceUrl}` : "",
    "",
  ].join("\n");
  const doc = JSON.parse(memo.body);
  const schedule = hasSchedule(doc)
    ? scheduleMarkdown(await convex.query(api.memos.list, {}), site)
    : undefined;
  return new Response(head + toMarkdown(doc, { schedule }), {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
}
