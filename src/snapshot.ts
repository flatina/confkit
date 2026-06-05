import type { AnyConfigSource } from "./source";
import type {
  ConfigSnapshot,
  ConfigTrace,
  LoadedSource,
  SaveContext,
} from "./types";
import { cloneConfigValue } from "./utils/clone";
import { deepFreeze } from "./utils/freeze";
import { isPlainObject } from "./utils/is-plain-object";
import { mergeInto } from "./utils/merge";
import {
  formatConfigPath,
  getPath,
  type PathSegment,
} from "./utils/object-path";

export interface LoadedLayer {
  index: number;
  name: string;
  kind: string;
  data: Record<string, unknown>;
  writable: boolean;
  defaultWrite: boolean;
  source: AnyConfigSource;
  meta?: Record<string, unknown> | undefined;
  save?:
    | ((data: Record<string, unknown>, ctx: SaveContext) => Promise<void>)
    | undefined;
}

export function resolveLayers<T>(
  layers: readonly LoadedLayer[],
  version: number,
): ConfigSnapshot<T> {
  const value: Record<string, unknown> = {};

  for (const layer of layers) {
    mergeInto(value, layer.data);
  }

  return {
    value: deepFreeze(value) as T,
    version,
    sources: layers.map(toLoadedSource),
  };
}

export function tracePath(
  layers: readonly LoadedLayer[],
  segments: readonly PathSegment[],
): ConfigTrace[] {
  const entries: ConfigTrace[] = [];

  for (const layer of layers) {
    const contribution = findContribution(layer.data, segments);
    if (!contribution) {
      continue;
    }
    entries.push({
      source: layer.name,
      path: contribution.path,
      value: cloneConfigValue(contribution.value),
      effective: false,
      meta: layer.meta,
    });
  }

  if (entries.length > 0) {
    entries[entries.length - 1]!.effective = true;
  }

  return entries;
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

function findContribution(
  data: Record<string, unknown>,
  segments: readonly PathSegment[],
): { path: string; value: unknown } | undefined {
  const exact = getPath(data, segments);
  if (exact.found && exact.value !== undefined) {
    return {
      path: formatTracePath(segments),
      value: exact.value,
    };
  }

  let current: unknown = data;
  const currentPath: PathSegment[] = [];

  for (const segment of segments) {
    if (typeof segment === "number") {
      if (!Array.isArray(current) || segment >= current.length) {
        return undefined;
      }
      current = current[segment];
      currentPath.push(segment);
    } else {
      if (!isPlainObject(current) || !Object.hasOwn(current, segment)) {
        return undefined;
      }
      current = current[segment];
      currentPath.push(segment);
    }

    if (current === undefined) {
      return undefined;
    }

    const reachedLeaf = currentPath.length === segments.length;
    if (!reachedLeaf && !isPlainObject(current)) {
      return {
        path: formatTracePath(currentPath),
        value: current,
      };
    }
  }

  return undefined;
}

function formatTracePath(segments: readonly PathSegment[]): string {
  return formatConfigPath(segments);
}
