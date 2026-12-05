import type { NextConfig } from "next";

// The Convex deployment's HTTP actions host, where the MCP server lives (convex/mcp.ts).
const convexSite =
  process.env.NEXT_PUBLIC_CONVEX_SITE_URL ??
  process.env.NEXT_PUBLIC_CONVEX_URL?.replace(/\.cloud$/, ".site");

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      // Every memo URL also serves Markdown: /memos/<slug>.md
      { source: "/memos/:slug.md", destination: "/md/:slug" },
      ...(convexSite ? [{ source: "/mcp", destination: `${convexSite}/mcp` }] : []),
    ];
  },
};

export default nextConfig;
