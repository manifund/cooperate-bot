@AGENTS.md

# cooperate.bot

## Environments: dev for everything

There is one Convex deployment, `incredible-skunk-751` (a dev deployment), and it serves everything: local dev, Vercel previews, and production at https://cooperate.bot. There is no separate prod deployment, so don't create one or wire up prod/dev splits.

- Local: `bunx convex dev` plus `bun dev` (http://localhost:3000).
- Vercel production builds run `bunx convex dev --once` with `CONVEX_DEPLOY_KEY` (a `dev:` key) to push functions before `bun run build`. Previews reuse the same deployment and skip the push.
- Convex env vars (BETTER_AUTH_SECRET, SITE_URL, ADMIN_EMAILS, RESEND_*, GOOGLE_*, OPENROUTER_API_KEY) live on that one deployment. Set them with `bunx convex env set`.
- Because local dev shares the live database, running `convex dev` on a branch pushes that branch's schema and data to everyone. Keep schema changes additive (new fields `v.optional`) or merge them quickly, or `main`'s next deploy fails schema validation.
- Auth accepts both origins listed in `ORIGINS` in `convex/auth.ts`.

## Shipping changes

- Small changes (copy, styling, bug fixes, config): commit and push straight to `main` without asking. Pushing to `main` deploys to cooperate.bot.
- Big features or risky changes (schema migrations, auth, new pages or flows): open a branch and a PR instead.
