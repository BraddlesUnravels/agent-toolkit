import { isRecord } from "../shared/util";

export function assertRecord(
  value: unknown,
  location: string,
): Record<string, unknown> {
  if (!isRecord(value)) throw Error(`Expected object: ${location}`);
  return value;
}

export function assertKeys(
  value: unknown,
  {
    required = [],
    optional = [],
  }: { required?: string[]; optional?: string[] },
  location: string,
) {
  const record = assertRecord(value, location);
  const known = new Set([...required, ...optional]);

  for (const key of required) {
    if (!Object.hasOwn(record, key)) {
      throw Error(`Missing metadata field ${key}: ${location}`);
    }
  }

  for (const key of Object.keys(record)) {
    if (!known.has(key)) {
      throw Error(`Unknown metadata field ${key}: ${location}`);
    }
  }

  return record;
}

export function assertString(
  value: unknown,
  location: string,
  allowEmpty = false,
): string {
  if (typeof value !== "string" || (!allowEmpty && !value.trim())) {
    throw Error(`Invalid string: ${location}`);
  }

  return value;
}

export function assertBoolean(value: unknown, location: string): boolean {
  if (typeof value !== "boolean") {
    throw Error(`Invalid boolean: ${location}`);
  }

  return value;
}
