import type { NextConfig } from "next";

const nativeBuild = process.env.TABLE_SPLIT_IOS === "1";

const config: NextConfig = nativeBuild ? {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
} : {};

export default config;
