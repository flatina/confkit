export interface ConfigErrorOptions {
  cause?: unknown;
  source?: string | undefined;
  path?: string | undefined;
  meta?: Record<string, unknown> | undefined;
}

export class ConfigError extends Error {
  readonly source: string | undefined;
  readonly path: string | undefined;
  readonly meta: Record<string, unknown> | undefined;

  constructor(message: string, options: ConfigErrorOptions = {}) {
    super(message, { cause: options.cause });
    this.name = new.target.name;
    this.source = options.source;
    this.path = options.path;
    this.meta = options.meta;
  }
}

export class ConfigLoadError extends ConfigError {}
export class ConfigParseError extends ConfigError {}
export class ConfigWriteError extends ConfigError {}
export class ConfigSourceNotFoundError extends ConfigError {}
export class ConfigDuplicateSourceNameError extends ConfigError {}
export class ConfigMissingWriteTargetError extends ConfigError {}
export class ConfigSerializationError extends ConfigError {}
export class ConfigPathNotFoundError extends ConfigError {}
export class ConfigPathSyntaxError extends ConfigError {}
export class ConfigValidationError extends ConfigError {}
