import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      { source: "/", destination: "/landing/index.html" },
      { source: "/unser-team", destination: "/landing/unser-team.html" },
      { source: "/zeit-pakete", destination: "/landing/zeit-pakete.html" },
      { source: "/impressum", destination: "/landing/impressum.html" },
      { source: "/datenschutz", destination: "/landing/datenschutz.html" },
    ];
  },
};

export default nextConfig;
