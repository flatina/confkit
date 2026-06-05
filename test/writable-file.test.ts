import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createConfig } from "../src";

let dirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    dirs.map((dir) => rm(dir, { recursive: true, force: true })),
  );
  dirs = [];
});

describe("writable file sources", () => {
  test("persists only the writable TOML layer", async () => {
    const dir = await tempDir();
    const settings = join(dir, "settings.toml");

    const config = await createConfig()
      .useDefaults({
        theme: {
          mode: "light",
          accent: "blue",
        },
      })
      .useWritableTomlFile(settings, {
        name: "user",
        create: true,
        defaultWrite: true,
      })
      .load();

    await config.set("theme.mode", "dark");

    expect(config.value).toEqual({
      theme: {
        mode: "dark",
        accent: "blue",
      },
    });

    const text = await readFile(settings, "utf8");
    expect(text).toContain("[theme]");
    expect(text).toContain('mode = "dark"');
    expect(text).not.toContain("accent");

    const reloaded = await createConfig()
      .useDefaults({
        theme: {
          mode: "light",
          accent: "blue",
        },
      })
      .useWritableTomlFile(settings, {
        name: "user",
        create: true,
        defaultWrite: true,
      })
      .load();

    expect(reloaded.require<string>("theme.mode")).toBe("dark");
  });

  test("unset reveals lower-priority values", async () => {
    const dir = await tempDir();
    const settings = join(dir, "settings.toml");

    const config = await createConfig()
      .useDefaults({
        theme: {
          mode: "light",
        },
      })
      .useWritableTomlFile(settings, {
        name: "user",
        create: true,
        defaultWrite: true,
      })
      .load();

    await config.set("theme.mode", "dark");
    await config.unset("theme.mode");

    expect(config.require<string>("theme.mode")).toBe("light");
    expect(await readFile(settings, "utf8")).not.toContain("mode");
  });

  test("reports writes shadowed by higher-priority env", async () => {
    const dir = await tempDir();
    const settings = join(dir, "settings.toml");

    const config = await createConfig()
      .useDefaults({
        theme: {
          mode: "light",
        },
      })
      .useWritableTomlFile(settings, {
        name: "user",
        create: true,
        defaultWrite: true,
      })
      .useEnv({
        prefix: "APP_",
        env: {
          APP_THEME__MODE: "env",
        },
        parse: false,
      })
      .load();

    const changes: unknown[] = [];
    config.onChange((next) => changes.push(next.value));

    const version = config.version;
    const result = await config.set("theme.mode", "dark");

    expect(result.effectiveChanged).toBe(false);
    expect(result.current.version).toBe(version);
    expect(config.version).toBe(version);
    expect(config.require<string>("theme.mode")).toBe("env");
    expect(changes).toHaveLength(0);
  });

  test("writes JSON settings", async () => {
    const dir = await tempDir();
    const settings = join(dir, "settings.json");

    const config = await createConfig()
      .useDefaults({
        theme: {
          mode: "light",
        },
      })
      .useWritableJsonFile(settings, {
        name: "user",
        create: true,
        defaultWrite: true,
      })
      .load();

    await config.patch({
      theme: {
        mode: "dark",
      },
    });

    expect(JSON.parse(await readFile(settings, "utf8"))).toEqual({
      theme: {
        mode: "dark",
      },
    });
  });
});

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "confkit-"));
  dirs.push(dir);
  return dir;
}
