import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, securityHeaders } from "@/config/security-headers";
import { trustedClientIp } from "@/server/auth/client-ip";
import { readVoiceConfig } from "@/config/voice";

const headers = (values: Record<string, string>) => new Headers(values);

describe("security headers", () => {
  it("lets only Rootnest's own origin run script, and nothing frame the site", () => {
    const policy = contentSecurityPolicy(false);
    expect(policy).toContain("default-src 'self'");
    expect(policy).toContain("script-src 'self' 'unsafe-inline';");
    expect(policy).toContain("connect-src 'self';");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("base-uri 'self'");
    expect(policy).toContain("form-action 'self'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).not.toMatch(/unsafe-eval|https?:|\*|ws:/);
  });
  it("allows the development server's tools only in development", () => {
    expect(contentSecurityPolicy(true)).toContain("'unsafe-eval'");
    expect(contentSecurityPolicy(true)).toContain("connect-src 'self' ws: wss:");
  });
  it("sends transport, framing and sniffing protection with every answer", () => {
    const sent = Object.fromEntries(securityHeaders(false).map(header => [header.key, header.value]));
    expect(sent["Strict-Transport-Security"]).toBe("max-age=63072000");
    expect(sent["X-Frame-Options"]).toBe("DENY");
    expect(sent["X-Content-Type-Options"]).toBe("nosniff");
    expect(sent["Cross-Origin-Opener-Policy"]).toBe("same-origin");
    expect(sent["Content-Security-Policy"]).toBe(contentSecurityPolicy(false));
  });
});

describe("trusted client address", () => {
  const env = { AUTH_TRUSTED_IP_HEADER: "x-real-ip" };
  it("reads one valid address from the configured header only", () => {
    expect(trustedClientIp(headers({ "x-real-ip": "203.0.113.7" }), env)).toBe("203.0.113.7");
    expect(trustedClientIp(headers({ "x-real-ip": " 2001:DB8::1 " }), env)).toBe("2001:db8::1");
    expect(trustedClientIp(headers({ "x-forwarded-for": "203.0.113.7" }), env)).toBeNull();
    expect(trustedClientIp(headers({ "x-real-ip": "203.0.113.7" }), {})).toBeNull();
  });
  it("refuses lists and other values a client could have written", () => {
    for (const value of ["198.51.100.1, 203.0.113.7", "203.0.113.7:443", "not-an-address", ""]) {
      expect(trustedClientIp(headers({ "x-real-ip": value }), env)).toBeNull();
    }
  });
});

describe("voice provider address", () => {
  it("requires HTTPS outside development", () => {
    const live = { APP_ENV: "production", ELEVENLABS_API_KEY: "key", ELEVENLABS_VOICE_ID: "AbCdEf0123456789" };
    expect(readVoiceConfig({ ...live, ELEVENLABS_BASE_URL: "http://voice.example.com" }).problem).toMatch(/HTTPS/);
    expect(readVoiceConfig({ ...live, ELEVENLABS_BASE_URL: "https://voice.example.com" }).problem).toBeNull();
  });
});
