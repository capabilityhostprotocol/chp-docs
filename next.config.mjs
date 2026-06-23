import { createMDX } from 'fumadocs-mdx/next';

/** @type {import('next').NextConfig} */
const config = {
  reactStrictMode: true,
  async rewrites() {
    return [
      // Serve any docs page as raw markdown for LLMs/agents: /docs/x.md
      { source: '/docs/:path*.md', destination: '/llms.mdx/docs/:path*' },
    ];
  },
};

const withMDX = createMDX();

export default withMDX(config);
