import {
  ConfigDuplicateSourceNameError,
  ConfigError,
  ConfigLoadError,
  ConfigMissingWriteTargetError,
  ConfigSerializationError,
  ConfigValidationError,
} from "./errors";
import { type LoadedLayer, resolveLayers, tracePath } from "./snapshot";
import type { AnyConfigSource, WritableConfigSource } from "./source";
import type {
  Config,
  ConfigChangeListener,
  ConfigPath,
  ConfigSnapshot,
  ConfigTrace,
  ConfigValidator,
  ConfigWriteResult,
  CreateConfigOptions,
  DeepPartial,
  LoadContext,
  LoadedSource,
  WriteOptions,
} from "./types";
import { cloneConfigObject, cloneConfigValue } from "./utils/clone";
import { deepEqual } from "./utils/equality";
import { deepFreeze } from "./utils/freeze";
import { isPlainObject } from "./utils/is-plain-object";
import { mergeInto } from "./utils/merge";
import {
  getPath,
  hasPath,
  parseConfigPath,
  requirePath,
  setPath,
  unsetPath,
} from "./utils/object-path";

export class ConfigStore<T> implements Config<T> {
  #sources: readonly AnyConfigSource<T>[];
  #ctx: LoadContext;
  #onListenerError: ((error: unknown) => void) | undefined;
  #onReloadError: ((error: unknown) => void) | undefined;
  #validators: readonly ConfigValidator<T>[];
  #layers: LoadedLayer[];
  #snapshot: ConfigSnapshot<T>;
  #listeners = new Set<ConfigChangeListener<T>>();
  #watchers: (() => void)[] = [];
  #queue: Promise<unknown> = Promise.resolve();

  private constructor(
    sources: readonly AnyConfigSource<T>[],
    ctx: LoadContext,
    layers: LoadedLayer[],
    snapshot: ConfigSnapshot<T>,
    validators: readonly ConfigValidator<T>[],
    onListenerError?: (error: unknown) => void,
    onReloadError?: (error: unknown) => void,
  ) {
    this.#sources = sources;
    this.#ctx = ctx;
    this.#layers = layers;
    this.#snapshot = snapshot;
    this.#validators = validators;
    this.#onListenerError = onListenerError;
    this.#onReloadError = onReloadError;
  }

  static async create<T>(
    sources: readonly AnyConfigSource<T>[],
    options: CreateConfigOptions = {},
    validators: readonly ConfigValidator<T>[] = [],
  ): Promise<ConfigStore<T>> {
    const ctx = createLoadContext(options);
    const layers = await loadLayers(sources, ctx);
    const snapshot = await validateSnapshot(
      resolveLayers<T>(layers, 1),
      layers,
      validators,
      "load",
    );
    const store = new ConfigStore(
      [...sources],
      ctx,
      layers,
      snapshot,
      validators,
      options.onListenerError,
      options.onReloadError,
    );
    await store.#startWatching();
    return store;
  }

  get value(): T {
    return this.#snapshot.value;
  }

  get version(): number {
    return this.#snapshot.version;
  }

  get sources(): LoadedSource[] {
    return this.#snapshot.sources;
  }

