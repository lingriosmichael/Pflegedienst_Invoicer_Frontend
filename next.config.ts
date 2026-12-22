import type { NextConfig } from "next";

// The public website lives in its own repository (../pflegedienst_landing)
// and is not served by this app.
const nextConfig: NextConfig = {
  // Self-contained server in .next/standalone, used by the Dockerfile.
  output: "standalone",
};

export default nextConfig;
