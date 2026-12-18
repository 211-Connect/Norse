/**
 * Keeps the last value a small upstream lookup answered, so a failing
 * upstream does not take down everything that depends on it. Kept in memory
 * and in a shared store (Redis), so a new instance has it too.
 */

export interface LastKnownStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}

export interface LastKnownOptions {
  store: LastKnownStore;
  /** Called when a failed fetch was answered with the last known value. */
  onFallback?: (key: string, error: unknown) => void;
}

/**
 * Returns a `fetch` wrapper: the fresh value when the fetch works, else the
 * last known one. With nothing known the fetch's own error is thrown.
 */
export function createLastKnown({ store, onFallback }: LastKnownOptions) {
  const memory = new Map<string, string>();

  return async function withLastKnown(
    key: string,
    fetchValue: () => Promise<string>,
  ): Promise<string> {
    let value: string;
    try {
      value = await fetchValue();
    } catch (error) {
      const known = memory.get(key) ?? (await store.get(key).catch(() => null));
      if (!known) throw error;
      memory.set(key, known);
      onFallback?.(key, error);
      return known;
    }
    if (value) {
      memory.set(key, value);
      // Only a copy for other instances: never wait for it or fail on it.
      void store.set(key, value).catch(() => {});
    }
    return value;
  };
}
