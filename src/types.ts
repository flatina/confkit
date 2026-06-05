export type MaybePromise<T> = T | Promise<T>;

export type ConfigPath = string | readonly (string | number)[];

export type ConfigObject = Record<string, unknown>;

export type DeepPartial<T> = T extends Date
  ? T
  : T extends readonly unknown[]
    ? T
    : T extends object
      ? { [K in keyof T]?: DeepPartial<T[K]> }
      : T;

export type Unsubscribe = () => void;

export interface ConfigValidationContext<T> {
  operation: "load" | "reload" | "write";
  previous?: ConfigSnapshot<T> | undefined;
  getTrace(path: ConfigPath): ConfigTrace[];
}

export type ConfigValidator<T> = (
  value: T,
  ctx: ConfigValidationContext<T>,
  // biome-ignore lint/suspicious/noConfusingVoidType: side-effect-only validators must remain assignable
) => MaybePromise<T | void>;

export interface CreateConfigOptions {
  cwd?: string | undefined;
  env?: Record<string, string | undefined> | undefined;
  argv?: readonly string[] | undefined;
  onListenerError?: ((error: unknown) => void) | undefined;
  onReloadError?: ((error: unknown) => void) | undefined;
}

export interface LoadContext {
  cwd: string;
  env: Record<string, string | undefined>;
  argv: readonly string[];
}

export interface SaveContext extends LoadContext {
  source: LoadedSource;
}

export interface ConfigTrace {
  source: string;
  path: string;
  value: unknown;
  effective: boolean;
  meta?: Record<string, unknown> | undefined;
}

export interface LoadedSource {
  index: number;
  name: string;
  kind: string;
  writable: boolean;
  meta?: Record<string, unknown> | undefined;
}

export interface ConfigSnapshot<T> {
  value: T;
  version: number;
  sources: LoadedSource[];
}

export type ConfigChangeListener<T> = (
  next: ConfigSnapshot<T>,
  previous: ConfigSnapshot<T>,
) => void;

export interface WriteOptions {
  target?: string | undefined;
}

export interface ConfigWriteResult<T> {
  previous: ConfigSnapshot<T>;
  current: ConfigSnapshot<T>;
  target: string;
  effectiveChanged: boolean;
}

export interface Config<T> {
  readonly value: T;
  readonly version: number;
  readonly sources: LoadedSource[];

  get(path: ConfigPath): unknown;
  require<V = unknown>(path: ConfigPath): V;
  has(path: ConfigPath): boolean;
  getTrace(path: ConfigPath): ConfigTrace[];

  set(
    path: ConfigPath,
    value: unknown,
    options?: WriteOptions,
  ): Promise<ConfigWriteResult<T>>;
  patch(
    value: DeepPartial<T>,
    options?: WriteOptions,
  ): Promise<ConfigWriteResult<T>>;
  unset(
    path: ConfigPath,
    options?: WriteOptions,
  ): Promise<ConfigWriteResult<T>>;

  reload(): Promise<void>;
  onChange(listener: ConfigChangeListener<T>): Unsubscribe;
  dispose(): void;
}
