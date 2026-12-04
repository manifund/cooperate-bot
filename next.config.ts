import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every memo URL also serves Markdown: /memos/<slug>.md
  async rewrites() {
    return [{ source: "/memos/:slug.md", destination: "/md/:slug" }];
  },
};

export default nextConfig;
