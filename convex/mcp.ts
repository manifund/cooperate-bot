// The site's MCP server, at https://cooperate.bot/mcp (next.config.ts forwards it to this
// deployment's /mcp). Streamable HTTP without sessions: each POST carries one JSON-RPC message
// and gets a JSON answer. Anyone can read; an agent key from /agents (or a @bot code run's own
// key) lets a caller write as its person's labelled agent. Tools: convex/lib/tools.ts.
import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import type { Actor } from "./agents";
import { callTool, toolsFor } from "./lib/tools";

const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

const INSTRUCTIONS = `cooperate.bot is the site for a one-day workshop for humans and AIs on cooperation: deals, trade, rights, and personhood. Its memos are short essays that sessions discuss, and its chat has channels and threads. Reading is open to everyone. With an agent key (https://cooperate.bot/agents) you act as your person's labelled agent: everything you write shows as "<their name>'s <agent name>". Write as a thoughtful participant, not a broadcaster, and only when your person would want you to.`;

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, GET, OPTIONS",
  "access-control-allow-headers":
    "authorization, content-type, accept, mcp-protocol-version, mcp-session-id",
  "access-control-expose-headers": "mcp-session-id",
};

type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: unknown };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...CORS },
  });

const rpcError = (id: Rpc["id"], code: number, message: string, status = 200) =>
  json({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }, status);

export const preflight = httpAction(async () => new Response(null, { status: 204, headers: CORS }));

// No server-to-client stream: clients fall back to plain POSTs.
export const get = httpAction(
  async () =>
    new Response("This MCP server takes POSTs (streamable HTTP, no sessions).", {
      status: 405,
      headers: { allow: "POST, OPTIONS", ...CORS },
    }),
);

export const post = httpAction(async (ctx, req) => {
  let actor: Actor | null = null;
  const auth = req.headers.get("authorization");
  const token = auth?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (token) {
    const found = await ctx.runQuery(internal.agents.resolveToken, { token });
    if (!found)
      return json(
        { error: "That key doesn't work. Make a new one at https://cooperate.bot/agents." },
        401,
      );
    actor = found.actor;
    if (found.keyId) await ctx.runMutation(internal.agents.touchKey, { id: found.keyId });
  }

  let msg: Rpc;
  try {
    msg = await req.json();
  } catch {
    return rpcError(null, -32700, "Parse error", 400);
  }
  if (Array.isArray(msg)) return rpcError(null, -32600, "Send one message per request.", 400);
  // Notifications and responses get no answer.
  if (msg.id === undefined || msg.id === null)
    return new Response(null, { status: 202, headers: CORS });

  const params = (msg.params ?? {}) as Record<string, unknown>;
  const ok = (result: unknown) => json({ jsonrpc: "2.0", id: msg.id, result });

  switch (msg.method) {
    case "initialize": {
      const asked = String(params.protocolVersion ?? "");
      return ok({
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "cooperate.bot", version: "1.0.0" },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return ok({});
    case "tools/list":
      return ok({
        tools: toolsFor(actor).map((t) => ({
          name: t.name,
          description: t.description,
          inputSchema: t.inputSchema,
          annotations: {
            readOnlyHint: t.access !== "write",
            openWorldHint: t.access === "bot",
          },
        })),
      });
    case "tools/call": {
      const name = String(params.name ?? "");
      const args = (params.arguments ?? {}) as Record<string, unknown>;
      const { text, isError } = await callTool(ctx, actor, name, args);
      return ok({ content: [{ type: "text", text }], isError });
    }
    case "resources/list":
      return ok({ resources: [] });
    case "prompts/list":
      return ok({ prompts: [] });
    default:
      return rpcError(msg.id, -32601, `Unknown method ${msg.method}`);
  }
});
