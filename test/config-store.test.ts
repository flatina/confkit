import { describe, expect, test } from "bun:test";
import {
  ConfigDuplicateSourceNameError,
  ConfigMissingWriteTargetError,
  createConfig,
  memorySource,
} from "../src";

describe("config store", () => {
  test("applies memory updates and emits changes", async () => {
    const config = await createConfig()
      .useDefaults({
        theme: {
          mode: "light",
        },
      })
      .useMemory({ name: "runtime", defaultWrite: true })
      .load();

    const changes: unknown[] = [];
    config.onChange((next) => changes.push(next.value));

    const result = await config.set("theme.mode", "dark");

    expect(result.effectiveChanged).toBe(true);
    expect(config.require<string>("theme.mode")).toBe("dark");
    expect(changes).toHaveLength(1);
    expect(() => {
      (config.value as { theme: { mode: string } }).theme.mode = "light";
    }).toThrow();
  });

  test("serializes concurrent writes", async () => {
    const config = await createConfig()
      .useDefaults({
        count: 0,
      })
      .useMemory({ name: "runtime", defaultWrite: true })
      .load();

    await Promise.all([
      config.set("a", 1),
      config.set("b", 2),
      config.set("count", 3),
    ]);

    expect(config.value).toEqual({
      count: 3,
      a: 1,
      b: 2,
    });
  });

  test("replaces arrays instead of merging them", async () => {
    const config = await createConfig()
      .useDefaults({
        items: ["a", "b"],
      })
      .useMemory({ name: "runtime", defaultWrite: true })
      .load();

    await config.set("items", ["c"]);

    expect(config.value).toEqual({ items: ["c"] });
  });

  test("traces ancestor blocks", async () => {
    const config = await createConfig()
      .useDefaults({
        theme: {
          mode: "light",
        },
      })
      .use(
        memorySource({ theme: null }, { name: "runtime", defaultWrite: true }),
      )
      .load();

    expect(config.has("theme.mode")).toBe(false);
    expect(config.getTrace("theme.mode")).toMatchObject([
      {
        source: "defaults",
        path: "theme.mode",
        value: "light",
        effective: false,
      },
      {
        source: "runtime",
        path: "theme",
        value: null,
        effective: true,
      },
    ]);
  });

  test("escapes traced paths", async () => {
    const config = await createConfig()
      .useDefaults({
        "feature.flag": {
          enabled: true,
        },
      })
      .load();

    expect(config.getTrace("feature\\.flag.enabled")).toMatchObject([
      {
        path: "feature\\.flag.enabled",
        effective: true,
      },
    ]);
  });

  test("requires a clear writable target", async () => {
    const config = await createConfig().useDefaults({}).load();

    await expect(config.set("theme.mode", "dark")).rejects.toBeInstanceOf(
      ConfigMissingWriteTargetError,
    );
  });

  test("rejects duplicate explicit source names", async () => {
    await expect(
      createConfig()
        .useDefaults({}, { name: "same" })
        .useDefaults({}, { name: "same" })
        .load(),
    ).rejects.toBeInstanceOf(ConfigDuplicateSourceNameError);
  });
});
