export function coerceString(value: string): unknown {
  if (value === "true") {
    return true;
  }
  if (value === "false") {
    return false;
  }
  if (value === "null") {
    return null;
  }
  if (isCanonicalNumber(value)) {
    return Number(value);
  }
  return value;
}

function isCanonicalNumber(value: string): boolean {
  if (!/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) {
    return false;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) && String(parsed) === value;
}
