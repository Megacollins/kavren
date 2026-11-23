import type { NextConfig } from 'next';

const config: NextConfig = {
  transpilePackages: ['@kavren/engine', '@kavren/circuits'],
  poweredByHeader: false,
};

export default config;