  get(path: ConfigPath): unknown {
    return getPath(this.#snapshot.value, path).value;
  }

  require<V = unknown>(path: ConfigPath): V {
    return requirePath(this.#snapshot.value, path) as V;
  }

  has(path: ConfigPath): boolean {
    return hasPath(this.#snapshot.value, path);
  }

  getTrace(path: ConfigPath): ConfigTrace[] {
    return tracePath(this.#layers, parseConfigPath(path));
  }

  async set(
    path: ConfigPath,
    value: unknown,
    options: WriteOptions = {},
  ): Promise<ConfigWriteResult<T>> {
    if (value === undefined) {
      throw new ConfigSerializationError("Cannot set undefined; use unset()");
    }
    return this.#enqueue(() =>
      this.#write(options, async (target) => {
        const data = await this.#loadWritableData(target);
        setPath(data, path, cloneConfigValue(value));
        return data;
      }),
    );
  }

  async patch(
    value: DeepPartial<T>,
    options: WriteOptions = {},
  ): Promise<ConfigWriteResult<T>> {
    if (!isPlainObject(value)) {
      throw new ConfigSerializationError(
        "patch() value must be a plain object",
      );
    }
    return this.#enqueue(() =>
      this.#write(options, async (target) => {
        const data = await this.#loadWritableData(target);
        mergeInto(data, cloneConfigObject(value));
        return data;
      }),
    );
  }

  async unset(
    path: ConfigPath,
    options: WriteOptions = {},
  ): Promise<ConfigWriteResult<T>> {
    return this.#enqueue(() =>
      this.#write(options, async (target) => {
        const data = await this.#loadWritableData(target);
        unsetPath(data, path);
        return data;
      }),
    );
  }

  async reload(): Promise<void> {
    await this.#enqueue(async () => {
      const previous = this.#snapshot;
      const layers = await loadLayers(this.#sources, this.#ctx);
      const current = await this.#resolveNextSnapshot(
        layers,
        previous,
        "reload",
      );
      this.#commit(layers, current, previous);
    });
  }

  onChange(listener: ConfigChangeListener<T>): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  dispose(): void {
    for (const unwatch of this.#watchers.splice(0)) {
      unwatch();
    }
    this.#listeners.clear();
  }

  async #write(
    options: WriteOptions,
    mutate: (target: LoadedLayer) => Promise<Record<string, unknown>>,
  ): Promise<ConfigWriteResult<T>> {
    const previous = this.#snapshot;
    const target = this.#selectWriteTarget(options);
    const nextData = await mutate(target);

    if (!target.save) {
      throw new ConfigMissingWriteTargetError(
        `Config source is not writable: ${target.name}`,
        { source: target.name },
      );
    }

    const previewLayers = this.#layers.map((layer) =>
      layer.name === target.name ? { ...layer, data: nextData } : layer,
    );
    await this.#resolveNextSnapshot(previewLayers, previous, "write");

    await target.save(nextData, {
      ...this.#ctx,
      source: toLoadedSource(target),
    });

    const layers = await loadLayers(this.#sources, this.#ctx);
    const current = await this.#resolveNextSnapshot(layers, previous, "write");
    const effectiveChanged = !deepEqual(previous.value, current.value);
    this.#commit(layers, current, previous);

    return {
      previous,
      current,
      target: target.name,
      effectiveChanged,
    };
  }

  async #loadWritableData(
    target: LoadedLayer,
  ): Promise<Record<string, unknown>> {
    const loaded = await target.source.load(this.#ctx);
    return cloneConfigObject(loaded ?? {});
  }

  #selectWriteTarget(options: WriteOptions): LoadedLayer {
    if (options.target) {
      const named = this.#layers.find((layer) => layer.name === options.target);
      if (!named?.writable) {
        throw new ConfigMissingWriteTargetError(
          `Writable config source not found: ${options.target}`,
          { source: options.target },
        );
      }
      return named;
    }

    const defaults = this.#layers.filter(
      (layer) => layer.writable && layer.defaultWrite,
    );
    if (defaults.length === 1) {
      return defaults[0]!;
    }
    if (defaults.length > 1) {
      throw new ConfigMissingWriteTargetError(
        "Multiple default writable config sources are registered",
      );
    }

    const writable = this.#layers.filter((layer) => layer.writable);
    if (writable.length === 1) {
      return writable[0]!;
    }

    throw new ConfigMissingWriteTargetError(
      "No default writable config source is available",
    );
  }

  #commit(
    layers: LoadedLayer[],
    current: ConfigSnapshot<T>,
    previous: ConfigSnapshot<T>,
  ): void {
    this.#layers = layers;
    this.#snapshot = current;

    if (!deepEqual(previous.value, current.value)) {
      this.#emit(current, previous);
    }
  }

  async #resolveNextSnapshot(
    layers: LoadedLayer[],
    previous: ConfigSnapshot<T>,
    operation: "reload" | "write",
  ): Promise<ConfigSnapshot<T>> {
    const sameVersion = resolveLayers<T>(layers, previous.version);
    const validated = await validateSnapshot(
      sameVersion,
      layers,
      this.#validators,
      operation,
      previous,
    );
    if (deepEqual(previous.value, validated.value)) {
      return validated;
    }
    return { ...validated, version: previous.version + 1 };
  }

  #emit(next: ConfigSnapshot<T>, previous: ConfigSnapshot<T>): void {
    for (const listener of [...this.#listeners]) {
      try {
        listener(next, previous);
      } catch (error) {
        if (this.#onListenerError) {
          this.#onListenerError(error);
        } else {
          queueMicrotask(() => {
            throw error;
          });
        }
      }
    }
  }

  #enqueue<R>(operation: () => Promise<R>): Promise<R> {
    const run = this.#queue.then(operation, operation);
    this.#queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async #startWatching(): Promise<void> {
    for (const source of this.#sources) {
      if (!source.watch) {
        continue;
      }
      const unwatch = await source.watch(this.#ctx, () => {
        void this.reload().catch((error: unknown) => {
          if (this.#onReloadError) {
            this.#onReloadError(error);
          } else if (this.#onListenerError) {
            this.#onListenerError(error);
          } else {
            queueMicrotask(() => {
              throw error;
            });
          }
        });
      });
      this.#watchers.push(unwatch);
    }
  }
}

