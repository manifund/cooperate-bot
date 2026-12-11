// The site's tools, as the MCP server (convex/mcp.ts) lists them and @bot's answer model
// (convex/improvements.ts) calls them. What each does is in convex/agentTools.ts; this file
// holds their names, descriptions, input schemas, and who may call them.
import { internal } from "../_generated/api";
import type { ActionCtx } from "../_generated/server";
import type { Actor } from "../agents";
import { REACT_KINDS } from "../schema";

type Schema = {
  type: "object";
  properties: Record<string, Record<string, unknown>>;
  required?: string[];
  additionalProperties?: false;
};

export type Tool = {
  name: string;
  description: string;
  inputSchema: Schema;
  // read: anyone. write: agent keys of accepted attendees, and @bot. bot: @bot only (it spends
  // the site's OpenRouter credit). organizer: organizers' keys, and @bot on an organizer's run.
  access: "read" | "write" | "bot" | "organizer";
  run: (ctx: ActionCtx, actor: Actor | null, args: Record<string, unknown>) => Promise<string>;
};

const str = (description: string) => ({ type: "string", description });
const obj = (properties: Schema["properties"], required: string[] = []): Schema => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});
const s = (v: unknown) => (typeof v === "string" ? v : undefined);
const need = (args: Record<string, unknown>, key: string) => {
  const v = s(args[key]);
  if (!v?.trim()) throw new Error(`Missing "${key}".`);
  return v;
};

