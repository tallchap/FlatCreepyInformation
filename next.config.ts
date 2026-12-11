import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: [
    "@remotion/bundler",
    "@remotion/renderer",
    "@remotion/lambda",
    "@aws-sdk/client-s3",
    "esbuild",
    "ffmpeg-static",
  ],
  outputFileTracingIncludes: {
    "/api/snippy-render/**": [
      "./node_modules/ffmpeg-static/**",
      "./node_modules/@remotion/compositor-linux-x64-gnu/**",
      "./node_modules/@remotion/google-fonts/**",
      "./src/remotion/**",
      "./src/components/snippy/**",
    ],
    "/api/snippy-transcribe/**": ["./node_modules/ffmpeg-static/**"],
    "/api/snippy-clip/**": ["./node_modules/ffmpeg-static/**"],
  },
  outputFileTracingExcludes: {
    "/api/snippy-render/**": [
      "./node_modules/@rspack/binding-*/**",
      "./node_modules/@rspack/core/**",
      "./node_modules/typescript/**",
      "./node_modules/@remotion/compositor-*/**",
      "./node_modules/@remotion/google-fonts/**",
      "./node_modules/@remotion/bundler/**",
      "./node_modules/@remotion/studio/**",
      "./node_modules/@remotion/studio-server/**",
      "./node_modules/webpack/**",
      "./node_modules/esbuild/**",
      "./node_modules/prettier/**",
    ],
  },
  env: {
    BUILD_VERSION: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || "dev",
    BUILD_TIME: new Date().toISOString(),
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "10mb",
    },
  },
  // The site moved from www.snippysaurus.com to snippy.tv on 2026-12-10. Pages on the old name
  // redirect to the same path on the new one. What stays served on the old name, on purpose:
  //   /api and /_next    callers send tokens, and clients drop them on a cross-host redirect
  //   /daily/* machinery admin, email, unsubscribe (mail providers POST to it), events, and the
  //                      images that already-sent newsletters load
  // So under /daily only the pages people open are redirected: the list, a day, a clip, the archive.
  async redirects() {
    const has = [{ type: "host" as const, value: "www.snippysaurus.com" }];
    const to = "https://snippy.tv";
    return [
      { source: "/", has, destination: `${to}/`, statusCode: 301 },
      { source: "/daily", has, destination: `${to}/daily`, statusCode: 301 },
      { source: "/daily/:date(\\d{4}-\\d{2}-\\d{2})", has, destination: `${to}/daily/:date`, statusCode: 301 },
      { source: "/daily/clip/:path*", has, destination: `${to}/daily/clip/:path*`, statusCode: 301 },
      { source: "/daily/archive", has, destination: `${to}/daily/archive`, statusCode: 301 },
      { source: "/daily/archive/:path*", has, destination: `${to}/daily/archive/:path*`, statusCode: 301 },
      { source: "/:path((?!api/|api$|_next/|daily/|daily$).*)", has, destination: `${to}/:path`, statusCode: 301 },
    ];
  },
  // Snippy Daily (the public daily-clips listicle) is a static Cloudflare Worker in
  // tallchap/snippy-daily-clips (site/public). Serve it under /daily on this domain.
  async rewrites() {
    return [
      { source: "/daily", destination: "https://snippy-public.ori-a3b.workers.dev/daily" },
      { source: "/daily/:path*", destination: "https://snippy-public.ori-a3b.workers.dev/daily/:path*" },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "img.youtube.com",
      },
    ],
  },
};

export default nextConfig;
