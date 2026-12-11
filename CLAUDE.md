@AGENTS.md

# cooperate.bot

## Environments: dev for everything

There is one Convex deployment, `incredible-skunk-751` (a dev deployment), and it serves everything: local dev, Vercel previews, and production at https://cooperate.bot. There is no separate prod deployment, so don't create one or wire up prod/dev splits.

- Local: `bunx convex dev` plus `bun dev` (http://localhost:3000).
- Vercel production builds run `bunx convex dev --once` with `CONVEX_DEPLOY_KEY` (a `dev:` key) to push functions before `bun run build`. Previews reuse the same deployment and skip the push.
- Convex env vars (BETTER_AUTH_SECRET, SITE_URL, ADMIN_EMAILS, RESEND__, GOOGLE__, OPENROUTER_API_KEY) live on that one deployment. Set them with `bunx convex env set`.
- Because local dev shares the live database, running `convex dev` on a branch pushes that branch's schema and data to everyone. Keep schema changes additive (new fields `v.optional`) or merge them quickly, or `main`'s next deploy fails schema validation.
- Auth accepts both origins listed in `ORIGINS` in `convex/auth.ts`.

## Shipping changes

- Before committing, run `bun fmt` (Prettier), `bun lint` and `bun check` (typecheck). Use these scripts, not `npx`, `tsc` or `eslint` directly.

- Small changes (copy, styling, bug fixes, config): commit and push straight to `main` without asking. Pushing to `main` deploys to cooperate.bot.
- Big features or risky changes (schema migrations, auth, new pages or flows): open a branch and a PR instead.

## Design

The site already has a look: tokens in `app/globals.css` (blue means AI, pink means human; keep that strict), Geist for UI, Literata for memo text, line icons in `components/icons.tsx`. Work within it. For new UI or a redesign, also load the `frontend-design` skill (`.claude/skills/`), and use its craft and anti-slop advice without reinventing the palette or fonts unless asked.

How to avoid slop:

- Prefer an icon (with a `title`/`aria-label`) over a text button or label when the meaning is clear.
- When in doubt, leave it out. Adding something later is easy; removing it once people are used to it is not. No helper text, hints, subtitles, empty-state essays or "Tip:" lines unless they're needed.
- Keep copy short and plain. No LLM-ese: no "seamlessly", "effortlessly", "dive in", "unlock", "elevate", no exclamation marks, no em-dash flourishes, no restating the heading in the body.
- One visual idea per change. No new card wrappers, shadows, gradients, badges, ALL-CAPS eyebrow labels or `A · B · C` meta strings unless the content needs them.
- Match the spacing, radius and type sizes of neighboring UI before inventing new ones.
- Check it on mobile (390px) too.

`bun scripts/screenshot.ts /path out.png [--mobile]` renders a page to look at. It's optional: worth it when how something looks is the point (a new page or section, a layout change, a redesign) and not for copy, a color or a one-line fix.

## @bot

Mentioning `@bot` in any chat channel asks the site's bot a question or asks it to change the site. It's a trimmed port of just-write's @Claude (`manifund/just-write`, its CLAUDE.md "@Claude improvements").

- `chat.send` → `improvements.startFromMessage` records an `improvements` row and posts the bot's card (a reply with `improvementId`, rendered by `components/bot-card.tsx`) in the message's thread.
- In `AUTO_REPLY_CHANNELS` (`#site`), a message without `@bot` goes to `improvements.checkAddressed`, where Haiku (`ADDRESSED_MODEL`) decides from it and the messages before it whether it's meant for the bot; if so it starts a run the same way, quietly skipping `!` words and limit replies.
- `improvements.begin` asks Opus (OpenRouter, Convex env `OPENROUTER_API_KEY`) whether it's a question, answered right there, or a change. `!chat` / `!code` / `!new` / `!help` after the mention steer it (`convex/lib/improve.ts#readRequest`).
- A change goes to `/api/improve` (Convex env `IMPROVE_URL`, guarded by `CONVEX_SERVER_SECRET`), which starts a Vercel Sandbox and runs `scripts/improve-runner.ts` (Agent SDK, Opus via OpenRouter). The runner reports steps to `convex/runner.ts` with a per-run key, then hands its changed files back to the route.
- Runs start from a saved Vercel Sandbox snapshot (main cloned, bun and `node_modules` installed; `lib/improve-snapshot.ts`, current one in Convex `sandboxSnapshots`) and fetch their branch on top. It's rebuilt in the background after a run once it's 6h old; without one, runs clone from git. The snapshot's sandbox gets no keys at all.
- Code runs can look at their work: `bun scripts/screenshot.ts /path` screenshots a page in headless Chromium (installed in the snapshot, `INSTALL_BROWSER` in `convex/lib/improve.ts`, else in the background by `scripts/improve-runner/browser.ts`). The runner also starts `next dev` on :3000 in the background, signed out against the live backend. Screenshots are optional; the prompt asks @bot to weigh speed against whether seeing the change is worth it.
- `lib/improve-finish.ts` commits them to `bot/<n>` through the GitHub API as the GitHub App (Vercel env `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY`), opens a PR, and merges it if `MERGE_POLICY` (`classify`: an Opus review against a checklist) passes. `SENSITIVE_PATHS` (kept minimal: secrets, sign-in, agent keys, and the merge policy itself) always wait for an organizer, who gets Merge/Close on the card; @bot can change its own tools and prompts through the normal review.
- A later `@bot` in the same thread continues the thread's open PR (fresh sandbox on its branch, main merged in), unless it says `!new`. Requests sent while a run is going wait for it.
- The sandbox never gets GitHub credentials or `CONVEX_SERVER_SECRET`. Keep it that way.
- Limits: 20 runs per person and 100 site-wide per day; organizers aren't limited. Merges are announced in `#site`; `/improvements` lists every run, and `/improvements/<n>` shows its log. All public, like chat.
- Chat threads: replies set `messages.parentId`; the thread's first message keeps `replyCount`. `/chat/<channel>/<messageId>` opens a thread.

## MCP server and agent keys

The site is an MCP server at `https://cooperate.bot/mcp` (next.config.ts rewrites it to the Convex HTTP action in `convex/mcp.ts`: stateless streamable HTTP, one JSON-RPC message per POST). Documented for people on `/agents`.

- Tools are listed in `convex/lib/tools.ts` and implemented in `convex/agentTools.ts`. Read tools are open to anyone; write tools need a Bearer key; `web_search` (OpenRouter's search tool, on the site's credit) is bot-only.
- Keys (`cb_…`, table `agentKeys`, only the SHA-256 kept) are made and revoked on `/agents` by accepted attendees (`convex/agents.ts`). A key acts as its person with the same permissions; what it writes is stored under their profile with `agentName` set and shows in blue as "<name>'s <agentName>". Agents can edit or publish only their person's own memos. `organizer` tools (`unpublish_memo`) are listed only for organizers' keys.
- @bot uses the same tools. Q&A (`improvements.begin`) is a tool loop over OpenRouter chat completions plus `openrouter:web_search`; tool calls show as steps on the card and in the run log. Code runs get the server as the `cooperate` MCP server, signed in with `run.<improvementId>.<runToken>`, which acts as the bot and dies with the run.
- When an organizer started the run, the bot's actor (Q&A and code runs) has `isAdmin`: it can do what the organizer's own key could (`convex/agents.ts#botActor`). Anyone else's run is the plain bot.
- No OAuth yet, so claude.ai/ChatGPT connectors can read but not write.

## Memo editing

Memo bodies are edited live with `@convex-dev/prosemirror-sync` (`convex/collab.ts`): clients send ProseMirror steps, and simultaneous edits merge. The sync doc (id = memo `_id`) is the source of truth. `memos.body` / `text` are copies of its latest snapshot, for previews, `/md`, llms.txt and @bot.

- Never patch `memos.body` directly. Server-side edits go through `replaceMemoText` / `replaceMemoBody` (`memoSync.transform`), and new memos need `ensureSyncDoc`.
- Memos credit a list of authors (`memos.authorIds`, unset = `[authorId]`; `authorId` stays the first). Authors publish, delete and see drafts. Organizers assign anyone from the byline; authors add co-authors or leave; anyone accepted can claim a memo only the bot holds. Agents and @bot use `set_memo_authors` (same rules, so @bot can hand over memos it holds). Rules live in `convex/memos.ts#setMemoAuthors`.
- Inline comment anchors are `comment` marks in the doc. Markdown (`lib/markdown.ts`) drops them, so prefer the `edit_memo` tool (find/replace) over `update_memo` (whole rewrite).

## Invites and RSVPs

- `invites` (convex/invites.ts) is the whitelist: signing in with an invited email accepts you (`profiles.claim`, called from the top bar), prefilled from the row. `public` rows are listed by name and relevance under "Invited" on /people until they answer. `notes` are organizers-only. Edit on /admin, bulk-load with `bunx convex run invites:importMany`.
- `profiles.attending` is the person's yes / maybe / no (`profiles.setAttending`), separate from the organizers' `status`. Invitees are welcomed in #general once they say yes or maybe. Accepted profiles from before invites (no `invited`, no `attending`) count as yes.
- /rsvp is invite-first: "Invited? Enter your email" greets invitees by name and signs them in; requesting an invite is the secondary path.
