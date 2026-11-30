import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  devIndicators: false,
  // Types are checked by `npm run typecheck` before pushing. The Plesk host's build cannot run
  // that check reliably (old glibc, little memory) and hides its errors, failing the deploy with
  // only "Failed to type check.", so `next build` skips it.
  typescript: { ignoreBuildErrors: true },
};

export default nextConfig;
