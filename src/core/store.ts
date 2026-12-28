type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function memory(): Store {
  const data = new Map<string, string>();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

/** Opened as ?sandbox: everything works, nothing is remembered. For checks that must not touch the player's records. */
export const sandbox = typeof location !== 'undefined' && new URLSearchParams(location.search).has('sandbox');

/** The only place that decides where saves live. Use it instead of localStorage. */
export const store: Store = sandbox || typeof localStorage === 'undefined' ? memory() : localStorage;
