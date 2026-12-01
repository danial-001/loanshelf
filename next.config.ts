import type { NextConfig } from 'next';
const config: NextConfig = {
  agentRules: false,
  experimental: { serverActions: { bodySizeLimit: '6mb' } },
  images: { remotePatterns: [{ protocol: 'https', hostname: '*.public.blob.vercel-storage.com' }] },
};
export default config;
