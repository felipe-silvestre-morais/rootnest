import { describe, expect, it } from "vitest";
import { readDatabaseConfig } from "@/config/database";

describe("database configuration boundary", () => {
  it("accepts a local development PostgreSQL connection without TLS", () => {
    expect(readDatabaseConfig({ DATABASE_URL: "postgresql://parent:secret@localhost:5432/entrello" })).toEqual({
      connectionString: "postgresql://parent:secret@localhost:5432/entrello", ssl: false
    });
  });
  it("refuses missing or wrong-protocol URLs without leaking their contents", () => {
    expect(() => readDatabaseConfig({})).toThrow("DATABASE_URL must be a valid PostgreSQL URL.");
    expect(() => readDatabaseConfig({ DATABASE_URL: "https://user:secret@db.example.com" })).toThrow("DATABASE_URL must be a valid PostgreSQL URL.");
  });
  it("requires verified TLS outside local development", () => {
    for (const env of [
      { APP_ENV: "production", DATABASE_URL: "postgres://u:p@localhost/db" },
      { DATABASE_URL: "postgres://u:p@remote.example.com/db" },
      { APP_ENV: "staging", DATABASE_URL: "postgres://u:p@localhost/db", DATABASE_SSL_MODE: "disable" }
    ]) expect(() => readDatabaseConfig(env)).toThrow("Remote and deployed databases require DATABASE_SSL_MODE=verify-full.");
    expect(readDatabaseConfig({ APP_ENV: "production", DATABASE_URL: "postgres://u:p@db.example.com/db", DATABASE_SSL_MODE: "verify-full" }).ssl).toEqual({ rejectUnauthorized: true });
  });
  it("blocks connection-string TLS options that could override certificate verification", () => {
    expect(() => readDatabaseConfig({ APP_ENV: "production", DATABASE_URL: "postgres://u:p@db.example.com/db?sslmode=no-verify", DATABASE_SSL_MODE: "verify-full" })).toThrow("Set TLS through DATABASE_SSL_MODE, not connection-string options.");
  });
  it("rejects query host overrides that disguise an unencrypted remote connection as local", () => {
    expect(() => readDatabaseConfig({ DATABASE_URL: "postgresql://u:p@localhost/db?host=remote.example.com", DATABASE_SSL_MODE: "disable" })).toThrow("Connection-string query options are not supported.");
  });
});
