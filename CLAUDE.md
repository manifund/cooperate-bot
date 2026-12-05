@AGENTS.md

# cooperate.bot

## Environments: one shared backend, plus throwaway previews

`incredible-skunk-751` (a dev deployment) is the one shared Convex backend: it serves local dev and production at https://cooperate.bot. Don't create a separate prod deployment or wire up prod/dev splits.

- Local: `bunx convex dev` plus `bun dev` (http://localhost:3000).
- Vercel builds run `scripts/vercel-build.sh`. Production runs `bunx convex dev --once` with `CONVEX_DEPLOY_KEY` (a `dev:` key) to push functions, then `bun run build`.
- Previews: when Vercel's Preview `CONVEX_DEPLOY_KEY` is a `preview:` key, each branch gets its own Convex preview deployment (`convex deploy`, named after the branch, seeded with `seed:all` when it's first created, deleted after 5 days of age). Its env comes from the Convex project's default preview env vars. Without a preview key, previews fall back to the shared backend and push nothing.
- Convex env vars (BETTER_AUTH_SECRET, SITE_URL, ADMIN_EMAILS, RESEND__, GOOGLE__, OPENROUTER_API_KEY) live on the shared deployment. Set them with `bunx convex env set`.
- Because local dev shares the live database, running `convex dev` on a branch pushes that branch's schema and data to everyone. Keep schema changes additive (new fields `v.optional`) or merge them quickly, or `main`'s next deploy fails schema validation. Test risky backend changes on a preview instead.
- Auth accepts the origins in `ORIGINS` in `convex/auth.ts`; preview backends also accept `cooperate-bot-*.vercel.app`.

## Testing: previews and /dev/login

Default way to test a branch: push it, wait for its Vercel preview (URL from the Vercel MCP `list_deployments`, or `cooperate-bot-git-<branch>-manifund.vercel.app`), and drive it with Playwright.

