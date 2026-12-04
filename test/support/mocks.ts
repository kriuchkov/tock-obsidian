import { mock, type Mock } from "node:test";

type Method = (...args: never) => unknown;

/** A port as `mockOf` gives it: each method is a node:test mock, the other members as given. */
export type Mocked<T> = { -readonly [K in keyof T]: T[K] extends Method ? Mock<T[K]> : T[K] };

/**
 * A mock of a port. Every method throws until the row's setup gives it an implementation, so an
 * unplanned call fails the test; `values` holds the members that aren't methods, such as `state`.
 */
export function mockOf<T extends object>(values: Partial<T> = {}): Mocked<T> {
  const methods = new Map<PropertyKey, Mock<Method>>();
  return new Proxy(values, {
    get(target, key) {
      if (key in target) {
        return Reflect.get(target, key);
      }
      // Not a thenable, so `await` and ResultAsync leave the mock alone.
      if (key === "then") {
        return undefined;
      }
      let method = methods.get(key);
      if (method === undefined) {
        method = mock.fn<Method>(() => {
          throw new Error(`unexpected call: ${String(key)}`);
        });
        methods.set(key, method);
      }
      return method;
    },
  }) as Mocked<T>;
}
