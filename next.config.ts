import type { NextConfig } from "next";

// The Convex deployment's HTTP actions host, where the MCP server lives (convex/mcp.ts).
const convexSite =
  process.env.NEXT_PUBLIC_CONVEX_SITE_URL ??
  process.env.NEXT_PUBLIC_CONVEX_URL?.replace(/\.cloud$/, ".site");

const nextConfig: NextConfig = {
  async redirects() {
    // *.preview.cooperate.bot falls through to production until the branch's preview is
    // aliased (.github/workflows/preview-domain.yml), so send it to Vercel's own branch URL.
    if (process.env.VERCEL_ENV !== "production") return [];
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "(?<branch>[a-z0-9-]+)\\.preview\\.cooperate\\.bot" }],
        destination: "https://cooperate-bot-git-:branch-manifund.vercel.app/:path*",
        permanent: false,
      },
    ];
  },
  async rewrites() {
    return [
      // Every memo URL also serves Markdown: /memos/<slug>.md
      { source: "/memos/:slug.md", destination: "/md/:slug" },
      ...(convexSite ? [{ source: "/mcp", destination: `${convexSite}/mcp` }] : []),
    ];
  },
};

export default nextConfig;
