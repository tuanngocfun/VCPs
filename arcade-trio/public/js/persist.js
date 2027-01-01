/**
 * Versioned JSON slot in localStorage. Every read is validated by `normalize`,
 * and a failed write keeps the newest value in memory for this session.
 */
export function createSlot(key, normalize) {
  let memory = normalize(null);
  let pendingWrite = false;

  function read() {
    if (pendingWrite) return memory;
    try {
      const raw = globalThis.localStorage?.getItem(key);
      if (raw) memory = normalize(JSON.parse(raw));
    } catch {
      // Blocked or malformed storage: keep the last good value.
    }
    return memory;
  }

  function write(value) {
    memory = normalize(value);
    try {
      if (!globalThis.localStorage) throw new Error("localStorage unavailable");
      globalThis.localStorage.setItem(key, JSON.stringify(memory));
      pendingWrite = false;
    } catch {
      pendingWrite = true;
    }
    return memory;
  }

  return { read, write };
}

// Records and awards can be merged, unlike preference snapshots. Keep only
// this tab's uncommitted changes so retries never add durable wins twice.
export function createProgressSlot(key, normalize, combine, onPending) {
  let durable = normalize(null);
  let pending = null;

  function refresh() {
    let raw;
    try {
      raw = globalThis.localStorage.getItem(key);
    } catch {
      return false;
    }
    try {
      durable = normalize(raw ? JSON.parse(raw) : null);
    } catch {
      // Replace malformed JSON with the last known good state on the next save.
    }
    return true;
  }

  function flush() {
    if (!pending) return true;
    // A failed read is not an empty save. Avoid overwriting an unseen update.
    if (!refresh()) return false;
    const merged = combine(durable, pending);
    try {
      globalThis.localStorage.setItem(key, JSON.stringify(merged));
    } catch {
      return false;
    }
    durable = merged;
    pending = null;
    return true;
  }

  return {
    read() {
      refresh();
      return combine(durable, pending ?? normalize(null));
    },
    update(change) {
      const wasPending = !!pending;
      const delta = normalize(change);
      pending = pending ? combine(pending, delta) : delta;
      flush();
      if (wasPending !== !!pending) onPending?.(key, !!pending);
      return combine(durable, pending ?? normalize(null));
    },
    retry() {
      if (pending && flush()) onPending?.(key, false);
      return !pending;
    }
  };
}
