/** @type {import('next').NextConfig} */
const nextConfig = {
  outputFileTracingExcludes: { '*': ['data/**', 'sync/**', 'db/**'] },
};
export default nextConfig;
