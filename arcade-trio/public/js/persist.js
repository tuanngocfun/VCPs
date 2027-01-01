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

// Record each batch under its own key before returning to the game. Two tabs
// can both write successfully even if they read exactly the same snapshot.
// Only the background compactor replaces the shared snapshot, under a Web Lock.
export function createProgressSlot(key, normalize, combine, onPending) {
  const prefix = key + ":delta:";
  let durable = normalize(null);
  let pending = null;
  let scheduled = false;

  function parse(raw) {
    try { return JSON.parse(raw); } catch { return null; }
  }

  function snapshot(store) {
    const raw = store.getItem(key);
    const saved = parse(raw);
    const applied = new Set(Array.isArray(saved?.applied) ? saved.applied : []);
    let value = normalize(saved);
    const receipts = [];
    // Include interrupted cleanup even if another tab adds keys during enumeration.
    const names = new Set([...applied].filter(name => typeof name === "string" && name.startsWith(prefix)));
    for (let i = 0, n = store.length; i < n; i++) {
      const name = store.key(i);
      if (name?.startsWith(prefix)) names.add(name);
    }
    for (const name of names) {
      const delta = store.getItem(name);
      if (delta == null) continue;
      receipts.push(name);
      if (!applied.has(name)) value = combine(value, normalize(parse(delta)));
    }
    return { value, receipts, raw };
  }

  function compact() {
    const store = globalThis.localStorage;
    const { value, receipts } = snapshot(store);
    if (!receipts.length) return;
    // Commit the included IDs with the total. Even closing the page between
    // this write and cleanup cannot cause a receipt to be counted twice.
    store.setItem(key, JSON.stringify({ ...value, applied: receipts }));
    for (const name of receipts) store.removeItem(name);
  }

  function scheduleCompaction() {
    if (scheduled) return;
    try {
      const locks = globalThis.navigator?.locks;
      if (!locks) return;
      scheduled = true;
      locks.request(key, compact).catch(() => {
        // The durable receipts remain readable if the snapshot cannot be saved.
      }).finally(() => { scheduled = false; });
    } catch {
      scheduled = false;
    }
  }

  function refresh() {
    try {
      const store = globalThis.localStorage;
      let state = snapshot(store);
      // Compaction can finish while a different tab enumerates the receipts.
      if (state.raw !== store.getItem(key)) state = snapshot(store);
      durable = state.value;
      if (state.receipts.length) scheduleCompaction();
      return true;
    } catch {
      return false;
    }
  }

  function flush() {
    if (!pending) return true;
    if (!refresh()) return false;
    const merged = combine(durable, pending);
    try {
      const store = globalThis.localStorage;
      if (typeof store.key === "function") {
        const id = globalThis.crypto.getRandomValues(new Uint32Array(4)).join("-");
        store.setItem(prefix + id, JSON.stringify(pending));
        scheduleCompaction();
      } else {
        // Single-value storage adapters have no key enumeration.
        store.setItem(key, JSON.stringify(merged));
      }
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
