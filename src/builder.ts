import { ConfigStore } from "./config-store";
import type { AnyConfigSource, ConfigSource } from "./source";
import { type ArgvSourceOptions, argvSource } from "./sources/argv";
import { type DefaultsSourceOptions, defaultsSource } from "./sources/defaults";
import { type EnvSourceOptions, envSource } from "./sources/env";
import {
  type FileSourceOptions,
  fileSource,
  jsonFileSource,
  tomlFileSource,
  type WritableFileSourceOptions,
  writableFileSource,
  writableJsonFileSource,
  writableTomlFileSource,
} from "./sources/file";
import { type MemorySourceOptions, memorySource } from "./sources/memory";
import type {
  Config,
  ConfigValidator,
  CreateConfigOptions,
  DeepPartial,
} from "./types";

export class ConfigBuilder<T> {
  readonly #options: CreateConfigOptions;
  readonly #sources: AnyConfigSource<T>[] = [];
  readonly #validators: ConfigValidator<T>[] = [];

  constructor(options: CreateConfigOptions = {}) {
    this.#options = options;
  }

  use(source: AnyConfigSource<T> | ConfigSource<T>): this {
    this.#sources.push(source);
    return this;
  }

  useDefaults(value: DeepPartial<T>, options?: DefaultsSourceOptions): this {
    return this.use(defaultsSource(value, options));
  }

  useMemory(options?: MemorySourceOptions): this {
    return this.use(memorySource(undefined, options));
  }

  useFile(path: string, options?: FileSourceOptions): this {
    return this.use(fileSource(path, options) as AnyConfigSource<T>);
  }

  useTomlFile(path: string, options?: FileSourceOptions): this {
    return this.use(tomlFileSource(path, options) as AnyConfigSource<T>);
  }

  useJsonFile(path: string, options?: FileSourceOptions): this {
    return this.use(jsonFileSource(path, options) as AnyConfigSource<T>);
  }

  useWritableFile(path: string, options?: WritableFileSourceOptions): this {
    return this.use(writableFileSource(path, options) as AnyConfigSource<T>);
  }

  useWritableTomlFile(path: string, options?: WritableFileSourceOptions): this {
    return this.use(
      writableTomlFileSource(path, options) as AnyConfigSource<T>,
    );
  }

  useWritableJsonFile(path: string, options?: WritableFileSourceOptions): this {
    return this.use(
      writableJsonFileSource(path, options) as AnyConfigSource<T>,
    );
  }

  useEnv(options?: EnvSourceOptions): this {
    return this.use(envSource(options) as AnyConfigSource<T>);
  }

  useArgv(options?: ArgvSourceOptions): this {
    return this.use(argvSource(options) as AnyConfigSource<T>);
  }

  validate(validator: ConfigValidator<T>): this {
    this.#validators.push(validator);
    return this;
  }

  async load(): Promise<Config<T>> {
    return ConfigStore.create(this.#sources, this.#options, this.#validators);
  }
}

export function createConfig<T = Record<string, unknown>>(
  options: CreateConfigOptions = {},
): ConfigBuilder<T> {
  return new ConfigBuilder<T>(options);
}
