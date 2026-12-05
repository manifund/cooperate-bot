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

## @bot

Mentioning `@bot` in any chat channel asks the site's bot a question or asks it to change the site. It's a trimmed port of just-write's @Claude (`manifund/just-write`, its CLAUDE.md "@Claude improvements").

- `chat.send` → `improvements.startFromMessage` records an `improvements` row and posts the bot's card (a reply with `improvementId`, rendered by `components/bot-card.tsx`) in the message's thread.
- `improvements.begin` asks Opus (OpenRouter, Convex env `OPENROUTER_API_KEY`) whether it's a question, answered right there, or a change. `!chat` / `!code` / `!new` / `!help` after the mention steer it (`convex/lib/improve.ts#readRequest`).
- A change goes to `/api/improve` (Convex env `IMPROVE_URL`, guarded by `CONVEX_SERVER_SECRET`), which starts a Vercel Sandbox and runs `scripts/improve-runner.ts` (Agent SDK, Opus via OpenRouter). The runner reports steps to `convex/runner.ts` with a per-run key, then hands its changed files back to the route.
- Runs start from a saved Vercel Sandbox snapshot (main cloned, bun and `node_modules` installed; `lib/improve-snapshot.ts`, current one in Convex `sandboxSnapshots`) and fetch their branch on top. It's rebuilt in the background after a run once it's 6h old; without one, runs clone from git. The snapshot's sandbox gets no keys at all.
- `lib/improve-finish.ts` commits them to `bot/<n>` through the GitHub API as the GitHub App (Vercel env `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY`), opens a PR, and merges it if `MERGE_POLICY` (`classify`: an Opus review against a checklist) passes. `SENSITIVE_PATHS` always wait for an organizer, who gets Merge/Close on the card.
- A later `@bot` in the same thread continues the thread's open PR (fresh sandbox on its branch, main merged in), unless it says `!new`. Requests sent while a run is going wait for it.
- The sandbox never gets GitHub credentials or `CONVEX_SERVER_SECRET`. Keep it that way.
- Limits: 20 runs per person and 100 site-wide per day; organizers aren't limited. Merges are announced in `#site`; `/improvements` lists every run, and `/improvements/<n>` shows its log. All public, like chat.
- Chat threads: replies set `messages.parentId`; the thread's first message keeps `replyCount`. `/chat/<channel>/<messageId>` opens a thread.