export function createLoadContext(
  options: CreateConfigOptions = {},
): LoadContext {
  return {
    cwd: options.cwd ?? process.cwd(),
    env: options.env ?? process.env,
    argv: options.argv ?? Bun.argv.slice(2),
  };
}

async function loadLayers<T>(
  sources: readonly AnyConfigSource<T>[],
  ctx: LoadContext,
): Promise<LoadedLayer[]> {
  const layers: LoadedLayer[] = [];
  const names = new Set<string>();
  const autoCounts = new Map<string, number>();

  for (let index = 0; index < sources.length; index++) {
    const source = sources[index]!;
    const description = await source.describe?.(ctx);
    const explicitName = source.name !== undefined;
    const baseName =
      source.name ?? description?.name ?? autoName(source, index);
    const name = explicitName ? baseName : uniqueAutoName(baseName, autoCounts);

    const data = await loadSourceData(source, ctx, name);
    if (data === undefined) {
      continue;
    }

    if (names.has(name)) {
      throw new ConfigDuplicateSourceNameError(
        `Duplicate config source name: ${name}`,
        { source: name },
      );
    }
    names.add(name);

    const writable = isWritableSource(source);
    layers.push({
      index,
      name,
      kind: description?.kind ?? source.kind ?? "custom",
      data,
      writable,
      defaultWrite: writable ? source.defaultWrite === true : false,
      source,
      meta: description?.meta,
      save: writable
        ? async (nextData, saveCtx) => {
            await source.save(nextData, saveCtx);
          }
        : undefined,
    });
  }

  return layers;
}

async function loadSourceData<T>(
  source: AnyConfigSource<T>,
  ctx: LoadContext,
  name: string,
): Promise<Record<string, unknown> | undefined> {
  try {
    const loaded = await source.load(ctx);
    return loaded === undefined ? undefined : cloneConfigObject(loaded);
  } catch (error) {
    if (error instanceof ConfigError) {
      throw error;
    }
    throw new ConfigLoadError(`Failed to load config source: ${name}`, {
      cause: error,
      source: name,
    });
  }
}

function isWritableSource<T>(
  source: AnyConfigSource<T>,
): source is WritableConfigSource<T> {
  return "writable" in source && source.writable === true;
}

function uniqueAutoName(baseName: string, counts: Map<string, number>): string {
  const count = counts.get(baseName) ?? 0;
  counts.set(baseName, count + 1);
  return count === 0 ? baseName : `${baseName}:${count}`;
}

function autoName<T>(source: AnyConfigSource<T>, index: number): string {
  return source.kind ? `${source.kind}:${index}` : `custom:${index}`;
}

function toLoadedSource(layer: LoadedLayer): LoadedSource {
  return {
    index: layer.index,
    name: layer.name,
    kind: layer.kind,
    writable: layer.writable,
    meta: layer.meta,
  };
}

async function validateSnapshot<T>(
  snapshot: ConfigSnapshot<T>,
  layers: readonly LoadedLayer[],
  validators: readonly ConfigValidator<T>[],
  operation: "load" | "reload" | "write",
  previous?: ConfigSnapshot<T>,
): Promise<ConfigSnapshot<T>> {
  if (validators.length === 0) {
    return snapshot;
  }

  let value = snapshot.value;
  for (const validator of validators) {
    try {
      const next = await validator(value, {
        operation,
        previous,
        getTrace(path) {
          return tracePath(layers, parseConfigPath(path));
        },
      });
      if (next !== undefined) {
        value = next;
      }
    } catch (error) {
      if (error instanceof ConfigError) {
        throw error;
      }
      throw new ConfigValidationError("Config validation failed", {
        cause: error,
      });
    }
  }

  if (Object.is(value, snapshot.value)) {
    return snapshot;
  }

  return {
    ...snapshot,
    value: deepFreeze(cloneConfigValue(value)),
  };
}