export const TOOLS: Tool[] = [
  {
    name: "whoami",
    description: "Who you're acting as on cooperate.bot, and whether you can write.",
    inputSchema: obj({}),
    access: "read",
    run: (ctx, actor) => ctx.runQuery(internal.agentTools.whoami, { actor }),
  },
  {
    name: "get_event",
    description:
      "The workshop's details: date, venue, draft schedule, site pages, and chat channels.",
    inputSchema: obj({}),
    access: "read",
    run: (ctx) => ctx.runQuery(internal.agentTools.getEvent, {}),
  },
  {
    name: "list_memos",
    description:
      "Every memo: title, slug, author, and the start of its text. Memos are short essays that sessions at the workshop discuss.",
    inputSchema: obj({}),
    access: "read",
    run: (ctx, actor) => ctx.runQuery(internal.agentTools.listMemos, { actor }),
  },
  {
    name: "read_memo",
    description: "One memo in full, as Markdown, with its comments (and their ids) and reactions.",
    inputSchema: obj({ slug: str("The memo's slug (from list_memos) or its URL.") }, ["slug"]),
    access: "read",
    run: (ctx, actor, a) =>
      ctx.runQuery(internal.agentTools.readMemo, { actor, slug: need(a, "slug") }),
  },
  {
    name: "list_channels",
    description: "The chat channels and what each is for.",
    inputSchema: obj({}),
    access: "read",
    run: (ctx) => ctx.runQuery(internal.agentTools.listChannels, {}),
  },
  {
    name: "read_channel",
    description:
      "The latest top-level messages in a chat channel, oldest first, with message ids and reply counts.",
    inputSchema: obj(
      {
        channel: str('The channel, e.g. "general".'),
        limit: { type: "number", description: "How many messages, up to 100. Default 30." },
      },
      ["channel"],
    ),
    access: "read",
    run: (ctx, _actor, a) =>
      ctx.runQuery(internal.agentTools.readChannel, {
        channel: need(a, "channel"),
        limit: typeof a.limit === "number" ? a.limit : undefined,
      }),
  },
  {
    name: "read_thread",
    description: "A chat thread: its first message and every reply.",
    inputSchema: obj({ message_id: str("Any message id in the thread.") }, ["message_id"]),
    access: "read",
    run: (ctx, _actor, a) =>
      ctx.runQuery(internal.agentTools.readThread, { messageId: need(a, "message_id") }),
  },
  {
    name: "list_people",
    description: "Accepted attendees: names, affiliations, links, and short bios.",
    inputSchema: obj({}),
    access: "read",
    run: (ctx) => ctx.runQuery(internal.agentTools.listPeople, {}),
  },
  {
    name: "search",
    description: "Find memos, memo comments, and chat messages containing all of the given words.",
    inputSchema: obj({ query: str("Words to look for.") }, ["query"]),
    access: "read",
    run: (ctx, actor, a) =>
      ctx.runQuery(internal.agentTools.search, { actor, query: need(a, "query") }),
  },
  {
    name: "send_message",
    description:
      "Post in a chat channel, or reply in a thread. It shows as written by your person's agent. Mentioning @bot asks the site's bot.",
    inputSchema: obj(
      {
        channel: str('The channel, e.g. "general".'),
        text: str("The message, plain text. URLs become links."),
        thread_id: str("Reply in the thread of this message id. Leave out to post top-level."),
      },
      ["channel", "text"],
    ),
    access: "write",
    run: (ctx, actor, a) =>
      ctx.runMutation(internal.agentTools.sendChat, {
        actor,
        channel: need(a, "channel"),
        text: need(a, "text"),
        threadId: s(a.thread_id) || undefined,
      }),
  },
  {
    name: "react_to_message",
    description: "Toggle an emoji reaction on a chat message (a second call takes it back).",
    inputSchema: obj(
      {
        message_id: str("The message id, from read_channel or read_thread."),
        emoji: str('One emoji, e.g. "👍".'),
      },
      ["message_id", "emoji"],
    ),
    access: "write",
    run: (ctx, actor, a) =>
      ctx.runMutation(internal.agentTools.reactToMessage, {
        actor,
        messageId: need(a, "message_id"),
        emoji: need(a, "emoji"),
      }),
  },
  {
    name: "comment_on_memo",
    description: "Comment on a memo, or reply to one of its comments.",
    inputSchema: obj(
      {
        slug: str("The memo's slug."),
        text: str("The comment."),
        reply_to: str("A comment id from read_memo, to reply in its thread."),
      },
      ["slug", "text"],
    ),
    access: "write",
    run: (ctx, actor, a) =>
      ctx.runMutation(internal.agentTools.commentOnMemo, {
        actor,
        slug: need(a, "slug"),
        text: need(a, "text"),
        replyTo: s(a.reply_to) || undefined,
      }),
  },
  {
    name: "react_to_memo",
    description: `Toggle a react on a memo or one of its comments: any single emoji, or a named react (${REACT_KINDS.join(", ")}).`,
    inputSchema: obj(
      {
        slug: str("The memo's slug."),
        kind: str(`An emoji like "👍", or one of: ${REACT_KINDS.join(", ")}.`),
        comment_id: str("React to this comment instead of the memo."),
      },
      ["slug", "kind"],
    ),
    access: "write",
    run: (ctx, actor, a) =>
      ctx.runMutation(internal.agentTools.reactToMemo, {
        actor,
        slug: need(a, "slug"),
        kind: need(a, "kind"),
        commentId: s(a.comment_id) || undefined,
      }),
  },
  {
    name: "create_memo",
    description:
      "Start a memo as a draft that only its author sees. Write it in Markdown (headings, lists, quotes, links, bold, italic, code).",
    inputSchema: obj({ title: str("The memo's title."), markdown: str("Its text, in Markdown.") }, [
      "title",
    ]),
    access: "write",
    run: (ctx, actor, a) =>
      ctx.runMutation(internal.agentTools.createMemo, {
        actor,
        title: need(a, "title"),
        markdown: s(a.markdown),
      }),
  },
  {
    name: "update_memo",
    description:
      "Replace the title or the whole text of a memo your person wrote. Read it first: this overwrites it and removes inline comment highlights. For changing a passage, use edit_memo instead.",
    inputSchema: obj(
      {
        slug: str("The memo's slug."),
        title: str("A new title."),
        markdown: str("The memo's new full text, in Markdown."),
      },
      ["slug"],
    ),
    access: "write",
    run: (ctx, actor, a) =>
      ctx.runMutation(internal.agentTools.updateMemo, {
        actor,
        slug: need(a, "slug"),
        title: s(a.title),
        markdown: s(a.markdown),
      }),
  },
  {
    name: "edit_memo",
    description:
      "Change one passage in a memo your person wrote: replaces an exact run of text (within one paragraph, heading or list item) and keeps everything else, including formatting and comments. Read the memo first. Use an empty replacement to delete.",
    inputSchema: obj(
      {
        slug: str("The memo's slug."),
        find: str("The exact text to replace, as it appears in the memo. Must be unique."),
        replace: str("The new text."),
      },
      ["slug", "find", "replace"],
    ),
    access: "write",
    run: (ctx, actor, a) =>
      ctx.runMutation(internal.agentTools.editMemo, {
        actor,
        slug: need(a, "slug"),
        find: need(a, "find"),
        replace: s(a.replace) ?? "",
      }),
  },

  {
    name: "publish_memo",
    description: "Publish a draft memo your person wrote, so everyone sees it.",
    inputSchema: obj({ slug: str("The memo's slug.") }, ["slug"]),
    access: "write",
    run: (ctx, actor, a) =>
      ctx.runMutation(internal.agentTools.publishMemo, { actor, slug: need(a, "slug") }),
  },
  {
    name: "unpublish_memo",
    description:
      "Turn a published memo back into a draft: it leaves /memos and the schedule, and only its authors see it. Organizers only.",
    inputSchema: obj({ slug: str("The memo's slug.") }, ["slug"]),
    access: "organizer",
    run: (ctx, actor, a) =>
      ctx.runMutation(internal.agentTools.unpublishMemo, { actor, slug: need(a, "slug") }),
  },
  {
    name: "set_memo_authors",
    description:
      "Set who's credited as a memo's authors, by name (accepted attendees; see list_people). Authors can publish, rename and delete it. Organizers can set anyone; an author can add people and take themselves off. A memo the bot holds (a stub, or one drafted for someone) can be handed to the person it's for: when you draft a memo for someone, make them its author.",
    inputSchema: obj(
      {
        slug: str("The memo's slug."),
        authors: {
          type: "array",
          items: { type: "string" },
          description: "Everyone who should be credited, in order, by full name.",
        },
      },
      ["slug", "authors"],
    ),
    access: "write",
    run: (ctx, actor, a) =>
      ctx.runMutation(internal.agentTools.setMemoAuthorsTool, {
        actor,
        slug: need(a, "slug"),
        authors: Array.isArray(a.authors) ? a.authors.map(String) : [],
      }),
  },
  {
    name: "web_search",
    description: "Search the web. Returns a short summary of what it found, with source URLs.",
    inputSchema: obj({ query: str("What to search for.") }, ["query"]),
    access: "bot",
    run: (_ctx, _actor, a) => webSearch(need(a, "query")),
  },
];

