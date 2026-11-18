import { describe, expect, it } from "vitest";
import { readAuthConfig, safeReturnPath } from "@/config/auth";

const local = { APP_ENV: "development", APP_URL: "http://127.0.0.1:3000", BETTER_AUTH_SECRET: "a-local-test-secret-with-at-least-32-characters", SMTP_HOST: "127.0.0.1", SMTP_PORT: "1025", SMTP_FROM: "Entrello <hello@entrello.test>" };

describe("parent account configuration", () => {
  it("supports a local SMTP inbox without relaxing deployed transport requirements", () => {
    expect(readAuthConfig(local).baseURL).toBe("http://127.0.0.1:3000");
    expect(readAuthConfig(local).smtp.requireTLS).toBe(false);
    expect(() => readAuthConfig({ ...local, APP_ENV: "production" })).toThrow("Deployed authentication requires an HTTPS APP_URL and a remote SMTP sender.");
  });
  it("fails closed without a strong secret or with an untrusted origin shape", () => {
    expect(() => readAuthConfig({ ...local, BETTER_AUTH_SECRET: "short" })).toThrow("BETTER_AUTH_SECRET must contain at least 32 characters.");
    expect(() => readAuthConfig({ ...local, APP_URL: "https://user:password@example.com/path" })).toThrow("APP_URL must be an origin without credentials, path or query.");
  });
  it("never follows externally supplied return destinations", () => {
    expect(safeReturnPath("/account")).toBe("/account");
    expect(safeReturnPath("/blog/hello-parents-cc4ac532-3f90-45f8-a860-e0b74295e1f5")).toBe("/blog/hello-parents-cc4ac532-3f90-45f8-a860-e0b74295e1f5");
    for (const destination of ["/blog//evil.test", "/blog/../admin", "/blog/a?b=1", "/blogs", "/blog/x/y"]) expect(safeReturnPath(destination)).toBe("/account");
    for (const destination of ["https://evil.test", "//evil.test", "/\\evil.test", "/sign-in?next=https://evil.test", undefined]) {
      expect(safeReturnPath(destination)).toBe("/account");
    }
    expect(safeReturnPath("/library")).toBe("/library");
  });
  it("returns to pricing and the mock checkout after signing in", () => {
    expect(safeReturnPath("/pricing")).toBe("/pricing");
    expect(safeReturnPath("/pricing/checkout?interval=month")).toBe("/pricing/checkout?interval=month");
    expect(safeReturnPath("/pricing/checkout?interval=year")).toBe("/pricing/checkout?interval=year");
    for (const destination of ["/pricing/checkout?interval=week", "/pricing/checkout", "/pricing//evil.test", "/pricing/checkout?interval=month&x=//evil.test"]) expect(safeReturnPath(destination)).toBe("/account");
  });
  it("keeps deployed signup closed by default and requires a configured ingress identity",()=>{
    const deployed={...local,APP_ENV:"production",APP_URL:"https://entrello.example",SMTP_HOST:"smtp.example",SMTP_USER:"test-user",SMTP_PASSWORD:"test-password"};
    expect(()=>readAuthConfig(deployed)).toThrow("Set AUTH_TRUSTED_IP_HEADER");
    const config=readAuthConfig({...deployed,AUTH_TRUSTED_IP_HEADER:"x-real-ip"});
    expect(config.publicRegistration).toBe(false);expect(config.smtp.requireTLS).toBe(true);
  });
});
