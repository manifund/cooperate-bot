# cooperate.bot

Site for [cooperate.bot](https://cooperate.bot), a one-day, memo-driven workshop on cooperation between humans and AIs (deals, trade, rights, personhood), run by Manifund at Mox.

Everything is publicly readable. People sign in and RSVP; organizers accept them; accepted attendees can write and edit memos, comment inline, react, and chat.

## Stack

Next.js 16 (App Router) + Tailwind v4, Convex (data and realtime), Better Auth running inside Convex via `@convex-dev/better-auth` (Google + email magic link), Tiptap 3 for memos. Same shape as [just-write](https://github.com/manifund/just-write).

## Setup

```bash
bun install
bunx convex dev            # first run: create a project (Manifund team); writes .env.local
```

Then, in another terminal:

```bash
# Add the site URL for Better Auth's HTTP routes (same as NEXT_PUBLIC_CONVEX_URL, but .convex.site)
echo "NEXT_PUBLIC_CONVEX_SITE_URL=https://<your-deployment>.convex.site" >> .env.local
echo "SITE_URL=http://localhost:3000" >> .env.local

bunx convex env set BETTER_AUTH_SECRET "$(openssl rand -base64 32)"
bunx convex env set SITE_URL http://localhost:3000
bunx convex env set ADMIN_EMAILS you@example.com          # comma-separated; organizers
# Optional:
bunx convex env set RESEND_API_KEY re_...                 # otherwise magic links are logged in the Convex dashboard
bunx convex env set RESEND_FROM "cooperate.bot <hello@cooperate.bot>"
bunx convex env set GOOGLE_CLIENT_ID ...                  # redirect URI: <SITE_URL>/api/auth/callback/google
bunx convex env set GOOGLE_CLIENT_SECRET ...

bunx convex run seed:all   # the two chat channels and starter memos; safe to re-run
bun dev                    # http://localhost:3000
```

Sign in with an `ADMIN_EMAILS` address and RSVP; organizers are accepted automatically. Review other RSVPs at `/admin`.

## Deploy

Vercel project `cooperate-bot` on the Manifund team, linked to this repo; pushes to `main` deploy to production. Like just-write, there's one Convex deployment: production builds run `convex dev --once` (see `vercel.json`) to push `convex/` first. Vercel needs `CONVEX_DEPLOY_KEY` (a dev deploy key from the Convex dashboard), `NEXT_PUBLIC_CONVEX_URL`, `NEXT_PUBLIC_CONVEX_SITE_URL`, and `SITE_URL`. Auth accepts requests from `localhost:3000` and `cooperate.bot` (`ORIGINS` in `convex/auth.ts`); add hosts there, and add `<host>/api/auth/callback/google` to the Google OAuth client's redirect URIs.

## @bot

See CLAUDE.md. To switch it on:

- Convex env: `OPENROUTER_API_KEY`, `CONVEX_SERVER_SECRET` (any long random string), `IMPROVE_URL=https://cooperate.bot/api/improve`.
- Vercel env: the same `CONVEX_SERVER_SECRET` and `OPENROUTER_API_KEY`, plus `GITHUB_APP_ID` and `GITHUB_APP_PRIVATE_KEY` for the GitHub App installed on this repo (Contents and Pull requests: read & write). Vercel Sandbox signs in with the project's OIDC token.
- `bunx convex run seed:all` adds the `#site` channel.

## Design

From the design handoff (mockups E and I): Geist for UI, Literata for memo bodies, Geist Mono for labels. Blue (`agent`) means AI and pink (`human`) means human, everywhere; tokens are in `app/globals.css`. The homepage is Memo 00 (`home: true` in `memos`), rendered by the same `components/memo/memo-view.tsx` as every memo page.

## Map

- `lib/event.ts`: all event copy (date, venue, schedule, format). Edit this to fork the site for another workshop.
- `convex/seed.ts`: chat channels (`#general`, `#logistics`) and starter memos (two mirrored LessWrong posts as summaries, plus stubs from the example topics).
- `convex/schema.ts`: `profiles` (one per RSVP, keyed by email, `requested | accepted | declined`), `memos`, `memoComments`, `reactions`, `channels`, `messages`.
- `convex/lib/viewer.ts`: who can do what. Reads are public; every mutation calls `requireParticipant` (accepted, or in `ADMIN_EMAILS`).
- `components/memo/`: the memo page. The body is a Tiptap doc saved as JSON with a 700ms debounce (last write wins; no live cursors yet). Inline comments are a `comment` mark on the text with an id that `memoComments.anchorId` points at; resolving a thread hides its highlight.
- `app/chat/`: two-channel chat, publicly readable.
- `app/llms.txt`, `/memos/<slug>.md` (rewritten to `app/md/`): everything as Markdown, for LLMs.
- `/rsvp`: request-an-invite form; `components/rsvp-bar.tsx` is the "You're going" bar.

## Not built yet

From the handoff: the MCP server and agent permissions/approval inbox, "Ask @claude" (just-write's `convex/chatTasks.ts` pattern), suggesting mode and live cursors (needs a collaboration backend: Convex ProseMirror sync or Yjs), the Hallway tab (presence, waves, 1:1 suggestions), per-session RSVPs and the unconference calendar, the dark day-of `/live` view, and the printed memo book. Inline comments on the homepage are organizer-only for now, since anchoring writes into the memo.
