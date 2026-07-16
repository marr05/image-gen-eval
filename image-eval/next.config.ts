import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // These deps use Node-only APIs (node:fs etc.) internally. Keep them EXTERNAL (native
  // require in the Node runtime) so webpack never follows their `node:`-scheme imports —
  // the Edge/client compilers can't handle that scheme and it breaks the dev server. They
  // are only reached (dynamically, NEXT_RUNTIME-guarded) from instrumentation.ts and from
  // Node route handlers, so a runtime require is exactly right.
  serverExternalPackages: ["@anthropic-ai/sdk", "openai", "@prisma/client"],
  webpack: (config, { nextRuntime }) => {
    // Our OWN server-only modules (env.ts, imageStore.ts) import fs/path with BARE
    // specifiers; serverExternalPackages only covers node_modules, so stub these builtins
    // to false for non-Node runtimes here. instrumentation's register() guards execution
    // to Node via NEXT_RUNTIME, so the stubbed code never runs on Edge/client.
    if (nextRuntime !== "nodejs") {
      config.resolve.fallback = { ...config.resolve.fallback, fs: false, path: false };
    }
    return config;
  },
};
export default nextConfig;
