import { ConvexHttpClient } from "convex/browser";
import { api } from "@/convex/_generated/api";
import { toMarkdown } from "@/lib/markdown";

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
    `${site}${memo.home ? "/" : `/memos/${memo.slug}`}`,
    memo.sourceUrl ? `Summary of ${memo.sourceUrl}` : "",
    "",
  ].join("\n");
  return new Response(head + toMarkdown(JSON.parse(memo.body)), {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
}
