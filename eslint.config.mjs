import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
export default defineConfig([...nextVitals, ...nextTs,
  // App code logs through src/server/observability (structured, scrubbed). Scripts may print progress lines.
  { files: ["src/**/*.{ts,tsx}"], ignores: ["src/server/db/migrate.ts"], rules: { "no-console": "error" } },
  globalIgnores([
  ".next/**", "node_modules/**", "playwright-report/**", "test-results/**", "artifacts/**", "next-env.d.ts"
])]);
