import { describe, expect, test } from "bun:test";
import { createConfig } from "../src";

describe("env and argv sources", () => {
  test("map values into nested config and preserve non-canonical numbers", async () => {
    const config = await createConfig({
      env: {},
      argv: [],
    })
      .useDefaults({
        server: {
          port: 3000,
        },
      })
      .useEnv({
        prefix: "APP_",
        env: {
          APP_SERVER__PORT: "8080",
          APP_VERSION: "1.10",
          APP_ZERO: "007",
        },
      })
      .useArgv({
        argv: [
          "--server.host=localhost",
          "--debug",
          "--server.port=9090",
          "--",
          "--ignored=true",
        ],
      })
      .load();

    expect(config.value).toEqual({
      server: {
        port: 9090,
        host: "localhost",
      },
      version: "1.10",
      zero: "007",
      debug: true,
    });
  });

  test("map acts as an allowlist for legacy env and argv names", async () => {
    const config = await createConfig({
      env: {},
      argv: [],
    })
      .useEnv({
        env: {
          FLMUX_PUBLIC_ORIGIN: "https://example.test",
          FLMUX_RATELIMIT_MAX: "100",
          FLMUX_IGNORED: "no",
        },
        map: {
          FLMUX_PUBLIC_ORIGIN: "server.publicOrigin",
          FLMUX_RATELIMIT_MAX: "server.rateLimit.max",
        },
      })
      .useArgv({
        argv: [
          "--port=8080",
          "--dev-auth-as=admin",
          "--public-origin=https://cli.test",
        ],
        map: {
          port: "server.port",
          "public-origin": "server.publicOrigin",
        },
      })
      .load();

    expect(config.value).toEqual({
      server: {
        publicOrigin: "https://cli.test",
        rateLimit: {
          max: 100,
        },
        port: 8080,
      },
    });
  });
});