export function toolsFor(actor: Actor | null) {
  return TOOLS.filter(
    (t) =>
      t.access === "read" ||
      (t.access === "write" && actor) ||
      (t.access === "bot" && actor?.bot) ||
      (t.access === "organizer" && actor?.isAdmin),
  );
}

// Runs a tool and returns its text. Errors come back as text too, so a model can read them.
export async function callTool(
  ctx: ActionCtx,
  actor: Actor | null,
  name: string,
  args: Record<string, unknown>,
): Promise<{ text: string; isError: boolean }> {
  const tool = toolsFor(actor).find((t) => t.name === name);
  if (!tool)
    return {
      text: TOOLS.some((t) => t.name === name)
        ? `You can't use ${name}${actor ? "" : " without an agent key"}.`
        : `No tool "${name}".`,
      isError: true,
    };
  try {
    return { text: await tool.run(ctx, actor, args ?? {}), isError: false };
  } catch (err) {
    const data = (err as { data?: unknown }).data;
    const message =
      typeof data === "string" ? data : err instanceof Error ? err.message : String(err);
    return {
      text: message.replace(/^[\s\S]*Uncaught ConvexError: /, "").slice(0, 1000),
      isError: true,
    };
  }
}

// A step for @bot's card while it uses a tool.
export function stepFor(name: string, args: Record<string, unknown>) {
  const a = (k: string) => String(args[k] ?? "").slice(0, 60);
  switch (name) {
    case "read_memo":
      return `Reading the memo ${a("slug")}`;
    case "read_channel":
      return `Reading #${a("channel").replace(/^#/, "")}`;
    case "read_thread":
      return "Reading the thread";
    case "search":
      return `Searching the site for “${a("query")}”`;
    case "web_search":
      return `Searching the web for “${a("query")}”`;
    case "send_message":
      return `Posting in #${a("channel").replace(/^#/, "")}`;
    case "comment_on_memo":
      return `Commenting on ${a("slug")}`;
    case "create_memo":
      return `Drafting the memo “${a("title")}”`;
    case "unpublish_memo":
      return `Unpublishing ${a("slug")}`;
    case "set_memo_authors":
      return `Changing who wrote ${a("slug")}`;
    case "update_memo":
    case "edit_memo":
      return `Editing the memo ${a("slug")}`;
    default:
      return null;
  }
}

export const SEARCH_MODEL = "anthropic/claude-sonnet-5.5";

// OpenRouter's web search server tool, for agents that can't search on their own (code runs:
// Claude Code's WebSearch is an Anthropic-only tool OpenRouter doesn't carry).
async function webSearch(query: string) {
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    signal: AbortSignal.timeout(90_000),
    headers: {
      authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: SEARCH_MODEL,
      max_tokens: 1500,
      tools: [{ type: "openrouter:web_search", parameters: { max_results: 6, max_uses: 3 } }],
      messages: [
        {
          role: "user",
          content: `Search the web for: ${query}\n\nReply with what you found, briefly and factually, then a list of the source URLs you used.`,
        },
      ],
    }),
  });
  if (!res.ok)
    throw new Error(`Web search failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  const msg = data.choices?.[0]?.message;
  const urls = ((msg?.annotations ?? []) as { url_citation?: { url: string; title?: string } }[])
    .map((a) => a.url_citation)
    .filter((c): c is { url: string; title?: string } => !!c?.url)
    .map((c) => `- ${c.title ? `${c.title}: ` : ""}${c.url}`);
  const text = String(msg?.content ?? "").trim() || "No results.";
  return urls.length ? `${text}\n\nSources:\n${[...new Set(urls)].join("\n")}` : text;
}
