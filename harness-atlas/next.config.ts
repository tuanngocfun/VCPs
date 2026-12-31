import type { NextConfig } from "next";

const exporting = process.env.ATLAS_STATIC === "1";
if (exporting && process.env.NEXT_PUBLIC_LOCAL_INBOX === "true") {
  throw new Error("Static builds only support browser-local consultation drafts.");
}

const nextConfig: NextConfig = {
  ...(exporting && { output: "export", trailingSlash: true, images: { unoptimized: true } }),
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  experimental: {
    optimizePackageImports: ["three", "lucide-react"],
  },
};

export default nextConfig;
