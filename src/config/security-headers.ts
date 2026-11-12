// Response headers sent with every page and API answer (next.config.ts).
// File downloads keep their own, stricter policy (src/server/render/http.ts).

// Everything Rootnest loads comes from its own origin: scripts, styles, fonts, images, audio and API calls.
// 'unsafe-inline' stays for scripts because Next writes inline bootstrap scripts into statically built pages;
// a per-request nonce would force every page to render on demand. No other origin may run script.
export function contentSecurityPolicy(development: boolean) {
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${development ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self' data:",
    "media-src 'self'",
    // The development server pushes page updates over a WebSocket.
    `connect-src 'self'${development ? " ws: wss:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'"
  ].join("; ");
}

export function securityHeaders(development: boolean) {
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(development) },
    // Browsers ignore this over plain HTTP, so local development is unaffected.
    { key: "Strict-Transport-Security", value: "max-age=63072000" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()" }
  ];
}
