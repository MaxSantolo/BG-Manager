import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Native addon (report image rasterizer): loaded from node_modules, not bundled.
  serverExternalPackages: ["@resvg/resvg-js"],
  experimental: {
    // Off: when an advisory appears, the reminder halts `next build` run by an
    // agent and writes an AGENTS.md block telling agents to follow CLI output.
    // Advisories are tracked with `npm audit` instead.
    agentUpgrade: false,
  },
};

export default nextConfig;
