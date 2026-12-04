import { err, ok, Result } from "neverthrow";

/** Where tock's JSON did not have the expected shape, and what was expected there. */
export interface DecodeError {
  readonly path: string;
  readonly expected: string;
}

/** Checks an untyped JSON value and returns it typed, or where it differs from the shape. */
export type Decoder<T> = (value: unknown, path: string) => Result<T, DecodeError>;

export function mismatch(path: string, expected: string): Result<never, DecodeError> {
  return err({ path, expected });
}

export const string: Decoder<string> = (value, path) =>
  typeof value === "string" ? ok(value) : mismatch(path, "a string");

export const boolean: Decoder<boolean> = (value, path) =>
  typeof value === "boolean" ? ok(value) : mismatch(path, "true or false");

export const integer: Decoder<number> = (value, path) =>
  typeof value === "number" && Number.isInteger(value)
    ? ok(value)
    : mismatch(path, "a whole number");

export const isoDate: Decoder<Date> = (value, path) =>
  string(value, path).andThen((text) => {
    const date = new Date(text);
    return Number.isNaN(date.getTime()) ? mismatch(path, "an ISO 8601 time") : ok(date);
  });

/** A missing key and null both read as `fallback`: tock omits empty fields. */
export function optional<T>(decoder: Decoder<T>, fallback: T): Decoder<T> {
  return (value, path) =>
    value === undefined || value === null ? ok(fallback) : decoder(value, path);
}

export function nullable<T>(decoder: Decoder<T>): Decoder<T | null> {
  return optional<T | null>(decoder, null);
}

export function array<T>(decoder: Decoder<T>): Decoder<T[]> {
  return (value, path) => {
    if (!Array.isArray(value)) {
      return mismatch(path, "an array");
    }
    const items: readonly unknown[] = value;
    return Result.combine(items.map((item, index) => decoder(item, `${path}[${String(index)}]`)));
  };
}

/** One property of a decoded object: where it is in tock's JSON, and how to read it. */
export interface Field<T> {
  readonly key: string;
  readonly decode: Decoder<T>;
}

export function field<T>(key: string, decode: Decoder<T>): Field<T> {
  return { key, decode };
}

export function object<T>(fields: { readonly [K in keyof T]: Field<T[K]> }): Decoder<T> {
  return (value, path) => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return mismatch(path, "an object");
    }
    const record = value as Record<string, unknown>;
    const result: Partial<T> = {};
    for (const name of Object.keys(fields) as (keyof T)[]) {
      const { key, decode } = fields[name];
      const decoded = decode(record[key], `${path}.${key}`);
      if (decoded.isErr()) {
        return err(decoded.error);
      }
      result[name] = decoded.value;
    }
    return ok(result as T);
  };
}
