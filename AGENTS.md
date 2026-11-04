<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Rootnest UI rules

- Never use the browser's own pop-ups: `window.confirm`, `alert` or `prompt`. Ask with Rootnest's styled dialog instead: `await confirmAction({title, message, confirmLabel, danger})` from `src/components/ui/confirm.tsx`. Show results and errors on the page (a notice or `role="status"` text), not in an alert.
- The only exception is the browser's "Leave site?" warning when a tab is closed or reloaded with unsaved changes (`beforeunload`). Browsers do not allow that one to be styled. Links inside the site use the styled dialog.
