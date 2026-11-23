import type { NextConfig } from 'next';

const config: NextConfig = {
  transpilePackages: ['@kavren/engine', '@kavren/circuits'],
  poweredByHeader: false,
  // Dev only: lets a second local origin load dev assets (used for two-player testing on one machine).
  allowedDevOrigins: ['127.0.0.1'],
};

export default config;
