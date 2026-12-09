import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Off: when an advisory appears, the reminder halts `next build` run by an
    // agent and writes an AGENTS.md block telling agents to follow CLI output.
    // Advisories are tracked with `npm audit` instead.
    agentUpgrade: false,
  },
};

export default nextConfig;
