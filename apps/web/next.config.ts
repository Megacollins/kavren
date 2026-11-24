import type { NextConfig } from 'next';

const config: NextConfig = {
  transpilePackages: ['@kavren/engine', '@kavren/circuits'],
  poweredByHeader: false,
  // Dev only: lets a second local origin load dev assets (used for two-player testing on one machine).
  allowedDevOrigins: ['127.0.0.1'],
  // Games and online play moved into the lobby. Query strings (?game=) are passed through.
  async redirects() {
    return [
      { source: '/play', destination: '/home', permanent: false },
      { source: '/online', destination: '/home#online', permanent: false },
    ];
  },
};

export default config;
