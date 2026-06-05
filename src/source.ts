import type {
  ConfigObject,
  DeepPartial,
  LoadContext,
  MaybePromise,
  SaveContext,
  Unsubscribe,
} from "./types";

export interface SourceDescription {
  name?: string | undefined;
  kind?: string | undefined;
  meta?: Record<string, unknown> | undefined;
}

export interface ConfigSource<T = unknown> {
  name?: string | undefined;
  kind?: string | undefined;
  load(
    ctx: LoadContext,
  ): MaybePromise<DeepPartial<T> | ConfigObject | undefined>;
  describe?(ctx: LoadContext): MaybePromise<SourceDescription>;
  watch?(ctx: LoadContext, listener: () => void): MaybePromise<Unsubscribe>;
}

export interface WritableConfigSource<T = unknown> extends ConfigSource<T> {
  writable: true;
  defaultWrite?: boolean | undefined;
  save(
    value: DeepPartial<T> | ConfigObject,
    ctx: SaveContext,
  ): MaybePromise<void>;
}

export type AnyConfigSource<T = unknown> =
  | ConfigSource<T>
  | WritableConfigSource<T>;
