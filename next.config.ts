import type { NextConfig } from "next";
import { securityHeaders } from "./src/config/security-headers";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // Load the PDF and font libraries with native require; render fonts ship from assets/.
  // OpenTelemetry patches modules with require hooks and pino resolves workers at runtime, so neither is bundled.
  serverExternalPackages: ["pdf-lib", "@pdf-lib/fontkit", "pino", "@opentelemetry/sdk-node", "@opentelemetry/instrumentation",
    "@opentelemetry/instrumentation-http", "@opentelemetry/instrumentation-undici", "@opentelemetry/instrumentation-pg",
    "@opentelemetry/instrumentation-aws-sdk", "@opentelemetry/instrumentation-runtime-node", "@opentelemetry/host-metrics"],
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders(process.env.NODE_ENV === "development") }];
  }
};
export default nextConfig;
