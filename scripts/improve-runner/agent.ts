// Runs the Claude Agent SDK on the request (Opus via OpenRouter's Anthropic-compatible API).
import type { McpServerConfig } from "@anthropic-ai/claude-agent-sdk";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { AGENT_MODEL } from "../../convex/lib/improve";
import { DRY, OPENROUTER_API_KEY, ROOT, RUN_TOKEN, env } from "./context";
import { RESULT_SCHEMA, RULES, parseFinal, statusLine, type Final } from "./prompt";
import { describeInput, log, resultText, step } from "./report";
import { sh } from "./shell";

// From the clone's node_modules: this file runs from /tmp/improve-runner (see the route).
async function loadSdk() {
  const path = createRequire(`${ROOT}/package.json`).resolve("@anthropic-ai/claude-agent-sdk");
  return (await import(
    pathToFileURL(path).href
  )) as typeof import("@anthropic-ai/claude-agent-sdk");
}

function dirtyFiles() {
  return sh("git status --porcelain --untracked-files=all", { quiet: true })
    .out.split("\n")
    .map((l) => l.slice(3).trim())
    .filter(Boolean);
}

// The site's own MCP server (convex/mcp.ts): live memos, chat, people, and web search (Claude
// Code's WebSearch doesn't work through OpenRouter). It signs in with this run's key, which
// acts as the bot and stops working when the run ends.
function siteMcp(): Record<string, McpServerConfig> {
  if (DRY || !env.IMPROVE_URL || !RUN_TOKEN) return {};
  return {
    cooperate: {
      type: "http" as const,
      url: new URL("/mcp", env.IMPROVE_URL).toString(),
      headers: { Authorization: `Bearer run.${env.IMPROVEMENT_ID}.${RUN_TOKEN}` },
    },
  };
}

// `outOfTurns`: the agent hit maxTurns before returning its result. Its edits are kept.
export async function runAgent(input: string, resume?: string) {
  const { query } = await loadSdk();
  log("info", `${resume ? "Resuming the agent with" : "Starting the agent with"}:\n${input}`);
  const reported = new Set(dirtyFiles());
  let final: Final = { title: null, summary: "", details: "" };
  let sessionId = resume ?? "";
  let outOfTurns = false;
  const q = query({
    prompt: input,
    options: {
      cwd: ROOT,
      model: AGENT_MODEL,
      resume,
      maxTurns: 150,
      permissionMode: "bypassPermissions",
      allowDangerouslySkipPermissions: true,
      settingSources: ["project"], // loads CLAUDE.md and .claude/skills
      skills: "all", // frontend-design, for UI work
      outputFormat: { type: "json_schema", schema: RESULT_SCHEMA },
      mcpServers: siteMcp(),
      systemPrompt: { type: "preset", preset: "claude_code", append: RULES },
      env: {
        ...env,
        RUN_TOKEN: "",
        ANTHROPIC_BASE_URL: "https://openrouter.ai/api",
        ANTHROPIC_AUTH_TOKEN: OPENROUTER_API_KEY,
        ANTHROPIC_API_KEY: "",
        ANTHROPIC_DEFAULT_OPUS_MODEL: AGENT_MODEL,
        ANTHROPIC_DEFAULT_SONNET_MODEL: "anthropic/claude-sonnet-5.5",
        ANTHROPIC_DEFAULT_HAIKU_MODEL: "anthropic/claude-haiku-5.5",
        CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
      },
    },
  });
  for await (const msg of q) {
    if (msg.type === "system" && msg.subtype === "init") {
      sessionId = msg.session_id;
      log("info", `Agent session started (${msg.model})`);
    }
    if (msg.type === "assistant" && !msg.parent_tool_use_id) {
      for (const block of msg.message.content) {
        if (block.type === "text") {
          log("text", block.text);
          const line = statusLine(block.text);
          if (line) await step(line);
        } else if (block.type === "tool_use") {
          log("tool", describeInput(block.name, block.input));
        }
      }
    }
    if (msg.type === "user" && !msg.parent_tool_use_id) {
      const content = msg.message.content;
      if (Array.isArray(content))
        for (const block of content)
          if (block.type === "tool_result")
            log(block.is_error ? "error" : "result", resultText(block.content));
      for (const f of dirtyFiles())
        if (!reported.has(f)) {
          reported.add(f);
          log("info", `Changed ${f}`);
        }
    }
    if (msg.type === "result") {
      sessionId = msg.session_id;
      log(
        msg.subtype === "success" ? "info" : "error",
        `Agent finished (${msg.subtype}) after ${msg.num_turns} turns, ${Math.round(msg.duration_ms / 1000)}s`,
      );
      if (msg.subtype === "success") final = parseFinal(msg.structured_output, msg.result);
      else if (msg.subtype === "error_max_turns") outOfTurns = true;
      else throw new Error(`The agent stopped early (${msg.subtype}).`);
    }
  }
  return { final, sessionId, outOfTurns };
}
