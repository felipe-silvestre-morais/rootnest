import { cp } from "node:fs/promises";

// Next's standalone trace excludes public assets and static chunks by default.
// Bundle them so the same npm start entry point works locally and in a container.
await cp("public", ".next/standalone/public", { recursive: true });
await cp(".next/static", ".next/standalone/.next/static", { recursive: true });
// Lesson renders read the bundled watermark fonts from assets/render at runtime.
await cp("assets", ".next/standalone/assets", { recursive: true });
console.log("Standalone server and local assets are ready.");