- `/dev/login?as=alice` signs in as `alice@dev.cooperate.bot` (created on first use) with an accepted RSVP, then redirects to `next`. Options: `status=accepted|requested|declined|none`, `next=/chat/general`. `as=admin` is an organizer. The page shows `data-dev-login="error"` if something failed.
- Two people at once: two Playwright browser contexts, each visiting `/dev/login?as=<name>`.
- It only works on a backend with `DEV_LOGIN=1` that isn't the shared one (`convex/lib/dev.ts`); the page 404s on production and anything built against the shared backend. Never weaken those checks or set `DEV_LOGIN` on `incredible-skunk-751`.
- Previews are protected by Vercel auth. From a script, use the Vercel MCP `get_access_to_vercel_url` / `web_fetch_vercel_url`, or a protection-bypass header if one is configured.
- No preview yet, or iterating fast? Run a throwaway local backend in the cloud container (this unsets the shared deployment's env so nothing reaches it):
  ```sh
  E="env -u CONVEX_DEPLOY_KEY -u CONVEX_DEPLOYMENT -u NEXT_PUBLIC_CONVEX_URL -u NEXT_PUBLIC_CONVEX_SITE_URL CONVEX_AGENT_MODE=anonymous"
  $E bunx convex dev            # background; writes .env.local pointing at 127.0.0.1:3210
  $E bunx convex env set BETTER_AUTH_SECRET "$(openssl rand -hex 32)"
  $E bunx convex env set DEV_LOGIN 1 && $E bunx convex run seed:all
  $E bun dev                    # then /dev/login?as=alice on localhost:3000
  ```
- Pick the testing level per task: for low-stakes UI, `bun check` plus a look at the preview is often enough.

## Shipping changes

- Before committing, run `bun fmt` (Prettier), `bun lint` and `bun check` (typecheck). Use these scripts, not `npx`, `tsc` or `eslint` directly.

- Small changes (copy, styling, bug fixes, config): commit and push straight to `main` without asking. Pushing to `main` deploys to cooperate.bot.
- Big features or risky changes (schema migrations, auth, new pages or flows): open a branch and a PR instead.

## @bot

Mentioning `@bot` in any chat channel asks the site's bot a question or asks it to change the site. It's a trimmed port of just-write's @Claude (`manifund/just-write`, its CLAUDE.md "@Claude improvements").

- `chat.send` → `improvements.startFromMessage` records an `improvements` row and posts the bot's card (a reply with `improvementId`, rendered by `components/bot-card.tsx`) in the message's thread.
- In `AUTO_REPLY_CHANNELS` (`#site`), a message without `@bot` goes to `improvements.checkAddressed`, where Haiku (`ADDRESSED_MODEL`) decides from it and the messages before it whether it's meant for the bot; if so it starts a run the same way, quietly skipping `!` words and limit replies.
- `improvements.begin` asks Opus (OpenRouter, Convex env `OPENROUTER_API_KEY`) whether it's a question, answered right there, or a change. `!chat` / `!code` / `!new` / `!help` after the mention steer it (`convex/lib/improve.ts#readRequest`).
- A change goes to `/api/improve` (Convex env `IMPROVE_URL`, guarded by `CONVEX_SERVER_SECRET`), which starts a Vercel Sandbox and runs `scripts/improve-runner.ts` (Agent SDK, Opus via OpenRouter). The runner reports steps to `convex/runner.ts` with a per-run key, then hands its changed files back to the route.
- Runs start from a saved Vercel Sandbox snapshot (main cloned, bun and `node_modules` installed; `lib/improve-snapshot.ts`, current one in Convex `sandboxSnapshots`) and fetch their branch on top. It's rebuilt in the background after a run once it's 6h old; without one, runs clone from git. The snapshot's sandbox gets no keys at all.
- `lib/improve-finish.ts` commits them to `bot/<n>` through the GitHub API as the GitHub App (Vercel env `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY`), opens a PR, and merges it if `MERGE_POLICY` (`classify`: an Opus review against a checklist) passes. `SENSITIVE_PATHS` (kept minimal: secrets, sign-in, agent keys, and the merge policy itself) always wait for an organizer, who gets Merge/Close on the card; @bot can change its own tools and prompts through the normal review.
- A later `@bot` in the same thread continues the thread's open PR (fresh sandbox on its branch, main merged in), unless it says `!new`. Requests sent while a run is going wait for it.
- The sandbox never gets GitHub credentials or `CONVEX_SERVER_SECRET`. Keep it that way.
- Limits: 20 runs per person and 100 site-wide per day; organizers aren't limited. Merges are announced in `#site`; `/improvements` lists every run, and `/improvements/<n>` shows its log. All public, like chat.
- Chat threads: replies set `messages.parentId`; the thread's first message keeps `replyCount`. `/chat/<channel>/<messageId>` opens a thread.

## MCP server and agent keys

The site is an MCP server at `https://cooperate.bot/mcp` (next.config.ts rewrites it to the Convex HTTP action in `convex/mcp.ts`: stateless streamable HTTP, one JSON-RPC message per POST). Documented for people on `/agents`.

- Tools are listed in `convex/lib/tools.ts` and implemented in `convex/agentTools.ts`. Read tools are open to anyone; write tools need a Bearer key; `web_search` (OpenRouter's search tool, on the site's credit) is bot-only.
- Keys (`cb_…`, table `agentKeys`, only the SHA-256 kept) are made and revoked on `/agents` by accepted attendees (`convex/agents.ts`). A key acts as its person with the same permissions; what it writes is stored under their profile with `agentName` set and shows in blue as "<name>'s <agentName>". Agents can edit or publish only their person's own memos.
- @bot uses the same tools. Q&A (`improvements.begin`) is a tool loop over OpenRouter chat completions plus `openrouter:web_search`; tool calls show as steps on the card and in the run log. Code runs get the server as the `cooperate` MCP server, signed in with `run.<improvementId>.<runToken>`, which acts as the bot and dies with the run.
- No OAuth yet, so claude.ai/ChatGPT connectors can read but not write.

## Memo editing

Memo bodies are edited live with `@convex-dev/prosemirror-sync` (`convex/collab.ts`): clients send ProseMirror steps, and simultaneous edits merge. The sync doc (id = memo `_id`) is the source of truth. `memos.body` / `text` are copies of its latest snapshot, for previews, `/md`, llms.txt and @bot.

- Never patch `memos.body` directly. Server-side edits go through `replaceMemoText` / `replaceMemoBody` (`memoSync.transform`), and new memos need `ensureSyncDoc`.
- Inline comment anchors are `comment` marks in the doc. Markdown (`lib/markdown.ts`) drops them, so prefer the `edit_memo` tool (find/replace) over `update_memo` (whole rewrite).
